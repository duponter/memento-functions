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
4. ~~**Android + iOS UI smoke test uitvoeren:**~~ **Afgerond (december 2026)** op Windows Desktop, Android en iOS — zie [Sectie 6](#6-platformverificatie-windows-desktop-android--ios). Uitkomst: `ui()`, `dialog().negativeButton()` en `entry.show()` werken **niet** op iOS; de wizard gebruikt daarom de geverifieerde cross-platform `arg()`-architectuur.

---

## 2. Doel & Scope

Een snelle, foutbestendige **check-in wizard** bouwen voor clubavonden van Forum Mortsel, zodat een vrijwilliger op een **Android- of iOS-telefoon** (zonder internetverbinding) in enkele tikken een bezoeker of jaarlid kan inchecken.

### Gekozen architectuur: Cross-platform `Entries in List` Action met native `arg()` op `Leden`

Gebaseerd op de platformverificatie op Windows Desktop, Android en iOS (zie [Sectie 6](#6-platformverificatie-windows-desktop-android--ios)):

- **Startpunt in `Leden`:** Gebruik Memento's ingebouwde snelle zoekfunctie in `Leden` (en de native `+`-knop voor nieuwe bezoekers) om een persoon te selecteren of aan te maken.
- **1-tik `Entries in List` Action (`Check-in`) op `Leden`:** Werkt op Windows Desktop, Android en iOS (`entry()` is meteen het geselecteerde `Lid`; op iOS wordt een standaard `▶`-icoon getoond i.p.v. het gekozen icoon).
- **Invoer & annulering via native Action Arguments (`arg()`):** Omdat iOS geen `ui()` en geen `dialog().negativeButton()` ondersteunt, worden keuzes (bv. clubavonddatum, nieuw/hernieuwd lidmaatschap) opgevraagd via Memento's native Action Arguments-formulier. Dit formulier biedt op alle platformen native **Annuleer / OK**-knoppen vóór het script start (gegarandeerd geen gedeeltelijke schrijfacties bij annuleren).
- **Teruggebrachte spellen (`Uitleningen`):** Omdat iOS geen dynamische `ui().checkbox(...)`-lijsten ondersteunt, worden teruggebrachte spellen afgehandeld via een aparte 1-tik `Entries in List` / Entry Action (`Teruggebracht`) op `Uitleningen` (of een expliciete optie in de Action Arguments voor alle openstaande uitleningen van dit `Lid`).
- **100% offline SEPA QR:** Na het aanmaken van de `Aanwezigheid` toont het script een cross-platform 1-knops overzichtsdialoog (`dialog().title().text().positiveButton(...).show()`) met de kostenopsplitsing en het totaalbedrag:
  - Op **Android & Windows Desktop** opent `aanwezigheid.show()` in de knop-callback direct de nieuwe `Aanwezigheid`, zodat het bestaande **Memento Barcode/QR-veld** meteen scanbaar is.
  - Op **iOS** is `entry.show()` een no-op; de vrijwilliger leest het totaal in het overzichtsdialoog en opent de net aangemaakte `Aanwezigheid` (bovenaan in `Aanwezigheden` of via de gekoppelde entries op het `Lid`) voor de offline SEPA QR-code.
- **Nieuwe uitleningen (Stap 4) zijn optioneel:** Het selecteren van nieuwe uit te lenen spellen mag in v1 weggelaten worden (spellen worden dan afzonderlijk/later op de avond via een normale `Uitleningen`-entry geregistreerd met Memento's native *Link to Entry*-picker voor `Collectie`).

---

## 3. Gebruikersflow (Cross-platform check-in)

1. **Lid selecteren / aanmaken (native in `Leden`):**
   - Zoek bestaand `Lid` in `Leden` of maak eerst een nieuw `Lid` aan via `+`.
   - Tik rechtstreeks in de lijst op de **`Entries in List` Action `Check-in`** op dat `Lid` (op iOS het `▶`-icoon op de rij).
2. **Invoer & bevestigen via native Action Arguments (`arg()`):**
   - Memento opent automatisch het native argumentenformulier (met native **Annuleer** en **OK**):
     - **Clubavonddatum** (standaard vandaag)
     - **Nieuw / hernieuwd lidmaatschap:** `Geen` (standaard), `Individueel`, of `Familie`
     - *(Optioneel, afhankelijk van open beslissing)* Optie voor openstaande uitleningen (of afhandeling via aparte 1-tik Action `Teruggebracht` op `Uitleningen` vóór/tijdens de check-in).
   - Bij **Annuleer**: het script wordt **niet** uitgevoerd — gegarandeerd geen enkele wijziging in de database.
   - Bij **OK**: het script berekent op basis van de clubavonddatum:
     - Status: `eerste bezoek`, `jaarlid` (met geldig `Lidmaatschap` op die datum), of `bezoeker`.
     - Toepasselijke **avondbijdrage**, eventueel **lidmaatschap** en eventuele **teruggebrachte uitleningen**.
     - Voert alle database-updates uit (zie [Sectie 4](#4-achterliggende-database-acties)).
3. **Overzicht verschuldigd bedrag & offline SEPA QR:**
   - Toon een 1-knops dialoog (`dialog().title().text().positiveButton(...).show()` — compatibel met Android, Windows Desktop én iOS) met de transparante opsplitsing:
     - Avondbijdrage (gratis 1e bezoek / jaarlid / bezoeker)
     - Nieuw/hernieuwd lidmaatschap (indien gekozen)
     - Teruggebrachte uitleningen (aantal spellen + bedrag)
     - **Totaal verschuldigd bedrag**
   - De positieve knop roept `aanwezigheid.show()` aan:
     - **Android & Windows Desktop:** opent direct de nieuw aangemaakte `Aanwezigheid` met de offline **Barcode/QR-code** scanbaar op het scherm.
     - **iOS:** sluit het overzichtsdialoog (`entry.show()` navigeert niet op iOS); de vrijwilliger opent de nieuwe `Aanwezigheid` via `Aanwezigheden` (nieuwste bovenaan) of de gekoppelde `Aanwezigheden` van het `Lid` om de offline SEPA QR-code te tonen.
4. *(Optioneel — enkel indien jaarlid en indien opgenomen in scope)* **Nieuwe spellen uitlenen:**
   - Spellen uit `Collectie` worden uitgeleend via een normale `Uitleningen`-entry met Memento's native *Link to Entry*-picker (of als optionele vervolgactie).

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
4. **`Uitleningen` — Insert voor nieuwe uitleningen *(optioneel, enkel bij Stap 4)*:**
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

Het Memento Action-script op `Leden` (`Entries in List` Action met native Action Arguments) bevat **geen** duplicatie van business logic en beperkt zich tot:
- Ophalen van `entry()` (`Lid`), gebruikerskeuzes via `arg(...)`, en gerelateerde records via `libByName(...)` / `linksTo(...)` / `entries()`.
- Aanroepen van de pure functies uit `functions/forummortsel/*.js` met de geconfigureerde tarieven en SEPA-parameters.
- Uitvoeren van `.create(...)` / `.set(...)` / `.link(...)`.
- Tonen van het kostenoverzicht via de iOS-veilige 1-knops dialoog-subset (`dialog().title(...).text(...).positiveButton(...).show()` — **nooit** `ui()`, `.view()`, `.negativeButton()`, `.neutralButton()` of `.autoDismiss()` gebruiken!) en het aanroepen van `aanwezigheid.show()` (opent de QR-entry direct op Android & Windows Desktop; veilige no-op op iOS).

### Vereiste Memento-permissies (per toestel in te stellen)

- **Library Access:** `Leden`, `Lidmaatschappen`, `Uitleningen`, `Aanwezigheden`, `Instellingen` (zie [`instellingen-library.md`](instellingen-library.md)) en `Collectie` indien Stap 4 geactiveerd wordt.
- **Network permission:** **Niet nodig** (100% offline werking via Barcode/QR-veld).

---

## 6. Platformverificatie (Windows Desktop, Android & iOS)

### Geverifieerde resultaten (smoke tests december 2026)

Alle kern-API's zijn empirisch getest op **Windows Desktop**, **Android** en **iOS** (iOS draait op JavaScriptCore met een beperktere Memento-scriptinglaag):

| Mogelijkheid / API | Windows Desktop | Android | iOS |
| :--- | :---: | :---: | :---: |
| `Entries in List` Action op `Leden` | ✅ Werkt (eigen icoon) | ✅ Werkt (eigen icoon) | ✅ Werkt *(toont standaard `▶`-icoon; minor)* |
| Native Action Arguments (`arg()`) | ✅ Werkt | ✅ Werkt | ✅ Werkt |
| `libByName()` & `message()` | ✅ Werkt | ✅ Werkt | ✅ Werkt |
| `ui()` (custom layouts, `checkbox`, `choiceBox`) | ✅ Werkt | ✅ Werkt | ❌ `undefined` (`ReferenceError: Can't find variable: ui`) |
| `dialog().title().text().positiveButton().show()` | ✅ Werkt | ✅ Werkt | ✅ Werkt *(enige beschikbare methodes op `dialog()`)* |
| `dialog().negativeButton()` / `.neutralButton()` / `.view()` / `.autoDismiss()` | ✅ Werkt | ✅ Werkt | ❌ `undefined` (`TypeError`) |
| `entry.show()` (zowel top-level als in `positiveButton`) | ✅ Opent entry | ✅ Opent entry | ❌ Functie bestaat, maar is no-op (navigeert niet) |

### Afgeleide ontwerpbeperkingen (verplicht voor cross-platform compatibiliteit)

1. **Gebruik nooit `ui()`** in gedeelde Android/iOS Action-scripts.
2. **Gebruik op `dialog()` uitsluitend** `.title()`, `.text()`, `.positiveButton()` en `.show()`. Gebruik **nooit** `.negativeButton()`, `.neutralButton()`, `.view()` of `.autoDismiss()` zonder runtime feature-check (`typeof d.negativeButton === "function"`).
3. **Gebruik native Action Arguments (`arg()`)** voor gebruikersinvoer én als annuleerbare bevestigingsstap vóór het script start.
4. **Behandel `aanwezigheid.show()` als best-effort navigatie:** werkt op Windows Desktop & Android, maar opent de entry niet op iOS — toon daarom het berekende totaalbedrag en overzicht altijd eerst in de 1-knops `dialog()`, zodat een iOS-vrijwilliger alle bedragen ziet en de nieuwe `Aanwezigheid` handmatig kan openen voor de offline SEPA QR-code.
5. **Pure ES5-logica blijft platformonafhankelijk:** alle functies in `functions/forummortsel/*.js` blijven identiek voor alle platformen.

---

## 7. Open beslissingen (vast te leggen na integratie van bestaande functies)

1. **Exacte veldnamen & types** van alle 5 libraries (incl. naam en formaat van het bestaande Barcode/QR-veld en eventuele `Betaald`-indicator op `Aanwezigheden`).
2. **Detectie van `eerste bezoek`:** Omdat een nieuwe bezoeker net vóór het starten van de wizard al aangemaakt is in `Leden`, moet geverifieerd worden hoe `eerste bezoek` betrouwbaar bepaald wordt (bv. `0` eerdere `Aanwezigheden` gekoppeld aan dit `Lid`).
3. **Familielidmaatschap aanmaken in de wizard:** Wanneer iemand in de wizard kiest voor een nieuw *Familielidmaatschap*, hoe worden de overige gezinsleden gekoppeld (direct in de wizard, of initieel met het huidige `Lid` waarna gezinsleden op de `Lidmaatschap`-entry toegevoegd worden)?
4. **Hernieuwen vs. aansluitend verlengen** in `Lidmaatschappen` (en gedrag bij wijziging van gezinssamenstelling).
5. **Uitleenkost-timing & losse uitbreidingen:** Exacte regel uit de geïntegreerde `Uitleningen`-functies (vooraf vs. achteraf aanrekenen, en hoe aparte uitbreiding-entries behandeld worden).
6. **Stap 4 (nieuwe spellen uitlenen):** Definitief beslissen of Stap 4 weggelaten wordt in v1 of als optionele vervolgstap/knop toegevoegd wordt.

---

## 8. Acceptatiecriteria (voor implementerende agent)

- [ ] Alle prerequisites uit Sectie 1 zijn afgerond (bestaande functies geïntegreerd, bugs gefixt, schema's gedocumenteerd, Android + iOS smoke test geverifieerd).
- [ ] Alle domeinlogica (status op clubavonddatum, avondbijdrage, lidmaatschap-einddatum, uitleenberekening, kostentotaal, EPC069-12 SEPA QR-string) staat als **strict ES5 pure functions** onder `functions/forummortsel/*.js` zonder hardcoded tarieven of IBAN-gegevens.
- [ ] Alle functies hebben volledige unit tests onder `tests/forummortsel/*.test.js` (incl. randgevallen, historische datumvastheid, null/empty inputs en deterministische `now`-waarden) en `./test.sh` slaagt inclusief `tests/memento-compat.test.js`.
- [ ] Het dunne Memento Action-script (en configuratie-instructies voor Memento-permissies & JS-libraries) is gedocumenteerd en werkt 100% offline op zowel Android als iOS.
- [ ] Annuleren in het native Action Arguments-formulier laat geen gedeeltelijke records achter; bevestigen voert alle vereiste inserts/updates correct uit, toont het kostenoverzicht via de iOS-veilige 1-knops `dialog()`, en opent op Android/Desktop direct de offline SEPA QR-code via `aanwezigheid.show()` (met gedocumenteerde 1-tik toegang tot de nieuwe `Aanwezigheid` op iOS).
