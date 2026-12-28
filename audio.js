// ============================================================
//  ポンコツ天下一  音（ファイルを使わず、全部その場で計算して作る）
//   前半＝音を作る計算（裏の作業係 Worker の中で動く）　後半＝鳴らす係（ゲームから呼ぶ）
//   曲や効果音を足す時：S に1行、SONG に1曲ぶんを足すだけ
// ============================================================
const SR = 32000, { sin, cos, exp, tan, min, max, abs, floor, pow, PI, sqrt, round, ceil, log, tanh } = Math, TAU = PI * 2;
let sd = 1; const rnd = () => (sd = (sd * 48271) % 2147483647) / 2147483647, nz = () => rnd() * 2 - 1, R = (a, b) => a + (b - a) * rnd();
const B = (s) => new Float32Array(ceil(s * SR)), LP = 0, BP = 1, HP = 2, SAW = 1, SQ = 2, TRI = 3, PUL = 4, ORG = 5;

// ---------- 音のもと ----------
const blep = (t, d) => { if (t < d) { t /= d; return t + t - t * t - 1; } if (t > 1 - d) { t = (t - 1) / d; return t * t + t + t + 1; } return 0; };
const wave = (w, p, d) => (w === SAW ? 2 * p - 1 - blep(p, d) : w === SQ ? (p < 0.5 ? 1 : -1) + blep(p, d) - blep((p + 0.5) % 1, d) : w === TRI ? 4 * abs(p - 0.5) - 1 : w === PUL ? (p < 0.25 ? 1.5 : -0.5) + blep(p, d) - blep((p + 0.75) % 1, d) : w === ORG ? 0.6 * sin(TAU * p) + 0.35 * sin(TAU * 2 * p) + 0.22 * sin(TAU * 3 * p) + 0.14 * sin(TAU * 4 * p) + 0.08 * sin(TAU * 6 * p) : sin(TAU * p));
class Svf { // 明るさを変える「こし器」
  constructor(q = 0.7) { this.k = 1 / q; this.a = this.b = 0; this.g = this.h = 0; }
  set(f) { this.g = tan((PI * min(SR * 0.46, max(15, f))) / SR); this.h = 1 / (1 + this.g * (this.g + this.k)); }
  run(x, m) { const { g, k } = this, hp = (x - (g + k) * this.a - this.b) * this.h, bp = g * hp + this.a; this.a = g * hp + bp; const lp = g * bp + this.b; this.b = g * bp + lp; return m === LP ? lp : m === BP ? bp * k : hp; }
}
// 高さの動く音。t始まり d長さ f→f2高さ w波 v大きさ a立ち上がり k減り vb,vrゆれ am,ar,ar2ふるえ lp→lp2明るさ fm,fr,fkにごり
function T(b, o) {
  const { t = 0, d = 0.2, f = 440, f2 = f, w = 0, v = 0.5, a = 0.002, k = 4, vb = 0, vr = 6, am = 0, ar = 20, ar2 = ar, fm = 0, fr = 1, fk = 6, fc = 1, q = 0.7 } = o, n0 = (t * SR) | 0, n = min(b.length - n0, (d * SR) | 0), lr = log(f2 / f), F = o.lp ? new Svf(q) : null, l2 = o.lp2 || o.lp; let p = o.ph || 0, m = 0, u = 0;
  for (let i = 0; i < n; i++) {
    const x = i / n, s = i / SR; let q0 = f * exp(lr * (fc === 1 ? x : pow(x, fc))); if (vb) q0 *= pow(2, (vb * sin(TAU * vr * s)) / 12); let md = 0; if (fm) { m += (q0 * fr) / SR; md = fm * exp(-fk * x) * sin(TAU * m); } const dt = q0 / SR; p += dt; p -= floor(p);
    let y = w ? wave(w, p, dt) : sin(TAU * p + md); if (F) { if (!(i & 15)) F.set(o.lp * pow(l2 / o.lp, x)); y = F.run(y, LP); } if (am) { u += (ar + (ar2 - ar) * x) / SR; y *= 1 - am * (0.5 + 0.5 * sin(TAU * u)); } b[n0 + i] += y * v * min(1, s / a) * exp(-k * x) * min(1, (n - i) / 96);
  } return b;
}
// ざらざらの音（風、息、くだける音）
function N(b, o) {
  const { t = 0, d = 0.2, f = 1000, f2 = f, q = 0.7, m = BP, v = 0.5, a = 0.001, k = 4, am = 0, ar = 20, ar2 = ar, fc = 1 } = o, n0 = (t * SR) | 0, n = min(b.length - n0, (d * SR) | 0), F = new Svf(q); let u = 0;
  for (let i = 0; i < n; i++) { const x = i / n; if (!(i & 15)) F.set(f * pow(f2 / f, fc === 1 ? x : pow(x, fc))); let y = F.run(nz(), m); if (am) { u += (ar + (ar2 - ar) * x) / SR; y *= 1 - am * (0.5 + 0.5 * sin(TAU * u)); } b[n0 + i] += y * v * min(1, i / SR / a) * exp(-k * x) * min(1, (n - i) / 96); } return b;
}
// たたいた時のひびき。L=[[高さ, 大きさ, 長さ(秒)],…]
function M(b, t, v, L) {
  const n0 = max(0, (t * SR) | 0); for (const [f, g, d] of L) { if (f > SR * 0.45 || f < 20) continue; const w = (TAU * f) / SR, r = exp(-6.9 / (d * SR)), c = 2 * r * cos(w), r2 = r * r, n = min(b.length - n0, (d * 1.05 * SR) | 0), A = g * v; let y2 = 0, y1 = r * sin(w); for (let i = 1; i < n; i++) { b[n0 + i] += y1 * A; const y = c * y1 - r2 * y2; y2 = y1; y1 = y; } } return b;
}
const bar = (f, d = 0.3, g = 1) => [[f, g, d], [f * 2.756, g * 0.42, d * 0.5], [f * 5.404, g * 0.2, d * 0.26], [f * 8.933, g * 0.08, d * 0.15]]; // 鉄琴
const bell = (f, d = 1, g = 1) => [[f * 0.5, g * 0.3, d * 1.1], [f, g, d], [f * 1.19, g * 0.45, d * 0.75], [f * 1.5, g * 0.3, d * 0.65], [f * 2, g * 0.5, d * 0.55], [f * 2.52, g * 0.28, d * 0.4], [f * 3.01, g * 0.2, d * 0.32], [f * 4.2, g * 0.15, d * 0.22], [f * 5.43, g * 0.1, d * 0.16]]; // つりがね
const junk = (f, n, d) => { const o = []; let r = 1; for (let i = 0; i < n; i++) { o.push([f * r, R(0.55, 1) / (1 + i * 0.22), (d * R(0.45, 1)) / (1 + i * 0.13)]); r += R(0.28, 0.85) * (1 + i * 0.05); } return o; }; // 鉄くず
const bits = (b, n, t0, t1, f0, f1, v, d = 0.1, k = 3) => { for (let i = 0; i < n; i++) { const x = pow(rnd(), 1.4); M(b, t0 + (t1 - t0) * x, v * (1 - 0.7 * x) * R(0.5, 1), junk(R(f0, f1), k, d * R(0.5, 1.3))); } return b; }; // 飛びちる破片
const glass = (b, n, t0, t1, f0, f1, v, d = 0.14) => { for (let i = 0; i < n; i++) { const x = pow(rnd(), 1.5); M(b, t0 + (t1 - t0) * x, v * (1 - 0.6 * x) * R(0.4, 1), bar(R(f0, f1), d * R(0.4, 1.4))); } return b; };
const drive = (b, g) => { const k = 1 / tanh(g); for (let i = 0; i < b.length; i++) b[i] = tanh(b[i] * g) * k; return b; };
const cut = (b, f, m, q) => { const F = new Svf(q); F.set(f); for (let i = 0; i < b.length; i++) b[i] = F.run(b[i], m); return b; };
function rev(b, sec, mix, dm = 0.35) { // 小さな部屋のひびき
  const n = b.length, o = new Float32Array(n); for (const d0 of [0.0297, 0.0371, 0.0411, 0.0437, 0.0533, 0.0617]) { const L = (d0 * SR) | 0, z = new Float32Array(L), g = pow(10, (-3 * d0) / sec); let j = 0, l = 0; for (let i = 0; i < n; i++) { const y = z[j]; l += (y - l) * (1 - dm); z[j] = b[i] + l * g; o[i] += y; if (++j >= L) j = 0; } }
  for (const d0 of [0.005, 0.0017, 0.0126]) { const L = (d0 * SR) | 0, z = new Float32Array(L); let j = 0; for (let i = 0; i < n; i++) { const y = z[j], x = o[i] + y * 0.6; z[j] = x; o[i] = y - x * 0.6; if (++j >= L) j = 0; } } for (let i = 0; i < n; i++) b[i] += o[i] * mix * 0.3; return b;
}
// 耳で感じる大きさ（低い音を軽く、2kHzより上を重く見る）。いちばん大きい60ミリ秒の値
export function loud(b, win = 0.06, all) { const h = new Svf(0.6), s = new Svf(0.7), W = (win * SR) | 0; h.set(75); s.set(1700); let m = 0, a = 0, c = 0, tot = 0; for (let i = 0; i < b.length; i++) { const x = h.run(b[i], HP), y = x + 0.58 * s.run(x, HP); a += y * y; tot += y * y; if (++c >= W || i === b.length - 1) { m = max(m, a / max(c, W * 0.5)); a = 0; c = 0; } } return 10 * Math.log10((all ? tot / b.length : m) + 1e-12); }
// iPad の小さなスピーカーは低い音が出ない。低い音ばかりの時は、その倍音（耳が低い音だと感じる）を足す
function fat(b) { const c = Float32Array.from(b); cut(c, 210, HP); cut(c, 210, HP); const d = loud(c) - loud(b); if (d > -4) return b; const l = Float32Array.from(b); cut(l, 170, LP); let p = 0; for (const x of l) p = max(p, abs(x)); for (let i = 0; i < l.length; i++) { const x = l[i] / p; l[i] = tanh(3.4 * x) + 0.8 * abs(x); } cut(l, 230, HP); cut(l, 230, HP); cut(l, 1100, LP); const g = pow(10, (loud(b) - 3.6 - loud(l)) / 20); for (let i = 0; i < b.length; i++) b[i] += l[i] * g; return b; }
function level(b, db) { cut(b, 22, HP); fat(b); const g = pow(10, (db - loud(b)) / 20); let p = 0; for (let i = 0; i < b.length; i++) { b[i] *= g; p = max(p, abs(b[i])); } if (p > 0.92) for (let i = 0; i < b.length; i++) { const x = b[i], y = abs(x); if (y > 0.6) b[i] = Math.sign(x) * (0.6 + 0.38 * tanh((y - 0.6) / 0.38)); } return b; } // とび出た所はやわらかくつぶす
const hz = (m) => 440 * pow(2, (m - 69) / 12);

