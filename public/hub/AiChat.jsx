const { Button } = window.CollegeForgeDesignSystem_e95e63;

const AI_PREFS_KEY = "cf.ai";

/** True when a workspace field has real content (not blank / em dash). */
function cfChatHasValue(v) {
  if (v == null) return false;
  const s = String(v).trim();
  return s !== "" && s !== "—";
}

/**
 * Adaptive empty-state prompts from workspace gaps (+ optional current hub view).
 * Returns up to 3 concrete, actionable suggestions ordered by priority.
 */
function cfChatAdaptiveSuggestions(ws, view) {
  const a = (ws && ws.applicant) || {};
  const p = (ws && ws.profile) || {};
  const colleges = (ws && ws.colleges) || [];
  const activities = (p.activities || []).length;
  const honors = (p.honors || []).length;
  const aps = ((p.testing && p.testing.aps) || []).length;
  const uploads = (ws && ws.uploads) || [];
  const drafts = Object.keys((ws && ws.essayDrafts) || {}).filter(
    (k) => String((ws.essayDrafts[k] || "")).trim().length > 0
  ).length;
  const recs = ((ws && ws.recommendations) || []).length;
  const scholarships = ((ws && ws.scholarships) || []).length;
  const dates = ((ws && ws.criticalDates) || []).length;
  const fa = (ws && ws.financialAid) || {};
  // No FAFSA/CSS nudges for a student who said they aren't applying for need-based aid.
  const noAid = Boolean(ws && ws.onboarding && ws.onboarding.listPrefs && ws.onboarding.listPrefs.needAid === false);
  const faIdle = !noAid &&
    (!fa.fafsaStatus || fa.fafsaStatus === "not_started") &&
    (!fa.cssStatus || fa.cssStatus === "not_started" || fa.cssStatus === "n_a");
  const hasEd = Boolean(ws && ws.ed && cfChatHasValue(ws.ed.school));
  const hasGpa = cfChatHasValue(a.gpaUnweighted) || cfChatHasValue(a.gpaWeighted);
  const hasSat = cfChatHasValue(a.sat) || cfChatHasValue(p.testing && p.testing.sat);
  const hasIdentity =
    cfChatHasValue(a.name) || cfChatHasValue(p.hs) || cfChatHasValue(p.intended) || cfChatHasValue(p.location);
  const profileThin = !hasGpa && activities === 0 && honors === 0;
  const reaches = colleges.filter((c) => c.tier === "reach").length;
  const targets = colleges.filter((c) => c.tier === "target").length;
  const safeties = colleges.filter((c) => c.tier === "safety").length;
  const suppCount = Object.values((ws && ws.essays && ws.essays.supplements) || {}).reduce(
    (n, arr) => n + (arr ? arr.length : 0),
    0
  );
  const schoolNames = colleges
    .slice(0, 3)
    .map((c) => c.short || c.name)
    .filter(Boolean);
  const topSchool = schoolNames[0] || null;

  // Priority-ordered gap prompts (push order = priority; de-duped).
  const ranked = [];
  const push = (s) => {
    if (s && ranked.indexOf(s) === -1) ranked.push(s);
  };

  // 0. View-aware boosts first (student is already on that page)
  if (view === "essays") {
    if (drafts === 0) push("Help me pick a Common App prompt and draft a strong opening.");
    else if (topSchool) push(`Critique my draft for ${topSchool} and suggest stronger specifics.`);
    else push("Outline my Common App personal statement from my activities and story.");
  }
  if (view === "shortlist" && colleges.length > 0) {
    push("Review my shortlist for major fit and honest tiers.");
  }
  if (view === "explore") {
    push(
      colleges.length < 8
        ? "Suggest schools like the ones I favor that I haven't added yet."
        : "Find a few more safeties that still fit my major and location prefs."
    );
  }
  if (view === "profile") {
    if (activities === 0) push("Help me structure my activities list for Common App (10 max).");
    else if (activities < 5) push("Interview me to expand my activities with stronger impact bullets.");
    else if (honors === 0) push("Add my awards and honors — I'll list them next.");
  }
  if (view === "planner" || view === "timeline") {
    push("Build a week-by-week application plan until my first deadline.");
  }
  if (view === "track") {
    if (faIdle) push("What should I know about FAFSA and CSS Profile for my schools?");
    else if (scholarships === 0) push("Suggest scholarships that fit my profile and list.");
    else if (recs === 0) push("Who should I ask for recommendations, and when should I ask?");
  }

  // 1. Profile / uploads
  if (profileThin && uploads.length === 0) {
    push("Here's my transcript and resume — build my profile.");
  } else if (profileThin && uploads.length > 0) {
    push("Read my uploads and fill GPA, coursework (including any college classes from dual enrollment), testing, and activities.");
  } else if (!hasGpa) {
    push("Set my GPA and high school from what I tell you.");
  } else if (activities === 0) {
    push("Help me structure my activities list for Common App (10 max).");
  } else if (honors === 0) {
    push("Add my awards and honors — I'll list them next.");
  } else if (!hasSat && aps === 0) {
    push("Add my SAT/ACT and AP scores to the Testing section.");
  } else if (!hasIdentity) {
    push("Fill my profile basics: name, high school, intended major, location.");
  }

  // 2. College list
  if (colleges.length === 0) {
    push("Build me a balanced college list from my profile and preferences.");
    push("Add schools I'm interested in and tier them as reach / target / safety.");
  } else {
    if (!hasEd) {
      push(
        topSchool
          ? `What's my strongest Early Decision option — is ${topSchool} realistic?`
          : "What's my strongest Early Decision option on this list?"
      );
    }
    if (reaches >= 5 && reaches > targets + safeties) {
      push("My list is too reach-heavy — rebalance with real targets and safeties.");
    } else if (targets === 0 || safeties === 0) {
      push("Find target and safety schools that fit my major and stats.");
    }
    if (colleges.some((c) => !c.tier)) {
      push("Tier every school on my list as reach, target, or safety.");
    }
  }

  // 3. Essays
  if (colleges.length > 0 && drafts === 0) {
    push("Outline my Common App personal statement from my activities and story.");
  } else if (colleges.length > 0 && suppCount === 0) {
    push(
      topSchool
        ? `Pull supplement essay prompts for ${schoolNames.slice(0, 2).join(" and ")}.`
        : "Pull supplement essay prompts for schools on my list."
    );
  } else if (drafts > 0 && topSchool) {
    push(`Critique my draft for ${topSchool} and suggest stronger specifics.`);
  }

  // 4. Track / logistics
  if (colleges.length > 0 && recs === 0) {
    push("Who should I ask for recommendations, and when should I ask?");
  }
  if (colleges.length > 0 && faIdle) {
    push("What should I know about FAFSA and CSS Profile for my schools?");
  }
  if (colleges.length > 0 && dates === 0) {
    push("Populate critical dates and deadlines from my shortlist.");
  }

  // Healthy-hub fallbacks
  push("Review my hub and tell me the three highest-leverage things to do next.");
  push("Compare my top two schools for major, fit, and admissions odds.");
  if (hasEd && ws && ws.ed && cfChatHasValue(ws.ed.school)) {
    push(`Help me strengthen my ${ws.ed.school} Early Decision application.`);
  }

  return ranked.slice(0, 3);
}

