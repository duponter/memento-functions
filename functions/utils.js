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
   * Normalizes a raw Link-to-Entry field value (JS array, Rhino Java Entry[], or single Entry)
   * into a plain JS array of valid Entry objects.
   *
   * Execute script in real time: No
   * @example Utils.toEntryList(field("Lid/Leden"));
   * @param {Array<object>|object|null} value
   * @returns {Array<object>}
   */
  function toEntryList(value) {
    var list = [];
    if (isArrayLike(value)) {
      for (var i = 0; i < value.length; i++) {
        if (value[i] && typeof value[i] === "object") {
          list.push(value[i]);
        }
      }
    } else if (value && typeof value === "object" && typeof value.field === "function") {
      list.push(value);
    }
    return list;
  }

  /**
   * Returns all Entry objects from a Link-to-Entry field as a plain JS array.
   *
   * Execute script in real time: No
   * @example Utils.linkedEntries(entry(), "Lid/Leden");
   * @param {object|null} entryObj
   * @param {string} name
   * @returns {Array<object>}
   */
  function linkedEntries(entryObj, name) {
    return toEntryList(safeField(entryObj, name));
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
   * Converts a date value to an epoch-millisecond timestamp at local noon (12:00:00),
   * safe for Memento Date fields in lib.create() / entry.set() across timezones; returns null when invalid.
   *
   * Execute script in real time: No
   * @example Utils.toMementoDateMs(field("Datum"));
   * @param {Date|string|number|null} value
   * @returns {number|null}
   */
  function toMementoDateMs(value) {
    var d = toDate(value);
    if (!d) {
      return null;
    }
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0).getTime();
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

  /**
   * Normalizes a JS boolean or boxed Rhino java.lang.Boolean; returns false for other values.
   *
   * Execute script in real time: No
   * @example Utils.toBoolean(arg("Alle uitleningen terug"));
   * @param {*} value
   * @returns {boolean}
   */
  function toBoolean(value) {
    if (value === true) {
      return true;
    }
    if (!value || typeof value !== "object") {
      return false;
    }
    if (Object.prototype.toString.call(value) === "[object Boolean]") {
      return value.valueOf() === true;
    }
    return typeof value.booleanValue === "function" && value.booleanValue() === true;
  }

  /**
   * Compares two Memento Entry objects by object identity or non-empty entry id.
   *
   * Execute script in real time: No
   * @example Utils.isSameEntry(entryA, entryB);
   * @param {object|null} a
   * @param {object|null} b
   * @returns {boolean}
   */
  function isSameEntry(a, b) {
    if (!a || !b || typeof a !== "object" || typeof b !== "object") {
      return false;
    }
    if (a === b) {
      return true;
    }
    var hasIdA = a.id !== null && a.id !== undefined && String(a.id) !== "";
    var hasIdB = b.id !== null && b.id !== undefined && String(b.id) !== "";
    return hasIdA && hasIdB && String(a.id) === String(b.id);
  }

  /**
   * Returns true when an array or Rhino Java Entry[] contains target (by reference or entry id).
   *
   * Execute script in real time: No
   * @example Utils.containsEntry(uitleningen, loan);
   * @param {Array<object>|null} list
   * @param {object|null} target
   * @returns {boolean}
   */
  function containsEntry(list, target) {
    if (!isArrayLike(list) || !target || typeof target !== "object") {
      return false;
    }
    for (var i = 0; i < list.length; i++) {
      if (isSameEntry(list[i], target)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Shows a cross-platform (iOS-safe) single-button Memento dialog using an explicitly passed dialog factory.
   *
   * Execute script in real time: No
   * @example Utils.showDialog(dialog, "Done", "Saved.", function () {});
   * @param {function|null} createDialog
   * @param {string|null} title
   * @param {string|null} text
   * @param {function|null} [onOk]
   * @param {string|null} [buttonLabel]
   * @returns {boolean}
   */
  function showDialog(createDialog, title, text, onOk, buttonLabel) {
    if (typeof createDialog !== "function") {
      return false;
    }
    var label = cleanLine(buttonLabel) || "OK";
    var callback = typeof onOk === "function" ? onOk : function () {};
    createDialog()
      .title(title == null ? "" : String(title))
      .text(text == null ? "" : String(text))
      .positiveButton(label, callback)
      .show();
    return true;
  }

  /**
   * Validates required Memento library handles (e.g. from libByName) and returns the names
   * of any missing or inaccessible libraries.
   *
   * Execute script in real time: No
   * @example Utils.findMissingLibraries([{ name: "Items", lib: libByName("Items"), write: true }]);
   * @param {Array<{ name: string, lib: object|null, write?: boolean }>|null} requirements
   * @returns {Array<string>}
   */
  function findMissingLibraries(requirements) {
    if (!isArrayLike(requirements)) {
      return [];
    }
    var missing = [];
    for (var i = 0; i < requirements.length; i++) {
      var req = requirements[i];
      if (!req || typeof req !== "object") {
        continue;
      }
      var name = cleanLine(req.name);
      if (!name) {
        continue;
      }
      var libObj = req.lib;
      var needsWrite = toBoolean(req.write);
      var valid =
        libObj &&
        typeof libObj === "object" &&
        typeof libObj.entries === "function" &&
        (!needsWrite || typeof libObj.create === "function");
      if (!valid) {
        missing.push(name);
      }
    }
    return missing;
  }

  return {
    isArrayLike: isArrayLike,
    safeField: safeField,
    toEntryList: toEntryList,
    linkedEntries: linkedEntries,
    firstLink: firstLink,
    cleanLine: cleanLine,
    isUnset: isUnset,
    toBoolean: toBoolean,
    isSameEntry: isSameEntry,
    containsEntry: containsEntry,
    roundCurrency: roundCurrency,
    toAmount: toAmount,
    toDate: toDate,
    toMementoDateMs: toMementoDateMs,
    dayKey: dayKey,
    showDialog: showDialog,
    findMissingLibraries: findMissingLibraries
  };
})();
