# Agent requirements

## Pre-Action Checklist

### 1. Read application context (only if not already loaded in this session)

When the required actions concern specific apps, read the applications specific context and standard from `src/<app>/CLAUDE.md` if not already loaded in session.

### 2. Check complexity

This step aims to minimize the token consumed by Agent actions and prevent execution of high token consuming requests.

1. Analyze the request complexity of the request:
- **Estimate** the number of files to create or modify, and the number of distinct
  concerns involved (new API, tests, docs, config changes, etc.)
- **If the scope feels too large** for a single session — high risk of running out of
  context, or requiring more than ~10 significant file edits — **stop and propose a
  split** before doing anything. Describe the proposed subtasks and ask for confirmation.
- This split proposal does not apply to the execution of a Story or task of `TODO.md`: there,
  the splitting is defined by its `Refinement` tasks (see the section below).

2. Continue to proceed once the scope is confirmed as atomic enough or user approved.


## Post-Action Checklist

### 1. Update documentation

Always keep the documentation (`docs/en/`; `README.md` only presents the project) and the relevant AI Agent files (`AGENT.md` and referenced files) up to date when adding features, commands, or configuration.

A feature of the viewer is also described in a **Features page**: `docs/en/viewer/features.md` for the features common
to every cloud provider, and `docs/en/viewer/aws/features.md` for the AWS ones (one page per provider, in its submenu).
Their format:

- One `##` section per feature (for AWS, "Wildcards" for example) and one `###` subsection per use case, titled by the
  case, not by the implementation.
- Each use case has these three elements, in this order, each starting with its bold label:
  - `**Description.**` What is configured or present in the snapshot (the permission, the ARN, the setting), written
    with the real values of the demo.
  - `**Expected result.**` What the viewer draws: the resources, groups and links, their wording, their style. Say
    what is not drawn when it matters. It describes what the demo gives, so check it by processing the demo.
  - `**Demo.**` A link to a demo snapshot, as `` [`<file>.json`](https://github.com/cimourdain/ginfra/blob/main/data/snapshots/<file>.json) ``.
- The demo is a minimal snapshot of `data/snapshots/`, named `<feature>-<use-case>.json` (`link-wildcard-` for the
  wildcards, `link-` for the other link examples, so the name says what it showcases). It must be valid against `models/snapshot.schema.json`, tracked by git (add its prefix to the exceptions
  of `.gitignore`, and to `data/snapshots/README.md`) and checked by `server/json-schemas.test.ts`.
- A use case which gives nothing (unsupported) is documented the same way, with the demo showing it.
- A page left empty has only its title.


### 2. AI Agent token consumption analysis

Inspect token consumption and flag if it is growing fast. Propose one or more mitigations:
- Spawn a subagent for the next self-contained step so its context starts clean
- Start a new session if the current context is already large
- Avoid re-reading files already read earlier in the session
- Use targeted `grep` instead of reading whole files
- Skip unchanged files — do not re-read a file unless it may have changed

---

## Executing tasks from TODO.md

When the user asks to execute tasks or Stories from [TODO.md](../TODO.md), follow the conventions
of its section 0 (definition of Stories, tasks and questions; execution and post-execution
actions). They are the only reference for this, and are applied in addition to the requirements of
this document.
