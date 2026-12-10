/**
 * The hand-written JSON schemas of `models/`, checked against the repository's examples
 * and, for the diagram configuration, against the parser of the viewer.
 */
import assert from "node:assert/strict"
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, before, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { createServer, type ViteDevServer } from "vite"
import { resolveConfig } from "../../core/src/config-loader.ts"

const root = new URL("../../../", import.meta.url)
const read = (path: string) => readFile(new URL(path, root), "utf-8")

/** The code blocks of a language in a documentation page. */
const examples = async (page: string, language: string) =>
  [...(await read(page)).matchAll(new RegExp("^```" + language + "\\n(.*?)^```", "gms"))].map(
    (m) => m[1]
  )

let dir: string
before(async () => {
  dir = await mkdtemp(join(tmpdir(), "json-schemas-"))
})
after(() => rm(dir, { recursive: true, force: true }))

/** Validates a document (JSON or YAML text) against a schema of the repository. */
async function validate(schema: string, content: string, extension = "json") {
  const path = join(dir, `document.${extension}`)
  await writeFile(path, content)
  return resolveConfig(new URL(`models/${schema}.schema.json`, root), [path])
}

/** Validates a file of the repository, with the files it extends, against a schema. */
const validateFile = (schema: string, path: string) =>
  resolveConfig(new URL(`models/${schema}.schema.json`, root), [fileURLToPath(new URL(path, root))])

describe("the files of the repository which extend the defaults", () => {
  it("resolve to valid configurations", async () => {
    const inspector = await validateFile("inspector-config", "data/inspector/config/default.json")
    assert.ok(inspector.namePrefix)
    const engine = await validateFile(
      "viewer-diagram-engine-spec",
      "data/viewer/diagram-engine-spec/default.json"
    )
    assert.ok(engine.defaults)
    const settings = await validateFile(
      "viewer-app-settings",
      "data/viewer/app-settings/aws-showcase.json"
    )
    assert.equal(settings.diagramTheme, "dark")
    assert.equal(settings.linksOnClick, true)
    const configuration = await validateFile(
      "viewer-diagram-configuration",
      "data/viewer/diagram-configurations/default.json"
    )
    assert.equal(configuration.name, "Default")
    const examples = await validateFile(
      "viewer-diagram-configuration",
      "data/viewer/diagram-configurations/examples-default.json"
    )
    assert.equal((examples as { options: { linksOnClick: boolean } }).options.linksOnClick, false)
  })
})

describe("snapshot schema", () => {
  it("accepts the showcase snapshot and the example of the documentation", async () => {
    await validate("snapshot", await read("data/snapshots/aws-showcase.json"))
    for (const file of await readdir(new URL("../../../data/snapshots/", import.meta.url))) {
      if (file.startsWith("link-")) await validate("snapshot", await read(`data/snapshots/${file}`))
    }
    const [example] = await examples("docs/en/snapshots/aws.md", "json")
    await validate("snapshot", example)
  })

  it("rejects groups, links and incomplete resources", async () => {
    const snapshot = (result: object) =>
      JSON.stringify({
        version: 1,
        name: "n",
        generatedAt: "2026-01-01T00:00:00Z",
        "Amazon Web Services": {
          p: { config: {}, result: { generatedAt: "", rootId: "a", resources: {}, ...result } },
        },
      })
    await validate("snapshot", snapshot({}))
    for (const result of [{ groups: [] }, { links: [] }, { resources: { a: { id: "a" } } }]) {
      await assert.rejects(validate("snapshot", snapshot(result)), /schema validation/)
    }
  })
})

describe("viewer application settings schema", () => {
  it("accepts the defaults and the settings of the documentation", async () => {
    await validateFile("viewer-app-settings", "models/defaults/viewer-app-settings.defaults.json")
    const [example] = await examples("docs/en/viewer/viewer-configuration.md", "json")
    await validate("viewer-app-settings", example)
  })

  it("rejects unknown keys and values of the wrong type", async () => {
    for (const settings of [
      { nope: 1 },
      { appTheme: "pink" },
      { snapshotDiagramConfigurations: [{}] },
    ]) {
      await assert.rejects(
        validate("viewer-app-settings", JSON.stringify(settings)),
        /schema validation/
      )
    }
  })
})