// ---------- 効果音。名前: () => [波, 大きさ(dB)] ----------
const seq = (a, f) => a.forEach((x, i) => f(x, i));
const chordS = (b, t, d, ms, v, o = {}) => { for (const m of ms) for (const dt of [-0.07, 0.07]) T(b, { t, d, f: hz(m + dt), w: SAW, v, a: 0.012, k: 2.2, lp: 3400, lp2: 900, ...o }); };
const S = {
  // ---- 画面のボタンと合図 ----
  tap: () => { const b = B(0.09); M(b, 0, 0.9, [[760, 1, 0.05], [1730, 0.5, 0.03], [3100, 0.3, 0.02]]); N(b, { d: 0.008, f: 5000, m: HP, v: 0.35 }); return [b, -21]; },
  target: () => { const b = B(0.16); T(b, { d: 0.05, f: 1047, w: SQ, lp: 3200, v: 0.4, k: 1 }); T(b, { t: 0.055, d: 0.08, f: 1568, w: SQ, lp: 3600, v: 0.4, k: 2 }); return [b, -21]; },
  ready: () => { const b = B(0.9); M(b, 0, 0.6, bar(1319, 0.5)); M(b, 0.085, 0.7, bar(1976, 0.7)); M(b, 0.17, 0.2, bar(3951, 0.4)); return [rev(b, 0.6, 0.3), -15]; },
  ready2: () => { const b = B(1.15); seq([0, 0.17, 0.32, 0.45, 0.56, 0.65, 0.73, 0.8, 0.86], (t, i) => { const v = 0.35 + i * 0.08; T(b, { t, d: 0.2, f: 150, f2: 66, v, k: 4 }); N(b, { t, d: 0.05, f: 900, m: LP, v: v * 0.6 }); }); return [drive(b, 1.4), -13]; },
  go: () => { const b = B(1.5); M(b, 0, 0.5, bell(880, 1.3)); M(b, 0.13, 0.42, bell(880, 1.2)); T(b, { d: 0.36, f: 130, f2: 42, v: 1 }); chordS(b, 0, 0.5, [60, 67, 72, 76], 0.09); N(b, { d: 0.5, f: 4200, m: HP, v: 0.22 }); return [rev(b, 0.7, 0.2), -10]; },
  count: () => { const b = B(0.16); T(b, { d: 0.13, f: 1175, v: 0.7, k: 2 }); T(b, { d: 0.09, f: 2350, v: 0.2, k: 3 }); return [b, -17]; },
  win: () => { // 勝ち
    const b = B(3); const st = 0.105; seq([[0, 2, 72, 64], [2, 2, 76, 67], [4, 3, 79, 72], [7, 1, 76, 67], [8, 3, 81, 77], [11, 1, 83, 79], [12, 13, 84, 79]], ([s, l, m, h]) => { for (const [x, v] of [[m, 0.2], [h, 0.13], [m - 12, 0.13]]) for (const dt of [-0.06, 0.06]) T(b, { t: s * st, d: l * st + 0.05, f: hz(x + dt), w: SAW, v, a: 0.015, k: l > 8 ? 1.8 : 0.7, lp: 3800, lp2: 1500, vb: l > 8 ? 0.12 : 0 }); M(b, s * st, 0.16, bar(hz(m + 12), 0.4)); });
    seq([[0, 48], [4, 43], [8, 53], [11, 43], [12, 48]], ([s, m]) => { T(b, { t: s * st, d: 0.35, f: hz(m), f2: hz(m) * 0.97, w: TRI, v: 0.5, k: 3 }); T(b, { t: s * st, d: 0.18, f: 130, f2: 55, v: 0.5 }); }); N(b, { t: 12 * st, d: 1.3, f: 5000, m: HP, v: 0.24, k: 4 }); glass(b, 12, 12 * st, 12 * st + 0.7, 2600, 5200, 0.1, 0.3); return [rev(b, 1.1, 0.28), -11.5]; },
  lose: () => { // 負け（トホホ）
    const b = B(2.9); seq([[0, 0.27, 67, 66.6], [0.3, 0.12, 65, 65], [0.44, 0.36, 63, 62.6], [0.84, 0.36, 62, 61.4], [1.24, 0.95, 60, 57]], ([t, d, m, m2], i) => { for (const dt of [-0.08, 0.08]) T(b, { t, d, f: hz(m + dt), f2: hz(m2 + dt), fc: 3, w: SAW, v: 0.28, a: 0.03, k: i > 3 ? 1.6 : 0.5, lp: 700, lp2: i > 3 ? 420 : 1500, q: 2.2, vb: i > 3 ? 0.35 : 0.05, vr: 5 }); T(b, { t, d: d * 0.8, f: hz(m - 24), w: TRI, v: 0.35, k: 2 }); }); M(b, 1.75, 0.35, bell(1318, 1.1)); return [rev(b, 0.9, 0.25), -13.5]; },
  nice: () => { const b = B(0.9); seq([1568, 2093, 3136], (f, i) => M(b, i * 0.08, 0.5, bar(f, 0.4 + i * 0.12))); return [rev(b, 0.6, 0.3), -17]; },
  notice: () => { const b = B(0.36); T(b, { d: 0.07, f: 392, w: SQ, lp: 1700, v: 0.5, k: 0.6 }); T(b, { t: 0.08, d: 0.22, f: 587, w: SQ, lp: 1900, v: 0.5, k: 2, vb: 0.25, vr: 11 }); return [b, -17]; },
  // ---- なぐる・当たる ----
  hit1: () => { const b = B(0.18); T(b, { d: 0.09, f: 200, f2: 80, v: 0.8, k: 3 }); N(b, { d: 0.05, f: 1900, f2: 900, q: 1.1, v: 0.9 }); M(b, 0, 0.3, junk(R(400, 480), 5, 0.09)); return [b, -15]; },
  hit2: () => { const b = B(0.36); T(b, { d: 0.17, f: 165, f2: 56, v: 1, k: 3 }); N(b, { d: 0.09, f: 3600, f2: 600, m: LP, v: 0.8 }); M(b, 0.002, 0.42, junk(R(300, 360), 8, 0.22)); return [drive(b, 1.6), -12]; },
  hit3: () => { const b = B(0.8); T(b, { d: 0.36, f: 135, f2: 36, v: 1.1, k: 3 }); N(b, { d: 0.22, f: 6500, f2: 300, m: LP, v: 1 }); M(b, 0.003, 0.45, junk(R(190, 230), 14, 0.5)); bits(b, 8, 0.08, 0.45, 600, 1700, 0.16); return [rev(drive(b, 2), 0.4, 0.14), -9.5]; },
  guard: () => { const b = B(0.42); M(b, 0, 0.55, [[1210, 1, 0.3], [1870, 0.8, 0.26], [2890, 0.6, 0.2], [3950, 0.45, 0.15], [5300, 0.25, 0.1]]); N(b, { d: 0.02, f: 3000, m: HP, v: 0.7 }); T(b, { d: 0.07, f: 240, f2: 120, v: 0.5 }); return [b, -14]; },
  gbreak: () => { const b = B(0.95); T(b, { d: 0.28, f: 160, f2: 42, v: 0.9 }); M(b, 0, 0.45, junk(520, 11, 0.4)); glass(b, 22, 0, 0.42, 2000, 5600, 0.26); T(b, { d: 0.42, f: 940, f2: 120, w: TRI, v: 0.4, k: 2 }); N(b, { d: 0.12, f: 3000, m: HP, v: 0.7 }); return [rev(drive(b, 1.5), 0.5, 0.18), -10]; },
  break: () => { // 部位が外れる「ガシャン！」
    const b = B(1.35); N(b, { d: 0.022, f: 2500, m: HP, v: 1.1, k: 2 }); T(b, { d: 0.26, f: 215, f2: 42, v: 1.15, k: 3 }); M(b, 0.004, 0.4, junk(R(255, 300), 22, 0.62)); N(b, { d: 0.3, f: 3300, f2: 1500, q: 0.6, v: 0.65, k: 5 }); T(b, { t: 0.03, d: 0.34, f: 290, f2: 1300, v: 0.24, vb: 1.8, vr: 27, k: 1.6 }); bits(b, 13, 0.14, 0.8, 650, 2300, 0.24, 0.13, 4); let t = 0.62; for (let i = 0; i < 11; i++) { M(b, t, 0.1 * (1 - i / 13), bar(R(2300, 2700), 0.05)); t += 0.062 - i * 0.0042; } return [rev(drive(b, 1.7), 0.5, 0.16), -8.8]; },
  shatter: () => { const b = B(0.8); N(b, { d: 0.05, f: 5000, m: HP, v: 0.7 }); glass(b, 28, 0, 0.5, 2100, 5800, 0.32, 0.16); return [rev(b, 0.4, 0.16), -14]; },
  attach: () => { // 合体「ガチャン！キュイーン」
    const b = B(1.15); T(b, { d: 0.13, f: 165, f2: 1000, w: SAW, lp: 2600, v: 0.32, a: 0.01, k: 0.3 }); T(b, { t: 0.125, d: 0.24, f: 145, f2: 48, v: 1 }); M(b, 0.125, 0.45, junk(350, 12, 0.3)); N(b, { t: 0.125, d: 0.05, f: 2500, v: 0.9 }); M(b, 0.2, 0.26, junk(610, 8, 0.18)); chordS(b, 0.14, 0.62, [57, 64, 69, 76], 0.085, { k: 2.6, lp: 2800 }); seq([1760, 2637, 3520], (f, i) => M(b, 0.17 + i * 0.045, 0.2, bar(f, 0.5))); return [rev(b, 0.7, 0.22), -10]; },
  boom: () => { const b = B(1.3); N(b, { d: 1.1, f: 4600, f2: 110, m: LP, v: 1.2, k: 4.4 }); T(b, { d: 0.7, f: 98, f2: 27, v: 1.1, k: 3.4 }); N(b, { d: 0.3, f: 1000, f2: 220, v: 0.6 }); bits(b, 10, 0.12, 0.8, 300, 1100, 0.12); return [rev(drive(b, 2.2), 0.7, 0.14), -9]; },
  ko: () => { const b = B(1.7); N(b, { d: 0.8, f: 5200, f2: 160, m: LP, v: 1.1, k: 4.4 }); T(b, { d: 0.5, f: 120, f2: 30, v: 1.1, k: 3 }); M(b, 0.01, 0.34, junk(230, 20, 0.8)); T(b, { t: 0.05, d: 1.1, f: 440, f2: 46, w: SAW, lp: 1500, lp2: 260, v: 0.34, k: 1.4 }); bits(b, 18, 0.15, 1.1, 420, 2000, 0.2, 0.14, 4); return [rev(drive(b, 1.8), 0.7, 0.18), -8.5]; },
  ringout: () => { // 場外！
    const b = B(2.1); T(b, { d: 0.9, f: 92, f2: 26, v: 1.2, k: 3 }); N(b, { d: 1, f: 5600, f2: 150, m: LP, v: 1, k: 4.6 }); N(b, { t: 0.05, d: 1.9, f: 820, f2: 1150, q: 0.6, v: 0.34, a: 0.3, k: 1.7, am: 0.25, ar: 9, ar2: 13 }); N(b, { t: 0.08, d: 1.8, f: 2300, q: 0.9, v: 0.13, a: 0.35, k: 1.9 }); for (const m of [55, 62, 67, 71]) T(b, { t: 0.02, d: 0.7, f: hz(m), f2: hz(m + 5), fc: 0.4, w: SAW, lp: 3200, lp2: 1200, v: 0.1, a: 0.02, k: 1.8 }); N(b, { d: 1.2, f: 5200, m: HP, v: 0.26, k: 4 }); return [rev(drive(b, 1.6), 1, 0.22), -8.5]; },
  // ---- うごき ----
  swing1: () => [N(B(0.13), { d: 0.12, f: R(850, 1000), f2: R(2500, 3000), q: 1.6, a: 0.03, k: 2.5, v: 0.9 }), -20],
  swing2: () => [N(B(0.19), { d: 0.18, f: R(620, 740), f2: R(2100, 2500), q: 1.4, a: 0.05, k: 2.5, v: 0.9 }), -18],
  swing3: () => { const b = B(0.34); N(b, { d: 0.31, f: 320, f2: 1650, q: 1.2, a: 0.09, k: 2.6, v: 1 }); T(b, { d: 0.26, f: 105, f2: 62, v: 0.4, a: 0.06, k: 2 }); return [b, -15.5]; },
  windup: () => { const b = B(0.3); N(b, { d: 0.29, f: 240, f2: 950, q: 1.6, a: 0.2, k: 0.4, v: 0.8 }); T(b, { d: 0.28, f: 68, f2: 132, w: TRI, a: 0.2, k: 0.4, v: 0.4 }); return [b, -20]; },
  dash: () => { const b = B(0.28); N(b, { d: 0.25, f: 480, f2: 2500, a: 0.03, k: 3, v: 0.9 }); N(b, { d: 0.14, f: 500, m: LP, v: 0.7 }); return [b, -17]; },
  jump: () => { const b = B(0.17); T(b, { d: 0.14, f: 205, f2: 570, w: TRI, v: 0.6, k: 1.6 }); N(b, { d: 0.12, f: 900, f2: 1900, v: 0.25, a: 0.02 }); return [b, -20]; },
  spring: () => { const b = B(0.62); T(b, { d: 0.58, f: 150, f2: 250, w: TRI, vb: 5, vr: 13, v: 0.6, k: 3.2 }); T(b, { d: 0.4, f: 300, f2: 500, vb: 5, vr: 13, v: 0.25, k: 4 }); M(b, 0, 0.2, junk(700, 4, 0.08)); return [b, -15]; },
  land: () => { const b = B(0.15); T(b, { d: 0.11, f: 135, f2: 54, v: 0.8 }); N(b, { d: 0.1, f: 950, m: LP, v: 0.6 }); return [b, -21]; },
  stomp: () => { const b = B(0.9); T(b, { d: 0.45, f: 112, f2: 31, v: 1.2, k: 3 }); N(b, { d: 0.3, f: 2700, f2: 190, m: LP, v: 0.9 }); M(b, 0, 0.26, junk(150, 8, 0.32)); bits(b, 9, 0.06, 0.55, 220, 760, 0.16); return [drive(b, 1.9), -10]; },
  step: () => { const b = B(0.07); M(b, 0, 0.8, [[R(215, 265), 1, 0.05], [R(480, 560), 0.6, 0.035], [1350, 0.25, 0.02]]); N(b, { d: 0.03, f: 1800, m: LP, v: 0.3 }); return [b, -25]; },
  roll2: () => { const b = B(0.09); M(b, 0, 0.8, [[R(270, 340), 1, 0.06], [720, 0.4, 0.03]]); N(b, { d: 0.05, f: 800, m: LP, v: 0.4 }); return [b, -25]; },
  clank: () => { const b = B(0.55); const f = R(540, 720); M(b, 0, 0.6, junk(f, 9, 0.28)); M(b, 0.13, 0.28, junk(f * 1.07, 7, 0.2)); M(b, 0.215, 0.13, junk(f * 1.03, 5, 0.12)); N(b, { d: 0.012, f: 2600, m: HP, v: 0.5 }); return [b, -16.5]; },
  fall: () => { const b = B(1.02); T(b, { d: 0.98, f: 1500, f2: 250, v: 0.55, a: 0.02, k: 0.9, vb: 0.12, vr: 7 }); T(b, { d: 0.98, f: 3000, f2: 500, v: 0.08, a: 0.02, k: 1.2, vb: 0.12, vr: 7 }); N(b, { d: 0.95, f: 1700, f2: 420, q: 2, v: 0.14, a: 0.05, k: 1 }); return [b, -17]; },
  floor: () => { const b = B(1.9); N(b, { d: 1.75, f: 560, f2: 110, m: LP, v: 1, a: 0.04, k: 2.3 }); T(b, { d: 1.3, f: 62, f2: 28, v: 0.8, k: 2.2 }); bits(b, 42, 0, 1.4, 120, 520, 0.34, 0.14); bits(b, 16, 0.05, 1.3, 600, 1500, 0.12); return [rev(drive(b, 1.7), 0.7, 0.12), -10]; },
  fence: () => { const b = B(0.75); seq([0, 0.05, 0.095, 0.17, 0.26], (t, i) => M(b, t, 0.5 * pow(0.72, i), junk(R(440, 540), 9, 0.32))); N(b, { d: 0.05, f: 2400, v: 0.8 }); T(b, { d: 0.12, f: 180, f2: 70, v: 0.7 }); return [rev(b, 0.4, 0.14), -13]; },
  warn: () => { const b = B(0.75); seq([880, 698, 880], (f, i) => T(b, { t: i * 0.235, d: 0.18, f, w: SQ, lp: 2700, v: 0.4, a: 0.006, k: 0.6 })); return [b, -15.5]; },
  // ---- 技 ----
  wind: () => { const b = B(0.62); N(b, { d: 0.58, f: 420, f2: 1250, q: 0.8, a: 0.09, k: 2.2, v: 1, am: 0.55, ar: 27, ar2: 34 }); T(b, { d: 0.5, f: 92, f2: 128, w: SAW, lp: 420, v: 0.35, a: 0.06, k: 2 }); return [b, -15]; },
  drill: () => { const b = B(0.62); T(b, { d: 0.56, f: 74, f2: 104, w: SAW, lp: 2000, v: 0.6, am: 0.45, ar: 31, k: 0.9, a: 0.02 }); T(b, { d: 0.56, f: 223, f2: 312, w: SAW, lp: 3200, v: 0.25, k: 0.9, a: 0.02 }); N(b, { d: 0.52, f: 3300, q: 1.2, v: 0.5, am: 0.85, ar: 62, k: 1 }); M(b, 0, 0.3, junk(640, 6, 0.08)); return [drive(b, 1.8), -12.5]; },
  magnet: () => { const b = B(0.62); T(b, { d: 0.5, f: 62, f2: 185, w: SAW, lp: 480, lp2: 2000, v: 0.55, a: 0.03, k: 1.2, vb: 0.3, vr: 22 }); T(b, { d: 0.4, f: 240, f2: 760, v: 0.3, a: 0.05, k: 1.4, am: 0.5, ar: 34 }); M(b, 0.35, 0.4, junk(520, 8, 0.22)); return [b, -14]; },
  chain: () => { const b = B(0.7); for (let i = 0; i < 12; i++) M(b, i * 0.031 + R(0, 0.008), R(0.28, 0.55), junk(R(1300, 3000), 4, 0.06)); M(b, 0.39, 0.5, junk(470, 8, 0.26)); T(b, { t: 0.39, d: 0.1, f: 170, f2: 70, v: 0.5 }); return [b, -14.5]; },
  rocket: () => { const b = B(1.15); N(b, { d: 1.05, f: 650, f2: 3400, m: LP, v: 1, a: 0.03, k: 2.2, fc: 0.5 }); N(b, { d: 0.9, f: 1500, f2: 2600, v: 0.5, k: 2.4 }); T(b, { d: 0.95, f: 52, f2: 116, w: SAW, lp: 600, v: 0.5, k: 1.8 }); T(b, { d: 0.2, f: 120, f2: 44, v: 0.9 }); return [drive(b, 2), -10.5]; },
  roll: () => { const b = B(0.75); N(b, { d: 0.7, f: 430, m: LP, v: 1, am: 0.7, ar: 13, k: 1.1, a: 0.03 }); T(b, { d: 0.68, f: 64, f2: 70, w: TRI, v: 0.6, am: 0.5, ar: 13, k: 1 }); for (let i = 0; i < 9; i++) M(b, i * 0.075, 0.24, junk(R(220, 300), 4, 0.07)); return [b, -14.5]; },
  throw: () => [N(B(0.42), { d: 0.4, f: 680, f2: 1600, q: 1.8, am: 0.9, ar: 16, ar2: 22, a: 0.03, k: 1.8, v: 1 }), -17.5],
  toss: () => { const b = B(0.17); T(b, { d: 0.15, f: 255, f2: 660, w: TRI, v: 0.6, k: 1.3 }); N(b, { d: 0.09, f: 1300, v: 0.35 }); return [b, -19]; },
  pop: () => { const b = B(0.11); T(b, { d: 0.075, f: 275, f2: 1000, v: 0.9, k: 1.6 }); N(b, { d: 0.007, f: 3000, m: HP, v: 0.6 }); M(b, 0.01, 0.2, [[1120, 1, 0.05], [2050, 0.4, 0.03]]); return [b, -17]; },
  cannon: () => { const b = B(1.2); T(b, { d: 0.65, f: 108, f2: 29, v: 1.25, k: 3 }); N(b, { d: 0.55, f: 5600, f2: 170, m: LP, v: 1 }); M(b, 0, 0.3, junk(170, 9, 0.55)); return [rev(drive(b, 2.2), 0.8, 0.2), -8.3]; },
  beam: () => { const b = B(0.62); for (const k of [0.995, 1.006]) T(b, { d: 0.55, f: 1400 * k, f2: 660 * k, w: SAW, lp: 5200, lp2: 2200, v: 0.26, k: 1.6, vb: 0.3, vr: 31 }); N(b, { d: 0.5, f: 3300, f2: 1200, v: 0.4, k: 2 }); T(b, { d: 0.4, f: 98, f2: 60, v: 0.5 }); return [b, -13]; },
  shock: () => { const b = B(0.46); const g = B(0.46); T(g, { d: 0.42, f: 118, f2: 96, w: SAW, v: 0.8, k: 0.6 }); N(g, { d: 0.42, f: 2300, m: HP, v: 0.8, k: 0.6 }); T(g, { d: 0.3, f: 2100, f2: 600, w: SQ, lp: 5000, v: 0.16, k: 1 }); let y = 1, L = 0; for (let i = 0; i < b.length; i++) { if (--L < 0) { y = rnd() < 0.35 ? 0.05 : R(0.5, 1); L = R(80, 420); } b[i] = g[i] * y; } return [drive(b, 1.8), -13.5]; },
  voice: () => { const b = B(0.75), g = B(0.75); T(g, { d: 0.6, f: 215, f2: 165, w: SAW, v: 0.8, a: 0.03, k: 1.1, vb: 0.4, vr: 7 }); N(g, { d: 0.5, f: 1500, v: 0.1 }); for (const [f, f2, v, q] of [[520, 860, 1, 6], [980, 1300, 0.7, 7], [2600, 2700, 0.4, 8]]) { const F = new Svf(q); for (let i = 0; i < b.length; i++) { if (!(i & 31)) F.set(f + (f2 - f) * min(1, i / (0.12 * SR))); b[i] += F.run(g[i], BP) * v; } } drive(b, 5); cut(b, 380, HP); cut(b, 3600, LP); return [rev(b, 0.8, 0.3), -11]; },
  lot: () => { const b = B(1.1); seq([1568, 1976, 2349, 3136], (f, i) => M(b, i * 0.085, 0.4, bar(f, 0.4 + i * 0.12))); for (let i = 0; i < 6; i++) M(b, 0.3 + i * 0.05, 0.12, bar(R(3000, 4200), 0.12)); return [rev(b, 0.6, 0.25), -14]; },
  miss: () => { const b = B(0.75); T(b, { d: 0.2, f: 233, f2: 208, w: SAW, lp: 500, lp2: 1200, q: 2, v: 0.5, a: 0.02, k: 0.6 }); T(b, { t: 0.23, d: 0.46, f: 185, f2: 118, w: SAW, lp: 1100, lp2: 300, q: 2, v: 0.5, a: 0.02, k: 1.4, vb: 0.3 }); return [b, -16]; },
  heal: () => { const b = B(1.25); seq([523, 659, 784, 1047, 1319], (f, i) => { M(b, i * 0.07, 0.3, bar(f * 2, 0.45)); T(b, { t: i * 0.07, d: 0.55, f, v: 0.16, a: 0.03, k: 2 }); }); return [rev(b, 0.9, 0.35), -16]; },
  sleep: () => { const b = B(1.1); T(b, { d: 0.5, f: 640, f2: 400, v: 0.5, a: 0.09, k: 1.4, vb: 0.35, vr: 5 }); T(b, { t: 0.36, d: 0.55, f: 480, f2: 285, v: 0.5, a: 0.1, k: 1.4, vb: 0.35, vr: 4.5 }); return [rev(b, 0.9, 0.35), -19]; },
  alarm: () => { const b = B(0.85); for (let i = 0; i < 16; i++) M(b, i * 0.045, 0.5, bar(i % 2 ? 2430 : 2900, 0.1)); T(b, { d: 0.72, f: 88, w: SQ, lp: 700, v: 0.12, k: 0.3 }); return [b, -14]; },
  ding: () => { const b = B(1.3); M(b, 0, 0.7, bar(2093, 1.2)); M(b, 0, 0.3, [[2100, 1, 1]]); return [b, -15.5]; },
  shield: () => { const b = B(0.5); N(b, { d: 0.16, f: 900, f2: 5400, q: 2, v: 0.7, a: 0.03, k: 1 }); M(b, 0.1, 0.34, bar(1480, 0.35)); M(b, 0.11, 0.26, bar(2217, 0.3)); return [b, -17]; },
  ult: () => { // 必殺「キュピーン！」
    const b = B(1.25); M(b, 0, 0.6, bar(1976, 0.7)); M(b, 0.012, 0.5, bar(2960, 0.6)); M(b, 0.05, 0.2, bar(3951, 0.5)); N(b, { d: 0.36, f: 380, f2: 5400, v: 0.7, a: 0.3, k: 0.2 }); T(b, { d: 0.36, f: 82, f2: 330, w: SAW, lp: 700, lp2: 3600, v: 0.36, a: 0.28, k: 0.2 }); T(b, { t: 0.34, d: 0.5, f: 125, f2: 34, v: 1.1, k: 3 }); N(b, { t: 0.34, d: 0.6, f: 4200, f2: 500, m: LP, v: 0.5 }); chordS(b, 0.34, 0.6, [64, 71, 76, 83], 0.07); return [rev(b, 0.8, 0.24), -10]; },
  fuse: () => { const b = B(0.8); N(b, { d: 0.75, f: 5200, m: HP, v: 0.45, k: 0.5, a: 0.02 }); for (let i = 0; i < 26; i++) N(b, { t: R(0, 0.7), d: 0.006, f: 3500, v: R(0.5, 1.4), k: 2 }); return [b, -19]; },
  splash: () => { const b = B(0.55); N(b, { d: 0.32, f: 650, f2: 2700, v: 0.9, a: 0.008 }); for (let i = 0; i < 10; i++) { const f = R(340, 820); T(b, { t: R(0.03, 0.38), d: R(0.05, 0.1), f, f2: f * 1.9, v: 0.32, k: 2 }); } return [b, -14]; },
  splat: () => { const b = B(0.35); N(b, { d: 0.17, f: 1500, f2: 280, m: LP, v: 1 }); T(b, { d: 0.13, f: 310, f2: 105, w: TRI, v: 0.6 }); for (let i = 0; i < 5; i++) { const f = R(260, 520); T(b, { t: R(0.06, 0.24), d: 0.06, f, f2: f * 1.7, v: 0.22, k: 2 }); } return [b, -16]; },
  sizzle: () => { const b = B(0.27); N(b, { d: 0.25, f: 4400, m: HP, v: 0.5, a: 0.02, k: 2 }); for (let i = 0; i < 9; i++) N(b, { t: R(0, 0.2), d: 0.005, f: 2800, v: R(0.5, 1.2), k: 2 }); return [b, -22]; },
  // ---- 島 ----
  coin: () => { const b = B(0.55); M(b, 0, 0.5, bar(2637, 0.25)); M(b, 0.065, 0.5, bar(3520, 0.38)); M(b, 0, 0.22, junk(1850, 4, 0.08)); return [b, -17]; },
  put: () => { const b = B(0.12); M(b, 0, 0.9, [[330, 1, 0.08], [760, 0.6, 0.05], [1600, 0.3, 0.03]]); N(b, { d: 0.02, f: 1500, m: LP, v: 0.5 }); return [b, -18]; },
  lever: () => { const b = B(0.65); for (let i = 0; i < 4; i++) M(b, i * 0.055, 0.28, junk(R(800, 1000), 4, 0.05)); M(b, 0.25, 0.55, junk(185, 11, 0.32)); T(b, { t: 0.25, d: 0.18, f: 125, f2: 48, v: 0.9 }); return [b, -13.5]; },
  dump: () => { const b = B(1.1); T(b, { d: 1.02, f: 54, f2: 78, w: SAW, lp: 520, v: 0.6, am: 0.35, ar: 23, a: 0.04, k: 0.5 }); N(b, { d: 1, f: 950, m: LP, v: 0.45, a: 0.1, k: 0.6 }); bits(b, 26, 0.15, 1, 260, 1300, 0.26, 0.1); seq([0.08, 0.42, 0.76], (t) => T(b, { t, d: 0.14, f: 1245, w: SQ, lp: 2600, v: 0.1, k: 0.4 })); return [b, -13.5]; },
  thud: () => { const b = B(1.1); T(b, { d: 0.65, f: 88, f2: 25, v: 1.3, k: 3 }); N(b, { d: 0.45, f: 2600, f2: 140, m: LP, v: 1 }); M(b, 0, 0.3, junk(130, 14, 0.55)); bits(b, 12, 0.08, 0.7, 380, 1500, 0.16); return [rev(drive(b, 2.1), 0.6, 0.14), -8.8]; },
  shutter: () => { const b = B(1.15); for (let i = 0; i < 23; i++) M(b, i * 0.036, 0.36, junk(R(340, 720), 4, 0.06)); N(b, { d: 0.86, f: 1400, f2: 2000, v: 0.35, am: 0.6, ar: 28, k: 0.4 }); M(b, 0.85, 0.5, junk(260, 10, 0.28)); return [b, -13]; },
  hold: () => { const b = B(1.25); T(b, { d: 1.2, f: 220, f2: 880, v: 0.4, a: 0.05, k: 0, am: 0.5, ar: 8, ar2: 24 }); T(b, { d: 1.2, f: 110, f2: 440, w: SAW, lp: 700, lp2: 2600, v: 0.15, a: 0.1, k: 0 }); return [b, -19]; },
  scrub: () => [N(B(0.095), { d: 0.09, f: R(1900, 3300), q: 1, a: 0.022, k: 2, v: 1 }), -22],
  heat: (k) => { const b = B(0.45), g = pow(1.17, k); for (let i = 0; i < 5; i++) M(b, i * 0.06, 0.32 + i * 0.05, junk(880 * g * (1 + i * 0.03), 4, 0.045)); T(b, { d: 0.36, f: 105 * g, f2: 165 * g, w: SAW, lp: 500, lp2: 1200, v: 0.34, a: 0.2, k: 0.2 }); return [b, -20 + k * 1.5]; },
  rise: () => { // 結果の前のため。後ろから必要な長さだけ使う
    const b = B(2.2), d = 2.18; for (const q of [0.994, 1.007]) T(b, { d, f: 92 * q, f2: 440 * q, w: SAW, lp: 380, lp2: 4200, v: 0.26, a: 1.7, k: 0, fc: 1.5 }); T(b, { d, f: 740, f2: 3300, v: 0.12, a: 1.9, k: 0, am: 0.75, ar: 7, ar2: 26, fc: 1.5 }); N(b, { d, f: 350, f2: 5600, v: 0.5, a: 2.1, k: 0, fc: 1.4 }); seq([0.55, 1, 1.38, 1.68, 1.9, 2.05], (t, i) => T(b, { t, d: 0.12, f: 84, f2: 44, v: 0.5 + i * 0.08, k: 2.5 })); return [b, -14]; },
  hammer: (k) => { const b = B(k === 2 ? 1.5 : 0.7), f = 740 * [1, 1.122, 1.335][k], z = k === 2; M(b, 0, 0.5, [[f, 1, z ? 1.1 : 0.5], [f * 1.51, 0.75, z ? 0.9 : 0.42], [f * 2.31, 0.6, 0.38], [f * 3.42, 0.45, 0.27], [f * 4.6, 0.3, 0.2], [f * 6.1, 0.18, 0.12]]); T(b, { d: 0.12, f: 190, f2: 60, v: 0.9 }); N(b, { d: 0.014, f: 3000, m: HP, v: 0.9 }); if (z) { T(b, { d: 0.55, f: 104, f2: 33, v: 1.1, k: 3 }); M(b, 0, 0.26, junk(240, 14, 0.7)); bits(b, 8, 0.06, 0.5, 1500, 3200, 0.12); rev(drive(b, 1.5), 0.9, 0.22); } return [b, [-13, -12, -8.5][k]]; },
  upok: (k) => { // 強化の成功（0:ふつう 1:+7から 2:+10から）
    const b = B([1.5, 2.3, 4.2][k]), st = 0.058; const run = k === 2 ? [60, 64, 67, 72, 76, 79, 84] : k ? [60, 64, 67, 72, 76] : [60, 64, 67, 72]; seq(run, (m, i) => { M(b, i * st, 0.3, bar(hz(m + 24), 0.45)); for (const q of [-0.05, 0.05]) T(b, { t: i * st, d: 0.11, f: hz(m + 12 + q), w: SAW, lp: 4200, v: 0.16, k: 1.4 }); }); const t0 = run.length * st;
    if (!k) { chordS(b, t0, 0.75, [60, 67, 72, 76, 79], 0.075, { k: 2.8 }); T(b, { t: t0, d: 0.3, f: 131, f2: 65, v: 0.6 }); }
    if (k === 1) { chordS(b, t0, 0.24, [65, 69, 72, 77], 0.09, { k: 0.8 }); chordS(b, t0 + 0.24, 0.24, [67, 71, 74, 79], 0.09, { k: 0.8 }); chordS(b, t0 + 0.48, 1.1, [60, 67, 72, 76, 84], 0.085, { k: 2.4 }); seq([41, 43, 36], (m, i) => T(b, { t: t0 + i * 0.24, d: i > 1 ? 0.9 : 0.24, f: hz(m), w: TRI, v: 0.5, k: 2 })); }
    if (k === 2) { seq([[68, 72, 75, 80], [70, 74, 77, 82], [72, 76, 79, 84]], (c, i) => { chordS(b, t0 + i * 0.3, i > 1 ? 2.4 : 0.32, c, 0.085, { k: i > 1 ? 1.9 : 0.6, lp: 4200, lp2: 1300 }); chordS(b, t0 + i * 0.3, i > 1 ? 2.4 : 0.32, c.map((m) => m - 12), 0.05, { k: i > 1 ? 1.9 : 0.6 }); T(b, { t: t0 + i * 0.3, d: i > 1 ? 2 : 0.3, f: hz([44, 46, 36][i]), w: TRI, v: 0.55, k: 2 }); T(b, { t: t0 + i * 0.3, d: 0.4, f: 140, f2: 45, v: 0.8 }); }); N(b, { t: t0 + 0.6, d: 2, f: 5000, m: HP, v: 0.3, k: 4 }); for (let i = 0; i < 22; i++) M(b, t0 + 0.62 + i * 0.075, 0.13, bar(hz([84, 88, 91, 96, 91, 88][i % 6] + (i > 11 ? 12 : 0)), 0.4)); }
    glass(b, 8 + k * 6, t0, t0 + 0.6, 2800, 5200, 0.07, 0.3); return [rev(b, 0.9 + k * 0.4, 0.28), [-11.5, -10.5, -9.5][k]]; },
  upbreak: () => { const b = B(2.5); N(b, { d: 0.03, f: 2200, m: HP, v: 1.2, k: 2 }); T(b, { d: 0.5, f: 130, f2: 28, v: 1.2, k: 3 }); N(b, { d: 0.8, f: 5200, f2: 150, m: LP, v: 1 }); M(b, 0.005, 0.32, junk(240, 24, 0.9)); glass(b, 18, 0.02, 0.8, 1900, 5200, 0.2); bits(b, 18, 0.2, 1.2, 380, 1900, 0.22, 0.14, 4); T(b, { t: 0.1, d: 1.2, f: 330, f2: 50, w: SAW, lp: 1000, lp2: 240, v: 0.3, k: 1.2 }); for (const m of [36, 42, 48]) T(b, { t: 0.5, d: 1.7, f: hz(m), w: SAW, lp: 620, lp2: 200, v: 0.26, a: 0.01, k: 2.6 }); return [rev(drive(b, 1.5), 1.1, 0.24), -8.8]; },
  upng: () => { const b = B(1); N(b, { d: 0.62, f: 2400, f2: 280, v: 0.7, k: 2 }); T(b, { d: 0.36, f: 310, f2: 68, w: TRI, v: 0.6, k: 1.6 }); T(b, { d: 0.14, f: 105, f2: 45, v: 0.8 }); M(b, 0.42, 0.3, junk(400, 6, 0.13)); M(b, 0.53, 0.13, junk(430, 5, 0.1)); return [b, -14]; },
  glint: (r) => { const b = B(0.95), f = 1047 * pow(1.2599, r); M(b, 0, 0.42, bar(f, 0.6)); M(b, 0.05, 0.34, bar(f * 1.5, 0.6)); if (r > 1) M(b, 0.1, 0.3, bar(f * 2, 0.7)); N(b, { d: 0.45, f: 6800, m: HP, v: 0.12 + r * 0.05, a: 0.12, k: 2 }); T(b, { d: 0.42, f: f / 4, f2: f / 2, w: SAW, lp: 1600, v: 0.08 * r, a: 0.3, k: 0.4 }); return [rev(b, 0.8, 0.3), -17 + r * 1.6]; },
  reveal: (r) => { // 中身が出る。0普通 1レア 2激レア 3伝説
    const b = B([0.9, 1.4, 2.4, 4.8][r]);
    if (r === 0) { seq([784, 1175], (f, i) => M(b, i * 0.075, 0.5, bar(f, 0.45))); T(b, { d: 0.12, f: 260, f2: 720, v: 0.4, k: 1.4 }); }
    if (r === 1) { seq([67, 71, 74, 79], (m, i) => { M(b, i * 0.065, 0.4, bar(hz(m + 12), 0.5)); T(b, { t: i * 0.065, d: 0.12, f: hz(m), w: SAW, lp: 3000, v: 0.2, k: 1.5 }); }); chordS(b, 0.26, 0.7, [67, 71, 74, 79], 0.07); }
    if (r === 2) { N(b, { d: 0.2, f: 600, f2: 6000, a: 0.17, k: 0, v: 0.5 }); T(b, { t: 0.2, d: 0.4, f: 130, f2: 40, v: 1 }); chordS(b, 0.2, 0.26, [65, 69, 72, 76], 0.09, { k: 0.8 }); chordS(b, 0.46, 1.5, [67, 71, 74, 79, 83], 0.08, { k: 2.2 }); seq([79, 83, 86, 91, 95, 98], (m, i) => M(b, 0.46 + i * 0.07, 0.26, bar(hz(m), 0.5))); N(b, { t: 0.2, d: 1.2, f: 5000, m: HP, v: 0.26, k: 4 }); }
    if (r === 3) { M(b, 0, 0.4, bell(98, 3.6)); T(b, { d: 1.1, f: 73, f2: 36, v: 1.1, k: 2.4 }); N(b, { d: 0.7, f: 500, f2: 7000, a: 0.62, k: 0, v: 0.5 }); seq([[61, 68, 73, 77], [59, 66, 71, 75], [63, 70, 75, 79], [68, 72, 75, 80]], (c, i) => { const t = 0.7 + i * 0.34, d = i > 2 ? 2.6 : 0.38; chordS(b, t, d, c, 0.075, { k: i > 2 ? 1.7 : 0.5, lp: 4400, lp2: 1500 }); chordS(b, t, d, c.map((m) => m + 12), 0.03, { k: i > 2 ? 1.7 : 0.5, lp: 5200, lp2: 2200 }); T(b, { t, d: d * 0.8, f: hz([49, 47, 51, 44][i]), w: TRI, v: 0.5, k: 1.6 }); T(b, { t, d: 0.4, f: 135, f2: 44, v: 0.7 }); }); N(b, { t: 1.72, d: 2.2, f: 4800, m: HP, v: 0.3, k: 4 }); for (let i = 0; i < 26; i++) M(b, 1.74 + i * 0.07, 0.13, bar(hz([80, 84, 87, 92, 96, 99, 104][i % 7]), 0.5)); }
    return [rev(b, 0.7 + r * 0.3, 0.28), [-15, -13, -11, -9.5][r]]; },
  pick: (r) => { const b = B(0.35 + r * 0.25); T(b, { d: 0.08, f: 380, f2: 850, v: 0.5, k: 1.4 }); M(b, 0, 0.4, [[620, 1, 0.07], [1240, 0.4, 0.05]]); for (let i = 0; i < r + (r > 0); i++) M(b, 0.06 + i * 0.065, 0.36, bar(hz([79, 83, 86, 91][i] + 12), 0.35)); return [r ? rev(b, 0.5, 0.25) : b, [-17, -15, -13.5, -12][r]]; },
  // ---- 敵とボス ----
  foedown: () => { const b = B(0.7); T(b, { d: 0.3, f: 520, f2: 88, w: TRI, v: 0.5, k: 1.6 }); M(b, 0.02, 0.45, junk(500, 10, 0.26)); M(b, 0.16, 0.26, junk(610, 6, 0.16)); M(b, 0.25, 0.14, junk(560, 5, 0.12)); T(b, { d: 0.1, f: 170, f2: 65, v: 0.7 }); return [b, -13.5]; },
  foepop: () => { const b = B(0.3); T(b, { d: 0.08, f: 235, f2: 760, v: 0.8, k: 1.4 }); N(b, { d: 0.24, f: 2500, f2: 450, m: LP, v: 0.6 }); return [b, -17]; },
  tell: () => { const b = B(0.62); for (const q of [0.993, 1.008]) T(b, { d: 0.46, f: 82 * q, f2: 128 * q, w: SAW, lp: 280, lp2: 1700, q: 1.6, v: 0.5, a: 0.05, k: 0.9 }); M(b, 0, 0.18, junk(260, 5, 0.2)); return [rev(b, 0.5, 0.16), -14]; },
  roar: () => { const b = B(1.75), g = B(1.75); T(g, { d: 1.35, f: 72, f2: 58, w: SAW, v: 0.9, a: 0.1, k: 0.8, vb: 1.2, vr: 9, am: 0.35, ar: 27, ar2: 19 }); T(g, { d: 1.35, f: 109, f2: 84, w: SAW, v: 0.5, a: 0.12, k: 0.9, vb: 1.4, vr: 8 }); N(g, { d: 1.3, f: 700, v: 0.5, a: 0.12, k: 1 }); for (const [f, f2, v, q] of [[320, 760, 1, 3], [900, 1500, 0.7, 4], [2300, 2000, 0.35, 5]]) { const F = new Svf(q); for (let i = 0; i < b.length; i++) { if (!(i & 31)) { const x = i / (1.35 * SR); F.set(f + (f2 - f) * sin(PI * min(1, x))); } b[i] += F.run(g[i], BP) * v; } } drive(b, 3.2); M(b, 0.03, 0.1, junk(180, 10, 0.5)); return [rev(b, 1, 0.24), -9.3]; },
  bstep: () => { const b = B(0.36); T(b, { d: 0.3, f: 80, f2: 33, v: 1.1, k: 3 }); M(b, 0, 0.26, junk(165, 6, 0.17)); N(b, { d: 0.1, f: 620, m: LP, v: 0.7 }); return [drive(b, 1.4), -14]; },
  slam: () => { const b = B(1.2); T(b, { d: 0.6, f: 100, f2: 26, v: 1.3, k: 3 }); N(b, { d: 0.5, f: 4400, f2: 150, m: LP, v: 1 }); M(b, 0, 0.34, junk(145, 16, 0.6)); bits(b, 14, 0.06, 0.8, 260, 1100, 0.18); return [rev(drive(b, 2.1), 0.8, 0.17), -8.6]; },
  bite: () => { const b = B(0.6); M(b, 0, 0.5, junk(205, 15, 0.26)); T(b, { d: 0.22, f: 165, f2: 46, v: 1.1 }); N(b, { d: 0.05, f: 1600, v: 1 }); return [rev(drive(b, 1.6), 0.4, 0.14), -10.5]; },
  breath: () => [N(B(0.37), { d: 0.35, f: 1700, f2: 3600, m: HP, v: 0.6, a: 0.07, k: 2.2 }), -21],
  suck: () => [N(B(0.36), { d: 0.35, f: 3000, f2: 460, v: 1, a: 0.29, k: 0 }), -19],
  whoosh: () => { const b = B(0.45); N(b, { d: 0.42, f: 190, f2: 780, q: 1.1, v: 1.2, a: 0.17, k: 1.6 }); T(b, { d: 0.4, f: 56, f2: 74, v: 0.5, a: 0.15, k: 1.4 }); return [b, -14]; },
  whistle: () => { const b = B(0.22); T(b, { d: 0.2, f: 2090, v: 0.5, a: 0.01, k: 0.6, am: 0.5, ar: 38 }); T(b, { d: 0.2, f: 2155, v: 0.35, a: 0.01, k: 0.6, am: 0.5, ar: 33 }); N(b, { d: 0.2, f: 2100, q: 7, v: 0.3, k: 0.6 }); return [b, -19]; },
  run: () => { const b = B(0.06); M(b, 0, 0.9, [[R(780, 880), 1, 0.04], [1480, 0.6, 0.03], [2600, 0.3, 0.02]]); return [b, -21]; },
  clang: () => { const b = B(2.3); M(b, 0, 0.42, bell(196, 1.9)); M(b, 0, 0.26, junk(240, 16, 1.1)); T(b, { d: 0.32, f: 110, f2: 40, v: 0.9 }); N(b, { d: 0.025, f: 2600, m: HP, v: 0.9 }); return [rev(b, 1, 0.24), -9]; },
  chance: () => { const b = B(1); seq([76, 79, 83, 88, 91], (m, i) => { T(b, { t: i * 0.055, d: i > 3 ? 0.5 : 0.09, f: hz(m), w: SQ, lp: 4200, lp2: 2400, v: 0.2, k: i > 3 ? 2.4 : 1 }); M(b, i * 0.055, 0.25, bar(hz(m + 12), 0.4)); }); return [rev(b, 0.6, 0.24), -13]; },
  icefall: () => { const b = B(0.85); T(b, { d: 0.22, f: 125, f2: 40, v: 0.9 }); N(b, { d: 0.12, f: 3800, f2: 1200, v: 0.7 }); glass(b, 20, 0, 0.5, 1700, 5000, 0.26, 0.15); return [rev(b, 0.5, 0.18), -12]; },
  beamfall: () => { const b = B(1.35), L = [[233, 1, 1.1], [389, 0.8, 0.95], [611, 0.7, 0.8], [902, 0.6, 0.6], [1310, 0.42, 0.5], [1890, 0.3, 0.35], [2770, 0.2, 0.2]]; M(b, 0, 0.4, L); M(b, 0.2, 0.16, L.map(([f, g, d]) => [f * 1.02, g, d * 0.7])); T(b, { d: 0.3, f: 108, f2: 36, v: 1 }); N(b, { d: 0.1, f: 2200, v: 0.7 }); return [rev(b, 0.7, 0.2), -10.5]; },
  bossdown: () => { const b = B(2.2); for (const q of [0.99, 1.012]) T(b, { d: 2, f: 230 * q, f2: 31 * q, w: SAW, lp: 1800, lp2: 180, v: 0.55, k: 0.7, vb: 0.9, vr: 9 }); N(b, { d: 2, f: 850, f2: 200, m: LP, v: 0.6, am: 0.6, ar: 11, ar2: 5, k: 0.7 }); bits(b, 16, 0.1, 1.8, 260, 1100, 0.2); return [drive(b, 1.4), -11]; },
  bossbang: () => { const b = B(3.4); seq([0, 0.09, 0.21], (t, i) => { N(b, { t, d: 2.6 - i * 0.6, f: 7600 - i * 2000, f2: 85, m: LP, v: 1.1 - i * 0.2, k: 5 }); T(b, { t, d: 1.5, f: 92 - i * 14, f2: 22, v: 1.1, k: 3 }); }); M(b, 0.01, 0.26, junk(170, 24, 1.4)); bits(b, 40, 0.2, 2.2, 260, 1900, 0.2, 0.16, 4); N(b, { d: 2.4, f: 5200, m: HP, v: 0.3, k: 4.5 }); return [rev(drive(b, 1.9), 1.5, 0.26), -7.2]; },
};
const VAR = { hit1: 3, hit2: 3, hit3: 2, break: 2, clank: 3, step: 3, swing1: 3, swing2: 2, scrub: 3, run: 2, roll2: 2, shatter: 2, fence: 2 }, KIND = { heat: 3, hammer: 3, upok: 3, glint: 4, reveal: 4, pick: 4 }; // 何通り作っておくか
export const SE = Object.keys(S).flatMap((k) => (KIND[k] || VAR[k] ? Array.from({ length: KIND[k] || VAR[k] }, (_, i) => k + '~' + i) : [k]));
export function makeSe(key) { const [k, i] = key.split('~'); sd = 7919 + [...key].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 1000003, 7); const [b, db] = S[k](+i || 0); return level(b, db); }

