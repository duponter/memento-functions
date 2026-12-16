import { describe, expect, test } from "bun:test";
import { evalFieldExpression, loadFunctions } from "../helpers/memento.js";

const SCRIPT = "forummortsel/aanwezigheden.js";
const FIXED_NOW = new Date(2026, 5, 10, 20, 0, 0);
const CLUBAVOND = new Date(2026, 3, 17, 20, 0, 0);

const DEFAULT_TARIEVEN = {
  nieuw: 0,
  jaarlid: 0,
  bezoeker: 2,
  individueel: 12,
  familie: 18,
  uitlening: 1,
};

const DEFAULT_REKENING = {
  houder: "Forum Mortsel vzw",
  iban: "BE68 5390 0754 7034",
  bic: "",
};

function mockEntry(initialFields = {}, id = undefined) {
  const store = { ...initialFields };
  const entry = {
    field(name) {
      if (!Object.prototype.hasOwnProperty.call(store, name)) {
        return null;
      }
      const value = store[name];
      return value === undefined ? null : value;
    },
  };
  if (id !== undefined) {
    entry.id = id;
  }
  return entry;
}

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

function expectedQr({ amount, message = "", houder = "Forum Mortsel vzw", iban = "BE68539007547034", bic = "" }) {
  const lines = ["BCD", "002", "1", "SCT", bic, houder, iban, amount];
  if (message) {
    lines.push("", "", message);
  }
  return lines.join("\n");
}

