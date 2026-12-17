import { describe, expect, test } from "bun:test";
import { evalFieldExpression, loadFunctions, mockEntry } from "../helpers/memento.js";

const SCRIPTS = ["memento-utils.js", "forummortsel/leden.js", "forummortsel/uitleningen.js"];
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

describe("functions/forummortsel/uitleningen.js", () => {
  const { Uitleningen } = loadFunctions(SCRIPTS, { now: FIXED_NOW });

  describe("calculatePeriode", () => {
    test.each([
      ["same month returns 0", new Date(2026, 3, 5), new Date(2026, 3, 25), null, 0],
      ["multi-month same year", new Date(2026, 0, 15), new Date(2026, 3, 10), null, 3],
      ["across year boundary", new Date(2025, 10, 20), new Date(2026, 1, 10), null, 3],
      ["dateIn before dateUit clamped to 0", new Date(2026, 5, 10), new Date(2026, 3, 10), null, 0],
      ["open loan uses explicit referenceDate", new Date(2026, 1, 14), null, new Date(2026, 3, 18), 2],
      ["open loan falls back to fixed clock when referenceDate omitted", new Date(2026, 2, 10), null, undefined, 3],
      ["accepts ISO date strings", "2025-12-12", "2026-03-14", null, 3],
      ["accepts numeric timestamps", new Date(2026, 0, 10).getTime(), new Date(2026, 2, 10).getTime(), null, 2],
      ["missing dateUit returns 0", null, new Date(2026, 3, 10), null, 0],
      ["invalid Date instance returns 0", new Date(Number.NaN), new Date(2026, 3, 10), null, 0],
      ["invalid ISO calendar dateUit returns 0", "2026-02-30", new Date(2026, 3, 10), null, 0],
      ["malformed non-empty dateIn returns 0 instead of falling back to clock", new Date(2026, 0, 10), "not-a-date", new Date(2026, 5, 10), 0],
      ["invalid ISO calendar dateIn returns 0", new Date(2026, 0, 10), "2026-02-30", new Date(2026, 5, 10), 0],
    ])("%s", (_name, dateUit, dateIn, refDate, expected) => {
      expect(Uitleningen.calculatePeriode(dateUit, dateIn, refDate)).toBe(expected);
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

    test.each([
      ["null list", null, jan],
      ["null lid", [openLoan], null],
    ])("returns [] for %s", (_name, entries, lid) => {
      expect(Uitleningen.filterForLid(entries, lid, CLUBAVOND)).toEqual([]);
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
      ["open-only list returns 0", [openLoan], 1, CLUBAVOND, 0],
      ["empty list returns 0", [], 1, CLUBAVOND, 0],
      ["null list returns 0", null, 1, CLUBAVOND, 0],
      ["zero rate returns 0", [returned3Months], 0, CLUBAVOND, 0],
      ["negative rate returns 0", [returned3Months], -1, CLUBAVOND, 0],
    ])("%s", (_name, entries, rate, refDate, expected) => {
      expect(Uitleningen.calculateBedrag(entries, rate, refDate)).toBe(expected);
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

    test.each([
      ["empty array", []],
      ["null", null],
    ])("returns empty string for %s", (_name, entries) => {
      expect(Uitleningen.formatUitgeleendeSpellen(entries, 1, CLUBAVOND)).toBe("");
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
  });
});
