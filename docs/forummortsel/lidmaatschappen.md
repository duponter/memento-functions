# Lidmaatschappen — Memento Configuratie & Velden

> **Domain Context:** Zie [`docs/forummortsel/glossary.md`](glossary.md).
> **Library:** [`functions/forummortsel/lidmaatschappen.js`](../../functions/forummortsel/lidmaatschappen.js) (`Requires: utils.js`, plus `forummortsel/leden.js` voor wizard-helpers — **`moment.min.js` is niet meer nodig**).
> **Fase 2 (Instellingen):** Zie [`docs/forummortsel/instellingen-library.md`](instellingen-library.md) om `tarieven` later centraal uit `Instellingen` te lezen.

---

## 1. Vereiste Memento-instellingen

In de library **`Lidmaatschappen`** (bij de instellingen van de **JavaScript Fields**):

1. **JavaScript Libraries → Repositories:**
   - Voeg `https://github.com/duponter/memento-functions/functions` toe en selecteer **`utils.js`**.
   - Voeg `https://github.com/duponter/memento-functions/functions/forummortsel` toe en selecteer **`lidmaatschappen.js`**.
   - `moment.min.js` hoeft **niet** meer aangevinkt te worden (alle datum- en formaatberekeningen draaien in puur ES5).

---

## 2. JavaScript Fields (geëxternaliseerd naar deze repo)

| Veldnaam | Memento Veldtype | Execute script in real time | 1-lijn JavaScript Field expressie |
| --- | --- | :---: | --- |
| `Type` | JavaScript *(Description)* | `Yes` | `Lidmaatschappen.determineType(field("Lid/Leden"));` |
| `Einde Calculation` | JavaScript *(Hidden)* | `No` | `Lidmaatschappen.calculateEinde(field("Start"));` |
| `Einde` | JavaScript *(Status)* | `No` | `Lidmaatschappen.formatEinde(field("Einde Calculation"));` |
| `Status` | JavaScript *(Status)* | `Yes` | `Lidmaatschappen.calculateStatus(field("Einde Calculation"));` |
| `Status Kleur` | JavaScript *(Hidden)* | `Yes` | `Lidmaatschappen.calculateStatusKleur(field("Status"));` |

### Gedrag & randgevallen

- **`Type`:** `Familie` bij meer dan 1 gekoppeld lid in `Lid/Leden`, `Individueel` bij exact 1 gekoppeld lid, en `""` wanneer nog geen lid gekoppeld is (Rhino-veilig voor Java `Entry[]`). Zet **Execute script in real time** op **`Yes`** zodat `Type` meteen bijwerkt na `Entry.link()` vanuit de wizard én wanneer later gezinsleden worden toegevoegd.
- **`Einde Calculation`:** Berekent de **laatste vrijdag van maand `Start + 11 maanden`** (`23:59:59.999`), exact overeenkomend met de oorspronkelijke Moment.js-berekening zonder `moment.min.js`-afhankelijkheid.
- **`Einde`:** Formatteert `Einde Calculation` als `dddd, DD MMMM YYYY` (bv. `Friday, 26 November 2027`).
- **`Status`:** Vergelijkt op kalenderdagniveau (`geldig` t.e.m. de laatste vrijdag zelf, `vervallen` vanaf de dag erna). Zet **Execute script in real time** op **`Yes`** zodat verlopen lidmaatschappen automatisch bijwerken.
- **`Status Kleur`:** `green` bij `geldig`, `red` bij `vervallen`. Zet **Execute script in real time** op **`Yes`** zodat de kleur meebeweegt wanneer het real-time veld `Status` naar `vervallen` omslaat.
- **`Lidmaatschappen.calculateBedrag(field("Type"), { individueel: 12, familie: 18 })`:** Pure helper voor het berekenen van het tarief (`Lidgeld`), gebruikt door de `Check-in` wizard bij het aanmaken van nieuwe of verlengde lidmaatschappen.

---

## 3. Volledig Memento-schema (`Lidmaatschappen`)

| Veldnaam | Memento Veldtype | Rol / Beschrijving |
| --- | --- | --- |
| `Lid/Leden` | Link to entry → `Leden` | **Name** — 1 persoon (`Individueel`) of meerdere personen (`Familie`) |
| `Type` | JavaScript | **Description** — `Individueel` of `Familie` via `Lidmaatschappen.determineType(...)` |
| `Lidgeld` | Currency | **Description** — Gesnapshot lidmaatschapsbedrag (geschreven door de wizard of handmatig) |
| `Start` | Date | Startdatum van het lidmaatschap |
| `Einde Calculation` | JavaScript | **Hidden** — Einddatum (`Date`, laatste vrijdag van maand `Start + 11`) via `Lidmaatschappen.calculateEinde(...)` |
| `Status` | JavaScript | **Status** — `geldig` of `vervallen` via `Lidmaatschappen.calculateStatus(...)` |
| `Status Kleur` | JavaScript | **Hidden** — `green` of `red` via `Lidmaatschappen.calculateStatusKleur(...)` |
| `Einde` | JavaScript | **Status** — Leesbare einddatum via `Lidmaatschappen.formatEinde(...)` |
