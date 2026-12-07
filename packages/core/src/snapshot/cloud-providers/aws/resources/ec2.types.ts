import type { AwsResource } from "../resource.types.js"

/** An `IpPermission` of `DescribeSecurityGroups`. */
type IpPermission = {
  IpProtocol?: string
  FromPort?: number
  ToPort?: number
  IpRanges?: { CidrIp?: string; Description?: string }[]
  Ipv6Ranges?: { CidrIpv6?: string; Description?: string }[]
  PrefixListIds?: { PrefixListId?: string; Description?: string }[]
  UserIdGroupPairs?: { GroupId?: string; UserId?: string; VpcId?: string }[]
}

/** Fields of a `SecurityGroup` of `DescribeSecurityGroups`. */
export type EC2SecurityGroupAttributes = {
  GroupId?: string
  GroupName?: string
  Description?: string
  VpcId?: string
  OwnerId?: string
  IpPermissions?: IpPermission[]
  IpPermissionsEgress?: IpPermission[]
}

export type EC2SecurityGroup<A extends EC2SecurityGroupAttributes = EC2SecurityGroupAttributes> =
  AwsResource<A>
