import type { AwsResource } from "../types"
import { serviceOf } from "./service"
import { compileRegex, resourceValue } from "./resource-colors"
import type { Selector, SelectorList } from "../spec.types"

export function matchesSelector(resource: AwsResource, selector: Selector): boolean {
  if ("service" in selector) return serviceOf(resource) === selector.service
  if ("resourceType" in selector) return resource.type === selector.resourceType
  if ("arn" in selector) return resource.arn === selector.arn
  if ("arnPrefix" in selector) return resource.arn.startsWith(selector.arnPrefix)
  if ("tag" in selector) {
    const tagValue = resource.metadata?.tags?.[selector.tag.key]
    if (tagValue === undefined) return false
    return selector.tag.value === undefined || tagValue === selector.tag.value
  }
  if ("attribute" in selector) {
    const re = compileRegex(selector.regex)
    const value = resourceValue(resource, selector.attribute)
    return !!re && value !== undefined && re.test(value)
  }
  return false
}

export function matchesSelectorList(resource: AwsResource, list: SelectorList): boolean {
  if (Array.isArray(list)) return list.every((s) => matchesSelector(resource, s))
  return matchesSelector(resource, list)
}
