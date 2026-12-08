/** The links of the definition panel, with what they were read from. */
import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { createServer, type ViteDevServer } from "vite"

const root = new URL("../../../", import.meta.url)

/** The fields of the listed links the tests read. */
type Listed = {
  label: string
  other: { arn: string }
  member: { arn: string }
  sources: { holder: { arn: string }; through: { arn: string }[] }[]
}

const resource = (arn: string, type: string, attributes: object = {}) => ({
  id: arn,
  arn,
  name: arn,
  type,
  attributes,
})
const policy = (arn: string) =>
  resource(arn, "policy", { Document: { Statement: [{ Resource: "bucket" }] } })

describe("resourceLinks", () => {
  let vite: ViteDevServer
  let process: (snapshot: object, rules: object) => object
  let resourceLinks: (
    graph: object,
    arn: string,
    merged?: Map<string, string>
  ) => { incoming: Listed[]; outgoing: Listed[] }

  before(async () => {
    vite = await createServer({
      configFile: false,
      root: fileURLToPath(new URL("packages/viewer", root)),
      logLevel: "silent",
      server: { middlewareMode: true, hmr: false, watch: null },
      optimizeDeps: { noDiscovery: true },
      resolve: {
        alias: { "@ginfra/core": fileURLToPath(new URL("packages/core/src/browser.ts", root)) },
      },
    })
    const core = await vite.ssrLoadModule("@ginfra/core")
    core.Logger.quiet = true
    process = core.processSnapshot
    resourceLinks = (await vite.ssrLoadModule("/src/lib/resource-links.ts")).resourceLinks
  })
  after(() => vite.close())

  const resources = [
    resource("function", "function", { role: "role" }),
    resource("role", "role", { Policies: ["read", "write"] }),
    policy("read"),
    policy("write"),
    resource("bucket", "bucket"),
  ]
  const snapshot = {
    "Amazon Web Services": {
      default: {
        result: { rootId: "", resources: Object.fromEntries(resources.map((r) => [r.arn, r])) },
      },
    },
  }
  const rules = {
    attributeLinks: [
      {
        match: { resourceType: "function" },
        through: ["role", "Policies"],
        attribute: "Document.Statement.Resource",
        label: "can access",
        reverseLabel: "can be accessed by",
      },
    ],
  }

  it("gives every place a link was read from, with the resources followed", () => {
    const { incoming, outgoing } = resourceLinks(process(snapshot, rules), "bucket")
    assert.deepEqual(outgoing, [])
    assert.equal(incoming.length, 1)
    assert.equal(incoming[0].label, "can be accessed by")
    assert.equal(incoming[0].other.arn, "function")
    assert.deepEqual(
      incoming[0].sources.map((s) => [s.holder.arn, s.through.map((r) => r.arn)]),
      [
        ["read", ["role", "read"]],
        ["write", ["role", "write"]],
      ]
    )
  })

  it("gives the links of the resources collapsed into one", () => {
    const merged = new Map([["function", "role"]])
    const { outgoing } = resourceLinks(process(snapshot, rules), "role", merged)
    assert.deepEqual(
      outgoing.map((l) => [l.label, l.member.arn, l.other.arn]),
      [["can access", "function", "bucket"]]
    )
  })
})
