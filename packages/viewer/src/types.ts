export { AwsResourceType } from "@ginfra/core"
export type {
  InfraSnapshot,
  AwsResource,
  AwsTags,
  TagFilter,
  AWSInfraSnapshotResult,
} from "@ginfra/core"
// the relationships between resources are generated from them, they are not part of the snapshot
export type {
  AWSGroupRelationship,
  AWSLink,
  LinkSource,
  PatternLink,
  UnresolvedLink,
} from "@ginfra/core"
