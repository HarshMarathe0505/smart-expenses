// Smart Expenses | Made by Harsh Marathe | Copyright (c) 2026 Harsh Marathe | MIT License
process.env.TZ = 'Asia/Kolkata';
const test = require('node:test'), assert = require('node:assert');
const S = require('../extension/shared.js');
const now = new Date(2026, 11, 15, 12).getTime();

test('month is local time, not UTC', () => assert.equal(S.monthKey(new Date(2026, 11, 1, 1).getTime()), '2026-12'));
test('categories', () => {
  assert.equal(S.category('Men bootcut jeans'), 'Bottoms');
  assert.equal(S.category('Women boot cut jeans'), 'Bottoms');
  assert.equal(S.category('Dell laptop'), 'Electronics'); assert.equal(S.category('Matte lipstick'), 'Beauty'); assert.equal(S.category('Random thing'), 'Other');
  assert.equal(S.category('Fleece sweatshirt'), 'Tops');
  assert.equal(S.category('Ankle boots'), 'Footwear');
});
test('price parsing', () => { assert.equal(S.parsePrice('₹1,299₹2,599'), 1299); assert.equal(S.parsePrice('Rs. 499'), 499); assert.equal(S.parsePrice(''), null); });
test('look-alike hosts are not shops', () => { assert.equal(S.platformOf('notamazon.in'), null); assert.equal(S.platformOf('www.amazon.in'), 'Amazon'); });
test('v1 data upgrades', () => {
  const d = S.sanitize({ budget: { total: 5000, cats: { Tops: 1000 } }, expenses: [{ id: 123, t: now, title: 'Shirt', plat: 'Amazon', cat: 'Tops', amount: 500 }] });
  assert.equal(d.expenses[0].id, '123'); assert.equal(d.budget.cats.Tops, 1000); assert.deepEqual(d.wishlist, []);
});
test('hostile backup is neutralised', () => {
  const d = S.sanitize({ expenses: [{ id: '"><img>', t: now, amount: 5, title: 'x', cat: '<b>', url: 'javascript:alert(1)' }, { amount: -1, t: now }] });
  assert.equal(d.expenses.length, 1); assert.equal(d.expenses[0].url, ''); assert.equal(d.expenses[0].id, 'img'); assert.equal(d.expenses[0].cat, 'Other');
});
test('add, dedupe, warn, return', () => {
  let r = S.applyOp(S.DEFAULTS(), 'setBudget', { total: 1000 }, now);
  r = S.applyOp(r.data, 'addExpense', { title: 'Shoes', plat: 'Amazon', url: 'https://x/1', amount: 900 }, now);
  assert.equal(r.events[0].title, 'Budget warning');
  const again = S.applyOp(r.data, 'addExpense', { title: 'Shoes', url: 'https://x/1', amount: 900 }, now + 1000);
  assert.ok(again.result.duplicate); assert.equal(again.data.expenses.length, 1);
  const back = S.applyOp(r.data, 'setReturned', { id: r.data.expenses[0].id, returned: true }, now);
  assert.equal(S.stats(back.data, '2026-12', now).spent, 0);
  assert.equal(S.applyOp(r.data, 'tick', {}, now + 6 * S.DAY).events[0].title, 'Return window closing');
});
test('budget check handles used-up budgets', () => {
  const d = S.applyOp(S.applyOp(S.DEFAULTS(), 'setBudget', { total: 100 }, now).data, 'addExpense', { amount: 300 }, now).data;
  assert.match(S.budgetCheck(d, 50, 'Tops', now).message, /already used up/);
});
test('wait list', () => {
  let d = S.applyOp(S.DEFAULTS(), 'addWish', { title: 'Hoodie', price: 999, url: 'https://x/2' }, now).data;
  assert.equal(S.applyOp(d, 'tick', {}, now + 2 * S.DAY).events.length, 1);
  d = S.applyOp(d, 'resolveWish', { id: d.wishlist[0].id, status: 'skipped' }, now).data;
  assert.equal(S.stats(d, '2026-12', now).saved, 999);
});
test('different brands are not compared', () => assert.equal(S.comparable({ title: 'slim fit blue jeans', brand: 'Levis' }, { title: 'slim fit blue jeans', brand: 'Wrangler' }), false));
test('csv blocks formulas', () => assert.match(S.toCSV([{ t: now, title: '=1+1', amount: 1 }]), /"'=1\+1"/));

