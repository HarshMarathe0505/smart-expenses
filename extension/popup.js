// Smart Expenses | Made by Harsh Marathe | Copyright (c) 2026 Harsh Marathe | MIT License
const $ = s => document.querySelector(s);
const load = async () => sanitize(await chrome.storage.local.get(DEFAULTS()));
const send = (op, p) => chrome.runtime.sendMessage({ type: 'op', op, p });
const link = (url, label) => `<button data-open="${esc(url)}">${esc(label)}</button>`;
let tab = 'page';
$('#dash').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('dashboard/index.html') });
document.querySelectorAll('nav button').forEach(b => b.onclick = () => { tab = b.dataset.t; draw(); });

async function draw() {
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-selected', b.dataset.t === tab));
  await ({ page: pageTab, drops: dropsTab, site: siteTab, month: monthTab })[tab](await load());
  document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => chrome.tabs.create({ url: b.dataset.open }));
}

async function pageTab() {
  let r = null;
  try { const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); r = await chrome.tabs.sendMessage(t.id, { type: 'get' }); } catch (e) {}
  if (!r || !r.verdict) { $('#v').innerHTML = '<div class="card empty">Open a product page on Amazon, Flipkart, Myntra, Ajio, Meesho, Croma, Nykaa, Tata Cliq or Reliance Digital to see its price history, other shops and trust check here.<br><br>If one is already open, reload it.</div>'; return; }
  const { rec, s, cheaper, fc, verdict: v } = r, off = rec.mrp ? Math.round((1 - rec.price / rec.mrp) * 100) : 0, tone = { ok: 'ok', mid: 'near', bad: 'bad' }[s.lvl], ftone = { buy: 'ok', wait: 'near', neutral: 'none' }[fc.call];
  $('#v').innerHTML = `<div class="card"><div class="prod">${rec.img ? `<img src="${esc(rec.img)}" alt="" referrerpolicy="no-referrer">` : ''}<div><h1>${fmt(rec.price)} ${rec.mrp ? `<s>${fmt(rec.mrp)}</s><span class="off">${off}% off</span>` : ''}</h1><p>${esc(rec.title)}</p></div></div></div>
    <div class="verdict ${v.level}"><strong>${esc(v.title)}</strong><span>${esc(v.text)}</span></div>
    <div class="grid"><div class="card ${tone}"><div class="k">Trust score</div><div class="big tone">${s.trust} <span class="k">/ 100</span></div><div class="k">${esc(s.lab)}</div></div>
    <div class="card ${ftone}"><div class="k">Forecast</div><div class="big tone">${fc.call === 'buy' ? 'Buy' : fc.call === 'wait' ? 'Wait' : 'Steady'}</div><div class="k">${fc.conf} confidence</div></div></div>
    ${cheaper ? `<div class="card ok" style="display:flex;align-items:center;gap:10px"><div style="flex:1"><b class="tone">${fmt(rec.price - cheaper.price)} cheaper on ${esc(cheaper.plat)}</b><div class="k">${fmt(cheaper.price)} for the same product</div></div>${link(cheaper.url, 'View')}</div>` : ''}
    <div class="row"><button class="p" id="bt">I bought this</button><button id="wt">Wait 48 hours</button></div>
    <h2>Price alert</h2><div class="row" style="margin-top:0"><input type="number" min="1" id="tg" value="${Math.round(rec.price * .9)}" aria-label="Alert at or below"><button id="tk">Notify me</button></div>
    <p class="mute">Open the panel on the page for the price graph, all shops and every trust check.</p>`;
  const act = (id, op, p, done) => { $(id).onclick = async () => { const res = await send(op, p()); $(id).textContent = res.duplicate ? 'Already added' : res.ok ? done : res.error; $(id).disabled = res.ok; }; };
  const item = { title: rec.title, plat: rec.plat, url: rec.url };
  act('#bt', 'addExpense', () => ({ ...item, amount: rec.price }), 'Added');
  act('#wt', 'addWish', () => ({ ...item, price: rec.price }), 'On your wait list');
  act('#tk', 'addAlert', () => ({ ...item, target: +$('#tg').value }), 'Tracking');
}

function dropsTab(d) {
  const drops = priceDrops(d.seen), watched = d.alerts;
  const li = (name, meta, right, url) => `<div class="li"><span>${esc(name.slice(0, 44))}<br><span class="meta mute">${meta}</span></span><span style="text-align:right">${right} ${url ? link(url, 'Open') : ''}</span></div>`;
  $('#v').innerHTML = `<div class="card"><h2 style="margin-top:0">Recent price drops</h2>${drops.slice(0, 6).map(x => li(x.rec.title, `${esc(x.rec.plat)}, ${fmt(x.from)} to ${fmt(x.to)}`, `<b style="color:var(--ok)">−${x.pct}%</b>`, x.rec.url)).join('') || '<p class="empty">No drops yet. They show when a product you have viewed gets cheaper.</p>'}</div>
    <div class="card"><h2 style="margin-top:0">Watching (${watched.length})</h2>${watched.slice(0, 6).map(a => li(a.title, a.hit ? '✓ Target reached' : a.last ? 'Now ' + fmt(a.last) : 'Not checked yet', `≤ ${fmt(a.target)}`, a.url)).join('') || '<p class="empty">Open a product and use the Alerts tab to watch its price.</p>'}</div>`;
}

