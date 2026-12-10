import { Logger } from "../utils/logger.js"
import type { AwsResource } from "../snapshot/cloud-providers/aws/index.js"
import type { ProcessingRules } from "./rules.types.js"
import type { AwsGraphData } from "./graph.js"
import { linkCollector } from "./link-collector.js"
import { matchesSelectorList } from "./selector.js"

const fileLogger = new Logger("processing/statement-links")

/** IAM policy statement, limited to the fields used to generate links. */
export interface Statement {
  Sid?: string
  Effect?: string
  Action?: string | string[]
  Condition?: { ArnLike?: Record<string, string | string[]> }
  NotAction?: unknown
  NotResource?: unknown
}

const toArray = <T>(v: T | T[] | undefined): T[] =>
  v === undefined ? [] : Array.isArray(v) ? v : [v]

function valueAt(obj: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], obj)
}

/** The statements of a resource policy which can give links. */
export const statementsOf = (holder: AwsResource, attribute: string): Statement[] =>
  toArray(valueAt(holder.attributes, attribute) as Statement | Statement[]).filter(
    (st) => st && st.NotAction === undefined && st.NotResource === undefined
  )

/** `<Effect>-<Actions>`, the wording of the links of a statement; none when it lacks one of them. */
export function statementLabel({ Effect, Action }: Statement): string | undefined {
  const actions = toArray(Action)
  return Effect && actions.length ? `${Effect}-${actions.join(",")}` : undefined
}

/**
 * Generic inspection of resource policy statements (`spec.statementLinks`): for each statement,
 * the resources named in `Condition.ArnLike["AWS:SourceArn"]` are linked to the resource holding
 * the policy, labelled "<Effect>-<Action1,Action2>" on both sides.
 * Statements using NotAction / NotResource are skipped (see docs/en/viewer/aws/groups-and-links.md).
 * A pair of resources already linked in that direction is not linked again, whatever the wording.
 */
export function withStatementLinks(graph: AwsGraphData, spec: ProcessingRules): AwsGraphData {
  const rules = spec.statementLinks ?? []
  if (!rules.length) return graph

  fileLogger.debug(`Generating links from ${rules.length} statement rule(s)`)
  const arns = new Set(graph.resources.map((r) => r.arn))
  const { links: generated, add } = linkCollector(graph.links)

  for (const rule of rules) {
    for (const holder of graph.resources) {
      if (!matchesSelectorList(holder, rule.match)) continue
      for (const st of statementsOf(holder, rule.attribute)) {
        const label = statementLabel(st)
        if (!label) continue

        for (const source of toArray(st.Condition?.ArnLike?.["AWS:SourceArn"])) {
          if (!arns.has(source)) continue // see `withWildcardLinks`
          add(
            { from: source, to: holder.arn, kind: label, reverseLabel: label },
            { holder: holder.arn, attribute: rule.attribute, value: source, through: [] }
          )
        }
      }
    }
  }
  fileLogger.debug(`Generated ${generated.length} link(s) from statements`)
  return { ...graph, links: [...graph.links, ...generated] }
}
