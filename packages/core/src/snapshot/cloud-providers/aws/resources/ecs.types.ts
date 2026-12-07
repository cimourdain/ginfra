import type { AwsResource } from "../resource.types.js"

export type ECSClusterAttributes = {
  status?: string
  activeServicesCount?: number
}

export type ECSCluster<A extends ECSClusterAttributes = ECSClusterAttributes> = AwsResource<A>
