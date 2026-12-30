// ============================================================
//  ポンコツ天下一  対戦の通信
//  ・審判役(Host)の計算結果が正しい答え
//  ・参加側(Client)は少し先の時刻を自分で計算して、すぐ画面に出す
//  ・答えとズレたら、その時刻に戻して記録した入力で計算し直す
//  前半（まとめ方、Host、Client）はブラウザの機能を使わない
//  後半は WebRTC で端末同士を直接つなぐ部分
// ============================================================
import { step, H, E, ES, IS, BS, MAXB, OE, OB, OI, OF, MAXP, MAXM, STATE_LEN } from './sim.js';

// ---------- 状態を小さなバイナリにする ----------
let V = null, p = 0;
const w8 = (v) => { V.setUint8(p, v); p += 1; }, w16 = (v) => { V.setUint16(p, v); p += 2; }, wi = (v) => { V.setInt16(p, v); p += 2; };
const w24 = (v) => { V.setUint8(p, (v >>> 16) & 255); V.setUint16(p + 1, v & 65535); p += 3; };
const r8 = () => V.getUint8(p++), r16 = () => { const v = V.getUint16(p); p += 2; return v; }, ri = () => { const v = V.getInt16(p); p += 2; return v; };
const r24 = () => { const v = (V.getUint8(p) << 16) | V.getUint16(p + 1); p += 3; return v; };
const R = Math.round;

