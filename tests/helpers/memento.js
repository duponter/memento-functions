import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import vm from "node:vm";

export const REPO_ROOT = resolve(import.meta.dir, "../..");
export const FUNCTIONS_DIR = resolve(REPO_ROOT, "functions");

const MOMENT_PATH = resolve(REPO_ROOT, "vendor/moment.min.js");
const momentSource = readFileSync(MOMENT_PATH, "utf8");

function resolveFunctionPath(scriptPath) {
  return isAbsolute(scriptPath) ? scriptPath : resolve(FUNCTIONS_DIR, scriptPath);
}

/**
 * Creates a mock linked Memento Entry object for Link-to-Entry fields.
 *
 * @param {Record<string, unknown>} fields
 */
export function createLinkedEntry(fields = {}) {
  return {
    field(name) {
      return Object.prototype.hasOwnProperty.call(fields, name) ? fields[name] : null;
    },
  };
}

/**
 * Creates an isolated VM context approximating Memento's JavaScript sandbox.
 * Node/Bun globals (require, process, Bun, fetch, console, etc.) are intentionally absent.
 */
export function createMementoContext({ withMoment = true, now, fields, functions = [] } = {}) {
  const sandbox = {
    console: undefined,
  };

  if (fields !== undefined) {
    sandbox.field = function field(name) {
      return Object.prototype.hasOwnProperty.call(fields, name) ? fields[name] : null;
    };
  }

  const ctx = vm.createContext(sandbox);

  if (withMoment) {
    vm.runInContext(momentSource, ctx, { filename: MOMENT_PATH });
    if (now !== undefined) {
      const fixedMs = new Date(now).valueOf();
      if (Number.isNaN(fixedMs)) {
        throw new Error(`Invalid 'now' timestamp: ${String(now)}`);
      }
      ctx.moment.now = () => fixedMs;
    }
  }

  const fileList = Array.isArray(functions) ? functions : [functions];
  for (const script of fileList) {
    const fullPath = resolveFunctionPath(script);
    const source = readFileSync(fullPath, "utf8");
    vm.runInContext(source, ctx, { filename: fullPath });
  }

  return ctx;
}

/**
 * Loads one or more Memento function library files into a clean sandbox without `field()`.
 *
 * @param {string|string[]} files - File path(s) relative to functions/
 * @param {{ withMoment?: boolean, now?: Date|string|number }} [options]
 */
export function loadFunctions(files, options = {}) {
  return createMementoContext({
    ...options,
    functions: Array.isArray(files) ? files : [files],
  });
}

/**
 * Evaluates a Memento JavaScript Field expression (e.g. `Aanwezigheden.daysUntil(field("Datum"))`)
 * and returns the value of the last evaluated expression.
 *
 * @param {string} expression
 * @param {{ functions?: string|string[], fields?: Record<string, unknown>, withMoment?: boolean, now?: Date|string|number }} [options]
 */
export function evalFieldExpression(expression, { functions = [], fields = {}, withMoment = true, now } = {}) {
  const ctx = createMementoContext({ withMoment, now, fields, functions });
  return vm.runInContext(expression, ctx, { filename: "<memento-field>" });
}
