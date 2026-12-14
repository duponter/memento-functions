import { describe, expect, test } from "bun:test";
import { evalFieldExpression, loadFunctions } from "../helpers/memento.js";

describe("functions/forummortsel/aanwezigheden.js", () => {
  test("daysBetween calculates positive, zero, and negative calendar day differences", () => {
    const { Aanwezigheden } = loadFunctions("forummortsel/aanwezigheden.js");

    expect(Aanwezigheden.daysBetween(new Date(2026, 0, 10, 23, 30), new Date(2026, 0, 11, 1, 15))).toBe(1);
    expect(Aanwezigheden.daysBetween(new Date(2026, 0, 10, 8, 0), new Date(2026, 0, 10, 22, 0))).toBe(0);
    expect(Aanwezigheden.daysBetween(new Date(2026, 0, 15), new Date(2026, 0, 10))).toBe(-5);
  });

  test("daysBetween returns null for missing or invalid dates", () => {
    const { Aanwezigheden } = loadFunctions("forummortsel/aanwezigheden.js");

    expect(Aanwezigheden.daysBetween(null, new Date(2026, 0, 10))).toBeNull();
    expect(Aanwezigheden.daysBetween(new Date(2026, 0, 10), undefined)).toBeNull();
    expect(Aanwezigheden.daysBetween("not-a-date", new Date(2026, 0, 10))).toBeNull();
  });

  test("daysUntil uses current time from moment() when referenceDate is omitted", () => {
    const { Aanwezigheden } = loadFunctions("forummortsel/aanwezigheden.js", {
      now: new Date(2026, 5, 10, 12, 0, 0),
    });

    expect(Aanwezigheden.daysUntil(new Date(2026, 5, 15))).toBe(5);
    expect(Aanwezigheden.daysUntil(new Date(2026, 5, 10, 23, 59))).toBe(0);
    expect(Aanwezigheden.daysUntil(new Date(2026, 5, 8))).toBe(-2);
    expect(Aanwezigheden.daysUntil(null)).toBeNull();
  });

  test("works from a 1-line Memento JavaScript Field expression", () => {
    const result = evalFieldExpression('Aanwezigheden.daysUntil(field("Datum"));', {
      functions: ["forummortsel/aanwezigheden.js"],
      now: new Date(2026, 5, 10, 9, 0, 0),
      fields: { Datum: new Date(2026, 5, 14, 18, 0, 0) },
    });

    expect(result).toBe(4);
  });
});
