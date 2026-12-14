import { describe, expect, test } from "bun:test";
import { loadShared } from "./helpers/memento.js";

describe("functions/shared/date-helpers.js", () => {
  test("daysBetween calculates positive, zero, and negative calendar day differences", () => {
    const { daysBetween } = loadShared("date-helpers.js");

    expect(daysBetween(new Date(2026, 0, 10, 23, 30), new Date(2026, 0, 11, 1, 15))).toBe(1);
    expect(daysBetween(new Date(2026, 0, 10, 8, 0), new Date(2026, 0, 10, 22, 0))).toBe(0);
    expect(daysBetween(new Date(2026, 0, 15), new Date(2026, 0, 10))).toBe(-5);
  });

  test("daysBetween returns null for missing or invalid dates", () => {
    const { daysBetween } = loadShared("date-helpers.js");

    expect(daysBetween(null, new Date(2026, 0, 10))).toBeNull();
    expect(daysBetween(new Date(2026, 0, 10), undefined)).toBeNull();
    expect(daysBetween("not-a-date", new Date(2026, 0, 10))).toBeNull();
  });

  test("daysUntil uses current time from moment() when referenceDate is omitted", () => {
    const { daysUntil } = loadShared("date-helpers.js", {
      now: new Date(2026, 5, 10, 12, 0, 0),
    });

    expect(daysUntil(new Date(2026, 5, 15))).toBe(5);
    expect(daysUntil(new Date(2026, 5, 10, 23, 59))).toBe(0);
    expect(daysUntil(new Date(2026, 5, 8))).toBe(-2);
    expect(daysUntil(null)).toBeNull();
  });
});
