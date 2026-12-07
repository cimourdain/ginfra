import type { AwsService } from "@ginfra/core"

// ── Selectors ─────────────────────────────────────────────────────────────────

export type Selector =
  | { service: AwsService }
  | { resourceType: string }
  | { tag: { key: string; value?: string } }
  | { arn: string } // exact match
  | { arnPrefix: string } // e.g. "arn:aws:lambda"
  /** Regex tested against a resource attribute: `name`, `arn`, `metadata.tags.team`, `attributes.x`… */
  | { attribute: string; regex: string }

export type SelectorList = Selector | Selector[] // array = AND

// ── Style primitives ──────────────────────────────────────────────────────────

export interface BlockStyle {
  background?: string
  borderColor?: string
  borderWidth?: number
  borderRadius?: number
  borderStyle?: "solid" | "dashed" | "dotted"
  padding?: number
  font?: { size?: number; color?: string; weight?: string }
}

export interface LinkStyle {
  color?: string
  width?: number
  style?: "solid" | "dashed" | "dotted"
  arrowHead?: "triangle" | "open" | "none"
  arrowTail?: "triangle" | "open" | "none"
  labelFont?: { size?: number; color?: string }
}

/**
 * Icon of the resources of a rule. It is not drawn on the blocks: it precedes the name of a group
 * whose resources are all of one service. `size` and `position` are accepted but no longer used.
 */
export interface IconConfig {
  src: string
  size?: number
  position?: "top-left" | "top-right" | "center" | "background"
}

// ── Position types ────────────────────────────────────────────────────────────

export type PositionConfig =
  | { type: "auto" }
  | { type: "absolute"; x: number; y: number }
  | {
      type: "relative"
      anchor: Selector
      side: "left" | "right" | "top" | "bottom"
      offset?: number
    }
  | { type: "overlap"; anchor: Selector; dx: number; dy: number }

// ── Render decisions ──────────────────────────────────────────────────────────

export interface RenderAsBlock {
  as: "block"
  parent?: SelectorList
  /** Resource field or attribute key to use as the block title. Defaults to "name". */
  titleFromAttribute?: string
  attributes?: string[]
  icon?: IconConfig
  style?: BlockStyle
  position?: PositionConfig
  order?: number
}

export interface RenderAsLink {
  as: "link"
  from: Selector
  to: Selector
  /** `reverse`: shown at the end of the link (defaults to a mirror of `static` when known). */
  label?: { attribute?: string; static?: string; reverse?: string }
  style?: LinkStyle
  direction?: "forward" | "backward" | "both" | "none"
}

export interface RenderAsHidden {
  as: "hidden"
}

export type RenderDecision = RenderAsBlock | RenderAsLink | RenderAsHidden

// ── Rules ─────────────────────────────────────────────────────────────────────

export interface Rule {
  match: SelectorList
  render: RenderDecision
}

// ── Global defaults ───────────────────────────────────────────────────────────

export interface GlobalDefaults {
  block: Required<BlockStyle> & {
    icon: { size: number; position: IconConfig["position"] }
    attributes: string[]
  }
  link: Required<LinkStyle>
  /** Groups are always filled with their `borderColor`, so they have no `background`. */
  container: Required<Omit<BlockStyle, "background">> & {
    labelPosition: "top-left" | "top-center"
  }
}

// ── Filters ───────────────────────────────────────────────────────────────────

export interface SpecFilters {
  /** Post-filter: a resource is kept only if it matches every list. */
  include?: SelectorList[]
  /**
   * Exclusion rules (a resource matching ANY list is excluded). They are applied while walking the
   * relationships from the entrypoint: an excluded resource is not drawn and its relationships
   * are not followed, so resources only reachable through it disappear too.
   */
  exclude?: SelectorList[]
}

// ── Links generated from attributes ──────────────────────────────────────────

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
 * resources (or another of their values, see `target`), so they need not be declared in the
 * snapshot `links`. The link goes from the resource to the referenced one; none is generated if
 * they are already linked in that direction.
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
 * Not supported yet (see docs/en/viewer/aws/hierarchy-and-links.md): wildcards in the ARNs, NotAction / NotResource, other conditions.
 */
export interface StatementLinkRule {
  /** Resources whose policy is inspected. */
  match: SelectorList
  /** Dot path to the statement list, e.g. "policy.Policy.Statement". */
  attribute: string
}

