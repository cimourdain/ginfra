import {
  GetFunctionCommand,
  GetPolicyCommand,
  LambdaClient,
  ListFunctionsCommand,
} from "@aws-sdk/client-lambda"
import { client } from "../clients.js"
import type { Candidate, Context } from "../types.js"
import { candidate, isError, mapLimit, paginate, parseJson } from "../util.js"
import { arnOf } from "./ec2.js"

/**
 * Lambda functions. The list gives the configuration; `GetFunction` gives the tags (one call per
 * function); the resource policy (`GetPolicy`) is read for the functions that are kept.
 */
export async function collectLambda(ctx: Context): Promise<Candidate[]> {
  const lambda = client(LambdaClient, ctx.region)
  const functions = await paginate(async (Marker) => {
    const r = await lambda.send(new ListFunctionsCommand({ Marker }))
    return { items: r.Functions, next: r.NextMarker }
  })
  return mapLimit(functions, 8, async (f) => {
    const { Tags = {} } = await lambda.send(
      new GetFunctionCommand({ FunctionName: f.FunctionName })
    )
    const arn = f.FunctionArn!
    // a function outside any VPC may still be returned with an empty `VpcConfig`
    const vpc = f.VpcConfig?.VpcId ? f.VpcConfig : undefined
    const c = candidate(ctx, {
      arn,
      type: "AWS::Lambda::Function",
      name: f.FunctionName!,
      attributes: {
        runtime: f.Runtime,
        handler: f.Handler,
        memorySize: f.MemorySize,
        timeout: f.Timeout,
        role: f.Role,
        description: f.Description || undefined,
        lastModified: f.LastModified,
        architectures: f.Architectures,
        packageType: f.PackageType,
        vpcConfig: vpc && {
          VpcId: vpc.VpcId,
          SubnetIds: vpc.SubnetIds,
          SecurityGroupIds: vpc.SecurityGroupIds,
        },
      },
      tags: Tags,
      region: arn.split(":")[3],
      refs: [
        ...(f.Role ? [f.Role] : []),
        ...(vpc ? [arnOf(ctx, "vpc", vpc.VpcId!)] : []),
        ...(vpc?.SecurityGroupIds ?? []).map((id) => arnOf(ctx, "security-group", id)),
      ],
    })
    c.expand = async () => {
      try {
        const { Policy } = await lambda.send(new GetPolicyCommand({ FunctionName: f.FunctionName }))
        c.resource.attributes.policy = { Policy: parseJson(Policy) }
      } catch (error) {
        if (!isError(error, "ResourceNotFoundException")) throw error
      }
      return []
    }
    return c
  })
}
