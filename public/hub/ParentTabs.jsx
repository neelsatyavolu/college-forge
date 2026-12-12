// The dashboard is built only from the fields shared by lib/parent-view.ts.
function ptOutcome(app) {
  const { statusMeta } = window.cfApp;
  const decision = app.decision;
  if (decision.state === "hidden" || decision.state === "none") return null;
  if (["admitted", "committed", "denied", "deferred", "waitlisted"].includes(app.status)) return statusMeta(app.status);
  if (decision.result) return statusMeta(decision.result);
  return { label: "Decision opened", tone: "var(--muted)" };
}

function awaitingDecision(app) {
  return app.decision.state !== "hidden" && app.stage === "waiting" && (app.decision.state === "none" || app.status === "deferred");
}

function ptDecisionWhen(app) {
  const d = app.decisionDate;
  if (!d?.date) return "";
  const when = d.at
    ? new Date(d.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" })
    : window.cfApp.fmtDate(d.date);
  return when + (d.estimated || d.projected ? " (est.)" : "");
}

const active = app => app.stage === "working" || app.stage === "waiting";
const unsent = app => app.stage === "working" && !app.submittedAt && app.deadline;
const byDate = (a, b) => a.date.localeCompare(b.date);

function parentPlan(d, today) {
  const { apps, flags } = d.progress;
  const dates = (d.criticalDates || []).map(x => ({ date: x.date, title: x.label, detail: x.detail }));
  const attention = [];
  for (const app of apps) {
    if (unsent(app)) {
      const title = [app.round, "Application deadline"].filter(Boolean).join(" · ");
      if (app.deadline < today) {
        attention.push({ app, title: "Application deadline passed", detail: window.cfApp.fmtDate(app.deadline), tab: "progress", date: app.deadline });
      } else dates.push({ date: app.deadline, title, detail: app.name });
    }
    if (awaitingDecision(app) && app.decisionDate?.date) {
      const when = app.decisionDate;
      const date = when.at ? new Date(when.at) : null;
      const localDate = date && [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
      const time = date?.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
      const title = app.status === "deferred" ? "Regular Decision" : "Decision release";
      dates.push({ date: localDate || when.date, title: [title, when.estimated || when.projected ? "estimated" : "", time].filter(Boolean).join(" · "), detail: app.name });
    }
    if (active(app) && app.missing?.length) {
      attention.push({ app, title: app.missing.join(", "), detail: "Missing from portal", tab: "portals" });
    }
    for (const f of app.followUps || []) {
      attention.push({ app, title: f.text, detail: f.due ? "Due " + window.cfApp.fmtDate(f.due) : "Follow-up", date: f.due, tab: "progress", followUp: true });
      if (f.due) dates.push({ date: f.due, title: f.text, detail: app.name });
    }
  }
  for (const flag of flags || []) attention.push({ title: flag.text, detail: flag.scope || "Flagged", tab: "progress" });
  for (const s of d.scholarships || []) {
    if (s.deadline && !["submitted", "won", "lost", "skipped"].includes(s.status)) dates.push({ date: s.deadline, title: s.name, detail: "Scholarship deadline" });
  }
  for (const r of d.recommendations || []) {
    if (r.deadline && r.status !== "submitted") dates.push({ date: r.deadline, title: "Recommendation due", detail: r.name });
  }
  for (const school of d.aidBySchool || []) {
    if (school.ignoreAid) continue;
    for (const x of school.deadlines || []) {
      if (x.kind === "aid") dates.push({ date: x.date, title: x.plan, detail: school.name });
    }
  }
  const priority = row => row.date && row.date <= today ? 0 : row.tab === "portals" ? 1 : row.date ? 3 : 2;
  return {
    submitted: apps.filter(a => a.stage !== "working" && a.stage !== "closed").length,
    posted: apps.filter(a => a.decision.state === "hidden"),
    opened: apps.filter(ptOutcome),
    waiting: apps.filter(awaitingDecision).sort((a, b) => (a.decisionDate?.date || "9999").localeCompare(b.decisionDate?.date || "9999")),
    attention: attention.sort((a, b) => priority(a) - priority(b) || (a.date || "").localeCompare(b.date || "")),
    dates: dates.filter(x => x.date >= today).sort(byDate),
  };
}

function ParentSummary({ plan, total, name, onPick }) {
  const { SchoolMark } = window.cfApp;
  const [all, setAll] = React.useState(false);
  const rows = all ? plan.attention : plan.attention.slice(0, 4);
  const updates = [...plan.posted, ...plan.opened].slice(0, 3);
  return (
    <div className="family-overview">
      <div>
        <section>
          <div className="family-heading">
            <h2>Needs attention</h2>
            <button type="button" className="cf-link-btn" onClick={() => onPick("progress")}>View progress →</button>
          </div>
          {rows.map((row, i) => (
            <button type="button" className="family-task" key={i} onClick={() => onPick(row.tab, row)}>
              {row.app ? <SchoolMark name={row.app.name} logo={row.app.logo} /> : <span className="family-flag" aria-hidden="true">!</span>}
              <span><strong>{row.title}</strong><small>{[row.app?.name, row.detail].filter(Boolean).join(" · ")}</small></span>
              <span className="family-action">{row.tab === "portals" ? "Checklist" : row.followUp ? "Follow-ups" : "Progress"}<span aria-hidden="true"> →</span></span>
            </button>
          ))}
          {!rows.length && <p className="family-empty">{total ? "No missing documents, overdue applications or open reminders in this view." : "No applications shared yet. Schools will appear here when " + name + " adds them."}</p>}
          {plan.attention.length > 4 && <button type="button" className="cf-link-btn" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : "Show all " + plan.attention.length + " items"}</button>}
        </section>
        <section>
          <div className="family-heading">
            <h2>Decisions</h2>
            <button type="button" className="cf-link-btn" onClick={() => onPick("decisions")}>View decisions →</button>
          </div>
          {updates.map(a => {
            const result = ptOutcome(a);
            return <div className="family-result" key={a.id}>
              <SchoolMark name={a.name} logo={a.logo} />
              <span><strong>{a.name}</strong>{!result && <small>{name} opens this first.</small>}</span>
              <span className="family-outcome" style={{ "--tone": result?.tone || "var(--workspace-accent)" }}>{result?.label || "Posted"}</span>
            </div>;
          })}
          {!updates.length && <p className="family-empty">Decisions appear here after {name} opens or records them.</p>}
          {plan.waiting.length > 0 && <p className="family-waiting">Waiting to hear from {plan.waiting.length} {plan.waiting.length === 1 ? "school" : "schools"}.</p>}
        </section>
      </div>
      <section>
        <div className="family-heading">
          <h2>Coming up</h2>
          <button type="button" className="cf-link-btn" onClick={() => onPick("dates")}>All dates →</button>
        </div>
        <ParentDates rows={plan.dates.slice(0, 5)} />
      </section>
    </div>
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
              <li key={a.id} className="cf-pt-card" id={"parent-portal-" + a.id} tabIndex={-1}>
                <div className="cf-pt-card__head">
                  <SchoolMark name={a.name} logo={a.logo} />
                  <div className="cf-pt-card__name">
                    <strong>{a.name}</strong>
                    <small>{[a.portalName, a.portal?.checkedAt ? `checked ${ago(a.portal.checkedAt)}` : "checklist not available yet", a.round].filter(Boolean).join(" · ")}</small>
                  </div>
                  <span className={"cf-pt-pill" + (missing.length ? " is-warn" : "")}>{missing.length ? `${missing.length} missing` : a.decision.state === "hidden" ? "Posted" : !a.portal ? "Unavailable" : list.length && received === list.length ? "All received" : "No missing items"}</span>
                </div>
                {a.decision && a.decision.state === "hidden" ? <p className="cf-pt-note">A decision is posted. The result stays private until {name} opens it.</p>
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
function ParentDecisions({ plan, name }) {
  const { SchoolMark } = window.cfApp;
  const { opened: decided, posted, waiting } = plan;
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
          <p className="cf-parent-empty">These results stay private until {name} opens them.</p>
          <ul className="cf-parent-rows">{posted.map((a) => <li key={a.id}><span>{a.name}</span><span className="cf-parent-meta">{a.round}</span></li>)}</ul>
        </section>
      ) : null}
      {waiting.length ? (
        <section className="cf-pt-sub">
          <h3>Still waiting <span className="cf-nums">{waiting.length}</span></h3>
          <ul className="cf-parent-rows">
            {waiting.map((a) => (
              <li key={a.id}>
                <span><strong>{a.name}</strong><small>{[a.status === "deferred" ? "Regular Decision" : a.round, a.statusLabel].filter(Boolean).join(" · ")}</small></span>
                <span className="cf-parent-meta cf-nums">{[ptDecisionWhen(a) ? `Decision ${ptDecisionWhen(a)}` : "Decision date unknown", a.odds ? `${a.odds.percent}% chance` : ""].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </React.Fragment>
  );
}

function ParentDates({ rows }) {
  const { fmtDate, relDays } = window.cfApp;
  if (!rows.length) return <p className="family-empty">No upcoming dates have been shared.</p>;
  return <ol className="family-dates">
    {rows.map((x, i) => {
      const day = new Date(x.date + "T12:00:00");
      return <li key={i}>
        <time dateTime={x.date} aria-label={fmtDate(x.date, { year: true })}>
          <span>{day.toLocaleDateString("en-US", { month: "short" })}</span>
          {day.getDate()}
        </time>
        <span><strong>{x.title}</strong>{x.detail && <small>{x.detail}</small>}</span>
        <span className="family-when">{day.getFullYear() === new Date().getFullYear() ? relDays(x.date) : day.getFullYear()}</span>
      </li>;
    })}
  </ol>;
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
    <div className="cf-ptabs cf-ptabs--scroll cf-pt-tabs family-width" role="tablist" aria-label="Sections" onKeyDown={onKey}>
      {tabs.map((t) => (
        <button key={t.id} ref={(el) => { refs.current[t.id] = el; }} type="button" role="tab" id={`pt-tab-${t.id}`} aria-selected={current === t.id} aria-controls="pt-panel" tabIndex={current === t.id ? 0 : -1} className={"cf-ptab" + (current === t.id ? " is-active" : "")} onClick={() => onPick(t.id)}>
          {t.label}{t.count ? <span className="cf-ptab__n">{t.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

window.cfParentTabs = { ParentSummary, ParentPortals, ParentDecisions, ParentDates, ParentTabBar, parentPlan };
