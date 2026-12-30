// "View as": another student's hub, read-only. Loaded on every page. While viewing: a bar naming them, no writes
// (even after the view expires, so their data on screen can never be saved into your workspace), and browser
// storage held in memory so theirs and yours never mix. A page opened on the other side of the switch reloads
// before it can ask for anything.
(function () {
  var marker = function () { var m = /(?:^|;\s*)forge_viewing=([^;]+)/.exec(document.cookie); return m ? m[1] : ""; };
  var started = marker();
  window.cfViewing = !!started;
  var send = window.fetch.bind(window);
  // The view started, ended or switched students since this page loaded: it holds someone else's data.
  var stale = function () { return marker() !== started; };
  var restart = function () { location.reload(); return new Promise(function () {}); };
  var refuse = function () {
    return Promise.resolve(new Response(JSON.stringify({ success: false, error: "You're viewing read-only." }), { status: 403, headers: { "content-type": "application/json" } }));
  };
  window.fetch = function (input, init) {
    var method = String((init && init.method) || (input && input.method) || "GET").toUpperCase();
    var path = new URL(typeof input === "string" ? input : input.url || String(input), location.href).pathname;
    // Starting and ending a view change the marker themselves.
    if (path === "/api/view-as") return send(input, init);
    if (stale()) return restart();
    // Signing out ends the view first, then goes through.
    if (started && path === "/api/xanom/logout") {
      return send("/api/view-as", { method: "DELETE", credentials: "same-origin" }).then(function () { return send(input, init); });
    }
    if (started && method !== "GET") return refuse();
    return send(input, init).then(function (res) { return stale() ? restart() : res; });
  };
  if (!started) return;
  // The Maia importer moves a list between accounts: not while viewing.
  if (/maia-import/.test(location.pathname)) { location.replace("/view-as"); return; }
  var memory = new Map();
  var proto = Storage.prototype;
  var read = proto.getItem;
  proto.getItem = function (k) { return k === "cf.theme" || k === "cf.accent" ? read.call(this, k) : memory.has(k) ? memory.get(k) : null; };
  proto.setItem = function (k, v) { memory.set(k, String(v)); };
  proto.removeItem = function (k) { memory.delete(k); };
  var show = function () {
    var bar = document.createElement("div");
    bar.setAttribute("role", "status");
    bar.style.cssText = "position:fixed;left:50%;bottom:84px;transform:translateX(-50%);width:max-content;z-index:2147483647;display:flex;gap:12px;align-items:center;max-width:calc(100vw - 24px);box-sizing:border-box;padding:8px 8px 8px 16px;border-radius:12px;background:var(--ink,#171c3a);color:var(--canvas,#fff);box-shadow:var(--shadow);font:500 14px/1.4 var(--font,system-ui,sans-serif)";
    var label = document.createElement("span");
    label.textContent = "Viewing a student, read-only";
    var exit = document.createElement("button");
    exit.type = "button";
    exit.textContent = "Exit";
    exit.style.cssText = "border:0;border-radius:8px;background:var(--canvas,#fff);color:var(--ink,#171c3a);font:inherit;font-weight:600;min-height:32px;padding:0 14px;cursor:pointer";
    exit.onclick = function () {
      send("/api/view-as", { method: "DELETE", credentials: "same-origin" }).then(function () { location.assign("/view-as"); });
    };
    bar.appendChild(label);
    bar.appendChild(exit);
    document.body.appendChild(bar);
    send("/api/view-as", { credentials: "same-origin" })
      .then(function (r) { return r.json(); })
      .then(function (b) {
        if (b.viewing) label.textContent = "Viewing " + (b.viewing.name || b.viewing.email) + ", read-only";
        // A leftover marker: the picker stays put, any other page goes back to it.
        else if (b.success && location.pathname !== "/view-as") location.assign("/view-as");
      })
      .catch(function () {});
  };
  if (document.body) show();
  else document.addEventListener("DOMContentLoaded", show);
})();
