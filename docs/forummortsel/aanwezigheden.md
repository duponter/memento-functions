# Aanwezigheden — Memento Configuratie & Triggers

> **Domain Context:** Zie [`docs/forummortsel/glossary.md`](glossary.md).
> **Library:** [`functions/forummortsel/aanwezigheden.js`](../../functions/forummortsel/aanwezigheden.js) (`Requires: utils.js, sepa-qr.js, forummortsel/leden.js, forummortsel/uitleningen.js`; voor de `Check-in` wizard ook `forummortsel/lidmaatschappen.js` — `moment.min.js` is niet nodig).
> **Fase 2 (Instellingen):** Zie [`docs/forummortsel/instellingen-library.md`](instellingen-library.md) om `tarieven` en `rekening` later centraal uit `Instellingen` te lezen.

---

## 1. Vereiste Memento-instellingen

In de library **`Aanwezigheden`** (onder **Scripts**):

1. **JavaScript Libraries → Repositories:**
   - Voeg `https://github.com/duponter/memento-functions/functions` toe en selecteer **`utils.js`** en **`sepa-qr.js`**.
   - Voeg `https://github.com/duponter/memento-functions/functions/forummortsel` toe en selecteer **`leden.js`**, **`uitleningen.js`** en **`aanwezigheden.js`**.
   - `moment.min.js` hoeft **niet** aangevinkt te worden.
   - *(Tip: koppel deze 5 libraries éénmaal aan het **Shared Script** hieronder, zodat de triggers ze niet hoeven te herhalen.)*
2. **Permissions → Library Access:**
   - Geef leestoegang tot **`Uitleningen`** (voor `libByName("Uitleningen").entries()`), **`Collectie`** (voor `Spel → Title` in het overzicht `Uitgeleende spellen`) en **`Leden`** (voor `Lid → Voornaam` / `Naam`).

---

## 2. Trigger: OnCreate / OnUpdate

Vervang `<Naam rekeninghouder>` en `<BE IBAN>` in Memento door de echte rekeninggegevens (committeer deze nooit in de publieke GitHub-repo).

### Direct in Trigger (`OnCreate` / `OnUpdate`)

```js
var tarieven = { nieuw: 0, jaarlid: 0, bezoeker: 2, individueel: 12, familie: 18, uitlening: 1 };
var rekening = { houder: "<Naam rekeninghouder>", iban: "<BE IBAN>", bic: "" };
var fields = Aanwezigheden.calculateReadOnlyFields(
  entry(),
  libByName("Uitleningen").entries(),
  tarieven,
  rekening
);

entry().set("Bijdrage", fields.bijdrage);
entry().set("Uitleningen", fields.uitleningen);
entry().set("Totaal", fields.totaal);
entry().set("Betaling", fields.betaling);
entry().set("Uitgeleende spellen", fields.uitgeleendeSpellen);
```

### Aanbevolen: via Shared Script (geen duplicatie tussen OnCreate en OnUpdate)

Voeg onderstaande functie éénmaal toe als **Shared Script** op `Aanwezigheden`:

```js
function updateAanwezigheidFields() {
  var tarieven = { nieuw: 0, jaarlid: 0, bezoeker: 2, individueel: 12, familie: 18, uitlening: 1 };
  var rekening = { houder: "<Naam rekeninghouder>", iban: "<BE IBAN>", bic: "" };
  var fields = Aanwezigheden.calculateReadOnlyFields(
    entry(),
    libByName("Uitleningen").entries(),
    tarieven,
    rekening
  );

  entry().set("Bijdrage", fields.bijdrage);
  entry().set("Uitleningen", fields.uitleningen);
  entry().set("Totaal", fields.totaal);
  entry().set("Betaling", fields.betaling);
  entry().set("Uitgeleende spellen", fields.uitgeleendeSpellen);
}
```

Roep daarna in zowel de **OnCreate**- als de **OnUpdate**-trigger enkel dit aan:

```js
updateAanwezigheidFields();
```

---

## 3. Gebruikte Memento-velden

| Library | Veldnaam | Gebruik |
| --- | --- | --- |
| `Aanwezigheden` | `Datum` | Clubavonddatum (`Status \| Date`, referentiedatum voor historische juistheid) |
| `Aanwezigheden` | `Beschrijving` | Optionele vrije notitie (`Text`) |
| `Aanwezigheden` | `Lid` | Link to Entry → `Leden` (`Name`) |
| `Aanwezigheden` | `Hoedanigheid` | Radio Buttons (`Description`): `Nieuw jaarlid`, `Nieuw jaarlid - familie`, `Eénmalig`, `Eerste deelname`, `Jaarlid` |
| `Aanwezigheden` | `Uitleningen` | Gelezen en onvoorwaardelijk genormaliseerd als niet-negatief bedrag (terugbrengen van uitleningen is onafhankelijk van `Hoedanigheid`; enkel nieuwe uitleningen vereisen een actief lidmaatschap, `Description \| Currency`) |
| `Aanwezigheden` | `Bijdrage` | Berekend (`Description \| Currency`, read-only) |
| `Aanwezigheden` | `Totaal` | Berekend: `Bijdrage + Uitleningen` (`Status \| Currency`, read-only) |
| `Aanwezigheden` | `Betaling` | Berekend: EPC069-12 SEPA QR-payload (`Barcode`, read-only) |
| `Aanwezigheden` | `Uitgeleende spellen` | Berekend overzicht of `""` wanneer geen actieve/teruggebrachte uitleningen (`Text`, read-only) |
| `Leden` | `Voornaam`, `Naam` | Naam voor SEPA-mededeling en fallback-matching |
| `Uitleningen` | `Jaarlid`, `Spel`, `Uit`, `In` | Link to Entry (`Leden`, `Collectie`) en uitleen-/terugbrengdatum |
| `Collectie` | `Title` | Speltitel in het overzicht |
