# Inspector configuration

Your own inspector configuration files. Only this README and `default.json` are tracked by git.

The inspector always reads `default.json`, which extends the defaults, then the files of `--config-files-paths`. Your own file extends it with `"extends": "./default.json"` and only holds what it changes; give it to the inspector with `-f data/inspector/config/mine.json`.

- **JSON schema:** [models/inspector-config.schema.json](../../../models/inspector-config.schema.json)
- **Defaults:** [models/defaults/inspector-config.defaults.json](../../../models/defaults/inspector-config.defaults.json) and [models/defaults/inspector-config.defaults.aws.json](../../../models/defaults/inspector-config.defaults.aws.json), extended by `default.json`
