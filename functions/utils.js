/**
 * Generic ES5 utility helpers for Memento Database scripts.
 *
 * Requires: none
 */
var Utils = (function () {
  function asString(value) {
    if (typeof value === "string") {
      return value;
    }
    if (
      value != null &&
      typeof value === "object" &&
      (Object.prototype.toString.call(value) === "[object String]" || typeof value.charAt === "function")
    ) {
      return String(value);
    }
    return null;
  }

  /**
   * Returns true for JS arrays and non-string array-like objects (such as Rhino Java Entry[]).
   *
   * Execute script in real time: No
   * @example Utils.isArrayLike(entry().field("Uitleningen"));
   * @param {*} value
   * @returns {boolean}
   */
  function isArrayLike(value) {
    if (value == null || typeof value !== "object") {
      return false;
    }
    if (Array.isArray(value)) {
      return true;
    }
    if (Object.prototype.toString.call(value) === "[object String]" || typeof value.charAt === "function") {
      return false;
    }
    var len = value.length;
    return typeof len === "number" && isFinite(len) && len >= 0 && Math.floor(len) === len;
  }

  /**
   * Safely reads a field from a Memento Entry object, returning null when missing.
   *
   * Execute script in real time: No
   * @example Utils.safeField(linkedEntry, "Naam");
   * @param {object|null} entryObj
   * @param {string} name
   * @returns {*}
   */
  function safeField(entryObj, name) {
    if (!entryObj || typeof entryObj.field !== "function") {
      return null;
    }
    var value = entryObj.field(name);
    return value === undefined ? null : value;
  }

  /**
   * Returns the first Entry from a Link-to-Entry field, or null when empty.
   *
   * Execute script in real time: No
   * @example Utils.firstLink(entry(), "Lid");
   * @param {object|null} entryObj
   * @param {string} name
   * @returns {object|null}
   */
  function firstLink(entryObj, name) {
    var linked = safeField(entryObj, name);
    if (isArrayLike(linked)) {
      return linked.length > 0 && linked[0] && typeof linked[0] === "object" ? linked[0] : null;
    }
    if (linked && typeof linked === "object" && typeof linked.field === "function") {
      return linked;
    }
    return null;
  }

  /**
   * Collapses line breaks to spaces and trims a string; returns "" for non-strings.
   *
   * Execute script in real time: No
   * @example Utils.cleanLine(field("Naam"));
   * @param {*} value
   * @returns {string}
   */
  function cleanLine(value) {
    var str = asString(value);
    return str !== null ? str.replace(/[\r\n]+/g, " ").trim() : "";
  }

  /**
   * Returns true when a Memento field value is null, undefined, or whitespace-only.
   *
   * Execute script in real time: No
   * @example Utils.isUnset(field("In"));
   * @param {*} value
   * @returns {boolean}
   */
  function isUnset(value) {
    if (value == null) {
      return true;
    }
    var str = asString(value);
    return str !== null && str.trim() === "";
  }

  /**
   * Rounds a number to 2 decimal places (currency precision).
   *
   * Execute script in real time: No
   * @example Utils.roundCurrency(0.1 + 0.2);
   * @param {number} value
   * @returns {number}
   */
  function roundCurrency(value) {
    return Math.round(value * 100) / 100;
  }

  /**
   * Parses a non-negative finite number (including European comma decimals); returns 0 otherwise.
   *
   * Execute script in real time: No
   * @example Utils.toAmount(field("Bedrag"));
   * @param {number|string|null} value
   * @returns {number}
   */
  function toAmount(value) {
    if (value == null || value === "" || typeof value === "boolean") {
      return 0;
    }
    var num;
    if (typeof value === "number") {
      num = value;
    } else {
      var str = asString(value);
      if (str !== null) {
        var trimmed = str.trim();
        if (!trimmed) {
          return 0;
        }
        num = Number(/^\d+,\d+$/.test(trimmed) ? trimmed.replace(",", ".") : trimmed);
      } else {
        return 0;
      }
    }
    return isFinite(num) && num >= 0 ? num : 0;
  }

  /**
   * Parses a Date, timestamp, or date string (local time for YYYY-MM-DD); returns null when invalid.
   *
   * Execute script in real time: No
   * @example Utils.toDate(field("Datum"));
   * @param {Date|string|number|null} value
   * @returns {Date|null}
   */
  function toDate(value) {
    if (value == null) {
      return null;
    }
    if (Object.prototype.toString.call(value) === "[object Date]") {
      return isNaN(value.getTime()) ? null : value;
    }
    if (typeof value === "object" && typeof value.getTime === "function") {
      var ms = value.getTime();
      if (typeof ms !== "number" || !isFinite(ms)) {
        return null;
      }
      var fromJavaDate = new Date(ms);
      return isNaN(fromJavaDate.getTime()) ? null : fromJavaDate;
    }
    if (typeof value === "number") {
      var fromNum = new Date(value);
      return isNaN(fromNum.getTime()) ? null : fromNum;
    }
    var str = asString(value);
    if (str !== null) {
      var trimmed = str.trim();
      if (!trimmed) {
        return null;
      }
      var iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
      if (iso) {
        var y = parseInt(iso[1], 10);
        var m = parseInt(iso[2], 10) - 1;
        var d = parseInt(iso[3], 10);
        var local = new Date(y, m, d);
        return local.getFullYear() === y && local.getMonth() === m && local.getDate() === d ? local : null;
      }
      var parsed = new Date(trimmed);
      return isNaN(parsed.getTime()) ? null : parsed;
    }
    return null;
  }

  /**
   * Returns a comparable integer YYYYMMDD key for a Date's local calendar day, or null when invalid.
   *
   * Execute script in real time: No
   * @example Utils.dayKey(field("Datum"));
   * @param {Date|string|number|null} value
   * @returns {number|null}
   */
  function dayKey(value) {
    var date = toDate(value);
    return date ? date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate() : null;
  }

  return {
    isArrayLike: isArrayLike,
    safeField: safeField,
    firstLink: firstLink,
    cleanLine: cleanLine,
    isUnset: isUnset,
    roundCurrency: roundCurrency,
    toAmount: toAmount,
    toDate: toDate,
    dayKey: dayKey
  };
})();
