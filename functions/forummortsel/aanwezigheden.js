/**
 * Memento Database functions for Forum Mortsel — Aanwezigheden.
 *
 * Requires: none
 *
 * Parameter objects:
 * - tarieven: { nieuw, jaarlid, bezoeker, individueel, familie, uitlening }
 * - rekening: { houder, iban, bic }
 *
 * Memento Trigger usage (OnCreate / OnUpdate on Aanwezigheden):
 *   var tarieven = { nieuw: 0, jaarlid: 0, bezoeker: 2, individueel: 12, familie: 18, uitlening: 1 };
 *   var rekening = { houder: "<Naam rekeninghouder>", iban: "<BE IBAN>", bic: "" };
 *   var fields = Aanwezigheden.calculateReadOnlyFields(
 *     entry(), libByName("Uitleningen").entries(), tarieven, rekening
 *   );
 *   entry().set("Bijdrage", fields.bijdrage);
 *   entry().set("Uitleningen", fields.uitleningen);
 *   entry().set("Totaal", fields.totaal);
 *   entry().set("Betaling", fields.betaling);
 *   entry().set("Uitgeleende spellen", fields.uitgeleendeSpellen);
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
  var EPC_MAX_AMOUNT = 999999999.99;

  function safeField(entryObj, name) {
    if (!entryObj || typeof entryObj.field !== "function") {
      return null;
    }
    var value = entryObj.field(name);
    return value === undefined ? null : value;
  }

  function firstLink(entryObj, name) {
    var linked = safeField(entryObj, name);
    return Array.isArray(linked) && linked.length > 0 && linked[0] && typeof linked[0] === "object"
      ? linked[0]
      : null;
  }

  function cleanLine(value) {
    return typeof value === "string" ? value.replace(/[\r\n]+/g, " ").trim() : "";
  }

  function roundCurrency(value) {
    return Math.round(value * 100) / 100;
  }

  function toAmount(value) {
    if (value == null || value === "" || typeof value === "boolean") {
      return 0;
    }
    var num;
    if (typeof value === "number") {
      num = value;
    } else if (typeof value === "string") {
      var trimmed = value.trim();
      if (!trimmed) {
        return 0;
      }
      num = Number(/^\d+,\d+$/.test(trimmed) ? trimmed.replace(",", ".") : trimmed);
    } else {
      return 0;
    }
    return isFinite(num) && num >= 0 ? num : 0;
  }

  function isUnset(value) {
    return value == null || (typeof value === "string" && value.trim() === "");
  }

  function toDate(value) {
    if (value == null) {
      return null;
    }
    if (Object.prototype.toString.call(value) === "[object Date]") {
      return isNaN(value.getTime()) ? null : value;
    }
    if (typeof value === "number") {
      var fromNum = new Date(value);
      return isNaN(fromNum.getTime()) ? null : fromNum;
    }
    if (typeof value === "string") {
      var trimmed = value.trim();
      if (!trimmed) {
        return null;
      }
      var iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
      if (iso) {
        var y = parseInt(iso[1], 10);
        var m = parseInt(iso[2], 10) - 1;
        var d = parseInt(iso[3], 10);
        var local = new Date(y, m, d);
        return local.getFullYear() === y && local.getMonth() === m && local.getDate() === d ? local : null;
      }
      var parsed = new Date(trimmed);
      return isNaN(parsed.getTime()) ? null : parsed;
    }
    return null;
  }

  function dayKey(date) {
    return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
  }

  function effectiveDateIn(rawDateIn, refDate) {
    var parsedIn = toDate(rawDateIn);
    if (!parsedIn) {
      return null;
    }
    return refDate && dayKey(parsedIn) > dayKey(refDate) ? null : parsedIn;
  }

  function isSameLid(lidA, lidB) {
    if (!lidA || !lidB) {
      return false;
    }
    var hasIdA = lidA.id !== null && lidA.id !== undefined && String(lidA.id) !== "";
    var hasIdB = lidB.id !== null && lidB.id !== undefined && String(lidB.id) !== "";
    if (hasIdA && hasIdB) {
      return String(lidA.id) === String(lidB.id);
    }
    var firstA = cleanLine(safeField(lidA, "Voornaam"));
    var lastA = cleanLine(safeField(lidA, "Naam"));
    if (!firstA && !lastA) {
      return false;
    }
    return firstA === cleanLine(safeField(lidB, "Voornaam")) && lastA === cleanLine(safeField(lidB, "Naam"));
  }

  function buildTransferMessage(voornaam, naam, label, uitleningen) {
    var words = ["Forum Mortsel"];
    var cleanLabel = cleanLine(label);
    var loanAmount = roundCurrency(toAmount(uitleningen));

    if (loanAmount > 0) {
      if (cleanLabel) {
        words.push(cleanLabel, "en");
      }
      words.push("Uitleningen");
    } else if (cleanLabel) {
      words.push(cleanLabel);
    }

    var first = cleanLine(voornaam);
    var last = cleanLine(naam);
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
    var bedrag = roundCurrency(toAmount(tarieven[config[0]]));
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
    return roundCurrency(toAmount(uitleningen));
  }

  /**
   * Builds an EPC069-12 SEPA Credit Transfer QR payload, or "" when invalid or amount <= 0.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.createTransferQR(field("Totaal"), "Forum Mortsel Clubavond", rekening);
   * @param {number|string|null} amount
   * @param {string|null} message
   * @param {object|null} rekening
   * @returns {string}
   */
  function createTransferQR(amount, message, rekening) {
    var rounded = roundCurrency(toAmount(amount));
    if (rounded <= 0 || rounded > EPC_MAX_AMOUNT || !rekening || typeof rekening !== "object") {
      return "";
    }
    var houder = cleanLine(rekening.houder).slice(0, 70);
    var iban = typeof rekening.iban === "string" ? rekening.iban.replace(/\s+/g, "").toUpperCase() : "";
    var bic = typeof rekening.bic === "string" ? rekening.bic.replace(/\s+/g, "").toUpperCase() : "";
    if (!houder || !iban) {
      return "";
    }
    var eur = "EUR" + (rounded % 1 === 0 ? String(rounded) : rounded.toFixed(2));
    var lines = ["BCD", "002", "1", "SCT", bic, houder, iban, eur, "", "", cleanLine(message).slice(0, 140)];
    while (lines.length > 8 && lines[lines.length - 1] === "") {
      lines.pop();
    }
    return lines.join("\n");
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
    var total = roundCurrency(bijdrage.bedrag + loanAmount);
    return createTransferQR(total, buildTransferMessage(voornaam, naam, bijdrage.label, loanAmount), rekening);
  }

  /**
   * Calculates loan duration in calendar months (clamped >= 0).
   * Falls back to referenceDate or current date when dateIn is unset.
   *
   * Execute script in real time: Yes
   * @example Aanwezigheden.calculatePeriode(uitlening.field("Uit"), uitlening.field("In"), field("Datum"));
   * @param {Date|string|number|null} dateUit
   * @param {Date|string|number|null} dateIn
   * @param {Date|string|number|null} [referenceDate]
   * @returns {number}
   */
  function calculatePeriode(dateUit, dateIn, referenceDate) {
    var start = toDate(dateUit);
    if (!start) {
      return 0;
    }
    var end;
    if (isUnset(dateIn)) {
      end = toDate(referenceDate) || new Date();
    } else {
      end = toDate(dateIn);
      if (!end) {
        return 0;
      }
    }
    var months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
    return months > 0 ? months : 0;
  }

  /**
   * Filters Uitleningen entries for a Lid active on or returned on currentDate.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.filterUitleningen(uitleningenEntries, lid, field("Datum"));
   * @param {Array<object>|null} uitleningenEntries
   * @param {object|null} lid
   * @param {Date|string|number|null} currentDate
   * @returns {Array<object>}
   */
  function filterUitleningen(uitleningenEntries, lid, currentDate) {
    if (!Array.isArray(uitleningenEntries) || !lid) {
      return [];
    }
    var target = toDate(currentDate);
    var targetKey = target ? dayKey(target) : null;
    var found = [];

    for (var i = 0; i < uitleningenEntries.length; i++) {
      var uitlening = uitleningenEntries[i];
      var uitlener = firstLink(uitlening, "Jaarlid");
      if (!uitlener || !isSameLid(lid, uitlener)) {
        continue;
      }
      var dateUit = toDate(safeField(uitlening, "Uit"));
      if (targetKey !== null && dateUit && dayKey(dateUit) > targetKey) {
        continue;
      }
      var rawIn = safeField(uitlening, "In");
      if (isUnset(rawIn)) {
        found.push(uitlening);
        continue;
      }
      var parsedIn = toDate(rawIn);
      if (parsedIn && targetKey !== null && dayKey(parsedIn) >= targetKey) {
        found.push(uitlening);
      }
    }
    return found;
  }

  /**
   * Calculates payable loan amount for returned Uitleningen (as of referenceDate if provided).
   *
   * Execute script in real time: No
   * @example Aanwezigheden.calculateUitleningenBedrag(lijst, tarieven.uitlening, field("Datum"));
   * @param {Array<object>|null} uitleningenEntries
   * @param {number|string|null} tariefPerMaand
   * @param {Date|string|number|null} [referenceDate]
   * @returns {number}
   */
  function calculateUitleningenBedrag(uitleningenEntries, tariefPerMaand, referenceDate) {
    var rate = toAmount(tariefPerMaand);
    if (!Array.isArray(uitleningenEntries) || rate <= 0) {
      return 0;
    }
    var refDate = toDate(referenceDate);
    var bedrag = 0;
    for (var i = 0; i < uitleningenEntries.length; i++) {
      var dateIn = effectiveDateIn(safeField(uitleningenEntries[i], "In"), refDate);
      if (dateIn) {
        bedrag += calculatePeriode(safeField(uitleningenEntries[i], "Uit"), dateIn) * rate;
      }
    }
    return roundCurrency(bedrag);
  }

  /**
   * Formats the "Uitgeleende spellen" summary block, or "" when empty.
   *
   * Execute script in real time: Yes
   * @example Aanwezigheden.formatUitgeleendeSpellen(lijst, tarieven.uitlening, field("Datum"));
   * @param {Array<object>|null} uitleningenEntries
   * @param {number|string|null} tariefPerMaand
   * @param {Date|string|number|null} [referenceDate]
   * @returns {string}
   */
  function formatUitgeleendeSpellen(uitleningenEntries, tariefPerMaand, referenceDate) {
    if (!Array.isArray(uitleningenEntries) || uitleningenEntries.length === 0) {
      return "";
    }
    var refDate = toDate(referenceDate);
    var bedrag = calculateUitleningenBedrag(uitleningenEntries, tariefPerMaand, refDate);
    var lines = [
      "Volgens Uitleningen te betalen: EUR " + bedrag.toFixed(2).replace(".", ","),
      "Overzicht uitleningen:"
    ];

    for (var i = 0; i < uitleningenEntries.length; i++) {
      var uitlening = uitleningenEntries[i];
      var title = cleanLine(safeField(firstLink(uitlening, "Spel"), "Title")) || "Onbekend spel";
      var rawUit = safeField(uitlening, "Uit");
      var status;
      if (!toDate(rawUit)) {
        status = ", uitleendatum onbekend";
      } else {
        var dateIn = effectiveDateIn(safeField(uitlening, "In"), refDate);
        var aantal = calculatePeriode(rawUit, dateIn, refDate);
        status = (dateIn ? ", teruggebracht na " : ", al uitgeleend voor ") + aantal + " maand(en)";
      }
      lines.push((i + 1) + ") " + title + status);
    }
    return lines.join("\n");
  }

  /**
   * Pure Trigger helper: computes all derived read-only fields for an Aanwezigheid entry.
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
    var hoedanigheid = safeField(entryObj, "Hoedanigheid");
    var bijdrage = bijdrageForHoedanigheid(hoedanigheid, tarieven);
    var uitleningen = normalizeUitleningenBedrag(hoedanigheid, safeField(entryObj, "Uitleningen"));
    var totaal = roundCurrency(bijdrage.bedrag + uitleningen);

    var lid = firstLink(entryObj, "Lid");
    var message = buildTransferMessage(safeField(lid, "Voornaam"), safeField(lid, "Naam"), bijdrage.label, uitleningen);
    var betaling = createTransferQR(totaal, message, rekening);

    var datum = toDate(safeField(entryObj, "Datum")) || toDate(referenceDate) || new Date();
    var lijst = filterUitleningen(uitleningenEntries, lid, datum);
    var uitleningTarief = tarieven && typeof tarieven === "object" ? tarieven.uitlening : 0;

    return {
      bijdrage: bijdrage.bedrag,
      uitleningen: uitleningen,
      totaal: totaal,
      betaling: betaling,
      uitgeleendeSpellen: formatUitgeleendeSpellen(lijst, uitleningTarief, datum)
    };
  }

  return {
    bijdrageForHoedanigheid: bijdrageForHoedanigheid,
    normalizeUitleningenBedrag: normalizeUitleningenBedrag,
    createTransferQR: createTransferQR,
    createBetalingQR: createBetalingQR,
    calculatePeriode: calculatePeriode,
    filterUitleningen: filterUitleningen,
    calculateUitleningenBedrag: calculateUitleningenBedrag,
    formatUitgeleendeSpellen: formatUitgeleendeSpellen,
    calculateReadOnlyFields: calculateReadOnlyFields
  };
})();
