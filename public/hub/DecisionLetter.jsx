const { Button: LetterButton } = window.CollegeForgeDesignSystem_e95e63;

// The letter is school HTML: it renders in a sandboxed frame with no scripts, no same-origin and nothing remote.
const LETTER_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'";
const letterDoc = (html) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${LETTER_CSP}"><style>body{font:15px/1.6 Georgia,serif;color:#141413;background:#fff;margin:0}img{max-width:100%;height:auto}</style></head><body>${html}</body></html>`;

// The sandboxed frame can't report its own height, so size it from the letter's length.
function frameHeight(letter) {
  const blocks = (letter.html.match(/<(p|br|div|tr|li|h[1-6])\b/gi) || []).length;
  const images = (letter.html.match(/<img\b/gi) || []).length;
  const narrow = window.innerWidth < 640 ? 2 : 1;
  const est = 64 + Math.ceil((letter.text.length * narrow) / 90) * 26 + blocks * 18 + images * 72;
  return Math.max(200, est);
}

// PDF.js, copied from node_modules by scripts/build-hub.mjs and loaded only when a PDF letter opens.
const PDFJS = "/hub/compiled/pdfjs/";
let pdfjsLoad = null;
function loadPdfjs() {
  if (!pdfjsLoad) {
    pdfjsLoad = import(PDFJS + "pdf.min.mjs").then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.mjs";
      return lib;
    });
    pdfjsLoad.catch(() => { pdfjsLoad = null; });
  }
  return pdfjsLoad;
}

const bytesOf = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
// Links in a letter open only to the web or email.
const safeHref = (url) => (typeof url === "string" && /^(https?:|mailto:)/i.test(url) ? url : null);
const ZOOMS = [0.75, 1, 1.25, 1.5, 2];
const savedOn = (at) => new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });

// A page's canvas holds at most this many pixels (about 24 MB), so zooming a long letter can't exhaust memory.
const MAX_PAGE_PIXELS = 6e6;

/**
 * One PDF page drawn on a canvas at `width` CSS pixels, with its web links laid over it. A page is drawn
 * only once it scrolls near the screen.
 */
function PdfPage({ doc, number, width }) {
  const boxRef = React.useRef(null);
  const canvasRef = React.useRef(null);
  const [near, setNear] = React.useState(number === 1);
  const [links, setLinks] = React.useState([]);
  const [failed, setFailed] = React.useState(false);
  const [height, setHeight] = React.useState(width * 11 / 8.5);

  React.useEffect(() => {
    if (near || !boxRef.current || !window.IntersectionObserver) { setNear(true); return undefined; }
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) setNear(true); }, { rootMargin: "600px 0px" });
    io.observe(boxRef.current);
    return () => io.disconnect();
  }, [near]);

  React.useEffect(() => {
    if (!near) return undefined;
    let task = null;
    let live = true;
    setLinks([]);
    (async () => {
      try {
        const page = await doc.getPage(number);
        if (!live) return;
        const base = page.getViewport({ scale: 1 });
        const scale = width / base.width;
        const css = page.getViewport({ scale });
        const want = Math.min(window.devicePixelRatio || 1, 3);
        const dpr = Math.min(want, Math.sqrt(MAX_PAGE_PIXELS / (css.width * css.height)));
        const pixels = page.getViewport({ scale: scale * dpr });
        const canvas = canvasRef.current;
        canvas.width = Math.floor(pixels.width);
        canvas.height = Math.floor(pixels.height);
        setHeight(css.height);
        task = page.render({ canvas, viewport: pixels });
        await task.promise;
        const notes = await page.getAnnotations();
        if (!live) return;
        setFailed(false);
        setLinks(notes.filter((a) => a.subtype === "Link" && safeHref(a.url)).map((a) => {
          const [x1, y1] = css.convertToViewportPoint(a.rect[0], a.rect[1]);
          const [x2, y2] = css.convertToViewportPoint(a.rect[2], a.rect[3]);
          return { href: a.url, left: Math.min(x1, x2), top: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
        }));
      } catch (e) {
        // A newer zoom cancelled this drawing; anything else is a page PDF.js can't draw.
        if (live && !(e && e.name === "RenderingCancelledException")) setFailed(true);
      }
    })();
    return () => { live = false; if (task) task.cancel(); };
  }, [doc, number, width, near]);

  return (
    <div ref={boxRef} className="cf-lv__page" style={{ width, height }}>
      <canvas ref={canvasRef} style={{ width, height }} aria-hidden="true" />
      {failed ? <p className="cf-lv__page-error">Page {number} couldn’t be drawn. Download the letter to read it.</p> : null}
      {links.map((l, i) => <a key={i} className="cf-lv__link" href={l.href} target="_blank" rel="noopener noreferrer" style={{ left: l.left, top: l.top, width: l.width, height: l.height }} aria-label={l.href} />)}
    </div>
  );
}

