const { StatCard, Badge, VerdictBadge, Tile, Button } = window.CollegeForgeDesignSystem_e95e63;

const LEVEL_TONE = { National: "top", International: "top", State: "good", School: "neutral" };
const DESC_LIMIT = 150;
const MAX_ACT = 10;
const MAX_HON = 5;

function Field({ label, value }) {
  const empty = value === undefined || value === null || value === "" || value === "—" || value === " · Class of ";
  return (
    <div>
      <div style={{ fontSize: 11, fontWeight: 500, textTransform: "uppercase", letterSpacing: "1.2px", color: "var(--muted)", marginBottom: 3 }}>{label}</div>
      <div style={{ fontSize: 14, color: empty ? "var(--muted-soft)" : "var(--ink)" }}>{empty ? "—" : value}</div>
    </div>
  );
}

function Input({ label, value, onChange, placeholder, type = "text", min, max, step, inputMode, hint }) {
  const hintId = React.useId();
  return (
    <label style={{ display: "block" }}>
      <div style={{ fontSize: 11, fontWeight: 500, textTransform: "uppercase", letterSpacing: "1.2px", color: "var(--muted)", marginBottom: 4 }}>{label}</div>
      <input type={type} inputMode={inputMode} aria-describedby={hint ? hintId : undefined} min={min} max={max} step={step} value={value ?? ""} onChange={(e) => onChange(e.target.value)} placeholder={placeholder || ""}
        style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: "var(--radius-sm)", border: "1px solid var(--hairline)", background: "var(--canvas)", color: "var(--ink)", fontSize: 14 }} />
      {hint ? <span id={hintId} style={{ display: "block", marginTop: 4, fontSize: 12, color: "var(--muted)" }}>{hint}</span> : null}
    </label>
  );
}

function Choice({ label, value, onChange, options }) {
  return (
    <label style={{ display: "block" }}>
      <div style={{ fontSize: 11, fontWeight: 500, textTransform: "uppercase", letterSpacing: "1.2px", color: "var(--muted)", marginBottom: 4 }}>{label}</div>
      <select value={value} onChange={(e) => onChange(e.target.value)}
        style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: "var(--radius-sm)", border: "1px solid var(--hairline)", background: "var(--canvas)", color: "var(--ink)", fontSize: 14, fontFamily: "var(--font-body)" }}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

/** Five short fields for a transcript class, on one row wherever they fit. */
const transcriptGrid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 130px), 1fr))", gap: 12 };
const editorGrid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 180px), 1fr))", gap: 12 };

function TextInput({ label, value, onChange, hint, rows = 3 }) {
  return <label style={{ display: "block", fontSize: 13, color: "var(--body)" }}>
    <span style={{ display: "block", marginBottom: 6 }}>{label}</span>
    <textarea value={value || ""} onChange={(e) => onChange(e.target.value)} rows={rows}
      style={{ width: "100%", boxSizing: "border-box", resize: "vertical", padding: 10, borderRadius: "var(--radius-sm)", border: "1px solid var(--hairline)", background: "var(--canvas)", color: "var(--ink)", font: "inherit" }} />
    {hint ? <span style={{ display: "block", color: "var(--muted)", fontSize: 12, marginTop: 4 }}>{hint}</span> : null}
  </label>;
}

function EditorItem({ title, children, onRemove, actions }) {
  return <fieldset style={{ minWidth: 0, margin: 0, padding: 16, border: "1px solid var(--hairline)", borderRadius: "var(--radius-md)", display: "grid", gap: 12 }}>
    <legend style={{ padding: "0 6px", fontSize: 14, fontWeight: 600, color: "var(--ink)" }}>{title}</legend>
    {children}
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{actions}<Button size="sm" variant="secondary" onClick={onRemove}>Remove {title.toLowerCase()}</Button></div>
  </fieldset>;
}

function Panel({ title, action, children }) {
  return (
    <section style={{ background: "var(--canvas)", border: "1px solid var(--hairline)", borderRadius: "var(--radius-lg)", overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "14px 20px", borderBottom: "1px solid var(--hairline)", background: "var(--surface-soft)" }}>
        <h2 className="cf-display" style={{ margin: 0, fontSize: 20, color: "var(--ink)" }}>{title}</h2>
        {action}
      </div>
      <div style={{ padding: 20 }}>{children}</div>
    </section>
  );
}

