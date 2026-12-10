import { matchesSelectorList, type AwsGraphData } from "@ginfra/core"
import type { AWSLink, AwsResource, PatternLink } from "../types"
import type { DiagramSpec, SelectorList } from "../spec.types"

export interface DiagramView {
  entrypoint: string
  resources: AwsResource[]
  links: AWSLink[]
  /** Links between a drawn resource and the drawn resources its permission can be about. */
  patternLinks: PatternLink[]
  /** Number of resources not drawn because an exclusion rule stopped the traversal. */
  excludedCount: number
  /** Number of resources merged into another resource by a collapse rule. */
  collapsedCount: number
  /** ARN of each merged resource → ARN of the one it is merged into. */
  mergedInto: ReadonlyMap<string, string>
}

const matchesAny = (r: AwsResource, lists: SelectorList[] | undefined) =>
  !!lists?.some((l) => matchesSelectorList(r, l))

const isStructural = (r: AwsResource) => r.type === "account" || r.type === "aws:region"

/**
 * Builds the set of resources/links to draw:
 * 1. walk the relationships from the entrypoint; an excluded resource is skipped and NOT expanded.
 *    From an account or region (the default), links are followed both ways and groups towards
 *    children. From another resource, the walk never turns back: what it reaches (outgoing links,
 *    and what it contains) and what leads to it (incoming links),
 *    The resources a wildcard permission of a reached one can be about are added, not expanded
 *    (not those of a `Resource: "*"`, which would add whole services),
 * 2. add the account / region ancestors of what was reached (containers only),
 * 3. collapse group descendants into their root according to the collapse rules and
 *    re-attach their links to the root.
 */
