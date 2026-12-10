# Viewer application settings

Your settings of the viewer application (theme, default snapshot, default Diagram Configuration of a snapshot…), the ones of its **Settings** page. Only this README and `aws-showcase.json` are tracked by git.

The viewer reads one settings file: `VIEWER_APP_SETTINGS_FILEPATH` when set, else the file of this folder which no other extends (the viewer says which one in its log). When the folder holds no file, `settings.json` is created, extending the defaults. When it holds several files none extends, the viewer asks you to set `VIEWER_APP_SETTINGS_FILEPATH`.

A file extends another with `"extends": "<path>"` (relative to the file) and only holds what it changes: `aws-showcase.json` (tracked by git) extends the defaults, and your `settings.json` can extend `aws-showcase.json`. Saving **Settings** updates the file in use.

- **JSON schema:** [models/viewer-app-settings.schema.json](../../../models/viewer-app-settings.schema.json)
- **Defaults:** [models/defaults/viewer-app-settings.defaults.json](../../../models/defaults/viewer-app-settings.defaults.json), extended by `aws-showcase.json`
