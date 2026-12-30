// Match the static hub and share pages before first paint.
export const THEME_BOOTSTRAP = `(function () {
  var dark = false, accent = "periwinkle";
  try {
    dark = localStorage.getItem("cf.theme") === "dark";
    var saved = localStorage.getItem("cf.accent");
    if (["blue", "purple", "teal", "rose", "amber"].includes(saved)) accent = saved;
  } catch (e) {}
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  document.documentElement.setAttribute("data-accent", accent);
})();`;
