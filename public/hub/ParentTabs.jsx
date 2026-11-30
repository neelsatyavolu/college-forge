// Read-only tabs for the parent and counselor dashboard (ParentDashboard.jsx): a summary strip, then Progress,
// Portals, Decisions and Dates, cut on the server by lib/parent-view.ts parentTracker. Nothing here edits.

const PT_DECIDED = new Set(["admitted", "committed", "denied", "waitlisted", "deferred", "withdrawn"]);
const ptFirst = (name) => (name || "Your student").trim().split(/\s+/)[0];

/** A decision the student has opened or recorded, with its tone for the badge. */
function ptOutcome(app) {
  const { statusMeta } = window.cfApp;
  // A status the student recorded themselves is already on Progress; only the portal's own words wait for them.
  if (PT_DECIDED.has(app.status)) return statusMeta(app.status);
  if (app.decision && app.decision.state === "hidden") return null;
  if (app.decision && app.decision.result) return statusMeta(app.decision.result);
  // Opened before Forge could read the outcome (a "Decision released" update with no letter yet).
  if (app.decision && app.decision.state === "revealed") return { label: "Decision opened", tone: statusMeta("complete").tone };
  return null;
}

function ptDecisionWhen(app) {
  const { fmtDate } = window.cfApp;
  const d = app.decisionDate;
  return d && d.date ? `${fmtDate(d.date)}${d.estimated ? " (est.)" : ""}` : "";
}

function ParentSummary({ apps }) {
  const { fmtDate, todayIso } = window.cfApp;
  const today = todayIso();
  const active = apps.filter((a) => a.stage === "working" || a.stage === "waiting");
  const submitted = apps.filter((a) => a.stage !== "working").length;
  const missing = active.reduce((n, a) => n + (a.missing ? a.missing.length : 0), 0);
  const decided = apps.filter(ptOutcome).length;
  const next = apps.filter((a) => a.stage === "working" && !a.submittedAt && a.deadline && a.deadline >= today).sort((a, b) => a.deadline.localeCompare(b.deadline))[0];
  const stats = [
    ["Submitted", `${submitted} of ${apps.length}`],
    ["Missing items", String(missing)],
    ["Decisions in", String(decided)],
    ["Next deadline", next ? fmtDate(next.deadline) : "—", next ? next.name : ""],
  ];
  return (
    <dl className="cf-parent-stats cf-pt-summary">
      {stats.map(([k, v, sub]) => <div key={k}><dt>{k}</dt><dd className="cf-nums">{v}</dd>{sub ? <small>{sub}</small> : null}</div>)}
    </dl>
  );
}