const at = (m, day, amount) => ({ id: `${m}${day}`, t: new Date(2026, m - 1, day, 12).getTime(), amount, title: 'x' });
const withData = expenses => S.sanitize({ budget: { total: 3100 }, expenses });
test('safe to spend today subtracts today, from what was left this morning', () => {
  // 31 days, day 15: 3100 - 1000 = 2100 over 17 days
  const s = S.stats(withData([at(12, 2, 1000), at(12, 15, 100)]), '2026-12', now);
  assert.equal(Math.round(s.day.allowance), 124); assert.equal(Math.round(s.day.left), 24);
  assert.equal(S.stats(withData([at(12, 15, 5000)]), '2026-12', now).day.left, 0);
});
test('month-end uses what you usually spend later in the month', () => {
  const s = S.stats(withData([at(9, 20, 500), at(10, 20, 900), at(11, 20, 700), at(12, 7, 2000)]), '2026-12', now);
  assert.equal(s.forecast.amount, 2700); assert.equal(s.forecast.months, 3);
  assert.equal(S.stats(withData([at(12, 7, 2000)]), '2026-12', now).forecast, null);
});
test('last month is compared up to the same day', () => {
  const s = S.stats(withData([at(11, 10, 400), at(11, 28, 999), at(12, 3, 600)]), '2026-12', now);
  assert.equal(s.vsLast.before, 400); assert.equal(s.vsLast.diff, 200);
});
test('one verdict, worst news first', () => {
  assert.equal(S.verdict({ lvl: 'bad' }, { level: 'ok' }).title, 'Check this listing first');
  assert.equal(S.verdict({ lvl: 'ok' }, { level: 'over' }).level, 'over');
  assert.equal(S.verdict({ lvl: 'ok' }, { level: 'ok' }).title, 'Fits your budget');
});

test('deal rating needs a week of history', () => {
  assert.equal(S.priceStats([{ t: now - S.DAY, p: 100 }], 100, now).level, 'none');
  const hist = [{ t: now - 30 * S.DAY, p: 1000 }, { t: now - 2 * S.DAY, p: 700 }];
  assert.equal(S.priceStats(hist, 700, now).title, 'Lowest price you have seen');
  assert.equal(S.priceStats(hist, 1100, now).title, 'Higher than usual');
});
test('background price reading never guesses', () => {
  assert.equal(S.readPrice('<p>Delivery ₹99</p>'), null);
  assert.equal(S.readPrice('<script type="application/ld+json">{"@type":"Product","offers":{"price":"1299"}}</script>'), 1299);
  assert.equal(S.readPrice('<div id="corePriceDisplay_desktop_feature_div"><span class="a-offscreen">₹2,499</span></div>'), 2499);
});
test('only https shop links are fetched', () => {
  assert.ok(S.checkable('https://www.amazon.in/dp/X'));
  assert.ok(!S.checkable('https://evil.com/?amazon.in')); assert.ok(!S.checkable('http://www.amazon.in/dp/X'));
});
test('watch alerts once, then again after the price recovers', () => {
  const url = 'https://www.amazon.in/dp/X';
  let d = S.applyOp(S.DEFAULTS(), 'addAlert', { url, title: 'Shoe', target: 900 }, now).data;
  const check = price => { const r = S.applyOp(d, 'checked', { url, price }, now); d = r.data; return r.events.length; };
  assert.deepEqual([check(850), check(850), check(1000), check(880)], [1, 0, 0, 1]);
  check(null); assert.equal(d.alerts[0].failed, true);
});