export function packState(G, S, dv, off) {
  V = dv; p = off;
  w16(S[H.F]); w8((S[H.OVER] ? 1 : 0) | (S[H.SD] ? 2 : 0) | (S[H.HOW] << 2)); w8(R(S[H.R] * 2));
  if (S[H.OVER]) { w8(S[H.WIN] + 1); w16(S[H.ENDF]); }
  for (let i = 0; i < G.n; i++) packRobot(S, OE + i * ES);
  const ni = G.inst.length;
  for (let k = 0; k < ni; k += 4) { let b = 0; for (let j = 0; j < 4 && k + j < ni; j++) b |= S[OI + (k + j) * IS] << (j * 2); w8(b); }
  for (let k = 0; k < ni; k += 4) { let b = 0; for (let j = 0; j < 4 && k + j < ni; j++) b |= Math.min(3, S[OI + (k + j) * IS + 5]) << (j * 2); w8(b); }
  for (let k = 0; k < ni; k++) { const o = OI + k * IS, s = S[o]; if (s === 3) continue; w16(R(S[o + 1] * 10)); if (s) { wi(S[o + 2] * 1024); wi(S[o + 3] * 1024); w8(S[o + 4]); } }
  let c = 0; const at = p; w8(0);
  for (let j = 0; j < MAXB; j++) {
    const b = OB + j * BS; if (!S[b]) continue; c++;
    w8(j); w8(S[b]); w8(S[b + 1]); w8(S[b + 2]); wi(S[b + 3] * 1024); wi(S[b + 4] * 1024); wi(S[b + 5] * 1024); wi(S[b + 6] * 256); wi(S[b + 7] * 256);
    w8(S[b + 8]); w16(R(S[b + 9] * 10)); w8(R(S[b + 10] * 10)); w16(R(S[b + 11] * 100)); w24(S[b + 12]); w8(S[b + 13]); w8(S[b + 14]); wi(S[b + 15] * 256); w8(S[b + 16] + 1); w8(S[b + 17]);
  }
  V.setUint8(at, c);
  // 柵：全部残っている / 全部ない / それ以外
  let full = 0, none = 0; for (let k = 0; k < 24; k++) { if (S[OF + k] === 200) full++; else if (S[OF + k] === 0) none++; }
  if (full === 24) w8(1); else if (none === 24) w8(0); else { w8(2); for (let k = 0; k < 24; k++) w8(S[OF + k]); }
  if (G.mobs) { let m = 0; const a2 = p; w8(0); for (let i = 0; i < MAXM; i++) { const e = OE + (MAXP + i) * ES; if (!S[e + E.KIND]) continue; m++; w8(i); packMob(S, e); } V.setUint8(a2, m); }
  return p;
}
const RARE = [E.D8, E.D9, E.D10]; // たまにしか出ない物（混線・うく・くっつく）。0でない時だけ送る
function packRobot(S, e) {
  const live = S[e + E.LIVE], kn = S[e + E.KX] !== 0 || S[e + E.KZ] !== 0, air = S[e + E.Y] !== 0 || S[e + E.VY] !== 0, act = S[e + E.ACT] !== 0;
  let cd = 0; for (let s = 0; s < 6; s++) if (S[e + E.CD + s]) cd |= 1 << s;
  const st = S[e + E.STUN] || S[e + E.INV] || S[e + E.SLOW] || S[e + E.LAND] || S[e + E.GRD] || S[e + E.CWT] || S[e + E.BUF] || S[e + E.BUFT] || S[e + E.D0] || S[e + E.D1];
  const sp = S[e + E.MWT] || S[e + E.MWB] || S[e + E.ALM] || S[e + E.DCT] || S[e + E.DCH] !== 9 || S[e + E.RJ] !== 1 || S[e + E.D2] || S[e + E.D3] || S[e + E.D4] || S[e + E.D5] || S[e + E.D6] || S[e + E.D7] || S[e + E.D8] || S[e + E.D9] || S[e + E.D10];
  const sc = S[e + E.BRK] || S[e + E.DEALT] || S[e + E.LAST] >= 0 || S[e + E.KILL] >= 0 || !live;
  w8((live ? 1 : 0) | (kn ? 2 : 0) | (air ? 4 : 0) | (act ? 8 : 0) | (cd ? 16 : 0) | (st ? 32 : 0) | (sp ? 64 : 0) | (sc ? 128 : 0));
  wi(S[e + E.X] * 1024); wi(S[e + E.Z] * 1024); wi(S[e + E.VX] * 256); wi(S[e + E.VZ] * 256); w16(S[e + E.DIR]);
  w16(R(S[e + E.HP] * 10)); w16(R(S[e + E.HPM] * 10)); w16(R(S[e + E.GAU] * 20)); w8(S[e + E.TGT] + 1); w8(S[e + E.PREV]);
  w8(S[e + E.HITN]); w8(S[e + E.HITW]); w8(S[e + E.NOH]); w8(S[e + E.CMB]); w8(S[e + E.ARM] + 1);
  for (let s = 0; s < 6; s++) w8(S[e + E.SL + s] + 1);
  if (kn) { wi(S[e + E.KX] * 256); wi(S[e + E.KZ] * 256); }
  if (air) { wi(S[e + E.Y] * 1024); wi(S[e + E.VY] * 256); }
  if (act) { w8(S[e + E.ACT]); w8(S[e + E.AF]); }
  w24(S[e + E.HM]); w8(R(S[e + E.ABO] * 100));
  if (cd) { w8(cd); for (let s = 0; s < 6; s++) if (cd & (1 << s)) w16(S[e + E.CD + s]); }
  if (st) { w8(S[e + E.STUN]); w8(S[e + E.INV]); w8(S[e + E.SLOW]); w8(S[e + E.LAND]); w8(S[e + E.GRD]); w8(S[e + E.CWT]); w8(S[e + E.BUF] | (S[e + E.BUFT] << 4)); w8(S[e + E.D0]); wi(S[e + E.D1]); }
  if (sp) { w16(S[e + E.MWT]); w8(S[e + E.MWB]); w16(S[e + E.ALM]); w8(S[e + E.DCT]); w8(S[e + E.DCH]); w8(S[e + E.RJ]); w8(S[e + E.D2]); w8(S[e + E.D3]); w8(S[e + E.D4] | (S[e + E.D6] << 3) | (S[e + E.D8] ? 32 : 0) | (S[e + E.D9] ? 64 : 0) | (S[e + E.D10] ? 128 : 0)); w8(S[e + E.D5]); w8(S[e + E.D7]); for (const k of RARE) if (S[e + k]) w8(S[e + k]); }
  if (sc) { w8(S[e + E.BRK]); w16(S[e + E.DEALT]); w8(S[e + E.LAST] + 1); w8(S[e + E.KILL] + 1); w16(S[e + E.OUTF]); w8(S[e + E.HOW]); }
}
const MOBF = []; // 敵の細かい項目（ES の後ろの方。D9 からは人だけが使う）
for (let k = E.KIND; k <= E.D8; k++) MOBF.push(k);
function packMob(S, e) {
  w8(S[e + E.LIVE] ? 1 : 0); wi(S[e + E.X] * 1024); wi(S[e + E.Y] * 1024); wi(S[e + E.Z] * 1024); wi(S[e + E.VX] * 256); wi(S[e + E.VZ] * 256); wi(S[e + E.KX] * 256); wi(S[e + E.KZ] * 256);
  w16(S[e + E.DIR]); w16(R(S[e + E.HP])); w16(R(S[e + E.HPM])); w8(S[e + E.ACT]); w16(S[e + E.AF]); w24(S[e + E.HM]); w8(S[e + E.STUN]); w8(S[e + E.TGT] + 1); w8(S[e + E.LAST] + 1); w16(S[e + E.OUTF]);
  for (const k of MOBF) wi(S[e + k]);
}
export function unpackState(G, S, dv, off) {
  V = dv; p = off; S.fill(0);
  S[H.F] = r16(); const fl = r8(); S[H.OVER] = fl & 1; S[H.SD] = fl & 2 ? 1 : 0; S[H.HOW] = fl >> 2; S[H.R] = r8() / 2; S[H.WIN] = -1;
  if (S[H.OVER]) { S[H.WIN] = r8() - 1; S[H.ENDF] = r16(); }
  for (let i = 0; i < G.n; i++) unpackRobot(S, OE + i * ES);
  for (let i = G.n; i < MAXP + MAXM; i++) { const e = OE + i * ES; S[e + E.TGT] = -1; for (let s = 0; s < 6; s++) S[e + E.SL + s] = -1; }
  const ni = G.inst.length;
  for (let k = 0; k < 100; k++) { const o = OI + k * IS; S[o] = 3; S[o + 6] = -1; }
  for (let k = 0; k < ni; k += 4) { const b = r8(); for (let j = 0; j < 4 && k + j < ni; j++) S[OI + (k + j) * IS] = (b >> (j * 2)) & 3; }
  for (let k = 0; k < ni; k += 4) { const b = r8(); for (let j = 0; j < 4 && k + j < ni; j++) S[OI + (k + j) * IS + 5] = (b >> (j * 2)) & 3; }
  for (let k = 0; k < ni; k++) { const o = OI + k * IS, s = S[o]; if (s === 3) continue; S[o + 1] = r16() / 10; if (s) { S[o + 2] = ri() / 1024; S[o + 3] = ri() / 1024; S[o + 4] = r8(); } }
  for (let i = 0; i < G.n; i++) for (let s = 0; s < 6; s++) { const k = S[OE + i * ES + E.SL + s]; if (k >= 0) S[OI + k * IS + 6] = i; }
  const c = r8();
  for (let q = 0; q < c; q++) {
    const b = OB + r8() * BS;
    S[b] = r8(); S[b + 1] = r8(); S[b + 2] = r8(); S[b + 3] = ri() / 1024; S[b + 4] = ri() / 1024; S[b + 5] = ri() / 1024; S[b + 6] = ri() / 256; S[b + 7] = ri() / 256;
    S[b + 8] = r8(); S[b + 9] = r16() / 10; S[b + 10] = r8() / 10; S[b + 11] = r16() / 100; S[b + 12] = r24(); S[b + 13] = r8(); S[b + 14] = r8(); S[b + 15] = ri() / 256; S[b + 16] = r8() - 1; S[b + 17] = r8();
  }
  const fm = r8(); for (let k = 0; k < 24; k++) S[OF + k] = fm === 1 ? 200 : fm === 0 ? 0 : r8();
  if (G.mobs) { const m = r8(); for (let q = 0; q < m; q++) { const i = r8(); unpackMob(S, OE + (MAXP + i) * ES); } }
  return p;
}
function unpackRobot(S, e) {
  const fl = r8(); S[e + E.LIVE] = fl & 1;
  S[e + E.X] = ri() / 1024; S[e + E.Z] = ri() / 1024; S[e + E.VX] = ri() / 256; S[e + E.VZ] = ri() / 256; S[e + E.DIR] = r16();
  S[e + E.HP] = r16() / 10; S[e + E.HPM] = r16() / 10; S[e + E.GAU] = r16() / 20; S[e + E.TGT] = r8() - 1; S[e + E.PREV] = r8();
  S[e + E.HITN] = r8(); S[e + E.HITW] = r8(); S[e + E.NOH] = r8(); S[e + E.CMB] = r8(); S[e + E.ARM] = r8() - 1;
  for (let s = 0; s < 6; s++) S[e + E.SL + s] = r8() - 1;
  if (fl & 2) { S[e + E.KX] = ri() / 256; S[e + E.KZ] = ri() / 256; }
  if (fl & 4) { S[e + E.Y] = ri() / 1024; S[e + E.VY] = ri() / 256; }
  if (fl & 8) { S[e + E.ACT] = r8(); S[e + E.AF] = r8(); }
  S[e + E.HM] = r24(); S[e + E.ABO] = r8() / 100;
  if (fl & 16) { const cd = r8(); for (let s = 0; s < 6; s++) if (cd & (1 << s)) S[e + E.CD + s] = r16(); }
  if (fl & 32) { S[e + E.STUN] = r8(); S[e + E.INV] = r8(); S[e + E.SLOW] = r8(); S[e + E.LAND] = r8(); S[e + E.GRD] = r8(); S[e + E.CWT] = r8(); const b = r8(); S[e + E.BUF] = b & 15; S[e + E.BUFT] = b >> 4; S[e + E.D0] = r8(); S[e + E.D1] = ri(); }
  if (fl & 64) { S[e + E.MWT] = r16(); S[e + E.MWB] = r8(); S[e + E.ALM] = r16(); S[e + E.DCT] = r8(); S[e + E.DCH] = r8(); S[e + E.RJ] = r8(); S[e + E.D2] = r8(); S[e + E.D3] = r8(); const b = r8(); S[e + E.D4] = b & 7; S[e + E.D6] = (b >> 3) & 3; S[e + E.D5] = r8(); S[e + E.D7] = r8(); RARE.forEach((k, j) => { if (b & (32 << j)) S[e + k] = r8(); }); } else { S[e + E.DCH] = 9; S[e + E.RJ] = 1; }
  if (fl & 128) { S[e + E.BRK] = r8(); S[e + E.DEALT] = r16(); S[e + E.LAST] = r8() - 1; S[e + E.KILL] = r8() - 1; S[e + E.OUTF] = r16(); S[e + E.HOW] = r8(); } else { S[e + E.LAST] = -1; S[e + E.KILL] = -1; }
}
function unpackMob(S, e) {
  S[e + E.LIVE] = r8(); S[e + E.X] = ri() / 1024; S[e + E.Y] = ri() / 1024; S[e + E.Z] = ri() / 1024; S[e + E.VX] = ri() / 256; S[e + E.VZ] = ri() / 256; S[e + E.KX] = ri() / 256; S[e + E.KZ] = ri() / 256;
  S[e + E.DIR] = r16(); S[e + E.HP] = r16(); S[e + E.HPM] = r16(); S[e + E.ACT] = r8(); S[e + E.AF] = r16(); S[e + E.HM] = r24(); S[e + E.STUN] = r8(); S[e + E.TGT] = r8() - 1; S[e + E.LAST] = r8() - 1; S[e + E.OUTF] = r16();
  for (const k of MOBF) S[e + k] = ri();
}

