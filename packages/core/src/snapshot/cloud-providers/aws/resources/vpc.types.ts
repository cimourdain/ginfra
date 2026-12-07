import type { AwsResource } from "../resource.types.js"

/** Fields of a `Vpc` of `DescribeVpcs`. */
export type EC2VPCAttributes = {
  VpcId?: string
  OwnerId?: string
  State?: string
  CidrBlock?: string
  DhcpOptionsId?: string
  InstanceTenancy?: string
  IsDefault?: boolean
}

export type EC2VPC<A extends EC2VPCAttributes = EC2VPCAttributes> = AwsResource<A>

/** Fields of a `Subnet` of `DescribeSubnets`. */
export type EC2SubnetAttributes = {
  SubnetId?: string
  SubnetArn?: string
  VpcId?: string
  OwnerId?: string
  State?: string
  CidrBlock?: string
  AvailabilityZone?: string
  AvailabilityZoneId?: string
  AvailableIpAddressCount?: number
  DefaultForAz?: boolean
  MapPublicIpOnLaunch?: boolean
}

export type EC2Subnet<A extends EC2SubnetAttributes = EC2SubnetAttributes> = AwsResource<A>

/** Fields of a `VpcEndpoint` of `DescribeVpcEndpoints`. */
export type EC2VPCEndpointAttributes = {
  VpcEndpointId?: string
  VpcEndpointType?: "Interface" | "Gateway" | "GatewayLoadBalancer" | "Resource" | "ServiceNetwork"
  VpcId?: string
  ServiceName?: string
  State?: string
  SubnetIds?: string[]
  NetworkInterfaceIds?: string[]
  PrivateDnsEnabled?: boolean
  RequesterManaged?: boolean
  OwnerId?: string
  CreationTimestamp?: string
  IpAddressType?: string
}

export type EC2VPCEndpoint<A extends EC2VPCEndpointAttributes = EC2VPCEndpointAttributes> =
  AwsResource<A>

/** Fields of a `NetworkInterface` of `DescribeNetworkInterfaces`. */
export type EC2NetworkInterfaceAttributes = {
  NetworkInterfaceId?: string
  SubnetId?: string
  VpcId?: string
  OwnerId?: string
  AvailabilityZone?: string
  Description?: string
  InterfaceType?: string
  Status?: string
  PrivateIpAddress?: string
  PrivateIpAddresses?: { Primary?: boolean; PrivateIpAddress?: string }[]
  Groups?: { GroupId?: string; GroupName?: string }[]
  RequesterManaged?: boolean
}

export type EC2NetworkInterface<
  A extends EC2NetworkInterfaceAttributes = EC2NetworkInterfaceAttributes,
> = AwsResource<A>
