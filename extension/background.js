// Smart Expenses | Made by Harsh Marathe | Copyright (c) 2026 Harsh Marathe | MIT License
importScripts('shared.js');
// A notification about a product carries its link, so a click opens it.
const notify = ({ title, message, url }) => chrome.notifications.create(url ? 'open|' + url : '', { type: 'basic', iconUrl: 'icon128.png', title, message });
chrome.notifications.onClicked.addListener(id => { const url = id.split('|')[1]; if (url && checkable(url)) chrome.tabs.create({ url }); });

// Re-reads watched product pages. No cookies are sent. Some shops block this; those show as "could not check".
let checking = null;
function checkWatches(force) {
  checking = checking || (async () => {
    const { alerts } = sanitize(await chrome.storage.local.get(DEFAULTS()));
    const due = alerts.filter(a => checkable(a.url) && (force || Date.now() - a.checked > 6 * 36e5)).sort((a, b) => a.checked - b.checked).slice(0, 15);
    for (const a of due) {
      let price = null;
      try { const r = await fetch(a.url, { credentials: 'omit', signal: AbortSignal.timeout(15000) }); if (r.ok) price = readPrice(await r.text()); } catch (e) { /* offline or blocked */ }
      await run('checked', { url: a.url, price });
      await new Promise(done => setTimeout(done, 1500));
    }
    return { ok: true, count: due.length };
  })().finally(() => (checking = null));
  return checking;
}

// Live compare: reads each other shop's own search page for this product. No cookies are sent, and nothing is sent anywhere
// except the shop's search page itself. Shops whose pages need scripts to show results come back as "unreadable".
const cache = chrome.storage.session || chrome.storage.local;
async function searchShop(shop, rec, q) {
  const url = SEARCH[shop](encodeURIComponent(q).replace(/%20/g, '+'));
  try {
    const r = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(12000) });
    if (!r.ok) return { shop, url, status: 'unreadable' };
    const all = parseResults(shop, await r.text());
    if (!all.length) return { shop, url, status: 'unreadable' };
    const items = pickMatches(rec, all);
    return { shop, url, status: items.length ? 'ok' : 'none', items };
  } catch (e) { return { shop, url, status: 'unreadable' }; }
}
async function compareShops(rec, force) {
  const key = 'cmp:' + rec.url, hit = (await cache.get(key))[key];
  if (hit && !force && Date.now() - hit.at < 3 * 36e5) return hit;
  const q = shopQuery(rec), shops = Object.keys(SEARCH).filter(p => p !== rec.plat), results = [];
  for (let i = 0; i < shops.length; i += 4) results.push(...await Promise.all(shops.slice(i, i + 4).map(p => searchShop(p, rec, q))));
  const out = { ok: true, at: Date.now(), query: q, shops: results };
  await cache.set({ [key]: out });
  return out;
}

// One write at a time, so two tabs can't overwrite each other's changes.
let queue = Promise.resolve();
function run(op, p) {
  const job = queue.then(async () => {
    const { data, events, result } = applyOp(await chrome.storage.local.get(DEFAULTS()), op, p);
    await chrome.storage.local.set(data);
    events.forEach(notify);
    return result;
  });
  queue = job.catch(e => console.error(e));
  return job;
}

chrome.runtime.onMessage.addListener((m, sender, send) => {
  if (m.type === 'check') { checkWatches(true).then(send, () => send({ ok: false })); return true; }
  if (m.type === 'compare') { compareShops(m.rec, m.force).then(send, () => send({ ok: false })); return true; }
  if (m.type !== 'op') return false;
  run(m.op, m.p).then(send, e => send({ ok: false, error: String(e.message || e) }));
  return true;
});

// Reminders for return windows and the 48-hour wait list.
const schedule = async () => { if (!(await chrome.alarms.get('tick'))) chrome.alarms.create('tick', { delayInMinutes: 1, periodInMinutes: 180 }); };
chrome.runtime.onInstalled.addListener(schedule);
chrome.runtime.onStartup.addListener(schedule);
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'tick') { run('tick'); checkWatches(); } });
// Made by Harsh Marathe
