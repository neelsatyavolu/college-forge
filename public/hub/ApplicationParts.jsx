// Shared pieces for the Applications and Decisions tabs.

const APP_STATUSES = [
  { id: "planning", label: "Not started", stage: "working", tone: "var(--muted-soft)" },
  { id: "in_progress", label: "Writing", stage: "working", tone: "var(--accent-amber)" },
  { id: "final_checks", label: "Final checks", stage: "working", tone: "var(--accent-teal)" },
  { id: "submitted", label: "Submitted", stage: "waiting", tone: "var(--coral)" },
  { id: "submitted_npy", label: "Submitted (no portal yet)", stage: "waiting", tone: "var(--coral)" },
  { id: "complete", label: "Under review", stage: "waiting", tone: "var(--accent-teal)" },
  { id: "deferred", label: "Deferred", stage: "waiting", tone: "var(--accent-amber)" },
  { id: "waitlisted", label: "Waitlisted", stage: "waiting", tone: "var(--accent-amber)" },
  { id: "admitted", label: "Admitted", stage: "admitted", tone: "var(--success)" },
  { id: "committed", label: "Committed", stage: "admitted", tone: "var(--success)" },
  { id: "denied", label: "Denied", stage: "denied", tone: "var(--error)" },
  { id: "withdrawn", label: "Withdrawn", stage: "closed", tone: "var(--muted-soft)" },
];
const APP_STAGES = [
  { id: "working", label: "Working on" },
  { id: "waiting", label: "Waiting to hear" },
  { id: "admitted", label: "Admitted" },
  { id: "denied", label: "Not admitted" },
  { id: "closed", label: "Withdrawn" },
];
const APP_ROUNDS = [
  { id: "", label: "Not set" },
  { id: "ED", label: "Early Decision" },
  { id: "ED2", label: "Early Decision II" },
  { id: "EA", label: "Early Action" },
  { id: "REA", label: "Restrictive Early Action" },
  { id: "RD", label: "Regular Decision" },
  { id: "Rolling", label: "Rolling" },
];

const statusMeta = (id) => APP_STATUSES.find((s) => s.id === id) || APP_STATUSES[0];

function todayIso() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

function fmtDate(iso, opts) {
  if (!iso) return "";
  const d = new Date(iso + "T12:00:00");
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(sameYear && !(opts && opts.year) ? {} : { year: "numeric" }) });
}

function fmtTime(hhmm) {
  if (!hhmm) return "";
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

function daysUntil(iso) {
  if (!iso) return null;
  return Math.round((new Date(iso + "T12:00:00") - new Date(todayIso() + "T12:00:00")) / 86400000);
}

function relDays(iso) {
  const n = daysUntil(iso);
  if (n === null) return "";
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

function ago(ts) {
  if (!ts) return "";
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

function initials(name) {
  return String(name || "?").replace(/\b(of|the|at|and|in)\b/gi, " ").split(/\s+/).filter(Boolean).slice(0, 3).map((w) => w[0]).join("").toUpperCase();
}

/**
 * True when a logo fills its whole square with a colour (all four corners opaque and not white), like
 * Case Western's blue tile. Those look framed when padded on white, so decision views show them edge to edge.
 */
function fillsSquare(img) {
  try {
    const size = 8;
    const canvas = document.createElement("canvas");
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, size, size);
    const px = ctx.getImageData(0, 0, size, size).data;
    const corners = [0, size - 1, size * (size - 1), size * size - 1];
    return corners.every((i) => {
      const [r, g, b, a] = px.slice(i * 4, i * 4 + 4);
      return a > 245 && Math.min(r, g, b) < 235;
    });
  } catch {
    return false;
  }
}

function SchoolMark({ name, logo }) {
  const [broken, setBroken] = React.useState(false);
  const [bleed, setBleed] = React.useState(false);
  return (
    <span className={"cf-school-mark" + (bleed ? " is-bleed" : "")} aria-hidden="true">
      {logo && !broken ? <img src={logo} alt="" loading="lazy" onLoad={(e) => setBleed(fillsSquare(e.currentTarget))} onError={() => setBroken(true)} /> : <span style={{ color: "var(--muted)" }}>{initials(name)}</span>}
    </span>
  );
}

function StatusSelect({ app, disabled, onChange, label }) {
  const meta = statusMeta(app.status);
  return (
    <span className="cf-status" style={{ "--tone": meta.tone }}>
      <select aria-label={label || `Status for ${app.name}`} value={app.status} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {APP_STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
      </select>
    </span>
  );
}

/**
 * What needs the student's eyes on one school, beyond its date: an unopened decision, documents the portal
 * still lists as missing, or a portal check that failed. Empty when the school is quiet.
 */
function attentionOf(app) {
  const out = [];
  if (app.decision && app.decision.state === "hidden") out.push({ id: "decision", text: "Decision posted" });
  // After a decision (admitted, denied, withdrawn) the portal's checklist is leftovers like the final transcript, not a to-do.
  if (app.stage !== "working" && app.stage !== "waiting") return out;
  if (app.missing && app.missing.length) out.push({ id: "missing", text: `${app.missing.length} missing` });
  // Share links drop `ok` from good checks, so only an explicit false counts as a failure.
  if ((app.portal && app.portal.ok === false) || app.lastFailure) out.push({ id: "check", text: "Check failed" });
  return out;
}

/** A short note for a collapsed row naming what its expanded view holds, such as "Testing plan · Interest log (2)". */
function detailsHint(app) {
  const logged = (app.interest || []).length;
  // Every app has a testing plan view, so only a decided one is worth pointing at.
  const decided = app.testingPlan?.choice?.plan && app.testingPlan.choice.plan !== "undecided";
  return [decided ? "Testing plan" : "", logged ? `Interest log (${logged})` : ""].filter(Boolean).join(" · ");
}

function Chevron() {
  return <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m2 4 4 4 4-4" /></svg>;
}

/** Lowercase, accents and punctuation stripped, so "Université" and "universite" match. */
function foldName(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

/** True when a school's name contains the query, or its initials start with it ("ucla", "nyu", "usc"). */
function matchesSchool(app, query) {
  const q = foldName(query);
  if (!q) return true;
  const name = foldName(app.name);
  if (name.includes(q)) return true;
  const initials = name.split(" ").filter((w) => !["of", "the", "at", "and", "in"].includes(w)).map((w) => w[0]).join("");
  return !q.includes(" ") && initials.startsWith(q);
}

/** A small search box that narrows a list of schools. Escape clears it. */
function SchoolSearch({ value, onChange, className = "" }) {
  return (
    <label className={"cf-school-search " + className}>
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="7" cy="7" r="5" /><path d="m11 11 3.5 3.5" /></svg>
      <span className="cf-sr-only">Find a school</span>
      <input type="search" value={value} placeholder="Find a school" autoComplete="off" spellCheck={false} maxLength={80}
        onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" && value) { e.preventDefault(); onChange(""); } }} />
    </label>
  );
}

function ProgressSection({ title, hint, children }) {
  return (
    <details className="cf-progress-section">
      <summary>{title}<span>{hint}</span><Chevron /></summary>
      <div>{children}</div>
    </details>
  );
}

window.cfApp = { APP_STATUSES, APP_STAGES, APP_ROUNDS, statusMeta, todayIso, fmtDate, fmtTime, daysUntil, relDays, ago, attentionOf, detailsHint, SchoolMark, StatusSelect, Chevron, matchesSchool, SchoolSearch, ProgressSection };
