// Smart Expenses | Made by Harsh Marathe | Copyright (c) 2026 Harsh Marathe | MIT License
// Shared logic: content script, background worker, popup and dashboard all use this file.
const PLAT = { 'amazon.in': 'Amazon', 'flipkart.com': 'Flipkart', 'myntra.com': 'Myntra', 'ajio.com': 'Ajio', 'meesho.com': 'Meesho',
  'croma.com': 'Croma', 'nykaa.com': 'Nykaa', 'nykaafashion.com': 'Nykaa', 'tatacliq.com': 'Tata Cliq', 'reliancedigital.in': 'Reliance Digital' };
const PDP = { Amazon: /\/dp\/|\/gp\/product\//, Flipkart: /\/p\/|[?&]pid=/, Myntra: /\/buy/, Ajio: /\/p\//, Meesho: /\/p\//,
  Croma: /\/p\/\d/, Nykaa: /\/p\/\d/, 'Tata Cliq': /\/p-mp/i, 'Reliance Digital': /\/p\/\d/ };
// Cart and checkout pages (where Auto Coupon appears) and order-history pages (where Spend Lens can import).
const CHECKOUT = /\/(cart|checkout|viewcart|gp\/(buy|cart))(\/|\?|$)/i;
const ORDERS = /(your-orders|order-history|account\/orders|my\/orders|\/orders?(\/|\?|$))/i;
const SEARCH = {
  Amazon: q => 'https://www.amazon.in/s?k=' + q, Flipkart: q => 'https://www.flipkart.com/search?q=' + q,
  Myntra: q => 'https://www.myntra.com/' + q.replace(/%20/g, '-'), Ajio: q => 'https://www.ajio.com/search/?text=' + q,
  Meesho: q => 'https://www.meesho.com/search?q=' + q, Croma: q => 'https://www.croma.com/searchB?q=' + q + '%3Arelevance&text=' + q,
  Nykaa: q => 'https://www.nykaa.com/search/result/?q=' + q, 'Tata Cliq': q => 'https://www.tatacliq.com/search/?searchCategory=all&text=' + q,
  'Reliance Digital': q => 'https://www.reliancedigital.in/search?q=' + q };
const platformOf = host => (Object.entries(PLAT).find(([h]) => host === h || host.endsWith('.' + h)) || [])[1] || null;

// Order matters: the first match wins.
const CATS = {
  Footwear: /\b(shoes?|sneakers?|sandals?|slippers?|heels?|boots?(?![- ]?cut)|loafers?|flip[- ]?flops?)\b/i,
  Ethnic: /\b(sarees?|saris?|lehengas?|kurtas?|kurtis?|sherwanis?|salwar|dupattas?|anarkali)\b/i,
  Winter: /\b(jackets?|sweaters?|coats?|cardigans?|blazers?|thermals?|puffer)\b/i,
  Bottoms: /\b(jeans|trousers?|pants?|joggers?|skirts?|shorts|leggings?|chinos?|trackpants?)\b/i,
  Tops: /\b(t-?shirts?|shirts?|tops?|blouses?|hoodies?|sweat-?shirts?|polo|dress(es)?|tunics?)\b/i,
  Accessories: /\b(belts?|caps?|bags?|wallets?|watch(es)?|sunglasses|scarf|scarves|socks|ties?)\b/i,
  Electronics: /\b(phones?|smartphones?|mobiles?|iphone|laptops?|tablets?|headphones?|earbuds?|earphones?|speakers?|televisions?|tv|monitors?|cameras?|chargers?|smartwatch|keyboards?|mouse|printers?|routers?|fridge|refrigerators?|washing machine|air conditioner)\b/i,
  Beauty: /\b(lipsticks?|serum|moisturi[sz]er|sunscreen|shampoo|conditioner|perfume|foundation|mascara|kajal|face ?wash|lotion|fragrance|makeup|eyeliner|nail ?polish)\b/i,
  Home: /\b(sofa|mattress|bedsheets?|curtains?|cookers?|mixer|grinder|kettle|lamps?|pillows?|towels?|cookware|bottles?)\b/i };
const CATN = [...Object.keys(CATS), 'Other'];
const category = t => { for (const k in CATS) if (CATS[k].test(t || '')) return k; return 'Other'; };

const DAY = 864e5, COOL_OFF = 2 * DAY;
const fmt = n => (n < 0 ? '−₹' : '₹') + Math.abs(Math.round(n)).toLocaleString('en-IN');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
// Local time, not UTC: a 1 a.m. purchase on the 1st belongs to the new month.
const monthKey = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const dayKey = t => `${monthKey(t)}-${pad(new Date(t).getDate())}`;
const uid = now => now.toString(36) + Math.random().toString(36).slice(2, 7);
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// First price in a string. "₹1,299₹2,599" is 1299, and "Rs. 499" is 499.
const parsePrice = s => { const m = String(s == null ? '' : s).match(/\d[\d,]*(\.\d+)?/); return m ? parseFloat(m[0].replace(/,/g, '')) || null : null; };

const STOP = /^(men|mens|women|womens|for|with|and|the|pack|combo|regular|fit|size|colour|color|cotton|solid|printed|of|new)$/;
const toks = t => new Set(String(t).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.test(w)));
function sim(a, b) { const A = toks(a), B = toks(b); let i = 0; A.forEach(w => B.has(w) && i++); const u = A.size + B.size - i; return u ? i / u : 0; }
const brandKey = b => String(b || '').toLowerCase().replace(/[^a-z0-9]/g, '');
// Different known brands are never "the same product".
const comparable = (a, b, min = .5) => !(brandKey(a.brand) && brandKey(b.brand) && brandKey(a.brand) !== brandKey(b.brand)) && sim(a.title, b.title) >= min;

// Trust check. Every check is shown to the person with what was found, so the result can be judged, not just believed.
// Risk is 0-100 (higher is worse). It is a set of warning signs, not proof that a listing is fake.
function score(x) {
  const checks = []; let t = 0, low = false;
  const row = (id, label, level, detail, pts = 0) => { t += pts; checks.push({ id, label, level, detail, pts }); };
  const d = x.mrp && x.mrp > x.price ? (x.mrp - x.price) / x.mrp : 0, copy = /first ?copy|1st ?copy|replica|master ?copy|clone|mirror quality|ac quality|7a quality/i.test(x.title || '');
  // 1. Price against other shops (live comparison first, then products you have viewed).
  if (x.ref) {
    const r = x.price / x.ref, n = x.n ? ` across ${x.n} shop${x.n === 1 ? '' : 's'}` : '';
    if (r < .4) { low = true; row('price', 'Price against other shops', 'bad', `${Math.round(r * 100)}% of the usual ${fmt(x.ref)}${n}. Far too low to be normal.`, 45); }
    else if (r < .55) { low = true; row('price', 'Price against other shops', 'bad', `${Math.round(r * 100)}% of the usual ${fmt(x.ref)}${n}.`, 35); }
    else if (r < .7) { low = true; row('price', 'Price against other shops', 'warn', `${Math.round((1 - r) * 100)}% under the usual ${fmt(x.ref)}${n}.`, 20); }
    else if (r < .85) row('price', 'Price against other shops', 'warn', `${Math.round((1 - r) * 100)}% under the usual ${fmt(x.ref)}${n}, a little low.`, 8);
    else row('price', 'Price against other shops', 'ok', `In line with other shops (usual ${fmt(x.ref)}${n}).`);
  } else row('price', 'Price against other shops', 'na', 'No same product found on other shops yet.');
  // 2. Is the discount believable?
  if (x.mrp && x.mrp > x.price) {
    if (x.ref && x.mrp / x.ref > 2.2) row('mrp', 'Discount is believable', 'warn', `MRP ${fmt(x.mrp)} is over double the usual selling price, so the ${Math.round(d * 100)}% off looks inflated.`, 8);
    else if (!x.ref && d >= .8) { low = true; row('mrp', 'Discount is believable', 'bad', `${Math.round(d * 100)}% off MRP is extreme.`, 30); }
    else if (!x.ref && d >= .7) { low = true; row('mrp', 'Discount is believable', 'warn', `${Math.round(d * 100)}% off MRP is unusually deep.`, 20); }
    else if (!x.ref && d >= .6) row('mrp', 'Discount is believable', 'warn', `${Math.round(d * 100)}% off MRP is deeper than normal.`, 8);
    else row('mrp', 'Discount is believable', 'ok', `${Math.round(d * 100)}% off MRP is within the normal range.`);
  } else row('mrp', 'Discount is believable', 'na', 'No MRP shown on this listing.');
  // 3. Who is selling it.
  const sl = x.seller;
  if (sl && sl.name) {
    if (sl.rating && sl.rating < 3) row('seller', 'Seller', 'bad', `${sl.name} is rated only ${sl.rating}★.`, 20);
    else if (sl.rating && sl.rating < 3.8) row('seller', 'Seller', 'warn', `${sl.name} is rated ${sl.rating}★, below average.`, 10);
    else if (sl.rating) row('seller', 'Seller', 'ok', `${sl.name}, rated ${sl.rating}★.`);
    else row('seller', 'Seller', sl.third ? 'warn' : 'ok', sl.third ? `${sl.name} is a third-party seller with no rating shown.` : `Sold by ${sl.name}.`, sl.third ? 6 : 0);
  } else row('seller', 'Seller', 'na', 'The seller could not be read on this page.');
  // 4. Brand and title.
  if (x.maker) row('brand', 'Brand is named', 'warn', 'No brand is listed for this product.', 15); else row('brand', 'Brand is named', x.brand ? 'ok' : 'na', x.brand ? `Brand: ${x.brand}.` : 'Brand could not be read.');
  row('title', 'Honest title', copy ? 'bad' : 'ok', copy ? 'The title says copy or replica, so it is not a genuine brand item.' : 'No "copy" or "replica" wording.', copy ? 30 : 0);
  // 5. Can the reviews be trusted?
  if (x.rating) {
    const rv = x.reviews;
    if (x.rating >= 4.5 && rv != null && rv < 50) row('reviews', 'Reviews', 'bad', `${x.rating}★ from only ${rv} reviews is easy to fake.`, 25);
    else if (rv != null && rv < 20) row('reviews', 'Reviews', 'warn', `Only ${rv} reviews, too few to trust.`, 8);
    else if (x.rating < 3.2 && rv >= 200) row('reviews', 'Reviews', 'warn', `Poor ${x.rating}★ across ${rv} reviews.`, 15);
    else if (x.star5 >= 85 && (rv == null || rv < 300)) row('reviews', 'Reviews', 'warn', `${Math.round(x.star5)}% are 5★, which is unusually uniform.`, 12);
    else row('reviews', 'Reviews', 'ok', `${x.rating}★${rv != null ? ` from ${rv.toLocaleString('en-IN')} reviews` : ''}.`);
  } else row('reviews', 'Reviews', 'na', 'No ratings on this listing.');
  // 6. Was the price raised just before the "sale"?
  const h = (x.hist || []).filter(p => p.p > 0), now = x.now || Date.now();
  if (h.length >= 2 && now - h[0].t >= 21 * DAY) {
    const recent = h.filter(p => p.t >= now - 14 * DAY).map(p => p.p), older = h.filter(p => p.t < now - 14 * DAY && p.t >= now - 90 * DAY).map(p => p.p);
    const base = older.length ? Math.min(...older) : null;
    if (base && recent.length && Math.max(...recent) >= base * 1.25 && d >= .2) row('games', 'No price games', 'warn', `The price was raised from ${fmt(base)} to ${fmt(Math.max(...recent))} in the last two weeks, then shown as a discount.`, 12);
    else row('games', 'No price games', 'ok', 'No sudden rise before the discount.');
  } else row('games', 'No price games', 'na', 'Needs three weeks of recorded history.');
  if (low && x.maker) row('combo', 'Low price with no brand', 'bad', 'A very low price plus no brand is a classic counterfeit pattern.', 10);
  t = Math.min(100, t);
  return { t, trust: 100 - t, checks, f: checks.filter(c => c.pts).map(c => c.detail), lvl: t < 25 ? 'ok' : t < 55 ? 'mid' : 'bad', lab: t < 25 ? 'No warning signs' : t < 55 ? 'Check closely' : 'Likely shady' };
}

