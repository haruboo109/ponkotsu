// ============================================================
//  ポンコツ天下一  進行と画面の部品
//   計算=sim.js  通信=net.js  3D=view.js  音=audio.js  セーブ=cloud.js
// ============================================================
import * as V from './view.js';
import * as D from './data.js';
import * as sim from './sim.js';
import { makeMatch, initState, fieldItems, fightFrame, ranking, nearItem, gaugeNeed, makeCpu, cpuInput, angOf, derived, H, E, HOW, BTN, OI, IS, MAXP, ent } from './sim.js';
import { Host, Client, RoomHost, RoomGuest, LocalSignal, toCode, fromCode, HELP_CONNECT } from './net.js';
import { FIREBASE } from './config.js';
import { audio } from './audio.js';

// ---------- 小さな道具 ----------
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wait = (ms) => new Promise((r) => setTimeout(r, ms)), num = (n) => Math.round(n).toLocaleString('ja-JP'), pick = (a) => a[(Math.random() * a.length) | 0], now = () => performance.now();
const UI = $('#ui'), HUD = $('#hud'), FXL = $('#fx'), TOP = $('#top'), CV = $('#c'), Q = new URLSearchParams(location.search);
const SV = Q.has('trial') ? 'pkt_' : 'pk_'; // 「島をためす.bat」の記録（最後の名前など）は、本物の島とまぜない
const store = { get(k, d) { try { const v = localStorage.getItem(SV + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem(SV + k, JSON.stringify(v)); } catch { /* 保存できない時もそのまま遊べる */ } } };
const opt = Object.assign({ bgm: 0.55, se: 0.85, keys: null }, store.get('opt', {}));
let uPx = 1; const readU = () => { const e = el('<div style="position:absolute;width:calc(100*var(--u));height:0"></div>'); document.body.append(e); uPx = e.offsetWidth / 100 || 1; e.remove(); };

// ---------- 画面の出し入れ ----------
const acts = {}; // data-do="名前:引数" のボタン
export const on = (name, fn) => { acts[name] = fn; }; on.acts = acts;
document.addEventListener('click', (e) => { audio.unlock(); const b = e.target.closest('[data-do]'); if (!b || b.disabled) return; const [k, ...a] = b.dataset.do.split(':'); if (b.dataset.se !== '0') audio.se(b.dataset.se || 'tap'); if (acts[k]) acts[k](a.join(':'), b, e); });
// 押した事を、取りこぼさない。スティックに指を置いたまま別の指で押した時や、押している間に画面が作り直された時は、
// ブラウザが「押した」を出さない事がある。はなしてから少し待っても来なければ、代わりに1回だけ押す
const dn = new Map(), far = (e, d) => Math.hypot(e.clientX - d.x, e.clientY - d.y) > 24; let real = 0, late = null, rolled = -1e9;
addEventListener('scroll', () => { rolled = now(); }, true);
addEventListener('pointerdown', (e) => { late = null; const b = e.button === 0 && e.target.closest && e.target.closest('button,[data-do],[data-i]'); if (b && !b.disabled && !b.dataset.hold && !b.dataset.b && now() - rolled > 150) dn.set(e.pointerId, { b, k: b.dataset.do, x: e.clientX, y: e.clientY }); }, true);
addEventListener('pointermove', (e) => { const d = dn.get(e.pointerId); if (d && far(e, d)) dn.delete(e.pointerId); }, true);
addEventListener('pointercancel', (e) => dn.delete(e.pointerId), true);
addEventListener('pointerup', (e) => {
  const d = dn.get(e.pointerId), n = real; if (!d) return; dn.delete(e.pointerId);
  setTimeout(() => { if (n !== real) return; let b = d.b; if (!b.isConnected) { const q = document.elementFromPoint(d.x, d.y); b = d.k && q && q.closest('[data-do]'); if (!b || b.dataset.do !== d.k) return; } late = d; b.click(); }, 60);
}, true);
addEventListener('click', (e) => { if (!e.isTrusted) return; if (late && !far(e, late)) { late = null; e.stopImmediatePropagation(); e.preventDefault(); } else real++; }, true); // おくれて届いた「押した」は、もう済んでいるので捨てる
export function screen(html, cls = '') { UI.innerHTML = html ? `<div class="scr ${cls}">${html}</div>` : ''; return UI.firstElementChild; }
// お知らせは、文字・ボタン・札・HPの棒にかぶらない所をさがして出す（上→「つぎ」の札のすぐ下→いちばん上→下→ロボが見えている側）。again=出した後の見直し（あとから出てきた札と、かぶった時だけ動かす）
function toastAt(again) {
  const b = $('#toast'), w = b.offsetWidth, h = b.offsetHeight, W = innerWidth, H = innerHeight; if (!w) return; const L = [], u = uPx, wk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), g = document.createRange(); let n; const add = (r, k = 0) => { if (r.width > 2 && r.height > 2) L.push({ left: r.left, right: r.right, top: r.top + r.height * k, bottom: r.bottom - r.height * k }); };
  while ((n = wk.nextNode())) if (n.data.trim() && !b.contains(n) && !/SCRIPT|STYLE/.test(n.parentElement.tagName) && !n.parentElement.closest('.lbl,.dm,.stp,.cut,#load')) { g.selectNodeContents(n); for (const r of g.getClientRects()) add(r, 0.16); } for (const e of $$('button,input,.goal,.pill,.pl')) add(e.getBoundingClientRect());
  const p = $$('.panel').map((e) => e.getBoundingClientRect()).filter((r) => r.height > H * 0.6 && r.left > W * 0.34).pop(), xs = [W / 2], hit = (l, y) => L.reduce((s, r) => s + Math.max(0, Math.min(l + w, r.right) - Math.max(l, r.left)) * Math.max(0, Math.min(y + h, r.bottom) - Math.max(y, r.top)), 0); if (p) xs.push(p.left / 2); let best = 1e9; const go = $('.gwrap.low:not(.hide) .goal');
  if (again) { const r = b.getBoundingClientRect(); if (hit(r.left, r.top) < 1) return; }
  for (const x of xs) for (const y of [96 * u, go ? Math.max(96 * u, go.getBoundingClientRect().bottom + 8 * u) : 96 * u, 10 * u, H - h - 16 * u]) { const l = clamp(x - w / 2, 6, Math.max(6, W - w - 6)), c = hit(l, y); if (c < best - 1) { best = c; b.style.left = l + w / 2 + 'px'; b.style.top = y + 'px'; } if (c < 1) return; }
}
export function toast(t, ms = 2600) { const d = el(`<div>${esc(t)}</div>`); $('#toast').append(d); while ($('#toast').children.length > 3) $('#toast').firstChild.remove(); toastAt(); requestAnimationFrame(() => toastAt()); for (let k = 200; k < ms; k += 300) setTimeout(toastAt, k, true); /* 札は、エリアに入ってから少しおくれて出てくるので、出ている間はずっと見直す */ setTimeout(() => { d.animate([{ opacity: 1 }, { opacity: 0 }], 250).onfinish = () => d.remove(); }, ms); }
// 質問の箱。押したボタンの番号を返す。top=上の方に出す（文字を打つ時、キーボードにかくれないように）
export function ask(title, body, btns = ['OK'], o = {}) { return new Promise((ok) => { const d = el(`<div class="scr dim" style="z-index:5"><div class="panel mid" style="width:min(${o.w || 640}px,90vw);max-height:92vh;display:flex;flex-direction:column${o.top ? ';top:calc(12*var(--u) + var(--st));transform:translateX(-50%)' : ''}">${o.x ? '<button class="x" data-i="-1">×</button>' : ''}<h2 class="c">${title}</h2><div class="scrl" style="margin:14px 0;flex:1">${body}</div><div class="row ct wr">${btns.map((b, i) => `<button class="b ${Array.isArray(b) ? b[1] : i ? '' : 'o'}" data-i="${i}">${Array.isArray(b) ? b[0] : b}</button>`).join('')}</div></div></div>`); TOP.append(d); o.init && o.init(d); d.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (!b) return; audio.unlock(); audio.se('tap'); const i = +b.dataset.i; if (o.check && i >= 0 && !o.check(i, d)) return; const v = o.val ? o.val(d) : null; d.remove(); ok(o.val ? { i, v } : i); }); }); }
function loading(t, k) { const L = $('#load'); L.classList.toggle('hide', t == null); if (t != null) { $('#ltx').textContent = t; $('#lbar').style.width = Math.round((k || 0) * 100) + '%'; } }
const loaded = {}, prog = {}; // prog＝読みこみの棒。裏で取りはじめた物でも、とちゅうから棒が動くように、別に持つ
export function need(name, onK) { if (onK) prog[name] = onK; return loaded[name] || (loaded[name] = V.loadGlb(name + '.glb', null, (k) => prog[name] && prog[name](k)).then((g) => { tookSave(); return g; }, (e) => { delete loaded[name]; throw e; })); }
// 読みこみの成績（管理→試験 に、前に開いた時の分と並べて出す）。ネットから読んだかは、届いた量で見る。ブラウザがおぼえている物を使った時、Safari は300、ほかは0と数える
export const took = () => { const q = V.LD || {}, e = performance.getEntriesByType('resource'), n = e.filter((x) => x.name.endsWith('.glb') && x.transferSize > 999), net = new Set(n.map((x) => x.name)).size, mb = (l) => l.reduce((a, x) => a + (x.transferSize || 0), 0) / 1e6; return { t: Date.now(), s: Game.took / 1000, box: q.box || 0, mem: Math.max(0, q.all - q.box - net) || 0, net, mb: mb(n), all: mb(e), kept: q.kept || 0, was: q.was || 0, err: q.err || window.pkWhy || '' }; };
const tookSave = () => setTimeout(() => { if (Game.took) store.set('load', took()); }, 900);
async function needAll(list, t = '読みこみ中…') { const miss = list.filter((n) => !loaded[n] || !loaded[n].ok); if (!miss.length) return; let c = 0; const bar = (k) => loading(t, 0.15 + (0.85 * (c + k)) / miss.length); bar(0); try { for (const n of miss) { await need(n, bar); loaded[n].ok = true; c++; bar(0); } } finally { loading(null); } }

// ---------- いま映している場面 ----------
export const Game = { scene: null, last: 0, hidden: false, prev: store.get('load', null) }; // prev＝前に開いた時の、読みこみの成績
export function setScene(s) { const o = Game.scene; Game.scene = null; if (o) o.stop(); Game.scene = s; if (s && s.start) s.start(); } // 前の場面を片づけてから、次の操作と表示を始める
// fps の表示（設定で出す。実機で速さを見る時に使う）
let fpsE = null, fpsT = 0, fpsW = 0; const fpsTx = () => `fps の表示：<b>${opt.fps ? 'あり' : 'なし'}</b>`;
function fpsTick(t, ms) { fpsW = Math.max(fpsW, ms); if (t - fpsT < 500) return; fpsT = t; if (!fpsE) { fpsE = el('<div style="position:absolute;left:50%;bottom:calc(2px + var(--sb));transform:translateX(-50%);font-size:12px;line-height:16px;color:#fff;background:rgba(0,0,0,.6);padding:0 8px;border-radius:8px;pointer-events:none;white-space:nowrap;z-index:8"></div>'); document.body.append(fpsE); } fpsE.textContent = `${Math.round(V.R.fps)}fps　いちばん遅いコマ ${Math.round(fpsW)}ミリ秒　細かさ ${V.R.dpr.toFixed(2)}倍`; fpsW = 0; }
on('fpsopt', (a, b) => { opt.fps = !opt.fps; store.set('opt', opt); b.innerHTML = fpsTx(); if (!opt.fps && fpsE) { fpsE.remove(); fpsE = null; } });
function loop(t) {
  requestAnimationFrame(loop); const ms = t - Game.last; Game.last = t; const s = Game.scene; if (!s) return; V.tune(ms); if (opt.fps) fpsTick(t, ms);
  try { s.update(Math.min(0.1, ms / 1000)); s.render(); } catch (e) { console.error(e); if (!Game.err) { Game.err = 1; toast('エラーが出ました：' + e.message); } }
}
addEventListener('resize', () => { V.resize(); readU(); }); addEventListener('orientationchange', () => setTimeout(() => { V.resize(); readU(); }, 300));
for (const k of ['gesturestart', 'gesturechange', 'contextmenu', 'dblclick', 'selectstart']) document.addEventListener(k, (e) => { if (!/INPUT|TEXTAREA/.test(e.target.tagName)) e.preventDefault(); }, { passive: false });
// iPad：連打のあとに指を置くと出る「虫めがね」と、画面の端から指をすべらせて前のページへ戻るのを止める。ボタン・文字の箱・一覧の上は、ふつうの動きを残す
document.addEventListener('touchstart', (e) => {
  const q = e.target.closest && e.target; if (!q || !e.cancelable || (!q.closest('[data-b],[data-hold]') && q.closest('button,input,textarea,.scrl,[data-do],[data-i]'))) return;
  e.preventDefault(); const a = document.activeElement; if (a && /INPUT|TEXTAREA/.test(a.tagName)) a.blur(); // 文字のキーボードは、外をさわったらしまう
}, { passive: false });
document.addEventListener('focusout', () => setTimeout(() => { if (!/INPUT|TEXTAREA/.test(document.activeElement ? document.activeElement.tagName : '')) scrollTo(0, 0); }, 90)); // iPad：文字のキーボードをしまった後、画面が少し上へずれたままになるのを直す
try { history.pushState({ pk: 1 }, ''); } catch { /* 戻る止めが使えなくても遊べる */ }
addEventListener('popstate', () => { if (!Game.scene || Game.scene instanceof Demo) history.back(); else history.pushState({ pk: 1 }, ''); }); // 遊んでいる間に「戻る」が働いても、ゲームを閉じない
document.addEventListener('touchmove', (e) => { if (!e.target.closest || !e.target.closest('.scrl,input,textarea')) e.preventDefault(); }, { passive: false });

