const { Button } = window.CollegeForgeDesignSystem_e95e63;

function SharePanel({ data, onWorkspaceChange, onClose }) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [label, setLabel] = React.useState("");
  const [copied, setCopied] = React.useState("");
  // Only progress links here: this panel promises essays stay private. Full advisor links live in Share & export.
  const links = (data.shares || []).filter((s) => !s.revokedAt && s.scope === "progress");
  const url = (t) => `${window.location.origin}/hub/share.html?t=${encodeURIComponent(t)}`;
  const run = async (fn) => {
    setBusy(true); setError("");
    try { const j = await fn(); if (j && j.data && onWorkspaceChange) onWorkspaceChange(j.data); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const copy = async (t) => { try { await navigator.clipboard.writeText(url(t)); setCopied(t); setTimeout(() => setCopied(""), 1800); } catch (e) { setCopied(""); } };
  return (
    <section className="cf-panel" aria-labelledby="share-title">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "baseline", flexWrap: "wrap" }}>
        <h2 id="share-title">Share your progress</h2>
        <button type="button" className="cf-link-btn" onClick={onClose}>Done</button>
      </div>
      <p className="cf-help">A progress link shows parents or a counselor this page: every school, its status, dates, follow-ups, flags and decisions. They can leave you notes. It never shows your essays, portal logins, or a decision you haven’t opened yet. Make one link per person so you can turn each off on its own.</p>
      <form className="cf-fields" style={{ alignItems: "end" }} onSubmit={(e) => { e.preventDefault(); run(() => window.cfApi.postAction("create-share", { scope: "progress", label: label.trim() || "Progress link" })).then(() => setLabel("")); }}>
        <label className="cf-field" style={{ gridColumn: "span 2" }}>Who it’s for
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Mom and Dad, or Ms. Lee (counselor)" maxLength={60} />
        </label>
        <div><Button type="submit" size="sm" disabled={busy}>Create link</Button></div>
      </form>
      {error ? <p role="alert" className="cf-help" style={{ color: "var(--bad)" }}>{error}</p> : null}
      {(data.shares || []).some((s) => !s.revokedAt && s.scope !== "progress" && s.scope !== "list") ? (
        <p className="cf-help">You also have full advisor links, which include essays. Manage them in <a href="#share">Share &amp; export</a>.</p>
      ) : null}
      {links.length ? (
        <ul className="cf-apps-list">
          {links.map((l) => (
            <li key={l.token} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "12px 16px", flexWrap: "wrap" }}>
              <span><strong style={{ fontWeight: 500, color: "var(--ink)" }}>{l.label}</strong><span className="cf-help" style={{ display: "block" }}>Progress only · made {new Date(l.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span></span>
              <span className="cf-row-actions">
                <Button size="sm" variant="secondary" onClick={() => copy(l.token)}>{copied === l.token ? "Copied" : "Copy link"}</Button>
                <button type="button" className="cf-link-btn cf-link-btn--danger" disabled={busy} onClick={() => run(() => window.cfApi.postAction("revoke-share", { token: l.token }))}>Turn off</button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** The progress page: the same view parents and counselors get through a progress link, editable here. */
function Progress({ data, tracker, onTrackerChange, onWorkspaceChange }) {
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState("");
  const [error, setError] = React.useState("");
  const [sharing, setSharing] = React.useState(false);
  const [flagText, setFlagText] = React.useState("");
  // "#progress/app-<id>" (from a school page) opens that school's row.
  const [open, setOpen] = React.useState(() => { const m = /^#progress\/app-(.+)$/.exec(window.location.hash); return m ? decodeURIComponent(m[1]) : null; });
  const [addOpen, setAddOpen] = React.useState(false);
  const onAdd = async (input) => {
    const j = await window.cfApi.applications({ action: "add", ...input });
    onTrackerChange(j.data);
    setNotice(j.app.portalFromEmail
      ? `${j.app.name} was already added from a forwarded email. Its portal link came from that email: check it and save it yourself.`
      : `${j.app.name} added. Open it to set the round, deadline and follow-ups.`);
    setOpen(j.app.id);
  };
  const act = async (body, message) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const j = await window.cfApi.applications(body);
      if (j.data) onTrackerChange(j.data);
      if (message) setNotice(message);
      return j;
    } catch (e) { setError(e.message); return null; } finally { setBusy(false); }
  };
  const links = (data.shares || []).filter((s) => !s.revokedAt && s.scope === "progress").length;
  // Estimates are keyed by shortlist slug, or "app:<id>" for schools only on Progress (lib/admission-odds.ts).
  const oddsFor = (app) => (window.cfOdds ? window.cfOdds.oddsForApp(data, app) : null);
  const Chances = window.cfOdds && window.cfOdds.ChancesPanel;
  return (
    <div className="cf-page">
      <header className="cf-page-header">
        <div>
          <h1 className="cf-page-title">Progress</h1>
          <p className="cf-page-lede">Where every application stands, by round, with follow-ups and anything flagged. This is the page parents and counselors see when you share it{links ? ` (shared with ${links} ${links === 1 ? "person" : "people"})` : ""}.</p>
        </div>
        <div className="cf-row-actions">
          {tracker.apps.length && Chances ? <Chances compact data={data} onWorkspaceChange={onWorkspaceChange} /> : null}
          <Button size="sm" variant="secondary" onClick={() => setSharing(!sharing)}>Share progress</Button>
          <Button size="sm" onClick={() => setAddOpen(!addOpen)}>Add a school</Button>
        </div>
      </header>
      {busy || notice ? <div role="status" aria-live="polite" className="cf-apps-progress">{busy ? "Saving…" : notice}</div> : <div role="status" aria-live="polite" className="cf-sr-only" />}
      {error ? <div role="alert" className="cf-notice">{error}</div> : null}
      {addOpen ? <AddSchool tracked={tracker.apps} shortlist={data.colleges} onAdd={onAdd} onClose={() => setAddOpen(false)} /> : null}
      {sharing ? <SharePanel data={data} onWorkspaceChange={onWorkspaceChange} onClose={() => setSharing(false)} /> : null}
      {window.LetterTasks ? <window.LetterTasks data={data} tracker={tracker} onWorkspaceChange={onWorkspaceChange} /> : null}
      {tracker.apps.length ? (
        <React.Fragment>
          {window.InterviewsAhead ? <window.InterviewsAhead apps={tracker.apps} /> : null}
          <ProgressView tracker={tracker} editable act={act} busy={busy} openId={open} oddsFor={oddsFor} onOddsChange={onWorkspaceChange} onToggle={(id) => setOpen(open === id ? null : id)}
            renderDetails={(app) => <AppDetails key={app.id} app={app} act={act} busy={busy} checking={false} onCheck={() => act({ action: "check", ids: [app.id] }, "Checked.")} data={data} onWorkspaceChange={onWorkspaceChange} />} />
          <div className="cf-apps-footer">
            <form className="cf-flag-form" onSubmit={(e) => { e.preventDefault(); act({ action: "flag-add", text: flagText }, "Flag added.").then((ok) => ok && setFlagText("")); }}>
              <label className="cf-sr-only" htmlFor="new-flag">Flag something that needs attention</label>
              <input id="new-flag" value={flagText} onChange={(e) => setFlagText(e.target.value)} placeholder="Flag something that needs attention" maxLength={500} />
              <Button type="submit" size="sm" variant="secondary" disabled={busy || !flagText.trim()}>Flag it</Button>
            </form>
            <a className="cf-link-btn" href="#applications" style={{ display: "inline-flex", alignItems: "center" }}>Saved logins and what each portal says are on Portals</a>
          </div>
        </React.Fragment>
      ) : <div className="cf-empty cf-empty--page"><h2>No applications yet</h2><p>Add the schools you’re applying to with “Add a school” and they’ll show up here by round.</p><div><a className="cf-link-btn" href="#shortlist">Build your college list first</a></div></div>}
    </div>
  );
}

window.Progress = Progress;