describe("diagram configuration schema", () => {
  let vite: ViteDevServer
  let parse: (text: string) => { errors: unknown[] }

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
    const { parseAdvancedConfig } = await vite.ssrLoadModule("/src/lib/advanced-config.ts")
    // the showcase names the groups generated for the services of the showcase snapshot
    const snapshot = JSON.parse(await read("data/snapshots/aws-showcase.json"))
    const resources = Object.values(snapshot["Amazon Web Services"]).flatMap((inspection) =>
      Object.values((inspection as { result: { resources: object } }).result.resources)
    )
    const context = { resources, themes: ["light", "dark"], color: (v: string) => v }
    parse = (text) => parseAdvancedConfig(text, context)
  })
  after(() => vite.close())

  /** The schema and the parser must agree. */
  async function check(text: string, valid: boolean) {
    assert.equal(parse(text).errors.length === 0, valid, `parser, on:\n${text}`)
    const validation = validate("diagram-configuration", text, "yaml")
    if (valid) await validation
    else await assert.rejects(validation, /schema validation/, `schema, on:\n${text}`)
  }

  it("accepts the showcase configuration and the example of the documentation", async () => {
    const showcase = JSON.parse(
      await read("data/viewer/diagram-configurations/aws-showcase.json")
    ) as { options: { config: string } }
    await check(showcase.options.config, true)
    await validateFile(
      "viewer-diagram-configuration",
      "data/viewer/diagram-configurations/aws-showcase.json"
    )
    await check((await examples("docs/en/viewer/configuration.md", "yaml"))[0], true)
  })

  it("has defaults which are valid and the ones of the viewer", async () => {
    await validateFile(
      "viewer-diagram-configuration",
      "models/defaults/viewer-diagram-configuration.defaults.json"
    )
    const { options } = JSON.parse(
      await read("models/defaults/viewer-diagram-configuration.defaults.json")
    )
    const { DEFAULT_CONFIG } = await vite.ssrLoadModule("/src/lib/advanced-config.ts")
    await check(options.config, true)
    assert.equal(options.config, DEFAULT_CONFIG)
  })

  it("agrees with the parser on valid configurations", async () => {
    for (const text of [
      "diagram:\ngroups:\nlayout:\n",
      "diagram:\n  inspection-depth: 0\n  styles:\n    resources:\n      default: { spacing: 24 }\n",
      "diagram:\n  styles:\n    links:\n      default: { label-text-font-size: 12px }\n",
      "groups:\n  a:\n    filters: [{ attribute: name, regex: x }]\nlayout:\n  rows:\n    - columns: [{ key: a, direction: vERTICAL, split-after-count: }]\n",
      "groups:\n  top: {}\n  lambda: { parent: top }\nlayout:\n  rows:\n    - columns: [{ key: 'apigateway/api/[^/]+' }]\n",
      "groups:\n  top: {}\n  a:\n    parent: top\n    filters: [{ attribute: name, regex: x }]\nlayout:\n  rows:\n    - columns: [{ key: top }, { rows: [] }]\n",
    ]) {
      await check(text, true)
    }
  })

  it("agrees with the parser on invalid configurations", async () => {
    for (const text of [
      "nope: 1\n",
      "diagram:\n  inspection-depth: -1\n",
      "diagram:\n  entrypoint: ' '\n",
      "diagram:\n  auto-group-resources: yes please\n",
      "diagram:\n  filters: [{ attribute: name }]\n",
      "diagram:\n  styles:\n    resources:\n      default: { spacing: 10 }\n",
      "diagram:\n  styles:\n    resources:\n      custom: [{ name: x }]\n",
      "groups:\n  a/b:\n    filters: [{ attribute: name, regex: x }]\n",
      "groups:\n  a:\n    filters: []\n",
      "groups:\n  a:\n    filters: [{ attribute: name, regex: x }]\n    layout-disposition: { direction: vertical }\n",
      "layout:\n  rows:\n    - columns: [lambda]\n",
      "layout:\n  rows:\n    - columns: [{ key: lambda, direction: diagonal }]\n",
      "layout:\n  rows:\n    - columns: [{ direction: vertical }]\n",
      "layout:\n  rows:\n    - {}\n",
    ]) {
      await check(text, false)
    }
  })
})
