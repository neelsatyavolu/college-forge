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
    // Late fonts and resizes move the items: follow without animating. Once the fonts are in, `ready` answers at once,
    // which would end the glide that just started.
    let first = true;
    const guard = new ResizeObserver(() => { if (first) first = false; else place(true); });
    guard.observe(box);
    if (document.fonts && document.fonts.status !== "loaded") document.fonts.ready.then(() => place(true));
    return () => { guard.disconnect(); };
  }, deps);
  return <span ref={plane} className="fg-glide" aria-hidden="true" style={{ opacity: 0 }} />;
}

/** Where each data-key row of `box` is on screen, from the top of the box. Includes a slide that is still running. */
const tops = box => new Map([...box.querySelectorAll(":scope > [data-key]")].map(row => [row.dataset.key, row.getBoundingClientRect().top - box.getBoundingClientRect().top]));

/** Children of `ref` (matched by data-key) slide to their new places when the order changes. */
function useShuffle(ref, deps) {
  const order = deps.join("|");
  const last = React.useRef(order);
  const before = React.useRef(null);
  // Read while rendering: the page still shows the old order, so a slide that gets interrupted carries on from here.
  if (last.current !== order && ref.current) before.current = tops(ref.current);
  React.useLayoutEffect(() => {
    const box = ref.current, was = before.current;
    last.current = order;
    before.current = null;
    if (!box || !was) return;
    box.querySelectorAll(":scope > [data-key]").forEach(row => row.getAnimations().forEach(a => { if (a.id === "shuffle") a.cancel(); }));
    if (still() || window.cfBusy?.()) return;
    const now = tops(box);
    for (const row of box.querySelectorAll(":scope > [data-key]")) {
      const by = was.get(row.dataset.key) - now.get(row.dataset.key);
      if (Math.abs(by) > 1) row.animate([{ translate: `0 ${by}px` }, { translate: "0 0" }], { id: "shuffle", duration: 420, easing: SPRING });
    }
  }, [order]);
}

window.cfMotion = { useGlide, useShuffle, still };
})();
