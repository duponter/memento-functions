# memento-functions

Strict ES5 JavaScript function libraries for [Memento Database](https://mementodatabase.com/), organized by Memento Group and Library and tested locally in an isolated sandbox using [Bun](https://bun.sh/).

- **One dependency:** only `vendor/moment.min.js` (for testing libraries that use Memento's built-in `moment.min.js`). No `package.json`, no `node_modules`, no build step.
- **Strict ES5 for Rhino:** every file in `functions/` is verified as strict ES5 global JavaScript for reliable execution across Memento Desktop, Android, and iOS.
- **Direct GitHub import:** files in `functions/` are plain global namespace objects ready for Memento's **Add JavaScript libraries → Repositories** picker.
- **Pure functions:** every function accepts raw values (or passed `Entry` objects) as arguments, making libraries reusable in both **JavaScript Fields** (as 1-line expressions) and **Triggers / Actions / Data Sources**.

## Official Memento Documentation

- [Memento Database Wiki](https://wiki.mementodatabase.com/)
- [Memento Database Scripting Documentation](https://scripts.mementodatabase.com/)

## Domain Documentation

- [Forum Mortsel — Glossary & Business Context (NL)](docs/forummortsel/glossary.md)
- [Forum Mortsel — Aanwezigheden Configuratie & Triggers (NL)](docs/forummortsel/aanwezigheden.md)
- [Forum Mortsel — Lidmaatschappen Configuratie & Velden (NL)](docs/forummortsel/lidmaatschappen.md)
- [Forum Mortsel — Uitleningen Configuratie & Triggers (NL)](docs/forummortsel/uitleningen.md)
- [Forum Mortsel — Aanwezigheid Wizard Spec (NL)](docs/forummortsel/aanwezigheid-wizard.md)
- [Forum Mortsel — Instellingen Library Spec (NL)](docs/forummortsel/instellingen-library.md)

## Quick Start

Requires [mise](https://mise.jdx.dev/) (uses the Bun version pinned in `mise.toml`) or [Bun](https://bun.sh/) on your `PATH`:

```sh
./test.sh
```

## Using in Memento Database

### 1. Import libraries from GitHub

> **Note:** Memento's GitHub **Repositories** picker requires a **public** repository and lists `.js` files from one folder at a time (non-recursively).

In a Memento script editor (**JavaScript Field**, **Trigger**, **Action**, **Shared script**, or **Custom Data Source**):
1. Select **JavaScript Libraries** (or **Add JavaScript libraries**).
2. Enable built-in **`moment.min.js`** if the library's header lists `Requires: moment.min.js`.
3. Switch to the **Repositories** tab and add the folder path(s) you need:
   - Generic libraries: `https://github.com/duponter/memento-functions/functions`
   - Group libraries (e.g. Forum Mortsel): `https://github.com/duponter/memento-functions/functions/forummortsel`
4. Select the `.js` file(s) for your library (e.g. `aanwezigheden.js`).

### 2. Call from a JavaScript Field

JavaScript Fields run in a read-only entry context with only `field("...")` and enabled JavaScript libraries (no Memento JavaScript API such as `entry()`, `lib()`, `sql()`, or `http()`). Call the namespaced function as the final expression (no `return`):

```js
Aanwezigheden.bijdrageForHoedanigheid(field("Hoedanigheid"), tarieven).bedrag;
```

Configure the field's **Execute script in real time** toggle based on the method's JSDoc:
- **No** (default) when the calculation only depends on entry field values (runs on edit).
- **Yes** when the calculation depends on the current time (e.g. `new Date()` or `moment()` with no arguments; runs on edit and display).

### 3. Call from Triggers, Actions, Shared Scripts, or Data Sources

Triggers, Actions, Shared Scripts, and Custom Data Sources have access to the full [Memento JavaScript API](https://scripts.mementodatabase.com/script_api/) (`entry()`, `lib()`, `libByName()`, `sql()`, `http()`, `file()`, `message()`, etc.) and call the pure library functions by passing entry data and configuration explicitly.

Example **OnCreate / OnUpdate Trigger** on `Aanwezigheden`:

```js
var tarieven = { nieuw: 0, jaarlid: 0, bezoeker: 2, individueel: 12, familie: 18, uitlening: 1 };
var rekening = { houder: "<Naam rekeninghouder>", iban: "<BE IBAN>", bic: "" };
var fields = Aanwezigheden.calculateReadOnlyFields(
  entry(),
  libByName("Uitleningen").entries(),
  tarieven,
  rekening
);

entry().set("Bijdrage", fields.bijdrage);
entry().set("Uitleningen", fields.uitleningen);
entry().set("Totaal", fields.totaal);
entry().set("Betaling", fields.betaling);
entry().set("Uitgeleende spellen", fields.uitgeleendeSpellen);
```

## Writing New Functions & Tests

1. Add generic libraries to `functions/<name>.js`, or library-specific files to `functions/<group>/<library>.js`.
2. Write **strict ES5** exposing a single top-level `var <PascalCaseName> = { ... };` (or ES5 IIFE) namespace object with pure functions (no `const`/`let`, arrow functions, template literals, method shorthand, ES2015+ prototype methods, `import`/`export`, Node/Bun APIs, or bare Memento globals).
3. Mirror the path in `tests/` and test using `loadFunctions` / `evalFieldExpression` from `tests/helpers/sandbox.js`:

```js
import { describe, expect, test } from "bun:test";
import { evalFieldExpression, loadFunctions } from "../helpers/sandbox.js";

describe("functions/forummortsel/aanwezigheden.js", () => {
  test("direct pure function call", () => {
    const { Uitleningen } = loadFunctions(["utils.js", "forummortsel/leden.js", "forummortsel/uitleningen.js"]);
    expect(Uitleningen.calculatePeriode(new Date(2026, 0, 10), new Date(2026, 3, 17))).toBe(3);
  });

  test("1-line Memento JavaScript Field expression", () => {
    const result = evalFieldExpression(
      'Aanwezigheden.normalizeUitleningenBedrag(field("Hoedanigheid"), field("Uitleningen"));',
      {
        functions: ["utils.js", "sepa-qr.js", "forummortsel/leden.js", "forummortsel/uitleningen.js", "forummortsel/aanwezigheden.js"],
        fields: { Hoedanigheid: "Eénmalig", Uitleningen: 5 },
      }
    );
    expect(result).toBe(0);
  });
});
```

4. Run `./test.sh` to execute unit tests and the strict ES5 / Memento compatibility guardrails (`tests/memento-compat.test.js`).
