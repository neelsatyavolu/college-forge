// The Decision board: the schools that admitted the student, ordered by what they say matters to them,
// with the AI's two picks on request (it follows the same priorities).
// Waitlisted and deferred schools show marked; a decision still covered on the Decisions tab never shows here.

const BOARD_STANDING = { committed: "Committed", admitted: "Admitted", waitlisted: "Waitlisted", deferred: "Deferred" };

async function loadBoard() {
  const res = await fetch("/api/decisions/board", { credentials: "same-origin", cache: "no-store" });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || "Couldn’t load the decision board.");
  return j;
}

function AidOfferEditor({ school, onSaved, onCancel }) {
  const { Button } = window.CollegeForgeDesignSystem_e95e63;
  const o = school.aidOffer || {};
  const amount = (v) => (v == null ? "" : String(v));
  const [draft, setDraft] = React.useState({ costOfAttendance: amount(o.costOfAttendance), grants: amount(o.grants), loans: amount(o.loans), workStudy: amount(o.workStudy), notes: o.notes || "" });
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  // The server checks the amounts ("$12,000" is fine) and drops blank ones.
  const save = async (clear) => {
    const aidOffer = clear ? null : Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v !== ""));
    setBusy(true);
    setError("");
    try {
      const j = await window.cfApi.applications({ action: "update", id: school.id, edit: { aidOffer } });
      onSaved(j.data);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const field = (key, label, hint, numeric) => (
    <label className="cf-board-field">
      <span>{label}</span>
      <input inputMode={numeric ? "numeric" : undefined} maxLength={numeric ? 20 : 2000} value={draft[key]} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} />
      {hint ? <small>{hint}</small> : null}
    </label>
  );
  return (
    <div className="cf-board-aid" role="group" aria-label={`Aid offer for ${school.name}`}>
      {field("costOfAttendance", "Cost of attendance per year", "Tuition, housing, food and fees", true)}
      {field("grants", "Grants and scholarships per year", "Money you don’t pay back", true)}
      {field("loans", "Loans per year", "Federal and school loans", true)}
      {field("workStudy", "Work-study per year", "", true)}
      {field("notes", "Notes", "Conditions, renewal rules")}
      {error ? <p role="alert" className="cf-help" style={{ color: "var(--bad)" }}>{error}</p> : null}
      <div className="cf-row-actions">
        <Button size="sm" disabled={busy} onClick={() => save(false)}>Save offer</Button>
        {school.aidOffer ? <Button size="sm" variant="secondary" disabled={busy} onClick={() => save(true)}>Remove</Button> : null}
        <Button size="sm" variant="secondary" disabled={busy} onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

const BOARD_SAVE_MS = 500;

const BOARD_STEP = 5;

/** Priorities as the student types them. They save once they add up to 100; only the newest save's reply reaches the board. */
function usePriorities(board, onBoard) {
  const [draft, setDraft] = React.useState(null);
  const [error, setError] = React.useState("");
  const timer = React.useRef(null);
  const seq = React.useRef(0);
  const chain = React.useRef(Promise.resolve());
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const total = (w) => Object.values(w).reduce((t, n) => t + n, 0);
  const change = (weights) => {
    setDraft(weights);
    setError("");
    const mine = ++seq.current;
    clearTimeout(timer.current);
    if (total(weights) !== 100) return;
    timer.current = setTimeout(() => {
      chain.current = chain.current.then(async () => {
        if (mine !== seq.current) return;
        try {
          const res = await fetch("/api/decisions/board", { method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ weights }) });
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(j.error || "Couldn’t save your priorities. Try again.");
          if (mine === seq.current) { onBoard(j); setDraft(null); }
        } catch (e) { if (mine === seq.current) { setError(e.message); setDraft(null); } }
      });
    }, BOARD_SAVE_MS);
  };
  const weights = draft || board.weights;
  return { weights, total: total(weights), error, change };
}

