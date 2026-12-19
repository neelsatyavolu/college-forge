// Unique names — hub Babel scripts share one global scope, so plain `Field` /
// `Input` would be clobbered by Profile.jsx (read-only Field + local Input).
const {
  Button: OnboardButton,
  Input: OnboardInput,
  Badge: OnboardBadge,
} = window.CollegeForgeDesignSystem_e95e63;

// welcome → Files (optional) → You → Academics → Fit → Story → List prefs → Build (AI is optional there)
const STEPS = [
  { id: "welcome", label: "Welcome" },
  { id: "files", label: "Files" },
  { id: "identity", label: "You" },
  { id: "academics", label: "Academics" },
  { id: "fit", label: "Fit" },
  { id: "story", label: "Story" },
  { id: "prefs", label: "List" },
  { id: "build", label: "Build" },
];

const AMBITION_OPTIONS = [
  { id: "ambitious", title: "Ambitious", blurb: "More reaches, and schools with lower odds can make the list." },
  { id: "balanced", title: "Just right", blurb: "Mostly targets, with some reaches and likely schools." },
  { id: "conservative", title: "Conservative", blurb: "More likely schools and fewer long shots." },
];

// Same reach and target shares as SHARES in lib/college-recommendations.ts (a test checks they match).
const LIST_SHARES = { ambitious: [0.4, 0.35], balanced: [0.28, 0.42], conservative: [0.15, 0.4] };
const DEFAULT_APP_COUNT = 12;

/** "About 3 reach / 5 target / 4 likely" for an ambition and application count, as the list builder splits it. */
function listMixText(ambition, appCount) {
  const count = typeof appCount === "number" ? appCount : DEFAULT_APP_COUNT;
  const [reachShare, targetShare] = LIST_SHARES[ambition] || LIST_SHARES.balanced;
  const reach = Math.round(count * reachShare);
  const target = Math.round(count * targetShare);
  return `About ${reach} reach / ${target} target / ${count - reach - target} likely`;
}

const SETTING_OPTIONS = [
  { id: "urban", label: "Urban" },
  { id: "suburban", label: "Suburban" },
  { id: "rural", label: "Rural" },
  { id: "college-town", label: "College town" },
];

const STATE_OPTIONS = [
  ["AL", "Alabama"], ["AK", "Alaska"], ["AZ", "Arizona"], ["AR", "Arkansas"], ["CA", "California"], ["CO", "Colorado"],
  ["CT", "Connecticut"], ["DE", "Delaware"], ["DC", "District of Columbia"], ["FL", "Florida"], ["GA", "Georgia"],
  ["HI", "Hawaii"], ["ID", "Idaho"], ["IL", "Illinois"], ["IN", "Indiana"], ["IA", "Iowa"], ["KS", "Kansas"],
  ["KY", "Kentucky"], ["LA", "Louisiana"], ["ME", "Maine"], ["MD", "Maryland"], ["MA", "Massachusetts"],
  ["MI", "Michigan"], ["MN", "Minnesota"], ["MS", "Mississippi"], ["MO", "Missouri"], ["MT", "Montana"],
  ["NE", "Nebraska"], ["NV", "Nevada"], ["NH", "New Hampshire"], ["NJ", "New Jersey"], ["NM", "New Mexico"],
  ["NY", "New York"], ["NC", "North Carolina"], ["ND", "North Dakota"], ["OH", "Ohio"], ["OK", "Oklahoma"],
  ["OR", "Oregon"], ["PA", "Pennsylvania"], ["RI", "Rhode Island"], ["SC", "South Carolina"], ["SD", "South Dakota"],
  ["TN", "Tennessee"], ["TX", "Texas"], ["UT", "Utah"], ["VT", "Vermont"], ["VA", "Virginia"], ["WA", "Washington"],
  ["WV", "West Virginia"], ["WI", "Wisconsin"], ["WY", "Wyoming"], ["PR", "Puerto Rico"], ["GU", "Guam"],
  ["VI", "U.S. Virgin Islands"], ["AS", "American Samoa"], ["MP", "Northern Mariana Islands"],
];

const BUDGET_OPTIONS = [
  { id: "lt15", label: "Under $15k" },
  { id: "15-30", label: "$15k–30k" },
  { id: "30-50", label: "$30k–50k" },
  { id: "50plus", label: "$50k or more" },
  { id: "unsure", label: "Not sure" },
];

const ED_OPTIONS = [
  { id: "yes", label: "Yes" },
  { id: "maybe", label: "Maybe" },
  { id: "no", label: "No" },
];

const REGION_OPTIONS = [
  { id: "northeast", label: "Northeast" },
  { id: "mid-atlantic", label: "Mid-Atlantic" },
  { id: "south", label: "South" },
  { id: "midwest", label: "Midwest" },
  { id: "west", label: "West" },
  { id: "any", label: "Anywhere" },
];

function present(v) {
  const s = String(v ?? "").trim();
  return Boolean(s) && s !== "—";
}

function countLines(text) {
  return String(text || "")
    .split(/\n/)
    .map((l) => l.trim())
    .filter(Boolean).length;
}

function loadAiPrefs() {
  try {
    return JSON.parse(localStorage.getItem("cf.ai") || "{}") || {};
  } catch (e) {
    return {};
  }
}

// Same rule as isTestOptionalNote in lib/colleges.ts.
function isTestOptionalNote(note) {
  return /test[- ]optional|not (?:submitting|reporting)(?: test)? scores/i.test(note || "");
}

// Wizard progress lives in this browser until the answers are saved, so a reload resumes where it stopped.
function onboardStorageKey(data) {
  return "cf.onboard." + ((data && data.draftStorageKey) || "local");
}

function loadOnboardProgress(data) {
  try {
    const saved = JSON.parse(localStorage.getItem(onboardStorageKey(data)) || "null");
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  } catch (e) {
    return {};
  }
}

function saveOnboardProgress(data, progress) {
  try {
    localStorage.setItem(onboardStorageKey(data), JSON.stringify(progress));
  } catch (e) {}
}

function clearOnboardProgress(data) {
  try {
    localStorage.removeItem(onboardStorageKey(data));
  } catch (e) {}
}

/** Saved fields of the same type as the defaults; anything else in storage is ignored. */
function restoreFields(defaults, saved) {
  if (!saved || typeof saved !== "object") return defaults;
  return Object.fromEntries(Object.entries(defaults).map(([key, value]) => {
    const s = saved[key];
    // Text stays text and lists stay lists; the other fields are numbers, booleans or null ("not chosen").
    const ok = typeof value === "string" ? typeof s === "string"
      : Array.isArray(value) ? Array.isArray(s) && s.every((x) => typeof x === "string")
        : s === null || typeof s === "number" || typeof s === "boolean";
    return [key, s !== undefined && ok ? s : value];
  }));
}

function OnboardFieldLabel({ children, hint, required }) {
  return (
    <label style={{ display: "block", marginBottom: 6 }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: "var(--ink)", letterSpacing: "0.2px" }}>
        {children}
        {required ? <span style={{ color: "var(--coral)", marginLeft: 4 }}>*</span> : null}
      </span>
      {hint ? (
        <span style={{ display: "block", fontSize: 12, color: "var(--muted)", marginTop: 2, fontWeight: 400 }}>
          {hint}
        </span>
      ) : null}
    </label>
  );
}

function OnboardField({ label, hint, required, children }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <OnboardFieldLabel required={required} hint={hint}>{label}</OnboardFieldLabel>
      {children}
    </div>
  );
}

function OnboardTextarea({ value, onChange, placeholder, rows = 6, style = {} }) {
  return (
    <textarea
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      rows={rows}
      className="cf-onboard-textarea"
      style={style}
    />
  );
}

function Chip({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={"cf-onboard-chip" + (active ? " is-active" : "")}
    >
      {children}
    </button>
  );
}

function ChoiceCard({ active, title, blurb, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={"cf-onboard-choice" + (active ? " is-active" : "")}
    >
      <span className="cf-onboard-choice__title">{title}</span>
      <span className="cf-onboard-choice__blurb">{blurb}</span>
    </button>
  );
}

