// Day-by-day views of the writing plan for the Timeline tab: every outline, draft and final pass as its own
// dated step, in the order to do them, and a month calendar with those steps beside the Timeline's dates.
// The plan itself comes from writing-schedule.js; this file only lays it out.
const TLV = window.cfTimelinePlan;
const STEP_NAMES = { outline: "Outline", draft: "Draft", final: "Final pass" };
const STEP_ORDER = { outline: 0, draft: 1, final: 2 };
const EVENT_NAMES = { deadline: "Deadline", related: "Also due", aid: "Aid form", scholarship: "Scholarship", milestone: "Milestone", decision: "Decision", task: "To-do" };

const isoOf = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
const dateOf = (iso) => new Date(iso + "T12:00:00");
const dayHeading = (iso, today) => {
  const label = dateOf(iso).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  const n = TLV.dayDiff(today, iso);
  return n === 0 ? `Today · ${label}` : n === 1 ? `Tomorrow · ${label}` : label;
};
const limitText = (s) => (s.limit ? `${s.limit} ${/character/i.test(s.unit || "") ? "characters" : "words"}` : "");
const essayLink = (id) => "#essays/" + encodeURIComponent(id);
const mondayOf = (iso) => { const d = dateOf(iso); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoOf(d); };

/** Every remaining writing step, soonest first: [{date, step, id, label, school, limit, unit, behind}]. */
function planSteps(schedule) {
  return schedule.groups
    .flatMap((g) => g.essays.flatMap((e) => ["outline", "draft", "final"].filter((s) => e.targets[s]).map((s) => ({
      date: e.targets[s], step: s, id: e.id, label: e.label, school: g.title, limit: e.limit, unit: e.unit, behind: !!e.behind,
    }))))
    .sort((a, b) => a.date.localeCompare(b.date) || STEP_ORDER[a.step] - STEP_ORDER[b.step] || a.school.localeCompare(b.school));
}

function StepRow({ s, today }) {
  const late = s.date < today;
  return (
    <li className={"cf-tlv-step" + (late ? " is-late" : "")}>
      <a href={essayLink(s.id)}>
        <span className={"cf-tlv-chip cf-tlv-chip--" + s.step}>{STEP_NAMES[s.step]}</span>
        <span className="cf-tlv-step__what"><strong>{s.label}</strong><span>{[s.school, limitText(s)].filter(Boolean).join(" · ")}</span></span>
        {late ? <span className="cf-tlv-step__late">Overdue</span> : null}
      </a>
    </li>
  );
}

/** Steps grouped under a heading for each day, in date order. */
function StepDays({ steps, today }) {
  const days = [];
  steps.forEach((s) => {
    const last = days[days.length - 1];
    if (last && last.date === s.date) last.steps.push(s); else days.push({ date: s.date, steps: [s] });
  });
  return (
    <div className="cf-tlv-days">
      {days.map((d) => (
        <section key={d.date} className="cf-tlv-day">
          <h4 className="cf-nums">{dayHeading(d.date, today)}</h4>
          <ol>{d.steps.map((s) => <StepRow s={s} today={today} key={s.id + s.step} />)}</ol>
        </section>
      ))}
    </div>
  );
}

