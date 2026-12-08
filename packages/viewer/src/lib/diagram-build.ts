/** Builds the diagram of a processed snapshot (see `processSnapshot` of `@ginfra/core`). */
import type { AwsGraphData } from "@ginfra/core"
import type { DiagramSpec } from "../spec.types"
import { buildDiagramView } from "./diagram-view"
import { applySpecFilters } from "./filter"
import { computeLayout, type LayoutResult } from "./layout"
import { buildEffectiveSpec, type DiagramOptions, type DiagramStats } from "./options"
import { resolveRenderDecisions } from "./rule-resolver"

export interface DiagramBuild {
  layout: LayoutResult
  stats: DiagramStats
}

/** Builds the diagram of a processed snapshot with the diagram options. */
export async function buildDiagramResult(
  graphData: AwsGraphData,
  baseSpec: DiagramSpec,
  options: DiagramOptions
): Promise<DiagramBuild> {
  const spec = buildEffectiveSpec(baseSpec, options)
  const view = buildDiagramView(graphData, spec)
  const specFiltered = applySpecFilters(view.resources, spec.filters)
  const graph = resolveRenderDecisions(specFiltered, view.links, spec)
  const layout = await computeLayout(
    graph.blocks,
    graph.links,
    graphData.groups,
    spec,
    options.linksOverlap,
    graphData.resources,
    view.patternLinks
  )
  const stats: DiagramStats = {
    excluded: view.excludedCount,
    collapsed: view.collapsedCount,
    drawn: graph.blocks.length,
    groups: [
      ...new Set(
        layout.containers.filter((c) => c.kind === "group" && !c.nested).map((c) => c.label)
      ),
    ],
    // a group drawn in several regions is listed once
    autoGroupKeys: [
      ...new Set(layout.containers.filter((c) => c.autoGroup).map((c) => c.groupKey!)),
    ],
  }
  return { layout, stats }
}