const ICON = {
  minus: "M5 12h14", plus: "M12 5v14M5 12h14", download: "M12 4v11m-5-5 5 5 5-5M5 20h14",
  print: "M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z", close: "m6 6 12 12M18 6 6 18",
};
function LvIcon({ name }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON[name]} /></svg>;
}

/**
 * Forge's letter viewer: a full-screen pop-up with the school, the saved date and the letter as paper.
 * PDFs are drawn by PDF.js; HTML letters stay in their sandboxed frame; plain text is set on the page.
 */
function LetterViewer({ app, letterId, school, onClose }) {
  const { SchoolMark } = window.cfApp;
  const ref = React.useRef(null);
  const closeRef = React.useRef(null);
  const [letter, setLetter] = React.useState(null);
  const [error, setError] = React.useState("");
  const [doc, setDoc] = React.useState(null);
  const [blobUrl, setBlobUrl] = React.useState("");
  const [zoom, setZoom] = React.useState(1);
  const [fit, setFit] = React.useState(() => Math.min(760, window.innerWidth - 32));

  React.useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open && dialog.showModal) dialog.showModal();
    if (closeRef.current) closeRef.current.focus({ focusVisible: false });
    const resize = () => setFit(Math.min(760, window.innerWidth - 32));
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  React.useEffect(() => {
    let live = true;
    let url = "";
    let loading = null;
    let got = false;
    (async () => {
      try {
        const j = await window.cfApi.applications({ action: "letter", id: app.id, ...(letterId ? { letterId } : {}) });
        if (!live) return;
        got = true;
        setLetter(j.letter);
        if (j.letter.kind !== "pdf" || !j.letter.pdfBase64) return;
        const bytes = bytesOf(j.letter.pdfBase64);
        url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
        setBlobUrl(url);
        const lib = await loadPdfjs();
        if (!live) return;
        // School PDFs are untrusted: no eval and no scripting. Decoders, fonts and colour profiles come from Forge.
        loading = lib.getDocument({
          data: bytes, isEvalSupported: false, enableScripting: false,
          wasmUrl: PDFJS + "wasm/", standardFontDataUrl: PDFJS + "standard_fonts/", iccUrl: PDFJS + "iccs/",
        });
        const pdf = await loading.promise;
        if (live) setDoc(pdf);
      } catch (e) {
        if (live) setError(got ? "Couldn’t draw this letter. Download it to read it." : e.message || "Couldn’t open the letter.");
      }
    })();
    // The loading task owns the document and its worker: destroying it frees both, even mid-load.
    return () => { live = false; if (url) URL.revokeObjectURL(url); if (loading) loading.destroy(); };
  }, [app.id, letterId]); // eslint-disable-line react-hooks/exhaustive-deps

  const print = () => {
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
    frame.src = blobUrl;
    frame.onload = () => { try { frame.contentWindow.print(); } catch (e) { window.open(blobUrl, "_blank", "noopener"); } setTimeout(() => frame.remove(), 60000); };
    document.body.appendChild(frame);
  };
  const width = Math.round(fit * zoom);
  const step = (d) => setZoom((z) => ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(z) + d))]);
  const portal = app.portalUrl && !app.portalFromEmail ? app.portalUrl : "";
  const pages = doc ? Array.from({ length: doc.numPages }, (_, i) => i + 1) : [];
  const when = letter ? savedOn(letter.capturedAt) : "";

  return ReactDOM.createPortal(
    <dialog data-theme="dark" ref={ref} className="cf-lv" aria-label={`${school} decision letter`}
      onCancel={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}
      onClick={(e) => { e.stopPropagation(); if (e.target === ref.current || e.target.classList.contains("cf-lv__scroll")) onClose(); }}>
      <div className="cf-lv__bar">
        <SchoolMark name={school} logo={app.logo} />
        <div className="cf-lv__title">
          <b>{school}</b>
          <span>{when ? `Decision letter · saved ${when} · only you can open it` : "Decision letter"}</span>
        </div>
        <div className="cf-lv__actions">
          {portal ? <a className="cf-lv__portal" href={portal} target="_blank" rel="noopener noreferrer">Open the portal</a> : null}
          {doc ? <>
            <button type="button" className="cf-lv__icon" onClick={() => step(-1)} disabled={zoom === ZOOMS[0]} aria-label="Zoom out" title="Zoom out"><LvIcon name="minus" /></button>
            <button type="button" className="cf-lv__icon" onClick={() => step(1)} disabled={zoom === ZOOMS[ZOOMS.length - 1]} aria-label="Zoom in" title="Zoom in"><LvIcon name="plus" /></button>
          </> : null}
          {blobUrl ? <>
            <a className="cf-lv__icon" href={blobUrl} download={`${school} decision letter.pdf`} aria-label="Download the PDF" title="Download"><LvIcon name="download" /></a>
            <button type="button" className="cf-lv__icon" onClick={print} aria-label="Print" title="Print"><LvIcon name="print" /></button>
          </> : null}
          <button type="button" className="cf-lv__icon" onClick={onClose} aria-label="Close the letter" title="Close (Esc)" ref={closeRef}><LvIcon name="close" /></button>
        </div>
      </div>
      <div className="cf-lv__scroll">
        {error ? <p role="alert" className="cf-lv__note">{error}</p> : null}
        {!letter && !error ? <p className="cf-lv__note" role="status">Opening your letter…</p> : null}
        {letter && letter.kind === "pdf" && !doc && !error ? <p className="cf-lv__note" role="status">Drawing the letter…</p> : null}
        {pages.map((n) => <PdfPage key={n} doc={doc} number={n} width={width} />)}
        {letter && letter.kind === "html" ? (
          <div className="cf-lv__page cf-lv__page--doc" style={{ width: fit }}>
            <iframe sandbox="" referrerPolicy="no-referrer" title={`${school} decision letter`} srcDoc={letterDoc(letter.html)} style={{ height: frameHeight(letter) }} />
          </div>
        ) : null}
        {letter && letter.kind === "text" ? <div className="cf-lv__page cf-lv__page--doc cf-lv__text" style={{ width: fit }}>{letter.text}</div> : null}
      </div>
      {pages.length > 1 ? <div className="cf-lv__pager">{pages.length} pages</div> : null}
    </dialog>,
    document.body,
  );
}

