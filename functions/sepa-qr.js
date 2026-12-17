/**
 * Generic EPC069-12 SEPA Credit Transfer QR payload generator for Memento Database.
 *
 * Requires: memento-utils.js
 */
var SepaQr = (function () {
  var EPC_MAX_AMOUNT = 999999999.99;

  /**
   * Builds an EPC069-12 SEPA Credit Transfer QR payload, or "" when invalid or amount <= 0.
   *
   * Execute script in real time: No
   * @example SepaQr.createTransferQR(field("Totaal"), "Clubavond", rekening);
   * @param {number|string|null} amount
   * @param {string|null} message
   * @param {{ houder?: string, iban?: string, bic?: string }|null} rekening
   * @returns {string}
   */
  function createTransferQR(amount, message, rekening) {
    var rounded = MementoUtils.roundCurrency(MementoUtils.toAmount(amount));
    if (rounded <= 0 || rounded > EPC_MAX_AMOUNT || !rekening || typeof rekening !== "object") {
      return "";
    }
    var houder = MementoUtils.cleanLine(rekening.houder).slice(0, 70);
    var iban = typeof rekening.iban === "string" ? rekening.iban.replace(/\s+/g, "").toUpperCase() : "";
    var bic = typeof rekening.bic === "string" ? rekening.bic.replace(/\s+/g, "").toUpperCase() : "";
    if (!houder || !iban) {
      return "";
    }
    var eur = "EUR" + (rounded % 1 === 0 ? String(rounded) : rounded.toFixed(2));
    var lines = [
      "BCD",
      "002",
      "1",
      "SCT",
      bic,
      houder,
      iban,
      eur,
      "",
      "",
      MementoUtils.cleanLine(message).slice(0, 140)
    ];
    while (lines.length > 8 && lines[lines.length - 1] === "") {
      lines.pop();
    }
    return lines.join("\n");
  }

  return {
    createTransferQR: createTransferQR
  };
})();
