import {
  APIGatewayClient,
  GetApiKeysCommand,
  GetAuthorizersCommand,
  GetBasePathMappingsCommand,
  GetDeploymentCommand,
  GetDomainNamesCommand,
  GetResourcesCommand,
  GetRestApisCommand,
  GetStagesCommand,
  GetUsagePlanKeysCommand,
  GetUsagePlansCommand,
} from "@aws-sdk/client-api-gateway"
import { client } from "../clients.js"
import type { Candidate, Context } from "../types.js"
import { candidate, paginate, plain, without } from "../util.js"

/**
 * API Gateway (REST): APIs, domain names, API keys and usage plans, which carry their own tags
 * (`tags` of the responses). What belongs to a kept API (resources, methods, stages, deployments,
 * authorizers) or to a kept domain name (base path mappings) is read when it is kept, and takes its tags.
 */
export async function collectApiGateway(ctx: Context): Promise<Candidate[]> {
  const gw = client(APIGatewayClient, ctx.region)
  const arn = (path: string) => `arn:aws:apigateway:${ctx.region}::${path}`
  const out: Candidate[] = []

  const apis = await paginate(async (position) => {
    const r = await gw.send(new GetRestApisCommand({ position, limit: 500 }))
    return { items: r.items, next: r.position }
  })
  for (const api of apis) {
    const apiArn = arn(`/restapis/${api.id}`)
    out.push(
      candidate(ctx, {
        arn: apiArn,
        type: "AWS::ApiGateway::RestApi",
        name: api.name ?? api.id!,
        attributes: without(api, "tags"),
        tags: api.tags,
        refs: (api.endpointConfiguration?.vpcEndpointIds ?? []).map(
          (id) => `arn:aws:ec2:${ctx.region}:${ctx.accountId}:vpc-endpoint/${id}`
        ),
        expand: () => expandApi(gw, ctx, api.id!, apiArn),
      })
    )
  }

  const domains = await paginate(async (position) => {
    const r = await gw.send(new GetDomainNamesCommand({ position, limit: 500 }))
    return { items: r.items, next: r.position }
  })
  for (const d of domains) {
    const domainArn = d.domainNameArn ?? arn(`/domainnames/${d.domainName}`)
    out.push(
      candidate(ctx, {
        arn: domainArn,
        type: "AWS::ApiGateway::DomainName",
        name: d.domainName!,
        attributes: without(d, "tags"),
        tags: d.tags,
        expand: async () => {
          const mappings = await paginate(async (position) => {
            const r = await gw.send(
              new GetBasePathMappingsCommand({
                domainName: d.domainName,
                domainNameId: d.domainNameId,
                position,
                limit: 500,
              })
            )
            return { items: r.items, next: r.position }
          })
          return mappings.map((m) => {
            const basePath = m.basePath ?? "(none)"
            return candidate(ctx, {
              arn: `${domainArn}/basepathmappings/${basePath}`,
              type: "AWS::ApiGateway::BasePathMapping",
              name: `${d.domainName}/${basePath}`,
              attributes: {
                domainName: d.domainName,
                domainNameId: d.domainNameId,
                basePath,
                restApiId: m.restApiId,
                stage: m.stage,
              },
              inheritFrom: domainArn,
            })
          })
        },
      })
    )
  }

  const keys = await paginate(async (position) => {
    const r = await gw.send(new GetApiKeysCommand({ position, limit: 500, includeValues: false }))
    return { items: r.items, next: r.position }
  })
  for (const k of keys) {
    out.push(
      candidate(ctx, {
        arn: arn(`/apikeys/${k.id}`),
        type: "AWS::ApiGateway::ApiKey",
        name: k.name ?? k.id!,
        attributes: without(k, "tags", "value"),
        tags: k.tags,
      })
    )
  }

  const plans = await paginate(async (position) => {
    const r = await gw.send(new GetUsagePlansCommand({ position, limit: 500 }))
    return { items: r.items, next: r.position }
  })
  for (const p of plans) {
    const c = candidate(ctx, {
      arn: arn(`/usageplans/${p.id}`),
      type: "AWS::ApiGateway::UsagePlan",
      name: p.name ?? p.id!,
      attributes: without(p, "tags"),
      tags: p.tags,
    })
    c.expand = async () => {
      const planKeys = await paginate(async (position) => {
        const r = await gw.send(
          new GetUsagePlanKeysCommand({ usagePlanId: p.id, position, limit: 500 })
        )
        return { items: r.items, next: r.position }
      })
      c.resource.attributes.usagePlanKeys = plain(planKeys)
      return []
    }
    out.push(c)
  }
  return out
}