test('new shops are recognised, look-alike hosts are not', () => {
  for (const [h, n] of [['www.croma.com', 'Croma'], ['www.nykaa.com', 'Nykaa'], ['www.nykaafashion.com', 'Nykaa'], ['www.tatacliq.com', 'Tata Cliq'], ['www.reliancedigital.in', 'Reliance Digital']]) assert.equal(S.platformOf(h), n);
  assert.equal(S.platformOf('croma.com.evil.io'), null);
  assert.ok(S.CHECKOUT.test('/checkout/cart')); assert.ok(S.CHECKOUT.test('/gp/buy/spc')); assert.ok(!S.CHECKOUT.test('/p/123'));
});
test('price range keeps the price in force at the start', () => {
  const hist = [{ t: now - 100 * S.DAY, p: 500 }, { t: now - 40 * S.DAY, p: 400 }, { t: now - 5 * S.DAY, p: 450 }];
  assert.equal(S.rangeHist(hist, 0, now).length, 3);
  const m = S.rangeHist(hist, 30, now); assert.deepEqual(m.map(p => p.p), [400, 450]); assert.equal(m[0].t, now - 30 * S.DAY);
  assert.deepEqual(S.rangeHist(hist, 90, now).map(p => p.p), [500, 400, 450]);
});
test('buy advice follows the rating', () => {
  const hist = [{ t: now - 30 * S.DAY, p: 1000 }, { t: now - 2 * S.DAY, p: 700 }];
  assert.equal(S.priceStats(hist, 700, now).buy, 'Good time to buy');
  assert.equal(S.priceStats(hist, 1100, now).buy, 'Better to wait');
  assert.equal(S.priceStats([], 100, now).buy, 'Not enough history yet');
});
test('deal scanner calls out a fake discount and a real one', () => {
  const flat = [{ t: now - 30 * S.DAY, p: 999 }];
  assert.equal(S.dealScan(flat, 999, 1999, now).level, 'bad');
  const drop = [{ t: now - 30 * S.DAY, p: 1500 }, { t: now - 1 * S.DAY, p: 999 }];
  assert.equal(S.dealScan(drop, 999, 1999, now).level, 'ok');
  assert.equal(S.dealScan([{ t: now - 2 * S.DAY, p: 999 }], 999, 1999, now).level, 'none');
  assert.equal(S.dealScan(flat, 999, 0, now).level, 'near');
});
test('price drops list the biggest recent drop first', () => {
  const rec = (url, ps) => ({ url, hist: ps.map((p, i) => ({ t: now - (ps.length - i) * S.DAY, p })), price: ps[ps.length - 1] });
  const d = S.priceDrops([rec('a', [100, 90]), rec('b', [100, 60]), rec('c', [100, 120]), rec('d', [100])], now);
  assert.deepEqual(d.map(x => x.rec.url), ['b', 'a']); assert.equal(d[0].pct, 40);
  assert.equal(S.priceDrops([{ url: 'e', hist: [{ t: now - 40 * S.DAY, p: 100 }, { t: now - 30 * S.DAY, p: 50 }] }], now).length, 0);
});
test('coupons: add, dedupe, results, remove', () => {
  let d = S.applyOp(S.DEFAULTS(), 'addCoupon', { code: ' save-200 ', plat: 'Myntra' }, now).data;
  d = S.applyOp(d, 'addCoupon', { code: 'SAVE-200', plat: 'Myntra' }, now).data;
  assert.equal(d.coupons.length, 1); assert.equal(d.coupons[0].code, 'SAVE-200');
  assert.equal(S.applyOp(d, 'addCoupon', { code: '!' }, now).result.ok, false);
  d = S.applyOp(d, 'couponResult', { code: 'SAVE-200', plat: 'Myntra', saved: 200 }, now).data;
  d = S.applyOp(d, 'couponResult', { code: 'SAVE-200', plat: 'Myntra', saved: 0 }, now).data;
  assert.deepEqual([d.coupons[0].used, d.coupons[0].fails, d.coupons[0].saved], [1, 1, 200]);
  d = S.applyOp(d, 'couponResult', { code: 'NEWONE', plat: 'Ajio', saved: 50 }, now).data;
  assert.equal(d.coupons.length, 2); assert.equal(S.applyOp(d, 'couponResult', { code: 'NOPE', saved: 0 }, now).data.coupons.length, 2);
  assert.equal(S.applyOp(d, 'removeCoupon', { id: d.coupons[0].id }, now).data.coupons.length, 1);
});
test('order import adds each order once and ignores bad rows', () => {
  const orders = [{ oid: 'amazon-1', t: now - S.DAY, amount: 499, title: 'Cotton shirt', plat: 'Amazon' }, { oid: 'amazon-2', t: now - 2 * S.DAY, amount: 999, title: 'Dell laptop bag', plat: 'Amazon' },
    { oid: '', t: now, amount: 5 }, { oid: 'x', t: now + 9 * S.DAY, amount: 5 }, { oid: 'y', t: now, amount: 0 }];
  let r = S.applyOp(S.DEFAULTS(), 'importOrders', { orders }, now);
  assert.deepEqual([r.result.added, r.result.skipped], [2, 3]); assert.equal(r.data.expenses.length, 2);
  assert.equal(r.data.expenses[0].returnBy, 0);
  r = S.applyOp(r.data, 'importOrders', { orders }, now); assert.deepEqual([r.result.added, r.data.expenses.length], [0, 2]);
  assert.equal(S.stats(r.data, '2026-12', now).count, 2);
});
test('look-alikes for non-clothing need closer titles', () => {
  const a = { url: 'a', title: 'Sony wireless headphones WH-1000', price: 900, risk: { lvl: 'ok' } }, rec = { url: 'r', title: 'Sony wireless headphones WH-1000XM', price: 1000 };
  assert.equal(S.lookalikes([a], rec).length, 1);
  assert.equal(S.lookalikes([{ ...a, title: 'Sony speaker' }], rec).length, 0);
});

