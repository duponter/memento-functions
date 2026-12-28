import { describe, expect, test } from "bun:test";
import { evalFieldExpression, loadFunctions, mockEntry } from "../helpers/sandbox.js";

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

function toJavaArray(items) {
  const arrLike = { length: items.length };
  for (let i = 0; i < items.length; i++) {
    arrLike[i] = items[i];
  }
  return arrLike;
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

    test("existing calculateReadOnlyFields still works without lidmaatschappen.js loaded", () => {
      const { Aanwezigheden: TriggerAanwezigheden } = loadFunctions(LEGACY_TRIGGER_SCRIPTS, { now: FIXED_NOW });
      const jan = makeLid("Jan", "Peeters", "lid-1");
      const entry = mockEntry({
        Hoedanigheid: "Eénmalig",
        Uitleningen: 0,
        Lid: [jan],
        Datum: CLUBAVOND,
      });
      const res = TriggerAanwezigheden.calculateReadOnlyFields(entry, [], DEFAULT_TARIEVEN, DEFAULT_REKENING);
      expect(res.bijdrage).toBe(2);
      expect(res.totaal).toBe(2);
    });
  });

  describe("findForLidOnDate and hasPriorAanwezigheid", () => {
    const jan = makeLid("Jan", "Peeters", "lid-1");
    const an = makeLid("An", "De Vries", "lid-2");

    const priorVisit = makeAanwezigheid({ lid: jan, datum: new Date(2026, 2, 13, 20, 0), id: "a-1" });
    const sameDayVisit = makeAanwezigheid({ lid: jan, datum: new Date(2026, 3, 17, 19, 30), id: "a-2" });
    const futureVisit = makeAanwezigheid({ lid: jan, datum: new Date(2026, 4, 15, 20, 0), id: "a-3" });
    const otherVisit = makeAanwezigheid({ lid: an, datum: new Date(2026, 3, 17, 20, 0), id: "a-4" });

    test("findForLidOnDate matches by calendar day and supports Rhino Entry[] wrappers", () => {
      const rhinoEntries = toJavaArray([
        makeAanwezigheid({ lid: jan, datum: new Date(2026, 3, 17, 18, 0), id: "a-rhino", rhino: true }),
        otherVisit,
      ]);

      expect(Aanwezigheden.findForLidOnDate([priorVisit, sameDayVisit, futureVisit, otherVisit], jan, CLUBAVOND)).toBe(
        sameDayVisit
      );
      expect(Aanwezigheden.findForLidOnDate([priorVisit, futureVisit, otherVisit], jan, CLUBAVOND)).toBeNull();
      expect(Aanwezigheden.findForLidOnDate(rhinoEntries, jan, CLUBAVOND).id).toBe("a-rhino");
      expect(Aanwezigheden.findForLidOnDate(null, jan, CLUBAVOND)).toBeNull();
      expect(Aanwezigheden.findForLidOnDate([sameDayVisit], null, CLUBAVOND)).toBeNull();
      expect(Aanwezigheden.findForLidOnDate([sameDayVisit], jan, null)).toBeNull();
    });

    test("hasPriorAanwezigheid counts strictly earlier visits and ignores same-day or future visits", () => {
      expect(Aanwezigheden.hasPriorAanwezigheid([priorVisit], jan, CLUBAVOND)).toBe(true);
      expect(Aanwezigheden.hasPriorAanwezigheid([sameDayVisit, futureVisit, otherVisit], jan, CLUBAVOND)).toBe(false);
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
      ["unrecognized value falls back to Automatisch", "Onbekend", false, true, "Eénmalig"],
      ["explicit override to Eerste deelname", "Eerste deelname", false, true, "Eerste deelname"],
      ["explicit override to Eénmalig", "Eénmalig", false, false, "Eénmalig"],
      ["explicit override to Jaarlid", "Jaarlid", false, true, "Jaarlid"],
      ["explicit Nieuw jaarlid", "Nieuw jaarlid", false, false, "Nieuw jaarlid"],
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
        aanwezighedenEntries: [],
        lidmaatschappenEntries: [],
        uitleningenEntries: [],
        tarieven: DEFAULT_TARIEVEN,
        rekening: DEFAULT_REKENING,
      });

      expect(plan.ok).toBe(true);
      expect(plan.hoedanigheid).toBe("Eerste deelname");
      expect(plan.isOverride).toBe(false);
      expect(plan.hasPriorVisit).toBe(false);
      expect(plan.hasActiveLidmaatschap).toBe(false);
      expect(plan.lidmaatschap).toBeNull();
      expect(plan.uitleningenToReturn).toEqual([]);
      expect(plan.aanwezigheid).toEqual({
        datum: new Date(2026, 3, 17),
        beschrijving: "",
        hoedanigheid: "Eerste deelname",
        bijdrage: 0,
        uitleningen: 0,
        totaal: 0,
        betaling: "",
        uitgeleendeSpellen: "",
      });
      expect(plan.summaryTitle).toBe("Check-in: Sofie Janssens");
      expect(plan.summaryText).toContain("Hoedanigheid: Eerste deelname");
      expect(plan.summaryText).toContain("Avondbijdrage (Eerste deelname): EUR 0,00");
      expect(plan.summaryText).toContain("Totaal te betalen: EUR 0,00");
      expect(plan.summaryText).toContain("Geen betaling vereist.");
    });

    test("allows overriding Eerste deelname to Eénmalig (and vice versa)", () => {
      const overrideToPaid = Aanwezigheden.planCheckIn(sofie, CLUBAVOND, {
        hoedanigheid: "Eénmalig",
        aanwezighedenEntries: [],
        lidmaatschappenEntries: [],
        uitleningenEntries: [],
        tarieven: DEFAULT_TARIEVEN,
        rekening: DEFAULT_REKENING,
      });
      expect(overrideToPaid.ok).toBe(true);
      expect(overrideToPaid.hoedanigheid).toBe("Eénmalig");
      expect(overrideToPaid.isOverride).toBe(true);
      expect(overrideToPaid.aanwezigheid.totaal).toBe(2);
      expect(overrideToPaid.aanwezigheid.betaling).toBe(
        expectedQr({ amount: "EUR2", message: "Forum Mortsel Clubavond Sofie Janssens" })
      );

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
      expect(overrideToFirst.aanwezigheid.totaal).toBe(0);
    });

    test("plans a returning visitor (Eénmalig) with EUR 2 SEPA QR", () => {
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
      expect(plan.aanwezigheid.bijdrage).toBe(2);
      expect(plan.aanwezigheid.totaal).toBe(2);
      expect(plan.summaryText).toContain("SEPA QR staat klaar op de nieuwe Aanwezigheid");
    });

    test("evaluates active Jaarlid historically on past clubavond date even when clock is after expiration", () => {
      const { Aanwezigheden: FutureAanwezigheden } = loadFunctions(SCRIPTS, {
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
      expect(plan.aanwezigheid.totaal).toBe(0);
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
        alleUitleningenTerug: false,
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
      expect(plan.aanwezigheid.uitleningen).toBe(3);
      expect(plan.aanwezigheid.totaal).toBe(3);
      expect(plan.aanwezigheid.betaling).toBe(
        expectedQr({ amount: "EUR3", message: "Forum Mortsel Uitleningen Jan Peeters" })
      );
      expect(plan.summaryText).toContain("Uitleningen (1 teruggebracht): EUR 3,00");
      expect(plan.summaryText).toContain("Nog 1 openstaande uitlening(en)");
      expect(plan.summaryText).toContain("1) Wingspan, teruggebracht na 3 maand(en)");
      expect(plan.summaryText).toContain("2) Catan, al uitgeleend voor 2 maand(en)");
    });

    test("marks all open loans for return when alleUitleningenTerug is true without mutating input entries", () => {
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
        alleUitleningenTerug: true,
        aanwezighedenEntries: [],
        lidmaatschappenEntries: [membership],
        uitleningenEntries: [returnedToday, openLoan],
        tarieven: DEFAULT_TARIEVEN,
        rekening: DEFAULT_REKENING,
      });

      expect(plan.ok).toBe(true);
      expect(plan.uitleningenToReturn).toEqual([openLoan]);
      expect(openLoan.field("In")).toBeNull(); // pure: input entry not mutated
      expect(plan.returnedUitleningenCount).toBe(2);
      expect(plan.openUitleningenCount).toBe(0);
      expect(plan.aanwezigheid.uitleningen).toBe(5);
      expect(plan.aanwezigheid.totaal).toBe(5);
      expect(plan.aanwezigheid.betaling).toBe(
        expectedQr({ amount: "EUR5", message: "Forum Mortsel Uitleningen Jan Peeters" })
      );
      expect(plan.summaryText).toContain("Uitleningen (2 teruggebracht): EUR 5,00");
      expect(plan.summaryText).toContain("Overzicht spellen:");
      expect(plan.summaryText).toContain("2) Catan, teruggebracht na 2 maand(en)");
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
      expect(plan.lidmaatschap).not.toBeNull();
      expect(plan.lidmaatschap.type).toBe("Familie");
      expect(plan.lidmaatschap.isExtension).toBe(false);
      expect(plan.lidmaatschap.needsAdditionalFamilyMembers).toBe(true);
      expect(plan.lidmaatschap.leden).toEqual([jan]);
      expect(plan.lidmaatschap.lidgeld).toBe(18);
      expect(plan.aanwezigheid.bijdrage).toBe(18);
      expect(plan.aanwezigheid.totaal).toBe(18);
      expect(plan.aanwezigheid.betaling).toBe(
        expectedQr({ amount: "EUR18", message: "Forum Mortsel Jaarlid familie Jan Peeters" })
      );
      expect(plan.summaryText).toContain("Lidmaatschap (Familie): EUR 18,00");
      expect(plan.summaryText).toContain("Geldig: 17/04/2026 t.e.m. 26/03/2027");
      expect(plan.summaryText).toContain("voeg overige gezinsleden nog toe");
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
      expect(plan.lidmaatschap.isExtension).toBe(true);
      expect(plan.lidmaatschap.start).toEqual(new Date(2026, 11, 1));
      expect(plan.lidmaatschap.einde).toEqual(new Date(2027, 10, 26, 23, 59, 59, 999));
      expect(plan.lidmaatschap.leden).toEqual([jan, an]);
      expect(plan.lidmaatschap.needsAdditionalFamilyMembers).toBe(false);
      expect(plan.summaryText).toContain("Verlenging lidmaatschap (Familie): EUR 18,00");
      expect(plan.summaryText).toContain("Geldig: 01/12/2026 t.e.m. 26/11/2027");
      expect(plan.summaryText).not.toContain("voeg overige gezinsleden nog toe");
    });

    test("marks returned loan for expired member checking in as Eénmalig while normalizing loan fee to 0", () => {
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
      expect(plan.aanwezigheid.uitleningen).toBe(0);
      expect(plan.aanwezigheid.totaal).toBe(2);
    });

    test("prevents duplicate check-in on the same clubavond date", () => {
      const existing = makeAanwezigheid({ lid: jan, datum: new Date(2026, 3, 17, 19, 45), id: "a-existing" });
      const plan = Aanwezigheden.planCheckIn(jan, CLUBAVOND, {
        aanwezighedenEntries: [existing],
        lidmaatschappenEntries: [],
        uitleningenEntries: [],
        tarieven: DEFAULT_TARIEVEN,
        rekening: DEFAULT_REKENING,
      });

      expect(plan).toEqual({
        ok: false,
        duplicate: true,
        existingEntry: existing,
        error: "Jan Peeters is al ingecheckt op 17/04/2026.",
      });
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

      // Simulate DB state after Action script applies plan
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

    test("handles missing lid, missing clubavondDatum (falls back to fixed clock), and missing rekening", () => {
      expect(Aanwezigheden.planCheckIn(null, CLUBAVOND)).toEqual({
        ok: false,
        duplicate: false,
        existingEntry: null,
        error: "Geen lid geselecteerd.",
      });

      const plan = Aanwezigheden.planCheckIn(sofie, null, {
        hoedanigheid: "Eénmalig",
        tarieven: DEFAULT_TARIEVEN,
        rekening: null,
      });
      expect(plan.ok).toBe(true);
      expect(plan.datum).toEqual(new Date(2026, 5, 10));
      expect(plan.aanwezigheid.betaling).toBe("");
      expect(plan.summaryText).toContain("Geen SEPA QR gegenereerd");
    });
  });
});
