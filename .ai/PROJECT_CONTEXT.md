# Project context

## What this project is

Three-part toolchain for visualising live AWS infrastructure:

1. **`core/`** — Shared TypeScript library (`@ginfra/core`). Defines enums, generic types, per-service typed attribute definitions, and the `InfraSnapshot` schema consumed by both other packages.
2. **`inspector/`** — Node.js TypeScript CLI. Calls AWS SDK v3 APIs, applies scope filters (service / resource type / tags), and writes an `InfraSnapshot` JSON file.
3. **`viewer/`** — Vue 3 + Vite + TypeScript browser app. Loads the snapshot file and renders a Cytoscape.js interactive graph.

The inspector and viewer are otherwise independent — inspector runs in a terminal, viewer runs in a browser.
