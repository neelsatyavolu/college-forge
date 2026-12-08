// What the synced calendar carries and how its events read (lib/calendar-prefs.ts). Mounted in
// ShareExport's "Subscribe in your calendar" panel; also applies to the .ics download.

const CALENDAR_KIND_OPTIONS = [
  ["deadlines", "Application deadlines"],
  ["decisions", "Decision dates"],
  ["estimatedDecisions", "Estimated decision dates"],
  ["followUps", "To-dos with a due date"],
  ["interest", "Interviews and visits"],
  ["milestones", "Key dates"],
  ["shortlist", "Shortlist deadlines"],
  ["scholarships", "Scholarships"],
  ["recommendations", "Rec letters"],
];

const CALENDAR_FORMATS = [
  ["titles", "Titles", [["school-first", "Stanford — decision"], ["type-first", "Decision: Stanford"]]],
  ["names", "School names", [["full", "Full names"], ["short", "Short names"]]],
  ["deadlineReminderDays", "Deadline reminder", [[0, "None"], [1, "1 day before"], [3, "3 days before"], [7, "1 week before"], [14, "2 weeks before"]]],
  ["decisionAlertMinutes", "Decision alert", [[-1, "None"], [0, "When it's released"], [15, "15 minutes before"], [60, "1 hour before"]]],
];

async function savePrefs(prefs) {
  const res = await fetch("/api/workspace/calendar", {
    method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "prefs", prefs }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.success === false) throw new Error((j && j.error) || "That didn’t save. Try again.");
  return j.prefs;
}

function CalendarOptions({ prefs, onChange }) {
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  if (!prefs) return null;

  const save = async (change) => {
    setBusy(true);
    setErr("");
    try { onChange(await savePrefs(change)); } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <div className="cf-cal-options">
      <h3 className="cf-subhead">What goes on it</h3>
      <div className="cf-cal-options__kinds">
        {CALENDAR_KIND_OPTIONS.map(([kind, label]) => (
          <label key={kind} className="cf-check">
            <input type="checkbox" checked={!!prefs.include[kind]} disabled={busy} onChange={(e) => save({ include: { [kind]: e.target.checked } })} />
            <span>{label}</span>
          </label>
        ))}
      </div>
      <h3 className="cf-subhead">Format</h3>
      <div className="cf-cal-options__formats">
        {CALENDAR_FORMATS.map(([field, label, options]) => (
          <label key={field} className="cf-field">{label}
            <select value={String(prefs[field])} disabled={busy} onChange={(e) => {
              const picked = options.find(([v]) => String(v) === e.target.value);
              if (picked) save({ [field]: picked[0] });
            }}>
              {options.map(([v, text]) => <option key={v} value={String(v)}>{text}</option>)}
            </select>
          </label>
        ))}
      </div>
      <p className="cf-help">Decisions with a known release time show as a 15-minute block marked free; without one, as an all-day event. Each links to the school's portal and its page in Forge.</p>
      {err ? <p role="alert" style={{ margin: "8px 0 0", fontSize: 13, color: "var(--error)" }}>{err}</p> : null}
    </div>
  );
}

window.CalendarOptions = CalendarOptions;
