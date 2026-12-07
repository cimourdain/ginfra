# Inspector configuration

The inspector merges, in this order, later files winning:

1. the `config/inspector.defaults*` files: of the repository when run from the sources, of the **current folder** for
   the executable;
2. the files of `--config-files-paths`;
3. the files of the `INSPECTOR_SPECS_OVERRIDES` environment variable.

A file is JSON or YAML, and may be a local path, an HTTP URL or an `s3://` URI. Files are deep-merged, those of a
folder in alphabetical order: later keys win and arrays are replaced.

```yaml
namePrefix: shop # prefix of the snapshot names
cloudProvidersProfiles: # one entry per cloud provider
  aws:
    my-profile: {} # chosen with --cloud-provider-profile
```

In the repository, the default settings are in `config/inspector.defaults.json`. The content of a profile depends on its
provider: see [AWS](./aws/configuration.md).