// ============================================================
//  曲：楽器
// ============================================================
function syn(f, d, o) { // のびる音。w波 n重ね det ずれ a,dk,s,r 形 c,ck,ce,cd 明るさ vb,vr,vd ゆれ sub 低い音 br 息 gl すくい上げ
  const { a = 0.005, dk = 0.2, s = 1, r = 0.08, n: V = 1, det = 8, vr = 5.6, vd = 0.16, cd = 0.1 } = o, n = ((d + r) * SR) | 0, b = new Float32Array(n), P = [], I = [], F = o.c ? new Svf(o.q || 0.75) : null, G = 1 / sqrt(V); for (let k = 0; k < V; k++) { P.push(V > 1 ? rnd() : 0); I.push(pow(2, V > 1 ? ((k / (V - 1) - 0.5) * 2 * det) / 1200 : 0)); } let sp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR; let e = t < a ? t / a : s + (1 - s) * exp(-(t - a) / dk); if (t > d) e *= max(0, 1 - (t - d) / r) ** 1.5; let vm = 1; if (o.vb) vm = pow(2, (o.vb * min(1, max(0, (t - vd) / 0.2)) * sin(TAU * vr * t)) / 12); if (o.gl) vm *= pow(2, (-o.gl * exp(-t / 0.035)) / 12);
    let y = 0; for (let k = 0; k < V; k++) { const dt = (f * I[k] * vm) / SR; P[k] += dt; if (P[k] >= 1) P[k] -= 1; y += wave(o.w || 0, P[k], dt); } y *= G; if (o.sub) { sp += (f * vm) / SR; y += o.sub * sin(TAU * sp); } if (o.br) y += o.br * nz(); if (F) { if (!(i & 15)) F.set(o.c + (o.ck || 0) * f + (o.ce || 0) * exp(-t / cd)); y = F.run(y, LP); } b[i] = y * e;
  } return b;
}
function str(f, d, o = {}) { // はじく弦。br明るさ0〜1 g のび pk はじく所
  const { br = 0.6, g = 0.996, pk = 0.18, r = 0.05 } = o, n = ((d + r) * SR) | 0, b = new Float32Array(n), L = SR / f - 0.5, K = max(2, floor(L)), fr = L - K, z = new Float32Array(K), p = max(1, floor(K * pk)); let l = 0; for (let i = 0; i < K; i++) { l += (nz() - l) * br; z[i] = l; } for (let i = K - 1; i >= p; i--) z[i] -= z[i - p] * 0.8; let j = 0, y1 = 0, x1 = 0, a1 = 0; const c = (1 - fr) / (1 + fr);
  for (let i = 0; i < n; i++) { const x = z[j]; let y = 0.5 * (x + y1) * g; y1 = x; const ap = c * y + x1 - c * a1; x1 = y; a1 = ap; z[j] = ap; if (++j >= K) j = 0; b[i] = x * (i / SR > d ? max(0, 1 - (i / SR - d) / r) : 1); } return b;
}
const gain = (b, v) => { for (let i = 0; i < b.length; i++) b[i] *= v; return b; }, sum = (...a) => { const o = new Float32Array(max(...a.map((x) => x.length))); for (const x of a) for (let i = 0; i < x.length; i++) o[i] += x[i]; return o; };
const I = {
  tuba: (f, d) => gain(syn(f, d, { w: SAW, c: 190, ck: 1.6, ce: 620, cd: 0.07, a: 0.016, dk: 0.3, s: 0.72, r: 0.07, sub: 0.45 }), 0.75), // チューバ
  acc: (f, d) => gain(syn(f, d, { w: PUL, n: 3, det: 9, c: 1500, ck: 1.2, a: 0.018, s: 0.85, r: 0.06 }), 0.55), // アコーディオン
  whis: (f, d) => { const b = syn(f, d, { a: 0.03, dk: 0.3, s: 0.8, r: 0.07, vb: 0.22, vr: 5.6, gl: 1.1 }), h = syn(f * 2, d, { a: 0.04, s: 0.7, r: 0.06, vb: 0.22 }), w = new Float32Array(b.length); N(w, { d: d + 0.05, f: f * 1.02, q: 5, v: 0.5, a: 0.02, k: 0.8 }); return sum(gain(b, 0.75), gain(h, 0.06), gain(w, 0.2)); }, // 口笛
  toy: (f) => { const d = min(1.1, 420 / f + 0.35), b = B(d); M(b, 0, 0.62, bar(f, d)); M(b, 0, 0.2, [[f * 2.01, 1, d * 0.5]]); N(b, { d: 0.006, f: 4000, v: 0.14 }); return b; }, // おもちゃのピアノ
  box: (f) => { const d = min(1.9, 760 / f + 0.8), b = B(d); M(b, 0, 0.55, [[f, 1, d], [f * 1.003, 0.5, d * 0.9], [f * 3.02, 0.22, d * 0.4], [f * 6.1, 0.1, d * 0.16]]); return b; }, // オルゴール
  banjo: (f, d) => { const b = str(f, max(d, 0.3), { br: 0.95, g: 0.988, pk: 0.09 }); return gain(cut(b, 260, HP), 0.95); },
  pizz: (f, d) => sum(gain(str(f, max(0.28, d), { br: 0.35, g: 0.984, pk: 0.3 }), 1.1), gain(syn(f, 0.1, { a: 0.003, dk: 0.07, s: 0, r: 0.05 }), 0.45)), // 弦をはじく
  bass: (f, d) => sum(gain(str(f, d, { br: 0.5, g: 0.996, pk: 0.2 }), 0.8), gain(syn(f, d, { a: 0.004, dk: 0.25, s: 0.55, r: 0.05 }), 0.6)),
  fbas: (f, d) => gain(syn(f, d, { w: TRI, c: 500, ck: 2, a: 0.006, dk: 0.22, s: 0.55, r: 0.06, sub: 0.5 }), 0.7), // まるいベース
  gbas: (f, d) => drive(gain(syn(f, d, { w: SAW, n: 2, det: 6, c: 320, ck: 3, ce: 1200, cd: 0.05, a: 0.003, dk: 0.16, s: 0.7, r: 0.04, sub: 0.6 }), 1.1), 1.8), // ごついベース
  ep: (f, d) => { const n = ((d + 0.3) * SR) | 0, b = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / SR, e = exp(-t * 3.2) * min(1, t / 0.003) * (t > d ? max(0, 1 - (t - d) / 0.3) : 1); b[i] = e * (sin(TAU * f * t + 1.1 * exp(-t * 5) * sin(TAU * f * t)) * 0.62 + 0.16 * exp(-t * 14) * sin(TAU * f * 7 * t + 0.5)); } return b; }, // 電気ピアノ
  soft: (f, d) => gain(syn(f, d, { w: SQ, c: 900, ck: 1.8, a: 0.012, dk: 0.35, s: 0.7, r: 0.07, vb: 0.18, vd: 0.2 }), 0.55), // やわらかい主役
  blip: (f) => gain(syn(f, 0.05, { w: PUL, c: 4200, a: 0.002, dk: 0.04, s: 0.2, r: 0.04 }), 0.5),
  bras: (f, d) => gain(syn(f, d, { w: SAW, n: 3, det: 9, c: 350, ck: 1.9, ce: 2400, cd: 0.16, a: 0.028, dk: 0.35, s: 0.78, r: 0.09, vb: 0.14, vd: 0.25, gl: 0.4 }), 0.6), // ラッパ
  harm: (f, d) => gain(syn(f, d, { w: SQ, n: 2, det: 7, c: 1300, ck: 1.6, a: 0.025, s: 0.85, r: 0.07, vb: 0.3, vr: 5.2, vd: 0.12, gl: 0.9 }), 0.5), // ハーモニカ
  reco: (f, d) => { const b = syn(f, d, { w: TRI, a: 0.035, s: 0.9, r: 0.08, vb: 0.16, vr: 4.8, br: 0.05, c: 2600, ck: 1 }); return gain(b, 0.7); }, // たて笛
  ther: (f, d) => { const b = syn(f, d, { a: 0.07, s: 0.95, r: 0.16, vb: 0.42, vr: 5.4, vd: 0.05, gl: 2.2 }), h = syn(f * 2, d, { a: 0.09, s: 0.9, r: 0.14, vb: 0.42, vr: 5.4, vd: 0.05, gl: 2.2 }); return sum(gain(b, 0.62), gain(h, 0.12)); }, // ゆうれいの声
  org: (f, d) => gain(syn(f, d, { w: ORG, a: 0.05, s: 1, r: 0.18 }), 0.5),
  choi: (f, d) => { const g = syn(f, d, { w: SAW, n: 4, det: 15, a: 0.16, s: 1, r: 0.3, vb: 0.12, vd: 0 }), b = new Float32Array(g.length); for (const [q, v, k] of [[620, 1, 5], [1060, 0.6, 7], [2400, 0.28, 8]]) { const F = new Svf(k); F.set(q); for (let i = 0; i < b.length; i++) b[i] += F.run(g[i], BP) * v; } return gain(b, 0.8); }, // 合唱
  lead: (f, d) => sum(gain(syn(f, d, { w: SAW, n: 2, det: 7, c: 1300, ck: 2.2, ce: 2600, cd: 0.22, a: 0.006, dk: 0.4, s: 0.75, r: 0.08, vb: 0.24, vd: 0.17 }), 0.46), gain(syn(f / 2, d, { w: SQ, c: 1500, a: 0.006, dk: 0.4, s: 0.7, r: 0.07 }), 0.16)), // 主役のシンセ
  stac: (f, d) => gain(syn(f, min(d, 0.11), { w: SAW, n: 2, det: 9, c: 700, ck: 2, ce: 2200, cd: 0.04, a: 0.004, dk: 0.09, s: 0.35, r: 0.05 }), 0.5),
  // ゆがんだギター（根音・5度・オクターブ）。長さが短ければミュート
  gtr: (f, d) => { const m = d < 0.14, o = { br: m ? 0.4 : 0.8, g: m ? 0.965 : 0.9975, pk: 0.13, r: 0.035 }, b = sum(str(f, d, o), gain(str(f * 1.4983, d, o), 0.9), gain(str(f * 2, d, o), 0.6)); drive(gain(b, 2.6), 3.4); cut(b, 95, HP); cut(b, 3900, LP, 0.9); return gain(cut(b, 5200, LP), 0.5); },
  sgtr: (f, d) => { const o = { br: 0.85, g: 0.9978, pk: 0.13, r: 0.035 }, b = sum(str(f, d, o), gain(str(f * 2.002, d, o), 0.5)); drive(gain(b, 2.8), 3.6); cut(b, 110, HP); return gain(cut(b, 4300, LP, 0.9), 0.5); },
};
const DR = { // 太鼓と、がらくたの打楽器
  kick: () => { const b = B(0.3); T(b, { d: 0.26, f: 155, f2: 46, fc: 0.45, v: 1, k: 3.4 }); N(b, { d: 0.008, f: 3000, v: 0.4 }); return drive(b, 1.5); },
  kick2: () => { const b = B(0.55); T(b, { d: 0.5, f: 130, f2: 36, fc: 0.45, v: 1.1, k: 3.2 }); N(b, { d: 0.05, f: 900, m: LP, v: 0.8 }); M(b, 0, 0.12, junk(120, 6, 0.2)); return drive(b, 1.8); },
  snr: () => { const b = B(0.24); T(b, { d: 0.12, f: 220, f2: 165, v: 0.6, k: 3 }); N(b, { d: 0.2, f: 2600, m: HP, v: 0.62, k: 4.4 }); N(b, { d: 0.09, f: 1200, v: 0.5 }); return b; },
  can: () => { const b = B(0.22); M(b, 0, 0.42, junk(560, 8, 0.14)); N(b, { d: 0.1, f: 3200, m: HP, v: 0.4, k: 5 }); T(b, { d: 0.06, f: 260, f2: 190, v: 0.35 }); return b; }, // 空きかん
  hat: () => N(B(0.05), { d: 0.045, f: 8200, m: HP, v: 0.7, k: 4 }),
  oph: () => { const b = B(0.28); N(b, { d: 0.26, f: 7000, m: HP, v: 0.6, k: 3.6 }); return b; },
  shk: () => N(B(0.07), { d: 0.065, f: 6200, q: 0.9, v: 0.6, a: 0.014, k: 3 }),
  cra: () => { const b = B(1.7); N(b, { d: 1.6, f: 4600, m: HP, v: 0.6, k: 4.6 }); M(b, 0, 0.05, junk(1900, 14, 1)); return b; },
  tom: (f = 110) => { const b = B(0.36); T(b, { d: 0.32, f: f * 1.7, f2: f, fc: 0.4, v: 0.9, k: 3.6 }); N(b, { d: 0.04, f: 1400, v: 0.3 }); return b; },
  wood: (f = 900) => { const b = B(0.07); M(b, 0, 0.8, [[f, 1, 0.05], [f * 2.4, 0.4, 0.025]]); return b; },
  rim: () => { const b = B(0.05); M(b, 0, 0.8, [[1750, 1, 0.025], [2700, 0.6, 0.02], [480, 0.5, 0.03]]); return b; },
  anv: () => { const b = B(0.6); M(b, 0, 0.42, [[1050, 1, 0.5], [1586, 0.7, 0.42], [2420, 0.6, 0.32], [3580, 0.45, 0.24], [4800, 0.25, 0.16]]); N(b, { d: 0.01, f: 3000, m: HP, v: 0.6 }); return b; }, // 金づち
  tri: () => { const b = B(1.2); M(b, 0, 0.3, [[3350, 1, 1.1], [5410, 0.6, 0.8], [7120, 0.4, 0.5]]); return b; },
  ding: () => { const b = B(1.1); M(b, 0, 0.5, bar(2093, 1)); return b; },
  clap: () => { const b = B(0.2); for (const t of [0, 0.011, 0.023]) N(b, { t, d: 0.02, f: 1500, q: 1.2, v: 0.8, k: 2 }); N(b, { t: 0.03, d: 0.14, f: 1700, q: 1, v: 0.6, k: 4 }); return b; },
  bel2: () => { const b = B(2); M(b, 0, 0.4, bell(262, 1.7)); return b; },
};

