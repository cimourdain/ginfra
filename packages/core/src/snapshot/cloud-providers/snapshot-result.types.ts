import type {
  CloudProviderHierarchyRelationship,
  CloudProviderLink,
  CloudProviderResource,
} from "./cloud-provider.types.js"

export type InfraSnapshotItemDefaultAttributes = { generatedAt: Date }

export type InfraSnapshotResult<
  RESOURCE extends CloudProviderResource,
  HIERARCHY extends CloudProviderHierarchyRelationship,
  LINK extends CloudProviderLink,
> = InfraSnapshotItemDefaultAttributes & {
  /** Key of the root resource in `resources` (e.g. the cloud account). */
  rootId: string
  resources: Record<string, RESOURCE>
  /** Containment edges — use to build the resource hierarchy tree. */
  hierarchy: HIERARCHY[]
  /** Functional connections — use to draw diagram lines between resources. */
  links: LINK[]
}

export type InfraSnapshotCloudProviderResult<
  C extends Record<string, unknown>,
  R extends InfraSnapshotResult<
    CloudProviderResource,
    CloudProviderHierarchyRelationship,
    CloudProviderLink
  >,
> = {
  config: C
  result: R
}
