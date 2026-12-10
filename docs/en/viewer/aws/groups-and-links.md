# Groups and links: use cases

A snapshot holds resources only: the viewer generates the groups, the parent of each resource and the links from the
resource attributes and ARNs. The roadmap item of
[TODO.md](https://github.com/cimourdain/ginfra/blob/main/TODO.md) (section 3, Web UI → Specification) requires covering
the use cases of this document. Section 2 lists what the viewer generates, section 6 what it does not yet.

- Example snapshot: [`data/snapshots/aws-showcase.json`](https://github.com/cimourdain/ginfra/blob/main/data/snapshots/aws-showcase.json), 83 resources.
- Viewer configuration: [`models/defaults/viewer-diagram-engine-spec.defaults.json`](https://github.com/cimourdain/ginfra/blob/main/models/defaults/viewer-diagram-engine-spec.defaults.json).
- State of the code: December 2026.

## 1. Not generated yet

Every group, resource parent and link of the showcase is generated. See section 6 for the statements not covered.

## 2. Auto generated

### 2.1 Group generation rules

Rules of `lib/layout.ts`. A group is drawn when it holds at least one drawn resource, directly or in a group inside it.

| Case                                               | Identification                                                                                                    | Group Type                  | Parent                                                                              |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------- |
| G1 Account                                         | resource of type `account`; holds the resources whose parents lead to it                                          | Resource converted to Group | none (canvas root)                                                                  |
| G2 Region                                          | resource of type `aws:region`; holds the resources whose parents lead to it                                       | Resource converted to Group | G1, the account named in the region ARN                                             |
| G3 Configured group (its key under `groups`)       | resources matching all its `filters`; none needed if it only holds groups                                         | Group of resources          | its `parent` (a G3 or G4 group), else G2 (G1 without region)                        |
| G4 Service (`<service>`)                           | resources in no G3 group, by the service of their type (`AWS::Lambda::Function` → `lambda`)                       | Group of resources          | G2 (G1 without region, canvas root without account), or its `parent` under `groups` |
| G5 REST API (`apigateway/api/<API name>`)          | resources of the `apigateway` G4 group whose ARN is under `/restapis/<API id>`                                    | Group of resources          | G4 `apigateway`                                                                     |
| G6 Type (`<service>/<Type>`)                       | resources of a G4 group outside any REST API, by type, when there are several types or the service has a G5 group | Group of resources          | G4                                                                                  |
| G7 Type in an API (`apigateway/api/<name>/<Type>`) | resources of a G5 group, by type, when it has several types                                                       | Group of resources          | G5                                                                                  |
| G8 Ungrouped (`ungrouped`)                         | resources in no G3 group when `diagram.auto-group-resources` is `false` (there are then no G4 to G7 groups)       | Group of resources          | G2 (G1 without region, canvas root without account)                                 |

- A resource goes in the first G3 group it matches, or in one nested in that group which it matches too.
- G3 to G8 groups are repeated in each region (or account) holding some of their resources.
- G6 and G7: base path mappings go with the `DomainName` type.
- Only the G3 groups are defined in the [diagram configuration](../configuration.md).

#### Resource parents

A resource can have a parent resource. Only accounts and regions become groups (G1, G2): the other parents draw no box,
but give a "part of" link (2.3) and are followed from the entrypoint. A parent also places its children in its account
and region.

Rules of `packages/core/src/processing/derived-groups.ts`: the first rule giving a parent applies
(path of an API resource, ARN prefix, attributes of the child, owner).

| Case | Edges (parent → child)                                                                                                                      | Count | Derived from                                                                                                                                                                                                                                                                                     | Verdict   |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- |
| P1   | Account → region                                                                                                                            | 2     | account id in the region ARN                                                                                                                                                                                                                                                                     | Generated |
| P2   | Region → Lambda, SNS, SQS, secret, VPC                                                                                                      | 12    | region and account in the child ARN                                                                                                                                                                                                                                                              | Generated |
| P3   | Region → REST API, domain name, API key, usage plan                                                                                         | 6     | `accountId` and `region` attributes (the ARN has the region only)                                                                                                                                                                                                                                | Generated |
| P4   | Account → CloudFront (1), IAM role (7), managed policy (5)                                                                                  | 13    | `accountId` attribute; no region (global services)                                                                                                                                                                                                                                               | Generated |
| P5   | Account → S3 bucket (3), hosted zone (1)                                                                                                    | 4     | `accountId` attribute; no region (global)                                                                                                                                                                                                                                                        | Generated |
| P6   | REST API, resource, hosted zone → children                                                                                                  | 23    | ARN prefix (18), resource `path` (5)                                                                                                                                                                                                                                                             | Generated |
| P7   | VPC → subnets (3), security group, RDS cluster, DB subnet group, VPC endpoint, load balancer, target group; subnet → network interfaces (3) | 13    | `VpcId` of the child (`DescribeSubnets`, `DescribeSecurityGroups`, `DescribeDBSubnetGroups`); for the cluster `VpcSecurityGroups` → group → `VpcId`; for the others `VpcId` or `SubnetId` (`DescribeVpcEndpoints`, `DescribeLoadBalancers`, `DescribeTargetGroups`, `DescribeNetworkInterfaces`) | Generated |
| P8   | RDS cluster → instances                                                                                                                     | 2     | `DBClusterIdentifier` attribute of the instance (`DescribeDBInstances`)                                                                                                                                                                                                                          | Generated |
| P11  | REST API → authorizer                                                                                                                       | 1     | ARN prefix                                                                                                                                                                                                                                                                                       | Generated |
| P12  | SNS topic → subscription                                                                                                                    | 1     | `TopicArn` of the subscription (`ListSubscriptions`)                                                                                                                                                                                                                                             | Generated |

Total: 80 edges. The 2 base path mappings are children of their domain name by ARN prefix, like P6.

#### Details

- **P1–P2.** Generated by ARN parsing (`packages/core/src/processing/derived-groups.ts`), for both region ARN forms.
- **P3.** The ARNs of REST APIs, domain names, API keys and usage plans have the region but no account. Every showcase
  resource has `accountId` (and `region`) attributes, which complete the ARN.
- **P10.** A role has several policies and a policy is attached to several roles (`orders-db-credentials-read` to 5),
  which a tree cannot hold: the policy is a child of its account (`accountId`), like the role, and the attachment is
  only the "Permission" link. Shape taken from a real role and its policy: the role has `AttachedPolicies`
  (`ListAttachedRolePolicies`: `PolicyName`, `PolicyArn`; inline policies are in `ListRolePolicies`) and its
  `AssumeRolePolicyDocument`; the policy has `GetPolicy` fields (`AttachmentCount`, `Path`…), `PolicyRoles`
  (`ListEntitiesForPolicy`, the attachments seen from the policy, with `PolicyGroups` and `PolicyUsers`) and
  `Document` (`GetPolicyVersion`). `AttachmentCount` is the number of `PolicyRoles` here. The link is read from the
  role side; reading `PolicyRoles` too would give the same pairs.
- **P4.** CloudFront and IAM roles are global: like S3 and Route 53 (P5) they go directly under their account, from their
  `accountId` attribute.
- **P5.** The owner is the inspected account unless an attribute says otherwise. This matters here:
  `acme-shop-audit-logs` and `partner-exports-legacy` belong to other accounts, and their ARN does not say so. Every
  showcase resource has an `accountId` attribute, and a `region` one when it is regional. A resource with an `accountId`
  attribute and no region goes directly under its account (buckets, hosted zone; record sets follow their zone).
- **P6.** Generated. The 18 prefix cases: REST API → root resource, deployment, stage; resource → method; hosted zone →
  records. Nested API resources do not nest in their ARN: `path` is used.
- **P7.** The `attributeParentRule` of `packages/core/src/processing/derived-groups.ts` puts a resource under the VPC whose `VpcId` it holds. The
  showcase VPC, subnets, security group and DB subnet group carry the fields of `DescribeVpcs`, `DescribeSubnets`,
  `DescribeSecurityGroups` and `DescribeDBSubnetGroups` (`VpcId`, `CidrBlock`, `AvailabilityZone`, `IpPermissions`...).
  The cluster has no VPC id: it names its security groups (`VpcSecurityGroups[].VpcSecurityGroupId`, as
  `DescribeDBClusters` returns them, with `DBSubnetGroup` as a name and the `DBClusterMembers`), and the group holds the
  `VpcId`. The rule goes from the cluster to the group, then to the VPC.
- **P8.** The same rule: an RDS instance holds the `DBClusterIdentifier` of its cluster, as `DescribeDBInstances` returns
  it, and the cluster holds its own (`DescribeDBClusters`). Identifiers are compared within an account and a region.
- **P7 (network).** An interface is in its subnet (`SubnetId`), the other network resources are in their VPC.
- **P11.** `authorizers` are in the prefix rule: the ARN `…/restapis/<id>/authorizers/<authorizerId>` starts with the
  API's.
- **P12.** The subscription holds the `TopicArn` of its topic (`ListSubscriptions`); the topic holds its own
  (`GetTopicAttributes`, which also gives `Owner`, `Policy`, the delivery policies and the `Subscriptions*` counts). A
  subscription ARN is the topic ARN plus `:<id>`, but the attribute is what the rule reads.

### 2.2 Links generation rules

A generated link is skipped when the
pair is already linked in that direction.

| Case | Link (label)                                                                       | Count | Generated from                                                                                              | Rule                                                     |
| ---- | ---------------------------------------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| L1   | Managed policy → bucket, cluster, secret ("grants access to")                      | 4     | policy `Document.Statement[].Resource`                                                                      | `attributeLinks`                                         |
| L2   | Lambda → bucket, cluster, secret ("can access")                                    | 11    | `role` → `AttachedPolicies[].PolicyArn` → statements                                                        | `attributeLinks`                                         |
| L3   | CloudFront → S3 bucket ("routes to")                                               | 1     | origins with `S3OriginConfig`: `DistributionConfig.Origins.Items[S3OriginConfig].DomainName`                | `attributeLinks`                                         |
| L3b  | CloudFront → API domain name ("routes to")                                         | 1     | origins with `CustomOriginConfig`: `DomainName` = the domain name's `domainName` or `regionalDomainName`    | `attributeLinks`                                         |
| L4   | Record `static.acme.example` → CloudFront ("serves via")                           | 1     | record `AliasTarget.DNSName`, distribution `DomainName`                                                     | `attributeLinks`                                         |
| L5   | Records → API domain names ("serves via")                                          | 4     | record `name` = domain `domainName` (trailing dot ignored), or `AliasTarget.DNSName` = `regionalDomainName` |
| L6a  | Base path mapping → API domain name ("mapping of")                                 | 2     | mapping `domainNameId`, domain name `domainNameId`                                                          | `attributeLinks`                                         |
| L6b  | Base path mapping → stage ("routes to")                                            | 2     | mapping `restApiId` + `stage`, stage ARN                                                                    | `attributeLinks` (`and`, `candidateExtract`)             |
| L7   | API method → Lambda ("routes to")                                                  | 6     | method `methodIntegration.uri` (the integration's one function)                                             | `attributeLinks` (`extract`)                             |
| L8   | RDS cluster → DB subnet group ("runs in"), group → 3 subnets ("includes")          | 4     | cluster `DBSubnetGroup`, group `Subnets[].SubnetIdentifier`                                                 | `attributeLinks`                                         |
| L9   | RDS cluster → security group ("protected by")                                      | 1     | cluster `VpcSecurityGroups[].VpcSecurityGroupId`, `GroupId`                                                 | `attributeLinks`                                         |
| L10  | RDS cluster → secret ("uses")                                                      | 1     | cluster `MasterUserSecret.SecretArn`                                                                        | `attributeLinks`                                         |
| L11  | Lambda `CreateOrder` → SNS topic ("can access"; policy "grants access to")         | 2     | policy `orders-events-publish`, `sns:Publish` on the topic                                                  | `attributeLinks`                                         |
| L12  | Subscription → topic ("subscribed to") and → SQS queue ("delivers to")             | 2     | `ListSubscriptions` item: `TopicArn`, `Endpoint`                                                            | `attributeLinks`                                         |
| L13  | SQS queue → dead-letter queue ("redrives to")                                      | 1     | `GetQueueAttributes`: `RedrivePolicy.deadLetterTargetArn`                                                   | `attributeLinks`                                         |
| L14  | API method → authorizer ("authorized by")                                          | 3     | method `authorizerId` + API part of its ARN; authorizer ARN                                                 | `attributeLinks` (`and`, `candidateExtract`)             |
| L15  | Authorizer → Lambda ("routes to")                                                  | 1     | function ARN inside `authorizerUri`                                                                         | `attributeLinks` (`extract`)                             |
| L16  | Usage plan → API key ("includes"), → stages ("throttles")                          | 3     | plan `usagePlanKeys[].id`; `apiStages[]` (`apiId`, `stage`)                                                 | `attributeLinks` (`fields`, `candidateExtract`)          |
| L18  | API stage → deployment ("deployed from"), deployment → methods ("captures")        | 12    | stage `deploymentId`; deployment `apiSummary` (path, method)                                                | `attributeLinks` (`and`, `keyLevels`, `candidateFields`) |
| L17  | Records `private-api*.acme.example` → internal load balancer ("serves via")        | 2     | record `AliasTarget.DNSName`, load balancer `DNSName`                                                       |
| L19  | Target group → load balancer ("target group of"), → network interfaces ("targets") | 4     | `LoadBalancerArns`; `TargetHealthDescriptions[].Target.Id` = interface `PrivateIpAddress`                   |
| L20  | VPC endpoint → network interfaces ("has interface")                                | 3     | endpoint `NetworkInterfaceIds`, interface `NetworkInterfaceId`                                              |
| L21  | Private REST API → VPC endpoint ("reachable through")                              | 1     | `endpointConfiguration.vpcEndpointIds`, endpoint `VpcEndpointId`                                            |
| L22  | Resource with a `VpcId` → VPC ("in VPC")                                           | 11    | `VpcId` of the resource and of the VPC                                                                      | `attributeLinks`                                         |
| —    | Route 53 record set → hosted zone ("record of")                                    | 4     | zone part of the record ARN                                                                                 | `attributeLinks`                                         |
| —    | API stage → REST API ("stage of")                                                  | 3     | API part of the stage ARN                                                                                   | `attributeLinks`                                         |
| —    | Lambda → IAM role ("Assumes")                                                      | 7     | Lambda `role`                                                                                               | `attributeLinks`                                         |
| —    | IAM role → policy ("Permission")                                                   | 12    | role `AttachedPolicies[].PolicyArn`                                                                         | `attributeLinks`                                         |
| —    | SQS queue → Lambda `ProcessOrder`                                                  | 1     | Lambda `policy.Policy.Statement`, `AWS:SourceArn`                                                           | `statementLinks`                                         |
| —    | CloudFront → Lambda@Edge                                                           | 1     | same                                                                                                        | `statementLinks`                                         |

#### Details

- **L1.** A trailing `/*` is ignored (`arn:…:bucket/*` → the bucket); for the other wildcards see
  [Wildcard permissions](#wildcard-permissions). `Deny`, `NotAction` and `NotResource` statements give no link.
- **L2.** Includes `ProcessOrder` → `acme-shop-audit-logs` (policy `orders-audit-write`).
  **Caveat:** a permission is not a use, hence the wording "can access".
- **L3.** The distribution carries the `Distribution` of `GetDistribution`: the origins are in
  `DistributionConfig.Origins.Items`, and the path `Items[S3OriginConfig]` keeps only those having an `S3OriginConfig`,
  then the domain name `<bucket>.s3.<region>.amazonaws.com` is compared with the bucket name. Other origins (load
  balancer, S3 website endpoint, which use `CustomOriginConfig`) need their own rules. The origin access control is no
  longer a resource: its id is `OriginAccessControlId` on the origin.
- **L3b.** Same for origins with a `CustomOriginConfig`: the origin `DomainName` is compared with the `domainName` (a
  custom domain) or the `regionalDomainName` of the API domain names. The showcase distribution has a second origin,
  `private-api.acme.example`, behind `/api/*`. An origin on the default `<id>.execute-api.<region>.amazonaws.com` host
  would need the API id, which is not a domain name resource.
- **L4.** Compares `AliasTarget.DNSName`, the structure returned by `ListResourceRecordSets`, with the distribution
  `DomainName`, ignoring the trailing dot and letter case.
- **L5.** Same with the API domain name: its `regionalDomainName` (regional endpoint) or `distributionDomainName`
  (edge-optimized one), as returned by `GetDomainNames`. The showcase only has regional ones.
- **L5 (name).** A record that names the API's custom domain serves it whatever its value: behind an internal load
  balancer (L17) it holds the balancer's DNS name, and the API is chosen from the `Host` header. So the rule compares the
  record `name` with `domainName` (trailing dot ignored). The alias to `regionalDomainName` is the public pattern
  (`api.acme.example`); both give the same link, kept once.
- **L17.** The former case (a CNAME to the raw `execute-api` host, for a stage) is gone: such a record cannot serve
  HTTPS for its own name. `api.acme.example` is now an alias to a custom domain name with a base path mapping to the
  `live` stage, so the chain record → domain name → mapping → stage (L5, L6a, L6b) replaces the direct link. The
  private records alias an internal load balancer instead (`AliasTarget.DNSName` = `DNSName`).
- **L19, L20, L21.** Observed on a private API behind a domain name: the load balancer forwards (default action) to a
  target group of type `ip`, whose targets are the private addresses of the `execute-api` VPC endpoint interfaces. The
  target group has `LoadBalancerArns` and, from `DescribeTargetHealth`, `TargetHealthDescriptions[].Target.Id`
  (an address), which is compared with the interface `PrivateIpAddress`. The endpoint lists its `NetworkInterfaceIds`.
  The private REST API names the endpoint it is reachable through in `endpointConfiguration.vpcEndpointIds`
  (`GetRestApi`), which its resource policy also does with `aws:sourceVpce`. Listeners and rules are not resources: the
  target group is linked to the balancer directly.
- **L6a (rule).** Compares the domain name ARN, which starts the mapping ARN. `domainNameId` cannot be used: AWS only
  returns it for private custom domain names.
- **L6.** The domain name's free text `basePathMapping` is replaced by `AWS::ApiGateway::BasePathMapping` resources
  (`GetBasePathMapping` fields `basePath`, `restApiId`, `stage`, plus `domainNameId`), children of their domain name by
  ARN prefix and drawn in its `DomainName` group. L6b compares a pair: the rule reads
  `restApiId` and, with `and: ["stage"]`, `stage`, joins them, and compares the result with the `restApiId|stage` that
  `target.candidateExtract` takes from the stage ARN. Comparing `stage` alone would also link `live` to
  `abc123orders/stages/live`.
  Remaining weakness: the stage attributes hold no REST API id, so the pair is read from the stage ARN; and a mapping
  with an empty or missing `stage` (allowed by AWS, meaning the API's stages are chosen by the caller) gives no link.
- **L7.** No wildcard is needed: the method holds its integration, as `GetMethod` returns it (`methodIntegration`: `type`
  `AWS_PROXY`, `uri`), and a Lambda proxy integration names one function in `uri`
  (`…/functions/<function ARN>/invocations`), so the rule keeps the ARN with `target.extract`. The `MOCK` integrations of the
  reference APIs (the `OPTIONS` methods) have no `uri`, so give no link. The Lambda resource policies, with their
  `…/*/GET/orders` source ARNs, are not read for this (section 6).
- **L8.** The cluster only names its DB subnet group (`DescribeDBClusters`: `DBSubnetGroup`, a string), as in the
  reference cluster. The subnets are in `DescribeDBSubnetGroups`, so the group is a resource (`AWS::RDS::DBSubnetGroup`:
  `DBSubnetGroupName`, `VpcId`, `Subnets[]`, ...) and the route is cluster → group → subnets, not the former direct
  "cluster runs in subnet" links. The showcase now has 3 subnets in 3 availability zones, like the reference. Group names
  are compared without the account, as the rule has no account scope.
- **L9.** `VpcSecurityGroups[].VpcSecurityGroupId` against the security group's `GroupId`. The security group carries the
  fields of `DescribeSecurityGroups`, with the ingress `IpRanges` of the subnets.
- **L10.** `DescribeDBClusters` gives the managed master credentials as `MasterUserSecret.SecretArn`, the ARN of the
  secret: the rule compares it with the secrets' ARN, like the other ARN-holding attributes.
- **L11.** The role `CreateOrder-exec` has the managed policy `orders-events-publish` (an `sns:Publish` statement on the
  topic), so L1 and L2 give the policy → topic and Lambda → topic links.
  The wording is now "can access": the rules ignore the action, so a link saying "publishes to" would need them to
  filter statements by action (section 4).
- **L12.** The topic's subscriptions are `AWS::SNS::Subscription` resources (`ListSubscriptions` fields
  `SubscriptionArn`, `Owner`, `Protocol`, `Endpoint`, `TopicArn`), children of their topic. `Endpoint` holds the queue
  ARN. The route is topic ← subscription → queue, as the subscription is a
  resource of its own (a topic → queue arrow would need a rule starting from the topic and reading the subscriptions
  pointing at it). Only `sqs` endpoints give a link here; an email or HTTPS endpoint refers to no resource. AWS has no
  tags on subscriptions: the showcase gives them the topic's, so that the environment filters keep them.
- **L13.** The queues carry the `GetQueueAttributes` fields, all strings: `RedrivePolicy` is a JSON **string**
  (`{"deadLetterTargetArn":"…","maxReceiveCount":5}`), as AWS returns it. Attribute paths now read inside a string
  holding JSON, so `RedrivePolicy.deadLetterTargetArn` works as for a structure. A string that is not JSON gives no
  value. The former `maxReceiveCount` attribute is now inside the policy.
- **L14.** An authorizer id is only unique within its REST API, so the rule compares a pair: the API part of the method
  ARN (`target.extract` `^(.+)/resources/`, on the attribute `arn`) with `authorizerId` (`and`), against the pair
  `candidateExtract` takes from the authorizer ARN (`…/restapis/<id>` and the authorizer id). Methods without
  `authorizerId` (the private API) give no link. The methods carry the fields of `GetMethod` (`authorizationType`,
  `authorizerId`, `apiKeyRequired`).
- **L15.** `authorizerUri` holds the invocation URI of the function; `target.extract` keeps the function ARN. The
  authorizers carry the fields of `GetAuthorizers` (`id`, `name`, `type`, `authType`, `authorizerUri`, `identitySource`,
  ...).
- **L16.** Aligned on the usage plans of a real private API. `GetUsagePlan` gives `apiStages` (`apiId` and `stage` of
  each stage), `throttle` and `quota`, but not the keys: those come from `GetUsagePlanKeys` (`id`, `type`, `name`; the
  value is a secret), kept under `usagePlanKeys`. The API keys (`GetApiKey`) have `stageKeys`, deprecated and empty
  there: a key reaches the API only through its plan. The plan → key link compares `usagePlanKeys[].id` with the key's
  `id` (read as `attribute.id`, as the resource's own `id` field is its ARN). The plan → stage link needs the pair of one
  list element, which `fields` reads (`apiId`, `stage`) against `apiId|stage` taken from the stage ARN: `dev` of the
  public API is not mixed up with the private one. The stages carry more `GetStage` fields (`cacheClusterEnabled`,
  `createdDate`...). The reference has one plan per key; the showcase has one of each.
- **L18.** A stage serves what its deployment captured, not what the API has now. The deployments (`GetDeployment` with
  `embed=apisummary`) carry `apiSummary`, an object keyed by path then HTTP method
  (`{"/orders": {"GET": {"authorizationType": "CUSTOM", "apiKeyRequired": false}}}`), with `id`, `description` and
  `createdDate`; they are shown now (they were hidden). The stage → deployment link compares the API part of the stage
  ARN and `deploymentId` with the deployment ARN, as L14. The deployment → method link needs the keys of an object, which
  `keyLevels` reads (here 2: path, method), joined with `restApiId` and compared with the methods' `path`, `httpMethod` and
  `restApiId` (`candidateFields`). `GetMethod` and `GetDeployment` repeat neither the REST API id nor the path, so the
  showcase adds them, as it does `accountId` and `region`. A stage → method arrow is the two links in a row. The reference APIs have many deployments (one per release) and only the one of a stage is
  linked.

#### Wildcard permissions

A permission naming no resource by its ARN is read by the attribute rules having `wildcards: true` (L1 and L2) and by
the statement rules (`AWS:SourceArn`). It gives **one link to the group holding the resources it can be about**: the
smallest group of the diagram holding all of them, or one link per group when they are apart (groups of yours, other
regions). The end on the resource reads as usual ("grants access to", "Allow-lambda:InvokeFunction"); the end on the
group reads the pattern without `arn:aws:<service>:<region>:<account>:`, or the actions.

| Permission                                                            | Resources looked for                                              |
| --------------------------------------------------------------------- | ----------------------------------------------------------------- |
| a whole part is a wildcard: `…:execute-api:…:abc123orders/*/*`        | what is under `abc123orders` (its methods), nothing broader       |
| a wildcard ends a name: `…:secretsmanager:…:secret:shop/orders/api-*` | under `secret:shop/orders/`, else `shop/`, `secret:`, the service |
| objects of a bucket: `arn:aws:s3:::my-bucket/reports/*`               | the bucket `my-bucket` (a link to it)                             |
| `Resource: "*"`                                                       | every resource of the services of the actions                     |

- `execute-api` ARNs name the methods of a REST API (and an authorizer, by its whole ARN). The stage, verb and path after
  the first wildcard are not compared.
- A pattern finding one resource only (`…:function:CreateOrder:*` with a single version, or a name which is the only
  one of its prefix) gives an ordinary link to it, not to a group.
- Only the account of the policy is looked into; a wildcard account or region matches it.
- An ARN naming **another account** is linked to a stand-in resource: an account (and its region, when the ARN has
  one) is added to the diagram, holding a resource named by the ARN path, whose only attribute is the ARN. Its type is
  `AWS::<Service>::External`, so the icon of the service applies. The ARNs of one account (and region) share it.
- A service which is **not collected** (`kms`, `logs`, `glue`…) is handled the same way, in the account of the policy: an
  ARN gives a stand-in resource (in its region, else the one of the resource having the permission), and a
  `Resource: "*"` gives one stand-in resource per service, whose link is worded with the actions. A stand-in is
  grouped by service as any resource, and linked as a group when it is in one. The default Diagram Configuration
  gives them a red border (`diagram.styles.resources.custom`, on a type ending with `::External`).
- A wildcard ending a name can reach resources the pattern itself does not match, since the search climbs to the part
  holding the name.
- When nothing is found, no link is drawn: the permission is listed in the
  [**Unresolved links**](../index.md#resource-definition-panel) tab of the resource, with the reason (not found in the
  snapshot, or no single service, as for the action `*`).
- Long wordings are cut on the diagram; the definition panel gives them in full.

From an entrypoint, the resources of a pattern are drawn with the resource having it, but the walk does not go on from
them. Those of a `Resource: "*"` are not added: it only links what is already drawn.

### 2.3 Containment links

Every resource parent also gives a link from the child to its parent ("part of" / "contains"), unless the two resources
are already linked in either direction. The exceptions are listed in `containmentLinks.exceptions` of
`models/defaults/viewer-diagram-engine-spec.defaults.json`: the account and the regions, drawn as groups. A link to a resource which is not drawn (the
API Gateway resources) is not visible. Links are followed in both directions from an entrypoint, so a walk also goes up
from a child to its parent.

## 3. What the web UI uses them for

| Use                                                                                                                                  | `groups`            | `links`         | Code                               |
| ------------------------------------------------------------------------------------------------------------------------------------ | ------------------- | --------------- | ---------------------------------- |
| Reach resources from the entrypoint (default: the root account; from a resource, one direction at a time)                            | parent → child only | both directions | `lib/diagram-view.ts`              |
| Nest resources in account and region groups                                                                                          | yes (ancestors)     | no              | `lib/diagram-view.ts`, `layout.ts` |
| Collapse members into a root (e.g. API methods into their REST API). Only legacy Diagram Configurations: the YAML format has no rule | yes (descendants)   | re-attached     | `lib/diagram-view.ts`              |
| Draw arrows and their labels                                                                                                         | no                  | yes             | `lib/rule-resolver.ts`             |

Paths are relative to `packages/viewer/src/`. A resource that neither relation reaches from the
entrypoint is not drawn.

## 4. Capabilities a generation specification still needs

| Capability                                           | Cases              |
| ---------------------------------------------------- | ------------------ |
| Filter policy statements by action, to word the link | L11 (wording only) |

Existing: containment from an attribute of the child, also through another resource (P7 to P8, P11, P12), pair matching for L6b, L14, L16 and L18 (`and`, `fields`, `keyLevels`, `candidateExtract`, `candidateFields`), a path filter on the presence of a key
(`Items[S3OriginConfig]`), reading inside a JSON string (L13), attribute holding the target ARN, paths through lists,
suffix removal, chains of references, matching a target attribute with or without extraction, containment from ARN parts
and prefixes.

## 5. Decisions

Taken, for the cases the viewer generates:

- **Where generation runs:** in the viewer. Link rules are in its configuration, the derivation of
  groups and resource parents in its code.
- **Permission or usage (L2):** access arrows derived from IAM read "can access"
  ([DECISIONS.md](https://github.com/cimourdain/ginfra/blob/main/DECISIONS.md) section 1.3).
- **Hidden resources (L4, L5):** record sets are shown (same section).
- **Snapshots:** they hold resources only, no `groups` nor `links` (same document, section 1.3).

Still open:

1. **Many-to-many containment (P10):** done: the tree holds the account only, and attachments are links.
2. **Hidden resources** in general: what happens to the links of a resource the configuration hides.

## 6. Statement-based links: not covered yet

Statement rules (`statementLinks` in the viewer configuration) link the sources named in
`Condition.ArnLike["AWS:SourceArn"]` to the resource holding the policy, labelled `<Effect>-<Actions>`; for wildcards
see [Wildcard permissions](#wildcard-permissions). These cases are to be covered too:

- [ ] Handle `NotAction` and `NotResource` (statements using them are skipped).
- [ ] Handle conditions other than `ArnLike."AWS:SourceArn"` (`ArnEquals`, `StringEquals` on
      `AWS:SourceAccount`, `aws:PrincipalOrgID`, ...).
- [ ] Use the statement `Principal` (and `Sid`) to build links when there is no condition.
- [ ] Apply the component to other policies: IAM policy `statement`, S3 bucket policies, SQS / SNS
      queue and topic policies.
