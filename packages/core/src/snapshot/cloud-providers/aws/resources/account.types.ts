import type { AwsResource } from "../resource.types.js"

export type AwsAccountAttributes = {
  accountId: string
}

export type AwsAccount = AwsResource<AwsAccountAttributes>
