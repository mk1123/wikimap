// Reports the article in this tab and how long it has been on screen.
(() => {
  const REPORT_EVERY_MS = 5000;
  // Wikipedia writes article links both as full URLs and as paths.
  const ARTICLE_LINKS = "#mw-content-text .mw-parser-output a[href*='/wiki/']";
  const NOT_PROSE = ".navbox, .reflist, .metadata, .sidebar, .hatnote, .mw-editsection";

  const titleFromUrl = (url) => {
    const { hostname, pathname } = new URL(url, location.href);
    if (hostname !== "en.wikipedia.org" || !pathname.startsWith("/wiki/")) return null;
    return decodeURIComponent(pathname.slice(6)).replaceAll("_", " ");
  };

  const { classList } = document.body;
  const canonical = document.querySelector("link[rel=canonical]")?.href;
  const isArticle =
    classList.contains("ns-0") &&
    classList.contains("action-view") &&
    !classList.contains("page-Main_Page") &&
    !document.querySelector(".noarticletext");
  const title = isArticle && canonical ? titleFromUrl(canonical) : null;
  if (!title) return;

  const links = new Set();
  const redirectLinks = new Set();
  for (const a of document.querySelectorAll(ARTICLE_LINKS)) {
    if (a.closest(NOT_PROSE)) continue;
    const target = titleFromUrl(a.href);
    if (!target || target === title) continue;
    (a.classList.contains("mw-redirect") ? redirectLinks : links).add(target);
  }

  const visit = {
    id: crypto.randomUUID(),
    title,
    startedAt: Date.now(),
    from: document.referrer ? titleFromUrl(document.referrer) : null,
  };

  let shownMs = 0;
  let shownSince = null;
  const elapsed = () => shownMs + (shownSince === null ? 0 : performance.now() - shownSince);

  const send = (message) => {
    // The runtime disappears from open tabs when the extension is reloaded.
    if (!chrome.runtime?.id) return clearInterval(timer);
    chrome.runtime.sendMessage(message).catch(() => {});
  };
  const report = () => send({ type: "progress", visit: { ...visit, seconds: Math.floor(elapsed() / 1000) } });

  const onVisibility = () => {
    if (document.visibilityState === "visible") {
      if (!opened) open();
      shownSince ??= performance.now();
    } else if (shownSince !== null) {
      shownMs = elapsed();
      shownSince = null;
      report();
    }
  };

  // A tab opened in the background counts only once it is looked at.
  let opened = false;
  const open = () => {
    opened = true;
    visit.startedAt = Date.now();
    send({ type: "open", visit: { ...visit, seconds: 0 }, links: [...links], redirectLinks: [...redirectLinks] });
  };

  const timer = setInterval(() => shownSince !== null && report(), REPORT_EVERY_MS);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", () => opened && report());
  onVisibility();
})();
