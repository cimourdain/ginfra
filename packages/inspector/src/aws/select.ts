import type { Candidate, SnapshotResource, Tags, TagFilter, TagFilters } from "./types.js"

/** Whether tags have every one of `required`: the key exists, with the value unless it is `null`. */
function hasTags(tags: Tags, required: TagFilter): boolean {
  return Object.entries(required).every(
    ([key, value]) => tags[key] !== undefined && (value === null || tags[key] === value)
  )
}

/** Whether tags pass the filters: all of `tags`, and all those of one `anyOf` alternative. */
export function matchesFilters(tags: Tags, filters: TagFilters): boolean {
  const { tags: required = {}, anyOf } = filters
  return hasTags(tags, required) && (!anyOf || anyOf.some((a) => hasTags(tags, a.tags)))
}

/**
 * Keeps the resources of the tag filter and what goes with them, in this order:
 *
 * 1. a resource is kept when its own tags match the filters;
 * 2. a resource that inherits from a kept parent is kept, with the parent's tags (methods of a
 *    REST API, records of a zone, instances of a cluster...);
 * 3. a kept resource is expanded: its attributes are completed and its children found, which go
 *    through the same rules;
 * 4. a `pullable` resource that a kept one refers to is kept, even untagged (VPC, subnets,
 *    security groups...), so that no kept resource points to nothing.
 *
 * @param candidates - What the collectors found.
 * @param filters - Tag filters; none keeps everything.
 * @param warn - Receives the failures of `expand` (the resource is kept without them).
 * @returns The kept resources, in discovery order.
 */
export async function selectResources(
  candidates: readonly Candidate[],
  filters: TagFilters,
  warn: (message: string) => void = () => {}
): Promise<SnapshotResource[]> {
  const all = new Map<string, Candidate>()
  const children = new Map<string, Candidate[]>()
  const kept = new Map<string, Candidate>()
  const queue: Candidate[] = []

  const register = (c: Candidate) => {
    if (all.has(c.resource.arn)) return
    all.set(c.resource.arn, c)
    if (c.inheritFrom) children.set(c.inheritFrom, [...(children.get(c.inheritFrom) ?? []), c])
  }

  const keep = (c: Candidate, tags?: Tags) => {
    if (kept.has(c.resource.arn)) return
    const own = tags ?? c.tags
    if (Object.keys(own).length) c.resource.metadata = { tags: { ...own } }
    kept.set(c.resource.arn, c)
    queue.push(c)
    for (const child of children.get(c.resource.arn) ?? []) keep(child, own)
  }

  candidates.forEach(register)
  for (const c of candidates) if (matchesFilters(c.tags, filters)) keep(c)

  const drain = async () => {
    while (queue.length) {
      const c = queue.shift()!
      if (!c.expand) continue
      try {
        for (const child of await c.expand()) {
          register(child)
          if (matchesFilters(child.tags, filters) || child.inheritFrom === c.resource.arn) {
            keep(
              child,
              child.inheritFrom === c.resource.arn ? c.resource.metadata?.tags : undefined
            )
          } else if (child.inheritFrom && kept.has(child.inheritFrom)) {
            keep(child, kept.get(child.inheritFrom)!.resource.metadata?.tags)
          }
        }
      } catch (error) {
        warn(`${c.resource.type} ${c.resource.name}: ${(error as Error).message}`)
      }
    }
  }

  await drain()
  for (let changed = true; changed; ) {
    changed = false
    for (const c of [...kept.values()]) {
      for (const ref of c.refs ?? []) {
        const target = all.get(ref)
        if (target?.pullable && !kept.has(ref)) {
          keep(target)
          changed = true
        }
      }
    }
    if (queue.length) {
      await drain()
      changed = true
    }
  }
  return [...kept.values()].map((c) => c.resource)
}
