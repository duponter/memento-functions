# Glossary & Business Context — Forum Mortsel

## Context

**Forum Mortsel** is een bordspellenclub die (typisch maandelijks) **clubavonden** organiseert. De clubbeheerdata wordt bijgehouden in **Memento Database** (groep `forummortsel`) via **5 libraries**, met telkens één bijhorend JavaScript-bestand onder `functions/forummortsel/`.

---

## Begrippenlijst (Glossary)

| Term | Definitie |
| --- | --- |
| **Clubavond** | Een georganiseerde spellenavond van Forum Mortsel op een specifieke datum *(synoniem: spelavond; gebruik bij voorkeur "clubavond")*. |
| **Bezoeker** | Een persoon die een clubavond bijwoont. In de huidige Memento-structuur wordt elke bezoeker geregistreerd in de library `Leden`. Zonder actief lidmaatschap betaalt een bezoeker het reguliere toegangstarief. |
| **Lid** *(Memento-term)* | Benaming uit de bestaande Memento-library `Leden` (en koppelingen daarnaar) voor iedere geregistreerde bezoeker, ongeacht of deze een jaarlidmaatschap heeft. |
| **Jaarlid** | Een bezoeker (entry in `Leden`) met een actief **Lidmaatschap** op de datum van de clubavond. Een jaarlid betaalt een verlaagde avondbijdrage en mag spellen uit de collectie uitlenen. |
| **Eerste bezoek** | De allereerste clubavond van een persoon (0 eerdere `Aanwezigheden` met `Datum < clubavondDatum` en geen actief lidmaatschap). Enkel het eerste bezoek is gratis. |
| **Individueel lidmaatschap** | Een `Lidmaatschap` waaraan exact **1 persoon** uit `Leden` gekoppeld is. |
| **Familielidmaatschap** | Een `Lidmaatschap` waaraan **meerdere personen** uit `Leden` gekoppeld zijn. Alle gekoppelde personen genieten dezelfde jaarlidvoordelen. |
| **Doosnummer** | Identificatie van de bananendoos waarin een spel in de clubcollectie wordt opgeborgen: reguliere dozen (`1`, `2`, ..., `100`, ...), tijdelijke dozen (`T1` ... `Tx`), en archiefdozen (`A1` ... `Axx`) met spellen die mogelijk verkocht worden. |
| **Basisspel & uitbreiding** | Een bordspel en eventuele uitbreiding(en) uit `Collectie`. Een uitbreiding kan bestaan als aparte entry in `Collectie` en/of als vermelding bij het basisspel dat ze mee bij het basisspel zit. |
| **Uitleenperiode** | Eén clubavond-interval, wat in de praktijk overeenkomt met **1 kalendermaand**. |
| **Avondbijdrage** | De toegangsprijs voor een clubavond (gratis bij eerste bezoek, verlaagd tarief voor een jaarlid, standaardtarief voor een bezoeker). |
| **SEPA QR-code** | Een gepersonaliseerde QR-code voor een SEPA-overschrijving (EPC QR-code) voor het te betalen totaalbedrag van een clubavond. |

---

## De 5 Memento Libraries

Elke Memento Library heeft exact één JavaScript-bestand onder `functions/forummortsel/` met een overeenkomstig PascalCase namespace-object:

| Memento Library | Bestand | Namespace | 1 entry representeert |
| --- | --- | --- | --- |
| **Collectie** | `functions/forummortsel/collectie.js` | `Collectie` | 1 bordspel (of afzonderlijke uitbreiding) in de clubcollectie |
| **Leden** | `functions/forummortsel/leden.js` | `Leden` | 1 unieke persoon die ooit een clubavond heeft bezocht |
| **Lidmaatschappen** | `functions/forummortsel/lidmaatschappen.js` | `Lidmaatschappen` | 1 jaarlidmaatschap (individueel of familie) |
| **Uitleningen** | `functions/forummortsel/uitleningen.js` | `Uitleningen` | 1 uitgeleend spel door 1 jaarlid |
| **Aanwezigheden** | `functions/forummortsel/aanwezigheden.js` | `Aanwezigheden` | 1 persoon op 1 clubavond |

### 1. Collectie
- Bevat alle bordspellen en eventuele uitbreidingen uit de collectie van Forum Mortsel.
- Gelinkt aan **BoardGameGeek (BGG)**.
- Bevat het **doosnummer** van de opbergdoos (`1..n` regulier, `T1..Tx` tijdelijk, `A1..Axx` archief/mogelijke verkoop).
- Uitbreidingen kunnen zowel als aparte entry in `Collectie` staan als vermeld worden bij het basisspel wanneer ze mee in dezelfde doos zitten.
- Normaal gezien zijn er geen dubbele exemplaren van eenzelfde spel en wordt er geen uitleenstatus bijgehouden, behalve opmerkingen rond beschadiging of ontbrekende onderdelen.

### 2. Leden
- Registreert iedere bezoeker die een clubavond bijwoont (zowel bezoekers zonder lidmaatschap als jaarleden). De library heet historisch `Leden`, ook al bevat ze niet enkel jaarleden.
- Bevat bewust een beperkte set gegevens: **naam**, **voornaam**, **e-mailadres** en **woonplaats**.

### 3. Lidmaatschappen
- Registreert jaarlidmaatschappen gekoppeld aan één of meerdere personen uit `Leden` (veld `Lid/Leden`):
  - 1 gekoppelde persoon → **individueel lidmaatschap** (`Type` JS-veld = `Individueel`)
  - Meerdere gekoppelde personen → **familielidmaatschap** (`Type` JS-veld = `Familie`)
