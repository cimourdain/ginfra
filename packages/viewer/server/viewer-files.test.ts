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
    await writeFile(join(root, "team", "b.json"), JSON.stringify({ name: "B" }))
    await writeFile(join(root, "team", "a.json"), "{}")
    await writeFile(
      join(root, "team", "settings.json"),
      JSON.stringify({ appTheme: "nord-light", defaultPreset: "b.json", other: 1 })
    )
  })
  after(() => rm(root, { recursive: true, force: true }))

  it("has no preset and no setting when the default folders are missing", async () => {
    assert.deepEqual(await files().listPresets(), [])
    assert.deepEqual(await files().settings(), {})
  })

  it("reads the presets and the settings of the configured folders", async () => {
    const configured = files({ VIEWER_PRESETS_LOCATION: "team", VIEWER_CONFIG_LOCATION: "team" })
    assert.deepEqual(
      (await configured.listPresets()).map((p) => p.name),
      ["a.json", "B"]
    )
    assert.equal(await configured.readPreset("b.json"), JSON.stringify({ name: "B" }))
    assert.equal(await configured.readPreset("../team/b.json"), undefined)
    assert.deepEqual(await configured.settings(), {
      appTheme: "nord-light",
      defaultPreset: "b.json",
    })
  })

  it("reports a configured folder which is missing", async () => {
    await assert.rejects(files({ VIEWER_PRESETS_LOCATION: "nowhere" }).listPresets())
    await assert.rejects(files({ VIEWER_CONFIG_LOCATION: "nowhere" }).settings())
  })

  it("only writes presets to a local folder", () => {
    assert.equal(files({ VIEWER_PRESETS_LOCATION: "team" }).presetsFolder, join(root, "team"))
    assert.equal(files({ VIEWER_PRESETS_LOCATION: "s3://bucket/p/" }).presetsFolder, undefined)
  })
})
