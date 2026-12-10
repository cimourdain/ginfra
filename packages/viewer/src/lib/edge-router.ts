import type { Point } from "./layout"

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface RoutedPath {
  startPoint: Point
  endPoint: Point
  bendPoints: Point[]
}

export interface RouteRequest {
  sourceId: string
  targetId: string
  /** Area the link must stay in (the common parent group of both ends). */
  bounds?: Rect
}

/** Side of a grid cell, in pixels, up to a canvas of {@link MAX_CELLS} cells. */
const CELL = 10
/** Above this many cells the cell grows, so that the cost of a route stays bounded. */
const MAX_CELLS = 250_000
/**
 * Search steps the router may spend in all. When they run out, the links not routed yet are left
 * without a path (the layout draws them straight) and the next passes stop: the time to load a
 * diagram is bounded (about 3 s) whatever its size. A route of a small diagram costs a few thousand
 * steps; a 400-block, 400-link diagram needs about 45 million for one pass.
 */
const WORK_BUDGET = 12_000_000
const NODE_MARGIN = 8 // clearance kept around blocks that are not the link's endpoints
const BEND_COST = 6
const PARALLEL_COST = 60 // running over a cell already used by another link, same direction
const CROSS_COST = 30 // crossing another link at a right angle
const NEAR_COST = 3 // running right next to a parallel link (keeps lanes apart)
const REROUTE_PASSES = 3
/** A route is first searched in the box of its two ends, grown by this many cells. */
const DETOUR_CELLS = 30

// 0 = right, 1 = down, 2 = left, 3 = up
const DX = [1, 0, -1, 0]
const DY = [0, 1, 0, -1]

interface Port {
  cell: number
  dir: number
  border: Point
}

interface Routed {
  path: RoutedPath
  cells: number[]
}

/** A range of cells, by column (`x`) and row (`y`), ends included. */
type Win = { x0: number; x1: number; y0: number; y1: number }

/**
 * Orthogonal link router on a coarse grid. Links never cross blocks, stay in their bounds and
 * avoid crossing / running over each other: all links are routed once (shortest first), then each
 * one is ripped up and re-routed a few times knowing where the others are, until a pass moves
 * nothing or the work budget is spent.
 *
 * The cost of a route follows the area it searches, not the canvas: the obstacles are counted once
 * for the whole run, the search starts in the box of the two ends (the bounds of the link only if
 * that fails), and only the cells it visits are reset. A very large canvas gets larger cells, and
 * the total work is capped ({@link WORK_BUDGET}).
 */
export class EdgeRouter {
  private cell: number
  private cols: number
  private rows: number
  /** Number of links running through each cell horizontally / vertically. */
  private usedH: Uint8Array
  private usedV: Uint8Array
  /** Number of nodes (with their margin) covering each cell: above 0, the cell is blocked. */
  private cover: Uint16Array
  private best: Float32Array
  private prev: Int32Array
  /** States set by the current search, to reset them without clearing the whole arrays. */
  private touched: number[] = []
  private work = 0

  private nodes: Map<string, Rect>
  /** Ends of links which are not obstacles for the others: groups of resources. */
  private areas: ReadonlyMap<string, Rect>

  constructor(
    width: number,
    height: number,
    nodes: Map<string, Rect>,
    areas: ReadonlyMap<string, Rect> = new Map()
  ) {
    this.nodes = nodes
    this.areas = areas
    this.cell = Math.max(CELL, Math.ceil(Math.sqrt((width * height) / MAX_CELLS)))
    this.cols = Math.ceil(width / this.cell) + 1
    this.rows = Math.ceil(height / this.cell) + 1
    const n = this.cols * this.rows
    this.usedH = new Uint8Array(n)
    this.usedV = new Uint8Array(n)
    this.cover = new Uint16Array(n)
    this.best = new Float32Array(n * 4).fill(Infinity)
    this.prev = new Int32Array(n * 4).fill(-1)
    for (const r of nodes.values()) this.addCover(r, NODE_MARGIN, 1)
  }

