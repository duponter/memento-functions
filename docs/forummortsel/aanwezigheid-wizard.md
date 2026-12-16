# Aanwezigheid Wizard — Specificatie

> **Status:** Planned (Blocked on prerequisites)
> **Domain Context:** Zie [`docs/forummortsel/glossary.md`](glossary.md) voor alle begrippen, libraries en business rules.
> **Configuratie (Fase 2):** Zie [`docs/forummortsel/instellingen-library.md`](instellingen-library.md) voor de 6e library `Instellingen` (datum-geversioneerde tarieven & SEPA-rekeninggegevens).
> **Target Platforms:** Memento Database op **Android phone** en **iOS** (100% offline werking vereist).

---

## 1. Prerequisites (Verplicht vóór implementatie)

Begin **niet** met de implementatie van deze wizard voordat alle onderstaande punten zijn afgerond:

1. **Bestaande functies integreren:** De huidige Memento-functies van Forum Mortsel moeten eerst overgebracht worden naar `functions/forummortsel/*.js` (strict ES5, pure functions) met volledige unit tests onder `tests/forummortsel/*.test.js` (`./test.sh` groen).
2. **Bestaande bugs oplossen:** Gekende bugs in de bestaande functies moeten eerst opgelost en afgedekt zijn met regressietests.
3. **Exacte Memento-schema's documenteren:** De exacte veldnamen, veldtypes en *Link to Entry*-richtingen van de 5 libraries (`Collectie`, `Leden`, `Lidmaatschappen`, `Uitleningen`, `Aanwezigheden`) moeten vastgelegd zijn.
4. **Android + iOS UI smoke test uitvoeren:** Verifieer op zowel Android als iOS of `dialog().view(ui()...)` en `Entries in List` Actions identiek werken (zie [Sectie 6](#6-platformverificatie-android--ios--fallback)).

---

## 2. Doel & Scope

Een snelle, foutbestendige **check-in wizard** bouwen voor clubavonden van Forum Mortsel, zodat een vrijwilliger op een **Android- of iOS-telefoon** (zonder internetverbinding) in enkele tikken een bezoeker of jaarlid kan inchecken.

### Gekozen architectuur: Hybride Action op `Leden` (Option 2)

- **Startpunt in `Leden`:** Gebruik Memento's ingebouwde snelle zoekfunctie in `Leden` (en de native `+`-knop voor nieuwe bezoekers) om een persoon te selecteren of aan te maken.
- **Wizard via Action:** Start de check-in via een **Entries in List Action** en/of **Entry Action** (`Check-in`) op `Leden`, zodat `entry()` meteen het geselecteerde `Lid` is.
- **100% offline SEPA QR:** Na bevestigen opent het script de nieuw aangemaakte `Aanwezigheid` via `aanwezigheid.show()`, zodat het bestaande **Memento Barcode/QR-veld** de EPC/SEPA QR-code volledig offline toont.
- **Nieuwe uitleningen (Stap 5) zijn optioneel:** Het selecteren van nieuwe uit te lenen spellen mag in v1 weggelaten worden (spellen worden dan afzonderlijk/later op de avond via een normale `Uitleningen`-entry geregistreerd met Memento's native *Link to Entry*-picker voor `Collectie`).

---

## 3. Gebruikersflow (Wizard-stappen)

1. **Lid selecteren / aanmaken (native in `Leden`):**
   - Zoek bestaand `Lid` in `Leden` of maak eerst een nieuw `Lid` aan via `+`.
   - Tik op de Action **`Check-in`** op dat `Lid`.
   - De wizard bepaalt op basis van de **clubavonddatum** (standaard vandaag):
     - Status: `eerste bezoek`, `jaarlid` (met geldig `Lidmaatschap` op die datum), of `bezoeker`.
     - Toepasselijke **avondbijdrage**.
2. **Lidmaatschap (indien relevant):**
   - Toon huidige lidmaatschapsstatus (bv. geldig t.e.m. eind maand *X*, of geen actief lidmaatschap).
   - Bied optie om een nieuw of hernieuwd lidmaatschap af te sluiten: `Geen`, `Individueel`, of `Familie`.
3. **Openstaande uitleningen & teruggebrachte spellen:**
   - Zoek alle openstaande `Uitleningen` gekoppeld aan dit `Lid`.
   - Indien er openstaande spellen zijn: toon ze als aankruisvakjes (`ui().checkbox(...)`) met per spel de berekende uitleenperiode (kalendermaanden / clubavond-intervallen) en kost.
   - Selecteer welke spellen worden **teruggebracht**.
4. **Overzicht verschuldigd bedrag & bevestigen:**
   - Toon de transparante opsplitsing:
     - Avondbijdrage (gratis 1e bezoek / jaarlid / bezoeker)
     - Nieuw/hernieuwd lidmaatschap (indien gekozen)
     - Teruggebrachte uitleningen (aantal spellen + bedrag)
     - **Totaal verschuldigd bedrag**
   - Bij **Annuleer**: sluit de wizard zonder enige wijziging in de database.
   - Bij **Bevestig**: voer alle database-updates uit (zie [Sectie 4](#4-achterliggende-database-acties)) en open de aangemaakte `Aanwezigheid` via `aanwezigheid.show()` zodat de **offline SEPA QR-code** (Barcode/QR-veld) direct scanbaar op het scherm staat.
5. *(Optioneel — enkel indien jaarlid en indien opgenomen in scope)* **Nieuwe spellen uitlenen:**
   - Bied na bevestiging (of als extra stap) de mogelijkheid om voor een `jaarlid` nieuwe spellen uit `Collectie` uit te lenen.

---

## 4. Achterliggende database-acties (bij Bevestig)

Alle schrijfacties gebeuren **pas bij definitieve bevestiging** (geen halve entries bij voortijdig afbreken):

1. **`Aanwezigheden` — Insert:**
   - Maak 1 nieuwe `Aanwezigheid`-entry gekoppeld aan `Lid` en clubavonddatum.
   - Bewaar de berekende kostencomponenten (avondbijdrage, lidmaatschap, uitleenkost), het totaalbedrag, en de gegenereerde EPC/SEPA QR-payload voor het Barcode/QR-veld.
2. **`Lidmaatschappen` — Create of Update *(indien gekozen)*:**
   - Maak een nieuw `Lidmaatschap` aan (of verleng een aansluitend bestaand `Lidmaatschap`, afhankelijk van definitieve keuze in open beslissingen) gekoppeld aan `Lid`, met geldigheid op maandniveau (12 kalendermaanden incl. startmaand: maand *M* t.e.m. eind maand *M + 11*).
3. **`Uitleningen` — Update voor teruggebrachte spellen *(indien geselecteerd)*:**
   - Werk elke aangevinkte openstaande `Uitlening` bij met de terugbrengdatum en de berekende uitleenkost.
4. **`Uitleningen` — Insert voor nieuwe uitleningen *(optioneel, enkel bij Stap 5)*:**
   - Maak per nieuw uitgeleend spel 1 entry in `Uitleningen` gekoppeld aan `Lid` en `Collectie`.

---

## 5. Architectuur: Pure Functions vs. Memento Action Script

Volg strikt de regels uit [`AGENTS.md`](../../AGENTS.md):

### A. Pure ES5 business logic in `functions/forummortsel/*.js` (in deze repo)

Alle domeinregels, berekeningen en payload-opbouw komen in pure, unit-geteste ES5-functies (zonder hardcoded tarieven, zonder hardcoded IBAN/rekeninghouder, en zonder bare Memento globals zoals `entry()` of `libByName()`):

- **`functions/forummortsel/lidmaatschappen.js` (`Lidmaatschappen`):**
  - Controleren of een `Lid` op een gegeven clubavonddatum een actief `Lidmaatschap` heeft (op basis van doorgegeven `Lidmaatschap`-entries).
  - Berekenen van de einddatum op maandniveau (`M` → laatste dag van `M + 11`).
  - Opbouwen van een nieuw/verlengd lidmaatschap-payloadobject.
- **`functions/forummortsel/uitleningen.js` (`Uitleningen`):**
  - Filteren van openstaande uitleningen uit een lijst `Uitlening`-entries.
  - Berekenen van het aantal uitleenperiodes (clubavond-intervallen / kalendermaanden) en de kostprijs per spel (tarief als parameter).
  - Berekenen van het totaal voor de geselecteerde teruggebrachte spellen.
- **`functions/forummortsel/aanwezigheden.js` (`Aanwezigheden`):**
  - Bepalen van de avondbijdrage (`eerste bezoek` / `jaarlid` / `bezoeker`, met tarieven als parameters).
  - Berekenen van de volledige kostenopsplitsing en het eindtotaal (enkel de 3 componenten: avondbijdrage + lidmaatschap + uitleenkost).
  - Genereren van de **EPC069-12 SEPA QR-payload** (met rekeningnummer/IBAN, rekeninghouder, bedrag en mededeling als parameters).
- Cross-library aanroepen tussen bestanden in `functions/forummortsel/` zijn toegestaan mits expliciet gedocumenteerd met `Requires:` in de bestands-JSDoc.

### B. Dunne Memento Action-laag (in Memento Database)

Het Memento Action-script op `Leden` bevat **geen** duplicatie van business logic en beperkt zich tot:
- Ophalen van `entry()` (`Lid`) en gerelateerde records via `libByName(...)` / `linksTo(...)` / `entries({ where: ... })`.
- Opbouwen en tonen van de wizard-dialogen (`dialog()` + `ui()`).
- Aanroepen van de pure functies uit `functions/forummortsel/*.js` met de geconfigureerde tarieven en SEPA-parameters.
- Uitvoeren van `.create(...)` / `.set(...)` / `.link(...)` en afsluiten met `aanwezigheid.show()`.

### Vereiste Memento-permissies (per toestel in te stellen)

- **Library Access:** `Leden`, `Lidmaatschappen`, `Uitleningen`, `Aanwezigheden`, `Instellingen` (zie [`instellingen-library.md`](instellingen-library.md)) en `Collectie` indien Stap 5 geactiveerd wordt.
- **Network permission:** **Niet nodig** (100% offline werking via Barcode/QR-veld).

---

## 6. Platformverificatie (Android + iOS) & Fallback

### Verplichte smoke test op Android én iOS

Voer vóór het bouwen van de wizard-UI onderstaande smoke test uit als tijdelijke Entry Action op `Leden` op zowel een Android- als een iOS-toestel:

```js
var view = ui().layout([
    ui().text("Test voor: " + entry().title),
    ui().checkbox("Spel teruggebracht", false).tag("cb1"),
    ui().choiceBox(0, ["Geen", "Individueel", "Familie"]).tag("mem")
]);

dialog()
    .title("Check-in test")
    .view(view)
    .positiveButton("OK", function () {
        var checked = ui().findByTag("cb1").checked;
        var mem = ui().findByTag("mem").selected;
        message("cb=" + checked + ", mem=" + mem);
        return true;
    })
    .negativeButton("Annuleer", function () { return true; })
    .show();
```

### Fallback-plan indien iOS `dialog().view(ui()...)` niet ondersteunt

Als iOS beperkingen heeft op `dialog().view(ui()...)` of `Entries in List` Actions:
- Gebruik een **Entry Action** op `Leden` met native **Action Arguments (`arg()`)** voor clubavonddatum en nieuw/hernieuwd lidmaatschap.
- Koppel een aparte 1-tik **Entry Action (`Teruggebracht`)** op `Uitleningen` om teruggebrachte spellen af te handelen (of verwerk alle openstaande uitleningen via een bevestigingsdialoog).
- Open nog steeds de aangemaakte `Aanwezigheid` via `aanwezigheid.show()` voor de 100% offline Barcode/QR-code.
- Alle pure functies in `functions/forummortsel/*.js` blijven in beide varianten **identiek**.

---

## 7. Open beslissingen (vast te leggen na integratie van bestaande functies)

1. **Exacte veldnamen & types** van alle 5 libraries (incl. naam en formaat van het bestaande Barcode/QR-veld en eventuele `Betaald`-indicator op `Aanwezigheden`).
2. **Detectie van `eerste bezoek`:** Omdat een nieuwe bezoeker net vóór het starten van de wizard al aangemaakt is in `Leden`, moet geverifieerd worden hoe `eerste bezoek` betrouwbaar bepaald wordt (bv. `0` eerdere `Aanwezigheden` gekoppeld aan dit `Lid`).
3. **Familielidmaatschap aanmaken in de wizard:** Wanneer iemand in de wizard kiest voor een nieuw *Familielidmaatschap*, hoe worden de overige gezinsleden gekoppeld (direct in de wizard, of initieel met het huidige `Lid` waarna gezinsleden op de `Lidmaatschap`-entry toegevoegd worden)?
4. **Hernieuwen vs. aansluitend verlengen** in `Lidmaatschappen` (en gedrag bij wijziging van gezinssamenstelling).
5. **Uitleenkost-timing & losse uitbreidingen:** Exacte regel uit de geïntegreerde `Uitleningen`-functies (vooraf vs. achteraf aanrekenen, en hoe aparte uitbreiding-entries behandeld worden).
6. **Stap 5 (nieuwe spellen uitlenen):** Definitief beslissen of Stap 5 weggelaten wordt in v1 of als optionele vervolgstap/knop toegevoegd wordt.

---

## 8. Acceptatiecriteria (voor implementerende agent)

- [ ] Alle prerequisites uit Sectie 1 zijn afgerond (bestaande functies geïntegreerd, bugs gefixt, schema's gedocumenteerd, Android + iOS smoke test geverifieerd).
- [ ] Alle domeinlogica (status op clubavonddatum, avondbijdrage, lidmaatschap-einddatum, uitleenberekening, kostentotaal, EPC069-12 SEPA QR-string) staat als **strict ES5 pure functions** onder `functions/forummortsel/*.js` zonder hardcoded tarieven of IBAN-gegevens.
- [ ] Alle functies hebben volledige unit tests onder `tests/forummortsel/*.test.js` (incl. randgevallen, historische datumvastheid, null/empty inputs en deterministische `now`-waarden) en `./test.sh` slaagt inclusief `tests/memento-compat.test.js`.
- [ ] Het dunne Memento Action-script (en configuratie-instructies voor Memento-permissies & JS-libraries) is gedocumenteerd en werkt 100% offline op zowel Android als iOS.
- [ ] Annuleren tijdens de wizard laat geen gedeeltelijke records achter; bevestigen voert alle vereiste inserts/updates correct uit en toont direct de offline SEPA QR-code via `aanwezigheid.show()`.
