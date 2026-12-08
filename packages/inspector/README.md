# Inspector

CLI that scans an AWS account and writes a snapshot (resources only) for the [viewer](../viewer). It keeps
the resources that carry the tags of the inspection (e.g. `managed=terraform`) and what goes with them.

```bash
npm install
npm run dev -- scan -i my-inspection -o ../../data/snapshots/dev.json   # or: make inspect INSPECTION=… OUTPUT=…
npm run dev -- scan -i my-inspection -t managed=terraform -t team=platform
npm test
```

| Option                            | Meaning                                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------------------------- |
| `-i, --cloud-provider-inspection` | Inspection of `cloudProvidersInspections.aws` (`models/defaults/inspector-config.defaults*.json`) |
| `-t, --tag Key=Value`             | Tag filter, repeatable; replaces the inspection's `filters`                                       |
| `-f, --config-files-paths`        | Extra configuration files (local, HTTP or `s3://`)                                                |
| `-o, --output`                    | Snapshot path (default `data/snapshots/<timestamp>.json`)                                         |
| `-n, --name`                      | Snapshot name                                                                                     |

Needs Node.js ≥ 26 and read access to the account. **What is done to every AWS response, service by service,
is in [docs/en/inspector/aws/post-processing.md](../../docs/en/inspector/aws/post-processing.md).**
