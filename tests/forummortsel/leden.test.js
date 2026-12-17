import { describe, expect, test } from "bun:test";
import { loadFunctions, mockEntry } from "../helpers/sandbox.js";

function makeLid(voornaam, naam, id = undefined) {
  return mockEntry({ Voornaam: voornaam, Naam: naam }, id);
}

describe("functions/forummortsel/leden.js", () => {
  const { Leden } = loadFunctions(["memento-utils.js", "forummortsel/leden.js"]);

  describe("isSame", () => {
    test.each([
      ["both share the same string id", makeLid("Jan", "Peeters", "lid-1"), makeLid("Jan", "Peeters", "lid-1")],
      ["both share numeric id 0", makeLid("Jan", "Peeters", 0), makeLid("Jan", "Peeters", 0)],
      ["names match and neither has an id", makeLid("Jan", "Peeters"), makeLid(" Jan ", "Peeters ")],
      ["names match and only one has an id", makeLid("Jan", "Peeters", "lid-1"), makeLid("Jan", "Peeters")],
    ])("considers members identical when %s", (_name, lidA, lidB) => {
      expect(Leden.isSame(lidA, lidB)).toBe(true);
    });

    test.each([
      ["ids differ despite identical names", makeLid("Jan", "Peeters", "lid-1"), makeLid("Jan", "Peeters", "lid-99")],
      ["numeric ids differ (0 vs 1)", makeLid("Jan", "Peeters", 0), makeLid("Jan", "Peeters", 1)],
      ["names differ without ids", makeLid("Jan", "Peeters"), makeLid("An", "Peeters")],
      ["both entries are nameless without ids", makeLid("", ""), makeLid("", "")],
      ["first entry is null", null, makeLid("Jan", "Peeters", "lid-1")],
      ["second entry is null", makeLid("Jan", "Peeters", "lid-1"), null],
    ])("considers members different when %s", (_name, lidA, lidB) => {
      expect(Leden.isSame(lidA, lidB)).toBe(false);
    });
  });
});
