# Lidmaatschappen — Memento Configuratie & Velden

> **Domain Context:** Zie [`docs/forummortsel/glossary.md`](glossary.md).
> **Library:** [`functions/forummortsel/lidmaatschappen.js`](../../functions/forummortsel/lidmaatschappen.js) (`Requires: utils.js` — `moment.min.js` is niet nodig).
> **Fase 2 (Instellingen):** Zie [`docs/forummortsel/instellingen-library.md`](instellingen-library.md) om `tarieven` later centraal uit `Instellingen` te lezen.

---

## 1. Vereiste Memento-instellingen

In de library **`Lidmaatschappen`** (bij de instellingen van het **JavaScript Field**):

1. **JavaScript Libraries → Repositories:**
   - Voeg `https://github.com/duponter/memento-functions/functions` toe en selecteer **`utils.js`**.
   - Voeg `https://github.com/duponter/memento-functions/functions/forummortsel` toe en selecteer **`lidmaatschappen.js`**.
   - `moment.min.js` hoeft **niet** aangevinkt te worden.

---

## 2. JavaScript Field: Bedrag

Vervangt de oorspronkelijke Calculation-expressie (`=#{type}=='Individueel' ? 12.00 : 18.00` op *Create/Update/View*) door een **JavaScript Field**:

- **Execute script in real time:** `No` — bestaande historische entries herberekenen niet meer bij weergave (*View*) wanneer tarieven later wijzigen.
- **Expliciete type-mapping met veilige fallback:** `Individueel` gebruikt `tarieven.individueel`, `Familie` gebruikt `tarieven.familie`, en een leeg of onbekend `type` geeft `0` terug (in plaats van stilzwijgend het familietarief aan te rekenen).

```js
Lidmaatschappen.calculateBedrag(field("type"), { individueel: 12, familie: 18 });
```

---

## 3. Gebruikte Memento-velden

| Library | Veldnaam | Gebruik |
| --- | --- | --- |
| `Lidmaatschappen` | `type` | Keuzelijst: `Individueel`, `Familie` |
| `Lidmaatschappen` | *(JavaScript Field)* | Berekend lidmaatschapsbedrag via `Lidmaatschappen.calculateBedrag(...)` (`Execute script in real time: No`) |