function ActivityRow({ a }) {
  const [open, setOpen] = React.useState(a.rank === 1);
  const over = (a.desc || "").length > DESC_LIMIT;
  return (
    <div style={{ borderTop: a.rank === 1 ? "none" : "1px solid var(--hairline-soft)" }}>
      <button type="button" className="cf-activity-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ width: "100%", textAlign: "left", cursor: "pointer", background: "none", border: "none", padding: "14px 0", display: "flex", gap: 14, alignItems: "flex-start" }}>
        <span className="cf-nums" style={{ flexShrink: 0, width: 26, height: 26, borderRadius: "var(--radius-pill)", background: "var(--surface-card)", color: "var(--ink)", display: "grid", placeItems: "center", fontFamily: "var(--font-mono)", fontSize: 12, marginTop: 2 }}>{a.rank}</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span className="cf-display" style={{ fontSize: 18, color: "var(--ink)" }}>{a.name}</span>
            {a.college ? <Badge variant="teal">Continue in college</Badge> : null}
            {over ? <Badge variant="coral" uppercase>Over 150 chars</Badge> : null}
          </span>
          {[a.type, a.role, a.years].some(Boolean) ? (
            <span style={{ display: "block", fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{[a.type, a.role, a.years].filter(Boolean).join(" · ")}</span>
          ) : null}
        </span>
        {a.hpw || a.wpy ? (
          <span className="cf-nums" style={{ flexShrink: 0, fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--muted)", marginTop: 4 }}>{[a.hpw ? `${a.hpw} hr/wk` : "", a.wpy ? `${a.wpy} wk/yr` : ""].filter(Boolean).join(" · ")}</span>
        ) : null}
        <span aria-hidden style={{ flexShrink: 0, color: "var(--muted-soft)", marginTop: 3, transform: open ? "rotate(90deg)" : "none", transition: "transform 140ms ease" }}>›</span>
      </button>
      {open ? (
        <div style={{ padding: "0 0 16px 40px" }}>
          <p style={{ margin: "0 0 6px", fontSize: 14, color: "var(--body)", lineHeight: 1.55 }}>{a.desc}</p>
          <div className="cf-nums" style={{ fontSize: 11, color: over ? "var(--error)" : "var(--muted-soft)", marginBottom: 10 }}>
            {(a.desc || "").length}/{DESC_LIMIT} chars (Common App limit)
          </div>
          <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 6 }}>
            {(a.bullets || []).map((b, i) => (
              <li key={i} style={{ display: "flex", gap: 8, fontSize: 13.5, color: "var(--body)", lineHeight: 1.5 }}>
                <span style={{ color: "var(--coral)", flexShrink: 0 }}>→</span><span>{b}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function hsLabel(p) {
  if (p.hs && p.gradYear) return `${p.hs} · Class of ${p.gradYear}`;
  if (p.hs) return p.hs;
  if (p.gradYear) return `Class of ${p.gradYear}`;
  return "";
}

const SECTION_GROUPS = {
  all: ["gpa", "scores", "applicant", "aps", "activities", "honors", "transcript", "coursework", "college"],
  academics: ["gpa", "scores"],
  applicant: ["applicant"],
  testing: ["scores", "aps"],
  activities: ["activities"],
  honors: ["honors"],
  coursework: ["coursework"],
  transcript: ["transcript"],
  college: ["college"],
};
const SECTION_SAVED = {
  all: "Saved your profile.", academics: "Saved your grades and scores.", applicant: "Saved your applicant details.",
  testing: "Saved your testing.", activities: "Saved your activities.", honors: "Saved your honors.", coursework: "Saved your coursework.",
  college: "Saved your college courses.", transcript: "Saved your transcript.",
};

/** Grade points for the college GPA, as lib/dual-enrollment.ts counts them (A+ = 4.0; P and in-progress left out). */
const COLLEGE_POINTS = { "A+": 4, A: 4, "A-": 3.7, "B+": 3.3, B: 3, "B-": 2.7, "C+": 2.3, C: 2, "C-": 1.7, "D+": 1.3, D: 1, "D-": 0.7, F: 0 };
function collegeGpa(list) {
  let points = 0, units = 0;
  for (const c of list) {
    const p = COLLEGE_POINTS[String(c.grade || "").trim().toUpperCase()];
    const u = parseFloat(c.units || "");
    if (p === undefined || !(u > 0)) continue;
    points += p * u; units += u;
  }
  return units > 0 ? (points / units).toFixed(2) : null;
}
/** Unweighted 4.0 points per high school grade, as lib/hs-transcript.ts gradePoints counts them (letters, or 100-point grades; letter_only ignores the sign). */
const WHOLE_LETTER = { A: 4, B: 3, C: 2, D: 1, F: 0 };
function hsPoints(grade, method) {
  const g = String(grade || "").trim().toUpperCase();
  if (method === "letter_only" && g in COLLEGE_POINTS) return WHOLE_LETTER[g[0]];
  if (g in COLLEGE_POINTS) return COLLEGE_POINTS[g];
  if (!/^\d{1,3}(\.\d+)?$/.test(g) || Number(g) > 100) return null;
  const n = Number(g);
  if (method === "letter_only") return n >= 90 ? 4 : n >= 80 ? 3 : n >= 70 ? 2 : n >= 65 ? 1 : 0;
  return n >= 93 ? 4 : n >= 90 ? 3.7 : n >= 87 ? 3.3 : n >= 83 ? 3 : n >= 80 ? 2.7 : n >= 77 ? 2.3 : n >= 73 ? 2 : n >= 70 ? 1.7 : n >= 65 ? 1 : 0;
}
function hsGpa(list, method) {
  const points = list.map((c) => hsPoints(c.grade, method)).filter((x) => x !== null);
  return points.length ? (points.reduce((a, b) => a + b, 0) / points.length).toFixed(2) : null;
}
const GPA_METHODS = [["plus_minus", "Counts plus and minus (A- = 3.7)"], ["letter_only", "Whole letters only (A- = 4.0)"]];
const HS_LEVELS = [["regular", "Regular"], ["honors", "Honors"], ["ap", "AP"], ["ib", "IB"], ["college", "College (dual enrollment)"]];
const HS_LEVEL_TAG = { honors: "Honors", ap: "AP", ib: "IB", college: "College" };
const MAX_HS_COURSES = 80;
const TEST_OPTIONAL = /test[- ]optional|not (?:submitting|reporting)/i;
const TEST_OPTIONAL_NOTE = "Test optional — not submitting";

/** Adds or removes the test-optional wording in the SAT note, which is what the estimates read. */
function withTestOptional(note, on) {
  const text = String(note || "");
  if (on) return TEST_OPTIONAL.test(text) ? text : text.trim() ? `Test optional · ${text.trim()}` : TEST_OPTIONAL_NOTE;
  return text.replace(/test[- ]optional(?:\s*—\s*not (?:submitting|reporting)[^·]*)?|not (?:submitting|reporting)[^·]*/gi, "").replace(/^[\s·—,-]+|[\s·—,-]+$/g, "");
}

const blankStat = (v) => (v === "—" ? "" : v || "");
/** School years with an unweighted GPA each, so the trend across high school shows (lib/gpa-years.ts). */
const GPA_YEARS = [["9", "9th grade"], ["10", "10th grade"], ["11", "11th grade"], ["12", "12th grade"]];
const validNumber = (value, min, max) => /^\d+(?:\.\d+)?$/.test(value) && Number(value) >= min && Number(value) <= max;

/** Checks only the groups being saved and throws the first problem as a readable message. */
function checkDraft(draft, groups) {
  const has = (g) => groups.includes(g);
  const gpaWeighted = String(draft.gpaWeighted).trim();
  const gpaUnweighted = String(draft.gpaUnweighted).trim();
  const sat = String(draft.sat).trim();
  const act = String(draft.act).trim();
  const gradYear = String(draft.gradYear).trim();
  if (has("gpa")) {
    if (gpaUnweighted && !validNumber(gpaUnweighted, 0, 4)) throw new Error("Unweighted GPA must be a number from 0 to 4, or left blank.");
    if (gpaWeighted && !validNumber(gpaWeighted, 0, 6)) throw new Error("Weighted GPA must be a number from 0 to 6, or left blank.");
    for (const [y, label] of GPA_YEARS) {
      const v = String(draft.gpaByYear[y] || "").trim();
      if (v && !validNumber(v, 0, 4)) throw new Error(`${label} GPA must be a number from 0 to 4, or left blank.`);
    }
  }
  if (has("scores")) {
    if (sat && (!/^\d+$/.test(sat) || !validNumber(sat, 400, 1600))) throw new Error("SAT must be a whole number from 400 to 1600, or left blank.");
    if (act && (!/^\d+$/.test(act) || !validNumber(act, 1, 36))) throw new Error("ACT must be a whole number from 1 to 36, or left blank.");
  }
  if (has("applicant") && gradYear && (!/^\d{4}$/.test(gradYear) || Number(gradYear) < 1900 || Number(gradYear) > 2100)) throw new Error("Graduation year must be a four-digit year from 1900 to 2100, or left blank.");
  if ((has("activities") && draft.activities.length > MAX_ACT) || (has("honors") && draft.honors.length > MAX_HON)) throw new Error(`Keep up to ${MAX_ACT} activities and ${MAX_HON} honors.`);
  if (has("activities")) {
    for (const [index, activity] of draft.activities.entries()) {
      if (!activity.name.trim()) throw new Error(`Give activity ${index + 1} a name, or remove it.`);
      if ((activity.desc || "").length > DESC_LIMIT) throw new Error(`Shorten activity ${index + 1}'s description to ${DESC_LIMIT} characters.`);
      for (const [key, label, max] of [["hpw", "Hours per week", 168], ["wpy", "Weeks per year", 52]]) {
        const value = String(activity[key] ?? "").trim();
        if (value && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > max)) throw new Error(`Activity ${index + 1}: ${label} must be between 0 and ${max}.`);
      }
    }
  }
  if (has("honors")) draft.honors.forEach((honor, index) => {
    if (!honor.title.trim()) throw new Error(`Give honor ${index + 1} a title, or remove it.`);
  });
  if (has("college")) draft.dual.forEach((c, index) => {
    if (!c.course.trim() || !c.college.trim()) throw new Error(`College course ${index + 1} needs a course name and the college, or remove it.`);
    if (String(c.units || "").trim() && !/^\d{1,2}(\.\d{1,2})?$/.test(String(c.units).trim())) throw new Error(`College course ${index + 1}: units must be a number, like 4 or 4.5.`);
  });
  if (has("transcript")) draft.transcript.forEach((c, index) => {
    if (!c.course.trim()) throw new Error(`Give class ${index + 1} a name, or remove it.`);
  });
  if (has("aps")) draft.aps.forEach((ap, index) => {
    if (!ap.course.trim() || !/^[1-5]$/.test(String(ap.score))) throw new Error(`AP exam ${index + 1} needs a course name and a score from 1 to 5. Put planned exams in coursework.`);
  });
  return { gpaWeighted, gpaUnweighted, sat, act, gradYear };
}

/** The patch for just the groups being edited, so saving one section never resends the others. */
function sectionPatch(draft, groups, checked, baseRevision) {
  const has = (g) => groups.includes(g);
  const { gpaWeighted, gpaUnweighted, sat, act, gradYear } = checked;
  const applicant = {
    ...(has("applicant") ? { name: draft.name, cycle: draft.cycle, year: draft.year } : {}),
    ...(has("gpa") ? {
      gpaWeighted: gpaWeighted || "—", gpaUnweighted: gpaUnweighted || "—",
      gpaByYear: Object.fromEntries(GPA_YEARS.map(([y]) => [y, String(draft.gpaByYear[y] || "").trim() || "—"])),
    } : {}),
    ...(has("scores") ? { sat: sat || "—", satNote: draft.satNote } : {}),
    ...(has("honors") ? { awards: draft.honors.length } : {}),
  };
  const testing = {
    ...(has("scores") ? { sat: sat || "—", satNote: draft.satNote, act: act || "—" } : {}),
    ...(has("aps") ? { aps: draft.aps.map((ap) => ({ ...ap, score: String(ap.score) })) } : {}),
  };
  const profile = {
    ...(has("applicant") ? { intended: draft.intended, switchTo: draft.switchTo, pathNote: draft.pathNote, hs: draft.hs, gradYear, location: draft.location, counselor: draft.counselor, residency: draft.residency } : {}),
    ...(Object.keys(testing).length ? { testing } : {}),
    ...(has("coursework") || has("college") || has("transcript") ? { coursework: {
      ...(has("coursework") ? Object.fromEntries(Object.entries(draft.coursework).map(([key, value]) => [key, value.split("\n").map((course) => course.trim()).filter(Boolean)])) : {}),
      ...(has("transcript") ? { gpaMethod: draft.gpaMethod } : {}),
      ...(has("transcript") ? { transcript: draft.transcript.map((c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, String(v || "").trim()]).filter(([k, v]) => v && !(k === "level" && v === "regular")))) } : {}),
      ...(has("college") ? { dualEnrollment: draft.dual.map((c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, String(v || "").trim()]).filter(([, v]) => v))) } : {}),
    } } : {}),
    ...(has("activities") ? { activities: draft.activities.map((activity, index) => ({ ...activity, rank: index + 1 })) } : {}),
    ...(has("honors") ? { honors: draft.honors } : {}),
  };
  return {
    ...(Object.keys(applicant).length ? { applicant } : {}),
    ...(Object.keys(profile).length ? { profile } : {}),
    ...(typeof baseRevision === "number" ? { baseRevision } : {}),
  };
}

function EditButton({ section, label, onEdit, disabled }) {
  return <Button variant="secondary" size="sm" aria-label={`Edit ${label}`} disabled={disabled} onClick={() => onEdit(section)}>Edit</Button>;
}

function Profile({ data, onAsk, onWorkspaceChange, onRevisit }) {
  const p = data.profile;
  const a = data.applicant;
  const topHonors = p.honors.filter((h) => h.top).length;
  // null when reading; otherwise the section being edited ("all" for the whole profile).
  const [editing, setEditing] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [saved, setSaved] = React.useState("");
  const [draft, setDraft] = React.useState(null);
  const [baseRevision, setBaseRevision] = React.useState(undefined);
  const editorRef = React.useRef(null);
  const groups = editing ? SECTION_GROUPS[editing] : [];
  const shows = (g) => groups.includes(g);

  React.useEffect(() => {
    if (editing && editorRef.current && editorRef.current.scrollIntoView) editorRef.current.scrollIntoView({ block: "start" });
  }, [editing]);

  const startEdit = (section) => {
    setDraft({
      name: a.name || "",
      cycle: a.cycle || "",
      year: a.year || "",
      gpaWeighted: blankStat(a.gpaWeighted),
      gpaUnweighted: blankStat(a.gpaUnweighted),
      gpaByYear: { ...(a.gpaByYear || {}) },
      sat: blankStat(p.testing.sat),
      act: blankStat(p.testing.act),
      satNote: p.testing.satNote || "",
      intended: p.intended || "",
      switchTo: p.switchTo || "",
      pathNote: p.pathNote || "",
      hs: p.hs || "",
      gradYear: p.gradYear || "",
      location: p.location || "",
      counselor: p.counselor || "",
      residency: p.residency || "",
      activities: p.activities.map((activity) => ({ ...activity })),
      honors: p.honors.map((honor) => ({ ...honor })),
      aps: p.testing.aps.map((ap) => ({ ...ap })),
      coursework: Object.fromEntries(["honors", "aps", "senior"].map((key) => [key, (p.coursework[key] || []).join("\n")])),
      dual: (p.coursework.dualEnrollment || []).map((c) => ({ course: "", college: "", term: "", grade: "", units: "", ...c })),
      transcript: (p.coursework.transcript || []).map((c) => ({ course: "", year: "9", term: "", level: "regular", grade: "", ...c })),
      gpaMethod: p.coursework.gpaMethod || "plus_minus",
    });
    setBaseRevision(data.revision);
    setErr("");
    setSaved("");
    setEditing(section);
  };

  const save = async () => {
    setBusy(true);
    setErr("");
    setSaved("");
    try {
      const checked = checkDraft(draft, groups);
      const ws = await window.cfApi.patch(sectionPatch(draft, groups, checked, baseRevision));
      if (onWorkspaceChange) onWorkspaceChange(ws);
      setSaved(SECTION_SAVED[editing] || "Saved.");
      setEditing(null);
    } catch (e) {
      if (e && e.status === 409 && e.data) {
        // Show the newer profile below and keep the student's edits in the form.
        if (onWorkspaceChange) onWorkspaceChange(e.data);
        setBaseRevision(e.data.revision);
        setErr("Your profile changed while you were editing. The latest version is shown below and your edits are still here. Check them, then save again.");
      } else {
        setErr(e.message || "Save failed");
      }
    }
    setBusy(false);
  };

  const updateItem = (key, index, field, value) => setDraft((d) => ({ ...d, [key]: d[key].map((item, i) => i === index ? { ...item, [field]: value } : item) }));
  const removeItem = (key, index) => setDraft((d) => ({ ...d, [key]: d[key].filter((_, i) => i !== index) }));
  const moveActivity = (index, direction) => setDraft((d) => {
    const activities = [...d.activities];
    [activities[index], activities[index + direction]] = [activities[index + direction], activities[index]];
    return { ...d, activities };
  });
  const testOptional = draft ? TEST_OPTIONAL.test(draft.satNote) : false;

  return (
    <div className="cf-page">
      <header className="cf-page-header">
        <div>
          <h1 className="cf-page-title">Your profile</h1>
          <p className="cf-page-lede">
            Transcript, testing, coursework, activities, and honors. Edit directly or ask the copilot. Activities follow Common App limits: up to {MAX_ACT} slots, {DESC_LIMIT}-character descriptions; up to {MAX_HON} honors.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {!editing && onRevisit ? <Button variant="secondary" size="sm" onClick={onRevisit}>Change my major or plan</Button> : null}
          {!editing ? (
            <Button variant="secondary" size="sm" onClick={() => startEdit("all")}>Edit profile</Button>
          ) : (
            <>
              <Button variant="secondary" size="sm" onClick={() => setEditing(null)} disabled={busy}>Cancel</Button>
              <Button size="sm" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
            </>
          )}
          <Button variant="secondary" size="sm" onClick={onAsk}>Copilot ✱</Button>
        </div>
      </header>

      {err ? <div role="alert" style={{ marginBottom: 16, padding: 12, borderRadius: "var(--radius-md)", background: "color-mix(in srgb, var(--error) 12%, transparent)", color: "var(--error)", fontSize: 13 }}>{err}</div> : null}
      <div role="status" aria-live="polite" style={{ fontSize: 13, color: "var(--success)", marginBottom: saved ? 16 : 0 }}>{saved}</div>

      {editing && draft ? (
        <div ref={editorRef} style={{ display: "grid", gap: 16, marginBottom: 28, scrollMarginTop: 16 }}>
          {shows("gpa") || shows("scores") ? <Panel title={shows("gpa") ? "Grades & test scores" : "Test scores"}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 12 }}>
              {shows("gpa") ? <>
                <Input label="GPA weighted" inputMode="decimal" placeholder="4.25" hint="Optional · 0–6 scale" value={draft.gpaWeighted} onChange={(v) => setDraft((d) => ({ ...d, gpaWeighted: v }))} />
                <Input label="GPA unweighted" inputMode="decimal" placeholder="3.80" hint="Optional · 0–4 scale" value={draft.gpaUnweighted} onChange={(v) => setDraft((d) => ({ ...d, gpaUnweighted: v }))} />
                {GPA_YEARS.map(([y, label]) => (
                  <Input key={y} label={`${label} GPA`} inputMode="decimal" placeholder={y === "12" ? "if you have it" : "3.70"} hint="Unweighted · sets your grade trend"
                    value={draft.gpaByYear[y] || ""} onChange={(v) => setDraft((d) => ({ ...d, gpaByYear: { ...d.gpaByYear, [y]: v } }))} />
                ))}
              </> : null}
              <Input label="SAT" inputMode="numeric" placeholder="1400" hint="Optional · Whole number, 400–1600" value={draft.sat} onChange={(v) => setDraft((d) => ({ ...d, sat: v }))} />
              <Input label="ACT" inputMode="numeric" placeholder="31" hint="Optional · Whole number, 1–36" value={draft.act} onChange={(v) => setDraft((d) => ({ ...d, act: v }))} />
              <Input label="SAT note" value={draft.satNote} onChange={(v) => setDraft((d) => ({ ...d, satNote: v }))} />
            </div>
            <label style={{ display: "block", marginTop: 12, fontSize: 13, color: "var(--body)" }}><input type="checkbox" checked={testOptional} onChange={(e) => setDraft((d) => ({ ...d, satNote: withTestOptional(d.satNote, e.target.checked) }))} /> I'm applying test optional and not sending scores</label>
          </Panel> : null}
          {shows("applicant") ? <Panel title="Applicant">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 12 }}>
              <Input label="Name" value={draft.name} onChange={(v) => setDraft((d) => ({ ...d, name: v }))} />
              <Input label="Cycle" value={draft.cycle} onChange={(v) => setDraft((d) => ({ ...d, cycle: v }))} placeholder="Fall 2027" />
              <Input label="Year label" value={draft.year} onChange={(v) => setDraft((d) => ({ ...d, year: v }))} />
              <Input label="Intended major" value={draft.intended} onChange={(v) => setDraft((d) => ({ ...d, intended: v }))} />
              <Input label="Might switch to" hint="Optional · Majors you plan to move into" value={draft.switchTo} onChange={(v) => setDraft((d) => ({ ...d, switchTo: v }))} />
              <Input label="Why switch" hint="Optional · Used on your Decision board" value={draft.pathNote} onChange={(v) => setDraft((d) => ({ ...d, pathNote: v }))} />
              <Input label="High school" value={draft.hs} onChange={(v) => setDraft((d) => ({ ...d, hs: v }))} />
              <Input label="Grad year" inputMode="numeric" placeholder="2027" hint="Optional · Four digits, 1900–2100" value={String(draft.gradYear)} onChange={(v) => setDraft((d) => ({ ...d, gradYear: v }))} />
              <Input label="Location" value={draft.location} onChange={(v) => setDraft((d) => ({ ...d, location: v }))} />
              <Input label="Counselor" value={draft.counselor} onChange={(v) => setDraft((d) => ({ ...d, counselor: v }))} />
              <Input label="Residency" placeholder="CA" hint="Optional · Two-letter state code" value={draft.residency} onChange={(v) => setDraft((d) => ({ ...d, residency: v }))} />
            </div>
          </Panel> : null}
          {shows("activities") ? <Panel title={`Activities · ${draft.activities.length}/${MAX_ACT}`}>
            <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--muted)" }}>Start with what matters most to you. Use the arrows to set your application order.</p>
            <div style={{ display: "grid", gap: 16 }}>
              {draft.activities.map((activity, index) => <EditorItem key={index} title={`Activity ${index + 1}`} onRemove={() => removeItem("activities", index)} actions={<>
                <Button size="sm" variant="secondary" disabled={index === 0} onClick={() => moveActivity(index, -1)}>Move up</Button>
                <Button size="sm" variant="secondary" disabled={index === draft.activities.length - 1} onClick={() => moveActivity(index, 1)}>Move down</Button>
              </>}>
                <div style={editorGrid}>
                  {[["name", "Activity name"], ["type", "Activity type"], ["org", "Organization"], ["role", "Your role"], ["years", "Grades / years participated"]].map(([key, label]) => <Input key={key} label={label} value={activity[key]} onChange={(value) => updateItem("activities", index, key, value)} />)}
                  <Input label="Hours per week" type="number" min="0" max="168" step="any" value={activity.hpw} onChange={(value) => updateItem("activities", index, "hpw", value)} />
                  <Input label="Weeks per year" type="number" min="0" max="52" step="any" value={activity.wpy} onChange={(value) => updateItem("activities", index, "wpy", value)} />
                </div>
                <TextInput label="Short description" value={activity.desc} onChange={(value) => updateItem("activities", index, "desc", value)} hint={`${(activity.desc || "").length}/${DESC_LIMIT} characters for Common App`} />
                <TextInput label="Additional accomplishments" value={(activity.bullets || []).join("\n")} onChange={(value) => updateItem("activities", index, "bullets", value.split("\n"))} hint="One accomplishment per line. Keep details here while refining your short description." />
                <label style={{ fontSize: 13, color: "var(--body)" }}><input type="checkbox" checked={!!activity.college} onChange={(e) => updateItem("activities", index, "college", e.target.checked)} /> I plan to continue this in college</label>
              </EditorItem>)}
              <div><Button size="sm" variant="secondary" disabled={draft.activities.length >= MAX_ACT} onClick={() => setDraft((d) => ({ ...d, activities: [...d.activities, { name: "", type: "", role: "", desc: "", bullets: [] }] }))}>+ Add activity</Button></div>
            </div>
          </Panel> : null}
          {shows("honors") ? <Panel title={`Honors & awards · ${draft.honors.length}/${MAX_HON}`}>
            <div style={{ display: "grid", gap: 16 }}>
              {draft.honors.map((honor, index) => <EditorItem key={index} title={`Honor ${index + 1}`} onRemove={() => removeItem("honors", index)}>
                <div style={editorGrid}>
                  <Input label="Award or honor title" value={honor.title} onChange={(value) => updateItem("honors", index, "title", value)} />
                  <Input label="Recognition level" placeholder="School, regional, state, national…" value={honor.level} onChange={(value) => updateItem("honors", index, "level", value)} />
                  <Input label="Year / grade received" value={honor.year} onChange={(value) => updateItem("honors", index, "year", value)} />
                </div>
                <label style={{ fontSize: 13, color: "var(--body)" }}><input type="checkbox" checked={!!honor.top} onChange={(e) => updateItem("honors", index, "top", e.target.checked)} /> Highlight this honor</label>
              </EditorItem>)}
              <div><Button size="sm" variant="secondary" disabled={draft.honors.length >= MAX_HON} onClick={() => setDraft((d) => ({ ...d, honors: [...d.honors, { title: "", level: "", year: "", top: false }] }))}>+ Add honor</Button></div>
            </div>
          </Panel> : null}
          {shows("aps") ? <Panel title="AP exam scores">
            <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--muted)" }}>Add completed exams here. Put planned AP classes in coursework below.</p>
            <div style={{ display: "grid", gap: 16 }}>
              {draft.aps.map((ap, index) => <EditorItem key={index} title={`AP exam ${index + 1}`} onRemove={() => removeItem("aps", index)}>
                <div style={editorGrid}>
                  <Input label="AP course" value={ap.course} onChange={(value) => updateItem("aps", index, "course", value)} placeholder="Calculus AB" />
                  <Input label="Score (1–5)" type="number" min="1" max="5" step="1" value={ap.score} onChange={(value) => updateItem("aps", index, "score", value)} />
                </div>
              </EditorItem>)}
              <div><Button size="sm" variant="secondary" onClick={() => setDraft((d) => ({ ...d, aps: [...d.aps, { course: "", score: "" }] }))}>+ Add AP score</Button></div>
            </div>
          </Panel> : null}
          {shows("transcript") ? <Panel title="Transcript">
            <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--muted)" }}>Every high school class with its grade, as your transcript shows it. Use one row per class per term when your school grades by semester. Leave the grade blank while a class is in progress.</p>
            <div style={{ maxWidth: 360, marginBottom: 16 }}>
              <Choice label="How your school's GPA counts + and −" value={draft.gpaMethod} onChange={(value) => setDraft((d) => ({ ...d, gpaMethod: value }))} options={GPA_METHODS} />
            </div>
            <div style={{ display: "grid", gap: 16 }}>
              {draft.transcript.map((c, index) => <EditorItem key={index} title={`Class ${index + 1}`} onRemove={() => removeItem("transcript", index)}>
                <div style={transcriptGrid}>
                  <Input label="Class" value={c.course} onChange={(value) => updateItem("transcript", index, "course", value)} placeholder="AP Calculus BC" />
                  <Choice label="Year" value={c.year} onChange={(value) => updateItem("transcript", index, "year", value)} options={GPA_YEARS} />
                  <Choice label="Level" value={c.level || "regular"} onChange={(value) => updateItem("transcript", index, "level", value)} options={HS_LEVELS} />
                  <Input label="Term" value={c.term} onChange={(value) => updateItem("transcript", index, "term", value)} placeholder="Fall, Semester 1" />
                  <Input label="Grade" value={c.grade} onChange={(value) => updateItem("transcript", index, "grade", value)} placeholder="A-, 93" />
                </div>
              </EditorItem>)}
              <div><Button size="sm" variant="secondary" disabled={draft.transcript.length >= MAX_HS_COURSES} onClick={() => setDraft((d) => ({ ...d, transcript: [...d.transcript, { course: "", year: (d.transcript[d.transcript.length - 1] || {}).year || "9", term: "", level: "regular", grade: "" }] }))}>+ Add class</Button></div>
            </div>
          </Panel> : null}
          {shows("college") ? <Panel title="College courses (dual enrollment)">
            <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--muted)" }}>Classes you took at a college during high school, as your college transcript shows them. Leave the grade blank while a class is in progress. These stay out of your high school GPA.</p>
            <div style={{ display: "grid", gap: 16 }}>
              {draft.dual.map((c, index) => <EditorItem key={index} title={`College course ${index + 1}`} onRemove={() => removeItem("dual", index)}>
                <div style={editorGrid}>
                  <Input label="Course" value={c.course} onChange={(value) => updateItem("dual", index, "course", value)} placeholder="MATH 1A Calculus" />
                  <Input label="College" value={c.college} onChange={(value) => updateItem("dual", index, "college", value)} placeholder="Foothill College" />
                  <Input label="Term" value={c.term} onChange={(value) => updateItem("dual", index, "term", value)} placeholder="Fall 2025" />
                  <Input label="Grade" value={c.grade} onChange={(value) => updateItem("dual", index, "grade", value)} placeholder="A, B+, P" />
                  <Input label="Units" inputMode="decimal" value={c.units} onChange={(value) => updateItem("dual", index, "units", value)} placeholder="5" />
                </div>
              </EditorItem>)}
              <div><Button size="sm" variant="secondary" disabled={draft.dual.length >= 40} onClick={() => setDraft((d) => ({ ...d, dual: [...d.dual, { course: "", college: (d.dual[d.dual.length - 1] || {}).college || "", term: "", grade: "", units: "" }] }))}>+ Add college course</Button></div>
            </div>
          </Panel> : null}
          {shows("coursework") ? <Panel title="Coursework">
            <div style={editorGrid}>
              {[["honors", "Honors courses"], ["aps", "AP courses"], ["senior", "Senior year courses (planned)"]].map(([key, label]) => <TextInput key={key} label={label} value={draft.coursework[key]} hint="One course per line" onChange={(value) => setDraft((d) => ({ ...d, coursework: { ...d.coursework, [key]: value } }))} />)}
            </div>
          </Panel> : null}
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <Button onClick={save} disabled={busy}>{busy ? "Saving…" : editing === "all" ? "Save profile" : "Save section"}</Button>
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={busy}>Cancel</Button>
            {err ? <span role="alert" style={{ color: "var(--error)", fontSize: 13 }}>{err}</span> : <span style={{ color: "var(--muted)", fontSize: 13 }}>Only the fields shown here are saved.</span>}
          </div>
        </div>
      ) : null}

      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
        <EditButton section="academics" label="grades and test scores" onEdit={startEdit} disabled={busy || !!editing} />
      </div>
      <section className="cf-grid-4 cf-profile-stats cf-nums" style={{ marginBottom: 24 }}>
        {data.applicant.gpaWeighted || !data.applicant.gpaUnweighted
          ? <StatCard label="Weighted GPA" value={data.applicant.gpaWeighted || "—"} hint={`${data.applicant.gpaUnweighted || "—"} unweighted`} />
          : <StatCard label="Unweighted GPA" value={data.applicant.gpaUnweighted} hint="no weighted GPA on file" />}
        <StatCard label="SAT" value={p.testing.sat || "—"} hint={[blankStat(p.testing.act) ? `ACT ${p.testing.act}` : "", p.testing.satNote || (blankStat(p.testing.act) ? "" : "from testing")].filter(Boolean).join(" · ")} variant="cream" />
        <StatCard label="AP exams" value={String(p.testing.aps.length)} hint={p.testing.aps.length ? p.testing.aps.map((x) => x.score).join(" · ") : "none yet"} />
        <StatCard label="Honors" value={String(p.honors.length)} hint={`${topHonors} top · max ${MAX_HON} on the Common App`} />
      </section>
      {GPA_YEARS.some(([y]) => (data.applicant.gpaByYear || {})[y]) ? (
        <p className="cf-help cf-nums" style={{ margin: "-12px 0 24px", color: "var(--body)" }}>
          Unweighted by year: {GPA_YEARS.filter(([y]) => (data.applicant.gpaByYear || {})[y]).map(([y, label]) => `${label.replace(" grade", "")} ${data.applicant.gpaByYear[y]}`).join(" · ")}
          {data.applicant.gpaTrend ? ` · ${{ up: "trending up", steady: "steady", down: "trending down" }[data.applicant.gpaTrend]}` : ""}
          {data.applicant.gpaRecent ? ` · 10th–11th ${data.applicant.gpaRecent}` : ""}
        </p>
      ) : null}

      <div style={{ marginBottom: 16 }}>
        <Transcript list={p.coursework.transcript || []} method={p.coursework.gpaMethod} action={<EditButton section="transcript" label="transcript" onEdit={startEdit} disabled={busy || !!editing} />} />
      </div>

      <div className="cf-grid-profile">
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Panel title={`Activities (${p.activities.length}/${MAX_ACT})`} action={<div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}><Badge variant="cream" uppercase>Common App order</Badge><EditButton section="activities" label="activities" onEdit={startEdit} disabled={busy || !!editing} /></div>}>
            {p.activities.length === 0 ? (
              <div className="cf-empty-soft" style={{ border: "none", background: "transparent", padding: 0 }}>No activities yet — upload a resume or use Edit / copilot.</div>
            ) : p.activities.map((act) => <ActivityRow key={act.rank + act.name} a={act} />)}
          </Panel>

          <Panel title={`Honors & awards (${p.honors.length}/${MAX_HON})`} action={<EditButton section="honors" label="honors" onEdit={startEdit} disabled={busy || !!editing} />}>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {p.honors.length === 0 ? (
                <div className="cf-empty-soft" style={{ border: "none", background: "transparent", padding: 0 }}>No honors yet.</div>
              ) : p.honors.map((h, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "10px 12px", borderRadius: "var(--radius-md)", border: "1px solid var(--hairline)", background: h.top ? "color-mix(in srgb, var(--coral) 4%, transparent)" : "var(--canvas)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    <span style={{ color: h.top ? "var(--accent-amber)" : "var(--hairline)", flexShrink: 0 }}>★</span>
                    <span style={{ fontSize: 14, color: "var(--ink)" }}>{h.title}</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
                    <span className="cf-nums" style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--muted)" }}>{h.year}</span>
                    <VerdictBadge tone={LEVEL_TONE[h.level] || "neutral"}>{h.level}</VerdictBadge>
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <CollegeCourses list={p.coursework.dualEnrollment || []} action={<EditButton section="college" label="college courses" onEdit={startEdit} disabled={busy || !!editing} />} />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Panel title="Applicant" action={<EditButton section="applicant" label="applicant details" onEdit={startEdit} disabled={busy || !!editing} />}>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <Field label="Intended major" value={p.intended} />
              {p.switchTo ? <Field label="Might switch to" value={p.switchTo} /> : null}
              <Field label="High school" value={hsLabel(p)} />
              <Field label="Location" value={p.location} />
              <Field label="Counselor" value={p.counselor} />
              <Field label="Residency" value={p.residency} />
            </div>
          </Panel>

          <Panel title="Testing" action={<EditButton section="testing" label="testing" onEdit={startEdit} disabled={busy || !!editing} />}>
            {blankStat(p.testing.sat) || blankStat(p.testing.act) ? (
              <div className="cf-nums" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                {blankStat(p.testing.sat) ? <Tile label="SAT" value={p.testing.sat} /> : null}
                {blankStat(p.testing.act) ? <Tile label="ACT" value={p.testing.act} /> : null}
              </div>
            ) : null}
            {p.testing.aps.length === 0 ? (
              <div className="cf-empty-soft" style={{ border: "none", background: "transparent", padding: 0 }}>No AP scores yet.</div>
            ) : (
              <div className="cf-nums" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {p.testing.aps.map((ap, i) => <Tile key={i} label={ap.course} value={ap.score} />)}
              </div>
            )}
          </Panel>

          <Panel title="Coursework" action={<EditButton section="coursework" label="coursework" onEdit={startEdit} disabled={busy || !!editing} />}>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {[["Honors", p.coursework.honors], ["AP", p.coursework.aps], ["Senior (planned)", p.coursework.senior]].map(([label, list]) => (
                <div key={label}>
                  <div style={{ fontSize: 11, fontWeight: 500, textTransform: "uppercase", letterSpacing: "1.2px", color: "var(--muted)", marginBottom: 6 }}>{label}</div>
                  {(list || []).length === 0 ? (
                    <div style={{ fontSize: 13, color: "var(--muted-soft)" }}>—</div>
                  ) : (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {(list || []).map((c) => <span key={c} style={{ fontSize: 12.5, padding: "3px 9px", background: "var(--surface-card)", borderRadius: "var(--radius-xs)", color: "var(--ink)" }}>{c}</span>)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

/** Dual-enrollment courses with a unit-weighted college GPA, kept apart from the high school GPA. */
function CollegeCourses({ list, action }) {
  const gpa = collegeGpa(list);
  const units = list.reduce((n, c) => n + (parseFloat(c.units || "") || 0), 0);
  return (
    <Panel title="College courses" action={action}>
      {list.length === 0 ? (
        <div className="cf-empty-soft" style={{ border: "none", background: "transparent", padding: 0 }}>Taking classes at a community college or university during high school (dual enrollment)? Add them with Edit, or upload your college transcript and ask the copilot to read it.</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="cf-nums" style={{ fontSize: 12.5, color: "var(--muted)" }}>
            {list.length} course{list.length === 1 ? "" : "s"}{units ? ` · ${Math.round(units * 10) / 10} units` : ""}{gpa ? ` · college GPA ${gpa}` : ""}
          </div>
          {list.map((c, i) => (
            <div key={i} style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, padding: "8px 0", borderTop: i ? "1px solid var(--hairline)" : "none" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, color: "var(--ink)" }}>{c.course}</div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>{[c.college, c.term].filter(Boolean).join(" · ")}</div>
              </div>
              <div className="cf-nums" style={{ fontFamily: "var(--font-mono)", fontSize: 12.5, color: c.grade ? "var(--ink)" : "var(--muted)", flexShrink: 0 }}>
                {c.grade || "in progress"}{c.units ? ` · ${c.units} units` : ""}
              </div>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
/** High school classes by year, with the unweighted GPA Forge works out from their grades. */
function Transcript({ list, method, action }) {
  const gpa = hsGpa(list, method);
  const counts = Object.entries(HS_LEVEL_TAG).map(([k, label]) => [label, list.filter((c) => c.level === k).length]).filter(([, n]) => n);
  const years = GPA_YEARS.map(([y, label]) => [y, label, list.filter((c) => c.year === y)]).filter(([, , cs]) => cs.length);
  return (
    <Panel title="Transcript" action={action}>
      {list.length === 0 ? (
        <div className="cf-empty-soft" style={{ border: "none", background: "transparent", padding: 0 }}>Add your high school classes and grades with Edit, or upload your transcript and ask the copilot to read it. The copilot and your chance estimates use them.</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="cf-nums" style={{ fontSize: 12.5, color: "var(--muted)" }}>
            {list.length} class{list.length === 1 ? "" : "es"}{counts.map(([label, n]) => ` · ${n} ${label}`).join("")}{gpa ? ` · ${gpa} unweighted from these grades${method === "letter_only" ? ", whole letters (A- = 4.0)" : ""}` : ""}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: "20px 24px", alignItems: "start" }}>
            {years.map(([y, label, cs]) => {
              const yearGpa = hsGpa(cs, method);
              return (
                <div key={y}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 11, fontWeight: 500, textTransform: "uppercase", letterSpacing: "1.2px", color: "var(--muted)", paddingBottom: 6, borderBottom: "1px solid var(--hairline)" }}>
                    <span>{label}</span>{yearGpa ? <span className="cf-nums" style={{ fontFamily: "var(--font-mono)" }}>{yearGpa}</span> : null}
                  </div>
                  {cs.map((c, i) => {
                    // "AP Calculus BC" already says AP; tag the level only when the name doesn't.
                    const tag = HS_LEVEL_TAG[c.level] && !c.course.toLowerCase().includes(HS_LEVEL_TAG[c.level].toLowerCase()) ? HS_LEVEL_TAG[c.level] : "";
                    return (
                    <div key={i} style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, padding: "6px 0", borderTop: i ? "1px solid var(--hairline)" : "none" }}>
                      <div style={{ minWidth: 0, fontSize: 13.5, color: "var(--ink)" }}>
                        {c.course}
                        {tag || c.term ? <span style={{ fontSize: 12, color: "var(--muted)" }}>{" · " + [tag, c.term].filter(Boolean).join(" · ")}</span> : null}
                      </div>
                      <div className="cf-nums" style={{ fontFamily: "var(--font-mono)", fontSize: 12.5, color: c.grade ? "var(--ink)" : "var(--muted)", flexShrink: 0 }}>{c.grade || "in progress"}</div>
                    </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Panel>
  );
}
window.Profile = Profile;
