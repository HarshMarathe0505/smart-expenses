// Smart Expenses | Made by Harsh Marathe | Copyright (c) 2026 Harsh Marathe | MIT License
// Connects the self-hosted dashboard website to the extension's data. Runs only on the URLs listed in manifest.json.
(() => {
  const OPS = ['addExpense', 'updateExpense', 'deleteExpense', 'setReturned', 'setBudget', 'setSettings', 'addAlert', 'removeAlert', 'addWish', 'resolveWish', 'removeWish', 'import', 'clear'];
  const reply = msg => window.postMessage({ source: 'se-ext', ...msg }, location.origin);
  window.addEventListener('message', async e => {
    const m = e.data;
    if (e.source !== window || e.origin !== location.origin || !m || m.source !== 'se-page') return;
    if (m.type === 'get') reply({ id: m.id, body: await chrome.storage.local.get(null) });
    else if (m.type === 'op' && OPS.includes(m.op)) reply({ id: m.id, body: await chrome.runtime.sendMessage({ type: 'op', op: m.op, p: m.p }) });
  });
  chrome.storage.onChanged.addListener(() => reply({ type: 'changed' }));
})();
// Made by Harsh Marathe
