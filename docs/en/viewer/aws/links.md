# Generated links and groups

A snapshot holds resources only. The viewer generates the links and the parent of each resource from the resource
attributes and ARNs.

| Generated                                                            | Read from                                       |
| -------------------------------------------------------------------- | ----------------------------------------------- |
| Lambda → IAM role → policy                                           | Lambda `role`, role `AttachedPolicies`          |
| Source of an invocation → Lambda                                     | `AWS:SourceArn` conditions of the Lambda policy |
| Managed policy → resource ("grants access to")                       | policy `Document.Statement[].Resource`          |
| Lambda → resource ("can access": a permission, not an observed use)  | the policies of its role                        |
| API method and authorizer → Lambda                                   | integration and authorizer URIs                 |
| Lambda → VPC and security groups                                     | Lambda `vpcConfig`                              |
| Resource → VPC ("in VPC")                                            | `VpcId`                                         |
| Route 53 record set → CloudFront, API domain name, load balancer     | record `AliasTarget.DNSName`, record name       |
| CloudFront → S3 bucket, API domain name                              | the origins of the distribution                 |
| SNS subscription → topic and queue, SQS queue → dead-letter queue    | `TopicArn`, `Endpoint`, `RedrivePolicy`         |
| Contained resource → its parent ("part of"), when not linked already | the resource parents                            |
| Account → region → resource                                          | account and region of the ARNs                  |
| REST API, hosted zone, VPC, DB cluster, SNS topic → their children   | ARN prefixes, API `path`, identifiers           |

Two resources already linked in a direction are not linked again: the first rule wins.

The link rules are `attributeLinks` and `statementLinks` of `models/defaults/viewer-diagram-engine-spec.defaults.json`, and the containments which
give no link are `containmentLinks.exceptions`. The derivation of resource parents is not configurable.
[Groups and links](./groups-and-links.md) details every case.