// ---------- 楽譜の読み方 ----------
const NN = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }, QU = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], M7: [0, 4, 7, 11], dim: [0, 3, 6], o7: [0, 3, 6, 9], h7: [0, 3, 6, 10], 5: [0, 7], sus: [0, 5, 7] };
const pit = (s) => { let i = 1, n = NN[s[0].toLowerCase()]; while (s[i] === '+' || s[i] === '-') n += s[i++] === '+' ? 1 : -1; return [n, i]; };
export const notes = (s) => { let p = 0; const o = []; for (const w of s.split(/[\s|]+/)) { if (!w) continue; const [a, l] = w.split(':'); if (a !== 'r') { const [n, i] = pit(a); o.push([p, +l, n + 12 * (+a.slice(i) + 1)]); } p += +l; } o.len = p; return o; }; // 'e5:2 r:4'＝高さ:長さ(16分音符いくつ)
export const chord = (s) => { const [a, bs] = s.split('/'), [n, i] = pit(a), q = QU[a.slice(i)]; return { root: (n + 12) % 12, bass: ((bs ? pit(bs)[0] : n) + 12) % 12, iv: q, pc: q.map((x) => (n + x + 12) % 12) }; };
const vo = (c, m) => c.pc.map((p) => m - 6 + ((p - m + 6 + 120) % 12)).sort((a, b) => a - b), low = (p, m) => m + ((p - m + 120) % 12);

