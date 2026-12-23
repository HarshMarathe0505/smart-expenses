// Smart Expenses | Made by Harsh Marathe | Copyright (c) 2026 Harsh Marathe | MIT License
// Auto Coupon: on a cart or checkout page, tries the coupon codes you saved (and codes shown on the page)
// and keeps the one that lowers the total the most. It only types into the shop's own coupon box.
(() => {
  const plat = platformOf(location.hostname);
  if (!plat || !CHECKOUT.test(location.pathname)) return;
  const WAIT = 4000, SETTLE = 900, sleep = ms => new Promise(r => setTimeout(r, ms));
  const send = (op, p) => chrome.runtime.sendMessage({ type: 'op', op, p });
  let box = null, busy = false, log = '';

  const visible = el => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const label = el => [el.placeholder, el.name, el.id, el.getAttribute('aria-label'), el.autocomplete].join(' ');
  const couponInput = () => [...document.querySelectorAll('input[type=text],input:not([type])')].find(i => visible(i) && /coupon|promo|voucher|discount ?code/i.test(label(i)) && !/gift ?card/i.test(label(i)));
  // The apply button sits near the box: look a few levels up for a button that says apply.
  function applyButton(input) {
    for (let el = input.parentElement, i = 0; el && i < 5; el = el.parentElement, i++) {
      const b = [...el.querySelectorAll('button,[role=button],input[type=submit],input[type=button]')].find(x => visible(x) && /^\s*(apply|redeem|check)\b/i.test(x.innerText || x.value || ''));
      if (b) return b;
    }
    return null;
  }
  const removeButton = input => {
    for (let el = input.parentElement, i = 0; el && i < 5; el = el.parentElement, i++) {
      const b = [...el.querySelectorAll('button,[role=button],a')].find(x => visible(x) && /^\s*(remove|clear|×|x)\s*$/i.test(x.innerText || ''));
      if (b) return b;
    }
    return null;
  };
  // The amount to pay: the last rupee amount in the block next to a label like "Total" or "To pay".
  function total() {
    const labels = [...document.querySelectorAll('div,span,p,td,th,li,dt,h2,h3,h4')].filter(e => !e.children.length && e.textContent.length < 40 && /\b(order total|grand total|total payable|total amount|amount payable|to pay|you pay|total)\b/i.test(e.textContent) && visible(e));
    for (const l of labels.reverse()) {
      for (let el = l, i = 0; el && i < 3; el = el.parentElement, i++) {
        const m = (el.innerText || '').match(/₹\s?[\d,]+(\.\d+)?/g);
        if (m) return parsePrice(m[m.length - 1]);
      }
    }
    return null;
  }
  function setValue(input, v) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  // Codes written on the page, like "Use code SAVE200". Uppercase only, so ordinary words are not picked up.
  function pageCodes() {
    const found = new Set();
    for (const m of document.body.innerText.matchAll(/\b(?:[Uu]se|[Aa]pply|[Ee]nter)\s+(?:the\s+)?(?:[Cc]ode|[Cc]oupon)\s*:?\s*([A-Z][A-Z0-9]{3,14})\b/g)) found.add(m[1]);
    return [...found].slice(0, 8);
  }
  async function settle(before) {
    const start = Date.now(); let now = total();
    while (Date.now() - start < WAIT && now === before) { await sleep(300); now = total(); }
    await sleep(SETTLE); return total();
  }

  async function run() {
    const input = couponInput(), btn = input && applyButton(input);
    if (!input || !btn) return say('No coupon box found on this page. Open the cart or payment step that has one, then try again.');
    const base = total();
    if (!base) return say('Could not read the order total, so savings cannot be measured. Nothing was tried.');
    const { coupons } = sanitize(await chrome.storage.local.get(DEFAULTS()));
    const codes = [...new Set([...coupons.filter(c => !c.plat || c.plat === plat).sort((a, b) => b.saved - a.saved).map(c => c.code), ...pageCodes()])].slice(0, 12);
    if (!codes.length) return say('No coupon codes yet. Add codes below, or open the dashboard to manage them.');
    busy = true; let best = null;
    for (let i = 0; i < codes.length; i++) {
      say(`Trying ${codes[i]} (${i + 1} of ${codes.length})…`);
      const before = total(); setValue(input, codes[i]); btn.click();
      const after = await settle(before), saved = after && base - after > 0 ? base - after : 0;
      send('couponResult', { code: codes[i], plat, saved });
      if (saved > 0 && (!best || saved > best.saved)) best = { code: codes[i], saved };
      const rm = removeButton(input); if (rm) { rm.click(); await sleep(SETTLE); }
    }
    if (best) { const input2 = couponInput(), btn2 = input2 && applyButton(input2); if (input2 && btn2) { setValue(input2, best.code); btn2.click(); await settle(total()); } }
    busy = false;
    say(best ? `Best: ${best.code}, saves ${fmt(best.saved)}. It is applied now. Check the total before you pay.` : 'None of the codes lowered the total.');
  }

  function say(text) { log = text; draw(); }
  function draw() {
    if (!box) { box = document.createElement('div'); box.style.cssText = 'position:fixed;left:18px;bottom:18px;z-index:2147483647'; box.attachShadow({ mode: 'open' }); document.body.appendChild(box); }
    box.shadowRoot.innerHTML = `<style>${WIDGET_CSS}</style><div class="r"><div class="card"><div class="top"><img src="${chrome.runtime.getURL('icon48.png')}" alt="">Auto Coupon</div><div class="in">
      <button class="p" id="go" ${busy ? 'disabled' : ''}>${busy ? 'Trying codes…' : 'Find the best coupon'}</button>${log ? `<p role="status">${esc(log)}</p>` : ''}
      <form id="f"><input placeholder="Add a code" aria-label="Coupon code" maxlength="20"><button>Save</button></form></div></div></div>`;
    const r = box.shadowRoot;
    r.getElementById('go').onclick = () => { if (!busy) run(); };
    r.getElementById('f').onsubmit = async e => { e.preventDefault(); const v = e.target.querySelector('input').value; const res = await send('addCoupon', { code: v, plat }); say(res && res.ok ? `Saved ${v.toUpperCase()} for ${plat}.` : (res && res.error) || 'Could not save.'); };
  }
  // Only show the button when the page actually has a coupon box.
  const check = () => { if (couponInput()) { if (!box) draw(); } else if (box && !busy) { box.remove(); box = null; } };
  check(); setInterval(check, 2500);
})();
// Made by Harsh Marathe
