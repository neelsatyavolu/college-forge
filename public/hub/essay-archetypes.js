// The Essays tab's writing totals, deadlines and prompt types.
// Plain script so the Essays tab and the node tests share it.
(function (root) {
  var deadlinePlan = root.cfDeadlinePlan || (typeof require === "function" ? require("./deadline-plan.js") : null);

  // Checked in order; the first match wins. The label is read with the prompt
  // because scraped labels often name the type ("Why This Major Short Response").
  var ARCHETYPES = [
    { id: "personal", label: "Personal statement" },
    { id: "additional", label: "Additional information" },
    { id: "why-major", label: "Why this major" },
    { id: "why-us", label: "Why this school" },
    { id: "short", label: "Short takes" },
    { id: "community", label: "Community and identity" },
    { id: "challenge", label: "Challenge or disagreement" },
    { id: "activity", label: "Activity" },
    { id: "curiosity", label: "Intellectual curiosity" },
    { id: "other", label: "Other prompts" },
  ];
  var PATTERNS = {
    additional: /additional info|anything else|special circumstances|change in your grades|context (that )?we should|not (otherwise )?reflected|would like (us|the (admissions )?committee) to know|covid/i,
    "why-major": /why this major|intended (major|program)|(selected|chosen|first[- ]choice|intended) (major|academic program|program of study|area of study)|chosen this major|program of study|why .{0,30}\bstudy\b|educational plans|areas? of study|academic (interest|areas?)|(academic|career|professional) goals|(interest|interested) in (your |the )?[\w-]*\s?(choice )?major|what draws you to the subject|interest in (studying|the major)/i,
    "why-us": /^why\b|why this college|why (are you applying|did you choose|do you want|you want)|good (match|fit)|best fit|attract(s)? you|appeal(s)? to you|interested in attending|motivated you to apply|reasons for (choosing|wishing to enroll)|during your college search|thrive (in|at)|how did you (first )?learn about/i,
    community: /divers|communit|identity|background|culture|belong|difference/i,
    challenge: /challeng|obstacle|setback|failure|disagree|viewpoint|conflict|difficult|harder than you expected|changing beliefs|changed your mind/i,
    activity: /activit|extracurricular|work experience|employment|commitment outside|leadership|service|job you hold|responsibilit/i,
    curiosity: /intellectual|curio|\bideas?\b|track of time|question|problem|excite|learn more|\btexts?\b/i,
  };
  var SHORT_WORDS = 50;
  var SHORT_CHARACTERS = 350;

  function isCharacters(it) { return /character/i.test((it && it.unit) || ""); }

  /** The archetype id for one essay prompt. */
  function archetypeOf(it) {
    if (/^ca-ps-/.test(it.id || "")) return "personal";
    var text = (it.label || "") + "\n" + (it.prompt || "");
    if (PATTERNS.additional.test(text)) return "additional";
    if (PATTERNS["why-major"].test(text)) return "why-major";
    if (PATTERNS["why-us"].test(it.label || "") || PATTERNS["why-us"].test(it.prompt || "")) return "why-us";
    if (it.limit > 0 && it.limit <= (isCharacters(it) ? SHORT_CHARACTERS : SHORT_WORDS)) return "short";
    var kinds = ["community", "challenge", "activity", "curiosity"];
    // A label that names the type ("Intellectual Curiosity Short Response") beats the prompt's wording.
    for (var i = 0; i < kinds.length; i++) if (PATTERNS[kinds[i]].test(it.label || "")) return kinds[i];
    for (var j = 0; j < kinds.length; j++) if (PATTERNS[kinds[j]].test(text)) return kinds[j];
    return "other";
  }

  /** Prompts the student doesn't have to answer: optional ones and ones only for some programs. */
  function isOptional(it) {
    if (it.required === false) return true;
    if (/\(optional\)|only if this applies/i.test(it.label || "")) return true;
    return /^optional\b/i.test(it.prompt || "");
  }

  // Common App: write one personal statement. UC: answer 4 of the 8 PIQs.
  // For prompts saved before these sets carried chooseGroup.
  var DEFAULT_CHOICE = [
    { id: /^ca-ps-/, group: "common", choose: 1 },
    { id: /^uc-piq-/, group: "uc", choose: 4 },
  ];
  function choiceOf(it) {
    if (it.chooseGroup && it.choose > 0) return { group: it.chooseGroup, choose: it.choose };
    for (var i = 0; i < DEFAULT_CHOICE.length; i++) if (DEFAULT_CHOICE[i].id.test(it.id || "")) return DEFAULT_CHOICE[i];
    return null;
  }

  /**
   * Hidden by the student (opts.hidden: id → true), or a Common App personal essay prompt other than the
   * chosen one (opts.commonAppPrompt). Matches isEssayHidden in lib/essay-tools.ts.
   */
  function isHidden(it, opts) {
    opts = opts || {};
    if (opts.hidden && opts.hidden[it.id]) return true;
    var choice = choiceOf(it);
    return !!(opts.commonAppPrompt && choice && choice.group === "common" && it.id !== opts.commonAppPrompt);
  }

  /** The items a group shows and counts, with hidden ones left out. */
  function visibleItems(items, opts) {
    return (items || []).filter(function (it) { return !isHidden(it, opts); });
  }

  /** Choose-N sets where the student picks more than one prompt (UC: 4 of 8), in item order. */
  function pickSets(items) {
    var sets = [];
    var byGroup = {};
    (items || []).forEach(function (it) {
      var choice = choiceOf(it);
      if (!choice || choice.choose < 2) return;
      var set = byGroup[choice.group];
      if (!set) { set = byGroup[choice.group] = { group: choice.group, choose: choice.choose, items: [] }; sets.push(set); }
      set.items.push(it);
    });
    return sets;
  }

  /** essayHidden patch for a set: the picked prompts shown, every other one hidden. */
  function pickPatch(setItems, pickedIds) {
    var patch = {};
    (setItems || []).forEach(function (it) { patch[it.id] = pickedIds.indexOf(it.id) >= 0 ? null : true; });
    return patch;
  }

  /**
   * The draft cut into runs for highlighting: each flagged sentence still found in the text (first match,
   * in order, no overlaps) is a marked run. Sentences the student has since edited away are skipped.
   */
  function markSegments(text, sentences) {
    text = String(text || "");
    if (!text) return [];
    var ranges = [];
    (sentences || []).forEach(function (s) {
      var needle = String(s || "").trim();
      if (!needle) return;
      var from = 0;
      while (from <= text.length) {
        var at = text.indexOf(needle, from);
        if (at < 0) return;
        var end = at + needle.length;
        var overlaps = ranges.some(function (r) { return at < r[1] && end > r[0]; });
        if (!overlaps) { ranges.push([at, end]); return; }
        from = at + 1;
      }
    });
    ranges.sort(function (a, b) { return a[0] - b[0]; });
    var out = [];
    var pos = 0;
    ranges.forEach(function (r) {
      if (r[0] > pos) out.push({ text: text.slice(pos, r[0]), mark: false });
      out.push({ text: text.slice(r[0], r[1]), mark: true });
      pos = r[1];
    });
    if (pos < text.length) out.push({ text: text.slice(pos), mark: false });
    return out;
  }

  /**
   * A school whose prompts belong to different colleges or programs (Cornell's colleges, Tufts' schools): the
   * audiences in prompt order, and whether some prompts are for everyone. Null with fewer than two audiences.
   */
  function audienceSet(items) {
    var audiences = [];
    var shared = false;
    (items || []).forEach(function (it) {
      if (!it.audience) { shared = true; return; }
      if (audiences.indexOf(it.audience) < 0) audiences.push(it.audience);
    });
    if (audiences.length >= 2) return { audiences: audiences, shared: shared };
    // One program beside prompts for everyone (an honors college): the student opts in or out.
    return audiences.length === 1 && shared ? { audiences: audiences, shared: true, single: true } : null;
  }

  /** essayHidden patch for choosing `audience` ("" for none of them): its prompts shown, other programs' hidden. */
  function audiencePatch(items, audience) {
    var patch = {};
    (items || []).forEach(function (it) { if (it.audience) patch[it.id] = it.audience === audience ? null : true; });
    return patch;
  }

  /** The audience the student chose, "" for none of them, or null while nothing is chosen. */
  function chosenAudience(items, hidden) {
    hidden = hidden || {};
    var shown = [];
    var anyHidden = false;
    (items || []).forEach(function (it) {
      if (!it.audience) return;
      if (hidden[it.id]) anyHidden = true;
      else if (shown.indexOf(it.audience) < 0) shown.push(it.audience);
    });
    if (!anyHidden) return null;
    return shown.length === 1 ? shown[0] : shown.length === 0 ? "" : null;
  }

  /**
   * A prompt's sidebar label: without its college prefix (the group's college picker says which college) and
   * with "(optional)" / "(only if this applies to you)" as a short tag instead of label text.
   */
  function sidebarLabel(it) {
    var text = String((it && it.label) || "").trim();
    var applies = /\s*\(only if this applies to you\)$/i.test(text);
    var optional = /\s*\(optional\)$/i.test(text);
    text = text.replace(/\s*\((only if this applies to you|optional)\)$/i, "").trim();
    var audience = it && it.audience ? String(it.audience).trim() : "";
    var forCollege = false;
    if (audience && text.toLowerCase().indexOf(audience.toLowerCase() + ":") === 0) {
      text = text.slice(audience.length + 1).trim();
      forCollege = true;
    } else if (audience && text.toLowerCase() === audience.toLowerCase()) {
      forCollege = true;
    }
    var tag = optional ? "Optional" : applies && !forCollege ? "If it applies" : "";
    return { text: text, tag: tag };
  }

  var SHORT_NAME_MAX = 28;

  /** A UC campus by its place: "University of California, Los Angeles" (or a cut short name) is "Los Angeles". */
  function campusName(c) {
    var full = String((c && (c.name || c.short || c.slug)) || "").trim();
    var place = full.replace(/^University of California[\s,–-]*/i, "").trim();
    return place || full;
  }

  /**
   * A school's sidebar title and subtitle: the full name when the stored short name was cut to fit, and no
   * subtitle when it only repeats the title. "--" in catalog names reads as an en dash.
   */
  function schoolTitle(c) {
    var name = String((c && c.name) || "").replace(/\s*--\s*/g, "–").trim();
    var short = String((c && c.short) || "").trim();
    if (!short) return { title: name, subtitle: null };
    var raw = String(c.name || "");
    if (raw && raw.indexOf(short) === 0 && raw.length > short.length) {
      var next = raw.charAt(short.length);
      // Stored short names stop at 28 characters, sometimes mid-word and sometimes between words ("Washington University in St.").
      var cut = /[A-Za-z0-9]/.test(next) || short.length >= SHORT_NAME_MAX - 1;
      return { title: cut ? name : short, subtitle: null };
    }
    return { title: short, subtitle: name && name !== short ? name : null };
  }

  /**
   * The essay as the student answers it: when they picked an option of a choose-one prompt and that option
   * states its own total limit ("(150 word limit)", "250 characters maximum"), that limit applies. A per-line
   * or per-title limit isn't a total, so the prompt's limit stays.
   */
  function withChosenOption(it, choice) {
    if (!it || !it.options || typeof choice !== "number" || !it.options[choice]) return it;
    var text = String(it.options[choice]);
    var m = text.match(/(\d{2,5})[-\s]*(word|character)s?\b(?:\s*(?:limit|max(?:imum)?))?(?!\s*per\b)([^)]*)/i);
    if (!m || /\bper\b/i.test(m[3] || "") || /\bper\s+(line|title|item|book|answer|entry)\b/i.test(text.slice(m.index))) return it;
    var limit = Number(m[1]);
    var unit = /^char/i.test(m[2]) ? "characters" : "words";
    if (!limit || (limit === it.limit && unit === it.unit)) return it;
    return Object.assign({}, it, { limit: limit, unit: unit });
  }

  var UC_APPLICATION_SLUG = "uc-application";

  /** A University of California campus; they share one UC Application essay group. */
  function isUcCampus(c) {
    if (!c) return false;
    var slug = (c.slug || "").toLowerCase();
    var name = ((c.name || "") + " " + (c.short || "")).toLowerCase();
    if (slug.indexOf("university-of-california-") === 0) return true;
    if (slug === "ucla" || slug === "ucb" || slug === "ucsd" || slug === "uc-berkeley") return true;
    if (/\buniversity of california\b/.test(name)) return true;
    if (/\buc\s+(berkeley|los angeles|san diego|davis|irvine|santa barbara|santa cruz|riverside|merced)\b/.test(name)) return true;
    return name.trim() === "ucla";
  }

  /** A Cal State campus: one Cal State Apply application, no essays (isCsuCampus in lib/seed-college-list.ts). */
  var CSU_CAMPUSES = "bakersfield|channel islands|chico|dominguez hills|east bay|fresno|fullerton|humboldt|long beach|los angeles|maritime academy|monterey bay|northridge|pomona|sacramento|san bernardino|san marcos|stanislaus|san diego|san francisco|san jose|san jos\u00e9|sonoma|san luis obispo";
  var CSU_NAME = new RegExp(
    "\\b(california state university|cal state|csu)[\\s,-]+(" + CSU_CAMPUSES + ")\\b" +
    "|\\b(california state polytechnic university|cal poly)\\b" +
    "|\\b(california polytechnic state university)\\b" +
    "|\\b(san diego|san francisco|san jose|san jos\u00e9|sonoma|fresno|sacramento|chico|humboldt) state( university)?\\b" +
    "|\\bcalifornia maritime academy\\b", "i");
  function isCsuCampus(c) {
    if (!c) return false;
    return CSU_NAME.test((c.name || "") + " " + (c.short || "") + " " + String(c.slug || "").replace(/-/g, " "));
  }

  /** Applications a list is: all UC campuses together are one, and so are all Cal State campuses. */
  function applicationCount(list) {
    var n = 0, uc = false, csu = false;
    (list || []).forEach(function (c) { if (isUcCampus(c)) uc = true; else if (isCsuCampus(c)) csu = true; else n++; });
    return n + (uc ? 1 : 0) + (csu ? 1 : 0);
  }

  /** The Essays group a school writes in (essayGroupKey in lib/essay-supplements.ts): its slug, or the UC Application. */
  function essayGroupKey(c) {
    if (isUcCampus(c)) return UC_APPLICATION_SLUG;
    return (c && c.slug) || null;
  }

  /** True when the student opted this group's school out of supplements (opts.essaySchools: key -> false). */
  function isSchoolSkipped(key, opts) {
    return !!(key && key !== "common" && opts && opts.essaySchools && opts.essaySchools[key] === false);
  }

  /**
   * The schools the student can write supplements for, one row per Essays group: each non-UC list school,
   * and one UC Application row for all UC campuses. `writing` is false for an opted-out school.
   */
  function essaySchools(colleges, opts) {
    var rows = [];
    var uc = null;
    var seen = {};
    (colleges || []).forEach(function (c) {
      var key = essayGroupKey(c);
      if (!key) return;
      // Two list rows on one slug share one Essays group, so they share one row here.
      if (seen[key] && key !== UC_APPLICATION_SLUG) return;
      seen[key] = true;
      if (key === UC_APPLICATION_SLUG) {
        if (!uc) { uc = { key: key, title: "UC Application", campuses: [] }; rows.push(uc); }
        uc.campuses.push(campusName(c));
        return;
      }
      rows.push({ key: key, title: schoolTitle(c).title || key, campuses: [] });
    });
    return rows.map(function (r) { return { key: r.key, title: r.title, subtitle: r.campuses.join(" · "), writing: !isSchoolSkipped(r.key, opts) }; });
  }

  function wordCount(s) { var t = String(s || "").trim(); return t ? t.split(/\s+/).length : 0; }
  function countOf(it, text) { return isCharacters(it) ? Array.from(String(text || "")).length : wordCount(text); }

  /**
   * The essays the student has to write: required prompts, plus the N picks of each
   * choose-N set. Final prompts are picked first, then started ones, then the longest.
   * Hidden essays and schools the student isn't writing for don't count, and a chosen Common App
   * prompt is the set's one pick.
   */
  function requiredItems(groups, drafts, status, opts) {
    var out = [];
    (groups || []).forEach(function (group) {
      if (group.kind === "orphan" || isSchoolSkipped(group.key, opts)) return;
      var sets = {};
      visibleItems(group.items, opts).forEach(function (it) {
        var choice = choiceOf(it);
        if (choice) {
          var set = sets[choice.group] || (sets[choice.group] = { choose: choice.choose, items: [] });
          set.items.push(it);
        } else if (!isOptional(it)) out.push(it);
      });
      Object.keys(sets).forEach(function (key) {
        var set = sets[key];
        var isFinal = function (it) { return status[it.id] === "final" ? 1 : 0; };
        var picks = set.items.slice().sort(function (a, b) {
          return isFinal(b) - isFinal(a) || countOf(b, drafts[b.id]) - countOf(a, drafts[a.id]) || b.limit - a.limit;
        });
        out = out.concat(picks.slice(0, set.choose));
      });
    });
    return out;
  }

  /** Counts for the summary strip. Words cover word-limit prompts only, each capped at its limit. */
  function writingTotals(groups, drafts, status, opts) {
    drafts = drafts || {};
    status = status || {};
    var items = requiredItems(groups, drafts, status, opts);
    var totals = { required: items.length, drafted: 0, final: 0, wordsWritten: 0, wordsRequired: 0 };
    items.forEach(function (it) {
      var count = countOf(it, drafts[it.id]);
      // Final essays count as drafted too.
      if (status[it.id] === "final") totals.final += 1;
      if (count > 0 || status[it.id] === "final") totals.drafted += 1;
      if (!isCharacters(it)) {
        totals.wordsRequired += it.limit;
        totals.wordsWritten += Math.min(count, it.limit);
      }
    });
    return totals;
  }

  var ROUND_LABELS = { ED: 1, REA: 1, EA: 1, RD: 1, Rolling: 1, Priority: 1 };

  /** The earliest application deadline on or after today across these colleges, for each one's chosen round. */
  function nextDeadline(colleges, todayIso) {
    var best = null;
    (colleges || []).forEach(function (college) {
      var dates = deadlinePlan ? deadlinePlan.planDeadlines(college) : (college.deadlines || []);
      dates.forEach(function (d) {
        if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d.date || "") || d.date < todayIso) return;
        var round = deadlinePlan ? deadlinePlan.deadlineTone(d.plan).label : "";
        if (deadlinePlan && !ROUND_LABELS[round]) return;
        if (!best || d.date < best.date) best = { date: d.date, round: round, college: college };
      });
    });
    return best;
  }

  /** Word-equivalent limit for sorting (about six characters a word). */
  function sortLimit(it) { return isCharacters(it) ? it.limit / 6 : it.limit; }

  /** Sections for the "By prompt type" view, in ARCHETYPES order, each sorted longest limit first. */
  function byPromptType(items) {
    return ARCHETYPES.map(function (a) {
      var matching = items.filter(function (it) { return archetypeOf(it) === a.id; });
      return { id: a.id, label: a.label, items: matching.sort(function (x, y) { return sortLimit(y) - sortLimit(x); }) };
    }).filter(function (s) { return s.items.length > 0; });
  }

  var api = {
    ARCHETYPES: ARCHETYPES,
    archetypeOf: archetypeOf,
    isOptional: isOptional,
    isHidden: isHidden,
    visibleItems: visibleItems,
    pickSets: pickSets,
    pickPatch: pickPatch,
    markSegments: markSegments,
    sidebarLabel: sidebarLabel,
    withChosenOption: withChosenOption,
    schoolTitle: schoolTitle,
    campusName: campusName,
    audienceSet: audienceSet,
    audiencePatch: audiencePatch,
    chosenAudience: chosenAudience,
    isUcCampus: isUcCampus,
    isCsuCampus: isCsuCampus,
    applicationCount: applicationCount,
    essayGroupKey: essayGroupKey,
    isSchoolSkipped: isSchoolSkipped,
    essaySchools: essaySchools,
    requiredItems: requiredItems,
    writingTotals: writingTotals,
    nextDeadline: nextDeadline,
    byPromptType: byPromptType,
  };
  root.cfEssayArchetypes = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
