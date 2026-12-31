// The Official rankings tab: U.S. News, liberal arts, Forbes, Niche, WSJ and Princeton Review lists as published,
// each school expandable to its facts and its ranks on the other lists, and Pay: every four-year college ordered
// by the federal median pay of its graduates and nothing else.

const OFFICIAL_LISTS = [
  { id: "forge", label: "Forge", title: "Forge ranking, all majors", top: 171 },
  { id: "usn", label: "U.S. News", title: "U.S. News National Universities", top: 100 },
  { id: "lac", label: "Liberal arts", title: "U.S. News National Liberal Arts Colleges", top: 50 },
  { id: "forbes", label: "Forbes", title: "Forbes America’s Top Colleges", top: 100 },
  { id: "niche", label: "Niche", title: "Niche Best Colleges in America", top: 100 },
  { id: "wsj", label: "WSJ", title: "WSJ/College Pulse Best Colleges in the U.S.", top: 100 },
  { id: "prPublic", label: "Best value public", title: "Princeton Review Top 50 Best Value Colleges (Public)", top: 50 },
  { id: "prPrivate", label: "Best value private", title: "Princeton Review Top 50 Best Value Colleges (Private)", top: 50 },
  { id: "pay", label: "Pay", title: "Median pay after graduating" },
];
const OTHER_LABEL = {
  usn: "U.S. News", lac: "U.S. News liberal arts", forbes: "Forbes", niche: "Niche", wsj: "WSJ",
  prPublic: "Princeton Review Best Value (public)", prPrivate: "Princeton Review Best Value (private)",
};
// The editions object names the Princeton Review once and the liberal arts list under U.S. News.
const EDITION_KEY = { lac: "usn", prPublic: "pr", prPrivate: "pr" };
const OFFICIAL_TAB_KEY = "cf.officialRankings.list";

function useOfficialRankings() {
  const [state, setState] = React.useState({ data: null, error: false });
  React.useEffect(() => {
    let live = true;
    fetch("/data/official-rankings.json")
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((j) => { if (live) setState({ data: j && j.lists ? j : null, error: !(j && j.lists) }); })
      .catch(() => { if (live) setState({ data: null, error: true }); });
    return () => { live = false; };
  }, []);
  return state;
}

// Explore's catalog, to link a ranked school to its Explore page and add it to the shortlist.
// Null until it has loaded: the lists wait for it, so their links don't push rows around when they arrive.
// Names match loosely: "University of Michigan--Ann Arbor" and "University of Michigan Ann Arbor" are one key.
const nameKey = (n) => String(n || "").toLowerCase().replace(/&/g, "and").replace(/\bthe\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
function useExploreCatalog() {
  const [byName, setByName] = React.useState(null);
  React.useEffect(() => {
    let live = true;
    fetch("/api/colleges/search?browse=1", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!live) return;
        const map = new Map();
        for (const c of (j && Array.isArray(j.data) ? j.data : [])) {
          map.set(nameKey(c.name) + "|" + ((c.f && c.f.state) || ""), c);
          if (!map.has(nameKey(c.name))) map.set(nameKey(c.name), c);
        }
        setByName(map);
      })
      .catch(() => { if (live) setByName(new Map()); }); // The lists still show, without their Explore links.
    return () => { live = false; };
  }, []);
  return byName;
}
const catalogFor = (byName, r) => (byName ? byName.get(nameKey(r.name) + "|" + (r.state || "")) || byName.get(nameKey(r.name)) || null : null);

const fmtMoney =(n) => (n == null ? null : "$" + Math.round(n).toLocaleString("en-US"));
const fmtCount = (n) => (n == null ? null : Math.round(n).toLocaleString("en-US"));

