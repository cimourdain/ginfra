import type { AwsResource } from "../resource.types.js"

export type S3BucketAttributes = {
  creationDate?: string
}

export type S3Bucket<A extends S3BucketAttributes = S3BucketAttributes> = AwsResource<A>
