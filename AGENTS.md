# AGENTS.md

Repository guidelines for authoring and testing JavaScript libraries for **Memento Database**.

## Official Memento References

- Memento Database Wiki: <https://wiki.mementodatabase.com/>
- Memento Database Scripting Docs: <https://scripts.mementodatabase.com/>

## Repository Structure

- `functions/` — Memento-importable `.js` libraries (imported directly from a **public** GitHub repo via `Add JavaScript libraries → Repositories`, non-recursive per folder). Keep this tree strictly limited to Memento-ready `.js` files (no tests, configs, or docs):
  - `functions/<name>.js` — Generic, cross-group utility libraries.
  - `functions/<group>/<library>.js` — Library-specific functions grouped by Memento Group, one file per Memento Library (e.g., `functions/forummortsel/aanwezigheden.js`).
- `docs/` — Domain glossaries, business context, and feature specs per Memento Group (e.g., `docs/forummortsel/glossary.md`, `docs/forummortsel/aanwezigheid-wizard.md`).
- `tests/` — Unit tests mirroring `functions/` (`tests/<name>.test.js`, `tests/<group>/<library>.test.js`), executed inside an isolated sandbox (`tests/helpers/memento.js`).
- `vendor/moment.min.js` — Vendored Moment.js for local testing of libraries that require Memento's built-in `moment.min.js`.

## Hard Constraints

1. **Single external dependency:** `vendor/moment.min.js` is the **only** external dependency allowed in this repository. Do not introduce `package.json` dependencies, `node_modules`, bundlers, transpilers, or third-party test/lint packages.
2. **No build step:** Files in `functions/` are consumed directly by Memento from GitHub and executed directly by the sandbox test harness.

## Memento Runtime & Strict ES5 Rules

Memento runs scripts on the **Mozilla Rhino** JavaScript engine in a restricted sandbox and loads GitHub library files directly into the **global scope**.

Every file under `functions/` **must**:
- Be **strict ES5** plain global JavaScript:
  - Use `var` and `function (...) { ... }` only — **no** `const`, `let`, arrow functions (`=>`), template literals (`` ` ``), method shorthand, computed property keys, default parameters, `class`, spread/rest (`...`), `for...of`, generators (`function*`/`yield`), `async`/`await`, optional chaining (`?.`), nullish coalescing (`??`), `BigInt`, or numeric separators.
  - **No** `import`, `export`, `require()`, `module.exports`, or `exports.*`.
- Use **no** Node, Bun, or browser DOM APIs (`process`, `Bun`, `fs`, `path`, `fetch`, `window`, `document`, `console`, `setTimeout`, `setInterval`, `globalThis`, `Buffer`, `URL`, etc.).
- Assume `moment` is available globally **only** when `Requires: moment.min.js` is declared in the file's header JSDoc.

## Authoring Rules

- **Single namespace object per file:** Define exactly one top-level PascalCase namespace object matching the file name using `var` (e.g., `var Aanwezigheden = { ... };` in `aanwezigheden.js`). Namespace names must be unique across all files under `functions/` because Memento loads imported libraries into a shared global scope.
- **Pure functions only:** Accept all inputs as explicit parameters—never call bare Memento runtime globals (`field()`, `entry()`, `lib()`, `libByName()`, `http()`, `file()`, `message()`, `sql()`, `log()`, etc.) inside `functions/`. Keeping functions pure makes them reusable in both **JavaScript Fields** and **Triggers / Actions / Data Sources**. Entry objects passed as arguments (such as items in a Link-to-Entry `Entry[]` array or `entry()` from a Trigger/Action) may be read via `entryObj.field("...")`.
- **1-line Memento JavaScript Field integration:** Each JavaScript Field calls the namespaced function with `field(...)` arguments as its final evaluated expression (e.g., `Aanwezigheden.normalizeUitleningenBedrag(field("Hoedanigheid"), field("Uitleningen"));`). No top-level `return`, no mutation, and no Trigger/Action APIs in JavaScript Fields.
- **Null/empty safety:** Memento fields can be unset (`null` / `undefined` / `""`, or `[]` for empty Link-to-Entry fields). Handle empty and invalid inputs defensively without throwing.
- **JSDoc metadata:** Document required libraries (`Requires: moment.min.js`, or other files in `functions/`) in the file-top JSDoc, and on each public method note:
  - **`Execute script in real time:`** `No` (default) or `Yes` (required if the method depends on current time such as `moment()` with no arguments)
  - **`@example`:** the 1-line Memento call
  - Parameter and return types

## Testing & Verification

- Run `./test.sh` after every change.
- Place all tests in `tests/` mirroring `functions/` — never inside `functions/`.
- Load function files with `loadFunctions(...)` (and verify 1-line field calls with `evalFieldExpression(...)`) from `tests/helpers/memento.js`. Never import `functions/**/*.js` directly with ES `import`.
- `withMoment` defaults to `false` (matching Memento's opt-in `moment.min.js`); pass `{ withMoment: true }` only when testing libraries that require `moment.min.js`.
- For methods depending on current time (`moment()` or `new Date()`), always pass a deterministic `now` value to `loadFunctions` / `evalFieldExpression`.
- Keep `tests/memento-compat.test.js` passing for all files under `functions/`.

## Git

- Automatically commit changes on the active non-protected branch after `./test.sh` passes.
- When unable to run `git commit` yourself, always provide a proposed commit message in a fenced code block.