function Progress({ step }) {
  return (
    <nav aria-label="Onboarding progress" className="cf-onboard-progress">
      {STEPS.map((s, i) => {
        const done = i < step;
        const active = i === step;
        return (
          <div key={s.id} className={"cf-onboard-progress__item" + (active ? " is-active" : "") + (done ? " is-done" : "")}>
            <span className="cf-onboard-progress__dot" aria-hidden>{done ? "✓" : i + 1}</span>
            <span className="cf-onboard-progress__label">{s.label}</span>
          </div>
        );
      })}
    </nav>
  );
}

// ── Connect ──────────────────────────────────────────────────────────────
function ConnectStep({ status, onConnected, useAi, onUseAi }) {
  const [flow, setFlow] = React.useState(null);
  const [authUrl, setAuthUrl] = React.useState("");
  const [callback, setCallback] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");

  const connected = status && status.active;
  const activeLabel =
    connected
      ? status.active === "grok"
        ? "Grok"
        : status.active === "codex"
          ? "ChatGPT"
          : "AI"
      : null;

  const start = async (provider) => {
    setErr("");
    setBusy(true);
    setFlow(provider);
    setCallback("");
    try {
      const res = await fetch(`/api/auth/${provider}/start`, {
        method: "POST",
        credentials: "same-origin",
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Could not start sign-in.");
      setAuthUrl(j.authorizeUrl);
      window.open(j.authorizeUrl, "_blank", "noopener");
    } catch (e) {
      setErr(e.message);
      setFlow(null);
    }
    setBusy(false);
  };

  const complete = async () => {
    if (!callback.trim() || !flow) return;
    setErr("");
    setBusy(true);
    try {
      const res = await fetch(`/api/auth/${flow}/complete`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ callback: callback.trim() }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Sign-in failed.");
      setFlow(null);
      setAuthUrl("");
      setCallback("");
      await onConnected();
    } catch (e) {
      setErr(e.message);
    }
    setBusy(false);
  };

  if (connected) {
    return (
      <label style={{ display: "flex", gap: 8, color: "var(--body)", fontSize: 14, lineHeight: 1.5 }}>
        <input type="checkbox" checked={useAi} onChange={(e) => onUseAi(e.target.checked)} />
        <span>
          Use {activeLabel} to sort my story into activities, read my files, and look up deadlines and essay prompts.
          Your list is ready first; the lookups keep running while you use the hub.
        </span>
      </label>
    );
  }

  return (
    <div>
      <h3 style={{ margin: "0 0 6px", fontSize: 16, color: "var(--ink)" }}>
        Enrich with AI (optional)
      </h3>
      <p style={{ margin: "0 0 14px", fontSize: 14, color: "var(--body)", lineHeight: 1.6, maxWidth: 520 }}>
        Your profile and college list are built without AI. Connect Grok or ChatGPT if you want it to read your files,
        tidy your activities and look up each school's deadlines and essay prompts.
      </p>

      {!flow ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 360 }}>
          <OnboardButton size="md" onClick={() => start("grok")} disabled={busy} style={{ justifyContent: "center" }}>
            Connect Grok
          </OnboardButton>
          <OnboardButton size="md" variant="secondary" onClick={() => start("codex")} disabled={busy} style={{ justifyContent: "center" }}>
            Connect ChatGPT
          </OnboardButton>
        </div>
      ) : (
        <div className="cf-onboard-card" style={{ maxWidth: 480 }}>
          <div style={{ fontSize: 13, color: "var(--body)", lineHeight: 1.55, marginBottom: 12 }}>
            Authorizing <strong style={{ color: "var(--ink)" }}>{flow === "grok" ? "Grok" : "ChatGPT"}</strong> in a new tab
            {authUrl ? (
              <>
                {" "}
                (<a href={authUrl} target="_blank" rel="noopener noreferrer">reopen</a>)
              </>
            ) : null}
            :
            <ol style={{ margin: "8px 0 0", paddingLeft: 18 }}>
              <li>Approve the request.</li>
              <li>
                You’ll land on a <strong style={{ color: "var(--ink)" }}>page that fails to load</strong> (localhost). That’s expected.
              </li>
              <li>Copy that page’s full URL and paste it below.</li>
            </ol>
          </div>
          <OnboardInput
            value={callback}
            onChange={(e) => setCallback(e.target.value)}
            placeholder="Paste the localhost URL from the address bar…"
          />
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <OnboardButton size="sm" onClick={complete} disabled={busy || !callback.trim()}>
              Finish sign-in
            </OnboardButton>
            <OnboardButton size="sm" variant="secondary" onClick={() => { setFlow(null); setErr(""); }} disabled={busy}>
              Cancel
            </OnboardButton>
          </div>
        </div>
      )}
      {err ? <p style={{ margin: "14px 0 0", color: "var(--error)", fontSize: 13 }}>{err}</p> : null}
    </div>
  );
}

// ── Story: activities, awards, other ─────────────────────────────────────
function StoryStep({ story, onChange }) {
  const set = (key) => (e) => onChange({ ...story, [key]: e.target.value });
  const actLines = countLines(story.activities);
  const awardLines = countLines(story.awards);

  return (
    <div>
      <h2 className="cf-display" style={{ margin: "0 0 8px", fontSize: 26, color: "var(--ink)" }}>
        Your story
      </h2>
      <p style={{ margin: "0 0 10px", fontSize: 14, color: "var(--body)", lineHeight: 1.65, maxWidth: 560 }}>
        This is the fuel for your hub. Dump <strong style={{ color: "var(--ink)" }}>as much as you want</strong> —
        activities, clubs, sports, jobs, research, volunteering, family responsibilities, summer programs,
        awards, and anything that makes you you. Each line becomes one entry on your profile, and you can edit them later.
      </p>
      <div className="cf-onboard-nudge" role="note">
        More detail → a stronger profile and a smarter college list. Don’t self-edit yet.
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 560, marginTop: 18 }}>
        <OnboardField
          label="Activities & extracurriculars"
          hint="One activity per line. Put the name first, then a dash and the details: role, hours a week, years, what you did. The first 10 lines are saved as activities."
        >
          <OnboardTextarea
            value={story.activities}
            onChange={set("activities")}
            rows={8}
            placeholder={"Examples:\n• Debate captain — 8 hrs/wk, 3 yrs — led team to state semis\n• Robotics lead programmer — 10 hrs/wk — built vision stack for FTC\n• Weekend barista — 12 hrs/wk — managed opening shifts"}
          />
          <div className="cf-onboard-meta">
            {actLines ? `${actLines} line${actLines === 1 ? "" : "s"}` : "Empty — add a few if you can"}
            {story.activities.trim().length ? ` · ${story.activities.trim().length.toLocaleString()} chars` : ""}
          </div>
        </OnboardField>

        <OnboardField
          label="Awards & honors"
          hint="One per line: school, state or national, in academics, arts, sports or service. The first 5 are saved as honors."
        >
          <OnboardTextarea
            value={story.awards}
            onChange={set("awards")}
            rows={5}
            placeholder={"Examples:\n• National Merit Semifinalist (2026)\n• AP Scholar with Distinction\n• Regional science fair — 1st, engineering"}
          />
          <div className="cf-onboard-meta">
            {awardLines ? `${awardLines} line${awardLines === 1 ? "" : "s"}` : "Optional but helpful"}
          </div>
        </OnboardField>

        <OnboardField
          label="Anything else"
          hint="Course load, constraints, family context, intended major story, test plans, goals…"
        >
          <OnboardTextarea
            value={story.other}
            onChange={set("other")}
            rows={5}
            placeholder={"e.g. First-gen, need strong financial aid, love small seminars, planning CS + entrepreneurship…"}
          />
        </OnboardField>
      </div>
    </div>
  );
}

