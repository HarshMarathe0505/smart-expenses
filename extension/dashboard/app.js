// Smart Expenses | Made by Harsh Marathe | Copyright (c) 2026 Harsh Marathe | MIT License
// Dashboard. Works inside the extension, as a website connected to it, or on its own.
const $ = s => document.querySelector(s);
const view = $('#view');
const KEY = 'smart-expenses';
let mode = 'local', data = DEFAULTS(), memory = null, tab = 'home', editing = null, search = '', catFilter = '';
let month = monthKey(Date.now()), chart = 'month', split = 'cat', acat = 'month', profile = null, session = '';

/* ---------- where the data lives ---------- */
const pending = {};
const typing = () => /^(INPUT|SELECT)$/.test(document.activeElement.tagName) || $('#dlg').open;
window.addEventListener('message', e => {
  const m = e.data;
  if (e.source !== window || e.origin !== location.origin || !m || m.source !== 'se-ext') return;
  if (m.type === 'changed') { if (mode === 'bridge' && !typing()) refresh(); return; }
  if (pending[m.id]) { pending[m.id](m.body); delete pending[m.id]; }
});
const ask = (msg, ms = 4000) => new Promise((ok, fail) => {
  const id = uid(Date.now()); pending[id] = ok;
  setTimeout(() => { if (pending[id]) { delete pending[id]; fail(new Error('The extension did not answer. Reload this page.')); } }, ms);
  window.postMessage({ source: 'se-page', id, ...msg }, location.origin);
});
const readLocal = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return memory || {}; } };
async function read() {
  if (mode === 'extension') return sanitize(await chrome.storage.local.get(DEFAULTS()));
  if (mode === 'bridge') return sanitize(await ask({ type: 'get' }));
  return sanitize(mode === 'sample' ? memory : readLocal());
}
async function op(name, p) {
  try {
    let result;
    if (mode === 'extension') result = await chrome.runtime.sendMessage({ type: 'op', op: name, p });
    else if (mode === 'bridge') result = await ask({ type: 'op', op: name, p });
    else {
      const out = applyOp(await read(), name, p); result = out.result; memory = out.data;
      if (mode === 'local') try { localStorage.setItem(KEY, JSON.stringify(out.data)); } catch (e) { toast('This browser blocked saving. Changes last until you close the tab.'); }
      if (out.events.length) toast(out.events.map(e => e.message).join('\n'));
    }
    if (!result.ok) toast(result.error);
    await refresh(); return result;
  } catch (e) { toast(e.message); return { ok: false }; }
}
let toastTimer;
function toast(text) { const t = $('#toast'); t.textContent = text; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 5000); }
async function refresh() { data = await read(); render(); }

function sampleData() {
  const now = new Date(), d = DEFAULTS();
  d.budget = { total: 8000, cats: { Tops: 2500, Footwear: 3000, Bottoms: 2000 } }; d.settings.income = 30000; d.settings.name = 'Guest';
  d.goals = [{ id: 'g1', name: 'Trip fund', type: 'save', target: 150000, deadline: +new Date(now.getFullYear(), now.getMonth() + 7, 1), createdAt: +new Date(now.getFullYear(), now.getMonth() - 4, 1) }, { id: 'g2', name: 'Tops under ₹2,000', type: 'cap', cat: 'Tops', target: 2000, createdAt: +now }, { id: 'g3', name: 'Spend 10% less', type: 'reduce', target: 10, createdAt: +now }];
  const rows = [['Roadster cotton shirt', 'Myntra', 699], ['Puma running shoes', 'Amazon', 2499], ['Levis slim jeans', 'Flipkart', 1599], ['Cotton kurta', 'Ajio', 899], ['Graphic t-shirt', 'Meesho', 349], ['Leather belt', '', 450], ['Puffer jacket', 'Myntra', 1899]];
  for (let back = 5; back >= 0; back--) rows.forEach(([title, plat, amount], i) => {
    if ((i + back) % 2) return;
    const day = back ? 3 + i * 3 : Math.max(1, Math.ceil(now.getDate() * (i + 1) / rows.length));
    const t = Math.min(now.getTime(), new Date(now.getFullYear(), now.getMonth() - back, day, [10, 14, 20, 23, 12, 22, 9][i]).getTime());
    d.expenses.push({ id: `s${back}${i}`, t, title, plat, amount: amount + back * 40, returnBy: plat ? t + 7 * DAY : 0 });
  });
  d.wishlist = [{ id: 'w1', t: now - 3 * DAY, title: 'Nike hoodie', plat: 'Amazon', price: 2999, status: 'waiting' }, { id: 'w2', t: now - 4 * DAY, title: 'Second pair of sneakers', plat: 'Flipkart', price: 1799, status: 'skipped', doneAt: +now }];
  d.seen = [{ url: 'https://www.amazon.in/', title: 'Puma running shoes', plat: 'Amazon', price: 2499, t: +now, risk: { lvl: 'ok', lab: 'No warning signs', t: 0 }, hist: [2999, 2899, 2699, 2799, 2499].map((p, i) => ({ t: now - (5 - i) * DAY, p })) }];
  d.coupons = [{ id: 'k1', code: 'WELCOME200', plat: 'Myntra', note: '', used: 3, fails: 1, saved: 600 }];
  return sanitize(d);
}

