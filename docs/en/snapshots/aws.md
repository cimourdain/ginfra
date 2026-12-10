# AWS snapshots

The AWS part of a [snapshot](./index.md) is under the key `Amazon Web Services`.

## Example

A complete snapshot with an account, a region and a function:

```json
{
  "version": 1,
  "name": "example",
  "generatedAt": "2026-12-08T10:00:00.000Z",
  "Amazon Web Services": {
    "my-inspection": {
      "config": {
        "awsClient": { "region": "eu-west-1", "profile": "my-profile" },
        "filters": { "tags": { "managed": "terraform" } }
      },
      "result": {
        "generatedAt": "2026-12-08T10:00:00.000Z",
        "rootId": "arn:aws:iam::123456789012:root",
        "resources": {
          "arn:aws:iam::123456789012:root": {
            "id": "arn:aws:iam::123456789012:root",
            "arn": "arn:aws:iam::123456789012:root",
            "type": "account",
            "name": "my-account",
            "attributes": { "accountId": "123456789012" }
          },
          "arn:aws:account::123456789012:region/eu-west-1": {
            "id": "arn:aws:account::123456789012:region/eu-west-1",
            "arn": "arn:aws:account::123456789012:region/eu-west-1",
            "type": "aws:region",
            "name": "eu-west-1",
            "attributes": {
              "regionId": "eu-west-1",
              "accountId": "123456789012",
              "region": "eu-west-1"
            }
          },
          "arn:aws:lambda:eu-west-1:123456789012:function:CreateOrder": {
            "id": "arn:aws:lambda:eu-west-1:123456789012:function:CreateOrder",
            "arn": "arn:aws:lambda:eu-west-1:123456789012:function:CreateOrder",
            "type": "AWS::Lambda::Function",
            "name": "CreateOrder",
            "attributes": {
              "runtime": "nodejs22.x",
              "accountId": "123456789012",
              "region": "eu-west-1"
            },
            "metadata": { "tags": { "managed": "terraform" } }
          }
        },
        "unsupported": [
          {
            "id": "arn:aws:dynamodb:eu-west-1:123456789012:table/orders",
            "arn": "arn:aws:dynamodb:eu-west-1:123456789012:table/orders",
            "type": "dynamodb:table",
            "metadata": { "tags": { "managed": "terraform" } }
          }
        ]
      }
    }
  }
}
```

