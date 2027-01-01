import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import vm from "node:vm";
import { FUNCTIONS_DIR, REPO_ROOT, createMementoContext, loadFunctions } from "./helpers/sandbox.js";

const REGEX_PRECEDING_KEYWORDS = new Set([
  "return",
  "typeof",
  "in",
  "instanceof",
  "case",
  "throw",
  "else",
  "do",
  "void",
  "delete",
  "new",
]);

const REGEX_PRECEDING_CHARS = new Set([
  "",
  "(",
  "[",
  "{",
  ",",
  ";",
  ":",
  "=",
  "!",
  "&",
  "|",
  "?",
  "+",
  "-",
  "*",
  "%",
  "~",
  "^",
  "<",
  ">",
]);

function collectAllFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      results.push(...collectAllFiles(fullPath));
    } else {
      results.push(fullPath);
    }
  }
  return results.sort();
}

function stripCommentsAndLiterals(source) {
  let out = "";
  let i = 0;
  let prevToken = "";
  const len = source.length;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    if (ch === "/" && next === "*") {
      i += 2;
      while (i < len && !(source[i] === "*" && source[i + 1] === "/")) {
        i += 1;
      }
      i += 2;
      out += " ";
      continue;
    }

    if (ch === "/" && next === "/") {
      i += 2;
      while (i < len && source[i] !== "\n") {
        i += 1;
      }
      out += " ";
      continue;
    }

    if (ch === "'" || ch === '"') {
      const quote = ch;
      i += 1;
      while (i < len && source[i] !== quote) {
        if (source[i] === "\\") {
          i += 2;
        } else {
          i += 1;
        }
      }
      i += 1;
      out += '""';
      prevToken = '""';
      continue;
    }

    if (
      ch === "/" &&
      (REGEX_PRECEDING_CHARS.has(prevToken) || REGEX_PRECEDING_KEYWORDS.has(prevToken))
    ) {
      i += 1;
      let inClass = false;
      while (i < len) {
        if (source[i] === "\\") {
          i += 2;
          continue;
        }
        if (source[i] === "[") {
          inClass = true;
        } else if (source[i] === "]") {
          inClass = false;
        } else if (source[i] === "/" && !inClass) {
          i += 1;
          break;
        }
        i += 1;
      }
      while (i < len && /[a-z]/i.test(source[i])) {
        i += 1;
      }
      out += "/ /";
      prevToken = "/";
      continue;
    }

    if (/[A-Za-z_$]/.test(ch)) {
      let word = ch;
      i += 1;
      while (i < len && /[\w$]/.test(source[i])) {
        word += source[i];
        i += 1;
      }
      out += word;
      prevToken = word;
      continue;
    }

    if (!/\s/.test(ch)) {
      prevToken = ch;
    }
    out += ch;
    i += 1;
  }

  return out;
}

