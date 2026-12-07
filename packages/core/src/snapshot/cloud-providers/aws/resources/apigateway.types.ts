import type { AwsResource } from "../resource.types.js"

export type ApiGatewayRestApiAttributes = {
  description?: string
  createdDate?: string
  /** Not returned by `GetRestApis`: implied by the resource type. */
  protocolType?: "REST"
  endpointType?: "EDGE" | "REGIONAL" | "PRIVATE"
  /** `GetRestApi`: `vpcEndpointIds` lists the VPC endpoints a private API is reachable through. */
  endpointConfiguration?: {
    types?: ("EDGE" | "REGIONAL" | "PRIVATE")[]
    ipAddressType?: string
    vpcEndpointIds?: string[]
  }
}

export type ApiGatewayRestApi<A extends ApiGatewayRestApiAttributes = ApiGatewayRestApiAttributes> =
  AwsResource<A>

export type ApiGatewayResourceAttributes = {
  path?: string
  pathPart?: string
  methods?: string[]
}

export type ApiGatewayResource<
  A extends ApiGatewayResourceAttributes = ApiGatewayResourceAttributes,
> = AwsResource<A>

export type ApiGatewayDeploymentAttributes = {
  id?: string
  description?: string
  createdDate?: string
  /** Not returned by `GetDeployment`: the REST API the deployment belongs to. */
  restApiId?: string
  /** `GetDeployment` with `embed=apisummary`: path, then HTTP method. */
  apiSummary?: Record<
    string,
    Record<string, { authorizationType?: string; apiKeyRequired?: boolean }>
  >
}

export type ApiGatewayDeployment<
  A extends ApiGatewayDeploymentAttributes = ApiGatewayDeploymentAttributes,
> = AwsResource<A>

/** Fields of an item of `GetAuthorizers`. */
export type ApiGatewayAuthorizerAttributes = {
  id?: string
  name?: string
  authType?: string
  type?: "TOKEN" | "REQUEST" | "COGNITO_USER_POOLS"
  authorizerUri?: string
  identitySource?: string
  authorizerResultTtlInSeconds?: number
}

export type ApiGatewayAuthorizer<
  A extends ApiGatewayAuthorizerAttributes = ApiGatewayAuthorizerAttributes,
> = AwsResource<A>

/** Fields of `GetApiKey`. The key value is a secret: it is not part of a snapshot. */
export type ApiGatewayApiKeyAttributes = {
  id?: string
  name?: string
  description?: string
  enabled?: boolean
  createdDate?: string
  lastUpdatedDate?: string
  /** Deprecated, usually empty: the keys reach the API through the usage plans. */
  stageKeys?: string[]
}

export type ApiGatewayApiKey<A extends ApiGatewayApiKeyAttributes = ApiGatewayApiKeyAttributes> =
  AwsResource<A>

/** Fields of `GetUsagePlan`, plus `usagePlanKeys`: the `items` of `GetUsagePlanKeys` (without the value). */
export type ApiGatewayUsagePlanAttributes = {
  id?: string
  name?: string
  description?: string
  apiStages?: { apiId: string; stage: string }[]
  throttle?: { rateLimit?: number; burstLimit?: number }
  quota?: { limit?: number; offset?: number; period?: "DAY" | "WEEK" | "MONTH" }
  usagePlanKeys?: { id: string; type?: string; name?: string }[]
}

export type ApiGatewayUsagePlan<
  A extends ApiGatewayUsagePlanAttributes = ApiGatewayUsagePlanAttributes,
> = AwsResource<A>
