# Inspector: what is done to each AWS response

The inspector (`packages/inspector`) calls the AWS SDK and turns the answers into the resources of a
snapshot, in the format of [`data/snapshots/aws-showcase.json`](https://github.com/cimourdain/ginfra/blob/main/data/snapshots/aws-showcase.json). This document
lists, for each service, **the commands called, how a response becomes a resource, and what is dropped or
added**. It is the reference when a rule of the viewer needs an attribute: the attribute comes from here.

> **Keep it in step with the code.** Whoever changes a collector (`src/aws/collectors/`) changes its section
> here in the same commit. A test (`src/aws/doc.test.ts`) fails when a collector or a command it calls is
> missing from this document.

- [1. Pipeline](#1-pipeline)
- [2. Rules shared by every collector](#2-rules-shared-by-every-collector)
- [3. Account and regions](#3-account-and-regions)
- [4. Collectors](#4-collectors)
- [5. Not collected](#5-not-collected)
- [6. Running it](#6-running-it)

## 1. Pipeline

```
config ─▶ STS identity ─▶ collectors (per region, then global) ─▶ tag filter ─▶ expand ─▶ unsupported ─▶ result
```

1. **Configuration** (section 6): AWS profile, region, additional regions, tag filters.
2. **Identity**: `GetCallerIdentity` gives the account id.
3. **Collectors** list every resource of their type in the account, with its tags. A resource found is a
   _candidate_: not yet in the snapshot.
4. **Selection** keeps the candidates that pass the tag filters, and what goes with them (section 2).
5. **Expansion** completes the kept resources (policies, details) and finds their children. It only runs
   for the kept resources, which is what keeps a scan to a few hundred calls instead of thousands.
6. **Result**: the account, the regions with a kept resource, and the kept resources, sorted by type and
   ARN. It holds no relationships: the viewer derives the groups and links from the attributes and the
   ARNs ([groups-and-links.md](../../viewer/aws/groups-and-links.md)). Beside the resources,
   `unsupported` lists those no collector fetches ([section 5](#5-not-collected)).

A collector that fails (access denied, service missing in a region) is reported as a warning and skipped; the
scan goes on.

## 2. Rules shared by every collector

**Tags.** The tag filters of the inspection (`filters.tags`, e.g. `managed=terraform`) are all required: a
resource is kept when each key exists, with the value when one is given. With `filters.anyOf`, it must also
have all the tags of one of the alternatives (see [AWS configuration](./configuration.md)). Tags are read where the service
gives them, not from the Resource Groups Tagging API, which does not know some resource types (IAM roles
among them). The kept resource has them in `metadata.tags`.

| Rule         | Meaning                                                                                                                                                                                            |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Own tags** | The resource passes the filters by its own tags.                                                                                                                                                   |
| **Inherits** | Children carry no tags: they are kept when their parent is, with its tags (methods, stages, record sets, instances of a cluster, subscriptions...). A DB instance also passes by its own tags.     |
| **Pullable** | Network resources (VPC, subnets, security groups, VPC endpoints, load balancers, DB subnet groups) are often untagged. They are kept, tagged or not, when a kept resource refers to them (`refs`). |
| **Expand**   | Details read only for kept resources.                                                                                                                                                              |

**Every resource** has:

| Field           | Value                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------------------- |
| `id`, `arn`     | The ARN (the same value). Where the service gives no ARN, it is built as the console does (stated in each section). |
| `type`          | The CloudFormation type (`AWS::Lambda::Function`...).                                                               |
| `name`          | The name the diagram shows: the service's name for the resource, else the `Name` tag, else the id.                  |
| `attributes`    | The SDK structure, as returned (below), plus `accountId` and, for regional resources, `region`.                     |
| `metadata.tags` | The tags, as a `key → value` map.                                                                                   |

**Post-processing applied to every response** (`plain` in `src/aws/util.ts`):

- `$metadata` is removed;
- dates become ISO strings (`2025-02-20T15:08:23.000Z`);
- `undefined` fields are dropped (JSON round trip);
- `Tags` / `TagList` / `TagSet` are removed from the attributes: they go to `metadata.tags`;
- `accountId` is added to every resource, and `region` to the regional ones. Global resources (S3 buckets,
  hosted zones and records, CloudFront, IAM) have no `region`: the viewer draws them under their account, not
  in a region.

Attribute names are those of the SDK output (`PascalCase`), except where a section says otherwise; the rules
of [`models/defaults/viewer-diagram-engine-spec.defaults.json`](https://github.com/cimourdain/ginfra/blob/main/models/defaults/viewer-diagram-engine-spec.defaults.json) read them.

## 3. Account and regions

| Resource                                                               | Built from                                                                                                                                             |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Account, type `account`, ARN `arn:aws:iam::<id>:root`                  | STS `GetCallerIdentity` (`Account`). Name: the account alias (IAM `ListAccountAliases`), else the inspection name. `attributes: {accountId}`. No tags. |
| Region, type `aws:region`, ARN `arn:aws:account::<id>:region/<region>` | One per region that has a kept regional resource. `attributes: {regionId, accountId, region}`. No tags.                                                |

## 4. Collectors

Each section: **commands** → **resource** (ARN, name, attributes) → **children / references**.

### `ec2` (regional)

| Commands                                                                                                         | Notes                                |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `DescribeVpcs`, `DescribeSubnets`, `DescribeSecurityGroups`, `DescribeVpcEndpoints`, `DescribeNetworkInterfaces` | Whole region, no filter in the call. |

- **VPC** `AWS::EC2::VPC`: ARN `arn:aws:ec2:<region>:<account>:vpc/<VpcId>`; attributes = the `Vpc`; name =
  `Name` tag or `VpcId`. Pullable.
- **Subnet** `AWS::EC2::Subnet`: ARN = `SubnetArn`; attributes = the `Subnet`. Refers to its VPC. Pullable.
- **Security group** `AWS::EC2::SecurityGroup`: ARN `…:security-group/<GroupId>`; attributes = the
  `SecurityGroup` plus `SecurityGroupArn` (the ARN); name = `GroupName`. Refers to its VPC. Pullable.
- **VPC endpoint** `AWS::EC2::VPCEndpoint`: ARN `…:vpc-endpoint/<VpcEndpointId>`; attributes = the
  `VpcEndpoint` **without** `PolicyDocument`, `DnsEntries`, `DnsOptions` (long, unread). Refers to its VPC,
  subnets and security groups. Pullable.
- **Network interface** `AWS::EC2::NetworkInterface`: ARN `…:network-interface/<id>`. Read in the _expansion_ of
  a kept VPC endpoint (`DescribeNetworkInterfaces` with `NetworkInterfaceIds`), inherits from it; attributes
  = the `NetworkInterface` **without** `TagSet`, `Association`, `Attachment`. Refers to its subnet.

### `elb` (regional)

| Commands                                                                                                   |
| ---------------------------------------------------------------------------------------------------------- |
| `DescribeLoadBalancers`, `DescribeTargetGroups`, `DescribeTags` (20 ARNs per call), `DescribeTargetHealth` |

- **Load balancer** `AWS::ElasticLoadBalancingV2::LoadBalancer`: ARN = `LoadBalancerArn`; name =
  `LoadBalancerName`; attributes = the `LoadBalancer` **without** `CustomerOwnedIpv4Pool`,
  `EnablePrefixForIpv6SourceNat`. Tags from `DescribeTags`. Refers to its VPC, the subnets of its
  `AvailabilityZones` and its `SecurityGroups`. Pullable.
- **Target group** `AWS::ElasticLoadBalancingV2::TargetGroup`: ARN = `TargetGroupArn`; attributes = the
  `TargetGroup`. Expansion: `DescribeTargetHealth` → **`TargetHealthDescriptions`** (the targets, with the
  address in `Target.Id`, which the viewer compares with the `PrivateIpAddress` of network interfaces).
  Refers to its VPC and `LoadBalancerArns` (so a kept target group brings its load balancer; not the reverse).

### `rds` (regional)

| Commands                                                              |
| --------------------------------------------------------------------- |
| `DescribeDBClusters`, `DescribeDBInstances`, `DescribeDBSubnetGroups` |

- **Cluster** `AWS::RDS::DBCluster`: ARN = `DBClusterArn`; name = `DBClusterIdentifier`; attributes = the
  `DBCluster` without `TagList`. Tags: `TagList`. Refers to its DB subnet group (looked up by name) and its
  `VpcSecurityGroups`.
- **Instance** `AWS::RDS::DBInstance`: ARN = `DBInstanceArn`; attributes = the `DBInstance` without `TagList`.
  Inherits from its cluster (`DBClusterIdentifier`), or passes by its own tags.
- **DB subnet group** `AWS::RDS::DBSubnetGroup`: ARN = `DBSubnetGroupArn`; attributes = the `DBSubnetGroup`.
  No tags in the response: pullable only (kept with the cluster that uses it). Refers to its VPC and subnets.

### `lambda` (regional)

| Commands                                                   |
| ---------------------------------------------------------- |
| `ListFunctions`, `GetFunction` (for the tags), `GetPolicy` |

- **Function** `AWS::Lambda::Function`: ARN = `FunctionArn`; name = `FunctionName`. The `region` attribute is
  the region **of the ARN** (a Lambda@Edge function lives in `us-east-1`). Tags: `Tags` of `GetFunction`
  (one call per function).
- **Attributes, lower case** (the names the viewer reads, as in the showcase): `runtime`, `handler`,
  `memorySize`, `timeout`, `role` (the `Role` ARN), `description` (when not empty), `lastModified`,
  `architectures`, `packageType`.
- **`policy`** (expansion): `GetPolicy` → `{ "Policy": <the policy parsed from its JSON string> }`, the
  shape `statementLinks` reads (`policy.Policy.Statement`). A function without a resource policy
  (`ResourceNotFoundException`) has no `policy`.
- **`vpcConfig`** (functions in a VPC only): `VpcId`, `SubnetIds` and `SecurityGroupIds` of `VpcConfig`.
- Refers to its role, its VPC and its security groups.

### `apigateway` (regional)

| Commands                                                                                                                                                                                                         |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GetRestApis`, `GetStages`, `GetDeployment` (`embed=apisummary`), `GetAuthorizers`, `GetResources` (`embed=methods`), `GetDomainNames`, `GetBasePathMappings`, `GetApiKeys`, `GetUsagePlans`, `GetUsagePlanKeys` |

Tags: the `tags` field of the REST API, domain name, API key and usage plan. Everything below an API
inherits its tags. ARNs are `arn:aws:apigateway:<region>::/…`.

- **REST API** `AWS::ApiGateway::RestApi`, `/restapis/<id>`: attributes = the `RestApi` without `tags`
  (including `endpointConfiguration`, with the `vpcEndpointIds` of a private API, and `policy`). Refers to
  those VPC endpoints.
- **Stage** `/restapis/<id>/stages/<name>`: attributes = the `Stage` without `tags` and `methodSettings`, plus
  **`invokeUrl`** `https://<id>.execute-api.<region>.amazonaws.com/<stage>`.
- **Deployment** `/restapis/<id>/deployments/<deploymentId>`: **only those a stage uses** (an API has one
  deployment per release). Attributes = the `Deployment` with `apiSummary` (path → method → settings), plus
  **`restApiId`** (not returned by `GetDeployment`).
- **Authorizer** `/restapis/<id>/authorizers/<authorizerId>`: attributes = the `Authorizer`.
- **Resource** `/restapis/<id>/resources/<resourceId>`: attributes `id`, `parentId`, `pathPart`, `path`; name
  = the path. The viewer hides them.
- **Method** `/restapis/<id>/resources/<resourceId>/methods/<METHOD>`: from the `resourceMethods` embedded in
  `GetResources`. Attributes = the `Method` **without** `methodResponses` and without
  `methodIntegration.integrationResponses`, plus `httpMethod` (the map key), **`restApiId`** and **`path`**
  (neither is returned with a method). Name `GET /orders`. The Lambda an integration calls is in
  `methodIntegration.uri`.
- **Domain name** `AWS::ApiGateway::DomainName`: ARN = `domainNameArn`; attributes = the `DomainName` without
  `tags`. Expansion: **base path mappings** (`GetBasePathMappings`, passing `domainNameId`), ARN
  `<domain ARN>/basepathmappings/<basePath>`, attributes `domainName`, `domainNameId`, `basePath`,
  `restApiId`, `stage`; inherit from the domain.
- **API key** `/apikeys/<id>`: attributes = the `ApiKey` without `tags` (the value is never requested:
  `includeValues=false`).
- **Usage plan** `/usageplans/<id>`: attributes = the `UsagePlan` without `tags`, plus **`usagePlanKeys`**
  (expansion, `GetUsagePlanKeys`: the ids of its keys).

### `sqs` (regional)

| Commands                                                    |
| ----------------------------------------------------------- |
| `ListQueues`, `GetQueueAttributes` (`All`), `ListQueueTags` |

- **Queue** `AWS::SQS::Queue`: ARN = the `QueueArn` attribute; name = last segment of the queue URL;
  attributes = the `Attributes` map as returned (**values are strings**: `"30"`, `"true"`), including
  `RedrivePolicy` (a JSON string, read as such by the viewer). Tags: `ListQueueTags`.

### `sns` (regional)

| Commands                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------ |
| `ListTopics`, `ListTagsForResource`, `GetTopicAttributes`, `ListSubscriptionsByTopic`, `GetSubscriptionAttributes` |

- **Topic** `AWS::SNS::Topic`: ARN = `TopicArn`; name = last segment. Tags: `ListTagsForResource`.
  Expansion: attributes = the `Attributes` map of `GetTopicAttributes` (strings; `Policy` and the delivery
  policies stay JSON strings).
- **Subscription** `AWS::SNS::Subscription`: from `ListSubscriptionsByTopic` (inherits from the topic).
  Subscriptions in `PendingConfirmation` have no ARN and are skipped. Attributes: `SubscriptionArn`, `Owner`,
  `Protocol`, `Endpoint`, `TopicArn`, plus the `Attributes` of `GetSubscriptionAttributes` **without**
  `DeliveryPolicy`, `EffectiveDeliveryPolicy`, `FilterPolicy`. Name `<topic> → <last segment of Endpoint>`.

### `secretsmanager` (regional)

| Commands      |
| ------------- |
| `ListSecrets` |

- **Secret** `AWS::SecretsManager::Secret`: ARN = `ARN` (with the random suffix); name = `Name`. Tags: `Tags`.
  Attributes (lower case, as in the showcase): `description`, `rotationEnabled` (`false` when absent),
  `kmsKeyId`, `createdDate`, `lastChangedDate`. **Values are never read.**

### `s3` (global)

| Commands                                                  |
| --------------------------------------------------------- |
| `ListBuckets`, `GetBucketTagging`, `GetPublicAccessBlock` |

- **Bucket** `AWS::S3::Bucket`: ARN `arn:aws:s3:::<name>`. **No `region` attribute** (a bucket is drawn under
  the account); its region is `BucketRegion`. Tags: `GetBucketTagging` (`NoSuchTagSet` = no tags). Attributes
  (lower case): `creationDate`, `BucketRegion`, and, in the expansion, **`publicAccessBlock`** = `true` when
  the four settings of `GetPublicAccessBlock` are on (`false` when there is no configuration).

### `route53` (global)

| Commands                                                                          |
| --------------------------------------------------------------------------------- |
| `ListHostedZones`, `ListTagsForResource` (`hostedzone`), `ListResourceRecordSets` |

- **Hosted zone** `AWS::Route53::HostedZone`: ARN `arn:aws:route53:::hostedzone/<id>` (the `/hostedzone/`
  prefix of the id removed); name = zone name without the trailing dot. Attributes (lower case): `name` (with
  the dot), `privateZone`, `recordSetCount`, `comment`.
- **Record set** `AWS::Route53::RecordSet`: expansion of a kept zone, inherits from it. ARN
  `<zone ARN>/recordset/<name>/<type>`, plus `/<SetIdentifier>` for weighted / latency records. **`NS` and
  `SOA` records are skipped.** Attributes: the record with `Name` → `name` and `Type` → `type` (so `AliasTarget`,
  `TTL`, `ResourceRecords`... keep the SDK names). Name without the trailing dot.

### `cloudfront` (global)

| Commands                                                      |
| ------------------------------------------------------------- |
| `ListDistributions`, `ListTagsForResource`, `GetDistribution` |

- **Distribution** `AWS::CloudFront::Distribution`: ARN = `ARN`; name = `Comment`, else the first alias, else the
  id. Tags: `ListTagsForResource`. Attributes: the `Distribution` of `GetDistribution` (`Id`, `ARN`, `Status`,
  `DomainName`, `DistributionConfig` with its origins...), read in the expansion.

### `iamRoles` and `iamPolicies` (global)

| Commands                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ListRoles`, `ListRoleTags`, `ListAttachedRolePolicies`, `ListPolicies` (scope `Local`), `ListPolicyTags`, `ListEntitiesForPolicy`, `GetPolicyVersion`, `ListAccountAliases` |

- **Role** `AWS::IAM::Role`: ARN = `Arn`; name = `RoleName`. Attributes = the `Role` **without**
  `RoleLastUsed`, with **`AssumeRolePolicyDocument` decoded** (IAM returns it URL-encoded; it becomes an
  object). Tags: `ListRoleTags`. Expansion: **`AttachedPolicies`** = `[{PolicyName, PolicyArn}]` from
  `ListAttachedRolePolicies` (the AWS managed ones are included: their ARN has no resource in the snapshot, so
  the viewer drops the link). Inline policies are not read.
- **Managed policy** `AWS::IAM::ManagedPolicy`: **customer managed only** (`Scope: Local`). ARN = `Arn`; name =
  `PolicyName`. Attributes = the `Policy` (`AttachmentCount`, `DefaultVersionId`...). Tags: `ListPolicyTags`.
  Expansion: **`PolicyRoles`**, **`PolicyGroups`**, **`PolicyUsers`** from `ListEntitiesForPolicy`, and
  **`Document`** = the default version of `GetPolicyVersion`, decoded. The viewer reads
  `Document.Statement.Resource` to link a policy to what it grants access to.

## 5. Not collected

### `unsupported`

The collectors only know their own types. To tell what the snapshot misses, the Resource Groups Tagging API
is asked for the resources having `filters.tags` (`GetResources`, in each scanned region, and in `us-east-1`
for the global services). `filters.anyOf` is then applied to the answer. A resource whose kind no collector
fetches is added to `result.unsupported` (`src/aws/unsupported.ts`, where a new collector declares its
kinds):

```json
{
  "id": "arn:aws:dynamodb:eu-west-1:123456789012:table/orders",
  "arn": "arn:aws:dynamodb:eu-west-1:123456789012:table/orders",
  "type": "dynamodb:table",
  "metadata": { "tags": { "managed": "terraform" } }
}
```

`type` is `<service>:<resource type>` as read from the ARN, not a CloudFormation type. Limits of the API:

- a resource which never had a tag is not listed, even without tag filters;
- some resource types are unknown to it (IAM users and groups among them);
- children are listed only when they are tagged themselves: nothing is inherited.

A region which cannot be read is reported as a warning, and the list lacks its resources.

### Left out on purpose

| What                                                     | Why                                                                       |
| -------------------------------------------------------- | ------------------------------------------------------------------------- |
| ECS clusters and services                                | Not in the showcase and read by no rule.                                  |
| Listeners and rules of load balancers                    | The target group is linked to its balancer directly (`LoadBalancerArns`). |
| Inline IAM policies, AWS managed policies, users, groups | Not part of the diagram.                                                  |
| Route 53 `NS` and `SOA` records                          | Present in every zone, read by nothing.                                   |
| API Gateway v2 (HTTP / WebSocket APIs)                   | Only the REST API format is modelled.                                     |
| Lambda event source mappings, layers                     | No rule reads them yet.                                                   |

## 6. Running it

```bash
make inspect INSPECTION=my-inspection OUTPUT=data/snapshots/dev.json
# or: cd packages/inspector && npm run dev -- scan -i my-inspection -o ../../snapshots/dev.json
```

The inspections are in [`models/defaults/inspector-config.defaults.aws.json`](https://github.com/cimourdain/ginfra/blob/main/models/defaults/inspector-config.defaults.aws.json) (every
`models/defaults/inspector-config.defaults*` file is read, then `--config-files-paths`, then `INSPECTOR_SPECS_OVERRIDES`):

```json
{
  "cloudProvidersInspections": {
    "aws": {
      "my-inspection": {
        "awsClient": {
          "region": "eu-west-1",
          "profile": "my-profile",
          "additionalRegions": ["us-east-1"]
        },
        "filters": { "tags": { "managed": "terraform" } }
      }
    }
  }
}
```

| Field                         | Meaning                                                                             |
| ----------------------------- | ----------------------------------------------------------------------------------- |
| `awsClient.profile`           | Named profile of the shared AWS configuration (sets `AWS_PROFILE`).                 |
| `awsClient.region`            | Region of the regional collectors, and endpoint of the global services.             |
| `awsClient.additionalRegions` | Other regions to scan with the regional collectors (`us-east-1` for Lambda@Edge).   |
| `filters.tags`                | Tag filters, all required: `{key}` or `{key, value}`. `-t Key=Value` replaces them. |

Read access is enough. The calls above are all `List*`, `Describe*` or `Get*`; no secret value, API key value
or object is read.

The snapshot written has the shape of the showcase (`version`, `name`, `generatedAt`, then
`"Amazon Web Services": { "<inspection>": { config, result } }`). Load it in the viewer like the showcase.
