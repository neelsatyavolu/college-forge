// The Forge ranking as a list: the hub's List tab and the public /rankings page both render this.
// The server ranks (lib/forge-list.ts); this shows it and saves which majors count.
// Needs React as a global; /rankings sets it before loading this file.

const FL_YEARS = ["1 year out", "4 years", "5 years", "7 years"];
const FL_MODE_KEY = "cf.rankListMode";
const FL_MAJORS_KEY = "cf.rankingMajors";
const FL_STEP = 50;
const flMoney = (n) => (n == null ? "—" : "$" + Math.round(n).toLocaleString("en-US"));
const flPct = (n) => (n == null ? "—" : `${Math.round(n * 100)}%`);
const flKey = (s) => String(s || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, " ").trim();
const flStored = (key) => { try { return localStorage.getItem(key); } catch (e) { return null; } };
const flStore = (key, v) => { try { localStorage.setItem(key, v); } catch (e) { /* private mode: lasts this visit */ } };

function FlMark({ name, logo }) {
  const [broken, setBroken] = React.useState(false);
  const initials = name.replace(/\b(University|College|of|the|and|at|Institute)\b/gi, "").split(/[\s,-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("") || name[0];
  return <span className="fl-mark" aria-hidden="true">{logo && !broken ? <img src={logo} alt="" loading="lazy" onError={() => setBroken(true)} /> : initials}</span>;
}

/** Loads the ranking and saves majors; only the newest request's answer is shown. */
function useForgeRanking(refreshKey, shared) {
  const [state, setState] = React.useState({ view: shared || null, error: "", busy: false });
  const seq = React.useRef(0);
  const load = React.useCallback(async (majors) => {
    const mine = ++seq.current;
    setState((s) => ({ ...s, busy: true }));
    try {
      const q = majors ? "?majors=" + encodeURIComponent(majors.join(",")) : "";
      const res = await fetch("/api/rankings/forge" + q, { credentials: "same-origin", cache: "no-store" });
      const view = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(view.error || "Couldn’t load the ranking.");
      // A visitor without a workspace keeps their majors in this browser.
      if (!view.workspace && !majors) {
        const kept = flStored(FL_MAJORS_KEY);
        if (kept != null && mine === seq.current) return load(kept.split(",").filter(Boolean));
      }
      if (mine === seq.current) setState({ view, error: "", busy: false });
    } catch (e) { if (mine === seq.current) setState((s) => ({ ...s, error: e.message, busy: false })); }
  }, []);
  React.useEffect(() => { if (!shared) load(); }, [load, refreshKey, shared]);
  const save = async (body) => {
    if (state.view && !state.view.workspace) {
      if (body.targets) { flStore(FL_MAJORS_KEY, body.targets.join(",")); await load(body.targets); }
      return;
    }
    const mine = ++seq.current;
    setState((s) => ({ ...s, busy: true, error: "" }));
    try {
      const res = await fetch("/api/rankings/me", { method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.saved) throw new Error(j.error || "Couldn’t save your majors. Try again.");
      if (mine === seq.current) await load();
    } catch (e) { if (mine === seq.current) setState((s) => ({ ...s, error: e.message, busy: false })); }
  };
  return { ...state, save };
}

function MajorChoices({ majors, chosen, onChange, disabled, label }) {
  const toggle = (k) => onChange(chosen.includes(k) ? chosen.filter((x) => x !== k) : [...chosen, k]);
  return (
    <div className="fl-choices" role="group" aria-label={label}>
      {majors.map((m) => (
        <label key={m.key}><input type="checkbox" checked={chosen.includes(m.key)} disabled={disabled} onChange={() => toggle(m.key)} /><span>{m.label}</span></label>
      ))}
    </div>
  );
}

function MajorsBar({ view, busy, onSave, prompt }) {
  const [open, setOpen] = React.useState(false);
  const [copied, setCopied] = React.useState("");
  const copyPrompt = async () => {
    try { await navigator.clipboard.writeText(prompt); setCopied("Copied. Paste it into your AI agent."); } catch (e) { setCopied("Couldn’t copy"); }
    setTimeout(() => setCopied(""), 3000);
  };
  const labelOf = (k) => (view.majors.find((m) => m.key === k) || {}).label || k;
  const { majors } = view.picks;
  return (
    <section className={"fl-majors" + (open ? " is-open" : "")} aria-label="Majors that count">
      <div className="fl-majors__line">
        <span className="fl-majors__label">Scored on</span>
        {view.readOnly && majors.length ? majors.map((k) => <span key={k} className="fl-chip">{labelOf(k)}</span>) : majors.length ? majors.map((k) => (
          <button key={k} type="button" className="fl-chip" disabled={busy} aria-label={`Remove ${labelOf(k)}`} onClick={() => onSave({ targets: majors.filter((x) => x !== k) })}>{labelOf(k)}<span aria-hidden="true">×</span></button>
        )) : <span className="fl-majors__none">all majors</span>}
        {view.readOnly ? null : <button type="button" className="cf-link-btn" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Done" : majors.length ? "Change majors" : "Pick your majors"}</button>}
        {prompt ? <button type="button" className="cf-link-btn" title="For an AI agent connected to Forge: it checks which majors you could switch into at each school and sets them" onClick={copyPrompt}>{copied || "Copy prompt to select majors"}</button> : null}
      </div>
      {open ? <MajorChoices majors={view.majors} chosen={majors} disabled={busy} label="Majors that count" onChange={(targets) => onSave({ targets })} /> : null}
    </section>
  );
}

function SchoolMajors({ row, view, busy, onSave }) {
  const [open, setOpen] = React.useState(false);
  const own = row.ownMajors;
  const labelOf = (k) => (view.majors.find((m) => m.key === k) || {}).label || k;
  const put = (keys) => onSave({ schoolMajors: { [row.id]: keys } });
  return (
    <div className="fl-own">
      <p>{own ? <>Only counting <b>{own.map(labelOf).join(", ")}</b> here.</> : "Is switching majors hard here? Count only the ones you could really do."}{" "}
        <button type="button" className="cf-link-btn" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Done" : "Set majors for this college"}</button>
        {own ? <>{" "}<button type="button" className="cf-link-btn" disabled={busy} onClick={() => put([])}>Use my usual majors</button></> : null}
      </p>
      {open ? <MajorChoices majors={view.majors.filter((m) => row.offers.includes(m.key))} chosen={own || []} disabled={busy} label={`Majors that count at ${row.name}`} onChange={put} /> : null}
    </div>
  );
}

function RowDetail({ row, view, busy, onSave }) {
  const labelOf = (k) => (view.majors.find((m) => m.key === k) || {}).label || k;
  const places = [["Pay", row.pillars.pay], ["Getting a job", row.pillars.job], ["Getting rich", row.pillars.rich], ["Pay growth", row.pillars.growth], ["Campus life", row.parts.campus], ["U.S. News + Forbes", row.parts.published]];
  const niche = row.niche ? [["Campus", row.niche.campus], ["Dorms", row.niche.dorms], ["Food", row.niche.food]].filter(([, g]) => g).map(([k, g]) => `${k} ${g}`).join(" · ") : "";
  const facts = [
    ["Top quarter earns, 7 years out", `${flMoney(row.top)}+*`],
    ["Working, 1 and 5 years out", `${flPct(row.work[0])}, ${flPct(row.work[1])}${row.workEst ? "*" : ""}`],
    ["Out-earning high school graduates", `${flPct(row.above[0])}, ${flPct(row.above[1])}${row.workEst ? "*" : ""}`],
    ["Reached the top 1%", row.top1 == null ? null : `${(row.top1 * 100).toFixed(1)}%`],
    ["U.S. News", row.usn ? `#${row.usn}` : row.lac ? `#${row.lac} liberal arts` : null],
    ["Forbes", row.forbes ? `#${row.forbes}` : null],
    ["Niche grades", niche || null],
  ].filter(([, v]) => v);
  return (
    <div className="fl-detail">
      <p className="fl-detail__lead">{row.listed ? `#${row.rank}` : `Outside the ranking; it would be about #${row.rank}`}, likely between {row.range[0]} and {row.range[1]} once estimate error counts. {row.offersNone ? "It offers none of your majors, so it is scored on all of its own and listed after the colleges that do." : row.major ? `Scored on ${labelOf(row.major)}${row.also.length ? `, its strongest of your majors for career (#${row.parts.career}). ${row.also.map((o) => `${labelOf(o.major)} would be #${o.career}`).join(", ")}.` : "."}` : "Scored on all of its majors."}</p>
      <div className="fl-detail__cols">
        <dl className="fl-places" aria-label={`Place among ${view.count} colleges`}>
          {places.map(([k, n]) => (
            <div key={k}><dt>{k}</dt><dd>{n == null ? (k === "Campus life" ? "no grades" : "not listed") : `#${n}`}</dd><span className="fl-bar" aria-hidden="true"><i style={{ width: n == null ? 0 : `${Math.max(2, 100 * (1 - (Math.min(n, view.count) - 1) / view.count))}%` }} /></span></div>
          ))}
        </dl>
        <div>
          <dl className="fl-pay">
            {FL_YEARS.map((y, i) => <div key={y}><dt>{y}</dt><dd>{flMoney(row.pay[i])}{row.est.includes(i) ? <span title="Estimated">*</span> : null}</dd></div>)}
          </dl>
          <dl className="fl-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        </div>
      </div>
      {view.picks.majors.length && !view.readOnly ? <SchoolMajors row={row} view={view} busy={busy} onSave={onSave} /> : null}
      <p className="fl-note">* Estimated: the government doesn’t publish top-quarter pay by college, and withholds other figures when too few graduates are behind them. Median pay and jobs: College Scorecard, 2024 dollars. <a href="/rankings/methodology">Sources and method</a></p>
    </div>
  );
}

/** One college. `lead` is the number shown first; `tag`, `chance` and `extra` come from the student's application. */
function ForgeRow({ row, name, lead, tag, chance, extra, open, onToggle, view, busy, onSave }) {
  const labelOf = (k) => (view.majors.find((m) => m.key === k) || {}).short || k;
  const about = !row ? "No ranking data" : [row.listed ? null : "outside the ranking", row.offersNone ? "none of your majors" : row.major ? labelOf(row.major) : [row.city, row.state].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
  const inside = (
    <>
      <span className="fl-row__rank">{lead}</span>
      <FlMark name={name} logo={row && row.logo} />
      <span className="fl-row__name"><b>{name}{tag ? <em>{tag}</em> : null}</b><small>{about}</small></span>
      <span className="fl-row__num fl-row__wide"><b>{row ? `${row.range[0]}–${row.range[1]}` : ""}</b></span>
      <span className="fl-row__num fl-row__wide"><b>{!row ? "" : row.usn || (row.lac ? <>{row.lac}<i> LAC</i></> : "—")}</b></span>
      <span className="fl-row__num fl-row__wide"><b>{row ? row.forbes || "—" : ""}</b></span>
      <span className="fl-row__num">{row ? <><b>{flMoney(row.pay[1])}{row.est.includes(1) ? "*" : ""}</b><small>4-year pay</small></> : null}</span>
      <span className="fl-row__num fl-row__score">{chance !== undefined ? <><b>{chance == null ? "—" : `${chance}%`}</b><small>chance</small></> : row ? <><b>{row.score.toFixed(1)}</b><small>score</small></> : null}</span>
    </>
  );
  return (
    <li data-key={row ? row.id : name} className={"fl-row" + (open ? " is-open" : "") + (tag ? " is-in" : "")}>
      <div className="fl-row__line">
        {row ? <button type="button" className="fl-row__main" aria-expanded={open} onClick={onToggle}>{inside}
          <svg className="fl-row__chev" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button> : <div className="fl-row__main">{inside}<span /></div>}
        {extra !== undefined ? <span className="fl-row__extra">{extra}</span> : null}
      </div>
      {open && row ? <RowDetail row={row} view={view} busy={busy} onSave={onSave} /> : null}
    </li>
  );
}

/** Blank rows in the list's own shape while the ranking loads. */
function ForgeSkeleton({ rows, extra }) {
  const bar = (width) => <span className="cf-skel" style={{ width }} />;
  return (
    <ol className="cf-apps-list fl-list" data-skeleton="" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="fl-row"><div className="fl-row__line">
          <div className="fl-row__main">
            <span className="fl-row__rank">{bar("18px")}</span><span className="cf-skel fl-skel__mark" />
            <span className="fl-row__name"><b>{bar("44%")}</b><small>{bar("26%")}</small></span>
            {[0, 1, 2].map((n) => <span key={n} className="fl-row__num fl-row__wide">{bar("36px")}</span>)}
            <span className="fl-row__num">{bar("56px")}</span><span className="fl-row__num fl-row__score">{bar("32px")}</span><span />
          </div>
          {extra ? <span className="fl-row__extra">{bar("60px")}</span> : null}
        </div></li>
      ))}
    </ol>
  );
}

/** Column names, on screens wide enough for the columns. */
function ForgeHead({ chances, extra }) {
  return (
    <div className="fl-head" aria-hidden="true">
      <div className="fl-row__main">
        <span>Rank</span><span /><span className="fl-head__name">College</span>
        <span className="fl-row__wide">Likely range</span><span className="fl-row__wide">U.S. News</span><span className="fl-row__wide">Forbes</span>
        <span>Pay, 4 yrs out</span><span>{chances ? "Chance" : "Score"}</span><span />
      </div>
      {extra ? <span className="fl-row__extra" /> : null}
    </div>
  );
}

/** Makes (or finds) the link that shows this list to anyone, copies it, and turns it off again. */
function useListLink(shares, onWorkspaceChange) {
  const [state, setState] = React.useState({ open: false, busy: false, copied: false, error: "" });
  const link = (shares || []).find((s) => s.scope === "list" && !s.revokedAt);
  const url = link ? `${window.location.origin}/rankings/shared/${encodeURIComponent(link.token)}` : "";
  const act = async (fn) => {
    setState((s) => ({ ...s, busy: true, error: "" }));
    try { setState({ open: true, busy: false, copied: false, error: "", ...(await fn()) }); } catch (e) { setState((s) => ({ ...s, open: true, busy: false, error: e.message || "Couldn’t do that. Try again." })); }
  };
  const share = () => act(async () => {
    let to = url;
    if (!to) {
      const j = await window.cfApi.postAction("create-share", { scope: "list", label: "Ranked list" });
      to = `${window.location.origin}/rankings/shared/${encodeURIComponent(j.token)}`;
      if (j.data) onWorkspaceChange(j.data);
    }
    return { copied: await navigator.clipboard.writeText(to).then(() => true, () => false) };
  });
  const stop = () => act(async () => {
    const j = await window.cfApi.postAction("revoke-share", { token: link.token });
    if (j.data) onWorkspaceChange(j.data);
    return { open: false };
  });
  return { ...state, url, share, stop };
}

function ListLinkNote({ link }) {
  if (!link.open) return null;
  return (
    <div className="fl-share" role="status">
      {link.error ? <p className="fl-share__error">{link.error}</p> : null}
      {link.url ? <>
        <p><b>{link.copied ? "Link copied." : "Your link:"}</b> <a href={link.url} target="_blank" rel="noopener noreferrer">{link.url.replace(/^https?:\/\//, "")}</a></p>
        <p>Anyone with it sees your schools, their ranks and your majors. Your decisions, chances and essays stay private. <button type="button" className="cf-link-btn" disabled={link.busy} onClick={link.stop}>Stop sharing</button></p>
      </> : null}
    </div>
  );
}

/**
 * apps: the student's applications (null on the public page). chanceOf(app) and extraFor(app) add the student's
 * estimated chance and an extra control to their rows. refreshKey reloads when the workspace changes. shares and onWorkspaceChange let them
 * share the list; shared is someone else's list, read only.
 */
function ForgeList({ apps, chanceOf, extraFor, refreshKey, title, shares, onWorkspaceChange, shared }) {
  const { view, error, busy, save } = useForgeRanking(refreshKey, shared);
  const link = useListLink(shares, onWorkspaceChange);
  const has = shared ? shared.mine.length > 0 : !!(apps && apps.length);
  const [tab, setTab] = React.useState(null);
  const showMine = !!shared || (tab || (has ? "mine" : "all")) === "mine";
  const [mode, setMode] = React.useState(() => (flStored(FL_MODE_KEY) === "chances" ? "chances" : "rank"));
  const [query, setQuery] = React.useState("");
  const [shown, setShown] = React.useState(FL_STEP);
  const [open, setOpen] = React.useState(null);
  const [copied, setCopied] = React.useState("");
  const chances = !shared && showMine && mode === "chances";

  const byId = new Map(view ? view.rows.map((r) => [r.id, r]) : []);
  const appOf = new Map((shared ? shared.mine.map((m) => ({ id: m.appId, name: m.name })) : apps || []).map((a) => [a.id, a]));
  const base = view ? view.mine.filter((m) => appOf.has(m.appId)).map((m) => { const row = byId.get(m.school) || null; return { app: appOf.get(m.appId), row, avg: row ? row.rank : null, outcome: m.outcome }; }) : [];
  const mine = chances ? window.cfRankList.chanceOrder(base, chanceOf) : base;
  const rows = React.useRef(null);
  window.cfMotion.useShuffle(rows, [mine.map((r) => r.app.id).join(), showMine]);
  const loading = !view && !error;
  const hasExtras = !!extraFor && (loading ? apps || [] : mine.map((r) => r.app)).some((a) => extraFor(a));
  const noEstimates = chances && mine.length > 0 && !mine.some((r) => r.chance != null && r.app.stage !== "admitted");
  const q = flKey(query);
  const all = view ? view.rows.filter((r) => r.listed && (!q || flKey([r.name, r.city, r.state].join(" ")).includes(q))) : [];
  const copy = async () => {
    try { await navigator.clipboard.writeText(window.cfRankList.copyText(mine)); setCopied("Copied"); } catch (e) { setCopied("Couldn’t copy"); }
    setTimeout(() => setCopied(""), 1800);
  };
  const rowProps = (key) => ({ open: open === key, onToggle: () => setOpen(open === key ? null : key), view, busy, onSave: save });

  return (
    <div className="cf-page fl">
      <header className="fl-top">
        <h1 className="cf-page-title">{title || "Ranked list"}</h1>
        {(view || loading) && apps ? <div className="cf-list-switch" role="group" aria-label="Which colleges">
          <button type="button" aria-pressed={showMine} onClick={() => { setTab("mine"); setOpen(null); }}>My schools</button>
          <button type="button" aria-pressed={!showMine} onClick={() => { setTab("all"); setOpen(null); }}>All colleges</button>
        </div> : null}
        <p className="cf-page-lede">66% career, 15% campus life, 19% U.S. News and Forbes. {!view ? <span style={{ visibility: "hidden" }}>Each major is compared with the same major elsewhere. How it works</span> : view.picks.majors.length ? `Each college is scored on its best major here${view.picks.source === "intended" ? ", from your profile" : ""}. ` : "Each major is compared with the same major elsewhere. "}{view ? <a href="/rankings/methodology">How it works</a> : null}</p>
      </header>
      {error ? <p role="alert" className="cf-notice">{error}</p> : null}
      {loading ? <p className="cf-sr-only" role="status">Loading the ranking…</p> : null}
      {view || loading ? <>
        <div className="fl-bar-row">
          {view ? <MajorsBar view={view} busy={busy} onSave={save} prompt={showMine ? view.majorsPrompt : null} />
            : <div className="fl-majors" data-skeleton="" aria-hidden="true"><div className="fl-majors__line"><span className="fl-majors__label">Scored on</span><span className="cf-skel" style={{ width: 180 }} /></div></div>}
          {shared ? <a className="cf-link-btn" href="/rankings">See all {view.count} colleges</a> : showMine ? (has ? <div className="fl-tools">
            {[["rank", "By rank"], ["chances", "Rank + chances"]].map(([id, label]) => <button key={id} type="button" className={"cf-filter-pill cf-press" + (mode === id ? " is-active" : "")} aria-pressed={mode === id} onClick={() => { setMode(id); flStore(FL_MODE_KEY, id); }}>{label}</button>)}
            <button type="button" className="cf-link-btn" disabled={loading} onClick={copy}>{copied || "Copy colleges"}</button>
            {onWorkspaceChange ? <button type="button" className="fl-share-btn cf-press" disabled={link.busy} onClick={link.share}><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M12 15V4m0 0L8 8m4-4 4 4M5 12v7h14v-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>Share</button> : null}
          </div> : null) : <label className="cf-orank__search"><span className="cf-sr-only">Search colleges</span><input type="search" value={query} placeholder="Search colleges" onChange={(e) => { setQuery(e.target.value); setShown(FL_STEP); }} /></label>}
        </div>
        {showMine ? <ListLinkNote link={link} /> : null}
        {chances ? <p className="fl-note">{noEstimates ? <>No chance estimates yet. Run them on <a href="#progress">Progress</a>.</> : "Rank ÷ your chance: a #10 college at 50% sits level with a #20 at 100%."}</p> : null}
        {shared && !has ? <div className="cf-empty">No schools on this list yet.</div> : showMine && !has ? <div className="cf-empty">Add schools on <a href="#shortlist">Your shortlist</a> and they’ll show up here, ranked.</div> : null}
        {(showMine ? has : loading || all.length) ? <ForgeHead chances={chances} extra={showMine && hasExtras} /> : null}
        {loading ? (showMine && !has ? null : <ForgeSkeleton rows={showMine ? Math.min(apps.length, 12) : 12} extra={showMine && hasExtras} />) : showMine ? (has ? <ol ref={rows} className="cf-apps-list fl-list" aria-busy={busy}>
          {mine.map((r) => <ForgeRow key={r.app.id} row={r.row} name={r.app.name} lead={r.row ? (r.row.listed ? r.row.rank : `~${r.row.rank}`) : "—"} tag={r.outcome === "committed" ? "Committed" : r.outcome ? "Admitted" : null}
            chance={chances ? r.chance : undefined} extra={hasExtras ? extraFor(r.app) : undefined} {...rowProps("a" + r.app.id)} />)}
        </ol> : null) : all.length ? <>
          <ol className="cf-apps-list fl-list" aria-busy={busy}>{all.slice(0, shown).map((r) => <ForgeRow key={r.id} row={r} name={r.name.replace("--", ", ")} lead={r.rank} {...rowProps("s" + r.id)} />)}</ol>
          {all.length > shown ? <button type="button" className="cf-filter-pill cf-press fl-more" onClick={() => setShown(all.length)}>Show all {all.length}</button> : null}
        </> : <div className="cf-empty">No college matches “{query.trim()}”.</div>}
      </> : null}
    </div>
  );
}
window.ForgeList = ForgeList;
