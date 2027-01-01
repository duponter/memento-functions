import { describe, expect, test } from "bun:test";
import vm from "node:vm";
import {
  createMementoContext,
  evalFieldExpression,
  javaString,
  loadFunctions,
  mockEntry,
  toJavaArray,
} from "../helpers/sandbox.js";

const SCRIPTS = ["utils.js", "forummortsel/leden.js", "forummortsel/lidmaatschappen.js"];
const FIELD_SCRIPTS = ["utils.js", "forummortsel/lidmaatschappen.js"];
const FIXED_NOW = new Date(2026, 5, 10, 20, 0, 0);

const DEFAULT_TARIEVEN = {
  nieuw: 0,
  jaarlid: 0,
  bezoeker: 2,
  individueel: 12,
  familie: 18,
  uitlening: 1,
};

function makeLid(voornaam, naam, id = undefined) {
  return mockEntry({ Voornaam: voornaam, Naam: naam }, id);
}

function makeLidmaatschap({ leden = [], start = null, lidgeld = 0, id = undefined, rhino = false }) {
  return mockEntry(
    {
      "Lid/Leden": rhino ? toJavaArray(leden) : leden,
      Start: start,
      Lidgeld: lidgeld,
    },
    id
  );
}

describe("functions/forummortsel/lidmaatschappen.js", () => {
  const { Lidmaatschappen } = loadFunctions(SCRIPTS, { withMoment: true, now: FIXED_NOW });

  describe("determineType", () => {
    const jan = makeLid("Jan", "Peeters", "lid-1");
    const an = makeLid("An", "Peeters", "lid-2");

    test.each([
      ["1 member in JS array", [jan], "Individueel"],
      ["2 members in JS array", [jan, an], "Familie"],
      ["3 members in JS array", [jan, an, makeLid("Bo", "Peeters", "lid-3")], "Familie"],
      ["1 member in Rhino Java Entry[]", toJavaArray([jan]), "Individueel"],
      ["2 members in Rhino Java Entry[]", toJavaArray([jan, an]), "Familie"],
      ["single Entry object", jan, "Individueel"],
      ["JS array ignoring null slots (1 valid member)", [jan, null], "Individueel"],
      ["JS array with only null slots", [null, null], ""],
      ["empty JS array", [], ""],
      ["empty Rhino Java Entry[]", toJavaArray([]), ""],
      ["plain object without field()", {}, ""],
      ["primitive string (not array-like)", "Jan", ""],
      ["null", null, ""],
      ["undefined", undefined, ""],
    ])("returns expected type for %s", (_name, leden, expected) => {
      expect(Lidmaatschappen.determineType(leden)).toBe(expected);
    });
  });

  describe("calculateBedrag", () => {
    test.each([
      ["Individueel with default tarieven", "Individueel", DEFAULT_TARIEVEN, 12],
      ["Familie with default tarieven", "Familie", DEFAULT_TARIEVEN, 18],
      ["Rhino java.lang.String Individueel", javaString("Individueel"), DEFAULT_TARIEVEN, 12],
      ["Rhino java.lang.String Familie", javaString("Familie"), DEFAULT_TARIEVEN, 18],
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

  describe("calculateEinde", () => {
    test.each([
      ["Dec 2026 -> last Friday of Nov 2027 (Tue 30 -> Fri 26)", new Date(2026, 11, 14), [2027, 10, 26]],
      ["Jan 31 2026 -> last Friday of Dec 2026 (Thu 31 -> Fri 25)", new Date(2026, 0, 31), [2026, 11, 25]],
      ["Mar 31 2027 -> last Friday of leap Feb 2028 (Tue 29 -> Fri 25)", new Date(2027, 2, 31), [2028, 1, 25]],
      ["Mar 15 2026 -> last Friday of non-leap Feb 2027 (Sun 28 -> Fri 26)", new Date(2026, 2, 15), [2027, 1, 26]],
      ["Aug 1 2025 -> month ending on Friday (Jul 31 2026)", new Date(2025, 7, 1), [2026, 6, 31]],
      ["Nov 10 2025 -> month ending on Saturday (Oct 31 -> Fri 30 2026)", new Date(2025, 10, 10), [2026, 9, 30]],
      ["Feb 29 2024 leap day -> last Friday of Jan 2025 (Fri 31)", new Date(2024, 1, 29), [2025, 0, 31]],
      ["ISO date string input", "2026-12-14", [2027, 10, 26]],
    ])("computes last Friday of startMonth + 11 for %s", (_name, startDate, [year, month, day]) => {
      const result = Lidmaatschappen.calculateEinde(startDate);
      expect(result).toEqual(new Date(year, month, day, 23, 59, 59, 999));
      expect(result.getDay()).toBe(5);
    });

    test("matches original Moment.js Einde Calculation across all months of 2025-2028", () => {
      const ctx = createMementoContext({ withMoment: true });
      for (let year = 2025; year <= 2028; year++) {
        for (let month = 0; month < 12; month++) {
          const start = new Date(year, month, 15);
          const actual = Lidmaatschappen.calculateEinde(start);
          const expectedMs = vm.runInContext(
            `(function () {
              var lastDayOfMonth = moment(new Date(${year}, ${month}, 15)).add(11, 'months').endOf('month');
              var dayOfWeek = lastDayOfMonth.day();
              return lastDayOfMonth.clone().subtract(dayOfWeek + (dayOfWeek < 5 ? 7 : 0) - 5, 'day').valueOf();
            })()`,
            ctx
          );
          expect(actual.getTime(), `mismatch for ${year}-${month + 1}-15`).toBe(expectedMs);
        }
      }
    });

    test.each([
      ["null", null],
      ["undefined", undefined],
      ["empty string", ""],
      ["invalid date string", "not-a-date"],
      ["invalid Date instance", new Date(Number.NaN)],
    ])("returns null for %s", (_name, startDate) => {
      expect(Lidmaatschappen.calculateEinde(startDate)).toBeNull();
    });
  });

  describe("formatEinde", () => {
    test.each([
      ["Sunday / January", new Date(2026, 0, 4), "Sunday, 04 January 2026"],
      ["Monday / February", new Date(2026, 1, 2), "Monday, 02 February 2026"],
      ["Tuesday / March", new Date(2026, 2, 3), "Tuesday, 03 March 2026"],
      ["Wednesday / April", new Date(2026, 3, 1), "Wednesday, 01 April 2026"],
      ["Thursday / May", new Date(2026, 4, 7), "Thursday, 07 May 2026"],
      ["Friday / June", new Date(2026, 5, 5), "Friday, 05 June 2026"],
      ["Saturday / July", new Date(2026, 6, 4), "Saturday, 04 July 2026"],
      ["August", new Date(2026, 7, 14), "Friday, 14 August 2026"],
      ["September", new Date(2026, 8, 25), "Friday, 25 September 2026"],
      ["October", new Date(2026, 9, 30), "Friday, 30 October 2026"],
      ["November (two-digit day)", new Date(2027, 10, 26, 23, 59, 59, 999), "Friday, 26 November 2027"],
      ["December", new Date(2026, 11, 25), "Friday, 25 December 2026"],
      ["ISO date string", "2027-01-22", "Friday, 22 January 2027"],
      ["null", null, ""],
      ["undefined", undefined, ""],
      ["empty string", "", ""],
      ["invalid date string", "not-a-date", ""],
      ["invalid Date instance", new Date(Number.NaN), ""],
    ])("formats %s", (_name, input, expected) => {
      expect(Lidmaatschappen.formatEinde(input)).toBe(expected);
    });
  });

  describe("calculateStatus and calculateStatusKleur", () => {
    test.each([
      ["end date is after referenceDate", new Date(2026, 10, 27, 23, 59, 59, 999), new Date(2026, 5, 10), "geldig"],
      ["end date is same calendar day (even with date-only ISO string)", "2026-06-10", new Date(2026, 5, 10, 22, 30), "geldig"],
      ["end date is the day before referenceDate", new Date(2026, 5, 9, 23, 59, 59, 999), new Date(2026, 5, 10, 0, 1), "vervallen"],
      ["year boundary: Dec 31 vs Jan 1 next year", new Date(2026, 11, 31, 23, 59, 59, 999), new Date(2027, 0, 1, 0, 0, 1), "vervallen"],
      ["year boundary: Dec 31 on Dec 31", new Date(2026, 11, 31, 23, 59, 59, 999), new Date(2026, 11, 31, 12, 0), "geldig"],
      ["defaults to fixed clock when referenceDate omitted (active)", new Date(2026, 5, 10), undefined, "geldig"],
      ["defaults to fixed clock when referenceDate omitted (expired)", new Date(2026, 5, 9), undefined, "vervallen"],
      ["falls back to fixed clock when referenceDate is invalid", new Date(2026, 5, 10), "not-a-date", "geldig"],
      ["null end date", null, new Date(2026, 5, 10), "vervallen"],
      ["invalid end date", "bad-date", new Date(2026, 5, 10), "vervallen"],
    ])("calculateStatus when %s", (_name, einde, ref, expected) => {
      expect(Lidmaatschappen.calculateStatus(einde, ref)).toBe(expected);
    });

    test.each([
      ["geldig", "geldig", "green"],
      ["Rhino java.lang.String geldig", javaString("geldig"), "green"],
      ["vervallen", "vervallen", "red"],
      ["Rhino java.lang.String vervallen", javaString("vervallen"), "red"],
      ["empty string", "", "red"],
      ["null", null, "red"],
    ])("calculateStatusKleur for %s returns %p", (_name, status, expected) => {
      expect(Lidmaatschappen.calculateStatusKleur(status)).toBe(expected);
    });
  });

  describe("findActiveForLid and isActiveForLid", () => {
    const jan = makeLid("Jan", "Peeters", "lid-1");
    const an = makeLid("An", "Peeters", "lid-2");
    const pieter = makeLid("Pieter", "Smets", "lid-3");

    // Start Dec 19 2025 -> Einde Fri Nov 27 2026
    const membership2026 = makeLidmaatschap({
      leden: [jan, an],
      start: new Date(2025, 11, 19),
      lidgeld: 18,
      id: "m-2026",
    });
    // Consecutive renewal: Start Dec 1 2026 -> Einde Fri Nov 26 2027
    const membership2027 = makeLidmaatschap({
      leden: [jan, an],
      start: new Date(2026, 11, 1),
      lidgeld: 18,
      id: "m-2027",
    });
    // Overlapping longer membership for Jan
    const overlappingLonger = makeLidmaatschap({
      leden: [jan],
      start: new Date(2026, 2, 1),
      lidgeld: 12,
      id: "m-overlap",
    });
    const pieterOnly = makeLidmaatschap({
      leden: [pieter],
      start: new Date(2026, 0, 10),
      lidgeld: 12,
      id: "m-pieter",
    });
    const missingStart = makeLidmaatschap({ leden: [jan], start: null, id: "m-invalid" });

    test("evaluates membership historically on targetDate regardless of current clock", () => {
      const { Lidmaatschappen: FutureLidmaatschappen } = loadFunctions(SCRIPTS, {
        withMoment: true,
        now: new Date(2029, 0, 1),
      });
      const entries = [membership2026, pieterOnly, missingStart];

      expect(FutureLidmaatschappen.findActiveForLid(entries, jan, new Date(2025, 11, 19))).toBe(membership2026);
      expect(FutureLidmaatschappen.findActiveForLid(entries, an, new Date(2026, 10, 27))).toBe(membership2026);
      expect(FutureLidmaatschappen.isActiveForLid(entries, an, new Date(2026, 10, 27))).toBe(true);

      // Day before start & day after last Friday are not active
      expect(FutureLidmaatschappen.findActiveForLid(entries, jan, new Date(2025, 11, 18))).toBeNull();
      expect(FutureLidmaatschappen.findActiveForLid(entries, jan, new Date(2026, 10, 28))).toBeNull();
      expect(FutureLidmaatschappen.isActiveForLid(entries, jan, new Date(2026, 10, 28))).toBe(false);
    });

    test("selects the membership with the latest end date regardless of array order", () => {
      expect(
        Lidmaatschappen.findActiveForLid([membership2026, overlappingLonger], jan, new Date(2026, 5, 10))
      ).toBe(overlappingLonger);
      expect(
        Lidmaatschappen.findActiveForLid([overlappingLonger, membership2026], jan, new Date(2026, 5, 10))
      ).toBe(overlappingLonger);
    });

    test("keeps the first active entry on an identical end date and ignores null list entries", () => {
      const sameMonthSecond = makeLidmaatschap({
        leden: [jan],
        start: new Date(2025, 11, 20),
        id: "m-2026-b",
      });
      expect(
        Lidmaatschappen.findActiveForLid([null, membership2026, sameMonthSecond], jan, new Date(2026, 5, 10))
      ).toBe(membership2026);
    });

    test("supports single-Entry Lid/Leden links and name-fallback matching without IDs", () => {
      const namelessIdJan = makeLid("Jan", "Peeters");
      const singleLinkEntry = mockEntry({
        "Lid/Leden": makeLid(" Jan ", "Peeters "),
        Start: new Date(2025, 11, 19),
      });
      expect(Lidmaatschappen.findActiveForLid([singleLinkEntry], namelessIdJan, new Date(2026, 5, 10))).toBe(
        singleLinkEntry
      );
    });

    test("supports Rhino Java array-like Entry[] wrappers for entries and Lid/Leden", () => {
      const rhinoEntry = makeLidmaatschap({
        leden: [jan, an],
        start: new Date(2025, 11, 19),
        lidgeld: 18,
        rhino: true,
      });
      const rhinoEntries = toJavaArray([rhinoEntry, membership2027]);

      expect(Lidmaatschappen.findActiveForLid(rhinoEntries, an, new Date(2026, 3, 17))).toBe(rhinoEntry);
      expect(Lidmaatschappen.isActiveForLid(rhinoEntries, pieter, new Date(2026, 3, 17))).toBe(false);
    });

    test.each([
      ["entries null", null, jan, new Date(2026, 3, 17)],
      ["lid null", [membership2026], null, new Date(2026, 3, 17)],
      ["targetDate null", [membership2026], jan, null],
      ["targetDate invalid", [membership2026], jan, "not-a-date"],
    ])("returns null when %s", (_name, entries, lid, targetDate) => {
      expect(Lidmaatschappen.findActiveForLid(entries, lid, targetDate)).toBeNull();
    });
  });

  describe("findLatestExpiredForLid", () => {
    const jan = makeLid("Jan", "Peeters", "lid-1");
    const an = makeLid("An", "Peeters", "lid-2");
    const pieter = makeLid("Pieter", "Janssens", "lid-3");

    // Ends Fri Nov 29 2024
    const expired2024 = makeLidmaatschap({
      leden: [jan],
      start: new Date(2023, 11, 15),
      id: "m-2024",
    });
    // Ends Fri Nov 28 2025
    const expired2025 = makeLidmaatschap({
      leden: [jan, an],
      start: new Date(2024, 11, 13),
      id: "m-2025",
    });
    // Ends Fri Nov 27 2026 (still active on Apr 17 2026)
    const active2026 = makeLidmaatschap({
      leden: [jan],
      start: new Date(2025, 11, 19),
      id: "m-2026",
    });
    const pieterExpired = makeLidmaatschap({
      leden: [pieter],
      start: new Date(2024, 11, 13),
      id: "m-pieter",
    });
    const missingStart = makeLidmaatschap({ leden: [jan], start: null, id: "m-null" });

    test("returns the most recently expired membership strictly before targetDate regardless of order", () => {
      const target = new Date(2026, 3, 17);
      expect(
        Lidmaatschappen.findLatestExpiredForLid(
          [null, missingStart, expired2024, expired2025, active2026, pieterExpired],
          jan,
          target
        )
      ).toBe(expired2025);
      expect(
        Lidmaatschappen.findLatestExpiredForLid([expired2025, expired2024], jan, target)
      ).toBe(expired2025);
      // Day of expiration itself is still active, not expired
      expect(Lidmaatschappen.findLatestExpiredForLid([expired2025], an, new Date(2025, 10, 28))).toBeNull();
      // Day after expiration is expired
      expect(Lidmaatschappen.findLatestExpiredForLid([expired2025], an, new Date(2025, 10, 29))).toBe(expired2025);
    });

    test("supports Rhino Java Entry[] wrappers and handles invalid inputs", () => {
      const rhinoExpired = makeLidmaatschap({
        leden: [jan, an],
        start: new Date(2024, 11, 13),
        rhino: true,
      });
      expect(
        Lidmaatschappen.findLatestExpiredForLid(toJavaArray([rhinoExpired]), an, new Date(2026, 3, 17))
      ).toBe(rhinoExpired);
      expect(Lidmaatschappen.findLatestExpiredForLid(null, jan, new Date(2026, 3, 17))).toBeNull();
      expect(Lidmaatschappen.findLatestExpiredForLid([expired2025], null, new Date(2026, 3, 17))).toBeNull();
      expect(Lidmaatschappen.findLatestExpiredForLid([expired2025], jan, null)).toBeNull();
      expect(Lidmaatschappen.findLatestExpiredForLid([expired2025], jan, "not-a-date")).toBeNull();
    });
  });

  describe("buildRenewalPayload", () => {
    const jan = makeLid("Jan", "Peeters", "lid-1");
    const an = makeLid("An", "Peeters", "lid-2");
    const clubavond = new Date(2026, 9, 23, 20, 0); // Oct 23 2026

    test("builds brand-new Individueel membership starting on clubavond date", () => {
      expect(Lidmaatschappen.buildRenewalPayload([], jan, "Individueel", clubavond, DEFAULT_TARIEVEN)).toEqual({
        type: "Individueel",
        start: new Date(2026, 9, 23),
        einde: new Date(2027, 8, 24, 23, 59, 59, 999),
        eindeFormatted: "Friday, 24 September 2027",
        lidgeld: 12,
        leden: [jan],
        isExtension: false,
        needsAdditionalFamilyMembers: false,
      });
    });

    test("builds brand-new Familie membership flagging needsAdditionalFamilyMembers", () => {
      expect(Lidmaatschappen.buildRenewalPayload(null, jan, "Familie", clubavond, DEFAULT_TARIEVEN)).toEqual({
        type: "Familie",
        start: new Date(2026, 9, 23),
        einde: new Date(2027, 8, 24, 23, 59, 59, 999),
        eindeFormatted: "Friday, 24 September 2027",
        lidgeld: 18,
        leden: [jan],
        isExtension: false,
        needsAdditionalFamilyMembers: true,
      });
    });

    test("starts fresh on clubavond date when previous membership already expired", () => {
      const expired = makeLidmaatschap({
        leden: [jan, an],
        start: new Date(2024, 11, 13), // ends Nov 28 2025
        lidgeld: 18,
      });
      expect(Lidmaatschappen.buildRenewalPayload([expired], jan, "Familie", clubavond, DEFAULT_TARIEVEN)).toEqual({
        type: "Familie",
        start: new Date(2026, 9, 23),
        einde: new Date(2027, 8, 24, 23, 59, 59, 999),
        eindeFormatted: "Friday, 24 September 2027",
        lidgeld: 18,
        leden: [jan],
        isExtension: false,
        needsAdditionalFamilyMembers: true,
      });
    });

    test("extends active membership by +1 year starting on 1st of month after current end date and preserves family members", () => {
      // Active until Fri Nov 27 2026
      const activeFamily = makeLidmaatschap({
        leden: [an, jan],
        start: new Date(2025, 11, 19),
        lidgeld: 18,
        rhino: true,
      });
      expect(
        Lidmaatschappen.buildRenewalPayload(
          toJavaArray([activeFamily]),
          jan,
          javaString("Familie"),
          clubavond,
          DEFAULT_TARIEVEN
        )
      ).toEqual({
        type: "Familie",
        start: new Date(2026, 11, 1),
        einde: new Date(2027, 10, 26, 23, 59, 59, 999),
        eindeFormatted: "Friday, 26 November 2027",
        lidgeld: 18,
        leden: [jan, an],
        isExtension: true,
        needsAdditionalFamilyMembers: false,
      });
    });

    test("rolls December end date cleanly into January 1 of the next year", () => {
      // Start Jan 10 2026 -> ends Fri Dec 25 2026 -> renewal starts Jan 1 2027 -> ends Fri Dec 31 2027
      const jan2026 = mockEntry({
        "Lid/Leden": jan,
        Start: new Date(2026, 0, 10),
        Lidgeld: 12,
      });
      expect(
        Lidmaatschappen.buildRenewalPayload([jan2026], jan, javaString("Individueel"), clubavond, DEFAULT_TARIEVEN)
      ).toEqual({
        type: "Individueel",
        start: new Date(2027, 0, 1),
        einde: new Date(2027, 11, 31, 23, 59, 59, 999),
        eindeFormatted: "Friday, 31 December 2027",
        lidgeld: 12,
        leden: [jan],
        isExtension: true,
        needsAdditionalFamilyMembers: false,
      });
    });

    test("upgrades active Individueel to Familie while extending and flagging missing family members", () => {
      const activeIndividual = makeLidmaatschap({
        leden: [jan],
        start: new Date(2025, 11, 19), // ends Fri Nov 27 2026
        lidgeld: 12,
      });
      expect(
        Lidmaatschappen.buildRenewalPayload([activeIndividual], jan, "Familie", clubavond, DEFAULT_TARIEVEN)
      ).toEqual({
        type: "Familie",
        start: new Date(2026, 11, 1),
        einde: new Date(2027, 10, 26, 23, 59, 59, 999),
        eindeFormatted: "Friday, 26 November 2027",
        lidgeld: 18,
        leden: [jan],
        isExtension: true,
        needsAdditionalFamilyMembers: true,
      });
    });

    test("prefers Familie entry over Individueel on an identical end-date tie", () => {
      const individual = makeLidmaatschap({ leden: [jan], start: new Date(2025, 11, 10) });
      const family = makeLidmaatschap({ leden: [jan, an], start: new Date(2025, 11, 19) });
      expect(
        Lidmaatschappen.buildRenewalPayload([individual, family], jan, "Familie", clubavond, DEFAULT_TARIEVEN)
      ).toEqual({
        type: "Familie",
        start: new Date(2026, 11, 1),
        einde: new Date(2027, 10, 26, 23, 59, 59, 999),
        eindeFormatted: "Friday, 26 November 2027",
        lidgeld: 18,
        leden: [jan, an],
        isExtension: true,
        needsAdditionalFamilyMembers: false,
      });
    });

    test("extends cleanly when renewed on the exact last Friday of an active membership", () => {
      const active = makeLidmaatschap({
        leden: [jan],
        start: new Date(2025, 11, 19), // ends Fri Nov 27 2026
        lidgeld: 12,
      });
      expect(
        Lidmaatschappen.buildRenewalPayload([active], jan, "Individueel", new Date(2026, 10, 27), null)
      ).toEqual({
        type: "Individueel",
        start: new Date(2026, 11, 1),
        einde: new Date(2027, 10, 26, 23, 59, 59, 999),
        eindeFormatted: "Friday, 26 November 2027",
        lidgeld: 0,
        leden: [jan],
        isExtension: true,
        needsAdditionalFamilyMembers: false,
      });
    });

    test("chains after an already-scheduled consecutive membership regardless of array order", () => {
      const current = makeLidmaatschap({ leden: [jan], start: new Date(2025, 11, 19) }); // ends Nov 2026
      const next = makeLidmaatschap({ leden: [jan], start: new Date(2026, 11, 1) }); // ends Nov 2027
      const expected = {
        type: "Individueel",
        start: new Date(2027, 11, 1),
        einde: new Date(2028, 10, 24, 23, 59, 59, 999),
        eindeFormatted: "Friday, 24 November 2028",
        lidgeld: 12,
        leden: [jan],
        isExtension: true,
        needsAdditionalFamilyMembers: false,
      };
      expect(Lidmaatschappen.buildRenewalPayload([current, next], jan, "Individueel", clubavond, DEFAULT_TARIEVEN)).toEqual(
        expected
      );
      expect(Lidmaatschappen.buildRenewalPayload([next, current], jan, "Individueel", clubavond, DEFAULT_TARIEVEN)).toEqual(
        expected
      );
    });

    test("links only the current Lid when switching from active Familie to Individueel", () => {
      const activeFamily = makeLidmaatschap({
        leden: [jan, an],
        start: new Date(2025, 11, 19),
      });
      expect(
        Lidmaatschappen.buildRenewalPayload([activeFamily], jan, "Individueel", clubavond, DEFAULT_TARIEVEN)
      ).toEqual({
        type: "Individueel",
        start: new Date(2026, 11, 1),
        einde: new Date(2027, 10, 26, 23, 59, 59, 999),
        eindeFormatted: "Friday, 26 November 2027",
        lidgeld: 12,
        leden: [jan],
        isExtension: true,
        needsAdditionalFamilyMembers: false,
      });
    });

    test.each([
      ["lid is null", null, "Individueel", clubavond],
      ["lid is plain object without field()", {}, "Individueel", clubavond],
      ["type is invalid", jan, "Geen", clubavond],
      ["type is Object.prototype key", jan, "toString", clubavond],
      ["type is null", jan, null, clubavond],
      ["clubavondDatum is invalid", jan, "Individueel", "not-a-date"],
    ])("returns null when %s", (_name, lid, type, date) => {
      expect(Lidmaatschappen.buildRenewalPayload([], lid, type, date, DEFAULT_TARIEVEN)).toBeNull();
    });
  });

  describe("Memento JavaScript Field integration", () => {
    const jan = makeLid("Jan", "Peeters", "lid-1");
    const an = makeLid("An", "Peeters", "lid-2");

    test.each([
      ["Individueel", { Type: "Individueel" }, 12],
      ["Familie", { Type: "Familie" }, 18],
      ["unset Type field", {}, 0],
    ])("evaluates 1-line calculateBedrag expression for %s", (_name, fields, expected) => {
      const result = evalFieldExpression(
        'Lidmaatschappen.calculateBedrag(field("Type"), { individueel: 12, familie: 18 });',
        { functions: FIELD_SCRIPTS, fields }
      );
      expect(result).toBe(expected);
    });

    test("evaluates 1-line determineType expression without needing leden.js", () => {
      expect(
        evalFieldExpression('Lidmaatschappen.determineType(field("Lid/Leden"));', {
          functions: FIELD_SCRIPTS,
          fields: { "Lid/Leden": toJavaArray([jan, an]) },
        })
      ).toBe("Familie");
    });

    test("evaluates 1-line calculateEinde, formatEinde, calculateStatus, and calculateStatusKleur expressions", () => {
      const einde = evalFieldExpression('Lidmaatschappen.calculateEinde(field("Start"));', {
        functions: FIELD_SCRIPTS,
        fields: { Start: new Date(2026, 11, 14) },
      });
      expect(einde).toEqual(new Date(2027, 10, 26, 23, 59, 59, 999));

      expect(
        evalFieldExpression('Lidmaatschappen.formatEinde(field("Einde Calculation"));', {
          functions: FIELD_SCRIPTS,
          withMoment: true,
          fields: { "Einde Calculation": einde },
        })
      ).toBe("Friday, 26 November 2027");

      const activeStatus = evalFieldExpression('Lidmaatschappen.calculateStatus(field("Einde Calculation"));', {
        functions: FIELD_SCRIPTS,
        now: FIXED_NOW,
        fields: { "Einde Calculation": einde },
      });
      expect(activeStatus).toBe("geldig");

      expect(
        evalFieldExpression('Lidmaatschappen.calculateStatusKleur(field("Status"));', {
          functions: FIELD_SCRIPTS,
          fields: { Status: activeStatus },
        })
      ).toBe("green");

      const expiredStatus = evalFieldExpression('Lidmaatschappen.calculateStatus(field("Einde Calculation"));', {
        functions: FIELD_SCRIPTS,
        now: new Date(2027, 10, 27),
        fields: { "Einde Calculation": einde },
      });
      expect(expiredStatus).toBe("vervallen");

      expect(
        evalFieldExpression('Lidmaatschappen.calculateStatusKleur(field("Status"));', {
          functions: FIELD_SCRIPTS,
          fields: { Status: expiredStatus },
        })
      ).toBe("red");
    });
  });
});