const DISALLOWED_PATTERNS = [
  { label: "ES module import/export", regex: /(?:^|[^\w$.])(?:import|export)\b(?!\s*:)/ },
  { label: "CommonJS require/module.exports", regex: /(?:^|[^\w$.])(?:require\s*\(|module\.exports\b|exports\.)/ },
  { label: "ES6+ let/const (use var)", regex: /(?:^|[^\w$.])(?:const|let)\b(?!\s*:)/ },
  { label: "ES6 class", regex: /(?:^|[^\w$.])class\b(?!\s*:)/ },
  { label: "ES6 arrow function", regex: /=>/ },
  { label: "ES6 template literal", regex: /`/ },
  { label: "ES6+ spread/rest operator", regex: /\.\.\./ },
  { label: "ES2020 optional chaining or nullish coalescing", regex: /\?\.|\?\?/ },
  { label: "ES2017 async/await", regex: /(?:^|[^\w$.])(?:async\s+(?:function\b|[\w$]+\s*(?:\(|=>)|\()|await(?:\s+|\s*\())/ },
  { label: "ES6 generator", regex: /\bfunction\s*\*|(?:^|[^\w$.])yield\b(?!\s*:)/ },
  { label: "ES6 for...of loop", regex: /\bfor\s*\([^)]*\bof\b/ },
  { label: "ES6 default parameter", regex: /\bfunction(?:\s+[\w$]+)?\s*\([^)]*=/ },
  { label: "ES6 parameter destructuring", regex: /\bfunction(?:\s+[\w$]+)?\s*\([^)]*(?:\{|\[)/ },
  {
    label: "ES6 object method shorthand",
    regex: /[{,]\s*(?!if\b|for\b|while\b|switch\b|catch\b|with\b|function\b|get\b|set\b)[\w$]+\s*\([^)]*\)\s*\{/,
  },
  { label: "ES6 computed property key", regex: /[{,]\s*\[[^\]]+\]\s*:/ },
  { label: "ES2020+ BigInt or numeric separator", regex: /\b\d+n\b|\b\d+_\d+\b/ },
  { label: "ES6 destructuring assignment", regex: /\bvar\s*(?:\{|\[)/ },
  { label: "ES2016 exponentiation operator", regex: /\*\*/ },
  { label: "ES6 binary/octal literal", regex: /\b0[bBoO][0-7]+\b/ },
  {
    label: "ES2015+ prototype/static method (unsafe in Rhino ES5)",
    regex: /\.(?:includes|startsWith|endsWith|padStart|padEnd|repeat|replaceAll|find|findIndex|flat|flatMap|at)\s*\(|\b(?:Object\.(?:assign|entries|values|fromEntries)|Number\.(?:isNaN|isFinite|parseInt|parseFloat)|Array\.from)\s*\(/,
  },
  {
    label: "Node/Bun/DOM globals",
    regex: /(?:^|[^\w$.])(?:process|Bun|window|document|console|fetch|globalThis|global|Buffer|setTimeout|setInterval|clearTimeout|clearInterval|URL|XMLHttpRequest)\b(?!\s*:)/,
  },
  {
    label: "direct Memento runtime global (keep library functions pure)",
    regex: /(?:^|[^\w$.])(?:field|entry|entryDefault|buildDefaultEntry|lib|libByName|libById|http|file|message|sql|dialog|ui|notification|cancel|exit|arg|log|result)\s*\(/,
  },
  {
    label: "Memento side-effect or UI method (keep library functions pure; put Action/Trigger helpers in docs)",
    regex: /(?:(?<!Object)\.create|\.(?:set|link|unlink|trash|untrash|show|positiveButton|negativeButton|neutralButton|autoDismiss))\s*\(/,
  },
];

const IBAN_LITERAL_REGEX = /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){2,7}\b/;

const OBJECT_LITERAL_PRECEDERS = new Set(["=", "return", "(", "[", "?", ","]);

function hasEs6ShorthandProperty(codeOnly) {
  const tokens = codeOnly.match(/[\w$]+|[^\s\w$]/g) || [];
  const stack = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const prev = i > 0 ? tokens[i - 1] : "";
    const top = stack[stack.length - 1];

    if (tok === "{") {
      const isObjectLiteral =
        OBJECT_LITERAL_PRECEDERS.has(prev) || (prev === ":" && top && top.kind === "object");
      stack.push(isObjectLiteral ? { kind: "object", hasColon: false, hasTokens: false, parenDepth: 0 } : { kind: "block" });
      continue;
    }

    if (tok === "}") {
      const closed = stack.pop();
      if (closed && closed.kind === "object" && closed.hasTokens && !closed.hasColon) {
        return true;
      }
      continue;
    }

    if (!top || top.kind !== "object") {
      continue;
    }

    if (tok === "(" || tok === "[") {
      top.parenDepth += 1;
      top.hasTokens = true;
    } else if (tok === ")" || tok === "]") {
      top.parenDepth = Math.max(0, top.parenDepth - 1);
      top.hasTokens = true;
    } else if (top.parenDepth === 0 && tok === ":") {
      top.hasColon = true;
      top.hasTokens = true;
    } else if (top.parenDepth === 0 && tok === ",") {
      if (top.hasTokens && !top.hasColon) {
        return true;
      }
      top.hasColon = false;
      top.hasTokens = false;
    } else {
      top.hasTokens = true;
    }
  }

  return false;
}

function findViolations(source) {
  const codeOnly = stripCommentsAndLiterals(source);
  const violations = DISALLOWED_PATTERNS.filter(({ regex }) => regex.test(codeOnly)).map(({ label }) => label);
  if (hasEs6ShorthandProperty(codeOnly)) {
    violations.push("ES6 object property shorthand");
  }
  if (IBAN_LITERAL_REGEX.test(source)) {
    violations.push("hardcoded IBAN literal (pass rekening as parameter)");
  }
  return violations;
}

function expectedNamespaceFromFilename(file) {
  return basename(file, ".js")
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join("");
}

function parseRequires(source) {
  const headerMatch = source.match(/^\s*\/\*\*[\s\S]*?\*\//);
  if (!headerMatch) {
    return null;
  }
  const reqMatch = headerMatch[0].match(/Requires:\s*([^\n]+)/);
  if (!reqMatch) {
    return null;
  }
  const raw = reqMatch[1].trim();
  if (/^none$/i.test(raw)) {
    return [];
  }
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function declaresMomentRequirement(source) {
  const reqs = parseRequires(source);
  return Array.isArray(reqs) && reqs.includes("moment.min.js");
}

function findMissingMethodJsDoc(source, exportedNames) {
  const missing = [];
  for (const name of exportedNames) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const fnRegex = new RegExp(`(\\/\\*\\*(?:(?!\\*\\/)[\\s\\S])*\\*\\/)\\s*function\\s+${escaped}\\s*\\(`);
    const match = source.match(fnRegex);
    if (!match) {
      missing.push(`${name}: missing JSDoc block`);
      continue;
    }
    const doc = match[1];
    if (!/Execute script in real time:\s*(?:Yes|No)\b/.test(doc)) {
      missing.push(`${name}: missing 'Execute script in real time: Yes|No'`);
    }
    if (!/@example\s+\S/.test(doc)) {
      missing.push(`${name}: missing '@example'`);
    }
  }
  return missing;
}

describe("Memento ES5 compatibility guardrails", () => {
  const allEntries = collectAllFiles(FUNCTIONS_DIR);
  const allJsFiles = allEntries.filter((f) => f.endsWith(".js"));

  test("sandbox isolates Memento globals and makes moment opt-in", () => {
    const bareCtx = createMementoContext();
    expect(vm.runInContext("typeof moment", bareCtx)).toBe("undefined");

    for (const name of [
      "process",
      "Bun",
      "require",
      "fetch",
      "console",
      "module",
      "exports",
      "window",
      "document",
      "setTimeout",
      "globalThis",
      "Promise",
      "Proxy",
      "BigInt",
      "Map",
      "Set",
    ]) {
      expect(vm.runInContext(`typeof ${name}`, bareCtx), `${name} should be undefined`).toBe("undefined");
    }

    const momentCtx = createMementoContext({ withMoment: true });
    expect(vm.runInContext("typeof moment", momentCtx)).toBe("function");

    const fixedMs = new Date(2026, 5, 10, 12, 0, 0).valueOf();
    const clockCtx = createMementoContext({ now: fixedMs });
    expect(vm.runInContext("Date.now()", clockCtx)).toBe(fixedMs);
    expect(vm.runInContext("new Date().valueOf()", clockCtx)).toBe(fixedMs);
    expect(() => createMementoContext({ now: "not-a-date" })).toThrow();
  });

  test("functions/ contains only Memento-ready .js files (no stray or test files)", () => {
    expect(allEntries.length).toBeGreaterThan(0);
    for (const file of allEntries) {
      const label = relative(REPO_ROOT, file);
      expect(file.endsWith(".js"), `${label} must be a .js file`).toBe(true);
      expect(file.endsWith(".test.js"), `${label} belongs in tests/, not functions/`).toBe(false);
    }
  });

  test("strict ES5 sensor catches disallowed syntax/globals and accepts valid ES5", () => {
    const disallowedSamples = [
      "var x = 1; const y = 2;",
      "let x = 1;",
      "var f = () => 1;",
      "var s = `hello`;",
      "var o = { fn(a) { return a; } };",
      "var o = { [k]: 1 };",
      "function f(a = 1) { return a; }",
      "class Foo {}",
      "var a = [1, ...b];",
      "var a = x?.y ?? 1;",
      "var o = { async fn() {} };",
      "async function f() { return await(1); }",
      "for (var x of arr) {}",
      "setTimeout(fn, 0);",
      'field("Datum");',
      "entry();",
      'libByName("Test");',
      'var url = "https://example.com"; const leaked = 1;',
      "// /*\nfetch('x');\n// */",
      "async/**/function f() {}",
      "var a = [1, 2].includes(1);",
      "var s = x.startsWith('a');",
      "var o = Object.assign({}, a);",
      "var { a } = obj;",
      "var o = { a, b: 1 };",
      "var o = { a: 1, b };",
      "function f({ a }) { return a; }",
      "function f([a]) { return a; }",
      "var p = 2 ** 3;",
      'var iban = "BE68 5390 0754 7034";',
      'entryObj.set("In", 123);',
      'libObj.create({ Datum: 123 });',
      'entryObj.link("Lid", lid);',
      "entryObj.show();",
      'dlg.positiveButton("OK", fn);',
      'dlg.negativeButton("Cancel", fn);',
    ];

    for (const sample of disallowedSamples) {
      expect(findViolations(sample).length, `should flag: ${sample}`).toBeGreaterThan(0);
    }

    const validEs5 = `
      var Sample = {
        run: function (linkedEntry, items) {
          var map = Object.create(null);
          var url = "https://example.com/field(x)";
          var re = /foo\\/bar/i;
          if (linkedEntry && map) {
            while (items.length > 0) {
              return linkedEntry.field("Name") + url + re.test("foo/bar");
            }
          }
          return null;
        }
      };
    `;
    expect(findViolations(validEs5)).toEqual([]);
  });

  test("no duplicate top-level namespace names across functions/", () => {
    const seen = new Map();
    for (const file of allJsFiles) {
      const ns = expectedNamespaceFromFilename(file);
      const label = relative(REPO_ROOT, file);
      expect(seen.has(ns), `Duplicate namespace '${ns}' in ${label} and ${seen.get(ns)}`).toBe(false);
      seen.set(ns, label);
    }
  });

  const namespaceToRelPath = new Map(
    allJsFiles.map((file) => [expectedNamespaceFromFilename(file), relative(FUNCTIONS_DIR, file).replace(/\\/g, "/")])
  );

  for (const file of allJsFiles) {
    const label = relative(REPO_ROOT, file);
    const expectedNamespace = expectedNamespaceFromFilename(file);

    test(`${label} is strict ES5 with no disallowed globals`, () => {
      const source = readFileSync(file, "utf8");
      expect(findViolations(source), `${label} compatibility violations`).toEqual([]);
      expect(() => new vm.Script(source, { filename: file })).not.toThrow();
    });

    test(`${label} declares accurate Requires: metadata and JSDoc on all exported methods`, () => {
      const source = readFileSync(file, "utf8");
      const codeOnly = stripCommentsAndLiterals(source);
      const reqs = parseRequires(source);
      expect(reqs, `${label} must declare a file-top JSDoc 'Requires:' line`).not.toBeNull();

      for (const req of reqs) {
        if (req !== "moment.min.js") {
          expect(existsSync(resolve(FUNCTIONS_DIR, req)), `${label} Requires missing file '${req}'`).toBe(true);
        }
      }

      if (/\bmoment\b/.test(codeOnly)) {
        expect(reqs.includes("moment.min.js"), `${label} uses moment without declaring 'Requires: moment.min.js'`).toBe(
          true
        );
      }

      for (const [otherNs, otherRelPath] of namespaceToRelPath.entries()) {
        if (otherNs === expectedNamespace) {
          continue;
        }
        const usageRegex = new RegExp(`(?:^|[^\\w$.])${otherNs}\\.`);
        if (usageRegex.test(codeOnly)) {
          expect(
            reqs.includes(otherRelPath),
            `${label} calls ${otherNs}.* without declaring '${otherRelPath}' in Requires:`
          ).toBe(true);
        }
      }

      const ctx = loadFunctions(file, { withMoment: declaresMomentRequirement(source) });
      const exportedMethods = Object.keys(ctx[expectedNamespace]).filter(
        (k) => typeof ctx[expectedNamespace][k] === "function"
      );
      expect(findMissingMethodJsDoc(source, exportedMethods), `${label} exported method JSDoc`).toEqual([]);
    });

    test(`${label} exposes only '${expectedNamespace}' in an isolated Memento sandbox`, () => {
      const source = readFileSync(file, "utf8");
      const requiresMoment = declaresMomentRequirement(source);
      const ctx = loadFunctions(file, { withMoment: requiresMoment });
      const globals = Object.keys(ctx).filter((k) => k !== "moment");

      expect(globals).toEqual([expectedNamespace]);
      expect(typeof ctx[expectedNamespace]).toBe("object");
      expect(ctx[expectedNamespace]).not.toBeNull();
      expect(Array.isArray(ctx[expectedNamespace])).toBe(false);
    });
  }
});
