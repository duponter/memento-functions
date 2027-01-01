import { describe, expect, test } from "bun:test";
import { javaBoolean, javaDate, javaString, loadFunctions, mockEntry, toJavaArray } from "./helpers/sandbox.js";

describe("functions/utils.js", () => {
  const { Utils } = loadFunctions("utils.js");

  describe("safeField", () => {
    test("returns field value when present", () => {
      expect(Utils.safeField(mockEntry({ Naam: "Peeters" }), "Naam")).toBe("Peeters");
    });

    test("rethrows errors thrown by entry.field()", () => {
      const entryObj = {
        field(name) {
          throw new Error(`Field '${name}' was not found`);
        },
      };
      expect(() => Utils.safeField(entryObj, "Onbekend")).toThrow("Field 'Onbekend' was not found");
    });

    test.each([
      ["field is missing", mockEntry({}), "Naam"],
      ["field value is undefined", { field: () => undefined }, "Naam"],
      ["entry is null", null, "Naam"],
      ["object has no field() method", {}, "Naam"],
    ])("returns null when %s", (_name, entryObj, fieldName) => {
      expect(Utils.safeField(entryObj, fieldName)).toBeNull();
    });
  });

  describe("isArrayLike", () => {
    test.each([
      ["empty JS array", []],
      ["non-empty JS array", [1, 2]],
      ["Rhino Java Entry[] wrapper", { 0: mockEntry({ Naam: "Peeters" }), length: 1 }],
      ["empty Rhino array-like wrapper", { length: 0 }],
    ])("returns true for %s", (_name, input) => {
      expect(Utils.isArrayLike(input)).toBe(true);
    });

    test.each([
      ["null", null],
      ["undefined", undefined],
      ["number", 42],
      ["boolean", true],
      ["primitive string", "abc"],
      ["function", () => {}],
      ["boxed String", new String("abc")],
      ["Java string wrapper with numeric length", { length: 3, charAt: (i) => "abc".charAt(i), toString: () => "abc" }],
      ["plain object without length", {}],
      ["negative length", { length: -1 }],
      ["fractional length", { length: 1.5 }],
      ["NaN length", { length: Number.NaN }],
      ["Infinity length", { length: Number.POSITIVE_INFINITY }],
      ["non-numeric length", { length: "1" }],
    ])("returns false for %s", (_name, input) => {
      expect(Utils.isArrayLike(input)).toBe(false);
    });
  });

  describe("toEntryList and linkedEntries", () => {
    const entryA = mockEntry({ Naam: "Peeters" }, "id-1");
    const entryB = mockEntry({ Naam: "Janssens" }, "id-2");

    test.each([
      ["JS array filtering out null and primitive slots", [entryA, null, "x", entryB], [entryA, entryB]],
      ["Rhino Java Entry[] wrapper", toJavaArray([entryA, null, entryB]), [entryA, entryB]],
      ["single Entry object", entryA, [entryA]],
      ["empty JS array", [], []],
      ["empty Rhino Java Entry[]", toJavaArray([]), []],
      ["plain object without field()", {}, []],
      ["primitive string (not array-like)", "Peeters", []],
      ["null", null, []],
      ["undefined", undefined, []],
    ])("toEntryList handles %s", (_name, input, expected) => {
      expect(Utils.toEntryList(input)).toEqual(expected);
    });

    test.each([
      ["JS array field", mockEntry({ "Lid/Leden": [entryA, entryB] }), [entryA, entryB]],
      ["Rhino Java Entry[] field", mockEntry({ "Lid/Leden": toJavaArray([entryA, entryB]) }), [entryA, entryB]],
      ["single Entry field", mockEntry({ "Lid/Leden": entryA }), [entryA]],
      ["missing field", mockEntry({}), []],
      ["null entry", null, []],
    ])("linkedEntries handles %s", (_name, entryObj, expected) => {
      expect(Utils.linkedEntries(entryObj, "Lid/Leden")).toEqual(expected);
    });
  });

  describe("firstLink", () => {
    test("returns first linked Entry object", () => {
      const target = mockEntry({ Naam: "Peeters" });
      expect(Utils.firstLink(mockEntry({ Lid: [target] }), "Lid")).toBe(target);
    });

    test("supports Rhino Java array-like link fields", () => {
      const target = mockEntry({ Naam: "Peeters" });
      expect(Utils.firstLink(mockEntry({ Lid: { 0: target, length: 1 } }), "Lid")).toBe(target);
      expect(Utils.firstLink(mockEntry({ Lid: { length: 0 } }), "Lid")).toBeNull();
    });

    test("supports a direct single Entry object", () => {
      const target = mockEntry({ Naam: "Peeters" });
      expect(Utils.firstLink(mockEntry({ Lid: target }), "Lid")).toBe(target);
    });

    test.each([
      ["link array is empty", mockEntry({ Lid: [] })],
      ["link field is null", mockEntry({ Lid: null })],
      ["linked item is not an object", mockEntry({ Lid: ["not-an-entry"] })],
      ["link field is plain object without field()", mockEntry({ Lid: {} })],
      ["entry is null", null],
    ])("returns null when %s", (_name, entryObj) => {
      expect(Utils.firstLink(entryObj, "Lid")).toBeNull();
    });
  });

  describe("cleanLine", () => {
    test.each([
      ["trims surrounding whitespace", "  Jan  ", "Jan"],
      ["collapses LF and CRLF into spaces", "Line 1\nLine 2\r\nLine 3", "Line 1 Line 2 Line 3"],
      ["unwraps Rhino Java string wrapper", javaString("  Jan\r\nPeeters  "), "Jan Peeters"],
      ["unwraps boxed String object", new String("  Line 1\nLine 2  "), "Line 1 Line 2"],
    ])("%s", (_name, input, expected) => {
      expect(Utils.cleanLine(input)).toBe(expected);
    });

    test.each([
      ["null", null],
      ["number", 42],
    ])("returns empty string for non-string %s", (_name, input) => {
      expect(Utils.cleanLine(input)).toBe("");
    });
  });

  describe("isUnset", () => {
    test.each([
      ["null", null],
      ["undefined", undefined],
      ["empty string", ""],
      ["whitespace string", "   "],
      ["whitespace Java string wrapper", javaString("   ")],
      ["empty boxed String", new String("")],
    ])("%s is considered unset", (_name, input) => {
      expect(Utils.isUnset(input)).toBe(true);
    });

    test.each([
      ["zero", 0],
      ["false", false],
      ["non-empty string", "x"],
      ["non-empty Java string wrapper", javaString("x")],
    ])("%s is considered set", (_name, input) => {
      expect(Utils.isUnset(input)).toBe(false);
    });
  });

  describe("roundCurrency", () => {
    test.each([
      ["float addition drift to 2 decimals", 0.1 + 0.2, 0.3],
      ["half up to 2 decimals", 1.236, 1.24],
      ["whole number unchanged", 12, 12],
    ])("rounds %s", (_name, input, expected) => {
      expect(Utils.roundCurrency(input)).toBe(expected);
    });
  });

  describe("toAmount", () => {
    test.each([
      ["positive integer", 3, 3],
      ["dot-decimal string with whitespace", " 2.5 ", 2.5],
      ["European comma-decimal string", "12,50", 12.5],
      ["Java string wrapper with European decimal", javaString(" 12,50 "), 12.5],
      ["boxed String with decimal", new String("2.5"), 2.5],
    ])("parses %s", (_name, input, expected) => {
      expect(Utils.toAmount(input)).toBe(expected);
    });

    test.each([
      ["zero string", "0"],
      ["null", null],
      ["undefined", undefined],
      ["empty string", ""],
      ["whitespace string", "   "],
      ["whitespace Java string wrapper", javaString("   ")],
      ["negative number", -4],
      ["NaN", Number.NaN],
      ["Infinity", Number.POSITIVE_INFINITY],
      ["non-numeric string", "abc"],
      ["boolean", true],
      ["array", [3]],
      ["plain object", {}],
    ])("treats %s as 0", (_name, input) => {
      expect(Utils.toAmount(input)).toBe(0);
    });
  });

  describe("toDate", () => {
    test("parses Date instance, timestamp, local YYYY-MM-DD string, and Java Date/String wrappers", () => {
      const d = new Date(2026, 3, 17, 20, 0);
      expect(Utils.toDate(d)).toBe(d);
      expect(Utils.toDate(d.getTime()).getTime()).toBe(d.getTime());

      const fromJavaDate = Utils.toDate(javaDate(d));
      expect(Object.prototype.toString.call(fromJavaDate)).toBe("[object Date]");
      expect(fromJavaDate.getTime()).toBe(d.getTime());

      const isoLocal = Utils.toDate("2026-04-17");
      expect(isoLocal.getFullYear()).toBe(2026);
      expect(isoLocal.getMonth()).toBe(3);
      expect(isoLocal.getDate()).toBe(17);

      const fromJavaStr = Utils.toDate(javaString("2026-04-17"));
      expect(fromJavaStr.getFullYear()).toBe(2026);
      expect(fromJavaStr.getMonth()).toBe(3);
      expect(fromJavaStr.getDate()).toBe(17);

      const fromBoxedStr = Utils.toDate(new String("2026-04-17"));
      expect(fromBoxedStr.getFullYear()).toBe(2026);
      expect(fromBoxedStr.getMonth()).toBe(3);
      expect(fromBoxedStr.getDate()).toBe(17);
    });

    test.each([
      ["null", null],
      ["empty string", ""],
      ["whitespace", "   "],
      ["invalid Date instance", new Date(Number.NaN)],
      ["invalid Java Date wrapper", javaDate(new Date(Number.NaN))],
      ["Java Date wrapper with non-numeric getTime()", { getTime: () => "invalid" }],
      ["NaN timestamp", Number.NaN],
      ["invalid ISO calendar date", "2026-02-30"],
      ["unparseable string", "not-a-date"],
      ["plain object", {}],
    ])("rejects %s as null", (_name, input) => {
      expect(Utils.toDate(input)).toBeNull();
    });
  });

  describe("dayKey", () => {
    test.each([
      ["Date instance", new Date(2026, 3, 17, 23, 59), 20260417],
      ["ISO date string", "2026-01-05", 20260105],
    ])("computes YYYYMMDD key from %s", (_name, input, expected) => {
      expect(Utils.dayKey(input)).toBe(expected);
    });

    test.each([
      ["invalid ISO date", "2026-02-30"],
      ["null", null],
    ])("returns null for %s", (_name, input) => {
      expect(Utils.dayKey(input)).toBeNull();
    });
  });

  describe("toBoolean", () => {
    test.each([
      ["primitive true", true],
      ["Rhino java.lang.Boolean.TRUE", javaBoolean(true)],
      ["boxed Boolean(true)", new Boolean(true)],
    ])("returns true for %s", (_name, input) => {
      expect(Utils.toBoolean(input)).toBe(true);
    });

    test.each([
      ["primitive false", false],
      ["Rhino java.lang.Boolean.FALSE", javaBoolean(false)],
      ["boxed Boolean(false)", new Boolean(false)],
      ["truthy string 'true'", "true"],
      ["number 1", 1],
      ["plain object", {}],
      ["null", null],
      ["undefined", undefined],
    ])("returns false for %s", (_name, input) => {
      expect(Utils.toBoolean(input)).toBe(false);
    });
  });

  describe("isSameEntry", () => {
    const entryA = mockEntry({ Naam: "Peeters" }, "id-1");
    const entryACopy = mockEntry({ Naam: "Peeters" }, "id-1");
    const entryZeroA = mockEntry({ Naam: "Zero" }, 0);
    const entryZeroB = mockEntry({ Naam: "Zero" }, 0);
    const entryNoId = mockEntry({ Naam: "NoId" });

    test.each([
      ["same object reference", entryNoId, entryNoId],
      ["distinct objects with same string id", entryA, entryACopy],
      ["distinct objects with same numeric id 0", entryZeroA, entryZeroB],
    ])("returns true for %s", (_name, a, b) => {
      expect(Utils.isSameEntry(a, b)).toBe(true);
    });

    test.each([
      ["different ids", entryA, mockEntry({ Naam: "Peeters" }, "id-2")],
      ["one missing id", entryA, entryNoId],
      ["both empty string ids", mockEntry({}, ""), mockEntry({}, "")],
      ["null and null", null, null],
      ["undefined and undefined", undefined, undefined],
      ["matching primitives", "id-1", "id-1"],
    ])("returns false for %s", (_name, a, b) => {
      expect(Utils.isSameEntry(a, b)).toBe(false);
    });
  });

  describe("containsEntry", () => {
    const entryA = mockEntry({ Title: "Catan" }, "u-1");
    const entryACopy = mockEntry({ Title: "Catan" }, "u-1");
    const entryB = mockEntry({ Title: "Wingspan" }, "u-2");
    const entryNoId = mockEntry({ Title: "Azul" });

    test.each([
      ["same object reference in JS array", [entryB, entryNoId], entryNoId],
      ["matching id in JS array", [entryB, entryA], entryACopy],
      ["matching id in Rhino Java Entry[]", toJavaArray([null, entryA, entryB]), entryACopy],
    ])("returns true for %s", (_name, list, target) => {
      expect(Utils.containsEntry(list, target)).toBe(true);
    });

    test.each([
      ["target not in list", [entryB], entryA],
      ["empty JS array", [], entryA],
      ["empty Rhino Java Entry[]", toJavaArray([]), entryA],
      ["list is null", null, entryA],
      ["target is null", [null, entryA], null],
      ["target is primitive", [entryA], "u-1"],
    ])("returns false for %s", (_name, list, target) => {
      expect(Utils.containsEntry(list, target)).toBe(false);
    });
  });

  describe("toMementoDateMs", () => {
    const expectedNoon = new Date(2026, 3, 17, 12, 0, 0).getTime();

    test.each([
      ["Date at local midnight", new Date(2026, 3, 17, 0, 0, 0)],
      ["Date at late evening", new Date(2026, 3, 17, 23, 59, 59)],
      ["Rhino java.util.Date wrapper", javaDate(new Date(2026, 3, 17, 20, 0))],
      ["ISO date string", "2026-04-17"],
      ["epoch ms timestamp", new Date(2026, 3, 17, 8, 30).getTime()],
    ])("normalizes %s to local noon epoch ms", (_name, input) => {
      expect(Utils.toMementoDateMs(input)).toBe(expectedNoon);
    });

    test.each([
      ["null", null],
      ["undefined", undefined],
      ["invalid string", "not-a-date"],
      ["invalid Date", new Date(Number.NaN)],
    ])("returns null for %s", (_name, input) => {
      expect(Utils.toMementoDateMs(input)).toBeNull();
    });
  });

  describe("showDialog", () => {
    function makeDialogFactory() {
      const shown = [];
      const factory = function () {
        const state = { title: null, text: null, buttonLabel: null, callback: null, shown: false };
        const api = {
          title(t) {
            state.title = t;
            return api;
          },
          text(t) {
            state.text = t;
            return api;
          },
          positiveButton(label, cb) {
            state.buttonLabel = label;
            state.callback = cb;
            return api;
          },
          show() {
            state.shown = true;
            shown.push(state);
          },
        };
        return api;
      };
      return { factory, shown };
    }

    test("shows an iOS-safe single-button dialog with default 'OK' label and invokes callback", () => {
      const { factory, shown } = makeDialogFactory();
      let clicked = 0;

      expect(Utils.showDialog(factory, "Titel", "Bericht", () => { clicked += 1; })).toBe(true);
      expect(shown).toHaveLength(1);
      expect(shown[0].title).toBe("Titel");
      expect(shown[0].text).toBe("Bericht");
      expect(shown[0].buttonLabel).toBe("OK");
      expect(shown[0].shown).toBe(true);
      shown[0].callback();
      expect(clicked).toBe(1);
    });

    test("supports custom buttonLabel, nullish title/text, and missing callback", () => {
      const { factory, shown } = makeDialogFactory();

      expect(Utils.showDialog(factory, null, undefined, null, javaString(" Sluiten "))).toBe(true);
      expect(shown[0].title).toBe("");
      expect(shown[0].text).toBe("");
      expect(shown[0].buttonLabel).toBe("Sluiten");
      expect(() => shown[0].callback()).not.toThrow();
    });

    test("returns false without throwing when dialog factory is missing or not a function", () => {
      expect(Utils.showDialog(null, "Title", "Text")).toBe(false);
      expect(Utils.showDialog(undefined, "Title", "Text")).toBe(false);
      expect(Utils.showDialog({}, "Title", "Text")).toBe(false);
    });
  });

  describe("findMissingLibraries", () => {
    const readOnlyLib = { entries: () => [] };
    const readWriteLib = { entries: () => [], create: () => ({}) };

    test("returns empty array when all required libraries meet read/write capabilities", () => {
      expect(
        Utils.findMissingLibraries([
          { name: "Aanwezigheden", lib: readWriteLib, write: true },
          { name: "Uitleningen", lib: readOnlyLib, write: false },
          { name: "Collectie", lib: readOnlyLib },
        ])
      ).toEqual([]);
    });

    test("reports missing, null, read-only-when-write-required, and malformed library handles", () => {
      expect(
        Utils.findMissingLibraries([
          { name: "Aanwezigheden", lib: null, write: true },
          { name: "Lidmaatschappen", lib: readOnlyLib, write: javaBoolean(true) },
          { name: "Uitleningen", lib: {} },
          { name: javaString("Collectie"), lib: readWriteLib, write: false },
        ])
      ).toEqual(["Aanwezigheden", "Lidmaatschappen", "Uitleningen"]);
    });

    test("handles null, non-array, Rhino array-like, and malformed requirement entries defensively", () => {
      expect(Utils.findMissingLibraries(null)).toEqual([]);
      expect(Utils.findMissingLibraries("invalid")).toEqual([]);
      expect(
        Utils.findMissingLibraries(
          toJavaArray([null, {}, { name: "   ", lib: null }, { name: "Items", lib: null }])
        )
      ).toEqual(["Items"]);
    });
  });
});
