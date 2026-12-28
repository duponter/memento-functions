import { describe, expect, test } from "bun:test";
import { evalFieldExpression, loadFunctions, mockEntry, toJavaArray } from "../helpers/sandbox.js";

const SCRIPTS = ["utils.js", "forummortsel/leden.js", "forummortsel/uitleningen.js"];
const FIXED_NOW = new Date(2026, 5, 10, 20, 0, 0);
const CLUBAVOND = new Date(2026, 3, 17, 20, 0, 0);

function makeLid(voornaam, naam, id = undefined) {
  return mockEntry({ Voornaam: voornaam, Naam: naam }, id);
}

function makeLoan({ lid, title, uit, returned = null }) {
  return mockEntry({
    Jaarlid: lid ? [lid] : [],
    Spel: title !== undefined ? [mockEntry({ Title: title })] : [],
    Uit: uit,
    In: returned,
  });
}

function makeRhinoLoan({ lid, title, uit, returned = null }) {
  return mockEntry({
    Jaarlid: toJavaArray(lid ? [lid] : []),
    Spel: toJavaArray(title !== undefined ? [mockEntry({ Title: title })] : []),
    Uit: uit,
    In: returned,
  });
}

describe("functions/forummortsel/uitleningen.js", () => {
  const { Uitleningen } = loadFunctions(SCRIPTS, { now: FIXED_NOW });

  describe("calculatePeriode", () => {
    test.each([
      ["multi-month span in same year", new Date(2026, 0, 15), new Date(2026, 3, 10), null, 3],
      ["span across year boundary", new Date(2025, 10, 20), new Date(2026, 1, 10), null, 3],
      ["open loan using explicit referenceDate", new Date(2026, 1, 14), null, new Date(2026, 3, 18), 2],
      ["open loan falling back to current clock", new Date(2026, 2, 10), null, undefined, 3],
      ["ISO date strings", "2025-12-12", "2026-03-14", null, 3],
      ["numeric timestamps", new Date(2026, 0, 10).getTime(), new Date(2026, 2, 10).getTime(), null, 2],
    ])("counts calendar months for %s", (_name, dateUit, dateIn, refDate, expected) => {
      expect(Uitleningen.calculatePeriode(dateUit, dateIn, refDate)).toBe(expected);
    });

    test.each([
      ["borrowed and returned in same month", new Date(2026, 3, 5), new Date(2026, 3, 25), null],
      ["dateIn precedes dateUit", new Date(2026, 5, 10), new Date(2026, 3, 10), null],
      ["dateUit is missing", null, new Date(2026, 3, 10), null],
      ["dateUit is an invalid Date instance", new Date(Number.NaN), new Date(2026, 3, 10), null],
      ["dateUit is an invalid ISO calendar date", "2026-02-30", new Date(2026, 3, 10), null],
      ["dateIn is malformed (does not fall back to clock)", new Date(2026, 0, 10), "not-a-date", new Date(2026, 5, 10)],
      ["dateIn is an invalid ISO calendar date", new Date(2026, 0, 10), "2026-02-30", new Date(2026, 5, 10)],
    ])("returns 0 months when %s", (_name, dateUit, dateIn, refDate) => {
      expect(Uitleningen.calculatePeriode(dateUit, dateIn, refDate)).toBe(0);
    });
  });

  describe("filterForLid", () => {
    const jan = makeLid("Jan", "Peeters", "lid-1");
    const janOtherId = makeLid("Jan", "Peeters", "lid-99");
    const an = makeLid("An", "De Vries", "lid-2");

    const openLoan = makeLoan({ lid: jan, title: "Catan", uit: new Date(2026, 1, 14) });
    const returnedOnClubavond = makeLoan({
      lid: jan,
      title: "Wingspan",
      uit: new Date(2026, 0, 10),
      returned: new Date(2026, 3, 17, 19, 30),
    });
    const returnedAfterClubavond = makeLoan({
      lid: jan,
      title: "Ticket to Ride",
      uit: new Date(2026, 1, 14),
      returned: new Date(2026, 4, 15),
    });
    const startedAfterClubavond = makeLoan({
      lid: jan,
      title: "Dune",
      uit: new Date(2026, 4, 15),
    });
    const returnedEarlier = makeLoan({
      lid: jan,
      title: "Azul",
      uit: new Date(2025, 11, 12),
      returned: new Date(2026, 2, 13),
    });
    const malformedReturn = makeLoan({
      lid: jan,
      title: "Broken",
      uit: new Date(2026, 1, 14),
      returned: "not-a-date",
    });
    const otherMemberLoan = makeLoan({ lid: an, title: "Carcassonne", uit: new Date(2026, 2, 13) });
    const sameNameOtherIdLoan = makeLoan({ lid: janOtherId, title: "Terraforming Mars", uit: new Date(2026, 2, 13) });
    const brokenLoan = makeLoan({ lid: null, uit: null });

    test("includes loans open on, returned on, or returned after currentDate; excludes earlier returns and later starts", () => {
      expect(
        Uitleningen.filterForLid(
          [
            openLoan,
            returnedOnClubavond,
            returnedAfterClubavond,
            startedAfterClubavond,
            returnedEarlier,
            malformedReturn,
            otherMemberLoan,
            sameNameOtherIdLoan,
            brokenLoan,
          ],
          jan,
          CLUBAVOND
        )
      ).toEqual([openLoan, returnedOnClubavond, returnedAfterClubavond]);
    });

    test("returns only open loans when currentDate is null", () => {
      expect(Uitleningen.filterForLid([openLoan, returnedOnClubavond], jan, null)).toEqual([openLoan]);
    });

    test("supports Rhino Java array-like Entry[] wrappers for entries and Jaarlid links", () => {
      const rhinoOpen = makeRhinoLoan({ lid: jan, title: "Catan", uit: new Date(2026, 1, 14) });
      const rhinoReturned = makeRhinoLoan({
        lid: jan,
        title: "Wingspan",
        uit: new Date(2026, 0, 10),
        returned: new Date(2026, 3, 17, 19, 30),
      });
      const rhinoOther = makeRhinoLoan({ lid: an, title: "Carcassonne", uit: new Date(2026, 2, 13) });
      const entries = toJavaArray([rhinoOpen, rhinoReturned, rhinoOther]);

      expect(Uitleningen.filterForLid(entries, jan, CLUBAVOND)).toEqual([rhinoOpen, rhinoReturned]);
      expect(Uitleningen.filterForLid(toJavaArray([]), jan, CLUBAVOND)).toEqual([]);
    });

    test.each([
      ["entries list is null", null, jan],
      ["lid is null", [openLoan], null],
    ])("returns empty list when %s", (_name, entries, lid) => {
      expect(Uitleningen.filterForLid(entries, lid, CLUBAVOND)).toEqual([]);
    });
  });

  describe("filterOpenForLid", () => {
    const jan = makeLid("Jan", "Peeters", "lid-1");
    const janOtherId = makeLid("Jan", "Peeters", "lid-99");
    const an = makeLid("An", "De Vries", "lid-2");

    const openLoan = makeLoan({ lid: jan, title: "Catan", uit: new Date(2026, 1, 14) });
    const openLoanSameDay = makeLoan({ lid: jan, title: "Azul", uit: new Date(2026, 3, 17) });
    const returnedOnClubavond = makeLoan({
      lid: jan,
      title: "Wingspan",
      uit: new Date(2026, 0, 10),
      returned: new Date(2026, 3, 17),
    });
    const returnedLater = makeLoan({
      lid: jan,
      title: "Ticket to Ride",
      uit: new Date(2026, 1, 14),
      returned: new Date(2026, 4, 15),
    });
    const startedAfterClubavond = makeLoan({
      lid: jan,
      title: "Dune",
      uit: new Date(2026, 4, 15),
    });
    const otherMemberLoan = makeLoan({ lid: an, title: "Carcassonne", uit: new Date(2026, 2, 13) });
    const sameNameOtherIdLoan = makeLoan({ lid: janOtherId, title: "Mars", uit: new Date(2026, 2, 13) });
    const whitespaceInLoan = makeLoan({ lid: jan, title: "Splendor", uit: new Date(2026, 1, 14), returned: "   " });
    const malformedInLoan = makeLoan({
      lid: jan,
      title: "BrokenIn",
      uit: new Date(2026, 1, 14),
      returned: "not-a-date",
    });
    const missingUitLoan = makeLoan({ lid: jan, title: "NoUit", uit: null });
    const brokenLoan = makeLoan({ lid: null, uit: null });

    test("returns only unreturned loans borrowed on or before currentDate for the matching Lid", () => {
      expect(
        Uitleningen.filterOpenForLid(
          [
            null,
            openLoan,
            openLoanSameDay,
            whitespaceInLoan,
            missingUitLoan,
            malformedInLoan,
            returnedOnClubavond,
            returnedLater,
            startedAfterClubavond,
            otherMemberLoan,
            sameNameOtherIdLoan,
            brokenLoan,
          ],
          jan,
          CLUBAVOND
        )
      ).toEqual([openLoan, openLoanSameDay, whitespaceInLoan, missingUitLoan]);
    });

    test("does not filter future-started open loans when currentDate is null or invalid", () => {
      expect(Uitleningen.filterOpenForLid([openLoan, startedAfterClubavond, returnedOnClubavond], jan, null)).toEqual([
        openLoan,
        startedAfterClubavond,
      ]);
      expect(
        Uitleningen.filterOpenForLid([openLoan, startedAfterClubavond, returnedOnClubavond], jan, "not-a-date")
      ).toEqual([openLoan, startedAfterClubavond]);
    });

    test("supports Rhino Java array-like Entry[] wrappers and empty lists", () => {
      const rhinoOpen = makeRhinoLoan({ lid: jan, title: "Catan", uit: new Date(2026, 1, 14) });
      const rhinoReturned = makeRhinoLoan({
        lid: jan,
        title: "Wingspan",
        uit: new Date(2026, 0, 10),
        returned: new Date(2026, 3, 17),
      });
      expect(Uitleningen.filterOpenForLid(toJavaArray([rhinoOpen, rhinoReturned]), jan, CLUBAVOND)).toEqual([
        rhinoOpen,
      ]);
      expect(Uitleningen.filterOpenForLid([], jan, CLUBAVOND)).toEqual([]);
      expect(Uitleningen.filterOpenForLid(toJavaArray([]), jan, CLUBAVOND)).toEqual([]);
    });

    test.each([
      ["entries list is null", null, jan],
      ["lid is null", [openLoan], null],
    ])("returns empty list when %s", (_name, entries, lid) => {
      expect(Uitleningen.filterOpenForLid(entries, lid, CLUBAVOND)).toEqual([]);
    });
  });

  describe("calculateBedrag", () => {
    const returned3Months = makeLoan({ uit: new Date(2026, 0, 10), returned: new Date(2026, 3, 17) });
    const returned1Month = makeLoan({ uit: new Date(2026, 2, 13), returned: new Date(2026, 3, 17) });
    const returnedLater = makeLoan({ uit: new Date(2026, 1, 14), returned: new Date(2026, 4, 15) });
    const openLoan = makeLoan({ uit: new Date(2025, 11, 12) });
    const negativeLoan = makeLoan({ uit: new Date(2026, 4, 10), returned: new Date(2026, 3, 17) });
    const missingUit = makeLoan({ uit: null, returned: new Date(2026, 3, 17) });

    test.each([
      ["sums returned loans at EUR 1/month and ignores open loans", [returned3Months, returned1Month, openLoan], 1, undefined, 4],
      ["applies decimal rate cleanly", [returned3Months, returned1Month], 1.5, undefined, 6],
      ["avoids floating-point drift (3 * 0.1)", [returned3Months], 0.1, undefined, 0.3],
      ["ignores loans returned after referenceDate (historical accuracy)", [returned3Months, returnedLater], 1, CLUBAVOND, 3],
      ["ignores negative period and missing Uit", [returned1Month, negativeLoan, missingUit], 1, CLUBAVOND, 1],
    ])("%s", (_name, entries, rate, refDate, expected) => {
      expect(Uitleningen.calculateBedrag(entries, rate, refDate)).toBe(expected);
    });

    test("supports Rhino Java array-like Entry[] wrappers", () => {
      expect(Uitleningen.calculateBedrag(toJavaArray([returned3Months, returned1Month, openLoan]), 1, CLUBAVOND)).toBe(4);
      expect(Uitleningen.calculateBedrag(toJavaArray([]), 1, CLUBAVOND)).toBe(0);
    });

    test.each([
      ["all loans are still open", [openLoan], 1],
      ["entries list is empty", [], 1],
      ["entries list is null", null, 1],
      ["rate is 0", [returned3Months], 0],
      ["rate is negative", [returned3Months], -1],
    ])("returns 0 when %s", (_name, entries, rate) => {
      expect(Uitleningen.calculateBedrag(entries, rate, CLUBAVOND)).toBe(0);
    });
  });

  describe("formatSpelLines", () => {
    test("formats numbered lines for returned, open, and missing-Uit loans", () => {
      const loans = [
        makeLoan({ title: "Wingspan", uit: new Date(2026, 0, 10), returned: new Date(2026, 3, 17) }),
        makeLoan({ title: "Catan", uit: new Date(2026, 1, 14) }),
        makeLoan({ title: "Azul", uit: null }),
      ];

      expect(Uitleningen.formatSpelLines(loans, CLUBAVOND)).toEqual([
        "1) Wingspan, teruggebracht na 3 maand(en)",
        "2) Catan, al uitgeleend voor 2 maand(en)",
        "3) Azul, uitleendatum onbekend",
      ]);
    });

    test.each([
      ["empty JS array", []],
      ["empty Rhino array", toJavaArray([])],
      ["null", null],
    ])("returns empty array for %s", (_name, entries) => {
      expect(Uitleningen.formatSpelLines(entries, CLUBAVOND)).toEqual([]);
    });
  });

  describe("formatUitgeleendeSpellen", () => {
    test("formats returned, open, future-returned (as open on referenceDate), missing-title, and missing-Uit loans", () => {
      const loans = [
        makeLoan({ title: "Wingspan", uit: new Date(2026, 0, 10), returned: new Date(2026, 3, 17) }),
        makeLoan({ title: "Catan", uit: new Date(2026, 1, 14) }),
        makeLoan({ title: "Ticket to Ride", uit: new Date(2026, 1, 14), returned: new Date(2026, 4, 15) }),
        makeLoan({ uit: new Date(2026, 2, 13) }),
        makeLoan({ title: "Azul", uit: null }),
      ];

      expect(Uitleningen.formatUitgeleendeSpellen(loans, 1.5, CLUBAVOND)).toBe(
        [
          "Volgens Uitleningen te betalen: EUR 4,50",
          "Overzicht uitleningen:",
          "1) Wingspan, teruggebracht na 3 maand(en)",
          "2) Catan, al uitgeleend voor 2 maand(en)",
          "3) Ticket to Ride, al uitgeleend voor 2 maand(en)",
          "4) Onbekend spel, al uitgeleend voor 1 maand(en)",
          "5) Azul, uitleendatum onbekend",
        ].join("\n")
      );
    });

    test("formats open-only loans with EUR 0,00 payable", () => {
      const loans = [makeLoan({ title: "Catan", uit: new Date(2026, 1, 14) })];
      expect(Uitleningen.formatUitgeleendeSpellen(loans, 1, CLUBAVOND)).toBe(
        [
          "Volgens Uitleningen te betalen: EUR 0,00",
          "Overzicht uitleningen:",
          "1) Catan, al uitgeleend voor 2 maand(en)",
        ].join("\n")
      );
    });

    test("supports Rhino Java array-like Entry[] wrappers for entries and Spel links", () => {
      const loans = toJavaArray([
        makeRhinoLoan({ title: "Wingspan", uit: new Date(2026, 0, 10), returned: new Date(2026, 3, 17) }),
        makeRhinoLoan({ title: "Catan", uit: new Date(2026, 1, 14) }),
      ]);

      expect(Uitleningen.formatUitgeleendeSpellen(loans, 1.5, CLUBAVOND)).toBe(
        [
          "Volgens Uitleningen te betalen: EUR 4,50",
          "Overzicht uitleningen:",
          "1) Wingspan, teruggebracht na 3 maand(en)",
          "2) Catan, al uitgeleend voor 2 maand(en)",
        ].join("\n")
      );
      expect(Uitleningen.formatUitgeleendeSpellen(toJavaArray([]), 1, CLUBAVOND)).toBe("");
    });

    test.each([
      ["entries list is empty", []],
      ["entries list is null", null],
    ])("returns empty summary when %s", (_name, entries) => {
      expect(Uitleningen.formatUitgeleendeSpellen(entries, 1, CLUBAVOND)).toBe("");
    });
  });

  describe("switchTeruggebracht", () => {
    const REVERT_MESSAGE =
      "Zet teruggebracht manueel op 'Nee' en maak de datum van terugbrenging expliciet leeg om een terugbrenging ongedaan te maken.";
    const SET_TODAY_MESSAGE =
      "Teruggebracht werd op 'Ja' gezet, waardoor de datum van terugbrenging automatisch wordt gezet op vandaag.";
    const NO_CHANGE = { changed: false, field: null, value: null, message: "" };

    test.each([
      ["Date instance", new Date(2026, 3, 17)],
      ["ISO date string", "2026-04-17"],
      ["numeric timestamp", new Date(2026, 3, 17).getTime()],
    ])("reverts Teruggebracht to 'Ja' when In is set (%s) and Teruggebracht is 'Nee'", (_name, dateIn) => {
      expect(Uitleningen.switchTeruggebracht(dateIn, "Nee")).toEqual({
        changed: true,
        field: "Teruggebracht",
        value: "Ja",
        message: REVERT_MESSAGE,
      });
    });

    test.each([
      ["null", null],
      ["undefined", undefined],
      ["empty string", ""],
      ["whitespace string", "   "],
      ["invalid Date instance", new Date(Number.NaN)],
      ["malformed date string", "not-a-date"],
    ])("sets In to current clock when In is %s and Teruggebracht is 'Ja'", (_name, dateIn) => {
      const result = Uitleningen.switchTeruggebracht(dateIn, "Ja");
      expect(result.changed).toBe(true);
      expect(result.field).toBe("In");
      expect(result.value.getTime()).toBe(FIXED_NOW.getTime());
      expect(result.message).toBe(SET_TODAY_MESSAGE);
    });

    test("uses explicit referenceDate when In is unset and Teruggebracht is 'Ja'", () => {
      const result = Uitleningen.switchTeruggebracht(null, "Ja", CLUBAVOND);
      expect(result.changed).toBe(true);
      expect(result.field).toBe("In");
      expect(result.value.getTime()).toBe(CLUBAVOND.getTime());
      expect(result.message).toBe(SET_TODAY_MESSAGE);
    });

    test("falls back to current clock when referenceDate is invalid", () => {
      const result = Uitleningen.switchTeruggebracht(null, "Ja", "not-a-date");
      expect(result.changed).toBe(true);
      expect(result.field).toBe("In");
      expect(result.value.getTime()).toBe(FIXED_NOW.getTime());
      expect(result.message).toBe(SET_TODAY_MESSAGE);
    });

    test.each([
      ["In is set and Teruggebracht is 'Ja'", new Date(2026, 3, 17), "Ja"],
      ["In is set and Teruggebracht is null", new Date(2026, 3, 17), null],
      ["In is set and Teruggebracht is empty", new Date(2026, 3, 17), ""],
      ["In is set and Teruggebracht is unknown", new Date(2026, 3, 17), "Onbekend"],
      ["In is unset and Teruggebracht is 'Nee'", null, "Nee"],
      ["In is unset and Teruggebracht is null", null, null],
      ["In is unset and Teruggebracht is empty", "", ""],
      ["In is unset and Teruggebracht is unknown", null, "Onbekend"],
    ])("returns no change when %s", (_name, dateIn, teruggebracht) => {
      expect(Uitleningen.switchTeruggebracht(dateIn, teruggebracht)).toEqual(NO_CHANGE);
    });
  });

  describe("Memento JavaScript Field integration", () => {
    test("evaluates time-dependent calculatePeriode expression deterministically", () => {
      const result = evalFieldExpression('Uitleningen.calculatePeriode(field("Uit"), field("In"));', {
        functions: SCRIPTS,
        now: FIXED_NOW,
        fields: { Uit: new Date(2026, 2, 10) },
      });
      expect(result).toBe(3);
    });

    test("evaluates switchTeruggebracht deterministically against fixed clock", () => {
      const result = evalFieldExpression(
        'Uitleningen.switchTeruggebracht(field("In"), field("Teruggebracht"));',
        {
          functions: SCRIPTS,
          now: FIXED_NOW,
          fields: { In: null, Teruggebracht: "Ja" },
        }
      );
      expect(result.changed).toBe(true);
      expect(result.field).toBe("In");
      expect(result.value.getTime()).toBe(FIXED_NOW.getTime());
    });
  });
});