// ---------- 入力の記録（1人ぶん。直近256コマ） ----------
const RING = 256, MASK = RING - 1;
class Log {
  constructor() { this.f = new Int32Array(RING).fill(-1); this.d = new Uint8Array(RING * 3); this.last = -1; }
  set(f, a, b, c) { const k = f & MASK; this.f[k] = f; this.d[k * 3] = a; this.d[k * 3 + 1] = b; this.d[k * 3 + 2] = c; if (f > this.last) this.last = f; }
  has(f) { return f >= 0 && this.f[f & MASK] === f; }
  // その時刻の入力。届いていなければ最後の入力が続くと考え、0.2秒を超えたら止まっていると考える
  get(f, out, o) {
    let g = f; if (!this.has(f)) { g = this.last; if (g < 0 || g > f || f - g > 12) { if (g > f) { g = f; while (g > f - 12 && !this.has(g)) g--; if (!this.has(g)) { out[o] = out[o + 1] = out[o + 2] = 0; return; } } else { out[o] = out[o + 1] = out[o + 2] = 0; return; } } }
    const k = (g & MASK) * 3; out[o] = this.d[k]; out[o + 1] = this.d[k + 1]; out[o + 2] = this.d[k + 2];
  }
}
export const T_INPUT = 1, T_RELAY = 2, T_STATE = 3;
const BACK = 7; // 入力は直近8コマ分をまとめて送る

