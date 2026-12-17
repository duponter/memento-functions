/**
 * Memento Database functions for Forum Mortsel — Leden.
 *
 * Requires: utils.js
 */
var Leden = (function () {
  /**
   * Compares two Leden Entry objects by entry id when both have one,
   * falling back to trimmed Voornaam + Naam equality.
   *
   * Execute script in real time: No
   * @example Leden.isSame(lidA, lidB);
   * @param {object|null} lidA
   * @param {object|null} lidB
   * @returns {boolean}
   */
  function isSame(lidA, lidB) {
    if (!lidA || !lidB) {
      return false;
    }
    var hasIdA = lidA.id !== null && lidA.id !== undefined && String(lidA.id) !== "";
    var hasIdB = lidB.id !== null && lidB.id !== undefined && String(lidB.id) !== "";
    if (hasIdA && hasIdB) {
      return String(lidA.id) === String(lidB.id);
    }
    var firstA = Utils.cleanLine(Utils.safeField(lidA, "Voornaam"));
    var lastA = Utils.cleanLine(Utils.safeField(lidA, "Naam"));
    if (!firstA && !lastA) {
      return false;
    }
    return (
      firstA === Utils.cleanLine(Utils.safeField(lidB, "Voornaam")) &&
      lastA === Utils.cleanLine(Utils.safeField(lidB, "Naam"))
    );
  }

  return {
    isSame: isSame
  };
})();
