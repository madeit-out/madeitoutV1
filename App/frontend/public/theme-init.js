// Apply the saved or system theme before first paint to avoid a flash.
// Lives in its own file (not inline in index.html) so the Content Security
// Policy can forbid inline scripts.
(function () {
  try {
    var t = localStorage.getItem("theme");
    var dark = t === "dark" || (t !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    if (dark) document.documentElement.classList.add("dark");
  } catch {
    // Storage can be blocked; fall back to the light theme.
  }
})();
