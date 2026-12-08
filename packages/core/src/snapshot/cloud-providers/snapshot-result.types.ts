import type { CloudProviderResource } from "./cloud-provider.types.js"

export type InfraSnapshotItemDefaultAttributes = { generatedAt: Date }

export type InfraSnapshotResult<RESOURCE extends CloudProviderResource> =
  InfraSnapshotItemDefaultAttributes & {
    /** Key of the root resource in `resources` (e.g. the cloud account). */
    rootId: string
    resources: Record<string, RESOURCE>
  }

export type InfraSnapshotCloudProviderResult<
  C extends Record<string, unknown>,
  R extends InfraSnapshotResult<CloudProviderResource>,
> = {
  config: C
  result: R
}
