// Today uses the same application snapshot and writing targets as Progress and Timeline.
const TL = window.cfTimelinePlan;
const { todayIso, SchoolMark, APP_ROUNDS } = window.cfApp;
const dateOf = iso => new Date(iso + "T12:00:00");
const progressLink = app => "#progress/app-" + encodeURIComponent(app.id);
const paths = {
  right: "M5 12h14m-6-6 6 6-6 6", next: "m9 6 6 6-6 6", prev: "m15 6-6 6 6 6",
  plus: "M12 5v14M5 12h14", check: "m5 12 4 4 10-10",
  sun: "M2 18h20M5 21h14M6 15a6 6 0 1 1 12 0M1 14h2m18 0h2M12 2v3M4 6l2 2m12 0 2-2",
};
function Icon({ name }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

function DayPlan({ apps, plan, today, onWorkspaceChange, onTrackerChange }) {
  const [adding, setAdding] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  // Progress only returns open follow-ups. Keep a checked row here for immediate undo.
  const [completed, setCompleted] = React.useState([]);
  const tasks = plan.tasks.slice();
  tasks.push(...completed.filter(t => !tasks.some(item => item.key === t.key)));
  const first = tasks.find(t => !t.done);
  async function save(action) {
    setBusy(true);
    setError("");
    try { await action(); }
    catch { setError("Couldn’t save this task. Please try again."); }
    finally { setBusy(false); }
  }
  const toggle = t => save(async () => {
    const done = !t.done;
    if (t.followUpId) {
      const result = await window.cfApi.applications({ action: "followup-set", id: t.appId, followUpId: t.followUpId, done });
      onTrackerChange(result.data);
      setCompleted(done ? [...completed, { ...t, done }] : completed.filter(item => item.key !== t.key));
    } else {
      onWorkspaceChange(await window.cfApi.patch({ plannerToggle: { key: t.key, done } }));
    }
  });
  const add = event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = form.get("task").trim();
    if (!text) return setError("Enter a task.");
    save(async () => {
      const result = await window.cfApi.applications({ action: "followup-add", id: form.get("school"), text, due: today });
      onTrackerChange(result.data);
      setAdding(false);
    });
  };
  return <section>
    <div className="qt-head"><h2>Today’s plan</h2><small aria-live="polite">{tasks.filter(t => t.done).length} of {tasks.length} done</small></div>
    {tasks.map(t => <div key={t.key} className="qt-task">
      <button type="button" className="qt-tick" aria-pressed={t.done} aria-label={"Complete " + t.title + " for " + t.school} disabled={busy} onClick={() => toggle(t)}>{t.done && <Icon name="check" />}</button>
      <div><strong>{t.title}</strong><div className="qt-sub">{t.appId && <SchoolMark name={t.school} logo={apps.get(t.appId)?.logo} />}{t.school}</div></div>
      <a className={t === first ? "qt-primary" : "qt-ghost"} aria-label={t.action + " · " + t.title} href={t.href}>{t.action}<Icon name="right" /></a>
    </div>)}
    {!tasks.length && <p className="qt-empty">No tasks due today. <a href="#timeline/week">Check your writing plan</a></p>}
    {adding ? <form className="qt-form" onSubmit={add}>
      <input autoFocus required name="task" maxLength={300} placeholder="What needs to happen?" aria-label="Task" />
      <select name="school" aria-label="School" required>{plan.active.map(id => <option key={id} value={id}>{apps.get(id).name}</option>)}</select>
      <button className="qt-primary" disabled={busy}>Add task</button>
      <button type="button" disabled={busy} onClick={() => { setAdding(false); setError(""); }}>Cancel</button>
    </form> : plan.active.length ? <button type="button" className="qt-link qt-add" onClick={() => setAdding(true)}><Icon name="plus" />Add task</button>
      : <a href="#progress" className="qt-link qt-add"><Icon name="plus" />Add a school</a>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

function Week({ events, today, apps }) {
  const [day, select] = React.useState(today);
  const start = TL.addDays(day, -((dateOf(day).getDay() + 6) % 7));
  const upcoming = window.cfTodayPlan.nextEvents(events, day);
  return <section>
    <div className="qt-head"><h2>{dateOf(TL.addDays(start, 3)).toLocaleString("en-US", { month: "long", year: "numeric" })}</h2>
      <div>{[-7, 7].map(n => <button type="button" key={n} aria-label={n < 0 ? "Previous week" : "Next week"} onClick={() => select(TL.addDays(start, n))}><Icon name={n < 0 ? "prev" : "next"} /></button>)}</div>
    </div>
    <div className="qt-week">{["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((label, i) => {
      const iso = TL.addDays(start, i);
      return <button type="button" key={iso} aria-label={TL.shortDate(iso)} aria-pressed={day === iso} className={events.some(e => e.date === iso) ? "qt-event" : ""} onClick={() => select(iso)}><small>{label}</small><span>{dateOf(iso).getDate()}</span></button>;
    })}</div>
    {upcoming.map((e, i) => <a key={e.date + i} className="qt-agenda" href={e.href}>
      <time dateTime={e.date}>{TL.shortDate(e.date)}</time>{e.appId && <SchoolMark name={e.school} logo={apps.get(e.appId)?.logo} />}
      <span>{e.title}{e.appId && <small>{e.school}</small>}</span><Icon name="next" />
    </a>)}
    {!upcoming.length && <p className="qt-empty">No upcoming dates. <a href="#timeline/calendar">Open calendar</a></p>}
    {day !== today && <button type="button" className="qt-link" onClick={() => select(today)}>Back to today</button>}
  </section>;
}

function Today({ data, tracker, onWorkspaceChange, onTrackerChange, onNavigate }) {
  const now = new Date(), today = todayIso();
  const name = data.applicant?.name?.trim().split(/\s+/)[0];
  const greeting = now.getHours() < 12 ? "Good morning" : now.getHours() < 18 ? "Good afternoon" : "Good evening";
  const apps = tracker.apps;
  const byId = new Map(apps.map(a => [a.id, a]));
  const plan = React.useMemo(() => window.cfTodayPlan.todayPlan(data, apps, today), [data, apps, today]);
  const { submitted, total, preview } = plan.applications;
  const bars = Math.min(12, total);
  return <div className="quad-today">
    <div className="qt-hero"><div className="qt-landscape" /><div className="qt-wrap">
      <div className="qt-date"><Icon name="sun" />{now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</div>
      <h1>{greeting}{name ? ", " + name : ""}.</h1>
      {total ? <div className="qt-progress"><span aria-hidden="true">{Array.from({ length: bars }, (_, i) => <i key={i} className={i < Math.round(submitted / total * bars) ? "qt-filled" : ""} />)}</span>
        <span><strong>{submitted} of {total}</strong> {total === 1 ? "application" : "applications"} submitted</span></div>
        : <a className="qt-link" href="#shortlist">Build your college list <Icon name="right" /></a>}
    </div></div>
    <div className="qt-wrap">
      <div className="qt-spread">
        <DayPlan key={data.draftStorageKey} apps={byId} plan={plan} today={today} onWorkspaceChange={onWorkspaceChange} onTrackerChange={onTrackerChange} />
        <Week apps={byId} events={plan.events} today={today} />
      </div>
      <section>
        <div className="qt-head"><h2>Applications</h2><button type="button" className="qt-link" onClick={() => onNavigate("progress")}>View all {total || ""} <Icon name="right" /></button></div>
        {total ? <React.Fragment>
          <div className="qt-row qt-labels"><span>College</span><span>Round</span><span>Deadline</span><span>Status</span></div>
          {preview.map(a => <a key={a.id} className="qt-row" href={progressLink(a)}>
            <span><SchoolMark name={a.name} logo={byId.get(a.id)?.logo} /><strong>{a.name}</strong></span>
            <span>{APP_ROUNDS.find(r => r.id === a.round)?.label || a.round || "Not set"}</span>
            <time>{a.deadline ? TL.shortDate(a.deadline) : "—"}</time>
            <span className={"qt-status" + (a.submitted ? " qt-sent" : "")}>{a.statusLabel}</span>
            <Icon name="next" />
          </a>)}
        </React.Fragment> : <p className="qt-empty">Track a school to see its deadlines and status here. <a href="#progress">Add a school</a></p>}
      </section>
    </div>
  </div>;
}
window.Today = Today;