/** Short intro copy that matches how filled the hub is. */
function cfChatIntroCopy(ws) {
  const a = (ws && ws.applicant) || {};
  const p = (ws && ws.profile) || {};
  const colleges = (ws && ws.colleges) || [];
  const hasGpa = cfChatHasValue(a.gpaUnweighted) || cfChatHasValue(a.gpaWeighted);
  const activities = (p.activities || []).length;
  const drafts = Object.keys((ws && ws.essayDrafts) || {}).filter(
    (k) => String((ws.essayDrafts[k] || "")).trim().length > 0
  ).length;

  if (!hasGpa && activities === 0 && colleges.length === 0) {
    return "I can see and change everything in Forge: your profile, list, essays, deadlines, applications and portals. Ask a question or tell me what to update.";
  }
  if (colleges.length === 0) {
    return "Your profile is started. I can build a balanced college list, re-tier schools, or pull anything still missing into the hub.";
  }
  if (drafts === 0) {
    return `You have ${colleges.length} school${colleges.length === 1 ? "" : "s"} on the list. I can rebalance tiers, pick an ED, draft essays, or fill any empty section.`;
  }
  return "Your hub is taking shape. Ask me to refine the list, strengthen essays, set deadlines, or update anything that looks off.";
}

function loadAiPrefs() {
  try {
    const raw = localStorage.getItem(AI_PREFS_KEY);
    if (!raw) return {};
    const j = JSON.parse(raw);
    return j && typeof j === "object" ? j : {};
  } catch (e) {
    return {};
  }
}

/** Paperclip icon — stroke SVG, not emoji (emoji renders inconsistently across OS fonts). */
function AttachIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
    </svg>
  );
}

// The copilot's Markdown: the same renderer as onboarding (ChatTiles.jsx ocRich): lists, tables, links.
function renderRich(md) {
  return <div className="oc-rich">{window.ocRich(md)}</div>;
}

const CHAT_SIZE_KEY = "cf.chatSize";
const CHAT_MIN = { width: 360, height: 420 };
const clampChatSize = ({ width, height }) => ({
  width: Math.round(Math.min(Math.max(width, CHAT_MIN.width), window.innerWidth - 32)),
  height: Math.round(Math.min(Math.max(height, CHAT_MIN.height), window.innerHeight - 32)),
});

