import { describe, expect, test } from "bun:test";
import { evalFieldExpression, loadFunctions } from "../helpers/memento.js";

const SCRIPT = "forummortsel/aanwezigheden.js";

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
      return Object.prototype.hasOwnProperty.call(store, name) ? store[name] : null;
    },
    set(name, value) {
      store[name] = value;
    },
    _values() {
      return { ...store };
    },
  };
  if (id !== undefined) {
    entry.id = id;
  }
  return entry;
}

describe("functions/forummortsel/aanwezigheden.js", () => {
  const { Aanwezigheden } = loadFunctions(SCRIPT);

  describe("bijdrageForHoedanigheid", () => {
    test.each([
      ["Nieuw jaarlid", DEFAULT_TARIEVEN, { bedrag: 12, label: "Jaarlid" }],
      ["Nieuw jaarlid - familie", DEFAULT_TARIEVEN, { bedrag: 18, label: "Jaarlid familie" }],
      ["Eénmalig", DEFAULT_TARIEVEN, { bedrag: 2, label: "Clubavond" }],
      ["Eerste deelname", DEFAULT_TARIEVEN, { bedrag: 0, label: "" }],
      ["Jaarlid (0 fee)", DEFAULT_TARIEVEN, { bedrag: 0, label: "" }],
    ])("%s", (hoedanigheid, tarieven, expected) => {
      const input = hoedanigheid.startsWith("Jaarlid") ? "Jaarlid" : hoedanigheid;
      expect(Aanwezigheden.bijdrageForHoedanigheid(input, tarieven)).toEqual(expected);
    });

    test("applies non-zero jaarlid and nieuw rates with distinct labels", () => {
      const customTarieven = { ...DEFAULT_TARIEVEN, jaarlid: 2, nieuw: 1.5 };
      expect(Aanwezigheden.bijdrageForHoedanigheid("Jaarlid", customTarieven)).toEqual({
        bedrag: 2,
        label: "Clubavond jaarlid",
      });
      expect(Aanwezigheden.bijdrageForHoedanigheid("Eerste deelname", customTarieven)).toEqual({
        bedrag: 1.5,
        label: "Eerste clubavond",
      });
    });

    test("omits label when configured fee is 0", () => {
      const freeTarieven = { ...DEFAULT_TARIEVEN, individueel: 0 };
      expect(Aanwezigheden.bijdrageForHoedanigheid("Nieuw jaarlid", freeTarieven)).toEqual({
        bedrag: 0,
        label: "",
      });
    });

    test.each([
      ["unknown value", "Onbekend", DEFAULT_TARIEVEN],
      ["null hoedanigheid", null, DEFAULT_TARIEVEN],
      ["empty string", "", DEFAULT_TARIEVEN],
      ["null tarieven", "Nieuw jaarlid", null],
      ["negative fee in tarieven", "Eénmalig", { bezoeker: -5 }],
    ])("returns zero bijdrage for %s", (_name, hoedanigheid, tarieven) => {
      expect(Aanwezigheden.bijdrageForHoedanigheid(hoedanigheid, tarieven)).toEqual({
        bedrag: 0,
        label: "",
      });
    });
  });

  describe("isUitleningToegestaan", () => {
    test.each([
      ["Nieuw jaarlid", true],
      ["Nieuw jaarlid - familie", true],
      ["Jaarlid", true],
      ["Eénmalig", false],
      ["Eerste deelname", false],
      [null, true],
      ["", true],
    ])("returns %s -> %s", (hoedanigheid, expected) => {
      expect(Aanwezigheden.isUitleningToegestaan(hoedanigheid)).toBe(expected);
    });
  });

  describe("normalizeUitleningenBedrag", () => {
    test("keeps valid positive loan amounts for allowed hoedanigheid", () => {
      expect(Aanwezigheden.normalizeUitleningenBedrag("Jaarlid", 3)).toBe(3);
      expect(Aanwezigheden.normalizeUitleningenBedrag("Nieuw jaarlid", "2.5")).toBe(2.5);
      expect(Aanwezigheden.normalizeUitleningenBedrag("Jaarlid", 1.236)).toBe(1.24);
    });

    test("forces 0 for Eénmalig and Eerste deelname", () => {
      expect(Aanwezigheden.normalizeUitleningenBedrag("Eénmalig", 5)).toBe(0);
      expect(Aanwezigheden.normalizeUitleningenBedrag("Eerste deelname", 3)).toBe(0);
    });

    test.each([
      ["null", null],
      ["undefined", undefined],
      ["empty string", ""],
      ["whitespace", "   "],
      ["negative number", -4],
      ["NaN", Number.NaN],
      ["non-numeric string", "abc"],
      ["boolean", true],
      ["array", [3]],
      ["plain object", {}],
    ])("coerces %s to 0", (_name, rawValue) => {
      expect(Aanwezigheden.normalizeUitleningenBedrag("Jaarlid", rawValue)).toBe(0);
    });
  });

  describe("buildTransferMessage", () => {
    test.each([
      ["label only", "Jan", "Peeters", "Jaarlid", 0, "Forum Mortsel Jaarlid Jan Peeters"],
      ["family label + loans", "Jan", "Peeters", "Jaarlid familie", 2, "Forum Mortsel Jaarlid familie en Uitleningen Jan Peeters"],
      ["loans only", "Jan", "Peeters", "", 3, "Forum Mortsel Uitleningen Jan Peeters"],
      ["clubavond only", "Jan", "Peeters", "Clubavond", 0, "Forum Mortsel Clubavond Jan Peeters"],
      ["neither label nor loans", "Jan", "Peeters", "", 0, "Forum Mortsel Jan Peeters"],
      ["missing voornaam", null, "Peeters", "Clubavond", 0, "Forum Mortsel Clubavond Peeters"],
      ["missing both names", "", null, "Uitlening", 0, "Forum Mortsel Uitlening"],
      ["sanitizes newlines and whitespace", " Jan\n", " Peeters\r\n", "Clubavond", 0, "Forum Mortsel Clubavond Jan Peeters"],
    ])("%s", (_name, voornaam, naam, label, uitleningen, expected) => {
      expect(Aanwezigheden.buildTransferMessage(voornaam, naam, label, uitleningen)).toBe(expected);
    });
  });

  describe("createTransferQR", () => {
    test("creates valid 12-line EPC069-12 payload with normalized IBAN", () => {
      const qr = Aanwezigheden.createTransferQR(12, "Forum Mortsel Jaarlid Jan Peeters", DEFAULT_REKENING);
      expect(qr).toBe(
        [
          "BCD",
          "002",
          "1",
          "SCT",
          "",
          "Forum Mortsel vzw",
          "BE68539007547034",
          "EUR12",
          "",
          "",
          "Forum Mortsel Jaarlid Jan Peeters",
          "",
        ].join("\n")
      );
    });

    test("includes normalized BIC and formats fractional euro amounts to 2 decimals", () => {
      const rekeningWithBic = {
        houder: "Forum Mortsel",
        iban: "be68 5390 0754 7034",
        bic: " bbrube bb ",
      };
      const qr = Aanwezigheden.createTransferQR(0.1 + 0.2 + 2, "Test\nLine", rekeningWithBic);
      const lines = qr.split("\n");
      expect(lines[4]).toBe("BBRUBEBB");
      expect(lines[6]).toBe("BE68539007547034");
      expect(lines[7]).toBe("EUR2.30");
      expect(lines[10]).toBe("Test Line");
    });

    test.each([
      ["zero amount", 0, "Msg", DEFAULT_REKENING],
      ["negative amount", -10, "Msg", DEFAULT_REKENING],
      ["null amount", null, "Msg", DEFAULT_REKENING],
      ["missing rekening", 10, "Msg", null],
      ["missing houder", 10, "Msg", { iban: "BE68539007547034" }],
      ["missing iban", 10, "Msg", { houder: "Forum Mortsel" }],
    ])("returns empty string for %s", (_name, amount, message, rekening) => {
      expect(Aanwezigheden.createTransferQR(amount, message, rekening)).toBe("");
    });
  });

  describe("createBetalingQR", () => {
    test("combines bijdrage and uitleningen into QR payload", () => {
      const qr = Aanwezigheden.createBetalingQR(
        "Jan",
        "Peeters",
        "Nieuw jaarlid",
        3,
        DEFAULT_TARIEVEN,
        DEFAULT_REKENING
      );
      const lines = qr.split("\n");
      expect(lines[7]).toBe("EUR15");
      expect(lines[10]).toBe("Forum Mortsel Jaarlid en Uitleningen Jan Peeters");
    });

    test("ignores uitleningen when hoedanigheid is Eénmalig", () => {
      const qr = Aanwezigheden.createBetalingQR(
        "An",
        "De Vries",
        "Eénmalig",
        5,
        DEFAULT_TARIEVEN,
        DEFAULT_REKENING
      );
      const lines = qr.split("\n");
      expect(lines[7]).toBe("EUR2");
      expect(lines[10]).toBe("Forum Mortsel Clubavond An De Vries");
    });

    test("returns empty string when total is 0", () => {
      expect(
        Aanwezigheden.createBetalingQR("An", "De Vries", "Eerste deelname", 4, DEFAULT_TARIEVEN, DEFAULT_REKENING)
      ).toBe("");
      expect(
        Aanwezigheden.createBetalingQR("Jan", "Peeters", "Jaarlid", 0, DEFAULT_TARIEVEN, DEFAULT_REKENING)
      ).toBe("");
    });

    test("charges jaarlid evening fee when tarieven.jaarlid > 0", () => {
      const customTarieven = { ...DEFAULT_TARIEVEN, jaarlid: 2 };
      const qr = Aanwezigheden.createBetalingQR(
        "Jan",
        "Peeters",
        "Jaarlid",
        1,
        customTarieven,
        DEFAULT_REKENING
      );
      const lines = qr.split("\n");
      expect(lines[7]).toBe("EUR3");
      expect(lines[10]).toBe("Forum Mortsel Clubavond jaarlid en Uitleningen Jan Peeters");
    });
  });

  describe("isSameDay", () => {
    test.each([
      ["same day different times", new Date(2026, 3, 15, 9, 0), new Date(2026, 3, 15, 22, 30), true],
      ["Date and matching ISO date string", new Date(2026, 3, 15, 19, 0), "2026-04-15", true],
      ["different days", new Date(2026, 3, 15), new Date(2026, 3, 16), false],
      ["different months", new Date(2026, 3, 15), new Date(2026, 4, 15), false],
      ["different years", new Date(2025, 3, 15), new Date(2026, 3, 15), false],
      ["null second date (must not match)", new Date(2026, 3, 15), null, false],
      ["null first date", null, new Date(2026, 3, 15), false],
      ["invalid ISO calendar date", "2026-02-30", new Date(2026, 2, 2), false],
      ["empty string", "", new Date(2026, 3, 15), false],
    ])("%s", (_name, dateA, dateB, expected) => {
      expect(Aanwezigheden.isSameDay(dateA, dateB)).toBe(expected);
    });
  });

  describe("calculatePeriode", () => {
    const fixedNow = new Date(2026, 5, 15, 20, 0, 0);

    test.each([
      ["same month returns 0", new Date(2026, 3, 5), new Date(2026, 3, 25), null, 0],
      ["multi-month same year", new Date(2026, 0, 15), new Date(2026, 3, 10), null, 3],
      ["across year boundary", new Date(2025, 10, 20), new Date(2026, 1, 10), null, 3],
      ["dateIn before dateUit clamped to 0", new Date(2026, 5, 10), new Date(2026, 3, 10), null, 0],
      ["open loan uses explicit referenceDate", new Date(2026, 1, 14), null, new Date(2026, 3, 18), 2],
      ["accepts ISO date strings", "2025-12-12", "2026-03-14", null, 3],
      ["missing dateUit returns 0", null, new Date(2026, 3, 10), null, 0],
    ])("%s", (_name, dateUit, dateIn, refDate, expected) => {
      expect(Aanwezigheden.calculatePeriode(dateUit, dateIn, refDate)).toBe(expected);
    });

    test("falls back to current date when both dateIn and referenceDate are omitted", () => {
      const { Aanwezigheden: TimedAanwezigheden } = loadFunctions(SCRIPT, { now: fixedNow });
      expect(TimedAanwezigheden.calculatePeriode(new Date(2026, 2, 10), null)).toBe(3);
    });
  });

  describe("uitleningStatus", () => {
    test("formats returned loan status", () => {
      expect(Aanwezigheden.uitleningStatus(new Date(2026, 0, 15), new Date(2026, 2, 15))).toBe(
        ", teruggebracht na 2 maand(en)"
      );
    });

    test("formats open loan status using referenceDate", () => {
      expect(
        Aanwezigheden.uitleningStatus(new Date(2026, 0, 15), null, new Date(2026, 3, 10))
      ).toBe(", al uitgeleend voor 3 maand(en)");
    });

    test("formats open loan status falling back to fixed clock", () => {
      const { Aanwezigheden: TimedAanwezigheden } = loadFunctions(SCRIPT, {
        now: new Date(2026, 4, 10),
      });
      expect(TimedAanwezigheden.uitleningStatus(new Date(2026, 3, 10), null)).toBe(
        ", al uitgeleend voor 1 maand(en)"
      );
    });
  });

  describe("filterUitleningen", () => {
    const clubavond = new Date(2026, 3, 17, 20, 0);
    const jan = mockEntry({ Voornaam: "Jan", Naam: "Peeters" }, "lid-1");
    const janSameNameDifferentId = mockEntry({ Voornaam: "Jan", Naam: "Peeters" }, "lid-99");
    const an = mockEntry({ Voornaam: "An", Naam: "De Vries" }, "lid-2");

    const openLoan = mockEntry({
      Jaarlid: [jan],
      Spel: [mockEntry({ Title: "Catan" })],
      Uit: new Date(2026, 1, 14),
      In: null,
    });
    const returnedToday = mockEntry({
      Jaarlid: [jan],
      Spel: [mockEntry({ Title: "Wingspan" })],
      Uit: new Date(2026, 0, 10),
      In: new Date(2026, 3, 17, 19, 30),
    });
    const returnedEarlier = mockEntry({
      Jaarlid: [jan],
      Spel: [mockEntry({ Title: "Azul" })],
      Uit: new Date(2025, 11, 12),
      In: new Date(2026, 2, 13),
    });
    const otherMemberLoan = mockEntry({
      Jaarlid: [an],
      Spel: [mockEntry({ Title: "Carcassonne" })],
      Uit: new Date(2026, 2, 13),
      In: null,
    });
    const sameNameDifferentIdLoan = mockEntry({
      Jaarlid: [janSameNameDifferentId],
      Spel: [mockEntry({ Title: "Terraforming Mars" })],
      Uit: new Date(2026, 2, 13),
      In: null,
    });
    const brokenLoan = mockEntry({ Jaarlid: [], Spel: [], Uit: null, In: null });

    test("returns open loans and loans returned on currentDate for matching Lid id", () => {
      const result = Aanwezigheden.filterUitleningen(
        [openLoan, returnedToday, returnedEarlier, otherMemberLoan, sameNameDifferentIdLoan, brokenLoan],
        jan,
        clubavond
      );
      expect(result).toEqual([openLoan, returnedToday]);
    });

    test("falls back to Voornaam + Naam matching when entry ids are absent", () => {
      const lidNoId = mockEntry({ Voornaam: "Jan", Naam: "Peeters" });
      const loanNoId = mockEntry({
        Jaarlid: [mockEntry({ Voornaam: "Jan", Naam: "Peeters" })],
        Uit: new Date(2026, 2, 13),
        In: null,
      });
      expect(Aanwezigheden.filterUitleningen([loanNoId], lidNoId, clubavond)).toEqual([loanNoId]);
    });

    test("handles empty/null inputs and does not match two nameless entries", () => {
      const namelessA = mockEntry({ Voornaam: "", Naam: "" });
      const namelessLoan = mockEntry({ Jaarlid: [mockEntry({ Voornaam: "", Naam: "" })], In: null });
      expect(Aanwezigheden.filterUitleningen([namelessLoan], namelessA, clubavond)).toEqual([]);
      expect(Aanwezigheden.filterUitleningen(null, jan, clubavond)).toEqual([]);
      expect(Aanwezigheden.filterUitleningen([openLoan], null, clubavond)).toEqual([]);
    });
  });

  describe("calculateUitleningenBedrag", () => {
    const returned3Months = mockEntry({ Uit: new Date(2026, 0, 10), In: new Date(2026, 3, 17) });
    const returned1Month = mockEntry({ Uit: new Date(2026, 2, 13), In: new Date(2026, 3, 17) });
    const openLoan = mockEntry({ Uit: new Date(2025, 11, 12), In: null });

    test("sums returned loans multiplied by tariefPerMaand and ignores open loans", () => {
      expect(
        Aanwezigheden.calculateUitleningenBedrag([returned3Months, returned1Month, openLoan], 1)
      ).toBe(4);
      expect(
        Aanwezigheden.calculateUitleningenBedrag([returned3Months, returned1Month, openLoan], 1.5)
      ).toBe(6);
    });

    test("returns 0 for empty list, null, or zero/invalid rate", () => {
      expect(Aanwezigheden.calculateUitleningenBedrag([], 1)).toBe(0);
      expect(Aanwezigheden.calculateUitleningenBedrag(null, 1)).toBe(0);
      expect(Aanwezigheden.calculateUitleningenBedrag([returned3Months], 0)).toBe(0);
      expect(Aanwezigheden.calculateUitleningenBedrag([returned3Months], null)).toBe(0);
    });
  });

  describe("formatUitleningenOverview", () => {
    test("formats numbered list of returned and open loans using referenceDate", () => {
      const refDate = new Date(2026, 3, 17);
      const loans = [
        mockEntry({
          Spel: [mockEntry({ Title: "Wingspan" })],
          Uit: new Date(2026, 0, 10),
          In: new Date(2026, 3, 17),
        }),
        mockEntry({
          Spel: [mockEntry({ Title: "Catan" })],
          Uit: new Date(2026, 1, 14),
          In: null,
        }),
        mockEntry({
          Spel: [],
          Uit: new Date(2026, 2, 13),
          In: null,
        }),
      ];

      expect(Aanwezigheden.formatUitleningenOverview(loans, refDate)).toBe(
        [
          "1) Wingspan, teruggebracht na 3 maand(en)",
          "2) Catan, al uitgeleend voor 2 maand(en)",
          "3) Onbekend spel, al uitgeleend voor 1 maand(en)",
        ].join("\n")
      );
    });

    test("returns empty string for empty or null input", () => {
      expect(Aanwezigheden.formatUitleningenOverview([])).toBe("");
      expect(Aanwezigheden.formatUitleningenOverview(null)).toBe("");
    });
  });

  describe("formatUitgeleendeSpellen", () => {
    const refDate = new Date(2026, 3, 17);

    test("formats full summary with Belgian EUR formatting", () => {
      const loans = [
        mockEntry({
          Spel: [mockEntry({ Title: "Wingspan" })],
          Uit: new Date(2026, 0, 10),
          In: new Date(2026, 3, 17),
        }),
        mockEntry({
          Spel: [mockEntry({ Title: "Catan" })],
          Uit: new Date(2026, 1, 14),
          In: null,
        }),
      ];

      expect(Aanwezigheden.formatUitgeleendeSpellen(loans, 1.5, refDate)).toBe(
        [
          "Volgens Uitleningen te betalen: EUR 4,50",
          "Overzicht uitleningen:",
          "1) Wingspan, teruggebracht na 3 maand(en)",
          "2) Catan, al uitgeleend voor 2 maand(en)",
        ].join("\n")
      );
    });

    test("returns empty string when list is empty", () => {
      expect(Aanwezigheden.formatUitgeleendeSpellen([], 1, refDate)).toBe("");
    });
  });

  describe("calculateReadOnlyFields", () => {
    const jan = mockEntry({ Voornaam: "Jan", Naam: "Peeters" }, "lid-1");
    const historicalDatum = new Date(2026, 3, 17);
    const loans = [
      mockEntry({
        Jaarlid: [jan],
        Spel: [mockEntry({ Title: "Wingspan" })],
        Uit: new Date(2026, 0, 10),
        In: new Date(2026, 3, 17),
      }),
      mockEntry({
        Jaarlid: [jan],
        Spel: [mockEntry({ Title: "Catan" })],
        Uit: new Date(2026, 1, 14),
        In: null,
      }),
    ];

    test("computes all fields accurately using historical Datum instead of today", () => {
      const { Aanwezigheden: LaterAanwezigheden } = loadFunctions(SCRIPT, {
        now: new Date(2027, 0, 15),
      });
      const entry = mockEntry({
        Hoedanigheid: "Nieuw jaarlid",
        Uitleningen: 3,
        Lid: [jan],
        Datum: historicalDatum,
      });

      const result = LaterAanwezigheden.calculateReadOnlyFields(
        entry,
        loans,
        DEFAULT_TARIEVEN,
        DEFAULT_REKENING
      );

      expect(result.bijdrage).toBe(12);
      expect(result.uitleningen).toBe(3);
      expect(result.totaal).toBe(15);
      expect(result.betaling.split("\n")[7]).toBe("EUR15");
      expect(result.betaling.split("\n")[10]).toBe(
        "Forum Mortsel Jaarlid en Uitleningen Jan Peeters"
      );
      expect(result.uitgeleendeSpellen).toBe(
        [
          "Volgens Uitleningen te betalen: EUR 3,00",
          "Overzicht uitleningen:",
          "1) Wingspan, teruggebracht na 3 maand(en)",
          "2) Catan, al uitgeleend voor 2 maand(en)",
        ].join("\n")
      );
    });

    test("forces uitleningen to 0 for Eénmalig and Eerste deelname", () => {
      const eenmalig = mockEntry({
        Hoedanigheid: "Eénmalig",
        Uitleningen: 5,
        Lid: [jan],
        Datum: historicalDatum,
      });
      const resEenmalig = Aanwezigheden.calculateReadOnlyFields(
        eenmalig,
        [],
        DEFAULT_TARIEVEN,
        DEFAULT_REKENING
      );
      expect(resEenmalig.bijdrage).toBe(2);
      expect(resEenmalig.uitleningen).toBe(0);
      expect(resEenmalig.totaal).toBe(2);
      expect(resEenmalig.betaling.split("\n")[7]).toBe("EUR2");

      const eerste = mockEntry({
        Hoedanigheid: "Eerste deelname",
        Uitleningen: 5,
        Lid: [jan],
        Datum: historicalDatum,
      });
      const resEerste = Aanwezigheden.calculateReadOnlyFields(
        eerste,
        [],
        DEFAULT_TARIEVEN,
        DEFAULT_REKENING
      );
      expect(resEerste.bijdrage).toBe(0);
      expect(resEerste.uitleningen).toBe(0);
      expect(resEerste.totaal).toBe(0);
      expect(resEerste.betaling).toBe("");
    });

    test("handles missing Lid, unset Uitleningen, and unset Datum defensively", () => {
      const { Aanwezigheden: TimedAanwezigheden } = loadFunctions(SCRIPT, {
        now: new Date(2026, 5, 10),
      });
      const entry = mockEntry({
        Hoedanigheid: "Nieuw jaarlid - familie",
        Uitleningen: "",
        Lid: [],
        Datum: null,
      });

      const result = TimedAanwezigheden.calculateReadOnlyFields(
        entry,
        loans,
        DEFAULT_TARIEVEN,
        DEFAULT_REKENING
      );

      expect(result.bijdrage).toBe(18);
      expect(result.uitleningen).toBe(0);
      expect(result.totaal).toBe(18);
      expect(result.betaling.split("\n")[7]).toBe("EUR18");
      expect(result.betaling.split("\n")[10]).toBe("Forum Mortsel Jaarlid familie");
      expect(result.uitgeleendeSpellen).toBe("");
    });
  });

  describe("setReadOnlyFields", () => {
    const jan = mockEntry({ Voornaam: "Jan", Naam: "Peeters" }, "lid-1");
    const clubavond = new Date(2026, 3, 17);

    test("writes all 5 read-only fields onto the entry", () => {
      const entry = mockEntry({
        Hoedanigheid: "Eénmalig",
        Uitleningen: 4,
        Lid: [jan],
        Datum: clubavond,
      });

      const returned = Aanwezigheden.setReadOnlyFields(
        entry,
        [],
        DEFAULT_TARIEVEN,
        DEFAULT_REKENING
      );

      expect(returned.totaal).toBe(2);
      expect(entry.field("Bijdrage")).toBe(2);
      expect(entry.field("Uitleningen")).toBe(0);
      expect(entry.field("Totaal")).toBe(2);
      expect(entry.field("Betaling").split("\n")[7]).toBe("EUR2");
      expect(entry.field("Uitgeleende spellen")).toBe("");
    });

    test("clears stale Uitgeleende spellen on update when no loans match anymore", () => {
      const entry = mockEntry({
        Hoedanigheid: "Jaarlid",
        Uitleningen: 0,
        Lid: [jan],
        Datum: clubavond,
        "Uitgeleende spellen": "Oud overzicht",
      });

      Aanwezigheden.setReadOnlyFields(entry, [], DEFAULT_TARIEVEN, DEFAULT_REKENING);
      expect(entry.field("Uitgeleende spellen")).toBe("");
    });

    test("returns null safely when entryObj is missing or not writable", () => {
      expect(Aanwezigheden.setReadOnlyFields(null, [], DEFAULT_TARIEVEN, DEFAULT_REKENING)).toBeNull();
      expect(Aanwezigheden.setReadOnlyFields({}, [], DEFAULT_TARIEVEN, DEFAULT_REKENING)).toBeNull();
    });
  });

  describe("Memento JavaScript Field integration", () => {
    test("evaluates 1-line bijdrageForHoedanigheid field expression without moment.min.js", () => {
      const result = evalFieldExpression(
        'Aanwezigheden.bijdrageForHoedanigheid(field("Hoedanigheid"), { nieuw: 0, jaarlid: 0, bezoeker: 2, individueel: 12, familie: 18, uitlening: 1 }).bedrag;',
        {
          functions: [SCRIPT],
          fields: { Hoedanigheid: "Nieuw jaarlid" },
        }
      );
      expect(result).toBe(12);
    });

    test("evaluates 1-line createBetalingQR field expression", () => {
      const result = evalFieldExpression(
        'Aanwezigheden.createBetalingQR("Jan", "Peeters", field("Hoedanigheid"), field("Uitleningen"), { nieuw: 0, jaarlid: 0, bezoeker: 2, individueel: 12, familie: 18, uitlening: 1 }, { houder: "Forum Mortsel", iban: "BE68 5390 0754 7034", bic: "" });',
        {
          functions: [SCRIPT],
          fields: { Hoedanigheid: "Jaarlid", Uitleningen: 3 },
        }
      );
      expect(result.split("\n")[7]).toBe("EUR3");
      expect(result.split("\n")[10]).toBe("Forum Mortsel Uitleningen Jan Peeters");
    });
  });
});
