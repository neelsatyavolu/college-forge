/** The Forge mark and name, a link when it has somewhere to go. */
function ForgeBrand({ href, label }) {
  const mark = <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><path fillRule="evenodd" d="M1 9 16 1l15 8v2H1zm15-3.8a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zM4 13h5v13H4zm9 0h6v13h-6zm10 0h5v13h-5zM1 28h30v3H1z" /></svg>;
  return href ? <a href={href} className="fg-brand" aria-label={label}>{mark}Forge</a> : <span className="fg-brand">{mark}Forge</span>;
}
window.ForgeBrand = ForgeBrand;
