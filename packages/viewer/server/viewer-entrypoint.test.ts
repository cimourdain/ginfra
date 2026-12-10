/** What is drawn from an entrypoint. */
import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { createServer, type ViteDevServer } from "vite"
import type { AwsGraphData } from "../../core/src/processing/graph.ts"

const viewer = new URL("../", import.meta.url)

const resource = (arn: string, type = "AWS::Lambda::Function") => ({
  id: arn,
  arn,
  type,
  name: arn,
  attributes: {},
})
const link = (from: string, to: string) => ({ from, to, kind: "uses" })

/** `api → handler → role → policy`, a second function using the same role. */
const graph = {
  rootIds: ["account"],
  resources: [
    resource("account", "account"),
    ...["api", "handler", "role", "policy", "other"].map((arn) => resource(arn)),
  ],
  links: [
    link("api", "handler"),
    link("handler", "role"),
    link("role", "policy"),
    link("other", "role"),
  ],
  groups: ["api", "handler", "role", "policy", "other"].map((child) => ({
    child,
    parent: "account",
  })),
} as unknown as AwsGraphData

describe("entrypoint", () => {
  let vite: ViteDevServer
  let drawn: (entry?: string, inspectionDepth?: number) => string[]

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
    const { buildDiagramView } = await vite.ssrLoadModule("/src/lib/diagram-view.ts")
    drawn = (entry, inspectionDepth) => {
      const spec = { entrypoint: entry ? { arn: entry } : undefined, inspectionDepth }
      const view = buildDiagramView(graph, spec)
      return view.resources.map((r: { arn: string }) => r.arn).sort()
    }
  })
  after(() => vite.close())

  it("draws everything from the account", () => {
    assert.deepEqual(drawn(), ["account", "api", "handler", "other", "policy", "role"])
  })

  it("draws what leads to a resource and what it reaches, without turning back", () => {
    // `other` is only reached from the role, going the other way
    assert.deepEqual(drawn("handler"), ["account", "api", "handler", "policy", "role"])
    assert.deepEqual(drawn("role"), ["account", "api", "handler", "other", "policy", "role"])
  })

  it("stops at the inspection depth in both ways", () => {
    assert.deepEqual(drawn("handler", 1), ["account", "api", "handler", "role"])
  })
})
