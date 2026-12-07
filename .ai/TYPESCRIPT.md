# TypeScript coding requirements

These requirements apply to **every TypeScript file** in this repository unless the user explicitly requests otherwise.

---

## 1. Follow TypeScript best practices by default

Unless the user explicitly asks for a shortcut or prototype, always apply the following:

- Prefer `const` over `let`; never use `var`.
- Use ES module syntax (`import` / `export`); never use CommonJS (`require` / `module.exports`).
- Prefer named exports over default exports.
- Use `readonly` on properties that are never reassigned after construction.
- Use `as const` on literal objects and arrays instead of widening their type.
- Use optional chaining (`?.`) and nullish coalescing (`??`) rather than manual null checks.
- Prefer `for...of` over index-based `for` loops when only values are needed.
- Never use `any` without an accompanying `// eslint-disable-next-line` comment that explains why.
- Never use the `Function` type; always spell out the signature explicitly.
- Never use non-null assertion (`!`) unless the surrounding code makes nullability structurally impossible; add a comment explaining why when you do.
- Avoid type assertions (`as Foo`) unless bridging a boundary where the type cannot be expressed (e.g. generics initialisation); add a comment.
- Prefer `unknown` over `any` when the type is genuinely unknown at the call-site.

---

## 2. Precise and valid typing

### 2.1 Type as precisely as possible

- Prefer specific union types (`"a" | "b"`) over `string` where the domain is closed.
- Prefer `Record<K, V>` over `{ [key: string]: V }` when `K` is a known union or enum.
- Use mapped types, conditional types, and template literal types to derive types from existing ones rather than duplicating them manually.
- Use generics to capture relationships between parameters and return types rather than widening to `unknown`.
- Avoid widening return types: the declared return type must be at least as narrow as what the function actually returns.

### 2.2 Always validate types after any code update

After **every** code change to a TypeScript file:

1. Run the type-checker for the affected package:
   - `node packages/<pkg>/node_modules/typescript/bin/tsc -p packages/<pkg>/tsconfig.json --noEmit`
2. Confirm zero errors before presenting the result to the user.
3. If errors appear, fix them before finishing — never leave a change in a type-error state.

---

## 3. Docstrings

### 3.1 Every function and class must have a JSDoc docstring

- Use `/** … */` JSDoc syntax (not `//` comments) above every exported or `protected`/`public` class, method, and standalone function.
- Private methods should also have a short docstring unless the name is entirely self-evident.

Minimum docstring content:
- **One-sentence summary** of what the function/class does.
- `@param` tags for every non-obvious parameter.
- `@returns` tag when the return value is non-trivial or the return type alone is not self-explanatory.
- `@throws` tag when the function throws under documented conditions.

Example:
```ts
/**
 * Resolves the ARN of a region resource, staging it first if it has not yet
 * been added to the inspection result.
 *
 * @param regionId  - AWS region identifier, e.g. `"eu-west-1"`.
 * @param accountId - 12-digit AWS account ID that owns the region resource.
 * @returns The canonical ARN for the region resource.
 */
protected async getAwsRegion(regionId: string, accountId: string): Promise<string> { … }
```

### 3.2 Keep docstrings in sync with code

After any code change:

- Review the docstring of every **directly modified** function or class.
- Review the docstrings of any **callers or overrides** whose behaviour are affected.
- Update `@param`, `@returns`, and `@throws` tags to match the new signature or behaviour.
- If a function is deleted, ensure its callers' docstrings no longer reference it.

---

## 4. Formatting — Prettier

All TypeScript files are formatted with **Prettier 3**. The project-wide configuration (`.prettierrc`) is:

| Option | Value | Effect |
|---|---|---|
| `semi` | `false` | No semicolons |
| `singleQuote` | `false` | Double quotes for strings |
| `trailingComma` | `"es5"` | Trailing commas in multi-line objects, arrays, and function parameters |
| `printWidth` | `100` | Soft line-length limit |
| `tabWidth` | `2` | Two-space indentation |
| `arrowParens` | `"always"` | Always parenthesise arrow-function parameters |

### Rules for produced code