// ============================================================
//  操作（指とキーボード）
// ============================================================
export const In = { on: false, sx: 0, sy: 0, stick: null, btn: new Map(), hold: {}, keys: new Set(), tg: 0, look: null, onTap: null, onLook: null, press: null };
const KEYB = { KeyK: BTN.ARMR, KeyJ: BTN.ARML, KeyL: BTN.LEGS, KeyI: BTN.BACK, KeyO: BTN.HEAD, KeyE: BTN.SWAP, KeyT: BTN.TACKLE };
const stk = el('<div class="stk idle hide"><i></i></div>');
function stickHome() { stk.classList.add('idle'); stk.style.left = 150 * uPx + 'px'; stk.style.top = innerHeight - 150 * uPx + 'px'; stk.firstChild.style.transform = ''; }
export function padOn(v) { const same = v && In.on; In.on = v; stk.classList.toggle('hide', !v); if (!same) { In.sx = In.sy = 0; In.stick = In.look = null; In.tg = 0; stickHome(); } In.btn.clear(); In.hold = {}; /* 使っている途中の作り直しでは、動かしている指をはなさない */ if (v && !stk.parentNode) HUD.append(stk); }
addEventListener('pointerdown', (e) => {
  audio.unlock(); if (!In.on) return; if (e.target.closest('#ui .panel,#ui .b,#top .panel,.hud-b,#ui .dim,#top .dim,input,textarea')) return;
  const b = e.target.closest('[data-b]'); if (b) { e.preventDefault(); const bit = +b.dataset.b; In.btn.set(e.pointerId, { bit, b }); In.hold[bit] = 5; b.classList.add('dn'); In.press && In.press(bit, b); return; }
  if (e.clientX < innerWidth * 0.46 && !In.stick) { In.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: now() }; stk.classList.remove('idle'); stk.style.left = e.clientX + 'px'; stk.style.top = e.clientY + 'px'; In.sx = In.sy = 0; } else if (!In.look) In.look = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: now() };
}, { passive: false });
addEventListener('pointermove', (e) => {
  if (!In.on) return; const s = In.stick; if (s && s.id === e.pointerId) { const R = 66 * uPx; let dx = e.clientX - s.x, dy = e.clientY - s.y; const d = Math.hypot(dx, dy); if (d > R * 1.25) { s.x += dx * (1 - (R * 1.25) / d); s.y += dy * (1 - (R * 1.25) / d); dx = e.clientX - s.x; dy = e.clientY - s.y; stk.style.left = s.x + 'px'; stk.style.top = s.y + 'px'; } const q = Math.max(1, Math.hypot(dx, dy) / R); In.sx = dx / R / q; In.sy = dy / R / q; stk.firstChild.style.transform = `translate(${In.sx * R}px,${In.sy * R}px)`; return; }
  const l = In.look; if (l && l.id === e.pointerId) { In.onLook && In.onLook(e.clientX - l.x, e.clientY - l.y); l.x = e.clientX; l.y = e.clientY; }
});
const up = (e) => { const b = In.btn.get(e.pointerId); if (b) { b.b.classList.remove('dn'); In.btn.delete(e.pointerId); } const tap = (q, ms) => { if (e.type === 'pointerup' && Math.hypot(e.clientX - q.x0, e.clientY - q.y0) < 14 && now() - q.t < ms) In.onTap && In.onTap(e.clientX, e.clientY); }, k = In.stick, l = In.look; if (k && k.id === e.pointerId) { In.stick = null; In.sx = In.sy = 0; stickHome(); tap(k, 260); } if (l && l.id === e.pointerId) { In.look = null; tap(l, 400); } }; // 左側でも、ちょんとさわってすぐ離せば「えらぶ」になる
addEventListener('pointerup', up); addEventListener('pointercancel', up); addEventListener('blur', () => { In.keys.clear(); In.btn.clear(); });
addEventListener('keydown', (e) => { if (/INPUT|TEXTAREA/.test(e.target.tagName)) return; if (e.repeat) { if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); return; } In.keys.add(e.code); const b = KEYB[e.code]; if (b && In.on) { In.hold[b] = 5; const q = $(`[data-b="${b}"]`); if (q) { q.classList.add('dn'); setTimeout(() => q.classList.remove('dn'), 110); } In.press && In.press(b, q); } In.key && In.key(e.code); });
addEventListener('keyup', (e) => In.keys.delete(e.code));
// 1コマぶんの入力を作る（計算に渡す形）
export function sample(yaw, mirror) {
  let x = In.sx, y = In.sy; const k = In.keys; if (k.size) { const a = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0), b = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0); if (a || b) { const l = Math.hypot(a, b); x = a / l; y = b / l; } }
  if (mirror) x = -x; const m = Math.hypot(x, y); let mv = 0; if (m > 0.24) { const fx = Math.sin(yaw), fz = Math.cos(yaw), wx = -fz * x - fx * y, wz = fx * x - fz * y; mv = 1 + (Math.round(angOf(wx, wz) / 64) & 63) + (m < 0.62 ? 64 : 0); }
  let bt = 0; for (const { bit } of In.btn.values()) bt |= bit; for (const c in KEYB) if (k.has(c)) bt |= KEYB[c]; for (const b in In.hold) if (In.hold[b] > 0) { bt |= +b; In.hold[b]--; } return [mv, bt, In.tg];
}

// ============================================================
//  飛び出す文字
// ============================================================
const dms = []; let dmi = 0; const _s = [0, 0, 0];
export function popText(w, x, y, z, text, cls) {
  w.screen(x, y, z, _s); if (!_s[2]) return; let d = dms[dmi]; if (!d || !d.isConnected) { d = dms[dmi] = el('<div class="dm"></div>'); FXL.append(d); } dmi = (dmi + 1) % 26; d.className = cls.startsWith('dm') ? cls : 'dm ' + cls; d.textContent = text; const px = clamp(_s[0], 60, innerWidth - 60), py = clamp(_s[1], 60, innerHeight - 40), t = `translate(${px}px,${py}px) translate(-50%,-50%)`, big = /big|brk|ding|lot/.test(cls), up2 = (big ? 74 : 46) * uPx, dx = (Math.random() - 0.5) * 40;
  d.getAnimations().forEach((a) => a.cancel()); d.style.opacity = 0; d.animate([{ transform: t + ' scale(.4)', opacity: 1 }, { transform: t + ` translate(${dx * 0.4}px,${-up2 * 0.6}px) scale(${big ? 1.35 : 1.15})`, opacity: 1, offset: 0.16 }, { transform: t + ` translate(${dx * 0.7}px,${-up2 * 0.85}px) scale(1)`, opacity: 1, offset: 0.7 }, { transform: t + ` translate(${dx}px,${-up2 * 1.2}px) scale(.9)`, opacity: 0 }], { duration: big ? 1150 : 760, easing: 'ease-out' });
}
let sayEl = null; export function say(text, cls = '', ms = 1300) { if (sayEl) sayEl.remove(); const d = (sayEl = el(`<div class="say ${cls}">${esc(text)}</div>`)); FXL.append(d); const b = 'translate(-50%,-50%)'; d.animate(cls === 'telop' ? [{ transform: 'translate(-150%,-50%)' }, { transform: 'translate(-48%,-50%)', offset: 0.1 }, { transform: b, offset: 0.16 }, { transform: b, offset: 0.9 }, { transform: 'translate(-150%,-50%)' }] : [{ transform: b + ' scale(2)', opacity: 0 }, { transform: b + ' scale(.94)', opacity: 1, offset: 0.12 }, { transform: b + ' scale(1)', opacity: 1, offset: 0.2 }, { transform: b + ' scale(1)', opacity: 1, offset: 0.82 }, { transform: b + ' scale(1.05)', opacity: 0 }], { duration: ms, easing: 'ease-out' }).onfinish = () => { d.remove(); if (sayEl === d) sayEl = null; }; }
function cutin(text) { const d = el(`<div class="cut"><span>${esc(text)}</span></div>`); FXL.append(d); d.animate([{ transform: 'translateX(-60%) scaleY(.2)', opacity: 0 }, { transform: 'none', opacity: 1, offset: 0.18 }, { transform: 'translateX(2%)', opacity: 1, offset: 0.75 }, { transform: 'translateX(60%) scaleY(.2)', opacity: 0 }], { duration: 950, easing: 'ease-out' }).onfinish = () => d.remove(); }

// 題名の画面のうちに、試合の表示（HPの棒、ボタン、時計、飾り文字）を1つずつ、目に見えないうすさで描いておく。PCのブラウザは、はじめての描き方が出るたびに準備で0.2〜0.4秒止まり、開いて最初の試合の始まりが何度か止まっていた
let warmed = false;
function warm() {
  if (warmed) return; warmed = true; const b = el('<div class="warm" style="position:absolute;inset:0;opacity:.012"></div>'); HUD.append(b); let ps, ac;
  const each = (f) => () => ac.forEach(f), word = (c, s) => () => { const d = el(`<div class="${c}">${s}</div>`), k = c[0], m = k === 'd' ? `translate(${innerWidth / 2}px,${innerHeight / 2}px) translate(-50%,-50%)` : 'translate(-50%,-50%)'; b.append(d); if (k !== 'c') d.animate([{ transform: m + (k === 's' ? ' scale(2)' : ' scale(.4)') }, { transform: m + ' scale(1.35)', offset: 0.5 }, { transform: m + ' scale(1)' }], 120); };
  const gg = (v) => () => { ps[0].g.style.transform = `scaleX(${v})`; };
  const L = [() => { ps = [mkPl(b, 0, 'ポンコツ', 'me'), mkPl(b, 1, 'ポンコツ', 'op rv')]; for (const q of ps) hpBar(q, 1000, 1000); gg('0.00')(); }, gg('0.01'), gg('0.02'),
    () => { for (const q of ps) { hpBar(q, 800, 1000); setC(q.p[1], 'y'); setC(q.p[2], 'r'); setC(q.p[3], 'n'); } gg('0.40')(); }, () => { for (const q of ps) hpBar(q, 500, 1000); }, () => { for (const q of ps) hpBar(q, 200, 1000); },
    () => { ac = PADS.map((p, i) => el(`<div class="ac" style="--w:calc(${p[3]}*var(--u));--rc:${D.RARITY[1 + (i % 3)].color};right:${i * 9}%;bottom:9%;pointer-events:none"><div class="rg hide"></div><div class="fc"><span class="ic" style="background-position:${V.iconPos(i + 1)}"></span></div><div class="cd hide"></div><div class="n"></div><em>${p[2]}</em></div>`)); b.append(...ac); for (const d of ac) d.animate([{ transform: 'scale(.2)' }, { transform: 'scale(1.18)', offset: 0.6 }, { transform: 'scale(1)' }], 260); },
    each((d) => { const c = $('.cd', d); c.classList.remove('hide'); c.style.setProperty('--p', '62%'); $('.n', d).textContent = '2'; }), each((d) => { const c = $('.rg', d); c.classList.remove('hide'); c.style.setProperty('--g', '40%'); }), each((d) => d.classList.add('full')), each((d) => { d.classList.remove('full'); d.classList.add('dn'); $('.cd', d).style.setProperty('--p', '20%'); }),
    word('tm', '0123456789'), word('say info', 'よーい…'), word('say go', 'ファイト！'), word('say warn', '左腕が外れた！'), word('dm', '0123456789'), word('dm big', '0123456789'), word('dm brk', '右腕が外れた！'), word('cut', '必殺！')];
  const go = () => { const f = L.shift(); if (!f || !b.isConnected || (Game.scene && Game.scene.hud)) { b.remove(); return; } f(); setTimeout(go, 130); }; go();
}

