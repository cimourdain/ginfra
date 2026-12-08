import { getAwsGraph, matchesSelectorList } from "@ginfra/core"
import type { AwsResource, InfraSnapshot } from "../types"
import type { SpecFilters } from "../spec.types"

export function flattenAwsResources(snapshot: InfraSnapshot): AwsResource[] {
  return getAwsGraph(snapshot).resources
}

export function applySpecFilters(
  resources: AwsResource[],
  specFilters?: SpecFilters
): AwsResource[] {
  if (!specFilters) return resources
  let result = resources

  if (specFilters.include?.length) {
    // account / region resources are containers: they stay so the kept resources remain nested
    result = result.filter(
      (r) =>
        r.type === "account" ||
        r.type === "aws:region" ||
        specFilters.include!.every((list) => matchesSelectorList(r, list))
    )
  }
  if (specFilters.exclude?.length) {
    result = result.filter(
      (r) => !specFilters.exclude!.some((list) => matchesSelectorList(r, list))
    )
  }
  return result
}