// ============================================================
//  審判役
// ============================================================
export class Host {
  // o = { remote: {番号: 相手のID}, send(id, データ), now(), delay }。cfg.no = 何試合目か（前の試合の残りの荷物が、次の試合にまざらないように見分ける）
  constructor(G, S, o) {
    this.no = ((G.cfg.no || 0) & 63) << 2; this.G = G; this.S = S; this.o = o; this.n = G.n; this.delay = o.delay == null ? 2 : o.delay;
    this.logs = Array.from({ length: G.n }, () => new Log());
    this.peers = Object.entries(o.remote || {}).map(([i, id]) => ({ i: +i, id, newest: -1, ts: 0, at: 0, seen: o.now(), m: new Int8Array(30).fill(3), mi: 0, late: 0, got: 0, ack: 0 }));
    this.byId = new Map(this.peers.map((q) => [q.id, q]));
    this.inp = new Uint8Array(G.n * 3); this.buf = new ArrayBuffer(8192); this.dv = new DataView(this.buf); this.every = G.n <= 4 ? 2 : 3; this.bytes = 0; this.gone = new Set();
  }
  get frame() { return this.S[H.F]; }
  // 自分の端末にいる人やCPUの操作。審判側だけ有利にならないように2コマ遅らせる
  setLocal(i, a, b, c) { this.logs[i].set(this.S[H.F] + 1 + this.delay, a, b, c); }
  receive(id, data) {
    const q = this.byId.get(id); if (!q) return; const dv = new DataView(data); if (dv.getUint8(0) !== (T_INPUT | this.no)) return;
    const now = this.o.now(); q.seen = now; q.got++;
    const nf = dv.getUint16(1), F = this.S[H.F]; if (!q.f0) q.f0 = nf; q.ack = dv.getUint16(3); q.ts = dv.getUint16(5); q.at = now;
    const L = this.logs[q.i];
    for (let k = 0; k <= BACK; k++) { const f = nf - k; if (f <= F || f < 1 || L.has(f)) continue; const o = 7 + k * 3; L.set(f, dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2)); }
    if (nf > q.newest) q.newest = nf;
  }
  lost(q) { return q.f0 ? Math.max(0, 1 - q.got / (q.newest - q.f0 + 1)) : 0; } // 参加側も毎コマ1つ送る
  // 1コマ進めて、全員に送る
  tick(ev) {
    const { G, S, n, inp } = this, T = S[H.F] + 1;
    for (const q of this.peers) { const m = q.newest - T; q.m[q.mi++ % 30] = Math.max(-60, Math.min(60, m)); if (m < 0) q.late++; }
    for (let i = 0; i < n; i++) {
      const L = this.logs[i]; L.get(T, inp, i * 3); if (this.gone.has(i)) inp[i * 3] = inp[i * 3 + 1] = 0;
      if (!L.has(T)) { const keep = L.last; L.set(T, inp[i * 3], inp[i * 3 + 1], inp[i * 3 + 2]); L.last = keep; } // 予想で使った入力も記録して、全員に配る
    }
    step(G, S, inp, ev);
    this.broadcast(T % this.every === 0 || S[H.OVER] && T % 2 === 0);
    return S;
  }
  broadcast(withState) {
    if (!this.peers.length) return;
    const { G, S, n } = this, F = S[H.F], now = this.o.now(); V = this.dv; p = 0;
    w8((withState ? T_STATE : T_RELAY) | this.no); w16(F); const head = p; p += 5; // 宛先ごとの欄
    for (let i = 0; i < n; i++) { // みんなの入力（同じ物が続く分はまとめる）
      const L = this.logs[i], from = Math.max(1, F - 6); let to = F; while (to < F + 12 && L.has(to + 1)) to++; // すき間なく届いている所まで
      w8(to - from + 1); let f = from;
      while (f <= to) { let g = f; const k = (f & MASK) * 3, a = L.d[k], b = L.d[k + 1], c = L.d[k + 2]; while (g < to && !differs(L, g + 1, a, b, c)) g++; w8(g - f + 1); w8(a); w8(b); w8(c); f = g + 1; }
    }
    let end = p; if (withState) end = packState(G, S, this.dv, end);
    for (const q of this.peers) {
      if (this.gone.has(q.i)) continue;
      let mn = 99, sum = 0; for (let k = 0; k < 30; k++) { if (q.m[k] < mn) mn = q.m[k]; sum += q.m[k]; }
      this.dv.setInt8(head, mn); this.dv.setInt8(head + 1, R(sum / 30)); this.dv.setUint16(head + 2, q.ts); this.dv.setUint8(head + 4, Math.min(255, R(now - q.at)));
      this.o.send(q.id, this.buf.slice(0, end), withState); this.bytes += end;
    }
  }
}

