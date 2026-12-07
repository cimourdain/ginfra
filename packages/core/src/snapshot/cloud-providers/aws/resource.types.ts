import type {
  CloudProviderHierarchyRelationship,
  CloudProviderLink,
  CloudProviderResource,
} from "../cloud-provider.types.js"
export { CloudProviderResourceType } from "../cloud-provider.types.js"

export enum AwsService {
  // Note: AwsService is a grouping enum for display/filtering only — it does not map 1:1 to AwsResourceType.
  // Use `AwsResourceType` for the full set of resource types an AWS inspector can handle.
  ApiGateway = "apigateway",
  CloudFront = "cloudfront",
  EC2 = "ec2",
  ECS = "ecs",
  ELB = "elb",
  IAM = "iam",
  Lambda = "lambda",
  RDS = "rds",
  Region = "region",
  Route53 = "route53",
  S3 = "s3",
  SecretsManager = "secretsmanager",
  SNS = "sns",
  SQS = "sqs",
  VPC = "vpc",
}

export enum AwsResourceType {
  // Note: AwsResourceType includes Account (consolidated from CloudProviderResourceType) —
  // use `AwsResourceType` alone to express the full set of resource types an AWS inspector can handle.
  // Account = "AWS::Account",
  AwsRegion = "aws:region",
  ApiGatewayRestApi = "AWS::ApiGateway::RestApi",
  ApiGatewayResource = "AWS::ApiGateway::Resource",
  ApiGatewayDeployment = "AWS::ApiGateway::Deployment",
  ApiGatewayStage = "AWS::ApiGateway::Stage",
  ApiGatewayMethod = "AWS::ApiGateway::Method",
  ApiGatewayDomainName = "AWS::ApiGateway::DomainName",
  ApiGatewayBasePathMapping = "AWS::ApiGateway::BasePathMapping",
  ApiGatewayAuthorizer = "AWS::ApiGateway::Authorizer",
  ApiGatewayApiKey = "AWS::ApiGateway::ApiKey",
  ApiGatewayUsagePlan = "AWS::ApiGateway::UsagePlan",
  CloudFrontDistribution = "AWS::CloudFront::Distribution",
  EC2SecurityGroup = "AWS::EC2::SecurityGroup",
  EC2VPC = "AWS::EC2::VPC",
  EC2Subnet = "AWS::EC2::Subnet",
  EC2VPCEndpoint = "AWS::EC2::VPCEndpoint",
  EC2NetworkInterface = "AWS::EC2::NetworkInterface",
  ELBLoadBalancer = "AWS::ElasticLoadBalancingV2::LoadBalancer",
  ELBTargetGroup = "AWS::ElasticLoadBalancingV2::TargetGroup",
  ECSCluster = "AWS::ECS::Cluster",
  IAMManagedPolicy = "AWS::IAM::ManagedPolicy",
  IAMRole = "AWS::IAM::Role",
  LambdaFunction = "AWS::Lambda::Function",
  RDSDBCluster = "AWS::RDS::DBCluster",
  RDSDBInstance = "AWS::RDS::DBInstance",
  RDSDBSubnetGroup = "AWS::RDS::DBSubnetGroup",
  Route53HostedZone = "AWS::Route53::HostedZone",
  Route53RecordSet = "AWS::Route53::RecordSet",
  S3Bucket = "AWS::S3::Bucket",
  SecretsManagerSecret = "AWS::SecretsManager::Secret",
  SNSTopic = "AWS::SNS::Topic",
  SNSSubscription = "AWS::SNS::Subscription",
  SQSQueue = "AWS::SQS::Queue",
}

export type AwsTags = Record<string, string>
export type AWSMetadata = { tags?: AwsTags }

/** Structural containment edge (e.g. region → account, resource → region). */
export type AWSHierarchyRelationship = CloudProviderHierarchyRelationship<AWSMetadata>

/** Kinds of functional connections between AWS resources. */
export enum AWSLinkKind {
  GRANTS_ACCESS_TO = "grants access to",
  TRIGGERS = "triggers",
  ROUTES_TO = "routes to",
  SERVES_VIA = "serves via",
  /** Source has (IAM-level) access rights on target, e.g. lambda → database. */
  ACCESSES = "accesses",
  ASSUMES = "assumes",
  /** Message flow, e.g. lambda → SNS topic, SNS topic → SQS queue (subscription). */
  PUBLISHES_TO = "publishes to",
  /** Dead-letter redrive policy, e.g. SQS queue → its DLQ. */
  REDRIVES_TO = "redrives to",
  RUNS_IN = "runs in",
  PROTECTED_BY = "protected by",
  USES = "uses",
  /** Access control, e.g. API method → its Lambda authorizer. */
  AUTHORIZED_BY = "authorized by",
  /** Membership, e.g. usage plan → API key. */
  INCLUDES = "includes",
  /** Rate and quota limits, e.g. usage plan → API stage. */
  THROTTLES = "throttles",
  /** Deployment of endpoints, e.g. API stage → method. */
  EXPOSES = "exposes",
}

/** Directed functional connection between AWS resources (drawn as diagram lines). */
export type AWSLink<
  K extends AWSLinkKind = AWSLinkKind,
  M extends AWSMetadata = AWSMetadata,
> = CloudProviderLink<K, M>

export type AWSResourceAttributes = Record<string, unknown>

export type AwsResource<
  A extends AWSResourceAttributes = AWSResourceAttributes,
  M extends AWSMetadata = AWSMetadata,
> = CloudProviderResource<
  AwsResourceType,
  // { [key in keyof typeof AwsResourceType]: (typeof AwsResourceType)[key] },
  // (typeof AwsResourceType)[keyof typeof AwsResourceType],
  M
> & {
  arn: string
  name: string
  attributes: A
}
