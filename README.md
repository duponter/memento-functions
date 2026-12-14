# memento-functions

Pure JavaScript function libraries for [Memento Database](https://mementodatabase.com/), organized by Memento Group and Library and tested locally in an isolated sandbox using [Bun](https://bun.sh/).

- **One dependency:** only `vendor/moment.min.js` (matching Memento's built-in `moment.min.js`). No `package.json`, no `node_modules`, no build step.
- **Direct GitHub import:** files in `functions/` are plain global namespace objects ready for Memento's **Add JavaScript libraries → Repositories** picker.
- **Pure functions, 1-line fields:** every function accepts raw values as arguments, so each Memento JavaScript Field is just a 1-line call (e.g. `Aanwezigheden.daysUntil(field("Datum"));`).
- **Zero-prerequisite setup:** `./setup.sh` and `./test.sh` work with `bun`, `mise`, or on a clean macOS/Linux machine with only `sh`, `curl`, and `unzip`.

## Quick Start

```sh
./setup.sh
```

To run tests directly at any time:

```sh
./test.sh
```

### How Bun is resolved

`./scripts/bun.sh` resolves Bun in this order:
1. `bun` already on your `PATH`
2. Repo-local `.tools/bun/bun` (gitignored)
3. `mise` (if installed, installs and executes the version pinned in `mise.toml`)
4. Automatic repo-local download of the pinned Bun release into `.tools/bun/` (requires only `curl` and `unzip`)

## Repository Layout

```text
functions/
  <generic>.js                     # Generic cross-group libraries (optional)
  <group>/
    <library>.js                   # One file per Memento Library, exposing a global namespace object
  forummortsel/
    aanwezigheden.js               # Exposes `Aanwezigheden`
tests/
  helpers/
    memento.js                     # Isolated VM sandbox providing global `moment` and mock `field()`
  memento-compat.test.js           # Verifies all files under functions/ obey Memento/Rhino rules
  forummortsel/
    aanwezigheden.test.js
vendor/
  moment.min.js                    # Vendored Moment.js matching Memento's built-in library
mise.toml                          # Pinned Bun version (single source of truth)
scripts/bun.sh                     # 3-tier Bun wrapper (PATH -> mise -> local .tools/bun)
setup.sh                           # Bootstrap Bun and run the full test suite
test.sh                            # Run Bun tests
```

## Using in Memento Database

### 1. Import libraries from GitHub

In a Memento JavaScript Field (or Trigger/Action):
1. Open the script editor and select **JavaScript Libraries** (or **Add JavaScript libraries**).
2. Enable built-in **`moment.min.js`** if the library uses dates.
3. Switch to the **Repositories** tab and add the folder path(s) you need:
   - Generic libraries: `github.com/duponter/memento-functions/functions`
   - Group libraries (e.g. Forum Mortsel): `github.com/duponter/memento-functions/functions/forummortsel`
4. Select the `.js` file(s) for your library (e.g. `aanwezigheden.js`).

### 2. Call from a JavaScript Field

Call the namespaced function as the final expression (no `return`), passing field values via `field(...)`:

```js
Aanwezigheden.daysUntil(field("Datum"));
```

Set **Execution Timing** in the field settings based on the method's JSDoc:
- **On Edit** (default) when the calculation only depends on entry field values.
- **Real-time** when the calculation depends on the current time (`moment()` with no arguments).

## Writing New Functions & Tests

1. Add generic libraries to `functions/<name>.js`, or library-specific files to `functions/<group>/<library>.js`.
2. Expose a single top-level `var <PascalCaseName> = { ... };` namespace object containing pure methods (no `import`/`export`, no Node/Bun APIs, no bare `field()` calls).
3. Mirror the path in `tests/` and test using `loadFunctions` / `evalFieldExpression` / `createLinkedEntry` from `tests/helpers/memento.js`:

```js
import { describe, expect, test } from "bun:test";
import { evalFieldExpression, loadFunctions } from "../helpers/memento.js";

describe("functions/forummortsel/aanwezigheden.js", () => {
  test("direct pure function call", () => {
    const { Aanwezigheden } = loadFunctions("forummortsel/aanwezigheden.js");
    expect(Aanwezigheden.daysBetween(new Date(2026, 0, 1), new Date(2026, 0, 4))).toBe(3);
  });

  test("1-line Memento JavaScript Field expression", () => {
    const result = evalFieldExpression('Aanwezigheden.daysUntil(field("Datum"));', {
      functions: ["forummortsel/aanwezigheden.js"],
      now: new Date(2026, 5, 10, 9, 0, 0),
      fields: { Datum: new Date(2026, 5, 14) },
    });
    expect(result).toBe(4);
  });
});
```

4. Run `./test.sh` to execute unit tests and the Memento compatibility guardrails (`tests/memento-compat.test.js`).
