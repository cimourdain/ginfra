/** The links of a drawn resource, as listed by its definition panel. */
import type { AwsGraphData } from "@ginfra/core"
import type { AWSLink, AwsResource, LinkSource } from "../types"
import { mirrorLabel } from "./link-labels"

export interface ResourceLink {
  /** Wording of the link seen from the drawn resource. */
  label: string
  /** The resource at the other end; none for a link to a group. */
  other?: AwsResource
  /** For a link to the group(s) of the resources a permission can be about. */
  pattern?: { wording: string[]; targets: AwsResource[] }
  /** The end on the side of the drawn resource, when it is one collapsed into it. */
  member?: AwsResource
  /** Where the link was read from, with the resources involved, in the order they were followed. */
  sources: ReadSource[]
}

export type ReadSource = Omit<LinkSource, "holder" | "through"> & {
  holder: AwsResource
  through: AwsResource[]
}

/** A permission of the resource for which nothing is found in the snapshot. */
export interface UnresolvedResourceLink {
  label: string
  incoming: boolean
  value: string
  reason: string
  member?: AwsResource
  sources: ReadSource[]
}

export interface ResourceLinks {
  /** Links pointing to the resource. */
  incoming: ResourceLink[]
  /** Links starting from the resource. */
  outgoing: ResourceLink[]
  unresolved: UnresolvedResourceLink[]
}

/**
 * @param graph - The processed snapshot.
 * @param arn - The drawn resource.
 * @param mergedInto - Resources collapsed in the diagram: their links are those of their root.
 * @returns The links of the resource, whether or not their other end is drawn.
 */
export function resourceLinks(
  graph: AwsGraphData,
  arn: string,
  mergedInto: ReadonlyMap<string, string> = new Map()
): ResourceLinks {
  const byArn = new Map(graph.resources.map((r) => [r.arn, r]))
  const own = new Set([
    arn,
    ...[...mergedInto].filter(([, to]) => to === arn).map(([from]) => from),
  ])

  const read = (sources: LinkSource[] = []): ReadSource[] =>
    sources.map((s) => ({
      attribute: s.attribute,
      value: s.value,
      holder: byArn.get(s.holder)!,
      through: s.through.map((a) => byArn.get(a)!),
    }))
  const member = (here: string) => (here === arn ? undefined : byArn.get(here))

  const describe = (link: AWSLink, here: string, there: string, label: string): ResourceLink => ({
    label,
    other: byArn.get(there)!,
    member: member(here),
    sources: read(link.sources),
  })

  const incoming: ResourceLink[] = []
  const outgoing: ResourceLink[] = []
  for (const link of graph.links) {
    const { from, to, kind, reverseLabel } = link
    // a link between two members of a collapsed resource is not one of its links
    if (own.has(from) === own.has(to) || !byArn.has(from) || !byArn.has(to)) continue
    if (own.has(to)) {
      incoming.push(describe(link, to, from, reverseLabel ?? mirrorLabel(kind) ?? kind))
    } else {
      outgoing.push(describe(link, from, to, kind))
    }
  }
  for (const link of graph.patternLinks ?? []) {
    if (!own.has(link.resource)) continue
    const targets = link.targets.map((a) => byArn.get(a)!)
    const described = {
      label: link.label,
      pattern: { wording: link.wording, targets },
      member: member(link.resource),
      sources: read(link.sources),
    }
    ;(link.incoming ? incoming : outgoing).push(described)
  }
  const unresolved = (graph.unresolved ?? [])
    .filter((u) => own.has(u.resource))
    .map(({ resource, sources, ...u }) => ({
      ...u,
      member: member(resource),
      sources: read(sources),
    }))
  const name = (link: ResourceLink) => link.other?.name ?? link.pattern!.wording.join()
  const sorted = (links: ResourceLink[]) =>
    links.sort((a, b) => a.label.localeCompare(b.label) || name(a).localeCompare(name(b)))
  return {
    incoming: sorted(incoming),
    outgoing: sorted(outgoing),
    unresolved: unresolved.sort((a, b) => a.value.localeCompare(b.value)),
  }
}
