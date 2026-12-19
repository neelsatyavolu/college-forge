import { useEffect, useRef, useState, type ReactNode } from "react";
import cfNav from "@/public/hub/nav.js";

const ICONS: Record<string, string> = cfNav.ICONS;

function NavIcon({ name }: { name: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name] ?? ICONS.home} />
    </svg>
  );
}

type Props = { theme: string; onToggleTheme: () => void; topline: string; section?: string; children: ReactNode };

export default function WorkspaceShell({ theme, onToggleTheme, topline, section = "CAREER RANKINGS", children }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [width, setWidth] = useState(1200);
  useEffect(() => {
    const resize = () => setWidth(window.innerWidth);
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  useEffect(() => {
    if (menuOpen) return cfNav.dismissMore(menuButton.current, () => setMenuOpen(false));
  }, [menuOpen]);
  const links = cfNav.navigation(width, true);
  const menuLink = (item: typeof cfNav.NAV[number]) => (
    <a key={item.id} href={"/hub/index.html#" + item.id} className="cf-nav-link"><NavIcon name={item.icon} />{item.label}</a>
  );

  const brand = <a href="/hub/index.html#today" className="cf-brand quad-brand" aria-label="Forge home">
    <svg viewBox="0 0 32 32" width="32" height="32" fill="currentColor" aria-hidden="true">
      <path d="M1 9 16 1l15 8v2H1zm3 4h5v13H4zm9 0h6v13h-6zm10 0h5v13h-5zM1 28h30v3H1z"/>
      <circle cx="16" cy="7" r="1.8" fill="var(--canvas)" />
    </svg>Forge
  </a>;

  return (
    <div className="cf-workspace quad-shell">
      <a className="cf-skip-link" href="#rankings-main">Skip to content</a>
      <header className="quad-header">
        <div className="quad-header-inner">
          {brand}
          <nav aria-label="Quick access" className="quad-links">
            {/* Career rankings is half of the List page, so the List tab is the current one here. */}
            {links.tabs.map(item => item && <a key={item.id} href={"/hub/index.html#" + item.id} aria-current={item.id === "list" && section === "CAREER RANKINGS" ? "page" : undefined}>{item.tab || item.label}</a>)}
            <div className="quad-more">
              <button ref={menuButton} type="button" className={links.tabs.some(item => item?.id === "list") && section === "CAREER RANKINGS" ? "" : "quad-current"} aria-expanded={menuOpen}
                aria-controls="quad-menu" onClick={() => setMenuOpen(v => !v)}>More
                <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>
              </button>
              <div id="quad-menu" hidden={!menuOpen}>
                <div>
                  <div className="cf-nav-group-label">Applications</div>
                  {links.work.map(menuLink)}
                  <div className="cf-nav-group-label">You</div>
                  {links.account.map(menuLink)}
                </div>
                <div>
                  <div className="cf-nav-group-label">Find colleges</div>
                  {links.colleges.map(menuLink)}
                </div>
                <div className="quad-menu-footer">
                  <a href="/rankings/methodology">Ranking methodology</a>
                  <button type="button" onClick={onToggleTheme}>{theme === "dark" ? "Light theme" : "Dark theme"}</button>
                </div>
              </div>
            </div>
          </nav>
          <a className="quad-avatar" href="/hub/index.html#profile" aria-label="Your profile"><NavIcon name="user" /></a>
        </div>
      </header>
      <div className="cf-workspace-body">
        <div className="cf-workspace-topline">
          <span>{section}</span>
          <span>{topline}</span>
        </div>
        <main id="rankings-main" className="cf-hub-main" tabIndex={-1}>{children}</main>
        <footer className="cf-workspace-footer">
          <span>College Forge</span>
          <a href="/rankings/methodology#methodology">Data sources</a>
        </footer>
      </div>
    </div>
  );
}