// ============================================================
//  参加側
// ============================================================
const SNAP = 96;
export class Client {
  // o = { send(データ), now(), rtt(最初の見積り) }
  constructor(G, S0, me, o) {
    this.no = ((G.cfg.no || 0) & 63) << 2; this.G = G; this.me = me; this.o = o; this.n = G.n; this.S = new Float64Array(S0); this.auth = new Float64Array(S0); this.prevAuth = new Float64Array(S0);
    this.known = Array.from({ length: G.n }, () => new Log()); this.used = Array.from({ length: G.n }, () => new Log());
    this.snap = Array.from({ length: SNAP }, () => new Float64Array(STATE_LEN)); this.snapF = new Int32Array(SNAP).fill(-1); this.save();
    this.dirty = 1e9; this.newAuth = false; this.inp = new Uint8Array(G.n * 3); this.rate = 1; this.margin = 3; this.rtt = o.rtt || 60; this.jit = 5; this.seen = o.now(); this.lastAuth = 0;
    this.tmp = new Float64Array(STATE_LEN); this.stat = { own: [], opp: [], resim: 0, frames: 0, got: 0, states: 0 }; this.err = new Float64Array(MAXP * 3); this.onEvents = null; this.lastPkt = -1;
  }
  get frame() { return this.S[H.F]; }
  lost() { return this.f0 ? Math.max(0, 1 - this.stat.got / (this.f1 - this.f0 + 1)) : 0; } // 審判役は毎コマ1つ送るので、届いた数から「届かなかった割合」がわかる
  save() { const k = this.S[H.F] % SNAP; this.snap[k].set(this.S); this.snapF[k] = this.S[H.F]; }
  receive(data) {
    const dv = new DataView(data), t = dv.getUint8(0) & 3; if ((dv.getUint8(0) & 252) !== this.no || (t !== T_RELAY && t !== T_STATE)) return;
    const now = this.o.now(); this.seen = now; this.stat.got++; V = dv; p = 1; const F = r16(); if (!this.f0) this.f0 = F; this.f1 = Math.max(this.f1 || 0, F); const mn = dv.getInt8(p), av = dv.getInt8(p + 1); p += 2; const ts = r16(), hold = r8();
    if (F >= this.lastPkt) { // 時計合わせ：自分の入力が必要な時刻より少し前に届くように、進む速さを変える
      this.lastPkt = F; this.margin = mn; this.avg = av; const want = 1, er = want - mn, fast = F < this.G.pre + 60;
      this.rate = 1 + Math.max(fast ? -0.12 : -0.025, Math.min(fast ? 0.2 : 0.05, er * (fast ? 0.05 : 0.014)));
      if (ts) { const rt = (R(now) & 65535) - ts - hold, v = rt < -30000 ? rt + 65536 : rt; if (v >= 0 && v < 3000) { this.jit += (Math.abs(v - this.rtt) - this.jit) * 0.05; this.rtt += (v - this.rtt) * 0.08; } }
    }
    for (let i = 0; i < this.n; i++) {
      const cnt = r8(), from = Math.max(1, F - 6); let f = from; const to = from + cnt - 1, K = this.known[i], U = this.used[i];
      while (f <= to) {
        const len = r8(), a = r8(), b = r8(), c = r8();
        for (let g = f; g < f + len; g++) {
          if (i === this.me && g > F) continue; // 自分のまだ使われていない入力は、自分の記録が正しい
          if (!K.has(g) || (i === this.me && differs(K, g, a, b, c))) K.set(g, a, b, c);
          if (g > this.lastAuth && U.has(g) && differs(U, g, a, b, c) && g < this.dirty) this.dirty = g;
        }
        f += len;
      }
      // まだ届いていない先の時刻も、続いていると考えた中身が変わったらやり直す
      if (i !== this.me) { const q = K.last, k = (q & MASK) * 3; for (let g = Math.max(q + 1, this.lastAuth + 1); g <= this.S[H.F] && g - q <= 12; g++) if (U.has(g) && differs(U, g, K.d[k], K.d[k + 1], K.d[k + 2])) { if (g < this.dirty) this.dirty = g; break; } }
    }
    if (t === T_STATE && F > this.lastAuth) {
      this.stat.states++; this.prevAuth.set(this.auth); unpackState(this.G, this.auth, dv, p); this.lastAuth = F; this.newAuth = true;
      if (F >= this.S[H.F]) { this.S.set(this.auth); this.save(); this.dirty = 1e9; this.newAuth = false; this.jump = true; return; } // 自分の方が遅れていたら追いつく
      const k = F % SNAP; if (this.snapF[k] !== F || !same(this.snap[k], this.auth)) this.dirty = Math.min(this.dirty, F + 1);
      this.snap[k].set(this.auth); this.snapF[k] = F;
    }
  }
  // 正しい答えとズレていたら、その時刻に戻って今まで計算し直す
  fix(ev) {
    const cur = this.S[H.F], had = this.newAuth; this.newAuth = false;
    if (this.dirty > cur) { this.dirty = 1e9; if (had) this.note(0, 0); return; }
    let from = Math.max(this.dirty - 1, this.lastAuth); this.dirty = 1e9;
    if (this.snapF[from % SNAP] !== from) from = this.lastAuth; if (this.snapF[from % SNAP] !== from) return;
    const S = this.S, old = this.tmp; old.set(S); S.set(this.snap[from % SNAP]);
    for (let f = from + 1; f <= cur; f++) { this.gather(f); step(this.G, S, this.inp, ev ? (this.re.length = 0, this.re) : null); if (ev) for (const x of this.re) { x.re = true; ev.push(x); } this.save(); this.stat.resim++; }
    // 見た目のズレは0.1秒かけてなめらかに直す
    let own = 0, opp = 0;
    for (let i = 0; i < this.n; i++) {
      const e = OE + i * ES; if (!S[e + E.LIVE] && !old[e + E.LIVE]) continue; const dx = old[e] - S[e], dy = old[e + 1] - S[e + 1], dz = old[e + 2] - S[e + 2], d = Math.sqrt(dx * dx + dz * dz);
      if (i === this.me) own = d; else if (d > opp) opp = d; if (had && i !== this.me) this.stat.opp.push(d);
      const k = i * 3; if (d > 2) this.err[k] = this.err[k + 1] = this.err[k + 2] = 0; else { this.err[k] += dx; this.err[k + 1] += dy; this.err[k + 2] += dz; }
    }
    if (had) this.stat.own.push(own); this.lastOwn = own; this.lastOpp = opp;
  }
  note() { this.stat.own.push(0); for (let i = 0; i < this.n; i++) if (i !== this.me && this.S[OE + i * ES + E.LIVE]) this.stat.opp.push(0); }
  gather(f) { for (let i = 0; i < this.n; i++) { this.known[i].get(f, this.inp, i * 3); this.used[i].set(f, this.inp[i * 3], this.inp[i * 3 + 1], this.inp[i * 3 + 2]); } }
  re = [];
  // 自分の操作を入れて1コマ先へ
  tick(a, b, c, ev) {
    this.fix(ev);
    const f = this.S[H.F] + 1; this.known[this.me].set(f, a, b, c); this.gather(f); this.sendInput(f);
    step(this.G, this.S, this.inp, ev); this.save(); this.stat.frames++;
    for (let k = 0; k < this.err.length; k++) this.err[k] *= 0.68; // 約0.1秒で消える
  }
  sendInput(f) {
    const b = new ArrayBuffer(7 + (BACK + 1) * 3), dv = new DataView(b), L = this.known[this.me]; dv.setUint8(0, T_INPUT | this.no); dv.setUint16(1, f); dv.setUint16(3, this.lastAuth); dv.setUint16(5, R(this.o.now()) & 65535 || 1);
    for (let k = 0; k <= BACK; k++) { const g = f - k, o = 7 + k * 3; if (!L.has(g)) continue; const j = (g & MASK) * 3; dv.setUint8(o, L.d[j]); dv.setUint8(o + 1, L.d[j + 1]); dv.setUint8(o + 2, L.d[j + 2]); }
    this.o.send(b);
  }
}
function differs(L, f, a, b, c) { const k = (f & MASK) * 3; return L.d[k] !== a || L.d[k + 1] !== b || L.d[k + 2] !== c; }
export function same(a, b) { for (let i = 0; i < STATE_LEN; i++) if (a[i] !== b[i]) return false; return true; }
export function firstDiff(a, b) { for (let i = 0; i < STATE_LEN; i++) if (a[i] !== b[i]) return i; return -1; }