describe("functions/forummortsel/aanwezigheden.js", () => {
  const { Aanwezigheden } = loadFunctions(SCRIPT, { now: FIXED_NOW });

  describe("bijdrageForHoedanigheid", () => {
    test.each([
      ["Nieuw jaarlid", "Nieuw jaarlid", DEFAULT_TARIEVEN, { bedrag: 12, label: "Jaarlid" }],
      ["Nieuw jaarlid - familie", "Nieuw jaarlid - familie", DEFAULT_TARIEVEN, { bedrag: 18, label: "Jaarlid familie" }],
      ["Eénmalig", "Eénmalig", DEFAULT_TARIEVEN, { bedrag: 2, label: "Clubavond" }],
      ["Eerste deelname (0 fee)", "Eerste deelname", DEFAULT_TARIEVEN, { bedrag: 0, label: "" }],
      ["Jaarlid (0 fee)", "Jaarlid", DEFAULT_TARIEVEN, { bedrag: 0, label: "" }],
      ["Jaarlid (non-zero fee)", "Jaarlid", { ...DEFAULT_TARIEVEN, jaarlid: 2 }, { bedrag: 2, label: "Clubavond jaarlid" }],
      ["Eerste deelname (non-zero fee)", "Eerste deelname", { ...DEFAULT_TARIEVEN, nieuw: 1.5 }, { bedrag: 1.5, label: "Eerste clubavond" }],
      ["configured fee 0 omits label", "Nieuw jaarlid", { ...DEFAULT_TARIEVEN, individueel: 0 }, { bedrag: 0, label: "" }],
      ["comma decimal rate", "Eénmalig", { ...DEFAULT_TARIEVEN, bezoeker: "2,50" }, { bedrag: 2.5, label: "Clubavond" }],
      ["unknown value", "Onbekend", DEFAULT_TARIEVEN, { bedrag: 0, label: "" }],
      ["null hoedanigheid", null, DEFAULT_TARIEVEN, { bedrag: 0, label: "" }],
      ["empty string", "", DEFAULT_TARIEVEN, { bedrag: 0, label: "" }],
      ["null tarieven", "Nieuw jaarlid", null, { bedrag: 0, label: "" }],
      ["negative fee", "Eénmalig", { bezoeker: -5 }, { bedrag: 0, label: "" }],
    ])("%s", (_name, hoedanigheid, tarieven, expected) => {
      expect(Aanwezigheden.bijdrageForHoedanigheid(hoedanigheid, tarieven)).toEqual(expected);
    });
  });

  describe("normalizeUitleningenBedrag", () => {
    test.each([
      ["Jaarlid integer", "Jaarlid", 3, 3],
      ["Nieuw jaarlid dot-decimal string", "Nieuw jaarlid", " 2.5 ", 2.5],
      ["Nieuw jaarlid - familie comma-decimal string", "Nieuw jaarlid - familie", "2,50", 2.5],
      ["rounds to 2 decimals", "Jaarlid", 1.236, 1.24],
      ["zero string", "Jaarlid", "0", 0],
      ["forces 0 for Eénmalig", "Eénmalig", 5, 0],
      ["forces 0 for Eerste deelname", "Eerste deelname", 3, 0],
      ["forces 0 for null hoedanigheid (allowlist)", null, 4, 0],
      ["forces 0 for empty hoedanigheid (allowlist)", "", 4, 0],
      ["forces 0 for typo hoedanigheid (allowlist)", "Eenmalig", 4, 0],
      ["coerces null to 0", "Jaarlid", null, 0],
      ["coerces undefined to 0", "Jaarlid", undefined, 0],
      ["coerces empty string to 0", "Jaarlid", "", 0],
      ["coerces whitespace to 0", "Jaarlid", "   ", 0],
      ["coerces negative number to 0", "Jaarlid", -4, 0],
      ["coerces NaN to 0", "Jaarlid", Number.NaN, 0],
      ["coerces Infinity to 0", "Jaarlid", Number.POSITIVE_INFINITY, 0],
      ["coerces non-numeric string to 0", "Jaarlid", "abc", 0],
      ["coerces boolean to 0", "Jaarlid", true, 0],
      ["coerces array to 0", "Jaarlid", [3], 0],
      ["coerces object to 0", "Jaarlid", {}, 0],
    ])("%s", (_name, hoedanigheid, rawValue, expected) => {
      expect(Aanwezigheden.normalizeUitleningenBedrag(hoedanigheid, rawValue)).toBe(expected);
    });
  });

  describe("createTransferQR", () => {
    test("creates EPC069-12 payload with normalized IBAN and no trailing newline", () => {
      expect(
        Aanwezigheden.createTransferQR(12, "Forum Mortsel Jaarlid Jan Peeters", DEFAULT_REKENING)
      ).toBe(
        expectedQr({
          amount: "EUR12",
          message: "Forum Mortsel Jaarlid Jan Peeters",
        })
      );
    });

    test("omits trailing empty optional lines when message is empty", () => {
      expect(Aanwezigheden.createTransferQR(5, "", DEFAULT_REKENING)).toBe(
        expectedQr({ amount: "EUR5" })
      );
    });

    test("normalizes BIC, formats fractional euros to 2 decimals, and collapses newlines", () => {
      const rekeningWithBic = {
        houder: "Forum\nMortsel",
        iban: "be68 5390 0754 7034",
        bic: " bbrube bb ",
      };
      expect(Aanwezigheden.createTransferQR(0.1 + 0.2 + 2, "Test\nLine", rekeningWithBic)).toBe(
        expectedQr({
          amount: "EUR2.30",
          message: "Test Line",
          houder: "Forum Mortsel",
          bic: "BBRUBEBB",
        })
      );
    });

    test("rounds 1.999 to EUR2 and truncates houder (70) and message (140) to EPC069-12 limits", () => {
      const longHouder = "H".repeat(90);
      const longMessage = "M".repeat(160);
      expect(
        Aanwezigheden.createTransferQR(1.999, longMessage, { houder: longHouder, iban: "BE68539007547034" })
      ).toBe(
        expectedQr({
          amount: "EUR2",
          houder: "H".repeat(70),
          message: "M".repeat(140),
        })
      );
    });

    test.each([
      ["zero amount", 0, DEFAULT_REKENING],
      ["sub-cent positive amount rounding to 0", 0.004, DEFAULT_REKENING],
      ["negative amount", -10, DEFAULT_REKENING],
      ["amount exceeding EPC max", 1000000000, DEFAULT_REKENING],
      ["null amount", null, DEFAULT_REKENING],
      ["missing rekening", 10, null],
      ["missing houder", 10, { iban: "BE68539007547034" }],
      ["whitespace-only houder", 10, { houder: "   ", iban: "BE68539007547034" }],
      ["missing iban", 10, { houder: "Forum Mortsel" }],
      ["whitespace-only iban", 10, { houder: "Forum Mortsel", iban: "   " }],
    ])("returns empty string for %s", (_name, amount, rekening) => {
      expect(Aanwezigheden.createTransferQR(amount, "Msg", rekening)).toBe("");
    });
  });

  describe("createBetalingQR", () => {
    test.each([
      [
        "Nieuw jaarlid + uitleningen",
        "Jan",
        "Peeters",
        "Nieuw jaarlid",
        3,
        DEFAULT_TARIEVEN,
        expectedQr({ amount: "EUR15", message: "Forum Mortsel Jaarlid en Uitleningen Jan Peeters" }),
      ],
      [
        "Nieuw jaarlid - familie only",
        "Jan",
        "Peeters",
        "Nieuw jaarlid - familie",
        0,
        DEFAULT_TARIEVEN,
        expectedQr({ amount: "EUR18", message: "Forum Mortsel Jaarlid familie Jan Peeters" }),
      ],
      [
        "Jaarlid with loans only (0 evening fee)",
        "Jan",
        "Peeters",
        "Jaarlid",
        3,
        DEFAULT_TARIEVEN,
        expectedQr({ amount: "EUR3", message: "Forum Mortsel Uitleningen Jan Peeters" }),
      ],
      [
        "Jaarlid with non-zero evening fee + loans",
        "Jan",
        "Peeters",
        "Jaarlid",
        1,
        { ...DEFAULT_TARIEVEN, jaarlid: 2 },
        expectedQr({ amount: "EUR3", message: "Forum Mortsel Clubavond jaarlid en Uitleningen Jan Peeters" }),
      ],
      [
        "Eénmalig ignores uitleningen",
        "An",
        "De Vries",
        "Eénmalig",
        5,
        DEFAULT_TARIEVEN,
        expectedQr({ amount: "EUR2", message: "Forum Mortsel Clubavond An De Vries" }),
      ],
      [
        "sub-cent uitleningen does not add Uitleningen to message",
        "Jan",
        "Peeters",
        "Nieuw jaarlid",
        0.001,
        DEFAULT_TARIEVEN,
        expectedQr({ amount: "EUR12", message: "Forum Mortsel Jaarlid Jan Peeters" }),
      ],
      [
        "missing voornaam omits extra space",
        null,
        "Peeters",
        "Eénmalig",
        0,
        DEFAULT_TARIEVEN,
        expectedQr({ amount: "EUR2", message: "Forum Mortsel Clubavond Peeters" }),
      ],
      [
        "Eerste deelname with 0 fee returns empty string",
        "An",
        "De Vries",
        "Eerste deelname",
        4,
        DEFAULT_TARIEVEN,
        "",
      ],
      [
        "Jaarlid with 0 total returns empty string",
        "Jan",
        "Peeters",
        "Jaarlid",
        0,
        DEFAULT_TARIEVEN,
        "",
      ],
    ])("%s", (_name, voornaam, naam, hoedanigheid, uitleningen, tarieven, expected) => {
      expect(
        Aanwezigheden.createBetalingQR(voornaam, naam, hoedanigheid, uitleningen, tarieven, DEFAULT_REKENING)
      ).toBe(expected);
    });

    test("returns empty string when rekening is incomplete", () => {
      expect(Aanwezigheden.createBetalingQR("Jan", "Peeters", "Nieuw jaarlid", 0, DEFAULT_TARIEVEN, null)).toBe("");
    });
  });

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
      expect(Aanwezigheden.calculatePeriode(dateUit, dateIn, refDate)).toBe(expected);
    });
  });

  describe("filterUitleningen", () => {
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
      const result = Aanwezigheden.filterUitleningen(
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
      );
      expect(result).toEqual([openLoan, returnedOnClubavond, returnedAfterClubavond]);
    });

    test("matches numeric id 0 strictly", () => {
      const lidZero = makeLid("Jan", "Peeters", 0);
      const loanZero = makeLoan({ lid: makeLid("Jan", "Peeters", 0), title: "Catan", uit: new Date(2026, 1, 14) });
      const loanOne = makeLoan({ lid: makeLid("Jan", "Peeters", 1), title: "Azul", uit: new Date(2026, 1, 14) });
      expect(Aanwezigheden.filterUitleningen([loanZero, loanOne], lidZero, CLUBAVOND)).toEqual([loanZero]);
    });

    test("falls back to Voornaam + Naam when only one or neither entry has an id", () => {
      const lidNoId = makeLid("Jan", "Peeters");
      const loanWithId = makeLoan({ lid: jan, title: "Catan", uit: new Date(2026, 2, 13) });
      expect(Aanwezigheden.filterUitleningen([loanWithId], lidNoId, CLUBAVOND)).toEqual([loanWithId]);
    });

    test("returns only open loans when currentDate is null", () => {
      expect(Aanwezigheden.filterUitleningen([openLoan, returnedOnClubavond], jan, null)).toEqual([openLoan]);
    });

    test("does not match two nameless entries without ids", () => {
      const nameless = makeLid("", "");
      const namelessLoan = makeLoan({ lid: makeLid("", ""), title: "Catan", uit: new Date(2026, 1, 14) });
      expect(Aanwezigheden.filterUitleningen([namelessLoan], nameless, CLUBAVOND)).toEqual([]);
    });

    test.each([
      ["null list", null, jan],
      ["null lid", [openLoan], null],
    ])("returns [] for %s", (_name, entries, lid) => {
      expect(Aanwezigheden.filterUitleningen(entries, lid, CLUBAVOND)).toEqual([]);
    });
  });

  describe("calculateUitleningenBedrag", () => {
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
      expect(Aanwezigheden.calculateUitleningenBedrag(entries, rate, refDate)).toBe(expected);
    });
  });

  describe("formatUitgeleendeSpellen", () => {
    test("formats returned, open, future-returned (treated as open on referenceDate), missing-title, and missing-Uit loans", () => {
      const loans = [
        makeLoan({ title: "Wingspan", uit: new Date(2026, 0, 10), returned: new Date(2026, 3, 17) }),
        makeLoan({ title: "Catan", uit: new Date(2026, 1, 14) }),
        makeLoan({ title: "Ticket to Ride", uit: new Date(2026, 1, 14), returned: new Date(2026, 4, 15) }),
        makeLoan({ uit: new Date(2026, 2, 13) }),
        makeLoan({ title: "Azul", uit: null }),
      ];

      expect(Aanwezigheden.formatUitgeleendeSpellen(loans, 1.5, CLUBAVOND)).toBe(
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
      expect(Aanwezigheden.formatUitgeleendeSpellen(loans, 1, CLUBAVOND)).toBe(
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
      expect(Aanwezigheden.formatUitgeleendeSpellen(entries, 1, CLUBAVOND)).toBe("");
    });
  });

  describe("calculateReadOnlyFields", () => {
    const jan = makeLid("Jan", "Peeters", "lid-1");
    const loans = [
      makeLoan({ lid: jan, title: "Wingspan", uit: new Date(2026, 0, 10), returned: new Date(2026, 3, 17) }),
      makeLoan({ lid: jan, title: "Catan", uit: new Date(2026, 1, 14) }),
      makeLoan({ lid: jan, title: "Ticket to Ride", uit: new Date(2026, 1, 14), returned: new Date(2026, 4, 15) }),
      makeLoan({ lid: jan, title: "Dune", uit: new Date(2026, 4, 15) }),
    ];

    test("computes all 5 fields with historical Datum accuracy (independent of later clock)", () => {
      const { Aanwezigheden: LaterAanwezigheden } = loadFunctions(SCRIPT, {
        now: new Date(2027, 0, 15),
      });
      const entry = mockEntry({
        Hoedanigheid: "Nieuw jaarlid",
        Uitleningen: 3,
        Lid: [jan],
        Datum: CLUBAVOND,
      });

      expect(
        LaterAanwezigheden.calculateReadOnlyFields(entry, loans, DEFAULT_TARIEVEN, DEFAULT_REKENING)
      ).toEqual({
        bijdrage: 12,
        uitleningen: 3,
        totaal: 15,
        betaling: expectedQr({
          amount: "EUR15",
          message: "Forum Mortsel Jaarlid en Uitleningen Jan Peeters",
        }),
        uitgeleendeSpellen: [
          "Volgens Uitleningen te betalen: EUR 3,00",
          "Overzicht uitleningen:",
          "1) Wingspan, teruggebracht na 3 maand(en)",
          "2) Catan, al uitgeleend voor 2 maand(en)",
          "3) Ticket to Ride, al uitgeleend voor 2 maand(en)",
        ].join("\n"),
      });
    });

    test("forces uitleningen to 0 for Eénmalig while still showing existing Uitgeleende spellen", () => {
      const entry = mockEntry({
        Hoedanigheid: "Eénmalig",
        Uitleningen: 5,
        Lid: [jan],
        Datum: CLUBAVOND,
      });

      expect(
        Aanwezigheden.calculateReadOnlyFields(entry, [loans[1]], DEFAULT_TARIEVEN, DEFAULT_REKENING)
      ).toEqual({
        bijdrage: 2,
        uitleningen: 0,
        totaal: 2,
        betaling: expectedQr({
          amount: "EUR2",
          message: "Forum Mortsel Clubavond Jan Peeters",
        }),
        uitgeleendeSpellen: [
          "Volgens Uitleningen te betalen: EUR 0,00",
          "Overzicht uitleningen:",
          "1) Catan, al uitgeleend voor 2 maand(en)",
        ].join("\n"),
      });
    });

    test("forces uitleningen to 0 and returns empty QR for Eerste deelname with 0 fee", () => {
      const entry = mockEntry({
        Hoedanigheid: "Eerste deelname",
        Uitleningen: 5,
        Lid: [jan],
        Datum: CLUBAVOND,
      });

      expect(
        Aanwezigheden.calculateReadOnlyFields(entry, [], DEFAULT_TARIEVEN, DEFAULT_REKENING)
      ).toEqual({
        bijdrage: 0,
        uitleningen: 0,
        totaal: 0,
        betaling: "",
        uitgeleendeSpellen: "",
      });
    });

    test("uses explicit referenceDate when entry Datum is unset", () => {
      const entry = mockEntry({
        Hoedanigheid: "Jaarlid",
        Uitleningen: 0,
        Lid: [jan],
        Datum: null,
      });

      expect(
        Aanwezigheden.calculateReadOnlyFields(entry, [loans[1]], DEFAULT_TARIEVEN, DEFAULT_REKENING, CLUBAVOND)
      ).toEqual({
        bijdrage: 0,
        uitleningen: 0,
        totaal: 0,
        betaling: "",
        uitgeleendeSpellen: [
          "Volgens Uitleningen te betalen: EUR 0,00",
          "Overzicht uitleningen:",
          "1) Catan, al uitgeleend voor 2 maand(en)",
        ].join("\n"),
      });
    });

    test("falls back to fixed current clock when both entry Datum and referenceDate are unset", () => {
      const entry = mockEntry({
        Hoedanigheid: "Jaarlid",
        Uitleningen: 0,
        Lid: [jan],
        Datum: null,
      });

      expect(
        Aanwezigheden.calculateReadOnlyFields(entry, [loans[1]], DEFAULT_TARIEVEN, DEFAULT_REKENING)
      ).toEqual({
        bijdrage: 0,
        uitleningen: 0,
        totaal: 0,
        betaling: "",
        uitgeleendeSpellen: [
          "Volgens Uitleningen te betalen: EUR 0,00",
          "Overzicht uitleningen:",
          "1) Catan, al uitgeleend voor 4 maand(en)",
        ].join("\n"),
      });
    });

    test("handles missing Lid and empty Uitleningen defensively", () => {
      const entry = mockEntry({
        Hoedanigheid: "Nieuw jaarlid - familie",
        Uitleningen: "",
        Lid: [],
        Datum: CLUBAVOND,
      });

      expect(
        Aanwezigheden.calculateReadOnlyFields(entry, loans, DEFAULT_TARIEVEN, DEFAULT_REKENING)
      ).toEqual({
        bijdrage: 18,
        uitleningen: 0,
        totaal: 18,
        betaling: expectedQr({
          amount: "EUR18",
          message: "Forum Mortsel Jaarlid familie",
        }),
        uitgeleendeSpellen: "",
      });
    });
  });

  describe("Memento JavaScript Field integration", () => {
    test("evaluates 1-line bijdrageForHoedanigheid expression without moment.min.js", () => {
      const result = evalFieldExpression(
        `Aanwezigheden.bijdrageForHoedanigheid(field("Hoedanigheid"), ${JSON.stringify(DEFAULT_TARIEVEN)}).bedrag;`,
        {
          functions: [SCRIPT],
          fields: { Hoedanigheid: "Nieuw jaarlid" },
        }
      );
      expect(result).toBe(12);
    });

    test("evaluates 1-line createBetalingQR expression", () => {
      const result = evalFieldExpression(
        `Aanwezigheden.createBetalingQR("Jan", "Peeters", field("Hoedanigheid"), field("Uitleningen"), ${JSON.stringify(DEFAULT_TARIEVEN)}, ${JSON.stringify(DEFAULT_REKENING)});`,
        {
          functions: [SCRIPT],
          fields: { Hoedanigheid: "Jaarlid", Uitleningen: 3 },
        }
      );
      expect(result).toBe(
        expectedQr({ amount: "EUR3", message: "Forum Mortsel Uitleningen Jan Peeters" })
      );
    });

    test("handles unset Memento fields cleanly", () => {
      const result = evalFieldExpression(
        'Aanwezigheden.normalizeUitleningenBedrag(field("Hoedanigheid"), field("Uitleningen"));',
        {
          functions: [SCRIPT],
          fields: {},
        }
      );
      expect(result).toBe(0);
    });

    test("evaluates time-dependent calculatePeriode expression deterministically", () => {
      const result = evalFieldExpression(
        'Aanwezigheden.calculatePeriode(field("Uit"), field("In"));',
        {
          functions: [SCRIPT],
          now: FIXED_NOW,
          fields: { Uit: new Date(2026, 2, 10) },
        }
      );
      expect(result).toBe(3);
    });
  });
});
