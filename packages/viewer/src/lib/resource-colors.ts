import type { AwsResource } from "../types"
import type { ResourceColorRule } from "./options"

export interface ResourceColors {
  background?: string
  border?: string
  text?: string
}

const regexCache = new Map<string, RegExp | null>()

/** Compile a user regex; null when it is invalid (the rule is then ignored). */
export function compileRegex(source: string): RegExp | null {
  if (!regexCache.has(source)) {
    try {
      regexCache.set(source, new RegExp(source))
    } catch {
      regexCache.set(source, null)
    }
  }
  return regexCache.get(source)!
}

const valueAt = (obj: unknown, path: string): unknown =>
  path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], obj)

/** `metadata.tag.x` and `attribute.x` are accepted for `metadata.tags.x` and `attributes.x`. */
const normalizePath = (path: string) =>
  path
    .trim()
    .replace(/^metadata\.tag\./, "metadata.tags.")
    .replace(/^attribute\./, "attributes.")

/** Value of a resource attribute: a path on the resource (`name`, `arn`, `metadata.tags.team`, `attributes.x`), then on its `attributes`. */
export function resourceValue(resource: AwsResource, path: string): string | undefined {
  const p = normalizePath(path)
  const v = valueAt(resource, p) ?? valueAt(resource.attributes, p)
  if (v === undefined || v === null || typeof v === "object") return undefined
  return String(v)
}

/** Custom colours of a resource: every matching rule applies, later rules winning per colour. */
export function resourceColors(resource: AwsResource, rules: ResourceColorRule[]): ResourceColors {
  const colors: ResourceColors = {}
  for (const rule of rules) {
    if (!rule.attribute.trim() || !rule.regex) continue
    const re = compileRegex(rule.regex)
    const value = resourceValue(resource, rule.attribute)
    if (!re || value === undefined || !re.test(value)) continue
    if (rule.background) colors.background = rule.background
    if (rule.border) colors.border = rule.border
    if (rule.text) colors.text = rule.text
  }
  return colors
}
