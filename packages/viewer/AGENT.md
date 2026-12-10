# Viewer package — coding requirements

## How to extend the viewer with a new visual style

- **Node color for a new service**: add to `SERVICE_COLORS` in `packages/viewer/src/components/DiagramCanvas.vue`.
- **New layout**: change the `layout` option in `initCy()` in `DiagramCanvas.vue`.
- **Resource definition panel**: `src/components/ResourceDefinitionPanel.vue`, opened by `DiagramCanvas.vue` for the selected resource when `showDefinitionOnClick` is enabled. It shows the resource as stored in the snapshot (`getAwsGraph`), not the drawn one.

## Theming & icons

- **Colours come from design tokens only**: `--c-*` for the application UI (`src/theme/tokens.css`) and `--dg-*` for the drawn diagram (`src/theme/diagram.css`). Never write a raw colour in a component, in `renderer.ts` or in `models/defaults/viewer-diagram-engine-spec.defaults.json` (use `var(--dg-…)`; only per-service brand border colours are literal).
- The default theme is **Nord (Polar Night)**: the `:root` token block. Another theme = a `:root[data-theme="<id>"]` block overriding some tokens, registered in `src/theme/index.ts` (`themes`, `applyTheme`; the chosen one is a setting, `src/lib/settings.ts`). Users can override single tokens at runtime with `setThemeTokens`.
- **The diagram theme is independent from the application theme**: default is a light, high-contrast set designed on its own (not derived from Nord). Another diagram theme = a `:root[data-diagram-theme="<id>"]` block, registered in `diagramThemes` (`src/theme/index.ts`). Groups are filled with their border colour; their titles pick the most readable of `--dg-text-on-dark` / `--dg-text-on-light`.
- `src/theme/theme.css` restyles the Bulma components (buttons, inputs, modal, tags…) with tokens, so components need no colours of their own.
- **Service icons** (`icon.src` of the render rules) are not drawn on the blocks: `groupIcon` (`lib/layout.ts`) puts one before the name of a group whose resources are all of one service.
- **There is one notion of group** (`lib/layout.ts`): a container of resources and / or groups (`LayoutContainer.groupKey`, `nested`). Accounts and regions are resources turned into containers (`kind`), never configurable; every other group (`kind: "group"`) is a consistent set of resources, from a `GroupRule` (with an optional `parent`, built by `GroupTree`) or generated. A group without parent is in the region of its resources, so it is repeated per region.
- **Auto-generated groups are by service, then split** (`generatedGroups`): one group per REST API (`apigateway/api/<name>`), for the resources whose ARN is under `/restapis/<id>`, itself split by type; the others (domain names, usage plans, API keys can be shared between APIs) get one group per type (`<service>/<Type>`). Outside an API, a single type is not boxed. Group rules and the `ungrouped` group are not split. `spec.layout` places sibling groups of any level: a `TableCell` names them by key or whole-key regex and sets their `direction` / `splitAfter` (`arranged`); `spec.arrangement` only places the top ones. A `GroupRule` with `generated` is no group of its own: it renames or moves the generated service group of its key (`GroupTree.autoGroup`).
- **Application icons are Material Icons**: use `<MIcon name="save" />` (`src/components/MIcon.vue`), never emoji or text glyphs.

---

## Vite wiring

The viewer resolves `@ginfra/core` directly from source via a Vite alias in `vite.config.ts`:

```
@ginfra/core → ../core/src/browser.ts (browser-safe entry; Node-only config loaders are only in index.ts)
```

No pre-build of core is needed — Vite bundles from source at dev and build time. The same alias is mirrored in `tsconfig.app.json` `paths` for type-checking.

## Dev server endpoints

`vite.config.ts` serves `/snapshots`, `/locations.json`, `/diagram-configurations`, `/settings.json`, `/processed` and `/viewer-diagram-engine-spec.json`. Their Node-only modules are in `server/` (never import them from `src/`), type-checked through `tsconfig.node.json`. `server/lambda.ts` serves the same endpoints, read-only, for the Lambda zip (`make build-viewer-lambda`): keep it in step.

