// College Forge ← Scoir connect.
// Loaded by the "Connect Scoir" bookmark while the student is signed in to app.scoir.com. It reads the
// student's own Scoir session and hands it only to the College Forge popup this bookmark opened, so
// Forge can look up scattergrams for them. It sends nothing anywhere else.
(function () {
  "use strict";
  var script = document.currentScript;
  var FORGE = script && script.src ? new URL(script.src).origin : null;
  var popup = window.__cfConnectPopup;
  if (location.hostname !== "app.scoir.com") { alert("Open app.scoir.com, sign in, then click the Connect Scoir bookmark again."); return; }
  if (!FORGE) return;
  if (!popup || popup.closed) { alert("College Forge couldn't open its window. Allow pop-ups for app.scoir.com and click the bookmark again."); return; }

  function readCookie(name) {
    var parts = document.cookie.split(";");
    for (var i = 0; i < parts.length; i++) {
      var kv = parts[i].trim();
      if (kv.indexOf(name + "=") === 0) return decodeURIComponent(kv.slice(name.length + 1));
    }
    return null;
  }

  var token = readCookie("bearer");
  function send() {
    if (popup.closed) return;
    if (!token) popup.postMessage({ type: "cf-connect:error", error: "You're not signed in to Scoir in this tab. Sign in, then click the bookmark again." }, FORGE);
    else popup.postMessage({ type: "cf-connect", platform: "scoir", token: token }, FORGE);
  }
  // The popup says when it's ready; only then is the session handed over, and only to Forge's origin.
  window.addEventListener("message", function onReady(event) {
    if (event.origin !== FORGE || event.source !== popup || !event.data || event.data.type !== "cf-connect:ready") return;
    window.removeEventListener("message", onReady);
    send();
  });
})();
