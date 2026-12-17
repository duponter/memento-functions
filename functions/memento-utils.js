/**
 * Generic ES5 utility helpers for Memento Database scripts.
 *
 * Requires: none
 */
var MementoUtils = (function () {
  /**
   * Safely reads a field from a Memento Entry object, returning null when missing.
   *
   * Execute script in real time: No
   * @example MementoUtils.safeField(linkedEntry, "Naam");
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
   * @example MementoUtils.firstLink(entry(), "Lid");
   * @param {object|null} entryObj
   * @param {string} name
   * @returns {object|null}
   */
  function firstLink(entryObj, name) {
    var linked = safeField(entryObj, name);
    return Array.isArray(linked) && linked.length > 0 && linked[0] && typeof linked[0] === "object"
      ? linked[0]
      : null;
  }

  /**
   * Collapses line breaks to spaces and trims a string; returns "" for non-strings.
   *
   * Execute script in real time: No
   * @example MementoUtils.cleanLine(field("Naam"));
   * @param {*} value
   * @returns {string}
   */
  function cleanLine(value) {
    return typeof value === "string" ? value.replace(/[\r\n]+/g, " ").trim() : "";
  }

  /**
   * Returns true when a Memento field value is null, undefined, or whitespace-only.
   *
   * Execute script in real time: No
   * @example MementoUtils.isUnset(field("In"));
   * @param {*} value
   * @returns {boolean}
   */
  function isUnset(value) {
    return value == null || (typeof value === "string" && value.trim() === "");
  }

  /**
   * Rounds a number to 2 decimal places (currency precision).
   *
   * Execute script in real time: No
   * @example MementoUtils.roundCurrency(0.1 + 0.2);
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
   * @example MementoUtils.toAmount(field("Bedrag"));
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
    } else if (typeof value === "string") {
      var trimmed = value.trim();
      if (!trimmed) {
        return 0;
      }
      num = Number(/^\d+,\d+$/.test(trimmed) ? trimmed.replace(",", ".") : trimmed);
    } else {
      return 0;
    }
    return isFinite(num) && num >= 0 ? num : 0;
  }

  /**
   * Parses a Date, timestamp, or date string (local time for YYYY-MM-DD); returns null when invalid.
   *
   * Execute script in real time: No
   * @example MementoUtils.toDate(field("Datum"));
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
    if (typeof value === "number") {
      var fromNum = new Date(value);
      return isNaN(fromNum.getTime()) ? null : fromNum;
    }
    if (typeof value === "string") {
      var trimmed = value.trim();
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
   * @example MementoUtils.dayKey(field("Datum"));
   * @param {Date|string|number|null} value
   * @returns {number|null}
   */
  function dayKey(value) {
    var date = toDate(value);
    return date ? date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate() : null;
  }

  return {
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