/** This week: what to finish each day, then what to get going on that's due after the week ends. */
function WeekSteps({ schedule, week, today }) {
  const steps = planSteps(schedule);
  const due = steps.filter((s) => s.date <= week.end);
  const dueKeys = new Set(due.map((s) => s.id + s.step));
  const ahead = week.items
    .map((it) => ({ it, next: it.steps.find((x) => !dueKeys.has(it.id + x.step)) }))
    .filter((x) => x.next)
    .sort((a, b) => a.next.by.localeCompare(b.next.by));
  return (
    <React.Fragment>
      {due.length ? <StepDays steps={due} today={today} /> : null}
      {ahead.length ? (
        <section className="cf-tlv-ahead">
          <h4>Start this week, due later</h4>
          <ol>
            {ahead.map(({ it, next }) => (
              <li key={it.id}>
                <a href={essayLink(it.id)}>
                  <span className={"cf-tlv-chip cf-tlv-chip--" + next.step}>{STEP_NAMES[next.step]}</span>
                  <span className="cf-tlv-step__what"><strong>{it.label}</strong><span>{it.school}</span></span>
                  <span className="cf-tlv-step__due cf-nums">due {dateOf(next.by).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}</span>
                </a>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </React.Fragment>
  );
}

/** The whole plan in order, one block per week. */
function StepsByWeek({ schedule, today }) {
  const steps = planSteps(schedule);
  const words = new Map(schedule.weeks.map((w) => [w.start, w.words]));
  const weeks = [];
  steps.forEach((s) => {
    const start = mondayOf(s.date);
    const last = weeks[weeks.length - 1];
    if (last && last.start === start) last.steps.push(s); else weeks.push({ start, steps: [s] });
  });
  if (!weeks.length) return <p className="cf-help">Every essay on your list is marked final, or has no prompts saved yet.</p>;
  const thisMonday = mondayOf(today);
  return (
    <div className="cf-tlv-weeks">
      {weeks.map((w) => (
        <section key={w.start} className="cf-tlv-week">
          <header>
            <h3>{w.start === thisMonday ? "This week" : `Week of ${TLV.shortDate(w.start)}`}</h3>
            <span className="cf-nums">{[`${w.steps.length} step${w.steps.length === 1 ? "" : "s"}`, words.get(w.start) ? `about ${words.get(w.start).toLocaleString()} words` : ""].filter(Boolean).join(" · ")}</span>
          </header>
          <StepDays steps={w.steps} today={today} />
        </section>
      ))}
    </div>
  );
}

/** Calendar entries by day: writing steps plus the Timeline's own dates (not the rounds the student isn't using). */
function calendarEntries(schedule, months) {
  const by = new Map();
  const add = (date, entry) => { if (!by.has(date)) by.set(date, []); by.get(date).push(entry); };
  planSteps(schedule).forEach((s) => add(s.date, { kind: "step", step: s.step, title: s.school, sub: `${STEP_NAMES[s.step]}: ${s.label}`, href: essayLink(s.id) }));
  months.forEach((m) => m.events.forEach((e) => {
    if (e.kind === "other-round") return;
    add(e.date, { kind: e.kind, title: e.title, sub: e.sub || EVENT_NAMES[e.kind] || "", href: e.href || (e.slug ? window.cfSchoolDetail.hashFor(e.slug) : null) });
  }));
  return by;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function CalendarEntry({ e }) {
  const label = e.kind === "step" ? STEP_NAMES[e.step] : EVENT_NAMES[e.kind] || "";
  const body = <><span className="cf-tlv-cal__kind">{label}</span> {e.title}</>;
  return (
    <li className={"cf-tlv-cal__entry cf-tlv-cal__entry--" + (e.kind === "step" ? "step-" + e.step : e.kind)} title={`${label}: ${e.title}${e.sub ? ` · ${e.sub}` : ""}`}>
      {e.href ? <a href={e.href}>{body}</a> : <span>{body}</span>}
    </li>
  );
}

/** A month grid (Mon–Sun) of writing steps and dates; on a phone, the same month as a list of days. */
function TimelineCalendar({ schedule, months, today }) {
  const entries = React.useMemo(() => calendarEntries(schedule, months), [schedule, months]);
  const [month, setMonth] = React.useState(today.slice(0, 7));
  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1, 12);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(y, m, 0).getDate();
  const cells = Array.from({ length: Math.ceil((lead + days) / 7) * 7 }, (_, i) => {
    const n = i - lead + 1;
    return n >= 1 && n <= days ? `${month}-${String(n).padStart(2, "0")}` : null;
  });
  const shift = (k) => { const d = new Date(y, m - 1 + k, 1, 12); setMonth(isoOf(d).slice(0, 7)); };
  const inMonth = cells.filter((c) => c && entries.has(c));
  return (
    <section className="cf-tlv-cal" aria-labelledby="tl-cal-title">
      <header className="cf-tlv-cal__head">
        <h2 id="tl-cal-title">{first.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</h2>
        <div className="cf-tlv-cal__nav">
          <button type="button" className="cf-link-btn" onClick={() => shift(-1)} aria-label="Previous month">← Prev</button>
          {month !== today.slice(0, 7) ? <button type="button" className="cf-link-btn" onClick={() => setMonth(today.slice(0, 7))}>Today</button> : null}
          <button type="button" className="cf-link-btn" onClick={() => shift(1)} aria-label="Next month">Next →</button>
        </div>
      </header>
      <ol className="cf-tlv-cal__legend" aria-label="Key">
        <li className="cf-tlv-cal__entry--step-outline">Writing step</li>
        <li className="cf-tlv-cal__entry--deadline">Deadline</li>
        <li className="cf-tlv-cal__entry--decision">Decision</li>
        <li className="cf-tlv-cal__entry--milestone">Milestone or other date</li>
      </ol>
      <div className="cf-tlv-cal__grid" role="grid" aria-label="Calendar">
        {WEEKDAYS.map((d) => <div key={d} className="cf-tlv-cal__dow" role="columnheader">{d}</div>)}
        {cells.map((iso, i) => (
          <div key={iso || "x" + i} role="gridcell" className={"cf-tlv-cal__cell" + (!iso ? " is-blank" : "") + (iso === today ? " is-today" : "") + (iso && iso < today ? " is-past" : "")}>
            {iso ? <span className="cf-tlv-cal__num cf-nums">{Number(iso.slice(8))}</span> : null}
            {iso && entries.has(iso) ? <ul>{entries.get(iso).map((e, k) => <CalendarEntry e={e} key={k} />)}</ul> : null}
          </div>
        ))}
      </div>
      <div className="cf-tlv-cal__agenda">
        {inMonth.length ? inMonth.map((iso) => (
          <section key={iso} className="cf-tlv-day">
            <h4 className="cf-nums">{dayHeading(iso, today)}</h4>
            <ul>{entries.get(iso).map((e, k) => <CalendarEntry e={e} key={k} />)}</ul>
          </section>
        )) : <p className="cf-help">Nothing planned this month.</p>}
      </div>
    </section>
  );
}

window.cfTimelineViews = { planSteps, WeekSteps, StepsByWeek, TimelineCalendar };
