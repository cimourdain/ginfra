# ginfra – Backlog

This document maintain a prioritized backlog of tasks to perform, as Stories of small, ordered tasks. Its conventions are in section 0; its next part lists the questions and decisions still to review before the tasks are built. Decisions already taken are recorded in [DECISIONS.md](./DECISIONS.md). Future improvements not yet converted into tasks are in section 3.

This document is split in four parts:

0. **Conventions** — how Stories and tasks are defined and executed.
1. **Questions and decisions to review** — questions to answer (or explicitly defer) before/while building the tasks.
2. **Backlog** — the prioritized Stories and tasks, as Stories made of small, ordered tasks (see the conventions of section 0).
3. **Roadmap** — future improvements, not yet converted into Stories.

---

## 0 - Conventions

Tasks whose acceptance criteria have been verified are deleted from this file — it only tracks remaining work; the features they delivered are described in [the documentation](./docs/en/) and the packages' `AGENT.md` files. Each decision that answers a question here is moved to [DECISIONS.md](./DECISIONS.md).

### 0.1 Definitions conventions

#### 0.1.1 Story definition conventions

A Story groups the small, ordered tasks that deliver one feature or change. It lives in a priority subsection of the Backlog (§2).

**Required attributes:**

- **Title:** `Story <STORY_ID> - <NAME>`. `<STORY_ID>` is made of the initials of `<NAME>`, in uppercase (e.g. `Project tooling update` gives `PTU`).
- **Introduction:** its purpose, scope, the facts to keep in mind and the design decisions already taken. A `Refinement` task upserts it.
- **Tasks:** an ordered list of tasks (see 0.1.2). The order is the definition order, and a task's `Pre-requisites` line gives its dependencies. A Story may start with `Refinement` tasks that define and analyse its requirements and build its `Action` tasks, keeping them as atomic as possible (one small, independently verifiable change per task).

Template of a Story:

```markdown
#### Story <STORY_ID> - <NAME>

<Introduction: purpose, scope, facts to keep in mind, design decisions.>

##### <STORY_ID>-00 - Refinement - <TASK_NAME>

<A `Refinement` task, optional: see 0.1.2.>

##### <STORY_ID>-01 - Action - <TASK_NAME>

<An `Action` task, following the template of 0.1.2.>
```

#### 0.1.2 Task definition conventions

A Story's task is titled `<STORY_ID>-<TASK-ID> - <TASK_TYPE> - <TASK_NAME>`. `<TASK-ID>` is a two-digit number and `<TASK_TYPE>` is `Refinement` or `Action`.

**Task types:**

- A `Refinement` task defines and analyses the Story's requirements. It upserts the Story's introduction with its purpose, and builds the Story's `Action` tasks, keeping them as atomic as possible (one small, independently verifiable change per task), each with its `Agent` line and, when it applies, its `Format impact` line.
- An `Action` task follows the template below.

**Agent level:** every task (`Refinement` and `Action`) has an `Agent` line: `<model> / <effort> — <why>`. Pick the **cheapest** pair that can do the task reliably, to keep its token consumption minimal; a `Refinement` task sets it on each `Action` task it builds. Rule of thumb:

    | Task                                                                                                      | Agent                 |
    | --------------------------------------------------------------------------------------------------------- | --------------------- |
    | Mechanical change: rename, wording, one-file fix, doc update following a known change                     | `Haiku 5.5 / low`     |
    | Usual feature or bug fix on a few files, with its tests and docs                                          | `Sonnet 5.5 / medium` |
    | Large but well-specified work: many files, long docs rewritten to match the code                          | `Sonnet 5.5 / high`   |
    | Analysis and task writing (`Refinement`), cross-cutting refactor, data format migration, subtle matching logic | `Opus 5.5 / medium`   |
    | Only when a cheaper level failed or the design is open: deep investigation, hard debugging                | `Opus 5.5 / high`     |

    Higher levels (`xhigh`, `max`, Fable) are never set by default.