function BoardPriorities({ board, onBoard }) {
  const { weights, total, error, change } = usePriorities(board, onBoard);
  // Changing one leaves the others alone; the total says what's left to give out.
  const set = (k, v) => change({ ...weights, [k]: Math.max(0, Math.min(100, Math.round(v) || 0)) });
  const changed = board.priorities.some((p) => weights[p.key] !== board.defaults[p.key]);
  const left = 100 - total;
  return (
    <section className="db-priorities" aria-labelledby="db-priorities-title">
      <div className="db-head">
        <h2 id="db-priorities-title">What matters to you</h2>
        {changed ? <button type="button" className="cf-link-btn" onClick={() => change({ ...board.defaults })}>Reset</button> : null}
        <span className={"db-head__note" + (left ? " is-off" : "")} role="status">{left ? `${total}% used. ${left > 0 ? `Give out ${left}% more` : `Take ${-left}% away`} to reorder your offers.` : "Adds up to 100%"}</span>
      </div>
      <div className="db-weights">
        {board.priorities.map((p) => (
          <div key={p.key} className={"db-weight" + (weights[p.key] ? "" : " is-off")}>
            <label htmlFor={`db-w-${p.key}`}>{p.label}</label>
            <div className="db-weight__field">
              <button type="button" aria-label={`${p.label}: ${BOARD_STEP}% less`} disabled={weights[p.key] <= 0} onClick={() => set(p.key, weights[p.key] - BOARD_STEP)}>−</button>
              <span><input id={`db-w-${p.key}`} inputMode="numeric" maxLength={3} value={weights[p.key]} aria-describedby={`db-a-${p.key}`} onFocus={(e) => e.target.select()} onChange={(e) => set(p.key, Number(e.target.value.replace(/\D/g, "")))} />%</span>
              <button type="button" aria-label={`${p.label}: ${BOARD_STEP}% more`} disabled={weights[p.key] >= 100} onClick={() => set(p.key, weights[p.key] + BOARD_STEP)}>+</button>
            </div>
            <small id={`db-a-${p.key}`}>{p.about}</small>
          </div>
        ))}
      </div>
      {error ? <p role="alert" className="cf-help" style={{ color: "var(--bad)" }}>{error}</p> : null}
    </section>
  );
}

function OfferDetail({ school, editing, onEdit, onSaved, hideAidOffer }) {
  const list = (title, items, tone) => (items.length ? <div className={"db-notes is-" + tone}><h4>{title}</h4><ul>{items.map((t) => <li key={t}>{t}</li>)}</ul></div> : null);
  return (
    <div className="db-detail">
      <p>{school.rankSummary}{school.fit && school.fit.missing.length ? ". Where there’s no data, it counts as average among your offers." : ""}</p>
      <div className="db-detail__cols">
        {list("For it", school.pros, "pro")}
        {list("Against it", school.cons, "con")}
        {list("Switching majors", school.switch.map((s) => `${s.major}: ${s.label}`), "plain")}
      </div>
      <p>{school.cost ? school.cost.label : school.costNote}</p>
      {school.awards.length ? <p>Awards: {school.awards.map((a) => a.name + (a.amount ? ` (${a.amount})` : "")).join(", ")}</p> : null}
      {school.careerCovered ? null : <p>Forge has no career data for this school. That says nothing about the school.</p>}
      {school.notes ? <p>Your notes: {school.notes}</p> : null}
      {school.decisionNote ? <p>{school.decisionNote}</p> : null}
      {editing ? <AidOfferEditor school={school} onSaved={onSaved} onCancel={() => onEdit(null)} /> : school.pickable && !(hideAidOffer && !school.aidOffer) ? (
        <button type="button" className="cf-link-btn" onClick={() => onEdit(school.id)}>{school.aidOffer ? "Edit aid offer" : "Add aid offer"}</button>
      ) : null}
    </div>
  );
}

