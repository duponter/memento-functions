/**
 * Memento Database functions for Forum Mortsel — Aanwezigheden.
 *
 * Requires: utils.js, sepa-qr.js, forummortsel/leden.js, forummortsel/lidmaatschappen.js, forummortsel/uitleningen.js
 * Docs: docs/forummortsel/aanwezigheden.md
 */
var Aanwezigheden = (function () {
  var BIJDRAGE_CONFIG = {
    "Nieuw jaarlid": ["individueel", "Jaarlid"],
    "Nieuw jaarlid - familie": ["familie", "Jaarlid familie"],
    "Eénmalig": ["bezoeker", "Clubavond"],
    "Eerste deelname": ["nieuw", "Eerste clubavond"],
    "Jaarlid": ["jaarlid", "Clubavond jaarlid"]
  };

  var LIDMAATSCHAP_TYPE_BY_HOEDANIGHEID = {
    "Nieuw jaarlid": "Individueel",
    "Nieuw jaarlid - familie": "Familie"
  };

  var DUTCH_MONTHS = [
    "januari",
    "februari",
    "maart",
    "april",
    "mei",
    "juni",
    "juli",
    "augustus",
    "september",
    "oktober",
    "november",
    "december"
  ];

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function formatDateDMY(date) {
    return pad2(date.getDate()) + "/" + pad2(date.getMonth() + 1) + "/" + date.getFullYear();
  }

  function formatMonthYear(date) {
    return DUTCH_MONTHS[date.getMonth()] + " " + date.getFullYear();
  }

  function buildHoedanigheidInfo(hoedanigheid, isOverride, activeEinde, expiredEinde, hasPriorVisit) {
    if (!isOverride) {
      if (activeEinde) {
        return "Jaarlidmaatschap nog geldig t.e.m. " + formatMonthYear(activeEinde) + " \u2192 Jaarlid";
      }
      if (!hasPriorVisit) {
        return "Geen eerdere aanwezigheid geregistreerd \u2192 Eerste deelname";
      }
      if (expiredEinde) {
        return "Lidmaatschap vervallen (t.e.m. " + formatMonthYear(expiredEinde) + ") \u2192 E\u00e9nmalig";
      }
      return "Geen lidmaatschap gevonden \u2192 E\u00e9nmalig";
    }
    if (activeEinde) {
      return "Handmatig gekozen (jaarlidmaatschap geldig t.e.m. " + formatMonthYear(activeEinde) + ")";
    }
    if (expiredEinde) {
      return "Handmatig gekozen (lidmaatschap vervallen t.e.m. " + formatMonthYear(expiredEinde) + ")";
    }
    return hasPriorVisit
      ? "Handmatig gekozen (geen lidmaatschap gevonden)"
      : "Handmatig gekozen (geen eerdere aanwezigheid geregistreerd)";
  }

  function formatEuro(amount) {
    return "EUR " + Utils.roundCurrency(Utils.toAmount(amount)).toFixed(2).replace(".", ",");
  }

  function wrapReturnedEntry(uitlening, returnDate) {
    return {
      id: uitlening.id,
      field: function (name) {
        return name === "In" ? returnDate : uitlening.field(name);
      }
    };
  }

  function buildTransferMessage(voornaam, naam, label, uitleningen) {
    var words = ["Forum Mortsel"];
    var cleanLabel = Utils.cleanLine(label);
    var loanAmount = Utils.roundCurrency(Utils.toAmount(uitleningen));

    if (loanAmount > 0) {
      if (cleanLabel) {
        words.push(cleanLabel, "en");
      }
      words.push("Uitleningen");
    } else if (cleanLabel) {
      words.push(cleanLabel);
    }

    var first = Utils.cleanLine(voornaam);
    var last = Utils.cleanLine(naam);
    if (first) {
      words.push(first);
    }
    if (last) {
      words.push(last);
    }
    return words.join(" ");
  }

  /**
   * Returns fee amount and SEPA label for a Hoedanigheid.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.bijdrageForHoedanigheid(field("Hoedanigheid"), tarieven).bedrag;
   * @param {string|null} hoedanigheid
   * @param {object|null} tarieven
   * @returns {{ bedrag: number, label: string }}
   */
  function bijdrageForHoedanigheid(hoedanigheid, tarieven) {
    var normalized = Utils.cleanLine(hoedanigheid);
    var config = Object.prototype.hasOwnProperty.call(BIJDRAGE_CONFIG, normalized)
      ? BIJDRAGE_CONFIG[normalized]
      : null;
    if (!config || !tarieven || typeof tarieven !== "object") {
      return { bedrag: 0, label: "" };
    }
    var bedrag = Utils.roundCurrency(Utils.toAmount(tarieven[config[0]]));
    return { bedrag: bedrag, label: bedrag > 0 ? config[1] : "" };
  }

  /**
   * Normalizes a returned-Uitleningen amount to a non-negative currency value.
   * Returning loans is unconditional regardless of Hoedanigheid (only new loans check Hoedanigheid);
   * the hoedanigheid parameter is kept for backwards-compatible Memento call signatures.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.normalizeUitleningenBedrag(field("Hoedanigheid"), field("Uitleningen"));
   * @param {string|null} hoedanigheid
   * @param {number|string|null} uitleningen
   * @returns {number}
   */
  function normalizeUitleningenBedrag(hoedanigheid, uitleningen) {
    return Utils.roundCurrency(Utils.toAmount(uitleningen));
  }

  /**
   * Builds the EPC069-12 SEPA QR payload for an Aanwezigheid entry.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.createBetalingQR(voornaam, naam, field("Hoedanigheid"), field("Uitleningen"), tarieven, rekening);
   * @param {string|null} voornaam
   * @param {string|null} naam
   * @param {string|null} hoedanigheid
   * @param {number|string|null} uitleningen
   * @param {object|null} tarieven
   * @param {object|null} rekening
   * @returns {string}
   */
  function createBetalingQR(voornaam, naam, hoedanigheid, uitleningen, tarieven, rekening) {
    var bijdrage = bijdrageForHoedanigheid(hoedanigheid, tarieven);
    var loanAmount = normalizeUitleningenBedrag(hoedanigheid, uitleningen);
    var total = Utils.roundCurrency(bijdrage.bedrag + loanAmount);
    return SepaQr.createTransferQR(
      total,
      buildTransferMessage(voornaam, naam, bijdrage.label, loanAmount),
      rekening
    );
  }

  /**
   * Computes all derived read-only fields for an Aanwezigheid entry.
   * Falls back to current date when both entry Datum and referenceDate are unset.
   *
   * Execute script in real time: Yes
   * @example Aanwezigheden.calculateReadOnlyFields(entry(), libByName("Uitleningen").entries(), tarieven, rekening);
   * @param {object|null} entryObj
   * @param {Array<object>|null} uitleningenEntries
   * @param {object|null} tarieven
   * @param {object|null} rekening
   * @param {Date|string|number|null} [referenceDate]
   * @returns {{ bijdrage: number, uitleningen: number, totaal: number, betaling: string, uitgeleendeSpellen: string }}
   */
  function calculateReadOnlyFields(entryObj, uitleningenEntries, tarieven, rekening, referenceDate) {
    var hoedanigheid = Utils.safeField(entryObj, "Hoedanigheid");
    var bijdrage = bijdrageForHoedanigheid(hoedanigheid, tarieven);
    var uitleningen = normalizeUitleningenBedrag(hoedanigheid, Utils.safeField(entryObj, "Uitleningen"));
    var totaal = Utils.roundCurrency(bijdrage.bedrag + uitleningen);

    var lid = Utils.firstLink(entryObj, "Lid");
    var message = buildTransferMessage(
      Utils.safeField(lid, "Voornaam"),
      Utils.safeField(lid, "Naam"),
      bijdrage.label,
      uitleningen
    );
    var betaling = SepaQr.createTransferQR(totaal, message, rekening);

    var datum = Utils.toDate(Utils.safeField(entryObj, "Datum")) || Utils.toDate(referenceDate) || new Date();
    var lijst = Uitleningen.filterForLid(uitleningenEntries, lid, datum);
    var uitleningTarief = tarieven && typeof tarieven === "object" ? tarieven.uitlening : 0;

    return {
      bijdrage: bijdrage.bedrag,
      uitleningen: uitleningen,
      totaal: totaal,
      betaling: betaling,
      uitgeleendeSpellen: Uitleningen.formatUitgeleendeSpellen(lijst, uitleningTarief, datum)
    };
  }

  /**
   * Finds an existing Aanwezigheid entry for a Lid on targetDate (same calendar day), or null.
   *
   * Execute script in real time: No
   * @example Aanwezigheden.findForLidOnDate(libByName("Aanwezigheden").entries(), lid, datum);
   * @param {Array<object>|null} aanwezighedenEntries
   * @param {object|null} lid
   * @param {Date|string|number|null} targetDate
   * @returns {object|null}
   */
  function findForLidOnDate(aanwezighedenEntries, lid, targetDate) {
    var targetKey = Utils.dayKey(targetDate);
    if (!Utils.isArrayLike(aanwezighedenEntries) || !lid || targetKey === null) {
      return null;
    }
    for (var i = 0; i < aanwezighedenEntries.length; i++) {
      var item = aanwezighedenEntries[i];
      var linkedLid = Utils.firstLink(item, "Lid");
      if (!linkedLid || !Leden.isSame(lid, linkedLid)) {
        continue;
      }
      if (Utils.dayKey(Utils.safeField(item, "Datum")) === targetKey) {
        return item;
      }
    }
    return null;
  }

  /**
   * Returns true if the Lid has at least one Aanwezigheid entry strictly before targetDate
   * (or any linked Aanwezigheid when targetDate is unset).
   *
   * Execute script in real time: No
   * @example Aanwezigheden.hasPriorAanwezigheid(libByName("Aanwezigheden").entries(), lid, datum);
   * @param {Array<object>|null} aanwezighedenEntries
   * @param {object|null} lid
   * @param {Date|string|number|null} [targetDate]
   * @returns {boolean}
   */
  function hasPriorAanwezigheid(aanwezighedenEntries, lid, targetDate) {
    if (!Utils.isArrayLike(aanwezighedenEntries) || !lid) {
      return false;
    }
    var targetKey = Utils.dayKey(targetDate);
    for (var i = 0; i < aanwezighedenEntries.length; i++) {
      var item = aanwezighedenEntries[i];
      var linkedLid = Utils.firstLink(item, "Lid");
      if (!linkedLid || !Leden.isSame(lid, linkedLid)) {
        continue;
      }
      if (targetKey === null) {
        return true;
      }
      var itemKey = Utils.dayKey(Utils.safeField(item, "Datum"));
      if (itemKey !== null && itemKey < targetKey) {
        return true;
      }
    }
    return false;
  }

  function buildCheckInSummary(ctx) {
    var lines = [
      "Datum: " + formatDateDMY(ctx.datum),
      "Hoedanigheid: " + ctx.hoedanigheid
    ];
    if (ctx.hoedanigheidInfo) {
      lines.push(ctx.hoedanigheidInfo);
    }
    lines.push("");

    if (ctx.lidmaatschapPlan) {
      lines.push(
        (ctx.lidmaatschapPlan.isExtension ? "Verlenging lidmaatschap (" : "Lidmaatschap (") +
          ctx.lidmaatschapPlan.type +
          "): " +
          formatEuro(ctx.bijdrageBedrag)
      );
      lines.push(
        "Geldig: " +
          formatDateDMY(ctx.lidmaatschapPlan.start) +
          " t.e.m. " +
          formatDateDMY(ctx.lidmaatschapPlan.einde)
      );
    } else {
      lines.push("Avondbijdrage (" + ctx.hoedanigheid + "): " + formatEuro(ctx.bijdrageBedrag));
    }

    if (ctx.returnedCount > 0 || ctx.uitleningenBedrag > 0) {
      lines.push("Uitleningen (" + ctx.returnedCount + " teruggebracht): " + formatEuro(ctx.uitleningenBedrag));
    }

    lines.push("Totaal te betalen: " + formatEuro(ctx.totaal));

    if (ctx.lidmaatschapPlan && ctx.lidmaatschapPlan.needsAdditionalFamilyMembers) {
      lines.push("");
      lines.push("Let op: voeg overige gezinsleden nog toe aan dit lidmaatschap in Lidmaatschappen.");
    }

    if (ctx.gameLines.length > 0) {
      lines.push("");
      if (ctx.remainingOpenCount > 0) {
        lines.push(
          "Nog " +
            ctx.remainingOpenCount +
            " openstaande uitlening(en) (zet losse terugbrengingen eerst op Teruggebracht in Uitleningen):"
        );
      } else {
        lines.push("Overzicht spellen:");
      }
      for (var j = 0; j < ctx.gameLines.length; j++) {
        lines.push(ctx.gameLines[j]);
      }
    }

    lines.push("");
    if (ctx.totaal > 0) {
      lines.push(
        ctx.betaling
          ? "SEPA QR staat klaar op de nieuwe Aanwezigheid (open in Aanwezigheden op iOS)."
          : "Geen SEPA QR gegenereerd (controleer rekeninggegevens)."
      );
    } else {
      lines.push("Geen betaling vereist.");
    }

    return lines.join("\n");
  }

  /**
   * Resolves Hoedanigheid from an optional override ("Geen wijziging" or empty uses domain rules).
   *
   * Execute script in real time: No
   * @example Aanwezigheden.resolveHoedanigheid(arg("Hoedanigheid"), isActive, hasPriorVisit);
   * @param {string|null} requestedHoedanigheid
   * @param {boolean} hasActiveLidmaatschap
   * @param {boolean} hasPriorVisit
   * @returns {string}
   */
  function resolveHoedanigheid(requestedHoedanigheid, hasActiveLidmaatschap, hasPriorVisit) {
    var trimmed = Utils.cleanLine(requestedHoedanigheid);
    if (Object.prototype.hasOwnProperty.call(BIJDRAGE_CONFIG, trimmed)) {
      return trimmed;
    }
    if (hasActiveLidmaatschap) {
      return "Jaarlid";
    }
    return hasPriorVisit ? "Eénmalig" : "Eerste deelname";
  }

  /**
   * Builds a complete, side-effect-free check-in plan for the cross-platform Aanwezigheid Wizard.
   * Falls back to current date when both clubavondDatum and options.referenceDate are unset.
   *
   * Execute script in real time: Yes
   * @example Aanwezigheden.planCheckIn(entry(), arg("Datum"), opts);
   * @param {object|null} lid
   * @param {Date|string|number|null} clubavondDatum
   * @param {{ hoedanigheid?: string, alleUitleningenTerug?: boolean, beschrijving?: string, aanwezighedenEntries?: Array<object>, lidmaatschappenEntries?: Array<object>, uitleningenEntries?: Array<object>, tarieven?: object, rekening?: object, referenceDate?: Date|string|number }|null} [options]
   * @returns {object}
   */
  function planCheckIn(lid, clubavondDatum, options) {
    if (!lid || typeof lid !== "object" || typeof lid.field !== "function") {
      return {
        ok: false,
        duplicate: false,
        existingEntry: null,
        error: "Geen lid geselecteerd."
      };
    }

    var opts = options && typeof options === "object" ? options : {};
    var rawDate = Utils.toDate(clubavondDatum) || Utils.toDate(opts.referenceDate) || new Date();
    var datum = new Date(rawDate.getFullYear(), rawDate.getMonth(), rawDate.getDate());
    var datumKey = Utils.dayKey(datum);
    var lidNaam = Leden.fullName(lid);

    var existingEntry = findForLidOnDate(opts.aanwezighedenEntries, lid, datum);
    if (existingEntry) {
      return {
        ok: false,
        duplicate: true,
        existingEntry: existingEntry,
        error: (lidNaam || "Dit lid") + " is al ingecheckt op " + formatDateDMY(datum) + "."
      };
    }

    var activeLidmaatschap = Lidmaatschappen.findActiveForLid(opts.lidmaatschappenEntries, lid, datum);
    var activeEinde = activeLidmaatschap
      ? Lidmaatschappen.calculateEinde(Utils.safeField(activeLidmaatschap, "Start"))
      : null;
    var expiredLidmaatschap = activeLidmaatschap
      ? null
      : Lidmaatschappen.findLatestExpiredForLid(opts.lidmaatschappenEntries, lid, datum);
    var expiredEinde = expiredLidmaatschap
      ? Lidmaatschappen.calculateEinde(Utils.safeField(expiredLidmaatschap, "Start"))
      : null;
    var hasPriorVisit = hasPriorAanwezigheid(opts.aanwezighedenEntries, lid, datum);

    var requested = Utils.cleanLine(opts.hoedanigheid);
    var isOverride = Object.prototype.hasOwnProperty.call(BIJDRAGE_CONFIG, requested);
    var hoedanigheid = resolveHoedanigheid(requested, activeLidmaatschap !== null, hasPriorVisit);
    var hoedanigheidInfo = buildHoedanigheidInfo(
      hoedanigheid,
      isOverride,
      activeEinde,
      expiredEinde,
      hasPriorVisit
    );

    var lidmaatschapType = Object.prototype.hasOwnProperty.call(LIDMAATSCHAP_TYPE_BY_HOEDANIGHEID, hoedanigheid)
      ? LIDMAATSCHAP_TYPE_BY_HOEDANIGHEID[hoedanigheid]
      : null;
    var lidmaatschapPlan = lidmaatschapType
      ? Lidmaatschappen.buildRenewalPayload(
          opts.lidmaatschappenEntries,
          lid,
          lidmaatschapType,
          datum,
          opts.tarieven
        )
      : null;

    var openUitleningen = Uitleningen.filterOpenForLid(opts.uitleningenEntries, lid, datum);
    var uitleningenToReturn = Utils.toBoolean(opts.alleUitleningenTerug) ? openUitleningen : [];

    var relevantUitleningen = Uitleningen.filterForLid(opts.uitleningenEntries, lid, datum);
    var effectiveUitleningen = [];
    var returnedCount = 0;
    var remainingOpenCount = 0;

    for (var i = 0; i < relevantUitleningen.length; i++) {
      var loan = relevantUitleningen[i];
      var effectiveLoan = Utils.containsEntry(uitleningenToReturn, loan)
        ? wrapReturnedEntry(loan, datum)
        : loan;
      effectiveUitleningen.push(effectiveLoan);

      var inKey = Utils.dayKey(Utils.safeField(effectiveLoan, "In"));
      if (inKey !== null && inKey <= datumKey) {
        returnedCount += 1;
      } else {
        remainingOpenCount += 1;
      }
    }

    var tarieven = opts.tarieven && typeof opts.tarieven === "object" ? opts.tarieven : null;
    var uitleningTarief = tarieven ? tarieven.uitlening : 0;
    var rawLoanBedrag = Uitleningen.calculateBedrag(effectiveUitleningen, uitleningTarief, datum);
    var uitleningenBedrag = normalizeUitleningenBedrag(hoedanigheid, rawLoanBedrag);
    var uitgeleendeSpellen = Uitleningen.formatUitgeleendeSpellen(effectiveUitleningen, uitleningTarief, datum);
    var gameLines = Uitleningen.formatSpelLines(effectiveUitleningen, datum);

    var bijdrage = bijdrageForHoedanigheid(hoedanigheid, tarieven);
    var totaal = Utils.roundCurrency(bijdrage.bedrag + uitleningenBedrag);
    var betaling = createBetalingQR(
      Utils.safeField(lid, "Voornaam"),
      Utils.safeField(lid, "Naam"),
      hoedanigheid,
      uitleningenBedrag,
      tarieven,
      opts.rekening
    );

    var summaryTitle = lidNaam ? "Check-in: " + lidNaam : "Check-in voltooid";
    var summaryText = buildCheckInSummary({
      datum: datum,
      hoedanigheid: hoedanigheid,
      hoedanigheidInfo: hoedanigheidInfo,
      lidmaatschapPlan: lidmaatschapPlan,
      bijdrageBedrag: bijdrage.bedrag,
      returnedCount: returnedCount,
      uitleningenBedrag: uitleningenBedrag,
      totaal: totaal,
      remainingOpenCount: remainingOpenCount,
      gameLines: gameLines,
      betaling: betaling
    });

    return {
      ok: true,
      duplicate: false,
      existingEntry: null,
      error: "",
      datum: datum,
      lidNaam: lidNaam,
      hoedanigheid: hoedanigheid,
      hoedanigheidInfo: hoedanigheidInfo,
      isOverride: isOverride,
      hasActiveLidmaatschap: activeLidmaatschap !== null,
      hasPriorVisit: hasPriorVisit,
      lidmaatschap: lidmaatschapPlan,
      uitleningenToReturn: uitleningenToReturn,
      returnedUitleningenCount: returnedCount,
      openUitleningenCount: remainingOpenCount,
      aanwezigheid: {
        datum: datum,
        beschrijving: Utils.cleanLine(opts.beschrijving),
        hoedanigheid: hoedanigheid,
        bijdrage: bijdrage.bedrag,
        uitleningen: uitleningenBedrag,
        totaal: totaal,
        betaling: betaling,
        uitgeleendeSpellen: uitgeleendeSpellen
      },
      summaryTitle: summaryTitle,
      summaryText: summaryText
    };
  }

  /**
   * Executes the cross-platform Check-in Wizard using explicitly passed Memento handles:
   * plans the check-in, marks returned loans, creates optional Lidmaatschap and Aanwezigheid
   * using Memento-safe epoch-millisecond timestamps for Date fields, links entries, and
   * shows the iOS-safe summary dialog.
   *
   * Execute script in real time: Yes
   * @example Aanwezigheden.executeCheckIn({ lid: entry(), datum: arg("Datum"), hoedanigheid: arg("Hoedanigheid"), alleUitleningenTerug: arg("Alle uitleningen terug"), aanwezighedenLib: libByName("Aanwezigheden"), lidmaatschappenLib: libByName("Lidmaatschappen"), uitleningenLib: libByName("Uitleningen"), dialog: dialog, tarieven: tarieven, rekening: rekening });
   * @param {{ lid?: object, datum?: Date|string|number|null, hoedanigheid?: string, alleUitleningenTerug?: boolean, beschrijving?: string, aanwezighedenLib?: object, lidmaatschappenLib?: object, uitleningenLib?: object, dialog?: function, tarieven?: object, rekening?: object, referenceDate?: Date|string|number }|null} context
   * @returns {{ ok: boolean, error: string, plan: object|null, createdLidmaatschap: object|null, createdAanwezigheid: object|null }}
   */
  function executeCheckIn(context) {
    var ctx = context && typeof context === "object" ? context : {};
    var missingLibs = Utils.findMissingLibraries([
      { name: "Aanwezigheden", lib: ctx.aanwezighedenLib, write: true },
      { name: "Lidmaatschappen", lib: ctx.lidmaatschappenLib, write: true },
      { name: "Uitleningen", lib: ctx.uitleningenLib, write: false }
    ]);
    if (missingLibs.length > 0) {
      var accessError =
        "Geen toegang tot library: " +
        missingLibs.join(", ") +
        ". Controleer Permissions -> Library Access op dit toestel.";
      Utils.showDialog(ctx.dialog, "Check-in mislukt", accessError);
      return {
        ok: false,
        error: accessError,
        plan: null,
        createdLidmaatschap: null,
        createdAanwezigheid: null
      };
    }

    var plan = planCheckIn(ctx.lid, ctx.datum, {
      hoedanigheid: ctx.hoedanigheid,
      alleUitleningenTerug: ctx.alleUitleningenTerug,
      beschrijving: ctx.beschrijving,
      aanwezighedenEntries: ctx.aanwezighedenLib.entries(),
      lidmaatschappenEntries: ctx.lidmaatschappenLib.entries(),
      uitleningenEntries: ctx.uitleningenLib.entries(),
      tarieven: ctx.tarieven,
      rekening: ctx.rekening,
      referenceDate: ctx.referenceDate
    });

    if (!plan.ok) {
      var onSkipOk = function () {
        if (plan.existingEntry && typeof plan.existingEntry.show === "function") {
          plan.existingEntry.show();
        }
      };
      Utils.showDialog(ctx.dialog, "Check-in overgeslagen", plan.error, onSkipOk);
      return {
        ok: false,
        error: plan.error,
        plan: plan,
        createdLidmaatschap: null,
        createdAanwezigheid: null
      };
    }

    var datumMs = Utils.toMementoDateMs(plan.datum);
    for (var i = 0; i < plan.uitleningenToReturn.length; i++) {
      plan.uitleningenToReturn[i].set("In", datumMs);
      plan.uitleningenToReturn[i].set("Teruggebracht", "Ja");
    }

    var createdLidmaatschap = null;
    if (plan.lidmaatschap) {
      createdLidmaatschap = ctx.lidmaatschappenLib.create({
        "Start": Utils.toMementoDateMs(plan.lidmaatschap.start),
        "Lidgeld": plan.lidmaatschap.lidgeld
      });
      for (var j = 0; j < plan.lidmaatschap.leden.length; j++) {
        createdLidmaatschap.link("Lid/Leden", plan.lidmaatschap.leden[j]);
      }
    }

    var createdAanwezigheid = ctx.aanwezighedenLib.create({
      "Datum": Utils.toMementoDateMs(plan.aanwezigheid.datum),
      "Beschrijving": plan.aanwezigheid.beschrijving,
      "Hoedanigheid": plan.aanwezigheid.hoedanigheid,
      "Bijdrage": plan.aanwezigheid.bijdrage,
      "Uitleningen": plan.aanwezigheid.uitleningen,
      "Totaal": plan.aanwezigheid.totaal,
      "Betaling": plan.aanwezigheid.betaling,
      "Uitgeleende spellen": plan.aanwezigheid.uitgeleendeSpellen
    });
    createdAanwezigheid.link("Lid", ctx.lid);

    var onDoneOk = function () {
      if (createdAanwezigheid && typeof createdAanwezigheid.show === "function") {
        createdAanwezigheid.show();
      }
    };
    Utils.showDialog(ctx.dialog, plan.summaryTitle, plan.summaryText, onDoneOk);

    return {
      ok: true,
      error: "",
      plan: plan,
      createdLidmaatschap: createdLidmaatschap,
      createdAanwezigheid: createdAanwezigheid
    };
  }

  return {
    bijdrageForHoedanigheid: bijdrageForHoedanigheid,
    normalizeUitleningenBedrag: normalizeUitleningenBedrag,
    createBetalingQR: createBetalingQR,
    calculateReadOnlyFields: calculateReadOnlyFields,
    findForLidOnDate: findForLidOnDate,
    hasPriorAanwezigheid: hasPriorAanwezigheid,
    resolveHoedanigheid: resolveHoedanigheid,
    planCheckIn: planCheckIn,
    executeCheckIn: executeCheckIn
  };
})();
