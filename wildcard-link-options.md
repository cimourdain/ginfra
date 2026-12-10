# Links from AWS permission wildcards: what stays unresolved

The links are built (see "Wildcard permissions" in `docs/en/viewer/aws/groups-and-links.md`). This temporary
document lists what still gives no link on `data/snapshots/obliging-baboon-dev.json`. Account ids are written
`<account>`. Counts are entries of the **Unresolved links** tabs: one per resource, wording and permission, so a
permission read on a policy and on the function using it counts twice.

## Result on this snapshot

48 links to groups (21 of them from `Resource: "*"`) and 234 unresolved entries.

| Cause                                            | Entries |
| ------------------------------------------------ | ------- |
| 1. Services which are not collected (ARNs)       | 86      |
| 2. Services without resources (`Resource: "*"`)  | 79      |
| 3. Another account                               | 52      |
| 4. Resources missing from a collected service    | 16      |
| 5. No single service                             | 1       |

## 1. Services which are not collected (ARNs)

| Pattern                                                                  | Entries | Could be resolved by                               |
| ------------------------------------------------------------------------ | ------- | -------------------------------------------------- |
| `arn:aws:rds-db:…:dbuser:*/agencies_db_user` (and `_rw`)                 | 36      | reading it as a permission on the RDS databases    |
| `arn:aws:logs:*:*:*`, `…:log-group:…:*`                                  | 20      | collecting log groups                              |
| `arn:aws:kms:eu-west-1:<account>:key/<id>`                               | 8       | collecting KMS keys                                |
| `arn:aws:kms:::key/noble-ucg-dev-features-sotw-bucket` (and `producer-…`) | 8      | nothing: a bucket name in a key ARN, likely a mistake in the policy |
| `arn:aws:events:…:rule/…`, `…:event-bus/default`                         | 5       | collecting EventBridge                             |
| `arn:aws:wafv2:*:*:*/webacl/*/*` and four others                         | 5       | collecting WAF                                     |
| `arn:aws:firehose:…:deliverystream/…`                                    | 3       | collecting Firehose                                |
| `arn:aws:ecs:…:cluster/glouthon`                                         | 1       | collecting ECS                                     |

## 2. Services without resources (`Resource: "*"`)

| Actions                  | Entries | Note                                                  |
| ------------------------ | ------- | ----------------------------------------------------- |
| `sts:GetCallerIdentity`  | 69      | about no resource: could be hidden                    |
| `cloudwatch:PutMetricData` | 4     | about no resource: could be hidden                    |
| `glue:GetTableVersions`  | 2       | not collected                                         |
| `airflow`, `ecr`, `ecs`, `ssmmessages` | 4 | not collected                                  |

## 3. Another account

Now linked to a stand-in account, region and resource (the ARN as only attribute), shared by the ARNs of the same account and region. Not unresolved anymore.

| Pattern                                                          | Entries |
| ---------------------------------------------------------------- | ------- |
| `arn:aws:execute-api:…:<account>:eqgbsmmsog/*` and `ac6yerc5h5/*` | 28     |
| `arn:aws:kms:…:<account>:key/…`                                  | 8       |
| `arn:aws:secretsmanager:…:<account>:secret:cloud_image_salt-…`   | 8       |
| `arn:aws:lambda:…:<account>:function:store-security-control-results-*` | 4 |
| `arn:aws:events:…` event bus, `arn:aws:kinesis:…` stream         | 4       |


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
