import type { CloudProviderResourceType } from "./cloud-provider.types.js"

export type InspectionRequestCloudProviderConfigResourceTypeFilters = {
  include?: boolean
}

export type InspectionRequestCloudProviderConfig<RT extends string = CloudProviderResourceType> = {
  filters?: {
    resourceTypes?: Record<RT, InspectionRequestCloudProviderConfigResourceTypeFilters>
  }
}
