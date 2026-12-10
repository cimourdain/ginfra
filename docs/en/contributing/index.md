# Development and releases

## From the sources

| Needed          | Version | For                                                                  |
| --------------- | ------- | -------------------------------------------------------------------- |
| Node.js         | ≥ 26    | Both parts (version in `.nvmrc`: `nvm use`)                          |
| AWS credentials | active  | The inspector, with [read access](../inspector/aws/#iam-permissions) |

```bash
git clone https://github.com/cimourdain/ginfra.git
cd ginfra
make install

# writes a snapshot of your account into data/snapshots/ (default AWS profile)
make inspect

# opens the viewer, which also holds an example snapshot of a fictional account
make view          # http://localhost:5173
```

## Commands

```bash
make install              # all dependencies
make view                 # viewer dev server
make lint                 # ESLint, Prettier and type check
make format
make build                # core, inspector and viewer for production
make schema               # JSON schema of the viewer configuration, from spec.types.ts
make test-s3              # S3 sources against LocalStack (needs Docker)
make build-inspector-exe  # dist/ginfra-inspector-<system>-<arch>
make build-viewer-lambda  # dist/ginfra-viewer-lambda.zip (needs zip)
make docs-dev             # this site, with hot reload
make docs-build           # fails on a dead link
```

## Layout

| Package              | What it is                                                        |
| -------------------- | ----------------------------------------------------------------- |
| `packages/core`      | Types and utilities shared by the two others                      |
| `packages/inspector` | Node.js command line: scans AWS and writes a snapshot             |
| `packages/viewer`    | Vue 3 application: renders an interactive diagram from a snapshot |

The JSON schemas and defaults of `models/` are described in [Models](./models.md).

## S3 tests

`make test-s3` starts [LocalStack](https://www.localstack.cloud/) in Docker on a free local port, runs `packages/viewer/server/diagram-files.s3.test.ts` and stops the container. No AWS account nor credentials are needed, and the tests refuse any endpoint which is not local. The image is pinned to `3.4.0`, since later releases need a LocalStack account and token. LocalStack does not enforce IAM: the policy of an S3 source ([S3 storage](../viewer/aws/s3.md)) is not covered.

## Releases

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/).
[release-please](https://github.com/googleapis/release-please) reads them on `main` and keeps a release pull request
with the next version and the changelog. Merging it tags the release; the workflow then builds the inspector on Linux,
macOS and Windows and the viewer Lambda zip, and attaches them to the release.

Its settings are in `.release/`.

## Documentation

The pages are the Markdown files of `docs/en/`, published on GitHub Pages at each push to `main`. Screenshots and
examples must only show the fictional example snapshot, never data of a real account.
