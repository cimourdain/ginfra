import type { DiagramSpec, GlobalDefaults, RenderAsBlock, RenderAsLink } from "../spec.types"
import type { LayoutResult, LayoutContainer, LayoutNode, LayoutEdge, Point } from "./layout"
import type { ResourceColorRule } from "./options"
import { resourceColors } from "./resource-colors"
import { blockAttribute, resolveTitle, wrapText } from "./text"

/** Size of the service icon before a group name. */
const GROUP_ICON_SIZE = 18

export function renderSvg(
  layout: LayoutResult,
  spec: DiagramSpec,
  opts: {
    linksOnClick?: boolean
    selectedArn?: string
    blockBorder?: string
    resourceColors?: ResourceColorRule[]
  } = {}
): string {
  const d = spec.defaults
  const parts: string[] = []
  const index = new Map<string, number>()
  for (const con of layout.containers) for (const n of con.children) index.set(n.id, index.size)

  // Render containers
  for (const con of layout.containers) {
    parts.push(renderContainer(con, d))
    for (const node of con.children) {
      parts.push(renderBlock(node, d, index.get(node.id), opts.blockBorder, opts.resourceColors))
    }
  }

  // Render edges on top
  for (const edge of layout.edges) {
    parts.push(renderEdge(edge, layout, d, opts.selectedArn))
  }

  // Links are hidden except those of the clicked block
  const clickCss = opts.linksOnClick ? ".edge:not(.sel){opacity:0}g[data-type]{cursor:pointer}" : ""

  return `<svg xmlns="http://www.w3.org/2000/svg"
    xmlns:xlink="http://www.w3.org/1999/xlink"
    width="${layout.totalWidth}" height="${layout.totalHeight}"
    viewBox="0 0 ${layout.totalWidth} ${layout.totalHeight}"
    style="font-family: system-ui, sans-serif;">
  <style>.edge{pointer-events:none}${clickCss}</style>
  <defs>
    <marker id="arrow-end" markerWidth="10" markerHeight="7"
      refX="9" refY="3.5" orient="auto">
      <polygon points="0 0, 10 3.5, 0 7" fill="${d.link.color}" />
    </marker>
    <marker id="arrow-open" markerWidth="10" markerHeight="7"
      refX="9" refY="3.5" orient="auto">
      <polyline points="0 0, 10 3.5, 0 7" fill="none"
        stroke="${d.link.color}" stroke-width="1.5" />
    </marker>
  </defs>
  ${parts.join("\n  ")}
</svg>`
}

function renderContainer(con: LayoutContainer, d: GlobalDefaults): string {
  // Groups are always filled with their border colour.
  // Account / region groups: distinct colours so nesting reads at a glance
  let cd =
    con.kind === "account"
      ? {
          ...d.container,
          borderColor: "var(--dg-account-border)",
          borderWidth: 2,
        }
      : con.kind === "region"
        ? {
            ...d.container,
            borderColor: "var(--dg-region-border)",
            borderStyle: "dashed" as const,
          }
        : d.container
  // Stand-in accounts and regions have their own colour, and a dotted border
  if (con.external && con.kind !== "group") {
    cd = { ...cd, borderColor: "var(--dg-external-border)", borderStyle: "dotted" as const }
  }
  // Title colour: always the most readable one on the group colour (theme independent)
  const textColor = readableOn(cd.borderColor)
  // The icon sits in the top left corner, before a left aligned name
  const iconEl = con.icon
    ? `<image href="${con.icon}" x="${con.x + 8}" y="${con.y + 3}"
    width="${GROUP_ICON_SIZE}" height="${GROUP_ICON_SIZE}" />`
    : ""
  const textStart = con.icon ? 8 + GROUP_ICON_SIZE + 6 : 10
  const labelX = cd.labelPosition === "top-center" ? con.x + con.width / 2 : con.x + textStart
  const labelAnchor = cd.labelPosition === "top-center" ? "middle" : "start"
  // A nested group is its colour lightened or darkened towards the canvas
  const fill = con.nested
    ? { color: "var(--dg-canvas)", opacity: 0.45 }
    : { color: cd.borderColor, opacity: 1 }
  return `<g id="${esc(con.id)}">
  <rect x="${con.x}" y="${con.y}" width="${con.width}" height="${con.height}"
    rx="${cd.borderRadius}" ry="${cd.borderRadius}"
    fill="${fill.color}" fill-opacity="${fill.opacity}"
    stroke="${cd.borderColor}" stroke-width="${cd.borderWidth}"
    stroke-dasharray="${cd.borderStyle === "dashed" ? "6 3" : cd.borderStyle === "dotted" ? "2 3" : "none"}" />
  ${iconEl}
  <text x="${labelX}" y="${con.y + 16}" text-anchor="${labelAnchor}"
    font-size="${cd.font.size}" font-weight="${cd.font.weight}"
    fill="${textColor}">${esc(con.label)}</text>
</g>`
}

