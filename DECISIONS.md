# ginfra – Decisions

Decisions answering the questions of [TODO.md](./TODO.md).

## 1. Diagram viewer

### 1.1 Resource definition panel

- **2026-12-03 — Default of the "Interactivity" option (Q01):** the panel only opens on click when
  its option is selected in "Interactivity". The option is therefore **disabled by default**.

### 1.2 Diagram files source

- **2026-12-03 — What the setting may point to (Q02):** the source is **not editable in the
  application**. The "Diagram files source" setting (Settings → "General") shows the value of
  `DIAGRAM_FILES_ALLOWED_SOURCES` (`.env`) in a read-only field. This replaces the requirement to
  define the source in the application.
- **2026-12-03 — Display of the source:** the entries are shown as a read-only list rather than in
  a field, each one tagged local or S3.
- **2026-12-03 — AWS credentials for an S3 source (Q03):** the default AWS SDK credential chain of
  the dev server, optionally narrowed by `DIAGRAM_FILES_AWS_PROFILE`. The browser neither sees nor
  chooses the credentials.
- **2026-12-03 — Source of a shared view (Q04):** the share link carries the source when it is not
  the default one, and uses it for that view only. A source which is not allowed or not reachable
  gives an error, never a fallback to another source.
- **2026-12-03 — Several entries in `DIAGRAM_FILES_ALLOWED_SOURCES` (Q05):** **all** sources are
  read and the snapshot selector merges their files. A file is therefore identified by its source
  and its name, in the selector and in share links.
- **2026-12-03 — Testing the S3 sources (Q09):** test them with **LocalStack** only
  (`make test-s3`), with **no test needing a real bucket**. This replaces the first answer (temporary
  data and role in a real bucket), before anything was created. The remaining real-bucket check
  (DFS-07) is dropped, so the IAM policy of the README is not verified against AWS.

- **2026-12-08 — Names and default folders:** "presets" are renamed **Diagram View
  Configurations**. `DIAGRAM_FILES_ALLOWED_SOURCES` becomes `SNAPSHOTS_LOCATIONS` and
  `VIEWER_PRESETS_LOCATION` becomes `VIEWER_DIAGRAM_VIEWS_CONFIG_LOCATIONS` (several entries
  accepted). The defaults are `data/snapshots`, `data/viewer/diagram-view-configs` and
  `data/viewer/config`. The last one only holds the user's files (`settings.json`, `viewer.*`): the
  built-in configuration stays in `config/`.

- **2026-12-08 — `config/` becomes `models/`:** the JSON schemas are at its root and the built-in
  configuration files in `models/defaults/`, each named after its schema (`inspector-config.*`,
  `viewer-config.*`). The user's own viewer files take the same `viewer-config.` prefix.

- **2026-12-08 — Inspections, not profiles:** an inspector configuration entry and the matching
  snapshot entry are an **inspection**, to keep "profile" for AWS profiles. The configuration key is
  `cloudProvidersInspections`, the option `-i, --cloud-provider-inspection` and the make variable
  `INSPECTION`. There was no user to migrate.

- **2026-12-08 — Processed results:** the viewer saves processed snapshots, and diagrams only for
  configurations coming from a file. The processing of a snapshot moved to `@ginfra/core`, so that
  the inspector can build the same result (`process` command).

### 1.3 Derived groups and links

- **2026-12-03 — Wording of the access links derived from IAM (Q06):** **"can access"**. Declared
  links keep their wording and win over derived ones.
- **2026-12-08 — Snapshots hold resources only:** `groups` and `links` are removed from the
  snapshot format. The viewer generates every relationship, which replaces the part of Q06 about
  declared links.
- **2026-12-03 — Links of hidden record sets (Q07):** **show the Route 53 record sets** in the
  diagram, so their links are drawn.

### 1.4 Node.js version

- **2026-12-03 — Vulnerable AWS SDK pinned for Node 18 (Q08):** **upgrade to Node.js 26**, then
  upgrade the AWS SDK and drop the pin.
