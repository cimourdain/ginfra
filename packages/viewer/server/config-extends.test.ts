import assert from "node:assert/strict"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, before, describe, it } from "node:test"
import { leafFiles, resolveConfig, resolveExtends } from "../../core/src/config-loader.ts"

describe("configuration files which extend others", () => {
  let dir: string
  const write = (name: string, content: unknown) =>
    writeFile(join(dir, name), typeof content === "string" ? content : JSON.stringify(content))

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "config-extends-"))
    await mkdir(join(dir, "sub"))
  })
  after(() => rm(dir, { recursive: true, force: true }))

  it("merges the base first, then the file, and drops `extends`", async () => {
    await write("base.json", { a: 1, nested: { x: 1, y: 1 }, list: [1] })
    await write("child.json", { extends: "./base.json", b: 2, nested: { y: 2 }, list: [2] })
    assert.deepEqual(await resolveExtends(join(dir, "child.json")), {
      a: 1,
      b: 2,
      nested: { x: 1, y: 2 },
      list: [2],
    })
  })

  it("follows a chain, relative to each file, with later bases winning", async () => {
    await write("one.json", { v: "one", one: true })
    await write("sub/two.yaml", "v: two\ntwo: true\n")
    await write("sub/chain.json", { extends: ["../one.json", "./two.yaml"], own: true })
    await write("top.json", { extends: "./sub/chain.json", top: true })
    assert.deepEqual(await resolveExtends(join(dir, "top.json")), {
      v: "two",
      one: true,
      two: true,
      own: true,
      top: true,
    })
  })

  it("rejects loops and a malformed `extends`", async () => {
    await write("a.json", { extends: "./b.json" })
    await write("b.json", { extends: "./a.json" })
    await assert.rejects(resolveExtends(join(dir, "a.json")), /extend each other/)
    await write("bad.json", { extends: 3 })
    await assert.rejects(resolveExtends(join(dir, "bad.json")), /must be a path/)
  })

  it("validates the merged result of a resolved file", async () => {
    const schema = new URL(`file://${join(dir, "schema.json")}`)
    await write("schema.json", {
      type: "object",
      properties: { a: { type: "number" } },
      additionalProperties: false,
    })
    await write("ok.json", { extends: "./base-a.json" })
    await write("base-a.json", { a: 1 })
    assert.deepEqual(await resolveConfig(schema, [join(dir, "ok.json")]), { a: 1 })
    await write("ko.json", { extends: "./base-a.json", b: 1 })
    await assert.rejects(resolveConfig(schema, [join(dir, "ko.json")]), /schema validation/)
  })

  it("finds the files of a folder which nothing extends", async () => {
    const folder = join(dir, "leaves")
    await mkdir(folder)
    await writeFile(join(folder, "a.json"), "{}")
    await writeFile(join(folder, "b.json"), JSON.stringify({ extends: "./a.json" }))
    await writeFile(join(folder, "c.json"), JSON.stringify({ extends: "../one.json" }))
    await writeFile(join(folder, "notes.txt"), "")
    assert.deepEqual(leafFiles(folder, /\.json$/), {
      files: ["a.json", "b.json", "c.json"],
      leaves: ["b.json", "c.json"],
    })
    assert.deepEqual(leafFiles(join(dir, "missing"), /\.json$/), { files: [], leaves: [] })
  })
})