/** Resources, methods, stages, deployments (the ones the stages use) and authorizers of an API. */
async function expandApi(
  gw: APIGatewayClient,
  ctx: Context,
  restApiId: string,
  apiArn: string
): Promise<Candidate[]> {
  const out: Candidate[] = []
  const region = ctx.region

  const stages = (await gw.send(new GetStagesCommand({ restApiId }))).item ?? []
  for (const s of stages) {
    out.push(
      candidate(ctx, {
        arn: `${apiArn}/stages/${s.stageName}`,
        type: "AWS::ApiGateway::Stage",
        name: s.stageName!,
        attributes: {
          ...without(s, "tags", "methodSettings"),
          invokeUrl: `https://${restApiId}.execute-api.${region}.amazonaws.com/${s.stageName}`,
        },
        inheritFrom: apiArn,
      })
    )
  }

  // a REST API keeps one deployment per release: only the ones the stages serve are read
  for (const deploymentId of new Set(stages.map((s) => s.deploymentId).filter(Boolean))) {
    const d = await gw.send(
      new GetDeploymentCommand({ restApiId, deploymentId, embed: ["apisummary"] })
    )
    out.push(
      candidate(ctx, {
        arn: `${apiArn}/deployments/${deploymentId}`,
        type: "AWS::ApiGateway::Deployment",
        name: deploymentId!,
        attributes: { ...plain(d), restApiId },
        inheritFrom: apiArn,
      })
    )
  }

  const authorizers = (await gw.send(new GetAuthorizersCommand({ restApiId }))).items ?? []
  for (const a of authorizers) {
    out.push(
      candidate(ctx, {
        arn: `${apiArn}/authorizers/${a.id}`,
        type: "AWS::ApiGateway::Authorizer",
        name: a.name ?? a.id!,
        attributes: plain(a),
        inheritFrom: apiArn,
      })
    )
  }

  const resources = await paginate(async (position) => {
    const r = await gw.send(
      new GetResourcesCommand({ restApiId, embed: ["methods"], position, limit: 500 })
    )
    return { items: r.items, next: r.position }
  })
  for (const res of resources) {
    const resourceArn = `${apiArn}/resources/${res.id}`
    out.push(
      candidate(ctx, {
        arn: resourceArn,
        type: "AWS::ApiGateway::Resource",
        name: res.path ?? res.id!,
        attributes: { id: res.id, parentId: res.parentId, pathPart: res.pathPart, path: res.path },
        inheritFrom: apiArn,
      })
    )
    for (const [httpMethod, method] of Object.entries(res.resourceMethods ?? {})) {
      const attributes = without(method, "methodResponses")
      const integration = attributes.methodIntegration as Record<string, unknown> | undefined
      if (integration) delete integration.integrationResponses
      out.push(
        candidate(ctx, {
          arn: `${resourceArn}/methods/${httpMethod}`,
          type: "AWS::ApiGateway::Method",
          name: `${httpMethod} ${res.path}`,
          // `GetMethod` repeats neither the API nor the path it is called on: they are added
          attributes: { ...attributes, httpMethod, restApiId, path: res.path },
          inheritFrom: apiArn,
        })
      )
    }
  }
  return out
}