const fixture = n => require('node:fs').readFileSync(require('node:path').join(__dirname, 'fixtures', n), 'utf8');
const BOAT = { title: 'boAt Rockerz 450 Bluetooth On Ear Headphones with Mic, Upto 15 Hours Playback, 40MM Drivers, Padded Ear Cushions (Luscious Black)', brand: 'boAt', price: 1299 };

test('Amazon search results are read from real page markup', () => {
  const r = S.parseResults('Amazon', fixture('amazon.html'));
  assert.ok(r.length >= 5);
  assert.ok(r.every(x => x.price > 0 && /^https:\/\/www\.amazon\.in\/dp\/[A-Z0-9]{10}$/.test(x.url) && x.title.length > 10));
  const one = r.find(x => x.url.endsWith('B0DGTTKCJX')); assert.equal(one.price, 1699); assert.equal(one.mrp, 3790); assert.ok(one.img.startsWith('https://m.media-amazon.com'));
});
test('Flipkart search results are read from real page markup', () => {
  const r = S.parseResults('Flipkart', fixture('flipkart.html'));
  assert.ok(r.length >= 4); assert.equal(r[0].price, 3099); assert.equal(r[0].mrp, 4990);
  assert.match(r[0].title, /boat rockerz plus 450/i); assert.ok(r.every(x => x.url.includes('/p/itm') && !x.url.includes('?')));
});
test('Croma search results are read from real page markup', () => {
  const r = S.parseResults('Croma', fixture('croma.html'));
  assert.ok(r.length >= 2); assert.equal(r[0].price, 3099); assert.match(r[0].url, /\/p\/\d+$/);
});
test('a page with no results gives an empty list, not a guess', () => {
  assert.deepEqual(S.parseResults('Flipkart', '<html>Access denied</html>'), []); assert.deepEqual(S.parseResults('Nykaa', ''), []);
});
test('model numbers and spec noise', () => {
  assert.deepEqual(S.modelTokens('Sony WH-1000XM5 Wireless Headphones 30H 40mm 2024'), ['wh1000xm5']);
  assert.deepEqual(S.modelTokens(BOAT.title), ['450']);
});
test('same product, variant and different brand are told apart', () => {
  const lv = title => S.matchLevel(BOAT, { title, price: 1000 }).level;
  assert.equal(lv('boat rockerz 450 bluetooth headphone with mic dual connectivity'), 'same');
  assert.equal(lv('boat rockerz plus 450 40db hybrid anc bluetooth'), 'similar');
  assert.equal(lv('JBL Tune 510BT Bluetooth Headphones'), 'no');
  assert.equal(lv('boat rockerz 550 bluetooth headphones'), 'similar');
  assert.equal(S.matchLevel(BOAT, { title: 'boat rockerz 450 headphone case cover', price: 200 }).level, 'similar');
});
test('real results are matched across shops', () => {
  const fk = S.pickMatches(BOAT, S.parseResults('Flipkart', fixture('flipkart.html')));
  assert.ok(fk.length > 0 && fk.every(x => x.level !== 'no'));
  const cm = S.pickMatches(BOAT, S.parseResults('Croma', fixture('croma.html')));
  assert.ok(cm.some(x => x.level === 'same'));
});
test('a Plus or Pro model is never called the same product (real Croma page)', () => {
  const r = S.pickMatches(BOAT, S.parseResults('Croma', fixture('croma.html')));
  assert.ok(r.length > 0 && r.every(x => (/\bplus\b/i.test(x.title) ? x.level === 'similar' : true)));
  const same = r.filter(x => x.level === 'same'); assert.ok(same.length >= 1 && same.every(x => x.price === 1034));
  assert.equal(S.matchLevel(BOAT, { title: 'boat rockerz plus 450 pa0056 bluetooth headphone with mic hybrid', price: 3099 }).level, 'similar');
});
test('search query drops specs and keeps brand and model', () => {
  assert.equal(S.shopQuery(BOAT), 'boat rockerz 450 bluetooth ear headphone');
  assert.equal(S.shopQuery({ title: 'Sony WH-1000XM5 Wireless Noise Cancelling Headphones', brand: 'Sony' }), 'sony wh-1000xm5 wireless noise cancelling headphone');
});
test('market price uses only same-product matches', () => {
  const shops = [{ shop: 'A', items: [{ level: 'same', price: 1000 }, { level: 'similar', price: 100 }] }, { shop: 'B', items: [{ level: 'same', price: 1200 }] }, { shop: 'C', items: [] }];
  const m = S.marketPrice(shops); assert.equal(m.median, 1100); assert.equal(m.n, 2); assert.equal(m.low, 1000); assert.equal(S.marketPrice([{ shop: 'C', items: [] }]), null);
});
test('trust check shows every check and flags a too-good price', () => {
  const base = { title: 'Nike Air Zoom Running Shoes', brand: 'Nike', price: 800, mrp: 6000, rating: 4.8, reviews: 12, ref: 5000, n: 3, seller: { name: 'QuickDeals99', rating: 2.4, third: true } };
  const r = S.score(base);
  assert.equal(r.lvl, 'bad'); assert.equal(r.checks.length, 7); assert.ok(r.checks.find(c => c.id === 'price').level === 'bad');
  assert.equal(r.checks.find(c => c.id === 'seller').level, 'bad'); assert.equal(r.trust, 100 - r.t);
  const good = S.score({ title: 'Nike Air Zoom Running Shoes', brand: 'Nike', price: 4800, mrp: 6000, rating: 4.4, reviews: 3200, ref: 5000, n: 3, seller: { name: 'Nike Store', rating: 4.6 } });
  assert.equal(good.lvl, 'ok'); assert.equal(good.t, 0);
  assert.equal(S.score({ title: 'x', price: 100 }).checks.find(c => c.id === 'seller').level, 'na');
});
test('trust check catches a price raised before a sale', () => {
  const n = now, hist = [{ t: n - 60 * S.DAY, p: 1000 }, { t: n - 5 * S.DAY, p: 1600 }];
  const r = S.score({ title: 'Roadster shirt', brand: 'Roadster', price: 1500, mrp: 2500, hist, now: n });
  assert.equal(r.checks.find(c => c.id === 'games').level, 'warn');
});
test('sale calendar', () => {
  const dec3 = new Date(2026, 11, 3).getTime(), jan20 = new Date(2027, 0, 20).getTime();
  const a = S.nextSale(dec3); assert.equal(a.name, 'Year-end sales'); assert.equal(a.daysTo, 15); assert.equal(a.ongoing, false);
  const b = S.nextSale(jan20); assert.equal(b.name, 'Republic Day sales'); assert.equal(b.ongoing, true);
});
test('forecast says buy or wait and admits low confidence', () => {
  const dec3 = new Date(2026, 11, 3, 12).getTime(), H = (ps) => ps.map(([d, p]) => ({ t: dec3 - d * S.DAY, p }));
  assert.equal(S.forecast(H([[3, 900]]), 900, dec3).call, 'neutral');
  const low = S.forecast(H([[60, 1500], [30, 1200], [4, 900]]), 900, dec3); assert.equal(low.call, 'buy'); assert.equal(low.conf, 'High');
  const high = S.forecast(H([[60, 1000], [30, 1000], [4, 1400]]), 1400, dec3); assert.equal(high.call, 'wait'); assert.ok(high.target < 1400 && high.at > dec3);
  const steady = S.forecast(H([[60, 1000], [30, 1100], [20, 1000], [4, 1050]]), 1050, dec3); assert.equal(steady.call, 'neutral');
  assert.equal(S.forecast(H([[20, 1500], [4, 900], [10, 1200]].sort((a, b) => b[0] - a[0])), 1000, dec3).call, 'wait'); // below average but a sale is 15 days away
});
test('website check: real shop, look-alike, no https, throwaway', () => {
  assert.equal(S.siteCheck('https://www.amazon.in/dp/X').level, 'ok');
  assert.equal(S.siteCheck('https://amazon-sale-offers.xyz').level, 'bad');
  assert.equal(S.siteCheck('https://www.amaz0n.in/deal').level, 'bad');
  assert.equal(S.siteCheck('https://www.flipkart.com.secure-login.top').level, 'bad');
  assert.equal(S.siteCheck('http://smallshop.in').checks[0].level, 'bad');
  assert.equal(S.siteCheck('https://www.apple.com/in').level, 'ok');
  assert.equal(S.siteCheck('https://example.com').level, 'ok');
  assert.equal(S.siteCheck('https://best-deal-24-7-store.xyz').level, 'warn');
  assert.equal(S.siteCheck('chrome://extensions').level, 'none');
  assert.equal(S.siteCheck('https://amaz0n-sale.xyz').level, 'bad'); assert.equal(S.siteCheck('https://flipkart-offers.in').level, 'bad');
  assert.equal(S.siteCheck('https://pineapple-recipes.com').level, 'ok');
  assert.equal(S.lev('amaz0n', 'amazon'), 1);
});

