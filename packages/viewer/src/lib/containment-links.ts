import { Logger } from "@ginfra/core"
import type { DiagramSpec } from "../spec.types"
import type { AWSLink, AWSLinkKind } from "../types"
import type { AwsGraphData } from "./filter"
import { matchesSelectorList } from "./selector"

const fileLogger = new Logger("lib/containment-links")

/**
 * Links every contained resource to its parent, except the cases of
 * `spec.containmentLinks.exceptions`. A pair already linked, in either direction, is not linked
 * again: the wording of a more specific rule wins. To be applied after the other link generations.
 *
 * @returns A copy of the graph with the containment links after the other ones.
 */
export function withContainmentLinks(graph: AwsGraphData, spec: DiagramSpec): AwsGraphData {
  const {
    label = "part of",
    reverseLabel = "contains",
    exceptions = [],
  } = spec.containmentLinks ?? {}
  const byArn = new Map(graph.resources.map((r) => [r.arn, r]))
  const linked = new Set(graph.links.flatMap((l) => [`${l.from}|${l.to}`, `${l.to}|${l.from}`]))
  const generated: AWSLink[] = []

  for (const { parent, child } of graph.hierarchy) {
    const container = byArn.get(parent)
    const contained = byArn.get(child)
    if (!container || !contained || linked.has(`${child}|${parent}`)) continue
    const excepted = exceptions.some(
      (e) =>
        (!e.parent || matchesSelectorList(container, e.parent)) &&
        (!e.child || matchesSelectorList(contained, e.child))
    )
    if (excepted) continue
    linked.add(`${child}|${parent}`).add(`${parent}|${child}`)
    generated.push({ from: child, to: parent, kind: label as AWSLinkKind, reverseLabel })
  }

  fileLogger.debug(`Generated ${generated.length} containment link(s)`)
  return { ...graph, links: [...graph.links, ...generated] }
}
