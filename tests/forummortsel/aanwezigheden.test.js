import { describe, expect, test } from "bun:test";
import { evalFieldExpression, loadFunctions, mockEntry } from "../helpers/sandbox.js";

const SCRIPTS = [
  "memento-utils.js",
  "sepa-qr.js",
  "forummortsel/leden.js",
  "forummortsel/uitleningen.js",
  "forummortsel/aanwezigheden.js",
];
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
  const { Aanwezigheden } = loadFunctions(SCRIPTS, { now: FIXED_NOW });

  describe("bijdrageForHoedanigheid", () => {
    test.each([
      ["Nieuw jaarlid", "Nieuw jaarlid", DEFAULT_TARIEVEN, { bedrag: 12, label: "Jaarlid" }],
      ["Nieuw jaarlid - familie", "Nieuw jaarlid - familie", DEFAULT_TARIEVEN, { bedrag: 18, label: "Jaarlid familie" }],
      ["Eénmalig", "Eénmalig", DEFAULT_TARIEVEN, { bedrag: 2, label: "Clubavond" }],
      ["Jaarlid with non-zero fee", "Jaarlid", { ...DEFAULT_TARIEVEN, jaarlid: 2 }, { bedrag: 2, label: "Clubavond jaarlid" }],
      ["Eerste deelname with non-zero fee", "Eerste deelname", { ...DEFAULT_TARIEVEN, nieuw: 1.5 }, { bedrag: 1.5, label: "Eerste clubavond" }],
      ["Eénmalig with comma-decimal rate", "Eénmalig", { ...DEFAULT_TARIEVEN, bezoeker: "2,50" }, { bedrag: 2.5, label: "Clubavond" }],
    ])("calculates fee and label for %s", (_name, hoedanigheid, tarieven, expected) => {
      expect(Aanwezigheden.bijdrageForHoedanigheid(hoedanigheid, tarieven)).toEqual(expected);
    });

    test.each([
      ["Eerste deelname has 0 fee", "Eerste deelname", DEFAULT_TARIEVEN],
      ["Jaarlid has 0 fee", "Jaarlid", DEFAULT_TARIEVEN],
      ["configured membership fee is 0", "Nieuw jaarlid", { ...DEFAULT_TARIEVEN, individueel: 0 }],
      ["hoedanigheid is unknown", "Onbekend", DEFAULT_TARIEVEN],
      ["hoedanigheid is null", null, DEFAULT_TARIEVEN],
      ["hoedanigheid is empty", "", DEFAULT_TARIEVEN],
      ["tarieven is null", "Nieuw jaarlid", null],
      ["configured fee is negative", "Eénmalig", { bezoeker: -5 }],
    ])("returns zero bijdrage with empty label when %s", (_name, hoedanigheid, tarieven) => {
      expect(Aanwezigheden.bijdrageForHoedanigheid(hoedanigheid, tarieven)).toEqual({ bedrag: 0, label: "" });
    });
  });

  describe("normalizeUitleningenBedrag", () => {
    test.each([
      ["Jaarlid with integer amount", "Jaarlid", 3, 3],
      ["Nieuw jaarlid with dot-decimal string", "Nieuw jaarlid", " 2.5 ", 2.5],
      ["Nieuw jaarlid - familie with comma-decimal string", "Nieuw jaarlid - familie", "2,50", 2.5],
      ["Jaarlid with amount rounded to 2 decimals", "Jaarlid", 1.236, 1.24],
    ])("keeps normalized amount for %s", (_name, hoedanigheid, rawValue, expected) => {
      expect(Aanwezigheden.normalizeUitleningenBedrag(hoedanigheid, rawValue)).toBe(expected);
    });

    test.each([
      ["hoedanigheid is Eénmalig", "Eénmalig", 5],
      ["hoedanigheid is Eerste deelname", "Eerste deelname", 3],
      ["hoedanigheid is null", null, 4],
      ["hoedanigheid is empty", "", 4],
      ["hoedanigheid is misspelled", "Eenmalig", 4],
      ["amount is empty", "Jaarlid", ""],
    ])("forces 0 when %s", (_name, hoedanigheid, rawValue) => {
      expect(Aanwezigheden.normalizeUitleningenBedrag(hoedanigheid, rawValue)).toBe(0);
    });
  });

  describe("createBetalingQR", () => {
    test.each([
      [
        "Nieuw jaarlid with uitleningen",
        "Jan",
        "Peeters",
        "Nieuw jaarlid",
        3,
        DEFAULT_TARIEVEN,
        expectedQr({ amount: "EUR15", message: "Forum Mortsel Jaarlid en Uitleningen Jan Peeters" }),
      ],
      [
        "Nieuw jaarlid - familie without uitleningen",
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
        "Jaarlid with non-zero evening fee and loans",
        "Jan",
        "Peeters",
        "Jaarlid",
        1,
        { ...DEFAULT_TARIEVEN, jaarlid: 2 },
        expectedQr({ amount: "EUR3", message: "Forum Mortsel Clubavond jaarlid en Uitleningen Jan Peeters" }),
      ],
      [
        "Eénmalig ignoring uitleningen",
        "An",
        "De Vries",
        "Eénmalig",
        5,
        DEFAULT_TARIEVEN,
        expectedQr({ amount: "EUR2", message: "Forum Mortsel Clubavond An De Vries" }),
      ],
      [
        "sub-cent uitleningen excluded from transfer message",
        "Jan",
        "Peeters",
        "Nieuw jaarlid",
        0.001,
        DEFAULT_TARIEVEN,
        expectedQr({ amount: "EUR12", message: "Forum Mortsel Jaarlid Jan Peeters" }),
      ],
      [
        "missing voornaam without extra spacing",
        null,
        "Peeters",
        "Eénmalig",
        0,
        DEFAULT_TARIEVEN,
        expectedQr({ amount: "EUR2", message: "Forum Mortsel Clubavond Peeters" }),
      ],
    ])("generates QR for %s", (_name, voornaam, naam, hoedanigheid, uitleningen, tarieven, expected) => {
      expect(
        Aanwezigheden.createBetalingQR(voornaam, naam, hoedanigheid, uitleningen, tarieven, DEFAULT_REKENING)
      ).toBe(expected);
    });

    test.each([
      ["Eerste deelname has 0 fee (even with uitleningen input)", "An", "De Vries", "Eerste deelname", 4, DEFAULT_REKENING],
      ["Jaarlid owes 0 total", "Jan", "Peeters", "Jaarlid", 0, DEFAULT_REKENING],
      ["rekening is null", "Jan", "Peeters", "Nieuw jaarlid", 0, null],
    ])("omits QR when %s", (_name, voornaam, naam, hoedanigheid, uitleningen, rekening) => {
      expect(
        Aanwezigheden.createBetalingQR(voornaam, naam, hoedanigheid, uitleningen, DEFAULT_TARIEVEN, rekening)
      ).toBe("");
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
      const { Aanwezigheden: LaterAanwezigheden } = loadFunctions(SCRIPTS, {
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
    test("evaluates 1-line bijdrageForHoedanigheid expression", () => {
      const result = evalFieldExpression(
        `Aanwezigheden.bijdrageForHoedanigheid(field("Hoedanigheid"), ${JSON.stringify(DEFAULT_TARIEVEN)}).bedrag;`,
        {
          functions: SCRIPTS,
          fields: { Hoedanigheid: "Nieuw jaarlid" },
        }
      );
      expect(result).toBe(12);
    });

    test("evaluates 1-line createBetalingQR expression", () => {
      const result = evalFieldExpression(
        `Aanwezigheden.createBetalingQR("Jan", "Peeters", field("Hoedanigheid"), field("Uitleningen"), ${JSON.stringify(DEFAULT_TARIEVEN)}, ${JSON.stringify(DEFAULT_REKENING)});`,
        {
          functions: SCRIPTS,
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
          functions: SCRIPTS,
          fields: {},
        }
      );
      expect(result).toBe(0);
    });
  });
});
