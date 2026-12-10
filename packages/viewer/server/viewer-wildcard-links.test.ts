/** Links of the permissions naming no resource by its ARN: wildcards and `Resource: "*"`. */
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { after, before, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { createServer, type ViteDevServer } from "vite"
import type { AwsGraphData } from "../../core/src/processing/graph.ts"
import type { LayoutResult } from "../src/lib/layout.ts"

const viewer = new URL("../", import.meta.url)
const ACCOUNT = "123456789012"
const arn = (service: string, path: string, region = "eu-west-1") =>
  `arn:aws:${service}:${region}:${ACCOUNT}:${path}`

const resource = (arnOf: string, type: string, attributes: object = {}) => ({
  id: arnOf,
  arn: arnOf,
  type,
  name: arnOf.split(/[:/]/).at(-1)!,
  // global resources are put in their account with it
  attributes: { accountId: ACCOUNT, ...attributes },
})
const ROOT = `arn:aws:iam::${ACCOUNT}:root`
const API = "arn:aws:apigateway:eu-west-1::/restapis/abc"
const secret = (name: string) => arn("secretsmanager", `secret:${name}`)
const policy = `arn:aws:iam::${ACCOUNT}:policy/p`
const handler = arn("lambda", "function:handler")

/** A snapshot with one policy of these statements, and a function allowing these sources. */
const snapshot = (statements: object[], sources: string[] = []) => {
  const resources = [
    resource(ROOT, "account"),
    resource(`arn:aws:region::${ACCOUNT}:eu-west-1`, "aws:region"),
    resource(policy, "AWS::IAM::ManagedPolicy", { Document: { Statement: statements } }),
    resource(handler, "AWS::Lambda::Function", {
      policy: {
        Policy: {
          Statement: sources.map((source) => ({
            Effect: "Allow",
            Action: "lambda:InvokeFunction",
            Condition: { ArnLike: { "AWS:SourceArn": source } },
          })),
        },
      },
    }),
    resource(API, "AWS::ApiGateway::RestApi"),
    resource(`${API}/resources/r1/methods/GET`, "AWS::ApiGateway::Method"),
    resource(`${API}/resources/r2/methods/POST`, "AWS::ApiGateway::Method"),
    resource(secret("datadog/api-key-AbC123"), "AWS::SecretsManager::Secret"),
    resource(secret("other-XyZ987"), "AWS::SecretsManager::Secret"),
    resource("arn:aws:s3:::reports", "AWS::S3::Bucket"),
  ]
  return {
    "Amazon Web Services": {
      p: {
        config: {},
        result: { rootId: ROOT, resources: Object.fromEntries(resources.entries()) },
      },
    },
  }
}

const allow = (Resource: string | string[], Action: string | string[] = "x:Get") => ({
  Effect: "Allow",
  Action,
  Resource,
})

describe("wildcard links", () => {
  let vite: ViteDevServer
  let process: (statements: object[], sources?: string[]) => AwsGraphData
  let draw: (graph: AwsGraphData) => Promise<LayoutResult>

  before(async () => {
    vite = await createServer({
      configFile: false,
      root: fileURLToPath(viewer),
      logLevel: "silent",
      server: { middlewareMode: true, hmr: false, watch: null },
      optimizeDeps: { noDiscovery: true },
      resolve: {
        alias: { "@ginfra/core": fileURLToPath(new URL("../core/src/browser.ts", viewer)) },
      },
    })
    const rules = JSON.parse(
      await readFile(
        new URL("../../models/defaults/viewer-diagram-engine-spec.defaults.json", viewer),
        "utf-8"
      )
    )
    const { processSnapshot } = await vite.ssrLoadModule("@ginfra/core")
    const { buildDiagramResult } = await vite.ssrLoadModule("/src/lib/diagram-build.ts")
    const { emptyOptions } = await vite.ssrLoadModule("/src/lib/options.ts")
    process = (statements, sources) => processSnapshot(snapshot(statements, sources), rules)
    const spec = { defaults: {}, rules: [{ match: [], render: { as: "block" } }] }
    draw = async (graph) => (await buildDiagramResult(graph, spec, emptyOptions())).layout
  })
  after(() => vite.close())

  const ofPolicy = (graph: AwsGraphData) => ({
    patterns: graph.patternLinks!.map((l) => [l.wording.join(), l.targets.length]),
    unresolved: graph.unresolved!.map((u) => [u.value, u.reason]),
  })

  it("gives the methods of an API a source allows, whatever the stage and path", () => {
    const [link] = process([], [arn("execute-api", "abc/*/*")]).patternLinks!
    assert.equal(link.incoming, true)
    assert.equal(link.resource, handler)
    assert.deepEqual(link.wording, ["abc/*/*"])
    assert.equal(link.targets.length, 2)
  })

  it("does not look further than a prefix followed by whole wildcard parts", () => {
    const missing = [arn("execute-api", "nope/*/*"), "arn:aws:s3:::missing/*"]
    const graph = process([allow(missing)])
    assert.deepEqual(graph.patternLinks, [])
    assert.deepEqual(
      graph.unresolved!.map((u) => u.reason),
      ["not found in the snapshot", "not found in the snapshot"]
    )
  })

  it("looks up to the service for a wildcard ending a name", () => {
    // one resource found: an ordinary link to it
    const one = process([allow(secret("datadog/api-key-*"))])
    assert.deepEqual(ofPolicy(one).patterns, [])
    assert.ok(one.links.some((l) => l.from === policy && l.to === secret("datadog/api-key-AbC123")))
    const higher = ofPolicy(process([allow(secret("gone/key-*"))]))
    assert.deepEqual(higher.patterns, [["secret:gone/key-*", 2]])
  })

  it("links a bucket for its objects, and reports a missing one", () => {
    const graph = process([allow(["arn:aws:s3:::reports/2026/*", "arn:aws:s3:::gone/*"])])
    assert.ok(graph.links.some((l) => l.from === policy && l.to === "arn:aws:s3:::reports"))
    assert.deepEqual(ofPolicy(graph).unresolved, [
      ["arn:aws:s3:::gone/*", "not found in the snapshot"],
    ])
  })

  it("links a stand-in resource for a service which is not collected", () => {
    const key = arn("kms", "key/abc")
    const logs = "arn:aws:logs:*:*:*"
    const graph = process([allow([key, logs])])
    assert.deepEqual(graph.unresolved, [])
    const parent = (child: string) => graph.groups.find((g) => g.child === child)?.parent
    // the region of the snapshot is used, not created again
    assert.equal(parent(key), `arn:aws:region::${ACCOUNT}:eu-west-1`)
    assert.equal(parent(logs), ROOT)
    assert.equal(graph.resources.filter((r) => r.type === "aws:region").length, 1)
    assert.ok(graph.links.some((l) => l.from === policy && l.to === key))
  })

  it("links a stand-in resource for another account, the same account being created once", () => {
    const fn = "arn:aws:lambda:eu-west-1:999999999999:function:store-*"
    const key = "arn:aws:kms:us-east-1:999999999999:key/abc"
    const global = "arn:aws:iam::888888888888:role/r"
    const graph = process([allow([fn, key, global])])
    assert.deepEqual(graph.unresolved, [])
    const byArn = new Map(graph.resources.map((r) => [r.arn, r]))
    assert.deepEqual(byArn.get(fn)?.attributes, { arn: fn })
    assert.equal(byArn.get(fn)?.type, "AWS::Lambda::External")
    assert.equal(byArn.get(key)?.type, "AWS::Kms::External")
    const accounts = graph.resources.filter((r) => r.type === "account")
    assert.deepEqual(accounts.map((r) => r.name).sort(), ["888888888888", "999999999999", "root"])
    // the stand-in accounts and regions are marked, the ones of the snapshot are not
    const marked = graph.resources.filter((r) => r.attributes.external === true).map((r) => r.type)
    assert.equal(marked.filter((t) => t === "account").length, 2)
    assert.equal(marked.filter((t) => t === "aws:region").length, 2)
    assert.equal(byArn.get(ROOT)?.attributes.external, undefined)
    const parent = (child: string) => graph.groups.find((g) => g.child === child)?.parent
    assert.equal(parent(fn), "arn:aws:account::999999999999:region/eu-west-1")
    assert.equal(parent(key), "arn:aws:account::999999999999:region/us-east-1")
    assert.equal(parent(global), "arn:aws:iam::888888888888:root")
    assert.deepEqual(
      [fn, key, global].map((to) => graph.links.some((l) => l.from === policy && l.to === to)),
      [true, true, true]
    )
  })

  it("puts the stand-in resources of an account and region together", () => {
    const [a, b] = ["function:one", "function:two"].map((p) =>
      arn("lambda", p).replace(ACCOUNT, "999999999999")
    )
    const graph = process([allow([a, b])])
    const parents = graph.groups.filter((g) => g.child === a || g.child === b).map((g) => g.parent)
    assert.deepEqual(parents, Array(2).fill("arn:aws:account::999999999999:region/eu-west-1"))
    assert.equal(graph.resources.filter((r) => r.type === "aws:region").length, 2)
  })

  it("reads `*` as the resources of the services of the actions", () => {
    const actions = ["secretsmanager:GetSecretValue", "secretsmanager:ListSecrets", "sts:Get"]
    const graph = process([allow("*", actions)])
    assert.deepEqual(ofPolicy(graph), {
      patterns: [
        ["secretsmanager:GetSecretValue,secretsmanager:ListSecrets", 2],
        ["sts:Get", 1],
      ],
      unresolved: [],
    })
    assert.equal(graph.patternLinks![0].broad, true)
    // the service is not collected: its stand-in is drawn when reached
    assert.equal(graph.patternLinks![1].broad, false)
    const standIn = graph.resources.find((r) => r.arn === graph.patternLinks![1].targets[0])
    assert.equal(standIn?.type, "AWS::Sts::External")
  })

  it("reads no statement denying", () => {
    const graph = process([{ ...allow("*", "secretsmanager:*"), Effect: "Deny" }])
    assert.deepEqual(ofPolicy(graph), { patterns: [], unresolved: [] })
  })

  it("draws one link to the group holding the matched resources", async () => {
    const graph = process([allow(secret("gone/key-*"))], [arn("execute-api", "abc/*/*")])
    const { containers, edges } = await draw(graph)
    const key = (id: string) => containers.find((c) => c.id === id)?.groupKey
    const toGroups = edges.flatMap((e) => {
      const [source, target] = [key(e.sourceArn), key(e.targetArn)]
      return source || target ? [[source, target, e.label, e.endLabel]] : []
    })
    assert.deepEqual(
      toGroups.sort((a, b) => String(a[3]).localeCompare(String(b[3]))),
      [
        ["apigateway/api/abc/Method", undefined, "abc/*/*", "Allow-lambda:InvokeFunction"],
        [undefined, "secretsmanager", "grants access to", "secret:gone/key-*"],
      ]
    )
    assert.ok(edges.every((e) => e.sections.length === 1))
  })

  it("draws the link to the group of the stand-in resource of a service", async () => {
    const graph = process([allow("*", "glue:GetTableVersions")])
    const { edges, containers } = await draw(graph)
    const standIn = "arn:aws:glue::123456789012:*"
    const group = containers.find((c) => c.children.some((n) => n.id === standIn))
    assert.equal(group?.kind, "group")
    const edge = edges.find((e) => e.targetArn === group!.id)
    assert.equal(edge?.endLabel, "glue:GetTableVersions")
    assert.equal(edge?.sections.length, 1)
  })
})
