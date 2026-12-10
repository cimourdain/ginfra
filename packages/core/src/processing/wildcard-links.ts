/**
 * Links from the permissions which do not name a resource of the snapshot by its ARN: wildcard ARNs
 * and `Resource: "*"`. Such a permission is linked to every resource it can be about (the viewer
 * draws one link to the group holding them), or reported as unresolved.
 */
import { Logger } from "../utils/logger.js"
import { AwsResourceType, type AwsResource } from "../snapshot/cloud-providers/aws/index.js"
import { CloudProviderResourceType } from "../snapshot/cloud-providers/cloud-provider.types.js"
import { canGiveLinks, chainEnds, valuesAt } from "./attribute-links.js"
import type {
  AWSGroupRelationship,
  AwsGraphData,
  LinkSource,
  PatternLink,
  UnresolvedLink,
} from "./graph.js"
import { linkCollector } from "./link-collector.js"
import type { AttributeLinkRule, ProcessingRules, StatementLinkRule } from "./rules.types.js"
import { matchesSelectorList } from "./selector.js"
import { statementLabel, statementsOf } from "./statement-links.js"

const fileLogger = new Logger("processing/wildcard-links")

const OTHER_ACCOUNT = "another account"
const NOT_FOUND = "not found in the snapshot"
const NO_SERVICE = "names no single service"

/** The fields of an ARN, or of an ARN pattern. */
interface Arn {
  service: string
  region: string
  account: string
  /** Everything after the account. */
  path: string
}

function parseArn(value: string): Arn | undefined {
  const [scheme, , service, region = "*", account = "*", ...path] = value.split(":")
  if (scheme !== "arn" || !service) return undefined
  return { service, region, account, path: path.length ? path.join(":") : "*" }
}

