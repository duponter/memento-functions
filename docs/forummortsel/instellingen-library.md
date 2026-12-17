# Instellingen Library — Specificatie (Fase 2)

> **Status:** Planned (Phase 2 — blocked on Phase 1)
> **Domain Context:** Zie [`docs/forummortsel/glossary.md`](glossary.md).
> **Gerelateerde spec:** [`docs/forummortsel/aanwezigheid-wizard.md`](aanwezigheid-wizard.md).
> **Target Platforms:** Memento Database op **Android phone** en **iOS** (100% offline werking + Memento Cloud sync).

---

## 1. Prerequisites (Verplicht vóór implementatie)

1. **Fase 1 afgerond:** De bestaande Memento-functies zijn geïntegreerd in `functions/forummortsel/*.js` (met gefixte bugs en groene `./test.sh`), en accepteren tarieven en rekeninggegevens reeds als expliciete **plain parameterobjecten** (zonder hardcoded bedragen of IBAN in de publieke repo).
2. **Exacte veldnamen van bestaande libraries gedocumenteerd** (met name op `Aanwezigheden` en `Uitleningen` voor het opslaan van berekende bedragen).

---

## 2. Doel & Fasering

Deze spec beschrijft de introductie van een **6e Memento Library (`Instellingen`)** binnen de groep `forummortsel` om **tarieven** en **SEPA-rekeninggegevens** centraal, privé en historisch veilig te beheren.

### Waarom een 2-fasen aanpak?

- **Fase 1 (integratie bestaande functies — aparte taak):**
  - De huidige 5 libraries blijven ongewijzigd.
  - Bestaande JavaScript Fields roepen de pure functies in `functions/forummortsel/*.js` aan met inline parameterobjecten (`tarieven`, `rekening`).
- **Fase 2 (deze spec, samen met de `Aanwezigheid Wizard`):**
  - Vervangt verspreide inline waarden door één centrale, datum-geversioneerde Memento-library **`Instellingen`** (gesynchroniseerd via Memento Cloud tussen Android en iOS, en buiten de publieke GitHub-repo).
  - Alle bestaande pure functies uit Fase 1 blijven **ongewijzigd bruikbaar** omdat ze dezelfde plain parameterobjecten verwachten.

---

## 3. Voorgesteld Memento-schema: `Instellingen`

**Granulariteit:** `1 entry = 1 geldigheidsperiode` voor tarieven en betaalgegevens.

Bij een tarief- of rekeningwijziging (bv. per nieuw kalenderjaar) wordt een **nieuwe entry** aangemaakt met een nieuwe `Geldig vanaf`-datum; eerdere entries blijven bewaard voor historische raadpleging.

| Veldnaam *(voorstel)* | Memento Veldtype | Verplicht | Beschrijving |
| --- | --- | --- | --- |
| `Geldig vanaf` | Date | Ja | Eerste datum waarop deze tarieven en rekeninggegevens actief zijn |
| `Avondbijdrage nieuw` | Currency | Ja | Toegangsprijs clubavond voor een nieuwe bezoeker (eerste deelname; standaard 0) |
| `Avondbijdrage jaarlid` | Currency | Ja | Toegangsprijs clubavond voor een actief jaarlid |
| `Avondbijdrage bezoeker` | Currency | Ja | Toegangsprijs clubavond voor een bezoeker (niet-jaarlid, niet 1e bezoek) |
| `Lidmaatschap individueel` | Currency | Ja | Prijs individueel jaarlidmaatschap |
| `Lidmaatschap familie` | Currency | Ja | Prijs familielidmaatschap |
| `Uitleenkost per maand` | Currency | Ja | Uitleenprijs per spel per uitleenperiode (kalendermaand) |
| `IBAN` | Text | Ja | Rekeningnummer voor SEPA-overschrijvingen |
| `Rekeninghouder` | Text | Ja | Naam begunstigde op de SEPA-overschrijving |
| `BIC` | Text | Nee | Optionele BIC-code voor EPC069-12 SEPA QR |

*(Exacte definitieve veldnamen mogen bij creatie in Memento licht afwijken, maar moeten dan expliciet in deze spec en de mapping-helper vastgelegd worden.)*

---

## 4. Parametercontract & Pure Functies (`functions/forummortsel/instellingen.js`)

### Gedeeld plain-object contract (Fase 1 & Fase 2)

Alle functies onder `functions/forummortsel/*.js` blijven onafhankelijk van de `Instellingen`-library door plain ES5-objecten te accepteren:

```js
// tarieven
{
  nieuw: 0,
  jaarlid: 0,
  bezoeker: 2,
  individueel: 12,
  familie: 18,
  uitlening: 1
}

// rekening
{
  iban: "BE...",
  houder: "Forum Mortsel",
  bic: ""
}
```

