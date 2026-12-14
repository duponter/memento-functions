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
   * Execution Timing: On Edit
   * @example Aanwezigheden.daysBetween(field("Start"), field("End"));
   *
   * @param {Date|string|number|null} startDate
   * @param {Date|string|number|null} endDate
   * @returns {number|null}
   */
  daysBetween(startDate, endDate) {
    if (startDate == null || endDate == null) {
      return null;
    }

    const start = moment(startDate);
    const end = moment(endDate);
    if (!start.isValid() || !end.isValid()) {
      return null;
    }

    return end.clone().startOf("day").diff(start.clone().startOf("day"), "days");
  },

  /**
   * Calendar days from referenceDate (defaults to now) until targetDate.
   * Positive for future dates, 0 for today, negative for past dates.
   * Returns null if targetDate is missing or invalid.
   *
   * Execution Timing: Real-time (when referenceDate is omitted)
   * @example Aanwezigheden.daysUntil(field("Datum"));
   *
   * @param {Date|string|number|null} targetDate
   * @param {Date|string|number} [referenceDate]
   * @returns {number|null}
   */
  daysUntil(targetDate, referenceDate) {
    if (targetDate == null) {
      return null;
    }

    const reference = referenceDate == null ? moment() : moment(referenceDate);
    return Aanwezigheden.daysBetween(reference, targetDate);
  },
};
