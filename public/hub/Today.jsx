// Today uses the same application snapshot and writing targets as Progress and Timeline.
const TL = window.cfTimelinePlan;
const { todayIso, SchoolMark, APP_ROUNDS } = window.cfApp;
const dateOf = iso => new Date(iso + "T12:00:00");
const progressLink = app => "#progress/app-" + encodeURIComponent(app.id);
const paths = {
  right: "M5 12h14m-6-6 6 6-6 6", next: "m9 6 6 6-6 6", prev: "m15 6-6 6 6 6",
  plus: "M12 5v14M5 12h14", check: "m5 12 4 4 10-10",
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
    <div className="fg-today__head"><h2>Today’s plan</h2>{tasks.length > 0 && <small aria-live="polite">{tasks.filter(t => t.done).length} of {tasks.length} done</small>}</div>
    {tasks.map(t => <div key={t.key} className={"fg-task" + (t.done ? " is-done" : "")}>
      <button type="button" className="fg-tick" aria-pressed={t.done} aria-label={"Complete " + t.title + " for " + t.school} disabled={busy} onClick={() => toggle(t)}><Icon name="check" /></button>
      <div className="fg-task__what"><strong>{t === first ? <span className="fg-mark">{t.title}</span> : t.title}</strong><div className="fg-today__sub">{t.appId && <SchoolMark name={t.school} logo={apps.get(t.appId)?.logo} />}{t.school}</div></div>
      <a className={"fg-btn fg-btn--sm " + (t === first ? "fg-btn--primary" : "fg-btn--secondary")} aria-label={t.action + " · " + t.title} href={t.href}>{t.action}</a>
    </div>)}
    {!tasks.length && <p className="fg-today__empty">Nothing due today. <a href="#timeline/week">See your writing plan</a></p>}
    {adding ? <form className="fg-task-form" onSubmit={add}>
      <input autoFocus required name="task" maxLength={300} placeholder="What needs to happen?" aria-label="Task" />
      <select name="school" aria-label="School" required>{plan.active.map(id => <option key={id} value={id}>{apps.get(id).name}</option>)}</select>
      <button className="fg-btn fg-btn--primary" disabled={busy}>Add task</button>
      <button type="button" className="fg-btn fg-btn--ghost" disabled={busy} onClick={() => { setAdding(false); setError(""); }}>Cancel</button>
    </form> : plan.active.length ? <button type="button" className="fg-btn fg-btn--ghost fg-today__add" onClick={() => setAdding(true)}><Icon name="plus" />Add task</button>
      : <a href="#progress" className="fg-btn fg-btn--ghost fg-today__add"><Icon name="plus" />Add a school</a>}
    {error && <p role="alert" className="fg-today__error">{error}</p>}
  </section>;
}

/**
 * The season line: every deadline and decision date from today to the last one, each college's logo standing on
 * its date. Deadlines stand above the line and decisions hang below it.
 */
