import type {
  AttributeLinkRule,
  ContainmentLinks,
  Selector,
  SelectorList,
  StatementLinkRule,
} from "@ginfra/core"

// the selectors and link rules are those of the snapshot processing, in `@ginfra/core`
export type {
  AttributeLinkRule,
  AttributeLinkTarget,
  ContainmentLinkException,
  ContainmentLinks,
  Selector,
  SelectorList,
  StatementLinkRule,
} from "@ginfra/core"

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

// ── Grouping & collapsing ─────────────────────────────────────────────────────

/**
 * A consistent group of resources: the ones matching the rule are drawn together in one named
 * group. A group holds resources and / or other groups. Accounts and regions are groups too, but
 * they come from the resources and cannot be defined here.
 */
export interface GroupRule {
  /** Identifier used by `parent` and `DiagramSpec.layout` (defaults to the name). */
  key?: string
  name: string
  /**
   * Identifier of the group holding this one: the key of another rule, or of an auto-generated
   * service group (e.g. "lambda"). By default the group is directly in the region of its resources
   * (their account, or the canvas, when they have none).
   */
  parent?: string
  /** How blocks are laid out inside the group: side by side (default) or stacked. */
  direction?: "row" | "column"
  /** Number of columns (row direction: blocks per line is unlimited by default; column: 1). */
  columns?: number
  /** Blocks per line ("row") or per column ("column") before wrapping to the next one. */
  splitAfter?: number
  /**
   * Array = OR of SelectorLists (each SelectorList being an AND). Empty for a group only holding
   * other groups. A resource matching both a group and one nested in it goes in the nested one.
   */
  match: SelectorList[]
  /**
   * Not a group of its own: `name` and `parent` of the generated service group whose key this is.
   * `match` is then empty.
   */
  generated?: boolean
}

/**
 * Descendants (via the resource groups) of a `root` resource that match `members` are merged
 * into that root. Their links are re-attached to the root.
 */
export interface CollapseRule {
  root: SelectorList[] // OR
  members: SelectorList[] // OR
}

/** Column of a table: the group(s) placed there, and how their content is laid out. */
export interface TableCell {
  /**
   * A group key, or else a regular expression matching whole keys (case-insensitive), which picks the
   * groups the table does not name: "apigateway/api/[^/]+" is every other REST API group.
   */
  key: string
  /** Resources side by side (default) or stacked. */
  direction?: "row" | "column"
  /** Resources per line ("row") or per column ("column") before wrapping. */
  splitAfter?: number
}

/** Table placement of groups: rows top to bottom, columns left to right. */
export interface TableLayout {
  rows: { columns: (TableCell | TableLayout)[] }[]
}

/** Space between resource blocks, in pixels. */
export interface BlockSpacing {
  horizontal?: number
  vertical?: number
}

// ── Top-level spec ────────────────────────────────────────────────────────────

export interface DiagramSpec {
  /** JSON schema of the file, for editors. */
  $schema?: string
  /** Path of a file this one extends, or list of paths (the later win), relative to this file. Read by the loader, not part of the merged spec. */
  extends?: string | string[]
  /** Resource the diagram is built from. Defaults to the root resource (AWS: the account). */
  entrypoint?: SelectorList
  /** Max number of relationships followed from the entrypoint. Undefined = unlimited. */
  inspectionDepth?: number
  filters?: SpecFilters
  /** Links generated from resource attributes. */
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
  /**
   * Table placement of groups (by group key), applied wherever the groups it names are siblings:
   * directly in a region or inside another group. Wins over `arrangement`. Groups not listed are
   * appended below, one per line.
   */
  layout?: TableLayout
  /** Space between the resource blocks of a group; 56 in each direction by default. */
  blockSpacing?: BlockSpacing
  collapsing?: CollapseRule[]
  defaults: GlobalDefaults
  rules: Rule[]
  overrides?: Record<string, RenderDecision> // keyed by ARN
}