class Score { // 曲を1つの波にまとめる
  constructor(o) { this.o = o; this.st = 15 / o.bpm; this.bl = o.bl || 16; this.L = round(o.bars * this.bl * this.st * SR); this.n = this.L + 4 * SR; this.l = new Float32Array(this.n); this.r = new Float32Array(this.n); this.w = new Float32Array(this.n); this.c = new Map(); this.ev = []; this.cs = o.ch.split(/[\s|]+/).filter(Boolean).map((x) => x.split(',').map(chord)); }
  ch(b, h = 0) { const q = this.cs[b % this.cs.length]; return q[min(q.length - 1, floor(h * q.length))]; }
  get(k, f) { let x = this.c.get(k); if (!x) this.c.set(k, (x = f())); return x; }
  put(x, s, v, p = 0, w = 0.12) { const o = this.o, sw = o.sw && floor(s) % 4 === 2 ? o.sw : 0, n0 = round((s + sw) * this.st * SR + R(0, 0.005) * SR), g = v * R(0.93, 1.05), a = g * cos(((p + 1) * PI) / 4) * 1.2, c = g * sin(((p + 1) * PI) / 4) * 1.2, e = g * w, n = min(x.length, this.n - n0), { l, r, w: W } = this; for (let i = 0; i < n; i++) { const y = x[i]; l[n0 + i] += y * a; r[n0 + i] += y * c; W[n0 + i] += y * e; } }
  note(i, m, s, d, v, p, w) { const t = d * this.st; this.put(this.get(i + m + ':' + t.toFixed(3), () => I[i](hz(m), t)), s, v, p, w); }
  mel(i, str0, s, v, p = 0, w = 0.2, o = {}) { for (const [q, l, m] of notes(str0)) { this.note(i, m + (o.up || 0), s + q, l * (o.len || 0.92), v, p, w); if (o.echo) this.note(i, m + (o.up || 0), s + q + 3, l * 0.6, v * o.echo, -p - 0.4, w); this.ev.push([s + q, l, m]); } }
  dr(k, s, v, p = 0, w = 0.08, a) { this.put(this.get('d' + k + (a || ''), () => DR[k](a)), s, v, p, w); }
  each(f) { for (let b = 0; b < this.o.bars; b++) f(b, b * this.bl); }
  // ひびきを足し、終わりのひびきを頭へ回して切れ目をなくし、大きさをそろえる
  done() {
    const { l, r, w, n, L } = this, D = [1103, 1433, 1601, 1867, 2053, 2251, 2399, 2687], Z = D.map((d) => new Float32Array(d)), J = D.map(() => 0), F = D.map(() => 0), rt = this.o.rt || 1.4, G = D.map((d) => pow(10, (-3 * d) / SR / rt)), y = new Float32Array(8), hp = new Svf(); hp.set(180);
    for (let i = 0; i < n; i++) { const x = hp.run(w[i], HP); let s = 0; for (let k = 0; k < 8; k++) { const q = Z[k][J[k]]; F[k] += (q - F[k]) * 0.62; y[k] = F[k] * G[k]; s += y[k]; } s *= 0.25; for (let k = 0; k < 8; k++) { Z[k][J[k]] = x + y[k] - s; if (++J[k] >= D[k]) J[k] = 0; } l[i] += (y[0] - y[2] + y[4] - y[6]) * 0.7; r[i] += (y[1] - y[3] + y[5] - y[7]) * 0.7; }
    const a = l.slice(0, L), b = r.slice(0, L); for (let i = L; i < n; i++) { a[(i - L) % L] += l[i]; b[(i - L) % L] += r[i]; }
    const h1 = new Svf(), h2 = new Svf(); h1.set(32); h2.set(32); for (let z = 0; z < 2; z++) for (let i = z ? 0 : max(0, L - SR); i < L; i++) { const u = h1.run(a[i], HP), v = h2.run(b[i], HP); if (z) { a[i] = u; b[i] = v; } }
    let g = pow(10, (-15 - (loud(a, 0.06, 1) + loud(b, 0.06, 1)) / 2) / 20), e = 0; for (let i = 0; i < L; i++) { a[i] *= g; b[i] *= g; }
    for (let z = 0; z < 2; z++) for (let i = z ? 0 : max(0, L - SR); i < L; i++) { const m = max(abs(a[i]), abs(b[i])); e += (m - e) * (m > e ? 0.004 : 0.00012); if (z) { const k = e > 0.22 ? pow(e / 0.22, -0.55) : 1; a[i] *= k; b[i] *= k; } } // 大きくなりすぎた所をおさえる
    g = pow(10, (-15 - (loud(a, 0.06, 1) + loud(b, 0.06, 1)) / 2) / 20); for (const x of [a, b]) for (let i = 0; i < L; i++) { const v = x[i] * g; x[i] = abs(v) > 0.6 ? Math.sign(v) * (0.6 + 0.36 * tanh((abs(v) - 0.6) / 0.36)) : v; } return [a, b];
  }
}

