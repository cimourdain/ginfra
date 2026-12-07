import {
  DescribeNetworkInterfacesCommand,
  DescribeSecurityGroupsCommand,
  DescribeSubnetsCommand,
  DescribeVpcEndpointsCommand,
  DescribeVpcsCommand,
  EC2Client,
} from "@aws-sdk/client-ec2"
import { client } from "../clients.js"
import type { Candidate, Context } from "../types.js"
import { candidate, nameOf, tagsOf, without } from "../util.js"

export const arnOf = (ctx: Context, kind: string, id: string) =>
  `arn:aws:ec2:${ctx.region}:${ctx.accountId}:${kind}/${id}`

/**
 * VPCs, subnets, security groups, VPC endpoints (and, through the endpoints, their network
 * interfaces). All are `pullable`: they are kept when a kept resource refers to them.
 */
export async function collectEc2(ctx: Context): Promise<Candidate[]> {
  const ec2 = client(EC2Client, ctx.region)
  const out: Candidate[] = []

  const vpcs = (await ec2.send(new DescribeVpcsCommand({}))).Vpcs ?? []
  for (const v of vpcs) {
    const tags = tagsOf(v.Tags)
    out.push(
      candidate(ctx, {
        arn: arnOf(ctx, "vpc", v.VpcId!),
        type: "AWS::EC2::VPC",
        name: nameOf(tags, v.VpcId!),
        attributes: without(v, "Tags"),
        tags,
        pullable: true,
      })
    )
  }

  const subnets = (await ec2.send(new DescribeSubnetsCommand({}))).Subnets ?? []
  for (const s of subnets) {
    const tags = tagsOf(s.Tags)
    out.push(
      candidate(ctx, {
        arn: s.SubnetArn ?? arnOf(ctx, "subnet", s.SubnetId!),
        type: "AWS::EC2::Subnet",
        name: nameOf(tags, s.SubnetId!),
        attributes: without(s, "Tags"),
        tags,
        refs: [arnOf(ctx, "vpc", s.VpcId!)],
        pullable: true,
      })
    )
  }

  const groups = (await ec2.send(new DescribeSecurityGroupsCommand({}))).SecurityGroups ?? []
  for (const g of groups) {
    const tags = tagsOf(g.Tags)
    const arn = arnOf(ctx, "security-group", g.GroupId!)
    out.push(
      candidate(ctx, {
        arn,
        type: "AWS::EC2::SecurityGroup",
        name: g.GroupName ?? g.GroupId!,
        attributes: { ...without(g, "Tags"), SecurityGroupArn: arn },
        tags,
        refs: g.VpcId ? [arnOf(ctx, "vpc", g.VpcId)] : [],
        pullable: true,
      })
    )
  }

  const endpoints = (await ec2.send(new DescribeVpcEndpointsCommand({}))).VpcEndpoints ?? []
  for (const e of endpoints) {
    const tags = tagsOf(e.Tags)
    const arn = arnOf(ctx, "vpc-endpoint", e.VpcEndpointId!)
    out.push(
      candidate(ctx, {
        arn,
        type: "AWS::EC2::VPCEndpoint",
        name: nameOf(tags, e.VpcEndpointId!),
        // the endpoint's policy and DNS entries are long and not read
        attributes: without(e, "Tags", "PolicyDocument", "DnsEntries", "DnsOptions"),
        tags,
        refs: [
          ...(e.VpcId ? [arnOf(ctx, "vpc", e.VpcId)] : []),
          ...(e.SubnetIds ?? []).map((id) => arnOf(ctx, "subnet", id)),
          ...(e.Groups ?? []).map((g) => arnOf(ctx, "security-group", g.GroupId!)),
        ],
        pullable: true,
        expand: async () => {
          const ids = e.NetworkInterfaceIds ?? []
          if (!ids.length) return []
          const { NetworkInterfaces = [] } = await ec2.send(
            new DescribeNetworkInterfacesCommand({ NetworkInterfaceIds: ids })
          )
          return NetworkInterfaces.map((n) => {
            const eniTags = tagsOf(n.TagSet)
            return candidate(ctx, {
              arn: arnOf(ctx, "network-interface", n.NetworkInterfaceId!),
              type: "AWS::EC2::NetworkInterface",
              name: nameOf(eniTags, n.NetworkInterfaceId!),
              attributes: without(n, "TagSet", "Association", "Attachment"),
              tags: eniTags,
              inheritFrom: arn,
              refs: n.SubnetId ? [arnOf(ctx, "subnet", n.SubnetId)] : [],
            })
          })
        },
      })
    )
  }
  return out
}
