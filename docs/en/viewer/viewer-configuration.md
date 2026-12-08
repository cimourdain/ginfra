# Viewer configuration

Environment variables set where the viewer reads its application configuration, its Diagram View Configurations and its
snapshots, and where it saves its [processed results](#processed-results). The dev server reads them from the project root `.env` file (see
[`.env.example`](https://github.com/cimourdain/ginfra/blob/main/.env.example)) or from the environment when it starts:
restart it after a change. On [Lambda](./aws/lambda.md), they are the variables of the function.

| Variable                                | Default                            | Content                                                                                  |
| --------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------- |
| `VIEWER_CONFIG_LOCATION`                | `data/viewer/config`               | One location: the [application configuration](#application-configuration)                |
| `VIEWER_DIAGRAM_VIEWS_CONFIG_LOCATIONS` | `data/viewer/diagram-view-configs` | Comma-separated locations of [Diagram View Configurations](#diagram-view-configurations) |
| `SNAPSHOTS_LOCATIONS`                   | `data/snapshots`                   | Comma-separated locations of [snapshots](#snapshots)                                     |
| `VIEWER_PROCESSED_DIAGRAM_LOCATION`     | `data/viewer/processed`            | One location: the [processed results](#processed-results)                                |

Each location is a local folder (a relative path is resolved from the project root, or from the root of the zip on
Lambda) or an [S3 prefix](./aws/s3.md). **Settings → General** shows the locations in use.

```
VIEWER_CONFIG_LOCATION=/home/me/viewer-config
VIEWER_DIAGRAM_VIEWS_CONFIG_LOCATIONS=data/viewer/diagram-view-configs,s3://my-bucket/team-views/
SNAPSHOTS_LOCATIONS=data/snapshots,/home/me/shared-snapshots
```

::: warning
Do not start the dev server with `--host` (or `server.host` set): the endpoints read the sources with your credentials
and are meant for your own browser only. Keep the default `localhost` binding.
:::

## Snapshots

The viewer lists and reads the snapshots of every location, so one can be picked in the viewer. Only the `.json` files
directly in each location are listed: sub-folders are not read. A snapshot can be opened only from a configured
location, and a link which names none uses `data/snapshots`, so keep that entry in the list if share links must work.

## Processed results

So that a diagram is not computed again, the viewer saves two kinds of results and reads them first:

| Result             | Content                                           | Saved                                                    |
| ------------------ | ------------------------------------------------- | -------------------------------------------------------- |
| Processed snapshot | The resources with their generated groups / links | For every snapshot of a [snapshots](#snapshots) location |
| Diagram            | The layout of a snapshot with a configuration     | Only with a configuration coming from a file             |

A configuration comes from a file when it is a [Diagram View Configuration](#diagram-view-configurations) just loaded
(from the list, an upload or the default one of the settings) or just saved. The diagram of the default view, of a share
link or of a configuration edited since is computed each time. Nothing is saved for an uploaded snapshot.

A result is only used for the snapshot file, the viewer configuration and the version of the viewer it was made with:
after a change of one of them, it is computed again. Old results are not removed; the folder can be emptied at any time.

Results are saved in a local folder only. From an [S3 location](./aws/s3.md), or on [Lambda](./aws/lambda.md), they are
read but never written. Nothing is read or saved when the viewer is opened over plain HTTP from another host than
`localhost`.

The inspector can build the processed snapshot in advance, with the
[`process` command](../inspector/index.md#process-a-snapshot-for-the-viewer).

## Diagram View Configurations

A Diagram View Configuration is a `.json` file holding a view saved from the **Diagram Configuration** panel. Those of
every location are listed together.

A location is **writable** when it is a local folder the server can write to. [S3 locations](./aws/s3.md), and every
location of the [Lambda](./aws/lambda.md), are read-only.

- A new configuration is saved in the writable location. With several, the one saving chooses it.
- Only the configurations of a writable location can be updated or deleted.
- Without any writable location, a configuration can only be downloaded.

## Application configuration

The location may hold two kinds of files, both optional:

- `viewer-config.*` files (`.json`, `.yaml` or `.yml`; `.json` only on S3): your own rendering and link rules, merged on top
  of [the defaults](./configuration.md#change-the-defaults);
- `settings.json`: the [settings](#settings).

### Settings

What is chosen in **Settings** is saved in `settings.json`, which may also be written by hand. All keys are optional.
A setting back to its empty value (no default diagram, no default Diagram View Configuration) is removed from the file.

When the configuration location is read-only (an [S3 location](./aws/s3.md), the [Lambda](./aws/lambda.md)), the file
only gives the defaults: **Settings** says so, and what is changed there is lost when the page is reloaded.

```json
{
  "appTheme": "nord-light",
  "diagramTheme": "dark",
  "defaultDiagramViewConfig": "aws-showcase.json",
  "defaultSnapshot": "aws-showcase.json",
  "snapshotViewConfigs": [{ "snapshot": "aws-showcase.json", "viewConfig": "aws-showcase.json" }],
  "linksOnClick": true,
  "showDefinitionOnClick": false
}
```

| Key                        | Values                           | Meaning                                                                  |
| -------------------------- | -------------------------------- | ------------------------------------------------------------------------ |
| `appTheme`                 | `nord` (default), `nord-light`   | Theme of the application                                                 |
| `diagramTheme`             | `light` (default), `dark`        | Theme of the diagrams whose configuration sets none                      |
| `defaultDiagramViewConfig` | a file name, or `location/file`  | Applied when a snapshot is opened without a shared view                  |
| `defaultSnapshot`          | a file name, or `location/file`  | Diagram loaded when the application is opened; the latest one by default |
| `snapshotViewConfigs`      | list of `snapshot`, `viewConfig` | Configuration of a given snapshot, applied instead of the default one    |
| `linksOnClick`             | `true` (default), `false`        | Only display links on click on a resource                                |
| `showDefinitionOnClick`    | `true`, `false` (default)        | Show the resource definition on click                                    |

With a file name only, the first listed file of that name is used. In `snapshotViewConfigs`, a record naming the
`location/file` of a snapshot wins over one naming its file only. When the configuration of a snapshot cannot be read,
the default one is applied, with a message. A Diagram View Configuration or a shared view keeps
its own interactivity values.