/** Each portal: whether Forge reads it, what it says, and every checklist item with what's still missing first. */
function ParentPortals({ apps, name }) {
  const { SchoolMark, ago } = window.cfApp;
  // What still needs sending first, then schools waiting on a decision, then decided ones.
  const rank = (a) => ((a.missing || []).length ? 0 : ptOutcome(a) ? 2 : 1);
  const linked = apps.filter((a) => a.portalLinked).sort((x, y) => rank(x) - rank(y) || (y.missing || []).length - (x.missing || []).length || x.name.localeCompare(y.name));
  const unlinked = apps.filter((a) => !a.portalLinked);
  return (
    <React.Fragment>
      {linked.length ? (
        <ul className="cf-pt-list">
          {linked.map((a) => {
            const list = (a.portal && a.portal.checklist) || [];
            const received = list.filter((c) => c.done).length;
            const missing = a.missing || [];
            return (
              <li key={a.id} className="cf-pt-card">
                <div className="cf-pt-card__head">
                  <SchoolMark name={a.name} logo={a.logo} />
                  <div className="cf-pt-card__name">
                    <strong>{a.name}</strong>
                    <small>{[a.portalName, a.portal ? `checked ${ago(a.portal.checkedAt)}` : "checklist not available yet", a.round].filter(Boolean).join(" · ")}</small>
                  </div>
                  <span className={"cf-pt-pill" + (missing.length ? " is-warn" : "")}>{missing.length ? `${missing.length} missing` : list.length ? "All received" : a.statusLabel}</span>
                </div>
                {a.decision && a.decision.state === "hidden" ? <p className="cf-pt-note">A decision is posted. It shows here once {name} opens it.</p>
                  : a.portal && (a.portal.update || a.portal.statusText) ? <p className="cf-pt-note">{a.portal.update || a.portal.statusText}</p> : null}
                {missing.length ? <ul className="cf-pt-missing">{missing.map((m) => <li key={m}>{m}</li>)}</ul> : null}
                {list.length ? (
                  <details className="cf-pt-checklist">
                    <summary className="cf-nums">{received} of {list.length} items received</summary>
                    <ul>{list.map((c, i) => <li key={i} className={c.done ? "is-done" : ""}><span aria-hidden="true">{c.done ? "✓" : "○"}</span>{c.item}{c.optional ? <small> optional</small> : null}{c.status && !c.done ? <small> · {c.status}</small> : null}</li>)}</ul>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : <p className="cf-parent-empty">{name} hasn't linked any portals yet.</p>}
      {unlinked.length ? (
        <section className="cf-pt-sub">
          <h3>No portal linked yet <span className="cf-nums">{unlinked.length}</span></h3>
          <p className="cf-parent-empty">Forge can't see what these schools have received until {name} adds the portal login.</p>
          <ul className="cf-parent-rows">{unlinked.map((a) => <li key={a.id}><span>{a.name}</span><span className="cf-parent-meta">{[a.round, a.statusLabel].filter(Boolean).join(" · ")}</span></li>)}</ul>
        </section>
      ) : null}
    </React.Fragment>
  );
}

/** Opened decisions, ones posted but not opened (never what they say), then the schools still waiting by expected date. */
function ParentDecisions({ apps, name }) {
  const { SchoolMark } = window.cfApp;
  const decided = apps.filter(ptOutcome);
  const posted = apps.filter((a) => a.decision && a.decision.state === "hidden" && !ptOutcome(a));
  const waiting = apps.filter((a) => !ptOutcome(a) && !posted.includes(a) && (a.stage === "waiting" || a.stage === "working"))
    .sort((a, b) => ((a.decisionDate && a.decisionDate.date) || "9999").localeCompare((b.decisionDate && b.decisionDate.date) || "9999"));
  return (
    <React.Fragment>
      {decided.length ? (
        <ul className="cf-pt-list">
          {decided.map((a) => {
            const meta = ptOutcome(a);
            return (
              <li key={a.id} className="cf-pt-card">
                <div className="cf-pt-card__head">
                  <SchoolMark name={a.name} logo={a.logo} />
                  <div className="cf-pt-card__name"><strong>{a.name}</strong><small>{a.round}</small></div>
                  <span className="cf-outcome" style={{ "--tone": meta.tone }}>{meta.label}</span>
                </div>
                {a.decision.portalText && a.decision.portalText.trim().toLowerCase() !== meta.label.toLowerCase() ? <p className="cf-pt-note">“{a.decision.portalText}”</p> : null}
                {a.decisionNote ? <p className="cf-pt-note"><strong>{name}:</strong> {a.decisionNote}</p> : null}
              </li>
            );
          })}
        </ul>
      ) : <p className="cf-parent-empty">No decisions opened yet.</p>}
      {posted.length ? (
        <section className="cf-pt-sub">
          <h3>Posted, not opened yet <span className="cf-nums">{posted.length}</span></h3>
          <p className="cf-parent-empty">{name} gets to open these first. What they say shows here after.</p>
          <ul className="cf-parent-rows">{posted.map((a) => <li key={a.id}><span>{a.name}</span><span className="cf-parent-meta">{a.round}</span></li>)}</ul>
        </section>
      ) : null}
      {waiting.length ? (
        <section className="cf-pt-sub">
          <h3>Still waiting <span className="cf-nums">{waiting.length}</span></h3>
          <ul className="cf-parent-rows">
            {waiting.map((a) => (
              <li key={a.id}>
                <span><strong>{a.name}</strong><small>{[a.round, a.statusLabel].filter(Boolean).join(" · ")}</small></span>
                <span className="cf-parent-meta cf-nums">{[ptDecisionWhen(a) ? `Decision ${ptDecisionWhen(a)}` : "Decision date unknown", a.odds ? `${a.odds.percent}% chance` : ""].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </React.Fragment>
  );
}

/** Deadlines and expected decision dates together, soonest first; past ones drop off. */
function ParentDates({ d, deadlines }) {
  const { fmtDate, todayIso, relDays } = window.cfApp;
  const today = todayIso();
  const decisions = d.progress.apps.filter((a) => !ptOutcome(a) && a.decisionDate && a.decisionDate.date && a.stage !== "done")
    .map((a) => ({ date: a.decisionDate.date, title: `${a.name} decision${a.decisionDate.estimated ? " (estimated from past years)" : ""}` }));
  const rows = [...deadlines, ...decisions].filter((x) => x.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  if (!rows.length) return <p className="cf-parent-empty">No upcoming dates.</p>;
  return (
    <ul className="cf-parent-rows">
      {rows.map((x, i) => <li key={i}><span className="cf-nums cf-parent-date">{fmtDate(x.date)}</span><span>{x.title}{x.detail ? <small>{x.detail}</small> : null}</span><span className="cf-parent-meta">{relDays(x.date)}</span></li>)}
    </ul>
  );
}

/** role=tablist with arrow keys, like the hub's own tabs. */
function ParentTabBar({ tabs, current, onPick }) {
  const refs = React.useRef({});
  const onKey = (e) => {
    const i = tabs.findIndex((t) => t.id === current);
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const t = tabs[(next + tabs.length) % tabs.length];
    onPick(t.id);
    if (refs.current[t.id]) refs.current[t.id].focus();
  };
  return (
    <div className="cf-ptabs cf-ptabs--scroll cf-pt-tabs" role="tablist" aria-label="Sections" onKeyDown={onKey}>
      {tabs.map((t) => (
        <button key={t.id} ref={(el) => { refs.current[t.id] = el; }} type="button" role="tab" id={`pt-tab-${t.id}`} aria-selected={current === t.id} aria-controls="pt-panel" tabIndex={current === t.id ? 0 : -1} className={"cf-ptab" + (current === t.id ? " is-active" : "")} onClick={() => onPick(t.id)}>
          {t.label}{t.count ? <span className="cf-ptab__n">{t.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

window.cfParentTabs = { ParentSummary, ParentPortals, ParentDecisions, ParentDates, ParentTabBar, ptOutcome, ptFirst };
