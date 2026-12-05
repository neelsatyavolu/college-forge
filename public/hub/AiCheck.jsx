/**
 * AI-writing detectors in the hub, each used with the student's own account: GPTZero (app/api/gptzero) and Pangram
 * (app/api/pangram, its dashboard credits). Settings has one card per detector to connect it; the essay editor's
 * strip checks the draft with whichever ones are connected (app/api/<detector>/scan). The server reads the saved
 * draft, so the strip waits until the draft has saved.
 */

const DETECTORS = {
  gptzero: {
    name: "GPTZero",
    api: "/api/gptzero",
    help: "Check essay drafts for AI writing with your own GPTZero account. Each check sends that essay’s text to GPTZero and uses words from your GPTZero plan. Forge keeps your GPTZero password encrypted and never shows it again. Accounts that sign in to GPTZero with Google need a GPTZero password first.",
  },
  pangram: {
    name: "Pangram",
    api: "/api/pangram",
    help: "Check essay drafts for AI writing with your own Pangram account. Each check sends that essay’s text to Pangram and uses credits from your Pangram plan (1 credit per 100 words). Forge keeps your Pangram password encrypted and never shows it again. Accounts that sign in to Pangram with Google or Apple need a Pangram password first.",
  },
};
const DETECTOR_IDS = Object.keys(DETECTORS);

async function detectorApi(url, body) {
  const res = await fetch(url, body ? {
    method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  } : { credentials: "same-origin", cache: "no-store" });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.success === false) throw new Error((j && j.error) || "That didn’t work. Try again.");
  return j;
}

/** One status request per detector per page load, shared by the Settings cards and every essay. */
const detectorStatus = {};
const loadDetectorStatus = (id, force) => {
  if (force || !detectorStatus[id]) {
    detectorStatus[id] = detectorApi(DETECTORS[id].api).then((j) => j.data).catch((e) => { delete detectorStatus[id]; throw e; });
  }
  return detectorStatus[id];
};

function DetectorPanel({ Panel, detector }) {
  const { Button } = window.CollegeForgeDesignSystem_e95e63;
  const d = DETECTORS[detector];
  const [status, setStatus] = React.useState(null);
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  React.useEffect(() => { loadDetectorStatus(detector).then(setStatus, (e) => setErr(e.message)); }, [detector]);

  const send = async (body) => {
    setBusy(true);
    setErr("");
    try {
      const j = await detectorApi(d.api, body);
      detectorStatus[detector] = Promise.resolve(j.data);
      setStatus(j.data);
      setPassword("");
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const field = { padding: "9px 10px", borderRadius: "var(--radius-sm)", border: "1px solid var(--hairline)", background: "var(--canvas)", color: "var(--ink)", fontSize: 14 };

  return (
    <Panel title={d.name}>
      <div style={{ display: "grid", gap: 12 }}>
        <p className="cf-help" style={{ color: "var(--body)" }}>{d.help}</p>
        {status === null && !err ? <p className="cf-help">Loading…</p> : null}
        {status && status.connected ? (
          <div className="cf-row-actions">
            <span className="cf-help" style={{ color: "var(--body)" }}>Connected as <strong style={{ color: "var(--ink)" }}>{status.email}</strong></span>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => send({ action: "disconnect" })}>{busy ? "Disconnecting…" : "Disconnect"}</Button>
          </div>
        ) : null}
        {status && !status.connected && status.failed ? <p role="alert" className="cf-help" style={{ color: "var(--error)" }}>{status.error}</p> : null}
        {status && !status.connected ? (
          <form onSubmit={(e) => { e.preventDefault(); if (email.trim() && password) send({ action: "connect", email: email.trim(), password }); }} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
            <label style={{ display: "grid", gap: 6, fontSize: 13, color: "var(--ink)", flex: "1 1 220px" }}>{d.name} email
              <input type="email" required maxLength={254} autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} style={field} />
            </label>
            <label style={{ display: "grid", gap: 6, fontSize: 13, color: "var(--ink)", flex: "1 1 180px" }}>Password
              <input type="password" required maxLength={256} autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} style={field} />
            </label>
            <Button size="sm" type="submit" disabled={busy || !email.trim() || !password} style={{ height: 40 }}>{busy ? "Connecting…" : "Connect"}</Button>
          </form>
        ) : null}
        {err ? <p role="alert" className="cf-help" style={{ color: "var(--error)" }}>{err}</p> : null}
      </div>
    </Panel>
  );
}

const GptzeroPanel = ({ Panel }) => <DetectorPanel Panel={Panel} detector="gptzero" />;
const PangramPanel = ({ Panel }) => <DetectorPanel Panel={Panel} detector="pangram" />;

const VERDICT_WORDS = { ai: "Likely AI-written", mixed: "Mixed human and AI", human: "Likely human-written" };
const pct = (x) => `${Math.round((x || 0) * 100)}%`;

