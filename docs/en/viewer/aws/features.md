# AWS features

The features of the viewer which are specific to AWS. Each use case gives what it is, what the viewer draws, and a
demo [snapshot](../../snapshots/) to open in it. The demos are minimal: one account, one region and a few resources,
with a policy (or a function) holding the permission.

The demos are in [`data/snapshots/`](https://github.com/cimourdain/ginfra/tree/main/data/snapshots), where the viewer
lists them, each with a description under its name (and in **Details**). The Diagram Configuration `examples-default` is applied to them by
[`data/viewer/app-settings/aws-showcase.json`](https://github.com/cimourdain/ginfra/blob/main/data/viewer/app-settings/aws-showcase.json): it draws every link, and gives the stand-in accounts, regions and resources a red style. How the links are built is described in [Groups and links](groups-and-links.md#wildcard-permissions).

## Wildcards

A permission which does not name a resource by its ARN: an ARN with a wildcard, `Resource: "*"`, or an ARN which is not
in the snapshot. It is read from the policies (attached to a role, and so reaching the functions using it) and from the
resource policies of the functions.

### API methods allowed by a source

**Description.** A function allows a source with `Condition.ArnLike."AWS:SourceArn"` set to
`arn:aws:execute-api:eu-west-1:<account>:orders/*/*`: any method of the API `orders`, whatever the stage and path.

**Expected result.** One link from the group holding the methods of the API to the function, worded
`Allow-lambda:InvokeFunction` on the function and `orders/*/*` on the group.

**Demo.** [`link-wildcard-api-methods.json`](https://github.com/cimourdain/ginfra/blob/main/data/snapshots/link-wildcard-api-methods.json)

### Name ending with a wildcard

**Description.** A policy allows `…:secret:shop/orders/api-*`. The search starts under `secret:shop/orders/`, the part
before the name.

**Expected result.** One link from the policy ("grants access to") to the group holding the secrets of that prefix
(`api-key-…` and `api-token-…`), with `secret:shop/orders/api-*` written at the group end. The group is the smallest
one holding both secrets, here the `secretsmanager` group, which holds the third secret too.

**Demo.** [`link-wildcard-name-suffix.json`](https://github.com/cimourdain/ginfra/blob/main/data/snapshots/link-wildcard-name-suffix.json)

### Wildcard which climbs to the service

**Description.** A policy allows `…:secret:gone/key-*`, and nothing is under `secret:gone/`. The search climbs, part by
part, up to the whole service.

**Expected result.** One link to the group of every secret: the link says more than the permission does. It is the
known case of [links to check](groups-and-links.md#wildcard-permissions).

**Demo.** [`link-wildcard-name-climbs.json`](https://github.com/cimourdain/ginfra/blob/main/data/snapshots/link-wildcard-name-climbs.json)

### Objects of a bucket

**Description.** A policy allows `arn:aws:s3:::reports/2026/*`: objects, which are not resources of the snapshot.

**Expected result.** An ordinary link from the policy to the bucket `reports` ("grants access to"), and none to the
other bucket.

**Demo.** [`link-wildcard-bucket-objects.json`](https://github.com/cimourdain/ginfra/blob/main/data/snapshots/link-wildcard-bucket-objects.json)

### Versions of a function

**Description.** A policy allows two ARNs: `…:function:create-order:2`, a version of a function which has the versions
`1`, `2` and `3`, and `…:function:ship-order:*`, any version of a function which has only one defined (`1`). A third
function, `audit`, is not named.

**Expected result.** An ordinary link from the policy to `create-order:2`, and none to the other versions. `ship-order:*`
finds one resource only, `ship-order:1`: it is an ordinary link to it too, not to a group.

**Demo.** [`link-wildcard-single-resource.json`](https://github.com/cimourdain/ginfra/blob/main/data/snapshots/link-wildcard-single-resource.json)

### Any account and region

**Description.** A policy allows `arn:aws:sqs:*:*:orders-new`. A wildcard account or region matches the account of the
policy, in every region. The account has a queue `orders-new` in `eu-west-1` and another in `us-east-1`, and two other
queues.

**Expected result.** One link from the policy to each region's group holding the queue `orders-new` (the regions are
apart, so the link is not drawn to a group holding both), worded `orders-new` at the group end. The other queues are
not linked.

**Demo.** [`link-wildcard-any-region-account.json`](https://github.com/cimourdain/ginfra/blob/main/data/snapshots/link-wildcard-any-region-account.json)

### `Resource: "*"`

**Description.** A policy allows the actions `secretsmanager:GetSecretValue` and `secretsmanager:ListSecrets` on
`"*"`: every resource of the services of the actions.

**Expected result.** One link from the policy to the group of the secrets, worded with the actions. The queue is not
linked. The link only joins what is already drawn: the secrets are not added to the diagram by it.

**Demo.** [`link-wildcard-all-resources.json`](https://github.com/cimourdain/ginfra/blob/main/data/snapshots/link-wildcard-all-resources.json)

### Permission reached through a role

**Description.** A function assumes a role, which has a policy allowing `…:secret:shop/*`.

**Expected result.** The links function → role ("Assumes") and role → policy ("Permission"), and two links to the group
of the secrets of `shop/`: one from the policy ("grants access to") and one from the function ("can access").

**Demo.** [`link-wildcard-through-role.json`](https://github.com/cimourdain/ginfra/blob/main/data/snapshots/link-wildcard-through-role.json)

### Another account

**Description.** A policy names resources of accounts which are not in the snapshot: functions, a key and a role of
`222222222222`, a secret and a role of `333333333333`.

**Expected result.** The viewer creates a **stand-in** account for each, with its region when the ARN has one, holding a
stand-in resource named by the ARN path, whose only attribute is the ARN. The ARNs of one account and region share
them: the two functions are together. The policy has an ordinary link to each. The stand-in resources have a **red
border** (type `AWS::<Service>::External`, style in the [Diagram Configuration](../configuration.md)), and the icon of
their service when it has one.

**Demo.** [`link-another-account.json`](https://github.com/cimourdain/ginfra/blob/main/data/snapshots/link-another-account.json)

### Services which are not collected: ARNs

**Description.** A policy names resources of services the inspector does not collect: a `kms` key, a `logs` ARN with
wildcards, an `events` rule, an `rds-db` user.

**Expected result.** A red-bordered stand-in resource for each ARN, in the account of the policy, in the region of the
ARN (a wildcard region leaves it directly under the account), and an ordinary link from the policy.

**Demo.** [`link-uncollected-arn.json`](https://github.com/cimourdain/ginfra/blob/main/data/snapshots/link-uncollected-arn.json)

### Services which are not collected: `Resource: "*"`

**Description.** A policy allows `glue:GetTableVersions`, `cloudwatch:PutMetricData` and `sts:GetCallerIdentity` on
`"*"`.

**Expected result.** One red-bordered stand-in resource per service (`glue`, `cloudwatch`, `sts`), each in the group of
its service, and one link from the policy to each group, worded with the actions.

**Demo.** [`link-wildcard-uncollected-all.json`](https://github.com/cimourdain/ginfra/blob/main/data/snapshots/link-wildcard-uncollected-all.json)

### Unsupported permissions

**Description.** What gives no link:

- a resource missing from a collected service: a bucket (with and without `/*`) and an API which are not in the
  snapshot;
- the action `*` on `"*"`, which names no single service;
- never read: `Deny` statements, `NotAction`, `NotResource`, a condition other than `ArnLike."AWS:SourceArn"`
  (`ArnEquals`, `aws:SourceArn` in lower case), and the resource policy of a queue.

**Expected result.** No link. The first two are listed in the **Unresolved links** tab of the policy, with the reason
(`not found in the snapshot`, `names no single service`). The ones never read are not listed anywhere.

**Demo.** [`link-unresolved.json`](https://github.com/cimourdain/ginfra/blob/main/data/snapshots/link-unresolved.json)
