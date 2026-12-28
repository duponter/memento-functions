# Uitleningen — Memento Configuratie & Triggers

> **Domain Context:** Zie [`docs/forummortsel/glossary.md`](glossary.md).
> **Library:** [`functions/forummortsel/uitleningen.js`](../../functions/forummortsel/uitleningen.js) (`Requires: utils.js, forummortsel/leden.js` — `moment.min.js` is niet nodig).

---

## 1. Vereiste Memento-instellingen

In de library **`Uitleningen`** (onder **Scripts**):

1. **JavaScript Libraries → Repositories:**
   - Voeg `https://github.com/duponter/memento-functions/functions` toe en selecteer **`utils.js`**.
   - Voeg `https://github.com/duponter/memento-functions/functions/forummortsel` toe en selecteer **`leden.js`** en **`uitleningen.js`**.
   - `moment.min.js` hoeft **niet** aangevinkt te worden.

---

## 2. Trigger: Updating an entry in the list

Synchroniseert de velden **`In`** (datum van terugbrenging) en **`Teruggebracht`** (`Ja`/`Nee`) wanneer **`Teruggebracht`** rechtstreeks vanuit de lijstweergave wordt gewijzigd:

- **`In` is leeg en `Teruggebracht` wordt `Ja`:** zet `In` automatisch op vandaag en toont een melding.
- **`In` is al ingevuld en `Teruggebracht` wordt `Nee`:** zet `Teruggebracht` terug op `Ja` en vraagt om bij het ongedaan maken ook `In` expliciet leeg te maken.

```js
var result = Uitleningen.switchTeruggebracht(
  entry().field("In"),
  entry().field("Teruggebracht")
);

if (result.changed) {
  message(result.message);
  entry().set(result.field, result.value);
}
```

---

## 3. Gebruikte Memento-velden

| Library | Veldnaam | Gebruik |
| --- | --- | --- |
| `Uitleningen` | `Jaarlid` | Link to Entry → `Leden` |
| `Uitleningen` | `Spel` | Link to Entry → `Collectie` |
| `Uitleningen` | `Uit` | Uitleendatum |
| `Uitleningen` | `In` | Datum van terugbrenging (automatisch gezet op vandaag via lijst-trigger) |
| `Uitleningen` | `Teruggebracht` | Keuzelijst: `Ja`, `Nee` (gesynchroniseerd met `In` via lijst-trigger) |
| `Collectie` | `Title` | Speltitel voor overzicht uitleningen |