function OfficialFacts({ row, listId }) {
  const f = row.facts || {};
  const facts = [
    ["Admit rate", f.admitRate == null ? null : `${f.admitRate}%`],
    ["SAT middle 50%", f.sat],
    ["Sticker cost / yr", fmtMoney(f.cost)],
    ["Median salary (Forbes)", fmtMoney(f.salary)],
    ["Undergraduates", fmtCount(f.undergrads)],
    ["Setting", f.setting],
  ];
  if (listId === "niche" && row.reviews) facts.push(["Niche reviews", row.stars ? `${row.stars} ★ from ${fmtCount(row.reviews)}` : fmtCount(row.reviews)]);
  const shown = facts.filter(([, v]) => v);
  const others = Object.entries(row.elsewhere || {});
  return (
    <div className="cf-orank__details">
      {shown.length ? (
        <dl className="cf-orank__facts">
          {shown.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      ) : <p className="cf-help">No admissions or cost figures on file for this school.</p>}
      <p className="cf-orank__others">
        {others.length
          ? <React.Fragment>Also ranked: {others.map(([id, r], i) => <span key={id}>{i ? " · " : ""}{OTHER_LABEL[id]} <b>#{r}</b></span>)}</React.Fragment>
          : "Not on the other lists here."}
        {f.website ? <React.Fragment>{" · "}<a href={"https://" + f.website} target="_blank" rel="noopener noreferrer">{f.website.replace(/^www\./, "")}</a></React.Fragment> : null}
      </p>
    </div>
  );
}

/** Open in Explore and + Add to shortlist, for a school Explore's catalog knows. */
function OfficialActions({ school, onList, busy, onAdd }) {
  // Every row keeps the column, so figures line up and nothing moves when the catalog arrives.
  if (!school) return <span className="cf-orank__actions" />;
  return (
    <span className="cf-orank__actions">
      <a className="cf-link-btn" href={window.cfExplore.exploreHash(school)}>Open in Explore</a>
      {onList ? <span className="cf-orank__saved">On your shortlist ✓</span>
        : <button type="button" className="cf-link-btn" disabled={busy} onClick={() => onAdd(school)}>{busy ? "Saving…" : "+ Add to shortlist"}</button>}
    </span>
  );
}

/** Blank rows in the list's own shape while a list loads. */
function OfficialSkeleton({ pay }) {
  const bar = (width) => <span className="cf-skel" style={{ width }} />;
  return (
    <ol className="cf-apps-list cf-orank" data-skeleton="" aria-hidden="true">
      {Array.from({ length: 12 }, (_, i) => (
        <li key={i} className="cf-orank__item"><div className="cf-orank__line">
          <div className={"cf-orank__row" + (pay ? " fl-payrow" : "")}>
            <span className="cf-orank__pos">{bar("14px")}</span><span className="cf-skel cf-orank__skelmark" /><span className="cf-orank__name">{bar("38%")}</span>
            {pay ? <span className="fl-row__num"><b>{bar("56px")}</b><small>{bar("20px")}</small></span> : <><span className="cf-orank__place">{bar("90px")}</span><span /></>}
          </div>
          <span className="cf-orank__actions"><span className="cf-link-btn">{bar("88px")}</span><span className="cf-link-btn">{bar("96px")}</span></span>
        </div></li>
      ))}
    </ol>
  );
}

const PAY_STEP = 100;

/** Colleges by published federal pay, overall or in one major. Nothing is estimated: a withheld figure isn't listed. */
function PayRanking({ ready, actionsFor, addError }) {
  const { SchoolMark } = window.cfApp;
  const [major, setMajor] = React.useState("");
  const [state, setState] = React.useState({ data: null, error: "" });
  const [query, setQuery] = React.useState("");
  const [shown, setShown] = React.useState(PAY_STEP);
  React.useEffect(() => {
    let live = true;
    setShown(PAY_STEP);
    fetch("/api/rankings/pay" + (major ? "?major=" + encodeURIComponent(major) : ""), { credentials: "same-origin" })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error); return j; })
      .then((data) => { if (live) setState({ data, error: "" }); })
      .catch(() => { if (live) setState((s) => ({ ...s, error: "Couldn’t load the pay list. Reload the page to try again." })); });
    return () => { live = false; };
  }, [major]);
  const { data, error } = state;
  const q = nameKey(query);
  const rows = data ? data.rows.filter((r) => !q || nameKey([r.name, r.city, r.state].join(" ")).includes(q)) : [];
  return (
    <section aria-label="Colleges by pay">
      <div className="cf-orank__bar">
        <label className="fl-select">Major <select value={major} onChange={(e) => setMajor(e.target.value)}>
          <option value="">All majors</option>
          {(data ? data.majors : []).map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
        </select></label>
        <label className="cf-orank__search"><span className="cf-sr-only">Search this list</span><input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setShown(PAY_STEP); }} placeholder="Search this list" /></label>
      </div>
      {[error, addError].filter(Boolean).map((m) => <p key={m} role="alert" className="cf-help" style={{ color: "var(--bad)" }}>{m}</p>)}
      <p className="cf-help cf-orank__about">Median pay {(data ? data.major : major) ? 4 : 5} years after graduating, as published: not adjusted for major mix or cost of living.{data ? ` ${data.rows.length.toLocaleString("en-US")} colleges.` : ""}</p>
      {!error && !(data && ready) ? <><p className="cf-sr-only" role="status">Loading pay…</p><OfficialSkeleton pay /></> : null}
      {data && !ready ? null : rows.length ? <ol className="cf-apps-list cf-orank">
        {rows.slice(0, shown).map((r) => (
          <li key={r.id} className="cf-orank__item"><div className="cf-orank__line">
            <div className="cf-orank__row fl-payrow">
              <span className="cf-orank__pos">{r.rank}</span>
              <SchoolMark name={r.name} logo={r.logo} />
              <span className="cf-orank__name">{r.name.replace("--", ", ")}</span>
              <span className="fl-row__num"><b>{fmtMoney(r.pay)}</b><small>{r.graduates ? `${fmtCount(r.graduates)} graduates${r.partial ? ", some withheld" : ""}` : r.state}</small></span>
            </div>
            {actionsFor(r)}
          </div></li>
        ))}
      </ol> : data ? <div className="cf-empty">No college here matches “{query.trim()}”.</div> : null}
      {ready && rows.length > shown ? <button type="button" className="cf-filter-pill cf-press fl-more" onClick={() => setShown(rows.length)}>Show all {rows.length.toLocaleString("en-US")}</button> : null}
      {data && ready ? <p className="cf-help cf-orank__foot">{data.note}</p> : null}
    </section>
  );
}

