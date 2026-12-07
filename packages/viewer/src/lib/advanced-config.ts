import { load, YAMLException } from "js-yaml"
import type { BlockSpacing, SubgroupDisposition, TableLayout } from "../spec.types"
import type { AwsResource } from "../types"
import { compileRegex } from "./resource-colors"
import { serviceOf } from "./service"
import {
  emptyOptions,
  type AttributeFilter,
  type DiagramOptions,
  type ResourceColorRule,
} from "./options"

/**
 * Advanced configuration: the diagram is described by a YAML text (see `CONFIG_HELP`).
 * `parseAdvancedConfig` validates it and turns it into `DiagramOptions`; nothing is applied when
 * the validation reports an error.
 */

export interface ConfigIssue {
  /** Location in the document, e.g. `diagram.filters[0].regex`. */
  path: string
  message: string
}

export interface ConfigContext {
  /** Resources of the snapshot: used to resolve the entrypoint and the auto-group keys. */
  resources: Pick<AwsResource, "id" | "arn" | "type">[]
  /** Ids of the available diagram themes. */
  themes: string[]
  /** CSS colour → #rrggbb, or null when it is not a valid CSS colour. */
  color: (value: string) => string | null
}

export interface ConfigResult {
  options?: DiagramOptions
  errors: ConfigIssue[]
  warnings: ConfigIssue[]
}

export const DEFAULT_CONFIG = `diagram:
  auto-group-resources: true
`

/** Shown for a preset saved before advanced mode: its rules apply, but have no YAML form. */
export const LEGACY_PRESET_CONFIG = `# This preset was saved before the advanced mode: its rules are applied to the diagram
# but are not expressed here. Applying this text replaces them.
${DEFAULT_CONFIG}`

export const CONFIG_HELP = `diagram:
  entrypoint: <str>             # optional resource id (default: root account)
  inspection-depth: <int>       # optional
  filters:                      # optional, resources must match ALL
    - attribute: <str>          # arn, name, metadata.tag.<key>, attribute.<name>
      regex: <str>
  auto-group-resources: <bool>  # default true
  theme: <str>                  # optional theme key
  styles:                       # optional, overrides the theme
    canevas:
      background-color: <css color>
    resources:
      default:                  # <RESOURCE_STYLE_TYPE>
        background-color: <css color>
        border-color: <css color>
        text-color: <css color>
        title-font-size: <size>
        attributes-font-size: <size>
        spacing: <int>          # pixels between blocks, >= 24 (default 56), or
                                # { horizontal: <int>, vertical: <int> }
      custom:
        - name: <str>           # optional, description in the legend
          filter: { attribute: <str>, regex: <str> }
          style: <RESOURCE_STYLE_TYPE>
    links:
      default:
        line-color: <css color>
        label-text-color: <css color>
        label-text-outline-color: <css color>
        label-text-font-size: <size>
    groups:
      default:                  # <GROUP_STYLE_TYPE>
        background-color: <css color>
        border-color: <css color>
        title-color: <css color>
        title-font-size: <size>

groups:
  <GROUP_KEY>:
    name: <str>                 # optional, defaults to the key
    filters:                    # mandatory, resources must match ALL
      - attribute: <str>
        regex: <str>
    style:                      # optional
      group: <GROUP_STYLE_TYPE>
      resources: <RESOURCE_STYLE_TYPE>
    layout-disposition:
      direction: Horizontal     # Horizontal | Vertical
      split-after-count: <int>  # default: no split

layout:                         # <TABLE_LAYOUT>
  rows:
    - columns:                  # each item: a <GROUP_KEY> or a <TABLE_LAYOUT>
        - <GROUP_KEY>
        - rows: [ ... ]

subgroup-layouts:               # optional, placement inside auto-generated groups
  <GROUP_KEY>:                  # a <TABLE_LAYOUT> whose items are subgroup titles
    rows:                       # (API name or resource type; unknown titles are ignored)
      - columns: [<SUBGROUP_TITLE>, ...]
                                # AWS::ApiGateway::RestApi: one column per REST API
                                # which is not named in this table
  <GROUP_KEY>/*:                # same, inside each subgroup (e.g. the types of every API)
    rows:
      - columns: [<SUBGROUP_TITLE>, ...]

subgroup-dispositions:          # optional, arrangement of the resources inside subgroups
  <GROUP_KEY>:                  # or <GROUP_KEY>/* for the subgroups nested in each of them
    <SUBGROUP_TITLE>:           # unknown titles are ignored
      direction: Horizontal     # Horizontal | Vertical
      split-after-count: <int>  # default: no split`

