/**
 * Memento Database functions for Forum Mortsel — Lidmaatschappen.
 *
 * Requires: moment.min.js, utils.js, forummortsel/leden.js
 * Docs: docs/forummortsel/lidmaatschappen.md
 */
var Lidmaatschappen = (function () {
  var TARIEF_KEY_BY_TYPE = {
    "Individueel": "individueel",
    "Familie": "familie"
  };

  function containsLid(ledenList, lid) {
    for (var i = 0; i < ledenList.length; i++) {
      if (Leden.isSame(lid, ledenList[i])) {
        return true;
      }
    }
    return false;
  }

  /**
   * Determines the membership type from linked Leden entries.
   * Real-time evaluation ensures newly created entries update immediately after Entry.link().
   *
   * Execute script in real time: Yes
   * @example Lidmaatschappen.determineType(field("Lid/Leden"));
   * @param {Array<object>|object|null} leden
   * @returns {string}
   */
  function determineType(leden) {
    var list = Utils.toEntryList(leden);
    if (list.length > 1) {
      return "Familie";
    }
    return list.length === 1 ? "Individueel" : "";
  }

  /**
   * Calculates the membership fee for a Lidmaatschap type.
   *
   * Execute script in real time: No
   * @example Lidmaatschappen.calculateBedrag(field("Type"), { individueel: 12, familie: 18 });
   * @param {string|null} type
   * @param {object|null} tarieven
   * @returns {number}
   */
  function calculateBedrag(type, tarieven) {
    var normalizedType = Utils.cleanLine(type);
    if (!normalizedType || !tarieven || typeof tarieven !== "object") {
      return 0;
    }
    var key = Object.prototype.hasOwnProperty.call(TARIEF_KEY_BY_TYPE, normalizedType)
      ? TARIEF_KEY_BY_TYPE[normalizedType]
      : null;
    if (!key) {
      return 0;
    }
    return Utils.roundCurrency(Utils.toAmount(tarieven[key]));
  }

  /**
   * Calculates the membership end date: the last Friday of month (startMonth + 11) at 23:59:59.999.
   *
   * Execute script in real time: No
   * @example Lidmaatschappen.calculateEinde(field("Start"));
   * @param {Date|string|number|null} startDate
   * @returns {Date|null}
   */
  function calculateEinde(startDate) {
    var start = Utils.toDate(startDate);
    if (!start) {
      return null;
    }
    var lastDay = new Date(start.getFullYear(), start.getMonth() + 12, 0);
    var daysBack = (lastDay.getDay() + 2) % 7;
    return new Date(
      lastDay.getFullYear(),
      lastDay.getMonth(),
      lastDay.getDate() - daysBack,
      23,
      59,
      59,
      999
    );
  }

  /**
   * Formats a membership end date as "dddd, DD MMMM YYYY" via Moment.js (e.g. "Friday, 26 November 2027").
   *
   * Execute script in real time: No
   * @example Lidmaatschappen.formatEinde(field("Einde Calculation"));
   * @param {Date|string|number|null} eindeDate
   * @returns {string}
   */
  function formatEinde(eindeDate) {
    var date = Utils.toDate(eindeDate);
    if (!date) {
      return "";
    }
    return moment(date).format("dddd, DD MMMM YYYY");
  }

  /**
   * Determines whether a membership is "geldig" or "vervallen" on referenceDate (defaults to today).
   *
   * Execute script in real time: Yes
   * @example Lidmaatschappen.calculateStatus(field("Einde Calculation"));
   * @param {Date|string|number|null} eindeDate
   * @param {Date|string|number|null} [referenceDate]
   * @returns {string}
   */
  function calculateStatus(eindeDate, referenceDate) {
    var eindeKey = Utils.dayKey(eindeDate);
    if (eindeKey === null) {
      return "vervallen";
    }
    var ref = Utils.toDate(referenceDate) || new Date();
    var refKey = Utils.dayKey(ref);
    return eindeKey >= refKey ? "geldig" : "vervallen";
  }

  /**
   * Maps a membership status string ("geldig" / "vervallen") to its display color.
   * Real-time evaluation keeps the color in sync with real-time field("Status").
   *
   * Execute script in real time: Yes
   * @example Lidmaatschappen.calculateStatusKleur(field("Status"));
   * @param {string|null} status
   * @returns {string}
   */
  function calculateStatusKleur(status) {
    return Utils.cleanLine(status) === "geldig" ? "green" : "red";
  }

  /**
   * Finds the active Lidmaatschap entry for a Lid on targetDate (historical date accurate).
   * If multiple memberships overlap, returns the one with the latest end date.
   *
   * Execute script in real time: No
   * @example Lidmaatschappen.findActiveForLid(libByName("Lidmaatschappen").entries(), lid, datum);
   * @param {Array<object>|null} lidmaatschappenEntries
   * @param {object|null} lid
   * @param {Date|string|number|null} targetDate
   * @returns {object|null}
   */
  function findActiveForLid(lidmaatschappenEntries, lid, targetDate) {
    var targetKey = Utils.dayKey(targetDate);
    if (!Utils.isArrayLike(lidmaatschappenEntries) || !lid || targetKey === null) {
      return null;
    }

    var active = null;
    var activeEindeKey = -1;

    for (var i = 0; i < lidmaatschappenEntries.length; i++) {
      var entryObj = lidmaatschappenEntries[i];
      if (!entryObj || !containsLid(Utils.linkedEntries(entryObj, "Lid/Leden"), lid)) {
        continue;
      }
      var start = Utils.toDate(Utils.safeField(entryObj, "Start"));
      if (!start) {
        continue;
      }
      var startKey = Utils.dayKey(start);
      var eindeKey = Utils.dayKey(calculateEinde(start));
      if (startKey <= targetKey && targetKey <= eindeKey && eindeKey > activeEindeKey) {
        active = entryObj;
        activeEindeKey = eindeKey;
      }
    }

    return active;
  }

  /**
   * Finds the most recently expired Lidmaatschap entry for a Lid strictly before targetDate, or null.
   *
   * Execute script in real time: No
   * @example Lidmaatschappen.findLatestExpiredForLid(libByName("Lidmaatschappen").entries(), lid, datum);
   * @param {Array<object>|null} lidmaatschappenEntries
   * @param {object|null} lid
   * @param {Date|string|number|null} targetDate
   * @returns {object|null}
   */
  function findLatestExpiredForLid(lidmaatschappenEntries, lid, targetDate) {
    var targetKey = Utils.dayKey(targetDate);
    if (!Utils.isArrayLike(lidmaatschappenEntries) || !lid || targetKey === null) {
      return null;
    }

    var latest = null;
    var latestEindeKey = -1;

    for (var i = 0; i < lidmaatschappenEntries.length; i++) {
      var entryObj = lidmaatschappenEntries[i];
      if (!entryObj || !containsLid(Utils.linkedEntries(entryObj, "Lid/Leden"), lid)) {
        continue;
      }
      var start = Utils.toDate(Utils.safeField(entryObj, "Start"));
      if (!start) {
        continue;
      }
      var eindeKey = Utils.dayKey(calculateEinde(start));
      if (eindeKey < targetKey && eindeKey > latestEindeKey) {
        latest = entryObj;
        latestEindeKey = eindeKey;
      }
    }

    return latest;
  }

  /**
   * Returns true if the Lid has an active Lidmaatschap on targetDate.
   *
   * Execute script in real time: No
   * @example Lidmaatschappen.isActiveForLid(libByName("Lidmaatschappen").entries(), lid, datum);
   * @param {Array<object>|null} lidmaatschappenEntries
   * @param {object|null} lid
   * @param {Date|string|number|null} targetDate
   * @returns {boolean}
   */
  function isActiveForLid(lidmaatschappenEntries, lid, targetDate) {
    return findActiveForLid(lidmaatschappenEntries, lid, targetDate) !== null;
  }

  /**
   * Builds a payload for a new or consecutive (+1 year) Lidmaatschap entry.
   * If the Lid already has an active or future Lidmaatschap ending on or after clubavondDatum,
   * the new period starts on the 1st of the month after the latest end date (seamless +1 year).
   * When renewing a Familie membership, already-linked family members are preserved.
   *
   * Execute script in real time: No
   * @example Lidmaatschappen.buildRenewalPayload(entries, lid, "Individueel", datum, tarieven);
   * @param {Array<object>|null} lidmaatschappenEntries
   * @param {object|null} lid
   * @param {string|null} type
   * @param {Date|string|number|null} clubavondDatum
   * @param {object|null} tarieven
   * @returns {{ type: string, start: Date, einde: Date, eindeFormatted: string, lidgeld: number, leden: Array<object>, isExtension: boolean, needsAdditionalFamilyMembers: boolean }|null}
   */
  function buildRenewalPayload(lidmaatschappenEntries, lid, type, clubavondDatum, tarieven) {
    var normalizedType = Utils.cleanLine(type);
    if (
      !lid ||
      typeof lid !== "object" ||
      typeof lid.field !== "function" ||
      !Object.prototype.hasOwnProperty.call(TARIEF_KEY_BY_TYPE, normalizedType)
    ) {
      return null;
    }
    var datum = Utils.toDate(clubavondDatum);
    if (!datum) {
      return null;
    }
    var targetKey = Utils.dayKey(datum);

    var latestLeden = [];
    var latestEinde = null;
    var latestEindeKey = -1;

    if (Utils.isArrayLike(lidmaatschappenEntries)) {
      for (var i = 0; i < lidmaatschappenEntries.length; i++) {
        var entryObj = lidmaatschappenEntries[i];
        var linkedLeden = Utils.linkedEntries(entryObj, "Lid/Leden");
        if (linkedLeden.length === 0 || !containsLid(linkedLeden, lid)) {
          continue;
        }
        var existingStart = Utils.toDate(Utils.safeField(entryObj, "Start"));
        if (!existingStart) {
          continue;
        }
        var existingEinde = calculateEinde(existingStart);
        var existingEindeKey = Utils.dayKey(existingEinde);
        if (
          existingEindeKey >= targetKey &&
          (existingEindeKey > latestEindeKey ||
            (existingEindeKey === latestEindeKey &&
              normalizedType === "Familie" &&
              linkedLeden.length > latestLeden.length))
        ) {
          latestLeden = linkedLeden;
          latestEinde = existingEinde;
          latestEindeKey = existingEindeKey;
        }
      }
    }

    var isExtension = latestEinde !== null;
    var start = isExtension
      ? new Date(latestEinde.getFullYear(), latestEinde.getMonth() + 1, 1)
      : new Date(datum.getFullYear(), datum.getMonth(), datum.getDate());
    var einde = calculateEinde(start);

    var ledenToLink = [lid];
    if (normalizedType === "Familie" && latestLeden.length > 0) {
      for (var j = 0; j < latestLeden.length; j++) {
        if (!containsLid(ledenToLink, latestLeden[j])) {
          ledenToLink.push(latestLeden[j]);
        }
      }
    }

    return {
      type: normalizedType,
      start: start,
      einde: einde,
      eindeFormatted: formatEinde(einde),
      lidgeld: calculateBedrag(normalizedType, tarieven),
      leden: ledenToLink,
      isExtension: isExtension,
      needsAdditionalFamilyMembers: normalizedType === "Familie" && ledenToLink.length < 2
    };
  }

  return {
    determineType: determineType,
    calculateBedrag: calculateBedrag,
    calculateEinde: calculateEinde,
    formatEinde: formatEinde,
    calculateStatus: calculateStatus,
    calculateStatusKleur: calculateStatusKleur,
    findActiveForLid: findActiveForLid,
    findLatestExpiredForLid: findLatestExpiredForLid,
    isActiveForLid: isActiveForLid,
    buildRenewalPayload: buildRenewalPayload
  };
})();
