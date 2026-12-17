import { describe, expect, test } from "bun:test";
import { loadFunctions } from "./helpers/memento.js";

const DEFAULT_REKENING = {
  houder: "Forum Mortsel vzw",
  iban: "BE68 5390 0754 7034",
  bic: "",
};

function expectedQr({ amount, message = "", houder = "Forum Mortsel vzw", iban = "BE68539007547034", bic = "" }) {
  const lines = ["BCD", "002", "1", "SCT", bic, houder, iban, amount];
  if (message) {
    lines.push("", "", message);
  }
  return lines.join("\n");
}

describe("functions/sepa-qr.js", () => {
  const { SepaQr } = loadFunctions(["memento-utils.js", "sepa-qr.js"]);

  describe("createTransferQR", () => {
    test("creates EPC069-12 payload with normalized IBAN and no trailing newline", () => {
      expect(
        SepaQr.createTransferQR(12, "Forum Mortsel Jaarlid Jan Peeters", DEFAULT_REKENING)
      ).toBe(
        expectedQr({
          amount: "EUR12",
          message: "Forum Mortsel Jaarlid Jan Peeters",
        })
      );
    });

    test("omits trailing empty optional lines when message is empty", () => {
      expect(SepaQr.createTransferQR(5, "", DEFAULT_REKENING)).toBe(
        expectedQr({ amount: "EUR5" })
      );
    });

    test("normalizes BIC, formats fractional euros to 2 decimals, and collapses newlines", () => {
      const rekeningWithBic = {
        houder: "Forum\nMortsel",
        iban: "be68 5390 0754 7034",
        bic: " bbrube bb ",
      };
      expect(SepaQr.createTransferQR(0.1 + 0.2 + 2, "Test\nLine", rekeningWithBic)).toBe(
        expectedQr({
          amount: "EUR2.30",
          message: "Test Line",
          houder: "Forum Mortsel",
          bic: "BBRUBEBB",
        })
      );
    });

    test("rounds 1.999 to EUR2 and truncates houder (70) and message (140) to EPC069-12 limits", () => {
      expect(
        SepaQr.createTransferQR(1.999, "M".repeat(160), {
          houder: "H".repeat(90),
          iban: "BE68539007547034",
        })
      ).toBe(
        expectedQr({
          amount: "EUR2",
          houder: "H".repeat(70),
          message: "M".repeat(140),
        })
      );
    });

    test.each([
      ["amount is 0", 0, DEFAULT_REKENING],
      ["sub-cent amount rounds to 0", 0.004, DEFAULT_REKENING],
      ["amount is negative", -10, DEFAULT_REKENING],
      ["amount exceeds EPC maximum", 1000000000, DEFAULT_REKENING],
      ["amount is null", null, DEFAULT_REKENING],
      ["rekening is null", 10, null],
      ["houder is missing", 10, { iban: "BE68539007547034" }],
      ["houder is whitespace-only", 10, { houder: "   ", iban: "BE68539007547034" }],
      ["iban is missing", 10, { houder: "Forum Mortsel" }],
      ["iban is whitespace-only", 10, { houder: "Forum Mortsel", iban: "   " }],
    ])("omits QR payload when %s", (_name, amount, rekening) => {
      expect(SepaQr.createTransferQR(amount, "Msg", rekening)).toBe("");
    });
  });
});
