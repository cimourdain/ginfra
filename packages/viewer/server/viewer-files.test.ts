import assert from "node:assert/strict"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, before, describe, it } from "node:test"
import { ViewerFiles } from "./viewer-files.ts"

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
        defaultDiagramViewConfig: "b.json",
        other: 1,
        linksOnClick: false,
        defaultSnapshot: 2,
      })
    )
    await writeFile(join(root, "team", "viewer-config.team.json"), "{}")
  })
  after(() => rm(root, { recursive: true, force: true }))

  it("has nothing when the default folders are missing", async () => {
    assert.deepEqual(await files().listDiagramViewConfigs(), { files: [], errors: [] })
    assert.deepEqual(await files().settings(), {})
    assert.deepEqual(await files().specFiles(), [])
    assert.equal(files().configLocation, "data/viewer/config")
    assert.deepEqual(files().diagramViewConfigLocations, ["data/viewer/diagram-view-configs"])
  })

  it("reads the configurations of every location", async () => {
    const configured = files({ VIEWER_DIAGRAM_VIEWS_CONFIG_LOCATIONS: "mine, team" })
    const { files: listed } = await configured.listDiagramViewConfigs()
    assert.deepEqual(
      listed.map((c) => [c.source, c.file, c.name]),
      [
        ["mine", "b.json", "My B"],
        ["team", "a.json", "a.json"],
        ["team", "b.json", "B"],
        ["team", "viewer-config.team.json", "viewer-config.team.json"],
      ]
    )
    assert.equal(
      await configured.readDiagramViewConfig("b.json", "team"),
      JSON.stringify({ name: "B" })
    )
    assert.equal(await configured.readDiagramViewConfig("b.json"), JSON.stringify({ name: "My B" }))
    assert.equal(await configured.readDiagramViewConfig("../team/b.json", "team"), undefined)
    await assert.rejects(configured.readDiagramViewConfig("b.json", "elsewhere"))
  })

  it("reads the settings and the viewer-config.* files of the configuration location", async () => {
    const configured = files({ VIEWER_CONFIG_LOCATION: "team" })
    assert.deepEqual(await configured.settings(), {
      appTheme: "nord-light",
      defaultDiagramViewConfig: "b.json",
      linksOnClick: false,
    })
    assert.deepEqual(await configured.specFiles(), [join(root, "team", "viewer-config.team.json")])
  })

  it("reports a configured folder which is missing", async () => {
    const configured = files({
      VIEWER_DIAGRAM_VIEWS_CONFIG_LOCATIONS: "nowhere,mine",
      VIEWER_CONFIG_LOCATION: "nowhere",
    })
    const { files: listed, errors } = await configured.listDiagramViewConfigs()
    assert.equal(listed.length, 1)
    assert.deepEqual(
      errors.map((e) => e.source),
      ["nowhere"]
    )
    await assert.rejects(configured.settings())
    await assert.rejects(configured.specFiles())
  })

  it("saves the settings, keeping the other keys of the file", async () => {
    const configured = files({ VIEWER_CONFIG_LOCATION: "saved" })
    await configured.saveSettings({ diagramTheme: "dark", defaultSnapshot: "a.json" })
    await configured.saveSettings({ linksOnClick: false, defaultSnapshot: null })
    assert.deepEqual(await configured.settings(), { diagramTheme: "dark", linksOnClick: false })
    await assert.rejects(configured.saveSettings({ nope: 1 }), /Unknown setting/)
    await assert.rejects(configured.saveSettings({ linksOnClick: "no" }), /must be a boolean/)
    for (const value of ["a.json", [{ snapshot: "a.json" }], [{ snapshot: "", viewConfig: "v" }]]) {
      await assert.rejects(
        configured.saveSettings({ snapshotViewConfigs: value }),
        /must be a list/
      )
    }
    const records = [{ snapshot: "a.json", viewConfig: "v.json" }]
    await configured.saveSettings({ snapshotViewConfigs: records })
    assert.deepEqual((await configured.settings()).snapshotViewConfigs, records)
    await configured.saveSettings({ snapshotViewConfigs: null })
    await assert.rejects(
      files({ VIEWER_CONFIG_LOCATION: "s3://bucket/c/" }).saveSettings({}),
      /read-only/
    )
  })

  it("writes nothing when read-only", async () => {
    const readOnly = new ViewerFiles(
      { VIEWER_CONFIG_LOCATION: "team", VIEWER_DIAGRAM_VIEWS_CONFIG_LOCATIONS: "mine" },
      root,
      {},
      { readOnly: true }
    )
    assert.equal(readOnly.configWritable, false)
    assert.deepEqual(readOnly.writableDiagramViewConfigLocations, [])
    const { files: listed } = await readOnly.listDiagramViewConfigs()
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
      VIEWER_DIAGRAM_VIEWS_CONFIG_LOCATIONS: "s3://bucket/p/,team",
    })
    assert.equal(configured.writableFolder(), join(root, "team"))
    assert.equal(configured.writableFolder("team"), join(root, "team"))
    assert.equal(configured.writableFolder("s3://bucket/p/"), undefined)
    assert.equal(configured.writableFolder("mine"), undefined)
    assert.deepEqual(configured.writableDiagramViewConfigLocations, ["team"])
  })
})
