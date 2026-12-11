// Popup opened by the "Connect Scoir" or "Connect Maia" bookmark. It accepts the student's session only
// from the platform tab that opened it, sends it same-origin to /api/workspace/scattergrams/connect,
// and shows the result. The session is never kept on this page after the request.
(function () {
  "use strict";

  var PLATFORMS = {
    scoir: { name: "Scoir", origin: "https://app.scoir.com" },
    maia: { name: "Maia", origin: "https://app.maialearning.com" },
  };
  var platform = new URLSearchParams(location.search).get("platform");
  var info = PLATFORMS[platform];
  var opener = window.opener;
  var done = false;
  var el = function (id) { return document.getElementById(id); };

  function setStatus(text, isError) {
    el("status").textContent = text;
    el("status").className = "status" + (isError ? " error" : "");
  }

  el("close").addEventListener("click", function () { window.close(); });
  if (!info) { setStatus("Use the Connect Scoir or Connect Maia bookmark from the Scattergrams tab.", true); return; }
  el("title").textContent = "Connect " + info.name;
  document.title = "College Forge — Connect " + info.name;
  if (!opener) { setStatus("Open " + info.name + ", sign in, then click the Connect " + info.name + " bookmark there.", true); return; }

  async function connect(message) {
    setStatus("Checking your " + info.name + " sign-in…");
    try {
      var res = await fetch("/api/workspace/scattergrams/connect", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ platform: platform, token: message.token, refreshToken: message.refreshToken || null, schoolIds: message.schoolIds, studentUid: message.studentUid }),
      });
      var json = await res.json().catch(function () { return null; });
      if (!res.ok || !json || !json.success) { setStatus((json && json.error) || "Couldn't connect. Try again.", true); return; }
      var end = new Date(json.data.expiresAt);
      // Within a day, the time says more than the date.
      var until = end - Date.now() < 864e5 ? end.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : end.toLocaleDateString(undefined, { month: "short", day: "numeric" });
      setStatus("Connected to " + info.name + " until " + until + ". You can look up any college now.");
      el("open").hidden = false;
      try { localStorage.setItem("cf.scatterConnected", String(Date.now())); } catch (e) { /* the tab refreshes on focus anyway */ }
    } catch (e) {
      setStatus("Couldn't reach College Forge. Check your connection and try again.", true);
    }
  }

  window.addEventListener("message", function (event) {
    if (done || event.origin !== info.origin || event.source !== opener) return;
    var data = event.data || {};
    if (data.type === "cf-connect:error") { done = true; setStatus(String(data.error || "Something went wrong.").slice(0, 200), true); return; }
    if (data.type !== "cf-connect" || data.platform !== platform || typeof data.token !== "string") return;
    done = true;
    connect(data);
  });

  // The bookmark's script may load after this page: keep saying "ready" until it answers.
  var tries = 0;
  var timer = setInterval(function () {
    if (done || opener.closed || ++tries > 40) {
      clearInterval(timer);
      if (!done) setStatus("Didn't hear from " + info.name + ". Click the bookmark again on the " + info.name + " tab.", true);
      return;
    }
    opener.postMessage({ type: "cf-connect:ready" }, info.origin);
  }, 500);
})();
