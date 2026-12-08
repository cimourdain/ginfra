# Inspector

The inspector reads a cloud account and writes a [snapshot](../snapshots/) for the [viewer](../viewer/). It keeps the resources which
carry the tags you ask for, and what goes with them. It only reads, and collects no secret value.

## Install

Download the executable of your system from the [releases](https://github.com/cimourdain/ginfra/releases). It needs no
Node.js.

| File                               | System                |
| ---------------------------------- | --------------------- |
| `ginfra-inspector-linux-x64`       | Linux                 |
| `ginfra-inspector-macos-arm64`     | macOS (Apple silicon) |
| `ginfra-inspector-windows-x64.exe` | Windows               |

```bash
# Linux
chmod +x ginfra-inspector-linux-x64
./ginfra-inspector-linux-x64 --version
```

The macOS executable is not signed with a developer certificate. After downloading it:

```bash
chmod +x ginfra-inspector-macos-arm64
xattr -d com.apple.quarantine ginfra-inspector-macos-arm64
```

## First scan

A scan reads one cloud provider, running one inspection of its [configuration](./configuration.md). The only provider today is
[AWS](./aws/index.md): follow its page for the first scan.

::: warning Read the warnings
A service which cannot be read (access denied, throttling) is reported with a line starting with `!` and **skipped**:
the snapshot is still written, without it.
:::

## Options

| Option                                         | Meaning                                                                        |
| ---------------------------------------------- | ------------------------------------------------------------------------------ |
| `-i, --cloud-provider-inspection <inspection>` | Inspection of the provider in `cloudProvidersInspections` (default: `default`) |
| `-t, --tag <Key=Value>`                        | Tag filter, repeatable; replaces the ones of the inspection                    |
| `-f, --config-files-paths <paths>`             | Extra configuration files: local, HTTP or `s3://`, comma separated             |
| `-o, --output <file>`                          | Snapshot path (default: `data/snapshots/<timestamp>.json`)                     |
| `-n, --name <name>`                            | Snapshot name                                                                  |

```bash
# several tags: a resource must have all of them
ginfra-inspector scan -i my-inspection -t managed=terraform -t team=platform

# a tag with any value
ginfra-inspector scan -i my-inspection -t team

# a shared configuration kept in S3
ginfra-inspector scan -i my-inspection -f s3://my-bucket/inspector.yaml
```

## From the sources

```bash
make inspect INSPECTION=my-inspection OUTPUT=data/snapshots/dev.json
```

| Variable     | Default     | Description                                  |
| ------------ | ----------- | -------------------------------------------- |
| `INSPECTION` | `"default"` | Inspection to run, from the inspector config |
| `OUTPUT`     | _(auto)_    | Output snapshot file path                    |
| `NAME`       | _(auto)_    | Human-readable snapshot name                 |
| `CONFIG`     | _(none)_    | Comma-separated extra config file paths      |
