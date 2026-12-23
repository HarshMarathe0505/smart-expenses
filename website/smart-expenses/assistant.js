// Smart Expenses | Made by Harsh Marathe | Copyright (c) 2026 Harsh Marathe | MIT License
// Assistant: a private helper. It answers from your saved data and from built-in help topics, on this computer.
// For anything it cannot answer it offers a web search. There is no AI service, no key and no account.
let chat = [], chatLoaded = false;
const AI_HELP = ['How am I doing this month?', 'Where can I cut spending?', 'What is my biggest purchase?', 'Can I afford ₹2,000?', 'How are my goals going?', 'What are my shopping habits?'];

async function loadChat() {
  if (chatLoaded) return; chatLoaded = true;
  if (mode !== 'extension') return;
  const r = await chrome.storage.local.get('chat');
  chat = Array.isArray(r.chat) ? r.chat.filter(m => m && ['user', 'assistant'].includes(m.role) && typeof m.text === 'string').map(m => ({ role: m.role, text: m.text.slice(0, 4000), search: typeof m.search === 'string' ? m.search.slice(0, 200) : '' })).slice(-30) : [];
}
const saveChat = () => { if (mode === 'extension') chrome.storage.local.set({ chat: chat.slice(-30) }); };
// Called when all data is deleted: the chat holds answers made from it.
function assistantReset() { chat = []; if (mode === 'extension') chrome.storage.local.remove('chat'); }

// Very small formatter: escapes everything first, then allows **bold** and "- " lists.
const inl = s => s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
function md(t) {
  let out = '', list = false;
  for (const l of esc(t).split('\n')) {
    const m = l.match(/^\s*[-•*]\s+(.*)$/);
    if (m) { if (!list) { out += '<ul>'; list = true; } out += `<li>${inl(m[1])}</li>`; }
    else { if (list) { out += '</ul>'; list = false; } if (l.trim()) out += `<p>${inl(l)}</p>`; }
  }
  return out + (list ? '</ul>' : '');
}
// Plain links to a search page. The question goes into the address; nothing is fetched or read by the extension.
const webLinks = q => { const e = encodeURIComponent(q); return [['Search Google', 'https://www.google.com/search?q=' + e], ['Google Shopping', 'https://www.google.com/search?tbm=shop&q=' + e], ['YouTube reviews', 'https://www.youtube.com/results?search_query=' + e]]; };
const bubble = m => m.role === 'user' ? `<div class="msg me"><div class="bub">${esc(m.text)}</div></div>`
  : `<div class="msg bot"><span class="bav">${ic('spark')}</span><div class="bub">${md(m.text)}${m.search ? `<div class="weblinks">${webLinks(m.search).map(([l, u]) => `<a class="wl" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(l)}</a>`).join('')}</div>` : ''}</div></div>`;

function paint() {
  const box = $('#msgs'); if (!box) return;
  const who = (profile && session === 'in' ? profile.name : data.settings.name) || '';
  box.innerHTML = (chat.length ? '' : bubble({ role: 'assistant', text: `Hi${who ? ' ' + who : ''}! Ask me about your spending, budget, goals or habits, or how any part of the extension works. Everything stays on your computer.` })) + chat.map(bubble).join('');
  box.scrollTop = box.scrollHeight;
}

function assistantTab() {
  if (!chatLoaded) { view.innerHTML = '<section class="card"><p class="empty">Loading…</p></section>'; loadChat().then(() => { if (tab === 'assistant') assistantTab(); }); return; }
  view.innerHTML = `<section class="card chatcard"><div class="chathead"><div class="ct"><span class="bav big">${ic('spark')}</span><div><b>Assistant</b><span class="badge on">Private · on this computer</span></div></div>
    <div class="btns"><button class="s" data-act="aihelp">Help topics</button><button class="s" data-act="aiclear">Clear chat</button></div></div>
    <div id="msgs" class="msgs" aria-live="polite"></div>
    <div class="sugg">${AI_HELP.map(q => `<button class="s" data-act="askq" data-id="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <form id="cform" class="cform"><input id="cin" autocomplete="off" maxlength="300" placeholder="Ask about your spending, or how something works…" aria-label="Your question"><button class="p">Send</button></form></section>
    <section class="card" id="helpcard" ${helpOpen ? '' : 'hidden'}><h2>Help topics</h2><p class="mute">Tap a question to read the answer.</p><div class="sugg topics">${FAQ.map(f => `<button class="s" data-act="askq" data-id="${esc(f[0])}">${esc(f[0])}</button>`).join('')}</div></section>`;
  paint();
  $('#cform').onsubmit = e => { e.preventDefault(); const q = $('#cin').value; $('#cin').value = ''; sendQ(q); };
}
let helpOpen = false;

function sendQ(q) {
  q = String(q || '').trim(); if (!q) return;
  const r = assistantLocal(q, data);
  chat.push({ role: 'user', text: q.slice(0, 300) }, { role: 'assistant', text: r.text, search: r.search || '' });
  saveChat(); paint();
}

Object.assign(actions, {
  askq: id => sendQ(id),
  aihelp: () => { helpOpen = !helpOpen; assistantTab(); if (helpOpen) $('#helpcard').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); },
  aiclear: () => { chat = []; saveChat(); paint(); }
});
// Made by Harsh Marathe