// ---------- accounts and sync ----------
const dev = (d, op, p, t) => S.applyOp(d, op, p, t).data;
test('changes stamp records and deletions leave markers', () => {
  let d = dev(S.DEFAULTS(), 'addExpense', { title: 'Shirt', amount: 500 }, now);
  assert.equal(d.expenses[0].u, now);
  d = dev(d, 'updateExpense', { id: d.expenses[0].id, amount: 600 }, now + 1000); assert.equal(d.expenses[0].u, now + 1000);
  const same = dev(d, 'updateExpense', { id: d.expenses[0].id, amount: 600 }, now + 5000); assert.equal(same.expenses[0].u, now + 1000); // no real change, no new stamp
  d = dev(d, 'deleteExpense', { id: d.expenses[0].id }, now + 9000); assert.equal(d.expenses.length, 0); assert.equal(d.tomb[0].u, now + 9000);
  assert.equal(dev(S.DEFAULTS(), 'setBudget', { total: 100 }, now).budget.u, now);
});
test('two devices merge to the same result, in either order', () => {
  let base = dev(dev(S.DEFAULTS(), 'addExpense', { title: 'Shirt', amount: 500 }, now), 'addExpense', { title: 'Shoes', amount: 2000 }, now);
  const [shirt, shoes] = base.expenses.map(e => e.id);
  let A = dev(base, 'updateExpense', { id: shirt, amount: 450 }, now + 1000);      // phone edits the shirt
  A = dev(A, 'addExpense', { title: 'Belt', amount: 300 }, now + 2000);              // and adds a belt
  let B = dev(base, 'deleteExpense', { id: shoes }, now + 3000);                     // laptop deletes the shoes
  B = dev(B, 'setBudget', { total: 9000 }, now + 4000);                              // and sets a budget
  const ab = S.mergeData(A, B), ba = S.mergeData(B, A);
  assert.deepEqual(ab.expenses.map(e => e.title).sort(), ['Belt', 'Shirt']); assert.equal(ab.expenses.find(e => e.title === 'Shirt').amount, 450);
  assert.equal(ab.budget.total, 9000); assert.equal(JSON.stringify(S.syncSubset(ab)), JSON.stringify(S.syncSubset(ba)));
  assert.equal(JSON.stringify(S.syncSubset(S.mergeData(ab, A))), JSON.stringify(S.syncSubset(ab))); // merging again changes nothing
  assert.equal(S.syncChanged(ab, ba), false); assert.equal(S.syncChanged(A, B), true);
});
test('the newest edit wins, and a delete is not undone by an older copy', () => {
  let base = dev(S.DEFAULTS(), 'addExpense', { title: 'Shirt', amount: 500 }, now); const id = base.expenses[0].id;
  const old = dev(base, 'updateExpense', { id, amount: 400 }, now + 1000), newer = dev(base, 'updateExpense', { id, amount: 700 }, now + 2000);
  assert.equal(S.mergeData(old, newer).expenses[0].amount, 700); assert.equal(S.mergeData(newer, old).expenses[0].amount, 700);
  const gone = dev(base, 'deleteExpense', { id }, now + 5000); assert.equal(S.mergeData(base, gone).expenses.length, 0); assert.equal(S.mergeData(gone, base).expenses.length, 0);
});
test('applySynced replaces synced data but keeps price history', () => {
  let local = dev(S.DEFAULTS(), 'seen', { rec: { url: 'https://www.amazon.in/dp/X', title: 'Shoe', plat: 'Amazon', price: 900, brand: 'Nike' } }, now);
  const remote = dev(S.DEFAULTS(), 'addExpense', { title: 'Shirt', amount: 500 }, now);
  const r = S.applyOp(local, 'applySynced', { data: S.syncSubset(remote) }, now + 1).data;
  assert.equal(r.expenses.length, 1); assert.equal(r.seen.length, 1);
  assert.equal(Object.keys(S.syncSubset(r)).includes('seen'), false);
});
test('clearing everything stays cleared after a merge', () => {
  const full = dev(dev(S.DEFAULTS(), 'addExpense', { title: 'Shirt', amount: 500 }, now), 'addGoal', { name: 'Trip', type: 'save', target: 5000 }, now);
  const cleared = dev(full, 'clear', {}, now + 1000);
  const m = S.mergeData(cleared, full); assert.equal(m.expenses.length + m.goals.length, 0);
});

