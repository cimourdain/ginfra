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
