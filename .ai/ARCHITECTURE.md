# Architecture

## Repository layout

```
ginfra/
├── Makefile                  Root orchestration (install / inspect / view / build / lint)
├── README.md
├── AGENT.md                  AI agent entry point
│
└── packages/
    ├── core/                 Shared library (@ginfra/core)
    │   ├── AGENT.md              Coding requirements for this package
    │   ├── src/
    │   │   ├── index.ts          Node barrel (browser.ts is the browser-safe one)
    │   │   ├── snapshot/         Snapshot and AWS resource types
    │   │   ├── utils/logger.ts   Logger
    │   │   └── config-loader.ts  Load, validate and merge config files
    │   ├── package.json          name: "@ginfra/core"
    │   └── tsconfig.json         NodeNext, composite: true, outDir: dist
    │
    ├── inspector/
    │   ├── AGENT.md              Coding requirements for this package
    │   ├── src/
    │   │   ├── cli.ts            Commander CLI entry point (scan command)
    │   │   ├── config.ts         Configuration files
    │   │   └── aws/              Scan: inspect.ts, select.ts, collectors/ (one file per service)
    │   ├── package.json          depends on core via "file:../core"
    │   ├── tsconfig.json         typecheck only — paths alias to core/src/
    │   └── tsconfig.build.json   production build — resolves core via node_modules
    │
    └── viewer/
        ├── AGENT.md              Coding requirements for this package
        ├── src/
        │   ├── App.vue            File loader, toolbar, error banner
        │   ├── spec.types.ts      DiagramSpec, rules and selectors
        │   └── components/
        │       └── DiagramCanvas.vue   Cytoscape.js graph + detail panel
        ├── package.json
        ├── server/                Node-only dev server modules (never imported from src/)
        │   ├── viewer-diagram-engine-spec.ts   Resolution of the diagram engine spec
        │   ├── diagram-files.ts   Diagram files sources (local folders, s3://) behind /snapshots
        │   └── request-guard.ts   Guard of the dev server endpoints (Host, cross-site, Content-Type)
        ├── vite.config.ts         Vite alias for @ginfra/core → core/src/browser.ts
        └── tsconfig*.json         tsconfig.app.json paths alias for @ginfra/core
```

---

## Monorepo wiring

This repo does **not** use npm workspaces. Core is wired differently in each consumer:

| Consumer  | Typecheck                                                                    | Build / Runtime                                                                                                                       |
| --------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| inspector | `tsconfig.json` `paths` alias → `../core/src/index.ts` (no pre-build needed) | `tsconfig.build.json` resolves via `node_modules/@ginfra/core` symlink (npm `file:` dep); `make install` builds core first |
| viewer    | `tsconfig.app.json` `paths` alias → `../core/src/browser.ts`                 | Vite resolve alias → `../core/src/browser.ts`; Vite bundles directly from source, no pre-build needed                                 |

---

## Snapshot file

`snapshot.json` (or any path set via `--output` / `OUTPUT=`) is the hand-off between inspector and viewer. It is human-readable JSON and version-stamped (`"version": 1`).

The viewer reads snapshots through the Vite dev server. `vite.config.ts` serves `/snapshots`, which lists and returns the `.json` files directly in each source of `SNAPSHOTS_LOCATIONS` (default `data/snapshots/`; a local folder or an `s3://` prefix). `server/diagram-files.ts` reads the sources, and `SnapshotSelector.vue` lets the user pick one. Share links name the snapshot and its source, never its content. See `packages/viewer/AGENT.md` for the endpoints and the README for the variables.

---

## Tech stack

| Layer             | Technology                                 |
| ----------------- | ------------------------------------------ |
| Core library      | TypeScript 5, NodeNext modules             |
| Inspector runtime | Node.js ≥ 26, TypeScript 5, `tsx` (dev)    |
| AWS access        | AWS SDK v3 (`@aws-sdk/*`)                  |
| CLI parsing       | `commander` v12                            |
| Viewer framework  | Vue 3 (Composition API + `<script setup>`) |
| Viewer build      | Vite 5                                     |
| Graph rendering   | Cytoscape.js 3                             |
| Type checking     | TypeScript 5 strict mode, `vue-tsc`        |

---

## Development commands

```bash
# Install everything (also builds core so the file: symlink resolves)
make install

# Run the inspector (scans AWS, writes snapshot.json)
make inspect REGION=eu-west-1 SERVICES=lambda,ecs,sqs TAGS='Env=dev'

# Start the viewer dev server
make view                  # → http://localhost:5173

# ESLint + Prettier check + type-check core and the viewer (inspector excluded)
make lint

# Build core and the viewer for production
make build
```
