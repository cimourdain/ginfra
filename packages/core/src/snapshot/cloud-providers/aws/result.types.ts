import type {
  InfraSnapshotCloudProviderResult,
  InfraSnapshotResult,
} from "../snapshot-result.types.js"
import type { AWSInspectionRequestConfig } from "./inspection-request.types.js"
import type { AWSHierarchyRelationship, AWSLink, AwsResource } from "./resource.types.js"

export type AWSInfraSnapshotResult = InfraSnapshotCloudProviderResult<
  AWSInspectionRequestConfig,
  InfraSnapshotResult<AwsResource, AWSHierarchyRelationship, AWSLink>
>
