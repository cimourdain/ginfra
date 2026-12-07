import type { LegendItem } from "./legend"
import { clearColorCache, resolveColor } from "./renderer"

const MAX_SIDE = 8192 // keep the bitmap within what browsers can draw

// Legend footer, sized as the one of the page (DiagramLegend.vue)
const LEGEND_PADDING_X = 16
const LEGEND_PADDING_Y = 8
const SWATCH = 24
const SWATCH_GAP = 8 // between a swatch and its label
const ITEM_GAP = 24
const ROW_GAP = 8
const LEGEND_FONT = "system-ui, sans-serif"
const LABEL_SIZE = 12

/** A CSS colour usable outside the page. */
function rgbOf(css: string): string {
  const rgb = resolveColor(css)
  return rgb ? `rgb(${rgb.map(Math.round).join(",")})` : css
}

function svgElement(name: string, attributes: Record<string, string | number>): SVGElement {
  const el = document.createElementNS("http://www.w3.org/2000/svg", name)
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, String(value))
  return el
}

/** Draw the legend below the diagram, wrapping its items, and enlarge the image to hold it. */
function appendLegend(svg: SVGSVGElement, items: readonly LegendItem[]): void {
  const measure = document.createElement("canvas").getContext("2d")!
  measure.font = `${LABEL_SIZE}px ${LEGEND_FONT}`
  const widths = items.map(
    (item) => SWATCH + SWATCH_GAP + Math.ceil(measure.measureText(item.label).width)
  )
  const diagramWidth = Number(svg.getAttribute("width"))
  const top = Number(svg.getAttribute("height"))
  // a narrow diagram is widened to the longest item
  const width = Math.max(diagramWidth, ...widths.map((w) => w + LEGEND_PADDING_X * 2))

  const group = svgElement("g", { "font-family": LEGEND_FONT })
  let x = LEGEND_PADDING_X
  let y = top + LEGEND_PADDING_Y
  items.forEach((item, i) => {
    if (x > LEGEND_PADDING_X && x + widths[i] > width - LEGEND_PADDING_X) {
      x = LEGEND_PADDING_X
      y += SWATCH + ROW_GAP
    }
    const swatch = svgElement("rect", {
      x: x + 1,
      y: y + 1,
      width: SWATCH - 2,
      height: SWATCH - 2,
      rx: 3,
      fill: rgbOf(item.background),
      stroke: rgbOf(item.border),
      "stroke-width": 2,
    })
    const middle = { y: y + SWATCH / 2, "dominant-baseline": "central" }
    const sample = svgElement("text", {
      ...middle,
      x: x + SWATCH / 2,
      "text-anchor": "middle",
      "font-size": 11,
      fill: rgbOf(item.text),
    })
    sample.textContent = "Aa"
    const label = svgElement("text", {
      ...middle,
      x: x + SWATCH + SWATCH_GAP,
      "font-size": LABEL_SIZE,
      fill: rgbOf("var(--c-text)"),
    })
    label.textContent = item.label
    group.append(swatch, sample, label)
    x += widths[i] + ITEM_GAP
  })

  const height = y + SWATCH + LEGEND_PADDING_Y
  const footer = { x: 0, y: top, width, height: height - top }
  group.prepend(
    svgElement("rect", { ...footer, fill: rgbOf("var(--c-bg-surface)") }),
    svgElement("rect", { ...footer, height: 1, fill: rgbOf("var(--c-border)") })
  )
  svg.appendChild(group)
  svg.setAttribute("width", String(width))
  svg.setAttribute("height", String(height))
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`)
}

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })

/**
 * Make a copy of the rendered diagram that does not depend on the page: theme variables are
 * replaced by their actual colours, icons are embedded and the canvas colour is added as background.
 */
async function standaloneSvg(svg: SVGSVGElement): Promise<SVGSVGElement> {
  clearColorCache()
  const clone = svg.cloneNode(true) as SVGSVGElement
  for (const el of Array.from(clone.querySelectorAll("*"))) {
    for (const attr of ["fill", "stroke"]) {
      const value = el.getAttribute(attr)
      if (!value?.includes("var(")) continue
      const rgb = resolveColor(value)
      if (rgb) el.setAttribute(attr, `rgb(${rgb.map(Math.round).join(",")})`)
    }
  }

  await Promise.all(
    Array.from(clone.querySelectorAll("image")).map(async (img) => {
      const href = img.getAttribute("href")
      if (!href || href.startsWith("data:")) return
      try {
        const res = await fetch(href)
        img.setAttribute("href", await toDataUrl(await res.blob()))
      } catch {
        img.remove() // an icon that cannot be loaded must not break the export
      }
    })
  )

  const bg = resolveColor("var(--dg-canvas)")
  const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect")
  rect.setAttribute("width", "100%")
  rect.setAttribute("height", "100%")
  rect.setAttribute("fill", bg ? `rgb(${bg.map(Math.round).join(",")})` : "#2e3440")
  clone.insertBefore(rect, clone.firstChild)
  return clone
}

/** Download the rendered diagram (an inline <svg>) as a PNG file, with its legend below. */
export async function downloadSvgAsPng(
  svg: SVGSVGElement,
  filename: string,
  legend: readonly LegendItem[] = []
): Promise<void> {
  const clone = await standaloneSvg(svg)
  if (legend.length) appendLegend(clone, legend)
  const width = Number(clone.getAttribute("width"))
  const height = Number(clone.getAttribute("height"))
  const scale = Math.min(2, MAX_SIDE / Math.max(width, height))
  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" })
  )
  try {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error("Could not render the diagram as an image"))
      img.src = url
    })
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height)
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"))
    if (!png) throw new Error("Could not encode the image")
    const a = document.createElement("a")
    a.href = URL.createObjectURL(png)
    a.download = filename
    a.click()
    URL.revokeObjectURL(a.href)
  } finally {
    URL.revokeObjectURL(url)
  }
}
