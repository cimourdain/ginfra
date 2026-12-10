import assert from "node:assert/strict"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, before, describe, it } from "node:test"
import { ViewerFiles } from "./viewer-files.ts"

const DEFAULTS = "models/defaults/viewer-app-settings.defaults.json"
const defaults = { appTheme: "nord", linksOnClick: true, defaultSnapshot: null }

describe("ViewerFiles", () => {
  let root: string
  const files = (env: Record<string, string> = {}) => new ViewerFiles(env, root, {})

  before(async () => {
    root = await mkdtemp(join(tmpdir(), "viewer-files-"))
    await mkdir(join(root, "team"))
    await mkdir(join(root, "mine"))
    await writeFile(join(root, "team", "b.json"), JSON.stringify({ name: "B" }))
    await writeFile(join(root, "team", "a.json"), "{}")
    await writeFile(join(root, "mine", "b.json"), JSON.stringify({ name: "My B" }))
    await writeFile(
      join(root, "team", "settings.json"),
      JSON.stringify({
        appTheme: "nord-light",
        defaultDiagramConfiguration: "b.json",
        other: 1,
        linksOnClick: false,
        defaultSnapshot: 2,
      })
    )
    await writeFile(join(root, "team", "diagram-engine-spec.json"), "{}")
    await mkdir(join(root, "models", "defaults"), { recursive: true })
    await writeFile(join(root, DEFAULTS), JSON.stringify(defaults))
  })
  after(() => rm(root, { recursive: true, force: true }))

  it("has nothing when the default folders are missing", async () => {
    assert.deepEqual(await files().listDiagramConfigurations(), { files: [], errors: [] })
    assert.equal(await files().specFile(), undefined)
    assert.deepEqual(files().diagramConfigurationLocations, ["data/viewer/diagram-configurations"])
    assert.equal(files().locations().diagramEngineSpec, "data/viewer/diagram-engine-spec")
  })

  it("reads the configurations of every location", async () => {
    const configured = files({ VIEWER_DIAGRAM_CONFIGURATIONS_LOCATIONS: "mine, team" })
    const { files: listed } = await configured.listDiagramConfigurations()
    assert.deepEqual(
      listed.map((c) => [c.source, c.file, c.name]),
      [
        ["mine", "b.json", "My B"],
        ["team", "a.json", "a.json"],
        ["team", "b.json", "B"],
        ["team", "diagram-engine-spec.json", "diagram-engine-spec.json"],
        ["team", "settings.json", "settings.json"],
      ]
    )
    assert.equal(
      await configured.readDiagramConfiguration("b.json", "team"),
      JSON.stringify({ name: "B" })
    )
    assert.equal(
      await configured.readDiagramConfiguration("b.json"),
      JSON.stringify({ name: "My B" })
    )
    assert.equal(await configured.readDiagramConfiguration("../team/b.json", "team"), undefined)
    await assert.rejects(configured.readDiagramConfiguration("b.json", "elsewhere"))
  })

  it("merges the file a configuration extends", async () => {
    await mkdir(join(root, "ext"), { recursive: true })
    await writeFile(
      join(root, "ext", "base.json"),
      JSON.stringify({ name: "Base", description: "d", options: { config: "x", other: 1 } })
    )
    await writeFile(
      join(root, "ext", "child.json"),
      JSON.stringify({ extends: "./base.json", options: { config: "y" } })
    )
    const configured = files({ VIEWER_DIAGRAM_CONFIGURATIONS_LOCATIONS: "ext" })
    assert.deepEqual(JSON.parse((await configured.readDiagramConfiguration("child.json")) ?? ""), {
      name: "Base",
      description: "d",
      options: { config: "y", other: 1 },
    })
    const { files: listed } = await configured.listDiagramConfigurations()
    assert.deepEqual(
      listed.map((c) => [c.file, c.name]),
      [
        ["base.json", "Base"],
        ["child.json", "Base"],
      ]
    )
  })

  it("reads the settings of the file, over the defaults it extends", async () => {
    await writeFile(
      join(root, "team", "settings.json"),
      JSON.stringify({
        extends: "../" + DEFAULTS,
        appTheme: "nord-light",
        defaultDiagramConfiguration: "b.json",
        other: 1,
        linksOnClick: false,
        defaultSnapshot: 2,
      })
    )
    const configured = files({ VIEWER_APP_SETTINGS_FILEPATH: "team/settings.json" })
    assert.deepEqual(await configured.settings(), {
      appTheme: "nord-light",
      defaultDiagramConfiguration: "b.json",
      linksOnClick: false,
    })
    assert.equal(configured.locations().config, "team/settings.json")
  })

  it("gives the defaults when the settings file does not exist yet", async () => {
    const configured = files({ VIEWER_APP_SETTINGS_FILEPATH: "nowhere/settings.json" })
    assert.deepEqual(await configured.settings(), defaults)
  })

  it("saves the settings, keeping the other keys and the extends of the file", async () => {
    const configured = files({ VIEWER_APP_SETTINGS_FILEPATH: "saved/settings.json" })
    await configured.saveSettings({ diagramTheme: "dark", defaultSnapshot: "a.json" })
    await configured.saveSettings({ linksOnClick: false, defaultSnapshot: null })
    assert.deepEqual(JSON.parse(await readFile(join(root, "saved", "settings.json"), "utf-8")), {
      extends: "../" + DEFAULTS,
      diagramTheme: "dark",
      linksOnClick: false,
    })
    assert.deepEqual(await configured.settings(), {
      ...defaults,
      diagramTheme: "dark",
      linksOnClick: false,
    })
    await assert.rejects(configured.saveSettings({ nope: 1 }), /Unknown setting/)
    await assert.rejects(configured.saveSettings({ linksOnClick: "no" }), /must be a boolean/)
    for (const value of [
      "a.json",
      [{ snapshot: "a.json" }],
      [{ snapshot: "", diagramConfiguration: "v" }],
    ]) {
      await assert.rejects(
        configured.saveSettings({ snapshotDiagramConfigurations: value }),
        /must be a list/
      )
    }
    const records = [{ snapshot: "a.json", diagramConfiguration: "v.json" }]
    await configured.saveSettings({ snapshotDiagramConfigurations: records })
    assert.deepEqual((await configured.settings()).snapshotDiagramConfigurations, records)
    await configured.saveSettings({ snapshotDiagramConfigurations: null })
    await assert.rejects(
      files({ VIEWER_APP_SETTINGS_FILEPATH: "saved/settings.yaml" }).saveSettings({}),
      /must be a .json file/
    )
  })

  it("writes nothing when read-only", async () => {
    const readOnly = new ViewerFiles(
      {
        VIEWER_APP_SETTINGS_FILEPATH: "team/settings.json",
        VIEWER_DIAGRAM_CONFIGURATIONS_LOCATIONS: "mine",
      },
      root,
      {},
      { readOnly: true }
    )
    assert.equal(readOnly.configWritable, false)
    assert.deepEqual(readOnly.writableDiagramConfigurationLocations, [])
    const { files: listed } = await readOnly.listDiagramConfigurations()
    assert.deepEqual(
      listed.map((c) => c.writable),
      [false]
    )
    await assert.rejects(readOnly.saveSettings({}), /read-only/)
  })

  it("saves and reads results, under their names only", async () => {
    const hash = "a".repeat(64)
    const name = `diagram-${hash}-${hash}.json`
    const configured = files({ VIEWER_PROCESSED_DIAGRAM_LOCATION: "results" })
    assert.equal(await configured.readResult(name), undefined)
    await configured.saveResult(name, Buffer.from("{}"))
    assert.equal(await configured.readResult(name), "{}")
    assert.equal(await files().readResult(name), undefined)
    assert.equal(await configured.readResult("../team/b.json"), undefined)
    await assert.rejects(configured.saveResult("../b.json", Buffer.from("{}")), /Invalid/)
  })

  it("only writes to local folders", () => {
    const configured = files({
      VIEWER_DIAGRAM_CONFIGURATIONS_LOCATIONS: "s3://bucket/p/,team",
    })
    assert.equal(configured.writableFolder(), join(root, "team"))
    assert.equal(configured.writableFolder("team"), join(root, "team"))
    assert.equal(configured.writableFolder("s3://bucket/p/"), undefined)
    assert.equal(configured.writableFolder("mine"), undefined)
    assert.deepEqual(configured.writableDiagramConfigurationLocations, ["team"])
  })
})

