const { Badge, Button } = window.CollegeForgeDesignSystem_e95e63;

/**
 * The parent and counselor dashboard, cut on the server to the level each student chose (lib/parent-view.ts).
 * With more than one student it opens on a roster sorted by who needs a look first (lib/follower-summary.ts),
 * then one student at a time. Parents only read; counselors can also leave notes. Opens instead of the hub
 * for someone with no applications of their own, or with ?view=parent. Someone who also applies can start
 * their own workspace from the footer.
 */

/** Per account, so another parent signing in on this browser still lands on their dashboard. */
const ownKey = (me) => "cf.ownWorkspace." + ((me && me.user && me.user.email) || "");

window.cfWantsParentDashboard = (me) => {
  const students = (me && me.parent && me.parent.students) || 0;
  if (!students) return false;
  if (new URLSearchParams(window.location.search).get("view") === "parent") return true;
  let own = false;
  try { own = localStorage.getItem(ownKey(me)) === "1"; } catch (e) {}
  return !!me.parent.home && !own;
};

const STATUS_WORDS = {
  not_started: "Not started", in_progress: "In progress", submitted: "Submitted", processed: "Processed", n_a: "Not needed",
  not_asked: "Not asked", asked: "Asked", waived: "Waived", researching: "Researching", won: "Won", lost: "Not awarded", skipped: "Skipped",
};
const word = (s) => STATUS_WORDS[s] || s || "—";