// Rates today's price against the prices recorded for this product. Prices hold until the next change.
function priceStats(hist, price, now = Date.now()) {
  const h = (hist || []).filter(p => p.p > 0), all = [...h.map(p => p.p), price];
  const low = Math.min(...all), high = Math.max(...all), days = h.length ? Math.floor((now - h[0].t) / DAY) : 0;
  let weighted = 0, span = 0;
  h.forEach((p, i) => { const ms = Math.max(0, (i + 1 < h.length ? h[i + 1].t : now) - p.t); weighted += p.p * ms; span += ms; });
  const avg = span ? weighted / span : price;
  const buy = { ok: 'Good time to buy', near: 'Fair price, fine to buy', over: 'Better to wait', none: 'Not enough history yet' };
  const out = (level, title) => ({ low, high, avg, days, level, title, buy: buy[level] });
  if (days < 7 || low === high) return out('none', days < 7 ? 'Too early to judge this price' : 'Price has not changed');
  if (price <= low * 1.02) return out('ok', 'Lowest price you have seen');
  if (price <= avg * .97) return out('ok', 'Lower than usual');
  if (price <= avg * 1.03) return out('near', 'About the usual price');
  return out('over', 'Higher than usual');
}

// The part of a price history that falls in the last `days` days (0 = all of it), starting from the price in force at the start.
function rangeHist(hist, days, now = Date.now()) {
  const h = hist || [];
  if (!days) return h;
  const from = now - days * DAY, before = h.filter(p => p.t < from).pop();
  return before ? [{ t: from, p: before.p }, ...h.filter(p => p.t >= from)] : h.filter(p => p.t >= from);
}

// Deal scanner: is the advertised discount real? It looks at what the price has actually been, not at the MRP.
function dealScan(hist, price, mrp, now = Date.now()) {
  const h = (hist || []).filter(p => p.p > 0), pct = mrp > price ? Math.round((mrp - price) / mrp * 100) : 0;
  if (!h.length || now - h[0].t < 7 * DAY) return { level: 'none', title: pct ? `${pct}% off MRP` : 'Deal not checked yet', text: 'Not enough price history yet to say whether this discount is real.' };
  const { avg } = priceStats(h, price, now);
  if (pct >= 15 && price >= avg * .97) return { level: 'bad', title: 'Discount looks fake', text: `Listed ${pct}% off MRP, but you have seen it at about ${fmt(avg)} on average, so this price is not a real drop.` };
  if (price <= avg * .9) return { level: 'ok', title: 'Real deal', text: `${Math.round((1 - price / avg) * 100)}% below the ${fmt(avg)} average price recorded.` };
  return { level: 'near', title: 'Fair price', text: `Close to the ${fmt(avg)} average price recorded.` };
}

// Recent price drops among the products you have viewed or watched: biggest first.
function priceDrops(seen, now = Date.now(), within = 14 * DAY) {
  return (seen || []).map(r => {
    const h = r.hist || [], last = h[h.length - 1], prev = h[h.length - 2];
    return last && prev && last.p < prev.p && now - last.t < within ? { rec: r, from: prev.p, to: last.p, pct: Math.round((prev.p - last.p) / prev.p * 100), t: last.t } : null;
  }).filter(x => x && x.pct >= 2).sort((a, b) => b.pct - a.pct);
}

// Cheaper items of the same kind that you have already viewed. Similar, not identical.
function lookalikes(seen, rec) {
  return seen.filter(r => r.url !== rec.url && r.price < rec.price && category(r.title) === category(rec.title) && sim(r.title, rec.title) >= (category(rec.title) === 'Other' ? .35 : .25) && r.risk.lvl !== 'bad')
    .sort((a, b) => sim(b.title, rec.title) - sim(a.title, rec.title) || a.price - b.price).slice(0, 4);
}