// ============================================================
//  対戦の表示（HP、部位、ボタン）
// ============================================================
const icon = (id, cls = 'ic') => `<span class="${cls}" style="background-position:${V.iconPos(id)}"></span>`;
const PADS = [[2, BTN.ARMR, '右腕', 138, 104, 122, 'K'], [3, BTN.ARML, '左腕', 138, 264, 96, 'J'], [5, BTN.LEGS, '足', 106, 250, 238, 'L'], [4, BTN.BACK, '背中', 106, 98, 268, 'I'], [0, BTN.HEAD, '必殺', 106, 372, 202, 'O']];
const setT = (e, t) => { if (e && e._t !== t) { e._t = t; e.textContent = t; } }, setC = (e, c) => { if (e && e._c !== c) { e._c = c; e.className = c; } }, setV = (e, k, v) => { if (e && e['_' + k] !== v) { e['_' + k] = v; e.style.setProperty(k, v); } };
export class Pad { // 右側のボタン。部位が外れると、ボタンも割れて消える。calm=true の時は足だけ（広場）
  constructor(M, me) {
    this.M = M; this.me = me; this.b = {}; const keys = matchMedia('(pointer:fine)').matches; this.root = el('<div style="position:absolute;inset:0"></div>'); HUD.append(this.root);
    const mk = (slot, bit, name, w, r, b, key) => { const d = el(`<div class="ac" data-b="${bit}" style="--w:${w}px;right:calc(var(--sr));bottom:0"><div class="rg hide"></div><div class="fc"><span class="ic"></span></div><div class="cd hide"></div><div class="n"></div><em>${name}</em>${keys ? `<span class="key">${key}</span>` : ''}</div>`); d.style.setProperty('--w', `calc(${w}*var(--u))`); d.style.right = `calc(${r - w / 2}*var(--u) + var(--sr))`; d.style.bottom = `calc(${b - w / 2}*var(--u) + var(--sb))`; d.style.margin = '0'; this.root.append(d); this.b[slot] = { d, id: -1, ic: $('.ic', d), cd: $('.cd', d), rg: $('.rg', d), n: $('.n', d), name: $('em', d), bit, w }; return this.b[slot]; };
    for (const p of PADS) mk(...p); const t = mk(6, BTN.TACKLE, '体当たり', 138, 104, 122, 'T'); t.ic.style.backgroundPosition = V.iconPos(1); t.d.classList.add('hide'); const s = mk(7, BTN.SWAP, 'こうかん', 100, 236, 362, 'E'); s.d.classList.add('hide'); this.swap = s;
  }
  shatter(slot) { const q = this.b[slot]; if (!q || q.d.classList.contains('hide')) return; const r = q.d.getBoundingClientRect(), n = 7; for (let i = 0; i < n; i++) { const a0 = (i / n) * 360, a1 = ((i + 1) / n) * 360, p = (a) => `${50 + 60 * Math.cos((a * Math.PI) / 180)}% ${50 + 60 * Math.sin((a * Math.PI) / 180)}%`, s = el(`<div class="shd" style="left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border-radius:50%;background-color:#e6cfa6;background-position:${V.iconPos(q.id || 1)};clip-path:polygon(50% 50%,${p(a0)},${p(a1)})"></div>`), m = ((a0 + a1) / 2 / 180) * Math.PI; FXL.append(s); s.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${Math.cos(m) * 120}px,${Math.sin(m) * 90 + 160}px) rotate(${(Math.random() - 0.5) * 500}deg)`, opacity: 0 }], { duration: 700, easing: 'cubic-bezier(.2,.5,.6,1)' }).onfinish = () => s.remove(); } }
  frame(S, A) { // S=先読み、A=確定
    const e = ent(this.me), M = this.M, live = A[e + E.LIVE]; let atk = 0;
    for (const s of [2, 3, 5, 4, 0]) {
      const q = this.b[s], k = live && !(this.calm && s !== 5) ? A[e + E.SL + s] : -1, id = k >= 0 ? M.inst[k].id : 0; if (id !== q.id) { if (!id && live && !this.calm && q.id > 0) this.shatter(s); q.id = id; q.d.classList.toggle('hide', !id); if (id) { q.ic.style.backgroundPosition = V.iconPos(id); const r = D.PARTS[id].rar; q.d.style.setProperty('--rc', r ? D.RARITY[r].color : 'rgba(255,255,255,.4)'); q.d.animate([{ transform: 'scale(.2)' }, { transform: 'scale(1.18)', offset: 0.6 }, { transform: 'scale(1)' }], 260); } } if (!id) continue;
      const inst = M.inst[k], d = inst.def, g = gaugeNeed(inst); if (d.type !== 'shield' && d.type !== 'passive') atk = 1; let cd = S[e + E.CD + s], mx = Math.max(1, Math.round((d.cd || 0) * 60)); if (s === 5 && d.type === 'dash') { mx += d.f[0] + d.f[1]; cd = S[e + E.DCH] > 0 ? 0 : S[e + E.DCT]; }
      if (d.type === 'shield' && S[e + E.GRD] > 0) { q.cd.classList.remove('hide'); setV(q.cd, '--p', Math.round((S[e + E.GRD] / (d.sp.max * 60)) * 50) * 2 + '%'); setT(q.n, ''); } else { q.cd.classList.toggle('hide', cd <= 0); if (cd > 0) setV(q.cd, '--p', Math.round(clamp(cd / mx, 0, 1) * 50) * 2 + '%'); setT(q.n, cd > 48 ? String(Math.ceil(cd / 60)) : ''); }
      q.rg.classList.toggle('hide', !g); if (g) { const p = clamp(S[e + E.GAU] / g, 0, 1); setV(q.rg, '--g', Math.round(p * 100) + '%'); if ((p >= 1) !== q.full) { q.full = p >= 1; q.d.classList.toggle('full', q.full); if (q.full) audio.se('ready'); } setT(q.name, q.full ? '必殺！' : '必殺'); } else if (q.full) { q.full = false; q.d.classList.remove('full'); } else if (s === 0) setT(q.name, '頭');
      if (d.type === 'passive') q.d.classList.add('hide');
    }
    const t = this.b[6]; if (this.calm) atk = 1; t.d.classList.toggle('hide', !!atk || !live); if (!atk) { const cd = S[e + E.CD + 1]; t.cd.classList.toggle('hide', cd <= 0); if (cd > 0) setV(t.cd, '--p', Math.round(clamp(cd / 68, 0, 1) * 100) + '%'); }
  }
  near(id, label) { const q = this.swap; q.d.classList.toggle('hide', !id); if (id && q.id !== id) { q.id = id; q.ic.style.backgroundPosition = V.iconPos(id); } if (id) setT(q.name, label); }
  dispose() { this.root.remove(); }
}
const bodyHtml = '<div class="bd"><i></i><i></i><i></i><i></i><i></i><i></i></div>';
const partCls = (A, M, i, s) => { const k = A[ent(i) + E.SL + s]; if (k < 0) return 'n'; const r = A[OI + k * IS + 1] / M.inst[k].hp; return r > 0.6 ? '' : r > 0.3 ? 'y' : 'r'; };
// 名前・HP・部位の札（対戦と島で使う）。c='me' は自分、'op rv' は相手
export function mkPl(root, i, name, c, rt) { const d = el(`<div class="pl ${c}">${bodyHtml}<div class="grow"><div class="nm">${esc(name)}${rt != null ? `<small>レート ${num(rt)}</small>` : ''}</div><div class="hp"><s></s><i></i><b></b></div>${c === 'me' ? '<div class="gg"><i></i></div>' : ''}</div></div>`); root.append(d); return { i, d, hp: $('.hp', d), a: $('.hp i', d), b: $('.hp s', d), t: $('.hp b', d), g: $('.gg i', d), p: $$('.bd i', d) }; }
const hpBar = (q, v, m) => { const r = clamp(v / m, 0, 1), t = `scaleX(${r.toFixed(3)})`, c = Math.min(Math.ceil(v), Math.max(1, Math.round(m))); if (q.r === t && q.m === m && q.c === c) return; q.r = t; q.m = m; q.c = c; q.a.style.transform = t; q.b.style.transform = t; q.hp.classList.toggle('lo', r < 0.3); q.hp.classList.toggle('md', r >= 0.3 && r < 0.6); setT(q.t, `${num(c)} / ${num(m)}`); };
export function drawPl(q, S, A, M) { const e = ent(q.i); hpBar(q, A[e + E.HP], A[e + E.HPM]); for (let s = 0; s < 6; s++) setC(q.p[s], partCls(A, M, q.i, s)); if (q.g) { const g = `scaleX(${(S[e + E.GAU] / 100).toFixed(2)})`; if (q.gt !== g) { q.gt = g; q.g.style.transform = g; } } }
// ボスの札（HPと、こわせる部位）
function mkBos(root, M) { const T = D.BOSS[M.cfg.boss], nz = T.neji ? ['ゼンマイ', T.neji.max] : T.ai === 'merry' ? ['木馬', sim.wallMax(M, T)] : T.plug ? ['コード', T.plug.n] : T.hover ? ['あと何回', sim.junkNeed(M, T)] : null, ps = [0, 1, 2, 3].filter((k) => T.parts[k]), d = el(`<div class="pl op rv bos"><div class="grow"><div class="nm">${T.name}</div><div class="hp"><s></s><i></i><b></b></div><div class="bp">${ps.map((k) => `<span><i></i><em>${T.pn[k]}</em></span>`).join('')}${nz ? `<span class="nz"><i></i><em>${nz[0]}</em></span>` : ''}</div></div></div>`); root.append(d); return { d, hp: $('.hp', d), a: $('.hp i', d), b: $('.hp s', d), t: $('.hp b', d), nz: $('.nz', d), nm: nz && nz[1], p: $$('.bp span:not(.nz)', d).map((e, j) => ({ e, i: $('i', e), k: ps[j], m: T.parts[ps[j]] * (1 + D.BOSS_PART * (M.n - 1)) })) }; }
function drawBos(q, A) { const e = ent(MAXP); hpBar(q, A[e + E.HP], A[e + E.HPM]); for (const p of q.p) { const r = clamp(A[e + E.D4 + p.k] / p.m, 0, 1), t = `scaleX(${r.toFixed(2)})`; if (p.r !== t) { p.r = t; p.i.style.transform = t; p.e.classList.toggle('gone', r <= 0); } } if (q.nz) { const r = clamp(A[e + E.D8] / q.nm, 0, 1), t = `scaleX(${r.toFixed(2)})`; if (q.nr !== t) { q.nr = t; q.nz.firstChild.style.transform = t; q.nz.classList.toggle('low', r < 0.25); } } } // ゼンマイ＝背中のネジの残り、木馬＝残っている木馬、あと何回＝宇宙ゴミを当てる残りの回数、コード＝ささっている延長コードの数。0になると止まる
class FightHud {
  constructor(f) {
    this.f = f; const M = f.M, me = f.me; this.root = el('<div style="position:absolute;inset:0"></div>'); HUD.append(this.root); this.many = M.n > 2 || M.boss;
    const pl = (i, c) => mkPl(this.root, i, f.who[i].name, c, f.o.rt ? f.o.rt[i] : null); // rt＝ランク戦の時の、2人のレート
    this.ps = []; if (me >= 0) this.ps.push(pl(me, 'me')); if (!this.many) this.ps.push(pl(me === 0 ? 1 : 0, 'op rv'));
    this.tm = el('<div class="tm"><span></span><small></small></div>'); this.root.append(this.tm); this.net = el('<div class="net"></div>'); this.root.append(this.net); this.lb = [];
    if (this.many) { this.ls = el(`<div class="ls ${M.n > 6 ? 'cp' : ''}"></div>`); this.root.append(this.ls); for (let i = 0; i < M.n; i++) { if (i === me) continue; const q = f.who[i], t = M.teams ? (M.team[i] === M.team[me] ? '#8dff9a' : '#ff9a85') : '#fff', d = el(`<div class="lp"><span style="color:${t}">${esc(q.name)}</span><div class="hp"><i></i></div><div class="d"><i></i><i></i><i></i><i></i><i></i><i></i></div></div>`); this.ls.append(d); const l = el(`<div class="lbl" style="color:${t}">${esc(q.name)}</div>`); FXL.append(l); this.lb.push({ i, d, hp: $('.hp', d), a: $('.hp i', d), p: $$('.d i', d), l }); } }
    if (M.cfg.boss) this.bos = mkBos(this.root, M); if (me >= 0) this.pad = new Pad(M, me); this.root.append(el(`<button class="hud-b b sq" data-do="quit" style="left:calc(12*var(--u) + var(--sl));top:calc(12*var(--u) + var(--st));font-size:calc(17*var(--u))">やめる</button>`)); this.last = -1;
  }
  frame() {
    const f = this.f, { M } = f, S = f.view.S, A = f.view.A, tf = fightFrame(M, S) - (A[H.OVER] ? Math.max(0, S[H.F] - A[H.ENDF]) : 0); // 決着がついたら、時計は止まる
    for (const q of this.ps) drawPl(q, S, A, M); if (this.bos) drawBos(this.bos, A);
    for (const q of this.lb) { const e = ent(q.i), r = A[e + E.LIVE] ? clamp(A[e + E.HP] / A[e + E.HPM], 0, 1) : 0, t = `scaleX(${r.toFixed(2)})`; if (q.r !== t) { q.r = t; q.a.style.transform = t; q.hp.classList.toggle('lo', r < 0.3); q.hp.classList.toggle('md', r >= 0.3 && r < 0.6); q.d.classList.toggle('out', !A[e + E.LIVE]); } for (let s = 0; s < 6; s++) setC(q.p[s], partCls(A, M, q.i, s)); const p = f.view.r[q.i].root.position; f.w.screen(p.x, p.y + 2.05, p.z, _s); const vis = _s[2] && A[e + E.LIVE]; q.l.style.display = vis ? '' : 'none'; if (vis) q.l.style.transform = `translate(${_s[0].toFixed(1)}px,${_s[1].toFixed(1)}px) translate(-50%,-100%)`; const k = f.view.fake(q.i); if (k) { if (!q.f) { q.f = q.l.cloneNode(true); FXL.append(q.f); } f.w.screen(k.x, k.y + 2.05, k.z, _s); q.f.style.display = _s[2] ? '' : 'none'; if (_s[2]) q.f.style.transform = `translate(${_s[0].toFixed(1)}px,${_s[1].toFixed(1)}px) translate(-50%,-100%)`; } else if (q.f) { q.f.remove(); q.f = null; } } // q.f=ピエロの にせ者にも、同じ名前を出す
    const pk = M.pick, F = S[H.F]; let t = '', sub = '', hot = false; if (F <= M.pre) t = ''; else if (tf < 0) { t = String(Math.ceil(-tf / 60)); sub = 'パーツを拾え！'; hot = tf > -300; } else if (S[H.SD]) { t = 'サドンデス'; hot = true; } else { const r = Math.max(0, D.B.time - tf / 60); t = M.boss ? `${Math.floor(tf / 3600)}:${String(Math.floor(tf / 60) % 60).padStart(2, '0')}` : String(Math.ceil(r)); hot = !M.boss && r <= 20; } setT(this.tm.firstChild, t); setT(this.tm.lastChild, sub); this.tm.classList.toggle('hot', hot);
    if (this.pad) { this.pad.frame(S, A); const k = A[ent(f.me) + E.LIVE] ? nearItem(M, S, f.me) : -1; this.pad.near(k >= 0 ? M.inst[k].id : 0, 'こうかん'); }
  }
  end() { this.pad && this.pad.root.classList.add('hide'); const q = $('.hud-b', this.root); q && q.classList.add('hide'); }
  ping(t, bad) { setT(this.net, t); this.net.classList.toggle('bad', !!bad); }
  dispose() { this.root.remove(); this.pad && this.pad.dispose(); for (const q of this.lb) { q.l.remove(); q.f && q.f.remove(); } }
}

// ============================================================
//  試合の進行（自分の端末だけ / 審判役 / 参加側 で同じ形）
// ============================================================
const HOW_T = { [HOW.RING]: '場外', [HOW.HP]: '本体HPゼロ', [HOW.TIME]: '時間切れ（残りHPの差）', [HOW.QUIT]: '相手がいなくなった' };
const DT = 1 / 60;
export class Fight {
  // o = { cfg, who:[{name,a,b}], me, cpus:{番号:強さ}, role:'local'|'host'|'guest', send, peers:{番号:ID}, rtt, onEnd(結果), end(抜ける時) }
  constructor(o) {
    this.o = o; const M = (this.M = makeMatch(o.cfg)), S = initState(M); this.who = o.who; this.me = o.me == null ? 0 : o.me; this.role = o.role || 'local'; this.stage = o.cfg.stage || 0;
    const bs = o.cfg.boss, w = (this.w = V.arenaWorld(this.stage, M.floor.r, !!bs)); w.snd = (n, v, p) => audio.se(n, v, p); w.num = (x, y, z, t, c) => popText(w, x, y, z, t, c);
    this.view = new V.SimView(w, M, S, o.who, { me: this.me, hooks: this.hooks() }); this.view.arena = new V.Arena(w, this.stage, M.floor, bs ? { boss: true, cols: M.cols } : {}); this.cam = new V.FightCam(this.view, o.camOpt || {});
    this.cpu = {}; for (const i in o.cpus || {}) this.cpu[i] = makeCpu(o.cpus[i], (M.seed * 31 + i * 7 + 3) | 0);
    if (this.role === 'guest') this.cl = new Client(M, S, this.me, { now, rtt: o.rtt || 60, send: (b) => o.send(null, b) }); else this.host = new Host(M, S, { now, remote: o.peers || {}, delay: this.role === 'host' ? 2 : 0, send: (id, b, st) => o.send(id, b, st) });
    this.buf = new Uint8Array(3); this.acc = 0; this.ended = false; this.go = this.role === 'local' || !!o.go; this.wait = 0; this.paused = false; this.meas = { t: 0, own: 0, opp: 0, big: 0, n: 0, ownMax: 0 }; this.quiet = 0;
  }
  start() { if (this.o.demo) return; this.hud = new FightHud(this); padOn(this.me >= 0); In.onTap = (x, y) => this.tap(x, y); In.press = null; audio.bgm(this.o.bgm || 'battle'); }
  hooks() {
    const mine = (i) => i === this.me, nm = (i) => this.who[i].name; return {
      broke: (i, s, q, gone) => { const p = this.view.r[i].root.position; this.w.num(p.x, p.y + 1.7, p.z, D.SLOT_NAMES[s] + (gone && q.def.sp.fragile ? 'が割れた！' : 'が外れた！'), mine(i) ? 'brk me' : 'brk'); if (mine(i) && !this.o.demo) { say(D.SLOT_NAMES[s] + 'が外れた！', 'warn', 1100); navigator.vibrate && navigator.vibrate(40); } this.o.onBreak && this.o.onBreak(i, s, q); },
      attach: (i, s, q) => { if (mine(i) && !this.o.demo) { const p = this.view.r[i].root.position; this.w.num(p.x, p.y + 2, p.z, q.def.name + '！', 'ding'); } this.o.onAttach && this.o.onAttach(i, s, q); },
      out: (i, how) => { if (this.o.demo) return; if (this.M.n > 2) say(`${nm(i)} ${how === HOW.RING ? '場外！' : 'やられた！'}`, mine(i) ? 'warn' : 'info', 1500); else say(how === HOW.RING ? '場外！' : 'ガシャーン！', how === HOW.RING ? 'go' : 'warn', 1500); audio.se(how === HOW.RING ? 'ringout' : 'ko', 1); },
      over: () => { if (this.o.demo) { this.overT = 0; return; } this.overT = 0; const A = this.view.A, wt = A[H.WIN], win = this.me >= 0 && wt === this.M.team[this.me]; setTimeout(() => { if (Game.scene !== this) return; if (this.me >= 0) say(this.M.boss ? (win ? '撃破！' : 'やられた…') : wt < 0 ? '引き分け' : win ? '勝ち！' : '負け…', win ? 'go' : 'lose', 1900); audio.bgm(null); audio.se(win ? 'win' : 'lose', 1); }, 1150); },
      warn: () => { if (!this.o.demo) say('床が崩れるぞ！', 'warn', 1500); }, ult: (i, q) => { if (!this.o.demo && (mine(i) || this.M.n === 2)) cutin(q.def.name + '！'); },
      other: (x) => { if (x.k === 'sudden' && !this.o.demo) say('サドンデス！', 'warn', 1600); if (x.k === 'fencesdown') { audio.se('fence', 1); if (!this.o.demo) say('柵が外れた！', 'info', 1300); } }, ev: this.o.onEv,
    };
  }
  tap(x, y) { const v = this.view, M = this.M; let b = 0, bd = 110 * uPx; for (let i = 0; i < 20; i++) { if ((i >= M.n && i < MAXP) || (i >= MAXP && !M.mobs) || i === this.me || !v.S[ent(i) + E.LIVE] || (i < MAXP && M.team[i] === M.team[this.me])) continue; const p = v.pos(i); this.w.screen(p.x, p.y + 1, p.z, _s); const d = Math.hypot(_s[0] - x, _s[1] - y); if (_s[2] && d < bd) { bd = d; b = i + 1; } } if (b) { In.tg = In.tg === b ? 0 : b; audio.se('target'); toast(In.tg ? 'ねらい：' + (b <= MAXP ? this.who[b - 1].name : D.BOSS[M.cfg.boss].name) : 'ねらいを自動にもどした', 900); } }
  get S() { return this.host ? this.host.S : this.cl.S; }
  input() {
    if (this.me < 0 || this.o.auto != null) { if (this.o.auto != null) { this.autoCpu = this.autoCpu || makeCpu(this.o.auto, 77 + this.me); cpuInput(this.M, this.S, this.me, this.autoCpu, this.buf, 0); return this.buf; } return [0, 0, 0]; }
    const S = this.S, k = S[ent(this.me) + E.SL + 5], mir = k >= 0 && this.M.inst[k].def.sp.mirror; if (In.tg && !S[ent(In.tg - 1) + E.LIVE]) In.tg = 0; return sample(this.cam.yaw || 0, mir);
  }
  update(dt) {
    const v = this.view, w = this.w; if (this.paused) { w.base(0); return; } let ev = [];
    if (this.host) {
      if (this.go) { this.acc = Math.min(this.acc + dt, DT * 8); while (this.acc >= DT) { this.acc -= DT; const M = this.M, S = this.host.S, q = this.input(); if (this.me >= 0) this.host.setLocal(this.me, q[0], q[1], q[2]); for (const i in this.cpu) { cpuInput(M, S, +i, this.cpu[i], this.buf, 0); this.host.setLocal(+i, this.buf[0], this.buf[1], this.buf[2]); } if (!(this.o.tut && this.o.tut(this))) { ev.length = 0; this.host.tick(ev); this.count(S); v.tick(S, S, ev); } else break; } }
      if (this.role === 'host') this.watchPeers();
    } else { // 参加側
      const c = this.cl; if (this.go) { this.acc = Math.min(this.acc + dt * c.rate, DT * 8); while (this.acc >= DT) { this.acc -= DT; if (c.frame - c.lastAuth > 45) { this.acc = 0; break; } const q = this.input(); ev.length = 0; c.tick(q[0], q[1], q[2], ev); this.count(c.S); v.tick(c.S, c.auth, ev, c.err); } } this.watchHost();
    }
    const a = clamp(this.acc / DT, 0, 1); v.frame(dt, a); this.cam.frame(dt); w.base(dt); if (this.hud) this.hud.frame(); if (this.o.onFrame) this.o.onFrame(dt, this);
    if (this.ended && !this.o.demo && !this.o.noShift) { this.sh = Math.min(1, (this.sh || 0) + dt * 1.8); const k = this.sh * this.sh * (3 - 2 * this.sh); w.cam.setViewOffset(innerWidth, innerHeight, 300 * uPx * k, 0, innerWidth, innerHeight); } // 結果の札の左に、勝ったロボが見えるように
    if (v.over && !this.ended) { this.overT += dt; if (this.overT > (this.o.demo ? 4 : this.M.boss && this.view.A[H.WIN] >= 0 ? 5.6 : 3.6)) { this.ended = true; this.finish(); } }
  }
  count(S) { // 開始の合図
    if (this.o.demo) return; const f = S[H.F], M = this.M, tf = fightFrame(M, S); if (f === 12) { if (M.boss) { cutin(D.BOSS[M.cfg.boss].name); audio.se('roar', 0.8); this.w.shake(0.5); } else say('よーい…', 'info', 1400); audio.se('ready2'); } if (f === M.pre) { say(M.pick ? '拾え！' : 'ファイト！', 'go', 900); audio.se('go'); } if (M.pick && tf === 0) { say('ファイト！', 'go', 900); audio.se('go'); } if (M.pick && tf < 0 && tf >= -180 && tf % 60 === 0) audio.se('count'); if (!M.boss && tf === 6000) audio.hurry(true); if (tf > 0 && !M.boss && tf >= 6900 && tf % 60 === 0 && tf < 7200) audio.se('count');
  }
  watchPeers() { const h = this.host, t = now(); if (!this.go || this.ended) { for (const q of h.peers) q.seen = t; this.hud && this.hud.ping(this.ended ? '' : 'みんなの準備を待っています…'); return; } let bad = 0, off = []; for (const q of h.peers) { if (h.gone.has(q.i)) continue; const s = t - q.seen; if (s > 1000) bad = Math.max(bad, s); if (s > 5000) off.push(q.i); } if (this.hud) { const q = h.peers.filter((p) => !h.gone.has(p.i)); this.hud.ping(bad ? '通信が不安定です…' : q.length ? 'つながっています（審判役）' : '', bad); } for (const i of off) this.drop(i); }
  drop(i) { const h = this.host; if (!h || h.gone.has(i) || this.view.over) { h && h.gone.add(i); return; } h.gone.add(i); const S = h.S, e = ent(i); if (S[e + E.LIVE]) { S[e + E.LIVE] = 0; S[e + E.OUTF] = S[H.F]; S[e + E.HOW] = HOW.QUIT; } toast(this.who[i].name + ' の通信が切れました'); this.o.onDrop && this.o.onDrop(i); }
  watchHost() { const c = this.cl; if (!this.go) c.seen = now(); const s = now() - c.seen; if (this.ended) { this.hud && this.hud.ping(''); return; } if (this.hud) this.hud.ping(s > 1000 && this.go ? '通信が不安定です…' : `往復 ${Math.round(c.rtt)}ミリ秒`, s > 1000); if (s > 5000 && this.go && !this.ended && !this.view.over) { this.ended = true; this.o.onLost && this.o.onLost('審判役との通信が切れました。\nこの試合は「無効」です（だれの成績も減りません）'); } }
  finish() { this.hud && this.hud.end(); if (!this.o.demo) setTimeout(() => { if (Game.scene === this) audio.bgm('plaza'); }, 900); const A = this.view.A, M = this.M, e = this.me >= 0 ? ent(this.me) : 0, r = ranking(M, A); this.o.onEnd && this.o.onEnd({ win: this.me >= 0 && A[H.WIN] === M.team[this.me], draw: A[H.WIN] < 0, team: A[H.WIN], how: A[H.HOW], brk: A[e + E.BRK], dealt: A[e + E.DEALT], rank: this.me >= 0 ? r.find((q) => q.i === this.me).rank : 0, list: r, n: M.n, teams: M.teams, ko: this.me >= 0 ? r.filter((q) => q.i !== this.me && !q.live && A[ent(q.i) + E.KILL] === this.me).length : 0, boss: M.cfg.boss || 0, time: Math.max(0, (A[H.ENDF] - M.pre - M.pick) / 60), A }); }
  render() { this.w.render(); }
  stop() { padOn(false); In.onTap = null; this.hud && this.hud.dispose(); this.view.dispose(); this.view.arena.dispose(); this.w.dispose(); FXL.replaceChildren(); dms.length = 0; dmi = 0; sayEl = null; }
}
on('quit', async () => { const f = Game.scene; if (!(f instanceof Fight)) return; if (f.role === 'local') f.paused = true; const i = await ask('試合をやめますか？', `<p class="c">${f.role === 'local' ? '' : f.o.quitNote || 'やめると負けになります'}</p>`, ['つづける', ['やめる', 'rd']]); if (Game.scene !== f) return; f.paused = false; if (i === 1) f.o.end && f.o.end(); });

// ============================================================
//  題名の画面（後ろでCPU同士が戦っている）
// ============================================================
export const COLORS = ['#ff8a3d', '#e4472f', '#ff6fa3', '#ffcf33', '#8fd84a', '#3fae5a', '#2fb6b0', '#58c8ff', '#2f6fe0', '#8a5cf0', '#f4efe2', '#b9c2ca', '#7a5236', '#33353b', '#c9a24a', '#ff9ad5'];
const randRobo = (plus = 0, seed) => { const R = seed == null ? Math.random : ((n) => () => { n = (n * 16807) % 2147483647; return n / 2147483647; })(seed % 2147483646 + 1); return [0, 1, 2, 2, 4, 5].map((k, s) => { const L = D.PART_LIST.filter((p) => p.kind === k); return R() < 0.12 ? [D.CARDBOARD[s], 0] : [L[(R() * L.length) | 0].id, plus]; }); };
const CPU_NAMES = ['ガタゴト', 'ネジ丸', 'サビ太郎', 'ポンポコ', 'ガラガラ', 'ブリキチ', 'ドンガラ', 'ギコギコ', 'ボロ助', 'カンカン', 'ゴロゴロ', 'チリトリ', 'ジャンク兵衛', 'ペッタン'];
const cpuWho = (i, name) => { const a = COLORS[(i * 5 + 3) % 14], b = COLORS[(i * 7 + 8) % 14]; return { name: name || CPU_NAMES[(i * 3 + ((Math.random() * 5) | 0)) % CPU_NAMES.length], a, b }; };
export class Demo extends Fight {
  constructor() { super({ demo: true, me: -1, cfg: { mode: 'gachi', stage: loadedStage(), seed: (Math.random() * 1e9) | 0, pre: 30, players: [{ parts: randRobo() }, { parts: randRobo() }] }, who: [cpuWho(1), cpuWho(2)], cpus: { 0: 3, 1: 3 }, camOpt: { intro: false }, onEnd: () => { if (Game.scene === this) setScene(new Demo()); } }); this.w.snd = () => {}; this.w.num = () => {}; this.ct = Math.random() * 6; }
  update(dt) { super.update(dt); this.ct += dt * 0.09; const w = this.w, l = this.cam.l; w.camP.set(l.x * 0.5 + Math.sin(this.ct) * 9.5, 4.2, l.z * 0.5 + Math.cos(this.ct) * 9.5); w.camL.set(l.x * 0.7 - Math.cos(this.ct) * 1.6, 0.9, l.z * 0.7 + Math.sin(this.ct) * 1.6); w.place(w.camP, w.camL); w.sky.position.copy(w.cam.position); }
}
const LABO = Q.has('test') || !(FIREBASE && FIREBASE.apiKey); // 「2台でつなぐ試験」は、島の準備ができたら隠す（管理者は、島の「管理」から開ける）
const two = (l) => (l.length > 5 ? `;display:grid;grid-template-columns:repeat(${Math.ceil(l.length / 2)},1fr)` : ''); // 6つより多いボタンは、2段にならべる
const loadedStage = () => { const a = D.STAGES.map((s) => s.id).filter((s) => loaded[V.stageFile(s)] && loaded[V.stageFile(s)].ok); return a.length ? pick(a) : 0; };
const LOGO = '<div class="logo"><span>ポ</span><span>ン</span><span>コ</span><span>ツ</span><span>天</span><span>下</span><span>一</span></div>';
// 新しい版が出ていないか（1分に1回まで）。no-store＝おぼえずに読む（data.js だけ おぼえ直すと、ほかの古いファイルより長くのこって まざるため）
let verT = -1e9, verOn = false; const verGet = async () => { verT = now(); try { const v = (/VERSION = '([^']+)'/.exec(await (await fetch('data.js', { cache: 'no-store', signal: AbortSignal.timeout(6000) })).text()) || [])[1]; return v && v !== D.VERSION ? v : ''; } catch { return ''; /* 外とつながらない場所でも遊べる */ } };
export async function newVer(force) { if (!force && now() - verT < 60000) return false; const v = await verGet(); if (v) await verAsk(v, 'あとで'); return !!v; }
async function verAsk(v, no) {
  if (verOn) return; verOn = true; const i = await ask('新しい版が 出ています', `<p class="c">新しくしてから 遊ぼう。<br>持ち物は そのまま のこります。</p><p class="c sm" style="margin-top:8px">いま ${esc(D.VERSION)} → 新しい版 ${esc(v)}</p>`, ['新しくする', [no, '']]); verOn = false; if (i === 0) window.pkFresh();
}
export async function title() {
  await needAll([V.stageFile(0)]); if (!(Game.scene instanceof Demo)) setScene(new Demo()); audio.bgm('plaza');
  screen(`<div style="position:absolute;left:calc(56*var(--u) + var(--sl));top:12%">${LOGO}<p style="color:#fff;font-size:calc(23*var(--u));margin-top:calc(14*var(--u));text-shadow:0 0 6px #000,0 2px 0 #000">捨てられた物が、もう一度 主役になる</p></div>
  <div class="col" style="position:absolute;left:calc(60*var(--u) + var(--sl));bottom:calc(44*var(--u) + var(--sb));width:calc(430*var(--u))"><button class="b o xl" data-do="login">島へ行く</button><button class="b y" data-do="practice" style="min-height:calc(84*var(--u))"><span>練習<small>ログインなし・CPUと対戦、ロボの組み立て</small></span></button></div>
  <div class="row" style="position:absolute;right:calc(24*var(--u) + var(--sr));bottom:calc(24*var(--u) + var(--sb))">${LABO ? '<button class="b" data-do="duo">2台でつなぐ試験</button>' : ''}<button class="b" data-do="settings">設定</button></div>
  <div class="xs" style="position:absolute;right:calc(24*var(--u) + var(--sr));top:calc(12*var(--u) + var(--st));color:#fff;text-shadow:0 0 4px #000">版 ${D.VERSION}</div>`); newVer().catch(() => {});
}
on('title', () => title()); on('settings', () => settings());
export async function settings(extra = '') {
  const sl = (k, n) => `<div class="row" style="margin:10px 0"><b style="width:6em">${n}</b><input type="range" min="0" max="1" step="0.05" value="${opt[k]}" data-k="${k}" style="flex:1;height:52px;accent-color:#ff7a1f"></div>`;
  await ask('設定', `${sl('bgm', '曲の音量')}${sl('se', '効果音の音量')}<div class="row" style="margin:10px 0"><b style="width:6em">計測</b><button class="tab" data-do="fpsopt">${fpsTx()}</button></div><div class="panel paper sm" style="position:static;box-shadow:none;margin-top:12px"><b>操作</b><br>左がわをなぞる＝移動　／　右のボタン＝攻撃や必殺<br>足のボタン＝動きながらならダッシュ、止まっていればジャンプ<br>相手をタップ＝ねらいを変える<br><b>キーボード</b>　移動 WASD／左腕 J／右腕 K／足 L／背中 I／頭 O／拾う・こうかん・話す E</div>${extra}`, ['とじる'], { init: (d) => d.addEventListener('input', (e) => { const k = e.target.dataset.k; if (!k) return; opt[k] = +e.target.value; store.set('opt', opt); audio.vol(opt.bgm, opt.se); }) });
}

// ============================================================
//  組み立て（ガレージと練習で共通）
// ============================================================
const cardName = (t) => { const k = Math.min(1, 7.7 / t.length), m = ((1 - 1 / k) * 50).toFixed(1); return `<b${k < 1 ? ` style="left:${m}%;right:${m}%;transform:scaleX(${k.toFixed(3)})"` : ''}>${esc(t)}</b>`; }; // 長い名前は、よこに細くして、最後の文字まで見せる
export const partCard = (id, plus, o = {}) => { const p = D.PARTS[id]; return `<button class="pt r${p.rar} ${o.on ? 'on' : ''} ${o.cls || ''}" ${o.do ? `data-do="${o.do}"` : ''} ${o.k ? `data-k="${o.k}"` : ''}>${icon(id)}${cardName(p.name)}${plus ? `<i>+${plus}</i>` : ''}${o.u ? `<u>${o.u}</u>` : ''}</button>`; };
const SPD = (w) => (w < 88 ? 'とても速い' : w < 104 ? '速い' : w < 128 ? 'ふつう' : w < 160 ? 'おそい' : 'とてもおそい');
export function partInfo(id, plus = 0) {
  const p = D.PARTS[id], t = D.TYPES[p.type], g = D.growOf(id, plus), hp = Math.round(p.hp * (1 + g * D.B.growPart)), f = p.f ? p.dmg * (p.type === 'drill' ? p.sp.hits : p.type === 'shot' ? p.sp.n : p.type === 'combo' ? 3 : 1) * (1 + g * D.B.growAtk) : 0;
  return `<div class="row" style="align-items:flex-start"><span class="ic" style="width:calc(92*var(--u));height:calc(92*var(--u));background-position:${V.iconPos(id)};border:3px solid var(--ink);background-color:#e6cfa6"></span><div class="grow r${p.rar}"><div class="row wr" style="gap:6px"><span class="tag rar">${p.area ? D.RARITY[p.rar].name : '段ボール'}</span><span class="tag">${D.KIND_NAMES[p.kind]}</span><span class="tag" style="background:#7a5236">${t.name}</span></div><b style="font-size:calc(21*var(--u))">${esc(p.name)}${plus ? ' +' + plus : ''}</b><div class="sm" style="text-wrap:balance">${esc(p.desc)}</div><div class="sm nob">HP ${hp}　重さ ${p.w}${f ? `　威力 ${Math.round(f)}${p.type === 'combo' ? '（3発）' : ''}` : ''}${p.cd ? `　待ち ${p.cd}秒` : ''}</div>${p.area ? `<div class="xs ${plus >= 7 ? 'red' : ''}">+7：${t.plus7}</div>` : ''}</div></div>`;
}
const SLOT_ORD = [0, 1, 2, 3, 4, 5];
export class Builder {
  // o = { inv:()=>[{k,i,p}], robo:[k|null x6], col:[a,b], buddy, save(robo,col), back(), title, extra }
  constructor(o) {
    this.o = o; this.sel = o.sel || 2; this.robo = o.robo.slice(); this.col = o.col.slice(); this.tab = 'part'; const w = (this.w = new V.World({ sky: ['#6b4a33', '#8a6242', '#3d2616'], sky2: {}, light: { sky: '#fff4e0', ground: '#8a6a4a', hemi: 1.5, sun: '#fff1d6', power: 2.8, dir: [-0.5, 1, 0.8], range: 3 }, fov: 32, marks: 4, max: 300 })); w.snd = (n, v, p) => audio.se(n, v, p);
    const T = V.THREE, base = new T.Mesh(new T.CylinderGeometry(1.35, 1.5, 0.22, 40), new T.MeshStandardMaterial({ map: V.tileTex('steel', '#d8c6ac'), roughness: 0.7 })); base.position.y = -0.11; base.receiveShadow = true; base.userData.own = base.userData.ownMat = true; const fl = new T.Mesh(new T.CircleGeometry(16, 40).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: V.tileTex('wooddk'), roughness: 0.95 })); fl.position.y = -0.22; fl.receiveShadow = true; fl.userData.own = fl.userData.ownMat = true; w.scene.add(base, fl);
    this.rb = new V.Robot({ parts: this.parts(), a: this.col[0], b: this.col[1] }); w.scene.add(this.rb.root); this.yaw = 0.35; this.vy = 0; this.st = { spd: 0, y: 0, cd: [0, 0, 0, 0, 0, 0] }; this.drag = null; this.pt = 0;
    this.dn = (e) => { if (e.target.closest('.panel,.b,.pt,.tab,.sw')) return; this.drag = { id: e.pointerId, x: e.clientX }; }; this.mvf = (e) => { if (this.drag && this.drag.id === e.pointerId) { const d = (e.clientX - this.drag.x) * 0.011; this.yaw += d; this.vy = d * 40; this.drag.x = e.clientX; } }; this.upf = () => { this.drag = null; }; addEventListener('pointerdown', this.dn); addEventListener('pointermove', this.mvf); addEventListener('pointerup', this.upf); this.draw();
  }
  item(k) { return k == null ? null : this.o.inv().find((q) => q.k === k) || null; }
  parts() { return this.robo.map((k, s) => { const q = this.item(k); return q ? [q.i, q.p] : [D.CARDBOARD[s], 0]; }); }
  sum() { const M = makeMatch({ mode: 'gachi', seed: 1, players: [{ parts: this.parts() }, { parts: D.CARDBOARD.map((c) => [c, 0]) }] }), S = initState(M), d = derived(M, S, 0); return { w: d[0], hp: S[ent(0) + E.HPM], set: d[11], pow: D.powerOf(this.parts()) }; }
  draw() {
    const ps = this.parts(), s = this.sum(), cls = D.CLASSES[D.classOf(s.pow)].name, kind = D.kindOfSlot(this.sel), inv = this.o.inv(), old = $('#bgrid') ? $('#bgrid').scrollTop : 0;
    const L = inv.filter((q) => D.PARTS[q.i].kind === kind).sort((a, b) => D.PARTS[b.i].rar - D.PARTS[a.i].rar || b.p - a.p || a.i - b.i), cur = this.item(this.robo[this.sel]);
    const slot = (i) => `<button class="pt r${D.PARTS[ps[i][0]].rar} ${this.sel === i && this.tab === 'part' ? 'on' : ''}" data-do="bslot:${i}">${icon(ps[i][0])}<b>${D.SLOT_NAMES[i]}</b>${ps[i][1] ? `<i>+${ps[i][1]}</i>` : ''}</button>`;
    const body = this.tab === 'part' ? `<div class="row sb" style="margin:8px 0"><h3>${D.SLOT_NAMES[this.sel]}をえらぶ</h3><span class="sm">${L.length}個</span></div><div class="gridp scrl grow" id="bgrid">${partCard(D.CARDBOARD[this.sel], 0, { do: 'bput:', on: !cur, u: 'いつでも' })}${L.map((q) => partCard(q.i, q.p, { do: 'bput:' + q.k, on: this.robo[this.sel] === q.k, u: this.robo.includes(q.k) && this.robo[this.sel] !== q.k ? '使用中' : this.o.mark ? this.o.mark(q) : '' })).join('')}</div><div class="panel paper" style="position:static;box-shadow:none;padding:calc(12*var(--u));margin-top:10px">${partInfo(...(cur ? [cur.i, cur.p] : [D.CARDBOARD[this.sel], 0]))}</div>`
      : `<div class="scrl grow" style="padding:6px">${[0, 1].map((c) => `<h3 style="margin:14px 0 8px">${c ? '2つ目の色' : '1つ目の色'}</h3><div class="sws">${COLORS.map((x) => `<button class="sw ${this.col[c] === x ? 'on' : ''}" style="background:${x}" data-do="bcol:${c}:${x}"></button>`).join('')}</div>`).join('')}</div>`;
    screen(`<div class="panel" style="right:calc(16*var(--u) + var(--sr));top:calc(16*var(--u) + var(--st));bottom:calc(22*var(--u) + var(--sb));width:calc(520*var(--u));display:flex;flex-direction:column"><div class="tabs"><button class="tab ${this.tab === 'part' ? 'on' : ''}" data-do="btab:part">パーツ</button><button class="tab ${this.tab === 'col' ? 'on' : ''}" data-do="btab:col">色をぬる</button></div>${body}</div>
    <div class="row" style="position:absolute;left:calc(16*var(--u) + var(--sl));top:calc(16*var(--u) + var(--st));align-items:stretch;width:calc(612*var(--u))"><button class="b" data-do="bback" style="padding:0 calc(14*var(--u))">← もどる</button>
    <div class="panel paper bst" style="position:static;flex:1;display:flex;align-items:center;justify-content:space-between;padding:calc(6*var(--u)) calc(14*var(--u))"><div><div class="xs">総合力</div><div class="row" style="gap:6px"><b style="font-size:calc(36*var(--u));line-height:1">${s.pow.toFixed(0)}</b><span class="tag" style="background:var(--org)">${cls}</span></div></div>${[['本体HP', num(s.hp)], ['重さ', num(s.w)], ['足の速さ', SPD(s.w)]].map((q) => `<div class="c"><div class="xs">${q[0]}</div><b class="nob">${q[1]}</b></div>`).join('')}</div></div>
    <div style="position:absolute;left:calc(16*var(--u) + var(--sl));top:calc(112*var(--u) + var(--st));color:#fff;text-shadow:0 0 4px #000,0 1px 3px #000" class="sm">${s.set ? `<span class="tag" style="background:var(--grn2)">★ ${D.AREAS[s.set].name}セット　攻撃+5%</span>` : '同じエリアのパーツを3つ付けると攻撃+5%'}</div>
    <div style="position:absolute;left:calc(16*var(--u) + var(--sl));bottom:calc(22*var(--u) + var(--sb));display:flex;gap:calc(6*var(--u))" class="slots">${SLOT_ORD.map(slot).join('')}</div>${this.o.extra ? this.o.extra(this) : ''}`); const g = $('#bgrid'); if (g) g.scrollTop = this.keep ? old : 0; this.keep = false; this.off = 1 - $('.panel', UI).getBoundingClientRect().left / innerWidth;
  }
  put(k) {
    k = k || null; const s = this.sel, r = this.robo, o = r.indexOf(k); if (k && o >= 0 && o !== s) { if (D.kindOfSlot(o) === D.kindOfSlot(s)) r[o] = r[s]; else r[o] = null; } r[s] = k; const ps = this.parts(); ps.forEach((p, i) => this.rb.set(i, p[0], p[1])); const p = this.rb.at(s, new V.THREE.Vector3()); V.FX.attach(this.w, p, ps[s][0]); this.rb.sqv += 4; this.pt = 0.5; this.keep = true; this.save(); this.draw();
  }
  save() { this.o.save && this.o.save(this.robo.slice(), this.col.slice()); }
  update(dt) { if (!this.drag) { this.yaw += this.vy * dt; this.vy *= Math.exp(-dt * 3); if (Math.abs(this.vy) < 0.02) this.yaw += dt * 0.25; } const r = this.rb; r.root.rotation.y = this.yaw; r.anim(dt, this.st); V.setGlow(this.w, r, dt); const w = this.w, x = this.off * 1.72 * (innerWidth / innerHeight); w.camL.set(x, 0.86, 0); w.camP.set(x, 1.5, 6); w.place(w.camP, w.camL); w.L.at(0, 0, 0); w.base(dt); }
  render() { this.w.render(); }
  stop() { removeEventListener('pointerdown', this.dn); removeEventListener('pointermove', this.mvf); removeEventListener('pointerup', this.upf); this.rb.dispose(); this.w.dispose(); }
}
const bld = () => (Game.scene instanceof Builder ? Game.scene : null);
on('bslot', (i) => { const b = bld(); if (b) { b.sel = +i; b.tab = 'part'; b.draw(); } }); on('bput', (k) => bld() && bld().put(k)); on('btab', (t) => { const b = bld(); if (b) { b.tab = t; b.draw(); } }); on('bcol', (a) => { const b = bld(); if (!b) return; const [c, x] = a.split(':'); b.col[+c] = x; b.rb.color(b.col[0], b.col[1]); b.save(); b.draw(); }); on('bback', () => bld() && bld().o.back());

// ============================================================
//  練習（ログインなし。CPU戦と組み立てだけ）
// ============================================================
const PR = Object.assign({ robo: [null, null, null, null, null, null], col: ['#ff8a3d', '#3fa7ff'], mode: 'gachi', lv: 1, stage: 0, n: 2 }, store.get('practice', {}));
const prInv = D.PART_LIST.map((p) => ({ k: 'x' + p.id, i: p.id, p: 0 })), prParts = () => PR.robo.map((k, s) => { const q = prInv.find((z) => z.k === k); return q ? [q.i, 0] : [D.CARDBOARD[s], 0]; }), prSave = () => store.set('practice', PR);
const LV_T = ['', 'よわい', 'ふつう', 'つよい'], MODE_T = { gachi: ['ガチンコ戦', '組んだロボ全部で戦う'], buddy: ['相棒戦', '相棒パーツ1つ＋段ボール。落ちている物を拾って戦う'] };
export async function practice() {
  if (!(Game.scene instanceof Demo)) { await needAll([V.stageFile(0)]); setScene(new Demo()); } audio.bgm('plaza'); const seg = (k, list) => `<div class="tabs" style="flex:1${two(list)}">${list.map(([v, t]) => `<button class="tab ${PR[k] === v ? 'on' : ''}" data-do="prset:${k}:${v}">${t}</button>`).join('')}</div>`, row = (n, h) => `<div class="row" style="margin-top:12px"><b style="width:calc(96*var(--u))">${n}</b>${h}</div>`, bud = prParts();
  screen(`<div class="panel mid" style="width:min(calc(820*var(--u)),94vw)"><button class="x" data-do="title">×</button><h2 class="c">練習</h2>
  ${row('遊び方', seg('mode', Object.entries(MODE_T).map(([k, v]) => [k, v[0]])))}<div class="sm" style="margin:4px 0 0 calc(108*var(--u))">${MODE_T[PR.mode][1]}</div>${row('強さ', `${seg('lv', [[1, 'よわい'], [2, 'ふつう'], [3, 'つよい']])}<b class="c" style="width:calc(48*var(--u))">人数</b>${seg('n', [[2, '1対1'], [4, '4人'], [10, '10人']])}`)}${row('舞台', seg('stage', D.STAGES.map((s) => [s.id, D.stageTag(s)])))}
  ${PR.mode === 'buddy' ? row('相棒', `<div class="row scrl" style="overflow-x:auto;touch-action:pan-x;gap:8px">${bud.map((p, s) => (D.PARTS[p[0]].area ? partCard(p[0], 0, { do: 'prbud:' + s, on: PR.bud === s }) : '')).join('') || '<span class="sm">「ロボを組む」で、段ボールいがいのパーツを1つ付けてね</span>'}</div>`) : ''}
  <div class="row" style="margin-top:20px"><button class="b bl" style="flex:1;min-height:calc(96*var(--u))" data-do="prbuild">ロボを組む</button><button class="b o xl" style="flex:1.6" data-do="prgo">対戦する</button></div></div>`, 'dim');
}
on('practice', () => practice()); on('prset', (a) => { const [k, v] = a.split(':'); PR[k] = k === 'mode' ? v : +v; prSave(); practice(); }); on('prbud', (s) => { PR.bud = +s; prSave(); practice(); });
on('prbuild', () => { setScene(new Builder({ inv: () => prInv, robo: PR.robo, col: PR.col, save: (r, c) => { PR.robo = r; PR.col = c; prSave(); }, back: () => practice() })); audio.bgm('plaza'); });
export const buddySet = (parts, s) => { const p = parts[s], ok = p && D.PARTS[p[0]].area; return D.CARDBOARD.map((c, i) => (ok && i === s ? [p[0], 0] : [c, 0])); };
async function prGo() {
  const n = PR.n, mode = PR.mode, seed = (Math.random() * 1e9) | 0, mine = prParts(); if (mode === 'buddy' && (PR.bud == null || !D.PARTS[mine[PR.bud][0]].area)) PR.bud = mine.findIndex((p) => D.PARTS[p[0]].area); await needAll([V.stageFile(PR.stage)], '舞台を組み立て中…'); screen('');
  const players = [], who = [], cpus = {}, nm = CPU_NAMES.slice().sort(() => Math.random() - 0.5); for (let i = 0; i < n; i++) { if (!i) { players.push({ parts: mode === 'buddy' ? buddySet(mine, PR.bud) : mine }); who.push({ name: 'あなた', a: PR.col[0], b: PR.col[1] }); continue; } let p = randRobo(); if (mode === 'buddy') { const c = [0, 1, 2, 3, 4, 5].filter((s) => D.PARTS[p[s][0]].area); p = buddySet(p, pick(c)); } players.push({ parts: p }); who.push(cpuWho(i, nm[i])); cpus[i] = PR.lv; }
  const cfg = { mode, stage: PR.stage, seed, players }; if (mode === 'buddy') cfg.items = fieldItems(n, seed);
  setScene(new Fight({ cfg, who, me: 0, cpus, end: () => practice(), onEnd: (r) => result(r, { note: `CPU（${LV_T[PR.lv]}）との練習　※練習ではネジは出ません`, again: () => prGo(), more: [['ロボを組みかえる', 'prbuild', 'bl'], ['もどる', 'practice', '']] }) }));
}
on('prgo', () => prGo());
export function result(r, o) {
  padOn(false); const t = r.boss ? (r.win ? '撃破！' : 'やられた…') : r.draw ? '引き分け' : r.n > 2 && !r.teams ? (r.win && r.rank === 1 ? '優勝！' : `${r.rank}位`) : r.win ? '勝ち！' : '負け…'; result.again = o.again;
  screen(`<div class="panel" style="width:calc(560*var(--u));right:calc(28*var(--u) + var(--sr));top:55%;transform:translateY(-50%)"><h1 class="c" style="font-size:calc(76*var(--u));color:${r.win ? 'var(--org)' : '#4a6ea8'};-webkit-text-stroke:calc(12*var(--u)) #fff;paint-order:stroke fill;margin-top:calc(-62*var(--u))">${t}</h1>
  <div class="panel paper" style="position:static;box-shadow:none;margin:10px 0"><table class="st">${r.boss ? '' : `<tr><td>決まり手</td><td>${HOW_T[r.how] || ''}</td></tr>`}<tr><td>こわした部位</td><td>${r.brk}個</td></tr><tr><td>あたえたダメージ</td><td>${num(r.dealt)}</td></tr><tr><td>時間</td><td>${r.time.toFixed(0)}秒</td></tr>${(o.rows || []).map((q) => `<tr><td>${q[0]}</td><td>${q[1]}</td></tr>`).join('')}</table>${o.neji != null ? `<div class="c" style="margin-top:8px;font-size:calc(30*var(--u))"><span class="nj">+${num(o.neji)}</span></div>` : ''}${o.note ? `<div class="sm c" style="margin-top:6px">${o.note}</div>` : ''}</div>
  ${o.again ? `<button class="b o xl w" data-do="again">${o.againT || 'もう1回'}</button>` : ''}<div class="row ct wr" style="margin-top:14px">${o.more.map(([n, d, c]) => `<button class="b ${c}" style="flex:1" data-do="${d}">${n}</button>`).join('')}</div></div>`);
}
on('again', () => result.again && result.again());

// ============================================================
//  2台でつなぐ試験（Firebaseなし。接続コードを貼りあう）
// ============================================================
export const Lab = { lag: { ms: 0, loss: 0 }, auto: false, room: null, seat: null, host: false, mode: 'gachi', stats: null };
const myCard = () => ({ name: store.get('labname', '') || (Lab.host ? '審判役' : '参加側'), parts: prParts(), bud: PR.bud, col: PR.col, ver: D.VERSION });
class CodeSignal { constructor() { this.out = null; this.fn = null; } on(f) { this.fn = f; } send(to, d) { if (d.ice) return; this.out && this.out(d); } close() {} }
on('duo', () => duo());
function duo() {
  closeRoom(); const nm = store.get('labname', ''); screen(`<div class="panel mid" style="width:min(calc(860*var(--u)),94vw)"><button class="x" data-do="title">×</button><h2 class="c">2台でつなぐ試験</h2><p class="sm c" style="margin:6px 0 12px">2台のiPadを直接つないで、1対1で戦えます。ログインも設定もいりません。</p>
  <div class="row"><b class="nob">名前</b><input type="text" id="labn" maxlength="10" placeholder="なんでもOK" value="${esc(nm)}"></div>
  <div class="row" style="margin-top:14px;align-items:stretch"><button class="b o" style="flex:1;min-height:calc(120*var(--u))" data-do="duoh"><span>部屋を作る<small>この端末が審判役になる</small></span></button><button class="b bl" style="flex:1;min-height:calc(120*var(--u))" data-do="duog"><span>部屋に入る<small>もう1台のほう</small></span></button></div>
  <div class="row" style="margin-top:14px"><button class="b" style="flex:1" data-do="duos:h">同じ端末で試す（部屋を作る）</button><button class="b" style="flex:1" data-do="duos:g">同じ端末で試す（入る）</button></div>
  <div class="row wr" style="margin-top:14px"><b>わざと遅くする<br><span class="xs">片方の端末だけでOK</span></b><div class="tabs grow">${[0, 60, 100, 150].map((m) => `<button class="tab ${Lab.lag.ms === m ? 'on' : ''}" data-do="lag:ms:${m}">${m ? '往復+' + m : 'なし'}</button>`).join('')}</div><b>捨てる</b><div class="tabs">${[0, 1, 3].map((m) => `<button class="tab ${Lab.lag.loss === m / 100 ? 'on' : ''}" data-do="lag:loss:${m / 100}">${m}%</button>`).join('')}</div></div>
  <p class="xs" style="margin-top:12px">つなぐと、お互いの通信の住所（IPアドレス）が相手に伝わります。家族や友達とだけ使ってください。</p></div>`, 'dim');
}
on('lag', (a) => { const [k, v] = a.split(':'); Lab.lag[k] = +v; saveLab(); duo(); }); const saveLab = () => { const i = $('#labn'); if (i) store.set('labname', i.value.trim().slice(0, 10)); };
const lag = () => (Lab.lag.ms || Lab.lag.loss ? Lab.lag : null);
function codeBox(t, id) { return `<textarea id="${id}" class="scrl" style="height:calc(110*var(--u));font-size:12px;line-height:1.2;word-break:break-all" ${t ? 'readonly' : 'placeholder="ここに貼りつける"'}>${t || ''}</textarea>`; }
export async function copy(t) { // コピー。新しいやり方が使えない時は、見えない入力らんを使う
  try { await navigator.clipboard.writeText(t); } catch { const a = el('<textarea readonly style="position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;font-size:16px"></textarea>'); a.value = t; document.body.append(a); a.focus(); a.setSelectionRange(0, t.length); document.execCommand('copy'); a.remove(); } toast('コピーしました');
}
on('cpy', () => copy($('#cout').value)); on('shr', () => { const t = $('#cout').value; if (navigator.share) navigator.share({ text: t }).catch(() => {}); else copy(t); });
const duoPanel = (t, body) => screen(`<div class="panel mid" style="width:min(calc(760*var(--u)),94vw)"><button class="x" data-do="duo">×</button><h2 class="c">${t}</h2>${body}</div>`, 'dim');
on('duoh', () => { saveLab(); Lab.host = true; const sig = new CodeSignal(); Lab.sig = sig; makeHost(sig); duoPanel('部屋を作る', `<p style="margin:10px 0">1. もう1台で「部屋に入る」を押して、出てきたコードをこちらへ送り、ここに貼ります。</p>${codeBox('', 'cin')}<div class="row ct" style="margin:10px 0"><button class="b o" data-do="duoh2">返事のコードを作る</button></div><div id="cst"></div>`); });
on('duoh2', async () => { let d; try { d = await fromCode($('#cin').value); } catch (e) { toast('コードが正しくありません'); return; } $('#cst').innerHTML = '<p class="c">返事のコードを作っています…</p>'; Lab.sig.out = async (m) => { const c = await toCode(m); const s = $('#cst'); if (s) s.innerHTML = `<p style="margin:6px 0">2. このコードをもう1台へ送り返して、貼ってもらいます。</p>${codeBox(c, 'cout')}<div class="row ct" style="margin-top:10px"><button class="b bl" data-do="cpy">コピー</button><button class="b" data-do="shr">送る</button></div>`; }; Lab.sig.fn('g', d); });
on('duog', () => { saveLab(); Lab.host = false; const sig = new CodeSignal(); Lab.sig = sig; duoPanel('部屋に入る', '<div id="cst"><p class="c" style="margin:20px 0">コードを作っています…</p></div>'); sig.out = async (m) => { const c = await toCode(m), s = $('#cst'); if (s) s.innerHTML = `<p style="margin:10px 0">1. このコードを、部屋を作った端末へ送って貼ってもらいます。</p>${codeBox(c, 'cout')}<div class="row ct" style="margin:10px 0"><button class="b bl" data-do="cpy">コピー</button><button class="b" data-do="shr">送る</button></div><p style="margin:6px 0">2. 返ってきたコードをここに貼ります。</p>${codeBox('', 'cin')}<div class="row ct" style="margin-top:10px"><button class="b o" data-do="duog2">つなぐ</button></div>`; }; makeGuest(sig, 'h', 600000); });
on('duog2', async () => { try { Lab.sig.fn('h', await fromCode($('#cin').value)); toast('つないでいます…'); } catch { toast('コードが正しくありません'); } });
on('duos', (r) => { saveLab(); Lab.host = r === 'h'; const sig = new LocalSignal('lab', r); if (r === 'h') { makeHost(sig); duoPanel('同じ端末で試す', '<p class="c" style="margin:20px 0">別のタブで同じページを開き、「同じ端末で試す（入る）」を押してください。</p>'); } else { duoPanel('同じ端末で試す', '<p class="c" style="margin:20px 0">つないでいます…</p>'); makeGuest(sig, 'h'); } });
function closeRoom() { if (Lab.room) { const r = Lab.room; Lab.room = null; r.close(); } Lab.f = null; }
function makeHost(sig) {
  closeRoom(); Lab.guest = null; Lab.room = new RoomHost(sig, 'h', { max: 2, lag: lag(), open: () => {}, leave: (q, why, was) => { if (!Lab.room) return; const f = Lab.f; if (f && Game.scene === f && was) f.drop(1); else if (was) { toast('相手の接続が切れました'); duo(); } else { ask('つながりませんでした', `<p class="wrap">${HELP_CONNECT}</p>`); } }, fast: (q, b) => Lab.f && Lab.f.host && Lab.f.host.receive('1', b), sure: (q, m) => labMsg(m) });
  Lab.room.peerId = () => [...Lab.room.peers.keys()][0];
}
function makeGuest(sig, host) { closeRoom(); Lab.room = new RoomGuest(sig, host, { lag: lag(), open: () => { Lab.room.sure({ t: 'hi', ...myCard() }); lobby(); }, fast: (b) => { const f = Lab.f; if (f && f.cl) { f.go = true; f.cl.receive(b); } }, sure: (m) => labMsg(m), close: (why, was) => { if (!Lab.room) return; Lab.room = null; if (Lab.f && Game.scene === Lab.f && !Lab.f.ended) { Lab.f.ended = true; } ask(was ? '接続が切れました' : 'つながりませんでした', `<p class="wrap">${was ? 'この試合は「無効」です。' : HELP_CONNECT}</p>`).then(() => { Lab.f = null; title().then(duo); }); } }); Lab.room.link.o.timeout = 600000; clearTimeout(Lab.room.link.timer); }
const sendL = (m) => { if (!Lab.room) return; if (Lab.host) Lab.room.all(m); else Lab.room.sure(m); };
function lobby() { const g = Lab.guest; if (!Lab.host) { duoPanel('つながりました', '<p class="c" style="margin:24px 0">審判役の端末で「対戦開始」を押すのを待っています…</p><div class="row ct"><button class="b" data-do="lauto">自分の操作：<span id="la">' + (Lab.auto ? 'CPUにまかせる' : '自分') + '</span></button></div>'); return; } duoPanel('つながりました', `<p class="c" style="margin:14px 0">相手：<b>${esc(g ? g.name : '…')}</b></p><div class="tabs">${Object.entries(MODE_T).map(([k, v]) => `<button class="tab ${Lab.mode === k ? 'on' : ''}" data-do="lmode:${k}">${v[0]}</button>`).join('')}</div><div class="tabs" style="margin-top:10px${two(D.STAGES)}">${D.STAGES.map((s) => `<button class="tab ${PR.stage === s.id ? 'on' : ''}" data-do="lstage:${s.id}">${D.stageTag(s)}</button>`).join('')}</div><div class="row" style="margin-top:16px"><button class="b" data-do="lauto">自分の操作：<span id="la">${Lab.auto ? 'CPUにまかせる' : '自分'}</span></button><button class="b o xl grow" data-do="lstart">対戦開始</button></div><p class="xs" style="margin-top:10px">使うロボは「練習」で組んだロボです。</p>`); }
on('lmode', (m) => { Lab.mode = m; lobby(); }); on('lstage', (s) => { PR.stage = +s; prSave(); lobby(); }); on('lauto', () => { Lab.auto = !Lab.auto; const e = $('#la'); if (e) e.textContent = Lab.auto ? 'CPUにまかせる' : '自分'; });
on('lstart', () => labStart()); on('lobby', () => { lobby(); });
function labStart() {
  const a = myCard(), b = Lab.guest; if (!b) return; if (b.ver !== D.VERSION) { toast('ゲームの版がちがいます。両方で開き直してください'); return; } const seed = (Math.random() * 1e9) | 0, bs = (c) => { const p = c.parts, s = c.bud != null && D.PARTS[p[c.bud][0]].area ? c.bud : p.findIndex((q) => D.PARTS[q[0]].area); return Lab.mode === 'buddy' ? buddySet(p, s) : p; };
  const cfg = { mode: Lab.mode, stage: PR.stage, seed, no: (Lab.no = ((Lab.no || 0) + 1) & 63), players: [{ parts: bs(a) }, { parts: bs(b) }] }; if (Lab.mode === 'buddy') cfg.items = fieldItems(2, seed); const who = [a, b].map((c) => ({ name: c.name, a: c.col[0], b: c.col[1] })); Lab.ready = { me: false, op: false }; sendL({ t: 'start', cfg, who }); labFight(cfg, who, 0);
}
async function labFight(cfg, who, me) {
  await needAll([V.stageFile(cfg.stage)], '舞台を組み立て中…'); screen(''); const o = { cfg, who, me, auto: Lab.auto ? 3 : null, role: me === 0 ? 'host' : 'guest', peers: { 1: '1' }, send: (id, b, st) => { if (!Lab.room) return; if (me === 0) { const p = Lab.room.peerId(); if (p) Lab.room.fast(p, b, st); } else Lab.room.fast(b); }, end: () => { closeRoom(); title().then(duo); }, onEnd: (r) => { labStats(); result(r, { note: '通信の成績は右上の表で見られます', again: Lab.host ? () => labStart() : null, more: [['つづける', 'lobby', 'bl'], ['おわる', 'duo', '']] }); }, onLost: (t) => { closeRoom(); ask('通信が切れました', `<p class="wrap">${t}</p>`).then(() => title().then(duo)); }, onFrame: () => labMeter() };
  const f = (Lab.f = new Fight(o)); f.go = false; setScene(f); Lab.f = f; if (me === 0) { Lab.ready.me = true; labGo(); } else sendL({ t: 'ready' });
}
const labGo = () => { if (Lab.ready && Lab.ready.me && Lab.ready.op && Lab.f) { sendL({ t: 'go' }); Lab.f.go = true; } };
function labMsg(m) { if (m.t === 'hi') { Lab.guest = { name: String(m.name || '参加側').slice(0, 10), parts: cleanParts(m.parts), bud: m.bud, col: m.col, ver: m.ver }; lobby(); } else if (m.t === 'start' && !Lab.host) labFight(m.cfg, m.who, 1); else if (m.t === 'ready' && Lab.ready) { Lab.ready.op = true; labGo(); } else if (m.t === 'go' && Lab.f) { Lab.f.go = true; Lab.f.cl.seen = now(); } }
export const cleanParts = (ps) => D.CARDBOARD.map((c, s) => { const q = Array.isArray(ps) && ps[s], p = q && D.PARTS[q[0]]; return p && p.kind === D.kindOfSlot(s) ? [q[0], clamp(q[1] | 0, 0, 30)] : [c, 0]; }); // 相手から来た中身は必ず確かめる
const pct = (a, p) => { if (!a.length) return 0; const b = Float64Array.from(a).sort(); return b[Math.min(b.length - 1, (b.length * p) | 0)]; };
let meter = null; function labMeter() {
  const f = Lab.f; if (!f) return; if (!meter || !meter.isConnected) { meter = el('<div class="panel paper sm" style="right:calc(10*var(--u) + var(--sr));top:calc(112*var(--u) + var(--st));padding:8px 12px;box-shadow:none;border-width:2px;pointer-events:none;opacity:.88;line-height:1.35;white-space:pre"></div>'); HUD.append(meter); } if (now() - (labMeter.t || 0) < 300) return; labMeter.t = now(); setT(meter, labText(f));
}
export function labText(f, room = Lab.room) { const l = room && (room.peers ? [...room.peers.values()][0] : room), k = l && l.link ? l.link.kind : ''; if (f.cl) { const c = f.cl, o = c.stat.own, p = c.stat.opp; return `往復 ${c.rtt.toFixed(0)}ミリ秒 ゆれ ${c.jit.toFixed(1)}\n自分のズレ(95%) ${(100 * pct(o, 0.95)).toFixed(1)}cm\n相手のズレ(95%) ${(100 * pct(p, 0.95)).toFixed(1)}cm\n30cm超 ${((100 * p.filter((v) => v > 0.3).length) / (p.length || 1)).toFixed(2)}%\n届かなかった割合 ${(100 * c.lost()).toFixed(1)}%\n届いた状態 ${c.stat.states} 画面 ${V.R.fps.toFixed(0)}fps ${k}`; } const h = f.host, q = h.peers[0]; return `審判役 画面 ${V.R.fps.toFixed(0)}fps\n入力の余裕 ${q ? Math.min(...q.m) : 0}コマ おくれ ${q ? q.late : 0}回\n届かなかった割合 ${(100 * (q ? h.lost(q) : 0)).toFixed(1)}%\n送信 ${(h.bytes / 1024 / Math.max(1, h.frame / 60)).toFixed(1)}KB/秒 ${k}`; }
const labStats = () => { if (Lab.f && meter) setT(meter, labText(Lab.f)); };

// ============================================================
//  はじまり
// ============================================================
// 島のファイルは、サーバーの物とそろえてから読む（上げ直した直後に、おぼえている古い物と まざらないように）。新しい版が出ていたら、先に新しくしてもらう
let isleIn = false; const fresh = async (f) => (await fetch(f, { cache: 'no-cache' })).arrayBuffer();
on('login', async () => { try { loading('島への船をよんでいます…', 0.1); const [v] = await Promise.all([verGet(), ...(isleIn ? [] : ['isle.js', 'cloud.js'].map(fresh))]); if (v) { loading(null); await verAsk(v, 'とじる'); return; } const m = await import('./isle.js'); isleIn = true; loading(null); need('plaza').catch(() => {}); /* ログインの画面を出している間に、広場の形を取りはじめる */ await m.login(); } catch (e) { console.error(e); loading(null); ask('島へ行けませんでした', '<p class="c">電波のよい所で、もう一度ためしてください。</p>', ['開き直す', ['とじる', '']]).then((i) => { if (i === 0) window.pkFresh(); }); } });
export async function boot() {
  readU(); audio.vol(opt.bgm, opt.se); try {
    loading('ロボのパーツを集めています…', 0.05); V.boot(CV); let lostT = 0; V.R.onLost = (v) => { clearTimeout(lostT); if (!v) { loading(null); return; } loading('画面を 直しています…', 0.6); lostT = setTimeout(() => { loading(null); ask('画面が 止まりました', '<p class="c">もう一度 開くと 直ります。<br>持ち物は のこっています。</p>', ['開き直す']).then(() => location.reload()); }, 6000); }; await V.loadGlb('parts.glb', null, (k) => loading('ロボのパーツを集めています…', 0.05 + 0.6 * k)); loaded.parts = Promise.resolve(); loaded.parts.ok = true; loading('みがいています…', 0.7); await V.makeIcons(); loading('舞台を組み立てています…', 0.8); await need(V.stageFile(0)); loaded[V.stageFile(0)].ok = true; requestAnimationFrame((t) => { Game.last = t; requestAnimationFrame(loop); }); await title(); loading(null); Game.took = performance.now(); /* 開いてから題名の画面までの時間 */ tookSave(); setTimeout(warm, 350); if (navigator.standalone) navigator.storage?.persist?.().catch(() => {}); // ホーム画面から開いた時は、しまった物と記録が、iPad の都合で消されないように頼む（聞かれる画面は出ない）
  } catch (e) { console.error(e); window.pkFail(); throw e; }
}
export { $, $$, el, clamp, wait, num, pick, now, UI, HUD, FXL, TOP, store, opt, uPx, loading, needAll, loaded, icon, setT, setC, setV, partCls, bodyHtml, cutin, randRobo, cpuWho, CPU_NAMES, LV_T, MODE_T, HOW_T, Q };
window.PK = { Game, V, D, sim, In, Lab, title, practice, PR, prGo, Fight, sample, audio }; // 試験のための入口
window.ready = boot();
