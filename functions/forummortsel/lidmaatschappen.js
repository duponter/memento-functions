/**
 * Memento Database functions for Forum Mortsel — Lidmaatschappen.
 *
 * Requires: utils.js
 * Docs: docs/forummortsel/lidmaatschappen.md
 */
var Lidmaatschappen = (function () {
  var TARIEF_KEY_BY_TYPE = {
    "Individueel": "individueel",
    "Familie": "familie"
  };

  /**
   * Calculates the membership fee for a Lidmaatschap type.
   *
   * Execute script in real time: No
   * @example Lidmaatschappen.calculateBedrag(field("type"), { individueel: 12, familie: 18 });
   * @param {string|null} type
   * @param {object|null} tarieven
   * @returns {number}
   */
  function calculateBedrag(type, tarieven) {
    if (typeof type !== "string" || !tarieven || typeof tarieven !== "object") {
      return 0;
    }
    var key = Object.prototype.hasOwnProperty.call(TARIEF_KEY_BY_TYPE, type)
      ? TARIEF_KEY_BY_TYPE[type]
      : null;
    if (!key) {
      return 0;
    }
    return Utils.roundCurrency(Utils.toAmount(tarieven[key]));
  }

  return {
    calculateBedrag: calculateBedrag
  };
})();
