import type { AwsResource, AWSLink, AWSHierarchyRelationship, InfraSnapshot } from "../types"
import { CloudProviders } from "@ginfra/core"
import type { SpecFilters } from "../spec.types"
import { matchesSelectorList } from "./selector"

export interface AwsGraphData {
  rootIds: string[]
  resources: AwsResource[]
  links: AWSLink[]
  hierarchy: AWSHierarchyRelationship[]
}

/** Merge every AWS inspection result of the snapshot into one flat graph. */
export function getAwsGraph(snapshot: InfraSnapshot): AwsGraphData {
  const aws = snapshot[CloudProviders.AWS]
  if (!aws) throw new Error("Snapshot has no AWS data (only the flat snapshot format is supported)")
  const entries = Object.values(aws)
  return {
    rootIds: entries.map((e) => e.result.rootId),
    resources: entries.flatMap((e) => Object.values(e.result.resources)),
    links: entries.flatMap((e) => e.result.links),
    hierarchy: entries.flatMap((e) => e.result.hierarchy),
  }
}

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
