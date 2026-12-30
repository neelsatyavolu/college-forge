const { Button } = window.CollegeForgeDesignSystem_e95e63;
const Onboarding = window.Onboarding;
const OnboardingChat = window.OnboardingChat;

const { NAV, ICONS: NAV_ICONS } = window.cfNav;
// Tabs that were folded into others keep working as links.
const VIEW_ALIASES = { portals: "applications", overview: "applications", planner: "timeline", compare: "shortlist" };

function NavIcon({ name }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={NAV_ICONS[name] || NAV_ICONS.home} /></svg>;
}

// The hash's view, or null for none (the hub then opens Today).
function readView() {
  // "#explore/<slug>" opens a school inside Explore; the view is the part before "/".
  const raw = window.location.hash.slice(1).split("/")[0];
  const h = VIEW_ALIASES[raw] || raw;
  return NAV.some(n => n.id === h) ? h : null;
}
const { ForgeBrand } = window;
const AskIcon = () => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10 2Q11 12 20 13Q11 14 10 24Q9 14 0 13Q9 12 10 2M19 0Q19 5 24 5Q19 6 19 10Q18 6 14 5Q18 5 19 0"/></svg>;
const ThemeIcon = ({ dark }) => <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <path d={dark ? "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" : "M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z"} /></svg>;

/** Every page in its group, with one highlight that glides to the current one. */
function SideNav({ view, showBoard, link, extra }) {
  const ref = React.useRef(null);
  const glide = window.cfMotion.useGlide(ref, "[aria-current]", [view, showBoard]);
  return <nav aria-label="Pages" className="fg-side__nav" ref={ref}>{glide}
    {window.cfNav.GROUPS.map(group => <div key={group}>
      <div className="fg-side__group">{group}</div>
      {NAV.filter(n => n.group === group && (!n.needsAdmit || showBoard)).map(link)}
      {group === "You" && extra}
    </div>)}
  </nav>;
}
function TopTabs({ deps, children }) {
  const ref = React.useRef(null);
  const glide = window.cfMotion.useGlide(ref, "[aria-current], .is-current", deps);
  return <nav aria-label="Quick access" className="fg-tabs" ref={ref}>{glide}{children}</nav>;
}