// ============================================================
//  ここから下は WebRTC（端末同士の直接通信）
// ============================================================
// 接続先を調べる公開サーバー（無料の物を2つ）
export const STUN = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];
export const CONNECT_MS = 10000; // これより長くかかったら「つながらない」とする
export const HELP_CONNECT = '直接つながりませんでした。\n・どちらかを家のWi-Fiやスマホのテザリングに変える\n・VPNや「プライベートリレー」を切る\n・会社や学校のWi-Fiは、直接の通信が止められていることがあります';

// 1人の相手との線。通路は2本（速さ優先 / 確実に届く）
export class Link {
  // o = { first(先に声をかける側か), ice, signal(相手に渡す接続情報), open, fast(データ), sure(メッセージ), close(理由), lag:{ms,loss} }
  constructor(o) {
    this.o = o; this.lag = o.lag || null; this.opened = false; this.dead = false; this.pend = []; this.skipped = 0; this.kind = '';
    const pc = this.pc = new RTCPeerConnection({ iceServers: o.ice && o.ice.length ? o.ice : STUN, iceCandidatePoolSize: 0 });
    this.f = pc.createDataChannel('f', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 });
    this.s = pc.createDataChannel('s', { negotiated: true, id: 1 });
    this.f.binaryType = this.s.binaryType = 'arraybuffer';
    const ready = () => { if (!this.opened && this.f.readyState === 'open' && this.s.readyState === 'open') { this.opened = true; clearTimeout(this.timer); this.route(); o.open && o.open(this); } };
    this.f.onopen = ready; this.s.onopen = ready;
    this.f.onmessage = (e) => this.late(() => o.fast && o.fast(e.data, this), true);
    this.s.onmessage = (e) => this.late(() => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m && typeof m === 'object') o.sure && o.sure(m, this); }, false);
    this.f.onclose = this.s.onclose = () => this.fail('切断');
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') this.fail(this.opened ? '切断' : '接続失敗'); };
    this.timer = setTimeout(() => { if (!this.opened) this.fail('接続失敗'); }, o.timeout || CONNECT_MS);
    this.box = []; this.sentSdp = false;
    pc.onicecandidate = (e) => { if (!e.candidate) { this.flush(true); return; } if (this.sentSdp) { this.box.push(e.candidate.toJSON()); clearTimeout(this.bt); this.bt = setTimeout(() => this.flush(false), 250); } };
    if (o.first) this.offer();
  }
  // 接続情報は、候補がそろうのを少し待ってからまとめて渡す（書き込みの回数を減らす）
  async wait(ms) { const pc = this.pc; if (pc.iceGatheringState === 'complete') return; await new Promise((ok) => { const t = setTimeout(ok, ms); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } }); }); }
  async offer() { try { await this.pc.setLocalDescription(await this.pc.createOffer()); await this.wait(this.o.gather || 900); this.sentSdp = true; this.o.signal({ sdp: this.pc.localDescription.sdp, type: 'offer' }); } catch (e) { this.fail('接続失敗'); } }
  flush() { if (this.box.length && !this.dead) { const c = this.box; this.box = []; this.o.signal({ ice: c }); } }
  async signal(m) {
    if (this.dead) return;
    try {
      if (m.sdp) {
        if (this.pc.signalingState === 'closed' || (m.type === 'answer' && this.pc.signalingState !== 'have-local-offer')) return;
        await this.pc.setRemoteDescription({ type: m.type, sdp: m.sdp }); for (const c of this.pend.splice(0)) await this.pc.addIceCandidate(c).catch(() => {});
        if (m.type === 'offer') { await this.pc.setLocalDescription(await this.pc.createAnswer()); await this.wait(this.o.gather || 900); this.sentSdp = true; this.o.signal({ sdp: this.pc.localDescription.sdp, type: 'answer' }); }
      } else if (m.ice) for (const c of m.ice) { if (this.pc.remoteDescription) await this.pc.addIceCandidate(c).catch(() => {}); else this.pend.push(c); }
    } catch (e) { this.fail('接続失敗'); }
  }
  // わざと遅くする機能（試験用）。この端末だけで往復ぶんを作る
  late(fn, fast) { const L = this.lag; if (!L || (!L.ms && !L.loss)) { fn(); return; } if (fast && L.loss && Math.random() < L.loss) return; if (!L.ms) { fn(); return; } setTimeout(() => { if (!this.dead) fn(); }, L.ms / 2); }
  sendFast(buf, isState) {
    if (this.dead || this.f.readyState !== 'open') return false;
    if (isState && this.f.bufferedAmount > 6000) { this.skipped++; return false; } // 詰まったら、その回の状態は送らない
    if (this.f.bufferedAmount > 60000) return false;
    this.late(() => { if (this.f.readyState === 'open') try { this.f.send(buf); } catch { /* 閉じる途中 */ } }, true); return true;
  }
  sendSure(m) { if (this.dead || this.s.readyState !== 'open') return false; const t = JSON.stringify(m); this.late(() => { if (this.s.readyState === 'open') try { this.s.send(t); } catch { /* 閉じる途中 */ } }, false); return true; }
  // どの道でつながったか（同じWi-Fi / インターネット / 中継）
  async route() { try { const st = await this.pc.getStats(); let pair = null; st.forEach((r) => { if (r.type === 'candidate-pair' && r.state === 'succeeded' && (r.nominated || r.selected)) pair = r; }); if (pair) { const a = st.get(pair.localCandidateId), t = a && a.candidateType; this.kind = t === 'host' ? '同じWi-Fi' : t === 'relay' ? '中継' : 'インターネット'; } } catch { /* 調べられなくても遊べる */ } }
  fail(why) { if (this.dead) return; this.dead = true; clearTimeout(this.timer); clearTimeout(this.bt); const was = this.opened; try { this.pc.close(); } catch { /* 済み */ } this.o.close && this.o.close(why, was, this); }
  close() { this.fail('終了'); }
}

