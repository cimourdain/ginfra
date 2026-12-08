import type { CloudProviderResource } from "./cloud-provider.types.js"

export type InfraSnapshotItemDefaultAttributes = { generatedAt: Date }

/** Reference to a resource which the snapshot does not hold, as ginfra does not support its kind. */
export type InfraSnapshotUnsupportedResource = {
  id: string
  arn?: string
  type: string
  metadata?: { tags?: Record<string, string> }
}

export type InfraSnapshotResult<RESOURCE extends CloudProviderResource> =
  InfraSnapshotItemDefaultAttributes & {
    /** Key of the root resource in `resources` (e.g. the cloud account). */
    rootId: string
    resources: Record<string, RESOURCE>
    unsupported?: InfraSnapshotUnsupportedResource[]
  }

export type InfraSnapshotCloudProviderResult<
  C extends Record<string, unknown>,
  R extends InfraSnapshotResult<CloudProviderResource>,
> = {
  config: C
  result: R
}
