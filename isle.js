// ============================================================
//  ポンコツ天下一  島（ログイン、広場、強化台、鑑定所、ガチャ、お店、ガレージ、エリア、ボス）
//   「島へ行く」を押した時に、はじめて読みこむ。練習だけなら読まない
// ============================================================
import * as V from './view.js';
import * as D from './data.js';
import * as L from './cloud.js';
import { C } from './cloud.js';
import { makeMatch, initState, step, E, H, BTN, FA, ent, MAXP, MAXM, MAXB, OB, BS, OI, IS, OF, bossItems, fieldItems, fightFrame } from './sim.js';
import { RoomHost, RoomGuest, HELP_CONNECT, STUN } from './net.js';
import { TURN } from './config.js';
import { audio } from './audio.js';
import { $, $$, el, esc, clamp, num, pick, now, UI, HUD, FXL, TOP, uPx, store, on, screen, toast, ask, loading, need, needAll, loaded, took, Game, setScene, In, padOn, sample, popText, say, cutin, icon, setT, Pad, Fight, Builder, partCard, partInfo, cleanParts, settings, title, cpuWho, result, mkPl, drawPl, Q, Lab, labText, buddySet, randRobo, CPU_NAMES, LV_T, MODE_T, newVer, copy } from './game.js';

const TAU = Math.PI * 2, RAD = Math.PI / 180, DT = 1 / 60, S6 = [0, 1, 2, 3, 4, 5], mix = (a, b, t) => a + (b - a) * t, ease = (t) => t * t * (3 - 2 * t), rand = (a, b) => a + Math.random() * (b - a), hyp = Math.hypot;
const play = (w, sec, go = () => {}) => new Promise((ok) => w.play(sec, go, ok)); // sec秒の動き。場面が変わったら、続きは動かない
const at = (r, a, ry, x, z) => { a *= RAD; ry *= RAD; return [Math.sin(a) * r + x * Math.cos(ry) + z * Math.sin(ry), Math.cos(a) * r - x * Math.sin(ry) + z * Math.cos(ry)]; }; // 広場の施設から見た位置 → 島の位置
const UPH = -1.22; // ハンマーを上げて待つ角度
const isle = () => (Game.scene instanceof Isle ? Game.scene : null), rar = (id) => D.PARTS[id].rar, col = (id) => D.RARITY[rar(id)].color, fail = (e) => { console.warn(e); toast(e && e.message && !e.code && !/PERMISSION|offline/i.test(e.message) ? e.message : L.errText(e)); };

// ---------- 自分とほかの人のロボ ----------
const okCol = (c, d) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : d);
export const myKeys = () => S6.map((s) => { const k = C.me.robo['s' + s]; return k && C.me.inv[k] ? k : null; });
export const myParts = () => cleanParts(myKeys().map((k) => (k ? [+C.me.inv[k].i, C.me.inv[k].p] : null))); // 空の所は段ボール。場所に合わないパーツも段ボールにする
export const myCol = () => [okCol(C.me.robo.a, '#ff8a3d'), okCol(C.me.robo.b, '#3fa7ff')];
export const lookOf = (r) => { r = r || {}; return { parts: cleanParts(S6.map((s) => (r['s' + s] ? [+r['s' + s].i, r['s' + s].p | 0] : null))), a: okCol(r.a, '#c99a63'), b: okCol(r.b, '#8a5a32') }; };
const lookNo = (r) => { const t = JSON.stringify(r || {}); let h = 7; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 9973; return h; }; // 姿が変わったら変わる番号
const titleName = (id) => (D.TITLES.find((t) => t.id === id) || D.TITLES[0]).name;

// ============================================================
//  ログイン
// ============================================================
let busy = false;
const fixed = (html, w = 720) => screen(`<div class="panel" style="left:50%;top:calc(12*var(--u) + var(--st));transform:translateX(-50%);width:min(calc(${w}*var(--u)),94vw)">${html}</div>`, 'dim'); // 上の方に出す（キーボードに隠れないように）
export async function login() {
  if (busy) return; busy = true; try {
    if (!C.ok()) { await ask('島は、まだ準備中です', '<p>島に行くには、Firebase（データを置く場所）の設定が必要です。<br>作った人は、説明書の ①「島のデータを置く所を作る」を見て、<b>config.js</b> に値を入れてください。</p><p style="margin-top:8px">いまは「練習」で遊べます。</p>'); return; }
    loading('島とつないでいます…', 0.2); await L.open(); loading(null); if (C.uid) await goIsland(); else form(store.get('who', '') ? 'in' : 'up');
  } catch (e) { loading(null); console.warn(e); await ask('つながりません', `<p class="c">${esc(L.errText(e))}</p>`); } finally { busy = false; }
}
// パスワードの箱。メールで直せない分、打ちまちがいに気づけるように「見る」を付ける
const passBox = (id, ac) => `<input type="password" id="${id}" autocomplete="${ac}" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="64" placeholder="8文字以上"><button class="tab" type="button" style="flex:none;width:5.2em" data-do="pweye">見る</button>`;
on('pweye', (_, b) => { const i = b.previousElementSibling, h = i.type === 'password'; i.type = h ? 'text' : 'password'; b.textContent = h ? 'かくす' : '見る'; });
// 合いかぎを出す箱
const keyBox = (k, t) => `<div class="panel paper finfo" style="margin-top:calc(14*var(--u))"><p class="c"><b>合いかぎ</b>（パスワードを忘れた時に使います）</p><p class="c nob" id="keyv" style="font-size:calc(38*var(--u));line-height:1.45;font-weight:900;letter-spacing:.04em">${esc(L.keyShow(k))}</p><p class="sm c">${t}</p></div>`;
function form(t, say = '') { // up=はじめて in=つづきから re=パスワードを忘れた
  const up = t === 'up', re = t === 're', row = (n, h) => `<div class="row" style="margin-top:calc(10*var(--u))"><b class="nob" style="flex:none;width:${re ? 8.4 : 5.6}em">${n}</b>${h}</div>`, note = say ? esc(say) : up ? 'ユーザー名は、そのまま<b>島での名前</b>になります。早い者勝ちで、あとから変えられません。<br>⚠ 本名は書かないでね。ほかのサービスと同じパスワードは使わないでね。' : re ? '合いかぎは、登録した時に出た12文字です。<br>わからない時は、島の管理者に聞いてね。' : '';
  fixed(`<button class="x" data-do="${re ? 'lgtab:in' : 'title'}">×</button>${re ? '<h2 class="c">パスワードを決め直す</h2>' : `<div class="tabs"><button class="tab ${up ? 'on' : ''}" data-do="lgtab:up">はじめて</button><button class="tab ${up ? '' : 'on'}" data-do="lgtab:in">つづきから</button></div>`}
  <form id="lgf" style="margin-top:calc(14*var(--u))">${row('ユーザー名', `<input type="text" id="lgu" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="10" value="${up ? '' : esc(store.get('who', ''))}" placeholder="${up ? '2〜10文字（ひらがなも漢字も使える）' : ''}">`)}${re ? row('合いかぎ', '<input type="text" id="lgk" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="20" placeholder="例　7K2M-9QXD-4RTA">') : ''}${row(re ? '新しいパスワード' : 'パスワード', passBox('lgp', up || re ? 'new-password' : 'current-password'))}
  <p class="sm" style="margin:calc(12*var(--u)) 0;min-height:calc(24*var(--u))" id="lge">${note}</p><div class="row"><button class="b o grow" type="submit">${up ? '島に住む' : re ? '決め直して 島へ' : '島へもどる'}</button>${up || re ? '' : '<button class="b" type="button" data-do="lgre">パスワードを忘れた</button>'}</div></form>`, 800);
  $('#lgf').addEventListener('submit', async (e) => {
    e.preventDefault(); if (busy) return; const n = $('#lgu').value.trim(), p = $('#lgp').value, er = $('#lge'); busy = true; er.className = 'sm'; er.textContent = '少し待ってね…'; document.activeElement && document.activeElement.blur();
    try { if (up) await L.signUp(n, p); else if (re) { await L.revive(n, $('#lgk').value, p); toast('パスワードを決め直しました'); } else await L.signIn(n, p); store.set('who', n); await goIsland(); } catch (x) { if ($('#lge')) { er.className = 'sm red'; er.textContent = L.errText(x); } else { loading(null); await ask('つながりません', `<p class="c">${esc(L.errText(x))}</p>`); form(t); } } finally { busy = false; }
  });
}
on('lgtab', (t) => form(t)); on('lgre', () => { const u = $('#lgu').value.trim(); if (u) store.set('who', u); form('re'); });

async function goIsland() {
  loading('島にむかっています…', 0.35); let r; try { r = await L.enter(); } catch (e) { loading(null); throw e; }
  if (r.full) { loading(null); const i = await ask(navigator.onLine === false ? '電波がとどきません' : '島が満員です', `<p class="wrap">${navigator.onLine === false ? 'つながる場所で、もう一度ためしてね。' : '同時に遊べるのは100人までです。\n少し待ってからもう一度ためすか、「練習」で遊んでね。'}</p>`, ['もう一度', ['練習で遊ぶ', 'y']]); if (i === 0) return goIsland(); on.acts.practice(); return; }
  if (r.banned) { loading(null); await ask('このアカウントは止められています', '<p class="wrap">島の決まりを守らなかったため、入れません。\n心当たりがない時は、島の管理者に聞いてください。</p>'); await L.signOut(); title(); return; }
  if (r.noMaster) { loading(null); if (!C.admin) { const i = await ask('島は、まだ準備中です', `<p class="wrap">管理者が「確率と値段の表」を入れるのを待っています。\n<b>あなたが管理者なら</b>、この番号をコピーして、Firebase の「admins」に登録してから「登録した」を押してね。</p><p class="c big" style="margin:10px 0">${esc(C.uid)}</p><div class="row ct" style="padding-bottom:calc(8*var(--u))"><button class="b bl" data-do="mynum">番号をコピー</button></div>`, ['登録した', ['とじる', '']], { w: 760 }); if (i === 0) return goIsland(); title(); return; } const i = await ask('管理者の準備', '<p>島で使う「確率と値段の表」を、データベースに入れます。</p>', ['入れる', 'やめる']); if (i === 0) { await L.A.setup(); return goIsland(); } title(); return; }
  if (r.old) { loading(null); await ask('新しい版が 出ています', '<p class="c">ページを 読み直すと、新しい版で 遊べます。</p>', ['読み直す']); location.reload(); return; }
  if (C.admin && C.master < D.TABLE_V && !Q.has('oldtable')) { // エリアやパーツを足して公開した後：管理者がはじめて来た時に、表を新しくする
    loading(null); const add = D.openAreas(D.TABLE_V).filter((n) => !D.openAreas().includes(n)).map((n) => D.AREAS[n].full).join('・'), pt = D.PART_LIST.filter((p) => (p.sp.tv || 1) > C.master).map((p) => p.name).join('・'), i = await ask(add ? '新しいエリアを 開きますか？' : '新しいパーツを 入れますか？', `<p class="c big"><b style="color:var(--org2)">${add || pt || '確率と値段の表'}</b></p><p class="wrap" style="margin-top:8px">データベースの「確率と値段の表」を、新しい物に入れ直します。\n入れるまでは、だれも 新しい${add ? 'エリアに 入れません' : 'パーツを もらえません'}。</p><p class="sm c" style="margin-top:6px">みんなの持ち物や ネジは、そのままです。</p>`, [add ? '開く' : '入れる', ['あとで', '']], { w: 760 });
    if (i === 0) { loading('表を入れています…', 0.6); await L.A.setup(); return goIsland(); }
  }
  if (r.needName) { // 登録の仕上げ：ユーザー名を、島での名前にする
    const n = L.typed(); if (!n) { loading(null); await L.signOut(); form('in', '登録の とちゅうでした。もう一度、ユーザー名とパスワードを入れてね。'); return; } let q; try { q = await L.setName(n); } catch (e) { loading(null); if (e.taken) await L.undo(); throw e; }
    loading(null); audio.se('win', 1); await ask('ようこそ、' + esc(n) + 'さん', `<p class="c">あなたは この島の</p><p class="c" style="font-size:calc(46*var(--u));line-height:1.3;font-weight:900;color:var(--org)">ポンコツ${q.no}号</p>${keyBox(q.key, 'この画面を 写真（スクリーンショット）にとっておいてね。<br>ほかの人には 見せないでね。メニューの「設定」でも見られます。')}`, ['島へ！'], { w: 720 }); return goIsland();
  }
  const land = async (veil) => { if (!veil) loading('島に着きました！', 1); await L.pickIsland().catch(() => null); loading(null); screen(''); const s = new Isle({ first: true }); setScene(s); if ((C.me.tu | 0) === 1) { for (let i = 0; i < 25 && !s.dead && !s.statues.length; i++) await new Promise((ok) => setTimeout(ok, 100)); if (!s.dead) s.gaze(); } if (veil) fade(veil, 0, 900); arrive(r.back).catch(fail); };
  if (!C.me.tu && !Object.keys(C.me.inv).length && !Q.has('nofirst')) { await needAll(['plaza'], 'ゴミ山に むかっています…'); loading(null); screen(''); setScene(new Wake(land)); return; } // はじめての人は、ゴミ山で目を覚ます
  if (!C.me.tu) L.tut(7).catch(() => {}); await needAll(['plaza'], '広場を組み立てています…'); await land();
}
const bye = async (h, t) => { await title(); L.signOut().catch(() => {}); ask(h, `<p class="c">${t}</p>`); }; // 島の外（題名の画面）へ出す。場面をかえてから、ログアウトする
const cutOff = () => bye('ログインが切れました', '別の iPad で パスワードを変えた時などに 切れます。<br>もう一度「島へ行く」から 入ってね。持ち物は 残っています。');
const fade = (d, to, ms) => new Promise((ok) => { const a = d.animate([{ opacity: to ? 0 : 1 }, { opacity: to ? 1 : 0 }], { duration: ms, fill: 'forwards' }); a.onfinish = () => { if (!to) d.remove(); ok(); }; });
// 島に着いた時のお知らせ（閉じていた間の強化の結果、ログインの日のごほうび、留守番ロボのかせぎ）
async function arrive(back) {
  const a = [], tu = C.me.tu | 0; if (back && back.id) { const n = esc(D.PARTS[back.id].name); a.push(back.k === 'up' ? (back.ok ? `前のつづき：<b>${n}</b> の強化は <b class="grn">成功！ +${back.to}</b>` : back.broke ? `前のつづき：<b>${n} +${back.from}</b> は <b class="red">こわれて、お墓に入りました</b>` : `前のつづき：<b>${n}</b> の強化は失敗。<b class="red">+0に戻りました</b>`) : `前のつづき：<b>${n}</b> を手に入れました！`); }
  for (const n of newArea()) a.push(`新しいエリア <b style="color:var(--org2)">${D.AREAS[n].full}</b> の門が 開いています！`); const ow = await oweBoss(back); if (ow) a.push(ow); const d = await L.daily().catch(() => 0), g = await L.takeGifts().catch(() => null); if (tu === 1 && FOUND) a.push(`ゴミ山で ひろった <span class="nj">+${FOUND}</span>`); FOUND = 0; if (d) a.push(`今日のごほうび <span class="nj">+${d}</span>`); if (g && g.n) a.push(`留守番ロボが ${g.c}回 遊んでもらった <span class="nj">+${g.n}</span>`); if (d) audio.se('coin', 1);
  for (let s = isle(); s && !s.dead && s.intro != null && tu === 1;) await new Promise((ok) => setTimeout(ok, 100)); if (a.length && isle()) await ask(tu === 1 ? '広場に ようこそ！' : 'おかえり！', `<div class="list">${a.map((t) => `<div class="li" style="min-height:calc(56*var(--u))">${t}</div>`).join('')}</div>`); if (isle()) isle().met = true; L.tidy([0, ...D.openAreas()]).catch(() => {}); L.matchLeft().then((m) => { if (m && m.d) toast(`前のランク戦のレート：${num(m.from)} → ${num(m.to)}`); }).catch(() => {});
}

// ============================================================
//  島の場面
// ============================================================
export const SPOT = { kyouka0: ['強化台', '強化する'], kyouka1: ['強化台', '強化する'], kyouka2: ['強化台', '強化する'], podium: ['今週の天下一', '近くで見る'], gacha: ['粗大ゴミガチャ', 'ガチャを引く'], kantei: ['鑑定所', '鑑定する'], shop: ['お店', 'パーツを売る'], arena: ['闘技場', '対戦する'], garage: ['ガレージ', 'ガレージに入る'], rank: ['順位板', '順位を見る'], grave: ['ガラクタの墓', 'お墓を見る'], hof: ['殿堂', '殿堂を見る'], boss: ['ボスの扉', 'ボスに挑む'] };
const HERE = { x: 0, z: -14, yaw: 0, d: 0 }; // 島に戻った時の場所
let LAND = null, NEXT = 0, FOUND = 0; // NEXT=ボスを倒して、これから開く門
export const unlocked = (n) => D.openAreas().includes(n) && (n === 1 || !!(C.me && C.me.pg['b' + (n - 1)]));
const newArea = () => { // 前は無かったエリアで、もう行ける所（1回だけ知らせる）
  const k = 'area_' + C.uid, now1 = D.openAreas().filter(unlocked), old = store.get(k, null) || D.openAreas(1), add = now1.filter((n) => !old.includes(n)); store.set(k, now1); return add;
};
export class Isle {
  constructor(o = {}) {
    this.o = o; const w = (this.w = V.islandWorld()); LAND = LAND || new V.Land(); const land = (this.land = LAND); land.attach(w); w.snd = (n, v, p) => audio.se(n, v, p); w.num = (x, y, z, t, c) => popText(w, x, y, z, t, c);
    this.zone = 0; this.acc = 0; this.t = 0; this.use = null; this.men = new Map(); this.bots = []; this.statues = []; this.near = null; this.scanT = 0; this.sent = { t: 0, d: 0, mv: false, v: 0, k: 5, u: 0, x: 0, z: 0, px: 0, pz: 0 }; this.pieces = [null, null, null]; this.show = [null, null, null]; this.mine = -1; this.offs = []; this.quiet = 0; this.dead = false; this.loot = []; this.fly = []; this.ready = 0; this.fallen = false; this.reT = 0; this.calls = []; this.sets = {}; this.podM = 'g'; this.podT = 25; this.meT = null; this.offShow = () => {}; this.met = !o.first; this.peek = null; this.gates = new Set();
    this.place(HERE.x, HERE.z, HERE.d); this.cam = new V.WalkCam(w, land, HERE.yaw); if (o.first && (C.me.tu | 0) === 1) { this.cam.to({ x: 3.6, y: 0.7, z: 11.4 }, { x: 0, y: 4.2, z: 18.6 }, 0.01); this.intro = 99; } else if (o.first) { this.cam.to({ x: 0, y: 6.2, z: -5.5 }, { x: 0, y: 5.6, z: 19 }, 0.01); this.intro = 2.6; }
    for (const n of D.openAreas()) this.gate(n); for (const i of [0, 1, 2]) land.screenKyo(i, null);
  }
  gaze() { this.cam.P.set(3.6, 0.7, 11.4); this.cam.L.set(0, 4.2, 18.6); this.cam.to({ x: -0.5, y: 1.1, z: 7.6 }, { x: 0, y: 5.1, z: 18.6 }, 4.8); this.intro = 5.8; this.w.later(0.9, () => { say('今週の\n天下一ロボ！', 'telop', 3800); audio.se('win', 0.7); }); } // はじめて広場に着いた時：巨大な1〜3位を見上げる
  gate(n) { // 開いている門の向こうを、先に読んでおく（NEXT=これから開く所を見せる門）
    this.gates.add(n); const open = () => unlocked(n) && n !== NEXT; if (this.land.has[n]) { this.land.setOpen(n, open()); return; } this.land.setOpen(n, false); if (unlocked(n)) { const f = D.AREAS[n].file; need(f).then(() => { loaded[f].ok = true; this.land.addArea(n); this.land.setOpen(n, open()); }).catch(() => setTimeout(() => { if (!this.dead) this.gate(n); }, 5000)); }
  }
  newTable() { // 遊んでいる間に、管理者が確率の表を新しくした
    if (C.master > D.TABLE_V) { toast('新しい版が 出ました。きりのいい所で、ページを 読み直してね', 6000); return; } const has = D.openAreas().filter((n) => !this.gates.has(n)); for (const n of has) this.gate(n); for (const n of has) toast(`新しいエリア「${D.AREAS[n].full}」が できました！`, 5000); if (has.length) { newArea(); audio.se('win', 0.8); }
  }
  place(x, z, yaw) { // 自分のロボを作り直して置く（着がえた時も使う）
    const c = myCol(), M = (this.M = makeMatch({ mode: 'explore', seed: (Math.random() * 1e9) | 0, pre: 0, floor: { r: 1e6, spawn: 0, steps: [] }, players: [{ parts: myParts(), spawn: [x, z, Math.round((yaw / TAU) * 4096) & 4095] }] })), S = (this.S = initState(M)), land = this.land, o = [0, 0];
    M.solid = (T, e) => { o[0] = T[e]; o[1] = T[e + 2]; const r = hyp(o[0], o[1]), n = r < 29.5 ? 0 : this.zone || V.areaAt(o[0], o[1]); let hit = land.push(o, 0.42, n); hit = V.boundIsle(o, land.open, this.zone) || hit; if (hit) { T[e] = o[0]; T[e + 2] = o[1]; } };
    M.wall = (q, R) => { const n = this.zone; if (!n) return false; let h = land.push(q, R, n); h = V.boundIsle(q, land.open, n) || h; const a = V.inA(n, q[0], q[1]); if (a[1] < 33) { const b = V.outA(n, a[0], 33); q[0] = b[0]; q[1] = b[1]; h = true; } return h; }; // 敵・敵の弾・落ちたパーツ。門の近くには来ない
    if (this.view) this.view.dispose(); this.view = new V.SimView(this.w, M, S, [{ name: C.name, a: c[0], b: c[1] }], { me: 0, ground: (X, Z) => land.floor(X, Z), hooks: this.hooks() }); this.look = lookNo(C.pub && C.pub.r);
  }
  get pos() { return this.view.r[0].root.position; }
  start() {
    this.hud = new Hud(this); this.guide = new Guide(this); this.pads(true); In.onLook = (x, y) => { this.quiet = 0; this.cam.look(x, y); }; In.press = (b) => { if (b === BTN.SWAP) this.act(); }; In.onTap = (x, y) => this.tap(x, y); audio.bgm('plaza'); C.on.me = () => { if (this.hud) this.hud.dirty = true; }; C.on.cap = () => toast('今日かせげるネジの上限（30,000）になりました'); C.on.conn = (v) => this.onConn(v); C.on.muted = (m) => { if (m && m.b) bye('島から出されました', '管理者によって止められました。'); }; C.on.out = cutOff; C.on.table = () => this.newTable(); if (!C.uid) cutOff();
    L.resetPresence(); this.enterZone(0, true); this.offShow = L.showOn((o) => this.seeShow(o)); newsGo(); this.raise().catch(console.warn); setTimeout(() => { if (!this.dead) checkTitles(); }, 4000); this.offs.push(() => this.offShow(), () => NW.off && NW.off(), stopC, L.inboxOn((m) => invited(this, m).catch(console.warn))); this.crowd().catch(() => {}); setTimeout(() => need('foes').then(() => { loaded.foes.ok = true; }).catch(() => {}), 1500);
    if (NEXT) this.openGate(NEXT).catch(console.warn); if (!this.o.first) oweBoss().then((t) => t && toast(t.replace(/<[^>]+>/g, '')));
  }
  stop() { this.dead = true; padOn(false); In.onLook = In.onTap = In.press = null; C.on.me = C.on.conn = C.on.muted = C.on.out = C.on.table = null; L.posLeave(); for (const f of this.offs) f(); if (this.mine >= 0) L.showSet(this.mine, null); for (const p of this.men.values()) this.lose(p); for (const b of [...this.bots, ...Object.values(this.sets).flat()]) this.lose(b); endP(); for (const p of this.pieces) if (p) p.dispose(); this.clearArea(); this.guide && this.guide.dispose(); this.hud && this.hud.dispose(); this.pad && this.pad.dispose(); this.view.dispose(); this.land.detach(); this.w.dispose(); FXL.replaceChildren(); const p = this.pos; if (!this.zone || this.out) { const o = this.out || [p.x, p.z, this.view.r[0].root.rotation.y]; HERE.x = o[0]; HERE.z = o[1]; HERE.d = o[2]; HERE.yaw = this.cam.yaw; } }
  pads(v) { if (this.pad) { this.pad.dispose(); this.pad = null; } if (v && !this.use) { this.pad = new Pad(this.M, 0); this.pad.calm = !this.zone; } padOn(!!v && !this.use); this.hud && this.hud.root.classList.toggle('hide', !!this.use); }
  onConn(v) { if (this.dead) return; if (v && this.cut) { this.cut = false; L.resetPresence(); this.enterZone(this.zone, true); toast('つながりました'); if (RM.p && RM.p.host && RM.p.kind !== 'rank') L.roomKeep(RM.p.code, RM.p.info()).catch(() => {}); } else if (!v && !this.resting) { this.cut = true; toast('通信が切れました。つなぎ直しています…'); } }
  enterZone(z, quiet) {
    this.zone = z; for (const p of this.men.values()) this.lose(p); this.men.clear(); L.presence(z); L.posJoin(z, (u, t) => this.hear(u, t)); this.sent.t = 0; this.sendPos(true); joinC(z); if (this.pad) this.pad.calm = !z; if (quiet) return; audio.bgm(z ? D.AREAS[z].key : 'plaza'); say(z ? D.AREAS[z].full : '広場', 'info', 1800); if (!z) this.heal(); this.onZone(z);
  }
  heal() { const S = this.S, e = ent(0); if (S[e + E.HP] < S[e + E.HPM] || S6.some((s) => S[e + E.SL + s] < 0 && this.M.inst[s])) { const p = this.pos; this.place(p.x, p.z, this.view.r[0].root.rotation.y); if (this.pad) this.pads(true); this.w.fx.stars(p.x, 1.2, p.z, 14, '#9bff8a', 3); this.w.snd('heal', 1); } }

  // ---------- 1コマ ----------
  update(dt) {
    { const p = this.pos, r = hyp(p.x, p.z), z = r > 31 ? V.areaAt(p.x, p.z) : r < 28.2 ? 0 : this.zone; if (z !== this.zone && !this.use && !this.fallen) this.enterZone(z); } // どのエリアにいるかは、壁の計算より先に決める
    const w = this.w, land = this.land, S = this.S, M = this.M, v = this.view, e = ent(0), calm = !this.zone, hold = this.zone && (this.use || !In.on || $('.dim', TOP)); this.t += dt; this.acc = hold ? 0 : Math.min(this.acc + dt, DT * 6); // エリアでは、画面を開いている間は敵も待つ
    if (In.tg && !S[ent(In.tg - 1) + E.LIVE]) In.tg = 0;
    while (this.acc >= DT) {
      this.acc -= DT; let q = [0, 0, 0]; if (!this.use && In.on && !this.resting) { const k = S[e + E.SL + 5]; q = sample(this.cam.yaw, k >= 0 && M.inst[k].def.sp.mirror); q[1] &= calm ? BTN.LEGS : ~BTN.SWAP; if (q[0] || q[1]) this.quiet = 0; } const ev = []; step(M, S, q, ev); v.tick(S, S, ev); if (this.zone) for (const x of ev) if (x.k === 'mobdie') this.fell(x);
    }
    v.frame(dt, clamp(this.acc / DT, 0, 1)); const p = this.pos; if (this.zone) this.frameArea(dt); else this.cam.aim = null;
    if (this.intro != null && (this.intro -= dt) <= 0) { this.intro = null; this.cam.free(1.7); } this.cam.frame(dt, p, v.st[0], this.zone); this.shade(v, p); const pk = this.peek; if (PF.wk) w.L.at(SKY.x, SKY.y, SKY.z); else if (pk) w.L.at(pk.x, 0, pk.z); else w.L.at(p.x, 0, p.z); if (pk) land.tick(dt, w.cam.position, pk.x, pk.z, pk.zone); else land.tick(dt, w.cam.position, p.x, p.z, this.zone);
    this.folk(dt); if ((this.scanT -= dt) <= 0) { this.scanT = 0.1; this.scan(); this.sendPos(); } this.hud.frame(dt); this.guide.frame(dt); if (this.pad) this.pad.frame(S, S); w.base(dt); this.quiet += dt; if (this.quiet > (RM.p ? 900 : 180) && !this.resting && !AD.run && !Q.has('norest')) this.rest(); if (this.calls.length && !this.use && !RM.p && !this.fallen && !$('.dim', TOP) && !$('.dim', UI)) invited(this, this.calls.shift()).catch(console.warn);
  }
  render() { this.w.render(); }
  rest() { // 3分さわらないと、通信を休む（同時に100人までなので、席をゆずる）
    this.resting = true; L.rest(true); const d = el('<div class="scr dim" style="z-index:7"><div class="panel mid c" style="width:calc(560*var(--u))"><h2>ひと休み中…</h2><p style="margin:12px 0">3分さわらなかったので、通信をお休みしています。</p><button class="b o xl w">もどる</button></div></div>'); TOP.append(d); $('.b', d).addEventListener('click', async () => { d.remove(); loading('島とつないでいます…', 0.4); const ok = await L.connect().catch(() => false); loading(null); this.resting = false; this.quiet = 0; if (!ok) { ask('島が満員です', '<p class="c">少し待ってから、もう一度ためしてね。</p>').then(() => title()); return; } L.resetPresence(); if (!this.dead) this.enterZone(this.zone, true); });
  }

  // ---------- 近くにある物を使う ----------
  scan() {
    const p = this.pos; let b = null, bd = 1; if (!this.use) { for (const k in this.land.spots) { const q = this.land.spots[k]; if (q.a !== this.zone) continue; const d = hyp(p.x - q.x, p.z - q.z) / q.r; if (d < bd) { bd = d; b = { t: 'spot', k: q.k, id: k }; } } for (const m of [...this.men.values(), ...this.bots]) { if (!m.wk) continue; const d = hyp(p.x - m.wk.x, p.z - m.wk.z) / 2.3; if (d < bd) { bd = d; b = { t: 'man', m, id: m.u }; } } b = this.scanArea(p, b, bd); }
    this.near = b; this.hud.near(b);
  }
  act() { const b = this.near; if (!b || this.use) return; audio.se('tap'); if (b.t === 'spot') { if (USE[b.k.replace(/\d$/, '')]) USE[b.k.replace(/\d$/, '')](this, b); } else if (b.t === 'man') USE.man(this, b.m); else if (USE[b.t]) USE[b.t](this, b); }
  tap(x, y) { let b = null, bd = 90 * uPx; const s = [0, 0, 0]; for (const m of [...this.men.values(), ...this.bots]) { if (!m.wk || !m.wk.vis) continue; const p = m.wk.rb.root.position; this.w.screen(p.x, p.y + 1, p.z, s); const d = hyp(s[0] - x, s[1] - y); if (s[2] && d < bd) { bd = d; b = m; } } if (b) { audio.se('tap'); USE.man(this, b); } else if (this.zone) this.tapArea(x, y); }
  // 施設を使い始める / やめる
  open(name, P, Lk, o = {}) { this.use = name; this.near = null; this.hud.near(null); this.pads(true); this.cam.to(P, Lk, o.sec || 0.75); this.cam.off = (o.off || 0) * uPx; if (o.at) this.stand(o.at[0], o.at[1], o.at[2]); this.hid = !!o.hideMe; this.view.r[0].root.visible = !this.hid; }
  close() { if (!this.use) return; this.use = null; screen(''); this.view.r[0].root.visible = true; this.view.r[0].mood = null; this.cam.free(); this.cam.off = 0; this.pads(true); this.quiet = 0; }
  stand(x, z, d) { const S = this.S, e = ent(0); S[e] = x; S[e + 2] = z; S[e + E.VX] = S[e + E.VZ] = S[e + E.KX] = S[e + E.KZ] = 0; S[e + E.DIR] = Math.round((d / TAU) * 4096) & 4095; this.view.jump(0); }