/** Wildcards, and the policy variables, whose value is not known. */
const WILDCARD = /[*?]|\$\{/

/** A resource under one of the ARNs naming it. */
interface Candidate extends Arn {
  arn: string
  /** Only found by its whole path: a prefix of it does not cover it. */
  exactOnly?: boolean
}

/** API Gateway methods are named by `execute-api` ARNs in permissions. */
const API_METHOD = /\/restapis\/([^/]+)\/resources\/([^/]+)\/methods\/([^/]+)$/
/** So are authorizers, as the source calling their function. */
const API_AUTHORIZER = /\/restapis\/([^/]+)\/(authorizers\/[^/]+)$/

function candidates(resources: readonly AwsResource[]): Candidate[] {
  return resources.flatMap((r) => {
    // accounts and regions are containers: no permission is about them
    if (r.type === "account" || r.type === "aws:region") return []
    const arn = parseArn(r.arn)
    if (!arn) return []
    const named: Candidate[] = [{ ...arn, arn: r.arn }]
    const method = API_METHOD.exec(r.arn)
    const authorizer = API_AUTHORIZER.exec(r.arn)
    const invoked = method
      ? `${method[1]}/${method[3]}/${method[2]}`
      : authorizer && `${authorizer[1]}/${authorizer[2]}`
    if (invoked) {
      const exactOnly = !method
      named.push({ ...arn, service: "execute-api", path: invoked, arn: r.arn, exactOnly })
    }
    return named
  })
}

/** Whether a resource can be in the account and region of a pattern. */
const sameField = (pattern: string, value: string) =>
  !value || !pattern || WILDCARD.test(pattern) || pattern === value

/** Whether an ARN path is a prefix, or is under it. A prefix ending with a separator is only a start. */
const isUnder = (path: string, prefix: string) =>
  !prefix ||
  path === prefix ||
  (path.startsWith(prefix) && (/[:/]$/.test(prefix) || /^[:/]/.test(path.slice(prefix.length))))

/**
 * Prefixes of a pattern path to look for, the first one having resources wins. A wildcard which is a
 * whole part (`<id>/*`) leaves what is before it, and nothing broader. A wildcard ending a name
 * (`datadog/api-key-*`) leaves the parts holding that name, up to the whole service.
 */
function searchedPrefixes(path: string): string[] {
  const wildcard = path.search(WILDCARD)
  if (wildcard < 0) return [path]
  const literal = path.slice(0, wildcard)
  if (!literal || /[:/]$/.test(literal)) return [literal.slice(0, -1)]
  const parts = [...literal.matchAll(/[:/]/g)].map((m) => literal.slice(0, m.index + 1))
  return [...parts.reverse(), ""]
}

/** What a pattern refers to: one resource, the resources of a prefix, or nothing and why. */
type Resolution = { resource: string } | { resources: string[] } | { reason: string }

function resolve(pattern: Arn, accounts: ReadonlySet<string>, all: Candidate[]): Resolution {
  if (WILDCARD.test(pattern.service)) return { reason: NO_SERVICE }
  if (pattern.account && !WILDCARD.test(pattern.account) && !accounts.has(pattern.account)) {
    return { reason: OTHER_ACCOUNT }
  }
  const service = all.filter(
    (c) =>
      c.service === pattern.service &&
      sameField(pattern.region, c.region) &&
      (!c.account || accounts.has(c.account))
  )
  // what follows the name of a bucket names objects, which are not resources of the snapshot
  const [bucket] = pattern.path.split("/")
  const object = pattern.service === "s3" && bucket !== pattern.path && !WILDCARD.test(bucket)
  for (const prefix of object ? [bucket] : searchedPrefixes(pattern.path)) {
    const found = [
      ...new Set(
        service
          .filter((c) => (c.exactOnly ? c.path === prefix : isUnder(c.path, prefix)))
          .map((c) => c.arn)
      ),
    ]
    if (!found.length) continue
    const exact = found.length === 1 && service.some((c) => c.arn === found[0] && c.path === prefix)
    return exact ? { resource: found[0] } : { resources: found }
  }
  return { reason: NOT_FOUND }
}

const toArray = <T>(v: T | T[] | undefined): T[] =>
  v === undefined ? [] : Array.isArray(v) ? v : [v]

/** One permission to resolve, and the link it would give. */
interface Permission {
  /** The end of the link which is a resource. */
  resource: string
  /** The other end is the start of the link (a source allowed by a resource policy). */
  incoming: boolean
  /** Wording of the link on the side of `resource`. */
  label: string
  reverseLabel: string
  source: LinkSource
  /** Accounts in which the permission is. */
  accounts: ReadonlySet<string>
}

/** Services whose ARN name differs from the service part of their resource type. */
const SERVICE_TYPE_NAMES: Record<string, string> = {
  "execute-api": "ApiGateway",
  elasticloadbalancing: "ElasticLoadBalancingV2",
}

/** Type of a stand-in resource: `serviceOf` gives back the service, so its icon rule applies. */
function externalType(service: string): AwsResource["type"] {
  const name =
    SERVICE_TYPE_NAMES[service] ??
    service.replace(/(^|[-_])(\w)/g, (_, __, c: string) => c.toUpperCase())
  return `AWS::${name}::External` as AwsResource["type"]
}

/**
 * Stand-in accounts, regions and resources for the permissions about another account. The same
 * account (and region) is created once, whatever the number of resources in it.
 */
function externalResources() {
  const resources = new Map<string, AwsResource>()
  const groups: AWSGroupRelationship[] = []

  const container = (arn: string, resource: () => AwsResource, parent?: string) => {
    if (resources.has(arn)) return
    resources.set(arn, resource())
    if (parent) groups.push({ parent, child: arn })
  }

  /** @returns The ARN of the stand-in resource for an ARN of another account. */
  const add = (value: string, arn: Arn): string => {
    const account = `arn:aws:iam::${arn.account}:root`
    container(account, () => ({
      id: account,
      arn: account,
      type: CloudProviderResourceType.Account,
      name: arn.account,
      attributes: { accountId: arn.account },
    }))
    let parent = account
    if (arn.region && !WILDCARD.test(arn.region)) {
      const region = `arn:aws:account::${arn.account}:region/${arn.region}`
      container(
        region,
        () => ({
          id: region,
          arn: region,
          type: AwsResourceType.AwsRegion,
          name: arn.region,
          attributes: { regionId: arn.region, accountId: arn.account, region: arn.region },
        }),
        account
      )
      parent = region
    }
    container(
      value,
      () => ({
        id: value,
        arn: value,
        type: externalType(arn.service),
        name: arn.path,
        attributes: { arn: value },
      }),
      parent
    )
    return value
  }
  return { add, resources: () => [...resources.values()], groups: () => groups }
}

/** Collects the links of the permissions; those to the same resources share one, with every wording. */
function permissionCollector(graph: AwsGraphData) {
  const all = candidates(graph.resources)
  const { links, add } = linkCollector(graph.links)
  const external = externalResources()
  const patterns = new Map<string, PatternLink>()
  const unresolved = new Map<string, UnresolvedLink>()

  const addSource = (sources: LinkSource[], source: LinkSource) => {
    const same = (s: LinkSource) =>
      s.holder === source.holder && s.attribute === source.attribute && s.value === source.value
    if (!sources.some(same)) sources.push(source)
  }

  const fail = (p: Permission, value: string, reason: string) => {
    const { resource, incoming, label, source } = p
    const key = [resource, incoming, label, value].join("|")
    const known = unresolved.get(key)
    if (known) addSource(known.sources, source)
    else unresolved.set(key, { resource, incoming, label, value, reason, sources: [source] })
  }

  const pattern = (p: Permission, found: string[], wording: string[], broad: boolean) => {
    const targets = found.filter((arn) => arn !== p.resource).sort()
    if (!targets.length) return // the permission is about the resource itself
    const { resource, incoming, label, source } = p
    const key = [resource, incoming, label, broad, ...targets].join("|")
    let link = patterns.get(key)
    if (!link) {
      link = { resource, incoming, label, targets, wording: [], broad, sources: [] }
      patterns.set(key, link)
    }
    link.wording = [...new Set([...link.wording, ...wording])]
    addSource(link.sources, source)
  }

  /** An ARN, with or without wildcards, which is not the one of a resource. */
  const arn = (p: Permission, value: string) => {
    const parsed = parseArn(value)
    if (!parsed) return
    const found = resolve(parsed, p.accounts, all)
    // another account: a stand-in resource of that account is linked
    const resource =
      "reason" in found && found.reason === OTHER_ACCOUNT
        ? { resource: external.add(value, parsed) }
        : found
    if ("reason" in resource) fail(p, value, resource.reason)
    else if ("resources" in resource) pattern(p, resource.resources, [parsed.path], false)
    else if (resource.resource !== p.resource) {
      const [from, to] = p.incoming
        ? [resource.resource, p.resource]
        : [p.resource, resource.resource]
      const [kind, reverseLabel] = p.incoming
        ? [p.reverseLabel, p.label]
        : [p.label, p.reverseLabel]
      add({ from, to, kind, reverseLabel }, p.source)
    }
  }

  /** `Resource: "*"`: the resources of the services of the actions. */
  const everything = (p: Permission, actions: string[]) => {
    const services = new Map<string, string[]>()
    for (const action of actions) {
      const service = action.includes(":") ? action.split(":")[0].toLowerCase() : action
      services.set(service, [...(services.get(service) ?? []), action])
    }
    for (const [service, names] of services) {
      const found = resolve({ service, region: "*", account: "*", path: "*" }, p.accounts, all)
      if ("reason" in found) fail(p, names.join(", "), found.reason)
      else {
        const arns = "resources" in found ? found.resources : [found.resource]
        pattern(p, arns, names, true)
      }
    }
  }

  const result = (): AwsGraphData => {
    fileLogger.debug(
      `Permissions give ${links.length} link(s), ${patterns.size} pattern link(s), ${unresolved.size} unresolved`
    )
    return {
      ...graph,
      resources: [...graph.resources, ...external.resources()],
      groups: [...graph.groups, ...external.groups()],
      links: [...graph.links, ...links],
      patternLinks: [...patterns.values()],
      unresolved: [...unresolved.values()],
    }
  }
  return { arn, everything, result }
}

type Collector = ReturnType<typeof permissionCollector>

/** Accounts of a resource: the one of its ARN, or all those of the snapshot when it names none. */
function accountsOf(arn: string, roots: ReadonlySet<string>): ReadonlySet<string> {
  const account = parseArn(arn)?.account ?? ""
  return /^\d+$/.test(account) ? new Set([account]) : roots
}

/** The statements of the policies read by an attribute rule with `wildcards`. */
function ofAttributeRule(
  rule: AttributeLinkRule,
  graph: AwsGraphData,
  roots: ReadonlySet<string>,
  collector: Collector
) {
  const byArn = new Map(graph.resources.map((r) => [r.arn, r]))
  const path = rule.attribute.split(".")
  const key = path.pop()!
  const suffix = rule.ignoreSuffix

  for (const matched of graph.resources) {
    if (!matchesSelectorList(matched, rule.match)) continue
    for (const { resource: holder, through } of chainEnds(matched, rule.through ?? [], byArn)) {
      for (const statement of valuesAt(holder.attributes, path)) {
        if (typeof statement !== "object" || statement === null) continue
        if (!canGiveLinks(statement)) continue
        const { Action, [key]: values } = statement as Record<string, string | string[]>
        for (const value of toArray(values)) {
          if (typeof value !== "string") continue
          const permission: Permission = {
            resource: matched.arn,
            incoming: false,
            label: rule.label,
            reverseLabel: rule.reverseLabel,
            source: { holder: holder.arn, attribute: rule.attribute, value, through },
            accounts: accountsOf(holder.arn, roots),
          }
          if (value === "*") collector.everything(permission, toArray(Action))
          // an exact ARN of the snapshot is linked by the attribute rule itself
          else if (!byArn.has(value)) {
            const trimmed =
              suffix && value.endsWith(suffix) ? value.slice(0, -suffix.length) : value
            if (!byArn.has(trimmed)) collector.arn(permission, value)
          }
        }
      }
    }
  }
}

/** The sources allowed by the resource policies of a statement rule. */
function ofStatementRule(
  rule: StatementLinkRule,
  graph: AwsGraphData,
  roots: ReadonlySet<string>,
  collector: Collector
) {
  const arns = new Set(graph.resources.map((r) => r.arn))
  for (const holder of graph.resources) {
    if (!matchesSelectorList(holder, rule.match)) continue
    for (const statement of statementsOf(holder, rule.attribute)) {
      const label = statementLabel(statement)
      if (!label) continue
      for (const value of toArray(statement.Condition?.ArnLike?.["AWS:SourceArn"])) {
        if (arns.has(value)) continue // linked by the statement rule itself
        const source = { holder: holder.arn, attribute: rule.attribute, value, through: [] }
        const accounts = accountsOf(holder.arn, roots)
        collector.arn(
          { resource: holder.arn, incoming: true, label, reverseLabel: label, source, accounts },
          value
        )
      }
    }
  }
}

/**
 * Adds the links of the permissions naming no resource by its ARN: those of the attribute rules with
 * `wildcards`, and the sources of the statement rules. Run it after both generations.
 *
 * @returns A copy of the graph with `patternLinks`, `unresolved` and the links to single resources.
 */
export function withWildcardLinks(graph: AwsGraphData, spec: ProcessingRules): AwsGraphData {
  const roots = new Set(graph.rootIds.map((arn) => parseArn(arn)?.account ?? ""))
  const collector = permissionCollector(graph)
  for (const rule of spec.attributeLinks ?? []) {
    if (rule.wildcards) ofAttributeRule(rule, graph, roots, collector)
  }
  for (const rule of spec.statementLinks ?? []) ofStatementRule(rule, graph, roots, collector)
  return collector.result()
}