// ============================================================
//  曲：6つ
// ============================================================
export const SONG = {
  // 広場：がらくた楽団の、のんびりした行進
  plaza: { bpm: 116, bars: 24, sw: 0.34, rt: 1.1, ch: 'F F B- C7 F Dm Gm7,C7 F | F A7 Dm B- F/C Gm7,C7 F C7 | B- C7 Am7 Dm Gm7 C7 F,Dm G7,C7',
    A: 'f5:2 a5:2 c6:6 a5:2 g5:2 f5:2 | d5:2 f5:2 c5:8 r:4 | d5:2 f5:2 b-5:6 a5:2 g5:2 f5:2 | g5:4 e5:4 c5:4 r:4 | f5:2 a5:2 c6:6 d6:2 c6:2 a5:2 | a5:2 f5:2 d5:8 r:4 | g5:2 b-5:2 a5:2 g5:2 e5:4 g5:4 | f5:8 r:8',
    A2: 'c6:4 a5:2 c6:2 f5:6 r:2 | c+6:4 a5:2 c+6:2 e5:6 r:2 | d6:4 a5:2 d6:2 f5:4 a5:4 | b-5:6 a5:2 g5:4 f5:4 | a5:4 c6:4 f6:6 r:2 | d6:4 b-5:4 g5:4 e5:4 | f5:3 g5:1 a5:4 f5:8 | r:4 c5:2 d5:2 e5:2 f5:2 g5:2 a5:2',
    C: 'b-5:2 d6:2 f6:4 d6:2 b-5:2 f5:4 | c6:2 e6:2 g6:4 e6:2 c6:2 g5:4 | c6:2 a5:2 e5:4 g5:2 a5:2 c6:4 | a5:2 f5:2 d5:4 f5:2 a5:2 d6:4 | b-5:4 d6:4 g5:4 b-5:4 | e5:2 g5:2 b-5:2 c6:2 e6:4 r:4 | f6:4 c6:4 a5:4 f5:4 | b5:4 d6:4 c6:2 b-5:2 g5:2 e5:2',
    f(t, o) {
      t.mel('whis', o.A, 0, 0.42, -0.1, 0.3); t.mel('whis', o.A2, 128, 0.42, -0.1, 0.3); t.mel('toy', o.A2, 128, 0.12, 0.4, 0.25); t.mel('toy', o.C, 256, 0.34, 0.1, 0.25); t.mel('acc', o.C, 256, 0.13, -0.3, 0.2, { up: -12 });
      t.each((b, s) => {
        for (const h of [0, 1]) { const c = t.ch(b, h / 2), two = t.cs[b].length > 1, m = low(h && !two ? (c.root + 7) % 12 : c.bass, h && !two ? 31 : 36); t.note('tuba', m, s + h * 8, 3.2, 0.52, -0.05, 0.05); for (const q of vo(c, 63)) { t.note('acc', q, s + h * 8 + 4, 1.7, 0.12, -0.35, 0.12); if (h && b % 2) t.note('acc', q, s + 14, 1.2, 0.07, -0.35, 0.12); } const a = vo(c, 69); [0, 2, 1, 2].forEach((k, i) => t.note('banjo', a[k % a.length], s + h * 8 + i * 2, 1.8, i ? 0.15 : 0.2, 0.45, 0.1)); }
        if (b % 8 === 7) { t.note('tuba', low(t.ch(b).root, 31) + 2, s + 12, 1.8, 0.4, 0, 0.05); [10, 12, 13, 14].forEach((k, i) => t.dr('wood', s + k, 0.24, 0.3, 0.1, i % 2 ? 1180 : 880)); }
        t.dr('kick', s, 0.42); t.dr('kick', s + 8, 0.36); t.dr('can', s + 4, 0.26, 0.12, 0.12); t.dr('can', s + 12, 0.28, 0.12, 0.12); for (let i = 0; i < 16; i += 2) t.dr('shk', s + i, i % 4 ? 0.22 : 0.12, -0.4); if (b % 8 === 0) t.dr('cra', s, 0.14, 0.3); if (b >= 16 || b % 4 === 0) t.dr('tri', s, 0.13, 0.5);
      });
    } },
  // 家電の丘：家電がきどって歌う、ラウンジ風
  kaden: { bpm: 108, bars: 24, rt: 1.3, ch: 'E-M7 F7 Dm7 Gm7 E-M7 F7 B-M7 B-7 | E-M7 F7 Dm7 Gm7 E-M7 F7 B-M7 B-7 | E-M7 Eo7 B-/F G7 Cm7 F7 B-M7 Fm7,B-7',
    A: 'g5:3 f5:3 d5:2 r:2 b-4:2 d5:2 f5:2 | e-5:3 d5:3 c5:2 r:2 a4:2 c5:2 e-5:2 | d5:3 c5:3 a4:2 r:2 f4:2 a4:2 c5:2 | b-4:6 r:2 d5:2 g5:2 f5:2 d5:2 | g5:3 b-5:3 a5:2 g5:2 f5:2 e-5:2 d5:2 | c5:3 e-5:3 d5:2 c5:2 a4:2 f4:4 | d5:6 f5:2 a5:6 r:2 | a-5:4 g5:2 f5:2 d5:4 r:4',
    A2: 'g5:3 f5:3 d5:2 r:2 d5:2 f5:2 b-5:2 | a5:3 g5:3 e-5:2 r:2 c5:2 e-5:2 g5:2 | f5:3 e5:1 f5:4 d5:4 c5:4 | b-4:6 r:2 d5:2 g5:2 b-5:2 d6:2 | d6:3 b-5:3 g5:2 f5:2 g5:2 b-5:4 | a5:3 c6:3 a5:2 g5:2 e-5:2 c5:4 | b-4:2 d5:2 f5:2 a5:2 d6:6 r:2 | d6:2 c6:2 a-5:2 f5:2 d5:4 r:4',
    C: 'r:2 b-5:2 b-5:2 g5:2 d5:4 g5:4 | r:2 b-5:2 b-5:2 g5:2 c+5:4 g5:4 | f5:4 b-5:4 d6:6 r:2 | b5:4 d6:2 b5:2 g5:4 f5:4 | e-5:4 g5:4 b-5:4 g5:4 | a5:2 g5:2 e-5:2 c5:2 a4:4 c5:4 | d5:6 c5:2 b-4:6 r:2 | a-4:2 c5:2 e-5:2 a-5:2 g5:2 f5:2 d5:4',
    f(t, o) {
      t.mel('soft', o.A, 0, 0.36, 0.05, 0.25, { echo: 0.2 }); t.mel('soft', o.A2, 128, 0.36, 0.05, 0.25, { echo: 0.2 }); t.mel('toy', o.A2, 128, 0.17, -0.4, 0.25); t.mel('whis', o.C, 256, 0.34, -0.1, 0.3); t.mel('toy', o.C, 256, 0.08, 0.4, 0.3, { up: 12 }); t.mel('ep', o.C, 256, 0.18, 0.3, 0.2, { up: -12 });
      t.each((b, s) => {
        const c = t.ch(b), c2 = t.ch(b, 0.5), r = low(c.bass, 34), r2 = low(c2.root, 34), five = low((c2.root + (c2.iv.includes(6) ? 6 : 7)) % 12, 34); t.note('fbas', r, s, 2.8, 0.5, 0, 0.04); t.note('fbas', c.iv.includes(6) ? r : low((c.root + 7) % 12, 34), s + 6, 1.7, 0.38, 0, 0.04); t.note('fbas', t.cs[b].length > 1 ? r2 : five, s + 8, 2.8, 0.45, 0, 0.04); t.note('fbas', r2 + 12 > 52 ? r2 : r2 + 12, s + 14, 1.7, 0.36, 0, 0.04);
        for (const k of b % 2 ? [2, 8, 11] : [0, 6, 12]) for (const m of vo(t.ch(b, k / 16), 62)) t.note('ep', m, s + k, k === 11 ? 4 : 2.6, 0.12, -0.25, 0.18);
        for (const k of [0, 3, 6, 10, 13]) t.dr('rim', s + k, 0.3, 0.3, 0.14); for (let i = 0; i < 16; i++) t.dr('shk', s + i, i % 4 === 2 ? 0.26 : i % 2 ? 0.09 : 0.15, -0.35); t.dr('kick', s, 0.36); t.dr('kick', s + 7, 0.2); t.dr('kick', s + 8, 0.3); t.dr('hat', s + 4, 0.16, 0.25); t.dr('hat', s + 12, 0.18, 0.25); if (b % 2) t.dr('oph', s + 14, 0.13, 0.2);
        if (b % 4 === 3) { const a = vo(c2, 84); for (let i = 0; i < 8; i++) t.note('blip', a[i % a.length] + (i > 3 ? 12 : 0), s + 8 + i, 0.7, 0.12, i % 2 ? 0.55 : -0.55, 0.3); } if (b % 8 === 0) t.dr('ding', s, 0.24, 0.35, 0.3);
      });
    } },
  // 工事現場：鉄を打ちながら歌う、重い行進
  kouji: { bpm: 96, bars: 16, rt: 1.2, ch: 'Dm Dm G Dm Dm Dm B-,A7 Dm | F C Gm Dm B- F Eh7 A7',
    A: 'd4:4 f4:2 g4:2 a4:6 r:2 | a4:2 c5:2 a4:2 g4:2 f4:4 d4:4 | g4:4 b4:2 d5:2 b4:4 g4:4 | a4:2 g4:2 f4:2 e4:2 d4:6 r:2 | d4:4 f4:2 g4:2 a4:6 r:2 | c5:2 d5:2 c5:2 a4:2 f4:4 a4:4 | b-4:4 d5:4 c+5:4 e5:4 | d5:10 r:6',
    C: 'c5:3 c5:1 c5:4 a4:4 c5:4 | g4:3 g4:1 g4:4 e4:4 g4:4 | b-4:3 b-4:1 b-4:4 d5:4 g5:4 | f5:4 e5:2 d5:2 a4:8 | b-4:3 b-4:1 d5:4 f5:4 d5:4 | c5:3 c5:1 f5:4 a5:4 f5:4 | g5:4 e5:4 b-4:4 e5:4 | a4:2 c+5:2 e5:2 g5:2 a5:4 r:4',
    f(t, o) {
      t.mel('bras', o.A, 0, 0.42, -0.1, 0.2); t.mel('harm', o.A, 0, 0.14, 0.35, 0.25, { up: 12 }); t.mel('harm', o.C, 128, 0.36, 0.1, 0.25); t.mel('bras', o.C, 128, 0.24, -0.25, 0.2, { up: -12 });
      t.each((b, s) => {
        for (const [k, q, l] of [[0, 0, 2.6], [3, 0, 0.9], [4, 12, 1.6], [7, 7, 0.9], [8, 0, 2.6], [11, 0, 0.9], [12, 7, 1.6], [14, 12, 1.6]]) { const c = t.ch(b, k / 16), m = low(c.root, 26); t.note('gbas', m + (q === 7 && c.iv.includes(6) ? 6 : q), s + k, l, q ? 0.26 : 0.36, 0, 0.03); }
        for (const h of [0, 1]) for (const m of vo(t.ch(b, h / 2), 55)) { t.note('bras', m, s + h * 8 + 4, 1.2, 0.09, 0.3, 0.15); t.note('gtr', m > 60 ? m - 12 : m, s + h * 8 + 6, 0.9, 0.035, -0.4, 0.05); }
        t.dr('kick2', s, 0.55, 0, 0.1); t.dr('kick2', s + 10, 0.42, 0, 0.08); t.dr('kick', s + 7, 0.26); t.dr('snr', s + 8, 0.36, 0.05, 0.16); t.dr('anv', s + 4, 0.26, 0.4, 0.25); t.dr('anv', s + 12, 0.3, 0.4, 0.25); if (b % 2) t.dr('anv', s + 14, 0.14, 0.4, 0.25); for (let i = 0; i < 16; i += 2) t.dr(i % 4 ? 'can' : 'hat', s + i, i % 4 ? 0.09 : 0.12, -0.35);
        if (b % 4 === 3) [[10, 150], [11, 150], [12, 120], [13, 120], [14, 92], [15, 92]].forEach(([k, f]) => t.dr('tom', s + k, 0.34, (150 - f) / 90 - 0.3, 0.14, f)); if (b % 8 === 0) t.dr('cra', s, 0.18, -0.2, 0.12);
      });
    } },
  // 学校：真夜中の校舎のワルツ
  gakkou: { bpm: 132, bars: 32, bl: 12, rt: 2.2, ch: 'Am Am Dm Dm E7 E7 Am Am | Am A7 Dm Dm Bdim E7 Am E7 | F F C C Dm E7 Am Am | F F C A7 Dm E7 Am E7',
    A: 'a5:4 c6:4 e6:4 | d+6:4 e6:8 | f6:4 d6:4 a5:4 | g+5:4 a5:8 | b5:4 d6:4 g+5:4 | e5:4 g+5:4 b5:4 | c6:4 b5:4 a5:4 | e5:8 r:4 | a5:4 c6:4 e6:4 | g6:4 e6:4 c+6:4 | f6:6 e6:2 d6:4 | a5:12 | d6:4 b5:4 f5:4 | e5:4 g+5:4 d6:4 | c6:4 a5:8 | r:12',
    C: 'c6:8 a5:4 | f5:8 a5:4 | g5:12 | e5:8 g5:4 | a5:8 f5:4 | g+5:8 b5:4 | a5:12 | r:4 e5:4 a5:4 | c6:8 a5:4 | d6:4 c6:4 a5:4 | g5:12 | c+6:8 e6:4 | f6:8 d6:4 | b5:8 g+5:4 | a5:12 | b5:4 g+5:4 e5:4',
    f(t, o) {
      t.mel('box', o.A, 0, 0.4, 0.1, 0.4, { echo: 0.22 }); t.mel('reco', o.A, 0, 0.09, -0.4, 0.4, { up: -12 }); t.mel('ther', o.C, 192, 0.3, -0.05, 0.5); t.mel('box', o.C, 192, 0.16, 0.35, 0.4, { up: 12 });
      t.each((b, s) => {
        const c = t.ch(b), r = low(c.root, 33); t.note('pizz', b % 2 && !c.iv.includes(6) ? low((c.root + 7) % 12, 33) : r, s, 3, 0.55, -0.1, 0.18); for (const k of [4, 8]) for (const m of vo(c, 64)) t.note('pizz', m, s + k, 1.6, 0.15, 0.25, 0.22); for (const m of vo(c, 52).slice(0, 3)) t.note('org', m, s, 11.6, 0.045, -0.2, 0.3);
        t.dr('wood', s, 0.16, 0.45, 0.25, 1250); t.dr('wood', s + 4, 0.08, 0.45, 0.25, 940); t.dr('wood', s + 8, 0.1, 0.45, 0.25, 940); if (b % 4 === 0) t.dr('tri', s, 0.1, -0.5, 0.4); if (b >= 16) { t.dr('kick', s, 0.2, 0, 0.15); t.dr('shk', s + 4, 0.08, -0.3, 0.2); t.dr('shk', s + 8, 0.09, -0.3, 0.2); } if (b % 16 === 15) t.dr('bel2', s, 0.2, 0, 0.5);
      });
    } },
  // 対戦：まっすぐ走る、熱いロック
  battle: { bpm: 172, bars: 32, rt: 0.9, ch: 'Em Em C,D Em | Em C G D Em C Am B7 | Em C G D Em C Am B7 | C D Bm Em C D Em B7 | Am,Bm C,D Em B7',
    I: 'e3:2 e3:2 g3:2 e3:2 a3:2 e3:2 b-3:1 a3:1 g3:2 | e3:2 e3:2 g3:2 e3:2 b3:2 a3:2 g3:2 d3:2 | c3:2 c3:2 c3:2 g3:2 d3:2 d3:2 d3:2 a3:2 | e3:2 e3:2 g3:2 a3:2 b3:4 r:4',
    A: 'e5:6 g5:2 b5:4 a5:2 g5:2 | g5:4 e5:4 c5:4 e5:4 | d5:6 g5:2 b5:6 r:2 | a5:4 f+5:4 d5:4 r:4 | e5:6 g5:2 b5:4 d6:4 | c6:4 b5:2 a5:2 g5:4 e5:4 | a5:4 c6:4 e6:4 c6:4 | b5:4 d+6:4 f+6:4 r:4',
    C: 'e6:6 d6:2 c6:4 g5:4 | f+6:6 e6:2 d6:4 a5:4 | d6:4 b5:4 f+5:4 b5:4 | e6:8 r:4 b5:2 d6:2 | e6:6 d6:2 c6:4 e6:4 | f+6:4 g6:4 a6:4 f+6:4 | g6:6 f+6:2 e6:8 | d+6:4 b5:4 a5:4 f+5:4',
    E: 'c6:4 e6:4 d6:4 f+6:4 | e6:4 g6:4 f+6:4 a6:4 | g6:4 e6:4 b5:4 g5:4 | f+5:2 a5:2 b5:2 d+6:2 f+6:4 r:4',
    f(t, o) {
      t.mel('sgtr', o.I, 0, 0.5, -0.35, 0.08); t.mel('sgtr', o.I, 0, 0.42, 0.4, 0.08, { up: 12 }); t.mel('lead', o.A, 64, 0.4, 0, 0.2, { echo: 0.2 }); t.mel('lead', o.A, 192, 0.4, 0, 0.2, { echo: 0.2 }); t.mel('bras', o.A, 192, 0.2, 0.3, 0.2, { up: -12 }); t.mel('lead', o.C, 320, 0.42, 0, 0.22, { echo: 0.2 }); t.mel('bras', o.C, 320, 0.26, -0.25, 0.2, { up: -12 }); t.mel('lead', o.E, 448, 0.4, 0, 0.22, { echo: 0.2 }); t.mel('bras', o.E, 448, 0.24, -0.25, 0.2, { up: -12 });
      t.each((b, s) => {
        for (let i = 0; i < 16; i += 2) { const c = t.ch(b, i / 16), m = low(c.root, 28); t.note('gbas', m + (i === 14 ? 12 : 0), s + i, 1.7, i % 4 ? 0.26 : 0.33, 0, 0.02); if (b >= 4) { const op = b >= 20 ? i % 4 === 0 : i === 0 || i === 6 || i === 12; t.note('gtr', low(c.root, 40), s + i, op ? (b >= 20 ? 3.4 : 2.6) : 1.2, op ? 0.26 : 0.17, i % 4 ? -0.5 : -0.45, 0.05); t.note('gtr', low(c.root, 40), s + i, op ? (b >= 20 ? 3.4 : 2.6) : 1.25, op ? 0.24 : 0.16, 0.5, 0.05); if (b >= 20 && i % 4 === 0) i += 2; } }
        if (b >= 20) for (let i = 2; i < 16; i += 4) t.note('gbas', low(t.ch(b, i / 16).root, 28), s + i, 1.7, 0.26, 0, 0.02);
        const fill = b % 8 === 3 || b === 31; t.dr('kick', s, 0.5); t.dr('kick', s + 6, 0.34); t.dr('kick', s + 8, 0.46); if (b % 2) t.dr('kick', s + 10, 0.34); t.dr('snr', s + 4, 0.42, 0.04, 0.14); if (!fill) t.dr('snr', s + 12, 0.44, 0.04, 0.14); for (let i = 0; i < (fill ? 8 : 16); i += 2) t.dr(b >= 20 && i % 4 === 2 ? 'oph' : 'hat', s + i, i % 4 ? 0.13 : 0.18, 0.35); if (b >= 12) for (let i = 1; i < 16; i += 2) t.dr('hat', s + i, 0.06, 0.35);
        if (fill) [[8, 'snr'], [9, 'snr'], [10, 'tom', 170], [11, 'tom', 170], [12, 'tom', 130], [13, 'tom', 130], [14, 'can'], [15, 'can']].forEach(([k, q, f], i) => t.dr(q, s + k, 0.36 + i * 0.015, i / 5 - 0.7, 0.12, f)); if (b === 0 || b === 4 || b === 12 || b === 20 || b === 28) t.dr('cra', s, 0.3, -0.3, 0.12); if (b < 4) t.dr('anv', s + 4, 0.16, 0.4, 0.2);
      });
    } },
  // ボス：がらくたの王が動きだす
  boss: { bpm: 152, bars: 24, rt: 1.7, ch: 'Cm Cm D- Cm Cm Cm A- G7 | Cm Cm D- Cm Cm Cm A- G7 | Fm Cm D- A- Fm Cm Dh7 G7',
    A: 'c5:8 g4:4 c5:4 | e-5:6 d5:2 c5:8 | d-5:8 a-4:4 d-5:4 | c5:4 b-4:2 a-4:2 g4:8 | c5:8 g5:8 | f+5:4 g5:4 e-5:4 c5:4 | a-5:8 e-5:4 c5:4 | b4:4 d5:4 g5:4 f5:4',
    C: 'a-5:12 f5:4 | g5:12 e-5:4 | f5:8 d-5:4 a-4:4 | c5:12 r:4 | a-5:8 c6:8 | g5:8 e-5:8 | f5:8 a-5:8 | g5:4 b5:4 d6:4 f6:4',
    f(t, o) {
      t.mel('bras', o.A, 0, 0.4, -0.1, 0.25); t.mel('bras', o.A, 0, 0.26, 0.2, 0.25, { up: -12 }); t.mel('bras', o.A, 128, 0.4, -0.1, 0.25); t.mel('lead', o.A, 128, 0.2, 0.25, 0.25, { up: 12, echo: 0.2 }); t.mel('lead', o.C, 256, 0.36, 0.05, 0.3, { echo: 0.25 }); t.mel('bras', o.C, 256, 0.28, -0.25, 0.25, { up: -12 });
      t.each((b, s) => {
        const c = t.ch(b), r = low(c.root, 24), W = [0, 0, 3, 0, 6, 7, 0, 10].map((q) => (q === 3 && c.iv[1] === 4 ? 4 : q === 6 ? 5 : q === 10 && c.iv[1] === 4 && c.iv.length < 4 ? 9 : q)); W.forEach((q, i) => { t.note('gbas', r + q, s + i * 2, 1.7, i ? 0.27 : 0.36, 0, 0.04); t.note('sgtr', r + 12 + q, s + i * 2, 1.6, 0.19, i % 2 ? 0.4 : -0.4, 0.06); }); if (b >= 8) { const a = vo(c, 67); for (let i = 0; i < 16; i++) t.note('stac', a[[0, 1, 2, 1][i % 4] % a.length] + (i % 8 > 5 ? 12 : 0), s + i, 0.9, 0.075, i % 2 ? 0.5 : -0.5, 0.2); }
        for (const m of vo(c, 60)) t.note('choi', m, s, 15.4, b >= 16 ? 0.13 : 0.085, 0, 0.35);
        t.dr('kick2', s, 0.5, 0, 0.1); t.dr('kick', s + 6, 0.38); t.dr('kick', s + 8, 0.36); t.dr('kick', s + 11, 0.3); t.dr('snr', s + 4, 0.38, 0, 0.18); t.dr('snr', s + 12, 0.42, 0, 0.18); for (let i = 0; i < 16; i += 2) t.dr('hat', s + i, i % 4 ? 0.1 : 0.15, 0.3); t.dr('tom', s + 14, 0.32, -0.3, 0.16, 82); if (b % 2) { t.dr('tom', s + 10, 0.26, 0.3, 0.16, 100); t.dr('tom', s + 15, 0.3, -0.1, 0.16, 70); }
        if (b % 8 === 7) for (let i = 0; i < 16; i++) t.dr('kick', s + i, 0.2 + i * 0.012); if (b % 4 === 0) t.dr('cra', s, 0.24, 0.25, 0.15); if (b % 8 === 0) t.dr('bel2', s, 0.3, -0.2, 0.4); if (b >= 16 && b % 2 === 0) t.dr('anv', s + 8, 0.14, 0.4, 0.3);
      });
    } },
};
export function makeSong(k, raw) { const o = SONG[k]; sd = 20011 + k.length * 977; const t = new Score(o); o.f(t, o); return raw ? t : t.done(); }

