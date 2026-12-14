# AGENTS.md

Repository guidelines for authoring and testing JavaScript functions for **Memento Database**.

## Repository Structure

- `functions/` — Memento-importable `.js` libraries (imported directly from GitHub via `Add JavaScript libraries → Repositories`). Keep this tree strictly limited to Memento-ready `.js` files (no tests, configs, or helper docs):
  - `functions/<name>.js` — Generic, cross-group utility libraries.
  - `functions/<group>/<library>.js` — Library-specific functions grouped by Memento Group, one file per Memento Library (e.g., `functions/forummortsel/aanwezigheden.js`).
- `tests/` — Unit tests mirroring `functions/` (`tests/<name>.test.js`, `tests/<group>/<library>.test.js`), executed with Bun inside an isolated Memento sandbox (`tests/helpers/memento.js`).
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
- Avoid `async` / `await` (not supported in Rhino). Core ES6 syntax (`const`, `let`, arrow functions, template literals, default parameters, method shorthand) is allowed when targeting latest Memento releases; avoid bleeding-edge syntax that Rhino may not support.
- Assume `moment` is available globally only when `moment.min.js` is listed as a required library.

## Authoring Rules

- **Namespace object per file:** Define a single top-level PascalCase namespace object matching the file name using `var` (e.g., `var Aanwezigheden = { ... };` in `aanwezigheden.js`). Use `var` (not `const`/`let`) for the top-level namespace binding so it attaches reliably to the global object across Memento's Rhino script loader and the test VM sandbox; `const`/`let` inside methods is fine.
- **Pure functions only:** Accept all inputs as explicit parameters—never call bare `field(...)` (or Trigger/Action globals like `entry()`, `lib()`, `http()`, `file()`, `message()`) inside `functions/`. Linked entry objects passed as arguments may be read via `linkedEntry.field("...")`.
- **1-line Memento integration:** Each Memento JavaScript Field calls the namespaced function with `field(...)` arguments as its final evaluated expression (e.g., `Aanwezigheden.daysUntil(field("Datum"));`). No top-level `return`.
- **Null/empty safety:** Memento fields can be unset (`null` / `undefined` / `""`). Handle empty inputs defensively without throwing.
- **JSDoc metadata:** Document required libraries (`moment.min.js`, or other files in `functions/`) at the file top, and on each public method note:
  - **Execution Timing:** `On Edit` (default) or `Real-time` (required if the method depends on current time such as `moment()` with no arguments)
  - **`@example`:** the 1-line Memento JavaScript Field call
  - Parameter and return types

## Testing & Verification

- Run `./test.sh` after every change (uses `bun` on `PATH`, `mise`, or a repo-local Bun download in `.tools/bun/`).
- Place all tests in `tests/` mirroring `functions/` — never inside `functions/`.
- Load function files with `loadFunctions(...)` (and optionally verify 1-line field calls with `evalFieldExpression(...)`) from `tests/helpers/memento.js`. Never import `functions/**/*.js` directly with ES `import`.
- For methods that call `moment()` with no arguments, always pass a deterministic `now` value to `loadFunctions` / `evalFieldExpression`.
- Keep `tests/memento-compat.test.js` passing for all files under `functions/`.

## Git

- Run `./test.sh` before committing.
- When unable to run `git commit` yourself, always provide a proposed commit message in a fenced code block.
