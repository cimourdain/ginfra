# Viewer configuration

Environment variables set where the viewer reads its application configuration, its Diagram View Configurations and its
snapshots. The dev server reads them from the project root `.env` file (see
[`.env.example`](https://github.com/cimourdain/ginfra/blob/main/.env.example)) or from the environment when it starts:
restart it after a change. On [Lambda](./aws/lambda.md), they are the variables of the function.

| Variable                                | Default                            | Content                                                                                  |
| --------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------- |
| `VIEWER_CONFIG_LOCATION`                | `data/viewer/config`               | One location: the [application configuration](#application-configuration)                |
| `VIEWER_DIAGRAM_VIEWS_CONFIG_LOCATIONS` | `data/viewer/diagram-view-configs` | Comma-separated locations of [Diagram View Configurations](#diagram-view-configurations) |
| `SNAPSHOTS_LOCATIONS`                   | `data/snapshots`                   | Comma-separated locations of [snapshots](#snapshots)                                     |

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

## Diagram View Configurations

A Diagram View Configuration is a `.json` file holding a view saved from the **Diagram Configuration** panel. Those of
every location are listed together.

- A new one is written to the first local location of the list.
- Updating or deleting one changes the file in its own location.
- Those of an [S3 location](./aws/s3.md) are **read-only**.

## Application configuration

The location may hold two kinds of files, both optional:

- `viewer-config.*` files (`.json`, `.yaml` or `.yml`; `.json` only on S3): your own rendering and link rules, merged on top
  of [the defaults](./configuration.md#change-the-defaults);
- `settings.json`: the default settings.

### Default settings

`settings.json` sets what a user sees before choosing anything in **Settings**. All keys are optional.

```json
{
  "appTheme": "nord-light",
  "diagramTheme": "dark",
  "defaultDiagramViewConfig": "aws-showcase.json",
  "defaultSnapshot": "aws-showcase.json",
  "linksOnClick": true,
  "showDefinitionOnClick": false
}
```

| Key                        | Values                          | Meaning                                                                  |
| -------------------------- | ------------------------------- | ------------------------------------------------------------------------ |
| `appTheme`                 | `nord` (default), `nord-light`  | Theme of the application                                                 |
| `diagramTheme`             | `light` (default), `dark`       | Theme of the diagrams whose configuration sets none                      |
| `defaultDiagramViewConfig` | a file name, or `location/file` | Applied when a snapshot is opened without a shared view                  |
| `defaultSnapshot`          | a file name, or `location/file` | Diagram loaded when the application is opened; the latest one by default |
| `linksOnClick`             | `true` (default), `false`       | Only display links on click on a resource                                |
| `showDefinitionOnClick`    | `true`, `false` (default)       | Show the resource definition on click                                    |

With a file name only, the first listed file of that name is used. A Diagram View Configuration or a shared view keeps
its own interactivity values. A choice made in **Settings** is kept in the
browser and wins over this file.