// ============================================================
//  裏の作業係（このファイルを Worker として開いた時だけ動く）
// ============================================================
const inWorker = typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope;
if (inWorker) { const q = []; let on = false; const go = () => { const k = q.shift(); if (!k) { on = false; return; } const t = performance.now(), c = SONG[k] ? makeSong(k) : [makeSe(k)]; self.postMessage({ k, c, ms: performance.now() - t }, c.map((x) => x.buffer)); setTimeout(go, 0); }; self.onmessage = (e) => { const { k, first } = e.data; if (first) q.unshift(...k); else q.push(...k); if (!on) { on = true; go(); } }; } // 後から頼まれた急ぎの物を先に作る

// ============================================================
//  鳴らす係
// ============================================================
const A = { ctx: null, buf: new Map(), wk: null, asked: new Set(), se: 0.85, bgm: 0.55, want: null, cur: null, last: {}, live: 0, hold: null, ms: 0, off: false };
const DUCK = { win: 2.4, lose: 2.2, ringout: 1.2, ko: 0.9, bossbang: 2.4, 'reveal~3': 3.4, 'reveal~2': 1.4, 'upok~2': 3, 'upok~1': 1.4, upbreak: 1.6 }, GAP = { scrub: 0.075, step: 0.05, sizzle: 0.12, breath: 0.1, hit1: 0.03, clank: 0.05, pop: 0.05 }, PIT = { hit1: 0.09, hit2: 0.08, hit3: 0.06, step: 0.12, clank: 0.1, swing1: 0.1, swing2: 0.08, swing3: 0.06, scrub: 0.1, pop: 0.12, run: 0.08, jump: 0.06, land: 0.1, toss: 0.08, coin: 0.04, foedown: 0.08, foepop: 0.1, break: 0.05, guard: 0.04, bstep: 0.06 };
const curve = (v) => pow(max(0, min(1, v)), 1.6), toBuf = (c) => { const b = new AudioBuffer({ length: c[0].length, numberOfChannels: c.length, sampleRate: SR }); c.forEach((x, i) => b.copyToChannel(x, i)); return b; };
function ask(ks, first) { const k = ks.filter((x) => !A.asked.has(x)); if (!k.length) return; for (const x of k) A.asked.add(x); if (A.wk) A.wk.postMessage({ k, first }); else k.forEach((x, i) => setTimeout(() => got({ k: x, c: SONG[x] ? makeSong(x) : [makeSe(x)] }), 60 * i)); }
function got(m) { try { A.buf.set(m.k, toBuf(m.c)); } catch { return; } A.ms += m.ms || 0; if (m.k === A.want) play(); }
function boot() {
  if (A.wk !== null) return; A.wk = 0; try { A.wk = new Worker(new URL('./audio.js', import.meta.url), { type: 'module' }); A.wk.onmessage = (e) => got(e.data); A.wk.onerror = () => { A.wk = 0; const l = [...A.asked].filter((k) => !A.buf.has(k)); A.asked = new Set(A.buf.keys()); ask(l); }; } catch { A.wk = 0; }
  ask(['tap', 'plaza', 'pop', 'put', 'coin', 'target', 'ready', 'ready2', 'go', 'count']); ask(SE);
}
function unlock() {
  if (A.off) return; if (!A.ctx) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) { A.off = true; return; } const c = (A.ctx = new C({ latencyHint: 'interactive' })), out = c.createDynamicsCompressor(); out.threshold.value = -7; out.knee.value = 6; out.ratio.value = 10; out.attack.value = 0.002; out.release.value = 0.14; out.connect(c.destination); A.out = out;
    A.gs = c.createGain(); A.gb = c.createGain(); A.gd = c.createGain(); A.gs.connect(out); A.gb.connect(A.gd); A.gd.connect(out); audio.vol(A.bgm, A.se); const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0); if (A.want) play();
  } if (A.ctx.state !== 'running' && !document.hidden) { const p = A.ctx.resume(); if (p && p.catch) p.catch(() => {}); }
}
function play() { // 曲を入れかえる（前の曲は0.6秒で小さくなる）
  const c = A.ctx; if (!c) return; const k = A.want; if (A.cur && A.cur.k === k) return; if (A.cur) { const o = A.cur, t = c.currentTime; o.g.gain.cancelScheduledValues(t); o.g.gain.setValueAtTime(o.g.gain.value, t); o.g.gain.linearRampToValueAtTime(0, t + (k ? 0.6 : 0.35)); o.s.stop(t + 0.7); A.cur = null; } if (!k) return; const b = A.buf.get(k); if (!b) { ask([k], true); return; }
  const s = c.createBufferSource(), g = c.createGain(), t = c.currentTime; s.buffer = b; s.loop = true; s.connect(g); g.connect(A.gb); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.25); s.start(); A.cur = { k, s, g };
}
export const audio = {
  unlock,
  vol(b, s) { A.bgm = b; A.se = s; if (!A.ctx) return; const t = A.ctx.currentTime; A.gb.gain.setTargetAtTime(curve(b), t, 0.03); A.gs.gain.setTargetAtTime(curve(s), t, 0.03); },
  bgm(k) { // k=曲の名前。null で止める
    k = k ? (SONG[k] ? k : 'kaden') : null; if (k === A.want && A.cur && A.cur.k === k) return; A.want = k; if (k && k !== 'battle') setTimeout(() => ask(['battle']), 4000); play(); // 対戦の曲は、先に作っておく
    if (A.buf.size && k) for (const x of Object.keys(SONG)) if (x !== k && x !== 'battle' && x !== 'plaza' && A.buf.has(x) && !(A.cur && A.cur.k === x)) { A.buf.delete(x); A.asked.delete(x); } // 使わない曲は片づける（1曲で約12MB使うため）
  },
  hurry(v) { if (A.cur) A.cur.s.playbackRate.setTargetAtTime(v ? 1.07 : 1, A.ctx.currentTime, 0.4); }, // 残り時間が少ない時、曲を少し速く
  se(n, v = 1, p = {}) {
    const c = A.ctx; if (n === 'holdend') { if (A.hold) { const h = A.hold; A.hold = null; h.g.gain.setTargetAtTime(0, c.currentTime, 0.03); h.s.stop(c.currentTime + 0.2); } return; } if (!c || c.state !== 'running' || v < 0.012 || A.live > 40) return; const t = c.currentTime; let k = n, r = 1, off = 0;
    if (KIND[n]) { let i = n === 'heat' || n === 'hammer' ? p.k || 0 : n === 'upok' ? (p.p >= 10 ? 2 : p.p >= 7 ? 1 : 0) : p.r || 0; i = min(KIND[n] - 1, i); k = n + '~' + i; if (n === 'upok') r = pow(2, min(9, p.p || 1) / 24); } else if (VAR[n]) k = n + '~' + floor(Math.random() * VAR[n]);
    const l = A.last[n]; if (l && t - l.t < (GAP[n] || 0.022) && v <= l.v * 1.4) return; A.last[n] = { t, v }; const b = A.buf.get(k); if (!b) { ask([k], true); return; } if (PIT[n]) r *= 1 + (Math.random() * 2 - 1) * PIT[n]; if (n === 'rise' && p.sec) off = max(0, b.duration - p.sec);
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = r; g.gain.value = min(1.5, v); s.connect(g); g.connect(A.gs); A.live++; s.onended = () => { A.live--; g.disconnect(); }; s.start(t, off); if (n === 'hold') A.hold = { s, g };
    const d = DUCK[k]; if (d) { const q = A.gd.gain; q.cancelScheduledValues(t); q.setValueAtTime(q.value, t); q.linearRampToValueAtTime(0.32, t + 0.06); q.setValueAtTime(0.32, t + d * 0.7); q.linearRampToValueAtTime(1, t + d); } // 大事な音の間は、曲を小さく
  },
  probe() { if (!A.pr) { A.pr = A.ctx.createAnalyser(); A.pr.fftSize = 2048; A.out.connect(A.pr); A.pb = new Float32Array(2048); } A.pr.getFloatTimeDomainData(A.pb); let p = 0, e = 0; for (const x of A.pb) { p = max(p, abs(x)); e += x * x; } return { peak: p, rms: sqrt(e / 2048) }; }, // 試験用：いま出ている音の大きさ
  state: () => ({ on: !!A.ctx && A.ctx.state, rate: A.cur ? A.cur.s.playbackRate.value : 0, bufs: A.buf.size, song: A.cur && A.cur.k, want: A.want, worker: !!A.wk, ms: Math.round(A.ms), live: A.live }),
};
if (!inWorker && typeof window !== 'undefined' && !window.__noaudio) {
  for (const k of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(k, unlock, { capture: true, passive: true }); // iPad は「指をはなした時」に音を出してよくなる
  document.addEventListener('visibilitychange', () => { if (!A.ctx) return; if (document.hidden) A.ctx.suspend().catch(() => {}); else A.ctx.resume().catch(() => {}); }); setTimeout(boot, 300);
}
