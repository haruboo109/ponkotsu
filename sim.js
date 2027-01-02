// ============================================================
//  ポンコツ天下一  対戦の計算（画面・音・通信とは完全に別）
//  step(G, S, 入力) を1秒60回よぶだけで試合が進む。
//  ブラウザの機能は使わない（Node.js でも動く）
//
//  G = 試合の決まり（始まったら変わらない）
//  S = 試合の状態（Float64Array 1本。丸ごとコピーすれば巻き戻せる）
//  入力 = 1人3つの数 [移動, ボタン, 狙い]
// ============================================================
import {
  PARTS, TYPES, TACKLE, B, STAGES, RARITY, CARDBOARD, PART_LIST, floorFor, growOf, FOES, BOSS, isBoss, BOSS_FLOOR, BOSS_HP, BOSS_PART, BOSS_MUL,
  HEAD, BODY, ARMR, ARML, BACK, LEGS, K_ARM, kindOfSlot,
} from './data.js';

export const TPS = 60, DT = 1 / 60;
export const MAXP = 10, MAXM = 10, ME = MAXP + MAXM; // 人は10人まで、敵は10体まで
export const TURN = 4096; // 角度は1周=4096

// ---------- 角度（どの端末でも同じ答えになるように表を丸める） ----------
export const SIN = new Float64Array(TURN), COS = new Float64Array(TURN);
for (let i = 0; i < TURN; i++) {
  SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / TURN) * 1e7) / 1e7;
  COS[i] = Math.round(Math.cos((i * 2 * Math.PI) / TURN) * 1e7) / 1e7;
}
// (x,z) の向き。+Z が 0、+X が 1024
export function angOf(x, z) {
  const ax = x < 0 ? -x : x, az = z < 0 ? -z : z;
  if (ax + az < 1e-9) return 0;
  const r = ax > az ? az / ax : ax / az, s = r * r;
  let a = (((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * r + r) * 651.8986469044033;
  if (ax > az) a = 1024 - a;
  if (z < 0) a = 2048 - a;
  if (x < 0) a = 4096 - a;
  return Math.round(a) & 4095;
}
export const angDiff = (a, b) => ((a - b + 6144) & 4095) - 2048; // a-b を -2048〜2047 に
const DEG = TURN / 360;
const hyp = (x, z) => Math.sqrt(x * x + z * z);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// 決まった種からいつでも同じ数を出す乱数（巻き戻しても変わらない）
export function rnd(seed, f, i, salt) {
  let h = (seed ^ Math.imul(f + 1, 0x9e3779b1) ^ Math.imul(i + 11, 0x85ebca6b) ^ Math.imul(salt + 7, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

// ---------- 状態の並び ----------
export const H = { F: 0, OVER: 1, WIN: 2, ENDF: 3, SD: 4, R: 5, WARN: 6, HOW: 7, N: 12 };
export const E = {
  X: 0, Y: 1, Z: 2, VX: 3, VY: 4, VZ: 5, KX: 6, KZ: 7, DIR: 8, HP: 9, HPM: 10, GAU: 11,
  ACT: 12, AF: 13, CMB: 14, HM: 15, BUF: 16, BUFT: 17, PREV: 18, STUN: 19, INV: 20, HITN: 21, HITW: 22,
  CD: 23, SL: 29, // それぞれ6部位ぶん
  DCH: 35, DCT: 36, SLOW: 37, GRD: 38, MWT: 39, MWB: 40, ALM: 41, NOH: 42, TGT: 43,
  LIVE: 44, OUTF: 45, HOW: 46, KILL: 47, BRK: 48, DEALT: 49, AX: 50, AZ: 51, RJ: 52, LAND: 53, LAST: 54,
  ABO: 55, ARM: 56, CWT: 57, KIND: 58, D0: 59, D1: 60, D2: 61, D3: 62, D4: 63, D5: 64, D6: 65, D7: 66, D8: 67, D9: 68, D10: 69,
};
export const ES = 70;
export const BU = { K: 0, O: 1, P: 2, X: 3, Y: 4, Z: 5, VX: 6, VZ: 7, L: 8, D: 9, PU: 10, R: 11, M: 12, F: 13, T: 14, VY: 15, S: 16, E: 17 };
export const BS = 18, MAXB = 40;
export const IT = { ST: 0, HP: 1, X: 2, Z: 3, T: 4, N: 5, O: 6 };
export const IS = 7, MAXI = 100;
export const OE = H.N, OB = OE + ME * ES, OI = OB + MAXB * BS, OF = OI + MAXI * IS, STATE_LEN = OF + 24;
export const ent = (i) => OE + i * ES;

// 弾の種類
export const BK = { SHOT: 1, BOOMER: 2, LOB: 3, POOL: 4, TORNADO: 5, WAVE: 6, TRAIL: 7, FOE: 8, FOELOB: 9, FOEZONE: 10, BOX: 11, KEYS: 12, TATAMI: 13, DECOY: 14, HOLE: 15, SAT: 16, STAR: 17, JUNK: 18, SURGE: 19, POT: 20, CHAIN: 21, BALL: 22, PLUG: 23 };
// 負け方
export const HOW = { RING: 1, HP: 2, TIME: 3, QUIT: 4 };
// ボタン（ビットの位置 = 部位の番号。1は拾う/こうかん、6は体当たり）
export const BTN = { HEAD: 1, SWAP: 2, ARMR: 4, ARML: 8, BACK: 16, LEGS: 32, TACKLE: 64 };
const A_TACKLE = 7;

const {
  X, Y, Z, VX, VY, VZ, KX, KZ, DIR, HP, HPM, GAU, ACT, AF, CMB, HM, BUF, BUFT, PREV, STUN, INV, HITN, HITW, CD, SL,
  DCH, DCT, SLOW, GRD, MWT, MWB, ALM, NOH, TGT, LIVE, OUTF, KILL, BRK, DEALT, AX, AZ, RJ, LAND, LAST, ABO, ARM, CWT, KIND,
} = E;

// ---------- 試合を作る ----------
// cfg = { mode:'gachi'|'buddy'|'boss'|'explore', stage, seed, players:[{parts:[[番号,+]x6], team}], items:[[番号,x,z]], pre, boss:ボスの番号 }
export function makeMatch(cfg) {
  const G = {
    cfg, mode: cfg.mode, seed: cfg.seed | 0, n: cfg.players.length,
    stage: STAGES[cfg.stage || 0] || STAGES[0], floor: cfg.floor || (cfg.mode === 'boss' ? BOSS_FLOOR : floorFor(cfg.players.length)),
    pre: cfg.pre == null ? 120 : cfg.pre, pick: cfg.mode === 'buddy' ? B.pick * TPS : 0,
    inst: [], team: [], base: [], boss: cfg.mode === 'boss' || cfg.mode === 'explore', island: cfg.mode === 'explore',
    teams: false, mobs: null, cols: null,
  };
  if (G.boss) G.mobs = makeMobs(G, cfg.boss);
  const useP = cfg.mode !== 'buddy'; // 相棒戦は強化が無効
  cfg.players.forEach((p, i) => {
    G.team[i] = p.team == null || p.team < 0 ? 100 + i : p.team;
    if (p.team != null && p.team >= 0) G.teams = true;
    let g = 0;
    for (let s = 0; s < 6; s++) {
      const q = p.parts[s];
      const id = q ? q[0] : 0, plus = q && useP ? q[1] || 0 : 0;
      if (id) { G.inst.push(mkInst(id, plus, i, s)); g += growOf(id, plus); } else G.inst.push(null);
    }
    G.base[i] = (1 + (g / 6) * B.growBody) * (cfg.mode === 'gachi' ? B.gachiHP : 1);
  });
  G.field0 = G.inst.length;
  for (const it of cfg.items || []) { const q = mkInst(it[0], 0, -1, -1); q.x = it[1]; q.z = it[2]; G.inst.push(q); }
  return G;
}
export function mkInst(id, plus, owner, slot) {
  const def = PARTS[id], g = growOf(id, plus), grow = 1 + g * B.growAtk;
  return { id, def, plus, grow, hp: Math.max(1, Math.round(def.hp * (1 + g * B.growPart) * 10) / 10), owner, slot, p7: plus >= 7, x: 0, z: 0 };
}

export function initState(G) {
  const S = new Float64Array(STATE_LEN);
  S[H.R] = G.floor.r; S[H.WIN] = -1;
  const n = G.n;
  for (let i = 0; i < MAXI; i++) lose(S, OI + i * IS);
  for (let i = 0; i < n; i++) {
    const e = ent(i), a = spawnAng(G, i);
    S[e + LIVE] = 1; S[e + TGT] = -1; S[e + LAST] = -1; S[e + KILL] = -1; S[e + ARM] = -1; S[e + DCH] = 9; S[e + RJ] = 1;
    S[e + X] = q10(SIN[a] * G.floor.spawn); S[e + Z] = q10(COS[a] * G.floor.spawn);
    S[e + DIR] = (a + 2048) & 4095;
    const sp = G.cfg.players[i].spawn;
    if (sp) { S[e + X] = q10(sp[0]); S[e + Z] = q10(sp[1]); if (sp[2] != null) S[e + DIR] = sp[2]; }
    for (let s = 0; s < 6; s++) {
      const k = i * 6 + s, q = G.inst[k];
      S[e + SL + s] = q ? k : -1;
      if (q) { S[OI + k * IS] = 0; S[OI + k * IS + 1] = q.hp; S[OI + k * IS + 6] = i; }
    }
    derive(G, S, i);
    S[e + HPM] = q1(B.bodyHP * G.base[i] * D[i * DS + 4]); S[e + HP] = S[e + HPM];
  }
  for (let i = n; i < ME; i++) { S[ent(i) + TGT] = -1; for (let s = 0; s < 6; s++) S[ent(i) + SL + s] = -1; }
  for (let k = G.field0; k < G.inst.length; k++) {
    const q = G.inst[k], o = OI + k * IS;
    S[o] = 1; S[o + 1] = q.hp; S[o + 2] = q10(q.x); S[o + 3] = q10(q.z); S[o + 6] = -1;
  }
  if (!G.island) for (let k = 0; k < 24; k++) S[OF + k] = B.fenceHP;
  if (G.mobs) G.mobs.init(S);
  return S;
}
function spawnAng(G, i) {
  const n = G.n;
  if (G.boss) return (2048 + (i - (n - 1) / 2) * 300) & 4095;
  if (n === 2) return i ? 1024 : 3072; // 左右に向かい合う
  return (Math.round((i * TURN) / n + TURN / n / 2)) & 4095;
}

// 相棒戦で落ちているパーツ（左右対称に2個ずつ）
export function fieldItems(n, seed, floor) {
  const K = Math.max(3, Math.round(n * 0.8)), out = [], used = new Set();
  const R = (floor || floorFor(n)).r;
  for (let k = 0; k < K; k++) {
    let id, t = 0;
    do { id = PART_LIST[Math.floor(rnd(seed, k, t, 901) * PART_LIST.length)].id; t++; } while (used.has(id) && t < 40);
    used.add(id);
    let x = 0, z = 0, ok = false;
    for (let u = 0; u < 60 && !ok; u++) {
      const a = rnd(seed, k, u, 902) * TURN, r = (0.18 + 0.62 * Math.sqrt(rnd(seed, k, u, 903))) * R;
      x = Math.abs(SIN[a & 4095] * r); z = COS[a & 4095] * r;
      ok = x > 0.9 && out.every((q) => hyp(Math.abs(q[1]) - x, q[2] - z) > 1.7);
    }
    x = q10(x); z = q10(z);
    out.push([id, x, z], [id, -x, z]);
  }
  return out;
}

// ---------- パーツから決まる値（重さ、速さ、攻撃など） ----------
const DS = 12;
const D = new Float64Array(ME * DS); // 0重さ 1速さ 2吹き飛び 3攻撃 4HP倍率 5本体を守る率 6冷気の範囲 7冷気の強さ 8足りない数 9攻撃部位の有無 10直る量 11セットのエリア
export function derived(G, S, i) { derive(G, S, i); return D.subarray(i * DS, i * DS + DS); }
const cntA = new Int32Array(128);
function derive(G, S, i) {
  const e = OE + i * ES, d = i * DS;
  let w = B.coreW, miss = 0, atk = 1, hm = 1, guard = 0, aura = 0, slow = 0, has = 0, regen = 0, leg = B.noLegs, set = 0, wallet = null, wm = 1, fl = 1;
  cntA.fill(0);
  for (let s = 0; s < 6; s++) {
    const k = S[e + SL + s];
    if (k < 0) { miss++; continue; }
    const q = G.inst[k], p = q.def, sp = p.sp;
    w += p.w;
    if (p.area && p.area < 99 && ++cntA[p.area] >= B.setNeed) set = p.area;
    if (p.type === 'passive') {
      const m = q.p7 ? 1.3 : 1;
      if (sp.hpMul) hm *= 1 + (sp.hpMul - 1) * m;
      if (sp.guard) guard = sp.guard * m;
      if (sp.aura) { aura = sp.aura; slow = sp.auraSlow * m; }
      if (sp.regen) regen = sp.regen * m;
      if (sp.missMul) wallet = [sp.missMul * m, sp.fullMul];
      if (sp.fluff) fl = 1 - sp.fluff * m;
    } else {
      if (p.type === 'wind') { if (S[e + WND]) wm = S[e + WND] > 0 ? sp.fastMul : sp.slowMul; } else if (p.type !== 'shield') has = 1;
      if (sp.hpMul) hm *= sp.hpMul;
      if (sp.atkMul) atk *= sp.atkMul;
      if (s === LEGS) leg = sp.move;
      if (sp.catFull) {
        const r = S[e + HPM] > 0 ? S[e + HP] / S[e + HPM] : 1;
        atk *= r >= 0.5 ? sp.catHalf + (sp.catFull - sp.catHalf) * ((r - 0.5) / 0.5) : sp.catHalf + (sp.catLow - sp.catHalf) * clamp((0.5 - r) / 0.4, 0, 1);
      }
      if (sp.sleepEvery) { // 起きた直後は強い
        const c = S[e + ALM], every = sp.sleepEvery * TPS, z = sp.sleep * TPS;
        if (c >= every + z || (c % every >= z && c >= every && c % every < z + sp.wake * TPS)) atk *= sp.wakeMul;
      }
    }
  }
  if (wallet) atk *= miss ? 1 + wallet[0] * miss : wallet[1];
  if (set) atk *= B.setMul;
  D[d] = w; D[d + 1] = clamp(100 / w, B.spdMin, B.spdMax) * leg * wm; D[d + 2] = Math.min(B.knockMax, 100 / w) * fl; D[d + 3] = atk;
  D[d + 4] = hm; D[d + 5] = guard; D[d + 6] = aura; D[d + 7] = slow; D[d + 8] = miss; D[d + 9] = has; D[d + 10] = regen; D[d + 11] = set;
}
// 胴体などが変わって最大HPが変わる時は、残りの割合を保つ
function refit(G, S, i) {
  derive(G, S, i);
  const e = OE + i * ES, m = q1(B.bodyHP * G.base[i] * D[i * DS + 4]);
  if (m !== S[e + HPM]) { S[e + HP] = q1((S[e + HP] / S[e + HPM]) * m); S[e + HPM] = m; }
}

// 通信で送れる細かさに丸める（送った状態 = 計算の状態 になる）
const q10 = (v) => Math.round(v * 1024) / 1024;
const qv = (v) => Math.round(v * 256) / 256;
const q1 = (v) => Math.round(v * 10) / 10;

// ---------- 床 ----------
export function fightFrame(G, S) { return S[H.F] - G.pre - G.pick; }
export function floorAt(G, S, tf) {
  if (G.island) return 1e6;
  if (G.boss) return G.floor.r;
  if (S[H.SD]) return B.sudden;
  let r = G.floor.r;
  for (const s of G.floor.steps) if (tf >= s[0] * TPS) r = s[1];
  return r;
}
export function nextFloor(G, S, tf) { // もうすぐ崩れるなら次の半径
  if (G.boss) return S[H.R];
  let r = S[H.R];
  for (const s of G.floor.steps) if (tf < s[0] * TPS && tf >= (s[0] - B.warn) * TPS) r = Math.min(r, s[1]);
  return r;
}
export const fenceIdx = (x, z) => ((angOf(x, z) * B.fences) / TURN) | 0;

// ---------- 当たりの一時置き場（同時に当たったら両方とも効く） ----------
const PH = []; let phn = 0;
for (let i = 0; i < 64; i++) PH.push({ a: 0, t: 0, dmg: 0, push: 0, zone: '', slot: -1, stun: 0, pm: 1, rip: 0, pull: 0, kx: 0, kz: 0, ox: 0, oz: 0, air: false, b: -1, drill: false, soft: false, type: '', slow: 0, thr: 0, id: 0, jam: 0, grav: 0, up: 0 });
function addHit() { const h = PH[phn < 63 ? phn++ : 63]; h.stun = 0; h.pm = 1; h.rip = 0; h.pull = 0; h.b = -1; h.drill = false; h.soft = false; h.slow = 0; h.thr = 0; h.air = false; h.slot = -1; h.jam = 0; h.grav = 0; h.up = 0; return h; }

// ピエロの「にせ者」：いま置いてある所（人ごとに1つ）。ねらいは、本物より近ければ、にせ者へ向く
const DECO = new Int32Array(MAXP).fill(-1); let decoN = 0, junkN = 0, potN = 0, chN = 0; // junkN=なぐれる物の数（迷子の人工衛星が落とした宇宙ゴミ、タコ足配線のコンセント） potN=だれかが はまっている つぼの数 chN=つながっている錨のくさりの数
export const isJunk = (S, b) => (S[b] === BK.JUNK || S[b] === BK.PLUG) && !S[b + 14]; // 宇宙ゴミは、なぐると衛星へ飛んでいく。コンセントは、なぐるとコードがぬける
const strike = (S, b, a, dmg) => { S[b + 13] |= 1; S[b + 1] = a; S[b + 9] = S[b] === BK.PLUG ? Math.max(0, q1(S[b + 9] - dmg)) : q1(dmg); };
function scanDecoy(S) { if (decoN) DECO.fill(-1); decoN = 0; junkN = 0; potN = 0; chN = 0; for (let j = 0; j < MAXB; j++) { const b = OB + j * BS, k = S[b]; if (!k) continue; if (k === BK.DECOY) { DECO[S[b + 1]] = b; decoN++; } else if (k === BK.POT) { if (S[b + 17]) potN++; } else if (k === BK.CHAIN) chN++; else if (isJunk(S, b)) junkN++; } }
const potOf = (S, t) => { for (let j = 0; j < MAXB; j++) { const b = OB + j * BS; if (S[b] === BK.POT && S[b + 17] === t + 1) return b; } return -1; }; // t が はまっている つぼ
const chained = (S, t) => { for (let j = 0; j < MAXB; j++) { const b = OB + j * BS; if (S[b] === BK.CHAIN && S[b + 14] === t + 1) return true; } return false; }; // t が錨のくさりに つながれているか
const JUNKR = 0.55; // 宇宙ゴミの大きさ
function junkNear(S, x, z, r) { let best = -1; if (junkN) for (let j = 0; j < MAXB; j++) { const b = OB + j * BS; if (!isJunk(S, b)) continue; const d = hyp(S[b + 3] - x, S[b + 5] - z); if (d < r) { r = d; best = b; } } return best; } // いちばん近い宇宙ゴミか、コンセント
function hitJunk(S, a, x, z, r, dmg) { let any = false; for (let j = 0; j < MAXB; j++) { const b = OB + j * BS; if (!isJunk(S, b) || hyp(S[b + 3] - x, S[b + 5] - z) > r + JUNKR) continue; strike(S, b, a, dmg); any = true; } return any; }
function decoyFor(S, e, t) { if (!decoN || t < 0 || t >= MAXP) return -1; const b = DECO[t], q = OE + t * ES; return b >= 0 && S[b] === BK.DECOY && hyp(S[b + 3] - S[e + X], S[b + 5] - S[e + Z]) < hyp(S[q + X] - S[e + X], S[q + Z] - S[e + Z]) + 1 ? b : -1; }
const lure = (S, e, t) => { const c = decoyFor(S, e, t); return c >= 0 ? c + 3 : OE + t * ES; }; // e から見て、t のいる所（弾の3番からの並びは、人の X Y Z VX VY VZ と同じ）
export const decoyOf = (S, e, t) => { scanDecoy(S); return decoyFor(S, e, t); }; // 画面用：t をねらっている e から見て、だまされる にせ者（無ければ -1）
const radOf = (G, S, t) => (t < MAXP ? B.radius : G.mobs.rad(S, t));
const foe = (G, a, t) => (a < MAXP ? (t < MAXP ? G.team[a] !== G.team[t] : true) : t < MAXP);

// 扇形の打撃。当たった相手を PH に積む
function sector(G, S, a, reach, angDeg, dmg, push, zone, slot, type, id, o) {
  const e = OE + a * ES, x = S[e + X], z = S[e + Z], y = S[e + Y], fx = SIN[S[e + DIR]], fz = COS[S[e + DIR]];
  const ra = radOf(G, S, a), lim = angDeg * DEG; let hits = 0;
  const lo = o && o.low ? 0.7 : 1.35;
  for (let t = 0; t < ME; t++) {
    if (t === a || (t >= G.n && t < MAXP) || (t >= MAXP && !G.mobs)) continue;
    const q = OE + t * ES;
    if (!S[q + LIVE] || !foe(G, a, t) || (S[e + HM] / 2 ** t) & 1) continue;
    const dx = S[q + X] - x, dz = S[q + Z] - z, dist = hyp(dx, dz), rt = radOf(G, S, t);
    if (dist - ra - rt > reach) continue;
    const dy = S[q + Y] - y; if (dy > lo + (t >= MAXP ? 1.5 : 0) || (dy < -1.35 && !(t >= MAXP && G.mobs.tall(S, t)))) continue;
    if (angDeg < 180) {
      const along = dx * fx + dz * fz, perp = Math.abs(dx * fz - dz * fx);
      if (Math.abs(angDiff(angOf(dx, dz), S[e + DIR])) > lim && !(along > 0 && perp <= rt * 0.8)) continue;
    }
    S[e + HM] += 2 ** t; hits++;
    const h = addHit(); h.a = a; h.t = t; h.dmg = dmg; h.push = push; h.zone = zone; h.slot = slot; h.type = type; h.id = id;
    h.ox = x; h.oz = z; h.air = y > 0.12;
    const dl = dist > 0.05 ? 1 / dist : 0; h.kx = dl ? dx * dl : fx; h.kz = dl ? dz * dl : fz;
    if (o) { if (o.stun) h.stun = o.stun; if (o.pm) h.pm = o.pm; if (o.rip) h.rip = o.rip; if (o.pull) h.pull = 1; if (o.drill) h.drill = true; if (o.slow) h.slow = o.slow; if (o.thr) h.thr = 1; if (o.soft) h.soft = true; if (o.jam) h.jam = o.jam; if (o.grav) h.grav = o.grav; if (o.up) h.up = o.up; }
  }
  if (decoN) for (let t = 0; t < G.n; t++) { // にせ者をなぐった
    const b = DECO[t]; if (b < 0 || S[b] !== BK.DECOY || !foe(G, a, t) || y > 1.6) continue;
    const dx = S[b + 3] - x, dz = S[b + 5] - z, dist = hyp(dx, dz); if (dist - ra - B.radius > reach) continue;
    if (angDeg < 180 && Math.abs(angDiff(angOf(dx, dz), S[e + DIR])) > lim && !(dx * fx + dz * fz > 0 && Math.abs(dx * fz - dz * fx) <= B.radius * 0.8)) continue;
    S[b + 13] |= 1;
  }
  if (junkN && a < MAXP && y < 1.6) for (let j = 0; j < MAXB; j++) { // 宇宙ゴミか、コンセントをなぐった
    const b = OB + j * BS; if (!isJunk(S, b)) continue; const dx = S[b + 3] - x, dz = S[b + 5] - z; if (hyp(dx, dz) - ra - JUNKR > reach) continue;
    if (angDeg < 180 && Math.abs(angDiff(angOf(dx, dz), S[e + DIR])) > lim && !(dx * fx + dz * fz > 0 && Math.abs(dx * fz - dz * fx) <= JUNKR)) continue;
    strike(S, b, a, dmg);
  }
  return hits;
}

// 弾を出す
export function spawnB(S, k, o, id, x, y, z, vx, vz, life, dmg, push, r, slot) {
  for (let j = 0; j < MAXB; j++) {
    const b = OB + j * BS;
    if (S[b]) continue;
    S[b] = k; S[b + 1] = o; S[b + 2] = id; S[b + 3] = q10(x); S[b + 4] = q10(y); S[b + 5] = q10(z); S[b + 6] = qv(vx); S[b + 7] = qv(vz);
    S[b + 8] = Math.round(life); S[b + 9] = q1(dmg); S[b + 10] = q1(push); S[b + 11] = r; S[b + 12] = 0; S[b + 13] = 0; S[b + 14] = 0; S[b + 15] = 0; S[b + 16] = slot; S[b + 17] = 0;
    return b;
  }
  return -1;
}

// パーツの強化と本体の攻撃倍率をかけたダメージの倍率
function mulOf(G, S, i, slot) {
  const k = slot < 6 ? S[OE + i * ES + SL + slot] : -1;
  return D[i * DS + 3] * (k >= 0 ? G.inst[k].grow : 1) * S[OE + i * ES + ABO];
}

// ---------- ダメージ ----------
const FACING = { 2: ARML, 3: ARMR }; // 右腕で打つと相手の左腕
function zoneSlot(G, S, h, f) {
  const q = OE + h.t * ES;
  const back = Math.abs(angDiff(angOf(h.ox - S[q + X], h.oz - S[q + Z]), S[q + DIR])) > (180 - B.back / 2) * DEG;
  if (back) return BACK;
  if (h.air) return HEAD;
  switch (h.zone) {
    case 'arm': return FACING[h.slot] || (rnd(G.seed, f, h.t, 31) < 0.5 ? ARMR : ARML);
    case 'legs': return LEGS;
    case 'head': return HEAD;
    default: return BODY;
  }
}
function applyHit(G, S, h, f, ev) {
  const q = OE + h.t * ES;
  if (!S[q + LIVE] || S[H.OVER]) return false;
  if (h.t >= MAXP) return G.mobs.hurt(G, S, h, f, ev);
  if (FLOORHIT[h.type] && onStilt(G, S, q)) { if (ev) ev.push({ k: 'stilt', f, t: h.t }); return false; } // 竹馬で走っている間は、床の攻撃に当たらない
  if (S[q + INV] > 0) { if (ev) ev.push({ k: 'inv', f, a: h.a, t: h.t }); return false; }
  const byP = h.a < MAXP, ea = OE + h.a * ES;
  const slot = zoneSlot(G, S, h, f);
  let dmg = h.dmg, push = h.push * D[h.t * DS + 2]; if (GP !== 1) push *= GP; if (S[q + FLT] > 0) push *= 1.35; if (S[q + STK] > 0) push *= 0.12; // 重力がへっている時・ういている時は遠くへ、磁石ぐつでくっついている時は、ほとんど飛ばされない
  if (potN && h.type !== 'trap' && !h.soft) { const p = potOf(S, h.t); if (p >= 0) { push = push * PARTS[S[p + 2]].sp.roll + 0.8 * D[h.t * DS + 2]; S.fill(0, p, p + BS); potN--; if (ev) ev.push({ k: 'potroll', f, a: h.a, t: h.t, x: S[q + X], z: S[q + Z], kx: h.kx, kz: h.kz }); } } // つぼごとなぐった：ころころ遠くへ ころがる
  if (h.type === 'lift') { const L = liftIn(G, S, fightFrame(G, S)), b = S[q + X] * h.kx + S[q + Z] * h.kz, c = b * b - S[q + X] * S[q + X] - S[q + Z] * S[q + Z] + L * L; push = Math.min(push, c > 0 ? Math.max(0, Math.sqrt(c) - b) : 0); } // 観覧車で落とした後の押し出しは、舞台の中で止まる
  const guard = 1 - D[h.t * DS + 5];
  S[q + NOH] = 0;
  if (byP) { S[ea + GAU] = Math.min(100, S[ea + GAU] + (h.drill || h.soft ? 1 : B.gaugeHit)); S[q + LAST] = h.a; }
  if (!h.soft) S[q + GAU] = Math.min(100, S[q + GAU] + (h.drill ? 1 : B.gaugeTake));
  // 盾で防ぐ（後ろからは防げない）
  if (S[q + GRD] > 0 && slot !== BACK && !h.soft) {
    const k = S[q + SL + BACK], sp = G.inst[k].def.sp, o = OI + k * IS;
    if (sp.parry && S[q + GRD] <= sp.parry) { // 当たる直前に出した盾：ダメージなし。なぐった相手は、ひるむ
      S[q + GAU] = Math.min(100, S[q + GAU] + 8); S[q + GRD] = 1; if (h.b < 0 && hyp(S[ea + X] - S[q + X], S[ea + Z] - S[q + Z]) < 4.5) {
        if (byP) { if (S[ea + INV] <= 0) { stopAct(S, ea); S[ea + STUN] = Math.max(S[ea + STUN], 32); knock(S, ea, -h.kx, -h.kz, 1.4 * D[h.a * DS + 2]); } } else if (!isBoss(S[ea + KIND])) { S[ea + STUN] = 60; next(S, ea, FA.GO); }
      }
      if (ev) ev.push({ k: 'parry', f, a: h.a, t: h.t, x: S[q + X], y: S[q + Y], z: S[q + Z], id: G.inst[k].id }); return true;
    }
    const lost = dmg * sp.body * guard;
    S[q + HP] = q1(Math.max(0, S[q + HP] - lost)); if (byP) S[ea + DEALT] = Math.min(65000, S[ea + DEALT] + Math.round(lost));
    S[o + 1] = q1(S[o + 1] - dmg * sp.part * (h.drill ? 1 : h.pm));
    if (!h.pull) knock(S, q, h.kx, h.kz, push * sp.push);
    if (ev) ev.push({ k: 'guard', f, a: h.a, t: h.t, dmg, x: S[q + X], y: S[q + Y], z: S[q + Z], type: h.type, id: h.id });
    if (S[o + 1] <= 0) { detach(G, S, h.t, BACK, h, f, ev); S[q + STUN] = B.guardBreak; S[q + GRD] = 0; S[q + ACT] = 0; S[q + AF] = 0; if (ev) ev.push({ k: 'gbreak', f, t: h.t }); }
    if (S[q + HP] <= 0) kill(G, S, h.t, HOW.HP, h.a, f, ev);
    return true;
  }
  const k = S[q + SL + slot];
  let lost, broke = false;
  if (k >= 0) {
    lost = dmg * B.partToBody * guard;
    const o = OI + k * IS;
    S[o + 1] = q1(S[o + 1] - dmg * h.pm - h.rip);
    broke = S[o + 1] <= 0;
    if (broke && S[o + 5] === 0 && G.inst[k].def.sp.rebuild) { // 積み木：1回だけ、自分で積み直す
      S[o + 5] = 1; S[o + 1] = q1(G.inst[k].hp * G.inst[k].def.sp.rebuild * (G.inst[k].p7 ? 1.3 : 1)); broke = false; if (ev) ev.push({ k: 'rebuild', f, t: h.t, slot, id: G.inst[k].id });
    }
  } else lost = dmg * B.bareToBody * guard;
  S[q + HP] = q1(Math.max(0, S[q + HP] - lost));
  if (byP) S[ea + DEALT] = Math.min(65000, S[ea + DEALT] + Math.round(lost));
  if (h.slow) S[q + SLOW] = Math.max(S[q + SLOW], h.slow);
  const armor = S[q + ACT] > 0 && S[q + ACT] < 7 && isCharge(G, S, q);
  if (!h.soft && !armor) {
    if (h.pull) { // 引き寄せ
      const dx = S[ea + X] - S[q + X], dz = S[ea + Z] - S[q + Z], d = hyp(dx, dz), go = Math.max(0, d - 1.35) * (S[q + STK] > 0 ? 0.2 : 1);
      if (h.thr) { S[q + KX] = 0; S[q + KZ] = 0; knock(S, q, dx / (d || 1), dz / (d || 1), d + 2.2); } // +7: 後ろへ投げる
      else { S[q + KX] = 0; S[q + KZ] = 0; if (d > 0.1) knock(S, q, dx / d, dz / d, go); }
    } else if (push > 0) knock(S, q, h.kx, h.kz, push);
    const c = S[q + SL + BODY], tg = c >= 0 ? (G.inst[c].def.sp.tough || 0) * (G.inst[c].p7 ? 1.3 : 1) : 0; // だるまの胴体：ひるむ時間が短い
    S[q + STUN] = Math.max(S[q + STUN], Math.round((h.stun || (h.push >= B.bigPush ? B.stunBig : B.stun)) * (1 - tg))); if (tg && ev && h.push >= B.bigPush) ev.push({ k: 'daruma', f, t: h.t });
    if (S[q + GLI] === 2) { S[q + GLI] = 0; S[q + BKT] = 0; S[q + VY] = Math.min(S[q + VY], -2.5); if (ev) ev.push({ k: 'popped', f, t: h.t, x: S[q + X], y: S[q + Y], z: S[q + Z] }); } // 風船の背中：われて落ちる
    stopAct(S, q);
    if (h.jam) { S[q + JAM] = Math.max(S[q + JAM], h.jam); if (ev) ev.push({ k: 'jam', f, a: h.a, t: h.t }); } // 混線：少しの間、技が使えない
    if (h.grav && S[q + Y] >= 0 && S[q + STK] <= 0) { S[q + FLT] = h.grav; S[q + Y] = Math.max(S[q + Y], 0.02); S[q + VY] = Math.max(S[q + VY], 2.4); if (ev) ev.push({ k: 'lifted', f, a: h.a, t: h.t }); } // 重力手ぶくろ：ふわっと うく
    if (h.up && S[q + Y] >= 0 && S[q + STK] <= 0) { S[q + Y] = Math.max(S[q + Y], 0.02); S[q + VY] = Math.max(S[q + VY], h.up * Math.sqrt(GK)); } // 水しぶき：はね上げる（重力がへっている時も、高さは同じ）
  }
  // 続けて当たったら少しの間だけ無敵
  if (!h.soft) {
    if (S[q + HITN] === 0 || S[q + HITW] > B.chainWin) { S[q + HITN] = 1; S[q + HITW] = 0; } else S[q + HITN]++;
    if (S[q + HITN] >= (h.drill ? B.chainDrill : B.chainN)) { S[q + INV] = B.inv; S[q + HITN] = 0; }
  }
  if (ev) ev.push({ k: 'hit', f, a: h.a, t: h.t, dmg, push: h.push, slot, x: S[q + X], y: S[q + Y], z: S[q + Z], type: h.type, id: h.id, soft: h.soft, broke, kx: h.kx, kz: h.kz });
  if (broke) { detach(G, S, h.t, slot, h, f, ev); if (byP && S[ea + BRK] < 250) S[ea + BRK]++; }
  if (h.push >= B.bigPush && !h.soft && S[q + HP] > 0) { // たいこの胴体：強くなぐられると鳴って、まわりを押し返す
    const c = S[q + SL + BODY], g = c >= 0 ? G.inst[c] : null, sp = g && g.def.sp; if (sp && sp.drum && S[q + MWT] <= 0) {
      const m = g.p7 ? 1.3 : 1, hm = S[q + HM]; S[q + MWT] = sp.drumWait * TPS; S[q + HM] = 0; if (ev) ev.push({ k: 'drum', f, t: h.t, id: g.id, r: sp.drum + B.radius });
      sector(G, S, h.t, sp.drum, 180, sp.drumDmg * m * D[h.t * DS + 3] * g.grow, sp.drumPush * m, 'body', -1, 'drum', g.id, null); S[q + HM] = hm;
    }
  }
  if (h.type === 'cord' && byP) { const g = Math.min(S[q + GAU], PARTS[h.id].sp.suck); S[q + GAU] -= g; S[ea + GAU] = Math.min(100, S[ea + GAU] + g); } // タコ足配線のコード：必殺ゲージを吸う
  if (h.type === 'anchor' && byP && S[q + HP] > 0) chainTo(G, S, h, f, ev);
  if (byP && !h.soft && h.type !== 'star') starUp(G, S, h.a, h.t, f, ev);
  if (S[q + HP] <= 0) kill(G, S, h.t, HOW.HP, h.a, f, ev);
  return true;
}
// 流れ星の胴体：何回か当てるごとに、当てた相手の所へ、空から流れ星が落ちる。MWT=数えた数x64＋次を数えるまでのコマ
function starUp(G, S, a, t, f, ev) {
  const e = OE + a * ES, c = S[e + SL + BODY], g = c >= 0 ? G.inst[c] : null, sp = g && g.def.sp; if (!sp || !sp.star || S[e + MWT] & 63) return;
  const v = (S[e + MWT] >> 6) + 1; if (v < sp.star) { S[e + MWT] = v * 64 + 12; if (ev) ev.push({ k: 'starcnt', f, t: a, i: v }); return; } S[e + MWT] = 12;
  const q = OE + t * ES, b = spawnB(S, BK.STAR, a, g.id, S[q + X] + (S[q + VX] + S[q + KX] * 0.3) * 0.25, 0, S[q + Z] + (S[q + VZ] + S[q + KZ] * 0.3) * 0.25, 0, 0, sp.starT * TPS, sp.starDmg * (g.p7 ? 1.3 : 1) * D[a * DS + 3] * g.grow, sp.starPush, sp.starR, BODY); if (b >= 0 && ev) ev.push({ k: 'star', f, a, t, id: g.id, x: S[b + 3], z: S[b + 5], r: sp.starR });
}
// 錨のハンマー：当てた相手と、くさりでつながる。14=つないだ相手+1 15=つながっているコマ。13の印：4=+7
function chainTo(G, S, h, f, ev) {
  const g = G.inst[S[OE + h.a * ES + SL + h.slot]], sp = PARTS[h.id].sp, T = Math.round(sp.chain * TPS), q = OE + h.t * ES;
  for (let j = 0; j < MAXB; j++) { const b = OB + j * BS; if (S[b] === BK.CHAIN && (S[b + 1] === h.a || S[b + 14] === h.t + 1)) S.fill(0, b, b + BS); }
  const b = spawnB(S, BK.CHAIN, h.a, h.id, S[q + X], S[q + Y], S[q + Z], 0, 0, T, h.dmg * 0.2, 0, 0.3, h.slot); if (b < 0) return; S[b + 14] = h.t + 1; S[b + 15] = T; if (g && g.p7) S[b + 13] |= 4; chN++;
  if (ev) ev.push({ k: 'chain', f, a: h.a, t: h.t, id: h.id });
}
const FLOORHIT = { zone: 1, wave: 1, keys: 1, song: 1, tatami: 1, tea: 1, surge: 1, trap: 1, puddle: 1 }; // 床からの攻撃
const onStilt = (G, S, q) => { if (S[q + ACT] !== LEGS + 1 || S[q + SL + LEGS] < 0) return false; const d = G.inst[S[q + SL + LEGS]].def; return !!d.sp.tall && S[q + AF] >= d.f[0] && S[q + AF] < d.f[0] + d.f[1]; };
const onCup = (G, S, q) => { const k = S[q + SL + LEGS]; if (S[q + ACT] !== LEGS + 1 || k < 0) return false; const d = G.inst[k].def; return !!d.sp.cup && S[q + AF] >= d.f[0] - 2 && S[q + AF] < d.f[0] + d.f[1] + 2; }; // コーヒーカップで回っている間
const onThru = (G, S, q) => { const k = S[q + SL + LEGS]; if (S[q + ACT] !== LEGS + 1 || k < 0) return false; const d = G.inst[k].def; return !!(d.sp.thru || d.sp.swim) && S[q + AF] >= d.f[0] && S[q + AF] <= d.f[0] + d.f[1]; }; // コースターで走りぬけている間と、スクリューの足でもぐっている間は、体がぶつからない
const isCharge = (G, S, q) => { const k = S[q + SL + S[q + ACT] - 1]; return k >= 0 && G.inst[k].def.type === 'charge'; };
function stopAct(S, q) { S[q + ACT] = 0; S[q + AF] = 0; S[q + HM] = 0; S[q + GRD] = 0; S[q + CWT] = 0; S[q + BUF] = 0; S[q + LAND] = 0; }
// 距離(m)から勢いを決める。最初が速く、約0.5秒で止まる
const K0 = (1 - B.knockKeep) * TPS;
function knock(S, q, dx, dz, m) {
  S[q + KX] = clamp(S[q + KX] * 0.25 + dx * m * K0, -127, 127); S[q + KZ] = clamp(S[q + KZ] * 0.25 + dz * m * K0, -127, 127);
}
function kill(G, S, i, how, by, f, ev) {
  const e = OE + i * ES;
  if (!S[e + LIVE]) return;
  if (G.boss && how === HOW.RING) return;
  S[e + LIVE] = 0; S[e + OUTF] = f; S[e + E.HOW] = how; S[e + KILL] = by >= 0 ? by : S[e + LAST];
  stopAct(S, e);
  if (ev) ev.push({ k: 'out', f, t: i, how, a: S[e + KILL], x: S[e + X], y: S[e + Y], z: S[e + Z] });
}
function detach(G, S, i, slot, h, f, ev) {
  const e = OE + i * ES, k = S[e + SL + slot]; if (k < 0) return;
  const q = G.inst[k], o = OI + k * IS;
  S[e + SL + slot] = -1; if (q.def.type === 'wind') S[e + WND] = 0; if (slot === BACK) { S[e + BKT] = 0; S[e + GLI] = 0; S[e + GRD] = 0; } if (q.def.sp.rust) S[e + RST] = 0; if (slot === HEAD) S[e + WTR] = 0; if (slot === LEGS) S[e + STK] = 0;
  S[o + 5]++; S[o + 1] = 0; S[o + 6] = -1;
  const a = (angOf(h.kx, h.kz) + Math.round((rnd(G.seed, f, i, 40 + slot) - 0.5) * 2600) + 4096) & 4095;
  let x = S[e + X] + SIN[a] * B.dropDist, z = S[e + Z] + COS[a] * B.dropDist;
  const lim = Math.max(1, S[H.R] - 0.8), r = hyp(x, z);
  if (r > lim) { x *= lim / r; z *= lim / r; }
  if (G.island && G.wall) { WO[0] = x; WO[1] = z; G.wall(WO, 0.5); x = WO[0]; z = WO[1]; }
  const gone = S[o + 5] >= 2 || q.def.sp.fragile;
  if (gone) lose(S, o); else { S[o] = 2; S[o + 2] = q10(x); S[o + 3] = q10(z); S[o + 4] = B.dropWait; }
  if (ev) ev.push({ k: 'break', f, t: i, slot, inst: k, id: q.id, gone, x: S[e + X], y: S[e + Y], z: S[e + Z], tx: x, tz: z });
  if (S[e + ACT] === slot + 1) stopAct(S, e);
  if (q.def.sp.burst) { // ロッカーの大爆発
    const m = q.p7 ? 1.3 : 1;
    if (ev) ev.push({ k: 'burst', f, t: i, x: S[e + X], z: S[e + Z], r: q.def.sp.burstR });
    const hm = S[e + HM]; S[e + HM] = 0;
    sector(G, S, i, q.def.sp.burstR, 180, q.def.sp.burst * m * D[i * DS + 3] * q.grow, q.def.sp.burstPush, 'body', -1, 'burst', q.id, null);
    S[e + HM] = hm;
  }
  refit(G, S, i);
}
function lose(S, o) { S[o] = 3; S[o + 1] = 0; S[o + 2] = 0; S[o + 3] = 0; S[o + 4] = 0; S[o + 6] = -1; }
function attach(G, S, i, slot, k, f, ev, swap) {
  const e = OE + i * ES, o = OI + k * IS, q = G.inst[k];
  const old = S[e + SL + slot];
  if (old >= 0) { // こうかん：今のパーツを足元に置く
    const oo = OI + old * IS;
    S[oo] = 2; S[oo + 2] = q10(S[o + 2]); S[oo + 3] = q10(S[o + 3]); S[oo + 4] = 45; S[oo + 6] = -1;
  }
  S[e + SL + slot] = k; S[o] = 0; S[o + 2] = 0; S[o + 3] = 0; S[o + 4] = 0; S[o + 6] = i;
  if (S[o + 5] > 0) S[o + 1] = q1(Math.max(1, q.hp * B.reHP));
  S[e + CD + slot] = 0; if (slot === LEGS) { S[e + DCH] = 9; S[e + DCT] = 0; S[e + STK] = 0; }
  if (slot === BODY) S[e + MWT] = 0; if (slot === HEAD) { S[e + ALM] = 0; S[e + WTR] = 0; } if (slot === BACK) { S[e + WND] = 0; S[e + BKT] = 0; S[e + GLI] = 0; }
  refit(G, S, i);
  if (ev) ev.push({ k: 'attach', f, t: i, slot, inst: k, id: q.id, swap: !!swap });
}
export function slotFor(G, S, i, k) { // このパーツを付けるなら、どの部位か
  const e = OE + i * ES, kind = G.inst[k].def.kind;
  if (kind !== K_ARM) return kind;
  const r = S[e + SL + ARMR], l = S[e + SL + ARML];
  if (r < 0) return ARMR; if (l < 0) return ARML;
  const val = (n) => (G.inst[n].def.area ? 10 : 0) + S[OI + n * IS + 1] / G.inst[n].hp;
  return val(l) < val(r) ? ARML : ARMR;
}

// ---------- 技を始める ----------
function defOf(G, S, e, act) { return act === A_TACKLE ? TACKLE : G.inst[S[e + SL + act - 1]].def; }
export function gaugeNeed(q) { const d = q.def, g = d.sp.gauge || TYPES[d.type].gauge || 0; return g && g - (q.p7 ? TYPES[d.type].cut7 || 30 : 0); } // 0=ゲージを使わないパーツ
function targetDir(S, e) { const t = S[e + TGT]; if (t < 0) return -1; const c = decoyFor(S, e, t); if (c >= 0) return angOf(S[c + 3] - S[e + X], S[c + 5] - S[e + Z]); const q = OE + t * ES; if (junkN && t >= MAXP && (S[q + Y] > 1 || plugged(S, q))) { const j = junkNear(S, S[e + X], S[e + Z], plugged(S, q) ? 2.4 : 3.2); if (j >= 0) return angOf(S[j + 3] - S[e + X], S[j + 5] - S[e + Z]); } return angOf(S[q + X] - S[e + X], S[q + Z] - S[e + Z]); } // 高くういているボスの時は近くの宇宙ゴミへ、タコ足配線の時は すぐそばのコンセントへ向く

function tryStart(G, S, i, slot, mv, f, tf, ev) {
  const e = OE + i * ES;
  const act = S[e + ACT];
  if (S[e + JAM] > 0) { if (slot !== LEGS) return false; mv = 0; } // 混線している間は、跳ぶことしかできない
  let k = -1, d;
  if (slot === 6) { d = TACKLE; if (D[i * DS + 9]) return false; if (S[e + CD + BODY] > 0) return false; } else {
    k = S[e + SL + slot]; if (k < 0) return false;
    d = G.inst[k].def;
  }
  const type = d.type, ground = S[e + Y] <= 0.02 && S[e + VY] <= 0;
  if (type === 'passive') return false;
  // 連打の途中からは次の技へつなげる
  if (act) {
    if (act === A_TACKLE) return false;
    const p = defOf(G, S, e, act);
    if (p.type !== 'combo' || S[e + AF] < p.f[0] + p.f[1] + 1 || S[e + CMB] === 2) return false;
    if (type === 'combo' && act === slot + 1) return false;
  }
  if (type === 'spring') {
    const v = Math.sqrt(2 * B.gravity * d.sp.jump);
    if (ground) S[e + RJ] = d.sp.rejump;
    else {
      const r = hyp(S[e + X], S[e + Z]);
      if (!(S[e + RJ] > 0 && r > S[H.R] - 0.3 && S[e + Y] < 0 && S[e + Y] > -1.0)) return false;
      S[e + RJ] = 0; if (ev) ev.push({ k: 'rejump', f, t: i });
    }
    S[e + VY] = v; S[e + Y] = Math.max(S[e + Y], 0.02);
    if (mv) { const a = ((mv - 1) & 63) * 64, s = B.speed * D[i * DS + 1] * 1.1; S[e + VX] = SIN[a] * s; S[e + VZ] = COS[a] * s; S[e + KX] *= 0.3; S[e + KZ] *= 0.3; }
    begin(S, e, slot, mv); if (ev) ev.push({ k: 'act', f, a: i, slot, type, id: d.id }); return true;
  }
  if (type === 'dash') {
    if (!ground) return false;
    if (!mv) { // 倒さずに押すとジャンプ
      S[e + VY] = Math.sqrt(2 * B.gravity * d.sp.jump); S[e + Y] = 0.02; S[e + ACT] = 0; S[e + AF] = 0; S[e + HM] = 0;
      if (ev) ev.push({ k: 'jump', f, a: i, id: d.id }); return true;
    }
    const max = d.sp.charges || 1; if (S[e + DCH] > max) S[e + DCH] = max;
    if (S[e + DCH] <= 0) return false;
    S[e + DCH]--; S[e + DCT] = Math.round(d.cd * TPS) + d.f[0] + d.f[1];
    S[e + CD + LEGS] = S[e + DCH] > 0 ? 0 : S[e + DCT];
    begin(S, e, slot, mv);
    S[e + DIR] = ((mv - 1) & 63) * 64;
    if (ev) ev.push({ k: 'act', f, a: i, slot, type, id: d.id }); return true;
  }
  if (tf < 0) return false;
  if (S[e + CD + (slot === 6 ? BODY : slot)] > 0) return false;
  if (type === 'shield') return false; // 盾は押しっぱなしで別に処理
  const g = k >= 0 ? gaugeNeed(G.inst[k]) : 0;
  if (g > 0) { if (S[e + GAU] < g) return false; S[e + GAU] -= g; }
  // 連打は左右交互に押すとつながる
  let cmb = 0;
  if (type === 'combo') {
    if ((act || S[e + CWT] > 0) && S[e + ARM] >= 0 && S[e + ARM] !== slot && S[e + CMB] < 2) cmb = S[e + CMB] + 1;
    S[e + ARM] = slot;
  } else if (type === 'lottery') {
    const o = d.sp.odds; let r = rnd(G.seed, f, i, 50) * 100; while (cmb < 4 && r >= o[cmb]) r -= o[cmb++];
    if (G.inst[k].p7) { let c = 0; r = rnd(G.seed, f, i, 51) * 100; while (c < 4 && r >= o[c]) r -= o[c++]; cmb += 8 * (c + 1); }
  }
  if (d.sp.volt && (S[e + VLT] & 3) >= d.sp.volt) { cmb = 1; S[e + VLT] &= ~3; } // ギターの斧：音が最大の時は、電気の一撃
  if (type === 'cannon' && S[e + VLT] >> 2 >= 2) cmb = 1; // 沈没船の大砲：3発目は、いっせい射撃（撃った数は VLT の上の方。ギターの斧と、いっしょに数えない）
  begin(S, e, slot, mv);
  S[e + CMB] = cmb;
  if (type !== 'combo') { S[e + ARM] = -1; S[e + CWT] = 0; }
  if (d.cd) S[e + CD + (slot === 6 ? BODY : slot)] = Math.round(d.cd * TPS) + (type === 'tackle' ? 32 : 0);
  // 出す瞬間に狙った相手へ向く
  const td = targetDir(S, e);
  if (td >= 0) { const df = angDiff(td, S[e + DIR]), lim = 60 * DEG; S[e + DIR] = (S[e + DIR] + clamp(df, -lim, lim) + 4096) & 4095; }
  if (S[e + MWB] && D[i * DS + 9]) { const b = G.inst[S[e + SL + BODY]]; if (b) S[e + ABO] = Math.round(100 + (b.def.sp.dingMul - 1) * (b.p7 ? 130 : 100)) / 100; }
  if (d.sp.water) { const w = Math.min(1, S[e + WTR] / (d.sp.water * 30)); S[e + WTR] = 0; cmb = S[e + CMB] = Math.floor(w * 3 + 0.001); S[e + ABO] = Math.min(2.5, Math.round(S[e + ABO] * (1 + d.sp.waterMul * w) * 100) / 100); } // ししおどし：たまった水のぶんだけ強い（CMB=0〜3）
  if (ev) ev.push({ k: 'act', f, a: i, slot, type, id: d.id, cmb });
  return true;
}
function begin(S, e, slot) { S[e + ACT] = slot + 1; S[e + AF] = 0; S[e + HM] = 0; S[e + ABO] = 1; S[e + BUF] = 0; S[e + LAND] = 0; S[e + GRD] = 0; S[e + CMB] = 0; }

// ---------- 技の途中 ----------
function runAct(G, S, i, mv, f, tf, ev, bt) {
  const e = OE + i * ES, act = S[e + ACT], slot = act - 1;
  const inst = act === A_TACKLE ? null : G.inst[S[e + SL + slot]], d = inst ? inst.def : TACKLE, type = d.type, p7 = inst ? inst.p7 : false;
  const ty = TYPES[type], fr = d.f, s = fr ? fr[0] : 0, a = fr ? fr[1] : 0, r = fr ? fr[2] : 0;
  const n = S[e + AF], live = tf >= 0;
  let lunge = 0, done = false;
  const M = () => mulOf(G, S, i, slot) * d.dmg;
  const used = () => { if (S[e + ABO] > 1) S[e + MWB] = 0; };
  const L = d.sp.lunge || ty.lunge || 0, on = n >= s && n < s + a;
  switch (type) {
    case 'combo': {
      if (n >= s - 4 && n < s + a) lunge = L / (a + 4);
      const c = S[e + CMB];
      const lv = d.sp.rally ? S[e + RAL] >> 6 : 0; // カスタネット：続けて当てるほど、ふりが速くなる
      if (on && live && sector(G, S, i, d.reach, d.ang, M(), c === 2 ? d.sp.push3 : d.push, c === 0 ? 'arm' : c === 1 ? 'body' : 'legs', slot, type, d.id, d.sp.grav ? d.sp : null)) { used(); if (d.sp.rally) { S[e + RAL] = Math.min(3, lv + 1) * 64 + d.sp.rally; if (ev && lv < 3) ev.push({ k: 'rally', f, a: i, lv: lv + 1, i: lv + 1 }); } }
      if (lv && ((n & 1 && n < lv * 2 && n < s - 2) || (n >= s + a && (n - s - a) % (5 - lv) === 0))) S[e + AF]++;
      if (c === 2 && p7 && n === s + a - 1 && live) { wave(S, i, d.id, 11, 3.2, M() * 0.35, 1, 0.7, slot, true); graze(G, S, i, d.id, M() * 0.35, slot); }
      if (n >= s + a + r) { done = true; S[e + CWT] = 14; }
      break;
    }
    case 'heavy':
      if (n >= s - 6 && n < s + a) lunge = L / (a + 6);
      if (S[e + CMB] === 1) { if (n === s && ev && live) ev.push({ k: 'volt', f, a: i, id: d.id, r: d.sp.voltR + B.radius }); if (on && live && sector(G, S, i, d.sp.voltR, 180, M() * d.sp.voltMul, d.push, 'arm', slot, 'volt', d.id, { stun: d.sp.stun })) used(); }
      else if (on && live && sector(G, S, i, d.sp.ext ? d.reach * Math.min(1, (n - s + 2) / (a - 2)) : d.reach, d.ang, M() * (d.sp.rust ? d.sp.rustMul[S[e + RST]] : 1), d.push, 'arm', slot, type, d.id, null)) { used(); if (d.sp.rust && S[e + CMB] !== 2) { S[e + CMB] = 2; if (S[e + RST] < d.sp.rust) { S[e + RST]++; if (ev) ev.push({ k: 'rust', f, a: i, i: S[e + RST] }); } } if (d.sp.volt) { const v = Math.min(d.sp.volt, (S[e + VLT] & 3) + 1); S[e + VLT] = (S[e + VLT] & ~3) + v; if (ev) ev.push({ k: 'amp', f, a: i, i: v }); } }
      if (d.sp.rust && live) { // 妖刀・錆丸：名刀になると、ふるたびに斬撃が飛ぶ。はずすと、さびが1段もどる
        if (n === s + 1 && S[e + RST] >= d.sp.rust) wave(S, i, d.id, 15, 4.5, M() * 0.45, 1, 0.8, slot);
        if (n === s + a && S[e + CMB] !== 2 && S[e + RST] > 0) { S[e + RST]--; if (ev) ev.push({ k: 'rust', f, a: i, i: S[e + RST], down: 1 }); }
      }
      if (p7 && n === s + a - 1 && live) wave(S, i, d.id, 14, d.reach + 2, M() * 0.4, d.push * 0.4, 0.8, slot, true);
      break;
    case 'tackle':
      if (n >= s - 2 && n < s + a) lunge = L / (a + 2);
      if (on && live) sector(G, S, i, d.reach, d.ang, D[i * DS + 3] * d.dmg, d.push, 'body', slot, type, 0, null);
      break;
    case 'drill': {
      if (n >= s && n < s + a) lunge = L / a;
      if (on && live) {
        const every = a / d.sp.hits, c = (n - s) % every;
        if (c === 0) S[e + HM] = 0;
        const last = n - s >= a - every;
        if (sector(G, S, i, d.reach, d.ang, M(), last ? d.push : 0, 'arm', slot, type, d.id, { drill: true, pm: d.sp.partMul, stun: last ? 0 : 10 })) used();
        if (p7 && !last) pullNear(G, S, i, 3.2, 40, 2.2);
      }
      break;
    }
    case 'gust':
      if (on && live && sector(G, S, i, d.reach, d.ang, M(), d.push, 'body', slot, type, d.id, null)) used();
      if (p7 && n === s + a - 1 && live) { const b = spawnB(S, BK.TORNADO, i, d.id, S[e + X] + SIN[S[e + DIR]] * 3, 0, S[e + Z] + COS[S[e + DIR]] * 3, SIN[S[e + DIR]] * 2, COS[S[e + DIR]] * 2, B.twist[3], M() * B.twist[0], B.twist[1], B.twist[2], slot); if (b < 0) break; }
      break;
    case 'shot': {
      if (live) for (let c = 0; c < d.sp.n; c++) if (n === s + c * (d.sp.gap || 0)) {
        shoot(S, i, d, M(), 0, slot, 1, ev, f); if (p7) { shoot(S, i, d, M(), 11, slot, 0.35, null, f); shoot(S, i, d, M(), -11, slot, 0.35, null, f); }
        if (c === d.sp.n - 1) used();
      }
      if (n >= s + (d.sp.n - 1) * (d.sp.gap || 0) + r) done = true;
      break;
    }
    case 'boomer':
      if (n === s && live) {
        const list = p7 ? [-9, 9] : [0];
        for (const g of list) {
          const dir = (S[e + DIR] + Math.round(g * DEG) + 4096) & 4095, sp = d.sp.spd;
          const b = spawnB(S, BK.BOOMER, i, d.id, S[e + X] + SIN[dir] * 0.8, S[e + Y] + 0.7, S[e + Z] + COS[dir] * 0.8, SIN[dir] * sp, COS[dir] * sp, 120, M() * (p7 ? 0.6 : 1), d.push, 0.45, slot);
          if (b >= 0) { S[b + 14] = Math.round((d.reach / sp) * TPS); if (S[e + Y] > 0.12) S[b + 13] |= 1; aimUp(S, b, e, sp); }
        }
        used(); if (ev) ev.push({ k: 'fire', f, a: i, id: d.id });
      }
      if (n >= s + r) done = true;
      break;
    case 'lob':
      if (n === s && live) {
        const t = S[e + TGT]; let tx = S[e + X] + SIN[S[e + DIR]] * 5.5, tz = S[e + Z] + COS[S[e + DIR]] * 5.5;
        if (t >= 0) { const q = OE + t * ES; tx = S[q + X] + S[q + VX] * 0.22; tz = S[q + Z] + S[q + VZ] * 0.22; }
        let dx = tx - S[e + X], dz = tz - S[e + Z]; const L2 = hyp(dx, dz), max = d.reach + 1; if (L2 > max) { dx *= max / L2; dz *= max / L2; }
        const T2 = Math.round(d.sp.delay * TPS), b = spawnB(S, BK.LOB, i, d.id, S[e + X], S[e + Y] + 1, S[e + Z], (dx / T2) * TPS, (dz / T2) * TPS, T2, M(), d.push, d.sp.blast, slot);
        if (b >= 0) { S[b + 15] = qv(0.5 * 25 * d.sp.delay - 1 / d.sp.delay); if (p7) S[b + 13] |= 4; if (S[e + Y] > 0.12) S[b + 13] |= 1; }
        used(); if (ev) ev.push({ k: 'fire', f, a: i, id: d.id });
      }
      if (n >= s + r) done = true;
      break;
    case 'magnet':
      if (on && live && sector(G, S, i, d.reach, d.ang, M(), 0, 'arm', slot, type, d.id, { pull: true, rip: d.sp.rip * mulOf(G, S, i, slot), stun: p7 ? d.sp.stun7 : 14 })) used();
      break;
    case 'hook': {
      if (on && live && sector(G, S, i, d.reach * Math.min(1, (n - s + 2) / a), d.ang, M(), 0, 'body', slot, type, d.id, { pull: true, stun: d.sp.stun, thr: p7 })) used();
      break;
    }
    case 'lottery': {
      const c = S[e + CMB], r1 = c % 8, r2 = c >= 8 ? ((c / 8) | 0) - 1 : -1;
      if (n >= s - 4 && n < s + a && (r1 === 0 || r2 === 0)) lunge = L / (a + 4);
      if (live) { const h = r1 < 4 && r2 >= 0 && r2 < 4 && r2 !== r1 ? d.sp.two : 1; lot(G, S, i, d, inst, r1, n, s, a, slot, f, ev, used, h); if (r2 >= 0 && r2 !== r1) lot(G, S, i, d, inst, r2, n, s, a, slot, f, ev, used, h); }
      break;
    }
    case 'ring': {
      const R = d.reach * (p7 ? 1.3 : 1);
      if (n === s && ev && live) ev.push({ k: 'ring', f, a: i, id: d.id, r: R });
      if (on && live && sector(G, S, i, R, 180, M(), d.push, 'body', slot, type, d.id, { stun: d.sp.stun || 0 })) used();
      break;
    }
    case 'beam':
      if (n === s && ev && live) ev.push({ k: 'beam', f, a: i, id: d.id });
      if (on && live && sector(G, S, i, d.reach, d.ang, M(), d.push, 'head', slot, type, d.id, null)) used();
      break;
    case 'headbutt':
      if (n >= s - 4 && n < s + a) lunge = (S[e + HM] ? 0.2 : 1) * L / (a + 4);
      if (on && live && sector(G, S, i, d.reach, d.ang, M(), d.push * (d.sp.water ? 1 + S[e + CMB] * 0.17 : 1), 'head', slot, type, d.id, d.sp.water && S[e + CMB] === 3 ? { stun: 42 } : null)) used();
      break;
    case 'roll':
      if (on) {
        if (mv) { const w = ((mv - 1) & 63) * 64, df = angDiff(w, S[e + DIR]); S[e + DIR] = (S[e + DIR] + clamp(df, -44, 44) + 4096) & 4095; }
        S[e + VX] = SIN[S[e + DIR]] * d.sp.spd; S[e + VZ] = COS[S[e + DIR]] * d.sp.spd;
        if (live && sector(G, S, i, d.reach, 180, M(), d.push, 'body', slot, type, d.id, { low: true })) used();
      }
      break;
    case 'charge':
      if (on) {
        if (p7 && !S[e + CMB] && mv && n > s + 8) { const w = ((mv - 1) & 63) * 64, df = angDiff(w, S[e + DIR]); if (Math.abs(df) > 200 && Math.abs(df) < 1300) { S[e + DIR] = w; S[e + CMB] = 1; } }
        S[e + VX] = SIN[S[e + DIR]] * d.sp.spd; S[e + VZ] = COS[S[e + DIR]] * d.sp.spd; S[e + KX] = 0; S[e + KZ] = 0;
        if (live && sector(G, S, i, d.reach, d.ang, M(), d.push, 'body', slot, type, d.id, null)) { used(); S[e + AF] = s + a - 1; S[e + VX] *= 0.15; S[e + VZ] *= 0.15; }
      }
      if (S[e + AF] === s + a - 1) { // 使い切り
        const k = S[e + SL + slot]; lose(S, OI + k * IS); S[e + SL + slot] = -1; S[e + ACT] = 0; S[e + AF] = 0; S[e + LAND] = r;
        S[e + VX] *= 0.3; S[e + VZ] *= 0.3; refit(G, S, i); if (ev) ev.push({ k: 'spent', f, t: i, id: d.id }); return;
      }
      break;
    case 'dash': {
      if (on) {
        const g = n - s, h = a >> 1, bk = d.sp.back && g >= h; // アコーディオン：半分から先は、来た分だけもどる
        const v = (d.sp.dist / (d.sp.back ? h : a)) * TPS * (bk ? -1 : 1), st = d.sp.steer; if (st && mv) { const w = ((mv - 1) & 63) * 64; S[e + DIR] = (S[e + DIR] + clamp(angDiff(w, S[e + DIR]), -st, st) + 4096) & 4095; }
        S[e + VX] = SIN[S[e + DIR]] * v; S[e + VZ] = COS[S[e + DIR]] * v;
        if (d.sp.swim) { S[e + INV] = Math.max(S[e + INV], 2); if (!G.island && hyp(S[e + X], S[e + Z]) > S[H.R] - 0.6 && S[e + X] * S[e + VX] + S[e + Z] * S[e + VZ] > 0) { S[e + VX] = 0; S[e + VZ] = 0; } } // もぐっている間は当たらない。舞台の外へは泳げない
        if (live && !bk) {
          const hit = d.sp.swim ? 0 : sector(G, S, i, d.reach, d.ang, M(), d.push, 'legs', slot, type, d.id, { low: true, slow: (d.sp.slow || 0) * TPS });
          if (hit) { used(); if (!d.sp.thru) { S[e + AF] = d.sp.back ? s + a - g - 1 : s + a - 1; S[e + VX] *= 0.1; S[e + VZ] *= 0.1; } }
          if (p7 && (n - s) % 4 === 0) spawnB(S, BK.TRAIL, i, d.id, S[e + X], 0, S[e + Z], 0, 0, 45, M() * (d.sp.swim ? 0.12 : 0.2), 0, 0.5, slot);
        }
      } else if (n === s + a && d.sp.rise) { S[e + VX] *= 0.13; S[e + VZ] *= 0.13; S[e + VY] = Math.sqrt(2 * B.gravity * d.sp.rise); S[e + Y] = 0.02; done = true; if (ev) ev.push({ k: 'launch', f, a: i, id: d.id }); // コースター：最後に高くとび上がる
      } else if (n === s + a && d.sp.swim) { S[e + VX] *= 0.2; S[e + VZ] *= 0.2; if (live && sector(G, S, i, d.reach, 180, M(), d.push, 'legs', slot, 'splash', d.id, { low: true, up: d.sp.up })) used(); if (ev) ev.push({ k: 'splash', f, a: i, id: d.id, r: d.reach + B.radius }); // スクリュー：とび出す時の水しぶき
      } else if (n === s + a) { S[e + VX] *= 0.35; S[e + VZ] *= 0.35; if (d.sp.stick) { S[e + STK] = Math.round(d.sp.stick * TPS); if (ev) ev.push({ k: 'stick', f, t: i }); } } // 磁石ぐつ：止まった所で、床にくっつく
      break;
    }
    case 'spring': return; // 着地の時に別で処理
    case 'keys': // 夜鳴きピアノの頭：前の床が鍵盤になって、手前から順番にふき上がる
      if (n === s && live) {
        const q = SIN[S[e + DIR]], c = COS[S[e + DIR]], b = spawnB(S, BK.KEYS, i, d.id, S[e + X] + q * 0.7, 0, S[e + Z] + c * 0.7, q * 8, c * 8, d.sp.rows * d.sp.gap + 26, M(), d.push, d.sp.wide, slot); if (b >= 0) S[b + 15] = S[b + 8];
        used(); if (ev) ev.push({ k: 'keys', f, a: i, id: d.id });
      }
      break;
    case 'organ': // パイプオルガン：押している間、音波を出し続ける。CMB=1は、ひき終わり
      if (S[e + CMB] === 1) { if (n >= r) done = true; break; }
      if (on && live && (n - s) % d.sp.every === 0) { S[e + HM] = 0; const q = organR(d, p7, n); if (ev) ev.push({ k: 'organ', f, a: i, id: d.id, i: ((n - s) / d.sp.every) | 0, r: q + B.radius }); if (sector(G, S, i, q, d.ang, M(), d.push, 'body', slot, type, d.id, { stun: d.sp.stun })) used(); }
      if (n > s && (!(bt & BTN.BACK) || n >= s + a - 1)) { S[e + CD + slot] = Math.round((d.cd * 0.5 + d.cd * 0.5 * Math.min(1, (n - s) / a)) * TPS); S[e + CMB] = 1; S[e + AF] = -1; }
      break;
    case 'zip': { // けん玉の鎖鎌：玉が当たると、自分が相手の所へ飛んでいって切りつける。CMB=飛んでいく相手+1（30=切りつけた）
      const c = S[e + CMB];
      if (!c) { if (on && live) { const n0 = phn; if (sector(G, S, i, d.reach * Math.min(1, (n - s + 2) / a), d.ang, M() * d.sp.tip, 0, 'arm', slot, type, d.id, { stun: d.sp.stun })) { S[e + CMB] = PH[n0].t + 1; S[e + AF] = s + a - 1; S[e + HM] = 0; if (ev) ev.push({ k: 'zip', f, a: i, t: PH[n0].t, id: d.id }); } } } else if (c < 30) {
        const q = OE + (c - 1) * ES, dx = S[q + X] - S[e + X], dz = S[q + Z] - S[e + Z], l = hyp(dx, dz) || 1, g = l - B.radius - radOf(G, S, c - 1), out = n >= s + a + 24 || !S[q + LIVE] || S[q + Y] < -0.3;
        S[e + DIR] = angOf(dx, dz); S[e + KX] = 0; S[e + KZ] = 0;
        if (g < 0.4 || out) { S[e + CMB] = 30; S[e + AF] = s + a + r - 15; S[e + VX] *= 0.12; S[e + VZ] *= 0.12; if (live && !out && sector(G, S, i, d.sp.hit, 70, M() * (p7 ? 1.4 : 1), d.push, 'body', slot, 'slash', d.id, null)) used(); } else { const v = Math.min(d.sp.spd, (g / DT) * 0.6); S[e + VX] = (dx / l) * v; S[e + VZ] = (dz / l) * v; }
      }
      break;
    }
    case 'hanabi': // 花火の大筒：近く・中くらい・遠くへ、順番に打ち上げる。+7は、最後に大玉
      if (live) for (let c = 0; c < d.sp.n + (p7 ? 1 : 0); c++) if (n === s + c * d.sp.gap) {
        const T2 = Math.round(d.sp.delay * TPS), v = (d.sp.far[c] / T2) * TPS, big = c === d.sp.n ? 1.35 : 1, b = spawnB(S, BK.LOB, i, d.id, S[e + X], S[e + Y] + 1.4, S[e + Z], SIN[S[e + DIR]] * v, COS[S[e + DIR]] * v, T2, M(), d.push, Math.round(d.sp.blast * big * 100) / 100, slot);
        if (b >= 0) { S[b + 15] = qv(0.5 * 25 * d.sp.delay + 0.6 / d.sp.delay); if (S[e + Y] > 0.12) S[b + 13] |= 1; } used(); if (ev) ev.push({ k: 'fire', f, a: i, id: d.id, i: c });
      }
      break;
    case 'tatami': // 畳返し：前の床から畳がはね上がって、しばらく壁になる
      if (n === s && live) {
        for (let j = 0; j < MAXB; j++) { const b = OB + j * BS; if (S[b] === BK.TATAMI && S[b + 1] === i) S.fill(0, b, b + BS); }
        let x = S[e + X] + SIN[S[e + DIR]] * 1.55, z = S[e + Z] + COS[S[e + DIR]] * 1.55; const l = hyp(x, z), m = S[H.R] - 0.3; if (!G.island && l > m) { x *= m / l; z *= m / l; }
        const b = spawnB(S, BK.TATAMI, i, d.id, x, 0, z, 0, 0, (p7 ? 5 : d.sp.life) * 30, 0, 0, d.sp.wide, slot); if (b >= 0) S[b + 14] = S[e + DIR] >> 4; if (ev) ev.push({ k: 'flip', f, a: i, id: d.id, x, z, dir: S[e + DIR] });
      }
      if (on && live && sector(G, S, i, d.reach, d.ang, M(), d.push, 'legs', slot, type, d.id, { stun: 26 })) used();
      break;
    case 'float': // 風船の背中：ふくらむ時に、まわりを ぽよんと押して、空へうく
      if (n === s && live) { S[e + BKT] = Math.round(d.sp.time * TPS * (p7 ? 1.3 : 1)); S[e + GLI] = 2; S[e + VY] = Math.max(S[e + VY], 3.5); if (S[e + Y] >= -0.02) S[e + Y] = Math.max(S[e + Y], 0.02); S[e + KX] *= 0.4; S[e + KZ] *= 0.4; if (ev) ev.push({ k: 'float', f, t: i, id: d.id }); }
      if (on && live && sector(G, S, i, d.reach, 180, M(), d.push, 'body', slot, type, d.id, null)) used();
      break;
    case 'pop': { // ポップコーンの腕：近くへ広く、3回はじける。+7は、最後に大つぶ
      const N = d.sp.n; if (live) for (let c = 0; c < N; c++) if (n === s + c * d.sp.gap) { const w = d.sp.fan[c]; for (let j = 0; j < w.length; j++) shoot(S, i, d, M(), w[j], slot, j ? d.sp.side : 1, null, f); if (ev) ev.push({ k: 'fire', f, a: i, id: d.id, i: c }); if (c === N - 1) used(); }
      if (p7 && live && n === s + (N - 1) * d.sp.gap) { const q = SIN[S[e + DIR]], w = COS[S[e + DIR]], b = spawnB(S, BK.SHOT, i, d.id, S[e + X] + q * 0.8, S[e + Y] + 0.7, S[e + Z] + w * 0.8, q * d.sp.spd, w * d.sp.spd, (d.reach / d.sp.spd) * TPS, M() * 1.3, 2.4, 0.6, slot); if (b >= 0) { if (S[e + Y] > 0.12) S[b + 13] |= 1; S[b + 13] |= 64; } if (ev) ev.push({ k: 'fire', f, a: i, id: d.id, i: 3 }); }
      if (n >= s + (N - 1) * d.sp.gap + r) done = true;
      break;
    }
    case 'decoy': // ピエロの頭：自分の所に にせ者を置いて、けむりにまぎれて下がる（たおしている方へ。台の外へは出ない）
      if (n === s && live) {
        for (let j = 0; j < MAXB; j++) { const b = OB + j * BS; if (S[b] === BK.DECOY && S[b + 1] === i) S.fill(0, b, b + BS); }
        const l0 = hyp(S[e + X], S[e + Z]), m0 = G.island || l0 < S[H.R] - 0.4 ? 1 : (S[H.R] - 0.4) / l0, b = spawnB(S, BK.DECOY, i, d.id, S[e + X] * m0, 0, S[e + Z] * m0, 0, 0, 0, M(), d.push, d.reach, slot); if (b >= 0) { S[b + 12] = d.sp.life * TPS; S[b + 14] = S[e + DIR] >> 4; DECO[i] = b; decoN++; }
        const w0 = mv ? ((mv - 1) & 63) * 64 : (S[e + DIR] + 2048) & 4095; let go = -1; for (const g of [0, 512, -512, 1024, -1024, 1536, -1536, 2048]) { const w = (w0 + g + 4096) & 4095, x = S[e + X] + SIN[w] * d.sp.back, z = S[e + Z] + COS[w] * d.sp.back; if (G.island || hyp(x, z) < S[H.R] - 0.9) { go = w; break; } }
        S[e + KX] = 0; S[e + KZ] = 0; if (go >= 0) knock(S, e, SIN[go], COS[go], d.sp.back); S[e + INV] = Math.max(S[e + INV], 26); used(); if (ev) ev.push({ k: 'decoy', f, a: i, id: d.id });
      }
      break;
    case 'orbit': if (n === s && live) { S[e + BKT] = Math.round(d.sp.time * TPS * (p7 ? 1.3 : 1)); if (ev) ev.push({ k: 'orbit', f, t: i, id: d.id }); } break; // 木馬が回り始める。当たるのは orbit()
    case 'lift': { // 真夜中の観覧車：前の相手をゴンドラに乗せて、頭の上をこえて、後ろへ落とす（端では、横へ。これだけで場外にはしない）。CMB=乗せた相手+1（30=落とした後）
      const c = S[e + CMB], k = n - s - a;
      if (!c) {
        if (on && live) { const n0 = phn; if (sector(G, S, i, d.reach, d.ang, M() * d.sp.tip, 0, 'arm', slot, type, d.id, { stun: 24 })) { used(); let got = -1; for (let j = n0; j < phn; j++) { const h = PH[j], q = OE + h.t * ES; if (got < 0 && h.t < MAXP && S[q + INV] <= 0 && S[q + GRD] <= 0) { got = h.t; continue; } h.dmg = M() * 0.75; h.push = d.push; h.stun = 0; h.type = 'slam'; } if (got >= 0) { S[e + CMB] = got + 1; S[e + AF] = s + a - 1; if (ev) ev.push({ k: 'lift', f, a: i, t: got, id: d.id }); } } }
        if (k >= r) done = true;
      } else if (c < 30) {
        const t = c - 1, q = OE + t * ES, C = d.sp.carry * (p7 ? 1.75 : 1), u = clamp((k + 1) / C, 0, 1), w = liftAng(u, p7);
        if (!S[q + LIVE]) { S[e + CMB] = 30; S[e + AF] = s + a - 1; break; }
        const L = liftIn(G, S, tf + C - k), tn = liftTurn(S, e, L, d.sp.far + d.sp.room); if (tn) { const s0 = smooth(k / d.sp.turn), s1 = smooth((k + 1) / d.sp.turn); S[e + DIR] = (S[e + DIR] + clamp(Math.round(s0 < 1 ? (tn * (s1 - s0)) / (1 - s0) : tn), -110, 110) + 4096) & 4095; } // 後ろに落とす場所が無い時は、横へ向きを変えながら運ぶ
        const fx = SIN[S[e + DIR]], fz = COS[S[e + DIR]], R1 = L + (S[H.R] - 0.3 - L) * (1 - u); let px = S[e + X] + fx * d.sp.far * COS[w & 4095], pz = S[e + Z] + fz * d.sp.far * COS[w & 4095]; const pr = hyp(px, pz); if (pr > R1) { px *= R1 / pr; pz *= R1 / pr; } // 運んでいる間も、舞台の上から出ない
        S[q + X] = px; S[q + Z] = pz; S[q + Y] = Math.max(0, S[e + Y]) + Math.max(0.02, liftY(d, w, p7)); S[q + VX] = S[q + VZ] = S[q + VY] = S[q + KX] = S[q + KZ] = 0; stopAct(S, q); S[q + STUN] = Math.max(S[q + STUN], 4);
        if (k + 1 >= C) { S[e + CMB] = 30; S[e + AF] = s + a - 1; if (live) { const h = addHit(); h.a = i; h.t = t; h.dmg = M() * (p7 ? 1.25 : 1); h.push = d.push; h.zone = 'head'; h.slot = slot; h.type = 'lift'; h.id = d.id; h.kx = -fx; h.kz = -fz; h.ox = S[q + X] + SIN[S[q + DIR]]; h.oz = S[q + Z] + COS[S[q + DIR]]; h.air = true; if (ev) ev.push({ k: 'drop', f, a: i, t, id: d.id, x: S[q + X], z: S[q + Z] }); } }
      } else if (k >= r) done = true;
      break;
    }
    case 'jam': // アンテナの頭：前へ、混線の電波
      if (n === s && ev && live) ev.push({ k: 'jamwave', f, a: i, id: d.id });
      if (on && live && sector(G, S, i, d.reach, d.ang, M(), d.push, 'head', slot, type, d.id, { jam: Math.round(d.sp.jam * TPS) })) used();
      break;
    case 'boost': // ブースターの背中：たおしている方（たおしていなければ、前）へ一気に飛ぶ。空中でも使える。落ちかけた時は、床の高さまで上がる
      if (!n && mv) S[e + DIR] = ((mv - 1) & 63) * 64;
      if (n === s) { const y = S[e + Y]; if (y < 0) S[e + VY] = Math.sqrt(2 * B.gravity * (0.7 - y)); else { S[e + VY] = Math.max(S[e + VY], 2.2); S[e + Y] = Math.max(y, 0.02); } if (ev) ev.push({ k: 'boost', f, a: i, id: d.id }); }
      if (on) {
        const v = (d.sp.dist / a) * TPS, w = S[e + DIR]; S[e + VX] = SIN[w] * v; S[e + VZ] = COS[w] * v; S[e + KX] = 0; S[e + KZ] = 0; if (S[e + Y] > 0) S[e + VY] = Math.max(S[e + VY], 0.4);
        if (live) { S[e + DIR] = (w + 2048) & 4095; if (sector(G, S, i, d.reach * (p7 ? 1.6 : 1), d.ang, M(), d.push, 'body', slot, 'flame', d.id, null)) used(); S[e + DIR] = w; } // 後ろの炎
      } else if (n === s + a) { S[e + VX] *= 0.3; S[e + VZ] *= 0.3; }
      break;
    case 'hole': // ブラックホールのゴミ箱：いま相手がいる所まで、黒い玉がゆっくり進む。玉は1人1つまで
      if (n === s && live) {
        for (let j = 0; j < MAXB; j++) { const b = OB + j * BS; if (S[b] === BK.HOLE && S[b + 1] === i) S.fill(0, b, b + BS); }
        const t = S[e + TGT], c = decoyFor(S, e, t), q = c >= 0 ? c + 3 : OE + t * ES, l = t >= 0 ? clamp(hyp(S[q + X] - S[e + X], S[q + Z] - S[e + Z]), 1.8, d.reach) : d.reach, u = SIN[S[e + DIR]], w = COS[S[e + DIR]];
        const b = spawnB(S, BK.HOLE, i, d.id, S[e + X] + u * 0.8, 0.7, S[e + Z] + w * 0.8, u * d.sp.spd, w * d.sp.spd, ((l - 0.8) / d.sp.spd) * TPS, M(), d.push, d.sp.size, slot); if (b >= 0 && p7) S[b + 13] |= 4;
        used(); if (ev) ev.push({ k: 'fire', f, a: i, id: d.id });
      }
      break;
    case 'laser': // レーザー衛星：相手の頭の上に、光の柱を落とす。1人1本まで
      if (n === s && live) {
        for (let j = 0; j < MAXB; j++) { const b = OB + j * BS; if (S[b] === BK.SAT && S[b + 1] === i) S.fill(0, b, b + BS); }
        const t = S[e + TGT], c = decoyFor(S, e, t), q = c >= 0 ? c + 3 : OE + t * ES; let dx = SIN[S[e + DIR]] * 4, dz = COS[S[e + DIR]] * 4; if (t >= 0) { dx = S[q + X] - S[e + X]; dz = S[q + Z] - S[e + Z]; } const l = hyp(dx, dz) || 1, m = Math.min(1, d.reach / l);
        const b = spawnB(S, BK.SAT, i, d.id, S[e + X] + dx * m, 0, S[e + Z] + dz * m, 0, 0, (d.sp.wait + d.sp.time) * TPS, M(), d.push, Math.round(d.sp.r * (p7 ? 130 : 100)) / 100, slot); if (b >= 0) S[b + 14] = t + 1;
        used(); if (ev) ev.push({ k: 'sat', f, a: i, id: d.id });
      }
      break;
    case 'panel': { // 迷子の衛星のパネル：押している間、光をためる（BKT=0〜100）。はなすと、ためた分だけ太い光線。CMB=1は、撃っている所
      if (S[e + CMB] === 1) { const c = S[e + BKT] / 100; if (n === 4 && ev && live) ev.push({ k: 'ray', f, a: i, id: d.id, i: S[e + BKT] }); if (n >= 4 && n < 10 && live && sector(G, S, i, d.reach, d.ang * (0.6 + c * 0.9) * (p7 ? 1.4 : 1), M() * (d.sp.low + (1 - d.sp.low) * c), d.push * (0.45 + 0.55 * c), 'body', slot, type, d.id, null)) used(); if (n >= 10 + r) { done = true; S[e + BKT] = 0; } break; }
      if (!n) { S[e + BKT] = 0; S[e + CD + slot] = 96; } if (n >= s) { const add = Math.round(d.sp.fill * (n - s + 1)) - Math.round(d.sp.fill * (n - s)); if (S[e + BKT] < 100 && S[e + BKT] + add >= 100 && ev) ev.push({ k: 'charged', f, t: i }); S[e + BKT] = Math.min(100, S[e + BKT] + add); }
      if (n > s && (!(bt & BTN.BACK) || n >= s + a - 1)) { S[e + CD + slot] = Math.round(d.cd * (0.5 + S[e + BKT] / 200) * TPS); S[e + CMB] = 1; S[e + AF] = -1; }
      break;
    }
    case 'pump': { // ポンプの腕：押している間、水を出し続けて、前の相手を じりじり押しもどす。CMB=1は、止めた後
      if (S[e + CMB] === 1) { if (n >= r) done = true; break; }
      const T = p7 ? Math.round(a * 1.3) : a; if (n === s && ev && live) ev.push({ k: 'pump', f, a: i, id: d.id });
      if (n >= s && live) { spray(G, S, i, d); if ((n - s) % d.sp.every === 0) { S[e + HM] = 0; if (n === s ? sector(G, S, i, d.reach * 0.6, d.ang * 2, M() * 1.5, d.push, 'body', slot, type, d.id, { slow: d.sp.slow }) : sector(G, S, i, d.reach, d.ang, M(), 0, 'body', slot, type, d.id, { soft: true, slow: d.sp.slow })) used(); } } // 出し始めの一吹きは、ドンと押しはなす
      if (n > s && (!(bt & (1 << slot)) || n >= s + T - 1)) { S[e + CD + slot] = Math.round((0.4 + (d.cd * (n - s)) / T) * TPS); S[e + CMB] = 1; S[e + AF] = -1; }
      break;
    }
    case 'surge': // 潜水かぶとの頭：前へ大波を走らせる。動きは runShot
      if (n === s && live) { const u = SIN[S[e + DIR]], w = COS[S[e + DIR]]; spawnB(S, BK.SURGE, i, d.id, S[e + X] + u * 0.8, 0, S[e + Z] + w * 0.8, u * d.sp.spd, w * d.sp.spd, (d.reach / d.sp.spd) * TPS, M(), 0, d.sp.wide, slot); used(); if (ev) ev.push({ k: 'surge', f, a: i, id: d.id }); }
      break;
    case 'trap': // たこつぼの背中：つぼを置く。1人1つまで
      if (n === s && live) {
        for (let j = 0; j < MAXB; j++) { const b = OB + j * BS; if (S[b] === BK.POT && S[b + 1] === i && !S[b + 17]) S.fill(0, b, b + BS); }
        let x = S[e + X] + SIN[S[e + DIR]] * 1.15, z = S[e + Z] + COS[S[e + DIR]] * 1.15; const l = hyp(x, z), m = S[H.R] - 0.8; if (!G.island && l > m) { x *= m / l; z *= m / l; }
        const b = spawnB(S, BK.POT, i, d.id, x, 0, z, 0, 0, d.sp.life * 15, M(), 0, d.reach, slot); if (b >= 0) { S[b + 14] = Math.round(d.sp.arm * TPS); if (p7) S[b + 13] |= 4; }
        used(); if (ev) ev.push({ k: 'fire', f, a: i, id: d.id });
      }
      break;
    case 'anchor': // 錨のハンマー：当たると、くさりでつながる（applyHit の chainTo）
      if (n >= s - 6 && n < s + a) lunge = L / (a + 6);
      if (on && live && sector(G, S, i, d.reach, d.ang, M(), d.push, 'arm', slot, type, d.id, null)) used();
      break;
    case 'cord': if (n === s && live) { S[e + BKT] = Math.round(d.sp.time * TPS); if (ev) ev.push({ k: 'cord', f, t: i, id: d.id }); } break; // 近い相手へ、コードがのびる。しびれるのは orbit()
    case 'cannon': // 沈没船の大砲：床をはねる鉄の玉。3発目は、まぼろしの船が横一列に撃つ
      if (n === s && live) {
        const vol = S[e + CMB] === 1, N = vol ? (p7 ? d.sp.n7 : d.sp.n) : 1, u = SIN[S[e + DIR]], w = COS[S[e + DIR]]; S[e + VLT] = (S[e + VLT] & 3) + (vol ? 0 : Math.min(2, (S[e + VLT] >> 2) + 1) * 4);
        for (let c = 0; c < N; c++) { const o = (c - (N - 1) / 2) * d.sp.gap, b = spawnB(S, BK.BALL, i, d.id, S[e + X] + u * 0.9 + w * o, S[e + Y] + 0.8, S[e + Z] + w * 0.9 - u * o, u * d.sp.spd, w * d.sp.spd, (d.reach / d.sp.spd) * TPS, M(), d.push, d.sp.size, slot); if (b >= 0) { S[b + 15] = 2; if (S[e + Y] > 0.12) S[b + 13] |= 1; if (vol) S[b + 13] |= 64; } }
        used(); if (ev) ev.push({ k: 'fire', f, a: i, id: d.id, i: vol ? N : 0 });
      }
      break;
    case 'wind': if (n === s && live) { S[e + WND] = Math.round(d.sp.fast * TPS * (p7 ? 1.3 : 1)); if (ev) ev.push({ k: 'wind', f, t: i }); } break;
    case 'mine':
      if (n === s && live) { // 箱は1人1つまで。前の箱は消える
        for (let j = 0; j < MAXB; j++) { const b = OB + j * BS; if (S[b] === BK.BOX && S[b + 1] === i) S.fill(0, b, b + BS); }
        let x = S[e + X] + SIN[S[e + DIR]], z = S[e + Z] + COS[S[e + DIR]]; const l = hyp(x, z), m = S[H.R] - 0.8; if (!G.island && l > m) { x *= m / l; z *= m / l; }
        const b = spawnB(S, BK.BOX, i, d.id, x, 0, z, 0, 0, d.sp.life * 15, M(), d.push, d.reach, slot); if (b >= 0) { S[b + 14] = Math.round(d.sp.arm * TPS); if (p7) S[b + 13] |= 4; }
        used(); if (ev) ev.push({ k: 'fire', f, a: i, id: d.id });
      }
      break;
    default: done = true;
  }
  if (lunge) { const c = SIN[S[e + DIR]] * lunge, g = COS[S[e + DIR]] * lunge; S[e + X] += c; S[e + Z] += g; }
  S[e + AF]++;
  if (done || (fr && type !== 'shot' && type !== 'boomer' && type !== 'lob' && type !== 'pop' && type !== 'lift' && type !== 'pump' && S[e + AF] >= s + a + r)) {
    if (type === 'combo') S[e + CWT] = 14;
    S[e + ACT] = 0; S[e + AF] = 0; S[e + HM] = 0;
  }
}
// 観覧車で運ぶ道すじ（u=0〜1）。前からゆっくり上がって、頭の上をこえたら、後ろへ一気に落ちる。+7は、頭の上でもう1周
// 落としてよい所の半径（tf に落として、その1.25秒後までに くずれる床は、のぞく）と、後ろへ need m の空きができるまで、あとどれだけ向きを変えるか（近い方の横へ）
const liftIn = (G, S, tf) => { const R = Math.min(S[H.R], floorAt(G, S, tf + 75)); return R - Math.min(1, R * 0.2); }, smooth = (v) => (v >= 1 ? 1 : v * v * (3 - 2 * v));
function liftTurn(S, e, L, need) {
  const x = S[e + X], z = S[e + Z], r = hyp(x, z); if (r < 0.05) return 0;
  const c = (L * L - r * r - need * need) / (2 * r * need); if (c >= 1) return 0; // どちらを向いても空きがある
  const lim = c <= -1 ? 2048 : angOf(Math.sqrt(1 - c * c), c), df = angDiff((S[e + DIR] + 2048) & 4095, angOf(x, z)), ad = df < 0 ? -df : df; // lim=外の向きから、これだけ はなれていれば空きがある
  return ad >= lim ? 0 : df < 0 ? ad - lim : lim - ad;
}
export const liftAng = (u, p7) => { const T = p7 ? 5320 : 1224, c = p7 ? 0.82 : 0.7; if (u < c) { const v = u / c; return Math.round(T * v * v * (3 - 2 * v)); } const v = (u - c) / (1 - c); return Math.round(T + ((p7 ? 6144 : 2048) - T) * v * v); };
export const liftY = (d, w, p7) => (p7 && w > 1024 && w < 5120 ? d.sp.loop + (d.sp.high - d.sp.loop) * SIN[w & 4095] : d.sp.high * SIN[w & 4095]);
export const organR = (d, p7, n) => Math.min(d.reach, d.sp.near + (p7 ? 4 : 0) + Math.max(0, Math.floor((n - d.f[0]) / d.sp.every)) * d.sp.far); // オルガンの音が届く距離
function wave(S, i, id, spd, range, dmg, push, r, slot, once) { // once=その一ふりでもう当たった人には、重ねて当たらない（届く所がのびるだけ。強さは1割増しくらいに）。敵とボスには重なる
  const e = OE + i * ES, dir = S[e + DIR];
  const b = spawnB(S, BK.WAVE, i, id, S[e + X] + SIN[dir] * 1.0, 0.1, S[e + Z] + COS[dir] * 1.0, SIN[dir] * spd, COS[dir] * spd, (range / spd) * TPS, dmg, push, r, slot); if (once && b >= 0) S[b + 12] = S[e + HM] & ((1 << MAXP) - 1);
}
function spray(G, S, i, d) { // ポンプの水：前にいる相手を、少しずつ押しもどす（歩けば、水の中を進める。ひるみは無い）
  const e = OE + i * ES, fx = SIN[S[e + DIR]], fz = COS[S[e + DIR]];
  for (let t = 0; t < ME; t++) {
    if (t === i || (t >= G.n && t < MAXP) || (t >= MAXP && !G.mobs)) continue; const q = OE + t * ES; if (!S[q + LIVE] || !foe(G, i, t) || (t < MAXP ? S[q + INV] > 0 : isBoss(S[q + KIND])) || S[q + Y] - S[e + Y] > 1.35 || S[q + Y] < -0.3) continue;
    const dx = S[q + X] - S[e + X], dz = S[q + Z] - S[e + Z], al = dx * fx + dz * fz, pe = Math.abs(dx * fz - dz * fx), rt = radOf(G, S, t), gap = hyp(dx, dz) - B.radius - rt; if (al < 0 || gap > d.reach || pe > 0.35 + al * 0.22 + rt * 0.8) continue;
    const w = t < MAXP ? clamp(D[t * DS + 2], 0.5, 1.3) * (S[q + STK] > 0 ? 0.15 : 1) * (S[q + GRD] > 0 ? 0.35 : 1) : Math.min(1.3, 90 / FOES[S[q + KIND]].w), v = d.sp.v * (1 - (0.45 * Math.max(0, gap)) / d.reach) * w * DT; S[q + X] += fx * v; S[q + Z] += fz * v;
  }
}
function pullNear(G, S, i, reach, ang, spd) { // +7ドリル：少しずつ引き寄せる
  const e = OE + i * ES;
  for (let t = 0; t < G.n; t++) {
    const q = OE + t * ES; if (t === i || !S[q + LIVE] || !foe(G, i, t)) continue;
    const dx = S[e + X] - S[q + X], dz = S[e + Z] - S[q + Z], d = hyp(dx, dz);
    if (d > 1.1 && d - 1 < reach && Math.abs(angDiff(angOf(-dx, -dz), S[e + DIR])) < ang * DEG) { S[q + X] += (dx / d) * spd * DT; S[q + Z] += (dz / d) * spd * DT; }
  }
}
function shoot(S, i, d, dmg, deg, slot, mul, ev, f) {
  const e = OE + i * ES, dir = (S[e + DIR] + Math.round(deg * DEG) + 4096) & 4095, sp = d.sp.spd;
  const b = spawnB(S, BK.SHOT, i, d.id, S[e + X] + SIN[dir] * 0.8, S[e + Y] + 0.7, S[e + Z] + COS[dir] * 0.8, SIN[dir] * sp, COS[dir] * sp, (d.reach / sp) * TPS, dmg * mul, d.push * mul, d.sp.size || 0.32, slot);
  if (b >= 0) { S[b + 13] |= (S[e + Y] > 0.12 ? 1 : 0) | (mul < 1 ? 32 : 0); aimUp(S, b, e, sp); } // 32=+7の横の弾
  if (ev) ev.push({ k: 'fire', f, a: i, id: d.id });
}
function aimUp(S, b, e, v) { const t = S[e + TGT]; if (t < 0) return; const q = OE + t * ES; if (t >= MAXP) { if (S[q + Y] < 1 || !isBoss(S[q + KIND]) || junkNear(S, S[e + X], S[e + Z], 3.2) >= 0) return; } else if (S[q + GLI] !== 2 && (e >= OE + MAXP * ES || S[e + GLI] !== 2)) return; const l = Math.max(1, hyp(S[q + X] - S[b + 3], S[q + Z] - S[b + 5])); S[b + 15] = qv(clamp(((S[q + Y] + 0.7 - S[b + 4]) / l) * v, -v, v)); } // 風船でういている相手へは、ななめ上へ。自分がういている時は、ななめ下へ撃つ
// +7の弾と連打：もう当たった人に重なる分は、軽いダメージだけ（押し出し・ひるみ・続けて当たった数は無し。盾で防いだ人には足さない）。
// ふつうに当てると、弱い押し出しが強い押し出しを上書きして、相手の無敵も早く出るので、+7にした方が損になる。敵とボスには、ふつうに重なる
function sides(S, b, t) { // まん中の弾が t に当たった：いっしょに撃った横の弾（残りのコマ数が同じ）に、印を付ける
  for (let c = OB; c < OB + MAXB * BS; c += BS) if (S[c] === BK.SHOT && S[c + 13] & 32 && S[c + 1] === S[b + 1] && S[c + 2] === S[b + 2] && S[c + 16] === S[b + 16] && Math.abs(S[c + 8] - S[b + 8]) < 2 && !((S[c + 12] / 2 ** t) & 1)) S[c + 12] += 2 ** t;
}
function graze(G, S, i, id, dmg, slot) { // 連打の3発目が当たった人に、衝撃波の分を足す
  const e = OE + i * ES;
  for (let t = 0; t < G.n; t++) {
    const q = OE + t * ES; if (!((S[e + HM] / 2 ** t) & 1) || !S[q + LIVE] || S[q + INV] > 0 || S[q + GRD] > 0) continue;
    const h = addHit(), dx = S[q + X] - S[e + X], dz = S[q + Z] - S[e + Z], l = hyp(dx, dz) || 1;
    h.a = i; h.t = t; h.dmg = dmg; h.push = 0; h.zone = 'legs'; h.slot = slot; h.type = 'wave'; h.id = id; h.soft = true; h.kx = dx / l; h.kz = dz / l; h.ox = S[e + X]; h.oz = S[e + Z];
  }
}
function lot(G, S, i, d, inst, r, n, s, a, slot, f, ev, used, h) { // h=2つ同時に出た時の、1つずつの強さ
  const e = OE + i * ES, m = mulOf(G, S, i, slot) * h, sp = d.sp, on = n >= s && n < s + a;
  if (n === s && ev) ev.push({ k: 'lot', f, a: i, r });
  if (r === 0 && on) { if (sector(G, S, i, d.reach, d.ang, d.dmg * m, d.push, 'arm', slot, 'lottery', d.id, null)) used(); }
  if (r === 1 && n === s) {
    const dir = S[e + DIR]; const b = spawnB(S, BK.SHOT, i, d.id, S[e + X] + SIN[dir] * 0.8, S[e + Y] + 0.7, S[e + Z] + COS[dir] * 0.8, SIN[dir] * sp.shotSpd, COS[dir] * sp.shotSpd, (sp.shotRange / sp.shotSpd) * TPS, sp.shotDmg * m, sp.shotPush, 0.35, slot);
    if (b >= 0) { if (S[e + Y] > 0.12) S[b + 13] |= 1; aimUp(S, b, e, sp.shotSpd); } used();
  }
  if (r === 2 && on) { if (sector(G, S, i, sp.gustReach, sp.gustAng, sp.gustDmg * m, sp.gustPush, 'body', slot, 'gust', d.id, null)) used(); }
  if (r === 3 && n === s) { for (let c = 0; c < 6; c++) { const k = S[e + SL + c]; if (k >= 0) { const o = OI + k * IS; S[o + 1] = q1(Math.min(G.inst[k].hp, S[o + 1] + sp.heal * h)); } } if (ev) ev.push({ k: 'heal', f, t: i }); }
}

// ---------- 弾 ----------
function runShots(G, S, f, tf, ev) {
  for (let j = 0; j < MAXB; j++) {
    const b = OB + j * BS, k = S[b]; if (!k) continue;
    if (k >= BK.FOE && k <= BK.FOEZONE) G.mobs.shot(G, S, b, f, ev, addHit); else runShot(G, S, b, k, f, ev, tf);
    if (!S[b]) S.fill(0, b, b + BS); // 消えた弾は数字を全部0に戻す
  }
}
function runShot(G, S, b, k, f, ev, tf) {
  {
    const o = S[b + 1], eo = OE + o * ES;
    S[b + 8]--;
    if (k === BK.SHOT || k === BK.WAVE) {
      S[b + 3] = q10(S[b + 3] + S[b + 6] * DT); S[b + 5] = q10(S[b + 5] + S[b + 7] * DT); if (S[b + 15]) S[b + 4] = q10(S[b + 4] + S[b + 15] * DT); if (k === BK.SHOT && PARTS[S[b + 2]].sp.grow) S[b + 11] = Math.min(1.3, Math.round((S[b + 11] + PARTS[S[b + 2]].sp.grow) * 100) / 100); // 進むほど大きくなる玉
      if (hitB(G, S, b, f, ev, k === BK.SHOT ? 'body' : 'legs') && k === BK.SHOT) { S[b] = 0; return; }
      if (S[b + 8] <= 0) S[b] = 0;
    } else if (k === BK.BOOMER) {
      if (S[b + 14] > 0) { S[b + 14]--; if (S[b + 14] === 0) { S[b + 12] = 0; S[b + 13] |= 2; S[b + 15] = -S[b + 15]; } } else {
        const dx = S[eo + X] - S[b + 3], dz = S[eo + Z] - S[b + 5], d = hyp(dx, dz), sp = PARTS[S[b + 2]].sp.spd;
        if (d < 0.7 || !S[eo + LIVE]) { S[b] = 0; return; }
        S[b + 6] = qv((dx / d) * sp); S[b + 7] = qv((dz / d) * sp);
      }
      S[b + 3] = q10(S[b + 3] + S[b + 6] * DT); S[b + 5] = q10(S[b + 5] + S[b + 7] * DT); if (S[b + 15]) S[b + 4] = q10(Math.max(0.7, S[b + 4] + S[b + 15] * DT));
      hitB(G, S, b, f, ev, 'arm');
      if (S[b + 8] <= 0) S[b] = 0;
    } else if (k === BK.LOB) {
      S[b + 3] = q10(S[b + 3] + S[b + 6] * DT); S[b + 5] = q10(S[b + 5] + S[b + 7] * DT);
      S[b + 15] = qv(S[b + 15] - 25 * DT); S[b + 4] = q10(Math.max(0, S[b + 4] + S[b + 15] * DT));
      if (S[b + 8] <= 0) {
        const d = PARTS[S[b + 2]], x = S[b + 3], z = S[b + 5];
        const n0 = phn; blast(G, S, b, x, z, S[b + 11], S[b + 9], S[b + 10]); if (!d.sp.pool) for (let c = n0; c < phn; c++) { PH[c].zone = 'head'; PH[c].type = 'hanabi'; } // 花火は、空から頭の上にふる
        if (ev) ev.push({ k: 'boom', f, x, z, r: S[b + 11], id: S[b + 2], a: o });
        const mini = S[b + 13] & 8, split = S[b + 13] & 4, dm = S[b + 9], sl = S[b + 16];
        if (split) for (let c = 0; c < 3; c++) {
          const a = (c * 1365 + (f * 37 & 1023)) & 4095, nb = spawnB(S, BK.LOB, o, S[b + 2], x, 0.3, z, SIN[a] * 4.2, COS[a] * 4.2, 24, dm * 0.25, 1, 1.1, sl);
          if (nb >= 0) { S[nb + 15] = 5; S[nb + 13] |= 8; }
        }
        if (mini || !d.sp.pool || hyp(x, z) > S[H.R] + 0.5) { S[b] = 0; return; }
        S[b] = BK.POOL; S[b + 4] = 0; S[b + 6] = 0; S[b + 7] = 0; S[b + 8] = Math.round(d.sp.pool * TPS); S[b + 9] = q1((dm / d.dmg) * d.sp.poolDmg); S[b + 10] = 0; S[b + 12] = 0; S[b + 14] = 0; S[b + 15] = 0;
      }
    } else if (k === BK.POOL || k === BK.TRAIL) {
      const every = k === BK.POOL ? Math.round(PARTS[S[b + 2]].sp.poolEvery * TPS) : 15;
      if (S[b + 8] % every === 0) zoneHit(G, S, b, true);
      if (S[b + 8] <= 0) S[b] = 0;
    } else if (k === BK.TORNADO) {
      S[b + 3] = q10(S[b + 3] + S[b + 6] * DT); S[b + 5] = q10(S[b + 5] + S[b + 7] * DT);
      if (S[b + 8] % B.twist[4] === 0) zoneHit(G, S, b, false);
      if (S[b + 8] <= 0) S[b] = 0;
    } else if (k === BK.BOX) { // びっくり箱。残り(8)は4コマに1つ減る。14=ふたが効くまで／はねた後の残り。13の印：4=もう1回はねる 16=はねた
      if (f & 3 || S[b + 8] < 0) S[b + 8]++;
      if (!G.boss && tf >= 0) { ride(G, S[b + 3], S[b + 5], tf); S[b + 3] = q10(S[b + 3] + RD[0] * DT); S[b + 5] = q10(S[b + 5] + RD[1] * DT); }
      const x = S[b + 3], z = S[b + 5]; if (!G.island && hyp(x, z) > S[H.R] - 0.1) { S[b] = 0; return; }
      if (S[b + 14] > 0) { if (--S[b + 14] === 0 && S[b + 13] & 16) { if (S[b + 13] & 4) { S[b + 13] &= ~20; S[b + 14] = 20; } else S[b] = 0; } return; }
      for (let t = 0; t < ME; t++) {
        if (t === o || (t >= G.n && t < MAXP) || (t >= MAXP && !G.mobs)) continue;
        const q = OE + t * ES; if (!S[q + LIVE] || !foe(G, o, t) || S[q + Y] > 0.6 || S[q + Y] < -0.3 || (t < MAXP && S[q + INV] > 0)) continue;
        if (hyp(S[q + X] - x, S[q + Z] - z) > PARTS[S[b + 2]].sp.near + radOf(G, S, t) - B.radius) continue;
        blast(G, S, b, x, z, S[b + 11], S[b + 9], S[b + 10]); S[b + 13] |= 16; S[b + 14] = 34; if (ev) ev.push({ k: 'jack', f, a: o, id: S[b + 2], x, z, r: S[b + 11] }); return;
      }
      if (S[b + 8] <= 0) S[b] = 0;
    } else if (k === BK.KEYS) { // 床の鍵盤。15=はじめの残り。1列（奥へ1.5m）ずつ、手前から順番にふき上がる
      const P = PARTS[S[b + 2]], n = S[b + 15] - S[b + 8] - 1, c = Math.floor(n / P.sp.gap), g = n - c * P.sp.gap, D1 = P.reach / P.sp.rows, last = c === P.sp.rows - 1; if (c < P.sp.rows) {
        const ux = S[b + 6] / 8, uz = S[b + 7] / 8; if (g === 0) { S[b + 12] = 0; if (ev) ev.push({ k: 'key', f, a: o, i: c, id: S[b + 2], x: S[b + 3] + ux * (c + 0.5) * D1, z: S[b + 5] + uz * (c + 0.5) * D1 }); }
        if (g < 5) for (let t = 0; t < ME; t++) {
          if (t === o || (t >= G.n && t < MAXP) || (t >= MAXP && !G.mobs)) continue; const q = OE + t * ES; if (!S[q + LIVE] || !foe(G, o, t) || (S[b + 12] / 2 ** t) & 1 || (t < MAXP && (S[q + Y] > 0.7 || S[q + Y] < -0.3))) continue;
          const dx = S[q + X] - S[b + 3], dz = S[q + Z] - S[b + 5], al = dx * ux + dz * uz, pe = Math.abs(dx * uz - dz * ux), rt = radOf(G, S, t) * 0.8; if (al < c * D1 - rt || al > (c + 1) * D1 + rt || pe > S[b + 11] + rt) continue;
          S[b + 12] += 2 ** t; const h = addHit(); h.a = o; h.t = t; h.dmg = S[b + 9]; h.push = last ? P.sp.last : S[b + 10]; h.zone = 'legs'; h.slot = S[b + 16]; h.type = 'keys'; h.id = S[b + 2]; h.b = b; h.drill = true; h.stun = last ? 0 : 16; h.kx = ux; h.kz = uz; h.ox = S[q + X] - ux * 3; h.oz = S[q + Z] - uz * 3;
        }
      }
      if (S[b + 8] <= 0) S[b] = 0;
    } else if (k === BK.DECOY) { // ピエロの にせ者：なぐられるか、時間がたつと、ばくはつする。残りは12（8はいつも0）。13の印：1=なぐられた
      S[b + 8] = 0; S[b + 12]--;
      if (!G.boss && tf >= 0) { ride(G, S[b + 3], S[b + 5], tf); S[b + 3] = q10(S[b + 3] + RD[0] * DT); S[b + 5] = q10(S[b + 5] + RD[1] * DT); } if (!G.island && hyp(S[b + 3], S[b + 5]) > S[H.R]) { S[b] = 0; return; }
      if (S[b + 13] & 1 || S[b + 12] <= 0) { const n0 = phn; if (tf >= 0) blast(G, S, b, S[b + 3], S[b + 5], S[b + 11], S[b + 9], S[b + 10]); for (let c = n0; c < phn; c++) { PH[c].zone = 'body'; PH[c].type = 'decoy'; } if (ev) ev.push({ k: 'decoyboom', f, a: o, id: S[b + 2], x: S[b + 3], z: S[b + 5], r: S[b + 11], hit: S[b + 13] & 1 }); S[b] = 0; }
    } else if (k === BK.HOLE) { // ブラックホール：止まった所で開いて、まわりの相手・弾・落ちたパーツを吸いよせてから、はじける。14=開いている残り（0=まだ進んでいる）。13の印：4=+7（広い）
      const P = PARTS[S[b + 2]].sp, wide = P.pull * (S[b + 13] & 4 ? 1.3 : 1);
      if (!S[b + 14]) {
        S[b + 3] = q10(S[b + 3] + S[b + 6] * DT); S[b + 5] = q10(S[b + 5] + S[b + 7] * DT); let on = S[b + 8] <= 0;
        for (let t = 0; t < ME && !on; t++) { if (t === o || (t >= G.n && t < MAXP) || (t >= MAXP && !G.mobs)) continue; const q = OE + t * ES; if (S[q + LIVE] && foe(G, o, t) && S[q + Y] < 1.6 && S[q + Y] > -0.5 && hyp(S[q + X] - S[b + 3], S[q + Z] - S[b + 5]) < S[b + 11] + radOf(G, S, t)) on = true; }
        if (on) { S[b + 6] = 0; S[b + 7] = 0; S[b + 8] = 0; S[b + 14] = Math.round(P.time * TPS); if (ev) ev.push({ k: 'hole', f, a: o, id: S[b + 2], x: S[b + 3], z: S[b + 5], r: wide }); } return;
      }
      S[b + 8] = 0; const n = --S[b + 14], x = S[b + 3], z = S[b + 5];
      for (let t = 0; t < ME; t++) {
        if (t === o || (t >= G.n && t < MAXP) || (t >= MAXP && !G.mobs)) continue; const q = OE + t * ES; if (!S[q + LIVE] || !foe(G, o, t) || S[q + Y] > 2.4 || S[q + Y] < -0.5 || (t < MAXP && S[q + INV] > 0)) continue;
        const dx = x - S[q + X], dz = z - S[q + Z], g = hyp(dx, dz); if (g > wide + (t < MAXP ? 0 : radOf(G, S, t))) continue; const ux = g > 0.05 ? dx / g : 0, uz = g > 0.05 ? dz / g : 1;
        if (n && n % 15 === 0 && g < P.core + radOf(G, S, t)) { const h = addHit(); h.a = o; h.t = t; h.dmg = S[b + 9] * 0.14; h.push = 0; h.zone = 'body'; h.slot = S[b + 16]; h.type = 'hole'; h.id = S[b + 2]; h.soft = true; h.kx = ux; h.kz = uz; h.ox = x; h.oz = z; }
        if (g < 0.2 || (t >= MAXP && isBoss(S[q + KIND]))) continue; const w = t < MAXP ? clamp(D[t * DS + 2], 0.5, 1.3) * (S[q + STK] > 0 ? 0.15 : 1) * (S[q + GRD] > 0 ? 0.5 : 1) : 1, go = Math.min(g, P.v * (1.15 - (0.5 * g) / wide) * w * DT); S[q + X] += ux * go; S[q + Z] += uz * go;
      }
      for (let j = 0; j < MAXB; j++) { // 弾は曲げて、近くに来た物は のみこむ
        const c = OB + j * BS, w = S[c]; if ((w !== BK.SHOT && w !== BK.BOOMER && w !== BK.TORNADO && w !== BK.FOE && w !== BK.BALL) || !foe(G, o, S[c + 1])) continue; const dx = x - S[c + 3], dz = z - S[c + 5], g = hyp(dx, dz) || 0.01; if (g > wide) continue;
        if (g < 0.7) { if (ev) ev.push({ k: 'gulp', f, x, z }); S.fill(0, c, c + BS); continue; } const v = hyp(S[c + 6], S[c + 7]) || 1, vx = (S[c + 6] / v) * 0.86 + (dx / g) * 0.14, vz = (S[c + 7] / v) * 0.86 + (dz / g) * 0.14, l = hyp(vx, vz) || 1; S[c + 6] = qv((vx / l) * v); S[c + 7] = qv((vz / l) * v);
      }
      if (!G.island) for (let c = 0; c < G.inst.length; c++) { const p = OI + c * IS; if (S[p] !== 1 && S[p] !== 2) continue; const dx = x - S[p + 2], dz = z - S[p + 3], g = hyp(dx, dz); if (g > wide + 0.6 || g < 0.3) continue; const go = Math.min(g, 3.6 * DT); S[p + 2] = q10(S[p + 2] + (dx / g) * go); S[p + 3] = q10(S[p + 3] + (dz / g) * go); } // 落ちたパーツも寄ってくる
      if (n <= 0) { const n0 = phn; blast(G, S, b, x, z, P.blast, S[b + 9], S[b + 10]); for (let c = n0; c < phn; c++) { PH[c].zone = 'body'; PH[c].type = 'holepop'; } if (ev) ev.push({ k: 'holepop', f, a: o, id: S[b + 2], x, z, r: P.blast }); S[b] = 0; }
    } else if (k === BK.SAT) { // レーザー衛星：空からの光の柱が、相手をゆっくり追いかける。14=ねらう相手+1。はじめの wait 秒は細い光だけで、当たらない
      const P = PARTS[S[b + 2]].sp, n = Math.round((P.wait + P.time) * TPS) - S[b + 8] - Math.round(P.wait * TPS); let t = S[b + 14] - 1;
      if (t < 0 || !S[OE + t * ES + LIVE]) { let bd = 1e9; t = -1; for (let u = 0; u < ME; u++) { if (u === o || (u >= G.n && u < MAXP) || (u >= MAXP && !G.mobs)) continue; const q = OE + u * ES; if (!S[q + LIVE] || !foe(G, o, u)) continue; const g = hyp(S[q + X] - S[b + 3], S[q + Z] - S[b + 5]); if (g < bd) { bd = g; t = u; } } S[b + 14] = t + 1; }
      if (t >= 0) { const c = decoyFor(S, b + 3, t), q = c >= 0 ? c + 3 : OE + t * ES, dx = S[q + X] - S[b + 3], dz = S[q + Z] - S[b + 5], g = hyp(dx, dz), go = Math.min(g, P.spd * (n > 0 ? 1 : 0.4) * DT); if (g > 0.02) { S[b + 3] = q10(S[b + 3] + (dx / g) * go); S[b + 5] = q10(S[b + 5] + (dz / g) * go); } }
      if (n > 0 && n % P.every === 0) for (let u = 0; u < ME; u++) {
        if (u === o || (u >= G.n && u < MAXP) || (u >= MAXP && !G.mobs)) continue; const q = OE + u * ES; if (!S[q + LIVE] || !foe(G, o, u) || S[q + Y] < -0.5 || (u < MAXP && S[q + INV] > 0)) continue;
        const dx = S[q + X] - S[b + 3], dz = S[q + Z] - S[b + 5], g = hyp(dx, dz); if (g > S[b + 11] + radOf(G, S, u) * 0.6) continue; const h = addHit(); h.a = o; h.t = u; h.dmg = S[b + 9]; h.push = S[b + 10]; h.zone = 'head'; h.slot = S[b + 16]; h.type = 'sat'; h.id = S[b + 2]; h.soft = true; h.kx = g > 0.1 ? dx / g : 0; h.kz = g > 0.1 ? dz / g : 1; h.ox = S[b + 3]; h.oz = S[b + 5];
      }
      if (S[b + 8] <= 0) S[b] = 0;
    } else if (k === BK.STAR) { // 流れ星：印の所へ落ちる
      if (S[b + 8] > 0) return; const n0 = phn, x = S[b + 3], z = S[b + 5]; blast(G, S, b, x, z, S[b + 11], S[b + 9], S[b + 10]);
      if (G.mobs) for (let t = MAXP; t < ME; t++) { const q = OE + t * ES; if (!S[q + LIVE] || !isBoss(S[q + KIND]) || S[q + Y] <= 1.4 || hyp(S[q + X] - x, S[q + Z] - z) > S[b + 11] + radOf(G, S, t)) continue; const h = addHit(); h.a = o; h.t = t; h.dmg = S[b + 9]; h.push = 0; h.id = S[b + 2]; h.kx = 0; h.kz = 1; h.ox = x; h.oz = z - 1; } // ういているボスには、とちゅうで当たる
      for (let c = n0; c < phn; c++) { PH[c].zone = 'head'; PH[c].type = 'star'; } if (ev) ev.push({ k: 'starfall', f, a: o, id: S[b + 2], x, z, r: S[b + 11] }); S[b] = 0;
    } else if (k === BK.JUNK) { // 迷子の人工衛星が落とした宇宙ゴミ。なぐると、衛星へ飛んでいく。残り(8)は2コマに1つ減る。13の印：1=なぐられた 14=飛んでいる時の、ねらうボス+1（0=ころがっている） 16=落としたボス 17=形
      const t = S[b + 16], q = OE + t * ES, m = BOSS[S[b + 2]].junk; if (!S[q + LIVE]) { S[b] = 0; return; }
      if (!S[b + 14]) { if (f & 1) S[b + 8]++; if (S[b + 13] & 1) { S[b + 14] = t + 1; S[b + 8] = 200; if (ev) ev.push({ k: 'strike', f, a: o, id: S[b + 2], x: S[b + 3], z: S[b + 5] }); } else if (S[b + 8] <= 0) S[b] = 0; return; }
      const dx = S[q + X] - S[b + 3], dz = S[q + Z] - S[b + 5], g = hyp(dx, dz), v = m.v * DT, ux = g > 0.05 ? dx / g : 0, uz = g > 0.05 ? dz / g : 1;
      if (g < v + 0.5) { const h = addHit(); h.a = o; h.t = t; h.dmg = m.back + S[b + 9] * m.k; h.push = 0; h.zone = 'body'; h.type = 'junk'; h.id = S[b + 2]; h.kx = ux; h.kz = uz; h.ox = S[q + X] - ux * 3; h.oz = S[q + Z] - uz * 3; S[b] = 0; return; }
      S[b + 3] = q10(S[b + 3] + ux * v); S[b + 5] = q10(S[b + 5] + uz * v); S[b + 4] = q10(S[b + 4] + (S[q + Y] + 0.7 - S[b + 4]) * Math.min(1, (v * 1.4) / g)); if (S[b + 8] <= 0) S[b] = 0;
    } else if (k === BK.SURGE) { // 大波：当たった相手を乗せて、舞台の端の手前まで押し流す（波だけで場外にはしない）。12=当たった人
      const v = hyp(S[b + 6], S[b + 7]) || 1, ux = S[b + 6] / v, uz = S[b + 7] / v, x = (S[b + 3] = q10(S[b + 3] + S[b + 6] * DT)), z = (S[b + 5] = q10(S[b + 5] + S[b + 7] * DT)); if (junkN) hitJunk(S, o, x, z, 1, S[b + 9]);
      for (let t = 0; t < ME; t++) {
        if (t === o || (t >= G.n && t < MAXP) || (t >= MAXP && !G.mobs)) continue; const q = OE + t * ES, rt = radOf(G, S, t), man = t < MAXP; if (!S[q + LIVE] || !foe(G, o, t) || S[q + Y] < -0.3 || (man ? S[q + Y] > 0.55 : S[q + Y] > 2.6)) continue;
        const dx = S[q + X] - x, dz = S[q + Z] - z, al = dx * ux + dz * uz; if (al < -0.75 || al > 0.35 + rt || Math.abs(dx * uz - dz * ux) > S[b + 11] + rt * 0.5 || (man && (S[q + INV] > 0 || onStilt(G, S, q)))) continue;
        if (!((S[b + 12] / 2 ** t) & 1)) { S[b + 12] += 2 ** t; const h = addHit(); h.a = o; h.t = t; h.dmg = S[b + 9]; h.push = 0; h.zone = 'legs'; h.slot = S[b + 16]; h.type = 'surge'; h.id = S[b + 2]; h.b = b; h.stun = 20; h.kx = ux; h.kz = uz; h.ox = S[q + X] - ux * 3; h.oz = S[q + Z] - uz * 3; }
        if (!man && isBoss(S[q + KIND])) continue; const w = man ? clamp(D[t * DS + 2], 0.7, 1.2) * (S[q + STK] > 0 ? 0.15 : 1) * (S[q + GRD] > 0 ? 0.35 : 1) : 1, nx = S[q + X] + S[b + 6] * DT * w, nz = S[q + Z] + S[b + 7] * DT * w; if (!G.island && hyp(nx, nz) > S[H.R] - 1 && nx * ux + nz * uz > 0) continue;
        S[q + X] = nx; S[q + Z] = nz; S[q + KX] = 0; S[q + KZ] = 0; if (man && S[q + GRD] <= 0) S[q + STUN] = Math.max(S[q + STUN], 5);
      }
      if (S[b + 8] <= 0 || (!G.island && hyp(x, z) > S[H.R] + 1.2)) S[b] = 0;
    } else if (k === BK.POT) { // たこつぼ。残り(8)は4コマに1つ減る。14=使えるようになるまで 17=はまった相手+1。13の印：4=+7
      if (S[b + 17]) { const q = OE + (S[b + 17] - 1) * ES; if (!S[q + LIVE] || S[q + STUN] <= 0) { if (ev) ev.push({ k: 'potend', f, x: S[b + 3], z: S[b + 5] }); S[b] = 0; return; } S[b + 3] = q10(S[q + X]); S[b + 5] = q10(S[q + Z]); S[b + 8]++; return; }
      if (f & 3) S[b + 8]++; if (!G.boss && tf >= 0) { ride(G, S[b + 3], S[b + 5], tf); S[b + 3] = q10(S[b + 3] + RD[0] * DT); S[b + 5] = q10(S[b + 5] + RD[1] * DT); }
      const x = S[b + 3], z = S[b + 5], P = PARTS[S[b + 2]]; if (!G.island && hyp(x, z) > S[H.R] - 0.1) { S[b] = 0; return; } if (S[b + 14] > 0) { S[b + 14]--; return; }
      for (let t = 0; t < ME; t++) {
        if (t === o || (t >= G.n && t < MAXP) || (t >= MAXP && !G.mobs)) continue; const q = OE + t * ES; if (!S[q + LIVE] || !foe(G, o, t) || S[q + Y] > 0.5 || S[q + Y] < -0.3 || (t < MAXP && (S[q + INV] > 0 || onStilt(G, S, q))) || hyp(S[q + X] - x, S[q + Z] - z) > S[b + 11] + radOf(G, S, t) - B.radius) continue;
        const big = t >= MAXP && isBoss(S[q + KIND]), h = addHit(); h.a = o; h.t = t; h.dmg = S[b + 9] * (big ? 3 : 1); h.push = 0; h.zone = 'legs'; h.slot = S[b + 16]; h.type = 'trap'; h.id = S[b + 2]; h.b = b; h.stun = Math.round(P.sp.hold * TPS * (S[b + 13] & 4 ? 1.3 : 1)); h.kx = 0; h.kz = 1; h.ox = S[q + X] + SIN[S[q + DIR]]; h.oz = S[q + Z] + COS[S[q + DIR]];
        if (ev) ev.push({ k: 'pot', f, a: o, t, id: S[b + 2], x, z, big }); if (big) S[b] = 0; else S[b + 17] = t + 1; return;
      }
      if (S[b + 8] <= 0) S[b] = 0;
    } else if (k === BK.CHAIN) { // 錨のくさり：はじめは飛んでいって、ピンとはったら、手元へ たぐりよせる。つながっている間は、遠くへも、場外へも行かない
      const t = S[b + 14] - 1, q = OE + t * ES, P = PARTS[S[b + 2]].sp, n = S[b + 15] - S[b + 8], dx = S[eo + X] - S[q + X], dz = S[eo + Z] - S[q + Z], d = hyp(dx, dz) || 0.01, ux = dx / d, uz = dz / d;
      if (S[b + 8] <= 0 || !S[eo + LIVE] || !S[q + LIVE] || S[eo + STUN] > 0 || S[eo + Y] < -0.5 || S[q + Y] < -1 || d > 9) { if (ev) ev.push({ k: 'unchain', f, x: S[q + X], z: S[q + Z] }); S[b] = 0; return; } S[b + 3] = q10(S[q + X]); S[b + 4] = q10(S[q + Y]); S[b + 5] = q10(S[q + Z]);
      if (n === P.yank) { const go = Math.max(0, d - 1.4 - (t < MAXP ? 0 : radOf(G, S, t) - B.radius)); if (go > 0.15) { S[q + KX] = 0; S[q + KZ] = 0; knock(S, q, ux, uz, go * (t < MAXP && S[q + STK] > 0 ? 0.3 : 1)); S[q + STUN] = Math.max(S[q + STUN], P.stun); if (ev) ev.push({ k: 'yank', f, a: o, t, id: S[b + 2] }); }
        if (S[b + 13] & 4) { const h = addHit(); h.a = o; h.t = t; h.dmg = S[b + 9]; h.push = 0; h.zone = 'body'; h.slot = S[b + 16]; h.type = 'yank'; h.id = S[b + 2]; h.soft = true; h.kx = ux; h.kz = uz; h.ox = S[eo + X]; h.oz = S[eo + Z]; } // +7：たぐりよせた時に、もう1回
      } else if (d > P.len) { const w = -(S[q + KX] * ux + S[q + KZ] * uz); if (w > 0) { S[q + KX] += ux * w * 0.5; S[q + KZ] += uz * w * 0.5; } const g = Math.min(0.16, (d - P.len) * 0.3); S[q + X] += ux * g; S[q + Z] += uz * g; }
    } else if (k === BK.BALL) { // 沈没船の大砲の玉：床をはねながら飛ぶ。15=たての速さ
      S[b + 3] = q10(S[b + 3] + S[b + 6] * DT); S[b + 5] = q10(S[b + 5] + S[b + 7] * DT); let y = S[b + 4] + S[b + 15] * DT; S[b + 15] = qv(S[b + 15] - 40 * DT);
      if (y < 0.36 && S[b + 15] < 0 && (G.island || hyp(S[b + 3], S[b + 5]) <= S[H.R] + 0.1)) { y = 0.36; S[b + 15] = 6.75; if (ev) ev.push({ k: 'bound', f, id: S[b + 2], x: S[b + 3], z: S[b + 5] }); } S[b + 4] = q10(y);
      if (hitB(G, S, b, f, ev, 'body') || S[b + 8] <= 0 || y < -1.5) S[b] = 0;
    } else if (k === BK.PLUG) { // タコ足配線のコンセント。9=あとどれだけ なぐると ぬけるか 14=ぬけている残り（8コマに1つ減る。0=ささっている） 16=ボス 17=何本目か。13の印：1=なぐられた
      S[b + 8] = 0; const q = OE + S[b + 16] * ES, T = BOSS[S[b + 2]], act = S[q + ACT]; if (!S[q + LIVE]) { S[b] = 0; return; }
      if (S[b + 14]) { if (!(f & 7) && act !== BA.DOWN && act !== 5 && tf >= 0 && --S[b + 14] === 0) { S[b + 9] = plugHP(G, T); S[q + U8]++; if (ev) ev.push({ k: 'plugin', f, i: S[b + 17], x: S[b + 3], z: S[b + 5] }); } return; }
      if (S[b + 13] & 1) { S[b + 13] = 0; if (S[b + 9] > 0) { S[eo + GAU] = Math.min(100, S[eo + GAU] + (o < MAXP ? B.gaugeHit : 0)); if (ev) ev.push({ k: 'plughit', f, a: o, x: S[b + 3], z: S[b + 5] }); } else { S[b + 9] = 0; S[b + 14] = T.plug.back; S[q + U8] = Math.max(0, S[q + U8] - 1); if (o < MAXP) { const h = addHit(); h.a = o; h.t = S[b + 16]; h.dmg = T.plug.sag / T.body; h.push = 0; h.zone = 'body'; h.type = 'plug'; h.id = S[b + 2]; h.kx = 0; h.kz = 1; h.ox = S[b + 3]; h.oz = S[b + 5]; } if (ev) ev.push({ k: 'plugout', f, a: o, i: S[b + 17], x: S[b + 3], z: S[b + 5], left: S[q + U8] }); } }
    } else if (k === BK.TATAMI) { // 畳の壁：敵の弾を止める。残り(8)は2コマに1つ減る。14=向き/16。体を通さないのは walls
      if (f & 1) S[b + 8]++; const a = S[b + 14] * 16, sx = SIN[a], cz = COS[a];
      for (let j = 0; j < MAXB; j++) {
        const q = OB + j * BS, w = S[q]; if ((w !== BK.SHOT && w !== BK.BOOMER && w !== BK.TORNADO && w !== BK.WAVE && w !== BK.FOE && w !== BK.BALL && w !== BK.SURGE) || !foe(G, o, S[q + 1])) continue;
        const dx = S[q + 3] - S[b + 3], dz = S[q + 5] - S[b + 5]; if (Math.abs(dx * cz - dz * sx) > S[b + 11] + 0.1 || Math.abs(dx * sx + dz * cz) > 0.2 + Math.abs(S[q + 6] * sx + S[q + 7] * cz) * DT) continue;
        if (ev) ev.push({ k: 'thud', f, a: o, x: S[q + 3], y: S[q + 4], z: S[q + 5] }); S.fill(0, q, q + BS);
      }
      if (S[b + 8] <= 0) S[b] = 0;
    }
  }
}
// 畳の壁は、敵の体を通さない（出した人と味方は通れる）。突進してきた敵は目を回し、ボスが当たるとこわれる
function walls(G, S, f, ev) {
  for (let j = 0; j < MAXB; j++) {
    const b = OB + j * BS; if (S[b] !== BK.TATAMI) continue; const o = S[b + 1], a = S[b + 14] * 16, sx = SIN[a], cz = COS[a];
    for (let t = 0; t < ME; t++) {
      if (t === o || (t >= G.n && t < MAXP) || (t >= MAXP && !G.mobs)) continue; const q = OE + t * ES; if (!S[q + LIVE] || !foe(G, o, t) || S[q + Y] > 1.3 || S[q + Y] < -0.3) continue;
      const rt = radOf(G, S, t), dx = S[q + X] - S[b + 3], dz = S[q + Z] - S[b + 5], al = dx * sx + dz * cz, m = rt + 0.12; if (Math.abs(al) >= m || Math.abs(dx * cz - dz * sx) >= S[b + 11] + rt * 0.5) continue;
      if (t >= MAXP && isBoss(S[q + KIND])) { if (ev) ev.push({ k: 'wallbreak', f, x: S[b + 3], z: S[b + 5], dir: a }); S.fill(0, b, b + BS); break; }
      const s = al < 0 ? -1 : 1, g = s * (m - Math.abs(al)), v = (S[q + KX] * sx + S[q + KZ] * cz) * s; S[q + X] += sx * g; S[q + Z] += cz * g; if (v < 0) { S[q + KX] -= sx * s * v; S[q + KZ] -= cz * s * v; if (v < -4 && ev) ev.push({ k: 'thud', f, a: o, x: S[q + X], y: 0.8, z: S[q + Z] }); }
      if (t >= MAXP && S[q + ACT] === FA.HIT && S[q + STUN] <= 0 && FOES[S[q + KIND]] && (FOES[S[q + KIND]].how === 'rush' || FOES[S[q + KIND]].how === 'suck')) { next(S, q, FA.REST); S[q + STUN] = 76; S[q + VX] = 0; S[q + VZ] = 0; if (ev) ev.push({ k: 'dizzy', f, t, x: S[q + X], y: S[q + Y], z: S[q + Z] }); }
    }
  }
}
// 床に乗っている物が、床の仕掛けで運ばれる速さ（RD に入れる）
const RD = [0, 0];
function ride(G, x, z, tf) {
  const st = G.stage; RD[0] = 0; RD[1] = 0;
  if (st.belt && Math.abs(z) < st.beltW) RD[0] = z >= 0 ? st.belt : -st.belt; // 左右で逆向きのベルト
  if (st.sway) { const a = ((tf / (st.swayT * TPS)) * TURN) & 4095; RD[0] = SIN[a] * st.sway; RD[1] = COS[(a * 2) & 4095] * st.sway * 0.35; }
  if (st.turn) { const w = st.turn / G.floor.r; RD[0] = z * w; RD[1] = -x * w; } // 回る台（向きの数が増える方へ回る）
}
// 風鈴の庭：風鈴が鳴って（warn）から、横風が吹く（on）。向きは毎回かわる。返す物＝[x の速さ, z の速さ, 向き, 0=静か 1=風鈴 2=風, その何コマ目か]
const WN = [0, 0, 0, 0, 0];
export function windAt(G, tf) {
  const st = G.stage, c = Math.floor(tf / st.windT), u = tf - c * st.windT - (st.windT - st.on - st.warn), w = u >= st.warn ? 2 : u >= 0 ? 1 : 0; WN[0] = 0; WN[1] = 0; WN[2] = Math.floor(rnd(G.seed, c, 5, 83) * 16) * 256; WN[3] = w; WN[4] = w ? u - (w - 1) * st.warn : u;
  if (w === 2) { const k = clamp(Math.min(WN[4], st.on - WN[4]) / 18, 0, 1) * st.wind; WN[0] = SIN[WN[2]] * k; WN[1] = COS[WN[2]] * k; } return WN;
}
// コースター横丁：ベルが鳴って（warn）から、さびたコースターが舞台を横切る。線の向きと場所は毎回かわる。返す物＝[0=静か 1=ベル 2=走っている, その何コマ目か, 走る向き, まん中からのずれ(m), 先頭の位置(m)]
export const COAST = { spd: 17, len: 5.4, w: 0.6, far: 7 }; // spd=秒速(m) len=列車の長さ w=はばの半分 far=舞台の外の、走り始める所まで
const CN = [0, 0, 0, 0, 0];
export function coasterAt(G, tf) {
  const st = G.stage, R = G.floor.r + COAST.far, on = Math.ceil(((R * 2 + COAST.len) / COAST.spd) * TPS), c = Math.floor(tf / st.coastT), u = tf - c * st.coastT - (st.coastT - on - st.warn), w = u >= st.warn ? 2 : u >= 0 ? 1 : 0;
  CN[0] = w; CN[1] = w === 2 ? u - st.warn : u; CN[2] = Math.floor(rnd(G.seed, c, 6, 84) * 16) * 256; CN[3] = (rnd(G.seed, c, 6, 85) - 0.5) * G.floor.r * 0.62; CN[4] = w === 2 ? CN[1] * COAST.spd * DT - R : -R; return CN;
}
function coast(G, S, tf, f, ev) {
  const c = coasterAt(G, tf); if (c[0] && !c[1] && ev) ev.push({ k: c[0] === 1 ? 'bell' : 'coaster', f, dir: c[2], off: c[3] }); if (c[0] !== 2) return; const sx = SIN[c[2]], cz = COS[c[2]];
  for (let i = 0; i < G.n; i++) {
    const e = OE + i * ES; if (!S[e + LIVE] || S[e + Y] > 1.1 || S[e + Y] < -0.3 || S[e + INV] > 0) continue; const al = S[e + X] * sx + S[e + Z] * cz, pe = S[e + X] * cz - S[e + Z] * sx - c[3]; if (Math.abs(pe) > COAST.w + B.radius * 0.8 || al > c[4] + 0.4 || al < c[4] - COAST.len) continue;
    if (S[e + KX] * S[e + KX] + S[e + KZ] * S[e + KZ] > 30) continue; const s = pe < 0 ? -1 : 1, gd = S[e + GRD] > 0 ? 0.4 : 1; knock(S, e, cz * s * 0.92 + sx * 0.38, -sx * s * 0.92 + cz * 0.38, G.stage.coast * clamp(D[i * DS + 2], 0.6, 1.4) * gd); // はね飛ばすだけで、HPは減らない
    if (gd === 1) { S[e + STUN] = Math.max(S[e + STUN], 18); stopAct(S, e); } if (ev) ev.push({ k: 'coasthit', f, t: i, x: S[e + X], y: S[e + Y], z: S[e + Z] });
  }
}
// 無重力デッキ：お知らせ（warn）の後、on コマだけ、重力がへる。返す物＝[0=ふつう 1=お知らせ 2=へっている, その何コマ目か, 重さの倍率]
const GN = [0, 0, 1]; let GK = 1, GP = 1; // いまのコマの、重さの倍率と、飛ばされる長さの倍率
export function gravAt(G, tf) {
  const st = G.stage, u = tf - Math.floor(tf / st.gravT) * st.gravT - (st.gravT - st.on - st.warn), w = u >= st.warn ? 2 : u >= 0 ? 1 : 0;
  GN[0] = w; GN[1] = w === 2 ? u - st.warn : u; GN[2] = w === 2 ? 1 - (1 - st.grav) * clamp(Math.min(GN[1], st.on - GN[1]) / 20, 0, 1) : 1; return GN;
}
// 沈没船の甲板：お知らせ（warn）の後、on コマだけ、うず潮。床にいる人は、ぐるぐる回されながら、まん中へ引きよせられる（とんでいる間は、回されない）。返す物＝[0=静か 1=お知らせ 2=うず潮, その何コマ目か, 強さ0〜1]
const UZ = [0, 0, 0];
export function uzuAt(G, tf) {
  const st = G.stage, u = tf - Math.floor(tf / st.uzuT) * st.uzuT - (st.uzuT - st.on - st.warn), w = u >= st.warn ? 2 : u >= 0 ? 1 : 0;
  UZ[0] = w; UZ[1] = w === 2 ? u - st.warn : u; UZ[2] = w === 2 ? clamp(Math.min(UZ[1], st.on - UZ[1]) / 24, 0, 1) : 0; return UZ;
}
// 木琴の舞台：板が左右に8枚。きまった曲の順に1枚ずつ光って、鳴った時に上にいる人が少しはねる
export const XYLO = [0, 2, 4, 7, 5, 4, 2, 3, 6, 5, 3, 1, 4, 2, 1, 7];
export const xyloAt = (st, tf) => XYLO[(tf / st.xylo | 0) % XYLO.length]; // いま光っている板。鳴るのは、その区切りの最後のコマ
export const xyloOf = (G, x) => clamp(Math.floor((x / G.floor.r + 1) * 4), 0, 7); // x の所にある板
function hitB(G, S, b, f, ev, zone) {
  const o = S[b + 1], bx = S[b + 3], bz = S[b + 5], wave = S[b] === BK.WAVE; let any = false;
  if (decoN) for (let t = 0; t < G.n; t++) { const c = DECO[t]; if (c < 0 || S[c] !== BK.DECOY || !foe(G, o, t) || S[b + 4] > 2.2 || hyp(S[c + 3] - bx, S[c + 5] - bz) > S[b + 11] + B.radius) continue; S[c + 13] |= 1; if (!wave) return true; } // にせ者に当たった
  if (junkN && o < MAXP && S[b + 4] < 2 && hitJunk(S, o, bx, bz, S[b + 11], S[b + 9]) && !wave) return true; // 宇宙ゴミに当たった
  for (let t = 0; t < ME; t++) {
    if (t === o || (t >= G.n && t < MAXP) || (t >= MAXP && !G.mobs)) continue;
    const q = OE + t * ES;
    const was = (S[b + 12] / 2 ** t) & 1; // もう当たった人。+7の横の弾だけは、軽く当たる
    if (!S[q + LIVE] || !foe(G, o, t) || (was && (S[b] !== BK.SHOT || !(S[b + 13] & 32) || S[q + GRD] > 0))) continue;
    const dx = S[q + X] - bx, dz = S[q + Z] - bz, dy = S[q + Y] - (wave ? 0 : S[b + 4] - 0.7), r = S[b + 11] + radOf(G, S, t); // 衝撃波は床をはうので、床からの高さで見る
    if (dx * dx + dz * dz > r * r || (t < MAXP ? dy > (wave ? 0.35 : 0.85) || dy < -1.2 : S[q + Y] > 2.6 && !isBoss(S[q + KIND]))) continue;
    if (t < MAXP && S[q + INV] > 0) continue;
    if (t < MAXP && !wave && S[q + ACT] === BACK + 1 && !S[q + CMB]) { // 衛星のパネル：ためている間は、前から来た弾を吸いこむ
      const g = G.inst[S[q + SL + BACK]].def; if (g.type === 'panel' && S[q + AF] >= g.f[0] && Math.abs(angDiff(angOf(-S[b + 6], -S[b + 7]), S[q + DIR])) < 85 * DEG) { S[q + BKT] = Math.min(100, S[q + BKT] + g.sp.gain); if (ev) ev.push({ k: 'absorb', f, t, x: bx, y: S[b + 4], z: bz }); S[b] = 0; return false; }
    }
    if (t < MAXP && !wave && onCup(G, S, q)) { if (ev) ev.push({ k: 'deflect', f, t, x: bx, y: S[b + 4], z: bz, vx: S[b + 6], vz: S[b + 7], b: S[b], id: S[b + 2] }); if (S[b] === BK.BOOMER) { S[b + 12] += was ? 0 : 2 ** t; if (!(S[b + 13] & 2)) S[b + 14] = 1; } else { S[b] = 0; return false; } continue; } // コーヒーカップ：回っている間は、弾をはじく
    // +7の盾は弾をはね返す
    if (t < MAXP && S[q + GRD] > 0 && !wave) {
      const g = G.inst[S[q + SL + BACK]];
      if (g && (g.p7 || S[q + GRD] <= (g.def.sp.parry || 0)) && Math.abs(angDiff(angOf(-S[b + 6], -S[b + 7]), S[q + DIR])) < 120 * DEG) {
        S[b + 1] = t; S[b + 6] = -S[b + 6]; S[b + 7] = -S[b + 7]; S[b + 12] = 0; S[b + 8] = Math.max(S[b + 8], 40); if (S[b] === BK.BOOMER) S[b] = BK.SHOT;
        if (ev) ev.push({ k: 'reflect', f, t }); return false;
      }
    }
    if (!was) S[b + 12] += 2 ** t; any = true; if (t < MAXP && S[b] === BK.SHOT && !(S[b + 13] & 32)) sides(S, b, t);
    const v = hyp(S[b + 6], S[b + 7]) || 1, h = addHit();
    h.a = o; h.t = t; h.dmg = S[b + 9]; h.push = was ? 0 : S[b + 10]; h.soft = !!was; h.zone = zone; h.slot = S[b + 16]; h.type = wave ? 'wave' : 'proj'; h.id = S[b + 2]; h.air = (S[b + 13] & 1) === 1; h.b = b;
    h.kx = S[b + 6] / v; h.kz = S[b + 7] / v; h.ox = S[q + X] - h.kx * 3; h.oz = S[q + Z] - h.kz * 3;
    if (S[b] === BK.BALL && S[b + 13] & 64) for (let c = OB; c < OB + MAXB * BS; c += BS) if (c !== b && S[c] === BK.BALL && S[c + 1] === o && S[c + 13] & 64 && Math.abs(S[c + 8] - S[b + 8]) < 2 && !((S[c + 12] / 2 ** t) & 1)) S[c + 12] += 2 ** t; // いっせい射撃は、1人に1発だけ当たる
    if (S[b] === BK.SHOT || S[b] === BK.BALL) break;
  }
  return any;
}
function blast(G, S, b, x, z, r, dmg, push) {
  const o = S[b + 1]; if (junkN && o < MAXP) hitJunk(S, o, x, z, r, dmg);
  if (decoN) for (let t = 0; t < G.n; t++) { const c = DECO[t]; if (c >= 0 && c !== b && S[c] === BK.DECOY && foe(G, o, t) && hyp(S[c + 3] - x, S[c + 5] - z) < r + 0.35) S[c + 13] |= 1; }
  for (let t = 0; t < ME; t++) {
    if (t === o || (t >= G.n && t < MAXP) || (t >= MAXP && !G.mobs)) continue;
    const q = OE + t * ES; if (!S[q + LIVE] || !foe(G, o, t) || S[q + Y] > 1.4 || S[q + Y] < -0.5) continue;
    const dx = S[q + X] - x, dz = S[q + Z] - z, d = hyp(dx, dz); if (d > r + radOf(G, S, t) * 0.7) continue;
    const h = addHit(); h.a = o; h.t = t; h.dmg = dmg; h.push = push; h.zone = 'legs'; h.slot = S[b + 16]; h.type = 'blast'; h.id = S[b + 2]; h.air = (S[b + 13] & 1) === 1;
    const fx = S[q + X] - S[OE + o * ES + X], fz = S[q + Z] - S[OE + o * ES + Z], fl = hyp(fx, fz) || 1;
    h.kx = d > 0.3 ? dx / d : fx / fl; h.kz = d > 0.3 ? dz / d : fz / fl; h.ox = x - h.kx * 0.5; h.oz = z - h.kz * 0.5;
  }
}
function zoneHit(G, S, b, soft) {
  const o = S[b + 1], x = S[b + 3], z = S[b + 5];
  for (let t = 0; t < ME; t++) {
    if (t === o || (t >= G.n && t < MAXP) || (t >= MAXP && !G.mobs)) continue;
    const q = OE + t * ES; if (!S[q + LIVE] || !foe(G, o, t) || S[q + Y] > 0.4 || S[q + Y] < -0.3 || (t < MAXP && S[q + INV] > 0)) continue;
    const dx = S[q + X] - x, dz = S[q + Z] - z, d = hyp(dx, dz); if (d > S[b + 11] + radOf(G, S, t) * 0.4) continue;
    const h = addHit(); h.a = o; h.t = t; h.dmg = S[b + 9]; h.push = S[b + 10]; h.zone = 'legs'; h.slot = S[b + 16]; h.type = 'zone'; h.id = S[b + 2]; h.soft = soft;
    h.kx = d > 0.1 ? dx / d : 0; h.kz = d > 0.1 ? dz / d : 1; h.ox = x; h.oz = z;
  }
}

// ============================================================
//  1コマ進める
// ============================================================
export function step(G, S, inp, ev) {
  const f = ++S[H.F], tf = f - G.pre - G.pick, n = G.n, st = G.stage, over = S[H.OVER];
  phn = 0; scanDecoy(S); const gv = st.grav && !G.boss && !over && tf >= 0 ? gravAt(G, tf) : null; GK = gv ? gv[2] : 1; GP = GK < 1 ? 1 + ((st.far - 1) * (1 - GK)) / (1 - st.grav) : 1; if (gv && ev && gv[0] && !gv[1]) ev.push({ k: gv[0] === 1 ? 'gravwarn' : 'gravlow', f }); // 無重力デッキ
  for (let i = 0; i < n; i++) if (S[OE + i * ES + LIVE]) derive(G, S, i);

  // --- 入力、時間で変わる物、技を始める ---
  for (let i = 0; i < n; i++) {
    const e = OE + i * ES; if (!S[e + LIVE]) continue;
    let mv = inp[i * 3] | 0, bt = inp[i * 3 + 1] | 0; const tg = inp[i * 3 + 2] | 0;
    if (f <= G.pre || over) { mv = 0; bt = 0; }
    if (S[e + STUN] > 0) S[e + STUN]--; if (S[e + INV] > 0) S[e + INV]--; if (S[e + SLOW] > 0) S[e + SLOW]--; if (S[e + LAND] > 0) S[e + LAND]--;
    if (S[e + JAM] > 0) S[e + JAM]--; if (S[e + FLT] > 0) S[e + FLT]--; if (S[e + STK] > 0) S[e + STK]--;
    if (S[e + CWT] > 0) S[e + CWT]--; if (S[e + BUFT] > 0) S[e + BUFT]--; else S[e + BUF] = 0;
    const fast = S[e + WND] > 0; // ゼンマイが効いている間は、技の待ちが2倍早くへる
    if (fast) { if (--S[e + WND] === 0) { const k = S[e + SL + BACK]; S[e + WND] = k >= 0 && G.inst[k].def.type === 'wind' ? -Math.round(G.inst[k].def.sp.slow * TPS) : 0; if (ev && S[e + WND]) ev.push({ k: 'unwind', f, t: i }); } } else if (S[e + WND] < 0) S[e + WND]++;
    for (let s = 0; s < 6; s++) if (S[e + CD + s] > 0) S[e + CD + s] -= fast && s !== BACK && S[e + CD + s] > 1 ? 2 : 1;
    if (S[e + DCT] > 0 && --S[e + DCT] === 0) S[e + DCH] = 9;
    if (S[e + RAL] && (--S[e + RAL] & 63) === 0) S[e + RAL] = 0; // カスタネットのリズムは、当てないと切れる
    if (S[e + HITW] < 200) S[e + HITW]++; if (S[e + NOH] < 255) S[e + NOH]++;
    if (tf >= 0 && !over) S[e + GAU] = Math.min(100, Math.round((S[e + GAU] + B.gaugeSec * DT) * 20) / 20);
    // 常時の効果
    const bk = S[e + SL + BODY], bd = bk >= 0 ? G.inst[bk].def : null;
    if (bd && bd.sp.ding && tf >= 0) { if (!S[e + MWB]) { if (++S[e + MWT] >= bd.sp.ding * TPS) { S[e + MWT] = 0; S[e + MWB] = 1; if (ev) ev.push({ k: 'ding', f, t: i }); } } } else { S[e + MWB] = 0; if (bd && ((bd.sp.drum && S[e + MWT] > 0) || (bd.sp.star && S[e + MWT] & 63) || (bd.sp.buoy && S[e + MWT] > 0))) S[e + MWT]--; }
    if (D[i * DS + 10] && S[e + NOH] >= bd.sp.regenWait * TPS) {
      const v = D[i * DS + 10] * DT; let up = false;
      for (let s = 0; s < 6; s++) { const k = S[e + SL + s]; if (k >= 0) { const o = OI + k * IS; if (S[o + 1] < G.inst[k].hp) { up = true; if (f % 6 === 0) S[o + 1] = q1(Math.min(G.inst[k].hp, S[o + 1] + v * 6)); } } }
      if (up && ev && f % 30 === 0) ev.push({ k: 'regen', f, t: i });
    }
    let sleep = false;
    const hk = S[e + SL + HEAD], hd = hk >= 0 ? G.inst[hk].def : null;
    if (hd && hd.sp.sleepEvery && tf >= 0) {
      const c = ++S[e + ALM], every = hd.sp.sleepEvery * TPS, z = hd.sp.sleep * TPS;
      if (c >= every && c < every + z) { sleep = true; if (c === every) { stopAct(S, e); if (ev) ev.push({ k: 'sleep', f, t: i }); } }
      if (c === every + z && ev) ev.push({ k: 'wake', f, t: i });
      if (c >= every + z + hd.sp.wake * TPS) S[e + ALM] = z + hd.sp.wake * TPS; // 次の20秒へ
    }
    if (hd && hd.sp.water && tf >= 0 && !over && f & 1 && S[e + WTR] < hd.sp.water * 30 && S[e + GAU] >= gaugeNeed(G.inst[hk])) { S[e + WTR]++; if (ev && S[e + WTR] % (hd.sp.water * 10) === 0) ev.push({ k: 'water', f, t: i, i: S[e + WTR] / (hd.sp.water * 10) }); } // ししおどし：ゲージがたまった後、水がたまっていく
    // 狙う相手
    pickTarget(G, S, i, tg);
    // ボタン
    const pr = bt & ~S[e + PREV]; S[e + PREV] = bt;
    if (pr) for (const s of BORDER) if (pr & (1 << s)) { S[e + BUF] = s + 1; S[e + BUFT] = 10; break; }
    if (S[e + JAM] > 0 && pr & ~(BTN.LEGS | BTN.SWAP)) { S[e + BUF] = 0; if (ev) ev.push({ k: 'jamno', f, t: i }); } // 混線：押しても、技が出ない
    const free = S[e + STUN] <= 0 && !sleep && S[e + LAND] <= 0;
    if (free && S[e + BUF]) {
      const s = S[e + BUF] - 1;
      if (s === BODY) { if (!S[e + ACT] && trySwap(G, S, i, f, ev)) S[e + BUF] = 0; } else if (tryStart(G, S, i, s, mv, f, tf, ev)) S[e + BUF] = 0;
    }
    // 盾（押している間）
    const sk = S[e + SL + BACK], sd = sk >= 0 ? G.inst[sk].def : null;
    if (sd && sd.type === 'shield') {
      const hold = (bt & BTN.BACK) !== 0 && free && !S[e + ACT] && tf >= 0 && S[e + Y] <= 0.02 && S[e + JAM] <= 0;
      if (S[e + GRD] > 0) { if (!hold || S[e + GRD] >= sd.sp.max * TPS) { S[e + GRD] = 0; S[e + CD + BACK] = Math.round(sd.cd * TPS); } else S[e + GRD]++; } else if (hold && S[e + CD + BACK] <= 0) { S[e + GRD] = 1; if (ev) ev.push({ k: 'shield', f, a: i }); }
      const g = sd.sp.glide && bt & BTN.BACK && free && S[e + JAM] <= 0 && tf >= 0 && S[e + GRD] <= 0 && (S[e + Y] > 0.02 || (S[e + Y] < 0 && S[e + Y] > -0.3)) && (!S[e + ACT] || defOf(G, S, e, S[e + ACT]).type === 'spring') ? 1 : 0; if (g && !S[e + GLI] && ev) ev.push({ k: 'glide', f, t: i }); S[e + GLI] = g; // 番傘：空中で開くと、ゆっくり落ちる
    } else { S[e + GRD] = 0; if (sd && sd.type === 'float') { if (S[e + BKT] > 0 && (--S[e + BKT] === 0 || (pr & BTN.BACK && S[e + BKT] < Math.round(sd.sp.time * TPS * (G.inst[sk].p7 ? 1.3 : 1)) - 30 && !S[e + ACT]))) { S[e + BKT] = 0; if (ev) ev.push({ k: 'deflate', f, t: i }); } S[e + GLI] = S[e + BKT] > 0 ? 2 : 0; } else { S[e + GLI] = 0; if (sd && sd.type === 'panel' && S[e + BKT] && S[e + ACT] !== BACK + 1) S[e + BKT] = 0; } } // 風船の背中：もう一度押すと、空気をぬいて おりる
    // 向き
    const act = S[e + ACT];
    if (free) {
      const td = targetDir(S, e); let want = -1, rate = 110;
      if (act) {
        const d = defOf(G, S, e, act), fr = d.f;
        if (d.type === 'dash' || d.type === 'roll' || d.type === 'boost' || d.type === 'charge' && S[e + AF] >= fr[0]) rate = 0;
        else if (fr && S[e + AF] < (d.type === 'panel' && S[e + CMB] ? 5 : fr[0])) { want = td; rate = 36; } else if ((d.type === 'drill' || ((d.type === 'organ' || d.type === 'panel' || d.type === 'pump') && !S[e + CMB])) && S[e + AF] < fr[0] + fr[1]) { want = td; rate = 18; } else if (d.type === 'spring') { want = td; rate = 60; } else rate = 0;
      } else if (td >= 0) { want = td; if (S[e + GRD] > 0) rate = 60; } else if (mv) want = ((mv - 1) & 63) * 64;
      if (want >= 0 && rate) S[e + DIR] = (S[e + DIR] + clamp(angDiff(want, S[e + DIR]), -rate, rate) + 4096) & 4095;
    }
    // 移動
    let mul = free ? 1 : 0;
    if (act) { const d = defOf(G, S, e, act); mul *= TYPES[d.type].move; if (d.type === 'dash' || d.type === 'roll' || d.type === 'charge' || d.type === 'boost') { const c = S[e + AF], fr = d.f; mul = c >= fr[0] && c < fr[0] + fr[1] ? -1 : 0; } else if (d.type === 'zip' && S[e + CMB] > 0 && S[e + CMB] < 30) mul = -1; } else if (S[e + GRD] > 0) mul *= TYPES.shield.move;
    if (mul >= 0) {
      let v = B.speed * D[i * DS + 1] * mul; if (S[e + SLOW] > 0) v *= B.slowMul;
      for (let t = 0; t < n; t++) { const au = D[t * DS + 6]; if (au && t !== i && S[OE + t * ES + LIVE] && G.team[t] !== G.team[i]) { const q = OE + t * ES; if (hyp(S[q + X] - S[e + X], S[q + Z] - S[e + Z]) - 1 < au) { v *= 1 - D[t * DS + 7]; break; } } }
      let wx = 0, wz = 0;
      if (mv) { const a = ((mv - 1) & 63) * 64; if (mv > 64) v *= 0.5; wx = SIN[a] * v; wz = COS[a] * v; }
      const air = S[e + Y] > 0.02 || S[e + VY] > 0 || S[e + Y] < 0;
      let ac = B.accel * DT; if (air) ac *= S[e + GLI] ? 0.6 : B.air; else if (st.slip && !G.boss) ac *= st.slip;
      if (S[e + ICE]) ac *= 0.3;
      let ax = wx - S[e + VX], az = wz - S[e + VZ]; const al = hyp(ax, az);
      if (al > ac) { ax *= ac / al; az *= ac / al; }
      S[e + VX] += ax; S[e + VZ] += az;
    }
  }
  if (G.mobs) G.mobs.think(G, S, f, tf, ev);

  // --- 技の途中の処理（当たりは最後にまとめて） ---
  for (let i = 0; i < n; i++) {
    const e = OE + i * ES;
    if (S[e + LIVE] && S[e + ACT] && S[e + STUN] <= 0) runAct(G, S, i, over ? 0 : inp[i * 3] | 0, f, over ? -1 : tf, ev, over ? 0 : inp[i * 3 + 1] | 0);
    if (S[e + LIVE] && S[e + BKT] > 0) orbit(G, S, i, e, over ? -1 : tf, f, ev);
  }
  runShots(G, S, f, tf, ev);
  for (let k = 0; k < phn; k++) applyHit(G, S, PH[k], f, ev); // 爆発で増えた分もここで処理される
  phn = 0;

  // --- 動かす ---
  const R = floorAt(G, S, tf);
  if (R < S[H.R]) {
    S[H.R] = R; if (ev) ev.push({ k: 'floor', f, r: R });
    for (let k = 0; k < G.inst.length; k++) { const o = OI + k * IS; if ((S[o] === 1 || S[o] === 2) && hyp(S[o + 2], S[o + 3]) > R - 0.2) { lose(S, o); if (ev) ev.push({ k: 'lost', f, inst: k }); } }
  }
  if (!G.boss && tf === B.fenceDown * TPS) { for (let k = 0; k < 24; k++) S[OF + k] = 0; if (ev) ev.push({ k: 'fencesdown', f }); }
  const keep = st.slide && !G.boss ? st.slide : B.knockKeep, beat = st.xylo && !G.boss && !over && tf >= 0 && tf % st.xylo === st.xylo - 1 ? xyloAt(st, tf) : -1; if (beat >= 0 && ev) ev.push({ k: 'xylo', f, i: beat });
  const wd = st.wind && !G.boss && !over && tf >= 0 ? windAt(G, tf) : null; if (wd && ev && wd[3] && !wd[4]) ev.push({ k: wd[3] === 1 ? 'chime' : 'blow', f, dir: wd[2] }); // 風鈴の庭
  const uz = st.uzu && !G.boss && !over && tf >= 0 ? uzuAt(G, tf) : null; if (uz && ev && uz[0] && !uz[1]) ev.push({ k: uz[0] === 1 ? 'uzuwarn' : 'uzu', f }); // 沈没船の甲板
  for (let i = 0; i < ME; i++) {
    if (i >= n && (i < MAXP || !G.mobs)) continue;
    const e = OE + i * ES; if (!S[e + LIVE]) continue;
    if (i >= MAXP && G.mobs.fixed(S, i)) continue;
    let bx = 0, bz = 0; const onG = S[e + Y] <= 0.02 && S[e + Y] >= 0 && S[e + VY] <= 0;
    if (onG && !G.boss && tf >= 0) { ride(G, S[e + X], S[e + Z], tf); bx = RD[0]; bz = RD[1]; if (beat >= 0 && xyloOf(G, S[e + X]) === beat && hyp(S[e + X], S[e + Z]) < S[H.R]) { S[e + VY] = st.hop; S[e + Y] = 0.02; } }
    if (wd && wd[3] === 2) { const w = clamp(100 / D[i * DS], 0.6, 1.3) * (S[e + GRD] > 0 ? 0.3 : S[e + GLI] ? 1.7 : 1); bx += wd[0] * w; bz += wd[1] * w; } // 横風：重いと流されにくい。盾でふんばれる。番傘を開くと、よく飛ぶ
    if (uz && uz[2] && onG) { const l = hyp(S[e + X], S[e + Z]), w = clamp(100 / D[i * DS], 0.6, 1.3) * (S[e + GRD] > 0 ? 0.3 : 1) * uz[2]; if (l > 0.2) { const s0 = (st.uzu * w * Math.min(1, l / 3)) / l, s1 = (st.pull * w * Math.min(1, l / 2)) / l; bx += S[e + Z] * s0 - S[e + X] * s1; bz += -S[e + X] * s0 - S[e + Z] * s1; } } // うず潮：重いと流されにくい
    S[e + X] += (S[e + VX] + S[e + KX] + bx) * DT; S[e + Z] += (S[e + VZ] + S[e + KZ] + bz) * DT;
    S[e + KX] *= keep; S[e + KZ] *= keep;
    if (Math.abs(S[e + KX]) + Math.abs(S[e + KZ]) < 0.2) { S[e + KX] = 0; S[e + KZ] = 0; }
    if (i >= MAXP) continue;
    if (chN && !G.island && S[e + Y] > -0.3 && chained(S, i)) { const l = hyp(S[e + X], S[e + Z]), m = S[H.R] - 0.3; if (l > m) { S[e + X] *= m / l; S[e + Z] *= m / l; } } // くさりでつながっている間は、場外へ行かない
    vertical(G, S, i, e, f, ev, tf);
  }
  if (st.coast && !G.boss && !over && tf >= 0) coast(G, S, tf, f, ev);
  // --- 体のぶつかり（重い方が押し勝つ） ---
  for (let i = 0; i < ME; i++) {
    if (i >= n && (i < MAXP || !G.mobs)) continue;
    const e = OE + i * ES; if (!S[e + LIVE]) continue;
    for (let j = i + 1; j < ME; j++) {
      if (j >= n && (j < MAXP || !G.mobs)) continue;
      const q = OE + j * ES; if (!S[q + LIVE]) continue;
      const dy = S[q + Y] - S[e + Y]; if ((dy > 1.4 || dy < -1.4) && !(j >= MAXP && G.mobs.tall(S, j))) continue;
      let dx = S[q + X] - S[e + X], dz = S[q + Z] - S[e + Z]; const rr = radOf(G, S, i) + radOf(G, S, j), d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr || (j >= MAXP && S[q + Y] < -0.6)) continue; if ((onThru(G, S, e) && !(j >= MAXP && isBoss(S[q + KIND]))) || (j < MAXP && onThru(G, S, q))) continue;
      let d = Math.sqrt(d2); if (d < 0.01) { dx = i & 1 ? 0.01 : -0.01; dz = 0; d = 0.01; }
      const wi = i < MAXP ? D[i * DS] : G.mobs.weight(S, i), wj = j < MAXP ? D[j * DS] : G.mobs.weight(S, j), a = wi * wi, b = wj * wj, g = (rr - d) / d;
      const si = b / (a + b), sj = a / (a + b);
      S[e + X] -= dx * g * si; S[e + Z] -= dz * g * si; S[q + X] += dx * g * sj; S[q + Z] += dz * g * sj;
    }
  }
  walls(G, S, f, ev);
  // --- 柵と床の端、丸め ---
  for (let i = 0; i < n; i++) {
    const e = OE + i * ES; if (!S[e + LIVE] && S[e + OUTF] !== f) continue;
    if (S[e + LIVE]) fence(G, S, i, e, f, ev);
    S[e + GAU] = Math.round(S[e + GAU] * 20) / 20; if (!S[e + ACT]) S[e + AF] = 0;
    S[e + X] = q10(S[e + X]); S[e + Y] = q10(S[e + Y]); S[e + Z] = q10(S[e + Z]);
    S[e + VX] = qv(S[e + VX]); S[e + VY] = qv(S[e + VY]); S[e + VZ] = qv(S[e + VZ]); S[e + KX] = qv(S[e + KX]); S[e + KZ] = qv(S[e + KZ]);
  }
  if (G.mobs) G.mobs.settle(G, S, f, ev);
  // --- 落ちているパーツ ---
  for (let k = 0; k < G.inst.length; k++) {
    const o = OI + k * IS, s0 = S[o];
    if (s0 === 2) { if (--S[o + 4] <= 0) { S[o] = 1; S[o + 4] = 0; } continue; }
    if (s0 !== 1 || over) continue;
    let best = -1, bd = B.pickR;
    for (let i = 0; i < n; i++) {
      const e = OE + i * ES; if (!S[e + LIVE] || S[e + STUN] > 0 || S[e + Y] > 0.6 || S[e + Y] < -0.1 || f <= G.pre) continue;
      const d = hyp(S[e + X] - S[o + 2], S[e + Z] - S[o + 3]); if (d >= bd) continue;
      const kind = G.inst[k].def.kind;
      const empty = kind === K_ARM ? S[e + SL + ARMR] < 0 || S[e + SL + ARML] < 0 : S[e + SL + kind] < 0;
      if (empty) { bd = d; best = i; }
    }
    if (best >= 0) attach(G, S, best, slotFor(G, S, best, k), k, f, ev);
  }
  if (!over && !G.island) judge(G, S, f, tf, ev);
  return S;
}
const ICE = E.D0, WND = E.D1, RAL = E.D2, VLT = E.D3, RST = E.D4, WTR = E.D5, GLI = E.D6, BKT = E.D7, JAM = E.D8, FLT = E.D9, STK = E.D10; // ボス戦で床が凍った時 ／ ゼンマイの残り ／ カスタネットのリズム（段x64＋残り） ／ ギターの斧を当てた数 ／ 錆丸の段（0〜5） ／ ししおどしの水（2コマに1） ／ 1=番傘で落ちている 2=風船でういている ／ 背中の残りのコマ（風船・回る木馬）か、ためた光（衛星のパネル 0〜100） ／ 混線の残り ／ 重力手ぶくろで ういている残り ／ 磁石ぐつで くっついている残り
const BORDER = [HEAD, LEGS, BACK, ARMR, ARML, 6, BODY]; // 同時に押された時の優先

// メリーゴーランドの木馬：まわりを回る4頭が、決まったコマごとに、近い相手をはね飛ばす
function orbit(G, S, i, e, tf, f, ev) {
  const k = S[e + SL + BACK], q = k >= 0 ? G.inst[k] : null; if (!q || (q.def.type !== 'orbit' && q.def.type !== 'cord')) return; const d = q.def, c = --S[e + BKT];
  if (d.type === 'cord') { // タコ足配線のコード：いちばん近い相手につながって、しびれさせる。3回に1回は、ビリッと止まる
    const m = Math.round(d.sp.time * TPS) - c, t = tf >= 0 && m % d.sp.every === 0 ? cordOf(G, S, i) : -1;
    if (t >= 0) { const w = OE + t * ES, dx = S[w + X] - S[e + X], dz = S[w + Z] - S[e + Z], l = hyp(dx, dz) || 1, z = (m / d.sp.every) % 3 === 0, h = addHit(); h.a = i; h.t = t; h.dmg = d.dmg * D[i * DS + 3] * q.grow; h.push = 0; h.zone = 'body'; h.slot = BACK; h.type = 'cord'; h.id = d.id; h.soft = !z; h.stun = z ? d.sp.zap : 0; h.slow = 24; h.kx = dx / l; h.kz = dz / l; h.ox = S[e + X]; h.oz = S[e + Z]; }
    if (!c && ev) ev.push({ k: 'cordend', f, t: i }); return;
  }
  if (c % d.sp.every === d.sp.every >> 1 && tf >= 0) { const hm = S[e + HM]; S[e + HM] = 0; sector(G, S, i, d.reach, 180, d.dmg * D[i * DS + 3] * q.grow, d.push, 'body', BACK, 'orbit', d.id, { low: true }); S[e + HM] = hm; }
  if (!c && ev) ev.push({ k: 'orbitend', f, t: i });
}
export function cordOf(G, S, i) { // コードがつながる相手：とどく所の、いちばん近い敵（いなければ -1）
  const e = OE + i * ES, k = S[e + SL + BACK], q = k >= 0 ? G.inst[k] : null; if (!q || q.def.type !== 'cord') return -1; let best = -1, bd = q.def.reach * (q.p7 ? 1.3 : 1);
  for (let t = 0; t < ME; t++) { if (t === i || (t >= G.n && t < MAXP) || (t >= MAXP && !G.mobs)) continue; const w = OE + t * ES; if (!S[w + LIVE] || !foe(G, i, t) || Math.abs(S[w + Y] - S[e + Y]) > 2.2) continue; const g = hyp(S[w + X] - S[e + X], S[w + Z] - S[e + Z]) - B.radius - radOf(G, S, t); if (g < bd) { bd = g; best = t; } }
  return best;
}
// 浮き輪の胴体：場外に落ちても、1回だけ浮いて、舞台の中へもどる。使った印は、パーツの「こわれた回数」に付ける（しぼんだ後に こわれると、なくなる）。MWT=もどっている残りのコマ
const BUOY = 46;
function buoy(G, S, i, e, f, ev, tf) {
  const k = S[e + SL + BODY], g = k >= 0 ? G.inst[k] : null; if (!g || !g.def.sp.buoy || G.island) return false; const o = OI + k * IS;
  if (S[e + MWT] <= 0) { if (S[o + 5] || S[e + Y] > -1.2 || tf < 0) return false; S[o + 5] = 1; S[o + 1] = q1(Math.max(1, S[o + 1] * Math.min(1, g.def.sp.buoy * (g.p7 ? 1.3 : 1)))); S[e + MWT] = BUOY; S[e + GLI] = 0; S[e + BKT] = 0; stopAct(S, e); if (ev) ev.push({ k: 'buoy', f, t: i, id: g.id, x: S[e + X], z: S[e + Z] }); }
  const u = BUOY - S[e + MWT], r = hyp(S[e + X], S[e + Z]) || 1, to = Math.max(0, S[H.R] - 1.6); S[e + VX] = S[e + VZ] = S[e + VY] = S[e + KX] = S[e + KZ] = 0; S[e + INV] = Math.max(S[e + INV], Math.round(24 * (g.p7 ? 1.3 : 1))); S[e + STUN] = Math.max(S[e + STUN], 2);
  S[e + Y] = u < 18 ? S[e + Y] + (1.7 - S[e + Y]) * 0.16 : S[e + Y]; if (u >= 6 && r > to) { const w = Math.min(r - to, Math.max(0.1, (r - to) * 0.14)); S[e + X] -= (S[e + X] / r) * w; S[e + Z] -= (S[e + Z] / r) * w; } // はじめに浮き上がってから、中へもどる
  return true;
}
function vertical(G, S, i, e, f, ev, tf) {
  if ((S[e + MWT] > 0 || S[e + Y] < -1.2) && buoy(G, S, i, e, f, ev, tf)) return;
  const r = hyp(S[e + X], S[e + Z]), inside = r <= S[H.R];
  let y = S[e + Y];
  if (y > 0 || S[e + VY] > 0 || !inside || y < 0 || S[e + GLI] === 2) {
    if (S[e + GLI] === 2) { const h = G.inst[S[e + SL + BACK]].def.sp.high; S[e + VY] = S[e + BKT] < 26 ? -1.3 : clamp((h - y) * 5, -1.5, 5.5); } else if (S[e + FLT] > 8 && y >= 0) S[e + VY] = clamp((0.75 - y) * 6, -2, 4); else S[e + VY] -= B.gravity * GK * DT; if (S[e + GLI] === 1) { const k = S[e + SL + BACK], g = k >= 0 ? G.inst[k].def.sp.glide : 0; if (g && S[e + VY] < -g) S[e + VY] = -g; } const ny = y + S[e + VY] * DT;
    if (ny <= 0 && inside && y > -0.3) { // 着地
      S[e + Y] = 0; const v = S[e + VY]; S[e + VY] = 0;
      if (y > 0 && ev && v < -3) ev.push({ k: 'land', f, t: i });
      if (S[e + ACT] === LEGS + 1) {
        const q = G.inst[S[e + SL + LEGS]];
        if (q && q.def.type === 'spring') { // 踏みつけ
          const d = q.def, rr = d.reach * (q.p7 ? 1.5 : 1); S[e + HM] = 0;
          if (tf >= 0 && !S[H.OVER]) { const m = mulOf(G, S, i, LEGS); if (sector(G, S, i, rr - 0.5, 180, d.dmg * m, d.push, 'head', LEGS, 'spring', d.id, { stomp: 1 })) { for (let k = 0; k < phn; k++) applyHit(G, S, PH[k], f, ev); phn = 0; } }
          if (ev) ev.push({ k: 'stomp', f, a: i, r: rr }); S[e + ACT] = 0; S[e + AF] = 0; S[e + HM] = 0; S[e + LAND] = d.sp.land; S[e + RJ] = d.sp.rejump; S[e + VX] = 0; S[e + VZ] = 0;
        }
      }
    } else S[e + Y] = ny;
    y = S[e + Y];
    if (y < -0.3 && inside && !G.boss) { const s = (S[H.R] + 0.02) / (r || 1); S[e + X] *= s; S[e + Z] *= s; } // 床の下にはもぐれない
    if (y < -B.fall) {
      if (G.boss) { // ボス戦は25%失って戻る
        S[e + HP] = q1(S[e + HP] - S[e + HPM] * 0.25); S[e + X] *= 0.3; S[e + Z] *= 0.3; S[e + Y] = 3; S[e + VX] = S[e + VZ] = S[e + VY] = S[e + KX] = S[e + KZ] = 0; S[e + INV] = 90; S[e + STUN] = 0; stopAct(S, e);
        if (ev) ev.push({ k: 'back', f, t: i });
        if (S[e + HP] <= 0) { S[e + HP] = 0; kill(G, S, i, HOW.HP, S[e + LAST], f, ev); }
      } else kill(G, S, i, HOW.RING, -1, f, ev);
    }
  }
}
function fence(G, S, i, e, f, ev) {
  if (G.island) { if (G.solid) G.solid(S, e, i); return; } // 島は、建物や壁を通りぬけない
  if (G.cols && S[e + Y] > -0.3) for (const c of G.cols) { const dx = S[e + X] - c[0], dz = S[e + Z] - c[1], d = hyp(dx, dz), m = c[2] + B.radius; if (d < m) { const u = d > 0.01 ? dx / d : 1, w = d > 0.01 ? dz / d : 0; S[e + X] = c[0] + u * m; S[e + Z] = c[1] + w * m; const v = S[e + KX] * u + S[e + KZ] * w; if (v < 0) { S[e + KX] -= u * v; S[e + KZ] -= w * v; } } } // 柱
  const R0 = G.floor.r, lim = R0 - B.radius, x = S[e + X], z = S[e + Z], r = hyp(x, z);
  if (r <= lim || S[e + Y] > B.fenceH || S[e + Y] < -0.2 || r > R0 + 0.3) return;
  const k = fenceIdx(x, z); if (S[OF + k] <= 0) return;
  const nx = x / r, nz = z / r; S[e + X] = nx * lim; S[e + Z] = nz * lim;
  const out = S[e + KX] * nx + S[e + KZ] * nz;
  if (out > 0) {
    const left = out / K0; // 残りの吹き飛び距離(m)
    if (left > 0.15) {
      S[OF + k] = Math.max(0, Math.round(S[OF + k] - left * B.fenceDmg));
      if (ev) ev.push({ k: S[OF + k] <= 0 ? 'fencebreak' : 'fence', f, t: i, i: k, x: nx * R0, z: nz * R0, left });
    }
    S[e + KX] -= nx * out; S[e + KZ] -= nz * out;
  }
  const vo = S[e + VX] * nx + S[e + VZ] * nz; if (vo > 0) { S[e + VX] -= nx * vo; S[e + VZ] -= nz * vo; }
}
function pickTarget(G, S, i, tg) {
  const e = OE + i * ES;
  if (tg > 0 && tg <= ME) { const q = OE + (tg - 1) * ES; if (S[q + LIVE] && foe(G, i, tg - 1) && (tg - 1 < G.n || (G.mobs && tg - 1 >= MAXP))) { S[e + TGT] = tg - 1; return; } }
  let best = -1, bd = B.lockRange + 1; const cur = S[e + TGT];
  for (let t = 0; t < ME; t++) {
    if (t === i || (t >= G.n && t < MAXP) || (t >= MAXP && !G.mobs)) continue;
    const q = OE + t * ES; if (!S[q + LIVE] || !foe(G, i, t) || S[q + Y] < -0.5) continue;
    let d = hyp(S[q + X] - S[e + X], S[q + Z] - S[e + Z]) - radOf(G, S, t) + 0.5; const c = decoyFor(S, e, t); if (c >= 0) d = Math.min(d, hyp(S[c + 3] - S[e + X], S[c + 5] - S[e + Z])); if (t === cur) d -= 0.8; // 狙いがふらつかないように
    if (d < bd) { bd = d; best = t; }
  }
  S[e + TGT] = best;
}
function trySwap(G, S, i, f, ev) {
  if (G.island) return false;
  const k = nearItem(G, S, i); if (k < 0) return false;
  attach(G, S, i, slotFor(G, S, i, k), k, f, ev, true); return true;
}
export function nearItem(G, S, i) { // 手がとどく落ちているパーツ
  const e = OE + i * ES; let best = -1, bd = 1.5;
  for (let k = 0; k < G.inst.length; k++) { const o = OI + k * IS; if (S[o] !== 1) continue; const d = hyp(S[e + X] - S[o + 2], S[e + Z] - S[o + 3]); if (d < bd) { bd = d; best = k; } }
  return best;
}

// ---------- 勝ち負け ----------
function judge(G, S, f, tf, ev) {
  const n = G.n;
  if (G.boss) {
    let alive = 0; for (let i = 0; i < n; i++) alive += S[OE + i * ES + LIVE];
    if (G.mobs && G.mobs.cleared(S)) end(S, f, 0, ev, HOW.HP); else if (!alive) end(S, f, -1, ev, HOW.HP);
    return;
  }
  let first = -1, many = false;
  for (let i = 0; i < n; i++) if (S[OE + i * ES + LIVE]) { if (first < 0) first = G.team[i]; else if (G.team[i] !== first) { many = true; break; } }
  if (!many) {
    let how = HOW.RING, last = -1; for (let i = 0; i < n; i++) { const e = OE + i * ES; if (!S[e + LIVE] && S[e + OUTF] > last) { last = S[e + OUTF]; how = S[e + E.HOW]; } }
    end(S, f, first, ev, how); return;
  }
  if (tf >= B.time * TPS && !S[H.SD]) {
    // 時間切れ：本体HPの割合が一番高い人の勝ち
    let b1 = -1, t1 = -1, b2 = -1;
    for (let i = 0; i < n; i++) { const e = OE + i * ES; if (!S[e + LIVE]) continue; const r = S[e + HP] / S[e + HPM]; if (G.team[i] === t1) { if (r > b1) b1 = r; } else if (r > b1) { b2 = b1; b1 = r; t1 = G.team[i]; } else if (r > b2) b2 = r; }
    if (b1 - b2 >= B.suddenDiff) { end(S, f, t1, ev, HOW.TIME); return; }
    S[H.SD] = 1; if (ev) ev.push({ k: 'sudden', f });
  }
  if (tf >= (B.time + 45) * TPS) { // 念のための打ち切り
    let b1 = -1, t1 = -1; for (let i = 0; i < n; i++) { const e = OE + i * ES; if (S[e + LIVE] && S[e + HP] / S[e + HPM] > b1) { b1 = S[e + HP] / S[e + HPM]; t1 = G.team[i]; } }
    end(S, f, t1, ev, HOW.TIME);
  }
}
function end(S, f, team, ev, how) { S[H.OVER] = 1; S[H.WIN] = team; S[H.ENDF] = f; S[H.HOW] = how; if (ev) ev.push({ k: 'over', f, team, how }); }

// 順位（1位から）。同じ瞬間に負けた人は同じ順位
export function ranking(G, S) {
  const a = [];
  for (let i = 0; i < G.n; i++) { const e = OE + i * ES; a.push({ i, live: S[e + LIVE], win: S[H.WIN] === G.team[i] ? 1 : 0, out: S[e + OUTF], hp: S[e + HP] / S[e + HPM] }); }
  a.sort((p, q) => q.win - p.win || q.live - p.live || (p.live ? q.hp - p.hp : q.out - p.out));
  let r = 1; a.forEach((x, k) => { if (k && !(a[k - 1].win === x.win && a[k - 1].live === x.live && (x.live ? a[k - 1].hp === x.hp : a[k - 1].out === x.out))) r = k + 1; x.rank = r; });
  return a;
}

// ============================================================
//  敵とボス（島のエリアと、ボス戦だけで使う）
//   番号は 10〜19。種類は S[e+KIND]（data.js の FOES と BOSS の番号。11からはボス）
//   S と G だけで動きが決まるので、巻き戻しても、通信しても、同じ答えになる
// ============================================================
const { D0: U0, D1: U1, D2: U2, D3: U3, D4: U4, D5: U5, D6: U6, D7: U7, D8: U8 } = E;
// 敵：U1=次の攻撃までの待ち U7=壁に当たった ／ ボス：U0=前の技 U1=HP半分をすぎた U2=次の技までのコマ U3=技ごとのメモ U4〜U7=部位のHP U8=持っている部品+1（人体模型） か ネジの残り（大将軍） か 畳のHP（からくり武者）
export const FA = { WALK: 0, SEE: 1, GO: 2, UP: 3, HIT: 4, REST: 5, HOME: 6 }; // 敵のようす
export const BA = { WALK: 0, HURT: 8, DOWN: 9, ROAR: 10 }; // ボスのようす（1〜7は技）
const infoOf = (k) => (isBoss(k) ? BOSS[k] : FOES[k]) || FOES[1];
const next = (S, e, a) => { S[e + ACT] = a; S[e + AF] = 0; S[e + HM] = 0; };
const turnTo = (S, e, want, rate) => { S[e + DIR] = (S[e + DIR] + clamp(angDiff(want, S[e + DIR]), -rate, rate) + 4096) & 4095; };
const run = (S, e, a, v) => { S[e + VX] += (SIN[a] * v - S[e + VX]) * 0.16; S[e + VZ] += (COS[a] * v - S[e + VZ]) * 0.16; };
const rush = (S, e, v) => { S[e + VX] = SIN[S[e + DIR]] * v; S[e + VZ] = COS[S[e + DIR]] * v; };
const halt = (S, e) => { S[e + VX] *= 0.8; S[e + VZ] *= 0.8; };
const face = (S, e, q) => angOf(S[q + X] - S[e + X], S[q + Z] - S[e + Z]);
function pullMen(G, S, e, reach, ang, v) { // 吸い寄せる
  for (let t = 0; t < G.n; t++) {
    const q = OE + t * ES; if (!S[q + LIVE] || S[q + INV] > 0) continue; const dx = S[e + X] - S[q + X], dz = S[e + Z] - S[q + Z], d = hyp(dx, dz);
    if (d > reach || d < 0.6 || Math.abs(angDiff(angOf(-dx, -dz), S[e + DIR])) > ang * DEG) continue; S[q + X] += (dx / d) * v * DT; S[q + Z] += (dz / d) * v * DT;
  }
}
// まっすぐ飛ぶ物 / 予告の印のあとに落ちる物。sub=種類（1=ふつう 2=落ちる物 3=フック 4=もどってくる腕 5=鉄骨 6=広がる輪 7=水 8=光った鍵盤 9=はね上がる床の畳 10=ポップコーン 11=木馬 12=自分が落ちてくる印 13=宇宙ゴミ 14=まっすぐの太い光線 15=タコ足のムチ 16=ヤドカリのから 17=クラゲの電気 18=サメがとび出す印 19=電気の水たまり）
function fireF(S, i, sub, deg, v, life, dmg, push, r) {
  const e = OE + i * ES, a = (S[e + DIR] + Math.round(deg * DEG) + 4096) & 4095, R = infoOf(S[e + KIND]).r + 0.3;
  const b = spawnB(S, BK.FOE, i, S[e + KIND], S[e + X] + SIN[a] * R, 0.7, S[e + Z] + COS[a] * R, SIN[a] * v, COS[a] * v, life, dmg, push, r, -1); if (b >= 0) { S[b + 17] = sub; if (sub === 1 || sub === 11) aimUp(S, b, e, v); } return b;
}
function dropF(G, S, i, sub, x, z, wait, dmg, push, r, dir) {
  if (!G.island) { const d = hyp(x, z), m = S[H.R] - 0.6; if (d > m) { x *= m / d; z *= m / d; } }
  const b = spawnB(S, BK.FOELOB, i, S[OE + i * ES + KIND], x, 0, z, 0, 0, wait, dmg, push, r, -1); if (b >= 0) { S[b + 17] = sub; S[b + 14] = dir || 0; S[b + 15] = wait; } return b;
}

function ringF(S, i, life, dmg, push, jam) { const e = OE + i * ES, b = spawnB(S, BK.FOEZONE, i, S[e + KIND], S[e + X], 0, S[e + Z], 0, 0, life, dmg, push, 0.4, -1); if (b >= 0) { S[b + 17] = 6; S[b + 15] = life; if (jam) S[b + 13] = 1; } } // 足もとから広がる輪。jam=当たると混線する電波

// ---------- 島の敵 ----------
const UNDER = -1.05; // 床の下を泳ぐ深さ
const canOf = (S, i) => { for (let j = 0; j < MAXB; j++) { const b = OB + j * BS; if ((S[b] === BK.FOE || S[b] === BK.FOEZONE) && S[b + 1] === i && S[b + 17] === 16) return b; } return -1; }; // ヤドカリが投げた から
function foeAI(G, S, i, f, ev, busy) {
  const e = OE + i * ES, T = FOES[S[e + KIND]], M = G.mobs, j = (i - MAXP) * 2, hx = M.home[j], hz = M.home[j + 1], n = ++S[e + AF], act = S[e + ACT];
  let t = -1, d = 1e3; for (let k = 0; k < G.n; k++) { const w = OE + k * ES; if (!S[w + LIVE]) continue; const g = hyp(S[w + X] - S[e + X], S[w + Z] - S[e + Z]); if (g < d) { d = g; t = k; } }
  S[e + TGT] = t; if (S[e + U1] > 0) S[e + U1]--; if (T.how === 'dive' && act !== FA.HIT && S[e + Y] > 0) S[e + Y] = Math.max(0, S[e + Y] - 0.14); if (T.how === 'under' && act !== FA.HIT) S[e + Y] = q10(S[e + Y] + clamp((act === FA.REST ? -0.35 : UNDER) - S[e + Y], -0.09, 0.09)); // サメは、床の下を泳ぐ。とび出した後は、床にはさまっている
  if (S[e + STUN] > 0) { S[e + STUN]--; S[e + VX] = 0; S[e + VZ] = 0; if (S[e + STUN] <= 0) next(S, e, FA.GO); return; }
  const q = t >= 0 ? lure(S, e, t) : 0; if (q && q !== OE + t * ES) d = hyp(S[q + X] - S[e + X], S[q + Z] - S[e + Z]); const dir = t >= 0 ? face(S, e, q) : 0, gap = d - T.r - B.radius, hd = hyp(S[e + X] - hx, S[e + Z] - hz);
  if (d > 45 && act !== FA.HOME) { S[e + VX] = 0; S[e + VZ] = 0; return; }
  switch (act) {
    case FA.WALK: { // うろうろ
      if (t >= 0 && d < T.see) { next(S, e, FA.SEE); if (ev) ev.push({ k: 'see', f, t: i }); break; }
      const c = ((f + i * 53) / 130) | 0, a = hd > 5 ? angOf(hx - S[e + X], hz - S[e + Z]) : (rnd(G.seed, c, i, 62) * TURN) | 0;
      if (hd > 5 || rnd(G.seed, c, i, 61) < 0.55) { turnTo(S, e, a, 40); run(S, e, S[e + DIR], T.spd * 0.38); } else halt(S, e);
      break;
    }
    case FA.SEE: halt(S, e); turnTo(S, e, dir, 160); if (n >= 26) next(S, e, FA.GO); break; // 気づいた！
    case FA.HOME: { const a = angOf(hx - S[e + X], hz - S[e + Z]); turnTo(S, e, a, 90); run(S, e, S[e + DIR], T.spd * 0.9); if (hd < 2 || n > 600) { next(S, e, FA.WALK); S[e + HP] = S[e + HPM]; } else if (t >= 0 && d < 6 && hd < 11) next(S, e, FA.GO); break; }
    case FA.GO: {
      if (t < 0 || d > 15 || hd > 17) { next(S, e, FA.HOME); break; }
      const ready = S[e + U1] <= 0 && busy < 2, off = Math.abs(angDiff(dir, S[e + DIR]));
      if (T.how === 'yado' && S[e + U3]) { // はだかのヤドカリ：投げた からを、ひろいに走る
        const c = canOf(S, i); if (c < 0) { halt(S, e); if (n > 90) S[e + U3] = 0; break; } const cx = S[c + 3] - S[e + X], cz = S[c + 5] - S[e + Z]; turnTo(S, e, angOf(cx, cz), 160); run(S, e, S[e + DIR], T.spd * 1.55);
        if (S[c] === BK.FOEZONE && hyp(cx, cz) < 0.75) { S.fill(0, c, c + BS); S[e + U3] = 0; S[e + U1] = 50; next(S, e, FA.REST); if (ev) ev.push({ k: 'reshell', f, t: i, x: S[e + X], z: S[e + Z] }); } break;
      }
      if (T.how === 'zap') { turnTo(S, e, dir, 60); run(S, e, dir, gap < 0.3 ? 0.6 : T.spd); if (ready && gap < T.at) { next(S, e, FA.UP); dropF(G, S, i, 17, S[e + X], S[e + Z], T.fall[0], T.atk, T.push, T.fall[1]); } break; }
      if (T.how === 'under') { turnTo(S, e, (dir + Math.round(SIN[(f * 30 + i * 900) & 4095] * 380) + 4096) & 4095, 100); run(S, e, S[e + DIR], T.spd); if (ready && d < T.at && S[e + Y] < -0.8) next(S, e, FA.UP); break; }
      if (T.how === 'bite') { turnTo(S, e, (dir + Math.round(SIN[(f * 44 + i * 700) & 4095] * 460) + 4096) & 4095, 120); run(S, e, S[e + DIR], T.spd); if (ready && gap < T.at) next(S, e, FA.UP); }
      else if (T.how === 'suck' || T.how === 'drum') { turnTo(S, e, dir, 60); run(S, e, S[e + DIR], T.spd); if (ready && gap < T.at && off < 300) next(S, e, FA.UP); }
      else if (T.how === 'rush') { turnTo(S, e, dir, T.tr || 70); run(S, e, S[e + DIR], gap < 2.2 ? 0 : T.spd); if (ready && gap < T.at && off < 160) next(S, e, FA.UP); }
      else if (T.how === 'bomb') { turnTo(S, e, dir, 30); run(S, e, S[e + DIR], T.spd); if (gap < T.at || n > 260) next(S, e, FA.UP); }
      else if (T.how === 'drop') { const a = (dir + (d > 5.4 ? 260 : d < 3.2 ? 1700 : 1060) * (i & 1 ? 1 : -1) + 4096) & 4095; turnTo(S, e, a, 90); run(S, e, S[e + DIR], T.spd); if (ready && gap < T.at) next(S, e, FA.UP); }
      else { turnTo(S, e, dir, 90); const s = rnd(G.seed, (f / 90) | 0, i, 63) < 0.5 ? 1 : -1, a = (d > T.keep[1] ? dir : d < T.keep[0] ? dir + 2048 : dir + 1024 * s + 4096) & 4095; run(S, e, a, d > T.keep[1] ? T.spd : T.spd * 0.62); if (ready && gap < T.at && off < 200) next(S, e, FA.UP); }
      break;
    }
    case FA.UP: // 構え（ここで、よける時間ができる）
      if (T.how === 'under') { const lk = T.st[0] - T.fall[0]; if (n < lk) { turnTo(S, e, dir, 200); run(S, e, dir, Math.min(T.spd * 1.7, d * 5)); } else { halt(S, e); if (n === lk) dropF(G, S, i, 18, S[e + X], S[e + Z], T.fall[0], 0, 0, T.fall[1]); } if (n >= T.st[0]) next(S, e, FA.HIT); break; } // 足もとまで泳いで、印を出してから とび出す
      if (T.how === 'bomb') { turnTo(S, e, dir, 24); run(S, e, S[e + DIR], T.spd * 0.45); } else halt(S, e);
      if (n < T.st[0] * 0.65) turnTo(S, e, dir, T.how === 'rush' ? T.tr || 44 : 90);
      if (n >= T.st[0]) next(S, e, FA.HIT);
      break;
    case FA.HIT: foeHit(G, S, e, i, T, n, q, f, ev); break;
    case FA.REST: halt(S, e); if (n > 20 && T.keep) turnTo(S, e, dir, 40); if (n >= T.st[2]) { next(S, e, FA.GO); S[e + U1] = 14 + Math.floor(rnd(G.seed, f, i, 64) * 50); } break;
    default: next(S, e, FA.WALK);
  }
}
function foeHit(G, S, e, i, T, n, q, f, ev) {
  const id = T.id, end = () => next(S, e, FA.REST), wall = () => { if (!S[e + U7]) return false; next(S, e, FA.REST); S[e + STUN] = 76; S[e + VX] = 0; S[e + VZ] = 0; if (ev) ev.push({ k: 'dizzy', f, t: i, x: S[e + X], y: S[e + Y], z: S[e + Z] }); return true; };
  switch (T.how) {
    case 'bite': rush(S, e, (T.go / T.st[1]) * TPS); if (sector(G, S, i, 0.4, 70, T.atk, T.push, T.zone, -1, 'bite', id, { low: true })) { S[e + VX] *= 0.2; S[e + VZ] *= 0.2; end(); return; } break;
    case 'rush':
      if (T.bounce) { // ゴーカート：壁で はね返って、走り続ける。U3=はね返った数 U8=壁の向き
        if (n <= 1) S[e + U3] = 0; if (n > 1 && S[e + U7] && S[e + U3] < T.bounce) { const w = S[e + U8], v = SIN[S[e + DIR]] * SIN[w] + COS[S[e + DIR]] * COS[w]; if (v < -0.05) { S[e + DIR] = angOf(SIN[S[e + DIR]] - 2 * v * SIN[w], COS[S[e + DIR]] - 2 * v * COS[w]); S[e + U3]++; S[e + HM] = 0; if (ev) ev.push({ k: 'boing', f, t: i, x: S[e + X], z: S[e + Z] }); } S[e + U7] = 0; }
      }
      if (n > 2 && wall()) return; if (T.turn && q) turnTo(S, e, face(S, e, q), T.turn); rush(S, e, T.rush);
      if (sector(G, S, i, 0.35, 75, T.atk, T.push, T.zone, -1, 'rush', id, { low: true })) { S[e + VX] *= 0.2; S[e + VZ] *= 0.2; end(); return; } break;
    case 'suck': { const s = T.suck; if (n <= s[0]) { halt(S, e); if (q) turnTo(S, e, face(S, e, q), 26); pullMen(G, S, e, s[1], s[2], s[3]); } else { if (n > s[0] + 2 && wall()) return; rush(S, e, T.rush); if (sector(G, S, i, 0.35, 75, T.atk, T.push, T.zone, -1, 'rush', id, { low: true })) { S[e + VX] *= 0.2; S[e + VZ] *= 0.2; end(); return; } } break; }
    case 'shoot': halt(S, e); if (q) turnTo(S, e, face(S, e, q), 22); for (let c = 0; c < T.n; c++) if (n === 1 + c * T.gap) { for (const g of T.fan || [0]) fireF(S, i, 1, g, T.shot[0], (T.shot[1] / T.shot[0]) * TPS, T.atk, T.push, T.shot[2]); if (ev) ev.push({ k: 'ffire', f, a: i, id }); } break;
    case 'drop': halt(S, e); for (let c = 0; c < T.n; c++) if (n === 1 + c * T.gap && q) { const a = (rnd(G.seed, f, i, 65) * TURN) | 0, r = c ? 1.3 : 0; dropF(G, S, i, 2, S[q + X] + S[q + VX] * 0.3 + SIN[a] * r, S[q + Z] + S[q + VZ] * 0.3 + COS[a] * r, T.fall[0], T.atk, T.push, T.fall[1]); if (ev) ev.push({ k: 'ffire', f, a: i, id }); } break;
    case 'toss': halt(S, e); if (q) turnTo(S, e, face(S, e, q), 22); for (let c = 0; c < T.n; c++) if (n === 1 + c * T.gap && q) { const a = (rnd(G.seed, f, i, 65) * TURN) | 0, r = c ? 0.8 + 1.4 * rnd(G.seed, f, i, 66) : 0; dropF(G, S, i, 10, S[q + X] + S[q + VX] * 0.3 + SIN[a] * r, S[q + Z] + S[q + VZ] * 0.3 + COS[a] * r, T.fall[0], T.atk, T.push, T.fall[1]); if (ev) ev.push({ k: 'ffire', f, a: i, id }); } break;
    case 'lob': halt(S, e); if (n === 1 && q) { dropF(G, S, i, 7, S[q + X] + S[q + VX] * 0.3, S[q + Z] + S[q + VZ] * 0.3, T.fall[0], T.atk, T.push, T.fall[1]); if (ev) ev.push({ k: 'ffire', f, a: i, id }); } break;
    case 'dive': { // とび上がって、印の所へ落ちてくる。ring があれば、着地した所から輪が広がる
      const w = T.fall[0]; if (n === 1) { let dx = q ? S[q + X] + S[q + VX] * 0.3 - S[e + X] : 0, dz = q ? S[q + Z] + S[q + VZ] * 0.3 - S[e + Z] : 0; const l = hyp(dx, dz), m = l > T.at + 2 ? (T.at + 2) / l : 1; dx *= m; dz *= m; S[e + VX] = (dx / w) * TPS; S[e + VZ] = (dz / w) * TPS; dropF(G, S, i, 12, S[e + X] + dx, S[e + Z] + dz, w, 0, 0, T.fall[1]); if (ev) ev.push({ k: 'ffire', f, a: i, id }); }
      S[e + Y] = Math.max(0, T.high * SIN[Math.round(Math.min(1, n / w) * 2048)]); if (n < w) return; S[e + Y] = 0; S[e + VX] = 0; S[e + VZ] = 0; S[e + HM] = 0; sector(G, S, i, T.fall[1] + 0.35 - T.r - B.radius, 180, T.atk, T.push, T.zone, -1, 'dive', id, null); if (T.ring) ringF(S, i, T.ring[0], T.ring[1], T.ring[2]); if (ev) ev.push({ k: 'fland', f, t: i, id, x: S[e + X], z: S[e + Z], r: T.fall[1] }); end(); return;
    }
    case 'yado': halt(S, e); if (n === 1) { const b = fireF(S, i, 16, 0, T.shot[0], (T.shot[1] / T.shot[0]) * TPS, T.atk, T.push, T.shot[2]); if (b >= 0) S[e + U3] = 1; if (ev) ev.push({ k: 'ffire', f, a: i, id }); } break; // からを投げると、はだか
    case 'zap': halt(S, e); if (n === 1 && ev) ev.push({ k: 'ffire', f, a: i, id }); break; // 真下の電気は、印（FOELOB）の方で当たる
    case 'under': { // 足もとから とび出す
      S[e + VX] = 0; S[e + VZ] = 0; if (n <= 3) { if (n === 1) { S[e + HM] = 0; if (ev) ev.push({ k: 'fland', f, t: i, id, x: S[e + X], z: S[e + Z], r: T.fall[1] }); } const y = S[e + Y]; S[e + Y] = 0; sector(G, S, i, T.fall[1] + 0.35 - T.r - B.radius, 180, T.atk, T.push, T.zone, -1, 'dive', id, { up: 4.6 }); S[e + Y] = y; }
      const u = Math.min(1, n / T.st[1]); S[e + Y] = q10(u < 0.5 ? UNDER + (T.high - UNDER) * SIN[Math.round(u * 2048)] : T.high + (-0.35 - T.high) * (1 - COS[Math.round((u - 0.5) * 2048)])); break;
    }
    case 'beam': halt(S, e); if (n === 1 && ev) ev.push({ k: 'fbeam', f, a: i, id }); if (n <= 4) sector(G, S, i, T.reach, 2, T.atk, T.push, T.zone, -1, 'beam', id, null); break; // 赤い線の向きへ、まっすぐの光線
    case 'drum': halt(S, e); for (let c = 0; c < T.n; c++) if (n === 1 + c * T.gap) { ringF(S, i, T.life, T.atk, T.push); if (ev) ev.push({ k: 'ffire', f, a: i, id }); } break;
    case 'bomb': halt(S, e); S[e + HM] = 0; sector(G, S, i, T.blast, 180, T.atk, T.push, T.zone, -1, 'blast', id, null); S[e + LIVE] = 0; S[e + OUTF] = f; if (ev) ev.push({ k: 'mobdie', f, t: i, id, a: -1, boom: T.blast, x: S[e + X], y: S[e + Y], z: S[e + Z] }); return;
    default:
  }
  if (n >= T.st[1]) end();
}

// ---------- ボス ----------
function pickMan(G, S, e, f) { let b = -1, bs = 1e9; for (let t = 0; t < G.n; t++) { const q = OE + t * ES; if (!S[q + LIVE]) continue; const d = hyp(S[q + X] - S[e + X], S[q + Z] - S[e + Z]) * (0.6 + 0.8 * rnd(G.seed, f, t, 71)); if (d < bs) { bs = d; b = t; } } return b; }
const nthMan = (G, S, c) => { let k = 0; for (let t = 0; t < G.n; t++) if (S[OE + t * ES + LIVE]) k++; if (!k) return -1; c %= k; for (let t = 0; t < G.n; t++) if (S[OE + t * ES + LIVE] && c-- === 0) return t; return -1; };
function rest(G, S, e, T, f) { const w = T.wait, k = S[e + U1] ? 0.62 : 1; S[e + U2] = Math.round((w[0] + (w[1] - w[0]) * rnd(G.seed, f, 5, 73)) * k); S[e + TGT] = pickMan(G, S, e, f); next(S, e, BA.WALK); }
const W = new Float64Array(8);
function bossAI(G, S, i, f, ev) {
  const e = OE + i * ES, T = BOSS[S[e + KIND]], n = ++S[e + AF], act = S[e + ACT], p2 = S[e + U1];
  let t = S[e + TGT]; if (t < 0 || !S[OE + t * ES + LIVE]) { t = pickMan(G, S, e, f); S[e + TGT] = t; } if (t < 0) { halt(S, e); return; }
  const q = lure(S, e, t), dir = face(S, e, q), gap = hyp(S[q + X] - S[e + X], S[q + Z] - S[e + Z]) - T.r - B.radius;
  if (T.hover && act !== 4 && act !== 5) { const y = S[e + Y]; S[e + Y] = q10(act === BA.DOWN ? Math.max(0, y - Math.min(0.4, 0.02 + n * 0.02)) : y + clamp(T.hover.y - y, -0.06, 0.06)); if (y > 0 && !S[e + Y]) boom(ev, f, i, S, e, 'land', 0); } // ういている高さ。止まると、落ちてくる
  if (act === BA.HURT || act === BA.DOWN) { halt(S, e); if (n >= S[e + U3]) { if (T.plug && act === BA.DOWN) { S[e + U3] = 0; next(S, e, 5); if (ev) ev.push({ k: 'bplug', f, t: i, id: T.id }); } else if (T.wall && act === BA.DOWN && (S[e + U8] <= 0 || T.r0)) { S[e + U3] = 0; next(S, e, 5); if (ev) ev.push({ k: 'bmend', f, t: i, id: T.id }); } else if (T.neji && act === BA.DOWN) { S[e + U3] = 0; next(S, e, 5); if (ev) ev.push({ k: 'bwind', f, t: i, id: T.id }); } else if (T.hover && act === BA.DOWN) { S[e + U3] = 0; next(S, e, 5); } else { if (T.hover && S[e + U8] <= 0) S[e + U8] = junkNeed(G, T); rest(G, S, e, T, f); } } return; } // 衛星：うき上がる途中で部位がこわれても、宇宙ゴミの数は 始めから数え直す
  if (act === BA.ROAR) { halt(S, e); turnTo(S, e, dir, 20); if (n === 40) { if (T.ai === 'fridge') for (let k = 0; k < G.n; k++) S[OE + k * ES + ICE] = 255; if (T.neji) S[e + U8] = T.neji.max; if (ev) ev.push({ k: 'roar', f, t: i, id: T.id }); } if (n >= 76) rest(G, S, e, T, f); return; }
  if (T.plug && act !== 5 && S[e + U8] <= 0) { S[e + VX] = 0; S[e + VZ] = 0; S[e + U3] = T.plug.stop; next(S, e, BA.DOWN); if (ev) ev.push({ k: 'chance', f, t: i, id: T.id }); return; } // コードが全部ぬけると、電気が止まる
  if (T.neji && act !== 5) { // 動くほど、背中のネジがゆるむ。切れると止まる
    S[e + U8] -= (T.neji.use[act] / 2) * (p2 ? 3 : 2); if (S[e + U8] <= 0) { S[e + U8] = 0; S[e + U3] = T.neji.stop; next(S, e, BA.DOWN); if (ev) ev.push({ k: 'chance', f, t: i, id: T.id }); return; }
  }
  if (T.touch && act !== 1 && wallUp(T, S, e)) { const w = T.touch, c = horsesOf(G, T, S, e); if (f % (w.every + (T.wall.n - c) * 9) === 0) { S[e + HM] = 0; sector(G, S, i, w.reach, 180, w.dmg, w.push, 'body', -1, 'touch', T.id, { low: true }); } } // 回っている木馬に さわると、はじかれる。木馬がへるほど、回転がおそい
  if (act === BA.WALK) {
    if (!p2 && S[e + HP] <= S[e + HPM] * 0.5) { S[e + U1] = 1; next(S, e, BA.ROAR); return; }
    if (T.ai === 'anatomy') { const c = ((f / 100) | 0) & 1 ? 1 : -1, a = gap > 3.4 ? dir : (dir + (gap < 1.6 ? 1500 : 1024) * c + 4096) & 4095; turnTo(S, e, gap > 3.4 ? a : dir, T.turn); run(S, e, a, T.spd * (S[e + U7] > 0 ? 1 : 0.6)); } else if (T.plug && hyp(S[e + X], S[e + Z]) > 2.4) { turnTo(S, e, dir, T.turn); run(S, e, angOf(-S[e + X], -S[e + Z]), T.spd); } else { turnTo(S, e, dir, T.turn); run(S, e, S[e + DIR], gap > 0.7 ? T.spd * (p2 ? 1.2 : 1) : 0); } // タコ足配線は、コードがあるので、まん中から遠くへは行かない
    if (n >= S[e + U2]) {
      W.fill(0); BOSS_AI[T.ai].pick(G, S, e, T, gap, p2); W[S[e + U0]] *= 0.22; let sum = 0; for (let k = 1; k < 8; k++) sum += W[k]; let r = rnd(G.seed, f, i, 72) * sum, m = 1; while (m < 7 && (r -= W[m]) >= 0) m++;
      S[e + U0] = m; S[e + U3] = 0; next(S, e, m); if (ev) ev.push({ k: 'tell', f, t: i, m, id: T.id });
    }
    return;
  }
  BOSS_AI[T.ai].act(G, S, e, i, T, act, n, q, dir, gap, p2, f, ev);
}
const scale = (v, p2) => (p2 ? Math.round(v * 0.85) : v);
export const dashUp = (T, S, e) => scale(S[e + U3] ? T.dash.up2 : T.dash.up, S[e + U1]); // 人体模型：ダッシュの構えの長さ（2回目からは短い）
const boom = (ev, f, i, S, e, m, ahead) => { if (ev) ev.push({ k: 'bfx', f, t: i, m, x: S[e + X] + SIN[S[e + DIR]] * ahead, z: S[e + Z] + COS[S[e + DIR]] * ahead }); };
export const ballAng = (T, S, e, n) => { const up = scale(T.spin.up, S[e + U1]), on = scale(T.spin.on, S[e + U1]); return (S[e + DIR] + Math.round(((n - up) / on) * 8192) + 16384) & 4095; }; // 鉄球の今の角度
const BOSS_AI = {
  // 1=腕をふり下ろす 2=冷気の息 3=氷の塊を落とす 4=扉を開けて吸いこむ 7=食べた
  fridge: {
    pick(G, S, e, T, gap) { W[1] = gap < 2.3 ? 5 : 0; W[2] = gap < 6.5 ? 3 : 1; W[3] = 3; W[4] = gap < 9 ? 2.6 : 1; },
    act(G, S, e, i, T, act, n, q, dir, gap, p2, f, ev) {
      halt(S, e);
      if (act === 1) { const m = T.slam, up = scale(m.up, p2), arm = S[e + U4] > 0 || S[e + U5] > 0 ? 1 : 0.62; if (n < up - 10) turnTo(S, e, dir, 26); if (n === up) boom(ev, f, i, S, e, 'slam', T.r + 1.2); if (n >= up && n < up + 5) sector(G, S, i, m.reach * arm, m.ang, m.dmg * arm, m.push, 'head', -1, 'slam', T.id, null); if (n >= up + m.rec) rest(G, S, e, T, f); } else if (act === 2) { const m = T.breath, up = scale(m.up, p2); if (n < up - 12) turnTo(S, e, dir, 20); else if (n >= up && n < up + m.on) { turnTo(S, e, dir, 7); if ((n - up) % m.every === 0) { S[e + HM] = 0; sector(G, S, i, m.reach * (S[e + U6] > 0 ? 1 : 0.65), m.ang, m.dmg, 0, 'body', -1, 'cold', T.id, { soft: true, slow: 45 }); } } if (n >= up + m.on + m.rec) rest(G, S, e, T, f); } else if (act === 3) { const m = T.ice, up = scale(m.up, p2), c = (n - up) / m.gap; turnTo(S, e, dir, 12); if (c >= 0 && c < 3 && c === Math.floor(c)) { const w = OE + nthMan(G, S, S[e + TGT] + c) * ES; dropF(G, S, i, 2, S[w + X] + S[w + VX] * 0.4, S[w + Z] + S[w + VZ] * 0.4, m.fall, m.dmg, m.push, m.r); if (ev) ev.push({ k: 'ffire', f, a: i, id: T.id }); } if (n >= up + m.gap * 3 + m.rec) rest(G, S, e, T, f); } else if (act === 4) {
        const m = T.suck, up = scale(m.up, p2); if (n < up) turnTo(S, e, dir, 24); else if (n < up + m.on) { turnTo(S, e, dir, 9); pullMen(G, S, e, m.reach, m.ang, m.v * (p2 ? 1.08 : 1)); let eat = false; for (let k = 0; k < G.n; k++) { const w = OE + k * ES; if (S[w + LIVE] && S[w + INV] <= 0 && hyp(S[w + X] - S[e + X], S[w + Z] - S[e + Z]) < T.r + B.radius + 0.3 && Math.abs(angDiff(face(S, e, w), S[e + DIR])) < 560) eat = true; } if (eat) { S[e + HM] = 0; sector(G, S, i, 0.6, 58, m.dmg, m.push, 'body', -1, 'bite', T.id, null); next(S, e, 7); boom(ev, f, i, S, e, 'eat', T.r); } } else { S[e + U3] = m.open; next(S, e, BA.DOWN); if (ev) ev.push({ k: 'chance', f, t: i, id: T.id }); }
      } else if (n >= 58) rest(G, S, e, T, f);
    },
    danger(G, S, b, T, act, n, dx, dz, d, off, p2, o) {
      const ux = dx / d, uz = dz / d, s = off > 0 ? 1 : -1, fx = SIN[S[b + DIR]], fz = COS[S[b + DIR]];
      if (act === 1 && d < T.r + T.slam.reach + 0.9 && n < scale(T.slam.up, p2) + 6) { o[0] = ux + fz * s * 0.8; o[1] = uz - fx * s * 0.8; o[3] = n > scale(T.slam.up, p2) - 16 ? 1 : 0; return true; }
      if (act === 2 && d < 10 && Math.abs(off) < 480 && n < scale(T.breath.up, p2) + T.breath.on) { o[0] = fz * s + ux * 0.25; o[1] = -fx * s + uz * 0.25; return true; }
      if (act === 4 && d < 13 && n < scale(T.suck.up, p2) + T.suck.on) { o[0] = ux + fz * s * 0.5; o[1] = uz - fx * s * 0.5; o[3] = d < 5 && n > 40 ? 1 : 0; return true; } return false;
    },
  },
  // 1=キャタピラで突進 2=鉄球を2回転 3=フックで引き寄せる 4=ふみつけ 5=鉄骨を落とす
  crane: {
    pick(G, S, e, T, gap) { W[1] = gap > 1.5 ? 2.4 : 1; W[2] = 3; W[3] = S[e + U5] > 0 && gap > 2.5 ? 2.6 : 0; W[4] = gap < 1.8 ? 4 : 0; W[5] = 2.6; },
    act(G, S, e, i, T, act, n, q, dir, gap, p2, f, ev) {
      if (act !== 1) halt(S, e);
      if (act === 1) { const m = T.crush, up = scale(m.up, p2), k = S[e + U4] > 0 ? 1 : 0.75; if (n < up) { halt(S, e); if (n < up - 10) turnTo(S, e, dir, 34); } else if (n < up + m.on) { rush(S, e, m.v * k); if (hyp(S[e + X], S[e + Z]) > S[H.R] - T.r - 0.5 && S[e + X] * S[e + VX] + S[e + Z] * S[e + VZ] > 0) { S[e + VX] = 0; S[e + VZ] = 0; } sector(G, S, i, m.reach, m.ang, m.dmg * k, m.push, 'legs', -1, 'crush', T.id, null); } else halt(S, e); if (n >= up + m.on + m.rec) rest(G, S, e, T, f); } else if (act === 2) {
        const m = T.spin, up = scale(m.up, p2), on = scale(m.on, p2); if (n >= up && n < up + on) {
          if (n - up === (on >> 1)) S[e + HM] = 0; const a = ballAng(T, S, e, n), bx = S[e + X] + SIN[a] * m.R, bz = S[e + Z] + COS[a] * m.R;
          for (const c of G.cols) if (hyp(bx - c[0], bz - c[1]) < 0.85 + c[2]) { S[e + U3] = m.back; next(S, e, BA.DOWN); S[e + HP] = Math.max(1, S[e + HP] - m.self); if (ev) ev.push({ k: 'clang', f, t: i, x: bx, z: bz, id: T.id }); return; }
          for (let t = 0; t < G.n; t++) { const w = OE + t * ES; if (!S[w + LIVE] || (S[e + HM] / 2 ** t) & 1 || S[w + Y] > 0.85 || S[w + Y] < -0.5 || S[w + INV] > 0 || hyp(S[w + X] - bx, S[w + Z] - bz) > m.r + B.radius) continue; S[e + HM] += 2 ** t; const h = addHit(); h.a = i; h.t = t; h.dmg = m.dmg; h.push = m.push; h.zone = 'body'; h.type = 'ball'; h.id = T.id; h.ox = bx; h.oz = bz; const kx = COS[a] * 0.8 + SIN[a] * 0.6, kz = -SIN[a] * 0.8 + COS[a] * 0.6; h.kx = kx; h.kz = kz; }
        } if (n >= up + on + m.rec) rest(G, S, e, T, f);
      } else if (act === 3) { const m = T.hook, up = scale(m.up, p2); if (n < up - 12) turnTo(S, e, dir, 34); if (n === up) { fireF(S, i, 3, 0, m.v, m.life, m.dmg, 0, m.r); if (ev) ev.push({ k: 'ffire', f, a: i, id: T.id, hook: 1 }); } if (S[e + U3] && n >= up + 20) { S[e + U3] = 0; next(S, e, 4); return; } if (n >= up + m.life + m.rec) rest(G, S, e, T, f); } else if (act === 4) { const m = T.stomp; if (n < m.up - 6) turnTo(S, e, dir, 40); if (n === m.up) boom(ev, f, i, S, e, 'slam', T.r + 0.8); if (n >= m.up && n < m.up + 4) sector(G, S, i, m.reach, m.ang, m.dmg, m.push, 'body', -1, 'slam', T.id, null); if (n >= m.up + m.rec) rest(G, S, e, T, f); } else { const m = T.beam, up = scale(m.up, p2), N = m.n + (p2 ? 1 : 0), c = (n - up) / m.gap; if (c >= 0 && c < N && c === Math.floor(c)) { const w = OE + nthMan(G, S, S[e + TGT] + c) * ES; dropF(G, S, i, 5, S[w + X] + S[w + VX] * 0.35, S[w + Z] + S[w + VZ] * 0.35, m.fall, m.dmg, m.push, m.w, (rnd(G.seed, f, i, 74) * 256) | 0); if (ev) ev.push({ k: 'ffire', f, a: i, id: T.id }); } if (n >= up + m.gap * N + m.rec) rest(G, S, e, T, f); }
    },
    danger(G, S, b, T, act, n, dx, dz, d, off, p2, o) {
      const ux = dx / d, uz = dz / d, fx = SIN[S[b + DIR]], fz = COS[S[b + DIR]], along = dx * fx + dz * fz, perp = dx * fz - dz * fx, s = perp >= 0 ? 1 : -1;
      if (act === 1 && along > -1 && along < 10 && Math.abs(perp) < 2.7 && n < scale(T.crush.up, p2) + T.crush.on) { o[0] = fz * s; o[1] = -fx * s; o[3] = n > scale(T.crush.up, p2) - 6 ? 1 : 0; return true; }
      if (act === 2 && d > 4.2 && d < 8.4) { const up = scale(T.spin.up, p2), on = scale(T.spin.on, p2); if (n >= up + on) return false; const m = d < T.spin.R ? -1 : 1; o[0] = ux * m; o[1] = uz * m; if (n > up - 14 && d > 4.8 && d < 7.6) { const g = angDiff(angOf(dx, dz), ballAng(T, S, b, n)); if (g > 60 && g < 780) o[2] = 1; } return true; }
      if (act === 3 && along > 0 && along < 14 && Math.abs(perp) < 1.5 && n < scale(T.hook.up, p2) + 24) { o[0] = fz * s; o[1] = -fx * s; return true; }
      if (act === 4 && d < T.r + T.stomp.reach + 0.9 && n < T.stomp.up + 4) { o[0] = ux; o[1] = uz; o[3] = 1; return true; } return false;
    },
  },
  // 1=2回なぐる 2=3回つづけてダッシュ 3=腕を投げる 4=落ちている部品を取りに行く 5=付けた部品の技 6=部品を付けた
  anatomy: {
    pick(G, S, e, T, gap) { const arm = S[e + U4] > 0 || S[e + U5] > 0; let it = false; for (let k = G.field0; k < G.inst.length; k++) if (S[OI + k * IS] === 1) it = true; W[1] = gap < 2 ? 4 : 0; W[2] = 3.2; W[3] = arm && gap > 2.5 ? 2.4 : 0; W[4] = !S[e + U8] && it ? 3 : 0; W[5] = S[e + U8] ? 4.2 : 0; },
    act(G, S, e, i, T, act, n, q, dir, gap, p2, f, ev) {
      const ed = hyp(S[e + X], S[e + Z]) > S[H.R] - T.r - 0.8;
      if (act === 1) { const m = T.punch, up = m.up; halt(S, e); if (n < up - 4) turnTo(S, e, dir, 80); for (const c of [0, 1]) { const s = up + c * m.gap; if (n >= s - 4 && n < s + 4 && !ed) rush(S, e, 6); if (n === s) S[e + HM] = 0; if (n >= s && n < s + 4) sector(G, S, i, m.reach, m.ang, m.dmg, c ? m.push : 0.8, 'arm', -1, 'punch', T.id, null); if (n > s - 12 && n < s - 4) turnTo(S, e, dir, 40); } if (n >= up + m.gap + m.rec) rest(G, S, e, T, f); } else if (act === 2) {
        const m = T.dash, up = dashUp(T, S, e), k = S[e + U7] > 0 ? 1 : 0.7; if (n < up) { halt(S, e); if (n < up - m.lock) turnTo(S, e, dir, 260); } else if (n < up + m.on) { rush(S, e, m.v * k); if (ed && S[e + X] * S[e + VX] + S[e + Z] * S[e + VZ] > 0) { S[e + VX] = 0; S[e + VZ] = 0; } sector(G, S, i, m.reach, m.ang, m.dmg, m.push, 'body', -1, 'dash', T.id, { low: true }); } else { S[e + VX] *= 0.4; S[e + VZ] *= 0.4; S[e + HM] = 0; if (S[e + U3] < m.n - 1) { S[e + U3]++; S[e + AF] = 0; } else { S[e + U3] = m.tired; next(S, e, BA.DOWN); if (ev) ev.push({ k: 'chance', f, t: i, id: T.id }); } }
      } else if (act === 3) { const m = T.throw, up = scale(m.up, p2); halt(S, e); if (n < up - 4) turnTo(S, e, dir, 70); if (n === up) { const two = p2 && S[e + U4] > 0 && S[e + U5] > 0; for (const g of two ? [-10, 10] : [0]) { const b = fireF(S, i, 4, g, m.v, 150, m.dmg, m.push, m.r); if (b >= 0) S[b + 14] = m.out; } if (ev) ev.push({ k: 'ffire', f, a: i, id: T.id }); } if (n >= up + m.rec) rest(G, S, e, T, f); } else if (act === 4) {
        let k = S[e + U3] - 1; if (k < 0) { let bd = 1e9; for (let c = G.field0; c < G.inst.length; c++) { const o = OI + c * IS; if (S[o] !== 1) continue; const g = hyp(S[o + 2] - S[e + X], S[o + 3] - S[e + Z]); if (g < bd) { bd = g; k = c; } } S[e + U3] = k + 1; } const o = OI + k * IS; if (k < 0 || S[o] !== 1 || n > 210) { rest(G, S, e, T, f); return; }
        const ix = S[o + 2] - S[e + X], iz = S[o + 3] - S[e + Z]; turnTo(S, e, angOf(ix, iz), 200); run(S, e, S[e + DIR], 7.2); if (hyp(ix, iz) < 1) { S[o] = 0; S[o + 1] = T.itemHP; S[o + 2] = 0; S[o + 3] = 0; S[o + 4] = 0; S[e + U8] = k + 1; next(S, e, 6); if (ev) ev.push({ k: 'bget', f, t: i, id: G.inst[k].id, inst: k }); }
      } else if (act === 6) { halt(S, e); turnTo(S, e, dir, 60); if (n >= 30) { S[e + U0] = 5; next(S, e, S[e + U8] ? 5 : 1); if (ev) ev.push({ k: 'tell', f, t: i, m: 5, id: T.id }); } } else if (act === 5) {
        const k = S[e + U8] - 1; if (k < 0) { rest(G, S, e, T, f); return; } const g = groupOf(G.inst[k].def.type), m = g === 1 ? T.wind : g === 2 ? T.burst : T.smash, up = scale(m.up, p2); halt(S, e); if (n < up - 8) turnTo(S, e, dir, 60);
        if (g === 1) { if (n >= up && n < up + m.on) sector(G, S, i, m.reach, m.ang, m.dmg, m.push, 'body', -1, 'gust', T.id, null); if (n === up) boom(ev, f, i, S, e, 'wind', 1); } else if (g === 2) { for (const c of [0, 1]) if (n === up + c * m.gap) { for (let a = -2; a <= 2; a++) fireF(S, i, 1, a * 18 + (c ? 9 : 0), m.v, m.life, m.dmg, m.push, m.r); if (ev) ev.push({ k: 'ffire', f, a: i, id: T.id }); } } else { if (n >= up && n < up + 5) sector(G, S, i, m.reach, m.ang, m.dmg, m.push, 'arm', -1, 'slam', T.id, null); if (n === up) { boom(ev, f, i, S, e, 'slam', 1.4); const b = spawnB(S, BK.FOEZONE, i, T.id, S[e + X] + SIN[S[e + DIR]] * 1.4, 0, S[e + Z] + COS[S[e + DIR]] * 1.4, 0, 0, m.life, m.dmg2, 2, 0.4, -1); if (b >= 0) { S[b + 17] = 6; S[b + 15] = m.life; } } }
        if (n >= up + m.rec) rest(G, S, e, T, f);
      } else rest(G, S, e, T, f);
    },
    danger(G, S, b, T, act, n, dx, dz, d, off, p2, o) {
      const ux = dx / d, uz = dz / d, fx = SIN[S[b + DIR]], fz = COS[S[b + DIR]], along = dx * fx + dz * fz, perp = dx * fz - dz * fx, s = perp >= 0 ? 1 : -1;
      if (act === 2 && along > 0 && along < 12 && Math.abs(perp) < 1.9) { o[0] = fz * s; o[1] = -fx * s; o[3] = n > dashUp(T, S, b) - 10 && Math.abs(perp) < 1.1 ? 1 : 0; return true; }
      if (act === 1 && d < T.r + T.punch.reach + 0.8 && n < T.punch.up + 20) { o[0] = ux; o[1] = uz; return true; }
      if (act === 5 && n < 40) { const g = S[b + U8] ? groupOf(G.inst[S[b + U8] - 1].def.type) : 3; if (g === 1 && d < 8 && Math.abs(off) < 620) { o[0] = fz * s + ux * 0.3; o[1] = -fx * s + uz * 0.3; return true; } if (g === 3 && d < 4.4) { o[0] = ux; o[1] = uz; return true; } } return false;
    },
  },
  // 1=行進ふみつけ 2=サーベル回し 3=コルクの大砲 4=とつげき 5=ネジを巻き直す
  general: {
    pick(G, S, e, T, gap) { W[1] = gap < 6 ? 3 : 1.4; W[2] = gap < 2.6 ? 3.4 : gap < 4 ? 1.5 : 0; W[3] = S[e + U5] > 0 ? (gap > 3 ? 3.6 : 2) : 0; W[4] = gap > 2.5 ? 2.6 : 0.6; },
    act(G, S, e, i, T, act, n, q, dir, gap, p2, f, ev) {
      const ed = hyp(S[e + X], S[e + Z]) > S[H.R] - T.r - 0.6 && S[e + X] * SIN[S[e + DIR]] + S[e + Z] * COS[S[e + DIR]] > 0;
      if (act === 1) { // 4歩ふみつけながら前へ。最後の1歩は、輪が広がる
        const m = T.march, up = scale(m.up, p2), c = Math.floor((n - up) / m.gap), g = n - up - c * m.gap; if (n < up) { halt(S, e); turnTo(S, e, dir, 30); } else if (c < m.n) {
          if (g < 14) { turnTo(S, e, dir, 16); if (ed) halt(S, e); else rush(S, e, m.v * (p2 ? 1.15 : 1)); } else { S[e + VX] *= 0.5; S[e + VZ] *= 0.5; }
          if (g === 0) S[e + HM] = 0; if (g === 14) { boom(ev, f, i, S, e, 'step', 0.5); if (c === m.n - 1) { const b = spawnB(S, BK.FOEZONE, i, T.id, S[e + X], 0, S[e + Z], 0, 0, m.life, m.dmg2, 2, 0.4, -1); if (b >= 0) { S[b + 17] = 6; S[b + 15] = m.life; } } }
          if (g >= 14 && g < 18) sector(G, S, i, m.reach, 180, m.dmg, m.push, 'legs', -1, 'slam', T.id, { low: true });
        } else halt(S, e); if (n >= up + m.gap * m.n + m.rec) rest(G, S, e, T, f);
      } else if (act === 2) { // まわり全部をなぎ払う。ジャンプか、はなれてよける。後半は2回
        const m = T.saber, up = scale(m.up, p2), k = S[e + U4] > 0 ? 1 : 0.6, N = p2 ? 2 : 1; halt(S, e); if (n < up - 12) turnTo(S, e, dir, 30);
        for (let c = 0; c < N; c++) { const s = up + c * m.gap; if (n === s) { S[e + HM] = 0; boom(ev, f, i, S, e, 'saber', 0); } if (n >= s && n < s + m.on) sector(G, S, i, m.reach * k, 180, m.dmg * k, m.push, 'body', -1, 'saber', T.id, { low: true }); } if (n >= up + (N - 1) * m.gap + m.rec) rest(G, S, e, T, f);
      } else if (act === 3) { const m = T.cork, up = scale(m.up, p2), c = (n - up) / m.gap; halt(S, e); if (n < up + m.gap * (m.n - 1) && (n < up - 8 || (n - up + m.gap) % m.gap < m.gap - 7)) turnTo(S, e, dir, 34); if (c >= 0 && c < m.n && c === Math.floor(c)) { for (const g of p2 ? [-16, 0, 16] : [0]) fireF(S, i, 1, g, m.v, m.life, m.dmg, m.push, m.r); if (ev) ev.push({ k: 'ffire', f, a: i, id: T.id }); } if (n >= up + m.gap * m.n + m.rec) rest(G, S, e, T, f);
      } else if (act === 4) { const m = T.rush, up = scale(m.up, p2); if (n < up) { halt(S, e); if (n < up - 8) turnTo(S, e, dir, 40); } else if (n < up + m.on) { rush(S, e, m.v * (p2 ? 1.12 : 1)); if (ed) { S[e + VX] = 0; S[e + VZ] = 0; } sector(G, S, i, m.reach, m.ang, m.dmg, m.push, 'body', -1, 'rush', T.id, null); } else halt(S, e); if (n >= up + m.on + m.rec) rest(G, S, e, T, f);
      } else { halt(S, e); if (n >= T.neji.wind) { S[e + U8] = T.neji.max; rest(G, S, e, T, f); } }
    },
    danger(G, S, b, T, act, n, dx, dz, d, off, p2, o) {
      const ux = dx / d, uz = dz / d, fx = SIN[S[b + DIR]], fz = COS[S[b + DIR]], along = dx * fx + dz * fz, perp = dx * fz - dz * fx, s = perp >= 0 ? 1 : -1;
      if (act === 4 && along > -1 && along < 11 && Math.abs(perp) < 2.4) { const up = scale(T.rush.up, p2); if (n > up + T.rush.on) return false; o[0] = fz * s; o[1] = -fx * s; o[3] = n > up - 6 ? 1 : 0; return true; }
      if (act === 2 && d < T.r + T.saber.reach + 1.1) { const up = scale(T.saber.up, p2), g = p2 && n > up + 10 ? n - T.saber.gap : n; if (g > up + 8) return false; o[0] = ux; o[1] = uz; o[3] = n < up - 6 ? 1 : 0; if (g > up - 10 && d < T.r + T.saber.reach + 0.7) o[2] = 1; return true; }
      if (act === 1 && d < T.r + 3.2) { const up = scale(T.march.up, p2); if (n > up + T.march.gap * T.march.n) return false; o[0] = fz * s * 0.9 + ux * 0.6; o[1] = -fx * s * 0.9 + uz * 0.6; return true; }
      if (act === 3 && along > 0 && Math.abs(perp) < 1.6 && n < scale(T.cork.up, p2) + T.cork.gap * T.cork.n) { o[0] = fz * s; o[1] = -fx * s; return true; } return false;
    },
  },
  // 1=曲（光った鍵盤から音波） 2=ふたをバタン 3=ペダルの輪 4=音符 5=すべって体当たり。鍵盤は、はば2mが左右に14本
  piano: {
    pick(G, S, e, T, gap) { W[1] = 3.2; W[2] = gap < 2.3 ? 3.6 : 0; W[3] = gap < 6 ? 2.2 : 1; W[4] = S[e + U4] > 0 || S[e + U5] > 0 ? (gap > 2.5 ? 2.8 : 1.4) : 0; W[5] = gap > 2.5 ? 2.2 : 0.5; },
    act(G, S, e, i, T, act, n, q, dir, gap, p2, f, ev) {
      if (act !== 5) halt(S, e);
      if (act === 1) { // U3=ひき方（1=ねらって1つずつ 2=左のはしから 3=右のはしから）。メトロノームがこわれると、曲がおそくなる
        const m = T.song, up = scale(m.up, p2), slow = S[e + U6] > 0 ? 1 : 1.35; if (n < up) { turnTo(S, e, dir, 20); if (n === 1) S[e + U3] = 1 + Math.floor(rnd(G.seed, f, i, 75) * 3); return; }
        const aim = S[e + U3] === 1, gp = Math.round((aim ? scale(m.gap, p2) : 8) * slow), N = aim ? m.n + (p2 ? 2 : 0) : p2 ? 7 : 14, c = (n - up) / gp; if (c < N && c === Math.floor(c)) {
          let k = c, k2 = p2 ? 13 - c : -1; if (aim) { const w = OE + nthMan(G, S, S[e + TGT] + c) * ES; k = clamp(Math.floor((S[w + X] + S[w + VX] * 0.4) / 2 + 7), 0, 13); k2 = p2 ? (k + (rnd(G.seed, f, i, 76) < 0.5 ? 2 : 12)) % 14 : -1; } else if (S[e + U3] === 3) k = 13 - c;
          for (const l of [k, k2]) if (l >= 0) dropF(G, S, i, 8, l * 2 - 13, 0, m.fall, m.dmg, m.push, m.w); if (ev) ev.push({ k: 'ffire', f, a: i, id: T.id, i: k, song: 1 });
        }
        if (n >= up + gp * (N - 1) + m.fall + m.rec) { S[e + U3] = m.open; next(S, e, BA.DOWN); if (ev) ev.push({ k: 'chance', f, t: i, id: T.id }); }
      } else if (act === 2) { const m = T.lid, up = scale(m.up, p2); if (n < up - 10) turnTo(S, e, dir, 28); if (n === up) boom(ev, f, i, S, e, 'slam', T.r + 1.1); if (n >= up && n < up + 5) sector(G, S, i, m.reach, m.ang, m.dmg, m.push, 'head', -1, 'slam', T.id, null); if (n >= up + m.rec) rest(G, S, e, T, f);
      } else if (act === 3) { const m = T.pedal, up = scale(m.up, p2), N = m.n + (p2 ? 1 : 0), c = (n - up) / m.gap; if (c >= 0 && c < N && c === Math.floor(c)) { ringF(S, i, m.life, m.dmg, m.push); boom(ev, f, i, S, e, 'pedal', 0); } if (n >= up + m.gap * (N - 1) + m.rec) rest(G, S, e, T, f);
      } else if (act === 4) { // 音符。しょく台が1本こわれると、そちら側へは飛んでこない
        const m = T.notes, up = scale(m.up, p2), c = (n - up) / m.gap; if (n < up + m.gap * (m.n - 1)) turnTo(S, e, dir, 22); if (c >= 0 && c < m.n && c === Math.floor(c)) { for (let g = -2; g <= 2; g++) if ((g > -1 || S[e + U4] > 0) && (g < 1 || S[e + U5] > 0) && (p2 || c & 1 || g % 2 === 0)) fireF(S, i, 1, g * 17, m.v, m.life, m.dmg, m.push, m.r); if (ev) ev.push({ k: 'ffire', f, a: i, id: T.id, i: c }); } if (n >= up + m.gap * m.n + m.rec) rest(G, S, e, T, f);
      } else {
        const m = T.slide, up = scale(m.up, p2), ed = hyp(S[e + X], S[e + Z]) > S[H.R] - T.r - 0.6 && S[e + X] * SIN[S[e + DIR]] + S[e + Z] * COS[S[e + DIR]] > 0;
        if (n < up) { halt(S, e); if (n < up - 8) turnTo(S, e, dir, 40); } else if (n < up + m.on) { rush(S, e, m.v * (p2 ? 1.12 : 1)); if (ed) { S[e + VX] = 0; S[e + VZ] = 0; } sector(G, S, i, m.reach, m.ang, m.dmg, m.push, 'body', -1, 'rush', T.id, null); } else halt(S, e); if (n >= up + m.on + m.rec) rest(G, S, e, T, f);
      }
    },
    danger(G, S, b, T, act, n, dx, dz, d, off, p2, o) {
      const ux = dx / d, uz = dz / d, fx = SIN[S[b + DIR]], fz = COS[S[b + DIR]], along = dx * fx + dz * fz, perp = dx * fz - dz * fx, s = perp >= 0 ? 1 : -1;
      if (act === 5 && along > -1 && along < 11 && Math.abs(perp) < 2.5) { const up = scale(T.slide.up, p2); if (n > up + T.slide.on) return false; o[0] = fz * s; o[1] = -fx * s; o[3] = n > up - 6 ? 1 : 0; return true; }
      if (act === 2 && d < T.r + T.lid.reach + 0.9 && n < scale(T.lid.up, p2) + 6) { o[0] = ux + fz * s * 0.8; o[1] = uz - fx * s * 0.8; o[3] = n > scale(T.lid.up, p2) - 16 ? 1 : 0; return true; }
      return false;
    },
  },
  // 1=大太刀のなぎ払い 2=弓の連射 3=床の畳が、手前から順番にはね上がる 4=とびかかり切り 5=畳を立て直す 6=回転切り（後半だけ。後で目を回す）
  musha: {
    pick(G, S, e, T, gap, p2) { W[1] = gap < 2.8 ? 4 : 0.6; W[2] = S[e + U5] > 0 ? (gap > 3 ? 3 : 1.2) : 0; W[3] = gap < 8 ? 3 : 1.5; W[4] = gap > 2.2 ? 2.8 : 0.8; W[6] = p2 ? (gap < 5 ? 2.6 : 1.2) : 0; },
    act(G, S, e, i, T, act, n, q, dir, gap, p2, f, ev) {
      const ed = hyp(S[e + X], S[e + Z]) > S[H.R] - T.r - 0.6 && S[e + X] * SIN[S[e + DIR]] + S[e + Z] * COS[S[e + DIR]] > 0, k = S[e + U4] > 0 ? 1 : 0.65; // 刀の腕がこわれると、短くて弱い
      if (act === 1) { const m = T.sweep, up = scale(m.up, p2); halt(S, e); if (n < up - 10) turnTo(S, e, dir, 26); if (n === up) boom(ev, f, i, S, e, 'sweep', 0.8); if (n >= up && n < up + m.on) sector(G, S, i, m.reach * k, m.ang, m.dmg * k, m.push, 'body', -1, 'sweep', T.id, null); if (n >= up + m.rec) rest(G, S, e, T, f);
      } else if (act === 2) { const m = T.bow, up = scale(m.up, p2), c = (n - up) / m.gap; halt(S, e); if (n < up + m.gap * (m.n - 1) && (n < up - 6 || (n - up + m.gap) % m.gap < m.gap - 6)) turnTo(S, e, dir, 34); if (c >= 0 && c < m.n && c === Math.floor(c)) { for (const g of p2 ? [-14, 0, 14] : [0]) fireF(S, i, 1, g, m.v, m.life, m.dmg, m.push, m.r); if (ev) ev.push({ k: 'ffire', f, a: i, id: T.id, i: c }); } if (n >= up + m.gap * (m.n - 1) + m.rec) rest(G, S, e, T, f);
      } else if (act === 3) { const m = T.flip, up = scale(m.up, p2); halt(S, e); if (n < up - 10) turnTo(S, e, dir, 30); if (n === up) { boom(ev, f, i, S, e, 'flip', 1.2); for (const g of p2 ? [-30, 0, 30] : [0]) { const a = (S[e + DIR] + Math.round(g * DEG) + 4096) & 4095; for (let c = 0; c < m.n; c++) { const l = T.r + 0.9 + c * m.step, x = S[e + X] + SIN[a] * l, z = S[e + Z] + COS[a] * l; if (hyp(x, z) < S[H.R] - 0.4) dropF(G, S, i, 9, x, z, m.fall + c * m.gap, m.dmg, m.push, m.w, a >> 4); } } } if (n >= up + m.rec) rest(G, S, e, T, f);
      } else if (act === 4) { // U3=飛ぶきょり（10倍）。落ちる所には、印が出る
        const m = T.leap, up = scale(m.up, p2); if (n < up) { halt(S, e); if (n < up - 4) turnTo(S, e, dir, 50); if (n === up - 1) S[e + U3] = Math.round(clamp(hyp(S[q + X] - S[e + X], S[q + Z] - S[e + Z]) - 0.6, 1, m.far) * 10); } else if (n < up + m.air) { rush(S, e, (S[e + U3] / 10 / m.air) * TPS); if (ed) { S[e + VX] = 0; S[e + VZ] = 0; } } else { S[e + VX] *= 0.4; S[e + VZ] *= 0.4; if (n === up + m.air) { S[e + HM] = 0; boom(ev, f, i, S, e, 'land', 0); if (p2) ringF(S, i, m.life, m.dmg2, 2); } if (n < up + m.air + 4) sector(G, S, i, m.reach * k, 180, m.dmg * k, m.push, 'head', -1, 'slam', T.id, null); if (n >= up + m.air + m.rec) rest(G, S, e, T, f); }
      } else if (act === 6) { const m = T.spin, up = scale(m.up, p2); if (n < up) { halt(S, e); if (n < up - 8) turnTo(S, e, dir, 30); } else if (n < up + m.on) { turnTo(S, e, dir, m.turn); rush(S, e, m.v); if (ed) { S[e + VX] = 0; S[e + VZ] = 0; } if ((n - up) % m.every === 0) { S[e + HM] = 0; boom(ev, f, i, S, e, 'spin', 0); } sector(G, S, i, m.reach * k, 180, m.dmg * k, m.push, 'body', -1, 'sweep', T.id, null); } else { S[e + U3] = m.open; next(S, e, BA.DOWN); if (ev) ev.push({ k: 'chance', f, t: i, id: T.id, spin: 1 }); }
      } else { halt(S, e); if (n >= T.wall.mend) { S[e + U8] = wallMax(G, T); rest(G, S, e, T, f); } }
    },
    danger(G, S, b, T, act, n, dx, dz, d, off, p2, o) {
      const ux = dx / d, uz = dz / d, fx = SIN[S[b + DIR]], fz = COS[S[b + DIR]], along = dx * fx + dz * fz, perp = dx * fz - dz * fx, s = perp >= 0 ? 1 : -1;
      if (act === 1 && d < T.r + T.sweep.reach + 0.9 && Math.abs(off) < 1450) { const up = scale(T.sweep.up, p2); if (n > up + 6) return false; if (Math.abs(off) > 900) { o[0] = -fx + ux * 0.3; o[1] = -fz + uz * 0.3; } else { o[0] = ux; o[1] = uz; } o[3] = n > up - 14 ? 1 : 0; return true; }
      if (act === 2 && along > 0 && Math.abs(perp) < 1.5 && n < scale(T.bow.up, p2) + T.bow.gap * T.bow.n) { o[0] = fz * s; o[1] = -fx * s; return true; }
      if (act === 3 && along > 0 && along < 12 && Math.abs(perp) < 1.7 && n < scale(T.flip.up, p2) + 50) { o[0] = fz * s; o[1] = -fx * s; o[3] = n > scale(T.flip.up, p2) && Math.abs(perp) < 0.9 ? 1 : 0; return true; }
      if (act === 4) { const up = scale(T.leap.up, p2), l = n >= up - 1 ? S[b + U3] / 10 * Math.max(0, 1 - Math.max(0, n - up) / T.leap.air) : 0; if (n > up + T.leap.air + 2 || n < up - 1) return false; const lx = dx - fx * l, lz = dz - fz * l, ld = hyp(lx, lz) || 0.01; if (ld > T.r + T.leap.reach + 0.9) return false; o[0] = lx / ld; o[1] = lz / ld; o[3] = n > up + T.leap.air - 14 ? 1 : 0; return true; }
      if (act === 6 && d < T.r + T.spin.reach + 1.8 && n < scale(T.spin.up, p2) + T.spin.on) { o[0] = ux + fz * s * 0.4; o[1] = uz - fx * s * 0.4; o[3] = d < T.r + T.spin.reach + 0.8 ? 1 : 0; return true; }
      return false;
    },
  },
  // 1=回りながら体当たり 2=木馬とばし 3=オルガンの輪 4=逆回りで木馬がとび出す（後半だけ。後で止まる） 5=発車のベル（木馬がもどって、また回りだす） 7=屋根の電球が落ちてくる
  merry: {
    pick(G, S, e, T, gap, p2) { W[1] = gap < 4 ? 3.2 : 2; W[2] = gap > 1.5 ? 3 : 1.6; W[3] = gap < 5 ? 2.8 : 1.4; W[4] = p2 ? 2.4 : 0; W[7] = 2.4; },
    act(G, S, e, i, T, act, n, q, dir, gap, p2, f, ev) {
      if (act !== 1) halt(S, e);
      if (act === 1) { const m = T.whirl, up = scale(m.up, p2); if (n < up) { halt(S, e); turnTo(S, e, dir, 40); } else if (n < up + m.on) { turnTo(S, e, dir, m.turn); rush(S, e, m.v * (p2 ? 1.12 : 1) * (S[e + U7] > 0 ? 1 : 0.72)); if (hyp(S[e + X], S[e + Z]) > S[H.R] - T.r - 0.6 && S[e + X] * S[e + VX] + S[e + Z] * S[e + VZ] > 0) { S[e + VX] = 0; S[e + VZ] = 0; } if ((n - up) % m.every === 0) { S[e + HM] = 0; boom(ev, f, i, S, e, 'whirl', 0); } sector(G, S, i, m.reach, 180, m.dmg, m.push, 'body', -1, 'whirl', T.id, { low: true }); } else halt(S, e); if (n >= up + m.on + m.rec) rest(G, S, e, T, f);
      } else if (act === 2) { const m = T.horse, up = scale(m.up, p2), N = horsesOf(G, T, S, e) + (p2 ? 1 : 0), c = (n - up) / m.gap; if (c >= 0 && c < N && c === Math.floor(c)) { const t = nthMan(G, S, S[e + TGT] + c), w = t >= 0 ? lure(S, e, t) : q; S[e + DIR] = angOf(S[w + X] + S[w + VX] * 0.25 - S[e + X], S[w + Z] + S[w + VZ] * 0.25 - S[e + Z]); for (const g of p2 ? [-9, 9] : [0]) fireF(S, i, 11, g, m.v, m.life, m.dmg, m.push, m.r); if (ev) ev.push({ k: 'ffire', f, a: i, id: T.id, i: c }); } if (n >= up + m.gap * (N - 1) + m.rec) rest(G, S, e, T, f);
      } else if (act === 3) { const m = T.music, up = scale(m.up, p2), N = m.n + (p2 ? 1 : 0), c = (n - up) / m.gap; if (c >= 0 && c < N && c === Math.floor(c)) { ringF(S, i, m.life, m.dmg, m.push); boom(ev, f, i, S, e, 'music', 0); } if (n >= up + m.gap * (N - 1) + m.rec) rest(G, S, e, T, f);
      } else if (act === 4) { const m = T.flee, up = scale(m.up, p2), c = (n - up) / m.gap; if (c >= 0 && c < m.n && c === Math.floor(c)) { for (const g of [0, 180]) fireF(S, i, 11, -c * m.step + g, m.v, m.life, m.dmg, m.push, T.horse.r); if (ev) ev.push({ k: 'ffire', f, a: i, id: T.id, i: c }); } if (n >= up + m.gap * m.n) { S[e + U3] = m.open; next(S, e, BA.DOWN); if (ev) ev.push({ k: 'chance', f, t: i, id: T.id, spin: 1 }); }
      } else if (act === 7) { const m = T.bulb, up = scale(m.up, p2), N = S[e + U6] > 0 ? m.n + (p2 ? 2 : 0) : 3, c = (n - up) / m.gap; if (c >= 0 && c < N && c === Math.floor(c)) { const w = OE + nthMan(G, S, S[e + TGT] + c) * ES, a = (rnd(G.seed, f, i, 74) * TURN) | 0, r = c % 2 ? 1.5 : 0; dropF(G, S, i, 2, S[w + X] + S[w + VX] * 0.4 + SIN[a] * r, S[w + Z] + S[w + VZ] * 0.4 + COS[a] * r, m.fall, m.dmg, m.push, m.r); if (ev) ev.push({ k: 'ffire', f, a: i, id: T.id }); } if (n >= up + m.gap * N + m.rec) rest(G, S, e, T, f);
      } else { if (n === T.wall.mend - 40) boom(ev, f, i, S, e, 'start', 0); if (n >= T.wall.mend) { if (S[e + U8] <= 0) S[e + U8] = wallMax(G, T); rest(G, S, e, T, f); } }
    },
    danger(G, S, b, T, act, n, dx, dz, d, off, p2, o) {
      const ux = dx / d, uz = dz / d, fx = SIN[S[b + DIR]], fz = COS[S[b + DIR]], along = dx * fx + dz * fz, perp = dx * fz - dz * fx, s = perp >= 0 ? 1 : -1;
      if (act === 1 && d < T.r + 3.4 && n < scale(T.whirl.up, p2) + T.whirl.on) { o[0] = ux + fz * s * 0.7; o[1] = uz - fx * s * 0.7; o[3] = d < T.r + 1.5 && n > 24 ? 1 : 0; return true; }
      if (act === 2 && along > 0 && Math.abs(perp) < 1.6 && n < scale(T.horse.up, p2) + T.horse.gap * 4) { o[0] = fz * s; o[1] = -fx * s; return true; }
      if (act === 5 && d < T.r + 0.9 && n > T.wall.mend - 58) { o[0] = ux; o[1] = uz; o[3] = 1; return true; } // また回りだす前に、台からおりる
      return false;
    },
  },
  // 1=宇宙ゴミを落とす 2=ためた光を、まっすぐ撃つ 3=電波の輪 4=燃えながら突っこむ（後半だけ。後で止まる） 5=また うき上がる 7=ボルトの雨
  sat: {
    pick(G, S, e, T, gap, p2) { W[1] = junkN >= 2 ? 0.7 : junkN ? 3 : 9; W[2] = 2.6; W[3] = gap < 7 ? 2.4 : 1.2; W[4] = p2 ? 2.8 : 0; W[7] = 1.8; },
    act(G, S, e, i, T, act, n, q, dir, gap, p2, f, ev) {
      if (act !== 4) halt(S, e);
      if (act === 1) { const m = T.junk, up = scale(m.up, p2), N = m.n + (p2 ? 1 : 0) + (G.n > 3 ? 1 : 0), c = (n - up) / m.gap; turnTo(S, e, dir, 12); if (c >= 0 && c < N && c === Math.floor(c) && junkN < 7) { const w = OE + nthMan(G, S, S[e + TGT] + c) * ES, a = (rnd(G.seed, f, i, 74) * TURN) | 0, r = c % 2 ? 2.6 : 0.4; dropF(G, S, i, 13, S[w + X] + S[w + VX] * 0.3 + SIN[a] * r, S[w + Z] + S[w + VZ] * 0.3 + COS[a] * r, m.fall, m.dmg, m.push, m.r, (rnd(G.seed, f, i, 75) * 3) | 0); if (ev) ev.push({ k: 'ffire', f, a: i, id: T.id, i: c }); } if (n >= up + m.gap * (N - 1) + m.rec) rest(G, S, e, T, f);
      } else if (act === 2) { const m = T.ray, up = scale(m.up, p2), lk = up - m.lock; if (n < lk) turnTo(S, e, dir, 34); // パネルが1枚こわれるごとに、光が細くなる。後半は2本
        if (n === lk) { const w = Math.round(m.w * (S[e + U4] > 0 ? 1 : 0.72) * (S[e + U5] > 0 ? 1 : 0.72) * 100) / 100; for (const g of p2 ? [-20, 20] : [0]) { const a = (S[e + DIR] + Math.round(g * DEG) + 4096) & 4080, b = spawnB(S, BK.FOELOB, i, T.id, S[e + X] + SIN[a] * m.l, 0, S[e + Z] + COS[a] * m.l, 0, 0, m.lock, m.dmg, m.push, w, -1); if (b >= 0) { S[b + 17] = 14; S[b + 14] = a >> 4; S[b + 15] = m.lock; } } if (ev) ev.push({ k: 'ffire', f, a: i, id: T.id, ray: 1 }); } if (n >= up + m.rec) rest(G, S, e, T, f);
      } else if (act === 3) { const m = T.wave, up = scale(m.up, p2), k = S[e + U6] > 0, N = m.n + (p2 ? 1 : 0) - (k ? 0 : 1), c = (n - up) / m.gap; if (c >= 0 && c < N && c === Math.floor(c)) { ringF(S, i, m.life, m.dmg, m.push, k); boom(ev, f, i, S, e, 'wave', 0); } if (n >= up + m.gap * (N - 1) + m.rec) rest(G, S, e, T, f); // アンテナがこわれると、輪が1つへって、混線もしない
      } else if (act === 4) {
        const m = T.dive, up = scale(m.up, p2), u = (n - up) / m.air; if (n < up) { halt(S, e); turnTo(S, e, dir, 40); S[e + Y] = q10(S[e + Y] + clamp(m.high - S[e + Y], -0.06, 0.06)); return; }
        if (n === up) { let x = S[q + X] + S[q + VX] * 0.35, z = S[q + Z] + S[q + VZ] * 0.35; const R = S[H.R] - T.r - 0.4, l = hyp(x, z); if (l > R) { x *= R / l; z *= R / l; } S[e + VX] = ((x - S[e + X]) / m.air) * TPS; S[e + VZ] = ((z - S[e + Z]) / m.air) * TPS; dropF(G, S, i, 12, x, z, m.air, 0, 0, m.r); if (ev) ev.push({ k: 'ffire', f, a: i, id: T.id, dive: 1 }); }
        if (u < 1) { S[e + Y] = q10(m.high * (1 - u * u)); return; } S[e + Y] = 0; S[e + VX] = 0; S[e + VZ] = 0; S[e + HM] = 0; sector(G, S, i, m.r + 0.35 - T.r - B.radius, 180, m.dmg, m.push, 'head', -1, 'slam', T.id, null); ringF(S, i, m.life, m.dmg2, 2); boom(ev, f, i, S, e, 'land', 0); S[e + U3] = m.open; S[e + U8] = junkNeed(G, T); next(S, e, BA.DOWN); if (ev) ev.push({ k: 'chance', f, t: i, id: T.id, dive: 1 });
      } else if (act === 7) { const m = T.bolt, up = scale(m.up, p2), N = m.n + (p2 ? 2 : 0), c = (n - up) / m.gap; if (c >= 0 && c < N && c === Math.floor(c)) { const w = OE + nthMan(G, S, S[e + TGT] + c) * ES, a = (rnd(G.seed, f, i, 74) * TURN) | 0, r = c % 3 ? 1.8 : 0; dropF(G, S, i, 2, S[w + X] + S[w + VX] * 0.4 + SIN[a] * r, S[w + Z] + S[w + VZ] * 0.4 + COS[a] * r, m.fall, m.dmg, m.push, m.r); if (ev) ev.push({ k: 'ffire', f, a: i, id: T.id }); } if (n >= up + m.gap * N + m.rec) rest(G, S, e, T, f);
      } else { const m = T.hover; if (n === 1) boom(ev, f, i, S, e, 'rise', 0); if (n === 20) { S[e + HM] = 0; sector(G, S, i, 1.1, 180, 8, 3.4, 'body', -1, 'touch', T.id, null); } if (n > 20) S[e + Y] = q10(Math.min(m.y, S[e + Y] + m.y / (m.rise - 22))); if (n >= m.rise) { S[e + Y] = q10(m.y); S[e + U8] = junkNeed(G, T); rest(G, S, e, T, f); } }
    },
    danger(G, S, b, T, act, n, dx, dz, d, off, p2, o) { if (act === 5 && d < T.r + 1.8 && n < 24) { o[0] = dx / d; o[1] = dz / d; o[3] = n > 6 ? 1 : 0; return true; } return false; }, // うき上がる前に、はなれる（ほかの技は、床の印を見てよける）
  },
  // 1=足のムチ（床の帯） 2=ささっているコンセントから、電気の玉 3=足を回してなぐる 4=大放電の輪 5=コードをさし直す 7=電気の水たまり（後半だけ）
  tako: {
    pick(G, S, e, T, gap, p2) { W[1] = 3; W[2] = S[e + U8] >= 3 ? 2.8 : 0.8; W[3] = gap < 2.8 ? 4 : 0; W[4] = gap < 6 ? 2.4 : 1.4; W[7] = p2 ? 2.8 : 0; },
    act(G, S, e, i, T, act, n, q, dir, gap, p2, f, ev) {
      halt(S, e); const P = S[e + U8];
      if (act === 1) { const m = T.whip, up = scale(m.up, p2), lk = up - m.lock, N = Math.max(1, m.n + (p2 ? 1 : 0) - (P <= 4 ? 1 : 0) - (P <= 1 ? 1 : 0)), c = (n - lk) / m.gap; if (n < lk) turnTo(S, e, dir, 34);
        if (c >= 0 && c < N && c === Math.floor(c)) { const w = OE + nthMan(G, S, S[e + TGT] + c) * ES, a = angOf(S[w + X] + S[w + VX] * 0.25 - S[e + X], S[w + Z] + S[w + VZ] * 0.25 - S[e + Z]) & 4080, k = c % 2 ? (S[e + U5] > 0 ? 1 : 0.75) : S[e + U4] > 0 ? 1 : 0.75, b = spawnB(S, BK.FOELOB, i, T.id, S[e + X] + SIN[a] * (m.l + 0.8), 0, S[e + Z] + COS[a] * (m.l + 0.8), 0, 0, m.lock, m.dmg * k, m.push, m.w, -1); if (b >= 0) { S[b + 17] = 15; S[b + 14] = a >> 4; S[b + 15] = m.lock; } if (ev) ev.push({ k: 'ffire', f, a: i, id: T.id, i: c, dir: a }); }
        if (n >= up + m.gap * (N - 1) + m.rec) rest(G, S, e, T, f);
      } else if (act === 2) { const m = T.spark, up = scale(m.up, p2), c = (n - up) / m.gap; turnTo(S, e, dir, 20);
        if (c >= 0 && c < T.plug.n && c === Math.floor(c)) for (let j = 0; j < MAXB; j++) { const b = OB + j * BS; if (S[b] !== BK.PLUG || S[b + 14] || S[b + 17] !== (c * 3) % T.plug.n) continue; const w = OE + nthMan(G, S, S[e + TGT] + c) * ES, dx = S[w + X] + S[w + VX] * 0.3 - S[b + 3], dz = S[w + Z] + S[w + VZ] * 0.3 - S[b + 5], l = hyp(dx, dz) || 1, g = spawnB(S, BK.FOE, i, T.id, S[b + 3] + (dx / l) * 0.7, 0.7, S[b + 5] + (dz / l) * 0.7, (dx / l) * m.v, (dz / l) * m.v, m.life, m.dmg, m.push, m.r, -1); if (g >= 0) S[g + 17] = 1; if (ev) ev.push({ k: 'ffire', f, a: i, id: T.id, plug: S[b + 17], x: S[b + 3], z: S[b + 5] }); break; }
        if (n >= up + m.gap * (T.plug.n - 1) + m.rec) rest(G, S, e, T, f);
      } else if (act === 3) { const m = T.spin, up = scale(m.up, p2), k = P > 4 ? 1 : 0.75; if (n >= up && n < up + m.on) { S[e + DIR] = (S[e + DIR] + 190) & 4095; if ((n - up) % m.every === 0) { S[e + HM] = 0; boom(ev, f, i, S, e, 'spin', 0); } sector(G, S, i, m.reach * k, 180, m.dmg, m.push, 'body', -1, 'spin', T.id, { low: true }); } if (n >= up + m.on + m.rec) rest(G, S, e, T, f);
      } else if (act === 4) { const m = T.wave, up = scale(m.up, p2), N = m.n + (p2 ? 1 : 0) - (S[e + U6] > 0 ? 0 : 1), c = (n - up) / m.gap; if (c >= 0 && c < N && c === Math.floor(c)) { ringF(S, i, m.life, m.dmg, m.push); boom(ev, f, i, S, e, 'wave', 0); } if (n >= up + m.gap * (N - 1) + m.rec) rest(G, S, e, T, f); // スイッチがこわれると、輪が1つへる
      } else if (act === 7) { const m = T.pool, up = scale(m.up, p2), c = (n - up) / m.gap; if (c >= 0 && c < m.n && c === Math.floor(c)) { const w = OE + nthMan(G, S, S[e + TGT] + c) * ES, a = (rnd(G.seed, f, i, 74) * TURN) | 0, r = c % 3 ? 2.6 : 0; dropF(G, S, i, 19, S[w + X] + S[w + VX] * 0.35 + SIN[a] * r, S[w + Z] + S[w + VZ] * 0.35 + COS[a] * r, m.fall, m.dmg, m.push, m.r); if (ev) ev.push({ k: 'ffire', f, a: i, id: T.id, pool: 1 }); } if (n >= up + m.gap * m.n + m.rec) rest(G, S, e, T, f);
      } else { const m = T.plug; if (n === 30) { S[e + U8] = m.n; for (let j = 0; j < MAXB; j++) { const b = OB + j * BS; if (S[b] !== BK.PLUG) continue; S[b + 13] = 0; S[b + 14] = 0; S[b + 9] = plugHP(G, T); if (ev) ev.push({ k: 'plugin', f, i: S[b + 17], x: S[b + 3], z: S[b + 5], all: 1 }); } S[e + HM] = 0; sector(G, S, i, 1.2, 180, 8, 3.4, 'body', -1, 'touch', T.id, null); boom(ev, f, i, S, e, 'start', 0); } if (n >= m.mend) rest(G, S, e, T, f); } // 電気が もどる時に、そばの人を はじく
    },
    danger(G, S, b, T, act, n, dx, dz, d, off, p2, o) {
      if (act === 3 && d < T.r + T.spin.reach + 1.2 && n < scale(T.spin.up, p2) + T.spin.on) { o[0] = dx / d; o[1] = dz / d; o[3] = n > 18 ? 1 : 0; return true; }
      if (act === 5 && d < T.r + 2 && n < 32) { o[0] = dx / d; o[1] = dz / d; o[3] = n > 14 ? 1 : 0; return true; } return false;
    },
  },
};
const plugHP = (G, T) => Math.round(T.plug.hp * (1 + 0.9 * (G.n - 1))); // コード1本ぬくのに要る強さ
export const plugXZ = (T, k) => { const a = 256 + k * 512; return [q10(SIN[a] * T.plug.R), q10(COS[a] * T.plug.R)]; }; // k本目のコンセントの場所（8方向）
const plugged = (S, q) => { const T = BOSS[S[q + KIND]]; return !!(T && T.plug) && S[q + U8] > 0 && S[q + ACT] !== BA.DOWN && S[q + ACT] !== 5; }; // コードがささっているか
export const junkNeed = (G, T) => T.hover.n + (G.n > 2 ? 1 : 0) + (G.n > 5 ? 1 : 0); // 迷子の人工衛星：宇宙ゴミを何回当てると落ちてくるか
// 前からの攻撃をふせぐ相手：からくり武者の畳、かわらガメの甲羅、メリーゴーランドの木馬（まわり全部）
export const horsesOf = (G, T, S, e) => clamp(Math.ceil((S[e + U8] / wallMax(G, T)) * T.wall.n - 0.001), 0, T.wall.n); // 残っている木馬
export const merryR = (T, a, n) => (a === BA.DOWN ? Math.max(T.r0, T.r - (T.r - T.r0) * (n / 16)) : a === 5 ? T.r0 + (T.r - T.r0) * clamp((n - T.wall.mend + 40) / 40, 0, 1) : T.r); // 体の大きさ：回っている間は台のふちまで。止まると、まん中の柱だけ（台に乗りこめる）
export const wallMax = (G, T) => Math.round(T.wall.hp * (1 + BOSS_PART * (G.n - 1)));
const wallUp = (T, S, q) => { const a = S[q + ACT]; return S[q + U8] > 0 && a !== 5 && a !== 6 && a < BA.HURT; };
export const shellUp = (T, S, q) => S[q + STUN] <= 0 && S[q + ACT] !== FA.REST; // 休んでいる時と、ひるんでいる時は、甲羅から出ている
const groupOf = (ty) => (ty === 'gust' || ty === 'ring' || ty === 'beam' || ty === 'magnet' || ty === 'hook' ? 1 : ty === 'shot' || ty === 'boomer' || ty === 'lob' ? 2 : 3);
export { groupOf };

// ---------- 敵の弾、落ちてくる物、床に残る物 ----------
const inCols = (G, x, z, r) => { if (G.cols) for (const c of G.cols) if (hyp(x - c[0], z - c[1]) < c[2] + r) return true; return false; };
function foeShot(G, S, b, f, ev) {
  const k = S[b], sub = S[b + 17], o = S[b + 1], eo = OE + o * ES, n0 = phn, x0 = S[b + 3], z0 = S[b + 5]; S[b + 8]--;
  if (k === BK.FOE) {
    if (sub === 4) { if (S[b + 14] > 0) { if (--S[b + 14] === 0) S[b + 12] = 0; } else { const dx = S[eo + X] - x0, dz = S[eo + Z] - z0, d = hyp(dx, dz), v = 15; if (d < 1.1 || !S[eo + LIVE]) { S[b] = 0; return; } S[b + 6] = qv((dx / d) * v); S[b + 7] = qv((dz / d) * v); } }
    S[b + 3] = q10(x0 + S[b + 6] * DT); S[b + 5] = q10(z0 + S[b + 7] * DT); if (S[b + 15]) S[b + 4] = q10(S[b + 4] + S[b + 15] * DT); const T = infoOf(S[b + 2]);
    if (sub === 16) { const hit = hitB(G, S, b, f, ev, 'body'), off = inCols(G, S[b + 3], S[b + 5], 0.4) || (G.wall && ((WO[0] = S[b + 3]), (WO[1] = S[b + 5]), G.wall(WO, 0.4))); if (hit || off || S[b + 8] <= 0) { S[b] = BK.FOEZONE; S[b + 4] = 0; S[b + 6] = 0; S[b + 7] = 0; S[b + 8] = 250; S[b + 9] = 0; S[b + 10] = 0; S[b + 12] = 0; S[b + 15] = 0; if (ev) ev.push({ k: 'thud', f, a: o, x: S[b + 3], y: 0.3, z: S[b + 5] }); } return; } // ヤドカリの から：当たっても、床にころがって残る
    if (hitB(G, S, b, f, ev, sub === 4 ? 'arm' : T.zone || 'body') && sub !== 4) { if (sub === 3) { for (let c = n0; c < phn; c++) { PH[c].pull = 1; PH[c].stun = T.hook.stun; } if (o >= MAXP) S[eo + U3] = 1; } S[b] = 0; return; }
    if (S[b + 8] <= 0 || (sub !== 4 && (inCols(G, S[b + 3], S[b + 5], 0.1) || (G.wall && ((WO[0] = S[b + 3]), (WO[1] = S[b + 5]), G.wall(WO, 0.1)))))) S[b] = 0;
  } else if (k === BK.FOELOB) {
    if (sub === 12) { if (S[b + 8] <= 0 || !S[eo + LIVE] || S[eo + ACT] !== 4) S[b] = 0; return; } // 自分が落ちてくる所の印だけ（敵の FA.HIT も、衛星の突っこみも 4）
    if (sub === 14 && (!S[eo + LIVE] || S[eo + ACT] !== 2)) { S[b] = 0; return; } // 衛星の太い光線：撃つ前に落とされたら、出ない
    if (sub >= 15 && sub <= 19 && (!S[eo + LIVE] || (sub === 15 ? S[eo + ACT] !== 1 : sub === 17 ? S[eo + ACT] !== FA.UP && S[eo + ACT] !== FA.HIT : sub === 18 && S[eo + ACT] !== FA.UP && S[eo + ACT] !== FA.HIT))) { S[b] = 0; return; } if (sub === 18) { if (S[b + 8] <= 0) S[b] = 0; return; } // とちゅうで止められたら、出ない。サメの印は、見えるだけ
    if (S[b + 8] > 0) return; const x = x0, z = z0;
    if (sub === 5 || sub === 14 || sub === 15) { const a = S[b + 14] * 16, m = lineOf(S, b, sub); for (let t = 0; t < G.n; t++) { const q = OE + t * ES; if (!S[q + LIVE] || S[q + Y] > 1.4 || S[q + Y] < -0.5) continue; const dx = S[q + X] - x, dz = S[q + Z] - z, al = dx * SIN[a] + dz * COS[a], pe = dx * COS[a] - dz * SIN[a]; if (Math.abs(al) > m.l + 0.35 || Math.abs(pe) > m.w + 0.35) continue; const h = addHit(); h.a = o; h.t = t; h.dmg = S[b + 9]; h.push = S[b + 10]; h.zone = sub === 14 ? 'body' : 'head'; h.type = sub === 14 ? 'ray' : sub === 15 ? 'whip' : 'fall'; h.id = S[b + 2]; const s = pe < 0 ? -1 : 1; h.kx = COS[a] * s; h.kz = -SIN[a] * s; h.ox = x; h.oz = z; } } else if (sub === 8) { // 光った鍵盤：たての帯ぜんぶから音波。ジャンプでもよけられる
      for (let t = 0; t < G.n; t++) { const q = OE + t * ES, dx = S[q + X] - x; if (!S[q + LIVE] || S[q + Y] > 0.55 || S[q + Y] < -0.5 || Math.abs(dx) > S[b + 11] + 0.15) continue; const h = addHit(); h.a = o; h.t = t; h.dmg = S[b + 9]; h.push = S[b + 10]; h.zone = 'legs'; h.type = 'song'; h.id = S[b + 2]; h.kx = dx < 0 ? -1 : 1; h.kz = 0; h.ox = x; h.oz = S[q + Z]; }
    } else if (sub === 9) { // 床の畳がはね上がる。上にいる人を、ボスから遠い方へはね飛ばす
      const a = S[b + 14] * 16, r = S[b + 11] + 0.25; for (let t = 0; t < G.n; t++) { const q = OE + t * ES, dx = S[q + X] - x, dz = S[q + Z] - z; if (!S[q + LIVE] || S[q + Y] > 0.7 || S[q + Y] < -0.5 || Math.abs(dx * SIN[a] + dz * COS[a]) > r || Math.abs(dx * COS[a] - dz * SIN[a]) > r) continue; const h = addHit(); h.a = o; h.t = t; h.dmg = S[b + 9]; h.push = S[b + 10]; h.zone = 'legs'; h.type = 'tatami'; h.id = S[b + 2]; h.kx = SIN[a]; h.kz = COS[a]; h.ox = x - SIN[a]; h.oz = z - COS[a]; }
    } else { blast(G, S, b, x, z, S[b + 11], S[b + 9], S[b + 10]); for (let c = n0; c < phn; c++) { PH[c].zone = sub === 7 || sub === 19 ? 'legs' : 'head'; PH[c].type = sub === 17 ? 'zap' : sub === 19 ? 'puddle' : 'fall'; } }
    if (ev) ev.push({ k: 'fall', f, x, z, r: S[b + 11], id: S[b + 2], sub, dir: S[b + 14] * 16, a: o });
    if (sub === 7) { const p = FOES[S[b + 2]].pool; S[b] = BK.FOEZONE; S[b + 8] = p[0]; S[b + 11] = p[1]; S[b + 9] = FOES[S[b + 2]].hot || 0; S[b + 10] = 0; S[b + 12] = 0; S[b + 14] = 0; S[b + 15] = 0; } else if (sub === 19) { const p = BOSS[S[b + 2]].pool; S[b] = BK.FOEZONE; S[b + 8] = p.time; S[b + 9] = p.hot; S[b + 10] = 0; S[b + 12] = 0; S[b + 14] = 0; S[b + 15] = 0; } else if (sub === 13) { S[b] = BK.JUNK; S[b + 8] = BOSS[S[b + 2]].junk.life * 30; S[b + 9] = 0; S[b + 10] = 0; S[b + 11] = JUNKR; S[b + 12] = 0; S[b + 13] = 0; S[b + 15] = 0; S[b + 16] = o; S[b + 17] = S[b + 14]; S[b + 14] = 0; } else S[b] = 0; // 宇宙ゴミは、落ちた後もころがっている
  } else {
    if (sub === 16) { if (f & 1) S[b + 8]++; if (!S[eo + LIVE] || S[b + 8] <= 0) S[b] = 0; return; } // ころがっている から：持ち主が ひろいに来る
    if ((sub === 7 || sub === 19) && S[b + 9] > 0) { if (S[b + 8] % 24 === 0) for (let t = 0; t < G.n; t++) { const q = OE + t * ES, dx = S[q + X] - x0, dz = S[q + Z] - z0, d = hyp(dx, dz); if (!S[q + LIVE] || S[q + Y] > 0.1 || S[q + INV] > 0 || d > S[b + 11] + 0.2) continue; const h = addHit(); h.a = o; h.t = t; h.dmg = S[b + 9]; h.push = 0; h.zone = 'legs'; h.type = sub === 19 ? 'puddle' : 'tea'; h.id = S[b + 2]; h.soft = true; h.kx = d > 0.1 ? dx / d : 0; h.kz = d > 0.1 ? dz / d : 1; h.ox = x0; h.oz = z0; } // 熱いお茶・電気の水たまり
    } else if (sub === 7) { if (S[b + 8] % 6 === 0) for (let t = 0; t < G.n; t++) { const q = OE + t * ES; if (S[q + LIVE] && S[q + Y] <= 0.1 && !onStilt(G, S, q) && hyp(S[q + X] - x0, S[q + Z] - z0) < S[b + 11] + 0.2) { S[q + ICE] = Math.max(S[q + ICE], 18); S[q + SLOW] = Math.max(S[q + SLOW], 18); } } } else if (sub === 6) { const R = ringR(S, b); for (let t = 0; t < G.n; t++) { const q = OE + t * ES; if (!S[q + LIVE] || (S[b + 12] / 2 ** t) & 1 || S[q + Y] > 0.35 || S[q + Y] < -0.3 || S[q + INV] > 0) continue; const dx = S[q + X] - x0, dz = S[q + Z] - z0, d = hyp(dx, dz); if (Math.abs(d - R) > 0.75) continue; S[b + 12] += 2 ** t; const h = addHit(); h.a = o; h.t = t; h.dmg = S[b + 9]; h.push = S[b + 10]; h.zone = 'legs'; h.type = 'wave'; h.id = S[b + 2]; h.kx = d > 0.1 ? dx / d : 0; h.kz = d > 0.1 ? dz / d : 1; h.ox = x0; h.oz = z0; if (S[b + 13] & 1) h.jam = BOSS[S[b + 2]].wave.jam; } }
    if (S[b + 8] <= 0) S[b] = 0;
  }
}
const WO = [0, 0];
const lineOf = (S, b, sub) => { const T = BOSS[S[b + 2]]; return sub === 5 ? T.beam : { l: sub === 14 ? T.ray.l : T.whip.l, w: S[b + 11] }; }; // まっすぐの帯の、長さとはばの半分
export const ringR = (S, b) => 0.4 + (S[b + 15] - S[b + 8]) * 0.13; // 広がる輪の今の半径

// ---------- 敵がダメージを受ける ----------
const OVERWALL = { blast: 1, hanabi: 1, spring: 1 }; // 上から当たる物は、畳をこえる
function mobHurt(G, S, h, f, ev) {
  if (h.a >= MAXP) return false; const i = h.t, q = OE + i * ES, ea = OE + h.a * ES, kind = S[q + KIND], T = infoOf(kind); let dmg = h.dmg, part = -1, broke = false, mul = 1;
  if (isBoss(kind)) {
    const act = S[q + ACT]; mul = act === BA.DOWN ? T.down : act === BA.HURT ? BOSS_MUL.hurt : 1; if (T.hover && S[q + Y] > 1 && h.type !== 'junk') mul *= T.hover.far; if (T.plug && h.type !== 'plug' && plugged(S, q)) mul *= T.plug.far + (1 - T.plug.far) * 0.6 * (1 - S[q + U8] / T.plug.n); if (h.jam && act === BA.WALK) S[q + U2] += 50; dmg *= mul; // ういている衛星には、宇宙ゴミのほかは、少ししか効かない。タコ足配線には、コードがぬけるほど効く
    const dx = h.ox - S[q + X], dz = h.oz - S[q + Z], side = dx * COS[S[q + DIR]] - dz * SIN[S[q + DIR]];
    if (T.wall && wallUp(T, S, q) && !OVERWALL[h.type] && Math.abs(angDiff(angOf(dx, dz), S[q + DIR])) < T.wall.ang * DEG) { // 前からの攻撃は、畳がふせぐ。4枚ともこわれると、歯車が見えて止まる
      const w = wallMax(G, T) / T.wall.n, c0 = Math.ceil(S[q + U8] / w); S[q + U8] = Math.max(0, Math.round(S[q + U8] - h.dmg - h.rip)); const c1 = Math.ceil(S[q + U8] / w), l = hyp(dx, dz) || 1, x = S[q + X] + (dx / l) * (T.r + 0.3), z = S[q + Z] + (dz / l) * (T.r + 0.3);
      S[ea + GAU] = Math.min(100, S[ea + GAU] + (h.drill || h.soft ? 1 : B.gaugeHit)); S[q + LAST] = h.a; S[ea + DEALT] = Math.min(65000, S[ea + DEALT] + Math.round(h.dmg * T.body));
      if (ev) { ev.push({ k: 'tatami', f, a: h.a, t: i, dmg: h.dmg, x, z, type: h.type, id: h.id, soft: h.soft, left: c1 }); for (let c = c0 - 1; c >= c1; c--) ev.push({ k: 'tbreak', f, t: i, i: c, x, z }); }
      if (S[q + U8] <= 0) { S[q + U3] = T.wall.stop; next(S, q, BA.DOWN); if (ev) ev.push({ k: 'chance', f, t: i, id: kind }); } return true;
    }
    part = h.air || h.zone === 'head' ? 2 : h.zone === 'arm' ? (side < 0 ? 0 : 1) : h.zone === 'legs' ? 3 : -1; if (part >= 0 && !T.parts[part]) part = -1;
    if (T.neji && act !== BA.DOWN && act !== 5 && Math.abs(angDiff(angOf(dx, dz), S[q + DIR])) > 120 * DEG) { S[q + U8] = Math.max(1, S[q + U8] - Math.round(h.dmg * T.neji.back)); if (ev) ev.push({ k: 'bkey', f, t: i, a: h.a }); } // 背中に当てると、ネジが早くゆるむ
    const k = T.items ? S[q + U8] - 1 : -1; if (k >= 0 && h.zone === 'arm') { const o = OI + k * IS; S[o + 1] = q1(S[o + 1] - dmg - h.rip); if (S[o + 1] <= 0) { // 持っていた部品をうばう
      S[q + U8] = 0; S[o + 1] = 0; S[o + 5]++; if (S[o + 5] >= 2) lose(S, o); else { const a = (angOf(-h.kx, -h.kz) + 4096) & 4095, x = S[q + X] + SIN[a] * 2.4, z = S[q + Z] + COS[a] * 2.4, r = hyp(x, z), m = Math.min(1, (S[H.R] - 1) / (r || 1)); S[o] = 2; S[o + 2] = q10(x * m); S[o + 3] = q10(z * m); S[o + 4] = B.dropWait; } if (ev) ev.push({ k: 'bdrop', f, t: i, id: G.inst[k].id, inst: k, x: S[q + X], z: S[q + Z], tx: S[o + 2], tz: S[o + 3] }); if (act !== BA.DOWN && act !== BA.ROAR) { S[q + U3] = 64; next(S, q, BA.HURT); } } } else if (part >= 0) {
      if (S[q + U4 + part] > 0) { S[q + U4 + part] = Math.round(S[q + U4 + part] - dmg - h.rip); dmg *= T.body * BOSS_MUL.part; if (S[q + U4 + part] <= 0) { S[q + U4 + part] = 0; broke = true; if (S[ea + BRK] < 250) S[ea + BRK]++; if (act !== BA.DOWN && act !== BA.ROAR) { S[q + U3] = 100; next(S, q, BA.HURT); } } } else dmg *= T.body * BOSS_MUL.bare;
    } else dmg *= T.body;
  } else if (T.guard && shellUp(T, S, q) && Math.abs(angDiff(angOf(h.ox - S[q + X], h.oz - S[q + Z]), S[q + DIR])) < T.guard * DEG) { // かわらガメ：前からの攻撃は、甲羅がはじく
    dmg *= 0.12; if (S[q + ACT] === FA.WALK || S[q + ACT] === FA.HOME) next(S, q, FA.GO); S[ea + GAU] = Math.min(100, S[ea + GAU] + 1); S[q + LAST] = h.a; S[q + HP] = Math.max(1, Math.round(S[q + HP] - dmg)); if (ev) ev.push({ k: 'shell', f, a: h.a, t: i, dmg, x: S[q + X], y: S[q + Y], z: S[q + Z], kx: h.kx, kz: h.kz, soft: h.soft }); return true;
  } else if (T.how === 'under' && S[q + Y] < -0.6) { // 床の下のサメ：背びれに、少しだけ当たる
    dmg *= 0.2; if (S[q + ACT] === FA.WALK || S[q + ACT] === FA.HOME) next(S, q, FA.GO);
  } else {
    if (T.shell) dmg *= mul = S[q + U3] ? T.bare : T.shell; else if (T.how === 'under' && S[q + ACT] === FA.REST) dmg *= mul = 1.35;
    const heavy = (S[q + ACT] === FA.HIT && (T.how === 'rush' || T.how === 'bite' || T.how === 'under')) || (T.shell && !S[q + U3] && h.push < B.bigPush); // 突進している間は止まらない。からの中のヤドカリは、弱い攻撃では ひるまない
    if (h.pull) { const dx = S[ea + X] - S[q + X], dz = S[ea + Z] - S[q + Z], d = hyp(dx, dz) || 1; S[q + KX] = 0; S[q + KZ] = 0; knock(S, q, dx / d, dz / d, Math.max(0, d - 1.4)); } else if (h.push > 0 && !h.soft) knock(S, q, h.kx, h.kz, h.push * Math.min(1.6, 90 / T.w) * (heavy ? 0.3 : 1));
    if (!h.soft && !heavy) { S[q + STUN] = Math.max(S[q + STUN], h.jam ? 80 : h.grav ? 28 : h.stun || (h.push >= B.bigPush ? 30 : 16)); if (S[q + ACT] !== FA.GO) next(S, q, FA.GO); }
    if (S[q + ACT] === FA.WALK || S[q + ACT] === FA.HOME) next(S, q, FA.GO);
  }
  S[ea + GAU] = Math.min(100, S[ea + GAU] + (h.drill || h.soft ? 1 : B.gaugeHit)); S[q + LAST] = h.a; S[ea + DEALT] = Math.min(65000, S[ea + DEALT] + Math.round(dmg)); S[q + HP] = Math.max(0, Math.round(S[q + HP] - dmg));
  if (ev) ev.push({ k: 'hit', f, a: h.a, t: i, dmg, push: h.push, slot: part, x: S[q + X], y: S[q + Y], z: S[q + Z], type: h.type, id: h.id, soft: h.soft, broke: false, kx: h.kx, kz: h.kz, weak: mul > 1 });
  if (broke && ev) ev.push({ k: 'bbreak', f, t: i, part, id: kind, a: h.a, x: S[q + X], z: S[q + Z] });
  if (h.type === 'anchor' && !isBoss(kind) && S[q + HP] > 0) chainTo(G, S, h, f, ev);
  if (!h.soft && h.type !== 'star' && h.type !== 'junk' && h.type !== 'plug') starUp(G, S, h.a, i, f, ev);
  if (h.type === 'junk' && S[q + HP] > 0 && S[q + ACT] !== BA.DOWN && S[q + ACT] !== 4 && S[q + ACT] !== 5) { S[q + U8] = Math.max(0, S[q + U8] - 1); if (!S[q + U8]) { S[q + U3] = T.hover.stop; next(S, q, BA.DOWN); if (ev) ev.push({ k: 'chance', f, t: i, id: kind }); } } // 宇宙ゴミが何回か当たると、落ちてくる
  if (S[q + HP] <= 0) { S[q + LIVE] = 0; S[q + OUTF] = f; S[q + VX] = 0; S[q + VZ] = 0; if (ev) ev.push({ k: 'mobdie', f, t: i, id: kind, a: h.a, x: S[q + X], y: S[q + Y], z: S[q + Z] }); }
  return true;
}

// ---------- CPUが敵の攻撃をよける向き。[x, z, ジャンプ, ダッシュ] ----------
const AV = [0, 0, 0, 0];
function avoid(G, S, i, M, L) {
  const e = OE + i * ES, x = S[e + X], z = S[e + Z], sure = (a, c) => rnd(M.k, a, c, 77) < L.av; let ax = 0, az = 0, on = false; AV.fill(0);
  for (let j = 0; j < MAXB; j++) {
    const b = OB + j * BS, k = S[b], sub = S[b + 17]; if (k < BK.FOE || k > BK.FOEZONE || S[b + 1] < MAXP) continue; const dx = x - S[b + 3], dz = z - S[b + 5], d = hyp(dx, dz) || 0.01;
    if (k === BK.FOELOB) { if (!sure(j, Math.round(S[b + 3] * 64)) || S[b + 15] - S[b + 8] < L.react * 0.7) continue; if (sub === 5 || sub === 14 || sub === 15) { const a = S[b + 14] * 16, m = lineOf(S, b, sub), al = dx * SIN[a] + dz * COS[a], pe = dx * COS[a] - dz * SIN[a]; if (Math.abs(al) < m.l + 0.7 && Math.abs(pe) < m.w + 0.8) { const s = pe < 0 ? -1 : 1; ax += COS[a] * s * 1.5; az -= SIN[a] * s * 1.5; on = true; } } else if (sub === 8) { if (Math.abs(dx) < S[b + 11] + 0.45) { if (S[b + 8] < 9) AV[2] = 1; ax += (dx < 0 ? -1 : 1) * 1.5; on = true; } } else if (d < S[b + 11] + 0.8) { ax += (dx / d) * 1.5; az += (dz / d) * 1.5; on = true; } } else if (k === BK.FOE) { const v = hyp(S[b + 6], S[b + 7]) || 1, al = (dx * S[b + 6] + dz * S[b + 7]) / v, pe = (dx * S[b + 7] - dz * S[b + 6]) / v; if (al < 0 || al / v > 0.5 || Math.abs(pe) > 1.1 || !sure(j, S[b + 1] * 97 + ((S[H.F] + S[b + 8]) | 0))) continue; if (al / v < 0.26) AV[2] = 1; const s = pe < 0 ? -1 : 1; ax += (S[b + 7] / v) * s; az -= (S[b + 6] / v) * s; on = true; } else if (sub === 6) { const g = d - ringR(S, b); if (g > 0 && g < 2.2 && sure(j, 5)) AV[2] = 1; } else if (sub !== 16 && d < S[b + 11] + 0.6) { ax += dx / d; az += dz / d; on = true; }
  }
  for (let m = MAXP; m < ME; m++) {
    const b = OE + m * ES, kind = S[b + KIND]; if (!S[b + LIVE] || !kind) continue; const n = S[b + AF], a = S[b + ACT]; if (n < L.react * 0.8 || !sure(m * 16 + a, S[H.F] - n)) continue; const dx = x - S[b + X], dz = z - S[b + Z], d = hyp(dx, dz) || 0.01, off = angDiff(angOf(dx, dz), S[b + DIR]), T = infoOf(kind);
    if (T.touch && wallUp(T, S, b) && d < T.r + B.radius + 0.45) { ax += (dx / d) * 1.3; az += (dz / d) * 1.3; on = true; }
    if (isBoss(kind)) { const o2 = AV[2]; AV[0] = AV[1] = 0; if (a > 0 && a < 8 && BOSS_AI[T.ai].danger(G, S, b, T, a, n, dx, dz, d, off, S[b + U1], AV)) { ax += AV[0] * 1.2; az += AV[1] * 1.2; on = true; } AV[2] = AV[2] || o2; } else if ((a === FA.UP || a === FA.HIT) && (d < 5.5 || T.how === 'beam') && T.how !== 'shoot' && T.how !== 'lob' && T.how !== 'drop' && T.how !== 'toss' && T.how !== 'dive' && T.how !== 'yado' && T.how !== 'zap' && T.how !== 'under') { const s = off > 0 ? 1 : -1, fx = SIN[S[b + DIR]], fz = COS[S[b + DIR]]; if (T.how === 'bomb' || T.how === 'drum') { ax += dx / d; az += dz / d; on = true; } else if (Math.abs(off) < (T.how === 'beam' ? 1400 / (d + 1) + 60 : 700)) { ax += fz * s; az -= fx * s; on = true; } }
  }
  if (!on && !AV[2]) return null; AV[0] = ax; AV[1] = az; return AV;
}

export function makeMobs(G, boss) {
  const home = new Float64Array(MAXM * 2), o = [0, 0];
  if (boss && BOSS[boss].pillar) { const [r, w] = BOSS[boss].pillar, c = Math.round(r * 0.70710678 * 1024) / 1024; G.cols = [[c, c, w], [-c, c, w], [-c, -c, w], [c, -c, w]]; } // 柱4本
  return {
    home, boss: boss || 0, shot: foeShot, hurt: mobHurt, avoid,
    rad: (S, t) => { const e = OE + t * ES, T = infoOf(S[e + KIND]); return T.r0 ? merryR(T, S[e + ACT], S[e + AF]) : T.r; }, weight: (S, t) => { const k = S[OE + t * ES + KIND]; return isBoss(k) ? 5000 : infoOf(k).w; }, tall: (S, t) => { const k = S[OE + t * ES + KIND]; return isBoss(k) && !(BOSS[k].hover && S[OE + t * ES + Y] > 1); }, fixed: () => false,
    cleared: (S) => { for (let i = MAXP; i < ME; i++) if (isBoss(S[OE + i * ES + KIND]) && S[OE + i * ES + LIVE]) return false; return true; },
    init(S) { if (boss) { const e = this.spawn(S, 0, boss, 0, 2.5, 2048), T = BOSS[boss], n = G.n; S[e + HPM] = Math.round(T.hp * (1 + (T.grow || BOSS_HP) * (n - 1))); S[e + HP] = S[e + HPM]; for (let k = 0; k < 4; k++) S[e + U4 + k] = Math.round(T.parts[k] * (1 + BOSS_PART * (n - 1))); S[e + U2] = 50; if (T.neji) S[e + U8] = T.neji.max; if (T.wall) S[e + U8] = wallMax(G, T); if (T.hover) { S[e + U8] = junkNeed(G, T); S[e + Y] = q10(T.hover.y); } if (T.plug) { S[e + X] = 0; S[e + Z] = 0; S[e + U8] = T.plug.n; for (let k = 0; k < T.plug.n; k++) { const [x, z] = plugXZ(T, k), b = spawnB(S, BK.PLUG, MAXP, boss, x, 0, z, 0, 0, 0, plugHP(G, T), 0, JUNKR, MAXP); S[b + 17] = k; } } } },
    front(S, t, x, z) { const q = OE + t * ES, k = S[q + KIND], T = infoOf(k), g = isBoss(k) ? (T.wall && !T.r0 && wallUp(T, S, q) ? T.wall.ang : 0) : T.guard && shellUp(T, S, q) ? T.guard : 0; if (!g) return 0; const o = angDiff(angOf(x - S[q + X], z - S[q + Z]), S[q + DIR]); return Math.abs(o) < (g + 8) * DEG ? (o < 0 ? -1 : 1) : 0; }, // いま前から打つと、ふせがれるか（0=ふせがれない ±1=横へ回る近い方）
    spawn(S, j, kind, x, z, dir) { const e = OE + (MAXP + j) * ES, T = infoOf(kind); S.fill(0, e, e + ES); for (let s = 0; s < 6; s++) S[e + SL + s] = -1; S[e + LIVE] = 1; S[e + KIND] = kind; S[e + X] = q10(x); S[e + Z] = q10(z); S[e + Y] = q10(T.fly || 0); S[e + DIR] = dir & 4095; S[e + HP] = S[e + HPM] = T.hp; S[e + TGT] = -1; S[e + LAST] = -1; home[j * 2] = x; home[j * 2 + 1] = z; return e; },
    think(G2, S, f, tf, ev) {
      for (let t = 0; t < G.n; t++) { const c = OE + t * ES + ICE; if (S[c] > 0 && S[c] < 255) S[c]--; } let busy = 0; const stop = tf < 0 || S[H.OVER];
      for (let i = MAXP; i < ME; i++) { const e = OE + i * ES; if (S[e + LIVE] && S[e + KIND] !== 10 && !isBoss(S[e + KIND]) && (S[e + ACT] === FA.UP || S[e + ACT] === FA.HIT)) busy++; }
      for (let i = MAXP; i < ME; i++) { const e = OE + i * ES, k = S[e + KIND]; if (!k || !S[e + LIVE]) continue; if (stop) { S[e + VX] = 0; S[e + VZ] = 0; if (isBoss(k) && S[H.OVER]) next(S, e, BA.WALK); continue; } if (isBoss(k)) bossAI(G, S, i, f, ev); else foeAI(G, S, i, f, ev, busy); }
    },
    settle(G2, S) {
      for (let i = MAXP; i < ME; i++) {
        const e = OE + i * ES; if (!S[e + KIND]) continue; if (S[e + LIVE]) { const r = infoOf(S[e + KIND]).r; o[0] = S[e + X]; o[1] = S[e + Z]; if (G.island) { S[e + U7] = G.wall && G.wall(o, r) ? 1 : 0; if (S[e + U7] && infoOf(S[e + KIND]).bounce) S[e + U8] = angOf(o[0] - S[e + X], o[1] - S[e + Z]); } else { if (G.cols) for (const c of G.cols) { const dx = o[0] - c[0], dz = o[1] - c[1], d = hyp(dx, dz) || 0.01; if (d < c[2] + r) { o[0] = c[0] + (dx / d) * (c[2] + r); o[1] = c[1] + (dz / d) * (c[2] + r); } } const d = hyp(o[0], o[1]), m = G.floor.r - r - 0.25; if (d > m) { o[0] *= m / d; o[1] *= m / d; } } S[e + X] = o[0]; S[e + Z] = o[1]; }
        S[e + X] = q10(S[e + X]); S[e + Y] = q10(S[e + Y]); S[e + Z] = q10(S[e + Z]); S[e + VX] = qv(S[e + VX]); S[e + VZ] = qv(S[e + VZ]); S[e + KX] = qv(S[e + KX]); S[e + KZ] = qv(S[e + KZ]);
      }
    },
  };
}
// 人体模型の舞台に落ちている部品
export function bossItems(boss, seed) { const T = BOSS[boss]; if (!T.items) return []; const a0 = (rnd(seed, 1, 1, 81) * TURN) | 0; return T.items.map((l, k) => { const a = (a0 + k * 1365) & 4095; return [l[Math.floor(rnd(seed, k, 2, 82) * l.length)], q10(SIN[a] * 7.5), q10(COS[a] * 7.5)]; }); }

// ============================================================
//  CPUの頭脳：状態を見て、人と同じ「入力」を作る
//  ・相手の技には、気づくまでの遅れ(react)がある
//  ・向きの変更は人と同じくらいの間隔でしかしない
// ============================================================
export const CPU_LV = [ // fool=ピエロの にせ者に だまされる率
  null,
  { fool: 1, av: 0.4, react: 32, wait: [34, 100], p: 0.5, guard: 0.1, ante: 0.03, dodge: 0.08, jump: 0.02, think: 18, edge: 0.45, item: 0.5, aim: 0.6, chain: 0.45, push: 0.1 },
  { fool: 0.9, av: 0.66, react: 22, wait: [25, 69], p: 0.74, guard: 0.3, ante: 0.09, dodge: 0.24, jump: 0.05, think: 11, edge: 0.85, item: 0.85, aim: 0.8, chain: 0.75, push: 0.5 },
  { fool: 0.7, av: 0.86, react: 14, wait: [16, 48], p: 0.92, guard: 0.55, ante: 0.24, dodge: 0.45, jump: 0.1, think: 8, edge: 0.8, item: 1, aim: 1, chain: 0.94, push: 1.5 },
  { fool: 1, av: 0.3, react: 60, wait: [80, 170], p: 0.6, guard: 0, ante: 0, dodge: 0, jump: 0.01, think: 24, edge: 0.6, item: 0.4, aim: 0.4, chain: 0.15, push: 0 }, // 4 = はじめての対戦の相手（めったに攻めてこない）
];
// パーツの良さ（相棒戦で何を拾うか決める目安）
export const PART_VAL = {};
for (const p of PART_LIST) PART_VAL[p.id] = 1 + [0.25, 0.45, 0.6, 0.8][p.rar];
for (const id of [1, 2, 3, 4, 5]) PART_VAL[id] = 1;

export function makeCpu(level, seed) {
  return { lv: CPU_LV[level] || CPU_LV[2], k: seed | 0, s: (seed | 0) || 1, wait: 20, mv: 0, mvT: 0, side: 1, sideT: 0, tgt: -1, tgtT: 0, seen: {}, guard: 0, btn: 0, item: -1, itemT: 0, press: 0, airAtk: 0, full: 0, stuck: 0, org: 0 };
}
function rr(M) { M.s = (M.s + 0x6d2b79f5) | 0; let t = Math.imul(M.s ^ (M.s >>> 15), 1 | M.s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }

function rangeOf(d) { // 体と体のすき間がこの範囲なら当たりそう [近い側, 遠い側]
  const L = d.sp.lunge || TYPES[d.type].lunge || 0;
  switch (d.type) {
    case 'combo': return [0, d.reach + 0.25];
    case 'heavy': return [0, d.reach + 0.35];
    case 'drill': return [0, d.reach + 0.4];
    case 'gust': return [0, d.reach - 1.2];
    case 'shot': return d.sp.grow ? [1.2, d.reach - 1.5] : d.sp.size ? [0, d.reach * 0.45] : [0.6, Math.min(d.reach - 2.5, 11)]; // おそい玉は、近くで撃つ
    case 'mine': return [0.3, 4];
    case 'boomer': return [0.4, d.reach - 1.2];
    case 'lob': return [0.8, d.reach - 0.8];
    case 'magnet': return [0.7, d.reach - 1];
    case 'hook': return [1.2, d.reach - 1.2];
    case 'lottery': return [0, d.reach + 0.2];
    case 'ring': return [0, d.reach > 5 ? d.reach * 0.8 : d.reach - 0.35];
    case 'beam': return [0, d.reach - 1.5];
    case 'headbutt': return [0, L + d.reach - 0.9];
    case 'roll': return [0, 6.5];
    case 'charge': return [0.3, 8];
    case 'dash': return d.sp.swim ? [1, d.sp.dist + 0.5] : [0.2, d.sp.dist - 0.4];
    case 'spring': return [0, 4.2];
    case 'tackle': return [0, d.reach + 0.4];
    case 'keys': return [0, d.reach - 1.6];
    case 'organ': return [0, d.sp.near + 1.6];
    case 'zip': return [0.9, d.reach - 0.8];
    case 'hanabi': return [0.6, 7.6];
    case 'tatami': return [0, d.reach + 0.1];
    case 'float': return [0, d.reach - 0.2];
    case 'pop': return [0, d.reach - 0.9];
    case 'decoy': return [0, 3.2];
    case 'orbit': return [0, 2.6];
    case 'lift': return [0, d.reach + 0.35];
    case 'jam': return [0, d.reach - 1.5];
    case 'boost': return [0, d.reach + 0.1]; // 相手に背を向けて飛び、後ろの炎を当てる
    case 'hole': return [0.8, d.reach - 0.8];
    case 'laser': return [0, d.reach];
    case 'panel': return [1.8, d.reach - 1.5];
    case 'pump': return [0, d.reach - 1.4];
    case 'surge': return [0, d.reach - 2.5];
    case 'trap': return [0.2, 3.4];
    case 'anchor': return [0, d.reach + 0.35];
    case 'cord': return [0, d.reach - 0.5];
    case 'cannon': return [0.4, d.reach - 2.8];
    default: return [9, 0];
  }
}
const baseDmg = (d) => (d.type === 'drill' ? d.dmg * d.sp.hits * 0.85 : d.type === 'shot' ? d.dmg * d.sp.n : d.type === 'boomer' ? d.dmg * 1.5 : d.type === 'magnet' ? d.dmg + d.sp.rip * 0.6 : d.type === 'combo' ? d.dmg * 2.2 : d.type === 'lottery' ? 60 : d.type === 'lob' ? d.dmg * 1.2 : d.type === 'mine' ? d.dmg * 0.6 : d.type === 'keys' ? d.dmg * 3 : d.type === 'organ' ? d.dmg * 3.2 : d.type === 'zip' ? d.dmg * 1.25 : d.type === 'hanabi' ? d.dmg * 1.5 : d.type === 'pop' ? d.dmg * d.sp.n * 1.8 : d.type === 'orbit' ? d.dmg * 3.2 : d.type === 'jam' ? d.dmg + 70 : d.type === 'hole' ? d.dmg * 1.9 : d.type === 'laser' ? d.dmg * 7 : d.type === 'panel' ? d.dmg * 1.15 : d.type === 'pump' ? d.dmg * 11 : d.type === 'surge' ? d.dmg * 1.25 : d.type === 'trap' ? 62 : d.type === 'anchor' ? d.dmg * 1.35 : d.type === 'cord' ? d.dmg * 7 : d.dmg);

export function cpuInput(G, S, i, M, out, o) {
  out[o] = 0; out[o + 1] = 0; out[o + 2] = 0;
  const e = OE + i * ES, L = M.lv; if (!S[e + LIVE] || S[H.OVER]) return;
  const f = S[H.F], tf = f - G.pre - G.pick; if (f <= G.pre - 6) return; scanDecoy(S);
  const x = S[e + X], z = S[e + Z], r = hyp(x, z);
  derive(G, S, i);
  const R = nextFloor(G, S, tf), fenced = !G.island && S[OF + fenceIdx(x, z)] > 0 && (G.boss || tf < 36 * TPS);
  // --- 相手を決める ---
  if (M.tgtT-- <= 0 || M.tgt < 0 || !S[OE + M.tgt * ES + LIVE]) {
    let bs = 1e9, bt = -1;
    for (let t = 0; t < ME; t++) {
      if (t === i || (t >= G.n && t < MAXP) || (t >= MAXP && !G.mobs)) continue;
      const q = OE + t * ES; if (!S[q + LIVE] || !foe(G, i, t)) continue;
      const d = hyp(S[q + X] - x, S[q + Z] - z) + rr(M) * 5 + (S[q + HP] / S[q + HPM]) * 1.5; if (d < bs) { bs = d; bt = t; }
    }
    M.tgt = bt; M.tgtT = 50 + rr(M) * 90;
  }
  const t = M.tgt;
  // --- 拾う時間（相棒戦） ---
  if (tf < -10) { cpuPick(G, S, i, M, out, o); return; }
  if (t < 0) { if (r > 3) out[o] = 1 + ((angOf(-x, -z) >> 6) & 63); return; }
  const q = OE + t * ES, hv = t >= MAXP && isBoss(S[q + KIND]) && (S[q + Y] > 1 || plugged(S, q)), jk = hv ? junkNear(S, x, z, 40) : -1; // hv=高くういている衛星か、コードがささっているタコ足配線。その間は、宇宙ゴミか、コンセント（jk）をねらう
  const lu = decoyFor(S, e, t), wx0 = jk >= 0 ? jk + 3 : lu >= 0 && rnd(M.k, Math.round(S[lu + 3] * 64), t, 80) < (L.fool == null ? 1 : L.fool) ? lu + 3 : q, dx = S[wx0 + X] - x, dz = S[wx0 + Z] - z, dist = hyp(dx, dz), gap = dist - B.radius - (jk >= 0 ? JUNKR : radOf(G, S, t)), ta = angOf(dx, dz);
  let btn = 0, mx = 0, mz = 0; const ux = dist > 0.01 ? dx / dist : 0, uz = dist > 0.01 ? dz / dist : 1;
  const act = S[e + ACT], free = S[e + STUN] <= 0;
  if (S[e + GAU] >= 99) M.full++; else M.full = 0;
  const fr = t >= MAXP ? G.mobs.front(S, t, x, z) : 0; // 前からの攻撃をふせぐ相手の、前にいる

  // --- 相手の技に気づいて守る ---
  if (free && M.guard <= 0) for (let u = 0; u < ME; u++) {
    if (u === i || (u >= G.n && u < MAXP) || (u >= MAXP && !G.mobs)) continue;
    const w = OE + u * ES; if (!S[w + LIVE] || !foe(G, i, u) || u >= MAXP) continue;
    const wa = S[w + ACT]; if (!wa) { M.seen[u] = 0; continue; }
    if (S[w + AF] < L.react || M.seen[u] === wa) continue;
    const d = defOf(G, S, w, wa); if (d.type === 'passive' || d.type === 'spring' || !d.f) continue;
    if (d.type !== 'roll' && d.type !== 'charge' && S[w + AF] > d.f[0] + 2) continue;
    M.seen[u] = wa;
    const g = hyp(S[w + X] - x, S[w + Z] - z) - 1; if (g > rangeOf(d)[1] + 1) continue;
    const bk = S[e + SL + BACK], sh = bk >= 0 && G.inst[bk].def.type === 'shield' && S[e + CD + BACK] <= 0;
    if (sh && rr(M) < L.guard) M.guard = 14 + rr(M) * 18;
    else if (bk >= 0 && G.inst[bk].def.type === 'float' && S[e + CD + BACK] <= 0 && !act && rr(M) < L.dodge * 1.3) M.press = BTN.BACK; // 風船で、空へにげる
    else if (rr(M) < L.dodge) { if (TYPES[d.type].low && hasJump(G, S, e)) M.press = BTN.LEGS; else { M.mvT = 16; M.mv = dirTo(M, -ux + uz * M.side * 0.8, -uz - ux * M.side * 0.8); } }
  }
  // 弾をよける
  if (free && M.guard <= 0 && (f + i) % 5 === 0) for (let j = 0; j < MAXB; j++) {
    const b = OB + j * BS, k = S[b]; if (!k || k === BK.POOL || k === BK.TRAIL || k === BK.TORNADO || k === BK.LOB || (k >= BK.FOE && k !== BK.SURGE && k !== BK.BALL) || !foe(G, S[b + 1], i)) continue;
    const bx = x - S[b + 3], bz = z - S[b + 5], v = hyp(S[b + 6], S[b + 7]) || 1, along = (bx * S[b + 6] + bz * S[b + 7]) / v, perp = Math.abs(bx * S[b + 7] - bz * S[b + 6]) / v;
    if (along < 0 || along / v > 0.42 || perp > (k === BK.SURGE ? 1.9 : 1) || M.seen['b' + j] === f >> 6) continue; M.seen['b' + j] = f >> 6;
    if (rr(M) > L.dodge * 1.1) continue;
    const bk = S[e + SL + BACK];
    if (bk >= 0 && G.inst[bk].def.type === 'shield' && S[e + CD + BACK] <= 0 && k !== BK.SURGE && rr(M) < 0.6) M.guard = 20; else if (hasJump(G, S, e) && !act) M.press = BTN.LEGS;
  }
  // 殴り合いの間合いでは、先に盾を構えることがある
  if (free && !act && M.guard <= 0 && M.wait > 3 && gap < 2 && (f + i * 3) % 8 === 0 && S[q + STUN] <= 0 && rr(M) < L.ante) {
    const bk = S[e + SL + BACK]; if (bk >= 0 && G.inst[bk].def.type === 'shield' && S[e + CD + BACK] <= 0) M.guard = 12 + rr(M) * 26;
  }
  if (M.guard > 0) {
    M.guard--; btn |= BTN.BACK;
    if (free && !act && S[e + GRD] === 0 && S[e + CD + BACK] > 0) M.guard = 0;
  }

  if (S[e + Y] > 0.4 && S[e + VY] < 0.5 && !(M.airAtk > 0) && (M.k + (f >> 7)) % 3 && M.guard <= 0) { const k = S[e + SL + BACK]; if (k >= 0 && G.inst[k].def.sp.glide) btn |= BTN.BACK; } // 番傘は、空中で時々開く
  if (act === BACK + 1 && M.org > 0 && !S[e + CMB]) { const k = S[e + SL + BACK], g = k >= 0 ? G.inst[k] : null; if (g && g.def.type === 'organ' && gap < organR(g.def, g.p7, S[e + AF]) + 1.6 && Math.abs(angDiff(ta, S[e + DIR])) < 560) { M.org--; btn |= BTN.BACK; } else if (g && g.def.type === 'panel' && (S[e + BKT] < 96 || Math.abs(angDiff(ta, S[e + DIR])) > 110) && !(gap < 1.4 && S[e + BKT] > 45)) { M.org--; btn |= BTN.BACK; } } // オルガンは、届きそうな間、押し続ける。パネルは、たまって、向きが合うまで

  let hold = 0; if (act > 0 && act < 7 && M.org > 0 && !S[e + CMB] && S[e + SL + act - 1] >= 0) { const g = G.inst[S[e + SL + act - 1]].def; if (g.type === 'pump' && gap < g.reach && Math.abs(angDiff(ta, S[e + DIR])) < 420) { M.org--; hold = 1 << (act - 1); btn |= hold; } } // ポンプは、水がとどいている間、押し続ける

  // --- 攻める ---
  if (M.wait > 0) M.wait--;
  const onAir = S[e + Y] > 0.05;
  if (free && !act && !onAir && M.guard <= 0 && !M.press && S[e + WND] === 0 && S[e + CD + BACK] <= 0 && tf >= 0 && (gap > 2.8 || S[q + STUN] > 20) && (f + i) % 6 === 0 && rr(M) < L.p * 0.5) { const k = S[e + SL + BACK]; if (k >= 0 && G.inst[k].def.type === 'wind') M.press = BTN.BACK; } // ゼンマイは、間があいた時に巻く
  const lgd = S[e + SL + LEGS] >= 0 ? G.inst[S[e + SL + LEGS]].def : null; if (lgd && lgd.sp.rise && act === LEGS + 1 && S[e + AF] >= lgd.f[0]) M.airAtk = 1; // コースターでとび上がった後は、上から打つ
  if (S[e + GLI] === 2 && free && !act && M.wait <= 0) for (const s of [ARMR, ARML]) { // 風船でういている間：飛び道具は、ななめ下へ撃てる。おりて来たら、頭をねらう
    const k = S[e + SL + s]; if (k < 0 || S[e + CD + s] > 0) continue; const d = G.inst[k].def, g = rangeOf(d), far = d.type === 'shot' || d.type === 'boomer' || d.type === 'pop'; if (gap < g[0] || gap > g[1] || !(far || (S[e + Y] < 1.25 && S[e + VY] < 0))) continue; btn |= 1 << s; M.wait = L.wait[0] + rr(M) * (L.wait[1] - L.wait[0]); break;
  }
  if (onAir && M.airAtk > 0 && S[e + VY] < 1.5 && (S[e + Y] < 1.3 || !(lgd && lgd.sp.rise))) { // 空中から打つと頭に当たる
    const s = armReady(G, S, e, gap); if (s >= 0 && gap < rangeOf(G.inst[S[e + SL + s]].def)[1] + 0.3) { btn |= 1 << s; M.airAtk = 0; M.wait = 10; }
  }
  if (act && act < 7 && !M.press) { // 連打をつなぐ
    const d = defOf(G, S, e, act);
    if (d.type === 'combo' && S[e + AF] >= d.f[0] + d.f[1] - 1 && S[e + CMB] < 2 && gap < d.reach + 0.6 && M.chain !== f - S[e + AF]) {
      M.chain = f - S[e + AF];
      const s = act - 1 === ARMR ? ARML : ARMR, k = S[e + SL + s];
      if (k >= 0 && S[e + CD + s] <= 0 && rr(M) < L.chain) btn |= 1 << s;
    }
  }
  if (free && !act && M.wait <= 0 && M.guard <= 0 && !onAir && !S[e + LAND] && S[q + INV] < 14 && S[e + JAM] <= 0) {
    let bs = 6, bslot = -1, bdir = -1;
    const stunned = S[q + STUN], oact = S[q + ACT], od = oact ? (t < MAXP ? defOf(G, S, q, oact) : null) : null;
    const orec = od && od.f && S[q + AF] >= od.f[0] + od.f[1] ? od.f[0] + od.f[1] + od.f[2] - S[q + AF] : 0;
    for (const s of CSLOT) {
      let d; if (s === 6) { if (D[i * DS + 9] || S[e + CD + BODY] > 0) continue; d = TACKLE; } else {
        const k = S[e + SL + s]; if (k < 0) continue; d = G.inst[k].def; if (d.type === 'passive' || d.type === 'shield' || d.type === 'wind' || S[e + CD + s] > 0) continue;
        const g = gaugeNeed(G.inst[k]); if (g > 0 && S[e + GAU] < g) continue; if (d.type === 'cord' && S[e + BKT] > 0) continue;
      }
      if (d.type === 'dash' && S[e + DCH] <= 0) continue; if (hv && jk < 0 && d.type !== 'shot' && d.type !== 'boomer' && d.type !== 'pop' && d.type !== 'keys' && d.type !== 'laser' && d.type !== 'cannon') continue; // 高くういている間は、なぐっても とどかない
      const rg = rangeOf(d); if (gap < rg[0] || gap > rg[1]) continue; if (d.type === 'panel' && gap < 3.2 && stunned < 26 && orec < 26 && jk < 0) continue;
      const su = d.f ? d.f[0] : 8, proj = d.type === 'shot' || d.type === 'boomer' || d.type === 'lob' || d.type === 'hanabi' || d.type === 'hole' || d.type === 'cannon' || d.type === 'surge';
      let pr = clamp(1.06 - su * 0.018, 0.35, 0.95); if (proj) pr *= clamp(1.05 - gap * 0.055, 0.3, 1); if (d.type === 'gust' || d.type === 'magnet' || d.type === 'hook' || d.type === 'zip') pr = Math.min(0.95, pr + 0.1);
      if (t < MAXP && S[q + JAM] > 20) pr = Math.min(0.97, pr * 1.2); if (stunned >= su - 2) pr = 1; else if (orec >= su * 0.6) pr = Math.max(pr, 0.93);
      if (d.type !== 'ring' && d.type !== 'roll' && Math.abs(angDiff(ta, S[e + DIR])) > 700 && d.type !== 'dash' && d.type !== 'boost') pr *= 0.6;
      let val = baseDmg(d) * D[i * DS + 3] * (S[e + MWB] ? 1.4 : 1) * 0.8; if (d.sp.rust) val *= d.sp.rustMul[S[e + RST]]; if (fr && !OVERWALL[d.type === 'lob' ? 'blast' : d.type]) val *= isBoss(S[q + KIND]) ? 0.7 : 0.1; // 前からふせがれる時は、横へ回ってから打つ
      // 押し出して場外にできるか
      const push = d.type === 'combo' ? d.sp.push3 * 0.6 : d.push, kn = push * (t < MAXP ? D[t * DS + 2] : 0.3);
      if (push > 0 && t < MAXP && !G.boss) {
        const px = S[q + X] + ux * kn, pz = S[q + Z] + uz * kn, pr2 = hyp(px, pz);
        if (pr2 > S[H.R] - 0.1 && d.type !== 'lift') { // 観覧車は、場外には落とせない
          const wall = S[OF + fenceIdx(px, pz)] > 0; val += (wall ? 30 : 420) * L.push; } else val += push * 5;
      }
      // 自分が落ちないか
      const go = d.type === 'headbutt' ? (d.sp.lunge || 2.5) : d.type === 'dash' ? (d.sp.back ? 0 : d.sp.swim ? 0 : d.sp.dist + (d.sp.rise ? 1.4 : 0)) : d.type === 'charge' ? Math.min(13.9, gap + 1.5) : d.type === 'roll' ? 5 : d.type === 'boost' ? -d.sp.dist - 0.8 : 0; if (d.type === 'anchor' && t < MAXP && !G.boss && S[OF + fenceIdx(S[q + X], S[q + Z])] <= 0 && hyp(S[q + X], S[q + Z]) > S[H.R] - 2) val *= 0.7; // 錨でつなぐと、場外には落とせない
      if (go && !G.boss && !G.island) {
        const hx = x + ux * go, hz = z + uz * go; if (hyp(hx, hz) > R - 0.5 && !(fenced && S[OF + fenceIdx(hx, hz)] > 0) && rr(M) < L.edge) { if (d.type !== 'dash' || gap > d.sp.dist - 1) continue; val *= 0.5; }
        if (d.type === 'charge') { const fx = x + ux * 13.9, fz = z + uz * 13.9; if (hyp(fx, fz) > R - 0.5) pr *= 0.75; if (pr < 0.6 && stunned < 8) continue; }
      }
      if (gaugeNeedOf(G, S, e, s) > 0 && pr < 0.72 && M.full < 240 && val < 400) continue; // 必殺技は当たりそうな時まで取っておく
      if (d.sp.fragile && gap < 1.2) val *= 0.8;
      const score = (val * pr * (0.75 + rr(M) * 0.5)) / Math.sqrt((d.f ? d.f[0] + d.f[1] + d.f[2] : 30) / 30);
      if (score > bs) { bs = score; bslot = s; bdir = d.type === 'dash' || d.type === 'spring' ? 1 : d.type === 'boost' ? -1 : 0; }
    }
    if (bslot >= 0) {
      if (rr(M) < L.p) {
        btn |= 1 << bslot; if (bslot === BACK) M.org = G.inst[S[e + SL + BACK]].def.type === 'panel' ? 52 + rr(M) * 44 : 20 + rr(M) * 170; else if (bslot < 6 && G.inst[S[e + SL + bslot]].def.type === 'pump') M.org = 30 + rr(M) * 110; if (bdir === -1) { M.mv = dirTo(M, -ux, -uz); M.mvT = 5; } if (bdir === 1) { M.mv = dirTo(M, ux, uz); M.mvT = 5; if (bslot === LEGS && G.inst[S[e + SL + LEGS]].def.type === 'spring' && gap < 2.6) M.mv = gap < 0.9 ? 0 : M.mv + 64; }
        M.wait = L.wait[0] + rr(M) * (L.wait[1] - L.wait[0]);
      } else M.wait = 6 + rr(M) * L.wait[0];
    } else if (gap > 0.9 && gap < 2.6 && hasJump(G, S, e) && rr(M) < L.jump * 0.25 && armReady(G, S, e, 0) >= 0 && r < R - 2) { // とびこみ
      M.press = BTN.LEGS; M.airAtk = 1; M.mvJ = 1;
    }
  }

  // --- 動く ---
  if (M.sideT-- <= 0) { M.side = rr(M) < 0.5 ? -1 : 1; M.sideT = 40 + rr(M) * 100; }
  if (M.mvT-- <= 0) {
    M.mvT = L.think + rr(M) * L.think * 0.8;
    let want = 1.0, any = false, best = 0;
    for (const s of CSLOT) {
      if (s === 6) { if (!D[i * DS + 9]) { want = 0.3; any = true; } continue; }
      const k = S[e + SL + s]; if (k < 0) continue; const d = G.inst[k].def; if (d.type === 'passive' || d.type === 'shield' || d.type === 'wind' || (d.type === 'dash' && s === LEGS)) continue;
      if (S[e + CD + s] > 20) continue; const g = gaugeNeed(G.inst[k]); if (g > 0 && S[e + GAU] < g) continue;
      const rg = rangeOf(d), v = baseDmg(d) * (rg[1] > 3 ? 1.25 : 1); if (v > best) { best = v; want = rg[0] + (rg[1] - rg[0]) * (rg[1] > 3 ? 0.62 : 0.5); any = true; }
    }
    if (!any) want = 3.6;
    let ap = clamp((gap - want) * 0.9, -1, 1); if (S[q + INV] > 10 && gap < 3) ap = -0.7;
    if (S[q + STUN] > 6 && any) ap = 1; if (S[e + JAM] > 0) ap = gap < 5 ? -0.9 : 0; else if (hv) ap = jk >= 0 ? clamp((gap - 0.5) * 0.9, -0.6, 1) : clamp((gap - 3) * 0.6, -0.8, 0.8); // 混線している間は、にげる
    let st = (Math.abs(ap) < 0.45 ? 0.85 : 0.35) * M.side * L.aim; if (fr && rnd(M.k, f >> 7, t, 79) < L.av) { ap = clamp((gap - 1.1) * 0.8, -0.8, 0.8); st = -fr * 1.25; } // 前からの攻撃をふせぐ相手は、後ろへ回る
    mx = ux * ap + uz * st; mz = uz * ap - ux * st;
    if (!G.boss && !G.island && L.push > 0.3) { // 相手を端の側に置くように回りこむ
      const ox = S[q + X], oz = S[q + Z], ol = hyp(ox, oz); if (ol > R * 0.3) { const k = (want + 1) / ol, gx = ox - ox * k - x, gz = oz - oz * k - z, gl = hyp(gx, gz) || 1, w = 0.75 * L.push * clamp(ol / R, 0, 1); mx += (gx / gl) * w; mz += (gz / gl) * w; }
    }
    // 落ちているパーツを取りに行く
    const it = wantItem(G, S, i, e, x, z, t); if (it >= 0 && rr(M) < L.item) { const p = OI + it * IS, ix = S[p + 2] - x, iz = S[p + 3] - z, il = hyp(ix, iz) || 1; mx = mx * 0.25 + (ix / il) * 1.3; mz = mz * 0.25 + (iz / il) * 1.3; }
    // 端から離れる
    if (!G.island && r > 0.5) {
      const m = G.boss ? 1.2 : fenced ? 1.6 : 3.2, w = clamp((r - (R - m)) / (m * 0.6), 0, 2) * L.edge * (fenced ? 0.6 : 1.5) + (r > hyp(S[q + X], S[q + Z]) && r > R * 0.5 ? 0.3 * L.edge : 0);
      mx -= (x / r) * w; mz -= (z / r) * w;
      if (r > R - 0.9 && !fenced && !act && S[e + DCH] > 0 && rr(M) < L.edge * 0.5 && S[e + SL + LEGS] >= 0 && G.inst[S[e + SL + LEGS]].def.type === 'dash' && !G.inst[S[e + SL + LEGS]].def.sp.back && S[e + CD + LEGS] <= 0) { M.press = BTN.LEGS; mx = -x; mz = -z; }
    }
    if (G.stage.coast && !G.boss && tf >= 0) { const c = coasterAt(G, tf); if (c[0] && (c[0] === 2 || c[1] > L.react * 1.5)) { const sx = SIN[c[2]], cz = COS[c[2]], pe = x * cz - z * sx - c[3]; if (Math.abs(pe) < 1.7 && rnd(M.k, (tf / G.stage.coastT) | 0, 3, 81) < L.av) { const s = pe < 0 ? -1 : 1; mx = mx * 0.3 + cz * s * 1.6; mz = mz * 0.3 - sx * s * 1.6; } } } // コースターの通り道から、はなれる
    // 薬品の床と、びっくり箱をよける
    for (let j = 0; j < MAXB; j++) { const b = OB + j * BS; if ((S[b] !== BK.BOX || S[b + 13] & 16) && (S[b] !== BK.POT || S[b + 17]) || !foe(G, S[b + 1], i) || rnd(M.k, j, Math.round(S[b + 9]), 78) > L.av * 0.9) continue; const px = x - S[b + 3], pz = z - S[b + 5], pl = hyp(px, pz) || 1; if (pl < 2.6) { const w = pl < 1.9 ? 1.6 : 0.8; mx += (px / pl) * w - (pz / pl) * M.side * 0.7; mz += (pz / pl) * w + (px / pl) * M.side * 0.7; } }
    for (let j = 0; j < MAXB; j++) { const b = OB + j * BS, k = S[b]; if ((k !== BK.SAT && k !== BK.STAR && !(k === BK.HOLE && S[b + 14])) || !foe(G, S[b + 1], i) || rnd(M.k, j, S[b + 1], 82) > L.av * 1.1) continue; const px = x - S[b + 3], pz = z - S[b + 5], pl = hyp(px, pz) || 0.1, w = k === BK.HOLE ? PARTS[S[b + 2]].sp.pull + 0.4 : S[b + 11] + 1.5; if (pl < w) { const g = k === BK.SAT ? 2.2 : 1.7; mx += (px / pl) * g; mz += (pz / pl) * g; } } // 光の柱・流れ星の印・ブラックホールから、はなれる
    for (let j = 0; j < MAXB; j++) { const b = OB + j * BS; if (S[b] !== BK.POOL || !foe(G, S[b + 1], i)) continue; const px = x - S[b + 3], pz = z - S[b + 5], pl = hyp(px, pz) || 1; if (pl < S[b + 11] + 1) { mx += (px / pl) * 1.2; mz += (pz / pl) * 1.2; } }
    M.mv = hyp(mx, mz) > 0.22 ? dirTo(M, mx, mz) : 0;
    const lk = S[e + SL + LEGS]; if (lk >= 0 && G.inst[lk].def.sp.mirror && M.mv && rr(M) < 0.09) M.mv = 1 + ((64 - (M.mv - 1)) & 63); // あべこべ靴でまちがえる
  }
  out[o] = M.mv;
  if (G.mobs) { // 敵とボスの攻撃をよける
    const v = G.mobs.avoid(G, S, i, M, L); if (v) {
      btn &= BTN.BACK; const ready = free && !act && !(S[e + PREV] & BTN.LEGS); if (v[2] && hasJump(G, S, e) && ready) M.press = BTN.LEGS;
      if (v[0] || v[1]) { let vx = v[0], vz = v[1]; if (r > R - 2) { vx -= (x / r) * 0.9; vz -= (z / r) * 0.9; } out[o] = dirTo(M, vx, vz); M.mv = out[o]; M.mvT = 2; if (v[3] && ready && !M.press && !onAir && S[e + DCH] > 0 && S[e + SL + LEGS] >= 0 && G.inst[S[e + SL + LEGS]].def.type === 'dash' && S[e + CD + LEGS] <= 0) btn |= BTN.LEGS; }
    }
  }
  if (M.press) { if (S[e + PREV] & M.press) btn &= ~M.press; else { if (M.press === BTN.LEGS && !(r > R - 0.9 && !fenced)) { if (M.airAtk && M.mvJ) { M.mvJ = 0; M.mv = 0; out[o] = 0; S[e + LAND] || (M.leap = 1); } else out[o] = 0; } btn |= M.press; M.press = 0; } } else if (M.leap && onAir) { out[o] = dirTo(M, ux, uz); M.mv = out[o]; M.mvT = 12; M.leap = 0; }
  // バネで跳んでいる間は、相手の真上に落ちるように動く
  if (onAir && act === LEGS + 1 && S[e + SL + LEGS] >= 0 && G.inst[S[e + SL + LEGS]].def.type === 'spring') {
    const vy = S[e + VY], gr = G.stage.grav && !G.boss && tf >= 0 ? 25 * gravAt(G, tf)[2] : 25, left = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * gr * S[e + Y]))) / gr + 0.02, wx = dx + S[q + VX] * left * 0.6 - S[e + VX] * left, wz = dz + S[q + VZ] * left * 0.6 - S[e + VZ] * left;
    out[o] = hyp(wx, wz) > 0.35 ? dirTo(M, wx, wz) : 0; M.mv = out[o]; M.mvT = 1;
  }
  { const k = S[e + SL + BACK]; if (S[e + Y] < -0.05 && !G.island && k >= 0 && G.inst[k].def.type === 'float') { if (S[e + BKT] <= 0 && S[e + CD + BACK] <= 0) btn = S[e + PREV] & BTN.BACK ? 0 : BTN.BACK; else btn &= ~BTN.BACK; out[o] = dirTo(M, -x, -z); } else if (S[e + Y] < -0.05 && !G.island && k >= 0 && G.inst[k].def.type === 'boost' && S[e + CD + BACK] <= 0) { btn = S[e + PREV] & BTN.BACK ? 0 : BTN.BACK; out[o] = dirTo(M, -x, -z); } } // 場外に落ちかけた時の風船とブースター
  // 場外に落ちかけた時のバネ
  if (S[e + Y] < -0.1 && S[e + SL + LEGS] >= 0 && G.inst[S[e + SL + LEGS]].def.type === 'spring') { btn = S[e + PREV] & BTN.LEGS ? 0 : BTN.LEGS; out[o] = dirTo(M, -x, -z); }
  else if (r > S[H.R] - 0.2 && !G.island && !fenced) out[o] = dirTo(M, -x, -z);
  if (act === LEGS + 1 && S[e + SL + LEGS] >= 0 && G.inst[S[e + SL + LEGS]].def.sp.steer) out[o] = dirTo(M, ux, uz); // 走りながら相手の方へ曲がる
  if (btn & ~BTN.BACK && (S[e + PREV] & btn & ~BTN.BACK)) btn &= ~(S[e + PREV] & ~BTN.BACK) | hold; // 押し直しになるように離す（ポンプは押したまま）
  out[o + 1] = btn; out[o + 2] = t + 1;
}
const CSLOT = [HEAD, ARMR, ARML, BACK, LEGS, 6];
const gaugeNeedOf = (G, S, e, s) => { if (s === 6) return 0; const k = S[e + SL + s]; return k < 0 ? 0 : gaugeNeed(G.inst[k]); };
function hasJump(G, S, e) { const k = S[e + SL + LEGS]; return k >= 0 && G.inst[k].def.type === 'dash' && G.inst[k].def.sp.jump >= 0.9 && S[e + Y] <= 0.02; }
function armReady(G, S, e) { for (const s of [ARMR, ARML]) { const k = S[e + SL + s]; if (k >= 0 && S[e + CD + s] <= 0) return s; } return -1; }
function dirTo(M, mx, mz) { return 1 + (((angOf(mx, mz) + 128) >> 8) << 2) % 64; } // 16方向
function wantItem(G, S, i, e, x, z, t) {
  let best = -1, bs = 6.5; const q = OE + t * ES;
  for (let k = 0; k < G.inst.length; k++) {
    const p = OI + k * IS; if (S[p] !== 1 && !(S[p] === 2 && S[p + 4] < 30)) continue;
    const kind = G.inst[k].def.kind, empty = kind === K_ARM ? S[e + SL + ARMR] < 0 || S[e + SL + ARML] < 0 : S[e + SL + kind] < 0; if (!empty) continue;
    const d = hyp(S[p + 2] - x, S[p + 3] - z), od = hyp(S[p + 2] - S[q + X], S[p + 3] - S[q + Z]);
    const c = d + (od < d ? 1.5 : 0) - (PART_VAL[G.inst[k].id] || 1); if (c < bs) { bs = c; best = k; }
  }
  return best;
}
function cpuPick(G, S, i, M, out, o) { // 相棒戦の最初の15秒
  const e = OE + i * ES, x = S[e + X], z = S[e + Z];
  if (M.itemT-- <= 0) {
    M.itemT = 24 + rr(M) * 20; let bs = 0.02; M.item = -1; const keep = G.cfg.players[i].buddySlot;
    for (let k = 0; k < G.inst.length; k++) {
      const p = OI + k * IS; if (S[p] !== 1) continue; const q = G.inst[k], s = slotFor(G, S, i, k), c = S[e + SL + s];
      let sl = s; if (sl === keep && q.def.kind === K_ARM) { sl = sl === ARMR ? ARML : ARMR; } if (sl === keep) continue;
      const cur = S[e + SL + sl]; if (q.def.kind === K_ARM && sl !== s && cur >= 0) continue;
      const gain = (PART_VAL[q.id] || 1) - (c >= 0 ? PART_VAL[G.inst[c].id] || 1 : 0.3) + (rr(M) - 0.5) * 0.3 * (2 - M.lv.item); if (gain <= 0.05) continue;
      const v = gain / (hyp(S[p + 2] - x, S[p + 3] - z) + 2.5); if (v > bs) { bs = v; M.item = k; }
    }
  }
  if (M.item >= 0 && S[OI + M.item * IS] === 1) {
    const p = OI + M.item * IS, dx = S[p + 2] - x, dz = S[p + 3] - z, d = hyp(dx, dz);
    if (d > 0.5) out[o] = dirTo(M, dx, dz); if (d < 1.0 && nearItem(G, S, i) === M.item) { out[o + 1] = (S[H.F] & 7) < 3 ? BTN.SWAP : 0; if (out[o + 1]) M.itemT = Math.min(M.itemT, 6); }
  } else { const r = hyp(x, z); if (r > G.floor.spawn + 0.6) out[o] = dirTo(M, -x, -z); }
}