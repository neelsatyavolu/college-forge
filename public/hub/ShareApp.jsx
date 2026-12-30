const { Button } = window.CollegeForgeDesignSystem_e95e63;

function tokenFromUrl() {
  const q = new URLSearchParams(window.location.search);
  return q.get("t") || q.get("token") || "";
}

const SHARE_WORDS = { not_started: "Not started", in_progress: "In progress", submitted: "Submitted", processed: "Processed", n_a: "Not needed", not_asked: "Not asked", asked: "Asked", waived: "Waived" };
const shareWord = (s) => SHARE_WORDS[s] || s || "—";
const shareDate = (iso) => /^\d{4}-\d\d-\d\d$/.test(iso) ? new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : iso;

function ShareApp() {
  const token = tokenFromUrl();
  const [state, setState] = React.useState({ loading: true, error: "", data: null, label: "" });
  const [note, setNote] = React.useState("");
  const [author, setAuthor] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [noteError, setNoteError] = React.useState("");
  const [essayId, setEssayId] = React.useState("");
  const [msg, setMsg] = React.useState("");

  const load = React.useCallback(async () => {
    if (!token) {
      setState({ loading: false, error: "Missing share token in the URL.", data: null, label: "" });
      return;
    }
    setState((previous) => ({ ...previous, loading: true, error: "" }));
    try {
      const res = await fetch("/api/share/" + encodeURIComponent(token));
      const j = await res.json();
      if (!res.ok || !j.success) {
        setState({ loading: false, error: j.error || "Link invalid", data: null, label: "" });
        return;
      }
      if (j.data.scope === "list") return window.location.replace("/rankings/shared/" + encodeURIComponent(token));
      setState({ loading: false, error: "", data: j.data, label: j.label || "Shared hub" });
    } catch (e) {
      setState({ loading: false, error: "Could not load this share link.", data: null, label: "" });
    }
  }, [token]);

  React.useEffect(() => { load(); }, [load]);

  const submitNote = async () => {
    if (!note.trim()) return;
    setBusy(true);
    setMsg("");
    setNoteError("");
    try {
      const res = await fetch("/api/share/" + encodeURIComponent(token), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: note.trim(), author: author.trim() || "Advisor", ...(essayId ? { essayId } : {}) }),
      });
      const j = await res.json();
      if (!res.ok || !j.success) throw new Error(j.error || "Failed");
      setState((s) => ({ ...s, data: j.data }));
      setNote("");
      setMsg("Note sent to the student.");
    } catch (e) {
      setNoteError(e.message || "Could not post note");
    }
    setBusy(false);
  };

  if (state.loading) {
    return (
      <div className="cf-loading-screen" role="status"><span className="fg-sweep" aria-hidden="true" />Loading the shared page…</div>
    );
  }

  if (state.error || !state.data) {
    return (
      <div className="cf-loading-screen">
        <window.ForgeBrand />
        <h1 className="cf-page-title">This link isn’t available</h1>
        <p role="alert" style={{ maxWidth: 420, margin: 0, color: "var(--mute)" }}>{state.error}</p>
        {token ? <Button onClick={load}>Try again</Button> : null}
      </div>
    );
  }

  const d = state.data;
  const a = d.applicant || {};
  const progress = d.progress || { apps: [], flags: [] };
  const p = d.profile || {};
  const essays = [...(d.essays?.commonApp || []), ...Object.entries(d.essays?.supplements || {}).flatMap(([school, items]) => items.map((essay) => ({ ...essay, group: essay.group || school })))];
  const timeline = [...(d.criticalDates || []).map((date) => ({ date: date.date, title: date.label, detail: date.detail })),
    ...(d.colleges || []).flatMap((college) => (college.deadlines?.length ? window.cfDeadlinePlan.visibleDeadlines(window.cfDeadlinePlan.planDeadlines(college), d) : college.deadline ? [{ date: college.deadline, plan: "Application" }] : []).map((date) => ({ date: date.date, title: `${college.name} — ${date.plan}` }))),
    ...(d.scholarships || []).filter((scholarship) => scholarship.deadline).map((scholarship) => ({ date: scholarship.deadline, title: `Scholarship: ${scholarship.name}` })),
    ...(d.recommendations || []).filter((letter) => letter.deadline).map((letter) => ({ date: letter.deadline, title: `Letter: ${letter.name}` }))];

  const notesSection = (
    <React.Fragment>
      <section>
        <h2>Leave {a.name ? a.name.split(/\s+/)[0] : "the student"} a note</h2>
        <div className="cf-share-note">
          <label htmlFor="advisor-name">Your name<input id="advisor-name" maxLength={80} value={author} onChange={(e) => setAuthor(e.target.value)} /></label>
          {essays.length ? <label>About
            <select value={essayId} onChange={(event) => setEssayId(event.target.value)}>
              <option value="">Anything</option>
              {essays.map((essay) => <option key={essay.id} value={essay.id}>{essay.group ? `${essay.group} · ` : ""}{essay.label}</option>)}
            </select>
          </label> : null}
          <label htmlFor="advisor-note">Your note<textarea id="advisor-note" maxLength={4000} placeholder={essays.length ? "Feedback on essays, list balance, deadlines…" : "A question, a reminder, some encouragement…"} value={note} onChange={(e) => setNote(e.target.value)} rows={4} /></label>
          {noteError ? <p role="alert">{noteError}</p> : null}
          <div>
            <Button onClick={submitNote} disabled={busy || !note.trim()}>{busy ? "Sending…" : "Send note"}</Button>
            {msg ? <span role="status">{msg}</span> : null}
            {note.length > 3500 ? <small>{note.length} of 4000 characters</small> : null}
          </div>
        </div>
      </section>

      {(d.advisorNotes || []).length > 0 ? (
        <section>
          <h2>Notes so far</h2>
          <ul className="cf-share-rows">
            {(d.advisorNotes || []).map((n) => <li key={n.id}><div className="cf-share-body">{n.body}<small>{n.author} · {new Date(n.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}</small></div></li>)}
          </ul>
        </section>
      ) : null}
    </React.Fragment>
  );

  if (d.scope === "progress") {
    return (
      <div className="cf-share-page">
        <header className="cf-share-head">
          <div className="cf-share-brand"><window.ForgeBrand /><span className="fg-chip">Shared progress</span></div>
          <h1>{a.name ? `${a.name}’s applications` : "College applications"}</h1>
          <p>{a.cycle ? `${a.cycle} · ` : ""}Shared with {state.label}. This page stays current as applications move along. A decision shows here once {a.name || "the student"} has opened it.</p>
        </header>
        {progress.apps.length ? <ProgressView tracker={progress} editable={false} /> : <div className="cf-empty">No applications to show yet.</div>}
        {notesSection}
      </div>
    );
  }

  return (
    <div className="cf-share-page">
      <header className="cf-share-head">
        <div className="cf-share-brand"><window.ForgeBrand /><span className="fg-chip">Read-only share</span></div>
        <h1>{a.name || "Student"}</h1>
        <p>{["Shared with " + state.label, a.cycle, a.year].filter(Boolean).join(" · ")}. You can leave notes; you can’t change anything.</p>
      </header>

      <dl className="cf-share-facts">
        {[["GPA, weighted", a.gpaWeighted], ["GPA, unweighted", a.gpaUnweighted], ["SAT", a.sat], ["Awards", a.awards]].map(([l, v]) => <div key={l}><dt>{l}</dt><dd>{v ?? "—"}</dd></div>)}
      </dl>
      <dl className="cf-share-facts cf-share-facts--text">
        {[["Major", p.intended], ["High school", [p.hs, p.gradYear ? `Class of ${p.gradYear}` : ""].filter(Boolean).join(", ")], ["Location", p.location], ["Counselor", p.counselor], ...(d.ed ? [["Early Decision", [d.ed.school, d.ed.deadline ? shareDate(d.ed.deadline) : ""].filter(Boolean).join(", ")]] : [])].map(([l, v]) => <div key={l}><dt>{l}</dt><dd>{v || "—"}</dd></div>)}
      </dl>

      {progress.apps.length ? <section><h2>Applications <span>{progress.apps.length}</span></h2><ProgressView tracker={progress} editable={false} /></section> : null}

      <section>
        <h2>College list <span>{(d.colleges || []).length}</span></h2>
        {(d.colleges || []).length ? <ul className="cf-share-rows">
          {d.colleges.map((c) => {
            const app = ((d.tracker && d.tracker.apps) || []).find((x) => x.slug === c.slug);
            const st = app ? ({ planning: "Not started", in_progress: "Writing", final_checks: "Final checks", submitted: "Submitted", submitted_npy: "Submitted (no portal yet)", complete: "Under review", deferred: "Deferred", waitlisted: "Waitlisted", admitted: "Admitted", committed: "Committed", denied: "Denied", withdrawn: "Withdrawn" })[app.status] || app.status : "Considering";
            const tier = c.tier === "safety" ? "Likely" : c.tier ? c.tier[0].toUpperCase() + c.tier.slice(1) : "";
            return <li key={c.slug}><span><strong>{c.name || c.short}</strong><small>{[tier, c.deadline].filter(Boolean).join(" · ") || "No date yet"}</small></span><span>{st}</span></li>;
          })}
        </ul> : <p className="cf-help">No colleges on the list yet.</p>}
      </section>

      {(p.activities || []).length ? <section>
        <h2>Activities</h2>
        <ol className="cf-share-rows">
          {[...p.activities].sort((x, y) => x.rank - y.rank).slice(0, 8).map((act) => <li key={act.rank + act.name}><span><strong>{act.name}</strong>{act.desc ? <small>{act.desc}</small> : null}</span><span>{[act.role, act.hpw ? `${act.hpw} hr/wk` : ""].filter(Boolean).join(", ")}</span></li>)}
        </ol>
      </section> : null}

      <section>
        <h2>Letters and aid</h2>
        <ul className="cf-share-rows">
          {(d.recommendations || []).map((r) => <li key={r.id}><span><strong>{r.name}</strong><small>Letter{r.type ? `, ${r.type}` : ""}</small></span><span>{shareWord(r.status)}</span></li>)}
          <li><strong>FAFSA</strong><span>{shareWord(d.financialAid?.fafsaStatus)}</span></li>
          <li><strong>CSS Profile</strong><span>{shareWord(d.financialAid?.cssStatus)}</span></li>
        </ul>
      </section>

      <section>
        <h2>Dates</h2>
        {timeline.length ? <ul className="cf-share-rows">
          {timeline.map((event, index) => <li key={index}><span><strong>{event.title}</strong>{event.detail ? <small>{event.detail}</small> : null}</span><time dateTime={event.date}>{shareDate(event.date)}</time></li>)}
        </ul> : <p className="cf-help">No dates tracked yet.</p>}
      </section>

      <section>
        <h2>Essay drafts</h2>
        {essays.length ? essays.map((essay) => {
          const draft = d.essayDrafts?.[essay.id] ?? essay.starter ?? "";
          const count = /character/i.test(essay.unit) ? Array.from(draft).length : draft.trim() ? draft.trim().split(/\s+/).length : 0;
          return <details key={essay.id} className="cf-share-essay">
            <summary>{essay.group ? `${essay.group} · ` : ""}{essay.label}<span>{count}/{essay.limit} {essay.unit}</span></summary>
            <p>{essay.prompt}</p>
            <div>{draft.trim() ? draft : "No draft yet."}</div>
          </details>;
        }) : <p className="cf-help">No essay prompts tracked yet.</p>}
      </section>

      {notesSection}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<ShareApp />);
