/**
 * Memento Database functions for Forum Mortsel — Uitleningen.
 *
 * Requires: utils.js, forummortsel/leden.js
 * Docs: docs/forummortsel/uitleningen.md
 */
var Uitleningen = (function () {
  function effectiveDateIn(rawDateIn, refDate) {
    var parsedIn = Utils.toDate(rawDateIn);
    if (!parsedIn) {
      return null;
    }
    return refDate && Utils.dayKey(parsedIn) > Utils.dayKey(refDate) ? null : parsedIn;
  }

  /**
   * Calculates loan duration in calendar months (clamped >= 0).
   * Falls back to referenceDate or current date when dateIn is unset.
   *
   * Execute script in real time: Yes
   * @example Uitleningen.calculatePeriode(field("Uit"), field("In"));
   * @param {Date|string|number|null} dateUit
   * @param {Date|string|number|null} dateIn
   * @param {Date|string|number|null} [referenceDate]
   * @returns {number}
   */
  function calculatePeriode(dateUit, dateIn, referenceDate) {
    var start = Utils.toDate(dateUit);
    if (!start) {
      return 0;
    }
    var end;
    if (Utils.isUnset(dateIn)) {
      end = Utils.toDate(referenceDate) || new Date();
    } else {
      end = Utils.toDate(dateIn);
      if (!end) {
        return 0;
      }
    }
    var months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
    return months > 0 ? months : 0;
  }

  function isLoanForLidByDate(uitlening, lid, targetKey) {
    var uitlener = Utils.firstLink(uitlening, "Jaarlid");
    if (!uitlener || !Leden.isSame(lid, uitlener)) {
      return false;
    }
    var uitKey = Utils.dayKey(Utils.safeField(uitlening, "Uit"));
    return !(targetKey !== null && uitKey !== null && uitKey > targetKey);
  }

  /**
   * Filters Uitleningen entries for a Lid active on or returned on currentDate.
   *
   * Execute script in real time: No
   * @example Uitleningen.filterForLid(uitleningenEntries, lid, field("Datum"));
   * @param {Array<object>|null} uitleningenEntries
   * @param {object|null} lid
   * @param {Date|string|number|null} currentDate
   * @returns {Array<object>}
   */
  function filterForLid(uitleningenEntries, lid, currentDate) {
    if (!Utils.isArrayLike(uitleningenEntries) || !lid) {
      return [];
    }
    var targetKey = Utils.dayKey(currentDate);
    var found = [];

    for (var i = 0; i < uitleningenEntries.length; i++) {
      var uitlening = uitleningenEntries[i];
      if (!isLoanForLidByDate(uitlening, lid, targetKey)) {
        continue;
      }
      var rawIn = Utils.safeField(uitlening, "In");
      if (Utils.isUnset(rawIn)) {
        found.push(uitlening);
        continue;
      }
      var inKey = Utils.dayKey(rawIn);
      if (inKey !== null && targetKey !== null && inKey >= targetKey) {
        found.push(uitlening);
      }
    }
    return found;
  }

  /**
   * Filters currently open (unreturned) Uitleningen entries for a Lid as of currentDate.
   *
   * Execute script in real time: No
   * @example Uitleningen.filterOpenForLid(uitleningenEntries, lid, datum);
   * @param {Array<object>|null} uitleningenEntries
   * @param {object|null} lid
   * @param {Date|string|number|null} currentDate
   * @returns {Array<object>}
   */
  function filterOpenForLid(uitleningenEntries, lid, currentDate) {
    if (!Utils.isArrayLike(uitleningenEntries) || !lid) {
      return [];
    }
    var targetKey = Utils.dayKey(currentDate);
    var open = [];

    for (var i = 0; i < uitleningenEntries.length; i++) {
      var uitlening = uitleningenEntries[i];
      if (!isLoanForLidByDate(uitlening, lid, targetKey)) {
        continue;
      }
      if (Utils.isUnset(Utils.safeField(uitlening, "In"))) {
        open.push(uitlening);
      }
    }
    return open;
  }

  /**
   * Calculates payable loan amount for returned Uitleningen (as of referenceDate if provided).
   *
   * Execute script in real time: No
   * @example Uitleningen.calculateBedrag(lijst, tarieven.uitlening, field("Datum"));
   * @param {Array<object>|null} uitleningenEntries
   * @param {number|string|null} tariefPerMaand
   * @param {Date|string|number|null} [referenceDate]
   * @returns {number}
   */
  function calculateBedrag(uitleningenEntries, tariefPerMaand, referenceDate) {
    var rate = Utils.toAmount(tariefPerMaand);
    if (!Utils.isArrayLike(uitleningenEntries) || rate <= 0) {
      return 0;
    }
    var refDate = Utils.toDate(referenceDate);
    var bedrag = 0;
    for (var i = 0; i < uitleningenEntries.length; i++) {
      var dateIn = effectiveDateIn(Utils.safeField(uitleningenEntries[i], "In"), refDate);
      if (dateIn) {
        bedrag += calculatePeriode(Utils.safeField(uitleningenEntries[i], "Uit"), dateIn) * rate;
      }
    }
    return Utils.roundCurrency(bedrag);
  }

  /**
   * Formats numbered game summary lines ("1) Title, ...") for Uitleningen entries.
   *
   * Execute script in real time: Yes
   * @example Uitleningen.formatSpelLines(lijst, field("Datum"));
   * @param {Array<object>|null} uitleningenEntries
   * @param {Date|string|number|null} [referenceDate]
   * @returns {Array<string>}
   */
  function formatSpelLines(uitleningenEntries, referenceDate) {
    if (!Utils.isArrayLike(uitleningenEntries) || uitleningenEntries.length === 0) {
      return [];
    }
    var refDate = Utils.toDate(referenceDate);
    var lines = [];

    for (var i = 0; i < uitleningenEntries.length; i++) {
      var uitlening = uitleningenEntries[i];
      var title = Utils.cleanLine(Utils.safeField(Utils.firstLink(uitlening, "Spel"), "Title")) || "Onbekend spel";
      var rawUit = Utils.safeField(uitlening, "Uit");
      var status;
      if (!Utils.toDate(rawUit)) {
        status = ", uitleendatum onbekend";
      } else {
        var dateIn = effectiveDateIn(Utils.safeField(uitlening, "In"), refDate);
        var aantal = calculatePeriode(rawUit, dateIn, refDate);
        status = (dateIn ? ", teruggebracht na " : ", al uitgeleend voor ") + aantal + " maand(en)";
      }
      lines.push((i + 1) + ") " + title + status);
    }
    return lines;
  }

  /**
   * Formats the "Uitgeleende spellen" summary block, or "" when empty.
   *
   * Execute script in real time: Yes
   * @example Uitleningen.formatUitgeleendeSpellen(lijst, tarieven.uitlening, field("Datum"));
   * @param {Array<object>|null} uitleningenEntries
   * @param {number|string|null} tariefPerMaand
   * @param {Date|string|number|null} [referenceDate]
   * @returns {string}
   */
  function formatUitgeleendeSpellen(uitleningenEntries, tariefPerMaand, referenceDate) {
    var spelLines = formatSpelLines(uitleningenEntries, referenceDate);
    if (spelLines.length === 0) {
      return "";
    }
    var refDate = Utils.toDate(referenceDate);
    var bedrag = calculateBedrag(uitleningenEntries, tariefPerMaand, refDate);
    var lines = [
      "Volgens Uitleningen te betalen: EUR " + bedrag.toFixed(2).replace(".", ","),
      "Overzicht uitleningen:"
    ];

    for (var i = 0; i < spelLines.length; i++) {
      lines.push(spelLines[i]);
    }
    return lines.join("\n");
  }

  /**
   * Resolves synchronization between "In" (return date) and "Teruggebracht" ("Ja"/"Nee")
   * when toggling "Teruggebracht" from the Memento list view.
   * Falls back to current date when setting "In" and referenceDate is unset.
   *
   * Execute script in real time: Yes
   * @example Uitleningen.switchTeruggebracht(entry().field("In"), entry().field("Teruggebracht"));
   * @param {Date|string|number|null} dateIn
   * @param {string|null} teruggebracht
   * @param {Date|string|number|null} [referenceDate]
   * @returns {{ changed: boolean, field: string|null, value: Date|string|null, message: string }}
   */
  function switchTeruggebracht(dateIn, teruggebracht, referenceDate) {
    if (Utils.toDate(dateIn)) {
      if (teruggebracht === "Nee") {
        return {
          changed: true,
          field: "Teruggebracht",
          value: "Ja",
          message: "Zet teruggebracht manueel op 'Nee' en maak de datum van terugbrenging expliciet leeg om een terugbrenging ongedaan te maken."
        };
      }
      return { changed: false, field: null, value: null, message: "" };
    }
    if (teruggebracht === "Ja") {
      return {
        changed: true,
        field: "In",
        value: Utils.toDate(referenceDate) || new Date(),
        message: "Teruggebracht werd op 'Ja' gezet, waardoor de datum van terugbrenging automatisch wordt gezet op vandaag."
      };
    }
    return { changed: false, field: null, value: null, message: "" };
  }

  return {
    calculatePeriode: calculatePeriode,
    filterForLid: filterForLid,
    filterOpenForLid: filterOpenForLid,
    calculateBedrag: calculateBedrag,
    formatSpelLines: formatSpelLines,
    formatUitgeleendeSpellen: formatUitgeleendeSpellen,
    switchTeruggebracht: switchTeruggebracht
  };
})();
