import assert from "node:assert/strict"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, before, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { resolveViewerConfig } from "./viewer-config.ts"

const DEFAULTS = fileURLToPath(
  new URL("../../../models/defaults/viewer-config.defaults.json", import.meta.url)
)

describe("resolveViewerConfig", () => {
  let dir: string
  const file = async (name: string, content: string) => {
    await writeFile(join(dir, name), content)
    return join(dir, name)
  }

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "viewer-config-"))
  })
  after(() => rm(dir, { recursive: true, force: true }))

  it("accepts an override holding only what it changes", async () => {
    const override = await file("viewer-config.mine.yaml", "defaults:\n  link:\n    width: 3\n")
    const defaults = await resolveViewerConfig([DEFAULTS])
    const spec = await resolveViewerConfig([DEFAULTS, override])
    assert.equal(spec.defaults.link.width, 3)
    assert.equal(spec.defaults.link.color, defaults.defaults.link.color)
    assert.deepEqual(spec.rules, defaults.rules)
  })

  it("rejects an override with an unknown key or a wrong type", async () => {
    for (const content of ['{ "nope": 1 }', '{ "defaults": { "link": { "width": "wide" } } }']) {
      const override = await file("viewer-config.bad.json", content)
      await assert.rejects(resolveViewerConfig([DEFAULTS, override]), /viewer-config\.bad\.json/)
    }
  })

  it("rejects a file which is not a mapping", async () => {
    const override = await file("viewer-config.list.json", "[]")
    await assert.rejects(resolveViewerConfig([DEFAULTS, override]), /must be a mapping/)
  })

  it("still requires the merged configuration to be complete", async () => {
    const alone = await file("viewer-config.alone.json", '{ "rules": [] }')
    await assert.rejects(resolveViewerConfig([alone]), /defaults/)
  })
})
