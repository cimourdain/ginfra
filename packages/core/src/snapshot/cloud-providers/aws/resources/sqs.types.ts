import type { AwsResource } from "../resource.types.js"

export type SQSQueueAttributes = Record<string, string>

export type SQSQueue<A extends SQSQueueAttributes = SQSQueueAttributes> = AwsResource<A>
