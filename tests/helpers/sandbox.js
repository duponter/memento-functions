import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import vm from "node:vm";

export const REPO_ROOT = resolve(import.meta.dir, "../..");
export const FUNCTIONS_DIR = resolve(REPO_ROOT, "functions");

const MOMENT_PATH = resolve(REPO_ROOT, "vendor/moment.min.js");
const momentSource = readFileSync(MOMENT_PATH, "utf8");

const BLOCKED_GLOBALS = [
  "console",
  "globalThis",
  "Promise",
  "Proxy",
  "Reflect",
  "BigInt",
  "Symbol",
  "Map",
  "Set",
  "WeakMap",
  "WeakSet",
  "Intl",
];

function resolveFunctionPath(scriptPath) {
  return isAbsolute(scriptPath) ? scriptPath : resolve(FUNCTIONS_DIR, scriptPath);
}

function installFixedClock(ctx, now) {
  const fixedMs = new Date(now).valueOf();
  if (Number.isNaN(fixedMs)) {
    throw new Error(`Invalid 'now' timestamp: ${String(now)}`);
  }

  vm.runInContext(
    `(function (fixedMs) {
      var RealDate = Date;
      function FixedDate() {
        if (!(this instanceof FixedDate)) {
          return new RealDate(fixedMs).toString();
        }
        if (arguments.length === 0) {
          return new RealDate(fixedMs);
        }
        if (arguments.length === 1) {
          return new RealDate(arguments[0]);
        }
        return new RealDate(
          arguments[0],
          arguments[1],
          arguments.length > 2 ? arguments[2] : 1,
          arguments.length > 3 ? arguments[3] : 0,
          arguments.length > 4 ? arguments[4] : 0,
          arguments.length > 5 ? arguments[5] : 0,
          arguments.length > 6 ? arguments[6] : 0
        );
      }
      FixedDate.prototype = RealDate.prototype;
      FixedDate.UTC = RealDate.UTC;
      FixedDate.parse = RealDate.parse;
      FixedDate.now = function () { return fixedMs; };
      Object.defineProperty(this, "Date", {
        value: FixedDate,
        enumerable: false,
        configurable: true,
        writable: true,
      });
    })(${fixedMs});`,
    ctx,
    { filename: "<memento-clock>" }
  );

  return fixedMs;
}

/**
 * Creates an isolated VM context approximating Memento's Rhino ES5 sandbox.
 * Node/Bun/DOM and ES6+ globals are intentionally absent, and `moment.min.js` is opt-in.
 */
export function createMementoContext({ withMoment = false, now, fields, functions = [] } = {}) {
  const sandbox = {};
  for (const name of BLOCKED_GLOBALS) {
    Object.defineProperty(sandbox, name, {
      value: undefined,
      enumerable: false,
      configurable: true,
    });
  }

  if (fields !== undefined) {
    if (fields === null || typeof fields !== "object" || Array.isArray(fields)) {
      throw new Error("'fields' must be a plain object mapping field names to values");
    }
    sandbox.field = function field(name) {
      if (!Object.prototype.hasOwnProperty.call(fields, name)) {
        return null;
      }
      const value = fields[name];
      return value === undefined ? null : value;
    };
  }

  const ctx = vm.createContext(sandbox);
  const fixedMs = now !== undefined ? installFixedClock(ctx, now) : undefined;

  if (withMoment) {
    vm.runInContext(momentSource, ctx, { filename: MOMENT_PATH });
    if (fixedMs !== undefined) {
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
export function loadFunctions(files, { withMoment = false, now } = {}) {
  return createMementoContext({
    withMoment,
    now,
    functions: Array.isArray(files) ? files : [files],
  });
}

/**
 * Evaluates a Memento JavaScript Field expression (e.g. `Aanwezigheden.normalizeUitleningenBedrag(field("Hoedanigheid"), field("Uitleningen"));`)
 * and returns the value of the last evaluated expression.
 *
 * @param {string} expression
 * @param {{ functions?: string|string[], fields?: Record<string, unknown>, withMoment?: boolean, now?: Date|string|number }} [options]
 */
export function evalFieldExpression(
  expression,
  { functions = [], fields = {}, withMoment = false, now } = {}
) {
  const ctx = createMementoContext({ withMoment, now, fields, functions });
  return vm.runInContext(expression, ctx, { filename: "<memento-field>" });
}

/**
 * Creates a minimal read-only Memento Entry mock matching `field()` null-normalization semantics.
 *
 * @param {Record<string, unknown>} [initialFields]
 * @param {string|number} [id]
 */
export function mockEntry(initialFields = {}, id = undefined) {
  const store = { ...initialFields };
  const entry = {
    field(name) {
      if (!Object.prototype.hasOwnProperty.call(store, name)) {
        return null;
      }
      const value = store[name];
      return value === undefined ? null : value;
    },
  };
  if (id !== undefined) {
    entry.id = id;
  }
  return entry;
}

/**
 * Wraps an array as a Rhino-style Java Entry[] array-like object (Array.isArray === false).
 *
 * @template T
 * @param {T[]} items
 */
export function toJavaArray(items) {
  const arrLike = { length: items.length };
  for (let i = 0; i < items.length; i++) {
    arrLike[i] = items[i];
  }
  return arrLike;
}

/**
 * Wraps a string as a Rhino-style java.lang.String object (typeof === "object").
 *
 * @param {string} str
 */
export function javaString(str) {
  return {
    length: str.length,
    charAt(i) {
      return str.charAt(i);
    },
    toString() {
      return str;
    },
  };
}

/**
 * Wraps a boolean as a Rhino-style java.lang.Boolean object (typeof === "object").
 *
 * @param {boolean} value
 */
export function javaBoolean(value) {
  return {
    booleanValue() {
      return Boolean(value);
    },
    toString() {
      return String(Boolean(value));
    },
  };
}

/**
 * Wraps a Date as a Rhino-style java.util.Date object.
 *
 * @param {Date} date
 */
export function javaDate(date) {
  return {
    getTime() {
      return date.getTime();
    },
  };
}
