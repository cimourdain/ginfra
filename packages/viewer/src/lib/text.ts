import type { AwsResource } from "../types"
import type { RenderAsBlock } from "../spec.types"

/** Approximate character width as a fraction of font size (monospace-ish estimate). */
const CHAR_WIDTH_RATIO = 0.55

/**
 * Resolve the block title for a resource.
 * Checks direct resource fields (name, id, arn, type, region) first,
 * then resource.attributes, falling back to name || id.
 */
export function resolveTitle(resource: AwsResource, render: RenderAsBlock): string {
  const key = render.titleFromAttribute ?? "name"
  const direct = resource[key as keyof AwsResource]
  if (typeof direct === "string" && direct) return direct
  const attr = resource.attributes[key]
  if (typeof attr === "string" && attr) return attr
  if (attr !== undefined && attr !== null) return String(attr)
  return resource.name || resource.id
}

/**
 * Value of an attribute shown in a block: a key of `resource.attributes`, or a dot path into them
 * (`AliasTarget.DNSName`), shown under its last key.
 *
 * @returns The label and value, or `undefined` when the resource has no such attribute.
 */
export function blockAttribute(
  resource: AwsResource,
  path: string
): { label: string; value: string } | undefined {
  const keys = path in resource.attributes ? [path] : path.split(".")
  const value = keys.reduce<unknown>(
    // a key read on anything but an object gives `undefined`
    (o, k) => (o as Record<string, unknown> | null | undefined)?.[k],
    resource.attributes
  )
  if (value === undefined || value === null) return undefined
  return { label: keys[keys.length - 1] ?? path, value: String(value) }
}

/**
 * Wrap `text` into lines that fit within `maxPx` pixels at the given font size.
 * Splits on whitespace; long words are hard-broken at the character level.
 */
export function wrapText(text: string, maxPx: number, fontSize: number): string[] {
  const charsPerLine = Math.max(1, Math.floor(maxPx / (fontSize * CHAR_WIDTH_RATIO)))
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ""

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (candidate.length <= charsPerLine) {
      current = candidate
    } else {
      if (current) lines.push(current)
      // Hard-break words that are wider than one line
      let remaining = word
      while (remaining.length > charsPerLine) {
        lines.push(remaining.slice(0, charsPerLine))
        remaining = remaining.slice(charsPerLine)
      }
      current = remaining
    }
  }
  if (current) lines.push(current)
  return lines.length ? lines : [""]
}

/** Height in pixels occupied by N wrapped lines at a given font size and line-height ratio. */
export function wrappedTextHeight(lineCount: number, fontSize: number, lineHeight = 1.3): number {
  return Math.ceil(lineCount * fontSize * lineHeight)
}
