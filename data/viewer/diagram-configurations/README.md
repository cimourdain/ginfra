# Diagram Configurations

Diagram Configurations saved from the **Diagram Configuration** panel: a JSON file holding a name, a description and the options, among them the YAML `config`. `default.json` (extending the defaults), `aws-showcase.json` and `examples-default.json` (for the `link-*` example snapshots) are tracked by git. A file may extend another with `"extends": "<path>"` (relative to the file) and only hold what it changes.

- **JSON schema:** [models/viewer-diagram-configuration.schema.json](../../../models/viewer-diagram-configuration.schema.json) for the file, and [models/diagram-configuration.schema.json](../../../models/diagram-configuration.schema.json) for its YAML `config`
- **Defaults:** [models/defaults/viewer-diagram-configuration.defaults.json](../../../models/defaults/viewer-diagram-configuration.defaults.json), extended by `default.json`