- **Every endpoint middleware calls `guardRequest` (`server/request-guard.ts`) first.** It refuses cross-site requests and unknown `Host` headers (`403`) and `POST` / `PUT` without `Content-Type: application/json` (`415`). The middlewares run before Vite's own `Host` and CORS checks, so nothing else protects them. Never set `server.allowedHosts` to `true`.
- **Snapshots** (`server/diagram-files.ts`, `DiagramFiles`): one provider per entry of `SNAPSHOTS_LOCATIONS` (default `data/snapshots`), either a local folder (relative paths resolved from the project root) or `s3://<bucket>/<prefix>`. Only the `.json` files directly in each source are listed, not recursively.
  - `GET /snapshots` (or `/snapshots/`) → `200 { files: [{ source, name }], errors: [{ source, error }] }`. Files are sorted by name, latest first. A source which cannot be listed goes to `errors` and does not fail the request.
  - `GET /snapshots/<name>?source=<entry>` → `200` with the file content (`application/json`, streamed). `source` defaults to `data/snapshots` and must be a configured entry, as written (otherwise `403`).
  - Errors are `{ error }`: `400` invalid name (not a plain `.json` base name, or bad URL encoding), `403` source not configured, `404` file not found, `502` source unreachable (missing folder, S3 failure), `500` other failures.
- **Locations**: `GET /locations.json` → `200 { config, configWritable, diagramConfigurations, writableDiagramConfigurations, snapshots, processed }`, the entries as configured when the server started and whether they can be written. Other methods get `405` (`Allow: GET`).
- **Diagram Configurations** (`server/viewer-files.ts`, `ViewerFiles`): the entries of `VIEWER_DIAGRAM_CONFIGURATIONS_LOCATIONS` (default `data/viewer/diagram-configurations`).
  - `GET /diagram-configurations` → `200 { files: [{ source, file, name, description, writable }], errors }`; `GET /diagram-configurations/<file>?source=<entry>` → its content (`source` defaults to the first entry).
  - `POST ?source=<entry>` creates one there, by default in the first writable entry (`409` if it exists); `PUT` and `DELETE` on `/<file>?source=<entry>` change it (`405` when the entry is not writable).
- **Settings**: `GET /settings.json` → the settings of the file of `VIEWER_APP_SETTINGS_FILEPATH` (else the file of `data/viewer/app-settings` no other extends, created when there is none), merged with the files it `extends`; `PUT` updates the keys given (`null` removes one), `405` when the location is not a local folder. When it cannot be written, changes last until the page is reloaded.
- **Processed results**: `GET /processed/<name>` → the result saved in `VIEWER_PROCESSED_DIAGRAM_LOCATION` (`404` without one); `PUT` saves one (`405` when the location is not a local folder). Names come from `resultName` / `processedSnapshotName` of `@ginfra/core`: the inspector writes processed snapshots under the same ones. `lib/diagram-cache.ts` is the browser side. A diagram result is named after a hash of `src/lib/` and of the processing code (`virtual:pipeline-version` in `vite.config.ts`): code changing a layout must stay in one of them.
- **S3 sources**: with `DIAGRAM_FILES_AWS_PROFILE`, the credentials are read from that profile; otherwise from the default credential chain. The region is `DIAGRAM_FILES_AWS_REGION`, else the one of the profile. After a failure, the next request reads the credentials again. Requests are limited to about 3 s to connect and 5 s per request, with 2 attempts.
- **Share links** (`src/lib/share-link.ts`): `?snapshot=<name>&source=<entry>&config=<base64url JSON>`. The content is never in the link; `source` is written only when it is not `data/snapshots`.

---

## Diagram engine spec

The `DiagramSpec` (render rules and style defaults) is resolved at dev-server startup by `resolveDiagramEngineSpec` (`server/viewer-diagram-engine-spec.ts`) and served at `/viewer-diagram-engine-spec.json`. The browser's `spec-loader.ts` fetches that endpoint.

Config is resolved by deep-merging, in order, then validating the merged result (so a file only holds what it changes):
1. All `models/defaults/viewer-diagram-engine-spec.*` files from the project root (sorted alphabetically).
2. The file of `VIEWER_DIAGRAM_ENGINE_SPEC_LOCATION` (default `data/viewer/diagram-engine-spec`): `diagram-engine-spec.json` (`.yaml`/`.yml` too when local), else the only file (`ViewerFiles.specFile`).
3. Paths from the `VIEWER_SPECS_OVERRIDES` environment variable (comma-separated local paths or remote URLs).

To add rendering rules for a new service, add a rule object to `models/defaults/viewer-diagram-engine-spec.defaults.json`. The `attributes` a block shows are attribute keys or dot paths into them (`AliasTarget.DNSName`, shown as `DNSName`).

## Generated links and groups

