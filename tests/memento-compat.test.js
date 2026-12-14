import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import vm from "node:vm";
import { FIELDS_DIR, REPO_ROOT, SHARED_DIR, createMementoContext, loadShared } from "./helpers/memento.js";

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

const DISALLOWED_PATTERNS = [
  { label: "ES module import/export", regex: /^\s*(import|export)\b/m },
  { label: "CommonJS require/module.exports", regex: /\b(require\s*\(|module\.exports\b|exports\.)/ },
  { label: "async/await (unsupported in Rhino)", regex: /\b(async\s+function|async\s*\(|await\s+)/ },
  { label: "Node/Bun/DOM globals", regex: /\b(process|Bun|window|document|console|fetch)\s*[.(]/ },
];

describe("Memento compatibility guardrails", () => {
  const sharedFiles = collectJsFiles(SHARED_DIR);
  const fieldFiles = collectJsFiles(FIELDS_DIR);
  const allFiles = [...sharedFiles, ...fieldFiles];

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

    test(`${label} parses as a plain script without disallowed APIs or syntax`, () => {
      const source = readFileSync(file, "utf8");

      for (const { label: ruleName, regex } of DISALLOWED_PATTERNS) {
        expect(regex.test(source), `${label} violates rule: ${ruleName}`).toBe(false);
      }

      expect(() => new vm.Script(source, { filename: file })).not.toThrow();
    });
  }

  for (const file of sharedFiles) {
    const label = relative(REPO_ROOT, file);

    test(`${label} loads cleanly in an isolated Memento sandbox without field()`, () => {
      expect(() => loadShared(file)).not.toThrow();
    });
  }
});