function renderBlock(
  node: LayoutNode,
  d: GlobalDefaults,
  idx = -1,
  borderOverride?: string,
  customColors: ResourceColorRule[] = []
): string {
  const render = node.block.render as RenderAsBlock
  // A border colour picked by the user wins over the per-service brand colours
  // Custom colours (rules on resource attributes) win over everything else
  const custom = resourceColors(node.block.resource, customColors)
  const base = { ...d.block, ...(render.style ?? {}) }
  const s = {
    ...base,
    ...(borderOverride ? { borderColor: borderOverride } : {}),
    ...(custom.background ? { background: custom.background } : {}),
    ...(custom.border ? { borderColor: custom.border } : {}),
    font: { ...base.font, ...(custom.text ? { color: custom.text } : {}) },
  }
  const attrs = render.attributes ?? d.block.attributes
  const resource = node.block.resource

  const { x, y, width, height } = node
  const pad = s.padding
  const fontSize = s.font?.size ?? d.block.font.size ?? 12
  const textX = x + pad
  const textY = y + pad + fontSize // baseline of first line
  const maxTextWidth = width - pad * 2

  const title = resolveTitle(resource, render)
  const titleLines = wrapText(title, maxTextWidth, fontSize)
  const lineH = Math.ceil(fontSize * 1.3)

  const tspans = titleLines
    .map((line, i) => `<tspan x="${textX}" dy="${i === 0 ? 0 : lineH}">${esc(line)}</tspan>`)
    .join("")

  const labelLine = `<text x="${textX}" y="${textY}"
    font-size="${s.font.size}" fill="${s.font.color}" font-weight="${s.font.weight}"
    text-anchor="start"><title>${esc(resource.arn)}</title>${tspans}</text>`

  const attrLines = attrs
    .map((path) => blockAttribute(resource, path))
    .filter((attribute) => attribute !== undefined)
    .map(({ label, value }, i) => {
      return `<text x="${x + pad}" y="${y + height - pad - (attrs.length - 1 - i) * 14}"
        font-size="9" fill="${s.font.color}" opacity="0.75" text-anchor="start">
        ${esc(truncate(`${label}: ${value}`, width - pad * 2, 9))}
      </text>`
    })
    .join("\n  ")

  return `<g id="${esc(resource.arn)}" class="blk-${idx}" data-type="${esc(resource.type)}">
  <rect x="${x}" y="${y}" width="${width}" height="${height}"
    rx="${s.borderRadius}" ry="${s.borderRadius}"
    fill="${s.background}"
    stroke="${s.borderColor}" stroke-width="${s.borderWidth}"
    stroke-dasharray="${s.borderStyle === "dashed" ? "6 3" : s.borderStyle === "dotted" ? "2 3" : "none"}" />
  ${labelLine}
  ${attrLines}
</g>`
}

