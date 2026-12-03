// Full-screen loading screen: the logo with a shine sweeping left to right.
// Shows on every page load (including refresh), when leaving for another page,
// and briefly when switching tabs in the portals (MSPLoader.flash()).
(function () {
  if (window.MSPLoader) return;
  var MASK = "url(\"data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20viewBox%3D%220%200%2064%2064%22%20fill%3D%22%230E0E0E%22%20color%3D%22%230E0E0E%22%3E%3Cpath%20d%3D%22M10%2027C10%2019%2013.5%2014.5%2019%2014.5C22.8%2014.5%2025%2017.2%2026.4%2021.5M54%2027C54%2019%2050.5%2014.5%2045%2014.5C41.2%2014.5%2039%2017.2%2037.6%2021.5%22%20fill%3D%22none%22%20stroke%3D%22currentColor%22%20stroke-width%3D%227.6%22/%3E%3Cpath%20d%3D%22M22.74%2019.98L29.21%2018.71L33.08%2049.79L30.92%2050.21ZM34.79%2018.71L41.26%2019.98L33.08%2050.21L30.92%2049.79Z%22/%3E%3Cpath%20d%3D%22M6.2%2026.6H13.8L11.8%2058.2A1.8%201.8%200%200%201%208.2%2058.2ZM50.2%2026.6H57.8L55.8%2058.2A1.8%201.8%200%200%201%2052.2%2058.2Z%22/%3E%3Ccircle%20cx%3D%2232%22%20cy%3D%228.6%22%20r%3D%225.4%22/%3E%3C/svg%3E\")";
  var css = ".msp-load{position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:var(--msp-load-bg,#F2F2F2);transition:opacity .28s ease,visibility .28s ease}" +
    ".msp-load.out{opacity:0;visibility:hidden;pointer-events:none}" +
    ".msp-load i{width:88px;height:88px;-webkit-mask:" + MASK + " center/contain no-repeat;mask:" + MASK + " center/contain no-repeat;" +
    "background:linear-gradient(100deg,var(--msp-load-ink,#0E0E0E) 0%,var(--msp-load-ink,#0E0E0E) 38%,var(--msp-load-shine,#BDBDBD) 50%,var(--msp-load-ink,#0E0E0E) 62%,var(--msp-load-ink,#0E0E0E) 100%) 0 0/300% 100%;animation:msp-shine 1.2s ease-in-out infinite}" +
    "@keyframes msp-shine{from{background-position:100% 0}to{background-position:0% 0}}" +
    ":root{--msp-load-bg:#F2F2F2;--msp-load-ink:#0E0E0E;--msp-load-shine:#BDBDBD}" +
    "@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--msp-load-bg:#0C0C0C;--msp-load-ink:#EDEDED;--msp-load-shine:#555}}" +
    ":root[data-theme=dark]{--msp-load-bg:#0C0C0C;--msp-load-ink:#EDEDED;--msp-load-shine:#555}" +
    "@media (prefers-reduced-motion:reduce){.msp-load i{animation:none}}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  var el = document.createElement("div"); el.className = "msp-load"; el.setAttribute("role", "status"); el.setAttribute("aria-label", "Loading");
  el.appendChild(document.createElement("i"));
  var shownAt = Date.now(), timer = null;
  function mount() { if (!el.parentNode) (document.body || document.documentElement).appendChild(el); }
  if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);
  // in <head> there is no body yet: put the overlay on <html> so it covers the very first paint
  if (!document.body) document.documentElement.appendChild(el);
  function show() { clearTimeout(timer); mount(); el.classList.remove("out"); shownAt = Date.now(); }
  function hide(minMs) { clearTimeout(timer); var wait = Math.max(0, (minMs || 0) - (Date.now() - shownAt)); timer = setTimeout(function () { el.classList.add("out"); }, wait); }
  window.MSPLoader = { show: show, hide: hide, flash: function (ms) { show(); hide(ms || 420); } };
  // first paint: hold briefly so the shine is seen, hide once the page is ready (never longer than 4 s)
  if (document.readyState === "complete") hide(600); else window.addEventListener("load", function () { hide(600); });
  setTimeout(function () { hide(0); }, 4000);
  // leaving for another page on this site
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || a.target === "_blank" || a.hasAttribute("download")) return;
    var u; try { u = new URL(a.href, location.href); } catch (x) { return; }
    if (u.origin !== location.origin || (u.pathname === location.pathname && u.hash)) return;
    show();
  });
  // coming back with the browser's back button restores the page from cache: hide again
  window.addEventListener("pageshow", function (e) { if (e.persisted) hide(0); });
})();
