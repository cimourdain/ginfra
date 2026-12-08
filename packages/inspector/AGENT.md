# Inspector package — coding requirements

The inspector scans an AWS account and writes a snapshot in the showcase format. It writes **resources only**: the viewer derives the groups and links from the attributes.

**Keep [docs/en/inspector/aws/post-processing.md](../../docs/en/inspector/aws/post-processing.md) in step with the code**: every change to a collector (commands called, attributes added or dropped, ARN, name, tags) is made in that document in the same commit. `src/aws/doc.test.ts` fails when a collector or an SDK command is missing from it.

## Layout

- `src/cli.ts`: the `scan` command. `src/config.ts`: configuration files.
- `src/aws/inspect.ts`: orchestration (identity, collectors per region and global, selection, account and region resources).
- `src/aws/select.ts`: tag filter, inheritance by children, pulled dependencies (see the document, section 2).
- `src/aws/collectors/<service>.ts`: one file per service, registered in `collectors/index.ts`.
- `src/aws/util.ts`: `plain` (SDK output as JSON), `candidate`, `tagsOf`, pagination.

## How to add a service or a resource type

1. Add the type to `AwsResourceType` in `packages/core` (and its attributes type, exported like the others) if the viewer needs it.
2. Write a collector `(ctx) => Promise<Candidate[]>`: list the resources with their tags, put what is costly in `expand`, children `inheritFrom` their parent, shared infrastructure is `pullable` and referenced through `refs`.
3. Register it in `collectors/index.ts` (regional or global).
4. Document it in `docs/en/inspector/aws/post-processing.md`; add a viewer rule if links or groups need one.
5. Run `make lint` and `npm test` in this package.

## CLI options (`scan` command)

| Option                        | Short | Default     | Description                                                                                                 |
| ----------------------------- | ----- | ----------- | ----------------------------------------------------------------------------------------------------------- |
| `--name`                      | `-n`  | auto        | Snapshot name. Auto-generated as `[namePrefix]-[timestamp]` (namePrefix from config, falls back to a UUID). |
| `--cloud-provider`            | `-c`  | `"aws"`     | Cloud provider. Only `"aws"` is supported.                                                                  |
| `--cloud-provider-inspection` | `-i`  | `"default"` | Inspection to run, a key of `config.cloudProvidersInspections.aws`.                                         |
| `--config-files-paths`        | `-f`  | `""`        | Comma-separated list of extra config file paths (local paths, HTTP URLs, or `s3://` URIs).                  |
| `--output`                    | `-o`  | `""`        | Output snapshot path. Defaults to `data/snapshots/<timestamp>.json` under the project root.                 |

Config is resolved by deep-merging, in order:

1. All `models/defaults/inspector-config.defaults*` files (sorted alphabetically) from the project root.
2. Paths from `--config-files-paths`.
3. Paths from the `INSPECTOR_SPECS_OVERRIDES` environment variable (comma-separated).

`INSPECTOR_SPECS_OVERRIDES` accepts the same path formats as `--config-files-paths` (local, HTTP, `s3://`).

---

## Two-tsconfig pattern

The inspector has two tsconfig files:

- `tsconfig.json` — typecheck only; uses a `paths` alias pointing directly to `../core/src/index.ts` (no pre-build of core needed)
- `tsconfig.build.json` — production build; resolves `@ginfra/core` via `node_modules` symlink created by the `file:` dep (`make install` builds core first)

This split exists because TypeScript's `paths`-to-`.js` doesn't auto-locate `.d.ts` files, and `--build --noEmit` is incompatible with `composite: true` references (TS6310).

## AWS credentials

The inspector reads credentials from the standard AWS SDK chain:

- `AWS_PROFILE` env var (named profile in `~/.aws/credentials`)
- `AWS_ACCESS_KEY_ID` + `AWS_SECRET_ACCESS_KEY` + `AWS_SESSION_TOKEN` env vars
- EC2 / ECS instance metadata

Read access is enough: only `List*`, `Describe*` and `Get*` calls are made (see the commands in the document above).

---

## After every change

`make lint` covers this package.
