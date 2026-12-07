import { Logger } from "@ginfra/core"
import type { DiagramSpec } from "../spec.types"
import type { AWSLink, AWSLinkKind } from "../types"
import type { AwsGraphData } from "./filter"
import { matchesSelectorList } from "./selector"

const fileLogger = new Logger("lib/statement-links")

/** IAM policy statement, limited to the fields used to generate links. */
interface Statement {
  Sid?: string
  Effect?: string
  Action?: string | string[]
  Condition?: { ArnLike?: Record<string, string | string[]> }
  NotAction?: unknown
  NotResource?: unknown
}

const toArray = <T>(v: T | T[] | undefined): T[] =>
  v === undefined ? [] : Array.isArray(v) ? v : [v]
const hasWildcard = (s: string) => /[*?]/.test(s)

function valueAt(obj: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], obj)
}

/**
 * Generic inspection of resource policy statements (`spec.statementLinks`): for each statement,
 * the resources named in `Condition.ArnLike["AWS:SourceArn"]` are linked to the resource holding
 * the policy, labelled "<Effect>-<Action1,Action2>" on both sides.
 * Statements using NotAction / NotResource and ARNs with wildcards are skipped (see docs/en/viewer/aws/hierarchy-and-links.md).
 * A pair of resources already linked in that direction is not linked again, whatever the wording.
 */
export function withStatementLinks(graph: AwsGraphData, spec: DiagramSpec): AwsGraphData {
  const rules = spec.statementLinks ?? []
  if (!rules.length) return graph

  fileLogger.debug(`Generating links from ${rules.length} statement rule(s)`)
  const arns = new Set(graph.resources.map((r) => r.arn))
  const seen = new Set(graph.links.map((l) => `${l.from}|${l.to}`))
  const generated: AWSLink[] = []

  for (const rule of rules) {
    for (const holder of graph.resources) {
      if (!matchesSelectorList(holder, rule.match)) continue
      for (const st of toArray(
        valueAt(holder.attributes, rule.attribute) as Statement | Statement[]
      )) {
        if (!st || st.NotAction !== undefined || st.NotResource !== undefined) continue
        const actions = toArray(st.Action)
        if (!st.Effect || !actions.length) continue
        const label = `${st.Effect}-${actions.join(",")}`

        for (const source of toArray(st.Condition?.ArnLike?.["AWS:SourceArn"])) {
          if (hasWildcard(source) || !arns.has(source)) continue
          const key = `${source}|${holder.arn}`
          if (seen.has(key)) continue
          seen.add(key)
          generated.push({
            from: source,
            to: holder.arn,
            kind: label as AWSLinkKind,
            reverseLabel: label,
          })
        }
      }
    }
  }
  fileLogger.debug(`Generated ${generated.length} link(s) from statements`)
  return { ...graph, links: [...graph.links, ...generated] }
}
