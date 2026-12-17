/**
 * Memento Database functions for Forum Mortsel — Aanwezigheden.
 *
 * Requires: memento-utils.js, sepa-qr.js, forummortsel/uitleningen.js
 * Docs: docs/forummortsel/aanwezigheden.md
 */
var Aanwezigheden = (function () {
  var BIJDRAGE_CONFIG = {
    "Nieuw jaarlid": ["individueel", "Jaarlid"],
    "Nieuw jaarlid - familie": ["familie", "Jaarlid familie"],
    "Eénmalig": ["bezoeker", "Clubavond"],
    "Eerste deelname": ["nieuw", "Eerste clubavond"],
    "Jaarlid": ["jaarlid", "Clubavond jaarlid"]
  };

  var UITLENING_TOEGESTAAN = ["Jaarlid", "Nieuw jaarlid", "Nieuw jaarlid - familie"];

  function buildTransferMessage(voornaam, naam, label, uitleningen) {
    var words = ["Forum Mortsel"];
    var cleanLabel = MementoUtils.cleanLine(label);
    var loanAmount = MementoUtils.roundCurrency(MementoUtils.toAmount(uitleningen));

    if (loanAmount > 0) {
      if (cleanLabel) {
        words.push(cleanLabel, "en");
      }
      words.push("Uitleningen");
    } else if (cleanLabel) {
      words.push(cleanLabel);
    }

    var first = MementoUtils.cleanLine(voornaam);
    var last = MementoUtils.cleanLine(naam);
    if (first) {
      words.push(first);
    }
    if (last) {
      words.push(last);
    }
    return words.join(" ");
  }

  /**
   * Returns fee amount and SEPA label for a Hoedanigheid.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.bijdrageForHoedanigheid(field("Hoedanigheid"), tarieven).bedrag;
   * @param {string|null} hoedanigheid
   * @param {object|null} tarieven
   * @returns {{ bedrag: number, label: string }}
   */
  function bijdrageForHoedanigheid(hoedanigheid, tarieven) {
    var config = Object.prototype.hasOwnProperty.call(BIJDRAGE_CONFIG, hoedanigheid)
      ? BIJDRAGE_CONFIG[hoedanigheid]
      : null;
    if (!config || !tarieven || typeof tarieven !== "object") {
      return { bedrag: 0, label: "" };
    }
    var bedrag = MementoUtils.roundCurrency(MementoUtils.toAmount(tarieven[config[0]]));
    return { bedrag: bedrag, label: bedrag > 0 ? config[1] : "" };
  }

  /**
   * Normalizes Uitleningen amount (forces 0 unless Hoedanigheid is a member type).
   *
   * Execute script in real time: No
   * @example Aanwezigheden.normalizeUitleningenBedrag(field("Hoedanigheid"), field("Uitleningen"));
   * @param {string|null} hoedanigheid
   * @param {number|string|null} uitleningen
   * @returns {number}
   */
  function normalizeUitleningenBedrag(hoedanigheid, uitleningen) {
    if (UITLENING_TOEGESTAAN.indexOf(hoedanigheid) === -1) {
      return 0;
    }
    return MementoUtils.roundCurrency(MementoUtils.toAmount(uitleningen));
  }

  /**
   * Builds the EPC069-12 SEPA QR payload for an Aanwezigheid entry.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.createBetalingQR(voornaam, naam, field("Hoedanigheid"), field("Uitleningen"), tarieven, rekening);
   * @param {string|null} voornaam
   * @param {string|null} naam
   * @param {string|null} hoedanigheid
   * @param {number|string|null} uitleningen
   * @param {object|null} tarieven
   * @param {object|null} rekening
   * @returns {string}
   */
  function createBetalingQR(voornaam, naam, hoedanigheid, uitleningen, tarieven, rekening) {
    var bijdrage = bijdrageForHoedanigheid(hoedanigheid, tarieven);
    var loanAmount = normalizeUitleningenBedrag(hoedanigheid, uitleningen);
    var total = MementoUtils.roundCurrency(bijdrage.bedrag + loanAmount);
    return SepaQr.createTransferQR(
      total,
      buildTransferMessage(voornaam, naam, bijdrage.label, loanAmount),
      rekening
    );
  }

  /**
   * Computes all derived read-only fields for an Aanwezigheid entry.
   * Falls back to current date when both entry Datum and referenceDate are unset.
   *
   * Execute script in real time: Yes
   * @example Aanwezigheden.calculateReadOnlyFields(entry(), libByName("Uitleningen").entries(), tarieven, rekening);
   * @param {object|null} entryObj
   * @param {Array<object>|null} uitleningenEntries
   * @param {object|null} tarieven
   * @param {object|null} rekening
   * @param {Date|string|number|null} [referenceDate]
   * @returns {{ bijdrage: number, uitleningen: number, totaal: number, betaling: string, uitgeleendeSpellen: string }}
   */
  function calculateReadOnlyFields(entryObj, uitleningenEntries, tarieven, rekening, referenceDate) {
    var hoedanigheid = MementoUtils.safeField(entryObj, "Hoedanigheid");
    var bijdrage = bijdrageForHoedanigheid(hoedanigheid, tarieven);
    var uitleningen = normalizeUitleningenBedrag(hoedanigheid, MementoUtils.safeField(entryObj, "Uitleningen"));
    var totaal = MementoUtils.roundCurrency(bijdrage.bedrag + uitleningen);

    var lid = MementoUtils.firstLink(entryObj, "Lid");
    var message = buildTransferMessage(
      MementoUtils.safeField(lid, "Voornaam"),
      MementoUtils.safeField(lid, "Naam"),
      bijdrage.label,
      uitleningen
    );
    var betaling = SepaQr.createTransferQR(totaal, message, rekening);

    var datum = MementoUtils.toDate(MementoUtils.safeField(entryObj, "Datum")) || MementoUtils.toDate(referenceDate) || new Date();
    var lijst = Uitleningen.filterForLid(uitleningenEntries, lid, datum);
    var uitleningTarief = tarieven && typeof tarieven === "object" ? tarieven.uitlening : 0;

    return {
      bijdrage: bijdrage.bedrag,
      uitleningen: uitleningen,
      totaal: totaal,
      betaling: betaling,
      uitgeleendeSpellen: Uitleningen.formatUitgeleendeSpellen(lijst, uitleningTarief, datum)
    };
  }

  return {
    bijdrageForHoedanigheid: bijdrageForHoedanigheid,
    normalizeUitleningenBedrag: normalizeUitleningenBedrag,
    createBetalingQR: createBetalingQR,
    calculateReadOnlyFields: calculateReadOnlyFields
  };
})();
