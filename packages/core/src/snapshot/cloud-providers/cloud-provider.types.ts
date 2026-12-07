export enum CloudProviders {
  AWS = "Amazon Web Services",
}

/**
 * Resource type identifiers shared across all cloud providers.
 * Provider-specific enums should extend this by including all values
 * (e.g. `AwsResourceType` includes `Account` from this type).
 */
export enum CloudProviderResourceType {
  Account = "account",
}

export type CloudProviderMetadata<M extends object = object> = {
  metadata?: M
}

export type EnumType<T extends { [k in keyof string]: string } = { [k in keyof string]: string }> =
  T[keyof T]

export type CloudProviderResource<
  T extends EnumType = EnumType,
  M extends object = object,
> = CloudProviderMetadata<M> & {
  type: (typeof CloudProviderResourceType)[keyof typeof CloudProviderResourceType] | T
  id: string
}

/**
 * Structural containment edge between two resources.
 * Use these to build the resource hierarchy (DAG — a resource may have multiple parents and children).
 * `child` and `parent` are keys in `InfraSnapshotResult.resources`.
 */
export type CloudProviderHierarchyRelationship<M extends object = object> =
  CloudProviderMetadata<M> & {
    child: string
    parent: string
  }

/**
 * Directed functional connection between two resources.
 * Use these to draw lines on the diagram (e.g. permissions, triggers, routing).
 * `from` and `to` are keys in `InfraSnapshotResult.resources`.
 */
export type CloudProviderLink<
  K extends string = string,
  M extends object = object,
> = CloudProviderMetadata<M> & {
  from: string
  to: string
  kind: K
  /** Wording of the link seen from its target; defaults to a mirror of `kind` when known. */
  reverseLabel?: string
}
