# Links from AWS permission wildcards: what stays unresolved

The links are built (see "Wildcard permissions" in `docs/en/viewer/aws/groups-and-links.md`). This temporary
document lists what gave no link, and what still gives none on `data/snapshots/obliging-baboon-dev.json`. Account ids are written
`<account>`. Counts are entries of the **Unresolved links** tabs: one per resource, wording and permission, so a
permission read on a policy and on the function using it counts twice.

## Result on this snapshot

127 links to groups or stand-in resources, 45 stand-in resources (red border) in 8 accounts, and **17 unresolved
entries** (it was 234).

| Cause                                            | Entries | State                                                    |
| ------------------------------------------------ | ------- | -------------------------------------------------------- |
| 1. Services which are not collected (ARNs)       | 86      | **resolved**: stand-in resource of the service           |
| 2. Services without resources (`Resource: "*"`)  | 79      | **resolved**: one stand-in resource per service          |
| 3. Another account                               | 52      | **resolved**: stand-in account, region and resource      |
| 4. Resources missing from a collected service    | 16      | unresolved                                               |
| 5. No single service                             | 1       | unresolved                                               |

A stand-in resource has the type `AWS::<Service>::External` and the ARN as its only attribute. It is placed in its
account and region (those of the snapshot are reused, the others are created once), and is grouped by service like any
resource. The default Diagram Configuration gives it a red border.

## 1. Services which are not collected (ARNs): resolved

Each ARN gives a stand-in resource, in the account of the permission and the region of the ARN (else the one of the
resource having the permission).

| Pattern                                                                   | Entries |
| ------------------------------------------------------------------------- | ------- |
| `arn:aws:rds-db:…:dbuser:*/agencies_db_user` (and `_rw`)                  | 36      |
| `arn:aws:logs:*:*:*`, `…:log-group:…:*`                                   | 20      |
| `arn:aws:kms:eu-west-1:<account>:key/<id>`                                | 8       |
| `arn:aws:kms:::key/noble-ucg-dev-features-sotw-bucket` (and `producer-…`) | 8       |
| `arn:aws:events:…:rule/…`, `…:event-bus/default`                          | 5       |
| `arn:aws:wafv2:*:*:*/webacl/*/*` and four others                          | 5       |
| `arn:aws:firehose:…:deliverystream/…`                                     | 3       |
| `arn:aws:ecs:…:cluster/glouthon`                                          | 1       |

The `rds-db` ARNs would be better read as a permission on the RDS databases, and the `kms:::key/noble-…` ones name a
bucket in a key ARN, likely a mistake in the policy: both are only drawn as they are written.

## 2. Services without resources (`Resource: "*"`): resolved

One stand-in resource per service and permission owner, `arn:aws:<service>:<region>:<account>:*`; the link is worded
with the actions.

| Actions                                | Entries |
| -------------------------------------- | ------- |
| `sts:GetCallerIdentity`                | 69      |
| `cloudwatch:PutMetricData`             | 4       |
| `glue:GetTableVersions`                | 2       |
| `airflow`, `ecr`, `ecs`, `ssmmessages` | 4       |

## 3. Another account: resolved

Each ARN gives a stand-in account (and region when the ARN has one) holding a stand-in resource; the ARNs of one account
and region share them.

| Pattern                                                                | Entries |
| ---------------------------------------------------------------------- | ------- |
| `arn:aws:execute-api:…:<account>:eqgbsmmsog/*` and `ac6yerc5h5/*`      | 28      |
| `arn:aws:kms:…:<account>:key/…`                                        | 8       |
| `arn:aws:secretsmanager:…:<account>:secret:cloud_image_salt-…`         | 8       |
| `arn:aws:lambda:…:<account>:function:store-security-control-results-*` | 4       |
| `arn:aws:events:…` event bus, `arn:aws:kinesis:…` stream               | 4       |

## 4. Resources missing from a collected service

`arn:aws:s3:::noble-ucg-dev-features-sotw-bucket` and `producer-intermediary-profile--bucket--dev`, with and
without `/*` (16 entries): these buckets are not in the snapshot.

`arn:aws:s3:::obliging-baboon-dev-stats/*`, which an earlier version of this document listed as missing, **is** in the
snapshot: it was already linked, and still is.

## 5. No single service

One statement allows the action `*` on `Resource: "*"`. Linking it would draw a link to every service.

## Never read, so not listed either

- `Deny` statements, `NotAction` and `NotResource`.
- Conditions other than `ArnLike."AWS:SourceArn"` (`ArnEquals`, `aws:SourceArn` in lower case, `PrincipalArn`…).
- Resource policies of queues, topics, buckets and roles: only those of Lambda functions are read.

## Links to check

These follow the rules, but say more than the permission does:

| Permission                                  | Link drawn                         | Why                                                        |
| ------------------------------------------- | ---------------------------------- | ---------------------------------------------------------- |
| `role/aws-elasticbeanstalk-*-role`          | to all 79 roles                    | a wildcard ending a name climbs to `role/`                 |
| `policy/AWSElasticBeanstalk*`               | to 60 policies                     | same                                                       |
| `secret:datadog/default/api-key-*`          | covers `api-key` **and** `app-key` | the search starts at `secret:datadog/default/`             |
| `1euz0n63ia/*/GET/adzones/geoRef/*`         | to all methods of the API          | what follows the first wildcard is not compared            |

Filtering the resources found with the whole pattern would remove the first three; it needs a decision, as secret
ARNs end with random characters.
