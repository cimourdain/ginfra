import type { AwsResource } from "../snapshot/cloud-providers/aws/index.js"
import { CloudProviders } from "../snapshot/cloud-providers/index.js"
import type { InfraSnapshot } from "../snapshot/index.js"
import { Logger } from "../utils/logger.js"

const fileLogger = new Logger("processing/graph")

// The relationships between resources are not part of the snapshot: the viewer generates them.

/** A resource and its parent resource, both by ARN. */
export interface AWSGroupRelationship {
  child: string
  parent: string
}

/** What a link was read from: an attribute of a resource. */
export interface LinkSource {
  /** ARN of the resource whose attribute names the other end. */
  holder: string
  /** Attribute path read on it, as written in the rule. */
  attribute: string
  /** Value found there, referring to the other end. */
  value: string
  /** ARNs of the resources followed from the start of the link to `holder` (included), if any. */
  through: string[]
}

/** Directed connection between two resources, by ARN (drawn as a diagram line). */
export interface AWSLink {
  from: string
  to: string
  kind: string
  /** Wording of the link seen from its target; defaults to a mirror of `kind` when known. */
  reverseLabel?: string
  /** Every place the link was read from; none for a link generated from the groups. */
  sources?: LinkSource[]
}

/**
 * Link of a permission naming several resources at once (a wildcard), between one resource and the
 * group(s) holding the resources the permission can be about.
 */
export interface PatternLink {
  /** ARN of the end which is a resource. */
  resource: string
  /** The link goes from the matched resources to `resource`, otherwise the other way. */
  incoming: boolean
  /** Wording of the link on the side of `resource`. */
  label: string
  /** ARNs of the matched resources. */
  targets: string[]
  /** What is written on their side: the patterns without their ARN prefix, or the actions. */
  wording: string[]
  /** From `Resource: "*"`: every resource of the services of the actions. */
  broad: boolean
  sources: LinkSource[]
}

/** Permission for which no resource of the snapshot is found: no link is drawn. */
export interface UnresolvedLink {
  /** ARN of the resource having it. */
  resource: string
  /** It names what links to `resource`, otherwise what `resource` links to. */
  incoming: boolean
  label: string
  /** The ARN pattern, or the actions of a `Resource: "*"`. */
  value: string
  reason: string
  sources: LinkSource[]
}

export interface AwsGraphData {
  rootIds: string[]
  resources: AwsResource[]
  links: AWSLink[]
  groups: AWSGroupRelationship[]
  patternLinks?: PatternLink[]
  unresolved?: UnresolvedLink[]
}

/** Merge every AWS inspection result of the snapshot into one flat graph. */
export function getAwsGraph(snapshot: InfraSnapshot): AwsGraphData {
  const aws = snapshot[CloudProviders.AWS]
  if (!aws) {
    const message = "Snapshot has no AWS data (only the flat snapshot format is supported)"
    fileLogger.error(message, { keys: Object.keys(snapshot) })
    throw new Error(message)
  }
  const entries = Object.values(aws)
  return {
    rootIds: entries.map((e) => e.result.rootId),
    resources: entries.flatMap((e) => Object.values(e.result.resources)),
    // a snapshot holds resources only: the relationships are generated from them
    links: [],
    groups: [],
  }
}