  routeAll(requests: RouteRequest[]): (RoutedPath | null)[] {
    const dist = (r: RouteRequest) => {
      const a = this.end(r.sourceId)
      const b = this.end(r.targetId)
      return a && b ? Math.abs(a.x - b.x) + Math.abs(a.y - b.y) : Infinity
    }
    const order = requests.map((_, i) => i).sort((i, j) => dist(requests[i]) - dist(requests[j]))
    const result: (Routed | null)[] = requests.map(() => null)

    for (let pass = 0; pass <= REROUTE_PASSES && this.work < WORK_BUDGET; pass++) {
      let moved = false
      for (const i of order) {
        if (this.work >= WORK_BUDGET) break
        const old = result[i]
        if (old) this.mark(old.cells, -1)
        const next = this.route(requests[i])
        if (next) this.mark(next.cells, 1)
        if (!sameCells(old, next)) moved = true
        result[i] = next
      }
      // the next pass would start from the same state and route the same way
      if (!moved) break
    }
    return result.map((r) => r?.path ?? null)
  }

  private end(id: string): Rect | undefined {
    return this.nodes.get(id) ?? this.areas.get(id)
  }

  private route({ sourceId, targetId, bounds }: RouteRequest): Routed | null {
    const src = this.end(sourceId)
    const tgt = this.end(targetId)
    if (!src || !tgt) return null

    // the ends are not obstacles for their own link: no margin around them. A group is only an
    // obstacle for its own link, which stops at its border
    const ids = sourceId === targetId ? [sourceId] : [sourceId, targetId]
    const ends = ids.filter((id) => this.nodes.has(id)).map((id) => this.nodes.get(id)!)
    const areas = ids.filter((id) => !this.nodes.has(id)).map((id) => this.areas.get(id)!)
    for (const r of areas) this.addCover(r, 0, 1)
    for (const r of ends) {
      this.addCover(r, NODE_MARGIN, -1)
      this.addCover(r, 0, 1)
    }
    try {
      const win = this.window(bounds)
      // most links join close blocks: search the box of their ends first, the whole bounds only if
      // that fails (a route may detour further than the box)
      const box = this.narrow(win, src, tgt)
      return (box && this.search(src, tgt, box)) || this.search(src, tgt, win)
    } finally {
      for (const r of areas) this.addCover(r, 0, -1)
      for (const r of ends) {
        this.addCover(r, 0, -1)
        this.addCover(r, NODE_MARGIN, 1)
      }
    }
  }

  /** The window around both ends, if it is smaller than `win`. */
  private narrow(win: Win, a: Rect, b: Rect): Win | null {
    const c = this.cell
    const box = {
      x0: Math.max(win.x0, Math.floor(Math.min(a.x, b.x) / c) - DETOUR_CELLS),
      x1: Math.min(win.x1, Math.floor(Math.max(a.x + a.width, b.x + b.width) / c) + DETOUR_CELLS),
      y0: Math.max(win.y0, Math.floor(Math.min(a.y, b.y) / c) - DETOUR_CELLS),
      y1: Math.min(win.y1, Math.floor(Math.max(a.y + a.height, b.y + b.height) / c) + DETOUR_CELLS),
    }
    const smaller = box.x0 > win.x0 || box.x1 < win.x1 || box.y0 > win.y0 || box.y1 < win.y1
    return smaller ? box : null
  }

  /** Cells (by column and row) the link may use: the bounds, inside a border of one cell. */
  private window(bounds?: Rect): Win {
    if (!bounds) return { x0: 0, x1: this.cols - 1, y0: 0, y1: this.rows - 1 }
    const c = this.cell
    const inset = c // keep clear of the group border
    // first and last cell whose centre is inside [lo, hi]
    const first = (lo: number, max: number) => {
      let i = Math.max(0, Math.ceil((lo - c / 2) / c))
      while (i <= max && i * c + c / 2 < lo) i++
      while (i > 0 && (i - 1) * c + c / 2 >= lo) i--
      return i
    }
    const last = (hi: number, max: number) => {
      let i = Math.min(max, Math.floor((hi - c / 2) / c))
      while (i < max && (i + 1) * c + c / 2 <= hi) i++
      while (i >= 0 && i * c + c / 2 > hi) i--
      return i
    }
    return {
      x0: first(bounds.x + inset, this.cols - 1),
      x1: last(bounds.x + bounds.width - inset, this.cols - 1),
      y0: first(bounds.y + inset, this.rows - 1),
      y1: last(bounds.y + bounds.height - inset, this.rows - 1),
    }
  }

