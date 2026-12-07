import type { GlobalCollector, RegionalCollector } from "../types.js"
import { collectApiGateway } from "./apigateway.js"
import { collectEc2 } from "./ec2.js"
import { collectElb } from "./elb.js"
import { collectCloudFront, collectRoute53, collectS3 } from "./global.js"
import { collectIamPolicies, collectIamRoles } from "./iam.js"
import { collectLambda } from "./lambda.js"
import { collectSns, collectSqs } from "./messaging.js"
import { collectRds } from "./rds.js"
import { collectSecrets } from "./secrets.js"

/** Collectors of the regional services, run once per region. */
export const REGIONAL_COLLECTORS: Record<string, RegionalCollector> = {
  ec2: collectEc2,
  elb: collectElb,
  rds: collectRds,
  lambda: collectLambda,
  apigateway: collectApiGateway,
  sqs: collectSqs,
  sns: collectSns,
  secretsmanager: collectSecrets,
}

/** Collectors of the global services, run once. */
export const GLOBAL_COLLECTORS: Record<string, GlobalCollector> = {
  iamRoles: collectIamRoles,
  iamPolicies: collectIamPolicies,
  s3: collectS3,
  route53: collectRoute53,
  cloudfront: collectCloudFront,
}
