# Scan an AWS account

The inspector needs active AWS credentials with [read access](#iam-permissions). It only calls `List*`, `Describe*` and
`Get*` operations. With the resources carrying your tags, it keeps what goes with them (the VPC of a function, the role
it assumes...).

## First scan

[Install the inspector](../index.md#install), then create a [configuration file](./configuration.md) with one inspection,
in a `models/defaults` folder where you run the command:

```bash
mkdir -p models/defaults
cat > models/defaults/inspector-config.defaults.json <<'EOF'
{
  "cloudProvidersInspections": {
    "aws": {
      "my-inspection": {
        "awsClient": { "region": "eu-west-1", "profile": "my-profile" },
        "filters": { "tags": { "managed": "terraform" } }
      }
    }
  }
}
EOF

./ginfra-inspector-linux-x64 scan -i my-inspection -o data/snapshots/dev.json
```

```text
Running the inspection "my-inspection"…
Account 123456789012, regions eu-west-1
Region eu-west-1
  lambda (eu-west-1): 12 found
  ...
Filtering 120 resources on 1 tag filter(s)
42 resources kept

✓ 42 resource(s) written to /home/me/snapshots/dev.json
```

Then open the file in the viewer with its **Upload** button, or put it in a folder the viewer reads.

## Throttling

A service skipped because AWS throttles the scan is reported with a `!` line. To retry harder:

```bash
AWS_RETRY_MODE=adaptive AWS_MAX_ATTEMPTS=12 ./ginfra-inspector-linux-x64 scan -i my-inspection
```

## IAM permissions

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "apigateway:GET",
        "cloudfront:GetDistribution",
        "cloudfront:ListDistributions",
        "cloudfront:ListTagsForResource",
        "ec2:Describe*",
        "elasticloadbalancing:Describe*",
        "iam:GetPolicyVersion",
        "iam:ListAccountAliases",
        "iam:ListAttachedRolePolicies",
        "iam:ListEntitiesForPolicy",
        "iam:ListPolicies",
        "iam:ListPolicyTags",
        "iam:ListRoleTags",
        "iam:ListRoles",
        "lambda:GetFunction",
        "lambda:GetPolicy",
        "lambda:ListFunctions",
        "rds:Describe*",
        "route53:ListHostedZones",
        "route53:ListResourceRecordSets",
        "route53:ListTagsForResource",
        "s3:GetBucketPublicAccessBlock",
        "s3:GetBucketTagging",
        "s3:ListAllMyBuckets",
        "secretsmanager:ListSecrets",
        "sns:GetSubscriptionAttributes",
        "sns:GetTopicAttributes",
        "sns:ListSubscriptionsByTopic",
        "sns:ListTagsForResource",
        "sns:ListTopics",
        "sqs:GetQueueAttributes",
        "sqs:ListQueueTags",
        "sqs:ListQueues",
        "tag:GetResources"
      ],
      "Resource": "*"
    }
  ]
}
```
