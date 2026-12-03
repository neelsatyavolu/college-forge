// A pop-up over the early plan asking the student to confirm their binding and restrictive rounds. It shows
// only when the workspace carries `interview.roundsCheck` (the options and Forge's suggestion for each).
const { Button: RoundsButton } = window.CollegeForgeDesignSystem_e95e63;

const ROUND_QUESTIONS = [
  ["ed", "Early Decision I", "Do you want to apply ED I anywhere? It's binding: if you get in, you go.", "No Early Decision"],
  ["rea", "Restrictive Early Action", "Do you want to apply restrictive early action anywhere? It isn't binding, but it limits your other early applications.", "No restrictive early action"],
];

function RoundsCheckSheet({ check, onSubmit, onClose }) {
  const [picked, setPicked] = React.useState({ ed: null, rea: null });
  const ref = React.useRef(null);
  React.useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open && dialog.showModal) dialog.showModal();
  }, []);
  // The two can't be combined (private schools), so choosing one sets the other to none.
  const choose = (kind, school) => setPicked((p) => {
    const other = kind === "ed" ? "rea" : "ed";
    return { ...p, [kind]: school, [other]: school ? "" : p[other] };
  });
  const ready = picked.ed !== null && picked.rea !== null;
  const submit = (event) => {
    event.preventDefault();
    if (ready) onSubmit(`My early rounds: Early Decision I: ${picked.ed || "none"}. Restrictive early action: ${picked.rea || "none"}. Please update my early plan to match.`);
  };
  return (
    <dialog ref={ref} className="cf-essay-sheet cf-essay-sheet--wide oc-rounds" aria-labelledby="rounds-check-title" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <form onSubmit={submit}>
        <header className="cf-essay-sheet__head">
          <h2 id="rounds-check-title" className="cf-display">Confirm your early rounds</h2>
          <p className="cf-help">You can pick an ED I school or a restrictive early action school, not both.</p>
        </header>
        <div className="oc-rounds-body" tabIndex={-1}>
          {ROUND_QUESTIONS.map(([kind, title, question, none]) => (
            <fieldset key={kind}>
              <legend>{title}</legend>
              <p className="cf-help">{question}</p>
              {check[kind].why && <p className="oc-rounds-why"><strong>{check[kind].recommended ? `Suggested: ${check[kind].recommended}.` : "Suggested: none."}</strong> {check[kind].why}</p>}
              <ul className="cf-essay-sheet__list">
                {[{ school: "", label: none }, ...check[kind].options].map((o) => (
                  <li key={o.school || "none"}>
                    <label>
                      <input type="radio" name={`rounds-${kind}`} checked={picked[kind] === o.school} onChange={() => choose(kind, o.school)} />
                      <span className="cf-essay-sheet__name">
                        <span>{o.label || o.school}{(check[kind].recommended || "") === o.school ? " · suggested" : ""}</span>
                        {o.note && <small>{o.note}</small>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          ))}
        </div>
        <footer className="cf-essay-sheet__foot">
          <RoundsButton type="button" variant="secondary" size="sm" onClick={onClose}>Not now</RoundsButton>
          <RoundsButton type="submit" size="sm" disabled={!ready}>Update my plan</RoundsButton>
        </footer>
      </form>
    </dialog>
  );
}

window.RoundsCheckSheet = RoundsCheckSheet;