// ── Parsing ───────────────────────────────────────────────────────────────────

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v)

const MIN_BLOCK_SPACING = 24

const RESOURCE_STYLE_KEYS = {
  "background-color": "color",
  "border-color": "color",
  "text-color": "color",
  "title-font-size": "size",
  "attributes-font-size": "size",
} as const
const LINK_STYLE_KEYS = {
  "line-color": "color",
  "label-text-font-size": "size",
  "label-text-color": "color",
  "label-text-outline-color": "color",
} as const
const GROUP_STYLE_KEYS = {
  "background-color": "color",
  "border-color": "color",
  "title-color": "color",
  "title-font-size": "size",
} as const
type StyleKeys = Record<string, "color" | "size">

const SIZE = /^\d+(\.\d+)?(px|pt|em|rem)?$/

export function parseAdvancedConfig(text: string, ctx: ConfigContext): ConfigResult {
  const errors: ConfigIssue[] = []
  const warnings: ConfigIssue[] = []
  const err = (path: string, message: string) => errors.push({ path, message })
  const result = (options?: DiagramOptions): ConfigResult => ({
    options: errors.length ? undefined : options,
    errors,
    warnings,
  })

  let doc: unknown
  try {
    // js-yaml rejects a document with no content: an empty configuration means "all defaults"
    const blank = text.split("\n").every((l) => !l.trim() || l.trim().startsWith("#"))
    doc = blank ? {} : (load(text) ?? {})
  } catch (e) {
    const y = e as YAMLException
    const where = y.mark ? `line ${y.mark.line + 1}, column ${y.mark.column + 1}` : "document"
    err(where, `YAML syntax error: ${y.reason ?? y.message}`)
    return result()
  }
  if (!isObj(doc)) {
    err(
      "document",
      "the configuration must be a mapping with the keys diagram, groups, layout, subgroup-layouts"
    )
    return result()
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────
  /** A mapping whose keys are limited to `allowed`. */
  const mapping = (v: unknown, path: string, allowed: readonly string[]): Obj | undefined => {
    if (!isObj(v)) {
      err(path, "expected a mapping")
      return undefined
    }
    for (const k of Object.keys(v)) {
      if (!allowed.includes(k)) err(`${path}.${k}`, `unknown key (allowed: ${allowed.join(", ")})`)
    }
    return v
  }
  const str = (v: unknown, path: string): string | undefined => {
    if (typeof v !== "string" || !v.trim()) {
      err(path, "expected a non-empty string")
      return undefined
    }
    return v
  }
  const int = (v: unknown, path: string, min: number): number | undefined => {
    if (typeof v !== "number" || !Number.isInteger(v) || v < min) {
      err(path, `expected an integer >= ${min}`)
      return undefined
    }
    return v
  }
  const color = (v: unknown, path: string): string | undefined => {
    const hex = typeof v === "string" ? ctx.color(v.trim()) : null
    if (!hex) err(path, "expected a valid CSS colour (e.g. #1e3a5f, rebeccapurple, rgb(0 0 0))")
    return hex ?? undefined
  }
  const sizeValue = (v: unknown, path: string) => {
    const ok = (typeof v === "number" && v > 0) || (typeof v === "string" && SIZE.test(v.trim()))
    if (!ok) err(path, "expected a font size (e.g. 12 or 12px)")
    return ok
  }
  let fontSizeSeen = false
  /** Validates a style mapping; returns its colours (as #rrggbb) by key. */
  const style = (
    v: unknown,
    path: string,
    keys: StyleKeys,
    otherKeys: readonly string[] = [] // allowed, but read by the caller
  ): Record<string, string> => {
    const out: Record<string, string> = {}
    const m = mapping(v, path, [...Object.keys(keys), ...otherKeys])
    if (!m) return out
    for (const [k, val] of Object.entries(m)) {
      if (!(k in keys)) continue
      if (keys[k] === "size") fontSizeSeen = sizeValue(val, `${path}.${k}`) || fontSizeSeen
      else {
        const c = color(val, `${path}.${k}`)
        if (c) out[k] = c
      }
    }
    return out
  }
  const filter = (v: unknown, path: string): AttributeFilter | undefined => {
    const m = mapping(v, path, ["attribute", "regex"])
    if (!m) return undefined
    const attribute = str(m.attribute, `${path}.attribute`)
    const regex = str(m.regex, `${path}.regex`)
    if (regex !== undefined && compileRegex(regex) === null) {
      err(`${path}.regex`, `invalid regular expression: ${regex}`)
    }
    return attribute && regex ? { attribute: attribute.trim(), regex } : undefined
  }
  const filters = (v: unknown, path: string): AttributeFilter[] => {
    if (!Array.isArray(v)) {
      err(path, "expected a list of filters")
      return []
    }
    return v.map((f, i) => filter(f, `${path}[${i}]`)).filter((f): f is AttributeFilter => !!f)
  }

  const disposition = (v: unknown, path: string): SubgroupDisposition => {
    const result: SubgroupDisposition = { direction: "row" }
    const d = mapping(v, path, ["direction", "split-after-count"])
    if (d?.direction !== undefined) {
      const dir = typeof d.direction === "string" ? d.direction.toLowerCase() : ""
      if (dir === "vertical") result.direction = "column"
      else if (dir !== "horizontal") err(`${path}.direction`, "expected Horizontal or Vertical")
    }
    const split = d?.["split-after-count"]
    if (split !== undefined && split !== null) {
      result.splitAfter = int(split, `${path}.split-after-count`, 1)
    }
    return result
  }

  const options = emptyOptions()
  options.config = text
  const root = mapping(doc, "document", [
    "diagram",
    "groups",
    "layout",
    "subgroup-layouts",
    "subgroup-dispositions",
  ])
  if (!root) return result()

  // ── diagram ─────────────────────────────────────────────────────────────────
  if (root.diagram !== undefined && root.diagram !== null) {
    const d = mapping(root.diagram, "diagram", [
      "entrypoint",
      "inspection-depth",
      "filters",
      "auto-group-resources",
      "theme",
      "styles",
    ])
    if (d) {
      if (d.entrypoint !== undefined) {
        const id = str(d.entrypoint, "diagram.entrypoint")
        if (id !== undefined) {
          const found = ctx.resources.find((r) => r.id === id || r.arn === id)
          if (found) options.entrypointArn = found.arn
          else err("diagram.entrypoint", `no resource with id "${id}" in the snapshot`)
        }
      }
      if (d["inspection-depth"] !== undefined) {
        options.inspectionDepth = int(d["inspection-depth"], "diagram.inspection-depth", 0)
      }
      if (d.filters !== undefined) options.includeFilters = filters(d.filters, "diagram.filters")
      if (d["auto-group-resources"] !== undefined) {
        if (typeof d["auto-group-resources"] === "boolean") {
          options.groupRemainingByService = d["auto-group-resources"]
        } else err("diagram.auto-group-resources", "expected true or false")
      }
      if (d.theme !== undefined) {
        const theme = str(d.theme, "diagram.theme")
        if (theme !== undefined) {
          if (ctx.themes.includes(theme)) options.theme = theme
          else {
            // not an error: the default theme of the application settings is used instead
            warnings.push({
              path: "diagram.theme",
              message: `unknown theme "${theme}" (available: ${ctx.themes.join(", ")}): the default theme is used`,
            })
          }
        }
      }
      if (d.styles !== undefined) parseStyles(d.styles)
    }
  }

  /** One number sets both directions. */
  function spacing(v: unknown, path: string): BlockSpacing {
    // below this, links have no room to pass between blocks
    const gap = (value: unknown, at: string) => int(value, at, MIN_BLOCK_SPACING)
    if (!isObj(v)) {
      const both = gap(v, path)
      return { horizontal: both, vertical: both }
    }
    mapping(v, path, ["horizontal", "vertical"])
    return {
      horizontal: v.horizontal === undefined ? undefined : gap(v.horizontal, `${path}.horizontal`),
      vertical: v.vertical === undefined ? undefined : gap(v.vertical, `${path}.vertical`),
    }
  }

  function parseStyles(v: unknown) {
    const s = mapping(v, "diagram.styles", ["canevas", "canvas", "resources", "links", "groups"])
    if (!s) return
    const tokens = options.style
    const set = (token: string, c: string | undefined) => {
      if (c) tokens[token] = c
    }
    for (const key of ["canevas", "canvas"]) {
      if (s[key] === undefined) continue
      const c = mapping(s[key], `diagram.styles.${key}`, ["background-color"])
      if (c?.["background-color"] !== undefined) {
        set("--dg-canvas", color(c["background-color"], `diagram.styles.${key}.background-color`))
      }
    }
    if (s.resources !== undefined) {
      const r = mapping(s.resources, "diagram.styles.resources", ["default", "custom"])
      if (r?.default !== undefined) {
        const path = "diagram.styles.resources.default"
        const c = style(r.default, path, RESOURCE_STYLE_KEYS, ["spacing"])
        if (isObj(r.default) && r.default.spacing !== undefined) {
          options.blockSpacing = spacing(r.default.spacing, `${path}.spacing`)
        }
        set("--dg-block-bg", c["background-color"])
        set("--dg-block-border", c["border-color"])
        set("--dg-block-text", c["text-color"])
      }
      if (r?.custom !== undefined) {
        if (!Array.isArray(r.custom)) err("diagram.styles.resources.custom", "expected a list")
        else {
          r.custom.forEach((item, i) => {
            const path = `diagram.styles.resources.custom[${i}]`
            const m = mapping(item, path, ["name", "filter", "style"])
            if (!m) return
            const name = m.name === undefined ? undefined : str(m.name, `${path}.name`)
            const f = m.filter === undefined ? undefined : filter(m.filter, `${path}.filter`)
            if (m.filter === undefined) err(`${path}.filter`, "mandatory")
            const c =
              m.style === undefined ? {} : style(m.style, `${path}.style`, RESOURCE_STYLE_KEYS)
            if (m.style === undefined) err(`${path}.style`, "mandatory")
            if (f) {
              const rule: ResourceColorRule = { ...f }
              if (name) rule.name = name
              if (c["background-color"]) rule.background = c["background-color"]
              if (c["border-color"]) rule.border = c["border-color"]
              if (c["text-color"]) rule.text = c["text-color"]
              options.resourceColors.push(rule)
            }
          })
        }
      }
    }
    if (s.links !== undefined) {
      const l = mapping(s.links, "diagram.styles.links", ["default"])
      if (l?.default !== undefined) {
        const c = style(l.default, "diagram.styles.links.default", LINK_STYLE_KEYS)
        set("--dg-link", c["line-color"])
        set("--dg-link-label", c["label-text-color"])
        set("--dg-label-halo", c["label-text-outline-color"])
      }
    }
    if (s.groups !== undefined) {
      const g = mapping(s.groups, "diagram.styles.groups", ["default"])
      if (g?.default !== undefined) {
        const c = style(g.default, "diagram.styles.groups.default", GROUP_STYLE_KEYS)
        // a group is filled with its border colour: both keys set the same token
        set("--dg-container-border", c["background-color"] ?? c["border-color"])
        if (c["title-color"]) {
          set("--dg-text-on-dark", c["title-color"])
          set("--dg-text-on-light", c["title-color"])
        }
      }
    }
  }

  // ── groups ──────────────────────────────────────────────────────────────────
  const services = new Set(
    ctx.resources
      .filter((r) => r.type !== "account" && r.type !== "aws:region") // containers are never grouped
      .map((r) => serviceOf(r))
  )
  const groupKeys = new Set<string>()
  if (root.groups !== undefined && root.groups !== null) {
    if (!isObj(root.groups)) err("groups", "expected a mapping of <GROUP_KEY> to group definition")
    else {
      for (const [key, def] of Object.entries(root.groups)) {
        const path = `groups.${key}`
        if (options.groupRemainingByService && services.has(key.toLowerCase())) {
          err(path, `"${key}" is already the key of an auto-generated group (service ${key})`)
        }
        if (groupKeys.has(key.toLowerCase())) err(path, "duplicate group key (case-insensitive)")
        groupKeys.add(key.toLowerCase())
        const g = mapping(def, path, ["name", "filters", "style", "layout-disposition"])
        if (!g) continue
        const name = g.name === undefined ? key : str(g.name, `${path}.name`)
        let groupFilters: AttributeFilter[] = []
        if (g.filters === undefined) err(`${path}.filters`, "mandatory")
        else {
          groupFilters = filters(g.filters, `${path}.filters`)
          if (Array.isArray(g.filters) && !g.filters.length)
            err(`${path}.filters`, "at least one filter is required")
        }
        if (g.style !== undefined) {
          const st = mapping(g.style, `${path}.style`, ["group", "resources"])
          if (st?.group !== undefined) style(st.group, `${path}.style.group`, GROUP_STYLE_KEYS)
          if (st?.resources !== undefined)
            style(st.resources, `${path}.style.resources`, RESOURCE_STYLE_KEYS)
          warnings.push({
            path: `${path}.style`,
            message: "valid, but per-group styles are not rendered yet",
          })
        }
        const { direction, splitAfter } =
          g["layout-disposition"] === undefined
            ? { direction: "row" as const, splitAfter: undefined }
            : disposition(g["layout-disposition"], `${path}.layout-disposition`)
        if (name !== undefined) {
          options.groups.push({
            key,
            name,
            direction,
            splitAfter,
            matcher: { kind: "arnPrefix", value: "" },
            filters: groupFilters,
          })
        }
      }
    }
  }

  // ── layout ──────────────────────────────────────────────────────────────────
  /** A table of rows and columns; `cell` checks the string cells. */
  const table = (
    v: unknown,
    path: string,
    cell: (value: string, path: string) => void
  ): TableLayout | undefined => {
    const t = mapping(v, path, ["rows"])
    if (!t) return undefined
    if (!Array.isArray(t.rows)) {
      err(`${path}.rows`, "expected a list of rows")
      return undefined
    }
    const rows: TableLayout["rows"] = []
    t.rows.forEach((row, i) => {
      const rp = `${path}.rows[${i}]`
      const r = mapping(row, rp, ["columns"])
      if (!r) return
      if (!Array.isArray(r.columns)) return err(`${rp}.columns`, "expected a list of columns")
      const cols: (string | TableLayout)[] = []
      r.columns.forEach((c, j) => {
        const cp = `${rp}.columns[${j}]`
        if (typeof c === "string") {
          cell(c, cp)
          cols.push(c)
        } else {
          const inner = table(c, cp, cell)
          if (inner) cols.push(inner)
        }
      })
      rows.push({ columns: cols })
    })
    return { rows }
  }

  const autoKeys = new Set(options.groupRemainingByService ? services : [])
  if (root.layout !== undefined && root.layout !== null) {
    const known = new Set([...groupKeys, ...autoKeys])
    if (!options.groupRemainingByService) known.add("ungrouped")
    const used = new Set<string>()
    options.layout = table(root.layout, "layout", (c, cp) => {
      const k = c.trim().toLowerCase()
      if (!known.has(k)) {
        err(cp, `unknown group key "${c}" (known: ${[...known].sort().join(", ") || "none"})`)
      } else if (used.has(k)) err(cp, `group "${c}" is placed more than once`)
      used.add(k)
    })
  }

  const subgroupLayouts = root["subgroup-layouts"]
  if (subgroupLayouts !== undefined && subgroupLayouts !== null) {
    if (!isObj(subgroupLayouts)) {
      err("subgroup-layouts", "expected a mapping of <GROUP_KEY> to table layout")
    } else {
      const layouts: Record<string, TableLayout> = {}
      for (const [key, def] of Object.entries(subgroupLayouts)) {
        const path = `subgroup-layouts.${key}`
        if (!autoKeys.has(key.toLowerCase().replace(/\/\*$/, ""))) {
          err(path, `"${key}" is not the key of an auto-generated group`)
        }
        const used = new Set<string>()
        const layout = table(def, path, (c, cp) => {
          const title = c.trim().toLowerCase()
          if (used.has(title)) err(cp, `subgroup "${c}" is placed more than once`)
          used.add(title)
        })
        if (layout) layouts[key.toLowerCase()] = layout
      }
      options.subgroupLayouts = layouts
    }
  }

  const dispositions = root["subgroup-dispositions"]
  if (dispositions !== undefined && dispositions !== null) {
    if (!isObj(dispositions)) {
      err("subgroup-dispositions", "expected a mapping of <GROUP_KEY> to subgroup titles")
    } else {
      const byGroup: Record<string, Record<string, SubgroupDisposition>> = {}
      for (const [key, def] of Object.entries(dispositions)) {
        const path = `subgroup-dispositions.${key}`
        if (!autoKeys.has(key.toLowerCase().replace(/\/\*$/, ""))) {
          err(path, `"${key}" is not the key of an auto-generated group`)
        }
        if (!isObj(def)) {
          err(path, "expected a mapping of <SUBGROUP_TITLE> to disposition")
          continue
        }
        const bySubgroup: Record<string, SubgroupDisposition> = {}
        for (const [title, d] of Object.entries(def)) {
          const name = title.trim().toLowerCase()
          if (name in bySubgroup) err(`${path}.${title}`, "duplicate title (case-insensitive)")
          bySubgroup[name] = disposition(d, `${path}.${title}`)
        }
        byGroup[key.toLowerCase()] = bySubgroup
      }
      options.subgroupDispositions = byGroup
    }
  }

  if (fontSizeSeen) {
    warnings.push({ path: "diagram.styles", message: "font sizes are valid, but not rendered yet" })
  }
  return result(options)
}