function OfficialRankings({ data: workspace, onWorkspaceChange }) {
  const { SchoolMark } = window.cfApp;
  const { data, error } = useOfficialRankings();
  const catalog = useExploreCatalog();
  const [query, setQuery] = React.useState("");
  const [busySlug, setBusySlug] = React.useState(null);
  const [addError, setAddError] = React.useState("");
  const listed = new Set(((workspace && workspace.colleges) || []).map((c) => c.slug));
  const add = async (school) => {
    setBusySlug(school.slug); setAddError("");
    try {
      await window.cfExplore.addExploreCollege(school);
      if (onWorkspaceChange) await onWorkspaceChange();
    } catch (e) { setAddError(e.message || "Could not add this school."); }
    setBusySlug(null);
  };
  const [listId, setListId] = React.useState(() => {
    try { const v = localStorage.getItem(OFFICIAL_TAB_KEY); return OFFICIAL_LISTS.some((l) => l.id === v) ? v : "usn"; } catch (e) { return "usn"; }
  });
  const [open, setOpen] = React.useState(null);
  const pick = (id) => { setListId(id); setOpen(null); try { localStorage.setItem(OFFICIAL_TAB_KEY, id); } catch (e) {} };
  const list = OFFICIAL_LISTS.find((l) => l.id === listId);
  const rows = data ? data.lists[listId] || [] : [];
  const edition = data && data.editions ? data.editions[EDITION_KEY[listId] || listId] : "";
  const q = nameKey(query);
  const actionsFor = (r) => { const school = catalogFor(catalog, r); return <OfficialActions school={school} onList={!!school && listed.has(school.slug)} busy={!!school && busySlug === school.slug} onAdd={add} />; };
  const shownRows = q ? rows.filter((r) => nameKey([r.name, r.city, r.state].join(" ")).includes(q)) : rows;

  return (
    <div className="cf-page">
      <header className="cf-page-header">
        <div>
          <h1 className="cf-page-title">Official rankings</h1>
          <p className="cf-page-lede">The published lists in the publishers’ own order, and colleges by federal pay data alone. Forge’s list here covers all majors; pick yours on the <a href="#list">Ranked list</a> page.</p>
        </div>
      </header>
      {error ? <p role="alert" className="cf-help" style={{ color: "var(--bad)" }}>Couldn’t load the rankings. Reload the page to try again.</p> : null}
      {/* Filter pills, not tabs: picking a list replaces the one list below. */}
      <div className="cf-orank__lists" role="group" aria-label="Ranking list">
        {OFFICIAL_LISTS.map((l) => (
          <button key={l.id} type="button" aria-pressed={listId === l.id} className={"cf-filter-pill cf-press" + (listId === l.id ? " is-active" : "")} onClick={() => pick(l.id)}>
            {l.label}{l.top ? <> <span className="cf-nums" style={{ opacity: 0.7 }}>{l.top}</span></> : null}
          </button>
        ))}
      </div>
      {listId === "pay" ? <PayRanking ready={!!catalog} actionsFor={actionsFor} addError={addError} /> : null}
      {!error && !(data && catalog) && listId !== "pay" ? (
        <section data-skeleton="" aria-label={list.title}>
          <div className="cf-orank__bar"><p className="cf-orank__source">{list.title}<span style={{ visibility: "hidden" }}>, 2027 edition · top {list.top} (100 with ties)</span></p><div className="cf-orank__search" aria-hidden="true"><input type="search" disabled placeholder="Search this list" /></div></div>
          <p className="cf-sr-only" role="status">Loading the list…</p>
          <OfficialSkeleton />
        </section>
      ) : null}
      {data && catalog && listId !== "pay" ? (
        <section key={listId} aria-label={list.title}>
          <div className="cf-orank__bar">
            <p className="cf-orank__source">{list.title}{edition ? `, ${edition}` : ""} · {listId === "forge" ? `${rows.length} colleges` : `top ${list.top}`}{listId !== "forge" && rows.length > list.top ? ` (${rows.length} with ties)` : ""}</p>
            <label className="cf-orank__search">
              <span className="cf-sr-only">Search this list</span>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search this list" />
            </label>
          </div>
          {addError ? <p role="alert" className="cf-help" style={{ color: "var(--bad)" }}>{addError}</p> : null}
          {shownRows.length ? (
          <ol className="cf-apps-list cf-orank">
            {shownRows.map((r) => {
              const key = `${listId}-${r.rank}-${r.name}`;
              const isOpen = open === key;
              return (
                <li key={key} className={"cf-orank__item" + (isOpen ? " is-open" : "")}>
                  <div className="cf-orank__line">
                    <button type="button" className="cf-orank__row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}>
                      <span className="cf-orank__pos">{r.rank}</span>
                      <SchoolMark name={r.name} logo={r.logo} />
                      <span className="cf-orank__name">{r.name}</span>
                      <span className="cf-orank__place">{[r.city, r.state].filter(Boolean).join(", ")}</span>
                      <svg className="cf-orank__chev" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    </button>
                    {actionsFor(r)}
                  </div>
                  {isOpen ? <OfficialFacts row={r} listId={listId} /> : null}
                </li>
              );
            })}
          </ol>
          ) : <div className="cf-empty">No school on this list matches “{query.trim()}”.</div>}
          <p className="cf-help cf-orank__foot">Ranks are copied from each publisher. Admit rate and SAT come from U.S. News and the College Scorecard where we have them, otherwise Forbes; setting from U.S. News; cost, salary and size from Forbes.</p>
        </section>
      ) : null}
    </div>
  );
}
window.OfficialRankings = OfficialRankings;
