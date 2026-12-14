# memento-functions

Reusable JavaScript helpers and JavaScript Field scripts for [Memento Database](https://mementodatabase.com/), tested locally in an isolated sandbox using [Bun](https://bun.sh/).

- **One dependency:** only `vendor/moment.min.js` (matching Memento's built-in `moment.min.js`). No `package.json`, no `node_modules`, no build step.
- **Direct GitHub import:** files in `functions/shared/` are plain global scripts ready for Memento's **Add JavaScript libraries → Repositories** picker.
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
  shared/                  # Pure helper functions imported directly by Memento from GitHub
    date-helpers.js
  fields/                  # Memento JavaScript Field scripts (last expression returns field value)
    days-until-due.js
tests/
  helpers/
    memento.js             # Isolated VM sandbox providing global `moment` and mock `field()`
  memento-compat.test.js   # Verifies all files under functions/ obey Memento/Rhino rules
  date-helpers.test.js
  days-until-due.test.js
vendor/
  moment.min.js            # Vendored Moment.js matching Memento's built-in library
mise.toml                  # Pinned Bun version (single source of truth)
scripts/bun.sh             # 3-tier Bun wrapper (PATH -> mise -> local .tools/bun)
setup.sh                   # Bootstrap Bun and run the full test suite
test.sh                    # Run Bun tests
```

## Using in Memento Database

### 1. Import shared helpers from GitHub

In a Memento JavaScript Field (or Trigger/Action):
1. Open the script editor and select **JavaScript Libraries** (or **Add JavaScript libraries**).
2. Enable built-in **`moment.min.js`** if the script uses dates.
3. Switch to the **Repositories** tab and add:
   ```text
   github.com/duponter/memento-functions/functions/shared
   ```
4. Select the helper file(s) you need (for example, `date-helpers.js`).

### 2. Configure a JavaScript Field

1. Copy the script body from `functions/fields/<script>.js` into your Memento JavaScript Field.
2. Check the script's header comment for:
   - **Required Libraries** (`moment.min.js` and any `functions/shared/*.js` files)
   - **Input Fields** (exact Memento field names and types)
   - **Execution Timing**:
     - **On Edit** (default) for calculations that only depend on entry fields
     - **Real-time** for scripts that depend on the current time (`moment()` with no arguments)

## Writing New Functions & Tests

1. Put reusable pure logic in `functions/shared/<name>.js` as plain top-level `function` declarations (no `import`/`export`, no Node/Bun APIs).
2. Put JavaScript Field scripts in `functions/fields/<name>.js`, ending with the expression whose value Memento should store.
3. Add tests in `tests/<name>.test.js` using `loadShared`, `runField`, and `createLinkedEntry` from `tests/helpers/memento.js`:

```js
import { describe, expect, test } from "bun:test";
import { loadShared, runField } from "./helpers/memento.js";

describe("my helper", () => {
  test("runs inside Memento sandbox", () => {
    const { daysBetween } = loadShared("date-helpers.js");
    expect(daysBetween(new Date(2026, 0, 1), new Date(2026, 0, 4))).toBe(3);
  });

  test("evaluates a JavaScript Field with deterministic time", () => {
    const result = runField("days-until-due.js", {
      shared: ["date-helpers.js"],
      now: new Date(2026, 5, 10, 9, 0, 0),
      fields: { "Due Date": new Date(2026, 5, 14) },
    });
    expect(result).toBe(4);
  });
});
```

4. Run `./test.sh` to run unit tests and the Memento compatibility checks (`tests/memento-compat.test.js`).
