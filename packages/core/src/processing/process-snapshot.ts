import type { InfraSnapshot } from "../snapshot/index.js"
import { withAttributeLinks } from "./attribute-links.js"
import { withContainmentLinks } from "./containment-links.js"
import { withDerivedGroups } from "./derived-groups.js"
import { getAwsGraph, type AwsGraphData } from "./graph.js"
import type { ProcessingRules } from "./rules.types.js"
import { withStatementLinks } from "./statement-links.js"
import { withWildcardLinks } from "./wildcard-links.js"

/**
 * Generates the groups and links of the snapshot resources. This only depends on the rules of the
 * viewer configuration, not on the diagram one.
 */
export function processSnapshot(snapshot: InfraSnapshot, rules: ProcessingRules): AwsGraphData {
  const graph = withDerivedGroups(getAwsGraph(snapshot))
  const linked = withStatementLinks(withAttributeLinks(graph, rules), rules)
  return withContainmentLinks(withWildcardLinks(linked, rules), rules)
}