/* ---------- small building blocks ---------- */
const monthName = (k, opts = { month: 'short' }) => new Date(k + '-02').toLocaleDateString('en-IN', opts);
const date = t => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const ICONS = {
  wallet: '<path d="M3 7a2 2 0 012-2h13v4M3 7v11a2 2 0 002 2h15V9H5a2 2 0 01-2-2zM16 14h2"/>', receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>', chart: '<path d="M4 20V11M10 20V4M16 20v-6M22 20H2"/>',
  star: '<path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.3l1.1-6.2L3 9.7l6.2-.9z"/>', shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>', bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>', calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>', bag: '<path d="M6 8h12l1 12H5zM9 8a3 3 0 016 0"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8zM7.5 8.5h.01"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', moon: '<path d="M20 14A8 8 0 1110 4a6.5 6.5 0 0010 10z"/>',
  refresh: '<path d="M20 11a8 8 0 00-14.5-3.5M4 4v4h4M4 13a8 8 0 0014.5 3.5M20 20v-4h-4"/>', target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', alert: '<path d="M12 8v5M12 16.5h.01"/><path d="M10.3 3.9L2.4 17.5A2 2 0 004.1 20.5h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/>',
  spark: '<path d="M12 3l2 5.5 5.5 2-5.5 2L12 18l-2-5.5-5.5-2 5.5-2z"/><path d="M19 3v4M17 5h4"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>'
};
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ICONS.wallet}</svg>`;
// Picks a fitting icon from a tile's label.
const iconFor = l => [[/safe/i, 'bolt'], [/month-end|likely/i, 'trend'], [/compared/i, 'calendar'], [/skipped|left|discipline/i, 'shield'], [/average/i, 'receipt'], [/all time/i, 'chart'], [/biggest/i, 'star'], [/shop/i, 'bag'],
  [/categor|coupon/i, 'tag'], [/every/i, 'clock'], [/busiest|weekend/i, 'calendar'], [/night/i, 'moon'], [/return/i, 'refresh'], [/budget/i, 'target']].find(([r]) => r.test(l));
const iconOf = l => (iconFor(l) || [0, 'wallet'])[1];
// A circular progress gauge. Rotated so it starts at the top.
const ring = (pct, o = {}) => { const r = 46, c = 2 * Math.PI * r, d = Math.max(0, Math.min(100, pct)) / 100 * c; return `<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="${r}" fill="none" stroke="${o.track || 'var(--surface2)'}" stroke-width="${o.w || 11}"/><circle cx="60" cy="60" r="${r}" fill="none" stroke="${o.color || 'var(--accent)'}" stroke-width="${o.w || 11}" stroke-linecap="round" stroke-dasharray="${d} ${c}" style="filter:drop-shadow(0 0 7px ${o.glow || o.color || 'var(--accent)'})"/></svg>`; };
const catColor = c => PAL[Math.max(0, CATN.indexOf(c)) % PAL.length];
const empty = text => `<p class="empty">${text}</p>`;
const nameLink = o => (o.url ? `<a href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">${esc(o.title)}</a>` : esc(o.title));
const options = (list, sel) => list.map(c => `<option ${c === sel ? 'selected' : ''}>${c}</option>`).join('');
const seg = (act, current, choices) => `<div class="seg">${choices.map(([v, l]) => `<button data-act="${act}" data-id="${v}" aria-pressed="${v === current}">${l}</button>`).join('')}</div>`;
const row = (main, sub, amount, buttons = '', cls = '', lead = '') => `<div class="row ${cls}">${lead}<div class="main"><span>${main}</span><span class="mute">${sub}</span></div><b>${amount}</b>${buttons ? `<div class="btns">${buttons}</div>` : ''}</div>`;
const button = (act, id, label) => `<button class="s" data-act="${act}" data-id="${id}">${label}</button>`;
function niceMax(v) { const p = 10 ** Math.floor(Math.log10(v || 1)); return [1, 2, 4, 5, 8, 10].map(m => m * p).find(m => m >= v) || 10 * p; }
const axis = v => (v >= 1000 ? `₹${+(v / 1000).toFixed(1)}K` : `₹${v}`);