function OfferRow({ school, place, pick, board, open, onToggle, ...detail }) {
  const { SchoolMark } = window.cfApp;
  const sub = [BOARD_STANDING[school.standing], school.average == null ? "not ranked" : `Forge #${school.average}`, pick ? `AI pick ${pick}` : null].filter(Boolean).join(" · ");
  const cost = school.cost ? `$${Math.round(school.cost.amount / 1000)}k` : "—";
  return (
    <li data-key={school.id} className={"db-offer" + (school.pickable ? "" : " is-pending")}>
      <button type="button" className="db-offer__line" aria-expanded={open} onClick={onToggle}>
        <span className="fl-row__rank">{place || ""}</span>
        <SchoolMark name={school.name} logo={school.logo} />
        <span className="fl-row__name"><b>{school.name}</b><small>{sub}</small></span>
        {school.fit ? <span className="db-parts">{board.priorities.filter((p) => board.weights[p.key] > 0).map((p) => {
          const n = school.fit.parts[p.key];
          return <span key={p.key} title={n == null ? `${p.label}: no data` : `${p.label}: ${n} out of 100`}><small>{p.label}</small><span className="fl-bar"><i style={{ width: `${n || 0}%` }} /></span><span className="cf-sr-only">{n == null ? "no data" : `${n} out of 100`}</span></span>;
        })}</span> : <span className="db-parts" />}
        <span className="fl-row__num"><b>{cost}</b><small>{!school.cost ? "no cost yet" : school.cost.basis !== "offer" ? "a year, est." : "a year"}</small></span>
        <span className="fl-row__num db-fit">{school.fit ? <><b>{school.fit.score.toFixed(0)}</b><small>fit</small></> : null}</span>
        <svg className="fl-row__chev" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open ? <OfferDetail school={school} {...detail} /> : null}
    </li>
  );
}

function BoardPicks({ picks, schools, stale }) {
  const { SchoolMark } = window.cfApp;
  const chosen = picks.picks.map((p) => ({ ...p, school: schools.find((s) => s.id === p.appId) })).filter((p) => p.school);
  return (
    <section className="db-picks" aria-labelledby="db-picks-title">
      <div className="db-head"><h2 id="db-picks-title">{chosen.length > 1 ? "The AI’s two picks" : "The AI’s pick"}</h2><span className="db-head__note">{new Date(picks.madeAt).toLocaleDateString()}</span></div>
      {stale ? <p className="cf-notice" role="note">Your priorities, offers or notes changed since these picks. Refresh them to include that.</p> : null}
      <ol>
        {chosen.map((p, i) => (
          <li key={p.appId}>
            <h3><SchoolMark name={p.school.name} logo={p.school.logo} />{p.school.name}</h3>
            <p className="db-picks__headline">{p.headline}</p>
            <p>{p.why}</p>
            {p.watchOut ? <p className="db-picks__watch">Watch out: {p.watchOut}</p> : null}
          </li>
        ))}
      </ol>
      {picks.rows.length && chosen.length > 1 ? (
        <div className="db-table"><table>
          <thead><tr><td></td>{chosen.map((p) => <th key={p.appId} scope="col">{p.school.name}</th>)}</tr></thead>
          <tbody>{picks.rows.map((r, i) => <tr key={r.label + i}><th scope="row">{r.label}</th><td>{r.a || "—"}</td><td>{r.b || "—"}</td></tr>)}</tbody>
        </table></div>
      ) : null}
      {picks.summary ? <p className="db-picks__summary">{picks.summary}</p> : null}
    </section>
  );
}

