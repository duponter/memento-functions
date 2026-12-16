/**
 * Memento Database functions for Forum Mortsel — Aanwezigheden.
 *
 * Requires: none
 *
 * Expected plain parameter objects:
 * - tarieven: { nieuw, jaarlid, bezoeker, individueel, familie, uitlening }
 * - rekening: { houder, iban, bic }
 */
var Aanwezigheden = {
  /**
   * Returns the fee amount and SEPA transfer label for a given Hoedanigheid.
   * Returns `{ bedrag: 0, label: "" }` for unknown values or missing tarieven.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.bijdrageForHoedanigheid(field("Hoedanigheid"), tarieven).bedrag;
   *
   * @param {string|null} hoedanigheid
   * @param {{ nieuw?: number, jaarlid?: number, bezoeker?: number, individueel?: number, familie?: number, uitlening?: number }|null} tarieven
   * @returns {{ bedrag: number, label: string }}
   */
  bijdrageForHoedanigheid: function (hoedanigheid, tarieven) {
    var prices = tarieven && typeof tarieven === "object" ? tarieven : {};
    var bedrag = 0;
    var label = "";

    switch (hoedanigheid) {
      case "Nieuw jaarlid":
        bedrag = Aanwezigheden._toAmount(prices.individueel);
        label = "Jaarlid";
        break;
      case "Nieuw jaarlid - familie":
        bedrag = Aanwezigheden._toAmount(prices.familie);
        label = "Jaarlid familie";
        break;
      case "Eénmalig":
        bedrag = Aanwezigheden._toAmount(prices.bezoeker);
        label = "Clubavond";
        break;
      case "Eerste deelname":
        bedrag = Aanwezigheden._toAmount(prices.nieuw);
        label = "Eerste clubavond";
        break;
      case "Jaarlid":
        bedrag = Aanwezigheden._toAmount(prices.jaarlid);
        label = "Clubavond jaarlid";
        break;
      default:
        bedrag = 0;
        label = "";
        break;
    }

    bedrag = Aanwezigheden._roundCurrency(bedrag);
    return {
      bedrag: bedrag,
      label: bedrag > 0 ? label : ""
    };
  },

  /**
   * Returns whether game loans (Uitleningen) are allowed for the given Hoedanigheid.
   * Non-members ("Eénmalig" and "Eerste deelname") cannot borrow games.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.isUitleningToegestaan(field("Hoedanigheid"));
   *
   * @param {string|null} hoedanigheid
   * @returns {boolean}
   */
  isUitleningToegestaan: function (hoedanigheid) {
    return ["Eénmalig", "Eerste deelname"].indexOf(hoedanigheid) === -1;
  },

  /**
   * Normalizes the Uitleningen amount for a given Hoedanigheid.
   * Forces 0 when loans are not allowed, and coerces empty/invalid values to 0.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.normalizeUitleningenBedrag(field("Hoedanigheid"), field("Uitleningen"));
   *
   * @param {string|null} hoedanigheid
   * @param {number|string|null} uitleningen
   * @returns {number}
   */
  normalizeUitleningenBedrag: function (hoedanigheid, uitleningen) {
    if (!Aanwezigheden.isUitleningToegestaan(hoedanigheid)) {
      return 0;
    }
    return Aanwezigheden._roundCurrency(Aanwezigheden._toAmount(uitleningen));
  },

  /**
   * Builds the SEPA transfer unstructured remittance message for Forum Mortsel.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.buildTransferMessage(voornaam, naam, "Clubavond", field("Uitleningen"));
   *
   * @param {string|null} voornaam
   * @param {string|null} naam
   * @param {string|null} bijdrageLabel
   * @param {number|string|null} uitleningen
   * @returns {string}
   */
  buildTransferMessage: function (voornaam, naam, bijdrageLabel, uitleningen) {
    var words = ["Forum Mortsel"];
    var label = Aanwezigheden._sanitizeSingleLine(bijdrageLabel);
    var loanAmount = Aanwezigheden._toAmount(uitleningen);

    if (loanAmount > 0) {
      if (label) {
        words.push(label, "en");
      }
      words.push("Uitleningen");
    } else if (label) {
      words.push(label);
    }

    var first = Aanwezigheden._sanitizeSingleLine(voornaam);
    var last = Aanwezigheden._sanitizeSingleLine(naam);
    if (first) {
      words.push(first);
    }
    if (last) {
      words.push(last);
    }

    return words.join(" ");
  },

  /**
   * Builds an EPC069-12 SEPA Credit Transfer QR payload string.
   * Returns "" when amount <= 0 or required rekening fields (houder, iban) are missing.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.createTransferQR(field("Totaal"), "Forum Mortsel Clubavond", rekening);
   *
   * @param {number|string|null} amount
   * @param {string|null} message
   * @param {{ houder?: string, iban?: string, bic?: string }|null} rekening
   * @returns {string}
   */
  createTransferQR: function (amount, message, rekening) {
    var numericAmount = Aanwezigheden._roundCurrency(Aanwezigheden._toAmount(amount));
    if (numericAmount <= 0 || !rekening || typeof rekening !== "object") {
      return "";
    }

    var houder = Aanwezigheden._sanitizeSingleLine(rekening.houder);
    var iban = Aanwezigheden._normalizeCode(rekening.iban);
    var bic = Aanwezigheden._normalizeCode(rekening.bic);
    if (!houder || !iban) {
      return "";
    }

    var cleanMessage = Aanwezigheden._sanitizeSingleLine(message);
    var formattedAmount = "EUR" + Aanwezigheden._formatEpcAmount(numericAmount);
    var lines = [
      "BCD",
      "002",
      "1",
      "SCT",
      bic,
      houder,
      iban,
      formattedAmount,
      "",
      "",
      cleanMessage,
      ""
    ];

    return lines.join("\n");
  },

  /**
   * Builds the complete EPC069-12 SEPA QR payload for an Aanwezigheid entry.
   * Returns "" when the resulting total amount is 0 or rekening details are incomplete.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.createBetalingQR(voornaam, naam, field("Hoedanigheid"), field("Uitleningen"), tarieven, rekening);
   *
   * @param {string|null} voornaam
   * @param {string|null} naam
   * @param {string|null} hoedanigheid
   * @param {number|string|null} uitleningen
   * @param {{ nieuw?: number, jaarlid?: number, bezoeker?: number, individueel?: number, familie?: number, uitlening?: number }|null} tarieven
   * @param {{ houder?: string, iban?: string, bic?: string }|null} rekening
   * @returns {string}
   */
  createBetalingQR: function (voornaam, naam, hoedanigheid, uitleningen, tarieven, rekening) {
    var bijdrage = Aanwezigheden.bijdrageForHoedanigheid(hoedanigheid, tarieven);
    var loanAmount = Aanwezigheden.normalizeUitleningenBedrag(hoedanigheid, uitleningen);
    var total = Aanwezigheden._roundCurrency(bijdrage.bedrag + loanAmount);
    var message = Aanwezigheden.buildTransferMessage(voornaam, naam, bijdrage.label, loanAmount);

    return Aanwezigheden.createTransferQR(total, message, rekening);
  },

  /**
   * Returns true if both inputs represent the same local calendar day.
   * Returns false when either date is missing or invalid.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.isSameDay(field("Datum"), otherDate);
   *
   * @param {Date|string|number|null} dateA
   * @param {Date|string|number|null} dateB
   * @returns {boolean}
   */
  isSameDay: function (dateA, dateB) {
    var a = Aanwezigheden._toDate(dateA);
    var b = Aanwezigheden._toDate(dateB);
    if (!a || !b) {
      return false;
    }

    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  },

  /**
   * Calculates the loan period in calendar months between dateUit and dateIn.
   * Uses referenceDate (or current date) when dateIn is unset.
   * Returns 0 when dateUit is missing/invalid or end precedes start.
   *
   * Execute script in real time: Yes
   * @example Aanwezigheden.calculatePeriode(uitlening.field("Uit"), uitlening.field("In"), field("Datum"));
   *
   * @param {Date|string|number|null} dateUit
   * @param {Date|string|number|null} dateIn
   * @param {Date|string|number|null} [referenceDate]
   * @returns {number}
   */
  calculatePeriode: function (dateUit, dateIn, referenceDate) {
    var start = Aanwezigheden._toDate(dateUit);
    if (!start) {
      return 0;
    }

    var end = Aanwezigheden._toDate(dateIn) || Aanwezigheden._toDate(referenceDate) || new Date();
    var months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
    return months > 0 ? months : 0;
  },

  /**
   * Formats the status suffix for a single Uitlening entry.
   *
   * Execute script in real time: Yes
   * @example Aanwezigheden.uitleningStatus(uitlening.field("Uit"), uitlening.field("In"), field("Datum"));
   *
   * @param {Date|string|number|null} dateUit
   * @param {Date|string|number|null} dateIn
   * @param {Date|string|number|null} [referenceDate]
   * @returns {string}
   */
  uitleningStatus: function (dateUit, dateIn, referenceDate) {
    var returned = Aanwezigheden._toDate(dateIn) !== null;
    var aantal = Aanwezigheden.calculatePeriode(dateUit, dateIn, referenceDate);
    return (returned ? ", teruggebracht na " : ", al uitgeleend voor ") + aantal + " maand(en)";
  },

  /**
   * Filters Uitleningen entries for a given Lid that are either still open (In is unset)
   * or were returned on currentDate.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.filterUitleningen(uitleningenEntries, lid, field("Datum"));
   *
   * @param {Array<object>|null} uitleningenEntries
   * @param {object|null} lid
   * @param {Date|string|number|null} currentDate
   * @returns {Array<object>}
   */
  filterUitleningen: function (uitleningenEntries, lid, currentDate) {
    if (!Array.isArray(uitleningenEntries) || !lid) {
      return [];
    }

    var targetDate = Aanwezigheden._toDate(currentDate);
    var found = [];
    for (var i = 0; i < uitleningenEntries.length; i++) {
      var uitlening = uitleningenEntries[i];
      var uitlener = Aanwezigheden._firstLinkedEntry(uitlening, "Jaarlid");
      if (!uitlener || !Aanwezigheden._isSameLid(lid, uitlener)) {
        continue;
      }

      var dateIn = Aanwezigheden._safeField(uitlening, "In");
      var parsedIn = Aanwezigheden._toDate(dateIn);
      if (!parsedIn || (targetDate && Aanwezigheden.isSameDay(targetDate, parsedIn))) {
        found.push(uitlening);
      }
    }

    return found;
  },

  /**
   * Calculates the total payable amount for all returned Uitleningen in the list.
   * Open loans (where In is unset) contribute 0.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.calculateUitleningenBedrag(lijst, tarieven.uitlening);
   *
   * @param {Array<object>|null} uitleningenEntries
   * @param {number|string|null} tariefPerMaand
   * @returns {number}
   */
  calculateUitleningenBedrag: function (uitleningenEntries, tariefPerMaand) {
    if (!Array.isArray(uitleningenEntries)) {
      return 0;
    }

    var rate = Aanwezigheden._toAmount(tariefPerMaand);
    if (rate <= 0) {
      return 0;
    }

    var bedrag = 0;
    for (var i = 0; i < uitleningenEntries.length; i++) {
      var uitlening = uitleningenEntries[i];
      var dateIn = Aanwezigheden._safeField(uitlening, "In");
      if (Aanwezigheden._toDate(dateIn)) {
        var dateUit = Aanwezigheden._safeField(uitlening, "Uit");
        bedrag += Aanwezigheden.calculatePeriode(dateUit, dateIn) * rate;
      }
    }

    return Aanwezigheden._roundCurrency(bedrag);
  },

  /**
   * Formats a numbered multi-line overview of Uitleningen entries.
   *
   * Execute script in real time: Yes
   * @example Aanwezigheden.formatUitleningenOverview(lijst, field("Datum"));
   *
   * @param {Array<object>|null} uitleningenEntries
   * @param {Date|string|number|null} [referenceDate]
   * @returns {string}
   */
  formatUitleningenOverview: function (uitleningenEntries, referenceDate) {
    if (!Array.isArray(uitleningenEntries) || uitleningenEntries.length === 0) {
      return "";
    }

    var lines = [];
    for (var i = 0; i < uitleningenEntries.length; i++) {
      var uitlening = uitleningenEntries[i];
      var spel = Aanwezigheden._firstLinkedEntry(uitlening, "Spel");
      var title = Aanwezigheden._sanitizeSingleLine(Aanwezigheden._safeField(spel, "Title")) || "Onbekend spel";
      var dateUit = Aanwezigheden._safeField(uitlening, "Uit");
      var dateIn = Aanwezigheden._safeField(uitlening, "In");
      lines.push((i + 1) + ") " + title + Aanwezigheden.uitleningStatus(dateUit, dateIn, referenceDate));
    }

    return lines.join("\n");
  },

  /**
   * Formats the full "Uitgeleende spellen" summary text, including total payable amount
   * and numbered loan list. Returns "" when there are no loans to display.
   *
   * Execute script in real time: Yes
   * @example Aanwezigheden.formatUitgeleendeSpellen(lijst, tarieven.uitlening, field("Datum"));
   *
   * @param {Array<object>|null} uitleningenEntries
   * @param {number|string|null} tariefPerMaand
   * @param {Date|string|number|null} [referenceDate]
   * @returns {string}
   */
  formatUitgeleendeSpellen: function (uitleningenEntries, tariefPerMaand, referenceDate) {
    if (!Array.isArray(uitleningenEntries) || uitleningenEntries.length === 0) {
      return "";
    }

    var bedrag = Aanwezigheden.calculateUitleningenBedrag(uitleningenEntries, tariefPerMaand);
    return [
      "Volgens Uitleningen te betalen: EUR " + Aanwezigheden._formatEuro(bedrag),
      "Overzicht uitleningen:",
      Aanwezigheden.formatUitleningenOverview(uitleningenEntries, referenceDate)
    ].join("\n");
  },

  /**
   * Pure calculation of all derived read-only fields for an Aanwezigheid entry.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.calculateReadOnlyFields(entry(), uitleningenEntries, tarieven, rekening);
   *
   * @param {object|null} entryObj
   * @param {Array<object>|null} uitleningenEntries
   * @param {{ nieuw?: number, jaarlid?: number, bezoeker?: number, individueel?: number, familie?: number, uitlening?: number }|null} tarieven
   * @param {{ houder?: string, iban?: string, bic?: string }|null} rekening
   * @param {Date|string|number|null} [referenceDate]
   * @returns {{ bijdrage: number, uitleningen: number, totaal: number, betaling: string, uitgeleendeSpellen: string }}
   */
  calculateReadOnlyFields: function (entryObj, uitleningenEntries, tarieven, rekening, referenceDate) {
    var hoedanigheid = Aanwezigheden._safeField(entryObj, "Hoedanigheid");
    var bijdrage = Aanwezigheden.bijdrageForHoedanigheid(hoedanigheid, tarieven);
    var uitleningen = Aanwezigheden.normalizeUitleningenBedrag(
      hoedanigheid,
      Aanwezigheden._safeField(entryObj, "Uitleningen")
    );
    var totaal = Aanwezigheden._roundCurrency(bijdrage.bedrag + uitleningen);

    var lid = Aanwezigheden._firstLinkedEntry(entryObj, "Lid");
    var voornaam = Aanwezigheden._safeField(lid, "Voornaam");
    var naam = Aanwezigheden._safeField(lid, "Naam");
    var betaling = Aanwezigheden.createBetalingQR(
      voornaam,
      naam,
      hoedanigheid,
      uitleningen,
      tarieven,
      rekening
    );

    var clubavondDatum =
      Aanwezigheden._toDate(Aanwezigheden._safeField(entryObj, "Datum")) ||
      Aanwezigheden._toDate(referenceDate) ||
      new Date();
    var lijst = Aanwezigheden.filterUitleningen(uitleningenEntries, lid, clubavondDatum);
    var uitleningTarief = tarieven && typeof tarieven === "object" ? tarieven.uitlening : 0;
    var uitgeleendeSpellen = Aanwezigheden.formatUitgeleendeSpellen(lijst, uitleningTarief, clubavondDatum);

    return {
      bijdrage: bijdrage.bedrag,
      uitleningen: uitleningen,
      totaal: totaal,
      betaling: betaling,
      uitgeleendeSpellen: uitgeleendeSpellen
    };
  },

  /**
   * Trigger helper: calculates and writes all read-only fields onto an Aanwezigheid entry.
   * Clears "Uitgeleende spellen" when there are no matching loans.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.setReadOnlyFields(entry(), libByName("Uitleningen").entries(), tarieven, rekening);
   *
   * @param {object|null} entryObj
   * @param {Array<object>|null} uitleningenEntries
   * @param {{ nieuw?: number, jaarlid?: number, bezoeker?: number, individueel?: number, familie?: number, uitlening?: number }|null} tarieven
   * @param {{ houder?: string, iban?: string, bic?: string }|null} rekening
   * @param {Date|string|number|null} [referenceDate]
   * @returns {{ bijdrage: number, uitleningen: number, totaal: number, betaling: string, uitgeleendeSpellen: string }|null}
   */
  setReadOnlyFields: function (entryObj, uitleningenEntries, tarieven, rekening, referenceDate) {
    if (!entryObj || typeof entryObj.set !== "function") {
      return null;
    }

    var values = Aanwezigheden.calculateReadOnlyFields(
      entryObj,
      uitleningenEntries,
      tarieven,
      rekening,
      referenceDate
    );

    entryObj.set("Bijdrage", values.bijdrage);
    entryObj.set("Uitleningen", values.uitleningen);
    entryObj.set("Totaal", values.totaal);
    entryObj.set("Betaling", values.betaling);
    entryObj.set("Uitgeleende spellen", values.uitgeleendeSpellen);

    return values;
  },

  /**
   * @param {object|null} entryObj
   * @param {string} fieldName
   * @returns {*}
   */
  _safeField: function (entryObj, fieldName) {
    if (!entryObj || typeof entryObj.field !== "function") {
      return null;
    }
    var value = entryObj.field(fieldName);
    return value === undefined ? null : value;
  },

  /**
   * @param {object|null} entryObj
   * @param {string} fieldName
   * @returns {object|null}
   */
  _firstLinkedEntry: function (entryObj, fieldName) {
    var linked = Aanwezigheden._safeField(entryObj, fieldName);
    if (!Array.isArray(linked) || linked.length === 0) {
      return null;
    }
    var first = linked[0];
    return first && typeof first === "object" ? first : null;
  },

  /**
   * @param {object|null} lidA
   * @param {object|null} lidB
   * @returns {boolean}
   */
  _isSameLid: function (lidA, lidB) {
    if (!lidA || !lidB) {
      return false;
    }

    var hasIdA = lidA.id !== null && lidA.id !== undefined && String(lidA.id) !== "";
    var hasIdB = lidB.id !== null && lidB.id !== undefined && String(lidB.id) !== "";
    if (hasIdA && hasIdB) {
      return String(lidA.id) === String(lidB.id);
    }

    var voornaamA = Aanwezigheden._sanitizeSingleLine(Aanwezigheden._safeField(lidA, "Voornaam"));
    var naamA = Aanwezigheden._sanitizeSingleLine(Aanwezigheden._safeField(lidA, "Naam"));
    var voornaamB = Aanwezigheden._sanitizeSingleLine(Aanwezigheden._safeField(lidB, "Voornaam"));
    var naamB = Aanwezigheden._sanitizeSingleLine(Aanwezigheden._safeField(lidB, "Naam"));

    if (!voornaamA && !naamA) {
      return false;
    }

    return voornaamA === voornaamB && naamA === naamB;
  },

  /**
   * @param {Date|string|number|null} value
   * @returns {Date|null}
   */
  _toDate: function (value) {
    if (value == null) {
      return null;
    }

    if (Object.prototype.toString.call(value) === "[object Date]") {
      return isNaN(value.getTime()) ? null : value;
    }

    if (typeof value === "number") {
      if (!isFinite(value)) {
        return null;
      }
      var fromNumber = new Date(value);
      return isNaN(fromNumber.getTime()) ? null : fromNumber;
    }

    if (typeof value === "string") {
      var trimmed = value.trim();
      if (trimmed === "") {
        return null;
      }

      var isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
      if (isoDateOnly) {
        var year = parseInt(isoDateOnly[1], 10);
        var month = parseInt(isoDateOnly[2], 10) - 1;
        var day = parseInt(isoDateOnly[3], 10);
        var localDate = new Date(year, month, day);
        if (
          localDate.getFullYear() === year &&
          localDate.getMonth() === month &&
          localDate.getDate() === day
        ) {
          return localDate;
        }
        return null;
      }

      var fromString = new Date(trimmed);
      return isNaN(fromString.getTime()) ? null : fromString;
    }

    return null;
  },

  /**
   * @param {number|string|null} value
   * @returns {number}
   */
  _toAmount: function (value) {
    if (value == null || value === "" || typeof value === "boolean") {
      return 0;
    }

    var num;
    if (typeof value === "number") {
      num = value;
    } else if (typeof value === "string") {
      var trimmed = value.trim();
      if (trimmed === "") {
        return 0;
      }
      num = Number(trimmed);
    } else {
      return 0;
    }

    if (!isFinite(num) || num < 0) {
      return 0;
    }
    return num;
  },

  /**
   * @param {number} value
   * @returns {number}
   */
  _roundCurrency: function (value) {
    return Math.round(value * 100) / 100;
  },

  /**
   * @param {number} amount
   * @returns {string}
   */
  _formatEpcAmount: function (amount) {
    var rounded = Aanwezigheden._roundCurrency(amount);
    if (rounded % 1 === 0) {
      return String(rounded);
    }
    return rounded.toFixed(2);
  },

  /**
   * @param {number} amount
   * @returns {string}
   */
  _formatEuro: function (amount) {
    return Aanwezigheden._roundCurrency(amount).toFixed(2).replace(".", ",");
  },

  /**
   * @param {string|null} value
   * @returns {string}
   */
  _sanitizeSingleLine: function (value) {
    if (typeof value !== "string") {
      return "";
    }
    return value.replace(/[\r\n]+/g, " ").trim();
  },

  /**
   * @param {string|null} value
   * @returns {string}
   */
  _normalizeCode: function (value) {
    if (typeof value !== "string") {
      return "";
    }
    return value.replace(/\s+/g, "").toUpperCase();
  }
};
