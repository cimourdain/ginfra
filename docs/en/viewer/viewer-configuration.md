# Viewer configuration

Environment variables set where the viewer reads its application settings, its diagram engine spec, its Diagram
Configurations and its snapshots, and where it saves its [processed results](#processed-results). The dev server reads them from the project root `.env` file (see
[`.env.example`](https://github.com/cimourdain/ginfra/blob/main/.env.example)) or from the environment when it starts:
restart it after a change. On [Lambda](./aws/lambda.md), they are the variables of the function.

| Variable                                  | Default                                             | Content                                                                                     |
| ----------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `VIEWER_APP_SETTINGS_FILEPATH`            | _see [Application settings](#application-settings)_ | One file, local or `s3://`: the [application settings](#application-settings)               |
| `VIEWER_DIAGRAM_ENGINE_SPEC_LOCATION`     | `data/viewer/diagram-engine-spec`                   | One location: the [diagram engine spec](./configuration.md#change-the-defaults) of the user |
| `VIEWER_DIAGRAM_CONFIGURATIONS_LOCATIONS` | `data/viewer/diagram-configurations`                | Comma-separated locations of [Diagram Configurations](#diagram-configurations)              |
| `SNAPSHOTS_LOCATIONS`                     | `data/snapshots`                                    | Comma-separated locations of [snapshots](#snapshots)                                        |
| `VIEWER_PROCESSED_DIAGRAM_LOCATION`       | `data/viewer/processed`                             | One location: the [processed results](#processed-results)                                   |

Each location is a local folder (a relative path is resolved from the project root, or from the root of the zip on
Lambda) or an [S3 prefix](./aws/s3.md). **Settings → General** shows the locations in use.

```
VIEWER_APP_SETTINGS_FILEPATH=/home/me/viewer-settings.json
VIEWER_DIAGRAM_CONFIGURATIONS_LOCATIONS=data/viewer/diagram-configurations,s3://my-bucket/team-views/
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

A configuration comes from a file when it is a [Diagram Configuration](#diagram-configurations) just loaded
(from the list, an upload or the default one of the settings) or just saved. The diagram of the default view, of a share
link or of a configuration edited since is computed each time. Nothing is saved for an uploaded snapshot.

A result is only used for the snapshot file, the viewer configuration and the version of the viewer it was made with:
after a change of one of them, it is computed again. Old results are not removed; the folder can be emptied at any time.

Results are saved in a local folder only. From an [S3 location](./aws/s3.md), or on [Lambda](./aws/lambda.md), they are
read but never written. Nothing is read or saved when the viewer is opened over plain HTTP from another host than
`localhost`.

The inspector can build the processed snapshot in advance, with the
[`process` command](../inspector/index.md#process-a-snapshot-for-the-viewer).

## Diagram Configurations

A Diagram Configuration is a `.json` file holding a view saved from the **Diagram Configuration** panel. Those of
every location are listed together.

A location is **writable** when it is a local folder the server can write to. [S3 locations](./aws/s3.md), and every
location of the [Lambda](./aws/lambda.md), are read-only.

- A new configuration is saved in the writable location. With several, the one saving chooses it.
- Only the configurations of a writable location can be updated or deleted.
- Without any writable location, a configuration can only be downloaded.

## Application settings

The location holds the settings file (`settings.json`), which is optional: the [settings](#settings). Your own rendering
and link rules are not settings: see [the diagram engine spec](./configuration.md#change-the-defaults).

### Settings

What is chosen in **Settings** is saved in the settings file, which may also be written by hand. All keys are optional.

The viewer reads one settings file, which [extends](#files-which-extend-others) the defaults,
[`models/defaults/viewer-app-settings.defaults.json`](https://github.com/cimourdain/ginfra/blob/main/models/defaults/viewer-app-settings.defaults.json).
`VIEWER_APP_SETTINGS_FILEPATH` holds that file, a local path or an `s3://` file; it can only name one. When it is unset:

1. the file of `data/viewer/app-settings` which no other file extends is used, and an information message in the log
   tells which: with `aws-showcase.json` (tracked by git, extending the defaults) alone, that one; with your own
   `settings.json` extending it, `settings.json`;
2. when the folder holds no `.json` file, `settings.json` is created there, extending the defaults;
3. otherwise, when several files extend nothing, the viewer reports that the settings cannot be resolved: set the
   variable.

Saving **Settings** updates the file in use (an `s3://` file is written to S3), keeping its `extends`.
against [`viewer-app-settings.schema.json`](https://github.com/cimourdain/ginfra/blob/main/models/viewer-app-settings.schema.json).
A setting back to its empty value (no default diagram, no default Diagram Configuration) is removed from the file.

On the [Lambda](./aws/lambda.md) the file is read-only: it only gives the defaults: **Settings** says so, and what is changed there is lost when the page is reloaded.

```json
{
  "appTheme": "nord-light",
  "diagramTheme": "dark",
  "defaultDiagramConfiguration": "aws-showcase.json",
  "defaultSnapshot": "aws-showcase.json",
  "snapshotDiagramConfigurations": [
    { "snapshot": "aws-showcase.json", "diagramConfiguration": "aws-showcase.json" }
  ],
  "linksOnClick": true,
  "showDefinitionOnClick": false
}
```

| Key                             | Values                                     | Meaning                                                                  |
| ------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------ |
| `appTheme`                      | `nord` (default), `nord-light`             | Theme of the application                                                 |
| `diagramTheme`                  | `light` (default), `dark`                  | Theme of the diagrams whose configuration sets none                      |
| `defaultDiagramConfiguration`   | a file name, or `location/file`            | Applied when a snapshot is opened without a shared view                  |
| `defaultSnapshot`               | a file name, or `location/file`            | Diagram loaded when the application is opened; the latest one by default |
| `snapshotDiagramConfigurations` | list of `snapshot`, `diagramConfiguration` | Configuration of a given snapshot, applied instead of the default one    |
| `linksOnClick`                  | `true` (default), `false`                  | Only display links on click on a resource                                |
| `showDefinitionOnClick`         | `true`, `false` (default)                  | Show the resource definition on click                                    |

With a file name only, the first listed file of that name is used. In `snapshotDiagramConfigurations`, a record naming the
`location/file` of a snapshot wins over one naming its file only. When the configuration of a snapshot cannot be read,
the default one is applied, with a message. A Diagram Configuration or a shared view keeps
its own interactivity values.

## Files which extend others

A configuration file may extend others with an `extends` key: a path, or a list of paths (the later ones win). A path is
relative to the file naming it, or absolute, or an `s3://` or HTTP URL. The bases are merged first, then the file: it
only holds what it changes. Objects are merged deeply and arrays are replaced, so a list in your file replaces the one
it extends. The `extends` key is not part of the result.

```json
{
  "extends": "./aws-showcase.json",
  "snapshotDiagramConfigurations": [
    { "snapshot": "my-account.json", "diagramConfiguration": "mine.json" }
  ]
}
```

The files of `data/` each extend the matching defaults of `models/defaults/`: `data/inspector/config/default.json`,
`data/viewer/diagram-engine-spec/default.json`, `data/viewer/diagram-configurations/default.json` and
`data/viewer/app-settings/aws-showcase.json`. See the [Models](../contributing/models.md) page for the schemas.