// 同じ端末の中で接続情報を渡す（Firebaseなしの試験用）
export class LocalSignal {
  constructor(room, me) { this.me = me; this.ch = new BroadcastChannel('ponkotsu-' + room); this.fn = null; this.ch.onmessage = (e) => { const m = e.data; if (m && m.to === me || m && m.to === '*' && m.from !== me) this.fn && this.fn(m.from, m.d); }; }
  on(fn) { this.fn = fn; }
  send(to, d) { this.ch.postMessage({ from: this.me, to, d }); }
  close() { this.ch.close(); }
}

// 接続情報をコピーできる短い文字にする（Firebaseなしで2台をつなぐ試験用）
export async function toCode(o) {
  const raw = new TextEncoder().encode(JSON.stringify(o)); const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  let s = ''; for (const b of z) s += String.fromCharCode(b); return 'PK1.' + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function fromCode(t) {
  const m = /PK1\.([\w-]+)/.exec(t.replace(/\s+/g, '')); if (!m) throw new Error('コードが正しくありません'); const s = atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), z = Uint8Array.from(s, (c) => c.charCodeAt(0));
  return JSON.parse(await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text());
}

// ============================================================
//  部屋：1人が審判役になり、ほかの全員と直接つながる
//  sig = { on(fn(from, d)), send(to, d), close() }
// ============================================================
export class RoomHost {
  constructor(sig, me, o) { // o = { ice, max, lag, join(peer), leave(peer, 理由), sure(peer, m), fast(peer, buf) }
    this.sig = sig; this.me = me; this.o = o; this.peers = new Map(); this.locked = false;
    sig.on((from, d) => {
      if (d.bye) { const q = this.peers.get(from); if (q) q.link.close(); return; }
      let q = this.peers.get(from);
      if (d.sdp && d.type === 'offer') {
        if (this.locked || this.peers.size + 1 >= o.max) { sig.send(from, { no: this.locked ? '試合が始まっています' : '部屋がいっぱいです' }); return; }
        if (q) { q.link.o.close = null; q.link.close(); this.peers.delete(from); }
        q = { id: from, info: null, open: false }; this.peers.set(from, q);
        q.link = new Link({ first: false, ice: o.ice, lag: o.lag, signal: (m) => sig.send(from, m), open: () => { q.open = true; o.open && o.open(q); }, fast: (b) => o.fast && o.fast(q, b), sure: (m) => o.sure && o.sure(q, m), close: (why, was) => { if (this.peers.get(from) === q) this.peers.delete(from); o.leave && o.leave(q, why, was); } });
      }
      if (q) q.link.signal(d);
    });
  }
  all(m) { for (const q of this.peers.values()) if (q.open) q.link.sendSure(m); }
  to(id, m) { const q = this.peers.get(id); if (q && q.open) q.link.sendSure(m); }
  fast(id, buf, st) { const q = this.peers.get(id); if (q && q.open) q.link.sendFast(buf, st); }
  kick(id) { const q = this.peers.get(id); if (q) q.link.close(); }
  setLag(l) { this.o.lag = l; for (const q of this.peers.values()) q.link.lag = l; }
  close() { for (const q of [...this.peers.values()]) { q.link.o.close = null; q.link.close(); } this.peers.clear(); this.sig.close(); }
}
export class RoomGuest {
  constructor(sig, host, o) { // o = { ice, lag, open, sure(m), fast(buf), close(理由, つながった後か) }
    this.sig = sig; this.host = host; this.o = o;
    this.link = new Link({ first: true, ice: o.ice, lag: o.lag, signal: (m) => sig.send(host, m), open: () => o.open && o.open(), fast: (b) => o.fast && o.fast(b), sure: (m) => o.sure && o.sure(m), close: (why, was) => o.close && o.close(why, was) });
    sig.on((from, d) => { if (from !== host) return; if (d.no) { this.link.o.close = null; this.link.close(); o.close && o.close(d.no, false); return; } this.link.signal(d); });
  }
  sure(m) { return this.link.sendSure(m); }
  fast(buf) { return this.link.sendFast(buf, false); }
  setLag(l) { this.o.lag = l; this.link.lag = l; }
  close() { this.link.o.close = null; try { this.sig.send(this.host, { bye: 1 }); } catch { /* 済み */ } this.link.close(); this.sig.close(); }
}