// ── Must-have schools (optional seeds for the AI list) ───────────────────
function MustHaveSchools({ selected, onChange, max = 8 }) {
  const [q, setQ] = React.useState("");
  const [results, setResults] = React.useState([]);
  const [searching, setSearching] = React.useState(false);
  const [error, setError] = React.useState("");
  const [busySlug, setBusySlug] = React.useState(null);

  React.useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/colleges/search?q=${encodeURIComponent(term)}`, {
          credentials: "same-origin",
        });
        const j = await res.json();
        if (cancelled) return;
        if (!res.ok || !j.success) throw new Error(j.error || "Search failed.");
        setResults(j.data || []);
        setError("");
      } catch (e) {
        if (!cancelled) {
          setError(e.message);
          setResults([]);
        }
      }
      if (!cancelled) setSearching(false);
    }, 280);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q]);

  const slugs = new Set(selected.map((c) => c.slug));

  const add = async (c) => {
    if (slugs.has(c.slug) || selected.length >= max) return;
    setBusySlug(c.slug);
    setError("");
    try {
      const { onList, programs, ...college } = c;
      const res = await fetch("/api/workspace/colleges", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ college: { ...college, priority: true } }),
      });
      const j = await res.json();
      if (!res.ok || !j.success) throw new Error(j.error || "Could not add.");
      const list = (j.data && j.data.colleges) || [];
      const added = list.find((x) => x.slug === c.slug) || { ...college, priority: true };
      const next = [...selected.filter((s) => s.slug !== added.slug), added].slice(0, max);
      onChange(next);
      setQ("");
      setResults([]);
    } catch (e) {
      setError(e.message);
    }
    setBusySlug(null);
  };

  const remove = async (c) => {
    setBusySlug(c.slug);
    setError("");
    try {
      const res = await fetch(`/api/workspace/colleges?slug=${encodeURIComponent(c.slug)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const j = await res.json();
      if (!res.ok || !j.success) throw new Error(j.error || "Could not remove.");
      onChange(selected.filter((s) => s.slug !== c.slug));
    } catch (e) {
      setError(e.message);
    }
    setBusySlug(null);
  };

  return (
    <div>
      <OnboardFieldLabel hint="Optional. Recommendations will keep these and fill around them.">
        Must-include schools
      </OnboardFieldLabel>

      {selected.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
          {selected.map((c) => (
            <div key={c.slug} className="cf-onboard-school-row">
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: "var(--ink)" }}>{c.name}</div>
                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                  {[c.location, c.admit ? `${c.admit} admit` : null].filter(Boolean).join(" · ")}
                </div>
              </div>
              <OnboardButton size="sm" variant="secondary" onClick={() => remove(c)} disabled={busySlug === c.slug}>
                Remove
              </OnboardButton>
            </div>
          ))}
        </div>
      ) : null}

      {selected.length < max ? (
        <div>
          <OnboardInput
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search any U.S. college…"
            autoComplete="off"
          />
          {searching ? <div className="cf-onboard-meta" style={{ marginTop: 8 }}>Searching…</div> : null}
          {results.length > 0 ? (
            <ul className="cf-onboard-school-results">
              {results.slice(0, 10).map((c) => {
                const onList = slugs.has(c.slug);
                return (
                  <li key={c.slug}>
                    <button
                      type="button"
                      disabled={onList || busySlug === c.slug || selected.length >= max}
                      onClick={() => add(c)}
                      className="cf-onboard-school-hit"
                    >
                      <span style={{ fontWeight: 600, color: "var(--ink)" }}>{c.name}</span>
                      <span style={{ fontSize: 12, color: "var(--muted)" }}>
                        {onList ? "Added" : [c.location, c.admit].filter(Boolean).join(" · ")}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : q.trim().length >= 2 && !searching ? (
            <div className="cf-onboard-meta" style={{ marginTop: 8 }}>No schools found.</div>
          ) : null}
        </div>
      ) : (
        <p className="cf-onboard-meta" style={{ margin: "8px 0 0" }}>
          Max {max} must-includes — recommendations will fill the rest of your list.
        </p>
      )}
      {error ? <p style={{ margin: "10px 0 0", color: "var(--error)", fontSize: 13 }}>{error}</p> : null}
    </div>
  );
}

const APP_COUNT_OPTIONS = [8, 9, 10, 11, 12, 13, 14, 15];

// ── List preferences ─────────────────────────────────────────────────────
function PrefsStep({ prefs, onChange, mustHave, onMustHaveChange }) {
  const toggleIn = (key, id) => {
    const cur = prefs[key] || [];
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    onChange({ ...prefs, [key]: next });
  };

  const appCount = prefs.appCount; // null = auto (~12)

  return (
    <div>
      <h2 className="cf-display" style={{ margin: "0 0 8px", fontSize: 26, color: "var(--ink)" }}>
        College list preferences
      </h2>
      <p style={{ margin: "0 0 18px", fontSize: 14, color: "var(--body)", lineHeight: 1.6, maxWidth: 560 }}>
        Choose how many applications you want and how the list leans. You can change these later and rebalance the list.
      </p>

      <section style={{ marginBottom: 22 }}>
        <div className="cf-onboard-section-label">Strategy</div>
        <div className="cf-onboard-choice-grid">
          {AMBITION_OPTIONS.map((o) => (
            <ChoiceCard
              key={o.id}
              active={prefs.ambition === o.id}
              title={o.title}
              blurb={`${o.blurb} ${listMixText(o.id, appCount)}.`}
              onClick={() => onChange({ ...prefs, ambition: o.id })}
            />
          ))}
        </div>
      </section>

      <section style={{ marginBottom: 22 }}>
        <div className="cf-onboard-section-label">How many applications?</div>
        <p style={{ margin: "0 0 10px", fontSize: 13, color: "var(--muted)", lineHeight: 1.5, maxWidth: 520 }}>
          Count <strong style={{ color: "var(--ink)", fontWeight: 600 }}>applications</strong>, not campuses.
          All University of California campuses share <strong style={{ color: "var(--ink)", fontWeight: 600 }}>one</strong> UC Application —
          so 9 UCs still count as 1 toward this number.
        </p>
        <div className="cf-onboard-chip-row">
          <Chip
            active={appCount == null}
            onClick={() => onChange({ ...prefs, appCount: null })}
          >
            Auto (≈12)
          </Chip>
          {APP_COUNT_OPTIONS.map((n) => (
            <Chip
              key={n}
              active={appCount === n}
              onClick={() => onChange({ ...prefs, appCount: n })}
            >
              {n}{n === 12 ? " · rec" : ""}
            </Chip>
          ))}
        </div>
      </section>

      <section style={{ marginBottom: 22 }}>
        <div className="cf-onboard-section-label">Campus setting</div>
        <div className="cf-onboard-chip-row">
          {SETTING_OPTIONS.map((o) => (
            <Chip
              key={o.id}
              active={(prefs.settings || []).includes(o.id)}
              onClick={() => toggleIn("settings", o.id)}
            >
              {o.label}
            </Chip>
          ))}
        </div>
      </section>

      <section style={{ marginBottom: 22 }}>
        <div className="cf-onboard-section-label">Regions</div>
        <div className="cf-onboard-chip-row">
          {REGION_OPTIONS.map((o) => (
            <Chip
              key={o.id}
              active={(prefs.regions || []).includes(o.id)}
              onClick={() => {
                if (o.id === "any") {
                  onChange({ ...prefs, regions: ["any"] });
                  return;
                }
                const withoutAny = (prefs.regions || []).filter((r) => r !== "any");
                const next = withoutAny.includes(o.id)
                  ? withoutAny.filter((r) => r !== o.id)
                  : [...withoutAny, o.id];
                onChange({ ...prefs, regions: next });
              }}
            >
              {o.label}
            </Chip>
          ))}
        </div>
      </section>

      <section style={{ marginBottom: 22, maxWidth: 560 }}>
        <MustHaveSchools selected={mustHave} onChange={onMustHaveChange} max={8} />
      </section>

      <section style={{ maxWidth: 560 }}>
        <OnboardField
          label="Other list constraints"
          hint="For example a religious affiliation, public schools only, or distance from home. The automatic list does not read this; the copilot and anyone you share with do."
        >
          <OnboardTextarea
            value={prefs.notes || ""}
            onChange={(e) => onChange({ ...prefs, notes: e.target.value })}
            rows={4}
            placeholder="e.g. Stay within 6 hours of home · Public schools only"
          />
        </OnboardField>
      </section>
    </div>
  );
}

// ── Upload ───────────────────────────────────────────────────────────────
// Posts files to /api/upload; the server extracts text the AI reads with read_upload.
function useFileUpload(onUploaded) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const fileRef = React.useRef(null);

  const upload = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    setError("");
    setBusy(true);
    try {
      const fd = new FormData();
      for (const f of fileList) fd.append("files", f);
      const res = await fetch("/api/upload", { method: "POST", body: fd, credentials: "same-origin" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Upload failed.");
      onUploaded(j.saved || []);
      if (j.errors && j.errors.length) setError(j.errors.join(" · "));
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
    if (fileRef.current) fileRef.current.value = "";
  };

  return { busy, error, fileRef, upload };
}

function TranscriptCard({ transcript, onUploaded }) {
  const { busy, error, fileRef, upload } = useFileUpload(onUploaded);

  return (
    <div className="cf-onboard-card" style={{ maxWidth: 480 }}>
      <h3 style={{ margin: "0 0 4px", fontSize: 15, color: "var(--ink)" }}>Transcript</h3>
      <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--body)", lineHeight: 1.5 }}>
        An unofficial copy is fine. A connected AI reads it for your courses and AP/IB classes.
      </p>
      <input
        ref={fileRef}
        type="file"
        accept=".pdf,.docx,.txt,.md,.markdown"
        style={{ display: "none" }}
        onChange={(e) => upload(e.target.files)}
      />
      <OnboardButton size="md" variant="secondary" disabled={busy} onClick={() => fileRef.current && fileRef.current.click()}>
        {busy ? "Uploading…" : transcript ? "Replace transcript" : "Choose transcript"}
      </OnboardButton>
      <p style={{ margin: "10px 0 0", fontSize: 12, color: "var(--muted)" }}>PDF, DOCX, or text · max 15 MB</p>
      {transcript ? (
        <p style={{ margin: "14px 0 0", fontSize: 13, color: "var(--ink)" }}>
          ✓ {transcript.name}
          {transcript.chars ? <span style={{ color: "var(--muted)" }}> · {transcript.chars.toLocaleString()} chars</span> : null}
        </p>
      ) : null}
      {error ? <p style={{ margin: "10px 0 0", color: "var(--error)", fontSize: 13 }}>{error}</p> : null}
    </div>
  );
}

function DocumentsCard({ uploads, transcript, onUploaded }) {
  const { busy, error, fileRef, upload } = useFileUpload(onUploaded);
  const others = uploads.filter((u) => !transcript || u.name !== transcript.name);

  return (
    <div className="cf-onboard-card" style={{ maxWidth: 480 }}>
      <h3 style={{ margin: "0 0 4px", fontSize: 15, color: "var(--ink)" }}>Resume or activity list</h3>
      <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--body)", lineHeight: 1.5 }}>
        A connected AI reads these for activities and awards. You can paste the same text into the Story step instead.
      </p>
      <input
        ref={fileRef}
        type="file"
        multiple
        accept=".pdf,.docx,.txt,.md,.csv,.json"
        style={{ display: "none" }}
        onChange={(e) => upload(e.target.files)}
      />
      <OnboardButton size="md" variant="secondary" disabled={busy} onClick={() => fileRef.current && fileRef.current.click()}>
        {busy ? "Uploading…" : "Choose files"}
      </OnboardButton>
      <p style={{ margin: "10px 0 0", fontSize: 12, color: "var(--muted)" }}>PDF, DOCX, or text · max 15 MB each</p>
      {others.length > 0 ? (
        <ul style={{ margin: "14px 0 0", padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 6 }}>
          {others.map((u) => (
            <li key={u.name} style={{ fontSize: 13, color: "var(--ink)" }}>
              ✓ {u.name}
              {u.chars ? <span style={{ color: "var(--muted)" }}> · {u.chars.toLocaleString()} chars</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <p style={{ margin: "10px 0 0", color: "var(--error)", fontSize: 13 }}>{error}</p> : null}
    </div>
  );
}

// Optional: files saved to the hub up front, so a connected AI can fill in what the student would otherwise type.
function FilesStep({ transcript, uploads, onTranscript, onUploaded }) {
  return (
    <div>
      <h2 className="cf-display" style={{ margin: "0 0 8px", fontSize: 26, color: "var(--ink)", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span>Skip some typing</span>
        <OnboardBadge variant="cream" uppercase>Optional</OnboardBadge>
      </h2>
      <p style={{ margin: "0 0 16px", fontSize: 14, color: "var(--body)", lineHeight: 1.6, maxWidth: 520 }}>
        Upload a transcript or resume now. Files are saved to your hub either way. If you connect an AI on the last step,
        it reads them and fills in your courses and activities.
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <TranscriptCard transcript={transcript} onUploaded={onTranscript} />
        <DocumentsCard uploads={uploads} transcript={transcript} onUploaded={onUploaded} />
      </div>
    </div>
  );
}

function ambitionLabel(id) {
  return (AMBITION_OPTIONS.find((o) => o.id === id) || {}).title || id || "Just right";
}

function optionLabel(options, id, fallback) {
  return (options.find((o) => o.id === id) || {}).label || fallback;
}

function stateName(code) {
  const hit = STATE_OPTIONS.find(([c]) => c === code);
  return hit ? hit[1] : code;
}

function yesNo(value) {
  return value === true ? "Yes" : value === false ? "No" : "Not sure";
}

// ── Fit: residency and cost, the inputs the list builder uses for in-state and price checks ──
function FitStep({ draft, onDraftChange, prefs, onPrefsChange }) {
  return (
    <div>
      <h2 className="cf-display" style={{ margin: "0 0 8px", fontSize: 26, color: "var(--ink)" }}>
        Where you live and what you can pay
      </h2>
      <p style={{ margin: "0 0 20px", fontSize: 14, color: "var(--body)", lineHeight: 1.6, maxWidth: 560 }}>
        Your state lets the list favor in-state public schools. The budget leaves out likely schools whose average
        net price is above it and marks reaches that cost more. All of these are optional.
      </p>
      <div style={{ maxWidth: 560 }}>
        <OnboardField label="State of residence" hint="Used for in-state tuition at public schools.">
          <select
            aria-label="State of residence"
            value={draft.residency}
            onChange={(e) => onDraftChange({ ...draft, residency: e.target.value })}
            className="cf-onboard-select"
            style={{ display: "block", width: "100%", maxWidth: 320, minHeight: 40, padding: "8px 10px", borderRadius: 8, border: "1px solid var(--hairline)", background: "var(--canvas)", color: "var(--ink)", font: "inherit", fontSize: 14 }}
          >
            <option value="">Outside the U.S. or prefer not to say</option>
            {STATE_OPTIONS.map(([code, name]) => <option key={code} value={code}>{name} ({code})</option>)}
          </select>
        </OnboardField>

        <section style={{ marginBottom: 22 }}>
          <div className="cf-onboard-section-label">Yearly family budget for college</div>
          <p style={{ margin: "0 0 10px", fontSize: 13, color: "var(--muted)", lineHeight: 1.5 }}>
            What your family could pay each year after grants, including housing and food.
          </p>
          <div className="cf-onboard-chip-row">
            {BUDGET_OPTIONS.map((o) => (
              <Chip key={o.id} active={prefs.budget === o.id} onClick={() => onPrefsChange({ ...prefs, budget: prefs.budget === o.id ? "" : o.id })}>
                {o.label}
              </Chip>
            ))}
          </div>
        </section>

        <section style={{ marginBottom: 22 }}>
          <div className="cf-onboard-section-label">Will you apply for need-based aid?</div>
          <div className="cf-onboard-chip-row">
            {[["Yes", true], ["No", false], ["Not sure", null]].map(([label, value]) => (
              <Chip key={label} active={prefs.needAid === value} onClick={() => onPrefsChange({ ...prefs, needAid: value })}>
                {label}
              </Chip>
            ))}
          </div>
        </section>

        <section style={{ marginBottom: 6 }}>
          <div className="cf-onboard-section-label">Would you apply Early Decision?</div>
          <p style={{ margin: "0 0 10px", fontSize: 13, color: "var(--muted)", lineHeight: 1.5 }}>
            Early Decision is binding: if you are admitted, you withdraw your other applications.
          </p>
          <div className="cf-onboard-chip-row">
            {ED_OPTIONS.map((o) => (
              <Chip key={o.id} active={prefs.ed === o.id} onClick={() => onPrefsChange({ ...prefs, ed: prefs.ed === o.id ? "" : o.id })}>
                {o.label}
              </Chip>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

// ── Build / review ───────────────────────────────────────────────────────
function BuildStep({
  draft,
  story,
  prefs,
  mustHave,
  uploads,
  transcript,
  buildStatus,
  buildLog,
}) {
  const row = (label, value) => (
    <div className="cf-onboard-review-row">
      <span>{label}</span>
      <span>{present(value) ? value : "—"}</span>
    </div>
  );

  const actN = countLines(story.activities);
  const awardN = countLines(story.awards);
  const storyBits = [
    story.activities.trim() ? `${actN} activity line${actN === 1 ? "" : "s"}` : null,
    story.awards.trim() ? `${awardN} award line${awardN === 1 ? "" : "s"}` : null,
    story.other.trim() ? "extra notes" : null,
  ].filter(Boolean);

  if (buildStatus === "building" || buildStatus === "done") {
    return (
      <div>
        <h2 className="cf-display" style={{ margin: "0 0 8px", fontSize: 26, color: "var(--ink)" }}>
          {buildStatus === "done" ? "Your hub is ready" : "Building your hub…"}
        </h2>
        <p style={{ margin: "0 0 16px", fontSize: 14, color: "var(--body)", lineHeight: 1.6, maxWidth: 520 }}>
          {buildStatus === "done"
            ? "Profile, activities, and a preliminary college list are in place. You can refine anything with the copilot."
            : "Saving your profile and building your list."}
        </p>
        <div className="cf-onboard-card cf-onboard-build-panel">
          <div className="cf-onboard-build-status">
            {buildStatus === "building" ? (
              <span className="cf-onboard-spinner" aria-hidden />
            ) : (
              <span style={{ color: "var(--success)", fontSize: 18 }} aria-hidden>✓</span>
            )}
            <span>{buildLog || (buildStatus === "done" ? "Done" : "Working…")}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <h2 className="cf-display" style={{ margin: "0 0 8px", fontSize: 26, color: "var(--ink)" }}>
        Review & build
      </h2>
      <p style={{ margin: "0 0 16px", fontSize: 14, color: "var(--body)", lineHeight: 1.6, maxWidth: 560 }}>
        Check your answers, then build. Your profile is saved and a starting list is picked from college data and your
        preferences. Reach, target and likely are estimates, not admission or cost guarantees.
      </p>
      <div className="cf-onboard-card" style={{ maxWidth: 520 }}>
        {row("Name", draft.name)}
        {row("Grad year", draft.gradYear)}
        {row("High school", draft.hs)}
        {row("Intended major", draft.intended)}
        {row("Location", draft.location)}
        {row("GPA (W)", draft.gpaWeighted)}
        {row("GPA (UW)", draft.gpaUnweighted)}
        {row("SAT", draft.testOptional ? "Test optional" : draft.sat)}
        {row("ACT", draft.testOptional ? "Test optional" : draft.act)}
        {row("State", draft.residency ? stateName(draft.residency) : "Not given")}
        {row("Budget", optionLabel(BUDGET_OPTIONS, prefs.budget, "Not given"))}
        {row("Need-based aid", yesNo(prefs.needAid))}
        {row("Early Decision", optionLabel(ED_OPTIONS, prefs.ed, "Not sure"))}
        {row("Transcript", transcript ? transcript.name : "None")}
        {row("Story", storyBits.length ? storyBits.join(" · ") : "None yet")}
        {row("List strategy", ambitionLabel(prefs.ambition))}
        {row(
          "Applications",
          typeof prefs.appCount === "number"
            ? `${prefs.appCount} (UCs count as 1)`
            : "Auto ≈12 (UCs count as 1)"
        )}
        {row(
          "Settings",
          (prefs.settings || []).length
            ? prefs.settings.map((s) => s.replace("-", " ")).join(", ")
            : "Any"
        )}
        {row(
          "Regions",
          (prefs.regions || []).length ? prefs.regions.join(", ") : "Any"
        )}
        {row(
          "Must-include",
          mustHave.length ? mustHave.map((c) => c.short || c.name).join(", ") : "None"
        )}
        {row("List notes", prefs.notes)}
        {row("Uploads", uploads.length ? uploads.map((u) => u.name).join(", ") : "None")}
      </div>
    </div>
  );
}

function buildAiPrompt({ draft, story, prefs, mustHave, uploads, transcript = null }) {
  const satLine = draft.testOptional
    ? "Test optional — not reporting SAT/ACT"
    : `SAT=${draft.sat || "—"} (${draft.satNote || "no section note"}) · ACT=${draft.act || "—"}`;

  const must = mustHave.length
    ? mustHave.map((c) => `- ${c.name}${c.slug ? ` [${c.slug}]` : ""}${c.location ? ` — ${c.location}` : ""}`).join("\n")
    : "(none marked as must-include)";

  const otherUploads = uploads.filter((u) => !transcript || u.name !== transcript.name);
  const uploadLine = otherUploads.length
    ? otherUploads.map((u) => `- ${u.name}`).join("\n")
    : "(none)";

  const transcriptSection = transcript
    ? `## Transcript (read it first with read_upload)
- ${transcript.name}
Save the courses with set_coursework: every class on the transcript with its year (9-12), term, level and grade as transcript, plus honors courses, AP/IB courses, and senior-year courses. College courses taken during high school (dual enrollment, e.g. Foothill College, shown on a college transcript or marked on the high school one) go in dualEnrollment with college, term, grade and units, and stay out of the high school GPA. The GPA and test fields above are what the student entered, so keep them. If the transcript disagrees, point that out in your summary.

`
    : "";

  return `You are completing onboarding for this student. Use your tools to WRITE to the hub — do not only describe what you would do.

## Structured identity (authoritative — save with set_applicant_snapshot + set_profile_identity + set_testing)
- Name: ${draft.name.trim()}
- Grad year: ${draft.gradYear.trim() || "—"}
- Cycle: ${draft.cycle.trim() || (draft.gradYear.trim() ? `Fall ${draft.gradYear.trim()}` : "—")}
- High school: ${draft.hs.trim()}
- Location: ${draft.location.trim() || "—"}
- Intended major: ${draft.intended.trim()}
- State of residence: ${draft.residency || "—"}
- GPA weighted: ${draft.gpaWeighted.trim() || "—"}
- GPA unweighted: ${draft.gpaUnweighted.trim() || "—"}
- ${satLine}

## Freeform activities & extracurriculars (parse into set_activities, Common App order, rank 1…)
${story.activities.trim() || "(none provided — leave activities empty or infer lightly from uploads only)"}

## Freeform awards & honors (parse into set_honors; set awards count on snapshot)
${story.awards.trim() || "(none provided)"}

## Other student notes
${story.other.trim() || "(none)"}

## College list preferences
- Strategy: ${prefs.ambition} (${ambitionLabel(prefs.ambition)})
- Application budget: ${typeof prefs.appCount === "number" ? prefs.appCount : "auto ~12"} applications
- Campus settings: ${(prefs.settings || []).join(", ") || "any"}
- Regions: ${(prefs.regions || []).join(", ") || "any"}
- Yearly family budget: ${optionLabel(BUDGET_OPTIONS, prefs.budget, "not given")}
- Need-based aid: ${yesNo(prefs.needAid)}
- Early Decision: ${optionLabel(ED_OPTIONS, prefs.ed, "not sure")}
- Extra constraints: ${prefs.notes.trim() || "(none)"}

## College recommendations — preserve the data-backed starting list
The server has already selected a preliminary list using the student's academics, preferences, and the Fair College Ranking dataset.
- Call get_college_recommendations to inspect the evidence, profile gaps, cautions, and source links before discussing fit.
- Preserve the seeded list and the student's must-includes. Do not replace evidence-based selections with remembered prestige rankings or arbitrary GPA/admit-rate rules.
- Describe reach, target, and likely as rough screening categories, never admission probabilities or guarantees. Overall admission rates do not establish major-specific or nonresident odds.
- Test-blind schools must not use SAT as a fit signal. Do not convert weighted GPA to unweighted GPA.
- Affordability needs actual aid and residency information. Do not call a school financially safe without a verified affordable cost.
- Use web_search to verify current official deadlines, program information, and essay prompts before adding them. Retain uncertainty when verification is unavailable.
- Count all UC campuses as one application; never invent dates, numerical outcomes, or student facts.

## Must-include schools (already saved)
${must}

${transcriptSection}## Uploads to read with read_upload if relevant
${uploadLine}

## Required tasks (do all)
Issue independent tool calls together in the same turn.
1. set_applicant_snapshot + set_profile_identity + set_testing from the structured fields.
2. Parse activities → set_activities (rank by importance; include role, hours, years, desc when present).
3. Parse awards → set_honors; set awards count on the snapshot.
4. Read the transcript (if listed) and other uploads, then merge the structured data (coursework, more activities, etc.).
5. Review the seeded college list with get_college_recommendations. Keep the list intact.
6. Reply with a short summary of what you saved and any missing information. Deadlines, essay prompts, and milestones are researched in follow-up requests, so skip them here.

Call tools. Empty fields are better than invented numbers.`;
}

// Wizard answers as last saved in the workspace (prefills the wizard and
// lets Settings rebuild the hub without re-entering them).
function initialDraft(data) {
  const a = (data && data.applicant) || {};
  const p = (data && data.profile) || {};
  const satNote = a.satNote || (p.testing && p.testing.satNote) || "";
  // The checkbox stands in for the saved "Test optional" note, so unticking it clears the note too.
  const testOptional = isTestOptionalNote(satNote);
  return {
    name: a.name || "",
    gradYear: p.gradYear != null && p.gradYear !== "" ? String(p.gradYear) : "",
    cycle: a.cycle || "",
    hs: p.hs || "",
    location: p.location || "",
    intended: p.intended || "",
    gpaWeighted: present(a.gpaWeighted) ? a.gpaWeighted : "",
    gpaUnweighted: present(a.gpaUnweighted) ? a.gpaUnweighted : "",
    sat: present(a.sat) ? a.sat : present(p.testing && p.testing.sat) ? p.testing.sat : "",
    satNote: testOptional ? "" : satNote,
    act: present(p.testing && p.testing.act) ? String(p.testing.act) : "",
    residency: typeof p.residency === "string" ? p.residency.trim().toUpperCase() : "",
    testOptional,
  };
}

function initialStory(data) {
  const existingStory = (data && data.onboarding && data.onboarding.storyNotes) || {};
  return {
    activities: existingStory.activities || "",
    awards: existingStory.awards || "",
    other: existingStory.other || "",
  };
}

function initialPrefs(data) {
  const existingPrefs = (data && data.onboarding && data.onboarding.listPrefs) || {};
  return {
    ambition: existingPrefs.ambition || "balanced",
    appCount:
      typeof existingPrefs.appCount === "number" && existingPrefs.appCount >= 8
        ? existingPrefs.appCount
        : null,
    settings: existingPrefs.settings || [],
    regions: existingPrefs.regions || [],
    notes: existingPrefs.notes || "",
    budget: existingPrefs.budget || "",
    needAid: typeof existingPrefs.needAid === "boolean" ? existingPrefs.needAid : null,
    ed: existingPrefs.ed || "",
  };
}

// One AI chat request for the hub build; resolves when the stream ends.
// onProgress gets short status lines for the UI.
async function streamBuildChat(prompt, onProgress, opts) {
  const aiPrefs = loadAiPrefs();
  const body = {
    messages: [{ role: "user", content: prompt }],
  };
  if (opts && opts.mode) body.mode = opts.mode;
  if (aiPrefs.preferred && aiPrefs.preferred !== "auto") body.provider = aiPrefs.preferred;
  if (aiPrefs.grokModel) body.grokModel = aiPrefs.grokModel;
  if (aiPrefs.codexModel) body.codexModel = aiPrefs.codexModel;
  if (aiPrefs.opencodeModel) body.opencodeModel = aiPrefs.opencodeModel;

  const chatRes = await fetch("/api/ai/chat", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!chatRes.ok || !chatRes.body) {
    let msg = `AI request failed (${chatRes.status}).`;
    try {
      const j = await chatRes.json();
      if (j.error) msg = j.error;
    } catch (e) {}
    throw new Error(msg);
  }

  const reader = chatRes.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx);
      buf = buf.slice(idx + 1);
      if (!line.trim()) continue;
      let ev;
      try {
        ev = JSON.parse(line);
      } catch (e) {
        continue;
      }
      if (ev.type === "status") {
        const soft = window.cfChatStatus && window.cfChatStatus.softenStatusMessage
          ? window.cfChatStatus.softenStatusMessage(ev.message)
          : ev.message;
        onProgress(soft || "Working…");
      } else if (ev.type === "tool") {
        const label = window.cfChatStatus && window.cfChatStatus.friendlyToolMessage
          ? window.cfChatStatus.friendlyToolMessage(ev.name, ev.path)
          : "Updating your hub…";
        onProgress(label);
      } else if (ev.type === "error") {
        throw new Error(ev.message || "Something went wrong while building.");
      } else if (ev.type === "done") {
        onProgress("Finishing up…");
      }
    }
  }

}

async function fetchWorkspace() {
  const wsRes = await fetch("/api/workspace", { credentials: "same-origin", cache: "no-store" });
  if (!wsRes.ok) throw new Error("Could not refresh your hub.");
  const ws = await wsRes.json();
  return ws.data || ws;
}

// Parallel school requests. Workspace writes retry on conflict.
const BUILD_CONCURRENCY = 3;

// Research deadlines and prompts a couple of schools per request (one request
// runs out of tool rounds on a full list), then balance rounds and set
// milestones. Returns the refreshed workspace and the labels of school steps
// that failed.
async function runPlanSteps(onProgress) {
  const res = await fetch("/api/ai/build-plan", { credentials: "same-origin", cache: "no-store" });
  const plan = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(plan.error || "Could not plan the hub build.");

  const steps = plan.schools || [];
  const failed = [];
  let next = 0;
  let finished = 0;
  const worker = async () => {
    while (next < steps.length) {
      const step = steps[next++];
      const progress = (m) => onProgress(`Schools ${finished} of ${steps.length} done · ${step.label}: ${m}`);
      try {
        await streamBuildChat(step.prompt, progress);
      } catch (e) {
        failed.push(step.label);
      }
      finished++;
    }
  };
  await Promise.all(Array.from({ length: Math.min(BUILD_CONCURRENCY, steps.length) }, worker));
  if (steps.length && failed.length === steps.length) {
    throw new Error("The AI couldn't research any schools. Check your AI connection in Settings and try again.");
  }

  for (const step of [plan.rounds, plan.milestones]) {
    await streamBuildChat(step.prompt, (m) => onProgress(`${step.label}: ${m}`));
  }
  onProgress("Loading your hub…");
  return { ws: await fetchWorkspace(), failed };
}

// Re-run the AI build from the saved answers: the profile step only when it
// was never filled in, then every school still missing deadlines or prompts.
async function rebuildHub(data, onProgress) {
  // The chat onboarding saves the profile itself; this form-wizard prompt is only for workspaces set up with the wizard.
  const chatOnboarded = !!(data && data.onboarding && data.onboarding.interview);
  if (!chatOnboarded && !((data && data.profile && data.profile.activities) || []).length) {
    await streamBuildChat(buildAiPrompt({
      draft: initialDraft(data),
      story: initialStory(data),
      prefs: initialPrefs(data),
      mustHave: (data && data.colleges) || [],
      uploads: (data && data.uploads) || [],
    }), onProgress);
  }
  return runPlanSteps(onProgress);
}

// ── Main wizard ──────────────────────────────────────────────────────────
function Onboarding({ data, onComplete, onCancel }) {
  // Read once: answers typed before a reload win over the saved workspace until they are submitted.
  const [saved] = React.useState(() => loadOnboardProgress(data));
  const [step, setStep] = React.useState(() =>
    Number.isInteger(saved.step) && saved.step >= 0 && saved.step < STEPS.length ? saved.step : 0
  );
  const [provider, setProvider] = React.useState(null);
  // Only schools the student marked as must-include; seeded rows are rebuilt from the answers.
  const [mustHave, setMustHave] = React.useState(() => ((data && data.colleges) || []).filter((c) => c.priority));
  const [uploads, setUploads] = React.useState(() => (data && data.uploads) || []);
  const [transcript, setTranscript] = React.useState(() =>
    saved.transcript && typeof saved.transcript.name === "string" ? { name: saved.transcript.name, chars: Number(saved.transcript.chars) || 0 } : null
  );
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [buildStatus, setBuildStatus] = React.useState("idle"); // idle | building | done
  const [buildLog, setBuildLog] = React.useState("");
  const [useAi, setUseAi] = React.useState(true);

  const [draft, setDraft] = React.useState(() => restoreFields(initialDraft(data), saved.draft));
  const [story, setStory] = React.useState(() => restoreFields(initialStory(data), saved.story));
  const [prefs, setPrefs] = React.useState(() => restoreFields(initialPrefs(data), saved.prefs));
  const submittedRef = React.useRef(false);

  // Save progress at once on a step change, and shortly after typing stops.
  const progressRef = React.useRef(null);
  progressRef.current = { step, draft, story, prefs, transcript };
  React.useEffect(() => {
    if (!submittedRef.current) saveOnboardProgress(data, progressRef.current);
  }, [step]);
  React.useEffect(() => {
    const t = setTimeout(() => {
      if (!submittedRef.current) saveOnboardProgress(data, progressRef.current);
    }, 400);
    return () => clearTimeout(t);
  }, [draft, story, prefs, transcript]);

  const set = (key) => (e) => setDraft((d) => ({ ...d, [key]: e.target.value }));

  const loadStatus = React.useCallback(async () => {
    try {
      const res = await fetch("/api/ai/status", { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) return null;
      const j = await res.json();
      setProvider(j);
      return j;
    } catch (e) {
      return null;
    }
  }, []);

  React.useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  React.useEffect(() => {
    if (data && data.uploads && data.uploads.length) setUploads(data.uploads);
  }, [data]);

  const connected = provider && provider.active;
  const providerLabel = connected
    ? provider.active === "grok"
      ? "Grok"
      : provider.active === "codex"
        ? "ChatGPT"
        : "AI"
    : null;

  const identityOk =
    draft.name.trim() &&
    draft.hs.trim() &&
    draft.intended.trim() &&
    (draft.gradYear.trim() || draft.cycle.trim());
  const validNumber = (value, min, max) => /^\d+(?:\.\d+)?$/.test(value.trim()) && Number(value) >= min && Number(value) <= max;
  const academicError = !present(draft.gpaWeighted) && !present(draft.gpaUnweighted)
    ? "Enter at least one GPA (weighted or unweighted)."
    : present(draft.gpaUnweighted) && !validNumber(draft.gpaUnweighted, 0, 4)
      ? "Unweighted GPA must be a number from 0 to 4."
      : present(draft.gpaWeighted) && !validNumber(draft.gpaWeighted, 0, 6)
        ? "Weighted GPA must be a number from 0 to 6."
        : !draft.testOptional && present(draft.sat) && (!/^\d+$/.test(draft.sat.trim()) || !validNumber(draft.sat, 400, 1600))
          ? "SAT must be a whole number from 400 to 1600, or left blank."
          : !draft.testOptional && present(draft.act) && (!/^\d+$/.test(draft.act.trim()) || !validNumber(draft.act, 1, 36))
            ? "ACT must be a whole number from 1 to 36, or left blank."
            : "";
  const academicsOk = !academicError;

  const canNext = () => {
    const id = STEPS[step].id;
    if (id === "welcome") return true;
    if (id === "files") return true;
    if (id === "identity") return Boolean(identityOk);
    if (id === "academics") return Boolean(academicsOk);
    if (id === "fit") return true;
    if (id === "story") return true;
    if (id === "prefs") return true;
    if (id === "build") return identityOk && academicsOk;
    return false;
  };

  const stepError = () => {
    const id = STEPS[step].id;
    if (id === "identity" && !identityOk) return "Name, high school, intended major, and grad year are required.";
    if (id === "academics" && !academicsOk) return academicError;
    return "";
  };

  const goNext = () => {
    const msg = stepError();
    if (msg) {
      setErr(msg);
      return;
    }
    setErr("");
    if (step < STEPS.length - 1) setStep((s) => s + 1);
  };

  const goBack = () => {
    if (buildStatus === "building") return;
    setErr("");
    if (step > 0) setStep((s) => s - 1);
  };

  const finish = async () => {
    if (!canNext() || !identityOk || !academicsOk) {
      setErr(stepError() || "Some required fields are missing. Go back and complete them.");
      return;
    }

    setBusy(true);
    setErr("");
    setBuildStatus("building");
    setBuildLog("Saving your answers…");
    let savedWs = null;

    try {
      const sat = draft.testOptional ? "—" : draft.sat.trim() || "—";
      const satNote = draft.testOptional ? "Test optional" : draft.satNote.trim();
      const act = draft.testOptional ? "—" : draft.act.trim() || "—";

      const saveRes = await fetch("/api/workspace", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "complete-onboarding",
          applicant: {
            name: draft.name.trim(),
            cycle: draft.cycle.trim() || (draft.gradYear.trim() ? `Fall ${draft.gradYear.trim()}` : ""),
            year: draft.gradYear.trim() ? `Class of ${draft.gradYear.trim()}` : "",
            gpaWeighted: draft.gpaWeighted.trim() || "—",
            gpaUnweighted: draft.gpaUnweighted.trim() || "—",
            sat,
            satNote,
          },
          profile: {
            intended: draft.intended.trim(),
            hs: draft.hs.trim(),
            gradYear: draft.gradYear.trim() || "",
            location: draft.location.trim(),
            residency: draft.residency,
          },
          testing: { sat, satNote, act },
          storyNotes: {
            activities: story.activities,
            awards: story.awards,
            other: story.other,
          },
          listPrefs: {
            ambition: prefs.ambition || "balanced",
            appCount: typeof prefs.appCount === "number" ? prefs.appCount : null,
            settings: prefs.settings || [],
            size: "any",
            regions: prefs.regions || [],
            notes: prefs.notes || "",
            budget: prefs.budget || "",
            ...(typeof prefs.needAid === "boolean" ? { needAid: prefs.needAid } : {}),
            ed: prefs.ed || "",
          },
        }),
      });
      const saveJ = await saveRes.json();
      if (!saveRes.ok || saveJ.success === false) {
        throw new Error(saveJ.error || "Could not save onboarding.");
      }
      savedWs = saveJ.data || saveJ;
      submittedRef.current = true;
      clearOnboardProgress(data);

      const fresh = connected && useAi ? await loadStatus() : null;
      if (!fresh || !fresh.active) {
        setBuildStatus("done");
        if (onComplete) await onComplete(savedWs);
        return;
      }
      const seededN = (savedWs.colleges && savedWs.colleges.length) || 0;
      setBuildLog(
        seededN
          ? `Picked ${seededN} schools · ${providerLabel} is sorting your profile…`
          : `${providerLabel} is sorting your profile…`
      );

      const prompt = buildAiPrompt({ draft, story, prefs, mustHave, uploads, transcript });
      await streamBuildChat(prompt, setBuildLog);
      const ws = await fetchWorkspace();
      setBuildStatus("done");
      // Deadlines and essay prompts are looked up in the background once the hub is open.
      if (onComplete) await onComplete(ws, { buildPlan: true });
    } catch (e) {
      if (savedWs) {
        // The data-backed workspace is usable even when optional AI is unavailable.
        let current = savedWs;
        try {
          current = await fetchWorkspace();
        } catch (_) {}
        setBuildStatus("done");
        if (onComplete) await onComplete(current);
      } else {
        setBuildStatus("idle");
        setBuildLog("");
        setErr(e.message || "Could not save your hub. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  };

  const mergeUploads = (saved) => setUploads((u) => {
    const names = new Set(saved.map((s) => s.name));
    return [...u.filter((x) => !names.has(x.name)), ...saved];
  });

  const id = STEPS[step].id;
  const isLast = step === STEPS.length - 1;
  const building = buildStatus === "building";

  return (
    <div className="cf-onboard">
      <div className="cf-onboard__shell">
        <header className="cf-onboard__header">
          <div className="cf-onboard__brand">
            <span aria-hidden className="cf-hub-nav__mark">✱</span>
            <span className="cf-display" style={{ fontSize: 20, color: "var(--ink)" }}>College Forge</span>
          </div>
          <Progress step={step} />
          {onCancel && !building ? <OnboardButton size="sm" variant="secondary" onClick={onCancel}>Return to workspace</OnboardButton> : null}
        </header>

        <main className="cf-onboard__main">
          {id === "welcome" ? (
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "1.5px", color: "var(--coral)", marginBottom: 10 }}>
                Get started
              </div>
              <h1 className="cf-display" style={{ margin: "0 0 12px", fontSize: "clamp(28px, 4vw, 36px)", letterSpacing: "-0.5px", color: "var(--ink)", textWrap: "balance" }}>
                Set up your applications hub
              </h1>
              <p style={{ margin: "0 0 20px", fontSize: 15, lineHeight: 1.65, color: "var(--body)", maxWidth: 540, textWrap: "pretty" }}>
                Share your academics and interests to get a balanced, data-backed starting list.
                Organize your applications, deadlines, and essays. AI help is optional.
              </p>
              <ul className="cf-onboard-checklist">
                <li>Your school, grades and test scores</li>
                <li>Your state and what your family can pay</li>
                <li>Activities and awards, one per line</li>
                <li>How many applications, and how the list leans</li>
              </ul>
              <p style={{ margin: "16px 0 0", fontSize: 13, color: "var(--muted)" }}>
                Your answers are kept in this browser as you go, so you can close the tab and pick up where you stopped.
              </p>
            </div>
          ) : null}

          {id === "files" ? (
            <FilesStep
              transcript={transcript}
              uploads={uploads}
              onTranscript={(saved) => {
                if (!saved.length) return;
                setTranscript(saved[0]);
                mergeUploads(saved);
              }}
              onUploaded={mergeUploads}
            />
          ) : null}

          {id === "identity" ? (
            <div>
              <h2 className="cf-display" style={{ margin: "0 0 8px", fontSize: 26, color: "var(--ink)" }}>
                About you
              </h2>
              <p style={{ margin: "0 0 20px", fontSize: 14, color: "var(--body)", lineHeight: 1.6 }}>
                This goes on your profile. Required fields are marked.
              </p>
              <div style={{ maxWidth: 440 }}>
                <OnboardField label="Full name" required>
                  <OnboardInput value={draft.name} onChange={set("name")} placeholder="Alex Rivera" autoComplete="name" />
                </OnboardField>
                <OnboardField label="Graduation year" required hint="e.g. 2027">
                  <OnboardInput value={draft.gradYear} onChange={set("gradYear")} placeholder="2027" inputMode="numeric" />
                </OnboardField>
                <OnboardField label="High school" required>
                  <OnboardInput value={draft.hs} onChange={set("hs")} placeholder="Lincoln High School" />
                </OnboardField>
                <OnboardField label="Intended major" required>
                  <OnboardInput value={draft.intended} onChange={set("intended")} placeholder="Computer Science" />
                </OnboardField>
                <OnboardField label="Location" hint="City, State — optional">
                  <OnboardInput value={draft.location} onChange={set("location")} placeholder="Austin, TX" />
                </OnboardField>
              </div>
            </div>
          ) : null}

          {id === "academics" ? (
            <div>
              <h2 className="cf-display" style={{ margin: "0 0 8px", fontSize: 26, color: "var(--ink)" }}>
                Academics
              </h2>
              <p style={{ margin: "0 0 20px", fontSize: 14, color: "var(--body)", lineHeight: 1.6 }}>
                Enter at least one GPA. Scores are optional; tick test optional if you are not sending any.
              </p>
              <div style={{ maxWidth: 440 }}>
                <OnboardField label="Unweighted GPA (preferred)" required={!present(draft.gpaWeighted)} hint="0–4 scale. Colleges are compared on this one.">
                  <OnboardInput value={draft.gpaUnweighted} onChange={set("gpaUnweighted")} placeholder="3.95" inputMode="decimal" />
                </OnboardField>
                <OnboardField label="Weighted GPA" required={!present(draft.gpaUnweighted)} hint="0–6 scale. If it is the only GPA you give, it counts as 4.0 at most.">
                  <OnboardInput value={draft.gpaWeighted} onChange={set("gpaWeighted")} placeholder="4.28" inputMode="decimal" />
                </OnboardField>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--ink)", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={draft.testOptional}
                      onChange={(e) => setDraft((d) => ({ ...d, testOptional: e.target.checked }))}
                    />
                    Test optional — I’m not reporting SAT/ACT
                  </label>
                </div>
                {!draft.testOptional ? (
                  <>
                    <OnboardField label="SAT (superscore)" hint="Optional">
                      <OnboardInput value={draft.sat} onChange={set("sat")} placeholder="1540" inputMode="numeric" />
                    </OnboardField>
                    <OnboardField label="SAT note" hint="e.g. 790 M / 750 EBRW — optional">
                      <OnboardInput value={draft.satNote} onChange={set("satNote")} placeholder="790 M / 750 EBRW" />
                    </OnboardField>
                    <OnboardField label="ACT composite" hint="Optional. With no SAT, it is converted to an SAT score with the official concordance table.">
                      <OnboardInput value={draft.act} onChange={set("act")} placeholder="32" inputMode="numeric" />
                    </OnboardField>
                  </>
                ) : null}
                {academicError ? <p role="status" style={{fontSize:13,color:"var(--muted)"}}>{academicError}</p> : null}
              </div>
            </div>
          ) : null}

          {id === "fit" ? (
            <FitStep draft={draft} onDraftChange={setDraft} prefs={prefs} onPrefsChange={setPrefs} />
          ) : null}

          {id === "story" ? <StoryStep story={story} onChange={setStory} /> : null}

          {id === "prefs" ? (
            <PrefsStep
              prefs={prefs}
              onChange={setPrefs}
              mustHave={mustHave}
              onMustHaveChange={setMustHave}
            />
          ) : null}

          {id === "build" ? (
            <BuildStep
              draft={draft}
              story={story}
              prefs={prefs}
              mustHave={mustHave}
              uploads={uploads}
              transcript={transcript}
              buildStatus={buildStatus}
              buildLog={buildLog}
            />
          ) : null}
          {id === "build" && buildStatus === "idle" ? (
            <section className="cf-onboard-card" style={{ maxWidth: 520, marginTop: 16 }}>
              <ConnectStep status={provider} onConnected={loadStatus} useAi={useAi} onUseAi={setUseAi} />
            </section>
          ) : null}

          {err ? (
            <p role="alert" style={{ margin: "20px 0 0", color: "var(--error)", fontSize: 13 }}>
              {err}
            </p>
          ) : null}
        </main>

        <footer className="cf-onboard__footer">
          <div>
            {step > 0 && !building && buildStatus !== "done" ? (
              <OnboardButton variant="secondary" size="md" onClick={goBack} disabled={busy}>
                Back
              </OnboardButton>
            ) : (
              <span />
            )}
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            {id === "files" && !uploads.length ? (
              <OnboardButton variant="secondary" size="md" onClick={goNext} disabled={busy || building}>
                Skip
              </OnboardButton>
            ) : null}
            {isLast ? (
              buildStatus === "done" ? null : (
                <OnboardButton size="md" onClick={finish} disabled={busy || building || !canNext()}>
                  {building ? "Building…" : "Build my hub ✱"}
                </OnboardButton>
              )
            ) : (
              <OnboardButton size="md" onClick={goNext} disabled={busy || building || !canNext()}>
                Continue
              </OnboardButton>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}

window.Onboarding = Onboarding;
window.cfRebuildHub = rebuildHub;
window.cfRunPlanSteps = runPlanSteps;
window.cfStreamBuildChat = streamBuildChat;