// Reads a price from raw page HTML for background checks. Returns null rather than guess.
function readPrice(html) {
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const p = [].concat(JSON.parse(m[1])).flatMap(o => (o && o['@graph']) || o).find(o => o && [].concat(o['@type']).includes('Product'));
      const o = p && [].concat(p.offers || [])[0], v = o && parsePrice(o.price || o.lowPrice);
      if (v) return v;
    } catch (e) { /* ignore broken JSON-LD */ }
  }
  const meta = html.match(/<meta[^>]+(?:property=["']product:price:amount["']|itemprop=["']price["'])[^>]+content=["']([\d.,]+)["']/i);
  if (meta) return parsePrice(meta[1]);
  // Amazon: only inside the main price block, never the first rupee sign on the page.
  const block = html.match(/(?:id=["']corePrice(?:Display_desktop)?_feature_div["']|class=["'][^"']*priceToPay)[\s\S]{0,2500}?class=["']a-offscreen["']>\s*₹\s?([\d,.]+)/);
  return block ? parsePrice(block[1]) : null;
}
const checkable = url => { try { const u = new URL(url); return u.protocol === 'https:' && !!platformOf(u.hostname); } catch (e) { return false; } };

// ---------- Live compare: reading other shops' search pages ----------
const MSTOP = /^(men|mens|women|womens|for|with|and|the|pack|of|new|on|in|to|up|upto|by|mic|only|combo|latest|buy|online|best|price|india)$/;
const words = t => String(t || '').toLowerCase().replace(/[^a-z0-9 -]/g, ' ').split(/\s+/).filter(Boolean);
const stem = w => (w.length > 3 && /s$/.test(w) && !/ss$/.test(w) ? w.slice(0, -1) : w); // headphones = headphone, but plus stays plus for variants
const SPEC = /^\d+(h|hr|hrs|db|mm|cm|gb|tb|mb|mah|w|hz|inch|in|ml|l|kg|g|pack|pcs|x|k|mp|v|ms|nm|watt|hours)$/;
// Model numbers such as "450" or "wh1000xm5": the part of a title that tells two products apart.
const modelTokens = t => [...new Set(words(t).map(w => w.replace(/-/g, '')).filter(w => /\d/.test(w) && !SPEC.test(w) && !/^(19|20)\d\d$/.test(w) && (/[a-z]/.test(w) ? w.length >= 3 : w.length >= 3 && w.length <= 5)))];
const VARIANT = new Set(['pro', 'plus', 'max', 'ultra', 'lite', 'mini', 'se', 'fe', 'neo', 'air', 'prime', 'turbo', '5g', '4g']);
const variants = t => [...new Set(words(t).filter(w => VARIANT.has(w)))].sort().join(',');
const coreWords = t => words(t).filter(w => w.length > 1 && !MSTOP.test(w) && !SPEC.test(w)).slice(0, 8).map(stem);
// "same": brand, model number and variant all agree. "similar": close but not certain. "no": something else.
function matchLevel(rec, c) {
  const A = coreWords(rec.title), B = new Set(words(c.title).map(stem)), cov = A.length ? A.filter(w => B.has(w)).length / A.length : 0;
  const brand = brandKey(rec.brand), brandOk = !brand || brandKey(c.title).includes(brand);
  const M = modelTokens(rec.title), cm = new Set(modelTokens(c.title)), modelHit = M.length ? M.filter(m => cm.has(m)).length / M.length : 1;
  let level = 'no';
  if (brandOk && cov >= .4) level = 'similar';
  if (brandOk && cov >= .6 && modelHit >= .6 && variants(rec.title) === variants(c.title) && !(c.price < rec.price * .3)) level = 'same';
  return { level, cov, modelHit };
}
// What to type into other shops' search boxes: brand, model and the first few words, without specs.
function shopQuery(rec) {
  const w = coreWords(rec.title), b = String(rec.brand || '').toLowerCase().trim();
  const head = b && !w.includes(b.split(/\s+/)[0]) ? [b, ...w] : w;
  return head.slice(0, 6).join(' ');
}
const unesc = s => String(s).replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const strip = s => unesc(String(s).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const amounts = s => [...String(s).matchAll(/(?:₹|&#8377;|&#x20b9;)\s?([\d,]{2,9}(?:\.\d+)?)/gi)].map(m => parsePrice(m[1])).filter(Boolean);
function slugTitle(u) { try { const seg = new URL(u).pathname.split('/').filter(Boolean).find(x => x.includes('-') && !/^(dp|p|gp|itm\w*)$/i.test(x)) || ''; return decodeURIComponent(seg).replace(/-/g, ' ').trim(); } catch (e) { return ''; } }
const absUrl = (u, base) => { try { return new URL(unesc(u), base).href; } catch (e) { return ''; } };
// Reads the product cards from a shop's search page (raw HTML, no DOM). Returns [] when the page has no readable results.
function parseResults(shop, html) {
  const out = [], seen = new Set(), push = r => { if (r.price > 0 && r.url && r.title && !seen.has(r.url)) { seen.add(r.url); out.push({ shop, ...r }); } };
  html = String(html || '');
  if (shop === 'Amazon') {
    for (const b of html.split(/(?=<div[^>]*data-component-type="s-search-result")/).slice(1, 40)) {
      const asin = (b.match(/data-asin="([A-Z0-9]{10})"/) || [])[1]; if (!asin) continue;
      const blk = b.slice(0, 20000), pm = blk.match(/class="a-price"[^>]*>[\s\S]*?class="a-offscreen">\s*(?:₹|&#8377;)\s?([\d,]+(?:\.\d+)?)/), mm = blk.match(/a-text-price[^>]*>[\s\S]*?class="a-offscreen">\s*(?:₹|&#8377;)\s?([\d,]+(?:\.\d+)?)/);
      const heads = [...blk.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map(m => strip(m[1])).sort((x, y) => y.length - x.length), link = (blk.match(/href="(https:\/\/www\.amazon\.in\/[^"]*?\/dp\/[A-Z0-9]{10})/) || [])[1];
      const price = pm && parsePrice(pm[1]), mrp = mm && parsePrice(mm[1]);
      push({ title: heads[0] || slugTitle(link || ''), url: 'https://www.amazon.in/dp/' + asin, price, mrp: mrp > price ? mrp : 0, img: (blk.match(/class="s-image"[^>]*src="([^"]+)"/) || [])[1] || '', rating: parseFloat((blk.match(/([\d.]+) out of 5 stars/) || [])[1]) || null });
    }
    return out.slice(0, 12);
  }
  const rx = { Flipkart: /href="(https:\/\/www\.flipkart\.com\/[^"?#]*?\/p\/itm\w+)[^"]*"/g, Croma: /href="(https:\/\/www\.croma\.com\/[^"]*?\/p\/\d+)"/g }[shop];
  const anchors = rx ? [...html.matchAll(rx)].map(m => ({ i: m.index, url: m[1] })) : [...html.matchAll(/href="([^"]+)"/g)].map(m => ({ i: m.index, url: absUrl(m[1], 'https://' + (Object.keys(PLAT).find(h => PLAT[h] === shop) || '')) })).filter(a => PDP[shop] && PDP[shop].test(a.url.replace(/^https?:\/\/[^/]+/, '')));
  anchors.forEach((a, k) => {
    let end = a.i + 4500; for (let j = k + 1; j < anchors.length; j++) if (anchors[j].url !== a.url) { end = Math.min(end, anchors[j].i); break; }
    const win = html.slice(a.i, end), am = amounts(win), price = am[0], mrp = am.find(v => v > price) || 0;
    push({ title: slugTitle(a.url), url: a.url.split('?')[0], price, mrp, img: (win.match(/(?:src|data-src)="(https:\/\/[^"]+?\.(?:jpg|jpeg|png|webp)[^"]*)"/) || [])[1] || '', rating: null });
  });
  return out.slice(0, 12);
}
// Picks what to show from one shop's results: the same product first, then similar items.
function pickMatches(rec, items) {
  const scored = items.map(c => ({ ...c, ...matchLevel(rec, c) })).filter(c => c.level !== 'no');
  const rank = c => (c.level === 'same' ? 0 : 1), seen = new Set();
  // Shops list one product several times (colours, sellers). Show each title and price once.
  return scored.sort((a, b) => rank(a) - rank(b) || a.price - b.price).filter(c => { const k = c.title.slice(0, 40) + c.price; return seen.has(k) ? false : seen.add(k); }).slice(0, 4);
}
// One number for "what this usually costs elsewhere", from same-product matches only.
function marketPrice(shops) {
  const p = shops.flatMap(s => (s.items || []).filter(i => i.level === 'same').map(i => i.price)).filter(v => v > 0);
  return p.length ? { median: median(p), n: new Set(shops.filter(s => (s.items || []).some(i => i.level === 'same')).map(s => s.shop)).size, low: Math.min(...p) } : null;
}

// ---------- Forecast ----------
// Usual sale seasons in India. The dates change every year, so these are only a guide.
const SALES = [['Republic Day sales', 1, 14, 1, 26], ['End of Reason sales', 6, 1, 6, 20], ['Prime Day sales', 7, 10, 7, 20], ['Independence Day sales', 8, 1, 8, 15], ['Festive season sales', 9, 22, 11, 10], ['Black Friday sales', 11, 22, 11, 30], ['Year-end sales', 12, 18, 12, 31]];
function nextSale(now = Date.now()) {
  const y = new Date(now).getFullYear(), list = [];
  for (const yr of [y, y + 1]) for (const [name, m1, d1, m2, d2] of SALES) list.push({ name, start: new Date(yr, m1 - 1, d1).getTime(), end: new Date(yr, m2 - 1, d2, 23, 59).getTime() });
  const s = list.filter(x => x.end >= now).sort((a, b) => a.start - b.start)[0];
  return { ...s, ongoing: s.start <= now, daysTo: Math.max(0, Math.ceil((s.start - now) / DAY)) };
}
// Buy or wait, with the reason. Based on this price's own history and the sale calendar, so confidence follows how much history exists.
function forecast(hist, price, now = Date.now()) {
  const st = priceStats(hist, price, now), sale = nextSale(now), days = st.days, conf = days >= 60 ? 'High' : days >= 21 ? 'Medium' : 'Low';
  const saleNote = sale.ongoing ? `${sale.name} are on now.` : `${sale.name} usually start in about ${sale.daysTo} days.`;
  const out = (call, headline, detail, target = null, at = null) => ({ call, headline, detail, target, at, conf, sale, days });
  if (days < 7 || st.low === st.high) return out('neutral', 'Too early to call', `Only ${days} day${days === 1 ? '' : 's'} of history for this product. ${saleNote}`);
  if (price <= st.low * 1.02) return out('buy', 'At its lowest in your records', `It has not been cheaper since you started recording. ${sale.ongoing ? saleNote : ''}`.trim(), price);
  if (price <= st.avg * .97) {
    const soon = !sale.ongoing && sale.daysTo <= 21;
    return soon ? out('wait', 'Cheaper than usual, but a sale is close', `${saleNote} It went as low as ${fmt(st.low)}, so waiting could save ${fmt(price - st.low)}.`, st.low, now + sale.daysTo * DAY)
      : out('buy', 'Cheaper than usual', `${Math.round((1 - price / st.avg) * 100)}% under its ${fmt(st.avg)} average. Lowest seen: ${fmt(st.low)}.`, st.low);
  }
  if (price >= st.avg * 1.05) {
    const when = !sale.ongoing && sale.daysTo <= 45 ? now + sale.daysTo * DAY : now + 14 * DAY;
    return out('wait', 'Likely to come down', `It is ${Math.round((price / st.avg - 1) * 100)}% above its ${fmt(st.avg)} average and has been as low as ${fmt(st.low)}. ${saleNote}`, Math.round(st.avg), when);
  }
  return out('neutral', 'Steady price', `Close to its ${fmt(st.avg)} average. ${saleNote}`);
}

// ---------- Is this website a shop you can trust? ----------
const BRANDS = ['amazon', 'flipkart', 'myntra', 'ajio', 'meesho', 'croma', 'nykaa', 'tatacliq', 'reliancedigital', 'paytm', 'phonepe', 'apple', 'samsung', 'nike', 'adidas', 'puma', 'sbi', 'hdfcbank', 'icicibank'];
const BAD_TLD = new Set(['xyz', 'top', 'click', 'buzz', 'icu', 'cfd', 'sbs', 'cyou', 'monster', 'quest', 'rest', 'bond']);
function lev(a, b) { const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; }
function siteCheck(url) {
  let u; try { u = new URL(/^[a-z]+:\/\//i.test(url) ? url : 'https://' + url); } catch (e) { return { level: 'none', title: 'Not a website', checks: [] }; }
  const host = u.hostname.toLowerCase().replace(/^www\./, ''), labels = host.split('.'), cc = /^(co|com|org|net|gov|ac)$/.test(labels[labels.length - 2] || '') && labels[labels.length - 1].length === 2;
  const sld = labels[labels.length - (cc ? 3 : 2)] || host, tld = labels[labels.length - 1], checks = [], add = (level, label, detail) => checks.push({ level, label, detail });
  if (!/^https?:$/.test(u.protocol)) return { level: 'none', title: 'Not a website', checks: [] };
  if (platformOf(host)) return { level: 'ok', title: 'A shop this extension knows', host, checks: [{ level: 'ok', label: 'Known shop', detail: `${host} is the real ${platformOf(host)} site.` }] };
  add(u.protocol === 'https:' ? 'ok' : 'bad', 'Secure connection', u.protocol === 'https:' ? 'Uses HTTPS.' : 'No HTTPS. Anything you type, including card details, can be read on the way.');
  const key = sld.replace(/-/g, ''), tokens = host.split(/[.-]/);
  // A brand name anywhere in the address (even in a subdomain) when the registered domain is not the brand itself.
  const fake = BRANDS.find(b => key !== b && (tokens.includes(b) || (b.length >= 5 && (tokens.some(t => t.startsWith(b)) || lev(key, b) <= 1 || tokens.some(t => t !== b && lev(t, b) <= 1)))));
  const real = BRANDS.find(b => key === b);
  if (real) add('ok', 'Name', `${host} matches the brand name ${real}.`); else if (fake) add('bad', 'Imitates a known brand', `"${sld}" looks like ${fake} but is not its website. Look-alike sites are a common way to steal card details.`);
  else add('ok', 'Name', 'Does not imitate a well-known brand.');
  if (/^xn--/.test(sld) || labels.some(l => l.startsWith('xn--'))) add('bad', 'Look-alike characters', 'The address uses special characters that can look like normal letters.');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) add('bad', 'Raw IP address', 'Real shops use a name, not a number.');
  if (BAD_TLD.has(tld)) add('warn', 'Domain ending', `.${tld} addresses are cheap and common on throwaway sites.`);
  if ((sld.match(/-/g) || []).length >= 2) add('warn', 'Hyphens', 'Several hyphens in the name is typical of throwaway shop sites.');
  if ((sld.match(/\d/g) || []).length >= 3) add('warn', 'Numbers in the name', 'Many digits in a shop name is unusual.');
  if (/(sale|offer|deal|discount|outlet|clearance|mega|bigsale)/.test(sld) && sld.length > 12) add('warn', 'Sales wording', 'A name stuffed with "sale" or "offer" words is common on scam shops.');
  const worst = checks.some(c => c.level === 'bad') ? 'bad' : checks.some(c => c.level === 'warn') ? 'warn' : 'ok';
  return { level: worst, host, title: worst === 'bad' ? 'Do not enter payment details here' : worst === 'warn' ? 'Be careful with this site' : 'No warning signs in the address', checks };
}
// Domain age from the public registry (RDAP). Returns days, or null if the registry will not say.
async function domainAge(host, fetcher = fetch) {
  try {
    const r = await fetcher('https://rdap.org/domain/' + encodeURIComponent(host), { credentials: 'omit' });
    if (!r.ok) return null;
    const j = await r.json(), ev = (j.events || []).find(e => /registration/i.test(e.eventAction));
    const t = ev && Date.parse(ev.eventDate); return t ? Math.floor((Date.now() - t) / DAY) : null;
  } catch (e) { return null; }
}


const DEFAULTS = () => ({ budget: { total: 0, cats: {} }, expenses: [], seen: [], alerts: [], notified: {}, wishlist: [], coupons: [], goals: [], tomb: [], settings: { returnDays: 7, autoCompare: true, income: 0, name: '' } });
const counted = e => !e.returned;
const sum = a => a.reduce((s, e) => s + e.amount, 0);
const monthItems = (d, mk, cat) => d.expenses.filter(e => counted(e) && monthKey(e.t) === mk && (!cat || e.cat === cat));

function budgetCheck(d, price, cat, now = Date.now()) {
  const mk = monthKey(now), limits = [];
  if (d.budget.total > 0) limits.push({ name: 'monthly', room: d.budget.total - sum(monthItems(d, mk)) });
  if (d.budget.cats[cat] > 0) limits.push({ name: cat, room: d.budget.cats[cat] - sum(monthItems(d, mk, cat)) });
  if (!limits.length) return { level: 'none', title: 'No budget set', message: 'Set a budget to see whether this fits.' };
  const { name, room } = limits.sort((a, b) => a.room - b.room)[0];
  if (price > room) return { level: 'over', title: 'Over budget', message: room > 0 ? `${fmt(price - room)} more than the ${fmt(room)} left in your ${name} budget.` : `Your ${name} budget is already used up.` };
  const near = room - price < price * .2;
  return { level: near ? 'near' : 'ok', title: near ? 'Budget getting tight' : 'Within budget', message: `${fmt(room - price)} would be left in your ${name} budget.` };
}

// What you usually still spend after this day of the month: the median of up to six earlier months.
// Clothing spend is lumpy, so multiplying today's average by 30 would wildly overshoot after one big buy.
function usualRest(d, mk, day) {
  const [y, m] = mk.split('-').map(Number), live = d.expenses.filter(counted);
  if (!live.length) return null;
  const firstMonth = monthKey(Math.min(...live.map(e => e.t)));
  const months = [1, 2, 3, 4, 5, 6].map(back => monthKey(new Date(y, m - 1 - back, 1))).filter(k => k >= firstMonth);
  if (months.length < 2) return null;
  return { amount: median(months.map(k => sum(monthItems(d, k).filter(e => new Date(e.t).getDate() > day)))), months: months.length };
}

function stats(d, mk, now = Date.now()) {
  const [y, m] = mk.split('-').map(Number), days = new Date(y, m, 0).getDate(), current = mk === monthKey(now);
  const today = current ? new Date(now).getDate() : mk < monthKey(now) ? days : 0;
  const items = monthItems(d, mk), spent = sum(items), total = d.budget.total || 0;
  const daily = Array(days).fill(0); items.forEach(e => { daily[new Date(e.t).getDate() - 1] += e.amount; });
  let run = 0; const cumulative = daily.map(v => (run += v));
  const group = key => Object.entries(items.reduce((o, e) => { const k = e[key] || 'Offline or other'; o[k] = (o[k] || 0) + e.amount; return o; }, {})).sort((a, b) => b[1] - a[1]);
  const trend = [5, 4, 3, 2, 1, 0].map(back => { const k = monthKey(new Date(y, m - 1 - back, 1)); return [k, sum(monthItems(d, k))]; });

  // Today's allowance: what was left this morning, split over the remaining days, minus what you spent today.
  let day = null;
  if (total && current) {
    const spentToday = daily[today - 1], daysLeft = days - today + 1;
    const allowance = Math.max(0, total - (spent - spentToday)) / daysLeft;
    day = { allowance, spentToday, daysLeft, left: Math.max(0, Math.min(allowance - spentToday, total - spent)) };
  }
  const rest = current ? usualRest(d, mk, today) : null;
  // Compare like with like: this month so far against last month up to the same day.
  const prevKey = monthKey(new Date(y, m - 2, 1));
  let vsLast = null;
  if (today && d.expenses.some(e => counted(e) && monthKey(e.t) <= prevKey)) {
    const before = sum(monthItems(d, prevKey).filter(e => !current || today === days || new Date(e.t).getDate() <= today));
    vsLast = { before, diff: spent - before };
  }
  const pace = total ? total * today / days : null;
  return { days, today, current, spent, total, count: items.length, cumulative, daily, trend, day, vsLast, pace,
    left: total ? total - spent : null,
    forecast: rest ? { amount: spent + rest.amount, rest: rest.amount, months: rest.months } : null,
    byCat: Object.fromEntries(group('cat')), byShop: group('plat'),
    saved: d.wishlist.filter(w => w.status === 'skipped' && monthKey(w.doneAt) === mk).reduce((s, w) => s + w.price, 0) };
}

// ---------- Behaviour, goals and advice ----------
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// How the person spends: when, where, on what, how often, and how well they keep to their budget.
function behavior(d, now = Date.now()) {
  const live = d.expenses.filter(counted), n = live.length, total = sum(live);
  const weekday = Array(7).fill(0), weekdayN = Array(7).fill(0), hour = Array(24).fill(0), byCat = {}, byShop = {}, byDay = {}, byMonth = {};
  for (const e of live) {
    const t = new Date(e.t), h = t.getHours();
    weekday[t.getDay()] += e.amount; weekdayN[t.getDay()]++; hour[h] += e.amount;
    byCat[e.cat] = (byCat[e.cat] || 0) + e.amount; const shop = e.plat || 'Offline or other'; byShop[shop] = (byShop[shop] || 0) + e.amount;
    byDay[dayKey(e.t)] = (byDay[dayKey(e.t)] || 0) + e.amount; const mk = monthKey(e.t); byMonth[mk] = (byMonth[mk] || 0) + e.amount;
  }
  const sorted = [...live].sort((a, b) => a.t - b.t), gaps = sorted.slice(1).map((e, i) => (e.t - sorted[i].t) / DAY);
  const share = f => (n ? live.filter(f).length / n : 0), hr = e => new Date(e.t).getHours(), dow = e => new Date(e.t).getDay();
  const cur = monthKey(now), budgetMonths = d.budget.total > 0 ? Object.keys(byMonth).filter(k => k < cur).sort() : [];
  let streak = 0; for (let i = budgetMonths.length - 1; i >= 0 && byMonth[budgetMonths[i]] <= d.budget.total; i--) streak++;
  const skipped = d.wishlist.filter(w => w.status === 'skipped'), bought = d.wishlist.filter(w => w.status === 'bought');
  const top = (o, k = 3) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, k);
  return { n, total, avg: n ? total / n : 0, median: n ? median(live.map(e => e.amount)) : 0, biggest: [...live].sort((a, b) => b.amount - a.amount).slice(0, 5),
    weekday, weekdayN, hour, byCat, byShop, byDay, byMonth, topCats: top(byCat), topShops: top(byShop),
    topShopShare: n ? Math.max(0, ...Object.values(byShop)) / total : 0, topCatShare: n ? Math.max(0, ...Object.values(byCat)) / total : 0,
    night: share(e => hr(e) >= 23 || hr(e) < 5), weekend: share(e => dow(e) === 0 || dow(e) === 6),
    returnRate: d.expenses.length ? d.expenses.filter(e => e.returned).length / d.expenses.length : 0, gapDays: gaps.length ? sum(gaps.map(g => ({ amount: g }))) / gaps.length : 0,
    withinMonths: budgetMonths.filter(k => byMonth[k] <= d.budget.total).length, budgetMonths: budgetMonths.length, streak,
    discipline: skipped.length + bought.length ? skipped.length / (skipped.length + bought.length) : null, skippedAmount: sum(skipped.map(w => ({ amount: w.price }))),
    couponSaved: sum(d.coupons.map(c => ({ amount: c.saved }))), first: sorted.length ? sorted[0].t : null, busiestDay: top(Object.fromEntries(WEEKDAYS.map((w, i) => [w, weekday[i]])), 1)[0] || null };
}

// Progress towards a goal. Three kinds: put money aside by a date, keep a category (or everything) under a monthly cap, or cut spending by a percentage.
function goalProgress(d, g, now = Date.now()) {
  const cur = monthKey(now), [y, m] = cur.split('-').map(Number), spentIn = (k, cat) => sum(monthItems(d, k, cat));
  const prev = [1, 2, 3].map(b => monthKey(new Date(y, m - 1 - b, 1))).filter(k => d.expenses.some(e => counted(e) && monthKey(e.t) <= k));
  if (g.type === 'cap') {
    const spent = spentIn(cur, g.cat || undefined), pct = Math.min(100, spent / g.target * 100);
    return { pct, status: spent > g.target ? 'over' : spent >= g.target * .8 ? 'near' : 'ok', headline: `${fmt(spent)} of ${fmt(g.target)} this month`, detail: spent > g.target ? `${fmt(spent - g.target)} over the cap.` : `${fmt(g.target - spent)} left under the cap.` };
  }
  if (g.type === 'reduce') {
    const base = prev.length ? sum(prev.map(k => ({ amount: spentIn(k, g.cat || undefined) }))) / prev.length : 0;
    if (!base) return { pct: 0, status: 'none', headline: 'Needs one earlier month of spending', detail: 'The goal compares this month with your recent average.' };
    const limit = base * (1 - g.target / 100), spent = spentIn(cur, g.cat || undefined);
    return { pct: Math.min(100, spent / limit * 100), status: spent > limit ? 'over' : spent >= limit * .8 ? 'near' : 'ok', headline: `${fmt(spent)} of ${fmt(limit)} allowed`, detail: `${g.target}% below your usual ${fmt(base)} a month.` };
  }
  const base = d.settings.income || d.budget.total;
  if (!base) return { pct: 0, status: 'none', headline: 'Needs your monthly income', detail: 'Add it in Settings so saving can be measured.' };
  const firstKey = monthKey(g.createdAt), done = []; for (let i = 1; i < 120; i++) { const k = monthKey(new Date(y, m - 1 - i, 1)); if (k < firstKey) break; done.push(k); }
  const saved = Math.max(0, sum(done.map(k => ({ amount: base - spentIn(k) })))), pct = Math.min(100, saved / g.target * 100);
  const typical = prev.length ? sum(prev.map(k => ({ amount: base - spentIn(k) }))) / prev.length : null, left = g.deadline ? Math.max(1, Math.ceil((g.deadline - now) / (30 * DAY))) : null;
  const need = left ? Math.max(0, (g.target - saved) / left) : null;
  const status = pct >= 100 ? 'ok' : need == null || typical == null ? 'none' : typical >= need ? 'ok' : typical > 0 ? 'near' : 'over';
  return { pct, status, saved, need, typical, headline: `${fmt(saved)} of ${fmt(g.target)} saved`, detail: pct >= 100 ? 'Goal reached.' : need != null ? `Save ${fmt(need)} a month for ${left} month${left === 1 ? '' : 's'}.${typical != null ? ` You usually keep ${fmt(Math.max(0, typical))}.` : ''}` : 'Set a date to see how much to save each month.' };
}

// Plain advice with a next step, worst news first.
function insights(d, now = Date.now()) {
  const out = [], mk = monthKey(now), s = stats(d, mk, now), b = behavior(d, now), add = (level, title, text, tab, label) => out.push({ level, title, text, tab, label });
  if (!d.budget.total) add('info', 'Set a monthly budget', 'A budget lets the dashboard warn you before you overspend, and work out what is safe to spend each day.', 'settings', 'Set budget');
  else {
    const used = s.spent / s.total, daysLeft = s.days - s.today + 1, items = d.expenses.filter(e => counted(e) && e.returnBy > now);
    if (used >= 1) {
      add('bad', `You are ${fmt(s.spent - s.total)} over budget`, `Pause everything non-essential until next month.${items.length ? ` ${fmt(sum(items))} of this month's purchases can still be returned.` : ''}${s.byCat && Object.keys(s.byCat).length ? ` Most went on ${Object.entries(s.byCat).sort((a, c) => c[1] - a[1])[0][0]}.` : ''}`, items.length ? 'purchases' : 'home', items.length ? 'Review returns' : 'See where it went');
    } else if (used >= .8) add('warn', `${Math.round(used * 100)}% of your budget is used`, `${fmt(s.left)} is left for ${daysLeft} day${daysLeft === 1 ? '' : 's'}, about ${fmt(s.left / daysLeft)} a day. Wait a day on anything you were about to buy.`, 'watch', 'Open wait list');
    else if (s.current && s.pace && s.spent - s.pace > s.total * .1) add('warn', 'You are spending faster than your budget allows', `${fmt(s.spent - s.pace)} more than an even pace by today. Keep to about ${fmt(s.left / daysLeft)} a day for the rest of the month.`, 'analytics', 'See the pace');
    if (s.current && s.forecast && s.forecast.amount > s.total && used < 1) add('warn', `Heading for ${fmt(s.forecast.amount - s.total)} over by month end`, `Based on what you usually spend later in the month. Trimming ${fmt((s.forecast.amount - s.total) / daysLeft)} a day would fix it.`, 'goals', 'Set a cap');
    for (const [cat, cap] of Object.entries(d.budget.cats)) { const sp = sum(monthItems(d, mk, cat)); if (sp > cap) add('bad', `${cat} is ${fmt(sp - cap)} over its limit`, `You set ${fmt(cap)} and have spent ${fmt(sp)}. Move the rest of this month's ${cat.toLowerCase()} purchases to next month.`, 'purchases', 'See purchases'); else if (sp >= cap * .8) add('warn', `${cat} is nearly at its limit`, `${fmt(cap - sp)} left of ${fmt(cap)}.`, 'analytics', 'See categories'); }
    if (used < .8 && s.current && s.today > 5 && !(s.pace && s.spent - s.pace > s.total * .1)) add('ok', 'You are on track', `${fmt(s.left)} left with ${daysLeft} days to go.${d.goals.some(g => g.type === 'save') ? '' : ' Put some of it toward a goal.'}`, 'goals', 'Set a goal');
  }
  for (const e of d.expenses.filter(e => counted(e) && !e.reminded && e.returnBy > now && e.returnBy - now < 3 * DAY)) add('warn', 'A return window is closing', `${e.title.slice(0, 50)}: return by ${new Date(e.returnBy).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} if you do not want it.`, 'purchases', 'Open purchases');
  const ready = d.wishlist.filter(w => w.status === 'waiting' && now - w.t >= COOL_OFF);
  if (ready.length) add('info', `${ready.length} item${ready.length === 1 ? '' : 's'} ready to decide`, `You waited 48 hours on ${ready.map(w => w.title.slice(0, 30)).slice(0, 2).join(' and ')}. Still want ${ready.length === 1 ? 'it' : 'them'}?`, 'watch', 'Decide');
  for (const g of d.goals) { const p = goalProgress(d, g, now); if (p.status === 'over') add('bad', `Goal "${g.name}" is off track`, p.detail, 'goals', 'Review goal'); else if (p.status === 'near') add('warn', `Goal "${g.name}" needs attention`, p.detail, 'goals', 'Review goal'); else if (p.pct >= 100) add('ok', `Goal "${g.name}" reached`, 'Nice work. Set the next one.', 'goals', 'New goal'); }
  if (b.n >= 8) {
    if (b.night > .3) add('info', 'Many purchases happen late at night', `${Math.round(b.night * 100)}% were made between 11 pm and 5 am. Late-night buys are the ones most often regretted. Use the 48-hour wait list for them.`, 'profile', 'See my habits');
    if (b.topShopShare > .6) add('info', `Most of your spending is on ${b.topShops[0][0]}`, `${Math.round(b.topShopShare * 100)}% of everything. Compare prices on other shops before checkout.`, 'analytics', 'See shops');
    if (b.topCatShare > .5 && b.topCats[0]) add('info', `${b.topCats[0][0]} is over half of your spending`, `${Math.round(b.topCatShare * 100)}% of the total. A category limit would keep it in check.`, 'settings', 'Set a limit');
    if (b.returnRate > .2) add('info', 'You return a lot of what you buy', `${Math.round(b.returnRate * 100)}% of purchases were returned. Checking size guides and reviews first could save the effort.`, 'profile', 'See my habits');
    if (b.discipline != null && b.discipline >= .5) add('ok', 'The 48-hour wait list is working', `You skipped ${Math.round(b.discipline * 100)}% of items after waiting, saving ${fmt(b.skippedAmount)}.`, 'profile', 'See my habits');
  }
  const rank = { bad: 0, warn: 1, info: 2, ok: 3 };
  return out.sort((a, c) => rank[a.level] - rank[c.level]);
}

// ---------- Assistant ----------
// ---------- Help topics ----------
// [question, answer, phrases that should bring the answer up]. Asking the question exactly as written always finds its own answer.
const FAQ = [
  ['Is my data private? Where is it stored?', 'Everything is stored in this browser on your computer. Nothing is sent to any server of ours, and there is no account. The only network requests the extension makes are to the shops themselves, to read prices and compare them, and, if you use Site check, to a public domain registry. You can export or delete your data in Settings.', ['is my data private', 'privacy', 'where is my data', 'where does my data', 'who can see', 'data stored', 'is it safe to use']],
  ['How does price history work?', 'The graph shows prices this extension has seen. It records a price each time you open a product, and again in the background for products you watch. So history starts the day you first open or watch a product; there is no shared or past data. The more days it has, the more reliable the "buy or wait" call becomes (it shows its confidence).', ['price history', 'history work', 'history empty', 'no history', 'graph empty', 'how far back', 'years of', 'why is the graph']],
  ['How does price compare work?', 'On a product page the extension reads the search pages of other shops for the same product and matches by brand, model number and title, not by picture. Amazon, Flipkart and Croma can be read. Other shops load results with scripts, so they show as "could not read" with a button to search them yourself. Always open a match to confirm it is the same item.', ['compare work', 'how does compare', 'price compare', 'cheaper elsewhere', 'same product', 'compare prices', 'other shops']],
  ['What does the trust score mean?', 'It is a set of warning signs, not proof. Seven separate checks run on the listing: price against other shops, whether the discount is believable, the seller, whether a brand is named, an honest title, the reviews, and price games before a sale. The Trust tab shows what each check found. Several warnings together matter more than one.', ['trust score', 'trust check', 'how do you check', 'risk score', 'is this listing fake', 'scam listing']],
  ['How can I tell if a discount is fake?', 'Look at what the price has actually been, not at the MRP. A "60% off" is not a deal if the product has sold at that price for weeks, or if the price was raised just before the sale. The Price tab\'s deal scanner does this check from the history it has, and the Trust tab flags MRPs far above what other shops charge.', ['fake discount', 'discount is fake', 'tell if a discount', 'real deal', 'inflated mrp', 'is this discount real', 'is the discount real', 'discount real']],
  ['How does Auto Coupon work?', 'On a cart or checkout page with a coupon box, an Auto Coupon button appears. It tries the codes you saved plus any code the page itself shows, reads the total before and after each one, and keeps the code that lowers it most. It needs codes to try: save them in the Watchlist tab of the dashboard, or from the button itself.', ['auto coupon', 'coupon work', 'apply coupon', 'find coupons', 'promo code', 'how do coupons', 'add a coupon', 'coupon codes']],
  ['How do price alerts work?', 'Open a product, go to its Alerts tab, and pick a target price. The extension re-reads the price about every 6 hours while Chrome is open and sends a notification when it reaches your target. Some shops block background checks; those show "could not check" and update when you visit the page. Email alerts are not possible without a server.', ['price alert', 'set an alert', 'watch a price', 'notify me', 'how do alerts', 'alert work', 'target price']],
  ['How do I import my past orders?', 'Open your order-history page on Amazon (or another supported shop). A Spend Lens box appears at the bottom left with an "Add these orders" button. It reads the orders visible on the page, so scroll first to load more. Each order is imported once, so pressing it again is safe. Check the numbers afterwards.', ['import my', 'import order', 'import past', 'past orders', 'order history', 'spend lens', 'load my orders', 'old orders']],
  ['How do I set a budget?', 'Go to Settings. Enter a monthly total, and optionally a limit for each category, then press Save budgets. The Home screen then shows what is left, what is safe to spend today and a month-end estimate. You will get a notification at 80% and when you go over. Add your monthly income there too if you want savings goals.', ['set a budget', 'set budget', 'change budget', 'change my budget', 'monthly budget', 'category limit', 'how do i budget']],
  ['How do goals work?', 'In the Goals tab you can save money by a date, cap monthly spending (for everything or one category), or spend a set percentage less than usual. Each goal shows progress and, for saving, how much to put aside each month. Saving is measured from your monthly income (set in Settings) minus what you spend.', ['how do goals', 'goal work', 'set a goal', 'create a goal', 'add a goal', 'savings goal', 'new goal']],
  ['What is the 48-hour wait list?', 'Press "Wait 48 hours" on a product instead of buying it. After two days you get a reminder: still want it? Skipping it counts as money saved, which the dashboard keeps track of. It is a simple way to avoid impulse buys, especially late at night.', ['wait list', '48 hour', '48-hour', 'wait 48', 'cooling off', 'impulse']],
  ['How do I back up or move my data to another computer?', 'In Settings, press Download backup to save a file with everything, or Export CSV for a spreadsheet. On another computer, install the extension and restore the backup file in Settings. Your data does not sync between devices automatically, because there is no account or server.', ['back up', 'backup', 'export', 'download my data', 'csv', 'restore', 'move my data', 'another computer', 'other device', 'another device', 'sync', 'multiple devices']],
  ['How do I delete my data?', 'Settings, then "Delete all data". It removes your purchases, budgets, price history, goals and chat from this browser. Removing the extension also removes everything. Download a backup first if you might want it later.', ['delete my data', 'delete all', 'erase', 'remove my data', 'reset everything', 'clear my data']],
  ['Which shops are supported?', 'Amazon.in, Flipkart, Myntra, Ajio, Meesho, Croma, Nykaa, Tata Cliq and Reliance Digital. Price history, trust check and Auto Coupon work on all of them, but live price compare can only read Amazon, Flipkart and Croma. The extension does nothing on banking, email or social sites.', ['which shops', 'supported shops', 'which stores', 'what sites', 'supported sites', 'which websites', 'supported stores']],
  ['How do the profile and log in work?', 'You can use everything as a guest. Create profile adds a name and password that lock the dashboard in this browser; Log out brings the lock back, and "Continue as guest" then shows sample data so your own stays private. It is a screen lock, not encryption. If you forget the password, "Forgot password?" removes the lock and keeps your data.', ['profile', 'log in', 'login', 'log out', 'password', 'guest', 'forgot password', 'sign in']],
  ['How does the price forecast work?', 'It compares today\'s price with this product\'s own history (lowest, average, highest) and with the usual Indian sale seasons, like Big Billion Days or Republic Day sales. It then says buy, wait or too early to call, with a confidence level. Sale dates change every year, and with only a few days of history it can only say so.', ['price forecast', 'buy or wait', 'best time to buy', 'when should i buy', 'how does the forecast', 'prediction work', 'should i wait']],
  ['How does Site check work?', 'Open the popup and choose Site check. It looks at the address itself: look-alike names such as amaz0n, no HTTPS, cheap throwaway domain endings, and many hyphens or digits. It also asks a public registry how old the website is, because brand-new shops are a common scam pattern. It cannot see inside a site, so a clean result is not a guarantee.', ['site check', 'check a website', 'is this website safe', 'is this site real', 'fake website', 'fake shop', 'scam site', 'look-alike', 'lookalike']],
  ['How do return reminders work?', 'When you add a purchase from a shop, the extension assumes a return window (7 days by default; change it in Settings) and reminds you two days before it closes. Items you mark Returned are left out of all totals. Always check the shop\'s own return policy, because it can differ by item.', ['return reminder', 'return days', 'return period', 'how long can i return']],
  ['Are you an AI? How do you work?', 'I am a built-in helper, not an AI service. I answer from the data saved in this browser and from the help topics here, so nothing leaves your computer and no key or account is needed. For anything I do not know, I offer a web search.', ['are you an ai', 'are you a bot', 'are you chatgpt', 'is this ai', 'how do you work', 'who are you']],
  ['How can I spot fake reviews?', 'Be cautious when a product has few reviews but a near-perfect rating, when almost all reviews are 5 stars, when many are posted on the same days with similar wording, or when reviews do not mention the product itself. The Trust tab flags the first two. Read the 3-star reviews: they are usually the most honest.', ['fake review', 'trust reviews', 'how to read reviews', 'reviews trustworthy', 'review manipulation']],
  ['How do I check a seller?', 'On Amazon and Flipkart, look at who is selling and shipping, not just the brand. Prefer the shop\'s own or a long-established seller, check the seller rating and count, and be careful when a third party sells a big brand far below other shops. The Trust tab shows the seller when the page lists one.', ['check a seller', 'seller rating', 'third party seller', 'trusted seller', 'is the seller']]
];
const faqFind = t => { let best = null, top = 0; for (const f of FAQ) { const n = f[2].filter(k => t.includes(k)).length; if (n > top) { top = n; best = f; } } return best; };

// Answers common questions from the data alone, with no network. Returns { text, chips }.
function assistantLocal(q, d, now = Date.now()) {
  const t = String(q || '').toLowerCase().trim(), dt = new Date(now), y = dt.getFullYear(), mk = monthKey(now), prev = monthKey(new Date(y, dt.getMonth() - 1, 1));
  const s = stats(d, mk, now), b = behavior(d, now), live = d.expenses.filter(counted), has = (...x) => x.some(v => (v instanceof RegExp ? v.test(t) : t.includes(v)));
  const reply = (text, chips = [], search = '') => ({ text, chips, search }), n = (c, w) => `${c} ${w}${c === 1 ? '' : 's'}`;
  const HELP = ['How am I doing this month?', 'Where can I cut spending?', 'What is my biggest purchase?', 'Can I afford ₹2,000?', 'How are my goals going?', 'What are my shopping habits?'];
  if (!t || has(/^(hi|hello|hey|help)\b/, 'what can you do')) return reply('I can answer questions about your spending, budget, goals and habits, explain how the extension works, and point you to a web search for anything else. Everything stays on your computer. Try one of these.', HELP);
  // Sale seasons, then the built-in help topics. Both come before the data questions so "how do I set a budget?" is not answered with your budget.
  if (has('next sale', 'when is the sale', 'upcoming sale', 'sale season', 'big billion', 'great indian festival', 'prime day', 'diwali sale', 'when are sales', 'when is the next sale')) {
    const sale = nextSale(now), fmtD = x => new Date(x).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    return reply(`${sale.ongoing ? `${sale.name} are on now (usually until ${fmtD(sale.end)}).` : `The next usual sale season is ${sale.name}, starting around ${fmtD(sale.start)} (${sale.daysTo} days from now).`} These are the usual seasons; shops announce exact dates each year. For electronics, festive and year-end sales usually give the lowest prices, but check the price history first: some "sale" prices are not lower than normal.`, ['How does the price forecast work?']);
  }
  const hit = faqFind(t);
  if (hit) return reply(hit[1]);

  const amt = (t.match(/(?:₹|rs\.?\s?)?\s?(\d[\d,]*(?:\.\d+)?)/) || [])[1];
  if (has('afford', 'can i buy', 'should i buy', 'can i spend') && amt) {
    const price = parseFloat(amt.replace(/,/g, '')), c = category(t), bc = budgetCheck(d, price, c, now);
    return reply(`${bc.title}. ${bc.message}${s.day ? ` Your safe amount for today is ${fmt(s.day.left)}.` : ''}`, ['How am I doing this month?', 'Where can I cut spending?']);
  }
  if (has('biggest', 'largest', 'most expensive', 'highest')) {
    if (!b.biggest.length) return reply('You have no purchases saved yet.');
    return reply('Your biggest purchases:\n' + b.biggest.slice(0, 3).map(e => `- ${e.title.slice(0, 50)}: ${fmt(e.amount)} (${e.cat}, ${new Date(e.t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })})`).join('\n'), ['What are my shopping habits?']);
  }
  if (has('goal', 'target', 'saving for')) {
    if (!d.goals.length) return reply('You have no goals yet. You can save for something, cap a category, or spend less than usual. Add one in the Goals tab.');
    return reply('Your goals:\n' + d.goals.map(g => { const p = goalProgress(d, g, now); return `- ${g.name}: ${p.headline}. ${p.detail}`; }).join('\n'), ['Where can I cut spending?']);
  }
  if (has('return')) {
    const items = d.expenses.filter(e => counted(e) && e.returnBy > now).sort((x, z) => x.returnBy - z.returnBy);
    return reply(items.length ? `You can still return ${n(items.length, 'item')}, worth ${fmt(sum(items))}:\n` + items.slice(0, 4).map(e => `- ${e.title.slice(0, 40)}: by ${new Date(e.returnBy).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`).join('\n') : 'No return windows are open right now.');
  }
  if (has('coupon', 'discount code', 'promo')) return reply(b.couponSaved ? `Auto Coupon has saved you ${fmt(b.couponSaved)} so far.` : 'No coupon savings yet. Auto Coupon appears on cart pages that have a coupon box.');
  if (has('price drop', 'watching', 'watched', 'alert')) {
    const drops = priceDrops(d.seen, now);
    return reply(`${d.alerts.length ? `You are watching ${n(d.alerts.length, 'product')}.` : 'You are not watching any products.'}${drops.length ? ' Recent drops:\n' + drops.slice(0, 3).map(x => `- ${x.rec.title.slice(0, 40)}: ${fmt(x.from)} to ${fmt(x.to)} (−${x.pct}%)`).join('\n') : ' No recent price drops.'}`);
  }
  if (has(/habit|favou?rite|pattern|behaviou?r|when do i|where do i shop|which shop|how often/)) {
    if (b.n < 3) return reply('I need a few more purchases to spot habits. Add some and ask again.');
    return reply(`Here is what stands out:\n- Favourite shop: ${b.topShops[0][0]} (${Math.round(b.topShopShare * 100)}% of spending)\n- Favourite category: ${b.topCats[0][0]} (${Math.round(b.topCatShare * 100)}%)\n- Average purchase: ${fmt(b.avg)}, a new purchase about every ${Math.round(b.gapDays) || 1} days\n- Busiest day: ${b.busiestDay ? b.busiestDay[0] : 'unknown'}; ${Math.round(b.weekend * 100)}% on weekends, ${Math.round(b.night * 100)}% late at night\n- Return rate: ${Math.round(b.returnRate * 100)}%`, ['Where can I cut spending?']);
  }
  if (has(/cut|save|saving|reduce|tip|advice|improve|overspend|control|less/)) {
    const adv = insights(d, now).filter(i => i.level !== 'ok').slice(0, 3);
    const cat = Object.entries(s.byCat).sort((x, z) => z[1] - x[1])[0];
    return reply((adv.length ? adv.map(i => `- ${i.title}. ${i.text}`).join('\n') : 'Nothing needs attention right now.') + (cat && s.spent ? `\n\nYour biggest category this month is ${cat[0]} at ${fmt(cat[1])}. Trimming it by a fifth would free ${fmt(cat[1] * .2)}.` : ''), ['How am I doing this month?']);
  }
  if (has('forecast', 'month end', 'end of the month', 'end of month', 'will i exceed', 'go over', 'predict')) {
    if (!s.total) return reply('Set a monthly budget first, then I can say whether you will stay within it.');
    return reply(s.forecast ? `Based on what you usually spend later in the month, you are likely to finish around ${fmt(s.forecast.amount)}. That is ${s.forecast.amount > s.total ? fmt(s.forecast.amount - s.total) + ' over' : fmt(s.total - s.forecast.amount) + ' under'} your ${fmt(s.total)} budget.` : `I need two earlier months of data for a forecast. For now: ${fmt(s.spent)} spent, ${fmt(s.left)} left.`);
  }
  // How much did I spend on ...?
  const catName = CATN.find(c => c !== 'Other' && t.includes(c.toLowerCase())) || (category(t) !== 'Other' ? category(t) : null);
  const shop = [...new Set(Object.values(PLAT))].find(p => t.includes(p.toLowerCase()));
  if (has(/spen[dt]|bought|buy|cost|paid|total|how much/) && !has('left', 'remaining')) {
    const per = has('last month') ? 'last' : has('this month', 'so far') ? 'this' : has('year') ? 'year' : has('all time', 'ever', 'overall') ? 'all' : 'both';
    const inP = (e, p) => p === 'all' || (p === 'year' ? new Date(e.t).getFullYear() === y : monthKey(e.t) === (p === 'last' ? prev : mk));
    const pick = live.filter(e => (!catName || e.cat === catName) && (!shop || e.plat === shop)), label = [catName, shop && 'on ' + shop].filter(Boolean).join(' ') || 'everything';
    const line = (p, name) => { const x = pick.filter(e => inP(e, p)); return `${name}: ${fmt(sum(x))} (${n(x.length, 'purchase')})`; };
    const parts = per === 'both' ? [line('this', 'This month'), line('all', 'All time')] : [line(per, { last: 'Last month', this: 'This month', year: `In ${y}`, all: 'All time' }[per])];
    const big = [...pick].sort((x, z) => z.amount - x.amount)[0];
    return reply(`Spending on ${label}:\n` + parts.map(p => '- ' + p).join('\n') + (big && (catName || shop) ? `\nLargest: ${big.title.slice(0, 40)}, ${fmt(big.amount)}.` : ''), ['How am I doing this month?', 'What is my biggest purchase?']);
  }
  if (has('left', 'remaining', 'safe to spend', 'budget') && !has('how am i')) {
    if (!s.total) return reply('You have not set a monthly budget yet. Set one in Settings and I can tell you what is left.');
    return reply(`${s.left < 0 ? `You are ${fmt(-s.left)} over your ${fmt(s.total)} budget.` : `You have ${fmt(s.left)} left of your ${fmt(s.total)} budget.`}${s.day ? ` Safe to spend today: ${fmt(s.day.left)}.` : ''}`, ['Where can I cut spending?']);
  }
  if (has('last month', 'compare', 'versus', ' vs ')) {
    const lm = sum(monthItems(d, prev));
    return reply(`This month: ${fmt(s.spent)}. Last month: ${fmt(lm)}.${s.vsLast ? ` By the same day last month you had spent ${fmt(s.vsLast.before)}, so you are ${s.vsLast.diff > 0 ? fmt(s.vsLast.diff) + ' higher' : fmt(-s.vsLast.diff) + ' lower'}.` : ''}`);
  }
  if (has(/how am i|doing|status|overview|summary|this month|on track|how('s| is) my/)) {
    const sm = monthSummary(s), top = Object.entries(s.byCat).sort((x, z) => z[1] - x[1])[0];
    return reply(`${sm.text}\n- Spent this month: ${fmt(s.spent)} (${n(s.count, 'purchase')})${s.total ? `\n- Budget left: ${fmt(s.left)} of ${fmt(s.total)}` : ''}${s.forecast ? `\n- Likely month-end total: ${fmt(s.forecast.amount)}` : ''}${top ? `\n- Biggest category: ${top[0]}, ${fmt(top[1])}` : ''}`, ['Where can I cut spending?', 'How are my goals going?']);
  }
  return reply('I could not find that in your data or my help topics. I can answer questions about your spending, budget, goals, returns and habits, and explain how the extension works. For anything else you can search the web:', HELP.slice(0, 3), String(q).trim().slice(0, 200));
}

// One plain sentence about how the month is going.
function monthSummary(s) {
  if (!s.total) return { level: 'none', text: 'Set a monthly budget to see what you can spend.' };
  if (s.left < 0) return { level: 'over', text: `You are ${fmt(-s.left)} over budget.` };
  if (!s.current) return { level: 'ok', text: s.today ? `You finished ${fmt(s.left)} under budget.` : 'This month has not started.' };
  const ahead = s.spent - s.pace;
  if (ahead > s.total * .1) return { level: 'near', text: `Spending fast: ${fmt(ahead)} more than an even pace by today.` };
  return { level: 'ok', text: 'You are on track.' };
}

// One answer for a product: should I buy it?
function verdict(risk, b) {
  if (risk.lvl === 'bad') return { level: 'over', title: 'Check this listing first' };
  if (b.level === 'over') return { level: 'over', title: 'Over your budget' };
  if (risk.lvl === 'mid') return { level: 'near', title: 'Look closely before buying' };
  if (b.level === 'near') return { level: 'near', title: 'Fits, but only just' };
  if (b.level === 'none') return { level: 'none', title: 'No budget set yet' };
  return { level: 'ok', title: 'Fits your budget' };
}

function toCSV(expenses) {
  // Leading = + - @ would run as a formula in a spreadsheet.
  const cell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  return [['Date', 'Item', 'Category', 'Shop', 'Amount', 'Returned', 'Link'], ...[...expenses].sort((a, b) => a.t - b.t)
    .map(e => [dayKey(e.t), e.title, e.cat, e.plat, e.amount, e.returned ? 'yes' : '', e.url])].map(r => r.map(cell).join(',')).join('\r\n');
}

// Clean stored or imported data. Also upgrades data saved by version 1.
function sanitize(raw) {
  const d = DEFAULTS(), r = raw && typeof raw === 'object' ? raw : {};
  const str = (v, n = 160) => String(v == null ? '' : v).slice(0, n);
  const num = v => (Number.isFinite(+v) && +v > 0 ? +v : 0);
  const url = v => (/^https?:\/\//i.test(v) ? str(v, 600) : '');
  const arr = (v, n) => (Array.isArray(v) ? v.filter(o => o && typeof o === 'object').slice(-n) : []);
  const id = v => str(v, 40).replace(/[^a-z0-9]/gi, '') || uid(Date.now());
  const cat = (c, title) => (CATN.includes(c) ? c : category(title));
  d.budget.total = num(r.budget && r.budget.total); d.budget.u = num(r.budget && r.budget.u);
  for (const c of CATN) { const v = num(r.budget && r.budget.cats && r.budget.cats[c]); if (v) d.budget.cats[c] = v; }
  d.expenses = arr(r.expenses, 5000).filter(e => num(e.amount) && num(e.t)).map(e => ({ id: id(e.id), t: num(e.t), title: str(e.title) || 'Purchase', plat: str(e.plat, 40), cat: cat(e.cat, e.title), amount: num(e.amount), url: url(e.url), returned: !!e.returned, returnBy: num(e.returnBy), reminded: !!e.reminded, oid: str(e.oid, 80), u: num(e.u) }));
  d.seen = arr(r.seen, 300).filter(s => num(s.price) && url(s.url)).map(s => ({ url: url(s.url), title: str(s.title), plat: str(s.plat, 40), brand: str(s.brand, 60), price: num(s.price), mrp: num(s.mrp), t: num(s.t),
    risk: { t: num(s.risk && s.risk.t), lvl: ['ok', 'mid', 'bad'].includes(s.risk && s.risk.lvl) ? s.risk.lvl : 'ok', lab: str(s.risk && s.risk.lab, 30) },
    hist: arr(s.hist, 200).filter(h => num(h.p)).map(h => ({ t: num(h.t), p: num(h.p) })) }));
  d.alerts = arr(r.alerts, 200).filter(a => num(a.target)).map(a => ({ id: id(a.id), url: url(a.url), title: str(a.title), plat: str(a.plat, 40), target: num(a.target), hit: !!a.hit, last: num(a.last), checked: num(a.checked), failed: !!a.failed, u: num(a.u) }));
  d.wishlist = arr(r.wishlist, 300).filter(w => num(w.price)).map(w => ({ id: id(w.id), t: num(w.t), title: str(w.title), plat: str(w.plat, 40), url: url(w.url), price: num(w.price), status: ['waiting', 'bought', 'skipped'].includes(w.status) ? w.status : 'waiting', doneAt: num(w.doneAt), reminded: !!w.reminded, u: num(w.u) }));
  d.coupons = arr(r.coupons, 200).map(c => ({ id: id(c.id), code: str(c.code, 20).toUpperCase().replace(/[^A-Z0-9_-]/g, ''), plat: str(c.plat, 40), note: str(c.note, 80), used: num(c.used), fails: num(c.fails), saved: num(c.saved), u: num(c.u) })).filter(c => c.code);
  d.goals = arr(r.goals, 50).filter(g => num(g.target)).map(g => ({ id: id(g.id), name: str(g.name, 60) || 'Goal', type: ['save', 'cap', 'reduce'].includes(g.type) ? g.type : 'save', target: num(g.target), cat: CATN.includes(g.cat) ? g.cat : '', deadline: num(g.deadline), createdAt: num(g.createdAt), u: num(g.u) }));
  d.tomb = arr(r.tomb, 500).filter(t => t.id).map(t => ({ id: id(t.id), u: num(t.u) }));
  for (const k in r.notified || {}) d.notified[str(k, 60)] = 1;
  const days = r.settings && r.settings.returnDays; if (days != null) d.settings.returnDays = Math.min(60, num(days));
  d.settings.autoCompare = !(r.settings && r.settings.autoCompare === false);
  d.settings.income = num(r.settings && r.settings.income); d.settings.name = str(r.settings && r.settings.name, 40); d.settings.u = num(r.settings && r.settings.u);
  return d;
}

// Updates one watch with a fresh price. It alerts once, and again only after the price has gone back up.
function priceSeen(a, price, item, now, events) {
  if (a.url === item.url) { a.last = price; a.checked = now; a.failed = false; }
  if (price > a.target) { if (a.url === item.url) a.hit = false; return; }
  if (!a.hit) { a.hit = true; events.push({ title: 'Price drop', message: `${item.title.slice(0, 60)} is ${fmt(price)} (your target ${fmt(a.target)}).`, url: item.url }); }
}

// ---------- Accounts and sync ----------
// Each saved list has records with an id. A change stamps the record with the time (u); a deletion leaves a marker (tomb).
// Two devices then merge by keeping the newest version of every record, and a deleted record stays deleted.
const LISTS = ['expenses', 'wishlist', 'alerts', 'coupons', 'goals'], SYNC_KEYS = [...LISTS, 'budget', 'settings', 'tomb', 'notified'];
const sameBody = (a, b) => JSON.stringify({ ...a, u: 0 }) === JSON.stringify({ ...b, u: 0 });
function stampChanges(before, after, now) {
  for (const k of LISTS) {
    const old = new Map((before[k] || []).map(r => [r.id, r])), cur = new Set(after[k].map(r => r.id));
    for (const r of after[k]) { const o = old.get(r.id); if (!o || !sameBody(o, r)) r.u = now; }
    for (const [id] of old) if (!cur.has(id)) after.tomb.push({ id, u: now });
  }
  for (const k of ['budget', 'settings']) if (!sameBody(before[k] || {}, after[k])) after[k].u = now;
  after.tomb = after.tomb.sort((x, y) => y.u - x.u).slice(0, 500);
  return after;
}
const syncSubset = d => Object.fromEntries(SYNC_KEYS.map(k => [k, d[k]]));
function mergeData(local, remote) {
  const a = sanitize(local), b = sanitize(remote), out = sanitize(a), tomb = new Map();
  [...a.tomb, ...b.tomb].forEach(t => tomb.set(t.id, Math.max(tomb.get(t.id) || 0, t.u)));
  for (const k of LISTS) {
    const m = new Map();
    for (const r of [...a[k], ...b[k]]) { const o = m.get(r.id); if (!o || r.u > o.u) m.set(r.id, r); }
    out[k] = [...m.values()].filter(r => !(tomb.has(r.id) && tomb.get(r.id) >= r.u));
  }
  out.tomb = [...tomb].map(([id, u]) => ({ id, u })).sort((x, y) => y.u - x.u).slice(0, 500);
  out.budget = b.budget.u > a.budget.u ? b.budget : a.budget; out.settings = b.settings.u > a.settings.u ? b.settings : a.settings;
  out.notified = { ...a.notified, ...b.notified };
  return sanitize(out);
}
const syncChanged = (a, b) => JSON.stringify(syncSubset(sanitize(a))) !== JSON.stringify(syncSubset(sanitize(b)));

// Every change to the data goes through here. Returns the new data, notifications to show, and a result.
function applyOp(input, op, p = {}, now = Date.now()) {
  const d = sanitize(input), events = [], before = JSON.parse(JSON.stringify(d)); let result = { ok: true };
  const addExpense = x => {
    const amount = +x.amount; if (!(amount > 0)) return { ok: false, error: 'Enter an amount above zero.' };
    // A double click or a second tab must not count the same item twice.
    if (x.url && d.expenses.some(e => e.url === x.url && e.amount === amount && now - e.t < 10 * 60e3)) return { ok: true, duplicate: true };
    const t = +x.t || now, title = x.title || 'Purchase', days = d.settings.returnDays;
    d.expenses.push({ id: uid(now), t, title, plat: x.plat || '', cat: x.cat || category(title), amount, url: x.url || '', returned: false, returnBy: x.plat && days ? t + days * DAY : 0 });
    return { ok: true };
  };
  const find = (list, id) => list.find(o => o.id === String(id));
  if (op === 'addExpense') result = addExpense(p);
  else if (op === 'updateExpense') { const e = find(d.expenses, p.id); if (e && p.t && e.returnBy) e.returnBy += p.t - e.t; if (e) for (const k of ['title', 'cat', 'amount', 't', 'plat']) if (p[k] != null) e[k] = p[k]; }
  else if (op === 'deleteExpense') d.expenses = d.expenses.filter(e => e.id !== String(p.id));
  else if (op === 'setReturned') { const e = find(d.expenses, p.id); if (e) e.returned = !!p.returned; }
  else if (op === 'setBudget') d.budget = { total: p.total, cats: p.cats || {} };
  else if (op === 'setSettings') d.settings = { ...d.settings, ...Object.fromEntries(['returnDays', 'autoCompare', 'income', 'name'].filter(k => p[k] != null).map(k => [k, p[k]])) };
  else if (op === 'addGoal') { if (!(+p.target > 0)) result = { ok: false, error: 'Enter a target amount above zero.' }; else d.goals.push({ id: uid(now), name: p.name || 'Goal', type: p.type, target: +p.target, cat: p.cat || '', deadline: +p.deadline || 0, createdAt: now }); }
  else if (op === 'removeGoal') d.goals = d.goals.filter(g => g.id !== String(p.id));
  else if (op === 'applySynced') { const incoming = sanitize(p.data); for (const k of SYNC_KEYS) d[k] = incoming[k]; return { data: sanitize(d), events, result }; }
  else if (op === 'addAlert') { if (+p.target > 0) { d.alerts = d.alerts.filter(a => !p.url || a.url !== p.url); d.alerts.push({ ...p, id: uid(now), hit: false }); } else result = { ok: false, error: 'Enter a target price.' }; }
  else if (op === 'removeAlert') d.alerts = d.alerts.filter(a => a.id !== String(p.id));
  else if (op === 'addWish') { if (!d.wishlist.some(w => w.status === 'waiting' && w.url && w.url === p.url)) d.wishlist.push({ ...p, id: uid(now), t: now, status: 'waiting' }); }
  else if (op === 'resolveWish') { const w = find(d.wishlist, p.id); if (w && w.status === 'waiting') { w.status = p.status; w.doneAt = now; if (p.status === 'bought') result = addExpense({ title: w.title, plat: w.plat, url: w.url, amount: w.price }); } }
  else if (op === 'removeWish') d.wishlist = d.wishlist.filter(w => w.id !== String(p.id));
  else if (op === 'addCoupon') {
    const code = String(p.code || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 20);
    if (code.length < 3) result = { ok: false, error: 'Enter a coupon code.' };
    else if (!d.coupons.some(c => c.code === code && c.plat === (p.plat || ''))) d.coupons.push({ id: uid(now), code, plat: p.plat || '', note: p.note || '', used: 0, fails: 0, saved: 0 });
  }
  else if (op === 'removeCoupon') d.coupons = d.coupons.filter(c => c.id !== String(p.id));
  else if (op === 'couponResult') {
    // Auto Coupon reports each code it tried. A code that worked and was not known yet is kept.
    const code = String(p.code || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 20), saved = Math.max(0, +p.saved || 0);
    let c = d.coupons.find(x => x.code === code && (!x.plat || x.plat === p.plat));
    if (!c && code && saved > 0) d.coupons.push((c = { id: uid(now), code, plat: p.plat || '', note: 'Found while shopping', used: 0, fails: 0, saved: 0 }));
    if (c) { if (saved > 0) { c.used++; c.saved += saved; } else c.fails++; }
  }
  else if (op === 'importOrders') {
    // Orders read from a shop's order-history page. Each order id is imported once.
    const have = new Set(d.expenses.map(e => e.oid).filter(Boolean)); let added = 0, skipped = 0;
    for (const o of (Array.isArray(p.orders) ? p.orders : []).slice(0, 200)) {
      const amount = +o.amount, t = +o.t, oid = String(o.oid || '').slice(0, 80);
      if (!(amount > 0) || !(t > 0) || t > now + DAY || !oid || have.has(oid)) { skipped++; continue; }
      have.add(oid); added++;
      d.expenses.push({ id: uid(now) + added, t, title: o.title || 'Order', plat: o.plat || '', cat: category(o.title), amount, url: o.url || '', returned: false, returnBy: 0, oid });
    }
    result = { ok: true, added, skipped };
  }
  else if (op === 'import') return { data: stampChanges(before, sanitize(p.data), now), events, result };
  else if (op === 'clear') return { data: stampChanges(before, DEFAULTS(), now), events, result };
  else if (op === 'seen') {
    const rec = { ...p.rec, t: now }, old = d.seen.find(r => r.url === rec.url);
    rec.hist = old ? old.hist.slice(-199) : [];
    if (!old || old.price !== rec.price) rec.hist.push({ t: now, p: rec.price });
    const comps = d.seen.filter(r => r.plat !== rec.plat && comparable(r, rec) && now - r.t < 30 * DAY);
    const ref = comps.length ? median(comps.map(r => r.price)) : null, s = score({ ...rec, ref, n: comps.length, now });
    rec.risk = { t: s.t, lvl: s.lvl, lab: s.lab };
    // Watched products are never pushed out by newer ones.
    const rest = [...d.seen.filter(r => r.url !== rec.url), rec], watched = new Set(d.alerts.map(a => a.url));
    let drop = rest.length - 300;
    d.seen = rest.filter(r => !(drop > 0 && !watched.has(r.url) && drop--));
    const cheaper = comps.filter(r => r.risk.lvl !== 'bad' && r.price < rec.price * .97).sort((a, b) => a.price - b.price)[0] || null;
    for (const a of d.alerts) if (a.url === rec.url || sim(a.title, rec.title) >= .6) priceSeen(a, rec.price, rec, now, events);
    result = { rec, s, cheaper };
  } else if (op === 'checked') {
    // Result of a background check. price is null when the page could not be read.
    const rec = d.seen.find(r => r.url === p.url);
    if (p.price && rec) { if (rec.price !== p.price) rec.hist = [...rec.hist.slice(-199), { t: now, p: p.price }]; rec.price = p.price; rec.t = now; }
    for (const a of d.alerts) if (a.url === p.url) { if (p.price) priceSeen(a, p.price, a, now, events); else { a.failed = true; a.checked = now; } }
  } else if (op === 'tick') {
    for (const e of d.expenses) if (!e.returned && !e.reminded && e.returnBy > now && e.returnBy - now < 2 * DAY) {
      e.reminded = true; events.push({ title: 'Return window closing', message: `${e.title.slice(0, 60)}: check by ${new Date(e.returnBy).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} if you want to return it.` });
    }
    for (const w of d.wishlist) if (w.status === 'waiting' && !w.reminded && now - w.t >= COOL_OFF) {
      w.reminded = true; events.push({ title: 'Still want it?', message: `48 hours are up for ${w.title.slice(0, 60)} (${fmt(w.price)}).` });
    }
  } else return { data: d, events, result: { ok: false, error: 'Unknown action' } };

  const out = sanitize(d), mk = monthKey(now);
  if (!['seen', 'checked', 'tick'].includes(op)) stampChanges(before, out, now);
  if (['addExpense', 'updateExpense', 'setBudget', 'resolveWish', 'setReturned'].includes(op)) {
    for (const [label, spent, cap] of [['Monthly', sum(monthItems(out, mk)), out.budget.total], ...Object.entries(out.budget.cats).map(([c, v]) => [c, sum(monthItems(out, mk, c)), v])]) {
      const lvl = !cap ? 0 : spent > cap ? 101 : spent >= cap * .8 ? 80 : 0, key = `${mk}:${label}:${cap}:${lvl}`;
      if (lvl && !out.notified[key]) { out.notified[key] = 1; events.push({ title: lvl > 100 ? 'Budget exceeded' : 'Budget warning', message: `${label} budget: ${fmt(spent)} of ${fmt(cap)} used.` }); }
    }
  }
  return { data: out, events, result };
}

if (typeof module !== 'undefined') module.exports = { FAQ, assistantLocal, LISTS, SYNC_KEYS, stampChanges, syncSubset, mergeData, syncChanged, behavior, goalProgress, insights, words, modelTokens, matchLevel, shopQuery, parseResults, pickMatches, marketPrice, nextSale, forecast, siteCheck, domainAge, lev, CHECKOUT, rangeHist, dealScan, priceDrops, priceStats, lookalikes, readPrice, checkable, monthSummary, verdict, category, parsePrice, monthKey, platformOf, score, sim, comparable, budgetCheck, stats, toCSV, sanitize, applyOp, DEFAULTS, DAY, fmt };
// Made by Harsh Marathe