/** The copilot panel's size. It sits at the bottom right, so dragging its top-left corner up and left grows it. Kept in localStorage. */
function useChatPanelSize() {
  const [size, setSize] = React.useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CHAT_SIZE_KEY) || "null");
      return saved && Number.isFinite(saved.width) && Number.isFinite(saved.height) ? clampChatSize(saved) : null;
    } catch (e) { return null; }
  });
  const start = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const panel = e.currentTarget.parentElement.getBoundingClientRect();
    const from = { x: e.clientX, y: e.clientY, width: panel.width, height: panel.height };
    let last = null;
    const move = (ev) => {
      last = clampChatSize({ width: from.width + from.x - ev.clientX, height: from.height + from.y - ev.clientY });
      setSize(last);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      document.body.style.userSelect = "";
      if (last) try { localStorage.setItem(CHAT_SIZE_KEY, JSON.stringify(last)); } catch (err) { /* private mode: size lasts this visit */ }
    };
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };
  return [size, start];
}

function TypingDots() {
  return (
    <span style={{ display: "inline-flex", gap: 4, alignItems: "center", padding: "2px 0" }}>
      {[0, 1, 2].map((i) => (
        <span key={i} style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--muted)", animation: "cfbounce 1s infinite", animationDelay: `${-0.3 + i * 0.15}s` }} />
      ))}
    </span>
  );
}

// ── Provider connect (Grok / ChatGPT-Codex OAuth) ────────────────────────
/** The sign-in steps after the provider's tab opens. ChatGPT lands on a localhost page; Grok shows a code. Shared by Settings, the copilot and onboarding. */
function CfConnectSteps({ provider }) {
  const grok = provider === "grok";
  return (
    <ol className="cf-connect-steps" style={{ margin: "6px 0 0", paddingLeft: 18, display: "flex", flexDirection: "column", gap: 3 }}>
      <li>Approve the request.</li>
      <li>{grok ? "Copy the authorization code it shows, or the full callback URL." : <>You’ll land on a <strong style={{ color: "var(--ink)" }}>page that fails to load</strong> (localhost). That’s expected.</>}</li>
      <li>{grok ? "Paste the code or URL below." : "Copy that page’s full URL from the address bar and paste it below."}</li>
    </ol>
  );
}

function cfConnectPlaceholder(provider) {
  return provider === "grok" ? "Paste the authorization code or callback URL…" : "Paste the localhost URL from the address bar…";
}

function ConnectPanel({ status, onConnected }) {
  const [flow, setFlow] = React.useState(null); // "grok" | "codex"
  const [authUrl, setAuthUrl] = React.useState("");
  const [callback, setCallback] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");

  const start = async (provider) => {
    setErr(""); setBusy(true); setFlow(provider); setCallback("");
    try {
      const res = await fetch(`/api/auth/${provider}/start`, { method: "POST", credentials: "same-origin" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Could not start sign-in.");
      setAuthUrl(j.authorizeUrl);
      window.open(j.authorizeUrl, "_blank", "noopener");
    } catch (e) { setErr(e.message); setFlow(null); }
    setBusy(false);
  };

  const complete = async () => {
    if (!callback.trim() || !flow) return;
    setErr(""); setBusy(true);
    try {
      const res = await fetch(`/api/auth/${flow}/complete`, {
        method: "POST", credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ callback: callback.trim() }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Sign-in failed.");
      setFlow(null); setAuthUrl(""); setCallback("");
      onConnected();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const btn = { width: "100%", justifyContent: "center" };

  return (
    <div style={{ borderRadius: "var(--radius-md)", background: "var(--surface-soft)", border: "1px solid var(--hairline)", padding: 14, fontSize: 13 }}>
      <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "1.2px", color: "var(--ink)", fontWeight: 600, marginBottom: 8 }}>Connect an AI to power the copilot</div>
      <p style={{ margin: "0 0 10px", color: "var(--muted)", lineHeight: 1.5 }}>
        The copilot runs on <strong style={{ color: "var(--ink)" }}>your own</strong> Grok (xAI) or ChatGPT account. Connect to chat; the rest of your hub works without AI.
      </p>
      {!flow ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <Button size="md" onClick={() => start("grok")} disabled={busy} style={btn}>Connect Grok</Button>
          <Button size="md" variant="secondary" onClick={() => start("codex")} disabled={busy} style={btn}>Connect ChatGPT</Button>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.55 }}>
            Authorizing <strong style={{ color: "var(--ink)" }}>{flow === "grok" ? "Grok" : "ChatGPT"}</strong> in a new tab
            {authUrl ? <> (<a href={authUrl} target="_blank" rel="noopener noreferrer">reopen</a>)</> : null}:
            <CfConnectSteps provider={flow} />
          </div>
          <input aria-label="AI sign-in response" autoComplete="off" spellCheck={false} value={callback} onChange={(e) => setCallback(e.target.value)} placeholder={cfConnectPlaceholder(flow)}
            style={{ width: "100%", boxSizing: "border-box", borderRadius: "var(--radius-sm)", border: "1px solid var(--hairline)", background: "var(--canvas)", padding: "8px 10px", fontSize: 12.5, color: "var(--ink)", fontFamily: "var(--font-body)" }} />
          <div style={{ display: "flex", gap: 8 }}>
            <Button size="sm" onClick={complete} disabled={busy || !callback.trim()}>Finish sign-in</Button>
            <Button size="sm" variant="secondary" onClick={() => { setFlow(null); setErr(""); }} disabled={busy}>Cancel</Button>
          </div>
        </div>
      )}
      {err ? <p role="alert" style={{ margin: "10px 0 0", color: "var(--error)", fontSize: 12 }}>{err}</p> : null}
    </div>
  );
}