// Is this website a shop you can trust? Checks the address itself, then asks the public domain registry how old it is.
async function siteTab() {
  let url = '';
  try { const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); url = t.url || ''; } catch (e) {}
  const mark = { ok: '✓', warn: '!', bad: '✕' }, cls = { ok: 'ok', warn: 'near', bad: 'bad', none: 'none' };
  const show = async u => {
    const r = siteCheck(u);
    if (r.level === 'none') { $('#out').innerHTML = '<p class="empty">Type a shop address, or open the shop and press this tab.</p>'; return; }
    const known = !!platformOf(r.host);
    $('#out').innerHTML = `<div class="verdict ${cls[r.level]}"><strong>${esc(r.title)}</strong><span>${esc(r.host)}</span></div>
      <div class="card">${r.checks.map(c => `<div class="ck ${cls[c.level]}"><span class="ic">${mark[c.level]}</span><div><b>${esc(c.label)}</b><span>${esc(c.detail)}</span></div></div>`).join('')}${known ? '' : '<div class="ck none" id="age"><span class="ic">…</span><div><b>Website age</b><span>Asking the public domain registry…</span></div></div>'}</div>
      <p class="mute">This checks the address and the registry only. It cannot see inside the site, so a clean result is not a guarantee.</p>`;
    if (known) return;
    const days = await domainAge(r.host), a = $('#age'); if (!a) return;
    if (days == null) { a.innerHTML = '<span class="ic">?</span><div><b>Website age</b><span>The registry did not say. Treat a shop you cannot verify with extra care.</span></div>'; return; }
    const lvl = days < 90 ? 'bad' : days < 365 ? 'warn' : 'ok';
    a.className = 'ck ' + cls[lvl];
    a.innerHTML = `<span class="ic">${mark[lvl]}</span><div><b>Website age</b><span>${days < 60 ? days + ' days old' : days < 730 ? Math.round(days / 30) + ' months old' : Math.floor(days / 365) + ' years old'}${lvl === 'bad' ? '. Brand-new shops are a common scam pattern.' : lvl === 'warn' ? '. Fairly new.' : '. Established.'}</span></div>`;
  };
  let host = ''; try { host = /^https?:/.test(url) ? new URL(url).hostname : ''; } catch (e) {}
  $('#v').innerHTML = `<div class="row" style="margin-top:0"><input id="u" placeholder="Check any shop address" value="${esc(host)}" aria-label="Website address"><button class="p" id="go" style="flex:none">Check</button></div><div id="out" style="margin-top:12px"></div>`;
  $('#go').onclick = () => show($('#u').value.trim()); $('#u').onkeydown = e => { if (e.key === 'Enter') show($('#u').value.trim()); };
  if (host) show(host);
}

function monthTab(d) {
  const s = stats(d, monthKey(Date.now())), status = monthSummary(s), pct = s.total ? Math.min(100, s.spent / s.total * 100) : 0;
  $('#v').innerHTML = `<div class="card ${status.level}">${s.total ? `<div class="k">${s.left < 0 ? 'Over your budget by' : 'Left to spend this month'}</div><h1>${fmt(Math.abs(s.left))}</h1>
    <div class="meter"><i style="width:${pct}%"></i><b style="left:${s.today / s.days * 100}%"></b></div><p class="tone">${status.text}</p>${s.day ? `<p>Safe to spend today: <b>${fmt(s.day.left)}</b></p>` : ''}`
    : `<div class="k">Spent this month</div><h1>${fmt(s.spent)}</h1><p class="tone">Set a budget in the dashboard.</p>`}</div>
    <div class="card"><h2 style="margin-top:0">Add a purchase</h2><div class="row" style="margin-top:0"><input id="en" placeholder="Item" aria-label="Item"><input id="ea" type="number" min="1" placeholder="₹" aria-label="Amount" style="max-width:90px"><button class="p" id="ad" style="flex:none">Add</button></div><div class="mute" id="err" role="alert"></div></div>`;
  $('#ad').onclick = async () => { const res = await send('addExpense', { title: $('#en').value.trim(), amount: +$('#ea').value }); if (res.ok) draw(); else $('#err').textContent = res.error; };
}
draw();
// Made by Harsh Marathe
