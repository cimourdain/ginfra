import type { AwsResource } from "../resource.types.js"

export type LambdaFunctionAttributes = {
  runtime?: string
  handler?: string
  memorySize?: number
  timeout?: number
}

export type LambdaFunction<A extends LambdaFunctionAttributes = LambdaFunctionAttributes> =
  AwsResource<A>
