// Motion helpers. Every one leaves the final state in place when motion is reduced or missing.
(() => {
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const SPRING = getComputedStyle(document.documentElement).getPropertyValue("--spring").trim() || "ease-out";

/** One highlight that glides to the selected child of `ref`. Returns the element to render first inside it. */
function useGlide(ref, selector, deps) {
  const plane = React.useRef(null);
  React.useLayoutEffect(() => {
    const box = ref.current, el = plane.current;
    if (!box || !el) return undefined;
    const place = jump => {
      const on = box.querySelector(selector);
      el.style.opacity = on ? 1 : 0;
      if (!on) return;
      const a = box.getBoundingClientRect(), b = on.getBoundingClientRect();
      if (jump || !el.dataset.placed) el.style.transition = "none";
      el.style.width = b.width + "px";
      el.style.height = b.height + "px";
      el.style.transform = `translate(${b.left - a.left + box.scrollLeft - box.clientLeft}px, ${b.top - a.top + box.scrollTop - box.clientTop}px)`;
      if (jump || !el.dataset.placed) { el.offsetWidth; el.style.transition = ""; el.dataset.placed = "1"; }
    };
    place(false);
    // Late fonts and resizes move the items: follow without animating.
    let first = true;
    const guard = new ResizeObserver(() => { if (first) first = false; else place(true); });
    guard.observe(box);
    document.fonts?.ready.then(() => place(true));
    return () => { guard.disconnect(); };
  }, deps);
  return <span ref={plane} className="fg-glide" aria-hidden="true" style={{ opacity: 0 }} />;
}

/** Children of `ref` (matched by data-key) slide to their new places when the order changes. */
function useShuffle(ref, deps) {
  const seen = React.useRef(new Map());
  React.useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const next = new Map();
    const top = box.getBoundingClientRect().top;
    for (const row of box.querySelectorAll(":scope > [data-key]")) {
      const y = row.getBoundingClientRect().top - top;
      const was = seen.current.get(row.dataset.key);
      next.set(row.dataset.key, y);
      if (was !== undefined && Math.abs(was - y) > 1 && !still()) row.animate([{ transform: `translateY(${was - y}px)` }, { transform: "none" }], { duration: 420, easing: SPRING });
    }
    seen.current = next;
  }, deps);
}

window.cfMotion = { useGlide, useShuffle, still };
})();
