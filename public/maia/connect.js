// College Forge ← Maia connect.
// Loaded by the "Connect Maia" bookmark while the student is signed in to app.maialearning.com. It reads
// the student's own Maia session (with readSession from import.js) and hands it only to the College
// Forge popup this bookmark opened, with Maia's refresh token: Maia's access tokens last an hour, and the
// refresh token lets Forge keep looking up colleges until the connection ends (at most 30 days).
(function () {
  "use strict";
  var script = document.currentScript;
  var FORGE = script && script.src ? new URL(script.src).origin : null;
  var popup = window.__cfConnectPopup;
  if (location.hostname !== "app.maialearning.com") { alert("Open app.maialearning.com, sign in, then click the Connect Maia bookmark again."); return; }
  if (!FORGE) return;
  if (!popup || popup.closed) { alert("College Forge couldn't open its window. Allow pop-ups for app.maialearning.com and click the bookmark again."); return; }

  var message = null;
  var ready = false;
  function send() {
    if (ready && message && !popup.closed) popup.postMessage(message, FORGE);
  }
  window.addEventListener("message", function onReady(event) {
    if (event.origin !== FORGE || event.source !== popup || !event.data || event.data.type !== "cf-connect:ready") return;
    window.removeEventListener("message", onReady);
    ready = true;
    send();
  });

  window.__CF_MAIA_HELPERS__ = true;
  var s = document.createElement("script");
  s.src = FORGE + "/maia/import.js?v=" + Date.now();
  s.onload = function () {
    var helpers = window.__CF_MAIA_HELPERS__;
    window.__CF_MAIA_HELPERS__ = undefined;
    var session = helpers && helpers.readSession ? helpers.readSession(localStorage) : null;
    if (!session || !session.token) {
      message = { type: "cf-connect:error", error: "You're not signed in to Maia in this tab. Sign in, then click the bookmark again." };
    } else {
      var refreshToken = null;
      var rawRefresh = localStorage.getItem("userRefreshKey");
      try { refreshToken = helpers.findJwt(JSON.parse(rawRefresh)); } catch (e) { refreshToken = helpers.findJwt(rawRefresh); }
      message = {
        type: "cf-connect", platform: "maia", token: session.token, refreshToken: refreshToken || null,
        schoolIds: session.schools.map(function (c) { return c.id; }).slice(0, 5), studentUid: session.studentUid || null,
      };
    }
    send();
  };
  s.onerror = function () { message = { type: "cf-connect:error", error: "Couldn't load College Forge's script. Try the bookmark again." }; send(); };
  document.body.appendChild(s);
})();
