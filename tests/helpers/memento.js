import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import vm from "node:vm";

export const REPO_ROOT = resolve(import.meta.dir, "../..");
export const SHARED_DIR = resolve(REPO_ROOT, "functions/shared");
export const FIELDS_DIR = resolve(REPO_ROOT, "functions/fields");

const MOMENT_PATH = resolve(REPO_ROOT, "vendor/moment.min.js");
const momentSource = readFileSync(MOMENT_PATH, "utf8");

function resolveScriptPath(baseDir, scriptPath) {
  return isAbsolute(scriptPath) ? scriptPath : resolve(baseDir, scriptPath);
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
export function createMementoContext({ withMoment = true, now, fields, shared = [] } = {}) {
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

  const sharedList = Array.isArray(shared) ? shared : [shared];
  for (const script of sharedList) {
    const fullPath = resolveScriptPath(SHARED_DIR, script);
    const source = readFileSync(fullPath, "utf8");
    vm.runInContext(source, ctx, { filename: fullPath });
  }

  return ctx;
}

/**
 * Loads one or more shared Memento helper files into a clean sandbox without `field()`.
 *
 * @param {string|string[]} files - File name(s) relative to functions/shared/
 * @param {{ withMoment?: boolean, now?: Date|string|number }} [options]
 */
export function loadShared(files, options = {}) {
  return createMementoContext({
    ...options,
    shared: Array.isArray(files) ? files : [files],
  });
}

/**
 * Executes a Memento JavaScript Field script and returns the value of its last evaluated expression.
 *
 * @param {string} fieldFile - File name relative to functions/fields/
 * @param {{ fields?: Record<string, unknown>, shared?: string|string[], withMoment?: boolean, now?: Date|string|number }} [options]
 */
export function runField(fieldFile, { fields = {}, shared = [], withMoment = true, now } = {}) {
  const ctx = createMementoContext({ withMoment, now, fields, shared });
  const fullPath = resolveScriptPath(FIELDS_DIR, fieldFile);
  const source = readFileSync(fullPath, "utf8");
  return vm.runInContext(source, ctx, { filename: fullPath });
}
