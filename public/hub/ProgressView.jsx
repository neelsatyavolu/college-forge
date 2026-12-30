// The progress page: every application by round, with flags, follow-ups and decisions.
// Used by the hub's Progress tab (editable) and by progress share links (read-only).

const UC_NAME = /^(university of california|uc )/i;
const EARLY = ["ED", "EA", "REA"];

function groupOf(app) {
  if (UC_NAME.test(app.name)) return "uc";
  if (EARLY.includes(app.round)) return "early";
  if (app.round === "RD" || app.round === "ED2") return "rd";
  if (app.round === "Rolling") return "rolling";
  return "other";
}

/** "Nov 1" when most early applications share one deadline, otherwise "Early". */
function earlyLabel(apps) {
  const { fmtDate } = window.cfApp;
  const dates = apps.map((a) => a.deadline).filter(Boolean);
  if (!dates.length) return "Early";
  const counts = dates.reduce((m, d) => ({ ...m, [d]: (m[d] || 0) + 1 }), {});
  const [top, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return n / apps.length >= 0.6 ? fmtDate(top) : "Early";
}

function StatusBadge({ app }) {
  if (app.decision.state === "hidden") return <span className="cf-badge" style={{ "--tone": "var(--ink)" }}>Posted</span>;
  const { statusMeta } = window.cfApp;
  const meta = statusMeta(app.status);
  return <span className="cf-badge" style={{ "--tone": meta.tone }}>{meta.label}</span>;
}

function StatusBadgeSelect({ app, disabled, onChange }) {
  const { APP_STATUSES, statusMeta } = window.cfApp;
  return (
    <span className="cf-badge cf-badge--select" style={{ "--tone": statusMeta(app.status).tone }}>
      <select aria-label={`Status for ${app.name}`} title={statusMeta(app.status).label} value={app.status} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {APP_STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
      </select>
    </span>
  );
}

/** The middle column: what date matters for this application right now. */
function whenText(app) {
  const { fmtDate, daysUntil } = window.cfApp;
  if (app.stage === "working") {
    if (!app.deadline) return { text: "No deadline set" };
    const n = daysUntil(app.deadline);
    return { text: n >= 0 ? `${fmtDate(app.deadline)} · ${n === 0 ? "today" : `in ${n}d`}` : `${fmtDate(app.deadline)} · passed`, soon: n >= 0 && n <= 7, late: n < 0 };
  }
  if (app.stage === "waiting") {
    if (app.submittedAt) return { text: `submitted ${fmtDate(app.submittedAt)}` };
    if (app.decisionDate) return { text: `decision ${fmtDate(app.decisionDate.date)}${app.decisionDate.estimated ? " (est.)" : ""}` };
    return { text: "submitted" };
  }
  if (app.submittedAt) return { text: `submitted ${fmtDate(app.submittedAt)}` };
  return { text: "" };
}

function FollowUpLines({ app, editable, act, busy }) {
  const { fmtDate } = window.cfApp;
  if (!app.followUps || !app.followUps.length) return null;
  return (
    <ul className="cf-followups">
      {app.followUps.map((f) => (
        <li key={f.id}>
          {editable ? (
            <label>
              <input type="checkbox" disabled={busy} onChange={() => act({ action: "followup-set", id: app.id, followUpId: f.id, done: true }, "Follow-up done.")} />
              <span>{f.text}{f.due ? ` · ${fmtDate(f.due)}` : ""}</span>
            </label>
          ) : <span>{f.text}{f.due ? ` · ${fmtDate(f.due)}` : ""}</span>}
        </li>
      ))}
    </ul>
  );
}

/** The note beside a decision. Editable on the student's own Progress tab; read-only on progress links. */
function DecisionNote({ app, editable, act, busy }) {
  const [draft, setDraft] = React.useState(null);
  const note = app.decisionNote || "";
  if (!editable) return note ? <div className="cf-prow__note">{note}</div> : null;
  if (draft === null) {
    return (
      <div className="cf-prow__note">
        {note ? <span>{note} </span> : null}
        <button type="button" className="cf-link-btn" disabled={busy} onClick={() => setDraft(note)}>{note ? "Edit note" : "Add a note"}</button>
      </div>
    );
  }
  const save = (e) => {
    e.preventDefault();
    act({ action: "update", id: app.id, edit: { decisionNote: draft.trim() } }, `${app.name}: note saved.`).then((ok) => ok && setDraft(null));
  };
  return (
    <form className="cf-flag-form cf-prow__note" onSubmit={save}>
      <label className="cf-sr-only" htmlFor={`dnote-${app.id}`}>Note about the {app.name} decision</label>
      <input id={`dnote-${app.id}`} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Honors college too, scholarship letter coming" maxLength={1000} autoFocus />
      <button type="submit" className="cf-link-btn" disabled={busy || draft.trim() === note}>Save</button>
      <button type="button" className="cf-link-btn" onClick={() => setDraft(null)}>Cancel</button>
    </form>
  );
}

/** The short signal column: what needs attention first, otherwise the chance estimate. Full wording is in the expanded row. */
function Signal({ app, odds }) {
  const first = window.cfApp.attentionOf(app)[0];
  const chance = odds ? <span title={`Likely range ${odds.low}–${odds.high}%`}>{odds.percent}% chance</span> : null;
  if (first) return <span className="cf-prow__signal"><span className="is-alert">{first.text}</span>{chance ? <> · {chance}</> : null}</span>;
  return <span className="cf-prow__signal">{chance}</span>;
}

function ProgressRow({ app, editable, act, busy, open, onToggle, renderDetails, checking, oddsFor, full, onOddsChange }) {
  const odds = oddsFor ? oddsFor(app) : null;
  const OddsLine = window.cfOdds && window.cfOdds.OddsLine;
  const { SchoolMark, Chevron, detailsHint, ProgressSection } = window.cfApp;
  const estimate = OddsLine && open && (odds || (onOddsChange && app.oddsKey))
    ? <OddsLine odds={odds} oddsKey={onOddsChange ? app.oddsKey : undefined} onWorkspaceChange={onOddsChange} /> : null;
  const when = whenText(app);
  const missing = app.missing && app.missing.length ? app.missing : null;
  const expandable = (editable && renderDetails) || (missing && !full) || odds;
  const showMore = open || full;
  const hint = !open && editable && renderDetails ? detailsHint(app) : "";
  return (
    <li className="cf-prow">
      <div className="cf-prow__main">
        <SchoolMark name={app.name} logo={app.logo} />
        {expandable ? (
          <button type="button" className="cf-prow__name" aria-expanded={open} aria-controls={`app-${app.id}`} onClick={onToggle}>
            <span>{app.name}</span><Chevron />{hint ? <span className="cf-prow__hint">{hint}</span> : null}
          </button>
        ) : <span className="cf-prow__name"><span>{app.name}</span></span>}
        <span className="cf-prow__meta">
          <span className="cf-prow__round">{app.round || "—"}</span>
          <span className={"cf-prow__when" + (when.soon ? " is-soon" : "") + (when.late ? " is-late" : "")}>{checking ? "checking portal…" : when.text}</span>
          <Signal app={app} odds={odds} />
        </span>
        <span className="cf-prow__status">{editable ? <StatusBadgeSelect app={app} disabled={busy} onChange={(status) => act({ action: "update", id: app.id, edit: { status } }, `${app.name}: status updated.`)} /> : <StatusBadge app={app} />}</span>
      </div>
      <div className="cf-prow__sub" id={`app-${app.id}`}>
        {app.decision.state === "hidden" && showMore ? <div className="cf-prow__note is-decision">{editable ? <a href="#decisions">A decision is posted. Open it on Decisions</a> : "A decision is posted in the portal."}</div> : null}
        {/* Portal details live on the Portals tab; a share link has no Portals tab, so it keeps this line. */}
        {missing && showMore && !editable ? <div className="cf-prow__note">Portal still needs: {missing.join(", ")}</div> : null}
        {showMore && editable && ((app.portal && !app.portal.ok) || app.lastFailure) ? <div className="cf-prow__note">Latest portal check didn’t finish: {String(app.lastFailure ? app.lastFailure.error : app.portal.error).replace(/\.\s*$/, "")}. <a href="#applications">Fix it on Portals</a></div> : null}
        {!editable ? estimate : null}
        <FollowUpLines app={app} editable={editable} act={act} busy={busy} />
        {open && editable && renderDetails ? renderDetails(app) : null}
        {editable && estimate ? (
          <ProgressSection title="Admission chances" hint={odds ? `Likely range ${odds.low}–${odds.high}%` : "Get estimate"}>
            {estimate}
          </ProgressSection>
        ) : null}
      </div>
    </li>
  );
}

function Rows({ apps, ...rest }) {
  if (!apps.length) return <div className="cf-empty">Nothing here yet.</div>;
  return <ul className="cf-plist">{apps.map((a) => <ProgressRow key={a.id} {...rest} app={a} open={rest.openId === a.id} onToggle={() => rest.onToggle(a.id)} checking={!!(rest.checking && rest.checking[a.id])} />)}</ul>;
}

const byDeadline = (a, b) => (a.deadline || "9999").localeCompare(b.deadline || "9999") || a.name.localeCompare(b.name);
const STAGE_ORDER = { working: 0, waiting: 1, admitted: 2, denied: 3, closed: 4 };
const byProgress = (a, b) => STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage] || byDeadline(a, b);

// onOddsChange: the student's own page passes it so an open row can re-estimate that school; shared views don't.
function ProgressView({ tracker, editable, act, busy, openId, onToggle, renderDetails, checking, initialTab, oddsFor, onOddsChange }) {
  const { fmtDate, statusMeta, SchoolMark, SchoolSearch, matchesSchool } = window.cfApp;
  const apps = tracker.apps;
  const flags = tracker.flags || [];
  const groups = { early: [], rd: [], rolling: [], uc: [], other: [] };
  apps.forEach((a) => groups[groupOf(a)].push(a));
  const decided = apps.filter((a) => a.decision.state !== "none");
  const followUps = apps.flatMap((a) => (a.followUps || []).map((f) => ({ ...f, app: a }))).sort((x, y) => (x.due || "9999").localeCompare(y.due || "9999"));
  const tabs = [
    { id: "overview", label: "Overview", count: apps.length },
    { id: "decisions", label: "Decisions", count: decided.length },
    { id: "early", label: earlyLabel(groups.early), count: groups.early.length },
    { id: "rolling", label: "Rolling", count: groups.rolling.length },
    { id: "rd", label: "Regular decision", count: groups.rd.length },
    { id: "uc", label: "UCs", count: groups.uc.length },
    { id: "followups", label: "Follow-ups", count: followUps.length },
    { id: "other", label: "Other", count: groups.other.length },
  ].filter((t) => t.id === "overview" || t.count > 0);
  const [tab, setTab] = React.useState(initialTab && tabs.some((t) => t.id === initialTab) ? initialTab : "overview");
  const current = tabs.some((t) => t.id === tab) ? tab : "overview";
  const tabIdBase = "cf-ptab" + React.useId().replace(/:/g, "");
  // Share links don't pass open state, so rows open here: parents can still read what a school is missing.
  const [ownOpen, setOwnOpen] = React.useState(null);
  const [showWaiting, setShowWaiting] = React.useState(false);
  // A search replaces whichever tab is open with just the schools that match.
  const [query, setQuery] = React.useState("");
  const searching = query.trim() !== "";
  const found = searching ? apps.filter((a) => matchesSchool(a, query)).sort(byProgress) : [];

  const submitted = apps.filter((a) => a.stage !== "working" && a.status !== "withdrawn").length;
  const working = apps.filter((a) => a.stage === "working").sort(byDeadline);
  const nextDue = working.find((a) => a.deadline && a.deadline >= window.cfApp.todayIso());
  const dueThatDay = nextDue ? working.filter((a) => a.deadline === nextDue.deadline).length : 0;
  // Submitted schools that need something (an unopened decision, missing documents, a failed check) get their own section.
  // Open follow-ups count too, so a counselor task never hides in the folded list.
  const attention = apps.filter((a) => a.stage !== "working" && (window.cfApp.attentionOf(a).length || (a.followUps && a.followUps.length)))
    .sort((a, b) => (a.decision.state === "hidden" ? 0 : 1) - (b.decision.state === "hidden" ? 0 : 1) || byDeadline(a, b));
  const waiting = apps.filter((a) => a.stage === "waiting" && !attention.includes(a)).sort(byDeadline);
  // Official score reports planned but not yet ordered (share links carry no testing plan, so this stays empty there).
  const scoreSends = apps.filter((a) => a.testingPlan && a.testingPlan.needsScoreSend && a.status !== "withdrawn").sort(byDeadline);
  const rowProps = onToggle
    ? { editable, act, busy, openId, onToggle, renderDetails, checking, oddsFor, onOddsChange }
    : { editable, act, busy, openId: ownOpen, onToggle: (id) => setOwnOpen(ownOpen === id ? null : id), renderDetails, checking, oddsFor, onOddsChange };

  // Tabs follow the ARIA pattern: one tab stop, arrow keys (and Home/End) move between tabs and open them.
  const onTabKey = (e) => {
    const i = tabs.findIndex((t) => t.id === current);
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const t = tabs[(next + tabs.length) % tabs.length];
    setTab(t.id);
    setQuery("");
    const el = document.getElementById(`${tabIdBase}-${t.id}`);
    if (el) { el.focus(); el.scrollIntoView({ block: "nearest", inline: "nearest" }); }
  };
  const panelProps = { role: "tabpanel", id: `${tabIdBase}-panel`, "aria-labelledby": `${tabIdBase}-${current}` };

  return (
    <div className="cf-progress">
      <div className="cf-ptabs-bar">
        <div className={"cf-ptabs cf-ptabs--scroll" + (searching ? " is-searching" : "")} role="tablist" aria-label="Applications" onKeyDown={onTabKey}>
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" id={`${tabIdBase}-${t.id}`} aria-controls={`${tabIdBase}-panel`} aria-selected={current === t.id} tabIndex={current === t.id ? 0 : -1}
              className={"cf-ptab" + (current === t.id ? " is-active" : "")} onClick={() => { setTab(t.id); setQuery(""); }}>
              {t.label}<span className="cf-ptab__n">{t.count}</span>
            </button>
          ))}
        </div>
        <SchoolSearch value={query} onChange={setQuery} />
      </div>

      {searching ? (
        <div key={searching ? "search" : current} {...panelProps}>
          {found.length ? <Rows apps={found} {...rowProps} /> : <div className="cf-empty">No school matches “{query.trim()}”.</div>}
        </div>
      ) : null}

      {!searching && current === "overview" ? (
        <div key={searching ? "search" : current} {...panelProps}>
          <p className="cf-psummary">
            <strong>{submitted}/{apps.length}</strong> submitted
            {nextDue ? <React.Fragment><span aria-hidden="true"> · </span><strong>{dueThatDay}</strong> due {fmtDate(nextDue.deadline)}</React.Fragment> : null}
            {flags.length ? <React.Fragment><span aria-hidden="true"> · </span><strong>{flags.length}</strong> flag{flags.length === 1 ? "" : "s"}</React.Fragment> : null}
            {decided.length ? <React.Fragment><span aria-hidden="true"> · </span><strong>{decided.length}</strong> decision{decided.length === 1 ? "" : "s"}</React.Fragment> : null}
          </p>
          {flags.length ? (
            <section className="cf-psection" aria-labelledby="p-flags">
              <h2 id="p-flags" className="cf-psection__title">Flags</h2>
              <ul className="cf-flags">
                {flags.map((f) => (
                  <li key={f.id}>
                    <span className="cf-flags__mark" aria-hidden="true" />
                    <span className="cf-flags__text">{f.text}</span>
                    <span className="cf-flags__scope">{f.scope}</span>
                    {editable ? <button type="button" className="cf-link-btn" disabled={busy} onClick={() => act({ action: "flag-resolve", flagId: f.id }, "Flag cleared.")}>Resolve</button> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {editable && scoreSends.length ? (
            <section className="cf-psection" aria-labelledby="p-scores">
              <h2 id="p-scores" className="cf-psection__title">Score sends <span className="cf-ptab__n">{scoreSends.length}</span></h2>
              <p className="cf-help" style={{ marginBottom: 8 }}>Official SAT/ACT reports to order from College Board or ACT. Record the date on each school once it's sent.</p>
              <ul className="cf-flags">
                {scoreSends.map((a) => (
                  <li key={a.id}>
                    <span className="cf-flags__mark" aria-hidden="true" />
                    <span className="cf-flags__text">{a.name}</span>
                    <span className="cf-flags__scope">{a.deadline ? `application due ${fmtDate(a.deadline)}` : ""}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {attention.length ? (
            <section className="cf-psection" aria-labelledby="p-attn">
              <h2 id="p-attn" className="cf-psection__title">Needs attention <span className="cf-ptab__n">{attention.length}</span></h2>
              <Rows apps={attention} full {...rowProps} />
            </section>
          ) : null}
          <section className="cf-psection" aria-labelledby="p-next">
            <h2 id="p-next" className="cf-psection__title">Next up <span className="cf-ptab__n">{working.length || ""}</span></h2>
            {working.length ? <Rows apps={working} {...rowProps} /> : <div className="cf-empty">Every application is in. Decisions and follow-ups show up here as they come.</div>}
          </section>
          {waiting.length ? (
            <section className="cf-psection" aria-labelledby="p-wait">
              <h2 id="p-wait" className="cf-psection__title">Waiting to hear <span className="cf-ptab__n">{waiting.length}</span></h2>
              {showWaiting ? <Rows apps={waiting} {...rowProps} /> : null}
              <button type="button" className="cf-link-btn" aria-expanded={showWaiting} onClick={() => setShowWaiting(!showWaiting)}>
                {showWaiting ? "Hide these schools" : `Show all ${waiting.length} schools`}
              </button>
            </section>
          ) : null}
        </div>
      ) : null}

      {!searching && current === "decisions" ? (
        <div key={searching ? "search" : current} {...panelProps}>
          <ul className="cf-plist">
            {decided.map((a) => {
              const meta = statusMeta(a.status);
              const recorded = (editable || a.decision.state !== "hidden") && (a.stage === "admitted" || a.stage === "denied" || a.status === "deferred" || a.status === "waitlisted");
              return (
                <li key={a.id} className="cf-prow">
                  <div className="cf-prow__main">
                    <SchoolMark name={a.name} logo={a.logo} />
                    <span className="cf-prow__name">{a.name}</span>
                    <span className="cf-prow__meta">
                      <span className="cf-prow__round">{a.round || "—"}</span>
                      <span className="cf-prow__when">{a.decision.state === "hidden" ? "posted, not opened yet" : a.decision.portalText ? `portal: ${a.decision.portalText}` : ""}</span>
                      <span className="cf-prow__signal" />
                    </span>
                    <span className="cf-prow__status">{recorded ? <span className="cf-badge" style={{ "--tone": meta.tone }}>{meta.label}</span> : <span className="cf-badge" style={{ "--tone": "var(--ink)" }}>Posted</span>}</span>
                  </div>
                  {a.decision.state === "hidden" ? (editable ? <div className="cf-prow__sub"><a className="cf-prow__note is-decision" href="#decisions">Open it on Decisions</a></div> : null) : (
                    <div className="cf-prow__sub"><DecisionNote app={a} editable={editable} act={act} busy={busy} /></div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {!searching && ["early", "rd", "rolling", "uc", "other"].includes(current) ? (
        <div key={current} {...panelProps}><Rows apps={groups[current].slice().sort(byProgress)} {...rowProps} /></div>
      ) : null}

      {!searching && current === "followups" ? (
        <div key={searching ? "search" : current} {...panelProps}>
          <ul className="cf-plist">
            {followUps.map((f) => (
              <li key={f.id} className="cf-prow">
                <div className="cf-prow__main cf-prow__main--fu">
                  {editable ? <input type="checkbox" aria-label={`Mark done: ${f.text}`} disabled={busy} onChange={() => act({ action: "followup-set", id: f.app.id, followUpId: f.id, done: true }, "Follow-up done.")} /> : <span aria-hidden="true" className="cf-prow__arrow">→</span>}
                  <span className="cf-prow__fu">{f.text}<small>{f.app.name}</small></span>
                  <span className="cf-prow__when">{f.due ? fmtDate(f.due) : "no date"}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

window.ProgressView = ProgressView;
