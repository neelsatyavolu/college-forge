// The moment a decision opens: a full-screen pop-up that waits for the student, builds up, then shows the
// outcome, with confetti for good news and the letter right under it.
const { Button: RevealButton } = window.CollegeForgeDesignSystem_e95e63;

/** How long the build-up lasts before the outcome shows (a moment when motion is reduced). */
const SUSPENSE_MS = 4200;
const SUSPENSE_REDUCED_MS = 700;
const GOOD = new Set(["admitted", "committed"]);
const reducedMotion = () => !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * `reveal()` opens the decision on the server and resolves to the revealed app (or null on failure);
 * `heading(app)`, `result(app)` and `note(app)` say what it is; `actions(app)` renders the record buttons.
 */
function DecisionReveal({ app, reveal, heading, result, note, actions, onClose, onWorkspaceChange }) {
  const { SchoolMark } = window.cfApp;
  const { DecisionLetter, LetterAwards } = window;
  const [phase, setPhase] = React.useState("ready"); // ready | opening | shown | failed
  const [opened, setOpened] = React.useState(null);
  const ref = React.useRef(null);

  React.useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open && dialog.showModal) dialog.showModal();
  }, []);

  const open = async () => {
    setPhase("opening");
    const [revealed] = await Promise.all([reveal(), wait(reducedMotion() ? SUSPENSE_REDUCED_MS : SUSPENSE_MS)]);
    if (!revealed) { setPhase("failed"); return; }
    setOpened(revealed);
    setPhase("shown");
    if (GOOD.has(result(revealed)) && window.cfConfetti) setTimeout(() => window.cfConfetti(ref.current), 260);
  };

  const shown = opened || app;
  const outcome = opened ? result(opened) : "";
  const words = opened ? heading(opened) : "";
  return (
    <dialog ref={ref} data-theme="dark" className={`cf-reveal cf-reveal--${phase}${GOOD.has(outcome) ? " is-good" : ""}`} aria-labelledby="cf-reveal-title"
      onCancel={(e) => { if (phase === "opening") e.preventDefault(); else onClose(); }}>
      <div className="cf-reveal__stage">
        <div className="cf-reveal__mark" aria-hidden="true">
          <span className="cf-reveal__ring" /><span className="cf-reveal__ring" />
          <SchoolMark name={shown.name} logo={shown.logo} />
        </div>
        <p className="cf-reveal__kicker">{shown.name}</p>

        {phase === "ready" ? (
          <>
            <h2 id="cf-reveal-title" className="cf-reveal__title">Your decision is in.</h2>
            <p className="cf-reveal__lede">Take a breath. It opens when you’re ready.</p>
            <div className="cf-reveal__actions">
              <RevealButton onClick={open} autoFocus>Open my decision</RevealButton>
              <RevealButton variant="secondary" onClick={onClose}>Not now</RevealButton>
            </div>
          </>
        ) : null}

        {phase === "opening" ? (
          <>
            <h2 id="cf-reveal-title" className="cf-reveal__title cf-reveal__title--quiet" role="status">Opening your decision…</h2>
            <div className="cf-reveal__fuse" aria-hidden="true"><span /></div>
          </>
        ) : null}

        {phase === "failed" ? (
          <>
            <h2 id="cf-reveal-title" className="cf-reveal__title">It didn’t open.</h2>
            <p className="cf-reveal__lede">Your decision is still waiting on the Decisions page. Try again in a moment.</p>
            <div className="cf-reveal__actions"><RevealButton onClick={onClose}>Close</RevealButton></div>
          </>
        ) : null}

        {phase === "shown" ? (
          <div className="cf-reveal__result">
            <h2 id="cf-reveal-title" className="cf-reveal__words"><span>{words || (opened.letter ? "Your letter is below." : "Your decision is in the portal.")}</span></h2>
            {note(opened) ? <p className="cf-reveal__lede">{note(opened)}</p> : null}
            {opened.letter ? <LetterAwards app={opened} letter={opened.letter} onAdded={onWorkspaceChange} /> : null}
            {opened.letter ? <DecisionLetter app={opened} school={opened.name} card /> : null}
            {opened.portalUrl && !opened.portalFromEmail ? (
              <a href={opened.portalUrl} target="_blank" rel="noopener noreferrer" className="cf-link-btn">{opened.letter ? "Open" : "Read the letter in"} {opened.portalName || "the portal"}</a>
            ) : null}
            {actions(opened)}
            <div className="cf-reveal__actions"><RevealButton variant="secondary" onClick={onClose}>Done</RevealButton></div>
          </div>
        ) : null}
      </div>
    </dialog>
  );
}

window.DecisionReveal = DecisionReveal;
