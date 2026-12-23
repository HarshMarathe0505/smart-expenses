// Smart Expenses | Made by Harsh Marathe | Copyright (c) 2026 Harsh Marathe | MIT License
// Styles for the panel and the small widgets the extension draws on shop pages. Everything lives inside a shadow root.
const THEME_CSS = `
.r{--surface:#fff;--surface2:#f6f7fc;--ink:#12142b;--mute:#6a6f8f;--line:#e7e9f4;--brand:#5b3fff;--soft:#eeeaff;--ok:#0e9f6e;--okbg:#e3f7ee;--warn:#a35f00;--warnbg:#fff3db;--bad:#d92d3a;--badbg:#fde8ea;--grad:linear-gradient(135deg,#6c4dff,#3e2be0)}
@media (prefers-color-scheme:dark){.r{--surface:#141731;--surface2:#1a1e3d;--ink:#f1f2ff;--mute:#9ca2cc;--line:#262b52;--brand:#9a89ff;--soft:#251f5c;--ok:#34d399;--okbg:#0f2b24;--warn:#f5b94a;--warnbg:#2d2410;--bad:#ff7a85;--badbg:#331519}}
.r *{box-sizing:border-box;margin:0;font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;font-size:13px;line-height:1.45;font-variant-numeric:tabular-nums}
.ok{--tone:var(--ok);--tonebg:var(--okbg)}.near{--tone:var(--warn);--tonebg:var(--warnbg)}.bad{--tone:var(--bad);--tonebg:var(--badbg)}.none{--tone:var(--brand);--tonebg:var(--soft)}
button{cursor:pointer;color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:7px 11px;font-weight:600}button:hover{border-color:var(--brand)}button:disabled{opacity:.55;cursor:default}
button:focus-visible,input:focus-visible,a:focus-visible{outline:2px solid var(--brand);outline-offset:1px}
button.p{background:var(--grad);color:#fff;border-color:transparent;box-shadow:0 4px 12px rgba(91,63,255,.35)}button.p:hover{filter:brightness(1.08)}
svg.i{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.mute{color:var(--mute)}small{display:block;color:var(--mute);font-size:11px}
`;
const PANEL_CSS = THEME_CSS + `
.card{width:372px;max-width:calc(100vw - 24px);max-height:calc(100vh - 32px);display:flex;flex-direction:column;background:var(--surface);color:var(--ink);border-radius:22px;box-shadow:0 28px 70px rgba(18,20,43,.32),0 0 0 1px var(--line);overflow:hidden}.card.in{animation:in .25s ease-out}
@keyframes in{from{opacity:0;transform:translateY(10px) scale(.98)}to{opacity:1;transform:none}}
.top{display:flex;align-items:center;gap:9px;padding:11px 12px 11px 14px;background:var(--grad);color:#fff}.top img{width:24px;height:24px;border-radius:8px}.top b{flex:1;font-size:13.5px;font-weight:700;letter-spacing:.1px}
.top .shop{font-size:11px;font-weight:600;background:rgba(255,255,255,.2);padding:2px 9px;border-radius:99px}.top button{background:rgba(255,255,255,.16);border:0;color:#fff;padding:4px 8px;border-radius:9px}.top button:hover{background:rgba(255,255,255,.28)}
.scroll{overflow:auto;flex:1;min-height:0}
.hero{display:flex;gap:12px;align-items:center;padding:14px 16px 4px}.thumb{width:62px;height:62px;border-radius:14px;object-fit:contain;background:#fff;border:1px solid var(--line);flex:none}
.hero .t{min-width:0;flex:1}.name{color:var(--mute);font-size:12px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.price{font-size:30px;font-weight:800;letter-spacing:-.035em;line-height:1.15}.price s{font-size:13px;font-weight:500;color:var(--mute);letter-spacing:0;margin-left:4px}
.off{display:inline-block;margin-left:6px;font-size:11px;font-weight:700;color:var(--ok);background:var(--okbg);padding:1px 7px;border-radius:99px;vertical-align:middle;letter-spacing:0}
.verdict{display:flex;gap:10px;align-items:flex-start;margin:10px 16px 0;padding:11px 13px;border-radius:15px;background:var(--tonebg);color:var(--tone)}.verdict svg.i{width:20px;height:20px;margin-top:1px}
.verdict b{display:block;font-size:14.5px;font-weight:750;line-height:1.3}.verdict span{display:block;color:var(--ink);opacity:.82;margin-top:1px}
.alt{display:flex;gap:10px;align-items:center;margin:8px 16px 0;padding:9px 12px;border-radius:13px;border:1px solid var(--line);background:var(--surface2)}.alt .g{flex:1;min-width:0}.alt b{font-weight:700}
.alt.save{border-color:transparent;background:var(--okbg);color:var(--ok)}.alt.save .g{color:var(--ink)}.alt.save b{color:var(--ok)}
.chip{display:inline-flex;gap:5px;align-items:center;font-size:11.5px;font-weight:650;color:var(--tone);background:var(--tonebg);padding:3px 9px;border-radius:99px}
nav{display:flex;margin:12px 10px 0;border-bottom:1px solid var(--line)}nav button{flex:1;background:none;border:0;border-bottom:2px solid transparent;border-radius:0;padding:8px 0 9px;font-size:11.5px;font-weight:650;color:var(--mute);display:flex;flex-direction:column;align-items:center;gap:3px}
nav button:hover{color:var(--ink)}nav button[aria-selected=true]{color:var(--brand);border-bottom-color:var(--brand)}nav .dot{width:7px;height:7px;border-radius:50%;background:var(--tone);display:inline-block;margin-left:4px}
.body{padding:13px 16px 6px}h3{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--mute);margin:14px 0 7px}h3:first-child{margin-top:0}p{margin-top:7px}
.seg{display:inline-flex;background:var(--surface2);border-radius:10px;padding:2px;margin-bottom:8px}.seg button{border:0;background:none;padding:3px 11px;font-size:12px;color:var(--mute);border-radius:8px}.seg button[aria-pressed=true]{background:var(--surface);color:var(--ink);box-shadow:0 1px 3px rgba(18,20,43,.14)}
.gw{position:relative;touch-action:none}svg.g{display:block;width:100%;height:auto;overflow:visible}.gt{position:absolute;top:0;background:var(--ink);color:var(--surface);border-radius:9px;padding:4px 9px;font-size:11.5px;font-weight:600;white-space:nowrap;pointer-events:none;box-shadow:0 6px 18px rgba(0,0,0,.25)}.gt small{color:inherit;opacity:.75}
.gl{stroke:var(--line);stroke-width:1}.gx{fill:var(--mute);font-size:10px}.ln{fill:none;stroke:var(--brand);stroke-width:2.2;stroke-linejoin:round}.fc{fill:none;stroke:var(--warn);stroke-width:2;stroke-dasharray:4 4}.fz{fill:var(--surface2)}.sl{stroke:var(--mute);stroke-width:1;stroke-dasharray:2 3}
.gm{stroke:var(--mute);stroke-width:1}.mk text{font-size:10px;font-weight:700}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:6px}.stat{border:1px solid var(--line);border-radius:13px;padding:8px 10px;background:var(--surface2)}.stat small{display:flex;align-items:center;gap:5px}.stat i{width:7px;height:7px;border-radius:50%;display:inline-block}.stat b{font-size:15px;font-weight:750}
.fcard{display:flex;gap:10px;margin-top:10px;padding:11px 12px;border-radius:14px;background:var(--tonebg);color:var(--tone)}.fcard b{display:block;font-weight:750;font-size:13.5px}.fcard span{display:block;color:var(--ink);opacity:.85}.fcard small{margin-top:4px;color:var(--tone);opacity:.9}
.li{display:flex;align-items:center;gap:10px;padding:9px 0;border-top:1px solid var(--line)}.li:first-of-type{border-top:0}.li .m{flex:1;min-width:0}.li .m b{display:block;font-weight:650}.li .m span{display:block;color:var(--mute);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.av{width:34px;height:34px;border-radius:11px;color:#fff;font-weight:800;display:grid;place-items:center;flex:none;font-size:14px}.diff{font-size:11.5px;font-weight:700;border-radius:99px;padding:1px 7px}.diff.dn{color:var(--ok);background:var(--okbg)}.diff.up{color:var(--bad);background:var(--badbg)}
.pr{text-align:right;white-space:nowrap}.pr b{display:block;font-size:14px}.li .m b .tagm{display:inline-block;font-size:10.5px;font-weight:700;border-radius:6px;padding:0 6px;margin-left:6px;color:var(--brand);background:var(--soft)}.tagm.same{color:var(--ok);background:var(--okbg)}
.go{padding:5px 8px;border-radius:9px}
.ring{display:flex;gap:14px;align-items:center;margin-bottom:6px}.ring svg{width:84px;height:84px;flex:none}.ring .c{font-size:23px;font-weight:800;fill:var(--ink)}.ring .s{font-size:9px;fill:var(--mute)}
.ck{display:flex;gap:10px;padding:9px 0;border-top:1px solid var(--line)}.ck:first-of-type{border-top:0}.ck .ic{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;flex:none;color:var(--tone);background:var(--tonebg)}.ck .ic svg.i{width:13px;height:13px;stroke-width:2.6}.ck b{display:block;font-weight:650}.ck span{color:var(--mute);font-size:12.5px}
.na{--tone:var(--mute);--tonebg:var(--surface2)}
.offer{display:flex;gap:9px;padding:8px 0;border-top:1px solid var(--line)}.offer:first-of-type{border-top:0}.offer svg.i{color:var(--brand);margin-top:2px}
.code{font-family:ui-monospace,Menlo,Consolas,monospace;font-weight:700;letter-spacing:.04em;border:1px dashed var(--brand);border-radius:9px;padding:3px 9px;color:var(--brand);background:var(--soft)}
.chips{display:flex;gap:6px;flex-wrap:wrap}.own{display:flex;gap:6px;margin-top:10px}input{flex:1;min-width:0;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:8px 11px}
.sk{height:44px;border-radius:12px;margin-bottom:8px;background:linear-gradient(90deg,var(--surface2),var(--line),var(--surface2));background-size:200% 100%;animation:sh 1.2s infinite}@keyframes sh{to{background-position:-200% 0}}
footer{display:flex;gap:8px;padding:11px 16px 15px;border-top:1px solid var(--line);background:var(--surface)}footer button{flex:1;padding:10px 8px}
.pill{display:flex;align-items:center;gap:9px;padding:8px 14px 8px 9px;border-radius:99px;background:var(--surface);color:var(--ink);border:0;box-shadow:0 10px 30px rgba(18,20,43,.3),0 0 0 1px var(--line);cursor:pointer;font-weight:700}.pill img{width:28px;height:28px;border-radius:9px}.pill i{width:9px;height:9px;border-radius:50%;background:var(--tone)}
`;
const WIDGET_CSS = THEME_CSS + `
.card{width:300px;background:var(--surface);color:var(--ink);border-radius:20px;box-shadow:0 22px 56px rgba(18,20,43,.32),0 0 0 1px var(--line);overflow:hidden;animation:in .25s ease-out}@keyframes in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.top{display:flex;align-items:center;gap:9px;padding:11px 14px;background:var(--grad);color:#fff;font-weight:700;font-size:13.5px}.top img{width:22px;height:22px;border-radius:7px}
.in{padding:13px 14px 14px}.in p{margin:0 0 10px;color:var(--mute)}button.p{width:100%;padding:10px}.in p[role=status]{margin:10px 0 0;color:var(--ink);font-weight:550}
form{display:flex;gap:6px;margin-top:10px}input{flex:1;min-width:0;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:8px 11px}
`;
// Made by Harsh Marathe
