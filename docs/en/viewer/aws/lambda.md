# Deploy the viewer as a Lambda

`ginfra-viewer-lambda.zip`, attached to each [release](https://github.com/cimourdain/ginfra/releases), holds the
application and a handler serving it.

::: danger No authentication
The function has none of its own: **whoever reaches it can read every snapshot of its locations**, which describe your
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

| Variable                                  | Meaning                                                                                                                                           |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VIEWER_DIAGRAM_ENGINE_SPEC_LOCATION`     | Where your [diagram engine spec](../configuration.md#change-the-defaults) is. Unset, the built-in one                                             |
| `VIEWER_APP_SETTINGS_FILEPATH`            | The [application settings](../viewer-configuration.md#application-settings) file: a path of the zip or an `s3://` file. Unset, the one of the zip |
| `VIEWER_DIAGRAM_CONFIGURATIONS_LOCATIONS` | Where the [Diagram Configurations](../viewer-configuration.md#diagram-configurations) are. Unset, the example one of the zip                      |
| `SNAPSHOTS_LOCATIONS`                     | Where the snapshots are: `s3://my-bucket/snapshots/`. Unset, only the example snapshot of the zip                                                 |
| `VIEWER_SPECS_OVERRIDES`                  | Extra configuration files                                                                                                                         |
| `VIEWER_PROCESSED_DIAGRAM_LOCATION`       | Where [processed results](../viewer-configuration.md#processed-results) are read: an S3 prefix you fill. Unset, none                              |

## Create the function

```bash
aws lambda create-function \
  --function-name ginfra-viewer \
  --runtime nodejs22.x \
  --handler index.handler \
  --memory-size 512 --timeout 30 \
  --role arn:aws:iam::123456789012:role/ginfra-viewer \
  --environment 'Variables={SNAPSHOTS_LOCATIONS=s3://my-bucket/snapshots/}' \
  --zip-file fileb://ginfra-viewer-lambda.zip
```

The role needs to read the snapshots (and, [the same way](./s3.md#minimum-iam-permissions), the prefixes of the configurations when they are on S3):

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

- `settings.json` is not written: what a user changes in **Settings** is lost when the page is reloaded.
- Diagram Configurations are **read-only**: they can only be downloaded. To change them, set
  `VIEWER_DIAGRAM_CONFIGURATIONS_LOCATIONS` to an S3 prefix and upload the files there.
- [Processed results](../viewer-configuration.md#processed-results) are not saved: upload those made elsewhere to the
  S3 prefix of `VIEWER_PROCESSED_DIAGRAM_LOCATION`. A diagram result is only used by the same version of the viewer.
- A Lambda response is limited to 6 MB, and 1 MB behind a load balancer. Responses are compressed, but a very large
  snapshot may still exceed the limit.
