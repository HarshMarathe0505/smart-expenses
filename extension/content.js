// Smart Expenses | Made by Harsh Marathe | Copyright (c) 2026 Harsh Marathe | MIT License
// Runs on shop pages: reads the product, asks the background worker to analyse it, and draws the panel.
(() => {
  const plat = platformOf(location.hostname);
  if (!plat) return;
  let last = null, seenKey = '', box = null, closed = false, tab = 'price', range = 90, gp = null, entered = false;
  const clicked = {}; // button labels survive the redraw that follows a save

  const SEL = {
    Amazon: { title: ['#productTitle'], price: ['#corePriceDisplay_desktop_feature_div .a-price .a-offscreen', '#corePrice_feature_div .a-price .a-offscreen', '.priceToPay .a-offscreen', '.a-price .a-offscreen'], mrp: ['.basisPrice .a-offscreen', '.a-text-price .a-offscreen'], brand: ['#bylineInfo'] },
    Flipkart: { title: ['span.B_NuCI', 'h1'], price: ['.Nx9bqj.CxhGGd', '._30jeq3._16Jk6d'], mrp: ['.yRaY8j', '._3I9_wc'], brand: ['.mEh187', '.G6XhRU'] },
    Myntra: { title: ['h1.pdp-name', 'h1.pdp-title', 'h1'], price: ['.pdp-price strong', '.pdp-price'], mrp: ['.pdp-mrp s', '.pdp-mrp'], brand: ['h1.pdp-title'] },
    Ajio: { title: ['h1.prod-name', 'h1'], price: ['.prod-sp'], mrp: ['.prod-cp'], brand: ['h2.brand-name', '.brand-name'] },
    Meesho: { title: ['h1'], price: ['h4'], mrp: [], brand: [] },
    // These shops change their markup often. Their own product data (JSON-LD) is read first; these are only fallbacks.
    Croma: { title: ['h1'], price: ['#pdp-product-price', '.amount'], mrp: ['.old-price', '#old-price'], brand: [] },
    Nykaa: { title: ['h1'], price: [], mrp: [], brand: [] },
    'Tata Cliq': { title: ['h1'], price: [], mrp: [], brand: [] },
    'Reliance Digital': { title: ['h1'], price: [], mrp: [], brand: [] }
  };
  const text = s => { const e = document.querySelector(s); return e ? e.textContent.trim() : ''; };
  const first = list => list.map(text).find(Boolean) || '';

  function fromLD() {
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const j = JSON.parse(s.textContent);
        const p = [].concat(j).flatMap(o => (o && o['@graph']) || o).find(o => o && [].concat(o['@type']).includes('Product'));
        if (!p) continue;
        const o = [].concat(p.offers || [])[0] || {}, ar = p.aggregateRating || {}, sl = o.seller && (o.seller.name || o.seller);
        return { title: p.name, brand: typeof p.brand === 'string' ? p.brand : (p.brand && p.brand.name) || '', price: parsePrice(o.price || o.lowPrice),
          rating: parsePrice(ar.ratingValue), reviews: parsePrice(ar.ratingCount || ar.reviewCount), seller: typeof sl === 'string' ? sl : '', image: [].concat(p.image || [])[0] };
      } catch (e) { /* ignore broken JSON-LD */ }
    }
    return null;
  }
  // Last resort: the first rupee amount close to the product title, flagged as approximate.
  function nearTitle() {
    let el = document.querySelector('h1');
    for (let i = 0; el && el !== document.body && i < 4; i++, el = el.parentElement) {
      const m = (el.innerText || '').match(/₹\s?\d[\d,]*/);
      if (m) return parsePrice(m[0]);
    }
    return null;
  }
  // Who sells it. Best effort: shops move these around, so a missing seller is reported as unknown, never guessed.
  function sellerInfo(ld) {
    let name = '', rating = null;
    if (plat === 'Amazon') name = text('#sellerProfileTriggerId') || (text('#merchant-info').match(/Sold by\s+(.+?)(?:\s+and\b|\.|$)/i) || [])[1] || '';
    else if (plat === 'Flipkart') { const m = text('#sellerName').match(/^(.*?)(\d\.\d)?$/); name = (m && m[1].trim()) || ''; rating = m && m[2] ? +m[2] : null; }
    name = (name || (ld && ld.seller) || '').trim().slice(0, 60);
    return name ? { name, rating, third: !/amazon|appario|cloudtail|flipkart|retailnet|myntra|ajio|croma|nykaa|tata ?cliq|reliance/i.test(name) } : null;
  }
  const star5 = () => { const m = (document.querySelector('#histogramTable tr') || {}).innerText; const p = m && m.match(/(\d+)\s?%/); return p ? +p[1] : null; };
  // Offers the shop itself lists on the page: bank offers, coupons, cashback, EMI.
  function pageOffers() {
    const KEY = /(bank offer|cashback|coupon|no[- ]cost emi|exchange offer|partner offer|instant discount|extra \d+% off|₹\s?\d+ off|\d+% off on)/i, out = new Set();
    for (const el of [...document.querySelectorAll('li, div, span')].slice(0, 4000)) {
      if (el.children.length > 3) continue;
      const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (t.length < 14 || t.length > 190 || !KEY.test(t) || !/[%₹]/.test(t)) continue;
      out.add(t); if (out.size > 30) break;
    }
    return [...out].filter(t => ![...out].some(o => o !== t && o.includes(t))).slice(0, 8);
  }
  function extract() {
    if (!PDP[plat].test(location.pathname + location.search)) return null;
    const ld = fromLD(), x = ld || {}, sel = SEL[plat];
    const title = String(x.title || first(sel.title) || (document.querySelector('meta[property="og:title"]') || {}).content || '').trim();
    let price = parsePrice(first(sel.price)) || x.price, approx = false;
    if (!price) { price = nearTitle(); approx = !!price; }
    if (!title || !price) return null;
    const mrp = parsePrice(first(sel.mrp));
    const brand = String(x.brand || first(sel.brand)).replace(/^(Visit the|Brand:)\s*/i, '').replace(/ Store$/, '').slice(0, 60);
    const pid = new URLSearchParams(location.search).get('pid');
    const img = (document.querySelector('meta[property="og:image"]') || {}).content || x.image || '';
    return { plat, title: title.slice(0, 160), price, approx, mrp: mrp > price ? mrp : 0, rating: x.rating || null, reviews: x.reviews || null, brand,
      seller: sellerInfo(ld), star5: star5(), offers: pageOffers(), img: /^https:/.test(img) ? img : '',
      // Only call the brand missing when the shop's own product data was readable and had none.
      maker: ld && !brand ? 1 : 0, url: location.origin + location.pathname + (pid ? '?pid=' + encodeURIComponent(pid) : '') };
  }

  const send = (op, p) => chrome.runtime.sendMessage({ type: 'op', op, p });
  const remove = () => { if (box) box.remove(); box = null; };

  async function run() {
    const rec = extract();
    if (!rec) { last = null; seenKey = ''; remove(); return; }
    const k = rec.url + rec.price; if (k === seenKey) return; seenKey = k;
    try {
      const res = await send('seen', { rec });
      if (seenKey !== k || !res.rec) return;
      last = { ...res, rec: { ...res.rec, approx: rec.approx, img: rec.img, offers: rec.offers, seller: rec.seller, star5: rec.star5 }, cmp: null, loading: false };
      await panel();
      const { settings } = sanitize(await chrome.storage.local.get(DEFAULTS()));
      if (settings.autoCompare) loadCompare(false);
    } catch (e) { seenKey = ''; }
  }

  // Asks the background worker to read the other shops' search pages for this product.
  async function loadCompare(force) {
    const mine = last; if (!mine || mine.loading) return;
    mine.loading = true; mine.failed = false; panel();
    try {
      const r = mine.rec, res = await chrome.runtime.sendMessage({ type: 'compare', force, rec: { title: r.title, brand: r.brand, price: r.price, url: r.url, plat: r.plat } });
      if (res && res.ok) mine.cmp = res; else mine.failed = true;
    } catch (e) { mine.failed = true; }
    mine.loading = false; if (last === mine) panel();
  }

  /* ---------- icons ---------- */
  const IC = {
    chart: 'M3 17l6-6 4 4 8-8M17 7h4v4', compare: 'M7 7h12M7 7l3-3M7 7l3 3M17 17H5M17 17l-3-3M17 17l-3 3', shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5',
    tag: 'M3 12V4h8l10 10-8 8zM7.5 8.5h.01', bell: 'M6 9a6 6 0 0112 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 004 0', check: 'M5 12.5l4.5 4.5L19 7.5', warn: 'M12 8v5M12 16.5h.01M10.3 3.9L2.4 17.5A2 2 0 004.1 20.5h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z',
    x: 'M6 6l12 12M18 6L6 18', out: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5', refresh: 'M20 11a8 8 0 00-14.5-3.5M4 4v4h4M4 13a8 8 0 0014.5 3.5M20 20v-4h-4',
    down: 'M12 5v14M6 13l6 6 6-6', minus: 'M6 12h12', clock: 'M12 7v5l3 2M12 21a9 9 0 100-18 9 9 0 000 18z', spark: 'M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z'
  };
  const ico = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[n]}"/></svg>`;
  const COLORS = { Amazon: '#e68a00', Flipkart: '#2874f0', Myntra: '#ff3f6c', Ajio: '#2c4152', Meesho: '#9f2089', Croma: '#0aa88f', Nykaa: '#e80071', 'Tata Cliq': '#c2185b', 'Reliance Digital': '#d6191f' };
  const avatar = p => `<span class="av" style="background:${COLORS[p] || '#5b3fff'}">${esc(p[0])}</span>`;
  const day = (t, y) => new Date(t).toLocaleDateString('en-IN', y ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' });
  const k = v => (v >= 1e5 ? '₹' + +(v / 1e5).toFixed(1) + 'L' : v >= 1e3 ? '₹' + +(v / 1e3).toFixed(1) + 'K' : '₹' + Math.round(v));

  /* ---------- price chart ---------- */
  // Step line: a price holds until it changes. A dashed amber line shows the forecast when there is one.
  function chart(hist, price, st, fc) {
    const now = Date.now(), pts = [...hist, { t: now, p: price }], t0 = pts[0].t, W = 340, H = 168, L = 42, R = 12, T = 16, B = 24;
    const wantFc = fc && fc.call === 'wait' && fc.target && fc.at, tEnd = Math.max(wantFc ? fc.at : now, now + Math.max(DAY, (now - t0) * .12));
    const lo = Math.min(st.low, wantFc ? fc.target : Infinity), hi = st.high, pad = (hi - lo || hi * .1 || 1) * .14, a = lo - pad, b = hi + pad;
    const x = t => L + (t - t0) / (tEnd - t0) * (W - L - R), y = p => T + (b - p) / (b - a) * (H - T - B);
    gp = { pts, t0, now, tEnd, W, L, R, y };
    const path = pts.map((p, i) => (i ? `H${x(p.t)}V${y(p.p)}` : `M${x(p.t)},${y(p.p)}`)).join('');
    const area = `${path}H${x(now)}V${H - B}H${x(t0)}Z`;
    const grid = [0, .5, 1].map(f => { const v = a + (b - a) * f; return `<line class="gl" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="gx" x="${L - 6}" y="${y(v) + 3}" text-anchor="end">${k(v)}</text>`; }).join('');
    const lowPt = pts.find(p => p.p === st.low), highPt = pts.find(p => p.p === st.high), flat = st.high === st.low;
    const flag = (pt, color, label, up) => { const cx = x(pt.t), cy = y(pt.p), anc = cx > W - 70 ? 'end' : cx < L + 40 ? 'start' : 'middle', dx = anc === 'end' ? -6 : anc === 'start' ? 6 : 0; return `<g class="mk"><circle cx="${cx}" cy="${cy}" r="4.5" fill="${color}" stroke="var(--surface)" stroke-width="2"/><text x="${cx + dx}" y="${cy + (up ? -9 : 15)}" text-anchor="${anc}" fill="${color}">${label} ${fmt(pt.p)}</text></g>`; };
    const fut = `<rect class="fz" x="${x(now)}" y="${T}" width="${Math.max(0, W - R - x(now))}" height="${H - T - B}" opacity=".7"/>`;
    const fline = wantFc ? `<path class="fc" d="M${x(now)},${y(price)}L${x(fc.at)},${y(fc.target)}"/><circle cx="${x(fc.at)}" cy="${y(fc.target)}" r="4" fill="var(--warn)"/><text class="gx" x="${Math.min(x(fc.at), W - R)}" y="${y(fc.target) - 8}" text-anchor="end" style="fill:var(--warn);font-weight:700">Forecast ${fmt(fc.target)}</text>` : '';
    const sale = fc && fc.sale && fc.sale.start > now && fc.sale.start < tEnd ? `<line class="sl" x1="${x(fc.sale.start)}" x2="${x(fc.sale.start)}" y1="${T}" y2="${H - B}"/><text class="gx" x="${x(fc.sale.start) - 3}" y="${T + 9}" text-anchor="end">${esc(fc.sale.name.replace(/ sales$/, ''))}</text>` : '';
    return `<div class="gw"><svg class="g" viewBox="0 0 ${W} ${H}" role="img" aria-label="Price history from ${day(t0)}. Low ${fmt(st.low)}, high ${fmt(st.high)}, now ${fmt(price)}.">
      <defs><linearGradient id="ga" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--brand)" stop-opacity=".30"/><stop offset="1" stop-color="var(--brand)" stop-opacity="0"/></linearGradient></defs>
      ${grid}${fut}${sale}<path d="${area}" fill="url(#ga)"/><path d="${path}" class="ln"/>${fline}
      ${flat ? '' : (st.low === price ? '' : flag(lowPt, 'var(--ok)', 'Low', false)) + (st.high === price ? '' : flag(highPt, 'var(--bad)', 'High', true))}
      <line id="gm" class="gm" y1="${T}" y2="${H - B}" x1="0" x2="0" style="opacity:0"/><circle id="gd" r="4" fill="var(--brand)" stroke="var(--surface)" stroke-width="2" style="opacity:0"/>
      <circle cx="${x(now)}" cy="${y(price)}" r="9" fill="var(--brand)" opacity=".18"/><circle cx="${x(now)}" cy="${y(price)}" r="5" fill="var(--brand)" stroke="var(--surface)" stroke-width="2"/>
      <text class="gx" x="${L}" y="${H - 6}">${day(t0)}</text><text class="gx" x="${x(now)}" y="${H - 6}" text-anchor="middle">Today</text></svg><div id="gt" class="gt" hidden></div></div>`;
  }
  // Hover or touch: the price in force on that day.
  function hover(root, price) {
    const svg = root.querySelector('svg.g'), tip = root.getElementById('gt'), mk = root.getElementById('gm'), dot = root.getElementById('gd');
    if (!svg || !gp) return;
    const { pts, t0, now, tEnd, W, L, R, y } = gp;
    svg.onpointermove = e => {
      const r = svg.getBoundingClientRect(), fx = Math.max(L, Math.min(W - R, (e.clientX - r.left) / r.width * W)), t = Math.min(now, t0 + (fx - L) / (W - L - R) * (tEnd - t0));
      const p = pts.filter(q => q.t <= t).pop() || pts[0], d = Math.round((price / p.p - 1) * 100);
      mk.setAttribute('x1', fx); mk.setAttribute('x2', fx); mk.style.opacity = 1;
      dot.setAttribute('cx', fx); dot.setAttribute('cy', y(p.p)); dot.style.opacity = 1;
      tip.hidden = false; tip.innerHTML = `${day(t, true)}<br>${fmt(p.p)} <small>${d === 0 ? 'same as now' : d > 0 ? `now ${d}% higher` : `now ${-d}% lower`}</small>`;
      tip.style.left = Math.max(0, Math.min(r.width - tip.offsetWidth, (fx / W) * r.width - tip.offsetWidth / 2)) + 'px';
    };
    svg.onpointerleave = () => { tip.hidden = true; mk.style.opacity = 0; dot.style.opacity = 0; };
  }

  /* ---------- tabs ---------- */
  const bestElsewhere = cmp => (cmp ? cmp.shops.flatMap(s => (s.items || []).filter(i => i.level === 'same').map(i => ({ ...i, shop: s.shop }))).sort((a, b) => a.price - b.price)[0] || null : null);

  function priceTab(ctx) {
    const { rec, full, st, fc } = ctx, hist = rangeHist(full, range), sr = priceStats(hist, rec.price), scan = dealScan(full, rec.price, rec.mrp);
    const stat = (label, v, c) => `<div class="stat"><small><i style="background:${c}"></i>${label}</small><b>${fmt(v)}</b></div>`;
    const tone = { buy: 'ok', wait: 'near', neutral: 'none' }[fc.call];
    return `<div class="seg" role="group" aria-label="Time range">${[[30, '1M'], [90, '3M'], [365, '1Y'], [0, 'All']].map(([d, l]) => `<button data-range="${d}" aria-pressed="${d === range}">${l}</button>`).join('')}</div>
      ${chart(hist, rec.price, sr, fc)}
      <div class="stats">${stat('Lowest', sr.low, 'var(--ok)')}${stat('Average', sr.avg, 'var(--brand)')}${stat('Highest', sr.high, 'var(--bad)')}</div>
      <div class="fcard ${tone}">${ico(fc.call === 'buy' ? 'check' : fc.call === 'wait' ? 'clock' : 'spark')}<div><b>${esc(fc.headline)}</b><span>${esc(fc.detail)}</span><small>Prediction confidence: ${fc.conf}. It uses ${st.days} day${st.days === 1 ? '' : 's'} of price history and the usual sale calendar, so treat it as a guide.</small></div></div>
      <div class="fcard ${scan.level === 'bad' ? 'bad' : scan.level}">${ico(scan.level === 'bad' ? 'warn' : scan.level === 'ok' ? 'check' : 'tag')}<div><b>${esc(scan.title)}</b><span>${esc(scan.text)}</span></div></div>
      <p class="mute" style="font-size:11.5px">Prices are recorded on this browser from your visits and background checks.</p>`;
  }

  function compareTab(ctx) {
    const { rec, data } = ctx, c = last.cmp, best = bestElsewhere(c);
    if (last.loading && !c) return `<h3>Checking other shops…</h3><div class="sk"></div><div class="sk"></div><div class="sk"></div>`;
    if (!c) return `<p>${last.failed ? 'Could not reach the other shops just now.' : 'Look this product up on the other shops.'}</p><p><button class="p" data-cmp="1">Compare now</button></p>`;
    const row = (s, i) => `<div class="li">${avatar(s.shop)}<div class="m"><b>${esc(s.shop)}<span class="tagm ${i.level}">${i.level === 'same' ? 'Same product' : 'Similar'}</span></b><span>${esc(i.title)}</span></div>
      <div class="pr"><b>${fmt(i.price)}</b>${i.price === rec.price ? '' : `<span class="diff ${i.price < rec.price ? 'dn' : 'up'}">${i.price < rec.price ? '−' : '+'}${fmt(Math.abs(i.price - rec.price))}</span>`}</div><button class="go" data-open="${esc(i.url)}" aria-label="Open on ${esc(s.shop)}">${ico('out')}</button></div>`;
    const found = c.shops.flatMap(s => (s.items || []).map(i => ({ s, i }))), same = found.filter(f => f.i.level === 'same').sort((a, b) => a.i.price - b.i.price), sim = found.filter(f => f.i.level !== 'same').sort((a, b) => a.i.price - b.i.price).slice(0, 4);
    const read = c.shops.filter(s => s.status !== 'unreadable').length, rest = c.shops.filter(s => s.status === 'unreadable' || s.status === 'none');
    const local = data.seen.filter(r => r.plat !== rec.plat && comparable(r, rec) && !c.shops.some(s => s.shop === r.plat && s.status === 'ok')).sort((a, b) => a.price - b.price).slice(0, 2);
    return `${best && best.price < rec.price ? `<div class="alt save">${ico('down')}<div class="g"><b>Save ${fmt(rec.price - best.price)} (${Math.round((1 - best.price / rec.price) * 100)}%)</b> on ${esc(best.shop)}</div><button class="go" data-open="${esc(best.url)}">View</button></div>` : same.length ? `<div class="alt">${ico('check')}<div class="g"><b>This is the lowest price</b> among ${same.length + 1} listings found.</div></div>` : ''}
      ${same.length ? `<h3>Same product</h3>${same.map(f => row(f.s, f.i)).join('')}` : ''}
      ${sim.length ? `<h3>Similar items</h3>${sim.map(f => row(f.s, f.i)).join('')}` : ''}
      ${local.length ? `<h3>Seen earlier by you</h3>${local.map(r => `<div class="li">${avatar(r.plat)}<div class="m"><b>${esc(r.plat)}</b><span>${esc(r.title)}</span></div><div class="pr"><b>${fmt(r.price)}</b></div><button class="go" data-open="${esc(r.url)}">${ico('out')}</button></div>`).join('')}` : ''}
      ${!found.length && !local.length ? '<p>No matching product found on the shops we could read.</p>' : ''}
      <h3>Other shops</h3><p class="mute" style="margin:0 0 7px">Read ${read} of ${c.shops.length} shops. Shops that need scripts to show results cannot be read, so search them yourself.</p>
      <div class="chips">${rest.map(s => `<button data-open="${esc(s.url)}">${esc(s.shop)}</button>`).join('')}<button data-cmp="1" title="Check again" aria-label="Check again">${ico('refresh')}</button></div>
      <p class="mute" style="font-size:11.5px">Searched for “${esc(c.query)}”. Matching uses brand, model number and title, not the picture, so open a result to confirm it is the same item.</p>`;
  }

  function trustTab(ctx) {
    const { sc } = ctx, tone = { ok: 'ok', mid: 'near', bad: 'bad' }[sc.lvl], C = 2 * Math.PI * 34, dash = C * sc.trust / 100;
    const mark = { ok: 'check', warn: 'warn', bad: 'x', na: 'minus' }, order = { bad: 0, warn: 1, ok: 2, na: 3 };
    return `<div class="ring ${tone}"><svg viewBox="0 0 84 84" role="img" aria-label="Trust score ${sc.trust} out of 100"><circle cx="42" cy="42" r="34" fill="none" stroke="var(--line)" stroke-width="8"/><circle cx="42" cy="42" r="34" fill="none" stroke="var(--tone)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${dash} ${C}" transform="rotate(-90 42 42)"/><text class="c" x="42" y="46" text-anchor="middle">${sc.trust}</text><text class="s" x="42" y="58" text-anchor="middle">of 100</text></svg>
      <div><b style="font-size:15px;color:var(--tone)">${esc(sc.lab)}</b><div class="mute">${sc.checks.filter(c => c.level === 'ok').length} of ${sc.checks.filter(c => c.level !== 'na').length} checks passed</div></div></div>
      ${[...sc.checks].sort((a, b) => order[a.level] - order[b.level]).map(c => `<div class="ck ${{ ok: 'ok', warn: 'near', bad: 'bad', na: 'na' }[c.level]}"><span class="ic">${ico(mark[c.level])}</span><div><b>${esc(c.label)}</b><span>${esc(c.detail)}</span></div></div>`).join('')}
      <p class="mute" style="font-size:11.5px">How it works: each row is a separate check on this listing, other shops' prices, the seller, reviews and your recorded price history. Several warnings together matter more than one. It is a guide, not proof.</p>`;
  }

  function offersTab(ctx) {
    const { rec, data } = ctx, mine = data.coupons.filter(c => !c.plat || c.plat === rec.plat).sort((a, b) => b.saved - a.saved);
    return `<h3>On this page</h3>${rec.offers && rec.offers.length ? rec.offers.map(o => `<div class="offer">${ico('tag')}<span>${esc(o)}</span></div>`).join('') : '<p class="mute">No offers were found on this page.</p>'}
      <h3>Your coupon codes for ${esc(rec.plat)}</h3>${mine.length ? mine.map(c => `<div class="li"><span class="code">${esc(c.code)}</span><div class="m"><span>${c.used ? `Saved ${fmt(c.saved)} (${c.used}×)` : c.fails ? 'Did not work last time' : 'Not tried yet'}</span></div><button data-copy="${esc(c.code)}">Copy</button></div>`).join('') : '<p class="mute">None saved yet.</p>'}
      <p class="mute" style="font-size:11.5px">At checkout, the Auto Coupon button tries these codes, plus any code the page shows, and keeps the best one.</p>`;
  }

  function watchTab(ctx) {
    const { rec, data, fc } = ctx, w = data.alerts.find(a => a.url === rec.url);
    if (w) return `<div class="fcard ok">${ico('bell')}<div><b>Watching this price</b><span>You will be notified at ${fmt(w.target)} or lower.</span><small>${w.failed ? 'The last background check could not read this shop. The price still updates when you visit.' : 'Checked about every 6 hours while Chrome is open.'}</small></div></div><p><button data-unwatch="${esc(w.id)}">Stop watching</button></p>`;
    const choice = (label, v) => `<button data-watch="${v}"><b>${label}</b><small>${fmt(v)}</small></button>`;
    return `<h3>Notify me when it reaches</h3><div class="chips">${choice('Any drop', Math.ceil(rec.price) - 1)}${choice('5% lower', Math.floor(rec.price * .95))}${choice('10% lower', Math.floor(rec.price * .9))}${fc.target && fc.target < rec.price ? choice('Forecast', Math.floor(fc.target)) : ''}</div>
      <form class="own"><input type="number" min="1" required placeholder="Your price in ₹" aria-label="Your target price"><button class="p">Watch</button></form>
      <p class="mute" style="font-size:11.5px">You get a Chrome notification. Email alerts would need a server, which this extension does not use.</p>`;
  }

  /* ---------- the panel ---------- */
  function overall(sc, fc, best, price) {
    const top = sc.checks.filter(c => c.level === 'bad' || c.level === 'warn').sort((a, b) => b.pts - a.pts)[0];
    if (sc.lvl === 'bad') return { level: 'bad', icon: 'warn', title: 'Looks risky. Be careful', text: top ? top.detail : sc.lab };
    if (sc.lvl === 'mid') return { level: 'near', icon: 'warn', title: 'Check this listing closely', text: top ? top.detail : sc.lab };
    if (best && best.price < price * .97) return { level: 'near', icon: 'down', title: `Cheaper on ${best.shop}`, text: `The same product is ${fmt(price - best.price)} less there.` };
    if (fc.call === 'buy') return { level: 'ok', icon: 'check', title: 'Good time to buy', text: fc.headline + '.' };
    if (fc.call === 'wait') return { level: 'near', icon: 'clock', title: 'Better to wait', text: fc.headline + '.' };
    return { level: 'none', icon: 'spark', title: 'Fair price', text: fc.headline + '.' };
  }

  // One short line: "Within budget · ₹6,701 left".
  function budgetText(b) {
    const amt = (b.message.match(/₹[\d,]+/) || [])[0];
    if (b.level === 'none') return b.title;
    return b.level === 'over' ? `${b.title}${amt ? ' · ' + amt + ' over' : ''}` : `${b.title}${amt ? ' · ' + amt + ' left' : ''}`;
  }

  async function panel() {
    if (!last) return;
    if (!box) { box = document.createElement('div'); box.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647'; box.attachShadow({ mode: 'open' }); document.body.appendChild(box); }
    const data = sanitize(await chrome.storage.local.get(DEFAULTS()));
    if (!box || !last) return;
    const rec = last.rec, now = Date.now(), mine = data.seen.find(r => r.url === rec.url), full = mine ? mine.hist : rec.hist || [];
    const mk = last.cmp ? marketPrice(last.cmp.shops) : null, comps = data.seen.filter(r => r.plat !== rec.plat && comparable(r, rec) && now - r.t < 30 * DAY);
    const sc = score({ ...rec, hist: full, now, ref: mk ? mk.median : comps.length ? median(comps.map(r => r.price)) : null, n: mk ? mk.n : comps.length });
    const st = priceStats(full, rec.price), fc = forecast(full, rec.price), cat = category(rec.title), b = budgetCheck(data, rec.price, cat), best = bestElsewhere(last.cmp), v = overall(sc, fc, best, rec.price);
    last.view = { verdict: v, rec, s: sc, cheaper: best && best.price < rec.price ? { plat: best.shop, price: best.price, url: best.url } : null, fc, cmp: last.cmp };
    const logo = chrome.runtime.getURL('icon48.png'), root = box.shadowRoot, ctx = { rec, data, full, st, fc, sc }, bl = b.level === 'over' ? 'bad' : b.level;
    const tabs = [['price', 'Price', 'chart'], ['compare', 'Compare', 'compare'], ['trust', 'Trust', 'shield'], ['offers', 'Offers', 'tag'], ['watch', 'Alerts', 'bell']];
    if (closed) {
      root.innerHTML = `<style>${PANEL_CSS}</style><div class="r ${v.level}"><button class="pill" id="tg" aria-label="Open Smart Expenses"><img src="${logo}" alt=""><i></i>${fmt(rec.price)} · ${esc(v.title)}</button></div>`;
      root.getElementById('tg').onclick = () => { closed = false; panel(); }; return;
    }
    const off = rec.mrp ? Math.round((1 - rec.price / rec.mrp) * 100) : 0, body = { price: priceTab, compare: compareTab, trust: trustTab, offers: offersTab, watch: watchTab }[tab](ctx);
    root.innerHTML = `<style>${PANEL_CSS}</style><div class="r"><div class="card${entered ? '' : ' in'}"><div class="top"><img src="${logo}" alt=""><b>Smart Expenses</b><span class="shop">${esc(rec.plat)}</span><button id="tg" aria-label="Minimise">${ico('minus')}</button></div>
      <div class="scroll"><div class="hero">${rec.img ? `<img class="thumb" src="${esc(rec.img)}" alt="" referrerpolicy="no-referrer">` : ''}<div class="t"><div class="price">${fmt(rec.price)}${rec.mrp ? `<s>${fmt(rec.mrp)}</s><span class="off">${off}% off</span>` : ''}</div><div class="name">${esc(rec.title)}</div></div></div>
      ${rec.approx ? '<div class="mute" style="margin:2px 16px 0;font-size:11.5px">Price read from page text. Please check it.</div>' : ''}
      <div class="verdict ${v.level}">${ico(v.icon)}<div><b>${esc(v.title)}</b><span>${esc(v.text)}</span></div></div>
      <div style="margin:8px 16px 0"><span class="chip ${bl}">${esc(budgetText(b))}</span></div>
      <nav role="tablist">${tabs.map(([id, l, ic]) => `<button role="tab" data-tab="${id}" aria-selected="${id === tab}">${ico(ic)}${l}${id === 'compare' && best && best.price < rec.price ? '<span class="dot" style="background:var(--ok)"></span>' : ''}${id === 'trust' && sc.lvl !== 'ok' ? `<span class="dot ${{ mid: 'near', bad: 'bad' }[sc.lvl]}"></span>` : ''}</button>`).join('')}</nav>
      <div class="body">${body}</div></div>
      <footer><button class="p" id="bt">${clicked['bt' + rec.url] || 'I bought this'}</button><button id="wt">${clicked['wt' + rec.url] || 'Wait 48 hours'}</button></footer></div></div>`;
    entered = true;
    const $ = id => root.getElementById(id), each = (sel, fn) => root.querySelectorAll(sel).forEach(el => { el.onclick = () => fn(el.dataset); });
    const watch = target => send('addAlert', { title: rec.title, plat: rec.plat, url: rec.url, target, last: rec.price, checked: Date.now() });
    $('tg').onclick = () => { closed = true; panel(); };
    each('[data-tab]', d => { tab = d.tab; panel(); });
    each('[data-range]', d => { range = +d.range; panel(); });
    each('[data-open]', d => window.open(d.open, '_blank', 'noopener'));
    each('[data-cmp]', () => loadCompare(true));
    each('[data-copy]', d => navigator.clipboard && navigator.clipboard.writeText(d.copy).catch(() => {}));
    each('[data-watch]', d => watch(+d.watch));
    each('[data-unwatch]', d => send('removeAlert', { id: d.unwatch }));
    hover(root, rec.price);
    const own = root.querySelector('.own'); if (own) own.onsubmit = e => { e.preventDefault(); watch(+own.querySelector('input').value); };
    ['bt', 'wt'].forEach(id => { $(id).disabled = !!clicked[id + rec.url]; });
    const act = (id, op, p, done) => { $(id).onclick = async e => { const btn = e.currentTarget; btn.disabled = true; try { const r = await send(op, p); btn.textContent = clicked[id + rec.url] = r.duplicate ? 'Already added' : done; } catch (err) { btn.textContent = 'Reload the page'; } }; };
    act('bt', 'addExpense', { title: rec.title, plat: rec.plat, url: rec.url, amount: rec.price }, 'Added');
    act('wt', 'addWish', { title: rec.title, plat: rec.plat, url: rec.url, price: rec.price }, 'On your wait list');
  }
  // Redraw after a change, unless someone is typing in the panel.
  chrome.storage.onChanged.addListener(() => { if (box && !(box.shadowRoot.activeElement && box.shadowRoot.activeElement.tagName === 'INPUT')) setTimeout(panel, 300); });

  chrome.runtime.onMessage.addListener((m, s, reply) => { if (m.type === 'get') reply(last && last.view ? last.view : last); });
  run(); setInterval(run, 2500); // shops are single-page apps, so re-check as you browse
})();
// Made by Harsh Marathe
