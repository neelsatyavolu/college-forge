// The List tab: the Forge ranking, opened on the student's own schools.
function RankList({ tracker, data, onWorkspaceChange }) {
  const collegeOf = (app) => (app.slug && (data.colleges || []).find((c) => c.slug === app.slug)) || null;
  const chanceOf = (app) => { const o = window.cfOdds ? window.cfOdds.oddsForApp(data, app) : null; return o ? o.percent : null; };
  const extraFor = (app) => { const c = collegeOf(app); return c ? <window.EssaySchoolToggle data={data} school={c} onWorkspaceChange={onWorkspaceChange} /> : null; };
  return <window.ForgeList apps={tracker.apps} chanceOf={chanceOf} extraFor={extraFor} refreshKey={tracker.revision} shares={data.shares} onWorkspaceChange={onWorkspaceChange} />;
}
window.RankList = RankList;
