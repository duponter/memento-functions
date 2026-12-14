/**
 * Memento Database functions for Forum Mortsel — Aanwezigheden.
 *
 * Requires: moment.min.js
 */
var Aanwezigheden = {
  /**
   * Calendar-day difference from startDate to endDate (end - start).
   * Returns null if either date is missing or invalid.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.daysBetween(field("Start"), field("End"));
   *
   * @param {Date|string|number|null} startDate
   * @param {Date|string|number|null} endDate
   * @returns {number|null}
   */
  daysBetween: function (startDate, endDate) {
    var start = Aanwezigheden._toMoment(startDate);
    var end = Aanwezigheden._toMoment(endDate);
    if (!start || !end) {
      return null;
    }

    return end.startOf("day").diff(start.startOf("day"), "days");
  },

  /**
   * Calendar days from today until targetDate.
   * Positive for future dates, 0 for today, negative for past dates.
   * Returns null if targetDate is missing or invalid.
   *
   * Execute script in real time: Yes
   * @example Aanwezigheden.daysUntil(field("Datum"));
   *
   * @param {Date|string|number|null} targetDate
   * @returns {number|null}
   */
  daysUntil: function (targetDate) {
    return Aanwezigheden.daysBetween(moment(), targetDate);
  },

  /**
   * @param {Date|string|number|object|null} value
   * @returns {object|null}
   */
  _toMoment: function (value) {
    if (value == null) {
      return null;
    }

    if (typeof value === "string") {
      if (value.trim() === "") {
        return null;
      }
    } else if (typeof value === "number") {
      if (!isFinite(value)) {
        return null;
      }
    } else if (
      Object.prototype.toString.call(value) !== "[object Date]" &&
      !moment.isMoment(value)
    ) {
      return null;
    }

    var parsed = moment(value);
    return parsed.isValid() ? parsed : null;
  }
};
