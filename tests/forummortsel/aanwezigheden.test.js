import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import {
  REPO_ROOT,
  createMementoContext,
  evalFieldExpression,
  javaBoolean,
  javaString,
  loadFunctions,
  mockEntry,
  toJavaArray,
} from "../helpers/sandbox.js";

const SCRIPTS = [
  "utils.js",
  "sepa-qr.js",
  "forummortsel/leden.js",
  "forummortsel/lidmaatschappen.js",
  "forummortsel/uitleningen.js",
  "forummortsel/aanwezigheden.js",
];
const LEGACY_TRIGGER_SCRIPTS = [
  "utils.js",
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

function makeAanwezigheid({ lid, datum, hoedanigheid = "Jaarlid", id = undefined, rhino = false }) {
  return mockEntry(
    {
      Lid: rhino ? toJavaArray(lid ? [lid] : []) : lid ? [lid] : [],
      Datum: datum,
      Hoedanigheid: hoedanigheid,
    },
    id
  );
}

function makeLoan({ lid, title, uit, returned = null, id = undefined, rhino = false }) {
  return mockEntry(
    {
      Jaarlid: rhino ? toJavaArray(lid ? [lid] : []) : lid ? [lid] : [],
      Spel: title !== undefined ? (rhino ? toJavaArray([mockEntry({ Title: title })]) : [mockEntry({ Title: title })]) : [],
      Uit: uit,
      In: returned,
    },
    id
  );
}

function expectedQr({ amount, message = "", houder = "Forum Mortsel vzw", iban = "BE68539007547034", bic = "" }) {
  const lines = ["BCD", "002", "1", "SCT", bic, houder, iban, amount];
  if (message) {
    lines.push("", "", message);
  }
  return lines.join("\n");
}

describe("functions/forummortsel/aanwezigheden.js", () => {
  const { Aanwezigheden } = loadFunctions(SCRIPTS, { withMoment: true, now: FIXED_NOW });

  describe("bijdrageForHoedanigheid", () => {
    test.each([
      ["Nieuw jaarlid", "Nieuw jaarlid", DEFAULT_TARIEVEN, { bedrag: 12, label: "Jaarlid" }],
      ["Rhino java.lang.String Nieuw jaarlid", javaString("Nieuw jaarlid"), DEFAULT_TARIEVEN, { bedrag: 12, label: "Jaarlid" }],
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
      ["Rhino java.lang.String Jaarlid", javaString("Jaarlid"), 3, 3],
      ["Nieuw jaarlid with dot-decimal string", "Nieuw jaarlid", " 2.5 ", 2.5],
      ["Nieuw jaarlid - familie with comma-decimal string", "Nieuw jaarlid - familie", "2,50", 2.5],
      ["Eénmalig (unconditional for returned loans)", "Eénmalig", 5, 5],
      ["Eerste deelname (unconditional for returned loans)", "Eerste deelname", 3, 3],
      ["null hoedanigheid (unconditional for returned loans)", null, 4, 4],
      ["empty hoedanigheid (unconditional for returned loans)", "", 4, 4],
      ["Jaarlid with amount rounded to 2 decimals", "Jaarlid", 1.236, 1.24],
    ])("normalizes amount unconditionally for %s", (_name, hoedanigheid, rawValue, expected) => {
      expect(Aanwezigheden.normalizeUitleningenBedrag(hoedanigheid, rawValue)).toBe(expected);
    });

    test.each([
      ["amount is empty", "Jaarlid", ""],
      ["amount is null", "Jaarlid", null],
      ["amount is negative", "Jaarlid", -2],
      ["amount is non-numeric", "Eénmalig", "abc"],
    ])("returns 0 when %s", (_name, hoedanigheid, rawValue) => {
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
        "Eénmalig without uitleningen",
        "An",
        "De Vries",
        "Eénmalig",
        0,
        DEFAULT_TARIEVEN,
        expectedQr({ amount: "EUR2", message: "Forum Mortsel Clubavond An De Vries" }),
      ],
      [
        "Eénmalig with uitleningen (expired member returning prior loans)",
        "An",
        "De Vries",
        "Eénmalig",
        5,
        DEFAULT_TARIEVEN,
        expectedQr({ amount: "EUR7", message: "Forum Mortsel Clubavond en Uitleningen An De Vries" }),
      ],
      [
        "Eerste deelname with uitleningen (unconditional for returned loans)",
        "An",
        "De Vries",
        "Eerste deelname",
        4,
        DEFAULT_TARIEVEN,
        expectedQr({ amount: "EUR4", message: "Forum Mortsel Uitleningen An De Vries" }),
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
      ["Eerste deelname has 0 total", "An", "De Vries", "Eerste deelname", 0, DEFAULT_REKENING],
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
        withMoment: true,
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

    test("bills uitleningen for Eénmalig (e.g. expired member returning prior loans)", () => {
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
        uitleningen: 5,
        totaal: 7,
        betaling: expectedQr({
          amount: "EUR7",
          message: "Forum Mortsel Clubavond en Uitleningen Jan Peeters",
        }),
        uitgeleendeSpellen: [
          "Volgens Uitleningen te betalen: EUR 0,00",
          "Overzicht uitleningen:",
          "1) Catan, al uitgeleend voor 2 maand(en)",
        ].join("\n"),
      });
    });

    test("returns empty QR for Eerste deelname with 0 fee and no uitleningen", () => {
      const entry = mockEntry({
        Hoedanigheid: "Eerste deelname",
        Uitleningen: 0,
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

    test("bills returned uitleningen unconditionally even for Eerste deelname", () => {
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
        uitleningen: 5,
        totaal: 5,
        betaling: expectedQr({
          amount: "EUR5",
          message: "Forum Mortsel Uitleningen Jan Peeters",
        }),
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

    test("existing calculateReadOnlyFields still works without lidmaatschappen.js loaded", () => {
      const { Aanwezigheden: TriggerAanwezigheden } = loadFunctions(LEGACY_TRIGGER_SCRIPTS, { now: FIXED_NOW });
      const entry = mockEntry({
        Hoedanigheid: "Eénmalig",
        Uitleningen: 0,
        Lid: [jan],
        Datum: CLUBAVOND,
      });
      expect(TriggerAanwezigheden.calculateReadOnlyFields(entry, [], DEFAULT_TARIEVEN, DEFAULT_REKENING)).toEqual({
        bijdrage: 2,
        uitleningen: 0,
        totaal: 2,
        betaling: expectedQr({
          amount: "EUR2",
          message: "Forum Mortsel Clubavond Jan Peeters",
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

  describe("findForLidOnDate and hasPriorAanwezigheid", () => {
    const jan = makeLid("Jan", "Peeters", "lid-1");
    const janOtherId = makeLid("Jan", "Peeters", "lid-99");
    const an = makeLid("An", "De Vries", "lid-2");

    const priorVisit = makeAanwezigheid({ lid: jan, datum: new Date(2026, 2, 13, 20, 0), id: "a-1" });
    const sameDayVisit = makeAanwezigheid({ lid: jan, datum: new Date(2026, 3, 17, 19, 30), id: "a-2" });
    const futureVisit = makeAanwezigheid({ lid: jan, datum: new Date(2026, 4, 15, 20, 0), id: "a-3" });
    const otherVisit = makeAanwezigheid({ lid: an, datum: new Date(2026, 3, 17, 20, 0), id: "a-4" });
    const sameNameOtherIdVisit = makeAanwezigheid({ lid: janOtherId, datum: new Date(2026, 2, 13, 20, 0), id: "a-5" });
    const nullDateVisit = makeAanwezigheid({ lid: jan, datum: null, id: "a-6" });
    const missingLidVisit = makeAanwezigheid({ lid: null, datum: new Date(2026, 2, 13, 20, 0), id: "a-7" });

    test("findForLidOnDate matches by calendar day and supports Rhino Entry[] wrappers", () => {
      const rhinoVisit = makeAanwezigheid({ lid: jan, datum: new Date(2026, 3, 17, 18, 0), id: "a-rhino", rhino: true });
      const rhinoEntries = toJavaArray([null, rhinoVisit, otherVisit]);

      expect(
        Aanwezigheden.findForLidOnDate(
          [null, missingLidVisit, nullDateVisit, priorVisit, sameDayVisit, futureVisit, otherVisit],
          jan,
          CLUBAVOND
        )
      ).toBe(sameDayVisit);
      expect(
        Aanwezigheden.findForLidOnDate([priorVisit, futureVisit, otherVisit, sameNameOtherIdVisit], jan, CLUBAVOND)
      ).toBeNull();
      expect(Aanwezigheden.findForLidOnDate(rhinoEntries, jan, CLUBAVOND)).toBe(rhinoVisit);
      expect(Aanwezigheden.findForLidOnDate(null, jan, CLUBAVOND)).toBeNull();
      expect(Aanwezigheden.findForLidOnDate([sameDayVisit], null, CLUBAVOND)).toBeNull();
      expect(Aanwezigheden.findForLidOnDate([sameDayVisit], jan, null)).toBeNull();
    });

    test("hasPriorAanwezigheid counts strictly earlier visits and ignores same-day, future, null-date, or other-id visits", () => {
      expect(Aanwezigheden.hasPriorAanwezigheid([null, missingLidVisit, nullDateVisit, priorVisit], jan, CLUBAVOND)).toBe(
        true
      );
      expect(
        Aanwezigheden.hasPriorAanwezigheid(
          [null, missingLidVisit, nullDateVisit, sameDayVisit, futureVisit, otherVisit, sameNameOtherIdVisit],
          jan,
          CLUBAVOND
        )
      ).toBe(false);
      expect(Aanwezigheden.hasPriorAanwezigheid([sameDayVisit], jan, null)).toBe(true);
      expect(
        Aanwezigheden.hasPriorAanwezigheid(
          toJavaArray([makeAanwezigheid({ lid: jan, datum: new Date(2026, 1, 14), rhino: true })]),
          jan,
          CLUBAVOND
        )
      ).toBe(true);
      expect(Aanwezigheden.hasPriorAanwezigheid(null, jan, CLUBAVOND)).toBe(false);
      expect(Aanwezigheden.hasPriorAanwezigheid([priorVisit], null, CLUBAVOND)).toBe(false);
    });
  });

  describe("resolveHoedanigheid", () => {
    test.each([
      ["Automatisch: active member -> Jaarlid", "Automatisch", true, false, "Jaarlid"],
      ["Automatisch: first visit without membership -> Eerste deelname", "Automatisch", false, false, "Eerste deelname"],
      ["Automatisch: returning visitor without membership -> Eénmalig", "Automatisch", false, true, "Eénmalig"],
      ["empty string behaves like Automatisch", "", false, false, "Eerste deelname"],
      ["null behaves like Automatisch", null, true, true, "Jaarlid"],
      ["undefined behaves like Automatisch", undefined, false, true, "Eénmalig"],
      ["non-string number behaves like Automatisch", 123, false, false, "Eerste deelname"],
      ["Object.prototype key behaves like Automatisch", "toString", false, true, "Eénmalig"],
      ["unrecognized value falls back to Automatisch", "Onbekend", false, true, "Eénmalig"],
      ["explicit override to Eerste deelname", "Eerste deelname", false, true, "Eerste deelname"],
      ["explicit override to Eénmalig", "Eénmalig", false, false, "Eénmalig"],
      ["explicit override to Jaarlid", "Jaarlid", false, true, "Jaarlid"],
      ["explicit Nieuw jaarlid", "Nieuw jaarlid", false, false, "Nieuw jaarlid"],
      ["Rhino java.lang.String Nieuw jaarlid", javaString("Nieuw jaarlid"), false, false, "Nieuw jaarlid"],
      ["Rhino java.lang.String Eénmalig", javaString(" Eénmalig "), false, false, "Eénmalig"],
      ["explicit Nieuw jaarlid - familie with surrounding whitespace", " Nieuw jaarlid - familie ", true, true, "Nieuw jaarlid - familie"],
    ])("%s", (_name, requested, hasActive, hasPrior, expected) => {
      expect(Aanwezigheden.resolveHoedanigheid(requested, hasActive, hasPrior)).toBe(expected);
    });
  });

  describe("planCheckIn", () => {
    const jan = makeLid("Jan", "Peeters", "lid-1");
    const an = makeLid("An", "Peeters", "lid-2");
    const sofie = makeLid("Sofie", "Janssens", "lid-3");

    test("plans a free first visit (Eerste deelname) when Lid has 0 prior Aanwezigheden and no active membership", () => {
      const plan = Aanwezigheden.planCheckIn(sofie, CLUBAVOND, {
        hoedanigheid: "Automatisch",
        beschrijving: "  Nieuwe\r\nbezoeker  ",
        aanwezighedenEntries: [],
        lidmaatschappenEntries: [],
        uitleningenEntries: [],
        tarieven: DEFAULT_TARIEVEN,
        rekening: DEFAULT_REKENING,
      });

      expect(plan).toEqual({
        ok: true,
        duplicate: false,
        existingEntry: null,
        error: "",
        datum: new Date(2026, 3, 17),
        lidNaam: "Sofie Janssens",
        hoedanigheid: "Eerste deelname",
        isOverride: false,
        hasActiveLidmaatschap: false,
        hasPriorVisit: false,
        lidmaatschap: null,
        uitleningenToReturn: [],
        returnedUitleningenCount: 0,
        openUitleningenCount: 0,
        aanwezigheid: {
          datum: new Date(2026, 3, 17),
          beschrijving: "Nieuwe bezoeker",
          hoedanigheid: "Eerste deelname",
          bijdrage: 0,
          uitleningen: 0,
          totaal: 0,
          betaling: "",
          uitgeleendeSpellen: "",
        },
        summaryTitle: "Check-in: Sofie Janssens",
        summaryText: [
          "Datum: 17/04/2026",
          "Hoedanigheid: Eerste deelname",
          "",
          "Avondbijdrage (Eerste deelname): EUR 0,00",
          "Totaal te betalen: EUR 0,00",
          "",
          "Geen betaling vereist.",
        ].join("\n"),
      });
    });

    test("allows overriding Eerste deelname to Eénmalig (including Rhino java.lang.String) and vice versa", () => {
      const overrideToPaid = Aanwezigheden.planCheckIn(sofie, CLUBAVOND, {
        hoedanigheid: javaString("Eénmalig"),
        aanwezighedenEntries: [],
        lidmaatschappenEntries: [],
        uitleningenEntries: [],
        tarieven: DEFAULT_TARIEVEN,
        rekening: DEFAULT_REKENING,
      });
      expect(overrideToPaid.ok).toBe(true);
      expect(overrideToPaid.hoedanigheid).toBe("Eénmalig");
      expect(overrideToPaid.isOverride).toBe(true);
      expect(overrideToPaid.aanwezigheid).toEqual({
        datum: new Date(2026, 3, 17),
        beschrijving: "",
        hoedanigheid: "Eénmalig",
        bijdrage: 2,
        uitleningen: 0,
        totaal: 2,
        betaling: expectedQr({ amount: "EUR2", message: "Forum Mortsel Clubavond Sofie Janssens" }),
        uitgeleendeSpellen: "",
      });

      const overrideToFirst = Aanwezigheden.planCheckIn(sofie, CLUBAVOND, {
        hoedanigheid: "Eerste deelname",
        aanwezighedenEntries: [makeAanwezigheid({ lid: sofie, datum: new Date(2026, 2, 13) })],
        lidmaatschappenEntries: [],
        uitleningenEntries: [],
        tarieven: DEFAULT_TARIEVEN,
        rekening: DEFAULT_REKENING,
      });
      expect(overrideToFirst.hoedanigheid).toBe("Eerste deelname");
      expect(overrideToFirst.isOverride).toBe(true);
      expect(overrideToFirst.aanwezigheid).toEqual({
        datum: new Date(2026, 3, 17),
        beschrijving: "",
        hoedanigheid: "Eerste deelname",
        bijdrage: 0,
        uitleningen: 0,
        totaal: 0,
        betaling: "",
        uitgeleendeSpellen: "",
      });
    });

    test("plans a returning visitor (Eénmalig) with EUR 2 SEPA QR and exact summaryText", () => {
      const plan = Aanwezigheden.planCheckIn(sofie, CLUBAVOND, {
        aanwezighedenEntries: [makeAanwezigheid({ lid: sofie, datum: new Date(2026, 2, 13) })],
        lidmaatschappenEntries: [],
        uitleningenEntries: [],
        tarieven: DEFAULT_TARIEVEN,
        rekening: DEFAULT_REKENING,
      });

      expect(plan.ok).toBe(true);
      expect(plan.hoedanigheid).toBe("Eénmalig");
      expect(plan.hasPriorVisit).toBe(true);
      expect(plan.aanwezigheid).toEqual({
        datum: new Date(2026, 3, 17),
        beschrijving: "",
        hoedanigheid: "Eénmalig",
        bijdrage: 2,
        uitleningen: 0,
        totaal: 2,
        betaling: expectedQr({ amount: "EUR2", message: "Forum Mortsel Clubavond Sofie Janssens" }),
        uitgeleendeSpellen: "",
      });
      expect(plan.summaryText).toBe(
        [
          "Datum: 17/04/2026",
          "Hoedanigheid: Eénmalig",
          "",
          "Avondbijdrage (Eénmalig): EUR 2,00",
          "Totaal te betalen: EUR 2,00",
          "",
          "SEPA QR staat klaar op de nieuwe Aanwezigheid (open in Aanwezigheden op iOS).",
        ].join("\n")
      );
    });

    test("evaluates active Jaarlid historically on past clubavond date even when clock is after expiration", () => {
      const { Aanwezigheden: FutureAanwezigheden } = loadFunctions(SCRIPTS, {
        withMoment: true,
        now: new Date(2028, 0, 15),
      });
      const membership = makeLidmaatschap({
        leden: [jan],
        start: new Date(2025, 11, 19), // active through Nov 27 2026
        lidgeld: 12,
      });

      const plan = FutureAanwezigheden.planCheckIn(jan, CLUBAVOND, {
        aanwezighedenEntries: [],
        lidmaatschappenEntries: [membership],
        uitleningenEntries: [],
        tarieven: DEFAULT_TARIEVEN,
        rekening: DEFAULT_REKENING,
      });

      expect(plan.ok).toBe(true);
      expect(plan.hoedanigheid).toBe("Jaarlid");
      expect(plan.hasActiveLidmaatschap).toBe(true);
      expect(plan.aanwezigheid).toEqual({
        datum: new Date(2026, 3, 17),
        beschrijving: "",
        hoedanigheid: "Jaarlid",
        bijdrage: 0,
        uitleningen: 0,
        totaal: 0,
        betaling: "",
        uitgeleendeSpellen: "",
      });
    });

    test("bills pre-returned games and shows open-loan tip when alleUitleningenTerug is false", () => {
      const membership = makeLidmaatschap({ leden: [jan], start: new Date(2025, 11, 19) });
      const returnedToday = makeLoan({
        lid: jan,
        title: "Wingspan",
        uit: new Date(2026, 0, 10),
        returned: new Date(2026, 3, 17),
        id: "u-1",
      });
      const stillOpen = makeLoan({
        lid: jan,
        title: "Catan",
        uit: new Date(2026, 1, 14),
        id: "u-2",
      });

      const plan = Aanwezigheden.planCheckIn(jan, CLUBAVOND, {
        alleUitleningenTerug: javaBoolean(false),
        aanwezighedenEntries: [],
        lidmaatschappenEntries: [membership],
        uitleningenEntries: [returnedToday, stillOpen],
        tarieven: DEFAULT_TARIEVEN,
        rekening: DEFAULT_REKENING,
      });

      expect(plan.ok).toBe(true);
      expect(plan.hoedanigheid).toBe("Jaarlid");
      expect(plan.uitleningenToReturn).toEqual([]);
      expect(plan.returnedUitleningenCount).toBe(1);
      expect(plan.openUitleningenCount).toBe(1);
      expect(plan.aanwezigheid).toEqual({
        datum: new Date(2026, 3, 17),
        beschrijving: "",
        hoedanigheid: "Jaarlid",
        bijdrage: 0,
        uitleningen: 3,
        totaal: 3,
        betaling: expectedQr({ amount: "EUR3", message: "Forum Mortsel Uitleningen Jan Peeters" }),
        uitgeleendeSpellen: [
          "Volgens Uitleningen te betalen: EUR 3,00",
          "Overzicht uitleningen:",
          "1) Wingspan, teruggebracht na 3 maand(en)",
          "2) Catan, al uitgeleend voor 2 maand(en)",
        ].join("\n"),
      });
      expect(plan.summaryText).toBe(
        [
          "Datum: 17/04/2026",
          "Hoedanigheid: Jaarlid",
          "",
          "Avondbijdrage (Jaarlid): EUR 0,00",
          "Uitleningen (1 teruggebracht): EUR 3,00",
          "Totaal te betalen: EUR 3,00",
          "",
          "Nog 1 openstaande uitlening(en) (zet losse terugbrengingen eerst op Teruggebracht in Uitleningen):",
          "1) Wingspan, teruggebracht na 3 maand(en)",
          "2) Catan, al uitgeleend voor 2 maand(en)",
          "",
          "SEPA QR staat klaar op de nieuwe Aanwezigheid (open in Aanwezigheden op iOS).",
        ].join("\n")
      );
    });

    test("omits Uitleningen fee line when only open or future-returned loans exist on historical clubavond", () => {
      const membership = makeLidmaatschap({ leden: [jan], start: new Date(2025, 11, 19) });
      const returnedLater = makeLoan({
        lid: jan,
        title: "Ticket to Ride",
        uit: new Date(2026, 1, 14),
        returned: new Date(2026, 4, 15),
        id: "u-later",
      });

      const plan = Aanwezigheden.planCheckIn(jan, CLUBAVOND, {
        alleUitleningenTerug: false,
        aanwezighedenEntries: [],
        lidmaatschappenEntries: [membership],
        uitleningenEntries: [returnedLater],
        tarieven: DEFAULT_TARIEVEN,
        rekening: DEFAULT_REKENING,
      });

      expect(plan.returnedUitleningenCount).toBe(0);
      expect(plan.openUitleningenCount).toBe(1);
      expect(plan.aanwezigheid.uitleningen).toBe(0);
      expect(plan.aanwezigheid.totaal).toBe(0);
      expect(plan.summaryText).toBe(
        [
          "Datum: 17/04/2026",
          "Hoedanigheid: Jaarlid",
          "",
          "Avondbijdrage (Jaarlid): EUR 0,00",
          "Totaal te betalen: EUR 0,00",
          "",
          "Nog 1 openstaande uitlening(en) (zet losse terugbrengingen eerst op Teruggebracht in Uitleningen):",
          "1) Ticket to Ride, al uitgeleend voor 2 maand(en)",
          "",
          "Geen betaling vereist.",
        ].join("\n")
      );
    });

    test("shows returned same-month loan line with EUR 0,00 when returnedCount > 0 and fee is 0", () => {
      const membership = makeLidmaatschap({ leden: [jan], start: new Date(2025, 11, 19) });
      const sameMonthLoan = makeLoan({
        lid: jan,
        title: "Azul",
        uit: new Date(2026, 3, 5),
        id: "u-same-month",
      });

      const plan = Aanwezigheden.planCheckIn(jan, CLUBAVOND, {
        alleUitleningenTerug: true,
        aanwezighedenEntries: [],
        lidmaatschappenEntries: [membership],
        uitleningenEntries: [sameMonthLoan],
        tarieven: DEFAULT_TARIEVEN,
        rekening: DEFAULT_REKENING,
      });

      expect(plan.returnedUitleningenCount).toBe(1);
      expect(plan.openUitleningenCount).toBe(0);
      expect(plan.aanwezigheid.uitleningen).toBe(0);
      expect(plan.summaryText).toBe(
        [
          "Datum: 17/04/2026",
          "Hoedanigheid: Jaarlid",
          "",
          "Avondbijdrage (Jaarlid): EUR 0,00",
          "Uitleningen (1 teruggebracht): EUR 0,00",
          "Totaal te betalen: EUR 0,00",
          "",
          "Overzicht spellen:",
          "1) Azul, teruggebracht na 0 maand(en)",
          "",
          "Geen betaling vereist.",
        ].join("\n")
      );
    });

    test("marks all open loans for return when alleUitleningenTerug is true (or Rhino java.lang.Boolean.TRUE) without mutating inputs", () => {
      const membership = makeLidmaatschap({ leden: [jan], start: new Date(2025, 11, 19) });
      const returnedToday = makeLoan({
        lid: jan,
        title: "Wingspan",
        uit: new Date(2026, 0, 10),
        returned: new Date(2026, 3, 17),
        id: "u-1",
      });
      const openLoan = makeLoan({
        lid: jan,
        title: "Catan",
        uit: new Date(2026, 1, 14),
        id: "u-2",
      });

      const plan = Aanwezigheden.planCheckIn(jan, CLUBAVOND, {
        alleUitleningenTerug: javaBoolean(true),
        aanwezighedenEntries: [],
        lidmaatschappenEntries: [membership],
        uitleningenEntries: [returnedToday, openLoan],
        tarieven: DEFAULT_TARIEVEN,
        rekening: DEFAULT_REKENING,
      });

      expect(plan.ok).toBe(true);
      expect(plan.uitleningenToReturn).toEqual([openLoan]);
      expect(openLoan.field("In")).toBeNull();
      expect(plan.returnedUitleningenCount).toBe(2);
      expect(plan.openUitleningenCount).toBe(0);
      expect(plan.aanwezigheid).toEqual({
        datum: new Date(2026, 3, 17),
        beschrijving: "",
        hoedanigheid: "Jaarlid",
        bijdrage: 0,
        uitleningen: 5,
        totaal: 5,
        betaling: expectedQr({ amount: "EUR5", message: "Forum Mortsel Uitleningen Jan Peeters" }),
        uitgeleendeSpellen: [
          "Volgens Uitleningen te betalen: EUR 5,00",
          "Overzicht uitleningen:",
          "1) Wingspan, teruggebracht na 3 maand(en)",
          "2) Catan, teruggebracht na 2 maand(en)",
        ].join("\n"),
      });
      expect(plan.summaryText).toBe(
        [
          "Datum: 17/04/2026",
          "Hoedanigheid: Jaarlid",
          "",
          "Avondbijdrage (Jaarlid): EUR 0,00",
          "Uitleningen (2 teruggebracht): EUR 5,00",
          "Totaal te betalen: EUR 5,00",
          "",
          "Overzicht spellen:",
          "1) Wingspan, teruggebracht na 3 maand(en)",
          "2) Catan, teruggebracht na 2 maand(en)",
          "",
          "SEPA QR staat klaar op de nieuwe Aanwezigheid (open in Aanwezigheden op iOS).",
        ].join("\n")
      );
    });

    test("plans brand-new Nieuw jaarlid (Individueel) without family reminder", () => {
      const plan = Aanwezigheden.planCheckIn(sofie, CLUBAVOND, {
        hoedanigheid: "Nieuw jaarlid",
        aanwezighedenEntries: [],
        lidmaatschappenEntries: [],
        uitleningenEntries: [],
        tarieven: DEFAULT_TARIEVEN,
        rekening: DEFAULT_REKENING,
      });

      expect(plan.ok).toBe(true);
      expect(plan.lidmaatschap).toEqual({
        type: "Individueel",
        start: new Date(2026, 3, 17),
        einde: new Date(2027, 2, 26, 23, 59, 59, 999),
        eindeFormatted: "Friday, 26 March 2027",
        lidgeld: 12,
        leden: [sofie],
        isExtension: false,
        needsAdditionalFamilyMembers: false,
      });
      expect(plan.aanwezigheid).toEqual({
        datum: new Date(2026, 3, 17),
        beschrijving: "",
        hoedanigheid: "Nieuw jaarlid",
        bijdrage: 12,
        uitleningen: 0,
        totaal: 12,
        betaling: expectedQr({ amount: "EUR12", message: "Forum Mortsel Jaarlid Sofie Janssens" }),
        uitgeleendeSpellen: "",
      });
      expect(plan.summaryText).toBe(
        [
          "Datum: 17/04/2026",
          "Hoedanigheid: Nieuw jaarlid",
          "",
          "Lidmaatschap (Individueel): EUR 12,00",
          "Geldig: 17/04/2026 t.e.m. 26/03/2027",
          "Totaal te betalen: EUR 12,00",
          "",
          "SEPA QR staat klaar op de nieuwe Aanwezigheid (open in Aanwezigheden op iOS).",
        ].join("\n")
      );
    });

    test("plans brand-new Nieuw jaarlid - familie with family-member reminder", () => {
      const plan = Aanwezigheden.planCheckIn(jan, CLUBAVOND, {
        hoedanigheid: "Nieuw jaarlid - familie",
        aanwezighedenEntries: [],
        lidmaatschappenEntries: [],
        uitleningenEntries: [],
        tarieven: DEFAULT_TARIEVEN,
        rekening: DEFAULT_REKENING,
      });

      expect(plan.ok).toBe(true);
      expect(plan.lidmaatschap).toEqual({
        type: "Familie",
        start: new Date(2026, 3, 17),
        einde: new Date(2027, 2, 26, 23, 59, 59, 999),
        eindeFormatted: "Friday, 26 March 2027",
        lidgeld: 18,
        leden: [jan],
        isExtension: false,
        needsAdditionalFamilyMembers: true,
      });
      expect(plan.aanwezigheid).toEqual({
        datum: new Date(2026, 3, 17),
        beschrijving: "",
        hoedanigheid: "Nieuw jaarlid - familie",
        bijdrage: 18,
        uitleningen: 0,
        totaal: 18,
        betaling: expectedQr({ amount: "EUR18", message: "Forum Mortsel Jaarlid familie Jan Peeters" }),
        uitgeleendeSpellen: "",
      });
      expect(plan.summaryText).toBe(
        [
          "Datum: 17/04/2026",
          "Hoedanigheid: Nieuw jaarlid - familie",
          "",
          "Lidmaatschap (Familie): EUR 18,00",
          "Geldig: 17/04/2026 t.e.m. 26/03/2027",
          "Totaal te betalen: EUR 18,00",
          "",
          "Let op: voeg overige gezinsleden nog toe aan dit lidmaatschap in Lidmaatschappen.",
          "",
          "SEPA QR staat klaar op de nieuwe Aanwezigheid (open in Aanwezigheden op iOS).",
        ].join("\n")
      );
    });

    test("extends active Familie membership seamlessly (+1 year) and preserves family members", () => {
      const activeFamily = makeLidmaatschap({
        leden: [jan, an],
        start: new Date(2025, 11, 19), // ends Nov 27 2026
        lidgeld: 18,
      });
      const plan = Aanwezigheden.planCheckIn(jan, new Date(2026, 9, 23), {
        hoedanigheid: "Nieuw jaarlid - familie",
        aanwezighedenEntries: [],
        lidmaatschappenEntries: [activeFamily],
        uitleningenEntries: [],
        tarieven: DEFAULT_TARIEVEN,
        rekening: DEFAULT_REKENING,
      });

      expect(plan.ok).toBe(true);
      expect(plan.lidmaatschap).toEqual({
        type: "Familie",
        start: new Date(2026, 11, 1),
        einde: new Date(2027, 10, 26, 23, 59, 59, 999),
        eindeFormatted: "Friday, 26 November 2027",
        lidgeld: 18,
        leden: [jan, an],
        isExtension: true,
        needsAdditionalFamilyMembers: false,
      });
      expect(plan.summaryText).toBe(
        [
          "Datum: 23/10/2026",
          "Hoedanigheid: Nieuw jaarlid - familie",
          "",
          "Verlenging lidmaatschap (Familie): EUR 18,00",
          "Geldig: 01/12/2026 t.e.m. 26/11/2027",
          "Totaal te betalen: EUR 18,00",
          "",
          "SEPA QR staat klaar op de nieuwe Aanwezigheid (open in Aanwezigheden op iOS).",
        ].join("\n")
      );
    });

    test("bills returned loan for expired member checking in as Eénmalig consistently across summary, QR, and Uitgeleende spellen", () => {
      const openLoan = makeLoan({ lid: jan, title: "Catan", uit: new Date(2026, 1, 14), id: "u-exp" });
      const plan = Aanwezigheden.planCheckIn(jan, CLUBAVOND, {
        alleUitleningenTerug: true,
        aanwezighedenEntries: [makeAanwezigheid({ lid: jan, datum: new Date(2026, 1, 14) })],
        lidmaatschappenEntries: [],
        uitleningenEntries: [openLoan],
        tarieven: DEFAULT_TARIEVEN,
        rekening: DEFAULT_REKENING,
      });

      expect(plan.ok).toBe(true);
      expect(plan.hoedanigheid).toBe("Eénmalig");
      expect(plan.uitleningenToReturn).toEqual([openLoan]);
      expect(plan.aanwezigheid).toEqual({
        datum: new Date(2026, 3, 17),
        beschrijving: "",
        hoedanigheid: "Eénmalig",
        bijdrage: 2,
        uitleningen: 2,
        totaal: 4,
        betaling: expectedQr({ amount: "EUR4", message: "Forum Mortsel Clubavond en Uitleningen Jan Peeters" }),
        uitgeleendeSpellen: [
          "Volgens Uitleningen te betalen: EUR 2,00",
          "Overzicht uitleningen:",
          "1) Catan, teruggebracht na 2 maand(en)",
        ].join("\n"),
      });
      expect(plan.summaryText).toBe(
        [
          "Datum: 17/04/2026",
          "Hoedanigheid: Eénmalig",
          "",
          "Avondbijdrage (Eénmalig): EUR 2,00",
          "Uitleningen (1 teruggebracht): EUR 2,00",
          "Totaal te betalen: EUR 4,00",
          "",
          "Overzicht spellen:",
          "1) Catan, teruggebracht na 2 maand(en)",
          "",
          "SEPA QR staat klaar op de nieuwe Aanwezigheid (open in Aanwezigheden op iOS).",
        ].join("\n")
      );
    });

    test("prevents duplicate check-in on the same clubavond date (including nameless Lid fallback)", () => {
      const existing = makeAanwezigheid({ lid: jan, datum: new Date(2026, 3, 17, 19, 45), id: "a-existing" });
      expect(
        Aanwezigheden.planCheckIn(jan, CLUBAVOND, {
          aanwezighedenEntries: [existing],
          lidmaatschappenEntries: [],
          uitleningenEntries: [],
          tarieven: DEFAULT_TARIEVEN,
          rekening: DEFAULT_REKENING,
        })
      ).toEqual({
        ok: false,
        duplicate: true,
        existingEntry: existing,
        error: "Jan Peeters is al ingecheckt op 17/04/2026.",
      });

      const nameless = makeLid("", "", "lid-nameless");
      const namelessExisting = makeAanwezigheid({ lid: nameless, datum: CLUBAVOND, id: "a-nameless" });
      expect(
        Aanwezigheden.planCheckIn(nameless, CLUBAVOND, {
          aanwezighedenEntries: [namelessExisting],
        })
      ).toEqual({
        ok: false,
        duplicate: true,
        existingEntry: namelessExisting,
        error: "Dit lid is al ingecheckt op 17/04/2026.",
      });

      const namelessPlan = Aanwezigheden.planCheckIn(nameless, CLUBAVOND);
      expect(namelessPlan.ok).toBe(true);
      expect(namelessPlan.summaryTitle).toBe("Check-in voltooid");
    });

    test("supports Rhino Java array-like Entry[] wrappers across all input lists and links", () => {
      const rhinoMembership = makeLidmaatschap({
        leden: [jan, an],
        start: new Date(2025, 11, 19),
        rhino: true,
      });
      const rhinoLoan = makeLoan({
        lid: jan,
        title: "Wingspan",
        uit: new Date(2026, 0, 10),
        rhino: true,
      });
      const rhinoPrior = makeAanwezigheid({
        lid: jan,
        datum: new Date(2026, 2, 13),
        rhino: true,
      });

      const plan = Aanwezigheden.planCheckIn(jan, CLUBAVOND, {
        alleUitleningenTerug: true,
        aanwezighedenEntries: toJavaArray([rhinoPrior]),
        lidmaatschappenEntries: toJavaArray([rhinoMembership]),
        uitleningenEntries: toJavaArray([rhinoLoan]),
        tarieven: DEFAULT_TARIEVEN,
        rekening: DEFAULT_REKENING,
      });

      expect(plan.ok).toBe(true);
      expect(plan.hoedanigheid).toBe("Jaarlid");
      expect(plan.uitleningenToReturn).toEqual([rhinoLoan]);
      expect(plan.aanwezigheid.uitleningen).toBe(3);
      expect(plan.aanwezigheid.totaal).toBe(3);
    });

    test("matches Aanwezigheden.calculateReadOnlyFields identically after applying returned loans", () => {
      const activeMembership = makeLidmaatschap({
        leden: [jan],
        start: new Date(2025, 11, 19),
      });
      const openLoan = makeLoan({
        lid: jan,
        title: "Wingspan",
        uit: new Date(2026, 1, 14),
        id: "u-parity",
      });

      const plan = Aanwezigheden.planCheckIn(jan, CLUBAVOND, {
        hoedanigheid: "Nieuw jaarlid",
        alleUitleningenTerug: true,
        aanwezighedenEntries: [],
        lidmaatschappenEntries: [activeMembership],
        uitleningenEntries: [openLoan],
        tarieven: DEFAULT_TARIEVEN,
        rekening: DEFAULT_REKENING,
      });

      expect(plan.ok).toBe(true);
      expect(plan.aanwezigheid.bijdrage).toBe(12);
      expect(plan.aanwezigheid.uitleningen).toBe(2);
      expect(plan.aanwezigheid.totaal).toBe(14);
      expect(plan.lidmaatschap.isExtension).toBe(true);

      const updatedLoan = makeLoan({
        lid: jan,
        title: "Wingspan",
        uit: new Date(2026, 1, 14),
        returned: plan.datum,
        id: "u-parity",
      });
      const createdAanwezigheid = mockEntry({
        Datum: plan.aanwezigheid.datum,
        Lid: [jan],
        Hoedanigheid: plan.aanwezigheid.hoedanigheid,
        Uitleningen: plan.aanwezigheid.uitleningen,
      });

      const recalculated = Aanwezigheden.calculateReadOnlyFields(
        createdAanwezigheid,
        [updatedLoan],
        DEFAULT_TARIEVEN,
        DEFAULT_REKENING
      );

      expect(recalculated).toEqual({
        bijdrage: plan.aanwezigheid.bijdrage,
        uitleningen: plan.aanwezigheid.uitleningen,
        totaal: plan.aanwezigheid.totaal,
        betaling: plan.aanwezigheid.betaling,
        uitgeleendeSpellen: plan.aanwezigheid.uitgeleendeSpellen,
      });
    });

    test("handles invalid lid, referenceDate fallback, fixed clock fallback, and missing rekening", () => {
      const invalidLidError = {
        ok: false,
        duplicate: false,
        existingEntry: null,
        error: "Geen lid geselecteerd.",
      };
      expect(Aanwezigheden.planCheckIn(null, CLUBAVOND)).toEqual(invalidLidError);
      expect(Aanwezigheden.planCheckIn({}, CLUBAVOND)).toEqual(invalidLidError);

      const withReferenceDate = Aanwezigheden.planCheckIn(sofie, "not-a-date", {
        referenceDate: new Date(2026, 8, 18, 21, 0),
        tarieven: DEFAULT_TARIEVEN,
      });
      expect(withReferenceDate.ok).toBe(true);
      expect(withReferenceDate.datum).toEqual(new Date(2026, 8, 18));

      const plan = Aanwezigheden.planCheckIn(sofie, null, {
        hoedanigheid: "Eénmalig",
        tarieven: DEFAULT_TARIEVEN,
        rekening: null,
      });
      expect(plan.ok).toBe(true);
      expect(plan.datum).toEqual(new Date(2026, 5, 10));
      expect(plan.aanwezigheid.betaling).toBe("");
      expect(plan.summaryText).toBe(
        [
          "Datum: 10/06/2026",
          "Hoedanigheid: Eénmalig",
          "",
          "Avondbijdrage (Eénmalig): EUR 2,00",
          "Totaal te betalen: EUR 2,00",
          "",
          "Geen SEPA QR gegenereerd (controleer rekeninggegevens).",
        ].join("\n")
      );
    });

    test("documented Action script in docs/forummortsel/aanwezigheid-wizard.md runs cleanly in an iOS-strict sandbox", () => {
      const docPath = resolve(REPO_ROOT, "docs/forummortsel/aanwezigheid-wizard.md");
      const doc = readFileSync(docPath, "utf8");
      const match = doc.match(/```js\n([\s\S]*?)\n```/);
      expect(match, "expected fenced js Action script block in aanwezigheid-wizard.md").not.toBeNull();
      const actionScript = match[1]
        .replace("<Naam rekeninghouder>", DEFAULT_REKENING.houder)
        .replace("<BE IBAN>", DEFAULT_REKENING.iban);

      function makeMutableEntry(initialFields = {}, id = undefined) {
        const store = { ...initialFields };
        const links = {};
        const setOrder = [];
        let shown = 0;
        const entryObj = {
          id,
          field(name) {
            return Object.prototype.hasOwnProperty.call(store, name) ? store[name] : null;
          },
          set(name, value) {
            setOrder.push(name);
            store[name] = value;
          },
          link(name, target) {
            if (!links[name]) {
              links[name] = [];
            }
            links[name].push(target);
            store[name] = links[name];
          },
          show() {
            shown += 1;
          },
          _meta: { store, links, setOrder, getShown: () => shown },
        };
        return entryObj;
      }

      function runAction({ lidEntry, args, aanwezigheden = [], lidmaatschappen = [], uitleningen = [] }) {
        const createdAanwezigheden = [];
        const createdLidmaatschappen = [];
        const dialogs = [];

        const ctx = createMementoContext({ functions: SCRIPTS, withMoment: true, now: FIXED_NOW });
        ctx.entry = () => lidEntry;
        ctx.arg = (name) => (Object.prototype.hasOwnProperty.call(args, name) ? args[name] : null);
        ctx.libByName = (libName) => {
          if (libName === "Aanwezigheden") {
            return {
              entries: () => toJavaArray(aanwezigheden),
              create: (fields) => {
                const created = makeMutableEntry(fields, `a-new-${createdAanwezigheden.length}`);
                createdAanwezigheden.push(created);
                aanwezigheden.push(created);
                return created;
              },
            };
          }
          if (libName === "Lidmaatschappen") {
            return {
              entries: () => toJavaArray(lidmaatschappen),
              create: (fields) => {
                const created = makeMutableEntry(fields, `m-new-${createdLidmaatschappen.length}`);
                createdLidmaatschappen.push(created);
                lidmaatschappen.push(created);
                return created;
              },
            };
          }
          if (libName === "Uitleningen") {
            return { entries: () => toJavaArray(uitleningen) };
          }
          throw new Error(`Unexpected libByName('${libName}')`);
        };
        // iOS-strict dialog() exposing only title, text, positiveButton, show (no negativeButton/view/ui)
        ctx.dialog = () => {
          const state = { title: "", text: "", buttonLabel: "", callback: null, shown: false };
          const api = {
            title(t) {
              state.title = t;
              return api;
            },
            text(t) {
              state.text = t;
              return api;
            },
            positiveButton(label, cb) {
              state.buttonLabel = label;
              state.callback = cb;
              return api;
            },
            show() {
              state.shown = true;
              dialogs.push(state);
              if (typeof state.callback === "function") {
                state.callback();
              }
            },
          };
          return api;
        };

        vm.runInContext(actionScript, ctx, { filename: "<wizard-action>" });
        return { createdAanwezigheden, createdLidmaatschappen, dialogs };
      }

      const activeFamily = makeMutableEntry(
        { "Lid/Leden": toJavaArray([jan, an]), Start: new Date(2025, 11, 19), Lidgeld: 18 },
        "m-active"
      );
      const openLoan = makeMutableEntry(
        {
          Jaarlid: toJavaArray([jan]),
          Spel: toJavaArray([mockEntry({ Title: "Catan" })]),
          Uit: new Date(2026, 1, 14),
          In: null,
          Teruggebracht: "Nee",
        },
        "u-open"
      );
      const existingAanwezigheden = [];

      const firstRun = runAction({
        lidEntry: jan,
        args: {
          Datum: CLUBAVOND,
          Hoedanigheid: javaString("Nieuw jaarlid - familie"),
          "Alle uitleningen terug": javaBoolean(true),
        },
        aanwezigheden: existingAanwezigheden,
        lidmaatschappen: [activeFamily],
        uitleningen: [openLoan],
      });

      // Loan returned with In set BEFORE Teruggebracht = "Ja"
      expect(openLoan._meta.setOrder).toEqual(["In", "Teruggebracht"]);
      expect(openLoan.field("In")).toEqual(new Date(2026, 3, 17));
      expect(openLoan.field("Teruggebracht")).toBe("Ja");

      // Consecutive Familie membership created and linked to both family members
      expect(firstRun.createdLidmaatschappen).toHaveLength(1);
      expect(firstRun.createdLidmaatschappen[0].field("Start")).toEqual(new Date(2026, 11, 1));
      expect(firstRun.createdLidmaatschappen[0].field("Lidgeld")).toBe(18);
      expect(firstRun.createdLidmaatschappen[0]._meta.links["Lid/Leden"]).toEqual([jan, an]);

      // Aanwezigheid created, linked to Lid, and shown via positiveButton
      expect(firstRun.createdAanwezigheden).toHaveLength(1);
      expect(firstRun.createdAanwezigheden[0].field("Totaal")).toBe(20);
      expect(firstRun.createdAanwezigheden[0]._meta.links.Lid).toEqual([jan]);
      expect(firstRun.createdAanwezigheden[0]._meta.getShown()).toBe(1);
      expect(firstRun.dialogs).toHaveLength(1);
      expect(firstRun.dialogs[0].title).toBe("Check-in: Jan Peeters");
      expect(firstRun.dialogs[0].shown).toBe(true);

      // Re-running on same date skips duplicate and opens existing Aanwezigheid
      const duplicateRun = runAction({
        lidEntry: jan,
        args: {
          Datum: CLUBAVOND,
          Hoedanigheid: javaString("Automatisch"),
          "Alle uitleningen terug": javaBoolean(false),
        },
        aanwezigheden: existingAanwezigheden,
        lidmaatschappen: [activeFamily],
        uitleningen: [openLoan],
      });

      expect(duplicateRun.createdAanwezigheden).toHaveLength(0);
      expect(duplicateRun.createdLidmaatschappen).toHaveLength(0);
      expect(duplicateRun.dialogs[0].title).toBe("Check-in overgeslagen");
      expect(duplicateRun.dialogs[0].text).toBe("Jan Peeters is al ingecheckt op 17/04/2026.");
      expect(firstRun.createdAanwezigheden[0]._meta.getShown()).toBe(2);
    });
  });
});
