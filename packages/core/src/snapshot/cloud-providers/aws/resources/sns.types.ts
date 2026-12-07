import type { AwsResource } from "../resource.types.js"

/** Fields of `GetTopicAttributes`; the policies are JSON strings. */
export type SNSTopicAttributes = Record<string, unknown> & { TopicArn?: string }

export type SNSTopic<A extends SNSTopicAttributes = SNSTopicAttributes> = AwsResource<A>

/** One item of `ListSubscriptions`; `Endpoint` holds the ARN of an SQS queue or Lambda function. */
export type SNSSubscriptionAttributes = {
  SubscriptionArn?: string
  Owner?: string
  Protocol?: string
  Endpoint?: string
  TopicArn?: string
}

export type SNSSubscription<A extends SNSSubscriptionAttributes = SNSSubscriptionAttributes> =
  AwsResource<A>