  // ---------- ほかの人 ----------
  sendPos(force) { // 受け手は、最後に届いた向きと速さで4秒先まで歩かせて見せる。その予想と本当の場所の差が大きくなった時と、止まった時だけ送る（1秒に4回まで）。人が多い所では、送れる数（s.k）を分け合い、残りが少ないほど大きな差だけを送って、受け取る量を1時間5MBまでにおさえる
    const S = this.S, e = ent(0), t = now(), s = this.sent, dt = Math.max(0.03, (t - s.u) / 1000), ax = S[e] - s.px, az = S[e + 2] - s.pz, iv = hyp(S[e + E.VX], S[e + E.VZ]), rv = hyp(ax, az) / dt, v = rv < iv * 0.6 ? rv : iv, mv = iv > 0.6 && v > 0.5; s.k = Math.min(5, s.k + Math.min(4, 9 / (this.men.size + 1)) * dt); s.u = t; s.px = S[e]; s.pz = S[e + 2]; const g = Math.min(4, (t - s.t) / 1000), er = hyp(S[e] - s.x - Math.sin(s.d) * s.v * g, S[e + 2] - s.z - Math.cos(s.d) * s.v * g), d = mv ? Math.atan2(ax, az) : (S[e + E.DIR] / 4096) * TAU, lim = s.k >= 3 ? 0.45 : s.k >= 1.5 ? 0.9 : s.k >= 0 ? 2 : s.k > -1.5 ? 3.5 : 1e9; if (!force && (t - s.t < 250 || !((s.mv && !mv) || er > lim || (!mv && s.look !== this.look)))) return;
    s.t = t; s.d = d; s.mv = mv; s.v = mv ? v : 0; s.x = S[e]; s.z = S[e + 2]; s.k = Math.max(-2, s.k - 1); s.look = this.look; L.posSend(`${Math.round(S[e] * 10)},${Math.round(S[e + 2] * 10)},${Math.round((((d % TAU) + TAU) % TAU) * 100)},${mv ? Math.round(v * 10) : 0},${this.look}`);
  }
  hear(u, t) {
    let p = this.men.get(u); if (t == null || (C.me && C.me.bl[u])) { if (p) { this.lose(p); this.men.delete(u); } return; } const a = String(t).split(',').map(Number); if (a.length < 5 || a.some((x) => !Number.isFinite(x)) || hyp(a[0], a[1]) > 1250) return; const q = [a[0] / 10, a[1] / 10, a[2] / 100, clamp(a[3] / 10, 0, 12)];
    if (!p) { p = { u, wk: null, q, k: a[4], pub: null, lbl: null }; this.men.set(u, p); this.dress(p); } else { p.q = q; if (p.wk) p.wk.set(...q); if (p.k !== a[4]) { p.k = a[4]; this.dress(p); } }
  }
  async dress(p) { const v = await L.profile(p.u).catch(() => null); if (!v || this.dead || this.men.get(p.u) !== p) return; p.pub = v; p.name = v.n; const k = lookOf(v.r), w0 = p.wk; if (w0) w0.dispose(); p.wk = new V.Walker(this.w, { ...k, c: '#8dff9a', x: w0 ? w0.x : p.q[0], z: w0 ? w0.z : p.q[1], d: p.q[2] }); p.wk.land = this.land; p.wk.zone = this.zone; p.wk.set(...p.q); this.tag(p, v.n, titleName(v.ti)); if (!w0) this.w.fx.smoke(p.q[0], 0.4, p.q[1], 6, '#ffffff', 0.5, 0.5, 0.6); }
  tag(p, n, sub) { if (p.lbl) p.lbl.remove(); p.lbl = el(`<div class="lbl"><span>${esc(n)}</span><small>${esc(sub)}</small></div>`); FXL.append(p.lbl); }
  lose(p) { if (p.wk) { p.wk.dispose(); p.wk = null; } if (p.lbl) { p.lbl.remove(); p.lbl = null; } p.st && p.st.root && p.st.root.remove(); }
  async crowd() { // 留守番ロボ（今いない人のロボ）を3〜6体、広場に歩かせる
    const [a, onl] = await Promise.all([L.people(30), L.whoNow()]); if (this.dead) return; const l = a.filter((q) => q.u !== C.uid && !onl[q.u] && !C.me.bl[q.u]).sort(() => Math.random() - 0.5).slice(0, 3 + ((Math.random() * 4) | 0));
    for (const q of l) { const t = Math.random() * TAU, r = rand(10, 22), b = { u: q.u, bot: true, pub: q, name: q.n, x: Math.sin(t) * r, z: Math.cos(t) * r, d: rand(0, TAU), wait: rand(0, 3), wk: null, lbl: null }; b.wk = new V.Walker(this.w, { ...lookOf(q.r), c: '#ffe28a', x: b.x, z: b.z, d: b.d }); b.wk.land = this.land; this.tag(b, q.n, '留守番ロボ'); this.bots.push(b); }
  }
  roam(b, dt) { const land = this.land, o = [b.x, b.z]; if (b.talk) { b.d = Math.atan2(this.pos.x - b.x, this.pos.z - b.z); b.wk.set(b.x, b.z, b.d, 0); return; } if ((b.wait -= dt) > 0) { b.wk.set(b.x, b.z, b.d, 0); return; } if (!b.go) { const t = Math.random() * TAU, r = rand(9.5, 24); b.go = [Math.sin(t) * r, Math.cos(t) * r]; b.stuck = 0; } const dx = b.go[0] - b.x, dz = b.go[1] - b.z, l = hyp(dx, dz); if (l < 0.4 || b.stuck > 1.2) { b.go = null; b.wait = rand(1.5, 6); return; } b.d = Math.atan2(dx, dz); const x0 = b.x, z0 = b.z; o[0] += (dx / l) * 1.9 * dt; o[1] += (dz / l) * 1.9 * dt; land.push(o, 0.45, 0); if (hyp(o[0], o[1]) > 25) b.stuck = 9; b.x = o[0]; b.z = o[1]; if (hyp(b.x - x0, b.z - z0) < 0.9 * dt) b.stuck += dt; b.wk.set(b.x, b.z, b.d, 1.9); }
  folk(dt) {
    if (PF.wk) tickP(dt, this.w.cam.position); if (this.meT) { const p = this.pos, s = [0, 0, 0]; this.w.screen(p.x, p.y + 2.2, p.z, s); this.meT.style.transform = `translate(${s[0].toFixed(1)}px,${s[1].toFixed(1)}px) translate(-50%,-100%)`; this.meT.style.display = s[2] && !this.use ? '' : 'none'; } if ((this.podT -= dt) <= 0) { if (!this.use && !this.zone && this.statues.length) this.flip(this.podM === 'g' ? 'b' : 'g'); else this.podT = 5; }
    const cp = this.w.cam.position, s = [0, 0, 0], seen = []; for (const b of this.bots) this.roam(b, dt); const all = [...this.men.values(), ...this.bots, ...this.statues];
    if (!this.zone) for (const b of this.statues) { // 像が、カメラと自分の間に入ったら透けさせる
      const q = b.wk, dx = this.pos.x - cp.x, dz = this.pos.z - cp.z, k = clamp(((q.x - cp.x) * dx + (q.z - cp.z) * dz) / (dx * dx + dz * dz || 1), 0, 1), to = !this.use && this.intro == null && hyp(cp.x + dx * k - q.x, cp.z + dz * k - q.z) < 2.5 ? 0 : 1; if (to !== b.fd) { b.fd = to ? Math.min(1, b.fd + dt * 4) : Math.max(0, b.fd - dt * 6); q.rb.fade(b.fd); }
    }
    for (const p of all) { if (!p.wk) continue; p.wk.tick(dt, cp); if (p.big && p.fd <= 0) p.wk.rb.root.visible = false; if (!p.lbl) continue; const q = p.wk.rb.root.position, far = p.big ? (p.i && !this.use ? 27 : 60) : 24; let ok = p.wk.vis && p.wk.d2 < far * far && (p.big ? cp.z < 15 && (!this.use || this.use === 'podium') : !this.use); if (ok) { if (p.big) this.w.screen(q.x, 0.1, q.z - 2.7, s); else this.w.screen(q.x, q.y + 2.15, q.z, s); ok = !!s[2] && !(p.big && seen.some((k) => Math.abs(k[0] - s[0]) < 230 * uPx && s[1] - k[1] < 24 * uPx && k[1] - s[1] < 96 * uPx)); if (ok && !p.big) seen.push([s[0], s[1]]); } if (ok !== p.lv) { p.lv = ok; p.lbl.style.display = ok ? '' : 'none'; } if (ok) p.lbl.style.transform = `translate(${s[0].toFixed(1)}px,${s[1].toFixed(1)}px) translate(-50%,${p.big ? 0 : -100}%)`; }
  }
  shade(v, p) { // 自分のロボが物のかげに入ったら、しま模様で見せる（足・胴・頭の3か所を、順番に調べる）
    const k = (this.xk = ((this.xk || 0) + 1) % 9), a = (this.xs = this.xs || [0, 0, 0]), rb = v.r[0]; if (!rb) return; if (this.use || this.intro != null) { rb.xray(false); a.fill(0); return; } if (k % 3) return; const i = k / 3; a[i] = this.land.hides(this.w.cam.position, p.x, p.y + [0.55, 1, 1.5][i], p.z) ? 1 : 0; const n = a[0] + a[1] + a[2]; if (n >= 2) rb.xray(true); else if (!n) rb.xray(false);
  }
  // ---------- ほかの人が強化台を使っている様子 ----------
  seeShow(o) {
    for (const i of [0, 1, 2]) { const q = o['k' + i], d = q && q.u !== C.uid && L.now() - q.t < 40000 && D.PARTS[+q.i] ? { u: q.u, n: String(q.n || '').slice(0, 10), id: +q.i, p: clamp(q.p | 0, 0, 30), rate: clamp(+q.r || 0, 0, 100) / 100, s: String(q.s || 'w') } : null, b = this.show[i]; this.show[i] = d; if (i === this.mine) continue;
      if (!d) { if (b) { this.land.screenKyo(i, null); this.put(i, 0); } continue; } this.land.screenKyo(i, { id: d.id, p: d.p, rate: d.rate, name: d.n, s: 'oxb'.includes(d.s) ? d.s : null });
      if (d.s === 'g') { this.put(i, d.id, d.p); let done; const res = new Promise((ok) => { done = ok; }); this['wait' + i] = done; setTimeout(() => done({ ok: false, off: true }), 9000); this.hammer(i, { rate: d.rate, res }).then((r) => { if (r && !r.off) this.after(i, r, d.id); }); } else if ('oxb'.includes(d.s) && b && b.s === 'g' && this['wait' + i]) { this['wait' + i]({ ok: d.s === 'o', broke: d.s === 'b', to: d.p }); this['wait' + i] = null; } else if (d.s === 'w') this.put(i, d.id, d.p); }
  }
  put(k, id, plus = 0) { const o = this.pieces[k]; if (o) o.dispose(); this.pieces[k] = null; if (!id) return null; const c = k === this.mine ? myCol() : ['#ff8a3d', '#3fa7ff'], q = (this.pieces[k] = new V.Piece(this.w, id, 0.82, { plus, a: c[0], b: c[1] })), t = this.land.kyo[k].top; q.id = id; q.root.position.set(t.x, t.y + q.h + 0.02, t.z); q.root.rotation.y = this.land.kyo[k].y; this.land.n['ham' + k].rotation.x = UPH; return q; }
  // ハンマーで3回たたく。成功率が低いほど、最後の1発の前を長くためる。o={rate, fast, res:結果の約束}
  async hammer(k, o) {
    const { w, land } = this, h = land.n['ham' + k], T = land.kyo[k].top, up = -1.42, f = o.fast ? 0.5 : 1; let r = null; o.res.then((x) => { r = x; }, () => { r = { off: true }; });
    for (let i = 0; i < 3; i++) {
      const last = i === 2, r0 = h.rotation.x; w.snd('heat', 0.5 + i * 0.2, { k: i, rate: o.rate }); await play(w, (last ? 0.5 : 0.36) * f, (t) => { h.rotation.x = mix(r0, up, ease(t)); });
      if (last) { const sec = (0.25 + (1 - o.rate) * 1.7) * f; w.snd('rise', 1, { sec }); const hot = (t) => { const pc = this.pieces[k]; h.rotation.x = up - 0.12 * t + rand(-0.012, 0.012) * (1 + t * 2); if (pc) pc.flash(0.12 + 0.3 * t * (0.6 + 0.4 * Math.sin(w.time * 40))); if (Math.random() < 0.5) { const a = Math.random() * TAU; w.fx.add(V.P.SPARK, T.x + Math.cos(a) * 1.4, T.y + rand(-0.6, 1.2), T.z + Math.sin(a) * 1.4, -Math.cos(a) * 3.4, rand(0, 1.4), -Math.sin(a) * 3.4, 0.1, 0.4, '#ffcf6a'); } }; await play(w, sec, hot); while (!r) await play(w, 0.12, () => hot(1)); }
      await play(w, 0.075, (t) => { h.rotation.x = mix(up, 0.12, t * t); }); const pc = this.pieces[k]; w.fx.flash(T.x, T.y + 0.5, T.z, last ? 1.5 : 0.8, '#fff0b0', 0.14); w.fx.sparks(T.x, T.y + 0.3, T.z, last ? 34 : 16, '#ffc84a', last ? 8 : 5, 5, 0.6, 0.12); w.mk.add(V.K.SHOCK, T.x, 0.46, T.z, last ? 2.6 : 1.5, '#ffd9a0', 0.35); w.shake(last ? 0.4 : 0.2); w.snd('hammer', last ? 1 : 0.7, { k: i }); if (pc) pc.flash(0); if (last) break; await play(w, 0.13 * f, (t) => { h.rotation.x = 0.12 - 0.1 * Math.sin(t * Math.PI); });
    } return r;
  }
  // 結果の瞬間
  async after(k, r, id) {
    const { w, land } = this, T = land.kyo[k].top, h = land.n['ham' + k], pc = this.pieces[k], me = k === this.mine, y = T.y + 0.5, rb = this.view.r[0], near = me || hyp(this.pos.x - T.x, this.pos.z - T.z) < 12; const back = () => play(w, 0.35, (t) => { h.rotation.x = mix(0.12, UPH, ease(t)); });
    if (r.ok) { const c = r.to >= 10 ? '#ffd23a' : r.to >= 7 ? '#ff9a3a' : col(id); w.fx.flash(T.x, y, T.z, 2.6, '#ffffff', 0.25); w.fx.stars(T.x, y, T.z, 16, '#ffe14a', 5); w.fx.sparks(T.x, y, T.z, 26, c, 7, 7, 0.8, 0.13); for (let i = 0; i < 3; i++) w.mk.add(V.K.SHOCK, T.x, 0.46 + i * 0.3, T.z, 2.4 + i, c, 0.55, { delay: i * 0.09 }); if (r.to >= 7) V.pillar(w, T.x, T.y, T.z, c, r.to >= 10 ? 3.2 : 1.8, r.to >= 10 ? 1.1 : 0.7, r.to >= 10 ? 30 : 12); if (pc) { pc.flash(1); if (r.to >= 10) pc.gold(1); } if (near) w.snd('upok', 1, { p: r.to }); if (me) rb.mood = 'win'; back(); await play(w, 0.75, (t) => { if (pc) { pc.flash(Math.max(0, 1 - t * 1.6)); pc.in.position.y = Math.sin(t * Math.PI) * 0.45; pc.in.rotation.y = t * TAU; } }); } else if (r.broke) { w.shake(0.6); w.fx.flash(T.x, y, T.z, 2.4, '#ff5a3a', 0.25); w.fx.chips(T.x, y, T.z, 40, ['#565c63', col(id), '#cfd8dd', '#ffd84d'], 7, 8, 0.14, 1.6); w.fx.smoke(T.x, y, T.z, 14, '#4e4a45', 0.7, 0.7, 1.4, 1.4); if (near) w.snd('upbreak', 1); this.put(k, 0); if (me) rb.mood = 'sad'; await play(w, 0.9); } else { w.fx.smoke(T.x, y, T.z, 10, '#8d8a86', 0.5, 0.5, 1.1, 1); if (near) w.snd('upng', 1); if (me) rb.mood = 'sad'; if (pc) pc.gold(0); back(); await play(w, 0.8, (t) => { if (pc) { pc.flash(0); pc.in.position.y = -0.03 * Math.sin(t * Math.PI); pc.in.rotation.z = Math.sin(t * 24) * 0.12 * (1 - t); } }); }
    return r;
  }
}

// ============================================================
//  広場の表示（ネジ、持ち物、近くの物のボタン）
// ============================================================
class Hud {
  constructor(s) {
    this.s = s; this.dirty = true; this.root = el(`<div class="ihud"><div class="ibar"><button class="hud-b b sq" data-do="imenu"><i class="mn"></i></button><div class="pill"><span class="nj" id="inj">0</span></div><div class="pill sm" id="ibag"></div></div><div class="pill home hide"><i></i><span></span></div><button class="hud-b b sq cbtn" data-do="talk"><svg viewBox="0 0 40 36"><path d="M4 4h32v21H19l-8 8v-8H4z" fill="#fff" stroke="#3a2417" stroke-width="3.4" stroke-linejoin="round"/><path d="M11 12h18M11 18h12" stroke="#ff7a1f" stroke-width="3.4" stroke-linecap="round"/></svg></button><div class="clog"></div><button class="hud-b b o xl iact hide" data-do="iact"></button></div>`); HUD.append(this.root); this.log = $('.clog', this.root); this.nj = $('#inj', this.root); this.bag = $('#ibag', this.root); this.btn = $('.iact', this.root); this.home = $('.home', this.root); this.arr = $('i', this.home); this.far = $('span', this.home); this.z = 0; this.shown = L.neji(); setT(this.nj, num(this.shown)); this.id = null;
  }
  frame(dt) {
    this.area(); const n = L.neji(); if (this.shown !== n) { const d = n - this.shown; this.shown = Math.abs(d) < 1.5 ? n : this.shown + d * Math.min(1, dt * 9); setT(this.nj, num(this.shown)); if (d > 0 && !this.up) { this.up = true; this.nj.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], 260); setTimeout(() => { this.up = false; }, 400); } }
    if (this.dirty) { this.dirty = false; const j = L.junks(); this.bag.innerHTML = `<span class="jk">${[0, 1, 2, 3, 4].map((i) => (j[i] ? `<i style="--c:${D.AREAS[j[i].a] ? D.AREAS[j[i].a].color : '#999'}">？</i>` : '<i class="n"></i>')).join('')}</span><span class="nob">パーツ ${L.items().length}</span>`; }
  }
  area() { // エリアにいる時：自分のHPと部位、広場への矢印
    const s = this.s, z = s.zone; if (z !== this.z) { this.z = z; if (!this.me) this.me = mkPl(this.root, 0, C.name, 'me'); this.me.d.classList.toggle('hide', !z); this.home.classList.toggle('hide', !z); } if (!z) return;
    drawPl(this.me, s.S, s.S, s.M); const p = s.pos, g = V.outA(z, 0, 27), dx = g[0] - p.x, dz = g[1] - p.z; this.arr.style.transform = `rotate(${(s.cam.yaw - Math.atan2(dx, dz)).toFixed(2)}rad)`; setT(this.far, `広場 ${Math.round(hyp(dx, dz))}m`);
  }
  near(b) { const z = this.s.zone, id = b ? b.t + (b.id || '') : null; if (id === this.id) return; this.id = id; const pad = this.s.pad, t = !b ? '' : b.t === 'spot' ? SPOT[b.k][1] : b.t === 'man' ? (b.m.bot ? '話しかける' : b.m.name + 'に話す') : b.label || ''; const wide = !!b && (!z || b.t === 'spot'); this.btn.classList.toggle('hide', !wide); this.btn.classList.toggle('ctr', !!z); if (wide) { this.btn.innerHTML = `<span>${esc(t)}${matchMedia('(pointer:fine)').matches ? '<small>E キー</small>' : ''}</span>`; this.btn.animate([{ transform: 'scale(.6)' }, { transform: 'scale(1.08)', offset: 0.7 }, { transform: 'none' }], 200); } if (pad) pad.near(b && !wide ? b.icon || 1 : 0, t); }
  line(q, tab) { const d = el(`<div><b>${tab === 'all' ? '[全体] ' : ''}${esc(q.n)}</b>${esc(q.m)}</div>`); this.log.append(d); while (this.log.children.length > 4) this.log.firstChild.remove(); setTimeout(() => { d.animate([{ opacity: 1 }, { opacity: 0 }], 400).onfinish = () => d.remove(); }, 14000); }
  dispose() { this.root.remove(); }
}
on('iact', () => { const s = isle(); if (s) s.act(); });
on('iclose', () => { const s = isle(); if (s) s.close(); });

// ============================================================
//  施設
// ============================================================
export const USE = {};
const side = (t, body, foot = '', w = 540) => screen(`<div class="panel iside" style="width:calc(${w}*var(--u))"><button class="x" data-do="iclose">×</button><div class="row sb"><h2>${t}</h2><span class="nj big" id="snj">${num(L.neji())}</span></div>${body}${foot}</div>`);
const inv = (f = () => true) => L.items().filter(f).sort((a, b) => rar(b.i) - rar(a.i) || b.p - a.p || a.i - b.i || (a.k < b.k ? -1 : 1));
const grid = (list, o) => `<div class="gridp scrl grow" id="sgrid">${list.map(o).join('') || '<p class="c sm" style="grid-column:1/-1;padding:30px 0">まだパーツがありません。<br>エリアで拾うか、鑑定やガチャで手に入れよう</p>'}</div>`;
const keepScroll = (fn) => { const g = $('#sgrid'), y = g ? g.scrollTop : 0; fn(); const h = $('#sgrid'); if (h) h.scrollTop = y; };

// ---------- 強化台 ----------
const F = { k: 0, key: null, run: false, last: 0 };
USE.kyouka = (s, b) => {
  let k = +b.k.slice(-1); if (s.show[k]) { const f = [0, 1, 2].find((i) => !s.show[i]); if (f == null) { toast('3台とも使用中。少し待ってね'); return; } if (f !== k) toast('となりの台があいています'); k = f; } const q = s.land.kyo[k], sp = s.land.spots['kyouka' + k], a = Math.atan2(q.x, q.z), nx = -Math.sin(a), nz = -Math.cos(a), sx = Math.cos(a), sz = -Math.sin(a);
  s.mine = k; F.k = k; F.run = false; F.last = 0; s.open('kyouka', { x: q.x + nx * 4.3 + sx * 3.1, y: 2.75, z: q.z + nz * 4.3 + sz * 3.1 }, { x: q.x - nx * 0.3, y: 2.12, z: q.z - nz * 0.3 }, { off: 285, at: [sp.x, sp.z, sp.d] }); if (!F.key || !L.items().some((x) => x.k === F.key && !x.late)) { const l = inv((x) => !x.late), r = myKeys(); F.key = l.length ? (l.find((x) => r.includes(x.k)) || l[0]).k : null; } pickF(F.key);
};
function pickF(key) { const s = isle(); if (!s || F.run) return; F.key = key; const it = key && C.me.inv[key]; if (it) { const r = D.upRate(it.p); s.put(F.k, +it.i, it.p); s.land.screenKyo(F.k, { id: +it.i, p: it.p, rate: r, name: C.name }); L.showSet(F.k, { i: +it.i, p: it.p, r: Math.round(r * 100), s: 'w' }); } else { s.put(F.k, 0); s.land.screenKyo(F.k, null); } keepScroll(drawF); }
function drawF() {
  const s = isle(); if (!s || s.use !== 'kyouka') return; const it = F.key && C.me.inv[F.key], r = myKeys(), list = inv((x) => !x.late), body = grid(list, (q) => partCard(q.i, q.p, { do: 'fpick:' + q.k, on: q.k === F.key, u: r.includes(q.k) ? '使用中' : '' })); let foot = '<p class="c" style="margin:16px 0">強化するパーツをえらんでね</p>';
  if (it) { const id = +it.i, p = it.p, R = D.RARITY[rar(id)], rate = D.upRate(p), cost = R.cost, ok = L.neji() >= cost && p < D.PLUS_MAX, long = R.breaks; foot = `<div class="panel paper finfo"><div class="row r${rar(id)}" style="gap:calc(12*var(--u))">${icon(id, 'ic fi')}<div class="grow"><div class="row" style="gap:8px"><span class="tag rar">${R.name}</span><b class="nob" style="overflow:hidden">${esc(D.PARTS[id].name)}</b></div><div class="row" style="font-size:calc(34*var(--u));line-height:1.15;font-weight:900">+${p}<span style="color:var(--org)">→</span>+${p + 1}</div></div><div class="c"><div class="xs">成功率</div><b style="font-size:calc(46*var(--u));line-height:1;color:${rate >= 0.7 ? '#23803c' : rate >= 0.4 ? '#c98200' : '#d2361c'}">${Math.round(rate * 100)}%</b></div></div>
    <div class="row sb sm" style="margin-top:6px"><span>失敗すると <b class="${rate < 1 ? 'red' : ''}">${rate >= 1 ? '（かならず成功）' : R.breaks ? 'こわれて消える' : '+0に戻る'}</b></span><span class="nob">売値 ${num(D.sellOf(id, p))}→<b class="grn">${num(D.sellOf(id, p + 1))}</b></span></div>${p === 6 ? `<div class="sm" style="color:#b34700"><b>つぎで新技！</b> ${D.TYPES[D.PARTS[id].type].plus7}</div>` : p === 9 ? '<div class="sm" style="color:#b38600"><b>つぎで金色に！</b> 島じゅうに名前が流れる</div>' : ''}</div>
    <button class="b ${long ? 'rd' : 'o'} xl w" ${long ? 'data-hold' : 'data-do'}="fhit" data-se="0" ${ok ? '' : 'disabled'}><i class="hl"></i><span>${p >= D.PLUS_MAX ? 'もう最高！' : F.last ? 'もう1回 たたく！' : 'たたく！'}<small>${L.neji() < cost ? `ネジが足りません（${cost}）` : `${num(cost)}ネジ${long ? '　長押しで挑戦' : ''}`}</small></span></button>`; }
  side('強化台', body, foot);
}
on('fpick', (k) => { audio.se('put'); pickF(k); });
async function hit() {
  const s = isle(); if (!s || F.run || s.use !== 'kyouka') return; const key = F.key, it = C.me.inv[key]; if (!it) return; const id = +it.i, p = it.p, rate = D.upRate(p); if (L.neji() < D.upCost(id)) return; F.run = true; screen(''); s.cam.off = 0; const k = F.k; s.land.screenKyo(k, { id, p, rate, name: C.name }); L.showSet(k, { i: id, p, r: Math.round(rate * 100), s: 'g' });
  let err = null; const res = L.upgrade(key).catch((e) => { err = e; return { off: true }; }), r = await s.hammer(k, { rate, fast: now() - F.last < 25000, res }); if (s.dead) return;
  if (r.off) { fail(err); s.land.n['ham' + k].rotation.x = UPH; F.run = false; s.cam.off = 285 * uPx; drawF(); return; } const st = r.ok ? 'o' : r.broke ? 'b' : 'x'; s.land.screenKyo(k, { id, p: r.broke ? p : r.to, rate, name: C.name, s: st }); L.showSet(k, { i: id, p: r.broke ? p : r.to, r: Math.round(rate * 100), s: st });
  if (r.ok) say(`成功！ +${r.to}`, 'go', 1500); else if (r.broke) say('こわれた…', 'warn', 1700); else say(p ? '失敗… +0に戻った' : '失敗…', 'lose', 1500); await s.after(k, r, id); if (s.dead) return; s.view.r[0].mood = null; F.last = now(); F.run = false; if (r.ok && r.to === 7) cutin(`新技！ ${D.TYPES[D.PARTS[id].type].plus7}`);
  if (r.ok) { const pc = s.pieces[k]; if (pc && r.to >= 7 && r.to < 10) w7(s, k); } if (r.broke) { await ask('ガラクタの墓に入りました', `<div class="tomb">${icon(id, 'ic')}<p>${esc(C.name)}の<br><b>${esc(D.PARTS[id].name)} +${p}</b><br>ここに眠る</p></div>`, ['ありがとう…']); if (s.dead) return; F.key = null; const l = inv((x) => !x.late); F.key = l.length ? l[0].k : null; } if (s.use !== 'kyouka') return; s.cam.off = 285 * uPx; pickF(F.key); s.guide.up(r);
}
const w7 = (s, k) => { const T = s.land.kyo[k].top; s.w.fx.sparks(T.x, T.y + 0.6, T.z, 30, '#ff9a3a', 5, 6, 1, 0.1); };
on('fhit', () => hit());
const closeF = (s) => { if (s.mine >= 0) { L.showSet(s.mine, null); s.put(s.mine, 0); s.land.screenKyo(s.mine, null); s.land.n['ham' + s.mine].rotation.x = 0; s.mine = -1; } };
const close0 = Isle.prototype.close; Isle.prototype.close = function () { if (F.run || G2.run || K.run) return; if (this.use === 'kyouka') closeF(this); if (this.use === 'kantei') endK(this); if (this.use === 'gacha') endG(this); close0.call(this); };
// 長押しのボタン（激レアと伝説の強化）
let hold = null; const endHold = () => { if (!hold) return; clearTimeout(hold.t); hold.b.classList.remove('holding'); hold = null; audio.se('holdend'); };
addEventListener('pointerdown', (e) => { const b = e.target.closest && e.target.closest('[data-hold]'); if (!b || b.disabled) return; endHold(); b.classList.add('holding'); audio.se('hold', 1); hold = { b, id: e.pointerId, t: setTimeout(() => { const n = b.dataset.hold; endHold(); on.acts[n] && on.acts[n](); }, 1150) }; }); for (const k of ['pointerup', 'pointercancel', 'blur']) addEventListener(k, endHold);