- **Geldigheid op maandniveau (12 kalendermaanden inclusief startmaand):** een lidmaatschap dat start op een datum in maand *M* is geldig t.e.m. de **laatste vrijdag van maand *M + 11*** (berekend via `Lidmaatschappen.calculateEinde`).
  - *Voorbeeld:* startdatum `14 dec 2026` → geldig t.e.m. `Friday, 26 November 2027` (dec 2026 t.e.m. nov 2027 = 12 kalendermaanden).
- **Hernieuwing / verlenging:** bij een vervroegde verlenging terwijl een lidmaatschap nog actief is (eindigend in maand *E*), maakt de wizard een aansluitende nieuwe entry aan met `Start` op de **1e van maand *E + 1*** (+1 jaar aansluitend op de huidige einddatum, met behoud van `Lidgeld`-historiek en bestaande gezinsleden bij `Familie`). Na afloop van een vervallen lidmaatschap start een nieuwe entry op de clubavonddatum.

### 4. Uitleningen
- Enkel **jaarleden** kunnen nieuwe spellen uit `Collectie` uitlenen om mee naar huis te nemen; het terugbrengen en afrekenen van eerder uitgeleende spellen is altijd onvoorwaardelijk (ongeacht `Hoedanigheid`).
- 1 entry = 1 uitgeleend spel door 1 jaarlid.
- De uitleenprijs wordt aangerekend per spel per clubavond-interval (komt overeen met per kalendermaand).

### 5. Aanwezigheden
- 1 entry = 1 aanwezige persoon op 1 clubavond, gelogd op de **datum van de clubavond**.
- Registreert de avondbijdrage, eventueel nieuw/hernieuwd lidmaatschap, en uitleenkosten (incl. teruggebrachte en nieuw uitgeleende spellen).
- Berekent de **totale kostprijs** van de clubavond voor die persoon en genereert hiervoor een gepersonaliseerde **SEPA QR-code**.

---

## Relaties tussen Libraries

```text
Lidmaatschappen ──(1..n)──▶ Leden
Uitleningen     ──(1)────▶ Leden
Uitleningen     ──(1)────▶ Collectie
Aanwezigheden   ──(1)────▶ Leden
```

- **`Uitleningen` en `Aanwezigheden` zijn niet rechtstreeks aan elkaar gelinkt.** Beide linken naar hetzelfde `Lid` in `Leden`. De `Check-in`-wizard berekent het uitleenbedrag automatisch op basis van teruggebrachte uitleningen op de clubavonddatum; bij manuele aanpassingen in `Aanwezigheden` blijft het veld `Uitleningen` ook rechtstreeks aanpasbaar.
- Exacte Memento-veldnamen en *Link to Entry*-velden zijn vastgelegd in de library-documentatie onder `docs/forummortsel/` (`lidmaatschappen.md`, `uitleningen.md`, `aanwezigheden.md`, `aanwezigheid-wizard.md`).

---

## Business Rules & Ontwerpprincipes

1. **Datumvastheid (historische juistheid):**
   - Of een persoon een actief jaarlid is wordt altijd geëvalueerd op de **datum van de clubavond**, niet op "vandaag". Historische aanwezigheden mogen nooit van bedrag veranderen nadat een lidmaatschap later afloopt.
2. **Samenstelling totale kostprijs van een clubavond:**
   De totale kostprijs per persoon op een clubavond bestaat uitsluitend uit deze 3 componenten:
   1. **Avondbijdrage** (gratis bij eerste bezoek, jaarlidtarief of bezoekerstarief)
   2. **Lidmaatschap** (indien die avond een nieuw of hernieuwd lidmaatschap wordt betaald)
   3. **Uitleenkost** (verschuldigd bedrag voor uitleningen)
3. **Eerste bezoek gratis:**
   - In v1 automatisch gedetecteerd wanneer het `Lid` **0 eerdere `Aanwezigheden`** heeft met `Datum < clubavondDatum` en geen actief lidmaatschap op `clubavondDatum` (altijd handmatig overschrijfbaar via het `Hoedanigheid`-argument van de wizard).
4. **Geen hardcoded tarieven of betaalgegevens:**
   - Alle tarieven (avondbijdrage, lidmaatschapstarieven, uitleentarief) en SEPA-betaalgegevens (IBAN / rekeningnummer, rekeninghouder, optionele BIC) worden altijd als **expliciete plain parameterobjecten** aan de JS-functies doorgegeven, nooit hardcoded in `functions/`:
     - `tarieven`: `{ nieuw, jaarlid, bezoeker, individueel, familie, uitlening }`
     - `rekening`: `{ iban, houder, bic }`
   - *Fasering:* in Fase 1 (integratie bestaande functies) worden deze objecten inline meegegeven vanuit Memento JavaScript Fields; in Fase 2 worden ze centraal gelezen uit een aparte `Instellingen`-library (zie [`docs/forummortsel/instellingen-library.md`](instellingen-library.md)).
5. **Cross-library afhankelijkheden toegestaan:**
   - Bestanden onder `functions/forummortsel/` mogen elkaars publieke namespace-functies aanroepen (bv. `Aanwezigheden` die helpers uit `Lidmaatschappen` of `Uitleningen` gebruikt).
   - Vermeld elke afhankelijkheid altijd expliciet in de bestands-JSDoc onder `Requires:` zodat duidelijk is welke libraries in Memento samen aangevinkt moeten worden.

---

## Nog te detailleren bij verdere uitbreiding (v2+)

- Moment van aanrekenen bij `Uitleningen` (nu achteraf bij terugbrengen) en eventuele aparte behandeling van losse uitbreidingen bij uitlening.
- Invoering van de 6e library `Instellingen` (Fase 2, zie [`docs/forummortsel/instellingen-library.md`](instellingen-library.md)) en Stap 4 (nieuwe spellen uitlenen vanuit de check-in wizard).