function App() {
  const [account, setAccount] = React.useState(null);
  const [parentMode, setParentMode] = React.useState(false);
  const [tracker, setTrackerState] = React.useState({ revision: -1, autocheck: true, apps: [] });
  // Parallel portal checks answer out of order; keep the newest workspace revision.
  const setTracker = React.useCallback(t => { if (t) setTrackerState(cur => ((t.revision || 0) >= (cur.revision || 0) ? t : cur)); }, []);
  const reloadTracker = React.useCallback(() => window.cfApi.applications().then(j => setTrackerState(j.data)).catch(() => {}), []);
  const [data, setData] = React.useState(window.CF_DATA);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState("");
  const [hashView, setView] = React.useState(readView);
  const [hash, setHash] = React.useState(() => window.location.hash);
  const [chatOpen, setChatOpen] = React.useState(false);
  const [chatPrompt, setChatPrompt] = React.useState(null);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [width, setWidth] = React.useState(window.innerWidth);
  const menuButtonRef = React.useRef(null);
  const chatReturnFocusRef = React.useRef(null);
  const view = hashView || "today";
  const student = data.applicant?.name || account?.user?.name || "";
  const initials = student.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();
  const [theme, setTheme] = React.useState(() => document.documentElement.getAttribute("data-theme") || "light");
  const [runOnboarding, setRunOnboarding] = React.useState(false);
  // Opens the wizard by itself once per page load, so "Return to workspace" is not undone by the next refresh.
  const autoOnboardRef = React.useRef(false);
  // Deadline and essay-prompt research after onboarding: { state: "running" | "done" | "error", message }.
  const [planTask, setPlanTask] = React.useState(null);
  const mainRef = React.useRef(null);

  const toggleTheme = () => setTheme(t => {
    const next = t === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("cf.theme", next); } catch (e) {}
    return next;
  });
  const applyWorkspace = React.useCallback((ws, allowSwitch = false) => {
    if (!ws) return;
    const current = window.CF_DATA;
    if (!allowSwitch && current?.draftStorageKey && ws.draftStorageKey !== current.draftStorageKey) return;
    if (ws.draftStorageKey && ws.draftStorageKey === current?.draftStorageKey &&
        Number.isSafeInteger(ws.revision) && Number.isSafeInteger(current.revision) &&
        ws.revision < current.revision) return;
    window.CF_DATA = ws;
    setData(ws);
  }, []);
  // The server keeps the college list and the applications in step (lib/list-sync.ts), so adding or removing
  // a school on one side reloads the other.
  const ids = list => (list || []).map(x => x.id || x.slug).sort().join("|");
  const reloadWorkspace = React.useCallback(() => window.cfApi.getWorkspace().then(ws => applyWorkspace(ws)).catch(() => {}), [applyWorkspace]);
  const setTrackerAndList = React.useCallback(t => {
    if (t && ids(t.apps) !== ids(tracker.apps)) reloadWorkspace();
    setTracker(t);
  }, [setTracker, reloadWorkspace, tracker]);
  const applyWorkspaceAndTracker = React.useCallback(ws => {
    if (ws && ids(ws.colleges) !== ids(window.CF_DATA && window.CF_DATA.colleges)) reloadTracker();
    applyWorkspace(ws);
  }, [applyWorkspace, reloadTracker]);
  const switchWorkspace = React.useCallback(ws => {
    setChatOpen(false);
    setChatPrompt(null);
    applyWorkspace(ws, true);
    reloadTracker();
  }, [applyWorkspace, reloadTracker]);
  const refresh = React.useCallback(async () => {
    const requestedScope = window.CF_DATA?.draftStorageKey;
    try {
      const me = await window.cfApi.me();
      setAccount(me);
      if (!me.signedIn) { setLoading(false); return; }
      if (me.deleting) { setLoading(false); return; }
      if (window.cfWantsParentDashboard(me)) { setParentMode(true); setLoading(false); return; }
      const [ws, apps] = await Promise.all([window.cfApi.getWorkspace(), window.cfApi.applications()]);
      let setupDismissed = false;
      try { setupDismissed = localStorage.getItem("cf.setupBannerHidden." + (ws?.draftStorageKey || "local")) === "1"; } catch (e) {}
      if (me.needsOnboarding && !setupDismissed && !autoOnboardRef.current) { autoOnboardRef.current = true; setRunOnboarding(true); }
      setTrackerState(apps.data);
      if (requestedScope && requestedScope !== window.CF_DATA?.draftStorageKey) return;
      applyWorkspace(ws, true);
      setLoadError("");
    } catch (e) {
      if (requestedScope && requestedScope !== window.CF_DATA?.draftStorageKey) return;
      setLoadError("We couldn’t load your workspace. Please try again.");
    }
    setLoading(false);
  }, [applyWorkspace]);
  React.useEffect(() => { refresh(); }, [refresh]);
  React.useEffect(() => { setChatOpen(false); setChatPrompt(null); }, [data?.draftStorageKey]);
  React.useEffect(() => {
    const resize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  React.useEffect(() => {
    if (menuOpen) return window.cfNav.dismissMore(menuButtonRef.current, () => setMenuOpen(false));
  }, [menuOpen]);
  React.useEffect(() => {
    const onHash = () => {
      const raw = window.location.hash.slice(1).split("/")[0];
      const id = VIEW_ALIASES[raw] || raw;
      if (!id || NAV.some(n => n.id === id)) setView(readView());
      setHash(window.location.hash);
      setMenuOpen(false);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  React.useEffect(() => {
    document.title = `${NAV.find(n => n.id === view)?.label || "Applications"} · College Forge`;
    window.scrollTo(0, 0);
    if (mainRef.current) mainRef.current.focus({ preventScroll: true });
  }, [view]);
  // "#settings/gptzero" scrolls to the element with that id once the view has rendered it.
  // "#shortlist/<slug>" is a school's page, "#timeline/<tab>" a tab and "#explore/<id>" a school, not anchors.
  React.useEffect(() => {
    const anchor = hash.slice(1).split("/")[1];
    if (!anchor || view === "shortlist" || view === "timeline" || view === "explore") return undefined;
    let tries = 0;
    let timer = 0;
    const seek = () => {
      const el = document.getElementById(anchor);
      if (el) el.scrollIntoView({ block: "start" });
      else if (tries++ < 20) timer = setTimeout(seek, 50);
    };
    seek();
    return () => clearTimeout(timer);
  }, [view, hash, loading]);
  React.useEffect(() => {
    const escape = e => {
      if (e.key === "Escape" && !menuOpen) setChatOpen(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [menuOpen]);
  const navigate = id => {
    if (!NAV.some(n => n.id === id)) return;
    setView(id);
    setMenuOpen(false);
    if (window.location.hash !== "#" + id) window.location.hash = id;
  };
  // `opts.send`: send the prompt at once (a one-click task) instead of leaving it in the box to edit.
  const openChat = (prompt, opts) => {
    chatReturnFocusRef.current = document.activeElement;
    setMenuOpen(false);
    if (typeof prompt === "string") setChatPrompt({ text: prompt, id: Date.now(), send: Boolean(opts && opts.send) });
    setChatOpen(true);
  };
  // Lets panels outside App's props (the interest log's interview prep) start a copilot chat.
  window.cfAsk = openChat;
  const runPlanInBackground = () => {
    if (typeof window.cfRunPlanSteps !== "function") return;
    setPlanTask({ state: "running", message: "Looking up deadlines and essay prompts…" });
    window.cfRunPlanSteps(message => setPlanTask({ state: "running", message }))
      .then(({ ws, failed }) => {
        applyWorkspace(ws);
        setPlanTask({ state: "done", message: failed.length
          ? `Deadlines and prompts added, except ${failed.join(", ")}. Rebuild from Settings to retry those.`
          : "Deadlines and essay prompts added." });
      })
      .catch(e => setPlanTask({ state: "error", message: e.message || "Couldn't look up deadlines and prompts. Try Rebuild in Settings." }));
  };
  const completeOnboarding = async (ws, options) => {
    if (ws) applyWorkspace(ws); else await refresh();
    reloadTracker();
    setRunOnboarding(false);
    navigate("shortlist");
    if (options && options.buildPlan) runPlanInBackground();
  };
  // "Dismiss" on the setup banner is remembered per workspace in this browser; Settings can still start setup.
  const setupBannerKey = "cf.setupBannerHidden." + (data?.draftStorageKey || "local");
  const [setupBannerHidden, setSetupBannerHidden] = React.useState(false);
  React.useEffect(() => {
    try { setSetupBannerHidden(localStorage.getItem(setupBannerKey) === "1"); } catch (e) { setSetupBannerHidden(false); }
  }, [setupBannerKey]);
  const hideSetupBanner = () => {
    setSetupBannerHidden(true);
    try { localStorage.setItem(setupBannerKey, "1"); } catch (e) {}
  };
  const hiddenDecisions = tracker.apps.filter(a => a.decision && a.decision.state === "hidden").length;
  const admits = tracker.apps.filter(a => a.stage === "admitted").length;
  const links = window.cfNav.navigation(width, admits > 0 || view === "board");
  const wide = width >= window.cfNav.SIDEBAR;
  const newDecisions = hiddenDecisions > 0 && <span className="fg-count" aria-label={hiddenDecisions + " new"}>{hiddenDecisions}</span>;
  const menuLink = n => (
    <a key={n.id} href={"#" + n.id} className="fg-nav" aria-current={view === n.id ? "page" : undefined}>
      <NavIcon name={n.icon} />{n.label}{n.id === "decisions" && newDecisions}
    </a>
  );
  const parentLink = account?.parent?.students > 0 && <a className="fg-nav" href="/hub/index.html?view=parent"><NavIcon name="user" />Parent dashboard</a>;
  if (loading) return <div className="cf-loading-screen" role="status"><span className="fg-sweep" aria-hidden="true" />Opening your workspace…</div>;
  if (account && !account.signedIn) return <SignIn />;
  if (account && account.deleting) return <window.CfFinishDeleting email={account.user ? account.user.email : ""} />;
  if (parentMode) return <ParentDashboard account={account} brand={<ForgeBrand href="/hub/index.html?view=parent" />} theme={theme} onToggleTheme={toggleTheme} />;
  if (loadError) return <div className="cf-loading-screen"><div role="alert">{loadError}</div><Button onClick={refresh}>Try again</Button></div>;
  if (runOnboarding) return <OnboardingChat data={data} revisit={runOnboarding === "revisit"} onComplete={completeOnboarding} onCancel={async () => { await refresh(); setRunOnboarding(false); }} />;

  return (
    <div className={"cf-workspace fg-shell" + (wide ? " fg-shell--side" : "")} onClickCapture={e => {
      const a = e.target.closest && e.target.closest("a[href^='#']");
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const id = a.getAttribute("href").slice(1);
      if (NAV.some(n => n.id === id)) { e.preventDefault(); navigate(id); }
    }}>
      <a className="cf-skip-link" href="#workspace-main">Skip to content</a>
      {wide ? <aside className="fg-side">
        <div className="fg-side__top">
          <ForgeBrand href="#today" label="Forge home" />
          <button type="button" className="fg-ask cf-copilot-launch" onClick={openChat}><AskIcon />Ask Forge</button>
        </div>
        <SideNav view={view} showBoard={admits > 0 || view === "board"} link={menuLink} extra={parentLink} />
        <div className="fg-side__foot">
          <a href="#profile" className="fg-side__me" aria-label="Your profile" title={account?.user?.email || undefined}><span className="fg-avatar" aria-hidden="true">{initials || <NavIcon name="user" />}</span><span>{student || "Your profile"}</span></a>
          <button type="button" className="cf-icon-btn" aria-label={theme === "dark" ? "Light theme" : "Dark theme"} title={theme === "dark" ? "Light theme" : "Dark theme"} onClick={toggleTheme}><ThemeIcon dark={theme === "dark"} /></button>
        </div>
      </aside> : <header className="fg-top">
        <div className="fg-top__row">
          <ForgeBrand href="#today" label="Forge home" />
          <TopTabs deps={[view, width]}>
            {links.tabs.map(n => <a key={n.id} href={"#" + n.id} className="fg-tab" aria-current={view === n.id ? "page" : undefined}>
              <NavIcon name={n.icon} />{n.tab || n.label}{n.id === "decisions" && newDecisions}
            </a>)}
            <div className="fg-more">
              <button type="button" ref={menuButtonRef} aria-expanded={menuOpen} aria-controls="fg-menu" onClick={() => setMenuOpen(v => !v)}
                className={links.tabs.some(n => n.id === view) ? "" : "is-current"}>
                <svg className="fg-more__dots" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10"/></svg>
                More <svg className="fg-more__caret" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m3.5 6 4.5 4.5L12.5 6"/></svg>
              </button>
              <div id="fg-menu" className="fg-menu" hidden={!menuOpen}>
                <div>
                  <div className="fg-side__group">Applications</div>
                  {links.work.map(menuLink)}
                  <div className="fg-side__group">You</div>
                  {links.account.map(menuLink)}
                  {parentLink}
                </div>
                <div>
                  <div className="fg-side__group">Find colleges</div>
                  {links.colleges.map(menuLink)}
                </div>
                <div className="fg-menu__foot">
                  <a href="/rankings/methodology">Ranking methodology</a>
                  <button type="button" onClick={toggleTheme}>{theme === "dark" ? "Light theme" : "Dark theme"}</button>
                </div>
              </div>
            </div>
          </TopTabs>
          <nav aria-label="Account" className="fg-top__me">
            <button type="button" className="fg-ask cf-copilot-launch" aria-label="Ask Forge" onClick={openChat}><AskIcon /><span className="fg-ask__word">Ask Forge</span></button>
            <a href="#profile" className="fg-avatar" aria-label="Your profile" title={account?.user?.email || student || "Your profile"}>{initials || <NavIcon name="user" />}</a>
          </nav>
        </div>
      </header>}
      <div className="cf-workspace-body fg-body">
        <main id="workspace-main" className="cf-hub-main" ref={mainRef} tabIndex={-1}>
          {!data.onboarding?.completed && !setupBannerHidden && <div className="cf-setup-banner" role="note">
            <span>Setup isn't finished. Answer a few questions to get a starting college list.</span>
            <span>
              <Button size="sm" variant="secondary" onClick={hideSetupBanner}>Dismiss</Button>
              <Button size="sm" onClick={() => setRunOnboarding(true)}>Finish setup</Button>
            </span>
          </div>}
          {view === "today" && <Today data={data} tracker={tracker} onTrackerChange={setTracker} onWorkspaceChange={applyWorkspace} onNavigate={navigate} />}
          {view === "applications" && <Applications data={data} tracker={tracker} onTrackerChange={setTrackerAndList} onWorkspaceChange={applyWorkspace} />}
          {view === "progress" && <Progress data={data} tracker={tracker} onTrackerChange={setTrackerAndList} onWorkspaceChange={applyWorkspaceAndTracker} />}
          {view === "timeline" && <Timeline data={data} tracker={tracker} hash={hash} onWorkspaceChange={applyWorkspace} />}
          {view === "decisions" && <Decisions tracker={tracker} onTrackerChange={setTracker} onWorkspaceChange={refresh} />}
          {view === "board" && <DecisionBoard tracker={tracker} onTrackerChange={setTracker} needAid={data && data.onboarding && data.onboarding.listPrefs ? data.onboarding.listPrefs.needAid : undefined} />}
          {view === "list" && <RankList tracker={tracker} data={data} onWorkspaceChange={applyWorkspace} />}
          {view === "official" && <OfficialRankings data={data} onWorkspaceChange={refresh} />}
          {view === "profile" && <Profile data={data} onAsk={openChat} onWorkspaceChange={applyWorkspace} onRevisit={() => setRunOnboarding("revisit")} />}
          {view === "recommendations" && <Recommendations data={data} onAsk={openChat} onNavigate={navigate} onWorkspaceChange={applyWorkspaceAndTracker} onStartSetup={() => setRunOnboarding(true)} />}
          {view === "explore" && <Explore data={data} onWorkspaceChange={refresh} />}
          {view === "scattergrams" && <Scattergrams data={data} />}
          {view === "shortlist" && <Shortlist data={data} tracker={tracker} detailSlug={window.cfSchoolDetail.slugFromHash(hash)} onTrackerChange={setTrackerAndList} onAsk={openChat} onWorkspaceChange={applyWorkspaceAndTracker} onRevisit={() => setRunOnboarding("revisit")} />}
          {view === "essays" && <Essays data={data} tracker={tracker} onAsk={openChat} onWorkspaceChange={applyWorkspace} />}
          {view === "track" && <Track data={data} tracker={tracker} onAsk={openChat} onWorkspaceChange={applyWorkspace} />}
          {view === "share" && <ShareExport data={data} onWorkspaceChange={applyWorkspace} onWorkspaceSwitch={switchWorkspace} />}
          {view === "settings" && <Settings theme={theme} account={account} onToggleTheme={toggleTheme} onStartOnboarding={() => setRunOnboarding(true)} onRevisit={() => setRunOnboarding("revisit")} onWorkspaceChange={switchWorkspace} />}
        </main>
        <footer className="cf-workspace-footer"><a href="/rankings/methodology">Ranking methodology</a><a href="/rankings">Explore the data</a></footer>
      </div>
      {planTask && <div className={"cf-plan-pill" + (planTask.state === "error" ? " is-error" : "")} role="status">
        {planTask.state === "running" ? <span className="cf-onboard-spinner" aria-hidden="true" /> : <span aria-hidden="true">{planTask.state === "done" ? "✓" : "!"}</span>}
        <span>{planTask.message}</span>
        {planTask.state !== "running" && <button type="button" className="cf-icon-btn" aria-label="Dismiss" onClick={() => setPlanTask(null)}>×</button>}
      </div>}
      <div style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: 60 }}>
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
          <AiChat returnFocusRef={chatReturnFocusRef} key={data.draftStorageKey || "initial"} open={chatOpen} initialPrompt={chatPrompt} onClose={() => setChatOpen(false)} onWorkspaceChange={refresh} data={data} view={view} />
        </div>
      </div>
    </div>
  );
}
window.App = App;