// ---------- 鑑定所 ----------
const K = { run: false, pc: null, cv: null, res: null };
const DESK = at(21.5, -72, 108, 0, 0.62), DCAM = at(21.5, -72, 108, 0, 4.15), DFAR = at(21.5, -72, 108, 0.5, 6.6), camK = (s, close, sec) => (close ? s.cam.to({ x: DCAM[0], y: 2.02, z: DCAM[1] }, { x: DESK[0], y: 1.62, z: DESK[1] }, sec) : s.cam.to({ x: DFAR[0], y: 2.5, z: DFAR[1] }, { x: DESK[0], y: 2.05, z: DESK[1] }, sec));
USE.kantei = (s) => { const q = s.land.spots.kantei; K.run = false; s.open('kantei', { x: DFAR[0], y: 2.5, z: DFAR[1] }, { x: DESK[0], y: 2.05, z: DESK[1] }, { off: 270, hideMe: true, at: [q.x, q.z, q.d] }); drawK(); };
const endK = () => { if (K.pc) { K.pc.dispose(); K.pc = null; } if (K.cv) { K.cv.remove(); K.cv = null; } };
const odds = (t) => `<div class="odds">${D.RARITY.map((r, i) => `<span class="r${i}"><i class="tag rar">${r.name}</i>${D.RATE_TEXT[t][i]}</span>`).join('')}</div>`;
function drawK(r) {
  const j = L.junks(), first = C.me && !C.me.pg.ap1; side('鑑定所', `<p class="sm" style="margin:6px 0">正体不明のガラクタをこすって、汚れを落とそう。</p>${r ? `<div class="panel paper finfo" style="margin:0 0 10px">${partInfo(r.id)}</div>${wearBtn(r)}` : ''}<div class="list scrl grow" id="sgrid">${j.map((q) => `<button class="li" data-do="kgo:${q.j}" ${L.neji() < 20 ? 'disabled' : ''}>${icon('fx_junk' + (+q.j[1] % 3), 'ic li-ic')}<div class="grow"><b>正体不明のガラクタ</b><div class="xs">${esc(D.AREAS[q.a].name)}エリアで拾った${q.late ? '（とどけ中…）' : ''}</div></div><span class="nj">${D.COST.ap}</span></button>`).join('') || '<p class="c" style="padding:34px 10px">ガラクタを持っていません。<br>門の向こうのエリアで拾ってこよう！<br><span class="xs">一度に5個まで持てます</span></p>'}</div>`, `<div class="panel paper finfo"><div class="xs">出る確率（拾ったエリアのパーツが出ます）</div>${odds('ap')}${first ? '<div class="sm" style="color:#b34700"><b>はじめての鑑定は、かならずレア！</b></div>' : ''}</div>`);
}
on('kgo', async (j) => {
  const s = isle(); if (!s || K.run || s.use !== 'kantei') return; K.run = true; endK(); screen(''); s.cam.off = 0; camK(s, true, 0.5); const w = s.w; w.snd('put', 1); let err = null; const p = L.appraise(j).catch((e) => { err = e; return null; }); await play(w, 0.62); if (s.dead) return; const o = [0, 0, 0]; w.screen(DESK[0], 1.72, DESK[1], o);
  const done = scrub(o[0], o[1], 400 * uPx, (x, y) => { w.snd('scrub', 0.7); if (Math.random() < 0.4) w.fx.smoke(DESK[0] + rand(-0.4, 0.4), 1.7 + rand(-0.4, 0.4), DESK[1] + rand(-0.2, 0.4), 1, '#8a6a48', 0.2, 0.25, 0.6, 0.5); }); const r = await p; if (s.dead) return;
  if (!r) { endK(); fail(err); K.run = false; if (s.use) { s.cam.off = 270 * uPx; camK(s, false, 0.5); drawK(); } return; }
  const pc = (K.pc = new V.Piece(w, r.id, 1.15, { a: myCol()[0], b: myCol()[1] })); pc.root.position.set(DESK[0], 1.72, DESK[1]); pc.tint('#8d8078'); const spin = () => { if (K.pc !== pc) return; pc.in.rotation.y += 0.012; w.later(0.016, spin); }; pc.in.rotation.y = 0.4 + 108 * RAD; spin(); await done; if (s.dead) return; pc.tint('#ffffff'); await reveal(s, r.id, DESK[0], 1.72, DESK[1], pc); if (s.dead) return; K.run = false; if (!s.use) return; s.cam.off = 270 * uPx; camK(s, false, 0.7); K.res = r; drawK(r);
});
// 指でこすって汚れを落とす。ほとんど落ちたら終わり
function scrub(cx, cy, size, rub) {
  return new Promise((ok) => {
    const N = 384, cv = (K.cv = el('<canvas class="scrub"></canvas>')), g = cv.getContext('2d'); cv.width = cv.height = N; cv.style.cssText = `left:${cx - size / 2}px;top:${cy - size / 2}px;width:${size}px;height:${size}px`; UI.append(cv); const tip = el(`<div class="say info" style="top:${Math.max(60, cy - size / 2 - 34 * uPx)}px;left:${cx}px">指でゴシゴシこすろう！</div>`); UI.append(tip);
    const R = (a) => N * (0.4 + 0.045 * Math.sin(a * 3 + 1) + 0.03 * Math.sin(a * 7)); g.beginPath(); for (let i = 0; i <= 60; i++) { const a = (i / 60) * TAU, r = R(a); g.lineTo(N / 2 + Math.cos(a) * r, N / 2 + Math.sin(a) * r); } g.fillStyle = '#6e4c2c'; g.fill(); g.globalCompositeOperation = 'source-atop'; for (let y = 0; y < N; y += 60) V.cellTo(g, 'dirt', y % 120 ? -60 : 0, y, N * 1.3, 66, 0.8); for (let i = 0; i < 46; i++) { const a = Math.random() * TAU, d = Math.random() * N * 0.42, r = rand(8, 38); g.fillStyle = ['rgba(52,33,18,.55)', 'rgba(140,104,66,.5)', 'rgba(96,110,60,.4)'][i % 3]; g.beginPath(); g.ellipse(N / 2 + Math.cos(a) * d, N / 2 + Math.sin(a) * d, r, r * rand(0.5, 1), a, 0, TAU); g.fill(); } g.fillStyle = 'rgba(255,240,210,.5)'; g.font = `900 ${N * 0.34}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('？', N / 2, N / 2 + 8);
    g.globalCompositeOperation = 'destination-out'; g.lineCap = 'round'; const B = N * 0.19, cell = new Set(), all = []; for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) { const X = ((x + 0.5) / 14) * N, Y = ((y + 0.5) / 14) * N; if (hyp(X - N / 2, Y - N / 2) < N * 0.38) all.push([X, Y, x + y * 14]); } let last = null, fin = false, tick = 0;
    const move = (e) => { if (fin || (e.type === 'pointermove' && e.pointerType === 'mouse' && !e.buttons)) return; const r = cv.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * N, y = ((e.clientY - r.top) / r.height) * N, a = last || [x, y]; g.lineWidth = B; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(x + 0.1, y); g.stroke(); last = [x, y]; for (const c of all) if (!cell.has(c[2]) && hyp(c[0] - x, c[1] - y) < B * 0.62) cell.add(c[2]); if (++tick % 4 === 0) rub(e.clientX, e.clientY); if (tick === 6) tip.remove(); if (cell.size > all.length * 0.74) { fin = true; tip.remove(); cv.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.25)' }], 260).onfinish = () => { cv.style.visibility = 'hidden'; ok(); }; } }; // 指を置いたままの絵を消すと、次の「押した」が消える事があるので、かくすだけにする（消すのは endK と screen）
    cv.addEventListener('pointerdown', (e) => { last = null; try { cv.setPointerCapture(e.pointerId); } catch { /* なくても動く */ } move(e); }); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', () => { last = null; });
  });
}
// 出てきた物を見せる（鑑定とガチャで共通）。レア度が高いほど派手に
async function reveal(s, id, x, y, z, pc) {
  const w = s.w, r = rar(id), c = col(id), q = D.PARTS[id]; w.snd('reveal', 1, { r }); w.fx.flash(x, y, z, 1.4 + r * 0.7, '#ffffff', 0.22); w.fx.stars(x, y, z, 6 + r * 8, r ? c : '#ffe14a', 3 + r); w.fx.add(V.P.RING, x, y, z, 0, 0, 0, 0.8, 0.5, c, 0, 2 + r); if (r >= 2) { w.shake(0.35); V.pillar(w, x, 0, z, c, r === 3 ? 4 : 2.2, r === 3 ? 1.5 : 0.9, r === 3 ? 40 : 16); w.later(0.35, () => w.fx.sparks(x, y, z, 40, c, 9, 8, 1.1, 0.15)); }
  const d = el(`<div class="got r${r}"><span class="tag rar">${D.RARITY[r].name}</span><b>${esc(q.name)}</b><small>${D.KIND_NAMES[q.kind]}　${esc(q.desc)}</small></div>`); FXL.append(d); d.animate([{ transform: 'translateX(-50%) scale(.3)', opacity: 0 }, { transform: 'translateX(-50%) scale(1.12)', opacity: 1, offset: 0.6 }, { transform: 'translateX(-50%)' }], 340); if (r === 3) { say('伝説！！', 'go', 2200); navigator.vibrate && navigator.vibrate([60, 40, 160]); } else if (r === 2) say('激レア！', 'ult', 1500);
  await play(w, 0.45, (t) => { if (pc) pc.in.scale.setScalar(1 + Math.sin(t * Math.PI) * 0.35); }); await play(w, r === 3 ? 2.6 : r === 2 ? 1.6 : 0.9); d.animate([{ opacity: 1 }, { opacity: 0 }], 250).onfinish = () => d.remove();
}

// 手に入れた物を、その場でロボに付ける
const slotOf = (id) => { const k = D.PARTS[id].kind, r = myKeys(), v = (s) => { const it = C.me.inv[r[s]]; return D.growOf(+it.i, it.p) + rar(+it.i) * 0.01; }; return k !== D.K_ARM ? k : !r[2] ? 2 : !r[3] ? 3 : v(3) < v(2) ? 3 : 2; };
const wearBtn = (r) => (!r || !r.key || !C.me.inv[r.key] ? '' : myKeys().includes(r.key) ? '<p class="c grn" style="margin:0 0 8px"><b>ロボに 付けた！</b></p>' : `<button class="b gr w" style="margin:0 0 calc(10*var(--u))" data-do="wear:${r.key}"><span>ロボに 付ける<small>${D.SLOT_NAMES[slotOf(+C.me.inv[r.key].i)]}に つきます</small></span></button>`);
on('wear', async (key) => {
  const s = isle(), it = C.me.inv[key]; if (!s || !it || K.run || G2.run) return; const rb = myKeys(), sl = slotOf(+it.i); rb[sl] = key; const bd = C.me.robo.bd; try { await L.saveRobo(rb, myCol(), bd && rb.includes(bd) ? bd : rb.find((k) => k) || null); } catch (e) { fail(e); return; } if (s.dead) return;
  const S = s.S, e = ent(0); s.place(S[e], S[e + 2], (S[e + E.DIR] / 4096) * TAU); s.view.r[0].root.visible = !s.hid; s.w.snd('attach', 1); if (!s.use) toast(`${D.PARTS[+it.i].name}を 付けた！`); if (s.use === 'gacha') drawG(); else if (s.use === 'kantei') drawK(K.res);
});

// ---------- 粗大ゴミガチャ ----------
const G2 = { run: false, pc: null, res: null }, TRUCK = [22.5, -39, -25], GCAM = at(...TRUCK, 2.5, -12.2), GPUT = at(...TRUCK, 0, -4.6);
USE.gacha = (s) => { const q = s.land.spots.gacha; G2.run = false; G2.res = null; s.open('gacha', { x: GCAM[0], y: 2.9, z: GCAM[1] }, { x: GPUT[0], y: 2.05, z: GPUT[1] }, { off: 270, hideMe: true, at: [q.x, q.z, q.d] }); drawG(); };
const endG = () => { if (G2.pc) { G2.pc.dispose(); G2.pc = null; } };
function drawG() {
  const free = L.freeGacha(), left = D.PITY - (C.me.py || 0), ok = free || L.neji() >= D.COST.ga, r = G2.res; side('粗大ゴミガチャ', `<p class="sm" style="margin:6px 0">ゴミ収集車が、変なパーツをドサッと落とす！</p>${r ? `<div class="panel paper finfo" style="margin:0 0 8px">${partInfo(r.id)}</div>${wearBtn(r)}` : ''}<div class="scrl grow" id="sgrid"><div class="panel paper finfo"><div class="xs">出る確率</div>${odds('ga')}<table class="st" style="margin-top:4px"><tr><td>普通</td><td>変なパーツだけ</td></tr><tr><td>レア</td><td>変なパーツ25%・エリアのパーツ10%</td></tr><tr><td>激レア・伝説</td><td>変なパーツとエリアのパーツ</td></tr></table><div class="xs">ボスのパーツは出ません。お金（課金）は使いません。</div></div></div>`, `<div class="c" style="margin:8px 0">激レア以上が <b class="big" style="color:#c8207a">あと${left}回以内</b> に必ず出る<div class="pity"><i style="width:${((D.PITY - left) / D.PITY) * 100}%"></i></div></div><button class="b ${free ? 'gr' : 'o'} xl w" data-do="ggo" ${ok ? '' : 'disabled'}><span>${free ? '今日は無料で引く！' : 'レバーを引く'}<small>${free ? '1日1回' : ok ? `${D.COST.ga}ネジ` : `ネジが足りません（${D.COST.ga}）`}</small></span></button>`);
}
on('ggo', async () => {
  const s = isle(); if (!s || G2.run || s.use !== 'gacha') return; G2.run = true; endG(); screen(''); s.cam.off = 0; const w = s.w, n = s.land.n, lv = n.lever, bed = n.bed; let err = null; const p = L.gacha().catch((e) => { err = e; return null; }); w.snd('lever', 1);
  await play(w, 0.28, (t) => { lv.rotation.x = -1.05 * ease(t); }); w.snd('dump', 1); play(w, 0.5, (t) => { lv.rotation.x = -1.05 * (1 - ease(t)); }); await play(w, 0.95, (t) => { bed.rotation.x = -0.6 * ease(t) + Math.sin(t * 50) * 0.008; if (Math.random() < 0.3) w.fx.smoke(...at2(0, 2.2, -3.4), 1, '#cfc0a4', 0.8, 0.5, 0.8); }); const r = await p; if (s.dead) return;
  const down = () => play(w, 0.8, (t) => { bed.rotation.x = -0.6 * (1 - ease(t)); }); if (!r) { fail(err); down(); G2.run = false; if (s.use) { s.cam.off = 270 * uPx; drawG(); } return; }
  const R = rar(r.id), c = col(r.id), A = at2(0, 2.6, -2.5), jk = new V.Piece(w, 'fx_junk' + ((Math.random() * 3) | 0), 1.75), sp = [rand(-3, 3), rand(-4, 4), rand(-3, 3)]; for (let i = 0; i < 7; i++) w.later(i * 0.05, () => w.fx.chips(A[0], A[1], A[2], 5, ['#8a7a60', '#9aa3aa', '#c99a63', '#e4472f'], 3, 2, 0.2, 1.3)); w.snd('fall', 0.7);
  await play(w, 0.52, (t) => { jk.root.position.set(mix(A[0], GPUT[0], t), mix(A[1], 0.75, t * t) + Math.sin(t * Math.PI) * 0.5, mix(A[2], GPUT[1], t)); jk.in.rotation.set(sp[0] * (1 - t), sp[1] * (1 - t), sp[2] * (1 - t)); }); w.shake(0.75); w.snd('thud', 1); w.fx.smoke(GPUT[0], 0.2, GPUT[1], 16, '#d9c8a8', 1.2, 0.8, 1.1, 0.8); w.mk.add(V.K.CRACK, GPUT[0], 0.05, GPUT[1], 1.8, '#000', 3); w.mk.add(V.K.SHOCK, GPUT[0], 0.07, GPUT[1], 3, '#ffe2a8', 0.45); down();
  // 中から光がもれる。白→レア度の色へ。色が変わるほど期待できる
  let open = false; const tap = () => { open = true; }; addEventListener('pointerdown', tap); const steps = R + 1; for (let i = 0; i < steps && !s.dead; i++) { const cc = D.RARITY[i].color; w.snd('glint', 0.8, { r: i }); await play(w, 0.5, (t) => { jk.in.rotation.z = Math.sin(t * 44) * 0.07 * (1 + i); jk.in.scale.setScalar(1 + Math.sin(t * Math.PI) * 0.06 * (i + 1)); jk.flash(0.1 + 0.18 * i * Math.sin(t * Math.PI)); const a = Math.random() * TAU; w.fx.add(V.P.SPARK, GPUT[0], 0.8, GPUT[1], Math.cos(a) * 6, rand(2, 6), Math.sin(a) * 6, 0.14 + i * 0.04, 0.5, i ? cc : '#ffffff'); }); if (open && i < steps - 1) i = steps - 2; } removeEventListener('pointerdown', tap); if (s.dead) return;
  jk.dispose(); w.fx.chips(GPUT[0], 0.9, GPUT[1], 24, ['#8a7a60', '#9aa3aa', '#c99a63'], 6, 7, 0.16, 1.4); const pc = (G2.pc = new V.Piece(w, r.id, 1.5, { a: myCol()[0], b: myCol()[1] })); pc.root.position.set(GPUT[0], 1.5, GPUT[1]); pc.in.rotation.y = TRUCK[2] * RAD + Math.PI - 0.5; const spin = () => { if (G2.pc !== pc) return; pc.in.rotation.y += 0.014; pc.in.position.y = Math.sin(w.time * 2) * 0.06; w.later(0.016, spin); }; spin(); await reveal(s, r.id, GPUT[0], 1.5, GPUT[1], pc); if (s.dead) return; G2.run = false; G2.res = r; if (!s.use) return; s.cam.off = 270 * uPx; drawG();
});
const at2 = (x, y, z) => { const q = at(...TRUCK, x, z); return [q[0], y, q[1]]; };

// ---------- お店 ----------
const M2 = { sel: new Set(), run: false }, SCAM = at(21.5, 72, 252, 1.2, 7.8), SLOOK = at(21.5, 72, 252, 0, 0);
USE.shop = (s) => { const q = s.land.spots.shop; M2.sel.clear(); M2.run = false; s.open('shop', { x: SCAM[0], y: 2.9, z: SCAM[1] }, { x: SLOOK[0], y: 2.25, z: SLOOK[1] }, { off: 290, at: [q.x, q.z, q.d] }); drawM(); };
function drawM() {
  const r = myKeys(), l = inv((x) => !x.late); for (const k of [...M2.sel]) if (!C.me.inv[k]) M2.sel.delete(k); const a = l.filter((q) => M2.sel.has(q.k)), sum = a.reduce((t, q) => t + D.sellOf(q.i, q.p), 0), easy = l.filter((q) => rar(q.i) === 0 && q.p === 0 && !r.includes(q.k));
  keepScroll(() => side('お店', `<p class="sm" style="margin:6px 0">いらないパーツを、ネジに換えよう。</p>${grid(l, (q) => partCard(q.i, q.p, { do: 'mpick:' + q.k, on: M2.sel.has(q.k), cls: r.includes(q.k) ? 'lock' : '', u: r.includes(q.k) ? '使用中' : num(D.sellOf(q.i, q.p)) }))}`, `<div class="row" style="margin:10px 0"><button class="b" style="min-height:calc(60*var(--u))" data-do="measy" ${easy.length ? '' : 'disabled'}>普通の+0を<br>全部えらぶ</button><div class="grow r"><div class="xs">${a.length}個で</div><span class="nj" style="font-size:calc(32*var(--u))">${num(sum)}</span></div></div><button class="b o xl w" data-do="msell" ${a.length && !M2.run ? '' : 'disabled'}>売る</button>`, 560));
}
on('mpick', (k) => { if (M2.run) return; if (myKeys().includes(k)) { toast('ロボに付けているパーツは売れません'); return; } if (!M2.sel.delete(k)) M2.sel.add(k); drawM(); });
on('measy', () => { const r = myKeys(); for (const q of inv((x) => !x.late)) if (rar(q.i) === 0 && q.p === 0 && !r.includes(q.k)) M2.sel.add(q.k); drawM(); });
on('msell', async () => {
  const s = isle(); if (!s || M2.run || !M2.sel.size) return; const a = [...M2.sel].map((k) => ({ k, i: +C.me.inv[k].i, p: C.me.inv[k].p })), big = a.filter((q) => q.p >= 7 || rar(q.i) >= 2); if (big.length && (await ask('本当に売りますか？', `<p class="c">売ると、もう戻せません。</p><div class="row ct wr" style="margin-top:10px">${big.slice(0, 8).map((q) => partCard(q.i, q.p)).join('')}</div>`, ['やめる', ['売る', 'rd']])) !== 1) return;
  M2.run = true; drawM(); let t = 0; for (const q of a) { try { t += await L.sell(q.k); M2.sel.delete(q.k); s.w.snd('coin', 0.7); } catch (e) { fail(e); break; } } M2.run = false; if (t) { toast(`${num(t)}ネジになりました`); s.w.fx.stars(SLOOK[0], 1.8, SLOOK[1], 14, '#ffd84a', 4); } if (s.use === 'shop') drawM();
});

// ---------- ガラクタの墓 ----------
USE.grave = async (s) => {
  const q = s.land.spots.grave, c = at(21, -144, 36, 2.2, 9.6), l = at(21, -144, 36, 0, 0.4), g = at(21, -144, 36, -3.4, 5.2); s.open('grave', { x: c[0], y: 4.4, z: c[1] }, { x: l[0], y: 1.05, z: l[1] }, { off: 280, at: [g[0], g[1], q.d] }); const draw = (h) => side('ガラクタの墓', `<p class="sm" style="margin:6px 0">挑戦して散った、パーツたちが眠っています。</p><div class="list scrl grow" id="sgrid">${h}</div>`, `<p class="c sm" style="margin-top:10px">あなたが入れた数　<b class="big">${(C.me.st && C.me.st.gv) || 0}</b></p>`); draw('<p class="c" style="padding:30px">お墓を見ています…</p>');
  const a = await L.graves(40).catch(() => []); if (s.use !== 'grave') return; draw(a.filter((x) => D.PARTS[+x.i]).map((x) => `<div class="li r${rar(+x.i)}">${icon(+x.i, 'ic li-ic')}<div class="grow"><div class="sm">${esc(x.n)}の</div><b>${esc(D.PARTS[+x.i].name)} +${x.p | 0}</b> <span class="sm">ここに眠る</span></div><span class="xs nob">${ago(x.t)}</span></div>`).join('') || '<p class="c" style="padding:30px">まだ、だれも眠っていません。</p>');
};
export const ago = (t) => { const m = Math.max(0, (L.now() - t) / 60000); return m < 1 ? 'たった今' : m < 60 ? Math.floor(m) + '分前' : m < 1440 ? Math.floor(m / 60) + '時間前' : Math.floor(m / 1440) + '日前'; };

// ---------- ガレージ（組み立て・色・試し打ち） ----------
const GR = { robo: null, col: null, dirty: false, bd: null };
async function saveG() { if (!GR.dirty) return; GR.dirty = false; try { await L.saveRobo(GR.robo, GR.col, GR.bd); } catch (e) { GR.dirty = true; fail(e); } }
export function garage() {
  GR.robo = myKeys(); GR.col = myCol(); GR.bd = C.me.robo.bd && C.me.inv[C.me.robo.bd] ? C.me.robo.bd : null; const b = new Builder({ inv: () => L.items(), robo: GR.robo, col: GR.col, sel: 2, mark: (q) => (q.late ? 'とどけ中' : GR.bd === q.k ? '相棒' : ''), save: (r, c) => { GR.robo = r; GR.col = c; if (GR.bd && !r.includes(GR.bd)) GR.bd = null; if (!GR.bd) GR.bd = r.find((k) => k) || null; GR.dirty = true; clearTimeout(GR.t); GR.t = setTimeout(saveG, 1200); }, back: async () => { clearTimeout(GR.t); loading('ガレージのシャッターをあげています…', 0.7); await saveG(); loading(null); toIsle(); }, extra: (x) => { const k = x.robo[x.sel]; return `<div class="row" style="position:absolute;left:calc(16*var(--u) + var(--sl));bottom:calc(152*var(--u) + var(--sb));gap:10px"><button class="b bl" data-do="gtest" style="min-height:calc(72*var(--u))">試し打ち</button>${k ? `<button class="b ${GR.bd === k ? 'y' : ''}" data-do="gbud" style="min-height:calc(72*var(--u))">${GR.bd === k ? '★ 相棒パーツ' : '相棒にする'}</button>` : ''}<span class="pill sm">保管 ${L.items().length} / ${D.INV_MAX}</span></div>`; } }); setScene(b); audio.bgm('plaza');
}
USE.garage = async (s) => { const sh = s.land.n.shutter; s.use = 'garage'; s.pads(false); s.w.snd('shutter', 1); await play(s.w, 0.5, (t) => { if (sh) { sh.scale.y = 1 - 0.85 * ease(t); } }); if (sh) sh.scale.y = 1; if (s.dead) return; const q = s.land.spots.garage; s.stand(q.x, q.z, q.d + Math.PI); s.cam.yaw = q.d; s.out = [q.x, q.z, q.d + Math.PI]; garage(); };
on('gbud', () => { const b = Game.scene; if (!(b instanceof Builder)) return; const k = b.robo[b.sel]; if (!k) return; GR.bd = k; GR.robo = b.robo.slice(); GR.dirty = true; saveG(); b.keep = true; b.draw(); });
on('gtest', async () => { // 動かない相手に、好きなだけ試し打ち
  const b = Game.scene; if (!(b instanceof Builder)) return; clearTimeout(GR.t); const parts = b.parts(), c = b.col.slice(); saveG(); await needAll([V.stageFile(0)]); screen(''); const go = () => setScene(new Fight({ cfg: { mode: 'gachi', stage: 0, seed: 7, pre: 30, players: [{ parts }, { parts: D.CARDBOARD.map((x) => [x, 0]) }] }, who: [{ name: C.name, a: c[0], b: c[1] }, { name: 'まとの段ボール', a: '#c99a63', b: '#8a5a32' }], me: 0, cpus: {}, camOpt: { intro: false }, end: () => garage(), onEnd: () => garage() })); go();
});
export function toIsle(o = {}) { if (!C.me) { title(); return; } screen(''); setScene(new Isle(o)); }

// ============================================================
//  最初の10分：ゴミ山で目を覚ます → 広場へ。島では「つぎ」の札と矢印で、1つずつ体験してもらう
//   進み具合は users/自分/tu（1=ゴミ山を出た 2=ガチャ 3=ガラクタを拾った 4=鑑定 5=+3まで強化 6=はじめての対戦 7=おわり）
// ============================================================
const PV = new V.THREE.Vector3(), hasKeys = () => matchMedia('(pointer:fine)').matches && !matchMedia('(any-pointer:coarse)').matches;
class Ptr { // 行き先の矢印。画面の中なら その上に、外なら はしに出て向きを示す
  constructor() { this.d = el('<div class="gptr hide"><div><svg viewBox="0 0 68 68"><path d="M34 6L60 36H45V60H23V36H8z" fill="#ffcf33" stroke="#3a2417" stroke-width="6" stroke-linejoin="round"/></svg></div><p></p></div>'); FXL.append(this.d); this.a = this.d.firstChild; this.n = this.d.lastChild; this.k = 1; this.v = false; }
  at(w, q, p, dt) {
    if (!q !== !this.v) { this.v = !!q; this.d.classList.toggle('hide', !q); this.k = 1; } if (!q) return; const c = w.cam, W = innerWidth, H1 = innerHeight, u = uPx, d = hyp(q[0] - p.x, q[2] - p.z); PV.set(q[0], q[1], q[2]).applyMatrix4(c.matrixWorldInverse); const a = Math.atan2(PV.x, -PV.z), fr = PV.z < -0.4; let x = 0, y = 0, r = 0, on = false;
    if (fr) { PV.applyMatrix4(c.projectionMatrix); x = (PV.x * 0.5 + 0.5) * W; y = (0.5 - PV.y * 0.5) * H1; on = x > 70 * u && x < W - 70 * u && y > 120 * u && y < H1 - 60 * u; } if (on) { y -= 44 * u; r = Math.PI; } else { x = W / 2 + Math.sin(a) * (W / 2 - 96 * u); y = H1 * 0.5 - Math.cos(a) * (H1 * 0.5 - 210 * u); r = a; }
    const k = this.k; this.k = Math.max(0, this.k - dt * 9); const g = k > 0.99 ? 1 : 1 - Math.exp(-dt * 16); this.x = mix(this.x || x, x, g); this.y = mix(this.y || y, y, g); let e = r - (this.r || 0); e = Math.atan2(Math.sin(e), Math.cos(e)); this.r = (this.r || 0) + e * g; this.d.style.transform = `translate(${this.x.toFixed(1)}px,${this.y.toFixed(1)}px)`; this.a.style.transform = `rotate(${this.r.toFixed(2)}rad)`; setT(this.n, d > 7 ? Math.round(d) + 'm' : ''); this.n.style.top = on ? -52 * u + 'px' : 50 * u + 'px';
  }
  dispose() { this.d.remove(); }
}
class Tip { // 1行の案内。hint = 光らせるボタン（番号の並び）か 'stick'（左の指の絵）
  constructor(root) { this.d = el('<div class="gtip hide"></div>'); this.f = el('<svg class="fing hide" viewBox="0 0 110 110"><path d="M40 98C30 86 20 72 14 62c-4-8 5-14 12-7l12 12V20c0-11 16-11 16 0v28c2-9 15-8 15 2 3-8 15-6 15 4 3-6 13-4 13 5v18c0 12-6 21-11 27z" fill="#fff" stroke="#3a2417" stroke-width="5" stroke-linejoin="round"/></svg>'); root.append(this.d, this.f); this.h = []; }
  set(t, hint) { this.d.classList.toggle('hide', !t); if (t && t !== this.t) { this.d.innerHTML = t; this.d.animate([{ transform: 'translateX(-50%) scale(.5)' }, { transform: 'translateX(-50%) scale(1.08)', offset: 0.7 }, { transform: 'translateX(-50%)' }], 240); audio.se('notice', 0.35); } this.t = t; this.f.classList.toggle('hide', hint !== 'stick' || hasKeys()); this.h = Array.isArray(hint) ? hint : typeof hint === 'number' ? [hint] : []; }
  frame() { for (const b of $$('.ac', HUD)) { const on = this.h.includes(+b.dataset.b); if (on !== b.classList.contains('hint')) b.classList.toggle('hint', on); } }
}

// ---------- ゴミ山（はじめての人だけ。2分くらい） ----------
export class Wake {
  constructor(end) {
    Object.assign(this, { end, t: 0, acc: 0, dead: false, free: false, mask: BTN.LEGS, waits: [], hits: 0, frail: false, lost: -1, foeUp: false, aim: null, tk: 1 }); const w = (this.w = V.yardWorld()), yd = (this.yard = new V.Yard(w)), c = myCol(), o = [0, 0]; w.snd = (n, v, p) => audio.se(n, v, p); w.num = (x, y, z, t, k) => popText(w, x, y, z, t, k);
    const P0 = (i, t, u = 0) => { const q = V.yardAt(i, t); return [q[0] + Math.cos(q[2]) * u, q[1] - Math.sin(q[2]) * u]; }, items = [[5, -1.9, 5.8], [3, 3.7, 19.2], [3, ...P0(3, 0.5, 0.7)], [2, ...P0(3, 0.64, -0.6)], [4, ...P0(3, 0.78, 0.5)]];
    const M = (this.M = makeMatch({ mode: 'explore', seed: (Math.random() * 1e9) | 0, pre: 0, floor: { r: 1e6, spawn: 0, steps: [] }, players: [{ parts: [[1, 0], 0, 0, 0, 0, 0], spawn: [0, -3, 0] }], items })), S = (this.S = initState(M)); M.solid = (T, e) => { o[0] = T[e]; o[1] = T[e + 2]; if (yd.bound(o, 0.42)) { T[e] = o[0]; T[e + 2] = o[1]; } }; M.wall = (q, R) => yd.bound(q, R);
    this.view = new V.SimView(w, M, S, [{ name: C.name, a: c[0], b: c[1] }], { me: 0, ground: () => 0, hooks: { attach: (i, s, q) => { const p = this.pos; popText(w, p.x, p.y + 2, p.z, q.def.name + '！', 'ding'); w.snd('ding', 0.6); }, broke: (i, s) => { const p = this.pos; this.lost = s; popText(w, p.x, p.y + 1.7, p.z, D.SLOT_NAMES[s] + 'が外れた！', 'brk me'); say(D.SLOT_NAMES[s] + 'が 外れた！', 'warn', 1200); navigator.vibrate && navigator.vibrate(40); } } }); this.cam = new V.WalkCam(w, yd, 0);
  }
  get pos() { return this.view.r[0].root.position; }
  start() {
    this.root = el('<div class="ihud"><button class="hud-b b skipb" data-do="wkskip">とばす</button></div>'); HUD.append(this.root); this.tip = new Tip(this.root); this.ptr = new Ptr(); this.pad = new Pad(this.M, 0); this.pad.calm = true; this.pad.root.classList.add('hide'); this.me = mkPl(this.root, 0, C.name, 'me'); this.me.d.classList.add('hide'); this.me.d.style.top = 'calc(14*var(--u) + var(--st))';
    this.lids = el('<div class="lids"><i></i><i></i></div>'); TOP.append(this.lids); In.onLook = (x, y) => this.cam.look(x, y); padOn(false); audio.bgm(null); need('foes').then(() => { loaded.foes.ok = true; if (!this.dead) { this.M.mobs.spawn(this.S, 0, 10, -5.4, 45.4, 2048); this.foeUp = true; } return need(D.AREAS[1].file); }).then(() => { loaded[D.AREAS[1].file].ok = true; }).catch(console.warn); this.story().catch(console.warn);
  }
  stop() { this.dead = true; padOn(false); In.onLook = null; this.lids.remove(); this.ptr.dispose(); this.root.remove(); this.pad.dispose(); this.view.dispose(); this.w.dispose(); FXL.replaceChildren(); }
  until(fn) { return new Promise((ok) => this.waits.push([fn, ok])); }
  has(s) { return this.S[ent(0) + E.SL + s] >= 0; }
  drop(id) { let b = null, bd = 1e9; const p = this.pos, S = this.S; this.M.inst.forEach((q, k) => { const o = OI + k * IS; if ((S[o] !== 1 && S[o] !== 2) || (id && q.id !== id)) return; const d = hyp(S[o + 2] - p.x, S[o + 3] - p.z); if (d < bd) { bd = d; b = [S[o + 2], 1.1, S[o + 3]]; } }); return b; } // いちばん近い落とし物
  async lid(k, ms) { const [a, b] = this.lids.children, o = this.lk || 0; this.lk = k; const f = (v, s) => `translateY(${s * v * 104}%)`; b.animate([{ transform: f(o, 1) }, { transform: f(k, 1) }], { duration: ms, fill: 'forwards', easing: 'ease-in-out' }); await new Promise((ok) => { a.animate([{ transform: f(o, -1) }, { transform: f(k, -1) }], { duration: ms, fill: 'forwards', easing: 'ease-in-out' }).onfinish = ok; }); }
  async story() {
    const { w, yard: yd, S, tip, cam } = this, e = ent(0), fe = ent(MAXP), rb = this.view.r[0], eye = rb.slots[0].pow, sec = (n) => play(w, n), ARMS = [BTN.ARMR, BTN.ARML], bar = (i) => { const q = yd.bars[i]; return () => [q.x, 1.9, q.z]; };
    // 目を覚ます
    eye.value = 0; cam.P.set(-3.1, 0.8, -0.3); cam.L.set(0.1, 0.5, -3); cam.to({ x: -2.1, y: 0.6, z: -1.2 }, { x: 0, y: 0.5, z: -3 }, 5.5); await sec(0.8); w.snd('ready', 0.5); await play(w, 0.35, (t) => { eye.value = Math.random() < 0.5 ? t : 0; }); eye.value = 0.4; await this.lid(0.16, 420); await this.lid(0.02, 300); await sec(0.25); w.snd('ready2', 0.7); play(w, 0.3, (t) => { eye.value = t * 2; }).then(() => { eye.value = 1; }); await this.lid(1, 750); this.lids.style.display = 'none';
    const cap = el('<div class="cap">ゴミ山で、1台のポンコツが 目を覚ました。</div>'); this.root.append(cap); cap.animate([{ opacity: 0 }, { opacity: 1 }], 400); await sec(1.1); rb.sqv = 5; w.snd('jump', 0.4); await sec(0.5); rb.sqv = -5; await sec(1.1); cap.animate([{ opacity: 1 }, { opacity: 0 }], 350).onfinish = () => cap.remove(); cam.free(1.7); await sec(1.4);
    // 0分：転がる
    padOn(true); this.free = true; const x0 = S[e], z0 = S[e + 2]; tip.set(hasKeys() ? '<b>W・A・S・D</b> で 転がろう' : '<b>左がわ</b>を なぞって 転がろう', 'stick'); this.aim = () => this.drop(5); await this.until(() => hyp(S[e] - x0, S[e + 2] - z0) > 2.2); tip.set('落ちている <b>足</b> まで 転がれ！'); await this.until(() => this.has(5));
    // 1分：足 → ダッシュ
    this.aim = null; this.me.d.classList.remove('hide'); this.pad.root.classList.remove('hide'); tip.set('<b>足</b>が 付いた！'); rb.mood = 'win'; await sec(1.0); rb.mood = null; tip.set('走りながら <b>足のボタン</b>！ ガラクタを つきやぶれ', BTN.LEGS); this.aim = bar(0); await this.until(() => S[e + E.ACT] === 6 && yd.near(0, this.pos) < 1.75); yd.burst(0); w.snd('hit3', 1); say('ドカーン！', 'go', 900);
    // 腕 → パンチ
    await sec(0.8); tip.set('<b>右腕</b>を ひろおう'); this.aim = () => this.drop(3); await this.until(() => this.has(2)); this.pad.calm = false; this.mask = ~BTN.SWAP; this.aim = null; tip.set('<b>右腕</b>が 付いた！'); await sec(0.8); tip.set('<b>右腕のボタン</b>で パンチ！ ガラクタを こわせ', BTN.ARMR); this.aim = bar(1); await this.until(() => !yd.bars[1].on);
    // のこりの体
    await sec(0.7); tip.set('のこりの 体も、ぜんぶ ひろおう'); this.aim = () => this.drop(); await this.until(() => [1, 3, 4].every((s) => this.has(s))); this.aim = null; tip.set(''); say('全身 そろった！', 'ult', 1900); w.snd('win', 0.8); w.fx.stars(this.pos.x, 1.2, this.pos.z, 20, '#ffe14a', 5); rb.mood = 'win'; await sec(1.2); rb.mood = null; this.aim = () => [-5.4, 1.6, 43]; tip.set('先へ 進もう');
    // 2分：最初の敵。腕が外れて、付け直す
    await this.until(() => this.foeUp && (S[fe + E.ACT] >= FA.SEE || S[fe + E.HP] < S[fe + E.HPM])); this.aim = null; this.frail = true; this.ft = this.t; tip.set('敵だ！ <b>腕のボタン</b>で たたけ！', ARMS); await this.until(() => this.lost === 2 || this.lost === 3 || this.t - this.ft > 40 || !S[fe + E.LIVE]); this.frail = false; this.M.inst.forEach((q, k) => { const o = OI + k * IS; if (S[o] === 0 && q.def.kind === D.K_ARM) S[o + 1] = q.hp; });
    if (S[fe + E.LIVE]) { S[fe + E.ACT] = FA.REST; S[fe + E.AF] = -300; if (!this.has(2) || !this.has(3)) { await sec(0.7); tip.set('ひろえば、<b>付け直せる</b>！'); this.aim = () => this.drop(3); await this.until(() => (this.has(2) && this.has(3)) || !this.drop(3)); this.aim = null; } if (S[fe + E.LIVE]) { tip.set('なおった！ さあ <b>やっつけろ！</b>', ARMS); this.aim = () => [S[fe], 1.7, S[fe + 2]]; await this.until(() => !S[fe + E.LIVE]); } }
    this.aim = null; tip.set(''); this.coins(S[fe], S[fe + 2]); say('やった！', 'go', 1300); await sec(1.5); yd.burst(2); await sec(0.5); tip.set('<b>広場</b>への 道が 開いた！'); this.aim = () => [0, 2.2, 65]; await this.until(() => S[e + 2] > 61.2); this.finish();
  }
  coins(x, z) { for (let i = 0; i < 9; i++) { const pc = new V.Piece(this.w, 'fx_neji', 0.36, { share: true }), a = rand(0, TAU), v = rand(1.4, 3.4), o = pc.root.position, q = [Math.sin(a) * v, rand(4, 6.5), Math.cos(a) * v]; o.set(x, 0.6, z); let f = null; this.w.play(0.55, (k, dt) => { q[1] -= 16 * (dt || DT); o.x += q[0] * (dt || DT); o.y = Math.max(0.16, o.y + q[1] * (dt || DT)); o.z += q[2] * (dt || DT); pc.in.rotation.y += 9 * (dt || DT); }, () => { f = [o.x, o.y, o.z]; this.w.play(0.24 + i * 0.04, (k) => { const p = this.pos, t = k * k; o.set(mix(f[0], p.x, t), mix(f[1], p.y + 1, t) + Math.sin(k * Math.PI) * 0.5, mix(f[2], p.z, t)); }, () => { pc.dispose(); this.w.snd('coin', 0.6); if (!i) popText(this.w, this.pos.x, this.pos.y + 2, this.pos.z, '+100', 'ding'); }); }); } }
  async finish() {
    if (this.fin) return; this.fin = true; this.free = false; this.aim = null; this.tip.set(''); const v = el('<div class="white"></div>'); TOP.append(v); audio.se('whoosh', 0.6); await fade(v, 1, 700); FOUND = 100; L.earn(100); await Promise.race([L.tut(1).catch(() => {}), new Promise((ok) => setTimeout(ok, 5000))]); await this.end(v);
  }
  punch(x) { if (x.k !== 'act' || (x.slot !== 2 && x.slot !== 3)) return; const yd = this.yard; this.w.later(0.14, () => { if (!yd.bars[1].on || yd.near(1, this.pos) > 2.3 || yd.near(1, this.pos) < 0) return; const q = yd.bars[1]; this.w.snd('hit2', 0.9); if (--q.hp <= 0) { yd.burst(1); this.w.snd('hit3', 1); say('ガラガラ…！', 'go', 900); } else yd.hit(1); popText(this.w, q.x, 2.2, q.z, ['', 'あと1回！', 'あと2回！'][q.hp] || '', 'big'); }); }
  update(dt) {
    const { w, S, M, view: v, yard } = this, e = ent(0), hold = $('.dim', TOP); this.t += dt; this.acc = hold ? 0 : Math.min(this.acc + dt, DT * 6);
    while (this.acc >= DT) {
      this.acc -= DT; let q = [0, 0, 0]; if (this.free && In.on) { q = sample(this.cam.yaw, false); q[1] &= this.mask; } const ev = []; step(M, S, q, ev); v.tick(S, S, ev); for (const x of ev) this.punch(x);
      if (S[e + E.HP] < 500) S[e + E.HP] = 500; if (this.frail) { if (S[ent(MAXP) + E.HP] < 45) S[ent(MAXP) + E.HP] = 45; M.inst.forEach((i, k) => { const o = OI + k * IS; if (S[o] === 0 && i.def.kind === D.K_ARM && S[o + 1] > 1) S[o + 1] = 1; }); } // 練習なので負けない。最初の一撃で腕が外れる
    }
    v.frame(dt, clamp(this.acc / DT, 0, 1)); const p = this.pos, g = this.foeUp && S[ent(MAXP) + E.LIVE] && S[ent(MAXP) + E.ACT] > 0 ? ent(MAXP) : 0; this.cam.aim = g ? Math.atan2(S[g] - p.x, S[g + 2] - p.z) : null; this.cam.frame(dt, p, v.st[0], 0); w.L.at(p.x, 0, p.z); yard.tick(dt); this.pad.frame(S, S); drawPl(this.me, S, S, M); this.tip.frame(); this.ptr.at(w, this.free && !hold && this.aim ? this.aim() : null, p, dt); if (Math.random() < dt * 5) w.fx.add(V.P.GLOW, p.x + rand(-9, 9), rand(0.5, 5), p.z + rand(0, 16), rand(-0.3, 0.3), rand(-0.1, 0.25), rand(-0.3, 0.3), rand(0.03, 0.07), rand(2, 4), '#ffdf9a'); w.base(dt);
    for (let i = 0; i < this.waits.length; i++) if (this.waits[i][0]()) { const f = this.waits[i][1]; this.waits.splice(i--, 1); f(); }
  }
  render() { this.w.render(); }
}
on('wkskip', async () => { const s = Game.scene; if (!(s instanceof Wake) || s.fin) return; const i = await ask('とばしますか？', '<p class="c">ゴミ山を とばして、広場へ行きます。</p>', ['つづける', ['とばす', '']]); if (i === 1 && Game.scene === s) s.finish(); });

// ---------- 島での案内（「つぎ」の札） ----------
class Guide {
  constructor(s) { this.s = s; this.w = el('<div class="gwrap hide"><div class="goal"><i>つぎ</i><span></span></div></div>'); s.hud.root.append(this.w); this.d = this.w.firstChild; this.tx = $('span', this.d); this.ptr = new Ptr(); this.t = 0; this.id = ''; this.to = null; this.busy = false; this.dr = false; }
  dispose() { this.ptr.dispose(); delete document.body.dataset.tu; }
  sp(k) { return () => { const q = this.s.land.spots[k]; return q ? [q.x, 2.6, q.z, q.a] : null; }; }
  area(n) { return () => { const [x, z] = V.outA(n, 0, 40); return [x, 2, z, n]; }; }
  junk() { const s = this.s; if (s.zone !== 1) return this.area(1)(); const p = s.pos; let b = null, bd = 1e9; for (const l of s.loot) { if (!l.q.junk) continue; const d = hyp(l.q.x - p.x, l.q.z - p.z); if (d < bd) { bd = d; b = [l.q.x, l.y + 1.3, l.q.z, 1]; } } return b; }
  goal() { // [しるし, 文, 行き先]
    const m = C.me, tu = m.tu | 0, j = L.junks().length, junk = ['j', `<b>${D.AREAS[1].full}</b>で <b>？のガラクタ</b>を ひろおう`, () => this.junk()];
    if (tu === 1) return ['g', 'ガチャ車で <b>無料ガチャ</b>を 引こう', this.sp('gacha')]; if (tu === 2) return junk; if (tu === 3) return j ? ['k', '<b>鑑定所</b>で ガラクタを しらべよう', this.sp('kantei')] : junk;
    if (tu === 4) { const a = L.items().filter((q) => !q.late), c = Math.min(1e9, ...a.map((q) => D.upCost(q.i))), n = c - L.neji(); return n > 0 ? ['n' + n, `敵を たおして <b>ネジ</b>を ためよう（あと${n}）`, this.area(1)] : ['u', '<b>強化台</b>で パーツを <b>+3</b>まで きたえよう', () => { const p = this.s.pos, q = this.s.land.kyo.filter((k) => !this.s.show[k.i]).map((k) => this.s.land.spots['kyouka' + k.i]).sort((a1, b1) => hyp(a1.x - p.x, a1.z - p.z) - hyp(b1.x - p.x, b1.z - p.z))[0]; return q ? [q.x, 2.6, q.z, 0] : null; }]; }
    if (tu === 5) return ['a', '<b>闘技場</b>で はじめての 対戦だ！', this.sp('arena')]; if (tu === 6) return null; const n = D.openAreas().find((i) => !m.pg['b' + i]); return n ? ['b' + n, `<b>${D.BOSS[10 + n].name}</b>を たおそう`, null] : ['r', '<b>今週の天下一</b>を めざそう', null];
  }
  frame(dt) {
    const s = this.s, tu = C.me.tu | 0; if ((this.t -= dt) <= 0) { this.t = 0.25; this.check(tu); }
    const hot = s.met && !s.use && !s.fallen && !!this.id && !$('.dim', TOP); let q = hot && tu < 7 && this.to ? this.to() : null; if (q && q[3] !== s.zone) { const n = s.zone || q[3], [x, z] = V.outA(n, 0, s.zone ? 27 : 33); q = [x, 2.4, z]; } if (q && s.near && hyp(q[0] - s.pos.x, q[2] - s.pos.z) < 2.6) q = null; this.q = q; this.ptr.at(s.w, q, s.pos, dt); const gl = tu === 2 && !!s.near && s.near.t === 'loot' && !!s.near.l.q.junk, b = s.pad && s.pad.b[7] && s.pad.b[7].d; if (b && b.classList.contains('hint') !== gl) b.classList.toggle('hint', gl); // はじめてのガラクタは「拾う」を光らせる
  }
  check(tu) {
    const s = this.s, m = C.me, b = document.body.dataset; if (b.tu !== String(tu)) b.tu = tu; if (!s.met || s.dead) return; if (tu === 6 && !s.use && !s.zone && !this.dr && !$('.dim', TOP)) { this.dr = true; this.door().catch(console.warn); }
    if (!s.use && !s.fallen && !this.busy) { const ok = tu === 1 ? !!m.pg.ga1 || !L.freeGacha() : tu === 2 ? L.junks().length > 0 || !!m.pg.ap1 : tu === 3 ? !!m.pg.ap1 : tu === 4 ? L.items().some((q) => q.p >= 3) : false; if (ok) this.step(tu + 1); }
    if (this.okT && now() < this.okT) return; const g = this.goal(), id = g ? g[0] : ''; this.w.classList.toggle('hide', !g); this.w.classList.toggle('low', !!s.zone); this.to = g && g[2]; if (id === this.id) return; this.id = id; if (!g) return; this.tx.innerHTML = g[1]; this.d.classList.remove('ok'); this.d.animate([{ transform: 'scale(.4)' }, { transform: 'scale(1.12)', offset: 0.6 }, { transform: 'none' }], 320); if (tu < 7) audio.se('notice', 0.8);
  }
  step(n) { this.busy = true; L.tut(n).then(() => { if (this.s.dead) return; this.d.classList.add('ok'); this.tx.innerHTML = 'できた！'; this.to = null; this.okT = now() + 900; audio.se('nice', 0.9); }).catch(console.warn).finally(() => { this.busy = false; }); }
  async up(r) { // +3 になったら「+4、いく？」と聞く
    if ((C.me.tu | 0) !== 4 || !r.ok || r.to < 3) return; const s = this.s, id = r.id, c = D.upCost(id), rate = Math.round(D.upRate(r.to) * 100), can = L.neji() >= c; L.tut(5).catch(console.warn); const i = await ask(`+${r.to + 1}、いく？`, `<div class="row ct" style="gap:calc(24*var(--u))">${partCard(id, r.to)}<div><p>ここからは <b class="red">失敗</b>することが あります。</p><p class="big" style="margin:6px 0">成功率 <b style="color:var(--org2)">${rate}%</b></p><p>失敗すると <b class="red">${D.RARITY[rar(id)].breaks ? 'こわれて 消える' : '+0に もどる'}</b></p></div></div>${can ? '' : `<p class="c sm" style="margin-top:8px">（いまは ネジが 足りません。${c}ネジ いります）</p>`}`, can ? ['いく！', ['やめておく', '']] : ['わかった'], { w: 620 }); if (s.dead) return; if (i === 0 && can && s.use === 'kyouka') hit(); else if (can) toast('いい判断！ 強いまま 売ることも できるよ');
  }
  // 冷蔵庫大将の大きな扉を見せて、次の目標にする
  async door() {
    const s = this.s, { w, land, cam } = s; s.use = 'door'; s.near = null; s.hud.near(null); s.pads(true); const k = el('<div class="white k"></div>'); TOP.append(k); await fade(k, 1, 350); for (let i = 0; i < 60 && !land.has[1]; i++) await play(w, 0.25); const q = land.spots.boss1; if (s.dead) { k.remove(); return; }
    if (q) { const sx = Math.sin(q.d), sz = Math.cos(q.d), a = (f, u, y) => ({ x: q.x + sx * f + sz * u, y, z: q.z + sz * f - sx * u }); s.peek = { x: q.x, z: q.z, zone: 1 }; s.view.r[0].root.visible = false; const p0 = a(-2.4, 0, 0), me = new V.Walker(w, { ...lookOf(C.pub.r), x: p0.x, z: p0.z, d: q.d }); me.land = land; play(w, 30, () => { if (s.peek) me.tick(DT, w.cam.position); }).catch(() => {}); cam.P.copy(a(-6.4, 1.5, 1.0)); cam.L.copy(a(6, 0, 2.4)); cam.to(a(-16.5, -3.2, 1.5), a(7, 0, 6.2), 4.6); audio.bgm(null); await play(w, 0.15); fade(k, 0, 500); await play(w, 0.9); w.snd('bstep', 1); w.shake(0.4); await play(w, 0.8); w.snd('bstep', 1); w.shake(0.55); await play(w, 0.7); w.snd('roar', 1); w.shake(0.8); w.fx.smoke(q.x + sx * 5, 0.4, q.z + sz * 5, 16, '#e8f6ff', 3, 0.9, 1.6, 0.8); say(`${D.AREAS[1].full}の ボス\n${D.BOSS[11].name}`, 'telop', 2600); await play(w, 2.6); const k2 = el('<div class="white k"></div>'); TOP.append(k2); await fade(k2, 1, 350); s.peek = null; me.dispose(); if (s.dead) { k2.remove(); return; } cam.shot = null; cam.t = 1; cam.first = true; s.view.r[0].root.visible = true; await play(w, 0.15); fade(k2, 0, 450); audio.bgm('plaza'); } else fade(k, 0, 300);
    s.use = null; s.pads(true); s.quiet = 0; await L.tut(7).catch(console.warn); if (s.dead) return; await ask('つぎの目標が できた！', `<p class="c big"><b style="color:var(--org2)">${D.BOSS[11].name}</b>を たおそう</p><p class="c" style="margin-top:8px">扉は ${D.AREAS[1].full}の いちばん奥。<br>パーツを あつめて、きたえて、挑もう！</p><p class="c sm" style="margin-top:10px">案内は ここまで。あとは 自由に 遊んでね</p>`, ['よーし！']);
  }
}
// はじめての対戦：場外を体験する
async function firstDuel(s) {
  const b = budOf(C.pub.r), p = b >= 0 ? myParts()[b] : null, i = await ask('はじめての対戦「相棒戦」', `<div class="row ct" style="gap:calc(26*var(--u))"><div class="c">${p ? partCard(p[0], p[1]) : partCard(3, 0)}<div class="xs">${p ? 'きみの相棒' : 'まだ段ボールだけ'}</div></div><div><p>持ちこめるパーツは <b>1つだけ</b>。<br>のこりは 段ボールで 戦う！</p><p style="margin-top:10px">相手を <b class="red">場外</b>へ 落とせば、<br>HPが のこっていても <b>勝ち！</b></p></div></div>`, ['たたかう！', ['ほかの対戦を 見る', '']], { x: true, w: 700 }); if (s.dead) return; if (i === 1) USE.arena(s, null, true); else if (i === 0) duel1();
}
const duel1 = () => duel({ mode: 'buddy', lv: 1, first: true, foe: { ...rival(100), name: 'ボロボロ丸' }, note: '相手を外へ落とすと、HPがのこっていても勝ち！', again: () => toIsle(), againT: '島へ もどる', more: [['もう1回 戦う', 'duel1', '']], end: () => L.tut(6).catch(console.warn) }).catch(fail);
on('duel1', () => duel1());
function teach() { // 試合中の1行の案内。相手が弱ったら柵が外れて、場外へ落としやすくなる（模擬試合：初めての人のまねで 勝ち88%、うち場外83%）
  let tip = null, open = 0, edge = 0; return (dt, f) => {
    if (!f.hud) return; { const h = f.host.S, e = ent(1), t = fightFrame(f.M, h), q = h[e + E.HP] / h[e + E.HPM]; if (!f.view.over && t > 60 && h[e + E.LIVE]) { if (!open && q < 0.45) { open = t; for (let k = 0; k < 24; k++) h[OF + k] = 0; say('柵が 外れた！', 'go', 1200); audio.se('fence', 1); } if ((!open || t - open < 1200) && q < 0.15) h[e + E.HP] = Math.round(h[e + E.HPM] * 0.15); } } if (!tip) { tip = new Tip(f.hud.root); tip.d.style.top = 'calc(150*var(--u) + var(--st))'; tip.d.style.fontSize = 'calc(22*var(--u))'; } const S = f.view.S, tf = fightFrame(f.M, S), r = hyp(S[ent(0)], S[ent(0) + 2]);
    tip.set(f.view.over || S[H.F] < f.M.pre + 66 || (tf >= 0 && tf < 66) || (open && tf - open < 70) ? '' : tf < 0 ? '落ちているパーツを ひろって、体に付けよう' : open ? ((r > S[H.R] - 1.5 ? (edge = 1.6) : (edge -= dt)) > 0 ? '<b>場外</b>に 気をつけて！' : 'いまだ！ <b>場外</b>へ おし出せ！') : tf < 330 ? '相手は 最初から <b>ボロボロ</b>。たたいて ふきとばせ！' : 'HPが へるほど、遠くへ ふきとぶよ');
  };
}

// ============================================================
//  エリア（敵・落ちているパーツ・正体不明のガラクタ）
// ============================================================
const FIELD = {}, WALK = {}, AGAIN = 180000, COUNT = { foe: 7, part: 4, junk: 10 }; // 中身は、場面を作り直しても残る。倒した敵と拾った物は、3分後に別の場所へ出る
let lootNo = 0;
export function walkable(land, n) { // 門から歩いて行ける場所を、1mますで調べておく
  if (WALK[n]) return WALK[n]; const out = [], seen = new Set(), q = [[0, 35]], b = land.spots['boss' + n] || { x: 1e6, z: 1e6 }, o = [0, 0];
  for (let i = 0; i < q.length; i++) {
    const [u, v] = q[i], k = u * 1000 + v; if (seen.has(k) || v < 33 || v > 104 || Math.abs(u) > v * 0.325 - 3.5) continue; seen.add(k); const [x, z] = V.outA(n, u, v); o[0] = x; o[1] = z; if (land.push(o, 1, n) || land.floor(x, z) > 0.35) continue;
    if (v > 40 && hyp(x - b.x, z - b.z) > 8) out.push([x, z]); q.push([u + 1, v], [u - 1, v], [u, v + 1], [u, v - 1]);
  }
  if (!out.length) out.push(V.outA(n, 0, 48)); return (WALK[n] = out);
}
// 門がよく見える所をさがす（柱や台のかげにならない所）
function gateView(land, n) {
  let best = V.outA(n, 0, 15), bs = -1e9; const st = land.ex.podium || [], big = (x, z, r) => st.some((p) => hyp(p[0] - x, p[2] - z) < r), line = (x, z, g) => { for (let i = 1; i < 26; i++) { const k = i / 26, a = mix(x, g[0], k), b = mix(z, g[1], k); if (big(a, b, 2.3) || land.tall(a, b, mix(3.1, 2.2, k), 0)) return 0; } return 1; }, T = [-2.6, -1.3, 0, 1.3, 2.6].map((u) => V.outA(n, u, 26.8));
  for (let r = 12; r <= 24; r++) for (let k = -11; k <= 11; k++) { const a = (V.AREA_ANG[n] + k * 3) * RAD, x = Math.sin(a) * r, z = Math.cos(a) * r, d = hyp(x - T[2][0], z - T[2][1]); if (d < 5 || big(x, z, 4) || [0, 1, 2, 3].some((j) => land.tall(x + Math.sin(j * 1.57) * 0.7, z + Math.cos(j * 1.57) * 0.7, 2.4, 0))) continue; const q = T.reduce((s, g) => s + line(x, z, g), 0) * 10 - Math.abs(d - 9.5) - Math.abs(k) * 0.45; if (q > bs) { bs = q; best = [x, z]; } }
  return best;
}
const mkField = (n) => { const K = D.foesOf(n), some = (c, f) => Array.from({ length: c }, (_, i) => ({ x: 1e6, z: 1e6, back: 1, ...f(i) })); return { foe: some(COUNT.foe, (i) => ({ kind: K[i % K.length].id })), part: some(COUNT.part, () => ({ id: 0 })), junk: some(COUNT.junk, () => ({ junk: true, m: 0 })) }; };
const wild = (n) => { const r = Math.random() < 0.03 ? 1 : 0; return pick(D.PART_LIST.filter((p) => p.area === n && p.rar === r && !p.sp.boss)).id; }; // 落ちているのは普通のパーツ。まれに（3%）レア

Object.assign(Isle.prototype, {
  hooks() {
    const w = this.w, name = (s, t) => D.SLOT_NAMES[s] + t; return {
      broke: (i, s, q, gone) => { const p = this.pos, t = name(s, gone && q.def.sp.fragile ? 'が割れた！' : 'が外れた！'); popText(w, p.x, p.y + 1.7, p.z, t, 'brk me'); say(t, 'warn', 1000); navigator.vibrate && navigator.vibrate(40); },
      attach: (i, s, q) => { const p = this.pos; popText(w, p.x, p.y + 2, p.z, q.def.name + '！', 'ding'); }, out: () => { if (this.zone) this.down().catch(console.warn); },
    };
  },
  // エリアに入った（n）/ 広場に戻った（0）
  onZone(n) {
    this.clearArea(); if (!n) return;
    need('foes').then(() => {
      loaded.foes.ok = true; if (this.dead || this.zone !== n || this.ready === n) return; const first = !FIELD[n], F = (FIELD[n] = FIELD[n] || mkField(n)); this.ready = n;
      F.foe.forEach((q, j) => { if (!q.back) this.foe(j); }); for (const q of [...F.part, ...F.junk]) if (!q.back) this.lay(q); this.renew(first ? 12 : 25);
    }).catch(() => setTimeout(() => { if (!this.dead && this.zone === n) this.onZone(n); }, 4000));
  },
  clearArea() {
    const S = this.S; this.ready = 0; for (let j = 0; j < MAXM; j++) { const e = ent(MAXP + j); S[e + E.KIND] = S[e + E.LIVE] = 0; } for (let j = 0; j < MAXB; j++) S[OB + j * BS] = 0;
    for (const l of this.loot) { l.pc.dispose(); if (l.mk) this.w.mk.off(l.mk); } for (const f of this.fly) f.pc.dispose(); this.loot = []; this.fly = []; In.tg = 0;
  },
  // 出る時刻になった物を、新しい場所に出す。far=自分からこれだけ離れた所
  renew(far) {
    const n = this.zone, F = FIELD[n], t = now(), old = (q) => q.back && q.back <= t, things = [...F.part, ...F.junk];
    F.foe.forEach((q, j) => { if (old(q)) { this.spot(q, F.foe, 10, far); this.foe(j); } }); for (const q of things) if (old(q)) { if (q.junk) q.m = (Math.random() * 3) | 0; else q.id = wild(n); this.spot(q, things, 4, far * 0.4); this.lay(q); }
  },
  spot(q, list, gap, far) { const P = walkable(this.land, this.zone), p = this.pos; let b = P[0]; for (let i = 0; i < 90; i++) { b = pick(P); const g = i < 60 ? gap : gap * 0.5; if (hyp(b[0] - p.x, b[1] - p.z) > far && list.every((o) => o === q || o.back || hyp(o.x - b[0], o.z - b[1]) > g)) break; } q.x = b[0]; q.z = b[1]; q.back = 0; },
  foe(j) { const q = FIELD[this.zone].foe[j]; this.M.mobs.spawn(this.S, j, q.kind, q.x, q.z, (Math.random() * 4096) | 0); },
  lay(q) {
    const w = this.w, y = this.land.floor(q.x, q.z), c = q.junk ? '#ffe28a' : col(q.id), pc = q.junk ? new V.Piece(w, 'fx_junk' + q.m, 1, { share: true }) : new V.Piece(w, q.id, 0.95); pc.root.position.set(q.x, y + (q.junk ? pc.h : 0.95), q.z); pc.in.rotation.y = rand(0, TAU);
    this.loot.push({ q, pc, c, y, s: rand(0, 9), id: ++lootNo, mk: w.mk.add(V.K.SPOT, q.x, y + 0.04, q.z, q.junk ? 0.8 : 1.05, c, 1, { keep: true, a: 0.7 }) });
  },
  // 1コマごとの見た目（浮いているパーツ、きらきら、飛んでくるネジ）
  frameArea(dt) {
    const w = this.w, p = this.pos, t = this.t, S = this.S; if ((this.reT -= dt) <= 0) { this.reT = 1; if (this.ready === this.zone) this.renew(25); }
    for (const l of this.loot) {
      const d = hyp(p.x - l.q.x, p.z - l.q.z), on = d < 48; if (l.pc.root.visible !== on) l.pc.root.visible = on; if (!on) continue; const r = l.pc.in; if (l.q.junk) { const k = Math.sin(t * 1.3 + l.s); r.rotation.z = k > 0.93 ? Math.sin(t * 46) * 0.09 : 0; } else { r.rotation.y += dt * 1.5; r.position.y = Math.sin(t * 2.2 + l.s) * 0.09; }
      if (d < 30 && Math.random() < dt * (l.q.junk ? 1.3 : 3)) w.fx.add(V.P.STAR, l.q.x + rand(-0.6, 0.6), l.y + rand(0.2, 1.3), l.q.z + rand(-0.6, 0.6), 0, rand(0.5, 1.2), 0, rand(0.09, 0.17), rand(0.6, 1), l.c);
    }
    for (let i = this.fly.length - 1; i >= 0; i--) {
      const f = this.fly[i], o = f.pc.root.position; f.t += dt; if (f.t < 0) continue; f.pc.in.rotation.y += dt * 9;
      if (f.v && f.t < 0.55) { const y = this.land.floor(o.x, o.z) + 0.16; f.v[1] -= 16 * dt; o.x += f.v[0] * dt; o.z += f.v[2] * dt; o.y += f.v[1] * dt; if (o.y < y) { o.y = y; f.v[1] = Math.abs(f.v[1]) * 0.45; } continue; } // はじける
      if (!f.from) { f.from = [o.x, o.y, o.z]; f.k = 0; } f.k += dt / 0.26; const k = Math.min(1, f.k), e = k * k; o.set(mix(f.from[0], p.x, e), mix(f.from[1], p.y + 1, e) + Math.sin(k * Math.PI) * 0.5, mix(f.from[2], p.z, e)); f.pc.in.scale.setScalar(1 - 0.55 * k); // 自分へ飛ぶ
      if (k >= 1) { f.pc.dispose(); this.fly.splice(i, 1); if (f.v) w.snd('coin', 0.6); if (f.n) popText(w, p.x, p.y + 2, p.z, '+' + f.n, 'ding'); }
    }
    const g = S[ent(0) + E.TGT], q = g >= MAXP ? ent(g) : 0; let aim = null; if (q && S[q + E.LIVE] && S[q + E.ACT] > 0 && S[q + E.ACT] < 6) { const dx = S[q] - p.x, dz = S[q + 2] - p.z; if (hyp(dx, dz) < 11) aim = Math.atan2(dx, dz); } this.cam.aim = aim; // 気づかれている敵が、画面に入るように
  },
  // 敵をたおした：ネジがはじけて、自分に飛んでくる
  fell(x) {
    const F = FIELD[this.zone], q = F && F.foe[x.t - MAXP], T = D.FOES[x.id]; if (!q || !T) return; q.back = now() + AGAIN; if (x.a !== 0 && this.S[ent(x.t) + E.LAST] < 0) return; const n = T.neji[0] + Math.floor(Math.random() * (T.neji[1] - T.neji[0] + 1)); L.earn(n); L.stat({ fk: 1 });
    for (let i = 0; i < 5; i++) { const a = rand(0, TAU), v = rand(1.4, 3.4), pc = new V.Piece(this.w, 'fx_neji', 0.36, { share: true }); pc.root.position.set(x.x, (x.y || 0) + 0.6, x.z); this.fly.push({ pc, t: -i * 0.05, v: [Math.sin(a) * v, rand(4, 6.5), Math.cos(a) * v], n: i ? 0 : n }); }
  },
  scanArea(p, b, bd) {
    if (!this.zone || this.fallen) return b; const e = ent(0), S = this.S; if (!this.tip && L.junks().length >= 3 && S[e + E.HP] < S[e + E.HPM] * 0.45) { this.tip = true; toast('あぶない！ やられると、ガラクタを半分落とすよ', 3400); }
    for (const l of this.loot) { const d = hyp(p.x - l.q.x, p.z - l.q.z) / 1.9; if (d < bd) { bd = d; b = { t: 'loot', l, id: l.id, label: '拾う', icon: l.q.junk ? 'fx_junk' + l.q.m : l.q.id }; } } return b;
  },
  tapArea(x, y) { // 敵をタップすると、その敵をねらう
    let b = 0, bd = 100 * uPx; const s = [0, 0, 0]; for (let j = 0; j < COUNT.foe; j++) { const i = MAXP + j; if (!this.S[ent(i) + E.LIVE]) continue; const p = this.view.pos(i); this.w.screen(p.x, p.y + 0.8, p.z, s); const d = hyp(s[0] - x, s[1] - y); if (s[2] && d < bd) { bd = d; b = i + 1; } }
    if (b) { In.tg = In.tg === b ? 0 : b; audio.se('target'); toast(In.tg ? 'ねらい：' + D.FOES[this.S[ent(b - 1) + E.KIND]].name : 'ねらいを自動にもどした', 900); }
  },
  take(l) {
    const q = l.q, n = this.zone, w = this.w; if (this.fallen || q.back) return; if (q.junk ? !L.pickJunk(n) : !L.pickPart(q.id)) { audio.se('miss'); toast(q.junk ? 'ガラクタは5個まで。広場の鑑定所で調べよう！' : 'パーツは200個まで。広場のお店で売ろう！'); return; }
    q.back = now() + AGAIN; this.loot.splice(this.loot.indexOf(l), 1); if (l.mk) w.mk.off(l.mk); this.fly.push({ pc: l.pc, t: 1, v: null, n: 0 }); w.snd('pick', 1, { r: q.junk ? 0 : rar(q.id) }); w.fx.stars(q.x, l.y + 0.8, q.z, 8, l.c, 3); popText(w, q.x, l.y + 1.5, q.z, q.junk ? '正体不明のガラクタ' : D.PARTS[q.id].name, 'ding');
    if (!q.junk && rar(q.id)) say('レアを見つけた！', 'ult', 1500); if (q.junk && L.junks().length >= D.JUNK_MAX) toast('ガラクタでいっぱい！ 広場の鑑定所で調べよう'); this.near = null; this.hud.near(null);
  },
  // やられた：ガラクタを半分落として、広場へ
  async down() {
    if (this.fallen) return; this.fallen = true; const z = this.zone, w = this.w, m = Math.ceil(L.junks().length / 2); this.near = null; this.hud.near(null); this.cam.aim = null; say('やられた…', 'lose', 2100); w.snd('lose', 1); if (m) L.dropJunk(m).catch((e) => console.warn(e)); await play(w, 2.4); if (this.dead) return;
    const a = V.AREA_ANG[z] * RAD, [x, y] = V.outA(z, 0, 21.5); this.clearArea(); this.place(x, y, a + Math.PI); this.cam.yaw = a + Math.PI; this.cam.first = true; this.fallen = false; this.enterZone(0); this.pads(true); if (m) toast(`ガラクタを ${m}個 落とした…`);
  },
  // ボスを倒して帰ってきた時：次の門が開く
  async openGate(n) {
    const w = this.w, land = this.land, b = land.bars[n], g = V.outA(n, 0, 28), c = gateView(land, n); this.use = 'gate'; this.pads(true); this.cam.P.set(c[0], 5.6, c[1]); this.cam.L.set(g[0], 5, g[1]); this.cam.to({ x: c[0], y: 3.1, z: c[1] }, { x: g[0], y: 2.7, z: g[1] }, 1.5); await play(w, 1.7); for (let i = 0; i < 80 && !land.has[n]; i++) await play(w, 0.25); NEXT = 0;
    if (b) {
      const o = b.position, x = o.x, z = o.z; w.snd('chain', 1); await play(w, 0.9, (t) => { o.x = x + rand(-0.05, 0.05) * (1 + t); o.z = z + rand(-0.05, 0.05) * (1 + t); if (Math.random() < 0.5) w.fx.sparks(x + rand(-2, 2), rand(1, 4), z + rand(-2, 2), 2, '#ffd35a', 4, 3, 0.4, 0.09); }); o.x = x; o.z = z; b.rotation.order = 'YXZ'; w.snd('clang', 1); w.shake(0.35);
      await play(w, 0.5, (t) => { b.rotation.x = -1.5 * t * t; }); w.snd('thud', 1); w.shake(0.7); const d = V.outA(n, 0, 25.5); w.fx.smoke(d[0], 0.3, d[1], 22, '#d9c8a8', 2.2, 1, 1.3, 1); w.mk.add(V.K.SHOCK, d[0], 0.07, d[1], 4.5, '#ffe2a8', 0.5); await play(w, 0.5); await play(w, 0.3, (t) => b.scale.setScalar(Math.max(0.01, 1 - t))); b.rotation.x = 0; b.scale.setScalar(1);
    }
    land.setOpen(n, true); newArea(); w.snd('win', 1); say(`${D.AREAS[n].full}への\n門が開いた！`, 'telop', 3000); for (let i = 0; i < 5; i++) w.later(i * 0.16, () => w.fx.chips(g[0] + rand(-2.5, 2.5), 4.6, g[1] + rand(-1, 1), 14, ['#ffcf33', '#ff7a1f', '#2f8fe0', '#ec3f98', '#3fae5a'], 4, 4, 0.13, 1.8)); await play(w, 2.2); if (this.dead) return; this.use = null; this.cam.free(1.2); this.pads(true);
  },
});
USE.loot = (s, b) => s.take(b.l);

// ============================================================
//  ボス（扉・1人で挑む・ごほうび・設計図）
// ============================================================
const oweKey = () => 'boss_' + C.uid;
USE.boss = async (s, b) => {
  const n = +b.id.replace(/\D/g, ''), won = !!C.me.pg['b' + n], id = D.DRAWS['b' + n].ids[0], body = `<div class="panel paper finfo" style="margin:0"><div class="sm" style="margin-bottom:4px"><b style="color:var(--org2)">${won ? '倒すと 10% で手に入る' : 'はじめて倒すと、かならず手に入る'}</b></div>${partInfo(id)}</div><table class="st" style="margin-top:10px"><tr><td>ごほうび</td><td><span class="nj">${num(won ? D.NEJI.boss2 : D.NEJI.boss1)}</span>${won ? '' : '　と　設計図のかけら'}</td></tr><tr><td>自分の総合力</td><td>${D.powerOf(myParts()).toFixed(1)}</td></tr></table><p class="sm c" style="margin-top:8px">ロボがこわれても、戦いのあとで元にもどります</p>`;
  const i = await ask(D.BOSS[10 + n].name, body, ['1人で挑む', ...(USE.coop ? [['仲間と挑む', 'bl']] : [])], { x: true, w: 680 }); if (i === 0) bossGo(n).catch(fail); else if (i === 1) USE.coop(n);
};
export async function bossGo(n) {
  const s = isle(), q = LAND.spots['boss' + n], c = myCol(), seed = (Math.random() * 1e9) | 0; if (s && q) { s.out = [q.x, q.z, q.d]; s.cam.yaw = q.d; } await needAll(['foes', V.stageFile(n - 1)], '扉をあけています…'); screen('');
  setScene(new Fight({ cfg: { mode: 'boss', boss: 10 + n, stage: n - 1, seed, players: [{ parts: myParts(), team: 0 }], items: bossItems(10 + n, seed) }, who: [{ name: C.name, a: c[0], b: c[1] }], me: 0, cpus: {}, bgm: 'boss', noShift: true, onFrame: (dt, f) => { if (f.view.over && !f.rw) f.rw = reward(n, f.view.A[H.WIN] === 0); }, onEnd: (r) => bossEnd(n, r).catch(fail), end: () => toIsle() }));
}
// ごほうび。電波が切れて書けなかった時は、次に島へ来た時にもう一度ためす
async function reward(n, win) {
  if (!win) return {}; const first = !C.me.pg['b' + n], nj = first ? D.NEJI.boss1 : D.NEJI.boss2; L.earn(nj); L.stat({ bk: 1 }); store.set(oweKey(), { n, first });
  try { const q = await (first ? L.bossFirst(n) : L.bossDraw(n)); store.set(oweKey(), null); return { first, nj, id: q && q.id ? +q.id : 0 }; } catch (e) { console.warn(e); return { first, nj, id: 0, late: true }; }
}
async function oweBoss(back) {
  const o = store.get(oweKey(), null); if (!o) return ''; if ((o.first && C.me.pg['b' + o.n]) || (back && back.k === 'bo')) { store.set(oweKey(), null); return ''; }
  try { const q = await (o.first ? L.bossFirst(o.n) : L.bossDraw(o.n)); store.set(oweKey(), null); return q && q.id ? `前のボス戦のごほうび：<b>${esc(D.PARTS[+q.id].name)}</b>` : ''; } catch (e) { console.warn(e); return ''; }
}
async function bossEnd(n, r, p) { // p=部屋（1人の時は無し）
  const f = Game.scene, w = f.w, q = (await f.rw) || {}; if (Game.scene !== f) return;
  if (q.id) { const o = f.view.r[f.me].root, d = o.rotation.y, x = o.position.x + Math.sin(d) * 0.7, z = o.position.z + Math.cos(d) * 0.7, c = myCol(), pc = new V.Piece(w, q.id, 1.05, { a: c[0], b: c[1] }); pc.root.position.set(x, 2.2, z); pc.in.rotation.y = d; const spin = () => { pc.in.rotation.y += 0.02; w.later(0.016, spin); }; spin(); await reveal(f, q.id, x, 2.2, z, pc); if (Game.scene !== f) return; }
  if (q.first) { await plan(n); if (Game.scene !== f) return; if (D.openAreas().includes(n + 1)) NEXT = n + 1; } f.o.noShift = false;
  const note = !r.win ? `ヒント：${D.BOSS[10 + n].hint}` : q.late ? 'パーツは、電波がもどったら とどきます' : q.id ? `<b>${esc(D.PARTS[q.id].name)}</b> を手に入れた！` : '今回は、パーツは出なかった（10%）';
  result(r, { note, neji: r.win ? q.nj : null, ...(q.first ? { again: bossBack, againT: `<span>島へもどる${NEXT ? '<small>新しい門が開くぞ！</small>' : ''}</span>`, more: p ? [['部屋にもどる', 'rmlob', '']] : [['もう1回 戦う', 'bossre:' + n, '']] } : p ? { again: () => p.again(), againT: `<span>もう1回！<small id="rmw"></small></span>`, more: [['部屋にもどる', 'rmlob', 'bl'], ['島へもどる', 'rmout', '']] } : { again: () => bossGo(n), more: [['島へもどる', 'bossback', 'bl']] }) }); if (p) p.mark();
}
function bossBack() { if (RM.p) RM.p.close(); if (NEXT) { const a = V.AREA_ANG[NEXT] * RAD, p = V.outA(NEXT, 0, 24.6); LAND.push(p, 0.8, 0); Object.assign(HERE, { x: p[0], z: p[1], d: a, yaw: a }); } toIsle(); } // 新しい門の前に帰る
on('bossback', () => bossBack()); on('bossre', (n) => bossGo(+n).catch(fail));

// 設計図の絵。has(番号)=持っているか、neu=いま手に入れた物（線が引かれていく）
const planSvg = (has, neu) => { let g = ''; for (let i = 1; i < 20; i++) g += `M${i * 20} 0v520`; for (let i = 1; i < 26; i++) g += `M0 ${i * 20}h400`; return `<svg viewBox="0 0 400 520"><rect width="400" height="520" rx="8" fill="#1f5c9e"/><path d="${g}" stroke="#fff" stroke-opacity=".13"/><rect x="9" y="9" width="382" height="502" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2"/>${D.PLAN.map((q, i) => (q ? `<path d="${q.d}" fill="${has(i) ? 'rgba(255,255,255,.13)' : 'none'}" stroke="#fff" stroke-linejoin="round" stroke-linecap="round" ${has(i) ? 'stroke-width="4"' : 'stroke-width="2" stroke-opacity=".34" stroke-dasharray="5 8"'}${i === neu ? ' class="neu"' : ''}/>` : '')).join('')}<text x="20" y="504" fill="#fff" font-size="19" font-weight="900">天下一のロボ</text><text x="380" y="504" fill="#fff" font-size="19" font-weight="900" text-anchor="end">${D.PLAN.filter((q, i) => q && has(i)).length} / 10</text></svg>`; };
const hasPlan = (i) => !!C.me.pg['b' + i], lines = (t) => esc(t).replace(/\n/g, '<br>');
export function plan(n) { audio.se('reveal', 1); const q = D.PLAN[n]; return ask('設計図のかけらを見つけた！', `<div class="plan">${planSvg(hasPlan, n)}<div><q>${lines(q.say)}</q><p>${lines(q.note)}</p></div></div>`, ['だいじに しまう'], { w: 940 }); }
on('mplan', () => { const l = D.PLAN.map((q, i) => (q && hasPlan(i) ? `<div class="li"><b class="nob" style="width:4em">${q.name}</b><span class="sm">${lines(q.say)}</span></div>` : '')).join(''); ask('設計図', `<div class="plan">${planSvg(hasPlan)}<div class="list grow">${l || '<p>まだ1枚もありません。</p>'}<p class="sm" style="margin-top:8px">ボスをはじめて倒すと、1枚もらえます。10枚そろうと……？</p></div></div>`, ['とじる'], { w: 940 }); });

// ============================================================
//  部屋（ランク戦・友達と・みんなでボス）。つながった後の動きは、端末どうしで直接送る。Firebaseは相手さがしだけ
// ============================================================
const ICE = [...STUN, ...TURN]; export const RM = { p: null, auto: null, meter: false, busy: false }; // p=いまの部屋、auto=CPUにまかせる（試験用）
const home = () => { const s = isle(); if (s) { screen(''); s.close(); } else toIsle(); }, stand = () => { const s = isle(); if (s && !s.use) { s.use = 'room'; s.near = null; s.hud.near(null); s.pads(true); } };
const budOf = (r) => { const p = lookOf(r).parts, b = +((r && r.bd) || 0), s = p.findIndex((q) => q[0] === b); return s >= 0 && D.PARTS[p[s][0]].area ? s : p.findIndex((q) => D.PARTS[q[0]].area); }, setOf = (r, mode) => (mode === 'buddy' ? buddySet(lookOf(r).parts, budOf(r)) : lookOf(r).parts); // 相棒戦は、相棒パーツ1つと段ボール
const memOf = (u, p) => { const k = lookOf(p.r); return { u, n: p.n, r: p.r || {}, pw: Math.round(D.powerOf(k.parts)), hd: k.parts[0][0], a: k.a, b: k.b, team: 0 }; }, int = (v, a, b) => clamp(Math.round(+v) || 0, a, b), seedNew = () => (Math.random() * 1e9) | 0;
export const whereT = (q) => (q.a === 90 ? '対戦中' : q.a ? (D.AREAS[q.a] || {}).full || '島のどこか' : '広場');
// 端末どうしを直接つなぐ前の、説明と同意（1回だけ）
export async function consent() {
  if (C.me.set.ip) return true; const i = await ask('はじめてのオンライン対戦', `<p class="wrap">ラグを減らすために、対戦と協力プレイでは 端末どうしを直接つなぎます。\nその時、相手の端末に あなたの <b>IPアドレス</b>（インターネットの住所のような番号）が伝わります。</p><div class="panel paper finfo"><p class="wrap">・だいたいの地域が わかることがあります\n・本名、電話番号、くわしい住所は 伝わりません\n・いやな時も「CPUと戦う」「留守番ロボ」「1人で挑む」ボス戦で遊べます</p></div><p class="sm c">子どもだけで決めずに、おうちの人にも聞いてね</p>`, ['わかった。つないでいい', ['やめておく', '']], { w: 780 });
  if (i !== 0) return false; try { await L.setOpt('ip', true); return true; } catch (e) { fail(e); return false; }
}
// 相手から来た「試合の中身」は、そのまま信じない。落ちているパーツは、種の番号から両方で同じ物を作る
const STAGE_N = D.STAGES.length, stageNew = () => (Math.random() * STAGE_N) | 0; // 舞台の数
function safeCfg(c) {
  if (!c || !Array.isArray(c.players) || !c.players.length || c.players.length > 10) return null; const boss = c.mode === 'boss', o = { mode: boss ? 'boss' : c.mode === 'buddy' ? 'buddy' : 'gachi', stage: int(c.stage, 0, STAGE_N - 1), seed: int(c.seed, 0, 1e9), no: int(c.no, 0, 63), players: c.players.map((p) => ({ parts: cleanParts(p && p.parts), ...(p && p.team != null ? { team: int(p.team, 0, 1) } : {}) })) };
  if (boss) { o.boss = int(c.boss, 11, D.BOSS.length - 1); o.stage = o.boss - 11; o.items = bossItems(o.boss, o.seed); } else if (o.mode === 'buddy') o.items = fieldItems(o.players.length, o.seed); return o;
}
const safeWho = (w, n) => Array.from({ length: n }, (_, i) => { const q = (Array.isArray(w) && w[i]) || {}; return { name: String(q.name || '？').slice(0, 10), a: okCol(q.a, '#c99a63'), b: okCol(q.b, '#8a5a32'), cpu: !!q.cpu }; });

export class Party {
  constructor(kind, host, code, o = {}) {
    Object.assign(this, { kind, host, code, h: host ? C.uid : o.h, n: o.n || 0, mode: o.mode || 'gachi', stage: stageNew(), tm: false, lv: 2, mem: host ? [memOf(C.uid, C.pub)] : [], max: kind === 'boss' ? 4 : kind === 'rank' ? 2 : 10, state: 'lobby', f: null, ids: [], wait: new Set(), off: new Set(), want: new Set(), no: 0, mid: null, dead: false, log: [], ts: -9e9, st: -9e9 }); RM.p = this;
    const lag = Lab.lag.ms || Lab.lag.loss ? Lab.lag : null, sig = new L.Signal(code), cb = { ice: ICE, lag };
    this.net = host ? new RoomHost(sig, C.uid, { ...cb, max: this.max, open: (q) => this.join(q.id).catch(fail), leave: (q, why, was) => this.gone(q.id, was), fast: (q, b) => { const f = this.f; if (f && f.host) f.host.receive(q.id, b); }, sure: (q, m) => this.hear(q.id, m) })
      : new RoomGuest(sig, o.h, { ...cb, open: () => { loading(null); this.on = true; if (kind !== 'rank') { stand(); this.draw(); } }, fast: (b) => { const f = this.f; if (f && f.cl) { f.cl.receive(b); if (f.cl.stat.got) f.go = true; } }, sure: (m) => this.hear(o.h, m), close: (why, was) => this.cut(why, was) });
    if (kind === 'rank') this.t0 = setTimeout(() => { if (!this.mem[1] && this.state === 'lobby') this.bad(); }, 15000);
  }
  get names() { return (u) => (this.mem.find((q) => q.u === u) || {}).n || '？'; }
  // ---------- 審判役：人が入った / 出た ----------
  async join(u) {
    if (C.me.bl[u]) { this.net.kick(u); return; } const p = await L.profile(u); if (this.dead || !this.net.peers.has(u)) return; if (!p || !p.n) { this.net.kick(u); return; } // 名前とロボは、本人の申告ではなく島の記録から読む
    if (this.kind === 'boss' && this.n > 1 && !(p.bp >= this.n - 1)) { this.net.to(u, { t: 'no', m: 'この扉を、まだ開けていません' }); setTimeout(() => !this.dead && this.net.kick(u), 600); return; }
    this.mem = this.mem.filter((q) => q.u !== u); if (this.mem.length >= this.max) { const c = this.mem.findLastIndex((q) => q.cpu); if (c > 0) this.mem.splice(c, 1); } const q = memOf(u, p); q.team = this.mem.filter((x) => x.team === 0).length > this.mem.filter((x) => x.team === 1).length ? 1 : 0; const c = this.mem.findIndex((x) => x.cpu); if (c > 0) this.mem.splice(c, 0, q); else this.mem.push(q);
    if (this.kind === 'rank') { this.start().catch((e) => { fail(e); this.bad(); }); return; } audio.se('notice', 0.7); toast(`${p.n}さんが 来た！`); this.tell();
  }
  gone(u, was) {
    if (this.dead) return; const q = this.mem.find((x) => x.u === u), i = this.ids.indexOf(u), live = this.state === 'load' || this.state === 'fight'; this.mem = this.mem.filter((x) => x.u !== u); this.want.delete(u); this.wait.delete(u);
    if (this.kind === 'rank' && !(live && was)) { if (this.state === 'lobby' || this.state === 'load') this.bad(); return; } if (live && i > 0) { this.off.add(i); if (this.f && this.f.no === this.no) this.f.drop(i); this.check(); } else if (q) toast(`${q.n}さんが 部屋を出ました`); else if (!was) toast('入ろうとした人と つながりませんでした'); this.tell();
  }
  tell() { // 部屋の様子を、全員に伝える
    if (!this.host || this.kind === 'rank') return; this.net.all({ t: 'lob', n: this.n, mode: this.mode, stage: this.stage, tm: this.tm, lv: this.lv, mem: this.mem.map((q) => ({ u: q.u, n: q.n, pw: q.pw, hd: q.hd, team: q.team, cpu: !!q.cpu, w: this.want.has(q.u) })) }); this.draw(); this.mark();
  }
  // ---------- 確実に届く線から来た言葉 ----------
  hear(u, m) {
    if (this.dead) return; if (this.host) {
      if (m.t === 'ready' && m.no === this.no) { this.wait.delete(u); this.check(); } else if (m.t === 'again') { if (this.state !== 'fight') { this.want.add(u); this.tell(); } } else if (m.t === 'say') this.relay(u, m.m); else if (m.t === 'st') { const i = this.ids.indexOf(u), k = int(m.k, 0, STAMP.length - 1); if (i > 0 && this.f) { this.net.all({ t: 'st', i, k }); this.bub(i, k); } } return;
    }
    if (m.t === 'lob') { Object.assign(this, { n: int(m.n, 0, D.BOSS.length - 11), mode: m.mode === 'buddy' ? 'buddy' : 'gachi', stage: int(m.stage, 0, STAGE_N - 1), tm: !!m.tm, lv: int(m.lv, 1, 3), mem: (Array.isArray(m.mem) ? m.mem : []).slice(0, 10).map((q) => ({ u: q.u ? String(q.u).slice(0, 40) : null, n: String(q.n).slice(0, 10), pw: int(q.pw, 0, 999), hd: D.PARTS[q.hd] ? +q.hd : 1, team: q.team ? 1 : 0, cpu: !!q.cpu, w: !!q.w })) }); this.draw(); } else if (m.t === 'start') this.begin(m).catch((e) => { fail(e); this.leave(); }); else if (m.t === 'go') { if (this.f && m.no === this.no) { this.f.go = true; this.f.cl.seen = now(); this.state = 'fight'; } } else if (m.t === 'say') this.told(String(m.u), String(m.m || '').slice(0, 40)); else if (m.t === 'st') { const f = this.f, i = int(m.i, 0, 9); if (f && i !== f.me) this.bub(i, int(m.k, 0, STAMP.length - 1)); } else if (m.t === 'no') { this.close(); loading(null); ask('部屋に入れませんでした', `<p class="c">${esc(String(m.m || '').slice(0, 60))}</p>`).then(home); }
  }
  // ---------- 試合を始める（審判役） ----------
  async start() {
    if (!this.host || this.dead || this.state === 'load' || this.state === 'fight') return; const boss = this.kind === 'boss', M = this.mem; if (!boss && M.length < 2) { toast('相手がいません。合言葉を教えるか、CPUを足してね'); return; } if (this.tm && !boss && new Set(M.map((q) => q.team)).size < 2) { toast('赤と青に、1人ずつは必要です'); return; }
    this.state = 'load'; this.net.locked = true; this.want.clear(); this.off.clear(); this.no = (this.no + 1) & 63; this.ids = M.map((q) => q.u); this.wait = new Set(this.ids.filter((u, i) => i && u)); if (this.kind === 'rank') this.mid = await L.matchNew(M[1].u, this.mode === 'buddy' ? 'b' : 'g');
    const cfg = safeCfg({ mode: boss ? 'boss' : this.mode, boss: 10 + this.n, stage: this.stage, seed: seedNew(), no: this.no, players: M.map((q) => ({ parts: q.cpu ? (this.mode === 'buddy' ? buddySet(q.parts, q.bud) : q.parts) : setOf(q.r, boss ? 'gachi' : this.mode), ...(boss ? { team: 0 } : this.tm ? { team: q.team } : {}) })) }), who = M.map((q) => ({ name: q.n, a: q.a, b: q.b, cpu: !!q.cpu })), cpus = {}; M.forEach((q, i) => { if (q.cpu) cpus[i] = this.lv; });
    M.forEach((q, i) => { if (i && q.u) this.net.to(q.u, { t: 'start', me: i, mid: this.mid, cfg: { ...cfg, items: null }, who }); }); clearTimeout(this.t1); this.t1 = setTimeout(() => { if (this.state !== 'load' || !this.f || this.f.no !== this.no) return; for (const u of [...this.wait]) { const i = this.ids.indexOf(u); this.f.drop(i); } this.wait.clear(); this.check(); }, 20000); await this.fight(cfg, who, 0, cpus);
  }
  check() { const f = this.f; if (!this.host || this.state !== 'load' || !f || f.no !== this.no || this.wait.size) return; clearTimeout(this.t1); this.state = 'fight'; this.net.all({ t: 'go', no: this.no }); f.go = true; }
  // 参加側：審判役から「始める」が来た
  async begin(m) {
    const cfg = safeCfg(m.cfg), me = int(m.me, 0, 9); if (!cfg || me < 1 || me >= cfg.players.length || (cfg.mode === 'boss') !== (this.kind === 'boss')) throw new Error('試合のデータが正しくありません'); this.no = cfg.no; this.state = 'load'; this.mid = typeof m.mid === 'string' && /^[-\w]{10,40}$/.test(m.mid) ? m.mid : null;
    if (this.kind === 'rank') { const p = await L.profile(this.h), J = JSON.stringify; if (this.dead) return; if (!this.mid || cfg.mode !== this.mode || cfg.players.length !== 2 || J(cfg.players[1].parts) !== J(setOf(C.pub.r, this.mode)) || J(cfg.players[0].parts) !== J(setOf(p && p.r, this.mode))) throw new Error('相手のロボのデータが 島の記録と合いません'); }
    await this.fight(cfg, safeWho(m.who, cfg.players.length), me, {});
  }
  async fight(cfg, who, me, cpus) {
    const boss = cfg.boss, no = cfg.no; for (const e of $$('.scr', TOP)) e.remove(); const s = isle(), q = s && boss && s.zone === this.n && LAND.spots['boss' + this.n]; if (q) { s.out = [q.x, q.z, q.d]; s.cam.yaw = q.d; } const v = this.vs; if (v) { const l = V.stageFile(cfg.stage); vsSay(v, '舞台を組み立て中…'); await need(l); loaded[l].ok = true; vsSay(v, 'まもなく始まります！'); await new Promise((ok) => setTimeout(ok, Math.max(0, VS_MS - (now() - v.t)))); } else await needAll([...(boss ? ['foes'] : []), V.stageFile(cfg.stage)], boss ? '扉をあけています…' : '舞台を組み立て中…'); if (this.dead || this.no !== no) return; screen(''); const peers = {}; if (this.host) this.ids.forEach((u, i) => { if (i && u) peers[i] = u; });
    const f = new Fight({ cfg, who, me, cpus, rt: v && v.op ? { [me]: v.me.s, [1 - me]: v.op.s } : null, role: this.host ? 'host' : 'guest', peers, auto: RM.auto, bgm: boss ? 'boss' : null, noShift: !!boss, send: this.host ? (id, b, st) => this.net.fast(id, b, st) : (id, b) => this.net.fast(b), quitNote: this.host && who.filter((x) => !x.cpu).length > 1 ? 'あなたは審判役です。やめると、この試合は みんな「無効」になります' : boss ? '戦いから ぬけて、島にもどります' : 'やめると負けになります', end: () => this.leave(true), onEnd: (r) => this.end(r), onLost: (t) => this.lost(t), onFrame: (dt, x) => this.frame(dt, x) });
    f.no = no; f.go = false; f.bubs = new Map(); this.f = f; setScene(f); L.presence(90); f.hud.root.append(el(`<div class="stps">${STAMP.map((x, k) => `<button class="hud-b b sq" data-do="stamp:${k}" data-se="0">${face(k)}</button>`).join('')}</div>`)); for (const i of this.off) f.drop(i); if (this.host) this.check(); else this.net.sure({ t: 'ready', no });
  }
  frame(dt, f) {
    for (const [i, b] of f.bubs) { b.t -= dt; if (b.t <= 0) { b.d.remove(); f.bubs.delete(i); continue; } const p = f.view.r[i].root.position; f.w.screen(p.x, p.y + 2.5, p.z, _o); if (_o[2]) b.d.style.transform = `translate(${clamp(_o[0], 90 * uPx, innerWidth - 90 * uPx).toFixed(1)}px,${clamp(_o[1], 160 * uPx, innerHeight - 40).toFixed(1)}px) translate(-50%,-100%)`; }
    if (RM.meter && now() - (this.mt || 0) > 300) { this.mt = now(); let d = $('.meter', f.hud.root); if (!d) { d = el('<div class="meter"></div>'); f.hud.root.append(d); } setT(d, labText(f, this.net)); }
    if (this.kind === 'boss' && f.view.over && !f.rw) f.rw = reward(this.n, f.view.A[H.WIN] === 0);
  }
  // ---------- 結果 ----------
  end(r) {
    const f = this.f; this.state = 'end'; if (this.host) this.net.locked = false; if (this.kind === 'boss') { bossEnd(this.n, r, this).catch(fail); return; }
    const real = f.who.filter((q) => !q.cpu).length > 1, m = this.mode === 'buddy' ? 'b' : 'g', nj = D.nejiFight(r.rank, r.teams ? 2 : r.n, r.win, !real); L.earn(nj); L.stat({ [m + (r.win ? 'w' : 'l')]: real && !r.draw ? 1 : 0, ...(m === 'b' && r.win && !real ? { bc: 1 } : {}), br: r.brk, ko: r.ko });
    if (this.kind === 'rank') { this.rankEnd(r, nj); return; } const rows = r.n > 2 && !r.teams ? r.list.slice(0, 4).map((q) => [`${q.rank}位`, esc(f.who[q.i].name)]) : [];
    result(r, { neji: nj, rows, note: '<span id="rmw"></span>', again: () => this.again(), againT: 'もう1回！', more: [['部屋にもどる', 'rmlob', 'bl'], ['ぬける', 'rmout', '']] }); this.mark();
  }
  again() { if (this.dead) { home(); return; } if (this.host) this.start().catch(fail); else { this.net.sure({ t: 'again' }); toast('「もう1回！」を伝えました'); } }
  mark() { const e = $('#rmw'); if (e) e.textContent = this.host ? (this.want.size ? `${[...this.want].map(this.names).slice(0, 3).join('、')} が「もう1回！」と言っています` : '') : '部屋を作った人が「もう1回」を押すと始まります'; }
  rankEnd(r, nj) {
    const side = this.host ? 'a' : 'b', res = r.draw ? 'd' : r.win ? side : side === 'a' ? 'b' : 'a', mode = this.mode, v = this.vs; result(r, { neji: nj, rows: v ? [['相手', `${esc(v.n)}${v.op ? `<br><span class="sm">レート ${num(v.op.s)}</span>` : ''}`]] : [], note: 'レート　<span id="rkp">2人の報告を集めています…</span>', again: () => rankGo(mode), againT: 'もう1回 さがす', more: [['島へもどる', 'rmout', 'bl']] });
    L.matchEnd(this.mid, res).then((q) => { TP.t = -9e9; const e = $('#rkp'); if (!e) return; if (!q) e.textContent = '変わりません'; else if (q.wait) e.textContent = '相手の報告待ち（とどいたら入ります）'; else if (q.differ) e.textContent = '2人の報告がちがうので、入りません'; else { e.innerHTML = `${num(q.from)} → <b class="${q.d >= 0 ? 'grn' : 'red'}" style="font-size:1.5em">${num(q.to)}</b>（${q.d >= 0 ? '+' : ''}${q.d}）`; audio.se(q.d > 0 ? 'coin' : 'tap', 1); } }).catch(() => { const e = $('#rkp'); if (e) e.textContent = '電波がもどったら入ります'; }); setTimeout(() => this.close(), 2500);
  }
  // ---------- 切れた / やめる ----------
  bad() { if (this.dead) return; const mode = this.mode; this.close(); loading(null); noLink(mode); }
  cut(why, was) { // 参加側：審判役との線が切れた
    if (this.dead) return; loading(null); if (this.kind === 'rank' && this.state === 'end') { this.close(); return; } if (!was) { if (this.kind === 'rank') { this.bad(); return; } this.close(); if (why === '接続失敗') noLink(this.mode); else ask('部屋に入れませんでした', `<p class="c">${esc(why)}</p>`).then(home); return; }
    if (this.state === 'fight' && this.f && !this.f.view.over) { this.f.ended = true; this.lost('審判役との通信が切れました。\nこの試合は「無効」です（だれの成績も減りません）'); return; } const end = this.state === 'end' || (this.f && this.f.view.over && Game.scene === this.f); this.close(); if (end) toast('部屋を作った人が 部屋を閉じました'); else ask('部屋が閉じられました', '<p class="c">部屋を作った人との通信が 終わりました。</p>').then(home);
  }
  lost(t) { this.close(); screen(''); ask('通信が切れました', `<p class="wrap c">${t}</p>`, ['島へもどる']).then(home); }
  leave(quit) { const f = this.f; if (quit && this.kind === 'rank' && !this.host && this.mid && f && !f.view.over) L.matchEnd(this.mid, 'a', 1500).catch(() => {}); this.close(); home(); }
  close() { if (this.dead) return; this.dead = true; clearTimeout(this.t0); clearTimeout(this.t1); if (RM.p === this) RM.p = null; this.net.close(); if (this.host && this.kind !== 'rank') L.roomClose(this.code); }
  // ---------- 待合室 ----------
  lobby() { if (this.dead) { home(); return; } this.state = 'lobby'; stand(); if (this.host) { L.roomKeep(this.code, this.info()).catch(() => {}); this.tell(); } this.draw(); }
  info() { return { k: this.kind, m: this.mode, x: this.n }; }
  draw() {
    if (this.state !== 'lobby' || this.kind === 'rank' || this.dead) return; const me = this.host, boss = this.kind === 'boss', k = this.code, y = $('.mems') ? $('.mems').scrollTop : 0, seg = (n, list) => `<div class="tabs"${list.length > 5 ? ` style="display:grid;grid-template-columns:repeat(${Math.ceil(list.length / 2)},1fr)"` : ''}>${list.map(([v, t]) => `<button class="tab ${String(this[n]) === String(v) ? 'on' : ''}" data-do="rmset:${n}:${v}" ${me ? '' : 'disabled'}>${t}</button>`).join('')}</div>`;
    const card = (q, i) => `<button class="li ${this.tm && !boss ? 't' + q.team : ''}" data-do="rmtap:${i}" ${me && this.tm ? '' : 'data-se="0"'}>${icon(q.hd, 'ic li-ic')}<div class="grow"><b>${esc(q.n)}</b><div class="xs nob">${q.cpu ? 'CPU　' + LV_T[this.lv] : `総合力 ${q.pw}`}${i ? '' : '　審判役'}${this.want.has(q.u) || q.w ? '　<b class="red" style="display:inline;font-size:1em">もう1回！</b>' : ''}</div></div></button>`, none = `<div class="li no"><span class="sm">${boss ? '仲間を待っています' : 'あいています'}</span></div>`, cells = this.mem.map(card).join('') + none.repeat(Math.max(0, (boss ? 4 : Math.max(4, this.mem.length + (this.mem.length % 2))) - this.mem.length)), cpu = this.mem.filter((q) => q.cpu).length;
    const chat = this.log.slice(-2).map((q) => `<div class="sm nob" style="overflow:hidden"><b>${esc(q.n)}</b>　${esc(q.m)}</div>`).join('') || '<span class="sm">チームで話す</span>';
    const right = boss ? `<div class="panel paper finfo" style="margin:0"><h3>${D.BOSS[10 + this.n].name}</h3><p class="sm wrap" style="margin-top:6px">最大4人で挑めます。1人ふえるごとに、ボスのHPが70%ふえます。\nごほうびは、1人ずつ もらえます。やられた人も、だれかが倒せば もらえます。</p></div>`
      : `${seg('mode', [['gachi', 'ガチンコ戦'], ['buddy', '相棒戦']])}${seg('stage', D.STAGES.map((s) => [s.id, D.stageTag(s)]))}${seg('tm', [['false', '個人戦'], ['true', 'チーム戦']])}${me ? `<div class="row"><button class="tab" data-do="rmcpu:-" ${cpu ? '' : 'disabled'}>へらす</button><button class="tab" style="flex:1.6" data-do="rmcpu:lv">CPU ${cpu}体<br><span class="xs">強さ：${LV_T[this.lv]}</span></button><button class="tab" data-do="rmcpu:+" ${this.mem.length < this.max ? '' : 'disabled'}>足す</button></div>` : ''}`;
    screen(`<div class="panel mid" style="width:min(calc(1080*var(--u)),95vw)"><button class="x" data-do="rmout">×</button><h2 class="c">${boss ? '仲間と ボスに挑む' : '友達と対戦'}　<span class="sm">${this.mem.length} / ${this.max}人</span></h2><div class="lob"><div><div class="row sb"><div><div class="xs">合言葉（友達に教えてね）</div><b class="code">${k.slice(0, 3)} ${k.slice(3)}</b></div><button class="b bl" data-do="rminv">さそう</button></div><div class="mems scrl" style="max-height:calc(400*var(--u))">${cells}</div><button class="li" data-do="talk:team" style="min-height:calc(72*var(--u))"><div class="grow">${chat}</div><span class="tag">話す</span></button></div><div>${right}<div class="grow"></div>${me ? `<button class="b o xl w" data-do="rmgo">${boss ? '挑む！' : 'スタート！'}</button>` : '<p class="c" style="padding:calc(24*var(--u)) 0">部屋を作った人が 始めるのを待っています…</p>'}</div></div></div>`, 'dim'); if (y) $('.mems').scrollTop = y;
  }
  set(k, v) { if (!this.host) return; if (k === 'mode') this.mode = v === 'buddy' ? 'buddy' : 'gachi'; else if (k === 'stage') this.stage = int(v, 0, STAGE_N - 1); else { this.tm = v === 'true'; this.mem.forEach((q, i) => { q.team = i % 2; }); } this.tell(); }
  cpu(a) { if (!this.host || this.kind !== 'free') return; if (a === 'lv') this.lv = (this.lv % 3) + 1; else if (a === '+') { if (this.mem.length >= this.max) return; const h = this.mem.filter((q) => !q.cpu), r = rival(h.reduce((s, q) => s + q.pw, 0) / h.length, this.mem.map((q) => q.n)); this.mem.push({ u: null, cpu: true, n: r.name, parts: r.parts, bud: r.bud, a: r.a, b: r.b, hd: r.parts[0][0], pw: Math.round(D.powerOf(r.parts)), team: this.mem.filter((x) => x.team === 0).length > this.mem.filter((x) => x.team === 1).length ? 1 : 0 }); } else { const i = this.mem.findLastIndex((q) => q.cpu); if (i > 0) this.mem.splice(i, 1); } this.tell(); }
  // ---------- チームの発言とスタンプ（直接つながった線だけで送る） ----------
  say(t) { t = t.trim(); const b = D.badChat(t); if (b) throw new Error(b); if (!t || [...t].length > 40) throw new Error('40文字までです'); if (C.muted) throw new Error('発言が止められています'); if (now() - this.ts < 2000) throw new Error('2秒に1回までです'); this.ts = now(); if (this.host) this.relay(C.uid, t); else this.net.sure({ t: 'say', m: t }); }
  relay(u, m) { const q = this.mem.find((x) => x.u === u), t = now(); m = String(m || '').trim(); if (!q || !m || [...m].length > 40 || D.badChat(m) || (u !== C.uid && t - (q.ts || -9e9) < 1500)) return; q.ts = t; this.net.all({ t: 'say', u, m }); this.told(u, m); }
  told(u, m) { const q = this.mem.find((x) => x.u === u); if (!q || C.me.bl[u] || C.me.set.nochat || D.badChat(m)) return; this.log.push({ u, n: q.n, m, t: L.now() }); if (this.log.length > 40) this.log.shift(); audio.se('pop', 0.6); this.draw(); if (this.onSay) this.onSay(); }
  stamp(k) { const f = this.f; if (!f || now() - this.st < 900) return; this.st = now(); audio.se('pop', 1); if (this.host) this.net.all({ t: 'st', i: f.me, k }); else this.net.sure({ t: 'st', k }); this.bub(f.me, k); }
  bub(i, k) { const f = this.f; if (!f || !f.bubs || Game.scene !== f || !f.view.r[i]) return; const o = f.bubs.get(i); if (o) o.d.remove(); const d = el(`<div class="stp">${face(k)}<span>${STAMP[k]}</span></div>`); FXL.append(d); f.bubs.set(i, { d, t: 2.6 }); if (i !== f.me) audio.se('pop', 0.6); }
}
const _o = [0, 0, 0];
// スタンプ（段ボールの顔）
const STAMP = ['よろしく！', 'ナイス！', 'やったー！', 'くやしい！', 'ごめんね'], STAR = (x) => `<path d="M${x} 20l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1-5.4-3-5.4 3 1.1-6.1-4.5-4.2 6.1-.8z" fill="#ffcf33" stroke="#3a2417" stroke-width="2.4" stroke-linejoin="round"/>`;
const FACES = ['<circle cx="22" cy="29" r="7.5" fill="#2a1a10"/><circle cx="43" cy="30" r="4.8" fill="#d8362c" stroke="#2a1a10" stroke-width="2.4"/><path d="M19 43q13 10 26 0"/>', STAR(21) + STAR(43) + '<path d="M22 42h20q-1 9-10 9t-10-9z" fill="#d8362c"/>', '<path d="M15 32l7-7 7 7M35 32l7-7 7 7"/><path d="M20 40h24q-2 12-12 12T20 40z" fill="#d8362c"/>', '<path d="M16 24l11 6-11 6M48 24l-11 6 11 6"/><path d="M19 47q4.500-6 8.700 0t8.600 0 8.700 0"/>', '<path d="M15 30l11-4M49 30l-11-4M21 34v3M43 34v3M24 48q8-6 16 0"/><path d="M52 13q7 9 0 11-7-2 0-11z" fill="#58b0f5" stroke-width="2.4"/>'];
const face = (k) => `<svg viewBox="0 0 64 64" fill="none" stroke="#3a2417" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="54" height="46" rx="6" fill="#dcae6f"/><path d="M27 11h10v7H27z" fill="#c08c4c" stroke="none"/>${FACES[k]}</svg>`;

on('stamp', (k) => RM.p && RM.p.stamp(+k)); on('rmgo', () => RM.p && RM.p.start().catch(fail)); on('rmset', (a) => { const [k, v] = a.split(':'); RM.p && RM.p.set(k, v); }); on('rmcpu', (a) => RM.p && RM.p.cpu(a)); on('rmtap', (i) => { const p = RM.p, q = p && p.mem[+i]; if (q && p.host && p.tm) { q.team ^= 1; p.tell(); } });
on('rmlob', () => { if (RM.p) RM.p.lobby(); else home(); }); on('rmout', async () => { const p = RM.p; if (!p) { home(); return; } if (p.state === 'lobby' && p.mem.length > 1 && (await ask('部屋を出ますか？', `<p class="c">${p.host ? 'あなたが出ると、部屋は閉じます。' : 'もう一度入る時は、合言葉がいります。'}</p>`, ['やめる', ['出る', 'rd']])) !== 1) return; if (RM.p === p) p.leave(); });
on('rminv', async () => { // いま島にいる人を、さそう
  const p = RM.p; if (!p) return; const o = await L.whoNow().catch(() => ({})), l = Object.entries(o).filter(([u, q]) => u !== C.uid && !q.h && !C.me.bl[u] && !p.mem.some((m) => m.u === u)).sort((a, b) => !!C.me.fd[b[0]] - !!C.me.fd[a[0]]).slice(0, 50); if (RM.p !== p) return;
  ask('だれを さそう？', `<div class="list">${l.map(([u, q]) => `<div class="li"><div class="grow"><b>${esc(q.n)}</b>${C.me.fd[u] ? ' <span class="tag" style="background:var(--org)">フレンド</span>' : ''}<div class="xs">${whereT(q)}</div></div><button class="b y" data-inv="${esc(u)}">さそう</button></div>`).join('') || '<p class="c" style="padding:24px 0">いま島にいる人は いません。<br>合言葉を教えて、入ってもらおう！</p>'}</div>`, ['とじる'], { init: (d) => d.addEventListener('click', (e) => { const b = e.target.closest('[data-inv]'); if (!b || b.disabled || RM.p !== p) return; b.disabled = true; L.invite(b.dataset.inv, p.kind, p.code, String(p.n)).then(() => { b.textContent = 'さそった！'; audio.se('pop', 1); }, (x) => { b.disabled = false; fail(x); }); }) });
});
export async function makeRoom(kind, o = {}) { if (RM.busy) return null; if (RM.p) { if (o.to) { await L.invite(o.to, RM.p.kind, RM.p.code, String(RM.p.n)); toast('さそいを送りました'); } return RM.p; } if (!(await consent())) return null; RM.busy = true; try { const code = await L.roomOpen({ k: kind, m: o.mode || 'gachi', x: o.n || 0 }), p = new Party(kind, true, code, o); stand(); p.lobby(); if (o.to) { await L.invite(o.to, kind, code, String(o.n || 0)); toast('さそいを送りました。返事を待っています'); } return p; } catch (e) { fail(e); home(); return null; } finally { RM.busy = false; } }
export async function joinRoom(code) {
  if (RM.busy) return; if (RM.p) { toast('いまの部屋を出てから 入ってね'); return; } if (!(await consent())) return; RM.busy = true; loading('部屋をさがしています…', 0.35);
  try { const r = await L.roomGet(code); if (!r || !['free', 'boss'].includes(r.k)) throw new Error('その合言葉の部屋は 見つかりません'); if (r.h === C.uid) throw new Error('自分が作った部屋です'); if (r.v !== D.VERSION) { newVer(true).catch(() => {}); throw new Error('ゲームの版が ちがいます。両方で ゲームを開き直してね'); } if (C.me.bl[r.h]) throw new Error('ブロックしている人の部屋です'); if (r.k === 'boss' && !unlocked(+r.x)) throw new Error('まだ開けていない扉の ボスです'); loading('つないでいます…', 0.7); new Party(r.k, false, code, { h: r.h, n: +r.x || 0 }); } catch (e) { loading(null); fail(e); if (!$('.dg')) home(); } finally { RM.busy = false; }
}
// 直接つながらなかった時
async function noLink(mode) { screen(''); const i = await ask('つながりませんでした', `<p class="wrap">${HELP_CONNECT}</p><p style="margin-top:10px">いまは、留守番ロボとなら すぐ戦えます。</p>`, ['留守番ロボと戦う', ['もどる', '']], { w: 760 }); if (i === 0) idleGo(mode || 'gachi'); else home(); }
// 合言葉を入れる画面（キーボードを出さない）
let key6 = ''; const keypad = () => { stand(); key6 = ''; drawKey(); }, drawKey = () => screen(`<div class="panel mid" style="width:calc(470*var(--u))"><button class="x" data-do="rkback">×</button><h2 class="c">合言葉を入れてね</h2><div class="row ct" style="gap:calc(8*var(--u));margin-top:calc(12*var(--u))">${[0, 1, 2, 3, 4, 5].map((i) => `<span class="dg">${key6[i] || ''}</span>`).join('')}</div><div class="kp">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '消す', 0, '入る'].map((k) => `<button class="b ${k === '入る' ? 'o' : k === '消す' ? 'y' : ''}" data-do="key:${k}" ${k === '入る' && key6.length < 6 ? 'disabled' : ''}>${k}</button>`).join('')}</div></div>`, 'dim');
on('key', (k) => { if (k === '入る') { joinRoom(key6); return; } if (k === '消す') key6 = key6.slice(0, -1); else if (key6.length < 6) key6 += k; drawKey(); }); on('rmkey', () => keypad()); on('rkback', () => { const s = isle(); if (s && s.use === 'arena') drawA(); else home(); });
// さそわれた時（ほかの事をしている間は、終わるまで待つ）
async function invited(s, m) {
  if (m.k === 'no') { toast(`${(await L.profile(m.u).catch(() => null) || {}).n || '相手'}さんは、いま遊べないみたい`); return; } if (!['free', 'boss'].includes(m.k) || !/^\d{6}$/.test(m.r)) return; if (s.use || RM.p || $('.dim', TOP) || $('.dim', UI) || s.fallen) { s.calls = [...s.calls.filter((q) => q.u !== m.u), m].slice(-3); if (!m.told) { m.told = 1; toast('対戦の さそいが来ています'); } return; }
  const p = await L.profile(m.u).catch(() => null), n = int(m.m, 0, 3); if (!p || !p.n || s.dead || s.use || RM.p) return; audio.se('notice', 1); if (s.zone) s.pads(false); const i = await ask(m.k === 'boss' ? 'ボス戦の さそい！' : '対戦の 申し込み！', `<p class="c"><b class="big">${esc(p.n)}</b> さんが${m.k === 'boss' && n ? `<br>「${D.BOSS[10 + n].name}」に いっしょに挑もうと言っています` : ' 対戦したいと言っています'}</p><p class="c sm" style="margin-top:8px">総合力 ${Math.round(D.powerOf(lookOf(p.r).parts))}</p>`, ['受ける！', ['ことわる', '']]); if (s.dead) return; if (s.zone && !s.use) s.pads(true); if (i === 0) joinRoom(m.r); else L.invite(m.u, 'no').catch(() => {});
}

// ---------- 闘技場 ----------
const AR = { mode: 'gachi', g: null, b: null }, ACAM = at(23, 36, 216, 1.4, 10.4), ALOOK = at(23, 36, 216, 0, 0);
USE.arena = (s, b, all) => { if ((C.me.tu | 0) === 5 && !all) { firstDuel(s).catch(fail); return; } const q = s.land.spots.arena; s.open('arena', { x: ACAM[0], y: 3.1, z: ACAM[1] }, { x: ALOOK[0], y: 2.9, z: ALOOK[1] }, { off: 290, at: [q.x, q.z, q.d] }); drawA(); newVer().catch(() => {}); for (const m of ['g', 'b']) L.myRank(m).then((r) => { AR[m] = r; if (s.use === 'arena' && $('#arena')) drawA(); }).catch(() => {}); };
function drawA() {
  const pw = D.powerOf(myParts()), b = budOf(C.pub.r), bp = b >= 0 ? D.PARTS[myParts()[b][0]].name : '', pt = (m) => (AR[m] ? `レート ${num(AR[m].s)}${AR[m].c ? `・${AR[m].c}試合` : ''}` : '…'), box = (t, sub, h) => `<div class="panel paper finfo" style="margin:0"><div class="row sb" style="margin-bottom:8px"><h3>${t}</h3><span class="sm">${sub}</span></div>${h}</div>`;
  side('闘技場', `<div class="col scrl grow" id="arena" style="margin-top:10px;gap:calc(12*var(--u))">${box('ランク戦', `${D.CLASSES[D.classOf(pw)].name}（総合力 ${pw.toFixed(0)}）`, `<div class="row"><button class="b o grow" data-do="rkgo:gachi"><span>ガチンコ戦<small>${pt('g')}</small></span></button><button class="b o grow" data-do="rkgo:buddy"><span>相棒戦<small>${pt('b')}</small></span></button></div><div class="xs" style="margin-top:8px">1対1。どの階級の人とも当たります。20秒で見つからない時は、留守番ロボと戦います</div>`)}${box('友達と', '2〜10人', '<div class="row"><button class="b bl grow" data-do="rmnew">部屋を作る</button><button class="b bl grow" data-do="rmkey">合言葉で入る</button></div>')}
  ${box('CPUと戦う', 'ネジは半分', `<div class="tabs">${Object.entries(MODE_T).map(([k, v]) => `<button class="tab ${AR.mode === k ? 'on' : ''}" data-do="armode:${k}">${v[0]}</button>`).join('')}</div><div class="row" style="margin-top:10px">${[1, 2, 3].map((l) => `<button class="b ${['', 'gr', 'y', 'rd'][l]} grow" style="padding:0" data-do="cpgo:${l}">${LV_T[l]}</button>`).join('')}</div>`)}<div class="xs c">相棒パーツ：${bp ? `<b>${esc(bp)}</b>（ガレージで変えられます）` : 'まだありません（段ボールだけで出ます）'}</div></div>`, '', 560);
}
on('armode', (m) => { AR.mode = m; drawA(); }); on('rmnew', () => makeRoom('free', { mode: AR.mode })); on('rkgo', (m) => rankGo(m)); on('cpgo', (l) => { const pw = D.powerOf(myParts()); duel({ mode: AR.mode, lv: +l, foe: rival(pw + [0, -3, 0, 2][+l]), note: `CPU（${LV_T[+l]}）との対戦` }); }); on('ishome', () => home()); on('isgar', () => { screen(''); garage(); });
// 総合力が だいたい同じになるCPUのロボ
function rival(pow, used = []) { const p = randRobo(0), want = Math.max(0, ((pow - 100) / 100) * 6), l = p.filter((q) => D.PARTS[q[0]].area); for (const q of l) q[1] = clamp(Math.round(want / l.length / D.RARITY[rar(q[0])].grow), 0, 20); const n = CPU_NAMES.filter((x) => !used.includes(x)), w = cpuWho((Math.random() * 14) | 0, pick(n.length ? n : CPU_NAMES)), s = [0, 1, 2, 3, 4, 5].filter((i) => D.PARTS[p[i][0]].area); return { name: w.name, a: w.a, b: w.b, parts: p, bud: s.length ? pick(s) : -1 }; }
// CPUが動かすロボと1対1。o = { mode, lv, foe:{name,a,b,parts,bud,u:留守番ロボの持ち主}, note, again, againT }
export async function duel(o) {
  const mode = o.mode, stage = stageNew(), seed = seedNew(), c = myCol(), F1 = o.foe; await needAll([V.stageFile(stage)], '舞台を組み立て中…'); if (RM.p) return; screen('');
  const cfg = { mode, stage, seed, players: [{ parts: setOf(C.pub.r, mode) }, { parts: mode === 'buddy' ? buddySet(F1.parts, F1.bud) : F1.parts }] }; if (mode === 'buddy') cfg.items = fieldItems(2, seed);
  const f = new Fight({ cfg, who: [{ name: C.name, a: c[0], b: c[1] }, { name: F1.name, a: F1.a, b: F1.b }], me: 0, cpus: { 1: o.first ? 4 : o.lv }, auto: RM.auto, onFrame: o.first ? teach() : null, end: () => toIsle(), onEnd: (r) => { const nj = D.nejiFight(r.rank, 2, r.win, true); L.earn(nj); L.stat({ br: r.brk, ko: 0, ...(mode === 'buddy' && r.win ? { bc: 1 } : {}) }); if (F1.u) L.gift(F1.u).catch(() => {}); result(r, { neji: nj, note: o.note, again: o.again || (() => duel(o)), againT: o.againT, more: o.more || [['ロボを組みかえる', 'isgar', 'bl'], ['島へもどる', 'ishome', '']] }); if (o.end) o.end(r); } }); if (o.first) { const h = f.host.S, e = ent(1) + E.HP; h[e] = f.view.hp[1] = Math.round(h[e] * 0.6); } setScene(f); L.presence(90);
}
export const foeOf = (u, p) => { const k = lookOf(p.r); return { u, name: p.n, a: k.a, b: k.b, parts: k.parts, bud: budOf(p.r) }; };
// 留守番ロボ：同じ階級で、総合力が近い人のロボ（いなければCPU）
async function idleGo(mode) {
  loading('留守番ロボを よんでいます…', 0.5); const my = D.powerOf(myParts()); let f = null; try { const [a, onl] = await Promise.all([L.people(60), L.whoNow()]), l = a.filter((q) => q.u !== C.uid && !onl[q.u] && !C.me.bl[q.u]).map((q) => ({ q, pw: D.powerOf(lookOf(q.r).parts) })).filter((x) => mode === 'buddy' || D.classOf(x.pw) === D.classOf(my)).sort((x, y) => Math.abs(x.pw - my) - Math.abs(y.pw - my)).slice(0, 4); if (l.length) { const q = pick(l).q; f = foeOf(q.u, q); } } catch (e) { console.warn(e); } loading(null);
  duel({ mode, lv: 2, foe: f || rival(my), note: `${f ? '留守番ロボ' : 'CPU'}との対戦なので、レートは動きません`, again: () => rankGo(mode), againT: 'もう1回 さがす' });
}
// ランク戦：相手をさがす → つなぐ → 戦う
export async function rankGo(mode) {
  if (RM.busy || RM.p) { if (RM.p && RM.p.kind === 'rank') RM.p.close(); else return; } if (!(await consent())) return; RM.busy = true; const b = mode === 'buddy', pow = b ? 100 : D.powerOf(myParts()), q = L.seek(b ? 'b' : 'g', pow), t0 = now(); let why = ''; RM.stop = () => { why = 'stop'; q.cancel(); };
  screen(`<div class="panel mid c" style="width:calc(560*var(--u))"><h2>相手をさがしています…</h2><p class="sm" style="margin-top:6px">${MODE_T[mode][0]}　${b ? '' : 'どの階級の人とも当たります'}</p><div id="skt" style="font-size:calc(110*var(--u));font-weight:900;line-height:1.2;color:var(--org2)">20</div><p class="sm" style="margin-bottom:14px">見つからない時は、留守番ロボと戦います</p><button class="b w" data-do="rkstop">やめる</button></div>`, 'dim');
  const iv = setInterval(() => { const l = 20 - (now() - t0) / 1000, e = $('#skt'); if (e) e.textContent = Math.max(0, Math.ceil(l)); if (l <= 0 && !why) { why = 'time'; q.cancel(); } }, 200), r = await q.res; clearInterval(iv); RM.busy = false; RM.stop = null;
  if (!r) { if (why === 'time') { toast('相手が見つからなかったので、留守番ロボと戦います'); idleGo(mode); } else { const s = isle(); if (s && s.use === 'arena') drawA(); else home(); } return; } if (r.err) { toast(r.err); const s = isle(); if (s && s.use === 'arena') drawA(); else home(); return; }
  audio.se('notice', 1); const m = b ? 'b' : 'g', v = { b, n: r.n, t: now(), me: null, op: null, p: null, say: 'つないでいます…（10秒くらい かかることがあります）' }, p = new Party('rank', r.host, r.room, { h: r.u, mode }); p.vs = v; vsDraw(v);
  Promise.all([L.myRank(m), L.myRank(m, r.u), L.profile(r.u)]).then(([me, op, q]) => { Object.assign(v, { me, op, p: q }); if ($('#vs')) vsDraw(v); }).catch((e) => console.warn(e));
}
// 相手が見つかった時の画面：2人の名前とレートをならべる。数字は、相手の申告ではなく、島の記録から読む
const VS_MS = 3200; // つながるのが早くても、これだけは見せてから始める
function vsDraw(v) {
  const box = (t, n, q, p) => { const k = p && lookOf(p.r), s = p ? budOf(p.r) : -1, pw = k ? D.powerOf(k.parts) : 0, sub = !k ? '&nbsp;' : v.b ? (s >= 0 ? `相棒：${nameP(k.parts[s][0])}` : '段ボールだけ') : `${D.CLASSES[D.classOf(pw)].name}（総合力 ${Math.round(pw)}）`; return `<div><span class="xs">${t}</span><b class="vsn">${esc(n)}</b><div class="vsr"><small>レート</small>${q ? num(q.s) : '…'}</div><div class="sm nob">${sub}</div>${k ? miniBot(p.r) : ''}</div>`; };
  screen(`<div class="panel mid c" id="vs" style="width:calc(840*var(--u))"><h2>相手が見つかった！</h2><div class="vs">${box('あなた', C.name, v.me, C.pub)}<i>VS</i>${box('相手', v.n, v.op, v.p)}</div><p class="sm" id="vst">${v.say}</p></div>`, 'dim');
}
const vsSay = (v, t) => { v.say = t; const e = $('#vst'); if (e) e.textContent = t; };
on('rkstop', () => RM.stop && RM.stop());
// 仲間とボスに挑む
USE.coop = async (n) => { if (!(await consent())) return; stand(); const i = await ask('仲間と挑む', `<p class="c">最大4人で「${D.BOSS[10 + n].name}」に挑みます。</p>`, ['部屋を作る', ['合言葉で入る', 'bl']], { x: true }); if (i === 0) makeRoom('boss', { n }); else if (i === 1) keypad(); else home(); };

// ============================================================
//  人とのつながり（プロフィール・展示台・順位・名簿・地図・ニュース・称号・チャット・管理）
// ============================================================
const PC = new Map(); const prof0 = async (u) => { const o = PC.get(u); if (o && now() - o.t < 120000) return o.p; const p = await L.profile(u).catch(() => null); if (p) PC.set(u, { t: now(), p }); return p; }; // 2分は、読んだ物を使い回す
const wl = (st, k) => `${num((st && st[k + 'w']) || 0)}勝 ${num((st && st[k + 'l']) || 0)}敗`, miniBot = (r) => `<span class="look">${lookOf(r).parts.map((q) => icon(q[0])).join('')}</span>`, nameP = (id) => (D.PARTS[id] ? esc(D.PARTS[id].name) : '？');
const sheet = (t, body, o = {}) => { screen(`<div class="panel mid" style="width:min(calc(${o.w || 980}*var(--u)),94vw);${o.fit ? '' : 'height:calc(100% - 60*var(--u));'}display:flex;flex-direction:column"><button class="x" data-do="${o.x || 'mclose'}">×</button><div class="row sb" style="padding-right:calc(56*var(--u));margin-bottom:calc(8*var(--u))"><h2>${t}</h2>${o.r || ''}</div>${body}</div>`, 'dim'); padOn(false); }, wait0 = (t) => `<p class="c" style="padding:34px 0">${t}</p>`;

// ---------- プロフィール（空の上の台で、ロボを回して見られる） ----------
const PF = { u: null, p: null, on: null, wk: null, base: null, yaw: 0, vy: 0, drag: null, lk: true, back: null }, SKY = { x: 0, y: 64, z: 0 };
USE.man = (s, m) => prof(m.u, { pub: m.pub });
export async function prof(u, o = {}) { // o = { pub: もう読んである中身, back: 閉じた後に戻る画面 }
  let s = isle(); if (!s || s.fallen) return; const p = u === C.uid ? C.pub : o.pub || (await prof0(u)); s = isle(); if (!s) return; if (!p || !p.n) { toast('その人は 見つかりませんでした'); return; } if (s.use) s.close(); if (s.use) return;
  Object.assign(PF, { u, p, on: null, lk: true, back: o.back || null, yaw: Math.PI - 0.35, vy: 0.25, drag: null }); s.open('man', { x: SKY.x, y: SKY.y + 1.7, z: SKY.z - 5.1 }, { x: SKY.x, y: SKY.y + 0.92, z: SKY.z }, { off: 285, sec: 0.01, hideMe: true });
  const w = s.w, X = V.THREE, mesh = (g, mat, y) => { const m = new X.Mesh(g, new X.MeshStandardMaterial({ map: V.tileTex(mat[0], mat[1]), roughness: 0.75 })); m.position.y = y; m.receiveShadow = true; m.userData.own = m.userData.ownMat = true; return m; }, b = (PF.base = new X.Group()); b.add(mesh(new X.CylinderGeometry(1.35, 1.5, 0.26, 40), ['steel', '#e6d6bc'], -0.13), mesh(new X.CylinderGeometry(1.2, 0.5, 0.9, 12), ['wooddk'], -0.7)); b.position.set(SKY.x, SKY.y, SKY.z); w.scene.add(b);
  const k = lookOf(p.r); PF.wk = new V.Walker(w, { ...k, c: '#8dff9a', x: SKY.x, z: SKY.z, y: SKY.y + 2.2, d: PF.yaw }); w.play(0.32, (t) => { if (PF.wk) PF.wk.y = SKY.y + 2.2 * (1 - t * t); }, () => { if (!PF.wk || s.use !== 'man') return; PF.wk.rb.sqv = -5; w.snd('land', 0.7); w.fx.smoke(SKY.x, SKY.y + 0.1, SKY.z, 7, '#fff2d8', 0.7, 0.4, 0.6); });
  drawP(); const [onl, lk] = await Promise.all([L.whoNow().catch(() => ({})), u === C.uid ? true : L.liked(u).catch(() => true)]); if (PF.u !== u || !PF.wk) return; PF.on = onl[u] && (!onl[u].h || C.admin) ? onl[u] : null; PF.lk = !!lk; drawP();
}
const endP = () => { if (PF.wk) { PF.wk.dispose(); PF.wk = null; } if (PF.base) { PF.base.removeFromParent(); PF.base.traverse((m) => { if (m.isMesh) { m.geometry.dispose(); m.material.dispose(); } }); PF.base = null; } };
function tickP(dt, cp) { if (!PF.drag) { PF.yaw += PF.vy * dt; PF.vy += (0.25 - PF.vy) * Math.min(1, dt * 1.5); } PF.wk.sd = PF.wk.dir = PF.yaw; PF.wk.tick(dt, cp); }
function drawP() {
  const s = isle(), p = PF.p, u = PF.u; if (!s || s.use !== 'man') return; const me = u === C.uid, on = PF.on, st = p.st || {}, k = lookOf(p.r), pw = D.powerOf(k.parts), b = budOf(p.r), hi = p.hi, B = (a, t, c = '', off = false) => `<button class="b ${c} grow" style="padding:0 4px" data-do="pf:${a}" ${off ? 'disabled' : ''}>${t}</button>`, R = (...x) => `<div class="row" style="gap:calc(8*var(--u))">${x.join('')}</div>`, tr = (a, v) => `<tr><td class="nob">${a}</td><td>${v}</td></tr>`, bl = !!C.me.bl[u], fd = !!C.me.fd[u];
  const foot = me ? R(B('ti', '称号をえらぶ', 'y'), B('gar', '組み立て', 'bl')) : bl ? R(B('bl', 'ブロックをやめる', 'o')) + R(B('rep', '通報')) : (on ? `${B('vs', '対戦を申し込む', 'o w')}${R(B('team', 'チームにさそう', 'bl'), B('go', '会いに行く', 'bl'))}` : B('prac', '<span>練習試合<small>CPUが動かす「留守番ロボ」と戦う</small></span>', 'o w')) + R(B('fd', fd ? '★ フレンド' : 'フレンドになる', fd ? 'y' : ''), B('lk', PF.lk ? 'いいね！した' : 'いいね！', PF.lk ? '' : 'rd', PF.lk)) + R(B('bl', 'ブロック'), B('rep', '通報'));
  screen(`<div class="spin" id="pfs"></div><div class="panel iside" style="width:calc(520*var(--u))"><button class="x" data-do="pfx">×</button><div class="row sb"><div class="grow"><h2 class="nob" style="overflow:hidden">${esc(p.n)}</h2><div class="sm nob"><span class="tag">${esc(titleName(p.ti))}</span>　ポンコツ${p.no | 0}号</div></div><div class="c nob"><div style="color:#d2316a;font-size:calc(26*var(--u));line-height:1.1;font-weight:900">♥ ${num(p.lk || 0)}</div><div class="xs">いいね</div></div></div>
  <div class="scrl grow" style="margin:calc(8*var(--u)) 0"><div class="panel paper finfo" style="margin:0"><table class="st">${tr('いる場所', me ? 'ここ' : on ? `<b class="grn">${whereT(on)}</b>${on.i !== C.i ? `（第${on.i}島）` : ''}` : '島にいません')}${tr('総合力', `<b>${pw.toFixed(0)}</b>　${D.CLASSES[D.classOf(pw)].name}`)}${tr('相棒パーツ', b >= 0 ? nameP(k.parts[b][0]) : 'まだありません')}${tr('最高の強化', hi ? `${nameP(+hi.i)} <b class="red">+${hi.p | 0}</b>` : 'まだありません')}${tr('ガチンコ戦', wl(st, 'g'))}${tr('相棒戦', wl(st, 'b'))}${tr('外した部位', num(st.br || 0) + '個')}${tr('設計図', `${p.bp || 0} / 10枚`)}${tr('墓に入れた数', num(st.gv || 0) + '個')}</table></div>${C.admin && !me ? '<button class="b gr w" style="margin-top:calc(8*var(--u))" data-do="pf:key"><span>合いかぎを調べる<small>管理者だけに見えます</small></span></button>' : ''}</div><div class="col" style="gap:calc(9*var(--u))">${foot}</div></div>`);
  const d = $('#pfs'); d.addEventListener('pointerdown', (e) => { PF.drag = { id: e.pointerId, x: e.clientX }; try { d.setPointerCapture(e.pointerId); } catch { /* なくても動く */ } }); d.addEventListener('pointermove', (e) => { if (!PF.drag || PF.drag.id !== e.pointerId) return; const q = (e.clientX - PF.drag.x) * 0.011; PF.yaw += q; PF.vy = q * 40; PF.drag.x = e.clientX; }); for (const k2 of ['pointerup', 'pointercancel']) d.addEventListener(k2, () => { PF.drag = null; });
}
on('pfx', () => { const s = isle(), b = PF.back; PF.back = null; if (s) s.close(); if (b) b(); });
on('pf', async (a) => {
  const s = isle(), u = PF.u, p = PF.p; if (!s || s.use !== 'man' || !u) return; try {
    if (a === 'vs') { if (PF.on && PF.on.a === 90) toast('いまの対戦が終わったら とどきます'); await makeRoom('free', { to: u }); } else if (a === 'go') await visit(u); else if (a === 'prac') duel({ mode: 'gachi', lv: 2, foe: foeOf(u, p), note: `${esc(p.n)}さんの留守番ロボとの 練習試合` }); else if (a === 'ti') { s.close(); on.acts.mtitle(); } else if (a === 'gar') { s.close(); garage(); }
    else if (a === 'team') { const l = D.openAreas().filter((n) => unlocked(n) && (n === 1 || (p.bp || 0) >= n - 1)), i = await ask('どのボスに さそう？', '<p class="c">2人とも扉を開けているボスから えらべます。</p>', l.map((n) => [D.BOSS[10 + n].name, 'bl']), { x: true, w: 760 }); if (i >= 0) await makeRoom('boss', { n: l[i], to: u }); }
    else if (a === 'fd') { const v = !C.me.fd[u]; await L.friend(u, v); toast(v ? `${p.n}さんを フレンドにしました` : 'フレンドから外しました'); drawP(); } else if (a === 'lk') { PF.lk = true; drawP(); const n = await L.like(u); if (PF.u === u) { PF.p = { ...p, lk: n }; PC.delete(u); s.w.fx.stars(SKY.x, SKY.y + 1.4, SKY.z, 14, '#ff6a9a', 3); audio.se('nice', 1); drawP(); } }
    else if (a === 'bl') await blockGo(u, p.n, !C.me.bl[u]); else if (a === 'rep') await reportGo(u, p.n); else if (a === 'key') { const k = await L.A.spare(u); if ((await ask(`${esc(p.n)}さんの 合いかぎ`, `${keyBox(k, '本人かどうかを 確かめてから、教えてください。<br>題名の画面の「島へ行く」→「つづきから」→「パスワードを忘れた」で使います。')}<p class="xs c" style="margin-top:8px;overflow-wrap:anywhere">番号（Firebaseの画面で この人をさがす時に使います）<br>${esc(u)}</p>`, ['とじる', ['番号をコピー', 'bl']], { w: 760 })) === 1) copy(u); }
  } catch (e) { fail(e); drawP(); }
});
async function blockGo(u, n, v) { if (v && (await ask(`${esc(n)}さんを ブロックしますか？`, '<p class="wrap">ブロックすると、次のようになります。\n・その人のロボと発言が、見えなくなります\n・対戦の申し込みや さそいが、とどかなくなります\n・相手には 知らされません</p>', ['やめる', ['ブロックする', 'rd']])) !== 1) return; await L.block(u, v); toast(v ? 'ブロックしました' : 'ブロックをやめました'); const s = isle(); if (s && v) { s.hear(u, null); const b = s.bots.find((q) => q.u === u); if (b) { s.lose(b); s.bots = s.bots.filter((q) => q !== b); } for (const k of ['near', 'all']) CH[k] = CH[k].filter((q) => q.u !== u); drawC(); } if (s && s.use === 'man' && PF.u === u) drawP(); }
async function reportGo(u, n, m = '') { const W = ['いやな発言・言葉がよくない', '名前がよくない', 'ずるをしている', 'そのほか'], i = await ask('通報する', `<p class="c">${esc(n)}さんの、どんな所が こまりましたか？<br><span class="sm">管理者にだけ とどきます。相手には 知らされません。</span></p>${m ? `<div class="panel paper finfo">「${esc(m)}」</div>` : ''}`, W.map((t) => [t, 'y']), { x: true, w: 720 }); if (i < 0) return; await L.report(u, n, W[i], m); toast('通報しました。管理者が確かめます'); if (!C.me.bl[u]) await blockGo(u, n, true); }
// 会いに行く：同じ島の同じエリアへ。ちがう島にいる時は、その島へ移る
async function visit(u) {
  const o = await L.whoNow(), q = o[u]; if (!q || q.h) { toast('いまは 島にいません'); return; } if (q.a === 90) { toast('いま対戦中です。終わるまで待ってね'); return; } if (q.a && !unlocked(q.a)) { toast(`「${D.AREAS[q.a].full}」は、まだ行けないエリアです`); return; } if (q.i !== C.i && Object.values(o).filter((x) => x.i === q.i).length >= 20) { toast('その人のいる島は いっぱいです'); return; }
  const t = await L.posOf(q.i, q.a, u), a = t ? String(t).split(',').map(Number) : []; if (a.length < 4 || a.some((x) => !Number.isFinite(x))) { toast('見つかりませんでした'); return; } if (q.a) { await needAll([D.AREAS[q.a].file], 'エリアをひろげています…'); LAND.addArea(q.a); LAND.setOpen(q.a, true); } const s = isle(); if (!s) return; PF.back = null; s.close(); let best = null; for (const g0 of [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, 3.14]) { const g = a[2] / 100 + g0, x = Math.sin(g), z = Math.cos(g), w = [a[0] / 10 + x * 2.4, a[1] / 10 + z * 2.4], o2 = w.slice(); LAND.push(o2, 0.6, q.a); V.boundIsle(o2, LAND.open, q.a); let free = 0; while (free < 7 && !LAND.tall(o2[0] + x * free, o2[1] + z * free, 1.5, q.a)) free += 0.5; free -= hyp(o2[0] - w[0], o2[1] - w[1]) * 3; if (!best || free > best[0] + 0.6) best = [free, o2, g]; } s.warp(q.i, q.a, best[1][0], best[1][1], best[2] + Math.PI); toast(`${PF.p.n}さんの所に 着きました`);
}
const close1 = Isle.prototype.close; Isle.prototype.close = function () { const u = this.use; close1.call(this); if (!this.use && u === 'man') { endP(); this.cam.first = true; this.cam.t = 1; } }; // 空の上から戻る時は、すぐ元のカメラへ

// ---------- 今週の天下一（展示台）と順位板 ----------
const TP = { t: -9e9, w: 0, g: [], b: [], hi: [], g3: [], b3: [], go: false, bo: false }, MN = { g: 'ガチンコ戦', b: '相棒戦' }, DEMO = [[[17, 12], [13, 7], [14, 9], [23, 8], [11, 6], [12, 5]], [[111, 5], [24, 4], [120, 6], [20, 3], [15, 4], [22, 6]], [[34, 3], [37, 4], [30, 2], [33, 5], [31, 3], [32, 4]]];
async function tops() { // 1分半は使い回す。新しい週に3人そろうまでは、先週の3人
  const w = L.week(); if (TP.w === w && now() - TP.t < 90000) return TP; const [g, b, hi] = await Promise.all([L.rankTop(w, 'g', 30), L.rankTop(w, 'b', 30), L.plusTop(30)]), o = { t: now(), w, hi, g, b };
  for (const k of ['g', 'b']) { let a = o[k].slice(0, 3); o[k + 'o'] = false; if (a.length < 3) { const q = await L.rankTop(w - 1, k, 3); if (q.length) { a = q; o[k + 'o'] = true; } } const l = []; for (const q of a) { const p = await prof0(q.u); if (p) l.push({ ...q, p }); } o[k + '3'] = l; } return Object.assign(TP, o);
}
Object.assign(Isle.prototype, {
  async raise() { const t = await tops(); if (this.dead) return; drawBoard(this.land, t); for (const m in this.sets) for (const b of this.sets[m]) this.lose(b); this.sets = {}; this.flip(this.podM); if (this.use === 'podium') drawT(); },
  trio(m) { // 1〜3位のロボを、約3倍の大きさで立たせる。まだ順位が無い時は、見本のロボ
    const l = TP[m + '3'], demo = !l.length, A = (this.land.ex.podium || []).map((q) => q), src = demo ? DEMO.map((p, i) => ({ n: '見本のロボ', k: { parts: cleanParts(p), a: ['#ff5a3c', '#3aa0ff', '#5fd06a'][i], b: ['#ffd23a', '#ffffff', '#8a4bd0'][i] } })) : l;
    return src.slice(0, 3).map((q, i) => { const k = q.k || lookOf(q.p.r), bi = q.p ? budOf(q.p.r) : -1, parts = m === 'b' ? (q.p ? setOf(q.p.r, 'buddy') : buddySet(k.parts, [0, 2, 1][i])) : k.parts, b = { u: q.u, big: true, i, name: q.n, q, bi, wk: new V.Walker(this.w, { ...k, parts, c: '#ffe28a', x: A[i][0], y: A[i][1], z: A[i][2], d: Math.PI, s: 3, win: true, lod: 8 }), lbl: null }; b.lbl = el(`<div class="lbl big"><span>${i + 1}位　${esc(q.n)}</span><small>${demo ? (i ? '' : 'まだ順位がありません。最初の1位になろう！') : `${MN[m]}　レート ${num(q.s)}${bi >= 0 ? `<br>相棒：${nameP(k.parts[bi][0])}` : ''}`}</small></div>`); FXL.append(b.lbl); b.lv = true; b.fd = 1; b.wk.rb.fade(1); return b; });
  },
  flip(m) { // ガチンコ戦と相棒戦を、かわるがわる見せる
    this.podM = m; this.podT = 25; const old = this.statues; this.statues = this.sets[m] || (this.sets[m] = this.trio(m)); for (const b of old) if (!this.statues.includes(b) && b.wk) { b.wk.rb.root.visible = false; if (b.lbl) { b.lbl.style.display = 'none'; b.lv = false; } const p = b.wk; if (p.vis && p.d2 < 1600 && old.length) this.w.fx.smoke(p.x, p.y + 1.6, p.z, 9, '#fff0cc', 2.2, 1.4, 0.8); }
  },
  warp(i, a, x, z, d) { if (i !== C.i) { C.i = i; this.offShow(); this.seeShow({}); this.offShow = L.showOn((o) => this.seeShow(o)); } this.stand(x, z, d); this.cam.yaw = d; this.cam.first = true; this.enterZone(a); },
  // 自分と近くの人の、頭の上の吹き出し
  bubble(u, t) { const me = u === C.uid; if (me && !this.meT) { this.meT = el('<div class="lbl"></div>'); FXL.append(this.meT); } const m = this.men.get(u), b = me ? this.meT : m && m.lbl; if (!b) return; for (const x of $$('p', b)) x.remove(); const p = el('<p></p>'); p.textContent = t; b.prepend(p); p.animate([{ transform: 'scale(.3)' }, { transform: 'scale(1.1)', offset: 0.7 }, { transform: 'none' }], 200); setTimeout(() => p.remove(), 6500); if (!me) audio.se('pop', 0.5); },
});
function drawBoard(land, t) { // 広場の順位板の絵（黒板）
  const { cv, g, t: tx } = land.board, W = cv.width, F = (s) => `900 ${s}px "Hiragino Maru Gothic ProN","Yu Gothic UI",Meiryo,sans-serif`, fit = (s, w, z) => { let k = z; g.font = F(k); while (g.measureText(s).width > w && k > 12) g.font = F(--k); return s; }; g.fillStyle = '#1d3a2e'; g.fillRect(0, 0, W, cv.height); g.fillStyle = 'rgba(255,255,255,.035)'; for (let i = 0; i < 40; i++) g.fillRect((i * 397) % W, (i * 211) % cv.height, 190, 3); g.textBaseline = 'middle';
  [['g', 'ガチンコ戦', '#ffb347'], ['b', '相棒戦', '#7fd4ff'], ['hi', '最高の強化', '#ff9ad0']].forEach(([k, n, c], j) => { const x = 22 + j * 334, w = 312; g.textAlign = 'center'; g.fillStyle = c; g.font = F(38); g.fillText(n, x + w / 2, 40); g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, 72); g.lineTo(x + w, 72); g.stroke(); const l = (k === 'hi' ? t.hi : t[k]).slice(0, 5); if (!l.length) { g.fillStyle = 'rgba(255,255,255,.75)'; g.font = F(26); g.fillText('まだ だれもいません', x + w / 2, 200); } l.forEach((q, i) => { const y = 112 + i * 88; g.textAlign = 'left'; g.fillStyle = ['#ffd84a', '#dfe8f2', '#f0a878', '#fff', '#fff'][i]; g.font = F(44); g.fillText(i + 1, x + 4, y + 8); g.fillStyle = '#fff'; g.fillText(fit(String(q.n || '').slice(0, 10), w - 52, 32), x + 48, y - 8); g.fillStyle = c; g.fillText(fit(k === 'hi' ? `${D.PARTS[+q.i] ? D.PARTS[+q.i].name : ''} +${q.p}` : 'レート ' + num(q.s), w - 52, 25), x + 48, y + 26); }); }); tx.needsUpdate = true;
}
const place = (i) => `<span class="rk rk${i}">${i}</span>`, dateT = (t) => { const d = new Date(t + 32400000); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; }, weekT = (w) => `${dateT(D.weekStart(w))}〜${dateT(D.weekStart(w + 1) - 1)}`;
USE.podium = (s) => { const q = s.land.spots.podium; s.open('podium', { x: 0.4, y: 4.9, z: -2.6 }, { x: 0, y: 4.7, z: 18.6 }, { off: 285, at: [q.x, q.z, q.d], hideMe: true }); drawT(); s.raise().catch(fail); };
function drawT() {
  const s = isle(); if (!s || s.use !== 'podium') return; const m = s.podM, l = TP[m + '3']; side('今週の天下一', `<div class="tabs" style="margin:calc(10*var(--u)) 0">${['g', 'b'].map((k) => `<button class="tab ${m === k ? 'on' : ''}" data-do="podm:${k}">${MN[k]}</button>`).join('')}</div><p class="sm c">${TP[m + 'o'] ? `先週（${weekT(TP.w - 1)}）の3人です。今週 3人そろうと 入れかわります` : `今週（${weekT(L.week())}）。月曜の0時に 新しい週になります`}</p>
  <div class="list scrl grow" id="sgrid" style="margin-top:8px">${l.map((q, i) => `<button class="li" data-do="podp:${q.u}">${place(i + 1)}<div class="grow"><b>${esc(q.n)}</b><div class="sm">レート ${num(q.s)}　${esc(titleName(q.p.ti))}</div></div>${miniBot(q.p.r)}</button>`).join('') || wait0('まだ順位がありません。<br>ランク戦で戦うと、ここに名前が出ます。')}</div>`, `<button class="b o xl w" style="margin-top:12px" data-do="podgo"><span>${l.length ? '1位に 挑戦する！' : '見本のロボに 挑戦する'}<small>CPU（つよい）が動かします。ネジは半分</small></span></button>`, 580);
}
on('podm', (m) => { const s = isle(); if (s && s.podM !== m) s.flip(m); drawT(); }); on('podp', (u) => prof(u, { back: () => { const s = isle(); if (s) USE.podium(s); } }));
on('podgo', () => { const s = isle(); if (!s || !s.statues[0]) return; const q = s.statues[0].q, k = q.p ? foeOf(null, { ...q.p }) : { name: q.n, ...q.k, bud: 0 }; duel({ mode: s.podM === 'b' ? 'buddy' : 'gachi', lv: 3, foe: k, note: q.p ? '1位のロボに 挑戦！（CPUが動かします）' : '見本のロボとの 対戦' }); });

const RK = { tab: 'g' };
USE.rank = (s) => { const q = s.land.spots.rank, c = at(22.5, -108, 72, 1.0, 14.6), l = at(22.5, -108, 72, 0, 0); s.open('rank', { x: c[0], y: 3.7, z: c[1] }, { x: l[0], y: 3.7, z: l[1] }, { off: 285, at: [q.x, q.z, q.d], hideMe: true }); drawR(); tops().then(() => drawR()).catch(fail); };
async function drawR() {
  const s = isle(); if (!s || s.use !== 'rank') return; const k = RK.tab, l = TP[k === 'h' ? 'hi' : k], i = l.findIndex((q) => q.u === C.uid); const row = (q, j) => `<button class="li ${q.u === C.uid ? 't1' : ''}" data-do="rkp:${q.u}">${place(j + 1)}${k === 'h' ? icon(+q.i, 'ic li-ic') : ''}<div class="grow"><b>${esc(q.n)}</b><div class="sm">${k === 'h' ? `${nameP(+q.i)}` : `${num(q.c || 0)}試合`}</div></div><b class="big nob">${k === 'h' ? `<span class="red">+${q.p}</span>` : `<small class="xs">レート</small> ${num(q.s)}`}</b></button>`;
  const foot = (t) => `<div class="panel paper finfo c"><b>あなた：${t}</b><div class="xs">${k === 'h' ? '成功させた 一番高い強化で くらべます' : 'レートは、毎週月曜の0時に 1,000から始まります'}</div></div>`; side('順位板', `<div class="tabs" style="margin:calc(10*var(--u)) 0">${[['g', 'ガチンコ'], ['b', '相棒'], ['h', '最高強化']].map(([a, n]) => `<button class="tab ${a === k ? 'on' : ''}" data-do="rktab:${a}">${n}</button>`).join('')}</div><div class="list scrl grow" id="sgrid">${l.map(row).join('') || wait0(TP.w ? 'まだ だれもいません。一番乗りの チャンス！' : '順位を見ています…')}</div>`, `<div id="rkme">${foot(i >= 0 ? `${i + 1}位` : '…')}</div>`);
  if (i < 0) { const t = k === 'h' ? (C.pub.hi ? `+${C.pub.hi.p}（30位より下）` : 'まだ記録がありません') : await L.myRank(k).then((r) => (r.z ? '今週は まだ戦っていません' : `レート ${num(r.s)}（30位より下）`)).catch(() => '？'); const e = $('#rkme'); if (e && RK.tab === k) e.innerHTML = foot(t); }
}
on('rktab', (k) => { RK.tab = k; drawR(); }); on('rkp', (u) => prof(u, { back: () => { const s = isle(); if (s) USE.rank(s); } }));
// 殿堂：これまでの週の1〜3位
USE.hof = async (s) => {
  const q = s.land.spots.hof, c = at(22, 144, 324, 1.4, 8.8), l = at(22, 144, 324, 0, 0), rows = []; s.open('hof', { x: c[0], y: 3.1, z: c[1] }, { x: l[0], y: 2.3, z: l[1] }, { off: 285, at: [q.x, q.z, q.d], hideMe: true }); let w = L.week() - 1, end = false; const names = (a) => a.map((x, i) => `<span class="nob"><b class="rk${i + 1}">${i + 1}</b> ${esc(x.n)}</span>`).join('　') || '<span class="xs">なし</span>';
  const draw = () => side('殿堂', `<p class="sm" style="margin:6px 0">これまでの週の 天下一たち。</p><div class="list scrl grow" id="sgrid">${rows.map((r) => `<div class="li" style="display:block"><b>${weekT(r.w)}</b><div class="sm">ガチンコ　${names(r.g)}</div><div class="sm">相棒　${names(r.b)}</div></div>`).join('') || wait0(end ? 'まだ記録がありません。<br>今週の1〜3位が、最初に ここへのこります。' : '記録を見ています…')}${end ? '' : '<button class="b w" data-do="hofm">もっと前を見る</button>'}</div>`, '', 580);
  const more = async () => { for (let n = 0; n < 4 && !end; n++, w--) { const [g, b] = await Promise.all([L.rankTop(w, 'g', 3), L.rankTop(w, 'b', 3)]); if (s.use !== 'hof') return; if (g.length || b.length) rows.push({ w, g, b }); else if (rows.length || n === 3) end = true; } keepScroll(draw); }; on('hofm', () => more().catch(fail)); draw(); more().catch(fail);
};

// ---------- 名簿 ----------
const LS = { tab: 'on', q: '', n: 20 };
on('mlist', (t) => { if (t) { LS.tab = t; LS.n = 20; } roster().catch(fail); }); on('lsm', () => { LS.n += 20; roster().catch(fail); }); on('lsp', (u) => { screen(''); prof(u, { back: () => roster().catch(fail) }); });
async function roster() {
  const tab = LS.tab, draw = (h, r = '') => { if (!isle() || LS.tab !== tab) return; sheet('住人の名簿', `<div class="tabs">${[['on', 'いま島にいる人'], ['all', 'みんな'], ['fd', 'フレンド']].map(([k, n]) => `<button class="tab ${k === tab ? 'on' : ''}" data-do="mlist:${k}">${n}</button>`).join('')}</div>${tab === 'all' ? `<form id="lsf" class="row" style="margin-top:calc(10*var(--u))"><input type="text" id="lsq" maxlength="10" placeholder="名前でさがす" autocomplete="off" value="${esc(LS.q)}"><button class="b bl nob" type="submit">さがす</button></form>` : ''}<div class="list scrl grow" id="sgrid" style="margin-top:calc(10*var(--u))">${h}</div>`, { r: `<span class="sm">${r}</span>` }); const f = $('#lsf'); if (f) f.addEventListener('submit', (e) => { e.preventDefault(); LS.q = $('#lsq').value.trim(); $('#lsq').blur(); roster().catch(fail); }); };
  if (!$('#sgrid') || $('#sgrid').children.length < 1 || tab !== LS.was) draw(wait0('名簿を見ています…')); LS.was = tab; const onl = await L.whoNow(), vis = (u) => onl[u] && (!onl[u].h || u === C.uid || C.admin); let l;
  if (tab === 'on') l = Object.keys(onl).filter((u) => vis(u) && !C.me.bl[u]).sort((a, b) => (b === C.uid) - (a === C.uid) || !!C.me.fd[b] - !!C.me.fd[a] || (onl[a].i !== C.i) - (onl[b].i !== C.i) || onl[a].t - onl[b].t); else if (tab === 'fd') l = Object.keys(C.me.fd).sort((a, b) => !!vis(b) - !!vis(a)); else l = (LS.q ? await L.findName(LS.q) : await L.people(40)).filter((q) => !C.me.bl[q.u]).map((q) => { PC.set(q.u, { t: now(), p: q }); return q.u; });
  const all = l.length, more = all > LS.n; l = l.slice(0, LS.n); const ps = await Promise.all(l.map((u) => (u === C.uid ? C.pub : prof0(u)))), y = $('#sgrid') ? $('#sgrid').scrollTop : 0;
  draw(l.map((u, i) => { const p = ps[i]; if (!p) return ''; return `<button class="li ${u === C.uid ? 't1' : ''}" data-do="lsp:${u}">${miniBot(p.r)}<div class="grow" style="overflow:hidden"><b class="nob">${esc(p.n)}</b> <span class="tag">${esc(titleName(p.ti))}</span>${C.me.fd[u] ? ' <span class="tag" style="background:var(--org)">フレンド</span>' : ''}<div class="sm nob">ポンコツ${p.no | 0}号　総合力 ${D.powerOf(lookOf(p.r).parts).toFixed(0)}</div></div><span class="sm nob ${vis(u) ? 'grn' : ''}">${vis(u) ? `<b>● ${whereT(onl[u])}</b>` : p.t ? ago(p.t) : ''}</span></button>`; }).join('') + (more ? '<button class="b w" data-do="lsm">もっと見る</button>' : '') || wait0(tab === 'fd' ? 'まだフレンドがいません。<br>ロボをタップして「フレンドになる」を押そう。' : tab === 'all' ? '見つかりませんでした。' : 'いま島にいるのは、あなただけです。'), tab === 'all' && !LS.q ? '最近来た順' : `${all}人`); if ($('#sgrid')) $('#sgrid').scrollTop = y;
}

// ---------- 地図（エリアごとの人数と、広場の施設） ----------
on('mmap', async () => {
  const s = isle(); if (!s) return; const show = (onl) => {
    const cnt = {}; let here = 0; for (const u in onl) if (onl[u].i === C.i) { here++; cnt[onl[u].a] = (cnt[onl[u].a] || 0) + 1; } const P = (a, r) => [-Math.sin(a * RAD) * r, -Math.cos(a * RAD) * r].map((v) => v.toFixed(1)), p = s.pos, d = s.view.r[0].root.rotation.y, me = (k) => `<g transform="translate(${(-p.x).toFixed(1)} ${(-p.z).toFixed(1)}) rotate(${((-d * 180) / Math.PI).toFixed(0)}) scale(${k})"><path d="M0-9L7 8 0 4-7 8z" fill="#ff3d2a" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/></g>`, badge = (x, y, n, k = 1) => (n ? `<g transform="translate(${x} ${y}) scale(${k})"><circle r="8.5" fill="#fff" stroke="#3a2417" stroke-width="1.6"/><text y="4" font-size="11.500" fill="#d65300">${n}</text></g>` : '');
    let g = ''; for (let n = 1; n <= 10; n++) { const A = V.AREA_ANG[n], a = A - 17.4, b = A + 17.4, D1 = D.AREAS[n], open = unlocked(n), [x0, y0] = P(a, 31), [x1, y1] = P(a, 118), [x2, y2] = P(b, 118), [x3, y3] = P(b, 31), [tx, ty] = P(A, 80), [bx, by] = P(A, 101); g += `<path d="M${x0} ${y0}L${x1} ${y1}A118 118 0 0 0 ${x2} ${y2}L${x3} ${y3}A31 31 0 0 1 ${x0} ${y0}z" fill="${open ? D1.color : '#b9ab97'}" fill-opacity="${open ? 0.9 : 0.75}" stroke="#3a2417" stroke-width="1.6"/><text x="${tx}" y="${+ty + 3}" font-size="${D1.name.length > 4 ? 9.5 : 11.5}" fill="#3a2417" stroke="#fff" stroke-width="2.6">${D1.name}</text>${open ? '' : `<text x="${tx}" y="${+ty + 14}" font-size="7.500" fill="#5a4a3c">${D.openAreas().includes(n) ? 'まだ行けない' : D1.open ? 'もうすぐ開く' : '工事中'}</text>`}${badge(bx, by, cnt[n])}`; }
    const N = { kyouka0: '強化台', gacha: 'ガチャ', kantei: '鑑定所', shop: 'お店', arena: '闘技場', garage: 'ガレージ', rank: '順位板', grave: 'お墓', hof: '殿堂', podium: '今週の天下一' }, pl = Object.entries(N).map(([k, n]) => { const q = LAND.spots[k]; if (!q) return ''; const r = hyp(q.x, q.z), f = k === 'kyouka0' ? 0 : (k === 'podium' ? 18.5 : 22.5) / r, x = (-q.x * f).toFixed(1), y = (-q.z * f).toFixed(1); return `<g transform="translate(${x} ${y})"><circle r="1.5" fill="#d65300" stroke="#3a2417" stroke-width=".5"/><text y="${k === 'podium' ? -2.6 : 5}" font-size="3.300" fill="#3a2417" stroke="#fff" stroke-width="1">${n}</text></g>`; }).join('');
    sheet('島の地図', `<div class="map2"><svg viewBox="-124 -124 248 248"><circle r="121" fill="#6ec3dc" stroke="#3a2417" stroke-width="2"/>${g}<circle r="29" fill="#f3dfb2" stroke="#3a2417" stroke-width="1.8"/><text y="3" font-size="11.500" fill="#3a2417">広場</text>${me(0.9)}${badge(0, -16, cnt[0])}</svg><svg viewBox="-31 -31 62 62"><circle r="29" fill="#f3dfb2" stroke="#3a2417" stroke-width=".7"/><circle r="8" fill="none" stroke="#cdb27a" stroke-width=".5"/>${D.openAreas().map((n) => { const [x, y] = P(V.AREA_ANG[n], 27); return `<g transform="translate(${x} ${y})"><circle r="1.9" fill="${D.AREAS[n].color}" stroke="#3a2417" stroke-width=".5"/></g>`; }).join('')}${pl}${s.zone ? '' : me(0.24)}</svg></div>`, { w: 1080, r: `<span class="sm">第${C.i}島 ${here}人${cnt[90] ? `（対戦中 ${cnt[90]}人）` : ''}　島ぜんぶ ${Object.keys(onl).length}人</span>` });
  }; show({}); show(await L.whoNow().catch(() => ({})));
});

// ---------- 島のニュース・称号 ----------
const NW = { l: [], off: null, t0: 0 }, newsT = (q) => { const n = `<b>${esc(q.n)}</b>さん`; return q.k === 'plus' ? `${n}が <b>${nameP(+q.i)}</b> を <b class="red">+${q.p | 0}</b> にした！` : q.k === 'leg' ? `${n}が 伝説の <b style="color:#b37a00">${nameP(+q.i)}</b> を見つけた！` : `新しい住人 ${n}（ポンコツ${q.p | 0}号）が やってきた！`; };
const newsGo = () => { NW.t0 = L.now(); NW.off = L.newsOn((a) => { NW.l = a.slice().reverse(); for (const q of a) if (q.t > NW.t0 && q.u !== C.uid) { NW.t0 = q.t; toast(newsT(q).replace(/<[^>]+>/g, ''), 4200); audio.se('notice', 0.7); } }); };
on('mnews', () => sheet('島のニュース', `<div class="list scrl grow" id="sgrid">${NW.l.map((q) => `<div class="li r${q.k === 'new' ? 0 : rar(+q.i)}">${q.k === 'new' ? '<span class="rk">★</span>' : icon(+q.i, 'ic li-ic')}<div class="grow">${newsT(q)}</div><span class="xs nob">${ago(q.t)}</span></div>`).join('') || wait0('まだ ニュースはありません。<br>+10の成功、伝説の発見、新しい住人が ここにのります。')}</div>`, { w: 860 }));
const titleQ = () => { const l = L.items(); return { has: (id) => l.some((q) => q.i === id), best: C.pub.hi ? C.pub.hi.p : 0, st: C.me.st, pg: C.me.pg, legends: new Set(l.filter((q) => rar(q.i) === 3).map((q) => q.i)).size }; }, myTitles = () => { const q = titleQ(); return D.TITLES.filter((t) => t.ok(q)).map((t) => t.id); };
on('mtitle', () => { const got = myTitles(), cur = C.pub.ti; sheet('称号', `<p class="sm" style="margin-bottom:8px">えらんだ称号が、頭の上の名前の下に出ます。</p><div class="list scrl grow" id="sgrid">${D.TITLES.map((t) => { const ok = got.includes(t.id) || cur === t.id; return `<button class="li" ${ok ? `data-do="ttset:${t.id}"` : 'disabled style="opacity:.55"'}><span class="tag" style="${ok ? 'background:var(--org);' : ''}font-size:calc(19*var(--u))">${t.name}</span><div class="grow sm">${t.how}</div><b class="nob ${cur === t.id ? 'red' : ''}">${cur === t.id ? 'つけている' : ok ? 'つける' : 'まだ'}</b></button>`; }).join('')}</div>`, { w: 820, r: `<span class="sm">${got.length} / ${D.TITLES.length}</span>` }); });
on('ttset', async (id) => { try { await L.setTitle(id); audio.se('put'); on.acts.mtitle(); } catch (e) { fail(e); } });
function checkTitles() { const k = 'ttl_' + C.uid, old = store.get(k, ['new']), got = myTitles(), add = got.filter((x) => !old.includes(x)); if (!add.length) return; store.set(k, [...old, ...add]); toast(`称号「${add.map(titleName).join('」「')}」を 手に入れた！\nメニューの「称号」で つけられます`, 5000); audio.se('win', 1); }

// ---------- チャット（近く・島全体・チーム） ----------
const CH = { tab: 'near', near: [], all: [], c: '', offN: null, offA: null, el: null }, QUICK = ['こんにちは！', '対戦しよう！', 'ボスに行こう！', 'すごい！', 'ありがとう！', 'またね！'];
function gotC(tab, q) { const l = CH[tab]; if (C.me.bl[q.u] || l.some((x) => x.id === q.id)) return; l.push(q); if (l.length > 40) l.shift(); const s = isle(), fresh = L.now() - q.t < 9000; if (fresh && s && s.hud) { if (tab === 'near') s.bubble(q.u, q.m); s.hud.line(q, tab); if (tab === 'all' && q.u !== C.uid) audio.se('pop', 0.3); } drawC(); }
function joinC(z) { if (CH.offN) CH.offN(); CH.offN = null; CH.near = []; if (!C.me.set.nochat) { CH.c = `n${C.i}_${z}`; CH.offN = L.chatOn(CH.c, (q) => gotC('near', q)); if (!CH.offA) { CH.all = []; CH.offA = L.chatOn('all', (q) => gotC('all', q)); } } drawC(); }
function stopC() { for (const k of ['offN', 'offA']) { if (CH[k]) CH[k](); CH[k] = null; } talkX(); }
const talkX = () => { if (CH.el) { CH.el.remove(); CH.el = null; } }, team = () => (RM.p && RM.p.kind !== 'rank' ? RM.p : null);
export function talk(tab) {
  talkX(); if (C.me.set.nochat) { toast('チャットは 消しています（メニューの「設定」で もどせます）'); return; } CH.tab = tab || CH.tab; if (CH.tab === 'team' && !team()) CH.tab = 'near'; const T = [['near', '近く'], ['all', '島全体'], ...(team() ? [['team', 'チーム']] : [])];
  const d = (CH.el = el(`<div class="scr dim" style="z-index:4"><div class="panel" style="left:50%;top:calc(12*var(--u) + var(--st));transform:translateX(-50%);width:min(calc(880*var(--u)),94vw);max-height:calc(100% - 34*var(--u));display:flex;flex-direction:column"><button class="x" data-do="talkx">×</button><div class="tabs">${T.map(([k, n]) => `<button class="tab ${k === CH.tab ? 'on' : ''}" data-do="talk:${k}">${n}</button>`).join('')}</div><form id="chf" class="row" style="margin-top:calc(10*var(--u))"><input type="text" id="chi" maxlength="40" autocomplete="off" placeholder="${C.muted ? '管理者に 発言を止められています' : '40文字まで。本名・住所・学校・電話番号は 書かないでね'}" ${C.muted ? 'disabled' : ''}><button class="b o nob" type="submit" ${C.muted ? 'disabled' : ''}>送る</button></form><div class="chips">${QUICK.map((t) => `<button class="b" data-say="${t}" ${C.muted ? 'disabled' : ''}>${t}</button>`).join('')}</div><div class="list scrl grow" id="chl"></div></div></div>`)); TOP.append(d);
  const go = async (t) => { try { if (CH.tab === 'team') { if (!team()) throw new Error('部屋が なくなりました'); team().say(t); } else await L.chatSend(CH.tab === 'near' ? CH.c : 'all', t); audio.se('pop', 1); return true; } catch (e) { fail(e); return false; } };
  $('#chf').addEventListener('submit', async (e) => { e.preventDefault(); const i = $('#chi'), t = i.value; if (t.trim() && (await go(t))) i.value = ''; }); d.addEventListener('click', (e) => { const b = e.target.closest('[data-say]'); if (b) go(b.dataset.say); }); if (team()) team().onSay = drawC; drawC();
}
function drawC() { const e = CH.el && $('#chl', CH.el); if (!e) return; const l = CH.tab === 'team' ? (team() ? team().log : []) : CH[CH.tab]; e.innerHTML = l.slice(-30).reverse().map((q) => `<button class="li" ${q.u === C.uid ? 'data-se="0"' : `data-do="talkm:${esc(q.id || '')}:${esc(q.u)}"`} style="min-height:calc(60*var(--u))"><b class="nob" style="color:${q.u === C.uid ? '#1b63a8' : '#a34a00'}">${esc(q.n)}</b><div class="grow">${esc(q.m)}</div><span class="xs nob">${ago(q.t)}</span></button>`).join('') || wait0(CH.tab === 'near' ? 'まわりの人に 話しかけてみよう' : 'まだ 発言がありません'); }
on('talk', (t) => talk(t)); on('talkx', () => talkX()); on('talkm', async (a) => { const [id, u] = a.split(':'), l = CH.tab === 'team' ? (team() ? team().log : []) : CH[CH.tab], q = l.find((x) => (id ? x.id === id : x.u === u)); if (!q) return; const s = isle(), pf = s && (!s.use || s.use === 'man'), B = [...(pf ? [['プロフィール', 'bl']] : []), ['通報', 'y'], ['ブロック', 'rd']], i = await ask(`${esc(q.n)}さん`, `<div class="panel paper finfo">「${esc(q.m)}」</div>`, B, { x: true }); if (i < 0) return; const k = B[i][0]; try { if (k === 'プロフィール') { talkX(); prof(u); } else if (k === '通報') await reportGo(u, q.n, q.m); else await blockGo(u, q.n, true); } catch (e) { fail(e); } });

// ---------- 設定（島の分） ----------
const optT = { nochat: (v) => `チャット：<b>${v ? '消している' : '出す'}</b>`, hide: (v) => `オンライン表示：<b>${v ? '隠している' : '見せる'}</b>` };
on('settings', () => settings(C.me && C.name ? `<div class="panel paper finfo"><b>島の設定</b><div class="row" style="margin:8px 0">${Object.keys(optT).map((k) => `<button class="tab" data-do="opt:${k}">${optT[k](!!C.me.set[k])}</button>`).join('')}</div><div class="xs">「隠す」にすると、名簿と「さそう」に 自分が出なくなります（広場では 見えます）</div><div class="row" style="margin-top:8px"><div class="sm grow">ログインの ユーザー名<br><b>${esc(C.name)}</b></div><button class="tab" style="flex:none" data-do="mykey">合いかぎを見る</button><button class="tab" style="flex:none" data-do="mypass">パスワードを変える</button></div><div class="row" style="margin-top:8px"><div class="xs grow">自分の番号（管理者の登録に使います）<br>${esc(C.uid)}</div><button class="tab" style="flex:none" data-do="mynum">番号をコピー</button></div></div>` : '')); on('mynum', () => copy(C.uid));
on('mykey', async () => { try { const k = await L.myKey(); await ask('自分の合いかぎ', keyBox(k, '写真にとるか、紙に書いておいてね。ほかの人には 見せないでね。<br>わからなくなった時は、島の管理者も 調べられます。'), ['とじる'], { w: 720 }); } catch (e) { fail(e); } });
on('mypass', async () => {
  const say = (d, t) => { const e = $('#npe', d); e.className = 'sm c red'; e.textContent = t; }, val = (d) => $('#npw', d).value;
  const r = await ask('パスワードを変える', `<div class="row"><b class="nob">新しいパスワード</b>${passBox('npw', 'new-password')}</div><p class="sm c" id="npe" style="margin-top:calc(12*var(--u));min-height:calc(24*var(--u))">合いかぎは、今までの物がそのまま使えます。</p>`, ['やめる', ['変える', 'bl']], { w: 760, top: true, val, check: (i, d) => { const bad = i === 1 && L.passError(C.name, val(d)); if (bad) say(d, bad); return !bad; } });
  if (r.i !== 1) return; try { await L.newPass(r.v); toast('パスワードを変えました'); } catch (e) { fail(e); }
});
on('opt', async (k, b) => { try { const v = !C.me.set[k]; await L.setOpt(k, v); C.me.set[k] = v; b.innerHTML = optT[k](v); const s = isle(); if (k === 'hide') L.presence(s ? s.zone : 0); if (k === 'nochat') { if (v) { stopC(); if (s && s.hud) $('.clog', s.hud.root).replaceChildren(); } else if (s) joinC(s.zone); } } catch (e) { fail(e); } });

// ---------- 管理者の画面 ----------
const AD = { tab: 'rep', c: 'all', run: false };
on('madm', (t) => { if (!C.admin) return; if (t) AD.tab = t; adm().catch(fail); });
// この端末の読みこみ：開いてから題名の画面までの時間と、3Dの形をどこから出したか。前に開いた時の分も並べる
const took1 = (t, r) => `${r.box && !r.net ? '◎ ' : ''}${t}：題名の画面まで ${r.s.toFixed(1)}秒。3Dは、しまってある物 ${r.box ? r.box + '個' : 'なし'}${r.mem ? `、ブラウザが おぼえていた物 ${r.mem}個` : ''}、ネットから ${r.net ? `${r.net}個（${r.mb.toFixed(1)}MB）` : 'なし'}。ネットから読んだ量は、ぜんぶで ${r.all.toFixed(1)}MB。${r.kept ? `${r.kept}個を、この端末に しまいました。` : ''}${r.was ? `しまってあった ${r.was}個は、中身が ちがうか 読めないので、入れかえました。` : ''}${r.err ? `置き場所が 使えませんでした（${esc(r.err)}）。` : ''}`;
// どう開いているか。しまった物が、次に開いた時に残っていない時の手がかり（ほかのアプリの中や、プライベートブラウズでは、とじると消える事がある。プライベートブラウズの Safari では、getDirectory がことわられる）
const opened = async () => {
  const u = navigator.userAgent, v = /Version\/([\d.]+)/.exec(u), o = / OS ([\d_]+) like/.exec(u), a = [['Line/', 'LINE'], ['CriOS', 'Chrome'], ['EdgiOS', 'Edge'], ['FxiOS', 'Firefox'], ['GSA/', 'Google']].find(([k]) => u.includes(k)), os = o ? `（iPadOS ${o[1].replace(/_/g, '.')}）` : '';
  if (!/iPad|iPhone/.test(u) && !(/Mac/.test(u) && navigator.maxTouchPoints > 1)) return 'iPad では ない端末'; if (navigator.standalone) return `ホーム画面の アイコン${os}`; if (a || !v) return `${a ? a[1] : 'ほかの アプリ'}の中${os}`;
  return `Safari ${v[1]}、${await navigator.storage.getDirectory().then(() => 'ふつうの タブ', (e) => (/transient/.test(e.message) ? 'プライベートブラウズ' : `タブの種類は 分からない（${e.name}）`))}`;
};
const tookText = () => `${took1('この端末の読みこみ', took())}${Game.prev && Game.prev.s ? `<br>${took1(`前に開いた時${Game.prev.t ? `（${ago(Game.prev.t)}）` : ''}`, Game.prev)}` : ''}<br>開き方：<span id="opn"></span>`;
async function adm() {
  const tab = AD.tab, show = (h) => { if (!isle() || AD.tab !== tab) return; sheet('管理', `<div class="tabs">${[['rep', '通報'], ['say', '発言'], ['mut', '止めた人'], ['test', '試験']].map(([k, n]) => `<button class="tab ${tab === k ? 'on' : ''}" data-do="madm:${k}">${n}</button>`).join('')}</div><div class="list scrl grow" id="sgrid" style="margin-top:calc(10*var(--u))">${h}</div>`, { w: 1080 }); }, b = (a, t, c = '') => `<button class="b nob ${c}" style="padding:0 calc(12*var(--u));font-size:calc(17*var(--u))" data-do="adm:${a}">${t}</button>`; if (tab !== 'test') show(wait0('読んでいます…'));
  if (tab === 'rep') show((await L.A.reports()).map((r) => `<div class="li"><div class="grow"><b>${esc(r.n)}</b>　<span class="tag">${esc(r.w)}</span><div>${r.m ? `「${esc(r.m)}」` : '<span class="xs">発言はついていません</span>'}</div><div class="xs">${ago(r.t)}</div></div>${b('p:' + r.v, '見る')}${b(`m:${r.v}:${esc(r.n)}`, '発言を止める', 'y')}${b(`b:${r.v}:${esc(r.n)}`, '島から出す', 'rd')}${b('d:' + r.id, '確認ずみ', 'gr')}</div>`).join('') || wait0('通報はありません。'));
  else if (tab === 'say') { const cs = [['all', '島全体'], ...[0, ...D.openAreas()].map((z) => [`n${C.i}_${z}`, z ? D.AREAS[z].name : '広場'])], l = await L.A.chat(AD.c); show(`<div class="tabs">${cs.map(([k, n]) => `<button class="tab ${AD.c === k ? 'on' : ''}" style="flex:none;min-width:calc(76*var(--u))" data-do="adm:c:${k}">${n}</button>`).join('')}</div>${l.map((q) => `<div class="li"><div class="grow"><b>${esc(q.n)}</b>　${esc(q.m)}<div class="xs">${ago(q.t)}</div></div>${b(`m:${q.u}:${esc(q.n)}`, '発言を止める', 'y')}${b('x:' + q.id, '消す', 'rd')}</div>`).join('') || wait0('発言はありません。')}`); }
  else if (tab === 'mut') { const o = await L.A.muted(); show(Object.entries(o).map(([u, q]) => `<div class="li"><div class="grow"><b>${esc((q && q.n) || u)}</b><div class="sm">${q && q.b ? 'アカウントを止めています（島に入れません）' : '発言だけ 止めています'}</div></div>${b('p:' + u, '見る')}${b('u:' + u, 'もとにもどす', 'gr')}</div>`).join('') || wait0('止めた人はいません。')); }
  else { const g = Lab.lag, seg = (k, l) => `<div class="tabs grow">${l.map(([v, t]) => `<button class="tab ${String(k === 'auto' ? RM.auto : k === 'meter' ? RM.meter : g[k]) === String(v) ? 'on' : ''}" data-do="adm:s:${k}:${v}">${t}</button>`).join('')}</div>`, r = (t, s, h) => `<div class="row"><div style="width:11em"><b>${t}</b><div class="xs">${s}</div></div>${h}</div>`; show(`${r('計測の表示', '往復・ゆれ・ズレ・fps', seg('meter', [[false, 'なし'], [true, '対戦中に出す']]))}${r('わざと遅くする', '往復の時間に足す', seg('ms', [[0, 'なし'], [60, '+60'], [100, '+100'], [150, '+150ミリ秒']]))}${r('わざと捨てる', 'とどかない割合', seg('loss', [[0, 'なし'], [0.01, '1%'], [0.03, '3%']]))}${r('自分の操作', '2台を1人で試す時に', seg('auto', [[null, '自分で動かす'], [3, 'CPUにまかせる']]))}<div class="row"><button class="b grow" data-do="duo">同じ端末・2台でつなぐ試験</button>${b('t', 'データの守りの試験', 'bl')}${b('w', '確率の表を入れ直す', 'y')}</div><p class="xs">「データの守りの試験」は、不正な書きこみが こばまれるか、正しい書きこみが 通るかを、本物のデータベースで確かめます。2〜3分かかります。自分のパーツとネジは、そのままです。</p><p class="xs">${tookText()}</p><pre class="log hide" id="adl"></pre>`); opened().catch((e) => `分からない（${e.name}）`).then((t) => { const e = $('#opn'); if (e) e.textContent = t; }); }
}
on('adm', async (a) => {
  if (!C.admin) return; const [k, u, n] = a.split(':'); try {
    if (k === 'p') { screen(''); prof(u, { back: () => adm().catch(fail) }); return; } if (k === 'c') { AD.c = u; } else if (k === 's') { if (u === 'meter') RM.meter = n === 'true'; else if (u === 'auto') RM.auto = n === 'null' ? null : +n; else Lab.lag[u] = +n; }
    else if (k === 'm' || k === 'b') { if ((await ask(k === 'b' ? '島から出しますか？' : '発言を止めますか？', `<p class="c"><b>${esc(n)}</b>さん<br><span class="sm">「止めた人」から、いつでも もとにもどせます。</span></p>`, ['やめる', [k === 'b' ? '島から出す' : '止める', 'rd']])) !== 1) return; await L.A.mute(u, { n: n || '', t: L.now(), ...(k === 'b' ? { b: true } : {}) }); toast(k === 'b' ? '島から出しました' : '発言を止めました'); } else if (k === 'u') await L.A.mute(u, null); else if (k === 'd') await L.A.done(u); else if (k === 'x') await L.A.delChat(AD.c, u);
    else if (k === 'w') { if ((await ask('確率の表を 入れ直しますか？', '<p class="c">data.js の数字を変えた時に押します。</p>', ['やめる', ['入れ直す', 'y']])) !== 1) return; await L.A.setup(); toast('確率の表を入れ直しました'); } else if (k === 't') {
      if (AD.run) return; const no = (C.me.tu | 0) < 7 || !C.me.pg.ap1 || !C.me.pg.ga1 ? '先に、島の案内（無料ガチャ → 鑑定 → 強化 → はじめての対戦）を<br>さいごまで 進めてね。' : L.junks().length >= D.JUNK_MAX ? `ガラクタを ${D.JUNK_MAX}つ 持っています。<br>先に 鑑定所で 1つ しらべてね。` : L.capLeft() < 8000 ? '今日は もう たくさん ネジを かせいだので、<br>試験は 明日にしてね。' : '';
      if (no) { await ask('試験の 前に', `<p class="c">${no}</p>`, ['わかった']); return; } AD.run = true; const e = $('#adl'), log = (t) => { const x = $('#adl'); if (x) { x.classList.remove('hide'); x.textContent += t + '\n'; x.scrollIntoView({ block: 'end' }); } }; e.textContent = ''; log('始めます。画面を閉じないでね'); try { const r = await L.selfTest({ real: true, up: 40, ap: 40, ga: 10, sell: 4, every: 6, log }); log(`\n${r.ok ? '◎ 合格' : '× 不合格'}　不正な書き込み ${r.bad}回（通ってしまった ${r.badPass.length}）　正しい書き込み ${r.good}回（通らなかった ${r.goodFail.length}）`); for (const t of [...r.badPass, ...r.goodFail]) log('・' + t); log(r.same ? `自分のパーツ ${r.parts}個と ネジ ${num(r.nj)}は、そのままです` : '× 自分の持ち物が 変わっています'); } finally { AD.run = false; const s = isle(); if (s) s.quiet = 0; } return;
    }
    adm().catch(fail);
  } catch (e) { fail(e); }
});

// ---------- メニュー ----------
on('imenu', () => menu());
export function menu() {
  const s = isle(); if (!s || s.use) return; screen(`<div class="panel mid" style="width:min(calc(760*var(--u)),92vw)"><button class="x" data-do="mclose">×</button><h2 class="c">${esc(C.name)}<span class="tag" style="margin-left:10px">ポンコツ${C.pub.no}号</span></h2><div class="mgrid">${MENU.filter((m) => !m[3] || m[3]()).map(([d, n, c]) => `<button class="b ${c || ''}" data-do="${d}">${n}</button>`).join('')}</div></div>`, 'dim'); padOn(false);
}
export const MENU = [['mme', '自分のカード', 'o'], ['mlist', '住人の名簿', 'bl'], ['mmap', '島の地図', 'bl'], ['mbag', '持ち物', 'y'], ['mtitle', '称号', 'y'], ['mplan', '設計図', 'y'], ['mnews', '島のニュース'], ['settings', '設定'], ['mout', 'ログアウト'], ['madm', '管理', 'gr', () => C.admin]]; on('mme', () => { screen(''); prof(C.uid); });
on('mclose', () => { screen(''); const s = isle(); if (s && !s.use) s.pads(true); });
on('mout', async () => { if ((await ask('ログアウトしますか？', '<p class="c">持ち物や進み具合は、島に残ります。<br>もどる時は、ユーザー名とパスワードを入れてね。</p>', ['やめる', ['ログアウト', 'rd']])) !== 1) return; await title(); await L.signOut().catch(() => {}); });
let bagSel = null; on('mbag', (k) => { bagSel = k || bagSel; const l = inv(), r = myKeys(); if (!l.some((q) => q.k === bagSel)) bagSel = l[0] ? l[0].k : null; const q = l.find((x) => x.k === bagSel); keepScroll(() => screen(`<div class="panel mid" style="width:min(calc(980*var(--u)),94vw);height:calc(100% - 60*var(--u));display:flex;flex-direction:column"><button class="x" data-do="mclose">×</button><h2 class="c">持ち物　<span class="sm">${l.length} / ${D.INV_MAX}</span></h2>${grid(l, (x) => partCard(x.i, x.p, { do: 'mbag:' + x.k, on: x.k === bagSel, u: r.includes(x.k) ? '使用中' : x.late ? 'とどけ中' : '' }))}${q ? `<div class="panel paper finfo">${partInfo(q.i, q.p)}<div class="sm r">売値 ${num(D.sellOf(q.i, q.p))}ネジ</div></div>` : ''}</div>`, 'dim')); });

export const T = { login, C, L, isle, menu, F, K, G2, M2, garage, toIsle, HERE, FIELD, walkable, bossGo, plan, gateView, RM, AR, USE, makeRoom, joinRoom, rankGo, duel, Wake, idleGo, prof, PF, CH, TP, NW, talk, tops }; // 試験のための入口
if (window.PK) window.PK.isle = T;
