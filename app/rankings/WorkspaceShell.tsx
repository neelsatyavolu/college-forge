import { useEffect, useRef, useState, type ReactNode } from "react";
import cfNav from "@/public/hub/nav.js";
import { ForgeBrand } from "../brand";

const ICONS: Record<string, string> = cfNav.ICONS;

function NavIcon({ name }: { name: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name] ?? ICONS.home} />
    </svg>
  );
}

type Props = { theme: string; onToggleTheme: () => void; children: ReactNode };

export default function WorkspaceShell({ theme, onToggleTheme, children }: Props) {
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
  const link = (item: typeof cfNav.NAV[number]) => (
    <a key={item.id} href={"/hub/index.html#" + item.id} className="fg-nav" aria-current={item.id === "list" ? "page" : undefined}><NavIcon name={item.icon} />{item.label}</a>
  );
  const brand = <ForgeBrand href="/hub/index.html#today" label="Forge home" />;
  const themeLabel = theme === "dark" ? "Light theme" : "Dark theme";

  return (
    <div className="cf-workspace fg-shell fg-shell--side">
      <a className="cf-skip-link" href="#rankings-main">Skip to content</a>
      {/* Both are in the served page and CSS shows one, so nothing jumps while the page wakes up. */}
      <aside className="fg-side fg-side--auto">
        <div className="fg-side__top">{brand}</div>
        <nav aria-label="Pages" className="fg-side__nav">
          {cfNav.GROUPS.map(group => <div key={group}>
            <div className="fg-side__group">{group}</div>
            {cfNav.NAV.filter(n => n.group === group).map(link)}
          </div>)}
        </nav>
        <div className="fg-side__foot">
          <a href="/hub/index.html#profile" className="fg-side__me"><span className="fg-avatar" aria-hidden="true"><NavIcon name="user" /></span><span>Your profile</span></a>
          <button type="button" className="cf-icon-btn" aria-label={themeLabel} title={themeLabel} onClick={onToggleTheme}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={theme === "dark" ? "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" : "M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z"} /></svg>
          </button>
        </div>
      </aside>
      <header className="fg-top fg-top--auto">
        <div className="fg-top__row">
          {brand}
          <nav aria-label="Quick access" className="fg-tabs">
            {links.tabs.map(item => item && <a key={item.id} href={"/hub/index.html#" + item.id} className="fg-tab" aria-current={item.id === "list" ? "page" : undefined}><NavIcon name={item.icon} />{item.tab || item.label}</a>)}
            <div className="fg-more">
              <button ref={menuButton} type="button" className={links.tabs.some(item => item?.id === "list") ? "" : "is-current"} aria-expanded={menuOpen}
                aria-controls="fg-menu" onClick={() => setMenuOpen(v => !v)}>
                <svg className="fg-more__dots" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10"/></svg>
                More <svg className="fg-more__caret" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m3.5 6 4.5 4.5L12.5 6"/></svg>
              </button>
              <div id="fg-menu" className="fg-menu" hidden={!menuOpen}>
                <div>
                  <div className="fg-side__group">Applications</div>
                  {links.work.map(link)}
                  <div className="fg-side__group">You</div>
                  {links.account.map(link)}
                </div>
                <div>
                  <div className="fg-side__group">Find colleges</div>
                  {links.colleges.map(link)}
                </div>
                <div className="fg-menu__foot">
                  <a href="/rankings/methodology">Ranking methodology</a>
                  <button type="button" onClick={onToggleTheme}>{themeLabel}</button>
                </div>
              </div>
            </div>
          </nav>
          <div className="fg-top__me"><a className="fg-avatar" href="/hub/index.html#profile" aria-label="Your profile"><NavIcon name="user" /></a></div>
        </div>
      </header>
      <div className="cf-workspace-body fg-body">
        <main id="rankings-main" className="cf-hub-main" tabIndex={-1}>{children}</main>
        <footer className="cf-workspace-footer"><a href="/rankings/methodology">Ranking methodology</a></footer>
      </div>
    </div>
  );
}