const H = 220, L = 46, R = 8, T = 10, B = 24;
let W = 640;
// Charts are drawn at their card's real width, so text stays the same size on every screen.
const fit = () => { W = Math.max(260, Math.min(view.clientWidth, 920) - 40); };
function frame(max, inner, label) {
  const grid = [0, .5, 1].map(f => { const y = H - B - f * (H - T - B); return `<line class="gl" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text x="${L - 8}" y="${y + 4}" text-anchor="end">${axis(Math.round(max * f))}</text>`; }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${grid}${inner}</svg>`;
}
const table = (head, rows) => `<details><summary>Show as table</summary><table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></details>`;
function paceChart(s) {
  fit();
  const max = niceMax(Math.max(s.total, s.cumulative[s.days - 1], 100)), x = i => L + i / (s.days - 1) * (W - L - R), y = v => H - B - v / max * (H - T - B);
  const pts = s.cumulative.slice(0, s.today).map((v, i) => `${x(i)},${y(v)}`), n = pts.length, pace = i => s.total * (i + 1) / s.days, step = (W - L - R) / (s.days - 1);
  let inner = [1, 8, 15, 22, s.days].map(d => `<text x="${x(d - 1)}" y="${H - 6}" text-anchor="middle">${d}</text>`).join('');
  if (s.total) inner += `<line class="pace" x1="${x(0)}" y1="${y(pace(0))}" x2="${x(s.days - 1)}" y2="${y(s.total)}"/>`;
  if (n) inner += `<polygon class="wash" points="${x(0)},${y(0)} ${pts.join(' ')} ${x(n - 1)},${y(0)}"/><polyline class="ln" points="${pts.join(' ')}"/><circle class="dot" r="5" cx="${x(n - 1)}" cy="${y(s.cumulative[n - 1])}"/>`;
  inner += s.cumulative.map((v, i) => `<rect class="hit" x="${x(i) - step / 2}" y="${T}" width="${step}" height="${H - T - B}" data-tip="Day ${i + 1}${i < s.today ? `\nSpent so far ${fmt(v)}\nThat day ${fmt(s.daily[i])}` : ''}${s.total ? `\nEven pace ${fmt(pace(i))}` : ''}"/>`).join('');
  return (s.total ? '<div class="legend"><span><i></i>You</span><span><i class="g"></i>Even pace</span></div>' : '') + frame(max, inner, 'Running total this month') +
    table(['Day', 'Spent', 'Total'], s.daily.map((v, i) => [i + 1, fmt(v), fmt(s.cumulative[i])]).filter((r, i) => s.daily[i]));
}
function trendChart(s) {
  fit();
  const max = niceMax(Math.max(...s.trend.map(r => r[1]), 100)), slot = (W - L - R) / s.trend.length;
  return frame(max, s.trend.map(([k, v], i) => {
    const cx = L + slot * (i + .5), h = v / max * (H - T - B), base = H - B, r = Math.min(4, h);
    return (h ? `<path class="mk" d="M${cx - 12},${base}v${-(h - r)}q0,${-r} ${r},${-r}h${24 - 2 * r}q${r},0 ${r},${r}v${h - r}z"/>` : '') +
      (i === s.trend.length - 1 && v ? `<text x="${cx}" y="${base - h - 6}" text-anchor="middle">${fmt(v)}</text>` : '') +
      `<text x="${cx}" y="${H - 6}" text-anchor="middle">${monthName(k)}</text><rect class="hit" x="${cx - slot / 2}" y="${T}" width="${slot}" height="${H - T - B}" data-tip="${monthName(k, { month: 'long', year: 'numeric' })}\n${fmt(v)}"/>`;
  }).join(''), 'Spending over six months') + table(['Month', 'Spent'], s.trend.map(([k, v]) => [monthName(k, { month: 'long' }), fmt(v)]));
}
// With a budget the bar shows how much of it is used; without one, size relative to the biggest row.
function bars(rows) {
  const max = Math.max(...rows.map(r => r.v), 1), limits = rows.some(r => r.cap);
  return rows.length ? rows.map(r => {
    const over = r.cap && r.v > r.cap, pct = r.cap ? Math.min(100, r.v / r.cap * 100) : r.v / max * 100;
    return `<div class="hbar"><div><span>${esc(r.k)}</span><span><b>${fmt(r.v)}</b>${r.cap ? ` <span class="${over ? 'alert' : 'mute'}">${over ? `⚠ ${fmt(r.v - r.cap)} over` : `of ${fmt(r.cap)}`}</span>` : ''}${limits && !r.cap ? ' <span class="mute">no limit</span>' : ''}</span></div>${limits && !r.cap ? '' : `<div class="meter ${over ? 'over' : ''}"><i style="width:${pct}%"></i></div>`}</div>`;
  }).join('') : empty('Nothing spent in this month.');
}

/* ---------- screens ---------- */
const purchaseRow = (e, full) => row(nameLink(e), `${date(e.t)}, ${e.cat}${e.plat ? ' from ' + esc(e.plat) : ''}${e.returned ? ', returned' : ''}`, fmt(e.amount),
  full ? button('edit', e.id, 'Edit') + button('return', e.id, e.returned ? 'Undo return' : 'Returned') + button('del', e.id, 'Delete') : '', e.returned ? 'ret' : '',
  `<span class="rav" style="--c:${catColor(e.cat)}">${esc((e.plat || e.title || '?')[0].toUpperCase())}</span>`);

function hero(s) {
  const status = monthSummary(s), mname = monthName(month, { month: 'long', year: 'numeric' });
  if (!s.total) return `<section class="hero none"><div><p class="eyebrow">${mname}</p><h1>${fmt(s.spent)}</h1><p class="of">spent so far</p><p class="status">${ic('target')} What is your monthly shopping budget?</p>
    <form class="setup" id="setup"><input type="number" name="total" min="1" required placeholder="₹ 5000" aria-label="Monthly budget in rupees"><button class="p">Set budget</button></form></div></section>`;
  const pct = Math.min(100, s.spent / s.total * 100), used = Math.round(s.spent / s.total * 100);
  return `<section class="hero ${status.level}"><div><p class="eyebrow">${s.left < 0 ? 'Over budget' : s.current ? 'Left to spend' : 'Left unspent'} · ${mname}</p><h1>${fmt(Math.abs(s.left))}</h1>
    <p class="status">${ic(status.level === 'ok' ? 'check' : 'alert')} ${status.text}</p>
    <div class="meter" role="img" aria-label="${used}% of budget used"><i style="width:${pct}%"></i>${s.current ? `<b style="left:${s.today / s.days * 100}%" data-tip="Today"></b>` : ''}</div>
    <div class="ends"><span>${fmt(s.spent)} spent</span><span>${s.current ? 'The line marks today' : ''}</span><span>${fmt(s.total)} budget</span></div></div>
    <div class="ringbox" role="img" aria-label="${used}% of budget used">${ring(pct, { w: 9, track: 'rgba(255,255,255,.2)', color: '#fff', glow: 'rgba(255,255,255,.9)' })}<div class="rt"><b>${used}%</b><span>of budget used</span></div></div></section>`;
}
function facts(s) {
  const fact = (label, value, note) => `<div><i class="chipi">${ic(iconOf(label))}</i><span>${label}</span><em>${value}</em><span>${note}</span></div>`;
  const last = s.vsLast ? fact(s.current ? 'Compared with last month' : 'Compared with the month before', `${s.vsLast.diff > 0 ? '+' : ''}${fmt(s.vsLast.diff)}`, s.current ? `${fmt(s.vsLast.before)} by this day last month` : `${fmt(s.vsLast.before)} that month`) : fact('Compared with last month', '–', 'No earlier month yet');
  if (!s.current) return `<div class="facts">${fact('Spent', fmt(s.spent), `${s.count} purchase${s.count === 1 ? '' : 's'}`)}${last}${fact('Skipped', fmt(s.saved), 'from your wait list')}</div>`;
  const day = s.day ? fact('Safe to spend today', fmt(s.day.left), s.day.spentToday ? `after ${fmt(s.day.spentToday)} spent today` : `${s.day.daysLeft} days to go`) : fact('Safe to spend today', '–', 'Needs a budget');
  const end = s.forecast ? fact('Likely month-end total', fmt(s.forecast.amount), s.total ? (s.forecast.amount > s.total ? `⚠ ${fmt(s.forecast.amount - s.total)} over budget` : 'within budget') : 'based on your habits')
    : fact('Likely month-end total', '–', 'Needs two earlier months');
  const how = [s.day && `Today: ${fmt(s.total - s.spent + s.day.spentToday)} was left this morning. Split over ${s.day.daysLeft} days that is ${fmt(s.day.allowance)} a day, minus ${fmt(s.day.spentToday)} spent today.`,
    s.forecast && `Month-end: ${fmt(s.spent)} spent, plus ${fmt(s.forecast.rest)}, the middle value of what you spent after day ${s.today} in your last ${s.forecast.months} months.`,
    'Comparison: this month up to today against last month up to the same day. Returned items are left out everywhere.'].filter(Boolean);
  return `<div class="facts">${day}${end}${last}</div><details><summary>How these are worked out</summary>${how.map(h => `<p>${h}</p>`).join('')}</details>`;
}

function home() {
  const s = stats(data, month), now = Date.now();
  view.innerHTML = hero(s) + facts(s);
  const top3 = insights(data).filter(i => i.level !== 'ok').slice(0, 3);
  if (top3.length) view.insertAdjacentHTML('beforeend', `<section class="card"><div class="head"><h2>What to do next</h2><button class="s" data-act="go" data-id="insights">See all</button></div>${top3.map(adviceCard).join('')}</section>`);
  const cats = CATN.filter(c => s.byCat[c] || data.budget.cats[c]).map(c => ({ k: c, v: s.byCat[c] || 0, cap: data.budget.cats[c] })).sort((a, b) => b.v - a.v);
  const recent = data.expenses.filter(e => monthKey(e.t) === month).sort((a, b) => b.t - a.t).slice(0, 5);
  const closing = data.expenses.filter(e => !e.returned && e.returnBy > now).sort((a, b) => a.returnBy - b.returnBy).slice(0, 4);
  view.insertAdjacentHTML('beforeend', `<section class="card"><div class="head"><h2>${chart === 'month' ? 'Spending this month' : 'Last six months'}</h2>${seg('chart', chart, [['month', 'Month'], ['six', '6 months']])}</div><div id="chart"></div></section>
    <div class="cols"><section class="card"><div class="head"><h2>Where it went</h2>${seg('split', split, [['cat', 'Category'], ['shop', 'Shop']])}</div>${bars(split === 'cat' ? cats : s.byShop.map(([k, v]) => ({ k, v })))}</section>
    <section class="card"><div class="head"><h2>Recent purchases</h2></div>${recent.map(e => purchaseRow(e)).join('') || empty('Use “Add purchase”, or “I bought this” on a shop page.')}</section></div>
    ${closing.length && s.current ? `<section class="card"><h2>Still returnable</h2>${closing.map(e => row(nameLink(e), `Return by ${date(e.returnBy)}`, fmt(e.amount), button('return', e.id, 'Returned'))).join('')}<p class="mute">Dates come from your return-days setting. Check the shop's policy.</p></section>` : ''}`);
  $('#chart').innerHTML = chart === 'month' ? paceChart(s) : trendChart(s);
  if ($('#setup')) $('#setup').onsubmit = e => { e.preventDefault(); op('setBudget', { total: +new FormData(e.target).get('total'), cats: data.budget.cats }); };
}

function purchases() {
  view.innerHTML = `<div class="form"><label>Search<input id="q" value="${esc(search)}"></label><label>Category<select id="cf"><option value="">All</option>${options(CATN, catFilter)}</select></label></div><section class="card" id="rows"></section>`;
  const list = () => {
    const rows = data.expenses.filter(e => monthKey(e.t) === month && (!catFilter || e.cat === catFilter) && (e.title + ' ' + e.plat).toLowerCase().includes(search.toLowerCase())).sort((a, b) => b.t - a.t);
    $('#rows').innerHTML = rows.map(e => purchaseRow(e, true)).join('') || empty('No purchases match.');
  };
  list();
  $('#q').oninput = e => { search = e.target.value; list(); };
  $('#cf').onchange = e => { catFilter = e.target.value; list(); };
}

function openForm(e) {
  editing = e ? e.id : null;
  const f = $('#f'), v = f.elements;
  f.reset();
  $('#dlgTitle').textContent = e ? 'Edit purchase' : 'Add purchase';
  v.cat.innerHTML = options(CATN, e ? e.cat : 'Other'); $('#shops').innerHTML = options(Object.values(PLAT));
  v.title.value = e ? e.title : ''; v.amount.value = e ? e.amount : ''; v.plat.value = e ? e.plat : '';
  v.date.max = dayKey(Date.now()); v.date.value = dayKey(e ? e.t : Date.now());
  // Guess the category from the name, until the person picks one.
  let picked = !!e;
  v.cat.onchange = () => { picked = true; };
  v.title.oninput = () => { if (!picked) v.cat.value = category(v.title.value); };
  $('#dlg').showModal();
}
$('#f').onsubmit = async ev => {
  ev.preventDefault();
  const v = Object.fromEntries(new FormData(ev.target)), old = data.expenses.find(e => e.id === editing);
  const t = old && v.date === dayKey(old.t) ? old.t : v.date === dayKey(Date.now()) ? Date.now() : new Date(v.date + 'T12:00').getTime();
  const p = { title: v.title.trim(), amount: +v.amount, cat: v.cat, plat: v.plat.trim(), t };
  $('#dlg').close(); month = monthKey(t);
  await op(old ? 'updateExpense' : 'addExpense', old ? { ...p, id: old.id } : p);
};

function spark(hist) {
  if (hist.length < 2) return '';
  const v = hist.map(h => h.p), lo = Math.min(...v), span = Math.max(...v) - lo || 1;
  return `<svg class="spark" viewBox="0 0 110 28" data-tip="Low ${fmt(lo)}\nHigh ${fmt(Math.max(...v))}\n${v.length} price points"><polyline class="ln" points="${v.map((p, i) => `${3 + i / (v.length - 1) * 104},${25 - (p - lo) / span * 22}`).join(' ')}"/></svg>`;
}
function watch() {
  const now = Date.now(), waiting = data.wishlist.filter(w => w.status === 'waiting'), drops = priceDrops(data.seen), saved = data.coupons.reduce((s, c) => s + c.saved, 0);
  view.innerHTML = `<section class="card"><h2>Price drops</h2>${drops.slice(0, 8).map(x => row(nameLink(x.rec), `${esc(x.rec.plat)}, was ${fmt(x.from)}, ${date(x.t)}`, `${fmt(x.to)} <span style="color:var(--ok)">−${x.pct}%</span>`)).join('') || empty('When a product you have viewed gets cheaper, it shows here.')}</section>
    <section class="card"><h2>Wait list</h2>${waiting.map(w => row(nameLink(w), now - w.t >= COOL_OFF ? 'Ready to decide' : `${Math.ceil((w.t + COOL_OFF - now) / 36e5)} hours to go`, fmt(w.price), button('skip', w.id, 'Skip it') + button('buy', w.id, 'Bought it'))).join('') || empty('Press “Wait 48 hours” on a product to think it over first.')}</section>
    <section class="card"><div class="head"><h2>Watched prices</h2>${mode === 'extension' && data.alerts.length ? '<button class="s" data-act="check">Check now</button>' : ''}</div>${data.alerts.map(a => row(nameLink(a), `${a.hit ? '✓ Target reached. ' : ''}${a.last ? `Now ${fmt(a.last)}. ` : ''}${a.failed ? 'Could not check, visit the page to update.' : a.checked ? `Checked ${date(a.checked)}.` : 'Not checked yet.'}`, `≤ ${fmt(a.target)}`, button('unalert', a.id, 'Remove'))).join('') || empty('Open a product and use the Alerts tab in the panel.')}</section>
    <section class="card"><div class="head"><h2>Coupon codes</h2><span class="mute">${saved ? `${fmt(saved)} saved so far` : ''}</span></div>${data.coupons.map(c => row(esc(c.code), `${c.plat ? esc(c.plat) : 'Any shop'}${c.note ? ', ' + esc(c.note) : ''}. Worked ${c.used}, did not work ${c.fails}.`, c.saved ? fmt(c.saved) : '', button('delcoupon', c.id, 'Remove'))).join('') || empty('Save codes here. On a cart page, “Auto Coupon” tries them and keeps the best.')}
      <form class="form" id="cf2"><label>Code<input name="code" maxlength="20" required></label><label>Shop<select name="plat"><option value="">Any shop</option>${options(Object.values(PLAT).filter((p, i, a) => a.indexOf(p) === i))}</select></label><button class="p">Add code</button></form></section>
    <section class="card"><h2>Recently viewed</h2>${[...data.seen].sort((a, b) => b.t - a.t).slice(0, 20).map(r => `<div class="row"><div class="main"><span>${nameLink(r)}</span><span class="mute">${esc(r.plat)}, <span class="${r.risk.lvl === 'bad' ? 'alert' : ''}">${esc(r.risk.lab)}</span></span></div>${spark(r.hist)}<b>${fmt(r.price)}</b></div>`).join('') || empty('Products you view on supported shops appear here.')}<p class="mute">Price history covers only your own visits.</p></section>`;
}

function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
function settings() {
  const s = stats(data, monthKey(Date.now()));
  view.innerHTML = `<section class="card"><h2>About you</h2><div class="form"><label>Your name<input id="nm" maxlength="40" value="${esc(data.settings.name)}"></label><label>Monthly income in ₹ (used for savings goals)<input id="inc" type="number" min="0" value="${data.settings.income || ''}"></label><button data-act="about">Save</button></div></section>
    <section class="card"><h2>Budgets</h2><form id="b"><div class="form"><label>Monthly total in ₹<input type="number" min="0" name="total" value="${data.budget.total || ''}"></label></div>
    <p class="mute">Optional limits per category. Leave blank for none.</p><div class="form">${CATN.map(c => `<label>${c} (${fmt(s.byCat[c] || 0)} spent)<input type="number" min="0" name="${c}" value="${data.budget.cats[c] || ''}"></label>`).join('')}</div><p><button class="p">Save budgets</button></p></form></section>
    <section class="card"><h2>Return reminders</h2><div class="form"><label>Days you usually get to return (0 turns reminders off)<input type="number" id="days" min="0" max="60" value="${data.settings.returnDays}"></label><button data-act="days">Save</button></div></section>
    <section class="card"><h2>Your data</h2><p class="mute">It stays in this browser. Back it up before removing the extension.</p><div class="form"><button data-act="csv">Export CSV</button><button data-act="json">Download backup</button></div>
    <p class="mute">Restore a backup (replaces everything)</p><input type="file" id="file" accept="application/json" aria-label="Backup file"><p><button data-act="clear">Delete all data</button></p></section>`;
  $('#b').onsubmit = async e => {
    e.preventDefault(); const { total, ...cats } = Object.fromEntries(new FormData(e.target));
    if ((await op('setBudget', { total: +total, cats })).ok) toast('Budgets saved.');
  };
  $('#file').onchange = async e => {
    try {
      const parsed = JSON.parse(await e.target.files[0].text());
      if (!parsed || !Array.isArray(parsed.expenses)) throw new Error();
      if (confirm('Replace all current data with this backup?')) { if ((await op('import', { data: parsed })).ok) toast('Backup restored.'); }
    } catch (err) { toast('That file is not a Smart Expenses backup.'); }
  };
}


/* ---------- account gate: local sign-up, log-in, guest ---------- */
// This is a screen lock for the dashboard, kept in this browser. It does not encrypt your data, and nothing leaves the browser.
const profileStore = {
  async get() { if (mode === 'extension') return (await chrome.storage.local.get('profile')).profile || null; try { return JSON.parse(localStorage.getItem('se-profile')); } catch (e) { return null; } },
  async set(p) { if (mode === 'extension') { if (p) await chrome.storage.local.set({ profile: p }); else await chrome.storage.local.remove('profile'); } else try { if (p) localStorage.setItem('se-profile', JSON.stringify(p)); else localStorage.removeItem('se-profile'); } catch (e) { /* blocked */ } }
};
const b64 = u8 => btoa(String.fromCharCode(...u8)), unb64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
async function hashPw(pw, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return b64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 200000 }, key, 256)));
}
function setSession(v) { session = v; try { if (v) sessionStorage.setItem('se-in', v); else sessionStorage.removeItem('se-in'); } catch (e) { /* private window */ } }
function showGate(which) {
  const g = $('#gate'); g.hidden = false; const make = which === 'signup';
  g.innerHTML = `<div class="gc"><img src="${document.querySelector('.logo').getAttribute('src')}" alt=""><h1>${make ? 'Create your profile' : profile ? `Welcome back, ${esc(profile.name)}` : 'Welcome'}</h1>
    <p class="mute">${make ? 'A name and a password lock this dashboard in this browser. You can still use the extension without one.' : 'Log in to see your spending, or look around as a guest.'}</p>
    <form id="gf">${make ? '<label>Your name<input name="name" required maxlength="40" autocomplete="name"></label>' : ''}
    <label>Password<input name="pw" type="password" required minlength="${make ? 6 : 1}" autocomplete="${make ? 'new-password' : 'current-password'}"></label>
    ${make ? '<label>Repeat password<input name="pw2" type="password" required autocomplete="new-password"></label>' : ''}
    <div class="mute" id="gerr" role="alert"></div><button class="p">${make ? 'Create profile' : 'Log in'}</button></form>
    <button id="guest">Continue as guest</button>
    <p class="mute">${make ? '<a href="#" id="alt">I already have a profile</a>' : profile ? '<a href="#" id="forgot">Forgot password?</a>' : '<a href="#" id="alt">Create a profile</a>'}</p></div>`;
  $('#guest').onclick = () => { if (profile) setSession('guest'); else setSession('open'); start(); };
  if ($('#alt')) $('#alt').onclick = e => { e.preventDefault(); showGate(make ? 'login' : 'signup'); };
  if ($('#forgot')) $('#forgot').onclick = async e => { e.preventDefault(); if (confirm('Remove the profile lock? Your purchases and settings are kept; only the name and password are removed.')) { await profileStore.set(null); profile = null; setSession('open'); start(); } };
  $('#gf').onsubmit = async e => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)), err = $('#gerr');
    if (make) {
      if (f.pw !== f.pw2) { err.textContent = 'The passwords do not match.'; return; }
      const salt = crypto.getRandomValues(new Uint8Array(16)); profile = { name: f.name.trim(), salt: b64(salt), hash: await hashPw(f.pw, salt) };
      await profileStore.set(profile); if (mode === 'extension') await chrome.runtime.sendMessage({ type: 'op', op: 'setSettings', p: { name: profile.name } }); setSession('in'); start();
    } else if (await hashPw(f.pw, unb64(profile.salt)) === profile.hash) { setSession('in'); start(); } else err.textContent = 'That password is not right.';
  };
}
async function start() {
  $('#gate').hidden = true;
  if (profile && session === 'guest') { mode = 'sample'; memory = sampleData(); }
  label(); await refresh();
}

/* ---------- more ways to see the data ---------- */
const PAL = ['#8f7fff', '#22d3ee', '#34d399', '#fbbf24', '#fb7185', '#60a5fa', '#f472b6', '#a3e635'];
function donut(rows) {
  const total = rows.reduce((a, r) => a + r.v, 0); if (!total) return empty('Nothing to show yet.');
  let off = 25;
  const segs = rows.map((r, i) => { const pc = r.v / total * 100, el = `<circle r="15.9155" cx="21" cy="21" fill="none" stroke="${PAL[i % 8]}" stroke-width="6" stroke-dasharray="${pc} ${100 - pc}" stroke-dashoffset="${off}" data-tip="${esc(r.k)}\n${fmt(r.v)} (${Math.round(pc)}%)"/>`; off -= pc; return el; }).join('');
  return `<div class="donut"><svg viewBox="0 0 42 42" role="img" aria-label="Spending by category"><circle r="15.9155" cx="21" cy="21" fill="none" stroke="var(--line)" stroke-width="6"/>${segs}<text x="21" y="21" text-anchor="middle" class="dn">${fmt(total)}</text><text x="21" y="25.6" text-anchor="middle" class="ds">total</text></svg>
    <ul class="lg">${rows.map((r, i) => `<li><i style="background:${PAL[i % 8]}"></i><span>${esc(r.k)}</span><b>${fmt(r.v)}</b><em>${Math.round(r.v / total * 100)}%</em></li>`).join('')}</ul></div>`;
}
function colBars(labels, vals, o = {}) {
  fit(); const max = niceMax(Math.max(...vals, o.line || 0, 1)), slot = (W - L - R) / vals.length, bw = Math.min(30, slot * .62), yv = v => H - B - v / max * (H - T - B);
  const bars = vals.map((v, i) => { const cx = L + slot * (i + .5), h = v / max * (H - T - B); return `<rect class="mk${o.hi === i ? ' hot' : ''}" x="${cx - bw / 2}" y="${H - B - h}" width="${bw}" height="${Math.max(h, v ? 2 : 0)}" rx="6"/><text x="${cx}" y="${H - 6}" text-anchor="middle">${labels[i]}</text><rect class="hit" x="${cx - slot / 2}" y="${T}" width="${slot}" height="${H - T - B}" data-tip="${esc(o.tip ? o.tip(i) : labels[i] + '\n' + fmt(v))}"/>`; }).join('');
  return frame(max, bars + (o.line ? `<line class="pace" x1="${L}" x2="${W - R}" y1="${yv(o.line)}" y2="${yv(o.line)}"/>` : ''), o.label || 'Chart');
}
// A calendar of the last 26 weeks: darker squares are bigger spending days.
function heat(byDay) {
  const today = new Date(); today.setHours(12, 0, 0, 0); const start = new Date(today); start.setDate(today.getDate() - today.getDay() - 25 * 7);
  const vals = Object.values(byDay).sort((a, b) => a - b), q = f => (vals.length ? vals[Math.min(vals.length - 1, Math.floor(f * vals.length))] : 0), cut = [q(.25), q(.5), q(.75)];
  let cells = '';
  for (let w = 0; w < 26; w++) for (let dd = 0; dd < 7; dd++) {
    const dt = new Date(start); dt.setDate(start.getDate() + w * 7 + dd); if (dt > today) continue;
    const v = byDay[dayKey(dt.getTime())] || 0, lvl = !v ? 0 : v <= cut[0] ? 1 : v <= cut[1] ? 2 : v <= cut[2] ? 3 : 4;
    cells += `<rect class="hc l${lvl}" x="${w * 15}" y="${dd * 15}" width="12" height="12" rx="3" data-tip="${date(dt.getTime())}\n${v ? fmt(v) : 'No spending'}"/>`;
  }
  return `<svg class="heat" viewBox="0 0 ${26 * 15} ${7 * 15}" role="img" aria-label="Daily spending over the last 26 weeks">${cells}</svg><div class="legend heatkey"><span>Less</span>${[0, 1, 2, 3, 4].map(l => `<svg viewBox="0 0 12 12" class="k"><rect class="hc l${l}" width="12" height="12" rx="3"/></svg>`).join('')}<span>More</span></div>`;
}
const tile = (label, value, note = '') => `<div class="tile"><i class="chipi">${ic(iconOf(label))}</i><span>${label}</span><em>${value}</em>${note ? `<span>${note}</span>` : ''}</div>`;
const adviceCard = i => `<div class="adv ${{ bad: 'bad', warn: 'near', info: 'none', ok: 'ok' }[i.level]}"><span class="ai">${ic({ bad: 'x', warn: 'alert', info: 'info', ok: 'check' }[i.level])}</span><div><b>${esc(i.title)}</b><p>${esc(i.text)}</p></div>${i.label ? `<button class="s" data-act="go" data-id="${i.tab}">${esc(i.label)}</button>` : ''}</div>`;

function insightsTab() {
  const list = insights(data), s = stats(data, monthKey(Date.now())), nBad = list.filter(i => i.level === 'bad').length, nWarn = list.filter(i => i.level === 'warn').length;
  view.innerHTML = `<section class="card"><div class="head"><h2>What to do next</h2><span class="mute">${nBad ? `${nBad} urgent` : nWarn ? `${nWarn} to watch` : 'All clear'}</span></div>
    ${list.map(adviceCard).join('') || empty('Nothing needs attention. Add purchases and a budget to get advice.')}</section>
    ${data.budget.total && s.current ? `<section class="card"><h2>Your month in numbers</h2><div class="tiles">${tile('Spent so far', fmt(s.spent), `${Math.round(s.spent / s.total * 100)}% of budget`)}${tile(s.left < 0 ? 'Over budget' : 'Left', fmt(Math.abs(s.left)), `${s.days - s.today + 1} days to go`)}${tile('Safe today', s.day ? fmt(s.day.left) : '–', 'to stay on budget')}${tile('Month-end estimate', s.forecast ? fmt(s.forecast.amount) : '–', s.forecast ? (s.forecast.amount > s.total ? 'over budget' : 'within budget') : 'needs 2 months')}</div></section>` : ''}`;
}

function analytics() {
  const b = behavior(data), s = stats(data, month), now = new Date();
  const months = Array.from({ length: 12 }, (_, i) => monthKey(new Date(now.getFullYear(), now.getMonth() - 11 + i, 1))), vals = months.map(k => b.byMonth[k] || 0);
  const cats = Object.entries(acat === 'month' ? s.byCat : b.byCat).map(([k, v]) => ({ k, v })).sort((x, y) => y.v - x.v);
  const hours = [['Night', 0, 6], ['Morning', 6, 12], ['Afternoon', 12, 18], ['Evening', 18, 24]].map(([l, a, z]) => [l, b.hour.slice(a, z).reduce((x, y) => x + y, 0)]);
  const busy = b.weekday.indexOf(Math.max(...b.weekday)), busyH = hours.findIndex(h => h[1] === Math.max(...hours.map(x => x[1])));
  view.innerHTML = `<div class="tiles">${tile('This month', fmt(s.spent), `${s.count} purchase${s.count === 1 ? '' : 's'}`)}${tile('Average purchase', fmt(b.avg), `typical ${fmt(b.median)}`)}${tile('All time', fmt(b.total), `${b.n} purchases`)}${tile('Biggest purchase', b.biggest[0] ? fmt(b.biggest[0].amount) : '–', b.biggest[0] ? esc(b.biggest[0].title.slice(0, 22)) : '')}</div>
    <section class="card"><div class="head"><h2>Last 12 months</h2></div>${colBars(months.map(k => monthName(k)), vals, { line: data.budget.total || 0, hi: 11, label: 'Spending by month', tip: i => `${monthName(months[i], { month: 'long', year: 'numeric' })}\n${fmt(vals[i])}` })}${data.budget.total ? '<p class="mute">The dashed line is your monthly budget.</p>' : ''}</section>
    <div class="cols"><section class="card"><div class="head"><h2>By category</h2>${seg('acat', acat, [['month', 'This month'], ['all', 'All time']])}</div>${donut(cats)}</section>
    <section class="card"><div class="head"><h2>By shop</h2></div>${bars(Object.entries(b.byShop).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([k, v]) => ({ k, v })))}</section></div>
    <div class="cols"><section class="card"><h2>Day of the week</h2>${colBars(WEEKDAYS, b.weekday, { hi: busy, label: 'Spending by weekday', tip: i => `${WEEKDAYS[i]}\n${fmt(b.weekday[i])}\n${b.weekdayN[i]} purchase${b.weekdayN[i] === 1 ? '' : 's'}` })}${b.n ? `<p class="mute">You spend most on ${['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'][busy]}.</p>` : ''}</section>
    <section class="card"><h2>Time of day</h2>${colBars(hours.map(h => h[0]), hours.map(h => h[1]), { hi: busyH, label: 'Spending by time of day' })}${b.n ? `<p class="mute">${Math.round(b.night * 100)}% of purchases were between 11 pm and 5 am.</p>` : ''}</section></div>
    <section class="card"><h2>Spending calendar</h2>${heat(b.byDay)}</section>
    <section class="card"><h2>Biggest purchases</h2>${b.biggest.map(e => purchaseRow(e)).join('') || empty('No purchases yet.')}</section>`;
}

function goalsTab() {
  const now = Date.now();
  const card = g => {
    const p = goalProgress(data, g, now), tone = { ok: 'ok', near: 'near', over: 'over', none: 'none' }[p.status], proj = g.type === 'save' && p.typical > 0 && p.saved < g.target ? `At your usual pace you reach it around ${new Date(now + Math.ceil((g.target - p.saved) / p.typical) * 30 * DAY).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}.` : '';
    const kind = { save: 'Save', cap: 'Monthly cap' + (g.cat ? ' · ' + g.cat : ''), reduce: 'Spend ' + g.target + '% less' + (g.cat ? ' · ' + g.cat : '') }[g.type] + (g.deadline ? ' · by ' + new Date(g.deadline).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '');
    return `<div class="goal ${tone}"><div class="gr">${ring(p.pct, { color: 'var(--tone)', glow: 'var(--tone)', w: 10 })}<b>${Math.round(p.pct)}%</b></div><div class="gb"><div class="gh"><b>${esc(g.name)}</b><button class="s" data-act="delgoal" data-id="${g.id}">Remove</button></div>
      <span class="gtag">${esc(kind)}</span><p>${esc(p.headline)}</p><p class="mute">${esc(p.detail)} ${proj}</p></div></div>`;
  };
  view.innerHTML = `<section class="card"><div class="head"><h2>Your goals</h2></div>${data.goals.map(card).join('') || empty('Set a target for the future: save for something, cap a category, or spend less than you usually do.')}</section>
    <section class="card"><h2>New goal</h2><form class="form" id="gform"><label>Kind<select name="type" id="gtype"><option value="save">Save money by a date</option><option value="cap">Cap monthly spending</option><option value="reduce">Spend less than usual</option></select></label>
    <label>Name<input name="name" placeholder="Trip fund" maxlength="60" required></label><label id="gtl">Target in ₹<input name="target" type="number" min="1" step="any" required></label>
    <label id="gcl" hidden>Category (optional)<select name="cat"><option value="">All spending</option>${options(CATN)}</select></label><label id="gdl">Deadline<input name="deadline" type="month"></label><button class="p">Add goal</button></form>
    <p class="mute" id="ghint">Saving is measured from your monthly income (set in Settings) minus what you spend, month by month.</p></section>`;
  const f = $('#gform'), upd = () => { const t = f.elements.type.value; $('#gcl').hidden = t === 'save'; $('#gdl').hidden = t !== 'save'; $('#gtl').firstChild.textContent = t === 'reduce' ? 'Cut by %' : 'Target in ₹'; $('#ghint').textContent = { save: 'Saving is measured from your monthly income (set in Settings) minus what you spend, month by month.', cap: 'A monthly limit for a category, or for everything.', reduce: 'Compared with your average of the last three months.' }[t]; };
  f.elements.type.onchange = upd; upd();
  f.onsubmit = e => { e.preventDefault(); const v = Object.fromEntries(new FormData(f)); op('addGoal', { type: v.type, name: v.name, target: +v.target, cat: v.cat || '', deadline: v.deadline ? new Date(+v.deadline.slice(0, 4), +v.deadline.slice(5), 0, 23, 59).getTime() : 0 }); };
}

function profileTab() {
  const b = behavior(data), me = profile && session === 'in' ? profile.name : '';
  const pct = v => Math.round(v * 100) + '%', rows = b.topCats.map(([k, v]) => ({ k, v }));
  view.innerHTML = `<section class="card profile"><div class="avatar">${esc((me || 'G')[0].toUpperCase())}</div><div class="who"><h2>${me ? esc(me) : 'Guest'}</h2><p class="mute">${me ? 'Signed in on this browser.' : profile ? 'Looking around as a guest, with sample data.' : 'Using the extension as a guest. Everything is saved in this browser.'}</p></div>
    ${me ? '<button data-act="logout">Log out</button>' : profile ? '<button class="p" data-act="login">Log in</button>' : '<button class="p" data-act="signup">Create profile</button>'}</section>
    <section class="card"><h2>Your shopping habits</h2>${b.n < 3 ? empty('Add a few purchases and your habits show up here.') : `<div class="tiles">${tile('Favourite shop', esc(b.topShops[0][0]), pct(b.topShopShare) + ' of spending')}${tile('Favourite category', esc(b.topCats[0][0]), pct(b.topCatShare) + ' of spending')}${tile('Buys something every', b.gapDays ? Math.round(b.gapDays) + ' days' : '–', `average ${fmt(b.avg)}`)}${tile('Busiest day', b.busiestDay ? b.busiestDay[0] : '–', 'by amount spent')}${tile('Late-night buying', pct(b.night), 'between 11 pm and 5 am')}${tile('Weekend buying', pct(b.weekend), 'of purchases')}${tile('Return rate', pct(b.returnRate), 'of purchases returned')}${tile('Budget record', b.budgetMonths ? `${b.withinMonths} of ${b.budgetMonths}` : '–', b.streak ? `${b.streak} month streak` : 'months within budget')}${tile('Wait-list discipline', b.discipline == null ? '–' : pct(b.discipline), b.discipline == null ? 'no decisions yet' : `skipped, saving ${fmt(b.skippedAmount)}`)}${tile('Coupons saved', fmt(b.couponSaved), 'with Auto Coupon')}</div>`}</section>
    <div class="cols"><section class="card"><h2>What you buy</h2>${bars(rows.map(r => ({ k: r.k, v: r.v })))}</section>
    <section class="card"><h2>Purchase history</h2>${historyList()}</section></div>`;
}
function historyList() {
  const list = [...data.expenses].sort((a, b) => b.t - a.t).slice(0, 14); let last = '';
  return list.map(e => { const k = monthKey(e.t), head = k !== last ? `<h3 class="mh">${monthName(k, { month: 'long', year: 'numeric' })}</h3>` : ''; last = k; return head + purchaseRow(e); }).join('') || empty('Your purchases will appear here, newest first.');
}

const shift = by => { const [y, m] = month.split('-').map(Number), k = monthKey(new Date(y, m - 1 + by, 1)); if (k <= monthKey(Date.now())) { month = k; render(); } };
const actions = {
  return: id => op('setReturned', { id, returned: !data.expenses.find(e => e.id === id).returned }),
  add: () => openForm(),
  edit: id => openForm(data.expenses.find(e => e.id === id)),
  close: () => $('#dlg').close(),
  prev: () => shift(-1),
  next: () => shift(1),
  chart: id => { chart = id; render(); },
  acat: id => { acat = id; render(); },
  go: id => { tab = id; fresh = true; render(); window.scrollTo(0, 0); },
  delgoal: id => confirm('Remove this goal?') && op('removeGoal', { id }),
  logout: () => { setSession(''); location.reload(); },
  login: () => { setSession(''); location.reload(); },
  signup: () => showGate('signup'),
  split: id => { split = id; render(); },
  del: id => confirm('Delete this purchase?') && op('deleteExpense', { id }),
  skip: id => op('resolveWish', { id, status: 'skipped' }),
  buy: id => op('resolveWish', { id, status: 'bought' }),
  unalert: id => op('removeAlert', { id }),
  delcoupon: id => op('removeCoupon', { id }),
  check: async () => { toast('Checking prices…'); await chrome.runtime.sendMessage({ type: 'check' }); toast('Prices checked.'); refresh(); },
  csv: () => download('smart-expenses.csv', '﻿' + toCSV(data.expenses), 'text/csv'),
  json: () => download('smart-expenses-backup.json', JSON.stringify(data, null, 2), 'application/json'),
  about: () => op('setSettings', { name: $('#nm').value.trim(), income: +$('#inc').value || 0 }).then(r => r.ok && toast('Saved.')),
  days: () => op('setSettings', { returnDays: +$('#days').value }).then(r => r.ok && toast('Saved.')),
  clear: () => confirm('Delete all purchases, budgets and history? This cannot be undone.') && op('clear').then(() => window.assistantReset && assistantReset()),
  sample: () => { mode = 'sample'; memory = sampleData(); label(); refresh(); },
  unsample: () => { mode = 'local'; memory = null; label(); refresh(); }
};

const TITLES = { home: ['Overview'], assistant: ['Assistant', 'Ask anything about your money'], insights: ['Insights', 'What to do next'], analytics: ['Analytics', 'Where your money goes'], goals: ['Goals', 'Plan ahead'], purchases: ['Purchases', 'Everything you bought'], watch: ['Watchlist', 'Prices and your wait list'], profile: ['Profile', 'You and your habits'], settings: ['Settings', 'Budgets, data and more'] };
let fresh = true;
function render() {
  const hr = new Date().getHours(), who = profile && session === 'in' ? profile.name : data.settings.name || '';
  $('#eyebrow').textContent = TITLES[tab][0];
  $('#greet').textContent = tab === 'home' ? `${hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening'}${who ? ', ' + who : ''}` : TITLES[tab][1];
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-selected', b.dataset.t === tab));
  $('#filters').hidden = !(tab === 'home' || tab === 'purchases');
  $('#monthLabel').textContent = monthName(month, { month: 'long', year: 'numeric' });
  $('[data-act=next]').disabled = month >= monthKey(Date.now());
  $('#tip').hidden = true;
  const me = profile && session === 'in' ? profile.name : '';
  $('#who').innerHTML = `<div class="me"><span class="av2">${esc((me || 'G')[0].toUpperCase())}</span><div><b>${me ? esc(me) : 'Guest'}</b><small>${me ? 'Signed in' : profile ? 'Sample data' : 'Using as guest'}</small></div></div>${me ? '<button class="s" data-act="logout">Log out</button>' : profile ? '<button class="s" data-act="login">Log in</button>' : '<button class="s" data-act="signup">Create profile</button>'}`;
  $('#banner').innerHTML = profile && session === 'guest' ? '<div class="note">Guest view with sample data. Your own data stays locked. <button data-act="login">Log in</button></div>' : mode === 'sample' ? '<div class="note">Sample data, not your spending. Nothing here is saved. <button data-act="unsample">Exit sample</button></div>'
    : mode === 'local' ? `<div class="note">Not connected to the extension. What you add stays in this browser. ${data.expenses.length ? '' : '<button data-act="sample">Try with sample data</button>'}</div>` : '';
  ({ home, assistant: () => assistantTab(), insights: insightsTab, analytics, goals: goalsTab, purchases, watch, profile: profileTab, settings })[tab]();
  view.classList.remove('enter'); if (fresh) { void view.offsetWidth; view.classList.add('enter'); fresh = false; }
  const cf = $('#cf2'); if (cf) cf.onsubmit = e => { e.preventDefault(); const v = Object.fromEntries(new FormData(cf)); op('addCoupon', { code: v.code, plat: v.plat }); };
}
const label = () => { $('#mode').textContent = { extension: 'Live from the extension', bridge: 'Connected to the extension', local: 'Standalone', sample: 'Sample data' }[mode]; };

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (b) actions[b.dataset.act](b.dataset.id);
  const t = e.target.closest('nav button'); if (t) { tab = t.dataset.t; fresh = true; render(); }
});
document.addEventListener('pointermove', e => {
  const el = e.target.closest && e.target.closest('[data-tip]'), tip = $('#tip');
  if (!el) { tip.hidden = true; return; }
  tip.textContent = el.dataset.tip; tip.hidden = false;
  tip.style.left = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8) + 'px';
  tip.style.top = Math.max(8, e.clientY - tip.offsetHeight - 10) + 'px';
});
let resizeTimer;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (tab === 'home') render(); }, 150); });

(async () => {
  if (window.chrome && chrome.runtime && chrome.runtime.id && chrome.storage) {
    mode = 'extension'; chrome.storage.onChanged.addListener(() => { if (!typing() && $('#gate').hidden) refresh(); });
  } else {
    try { await ask({ type: 'get' }, 700); mode = 'bridge'; } catch (e) { mode = 'local'; }
  }
  try { session = sessionStorage.getItem('se-in') || ''; } catch (e) { session = ''; }
  profile = await profileStore.get();
  if (profile && !session) { showGate('login'); return; }
  start();
})();
// Made by Harsh Marathe
