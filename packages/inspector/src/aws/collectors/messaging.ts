import {
  GetSubscriptionAttributesCommand,
  GetTopicAttributesCommand,
  ListSubscriptionsByTopicCommand,
  ListTagsForResourceCommand,
  ListTopicsCommand,
  SNSClient,
} from "@aws-sdk/client-sns"
import {
  GetQueueAttributesCommand,
  ListQueueTagsCommand,
  ListQueuesCommand,
  SQSClient,
} from "@aws-sdk/client-sqs"
import { client } from "../clients.js"
import type { Candidate, Context } from "../types.js"
import { candidate, mapLimit, paginate, tagsOf } from "../util.js"

/** SQS queues: `GetQueueAttributes` (all attributes, including `RedrivePolicy`) and the queue tags. */
export async function collectSqs(ctx: Context): Promise<Candidate[]> {
  const sqs = client(SQSClient, ctx.region)
  const urls = await paginate(async (NextToken) => {
    const r = await sqs.send(new ListQueuesCommand({ NextToken }))
    return { items: r.QueueUrls, next: r.NextToken }
  })
  return mapLimit(urls, 8, async (url) => {
    const [{ Attributes = {} }, { Tags = {} }] = await Promise.all([
      sqs.send(new GetQueueAttributesCommand({ QueueUrl: url, AttributeNames: ["All"] })),
      sqs.send(new ListQueueTagsCommand({ QueueUrl: url })),
    ])
    return candidate(ctx, {
      arn: Attributes.QueueArn!,
      type: "AWS::SQS::Queue",
      name: url.split("/").at(-1)!,
      attributes: { ...Attributes },
      tags: Tags,
    })
  })
}

/**
 * SNS topics. The list and the tags are read for every topic; `GetTopicAttributes` and the
 * subscriptions (`ListSubscriptionsByTopic`, then `GetSubscriptionAttributes`) for the kept ones.
 */
export async function collectSns(ctx: Context): Promise<Candidate[]> {
  const sns = client(SNSClient, ctx.region)
  const topics = await paginate(async (NextToken) => {
    const r = await sns.send(new ListTopicsCommand({ NextToken }))
    return { items: r.Topics, next: r.NextToken }
  })
  return mapLimit(topics, 8, async (t) => {
    const arn = t.TopicArn!
    const { Tags } = await sns.send(new ListTagsForResourceCommand({ ResourceArn: arn }))
    const c = candidate(ctx, {
      arn,
      type: "AWS::SNS::Topic",
      name: arn.split(":").at(-1)!,
      attributes: {},
      tags: tagsOf(Tags),
    })
    c.expand = async () => {
      const { Attributes = {} } = await sns.send(new GetTopicAttributesCommand({ TopicArn: arn }))
      Object.assign(c.resource.attributes, Attributes)
      const subscriptions = await paginate(async (NextToken) => {
        const r = await sns.send(new ListSubscriptionsByTopicCommand({ TopicArn: arn, NextToken }))
        return { items: r.Subscriptions, next: r.NextToken }
      })
      const out: Candidate[] = []
      for (const s of subscriptions) {
        // a subscription still waiting for its confirmation has no ARN of its own
        if (!s.SubscriptionArn || s.SubscriptionArn === "PendingConfirmation") continue
        const { Attributes: details = {} } = await sns.send(
          new GetSubscriptionAttributesCommand({ SubscriptionArn: s.SubscriptionArn })
        )
        const {
          // the policies are as long as they are unread
          DeliveryPolicy: _d,
          EffectiveDeliveryPolicy: _e,
          FilterPolicy: _f,
          ...kept
        } = details
        void _d
        void _e
        void _f
        out.push(
          candidate(ctx, {
            arn: s.SubscriptionArn,
            type: "AWS::SNS::Subscription",
            name: `${c.resource.name} → ${(s.Endpoint ?? "").split(":").at(-1)}`,
            attributes: {
              SubscriptionArn: s.SubscriptionArn,
              Owner: s.Owner,
              Protocol: s.Protocol,
              Endpoint: s.Endpoint,
              TopicArn: s.TopicArn,
              ...kept,
            },
            inheritFrom: arn,
          })
        )
      }
      return out
    }
    return c
  })
}
