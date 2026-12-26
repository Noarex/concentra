// Concentra YouTube, background script.
// - macOS: the state is read from state.json, which concentra writes into the extension folder
//   (on Linux the settings come from browser policy, through chrome.storage.managed).
// - During focus it blocks the domains in "sites" (subdomains included) inside the browser and
//   reloads tabs left open on them. /etc/hosts only covers the names on its list, so a page
//   opened earlier could keep pulling data from other subdomains (stream servers etc.).
// - No step can hang: every call has a timeout, and the last result or error goes to
//   chrome.storage.local (in the service worker's console: chrome.storage.local.get(console.log)).

const TYPES = ["main_frame", "sub_frame", "stylesheet", "script", "image", "font", "object",
  "xmlhttprequest", "ping", "csp_report", "media", "websocket", "other"];
const RULE_ID = 1;

// don't wait forever if a chrome call never answers
function timed(p, ms, what) {
  return Promise.race([p, new Promise((_, reject) => setTimeout(() => reject(new Error(what + " timed out")), ms))]);
}

async function readState() {
  // macOS: state.json (the Linux package doesn't have this file)
  try {
    const r = await timed(fetch(chrome.runtime.getURL("state.json"), { cache: "no-store" }), 3000, "state.json");
    if (r.ok) return await r.json();
  } catch (_) {}
  // Linux: policy
  try {
    const p = await timed(chrome.storage.managed.get(null), 3000, "policy");
    if (p && typeof p.active === "boolean") return p;
  } catch (_) {}
  return null;
}

function matches(url, sites) {
  try {
    const h = new URL(url).hostname.toLowerCase();
    return sites.some((s) => h === s || h.endsWith("." + s));
  } catch (_) {
    return false;
  }
}

function record(info) {
  chrome.storage.local.set({ last: { time: new Date().toISOString(), ...info } }).catch(() => {});
}

let running = null, startedAt = 0;
function updateSiteRules() {
  // one update at a time, but a stuck update must not block the others forever
  if (running && Date.now() - startedAt < 15000) return running;
  startedAt = Date.now();
  running = update().finally(() => { running = null; });
  return running;
}

async function update() {
  try {
    const d = await readState();
    if (!d) { record({ error: "state could not be read" }); return; }   // unknown: leave the current rule alone
    const sites = d.active && Array.isArray(d.sites)
      ? d.sites.map((s) => String(s).toLowerCase()).filter((s) => /^[a-z0-9.-]+$/.test(s))
      : [];
    const wanted = sites.length ? [{
      id: RULE_ID, priority: 1, action: { type: "block" },
      condition: { requestDomains: sites, resourceTypes: TYPES },
    }] : [];
    const current = await timed(chrome.declarativeNetRequest.getDynamicRules(), 5000, "reading the rules");
    const same = current.length === wanted.length && (wanted.length === 0 ||
      (JSON.stringify(current[0].condition.requestDomains) === JSON.stringify(sites) &&
       JSON.stringify([...(current[0].condition.resourceTypes || [])].sort()) === JSON.stringify([...TYPES].sort())));
    if (!same) {
      await timed(chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: current.map((r) => r.id), addRules: wanted,
      }), 5000, "writing the rules");
    }
    // while blocking, leave no tab open on those sites: a reload lands on the block page
    let reloaded = 0;
    if (sites.length) {
      for (const t of await timed(chrome.tabs.query({}), 5000, "listing the tabs")) {
        if (matches(t.url || t.pendingUrl || "", sites)) { reloaded++; chrome.tabs.reload(t.id).catch(() => {}); }
      }
    }
    record({ active: !!d.active, sites: sites.length, rules: wanted.length, changed: !same, reloaded });
  } catch (e) {
    console.error("concentra:", e);
    record({ error: String(e && e.message || e) });
  }
}

// the YouTube content script asks for the state (macOS)
chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (!message || message.type !== "state") return;
  readState().then((d) => reply(d)).catch(() => reply(null));
  updateSiteRules();
  return true;
});

chrome.alarms.get("concentra").then((a) => { if (!a) chrome.alarms.create("concentra", { periodInMinutes: 0.5 }); })
  .catch(() => chrome.alarms.create("concentra", { periodInMinutes: 0.5 }));
chrome.alarms.onAlarm.addListener(updateSiteRules);
chrome.runtime.onStartup.addListener(updateSiteRules);
chrome.runtime.onInstalled.addListener(updateSiteRules);
chrome.storage.onChanged.addListener((_changes, area) => { if (area === "managed") updateSiteRules(); });
// tabs opened or redirected while blocking
chrome.tabs.onUpdated.addListener((_id, change) => { if (change.url) updateSiteRules(); });
updateSiteRules();
