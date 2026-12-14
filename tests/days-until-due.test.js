import { describe, expect, test } from "bun:test";
import { runField } from "./helpers/memento.js";

describe("functions/fields/days-until-due.js", () => {
  const fixedNow = new Date(2026, 5, 10, 9, 0, 0);

  test("returns positive days for a future due date", () => {
    const result = runField("days-until-due.js", {
      shared: ["date-helpers.js"],
      now: fixedNow,
      fields: { "Due Date": new Date(2026, 5, 14, 18, 0, 0) },
    });

    expect(result).toBe(4);
  });

  test("returns 0 when due today", () => {
    const result = runField("days-until-due.js", {
      shared: ["date-helpers.js"],
      now: fixedNow,
      fields: { "Due Date": new Date(2026, 5, 10, 22, 0, 0) },
    });

    expect(result).toBe(0);
  });

  test("returns negative days when overdue", () => {
    const result = runField("days-until-due.js", {
      shared: ["date-helpers.js"],
      now: fixedNow,
      fields: { "Due Date": new Date(2026, 5, 7) },
    });

    expect(result).toBe(-3);
  });

  test("returns null when Due Date is empty", () => {
    const result = runField("days-until-due.js", {
      shared: ["date-helpers.js"],
      now: fixedNow,
      fields: {},
    });

    expect(result).toBeNull();
  });
});
