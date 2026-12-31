const { Button } = window.CollegeForgeDesignSystem_e95e63;

/** What the portal last said, in one line. Decisions never show here, only that one is posted. */
/** The portal's own status line, or, when it shows none, what its checklist says. */
function portalSummary(app) {
  const p = app.portal;
  if (app.decision.state === "hidden") return { quoted: false, text: "Decision posted" };
  if (p.statusText) return { quoted: true, text: p.statusText };
  const required = (p.checklist || []).filter((c) => !c.optional);
  const missing = app.missing.length;
  const later = (app.notDueYet || []).length;
  if (missing) return { quoted: false, text: `${missing} item${missing === 1 ? "" : "s"} missing` };
  if (later) return { quoted: false, text: `${required.filter((c) => c.done).length} of ${required.length} received · mid-year not due yet` };
  if (required.length) return { quoted: false, text: `All ${required.length} item${required.length === 1 ? "" : "s"} received` };
  return { quoted: false, text: "No status shown in the portal" };
}

/** Sends a Duo push for a school whose check stopped at Duo; once approved, Forge remembers it. */
function VerifyDuo({ onVerifyDuo, verifying, duoCode }) {
  if (verifying) {
    return duoCode
      ? <> <span style={{ color: "var(--ink)" }}>Enter <b className="cf-duo-code">{duoCode}</b> in Duo Mobile to approve the push…</span></>
      : <> <span style={{ color: "var(--ink)" }}>Sending a Duo push to your phone…</span></>;
  }
  if (!onVerifyDuo) return null;
  return <> <button type="button" className="cf-link-btn" onClick={onVerifyDuo}>Verify with Duo</button></>;
}

function PortalLine({ app, odds, onFixLogin, onVerifyDuo, verifying, duoCode }) {
  const { ago } = window.cfApp;
  const p = app.portal;
  const hidden = app.decision.state === "hidden";
  if (!p) {
    if (hidden) return <div className="cf-app-row__portal"><a href="#decisions" className="is-decision">A decision is posted. Open it on Decisions</a></div>;
    const chance = odds ? <span style={{ color: "var(--mute)" }} title={`Likely range ${odds.low}–${odds.high}%`}><b style={{ fontWeight: 500, color: "var(--ink)" }}>{odds.percent}%</b> chance</span> : null;
    if (!app.login) return chance ? <div className="cf-app-row__portal">{chance}</div> : null;
    return <div className="cf-app-row__portal"><span className="is-error">Login saved. The next check fills this in.</span>{chance ? <> · {chance}</> : null}</div>;
  }
  if (!p.ok) {
    // A login problem gets a button that opens the login form, in place of the service's "update it on the school's page".
    const loginProblem = (p.code === "signin" || p.code === "mfa" || p.code === "sso") && !p.duo;
    const text = loginProblem ? p.error.replace(/\s*Update the login on this school.s page\.?\s*$/i, "") : p.error;
    return (
      <div className="cf-app-row__portal">
        <span className="is-error">{text} · tried {ago(p.checkedAt)}</span>
        {loginProblem && onFixLogin ? <> <button type="button" className="cf-link-btn" onClick={onFixLogin}>Update login</button></> : null}
        {p.duo ? <VerifyDuo onVerifyDuo={onVerifyDuo} verifying={verifying} duoCode={duoCode} /> : null}
      </div>
    );
  }
  const failed = app.lastFailure ? (
    <div className="is-error">
      Latest check didn’t finish: {app.lastFailure.error} ({ago(app.lastFailure.at)}). Showing the last good check.
      {app.lastFailure.duo ? <VerifyDuo onVerifyDuo={onVerifyDuo} verifying={verifying} duoCode={duoCode} /> : null}
    </div>
  ) : null;
  // An unopened decision replaces the portal's own words (they could give it away), but missing items and failures still show.
  return (
    <div className="cf-app-row__portal">
      {hidden ? <a href="#decisions" className="is-decision">A decision is posted. Open it on Decisions</a> : (
        <React.Fragment>
          <span>{p.statusText ? <React.Fragment>Portal says <b style={{ fontWeight: 500, color: "var(--ink)" }}>“{p.statusText}”</b></React.Fragment> : portalSummary(app).text}</span>
          <span style={{ color: "var(--mute)" }}> · {ago(p.checkedAt)}</span>
          {odds ? <span style={{ color: "var(--mute)" }} title={`Likely range ${odds.low}–${odds.high}%. From Estimate my chances.`}> · <b style={{ fontWeight: 500, color: "var(--ink)" }}>{odds.percent}%</b> chance</span> : null}
        </React.Fragment>
      )}
      {failed}
      {app.missing.length || (app.notDueYet || []).length ? (
        <div className="cf-app-row__missing" aria-label="Still missing">
          {app.missing.map((m) => <span key={m}>Missing: {m}</span>)}
          {(app.notDueYet || []).map((m) => <span key={m} className="is-later" title="Mid-year grades can't be sent before first semester ends, so this isn't counted as missing until Jan 5.">{m} · not due until Jan 5</span>)}
        </div>
      ) : null}
    </div>
  );
}

