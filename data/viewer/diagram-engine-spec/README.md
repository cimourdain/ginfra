# Viewer diagram engine spec

Your rules for the rendering engine of the viewer (block, link and container styles, service match rules, link rules), merged on top of the defaults. Only this README and `default.json` are tracked by git.

The viewer reads one file of this folder (or of `VIEWER_DIAGRAM_ENGINE_SPEC_LOCATION`): the one no other extends (`.json`, `.yaml` or `.yml`). `default.json`, tracked by git, extends the defaults; your own file extends it with `"extends": "./default.json"` and only holds what it changes. Several files none extends is an error.

- **JSON schema:** [models/viewer-diagram-engine-spec.schema.json](../../../models/viewer-diagram-engine-spec.schema.json), checked on the merged result
- **Defaults:** [models/defaults/viewer-diagram-engine-spec.defaults.json](../../../models/defaults/viewer-diagram-engine-spec.defaults.json)
