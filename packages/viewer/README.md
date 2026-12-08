# Diagram

Browser-based architecture diagram viewer built with **Vue 3 + Vite + TypeScript**. Renders a static SVG diagram from `InfraSnapshot` JSON files produced by the [inspector](../inspector/README.md).

## Features

- **Auto-loaded snapshot** — the latest file in `data/snapshots/` is loaded automatically on startup
- **Snapshot selector** — pick any snapshot from the `data/snapshots/` directory or upload a local file
- **Filter bar** — filter by service, resource type, or tag without re-running the inspector
- **Block-based SVG diagram** — service containers stacked vertically, resources within each container arranged horizontally; edges drawn from resource relationships
- **Official AWS icons** — Architecture Service Icons from the AWS icon package
- **Declarative spec system** — rendering rules, styles, and layout controlled by a JSON spec (see below)

## Prerequisites

| Requirement | Version |
| ----------- | ------- |
| Node.js     | ≥ 26    |

```bash
npm install
```

## Usage

```bash
# Development server (auto-loads data/snapshots/ directory)
npm run dev
# → http://localhost:5173

# Production build
npm run build   # output in dist/

# Type-check
npm run typecheck
```

---

## Diagram specification

The diagram is driven by a **three-tier cascade of JSON spec files**:

```
default-spec.json  (built-in)
      ↓  merged with
DIAGRAM_SPEC_OVERRIDES files  (team / project level)
      ↓  merged with
per-ARN overrides inside any spec file
```

### Default specification

The built-in spec lives at:

```
diagram/src/config/default-spec.json
```

It defines the **global defaults** (block colors, border styles, font sizes, arrow shapes) and **per-service rules** (which icon to show, which attributes to print inside the block, which resource types to hide by default).

You should not edit this file directly. Use an override file instead so your changes survive upgrades.

### Override files — `DIAGRAM_SPEC_OVERRIDES`

Set the environment variable `DIAGRAM_SPEC_OVERRIDES` to a comma-separated list of sources. Each entry can be:

| Entry type | Example |
| --- | --- |
| Local file | `/home/user/specs/prod.json` |
| Local directory | `./team-specs/` (all `*.json` files inside, alphabetical order) |
| HTTP / S3 URL | `https://bucket.s3.eu-west-1.amazonaws.com/spec.json` |

```bash
# .env (project root)
DIAGRAM_SPEC_OVERRIDES=./specs/prod-overrides.json,./specs/team/
```

Override files are **merged on top of the defaults** in left-to-right order:

- `rules` — appended after default rules (evaluated last → highest specificity)
- `overrides` (keyed by ARN) — per-ARN patch, wins over everything
- `defaults.block / link / container` — shallow-merged
- `filters.include / exclude` — arrays are concatenated

See [`.env.example`](../.env.example) for full documentation of the variable.

### Override file format

All fields are optional — only include what you want to change.

```json
{
  "filters": {
    "exclude": [
      { "resourceType": "AWS::EC2::Subnet" }
    ]
  },

  "defaults": {
    "block": {
      "borderRadius": 4,
      "font": { "size": 10 }
    }
  },

  "rules": [
    {
      "comment": "Highlight platform-team resources with a blue border",
      "match": { "tag": { "key": "team", "value": "platform" } },
      "render": {
        "as": "block",
        "style": { "borderColor": "#3182ce", "background": "#ebf8ff" }
      }
    },
    {
      "comment": "Treat SNS→SQS subscriptions as arrows instead of boxes",
      "match": { "resourceType": "AWS::SNS::Subscription" },
      "render": {
        "as": "link",
        "from": { "service": "sns" },
        "to":   { "service": "sqs" },
        "label": { "attribute": "Protocol" },
        "style": { "color": "#e7157b", "style": "dashed" },
        "direction": "forward"
      }
    },
    {
      "comment": "Hide Route 53 record sets (too granular)",
      "match": { "resourceType": "AWS::Route53::RecordSet" },
      "render": { "as": "hidden" }
    }
  ],

  "overrides": {
    "arn:aws:lambda:eu-west-1:123456789012:function:my-authorizer": {
      "as": "block",
      "attributes": ["runtime", "timeout"],
      "style": { "borderColor": "#f59e0b", "background": "#fffbeb" },
      "position": { "type": "absolute", "x": 80, "y": 200 }
    },
    "arn:aws:apigateway:eu-west-1::rest-apis/abc123xyz": {
      "as": "block",
      "position": {
        "type": "overlap",
        "anchor": { "service": "lambda" },
        "dx": -16,
        "dy": -16
      }
    }
  }
}
```

### Rule `match` selectors

A `match` value is either a single selector or an array of selectors (AND logic):

| Selector | Matches |
| --- | --- |
| `{ "service": "lambda" }` | All resources of that AWS service |
| `{ "resourceType": "AWS::Lambda::Function" }` | Specific CloudFormation type |
| `{ "tag": { "key": "env", "value": "prod" } }` | Resources with that tag key/value |
| `{ "tag": { "key": "managed" } }` | Resources with that tag key (any value) |
| `{ "arn": "arn:aws:..." }` | Exact ARN match |

### `render` decision types

| `as` | Required fields | Effect |
| --- | --- | --- |
| `"block"` | — | Rendered as a box inside its service container |
| `"link"` | `from`, `to` | Rendered as an arrow between two resources |
| `"hidden"` | — | Excluded from the diagram |

---

## Architecture

```
src/
  config/
    default-spec.json       Built-in diagram spec (defaults + per-service rules)
  types/
    spec.ts                 TypeScript types for DiagramSpec, Rule, Selector, …
  lib/
    spec-loader.ts          Fetches + merges default spec with DIAGRAM_SPEC_OVERRIDES files
    selector.ts             Selector matching logic
    filter.ts               Spec-filter + UI active-filter pipeline
    rule-resolver.ts        Resolves each resource → block | link | hidden
    layout.ts               ELK.js compound graph layout (service containers → resources)
    renderer.ts             SVG string generation from layout result
  components/
    SnapshotSelector.vue    Snapshot dropdown + file upload
    FilterForm.vue          Service / type / tag filter bar
    DiagramCanvas.vue       Orchestrates pipeline → renders SVG
  App.vue                   Navbar (Bulma) + hero + filter section + diagram
```
