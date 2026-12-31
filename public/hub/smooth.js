// Smooth changes everywhere: whatever opens unfolds, whatever closes folds, and what replaces something slides in
// while the old one leaves. It watches the page, so screens only render their state and never animate it themselves.
// Opt out with data-still. What replaces a data-skeleton only fades in: its space was already held. Nothing runs under Reduce Motion or while someone
// types, scrolls or holds a key. How it should feel: DESIGN.md.
(() => {
  const SPRING = "linear(0, 0.0503, 0.1665, 0.3098, 0.4554, 0.5889, 0.7032, 0.796, 0.868, 0.9213, 0.9591, 0.9846, 1.0005, 1.0096, 1.014, 1.0152, 1.0145, 1.0127, 1.0105, 1.0083, 1.0063, 1.0046, 1.0031, 1.002, 1.0012, 1.0006, 1.0002, 1, 1)";
  const IN = 420, OUT = 200, EASE_OUT = "cubic-bezier(.3, 0, .2, 1)", EASE_LEAVE = "cubic-bezier(.4, 0, 1, 1)", EASE_EDGE = "cubic-bezier(.2, 0, 0, 1)", TRAVEL = 16;
  // More than this changing at once is a new screen of data, not something opening.
  const MOST = 40;
  const PICKABLE = ".cf-ptab, .cf-filter-pill, .cf-list-switch button, .fg-choice, .fg-essay-sort button";
  const STILL = "[data-still], .oc-thread, .cf-chat-log, .cf-essay-draft, [role=listbox], select, svg, head";
  // Revealed PINs, passwords and secret links go at once; only the space they took folds away.
  const PRIVATE = "[data-private], .fg-well code, input[type=password]";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  if (typeof Element.prototype.animate !== "function") return;

  let typedAt = -Infinity, movedAt = -Infinity, lastScroll = scrollY;
  document.addEventListener("input", e => { if (e.target.matches?.("input, textarea") && !/checkbox|radio/.test(e.target.type)) typedAt = performance.now(); }, true);
  // Enter or a click ends the typing: what it opens can move. A held key or a scroll in progress can't be animated over.
  document.addEventListener("keydown", e => { if (e.repeat) movedAt = performance.now(); else if (e.key === "Enter") typedAt = -Infinity; }, true);
  document.addEventListener("pointerdown", () => { typedAt = -Infinity; }, true);
  for (const type of ["wheel", "touchmove"]) addEventListener(type, () => { movedAt = performance.now(); }, { passive: true, capture: true });
  // The scroll position people last saw: a page change may already have jumped to the top.
  addEventListener("scroll", () => requestAnimationFrame(() => { lastScroll = scrollY; }), { passive: true });

  const isTyping = () => performance.now() - typedAt < 1000; // Long enough for search results that come back after the last letter.
  const isMoving = () => performance.now() - movedAt < 150;
  window.cfBusy = () => isTyping() || isMoving();

  const isGhost = n => n.dataset?.ghost !== undefined;
  const floats = cs => cs.position === "absolute" || cs.position === "fixed";
  const isBlock = cs => /^(block|grid|flex|list-item|flow-root)$/.test(cs.display);
  /** A block that takes its own line, so its height can open and close. */
  const stacks = (el, cs) => {
    if (!isBlock(cs)) return false;
    const up = getComputedStyle(el.parentElement);
    return !(up.display.endsWith("flex") && up.flexDirection.startsWith("row") && up.flexWrap === "nowrap");
  };

  const BOX = ["height", "minHeight", "paddingTop", "paddingBottom", "marginTop", "marginBottom", "borderTopWidth", "borderBottomWidth"];
  const sizeOf = (el, cs) => Object.fromEntries(BOX.map(k => [k, k === "height" ? el.getBoundingClientRect().height + "px" : cs[k] === "auto" ? "0px" : cs[k]]));
  const flat = el => {
    const up = getComputedStyle(el.parentElement);
    const gap = up.display.endsWith("flex") && up.flexDirection.startsWith("column") ? parseFloat(up.rowGap) || 0 : 0;
    return { ...Object.fromEntries(BOX.map(k => [k, "0px"])), marginBottom: -gap + "px" };
  };

  const opened = new WeakMap(); // Floating element → when it opened.
  function unfold(el) {
    const cs = getComputedStyle(el);
    if (floats(cs) || el.tagName === "DIALOG") {
      // Its entrance is in CSS. Opened again while it was still closing: the one on its way out goes.
      opened.set(el, performance.now());
      for (const n of [...el.parentElement.children]) if (isGhost(n) && n.className === el.className) n.remove();
      return;
    }
    if (!stacks(el, cs)) { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: "ease" }); return; }
    const full = sizeOf(el, cs);
    let from = { ...flat(el), opacity: 0 };
    // Reopened while it was still closing: carry on from where it is.
    const closing = [el.previousElementSibling, el.nextElementSibling].find(n => n && isGhost(n) && n.className === el.className);
    if (closing) { const now = getComputedStyle(closing); from = { ...sizeOf(closing, now), opacity: now.opacity }; closing.remove(); }
    el.animate([{ ...from, overflow: "clip" }, { opacity: 1, offset: .55 }, { ...full, opacity: 1, overflow: "clip" }], { duration: IN, easing: SPRING });
  }

  /** Puts a removed element back for its exit only: out of reach, out of the accessibility tree, and without ids. */
  function ghost(el, parent, before) {
    el.dataset.ghost = "";
    el.inert = true;
    el.setAttribute("aria-hidden", "true");
    for (const n of [el, ...el.querySelectorAll("[id], [name]")]) { n.removeAttribute("id"); n.removeAttribute("name"); }
    for (const n of [el, ...el.querySelectorAll(PRIVATE)]) if (n.matches(PRIVATE)) n.style.visibility = "hidden";
    parent.insertBefore(el, before && before.parentNode === parent ? before : null);
  }
  const leave = (el, frames, ms = OUT, easing = EASE_LEAVE) => {
    const a = el.animate(frames, { duration: ms, easing, fill: "forwards" });
    a.onfinish = a.oncancel = () => el.remove();
    setTimeout(() => el.remove(), ms + 200); // A hidden window never finishes its animations.
  };
  /** A sheet along the bottom goes back down behind the edge it sits on. */
  const isSheet = el => { const r = el.getBoundingClientRect(); return r.width >= innerWidth - 1 && r.bottom > innerHeight - 120; };

  /** Where a sheet closed `ms` after it opened had got to on its way up. */
  function sheetAt(el, ms) {
    if (!(ms < IN)) return "0 0";
    const up = el.animate([{ translate: "0 100%" }, { translate: "0 0" }], { duration: IN, easing: EASE_EDGE });
    up.pause();
    up.currentTime = ms;
    const at = getComputedStyle(el).translate;
    up.cancel();
    return at;
  }

  function fold(el, parent, before, openedAt = opened.get(el)) {
    ghost(el, parent, before);
    const cs = getComputedStyle(el);
    if (el.tagName === "DIALOG") {
      el.style.cssText += ";position:fixed;inset:0;margin:auto;z-index:100;box-shadow:0 0 0 200vmax var(--scrim)";
      leave(el, [{ opacity: 1 }, { opacity: 0, translate: "0 10px", scale: ".97" }], 160);
    } else if (floats(cs) && isSheet(el)) {
      const from = sheetAt(el, performance.now() - openedAt), hidden = from.split(" ")[1] || "0%";
      leave(el, [{ translate: from, clipPath: `inset(-80px 0 ${hidden})` }, { translate: "0 100%", clipPath: "inset(-80px 0 100%)" }], 220);
    } else if (floats(cs)) leave(el, [{ opacity: cs.opacity }, { opacity: 0, scale: ".97" }], 130);
    else if (stacks(el, cs)) leave(el, [{ ...sizeOf(el, cs), opacity: cs.opacity, overflow: "clip" }, { opacity: 0, offset: .7 }, { ...flat(el), opacity: 0, overflow: "clip" }], OUT, EASE_OUT);
    else el.remove();
  }

  /** `next` takes the place of `old`: the old one leaves the way the choice moved, the new one follows it in. */
  function swap(old, next, parent, [x, y]) {
    for (const g of parent.querySelectorAll(":scope > [data-ghost]")) g.remove();
    const nextStyles = next.map(el => getComputedStyle(el));
    // Hiding the new one to measure would take the cursor out of a field that just opened.
    if (next.some(el => el.contains(document.activeElement))) { next.forEach(unfold); return; }
    if (next.some((el, i) => floats(nextStyles[i])) || old.some(o => o.el.tagName === "DIALOG")) { old.forEach(o => fold(o.el, parent, o.before)); return; }
    const heights = next.map(el => el.getBoundingClientRect().height);
    // Measured where it stood, then lifted out of the flow.
    const shown = next.map(el => el.style.display);
    next.forEach(el => { el.style.display = "none"; });
    old.forEach(o => ghost(o.el, parent, o.before));
    const drift = scrollY - lastScroll;
    const rects = old.map(o => o.el.getBoundingClientRect());
    const seen = old.map(o => getComputedStyle(o.el).opacity);
    // Measured as it looked, so an entrance it was still in must not move it a second time.
    old.forEach(o => o.el.getAnimations().forEach(a => a.cancel()));
    next.forEach((el, i) => { el.style.display = shown[i]; });
    old.forEach((o, i) => {
      const r = rects[i];
      if (r.bottom + drift < 0 || r.top + drift > innerHeight) { o.el.remove(); return; }
      o.el.style.cssText += `;position:fixed;margin:0;left:${r.left}px;top:${r.top + drift}px;width:${r.width}px;height:${r.height}px;pointer-events:none;z-index:0`;
      leave(o.el, [{ opacity: seen[i] }, { opacity: 0, translate: `${-x * TRAVEL * .6}px ${-y * TRAVEL * .6}px` }], 100);
    });
    const sameShape = old.length === 1 && next.length === 1 && isBlock(nextStyles[0]);
    next.forEach((el, i) => {
      el.animate([{ translate: `${x * TRAVEL}px ${y * TRAVEL}px` }, { translate: "0px 0px" }], { duration: IN, easing: SPRING });
      // It shows as the old one clears, so the two are never both readable.
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 130, delay: 60, easing: "ease-out", fill: "backwards" });
      // What follows moves to its new place instead of jumping there.
      if (sameShape && Math.abs(rects[0].height - heights[i]) > 2) el.animate([{ height: rects[0].height + "px", overflowY: "clip" }, { height: heights[i] + "px", overflowY: "clip" }], { duration: IN, easing: SPRING });
    });
  }

  const isOn = el => el.getAttribute("aria-selected") === "true" || el.getAttribute("aria-pressed") === "true" || el.classList.contains("is-active");
  const wasOn = (el, attr, old) => attr === "class" ? /\bis-active\b/.test(old || "") : old === "true";
  const gliding = new WeakMap(); // Row of tabs → the glide running in it, in the row's own coordinates.
  /** The chosen tab's mark starts where the last one is now. Returns the direction the choice moved. */
  function glide(from, to) {
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    if (!a.width || !b.width) return [0, 0];
    const row = to.parentElement, r = row.getBoundingClientRect();
    const inRow = t => [t.left - r.left + row.scrollLeft, t.top - r.top + row.scrollTop, t.width];
    const last = gliding.get(row), end = inRow(b);
    // Picked again halfway: carry on from where the mark is, not from the tab it was heading for.
    const done = last && last.a.playState === "running" ? last.a.effect.getComputedTiming().progress : null;
    const start = done === null ? inRow(a) : last.start.map((v, i) => v + (last.end[i] - v) * done);
    if (last) last.a.cancel();
    const line = to.classList.contains("cf-ptab");
    const move = to.animate([{ translate: `${start[0] - end[0]}px ${start[1] - end[1]}px`, width: start[2] + "px" }, { translate: "0px 0px", width: end[2] + "px" }], { duration: IN, easing: SPRING, pseudoElement: line ? "::after" : "::before" });
    gliding.set(row, { a: move, start, end });
    if (row.scrollWidth > row.clientWidth) row.scrollTo({ left: to.offsetLeft - (row.clientWidth - to.offsetWidth) / 2, behavior: "smooth" });
    return Math.abs(b.left - a.left) > 1 ? [Math.sign(b.left - a.left), 0] : [0, Math.sign(b.top - a.top)];
  }

  function onChange(records) {
    if (reduced.matches || document.hidden) return;
    const on = new Map(), off = new Map(), parents = new Map();
    const pageOn = [], pageOff = [], toggled = new Set();
    let way = [0, 0];
    for (const r of records) {
      if (r.type === "attributes") {
        const el = r.target;
        if (r.attributeName === "hidden") { if (r.oldValue === null !== !el.hidden) toggled.add(el); continue; }
        if (r.attributeName === "aria-current") { if (el.matches(".fg-nav, .fg-tab")) (el.hasAttribute("aria-current") ? pageOn : pageOff).push(el); continue; }
        if (!el.matches(PICKABLE)) continue;
        const before = wasOn(el, r.attributeName, r.oldValue), now = isOn(el);
        if (before !== now) (now ? on : off).set(el.parentElement, el);
        continue;
      }
      if (r.target.nodeType !== 1) continue;
      const p = parents.get(r.target) || { added: new Set(), removed: new Map() };
      parents.set(r.target, p);
      r.removedNodes.forEach(n => { if (n.nodeType === 1 && !isGhost(n)) { if (p.added.has(n)) p.added.delete(n); else p.removed.set(n, { before: r.nextSibling, after: r.previousSibling }); } });
      r.addedNodes.forEach(n => { if (n.nodeType === 1 && !isGhost(n)) { if (p.removed.has(n)) p.removed.delete(n); else p.added.add(n); } });
    }
    // Pages come from the side their link is on: below or above in the sidebar, right or left in a bar.
    if (pageOn[0] && pageOff[0]) {
      const a = pageOff[0].getBoundingClientRect(), b = pageOn[0].getBoundingClientRect();
      way = Math.abs(b.top - a.top) > 1 ? [0, Math.sign(b.top - a.top)] : [Math.sign(b.left - a.left), 0];
    }
    if (isMoving()) return;
    for (const [row, el] of on) if (off.get(row) && el.isConnected && off.get(row).isConnected) way = glide(off.get(row), el);
    if (isTyping()) return;
    for (const el of toggled) {
      if (!el.isConnected || isGhost(el) || el.closest(STILL)) continue;
      if (!el.hidden) { unfold(el); continue; }
      const copy = el.cloneNode(true);
      copy.hidden = false;
      fold(copy, el.parentNode, el.nextSibling, opened.get(el));
    }
    const picked = on.size > 0;
    for (const [parent, { added, removed }] of parents) {
      if (!parent.isConnected || parent === document.body || parent.id === "root" || parent.closest(STILL) || parent.closest("[data-ghost]")) continue;
      const here = [...added].filter(n => n.parentNode === parent && !n.matches(STILL));
      const gone = [...removed].filter(([n]) => !n.isConnected && !n.matches(STILL)).map(([el, at]) => ({ el, ...at }));
      if ([...removed.keys()].some(n => n.dataset?.skeleton !== undefined)) { here.forEach(el => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: "ease" })); continue; }
      if (!here.length && !gone.length || here.length + gone.length > MOST) { if (picked) here.slice(0, 12).forEach(el => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 })); continue; }
      const replaced = here.length && gone.length && (picked || here.length === 1 && gone.length === 1 && isBlock(getComputedStyle(here[0]))
        && (gone[0].before === here[0].nextSibling || gone[0].after === here[0].previousSibling || gone[0].after === here[0] || gone[0].before === here[0]));
      if (replaced) { swap(gone, here, parent, way); continue; }
      gone.forEach(g => fold(g.el, parent, g.before));
      here.forEach(unfold);
    }
  }
  new MutationObserver(onChange).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["aria-selected", "aria-pressed", "aria-current", "class", "hidden"] });

  // <details> unfold in CSS where the browser can size to auto. Elsewhere (Safari, Firefox) they unfold here.
  if (!CSS.supports("interpolate-size", "allow-keywords")) document.addEventListener("click", e => {
    const summary = e.target.closest?.("summary"), box = summary?.parentElement;
    if (!box || box.tagName !== "DETAILS" || e.defaultPrevented || reduced.matches || e.target.closest("a, button, input")) return;
    e.preventDefault();
    const from = box.getBoundingClientRect().height, opening = !box.open || box.dataset.closing !== undefined;
    box.getAnimations().forEach(a => { a.onfinish = null; a.cancel(); });
    delete box.dataset.closing;
    box.open = opening;
    const to = box.getBoundingClientRect().height;
    if (!opening) { box.open = true; box.dataset.closing = ""; }
    const a = box.animate([{ height: from + "px", overflow: "clip" }, { height: to + "px", overflow: "clip" }], { duration: opening ? IN : OUT, easing: opening ? SPRING : EASE_OUT });
    a.onfinish = () => { if (!opening) { box.open = false; delete box.dataset.closing; } };
  });
})();