describe("ViewerFiles application settings folder", () => {
  let root: string
  const files = (env: Record<string, string> = {}) => new ViewerFiles(env, root, {})
  const folder = () => join(root, "data", "viewer", "app-settings")
  const extending = (base: string, own: object = {}) => JSON.stringify({ extends: base, ...own })

  before(async () => {
    root = await mkdtemp(join(tmpdir(), "viewer-app-settings-"))
    await mkdir(join(root, "models", "defaults"), { recursive: true })
    await writeFile(
      join(root, DEFAULTS),
      JSON.stringify({ $schema: "../x.json", ...defaults, unknown: 1, diagramTheme: 3 })
    )
  })
  after(() => rm(root, { recursive: true, force: true }))

  it("creates a settings.json extending the defaults when the folder has no file", async () => {
    assert.deepEqual(await files().settings(), defaults)
    assert.deepEqual(JSON.parse(await readFile(join(folder(), "settings.json"), "utf-8")), {
      extends: "../../../" + DEFAULTS,
    })
  })

  it("saves in that file and reads the result", async () => {
    await files().saveSettings({ appTheme: "nord-light" })
    assert.deepEqual(await files().settings(), { ...defaults, appTheme: "nord-light" })
    await files().saveSettings({ appTheme: null })
    assert.deepEqual(await files().settings(), defaults)
  })

  it("uses the file nothing else extends", async () => {
    await writeFile(
      join(folder(), "base.json"),
      extending("../../../" + DEFAULTS, { linksOnClick: false })
    )
    await writeFile(
      join(folder(), "settings.json"),
      extending("./base.json", { appTheme: "nord-light" })
    )
    assert.deepEqual(await files().settings(), {
      ...defaults,
      linksOnClick: false,
      appTheme: "nord-light",
    })
    await files().saveSettings({ diagramTheme: "dark" })
    assert.deepEqual(JSON.parse(await readFile(join(folder(), "settings.json"), "utf-8")), {
      extends: "./base.json",
      appTheme: "nord-light",
      diagramTheme: "dark",
    })
  })

  it("is told which file to use when several files extend nothing", async () => {
    await writeFile(join(folder(), "other.json"), "{}")
    await assert.rejects(files().settings(), /cannot be resolved/)
    assert.equal(files().configWritable, false)
    const explicit = files({ VIEWER_APP_SETTINGS_FILEPATH: "data/viewer/app-settings/base.json" })
    assert.equal((await explicit.settings()).linksOnClick, false)
  })

  it("does not create a file when read-only", async () => {
    const empty = await mkdtemp(join(tmpdir(), "viewer-app-settings-empty-"))
    try {
      await mkdir(join(empty, "models", "defaults"), { recursive: true })
      await writeFile(join(empty, DEFAULTS), JSON.stringify(defaults))
      const readOnly = new ViewerFiles({}, empty, {}, { readOnly: true })
      assert.deepEqual(await readOnly.settings(), defaults)
    } finally {
      await rm(empty, { recursive: true, force: true })
    }
  })
})

describe("ViewerFiles diagram engine spec", () => {
  let root: string
  const files = (env: Record<string, string> = {}) => new ViewerFiles(env, root, {})
  const folder = () => join(root, "data", "viewer", "diagram-engine-spec")

  before(async () => {
    root = await mkdtemp(join(tmpdir(), "viewer-engine-spec-"))
    await mkdir(folder(), { recursive: true })
  })
  after(() => rm(root, { recursive: true, force: true }))

  it("has none without a file", async () => {
    assert.equal(await files().specFile(), undefined)
  })

  it("takes the file nothing else extends", async () => {
    await writeFile(join(folder(), "default.json"), JSON.stringify({ extends: "../x.json" }))
    assert.equal(await files().specFile(), join(folder(), "default.json"))
    await writeFile(join(folder(), "mine.yaml"), "extends: ./default.json\n")
    assert.equal(await files().specFile(), join(folder(), "mine.yaml"))
  })

  it("fails when several files extend nothing", async () => {
    await writeFile(join(folder(), "other.json"), "{}")
    await assert.rejects(files().specFile(), /cannot be resolved/)
  })
})
