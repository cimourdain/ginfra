import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { selectResources } from "./select.js"
import type { Candidate } from "./types.js"

const filter = { tags: { managed: "terraform" } }

function c(arn: string, extra: Partial<Candidate> = {}): Candidate {
  return {
    resource: { id: arn, arn, type: "T", name: arn, attributes: {} },
    tags: {},
    ...extra,
  }
}

describe("selectResources", () => {
  it("keeps the resources whose tags match, and only them", async () => {
    const kept = await selectResources(
      [c("a", { tags: { managed: "terraform" } }), c("b", { tags: { managed: "manual" } }), c("c")],
      filter
    )
    assert.deepEqual(
      kept.map((r) => r.arn),
      ["a"]
    )
  })

  it("keeps the resources having all the tags of one of the anyOf alternatives", async () => {
    const kept = await selectResources(
      [
        c("a", { tags: { managed: "terraform" } }),
        c("b", { tags: { managedBy: "AFT", team: "core" } }),
        c("c", { tags: { managedBy: "AFT" } }),
        c("d"),
      ],
      {
        anyOf: [filter, { tags: { managedBy: "AFT", team: null } }],
      }
    )
    assert.deepEqual(
      kept.map((r) => r.arn),
      ["a", "b"]
    )
  })

  it("requires both the tags and one of the anyOf alternatives", async () => {
    const kept = await selectResources(
      [
        c("a", { tags: { managed: "terraform", team: "core" } }),
        c("b", { tags: { managed: "terraform" } }),
        c("c", { tags: { team: "core" } }),
      ],
      { ...filter, anyOf: [{ tags: { team: null } }] }
    )
    assert.deepEqual(
      kept.map((r) => r.arn),
      ["a"]
    )
  })

  it("keeps everything when there is no filter", async () => {
    const kept = await selectResources([c("a"), c("b")], {})
    assert.equal(kept.length, 2)
  })

  it("matches a tag by its key alone when the filter has no value", async () => {
    const kept = await selectResources([c("a", { tags: { managed: "x" } }), c("b")], {
      tags: { managed: null },
    })
    assert.deepEqual(
      kept.map((r) => r.arn),
      ["a"]
    )
  })

  it("keeps the children of a kept parent, with its tags, and drops those of another", async () => {
    const kept = await selectResources(
      [
        c("cluster", { tags: { managed: "terraform" } }),
        c("instance", { inheritFrom: "cluster" }),
        c("other-cluster", { tags: { managed: "manual" } }),
        c("other-instance", { inheritFrom: "other-cluster" }),
      ],
      filter
    )
    assert.deepEqual(
      kept.map((r) => r.arn),
      ["cluster", "instance"]
    )
    assert.deepEqual(kept[1].metadata?.tags, { managed: "terraform" })
  })

  it("expands a kept resource: completes it and keeps the children it finds", async () => {
    const parent = c("api", { tags: { managed: "terraform" } })
    parent.expand = async () => {
      parent.resource.attributes.policy = "read"
      return [c("api/stage", { inheritFrom: "api" })]
    }
    const never = c("other", { tags: { managed: "manual" } })
    let expanded = false
    never.expand = async () => {
      expanded = true
      return []
    }
    const kept = await selectResources([parent, never], filter)
    assert.deepEqual(
      kept.map((r) => r.arn),
      ["api", "api/stage"]
    )
    assert.equal(kept[0].attributes.policy, "read")
    assert.equal(expanded, false)
  })

  it("pulls the pullable resources a kept one refers to, even untagged and through others", async () => {
    const kept = await selectResources(
      [
        c("cluster", { tags: { managed: "terraform" }, refs: ["group"] }),
        c("group", { pullable: true, refs: ["subnet"] }),
        c("subnet", { pullable: true, refs: ["vpc"] }),
        c("vpc", { pullable: true }),
        c("unused-vpc", { pullable: true }),
        c("role"),
      ],
      filter
    )
    assert.deepEqual(kept.map((r) => r.arn).sort(), ["cluster", "group", "subnet", "vpc"])
  })

  it("does not pull a resource that is not pullable", async () => {
    const kept = await selectResources(
      [c("a", { tags: { managed: "terraform" }, refs: ["b"] }), c("b")],
      filter
    )
    assert.deepEqual(
      kept.map((r) => r.arn),
      ["a"]
    )
  })

  it("keeps a resource whose expansion fails, and reports it", async () => {
    const a = c("a", { tags: { managed: "terraform" } })
    a.expand = async () => {
      throw new Error("denied")
    }
    const warnings: string[] = []
    const kept = await selectResources([a], filter, (m) => warnings.push(m))
    assert.equal(kept.length, 1)
    assert.match(warnings[0], /denied/)
  })
})
