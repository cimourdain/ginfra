import type { AwsResource } from "../resource.types.js"

/** Fields of a `LoadBalancer` of `DescribeLoadBalancers` (ELBv2). */
export type ELBLoadBalancerAttributes = {
  LoadBalancerArn?: string
  DNSName?: string
  CanonicalHostedZoneId?: string
  CreatedTime?: string
  LoadBalancerName?: string
  Scheme?: "internet-facing" | "internal"
  VpcId?: string
  State?: { Code?: string; Reason?: string }
  Type?: "application" | "network" | "gateway"
  AvailabilityZones?: { ZoneName?: string; SubnetId?: string }[]
  SecurityGroups?: string[]
  IpAddressType?: string
}

export type ELBLoadBalancer<A extends ELBLoadBalancerAttributes = ELBLoadBalancerAttributes> =
  AwsResource<A>

/**
 * Fields of a `TargetGroup` of `DescribeTargetGroups`, completed with the `TargetHealthDescriptions`
 * of `DescribeTargetHealth` (which names the targets).
 */
export type ELBTargetGroupAttributes = {
  TargetGroupArn?: string
  TargetGroupName?: string
  Protocol?: string
  Port?: number
  VpcId?: string
  HealthCheckProtocol?: string
  HealthCheckPort?: string
  HealthCheckEnabled?: boolean
  HealthCheckPath?: string
  HealthCheckIntervalSeconds?: number
  HealthCheckTimeoutSeconds?: number
  HealthyThresholdCount?: number
  UnhealthyThresholdCount?: number
  Matcher?: { HttpCode?: string; GrpcCode?: string }
  LoadBalancerArns?: string[]
  TargetType?: "instance" | "ip" | "lambda" | "alb"
  TargetHealthDescriptions?: {
    Target?: { Id?: string; Port?: number; AvailabilityZone?: string }
    HealthCheckPort?: string
    TargetHealth?: { State?: string; Reason?: string; Description?: string }
  }[]
}

export type ELBTargetGroup<A extends ELBTargetGroupAttributes = ELBTargetGroupAttributes> =
  AwsResource<A>
