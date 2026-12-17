import { describe, expect, test } from "bun:test";
import { loadFunctions, mockEntry } from "./helpers/sandbox.js";

describe("functions/memento-utils.js", () => {
  const { MementoUtils } = loadFunctions("memento-utils.js");

  describe("safeField", () => {
    test("returns field value when present", () => {
      expect(MementoUtils.safeField(mockEntry({ Naam: "Peeters" }), "Naam")).toBe("Peeters");
    });

    test.each([
      ["field is missing", mockEntry({}), "Naam"],
      ["field value is undefined", { field: () => undefined }, "Naam"],
      ["entry is null", null, "Naam"],
      ["object has no field() method", {}, "Naam"],
    ])("returns null when %s", (_name, entryObj, fieldName) => {
      expect(MementoUtils.safeField(entryObj, fieldName)).toBeNull();
    });
  });

  describe("firstLink", () => {
    test("returns first linked Entry object", () => {
      const target = mockEntry({ Naam: "Peeters" });
      expect(MementoUtils.firstLink(mockEntry({ Lid: [target] }), "Lid")).toBe(target);
    });

    test.each([
      ["link array is empty", mockEntry({ Lid: [] })],
      ["link field is null", mockEntry({ Lid: null })],
      ["linked item is not an object", mockEntry({ Lid: ["not-an-entry"] })],
      ["entry is null", null],
    ])("returns null when %s", (_name, entryObj) => {
      expect(MementoUtils.firstLink(entryObj, "Lid")).toBeNull();
    });
  });

  describe("cleanLine", () => {
    test.each([
      ["trims surrounding whitespace", "  Jan  ", "Jan"],
      ["collapses LF and CRLF into spaces", "Line 1\nLine 2\r\nLine 3", "Line 1 Line 2 Line 3"],
    ])("%s", (_name, input, expected) => {
      expect(MementoUtils.cleanLine(input)).toBe(expected);
    });

    test.each([
      ["null", null],
      ["number", 42],
    ])("returns empty string for non-string %s", (_name, input) => {
      expect(MementoUtils.cleanLine(input)).toBe("");
    });
  });

  describe("isUnset", () => {
    test.each([
      ["null", null],
      ["undefined", undefined],
      ["empty string", ""],
      ["whitespace string", "   "],
    ])("%s is considered unset", (_name, input) => {
      expect(MementoUtils.isUnset(input)).toBe(true);
    });

    test.each([
      ["zero", 0],
      ["false", false],
      ["non-empty string", "x"],
    ])("%s is considered set", (_name, input) => {
      expect(MementoUtils.isUnset(input)).toBe(false);
    });
  });

  describe("roundCurrency", () => {
    test.each([
      ["float addition drift to 2 decimals", 0.1 + 0.2, 0.3],
      ["half up to 2 decimals", 1.236, 1.24],
      ["whole number unchanged", 12, 12],
    ])("rounds %s", (_name, input, expected) => {
      expect(MementoUtils.roundCurrency(input)).toBe(expected);
    });
  });

  describe("toAmount", () => {
    test.each([
      ["positive integer", 3, 3],
      ["dot-decimal string with whitespace", " 2.5 ", 2.5],
      ["European comma-decimal string", "12,50", 12.5],
    ])("parses %s", (_name, input, expected) => {
      expect(MementoUtils.toAmount(input)).toBe(expected);
    });

    test.each([
      ["zero string", "0"],
      ["null", null],
      ["undefined", undefined],
      ["empty string", ""],
      ["whitespace string", "   "],
      ["negative number", -4],
      ["NaN", Number.NaN],
      ["Infinity", Number.POSITIVE_INFINITY],
      ["non-numeric string", "abc"],
      ["boolean", true],
      ["array", [3]],
      ["plain object", {}],
    ])("treats %s as 0", (_name, input) => {
      expect(MementoUtils.toAmount(input)).toBe(0);
    });
  });

  describe("toDate", () => {
    test("parses Date instance, timestamp, and local YYYY-MM-DD string", () => {
      const d = new Date(2026, 3, 17, 20, 0);
      expect(MementoUtils.toDate(d)).toBe(d);
      expect(MementoUtils.toDate(d.getTime()).getTime()).toBe(d.getTime());

      const isoLocal = MementoUtils.toDate("2026-04-17");
      expect(isoLocal.getFullYear()).toBe(2026);
      expect(isoLocal.getMonth()).toBe(3);
      expect(isoLocal.getDate()).toBe(17);
    });

    test.each([
      ["null", null],
      ["empty string", ""],
      ["whitespace", "   "],
      ["invalid Date instance", new Date(Number.NaN)],
      ["NaN timestamp", Number.NaN],
      ["invalid ISO calendar date", "2026-02-30"],
      ["unparseable string", "not-a-date"],
      ["plain object", {}],
    ])("rejects %s as null", (_name, input) => {
      expect(MementoUtils.toDate(input)).toBeNull();
    });
  });

  describe("dayKey", () => {
    test.each([
      ["Date instance", new Date(2026, 3, 17, 23, 59), 20260417],
      ["ISO date string", "2026-01-05", 20260105],
    ])("computes YYYYMMDD key from %s", (_name, input, expected) => {
      expect(MementoUtils.dayKey(input)).toBe(expected);
    });

    test.each([
      ["invalid ISO date", "2026-02-30"],
      ["null", null],
    ])("returns null for %s", (_name, input) => {
      expect(MementoUtils.dayKey(input)).toBeNull();
    });
  });
});
