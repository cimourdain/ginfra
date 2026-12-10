import {
  GetResourcesCommand,
  ResourceGroupsTaggingAPIClient,
} from "@aws-sdk/client-resource-groups-tagging-api"
import { client } from "./clients.js"
import { matchesFilters } from "./select.js"
import type { TagFilters, UnsupportedResource } from "./types.js"
import { paginate, tagsOf } from "./util.js"

/** Region where the Resource Groups Tagging API lists the resources of the global services. */
const GLOBAL_TAGGING_REGION = "us-east-1"

/** The {@link kindOf} of the resources a collector fetches. A new collector adds its own. */
const COLLECTED_KINDS = new Set([
  "apigateway:apikeys",
  "apigateway:domainnames",
  "apigateway:domainnames/basepathmappings",
  "apigateway:restapis",
  "apigateway:restapis/authorizers",
  "apigateway:restapis/deployments",
  "apigateway:restapis/resources",
  "apigateway:restapis/resources/methods",
  "apigateway:restapis/stages",
  "apigateway:usageplans",
  "cloudfront:distribution",
  "ec2:network-interface",
  "ec2:security-group",
  "ec2:subnet",
  "ec2:vpc",
  "ec2:vpc-endpoint",
  "elasticloadbalancing:loadbalancer",
  "elasticloadbalancing:targetgroup",
  "iam:policy",
  "iam:role",
  "lambda:function",
  "rds:cluster",
  "rds:db",
  "rds:subgrp",
  "route53:hostedzone",
  "s3:bucket",
  "secretsmanager:secret",
  "sns:subscription",
  "sns:topic",
  "sqs:queue",
])

/**
 * The kind of resource an ARN names, as `<service>:<resource type>` (`dynamodb:table`,
 * `ecs:cluster`...), or the service alone when its ARNs hold no resource type.
 */
export function kindOf(arn: string): string {
  const [, , service, region, account, ...rest] = arn.split(":")
  const resource = rest.join(":")
  const parts = resource.split(/[/:]/).filter(Boolean)
  switch (service) {
    case "apigateway":
      // a path alternating collections and ids: /restapis/<id>/stages/<name>
      return `${service}:${parts.filter((_, i) => i % 2 === 0).join("/")}`
    case "s3":
      return !region && !account && parts.length === 1 ? "s3:bucket" : `s3:${parts[0]}`
    case "sqs":
      return "sqs:queue"
    case "sns":
      return rest.length > 1 ? "sns:subscription" : "sns:topic"
    case "elasticloadbalancing":
      // classic load balancers have no type in their ARN, and no collector
      if (parts[0] === "loadbalancer" && parts.length === 2)
        return `${service}:classic-loadbalancer`
  }
  return parts.length > 1 ? `${service}:${parts[0]}` : service
}

/** One resource as the Resource Groups Tagging API returns it. */
type TagMapping = { ResourceARN?: string; Tags?: { Key?: string; Value?: string }[] }

/** Every resource of a region that has, or had, tags, among those having all the `tags` filters. */
export async function taggedResources(region: string, filters: TagFilters): Promise<TagMapping[]> {
  const tagging = client(ResourceGroupsTaggingAPIClient, region)
  const TagFilters = Object.entries(filters.tags ?? {}).map(([Key, value]) => ({
    Key,
    ...(value === null ? {} : { Values: [value] }),
  }))
  return paginate(async (PaginationToken) => {
    const page = await tagging.send(
      new GetResourcesCommand({ TagFilters, PaginationToken, ResourcesPerPage: 100 })
    )
    return { items: page.ResourceTagMappingList, next: page.PaginationToken }
  })
}

/**
 * Lists the resources which pass the tag filters but have no collector, from the Resource Groups
 * Tagging API: those of the scanned regions and those of the global services.
 *
 * @param regions - The scanned regions.
 * @param filters - Tag filters of the inspection.
 * @param warn - Receives the regions which could not be read.
 * @param list - Reads the tagged resources of a region.
 * @returns The references, sorted by ARN.
 */
export async function listUnsupported(
  regions: readonly string[],
  filters: TagFilters,
  warn: (message: string) => void = () => {},
  list: typeof taggedResources = taggedResources
): Promise<UnsupportedResource[]> {
  const found = new Map<string, UnsupportedResource>()
  for (const region of new Set([...regions, GLOBAL_TAGGING_REGION])) {
    try {
      for (const { ResourceARN: arn, Tags } of await list(region, filters)) {
        if (!arn) continue
        // a region which is not scanned is only read for its global resources
        if (!regions.includes(region) && arn.split(":")[3]) continue
        const tags = tagsOf(Tags)
        const type = kindOf(arn)
        if (COLLECTED_KINDS.has(type) || !matchesFilters(tags, filters)) continue
        found.set(arn, {
          id: arn,
          arn,
          type,
          ...(Object.keys(tags).length ? { metadata: { tags } } : {}),
        })
      }
    } catch (error) {
      warn(
        `unsupported resources (${region}): ${(error as Error).name}: ${(error as Error).message}`
      )
    }
  }
  return [...found.values()].sort((a, b) => a.arn.localeCompare(b.arn))
}