export function buildDiagramView(graph: AwsGraphData, spec: DiagramSpec): DiagramView {
  const byArn = new Map(graph.resources.map((r) => [r.arn, r]))

  // ── Entrypoint ──────────────────────────────────────────────────────────────
  const entry = spec.entrypoint
    ? graph.resources.find((r) => matchesSelectorList(r, spec.entrypoint!))
    : byArn.get(graph.rootIds[0] ?? "")
  if (!entry) throw new Error("Diagram entrypoint not found in the snapshot")

  const excludeRules = spec.filters?.exclude
  const isExcluded = (r: AwsResource) => matchesAny(r, excludeRules)

  // ── Adjacency ───────────────────────────────────────────────────────────────
  const children = new Map<string, string[]>()
  const parents = new Map<string, string[]>()
  const outgoing = new Map<string, string[]>()
  const incoming = new Map<string, string[]>()
  const add = (m: Map<string, string[]>, k: string, v: string) => m.set(k, [...(m.get(k) ?? []), v])
  for (const h of graph.groups) {
    add(children, h.parent, h.child)
    add(parents, h.child, h.parent)
  }
  for (const l of graph.links) {
    add(outgoing, l.from, l.to)
    add(incoming, l.to, l.from)
  }

  // ── 1. Traversal with exclusion abort ───────────────────────────────────────
  const visited = new Set<string>()
  const excluded = new Set<string>()
  const maxDepth = spec.inspectionDepth ?? Infinity

  /**
   * Breadth first walk from the entrypoint, following `links`. The children of the entrypoint, and
   * theirs, are reached too when `contents` is set.
   *
   * @returns The depth of each resource reached.
   */
  const walk = (links: ReadonlyMap<string, string[]>[], contents: boolean) => {
    const depth = new Map<string, number>()
    // the entrypoint and what it contains: only their children are walked
    const held = new Set([entry.arn])
    const queue: string[] = []
    const visit = (arn: string, d: number) => {
      const r = byArn.get(arn)
      if (!r || depth.has(arn) || excluded.has(arn)) return
      if (isExcluded(r)) {
        excluded.add(arn)
        return
      }
      visited.add(arn)
      depth.set(arn, d)
      queue.push(arn)
    }
    visit(entry.arn, 0)
    while (queue.length) {
      const cur = queue.shift()!
      const d = depth.get(cur)!
      if (d >= maxDepth) continue
      for (const c of contents && held.has(cur) ? (children.get(cur) ?? []) : []) {
        held.add(c)
        visit(c, d + 1)
      }
      for (const m of links) for (const n of m.get(cur) ?? []) visit(n, d + 1)
    }
    return depth
  }

  // from an account or region everything it holds is wanted, whatever the way of the links
  const around = isStructural(entry) ? walk([outgoing, incoming], true) : undefined
  const reached = around ?? walk([outgoing], true)
  const leading = around ?? walk([incoming], false)

  for (const { resource, targets, broad, incoming: from } of graph.patternLinks ?? []) {
    const depth = (from ? leading : reached).get(resource) ?? Infinity
    if (broad || !(depth < maxDepth)) continue
    for (const arn of targets) {
      const r = byArn.get(arn)
      if (r && !isExcluded(r)) visited.add(arn)
    }
  }

  // ── 2. Containers (account / region ancestors) ──────────────────────────────
  const seenUp = new Set<string>()
  const up = [...visited]
  while (up.length) {
    const cur = up.pop()!
    for (const p of parents.get(cur) ?? []) {
      if (seenUp.has(p)) continue
      seenUp.add(p)
      const r = byArn.get(p)
      if (r && isStructural(r) && !isExcluded(r)) visited.add(p)
      up.push(p)
    }
  }

  // A reached member pulls in its collapse root (e.g. an API method reached from a lambda
  // brings its REST API), so the collapsed element is drawn instead of loose members.
  for (const rule of spec.collapsing ?? []) {
    for (const arn of [...visited]) {
      const r = byArn.get(arn)!
      if (!matchesAny(r, rule.members)) continue
      const stack = [...(parents.get(arn) ?? [])]
      const seen = new Set<string>()
      while (stack.length) {
        const cur = stack.pop()!
        if (seen.has(cur)) continue
        seen.add(cur)
        const anc = byArn.get(cur)
        if (anc && matchesAny(anc, rule.root) && !isExcluded(anc)) visited.add(cur)
        stack.push(...(parents.get(cur) ?? []))
      }
    }
  }

  // ── 3. Collapsing ───────────────────────────────────────────────────────────
  const mergedInto = new Map<string, string>()
  const counts = new Map<string, number>()
  for (const rule of spec.collapsing ?? []) {
    for (const arn of [...visited]) {
      const root = byArn.get(arn)!
      if (mergedInto.has(arn) || !matchesAny(root, rule.root)) continue
      const stack = [...(children.get(arn) ?? [])]
      const seen = new Set<string>([arn])
      while (stack.length) {
        const cur = stack.pop()!
        if (seen.has(cur)) continue
        seen.add(cur)
        const r = byArn.get(cur)
        if (!r || isExcluded(r)) continue
        if (!mergedInto.has(cur) && matchesAny(r, rule.members)) {
          visited.add(cur)
          mergedInto.set(cur, arn)
          counts.set(arn, (counts.get(arn) ?? 0) + 1)
        }
        stack.push(...(children.get(cur) ?? []))
      }
    }
  }
  const target = (arn: string) => mergedInto.get(arn) ?? arn

  const resources = [...visited]
    .filter((arn) => !mergedInto.has(arn))
    .map((arn) => {
      const r = byArn.get(arn)!
      const n = counts.get(arn)
      return n ? { ...r, attributes: { ...r.attributes, collapsed: `${n} resources` } } : r
    })

  const links: AWSLink[] = []
  const seenLinks = new Set<string>()
  for (const l of graph.links) {
    if (!visited.has(l.from) || !visited.has(l.to)) continue
    const from = target(l.from)
    const to = target(l.to)
    const key = `${from}|${to}|${l.kind}`
    if (from === to || seenLinks.has(key)) continue
    seenLinks.add(key)
    links.push({ ...l, from, to })
  }

  const patternLinks = (graph.patternLinks ?? []).flatMap((link) => {
    if (!visited.has(link.resource)) return []
    const resource = target(link.resource)
    const targets = [...new Set(link.targets.filter((a) => visited.has(a)).map(target))].filter(
      (a) => a !== resource
    )
    return targets.length ? [{ ...link, resource, targets }] : []
  })

  return {
    entrypoint: entry.arn,
    resources,
    links,
    patternLinks,
    excludedCount: excluded.size,
    collapsedCount: mergedInto.size,
    mergedInto,
  }
}