async function getJson(url, body) {
  const res = await fetch(url, body
    ? { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
    : { credentials: "same-origin", cache: "no-store" });
  const j = await res.json().catch(() => ({}));
  if (res.status === 401) { window.location.reload(); throw new Error("Please sign in again."); }
  if (!res.ok || j.success === false) throw new Error((j && j.error) || "Couldn't load this. Try again.");
  return j.data;
}

function ParentSection({ title, count, children }) {
  return (
    <section className="cf-parent-section">
      <h2>{title}{count != null ? <span className="cf-nums"> {count}</span> : null}</h2>
      {children}
    </section>
  );
}

const firstOf = (name) => (name || "Your student").trim().split(/\s+/)[0];

const inDays = (n) => (n === 0 ? "today" : n === 1 ? "tomorrow" : n < 0 ? `${-n}d late` : `in ${n}d`);

const SORTS = [
  ["attention", "Needs a look first"],
  ["next", "Next deadline"],
  ["name", "Name"],
];

function sortStudents(list, by) {
  const copy = [...list];
  const name = (a, b) => a.name.localeCompare(b.name);
  const next = (s) => (s.summary.next ? s.summary.next.date : "9999");
  if (by === "name") return copy.sort(name);
  if (by === "next") return copy.sort((a, b) => next(a).localeCompare(next(b)) || name(a, b));
  return copy.sort((a, b) => b.summary.attention - a.summary.attention || next(a).localeCompare(next(b)) || name(a, b));
}

/** Every student at a glance: what's late, what's due in the next two weeks, open flags, then the rest. */
const ROLE_LABEL = { parent: "Parent", counselor: "Counselor", coach: "Writing coach" };

function Roster({ students, onOpen }) {
  const { daysUntil, fmtDate } = window.cfApp;
  const [query, setQuery] = React.useState("");
  const [sort, setSort] = React.useState("attention");
  const q = query.trim().toLowerCase();
  const shown = sortStudents(students.filter((s) => !q || s.name.toLowerCase().includes(q)), sort);
  const upcoming = shown
    .flatMap((s) => s.summary.upcoming.map((u) => ({ ...u, id: s.id, who: s.name })))
    .sort((a, b) => a.date.localeCompare(b.date));
  const late = students.reduce((n, s) => n + s.summary.overdue, 0);
  return (
    <div className="family-roster">
      <header className="cf-share-head">
        <h1>Your students</h1>
        <p>
          <span className="cf-nums">{students.length}</span> students
          {late ? <React.Fragment> · <strong className="cf-nums">{late}</strong> past-due application{late === 1 ? "" : "s"}</React.Fragment> : null}
        </p>
      </header>

      <ParentSection title="Students" count={shown.length === students.length ? null : `${shown.length} of ${students.length}`}>
        <div className="cf-roster-tools">
          <input type="search" aria-label="Find a student" placeholder="Find a student" value={query} onChange={(e) => setQuery(e.target.value)} />
          <label>Sort <select value={sort} onChange={(e) => setSort(e.target.value)}>{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        </div>
        {shown.length ? (
          <ul className="cf-roster">
            {shown.map((s) => {
              const m = s.summary;
              const next = m.next ? daysUntil(m.next.date) : null;
              return (
                <li key={s.id}>
                  <button type="button" onClick={() => onOpen(s.id)}>
                    <span className="cf-roster-name"><strong>{s.name}</strong><small>{[s.cycle, ROLE_LABEL[s.role] || "Parent", s.levelLabel].filter(Boolean).join(" · ")}</small></span>
                    <span className="cf-roster-next">{m.next ? <React.Fragment><span className="cf-nums">{inDays(next)}</span><small>{m.next.title}</small></React.Fragment> : <small>No upcoming dates</small>}</span>
                    <span className="cf-roster-counts cf-nums">{s.role === "coach" ? "Essays" : `${m.submitted}/${m.applications} sent${m.decisions ? ` · ${m.decisions} decided` : ""}`}</span>
                    <span className="cf-roster-tags">
                      {m.overdue ? <Badge variant="coral">{m.overdue} late</Badge> : null}
                      {m.dueSoon ? <Badge variant="cream">{m.dueSoon} due soon</Badge> : null}
                      {m.flags ? <Badge variant="cream">{m.flags} flag{m.flags === 1 ? "" : "s"}</Badge> : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : <p className="cf-parent-empty">No student matches “{query}”.</p>}
      </ParentSection>
      {upcoming.length > 0 && <aside>
        <ParentSection title="Next two weeks" count={upcoming.length}>
          <ul className="cf-parent-rows">
            {upcoming.slice(0, 12).map((u, i) => (
              <li key={i}>
                <span className="cf-nums cf-parent-date">{fmtDate(u.date)}</span>
                <span className="cf-upcoming-what"><button type="button" className="cf-link-btn cf-roster-who" onClick={() => onOpen(u.id)}>{u.who}</button> {u.title}</span>
                <span className="cf-parent-meta cf-nums cf-upcoming-when">{inDays(daysUntil(u.date))}</span>
              </li>
            ))}
          </ul>
          {upcoming.length > 12 ? <p className="cf-parent-empty">And {upcoming.length - 12} more. Open a student to see them all.</p> : null}
        </ParentSection>
      </aside>}
    </div>
  );
}

/** Counselors: leave the student a note, in general or on an essay they can see; delete their own. */
function CounselorNotes({ d, essays, onSaved }) {
  const [text, setText] = React.useState("");
  const [essayId, setEssayId] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const name = firstOf(d.student.name);
  const send = async (body) => {
    setBusy(true);
    setErr("");
    try { onSaved(await getJson("/api/parent/" + encodeURIComponent(d.id), body)); return true; } catch (e) { setErr(e.message); return false; } finally { setBusy(false); }
  };
  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    if (await send({ action: "note", body: text.trim(), essayId: essayId || undefined })) { setText(""); setEssayId(""); }
  };
  const essayName = (id) => { const e = essays.find((x) => x.id === id); return e ? `${e.group ? `${e.group} · ` : ""}${e.label}` : ""; };
  return (
    <ParentSection title="Notes" count={d.notes.length || null}>
      <form onSubmit={submit} className="cf-note-form">
        <label className="cf-sr-only" htmlFor="cf-note-text">Note for {name}</label>
        <textarea id="cf-note-text" rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder={`A note for ${name}. They see it in Forge.`} />
        <div className="cf-note-row">
          {essays.length ? (
            <select aria-label="About" value={essayId} onChange={(e) => setEssayId(e.target.value)}>
              <option value="">General note</option>
              {essays.map((x) => <option key={x.id} value={x.id}>{essayName(x.id)}</option>)}
            </select>
          ) : <span />}
          <Button size="sm" type="submit" disabled={busy || !text.trim()}>{busy ? "Saving…" : "Leave note"}</Button>
        </div>
        {err ? <p role="alert" className="cf-parent-error">{err}</p> : null}
      </form>
      {d.notes.length ? (
        <ul className="cf-parent-rows">
          {d.notes.map((n) => (
            <li key={n.id}>
              <span><small>{n.author} · {new Date(n.createdAt).toLocaleDateString()}{n.essayId && essayName(n.essayId) ? ` · ${essayName(n.essayId)}` : ""}</small><span className="cf-note-body">{n.body}</span></span>
              {n.mine ? <button type="button" className="cf-link-btn" disabled={busy} onClick={() => { if (window.confirm("Delete this note?")) send({ action: "delete-note", noteId: n.id }); }}>Delete</button> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </ParentSection>
  );
}

function StudentView({ d, onChange }) {
  const name = firstOf(d.student.name);
  const counselor = d.role === "counselor";
  const { ParentSummary, ParentPortals, ParentDecisions, ParentDates, ParentTabBar, parentPlan } = window.cfParentTabs;
  const apps = d.progress.apps;
  const plan = parentPlan(d, window.cfApp.todayIso());
  const [tab, setTab] = React.useState("overview");
  const [target, setTarget] = React.useState(null);
  const openSection = (id, row = {}) => {
    setTarget(row);
    setTab(id);
  };
  React.useEffect(() => {
    if (!target) return;
    const school = target.app && tab === "portals" ? document.getElementById("parent-portal-" + target.app.id) : null;
    const checklist = school?.querySelector("details");
    if (checklist) checklist.open = true;
    const el = school || document.getElementById("pt-tab-" + tab);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tab, target]);
  const essays = d.essays ? [...(d.essays.commonApp || []), ...Object.entries(d.essays.supplements || {}).flatMap(([school, items]) => items.map((e) => ({ ...e, group: e.group || school })))] : [];
  return (
    <React.Fragment>
      <header className="family-hero">
        <div className="qt-landscape" aria-hidden="true" />
        <div className="family-width">
          <h1>{name}’s applications</h1>
          <div className="family-meta">
            <span>{[d.student.name, d.student.cycle].filter(Boolean).join(" · ")}</span>
            <details onBlur={(e) => { e.currentTarget.open = false; }} onKeyDown={(e) => { if (e.key === "Escape") e.currentTarget.open = false; }}>
              <summary>{d.levelLabel} access</summary>
              <p>{name} shares {d.levelSummary}. Posted decisions stay private until {name} opens them.</p>
            </details>
          </div>
          {apps.length > 0 && <div className="family-progress">
            <progress value={plan.submitted} max={apps.length} aria-label="Applications submitted" />
            <span><strong>{plan.submitted} of {apps.length}</strong> submitted</span>
            {plan.posted.length > 0 && <button type="button" className="family-posted" onClick={() => openSection("decisions")}>
              {plan.posted.length} decision{plan.posted.length === 1 ? "" : "s"} posted
            </button>}
          </div>}
        </div>
      </header>

      <ParentTabBar current={tab} onPick={(id) => { setTarget(null); setTab(id); }} tabs={[
        { id: "overview", label: "Overview" },
        { id: "progress", label: "Progress", count: apps.length },
        { id: "portals", label: "Portals" },
        { id: "decisions", label: "Decisions", count: plan.opened.length + plan.posted.length },
        { id: "dates", label: "Dates" },
        ...(counselor ? [{ id: "notes", label: "Notes", count: d.notes.length }] : []),
        ...(d.colleges ? [{ id: "more", label: "List & aid" }] : []),
        ...(d.profile || d.essays ? [{ id: "profile", label: "Profile & essays" }] : []),
      ]} />

      <div id="pt-panel" role="tabpanel" aria-labelledby={`pt-tab-${tab}`} className="cf-pt-panel family-width">
      {tab === "overview" && <ParentSummary plan={plan} total={apps.length} name={name} onPick={openSection} />}
      {counselor && <div hidden={tab !== "notes"}><CounselorNotes d={d} essays={essays} onSaved={onChange} /></div>}
      {tab === "progress" ? (apps.length ? <ProgressView initialTab={target?.followUp ? "followups" : undefined} tracker={d.progress} editable={false} oddsFor={(a) => a.odds} /> : <p className="cf-parent-empty">No applications yet.</p>) : null}
      {tab === "portals" ? <ParentPortals apps={apps} name={name} /> : null}
      {tab === "decisions" ? <ParentDecisions plan={plan} name={name} /> : null}
      {tab === "dates" ? <ParentDates rows={plan.dates} /> : null}

      {tab === "more" && d.colleges ? (
        <ParentSection title="College list" count={d.colleges.length}>
          {d.colleges.length ? (
            <ul className="cf-parent-rows">
              {d.colleges.map((c) => <li key={c.slug}><span><strong>{c.name || c.short}</strong>{c.location ? <small>{c.location}</small> : null}</span><span className="cf-parent-meta">{c.tier === "safety" ? "Likely" : c.tier ? c.tier[0].toUpperCase() + c.tier.slice(1) : ""}{c.admit ? ` · ${c.admit} admit` : ""}{c.netPrice ? ` · ${c.netPrice} net` : ""}</span></li>)}
            </ul>
          ) : <p className="cf-parent-empty">No colleges on the list yet.</p>}
        </ParentSection>
      ) : null}

      {tab === "more" && d.financialAid ? (
        <ParentSection title="Money and letters">
          <ul className="cf-parent-rows">
            <li><span>FAFSA</span><span className="cf-parent-meta">{word(d.financialAid.fafsaStatus)}</span></li>
            <li><span>CSS Profile</span><span className="cf-parent-meta">{word(d.financialAid.cssStatus)}</span></li>
            {d.financialAid.idocStatus && d.financialAid.idocStatus !== "n_a" ? <li><span>IDOC</span><span className="cf-parent-meta">{word(d.financialAid.idocStatus)}</span></li> : null}
            {(d.scholarships || []).map((s) => <li key={s.id}><span>{s.name}{s.amount ? <small>{s.amount}</small> : null}</span><span className="cf-parent-meta">{word(s.status)}</span></li>)}
            {(d.recommendations || []).map((r) => <li key={r.id}><span>Letter: {r.name}{r.subject ? <small>{r.subject}</small> : null}</span><span className="cf-parent-meta">{word(r.status)}</span></li>)}
          </ul>
        </ParentSection>
      ) : null}

      {tab === "more" && (d.aidBySchool || []).length ? (
        <ParentSection title="Aid forms by school" count={d.aidBySchool.length}>
          <ul className="cf-parent-rows">
            {d.aidBySchool.map((r) => {
              const forms = r.ignoreAid ? "Not applying for aid" : [r.css === "required" ? "CSS Profile" : r.css === "unknown" ? "CSS Profile: check the school's aid page" : "CSS Profile not required", r.idoc ? "IDOC" : ""].filter(Boolean).join(" · ");
              const next = (r.deadlines || []).find((x) => x.kind === "aid" && x.date >= window.cfApp.todayIso());
              return <li key={r.appId}><span><strong>{r.name}</strong><small>{forms}</small></span><span className="cf-parent-meta cf-nums">{next ? `Aid due ${next.date}` : ""}</span></li>;
            })}
          </ul>
        </ParentSection>
      ) : null}

      {tab === "profile" && d.profile ? (
        <ParentSection title="Profile">
          <dl className="cf-parent-stats">
            {[["GPA (weighted)", d.applicant.gpaWeighted], ["GPA (unweighted)", d.applicant.gpaUnweighted], ["SAT", d.applicant.sat], ["ACT", d.profile.testing && d.profile.testing.act]].map(([k, v]) => (
              <div key={k}><dt>{k}</dt><dd className="cf-nums">{v || "—"}</dd></div>
            ))}
          </dl>
          <p className="cf-parent-line">{[d.profile.intended, d.profile.hs, d.profile.gradYear ? `Class of ${d.profile.gradYear}` : ""].filter(Boolean).join(" · ") || "No profile details yet."}</p>
          {(d.profile.activities || []).length ? (
            <ol className="cf-parent-rows">
              {[...d.profile.activities].sort((a, b) => a.rank - b.rank).map((a) => <li key={a.rank + a.name}><span><strong>{a.name}</strong>{a.desc ? <small>{a.desc}</small> : null}</span><span className="cf-parent-meta">{a.role || a.type || ""}</span></li>)}
            </ol>
          ) : null}
        </ParentSection>
      ) : null}

      {tab === "profile" && d.essays ? (
        <ParentSection title="Essays" count={essays.length}>
          {essays.length ? essays.map((e) => {
            const draft = (d.essayDrafts && d.essayDrafts[e.id]) || "";
            const count = /character/i.test(e.unit) ? Array.from(draft).length : draft.trim() ? draft.trim().split(/\s+/).length : 0;
            return (
              <details key={e.id} className="cf-parent-essay">
                <summary>{e.group ? `${e.group} · ` : ""}{e.label} <span className="cf-nums">{count}/{e.limit} {e.unit}</span></summary>
                <p className="cf-parent-prompt">{e.prompt}</p>
                <div className="cf-parent-draft">{draft.trim() ? draft : "No draft yet."}</div>
                {counselor ? d.notes.filter((n) => n.essayId === e.id).map((n) => <p key={n.id} className="cf-essay-note"><small>{n.author}</small>{n.body}</p>) : null}
              </details>
            );
          }) : <p className="cf-parent-empty">No essays yet.</p>}
        </ParentSection>
      ) : null}
      </div>
    </React.Fragment>
  );
}

function FamilyAccent() {
  const [open, setOpen] = React.useState(false);
  const button = React.useRef(null);
  React.useEffect(() => {
    if (open) return window.cfNav.dismissMore(button.current, () => setOpen(false));
  }, [open]);
  return (
    <div className="family-accent">
      <button ref={button} type="button" className="family-theme" aria-label="Accent color" title="Accent color"
        aria-expanded={open} aria-controls="family-accents" onClick={() => setOpen(v => !v)}>
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M12 2a10 10 0 1 0 0 20c2 0 2.8-1.8 1.6-3.4C12 16.5 13 15 15.7 15H18c2.6 0 4-1.7 4-4 0-5-4.5-9-10-9Z"/>
          <path d="M6.6 13.1h.1m1.1-5h.1m4.4-2h.1m4.3 2.4h.1" strokeWidth="3" strokeLinecap="round"/>
        </svg>
      </button>
      <div id="family-accents" hidden={!open}><window.AccentPicker /></div>
    </div>
  );
}

function ParentDashboard({ account, brand, theme, onToggleTheme }) {
  const [students, setStudents] = React.useState(null);
  const [selected, setSelected] = React.useState("");
  const [view, setView] = React.useState(null);
  const [error, setError] = React.useState("");

  const loadList = React.useCallback(async () => {
    setError("");
    try {
      const data = await getJson("/api/parent");
      setStudents(data.students);
      // One student opens straight away; more open on the roster ("").
      setSelected((cur) => (data.students.some((s) => s.id === cur) ? cur : data.students.length === 1 ? data.students[0].id : ""));
    } catch (e) { setError(e.message); }
  }, []);
  React.useEffect(() => { loadList(); }, [loadList]);
  const roles = new Set((students || []).map((s) => s.role));
  const coachOnly = roles.size === 1 && roles.has("coach");
  const board = coachOnly ? "Writing coach" : roles.size === 1 && roles.has("counselor") ? "Counselor" : roles.size <= 1 ? (account && account.parent && account.parent.counselor ? "Counselor" : "Parent") : "Family & counselor";
  React.useEffect(() => { document.title = (coachOnly ? "Essays" : `${board} dashboard`) + " · College Forge"; }, [board, coachOnly]);

  const [attempt, setAttempt] = React.useState(0);
  React.useEffect(() => {
    if (!selected) { setView(null); return; }
    let live = true;
    setView(null);
    getJson("/api/parent/" + encodeURIComponent(selected)).then((d) => { if (live) setView(d); }, (e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [selected, attempt]);
  const retry = () => { setError(""); loadList(); setAttempt((n) => n + 1); };

  const startOwn = () => {
    try { localStorage.setItem(ownKey(account), "1"); } catch (e) {}
    window.location.href = "/hub/index.html";
  };
  const signOut = async () => {
    try { await window.cfApi.signOut(); window.location.href = "/"; } catch (e) { window.alert(e.message); }
  };
  const email = account && account.user ? account.user.email : "";

  return (
    <div className="cf-parent family">
      <header className="family-top">
        <div className="family-width">
          <div className="family-brand">{brand}<span>{board} dashboard</span></div>
          <div className="family-tools">
            {students?.length > 1 && selected && (
              <button type="button" className="cf-link-btn" onClick={() => { setSelected(""); setView(null); loadList(); }}>← All students</button>
            )}
            <FamilyAccent />
            <button type="button" className="family-theme" onClick={onToggleTheme} aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
                {theme === "dark" ? <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></> : <path d="M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z"/>}
              </svg>
            </button>
            <button type="button" className="cf-link-btn" onClick={signOut}>Sign out</button>
          </div>
        </div>
      </header>

      <main className={view && view.id === selected && view.role !== "coach" ? "" : "family-width family-standalone"}>
        {error ? <div role="alert" className="cf-parent-error">{error} <Button size="sm" variant="secondary" onClick={retry}>Try again</Button></div> : null}
        {students && !students.length && !error ? (
          <header className="cf-share-head"><h1>No students yet</h1><p>When a student invites you from Forge, open the link in the email to start following their applications.</p></header>
        ) : null}
        {students && students.length > 1 && !selected ? <Roster students={students} onOpen={(id) => { setSelected(id); window.scrollTo(0, 0); }} />
          // A save that finishes after the counselor opened another student must not replace that student's view.
          : view && view.id === selected ? (view.role === "coach" && window.CoachEssays
            ? <window.CoachEssays key={view.id} d={view} onChange={(d) => setView((cur) => (cur && d && cur.id === d.id ? d : cur))} />
            : <StudentView key={view.id} d={view} onChange={(d) => setView((cur) => (cur && cur.id === d.id ? d : cur))} />)
          : !error && (students === null || students.length) ? <div className="cf-parent-empty" role="status">Loading…</div> : null}
      </main>
      <footer className="cf-parent-foot family-width">
        <span>{email}</span>
        <button type="button" className="cf-link-btn" onClick={startOwn}>Go to my own applications →</button>
      </footer>
    </div>
  );
}
window.ParentDashboard = ParentDashboard;
