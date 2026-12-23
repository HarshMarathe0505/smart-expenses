// Smart Expenses | Made by Harsh Marathe | Copyright (c) 2026 Harsh Marathe | MIT License
// Spend Lens import: on an order-history page, reads the orders you can see and adds them to your expenses
// when you press the button. Nothing is read or sent until you do.
(() => {
  const plat = platformOf(location.hostname);
  if (!plat || !ORDERS.test(location.pathname)) return;
  let box = null, note = '';
  const MONTHS = /\b(\d{1,2}\s+[A-Za-z]{3,9},?\s+\d{4}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Za-z]{3,9}|[A-Za-z]{3,9}\s+\d{1,2})\b/;
  const toTime = str => {
    let t = Date.parse(str.replace(/(\d)(st|nd|rd|th)\b/, '$1'));
    if (!t) return 0;
    if (!/\d{4}/.test(str)) { const d = new Date(t); d.setFullYear(new Date().getFullYear()); if (d > Date.now()) d.setFullYear(d.getFullYear() - 1); t = d.getTime(); }
    return t;
  };
  const rupees = s => { const m = String(s).match(/₹\s?([\d,]+(\.\d+)?)/); return m ? parsePrice(m[1]) : null; };

  function amazon() {
    return [...document.querySelectorAll('.order-card, .js-order-card, .a-box-group.order')].map(c => {
      const text = c.innerText || '', id = (text.match(/Order\s*#\s*([\d-]{10,})/i) || [])[1];
      const date = (text.match(/Order placed\s*(\d{1,2}\s+[A-Za-z]+,?\s+\d{4}|[A-Za-z]+\s+\d{1,2},?\s+\d{4})/i) || [])[1], amount = rupees((text.match(/Total\s*(₹\s?[\d,.]+)/i) || [])[1] || '');
      const a = c.querySelector('a[href*="/dp/"], a[href*="/gp/product"]');
      return id && date && amount ? { oid: 'amazon-' + id, t: toTime(date), amount, title: a ? a.textContent.trim().slice(0, 120) : 'Amazon order', plat, url: a ? a.href : '' } : null;
    }).filter(Boolean);
  }
  // Other shops: each product link with a price and a date in the same card.
  function generic() {
    const out = [], seen = new Set();
    for (const a of document.querySelectorAll('a[href]')) {
      let url; try { url = new URL(a.href); } catch (e) { continue; }
      if (!PDP[plat].test(url.pathname + url.search) || !a.textContent.trim()) continue;
      let card = a;
      for (let i = 0; i < 7 && card.parentElement; i++) { card = card.parentElement; const t = card.innerText || ''; if (rupees(t) && MONTHS.test(t)) break; }
      const text = card.innerText || '', amount = rupees(text), when = (text.match(MONTHS) || [])[1], t = when && toTime(when);
      const oid = `${plat}-${url.pathname}-${when}`.slice(0, 80);
      if (!amount || !t || seen.has(oid)) continue;
      seen.add(oid); out.push({ oid, t, amount, title: a.textContent.trim().slice(0, 120), plat, url: url.origin + url.pathname });
    }
    return out;
  }
  const read = () => { const a = plat === 'Amazon' ? amazon() : []; return a.length ? a : generic(); };

  function draw() {
    const orders = read();
    if (!box) { box = document.createElement('div'); box.style.cssText = 'position:fixed;left:18px;bottom:18px;z-index:2147483647'; box.attachShadow({ mode: 'open' }); document.body.appendChild(box); }
    box.shadowRoot.innerHTML = `<style>${WIDGET_CSS}</style><div class="r"><div class="card"><div class="top"><img src="${chrome.runtime.getURL('icon48.png')}" alt="">Spend Lens</div><div class="in">
      <p>${orders.length ? `${orders.length} order${orders.length === 1 ? '' : 's'} on this page can be added to your spending.` : 'No orders found on this page yet. Scroll to load them, or open a different page.'}</p>
      <button class="p" id="go" ${orders.length ? '' : 'disabled'}>Add these orders</button>${note ? `<p role="status">${esc(note)}</p>` : ''}</div></div></div>`;
    box.shadowRoot.getElementById('go').onclick = async () => {
      const res = await chrome.runtime.sendMessage({ type: 'op', op: 'importOrders', p: { orders: read() } });
      note = res && res.ok ? `Added ${res.added}, skipped ${res.skipped} already imported.` : 'Could not add them. Reload the page and try again.'; draw();
    };
  }
  draw(); setInterval(() => { if (!note) draw(); }, 4000);
})();
// Made by Harsh Marathe
