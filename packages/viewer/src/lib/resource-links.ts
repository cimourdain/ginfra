/** The links of a drawn resource, as listed by its definition panel. */
import type { AwsGraphData } from "@ginfra/core"
import type { AWSLink, AwsResource, LinkSource } from "../types"
import { mirrorLabel } from "./link-labels"

export interface ResourceLink {
  /** Wording of the link seen from the drawn resource. */
  label: string
  /** The resource at the other end. */
  other: AwsResource
  /** The end on the side of the drawn resource, when it is one collapsed into it. */
  member?: AwsResource
  /** Where the link was read from, with the resources involved, in the order they were followed. */
  sources: (Omit<LinkSource, "holder" | "through"> & {
    holder: AwsResource
    through: AwsResource[]
  })[]
}

export interface ResourceLinks {
  /** Links pointing to the resource. */
  incoming: ResourceLink[]
  /** Links starting from the resource. */
  outgoing: ResourceLink[]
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

  const describe = (link: AWSLink, here: string, there: string, label: string): ResourceLink => ({
    label,
    other: byArn.get(there)!,
    member: here === arn ? undefined : byArn.get(here),
    sources: (link.sources ?? []).map((s) => ({
      attribute: s.attribute,
      value: s.value,
      holder: byArn.get(s.holder)!,
      through: s.through.map((a) => byArn.get(a)!),
    })),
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
  const sorted = (links: ResourceLink[]) =>
    links.sort((a, b) => a.label.localeCompare(b.label) || a.other.name.localeCompare(b.other.name))
  return { incoming: sorted(incoming), outgoing: sorted(outgoing) }
}