// ── Grouping & collapsing ─────────────────────────────────────────────────────

/** Resources matching the rule are drawn together in one named group (inside their region). */
export interface GroupRule {
  /** Identifier used to place the group in `DiagramSpec.layout` (defaults to the name). */
  key?: string
  name: string
  /** How blocks are laid out inside the group: side by side (default) or stacked. */
  direction?: "row" | "column"
  /** Number of columns (row direction: blocks per line is unlimited by default; column: 1). */
  columns?: number
  /** Blocks per line ("row") or per column ("column") before wrapping to the next one. */
  splitAfter?: number
  /** Array = OR of SelectorLists (each SelectorList being an AND). */
  match: SelectorList[]
}

/**
 * Descendants (via the resource hierarchy) of a `root` resource that match `members` are merged
 * into that root. Their links are re-attached to the root.
 */
export interface CollapseRule {
  root: SelectorList[] // OR
  members: SelectorList[] // OR
}

/** Table placement of groups: rows top to bottom, columns left to right; a column is a group key or a nested table. */
export interface TableLayout {
  rows: { columns: (string | TableLayout)[] }[]
}

/** Arrangement of the resources of a subgroup. */
export interface SubgroupDisposition {
  direction: "row" | "column"
  /** Resources per line ("row") or per column ("column") before wrapping; no split by default. */
  splitAfter?: number
}

/** A containment which gives no link: the parent and the child must match the selectors given. */
export interface ContainmentLinkException {
  parent?: SelectorList
  child?: SelectorList
}

/** Links generated from the hierarchy, from each child to its parent. */
export interface ContainmentLinks {
  /** Default: "part of". */
  label?: string
  /** Default: "contains". */
  reverseLabel?: string
  /** Every containment gives a link but these. */
  exceptions?: ContainmentLinkException[]
}

/** Space between resource blocks, in pixels. */
export interface BlockSpacing {
  horizontal?: number
  vertical?: number
}

// ── Top-level spec ────────────────────────────────────────────────────────────

export interface DiagramSpec {
  /** Resource the diagram is built from. Defaults to the root resource (AWS: the account). */
  entrypoint?: SelectorList
  /** Max number of relationships followed from the entrypoint. Undefined = unlimited. */
  inspectionDepth?: number
  filters?: SpecFilters
  /** Links generated from resource attributes (in addition to the snapshot links). */
  attributeLinks?: AttributeLinkRule[]
  /** Links generated from the policy statements of resources. */
  statementLinks?: StatementLinkRule[]
  containmentLinks?: ContainmentLinks
  grouping?: GroupRule[]
  /** Group resources matching no grouping rule by service (default: true). When false they share one "Ungrouped" group. */
  groupRemainingByService?: boolean
  /**
   * Placement of groups inside each region: lines are stacked top to bottom, the groups of a line
   * sit left to right. Entries are group labels (rule name or service, case-insensitive). Groups
   * not listed are appended below, one per line, in their default order.
   */
  arrangement?: string[][]
  /** Table placement of groups inside each region (by group key); wins over `arrangement`. */
  layout?: TableLayout
  /**
   * Table placement of the subgroups of auto-generated groups, by group key (e.g. "apigateway"):
   * a cell is a subgroup title (API name or resource type), case-insensitive. The cell
   * "AWS::ApiGateway::RestApi" stands for every REST API the table does not name, as one column
   * each. Subgroups the table does not place are stacked below it. The key `<group key>/*` places the subgroups nested in
   * each of them, e.g. the types inside every API ("apigateway/*").
   */
  subgroupLayouts?: Record<string, TableLayout>
  /**
   * Arrangement of the resources inside the subgroups, by group key as `subgroupLayouts`, then by
   * subgroup title, case-insensitive (e.g. "apigateway/*" then "method"). A resource type under
   * `<group key>/*` also applies to the APIs holding only that type, which have no nested box.
   */
  subgroupDispositions?: Record<string, Record<string, SubgroupDisposition>>
  /** Space between the resource blocks of a group or subgroup; 56 in each direction by default. */
  blockSpacing?: BlockSpacing
  collapsing?: CollapseRule[]
  defaults: GlobalDefaults
  rules: Rule[]
  overrides?: Record<string, RenderDecision> // keyed by ARN
}
