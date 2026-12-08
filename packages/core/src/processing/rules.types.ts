/** The rules of the viewer configuration generating links: all the processing reads of it. */
import type { SelectorList } from "./selector.js"

/** Resources an attribute link rule can link to, and how a value refers to one of them. */
export interface AttributeLinkTarget {
  /** Only these resources are candidates. */
  match: SelectorList
  /**
   * Regular expression applied to a value (after `ignoreSuffix`): its first capture group is what
   * is compared. A value which does not match gives no link; with an invalid expression, the whole
   * rule is ignored.
   */
  extract?: string
  /**
   * Candidate field compared with the value: `name`, `domainName`, `metadata.tags.x`… Such a
   * comparison ignores a trailing dot and the letter case. Defaults to the ARN, compared exactly.
   */
  attribute?: string
  /**
   * Regular expression applied to the candidate field (`attribute`) before comparing: the value
   * becomes its capture groups joined by `|`, e.g. `/restapis/([^/]+)/stages/([^/]+)$` on an ARN
   * gives `apiId|stage`. A candidate which does not match cannot be referred to. Use it with the
   * rule's `and` to match a pair of values.
   */
  candidateExtract?: string
  /**
   * Instead of `attribute` and `candidateExtract`: dot paths of the candidate whose values, joined
   * with `|` in this order, are compared with the value, e.g. `["path", "httpMethod", "restApiId"]`.
   * A candidate lacking one of them cannot be referred to.
   */
  candidateFields?: string[]
}

/**
 * Generates links from a resource attribute holding the ARN (string) or ARNs (string[]) of other
 * resources (or another of their values, see `target`). The link goes from the resource to the
 * referenced one; none is generated if they are already linked in that direction.
 * Policy statements met on the attribute path are only read when their `Effect` is `Allow` and
 * they use neither `NotAction` nor `NotResource`.
 */
export interface AttributeLinkRule {
  /** Resources the rule applies to. */
  match: SelectorList
  /**
   * Chain of dot paths followed, in order, from the matched resource to intermediate resources
   * referred to by ARN, e.g. ["role", "AttachedPolicies.PolicyArn"] for the policies of a function role.
   * `attribute` is then read on the last of them, and the link still starts at the matched
   * resource. A reference to a missing resource ends its branch of the chain.
   */
  through?: string[]
  /**
   * Dot path to the target ARN(s) or `target` values (read on the last `through` resources, if
   * any); lists met on the way are gone through, e.g. "Document.Statement.Resource". "arn" reads the ARN of
   * the resource itself, usually with `target.extract`. A key followed by a name in brackets keeps
   * only the elements having that key: `DistributionConfig.Origins.Items[S3OriginConfig].DomainName`.
   */
  attribute: string
  /** Suffix removed from a value before looking for the target, e.g. "/*". */
  ignoreSuffix?: string
  /**
   * The attribute is the `Resource` of policy statements: the values naming no resource of the
   * snapshot (ARNs with wildcards, "*" with the `Action` of the statement) are linked to the
   * resources they can be about, or listed as unresolved. Do not combine with `target`, `and`,
   * `fields` or `keyLevels`.
   */
  wildcards?: boolean
  /**
   * Dot paths of further values read on the same resource as `attribute`, that must match too:
   * the values are joined with `|` after the first one and compared with the candidates
   * (see `target.candidateExtract`), e.g. `attribute: restApiId` and `and: ["stage"]` to refer
   * to a stage. A resource lacking one of them gives no link.
   */
  and?: string[]
  /**
   * For an `attribute` reading objects (the elements of a list, e.g. `apiStages`): dot paths of
   * fields of each object, joined with `|` in this order and compared with the candidates (see
   * `target.candidateExtract`). Unlike `and`, the fields are those of one element, so that the
   * `apiId` and `stage` of a usage plan stay together.
   */
  fields?: string[]
  /**
   * For an `attribute` reading an object keyed by names (the `apiSummary` of a deployment: path,
   * then HTTP method): the number of levels of keys to go down. Each chain of keys, joined with
   * `|` and followed by the values of `and`, names a target (see `target.candidateFields`).
   */
  keyLevels?: number
  /** Target resources of the rule. By default any resource, referred to by its ARN. */
  target?: AttributeLinkTarget
  /** Shown at the start of the link (on the resource holding the attribute). */
  label: string
  /** Shown at the end of the link (on the referenced resource). */
  reverseLabel: string
}

/**
 * Generates links from the statements of a resource policy. Each statement targets the resources
 * named in `Condition.ArnLike["AWS:SourceArn"]`; the link goes from each of them to the resource
 * holding the policy and reads "<Effect>-<Actions>" on both sides.
 * A source with wildcards, or missing from the snapshot, is linked to the resources it can be about
 * or listed as unresolved.
 * Not supported yet (see docs/en/viewer/aws/groups-and-links.md): NotAction / NotResource, other conditions.
 */
export interface StatementLinkRule {
  /** Resources whose policy is inspected. */
  match: SelectorList
  /** Dot path to the statement list, e.g. "policy.Policy.Statement". */
  attribute: string
}

/** A containment which gives no link: the parent and the child must match the selectors given. */
export interface ContainmentLinkException {
  parent?: SelectorList
  child?: SelectorList
}

/** Links generated from the groups, from each child to its parent. */
export interface ContainmentLinks {
  /** Default: "part of". */
  label?: string
  /** Default: "contains". */
  reverseLabel?: string
  /** Every containment gives a link but these. */
  exceptions?: ContainmentLinkException[]
}

export interface ProcessingRules {
  attributeLinks?: AttributeLinkRule[]
  statementLinks?: StatementLinkRule[]
  containmentLinks?: ContainmentLinks
}
