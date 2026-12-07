import type { TagFilter } from "../../filter.types.js"
import type { InspectionRequestCloudProviderConfig } from "../inspection-request.types.js"
import type { AwsResourceType } from "./resource.types.js"

export type AWSInspectionRequestConfig = InspectionRequestCloudProviderConfig<AwsResourceType> & {
  awsClient?: {
    region?: string
    profile?: string
  }
  filters?: InspectionRequestCloudProviderConfig["filters"] & {
    tags?: TagFilter[]
  }
}
