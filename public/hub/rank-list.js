// Helpers for the ranking pages: matching the names students write to a list's schools, the "Rank + chances"
// order and the copied list. The ranking itself is computed on the server (lib/forge-ranking.ts).
// Plain script so the hub, the server and the node tests share it.
(function (root) {
  // Campus suffixes in the ranking file's full names ("Ohio State University-Main Campus").
  var CAMPUS = / (main campus|campus immersion|pittsburgh campus|seattle campus)$/;
  // The campus a system's bare name means.
  var FLAGSHIP = /^(new brunswick|main campus|ann arbor|twin cities|college station|university park|columbus|west lafayette|urbana champaign|college park|chapel hill|amherst|austin|madison|seattle|pittsburgh|storrs|knoxville|columbia|athens|norman|lincoln|lawrence|boulder)$/;

  function norm(name) {
    return String(name || "").normalize("NFD").replace(/[\u0300-\u036f\u02bb]/g, "").toLowerCase()
      .replace(/[‐-―-]/g, " ")
      .replace(/[.,'’]/g, "")
      .replace(/\b(the|at)\b/g, " ")
      .replace(/\s+/g, " ").trim();
  }

  // Nicknames students write, as the lists spell them.
  var NICKNAMES = [
    [/^cal poly pomona$/, "california state polytechnic university pomona"],
    [/^cal poly( san luis obispo| slo)?$/, "california polytechnic state university san luis obispo"],
    [/^cal poly humboldt$/, "california state polytechnic university humboldt"],
    [/^cal state (la|los angeles)$/, "california state university los angeles"],
    [/^(cal state|csu) (.+)$/, "california state university $2"],
    [/^(chico|fresno|sacramento|stanislaus) state$/, "california state university $1"],
    [/^umass (.+)$/, "university of massachusetts $1"],
    [/^unc (.+)$/, "university of north carolina $1"],
    [/^uc (.+)$/, "university of california $1"],
    [/^(penn|pennsylvania) state$/, "pennsylvania state university"],
    [/^umbc$/, "university of maryland baltimore county"],
  ];

  /** The ranking school for an application name, or null when none or several fit. */
  function matchSchool(appName, schools) {
    var hit = matchName(norm(appName), schools);
    if (hit) return hit;
    for (var i = 0; i < NICKNAMES.length; i++) {
      var n = norm(appName);
      if (NICKNAMES[i][0].test(n)) return matchName(n.replace(NICKNAMES[i][0], NICKNAMES[i][1]), schools);
    }
    return null;
  }

  function matchName(n, schools) {
    if (!n) return null;
    var exact = schools.filter(function (s) { return norm(s.name) === n || norm(s.full).replace(CAMPUS, "") === n; });
    if (exact.length === 1) return exact[0];
    // "University of Michigan" for "University of Michigan-Ann Arbor".
    var prefix = schools.filter(function (s) { return norm(s.full).indexOf(n + " ") === 0; });
    if (prefix.length === 1) return prefix[0];
    // "Rutgers University" fits New Brunswick, Newark and Camden: the flagship campus is meant.
    var flagship = prefix.filter(function (s) { return FLAGSHIP.test(norm(s.full).slice(n.length + 1)); });
    return flagship.length === 1 ? flagship[0] : null;
  }

  /**
   * The "Rank + chances" order: each school's rank divided by the student's chance there,
   * so a #10 school at 50% sits level with a #20 school at 100%. An admission counts as 100%.
   * `rows` are {app, avg}, avg being the school's rank or null; `chanceOf(app)` gives the estimated percent, or null.
   * Then come ranked schools with no estimate (in rank order), denied or withdrawn ones, and unranked ones.
   * Returns new rows with `chance` (percent or null) and `score` (null when not scored).
   */
  function chanceOrder(rows, chanceOf) {
    var out = rows.map(function (r, i) {
      var closed = r.app.stage === "denied" || r.app.stage === "closed";
      var est = r.app.stage === "admitted" ? 100 : closed ? null : chanceOf(r.app);
      var chance = typeof est === "number" && est > 0 ? Math.min(100, est) : null;
      var score = r.avg != null && chance != null ? r.avg / (chance / 100) : null;
      var group = r.avg == null ? 3 : score != null ? 0 : closed ? 2 : 1;
      return Object.assign({}, r, { chance: chance, score: score, group: group, at: i });
    });
    return out.sort(function (a, b) {
      return a.group - b.group || (a.group === 0 ? a.score - b.score : 0) || a.at - b.at;
    });
  }

  var UC_NAME = /^(university of california|uc )/i;
  // Restrictive early action is still early action for this list.
  var ROUND_LABEL = { ED: "ED1", ED2: "ED2", EA: "EA", REA: "EA", RD: "RD", Rolling: "Rolling" };

  /** "Cornell University - ED1", one line per school in list order; UC campuses say "UC". */
  function copyText(rows) {
    return rows.map(function (r) {
      var round = UC_NAME.test(r.app.name) ? "UC" : ROUND_LABEL[r.app.round] || "";
      return round ? r.app.name + " - " + round : r.app.name;
    }).join("\n");
  }

  var api = { matchSchool: matchSchool, chanceOrder: chanceOrder, copyText: copyText };
  root.cfRankList = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
