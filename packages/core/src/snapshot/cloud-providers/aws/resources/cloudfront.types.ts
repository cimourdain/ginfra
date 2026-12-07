import type { AwsResource } from "../resource.types.js"

/** An origin of `DistributionConfig.Origins.Items`: S3 buckets have `S3OriginConfig`, others `CustomOriginConfig`. */
type CloudFrontOrigin = {
  Id?: string
  DomainName?: string
  OriginPath?: string
  S3OriginConfig?: { OriginAccessIdentity?: string; OriginReadTimeout?: number }
  CustomOriginConfig?: {
    HTTPPort?: number
    HTTPSPort?: number
    OriginProtocolPolicy?: string
    OriginSslProtocols?: { Quantity?: number; Items?: string[] }
    OriginReadTimeout?: number
    OriginKeepaliveTimeout?: number
  }
  ConnectionAttempts?: number
  ConnectionTimeout?: number
  /** Id of an origin access control (not a resource of the snapshot); empty without one. */
  OriginAccessControlId?: string
}

/** The `Distribution` of `GetDistribution`. */
export type CloudFrontDistributionAttributes = {
  Id?: string
  ARN?: string
  Status?: string
  LastModifiedTime?: string
  InProgressInvalidationBatches?: number
  DomainName?: string
  DistributionConfig?: {
    CallerReference?: string
    Aliases?: { Quantity?: number; Items?: string[] }
    DefaultRootObject?: string
    Origins?: { Quantity?: number; Items?: CloudFrontOrigin[] }
    DefaultCacheBehavior?: { TargetOriginId?: string } & Record<string, unknown>
    CacheBehaviors?: {
      Quantity?: number
      Items?: ({ PathPattern?: string } & Record<string, unknown>)[]
    }
    Comment?: string
    PriceClass?: string
    Enabled?: boolean
    ViewerCertificate?: Record<string, unknown>
    HttpVersion?: string
    IsIPV6Enabled?: boolean
  } & Record<string, unknown>
}

export type CloudFrontDistribution<
  A extends CloudFrontDistributionAttributes = CloudFrontDistributionAttributes,
> = AwsResource<A>
