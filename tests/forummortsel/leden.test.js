import { describe, expect, test } from "bun:test";
import { javaString, loadFunctions, mockEntry } from "../helpers/sandbox.js";

function makeLid(voornaam, naam, id = undefined) {
  return mockEntry({ Voornaam: voornaam, Naam: naam }, id);
}

describe("functions/forummortsel/leden.js", () => {
  const { Leden } = loadFunctions(["utils.js", "forummortsel/leden.js"]);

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

  describe("fullName", () => {
    test.each([
      ["both Voornaam and Naam", makeLid("Jan", "Peeters"), "Jan Peeters"],
      ["whitespace and line breaks trimmed", makeLid(" Jan\n ", " De\r\nVries "), "Jan De Vries"],
      ["only Voornaam", makeLid("Jan", ""), "Jan"],
      ["only Naam", makeLid(null, "Peeters"), "Peeters"],
      ["both empty", makeLid("", "  "), ""],
      ["Rhino java.lang.String fields", makeLid(javaString(" Jan "), javaString("Peeters")), "Jan Peeters"],
      ["non-Entry object without field()", {}, ""],
      ["null entry", null, ""],
    ])("formats %s", (_name, lid, expected) => {
      expect(Leden.fullName(lid)).toBe(expected);
    });
  });
});