**Format impact:** a task whose change touches a data format (the snapshot, the viewer configuration and its JSON schema, the diagram configuration YAML, the Diagram View Configuration files) states it in a `Format impact` line of its template: the change, whether existing files stay readable, and the tasks it must follow. A task without a format change omits the line.

Template of an `Action` task:

```markdown
##### <STORY_ID>-<TASK-ID> - Action - <TASK_NAME>

- **Type:** Bug fix | Feature | Precision (refines an existing task).
- **Agent:** <model> / <effort> — <why this level is enough, see the agent level rule>.
- **Pre-requisites:** <The tasks it depends on, or none.>
- **Format impact:** <Optional — the data format change, the compatibility with existing files and the tasks it must follow; omitted when there is none.>
- **Context:** <Current behavior/situation and why it's a problem or what's missing.>
- **Functional description:** <Expected behavior from the user's point of view: what they should see/do/get, including edge cases and the states involved — not how to build it.>
- **Functional requirements:**
  - <Requirement 1 — one observable, verifiable expectation.>
  - <Requirement 2 — …>
- **Technical details:** <Optional — how to build it: files, data, constraints.>
- **Acceptance criteria:** <Optional — how to verify it is done.>
- **Out of scope:** <Optional — anything explicitly excluded, to avoid over-scoping the task.>
```

#### 0.1.3 Question definition conventions

A question records a point the agent can't settle alone. It is written in section 1.1 and waits there for the user's answer.

**When a question is created**, when the agent requires user input in one of these contexts:

- A confirmation or question to address following a `Refinement` task (a design point the refinement leaves open).
- A confirmation or question to address when the agent requires user input to continue a task's execution.

**Required attributes:**

- **Title:** `Q<NN> - <QUESTION_NAME>`, `<NN>` being a two-digit number, unique in the file.
- **Context:** why the question arises, with the task (or Story) it blocks or refines.
- **Examples:** concrete cases showing what each option changes for the user or the code.
- **Options:** two or more distinct options, each with its consequences; the **recommended option** is explicitly marked `(Recommended)`.
- **Response:** a placeholder the user fills in.

Template of a question:

```markdown
##### Q<NN> - <QUESTION_NAME>

- **Context:** <Why the question arises, and the task or Story it blocks or refines.>
- **Examples:** <Concrete cases illustrating the options.>
- **Options:**
  1. **<Option A> (Recommended)** — <what it means and its consequences.>
  2. **<Option B>** — <what it means and its consequences.>
- **Response:** _To be answered by the user._
```

**Upon the user's response**, the agent:

1. Completes `DECISIONS.md` with the decision (and its date), and removes the question from section 1.1.
2. Impacts the backlog: updates the Stories and tasks the response changes (their introduction, requirements, `Agent` and `Format impact` lines, pre-requisites), and unblocks the tasks that waited for it.

### 0.2 Execution conventions

#### 0.2.1 Story execution conventions

When the user asks to perform, implement or execute a Story, execute all of its tasks as follows:

- Execute the tasks in their definition order (a `Refinement` task first, then the `Action` tasks it built or completed), respecting their `Pre-requisites`.
- Execute the pre-requisite tasks too, even when they belong to other Stories.
- Use subagents to comply with each task's `Agent` model and effort level.
- When possible, parallelize the execution of tasks: only tasks with no dependency between them and no file in common may run at the same time.
- After the execution of the last task, prepare a commit message for the whole Story (see 0.2.2 for what each task does on its own).

#### 0.2.2 Task execution conventions

A task is executed when the user explicitly asks for it, or as a step of a Story execution (0.2.1).

