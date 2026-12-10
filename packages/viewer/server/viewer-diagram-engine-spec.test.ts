import assert from "node:assert/strict"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, before, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { resolveDiagramEngineSpec } from "./viewer-diagram-engine-spec.ts"

const DEFAULTS = fileURLToPath(
  new URL("../../../models/defaults/viewer-diagram-engine-spec.defaults.json", import.meta.url)
)

describe("resolveDiagramEngineSpec", () => {
  let dir: string
  const file = async (name: string, content: string) => {
    await writeFile(join(dir, name), content)
    return join(dir, name)
  }

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "viewer-diagram-engine-spec-"))
  })
  after(() => rm(dir, { recursive: true, force: true }))

  it("accepts an override holding only what it changes", async () => {
    const override = await file(
      "viewer-diagram-engine-spec.mine.yaml",
      "defaults:\n  link:\n    width: 3\n"
    )
    const defaults = await resolveDiagramEngineSpec([DEFAULTS])
    const spec = await resolveDiagramEngineSpec([DEFAULTS, override])
    assert.equal(spec.defaults.link.width, 3)
    assert.equal(spec.defaults.link.color, defaults.defaults.link.color)
    assert.deepEqual(spec.rules, defaults.rules)
  })

  it("rejects an override with an unknown key or a wrong type", async () => {
    for (const content of ['{ "nope": 1 }', '{ "defaults": { "link": { "width": "wide" } } }']) {
      const override = await file("viewer-diagram-engine-spec.bad.json", content)
      await assert.rejects(
        resolveDiagramEngineSpec([DEFAULTS, override]),
        /viewer-diagram-engine-spec\.bad\.json/
      )
    }
  })

  it("rejects a file which is not a mapping", async () => {
    const override = await file("viewer-diagram-engine-spec.list.json", "[]")
    await assert.rejects(resolveDiagramEngineSpec([DEFAULTS, override]), /must be a mapping/)
  })

  it("still requires the merged configuration to be complete", async () => {
    const alone = await file("viewer-diagram-engine-spec.alone.json", '{ "rules": [] }')
    await assert.rejects(resolveDiagramEngineSpec([alone]), /defaults/)
  })
})
