/** How the diagram configuration places the groups: parents of generated groups, table columns. */
import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { createServer, type ViteDevServer } from "vite"
import type { LayoutContainer, LayoutResult } from "../src/lib/layout.ts"

const viewer = new URL("../", import.meta.url)

const resource = (service: string, type: string, name: string) => ({
  id: name,
  arn: `arn:aws:${service}:eu-west-1:123456789012:${name}`,
  type,
  name,
  attributes: {},
})
const resources = [
  ...["a", "b", "c", "d", "e"].map((n) => resource("lambda", "AWS::Lambda::Function", n)),
  resource("sns", "AWS::SNS::Topic", "topic"),
  resource("sqs", "AWS::SQS::Queue", "queue"),
]

describe("diagram configuration layout", () => {
  let vite: ViteDevServer
  let draw: (config: string) => Promise<LayoutResult>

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
    const { parseAdvancedConfig } = await vite.ssrLoadModule("/src/lib/advanced-config.ts")
    const { buildEffectiveSpec } = await vite.ssrLoadModule("/src/lib/options.ts")
    const { computeLayout } = await vite.ssrLoadModule("/src/lib/layout.ts")
    draw = (config) => {
      const parsed = parseAdvancedConfig(config, { resources, themes: [], color: String })
      assert.deepEqual(parsed.errors, [])
      const spec = buildEffectiveSpec({ defaults: {}, rules: [] }, parsed.options)
      const blocks = resources.map((r) => ({ resource: r, render: { as: "block" } }))
      return computeLayout(blocks, [], [], spec)
    }
  })
  after(() => vite.close())

  const group = (layout: LayoutResult, key: string): LayoutContainer =>
    layout.containers.find((c) => c.groupKey === key)!

  const inside = (a: LayoutContainer, b: LayoutContainer) =>
    a.x > b.x && a.y > b.y && a.x + a.width < b.x + b.width && a.y + a.height < b.y + b.height

  /** Number of distinct columns and rows of the resources of a group. */
  const grid = ({ children }: LayoutContainer) => [
    new Set(children.map((n) => n.x)).size,
    new Set(children.map((n) => n.y)).size,
  ]

  it("puts generated groups in the parent their settings name", async () => {
    const layout = await draw(
      "groups:\n  messaging: { name: Messaging }\n  sns: { parent: messaging }\n  sqs: { parent: messaging, name: Queues }\n"
    )
    const messaging = group(layout, "messaging")
    assert.ok(inside(group(layout, "sns"), messaging))
    assert.ok(inside(group(layout, "sqs"), messaging))
    assert.equal(group(layout, "sns").label, "SNS")
    assert.equal(group(layout, "sqs").label, "Queues")
    assert.equal(layout.containers.length, 4) // with lambda
  })

  it("lays the resources of a group out as its column says", async () => {
    const column = (cell: string) => `layout:\n  rows:\n    - columns: [${cell}]\n`
    assert.deepEqual(grid(group(await draw(column("{ key: lambda }")), "lambda")), [5, 1])
    const vertical = column("{ key: lambda, direction: Vertical, split-after-count: 3 }")
    assert.deepEqual(grid(group(await draw(vertical), "lambda")), [2, 3])
    const matched = column("{ key: 'lam.*', split-after-count: 2 }")
    assert.deepEqual(grid(group(await draw(matched), "lambda")), [2, 3])
  })

  it("leaves a group the table names to its own column, whatever a regex matches", async () => {
    const layout = await draw(
      "layout:\n  rows:\n    - columns: [{ key: 's.*' }]\n    - columns: [{ key: sqs }]\n"
    )
    assert.ok(group(layout, "sns").y < group(layout, "sqs").y)
    assert.ok(group(layout, "sqs").y < group(layout, "lambda").y)
  })
})
