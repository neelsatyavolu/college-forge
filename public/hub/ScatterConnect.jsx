const { Button } = window.CollegeForgeDesignSystem_e95e63;

// Connect Scoir or Maia once; College Forge then looks up any college's scattergram live.
const PLATFORMS = {
  scoir: { name: "Scoir", host: "app.scoir.com", blurb: "If your high school uses Scoir" },
  maia: { name: "Maia", host: "app.maialearning.com", blurb: "If your high school uses Maia Learning" },
};

/**
 * The Scoir bookmark is self-contained (no script loaded into Scoir's page): it reads the student's own
 * Scoir session and hands it only to the College Forge popup it opened, once that popup says it's ready.
 * The Maia bookmark loads /maia/connect.js, which reuses the Maia import's session reader.
 */
function connectBookmarklet(origin, platform) {
  const popup = "window.open(F+'/hub/scatter-connect.html?platform=" + platform + "','cf-connect','width=480,height=520')";
  if (platform === "scoir") {
    return "javascript:(function(){var F='" + origin + "';if(location.hostname!=='app.scoir.com'){alert('Open app.scoir.com, sign in, then click this bookmark.');return;}"
      + "var m=document.cookie.match(/(?:^|;\\s*)bearer=([^;]+)/),t=m?decodeURIComponent(m[1]):null,p=" + popup + ";"
      + "if(!p){alert('Allow pop-ups for app.scoir.com, then click the bookmark again.');return;}"
      + "window.addEventListener('message',function h(e){if(e.origin!==F||e.source!==p||!e.data||e.data.type!=='cf-connect:ready')return;window.removeEventListener('message',h);"
      + "p.postMessage(t?{type:'cf-connect',platform:'scoir',token:t}:{type:'cf-connect:error',error:'Sign in to Scoir in this tab, then click the bookmark again.'},F);});})();";
  }
  return "javascript:(function(){var F='" + origin + "';if(location.hostname!=='app.maialearning.com'){alert('Open app.maialearning.com, sign in, then click this bookmark.');return;}"
    + "window.__cfConnectPopup=" + popup + ";var s=document.createElement('script');s.src=F+'/maia/connect.js?v='+Date.now();document.body.appendChild(s);})();";
}

/** A draggable bookmark. React warns on javascript: hrefs in JSX, so the link is set directly. */
function BookmarkButton({ platform }) {
  const linkRef = React.useRef(null);
  const [copied, setCopied] = React.useState(false);
  const code = connectBookmarklet(window.location.origin, platform);
  React.useEffect(() => { if (linkRef.current) linkRef.current.setAttribute("href", code); }, [code]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); }
  };
  return (
    <span>
      <a ref={linkRef} onClick={(e) => e.preventDefault()} className="fg-btn fg-btn--primary fg-btn--sm" style={{ cursor: "grab" }}>{`Connect ${PLATFORMS[platform].name}`}</a>
      {" "}<button type="button" onClick={copy} className="cf-link-btn">{copied ? "Copied" : "or copy it"}</button>
    </span>
  );
}

function ConnectSteps({ platform }) {
  const p = PLATFORMS[platform];
  return (
    <ol style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 6, fontSize: 14, color: "var(--body)", lineHeight: 1.6 }}>
      <li>Drag this to your bookmarks bar: <BookmarkButton platform={platform} /></li>
      <li>Open <a href={"https://" + p.host} target="_blank" rel="noopener noreferrer" style={{ color: "var(--ink)" }}>{p.host}</a> and sign in.</li>
      <li>Click the bookmark. A small College Forge window confirms you’re connected.</li>
    </ol>
  );
}

const PRIVACY = "College Forge keeps your sign-in encrypted for up to 30 days so it can look up schools for you, and never sees your password. The data describes real students from your school, so it stays private to your workspace and is left out of share links and exports.";

function ConnectCards() {
  return (
    <section style={{ marginBottom: 32 }}>
      <h2 className="cf-display" style={{ margin: "0 0 4px", fontSize: 18, color: "var(--ink)" }}>Connect your school’s platform</h2>
      <p style={{ margin: "0 0 12px", fontSize: 14, color: "var(--body)" }}>Connect once, then look up any college and see where past applicants from your high school landed.</p>
      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
        {["scoir", "maia"].map((platform) => (
          <div key={platform} className="fg-tile" style={{ padding: "18px 20px" }}>
            <h3 className="cf-display" style={{ margin: "0 0 4px", fontSize: 16, color: "var(--ink)" }}>{PLATFORMS[platform].name}</h3>
            <p style={{ margin: "0 0 8px", fontSize: 13, color: "var(--mute)" }}>{PLATFORMS[platform].blurb}</p>
            <ConnectSteps platform={platform} />
          </div>
        ))}
      </div>
      <p style={{ margin: "12px 0 0", fontSize: 13, color: "var(--mute)" }}>{PRIVACY}</p>
    </section>
  );
}

function ConnectedBar({ connection, onDisconnect, onRefreshList, progress, busy }) {
  const p = PLATFORMS[connection.platform];
  const end = new Date(connection.expiresAt);
  // Within a day, the time says more than the date.
  const until = end - Date.now() < 864e5 ? end.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : end.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return (
    <section style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", borderBottom: "1px solid var(--line)", padding: "0 0 12px", marginBottom: 24 }}>
      <span style={{ fontSize: 14, color: "var(--body)" }}>
        {`Connected to ${p.name} until ${until}`}
        {progress ? <span style={{ color: "var(--mute)" }}>{` · ${progress}`}</span> : null}
      </span>
      <span style={{ display: "flex", gap: 8 }}>
        <Button size="sm" variant="secondary" disabled={busy} onClick={onRefreshList}>Refresh my list</Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={onDisconnect}>Disconnect</Button>
      </span>
    </section>
  );
}

/** Shown when a lookup finds the sign-in expired: the same bookmark reconnects. */
function ReconnectBanner({ platform, message }) {
  return (
    <section role="alert" className="cf-panel">
      <p style={{ margin: "0 0 8px", fontSize: 14, color: "var(--ink)" }}>{message}</p>
      <ConnectSteps platform={platform} />
    </section>
  );
}

window.cfScatterConnect = { ConnectCards, ConnectedBar, ReconnectBanner, PLATFORMS, connectBookmarklet };
