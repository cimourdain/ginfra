import type { AwsResource } from "../resource.types.js"

export type SecretsManagerSecretAttributes = {
  description?: string
  lastChangedDate?: string
  lastAccessedDate?: string
  rotationEnabled?: boolean
}

export type SecretsManagerSecret<
  A extends SecretsManagerSecretAttributes = SecretsManagerSecretAttributes,
> = AwsResource<A>