- **Scope:** when asked to perform "the requested task(s) from TODO.md", to "continue the TODO.md", or similar open-ended phrasing, perform only the first not-yet-done task found in §2, in document order. Perform more than one task only when explicitly asked to do so.
- **Agent:** perform a task with the Claude model and effort level its `Agent` line gives (a session started with them, or a subagent given them), never a costlier one; if the task turns out harder than its level, stop and say so instead of raising it silently.
- **Post-execution actions:**
  - Ensure the impacts of the task are covered in tests (when the package has a test suite).
  - Ensure tests, lint, type checking and the build run correctly.
  - When applicable, ensure the project documentation is updated (`docs/en/`, `AGENT.md` files, `.ai/`).
  - When the executed task delivers a significant feature (or changes one), update `docs/en/` (and the feature list of `README.md` if needed).
  - Delete the executed task from this file, and its Story once it has no task left.
- **Commit message:** when the execution was triggered by an explicit user request for this task, prepare a commit message once the post-execution actions are done. A task executed as a step of a Story execution doesn't: the Story's last task does it for the whole Story.

---

## 1. Questions and decisions to review

Decisions already taken are in [DECISIONS.md](./DECISIONS.md).

### 1.1 Questions to answer before building

_No open question._

---

## 2. Backlog

Prioritized Stories and tasks.

Tasks are ordered to minimize upfront complexity. Each task is intentionally small.

### 2.1 - Priority 1

_No Story yet._

### 2.2 - Priority 2

_No Story yet._

### 2.3 - Priority 3

_No Story yet._

---

## 3. Roadmap

### Web UI

#### Diagram page

- [ ] **Share link**: share the current diagram view (specification and Diagram View Configuration) as a link. This
      first needs to define how to handle locally imported specifications, locally imported Diagram View Configurations
      and manually defined configuration.

##### Loading time

Measured on `data/snapshots/dev.json` (inspector scan of the dev account: 397 resources, 323 blocks drawn,
395 links): reading the snapshot, deriving groups and links, resolving and laying out the blocks and
drawing the SVG take about 70 ms in total. The **link router** (`lib/edge-router.ts`) takes more than 60 s
(it was stopped there): with "links overlap" on, the whole diagram is ready in under 100 ms.

Why the router is slow: each link is routed 4 times (1 pass + `REROUTE_PASSES` = 3), and every route
allocates and fills a grid of the whole canvas (`blocked`, one cell per 10 px) before running an A\* over
`cells × 4` states. Cost is about `links × 4 × canvas cells`.

- [x] **Speed up the link router** (done): the obstacle grid is counted once; the search starts in the
      box of the two ends (30 cells around) and only widens to the bounds of the link if it fails; the
      search arrays are reset only where the search went; the heap uses typed arrays; the passes stop
      when none moves a link; a canvas above 250,000 cells gets larger cells; and the router has a work
      budget (12 million search steps, about 3 s) after which the links left are drawn straight.
      Measured: `aws-showcase.json` 14.1 s → 2.7 s; `dev.json` (395 links) more than 60 s → 2.7 s, with
      90 of its longest links straight. Routes of small diagrams are as good as before (same length
      within 1 %, same failures on random layouts); unit tests in `src/lib/edge-router.test.ts`.
  - [ ] Route the long links that the budget leaves straight: one pass costs about 45 million steps on
        `dev.json`, because the congestion costs make the search visit most of its box. Options: a lower
        cost for crossing, a coarser grid for the long links only, or a visibility graph between the
        blocks instead of a grid.
- [x] **Save the processed snapshots and the diagrams** of configuration files (done): measured on `dev.json` with a
      default Diagram View Configuration, the diagram is shown after 0.9 s instead of 3.7 s.
  - [ ] Remove the results which can no longer be used.
- [ ] **Say in the UI when links are left straight** because of the router budget (today the fallback is
      silent), and offer to route only the links of the selected resource when "links on click" is on.
- [ ] **Compute the layout in a Web Worker**: the page no longer freezes while it is computed, and a
      progress message ("Routing links 120/395") replaces the single "Rendering…".
- [ ] **Draw less by default**: for a snapshot of this size, start collapsed (IAM roles and policies are
      108 of the 397 resources; API methods and deployments 61) or from an entrypoint, and let the user
      expand.
