# Inspector configuration

The inspector merges, in this order, later files winning:

1. `data/inspector/config/default.json`, which [extends](../viewer/viewer-configuration.md#files-which-extend-others) the
   `models/defaults/inspector-config.defaults*` files: of the repository when run from the sources, of the **current folder** for
   the executable (those files alone when `default.json` is missing);
2. the files of `--config-files-paths`;
3. the files of the `INSPECTOR_SPECS_OVERRIDES` environment variable.

A file is JSON or YAML, and may be a local path, an HTTP URL or an `s3://` URI. Files are deep-merged, those of a
folder in alphabetical order: later keys win and arrays are replaced.

```yaml
namePrefix: shop # prefix of the snapshot names
cloudProvidersInspections: # one entry per cloud provider
  aws:
    my-inspection: {} # chosen with --cloud-provider-inspection
```

In the repository, the default settings are in `models/defaults/inspector-config.defaults.json`. The content of an inspection depends on its
provider: see [AWS](./aws/configuration.md).

## JSON schema

[`inspector-config.schema.json`](https://github.com/cimourdain/ginfra/blob/main/models/inspector-config.schema.json) describes a configuration file, AWS inspections
included. An editor using the YAML language server completes and checks a file starting with:

```yaml
# yaml-language-server: $schema=https://raw.githubusercontent.com/cimourdain/ginfra/main/models/inspector-config.schema.json
```

The inspector does not validate its files against it: it only stops on a filter it cannot apply.

::: details Inspector configuration schema
<<< @/../../models/inspector-config.schema.json
:::