/** needAid false (not applying for need-based aid): no "Add aid offer" link; an offer already saved stays editable. */
function DecisionBoard({ tracker, onTrackerChange, needAid }) {
  const { Button } = window.CollegeForgeDesignSystem_e95e63;
  const [board, setBoard] = React.useState(null);
  const [error, setError] = React.useState("");
  const [editing, setEditing] = React.useState(null);
  const [open, setOpen] = React.useState(null);
  const [running, setRunning] = React.useState(false);
  const revision = tracker.revision;

  React.useEffect(() => {
    let live = true;
    loadBoard().then((b) => { if (live) { setBoard(b); setError(""); } }).catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [revision]);

  const getPicks = async () => {
    setRunning(true);
    setError("");
    const before = board && board.picks ? board.picks.madeAt : "";
    try {
      const res = await fetch("/api/ai/decision-plan", { credentials: "same-origin", cache: "no-store" });
      const plan = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(plan.error || "Couldn’t start the comparison.");
      await window.cfStreamBuildChat(plan.step.prompt, () => {}, { mode: "decision" });
      const next = await loadBoard();
      setBoard(next);
      if (!next.picks || next.picks.madeAt === before) throw new Error("The AI didn’t save picks. Picks need ChatGPT or Grok connected in Settings.");
    } catch (e) { setError(e.message); } finally { setRunning(false); }
  };

  const schools = board ? board.schools : [];
  const offers = schools.filter((s) => s.pickable);
  const waiting = schools.filter((s) => !s.pickable);
  const picks = board && board.picks;
  const rows = React.useRef(null);
  window.cfMotion.useShuffle(rows, [offers.map((s) => s.id).join()]);
  const pickOf = (id) => (picks ? picks.picks.findIndex((p) => p.appId === id) + 1 : 0);
  const row = (s, i) => <OfferRow key={s.id} school={s} place={s.pickable ? i + 1 : null} pick={pickOf(s.id)} board={board} open={open === s.id} onToggle={() => { setOpen(open === s.id ? null : s.id); setEditing(null); }}
    hideAidOffer={needAid === false} editing={editing === s.id} onEdit={setEditing} onSaved={(t) => { setEditing(null); onTrackerChange(t); }} />;

  return (
    <div className="cf-page db">
      <header className="cf-page-header">
        <div>
          <h1 className="cf-page-title">Decision board</h1>
          <p className="cf-page-lede">Your offers, ordered by what matters to you.{board && board.targets.length ? ` Career is judged for ${board.targets.join(", ")}.` : ""} Only you see this page.</p>
        </div>
        {offers.length ? <div className="cf-row-actions"><Button size="sm" disabled={running} onClick={getPicks}>{running ? "Comparing your offers…" : picks ? "Refresh AI picks" : offers.length > 1 ? "Ask AI for two picks" : "Ask AI about it"}</Button></div> : null}
      </header>
      {error ? <div role="alert" className="cf-notice">{error}</div> : null}
      {!board && !error ? <p className="cf-help" role="status">Loading your offers…</p> : null}
      {board && !schools.length ? <div className="cf-empty cf-empty--page"><h2>No offers yet</h2><p>When you open or record an admission, the school shows up here with its cost and how it fits what matters to you.</p><div><a className="fg-btn fg-btn--secondary" href="#decisions">Go to Decisions</a></div></div> : null}

      {offers.length ? <BoardPriorities board={board} onBoard={setBoard} /> : null}
      {offers.length ? (
        <section aria-labelledby="db-offers-title">
          <div className="db-head"><h2 id="db-offers-title">Your offers</h2><span className="db-head__note">Fit is out of 100</span></div>
          <ol ref={rows} className="cf-apps-list">{offers.map(row)}</ol>
        </section>
      ) : null}
      {picks ? <BoardPicks picks={picks} schools={schools} stale={board.stale} /> : null}
      {waiting.length ? (
        <section aria-labelledby="db-waiting-title">
          <div className="db-head"><h2 id="db-waiting-title">Still waiting</h2></div>
          <ul className="cf-apps-list">{waiting.map(row)}</ul>
        </section>
      ) : null}
    </div>
  );
}

window.DecisionBoard = DecisionBoard;
