# AWS configuration

AWS inspections are under `cloudProvidersInspections.aws`, in any [inspector configuration file](../configuration.md). Those
of the repository are in `models/defaults/inspector-config.defaults.aws.json`, an example: keep your own in
`models/defaults/inspector-config.defaults.local.json`, which git ignores.

```yaml
namePrefix: shop # prefix of the snapshot names
cloudProvidersInspections:
  aws:
    my-inspection:
      awsClient:
        profile: my-profile # named profile of the AWS configuration
        region: eu-west-1
        additionalRegions: [us-east-1] # for Lambda@Edge
      filters:
        tags: # all required
          managed: terraform
          team: null # any value
```

| Field                         | Meaning                                                          |
| ----------------------------- | ---------------------------------------------------------------- |
| `awsClient.profile`           | Named profile of the shared AWS configuration                    |
| `awsClient.region`            | Region of the regional services, and endpoint of the global ones |
| `awsClient.additionalRegions` | Other regions to scan                                            |
| `filters.tags`                | Tags, all required: a `key: value` map, `null` for any value     |
| `filters.anyOf`               | Alternatives, each a `tags` map: one of them must pass           |

## Several sets of tags

With `anyOf`, a resource is kept when it has all the tags of **at least one** alternative. This keeps what Terraform
manages and what AWS Control Tower Account Factory for Terraform (AFT) provides:

```yaml
filters:
  anyOf:
    - tags:
        managed: terraform
    - tags:
        managedBy: AFT
```

Tags have the same form as the `metadata.tags` of the snapshot resources. A value is a string: quote `"true"` or `"1"`
in YAML.

With both `tags` and `anyOf`, a resource must pass both. As files are merged, the `tags` maps of an inspection add up, a
later value winning for the same key (the `anyOf` list of a later file replaces the previous one). Also, an inspection which defines `tags` in one file
and `anyOf` in another has both. `--tag` replaces all the filters of the inspection. An unknown or malformed filter stops
the scan.

The inspections are part of the [JSON schema of the configuration](../configuration.md#json-schema).

[What is collected](./post-processing.md) describes how each AWS answer becomes a resource.
