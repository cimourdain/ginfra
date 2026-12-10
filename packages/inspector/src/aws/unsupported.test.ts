import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { kindOf, listUnsupported } from "./unsupported.js"

const account = "123456789012"
const arn = (service: string, resource: string, region = "eu-west-1") =>
  `arn:aws:${service}:${region}:${account}:${resource}`
const managed = [{ Key: "managed", Value: "terraform" }]

describe("kindOf", () => {
  it("reads the resource type of an ARN", () => {
    for (const [value, kind] of [
      [arn("dynamodb", "table/orders"), "dynamodb:table"],
      [arn("logs", "log-group:/aws/lambda/orders"), "logs:log-group"],
      [arn("sqs", "orders"), "sqs:queue"],
      [arn("sns", "orders"), "sns:topic"],
      [arn("kinesisanalytics", "orders"), "kinesisanalytics"],
      ["arn:aws:s3:::assets", "s3:bucket"],
      [arn("s3", "accesspoint/assets"), "s3:accesspoint"],
      ["arn:aws:apigateway:eu-west-1::/restapis/a1/stages/prod", "apigateway:restapis/stages"],
      ["arn:aws:apigateway:eu-west-1::/vpclinks/v1", "apigateway:vpclinks"],
      [
        arn("elasticloadbalancing", "loadbalancer/app/web/50dc"),
        "elasticloadbalancing:loadbalancer",
      ],
      [
        arn("elasticloadbalancing", "loadbalancer/web"),
        "elasticloadbalancing:classic-loadbalancer",
      ],
    ]) {
      assert.equal(kindOf(value), kind, value)
    }
  })
})

describe("listUnsupported", () => {
  it("lists what passes the filters and has no collector", async () => {
    const table = arn("dynamodb", "table/orders")
    const result = await listUnsupported(
      ["eu-west-1"],
      { tags: { managed: "terraform" }, anyOf: [{ tags: { team: null } }] },
      undefined,
      async (region) =>
        region === "eu-west-1"
          ? [
              { ResourceARN: table, Tags: [...managed, { Key: "team", Value: "shop" }] },
              { ResourceARN: arn("ecs", "cluster/web"), Tags: managed },
              {
                ResourceARN: arn("lambda", "function:CreateOrder"),
                Tags: [...managed, { Key: "team", Value: "shop" }],
              },
            ]
          : []
    )
    assert.deepEqual(result, [
      {
        id: table,
        arn: table,
        type: "dynamodb:table",
        metadata: { tags: { managed: "terraform", team: "shop" } },
      },
    ])
  })

  it("keeps only the global resources of a region which is not scanned", async () => {
    const check = `arn:aws:route53:::healthcheck/abc`
    const result = await listUnsupported(["eu-west-1"], {}, undefined, async (region) =>
      region === "us-east-1"
        ? [{ ResourceARN: check }, { ResourceARN: arn("dynamodb", "table/other", "us-east-1") }]
        : []
    )
    assert.deepEqual(
      result.map((r) => r.arn),
      [check]
    )
  })

  it("warns about a region it cannot read and goes on", async () => {
    const warnings: string[] = []
    const table = arn("dynamodb", "table/orders")
    const result = await listUnsupported(
      ["eu-west-1"],
      {},
      (m) => warnings.push(m),
      async (region) => {
        if (region === "us-east-1") throw new Error("denied")
        return [{ ResourceARN: table }]
      }
    )
    assert.equal(result.length, 1)
    assert.match(warnings[0], /us-east-1.*denied/)
  })

  it("knows every kind of resource of the example snapshot", () => {
    const snapshot = JSON.parse(
      readFileSync(new URL("../../../../data/snapshots/aws-showcase.json", import.meta.url), "utf8")
    )
    const resources = Object.values(snapshot["Amazon Web Services"]).flatMap((inspection) =>
      Object.values(
        (inspection as { result: { resources: Record<string, { arn: string; type: string }> } })
          .result.resources
      )
    )
    return listUnsupported(["eu-west-1", "us-east-1"], {}, undefined, async () =>
      resources
        .filter((r) => r.type !== "account" && r.type !== "aws:region")
        .map((r) => ({ ResourceARN: r.arn }))
    ).then((unsupported) => assert.deepEqual(unsupported, []))
  })
})
