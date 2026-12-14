# AGENTS.md

Repository guidelines for authoring and testing JavaScript functions for **Memento Database**.

## Repository Structure

- `functions/shared/` — Reusable pure helper scripts imported directly by Memento from GitHub (`Add JavaScript libraries → Repositories`). Keep this folder strictly limited to Memento-ready `.js` files (no tests, configs, or helper docs).
- `functions/fields/` — Memento JavaScript Field scripts (final expression returns the computed field value).
- `tests/` — Unit tests executed with Bun via an isolated Memento sandbox (`tests/helpers/memento.js`).
- `vendor/moment.min.js` — Vendored copy of Moment.js matching Memento's built-in `moment.min.js`.
- `scripts/bun.sh`, `setup.sh`, `test.sh`, `mise.toml` — Zero-prerequisite Bun bootstrap and test runners.

## Hard Constraints

1. **Single external dependency:** `vendor/moment.min.js` is the **only** external dependency allowed in this repository. Do not introduce `package.json` dependencies, `node_modules`, bundlers, transpilers, or third-party test/lint packages.
2. **No build step:** Files in `functions/` are consumed directly by Memento from GitHub and executed directly by the sandbox test harness.

## Memento Runtime & Syntax Rules

Memento runs scripts on the **Rhino** JavaScript engine in a restricted sandbox and loads GitHub library files directly into the **global scope**.

Every file under `functions/` **must**:
- Be a plain global script — **no** `import`, `export`, `require()`, `module.exports`, or `exports.*`.
- Use **no** Node, Bun, or browser DOM APIs (`process`, `Bun`, `fs`, `path`, `fetch`, `window`, `document`, `console`, `setTimeout`, etc.).
- Avoid `async` / `await` (not supported in Rhino). Core ES6 syntax (`const`, `let`, arrow functions, template literals, default parameters) is allowed when targeting latest Memento releases; avoid bleeding-edge syntax that Rhino may not support.
- Assume `moment` is available globally only when `moment.min.js` is listed as a required library.

## Authoring Rules

### Shared Helpers (`functions/shared/*.js`)

- Export capabilities via top-level `function` declarations (no module wrappers).
- Use clear, descriptive function names to avoid collisions when Memento loads multiple shared files into the same global scope.
- Keep helpers **pure**: accept values as arguments rather than calling `field(...)` directly so helpers remain reusable across Memento libraries and testable in isolation.
- Include concise JSDoc noting required libraries (e.g., `moment.min.js`) and parameter/return types.

### JavaScript Fields (`functions/fields/*.js`)

- **Limited API:** JavaScript Fields only have access to `field("Field Name")` (plus `.field(...)` on linked entry objects returned by Link-to-Entry fields), `moment` (if enabled), and attached shared library functions. Do **not** call Trigger/Action APIs (`entry()`, `lib()`, `libByName()`, `http()`, `file()`, `message()`, `log()`, etc.).
- **Read-only:** JavaScript Fields cannot mutate entry fields.
- **Last-expression return:** The result of the **last evaluated expression** becomes the field value. Never use a top-level `return` statement.
- **Null/empty safety:** Memento fields can be unset (`null` / `undefined` / `""`). Handle empty inputs defensively without throwing.
- **Mandatory header comment:** Start every field script with a JSDoc header documenting:
  - **Execution Timing:** `On Edit` (default) or `Real-time` (required whenever the script depends on current time such as `moment()` with no arguments)
  - **Required Libraries:** `moment.min.js` (if used) and any `functions/shared/*.js` files
  - **Input Fields:** exact Memento field names and expected Memento field types

## Testing & Verification

- Run `./test.sh` after every change (uses `bun` on `PATH`, `mise`, or a repo-local Bun download in `.tools/bun/`).
- Place all tests in `tests/` — never inside `functions/`.
- Load shared scripts with `loadShared(...)` and field scripts with `runField(...)` from `tests/helpers/memento.js`. Never import `functions/*.js` directly with ES `import`.
- For scripts that call `moment()` with no arguments, always pass a deterministic `now` value to `loadShared` / `runField`.
- Keep `tests/memento-compat.test.js` passing for all files under `functions/`.
