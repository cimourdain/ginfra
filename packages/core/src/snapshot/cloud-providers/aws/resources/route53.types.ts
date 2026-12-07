import type { AwsResource } from "../resource.types.js"

export type Route53HostedZoneAttributes = {
  name?: string
  privateZone?: boolean
  recordSetCount?: number
}

export type Route53HostedZone<A extends Route53HostedZoneAttributes = Route53HostedZoneAttributes> =
  AwsResource<A>

/** Alias target of a record set, as returned by `ListResourceRecordSets`. */
export type Route53AliasTarget = {
  HostedZoneId?: string
  DNSName?: string
  EvaluateTargetHealth?: boolean
}

export type Route53RecordSetAttributes = {
  name?: string
  type?: string
  ttl?: number
  records?: (string | undefined)[]
  AliasTarget?: Route53AliasTarget
}

export type Route53RecordSet<A extends Route53RecordSetAttributes = Route53RecordSetAttributes> =
  AwsResource<A>
