import { describe, expect, test } from "bun:test";
import { loadFunctions, mockEntry } from "../helpers/memento.js";

function makeLid(voornaam, naam, id = undefined) {
  return mockEntry({ Voornaam: voornaam, Naam: naam }, id);
}

describe("functions/forummortsel/leden.js", () => {
  const { Leden } = loadFunctions(["memento-utils.js", "forummortsel/leden.js"]);

  describe("isSame", () => {
    test.each([
      ["same string id", makeLid("Jan", "Peeters", "lid-1"), makeLid("Jan", "Peeters", "lid-1"), true],
      ["same numeric id 0", makeLid("Jan", "Peeters", 0), makeLid("Jan", "Peeters", 0), true],
      ["same name but different ids", makeLid("Jan", "Peeters", "lid-1"), makeLid("Jan", "Peeters", "lid-99"), false],
      ["numeric id 0 vs id 1", makeLid("Jan", "Peeters", 0), makeLid("Jan", "Peeters", 1), false],
      ["fallback to name when neither has id", makeLid("Jan", "Peeters"), makeLid(" Jan ", "Peeters "), true],
      ["fallback to name when only one has id", makeLid("Jan", "Peeters", "lid-1"), makeLid("Jan", "Peeters"), true],
      ["different names without id", makeLid("Jan", "Peeters"), makeLid("An", "Peeters"), false],
      ["two nameless entries without id do not match", makeLid("", ""), makeLid("", ""), false],
      ["null first entry", null, makeLid("Jan", "Peeters", "lid-1"), false],
      ["null second entry", makeLid("Jan", "Peeters", "lid-1"), null, false],
    ])("%s -> %s", (_name, lidA, lidB, expected) => {
      expect(Leden.isSame(lidA, lidB)).toBe(expected);
    });
  });
});
