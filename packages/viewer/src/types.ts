export { AwsResourceType } from "@ginfra/core"
export type {
  InfraSnapshot,
  AwsResource,
  AwsTags,
  TagFilter,
  AWSInfraSnapshotResult,
} from "@ginfra/core"

// The relationships between resources are not part of the snapshot: the viewer generates them.

/** A resource and its parent resource, both by ARN. */
export interface AWSGroupRelationship {
  child: string
  parent: string
}

/** Directed connection between two resources, by ARN (drawn as a diagram line). */
export interface AWSLink {
  from: string
  to: string
  kind: string
  /** Wording of the link seen from its target; defaults to a mirror of `kind` when known. */
  reverseLabel?: string
}
