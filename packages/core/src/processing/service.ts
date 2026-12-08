import type { AwsResource } from "../snapshot/cloud-providers/aws/index.js"

/**
 * Service identifier of an AWS resource, derived from its `type`:
 * `AWS::Lambda::Function` → `lambda`, `AWS::ApiGateway::Stage` → `apigateway`.
 * Non-`AWS::` types (`account`, `aws:region`) map to their last segment (`account`, `region`).
 */
export function serviceOf(resource: Pick<AwsResource, "type">): string {
  const parts = (resource.type as string).split("::")
  if (parts[0] === "AWS" && parts[1]) return parts[1].toLowerCase()
  return (resource.type as string).split(":").at(-1)!.toLowerCase()
}
