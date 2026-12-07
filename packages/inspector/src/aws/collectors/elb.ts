import {
  DescribeLoadBalancersCommand,
  DescribeTagsCommand,
  DescribeTargetGroupsCommand,
  DescribeTargetHealthCommand,
  ElasticLoadBalancingV2Client,
} from "@aws-sdk/client-elastic-load-balancing-v2"
import { client } from "../clients.js"
import type { Candidate, Context, Tags } from "../types.js"
import { candidate, plain, tagsOf, without } from "../util.js"

/** `DescribeTags` takes 20 ARNs at most. */
async function tagsByArn(
  elb: ElasticLoadBalancingV2Client,
  arns: string[]
): Promise<Map<string, Tags>> {
  const out = new Map<string, Tags>()
  for (let i = 0; i < arns.length; i += 20) {
    const { TagDescriptions = [] } = await elb.send(
      new DescribeTagsCommand({ ResourceArns: arns.slice(i, i + 20) })
    )
    for (const d of TagDescriptions) out.set(d.ResourceArn!, tagsOf(d.Tags))
  }
  return out
}

/** Application / network load balancers and their target groups (with the health of the targets). */
export async function collectElb(ctx: Context): Promise<Candidate[]> {
  const elb = client(ElasticLoadBalancingV2Client, ctx.region)
  const vpc = (id: string) => `arn:aws:ec2:${ctx.region}:${ctx.accountId}:vpc/${id}`
  const subnet = (id: string) => `arn:aws:ec2:${ctx.region}:${ctx.accountId}:subnet/${id}`
  const sg = (id: string) => `arn:aws:ec2:${ctx.region}:${ctx.accountId}:security-group/${id}`
  const out: Candidate[] = []

  const lbs = (await elb.send(new DescribeLoadBalancersCommand({}))).LoadBalancers ?? []
  const lbTags = await tagsByArn(
    elb,
    lbs.map((l) => l.LoadBalancerArn!)
  )
  for (const l of lbs) {
    out.push(
      candidate(ctx, {
        arn: l.LoadBalancerArn!,
        type: "AWS::ElasticLoadBalancingV2::LoadBalancer",
        name: l.LoadBalancerName!,
        attributes: without(l, "CustomerOwnedIpv4Pool", "EnablePrefixForIpv6SourceNat"),
        tags: lbTags.get(l.LoadBalancerArn!),
        refs: [
          ...(l.VpcId ? [vpc(l.VpcId)] : []),
          ...(l.AvailabilityZones ?? []).flatMap((z) => (z.SubnetId ? [subnet(z.SubnetId)] : [])),
          ...(l.SecurityGroups ?? []).map(sg),
        ],
        pullable: true,
      })
    )
  }

  const groups = (await elb.send(new DescribeTargetGroupsCommand({}))).TargetGroups ?? []
  const tgTags = await tagsByArn(
    elb,
    groups.map((g) => g.TargetGroupArn!)
  )
  for (const g of groups) {
    const c = candidate(ctx, {
      arn: g.TargetGroupArn!,
      type: "AWS::ElasticLoadBalancingV2::TargetGroup",
      name: g.TargetGroupName!,
      attributes: without(g),
      tags: tgTags.get(g.TargetGroupArn!),
      refs: [...(g.VpcId ? [vpc(g.VpcId)] : []), ...(g.LoadBalancerArns ?? [])],
    })
    c.expand = async () => {
      const { TargetHealthDescriptions = [] } = await elb.send(
        new DescribeTargetHealthCommand({ TargetGroupArn: g.TargetGroupArn })
      )
      c.resource.attributes.TargetHealthDescriptions = plain(TargetHealthDescriptions)
      return []
    }
    out.push(c)
  }
  return out
}