- [ ] **Move the diagram building to a backend, possibly in Rust** (to evaluate once the router has been
      fixed; the measure above says the cost is the algorithm, which a faster language would only
      shorten):
  - _Rust compiled to WebAssembly_, for the router only (a grid search on typed arrays, the kind of code
    Rust speeds up most): it stays in the browser, in a Web Worker, with no server to run. Likely
    gain: several times faster than the current TypeScript, after the same algorithmic fixes.
  - _Backend service_ (the viewer already has a small Node server in `packages/viewer/server`) that
    receives the snapshot and the options and returns the layout, or the SVG: the browser only draws.
    It allows caching by snapshot hash and sharing the result between users, and a Rust implementation
    of the whole pipeline (groups, links, layout) would be one code base to test. Cost: a server to
    deploy, a network round trip, and two implementations to keep in step while the TypeScript one is
    the reference (the specification and the rules are defined in the viewer).
  - _Precompute at scan time_: the inspector writes the layout next to the snapshot for the default
    options, and the viewer only recomputes when the options change.
  - Decision to take after the measures of the router fix: if a 400-resource diagram loads in under
    2 s in the browser, none of these is needed.
- [ ] **Cache the layout**: keep the computed layout (key: snapshot and options hash) in memory, or in
      IndexedDB between visits, so that changing only colours, theme or selection never recomputes it
      (the colours and selection already skip it; a reload does not).
- [ ] **Show where the time goes**: log the duration of each stage (groups, links, layout, routing, SVG)
      in the console, and the number of links and cells, so that a slow snapshot is explained.

##### Resource merging and grouping

- [ ] **Resource merging rules**: define merging rules in the configuration, for example to display
      a role and its attached policies as one resource of the diagram.
  - When roles are merged with their policies, the links generated by the policies are drawn from
    the merged role/policies resource.
  - The title and the attributes of the merged resource can optionally be customised.
  - Update the snapshot with this use case: two Lambda functions, each with its own role; each role
    has one dedicated policy and one policy shared by both roles.
- [ ] **Auto-grouping exclusions**: in the diagram configuration, when auto-grouping is enabled,
      define exclusions: regular expressions selecting the resources left out of auto-grouping.

##### Styling and customisation

- [ ] **Custom links style definition**: let the user style links (colour, width, dash style, arrow
      heads), globally and by rule (e.g. by link kind or by source / target resource), like the
      custom resource colours of the Style section.
- [ ] **Customise the attributes rendered on resources**: choose which attributes are shown on each
      resource block (per resource type or by rule), instead of the fixed list of the viewer config.

##### Security views

- [ ] **Cross-account permissions**: render the permissions granted to, or by, resources of other
      accounts (e.g. an IAM policy or resource policy allowing another account), with a distinct
      link style and the foreign account identified.
- [ ] **Public exposure**: render what is publicly exposed, e.g. a publicly reachable CloudFront
      distribution, API Gateway or load balancer, and a view of the VPC exposure (public subnets,
      internet gateways, security group rules open to `0.0.0.0/0`).

#### Specification

- [ ] **Generated `groups` and `links`**: cover every use case of
      [docs/en/viewer/aws/groups-and-links.md](./docs/en/viewer/aws/groups-and-links.md), the final target being to generate
      them automatically from the resource attributes.

### Repository

- [ ] **Documentation**: write the usage and contributing documentation and expose it with
      VitePress (example: the `animonitor` repository).
- [ ] **GitHub Actions**:
  - [ ] check lint, tests and conventional commits;
  - [ ] release with release-please;
  - [ ] publish the VitePress documentation as a GitHub Page.

### Backend

- [x] **Restore the inspector**: scans an AWS profile filtered on tags (`managed=terraform`), writes the
      showcase format, and is documented in [docs/en/inspector/aws/post-processing.md](docs/en/inspector/aws/post-processing.md).
