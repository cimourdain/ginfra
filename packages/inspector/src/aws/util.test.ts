import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { Context } from "./types.js"
import { candidate, decodePolicyDocument, mapLimit, plain, tagsOf, without } from "./util.js"

const ctx: Context = {
  accountId: "123456789012",
  region: "eu-west-1",
  regions: ["eu-west-1"],
  globalRegion: "eu-west-1",
  warn: () => {},
  info: () => {},
}

describe("plain", () => {
  it("drops $metadata, turns dates into ISO strings and drops undefined", () => {
    const out = plain({
      $metadata: { a: 1 },
      at: new Date("2025-02-20T15:08:23Z"),
      x: undefined,
      n: 1,
    })
    assert.deepEqual(out, { at: "2025-02-20T15:08:23.000Z", n: 1 })
  })
})

describe("without", () => {
  it("drops the given keys", () => {
    assert.deepEqual(without({ a: 1, Tags: [], b: 2 }, "Tags"), { a: 1, b: 2 })
  })
})

describe("tagsOf", () => {
  it("reads Key/Value and key/value lists", () => {
    assert.deepEqual(
      tagsOf([
        { Key: "a", Value: "1" },
        { key: "b", value: "2" },
      ]),
      { a: "1", b: "2" }
    )
    assert.deepEqual(tagsOf(undefined), {})
  })
})

describe("candidate", () => {
  it("adds the account and the region to the attributes", () => {
    const c = candidate(ctx, { arn: "arn:x", type: "T", name: "n", attributes: { a: 1 } })
    assert.deepEqual(c.resource.attributes, {
      a: 1,
      accountId: "123456789012",
      region: "eu-west-1",
    })
    assert.equal(c.resource.id, "arn:x")
  })

  it("leaves the region out of a global resource", () => {
    const c = candidate(ctx, { arn: "arn:x", type: "T", name: "n", attributes: {}, region: null })
    assert.deepEqual(c.resource.attributes, { accountId: "123456789012" })
  })
})

describe("decodePolicyDocument", () => {
  it("decodes the URL-encoded documents of IAM", () => {
    const doc = encodeURIComponent(JSON.stringify({ Version: "2012-10-17", Statement: [] }))
    assert.deepEqual(decodePolicyDocument(doc), { Version: "2012-10-17", Statement: [] })
  })

  it("reads a document that is already JSON", () => {
    assert.deepEqual(decodePolicyDocument('{"a":1}'), { a: 1 })
    assert.equal(decodePolicyDocument(undefined), undefined)
  })
})

describe("mapLimit", () => {
  it("keeps the order and never runs more than the limit at once", async () => {
    let running = 0
    let max = 0
    const out = await mapLimit([1, 2, 3, 4, 5, 6], 2, async (n) => {
      running++
      max = Math.max(max, running)
      await new Promise((r) => setTimeout(r, 5))
      running--
      return n * 2
    })
    assert.deepEqual(out, [2, 4, 6, 8, 10, 12])
    assert.ok(max <= 2)
  })
})