/** The school's major (saved on its shortlist entry), edited here and shown on the Shortlist and its page. */
function MajorField({ data, app, onWorkspaceChange, busy }) {
  const college = data && app.slug ? (data.colleges || []).find((c) => c.slug === app.slug) : null;
  const [major, setMajor] = React.useState((college && college.major) || "");
  const [saving, setSaving] = React.useState(false);
  if (!college) return null;
  const save = async () => {
    if (major.trim() === (college.major || "")) return;
    setSaving(true);
    try {
      const ws = await window.cfApi.patch({ collegePatch: { slug: college.slug, major: major.trim() } });
      if (typeof onWorkspaceChange === "function") onWorkspaceChange(ws);
    } finally { setSaving(false); }
  };
  return (
    <label className="cf-field" style={{ gridColumn: "1 / -1" }}>Major at this school
      <input value={major} onChange={(e) => setMajor(e.target.value)} onBlur={save} disabled={busy || saving} maxLength={120} placeholder="Journalism (College of Arts and Science)" />
    </label>
  );
}

/** The major line shown read-only on the Portals tab. */
function majorOf(data, app) {
  const college = data && app.slug ? (data.colleges || []).find((c) => c.slug === app.slug) : null;
  return (college && college.major) || "";
}

/**
 * One school opened. The Portals tab ("portal") shows only the portal: its link, the saved login and checks.
 * Progress ("progress") shows the application itself: dates, major, aid, supplements, notes, testing,
 * follow-ups and interest, with no portal fields and no status (the row and the Portals tab have those).
 */
function AppDetails({ app, act, busy, checking, onCheck, master, data, onWorkspaceChange, mode = "progress" }) {
  return mode === "portal"
    ? <PortalDetails app={app} act={act} busy={busy} checking={checking} onCheck={onCheck} master={master} data={data} />
    : <ProgressDetails app={app} act={act} busy={busy} data={data} onWorkspaceChange={onWorkspaceChange} />;
}

function RemoveSchool({ app, act, busy }) {
  const [confirmRemove, setConfirmRemove] = React.useState(false);
  return (
    <div className="cf-row-actions">
      {!confirmRemove ? <button type="button" className="cf-link-btn cf-link-btn--danger" onClick={() => setConfirmRemove(true)}>Remove {app.name}</button> : (
        <React.Fragment>
          <span className="cf-help">{app.offList
            ? "Remove this school and its saved login?"
            : app.untouched
              ? "Remove this school? It also leaves your college list. Essay drafts are kept."
              : "Remove this application and its saved login? The school stays on your college list. Essay drafts are kept."}</span>
          <Button size="sm" disabled={busy} onClick={() => act({ action: "remove", id: app.id }, `${app.name} removed.`)}>Remove</Button>
          <Button size="sm" variant="secondary" onClick={() => setConfirmRemove(false)}>Keep it</Button>
        </React.Fragment>
      )}
    </div>
  );
}