function SeasonLine({ events, today, apps }) {
  const ref = React.useRef(null);
  const [width, setWidth] = React.useState(0);
  React.useLayoutEffect(() => {
    if (!ref.current) return undefined;
    const watch = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  const due = events.filter(e => e.appId && e.kind === "deadline");
  // An application's own deadline counts even when its college is set to another round.
  const missed = [...apps.values()].filter(a => a.deadline && !TL.isSubmitted(a) && !due.some(e => e.appId === a.id))
    .map(a => ({ kind: "deadline", date: a.deadline, title: "Application due", href: progressLink(a), appId: a.id, school: a.name }));
  const dated = [...due, ...missed, ...events.filter(e => e.appId && e.kind === "decision")]
    .filter(e => e.date >= today && Number.isFinite(dateOf(e.date).getTime())).sort((a, b) => a.date.localeCompare(b.date));
  if (!dated.length) return null;
  const days = iso => Math.round((dateOf(iso) - dateOf(today)) / 864e5);
  const span = Math.max(56, days(dated[dated.length - 1].date) + 6);
  const at = iso => days(iso) / span * 100;
  const months = [];
  for (let d = new Date(dateOf(today).getFullYear(), dateOf(today).getMonth() + 1, 1, 12); ; d = new Date(d.getFullYear(), d.getMonth() + 1, 1, 12)) {
    const x = (d - dateOf(today)) / 864e5 / span * 100;
    if (x > 98) break;
    months.push({ x, label: d.toLocaleDateString("en-US", { month: "short" }) });
  }
  // Dates closer together than a logo share a stack.
  const gap = width ? 34 / width * 100 : 4;
  const stacks = kind => dated.filter(e => e.kind === kind).reduce((all, e) => {
    const x = at(e.date), last = all[all.length - 1];
    if (last && x - last.x < gap) last.items.push(e); else all.push({ x, items: [e] });
    return all;
  }, []);
  const dueStacks = stacks("deadline"), out = stacks("decision");
  const tall = list => Math.min(4, Math.max(0, ...list.map(s => s.items.length)));
  const stack = (s, kind) => <div key={kind + s.x} className={"fg-season__stack is-" + kind} style={{ left: s.x + "%" }}>
    {s.items.slice(0, s.items.length > 4 ? 3 : 4).map((e, i) => {
      const label = `${e.school}: ${e.title}, ${TL.shortDate(e.date)}`;
      return <a key={e.appId + i} href={e.href} title={label} aria-label={label}><SchoolMark name={e.school} logo={apps.get(e.appId)?.logo} /></a>;
    })}
    {s.items.length > 4 && <a className="fg-season__more" href="#timeline/dates" aria-label={`${s.items.length - 3} more around ${TL.shortDate(s.items[3].date)}`}>+{s.items.length - 3}</a>}
  </div>;
  // Month names keep clear of "Today" and of each other.
  const room = width ? 52 / width * 100 : 6;
  let shown = 0;
  return <div className="fg-season" style={{ "--above": tall(dueStacks), "--below": tall(out) }} aria-label="Your season" role="group">
    <div className="fg-season__track" ref={ref}>
      {width > 0 && dueStacks.map(s => stack(s, "due"))}
      <div className="fg-season__line" />
      {months.map(m => { const fits = m.x - shown >= room; if (fits) shown = m.x; return <React.Fragment key={m.x}><i style={{ left: m.x + "%" }} />{fits && <span style={{ left: m.x + "%" }}>{m.label}</span>}</React.Fragment>; })}
      <b className="fg-mark">Today</b>
      {width > 0 && out.map(s => stack(s, "decision"))}
    </div>
    <div className="fg-season__key">{dueStacks.length > 0 && <span>Above the line: applications due</span>}{out.length > 0 && <span>Below: decisions</span>}</div>
  </div>;
}

function Week({ events, today, apps }) {
  const [day, select] = React.useState(today);
  const start = TL.addDays(day, -((dateOf(day).getDay() + 6) % 7));
  const upcoming = window.cfTodayPlan.nextEvents(events, day);
  const week = React.useRef(null);
  const glide = window.cfMotion.useGlide(week, "[aria-pressed=true]", [day, start]);
  return <section>
    <div className="fg-today__head"><h2>{dateOf(TL.addDays(start, 3)).toLocaleString("en-US", { month: "long", year: "numeric" })}</h2>
      <div>{day !== today && <button type="button" className="fg-btn fg-btn--ghost fg-btn--sm" onClick={() => select(today)}>Today</button>}
        {[-7, 7].map(n => <button type="button" className="cf-icon-btn" key={n} aria-label={n < 0 ? "Previous week" : "Next week"} onClick={() => select(TL.addDays(start, n))}><Icon name={n < 0 ? "prev" : "next"} /></button>)}</div>
    </div>
    <div className="fg-week" ref={week}>{glide}{["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((label, i) => {
      const iso = TL.addDays(start, i);
      return <button type="button" key={label} aria-label={TL.shortDate(iso)} aria-pressed={day === iso} className={(events.some(e => e.date === iso) ? "has-event" : "") + (iso === today ? " is-today" : "")} onClick={() => select(iso)}><small>{label}</small><span>{dateOf(iso).getDate()}</span></button>;
    })}</div>
    {upcoming.map((e, i) => <a key={e.date + i} className="fg-agenda" href={e.href}>
      <time dateTime={e.date}>{TL.shortDate(e.date)}</time>
      <span><strong>{e.title}</strong>{e.appId && <small>{e.school}</small>}</span>{e.appId && <SchoolMark name={e.school} logo={apps.get(e.appId)?.logo} />}
    </a>)}
    {!upcoming.length && <p className="fg-today__empty">No dates after this. <a href="#timeline/calendar">Open calendar</a></p>}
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
  return <div className="fg-today">
    <header className="fg-today__hello">
      <h1>{greeting}{name ? ", " + name : ""}</h1>
      <p>{now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}{total > 0 && <span>{submitted} of {total} {total === 1 ? "application" : "applications"} submitted</span>}</p>
      {!total && <a className="fg-btn fg-btn--primary" href="#shortlist">Build your college list</a>}
    </header>
    <SeasonLine events={plan.events} today={today} apps={byId} />
    <div className="fg-today__cols">
      <DayPlan key={data.draftStorageKey} apps={byId} plan={plan} today={today} onWorkspaceChange={onWorkspaceChange} onTrackerChange={onTrackerChange} />
      <Week apps={byId} events={plan.events} today={today} />
    </div>
    <section>
      <div className="fg-today__head"><h2>Applications</h2>{total > 0 && <button type="button" className="fg-btn fg-btn--ghost fg-btn--sm" onClick={() => onNavigate("progress")}>View all {total}</button>}</div>
      {total ? <div className="fg-apps">
        <div className="fg-apps__row fg-apps__labels" aria-hidden="true"><span>College</span><span>Round</span><span>Deadline</span><span>Status</span></div>
        {preview.map(a => <a key={a.id} className="fg-apps__row" href={progressLink(a)}>
          <span><SchoolMark name={a.name} logo={byId.get(a.id)?.logo} /><strong>{a.name}</strong></span>
          <span>{APP_ROUNDS.find(r => r.id === a.round)?.label || a.round || "No round yet"}</span>
          <time>{a.deadline ? TL.shortDate(a.deadline) : "No date yet"}</time>
          <span><span className="fg-status" style={{ "--dot": window.cfApp.statusMeta(byId.get(a.id)?.status).tone }}>{a.statusLabel}</span></span>
        </a>)}
      </div> : <p className="fg-today__empty">Track a school to see its deadline and status here. <a href="#progress">Add a school</a></p>}
    </section>
  </div>;
}
window.Today = Today;
