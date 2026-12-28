# Aanwezigheid Wizard — Specificatie & Memento Setup Guide

> **Status:** Implemented (v1 — Fase 1 inline `tarieven`/`rekening`; Fase 2 `Instellingen` & Stap 4 nieuwe uitleningen uitgesteld)
> **Domain Context:** Zie [`docs/forummortsel/glossary.md`](glossary.md) voor alle begrippen, libraries en business rules.
> **Configuratie (Fase 2 — uitgesteld):** Zie [`docs/forummortsel/instellingen-library.md`](instellingen-library.md) voor de geplande 6e library `Instellingen`.
> **Target Platforms:** Memento Database op **Windows Desktop**, **Android phone** en **iOS** (100% offline werking vereist).

---

## 1. Prerequisites (Afgerond)

1. ~~**Bestaande functies integreren:**~~ Afgerond in `functions/utils.js`, `functions/sepa-qr.js` en `functions/forummortsel/*.js` (strict ES5, pure functions, geen `moment.min.js` nodig).
2. ~~**Bestaande bugs oplossen & Rhino `Entry[]`-compatibiliteit:**~~ Afgerond en afgedekt met regressietests (`./test.sh`).
3. ~~**Exacte Memento-schema's vastgelegd:**~~ Geverifieerd voor `Leden`, `Lidmaatschappen` (`docs/forummortsel/lidmaatschappen.md`), `Uitleningen` (`docs/forummortsel/uitleningen.md`) en `Aanwezigheden` (`docs/forummortsel/aanwezigheden.md`).
4. ~~**Android + iOS + Desktop UI smoke test:**~~ Afgerond (december 2026) — zie [Sectie 6](#6-platformverificatie-windows-desktop-android--ios).

---

## 2. Doel & Cross-Platform Architectuur

Een snelle, foutbestendige **check-in wizard** voor clubavonden van Forum Mortsel, zodat een vrijwilliger op **Windows Desktop, Android of iOS** (100% offline) in enkele tikken een bezoeker of jaarlid kan inchecken.

### Gekozen architectuur: `Entries in List` Action (`Check-in`) met native `arg()` op `Leden`

- **Startpunt in `Leden`:** Gebruik Memento's ingebouwde zoekbalk in `Leden` (of `+` voor een nieuwe bezoeker) en tik direct op de rij-actie **`Check-in`** (op iOS weergegeven als `▶`).
- **Invoer & annulering via native Action Arguments (`arg()`):**
  - Memento toont vóór uitvoering het native argumentenformulier met **Annuleer / OK** op alle 3 platformen (gegarandeerd nul database-schrijfacties bij Annuleer).
  - **Geen `ui()`, `dialog().view()`, `.negativeButton()`, `.neutralButton()` of `.autoDismiss()`** — deze zijn `undefined` op iOS.
- **3 compacte Action Arguments:**
  1. **`Datum`** (`Date`, standaard vandaag) — clubavonddatum (historisch datumvast).
  2. **`Hoedanigheid`** (`Single-choice List`, standaard `Automatisch`) — auto-detecteert `Jaarlid` / `Eerste deelname` / `Eénmalig`, maar is met 1 tik overschrijfbaar (`Eerste deelname`, `Eénmalig`, `Jaarlid`, `Nieuw jaarlid`, `Nieuw jaarlid - familie`).
  3. **`Alle uitleningen terug`** (`Boolean` / checkbox, standaard `false`) — zet in 1 tik alle openstaande uitleningen van dit `Lid` op teruggebracht (`In = Datum`, `Teruggebracht = "Ja"`).
     - *Platformbeperking:* Memento's native Action Arguments zijn statisch en kunnen niet dynamisch verborgen worden wanneer een `Lid` geen openstaande uitleningen heeft; indien er geen openstaande uitleningen zijn is de optie een veilige no-op.
     - *Instructie gedeeltelijke terugbrenging:* Brengt een jaarlid slechts een deel van de geleende spellen terug? Zet de individuele teruggebrachte spellen **eerst** op `Teruggebracht = Ja` in `Uitleningen` (via de bestaande lijst-trigger), en voer daarna `Check-in` uit met `Alle uitleningen terug` **uitgevinkt** — de wizard telt automatisch alle spellen mee die op de clubavonddatum teruggebracht zijn.
- **Dubbele check-in bescherming:** Wanneer het `Lid` al een `Aanwezigheid` heeft op dezelfde `Datum`, maakt de wizard geen duplicaat aan en opent (op Desktop/Android) het bestaande record.
- **100% offline overzicht & SEPA QR:** Na het aanmaken van de records toont de wizard het volledige kostenoverzicht en totaalbedrag via het iOS-veilige 1-knops dialoog (`dialog().title().text().positiveButton().show()`):
  - **Windows Desktop & Android:** `OK` roept `aanwezigheid.show()` aan en opent direct de nieuwe `Aanwezigheid` met het offline **SEPA QR Barcode-veld**.
  - **iOS:** `entry.show()` is een no-op; de vrijwilliger leest het volledige overzicht en totaalbedrag in het dialoog en opent daarna de nieuwste `Aanwezigheid` (bovenaan in `Aanwezigheden` of via de gekoppelde entries op het `Lid`) voor de offline SEPA QR-code.

---

## 3. Vastgelegde Business Rules & Beslissingen (v1)

| Onderwerp | Vastgelegde regel in v1 |
| --- | --- |
| **`Eerste deelname` detectie** | Automatisch wanneer het `Lid` **0 eerdere `Aanwezigheden`** heeft met `Datum < clubavondDatum` en geen actief lidmaatschap op `clubavondDatum`. Altijd **overschrijfbaar** via het `Hoedanigheid`-argument. |
| **Geldigheid `Lidmaatschap`** | Van `Start` t.e.m. de **laatste vrijdag van maand `Start + 11 maanden`** (`Lidmaatschappen.calculateEinde`), geëvalueerd op `clubavondDatum` (historisch datumvast). |
| **Verlengen vs. nieuw `Lidmaatschap`** | Bij `Nieuw jaarlid` of `Nieuw jaarlid - familie` wordt een nieuwe entry in `Lidmaatschappen` aangemaakt met `Start` + `Lidgeld` en gekoppelde `Lid/Leden`. Is er al een actief (of toekomstig) lidmaatschap dat eindigt in maand *E* (`>= clubavondDatum`), dan start de nieuwe periode aansluitend op de **1e van maand *E + 1*** (+1 jaar aansluitend op de huidige einddatum, met behoud van `Lidgeld`-historiek). |
| **`Familie`-lidmaatschap & gezinsleden** | Memento Action Arguments ondersteunen geen `Link to entry`-picker. Bij een **verlenging** van een actief familielidmaatschap neemt de wizard automatisch alle bestaande `Lid/Leden` over. Bij een **nieuw** familielidmaatschap koppelt de wizard het ingecheckte `Lid` en toont het overzichtsdialoog een expliciete herinnering om de overige gezinsleden direct daarna toe te voegen in `Lidmaatschappen`. |
| **Teruggebrachte spellen (`Uitleningen`)** | Terugbrengen en afrekenen van uitleningen gebeurt **onvoorwaardelijk** (ongeacht `Hoedanigheid`); enkel het maken van *nieuwe* uitleningen vereist een actief lidmaatschap. Individuele/gedeeltelijke terugbrengingen gebeuren vóór check-in via de bestaande `Teruggebracht`-trigger in `Uitleningen`; voor "alles terug" zet het `Alle uitleningen terug`-vinkje alle open uitleningen op `In = Datum` en `Teruggebracht = "Ja"`. |
| **Uitgesteld naar v2** | Fase 2 (`Instellingen`-library) en Stap 4 (nieuwe spellen uitlenen vanuit de wizard) zijn bewust uitgesteld; tarieven & rekening blijven in v1 inline in het Action-script en nieuwe uitleningen blijven via Memento's native picker in `Uitleningen`. |

---

## 4. Pure ES5 Functies in deze Repo

Alle business logic staat in strict ES5 pure functions (zonder `moment.min.js`, zonder bare Memento globals, zonder hardcoded tarieven of IBAN):

- **`functions/forummortsel/leden.js` (`Leden`):**
  - `Leden.isSame(lidA, lidB)` — identiteitsvergelijking op `id` of genormaliseerde `Voornaam` + `Naam`.
  - `Leden.fullName(lid)` — veilige opmaak van `"Voornaam Naam"`.
- **`functions/forummortsel/lidmaatschappen.js` (`Lidmaatschappen`):**
  - Geëxternaliseerde JS-velden: `determineType`, `calculateBedrag`, `calculateEinde`, `formatEinde`, `calculateStatus`, `calculateStatusKleur`.
  - Wizard-logica: `findActiveForLid`, `isActiveForLid`, `buildRenewalPayload`.
- **`functions/forummortsel/uitleningen.js` (`Uitleningen`):**
  - `filterForLid`, `filterOpenForLid`, `calculatePeriode`, `calculateBedrag`, `formatSpelLines`, `formatUitgeleendeSpellen`, `switchTeruggebracht`.
- **`functions/forummortsel/aanwezigheden.js` (`Aanwezigheden`):**
  - `bijdrageForHoedanigheid`, `normalizeUitleningenBedrag`, `createBetalingQR`, `calculateReadOnlyFields`.
  - Wizard-logica: `findForLidOnDate`, `hasPriorAanwezigheid`, `resolveHoedanigheid`, `planCheckIn`.

---

## 5. Memento Setup Guide (`Check-in` Action op `Leden`)

### Stap A — Maak de Action aan op `Leden`

1. Open library **`Leden`** → **Scripts** → **`+`** → **Action**.
2. **Name:** `Check-in`
3. **Place of action:** **`Entries in List`** *(werkt op Desktop, Android en iOS; op iOS toont Memento een standaard `▶`-icoon)*.

### Stap B — Configureer de Action Arguments (tab **Arguments**)

Voeg deze 3 argumenten toe in exact deze volgorde (let op exacte spelling/hoofdletters):

| Argument Name | Type | Default | Opties / Opmerking |
| --- | --- | --- | --- |
| `Datum` | **Date** | *(Current date / Today)* | Clubavonddatum; standaard vandaag |
| `Hoedanigheid` | **Single-choice List** | `Automatisch` | Waarden: `Automatisch`, `Eerste deelname`, `Eénmalig`, `Jaarlid`, `Nieuw jaarlid`, `Nieuw jaarlid - familie` |
| `Alle uitleningen terug` | **Boolean** *(Checkbox)* | `false` *(uitgevinkt)* | Zet alle openstaande uitleningen van dit lid op teruggebracht op `Datum`. Voor losse/gedeeltelijke terugbrengingen: vink eerst `Teruggebracht` aan in `Uitleningen` en laat dit uitgevinkt. |

### Stap C — Koppel JavaScript Libraries (tab **JavaScript Libraries → Repositories**)

1. Repository **`https://github.com/duponter/memento-functions/functions`**:
   - Selecteer **`utils.js`** en **`sepa-qr.js`**.
2. Repository **`https://github.com/duponter/memento-functions/functions/forummortsel`**:
   - Selecteer **`leden.js`**, **`lidmaatschappen.js`**, **`uitleningen.js`** en **`aanwezigheden.js`**.
3. **`moment.min.js`:** **niet** nodig (mag uitgevinkt blijven).

### Stap D — Stel Permissies in (tab **Permissions**)

- **Library Access (lezen & schrijven):**
  - **`Aanwezigheden`**
  - **`Lidmaatschappen`**
  - **`Uitleningen`**
  - **`Collectie`** *(nodig om `Spel → Title` te lezen voor het uitleningenoverzicht)*
- **Network permission:** **Niet** inschakelen (100% offline).

> **Belangrijk:** Controleer Library Access-permissies op **elk toestel** (Windows Desktop, Android, iOS) na het synchroniseren via Memento Cloud.

### Stap E — Plak het dunne Action-script

Vervang `<Naam rekeninghouder>` en `<BE IBAN>` in Memento door de echte clubgegevens (committeer deze nooit in de publieke GitHub-repo):

```js
var tarieven = { nieuw: 0, jaarlid: 0, bezoeker: 2, individueel: 12, familie: 18, uitlening: 1 };
var rekening = { houder: "<Naam rekeninghouder>", iban: "<BE IBAN>", bic: "" };

var lid = entry();
var aanwezighedenLib = libByName("Aanwezigheden");
var lidmaatschappenLib = libByName("Lidmaatschappen");
var uitleningenLib = libByName("Uitleningen");

var plan = Aanwezigheden.planCheckIn(lid, arg("Datum"), {
  hoedanigheid: arg("Hoedanigheid"),
  alleUitleningenTerug: arg("Alle uitleningen terug"),
  aanwezighedenEntries: aanwezighedenLib.entries(),
  lidmaatschappenEntries: lidmaatschappenLib.entries(),
  uitleningenEntries: uitleningenLib.entries(),
  tarieven: tarieven,
  rekening: rekening
});

if (!plan.ok) {
  dialog()
    .title("Check-in overgeslagen")
    .text(plan.error)
    .positiveButton("OK", function () {
      if (plan.existingEntry) {
        plan.existingEntry.show();
      }
    })
    .show();
} else {
  for (var i = 0; i < plan.uitleningenToReturn.length; i++) {
    plan.uitleningenToReturn[i].set("In", plan.datum);
    plan.uitleningenToReturn[i].set("Teruggebracht", "Ja");
  }

  if (plan.lidmaatschap) {
    var nieuwLidmaatschap = lidmaatschappenLib.create({
      "Start": plan.lidmaatschap.start,
      "Lidgeld": plan.lidmaatschap.lidgeld
    });
    for (var j = 0; j < plan.lidmaatschap.leden.length; j++) {
      nieuwLidmaatschap.link("Lid/Leden", plan.lidmaatschap.leden[j]);
    }
  }

  var aanwezigheid = aanwezighedenLib.create({
    "Datum": plan.aanwezigheid.datum,
    "Beschrijving": plan.aanwezigheid.beschrijving,
    "Hoedanigheid": plan.aanwezigheid.hoedanigheid,
    "Bijdrage": plan.aanwezigheid.bijdrage,
    "Uitleningen": plan.aanwezigheid.uitleningen,
    "Totaal": plan.aanwezigheid.totaal,
    "Betaling": plan.aanwezigheid.betaling,
    "Uitgeleende spellen": plan.aanwezigheid.uitgeleendeSpellen
  });
  aanwezigheid.link("Lid", lid);

  dialog()
    .title(plan.summaryTitle)
    .text(plan.summaryText)
    .positiveButton("OK", function () {
      aanwezigheid.show();
    })
    .show();
}
```

### Vrijwilligersinstructie (kort, voor aan de kassa)

1. **Gedeeltelijke uitleningen terugbrengen:** Brengt een jaarlid bv. 1 van 2 geleende spellen terug? Open eerst **`Uitleningen`**, zet enkel dat spel op **`Teruggebracht = Ja`**, en start daarna de `Check-in` op het `Lid` met `Alle uitleningen terug` **uitgevinkt**.
2. **Alle uitleningen terugbrengen:** Vink tijdens `Check-in` gewoon **`Alle uitleningen terug`** aan.
3. **Nieuw familielidmaatschap:** Kies `Nieuw jaarlid - familie` tijdens `Check-in`, en voeg direct daarna in **`Lidmaatschappen`** de overige gezinsleden toe op het veld `Lid/Leden` (bij verlenging van een bestaand actief familielidmaatschap gebeurt dit al automatisch).
4. **Offline SEPA QR tonen:** Op **Android** opent de nieuwe `Aanwezigheid` met QR-code automatisch na tikken op `OK`. Op **iOS** open je na `OK` de nieuwste `Aanwezigheid` bovenaan in `Aanwezigheden` (of via de gekoppelde entries op het `Lid`).

---

## 6. Platformverificatie (Windows Desktop, Android & iOS)

### Geverifieerde resultaten (smoke tests december 2026)

| Mogelijkheid / API | Windows Desktop | Android | iOS |
| :--- | :---: | :---: | :---: |
| `Entries in List` Action op `Leden` | ✅ Werkt (eigen icoon) | ✅ Werkt (eigen icoon) | ✅ Werkt *(standaard `▶`-icoon)* |
| Native Action Arguments (`arg()`) | ✅ Werkt | ✅ Werkt | ✅ Werkt |
| `libByName()` & `message()` | ✅ Werkt | ✅ Werkt | ✅ Werkt |
| `ui()` (custom layouts, `checkbox`, `choiceBox`) | ✅ Werkt | ✅ Werkt | ❌ `undefined` (`ReferenceError`) |
| `dialog().title().text().positiveButton().show()` | ✅ Werkt | ✅ Werkt | ✅ Werkt *(enige beschikbare methodes)* |
| `dialog().negativeButton()` / `.neutralButton()` / `.view()` / `.autoDismiss()` | ✅ Werkt | ✅ Werkt | ❌ `undefined` (`TypeError`) |
| `entry.show()` (top-level en in `positiveButton`) | ✅ Opent entry | ✅ Opent entry | ❌ No-op (navigeert niet) |

---

## 7. 4-Toestellen Uitrol- & Verificatieplan

### Stap 1 — macOS (Code & Tests)
- [ ] Merge/push branch `feat/aanwezigheid-wizard` naar GitHub `main` (zodat Memento de nieuwste `functions/**/*.js` kan binnenhalen via GitHub Repositories).
- [ ] Bevestig dat `./test.sh` lokaal 100% groen is (inclusief `tests/memento-compat.test.js`).

### Stap 2 — Windows PC (Memento Desktop & Cloud Sync)
- [ ] **Werk GitHub-libraries bij** in Memento Desktop (refresh repositories `functions` en `functions/forummortsel`).
- [ ] **Optioneel maar aanbevolen (`Lidmaatschappen` JS-velden externaliseren):** vervang de 5 inline expressies (`Type`, `Einde Calculation`, `Einde`, `Status`, `Status Kleur`) door de 1-lijn calls uit [`docs/forummortsel/lidmaatschappen.md`](lidmaatschappen.md) (met `Execute script in real time: Yes` op `Type`, `Status` en `Status Kleur`) en vink `moment.min.js` uit. Controleer bij 2 bestaande lidmaatschappen (1 actief, 1 vervallen) dat `Type`, `Einde`, `Status` en `Status Kleur` identiek blijven.
- [ ] **Configureer Action `Check-in` op `Leden`** volgens [Sectie 5](#5-memento-setup-guide-check-in-action-op-leden) (Arguments, 6 GitHub JS-libraries, Library Access voor `Aanwezigheden`, `Lidmaatschappen`, `Uitleningen`, `Collectie`, en echte `rekening`-gegevens).
- [ ] **Snelle desktop-test op een test-`Lid`:**
  1. Start `Check-in` → klik **Annuleer** → controleer dat er géén `Aanwezigheid` is aangemaakt.
  2. Start `Check-in` (`Automatisch`) → bevestig overzichtsdialoog → bevestig dat `aanwezigheid.show()` de nieuwe entry + SEPA QR opent.
  3. Start `Check-in` opnieuw op dezelfde datum → bevestig melding *"is al ingecheckt op ..."* (geen duplicaat).
  4. Verwijder de test-entries en **synchroniseer via Memento Cloud**.

### Stap 3 — Android-telefoon (Volledige offline verificatie)
- [ ] Synchroniseer Memento Cloud en ververs de GitHub JS-libraries op Android.
- [ ] Controleer **Permissions → Library Access** op `Leden → Check-in` (`Aanwezigheden`, `Lidmaatschappen`, `Uitleningen`, `Collectie`).
- [ ] **Schakel vliegtuigmodus in (100% offline)** en test op testdata:
  1. **Nieuwe bezoeker (0 eerdere aanwezigheden):** `Automatisch` → `Eerste deelname` (`EUR 0,00`, geen QR).
  2. **Override op 1e bezoek:** verwijder test-aanwezigheid, kies `Eénmalig` → `EUR 2,00`, `OK` opent direct de nieuwe `Aanwezigheid` met scanbare SEPA QR-code (test scannen met bank-app!).
  3. **Actief jaarlid + 1 spel vooraf op `Teruggebracht = Ja` + 1 open spel:** `Alle uitleningen terug = false` → rekent enkel het vooraf teruggebrachte spel aan en toont herinnering voor het nog openstaande spel.
  4. **Actief jaarlid + `Alle uitleningen terug = true`:** zet alle open spellen op `In = Datum` & `Teruggebracht = Ja`, berekent totaal en SEPA QR.
  5. **Verlenging actief `Familie`-lidmaatschap:** kies `Nieuw jaarlid - familie` → maakt aansluitend nieuw `Lidmaatschap` aan vanaf 1e van maand *E + 1* met alle bestaande gezinsleden behouden, `Type = Familie` en `Lidgeld = 18`.
  6. **Nieuw `Familie`-lidmaatschap (zonder actief lidmaatschap):** toont de herinnering om overige gezinsleden toe te voegen in `Lidmaatschappen`, en bij het koppelen van een 2e gezinslid springt `Type` automatisch van `Individueel` naar `Familie`.
- [ ] Ruim alle test-entries op en synchroniseer.

### Stap 4 — iPhone van vriend (1-pass verificatiechecklist, ~5 min)

Voer deze korte checklist éénmaal uit na Memento Cloud-sync op iOS:

1. **Sync & Permissies:** Synchroniseer Memento Cloud, ververs de GitHub JS-libraries (indien nodig), en controleer op `Leden` → Scripts → `Check-in` dat Library Access aan staat voor `Aanwezigheden`, `Lidmaatschappen`, `Uitleningen` en `Collectie`.
2. **Vliegtuigmodus aan (offline test):**
   - [ ] Open `Leden` → zoek een test-lid → tik op het `▶`-icoon op de rij.
   - [ ] **Test Annuleer:** Tik **Annuleer** in het argumentenformulier → geen foutmelding, geen nieuwe `Aanwezigheid`.
   - [ ] **Test Check-in (`Eénmalig` of `Nieuw jaarlid`):** Tik op `▶`, kies `Eénmalig`, tik **OK** → 1-knops overzichtsdialoog verschijnt zonder foutmelding met `EUR 2,00` en de iOS-instructie.
   - [ ] **Test Offline SEPA QR:** Tik **OK** in het dialoog → open `Aanwezigheden` (nieuwste entry bovenaan) → controleer dat `Bijdrage`, `Totaal` (`2,00`) en de **SEPA QR Barcode** zichtbaar en scanbaar zijn.
   - [ ] **Test Dubbele check-in:** Tik opnieuw op `▶` op hetzelfde test-lid voor dezelfde datum → dialoog meldt *"is al ingecheckt op ..."*, geen duplicaat aangemaakt.
3. **Opruimen:** Verwijder de test-`Aanwezigheid` en zet vliegtuigmodus weer uit.
