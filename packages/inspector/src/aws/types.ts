/** Tags of a resource, as a flat key → value map. */
export type Tags = Record<string, string>

/** A resource of the snapshot, as the viewer reads it. */
export type SnapshotResource = {
  id: string
  arn: string
  type: string
  name: string
  attributes: Record<string, unknown>
  metadata?: { tags?: Tags }
}

/**
 * A resource passing the tag filters which the snapshot does not hold, as no collector fetches its
 * kind. `type` is the `<service>:<resource type>` read from the ARN.
 */
export type UnsupportedResource = {
  id: string
  arn: string
  type: string
  metadata?: { tags?: Tags }
}

/**
 * Tags a resource must have, as the `key → value` map of its `metadata.tags`. A `null` value asks
 * for the key, with any value.
 */
export type TagFilter = Record<string, string | null>

/** The tag filters of an inspection. A resource must pass both fields; an absent one lets all pass. */
export type TagFilters = {
  /** Tags the resource must all have. */
  tags?: TagFilter
  /** Alternatives: the resource must have all the tags of at least one of them. */
  anyOf?: { tags: TagFilter }[]
}

/** What the `scan` command reads for one AWS inspection. */
export type AwsInspectionConfig = {
  awsClient?: {
    /** Region of the account's regional resources, and of the global services' endpoints. */
    region?: string
    /** Named profile of the shared AWS config (`AWS_PROFILE`). */
    profile?: string
    /** Other regions to scan, besides `region` (e.g. `us-east-1` for Lambda@Edge). */
    additionalRegions?: string[]
  }
  filters?: TagFilters
}

/**
 * A resource found by a collector, before the tag filter.
 *
 * Collectors list every resource of a type with its tags, which is cheap (one call, or one per
 * resource for the tags). What costs more (policies, children, details) goes in `expand`, which
 * only runs for the resources that are kept.
 */
export type Candidate = {
  resource: SnapshotResource
  tags: Tags
  /** ARN of a parent: the resource is kept when its parent is, and takes its tags. */
  inheritFrom?: string
  /** ARNs of resources this one needs; those that are `pullable` are kept with it. */
  refs?: string[]
  /** May be kept only because a kept resource refers to it (network resources), tagged or not. */
  pullable?: boolean
  /** Runs once the resource is kept: completes its attributes, and returns its children. */
  expand?: () => Promise<Candidate[]>
}

/** What a collector can use of the run. */
export type Context = {
  accountId: string
  /** Region of the regional resources being collected (`undefined` for global services). */
  region: string
  regions: string[]
  /** Region whose endpoint the global services (IAM, Route 53, CloudFront, S3) are called on. */
  globalRegion: string
  warn: (message: string) => void
  info: (message: string) => void
}

export type RegionalCollector = (ctx: Context) => Promise<Candidate[]>
export type GlobalCollector = (ctx: Context) => Promise<Candidate[]>
