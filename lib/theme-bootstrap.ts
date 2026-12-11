// Same bootstrap as public/hub/index.html so the saved theme applies before first paint.
export const THEME_BOOTSTRAP = `(function(){try{var s=localStorage.getItem("cf.theme");var d=s==="dark";document.documentElement.setAttribute("data-theme",d?"dark":"light");}catch(e){document.documentElement.setAttribute("data-theme","light");}})();`;