/** The portal's whole checklist, like the app's portal screen: missing first, then the rest, in portal order. */
function PortalChecklist({ app }) {
  const { fmtDate } = window.cfApp;
  const list = (app.portal && app.portal.ok && app.portal.checklist) || [];
  if (!list.length || app.decision.state === "hidden") return null;
  const missing = new Set(app.missing);
  const later = new Set(app.notDueYet || []);
  const rows = list.map((c) => ({ ...c, missing: missing.has(c.item), later: later.has(c.item) }));
  const ordered = [...rows.filter((r) => r.missing), ...rows.filter((r) => r.later), ...rows.filter((r) => !r.missing && !r.later)];
  const received = list.filter((c) => c.done).length;
  return (
    <section className="cf-app-checklist" aria-label="Portal checklist">
      <h3>Checklist <span className="cf-nums">{received} of {list.length} received</span></h3>
      <ul>
        {ordered.map((c, i) => {
          const detail = [c.status, c.date && /^\d{4}-\d{2}-\d{2}$/.test(c.date) ? fmtDate(c.date) : c.date, c.optional ? "Optional" : ""].filter(Boolean).join(" · ");
          return (
            <li key={i} className={c.done ? "is-done" : c.missing ? "is-missing" : c.later ? "is-later" : ""}>
              <span aria-hidden="true">{c.done ? "✓" : "○"}</span>
              <div>
                <span>{c.item}</span>
                {c.missing ? <small className="is-missing">Missing{detail ? ` · ${detail}` : ""}</small>
                  : c.later ? <small>Not due until Jan 5{detail ? ` · ${detail}` : ""}</small>
                  : detail ? <small>{detail}</small> : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function PortalDetails({ app, act, busy, checking, onCheck, master, data }) {
  const [portalUrl, setPortalUrl] = React.useState(app.portalUrl || "");
  const [login, setLogin] = React.useState({ username: (app.login && app.login.username) || "", password: "" });
  const id = app.id;
  const major = majorOf(data, app);
  return (
    <div className="cf-app-details">
      {major ? <p className="cf-help" style={{ margin: 0 }}>Applying for <strong style={{ color: "var(--ink)", fontWeight: 500 }}>{major}</strong></p> : null}
      <PortalChecklist app={app} />
      <form className="cf-fields" style={{ alignItems: "end" }} onSubmit={(e) => { e.preventDefault(); act({ action: "update", id, edit: { portalUrl } }, "Portal link saved."); }}>
        <label className="cf-field" style={{ gridColumn: "span 3" }}>Portal link
          <input type="url" value={portalUrl} onChange={(e) => setPortalUrl(e.target.value)} placeholder="https://" />
          {app.portalFromEmail ? <small>This link came from a forwarded email. Check it goes to the school, then edit and save it before opening it or saving a login.</small> : null}
        </label>
        <div className="cf-row-actions">
          <Button type="submit" size="sm" variant="secondary" disabled={busy || portalUrl === (app.portalUrl || "")}>Save link</Button>
          {app.portalUrl && !app.portalFromEmail ? <a href={app.portalUrl} target="_blank" rel="noopener noreferrer" className="cf-link-btn" style={{ display: "inline-flex", alignItems: "center" }}>Open {app.portalName || "portal"}</a> : null}
        </div>
      </form>

      <window.FinishSetup app={app} />

      <form onSubmit={(e) => { e.preventDefault(); act({ action: "login", id, username: login.username, password: login.password }, "Login saved. Forge will check this portal for you.").then((ok) => ok && setLogin({ ...login, password: "" })); }}>
        <h3 className="cf-subhead">Portal login</h3>
        <p className="cf-help" style={{ marginBottom: 10 }}>
          {app.login ? (app.login.source === "master" ? `Using your master login (${app.login.username}). Saving a login below replaces it for this school. ` : `Saved for ${app.login.username}. `) : ""}{app.howToLogIn ? `${app.howToLogIn} ` : ""}Forge signs in to check your status on your check schedule. Passwords are encrypted and never shown again, not even to assistants you connect.
        </p>
        <window.MasterToggle app={app} master={master} act={act} busy={busy} />
        <div className="cf-fields" style={{ alignItems: "end" }}>
          <label className="cf-field">Username or email
            <input value={login.username} onChange={(e) => setLogin({ ...login, username: e.target.value })} autoComplete="off" name={`portal-user-${id}`} />
          </label>
          <label className="cf-field">Password
            <input type="password" value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })} autoComplete="new-password" name={`portal-pass-${id}`} placeholder={app.login ? "Saved. Type to replace" : ""} />
          </label>
          <div className="cf-row-actions">
            <Button type="submit" size="sm" variant="secondary" disabled={busy || !login.username || !login.password}>{app.login ? "Replace login" : "Save login"}</Button>
            {app.login ? <Button size="sm" variant="secondary" disabled={busy || checking} onClick={onCheck}>{checking ? "Checking…" : "Check now"}</Button> : null}
            {app.login ? <button type="button" className="cf-link-btn" disabled={busy} onClick={() => act({ action: "forget-login", id }, "Login removed.")}>Forget login</button> : null}
          </div>
        </div>
      </form>
    </div>
  );
}

// Schools announce in their own zone ("7 pm ET"); the calendar converts it for the student.
const US_ZONES = [["America/New_York", "Eastern"], ["America/Chicago", "Central"], ["America/Denver", "Mountain"], ["America/Phoenix", "Arizona"], ["America/Los_Angeles", "Pacific"], ["Pacific/Honolulu", "Hawaii"]];
const DEFAULT_DECISION_TZ = "America/New_York";
function decisionZones(current) {
  const mine = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const zones = US_ZONES.map(([id, label]) => ({ id, label }));
  for (const extra of [mine, current]) if (extra && !zones.some((z) => z.id === extra)) zones.push({ id: extra, label: extra.replace(/_/g, " ") });
  return zones;
}

function ProgressDetails({ app, act, busy, data, onWorkspaceChange }) {
  const { APP_ROUNDS, fmtDate, fmtTime, ProgressSection } = window.cfApp;
  const exactDecision = app.decisionDate && !app.decisionDate.estimated ? app.decisionDate : null;
  const initial = { round: app.roundFromPortal ? "" : app.round || "", deadline: app.deadline || "", decisionDate: exactDecision ? exactDecision.date : "", decisionTime: (exactDecision && exactDecision.time) || "", decisionTz: (exactDecision && exactDecision.tz) || DEFAULT_DECISION_TZ, submittedAt: app.submittedAt || "", notes: app.notes || "" };
  const [form, setForm] = React.useState(initial);
  const [fu, setFu] = React.useState({ text: "", due: "" });
  const raw = Object.fromEntries(Object.entries(form).filter(([k, v]) => v !== initial[k]));
  // A time is saved with its zone, so changing either sends both.
  const changed = raw.decisionTime !== undefined || raw.decisionTz !== undefined || (raw.decisionDate !== undefined && form.decisionTime) ? { ...raw, decisionTime: form.decisionTime, decisionTz: form.decisionTz } : raw;
  const dirty = Object.keys(changed).length > 0;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const id = app.id;

  const decision = app.decisionDate;
  const zones = decisionZones(form.decisionTz);
  const zone = zones.find((z) => z.id === decision?.tz)?.label || decision?.tz?.replace(/_/g, " ");
  const major = majorOf(data, app);
  const plan = app.testingPlan?.choice.plan;
  const events = app.interest?.length || 0;
  const tasks = app.followUps?.length || 0;
  return (
    <div className="cf-school-details">
      <dl className="cf-school-facts">
        {major ? <div><dt>Major</dt><dd>{major}</dd></div> : null}
        <div><dt>Deadline</dt><dd>{fmtDate(app.deadline) || "Not set"}</dd></div>
        <div>
          <dt>Decision{decision?.estimated ? " (estimated)" : decision?.projected ? " (projected)" : ""}</dt>
          <dd>{decision ? fmtDate(decision.date) : "Not set"}
            {decision?.time ? <> <span>{fmtTime(decision.time)} {zone}</span></> : null}
          </dd>
        </div>
      </dl>
      <ProgressSection title="Application & notes" hint={dirty ? "Unsaved changes" : "Edit details"}>
        <form className="cf-fields cf-application-form" onSubmit={(e) => { e.preventDefault(); act({ action: "update", id, edit: changed }, "Saved."); }}>
          <label className="cf-field">Round
            <select value={form.round} onChange={set("round")}>
              {APP_ROUNDS.map((r) => <option key={r.id} value={r.id}>{r.id === "" && app.roundFromPortal ? `From portal (${app.round})` : r.label}</option>)}
            </select>
          </label>
          <label className="cf-field">Deadline
            <input type="date" value={form.deadline} onChange={set("deadline")} />
          </label>
          <label className="cf-field">Submitted
            <input type="date" value={form.submittedAt} onChange={set("submittedAt")} />
          </label>
          <label className="cf-field">Decision date
            <input type="date" value={form.decisionDate} onChange={set("decisionDate")} />
            {app.decisionDate && app.decisionDate.estimated && !form.decisionDate ? <small>Last year: {fmtDate(app.decisionDate.date)}</small> : null}
          </label>
          <label className="cf-field">Decision time
            <input type="time" value={form.decisionTime} onChange={set("decisionTime")} disabled={!form.decisionDate} aria-label="Decision release time" />
            <small>{form.decisionDate ? "Leave blank for an all-day event" : "Set a decision date first"}</small>
          </label>
          <label className="cf-field">Time zone
            <select value={form.decisionTz} onChange={set("decisionTz")} disabled={!form.decisionDate} aria-label="Time zone of the release time">
              {zones.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}
            </select>
          </label>
          <MajorField data={data} app={app} onWorkspaceChange={onWorkspaceChange} busy={busy} />
          {app.hasAidItems || app.ignoreAid ? (
            <label className="cf-check">
              <input type="checkbox" checked={app.ignoreAid} disabled={busy} onChange={(e) => act({ action: "update", id, edit: { ignoreAid: e.target.checked } }, e.target.checked ? "Financial aid items hidden for this school." : "Financial aid items count again.")} />
              <span>Ignore financial aid forms for this school</span>
            </label>
          ) : null}
          {data && app.slug && window.EssaySchoolToggle ? (() => {
            const college = (data.colleges || []).find((c) => c.slug === app.slug);
            return college ? <window.EssaySchoolToggle data={data} school={college} onWorkspaceChange={onWorkspaceChange} className="cf-check" label="Show supplements on Essays" /> : null;
          })() : null}
          <label className="cf-field" style={{ gridColumn: "1 / -1" }}>Notes
            <textarea value={form.notes} onChange={set("notes")} maxLength={4000} />
          </label>
          <div className="cf-row-actions" style={{ gridColumn: "1 / -1" }}>
            <Button type="submit" size="sm" disabled={busy || !dirty}>Save changes</Button>
            <RemoveSchool app={app} act={act} busy={busy} />
          </div>
        </form>
      </ProgressSection>

      <ProgressSection title="Follow-ups" hint={tasks ? `${tasks} open` : "Add a task"}>
        <form className="cf-fields cf-followup-form" onSubmit={(e) => { e.preventDefault(); act({ action: "followup-add", id, text: fu.text, due: fu.due }, "Follow-up added.").then((ok) => ok && setFu({ text: "", due: "" })); }}>
          <label className="cf-field">Add a follow-up
            <input value={fu.text} onChange={(e) => setFu({ ...fu, text: e.target.value })} placeholder="Counselor sends the mid-year report" maxLength={300} />
          </label>
          <label className="cf-field">Due
            <input type="date" value={fu.due} onChange={(e) => setFu({ ...fu, due: e.target.value })} />
          </label>
          <div><Button type="submit" size="sm" variant="secondary" disabled={busy || !fu.text.trim()}>Add</Button></div>
        </form>
      </ProgressSection>

      {window.TestingPlan && app.testingPlan ? (
        <ProgressSection title="Testing plan" hint={plan === "send" ? "Send scores" : plan === "withhold" ? "Apply without scores" : "Not decided"}>
          <window.TestingPlan key={`tp-${id}-${app.testingPlan.choice.officialSent || ""}`} app={app} act={act} busy={busy} />
        </ProgressSection>
      ) : null}

      {window.InterestLog ? (
        <ProgressSection title="Interest and interviews" hint={events ? `${events} logged` : "Log activity"}>
          <window.InterestLog app={app} act={act} busy={busy} />
        </ProgressSection>
      ) : null}
    </div>
  );
}

/** One school. Compact rows fit on one line and keep the portal's full message for the expanded view. */
function AppRow({ app, open, onToggle, act, busy, checking, onCheck, onVerifyDuo, duoCode, compact, master, data, onWorkspaceChange }) {
  const { SchoolMark, StatusSelect, fmtDate, daysUntil, relDays, ago, Chevron, detailsHint } = window.cfApp;
  const next = app.nextDate;
  const hint = open ? "" : detailsHint(app);
  const soon = next && daysUntil(next.date) <= 7;
  const summary = app.portal && app.portal.ok ? portalSummary(app) : null;
  const failedCheck = app.portal && !app.portal.ok;
  const said = summary ? `${summary.quoted ? `“${summary.text}”` : summary.text} · ${ago(app.portal.checkedAt)}`
    : failedCheck ? (app.portal.code === "signin" ? "Sign-in failed" : "Check failed")
    : app.login ? "Not checked yet" : "";
  return (
    <li className={"cf-app-row" + (compact ? " cf-app-row--compact" : "")}>
      <SchoolMark name={app.name} logo={app.logo} />
      <div className="cf-app-row__head">
        <h3 className="cf-app-row__name">{app.name}</h3>
        <div className="cf-app-row__meta">
          {app.round ? <span>{app.round}{app.roundFromPortal && !compact ? " (portal)" : ""}</span> : null}
          {next ? <span className={soon ? "is-soon" : ""}>{compact ? "" : `${next.kind} `}<b>{fmtDate(next.date)}</b> {compact ? (next.kind === "Decision" ? "decision" : "due") + (next.estimated ? " (est.)" : "") :next.estimated ? "· estimated from last year" : `· ${relDays(next.date)}`}</span> : null}
          {!next && app.deadline && app.stage === "working" ? <span>Deadline <b>{fmtDate(app.deadline)}</b> · passed</span> : null}
          {compact && said && !checking ? <span className={"cf-app-row__said" + (failedCheck ? " is-error" : "")}>{said}</span> : null}
          {checking ? <span>{checking === "duo" ? "Waiting for Duo…" : "Checking portal…"}</span> : null}
          {/* Takes only the room left on the first line; a piece that doesn't fit drops out, Interest log first. */}
          {hint ? <span className="cf-app-row__hint"><i aria-hidden="true" />{hint.split(" · ").map((part, i) => <span key={part}>{i ? "· " : ""}{part}</span>)}</span> : null}
        </div>
      </div>
      <div className="cf-app-row__side">
        <StatusSelect app={app} disabled={busy} onChange={(status) => act({ action: "update", id: app.id, edit: { status } }, `${app.name}: status updated.`)} />
        <button type="button" className="cf-more-btn" aria-expanded={open} aria-controls={`app-${app.id}`} onClick={onToggle}>
          <span className="cf-sr-only">{open ? "Hide" : "Show"} details for {app.name}</span><Chevron />
        </button>
      </div>
      {!compact || open ? <PortalLine app={app} odds={window.cfOdds ? window.cfOdds.oddsForApp(data, app) : null} onFixLogin={open ? null : onToggle} onVerifyDuo={checking || busy ? null : onVerifyDuo} verifying={checking === "duo"} duoCode={duoCode} /> : null}
      {open ? <div id={`app-${app.id}`} className="cf-app-row__more"><AppDetails mode="portal" app={app} act={act} busy={busy} checking={checking} onCheck={onCheck} master={master} data={data} onWorkspaceChange={onWorkspaceChange} /></div> : null}
    </li>
  );
}

/**
 * Portals: the schools whose applicant portal you've added, which means everything you've submitted or saved
 * a login for. Schools you haven't submitted yet live on Progress.
 */
function Applications({ data, tracker, onTrackerChange, onWorkspaceChange }) {
  const { APP_STAGES, SchoolSearch, matchesSchool } = window.cfApp;
  // Schools with a portal Forge can check (a saved login, or a check already on file) get the full view; every
  // other school sits under "No portal yet" so its link and login can be added from here.
  const hasPortal = (a) => !!((a.login && a.login.hasPassword) || a.portal || a.decision.state === "hidden");
  const apps = tracker.apps.filter(hasPortal);
  const noPortal = tracker.apps.filter((a) => !hasPortal(a)).sort((a, b) => a.name.localeCompare(b.name));
  const [panel, setPanel] = React.useState(() => (window.location.hash.indexOf("import") > -1 ? "import" : apps.length ? null : "add"));
  const [open, setOpen] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [checking, setChecking] = React.useState({});
  // Duo Verified Push codes by school while a push waits (see verifyDuo).
  const [duoCodes, setDuoCodes] = React.useState({});
  const [progress, setProgress] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [error, setError] = React.useState("");
  const [master, setMaster] = React.useState(null);
  const [query, setQuery] = React.useState("");
  const searching = query.trim() !== "";
  React.useEffect(() => {
    window.cfApi.applications().then((j) => { if (j && j.master) setMaster(j.master); }).catch(() => undefined);
  }, []);
  // A forwarded set-up email runs on the College Apps Worker; its progress shows in the status line below.
  const [inbox, setInbox] = window.useForwardInbox(panel === "forward", (r) => {
    setNotice(window.forwardDoneText(r));
    if (r.state !== "not-portal") window.cfApi.applications().then((j) => { if (j && j.data) onTrackerChange(j.data); }).catch(() => undefined);
  });
  const forwarding = inbox && inbox.working ? window.forwardWorkingText(inbox.working) : "";

  const act = async (body, message) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const j = await window.cfApi.applications(body);
      if (j.data) onTrackerChange(j.data);
      if (j.master) setMaster(j.master);
      if (message) setNotice(message);
      return j;
    } catch (e) {
      setError(e.message);
      return null;
    } finally { setBusy(false); }
  };

  const checkSome = async (list) => {
    const queue = [...list];
    let done = 0;
    let failed = 0;
    setNotice("");
    setChecking(Object.fromEntries(list.map((a) => [a.id, true])));
    const worker = async () => {
      for (let a = queue.shift(); a; a = queue.shift()) {
        try {
          const j = await window.cfApi.applications({ action: "check", ids: [a.id] });
          if (j.data) onTrackerChange(j.data);
          const c = j.checked && j.checked[0];
          if (c && (c.lastFailure || (c.portal && !c.portal.ok))) failed++;
        } catch (e) { failed++; }
        done++;
        setChecking((c) => { const n = { ...c }; delete n[a.id]; return n; });
        if (list.length > 1) setProgress(`Checked ${done} of ${list.length}…`);
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker));
    setProgress("");
    setNotice(failed ? `Checked ${list.length}. ${failed} couldn’t be read; see each school for why.` : `Checked ${list.length} portal${list.length === 1 ? "" : "s"}.`);
  };

  // One school at a time: the student approves a push on their phone while this waits, up to about a minute.
  const verifyDuo = async (a) => {
    setNotice("");
    setError("");
    setChecking((c) => ({ ...c, [a.id]: "duo" }));
    try {
      const j = await window.cfApi.verifyDuo(a.id, (code) => setDuoCodes((d) => ({ ...d, [a.id]: code })));
      if (j.data) onTrackerChange(j.data);
      const c = j.checked && j.checked[0];
      const ok = c && c.portal && c.portal.ok && !c.lastFailure;
      setNotice(ok ? `${a.name} verified. Forge remembers it, so later checks skip Duo until ${a.name} asks again.` : `${a.name}: ${(c && ((c.lastFailure && c.lastFailure.error) || (c.portal && c.portal.error))) || "Duo didn’t finish."}`);
    } catch (e) {
      setError(e.message);
    } finally {
      setChecking((c) => { const n = { ...c }; delete n[a.id]; return n; });
      setDuoCodes((d) => { const n = { ...d }; delete n[a.id]; return n; });
    }
  };

  const withLogin = apps.filter((a) => a.login && a.login.hasPassword);
  const checkingAny = Object.keys(checking).length > 0;
  const counts = APP_STAGES.map((s) => [s, apps.filter((a) => a.stage === s.id).length]).filter(([, n]) => n);
  // Schools with something to act on lead the page in full; the rest are one line each, by stage.
  // The open school stays in the section it was opened in, so a check that changes it can't remount the editor mid-edit.
  const inAttention = (a) => (open && open.id === a.id ? open.attention : window.cfApp.attentionOf(a).length > 0);
  // A search narrows every section below to the schools that match. The open school stays, so its unsaved edits survive typing.
  const shown = (list) => (searching ? list.filter((a) => (open && open.id === a.id) || matchesSchool(a, query)) : list);
  const attention = shown(apps.filter(inAttention));
  const quiet = shown(apps.filter((a) => !inAttention(a)));
  const noPortalShown = shown(noPortal);
  const bySoonest = (a, b) => ((a.nextDate && a.nextDate.date) || "9999").localeCompare((b.nextDate && b.nextDate.date) || "9999") || a.name.localeCompare(b.name);
  // Unopened decisions first, then failed checks, then missing documents.
  const RANK = { decision: 0, check: 1, missing: 2 };
  const rankOf = (a) => Math.min(3, ...window.cfApp.attentionOf(a).map((r) => RANK[r.id]));
  const byUrgency = (a, b) => rankOf(a) - rankOf(b) || bySoonest(a, b);

  const onAdd = async (input) => {
    // A portal exists once you've applied, so a school added here starts as submitted.
    const j = await window.cfApi.applications({ action: "add", status: "submitted", ...input });
    onTrackerChange(j.data);
    setQuery("");
    // Already tracked on Progress and not submitted: the add keeps its status, so open its login form here.
    const stillWriting = j.app.stage === "working" && !(j.app.login && j.app.login.hasPassword);
    if (stillWriting) setPanel(null);
    setNotice(stillWriting
      ? `${j.app.name} is on Progress as ${j.app.statusLabel || "not submitted"}. Save its portal login below so Forge can check it, and set its status to Submitted once you have.`
      : j.app.portalFromEmail
        ? `${j.app.name} was already added from a forwarded email. Its portal link came from that email: check it and save it yourself.`
        : `${j.app.name} added. Save its portal login below so Forge can check it.`);
    setOpen({ id: j.app.id, attention: !stillWriting && window.cfApp.attentionOf(j.app).length > 0 });
    if (stillWriting) setTimeout(() => { const el = document.getElementById(`app-${j.app.id}`); if (el) el.scrollIntoView({ block: "start", behavior: window.cfMotion.still() ? "auto" : "smooth" }); }, 60);
  };

  return (
    <div className="cf-page">
      <header className="cf-page-header">
        <div>
          <h1 className="cf-page-title">Portals</h1>
          <p className="cf-page-lede">Every applicant portal: what each school says, what it’s still missing, and when to expect a decision. Forge signs in on your check schedule to keep this current. Schools without a portal login yet are listed at the bottom.</p>
        </div>
        <div className="cf-row-actions">
          {withLogin.length ? <Button variant="secondary" size="sm" disabled={checkingAny} onClick={() => checkSome(withLogin)}>{checkingAny ? "Checking portals…" : "Check portals now"}</Button> : null}
          <Button variant="secondary" size="sm" aria-expanded={panel === "forward"} onClick={() => setPanel(panel === "forward" ? null : "forward")}>Forward a setup email</Button>
          <Button size="sm" onClick={() => setPanel(panel === "add" ? null : "add")}>I already applied — add its portal</Button>
        </div>
      </header>

      {busy || progress || forwarding || notice ? <div role="status" aria-live="polite" className="cf-apps-progress">{busy ? "Saving…" : progress || forwarding || notice}</div> : <div role="status" aria-live="polite" className="cf-sr-only" />}
      {error ? <div role="alert" className="cf-notice">{error}</div> : null}

      {panel === "import" ? <ImportCollegeApps onClose={() => { setPanel(null); if (window.location.hash.indexOf("import") > -1) window.location.hash = "applications"; }} onImported={(j) => {
        onTrackerChange(j.data);
        setPanel(null);
        setNotice(j.added || j.linked ? `Brought over ${j.added} school${j.added === 1 ? "" : "s"}${j.linked ? ` and ${j.linked} login${j.linked === 1 ? "" : "s"} for schools already here` : ""}.` : "Everything from College Apps is already here.");
      }} /> : null}
      {panel === "forward" ? <ForwardEmails onClose={() => setPanel(null)} master={master} inbox={inbox} onInbox={setInbox} /> : null}
      {panel === "master" ? <window.MasterLoginPanel master={master} apps={tracker.apps} act={act} busy={busy} onClose={() => setPanel(null)} /> : null}
      {panel === "add" ? <AddSchool title="Add a portal" tracked={tracker.apps} shortlist={data.colleges} onAdd={onAdd} onClose={() => setPanel(null)} /> : null}

      {apps.length === 0 && noPortal.length === 0 ? (
        panel !== "import" ? (
          <div className="cf-empty cf-empty--page"><h2>No portals yet</h2><p>Once you submit, add the school here and save its portal login. Forge then checks it for you.</p><div><button type="button" className="fg-btn fg-btn--secondary" onClick={() => setPanel("forward")}>Forward a setup email</button><button type="button" className="cf-link-btn" onClick={() => setPanel("import")}>Bring your schools over from College Apps</button></div></div>
        ) : null
      ) : (
        <React.Fragment>
          <div className="cf-apps-toolbar">
            <div className="cf-apps-toolbar__views">
              {counts.length ? <div className="cf-apps-summary" aria-label="Summary">{counts.map(([s, n]) => <span key={s.id}><strong>{n}</strong>{s.label.toLowerCase()}</span>)}</div> : null}
              <SchoolSearch value={query} onChange={setQuery} />
              <a className="cf-link-btn" href="#timeline/dates" title="Every deadline and decision date is on the Timeline" aria-label="Every deadline and decision date is on the Timeline">Timeline</a>
            </div>
            <div className="cf-apps-toolbar__auto">
              <span className="cf-apps-autocheck">
                <label className="cf-apps-auto">
                  <input type="checkbox" checked={tracker.autocheck} disabled={busy} onChange={(e) => act({ action: "autocheck", on: e.target.checked }, e.target.checked ? "Automatic checks are on." : "Automatic checks are off.")} />
                  Check portals
                </label>
                {tracker.autocheck ? <window.CheckSchedule schedule={tracker.schedule} act={act} busy={busy} /> : <span className="cf-apps-schedule__next">automatically</span>}
              </span>
              <label className="cf-apps-auto">
                <input type="checkbox" aria-label="Email me when a portal changes" checked={tracker.emails !== false} disabled={busy || !tracker.autocheck} onChange={(e) => act({ action: "emails", on: e.target.checked }, e.target.checked ? "Forge will email you when a portal changes." : "Portal emails are off.")} />
                Email changes
              </label>
            </div>
          </div>
          {[{ id: "attention", label: "Needs attention", list: attention }].concat(APP_STAGES.map((s) => ({ id: s.id, label: s.label, list: quiet.filter((a) => a.stage === s.id), compact: true }))).map((group) => {
            if (!group.list.length) return null;
            const list = group.list.slice().sort(group.compact ? bySoonest : byUrgency);
            return (
              <section key={group.id} className="cf-apps-group" aria-labelledby={`stage-${group.id}`}>
                <div className="cf-apps-group__head"><h2 id={`stage-${group.id}`}>{group.label}</h2><span>{list.length}</span></div>
                <ul className="cf-apps-list">
                  {list.map((a) => <AppRow key={a.id} app={a} compact={group.compact} open={!!open && open.id === a.id} onToggle={() => setOpen(open && open.id === a.id ? null : { id: a.id, attention: !group.compact })} act={act} busy={busy} checking={checking[a.id] || false} onCheck={() => checkSome([a])} onVerifyDuo={() => verifyDuo(a)} duoCode={duoCodes[a.id] || ""} master={master} data={data} onWorkspaceChange={onWorkspaceChange} />)}
                </ul>
              </section>
            );
          })}
          {searching && !attention.length && !quiet.length && !noPortalShown.length ? <div className="cf-empty">No school matches “{query.trim()}”.</div> : null}
          {noPortalShown.length ? (
            <section className="cf-apps-group" aria-labelledby="stage-noportal">
              <div className="cf-apps-group__head"><h2 id="stage-noportal">No portal yet</h2><span>{noPortalShown.length}</span></div>
              <p className="cf-help" style={{ margin: "0 0 8px" }}>Open a school to add its portal link and login once you have them.</p>
              <ul className="cf-apps-list">
                {noPortalShown.map((a) => <AppRow key={a.id} app={a} compact open={!!open && open.id === a.id} onToggle={() => setOpen(open && open.id === a.id ? null : { id: a.id, attention: false })} act={act} busy={busy} checking={checking[a.id] || false} onCheck={() => checkSome([a])} onVerifyDuo={() => verifyDuo(a)} duoCode={duoCodes[a.id] || ""} master={master} data={data} onWorkspaceChange={onWorkspaceChange} />)}
              </ul>
            </section>
          ) : null}
          {panel !== "import" ? <p className="cf-help">Coming from College Apps? <button type="button" className="cf-link-btn" onClick={() => setPanel("import")}>Bring your schools over</button>.</p> : null}
          {panel !== "master" ? <p className="cf-help">Use the same password on many portals? <button type="button" className="cf-link-btn" onClick={() => setPanel("master")}>{master && master.on ? "Manage your master login" : "Save a master login"}</button>.</p> : null}
        </React.Fragment>
      )}
    </div>
  );
}

window.Applications = Applications;
window.AppDetails = AppDetails;
