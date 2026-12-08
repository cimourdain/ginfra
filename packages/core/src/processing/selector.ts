import type { AwsResource, AwsService } from "../snapshot/cloud-providers/aws/index.js"
import { compileRegex, resourceValue } from "./resource-value.js"
import { serviceOf } from "./service.js"

export type Selector =
  | { service: AwsService }
  | { resourceType: string }
  | { tag: { key: string; value?: string } }
  | { arn: string } // exact match
  | { arnPrefix: string } // e.g. "arn:aws:lambda"
  /** Regex tested against a resource attribute: `name`, `arn`, `metadata.tags.team`, `attributes.x`… */
  | { attribute: string; regex: string }

export type SelectorList = Selector | Selector[] // array = AND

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
