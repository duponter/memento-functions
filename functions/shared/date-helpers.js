/**
 * Shared date utilities for Memento Database.
 *
 * Requires: moment.min.js
 */

/**
 * Calendar-day difference from startDate to endDate (end - start).
 * Returns null if either date is missing or invalid.
 *
 * @param {Date|string|number|null} startDate
 * @param {Date|string|number|null} endDate
 * @returns {number|null}
 */
function daysBetween(startDate, endDate) {
  if (startDate == null || endDate == null) {
    return null;
  }

  const start = moment(startDate);
  const end = moment(endDate);
  if (!start.isValid() || !end.isValid()) {
    return null;
  }

  return end.clone().startOf("day").diff(start.clone().startOf("day"), "days");
}

/**
 * Calendar days from referenceDate (defaults to now) until targetDate.
 * Positive for future dates, 0 for today, negative for overdue dates.
 * Returns null if targetDate is missing or invalid.
 *
 * @param {Date|string|number|null} targetDate
 * @param {Date|string|number} [referenceDate]
 * @returns {number|null}
 */
function daysUntil(targetDate, referenceDate) {
  if (targetDate == null) {
    return null;
  }

  const reference = referenceDate == null ? moment() : moment(referenceDate);
  return daysBetween(reference, targetDate);
}