  private search(src: Rect, tgt: Rect, win: Win): Routed | null {
    const c = this.cell
    const blocked = (cx: number, cy: number) =>
      cx < win.x0 ||
      cx > win.x1 ||
      cy < win.y0 ||
      cy > win.y1 ||
      this.cover[cy * this.cols + cx] > 0

    const starts = this.ring(src, blocked)
    const goalPorts = this.ring(tgt, blocked)
    const goals = new Map(goalPorts.map((p) => [p.cell, p]))
    if (!starts.length || !goals.size) return null

    // The ports are free cells next to the target: at most 1.5 cells away from its border. Every
    // step costs at least 1, so this lower bound on the steps left never overestimates.
    const tx = tgt.x + tgt.width / 2
    const ty = tgt.y + tgt.height / 2
    const reachX = tgt.width / 2 + 1.5 * c
    const reachY = tgt.height / 2 + 1.5 * c
    const h = (cell: number) => {
      const x = (cell % this.cols) * c + c / 2
      const y = Math.floor(cell / this.cols) * c + c / 2
      return (Math.max(0, Math.abs(x - tx) - reachX) + Math.max(0, Math.abs(y - ty) - reachY)) / c
    }

    const { best, prev, touched } = this
    const heap = new MinHeap()
    for (const s of starts) {
      const state = s.cell * 4 + s.dir
      if (best[state] === Infinity) touched.push(state)
      best[state] = this.stepCost(s.cell, s.dir)
      heap.push(state, best[state] + h(s.cell))
    }

    let found = -1
    while (heap.size && this.work < WORK_BUDGET) {
      this.work++
      const state = heap.pop()
      const cell = state >> 2
      const dir = state & 3
      const g = best[state]
      if (goals.has(cell)) {
        found = state
        break
      }
      const cx = cell % this.cols
      const cy = Math.floor(cell / this.cols)
      for (let nd = 0; nd < 4; nd++) {
        if (nd === (dir + 2) % 4) continue
        const nx = cx + DX[nd]
        const ny = cy + DY[nd]
        if (blocked(nx, ny)) continue
        const ncell = ny * this.cols + nx
        const ng = g + this.stepCost(ncell, nd) + (nd === dir ? 0 : BEND_COST)
        const ns = ncell * 4 + nd
        if (ng < best[ns]) {
          if (best[ns] === Infinity) touched.push(ns)
          best[ns] = ng
          prev[ns] = state
          heap.push(ns, ng + h(ncell))
        }
      }
    }

    const cells: number[] = []
    if (found >= 0) {
      for (let s = found; s >= 0; s = prev[s]) cells.push(s >> 2)
      cells.reverse()
    }
    // leave the arrays as they were: only what this search touched
    for (const s of touched) {
      best[s] = Infinity
      prev[s] = -1
    }
    touched.length = 0
    if (found < 0) return null

    const first = starts.find((s) => s.cell === cells[0])!
    const last = goals.get(cells[cells.length - 1])!
    return {
      cells,
      path: {
        startPoint: first.border,
        bendPoints: simplify(cells.map((cell) => this.center(cell))),
        endPoint: last.border,
      },
    }
  }

  /** Cost of entering a cell while moving in direction `dir`. */
  private stepCost(cell: number, dir: number): number {
    const horizontal = dir % 2 === 0
    const same = horizontal ? this.usedH : this.usedV
    const cross = horizontal ? this.usedV : this.usedH
    let cost = 1
    if (same[cell]) cost += PARALLEL_COST * same[cell]
    if (cross[cell]) cost += CROSS_COST * cross[cell]
    // neighbouring lanes (perpendicular to the movement)
    const step = horizontal ? this.cols : 1
    if ((cell >= step && same[cell - step]) || (cell + step < same.length && same[cell + step]))
      cost += NEAR_COST
    return cost
  }

  private mark(cells: number[], delta: 1 | -1) {
    for (let i = 0; i + 1 < cells.length; i++) {
      const used = Math.abs(cells[i] - cells[i + 1]) === 1 ? this.usedH : this.usedV
      used[cells[i]] += delta
      used[cells[i + 1]] += delta
    }
  }

