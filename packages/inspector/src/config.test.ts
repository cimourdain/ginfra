import assert from "node:assert/strict"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, it } from "node:test"
import { resolveConfig } from "@ginfra/core"
import type { AwsInspectionConfig } from "./aws/types.js"
import { checkInspection, parseTagFilters } from "./config.js"

const check = (filters: unknown) => checkInspection("p", { filters } as AwsInspectionConfig)

describe("checkInspection", () => {
  it("accepts tags and anyOf alternatives", () => {
    assert.doesNotThrow(() => check({ tags: { a: "x" }, anyOf: [{ tags: { b: null } }] }))
    assert.doesNotThrow(() => check(undefined))
  })

  it("rejects the filters it cannot apply", () => {
    assert.throws(() => check({ anyof: [] }), /unknown key "filters.anyof"/)
    assert.throws(() => check({ anyOf: [] }), /non-empty list/)
    assert.throws(() => check({ anyOf: [{ tags: {} }] }), /anyOf\[0\].tags" is empty/)
    assert.throws(() => check({ anyOf: [{ tag: {} }] }), /unknown key "filters.anyOf\[0\].tag"/)
    assert.throws(() => check({ tags: [{ key: "a" }] }), /must be a map/)
    assert.throws(() => check({ tags: { a: true } }), /"filters.tags.a" must be a string/)
  })
})

describe("parseTagFilters", () => {
  it("reads Key=Value and Key", () => {
    assert.deepEqual(parseTagFilters(["a=1=2", "b", "c="]), { a: "1=2", b: null, c: "" })
  })
})

describe("inspector configuration schema", () => {
  const root = new URL("../../../", import.meta.url)
  const schema = new URL("models/inspector-config.schema.json", root)

  /** Validates one configuration against the schema. */
  async function validate(config: unknown) {
    const dir = await mkdtemp(join(tmpdir(), "inspector-config-"))
    try {
      await writeFile(join(dir, "config.json"), JSON.stringify(config))
      return await resolveConfig(schema, [join(dir, "config.json")])
    } finally {
      await rm(dir, { recursive: true })
    }
  }
  const configWith = (filters: unknown) => ({
    cloudProvidersInspections: { aws: { p: { filters } } },
  })

  it("accepts the default configuration files of the repository", async () => {
    for (const file of ["inspector-config.defaults.json", "inspector-config.defaults.aws.json"]) {
      await resolveConfig(schema, [new URL(`models/defaults/${file}`, root).pathname])
    }
  })

  it("agrees with checkInspection on the filters", async () => {
    for (const filters of [{}, { tags: {} }, { tags: { a: null }, anyOf: [{ tags: { b: "" } }] }]) {
      assert.doesNotThrow(() => check(filters))
      await validate(configWith(filters))
    }
    for (const filters of [
      { anyof: [] },
      { anyOf: [] },
      { anyOf: [{ tags: {} }] },
      { anyOf: [{ tag: {} }] },
      { tags: [{ key: "a" }] },
      { tags: { a: true } },
    ]) {
      assert.throws(() => check(filters))
      await assert.rejects(validate(configWith(filters)), /schema validation/)
    }
  })
})
