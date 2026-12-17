/**
 * Memento Database functions for Forum Mortsel — Uitleningen.
 *
 * Requires: memento-utils.js, forummortsel/leden.js
 */
var Uitleningen = (function () {
  function effectiveDateIn(rawDateIn, refDate) {
    var parsedIn = MementoUtils.toDate(rawDateIn);
    if (!parsedIn) {
      return null;
    }
    return refDate && MementoUtils.dayKey(parsedIn) > MementoUtils.dayKey(refDate) ? null : parsedIn;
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
    var start = MementoUtils.toDate(dateUit);
    if (!start) {
      return 0;
    }
    var end;
    if (MementoUtils.isUnset(dateIn)) {
      end = MementoUtils.toDate(referenceDate) || new Date();
    } else {
      end = MementoUtils.toDate(dateIn);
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
   * @example Uitleningen.filterForLid(uitleningenEntries, lid, field("Datum"));
   * @param {Array<object>|null} uitleningenEntries
   * @param {object|null} lid
   * @param {Date|string|number|null} currentDate
   * @returns {Array<object>}
   */
  function filterForLid(uitleningenEntries, lid, currentDate) {
    if (!Array.isArray(uitleningenEntries) || !lid) {
      return [];
    }
    var targetKey = MementoUtils.dayKey(currentDate);
    var found = [];

    for (var i = 0; i < uitleningenEntries.length; i++) {
      var uitlening = uitleningenEntries[i];
      var uitlener = MementoUtils.firstLink(uitlening, "Jaarlid");
      if (!uitlener || !Leden.isSame(lid, uitlener)) {
        continue;
      }
      var uitKey = MementoUtils.dayKey(MementoUtils.safeField(uitlening, "Uit"));
      if (targetKey !== null && uitKey !== null && uitKey > targetKey) {
        continue;
      }
      var rawIn = MementoUtils.safeField(uitlening, "In");
      if (MementoUtils.isUnset(rawIn)) {
        found.push(uitlening);
        continue;
      }
      var inKey = MementoUtils.dayKey(rawIn);
      if (inKey !== null && targetKey !== null && inKey >= targetKey) {
        found.push(uitlening);
      }
    }
    return found;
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
    var rate = MementoUtils.toAmount(tariefPerMaand);
    if (!Array.isArray(uitleningenEntries) || rate <= 0) {
      return 0;
    }
    var refDate = MementoUtils.toDate(referenceDate);
    var bedrag = 0;
    for (var i = 0; i < uitleningenEntries.length; i++) {
      var dateIn = effectiveDateIn(MementoUtils.safeField(uitleningenEntries[i], "In"), refDate);
      if (dateIn) {
        bedrag += calculatePeriode(MementoUtils.safeField(uitleningenEntries[i], "Uit"), dateIn) * rate;
      }
    }
    return MementoUtils.roundCurrency(bedrag);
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
    if (!Array.isArray(uitleningenEntries) || uitleningenEntries.length === 0) {
      return "";
    }
    var refDate = MementoUtils.toDate(referenceDate);
    var bedrag = calculateBedrag(uitleningenEntries, tariefPerMaand, refDate);
    var lines = [
      "Volgens Uitleningen te betalen: EUR " + bedrag.toFixed(2).replace(".", ","),
      "Overzicht uitleningen:"
    ];

    for (var i = 0; i < uitleningenEntries.length; i++) {
      var uitlening = uitleningenEntries[i];
      var title = MementoUtils.cleanLine(MementoUtils.safeField(MementoUtils.firstLink(uitlening, "Spel"), "Title")) || "Onbekend spel";
      var rawUit = MementoUtils.safeField(uitlening, "Uit");
      var status;
      if (!MementoUtils.toDate(rawUit)) {
        status = ", uitleendatum onbekend";
      } else {
        var dateIn = effectiveDateIn(MementoUtils.safeField(uitlening, "In"), refDate);
        var aantal = calculatePeriode(rawUit, dateIn, refDate);
        status = (dateIn ? ", teruggebracht na " : ", al uitgeleend voor ") + aantal + " maand(en)";
      }
      lines.push((i + 1) + ") " + title + status);
    }
    return lines.join("\n");
  }

  return {
    calculatePeriode: calculatePeriode,
    filterForLid: filterForLid,
    calculateBedrag: calculateBedrag,
    formatUitgeleendeSpellen: formatUitgeleendeSpellen
  };
})();