  private center(cell: number): Point {
    return {
      x: (cell % this.cols) * this.cell + this.cell / 2,
      y: Math.floor(cell / this.cols) * this.cell + this.cell / 2,
    }
  }

  /** Counts a node, grown by `margin`, in (`delta` 1) or out (`delta` -1) of the blocked cells. */
  private addCover(r: Rect, margin: number, delta: 1 | -1) {
    const c = this.cell
    const cx0 = Math.max(0, Math.floor((r.x - margin) / c))
    const cx1 = Math.min(this.cols - 1, Math.floor((r.x + r.width + margin) / c))
    const cy0 = Math.max(0, Math.floor((r.y - margin) / c))
    const cy1 = Math.min(this.rows - 1, Math.floor((r.y + r.height + margin) / c))
    for (let y = cy0; y <= cy1; y++) {
      for (let x = cx0; x <= cx1; x++) this.cover[y * this.cols + x] += delta
    }
  }

  /** Free cells touching each side of the rect, with the matching point on the border. */
  private ring(r: Rect, blocked: (cx: number, cy: number) => boolean): Port[] {
    const c = this.cell
    const out: Port[] = []
    const add = (cx: number, cy: number, dir: number, border: Point) => {
      if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return
      if (!blocked(cx, cy)) out.push({ cell: cy * this.cols + cx, dir, border })
    }
    const cx0 = Math.floor(r.x / c)
    const cx1 = Math.floor((r.x + r.width) / c)
    const cy0 = Math.floor(r.y / c)
    const cy1 = Math.floor((r.y + r.height) / c)
    for (let cx = cx0 + 1; cx < cx1; cx++) {
      const x = cx * c + c / 2
      add(cx, cy0 - 1, 3, { x, y: r.y })
      add(cx, cy1 + 1, 1, { x, y: r.y + r.height })
    }
    for (let cy = cy0 + 1; cy < cy1; cy++) {
      const y = cy * c + c / 2
      add(cx0 - 1, cy, 2, { x: r.x, y })
      add(cx1 + 1, cy, 0, { x: r.x + r.width, y })
    }
    return out
  }
}

/** Whether two routes go through the same cells. */
function sameCells(a: Routed | null, b: Routed | null): boolean {
  if (!a || !b) return a === b
  return a.cells.length === b.cells.length && a.cells.every((c, i) => c === b.cells[i])
}

/** Drop the collinear points, keeping only the corners. */
function simplify(pts: Point[]): Point[] {
  const out: Point[] = []
  for (let i = 0; i < pts.length; i++) {
    const a = out[out.length - 1] ?? pts[i - 1]
    const b = pts[i]
    const c = pts[i + 1]
    if (a && c && ((a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y))) continue
    out.push(b)
  }
  return out
}

/** Binary min-heap of (state, priority) pairs, in two growing typed arrays: no allocation per push. */
class MinHeap {
  private keys = new Int32Array(1024)
  private pris = new Float64Array(1024)
  private n = 0
  get size() {
    return this.n
  }
  push(key: number, pri: number) {
    if (this.n === this.keys.length) {
      const keys = new Int32Array(this.n * 2)
      const pris = new Float64Array(this.n * 2)
      keys.set(this.keys)
      pris.set(this.pris)
      this.keys = keys
      this.pris = pris
    }
    const { keys, pris } = this
    let i = this.n++
    while (i > 0) {
      const p = (i - 1) >> 1
      if (pris[p] <= pri) break
      keys[i] = keys[p]
      pris[i] = pris[p]
      i = p
    }
    keys[i] = key
    pris[i] = pri
  }
  /** Removes the entry of lowest priority and returns its key. */
  pop(): number {
    const { keys, pris } = this
    const top = keys[0]
    const key = keys[--this.n]
    const pri = pris[this.n]
    const n = this.n
    let i = 0
    for (;;) {
      const l = 2 * i + 1
      if (l >= n) break
      const m = l + 1 < n && pris[l + 1] < pris[l] ? l + 1 : l
      if (pris[m] >= pri) break
      keys[i] = keys[m]
      pris[i] = pris[m]
      i = m
    }
    keys[i] = key
    pris[i] = pri
    return top
  }
}
