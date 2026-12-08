# Core package — coding requirements

## Module exports — no TypeScript namespaces

This package uses plain ES module syntax for all exports. **TypeScript `namespace` and `module` keywords are banned** (`@typescript-eslint/no-namespace` is enabled as an error via `tseslint.configs.recommended`).

**Every file exports its symbols at the top level** — no namespace wrappers:

```ts
// ✅ correct
export enum AwsService { Lambda = "lambda", ... }

// ❌ wrong — never wrap in a namespace
export namespace EnumsTypes {
  export enum AwsService { ... }
}
```

## Barrel files

**Every folder has an `index.ts` barrel** that re-exports from its files using `export type { ... } from` and `export { ... } from`:

```ts
// snapshot/aws/index.ts
export type { AWSInfraSnapshotResult, ... } from "./result.type.js"
```

The root `src/index.ts` is the public barrel for the whole package — it re-exports from all sub-files and sub-folders.

## File naming

- `*.types.ts` — type-only or type-dominant files (enums, interfaces, type aliases)
- `*.ts` — logic files (functions, classes, constants with behaviour)

---

## Scope

`core` only holds what the inspector **and** the viewer share: the typing and management of the snapshot file, its processing (generated groups and links, names of the saved results), the logger and the config loader. It must be kept lint, format and type clean. Viewer-only code belongs to `packages/viewer`.

---

## Source layout

```
src/
├── index.ts                          Node barrel — browser.ts plus the config loader
├── browser.ts                        Browser-safe barrel — types, enums and the logger
├── config-loader.ts                  resolveConfig: load, validate and merge config files
├── processing-version.ts             Hash of processing/ (Node only)
├── processing/                       Generated groups and links, selectors, result names (browser-safe)
│
├── utils/
│   └── logger.ts                     Logger (the only import of tslog)
│
└── snapshot/                         Snapshot types
    ├── index.ts
    ├── filter.types.ts               TagFilter
    ├── snapshot.types.ts             InfraSnapshot
    └── cloud-providers/
        ├── index.ts
        ├── cloud-provider.types.ts   CloudProviders, CloudProviderResourceType, resource, groups
        │                             and link types
        ├── snapshot-result.types.ts  InfraSnapshotResult, InfraSnapshotCloudProviderResult
        ├── inspection-request.types.ts  Configuration of an inspection, stored in the snapshot
        └── aws/
            ├── index.ts
            ├── resource.types.ts     AwsService, AwsResourceType, AwsResource<A, M>
            ├── result.types.ts       AWSInfraSnapshotResult
            ├── inspection-request.types.ts  AWSInspectionRequestConfig
            └── resources/            Per-service `Attributes` type and resource alias
```

## Per-service resource file pattern

Each file in `src/snapshot/cloud-providers/aws/resources/` exports an `Attributes` type and a resource alias using it:

```ts
// lambda.types.ts
import type { AwsResource } from "../resource.types.js"

export type LambdaFunctionAttributes = { runtime?: string; handler?: string }

export type LambdaFunction<A extends LambdaFunctionAttributes = LambdaFunctionAttributes> =
  AwsResource<A>
```

## Adding a new AWS service

1. Add the service key to `AwsService` and the CloudFormation type to `AwsResourceType` in `src/snapshot/cloud-providers/aws/resource.types.ts`.
2. Create a per-service file in `resources/` following the pattern above.
3. Export the new types from `resources/index.ts`, `aws/index.ts` and `src/browser.ts`.

---

## After every change

Run `make lint` from the project root. This covers ESLint, Prettier, and type-check for all packages.