/** Pangram's middle share is AI-assisted text; GPTZero's is mixed. Checks saved before Pangram support are GPTZero's. */
function AiBars({ r, source }) {
  return (
    <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 12.5, color: "var(--muted)" }}>
      {[["AI", r.ai, "var(--error)"], [source === "pangram" ? "AI-assisted" : "Mixed", r.mixed, "var(--accent-amber)"], ["Human", r.human, "var(--accent-teal)"]].map(([label, v, color]) => (
        <span key={label} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          {label}
          <span aria-hidden style={{ width: 44, height: 5, borderRadius: "var(--radius-pill)", background: "var(--surface-cream-strong)", overflow: "hidden" }}>
            <span style={{ display: "block", height: "100%", width: pct(v), background: color }} />
          </span>
          <span className="cf-nums" style={{ fontFamily: "var(--font-mono)", color: "var(--ink)" }}>{pct(v)}</span>
        </span>
      ))}
    </div>
  );
}

/**
 * The editor's AI check, one strip under the prompt: verdict, bars, a toggle for highlighting the passages the
 * detector flagged (onFlagged hands them to the editor; they're shown, not stored), and a check button for each
 * connected detector.
 */
function AiCheckPanel({ essayId, words, check, pending, onFlush, onWorkspaceChange, onFlagged, highlighting, onToggleHighlight }) {
  const { Button } = window.CollegeForgeDesignSystem_e95e63;
  const [statuses, setStatuses] = React.useState(null);
  const [busy, setBusy] = React.useState("");
  const [err, setErr] = React.useState("");
  const [result, setResult] = React.useState(null);
  React.useEffect(() => {
    let live = true;
    Promise.all(DETECTOR_IDS.map((id) => loadDetectorStatus(id).catch(() => ({ connected: false }))))
      .then((list) => { if (live) setStatuses(Object.fromEntries(DETECTOR_IDS.map((id, i) => [id, list[i]]))); });
    return () => { live = false; };
  }, []);
  React.useEffect(() => { setResult(null); setErr(""); }, [essayId]);

  const run = async (detector) => {
    setBusy(detector);
    setErr("");
    try {
      if (onFlush) await onFlush();
      const j = await detectorApi(`${DETECTORS[detector].api}/scan`, { essayId });
      setResult(j.result ? { ...j.result, source: detector } : null);
      if (onFlagged) onFlagged((j.result && j.result.flagged || []).map((f) => f.sentence));
      if (onWorkspaceChange && j.data) onWorkspaceChange(j.data);
    } catch (e) { setErr(e.message); }
    setBusy("");
  };

  const shown = result || check;
  const source = shown ? (shown.source || "gptzero") : "";
  const sourceName = source ? DETECTORS[source].name : "";
  const connected = statuses ? DETECTOR_IDS.filter((id) => statuses[id] && statuses[id].connected) : [];
  const failed = statuses ? DETECTOR_IDS.filter((id) => statuses[id] && statuses[id].failed) : [];
  const flaggedCount = result ? (result.flaggedCount || result.flagged.length) : 0;
  const unit = result && result.source === "pangram" ? "passage" : "sentence";
  const names = connected.map((id) => DETECTORS[id].name).join(" or ") || "the detector";
  const privacy = `Your essay text is sent to ${shown ? sourceName : names} with your own account. Detectors make mistakes, more so on short or heavily edited text.${result && result.message ? ` ${sourceName}: ${result.message}` : ""}`;
  // With two detectors the buttons read "Check with [GPTZero] [Pangram]" so the strip stays on one line.
  const label = (id) => (busy === id ? "Checking…" : connected.length > 1 ? DETECTORS[id].name : shown ? "Check again" : "Check for AI writing");
  return (
    <div className="cf-ai-strip">
      <span className="cf-ai-strip__verdict" title={privacy}>
        {shown && shown.verdict && VERDICT_WORDS[shown.verdict] ? VERDICT_WORDS[shown.verdict] : "AI writing check"}
        {shown && shown.verdict ? <span className="cf-ai-strip__meta"> · {sourceName}</span> : null}
        {!result && check ? <span className="cf-nums cf-ai-strip__meta">, {new Date(check.checkedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}, {check.words} words</span> : null}
      </span>
      {shown && shown.verdict ? <AiBars r={shown} source={source} /> : null}
      {flaggedCount ? (
        <button type="button" className="cf-link-btn" aria-pressed={!!highlighting} onClick={onToggleHighlight}>
          {highlighting ? "Hide" : "Highlight"} {flaggedCount} flagged {unit}{flaggedCount === 1 ? "" : "s"}
        </button>
      ) : result ? <span className="cf-ai-strip__meta">No {unit}s flagged</span> : null}
      <span className="cf-ai-strip__action" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
        {connected.length > 1 ? <span className="cf-ai-strip__meta">Check with</span> : null}
        {statuses === null ? null : connected.length ? connected.map((id) => (
          <Button key={id} size="sm" variant="secondary" disabled={!!busy || pending || words < 50} title={words < 50 ? "Write at least 50 words to check." : privacy} aria-label={connected.length > 1 && busy !== id ? `Check with ${DETECTORS[id].name}` : undefined} onClick={() => run(id)}>
            {label(id)}
          </Button>
        )) : (
          <a className="cf-link-btn" href={`#settings/${failed[0] || "gptzero"}`}>
            {failed.length ? `${DETECTORS[failed[0]].name} sign-in failed. Fix it in Settings` : "Connect GPTZero or Pangram to check for AI writing"}
          </a>
        )}
      </span>
      {err ? <p role="alert" className="cf-ai-strip__error">{err}</p> : null}
    </div>
  );
}

window.GptzeroPanel = GptzeroPanel;
window.PangramPanel = PangramPanel;
window.AiCheckPanel = AiCheckPanel;
