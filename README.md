# memento-functions

Strict ES5 JavaScript function libraries for [Memento Database](https://mementodatabase.com/), organized by Memento Group and Library and tested locally in an isolated sandbox using [Bun](https://bun.sh/).

- **One dependency:** only `vendor/moment.min.js` (for testing libraries that use Memento's built-in `moment.min.js`). No `package.json`, no `node_modules`, no build step.
- **Strict ES5 for Rhino:** every file in `functions/` is verified as strict ES5 global JavaScript for reliable execution across Memento Desktop, Android, and iOS.
- **Direct GitHub import:** files in `functions/` are plain global namespace objects ready for Memento's **Add JavaScript libraries → Repositories** picker.
- **Pure functions:** every function accepts raw values (or passed `Entry` objects) as arguments, making libraries reusable in both **JavaScript Fields** (as 1-line expressions) and **Triggers / Actions / Data Sources**.

## Official Memento Documentation

- [Memento Database Wiki](https://wiki.mementodatabase.com/)
- [Memento Database Scripting Documentation](https://scripts.mementodatabase.com/)

## Quick Start

Requires [mise](https://mise.jdx.dev/) (uses the Bun version pinned in `mise.toml`) or [Bun](https://bun.sh/) on your `PATH`:

```sh
./test.sh
```

## Repository Layout

```text
functions/
  <generic>.js                     # Generic cross-group libraries (optional)
  <group>/
    <library>.js                   # One file per Memento Library, exposing a global namespace object
  forummortsel/
    aanwezigheden.js               # Placeholder library exposing `Aanwezigheden`
tests/
  helpers/
    memento.js                     # Isolated VM sandbox (opt-in `moment`, deterministic clock, mock `field()`)
  memento-compat.test.js           # Enforces strict ES5, namespace, and Memento/Rhino compatibility rules
  forummortsel/
    aanwezigheden.test.js
vendor/
  moment.min.js                    # Vendored Moment.js for local sandbox testing
mise.toml                          # Pinned Bun version
test.sh                            # Runs Bun tests via mise or PATH
```

## Using in Memento Database

### 1. Import libraries from GitHub

> **Note:** Memento's GitHub **Repositories** picker requires a **public** repository and lists `.js` files from one folder at a time (non-recursively).

In a Memento script editor (**JavaScript Field**, **Trigger**, **Action**, **Shared script**, or **Custom Data Source**):
1. Select **JavaScript Libraries** (or **Add JavaScript libraries**).
2. Enable built-in **`moment.min.js`** if the library's header lists `Requires: moment.min.js`.
3. Switch to the **Repositories** tab and add the folder path(s) you need:
   - Generic libraries: `github.com/duponter/memento-functions/functions`
   - Group libraries (e.g. Forum Mortsel): `github.com/duponter/memento-functions/functions/forummortsel`
4. Select the `.js` file(s) for your library (e.g. `aanwezigheden.js`).

### 2. Call from a JavaScript Field

JavaScript Fields run in a read-only entry context with only `field("...")` and enabled JavaScript libraries (no Memento JavaScript API such as `entry()`, `lib()`, `sql()`, or `http()`). Call the namespaced function as the final expression (no `return`):

```js
Aanwezigheden.daysUntil(field("Datum"));
```

Configure the field's **Execute script in real time** toggle based on the method's JSDoc:
- **No** (default) when the calculation only depends on entry field values (runs on edit).
- **Yes** when the calculation depends on the current time (e.g. `moment()` with no arguments; runs on edit and display).

### 3. Call from Triggers, Actions, Shared Scripts, or Data Sources

Triggers, Actions, Shared Scripts, and Custom Data Sources have access to the full [Memento JavaScript API](https://scripts.mementodatabase.com/script_api/) (`entry()`, `lib()`, `libByName()`, `sql()`, `http()`, `file()`, `message()`, etc.) and can call the same pure functions by passing entry field values explicitly:

```js
var days = Aanwezigheden.daysUntil(entry().field("Datum"));
```

## Writing New Functions & Tests

1. Add generic libraries to `functions/<name>.js`, or library-specific files to `functions/<group>/<library>.js`.
2. Write **strict ES5** exposing a single top-level `var <PascalCaseName> = { ... };` namespace object with pure `methodName: function (...) { ... }` methods (no `const`/`let`, arrow functions, template literals, method shorthand, `import`/`export`, Node/Bun APIs, or bare Memento globals).
3. Mirror the path in `tests/` and test using `loadFunctions` / `evalFieldExpression` from `tests/helpers/memento.js`:

```js
import { describe, expect, test } from "bun:test";
import { evalFieldExpression, loadFunctions } from "../helpers/memento.js";

describe("functions/forummortsel/aanwezigheden.js", () => {
  test("direct pure function call", () => {
    const { Aanwezigheden } = loadFunctions("forummortsel/aanwezigheden.js", { withMoment: true });
    expect(Aanwezigheden.daysBetween(new Date(2026, 0, 1), new Date(2026, 0, 4))).toBe(3);
  });

  test("1-line Memento JavaScript Field expression", () => {
    const result = evalFieldExpression('Aanwezigheden.daysUntil(field("Datum"));', {
      functions: ["forummortsel/aanwezigheden.js"],
      withMoment: true,
      now: new Date(2026, 5, 10, 9, 0, 0),
      fields: { Datum: new Date(2026, 5, 14) },
    });
    expect(result).toBe(4);
  });
});
```

4. Run `./test.sh` to execute unit tests and the strict ES5 / Memento compatibility guardrails (`tests/memento-compat.test.js`).