### Pure helpers in `functions/forummortsel/instellingen.js` (`Instellingen`)

Volg strikt de regels uit [`AGENTS.md`](../../AGENTS.md) (strict ES5, pure functions, geen bare Memento globals, geen hardcoded tarieven of IBAN):

- **`Instellingen.fromEntry(entryObj)`** *(Requires: none of `moment.min.js` indien datumconversie gebruikt wordt)*:
  - Leest een doorgegeven Memento `Entry`-object uit `Instellingen` via `entryObj.field(...)`.
  - Retourneert een genormaliseerd configuratieobject `{ geldigVanaf, tarieven: { nieuw, jaarlid, bezoeker, individueel, familie, uitlening }, rekening: { iban, houder, bic } }`, of `null` bij ontbrekende/ongeldige input.
- **`Instellingen.activeForDate(entries, targetDate)`** *(Requires: `moment.min.js`)*:
  - Ontvangt een array van `Instellingen`-entries (of reeds gemapte config-objecten) en een `clubavondDatum`.
  - Selecteert op kalenderdagniveau de meest recente geldige configuratie met `geldigVanaf <= targetDate`.
  - Retourneert het gemapte configuratieobject of `null` als er geen geldige configuratie gevonden wordt.

---

## 5. Gebruik in Memento (Wizard / Actions / Triggers)

### Ophalen van actieve configuratie

In de `Aanwezigheid Wizard` (of andere Actions/Triggers) wordt de actieve configuratie voor `clubavondDatum` rechtstreeks opgevraagd via een gefilterde query:

```js
var instellingenLib = libByName("Instellingen");
var matches = instellingenLib.entries({
  where: { "Geldig vanaf": { $lte: clubavondDatum } },
  sort: [{ field: "Geldig vanaf", desc: true }],
  limit: 1
});
var config = matches.length > 0 ? Instellingen.fromEntry(matches[0]) : null;
```

- Indien `config === null`: toon een duidelijke foutmelding via `message(...)` en breek de actie veilig af (geen database-writes).
- Geef `config.tarieven` en `config.rekening` rechtstreeks door aan de pure functies in `Aanwezigheden`, `Lidmaatschappen` en `Uitleningen`.

### Snapshot-principe voor historische onveranderlijkheid

- **Kosten worden gesnapshot bij aanmaak:** De Wizard / Trigger berekent de eurobedragen (avondbijdrage, lidmaatschapskost, uitleenkost, totaal) met `config.tarieven` voor `clubavondDatum` en schrijft die als concrete **Currency**-waarden weg op `Aanwezigheden` en `Uitleningen`.
- **Voordelen:**
  - Historische 2026-entries veranderen nooit meer wanneer er in 2027 een nieuwe `Instellingen`-entry wordt toegevoegd.
  - Handmatige uitzonderingen/kortingen op een individuele clubavond blijven achteraf mogelijk op het Currency-veld.
  - Bestaande JavaScript Fields die nog enkel op eigen velden werken (bv. totaal = som van de 3 gesnapshote bedragen, of SEPA QR indien rekeninggegevens apart zijn opgeslagen/meegegeven) hoeven geen `libByName()` aan te roepen.

### Vereiste Memento-permissies

- Voeg **Library Access** voor `Instellingen` toe op elk toestel (Android & iOS) voor scripts/Actions die deze library lezen.
- Enkel de beheerder hoeft entries in `Instellingen` aan te maken of aan te passen.

---

## 6. Acceptatiecriteria (voor implementerende agent)

- [ ] Fase 1 (integratie bestaande functies + plain parameterobjecten) is eerst afgerond.
- [ ] `functions/forummortsel/instellingen.js` implementeert het namespace-object `Instellingen` in strict ES5 zonder hardcoded tarieven, rekeningnummers of bare Memento globals.
- [ ] `tests/forummortsel/instellingen.test.js` dekt alle paden af (exacte grensdatum `geldigVanaf == clubavondDatum`, meerdere versies door elkaar gesorteerd, datum vóór vroegste configuratie → `null`, ontbrekende optionele `BIC`, `null`/lege inputs) en `./test.sh` slaagt inclusief `tests/memento-compat.test.js`.
- [ ] Documentatie voor de Memento-library `Instellingen` (velden, permissies en voorbeeldquery) is afgestemd op `docs/forummortsel/aanwezigheid-wizard.md`.
- [ ] `docs/forummortsel/glossary.md` wordt bij implementatie van Fase 2 bijgewerkt zodat de 6e library `Instellingen` daar opgenomen is.
