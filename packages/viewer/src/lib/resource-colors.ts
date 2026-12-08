import { compileRegex, resourceValue } from "@ginfra/core"
import type { AwsResource } from "../types"
import type { ResourceColorRule } from "./options"

export interface ResourceColors {
  background?: string
  border?: string
  text?: string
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