A larger one is
[`data/snapshots/aws-showcase.json`](https://github.com/cimourdain/ginfra/blob/main/data/snapshots/aws-showcase.json).

The AWS fields are part of the [JSON schema of the snapshots](./index.md#json-schema).

## Inspection configuration

The `config` of an [inspection](./index.md#inspection) is the entry of `cloudProvidersInspections.aws` in the
[inspector configuration](../inspector/aws/configuration.md) it was run with. The AWS profile used, if any, is its
`awsClient.profile`.

## Resources

| Field           | Required | Content                                                                     |
| --------------- | -------- | --------------------------------------------------------------------------- |
| `id`, `arn`     | yes      | The ARN, the same value in both and as the key in `resources`.              |
| `type`          | yes      | The CloudFormation type (`AWS::Lambda::Function`), `account`, `aws:region`. |
| `name`          | yes      | Name shown in the diagram.                                                  |
| `attributes`    | yes      | Description of the resource, see below.                                     |
| `metadata.tags` | no       | Tags, as a `key → value` map.                                               |

### Account and regions

They are resources too, which the viewer draws as [groups](../viewer/aws/groups-and-links.md#21-group-generation-rules).

| Type         | ARN                                             | Attributes                        |
| ------------ | ----------------------------------------------- | --------------------------------- |
| `account`    | `arn:aws:iam::<account id>:root`                | `accountId`                       |
| `aws:region` | `arn:aws:account::<account id>:region/<region>` | `regionId`, `accountId`, `region` |

### Attributes

Attributes are those the AWS SDK returns, with its names (`VpcId`, `DistributionConfig`...), except for some types such
as Lambda functions (`runtime`, `role`). [What is collected](../inspector/aws/post-processing.md) details them type by
type.

Two attributes place a resource in its account and region:

- `accountId`: on every resource;
- `region`: on regional resources only. A resource without it (S3, Route 53, CloudFront, IAM) is drawn in its account.

The viewer reads other attributes to [generate the links](../viewer/aws/links.md): a snapshot written by another tool
needs them under the same names.

## Resource types

The types the inspector collects. In the ARNs, `…` stands for `arn:aws:<service>:<region>:<account id>`.

| Type                                        | ARN                                                  |
| ------------------------------------------- | ---------------------------------------------------- |
| `AWS::ApiGateway::RestApi`                  | `arn:aws:apigateway:<region>::/restapis/<id>`        |
| `AWS::ApiGateway::Resource`                 | `<REST API ARN>/resources/<id>`                      |
| `AWS::ApiGateway::Method`                   | `<resource ARN>/methods/<METHOD>`                    |
| `AWS::ApiGateway::Stage`                    | `<REST API ARN>/stages/<name>`                       |
| `AWS::ApiGateway::Deployment`               | `<REST API ARN>/deployments/<id>`                    |
| `AWS::ApiGateway::Authorizer`               | `<REST API ARN>/authorizers/<id>`                    |
| `AWS::ApiGateway::DomainName`               | `arn:aws:apigateway:<region>::/domainnames/<name>`   |
| `AWS::ApiGateway::BasePathMapping`          | `<domain name ARN>/basepathmappings/<base path>`     |
| `AWS::ApiGateway::ApiKey`                   | `arn:aws:apigateway:<region>::/apikeys/<id>`         |
| `AWS::ApiGateway::UsagePlan`                | `arn:aws:apigateway:<region>::/usageplans/<id>`      |
| `AWS::CloudFront::Distribution`             | `arn:aws:cloudfront::<account id>:distribution/<id>` |
| `AWS::EC2::VPC`                             | `…:vpc/<id>`                                         |
| `AWS::EC2::Subnet`                          | `…:subnet/<id>`                                      |
| `AWS::EC2::SecurityGroup`                   | `…:security-group/<id>`                              |
| `AWS::EC2::VPCEndpoint`                     | `…:vpc-endpoint/<id>`                                |
| `AWS::EC2::NetworkInterface`                | `…:network-interface/<id>`                           |
| `AWS::ElasticLoadBalancingV2::LoadBalancer` | `…:loadbalancer/<type>/<name>/<id>`                  |
| `AWS::ElasticLoadBalancingV2::TargetGroup`  | `…:targetgroup/<name>/<id>`                          |
| `AWS::IAM::Role`                            | `arn:aws:iam::<account id>:role/<name>`              |
| `AWS::IAM::ManagedPolicy`                   | `arn:aws:iam::<account id>:policy/<name>`            |
| `AWS::Lambda::Function`                     | `…:function:<name>`                                  |
| `AWS::RDS::DBCluster`                       | `…:cluster:<identifier>`                             |
| `AWS::RDS::DBInstance`                      | `…:db:<identifier>`                                  |
| `AWS::RDS::DBSubnetGroup`                   | `…:subgrp:<name>`                                    |
| `AWS::Route53::HostedZone`                  | `arn:aws:route53:::hostedzone/<id>`                  |
| `AWS::Route53::RecordSet`                   | `<hosted zone ARN>/recordset/<name>/<record type>`   |
| `AWS::S3::Bucket`                           | `arn:aws:s3:::<name>`                                |
| `AWS::SecretsManager::Secret`               | `…:secret:<name>-<suffix>`                           |
| `AWS::SNS::Topic`                           | `…:<name>`                                           |
| `AWS::SNS::Subscription`                    | `<topic ARN>:<id>`                                   |
| `AWS::SQS::Queue`                           | `…:<name>`                                           |
