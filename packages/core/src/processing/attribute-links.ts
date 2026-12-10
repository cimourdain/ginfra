import { Logger } from "../utils/logger.js"
import type { AttributeLinkTarget, ProcessingRules } from "./rules.types.js"
import type { AwsResource } from "../snapshot/cloud-providers/aws/index.js"
import type { AwsGraphData } from "./graph.js"
import { linkCollector } from "./link-collector.js"
import { compileRegex, resourceValue } from "./resource-value.js"
import { matchesSelectorList } from "./selector.js"

const fileLogger = new Logger("processing/attribute-links")

/**
 * Tells whether an object met on an attribute path can give links. Objects shaped like IAM policy
 * statements must be `Allow` ones without `NotAction` or `NotResource`; other objects always can.
 */
export function canGiveLinks(node: object): boolean {
  if ("NotAction" in node || "NotResource" in node) return false
  return !("Effect" in node) || node.Effect === "Allow"
}

/** Parses a string holding a JSON object or list; anything else gives `undefined`. */
function parsedJson(text: string): object | undefined {
  if (!/^\s*[{[]/.test(text)) return undefined
  try {
    return JSON.parse(text) as object
  } catch {
    return undefined
  }
}

/**
 * Reads the values at a dot path, going through the lists met on the way, so that
 * `statement.Resource` yields the resources of every statement.
 *
 * @param value - Value the keys are read from.
 * @param keys  - Remaining keys of the path.
 * @returns The flattened values found; statements which grant nothing are not read.
 */
export function valuesAt(value: unknown, keys: readonly string[]): unknown[] {
  if (Array.isArray(value)) return value.flatMap((v) => valuesAt(v, keys))
  const [key, ...rest] = keys
  if (key === undefined) return [value]
  // AWS returns some structures as JSON text (SQS `RedrivePolicy`): read inside it
  if (typeof value === "string") return valuesAt(parsedJson(value), keys)
  if (typeof value !== "object" || value === null || !canGiveLinks(value)) return []
  // `Items[S3OriginConfig]`: only the elements having that key, e.g. the S3 origins of a distribution
  const filtered = /^([^[\]]+)\[([^[\]]+)\]$/.exec(key)
  if (filtered) {
    const [, name, required] = filtered
    const found = (value as Record<string, unknown>)[name]
    const kept = (Array.isArray(found) ? found : [found]).filter(
      (e) => typeof e === "object" && e !== null && required in e
    )
    return valuesAt(kept, rest)
  }
  // a non-null object can be read by any key; a missing one gives `undefined`
  return valuesAt((value as Record<string, unknown>)[key], rest)
}

/** Form under which domain names are compared: no trailing dot, no letter case. */
const comparableName = (value: string): string => value.replace(/\.$/, "").toLowerCase()

/** Gives the part of a value to compare with the targets, or `undefined` when it has none. */
type ValueExtraction = (value: string) => string | undefined

/**
 * Builds the extraction of a rule target: the first capture group of its regular expression.
 *
 * @param extract - Regular expression source; without it values are compared as they are.
 * @returns The extraction, or `null` (with a warning) when the expression is invalid.
 */
function valueExtraction(extract: string | undefined): ValueExtraction | null {
  if (extract === undefined) return (value) => value
  const regex = compileRegex(extract)
  if (!regex) {
    fileLogger.warn("Invalid `extract` expression; the attribute link rule is ignored", { extract })
    return null
  }
  return (value) => regex.exec(value)?.[1]
}

/**
 * Appends to a value the first string found at each extra path of the resource, with `|`.
 *
 * @returns The joined value, or `undefined` when a path gives none.
 */
function joinedWith(
  resource: AwsResource,
  paths: readonly string[] | undefined,
  first: string
): string | undefined {
  const parts = [first]
  for (const path of paths ?? []) {
    const value = valuesAt(resource.attributes, path.split(".")).find((v) => typeof v === "string")
    if (value === undefined) return undefined
    parts.push(value as string)
  }
  return parts.join("|")
}

/** The keys of an object read down `levels` levels: `{a: {b: 1, c: 2}}` gives `[a, b]` and `[a, c]`. */
function keyPaths(object: object, levels: number): string[][] {
  if (levels <= 0) return [[]]
  return Object.entries(object).flatMap(([key, value]) =>
    typeof value === "object" && value !== null
      ? keyPaths(value, levels - 1).map((rest) => [key, ...rest])
      : levels === 1
        ? [[key]]
        : []
  )
}

/**
 * Joins with `|` the first string found at each path of an object.
 *
 * @returns The joined value, or `undefined` when a path gives none.
 */
function joinedFields(object: object, paths: readonly string[]): string | undefined {
  const parts: string[] = []
  for (const path of paths) {
    const value = valuesAt(object, path.split(".")).find((v) => typeof v === "string")
    if (value === undefined) return undefined
    parts.push(value as string)
  }
  return parts.join("|")
}

/** Gives the ARNs of the resources a value read by a rule refers to. */
type TargetLookup = (value: string) => readonly string[]

/**
 * Indexes the resources a rule can link to. Without a target attribute, a value must be the exact
 * ARN of a candidate; with one, it is compared with that attribute of the candidates, ignoring a
 * trailing dot and the letter case.
 *
 * @param resources - Every resource of the snapshot, among which the candidates are looked up.
 * @param target    - Target of the rule; without it every resource is a candidate, by its ARN.
 */
function targetLookup(
  resources: readonly AwsResource[],
  target: AttributeLinkTarget | undefined
): TargetLookup {
  const attribute = target?.attribute
  const keyOf = attribute === undefined ? (value: string) => value : comparableName
  const candidateRegex = target?.candidateExtract ? compileRegex(target.candidateExtract) : null
  if (target?.candidateExtract && !candidateRegex) {
    fileLogger.warn("Invalid `candidateExtract` expression; the rule has no candidate", {
      candidateExtract: target.candidateExtract,
    })
  }

  const index = new Map<string, string[]>()
  for (const r of resources) {
    if (target && !matchesSelectorList(r, target.match)) continue
    let value = attribute === undefined ? r.arn : resourceValue(r, attribute)
    if (target?.candidateFields) {
      // several values of the candidate together name it
      const parts = target.candidateFields.map((f) => resourceValue(r, f))
      value = parts.every((p) => p !== undefined) ? parts.join("|") : undefined
    } else if (target?.candidateExtract) {
      const groups = value === undefined ? null : candidateRegex?.exec(value)
      value = groups ? groups.slice(1).join("|") : undefined
    }
    // a resource without the target attribute (or with an empty one) cannot be referred to
    const key = value === undefined ? "" : keyOf(value)
    if (!key) continue
    index.set(key, [...(index.get(key) ?? []), r.arn])
  }
  fileLogger.debug(`Indexed ${index.size} target value(s) by ${attribute ?? "ARN"}`)

  return (value) => index.get(keyOf(value)) ?? []
}

/** A resource at the end of a `through` chain. */
interface ChainEnd {
  resource: AwsResource
  through: string[]
}

/**
 * Follows the `through` chain of a rule from a resource: each dot path gives the ARNs of the
 * resources of the next step. References to missing resources are skipped, and a resource reached
 * several times in a step is kept once.
 *
 * @param from    - Resource the chain starts at.
 * @param through - Dot paths of the chain, in order; empty, the chain ends at `from`.
 * @param byArn   - Every resource of the snapshot, by ARN.
 * @returns The resources at the end of the chain, each once, with the ARNs followed to reach them.
 */
export function chainEnds(
  from: AwsResource,
  through: readonly string[],
  byArn: ReadonlyMap<string, AwsResource>
): ChainEnd[] {
  let current: ChainEnd[] = [{ resource: from, through: [] }]
  for (const step of through) {
    const path = step.split(".")
    const next = new Map<string, ChainEnd>()
    for (const end of current) {
      for (const value of valuesAt(end.resource.attributes, path)) {
        const hop = typeof value === "string" ? byArn.get(value) : undefined
        if (hop && !next.has(hop.arn)) {
          next.set(hop.arn, { resource: hop, through: [...end.through, hop.arn] })
        }
      }
    }
    current = [...next.values()]
    if (!current.length) break
  }
  fileLogger.debug(`Chain from ${from.arn} ends at ${current.length} resource(s)`)
  return current
}

/**
 * Adds the links generated from resource attributes (`spec.attributeLinks`), e.g. a lambda `role`
 * attribute holding the ARN of an IAM role, or from a part of the resource ARN (`arn`). The attribute can be read on resources reached
 * through a chain of references (`through`), the link still starting at the matched resource.
 * A value refers to the ARN of its target, unless the rule names another target attribute; a rule
 * can also compare only a part of the value (`target.extract`), and is ignored when that
 * expression is invalid. Values referring to no resource, or to the matched resource itself, are
 * skipped, as are pairs of resources already linked in that direction, whatever the wording.
 *
 * @returns A copy of the graph with the generated links appended.
 */
export function withAttributeLinks(graph: AwsGraphData, spec: ProcessingRules): AwsGraphData {
  const rules = spec.attributeLinks ?? []
  if (!rules.length) return graph

  fileLogger.debug(`Generating links from ${rules.length} attribute rule(s)`)
  const { links: generated, add } = linkCollector(graph.links)
  const byArn = new Map(graph.resources.map((r) => [r.arn, r]))

  for (const rule of rules) {
    const extract = valueExtraction(rule.target?.extract)
    if (!extract) continue
    const path = rule.attribute.split(".")
    const suffix = rule.ignoreSuffix
    const lookup = targetLookup(graph.resources, rule.target)
    const linkTo = (r: AwsResource, ref: string, { resource, through }: ChainEnd) => {
      const source = { holder: resource.arn, attribute: rule.attribute, value: ref, through }
      for (const to of lookup(ref)) {
        if (to === r.arn) continue
        // the label doubles as the kind: it is what the link displays at its start
        add({ from: r.arn, to, kind: rule.label, reverseLabel: rule.reverseLabel }, source)
      }
    }
    for (const r of graph.resources) {
      if (!matchesSelectorList(r, rule.match)) continue
      const holders = chainEnds(r, rule.through ?? [], byArn)
      // `arn` is the field of the resource, not one of its attributes
      const values = holders.flatMap((end) => {
        const { arn, attributes } = end.resource
        const read = rule.attribute === "arn" ? [arn] : valuesAt(attributes, path)
        return read.map((value) => ({ end, value }))
      })
      for (const { end, value } of values) {
        const h = end.resource
        if (rule.keyLevels && typeof value === "object" && value !== null) {
          // an object keyed by names (`apiSummary`: path, then method): its keys name the targets
          for (const keys of keyPaths(value, rule.keyLevels)) {
            const ref = joinedWith(h, rule.and, keys.join("|"))
            if (ref !== undefined) linkTo(r, ref, end)
          }
          continue
        }
        if (rule.fields && typeof value === "object" && value !== null) {
          // an element of a list of objects: its fields together name the target
          const ref = joinedFields(value, rule.fields)
          if (ref !== undefined) linkTo(r, ref, end)
          continue
        }
        if (typeof value !== "string") continue
        const trimmed = suffix && value.endsWith(suffix) ? value.slice(0, -suffix.length) : value
        const first = extract(trimmed)
        if (first === undefined) continue
        const ref = joinedWith(h, rule.and, first)
        if (ref === undefined) continue
        linkTo(r, ref, end)
      }
    }
  }
  fileLogger.debug(`Generated ${generated.length} link(s) from attributes`)
  return { ...graph, links: [...graph.links, ...generated] }
}
