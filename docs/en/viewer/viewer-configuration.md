# Viewer configuration

Environment variables set where the viewer reads its snapshots, its presets and its default settings. The dev server
reads them from the project root `.env` file (see [`.env.example`](https://github.com/cimourdain/ginfra/blob/main/.env.example))
or from the environment when it starts: restart it after a change. On [Lambda](./aws/lambda.md), they are the variables
of the function.

| Variable                        | Default     | Content                                                        |
| ------------------------------- | ----------- | -------------------------------------------------------------- |
| `DIAGRAM_FILES_ALLOWED_SOURCES` | `snapshots` | Comma-separated [sources of snapshots](#diagram-files-sources) |
| `VIEWER_PRESETS_LOCATION`       | `presets`   | The [presets](#presets), one `.json` file each                 |
| `VIEWER_CONFIG_LOCATION`        | `config`    | `settings.json`, the [default settings](#default-settings)     |

Each source or location is a local folder (a relative path is resolved from the project root, or from the root of the
zip on Lambda) or an [S3 prefix](./aws/s3.md).

```
DIAGRAM_FILES_ALLOWED_SOURCES=snapshots,/home/me/shared-snapshots
VIEWER_PRESETS_LOCATION=/home/me/team-presets
VIEWER_CONFIG_LOCATION=/home/me/viewer-config
```

::: warning
Do not start the dev server with `--host` (or `server.host` set): the endpoints read the sources with your credentials
and are meant for your own browser only. Keep the default `localhost` binding.
:::

## Diagram files sources

The viewer lists and reads the snapshots of every source, so one can be picked in the viewer. Only the `.json` files
directly in each source are listed: sub-folders are not read. A snapshot can be opened only from a configured source,
and a link which names no source uses `snapshots`, so keep that entry in the list if share links must work.

## Presets

Presets saved from the viewer are written to a local folder. Those of an [S3 location](./aws/s3.md) are
**read-only**.

## Default settings

`settings.json` sets what a user sees before choosing anything in **Settings**. All keys are optional, and there is no
file by default.

```json
{
  "appTheme": "nord-light",
  "diagramTheme": "dark",
  "defaultPreset": "aws-showcase.json"
}
```

| Key             | Values                         | Meaning                                                      |
| --------------- | ------------------------------ | ------------------------------------------------------------ |
| `appTheme`      | `nord` (default), `nord-light` | Theme of the application                                     |
| `diagramTheme`  | `light` (default), `dark`      | Theme of the diagrams whose configuration sets none          |
| `defaultPreset` | a file of the presets          | Preset applied when a snapshot is opened without shared view |

A choice made in **Settings** is kept in the browser and wins over this file.

This location only holds `settings.json`: to change the rendering and link rules, use
[`VIEWER_SPECS_OVERRIDES`](./configuration.md#change-the-defaults).
