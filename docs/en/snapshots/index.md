# Snapshot format

A snapshot is a JSON file describing the resources of cloud accounts at a given time. The
[inspector](../inspector/) writes it and the [viewer](../viewer/) draws it.

A snapshot holds **resources only**. It has no groups and no links between resources: the viewer
[generates them](../viewer/aws/groups-and-links.md) from the resources.

::: warning Share with care
A snapshot holds no secret value, but it describes your infrastructure: account ids, names, policies and endpoints.
:::

## Structure

```json
{
  "version": 1,
  "name": "shop-production",
  "generatedAt": "2026-12-08T10:00:00.000Z",
  "<cloud provider>": {
    "<inspection>": {
      "config": {},
      "result": {
        "generatedAt": "2026-12-08T10:00:00.000Z",
        "rootId": "<id of the root resource>",
        "resources": {
          "<resource id>": { "id": "<resource id>", "type": "<resource type>" }
        }
      }
    }
  }
}
```

| Field              | Content                                                                                |
| ------------------ | -------------------------------------------------------------------------------------- |
| `version`          | Version of the format: `1`.                                                            |
| `name`             | Name of the snapshot.                                                                  |
| `description`      | Optional. What the snapshot is: the viewer shows it under the name and in the details. |
| `generatedAt`      | Date of the snapshot (ISO 8601), shown by the viewer.                                  |
| `<cloud provider>` | The inspections of a provider, under the provider name.                                |

The only provider today is [AWS](./aws.md), under the key `Amazon Web Services`.

## Inspection

Each `<inspection>` holds the configuration and the result of one inspection of a cloud account. Its key is the name of
the inspection: the inspector uses the name given to `--cloud-provider-inspection`, which is the entry of its
[configuration](../inspector/configuration.md) and not necessarily an AWS profile.

| Field                | Content                                                                                                                             |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `config`             | The configuration the inspection was run with. It is a record: the viewer does not read it.                                         |
| `result.generatedAt` | Date of the inspection (ISO 8601).                                                                                                  |
| `result.rootId`      | Id of the root resource, usually the account.                                                                                       |
| `result.resources`   | The resources found, each under its id.                                                                                             |
| `result.unsupported` | Optional. References (`id`, `type`, tags) to the resources left out as ginfra does not support them. The viewer does not draw them. |

The viewer merges the resources of all the inspections. The diagram starts from the root resource of the first one,
unless its [configuration](../viewer/configuration.md) names another entrypoint.

## Resource

These fields are common to every provider; each provider adds its own (see [AWS](./aws.md#resources)).

| Field           | Required | Content                                                    |
| --------------- | -------- | ---------------------------------------------------------- |
| `id`            | yes      | Unique identifier, the same as its key in `resources`.     |
| `type`          | yes      | Type of the resource. `account` is the type of an account. |
| `metadata.tags` | no       | Tags of the resource, as a `key → value` map.              |

## Files

The viewer lists the `.json` files of its sources (a local folder, `data/snapshots/` by default, or an
[S3 bucket](../viewer/aws/s3.md)), sorted by name, last first. The inspector names them by date unless told otherwise.

The types of the format are in
[`packages/core/src/snapshot/`](https://github.com/cimourdain/ginfra/tree/main/packages/core/src/snapshot).

## JSON schema

[`snapshot.schema.json`](https://github.com/cimourdain/ginfra/blob/main/models/snapshot.schema.json) describes the format. Use it to check a snapshot written by another
tool: the viewer itself does not validate the snapshots it reads.

::: details Snapshot schema
<<< @/../../models/snapshot.schema.json
:::
