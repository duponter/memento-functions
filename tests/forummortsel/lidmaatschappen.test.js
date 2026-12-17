import { describe, expect, test } from "bun:test";
import { evalFieldExpression, loadFunctions } from "../helpers/sandbox.js";

const SCRIPTS = ["utils.js", "forummortsel/lidmaatschappen.js"];

const DEFAULT_TARIEVEN = {
  nieuw: 0,
  jaarlid: 0,
  bezoeker: 2,
  individueel: 12,
  familie: 18,
  uitlening: 1,
};

describe("functions/forummortsel/lidmaatschappen.js", () => {
  const { Lidmaatschappen } = loadFunctions(SCRIPTS);

  describe("calculateBedrag", () => {
    test.each([
      ["Individueel with default tarieven", "Individueel", DEFAULT_TARIEVEN, 12],
      ["Familie with default tarieven", "Familie", DEFAULT_TARIEVEN, 18],
      ["minimal tarieven object", "Individueel", { individueel: 12, familie: 18 }, 12],
      ["comma-decimal string rate", "Individueel", { individueel: "12,50", familie: 18 }, 12.5],
      ["dot-decimal string rate", "Familie", { individueel: 12, familie: " 18.75 " }, 18.75],
      ["rate rounded to 2 decimals", "Familie", { individueel: 12, familie: 18.346 }, 18.35],
    ])("returns configured fee for %s", (_name, type, tarieven, expected) => {
      expect(Lidmaatschappen.calculateBedrag(type, tarieven)).toBe(expected);
    });

    test.each([
      ["type is null", null, DEFAULT_TARIEVEN],
      ["type is undefined", undefined, DEFAULT_TARIEVEN],
      ["type is empty", "", DEFAULT_TARIEVEN],
      ["type is unknown", "Onbekend", DEFAULT_TARIEVEN],
      ["type has wrong casing", "individueel", DEFAULT_TARIEVEN],
      ["type is Object.prototype key", "toString", DEFAULT_TARIEVEN],
      ["type is not a string", 12, DEFAULT_TARIEVEN],
      ["tarieven is null", "Individueel", null],
      ["tarieven is undefined", "Familie", undefined],
      ["tarieven is not an object", "Individueel", 12],
      ["configured rate is missing", "Familie", { individueel: 12 }],
      ["configured rate is 0", "Individueel", { individueel: 0, familie: 18 }],
      ["configured rate is negative", "Familie", { individueel: 12, familie: -18 }],
      ["configured rate is invalid string", "Individueel", { individueel: "abc", familie: 18 }],
    ])("returns 0 when %s", (_name, type, tarieven) => {
      expect(Lidmaatschappen.calculateBedrag(type, tarieven)).toBe(0);
    });
  });

  describe("Memento JavaScript Field integration", () => {
    test.each([
      ["Individueel", { type: "Individueel" }, 12],
      ["Familie", { type: "Familie" }, 18],
      ["unset type field", {}, 0],
    ])("evaluates 1-line calculateBedrag expression for %s", (_name, fields, expected) => {
      const result = evalFieldExpression(
        'Lidmaatschappen.calculateBedrag(field("type"), { individueel: 12, familie: 18 });',
        {
          functions: SCRIPTS,
          fields,
        }
      );
      expect(result).toBe(expected);
    });
  });
});