- **No semicolons** at the end of statements.
- **Double quotes** for all string literals (template literals `` ` `` are fine when interpolation is needed).
- **Trailing commas** on every final item of a multi-line array, object, destructure, or function parameter list.
- **Indent with 2 spaces**; never use tabs.
- **Wrap lines at 100 characters**; break before that limit when a long expression would exceed it.
- Arrow functions with a single parameter **must** include parentheses: `(x) => x` not `x => x`.

### Validate formatting after every change

```bash
# Auto-fix formatting (safe to run before committing):
cd packages/<pkg> && npm run format

# Check only (fails if any file is not formatted):
cd packages/<pkg> && npm run format:check
```

Or validate all packages at once from the project root:
```bash
make lint   # runs ESLint + Prettier check + typecheck for all packages
make format # auto-formats all packages
```

---

## 5. Linting — ESLint

Each package uses **ESLint 9 flat config** with the following layers (applied in order):

1. `sharedIgnores` — ignores `**/dist/**`, `**/node_modules/**`, `**/public/**`
2. `tseslint.configs.recommended` — full `@typescript-eslint` recommended ruleset
3. `sharedTypeScriptRules` — project-wide overrides (see below)
4. `eslint-config-prettier` — disables all ESLint rules that conflict with Prettier

### Project-wide rule overrides (`sharedTypeScriptRules`)

| Rule | Level | Detail |
|---|---|---|
| `@typescript-eslint/no-unused-vars` | error | Unused variables are errors; prefix with `_` to suppress (e.g. `_unused`) |
| `@typescript-eslint/explicit-function-return-type` | off | Return types are encouraged but not enforced by the linter |
| `@typescript-eslint/no-explicit-any` | warn | Using `any` produces a warning; suppress with `// eslint-disable-next-line @typescript-eslint/no-explicit-any` and a reason comment on the preceding line |

### Key rules inherited from `tseslint.configs.recommended`

- `@typescript-eslint/no-namespace` — **error**: TypeScript `namespace` and `module` blocks are banned.
- `@typescript-eslint/ban-types` / `no-unsafe-*` — **error/warn**: Bans `Function`, `Object`, `{}` as types.
- `@typescript-eslint/no-require-imports` — **error**: CommonJS `require()` is banned.
- Standard JS rules (no-undef, no-unused-vars equivalent via TS rule, etc.) as inherited.

### Rules for produced code

- Never leave a `no-unused-vars` violation: either remove the variable or prefix it with `_`.
- Never introduce a bare `any` without a disable comment and explanation.
- Never use `namespace` or `module` blocks.
- Never use `require()`.
- `Function` as a type is banned — always spell out the full signature.

### Validate linting after every change

```bash
cd packages/<pkg> && npm run lint
```

Or all packages at once:
```bash
make lint
```

ESLint must report **zero errors** before presenting a result. Warnings on pre-existing `@typescript-eslint/no-explicit-any` usages in untouched code are acceptable, but any new `any` introduced by a change must have a disable comment with a rationale.

---

## 6. Logging

### 6.1 Logger abstraction — `core/src/utils/logger.ts`

All logging in this repository goes through the `Logger` class exported from `@ginfra/core`. **Never import `tslog` (or any other logging library) directly** outside of `packages/core/src/utils/logger.ts`.

The abstraction exists so the underlying library (currently `tslog`) can be replaced by editing that single file without touching any call-site. The public surface of `Logger` must remain stable when switching libraries:

| Method | Purpose |
|---|---|
| `new Logger(name)` | Create a root logger identified by `name` (e.g. a module path) |
| `logger.getSubLogger(name)` | Create a child logger; names are chained (`parent > child`) in output |
| `logger.trace(...args)` | Lowest-level tracing (rarely needed) |
| `logger.debug(...args)` | Step-by-step execution detail |
| `logger.info(...args)` | Significant lifecycle events (inspection started, resource count, etc.) |
| `logger.warn(...args)` | Unexpected but recoverable situations |
| `logger.error(...args)` | Errors that will (or just did) cause a throw |
| `logger.fatal(...args)` | Unrecoverable process-level failures |

If a new logging capability is needed (e.g. structured metadata, child-logger options), **extend `Logger` in `core/src/utils/logger.ts`** rather than reaching into the underlying library.

### 6.2 Logger instantiation pattern

Every file and every class instance must have its own logger so output clearly identifies the origin:

```ts
// ── Top of each file ────────────────────────────────────────────────────────
// One module-level root logger per file, named after its path relative to src/.
const fileLogger = new Logger("cloud-providers/inspector.class")

// ── Inside each class constructor ───────────────────────────────────────────
// Override / assign a per-instance child so the class name appears in every log.
protected logger: Logger

constructor(...) {
  this.logger = fileLogger.getSubLogger(this.constructor.name)
}
```

- The **file-level logger name** must match the file's path relative to `src/` (without the `.ts` extension), using forward slashes, e.g. `"cloud-providers/aws/inspector.class"`.
- The **instance logger** is always a sub-logger of the file logger, named with `this.constructor.name` so subclasses automatically use their own name.
- Plain module-level functions (outside a class) use `fileLogger` directly.

### 6.3 Required log coverage

Every piece of functional code (functions, methods, generators) must include at minimum:

#### `debug` — one per meaningful execution step

Log a `debug` message at the start of each logical unit of work and after each significant intermediate result. The message must be descriptive enough to trace execution without reading the source:

```ts
// ✅ good — states what is about to happen and with what inputs
this.logger.debug(`Fetching Lambda functions in region ${region}`)

// ✅ good — states what was obtained
this.logger.debug(`Found ${functions.length} Lambda function(s)`)

// ❌ too vague
this.logger.debug("fetching...")
```

#### `error` — immediately before every `throw`

Before **every** `throw new Error(...)`, log an `error` containing:
1. A human-readable description of what went wrong.
2. All context variables needed to reproduce or diagnose the problem (IDs, ARNs, config values, etc.).

```ts
// ✅ correct — error logged with full context before throw
this.logger.error("STS GetCallerIdentity returned no account ID", { region, config: this.request })
throw new Error("STS GetCallerIdentity did not return an account ID")

// ❌ wrong — throw without a preceding error log
throw new Error("STS GetCallerIdentity did not return an account ID")
```

The `throw` line must immediately follow the `this.logger.error(...)` call — no intervening logic.

#### `info` — lifecycle milestones

Use `info` for coarse-grained progress that is useful in production logs: inspection started/completed, resource counts, account resolved. Do not use `info` inside tight loops.

#### `warn` — recovered errors

Use `warn` when a non-fatal problem is caught and execution continues (e.g. tag resolution fails, permissions are insufficient for an optional field). Include the caught error object as the second argument:

```ts
} catch (err) {
  this.logger.warn("Could not resolve tags; continuing without them", { arn, err })
}
```

### 6.4 Validate logging compliance after any change

After modifying any function or method:

1. Check that every `throw` is preceded by `this.logger.error(...)` (or `fileLogger.error(...)` for module-level code) with context.
2. Check that each logical step has at least one `debug` log.
3. Check that no `import` from `tslog` or any other logging library was introduced outside `core/src/utils/logger.ts`.