function renderEdge(
  edge: LayoutEdge,
  layout: LayoutResult,
  d: GlobalDefaults,
  selectedArn?: string
): string {
  const linkRender = edge.link.render as RenderAsLink
  const s = { ...d.link, ...(linkRender.style ?? {}) }
  const dashArray = s.style === "dashed" ? "6 3" : s.style === "dotted" ? "2 3" : "none"
  const markerEnd =
    s.arrowHead === "triangle"
      ? "url(#arrow-end)"
      : s.arrowHead === "open"
        ? "url(#arrow-open)"
        : ""
  const dir = linkRender.direction ?? "forward"
  const markerStart = dir === "backward" || dir === "both" ? "url(#arrow-end)" : ""

  let pathD: string
  if (edge.sections?.length) {
    pathD = buildPath(edge.sections[0])
  } else {
    // Fallback: straight line between block centres
    const src = findCenter(edge.sourceArn, layout)
    const tgt = findCenter(edge.targetArn, layout)
    if (!src || !tgt) return ""
    pathD = `M ${src.x} ${src.y} L ${tgt.x} ${tgt.y}`
  }

  // Mirrored labels: link kind at the start, its reverse wording at the end
  const pts = edge.sections?.length
    ? [
        edge.sections[0].startPoint,
        ...(edge.sections[0].bendPoints ?? []),
        edge.sections[0].endPoint,
      ]
    : []
  const labelEl =
    pts.length >= 2
      ? [
          edge.label && endLabel(edge.label, pts[0], pts[1], s.labelFont),
          edge.endLabel &&
            endLabel(edge.endLabel, pts[pts.length - 1], pts[pts.length - 2], s.labelFont),
        ]
          .filter(Boolean)
          .join("\n  ")
      : ""

  return `<g class="edge${selectedArn && (edge.sourceArn === selectedArn || edge.targetArn === selectedArn) ? " sel" : ""}">
  <path d="${pathD}" fill="none"
    stroke="${s.color}" stroke-width="${s.width}"
    stroke-dasharray="${dashArray}"
    marker-end="${markerEnd}" marker-start="${markerStart}" />
  ${labelEl}
</g>`
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const colorCache = new Map<string, [number, number, number] | null>()

/** Forget the resolved colours (to call when theme variables change). */
export const clearColorCache = () => colorCache.clear()

/** Resolve any CSS colour (including var() / color-mix()) to sRGB 0-255 through the browser. */
export function resolveColor(css: string): [number, number, number] | null {
  if (colorCache.has(css)) return colorCache.get(css)!
  let rgb: [number, number, number] | null = null
  if (typeof document !== "undefined") {
    const el = document.createElement("span")
    el.style.display = "none"
    el.style.color = css
    document.body.appendChild(el)
    const computed = getComputedStyle(el).color
    el.remove()
    const nums = computed.match(/-?[\d.]+/g)?.map(Number)
    if (nums && nums.length >= 3) {
      // "rgb(r, g, b)" is 0-255, "color(srgb r g b)" is 0-1
      const scale = computed.startsWith("color(") ? 255 : 1
      rgb = [nums[0] * scale, nums[1] * scale, nums[2] * scale]
    }
  }
  colorCache.set(css, rgb)
  return rgb
}

const luminance = ([r, g, b]: [number, number, number]) => {
  const c = [r, g, b].map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}

const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)

/** Text colour token (light or dark) with the best contrast on the given background colour. */
function readableOn(background: string): string {
  const light = "var(--dg-text-on-dark)"
  const dark = "var(--dg-text-on-light)"
  const bg = resolveColor(background)
  const l = resolveColor(light)
  const d = resolveColor(dark)
  if (!bg || !l || !d) return light
  const lb = luminance(bg)
  return contrast(luminance(l), lb) >= contrast(luminance(d), lb) ? light : dark
}

/** Text placed along the link, just outside the block it leaves / reaches (`from` = block side). */
function endLabel(
  text: string,
  from: Point,
  toward: Point,
  font: { size?: number; color?: string }
): string {
  const size = font.size ?? 10
  const vertical = from.x === toward.x
  let x: number
  let y: number
  let anchor: string
  if (vertical) {
    const down = toward.y > from.y
    x = from.x + 4
    y = from.y + (down ? size + 4 : -6)
    anchor = "start"
  } else {
    const right = toward.x > from.x
    x = from.x + (right ? 6 : -6)
    y = from.y - 4
    anchor = right ? "start" : "end"
  }
  return `<text x="${x}" y="${y}" font-size="${size}" fill="${font.color ?? "var(--dg-link-label)"}"
    text-anchor="${anchor}" stroke="var(--dg-label-halo)" stroke-width="3" paint-order="stroke">${esc(text)}</text>`
}

function buildPath(section: { startPoint: Point; endPoint: Point; bendPoints?: Point[] }): string {
  const pts = [section.startPoint, ...(section.bendPoints ?? []), section.endPoint]
  return pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ")
}

function findCenter(arn: string, layout: LayoutResult): Point | null {
  for (const con of layout.containers) {
    for (const node of con.children) {
      if (node.id === arn) {
        return { x: node.x + node.width / 2, y: node.y + node.height / 2 }
      }
    }
  }
  return null
}

function truncate(text: string, maxPx: number, fontSize: number): string {
  const approxCharWidth = fontSize * 0.55
  const maxChars = Math.floor(maxPx / approxCharWidth)
  return text.length > maxChars ? text.slice(0, maxChars - 1) + "…" : text
}

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}