// ---------- goals, behaviour and advice ----------
const exp = (y, m, day, hour, amount, cat = 'Tops', plat = 'Myntra') => ({ id: `e${y}${m}${day}${hour}${amount}`, t: new Date(y, m - 1, day, hour).getTime(), amount, title: 'x', cat, plat });
const world = (extra = {}) => S.sanitize({ budget: { total: 10000 }, expenses: [exp(2026, 9, 5, 14, 2000), exp(2026, 10, 9, 23, 3000), exp(2026, 11, 12, 1, 4000), exp(2026, 11, 20, 13, 1000, 'Footwear', 'Amazon'), exp(2026, 12, 2, 12, 2500)], ...extra });
test('behaviour summary', () => {
  const b = S.behavior(world(), now);
  assert.equal(b.n, 5); assert.equal(b.total, 12500); assert.equal(b.avg, 2500); assert.equal(b.topShops[0][0], 'Myntra'); assert.equal(Math.round(b.night * 100), 40);
  assert.equal(b.budgetMonths, 3); assert.equal(b.withinMonths, 3); assert.equal(b.streak, 3);
  assert.equal(S.behavior(world({ budget: { total: 3500 } }), now).streak, 0); // November (5000) is the latest month and is over
  assert.equal(S.behavior(world({ budget: { total: 5000 } }), now).streak, 3);
});
test('goals: cap, reduce, save', () => {
  const cap = S.goalProgress(world(), { type: 'cap', target: 2000, cat: '', createdAt: now }, now); assert.equal(cap.status, 'over'); assert.equal(cap.pct, 100);
  const cap2 = S.goalProgress(world(), { type: 'cap', target: 3000, cat: '', createdAt: now }, now); assert.equal(cap2.status, 'near');
  const red = S.goalProgress(world(), { type: 'reduce', target: 20, cat: '', createdAt: now }, now); assert.match(red.detail, /20% below/); // limit uses Sep-Nov average
  assert.equal(S.goalProgress(S.DEFAULTS(), { type: 'reduce', target: 20, createdAt: now }, now).status, 'none');
  const sv = S.goalProgress(world({ settings: { income: 20000 } }), { type: 'save', target: 30000, createdAt: new Date(2026, 8, 1).getTime(), deadline: new Date(2027, 2, 15).getTime() }, now);
  assert.equal(sv.saved, (20000 - 2000) + (20000 - 3000) + (20000 - 5000)); assert.equal(sv.pct, 100); assert.equal(sv.status, 'ok');
  assert.equal(S.goalProgress(S.sanitize({ budget: {}, settings: {} }), { type: 'save', target: 1000, createdAt: now }, now).status, 'none');
});
test('advice: worst first, with a next step', () => {
  assert.equal(S.insights(S.DEFAULTS(), now)[0].tab, 'settings');
  const over = S.insights(world({ expenses: [...world().expenses, exp(2026, 12, 10, 12, 9000, 'Footwear')] }), now);
  assert.equal(over[0].level, 'bad'); assert.match(over[0].title, /over budget/); assert.ok(over[0].text.length > 20);
  const warn = S.insights(world({ expenses: [...world().expenses, exp(2026, 12, 10, 12, 6000)] }), now); assert.equal(warn[0].level, 'warn'); assert.match(warn[0].title, /85% of your budget/);
  const catOver = S.insights(world({ budget: { total: 100000, cats: { Tops: 1000 } } }), now); assert.ok(catOver.some(i => /Tops is .* over its limit/.test(i.title)));
  const goalBehind = S.insights(world({ goals: [{ id: 'g', name: 'Strict', type: 'cap', target: 1000, createdAt: now }] }), now); assert.ok(goalBehind.some(i => /Strict/.test(i.title) && i.level === 'bad'));
  const levels = over.map(i => ({ bad: 0, warn: 1, info: 2, ok: 3 }[i.level])); assert.deepEqual(levels, [...levels].sort((a, b) => a - b));
});
test('late-night habit is called out only with enough purchases', () => {
  const many = S.sanitize({ budget: { total: 100000 }, expenses: Array.from({ length: 10 }, (_, i) => exp(2026, 11, i + 1, i < 5 ? 23 : 12, 100 + i)) });
  assert.ok(S.insights(many, now).some(i => /late at night/.test(i.title))); assert.ok(!S.insights(world(), now).some(i => /late at night/.test(i.title)));
});