/**
 * "Read your letter" for a revealed decision. `card` (the reveal pop-up) shows the letter as a card with a
 * small page; otherwise it is a button. Either opens the letter viewer.
 */
function DecisionLetter({ app, letterId, school, card }) {
  const [open, setOpen] = React.useState(false);
  const opener = React.useRef(null);
  // Closing returns focus to the button that opened the letter (inside the reveal pop-up too).
  const show = (e) => { opener.current = e.currentTarget; setOpen(true); };
  const close = () => { setOpen(false); setTimeout(() => { if (opener.current && opener.current.isConnected) opener.current.focus(); }, 0); };
  const meta = letterId ? (app.letterHistory || []).find((l) => l.id === letterId) : app.letter;
  const viewer = open ? <LetterViewer app={app} letterId={letterId} school={school} onClose={close} /> : null;
  if (card) {
    return (
      <div className="cf-decision__letter">
        <button type="button" className="cf-letter-card" onClick={show}>
          <span className="cf-letter-card__thumb" aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>
          <span className="cf-letter-card__text">
            <b>Your decision letter</b>
            <span>{meta && meta.capturedAt ? `${meta.kind === "pdf" ? "PDF" : "Letter"} · saved by Forge ${savedOn(meta.capturedAt)}` : "Saved by Forge"}</span>
          </span>
          <span className="cf-letter-card__go">Read your letter</span>
        </button>
        {viewer}
      </div>
    );
  }
  return (
    <div className="cf-decision__letter">
      <LetterButton size="sm" variant="secondary" onClick={show}>Read your letter</LetterButton>
      {viewer}
    </div>
  );
}

/** Merit awards the letter names, each one tap from the scholarships list. `collapsed` folds them under one line. */
function LetterAwards({ app, letter, onAdded, collapsed }) {
  const [added, setAdded] = React.useState({});
  const [error, setError] = React.useState("");
  if (!letter || !letter.awards || !letter.awards.length) return null;
  const add = async (index) => {
    setError("");
    try {
      await window.cfApi.applications({ action: "award-add", id: app.id, index, letterId: letter.id });
      setAdded((a) => ({ ...a, [index]: true }));
      // Letters & aid reads the workspace, so pick up the new scholarship.
      if (onAdded) onAdded();
    } catch (e) { setError(e.message); }
  };
  const list = (
    <div className="cf-awards">
      {letter.awards.map((w, i) => (
        <div key={i} className="cf-award">
          <span className="cf-award__name">{w.name}</span>
          {w.amount ? <span className="cf-award__amount">{w.amount}{w.period ? ` ${w.period}` : ""}</span> : null}
          {added[i] ? <span className="cf-help">Added to scholarships</span> : <LetterButton size="sm" variant="secondary" onClick={() => add(i)}>Add to scholarships</LetterButton>}
        </div>
      ))}
      {error ? <p role="alert" className="cf-help">{error}</p> : null}
    </div>
  );
  if (!collapsed) return list;
  const n = letter.awards.length;
  return (
    <details className="cf-awards-fold">
      <summary>{n === 1 ? "1 scholarship" : `${n} scholarships`} in the letter</summary>
      {list}
    </details>
  );
}

window.DecisionLetter = DecisionLetter;
window.LetterAwards = LetterAwards;
