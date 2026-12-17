import { describe, expect, test } from "bun:test";
import { loadFunctions, mockEntry } from "../helpers/memento.js";

function makeLid(voornaam, naam, id = undefined) {
  return mockEntry({ Voornaam: voornaam, Naam: naam }, id);
}

describe("functions/forummortsel/leden.js", () => {
  const { Leden } = loadFunctions(["memento-utils.js", "forummortsel/leden.js"]);

  describe("isSame", () => {
    test.each([
      ["same string id", makeLid("Jan", "Peeters", "lid-1"), makeLid("Jan", "Peeters", "lid-1")],
      ["same numeric id 0", makeLid("Jan", "Peeters", 0), makeLid("Jan", "Peeters", 0)],
      ["matching name when neither has id", makeLid("Jan", "Peeters"), makeLid(" Jan ", "Peeters ")],
      ["matching name when only one has id", makeLid("Jan", "Peeters", "lid-1"), makeLid("Jan", "Peeters")],
    ])("returns true for %s", (_name, lidA, lidB) => {
      expect(Leden.isSame(lidA, lidB)).toBe(true);
    });

    test.each([
      ["same name but different ids", makeLid("Jan", "Peeters", "lid-1"), makeLid("Jan", "Peeters", "lid-99")],
      ["numeric id 0 vs id 1", makeLid("Jan", "Peeters", 0), makeLid("Jan", "Peeters", 1)],
      ["different names without id", makeLid("Jan", "Peeters"), makeLid("An", "Peeters")],
      ["two nameless entries without id", makeLid("", ""), makeLid("", "")],
      ["null first entry", null, makeLid("Jan", "Peeters", "lid-1")],
      ["null second entry", makeLid("Jan", "Peeters", "lid-1"), null],
    ])("returns false for %s", (_name, lidA, lidB) => {
      expect(Leden.isSame(lidA, lidB)).toBe(false);
    });
  });
});
