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
    const found = ofPolicy(process([allow(secret("datadog/api-key-*"))]))
    assert.deepEqual(found.patterns, [["secret:datadog/api-key-*", 1]])
    const higher = ofPolicy(process([allow(secret("gone/key-*"))]))
    assert.deepEqual(higher.patterns, [["secret:gone/key-*", 2]])
  })

  it("links a bucket for its objects, and reports another account and uncollected services", () => {
    const other = "arn:aws:lambda:eu-west-1:999999999999:function:*"
    const graph = process([
      allow(["arn:aws:s3:::reports/2026/*", other, "arn:aws:wafv2:*:*:*/webacl/*/*"]),
    ])
    assert.ok(graph.links.some((l) => l.from === policy && l.to === "arn:aws:s3:::reports"))
    assert.deepEqual(ofPolicy(graph).unresolved, [
      [other, "another account"],
      ["arn:aws:wafv2:*:*:*/webacl/*/*", "not found in the snapshot"],
    ])
  })

  it("reads `*` as the resources of the services of the actions", () => {
    const actions = ["secretsmanager:GetSecretValue", "secretsmanager:ListSecrets", "sts:Get"]
    const graph = process([allow("*", actions)])
    assert.deepEqual(ofPolicy(graph), {
      patterns: [["secretsmanager:GetSecretValue,secretsmanager:ListSecrets", 2]],
      unresolved: [["sts:Get", "not found in the snapshot"]],
    })
    assert.equal(graph.patternLinks![0].broad, true)
  })

  it("reads no statement denying", () => {
    const graph = process([{ ...allow("*", "secretsmanager:*"), Effect: "Deny" }])
    assert.deepEqual(ofPolicy(graph), { patterns: [], unresolved: [] })
  })

  it("draws one link to the group holding the matched resources", async () => {
    const graph = process([allow(secret("datadog/api-key-*"))], [arn("execute-api", "abc/*/*")])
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
        [undefined, "secretsmanager", "grants access to", "secret:datadog/api-key-*"],
      ]
    )
    assert.ok(edges.every((e) => e.sections.length === 1))
  })
})
