# Links from AWS permission wildcards: the three options

Measured by running the viewer's processing on `data/snapshots/obliging-baboon-dev.json`
(478 resources, **801 links today**). Account ids are written `<account>`.

## Summary

| Option | What it reads | Extra links on this snapshot | Risk | My advice |
| --- | --- | --- | --- | --- |
| 1. Lambda source ARNs | Who a function's resource policy lets invoke it | 1 to about 270, depending on the link origin | Shows permissions that no route uses | Do it, as variant **C** |
| 2. Partial IAM resources | `Resource` patterns such as `…:secret:name-*` | 2 | Low | Do it |
| 3. `Resource: "*"` | Statements allowing everything | 748 (almost doubles the diagram) | Noise | Don't |

**Corrections to what I said in my question.** Option 1 mostly repeats what is already drawn: 22 of the
24 statements concern an API whose methods already route to the function. Option 2 adds 2 links, not 1.

## What gives a link today

| Source | Example | Link |
| --- | --- | --- |
| API method integration | `GET /pong` integrates `BFFPing` | `GET /pong` **routes to** `BFFPing` |
| IAM policy, exact ARN (a trailing `/*` is ignored) | `Resource: arn:aws:s3:::my-bucket/*` | policy **grants access to** `my-bucket` |
| Same, through a function's role | | function **can access** `my-bucket` |
| Resource policy, exact `AWS:SourceArn` | a topic ARN | source **Allow-…** holder |

Any other `*` or `?` gives no link.

---

## Option 1: Lambda source ARNs (API Gateway → Lambda)

A function's resource policy names the caller as `arn:aws:execute-api:<region>:<account>:<api>/<stage>/<verb>/<path>`.

### Example 1a: the permission repeats a route

`BFFPing` allows the API `k9xllt0nn6` (AITSBFFPublicRestAPI, 14 methods):

```json
{
  "Effect": "Allow",
  "Principal": { "Service": "apigateway.amazonaws.com" },
  "Action": "lambda:InvokeFunction",
  "Condition": { "ArnLike": { "AWS:SourceArn": "arn:aws:execute-api:eu-west-1:<account>:k9xllt0nn6/*/*" } }
}
```

Already drawn: `GET /pong` **routes to** `BFFPing`.

`/*/*` means *any* of the 14 methods **may** invoke it. Only `GET /pong` actually does.

### Example 1b: the permission is not used by any route

`GetAdzoneDetails` allows the API `1euz0n63ia` (Tucana):

```
arn:aws:execute-api:eu-west-1:<account>:1euz0n63ia/*/GET/adzones/geoRef/*
```

The three methods matching it all route to **another** function:

| Method | Routes to |
| --- | --- |
| `GET /adzones/geoRef/glouthonId/{glouthonId}` | `TucanaAPIGetAdzoneDetails` |
| `GET /adzones/geoRef/adzones/{x}/{y}/{z}` | `TucanaAPIGetAdzoneDetails` |
| `GET /adzones/geoRef/geoId/{geoId}` | `TucanaAPIGetAdzoneDetails` |

So this looks like a leftover permission (from an earlier version or a renamed function). It is the one
thing this option reveals that the diagram does not show today.

### Where should the link start? (your second question)

| Variant | Rule | Extra links | On example 1a | On example 1b |
| --- | --- | --- | --- | --- |
| **A. Matching methods** | Every method matching verb and path | About 270 | 13 more methods linked to `BFFPing`, none of which calls it | 3 methods linked to a function they don't call |
| **B. REST API** | One link per API and function | 23 | `AITSBFFPublicRestAPI` → `BFFPing` (repeats the route) | `Tucana` → `GetAdzoneDetails` |
| **C. REST API, only when no method of it routes to the function** (recommended) | B without the repeats | 1 | nothing | `Tucana` → `GetAdzoneDetails` |

I had recommended A before looking at the routes. With `/*/*` permissions it draws calls that do not happen.

Proposed wording for C: `Tucana` **may invoke** `GetAdzoneDetails` / **may be invoked by**, so it cannot
be mistaken for **routes to**. (Today's resource-policy links read `Allow-lambda:InvokeFunction`.)

---

## Option 2: partial wildcards in IAM `Resource`

Match the pattern against the ARNs of the snapshot (`*` = any characters, `?` = one), in the two existing
IAM rules (policy **grants access to**, function **can access**).

### Example 2a: the one match here

Policy `obliging-baboon-dev-ca-detection-alerting`:

```json
{
  "Effect": "Allow",
  "Action": "secretsmanager:GetSecretValue",
  "Resource": "arn:aws:secretsmanager:eu-west-1:<account>:secret:datadog/default/api-key-*"
}
```

AWS appends 6 random characters to secret ARNs, so policies are usually written this way. New links:

- the policy **grants access to** `datadog/default/api-key`
- the function using it **can access** `datadog/default/api-key`

### Example 2b: what such patterns look like on other accounts (illustration, not from your data)

| Pattern | Would link to |
| --- | --- |
| `arn:aws:s3:::acme-orders-*` | every bucket starting with `acme-orders-` |
| `arn:aws:dynamodb:…:table/orders-*` | `orders-prod`, `orders-archive`… |
| `arn:aws:lambda:…:function:billing-*` | every billing function |

### Why the other 56 patterns here still give nothing

| Pattern | Reason |
| --- | --- |
| `arn:aws:rds-db:…:dbuser:*/agencies_db_user` | Names a database user; the database is `*` |
| `arn:aws:execute-api:eu-west-1:<other account>:eqgbsmmsog/*` | API of another account, not in the snapshot |
| `arn:aws:logs:…:log-group:/aws/lambda/…:*:*` | Log groups are not collected |
| `arn:aws:s3:::obliging-baboon-dev-stats/*` | That bucket is not in the snapshot |
| `arn:aws:wafv2:*:*:*/webacl/*/*` | WAF is not collected |

### One limit to decide

A pattern naming a whole type, such as `…:role/*` or `…:function:*`, is really option 3: with 79 roles in
this snapshot it would add 79 links per statement. I propose to **ignore patterns whose name part is only
wildcards**, and require at least some literal characters (`function:billing-*` yes, `function:*` no).

---

## Option 3: `Resource: "*"`

Read `*` as "every resource of the services named by the actions".

### Example 3a: the usual VPC permissions of a Lambda

Policy `LambdaAitsApiGetAgencyShortDetailsPolicy`:

```json
{
  "Effect": "Allow",
  "Action": ["ec2:CreateNetworkInterface", "ec2:DescribeNetworkInterfaces", "ec2:DeleteNetworkInterface", "…"],
  "Resource": "*"
}
```

This would link the policy, and its function, to all **33** EC2 resources (VPCs, subnets, security
groups…), although it only lets the function manage its own network interfaces. Nine policies here have
this statement.

### Example 3b: a permission boundary

`AvivPowerUserAccessReadWriteBoundary` has `iam:ListRoles`, `iam:ListUsers`… on `*`: **139** links to every
IAM resource, for a policy that only caps permissions.

### Total

469 extra policy links and 279 extra function links, on top of 801. The link router already leaves the
longest links straight on this snapshot because of its time budget.

If you want the information without the lines, an alternative (separate work) is to mark such a policy in
its definition panel as "allows every <service> resource".

---

## What I need from you

1. **Which options?** My advice: 1 and 2, not 3.
2. **For option 1, variant A, B or C?** My advice: C.
3. **For option 2, ignore whole-type patterns (`function:*`)?** My advice: yes.
