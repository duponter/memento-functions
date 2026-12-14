import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import vm from "node:vm";
import { FUNCTIONS_DIR, REPO_ROOT, createMementoContext, loadFunctions } from "./helpers/memento.js";

function collectJsFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      results.push(...collectJsFiles(fullPath));
    } else if (entry.endsWith(".js")) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
}

const DISALLOWED_PATTERNS = [
  { label: "ES module import/export", regex: /^\s*(import|export)\b/m },
  { label: "CommonJS require/module.exports", regex: /\b(require\s*\(|module\.exports\b|exports\.)/ },
  { label: "async/await (unsupported in Rhino)", regex: /\b(async\s+function|async\s*\(|await\s+)/ },
  { label: "Node/Bun/DOM globals", regex: /\b(process|Bun|window|document|console|fetch)\s*[.(]/ },
  { label: "direct bare field() call (keep functions pure)", regex: /(^|[^.\w$])field\s*\(/ },
];

describe("Memento compatibility guardrails", () => {
  const allFiles = collectJsFiles(FUNCTIONS_DIR);

  test("sandbox exposes moment and blocks Node/Bun/DOM globals", () => {
    const ctx = createMementoContext();
    expect(vm.runInContext("typeof moment", ctx)).toBe("function");

    for (const name of ["process", "Bun", "require", "fetch", "console", "module", "exports", "window", "document"]) {
      expect(vm.runInContext(`typeof ${name}`, ctx), `${name} should be undefined in sandbox`).toBe("undefined");
    }
  });

  test("finds at least one Memento function file", () => {
    expect(allFiles.length).toBeGreaterThan(0);
  });

  for (const file of allFiles) {
    const label = relative(REPO_ROOT, file);

    test(`${label} parses as a plain global script without disallowed APIs`, () => {
      const source = readFileSync(file, "utf8");
      const codeOnly = stripComments(source);

      for (const { label: ruleName, regex } of DISALLOWED_PATTERNS) {
        expect(regex.test(codeOnly), `${label} violates rule: ${ruleName}`).toBe(false);
      }

      expect(() => new vm.Script(source, { filename: file })).not.toThrow();
    });

    test(`${label} exposes a global namespace object in an isolated Memento sandbox`, () => {
      const ctx = loadFunctions(file);
      const globals = Object.keys(ctx).filter((k) => k !== "console" && k !== "moment");

      expect(globals.length, `${label} should define a top-level var namespace object`).toBeGreaterThan(0);
      for (const name of globals) {
        expect(typeof ctx[name], `${label} global '${name}' should be a namespace object`).toBe("object");
        expect(ctx[name]).not.toBeNull();
      }
    });
  }
});
