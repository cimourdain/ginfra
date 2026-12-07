import {
  DescribeDBClustersCommand,
  DescribeDBInstancesCommand,
  DescribeDBSubnetGroupsCommand,
  RDSClient,
} from "@aws-sdk/client-rds"
import { client } from "../clients.js"
import type { Candidate, Context } from "../types.js"
import { candidate, tagsOf, without } from "../util.js"

/**
 * Aurora / RDS clusters, their instances and the DB subnet groups. A subnet group has no tags in
 * its description: it is `pullable`, kept with the cluster that uses it.
 */
export async function collectRds(ctx: Context): Promise<Candidate[]> {
  const rds = client(RDSClient, ctx.region)
  const ec2 = (kind: string, id: string) =>
    `arn:aws:ec2:${ctx.region}:${ctx.accountId}:${kind}/${id}`
  const out: Candidate[] = []

  const groups = (await rds.send(new DescribeDBSubnetGroupsCommand({}))).DBSubnetGroups ?? []
  const groupArn = new Map<string, string>()
  for (const g of groups) {
    const arn = g.DBSubnetGroupArn!
    groupArn.set(g.DBSubnetGroupName!, arn)
    out.push(
      candidate(ctx, {
        arn,
        type: "AWS::RDS::DBSubnetGroup",
        name: g.DBSubnetGroupName!,
        attributes: without(g),
        refs: [
          ...(g.VpcId ? [ec2("vpc", g.VpcId)] : []),
          ...(g.Subnets ?? []).map((s) => ec2("subnet", s.SubnetIdentifier!)),
        ],
        pullable: true,
      })
    )
  }

  const clusters = (await rds.send(new DescribeDBClustersCommand({}))).DBClusters ?? []
  for (const c of clusters) {
    out.push(
      candidate(ctx, {
        arn: c.DBClusterArn!,
        type: "AWS::RDS::DBCluster",
        name: c.DBClusterIdentifier!,
        attributes: without(c, "TagList"),
        tags: tagsOf(c.TagList),
        refs: [
          ...(c.DBSubnetGroup && groupArn.has(c.DBSubnetGroup)
            ? [groupArn.get(c.DBSubnetGroup)!]
            : []),
          ...(c.VpcSecurityGroups ?? []).map((g) => ec2("security-group", g.VpcSecurityGroupId!)),
        ],
      })
    )
  }

  const instances = (await rds.send(new DescribeDBInstancesCommand({}))).DBInstances ?? []
  for (const i of instances) {
    out.push(
      candidate(ctx, {
        arn: i.DBInstanceArn!,
        type: "AWS::RDS::DBInstance",
        name: i.DBInstanceIdentifier!,
        attributes: without(i, "TagList"),
        tags: tagsOf(i.TagList),
        inheritFrom: i.DBClusterIdentifier
          ? `arn:aws:rds:${ctx.region}:${ctx.accountId}:cluster:${i.DBClusterIdentifier}`
          : undefined,
      })
    )
  }
  return out
}
