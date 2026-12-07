# Deploy the viewer as a Lambda

`ginfra-viewer-lambda.zip`, attached to each [release](https://github.com/cimourdain/ginfra/releases), holds the
application and a handler serving it.

::: danger No authentication
The function has none of its own: **whoever reaches it can read every snapshot of its sources**, which describe your
infrastructure. Only expose it behind something which authenticates users, such as an Application Load Balancer with
OIDC or Cognito authentication. Never use a function URL with `NONE` authentication.
:::

## Settings

| Setting | Value                                                              |
| ------- | ------------------------------------------------------------------ |
| Runtime | `nodejs22.x` or later                                              |
| Handler | `index.handler`                                                    |
| Memory  | 512 MB                                                             |
| Events  | Application Load Balancer, function URL or HTTP API (payload 2.0)  |
| Path    | The application must be served at the root (`/`), not under a path |

Environment variables:

| Variable                        | Meaning                                                                                                        |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `DIAGRAM_FILES_ALLOWED_SOURCES` | Where the snapshots are: `s3://my-bucket/snapshots/`. Unset, only the example snapshot of the zip              |
| `VIEWER_SPECS_OVERRIDES`        | Extra configuration files                                                                                      |
| `VIEWER_PRESETS_LOCATION`       | Where the [presets](../viewer-configuration.md#presets) are. Unset, the example preset of the zip                       |
| `VIEWER_CONFIG_LOCATION`        | Where [`settings.json`](../viewer-configuration.md#default-settings) is. Unset, the defaults of the application |

## Create the function

```bash
aws lambda create-function \
  --function-name ginfra-viewer \
  --runtime nodejs22.x \
  --handler index.handler \
  --memory-size 512 --timeout 30 \
  --role arn:aws:iam::123456789012:role/ginfra-viewer \
  --environment 'Variables={DIAGRAM_FILES_ALLOWED_SOURCES=s3://my-bucket/snapshots/}' \
  --zip-file fileb://ginfra-viewer-lambda.zip
```

The role needs to read the snapshots (and, [the same way](./s3.md#minimum-iam-permissions), the prefixes of the presets and settings when they are on S3):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::my-bucket",
      "Condition": { "StringLike": { "s3:prefix": ["snapshots/*"] } }
    },
    {
      "Effect": "Allow",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::my-bucket/snapshots/*"
    }
  ]
}
```

## Limits

- Presets are **read-only**: saving or deleting one fails. To change them, set `VIEWER_PRESETS_LOCATION` to an S3 prefix
  and upload the files there.
- A Lambda response is limited to 6 MB, and 1 MB behind a load balancer. Responses are compressed, but a very large
  snapshot may still exceed the limit.