// ---------- assistant ----------
const ask = (q, d = world(), t = now) => S.assistantLocal(q, d, t);
test('assistant answers spending questions from the data', () => {
  const d = world({ expenses: [...world().expenses, exp(2026, 12, 8, 12, 1800, 'Footwear', 'Amazon')] });
  const r = ask('How much did I spend on shoes?', d);
  assert.match(r.text, /Footwear/); assert.match(r.text, /This month: ₹1,800/); assert.match(r.text, /All time: ₹2,800 \(2 purchases\)/);
  assert.match(ask('how much did I spend on Amazon last month', d).text, /Last month: ₹1,000/);
  assert.match(ask('total spending this year', d).text, /In 2026: ₹14,300/);
});
test('assistant: status, budget left, afford, biggest, forecast', () => {
  assert.match(ask('how am I doing this month?').text, /₹2,500/);
  assert.match(ask('how much is left in my budget').text, /₹7,500 left of your ₹10,000/);
  assert.match(ask('Can I afford ₹9,000?').text, /Over budget/); assert.match(ask('can i afford 500 for a shirt').text, /Within budget|tight/);
  assert.match(ask("what's my biggest purchase").text, /₹4,000/);
  assert.match(ask('will I go over budget by month end?').text, /need two earlier months|likely to finish/i);
  assert.match(ask('compare with last month').text, /Last month/);
});
test('assistant: goals, habits, advice, help and unknown questions', () => {
  assert.match(ask('how are my goals going').text, /no goals/);
  assert.match(ask('how are my goals going', world({ goals: [{ id: 'g', name: 'Strict', type: 'cap', target: 1000, createdAt: now }] })).text, /Strict/);
  assert.match(ask('what are my shopping habits').text, /Favourite shop: Myntra/);
  assert.ok(ask('where can I cut spending?').text.length > 20);
  assert.ok(ask('').chips.length >= 4);
  assert.match(ask('anything about my budget', S.DEFAULTS()).text, /not set a monthly budget/);
});
test('every help topic is found by its own question, and not by data questions', () => {
  assert.ok(S.FAQ.length >= 15);
  for (const [q, a] of S.FAQ) { const r = ask(q); assert.equal(r.text, a, 'wrong answer for: ' + q); assert.equal(r.search, ''); }
  assert.match(ask('how do I set a budget?').text, /Settings/); assert.doesNotMatch(ask('how do I set a budget?').text, /left of your/);
  assert.match(ask('how am I doing with my budget?').text, /Spent this month/); assert.match(ask('how much did I spend on shoes').text, /Spending on/);
  assert.match(ask('this is very important to me').text, /could not find/); // "import" must not match "important"
  assert.match(ask('is this website real? fake shop').text, /Site check/); assert.match(ask('are you chatgpt?').text, /not an AI service/);
});
test('sale questions use the calendar', () => {
  const dec3 = new Date(2026, 11, 3).getTime(), r = ask('when is the next sale?', world(), dec3);
  assert.match(r.text, /Year-end sales/); assert.match(r.text, /15 days/); assert.match(ask('when is the next sale', world(), new Date(2027, 0, 20).getTime()).text, /Republic Day sales are on now/);
});
test('unknown questions offer a web search instead of a guess', () => {
  const r = ask('what is a good recipe for pasta'); assert.match(r.text, /could not find/); assert.equal(r.search, 'what is a good recipe for pasta'); assert.ok(r.chips.length >= 2);
  assert.equal(ask('how much did I spend on shoes').search, ''); assert.equal(ask('').search, '');
});
// Made by Harsh Marathe
