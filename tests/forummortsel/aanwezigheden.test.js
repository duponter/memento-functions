import { describe, expect, test } from "bun:test";
import { evalFieldExpression, loadFunctions } from "../helpers/memento.js";

const SCRIPT = "forummortsel/aanwezigheden.js";

describe("functions/forummortsel/aanwezigheden.js", () => {
  describe("daysBetween", () => {
    const { Aanwezigheden } = loadFunctions(SCRIPT, { withMoment: true });

    test.each([
      ["next calendar day across midnight", new Date(2026, 0, 10, 23, 30), new Date(2026, 0, 11, 1, 15), 1],
      ["same calendar day at different times", new Date(2026, 0, 10, 8, 0), new Date(2026, 0, 10, 22, 0), 0],
      ["earlier end date returns negative days", new Date(2026, 0, 15), new Date(2026, 0, 10), -5],
      ["spans leap day", new Date(2024, 1, 28), new Date(2024, 2, 1), 2],
      ["spans year boundary", new Date(2025, 11, 31), new Date(2026, 0, 2), 2],
      ["spans DST spring-forward day", new Date(2026, 2, 28, 12, 0), new Date(2026, 2, 30, 12, 0), 2],
      ["spans DST fall-back day", new Date(2026, 9, 24, 12, 0), new Date(2026, 9, 26, 12, 0), 2],
      ["accepts ISO date strings", "2026-01-01", "2026-01-04", 3],
      ["accepts numeric timestamps including epoch 0", 0, 86400000 * 2, 2],
    ])("%s", (_name, startDate, endDate, expected) => {
      expect(Aanwezigheden.daysBetween(startDate, endDate)).toBe(expected);
    });

    test.each([
      ["null startDate", null, new Date(2026, 0, 10)],
      ["undefined endDate", new Date(2026, 0, 10), undefined],
      ["empty string startDate", "", new Date(2026, 0, 10)],
      ["whitespace string endDate", new Date(2026, 0, 10), "   "],
      ["invalid string startDate", "not-a-date", new Date(2026, 0, 10)],
      ["invalid string endDate", new Date(2026, 0, 10), "not-a-date"],
      ["NaN timestamp", Number.NaN, new Date(2026, 0, 10)],
      ["invalid Date instance", new Date(Number.NaN), new Date(2026, 0, 10)],
      ["empty Link-to-Entry array", [], new Date(2026, 0, 10)],
      ["plain object", {}, new Date(2026, 0, 10)],
    ])("returns null for %s", (_name, startDate, endDate) => {
      expect(Aanwezigheden.daysBetween(startDate, endDate)).toBeNull();
    });
  });

  describe("daysUntil", () => {
    const fixedNow = new Date(2026, 5, 10, 12, 0, 0);

    test.each([
      ["future date", new Date(2026, 5, 15), 5],
      ["same day later time", new Date(2026, 5, 10, 23, 59), 0],
      ["past date", new Date(2026, 5, 8), -2],
    ])("calculates days from current time for %s", (_name, targetDate, expected) => {
      const { Aanwezigheden } = loadFunctions(SCRIPT, { withMoment: true, now: fixedNow });
      expect(Aanwezigheden.daysUntil(targetDate)).toBe(expected);
    });

    test.each([
      ["null", null],
      ["undefined", undefined],
      ["empty string", ""],
      ["invalid string", "not-a-date"],
      ["empty array", []],
      ["plain object", {}],
    ])("returns null for %s", (_name, targetDate) => {
      const { Aanwezigheden } = loadFunctions(SCRIPT, { withMoment: true, now: fixedNow });
      expect(Aanwezigheden.daysUntil(targetDate)).toBeNull();
    });
  });

  describe("Memento JavaScript Field integration", () => {
    const fixedNow = new Date(2026, 5, 10, 9, 0, 0);

    test("evaluates 1-line daysUntil field expression", () => {
      const result = evalFieldExpression('Aanwezigheden.daysUntil(field("Datum"));', {
        functions: [SCRIPT],
        withMoment: true,
        now: fixedNow,
        fields: { Datum: new Date(2026, 5, 14, 18, 0, 0) },
      });
      expect(result).toBe(4);
    });

    test("evaluates 1-line daysUntil field expression when field is unset", () => {
      const result = evalFieldExpression('Aanwezigheden.daysUntil(field("Datum"));', {
        functions: [SCRIPT],
        withMoment: true,
        now: fixedNow,
        fields: {},
      });
      expect(result).toBeNull();
    });

    test("evaluates 1-line daysBetween field expression", () => {
      const result = evalFieldExpression('Aanwezigheden.daysBetween(field("Start"), field("End"));', {
        functions: [SCRIPT],
        withMoment: true,
        fields: {
          Start: new Date(2026, 0, 1),
          End: new Date(2026, 0, 5),
        },
      });
      expect(result).toBe(4);
    });
  });
});
