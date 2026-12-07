import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { EdgeRouter, type RouteRequest } from "./edge-router.ts"

type Rect = { x: number; y: number; width: number; height: number }

const node = (x: number, y: number, width = 60, height = 40): Rect => ({ x, y, width, height })

/** Points of a routed path, ends included. */
const points = (p: { startPoint: object; bendPoints: object[]; endPoint: object }) =>
  [p.startPoint, ...p.bendPoints, p.endPoint] as { x: number; y: number }[]

const inside = (p: { x: number; y: number }, r: Rect, margin = 0) =>
  p.x > r.x - margin &&
  p.x < r.x + r.width + margin &&
  p.y > r.y - margin &&
  p.y < r.y + r.height + margin

describe("EdgeRouter", () => {
  it("joins two blocks by an orthogonal path that avoids a block in between", () => {
    const nodes = new Map([
      ["a", node(20, 100)],
      ["b", node(400, 100)],
      ["wall", node(200, 60, 40, 120)],
    ])
    const [path] = new EdgeRouter(500, 300, nodes).routeAll([{ sourceId: "a", targetId: "b" }])
    assert.ok(path)
    const pts = points(path)
    for (let i = 0; i + 1 < pts.length; i++) {
      assert.ok(pts[i].x === pts[i + 1].x || pts[i].y === pts[i + 1].y, "segments are orthogonal")
    }
    for (const p of path.bendPoints)
      assert.ok(!inside(p, nodes.get("wall")!), "bends avoid the wall")
  })

  it("keeps a path in the bounds of its link", () => {
    const nodes = new Map([
      ["a", node(120, 120)],
      ["b", node(300, 120)],
    ])
    const bounds = { x: 100, y: 100, width: 300, height: 120 }
    const [path] = new EdgeRouter(600, 400, nodes).routeAll([
      { sourceId: "a", targetId: "b", bounds },
    ])
    assert.ok(path)
    for (const p of path.bendPoints) {
      assert.ok(p.x >= bounds.x && p.x <= bounds.x + bounds.width)
      assert.ok(p.y >= bounds.y && p.y <= bounds.y + bounds.height)
    }
  })

  it("gives no path to a block that is walled in, and to an unknown block", () => {
    const nodes = new Map([
      ["a", node(200, 200, 40, 40)],
      ["b", node(20, 20)],
      // four walls around `a`, closer than the clearance kept around blocks
      ["n", node(190, 170, 60, 20)],
      ["s", node(190, 250, 60, 20)],
      ["w", node(160, 170, 20, 100)],
      ["e", node(260, 170, 20, 100)],
    ])
    const requests: RouteRequest[] = [
      { sourceId: "a", targetId: "b" },
      { sourceId: "a", targetId: "missing" },
    ]
    assert.deepEqual(new EdgeRouter(400, 400, nodes).routeAll(requests), [null, null])
  })

  it("is deterministic, and gives the same answer for the same requests", () => {
    const nodes = new Map([
      ["a", node(20, 20)],
      ["b", node(400, 300)],
      ["c", node(20, 300)],
    ])
    const requests: RouteRequest[] = [
      { sourceId: "a", targetId: "b" },
      { sourceId: "c", targetId: "b" },
      { sourceId: "a", targetId: "c" },
    ]
    const run = () => new EdgeRouter(500, 400, nodes).routeAll(requests)
    assert.deepEqual(run(), run())
  })

  it("keeps two links with the same ends apart", () => {
    const nodes = new Map([
      ["a", node(20, 100)],
      ["b", node(400, 100)],
    ])
    const [one, two] = new EdgeRouter(500, 300, nodes).routeAll([
      { sourceId: "a", targetId: "b" },
      { sourceId: "a", targetId: "b" },
    ])
    assert.ok(one && two)
    assert.notDeepEqual(points(one), points(two))
  })

  it("routes a very large canvas on a coarser grid, in a bounded time", () => {
    const nodes = new Map<string, Rect>()
    for (let i = 0; i < 60; i++)
      nodes.set(`n${i}`, node((i % 10) * 1200 + 50, Math.floor(i / 10) * 1500 + 50))
    const requests: RouteRequest[] = []
    for (let i = 0; i < 59; i++) requests.push({ sourceId: `n${i}`, targetId: `n${i + 1}` })
    const started = Date.now()
    const paths = new EdgeRouter(12_000, 9_500, nodes).routeAll(requests)
    assert.equal(paths.length, requests.length)
    assert.ok(Date.now() - started < 20_000)
    assert.ok(paths.filter(Boolean).length > 30, "most links are routed")
  })
})
