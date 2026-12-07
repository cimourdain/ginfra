# AWS configuration

AWS profiles are under `cloudProvidersProfiles.aws`, in any [inspector configuration file](../configuration.md). Those
of the repository are in `config/inspector.defaults.aws.json`, an example: keep your own in
`config/inspector.defaults.local.json`, which git ignores.

```yaml
namePrefix: shop # prefix of the snapshot names
cloudProvidersProfiles:
  aws:
    my-profile:
      awsClient:
        profile: my-profile # named profile of the AWS configuration
        region: eu-west-1
        additionalRegions: [us-east-1] # for Lambda@Edge
      filters:
        tags: # all required
          - key: managed
            value: terraform
          - key: team # any value
```

| Field                         | Meaning                                                          |
| ----------------------------- | ---------------------------------------------------------------- |
| `awsClient.profile`           | Named profile of the shared AWS configuration                    |
| `awsClient.region`            | Region of the regional services, and endpoint of the global ones |
| `awsClient.additionalRegions` | Other regions to scan                                            |
| `filters.tags`                | Tag filters, all required: `{key}` or `{key, value}`             |

[What is collected](./post-processing.md) describes how each AWS answer becomes a resource.