`processSnapshot` (`packages/core/src/processing/`, shared with the inspector) builds the graph from the snapshot resources (a snapshot holds no relationships) in this order: `withDerivedGroups`, `withAttributeLinks`, `withStatementLinks`, `withWildcardLinks`, `withContainmentLinks`. Each link records in `sources` the attributes it was read from (none for containment links), which the definition panel lists (`lib/resource-links.ts`). Each only adds to the previous ones: no link between two resources already linked in that direction (whatever the wording), no parent for a resource which has one.

- **Wildcard permissions** (`wildcard-links.ts`): core only says which resources a permission covers (`patternLinks`) or why none (`unresolved`), as groups depend on the diagram. `layout.ts` (`linksToGroups`) turns a pattern link into edges to the smallest group(s) holding its targets; such an edge end is a container id, which the router takes as an `areas` entry (not an obstacle for other links).
- **Attribute links** (`spec.attributeLinks`): `attribute` is a dot path going through lists (`arn` reads the resource ARN); statement objects which are not `Allow`, or use `NotAction` / `NotResource`, are not read. Options: `ignoreSuffix`, `through` (chain of references to intermediate resources), `target` (`match`, the `attribute` compared instead of the ARN, `extract` regular expression). A new wording needs its mirror in `link-labels.ts`.
- **Derived resource parents** (`derived-groups.ts`): ordered parent rules, the first match wins (API `path`, then ARN prefix, then account / region of the ARN). Both region ARN forms (showcase and inspector) are handled.
- After a change of the rule types (`src/spec.types.ts`, or `processing/rules.ts` and `selector.ts` of core), run `make schema`. CI fails when the committed schema is out of date. `ts-json-schema-generator` is pinned: 2.10 marks more fields as required, so partial config files would be refused.

---

## Diagram Configurations

Entrypoint / exclusion / grouping / collapsing rules can be saved as JSON Diagram Configurations (`{ name, description, options }`, where `options` is a `DiagramOptions` from `src/lib/options.ts`), by default in `data/viewer/diagram-configurations/*.json`. The "Diagram Configuration" panel loads them on demand. Only `aws-showcase.json` is tracked by git; the others stay local. They are never merged into the spec of every snapshot, unlike the `viewer-diagram-engine-spec.*` files.

---

## JSON schemas

`models/` holds four schemas, all shown in the documentation. `viewer-diagram-engine-spec` is generated (`make schema`). The others are hand-written and must be changed with their format: `diagram-configuration` with `src/lib/advanced-config.ts`, `snapshot` with the types of `packages/core/src/snapshot/`, `inspector-config` with `packages/inspector/src/config.ts`. Their tests (`server/json-schemas.test.ts`, the inspector's `config.test.ts`) compare them with the parsers and the examples.

---

## After every change

Run `make lint` from the project root. This covers ESLint, Prettier, and type-check for all packages.

After a change of `server/diagram-files.ts`, also run `make test-s3` (needs Docker). Its tests (`server/*.s3.test.ts`) run on the test runner and type stripping of Node, so the code they import must use erasable TypeScript only (no parameter property, enum or namespace). Never write a test which needs a real bucket ([DECISIONS.md](../../DECISIONS.md) section 1.2). IAM permissions are not testable with LocalStack.

## Diagram configuration panel (advanced mode)

- The "Diagram Configuration" panel has a Basic / Advanced toggle (Basic is not implemented yet: the old per-section form is kept in `DiagramOptionsForm.vue` behind `mode === 'basic'`).
- Advanced mode edits a YAML text (JSON is not implemented yet). `src/lib/advanced-config.ts` (`parseAdvancedConfig`) validates it and returns either `DiagramOptions` or a list of `{ path, message }` errors; **Apply** only updates the diagram when there is no error. The applied text is stored in `DiagramOptions.config`, so Diagram Configurations and share links carry it.
- The format specification shown in the "Spec" tab of the panel's help is `CONFIG_HELP` in the same file: update it with the parser.
- Mapping to the engine: `diagram.filters` → `spec.filters.include` (attribute/regex selectors, AND), `groups.<key>` → `GroupRule` (`key`, `parent`, AND filters; `generated` for a service key), `layout` → `spec.layout` (nested `TableLayout` placed by `layout.ts`, `placeGroups`), styles → `--dg-*` tokens / `resourceColors`, `styles.resources.default.spacing` → `spec.blockSpacing`.
- The custom resource styles are listed in the page footer (`DiagramLegend.vue`), under their optional `name`. The downloaded image draws them below the diagram (`export-image.ts`); both build their items with `lib/legend.ts`.
- Valid but not rendered yet (reported as warnings): font sizes and per-group `style`. Custom link and group styles are future work.