function AiChat({ open, onClose, onWorkspaceChange, onUserMessage, data, view, initialPrompt, returnFocusRef }) {
  const [messages, setMessages] = React.useState([]);
  const [input, setInput] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState("");
  const [provider, setProvider] = React.useState(null); // status object
  const [attachments, setAttachments] = React.useState([]);
  const [uploading, setUploading] = React.useState(false);
  const [error, setError] = React.useState("");
  const scrollRef = React.useRef(null);
  const fileRef = React.useRef(null);
  const inputRef = React.useRef(null);
  const sendingRef = React.useRef(false);
  // Messages typed while a reply runs wait here and go out one at a time when it ends.
  // "Send now" on one stops the running reply (steering): the server ends the turn after its current tool round.
  const [queue, setQueue] = React.useState([]);
  const queueSeq = React.useRef(0);
  const abortRef = React.useRef(null);
  // False after a failed or stopped reply, so the queue waits for the student instead of sending into the same failure.
  const autoNext = React.useRef(true);
  const [connectionError, setConnectionError] = React.useState("");
  // Saved conversations (app/api/workspace/copilot-chats): this chat's id once it's saved, and the History list.
  const [chatId, setChatId] = React.useState(null);
  const [showHistory, setShowHistory] = React.useState(false);
  const [history, setHistory] = React.useState(null);
  const [historyError, setHistoryError] = React.useState("");
  const [saveNote, setSaveNote] = React.useState("");
  // Bumped by every send, New chat and chat open, so a slow chat load can't replace a conversation started since.
  const viewSeq = React.useRef(0);
  // A reply that finishes after a reset or workspace switch (which remount this panel) must not be saved there.
  const mounted = React.useRef(true);
  React.useEffect(() => () => { mounted.current = false; }, []);
  React.useEffect(() => {
    if (!open) return;
    const previous = returnFocusRef?.current || document.activeElement;
    const timer = setTimeout(() => inputRef.current?.focus(), 0);
    return () => { clearTimeout(timer); if (previous?.isConnected) previous.focus(); };
  }, [open]);

  React.useEffect(() => {
    if (!initialPrompt) return;
    // A one-click task sends at once, unless a reply is still coming; then it waits in the box.
    if (initialPrompt.send && !sendingRef.current) send(initialPrompt.text);
    else setInput(initialPrompt.text);
  }, [initialPrompt]);

  const suggestions = React.useMemo(
    () => cfChatAdaptiveSuggestions(data, view),
    [data, view]
  );
  const introCopy = React.useMemo(() => cfChatIntroCopy(data), [data]);

  // Returns the fresh status so callers can act on it without waiting for the
  // state update. cache:"no-store" so an expired session can't look connected.
  const loadStatus = React.useCallback(async () => {
    try {
      const res = await fetch("/api/ai/status", { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) throw new Error("Couldn’t check AI connections. Please retry.");
      const j = await res.json();
      setProvider(j);
      setConnectionError(Object.values(j.connectionErrors || {}).join(" "));
      return j;
    } catch (e) {
      setProvider(null);
      setConnectionError(e.message || "Couldn’t check AI connections. Please retry.");
      return null;
    }
  }, []);

  React.useEffect(() => { if (open) loadStatus(); }, [open, loadStatus]);
  // Follow a streaming reply only while the student is at the bottom; scrolling up to read stops it.
  const stickRef = React.useRef(true);
  const onScroll = () => {
    const el = scrollRef.current;
    if (el) stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
  };
  React.useEffect(() => {
    if (scrollRef.current && stickRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, busy, status]);
  const [size, startResize] = useChatPanelSize();

  const selected = loadAiPrefs().preferred;
  const choice = selected && selected !== "auto" ? selected : provider?.active;
  const available = (state, name) => name === "codex" ? state?.codexConnected : name === "grok" ? state?.grokConnected : name === "opencode" ? state?.opencodeAvailable : false;
  const connected = available(provider, choice);

  // The next reply saves the whole chat again, so a missed save only needs a note, not a retry.
  const saveChat = async (id, msgs) => {
    if (!mounted.current) return;
    try {
      const res = await fetch("/api/workspace/copilot-chats", {
        method: "POST", credentials: "same-origin",
        headers: { "content-type": "application/json" }, body: JSON.stringify({ id, messages: msgs }),
      });
      if (!res.ok) throw new Error();
      if (mounted.current) setSaveNote("");
    } catch {
      if (mounted.current) setSaveNote("This reply isn’t saved to History yet. It will be after your next message.");
    }
  };

  const openHistory = async () => {
    setShowHistory(true); setHistoryError("");
    try {
      const res = await fetch("/api/workspace/copilot-chats", { credentials: "same-origin", cache: "no-store" });
      const j = await res.json();
      if (!res.ok || !j.success) throw new Error(j.error || "Couldn’t load your past chats.");
      setHistory(j.data);
    } catch (e) { setHistoryError(e.message || "Couldn’t load your past chats."); }
  };

  const openChat = async (id) => {
    setHistoryError("");
    const seq = ++viewSeq.current;
    try {
      const res = await fetch("/api/workspace/copilot-chats?id=" + encodeURIComponent(id), { credentials: "same-origin", cache: "no-store" });
      const j = await res.json();
      if (!res.ok || !j.success) throw new Error(j.error || "Couldn’t open that chat.");
      if (seq !== viewSeq.current || sendingRef.current) return;
      setSaveNote(""); setQueue([]);
      setMessages(j.data.messages); setChatId(j.data.id); setShowHistory(false); setError("");
      inputRef.current?.focus();
    } catch (e) { setHistoryError(e.message || "Couldn’t open that chat."); }
  };

  const removeChat = async (id) => {
    setHistoryError("");
    try {
      const res = await fetch("/api/workspace/copilot-chats?id=" + encodeURIComponent(id), { method: "DELETE", credentials: "same-origin" });
      const j = await res.json();
      if (!res.ok || !j.success) throw new Error(j.error || "Couldn’t delete that chat.");
      setHistory(j.data);
      if (id === chatId) { setChatId(null); setMessages([]); }
    } catch (e) { setHistoryError(e.message || "Couldn’t delete that chat."); }
  };

  const newChat = () => {
    if (busy) return;
    viewSeq.current++;
    setSaveNote(""); setQueue([]);
    setMessages([]); setChatId(null); setShowHistory(false); setError(""); setInput("");
    inputRef.current?.focus();
  };

  const appendToLastAssistant = (text) => {
    setMessages((m) => {
      const copy = m.slice();
      const last = copy[copy.length - 1];
      if (last && last.role === "assistant") copy[copy.length - 1] = { ...last, content: last.content + text };
      return copy;
    });
  };

  const uploadFiles = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    setError(""); setUploading(true);
    try {
      const fd = new FormData();
      for (const f of fileList) fd.append("files", f);
      const res = await fetch("/api/upload", { method: "POST", body: fd, credentials: "same-origin" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Upload failed.");
      setAttachments((a) => [...a, ...(j.saved || [])]);
      if (j.errors && j.errors.length) setError(j.errors.join(" · "));
    } catch (e) { setError(e.message); }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
  };

  // A reply is running: hold the composer's text until it ends.
  const enqueue = () => {
    const text = input.trim();
    if (!text) return;
    setQueue((q) => [...q, { id: ++queueSeq.current, text }]);
    setInput("");
    inputRef.current?.focus();
  };

  // Stop also pauses the queue; Send now on a queued message resumes it.
  const stop = () => {
    autoNext.current = false;
    if (!abortRef.current || abortRef.current.signal.aborted) return;
    abortRef.current.abort();
    setStatus("Stopping…");
  };

  // Steering: move this message to the front and stop the running reply, so it goes out next.
  const sendNow = (item) => {
    setQueue((q) => [item, ...q.filter((x) => x.id !== item.id)]);
    if (busy) stop();
    autoNext.current = true;
  };

  const send = async (textArg, queued) => {
    const text = (textArg != null ? textArg : input).trim();
    if ((!text && attachments.length === 0) || sendingRef.current || uploading) return;
    sendingRef.current = true; stickRef.current = true; viewSeq.current++; setBusy(true); setStatus("Checking connection…"); setError("");
    autoNext.current = true;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const sentAttachments = queued ? [] : attachments;
    let submitted = false, reply = "", outgoing = null;
    const id = chatId || (crypto.randomUUID ? crypto.randomUUID() : "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
    try {
      const fresh = await loadStatus();
      if (!fresh) throw new Error("Couldn’t check AI connections. Retry connections, then send again.");
      const prefs = loadAiPrefs();
      const chosen = prefs.preferred && prefs.preferred !== "auto" ? prefs.preferred : fresh.active;
      if (!available(fresh, chosen)) throw new Error(`${chosen === "codex" ? "ChatGPT" : chosen === "grok" ? "Grok" : "AI"} is not available. Connect it in Settings or select Auto. Your message has not been sent.`);
      if (ctrl.signal.aborted) throw new DOMException("Stopped", "AbortError");
      if (onUserMessage) onUserMessage();
      const userContent = text || `I uploaded ${sentAttachments.map(a => a.name).join(", ")}. Please read them and populate my hub.`;
      const attachNote = sentAttachments.length && text ? `${text}\n\n(Attached files: ${sentAttachments.map(a => a.name).join(", ")} — read them and update my hub.)` : userContent;
      outgoing = [...messages, { role: "user", content: attachNote }];
      if (!chatId) setChatId(id);
      setMessages([...outgoing, { role: "assistant", content: "" }]);
      // A queued message leaves the composer alone: the student may be typing the next one.
      if (!queued) { setInput(""); setAttachments([]); }
      setStatus("Thinking…"); submitted = true;
      const body = { messages: outgoing };
      if (prefs.preferred && prefs.preferred !== "auto") body.provider = prefs.preferred;
      if (prefs.grokModel) body.grokModel = prefs.grokModel;
      if (prefs.codexModel) body.codexModel = prefs.codexModel;
      if (prefs.opencodeModel) body.opencodeModel = prefs.opencodeModel;
      const res = await fetch("/api/ai/chat", {
        method: "POST", credentials: "same-origin",
        headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `Request failed (${res.status}).`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "", completed = false;
      const event = line => {
        if (!line.trim()) return;
        const ev = JSON.parse(line);
        if (ev.type === "delta") { reply += ev.text; appendToLastAssistant(ev.text); }
        else if (ev.type === "status") setStatus(window.cfChatStatus?.softenStatusMessage?.(ev.message) || ev.message || "Working…");
        else if (ev.type === "tool") setStatus(window.cfChatStatus?.friendlyToolMessage?.(ev.name, ev.path) || "Updating your hub…");
        else if (ev.type === "error") throw new Error(ev.message || "The provider could not finish the response.");
        else if (ev.type === "done") completed = true;
      };
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let idx;
          while ((idx = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, idx); buf = buf.slice(idx + 1); event(line); }
        }
        buf += dec.decode();
        if (buf.trim()) event(buf);
        if (!completed) throw new Error("The connection ended before the response finished.");
      } finally { await reader.cancel().catch(() => {}); }
    } catch (e) {
      const stoppedByStudent = ctrl.signal.aborted;
      // Stopped with nothing written yet: drop the empty reply bubble. A partial reply stays.
      if (stoppedByStudent && !reply) setMessages((m) => (m.length && m[m.length - 1].role === "assistant" && !m[m.length - 1].content ? m.slice(0, -1) : m));
      if (!stoppedByStudent) {
        autoNext.current = false;
        setError(`${e.message || "Couldn’t send your message."}${submitted ? " Your prompt is ready to edit or resend. Review any saved hub changes before retrying." : ""}`);
      }
      // Give back what didn't reach the copilot (or failed): queued text returns to the queue, typed text to the composer.
      if (!stoppedByStudent || !submitted) {
        if (queued) setQueue((q) => (q.some((x) => x.id === queued.id) ? q : [queued, ...q]));
        else {
          setInput(current => current || text);
          setAttachments(current => current.length ? current : sentAttachments);
        }
      }
    } finally {
      // Saved before the guard lifts, so a later send or a delete can't race this save.
      if (submitted && reply.trim()) await saveChat(id, [...outgoing, { role: "assistant", content: reply }]);
      if (abortRef.current === ctrl) abortRef.current = null;
      sendingRef.current = false; setBusy(false); setStatus("");
      if (submitted && onWorkspaceChange) onWorkspaceChange();
      inputRef.current?.focus();
    }
  };

  // Runs after the reply's last render, so send() sees the finished conversation.
  React.useEffect(() => {
    if (busy || uploading || !autoNext.current || queue.length === 0) return;
    const [next, ...rest] = queue;
    setQueue(rest);
    send(next.text, next);
  }, [busy, uploading, queue]);

  if (!open) return null;

  const activeLabel = connected
    ? (choice === "grok" ? "Grok" : choice === "codex" ? "ChatGPT" : "OpenCode")
    : choice ? `${choice === "codex" ? "ChatGPT" : choice === "grok" ? "Grok" : "OpenCode"} unavailable` : "not connected";

  return (
    <div role="dialog" aria-label="College advisor" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }} className="cf-chat-panel" style={{ ...size, position: "absolute", pointerEvents: "auto", bottom: 16, right: 16, zIndex: 50, display: "flex", flexDirection: "column", borderRadius: "var(--radius-xl)", border: "1px solid var(--hairline)", background: "var(--canvas)", boxShadow: "var(--shadow-lg)", overflow: "hidden" }}>
      <div className="cf-chat-resize" onPointerDown={startResize} aria-hidden title="Drag to resize" />
      {/* Header */}
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "10px 14px", borderBottom: "1px solid var(--hairline)", background: "var(--surface-card)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <span aria-hidden style={{ color: "var(--coral)", fontSize: 18, lineHeight: 1 }}>✱</span>
          <span style={{ fontSize: 14, fontWeight: 500, color: "var(--ink)" }}>Copilot</span>
          <span style={{ fontSize: 10.5, fontWeight: 500, color: connected ? "var(--ink)" : "var(--muted)", background: "var(--canvas)", border: "1px solid var(--hairline)", borderRadius: "var(--radius-pill)", padding: "2px 8px", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={activeLabel}>{activeLabel}</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
        <button type="button" className="cf-link-btn cf-chat-head-btn" onClick={() => (showHistory ? setShowHistory(false) : openHistory())} aria-pressed={showHistory}>{showHistory ? "Back to chat" : "History"}</button>
        {messages.length && !showHistory ? <button type="button" className="cf-link-btn cf-chat-head-btn" onClick={newChat} disabled={busy}>New chat</button> : null}
        <button type="button" onClick={onClose} aria-label="Close" className="cf-press"
          style={{ border: "none", background: "none", cursor: "pointer", color: "var(--muted)", height: 40, width: 40, borderRadius: "var(--radius-sm)", fontSize: 14 }}>✕</button>
        </div>
      </header>

      {showHistory ? (
        <ChatHistoryList history={history} error={historyError} current={chatId} onOpen={openChat} onDelete={removeChat} onNew={newChat} busy={busy} />
      ) : <>

      {/* Messages */}
      <div ref={scrollRef} onScroll={onScroll} style={{ flex: 1, overflowY: "auto", padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
        {connectionError ? <div role="alert">{connectionError} <button type="button" onClick={loadStatus} disabled={busy}>Retry connections</button></div> : null}
        {!connected && provider ? <ConnectPanel status={provider} onConnected={loadStatus} /> : null}

        {messages.length === 0 && !busy ? (
          <div style={{ fontSize: 13.5, color: "var(--body)" }}>
            <p style={{ margin: "0 0 12px", lineHeight: 1.5 }}>{introCopy}</p>
            <div style={{ borderRadius: "var(--radius-md)", background: "var(--surface-soft)", border: "1px solid var(--hairline)", padding: 10 }}>
              <p style={{ margin: "0 0 6px", fontSize: 11, textTransform: "uppercase", letterSpacing: "1.2px", color: "var(--ink)", fontWeight: 600 }}>Try</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {suggestions.map((s) => (
                  <button key={s} type="button" onClick={() => send(s)} disabled={!connected || busy || uploading} style={{ textAlign: "left", cursor: connected ? "pointer" : "not-allowed", opacity: connected ? 1 : 0.55, border: "1px solid var(--hairline)", background: "var(--canvas)", borderRadius: "var(--radius-sm)", padding: "7px 10px", fontSize: 12.5, color: "var(--body)" }}>{s}</button>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {messages.map((m, i) => (
          m.role === "assistant" && !m.content && busy && i === messages.length - 1 ? null : (
          <div key={i} style={{ display: "flex", justifyContent: m.role === "user" ? "flex-end" : "flex-start" }}>
            <div style={{ maxWidth: "85%", borderRadius: "var(--radius-lg)", padding: "8px 12px", fontSize: 13.5, lineHeight: 1.5,
              ...(m.role === "user"
                ? { background: "var(--coral)", color: "var(--on-primary)", whiteSpace: "pre-wrap" }
                : { background: "var(--surface-card)", color: "var(--ink)", border: "1px solid var(--hairline)" }) }}>
              {m.role === "user" ? m.content : renderRich(m.content)}
            </div>
          </div>
          )
        ))}

        {busy ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--muted)" }}>
            <TypingDots /> <span>{status || "Working…"}</span>
            <button type="button" className="cf-link-btn" onClick={stop} style={{ marginLeft: "auto", fontSize: 12 }}>Stop</button>
          </div>
        ) : null}
      </div>

      {/* Attachments + errors */}
      {(attachments.length > 0 || error) ? (
        <div style={{ padding: "8px 12px", borderTop: "1px solid var(--hairline)", background: "var(--surface-soft)", display: "flex", flexDirection: "column", gap: 6 }}>
          {attachments.length > 0 ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {attachments.map((a, i) => (
                <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, background: "var(--canvas)", border: "1px solid var(--hairline)", borderRadius: "var(--radius-pill)", padding: "3px 10px", color: "var(--ink)" }}>
                  <span style={{ display: "grid", placeItems: "center", color: "var(--muted)", flexShrink: 0 }}><AttachIcon size={13} /></span>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", maxWidth: 180 }}>{a.name}</span>
                  <button type="button" onClick={() => setAttachments((x) => x.filter((_, j) => j !== i))} aria-label={"Remove " + a.name}
                    style={{ border: "none", background: "none", cursor: "pointer", color: "var(--muted)", fontSize: 12, padding: 0, lineHeight: 1 }}>✕</button>
                </span>
              ))}
            </div>
          ) : null}
          {error ? <div role="alert" style={{ fontSize: 12, color: "var(--error)" }}>{error}</div> : null}
        </div>
      ) : null}
      {queue.length > 0 ? (
        <div aria-label="Queued messages" style={{ padding: "8px 12px", borderTop: "1px solid var(--hairline)", background: "var(--surface-soft)", display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={{ fontSize: 11, color: "var(--muted)" }}>{busy ? "Queued · sends after this reply" : "Queued · paused"}</span>
          {queue.map((q) => (
            <div key={q.id} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12.5, color: "var(--ink)" }}>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={q.text}>{q.text}</span>
              <button type="button" className="cf-link-btn" onClick={() => sendNow(q)} disabled={uploading || !connected}
                title={busy ? "Stop the current reply and send this now" : "Send this now"} style={{ fontSize: 12, flexShrink: 0 }}>Send now</button>
              <button type="button" onClick={() => setQueue((x) => x.filter((y) => y.id !== q.id))} aria-label={"Remove queued message: " + q.text}
                style={{ border: "none", background: "none", cursor: "pointer", color: "var(--muted)", fontSize: 12, padding: 0, lineHeight: 1, flexShrink: 0 }}>✕</button>
            </div>
          ))}
        </div>
      ) : null}
      {saveNote && !error ? <div role="status" style={{ padding: "6px 12px", borderTop: "1px solid var(--hairline)", fontSize: 12, color: "var(--muted)" }}>{saveNote}</div> : null}

      {/* Composer */}
      <form onSubmit={(e) => { e.preventDefault(); if (busy) enqueue(); else send(); }} style={{ borderTop: "1px solid var(--hairline)", padding: 10, background: "var(--canvas)" }}>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
          <input ref={fileRef} type="file" multiple onChange={(e) => uploadFiles(e.target.files)}
            accept=".pdf,.docx,.txt,.md,.csv,.tsv,.json,.rtf,.html,text/*" style={{ display: "none" }} />
          <button type="button" onClick={() => fileRef.current && fileRef.current.click()} disabled={uploading || busy}
            aria-label="Attach files" title="Attach transcript, resume, files…" className="cf-press"
            style={{ flexShrink: 0, height: 40, width: 40, borderRadius: "var(--radius-md)", border: "1px solid var(--hairline)", background: "var(--canvas)", cursor: uploading || busy ? "wait" : "pointer", color: "var(--muted)", display: "grid", placeItems: "center", padding: 0, opacity: uploading || busy ? 0.55 : 1 }}>
            {uploading ? (
              <span style={{ fontSize: 14, lineHeight: 1, color: "var(--muted)" }}>…</span>
            ) : (
              <AttachIcon size={18} />
            )}
          </button>
          <input ref={inputRef} aria-label="Message to college advisor" value={input} onChange={(e) => setInput(e.target.value)} placeholder={connected ? "Ask, or upload files to populate your hub…" : "Connect an AI above to begin…"}
            style={{ flex: 1, borderRadius: "var(--radius-md)", border: "1px solid var(--hairline)", background: "var(--canvas)", padding: "8px 12px", fontSize: 13.5, color: "var(--ink)", fontFamily: "var(--font-body)" }} />
          <Button type="submit" size="md" disabled={busy ? !input.trim() : uploading || !connected || (!input.trim() && attachments.length === 0)}>{busy ? "Queue" : "Send"}</Button>
        </div>
      </form>
      </>}
    </div>
  );
}

const chatWhen = (iso) => {
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
  if (days === 0) return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (days === 1) return "Yesterday";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
};

/** Past Copilot conversations, newest first. Opening one carries on from where it stopped. */
function ChatHistoryList({ history, error, current, onOpen, onDelete, onNew, busy }) {
  return (
    <div className="cf-chat-history">
      <div className="cf-chat-history__head">
        <h3>Past chats</h3>
        <button type="button" className="cf-link-btn" onClick={onNew} disabled={busy}>New chat</button>
      </div>
      {error ? <p role="alert" className="cf-chat-history__error">{error}</p> : null}
      {history == null && !error ? <p className="cf-help">Loading…</p> : null}
      {history && !history.length ? <p className="cf-help">No saved chats yet. Each conversation is saved here after the Copilot replies.</p> : null}
      {history && history.length ? (
        <ul>
          {history.map((c) => (
            <li key={c.id} className={c.id === current ? "is-current" : ""}>
              <button type="button" className="cf-chat-history__open" onClick={() => onOpen(c.id)} disabled={busy}>
                <span className="cf-chat-history__title">{c.title}</span>
                <span className="cf-chat-history__meta cf-nums">{[chatWhen(c.updatedAt), `${c.count} message${c.count === 1 ? "" : "s"}`, c.id === current ? "open now" : ""].filter(Boolean).join(" · ")}</span>
              </button>
              <button type="button" className="cf-chat-history__del" onClick={() => { if (confirm(`Delete “${c.title}”?`)) onDelete(c.id); }} aria-label={`Delete chat: ${c.title}`} disabled={busy}>✕</button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
window.AiChat = AiChat;
Object.assign(window, { CfConnectSteps, cfConnectPlaceholder });
