// Concentra YouTube: during focus only videos from channels on the allowlist play.
// The settings come from browser policy on Linux (chrome.storage.managed) and from the
// state.json file concentra writes on macOS: { active, channels, subscriptions }
(() => {
  "use strict";

  const UNKNOWN_MS = 3000;      // the video is blocked if its channel isn't known by then
  const REFRESH_MS = 5000;      // the settings are read again this often
  let active = false;
  let subscriptions = false;    // block the subscriptions feed too?
  let allowed = new Set();
  let unknownVideo = null, unknownSince = 0;
  let timer = null;
  const pausedByUs = new WeakSet();   // videos we paused (they resume once allowed)

  // "/@3Blue1Brown", "https://www.youtube.com/@3blue1brown/videos", "/channel/UCxx" -> "@3blue1brown" | "channel/ucxx"
  function normal(s) {
    s = String(s || "").trim();
    try { s = decodeURIComponent(s); } catch (_) {}
    s = s.toLowerCase()
      .replace(/^https?:\/\/(www\.|m\.)?youtube\.com/, "")
      .replace(/^\/+/, "")
      .replace(/[?#].*$/, "");
    const p = s.split("/");
    if (p[0].startsWith("@")) return p[0];
    if ((p[0] === "channel" || p[0] === "c" || p[0] === "user") && p[1]) return p[0] + "/" + p[1];
    return s;
  }

  function videoId() {
    const u = new URL(location.href);
    if (u.pathname === "/watch") return { type: "watch", id: u.searchParams.get("v") };
    const m = u.pathname.match(/^\/(embed|live|shorts)\/([^/?#]+)/);
    return m ? { type: m[1], id: m[2] } : null;
  }

  function findOwner(v) {
    if (v.type === "watch" || v.type === "live") {
      const flexy = document.querySelector("ytd-watch-flexy");
      // video-id must match, so the previous video's owner doesn't linger between pages
      if (!flexy || flexy.getAttribute("video-id") !== v.id) return null;
      const a = flexy.querySelector(
        "ytd-video-owner-renderer a[href], ytd-watch-metadata #owner a[href], ytd-channel-name a[href]"
      );
      return a ? normal(a.getAttribute("href")) : null;
    }
    if (v.type === "embed") {
      const a = document.querySelector("a.ytp-title-channel-logo[href], .ytp-title-channel a[href]");
      return a ? normal(a.getAttribute("href")) : null;
    }
    return null;
  }

  // ---------- block screen ----------
  const SCREEN_ID = "concentra-yt-screen";
  function showScreen(message) {
    let d = document.getElementById(SCREEN_ID);
    if (!d) {
      d = document.createElement("div");
      d.id = SCREEN_ID;
      d.style.cssText = [
        "position:fixed", "inset:0", "z-index:2147483647", "background:#0f0f0f",
        "color:#f1f1f1", "display:flex", "flex-direction:column", "align-items:center",
        "justify-content:center", "gap:12px", "font:16px/1.5 system-ui,sans-serif",
        "text-align:center", "padding:24px"
      ].join(";");
      (document.body || document.documentElement).appendChild(d);
    }
    d.innerHTML = "";
    const b = document.createElement("div");
    b.style.cssText = "font-size:28px;font-weight:600";
    b.textContent = "Focus mode";
    const m = document.createElement("div");
    m.textContent = message;
    d.append(b, m);
    pauseVideos(document);
  }
  function pauseVideos(doc) {
    for (const vid of doc.querySelectorAll("video")) {
      if (vid.paused) continue;
      try { vid.pause(); pausedByUs.add(vid); } catch (_) {}
    }
  }

  // Small windows (picture-in-picture, YouTube's pop-out player) are closed
  function closePip() {
    try { if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {}); } catch (_) {}
    try {
      const pw = window.documentPictureInPicture && window.documentPictureInPicture.window;
      if (pw) { pauseVideos(pw.document); pw.close(); }
    } catch (_) {}
  }

  function hideScreen() {
    const d = document.getElementById(SCREEN_ID);
    if (d) d.remove();
  }

  // ---------- main check ----------
  // allowed: the video on this page may play | block: block screen | browse: no screen, but no video plays
  function decide() {
    if (subscriptions && location.pathname.startsWith("/feed/subscriptions")) {
      return { type: "block", message: "The subscriptions feed is off during focus." };
    }
    const v = videoId();
    if (!v || !v.id) { unknownVideo = null; return { type: "browse" }; }
    if (v.type === "shorts") return { type: "block", message: "Shorts are off during focus." };

    const owner = findOwner(v);
    if (owner) {
      unknownVideo = null;
      return allowed.has(owner) ? { type: "allowed" }
        : { type: "block", message: "This channel isn't on the allowlist (" + owner + ")." };
    }
    // The channel hasn't loaded yet: wait briefly (no video plays), then block
    if (unknownVideo !== v.id) { unknownVideo = v.id; unknownSince = Date.now(); }
    if (Date.now() - unknownSince > UNKNOWN_MS) return { type: "block", message: "The channel couldn't be identified, so the video is blocked." };
    return { type: "browse" };
  }

  function check() {
    if (!active) { hideScreen(); return; }
    const k = decide();
    if (k.type === "allowed") {
      hideScreen();
      for (const vid of document.querySelectorAll("video")) {
        if (pausedByUs.has(vid)) { pausedByUs.delete(vid); vid.play().catch(() => {}); }
      }
      return;
    }
    closePip();
    if (k.type === "block") { showScreen(k.message); return; }
    // Home, search, channel pages: browsing is fine, but no video plays, including the
    // miniplayer and the previews that play on hover
    hideScreen();
    pauseVideos(document);
  }

  // Catch a video the moment it starts (without waiting 300 ms)
  document.addEventListener("play", (e) => {
    if (!active || !(e.target instanceof HTMLMediaElement)) return;
    if (decide().type !== "allowed") { e.target.pause(); pausedByUs.add(e.target); }
  }, true);

  function apply(settings) {
    active = !!(settings && settings.active);
    subscriptions = !!(settings && settings.subscriptions);
    allowed = new Set(((settings && settings.channels) || []).map(normal));
    if (active && !timer) timer = setInterval(check, 300);
    if (!active && timer) { clearInterval(timer); timer = null; }
    check();
  }

  function askBackground() {
    // macOS: state.json (read by the background script)
    try {
      chrome.runtime.sendMessage({ type: "state" }, (d) => {
        if (chrome.runtime.lastError) return;   // the extension is reloading; tried again later
        if (d) apply(d);                        // if it couldn't be read, keep the current state
      });
    } catch (_) { /* the extension was updated; reloading the page fixes it */ }
  }

  function loadSettings() {
    let answered = false;
    // if reading the policy gets no answer (it happens on macOS), ask the background script
    const fallback = setTimeout(() => { if (!answered) { answered = true; askBackground(); } }, 2000);
    try {
      chrome.storage.managed.get(null, (settings) => {
        if (answered) return;
        answered = true; clearTimeout(fallback);
        if (chrome.runtime.lastError) settings = {};
        // Linux: if there is a policy, it wins
        if (settings && typeof settings.active === "boolean") { apply(settings); return; }
        askBackground();
      });
    } catch (_) { answered = true; clearTimeout(fallback); askBackground(); }
  }

  chrome.storage.onChanged.addListener((_changes, area) => { if (area === "managed") loadSettings(); });
  loadSettings();
  setInterval(loadSettings, REFRESH_MS);
})();
