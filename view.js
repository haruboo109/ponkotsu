// ============================================================
//  ポンコツ天下一  画面（3D）
//  計算(sim.js)の状態を受け取って描くだけ。ここから勝敗を変えることはない
// ============================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PARTS, TYPES, B, RARITY, TACKLE, AREAS, FOES, BOSS, FILES, STAGES, isBoss } from './data.js';
import { E, H, ES, OE, OI, OB, OF, IS, BS, BK, MAXB, MAXP, ME, TURN, SIN, COS, angDiff, angOf, floorAt, nextFloor, fightFrame, HOW, ent, MAXM, FA, BA, dashUp, groupOf, ringR, xyloAt, windAt, wallMax } from './sim.js';

export { THREE };
export const G = { models: {}, atlas: null, glow: null, matte: null, env: null, time: { value: 0 }, rim: { value: new THREE.Color(0.32, 0.36, 0.44) } };
const V3 = THREE.Vector3, C3 = THREE.Color, PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t, ease = (t) => t * t * (3 - 2 * t), rand = (a, b) => a + Math.random() * (b - a);
const _v = new V3(), _v2 = new V3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _c = new C3();

// ---------- 材質（つや無し=matte と 光る物=glow の2種類だけ） ----------
// 頂点の色: rgb=影と色、a=つや。塗り色 A/B は画像の決まった場所だけにかかる
const HEAD_GL = 'uniform vec3 uA, uB, uTint; uniform vec4 uFx; uniform vec3 uRim; uniform float uTime;\n';
export function makeMatte(o = {}, cut = 0) {
  const m = new THREE.MeshStandardMaterial({ map: G.atlas, vertexColors: true, roughness: 1, metalness: 0, ...o });
  const u = (m.userData.u = { uA: { value: new C3('#ffffff') }, uB: { value: new C3('#ffffff') }, uTint: { value: new C3(1, 1, 1) }, uFx: { value: new THREE.Vector4(0, 0, 0, 0) }, uRim: G.rim, uTime: G.time });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + HEAD_GL + 'varying vec3 vObj;')
      .replace('#include <map_fragment>', `
        vec4 tx = texture2D(map, vMapUv);
        vec2 cell = floor(vMapUv * 8.0);
        if (cell.y == 3.0) { if (cell.x == 3.0) tx.rgb *= uA; else if (cell.x == 4.0) tx.rgb *= uB; }
        diffuseColor *= tx; diffuseColor.rgb *= uTint;`)
      .replace('#include <alphahash_fragment>', 'diffuseColor.a = opacity;\n#include <alphahash_fragment>') // 頂点の色の a は「つや」なので、透け具合に混ぜない
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.95, 0.24, vColor.a);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = smoothstep(0.62, 1.0, vColor.a) * 0.6;')
      .replace('#include <opaque_fragment>', `
        float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
        outgoingLight += uRim * rim * (0.35 + 0.65 * diffuseColor.rgb);
        if (uFx.y > 0.0) { // +10 の金色
          float sh = sin(vObj.y * 9.0 + vObj.x * 6.0 - uTime * 4.0);
          vec3 au = vec3(1.0, 0.72, 0.16) * (0.35 + 0.9 * dot(outgoingLight, vec3(0.4, 0.4, 0.2)));
          outgoingLight = mix(outgoingLight, au + vec3(1.0, 0.8, 0.35) * (rim * 1.2 + smoothstep(0.93, 1.0, sh) * 0.9), uFx.y * 0.72);
        }
        outgoingLight = mix(outgoingLight, vec3(0.42, 0.75, 1.0) * (0.4 + dot(outgoingLight, vec3(0.6))), uFx.z); // こおり
        outgoingLight *= 1.0 - uFx.w;                       // こげ
        outgoingLight = mix(outgoingLight, vec3(1.0, 0.95, 0.85) * 1.6, uFx.x); // 当たった時の白
        #include <opaque_fragment>`);
    cutIn(s, cut);
  };
  m.customProgramCacheKey = () => 'pk-matte' + cut;
  return m;
}
export function makeGlow(o = {}, cut = 0) { // 白のマスだけ持ち主の色で光る
  const m = new THREE.MeshBasicMaterial({ map: G.atlas, vertexColors: true, toneMapped: true, ...o });
  const u = (m.userData.u = { uA: { value: new C3('#7fe8ff') }, uPow: { value: 1 } });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uA; uniform float uPow;').replace('#include <map_fragment>', `
      vec4 tx = texture2D(map, vMapUv);
      vec2 cell = vMapUv * vec2(32.0, 16.0);
      if (cell.y >= 7.0 && cell.y < 8.0 && cell.x >= 23.0 && cell.x < 24.0) tx.rgb *= uA;
      diffuseColor *= tx; diffuseColor.rgb *= 1.35 * uPow;`).replace('#include <alphahash_fragment>', 'diffuseColor.a = opacity;\n#include <alphahash_fragment>');
    cutIn(s, cut);
  };
  m.customProgramCacheKey = () => 'pk-glow' + cut;
  return m;
}
// 対戦のカメラの前をふさぐ物を、切りぬいて見せる（ボス戦で端へ行くと、カメラが舞台の外の建物の中に入る事がある）
//  cut=1 舞台の外のかざり：舞台（丸い筒）を見る線をふさぐ所を消す　　cut=2 舞台の上の柱：自分とボスの前と、カメラのすぐ前だけ、点々に透ける
const CUT = { uCut: { value: new V3(14.3, 5.5, 14) }, uSee: { value: [new THREE.Vector4(), new THREE.Vector4()] } }; // 舞台の広さ・見せたい高さ・見ている所までの長さ ／ 自分と相手の場所と広さ
const CUT_GL = ['', `
  vec3 c9 = cameraPosition, d9 = vWp9 - c9; float a9 = dot(d9.xz, d9.xz), b9 = dot(c9.xz, d9.xz), q9 = b9 * b9 - a9 * (dot(c9.xz, c9.xz) - uCut.x * uCut.x), h9 = 0.;
  if (q9 > 0.) { q9 = sqrt(q9); float i9 = (-b9 - q9) / a9, o9 = (-b9 + q9) / a9; // 見る線が、筒に入る所と出る所（1=この点）
    if (i9 > 1.) h9 = (1. - smoothstep(uCut.y, uCut.y + 1.5, c9.y + d9.y * o9)) * smoothstep(-.8, .2, c9.y + d9.y * i9) * smoothstep(0., 1., uCut.x - abs(c9.x * d9.z - c9.z * d9.x) / sqrt(a9)); }
  h9 = max(h9, 1. - smoothstep(.55, .8, length(d9) / uCut.z)); // カメラのすぐ前の壁も消す`, `
  vec3 d9 = vWp9 - cameraPosition; float h9 = 1. - smoothstep(.34, .5, length(d9) / uCut.z);
  for (int i = 0; i < 2; i++) { vec3 l9 = uSee[i].xyz - cameraPosition; float t9 = dot(d9, l9) / dot(l9, l9); if (uSee[i].w > 0. && t9 > 0. && t9 < .95) h9 = max(h9, .86 - .86 * smoothstep(.75, 1.1, length(d9 - l9 * t9) / (uSee[i].w * t9))); }`];
export const cutIn = (s, cut) => { if (!cut) return; Object.assign(s.uniforms, CUT);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp9;').replace('#include <project_vertex>', '#include <project_vertex>\nvWp9 = (modelMatrix * vec4(transformed, 1.)).xyz;');
  s.fragmentShader = s.fragmentShader.replace('void main() {', `varying vec3 vWp9; uniform vec3 uCut; uniform vec4 uSee[2];\nvoid main() {${CUT_GL[cut]}\n  if (h9 > fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))) discard;`); };
const cutMats = (k) => { if (!G['cut' + k]) { const g = makeGlow({}, k); g.userData.u.uA.value.set('#fff6e0'); G['cut' + k] = { m: makeMatte({}, k), g }; } return G['cut' + k]; };

// ---------- モデルの読み込み ----------
const loader = new GLTFLoader();
// 大きさと中身のしるしが、data.js の一覧（FILES）と同じか。しるしを計算できない所（http で開いた別のPC）では、大きさだけ見る
const okFile = async (b, w) => b.byteLength === w[0] && (!crypto.subtle || Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b), 0, 8), (x) => x.toString(16).padStart(2, '0')).join('') === w[1]);
async function bytes(r, all, onProgress) {
  if (!r.ok) throw new Error(`${r.url} ${r.status}`); if (!onProgress || !r.body) return r.arrayBuffer();
  const rd = r.body.getReader(), a = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; a.push(value); n += value.length; onProgress(Math.min(1, n / all)); }
  const b = new Uint8Array(n); n = 0; for (const c of a) { b.set(c, n); n += c.length; } return b.buffer;
}
// 3Dの形は、ゲーム専用の置き場所（この端末の中）にしまって、一覧と同じ間は、ネットから読まない。ブラウザが勝手におぼえている分だけだと、
// iPad では、次に開いた時に残っていない事があり（1.0.2 の実機で、5個とも読み直した）、GitHub に聞くと、変わっていない物も丸ごと送り直してくる事が多い
export const LD = { all: 0, box: 0, kept: 0, was: 0, err: '' }; // 使った数、そのうち置き場所から出した数、新しくしまった数、しまってあったのに使えなくて入れかえた数、しまえなかった理由（管理→試験 に出す）
async function stow(url, b) {
  try {
    await globalThis.pkDb('readwrite', (s) => { const q = s.getAllKeys(); q.onsuccess = () => { for (const k of q.result) if (k === url) LD.was++; else if (!FILES[k]) s.delete(k); /* 使わなくなった物は消す */ }; s.put(b, url); }); LD.kept++;
    Promise.resolve().then(() => caches.delete('ponkotsu-3d')).catch(() => {}); // 1.0.3 の置き場所は、もう使わない
  } catch (e) { LD.err = (e && e.name) || 'エラー'; /* しまえない時も、ネットから読んで遊べる */ }
}
// 探す順：置き場所 → ブラウザがおぼえている物（無ければネット） → ネットから読み直す。中身がちがう物（上げ直す前の物、途中で切れた物）は使わずに、次を見る。
// さいごまでちがう時（一覧の方が古い）と、読めない時は、いちばん後に読めた物を使う
async function fetch3d(url, onProgress) {
  const w = FILES[url], P = globalThis.pkPre || {}, pre = P[url], net = (cache) => fetch(url, { cache }); delete P[url]; if (!w) return bytes(await net('no-cache'), 4e6, onProgress);
  let old = null, was = false, err = null; const use = (b, mine) => { LD.all++; if (mine) LD.box++; return b; };
  for (const go of [() => pre || (globalThis.pkBox && globalThis.pkBox(url)), () => net('force-cache'), () => net('reload')]) try { // pre＝題名で使う物は、index.html が先に出しはじめている
    const r = await go(); if (!r) continue; const mine = r instanceof ArrayBuffer, b = mine ? r : await bytes(r, w[0], onProgress); /* 置き場所の物は、中身（ArrayBuffer）で来る */ if (!(await okFile(b, w))) { old = b; was = mine; continue; }
    if (!mine) stow(url, b); else if (onProgress) onProgress(1); return use(b, mine);
  } catch (e) { err = e; }
  if (old) return use(old, was); throw err;
}
// 3Dのファイルは、縮めて（gzip）置いてある。読んだ後に、ここで広げる（1.2.0 までの、縮めていない物も、そのまま読める）
const wide = async (b) => { const h = new Uint8Array(b, 0, 2); return h[0] !== 31 || h[1] !== 139 ? b : new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); };
export const nameOf = (o) => (o.userData && o.userData.name) || o.name;
export async function loadGlb(url, onPart, onProgress) {
  const g = await loader.parseAsync(await wide(await fetch3d(url, onProgress)), '');
  let tex = null;
  g.scene.traverse((o) => { if (o.isMesh && o.material.map) tex = tex || o.material.map; });
  if (tex && !G.atlas) {
    G.atlas = tex; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    G.matte = makeMatte(); G.glow = makeGlow(); G.sceneGlow = makeGlow(); G.sceneGlow.userData.u.uA.value.set('#fff6e0'); G.sceneMatte = makeMatte();
  }
  for (const r of [...g.scene.children]) {
    r.traverse((o) => { if (o.isMesh) { o.userData.glow = o.material.name === 'glow'; o.material = o.userData.glow ? G.glow : G.matte; } if (nameOf(o) === 'swing_y_volt') o.visible = false; /* ギターの電気は、音が最大の時だけ見せる */ });
    G.models[nameOf(r)] = r;
    if (onPart) onPart(r);
  }
  return g;
}
// 数字だけ先に足して、形がまだ無い物は、似た物の形を借りる（パーツは段ボール、敵は同じ動き方の敵）
const SPARE = ['cb_head', 'cb_body', 'cb_arm', '', 'cb_back', 'cb_legs'], SPARE_FOE = { bite: 'fo_plug', shoot: 'fo_toaster', suck: 'fo_vacuum', rush: 'fo_cone', bomb: 'fo_drum', drop: 'fo_bird', lob: 'fo_bucket', drum: 'fo_drum' };
const spare = (key) => { const p = PARTS.find((q) => q && q.key === key), f = !p && FOES.find((q) => q && q.key === key); return p ? SPARE[p.kind] : f ? SPARE_FOE[f.how] : ''; };
// 近く用(m_, spin_, swing_) か遠く用(far_) だけを取り出してコピーする
export function cloneModel(key, far = false, mats = null, shadow = true) {
  const s = G.models[key] || G.models[spare(key)]; if (!s) return null;
  const o = new THREE.Group(); o.userData = { key, ...s.userData }; let hasFar = false; for (const c of s.children) if (nameOf(c).startsWith('far_')) hasFar = true;
  for (const c of s.children) if (!hasFar || nameOf(c).startsWith('far_') === far) o.add(c.clone(true));
  if (s.isMesh) o.add(s.clone(true));
  o.traverse((c) => { if (c.isMesh) { const gl = c.userData.glow; if (mats) c.material = gl ? mats.g : mats.m; c.castShadow = shadow && !gl; c.receiveShadow = !gl; } });
  return o;
}
const NODE = /^(spin|swing)_([xyz])_([a-z0-9]+)$/;
export function nodesOf(o, out = {}) { o.traverse((c) => { const m = NODE.exec(nameOf(c)); if (m) out[m[3]] = c; }); return out; }

// ---------- まわりの映り込み（小さな部屋を1回だけ焼く） ----------
export function makeEnv(renderer, top = '#bfe4ff', side = '#fff1dc', low = '#6b5a4a') {
  const s = new THREE.Scene();
  const geo = new THREE.SphereGeometry(10, 24, 16), c = [], p = geo.attributes.position, a = new C3(top), b = new C3(side), d = new C3(low), t = new C3();
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 10; if (y > 0) t.copy(b).lerp(a, Math.min(1, y * 1.6)); else t.copy(b).lerp(d, Math.min(1, -y * 3)); c.push(t.r, t.g, t.b); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  s.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const L = (x, y, z, w, h, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new C3(k, k, k * 0.96), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  L(5, 7, 3, 5, 3, 7); L(-6, 4, -2, 2, 5, 4); L(0, 6, -6, 6, 2, 3);
  const g = new THREE.PMREMGenerator(renderer), e = g.fromScene(s, 0.03).texture;
  g.dispose(); s.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  return e;
}

// ============================================================
//  描く土台（重い時は自動で細かさを下げる）
// ============================================================
export const R = { gl: null, w: 1, h: 1, dpr: 1, max: 1.5, scale: 1, ema: 16.7, slow: 0, good: 0, fps: 60, lite: false };
export function boot(canvas) {
  const gl = (R.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false }));
  gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 1.04; gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap; gl.info.autoReset = false;
  resize(); G.env = makeEnv(gl);
  canvas.addEventListener('webglcontextlost', () => { R.onLost && R.onLost(true); }); // 3Dの記憶が消えた時（iPad が裏で場所を空けた時など）。形と絵は three が作り直すので、まわりの映りこみだけ焼き直す
  canvas.addEventListener('webglcontextrestored', () => { G.env = makeEnv(gl); for (const w of WORLDS) w.scene.environment = G.env; R.onLost && R.onLost(false); });
}
const WORLDS = new Set();
export function resize(w = innerWidth, h = innerHeight) {
  R.w = w; R.h = h; R.dpr = Math.min(R.max, devicePixelRatio || 1) * R.scale; R.gl.setPixelRatio(R.dpr); R.gl.setSize(R.w, R.h, false);
}
export function tune(ms) { // 1コマにかかった時間から、解像度を上げ下げする
  if (ms > 200) return; R.ema += (ms - R.ema) * 0.04; R.fps = 1000 / R.ema; if (R.cap && R.ema < 26) R.cap = false;
  if (R.ema > (R.cap ? 36.5 : 20.5)) { R.slow += ms; R.good = 0; } else { R.slow = 0; if (R.ema < (R.cap ? 34.2 : 17.6)) R.good += ms; }
  if (!R.cap && R.scale <= 0.55 && R.slow > 3000 && R.ema > 31.5 && R.ema < 35.2) { R.cap = true; R.scale = 1; R.lite = false; R.slow = R.tries = 0; resize(); return; } // いちばん粗くしても ちょうど30fps＝低電力モード。粗くしても速くならないので、きれいな絵にもどす
  if (R.slow > 1500 && R.scale > 0.55) { R.scale = Math.max(0.55, R.scale * 0.86); R.slow = 0; R.tries = (R.tries || 0) + 1; R.lite = R.scale < 0.75; resize(); }
  if (R.good > 15000 && R.scale < 1 && (R.tries || 0) < 5) { R.scale = Math.min(1, R.scale * 1.12); R.good = 0; resize(); }
}
export function render(scene, cam) { R.gl.info.reset(); R.gl.render(scene, cam); }
export function disposeAll(o) { o.traverse((c) => { if (c.isInstancedMesh || c.isLight) c.dispose(); /* 光は、影を焼いた絵を持っている（消さないと、場面を変えるたびに8MBずつ残る） */ if (c.userData.own) { c.geometry && c.geometry.dispose(); } if (c.userData.ownMat) { const m = c.material; if (m) { for (const k of ['map', 'alphaMap']) if (m[k] && m[k] !== G.atlas) m[k].dispose(); for (const t of m.userData.tex || []) if (t) { t.dispose(); if (t.image) t.image.width = t.image.height = 0; /* iPad は、絵の下書きの紙も早めに片づけないと、記憶がいっぱいになる */ } m.dispose(); } } }); }

// ---------- 画像の一部を、くり返せる模様にする ----------
const CELL = { card: [0, 0], tape: [512, 0], white: [768, 0], steel: [1280, 0], iron: [1536, 0], rust: [1792, 0], rubber: [256, 256], black: [512, 256], yellow: [768, 256], wood: [512, 512], wooddk: [768, 512], stone: [256, 768], concrete: [1536, 768], glass: [512, 768], stripe: [1408, 1344, 512, 64], danger: [1664, 1408, 128, 128], clock: [1024, 1024, 256, 256], neji: [1664, 1920, 128, 128], dirt: [0, 1952, 512, 96], chalk: [1664, 1792, 128, 128], anzen: [0, 1536, 384, 96], title: [0, 1792, 1024, 160], updown: [640, 1024, 128, 192] };
export function cellTo(g, name, x, y, w, h, alpha = 1) { const c = CELL[name]; g.globalAlpha = alpha; g.drawImage(G.atlas.image, c[0] + 2, c[1] + 2, (c[2] || 256) - 4, (c[3] || 256) - 4, x, y, w, h); g.globalAlpha = 1; }
const mkCv = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
export function canvasTex(cv, rep) { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (rep) t.wrapS = t.wrapT = rep === 'mirror' ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping; return t; }
const tiles = {};
export function tileTex(name, tint) { const k = name + (tint || ''); if (tiles[k]) return tiles[k]; const [c, g] = mkCv(256); cellTo(g, name, -6, -6, 268, 268); if (tint) { g.globalCompositeOperation = 'multiply'; g.fillStyle = tint; g.fillRect(0, 0, 256, 256); } return (tiles[k] = canvasTex(c, 'mirror')); }

// ---------- 空 ----------
export function makeSky(top, mid, low, o = {}) {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: new C3(top).convertLinearToSRGB() }, b: { value: new C3(mid).convertLinearToSRGB() }, c: { value: new C3(low).convertLinearToSRGB() }, uTime: G.time, star: { value: o.star || 0 }, cl: { value: o.cloud || 0 }, sun: { value: new V3(...(o.sun || [0.4, 0.5, 0.6])).normalize() }, sunC: { value: new C3(o.sunC || '#fff2c8').convertLinearToSRGB() } },
    vertexShader: 'varying vec3 p; void main(){ p = position; vec4 q = projectionMatrix * vec4(mat3(viewMatrix) * mat3(modelMatrix) * position, 1.0); gl_Position = q.xyww; }',
    fragmentShader: `varying vec3 p; uniform vec3 a,b,c,sun,sunC; uniform float uTime,star,cl;
      float h(vec2 q){ return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 q){ vec2 i=floor(q),f=fract(q); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec3 d=normalize(p); float y=d.y; vec3 k=y>0.?mix(b,a,pow(min(1.,y*1.5),.7)):mix(b,c,min(1.,-y*5.));
        float s=max(0.,dot(d,sun)); k+=sunC*(pow(s,600.)*1.2+smoothstep(.9985,.9992,s)+pow(s,12.)*.16);
        if(cl>0.&&y>.02){ vec2 q=d.xz/(y+.12)*1.4+uTime*.006; float f=n(q)*.6+n(q*2.3)*.3+n(q*5.1)*.1; k=mix(k,mix(vec3(1.),b,.25),smoothstep(.52,.78,f)*cl*smoothstep(.02,.2,y)); }
        if(star>0.&&y>0.){ vec2 q=vec2(atan(d.x,d.z)*36.,y*44.); vec2 i=floor(q); float r=h(i); if(r>.965){ vec2 o=fract(q)-.5-vec2(h(i+3.)-.5,h(i+7.)-.5)*.6; k+=star*smoothstep(.09,.0,length(o))*(.6+.4*sin(uTime*2.+r*900.)); } }
        gl_FragColor=vec4(k,1.); }` });
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), m); s.frustumCulled = false; s.renderOrder = -10; s.userData.own = s.userData.ownMat = true; return s;
}
// 明かり一式。影は1枚だけ
export function makeLights(scene, o = {}) {
  const hemi = new THREE.HemisphereLight(o.sky || '#dff0ff', o.ground || '#8a7560', o.hemi == null ? 1.5 : o.hemi), sun = new THREE.DirectionalLight(o.sun || '#fff3dd', o.power == null ? 2.6 : o.power), r = o.range || 14;
  sun.castShadow = true; sun.shadow.mapSize.set(o.map || 1024, o.map || 1024); const c = sun.shadow.camera; c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = 90; sun.shadow.normalBias = 0.03; sun.shadow.bias = -0.0006;
  const d = new V3(...(o.dir || [0.55, 1.15, -0.45])).normalize(); scene.add(hemi, sun, sun.target);
  return { hemi, sun, r, d, at(x, y, z) { const g = (r * 2) / (o.map || 1024); x = Math.round(x / g / 8) * g * 8; z = Math.round(z / g / 8) * g * 8; sun.target.position.set(x, y, z); sun.position.set(x + d.x * 45, y + d.y * 45, z + d.z * 45); } };
}

// ============================================================
//  つぶ（火花、煙、かけら）。1回の描画で全部出す
// ============================================================
export const P = { GLOW: 0, SPARK: 1, SMOKE: 2, CHIP: 3, FLASH: 4, RING: 5, STAR: 6, DROP: 7, NOTE: 8, WIND: 9 };
const NOTEC = ['#ffd84d', '#ff8fc8', '#7fe0ff', '#b79aff', '#8dff9a']; // 音ぷの色
export class Particles {
  constructor(scene, max = 1400) {
    this.max = max; this.i = 0; this.t = 0; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = ['a0', 'a1', 'a2', 'a3'].map((k) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); return b; }); this.a[0].array.fill(-99);
    this.u = { t: { value: 0 } }; g.instanceCount = max;
    const m = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 a0,a1,a2,a3; uniform float t; varying vec2 u; varying vec3 c; varying float ty,k,sd;
        void main(){ float g=t-a0.w; sd=fract(a0.x*7.31+a0.z*3.17+a0.w*5.3); k=g/a1.w; u=position.xy; c=a2.rgb; ty=a2.a; if(g<0.||k>=1.){ gl_Position=vec4(9.,9.,9.,1.); return; }
          float dr=(1.-exp(-2.4*g))/2.4; vec3 p=a0.xyz+a1.xyz*dr; p.y-=.5*a3.y*g*g; if(a3.y>0.&&a0.y>-.2&&p.y<.04&&p.y>-1.) p.y=.04;
          vec4 v=viewMatrix*vec4(p,1.); float s=a3.x*(1.+a3.z*k);
          if(ty==1.||ty==9.){ vec3 w=(viewMatrix*vec4(a1.xyz*exp(-2.4*g)-vec3(0.,a3.y*g,0.),0.)).xyz; float l=length(w.xy); vec2 d=l>.01?w.xy/l:vec2(1.,0.); v.xy+=d*u.x*(s*.6+l*.03)+vec2(-d.y,d.x)*u.y*s*.3*(1.-k*.7); }
          else { float a=a3.w*(g+a0.x*3.); mat2 r=mat2(cos(a),sin(a),-sin(a),cos(a)); vec2 q=u; if(ty==3.) q.x*=cos(g*a3.w*1.7+a0.z); v.xy+=r*q*s*(ty==3.?1.-k*k*.6:1.); }
          gl_Position=projectionMatrix*v; }`,
      fragmentShader: `varying vec2 u; varying vec3 c; varying float ty,k,sd;
        void main(){ float d=length(u), f=1.-k, T=floor(ty+.5); vec4 o=vec4(0.);
          if(T==0.){ float a=pow(max(0.,1.-d),1.6)*f; o=vec4(c*a,0.); }
          else if(T==1.){ float a=max(0.,1.-abs(u.y))*max(0.,1.-u.x*u.x); o=vec4(mix(c,vec3(1.),a*a*.6)*a*min(1.,f*1.6),0.); }
          else if(T==2.){ float g=atan(u.y,u.x), e=.8+.1*sin(g*5.+sd*40.)+.06*sin(g*3.-sd*23.); float a=smoothstep(e,e-.13,d); vec2 h=u-vec2(cos(sd*6.3),sin(sd*6.3))*.34; float q=k*1.55-.42; a*=smoothstep(q-.02,q+.16,length(h)+.09*sin(g*4.+sd*9.)); a*=min(1.,k*14.)*min(1.,f*3.2)*.86; float s=smoothstep(-.55,.5,u.y-.25*u.x+.12*sin(u.x*6.+sd*9.)); o=vec4(c*mix(.7,1.04,s)*a,a); }
          else if(T==3.){ float e=step(max(abs(u.x),abs(u.y)),.92); if(e<.5) discard; float a=min(1.,f*4.); o=vec4(c*(.78+.3*u.y)*a,a); }
          else if(T==4.){ float g=atan(u.y,u.x), r=.2+.42*pow(abs(cos(g*2.)),16.)+.34*pow(abs(cos(g*3.5+sd*6.)),22.)+.06*sin(g*9.+sd*20.); float a=smoothstep(r,r*.45,d)*pow(f,.7); float b=pow(max(0.,1.-d),3.)*.45*f; o=vec4(mix(c,vec3(1.),a*a)*a+c*b,a*.5); }
          else if(T==5.){ float w=mix(.15,.045,k); float a=smoothstep(w,0.,abs(d-.84))*f; o=vec4(c*a,a*.2); }
          else if(T==6.){ float g=atan(u.x,u.y), q=cos(floor(.5+g/1.2566)*1.2566-g)*d; float s=.45; float r=mix(.42,.95,abs(fract(g/1.2566+.5)*2.-1.)); r=.95-.55*abs(fract(g/1.2566+.5)*2.-1.)*0.-.0; float w=abs(fract(g/1.2566)-.5)*2.; float e=mix(.42,.96,pow(w,1.35)); if(d>e) discard; float a=min(1.,f*3.); vec3 cc=d>e-.14?vec3(.16,.1,.05):c; o=vec4(cc*a,a); }
          else if(T==9.){ float a=max(0.,1.-abs(u.y))*max(0.,1.-u.x*u.x)*min(1.,f*2.)*min(1.,k*6.); o=vec4(mix(c,vec3(1.),a*a*.5)*a,a); }
          else if(T==8.){ vec2 h=u-vec2(-.26,-.54); h=vec2(h.x*.94+h.y*.34,h.y*.94-h.x*.34); float q=(length(h/vec2(1.,.72))-.35)*.8, s=max(abs(u.x-.06)-.07,max(-.55-u.y,u.y-.84)); vec2 e=u-vec2(.06,.84); float w=max(abs(e.y+.2+e.x*.95)-.17,max(-e.x,e.x-.46)), m=min(q,min(s,w)); if(m>.1) discard; float a=min(1.,f*3.); vec3 cc=m>0.?vec3(.2,.1,.26):c; o=vec4(cc*a,a); }
          else { float a=smoothstep(1.,.6,d)*min(1.,f*2.5)*.85; o=vec4(mix(c,vec3(1.),smoothstep(.5,.0,length(u-vec2(-.25,.3))))*a,a); }
          if(o.r+o.g+o.b+o.a<.003) discard; gl_FragColor=o; }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.mesh.userData.own = this.mesh.userData.ownMat = true; scene.add(this.mesh); this.lo = 1e9; this.hi = -1;
  }
  add(ty, x, y, z, vx, vy, vz, size, life, col, grav = 0, grow = 0, spin = 0, delay = 0) {
    const i = this.i; this.i = (i + 1) % this.max; const k = i * 4, [a, b, c, d] = this.a; _c.set(col).convertLinearToSRGB();
    a.array[k] = x; a.array[k + 1] = y; a.array[k + 2] = z; a.array[k + 3] = this.t + delay; b.array[k] = vx; b.array[k + 1] = vy; b.array[k + 2] = vz; b.array[k + 3] = life;
    c.array[k] = _c.r; c.array[k + 1] = _c.g; c.array[k + 2] = _c.b; c.array[k + 3] = ty; d.array[k] = size; d.array[k + 1] = grav; d.array[k + 2] = grow; d.array[k + 3] = spin;
    if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i;
  }
  tick(dt) { this.t += dt; this.u.t.value = this.t; if (this.hi >= 0) { for (const b of this.a) { b.clearUpdateRanges(); b.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4); b.needsUpdate = true; } this.lo = 1e9; this.hi = -1; } }
  // ---- よく使う組み合わせ ----
  sparks(x, y, z, n, col, sp = 7, up = 3, life = 0.45, size = 0.11, dx = 0, dz = 0) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = sp * (0.35 + Math.random() * 0.8); this.add(1, x, y, z, Math.cos(a) * s + dx, up * (Math.random() * 1.4 - 0.2), Math.sin(a) * s + dz, size * rand(0.7, 1.4), life * rand(0.6, 1.3), col, 9); } }
  smoke(x, y, z, n, col = '#cfc8bc', r = 0.4, size = 0.4, life = 0.7, up = 0.6) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU; this.add(2, x + Math.cos(a) * r * Math.random(), y + Math.random() * 0.2, z + Math.sin(a) * r * Math.random(), Math.cos(a) * r * 2.2, up * rand(0.5, 1.4), Math.sin(a) * r * 2.2, size * rand(0.6, 1.2), life * rand(0.7, 1.3), col, 0, 1.2, rand(-1, 1)); } }
  chips(x, y, z, n, cols, sp = 5, up = 5, size = 0.09, life = 1.1) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = sp * Math.random(); this.add(3, x, y, z, Math.cos(a) * s, up * rand(0.4, 1.3), Math.sin(a) * s, size * rand(0.5, 1.6), life * rand(0.7, 1.3), cols[(Math.random() * cols.length) | 0], 13, 0, rand(-9, 9)); } }
  stars(x, y, z, n, col = '#ffe14a', sp = 4) { for (let i = 0; i < n; i++) { const a = (i / n) * TAU + Math.random(); this.add(6, x, y, z, Math.cos(a) * sp, rand(2, 5), Math.sin(a) * sp, rand(0.13, 0.24), rand(0.5, 0.9), col, 11, 0, rand(-6, 6)); } }
  notes(x, y, z, n, cols = NOTEC, sp = 1.2, size = 0.2) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = rand(0.3, 1) * sp; this.add(8, x, y, z, Math.sin(a) * s, rand(1.4, 2.6), Math.cos(a) * s, size * rand(0.8, 1.25), rand(0.6, 1.1), cols[Math.floor(Math.random() * cols.length)], -0.6, 0.15, 0); } } // 音ぷがふわふわ上がる
  flash(x, y, z, size, col = '#fff2b0', life = 0.16) { this.add(4, x, y, z, 0, 0, 0, size, life, col, 0, 0.5, rand(-3, 3)); }
}

// ============================================================
//  地面の印（衝撃波、予告の丸、水たまりなど）
// ============================================================
export const K = { SHOCK: 0, WARN: 1, SWEEP: 2, POOL: 3, CRACK: 4, LINE: 5, SHADOW: 6, ICE: 7, SPOT: 8, FAN: 9, BAND: 10, PLATE: 11 }; // FAN=扇形 BAND=まん中が安全な輪 PLATE=光る板（half＝舞台の半径。外は消す）
const MARK_FS = `varying vec2 u, wp; uniform vec3 col; uniform float kind,k,a,half_,uTime,seed;
  float h(vec2 q){ return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453); } float n(vec2 q){ vec2 i=floor(q),f=fract(q); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  void main(){ float d=length(u), g=atan(u.x,u.y); vec4 o=vec4(0.);
    if(kind<.5){ float r=pow(k,.55), w=.16*(1.-k)+.02; float e=smoothstep(w,0.,abs(d-r*.92))*(1.-k); e+=smoothstep(r,0.,d)*.18*(1.-k)*step(d,r); o=vec4(mix(col,vec3(1.),e*.5)*e*a,e*a*.35); }
    else if(kind<1.5){ if(d>1.)discard; float e=smoothstep(.07,0.,abs(d-.955)); float f=step(d,k)*.3; float s=.12+.06*sin(uTime*18.); o=vec4(col*(e*.95+f+s)*a,(e*.95+f+s)*a); }
    else if(kind<2.5){ float w=mix(-half_,half_,k), q=g; float tail=abs(half_)*1.3; float b=clamp((half_>0.?q-(w-tail):(w+tail)-q)/tail,0.,1.)*(half_>0.?step(q,w):step(w,q)); float r=smoothstep(.34,.9,d)*smoothstep(1.,.95,d); float ln=.62+.38*sin(d*58.+seed*20.); float e=b*b*r*a*ln; float hot=pow(b,5.)*smoothstep(.7,.92,d); o=vec4(mix(col,vec3(1.),hot*.8)*e*.8,e*.4); }
    else if(kind<3.5){ float e=smoothstep(1.,.86,d+.1*n(vec2(g*3.+seed,uTime*.8))); if(e<.01)discard; float b=smoothstep(.62,.8,n(u*7.+vec2(uTime*.7,-uTime*.5))); vec3 c=mix(col*.75,mix(col,vec3(1.),.6),b); c+=smoothstep(.25,.0,abs(d-.86))*.25; o=vec4(c*e*a*.82,e*a*.82); }
    else if(kind<4.5){ float w=n(vec2(g*4.+seed*9.,seed))*.5+n(vec2(g*11.,seed))*.3; float q=n(u*6.+seed*7.)*.9+n(u*13.+seed)*.35; float l=smoothstep(.055,0.,abs(fract(g*1.12+q+seed)-.5)*(.25+d)); float e=l*smoothstep(.5+w*.65,.25,d*(1.6-min(1.,k*8.)*.6)); e=max(e*.75,smoothstep(.3,.05,d)*.45); o=vec4(vec3(0.),e*a*.55*(1.-smoothstep(.6,1.,k))); }
    else if(kind<5.5){ vec2 q=abs(u); float e=max(smoothstep(.12,0.,abs(q.x-.93)),smoothstep(.03,0.,abs(q.y-.98))); float f=step(u.y*.5+.5,k)*.26; float c=smoothstep(.35,.6,abs(fract(u.y*4.+abs(u.x)*.6-uTime*2.)-.5)*2.)*(half_>1.5?.6:.14); o=vec4(col*(e*.9+f+c+.1)*a,(e*.9+f+c+.1)*a); }
    else if(kind<6.5){ float e=smoothstep(1.,.1,d)*a; o=vec4(0.,0.,0.,e); }
    else if(kind<7.5){ float e=smoothstep(1.,.93,d+.05*n(u*9.+seed)); float c=smoothstep(.06,0.,abs(n(u*5.+seed)-.5))*.5; o=vec4((col+c)*e*a,e*a); }
    else if(kind<8.5){ float e=smoothstep(1.,.0,d); float r=smoothstep(.08,0.,abs(d-.9)); float s=.65+.35*sin(uTime*4.); o=vec4(col*(e*.35+r*.9)*a*s,(e*.2+r*.35)*a); }
    else if(kind<9.5){ float ag=abs(g); if(d>1.||ag>half_)discard; float e=max(smoothstep(.045,0.,abs(d-.97)),smoothstep(.045,0.,(half_-ag)*d)*step(.06,d)); float f=step(d,k)*.3,s=.12+.05*sin(uTime*18.); o=vec4(col*(e*.9+f+s)*a,(e*.9+f+s)*a); }
    else if(kind<10.5){ if(d>1.||d<half_)discard; float q=(d-half_)/max(.001,1.-half_), e=max(smoothstep(.025,0.,abs(d-.985)),smoothstep(.025,0.,abs(d-half_-.015))); float f=step(q,k)*.28, c=smoothstep(.35,.6,abs(fract(g*3.8197-uTime*2.2)-.5)*2.)*.16; o=vec4(col*(e*.9+f+c+.1)*a,(e*.9+f+c+.1)*a); }
    else { float w=length(wp), x=abs(u.x); if(w>half_)discard; float e=max(smoothstep(.1,0.,abs(x-.92)),smoothstep(.12,0.,abs(half_-w-.07))), s=(.13+.5*k*k+.08*sin(uTime*16.)*k)*(1.-.3*x*x); o=vec4(mix(col,vec3(1.),k*k*.35)*(e*.95+s)*a,min(1.,e*.95+s)*a); }
    if(o.r+o.g+o.b+o.a<.004) discard; gl_FragColor=o; }`;
const MARK_VS = 'varying vec2 u, wp; void main(){ u=position.xy; wp=(modelMatrix*vec4(position,1.)).xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }';
const QUAD = new THREE.PlaneGeometry(2, 2);
export class Marks {
  constructor(scene, n = 40) { this.s = scene; this.all = []; for (let i = 0; i < n; i++) { const m = new THREE.Mesh(QUAD, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { col: { value: new C3() }, kind: { value: 0 }, k: { value: 0 }, a: { value: 1 }, half_: { value: 0.7 }, uTime: G.time, seed: { value: 0 } }, vertexShader: MARK_VS, fragmentShader: MARK_FS })); m.rotation.order = 'YXZ'; m.visible = false; m.userData.ownMat = true; m.renderOrder = 5; scene.add(m); this.all.push({ m, on: false, keep: false, t: 0, d: 1 }); } this.i = 0; }
  // kind, 位置, 大きさ, 色, 秒。keep=true なら自分で消すまで残る
  add(kind, x, y, z, r, col, dur = 0.5, o = {}) {
    let q = null; for (let c = 0; c < this.all.length && !q; c++) { const e = this.all[(this.i + c) % this.all.length]; if (!e.on) { q = e; this.i = (this.i + c + 1) % this.all.length; } } if (!q) return null;
    const u = q.m.material.uniforms; u.kind.value = kind; u.col.value.set(col).convertLinearToSRGB(); u.k.value = o.k || 0; u.a.value = o.a == null ? 1 : o.a; u.half_.value = o.half || 0.7; u.seed.value = Math.random(); q.m.position.set(x, y, z); q.m.rotation.set(-PI / 2, (o.yaw || 0) + PI, 0); q.m.scale.set(o.w || r, r, 1); q.m.visible = true; q.on = true; q.keep = !!o.keep; q.t = -(o.delay || 0); q.d = dur; q.fade = o.fade; q.rev = o.rev; q.a = u.a.value; q.kind = kind; q.m.renderOrder = kind === 6 ? 2 : 5; if (o.delay) q.m.visible = false; return q;
  }
  off(q) { if (q) { q.on = false; q.keep = false; q.m.visible = false; } }
  tick(dt) { for (const q of this.all) { if (!q.on || q.keep) continue; q.t += dt; if (q.t < 0) continue; q.m.visible = true; const k = q.t / q.d; if (k >= 1) { this.off(q); continue; } const u = q.m.material.uniforms; u.k.value = q.rev ? 1 - k : k; if (q.fade || q.kind === 2) u.a.value = q.a * Math.min(1, (1 - k) * 2.2); } }
  clear() { for (const q of this.all) this.off(q); }
}

// ============================================================
//  ロボ（6部位＋コア）。動きは全部プログラムで作る
// ============================================================
const SOCK = [[0, 0.65, 0], [0, 0.35, 0], [-0.5, 0.5, 0], [0.5, 0.5, 0], [0, 0.45, -0.35], [0, 0, 0]]; // 腰(0,0.5,0)から見た取り付け位置
export const SOCK_Y = [1.5, 0.85, 1.0, 1.0, 0.95, 0.3];
const SPIN = { fan: 5, bit: 3, drum: 1.2, wheelr: 0, wheell: 0, brushr: 5, brushl: -5, lamp: 4, globe: 0.8, halo: 1.6, hand1: 0.5, hand2: 3, top: 3, crank: 1.5, wheelfr: 0, wheelfl: 0, wheelbr: 0, wheelbl: 0, ga: 1.4, gb: -1.9 };
// 姿勢の数字: 0前かがみ 1ひねり 2横かたむき 3腰の高さ 4体ごと前へ 5-7打つ腕(上下,左右,ひじ) 8-10反対の腕 11頭の上下 12前へ出す
const REST = [0.04, 0, 0, 0, 0, 0.98, -0.14, -0.62, 0.98, -0.14, -0.62, 0, 0];
const ps = (o) => { const p = REST.slice(); for (const k in o) p[k] = o[k]; return p; };
const POSE = {
  jab: [ps({ 0: 0.02, 1: -0.6, 5: 0.7, 6: -0.35, 7: -1.9 }), ps({ 0: 0.2, 1: 0.62, 5: 0.03, 6: 0.12, 7: 0.02, 12: 0.22 }), ps({ 0: 0.18, 1: 0.6, 5: 0.05, 6: 0.14, 7: 0, 12: 0.2 })],
  hookp: [ps({ 0: 0.05, 1: -0.85, 5: 0.35, 6: -1.0, 7: -1.2 }), ps({ 0: 0.24, 1: 0.8, 5: 0.08, 6: 0.5, 7: -0.35, 12: 0.16 }), ps({ 0: 0.2, 1: 1.0, 5: 0.1, 6: 0.8, 7: -0.5, 12: 0.1 })],
  upper: [ps({ 0: 0.45, 1: -0.9, 3: -0.12, 5: 1.5, 6: -0.3, 7: -0.9 }), ps({ 0: -0.12, 1: 0.8, 3: 0.08, 5: -0.35, 6: 0.15, 7: -0.35, 12: 0.24 }), ps({ 0: -0.2, 1: 0.9, 3: 0.1, 5: -1.1, 6: 0.1, 7: -0.2, 12: 0.15 })],
  sweep: [ps({ 0: 0.1, 1: -1.05, 5: 0.22, 6: -1.35, 7: -0.35, 8: 0.7, 9: -0.7 }), ps({ 0: 0.2, 1: 0.15, 5: 0.12, 6: -0.1, 7: 0, 8: 1.0, 9: -0.9 }), ps({ 0: 0.18, 1: 0.95, 5: 0.16, 6: 0.85, 7: -0.1, 8: 1.2, 9: -1.0 })],
  slam: [ps({ 0: -0.28, 1: -0.35, 3: 0.06, 5: -1.9, 6: -0.1, 7: -0.5 }), ps({ 0: 0.45, 1: 0.35, 3: -0.08, 5: 0.32, 6: 0.05, 7: 0, 12: 0.2 }), ps({ 0: 0.4, 1: 0.3, 3: -0.08, 5: 0.4, 6: 0.05, 7: 0, 12: 0.15 })],
  drill: [ps({ 0: 0.0, 1: -0.6, 5: 0.6, 6: -0.2, 7: -1.4 }), ps({ 0: 0.28, 1: 0.5, 5: 0.03, 6: 0.1, 7: 0, 12: 0.2 }), ps({ 0: 0.3, 1: 0.5, 5: 0.03, 6: 0.1, 7: 0, 12: 0.24 })],
  aim: [ps({ 0: 0.02, 1: -0.25, 5: 0.25, 6: -0.1, 7: -0.9 }), ps({ 0: 0.14, 1: 0.22, 5: 0.02, 6: 0.02, 7: 0, 8: 0.6, 9: 0.35, 10: -0.9 }), ps({ 0: 0.02, 1: 0.1, 5: -0.12, 6: 0.02, 7: -0.25, 8: 0.6, 9: 0.35, 10: -0.9 })],
  toss: [ps({ 0: -0.1, 1: -0.35, 5: -0.25, 6: -0.1, 7: -0.6 }), ps({ 0: -0.05, 1: 0.25, 5: -0.72, 6: 0, 7: 0 }), ps({ 0: 0.0, 1: 0.1, 5: -0.55, 6: 0, 7: -0.25 })],
  back: [ps({ 0: 0.0, 3: -0.05, 5: 1.2, 8: 1.2, 6: -0.5, 9: -0.5 }), ps({ 0: 0.42, 3: -0.08, 5: 1.5, 8: 1.5, 6: -0.6, 9: -0.6 }), ps({ 0: 0.36, 3: -0.06, 5: 1.4, 8: 1.4, 6: -0.6, 9: -0.6 })],
  burst: [ps({ 0: 0.5, 3: -0.2, 5: 1.5, 8: 1.5, 6: 0.3, 9: 0.3, 7: -1.4, 10: -1.4, 11: 0.3 }), ps({ 0: -0.25, 3: 0.08, 5: -0.2, 8: -0.2, 6: -1.2, 9: -1.2, 7: 0, 10: 0, 11: -0.3 }), ps({ 0: -0.18, 3: 0.04, 5: 0, 8: 0, 6: -1.2, 9: -1.2, 7: 0, 10: 0, 11: -0.2 })],
  butt: [ps({ 0: -0.5, 3: 0.02, 5: 1.6, 8: 1.6, 6: -0.5, 9: -0.5, 7: -0.3, 10: -0.3, 11: -0.35 }), ps({ 0: 1.02, 3: -0.04, 5: 1.9, 8: 1.9, 6: -0.4, 9: -0.4, 7: 0, 10: 0, 11: 0.2, 12: 0.2 }), ps({ 0: 0.8, 3: -0.06, 5: 1.7, 8: 1.7, 6: -0.4, 9: -0.4, 11: 0.1 })],
  beam: [ps({ 0: -0.35, 3: -0.06, 5: 1.3, 8: 1.3, 6: -0.4, 9: -0.4, 11: -0.35 }), ps({ 0: 0.2, 3: -0.05, 5: 1.2, 8: 1.2, 6: -0.7, 9: -0.7, 11: 0.12 }), ps({ 0: 0.14, 3: -0.03, 5: 1.1, 8: 1.1, 6: -0.6, 9: -0.6, 11: 0.05 })],
  dash: [ps({ 0: 0.3, 3: -0.14, 5: 1.4, 8: 1.4 }), ps({ 0: 0.62, 3: -0.08, 5: 2.0, 8: 2.0, 6: -0.25, 9: -0.25, 7: -0.1, 10: -0.1 }), ps({ 0: 0.2, 5: 1.3, 8: 1.3 })],
  wind: [ps({ 0: 0.42, 3: -0.1, 5: 2.0, 8: 2.0, 6: 0.3, 9: 0.3, 7: -0.6, 10: -0.6, 11: 0.12 }), ps({ 0: -0.22, 3: 0.08, 5: -0.9, 8: -0.9, 6: -0.9, 9: -0.9, 7: -0.2, 10: -0.2, 11: -0.25 }), ps({ 0: -0.1, 5: 0.2, 8: 0.2, 6: -0.7, 9: -0.7 })],
  mine: [ps({ 0: -0.12, 3: 0.02, 5: -0.5, 8: -0.5, 6: 0.14, 9: 0.14, 7: -0.5, 10: -0.5 }), ps({ 0: 0.55, 3: -0.2, 5: 0.75, 8: 0.75, 6: 0.1, 9: 0.1, 7: 0, 10: 0, 11: -0.3 }), ps({ 0: 0.3, 3: -0.1, 5: 0.8, 8: 0.8, 7: -0.2, 10: -0.2 })],
  rocket: [ps({ 0: 0.35, 3: -0.16, 5: 1.5, 8: 1.5, 7: -1, 10: -1 }), ps({ 0: 1.25, 3: 0.12, 5: 2.3, 8: 2.3, 6: -0.2, 9: -0.2, 7: 0, 10: 0, 11: -0.9 }), ps({ 0: 1.0, 5: 2, 8: 2, 11: -0.5 })],
  tackle: [ps({ 0: 0.1, 1: -0.5, 3: -0.08 }), ps({ 0: 0.55, 1: 0.9, 3: -0.06, 12: 0.15 }), ps({ 0: 0.4, 1: 0.7 })],
  air: [ps({ 0: 0.08, 5: 0.35, 8: 0.35, 6: -0.95, 9: -0.95, 7: -0.4, 10: -0.4 })],
  win: [ps({ 0: -0.18, 5: -2.3, 8: -2.3, 6: -0.3, 9: -0.3, 7: -0.15, 10: -0.15, 11: -0.2 })],
  sleep: [ps({ 0: 0.45, 3: -0.1, 5: 1.45, 8: 1.45, 7: -0.1, 10: -0.1, 11: 0.5 })],
  guard: [ps({ 0: 0.12, 3: -0.08, 5: 0.6, 8: 0.6, 6: 0.35, 9: 0.35, 7: -1.2, 10: -1.2 })],
  stun: [ps({ 0: -0.25, 5: 0.7, 8: 0.7, 6: -0.7, 9: -0.7, 7: -0.3, 10: -0.3, 11: -0.25 })],
  fall: [ps({ 0: -0.4, 5: -1.6, 8: -1.6, 6: -0.8, 9: -0.8, 7: 0, 10: 0, 11: -0.3 })],
  play: [ps({ 0: -0.3, 3: 0.04, 5: -1.3, 8: -1.3, 6: -0.15, 9: -0.15, 7: -0.5, 10: -0.5, 11: -0.3 }), ps({ 0: 0.55, 3: -0.14, 5: 0.35, 8: 0.35, 6: 0.05, 9: 0.05, 7: 0, 10: 0, 11: 0.25, 12: 0.1 }), ps({ 0: 0.45, 3: -0.12, 5: 0.4, 8: 0.4, 6: 0.05, 9: 0.05, 7: -0.1, 10: -0.1, 11: 0.2 })],
  organ: [ps({ 0: 0.25, 3: -0.1, 5: 1.3, 8: 1.3, 6: 0.2, 9: 0.2, 7: -1.0, 10: -1.0, 11: 0.2 }), ps({ 0: -0.16, 3: 0.02, 5: -0.25, 8: -0.25, 6: -0.75, 9: -0.75, 7: -0.5, 10: -0.5, 11: -0.28 }), ps({ 0: -0.16, 3: 0.02, 5: -0.25, 8: -0.25, 6: -0.75, 9: -0.75, 7: -0.5, 10: -0.5, 11: -0.28 })],
  stilt: [ps({ 0: 0.16, 3: -0.18, 5: 1.2, 8: 1.2 }), ps({ 0: 0.26, 5: 0.55, 8: 0.55, 6: -0.7, 9: -0.7, 7: -0.4, 10: -0.4, 11: -0.1 }), ps({ 0: 0.2, 5: 0.7, 8: 0.7, 6: -0.6, 9: -0.6, 7: -0.4, 10: -0.4 })],
  zip: [ps({ 0: -0.1, 1: -0.85, 5: -0.7, 6: -0.5, 7: -1.2, 8: 0.6, 9: 0.2 }), ps({ 0: 0.24, 1: 0.6, 5: 0.0, 6: 0.1, 7: 0, 8: 1.3, 9: -0.5, 12: 0.22 }), ps({ 0: 0.18, 1: 0.5, 5: 0.02, 6: 0.08, 7: 0, 8: 1.2, 9: -0.5, 12: 0.16 })],
  fly: [ps({ 0: 1.0, 1: 0.25, 3: 0.04, 5: -0.95, 6: 0.05, 7: 0, 8: 1.9, 9: -0.4, 10: -0.2, 11: -0.75 })],
  mortar: [ps({ 0: -0.12, 1: -0.2, 3: -0.08, 5: -0.45, 6: 0, 7: -0.7, 8: 0.6, 9: 0.3, 10: -0.9 }), ps({ 0: -0.08, 1: 0.12, 3: -0.16, 5: -0.95, 6: 0.04, 7: 0, 8: 0.5, 9: 0.35, 10: -0.9, 11: -0.15 }), ps({ 0: -0.06, 1: 0.1, 3: -0.14, 5: -0.92, 6: 0.04, 7: 0, 8: 0.5, 9: 0.35, 10: -0.9, 11: -0.15 })],
  flip: [ps({ 0: -0.32, 3: 0.08, 5: -1.9, 8: -1.9, 6: 0.1, 9: 0.1, 7: -0.3, 10: -0.3, 11: -0.3 }), ps({ 0: 1.0, 3: -0.42, 5: 0.5, 8: 0.5, 6: 0.05, 9: 0.05, 7: 0, 10: 0, 11: -0.6, 12: 0.18 }), ps({ 0: 0.85, 3: -0.36, 5: 0.35, 8: 0.35, 6: 0.05, 9: 0.05, 7: 0, 10: 0, 11: -0.55, 12: 0.12 })],
  glide: [ps({ 0: -0.05, 5: -1.12, 8: -1.12, 6: 1.3, 9: 1.3, 7: 0, 10: 0, 11: -0.12 })],
};
function poseOf(d, cmb) { // 技の型 → [構え, 打つ, ふりぬき]
  switch (d.type) {
    case 'combo': return d.ang >= 70 ? POSE.sweep : cmb === 0 ? POSE.jab : cmb === 1 ? POSE.hookp : POSE.upper;
    case 'heavy': return d.sp && d.sp.ext ? POSE.drill : d.ang >= 60 ? POSE.sweep : POSE.slam;
    case 'drill': case 'magnet': return POSE.drill;
    case 'gust': return POSE.aim;
    case 'shot': return d.kind === 2 ? POSE.aim : POSE.back;
    case 'boomer': return POSE.sweep;
    case 'lob': return POSE.toss;
    case 'lottery': return POSE.slam;
    case 'ring': return POSE.burst;
    case 'hook': return POSE.back;
    case 'headbutt': return POSE.butt;
    case 'beam': return POSE.beam;
    case 'dash': return d.sp.tall ? POSE.stilt : POSE.dash;
    case 'charge': return POSE.rocket;
    case 'wind': return POSE.wind;
    case 'mine': return POSE.mine;
    case 'keys': return POSE.play;
    case 'organ': return POSE.organ;
    case 'zip': return POSE.zip;
    case 'hanabi': return POSE.mortar;
    case 'tatami': return POSE.flip;
    default: return POSE.tackle;
  }
}
const grp = (p, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); p && p.add(g); return g; };
const TUBES = ['tua', 'tub', 'tuc'], RUST = ['rusta', 'rustb', 'rustc', 'rustd', 'ruste'], HANA = [['#3fc4ff', '#d8f6ff'], ['#ff8a1f', '#ffd84a'], ['#5fe83a', '#e4ff8a'], ['#ff4fa8', '#ffe14a']]; // 花火の色（近く・中くらい・遠く・大玉）
const lens = {}; // 腕の長さ（だらんと下げた時に地面へ刺さらないように）
function armLen(key) { if (lens[key]) return lens[key]; const b = new THREE.Box3(); const o = cloneModel(key, false); if (!o) return 0.9; o.updateMatrixWorld(true); b.setFromObject(o); return (lens[key] = b.max.z); }

// 同じエリアのパーツを3つ以上付けると、エリアの色の光が2つ、体のまわりを回る
export function setGlow(w, rb, dt) {
  rb.sg = (rb.sg || 0) + dt; if (rb.sg < 0.055) return; const t = rb.sg; rb.sg = 0; if (rb.far || !rb.root.visible) return; const n = {}; let c = null; for (const v of rb.slots) if (v) { const a = PARTS[v.id].area; if (a && a < 99 && (n[a] = (n[a] || 0) + 1) >= B.setNeed) c = AREAS[a].color; } if (!c) return;
  const q = rb.root.position, a = (rb.sa = (rb.sa || 0) + t * 4.4); for (const o of [0, PI]) w.fx.add(P.GLOW, q.x + Math.cos(a + o) * 0.85, q.y + 0.75 + Math.sin(a * 0.7 + o) * 0.42, q.z + Math.sin(a + o) * 0.85, 0, 0.25, 0, 0.15, 0.42, c);
}
let XR = null; const xrMat = () => { // 物のかげに入った所だけに出る、しま模様
  if (XR) return XR; XR = new THREE.MeshBasicMaterial({ color: '#ffe9b8', depthFunc: THREE.GreaterDepth, depthWrite: false, fog: false, toneMapped: false });
  XR.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvec4 q9 = projectionMatrix * (mvPosition + vec4(0., 0., .35, 0.)); gl_Position.z = q9.z / q9.w * gl_Position.w;'); s.fragmentShader = s.fragmentShader.replace('void main() {', 'void main() {\n  if (mod(gl_FragCoord.x + gl_FragCoord.y, 15.) > 5.) discard;'); }; return XR;
};
export class Robot {
  // o = { parts:[[番号,+]...], a:色, b:色, far:遠く用だけ }
  constructor(o = {}) {
    this.root = new THREE.Group(); this.lift = grp(this.root); this.tip = grp(this.lift, 0, 0.5, 0); this.legs = grp(this.tip); this.torso = grp(this.tip);
    this.sock = SOCK.map((p, i) => (i === 5 ? this.legs : grp(this.torso, p[0], p[1], p[2]))); this.sock[3].scale.x = -1; this.arm = [2, 3].map((i) => grp(this.sock[i])); this.headG = grp(this.sock[0]);
    this.a = o.a || '#ff8a3d'; this.b = o.b || '#3fa7ff'; this.c = o.c || '#7fe8ff'; this.farOnly = !!o.far; this.far = this.farOnly; this.slots = new Array(6).fill(null); this.mats = []; this.shadow = o.shadow !== false;
    this.core = this.mk('core', 0, -1); this.sockCore = grp(this.torso, 0, 0.35, 0); this.sockCore.add(this.core.o);
    this.p = REST.slice(); this.q = REST.slice(); this.ph = Math.random() * 6; this.kx = this.kz = this.kvx = this.kvz = 0; this.g = 0; this.t = Math.random() * 9; this.spinV = 0; this.vis = true; this.sp = 0; this.hop = 0; this.lx = this.lz = null; this.sq = 0; this.sqv = 0; this.trail = 0; this.fxT = 0; this.rl = this.ra = this.rv = 0;
    if (o.parts) o.parts.forEach((q, s) => q && q[0] && this.set(s, q[0], q[1] || 0));
    this.refresh();
  }
  mk(key, plus, slot, id) {
    const m = makeMatte(), g = makeGlow(), mu = m.userData.u, gu = g.userData.u; mu.uA.value.set(this.a); mu.uB.value.set(this.b); gu.uA.value.set(this.c); if (plus >= 10) mu.uFx.value.y = 1;
    if (this.fd != null) { m.alphaHash = g.alphaHash = true; m.opacity = g.opacity = this.fd; }
    const o = cloneModel(key, this.far, { m, g }, this.shadow); const v = { key, id, plus, slot, m, g, fx: mu.uFx.value, pow: gu.uPow, o: o || new THREE.Group(), n: {}, burn: 0, hit: 0 }; if (o && !this.far) v.n = nodesOf(o); v.y0 = {}; for (const k in v.n) v.y0[k] = [v.n[k].position.x, v.n[k].position.y, v.n[k].position.z, v.n[k].rotation.x, v.n[k].rotation.y, v.n[k].rotation.z]; this.mats.push(m, g); if (this.xr != null) this.twin(v.o); return v;
  }
  twin(o) { const L = []; o.traverse((c) => { if (c.isMesh && !c.userData.xr) L.push(c); }); for (const c of L) { const t = new THREE.Mesh(c.geometry, xrMat()); t.userData.xr = 1; t.renderOrder = 8; t.visible = this.xr; c.renderOrder = 9; c.add(t); } }
  xray(on) { if (this.xr === on || (!on && this.xr == null)) return; const n = this.xr == null; this.xr = on; if (n) for (const v of [this.core, ...this.slots]) if (v) this.twin(v.o); this.root.traverse((c) => { if (c.userData.xr) c.visible = on; }); } // 物のかげの自分を、しま模様で見せる
  set(slot, id, plus = 0) { // 部位を付ける。id=0 で外す
    const old = this.slots[slot]; if (old && old.id === id && old.plus === plus) return; if (old) { old.o.removeFromParent(); this.drop(old); } this.slots[slot] = null;
    if (!id || !PARTS[id]) { this.refresh(); return; }
    const v = this.mk(PARTS[id].key, plus, slot, id); this.slots[slot] = v; (slot === 0 ? this.headG : slot === 2 ? this.arm[0] : slot === 3 ? this.arm[1] : this.sock[slot]).add(v.o);
    if (slot === 2 || slot === 3) { const L = armLen(PARTS[id].key), low = Math.min(0.42, Math.asin(clamp(0.6 / Math.max(0.3, L - 0.3), 0, 1))); v.rest = low - 0.98; }
    this.refresh();
  }
  drop(v) { for (const m of [v.m, v.g]) { m.dispose(); const i = this.mats.indexOf(m); if (i >= 0) this.mats.splice(i, 1); } }
  refresh() { const n = this.core.n; if (n.eye) n.eye.visible = !this.slots[0]; }
  setLod(far) { if (this.farOnly || far === this.far) return; this.far = far; const old = this.slots.slice(); this.core.o.removeFromParent(); this.drop(this.core); this.core = this.mk('core', 0, -1); this.sockCore.add(this.core.o); old.forEach((v, s) => { if (!v) return; v.o.removeFromParent(); this.drop(v); this.slots[s] = null; const { hit, burn } = v; this.set(s, v.id, v.plus); this.slots[s].hit = hit; this.slots[s].burn = burn; }); this.refresh(); }
  color(a, b, c) { this.a = a; this.b = b; if (c) this.c = c; for (const v of [this.core, ...this.slots]) if (v) { v.m.userData.u.uA.value.set(a); v.m.userData.u.uB.value.set(b); if (c) v.g.userData.u.uA.value.set(c); } }
  fade(k) { const on = this.fd == null; this.fd = k; for (const m of this.mats) { m.opacity = k; if (on) { m.alphaHash = true; m.needsUpdate = true; } } } // 点々に抜いて透けさせる（0〜1）
  tint(col) { for (const v of [this.core, ...this.slots]) if (v) v.m.userData.u.uTint.value.set(col); }
  ice(k) { for (const v of [this.core, ...this.slots]) if (v) v.fx.z = k; }
  flash(slot, k = 1) { const v = this.slots[slot]; if (v) v.hit = Math.max(v.hit, k); this.core.hit = Math.max(this.core.hit, k * 0.6); }
  kick(x, z, p) { const c = Math.cos(-this.root.rotation.y), s = Math.sin(-this.root.rotation.y), lx = x * c + z * s, lz = -x * s + z * c; this.kvx += lz * p; this.kvz -= lx * p; }
  // 部位の世界での位置
  at(slot, out = new V3()) { const s = this.sock[slot] || this.torso; s.updateWorldMatrix(true, false); return out.setFromMatrixPosition(s.matrixWorld); }
  tipAt(slot, z, out = new V3()) { const v = this.slots[slot], n = v && v.n.elbow; const o = n || (slot === 2 ? this.arm[0] : slot === 3 ? this.arm[1] : this.sock[slot]); o.updateWorldMatrix(true, false); return out.set(0, 0, n ? z - 0.3 : z).applyMatrix4(o.matrixWorld); }
  // st = { spd:速さ, mx,mz:進む向き(世界), act,d,af,cmb, y,vy, stun, grd, sleep, win, ko, id… }
  anim(dt, st) {
    this.t += dt; const { act, d } = st, q = this.q, sideL = act === 4; let T = REST, k = 14, plan = null; const yaw = this.root.rotation.y, noLegs = !this.slots[5];
    if (st.win) T = POSE.win[0]; else if (st.fall) T = POSE.fall[0]; else if (st.sleep) T = POSE.sleep[0]; else if (act && d && d.f && d.type !== 'roll') {
      const [s, a, r] = d.f, n = st.af, P3 = poseOf(d, st.cmb); plan = P3; const w = Math.max(3, s - (s > 14 ? 5 : 4)); k = 34;
      const hv = d.type === 'heavy' && !d.sp.ext; if (n < w) { T = P3[0]; k = 12 + 90 / w; } else if (n < s + a) { const t = clamp((n - w) / Math.max(1, s + (hv || d.ang >= 60 ? a : 2) - w), 0, 1); if (hv || d.type === 'boomer' || (d.type === 'combo' && d.ang >= 70)) { T = t < 0.5 ? lerpP(P3[0], P3[1], t * 2) : lerpP(P3[1], P3[2], t * 2 - 1); k = 60; } else { T = n < s + 2 ? P3[1] : lerpP(P3[1], P3[2], clamp((n - s - 2) / Math.max(1, a), 0, 1)); k = 55; } } else { T = lerpP(P3[2], REST, ease(clamp((n - s - a) / Math.max(1, r), 0, 1))); k = 22; }
      if (d.type === 'zip' && st.cmb) { const g = n - (s + a + r - 15); T = st.cmb < 30 ? POSE.fly[0] : g < 4 ? POSE.sweep[1] : lerpP(POSE.sweep[2], REST, ease(clamp((g - 4) / 11, 0, 1))); k = st.cmb < 30 ? 26 : 60; } // けん玉：飛んでいく間と、切りつけ
    } else if (st.stun > 3) { T = POSE.stun[0]; k = 20; } else if (st.grd) { T = POSE.guard[0]; k = 22; } else if (st.glide) { T = POSE.glide[0]; k = 18; } else if (st.y > 0.06) { T = POSE.air[0]; k = 16; }
    const arms = act === 3 || act === 4, m = 1 - Math.exp(-dt * k);
    for (let i = 0; i < 13; i++) { let v = T[i]; if (sideL && i === 1) v = -v; q[i] = v; }
    if (sideL && T !== REST) { for (let i = 5; i < 8; i++) { const a = q[i]; q[i] = q[i + 3]; q[i + 3] = a; } }
    if (act && d && d.type === 'wind' && st.af < d.f[0]) { q[1] += Math.sin(st.af * 0.95) * 0.34; q[3] -= Math.abs(Math.sin(st.af * 0.95)) * 0.05; } // キリキリと巻く
    if (act && d && d.type === 'keys' && st.af >= d.f[0] - 6) { const a = Math.sin(st.af * 1.1) * 0.42 * clamp((d.f[0] + d.f[1] + d.f[2] - st.af) / 14, 0, 1); q[5] += a; q[8] -= a; q[11] += Math.abs(a) * 0.3; } // 両手で、かわるがわる鍵盤をたたく
    if (act && d && d.type === 'organ' && st.af < d.f[0] + d.f[1]) { const a = st.af * 0.262, m0 = clamp(st.af / d.f[0], 0, 1); q[5] += Math.sin(a) * 0.35 * m0; q[8] += Math.sin(a) * 0.35 * m0; q[6] += Math.cos(a * 2) * 0.22 * m0; q[9] += Math.cos(a * 2) * 0.22 * m0; q[1] += Math.sin(a / 2) * 0.12 * m0; } // 指揮者のように、腕をふる
    if (act && d && d.type === 'hanabi' && st.af >= d.f[0] && st.af < d.f[0] + d.f[1] + 8) { const u = Math.max(0, 1 - ((st.af - d.f[0]) % d.sp.gap) / 8), o = sideL ? 8 : 5; q[o] += 0.34 * u; q[0] -= 0.15 * u; q[3] -= 0.08 * u; } // 1発ごとに、反動でのけぞる
    // 歩き
    const sp = st.spd || 0; this.sp += (sp - this.sp) * Math.min(1, dt * 14); const run = clamp(this.sp / 6, 0, 1.3), onG = !(st.y > 0.05); this.ph += this.sp * dt * (noLegs ? 2.2 : 2.7);
    const sn = Math.sin(this.ph), cs = Math.cos(this.ph); let rel = 0, back = 1;
    if (this.sp > 0.4 && (st.mx || st.mz)) { rel = Math.atan2(st.mx, st.mz) - yaw; rel = Math.atan2(Math.sin(rel), Math.cos(rel)); if (Math.abs(rel) > 1.9) { rel -= Math.sign(rel) * PI; back = -1; } rel = clamp(rel, -1.1, 1.1); }
    if (T === REST || T === POSE.guard[0]) { q[5] += sn * 0.42 * run * back; q[8] -= sn * 0.42 * run * back; q[0] += run * 0.16 * back; q[1] += sn * 0.13 * run; q[3] += onG ? Math.abs(cs) * 0.055 * run : 0; q[0] += Math.sin(this.t * 2.1) * 0.012; q[3] += Math.sin(this.t * 2.1) * 0.008; q[11] += Math.sin(this.t * 1.3) * 0.02; }
    const p = this.p; for (let i = 0; i < 13; i++) p[i] += (q[i] - p[i]) * m;
    // 当たった時のゆれ（ばね）
    this.kvx += (-this.kx * 190 - this.kvx * 13) * dt; this.kvz += (-this.kz * 190 - this.kvz * 13) * dt; this.kx = clamp(this.kx + this.kvx * dt, -0.9, 0.9); this.kz = clamp(this.kz + this.kvz * dt, -0.9, 0.9);
    this.sqv += (-this.sq * 260 - this.sqv * 15) * dt; this.sq = clamp(this.sq + this.sqv * dt, -0.35, 0.35);
    let jx = 0, jy = 0; if (d && act && d.f && st.af >= d.f[0] && st.af < d.f[0] + d.f[1] && (d.type === 'drill' || d.type === 'gust' || d.type === 'beam' || d.type === 'magnet')) { jx = rand(-0.02, 0.02); jy = rand(-0.02, 0.02); }
    const tor = this.torso.rotation; tor.set(p[0] + this.kx, p[1], p[2] + this.kz, 'YXZ'); this.torso.position.set(Math.sin(p[1]) * -0.0 + jx, 0, p[12]);
    this.headG.rotation.set(p[11] + this.kx * 0.6 - p[0] * 0.45, -p[1] * 0.75, this.kz * 0.6); this.headG.scale.setScalar(1); this.headG.position.set(0, 0, 0);
    const el = [0, 0]; for (let i = 0; i < 2; i++) { const o = 5 + i * 3, v = this.slots[2 + i]; const r = v ? v.rest || 0 : 0, calm = clamp(1 - Math.abs(p[o] - 0.98) * 1.2, 0, 1); this.arm[i].rotation.set(p[o], p[o + 1], 0, 'YXZ'); el[i] = mix(p[o + 2], r, calm); if (v && v.n.elbow) v.n.elbow.rotation.x = el[i]; else if (v) this.arm[i].rotation.x = p[o] + el[i] * 0.6; }
    // 足
    const fly = act && d && d.type === 'zip' && st.cmb > 0 && st.cmb < 30, tall = act === 6 && d && d.sp && d.sp.tall && st.af >= d.f[0] - 4 && st.af < d.f[0] + d.f[1] + 4; this.hi = (this.hi || 0) + ((tall ? 1 : 0) - (this.hi || 0)) * Math.min(1, dt * (tall ? 22 : 13)); this.fy = (this.fy || 0) + ((fly ? 0.28 : 0) - (this.fy || 0)) * Math.min(1, dt * 16); // hi=竹馬がのびた高さ fy=けん玉で飛んでいる高さ
    const L = this.slots[5]; this.legs.rotation.y += (rel - this.legs.rotation.y) * Math.min(1, dt * 14); this.legs.rotation.x = this.tip.rotation.x * 0;
    if (L) { const amp = onG ? run * 0.78 * back : 0, dashing = act === 6 && d && d.type === 'dash'; let r = sn * amp, l = -sn * amp; if (!onG) { r = -0.5; l = 0.35; } if (dashing) { r = 0.75; l = -0.55; } if (tall) { r = Math.sin(st.af * 0.52) * 0.62; l = -r; } if (fly) { r = 0.95; l = 0.7; } if (st.glide) { r = Math.sin(this.t * 3.1) * 0.22 - 0.1; l = Math.sin(this.t * 3.1 + 1.4) * 0.22 - 0.1; } if (st.fall) { r = Math.sin(this.t * 16) * 0.9; l = -r; } if (L.n.legr) { L.n.legr.rotation.x += (r - L.n.legr.rotation.x) * Math.min(1, dt * 30); L.n.legl.rotation.x += (l - L.n.legl.rotation.x) * Math.min(1, dt * 30); } else { this.legs.rotation.x = onG ? run * 0.06 : 0; } }
    // 腰の高さと、体ごとの向き
    let y = p[3], rx = p[4], rz = 0; if (noLegs) { y -= 0.44; const h = Math.abs(sn) * 0.13 * Math.min(1, run * 2); y += onG ? h : 0; rz = cs * 0.16 * Math.min(1, run * 2); } this.legs.position.y = -p[3] * 0.6; if (this.hi > 0.01) y += this.hi * (0.455 - (L && L.n.legr ? (1 - Math.cos(L.n.legr.rotation.x)) * 0.95 : 0)); y += this.fy; if (st.glide) rz += Math.sin(this.t * 2.6) * 0.1;
    if (act && d && d.type === 'roll') { const n = st.af, [s, a, r] = d.f, on = n >= s && n < s + a, g = n < s ? n / s : on ? 1 : clamp(1 - (n - s - a) / r, 0, 1); this.spinV += dt * 17 * (on ? 1 : 0.2); rx = on ? this.spinV : 0; this.headG.position.y = -0.62 * g; this.headG.scale.setScalar(1 + 1.3 * g); y += 0.12 * g; } else if (st.fall) { this.spinV += dt * 5; rx = this.spinV; } else this.spinV = 0;
    if (st.ko) { rx = -1.35 * Math.min(1, st.ko * 3); y -= 0.25 * Math.min(1, st.ko * 3); }
    const bare = noLegs && !act && !st.ko && !st.fall && !this.slots[1] && !this.slots[2] && !this.slots[3] && !this.slots[4]; this.rl += ((bare ? 1 : 0) - this.rl) * Math.min(1, dt * 9); // 頭とコアだけ：玉のように転がる
    if (this.rl > 0.01) { const g2 = this.rl; if (this.sp > 0.6) this.ra += (this.sp * dt) / 0.46; else { const z = Math.round(this.ra / TAU) * TAU; this.rv += ((z - this.ra) * 60 - this.rv * 7) * dt; this.ra += this.rv * dt; } if (this.sp > 0.6) this.rv = 0; rx = mix(rx, this.ra, g2); rz = mix(rz, Math.sin(this.ra * 0.5 + 0.6) * 0.1 * Math.min(1, run * 3), g2); this.torso.position.y -= 0.5 * g2; this.headG.position.y -= 0.3 * g2; y = mix(y, -0.03 + Math.abs(Math.sin(this.ra)) * 0.07, g2); } else { this.ra = 0; this.rv = 0; }
    { const on = act === 6 && d && d.id === 42 && st.af >= d.f[0] - 3 && st.af < d.f[0] + d.f[1] + 4; this.tw = on ? (this.tw || 0) + dt * 24 : Math.abs((this.tw || 0) % TAU) < 0.02 ? 0 : (this.tw % TAU) * Math.exp(-dt * 13); this.lift.rotation.y = this.tw; } // コマの足：体ごと回る
    this.tip.rotation.set(rx, 0, rz); this.lift.position.y = y; const s = 1 + this.sq; this.lift.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
    // 盾は背中から前へ回る
    this.g += ((st.grd ? 1 : 0) - this.g) * Math.min(1, dt * 22); const bk = this.sock[4], g = this.g; bk.position.set(Math.sin(g * PI) * 0.75, mix(0.45, 0.32, g), mix(-0.35, 0.6, g)); bk.rotation.y = g * PI;
    if (!this.far) this.gear(dt, st, act, d);
    for (const v of [this.core, ...this.slots]) if (v) { v.hit = Math.max(0, v.hit - dt * 7); v.fx.x = v.hit * 0.85; v.fx.w = v.burn; }
  }
  gear(dt, st, act, d) { // 回る部品、開く部品
    const on = act && d && d.f && st.af >= d.f[0] - 6 && st.af < d.f[0] + d.f[1] + 10;
    for (let s = 0; s < 6; s++) {
      const v = this.slots[s]; if (!v) continue; const n = v.n, y = v.y0, mine = on && act === s + 1, t = this.t; v.w = mix(v.w || 0, mine ? 1 : 0, Math.min(1, dt * (mine ? 14 : 3)));
      for (const k in n) { const o = n[k], b = SPIN[k]; if (b != null) { const ax = NODE.exec(nameOf(o))[2], w = k.startsWith('wheel') ? this.sp * 6 : b * (1 + v.w * (k === 'bit' ? 14 : k === 'drum' ? 16 : 9)); o.rotation[ax] += w * dt; } }
      switch (v.key) {
        case 'kd_toaster': n.bread.position.y = y.bread[1] + (st.cd && st.cd[s] > 60 ? -0.16 : v.w * 0.07); break;
        case 'kd_rice': n.lid.rotation.x = -1.15 * v.w; break;
        case 'gk_ruler': n.blade.visible = !st.thrown; break;
        case 'hn_clock': if (n.lids) n.lids.rotation.x = y.lids[3] + (st.sleep ? 0 : -1.4); if (n.hammer) n.hammer.rotation.z = st.wake ? Math.sin(t * 60) * 0.5 : 0; break;
        case 'hn_kettle': n.lid.position.y = y.lid[1] + Math.abs(Math.sin(t * 19)) * 0.02 * (1 + v.w * 4); break;
        case 'hn_cat': n.paw.rotation.x = Math.sin(t * 3.2) * 0.5 - 0.2; break;
        case 'hn_wallet': n.moth.position.set(y.moth[0] + Math.sin(t * 2.1) * 0.07, y.moth[1] + Math.sin(t * 3.3) * 0.06, y.moth[2] + Math.cos(t * 2.1) * 0.06); n.moth.rotation.y = t * 2; break;
        case 'kj_ball': n.chain.rotation.x = v.w * -0.15 + Math.sin(t * 2.5) * 0.06 + (this.p[5] > 0.8 && !mine ? 0.75 : 0); break;
        case 'kj_hook': n.hook.rotation.x = Math.sin(t * 1.9) * 0.14 + this.kx; n.hook.visible = !st.thrown; break;
        case 'kj_shovel': n.bucket.rotation.x = mine ? -0.35 : 0.12; break;
        case 'om_top': n.top.rotation.y += this.sp * 2.4 * dt; break;
        case 'om_punch': { const a = act === s + 1 && d && d.f ? st.af : -1, [s0, a0, r0] = a < 0 ? [1, 1, 1] : d.f, e = a < 0 ? 0 : a < s0 - 1 ? -0.17 * ease(a / s0) : a < s0 + 2 ? (a - s0 + 1) / 3 : a < s0 + a0 ? 1 : 1 - ease(clamp((a - s0 - a0) / (r0 * 0.75), 0, 1)), L = e > 0 ? e * 2.65 : e * 0.6; n.glove.position.z = y.glove[2] + L; n.coil.scale.z = Math.max(0.3, 1 + L / 0.215); break; } // グローブがのびる
        case 'om_key': { const wd = st.wnd || 0; n.key.rotation.z += dt * (act === s + 1 ? -24 : wd > 0 ? 10 : wd < 0 ? 0.5 : 1.6); n.gear.rotation.z += dt * (wd > 0 ? 7 : wd < 0 ? 0.3 : 1); n.gearb.rotation.z -= dt * (wd > 0 ? 9 : wd < 0 ? 0.4 : 1.3); break; }
        case 'om_jack': { const up = (v.up = mix(v.up == null ? 1 : v.up, act === s + 1 || (st.cd && st.cd[s] > 30) ? 0 : 1, Math.min(1, dt * 9))); n.lid.rotation.x = y.lid[3] * up; n.king.position.y = y.king[1] - 0.42 * (1 - up) + Math.sin(t * 3.1) * 0.025 * up; n.king.scale.setScalar(mix(0.35, 1, up)); n.king.rotation.z = Math.sin(t * 2.3) * 0.12 * up; n.king.visible = up > 0.08; break; } // 待ちが終わると、王様が顔を出す
        case 'mu_castanet': { const a = act === s + 1 && d && d.f ? st.af : -1, o = a < 0 ? 1 - 0.95 * Math.pow(Math.max(0, Math.sin(t * 2.4 + s)), 16) : a < d.f[0] - 2 ? 2 : a < d.f[0] + d.f[1] + 2 ? 0 : 1.3; v.op = mix(v.op == null ? 1 : v.op, o, Math.min(1, dt * 30)); n.shell.rotation.x = y.shell[3] * v.op; n.shellb.rotation.x = y.shellb[3] * v.op; break; } // 開いて、カチッと閉じる
        case 'mu_drum': { v.beat = Math.max(0, (v.beat || 0) - dt * 2.6); const q = Math.sin(t * 75) * v.beat; n.skin.position.z = y.skin[2] + q * 0.05; n.skin.scale.setScalar(1 + Math.abs(q) * 0.1); v.pow.value = st.mwt > 0 ? 0.28 : 1.05 + 0.3 * Math.sin(t * 4); break; } // 鳴る用意ができている時は、まん中が光る
        case 'mu_accordion': { const go = act === 6 && d && d.type === 'dash' ? Math.sin(clamp(st.af / (d.f[0] + d.f[1] + d.f[2]), 0, 1) * PI) : 0, r = Math.min(1, this.sp / 6); for (const [k, g] of [['belr', 1], ['bell', -1]]) { const w = 1 + 0.55 * go + 0.16 * r * (0.5 + 0.5 * Math.sin(this.ph * 2) * g) + 0.03 * Math.sin(t * 2.2); n[k].scale.set(w, 1 + 0.12 * go, w); } break; }
        case 'mu_trumpet': { const a = act === s + 1 && d && d.f ? st.af : -1; ['va', 'vb', 'vc'].forEach((k, i) => { const p = a < 0 ? Math.pow(Math.max(0, Math.sin(t * 1.9 + i * 2.09)), 6) : a < d.f[0] ? Math.max(0, Math.sin(a * 0.9 + i * 2.09)) : a < d.f[0] + 8 ? 1 : 0; n[k].position.y = y[k][1] - 0.045 * p; }); break; }
        case 'mu_cymbal': { v.clap = Math.max(0, (v.clap || 0) - dt * 2.6); const g = st.grd ? clamp(st.grd / 12, 0, 1) : 1, o = (1 - g) * 0.24 + bell(v.clap) * 0.2, z = Math.sin(t * 58) * (v.clap * 0.16 + (st.grd && g < 1 ? 0.04 : 0)); n.cyma.position.x = y.cyma[0] + o; n.cymb.position.x = y.cymb[0] - o; n.cyma.rotation.y = y.cyma[4] + z; n.cymb.rotation.y = y.cymb[4] - z; v.pow.value = 1 + v.clap * 2; break; } // 盾を出した時に打ち合わせる
        case 'mu_guitar': { const el = act === s + 1 && d && d.sp && d.sp.volt && st.cmb === 1, on2 = el || st.volt >= 3; n.volt.visible = on2 && Math.sin(t * 43 + s) > (el ? -0.9 : -0.35); if (on2) n.volt.scale.setScalar((el ? 1.5 : 1) * (1 + 0.14 * Math.sin(t * 61))); v.pow.value = on2 ? 1.7 + 0.5 * Math.sin(t * 30) : 0.75 + 0.3 * (st.volt || 0); break; } // 3回当てると、電気がたまる
        case 'mu_piano': { const k = v.w > 0.3 ? 11 : 2.6; n.keysa.rotation.x = y.keysa[3] + Math.max(0, Math.sin(t * k)) * 0.13; n.keysb.rotation.x = y.keysb[3] + Math.max(0, -Math.sin(t * k)) * 0.13; n.lid.rotation.x = y.lid[3] - 0.75 * v.w; break; } // だれもいないのに、鍵盤が動く
        case 'mu_organ': { const a = t * (v.w > 0.3 ? 9 : 2.2), h = 0.014 + v.w * 0.07; n.pipa.position.y = y.pipa[1] + Math.max(0, Math.sin(a)) * h; n.pipb.position.y = y.pipb[1] + Math.max(0, -Math.sin(a)) * h; v.pow.value = 1 + v.w * (0.7 + 0.4 * Math.sin(t * 18)); break; }
        // 和風の庭
        case 'wa_kasa': { // 番傘：ふだんは細くたたんで、せなかに立てる。盾の時は前に、落ちている時は頭の上に開く
          const gl = st.glide ? 1 : 0, o = gl || st.grd ? 1 : 0; v.op = mix(v.op || 0, o, Math.min(1, dt * (o ? 22 : 9))); v.gl = mix(v.gl || 0, gl, Math.min(1, dt * 15)); const q = v.op, u = v.gl, w = mix(0.27, 1 + 0.18 * bell(q), q); n.can.scale.set(w, w, mix(2.25, 1, q)); n.kasa.rotation.order = 'ZYX'; n.kasa.rotation.x = mix(1.4 * (1 - q), PI / 2, u); n.kasa.rotation.z = mix(-0.42 * (1 - q), Math.sin(t * 2.6) * 0.07, u); n.kasa.position.set(y.kasa[0], y.kasa[1] + 1.0 * u, y.kasa[2] + 0.47 * u); if (o) n.can.rotation.z += dt * (gl ? 1.6 : 3.6); break;
        }
        case 'wa_daruma': { // おきあがりこぼし：なぐられると、ゆれてもどる
          v.rk = v.rk || 0; v.rv = v.rv || 0; v.rt = (v.rt || 0) - dt; if (v.hit > 0.85 && v.rt < 0) { v.rv += (Math.random() < 0.5 ? -1 : 1) * 5.5; v.rt = 0.3; } v.rv += (-v.rk * 130 - v.rv * 3.4) * dt; v.rk = clamp(v.rk + v.rv * dt, -0.42, 0.42); n.dar.rotation.z = v.rk + Math.sin(this.ph) * 0.07 * Math.min(1, this.sp / 6); break;
        }
        case 'wa_takeuma': for (const k of ['poler', 'polel']) n[k].scale.y = 1 + 2.6 * (this.hi || 0); break; // 走る時だけ、竹がのびる
        case 'wa_kendama': n.tama.visible = !st.thrown; n.tama.rotation.x = Math.sin(t * 2.3) * 0.05 + this.kx * 0.4; break;
        case 'wa_shishi': { // 水がたまるほど筒が重くなる。頭つきで前へたおれて、カコーンともどる
          const lv = clamp((st.water || 0) / 240, 0, 1), a = act === s + 1 && d && d.f ? st.af : -1, w = a < 0 ? lv : a < d.f[0] + 2 ? st.cmb / 3 : 0; let o = 0.1 * lv + (lv >= 1 ? Math.sin(t * 34) * 0.018 : 0); if (a >= 0) { const [s0, a0] = d.f, g = a - s0 - a0; o = a < s0 ? -0.22 * ease(a / s0) : g < 0 ? 1.1 : 1.1 * Math.exp(-g * 0.34) * Math.cos(Math.min(g, 14) * 0.3); }
          n.tube.rotation.x = y.tube[3] + o; n.mizu.visible = w > 0.03; n.mizu.position.y = y.mizu[1] - 0.055 * (1 - w); n.mizu.scale.z = 0.35 + 0.65 * w; const f = (t * (lv > 0 && lv < 1 ? 1.7 : 0.55)) % 1; n.shizuku.position.y = y.shizuku[1] - f * f * 0.17; n.shizuku.scale.setScalar(f < 0.8 ? Math.min(1, f * 3) + 0.01 : 0.01); v.pow.value = 0.9 + lv * (1 + 0.25 * Math.sin(t * 9)); break;
        }
        case 'wa_hanabi': { const a = act === s + 1 && d && d.f ? st.af - d.f[0] : -99; TUBES.forEach((k, i) => { const g = a - i * 12; n[k].position.z = y[k][2] - (g >= 0 && g < 12 ? 0.17 * (1 - ease(g / 12)) : 0); }); v.pow.value = 0.9 + v.w * 0.8 + 0.15 * Math.sin(t * 5); break; } // 打った筒が下がる
        case 'wa_tatami': { const D = PARTS[v.id], up = act === s + 1 && d && d.f && st.af < d.f[0], gone = !up && st.cd && st.cd[s] > (D.cd - (v.plus >= 7 ? 5 : D.sp.life)) * 60; v.up = mix(v.up == null ? 1 : v.up, gone ? 0 : 1, Math.min(1, dt * (gone ? 40 : 9))); n.mat.visible = v.up > 0.03; n.mat.scale.y = Math.max(0.02, v.up); n.mat.rotation.x = up ? -0.55 * ease(st.af / d.f[0]) : 0; break; } // 壁が立っている間は、せなかの畳が無い
        case 'wa_sabimaru': { // 当てるほど、根もとからさびが落ちる。5段で名刀
          const r = st.rust || 0; for (let i = 0; i < 5; i++) n[RUST[i]].visible = i >= r; n.aura.visible = r >= 5; v.lid = mix(v.lid || 0, r >= 5 ? 1 : Math.pow(Math.max(0, Math.sin(t * 0.9 + s)), 18) * 0.4, Math.min(1, dt * 9)); n.lid.rotation.x = y.lid[3] - 1.35 * v.lid; v.pow.value = r >= 5 ? 1.5 + 0.5 * Math.sin(t * 9) : 0.45 + 0.1 * r; break;
        }
        default:
      }
    }
  }
  dispose() { this.root.removeFromParent(); for (const m of this.mats) m.dispose(); this.mats.length = 0; }
}
const _lp = new Array(13); function lerpP(a, b, t) { for (let i = 0; i < 13; i++) _lp[i] = a[i] + (b[i] - a[i]) * t; return _lp.slice(); }

// ============================================================
//  パーツの絵（持ち物やボタンに使う）を1枚にまとめて作る
// ============================================================
export const ICON = { url: '', cols: 8, rows: 7, at: {} }; // 横と縦の数は、絵の数に合わせて makeIcons が決める
export async function makeIcons() {
  const ids = PARTS.filter(Boolean).map((p) => p.id), extra = ['fx_junk0', 'fx_junk1', 'fx_junk2', 'fx_neji', 'fx_print'], keys = [...ids.map((i) => PARTS[i].key), ...extra], C = (ICON.cols = keys.length > 56 ? 12 : 8), N = (ICON.rows = Math.max(7, Math.ceil(keys.length / C))), S = Math.floor(Math.min(128 / R.dpr, R.w / C, R.h / N)), px = Math.round(S * R.dpr), gl = R.gl, [cv, g] = mkCv(px * C, px * N);
  const sc = new THREE.Scene(); sc.background = null; sc.environment = G.env; sc.environmentIntensity = 0.6; sc.add(new THREE.HemisphereLight('#ffffff', '#a08a70', 1.7)); const sun = new THREE.DirectionalLight('#fff3dd', 2.4); sun.position.set(2, 3, 2.5); sc.add(sun); const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 30), old = gl.autoClear;
  gl.setClearColor('#e6cfa6', 1); gl.shadowMap.enabled = false; gl.clear(); gl.autoClear = false; gl.setScissorTest(true);
  keys.forEach((k, i) => { const o = cloneModel(k); if (!o) return; sc.add(o); o.updateMatrixWorld(true); const n = nodesOf(o); if (n.eye) n.eye.visible = false; for (const q of ['aura', 'rusta', 'rustb']) if (n[q]) n[q].visible = false; const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new V3()), r = b.getSize(new V3()).length() / 2, back = /toaster|washer|cb_back|gk_bag|kj_hook|hn_rocket|om_key|om_jack|mu_cymbal|mu_organ|wa_kasa|wa_tatami/.test(k); cam.position.set(back ? -0.7 : 0.8, 0.5, back ? -1 : 1).normalize().multiplyScalar(r / Math.sin((12 * PI) / 180) * 0.86).add(c); cam.lookAt(c); const x = (i % C) * S, y = R.h - (Math.floor(i / C) + 1) * S; gl.setViewport(x, y, S, S); gl.setScissor(x, y, S, S); gl.render(sc, cam); sc.remove(o); if (i < ids.length) ICON.at[ids[i]] = i; ICON.at[k] = i; }); ICON.cv = cv;
  g.drawImage(gl.domElement, 0, 0, px * C, px * N, 0, 0, px * C, px * N); gl.setScissorTest(false); gl.autoClear = old; gl.setViewport(0, 0, R.w, R.h); gl.shadowMap.enabled = true;
  await new Promise((ok) => cv.toBlob((b) => { ICON.url = URL.createObjectURL(b); ok(); }, 'image/png')); const st = document.documentElement.style; st.setProperty('--icons', `url(${ICON.url})`); st.setProperty('--icz', `${C}00% ${N}00%`);
}
export const iconPos = (k) => { const i = ICON.at[k] || 0; return `${((i % ICON.cols) / (ICON.cols - 1)) * 100}% ${(Math.floor(i / ICON.cols) / (ICON.rows - 1)) * 100}%`; };

// ============================================================
//  場面のもと（空、明かり、つぶ、印、画面のゆれ）
// ============================================================
export class World {
  constructor(o = {}) {
    const s = (this.scene = new THREE.Scene()); WORLDS.add(this); s.environment = G.env; s.environmentIntensity = o.env == null ? 0.55 : o.env; if (o.fog) s.fog = new THREE.Fog(o.fog[0], o.fog[1], o.fog[2]);
    this.cam = new THREE.PerspectiveCamera(o.fov || 42, R.w / R.h, 0.15, o.far || 260); this.sky = makeSky(o.sky[0], o.sky[1], o.sky[2], o.sky2); s.add(this.sky);
    this.L = makeLights(s, o.light); this.deck = new THREE.Group(); s.add(this.deck); this.fx = new Particles(s, o.max || 1400); this.mk = new Marks(this.deck, o.marks || 48);
    this.time = 0; this.trauma = 0; this.todo = []; this.plays = []; this.snd = () => {}; this.say = () => {}; this.num = () => {}; this.camP = new V3(0, 8, 12); this.camL = new V3();
  }
  later(sec, fn) { this.todo.push([this.time + sec, fn]); }
  play(sec, go, end) { this.plays.push({ t: 0, d: sec, go, end }); } // sec秒の間、毎コマ go(0〜1) をよぶ
  shake(v) { this.trauma = Math.min(1, this.trauma + v); }
  base(dt) {
    this.time += dt; G.time.value = this.time % 3600; this.fx.tick(dt); this.mk.tick(dt); this.trauma = Math.max(0, this.trauma - dt * 1.9);
    for (let i = 0; i < this.todo.length; i++) if (this.todo[i][0] <= this.time) { const f = this.todo[i][1]; this.todo.splice(i--, 1); f(); }
    for (let i = 0; i < this.plays.length; i++) { const q = this.plays[i]; q.t += dt; q.go(Math.min(1, q.t / q.d), dt); if (q.t >= q.d) { this.plays.splice(i--, 1); q.end && q.end(); } }
  }
  place(p, l) { // カメラを置く（ゆれも足す）
    const c = this.cam, t = this.trauma * this.trauma, a = this.time * 47; if (c.aspect !== R.w / R.h) { c.aspect = R.w / R.h; c.updateProjectionMatrix(); }
    c.position.copy(p); c.up.set(0, 1, 0); c.lookAt(l); if (t > 0.001) { c.position.x += Math.sin(a * 1.3) * t * 0.32; c.position.y += Math.sin(a * 1.7 + 2) * t * 0.28; c.rotateZ(Math.sin(a * 1.1 + 4) * t * 0.05); }
  }
  screen(x, y, z, out = [0, 0, 0]) { _v.set(x, y, z).project(this.cam); out[0] = (_v.x * 0.5 + 0.5) * R.w; out[1] = (0.5 - _v.y * 0.5) * R.h; out[2] = _v.z > 1 || Math.abs(_v.x) > 1.2 || Math.abs(_v.y) > 1.3 ? 0 : 1; return out; }
  render() { render(this.scene, this.cam); }
  dispose() { WORLDS.delete(this); disposeAll(this.scene); this.scene.clear(); }
}

// ---------- 動かない物をまとめて、1回の描画で済むようにする ----------
const _n = new V3(), _nm = new THREE.Matrix3();
export function bake(list, matte = G.sceneMatte, glow = G.sceneGlow, shadow = false) { // list = [[物, 行列]]
  const sets = [[], []], out = new THREE.Group();
  for (const [o, mtx] of list) { o.updateMatrixWorld(true); o.traverse((c) => { if (c.isMesh) sets[c.userData.glow ? 1 : 0].push([c.geometry, mtx.clone().multiply(c.matrixWorld)]); }); }
  sets.forEach((L, w) => {
    if (!L.length) return; let nv = 0, ni = 0; for (const [g] of L) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
    const P0 = new Float32Array(nv * 3), N0 = new Int8Array(nv * 4), U0 = new Uint16Array(nv * 2), C0 = new Uint8Array(nv * 4), I0 = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let v = 0, q = 0;
    for (const [g, m] of L) {
      const { position: p, normal: n, uv, color: c } = g.attributes, flip = m.determinant() < 0; _nm.getNormalMatrix(m);
      for (let i = 0; i < p.count; i++) {
        _v.fromBufferAttribute(p, i).applyMatrix4(m); P0[(v + i) * 3] = _v.x; P0[(v + i) * 3 + 1] = _v.y; P0[(v + i) * 3 + 2] = _v.z; _n.fromBufferAttribute(n, i).applyMatrix3(_nm).normalize(); N0[(v + i) * 4] = _n.x * 127; N0[(v + i) * 4 + 1] = _n.y * 127; N0[(v + i) * 4 + 2] = _n.z * 127;
        U0[(v + i) * 2] = uv.getX(i) * 65535; U0[(v + i) * 2 + 1] = uv.getY(i) * 65535; const k = (v + i) * 4; if (c) { C0[k] = c.getX(i) * 255; C0[k + 1] = c.getY(i) * 255; C0[k + 2] = c.getZ(i) * 255; C0[k + 3] = c.itemSize > 3 ? c.getW(i) * 255 : 0; } else C0[k] = C0[k + 1] = C0[k + 2] = 255;
      }
      const cnt = g.index ? g.index.count : p.count; for (let i = 0; i < cnt; i++) { const j = flip ? i - (i % 3) + (2 - (i % 3)) : i; I0[q + i] = v + (g.index ? g.index.getX(j) : j); } q += cnt; v += p.count;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P0, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N0, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(U0, 2, true)); g.setAttribute('color', new THREE.BufferAttribute(C0, 4, true)); g.setIndex(new THREE.BufferAttribute(I0, 1));
    const me = new THREE.Mesh(g, w ? glow : matte); me.userData.own = true; me.castShadow = shadow && !w; me.receiveShadow = !w; out.add(me);
  });
  return out;
}
const TRS = (x, y, z, ry = 0, s = 1, rx = 0, rz = 0) => new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new V3(s, s, s));
export { TRS };
// 同じ物を並べる（柵など）
export class Many {
  constructor(key, n, parent, shadow = true) { this.ms = []; this.n = n; const o = cloneModel(key); o.updateMatrixWorld(true); o.traverse((c) => { if (!c.isMesh) return; const gl = c.userData.glow, m = new THREE.InstancedMesh(c.geometry, gl ? G.sceneGlow : G.sceneMatte, n); m.castShadow = shadow && !gl; m.receiveShadow = !gl; m.frustumCulled = false; m.userData.loc = c.matrixWorld.clone(); parent.add(m); this.ms.push(m); }); }
  set(i, mtx) { for (const m of this.ms) { m.setMatrixAt(i, _m.multiplyMatrices(mtx, m.userData.loc)); m.instanceMatrix.needsUpdate = true; } }
  dispose() { for (const m of this.ms) { m.removeFromParent(); m.dispose(); } }
}

// ============================================================
//  対戦の舞台
// ============================================================
const LOOKS = [
  { file: 1, sky: ['#3d9fe2', '#ffe4b8', '#c08e5c'], sky2: { cloud: 0.85, sun: [0.55, 0.42, -0.72] }, fog: ['#efcf9f', 30, 120], tile: 'steel', tint: '#fff1da', scale: 0.36, rough: 0.72, side: '#b98f66', pit: '#c9a272', light: { sky: '#e8f4ff', ground: '#a8835c', hemi: 1.55, sun: '#fff0d0', power: 2.7, dir: [0.5, 1.2, -0.5] }, towers: ['a', 'b', 'c'] },
  { file: 2, sky: ['#3a6db4', '#ffb765', '#a35c43'], sky2: { cloud: 0.7, sun: [-0.7, 0.22, -0.6], sunC: '#ffb45a' }, fog: ['#f0ab6c', 28, 125], tile: 'wood', tint: '#cdc3b8', scale: 0.4, rough: 0.92, side: '#a07850', pit: '#b98a5a', light: { sky: '#fff0e0', ground: '#94705a', hemi: 1.45, sun: '#ffe0b4', power: 2.7, dir: [-0.75, 0.95, -0.5] }, towers: ['a', 'c', 'b'] },
  { file: 3, sky: ['#0c1538', '#3d4c94', '#171c3c'], sky2: { star: 1, cloud: 0.25, sun: [0.4, 0.5, -0.7], sunC: '#dfe8ff' }, fog: ['#27305f', 26, 110], tile: 'wooddk', tint: '#ffffff', scale: 0.34, rough: 0.42, side: '#6a5a86', pit: '#4a5080', light: { sky: '#a9bcff', ground: '#4a4470', hemi: 1.5, sun: '#e6ecff', power: 2.1, dir: [0.45, 1.2, -0.55] }, towers: ['a', 'b', 'c'] },
  { file: 4, sky: ['#5db6f2', '#ffe6f2', '#efb3cb'], sky2: { cloud: 0.95, sun: [0.55, 0.45, -0.72] }, fog: ['#ffdcea', 32, 125], tile: 'wood', tint: '#ffe9e4', scale: 0.36, rough: 0.6, side: '#d98ba8', pit: '#ecb9c9', light: { sky: '#fff4fb', ground: '#c58ea6', hemi: 1.55, sun: '#fff1d6', power: 2.6, dir: [0.5, 1.2, -0.5] }, towers: ['a', 'b', 'c'] },
  { file: 5, sky: ['#3b3f9e', '#e9a8dc', '#7a5a9c'], sky2: { star: 0.7, cloud: 0.6, sun: [0.55, 0.35, -0.72], sunC: '#fff2c8' }, fog: ['#a98ccf', 30, 122], tile: 'wood', tint: '#f3e2ff', scale: 0.36, rough: 0.55, side: '#8a5cc0', pit: '#7a6aa8', light: { sky: '#dfe0ff', ground: '#6a5a86', hemi: 1.5, sun: '#ffe6c8', power: 2.4, dir: [0.5, 1.2, -0.5] }, towers: ['a', 'b', 'c'] },
  { file: 6, sky: ['#5747a0', '#ffa184', '#a5626a'], sky2: { star: 0.25, cloud: 0.8, sun: [-0.62, 0.2, -0.76], sunC: '#ff9a5c' }, fog: ['#f0ab90', 30, 122], tile: 'stone', tint: '#fbe9c8', scale: 0.3, rough: 0.9, side: '#b99a78', pit: '#b08a74', light: { sky: '#ffeadf', ground: '#97705f', hemi: 1.5, sun: '#ffe2b8', power: 2.65, dir: [-0.62, 1.05, -0.5] }, towers: ['a', 'c', 'b'] },
];
const XC = ['#ff6f6a', '#ffa24a', '#ffd84d', '#8fd86a', '#4fc7c0', '#5aa0ff', '#9a7cff', '#ff8fd0']; // 木琴の板の色
const BLOOKS = [ // ボスの舞台：冷凍倉庫・夕やけの解体現場・夜の理科準備室・大将軍のおもちゃの城・夜の音楽堂・からくり屋敷の大広間
  { file: 1, sky: ['#2c6d9e', '#c4eaf6', '#6f9ab8'], sky2: { cloud: 0.95, sun: [0.55, 0.3, -0.72], sunC: '#f2fbff' }, fog: ['#b5dbea', 26, 105], tile: 'steel', tint: '#dcefff', scale: 0.3, rough: 0.5, side: '#7fa6c4', pit: '#a9cbdd', light: { sky: '#e2f4ff', ground: '#7396b4', hemi: 1.45, sun: '#f6fcff', power: 2.5, dir: [0.55, 1.15, -0.55] }, towers: ['bstg1', 'a', 'b', 'bstg1', 'c'] },
  { file: 2, sky: ['#4b2c5e', '#ff9348', '#7d3d34'], sky2: { cloud: 0.8, sun: [-0.62, 0.14, 0.75], sunC: '#ffd08a' }, fog: ['#e0834c', 26, 110], tile: 'concrete', tint: '#dccab2', scale: 0.26, rough: 0.9, side: '#9a7350', pit: '#a0674a', light: { sky: '#ffe2d0', ground: '#86604e', hemi: 1.35, sun: '#ffd0a0', power: 2.9, dir: [-0.8, 0.95, -0.45] }, towers: ['c', 'b', 'a', 'c', 'b'] },
  { file: 3, sky: ['#071426', '#2f6070', '#10222e'], sky2: { star: 1, cloud: 0.2, sun: [-0.4, 0.45, 0.7], sunC: '#e4fff2' }, fog: ['#1f4350', 24, 100], tile: 'wooddk', tint: '#e8f4ec', scale: 0.3, rough: 0.5, side: '#4f7078', pit: '#36555e', light: { sky: '#b4ece4', ground: '#3f5f68', hemi: 1.4, sun: '#e6fff4', power: 2.3, dir: [0.5, 1.2, -0.5] }, towers: ['bstg3', 'b', 'a', 'bstg3', 'c'] },
  { file: 4, sky: ['#33256e', '#ff9cc0', '#7a4a90'], sky2: { star: 0.7, cloud: 0.6, sun: [-0.5, 0.3, 0.75], sunC: '#ffe6a8' }, fog: ['#d88ab4', 28, 112], tile: 'wood', tint: '#ffe7cc', scale: 0.3, rough: 0.6, side: '#b9853c', pit: '#9a6a9e', light: { sky: '#ffe4f4', ground: '#8a5f86', hemi: 1.42, sun: '#ffe9c4', power: 2.6, dir: [-0.6, 1.1, -0.45] }, towers: ['bstg4', 'a', 'b', 'bstg4', 'c'] },
  { file: 5, sky: ['#140f33', '#4a3a86', '#241a48'], sky2: { star: 1, cloud: 0.2, sun: [-0.45, 0.4, 0.72], sunC: '#fff4cf' }, fog: ['#3a2f6b', 26, 104], tile: 'wooddk', tint: '#e6dcff', scale: 0.3, rough: 0.42, side: '#6a4f9c', pit: '#3c3270', light: { sky: '#c4b8ff', ground: '#4a3f78', hemi: 1.45, sun: '#fff0d8', power: 2.3, dir: [0.5, 1.2, -0.5] }, towers: ['bstg5', 'a', 'b', 'bstg5', 'c'] },
  { file: 6, sky: ['#3b1230', '#ff9a4e', '#6a2430'], sky2: { star: 0.5, cloud: 0.55, sun: [-0.5, 0.2, 0.75], sunC: '#ffd27a' }, fog: ['#c8683f', 28, 112], tile: 'wooddk', tint: '#ffe2c4', scale: 0.3, rough: 0.5, side: '#7a3a2c', pit: '#8a4438', light: { sky: '#ffe6d2', ground: '#84504a', hemi: 1.42, sun: '#ffe0ac', power: 2.7, dir: [-0.55, 1.15, -0.5] }, towers: ['bstg6', 'b', 'a', 'bstg6', 'c'] },
];
function segGeo(r0, r1, n, h) { // 床の1切れ
  const K = 4, a = TAU / n, pos = [], nor = [], idx = [], p = (r, t, y) => [Math.sin(t) * r, y, Math.cos(t) * r];
  const quad = (A, B1, C, D, N) => { const i = pos.length / 3; for (const q of [A, B1, C, D]) { pos.push(...q); nor.push(...N); } const u = new V3().fromArray(B1).sub(_v.fromArray(A)), w = new V3().fromArray(C).sub(_v.fromArray(A)); if (u.cross(w).dot(_v.fromArray(N)) > 0) idx.push(i, i + 1, i + 2, i, i + 2, i + 3); else idx.push(i, i + 2, i + 1, i, i + 3, i + 2); };
  for (let k = 0; k < K; k++) { const t0 = (a * k) / K, t1 = (a * (k + 1)) / K, m = (t0 + t1) / 2, o = [Math.sin(m), 0, Math.cos(m)]; quad(p(r0, t0, 0), p(r1, t0, 0), p(r1, t1, 0), p(r0, t1, 0), [0, 1, 0]); quad(p(r1, t0, -0.012), p(r1 + 0.05, t0, -0.012), p(r1 + 0.05, t1, -0.012), p(r1, t1, -0.012), [0, 1, 0]); if (r0 > 0.1) quad(p(r0 - 0.05, t0, -0.012), p(r0, t0, -0.012), p(r0, t1, -0.012), p(r0 - 0.05, t1, -0.012), [0, 1, 0]); quad(p(r0, t0, -h), p(r1, t0, -h), p(r1, t1, -h), p(r0, t1, -h), [0, -1, 0]); quad(p(r1, t0, -0.013), p(r1, t0, -h), p(r1, t1, -h), p(r1, t1, -0.013), o); if (r0 > 0.1) quad(p(r0, t0, -0.013), p(r0, t0, -h), p(r0, t1, -h), p(r0, t1, -0.013), [-o[0], 0, -o[2]]); }
  for (const [t, s] of [[0, -1], [a, 1]]) quad(p(r0, t, -0.013), p(r0, t, -h), p(r1, t, -h), p(r1, t, -0.013), [Math.cos(t) * s, 0, -Math.sin(t) * s]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); g.setIndex(idx); return g;
}
export function floorMaterial(o) {
  const m = new THREE.MeshStandardMaterial({ map: o.tile, roughness: o.rough, metalness: 0 }); m.userData.tex = [o.mark, o.beltTex];
  const u = (m.userData.u = { uMark: { value: o.mark }, uR: { value: o.R }, uWarn: { value: 99 }, uTime: G.time, uBelt: { value: o.beltTex || o.tile }, uBeltW: { value: o.beltW || 0 }, uBV: { value: o.belt || 0 }, uSide: { value: new C3(o.side) }, uTile: { value: o.scale }, uIce: { value: 0 } });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aYaw; varying vec3 vR, vNn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat cy=cos(aYaw), sy=sin(aYaw); vR=vec3(cy*position.x+sy*position.z, position.y, -sy*position.x+cy*position.z); vNn=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vR, vNn; uniform sampler2D uMark, uBelt; uniform float uR, uWarn, uTime, uBeltW, uBV, uTile, uIce; uniform vec3 uSide;')
      .replace('#include <map_fragment>', `
        float rr = length(vR.xz); vec4 tx;
        if (vNn.y > 0.5) {
          tx = texture2D(map, vR.xz * uTile);
          if (uBeltW > 0.0 && abs(vR.z) < uBeltW) { float s = vR.z >= 0.0 ? 1.0 : -1.0; vec2 bu = vec2((vR.x * s - uBV * uTime) / uBeltW, abs(vR.z) / uBeltW); tx = textureGrad(uBelt, bu, dFdx(vR.xz) / uBeltW, dFdy(vR.xz) / uBeltW); float ed = min(abs(vR.z), uBeltW - abs(vR.z)); tx.rgb *= smoothstep(0.0, 0.09, ed) * 0.6 + 0.4; }
          vec4 mk = texture2D(uMark, vR.xz / (uR * 2.0) * vec2(1.0, -1.0) + 0.5); tx.rgb = tx.rgb * (1.0 - mk.a) + mk.rgb;
          if (uIce > 0.0) tx.rgb = mix(tx.rgb, vec3(0.62, 0.86, 1.0) * (0.75 + 0.35 * tx.g), uIce * 0.85);
        } else { tx = texture2D(map, vec2(atan(vR.x, vR.z) * rr * uTile, vR.y * uTile)); tx.rgb *= uSide * (1.0 + 0.45 * vR.y); }
        diffuseColor *= tx;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.12, uIce);')
      .replace('#include <emissivemap_fragment>', `if (rr > uWarn && vNn.y > -0.5) { float b = 0.5 + 0.5 * sin(uTime * 15.0), st = smoothstep(0.42, 0.58, abs(fract((vR.x + vR.z) * 0.55 - uTime * 0.9) - 0.5) * 2.0); totalEmissiveRadiance += vec3(1.0, 0.09, 0.03) * (0.3 + 0.7 * b) * (0.35 + 0.65 * st); }`);
  };
  m.customProgramCacheKey = () => 'pk-floor'; return m;
}
const stripe = (g, x, y, r0, r1, n, c1, c2) => { for (let i = 0; i < n; i++) { const a = (i / n) * TAU, b = ((i + 0.5) / n) * TAU, k = (r1 - r0) / r1 * 1.1; g.fillStyle = c1; g.beginPath(); g.arc(x, y, r1, a + k * 0.3, b + k * 0.3); g.arc(x, y, r0, b, a, true); g.fill(); if (c2) { g.fillStyle = c2; g.beginPath(); g.arc(x, y, r1, b + k * 0.3, a + TAU / n + k * 0.3); g.arc(x, y, r0, a + TAU / n, b, true); g.fill(); } } };
function markCanvas(stage, R0, radii) { // 床にかいてある線や文字
  const W = 1024, [c, g] = mkCv(W), k = W / (2 * R0), m = W / 2; g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle'; const F = '900 %px "Hiragino Maru Gothic ProN","Yu Gothic UI",sans-serif';
  const ring = (r, w, col, a = 1, dash) => { g.globalAlpha = a; g.strokeStyle = col; g.lineWidth = w * k; g.setLineDash(dash ? dash.map((v) => v * k) : []); g.beginPath(); g.arc(m, m, r * k, 0, TAU); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; };
  const text = (t, x, z, s, col, a, rot = 0) => { g.save(); g.translate(m + x * k, m + z * k); g.rotate(rot); g.globalAlpha = a; g.fillStyle = col; g.font = F.replace('%', s * k); g.fillText(t, 0, 0); g.restore(); };
  if (stage === 0) { ring(R0 - 0.02, 0.1, '#2b2e36'); g.save(); g.beginPath(); g.rect(0, 0, W, m - 2.6 * k); g.rect(0, m + 2.6 * k, W, W); g.clip(); ring(2.05, 0.12, '#e8582c', 0.0); g.restore(); for (const s of [-1, 1]) { text('取扱注意', s * 1.4, s * 4.5, 0.95, '#c4472a', 0.8, s * PI / 2); text('この面を上に', s * -0.1, s * 4.5, 0.62, '#c4472a', 0.8, s * PI / 2); text('↑　　↑', s * 3.1, s * 4.5, 1.1, '#c4472a', 0.8, s * PI / 2); } for (const s of [-1, 1]) { g.fillStyle = '#f4b71d'; g.fillRect(0, m + s * 2.6 * k - 0.06 * k, W, 0.12 * k); } }
  if (stage === 1) { for (let i = 0; i < 9; i++) { g.globalAlpha = 0.5; g.fillStyle = '#4a3018'; g.fillRect(0, (i / 9) * W + 3, W, 3); } g.globalAlpha = 1; text('安全', 0, -1.9, 1.7, '#ffffff', 0.85, -PI / 2); text('第一', 0, 1.9, 1.7, '#ffffff', 0.85, PI / 2); g.globalAlpha = 0.9; g.fillStyle = '#2f9a55'; g.fillRect(m - 0.22 * k, m - 0.95 * k, 0.44 * k, 1.6 * k); g.fillRect(m - 0.62 * k, m - 0.37 * k, 1.24 * k, 0.44 * k); g.globalAlpha = 1; ring(2.9, 0.09, '#ffffff', 0.8); }
  if (stage === 2) { for (let i = 1; i < 16; i++) { g.globalAlpha = 0.4; g.fillStyle = '#2a1608'; g.fillRect(0, (i / 16) * W, W, 2.4); } g.globalAlpha = 0.85; g.fillStyle = '#f5f1e2'; for (let i = -8; i < 9; i++) g.fillRect(m + (i * 1.3 - 0.42) * k, m - 0.06 * k, 0.84 * k, 0.12 * k); for (const s of [-1, 1]) { text('ろうかは', s * 2.6, s * 3.2, 0.95, '#fff4d6', 0.6, s * PI / 2); text('はしらない', s * 1.4, s * 3.2, 0.82, '#fff4d6', 0.6, s * PI / 2); } ring(3.9, 0.07, '#f5f1e2', 0.45); }
  if (stage === 3) { // オルゴールの台：まん中のゼンマイと、ぐるりと流れる楽譜。台と一緒に回る
    const C = ['#ff6f6a', '#ffb347', '#ffe066', '#7fd28a', '#6fb8ff', '#b79aff', '#ff9ccb']; for (let i = 0; i < 14; i++) { g.globalAlpha = 0.34; g.fillStyle = C[i % 7]; g.beginPath(); g.arc(m, m, (R0 - 0.3) * k, (i / 14) * TAU, ((i + 1) / 14) * TAU); g.arc(m, m, 5.5 * k, ((i + 1) / 14) * TAU, (i / 14) * TAU, true); g.fill(); }
    for (let i = 0; i < 5; i++) ring(3.1 + i * 0.42, 0.055, '#8a4a63', 0.75); const N = [0, 2, 4, 3, 1, 2, 0, 3, 4, 2, 1, 3]; N.forEach((n, i) => { const a = (i / N.length) * TAU, r = (3.1 + n * 0.42) * k; g.save(); g.translate(m, m); g.rotate(a); g.translate(0, -r); g.globalAlpha = 0.9; g.fillStyle = g.strokeStyle = '#7a3550'; g.save(); g.rotate(-0.35); g.beginPath(); g.ellipse(0, 0, 0.27 * k, 0.19 * k, 0, 0, TAU); g.fill(); g.restore(); g.lineWidth = 0.075 * k; g.beginPath(); g.moveTo(0.23 * k, -0.05 * k); g.lineTo(0.23 * k, -1.0 * k); if (i % 3 === 0) g.quadraticCurveTo(0.3 * k, -0.72 * k, 0.62 * k, -0.6 * k); g.stroke(); g.restore(); });
    g.globalAlpha = 1; g.fillStyle = '#ffd76a'; g.beginPath(); g.arc(m, m, 2.35 * k, 0, TAU); g.fill(); ring(2.35, 0.12, '#c4527a'); ring(1.95, 0.05, '#c4527a', 0.7); g.fillStyle = g.strokeStyle = '#c4527a'; g.lineWidth = 0.34 * k; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(m + s * 0.82 * k, m - 0.45 * k, 0.6 * k, 0.5 * k, 0, 0, TAU); g.stroke(); } g.fillRect(m - 0.2 * k, m - 0.6 * k, 0.4 * k, 1.9 * k);
    for (let i = 0; i < 3; i++) { g.save(); g.translate(m, m); g.rotate((i / 3) * TAU); const r = 6.35 * k; g.globalAlpha = 0.8; g.strokeStyle = g.fillStyle = '#ffffff'; g.lineWidth = 0.2 * k; g.beginPath(); g.arc(0, 0, r, 0.36, 0, true); g.stroke(); g.beginPath(); g.moveTo(r - 0.42 * k, 0.03 * k); g.lineTo(r + 0.42 * k, 0.03 * k); g.lineTo(r, -0.6 * k); g.fill(); g.restore(); } g.globalAlpha = 1; // 矢印＝回る向き
  }
  if (stage === 4) { // 木琴：板が8枚。光った板は、区切りの最後に鳴る
    const N = ['ド', 'レ', 'ミ', 'ファ', 'ソ', 'ラ', 'シ', 'ド'], w8 = (R0 / 4) * k, bar = (x, w, col, a) => { g.globalAlpha = a; g.fillStyle = col; g.fillRect(x, 0, w * k, W); };
    XC.forEach((col, i) => { const x0 = m - R0 * k + i * w8, xc = -R0 + (i + 0.5) * (R0 / 4), L = Math.sqrt(R0 * R0 - xc * xc); bar(x0, R0 / 4, col, 0.66); bar(x0 + 0.13 * k, 0.12, '#ffffff', 0.42); bar(x0 + w8 - 0.24 * k, 0.16, '#2a1238', 0.28); bar(x0 - 0.06 * k, 0.12, '#24163a', 0.9);
      for (const s of [-1, 1]) { const px = m + xc * k, pz = m + s * Math.min(L * 0.8, R0 * 0.64) * k, z = s * Math.min(L * 0.45, R0 * 0.42); g.globalAlpha = 1; g.fillStyle = '#5a3a14'; g.beginPath(); g.arc(px, pz, 0.25 * k, 0, TAU); g.fill(); g.fillStyle = '#ffd97a'; g.beginPath(); g.arc(px, pz, 0.2 * k, 0, TAU); g.fill(); g.fillStyle = '#7a5420'; g.fillRect(px - 0.15 * k, pz - 0.035 * k, 0.3 * k, 0.07 * k); text(N[i], xc + R0 * 0.005, z + R0 * 0.006, R0 * 0.095, '#2a1238', 0.7, s > 0 ? 0 : PI); text(N[i], xc, z, R0 * 0.095, '#ffffff', 1, s > 0 ? 0 : PI); } });
    g.globalAlpha = 1;
  }
  if (stage === 5) { // 風鈴の庭：くまでで砂にかいた波と、こけの島。まん中に大きな「風」
    const sand = (x, z, r0, r1, st) => { for (let r = r0; r < r1; r += st) for (const [d, col, a] of [[0, '#a5865a', 0.42], [0.1, '#fffaf0', 0.55]]) { g.globalAlpha = a; g.strokeStyle = col; g.lineWidth = 0.075 * k; g.beginPath(); g.arc(m + x * k, m + z * k, (r + d) * k, 0, TAU); g.stroke(); } g.globalAlpha = 1; }; g.globalAlpha = 0.62; g.fillStyle = '#efdcb4'; g.beginPath(); g.arc(m, m, R0 * k, 0, TAU); g.fill(); sand(0, 0, 2.75, R0 - 0.4, 0.36);
    for (let i = 0; i < 4; i++) { const a = (i + 0.5) * TAU / 4 + 0.2, x = Math.sin(a) * R0 * 0.62, z = -Math.cos(a) * R0 * 0.62, r = [0.95, 0.75, 1.05, 0.8][i], blob = (q, col) => { g.fillStyle = col; g.beginPath(); for (let j = 0; j <= 24; j++) { const b = (j / 24) * TAU, l = (q + 0.09 * Math.sin(b * 3 + i) + 0.06 * Math.sin(b * 5 + i * 2)) * k; g.lineTo(m + x * k + Math.sin(b) * l * 1.2, m + z * k + Math.cos(b) * l); } g.fill(); }; g.globalAlpha = 1; blob(r + 0.62, '#e6d3ae'); sand(x, z, r + 0.2, r + 0.7, 0.3); blob(r, '#5c7a3c'); blob(r * 0.72, '#74944a'); g.fillStyle = '#ffd3dc'; for (let j = 0; j < 7; j++) { const b = j * 2.4 + i, l = (0.25 + (j % 3) * 0.28) * r * k; g.beginPath(); g.ellipse(m + x * k + Math.sin(b) * l, m + z * k + Math.cos(b) * l, 0.09 * k, 0.055 * k, b, 0, TAU); g.fill(); } }
    g.fillStyle = '#2f4a94'; g.beginPath(); g.arc(m, m, 2.5 * k, 0, TAU); g.fill(); ring(2.5, 0.13, '#f0c860'); ring(2.16, 0.05, '#f0c860', 0.8); g.save(); g.beginPath(); g.arc(m, m, 2.12 * k, 0, TAU); g.clip(); g.lineWidth = 0.05 * k; g.strokeStyle = '#8fb4ff'; g.globalAlpha = 0.42; for (let z = -5; z < 7; z++) for (let x = -5; x < 6; x++) for (const r of [0.5, 0.34, 0.18]) { g.beginPath(); g.arc(m + (x + (z & 1) / 2) * k, m + z * 0.3 * 1.25 * k + 0.4 * k, r * k, PI, TAU); g.stroke(); } g.restore(); g.save(); g.translate(m, m); g.rotate(PI / 2); g.globalAlpha = 1; g.font = `900 ${3.1 * k}px "Hiragino Mincho ProN","Yu Mincho","MS PMincho",serif`; g.lineWidth = 0.13 * k; g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = '#fffaf0'; g.fillText('風', 0, 0.12 * k); g.strokeText('風', 0, 0.12 * k); g.restore(); g.globalAlpha = 1;
  }
  radii.slice(1, -1).forEach((r) => ring(r, 0.05, '#ffffff', 0.55, [0.35, 0.3])); stripe(g, m, m, (R0 - 0.36) * k, R0 * k + 1, Math.round(R0 * 7), '#f8c21c', '#26282e'); const tx = canvasTex(c); tx.premultiplyAlpha = true; return tx;
}
function beltCanvas() { const [c, g] = mkCv(256); cellTo(g, 'rubber', 0, 0, 256, 256); for (let x = 0; x < 256; x += 32) { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, 0, 5, 256); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 5, 0, 3, 256); } g.strokeStyle = '#f4b71d'; g.lineWidth = 20; g.lineJoin = 'miter'; g.globalAlpha = 0.95; for (const x of [64, 192]) { g.beginPath(); g.moveTo(x - 22, 78); g.lineTo(x + 24, 128); g.lineTo(x - 22, 178); g.stroke(); } return canvasTex(c, true); }
const JUNK = ['cb_head', 'cb_body', 'kd_fan', 'kd_toaster', 'kd_microwave', 'kd_washer', 'kd_fridge', 'kd_rice', 'kj_cone', 'kj_drill', 'kj_mixer', 'kj_ball', 'kj_shovel', 'kj_boots', 'gk_bag', 'gk_globe', 'gk_locker', 'gk_flask', 'hn_pickle', 'hn_bed', 'hn_clock', 'hn_kettle', 'hn_cat', 'hn_wallet', 'hn_magnet', 'hn_megaphone'];
const TOYS = ['om_blocks', 'om_plush', 'om_top', 'om_jack', 'om_rc', 'om_punch', 'om_key', 'om_blocks', 'hn_cat'];
const MUSIC = ['mu_drum', 'mu_trumpet', 'mu_guitar', 'mu_accordion', 'mu_castanet', 'mu_cymbal', 'mu_piano', 'mu_organ', 'hn_megaphone'];
const WAFUU = ['wa_kasa', 'wa_daruma', 'wa_takeuma', 'wa_kendama', 'wa_shishi', 'wa_hanabi', 'wa_tatami', 'wa_sabimaru', 'hn_kettle'];

function bossMark(stage, R0) { // ボスの舞台の床の絵
  const W = 1536, [c, g] = mkCv(W), k = W / (2 * R0), m = W / 2; g.translate(W, W); g.rotate(PI); g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle'; const F = '900 %px "Hiragino Maru Gothic ProN","Yu Gothic UI",sans-serif'; // 始まる位置（南）から読める向き
  const ring = (r, w, col, a = 1, dash) => { g.globalAlpha = a; g.strokeStyle = col; g.lineWidth = w * k; g.setLineDash(dash ? dash.map((v) => v * k) : []); g.beginPath(); g.arc(m, m, r * k, 0, TAU); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; };
  const arc = (t, r, s, col, a, n = 1) => { const T = [...t]; g.fillStyle = col; g.globalAlpha = a; g.font = F.replace('%', s * k); const st = (s * 1.08) / r; for (let j = 0; j < n; j++) T.forEach((ch, i) => { const q = (j / n) * TAU + (i - (T.length - 1) / 2) * st; g.save(); g.translate(m + Math.sin(q) * r * k, m - Math.cos(q) * r * k); g.rotate(q); g.fillText(ch, 0, 0); g.restore(); }); g.globalAlpha = 1; };
  if (stage === 0) { const arm = (r, w, col, a) => { g.strokeStyle = col; g.globalAlpha = a; g.lineWidth = w * k; for (let i = 0; i < 6; i++) { g.save(); g.translate(m, m); g.rotate((i / 6) * TAU); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -r * k); for (const [y, l] of [[0.5, 0.26], [0.78, 0.18]]) for (const s of [-1, 1]) { g.moveTo(0, -r * y * k); g.lineTo(s * r * l * k, -r * (y + l * 0.62) * k); } g.stroke(); g.restore(); } g.globalAlpha = 1; }; arm(4.1, 0.42, '#2f7fc4', 0.35); arm(4.1, 0.2, '#ffffff', 0.9); ring(5.3, 0.14, '#ffffff', 0.8); ring(5.3, 0.34, '#2f7fc4', 0.3); arc('開けたら　すぐ閉める', 9.4, 1.15, '#2f6fa8', 0.62, 2); ring(12.2, 0.09, '#ffffff', 0.7, [0.6, 0.4]); }
  if (stage === 1) { for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU, b = ((i + 0.5) / 40) * TAU; g.globalAlpha = 0.5; g.fillStyle = '#f4b71d'; g.beginPath(); g.arc(m, m, 7.7 * k, a, b); g.arc(m, m, 7.25 * k, b + 0.05, a + 0.05, true); g.fill(); } g.globalAlpha = 1; ring(7.75, 0.08, '#2b2e36', 0.7); ring(7.2, 0.08, '#2b2e36', 0.7); arc('鉄球注意　頭上注意　足元注意', 5.9, 0.78, '#ffffff', 0.62, 2); g.globalAlpha = 0.85; g.strokeStyle = '#ffffff'; g.lineWidth = 0.22 * k; g.beginPath(); g.arc(m, m, 2.5 * k, 0, TAU); g.moveTo(m - 1.6 * k, m - 1.6 * k); g.lineTo(m + 1.6 * k, m + 1.6 * k); g.moveTo(m + 1.6 * k, m - 1.6 * k); g.lineTo(m - 1.6 * k, m + 1.6 * k); g.stroke(); for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const px = m + x * 7.21 * k, pz = m + z * 7.21 * k; g.globalAlpha = 1; stripe(g, px, pz, 1.12 * k, 1.75 * k, 10, '#f8c21c', '#26282e'); } }
  if (stage === 2) { g.globalAlpha = 0.55; g.fillStyle = '#c4553c'; g.beginPath(); g.arc(m, m, 13.6 * k, 0, TAU); g.arc(m, m, 8.6 * k, 0, TAU, true); g.fill(); for (const r of [8.6, 10.2, 11.8, 13.4]) ring(r, 0.11, '#ffffff', 0.85); g.globalAlpha = 0.95; g.fillStyle = '#ffffff'; for (let r = 0; r < 14; r++) for (let q = 0; q < 3; q++) { if ((r + q) % 2) continue; g.save(); g.translate(m, m); g.fillRect((-0.45 + q * 0.3) * k, (8.62 + r * 0.341) * k, 0.3 * k, 0.341 * k); g.restore(); } [1, 2, 3].forEach((n) => { for (const q of [0.14, 0.14 + PI]) { const r = 7.75 + n * 1.6; g.save(); g.translate(m + Math.sin(q) * r * k, m + Math.cos(q) * r * k); g.rotate(-q + PI); g.font = F.replace('%', 1.15 * k); g.fillStyle = '#fff'; g.globalAlpha = 0.9; g.fillText(String(n), 0, 0); g.restore(); } }); arc('位置について　よーい　ドン！', 6.9, 0.86, '#dff6e6', 0.6, 2); ring(4.6, 0.1, '#dff6e6', 0.5, [0.5, 0.35]); g.globalAlpha = 0.62; g.fillStyle = '#dff6e6'; g.font = F.replace('%', 1.9 * k); g.fillText('理科', m, m - 1.0 * k); g.fillText('準備室', m, m + 1.2 * k); g.globalAlpha = 1; }
  if (stage === 3) { // 大将軍：赤と白の市松もようと、勲章
    for (let q = 0; q < 4; q++) for (let i = 0; i < 28; i++) { if ((i + q) % 2) continue; const r0 = 6.2 + q * 1.35; g.globalAlpha = 0.62; g.fillStyle = q % 2 ? '#c8372f' : '#c8372f'; g.beginPath(); g.arc(m, m, (r0 + 1.35) * k, (i / 28) * TAU, ((i + 1) / 28) * TAU); g.arc(m, m, r0 * k, ((i + 1) / 28) * TAU, (i / 28) * TAU, true); g.fill(); } g.globalAlpha = 1; ring(6.2, 0.14, '#e0ac30', 0.95); ring(11.6, 0.14, '#e0ac30', 0.95); arc('右むけ右　前へ進め　イチ　ニ', 12.6, 0.95, '#8a2f3a', 0.7, 2);
    const st = (r, r2, n, col, a) => { g.globalAlpha = a; g.fillStyle = col; g.beginPath(); for (let i = 0; i < n * 2; i++) { const q = (i / (n * 2)) * TAU, l = (i % 2 ? r2 : r) * k; g.lineTo(m + Math.sin(q) * l, m - Math.cos(q) * l); } g.closePath(); g.fill(); g.globalAlpha = 1; }; st(5.7, 4.2, 16, '#e0ac30', 0.85); g.fillStyle = '#2f62b8'; g.globalAlpha = 0.9; g.beginPath(); g.arc(m, m, 3.7 * k, 0, TAU); g.fill(); g.globalAlpha = 1; ring(3.7, 0.16, '#fff1c8'); st(3.0, 1.25, 5, '#ffd84d', 1); ring(0.72, 0.16, '#c8372f'); // 勲章
  }
  if (stage === 4) { // 夜鳴きピアノ：床が大きな鍵盤（はば2mが14本。計算の「曲」と同じ場所）。まん中に、月と星
    const X = (i) => m + (i * 2 - 14) * k, P7 = [1, 1, 0, 1, 1, 1, 0]; for (let i = 0; i < 14; i++) { g.globalAlpha = 0.86; g.fillStyle = i % 2 ? '#d8cdec' : '#e2d8f2'; g.fillRect(X(i), 0, 2 * k + 1, W); g.globalAlpha = 0.5; g.fillStyle = '#ffffff'; g.fillRect(X(i) + 0.07 * k, 0, 0.09 * k, W); g.globalAlpha = 0.85; g.fillStyle = '#2c2246'; g.fillRect(X(i) - 0.045 * k, 0, 0.09 * k, W); }
    g.globalAlpha = 1; for (let i = 1; i < 14; i++) if (P7[(i - 1) % 7]) { const x = X(i), h = m - 1.6 * k; g.fillStyle = '#1b1430'; g.beginPath(); g.moveTo(x - 0.6 * k, 0); g.lineTo(x - 0.6 * k, h - 0.2 * k); g.quadraticCurveTo(x - 0.6 * k, h, x - 0.4 * k, h); g.lineTo(x + 0.4 * k, h); g.quadraticCurveTo(x + 0.6 * k, h, x + 0.6 * k, h - 0.2 * k); g.lineTo(x + 0.6 * k, 0); g.fill(); g.fillStyle = '#41346a'; g.fillRect(x - 0.42 * k, 0, 0.84 * k, h - 0.7 * k); g.fillStyle = '#5d4d90'; g.fillRect(x - 0.42 * k, 0, 0.1 * k, h - 0.7 * k); }
    g.fillStyle = '#4c3590'; g.beginPath(); g.arc(m, m, 6.1 * k, 0, TAU); g.fill(); ring(6.1, 0.14, '#e8c060'); g.fillStyle = '#231a52'; g.beginPath(); g.arc(m, m, 4.7 * k, 0, TAU); g.fill(); ring(4.7, 0.12, '#e8c060'); arc('夜の音楽会　はじまり　はじまり　♪', 5.4, 0.8, '#ffe9a8', 0.95, 2);
    const st = (x, y, r, col) => { g.fillStyle = col; g.beginPath(); for (let i = 0; i < 10; i++) { const q = (i / 10) * TAU, l = (i % 2 ? r * 0.44 : r) * k; g.lineTo(m + x * k + Math.sin(q) * l, m + y * k - Math.cos(q) * l); } g.closePath(); g.fill(); }; g.fillStyle = '#ffe08a'; g.beginPath(); g.arc(m - 0.5 * k, m, 2.5 * k, 0, TAU); g.fill(); g.fillStyle = '#231a52'; g.beginPath(); g.arc(m + 0.75 * k, m - 0.55 * k, 2.15 * k, 0, TAU); g.fill();
    for (const [x, y, r, c2] of [[1.5, -0.7, 0.78, '#fff4cf'], [2.9, 1.3, 0.42, '#c9b0ff'], [0.6, 1.0, 0.36, '#ffb8dc'], [-2.6, -2.7, 0.4, '#c9b0ff'], [2.5, -2.8, 0.36, '#ffb8dc'], [-3.5, 1.5, 0.32, '#fff4cf'], [0.3, -3.6, 0.3, '#fff4cf'], [0.8, 3.4, 0.4, '#c9b0ff']]) st(x, y, r, c2); g.globalAlpha = 1;
  }
  if (stage === 5) { // からくり武者：古い畳をしいた大広間。まん中に、歯車の家紋
    const u = 2 * k, mat = (x, y, w2, h2, i) => { g.globalAlpha = 0.93; g.fillStyle = ['#a2945c', '#988a54', '#ab9d66'][i % 3]; g.fillRect(x, y, w2, h2); g.globalAlpha = 0.2; g.fillStyle = '#4a3f1c'; const v = w2 > h2; for (let j = 0.12 * k; j < (v ? h2 : w2); j += 0.12 * k) v ? g.fillRect(x, y + j, w2, 0.03 * k) : g.fillRect(x + j, y, 0.03 * k, h2); g.globalAlpha = 0.72; g.fillStyle = '#39406a'; const b = 0.07 * k; if (v) { g.fillRect(x, y, w2, b); g.fillRect(x, y + h2 - b, w2, b); } else { g.fillRect(x, y, b, h2); g.fillRect(x + w2 - b, y, b, h2); } g.globalAlpha = 0.5; g.strokeStyle = '#2c2412'; g.lineWidth = 0.035 * k; g.strokeRect(x, y, w2, h2); };
    for (let y = -8; y < 8; y++) for (let x = -8; x < 8; x++) { const X = m + x * u, Y = m + y * u, i = Math.abs(x * 7 + y * 13); if ((x + y) & 1) { mat(X, Y, u, u / 2, i); mat(X, Y + u / 2, u, u / 2, i + 1); } else { mat(X, Y, u / 2, u, i); mat(X + u / 2, Y, u / 2, u, i + 2); } } g.globalAlpha = 1;
    ring(11.9, 0.9, '#7c2a24', 0.92); ring(11.45, 0.09, '#f0c860'); ring(12.35, 0.09, '#f0c860'); arc('いざ　じんじょうに　勝負　', 11.9, 0.72, '#ffe9b8', 1, 3);
    const cog = (r, r2, n, col) => { g.fillStyle = col; g.beginPath(); for (let i = 0; i < n; i++) { const a = (i / n) * TAU, s = TAU / n; for (const [q, l] of [[-0.3, r2], [-0.2, r], [0.2, r], [0.3, r2]]) g.lineTo(m + Math.sin(a + q * s) * l * k, m - Math.cos(a + q * s) * l * k); } g.closePath(); g.fill(); }, disc = (r, col) => { g.fillStyle = col; g.beginPath(); g.arc(m, m, r * k, 0, TAU); g.fill(); };
    disc(5.0, '#1d1a22'); ring(5.0, 0.16, '#f0c860'); ring(4.62, 0.06, '#f0c860', 0.8); cog(4.2, 3.45, 12, '#e2b040'); disc(2.75, '#1d1a22'); cog(2.35, 1.9, 8, '#c8372f'); disc(1.3, '#1d1a22'); disc(0.92, '#e2b040'); for (let i = 0; i < 12; i++) { const a = ((i + 0.5) / 12) * TAU; g.fillStyle = '#1d1a22'; g.beginPath(); g.arc(m + Math.sin(a) * 3.1 * k, m - Math.cos(a) * 3.1 * k, 0.15 * k, 0, TAU); g.fill(); }
  }
  stripe(g, m, m, (R0 - 0.42) * k, R0 * k + 1, 84, '#f8c21c', '#26282e'); const tx = canvasTex(c); tx.premultiplyAlpha = true; return tx;
}

const lookAt = (stage, boss) => (boss ? BLOOKS[stage] || BLOOKS[0] : LOOKS[stage] || LOOKS[0]); // 専用の舞台がまだ無いエリアは、家電の舞台を使う
export class Arena {
  constructor(w, stage, floor, o = {}) {
    this.w = w; this.stage = stage; const k = lookAt(stage, o.boss), R0 = (this.R = floor.r); this.radii = [R0, ...floor.steps.map((s) => s[1]), 0]; this.cur = R0; this.falling = []; this.deck = w.deck; this.warned = 99; this.o = o; const rn = (i, s) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5; return v - Math.floor(v); };
    const st = stage === 0 ? [0.9, 2.6] : [0, 0], q3 = STAGES[stage]; this.turn = (!o.boss && q3 && q3.turn) || 0; this.xy = !o.boss && q3 && q3.xylo ? q3 : null; this.wd = !o.boss && q3 && q3.wind ? q3 : null; // turn=台が回る xy=木琴の板が光る wd=横風が吹く
    this.mat = floorMaterial({ tile: tileTex(k.tile, k.tint), rough: k.rough, mark: o.mark || (o.boss ? bossMark(stage, R0) : markCanvas(stage, R0, this.radii)), R: R0, side: k.side, scale: k.scale, belt: o.boss ? 0 : st[0], beltW: o.boss ? 0 : st[1], beltTex: stage === 0 ? beltCanvas() : null });
    this.rings = this.radii.slice(0, -1).map((r1, i) => { const r0 = this.radii[i + 1], n = r0 > 0 ? Math.max(12, Math.round(r1 * 2)) : 12, g = segGeo(r0, r1, n, 0.7), y = new THREE.InstancedBufferAttribute(new Float32Array(n), 1), m = new THREE.InstancedMesh(g, this.mat, n); for (let j = 0; j < n; j++) { y.array[j] = (j / n) * TAU; m.setMatrixAt(j, _m.makeRotationY((j / n) * TAU)); } g.setAttribute('aYaw', y); m.receiveShadow = true; m.frustumCulled = false; m.userData.own = true; this.deck.add(m); return { m, n, r0, r1, on: true }; });
    this.rings[0].m.userData.ownMat = true;
    // 下の柱と、落ちる穴のガラクタ
    const col = new THREE.Mesh(new THREE.CylinderGeometry(this.radii[this.radii.length - 2] * 0.86, R0 * 0.72, 9, 20, 1), new THREE.MeshStandardMaterial({ map: tileTex(stage === 2 ? 'concrete' : stage === 3 ? 'wood' : stage === 4 ? 'wooddk' : stage === 5 ? 'stone' : 'rust', stage === 2 ? '#8a8fc0' : stage === 3 ? '#ffd98a' : stage === 4 ? '#c9a8ff' : stage === 5 ? '#d9bd98' : null), roughness: 0.95 })); col.position.y = -5.1; col.userData.own = col.userData.ownMat = true; w.scene.add(col); col.material.map.repeat.set(1, 1);
    const pit = new THREE.Mesh(new THREE.CircleGeometry(90, 48).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ map: (() => { const t = tileTex('stone', k.pit).clone(); t.repeat.set(26, 26); return t; })(), roughness: 1 })); pit.position.y = -9; pit.userData.own = pit.userData.ownMat = true; w.scene.add(pit);
    const L = []; for (let i = 0; i < 64; i++) { const JK = stage === 3 ? TOYS : stage === 4 ? MUSIC : stage === 5 ? WAFUU : JUNK, o2 = G.models[JK[i % JK.length]]; if (!o2) continue; const a = rn(i, 1) * TAU, r = R0 * 0.75 + rn(i, 2) * 15, s = 1.6 + rn(i, 3) * 2.2, f = new THREE.Group(); for (const c of o2.children) if (nameOf(c).startsWith('far_')) f.add(c.clone()); f.traverse((c) => { if (c.isMesh) c.userData = { ...c.userData }; }); L.push([f, TRS(Math.sin(a) * r, -8.6 + rn(i, 4) * 0.9, Math.cos(a) * r, rn(i, 5) * 6, s, rn(i, 6) * 3, rn(i, 7) * 3)]); }
    const nT = o.boss ? 11 : stage === 2 ? 10 : 9; for (let i = 0; i < nT; i++) { const a = ((i + (o.boss ? 0 : 0.5)) / nT) * TAU, tn = k.towers[i % k.towers.length], big = tn.length > 1, key = big ? tn : 'stg' + k.file + tn, md = G.models[key], rr = R0 + (big ? 7 : 14 + rn(i, 8) * 3); if (md) L.push([cloneModel(key), TRS(Math.sin(a) * rr, big ? -6.5 : -8.8, Math.cos(a) * rr, a + PI + (big ? 0 : (rn(i, 9) - 0.5) * 0.3), big ? 1.35 : 1.12 + rn(i, 11) * 0.25)]); }
    for (const c of o.cols || []) if (G.models.pillar) { const p = cloneModel('pillar', false, cutMats(2)); p.position.set(c[0], 0, c[1]); p.rotation.y = Math.atan2(c[0], c[1]); this.deck.add(p); }
    const cm = o.boss ? cutMats(1) : {}; this.back = bake(L, cm.m, cm.g); w.scene.add(this.back);
    // 柵
    this.fk = (TAU * R0) / 24 / 3; this.fence = o.noFence ? null : new Many('fence' + k.file, 24, this.deck); this.fs = []; if (this.fence) for (let i = 0; i < 24; i++) { this.fs.push({ hp: 1, sh: 0, on: true, t: -1 }); this.putFence(i, 0, 0, 0); }
    w.L.sun.shadow.camera.updateProjectionMatrix(); this.tilt = 0;
    if (this.wd && G.models.stsao) { this.sao = new Many('stsao', 8, this.deck); this.fur = new Many('stfurin', 8, this.deck); this.fl = [0, 0]; this.sy = 0; this.sv = 0; this.wm = []; this.putSao(); }
  }
  putSao() { for (let i = 0; i < 8; i++) this.sao.set(i, _m2.compose(_v.set(Math.sin((i / 8) * TAU) * (this.R + 0.2), this.sy, Math.cos((i / 8) * TAU) * (this.R + 0.2)), _q.setFromEuler(_e.set(-this.sy * 0.12, (i / 8) * TAU, 0, 'YXZ')), _v2.set(1, 1, 1))); }
  windy(dt, W, tf) { // 風鈴の庭：風鈴がゆれて鳴ってから（1）、横風が吹く（2）。W=sim.js の windAt
    const w = this.w, f = w.fx, st = this.wd, ph = W ? W[3] : 0, u = W ? W[4] : 0, a = W ? (W[2] / TURN) * TAU : 0, dx = Math.sin(a), dz = Math.cos(a), t = w.time, L = this.fl, R = this.cur, e = ph === 2 ? clamp(Math.min(u, st.on - u) / 18, 0, 1) : 0, g = ph === 2 ? 0.25 + 0.75 * e : ph ? 0.2 + 0.16 * Math.min(1, u / 30) : 0;
    L[0] += (dx * g - L[0]) * Math.min(1, dt * 6); L[1] += (dz * g - L[1]) * Math.min(1, dt * 6); if (this.cur < this.R - 0.01 && this.sy > -30) { this.sv -= 16 * dt; this.sy += this.sv * dt; this.putSao(); } // いちばん外の床が落ちると、竹ざおも落ちる
    if (this.sy > -30) for (let i = 0; i < 8; i++) { const b = (i / 8) * TAU, q = this.R + 1.7, s = ph === 2 ? 0.16 * e : ph ? 0.3 : 0.05, v = ph === 2 ? 23 : ph ? 14 : 2, x = L[0] + Math.sin(t * v + i * 2.1) * s, z = L[1] + Math.cos(t * v * 0.83 + i * 1.3) * s, l = Math.hypot(x, z) || 1; _q.setFromAxisAngle(_v2.set(-z / l, 0, x / l), Math.min(1.35, l * 1.25)); _q.multiply(_qw.setFromAxisAngle(_v2.set(0, 1, 0), b)); this.fur.set(i, _m2.compose(_v.set(Math.sin(b) * q, 3.6 + this.sy, Math.cos(b) * q), _q, _v2.set(1.25, 1.25, 1.25))); }
    if (ph && !this.wm.length) for (const o of [-0.6, 0, 0.6]) { const h = Math.sqrt(1 - o * o) * R * 0.78, m = w.mk.add(K.LINE, dz * o * R, 0.035, -dx * o * R, h, '#4aa8ff', 1, { keep: true, yaw: a, w: 0.85, a: 0, half: 2 }); if (m) this.wm.push(m); } // どちらへ流されるかを、床の矢じるしで知らせる
    if (this.wm.length) { const k = ph === 1 ? Math.min(1, u / 12) * 0.85 : ph === 2 ? clamp(1 - (u - 24) / 30, 0, 1) * 0.85 : 0; for (const m of this.wm) { m.m.material.uniforms.k.value = ph === 1 ? u / st.warn : 1; m.m.material.uniforms.a.value = k; } if (!ph) { for (const m of this.wm) w.mk.off(m); this.wm = []; } }
    if (ph === 1 && Math.random() < 0.6) { const s = rand(-1, 1) * R, b = rand(-0.9, 0.3) * R; f.add(P.WIND, dx * b + dz * s, rand(0.1, 0.9), dz * b - dx * s, dx * 7, 0, dz * 7, 0.2, 0.5, '#6fbdff', 0); }
    if (ph === 2 && e > 0.1) { for (let i = 0; i < 5; i++) { const s = rand(-1, 1) * (R + 2), b = rand(-1, 0.4) * (R + 2); f.add(P.WIND, dx * b + dz * s, rand(0.1, 3), dz * b - dx * s, dx * 17, 0, dz * 17, rand(0.24, 0.42), rand(0.35, 0.55), ['#ffffff', '#6fbdff', '#c4e6ff'][i % 3], 0); } { const s = rand(-1, 1) * R, b = rand(-1, 0.2) * R; f.add(P.SMOKE, dx * b + dz * s, 0.2, dz * b - dx * s, dx * rand(7, 11), rand(0.1, 0.6), dz * rand(7, 11), rand(0.25, 0.45), rand(0.35, 0.6), '#fff6e2', 0, 0.8, 1); } if (Math.random() < 0.55) { const s = rand(-1, 1) * R, b = rand(-1.1, 0) * R; f.add(P.CHIP, dx * b + dz * s, rand(0.6, 3.4), dz * b - dx * s, dx * rand(6, 10), rand(-0.4, 1.4), dz * rand(6, 10), rand(0.07, 0.12), 1.2, ['#ffb3c4', '#ffe0e6', '#e8573a'][(Math.random() * 3) | 0], 1.5, 0, rand(-9, 9)); } }
  }
  putFence(i, dy, tip, out) { const a = ((i + 0.5) / 24) * TAU; _e.set(tip, a, 0, 'YXZ'); _q.setFromEuler(_e); this.fence.set(i, _m2.compose(_v.set(Math.sin(a) * (this.R + 0.06 + out), dy, Math.cos(a) * (this.R + 0.06 + out)), _q, _v2.set(this.fk, 1, 1))); }
  hitFence(i, v) { const f = this.fs[i]; if (f) f.sh = Math.min(1, v); }
  setFence(i, hp) { const f = this.fs[i]; if (!f || (f.on && hp > 0)) return; if (hp <= 0 && f.on) { f.on = false; f.t = 0; f.v = rand(1.5, 3.5); } else if (hp > 0 && !f.on) { f.on = true; f.t = -1; this.putFence(i, 0, 0, 0); } }
  warn(r) { this.warned = r; this.mat.userData.u.uWarn.value = r < this.cur - 0.01 ? r : 99; }
  setR(r) { // 床が崩れて、残りが半径 r になった
    if (r >= this.cur - 0.01) return; const w = this.w; this.cur = r; this.mat.userData.u.uWarn.value = 99;
    for (const g of this.rings) if (g.on && g.r0 >= r - 0.01) { g.on = false; g.p = Array.from({ length: g.n }, (_, i) => ({ d: Math.random() * 0.28, v: 0, y: 0, a: rand(-1.6, 1.6), b: rand(-1.6, 1.6), rx: 0, rz: 0 })); g.t = 0; this.falling.push(g); }
    w.shake(0.75); w.snd('floor', 1); for (let i = 0; i < 26; i++) { const a = Math.random() * TAU, q = rand(r, r + 1.6); w.fx.smoke(Math.sin(a) * q, -0.1, Math.cos(a) * q, 1, '#d9cbb4', 0.5, 0.75, 1.1, 1.2); } w.fx.chips(0, 0.1, 0, 1, ['#8a7a60'], 1, 1);
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; w.fx.chips(Math.sin(a) * (r + 0.7), 0, Math.cos(a) * (r + 0.7), 2, ['#a9998a', '#6d6458', '#f0b52a'], 2.5, 4, 0.13, 1.2); }
  }
  tick(dt, tf, M) {
    for (let q = 0; q < this.falling.length; q++) { const g = this.falling[q]; g.t += dt; for (let i = 0; i < g.n; i++) { const p = g.p[i]; if (g.t < p.d) continue; p.v -= 22 * dt; p.y += p.v * dt; p.rx += p.a * dt; p.rz += p.b * dt; const a = (i / g.n) * TAU, mid = a + PI / g.n, rr = (g.r0 + g.r1) / 2; _m.makeTranslation(Math.sin(mid) * rr, p.y, Math.cos(mid) * rr); _m2.makeRotationFromEuler(_e.set(p.rx, 0, p.rz)); _m.multiply(_m2); _m2.makeTranslation(-Math.sin(mid) * rr, 0, -Math.cos(mid) * rr); _m.multiply(_m2); _m2.makeRotationY(a); _m.multiply(_m2); g.m.setMatrixAt(i, _m); } g.m.instanceMatrix.needsUpdate = true; if (g.t > 2.4) { g.m.visible = false; this.falling.splice(q--, 1); } }
    if (this.fence) for (let i = 0; i < 24; i++) { const f = this.fs[i]; if (f.on) { if (f.sh > 0) { f.sh = Math.max(0, f.sh - dt * 3); this.putFence(i, 0, Math.sin(this.w.time * 60) * f.sh * 0.22, 0); } } else if (f.t >= 0) { f.t += dt; const t = f.t; this.putFence(i, 0.8 * t - 11 * t * t, t * 4.2, f.v * t); if (t > 1.3) { f.t = -1; this.putFence(i, -90, 0, 0); } } }
    if (this.stage === 1 && !this.o.boss && tf > 0) { const a = (tf / 360) * TAU; this.deck.rotation.set(-Math.cos(a * 2) * 0.35 * 0.02, 0, -Math.sin(a) * 0.02); }
    if (this.turn) { const a = ((Math.max(0, tf) / 60) * this.turn) / this.R; for (const g of this.rings) g.m.rotation.y = a; } // オルゴールの台は、計算（sim.js の ride）と同じ速さで回す
    if (this.xy) { // 次に鳴る板が、だんだん明るくなる
      const q = this.xy.xylo, i = tf >= 0 ? xyloAt(this.xy, Math.floor(tf)) : -1, h = this.R / 8, x = -this.R + (i * 2 + 1) * h, r = this.cur, ok = i >= 0 && Math.abs(x) - h < r - 0.3; if (ok && !this.xm) this.xm = this.w.mk.add(K.PLATE, 0, 0.04, 0, 1, '#ffffff', 1, { keep: true, a: 0, half: r });
      if (this.xm) { const m = this.xm.m, u = m.material.uniforms, k = (Math.max(0, tf) % q) / q; m.visible = ok; if (ok) { if (i !== this.xi) { this.xi = i; u.col.value.set(XC[i]).convertLinearToSRGB(); } u.k.value = k; u.a.value = Math.min(1, k * 8); u.half_.value = r; m.position.set(x, 0.04, 0); m.scale.set(h - 0.05, Math.sqrt(r * r - Math.max(0, Math.abs(x) - h) ** 2), 1); } }
    }
    if (this.sao) this.windy(dt, M && tf >= 0 ? windAt(M, tf) : null, tf); if (this.stage === 5 && Math.random() < dt * 2.4) { const R = this.R; this.w.fx.add(P.CHIP, rand(-R, R), rand(3.5, 6), rand(-R, R), rand(-0.6, 0.6), -0.9, rand(-0.6, 0.6), rand(0.07, 0.11), 5, Math.random() < 0.7 ? '#ffb3c4' : '#ffe6ea', 0.02, 0, rand(-3, 3)); } // 花びら
    const lim = this.warned < this.cur - 0.01; for (const g of this.rings) { if (!g.on) continue; const s = lim && g.r0 >= this.warned - 0.01; if (s || g.sh) { g.sh = s; g.m.position.y = s ? Math.sin(this.w.time * 70 + g.r0) * 0.025 : 0; } }
  }
  dispose() { this.fence && this.fence.dispose(); if (this.sao) { this.sao.dispose(); this.fur.dispose(); } }
}
const _m2 = new THREE.Matrix4(), _qw = new THREE.Quaternion();
export const stageFile = (stage) => AREAS[(LOOKS[stage] || LOOKS[0]).file].file;
export function arenaWorld(stage, R0, boss) { const k = lookAt(stage, boss); return new World({ sky: k.sky, sky2: k.sky2, fog: k.fog, light: { ...k.light, range: Math.min(R0 + 2, 15), map: 1024 } }); }

// ============================================================
//  演出の部品
// ============================================================
const BEAM_MAT = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: G.time, a: { value: 1 }, col: { value: new C3('#ffe9b0').convertLinearToSRGB() } },
  vertexShader: 'varying vec3 n,v; varying float z; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-p.xyz); z=position.z; gl_Position=projectionMatrix*p; }',
  fragmentShader: 'varying vec3 n,v; varying float z; uniform float uTime,a; uniform vec3 col; void main(){ float f=pow(abs(dot(normalize(n),normalize(v))),1.6); float w=.75+.25*sin(z*26.-uTime*55.)*sin(z*7.-uTime*31.); gl_FragColor=vec4(mix(col,vec3(1.),f*.75)*f*w*a*1.5*smoothstep(1.,.86,z),1.); }' });
const TORN_MAT = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: G.time, a: { value: 1 } }, vertexShader: 'varying vec2 u; void main(){ u=uv; vec3 p=position; float w=sin(p.y*3.+uv.x*0.)*.12; gl_Position=projectionMatrix*modelViewMatrix*vec4(p.x+w,p.y,p.z,1.); }', fragmentShader: 'varying vec2 u; uniform float uTime,a; void main(){ float s=fract(u.x*2.+u.y*2.6-uTime*3.2); float e=smoothstep(0.,.25,s)*smoothstep(.8,.3,s); float f=smoothstep(0.,.15,u.y)*smoothstep(1.,.7,u.y); gl_FragColor=vec4(vec3(.93,.98,1.),e*f*a*.75); }' });
const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).rotateX(PI / 2).translate(0, 0, 0.5), tornGeo = new THREE.CylinderGeometry(1, 0.28, 2.6, 20, 6, true).translate(0, 1.3, 0);
let linkGeo = null, linkMat = null, bubT = null;
const bubbleTex = () => { // しゃぼん玉の絵（ふちだけ、にじ色）
  if (bubT) return bubT; const [c, g] = mkCv(256), m = 128, G2 = g.createRadialGradient(m, m, 60, m, m, 122); G2.addColorStop(0, 'rgba(255,255,255,.05)'); G2.addColorStop(0.55, 'rgba(190,235,255,.2)'); G2.addColorStop(0.8, 'rgba(255,170,225,.55)'); G2.addColorStop(0.93, 'rgba(255,240,170,.8)'); G2.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = G2; g.beginPath(); g.arc(m, m, 122, 0, TAU); g.fill();
  g.lineCap = 'round'; g.lineWidth = 9; for (const [a, b, col] of [[3.5, 4.6, 'rgba(255,255,255,.95)'], [4.75, 4.95, 'rgba(255,255,255,.95)'], [0.4, 1.3, 'rgba(150,230,255,.85)'], [1.6, 2.6, 'rgba(255,150,220,.8)']]) { g.strokeStyle = col; g.beginPath(); g.arc(m, m, 100, a, b); g.stroke(); } g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.ellipse(88, 82, 17, 10, -0.7, 0, TAU); g.fill(); return (bubT = canvasTex(c));
};
const RC = RARITY.map((r) => r.color);
const chipCols = (id, a, b) => { const p = PARTS[id]; return !p || !p.area ? ['#c99a63', '#e8c493', '#8d6133'] : p.area === 2 ? ['#f4b71d', '#6b6f73', a, '#33353b'] : p.area === 3 ? ['#efe4c6', '#7a4f2d', a, b] : p.area === 4 ? ['#ff6f61', '#4aa3e8', '#ffd84a', a] : p.area === 5 ? ['#f3c14b', '#8a4a2c', '#b07cff', a] : p.area === 6 ? ['#d8402e', '#fff2dc', '#7fae4e', a] : ['#e9e6dc', '#9aa3aa', a, b]; };
export const FX = {
  hit(w, x, y, z, dmg, kx, kz, type, near = 1) {
    const s = clamp(dmg / 55, 0.35, 2.4), f = w.fx; if (type === 'gust') { f.smoke(x, y, z, 4, '#f4fbff', 0.5, 0.5, 0.4); w.snd('wind', 0.5); return; }
    f.flash(x, y, z, 0.35 + 0.42 * s, dmg > 80 ? '#fff0a0' : '#ffe7b0', 0.13 + 0.05 * s); f.sparks(x, y, z, Math.round(4 + 8 * s), type === 'ring' ? '#8fd8ff' : '#ffc84a', 4 + 3 * s, 3.4, 0.36, 0.09 + 0.03 * s, kx * 5 * s, kz * 5 * s);
    f.add(P.RING, x, y, z, 0, 0, 0, 0.25 + 0.18 * s, 0.2 + 0.05 * s, '#ffffff', 0, 2.6); if (dmg >= 60) { f.chips(x, y, z, Math.round(3 * s), ['#ffffff', '#ffd84d', '#9aa3aa'], 4, 4, 0.07, 0.7); f.stars(x, y + 0.2, z, Math.round(2 + s * 1.6), '#ffe14a', 3 + s); }
    w.shake(near * clamp(dmg / 420, 0.03, 0.5)); w.snd(dmg >= 90 ? 'hit3' : dmg >= 45 ? 'hit2' : 'hit1', clamp(0.45 + s * 0.3, 0, 1) * near);
  },
  guard(w, x, y, z, fx, fz) { const f = w.fx; f.flash(x + fx * 0.8, y + 0.8, z + fz * 0.8, 0.6, '#bfe8ff', 0.14); f.add(P.RING, x + fx * 0.8, y + 0.8, z + fz * 0.8, 0, 0, 0, 0.35, 0.25, '#8fd8ff', 0, 2); f.sparks(x + fx * 0.8, y + 0.8, z + fz * 0.8, 6, '#cfefff', 4, 2, 0.3, 0.08); w.snd('guard', 0.8); },
  brk(w, p, id, a, b, gone, near = 1) { // 部位が外れる。いちばん派手に
    const f = w.fx, cols = chipCols(id, a, b), rar = PARTS[id] ? PARTS[id].rar : 0; f.flash(p.x, p.y, p.z, 1.15, '#ffffff', 0.11); f.flash(p.x, p.y, p.z, 1.25, rar ? RC[rar] : '#ffb02e', 0.22); f.chips(p.x, p.y, p.z, 22, cols, 6.5, 6.5, 0.12, 1.3); f.chips(p.x, p.y, p.z, 8, ['#565c63', '#cfd8dd', '#ffd84d'], 5, 7, 0.07, 1.1); f.sparks(p.x, p.y, p.z, 18, '#ffd35a', 10, 6, 0.5, 0.13); f.smoke(p.x, p.y, p.z, 6, '#e9e2d4', 0.55, 0.5, 0.7, 1.2); f.stars(p.x, p.y + 0.2, p.z, 6, '#ffe14a', 5);
    f.add(P.RING, p.x, p.y, p.z, 0, 0, 0, 0.5, 0.3, '#ffe2a0', 0, 3.4); w.mk.add(K.SHOCK, p.x, 0.05, p.z, 2.3, '#ffd9a0', 0.4); w.shake(0.42 * near); w.snd('break', near); if (gone) w.later(0.05, () => w.snd('shatter', 0.7 * near));
  },
  attach(w, p, id) { const f = w.fx, c = RC[PARTS[id].rar]; f.flash(p.x, p.y, p.z, 1.0, '#ffffff', 0.18); f.add(P.RING, p.x, p.y, p.z, 0, 0, 0, 1.5, 0.3, c, 0, -0.75); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; f.add(P.SPARK, p.x + Math.cos(a) * 1.1, p.y + Math.sin(a) * 1.1, p.z, -Math.cos(a) * 5, -Math.sin(a) * 5, 0, 0.12, 0.25, '#ffffff'); } f.sparks(p.x, p.y, p.z, 10, c, 5, 3, 0.45, 0.1, 0, 0); w.mk.add(K.SHOCK, p.x, 0.05, p.z, 1.6, c, 0.35); w.snd('attach', 0.9); },
  boom(w, x, y, z, r, col = '#ff9a2e', near = 1) { const f = w.fx; f.flash(x, y + 0.4, z, r * 0.95, '#fff2c0', 0.18); f.flash(x, y + 0.3, z, r * 0.7, col, 0.3); for (let i = 0; i < 12; i++) { const a = Math.random() * TAU, q = Math.random() * r * 0.6; f.add(P.SMOKE, x + Math.cos(a) * q, y + 0.2, z + Math.sin(a) * q, Math.cos(a) * r * 1.6, rand(1.5, 4), Math.sin(a) * r * 1.6, rand(0.4, 0.8), rand(0.5, 1), i % 3 ? '#5f564e' : col, 0, 1.1, rand(-1, 1)); } f.sparks(x, y + 0.3, z, 22, '#ffd35a', r * 5, 6, 0.55, 0.13); f.chips(x, y + 0.2, z, 12, ['#565c63', col, '#e9e6dc'], r * 3, 7, 0.1, 1.2); w.mk.add(K.SHOCK, x, y + 0.05, z, r * 1.25, '#ffe2a8', 0.45); w.mk.add(K.CRACK, x, y + 0.02, z, r * 0.75, '#000000', 2.2); w.shake(0.35 * near); w.snd('boom', near); },
  hanabi(w, x, y, z, r, i, nr = 1) { // 花火：空で丸く開いて、火の粉が下へふる
    const f = w.fx, [c, c2] = HANA[i] || HANA[0], big = i === 3, n = big ? 72 : 48, v = r * 4.6; f.flash(x, y, z, r * 0.7, '#ffffff', 0.1); f.flash(x, y, z, r * 1.1, c, 0.22);
    for (let k = 0; k < n; k++) { const u = 1 - (2 * (k + 0.5)) / n, q = Math.sqrt(1 - u * u), a = k * 2.39996, s = k % 3 ? 1 : 0.5, vx = Math.cos(a) * q * v * s, vy = u * v * s * 0.85 + 0.9, vz = Math.sin(a) * q * v * s, l = rand(0.6, 0.95); f.add(P.GLOW, x, y, z, vx, vy, vz, 0.3, l, k % 3 ? c : c2, 5, -0.5); if (k % 2) f.add(P.SPARK, x, y, z, vx * 0.92, vy * 0.92, vz * 0.92, 0.12, l * 0.8, k % 3 ? c : c2, 5); }
    for (let k = 0; k < (big ? 34 : 20); k++) { const a = Math.random() * TAU, l = Math.sqrt(Math.random()) * r; f.add(k % 3 ? P.GLOW : P.STAR, x + Math.cos(a) * l, y + rand(-0.4, 0.5), z + Math.sin(a) * l, 0, rand(-2.6, -0.8), 0, rand(0.09, 0.17), rand(0.5, 0.9), k % 2 ? c : c2, 2.5, 0, 0, rand(0.05, 0.22)); }
    w.mk.add(K.SHOCK, x, 0.05, z, r * 1.12, c, 0.42); w.mk.add(K.SPOT, x, 0.045, z, r, c2, 0.5, { a: 0.55, fade: true }); w.shake((big ? 0.5 : 0.26) * nr); w.snd('hanabi', nr, { k: big ? 1 : 0, n: [4, 0, -4, -9][i] });
  },
  splash(w, x, z, col) { const f = w.fx; for (let i = 0; i < 26; i++) { const a = Math.random() * TAU; f.add(P.SMOKE, x + Math.cos(a) * 0.5, -8.5, z + Math.sin(a) * 0.5, Math.cos(a) * rand(1, 4), rand(5, 15), Math.sin(a) * rand(1, 4), rand(0.5, 1.1), rand(0.9, 1.6), i % 2 ? '#e2d6bf' : '#b9a78a', 6, 1.4, rand(-1, 1)); } f.sparks(x, -7.8, z, 22, '#ffe08a', 7, 13, 0.9, 0.2); f.chips(x, -8, z, 24, ['#c99a63', '#9aa3aa', col], 6, 17, 0.2, 1.9); f.flash(x, -7.5, z, 3.4, '#fff4c8', 0.3); for (let i = 0; i < 5; i++) f.add(P.GLOW, x, -8 + i * 1.7, z, 0, 5, 0, 1.6 - i * 0.2, 0.7, col, 0, 0.6, 0, i * 0.03); w.shake(0.7); w.snd('splash', 1); },
  dust(w, x, z, n = 2, c = '#d9ccb6') { w.fx.smoke(x, 0.08, z, n, c, 0.25, 0.28, 0.5, 0.5); },
};

// ============================================================
//  計算の状態（S）を、毎コマの絵にする
//   S = 先に計算した状態（動き） / A = 審判の確かな状態（HP、外れる、勝ち負け）
// ============================================================
const EV_WIN = { hit: 6, guard: 6, act: 6, fire: 4 };
export class SimView {
  // who = [{name, a, b}], o = { me, far }
  constructor(w, M, S, who, o = {}) {
    this.w = w; this.M = M; this.who = who; this.me = o.me == null ? -1 : o.me; this.n = M.n; this.S = this.A = S; this.r = []; this.cur = new Float64Array(ME * 4); this.prev = new Float64Array(ME * 4); this.off = new Float64Array(ME * 3); this.hold = 0; this.seen = new Map(); this.items = []; this.bul = new Array(MAXB).fill(null); this.temp = []; this.sl = new Int16Array(MAXP * 6).fill(-1); this.ist = new Uint8Array(100).fill(3); this.hp = new Float64Array(ME); this.pop = new Float64Array(ME); this.popT = new Float64Array(ME); this.live = new Uint8Array(ME); this.st = []; this.overT = 0; this.mobs = []; this.hooks = o.hooks || {}; this.ground = o.ground || null; this.tl = new Map(); this.tn = 0;
    const myTeam = this.me >= 0 ? M.team[this.me] : null;
    for (let i = 0; i < this.n; i++) {
      const e = ent(i), q = who[i], side = i === this.me ? 0 : M.teams && M.team[i] === myTeam ? 1 : M.boss ? 1 : 2, c = ['#7fe8ff', '#8dff9a', '#ff7a5c'][side]; const parts = []; for (let s = 0; s < 6; s++) { const k = S[e + E.SL + s]; this.sl[i * 6 + s] = k; parts.push(k >= 0 ? [M.inst[k].id, M.inst[k].plus] : null); }
      const rb = new Robot({ parts, a: q.a, b: q.b, c }); w.deck.add(rb.root); rb.side = side; rb.col = c; this.r.push(rb); this.live[i] = S[e + E.LIVE]; this.hp[i] = S[e + E.HP]; this.st.push({ cd: [0, 0, 0, 0, 0, 0] }); rb.v = { act: 0, f0: -99, flags: 0 };
      rb.ring = w.mk.add(K.SPOT, 0, 0.03, 0, 0.78, c, 1, { keep: true, a: i === this.me ? 0.85 : 0.6 }); rb.mats2 = { m: makeMatte(), g: makeGlow() }; rb.mats2.m.userData.u.uA.value.set(q.a); rb.mats2.m.userData.u.uB.value.set(q.b); rb.mats2.g.userData.u.uA.value.set(c);
    }
    this.grab(S); this.prev.set(this.cur); this.tgt = w.mk.add(K.SPOT, 0, 0.04, 0, 1.15, '#ff4a3a', 1, { keep: true, a: 0 }); this.stat(S);
    for (let k = 0; k < M.inst.length; k++) { this.ist[k] = S[OI + k * IS]; if (this.ist[k] === 1) this.item(k, S); }
  }
  grab(S, err) { for (let i = 0; i < ME; i++) { if (i >= this.n && i < MAXP) continue; const e = ent(i), k = i * 4, q = err && i < MAXP ? i * 3 : -1; this.cur[k] = S[e] + (q >= 0 ? err[q] : 0); this.cur[k + 1] = S[e + 1] + (q >= 0 ? err[q + 1] : 0); this.cur[k + 2] = S[e + 2] + (q >= 0 ? err[q + 2] : 0); this.cur[k + 3] = S[e + E.DIR]; } }
  jump(i) { const S = this.S, e = ent(i), k = i * 4; for (let c = 0; c < 4; c++) this.prev[k + c] = this.cur[k + c] = S[e + (c < 3 ? c : E.DIR)]; this.r[i].root.position.set(S[e], S[e + 1], S[e + 2]); } // 一瞬で移した時：とちゅうの場所を通らせない
  near(i, t) { return i === this.me || t === this.me || this.me < 0 ? 1 : 0.45; }
  // ---------- 計算が1コマ進むたびに呼ぶ ----------
  tick(S, A, evs, err) {
    this.S = S; this.A = A || S; this.prev.set(this.cur); this.grab(S, err); const f = S[H.F];
    for (const x of evs || []) { if (!this.fresh(x)) continue; this.event(x); }
    this.stat(this.A); if (f % 120 === 0 && this.seen.size > 200) { for (const [k, v] of this.seen) if (v < f - 60) this.seen.delete(k); }
  }
  fresh(x) { // 計算し直した時に、同じ出来事を2回出さない
    const k = x.k + '|' + (x.a == null ? '' : x.a) + '|' + (x.t == null ? '' : x.t) + '|' + (x.id || '') + '|' + (x.k === 'fall' ? Math.round(x.x * 3) + ',' + Math.round(x.z * 3) : x.i == null ? '' : x.i), l = this.seen.get(k), wn = x.type === 'drill' || x.soft ? 2 : EV_WIN[x.k] || 8; if (l != null && Math.abs(x.f - l) <= wn && (x.re || x.f <= l)) return false; if (l == null || x.f > l) this.seen.set(k, x.f); return true;
  }
  pos(i, out = _v) { const r = i < MAXP ? this.r[i] : this.mobs[i - MAXP]; return r ? out.copy(r.root.position) : out.set(this.cur[i * 4], this.cur[i * 4 + 1], this.cur[i * 4 + 2]); }
  event(x) {
    const w = this.w, f = w.fx, nr = this.near(x.a, x.t); this.hooks.ev && this.hooks.ev(x); if (this.M.mobs && this.mobEvent(x)) return;
    switch (x.k) {
      case 'hit': {
        if (x.t >= MAXP) { this.hitMob(x, nr); break; } const rb = this.r[x.t], p = this.pos(x.t, new V3()); if (x.soft && (x.type === 'proj' || x.type === 'wave')) { const y = p.y + SOCK_Y[x.slot] * 0.95; rb.flash(x.slot, 0.5); f.sparks(p.x - x.kx * 0.4, y, p.z - x.kz * 0.4, 5, '#ffd27a', 5, 3, 0.3, 0.07); w.snd('hit1', 0.3 * nr); break; } // +7の弾と連打の、軽く重なる分
        if (x.soft) { rb.flash(5, 0.5); if (x.type === 'tea') f.smoke(p.x, p.y + 0.3, p.z, 3, '#ffffff', 0.3, 0.25, 0.5, 1); else f.add(P.DROP, p.x + rand(-0.3, 0.3), p.y + 0.4, p.z + rand(-0.3, 0.3), 0, 1.5, 0, 0.09, 0.5, '#9bff6a'); w.snd('sizzle', 0.3 * nr); break; }
        const y = p.y + SOCK_Y[x.slot] * 0.95, c = _v2.set(p.x - x.kx * 0.42, y, p.z - x.kz * 0.42); FX.hit(w, c.x, c.y, c.z, x.dmg, x.kx, x.kz, x.type, nr); rb.flash(x.slot, 1); rb.kick(x.kx, x.kz, clamp(x.dmg / 11, 2, 11)); rb.sqv -= clamp(x.dmg / 25, 0.6, 4); if (x.dmg >= 70) this.freeze(clamp(x.dmg / 2200, 0.03, 0.075)); if (x.type === 'drill') f.sparks(c.x, c.y, c.z, 7, '#ffb02e', 7, 4, 0.3, 0.08); break;
      }
      case 'guard': { const p = this.pos(x.t, new V3()), d = this.S[ent(x.t) + E.DIR]; FX.guard(w, p.x, p.y, p.z, SIN[d], COS[d]); this.r[x.t].flash(4, 1); this.r[x.t].kick(-SIN[d], -COS[d], 2.5); w.shake(0.06 * nr); break; }
      case 'gbreak': { const p = this.pos(x.t, new V3()); f.stars(p.x, p.y + 1.6, p.z, 8, '#ffe14a', 3); w.snd('gbreak', nr); break; }
      case 'inv': { const p = this.pos(x.t, new V3()); f.add(P.RING, p.x, p.y + 0.8, p.z, 0, 0, 0, 0.6, 0.2, '#bfe8ff', 0, 0.6); break; }
      case 'fire': this.muzzle(x); break;
      case 'ring': { const p = this.pos(x.a, new V3()), wash = x.id === 15; for (let i = 0; i < (wash ? 2 : 4); i++) w.mk.add(K.SHOCK, p.x, 0.06 + i * 0.35, p.z, x.r + 0.6, wash ? '#58c8ff' : '#ffb42e', 0.42 + i * 0.05, { delay: i * 0.07, a: i ? 0.45 : 0.8 }); if (wash) { for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + Math.random(); this.bolt(p.x, p.y + 0.9, p.z, p.x + Math.sin(a) * x.r, rand(0.1, 1.2), p.z + Math.cos(a) * x.r, '#9be4ff'); } f.flash(p.x, p.y + 0.9, p.z, 1.6, '#bff0ff', 0.2); w.snd('shock', nr); } else { for (let i = 0; i < 30; i++) { const a = (i / 30) * TAU; f.add(P.SPARK, p.x, p.y + 1.6, p.z, Math.sin(a) * 26, 0, Math.cos(a) * 26, 0.2, 0.45, '#ffe9a0'); } f.flash(p.x, p.y + 1.7, p.z, 2.6, '#fff0b0', 0.25); w.snd('voice', nr); } w.shake(0.35 * nr); break; }
      case 'beam': this.temp.push(this.beam(x.a, PARTS[x.id])); w.snd('beam', nr); w.shake(0.4 * nr); break;
      case 'lot': { const L = ['ガツン！', 'スーパーボール！', '突風！', '回復！', 'ハズレ…'][x.r]; const p = this.pos(x.a, new V3()); w.num(p.x, p.y + 2.1, p.z, L, x.r === 4 ? 'lot bad' : 'lot'); f.stars(p.x, p.y + 1.4, p.z, x.r === 4 ? 2 : 7, ['#ff5548', '#ffe14a', '#5fbf5a', '#ff9ad5', '#8d9aa5'][x.r], 3); w.snd(x.r === 4 ? 'miss' : 'lot', nr); if (x.r === 2) this.gust(x.a, 5, 40); break; }
      case 'heal': { const p = this.pos(x.t, new V3()); for (let i = 0; i < 14; i++) f.add(P.STAR, p.x + rand(-0.6, 0.6), p.y + rand(0.1, 1.4), p.z + rand(-0.6, 0.6), 0, rand(1, 2.4), 0, 0.1, 0.8, '#9bff8a'); w.snd('heal', nr); break; }
      case 'jump': { const p = this.pos(x.a, new V3()); FX.dust(w, p.x, p.z, 4); this.r[x.a].sqv += 4; w.snd('jump', 0.6 * nr); break; }
      case 'rejump': { const p = this.pos(x.t, new V3()); f.add(P.RING, p.x, p.y, p.z, 0, 0, 0, 0.6, 0.35, '#ffffff', 0, 2); this.r[x.t].sqv += 6; w.snd('spring', nr); break; }
      case 'land': { const p = this.pos(x.t, new V3()); FX.dust(w, p.x, p.z, 4); this.r[x.t].sqv -= 5; w.snd('land', 0.5 * nr); break; }
      case 'stomp': { const p = this.pos(x.a, new V3()); w.mk.add(K.SHOCK, p.x, 0.05, p.z, x.r + 0.4, '#ffe2a8', 0.4); w.mk.add(K.CRACK, p.x, 0.02, p.z, 1.1, '#000', 1.5); w.fx.smoke(p.x, 0.1, p.z, 9, '#e2d6c2', 0.9, 0.5, 0.7); this.r[x.a].sqv -= 8; w.shake(0.25 * nr); w.snd('stomp', nr); break; }
      case 'boom': if (x.id === 65) { let b = null, l = -1; for (const v of this.bul) if (v && v.ci != null && v.own === x.a) { if (Math.hypot(v.x - x.x, v.z - x.z) < 2 && v.t > l) { l = v.t; b = v; } } FX.hanabi(w, x.x, (this.ground ? this.ground(x.x, x.z) : 0) + 1.9, x.z, x.r, b ? b.ci : x.r > 2.2 ? 3 : 0, nr); if (x.r > 2.2) { w.num(x.x, 3.4, x.z, 'たまや〜！', 'lot'); this.freeze(0.05); } break; } FX.boom(w, x.x, 0, x.z, x.r, x.id === 35 ? '#8dff4a' : '#ff9a2e', nr); break;
      case 'burst': FX.boom(w, x.x, 0.5, x.z, x.r * 1.2, '#ff7a3a', 1); w.shake(0.5); this.freeze(0.08); break;
      case 'ding': { const p = this.pos(x.t, new V3()); w.num(p.x, p.y + 2.1, p.z, 'チン！', 'ding'); f.add(P.RING, p.x, p.y + 0.9, p.z, 0, 0, 0, 0.7, 0.4, '#ffb02e', 0, 1.2); w.snd('ding', nr); break; }
      case 'rebuild': { const p = this.pos(x.t, new V3()), rb = this.r[x.t], y = p.y + SOCK_Y[x.slot] * 0.95; for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU, h = rand(-0.5, 0.9); f.add(3, p.x + Math.cos(a) * 1.7, y + h, p.z + Math.sin(a) * 1.7, -Math.cos(a) * 6, -h * 3.4, -Math.sin(a) * 6, rand(0.1, 0.18), 0.27, ['#ff5548', '#3f8fe0', '#ffd84a', '#5fbf5a'][i & 3], 0, 0, rand(-8, 8)); } w.later(0.2, () => { rb.flash(x.slot, 1); rb.sqv += 6; f.flash(p.x, y, p.z, 1.1, '#fff2c0', 0.16); f.stars(p.x, y, p.z, 8, '#ffe14a', 4); w.snd('attach', nr); }); w.num(p.x, p.y + 2.1, p.z, '積み直し！', 'ding'); w.snd('blocks', nr); break; }
      case 'wind': { const p = this.pos(x.t, new V3()); w.num(p.x, p.y + 2.1, p.z, 'ゼンマイ全開！', 'lot'); f.add(P.RING, p.x, p.y + 0.9, p.z, 0, 0, 0, 0.9, 0.4, '#ffe14a', 0, 1.6); f.stars(p.x, p.y + 1, p.z, 8, '#ffd84a', 4); this.r[x.t].sqv += 5; w.snd('spring', nr); w.snd('ready', 0.7 * nr); break; }
      case 'unwind': { const p = this.pos(x.t, new V3()); w.num(p.x, p.y + 2.1, p.z, 'ゼンマイ切れ…', 'lot bad'); f.smoke(p.x, p.y + 1.2, p.z, 5, '#cfd8dd', 0.3, 0.3, 0.6, 1); w.snd('unwind', nr); break; }
      case 'jack': { f.flash(x.x, 1.1, x.z, 1.8, '#fff2c0', 0.18); f.flash(x.x, 0.8, x.z, 1.5, '#ff6fa3', 0.28); f.stars(x.x, 1.2, x.z, 12, '#ffe14a', 6); f.chips(x.x, 1, x.z, 26, ['#ff5548', '#ffe14a', '#3f8fe0', '#5fbf5a', '#ff9ad5'], 5, 8, 0.11, 1.5); w.mk.add(K.SHOCK, x.x, 0.05, x.z, x.r + 0.5, '#ffd0e8', 0.42); w.num(x.x, 2.7, x.z, 'ビヨ〜ン！', 'brk'); w.shake(0.4 * nr); w.snd('boing', nr); w.snd('boom', 0.5 * nr); break; }
      case 'regen': { const p = this.pos(x.t, new V3()); f.add(P.STAR, p.x + rand(-0.5, 0.5), p.y + rand(0.4, 1.4), p.z + rand(-0.5, 0.5), 0, 1.3, 0, 0.08, 0.7, '#9bff8a'); break; }
      case 'sleep': { const p = this.pos(x.t, new V3()); w.num(p.x, p.y + 2, p.z, 'Zzz…', 'zzz'); w.snd('sleep', nr); break; }
      case 'wake': { const p = this.pos(x.t, new V3()); w.num(p.x, p.y + 2.1, p.z, 'ジリリリ！', 'ding'); f.sparks(p.x, p.y + 1.6, p.z, 16, '#ff5548', 6, 5, 0.6, 0.12); w.snd('alarm', nr); break; }
      case 'shield': w.snd('shield', 0.6 * nr); break;
      // ---- 楽器の森 ----
      case 'parry': { // シンバルの盾：当たる直前に出した
        const rb = this.r[x.t], p = this.pos(x.t, new V3()), d = rb.root.rotation.y, sx = Math.sin(d), sz = Math.cos(d), cx = p.x + sx * 0.9, cy = p.y + 0.85, cz = p.z + sz * 0.9; if (rb.slots[4]) rb.slots[4].clap = 1; f.flash(cx, cy, cz, 1.7, '#fff6c8', 0.2); f.flash(cx, cy, cz, 1.2, '#ffd84d', 0.32);
        for (let i = 0; i < 3; i++) f.add(P.RING, cx, cy, cz, 0, 0, 0, 0.5 + i * 0.25, 0.3 + i * 0.07, i % 2 ? '#ffffff' : '#ffe14a', 0, 2.6, 0, i * 0.05); f.sparks(cx, cy, cz, 22, '#ffe08a', 10, 5, 0.5, 0.13, sx * 4, sz * 4); f.notes(cx, cy, cz, 5, NOTEC, 2.4, 0.24); w.mk.add(K.SHOCK, p.x, p.y + 0.05, p.z, 2.8, '#ffe89a', 0.4); w.num(p.x, p.y + 2.1, p.z, 'シャーン！', 'lot'); rb.flash(4, 1); rb.sqv += 4; w.shake(0.3 * nr); w.snd('cymbal', nr); this.freeze(0.07); break;
      }
      case 'drum': { // たいこの胴体：なぐられると鳴る
        const rb = this.r[x.t], p = this.pos(x.t, new V3()); if (rb.slots[1]) rb.slots[1].beat = 1; for (let i = 0; i < 2; i++) w.mk.add(K.SHOCK, p.x, p.y + 0.06 + i * 0.3, p.z, x.r + 0.3, i ? '#ffffff' : '#ffb45a', 0.4 + i * 0.06, { delay: i * 0.06, a: i ? 0.5 : 0.95 }); f.flash(p.x, p.y + 0.85, p.z, 1.5, '#fff0c0', 0.16); FX.dust(w, p.x, p.z, 8); f.notes(p.x, p.y + 1, p.z, 4, ['#ff9a5a', '#ffd84d'], 2.4, 0.22); w.num(p.x, p.y + 2.1, p.z, 'ドーン！', 'brk'); rb.sqv += 6; w.shake(0.35 * nr); w.snd('taiko', nr); break;
      }
      case 'rally': { const p = this.pos(x.a, new V3()); w.num(p.x, p.y + 2, p.z, ['タン', 'タタン', 'タタタン！'][x.lv - 1], 'ding'); f.notes(p.x, p.y + 1.3, p.z, x.lv + 1, NOTEC, 1.2, 0.2); w.snd('castan', nr, { k: x.lv }); break; }
      case 'amp': { const p = this.pos(x.a, new V3()); w.num(p.x, p.y + 2, p.z, x.i >= 3 ? '音量 MAX！' : '音量 ' + x.i, x.i >= 3 ? 'lot' : 'ding'); f.notes(p.x, p.y + 1.2, p.z, x.i, ['#8fe8ff', '#ffe98a'], 1.6, 0.2); w.snd('amp', nr, { k: x.i - 1 }); break; }
      case 'volt': { // エレキギターの斧：電気の一撃
        const p = this.pos(x.a, new V3()); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + rand(-0.2, 0.2); this.bolt(p.x, p.y + 1, p.z, p.x + Math.sin(a) * x.r, p.y + rand(0.1, 1.3), p.z + Math.cos(a) * x.r, i % 3 ? '#9be8ff' : '#ffe98a'); } w.mk.add(K.SHOCK, p.x, p.y + 0.06, p.z, x.r + 0.3, '#8fe8ff', 0.42); w.mk.add(K.SHOCK, p.x, p.y + 0.5, p.z, x.r, '#ffe98a', 0.36, { delay: 0.05, a: 0.6 }); w.mk.add(K.CRACK, p.x, p.y + 0.02, p.z, 1.4, '#000', 1.6);
        f.flash(p.x, p.y + 1, p.z, 2.1, '#dff8ff', 0.2); f.notes(p.x, p.y + 1.2, p.z, 6, ['#8fe8ff', '#ffe98a'], 3, 0.26); w.num(p.x, p.y + 2.1, p.z, '大音量！', 'lot'); w.shake(0.4 * nr); w.snd('guitar', nr, { k: 1 }); w.snd('shock', 0.8 * nr); break;
      }
      case 'keys': w.snd('bkey', nr, { n: -5 }); w.shake(0.12 * nr); break;
      case 'key': { // 床の鍵盤が、1列ふき上がった
        const last = x.i === PARTS[x.id].sp.rows - 1, gy = this.ground ? this.ground(x.x, x.z) : 0; f.flash(x.x, gy + 0.5, x.z, last ? 2 : 1.2, '#e6d4ff', 0.18); for (let i = 0; i < (last ? 18 : 10); i++) f.add(P.SPARK, x.x + rand(-1.3, 1.3), gy + 0.1, x.z + rand(-1.3, 1.3), 0, rand(5, last ? 14 : 10), 0, 0.14, rand(0.25, 0.45), i % 2 ? '#ffffff' : '#c79bff', 6);
        f.notes(x.x, gy + 0.6, x.z, last ? 7 : 3, NOTEC, last ? 3 : 1.6, 0.26); if (last) { w.mk.add(K.SHOCK, x.x, 0.05 + gy, x.z, 3.2, '#d9b8ff', 0.4); w.shake(0.35 * nr); w.snd('slam', 0.6 * nr); } else w.shake(0.1 * nr); w.snd('piano', nr, { n: [0, 4, 7, 12, 16][x.i] }); break;
      }
      case 'organ': { // パイプオルガン：音波が前へ広がる
        const p = this.pos(x.a, new V3()), y = this.r[x.a].root.rotation.y, sx = Math.sin(y), sz = Math.cos(y), h = PARTS[x.id].ang * DG; w.mk.add(K.FAN, p.x, p.y + 0.045, p.z, x.r, '#b79aff', 0.32, { yaw: y, half: h, a: 0.45, fade: true }); for (let i = 0; i < 3; i++) f.add(P.RING, p.x + sx * 0.8, p.y + 1, p.z + sz * 0.8, sx * x.r * 3.3, 0, sz * x.r * 3.3, 0.3, 0.42, ['#ffe9a8', '#c79bff', '#ffffff'][i], 0, 2.2 + x.r * 0.35, 0, i * 0.05);
        for (let i = 0; i < 3; i++) { const a = y + rand(-h, h) * 0.8, l = rand(1.5, x.r * 0.9); f.notes(p.x + Math.sin(a) * l, p.y + rand(0.4, 1.2), p.z + Math.cos(a) * l, 1, NOTEC, 0.6, 0.22); } w.shake(0.05 * nr); w.snd('organ', nr, { n: [0, 5, 7, 12][x.i % 4] }); break;
      }
      case 'xylo': { // 木琴の広場：光った板が鳴った
        const R0 = this.arena ? this.arena.cur : 9, h = (this.arena ? this.arena.R : 9) / 8, bx = (x.i * 2 + 1) * h - h * 8, L = Math.sqrt(Math.max(0, R0 * R0 - Math.max(0, Math.abs(bx) - h) ** 2)); if (L < 0.5) break; w.mk.add(K.PLATE, bx, 0.045, 0, L, XC[x.i], 0.38, { w: h - 0.05, half: R0, rev: true, fade: true });
        for (let i = 0; i < 7; i++) { const z = rand(-L, L) * 0.85; f.notes(bx + rand(-h, h) * 0.6, 0.2, z, 1, [XC[x.i], '#ffffff'], 0.5, 0.2); f.add(P.SPARK, bx + rand(-h, h) * 0.7, 0.1, rand(-L, L) * 0.85, 0, rand(4, 8), 0, 0.12, 0.3, XC[x.i], 6); } w.snd('xylo', 0.6, { n: [0, 2, 4, 5, 7, 9, 11, 12][x.i] }); break;
      }
      // ---- 和風の庭 ----
      case 'stilt': { const p = this.pos(x.t, new V3()), t = w.time; if (t - (this.stT || -9) < 0.7) break; this.stT = t; w.num(p.x, p.y + 2.1, p.z, 'ひょい！', 'ding'); f.add(P.RING, p.x, p.y - 0.3, p.z, 0, 0, 0, 0.7, 0.3, '#c8f0a0', 0, 1.8); w.snd('geta', 0.8 * nr); break; }
      case 'daruma': { const p = this.pos(x.t, new V3()), rb = this.r[x.t], v = rb.slots[1]; if (v) { v.rv = (v.rv || 0) + 9; v.rt = 0.3; } if (w.time - (rb.dm || -9) < 1.2) break; rb.dm = w.time; w.num(p.x, p.y + 2.1, p.z, 'おきあがり！', 'ding'); f.stars(p.x, p.y + 0.6, p.z, 5, '#ff8a6a', 2.4); w.snd('spring', 0.5 * nr); break; }
      case 'glide': { const p = this.pos(x.t, new V3()); f.add(P.RING, p.x, p.y + 1.9, p.z, 0, 0, 0, 1.2, 0.3, '#fff2dc', 0, 1.6); f.smoke(p.x, p.y + 1.6, p.z, 4, '#ffffff', 0.5, 0.3, 0.4); this.r[x.t].sqv += 4; w.snd('kasa', nr); break; }
      case 'zip': { const p = this.pos(x.t, new V3()), q = this.r[x.a]; f.flash(p.x, p.y + 0.9, p.z, 0.9, '#fff0a0', 0.16); f.add(P.RING, p.x, p.y + 0.9, p.z, 0, 0, 0, 0.5, 0.26, '#ffd84d', 0, 2.4); f.stars(p.x, p.y + 1, p.z, 4, '#ffe14a', 3); q.sqv += 5; w.snd('zip', nr, { k: 1 }); break; }
      case 'flip': { // 畳返し：床から畳がはね上がる
        const y = (x.dir / TURN) * TAU, c = Math.cos(y), s = Math.sin(y), g = this.ground ? this.ground(x.x, x.z) : 0; f.flash(x.x, g + 0.6, x.z, 1.5, '#fff6d0', 0.16); for (let k = 0; k < 16; k++) { const l = rand(-1.3, 1.3); f.add(P.SMOKE, x.x + c * l, g + 0.1, x.z - s * l, s * rand(-1, 2.5), rand(1, 4.5), c * rand(-1, 2.5), rand(0.25, 0.45), rand(0.4, 0.75), k % 3 ? '#d9cf9a' : '#f4ecd0', 2, 1, rand(-1, 1)); } f.chips(x.x, g + 0.3, x.z, 14, ['#b8c46a', '#8fa04a', '#e8dfb0'], 3.5, 5, 0.1, 0.9); w.mk.add(K.CRACK, x.x, g + 0.02, x.z, 1.5, '#000', 1.8); w.shake(0.3 * nr); w.snd('tatami', nr); break;
      }
      case 'thud': { const v = this.bul.find((b) => b && b.k === BK.TATAMI && b.own === x.a); if (v) v.jolt = 1; f.chips(x.x, x.y, x.z, 5, ['#b8c46a', '#8fa04a', '#e8dfb0'], 2.4, 2.6, 0.07, 0.7); f.smoke(x.x, x.y, x.z, 2, '#e6dcae', 0.2, 0.3, 0.45); w.snd('mat', 0.8 * nr); break; }
      case 'wallbreak': { const c = Math.cos((x.dir / TURN) * TAU), s = Math.sin((x.dir / TURN) * TAU); for (let k = 0; k < 4; k++) { const l = rand(-1, 1); f.chips(x.x + c * l, 0.7, x.z - s * l, 7, ['#b8c46a', '#8fa04a', '#e8dfb0', '#24604a'], 4.5, 6, 0.14, 1.2); } f.smoke(x.x, 0.6, x.z, 9, '#e6dcae', 0.8, 0.55, 0.7); w.shake(0.3); w.snd('break', 0.8); w.snd('tatami', 1); break; }
      case 'rust': { // 妖刀・錆丸：当てるほど、さびが落ちる
        const s = this.slotOf(x.a, 67), p = s >= 0 ? this.r[x.a].tipAt(s, 0.7, new V3()) : this.pos(x.a, new V3()); if (x.down) { f.smoke(p.x, p.y, p.z, 3, '#8a5a3a', 0.2, 0.25, 0.5); w.snd('rust', 0.6 * nr, { k: 0 }); break; } f.chips(p.x, p.y, p.z, 9, ['#8a4a2c', '#b5673a', '#5f3a28'], 3.2, 3.6, 0.08, 0.8); if (x.i < 5) { w.snd('rust', nr, { k: x.i }); break; }
        f.flash(p.x, p.y, p.z, 1.6, '#e6d0ff', 0.24); f.add(P.RING, p.x, p.y, p.z, 0, 0, 0, 0.6, 0.4, '#c79bff', 0, 3); f.stars(p.x, p.y, p.z, 9, '#e8dcff', 4); w.num(p.x, p.y + 1.3, p.z, '名刀・錆丸！', 'lot'); this.r[x.a].sqv += 4; w.snd('meito', nr); break;
      }
      case 'water': { const p = this.pos(x.t, new V3()); for (let k = 0; k < 4 + x.i * 2; k++) f.add(P.DROP, p.x + rand(-0.3, 0.3), p.y + 1.9, p.z + rand(-0.3, 0.3), rand(-1.4, 1.4), rand(1.6, 3.4), rand(-1.4, 1.4), 0.08, 0.6, '#8fdcff', 9); if (x.i >= 3) { w.num(p.x, p.y + 2.3, p.z, '水が いっぱい！', 'lot'); f.add(P.RING, p.x, p.y + 1.7, p.z, 0, 0, 0, 0.7, 0.4, '#8fdcff', 0, 1.8); } w.snd('drip', nr, { k: x.i }); break; }
      case 'chime': w.snd('furin', 0.9); break;
      case 'blow': w.snd('gale', 0.9); break;
      case 'reflect': { const p = this.pos(x.t, new V3()); f.flash(p.x, p.y + 0.9, p.z, 1.1, '#bff0ff', 0.2); w.snd('guard', nr); break; }
      case 'fence': case 'fencebreak': { f.sparks(x.x, 0.6, x.z, 8, '#ffd35a', 5, 3, 0.35, 0.09); this.arena && this.arena.hitFence(x.i, x.left / 2); w.snd('fence', clamp(x.left / 2, 0.3, 1) * nr); w.shake(0.1 * nr); break; }
      default: if (this.hooks.other) this.hooks.other(x);
    }
  }
  freeze(s) { this.hold = Math.max(this.hold, s); }
  bolt(x0, y0, z0, x1, y1, z1, col) { let px = x0, py = y0, pz = z0; const n = 6; for (let i = 1; i <= n; i++) { const k = i / n, x = mix(x0, x1, k) + rand(-0.22, 0.22), y = mix(y0, y1, k) + rand(-0.2, 0.2), z = mix(z0, z1, k) + rand(-0.22, 0.22), dx = x - px, dy = y - py, dz = z - pz; for (let j = 0; j < 2; j++) this.w.fx.add(P.SPARK, px + dx * (0.25 + j * 0.5), py + dy * (0.25 + j * 0.5), pz + dz * (0.25 + j * 0.5), dx * 7, dy * 7, dz * 7, 0.13, rand(0.12, 0.26), col, 0, 0, 0, k * 0.05); px = x; py = y; pz = z; } }
  gust(i, reach, ang) { const p = this.pos(i, new V3()), d = (this.S[ent(i) + E.DIR] / TURN) * TAU, f = this.w.fx, h = (ang * PI) / 180; for (let k = 0; k < 30; k++) { const a = d + rand(-h, h) * 0.8, v = rand(0.7, 1.2) * reach * 3.4; f.add(k % 4 ? P.SPARK : P.SMOKE, p.x + Math.sin(a) * 0.9, p.y + rand(0.2, 1.5), p.z + Math.cos(a) * 0.9, Math.sin(a) * v, rand(-0.5, 0.8), Math.cos(a) * v, k % 4 ? 0.16 : 0.32, rand(0.25, 0.5), k % 4 ? '#f2fbff' : '#cfe6f2', 0, k % 4 ? 0 : 1, 2, Math.random() * 0.1); } for (let k = 0; k < 3; k++) this.w.mk.add(K.SWEEP, p.x, 0.5 + k * 0.45, p.z, reach + 0.5, '#dff4ff', 0.34, { yaw: d, half: h, delay: k * 0.04, a: 0.55 }); }
  muzzle(x) { const w = this.w, f = w.fx, i = x.a, rb = this.r[i]; if (!rb) return; const d = (this.S[ent(i) + E.DIR] / TURN) * TAU, slot = this.slotOf(i, x.id), p = slot >= 0 ? rb.tipAt(slot, slot === 4 ? 0.2 : 0.8, new V3()) : this.pos(i, new V3()), k = PARTS[x.id].type; if (x.id === 65) { rb.hn = x.i; const c = HANA[x.i][0]; f.flash(p.x, p.y + 0.2, p.z, 0.8, '#fff2c8', 0.12); f.flash(p.x, p.y + 0.2, p.z, 0.7, c, 0.22); f.smoke(p.x, p.y + 0.2, p.z, 5, '#efe8dc', 0.2, 0.35, 0.6, 1); for (let j = 0; j < 9; j++) f.add(P.SPARK, p.x, p.y + 0.2, p.z, Math.sin(d) * rand(1, 4) + rand(-1, 1), rand(4, 9), Math.cos(d) * rand(1, 4) + rand(-1, 1), 0.12, rand(0.2, 0.4), j % 2 ? c : '#ffe9a0', 8); rb.kick(-Math.sin(d), -Math.cos(d), 6); w.shake(0.08 * this.near(i)); w.snd('hyu', this.near(i), { n: [4, 0, -4, -8][x.i] }); return; } f.flash(p.x, p.y, p.z, k === 'shot' && x.id === 118 ? 1.5 : 0.5, '#fff2c8', 0.1); if (x.id === 118) { f.smoke(p.x, p.y, p.z, 10, '#ffffff', 0.4, 0.6, 0.8, 0.8); f.sparks(p.x, p.y, p.z, 16, '#9fe8ff', 6, 3, 0.4, 0.12, Math.sin(d) * 10, Math.cos(d) * 10); w.shake(0.3); w.snd('cannon', this.near(i)); rb.kick(-Math.sin(d), -Math.cos(d), 9); } else { f.smoke(p.x, p.y, p.z, 2, '#fff', 0.1, 0.25, 0.4); w.snd(x.id === 53 ? 'toot' : k === 'boomer' ? 'throw' : k === 'lob' ? 'toss' : 'pop', this.near(i)); if (x.id === 53) { f.flash(p.x, p.y, p.z, 0.95, '#ffe9a8', 0.14); f.add(P.RING, p.x, p.y, p.z, Math.sin(d) * 3, 0, Math.cos(d) * 3, 0.36, 0.3, '#ffd84d', 0, 1.8); f.notes(p.x, p.y, p.z, 3, NOTEC, 1.4, 0.2); } rb.kick(-Math.sin(d), -Math.cos(d), 3); } }
  slotOf(i, id) { for (let s = 0; s < 6; s++) { const k = this.S[ent(i) + E.SL + s]; if (k >= 0 && this.M.inst[k].id === id) return s; } return -1; }
  beam(i, d) { const g = grp(this.w.deck), m = new THREE.Mesh(beamGeo, BEAM_MAT()), m2 = new THREE.Mesh(beamGeo, BEAM_MAT()); m2.material.uniforms.col.value.set('#ffb02e').convertLinearToSRGB(); g.add(m, m2); g.renderOrder = 12; const D0 = (d.f[1] + 8) / 60; return { t: 0, d: D0, go: (q, dt) => { const rb = this.r[i], p = rb.at(0, _v2), y = rb.root.rotation.y; g.position.set(p.x, p.y + 0.22, p.z); g.rotation.set(0.05, y, 0); const k = q.t / D0, a = Math.min(1, k * 9) * Math.min(1, (1 - k) * 3), L = (d.reach + 0.5) * Math.min(1, k * 7); m.scale.set(0.2 * a, 0.2 * a, L); m2.scale.set(0.46 * a, 0.46 * a, L); m.material.uniforms.a.value = a; m2.material.uniforms.a.value = a * 0.6; const f = this.w.fx, c = Math.sin(y), s = Math.cos(y); for (let j = 0; j < 3; j++) { const l = Math.random() * L; f.add(P.SMOKE, g.position.x + c * l, g.position.y + rand(-0.2, 0.2), g.position.z + s * l, c * 4 + rand(-1, 1), rand(0.6, 2), s * 4 + rand(-1, 1), rand(0.14, 0.3), 0.5, '#fff6df', 0, 1.6, 1); } if (Math.random() < 0.6) f.add(P.STAR, g.position.x + c * L, g.position.y, g.position.z + s * L, rand(-3, 3), rand(0, 4), rand(-3, 3), 0.13, 0.5, '#ffe9a0', 6); }, end: () => { m.material.dispose(); m2.material.dispose(); g.removeFromParent(); } }; }
  chainFx(i, t, kind, dur) { // フックのくさり / 磁石のわっか
    if (kind === 'hook') { const R0 = this.rope('fx_hook', null); return { t: 0, d: dur, go: (q) => { const rb = this.r[i], a = rb.at(4, new V3()); a.y += 0.7; const b = new V3(), y = rb.root.rotation.y, k = q.t / dur, r = k < 0.35 ? k / 0.35 : 1 - Math.max(0, (k - 0.5) / 0.5) * 0.85; if (t >= 0) this.pos(t, b); else b.set(a.x + Math.sin(y) * 8, 0, a.z + Math.cos(y) * 8); b.y += 0.95; b.lerpVectors(a, b, r); R0.set(a, b, y); }, end: R0.end }; }
    if (kind === 'tama') { // けん玉の鎖鎌：玉がまっすぐのびる。当たると、くさりが縮んで自分が飛んでいく
      const R0 = this.rope('fx_tama', this.r[i].mats2), act = this.r[i].v.act, b = new V3(), a = new V3(), c = new V3(); return { t: 0, d: 1.2, n: 0, go: (q, dt) => { const S = this.S, e = ent(i), ik = act ? S[e + E.SL + act - 1] : -1, D = ik >= 0 ? this.M.inst[ik].def : null, cm = S[e + E.CMB]; if (S[e + E.ACT] !== act || !D || D.type !== 'zip' || cm >= 30) { q.t = 9; return; }
        const [s, a0] = D.f, n = S[e + E.AF] - s, rb = this.r[i], y = rb.root.rotation.y; rb.tipAt(act - 1, 0.8, a); if (cm > 0) { this.pos(cm - 1, b); b.y += 0.95; } else { const l = (n < a0 ? clamp((n + 1.5) / a0, 0, 1) : Math.max(0, 1 - (n - a0) / 12)) * (D.reach + 0.4); if (n > a0 + 12) { q.t = 9; return; } b.set(a.x + Math.sin(y) * l, mix(a.y, 1, 0.4) + Math.sin(clamp(n / a0, 0, 1) * PI) * 0.15, a.z + Math.cos(y) * l); }
        c.lerpVectors(c, b, cm > 0 && q.n ? Math.min(1, dt * 40) : 1); q.n = 1; R0.set(a, cm > 0 ? c : b, y, cm > 0 ? 0 : 0.02); if (Math.random() < 0.7) this.w.fx.add(P.SPARK, b.x, b.y, b.z, rand(-1, 1), rand(-1, 1), rand(-1, 1), 0.1, 0.22, '#ffe9a0'); }, end: R0.end };
    }
    return { t: 0, d: dur, n: 0, go: (q) => { const rb = this.r[i], a = rb.tipAt(rb.v.act === 4 ? 3 : 2, 1, new V3()), y = rb.root.rotation.y, f = this.w.fx; if (++q.n % 2) return; const b = new V3(); if (t >= 0) { this.pos(t, b); b.y += 0.95; } else b.set(a.x + Math.sin(y) * 6, a.y, a.z + Math.cos(y) * 6); const k = rand(0.35, 1); _v.lerpVectors(a, b, k); f.add(P.RING, _v.x, _v.y, _v.z, (a.x - b.x) * 2.4, (a.y - b.y) * 2.4, (a.z - b.z) * 2.4, 0.42 * k + 0.12, 0.3, q.n % 4 ? '#ff5c6a' : '#7fb8ff', 0, -0.5); f.add(P.SPARK, b.x + rand(-0.3, 0.3), b.y + rand(-0.4, 0.4), b.z + rand(-0.3, 0.3), (a.x - b.x) * 3, (a.y - b.y) * 3, (a.z - b.z) * 3, 0.13, 0.3, '#ffffff'); }, end: () => {} };
  }
  rope(key, mats) { // くさりと、その先に付く物。set(手もと, 先, 向き, たるみ)
    linkGeo = linkGeo || new THREE.TorusGeometry(0.075, 0.022, 5, 10); linkMat = linkMat || new THREE.MeshStandardMaterial({ color: '#8b949c', roughness: 0.45, metalness: 0.6 }); const N = 22, m = new THREE.InstancedMesh(linkGeo, linkMat, N), o = cloneModel(key, false, mats || { m: G.sceneMatte, g: G.sceneGlow }); m.castShadow = true; m.frustumCulled = false; this.w.deck.add(m); if (o) this.w.deck.add(o);
    return { set: (a, b, y, sag = 0.03) => { const L = b.distanceTo(a), n = Math.min(N, Math.ceil(L / 0.12)); _q.setFromUnitVectors(_n.set(1, 0, 0), _v2.subVectors(b, a).normalize()); for (let j = 0; j < N; j++) { const h = j / Math.max(1, n - 1); if (j >= n) _m.makeScale(0, 0, 0); else { _v.lerpVectors(a, b, h); _v.y -= Math.sin(h * PI) * L * sag; _m.compose(_v, new THREE.Quaternion().copy(_q).multiply(new THREE.Quaternion().setFromAxisAngle(_n.set(1, 0, 0), j % 2 ? PI / 2 : 0)), _v2.set(1.5, 1, 1)); } m.setMatrixAt(j, _m); } m.instanceMatrix.needsUpdate = true; if (o) { o.position.copy(b); o.rotation.y = y; } }, end: () => { m.removeFromParent(); m.dispose(); o && o.removeFromParent(); } };
  }
  // ---------- 技の見た目 ----------
  startAct(i, act, d) {
    const w = this.w, rb = this.r[i], nr = this.near(i), p = this.pos(i, new V3()), inst = this.instOf(i, act), T = d.type; const ult = inst && gaugeOf(inst) > 0;
    if (ult) { w.fx.flash(p.x, p.y + 1.6, p.z, 1.8, '#ffffff', 0.22); w.fx.add(P.RING, p.x, p.y + 1, p.z, 0, 0, 0, 2.2, 0.36, '#ffe14a', 0, -0.8); for (let k = 0; k < 16; k++) { const a = Math.random() * TAU; w.fx.add(P.SPARK, p.x + Math.cos(a) * 1.8, p.y + rand(0, 2.2), p.z + Math.sin(a) * 1.8, -Math.cos(a) * 6, rand(0, 1), -Math.sin(a) * 6, 0.13, 0.32, '#ffe9a0'); } w.snd('ult', nr); this.hooks.ult && this.hooks.ult(i, inst); this.zoom = Math.max(this.zoom || 0, nr > 0.9 ? 0.45 : 0.2); }
    else if (T === 'charge') { w.snd('fuse', nr); } else if (T === 'wind') w.snd('ratchet', nr); else if (d.sp && d.sp.volt && this.S[ent(i) + E.CMB] === 1) w.snd('amp', nr, { k: 2 }); else if (d.f && d.f[0] >= 14) w.snd('windup', 0.5 * nr); else if (T === 'dash') w.snd('dash', 0.7 * nr);
  }
  hitAct(i, act, d, cmb) { // 打つ瞬間
    const w = this.w, f = w.fx, rb = this.r[i], nr = this.near(i), p = this.pos(i, new V3()), y = (this.S[ent(i) + E.DIR] / TURN) * TAU, sx = Math.sin(y), sz = Math.cos(y), slot = act - 1, h = (d.ang * PI) / 180, T = d.type, r = d.reach + 0.5, inst = this.instOf(i, act), p7 = inst && inst.p7, col = d.rar ? RC[d.rar] : '#ffffff';
    if (d.sp && d.sp.rally) w.snd('castan', 0.6 * nr, { k: 0 }); else if (d.sp && d.sp.volt && cmb !== 1) { w.snd('guitar', 0.75 * nr); f.notes(p.x + sx, p.y + 1, p.z + sz, 2, NOTEC, 1.6, 0.2); }
    if (T === 'heavy' && d.sp.ext) { const y0 = p.y + 1.0, side = act === 4 ? 0.5 : -0.5; for (let k = 0; k < 12; k++) { const l = rand(0.6, r); f.add(P.SPARK, p.x + sx * l + sz * side * 0.8, y0 + rand(-0.16, 0.16), p.z + sz * l - sx * side * 0.8, sx * 9, 0, sz * 9, 0.14, 0.17, k % 2 ? '#ffffff' : '#ff8a7a'); } w.later(0.04, () => { f.add(P.RING, p.x + sx * r, y0, p.z + sz * r, sx * 2, 0, sz * 2, 0.32, 0.2, '#ffffff', 0, 1.8); f.flash(p.x + sx * r, y0, p.z + sz * r, 0.6, col, 0.12); }); w.snd('spring', nr); w.snd('swing2', nr); }
    else if (T === 'combo') { if (d.ang >= 70 || cmb === 2) w.mk.add(K.SWEEP, p.x, p.y + (cmb === 2 ? 0.55 : 0.95), p.z, r + 0.35, col, 0.17, { yaw: y, half: Math.min(h, 1.5) * (act === 4 ? 1 : -1) }); else { const t = rb.tipAt(slot, 0.9, new V3()); for (let k = 0; k < 5; k++) f.add(P.SPARK, t.x - sx * 0.3, t.y + rand(-0.16, 0.16), t.z - sz * 0.3, sx * 7 + rand(-1, 1), rand(-0.6, 0.6), sz * 7 + rand(-1, 1), 0.11, 0.14, '#ffffff'); f.add(P.RING, t.x, t.y, t.z, sx * 2, 0, sz * 2, 0.16, 0.14, '#ffffff', 0, 1.4); } if (cmb === 2) { f.flash(p.x + sx * r, p.y + 1, p.z + sz * r, 0.55, col, 0.12); if (p7) w.mk.add(K.SHOCK, p.x + sx, 0.05, p.z + sz, 2.2, '#ffd84d', 0.35); } w.snd(cmb === 2 ? 'swing2' : 'swing1', 0.6 * nr); }
    else if (T === 'heavy') { const wide = d.ang >= 60; w.mk.add(K.SWEEP, p.x, p.y + 0.85, p.z, r + 0.45, col, 0.24, { yaw: y, half: h * (act === 4 ? 1 : -1) }); w.mk.add(K.SWEEP, p.x, p.y + 0.5, p.z, r + 0.2, '#ffffff', 0.2, { yaw: y, half: h * (act === 4 ? 1 : -1), a: 0.5 }); if (!wide || p7) { w.mk.add(K.SHOCK, p.x + sx * (r - 0.3), 0.05, p.z + sz * (r - 0.3), 1.2, '#ffe2a8', 0.32); w.mk.add(K.CRACK, p.x + sx * (r - 0.3), 0.02, p.z + sz * (r - 0.3), p7 ? 1.5 : 0.8, '#000', 1.6); FX.dust(w, p.x + sx * r, p.z + sz * r, 5); } if (d.sp.rust) { const rs = this.S[ent(i) + E.D4]; w.snd('katana', nr, { k: rs >= 5 ? 1 : 0 }); if (rs >= 5) for (let k = 0; k < 14; k++) { const a = y + rand(-h, h), l = rand(0.7, r + 0.3); f.add(P.SPARK, p.x + Math.sin(a) * l, p.y + rand(0.6, 1.1), p.z + Math.cos(a) * l, Math.cos(a) * 5 * (act === 4 ? 1 : -1), rand(0, 1.5), -Math.sin(a) * 5 * (act === 4 ? 1 : -1), 0.13, 0.26, k % 2 ? '#e6d4ff' : '#b98aff'); } } else w.snd('swing3', nr); w.shake(0.08 * nr); }
    else if (T === 'gust') { this.gust(i, d.reach + 0.5, d.ang); w.snd('wind', nr); } else if (T === 'drill') w.snd('drill', nr); else if (T === 'magnet') { this.temp.push(this.chainFx(i, this.S[ent(i) + E.TGT], 'magnet', 0.34)); w.snd('magnet', nr); } else if (T === 'hook') { this.temp.push(this.chainFx(i, this.S[ent(i) + E.TGT], 'hook', 0.42)); w.snd('chain', nr); }
    else if (T === 'zip') { this.temp.push(this.chainFx(i, -1, 'tama', 1.2)); w.snd('zip', nr, { k: 0 }); } else if (T === 'hanabi') return; // 光と音は、1発ごとの muzzle で出す
    else if (T === 'headbutt' && d.sp.water) { // ししおどしの頭：カコーン。たまった水で、大きくなる
      const l = clamp(cmb, 0, 3); for (let k = 0; k < 14 + l * 10; k++) { const a = y + rand(-0.9, 0.9), v = rand(3, 7 + l * 2); f.add(k % 4 ? P.DROP : P.SPARK, p.x + sx * 0.7 + rand(-0.3, 0.3), p.y + rand(1.2, 1.9), p.z + sz * 0.7 + rand(-0.3, 0.3), Math.sin(a) * v, rand(1, 5), Math.cos(a) * v, rand(0.08, 0.15), rand(0.4, 0.8), k % 3 ? '#8fdcff' : '#e6faff', 11); } for (let k = 0; k <= l; k++) w.mk.add(K.SHOCK, p.x + sx, p.y + 0.05 + k * 0.2, p.z + sz, r + 0.6 + k * 0.45, k % 2 ? '#ffffff' : '#8fdcff', 0.36 + k * 0.06, { delay: k * 0.05, a: k ? 0.6 : 0.95 }); w.mk.add(K.SWEEP, p.x + sx, p.y + 1.1, p.z + sz, r + 0.9, '#c8f0ff', 0.24, { yaw: y, half: h }); f.flash(p.x + sx, p.y + 1.3, p.z + sz, 1.1 + l * 0.35, '#e6faff', 0.18); w.num(p.x + sx, p.y + 2.3, p.z + sz, l >= 3 ? 'カコーーン!!' : 'カコーン！', l >= 3 ? 'lot' : 'brk'); w.snd('kakon', nr, { k: l }); w.shake((0.15 + l * 0.1) * nr);
    }
    else if (T === 'headbutt') { for (let k = 0; k < 14; k++) f.add(P.SPARK, p.x + rand(-0.4, 0.4), p.y + rand(0.8, 1.7), p.z + rand(-0.4, 0.4), sx * rand(8, 15), rand(-0.5, 0.5), sz * rand(8, 15), 0.15, 0.24, k % 2 ? '#ffe14a' : '#ffffff'); w.mk.add(K.SWEEP, p.x + sx, p.y + 1.1, p.z + sz, r + 0.9, '#ffd84d', 0.24, { yaw: y, half: h }); w.snd('swing3', nr); w.shake(0.15 * nr); }
    else if (T === 'tackle') { f.sparks(p.x + sx * 0.6, p.y + 0.8, p.z + sz * 0.6, 5, '#ffffff', 3, 1, 0.2, 0.08, sx * 6, sz * 6); w.snd('swing2', nr); } else if (T === 'charge') { w.snd('rocket', nr); f.flash(p.x - sx, p.y + 0.9, p.z - sz, 1.6, '#ffb02e', 0.2); w.shake(0.3 * nr); } else if (T === 'roll') w.snd('roll', nr); else if (T === 'dash' && d.sp.tall) { w.snd('geta', nr); f.smoke(p.x, p.y + 0.1, p.z, 5, '#e2d6c2', 0.5, 0.35, 0.5); } else if (T === 'dash' && d.sp.back) { this.temp.push(this.bellows(i, p)); w.snd('bellows', nr); }
  }
  bellows(i, p0) { // アコーディオンの足：もとの場所とつながった、じゃばら
    const o = grp(this.w.deck, p0.x, p0.y, p0.z), c = cloneModel('fx_bellows', false, this.r[i].mats2), n = c ? nodesOf(c) : {}; if (c) o.add(c); o.visible = false; return { t: 0, d: 1, go: (q) => { const p = this.pos(i, _v2), x = p.x - p0.x, z = p.z - p0.z, l = Math.hypot(x, z); o.visible = l > 0.3; if (l > 0.12) o.rotation.y = Math.atan2(x, z); if (n.bel) n.bel.scale.z = Math.max(0.05, l); if (this.S[ent(i) + E.ACT] !== 6 || this.S[ent(i) + E.SL + 5] < 0) q.t = 9; }, end: () => o.removeFromParent() };
  }
  contAct(i, act, d, on, dt) { // 技の間ずっと
    const f = this.w.fx, p = this.pos(i, new V3()), y = this.r[i].root.rotation.y, sx = Math.sin(y), sz = Math.cos(y), T = d.type; if (!on) return;
    if (T === 'zip') { if (this.S[ent(i) + E.CMB] > 0) for (let k = 0; k < 2; k++) f.add(P.SPARK, p.x + rand(-0.4, 0.4), p.y + rand(0.3, 1.5), p.z + rand(-0.4, 0.4), -sx * 9, 0, -sz * 9, 0.14, 0.2, k ? '#ffffff' : '#ffd84d'); return; } if (T === 'dash') { FX.dust(this.w, p.x - sx * 0.3, p.z - sz * 0.3, 1); if (d.sp.tall) { const n = ((this.w.time * 60) | 0) % 9; if (n < 1) { this.w.mk.add(K.SHOCK, p.x, 0.04, p.z, 0.8, '#e8dcc0', 0.26, { a: 0.5 }); this.w.snd('geta', 0.5 * this.near(i), { n: 3 }); } } if (d.id === 42 && ((this.w.time * 60) | 0) % 5 < 1) this.w.mk.add(K.SWEEP, p.x, p.y + 0.35, p.z, 1.3, '#ffe14a', 0.2, { yaw: this.w.time * 21, half: 1.7, a: 0.8 }); if (d.id === 45) f.sparks(p.x - sx * 0.4 + sz * rand(-0.4, 0.4), 0.1, p.z - sz * 0.4 - sx * rand(-0.4, 0.4), 2, '#ffb84a', 2, 2.4, 0.3, 0.08, -sx * 5, -sz * 5); f.add(P.SPARK, p.x + rand(-0.35, 0.35), p.y + rand(0.2, 1.5), p.z + rand(-0.35, 0.35), -sx * 5, 0, -sz * 5, 0.15, 0.2, this.r[i].col); } else if (T === 'charge') { for (let k = 0; k < 3; k++) f.add(P.GLOW, p.x - sx * 0.9 + rand(-0.15, 0.15), p.y + 0.9 + rand(-0.15, 0.15), p.z - sz * 0.9 + rand(-0.15, 0.15), -sx * 6, rand(-1, 1), -sz * 6, rand(0.4, 0.7), 0.3, k ? '#ff7a1f' : '#ffe08a', 0, -0.4); f.smoke(p.x - sx * 1.2, p.y + 0.8, p.z - sz * 1.2, 1, '#d9d2c8', 0.2, 0.5, 0.7); } else if (T === 'roll') { FX.dust(this.w, p.x, p.z, 1); if (Math.random() < 0.5) f.add(P.STAR, p.x, 0.2, p.z, rand(-2, 2), rand(2, 4), rand(-2, 2), 0.12, 0.5, '#8fd8ff', 9); } else if (T === 'drill') { const t = this.r[i].tipAt(act - 1, 1.15, new V3()); f.sparks(t.x, t.y, t.z, 1, '#ffd35a', 4, 2, 0.2, 0.07); } else if (T === 'organ' && Math.random() < 0.4) { const q = rand(-0.5, 0.5); f.add(P.GLOW, p.x - sx * 0.5 + sz * q, p.y + 1.9, p.z - sz * 0.5 - sx * q, 0, 1.5, 0, 0.24, 0.5, '#ffe2a0'); }
  }
  instOf(i, act) { if (act === 7 || !act) return null; const k = this.S[ent(i) + E.SL + act - 1]; return k >= 0 ? this.M.inst[k] : null; }
  // ---------- 審判の答えの変わった所だけを出す ----------
  stat(A) {
    const w = this.w, M = this.M;
    for (let i = 0; i < this.n; i++) {
      const e = ent(i), rb = this.r[i];
      for (let s = 0; s < 6; s++) { const k = A[e + E.SL + s], o = this.sl[i * 6 + s]; if (k === o) continue; this.sl[i * 6 + s] = k; if (o >= 0 && k < 0) this.broke(i, s, o, A); if (k >= 0) { rb.set(s, M.inst[k].id, M.inst[k].plus); const p = rb.at(s, new V3()); FX.attach(w, p, M.inst[k].id); rb.sqv += 3; this.hooks.attach && this.hooks.attach(i, s, M.inst[k], o >= 0); if (o >= 0) this.ist[o] = 9; } }
      const h = A[e + E.HP], dh = this.hp[i] - h; if (dh > 0.05) { this.pop[i] += dh; if (this.popT[i] <= 0) this.popT[i] = 0.09; } this.hp[i] = h;
      if (this.live[i] && !A[e + E.LIVE]) { this.live[i] = 0; this.out(i, A[e + E.HOW], A[e + E.KILL]); } else if (!this.live[i] && A[e + E.LIVE]) { this.live[i] = 1; rb.dead = null; rb.root.visible = true; }
    }
    for (let k = 0; k < M.inst.length; k++) { const s = A[OI + k * IS]; if (s === this.ist[k]) continue; const o = this.ist[k]; this.ist[k] = s; if (s === 1 || s === 2) { if (o !== 1 && o !== 2) this.item(k, A); } else { const it = this.items[k]; if (it) { if (s === 3 && (o === 1 || o === 2)) it.sink = 0.01; else this.dropItem(k); } } }
    if (M.mobs) this.statMobs(A);
    if (this.arena) { const ar = this.arena, r = A[H.R]; ar.setR(r); const nx = nextFloor(M, A, fightFrame(M, A)); if (nx !== ar.warned) { ar.warn(nx); if (nx < r - 0.01) { w.snd('warn', 1); this.hooks.warn && this.hooks.warn(nx); } } for (let k = 0; k < 24; k++) ar.setFence(k, A[OF + k]); }
    if (A[H.OVER] && !this.over) { this.over = true; this.overAt = w.time; this.hooks.over && this.hooks.over(A[H.WIN], A[H.HOW]); }
  }
  broke(i, s, k, A) {
    const M = this.M, rb = this.r[i], q = M.inst[k], st = A[OI + k * IS], p = rb.at(s, new V3()), gone = st === 3, ko = !A[ent(i) + E.LIVE], used = q.def.type === 'charge' && gone; rb.set(s, 0); this.S !== A && 0;
    if (used) { this.w.fx.smoke(p.x, p.y, p.z, 8, '#bdb6aa', 0.4, 0.5, 0.8); this.fly(q, i, p, null); return; }
    FX.brk(this.w, p, q.id, this.who[i].a, this.who[i].b, gone, this.near(i)); this.freeze(0.075); rb.kick(rand(-1, 1), rand(-1, 1), 6); if (gone) this.fly(q, i, p, null); if (!ko) this.hooks.broke && this.hooks.broke(i, s, q, gone);
  }
  fly(q, i, p, to) { // もう拾えないパーツは、回りながら飛んでいく
    const o = this.itemModel(q, i), a = Math.random() * TAU, g = grp(this.w.scene, p.x, p.y, p.z); g.add(o.o); const v = new V3(Math.sin(a) * 6, 9, Math.cos(a) * 6), sp = new V3(rand(-9, 9), rand(-9, 9), rand(-9, 9)); this.temp.push({ t: 0, d: 2.2, go: (x, dt) => { v.y -= 20 * dt; g.position.addScaledVector(v, dt); g.rotation.x += sp.x * dt; g.rotation.y += sp.y * dt; g.rotation.z += sp.z * dt; if (Math.random() < 0.5) this.w.fx.smoke(g.position.x, g.position.y, g.position.z, 1, '#cfc8bc', 0.1, 0.2, 0.4); }, end: () => g.removeFromParent() });
  }
  itemModel(q, own) { const mats = own >= 0 && this.r[own] ? this.r[own].mats2 : this.fieldMats || (this.fieldMats = { m: makeMatte(), g: makeGlow() }); if (own < 0) { mats.m.userData.u.uA.value.set('#ff8a3d'); mats.m.userData.u.uB.value.set('#3fa7ff'); } const o = cloneModel(q.def.key, this.n > 6, mats), b = new THREE.Box3(); o.updateMatrixWorld(true); b.setFromObject(o); const c = b.getCenter(new V3()); o.position.set(-c.x, -c.y, -c.z); const h = grp(null); h.add(o); return { o: h, h: b.max.y - b.min.y, r: b.getSize(_v).length() / 2 }; }
  item(k, A) {
    const o = OI + k * IS, q = this.M.inst[k], own = q.owner, x = A[o + 2], z = A[o + 3]; let it = this.items[k]; if (it) this.dropItem(k); const md = this.itemModel(q, own); it = this.items[k] = { g: grp(this.w.deck, x, 0, z), md, x, z, t: 0, fly: A[o] === 2 ? 0.62 : 0, from: null, spin: rand(0, 6), sink: 0 }; it.g.add(md.o); const sc = clamp(0.62 / md.r, 0.75, 1.2); md.o.scale.setScalar(sc); it.h = md.h * 0.5 * sc + 0.16 + (this.ground ? this.ground(x, z) : 0);
    if (it.fly) { let f = -1; for (let i = 0; i < this.n && f < 0; i++) { const p = this.cur; if (Math.hypot(p[i * 4] - x, p[i * 4 + 2] - z) < 3.6 && i === own) f = i; } for (let i = 0; i < this.n && f < 0; i++) if (Math.hypot(this.cur[i * 4] - x, this.cur[i * 4 + 2] - z) < 3.2) f = i; const mb = f < 0 && this.mobs.find((m) => m && Math.hypot(m.root.position.x - x, m.root.position.z - z) < 7), fr = f >= 0 ? this.r[f].root.position : mb ? mb.root.position : null; it.from = new V3(fr ? fr.x : x, mb ? 2.4 : 1.1, fr ? fr.z : z); it.rv = new V3(rand(-14, 14), rand(-10, 10), rand(-14, 14)); }
    const c = q.def.area ? RC[q.def.rar] : '#e8c493'; it.ring = this.w.mk.add(K.SPOT, x, 0.03, z, 0.7, c, 1, { keep: true, a: 0 }); return it;
  }
  dropItem(k) { const it = this.items[k]; if (!it) return; it.g.removeFromParent(); this.w.mk.off(it.ring); this.items[k] = null; }
  out(i, how, by) { const rb = this.r[i], p = rb.root.position; rb.dead = { how, t: 0, vy: Math.min(-2, this.S[ent(i) + E.VY]), y: p.y, x: p.x, z: p.z, done: false }; if (how === HOW.HP || how === HOW.TIME) { rb.dead.ko = 1; FX.boom(this.w, p.x, p.y + 0.5, p.z, 1.9, '#ff9a2e', 1); this.freeze(0.13); const m = this.w; for (let k = 1; k < 4; k++) m.later(k * 0.22, () => m.fx.smoke(p.x, p.y + 0.8, p.z, 4, '#4a4640', 0.3, 0.5, 1, 1.4)); } else { this.w.snd('fall', 1); this.freeze(0.05); } this.w.mk.off(rb.ring); this.hooks.out && this.hooks.out(i, how, by); }
  // ---------- 1回描くごとに呼ぶ ----------
  frame(dt, a) {
    const S = this.S, M = this.M, w = this.w, cp = w.cam.position; let da = dt; if (this.hold > 0) { this.hold -= dt; da = dt * 0.04; } const F = S[H.F] + a, tf = fightFrame(M, S);
    for (let i = 0; i < this.n; i++) {
      const rb = this.r[i], e = ent(i), k = i * 4, c = this.cur, p = this.prev, st = this.st[i], pos = rb.root.position; if (rb.dead) { this.deadFrame(i, rb, da); continue; }
      const x = mix(p[k], c[k], a), y = mix(p[k + 1], c[k + 1], a), z = mix(p[k + 2], c[k + 2], a), o = this.off, j = i * 3; if (da < dt) { o[j] = pos.x - x; o[j + 1] = pos.y - y; o[j + 2] = pos.z - z; } else { const q = Math.exp(-dt * 26); o[j] *= q; o[j + 1] *= q; o[j + 2] *= q; } if (Math.abs(o[j]) + Math.abs(o[j + 2]) > 3) o[j] = o[j + 1] = o[j + 2] = 0; pos.set(x + o[j], y + o[j + 1], z + o[j + 2]); if (this.ground) { rb.gy = (rb.gy || 0) + (this.ground(pos.x, pos.z) - (rb.gy || 0)) * Math.min(1, dt * 16); pos.y += rb.gy; }
      let dd = c[k + 3] - p[k + 3]; dd = ((dd + 6144) & 4095) - 2048; rb.root.rotation.y = ((p[k + 3] + dd * a) / TURN) * TAU;
      const act = S[e + E.ACT], d = act === 7 ? TACKLE : act && S[e + E.SL + act - 1] >= 0 ? M.inst[S[e + E.SL + act - 1]].def : null, tail = !!d && d.type === 'organ' && S[e + E.CMB] === 1, af = S[e + E.AF] + (tail ? d.f[0] + d.f[1] : 0), v = rb.v, vx = S[e + E.VX], vz = S[e + E.VZ]; // tail=オルガンのひき終わり（コマ数が0にもどる）
      st.mx = vx; st.mz = vz; st.spd = Math.hypot(vx, vz); st.y = pos.y - (rb.gy || 0); st.act = d ? act : 0; st.d = d; st.af = af + a; st.cmb = S[e + E.CMB]; st.stun = S[e + E.STUN]; st.grd = S[e + E.GRD]; st.win = this.over && this.live[i] && w.time - this.overAt > 0.9 && S[H.WIN] === M.team[i]; st.fall = pos.y < -0.25; if (rb.mood) { st.win = rb.mood === 'win'; if (rb.mood === 'sad') st.stun = 9; } const hd = S[e + E.SL], clk = hd >= 0 && M.inst[hd].def.sp.sleepEvery ? S[e + E.ALM] : 0; st.sleep = clk >= 1200 && clk < 1290; st.wake = clk >= 1290 && clk < 1330; for (let s = 0; s < 6; s++) st.cd[s] = S[e + E.CD + s]; st.wnd = S[e + E.D1]; st.rally = S[e + E.D2] >> 6; st.volt = S[e + E.D3]; st.mwt = S[e + E.MWT]; st.rust = S[e + E.D4]; st.water = S[e + E.D5]; st.glide = S[e + E.D6]; st.thrown = false; for (let b = 0; b < MAXB; b++) if (S[OB + b * BS] === BK.BOOMER && S[OB + b * BS + 1] === i) st.thrown = true; if (d && d.type === 'hook' && af > d.f[0] && af < d.f[0] + 26) st.thrown = true; if (d && d.type === 'zip' && st.cmb < 30 && af > d.f[0] && af < d.f[0] + d.f[1] + (st.cmb ? 26 : 13)) st.thrown = true;
      if (act && d) { const f0 = S[H.F] - af; if (act !== v.act || (!tail && !(d.type === 'zip' && st.cmb) && (f0 - v.f0 > 4 || v.f0 - f0 > (d.type === 'dash' || (d.sp && d.sp.rally) ? 40 : 4))) || (d.type === 'combo' && st.cmb !== v.cmb)) { v.act = act; v.f0 = f0; v.cmb = st.cmb; v.flags = 0; this.startAct(i, act, d); } if (d.f && !v.flags && af >= d.f[0] - 1) { v.flags = 1; if (af < d.f[0] + d.f[1] + 4 || !d.f[1]) this.hitAct(i, act, d, st.cmb); } if (d.f) this.contAct(i, act, d, af >= d.f[0] && af < d.f[0] + d.f[1], dt); } else v.act = 0;
      rb.anim(da, st); const ice = S[e + E.SLOW] > 0 ? 0.26 : 0; if (ice !== rb.iceK) { rb.iceK = ice; rb.ice(ice); } const inv = S[e + E.INV] > 0 && tf > 0; rb.lift.visible = true; if (inv && ((S[H.F] >> 2) & 1)) for (const q of [rb.core, ...rb.slots]) if (q) q.hit = Math.max(q.hit, 0.62); const ring = rb.ring; if (ring) { ring.m.visible = pos.y > -0.2 && rb.root.visible; ring.m.position.set(pos.x, 0.035 + (rb.gy || 0), pos.z); }
      this.heat(i, rb, e); this.gear(i, rb, dt);
      if (st.spd > 3.5 && st.y < 0.05 && !act) { rb.dustT = (rb.dustT || 0) + dt * st.spd; if (rb.dustT > 1.9) { rb.dustT = 0; if (S[e + E.SL + 5] >= 0) { FX.dust(w, pos.x, pos.z, 1); w.snd('step', i === this.me ? 0.22 : 0.08); } else w.snd('roll2', 0.15); } }
      if (st.wnd > 0 && Math.random() < 0.35) w.fx.add(P.STAR, pos.x + rand(-0.45, 0.45), pos.y + rand(0.2, 1.5), pos.z + rand(-0.45, 0.45), -vx * 0.25, 0.7, -vz * 0.25, 0.1, 0.42, '#ffe14a'); else if (st.wnd < 0 && Math.random() < 0.14) w.fx.smoke(pos.x, pos.y + 1.5, pos.z, 1, '#cfd8dd', 0.25, 0.2, 0.5, 0.6);
      if (st.rally && Math.random() < 0.05 * st.rally) w.fx.notes(pos.x + rand(-0.4, 0.4), pos.y + rand(0.9, 1.5), pos.z + rand(-0.4, 0.4), 1, NOTEC, 0.6, 0.16);
      if ((st.volt >= 3 || (st.cmb === 1 && d && d.sp && d.sp.volt)) && Math.random() < 0.3) { const g = this.slotOf(i, 55); if (g >= 0) { const c = rb.tipAt(g, rand(0.4, 1.3), _v2), q = c.x, h = c.y, l = c.z; this.bolt(q, h, l, q + rand(-0.5, 0.5), h + rand(-0.4, 0.5), l + rand(-0.5, 0.5), '#8fe8ff'); } } // 電気がたまった
      if (S[e + E.MWB] && Math.random() < 0.3) w.fx.add(P.GLOW, pos.x + rand(-0.4, 0.4), pos.y + rand(0.5, 1.3), pos.z + rand(-0.4, 0.4), 0, 1, 0, 0.16, 0.5, '#ffb02e'); if (S[e + E.SLOW] > 0 && Math.random() < 0.2) w.fx.smoke(pos.x, pos.y + 0.4, pos.z, 1, '#f2f6ff', 0.4, 0.25, 0.5, 0.3);
      const far = cp.distanceToSquared(pos); if (!rb.farOnly) { const L = this.n > 4 ? (rb.far ? far > 15 * 15 : far > 17.5 * 17.5) || R.lite && far > 13 * 13 : false; if (L !== rb.far && i !== this.me) rb.setLod(L); }
      if (this.popT[i] > 0) { this.popT[i] -= dt; if (this.popT[i] <= 0) { const n = Math.round(this.pop[i]); this.pop[i] = 0; if (n >= 1) w.num(pos.x + rand(-0.3, 0.3), pos.y + 1.9, pos.z, String(n), i === this.me ? (n >= 60 ? 'dm me big' : 'dm me') : n >= 60 ? 'dm big' : 'dm'); } }
    }
    // 狙っている相手の印
    if (this.me >= 0 && this.tgt) { const t = S[ent(this.me) + E.TGT], u = this.tgt.m.material.uniforms, on = t >= 0 && this.live[this.me] && !this.over && this.n + (M.mobs ? 1 : 0) > 1; u.a.value += ((on ? 0.9 : 0) - u.a.value) * Math.min(1, dt * 12); if (on) { this.pos(t, _v2); const rr = t >= MAXP && M.mobs ? M.mobs.rad(S, t) + 0.55 : 1.05; this.tgt.m.position.set(_v2.x, 0.05, _v2.z); this.tgt.m.scale.set(rr, rr, 1); } this.tgt.m.visible = u.a.value > 0.02; }
    this.frameItems(dt); this.frameBullets(dt, a); if (M.mobs) this.frameMobs(dt, da, a);
    for (let i = 0; i < this.temp.length; i++) { const q = this.temp[i]; q.t += da; if (q.t >= q.d) { q.end(); this.temp.splice(i--, 1); } else q.go(q, da); }
    if (this.arena) this.arena.tick(dt, tf + a, M);
  }
  heat(i, rb, e) { for (let s = 0; s < 6; s++) { const v = rb.slots[s], k = this.sl[i * 6 + s]; if (!v || k < 0) continue; const h = this.A[OI + k * IS + 1] / this.M.inst[k].hp; v.burn = h > 0.6 ? 0 : (0.6 - h) * 0.62; if (h < 0.3 && Math.random() < 0.05) { const p = rb.at(s, new V3()); this.w.fx.smoke(p.x, p.y, p.z, 1, '#4e4a45', 0.12, 0.2, 0.7, 1); if (h < 0.15) this.w.fx.sparks(p.x, p.y, p.z, 2, '#ffd35a', 2, 2, 0.3, 0.06); } } }
  gear(i, rb, dt) { // +7 の火花、+10 の金色、伝説の粒、セットの光
    setGlow(this.w, rb, dt); rb.gt = (rb.gt || Math.random()) + dt; if (rb.gt < 0.16) return; rb.gt = 0; const s = (Math.random() * 6) | 0, v = rb.slots[s]; if (!v || rb.far) return; const rar = PARTS[v.id].rar, f = this.w.fx, p = _v2; if (v.plus < 7 && rar < 3) return; rb.at(s, p); if (v.plus >= 10) f.add(P.STAR, p.x + rand(-0.35, 0.35), p.y + rand(-0.3, 0.4), p.z + rand(-0.35, 0.35), 0, rand(0.4, 1.1), 0, 0.09, 0.7, '#ffe14a'); else if (v.plus >= 7) f.sparks(p.x + rand(-0.3, 0.3), p.y + rand(-0.2, 0.3), p.z + rand(-0.3, 0.3), 2, '#ffb84a', 1.6, 1.5, 0.35, 0.06); if (rar === 3) f.add(P.GLOW, p.x + rand(-0.45, 0.45), p.y + rand(-0.4, 0.3), p.z + rand(-0.45, 0.45), 0, 0.9, 0, 0.1, 0.9, '#ffd76a');
  }
  deadFrame(i, rb, dt) {
    const q = rb.dead, p = rb.root.position; q.t += dt; const st = this.st[i]; st.act = 0; st.win = false; st.spd = 0; st.stun = 0; st.grd = 0; st.sleep = false;
    if (q.ko) { st.ko = q.t; st.y = 0; st.fall = false; p.set(q.x, 0, q.z); rb.lift.visible = true; for (const v of [rb.core, ...rb.slots]) if (v) v.burn = Math.min(0.6, q.t); } else { q.vy -= 22 * dt; q.y += q.vy * dt; p.y = q.y; st.fall = true; st.y = q.y; st.ko = 0; if (q.y < -8 && !q.done) { q.done = true; FX.splash(this.w, p.x, p.z, rb.col); rb.root.visible = false; } }
    if (rb.root.visible) rb.anim(dt, st);
  }
  frameItems(dt) {
    for (let k = 0; k < this.items.length; k++) {
      const it = this.items[k]; if (!it) continue; it.t += dt; const g = it.g, u = it.ring && it.ring.m.material.uniforms;
      if (it.sink) { it.sink += dt; g.position.y -= 9 * it.sink * dt * 3; g.rotation.x += dt * 3; if (u) u.a.value = 0; if (it.sink > 1.4) this.dropItem(k); continue; }
      if (it.t < it.fly) { const q = it.t / it.fly, h = Math.sin(q * PI) * 1.9; g.position.set(mix(it.from.x, it.x, q), mix(1.1, it.h, q) + h, mix(it.from.z, it.z, q)); g.rotation.set(it.rv.x * it.t * (1 - q * 0.4), it.rv.y * it.t, it.rv.z * it.t * (1 - q * 0.4)); if (Math.random() < 0.5) this.w.fx.sparks(g.position.x, g.position.y, g.position.z, 1, '#ffd35a', 1, 1, 0.3, 0.07); it.land = 0; continue; }
      if (it.fly && !it.land) { it.land = 1; FX.dust(this.w, it.x, it.z, 5); this.w.snd('clank', 0.5); }
      const w = this.w.time + it.spin; g.position.set(it.x, it.h + Math.abs(Math.sin(w * 2.2)) * 0.09, it.z); g.rotation.set(0.12, w * 0.9, 0.06); if (u) u.a.value = 0.8;
    }
  }
  frameBullets(dt, a) {
    const S = this.S, w = this.w, f = w.fx;
    for (let j = 0; j < MAXB; j++) {
      const b = OB + j * BS, k = S[b]; let v = this.bul[j]; if (v && (k !== v.k || S[b + 1] !== v.own || S[b + 2] !== v.id)) { this.killBullet(v); this.bul[j] = v = null; } if (!k) continue; const x = S[b + 3], y = S[b + 4], z = S[b + 5];
      if (!v) { v = this.bul[j] = this.mkBullet(k, S[b + 1], S[b + 2], S, b); v.x = x; v.y = y; v.z = z; v.px = x; v.py = y; v.pz = z; v.f = S[H.F]; }
      if (S[H.F] !== v.f) { v.px = v.x; v.py = v.y; v.pz = v.z; v.x = x; v.y = y; v.z = z; v.f = S[H.F]; if (Math.hypot(v.x - v.px, v.z - v.pz) > 2.5) { v.px = x; v.py = y; v.pz = z; } }
      const X = mix(v.px, v.x, a), Y = mix(v.py, v.y, a), Z = mix(v.pz, v.z, a); v.t += dt; if (v.o) { v.o.position.set(X, Y, Z); v.go && v.go(v, dt, X, Y, Z, S[b + 6], S[b + 7]); } else v.go && v.go(v, dt, X, Y, Z, S[b + 6], S[b + 7]); if (v.mk) v.mk.m.position.set(X, 0.045 + (this.ground ? this.ground(X, Z) : 0), Z);
    }
  }
  killBullet(v) { v.end && v.end(); if (v.o) v.o.removeFromParent(); if (v.mk) this.w.mk.off(v.mk); v.mat && v.mat.dispose(); }
  mkBullet(k, own, id, S, b) {
    const w = this.w, f = w.fx, v = { k, own, id, t: 0, o: null, go: null, mk: null }, mats = this.r[own] ? this.r[own].mats2 : { m: G.sceneMatte, g: G.sceneGlow }, put = (key, s = 1) => { const c = cloneModel(key, false, mats); v.o = grp(w.deck); if (c) { c.scale.setScalar(s); v.o.add(c); } v.c = c || v.o; };
    if (k === BK.BOX) { // びっくり箱：置く → ふたが閉まって待つ → 王様が飛び出す
      put('fx_jack', 1.25); v.o.rotation.y = this.r[own] ? this.r[own].root.rotation.y : 0; const q = nodesOf(v.o), D = PARTS[id], c0 = q.coil.position.y; let h = 0, hv = 0; v.mk = w.mk.add(K.SPOT, 0, 0.045, 0, D.sp.near, this.r[own] ? this.r[own].col : '#ffd84d', 1, { keep: true, a: 0.45 });
      v.go = (u, dt, x, y, z) => {
        const s = this.S, T = s[b + 14], out = s[b + 13] & 16, wait = !out && T > 0, g = this.ground ? this.ground(x, z) : 0, bp = !out && !wait ? Math.max(0, Math.sin(u.t * 5.6) - 0.86) : 0; u.o.position.y = g + (u.t < 0.24 ? bell(u.t / 0.24) * 0.35 : 0) + bp * 0.7; u.o.scale.setScalar(outB(Math.min(1, u.t * 5))); u.o.rotation.z = wait ? Math.sin(u.t * 55) * 0.02 : 0;
        if (out) { hv += ((1.15 - h) * 420 - hv * 9) * dt; h += hv * dt; } else { h = Math.max(0, h - dt * 9); hv = 0; } const on = h > 0.05; q.crank.rotation.x += dt * (wait ? 15 : out ? 0 : 1.6); q.lid.rotation.x = on ? -2.0 * Math.min(1, h * 4) : wait ? -Math.abs(Math.sin(u.t * 28)) * 0.08 : -bp * 1.4;
        q.coil.visible = q.king.visible = on; q.coil.scale.y = 0.25 + h; q.king.position.y = c0 + 0.25 + h; q.king.scale.setScalar(clamp(h * 1.3, 0.3, 1.15)); q.king.rotation.z = Math.sin(u.t * 21) * 0.16 * Math.min(1, h); if (u.mk) { const a = u.mk.m.material.uniforms.a; a.value += ((out ? 0 : wait ? 0.3 : 0.75) - a.value) * Math.min(1, dt * 9); }
      };
      v.end = () => { if (this.gone) return; const p = v.o.position; f.smoke(p.x, p.y + 0.4, p.z, 8, '#fff6e4', 0.5, 0.5, 0.6); f.chips(p.x, p.y + 0.4, p.z, 10, ['#8a5cf0', '#ffd84d', '#ff6fa3'], 3, 4, 0.1, 0.9); w.snd('pop', 0.5); };
    }
    else if (k === BK.SHOT) { if (id === 41) { // しゃぼん玉
      const r = S[b + 11], sp = new THREE.Sprite((v.mat = new THREE.SpriteMaterial({ map: bubbleTex(), transparent: true, depthWrite: false }))); v.o = grp(w.deck); v.o.add(sp); sp.renderOrder = 13; v.mk = w.mk.add(K.SHADOW, 0, 0.045, 0, r * 1.05, '#000', 1, { keep: true, a: 0.3 });
      v.go = (q, dt, x, y, z) => { const j = Math.sin(q.t * 9) * 0.07, z0 = r * 2.15 * Math.min(1, 0.3 + q.t * 5); sp.scale.set(z0 * (1 + j), z0 * (1 - j), 1); v.mat.rotation = Math.sin(q.t * 1.7) * 0.4; if (Math.random() < 0.16) f.add(P.RING, x + rand(-r, r) * 0.7, y + rand(-r, r) * 0.7, z + rand(-r, r) * 0.7, 0, 0.6, 0, rand(0.05, 0.12), 0.7, Math.random() < 0.5 ? '#ffd0ee' : '#c4f0ff', 0, 0); };
      v.end = () => { if (this.gone) return; const p = v.o.position; f.add(P.RING, p.x, p.y, p.z, 0, 0, 0, r * 1.1, 0.24, '#ffd6f2', 0, 1.7); f.add(P.RING, p.x, p.y, p.z, 0, 0, 0, r * 0.8, 0.2, '#c4f0ff', 0, 1.9); for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; f.add(P.DROP, p.x + Math.cos(a) * r * 0.8, p.y + rand(-0.4, 0.6), p.z + Math.sin(a) * r * 0.8, Math.cos(a) * 3, rand(0, 3), Math.sin(a) * 3, rand(0.05, 0.1), 0.45, i % 2 ? '#ffd0ee' : '#c4f0ff', 9); } w.snd('bubble', 0.8); };
    } else if (id === 118) { put('fx_shell', 1.25); v.go = (q, dt, x, y, z, vx, vz) => { q.o.rotation.y = Math.atan2(vx, vz); f.add(P.GLOW, x, y, z, 0, 0, 0, 0.55, 0.26, '#9fe8ff', 0, -0.6); f.smoke(x, y, z, 1, '#eaf8ff', 0.1, 0.3, 0.5); }; } else if (id === 53) { // ラッパの大砲：進むほど大きくなる、音の玉
      put('fx_sound'); const q = nodesOf(v.o); v.go = (u, dt, x, y, z, vx, vz) => { const r = this.S[b + 11]; u.o.rotation.y = Math.atan2(vx, vz); u.c.scale.setScalar(r * (1 + 0.07 * Math.sin(u.t * 34))); if (q.note) q.note.rotation.z = Math.sin(u.t * 9) * 0.4; if (((u.t * 60) | 0) % 4 === 0) f.add(P.RING, x, y, z, 0, 0, 0, r, 0.24, '#ffd84d', 0, 0.25); if (Math.random() < 0.25) f.notes(x + rand(-r, r), y, z + rand(-r, r), 1, NOTEC, 0.5, 0.17); };
      v.end = () => { if (this.gone) return; const p = v.o.position, r = v.c.scale.x; f.add(P.RING, p.x, p.y, p.z, 0, 0, 0, r, 0.3, '#ffe9a8', 0, 1.4); f.notes(p.x, p.y, p.z, 4, NOTEC, 2, 0.2); };
    } else if (id === 115) { put('fx_ball', 1); v.go = (q, dt, x, y, z) => { q.c.rotation.x += dt * 16; f.add(P.GLOW, x, y, z, 0, 0, 0, 0.32, 0.22, ['#ff5548', '#ffe14a', '#5fbf5a', '#3fa7ff'][(q.t * 20) & 3], 0, -0.5); }; } else { put(id === 11 ? 'fx_toast' : 'fx_ball', 1.15); v.go = (q, dt, x, y, z, vx, vz) => { q.o.rotation.y = Math.atan2(vx, vz); q.c.rotation.x += dt * 13; if (Math.random() < 0.5) f.smoke(x, y, z, 1, '#fff6e4', 0.05, 0.16, 0.35); }; } }
    else if (k === BK.BOOMER) { put('fx_blade', 1.1); v.go = (q, dt, x, y, z) => { q.c.rotation.y += dt * 26; if (((q.t * 60) | 0) % 3 === 0) f.add(P.RING, x, y, z, 0, 0, 0, 0.42, 0.16, '#cfe8ff', 0, 0.4); }; }
    else if (k === BK.LOB && id === 65) { // 花火の玉：ヒューと上がって、頭の高さで開く
      const T = S[b + 8], tx = S[b + 3] + (S[b + 6] * T) / 60, tz = S[b + 5] + (S[b + 7] * T) / 60, own1 = this.r[own]; v.ci = own1 && own1.hn != null ? own1.hn : 0; put('fx_hanabi', v.ci === 3 ? 1.7 : 1.15); const [c, c2] = HANA[v.ci], T1 = Math.max(0.1, T / 60); w.mk.add(K.WARN, tx, 0.05, tz, S[b + 11], c, T1, { a: 0.5 });
      v.go = (q, dt, x, y, z) => { const h = y + 1.9 * clamp(q.t / T1, 0, 1); q.o.position.y = h; q.c.rotation.x += dt * 8; q.c.rotation.z += dt * 11; f.add(P.GLOW, x, h, z, 0, 0, 0, 0.42, 0.18, c, 0, -0.4); for (let j = 0; j < 2; j++) f.add(P.SPARK, x, h, z, rand(-0.8, 0.8), rand(-2.4, -0.6), rand(-0.8, 0.8), 0.1, rand(0.25, 0.5), j ? c2 : c, 4); if (Math.random() < 0.4) f.smoke(x, h, z, 1, '#efe8dc', 0.05, 0.2, 0.5, 0.2); };
    }
    else if (k === BK.TATAMI) { // 畳返し：床から起き上がって、しばらく壁になる
      const y = (S[b + 14] / 256) * TAU, own1 = this.r[own]; v.o = grp(w.deck); v.o.rotation.y = y; const h = grp(v.o), m = cloneModel('fx_tatami', false, mats); if (m) h.add(m); v.jolt = 0; let kx = 0, kv = 0; v.mk = w.mk.add(K.SPOT, 0, 0.045, 0, 0.62, own1 ? own1.col : '#ffd84d', 1, { keep: true, a: 0.8, yaw: y, w: S[b + 11] + 0.35 });
      v.go = (q, dt, x, yy, z) => { const left = this.S[b + 8]; q.o.position.y = this.ground ? this.ground(x, z) : 0; if (q.jolt) { kv += 9; q.jolt = 0; } kv += (-kx * 190 - kv * 9) * dt; kx += kv * dt; const u = Math.min(1, q.t / 0.16), end = left < 16 && ((q.t * 60) | 0) % 6 < 2; h.rotation.x = 1.5 * (1 - outB(u)) + kx * 0.35; h.position.y = bell(u) * 0.18; h.visible = !end; if (left < 40 && Math.random() < 0.3) f.smoke(x + rand(-1, 1) * Math.cos(y), 0.1, z - rand(-1, 1) * Math.sin(y), 1, '#e6dcae', 0.2, 0.25, 0.4); };
      v.end = () => { if (this.gone) return; const p = v.o.position; f.smoke(p.x, p.y + 0.6, p.z, 8, '#e6dcae', 0.8, 0.45, 0.6); f.chips(p.x, p.y + 0.7, p.z, 10, ['#b8c46a', '#8fa04a', '#e8dfb0'], 3, 3.5, 0.1, 0.9); w.snd('mat', 0.5); };
    }
    else if (k === BK.WAVE && id === 67) { // 名刀・錆丸の、飛ぶ三日月
      v.go = (q, dt, x, y, z, vx, vz) => { const l = Math.hypot(vx, vz) || 1, ux = vx / l, uz = vz / l; for (let j = -4; j <= 4; j++) { const a = j * 0.24, o = Math.sin(a) * 1.25, bk = (1 - Math.cos(a)) * 1.5; f.add(P.GLOW, x + uz * o - ux * bk, 0.55 + Math.random() * 0.1, z - ux * o - uz * bk, vx * 0.2, 0, vz * 0.2, 0.34 - Math.abs(j) * 0.045, 0.13, j % 2 ? '#b98aff' : '#f2e6ff', 0, -0.4); } f.add(P.SPARK, x + rand(-0.6, 0.6), 0.5, z + rand(-0.6, 0.6), -vx * 0.3, rand(0, 2), -vz * 0.3, 0.12, 0.3, '#e6d4ff'); if (((q.t * 60) | 0) % 5 === 0) w.mk.add(K.CRACK, x, 0.02, z, 0.5, '#4a2a7a', 0.7, { yaw: Math.atan2(ux, uz) }); };
    }
    else if (k === BK.LOB) { put('fx_flask', S[b + 13] & 8 ? 0.6 : 1.1); const T = S[b + 8], tx = S[b + 3] + (S[b + 6] * T) / 60, tz = S[b + 5] + (S[b + 7] * T) / 60; const g = w.mk.add(K.WARN, tx, 0.05, tz, S[b + 11], '#9bff4a', T / 60, { a: 0.55 }); v.wk = g; v.go = (q, dt, x, y, z) => { q.c.rotation.x += dt * 9; q.c.rotation.z += dt * 5; f.add(P.DROP, x, y, z, rand(-0.4, 0.4), 0, rand(-0.4, 0.4), 0.08, 0.4, '#9bff4a', 6); }; }
    else if (k === BK.POOL) { v.mk = w.mk.add(K.POOL, 0, 0.045, 0, S[b + 11], '#7de03a', 1, { keep: true }); v.go = (q, dt, x, y, z) => { if (Math.random() < 0.22) { const a = Math.random() * TAU, r = Math.random() * 1.4; f.add(P.DROP, x + Math.cos(a) * r, 0.08, z + Math.sin(a) * r, 0, rand(0.8, 2), 0, rand(0.05, 0.13), 0.6, '#b5ff6a', 4); } }; }
    else if (k === BK.TORNADO) { v.o = grp(w.deck); v.mat = TORN_MAT(); const m = new THREE.Mesh(tornGeo, v.mat); v.o.add(m); v.go = (q, dt, x, y, z) => { m.rotation.y += dt * 9; q.mat.uniforms.a.value = Math.min(1, q.t * 8); FX.dust(w, x + rand(-0.6, 0.6), z + rand(-0.6, 0.6), 1); }; }
    else if (k === BK.WAVE) v.go = (q, dt, x, y, z, vx, vz) => { const l = Math.hypot(vx, vz) || 1; f.chips(x, 0.05, z, 2, ['#8a7a60', '#5f564a', '#d9ccb6'], 1.6, 5, 0.16, 0.6); f.add(P.GLOW, x, 0.25, z, vx * 0.3, 2, vz * 0.3, 0.6, 0.22, '#ffcf6a', 0, -0.3); if (((q.t * 60) | 0) % 4 === 0) w.mk.add(K.CRACK, x, 0.02, z, 0.65, '#000', 1.1, { yaw: Math.atan2(vx / l, vz / l) }); };
    else if (k === BK.TRAIL) v.go = (q, dt, x, y, z) => { if (Math.random() < 0.5) f.sparks(x + rand(-0.3, 0.3), 0.1, z + rand(-0.3, 0.3), 1, '#ff9a2e', 1, 2.4, 0.35, 0.08); if (Math.random() < 0.25) f.add(P.GLOW, x, 0.15, z, 0, 1, 0, 0.35, 0.3, '#ff7a1f'); };
    else if (k === BK.KEYS) { // 夜鳴きピアノの頭：床が鍵盤になって、手前から順番にふき上がる
      const D = PARTS[id], N = D.sp.rows, D1 = D.reach / N, wh = [], bl = []; v.o = grp(w.deck); v.o.rotation.y = Math.atan2(S[b + 6], S[b + 7]); const add = (key, x, z) => { const g = grp(v.o, x, -0.3, z), o = cloneModel(key, false, mats); if (o) g.add(o); return g; }; for (let c = 0; c < N; c++) wh.push(add('fx_keys', 0, (c + 0.5) * D1)); for (const c of [1, 2, 4]) if (c < N) bl.push([c, add('fx_keyb', -0.62, c * D1)]);
      v.go = (q, dt, x, y, z) => { const s = this.S, left = s[b + 8], n = s[b + 15] - left, sink = clamp(1 - left / 12, 0, 1), y0 = -0.09 + 0.09 * Math.min(1, n / 4) - sink * 0.3, up = (c) => { const t = n - c * D.sp.gap; return t > 0 ? bell(t / 11) * (c === N - 1 ? 1.1 : 0.75) : -0.02 * clamp((t + 5) / 5, 0, 1); }; q.o.position.y = this.ground ? this.ground(x, z) : 0; for (let c = 0; c < N; c++) { wh[c].position.y = y0 + up(c); wh[c].rotation.x = -Math.max(0, up(c)) * 0.16; } for (const [c, g] of bl) g.position.y = y0 + Math.max(up(c), up(c - 1)); };
    }
    else if (k >= BK.FOE) this.mkFoeBullet(v, k, own, id, S, b, put);
    return v;
  }
  dispose() { this.gone = true; for (const r of this.r) { r.dispose(); r.mats2.m.dispose(); r.mats2.g.dispose(); } for (const v of this.bul) if (v) this.killBullet(v); for (const q of this.temp) q.end(); this.temp.length = 0; this.endMobs(); if (this.fieldMats) { this.fieldMats.m.dispose(); this.fieldMats.g.dispose(); } }
}
const gaugeOf = (q) => { const d = q.def; return d.sp.gauge || (TYPES[d.type] && TYPES[d.type].gauge) || 0; };

// ============================================================
//  敵とボスの見た目。計算の状態（ACT と AF）から毎コマの形を決めるので、
//  通信で計算し直しても、床の印と動きがずれない
// ============================================================
const infoM = (k) => (isBoss(k) ? BOSS[k] : FOES[k]) || FOES[1], DG = PI / 180;
const outB = (t) => { t = clamp(t, 0, 1) - 1; return 1 + t * t * (2.7 * t + 1.7); }; // 少し行きすぎて止まる
const bell = (t) => Math.sin(clamp(t, 0, 1) * PI);
const Q90 = new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), PI / 2), _q2 = new THREE.Quaternion(), _p2 = new V3(), _s2 = new V3();
class Chain { // くさり。a から b まで（長さに合わせて輪の数が変わる）
  constructor(w, n = 14, s = 1) { this.n = n; this.s = s; this.m = new Many('bo_link', n, w.deck); }
  set(a, b, sag = 0) { const L = a.distanceTo(b), c = clamp(Math.round(L / (0.34 * this.s)), 1, this.n); _q.setFromUnitVectors(_n.set(0, 1, 0), _p2.subVectors(b, a).normalize()); for (let i = 0; i < this.n; i++) { if (i >= c) { this.m.set(i, _m2.makeScale(0, 0, 0)); continue; } const t = (i + 0.5) / c; _p2.lerpVectors(a, b, t); _p2.y -= Math.sin(t * PI) * sag; _q2.copy(_q); if (i % 2) _q2.multiply(Q90); this.m.set(i, _m2.compose(_p2, _q2, _s2.set(this.s, L / c / 0.34, this.s))); } }
  hide() { for (let i = 0; i < this.n; i++) this.m.set(i, _m2.makeScale(0, 0, 0)); }
  dispose() { this.m.dispose(); }
}
const barGeo = new THREE.PlaneGeometry(1, 1);
const BAR = () => new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { k: { value: 1 }, g: { value: 1 }, a: { value: 1 } }, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; uniform float k,g,a; void main(){ float e=step(.03,u.x)*step(u.x,.97)*step(.18,u.y)*step(u.y,.82), x=(u.x-.03)/.94; vec3 c=x<k?mix(vec3(.93,.2,.12),vec3(1.,.62,.3),smoothstep(.2,.9,u.y)):x<g?vec3(1.):vec3(.2,.11,.07); gl_FragColor=vec4(mix(vec3(.13,.07,.04),c,e),a); }' });

class Mob {
  constructor(v, i, S) {
    const e = ent(i); this.v = v; this.w = v.w; this.i = i; this.kind = S[e + E.KIND]; this.T = infoM(this.kind); this.root = new THREE.Group(); this.sq = grp(this.root); v.w.deck.add(this.root); this.mats = []; this.n = {}; this.y0 = {}; this.h = 1.2;
    this.t = Math.random() * 9; this.ph = Math.random() * 6; this.sp = 0; this.s = 0; this.sv = 0; this.kx = this.kz = this.kvx = this.kvz = 0; this.born = 0; this.dead = null; this.star = 0; this.k = 1; this.g = 1; this.hurtT = 0; this.gy = v.ground ? v.ground(S[e], S[e + 2]) : 0; this.root.position.set(S[e], S[e + 1] + this.gy, S[e + 2]);
  }
  mat(c) { const m = makeMatte(), g = makeGlow(); g.userData.u.uA.value.set(c); const q = { m, g, fx: m.userData.u.uFx.value, hit: 0, burn: 0 }; this.mats.push(q); return q; }
  nodes(o) { this.n = nodesOf(o); for (const k in this.n) { const c = this.n[k]; this.y0[k] = [c.position.x, c.position.y, c.position.z, c.rotation.x, c.rotation.y, c.rotation.z]; } }
  // 部品 k の p(rx,ry,rz,px,py,pz) を、もとの形から v だけ動かす。r=速さ
  to(k, p, v, r = 1) { const o = this.n[k]; if (!o) return; const a = p[0] === 'r' ? o.rotation : o.position, c = p[1], b = this.y0[k][(p[0] === 'r' ? 3 : 0) + (c === 'x' ? 0 : c === 'y' ? 1 : 2)]; a[c] += (b + v - a[c]) * Math.min(1, r); }
  at(k, x, y, z, out = new V3()) { const o = this.n[k] || this.root; o.updateWorldMatrix(true, false); return out.set(x, y, z).applyMatrix4(o.matrixWorld); }
  kick(x, z, p) { const a = -this.root.rotation.y, c = Math.cos(a), s = Math.sin(a), lx = x * c + z * s, lz = -x * s + z * c; this.kvx += lz * p; this.kvz -= lx * p; }
  spring(dt) { this.kvx += (-this.kx * 170 - this.kvx * 12) * dt; this.kvz += (-this.kz * 170 - this.kvz * 12) * dt; this.kx = clamp(this.kx + this.kvx * dt, -0.6, 0.6); this.kz = clamp(this.kz + this.kvz * dt, -0.6, 0.6); this.sv += (-this.s * 240 - this.sv * 13) * dt; this.s = clamp(this.s + this.sv * dt, -0.35, 0.35); for (const q of this.mats) { q.hit = Math.max(0, q.hit - dt * 7); q.fx.x = q.hit * 0.85; q.fx.w = q.burn; } }
  dizzy(dt, y, r) { this.star += dt; const p = this.root.position; while (this.star > 0.07) { this.star -= 0.07; const a = this.t * 5 + (((this.t * 14) | 0) % 3) * 2.094; this.w.fx.add(P.STAR, p.x + Math.sin(a) * r, p.y + y, p.z + Math.cos(a) * r, 0, 0.2, 0, 0.17, 0.32, '#ffe14a', 0, 0, 3); } }
  flashAll(k) { for (const q of this.mats) q.hit = Math.max(q.hit, k); }
  dispose() { this.root.removeFromParent(); for (const q of this.mats) { q.m.dispose(); q.g.dispose(); } if (this.bar) { this.bar.removeFromParent(); this.bar.material.dispose(); } this.extra && this.extra(); }
}

// ---------- 島の敵 ----------
const legs2 = (u, q, a) => { const s = Math.sin(q.ph) * a * q.run; u.to('legr', 'rx', s, 1); u.to('legl', 'rx', -s, 1); };
const FOE_COL = { fo_plug: ['#2b2e35', '#f1e7d2', '#ffd84d'], fo_toaster: ['#cfd8dd', '#2fa79c', '#e9b96a'], fo_vacuum: ['#d8402e', '#33353b', '#ffd84d'], fo_cone: ['#ff7a1f', '#ffffff', '#33353b'], fo_drum: ['#d8402e', '#f4b71d', '#565c63'], fo_bird: ['#f4b71d', '#9aa3aa', '#ff7a1f'], fo_desk: ['#c08a4e', '#9aa3aa', '#d8402e'], fo_chalk: ['#ffffff', '#ff9fc0', '#ffe06a'], fo_bucket: ['#3f7fd8', '#fff6e0', '#7fc4e8'], fo_mouse: ['#9db4c8', '#ff9fbe', '#ffd84d'], fo_soldier: ['#e8453c', '#3f62b8', '#ffd84d'], fo_bear: ['#c98a5a', '#fff2dc', '#ff9fbe'], fo_maraca: ['#6fbf5a', '#e8582c', '#ffd84d'], fo_rappa: ['#f3c14b', '#5fae5a', '#c8694a'], fo_tanuki: ['#a8764a', '#fff2dc', '#d8402e'], fo_kame: ['#5f6f8a', '#8fa0b8', '#e0b87c'], fo_chochin: ['#e8573a', '#ffe6ac', '#2b2e35'], fo_chahako: ['#2f9a92', '#fff2e2', '#3c4a92'] };
const FOE_POSE = {
  fo_plug(u, q) { const s = Math.sin(q.ph * 1.2); u.o.rotation.y = s * 0.2 * q.run; u.to('head', 'rx', q.up ? -0.7 * q.up : q.hit ? 0.45 : q.dz ? 0.6 : Math.sin(q.t * 2) * 0.08, q.r); tw(u.o.rotation, 'x', q.up ? -0.16 * q.up : q.hit ? 0.62 : 0, q.r * 1.6); u.to('head', 'pz', q.up ? -0.12 * q.up : q.hit ? 0.1 : 0, q.r * 1.6); u.to('head', 'py', q.up ? 0.08 * q.up : 0, q.r * 1.6); u.n.head.rotation.y = -s * 0.35 * q.run + (q.up > 0.5 ? Math.sin(q.t * 50) * 0.07 : 0); u.n.tail.rotation.y = Math.sin(q.t * 5) * 0.4; if ((q.up > 0.5 || q.hit) && Math.random() < 0.45) { const p = u.at('head', 0, -0.05, 0.5, new V3()); u.w.fx.sparks(p.x, p.y, p.z, 2, '#fff27a', 3, 2, 0.22, 0.07); } },
  fo_toaster(u, q) { legs2(u, q, 0.7); u.to('bread', 'py', q.up ? -0.22 * q.up : q.hit ? 0.16 : q.rest ? -0.26 : 0, q.r * 2); u.to('body', 'rx', q.up ? -0.26 * q.up : q.hit ? 0.14 : q.dz ? 0.3 : 0.05 * q.run, q.r); u.o.position.y = Math.abs(Math.sin(q.ph)) * 0.07 * q.run; if (q.up > 0.6 && Math.random() < 0.3) u.w.fx.smoke(u.root.position.x, u.root.position.y + 1.1, u.root.position.z, 1, '#fff2dc', 0.12, 0.16, 0.5, 0.8); },
  fo_vacuum(u, q) { const s = q.hit && q.n <= u.T.suck[0], go = q.hit && !s; for (const k of ['wheelr', 'wheell']) u.n[k].rotation.x += q.dt * (u.sp * 4 + (q.up ? 6 : 0)); u.to('hose', 'rx', q.up ? -0.65 * q.up : s ? 0.12 + Math.sin(q.t * 60) * 0.06 : go ? 0.35 : q.dz ? 0.7 : Math.sin(q.t * 3) * 0.14 - 0.08, q.r); tw(u.o.rotation, 'x', s ? -0.12 : go ? 0.2 : 0, q.r); if (s) { const y = u.root.rotation.y, p = u.root.position, T = u.T.suck; for (let k = 0; k < 2; k++) { const a = y + rand(-0.7, 0.7), d = rand(2.4, T[1]); u.w.fx.add(k ? P.SPARK : P.SMOKE, p.x + Math.sin(a) * d, rand(0.1, 0.9), p.z + Math.cos(a) * d, -Math.sin(a) * d * 2.6, 0, -Math.cos(a) * d * 2.6, k ? 0.12 : 0.22, 0.38, '#f3ead6', 0, -0.6, 2); } u.v.tele('s' + u.i, K.FAN, p.x, p.z, T[1], '#bfe6ff', q.n / T[0], { yaw: y, half: T[2] * DG, a: 0.32 }); } },
  fo_cone(u, q) { legs2(u, q, 1.0); const g = q.hit; u.to('body', 'rx', q.up ? -0.38 * q.up : g ? 0.72 : q.dz ? Math.sin(q.t * 9) * 0.2 : 0.14 * q.run, q.r); const s = Math.sin(q.ph) * 0.6 * q.run; u.to('armr', 'rx', q.up ? 0.7 * q.up : g ? -1.1 : s, q.r); u.to('arml', 'rx', q.up ? 0.7 * q.up : g ? -1.1 : -s, q.r); u.o.position.y = Math.abs(Math.sin(q.ph)) * 0.08 * q.run; if (g && !q.dz) FX.dust(u.w, u.root.position.x, u.root.position.z, 1); },
  fo_drum(u, q) { u.n.drum.rotation.x += q.dt * u.sp / 0.44; if (q.up) { const b = Math.sin(q.t * (18 + q.up * 40)) > 0 ? 1 : 0; u.q.hit = Math.max(u.q.hit, b * 0.75 * q.up); u.big = 1 + 0.16 * q.up + b * 0.03; if (Math.random() < 0.6) { const p = u.root.position; u.w.fx.sparks(p.x, p.y + 1.3, p.z, 2, '#ffb02e', 2.4, 3, 0.35, 0.08); } u.v.tele('b' + u.i, K.WARN, u.root.position.x, u.root.position.z, u.T.blast + 0.4, '#ff3a2a', q.up, { a: 0.85 }); } else u.big = 1; },
  fo_bird(u, q) { const f = Math.sin(q.t * (q.up || q.hit ? 34 : 15)) * 0.7; u.n.wingr.rotation.z = u.y0.wingr[5] - f; u.n.wingl.rotation.z = u.y0.wingl[5] + f; tw(u.o.rotation, 'x', q.up ? -0.35 * q.up : q.hit ? 0.55 : 0.12 * q.run, q.r); u.o.position.y = Math.sin(q.t * 3.4) * 0.1; },
  fo_desk(u, q) { const s = q.ph * 1.2, a = 0.5 * q.run; u.to('legfr', 'rx', Math.sin(s) * a, 1); u.to('legbl', 'rx', Math.sin(s) * a, 1); u.to('legfl', 'rx', -Math.sin(s) * a, 1); u.to('legbr', 'rx', -Math.sin(s) * a, 1); u.to('head', 'rx', q.up ? -0.5 * q.up : q.hit ? 0.3 : q.dz ? 0.5 : Math.sin(q.t * 2) * 0.08, q.r); tw(u.o.rotation, 'x', q.up ? -0.14 * q.up : q.hit ? 0.08 : 0, q.r); u.o.position.y = Math.abs(Math.sin(s)) * 0.05 * q.run; if (q.hit) FX.dust(u.w, u.root.position.x, u.root.position.z, 1); },
  fo_chalk(u, q) { const g = q.hit ? (q.n / u.T.gap) | 0 : -1; for (let i = 0; i < 3; i++) { const on = g === i, c = 'c' + i; u.to(c, 'pz', on ? -0.16 : q.up ? -0.05 * q.up : 0, on ? 1 : q.r * 0.6); u.to(c, 'py', q.up ? Math.abs(Math.sin(q.t * 14 + i)) * 0.06 : Math.abs(Math.sin(q.ph + i * 2)) * 0.05 * q.run, 1); u.n[c].rotation.y = Math.sin(q.t * 1.7 + i * 2) * 0.16 * (q.up || q.hit ? 0 : 1); } tw(u.o.rotation, 'x', q.up ? -0.1 * q.up : 0, q.r); if (q.run > 0.3 && Math.random() < 0.1) FX.dust(u.w, u.root.position.x, u.root.position.z, 1, '#ffffff'); },
  // おもちゃの国
  fo_mouse(u, q) { // 構え＝ネジが巻かれて、車輪が空まわり。走った後は、ネジが切れて休む
    const go = q.hit && !q.dz, p = u.root.position, y = u.root.rotation.y; for (const k of ['wheelr', 'wheell']) u.n[k].rotation.x += q.dt * (u.sp * 5 + (q.up ? 26 * q.up : 0)); u.n.key.rotation.z += q.dt * (q.up ? 20 * q.up : go ? -26 : q.rest || q.dz ? -0.6 : -3);
    u.to('body', 'rx', q.up ? -0.2 * q.up : go ? 0.12 : q.rest ? 0.1 + Math.max(0, Math.sin(q.t * 3)) * 0.04 : q.dz ? 0.18 : Math.sin(q.t * 3) * 0.03, q.r); u.o.position.y = q.up ? Math.abs(Math.sin(q.t * 45)) * 0.03 * q.up : Math.abs(Math.sin(q.ph * 1.4)) * 0.03 * q.run; u.n.tail.rotation.y = Math.sin(q.t * (go ? 24 : q.up ? 16 : 4.5)) * (go ? 0.25 : 0.5);
    if ((q.up > 0.4 || go) && Math.random() < 0.6) u.w.fx.smoke(p.x - Math.sin(y) * 0.5, p.y + 0.1, p.z - Math.cos(y) * 0.5, 1, '#e8dcd6', 0.2, 0.22, 0.4, 0.5); if (q.up && ((q.n | 0) % 7) === 0 && u.rt !== (q.n | 0)) { u.rt = q.n | 0; u.w.snd('ratchet1', 0.5 * u.v.vol(p)); }
  },
  fo_soldier(u, q) { // コルク銃を構えて、3発つづけて撃つ
    const s = Math.sin(q.ph), k = q.hit ? clamp(1 - (q.n % u.T.gap) / 7, 0, 1) * (q.n < u.T.gap * u.T.n ? 1 : 0) : 0; legs2(u, q, 0.85); u.to('armr', 'rx', q.up ? -0.16 * q.up : q.hit ? -0.12 - 0.4 * k : s * 0.12 * q.run, q.r * (q.hit ? 3 : 1)); u.to('arml', 'rx', q.up || q.hit ? -0.1 : -s * 0.12 * q.run, q.r); u.to('head', 'rx', q.up ? 0.16 * q.up : q.dz ? 0.4 : 0, q.r); u.to('body', 'rx', q.hit ? -0.12 * k : q.up ? 0.06 : q.dz ? 0.3 : -0.03 * q.run, q.r * (q.hit ? 3 : 1)); u.to('body', 'rz', s * 0.07 * q.run, q.r); u.o.position.y = Math.abs(Math.cos(q.ph)) * 0.05 * q.run;
  },
  fo_bear(u, q) { // 腕を広げて引きよせ、とびついて、だきしめる
    const T = u.T.suck, s = q.hit && q.n <= T[0], go = q.hit && !s && !q.dz, p = u.root.position, op = q.up ? 0.95 * q.up : s ? 0.72 + Math.sin(q.t * 10) * 0.26 : go ? -0.5 : q.dz ? 0.35 : 0.08 + Math.sin(q.ph) * 0.12 * q.run; legs2(u, q, 0.8); u.to('armr', 'ry', -op, q.r * (go ? 2.4 : 1.2)); u.to('arml', 'ry', op, q.r * (go ? 2.4 : 1.2)); u.to('body', 'rx', q.up ? -0.18 * q.up : s ? 0.1 : go ? 0.34 : q.dz ? 0.3 : 0.03, q.r); u.to('body', 'rz', Math.sin(q.ph) * 0.12 * q.run + (s ? Math.sin(q.t * 10) * 0.05 : 0), q.r); u.to('head', 'rx', q.dz ? 0.35 : s ? -0.12 : 0, q.r); u.o.position.y = Math.abs(Math.sin(q.ph)) * 0.08 * q.run;
    if (s) { const y = u.root.rotation.y; for (let k = 0; k < 2; k++) { const a = y + rand(-0.7, 0.7), d = rand(2.4, T[1]); u.w.fx.add(k ? P.STAR : P.SMOKE, p.x + Math.sin(a) * d, p.y + rand(0.2, 1.3), p.z + Math.cos(a) * d, -Math.sin(a) * d * 2.5, 0, -Math.cos(a) * d * 2.5, k ? 0.13 : 0.2, 0.38, k ? '#ffb0d4' : '#fff0f6', 0, -0.5, 2); } u.v.tele('s' + u.i, K.FAN, p.x, p.z, T[1], '#ffb0d4', q.n / T[0], { yaw: y, half: T[2] * DG, a: 0.34 }); }
  },
  // 楽器の森
  fo_maraca(u, q) { // しっぽのマラカスを鳴らしてから、とびかかる
    const s = Math.sin(q.ph * 1.2), sh = q.up ? Math.sin(q.t * 44) * q.up : q.dz ? 0 : Math.sin(q.t * 44) * Math.max(0, Math.sin(q.t * 1.3) - 0.93) * 8, p = u.root.position; u.o.rotation.y = s * 0.22 * q.run; tw(u.o.rotation, 'x', q.up ? -0.13 * q.up : q.hit ? 0.5 : 0, q.r * 1.6); u.to('head', 'rx', q.up ? -0.42 * q.up : q.hit ? 0.35 : q.dz ? 0.7 : Math.sin(q.t * 2) * 0.08, q.r); u.to('head', 'py', q.up ? 0.12 * q.up : q.dz ? -0.12 : 0, q.r); u.to('head', 'pz', q.up ? -0.12 * q.up : q.hit ? 0.18 : 0, q.r * 1.6); u.to('jaw', 'rx', q.up ? 0.6 * q.up : q.hit ? (q.n < 8 ? 0.8 : 0.05) : q.dz ? 0.35 : 0.04, q.r * 1.8);
    u.n.head.rotation.y = -s * 0.32 * q.run + sh * 0.08; u.n.tail.rotation.z = u.y0.tail[5] + sh * 0.45 + Math.sin(q.t * 3.4) * 0.12; u.n.tail.rotation.x = u.y0.tail[3] + (q.dz ? 0.8 : 0); if (q.up && ((q.n | 0) % 8) === 0 && u.rt !== (q.n | 0)) { u.rt = q.n | 0; u.w.snd('maraca', 0.7 * u.v.vol(p)); const c = u.at('tail', 0, 0.6, 0, _v2); u.w.fx.notes(c.x, c.y, c.z, 1, ['#ff6a4a', '#ffd84d'], 0.8, 0.17); }
  },
  fo_rappa(u, q) { // 大きく息をすって、音ぷを3方向へ、2回ふく
    const T = u.T, g = q.hit ? (q.n - 1) % T.gap : 0, k = q.hit && q.n < 1 + T.gap * T.n ? clamp(1 - g / 9, 0, 1) : 0, in2 = q.hit && q.n < 1 + T.gap * (T.n - 1) ? clamp((g - 9) / (T.gap - 11), 0, 1) : 0, up = Math.max(q.up, in2), f = 1 + 0.16 * up; legs2(u, q, 0.9); u.big = f - 0.06 * k; u.to('head', 'rx', up ? -0.38 * up : k ? 0.18 * k : q.dz ? 0.7 : Math.sin(q.t * 2.1) * 0.07, q.r * (q.hit ? 3 : 1)); u.to('head', 'pz', up ? -0.08 * up : 0.16 * k, q.r * 3); u.to('head', 'ry', q.up || q.hit || q.dz ? 0 : Math.sin(q.t * 1.1) * 0.2, q.r);
    const fl = Math.sin(q.t * (up ? 20 : 3)) * (up ? 0.12 : 0.07); u.to('leafr', 'rz', (q.dz ? 0.5 : -0.35 * up - 0.3 * k) + fl, q.r * 2); u.to('leafl', 'rz', (q.dz ? -0.5 : 0.35 * up + 0.3 * k) - fl, q.r * 2); u.to('body', 'rx', up ? -0.15 * up : k ? 0.16 * k : q.dz ? 0.3 : 0.05 * q.run, q.r * (q.hit ? 3 : 1)); u.to('body', 'rz', Math.sin(q.ph) * 0.1 * q.run, q.r); u.o.position.y = Math.abs(Math.sin(q.ph)) * 0.07 * q.run;
  },
  fo_tanuki(u, q) { // ばちをふり上げて、おなかの太鼓を「ドン」。輪が広がる
    const T = u.T, p = u.root.position, c = q.hit ? Math.floor((q.n - 1) / T.gap) : 0, g = q.hit ? q.n - 1 - c * T.gap : 0, more = q.hit && c < T.n - 1, dn = q.up > 0.88 ? (q.up - 0.88) / 0.12 : 0, w = q.up ? ease(Math.min(1, q.up * 1.3)) * (1 - dn) : more && g > 8 ? ease(clamp((g - 8) / 11, 0, 1)) * (1 - clamp((g - 22) / 4, 0, 1)) : 0, k = q.hit && c < T.n ? clamp(1 - g / 9, 0, 1) : dn;
    legs2(u, q, 0.8); const s = Math.sin(q.ph) * 0.35 * q.run, a = -1.65 * w + 0.28 * k; u.to('armr', 'rx', q.dz ? 0.5 : w || k ? a : s, q.r * 3); u.to('arml', 'rx', q.dz ? 0.5 : w || k ? a : -s, q.r * 3); u.to('body', 'rx', q.dz ? 0.3 : -0.18 * w + 0.12 * k, q.r * 2); u.to('body', 'rz', Math.sin(q.ph) * 0.13 * q.run, q.r); u.to('head', 'rx', q.dz ? 0.4 : -0.16 * w + 0.1 * k, q.r * 2); u.n.tail.rotation.y = u.y0.tail[4] + Math.sin(q.t * (w ? 13 : 4)) * 0.35; u.o.position.y = Math.abs(Math.sin(q.ph)) * 0.08 * q.run + 0.1 * w;
    if (q.up) u.v.tele('r' + u.i, K.WARN, p.x, p.z, 1.15 + T.life * 0.13, '#ff3a2a', q.up, { a: 0.6 });
  },
  // 和風の庭
  fo_kame(u, q) { // かわらガメ：頭をひっこめて、こうらで守る。回りながら突っこみ、つかれると頭が出る（この時だけ、前からも効く）
    const go = q.hit && !q.dz, out = q.rest || q.st > 0, p = u.root.position, s = q.ph * 1.2, a = 0.6 * q.run, c = u.n.shell; u.hd = mix(u.hd == null ? 1 : u.hd, out ? 1 : q.up || go ? 0 : 0.24, Math.min(1, q.r * (out ? 0.7 : 1.4))); u.to('head', 'pz', -0.5 * (1 - u.hd), 1); u.n.head.scale.setScalar(0.55 + 0.45 * u.hd); u.to('head', 'rx', q.dz ? 0.35 + Math.sin(q.t * 5) * 0.1 : out ? 0.12 + Math.sin(q.t * 9) * 0.09 : Math.sin(q.t * 2) * 0.05, q.r);
    for (const [k, m] of [['legr', 1], ['legbl', 1], ['legl', -1], ['legbr', -1]]) { u.to(k, 'rx', Math.sin(s) * a * m, 1); u.to(k, 'py', go ? 0.16 : q.up ? 0.07 * q.up : 0, q.r); } if (go || q.up) c.rotation.y += q.dt * (go ? 27 : 24 * q.up * q.up); else { c.rotation.y = ((c.rotation.y + PI) % TAU) - PI; tw(c.rotation, 'y', 0, q.r * 0.7); }
    u.to('body', 'rx', q.up ? -0.12 * q.up : go ? 0.05 : out ? 0.07 : 0, q.r); u.to('body', 'rz', Math.sin(s) * 0.05 * q.run + (go ? Math.sin(q.t * 22) * 0.05 : 0), q.r); u.n.tail.rotation.y = Math.sin(q.t * 6) * 0.4; u.o.position.y = Math.abs(Math.sin(s)) * 0.03 * q.run - (q.up ? 0.07 * q.up : go ? 0.08 : 0); if (go) { FX.dust(u.w, p.x, p.z, 1, '#cfd8dd'); if (Math.random() < 0.6) { const b = Math.random() * TAU; u.w.fx.sparks(p.x + Math.sin(b) * 0.7, p.y + 0.25, p.z + Math.cos(b) * 0.7, 2, '#ffd35a', 4, 2, 0.25, 0.08); } } else if (q.up > 0.5 && Math.random() < 0.4) FX.dust(u.w, p.x, p.z, 1);
  },
  fo_chochin(u, q) { // ちょうちんオバケ：口を大きく開けて、火の玉を3つはく
    const T = u.T, f = u.w.fx, g = q.hit ? q.n % T.gap : 99, k = q.hit && q.n < T.gap * T.n + 2 ? clamp(1 - g / 9, 0, 1) : 0, o = q.up ? ease(q.up) : k ? 0.55 + 0.45 * k : q.dz ? 0.4 : 0.1 + Math.max(0, Math.sin(q.t * 1.7)) * 0.16; u.to('top', 'rx', -0.72 * o, q.r * 2); u.to('bot', 'rx', 0.42 * o, q.r * 2); u.to('tongue', 'rx', k ? -0.6 * k : Math.sin(q.t * 5) * 0.16 + (q.dz ? 0.5 : 0), q.r * 1.6);
    const h = Math.sin(q.t * (q.up ? 15 : 3.6)) * 0.32; u.to('handr', 'rz', (q.up ? -0.7 * q.up : q.dz ? 0.7 : 0) + h, q.r * 1.5); u.to('handl', 'rz', (q.up ? 0.7 * q.up : q.dz ? -0.7 : 0) - h, q.r * 1.5); u.n.tail.rotation.x = u.y0.tail[3] + Math.sin(q.t * 6) * 0.2 + 0.4 * q.run; u.n.tail.rotation.z = Math.sin(q.t * 4.3) * 0.16; u.n.tail.scale.y = 1 + Math.sin(q.t * 17) * 0.1;
    tw(u.o.rotation, 'x', q.up ? -0.3 * q.up : k ? 0.34 * k : q.dz ? 0.3 : 0.16 * q.run, q.r * 1.4); tw(u.o.rotation, 'z', Math.sin(q.t * 1.9) * 0.12, q.r); u.o.position.y = Math.sin(q.t * 2.6) * 0.15; if (q.up > 0.3 && Math.random() < 0.6) { const c = u.at('bot', rand(-0.15, 0.15), 0.1, 0.8, _v2); f.add(P.GLOW, c.x, c.y, c.z, 0, rand(0.4, 1.4), 0, rand(0.14, 0.3) * (0.5 + q.up), 0.3, Math.random() < 0.5 ? '#ff7a1f' : '#ffd84d', 0, -0.4); } if (Math.random() < 0.3) { const c = u.at('tail', 0, -0.35, -0.12, _v2); f.add(P.GLOW, c.x, c.y, c.z, 0, -0.5, 0, 0.2, 0.45, '#5fd8ff', 0, -0.4); }
  },
  fo_chahako(u, q) { // 茶運び人形：おぼんをふり上げて、熱いお茶を投げる。投げたあとは、おじぎ
    for (const k of ['wheelr', 'wheell']) u.n[k].rotation.x += q.dt * u.sp * 9; u.n.key.rotation.z += q.dt * (q.dz ? 0.5 : q.up ? 16 * q.up : 2.2 + u.sp * 2); const bow = q.rest ? Math.sin(clamp((q.n - 10) / 60, 0, 1) * PI) : 0, cup = !(q.hit && q.n > 1) && !(q.rest && q.n < 70); u.n.cup.visible = cup;
    u.to('arms', 'rx', q.up ? -1.0 * ease(q.up) : q.hit ? 0.55 : q.dz ? 0.6 : Math.sin(q.t * 3) * 0.03, q.r * (q.hit ? 3 : 1.2)); u.to('head', 'rx', q.up ? -0.12 * q.up : q.dz ? 0.45 : bow * 0.35 + Math.sin(q.t * 2.2) * 0.05, q.r); u.to('head', 'ry', q.up || q.hit || q.dz || q.rest ? 0 : Math.sin(q.t * 1.1) * 0.3, q.r); u.to('body', 'rx', q.up ? -0.22 * q.up : q.hit ? 0.3 : q.dz ? 0.25 : 0.55 * bow + 0.05 * q.run, q.r * (q.hit ? 2 : 1)); u.to('body', 'rz', Math.sin(q.ph * 0.9) * 0.06 * q.run + (q.up > 0.6 ? Math.sin(q.t * 40) * 0.03 : 0), q.r);
    if (cup && Math.random() < (q.up ? 0.4 : 0.1)) { const c = u.at('cup', 0, 0.2, 0, _v2); u.w.fx.smoke(c.x, c.y, c.z, 1, '#ffffff', 0.05, 0.13, 0.6, 0.9); } if (q.up && ((q.n | 0) % 8) === 0 && u.rt !== (q.n | 0)) { u.rt = q.n | 0; u.w.snd('ratchet1', 0.5 * u.v.vol(u.root.position)); }
  },
  any(u, q) { // 専用の動きを書いていない、新しい形の敵
    const T = u.T, p = u.root.position; legs2(u, q, 0.8); u.o.position.y = Math.abs(Math.sin(q.ph)) * 0.08 * q.run; tw(u.o.rotation, 'x', q.up ? -0.3 * q.up : q.hit ? 0.4 : q.dz ? 0.25 : 0.08 * q.run, q.r * 1.4); tw(u.o.rotation, 'z', Math.sin(q.ph) * 0.1 * q.run, q.r);
    if (T.how === 'bomb') { u.big = 1 + 0.16 * q.up; if (q.up) { u.q.hit = Math.max(u.q.hit, Math.sin(q.t * (18 + q.up * 40)) > 0 ? 0.75 * q.up : 0); u.v.tele('b' + u.i, K.WARN, p.x, p.z, T.blast + 0.4, '#ff3a2a', q.up, { a: 0.85 }); } }
    if (T.how === 'suck' && q.hit && q.n <= T.suck[0]) u.v.tele('s' + u.i, K.FAN, p.x, p.z, T.suck[1], '#bfe6ff', q.n / T.suck[0], { yaw: u.root.rotation.y, half: T.suck[2] * DG, a: 0.32 });
  },
  fo_bucket(u, q) { legs2(u, q, 0.9); u.to('body', 'rx', q.up ? -0.6 * q.up : q.hit ? 0.75 : q.dz ? 0.4 : Math.sin(q.ph) * 0.08 * q.run, q.r * (q.hit ? 2 : 1)); u.to('body', 'rz', Math.sin(q.ph) * 0.1 * q.run, q.r); u.o.position.y = Math.abs(Math.sin(q.ph)) * 0.06 * q.run; },
};
const tw = (o, k, v, r) => { o[k] += (v - o[k]) * Math.min(1, r); };
class Foe extends Mob {
  constructor(v, i, S) {
    super(v, i, S); const k = this.T.key, q = (this.q = this.mat('#ffd24a')); this.big = 1; this.pose = FOE_POSE[k] || (G.models[k] ? FOE_POSE.any : FOE_POSE[SPARE_FOE[this.T.how]]); this.o = cloneModel(k, false, q); this.h = new THREE.Box3().setFromObject(this.o).max.y; this.sq.add(this.o); this.nodes(this.o); this.root.rotation.y = (S[ent(i) + E.DIR] / TURN) * TAU;
    if (this.T.tail) { this.tail = [0, 1].map(() => { const o = cloneModel(this.T.tail, false, q), n = nodesOf(o); v.w.deck.add(o); return { o, n, d: this.root.rotation.y }; }); this.path = []; }
    this.bar = new THREE.Mesh(barGeo, BAR()); this.bar.renderOrder = 30; this.bar.visible = false; this.bar.scale.set(1.15, 0.15, 1); v.w.deck.add(this.bar);
  }
  extra() { if (this.tail) for (const t of this.tail) t.o.removeFromParent(); }
  hit(slot, x, z, dmg) { this.q.hit = 1; this.kick(x, z, clamp(dmg / 9, 2, 9)); this.sv -= clamp(dmg / 16, 1, 6); }
  see() { this.sv += 7; const p = this.root.position; this.w.num(p.x, p.y + this.h + 0.55, p.z, '！', 'see'); }
  frame(dt, S, e, a, x, y, z, yaw) {
    const T = this.T, act = S[e + E.ACT], n = S[e + E.AF] + a, st = S[e + E.STUN], sp = Math.hypot(S[e + E.VX], S[e + E.VZ]), w = this.w; this.t += dt; this.sp += (sp - this.sp) * Math.min(1, dt * 10); this.ph += this.sp * dt * 2.7; this.born = Math.min(1, this.born + dt * 3); if (this.v.ground) this.gy += (this.v.ground(x, z) - this.gy) * Math.min(1, dt * 14);
    this.root.position.set(x, y + this.gy, z); this.root.rotation.y = yaw; const far = w.cam.position.distanceToSquared(this.root.position), dz = st > 24; this.root.visible = far < 58 * 58; if (this.tail) for (const t of this.tail) t.o.visible = this.root.visible; if (!this.root.visible) { this.bar.visible = false; return; }
    if (far < 30 * 30) this.pose(this, { dt, r: dt * 15, t: this.t, ph: this.ph, run: clamp(this.sp / T.spd, 0, 1.3), n, up: act === FA.UP ? clamp(n / T.st[0], 0.001, 1) : 0, hit: act === FA.HIT, rest: act === FA.REST, dz, st });
    if (dz) this.dizzy(dt, this.h + 0.25, 0.42); this.spring(dt); const s = outB(this.born) * this.big, k = 1 + this.s; this.sq.scale.set(s / Math.sqrt(k), s * k, s / Math.sqrt(k)); this.sq.rotation.set(this.kx, 0, this.kz);
    if (act === FA.UP && (T.how === 'rush' || T.how === 'bite')) { const L = (T.how === 'rush' ? 4.4 : T.go) + 0.9; this.v.tele('l' + this.i, K.LINE, x + Math.sin(yaw) * (L / 2 + 0.2), z + Math.cos(yaw) * (L / 2 + 0.2), L / 2, '#ff4a35', clamp(n / T.st[0], 0, 1), { yaw, w: T.r + 0.35, a: 0.7 }); }
    if (this.tail) { const H0 = this.path, l = H0[H0.length - 1]; if (!l || Math.hypot(l[0] - x, l[1] - z) > 0.08) { H0.push([x, z]); if (H0.length > 60) H0.shift(); } this.tail.forEach((t, j) => { let d = (j + 1) * 0.92, px = x, pz = z; for (let i = H0.length - 1; i >= 0 && d > 0; i--) { const g = Math.hypot(H0[i][0] - px, H0[i][1] - pz) || 1e-5, m = Math.min(1, d / g); px += (H0[i][0] - px) * m; pz += (H0[i][1] - pz) * m; d -= g; } if (d > 0) { px -= Math.sin(yaw) * d; pz -= Math.cos(yaw) * d; } const o = t.o, f = j ? this.tail[0].o.position : this.root.position; if (Math.hypot(f.x - px, f.z - pz) > 0.05) t.d = Math.atan2(f.x - px, f.z - pz); o.position.set(px, this.gy + Math.abs(Math.sin(this.ph * 1.2 - j - 1)) * 0.05 * clamp(this.sp / 2, 0, 1), pz); o.rotation.y = t.d; o.scale.setScalar(s); const g = Math.sin(this.ph * 1.2 - (j + 1) * 1.3) * 0.5 * clamp(this.sp / 3, 0, 1); for (const [k2, m] of [['legfr', 1], ['legbl', 1], ['legfl', -1], ['legbr', -1]]) if (t.n[k2]) t.n[k2].rotation.x = g * m; }); }
    this.hurtT -= dt; this.g += (this.k - this.g) * Math.min(1, dt * 5); const on = this.k < 0.999 && (this.hurtT > 0 || far < 14 * 14); this.bar.visible = on; if (on) { this.bar.position.set(x, y + this.gy + this.h + 0.32, z); this.bar.quaternion.copy(w.cam.quaternion); this.bar.material.uniforms.k.value = this.k; this.bar.material.uniforms.g.value = this.g; }
  }
  die(A, e, by) { // たおれた。はじけ飛んでからバラバラに
    this.bar.visible = false; const p = this.root.position, T = this.T; if (A[e + E.HP] > 0) { FX.boom(this.w, p.x, p.y, p.z, T.blast || 2, '#ff9a2e', this.v.vol(p)); this.dead = { t: 9 }; return; }
    let dx = p.x - (by ? by.x : p.x), dz = p.z - (by ? by.z : p.z); const d = Math.hypot(dx, dz) || 1; this.dead = { t: 0, x: (dx / d) * 5, y: 7.5, z: (dz / d) * 5 }; this.flashAll(1); this.w.fx.flash(p.x, p.y + this.h * 0.5, p.z, 0.9, '#ffffff', 0.12); this.w.snd('foedown', this.v.vol(p));
  }
  deadFrame(dt) {
    const d = this.dead, p = this.root.position; d.t += dt; if (d.t < 0.4) { p.x += d.x * dt; p.y += d.y * dt; p.z += d.z * dt; d.y -= 22 * dt; this.sq.rotation.x -= dt * 13; this.sq.rotation.z += dt * 5; this.sq.scale.multiplyScalar(1 - dt * 0.8); for (const q of this.mats) q.fx.x = 0.35 + 0.35 * Math.sin(d.t * 60); return; }
    const w = this.w, f = w.fx, c = FOE_COL[this.T.key] || ['#cfd8dd', '#ffd84d']; if (d.t < 8) { f.flash(p.x, p.y + 0.4, p.z, 1.15, '#fff2c0', 0.18); f.chips(p.x, p.y + 0.4, p.z, 18, c, 5.5, 6, 0.13, 1.2); f.stars(p.x, p.y + 0.5, p.z, 6, '#ffe14a', 4.5); f.smoke(p.x, p.y + 0.3, p.z, 7, '#efe6d6', 0.5, 0.5, 0.7, 1); f.add(P.RING, p.x, p.y + 0.4, p.z, 0, 0, 0, 0.7, 0.3, '#ffe2a0', 0, 2.4); if (this.tail) for (const t of this.tail) { const o = t.o.position; f.chips(o.x, o.y + 0.5, o.z, 10, c, 4, 5, 0.12, 1.1); f.smoke(o.x, o.y + 0.4, o.z, 4, '#efe6d6', 0.4, 0.45, 0.6, 1); } w.shake(0.12 * this.v.vol(p)); w.snd('foepop', this.v.vol(p)); } this.gone = true;
  }
}

// ---------- ボス ----------
const PARTN = { fridge: [['armr'], ['arml'], ['helm'], []], crane: [['boom'], ['arml'], ['head'], []], anatomy: [['armr'], ['arml'], ['head'], ['legl']], general: [['armr'], ['arml'], ['hat'], []], piano: [['armr'], ['arml'], ['head'], []], musha: [['armr'], ['arml'], ['helm'], []] }, MATS = ['matb', 'matc', 'mata', 'matd']; // 武者の畳（後ろの物から、先にこわれる）
const HITY = { fridge: [2.3, 2.3, 3.9, 0.7, 2.1], crane: [2.6, 2.2, 3.1, 0.7, 1.8], anatomy: [2.5, 2.5, 3.4, 0.9, 2.2], general: [2.0, 1.9, 3.7, 0.7, 1.8], piano: [2.2, 2.2, 3.2, 0.7, 1.6], musha: [2.6, 2.6, 4.2, 0.7, 2.2] };
class BossV extends Mob {
  constructor(v, i, S) {
    super(v, i, S); const T = this.T, ai = T.ai, w = this.w, gl = { fridge: '#58e8ff', crane: '#ff9a2e', general: '#ffd84d', piano: '#c79bff', musha: '#ff8a3a' }[ai] || '#ff5a4a'; this.ai = ai; this.gl = gl; this.body = this.mat(gl); this.o = cloneModel(T.key, false, this.body); this.sq.add(this.o); this.nodes(this.o); this.h = { anatomy: 3.96, fridge: 5.1, general: 4.4, piano: 4.7, musha: 4.9 }[ai] || 4.2; this.root.rotation.y = (S[ent(i) + E.DIR] / TURN) * TAU; this.tq = 0; this.fr = 0;
    this.P = PARTN[ai].map((L) => { const q = this.mat(gl); for (const k of L) this.n[k].traverse((m) => { if (m.isMesh) m.material = m.userData.glow ? q.g : q.m; }); return { q, L, on: true }; });
    if (ai === 'crane') { const q = (this.bq = this.mat(gl)); this.ball = cloneModel('bo_ball', false, q); w.deck.add(this.ball); this.chain = new Chain(w, 12, 0.8); this.bp = null; this.bv = new V3(); this.spin = 0; }
    this.extra = () => { if (this.ball) { this.ball.removeFromParent(); this.chain.dispose(); } if (this.held) this.held.o.removeFromParent(); };
  }
  hit(slot, x, z, dmg) { const q = slot >= 0 && this.P[slot] && this.P[slot].L.length ? this.P[slot].q : this.body; q.hit = 1; if (q !== this.body) this.body.hit = Math.max(this.body.hit, 0.25); this.kick(x, z, clamp(dmg / 40, 0.5, 2.4)); }
  hitY(slot) { return HITY[this.ai][slot < 0 ? 4 : slot]; }
  hand(out = new V3()) { return this.ai === 'piano' ? this.at('body', 0, 0.55, 1.25, out) : this.ai === 'musha' ? this.at('str', 0, 0, 1.1, out) : this.ai === 'general' ? this.at('gun', 0, 0, 1.05, out) : this.ai === 'crane' ? this.at('arml', 0.1, -1.05, 1.3, out) : this.at(this.hk || 'forer', 0, -0.7, 0.1, out); }
  // 部位が外れて飛んでいく
  fling(k, pw = 1) {
    const nd = this.n[k]; if (!nd || !nd.visible) return; nd.updateWorldMatrix(true, true); const g = grp(this.w.deck), c = nd.clone(); nd.matrixWorld.decompose(g.position, g.quaternion, g.scale); c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); g.add(c); nd.visible = false;
    const p = this.root.position, a = Math.atan2(g.position.x - p.x, g.position.z - p.z) + rand(-0.5, 0.5), v = new V3(Math.sin(a) * 5 * pw, rand(6, 9) * pw, Math.cos(a) * 5 * pw), s = new V3(rand(-7, 7), rand(-5, 5), rand(-7, 7)), sc = g.scale.x; let nb = 0;
    this.v.temp.push({ t: 0, d: 3, go: (q, dt) => { v.y -= 20 * dt; g.position.addScaledVector(v, dt); g.rotation.x += s.x * dt; g.rotation.y += s.y * dt; g.rotation.z += s.z * dt; if (g.position.y < 0.45 && v.y < 0 && Math.hypot(g.position.x, g.position.z) < 14.5) { g.position.y = 0.45; v.y *= -0.36; v.x *= 0.6; v.z *= 0.6; s.multiplyScalar(0.45); if (nb++ < 2) { this.w.snd('clank', 0.6); FX.dust(this.w, g.position.x, g.position.z, 5); } } if (q.t > 2.4) g.scale.setScalar(Math.max(0.001, sc * (1 - (q.t - 2.4) / 0.6))); if (q.t < 1.2 && Math.random() < 0.5) this.w.fx.smoke(g.position.x, g.position.y, g.position.z, 1, '#6d6458', 0.15, 0.35, 0.6); }, end: () => g.removeFromParent() });
  }
  crash(k, first) { // 部位 k がこわれた
    const p = this.P[k]; p.on = false; if (first) { for (const m of p.L) if (this.ai !== 'crane' || k) this.n[m].visible = false; return; } const c = this.at(p.L[0], 0, k === 2 ? 0.5 : -0.4, 0, new V3()), w = this.w, f = w.fx;
    f.flash(c.x, c.y, c.z, 2.2, '#ffffff', 0.13); f.flash(c.x, c.y, c.z, 2.2, '#ffb02e', 0.28); f.chips(c.x, c.y, c.z, 30, this.ai === 'fridge' ? ['#d6ecf8', '#2f6fe0', '#f4c53a'] : this.ai === 'crane' ? ['#f4b71d', '#565c63', '#e8582c'] : this.ai === 'general' ? ['#e8453c', '#ffd84d', '#3f7fd8'] : this.ai === 'piano' ? ['#5a3f9c', '#ffd84d', '#fff2dc'] : this.ai === 'musha' ? ['#cf3329', '#e8b64a', '#33468c'] : ['#d84a3f', '#ffcfa8', '#f4efe2'], 8, 8, 0.2, 1.5); f.sparks(c.x, c.y, c.z, 26, '#ffd35a', 12, 8, 0.6, 0.16); f.stars(c.x, c.y, c.z, 10, '#ffe14a', 7); f.smoke(c.x, c.y, c.z, 10, '#e9e2d4', 0.9, 0.9, 0.9, 1.2); w.mk.add(K.SHOCK, c.x, 0.05, c.z, 4, '#ffd9a0', 0.45); w.shake(0.6); w.snd('break', 1); w.snd('shatter', 0.9); this.v.freeze(0.1);
    if (this.ai === 'crane' && k === 0) p.q.burn = 0.5; else for (const m of p.L) this.fling(m);
  }
  parts(A, e, first) { this.P.forEach((p, k) => { if (p.on && this.T.parts[k] && A[e + E.D4 + k] <= 0) this.crash(k, first); else if (p.on && this.T.parts[k]) p.q.burn = clamp(0.5 - (A[e + E.D4 + k] / this.T.parts[k]) * 0.8, 0, 0.4); }); this.body.burn = clamp(0.3 - this.k * 0.6, 0, 0.26); }
  hold(k) { // 人体模型が付けた部品
    if (k === (this.held ? this.held.k : 0)) return; if (this.held) { this.held.o.removeFromParent(); this.held = null; } if (!k) return; const id = this.v.M.inst[k - 1].id, d = PARTS[id], o = grp(null), c = cloneModel(d.key, false, { m: G.sceneMatte, g: G.sceneGlow }); c.scale.setScalar(1.7); if (d.kind === 2) c.rotation.x = PI / 2; o.position.set(0, d.kind === 2 ? -0.35 : -0.95, d.kind === 2 ? 0.05 : 0.15); o.add(c); this.n[this.hk || 'forer'].add(o); this.held = { k, o, id };
  }
  frame(dt, S, e, a, x, y, z, yaw) {
    const T = this.T, act = S[e + E.ACT], n = S[e + E.AF] + a, p2 = S[e + E.D1], sp = Math.hypot(S[e + E.VX], S[e + E.VZ]); this.t += dt; this.sp += (sp - this.sp) * Math.min(1, dt * 9); this.ph += this.sp * dt * (this.ai === 'anatomy' ? 1.75 : 2.6); this.root.position.set(x, y, z); this.root.rotation.y = yaw;
    const q = { S, e, act, n, p2, dt, x, z, yaw, sx: Math.sin(yaw), sz: Math.cos(yaw), t: this.t, ph: this.ph, run: clamp(this.sp / T.spd, 0, 1.4), sc: (v) => (p2 ? Math.round(v * 0.85) : v), m: (k, ...o) => this.v.tele(k, ...o), dn: act === BA.DOWN, hu: act === BA.HURT, ro: act === BA.ROAR };
    BOSS_POSE[this.ai](this, q); if (q.dn && this.ai !== 'anatomy') this.dizzy(dt, this.h * 0.98, 1.0); this.spring(dt); const s = 1 + this.s; this.sq.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s)); this.sq.rotation.x = this.kx * 0.5; this.sq.rotation.z = this.kz * 0.5;
    if (p2 && Math.random() < 0.12) this.w.fx.smoke(x + rand(-0.8, 0.8), this.h * rand(0.4, 0.8), z + rand(-0.8, 0.8), 1, this.ai === 'fridge' ? '#e6f6ff' : this.ai === 'general' ? '#ffe9f2' : this.ai === 'piano' ? '#cdb8f4' : this.ai === 'musha' ? '#ffd9b0' : '#6d6458', 0.3, 0.45, 1, 1.4);
  }
  die() { this.dead = { t: 0, n: 0 }; this.flashAll(1); this.w.shake(0.7); this.v.freeze(0.16); this.w.snd('bossdown', 1); this.hold(0); }
  deadFrame(dt) {
    const d = this.dead, p = this.root.position, w = this.w, f = w.fx; d.t += dt; if (this.ai === 'fridge' && this.v.arena) this.v.arena.mat.userData.u.uIce.value *= Math.max(0, 1 - dt * 1.4); if (d.t < 2.2) { const k = d.t / 2.2; this.sq.rotation.set(Math.sin(d.t * 47) * 0.03 * (1 + k), 0, Math.sin(d.t * 39) * 0.04 * (1 + k)); this.sq.position.y = -0.25 * k; for (const q of this.mats) { q.fx.x = Math.max(0, Math.sin(d.t * d.t * 16) - 0.6) * (0.6 + k); q.fx.w = 0.45 * k; } this.root.rotation.y += Math.sin(d.t * 5) * 0.004; if (d.t > d.n * 0.24) { d.n++; const a = Math.random() * TAU, r = this.T.r * 1.1, y = rand(0.6, this.h * 0.85); f.flash(p.x + Math.sin(a) * r, y, p.z + Math.cos(a) * r, 1.6, '#fff2c0', 0.16); f.flash(p.x + Math.sin(a) * r, y, p.z + Math.cos(a) * r, 1.3, '#ff9a2e', 0.3); f.sparks(p.x + Math.sin(a) * r, y, p.z + Math.cos(a) * r, 14, '#ffd35a', 8, 5, 0.5, 0.13); f.smoke(p.x + Math.sin(a) * r, y, p.z + Math.cos(a) * r, 5, '#5f564e', 0.5, 0.7, 0.9, 1.6); w.shake(0.22); w.snd('boom', 0.45); } if (this.ball) { this.ball.position.y = Math.max(0.85, this.ball.position.y - dt * 6); this.chain.hide(); } return; }
    if (d.big) { if (d.t > 5.4) this.gone = true; return; } d.big = 1; for (const k of this.ai === 'fridge' ? ['doorr', 'doorl', 'helm', 'armr', 'arml', 'legr', 'legl'] : this.ai === 'crane' ? ['head', 'boom', 'arml'] : this.ai === 'general' ? ['key', 'hat', 'head', 'armr', 'arml', 'legr', 'legl'] : this.ai === 'piano' ? ['head', 'lid', 'armr', 'arml', 'legr', 'legl', 'legb'] : this.ai === 'musha' ? [...MATS, 'helm', 'head', 'flag', 'doorr', 'doorl', 'core', 'armr', 'arml', 'legr', 'legl'] : ['head', 'armr', 'arml', 'legr', 'legl', 'torso']) if (this.n[k] && this.n[k].visible) this.fling(k, 1.15); this.root.visible = false; if (this.ball) this.ball.visible = false; FX.boom(w, p.x, 1.4, p.z, 5, this.gl, 1); f.flash(p.x, 2, p.z, 7, '#ffffff', 0.3); f.stars(p.x, 2.2, p.z, 26, '#ffe14a', 9); f.chips(p.x, 2, p.z, 46, ['#cfd8dd', '#ffd84d', this.gl, '#565c63'], 11, 13, 0.24, 2); for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU; f.add(P.SMOKE, p.x, 0.5, p.z, Math.sin(a) * 15, rand(0.5, 3), Math.cos(a) * 15, rand(0.8, 1.6), rand(0.9, 1.5), i % 3 ? '#efe6d6' : '#ffcf8a', 0, 1.2, 1); } w.mk.add(K.SHOCK, p.x, 0.06, p.z, 12, '#ffe2a8', 0.8); w.shake(1); w.snd('bossbang', 1);
  }
}
const BOSS_POSE = {
  // 冷蔵庫大将
  fridge(u, q) {
    const T = u.T, { n, act, t, S, e } = q, f = u.w.fx, R = B.radius, sn = Math.sin(q.ph), ar = u.P[0].on, al = u.P[1].on; let b = 0.02 + Math.sin(t * 1.6) * 0.012, aR = sn * 0.32 * q.run, aL = -aR, door = 0, core = 0, helm = 0, y = Math.abs(Math.cos(q.ph)) * 0.09 * q.run, rz = sn * 0.055 * q.run, k = 9, ch = 0;
    if (act === 1) { const m = T.slam, up = q.sc(m.up), arm = ar || al ? 1 : 0.62; if (n < up) { const v = ease(clamp(n / (up * 0.72), 0, 1)); aR = aL = -2.8 * v; b = -0.2 * v; k = 11; } else { const v = ease(clamp((n - up - 12) / (m.rec - 12), 0, 1)); aR = aL = mix(-0.62, 0, v); b = mix(0.42, 0.02, v); y = 0; k = 34; } if (n < up + 5) q.m('b', K.FAN, q.x, q.z, T.r + m.reach * arm + R, '#ff3a2a', n / up, { yaw: q.yaw, half: m.ang * DG }); }
    else if (act === 2) { const m = T.breath, up = q.sc(m.up), L = T.r + m.reach * (u.P[2].on ? 1 : 0.65) + R; if (n < up + m.on) q.m('b', K.FAN, q.x, q.z, L, '#4ac8ff', n / up, { yaw: q.yaw, half: m.ang * DG, a: n < up ? 0.95 : 0.4 }); if (n < up) { const v = n / up; b = -0.2 * v; aR = aL = 0.5 * v; ch = v * 0.35; for (let i = 0; i < 2; i++) { const a = q.yaw + rand(-0.9, 0.9), d = rand(1.4, 3.4); f.add(P.SPARK, q.x + q.sx * 1.2 + Math.sin(a) * d, 3.4 + rand(-0.8, 0.8), q.z + q.sz * 1.2 + Math.cos(a) * d, -Math.sin(a) * d * 3, 0, -Math.cos(a) * d * 3, 0.13, 0.3, '#bff0ff'); } } else if (n < up + m.on) { b = 0.2; aR = aL = 0.7; ch = Math.sin(t * 60) * 0.02; const p = u.at('body', 0, 2.05, 1.0, new V3()); for (let i = 0; i < 5; i++) { const a = q.yaw + rand(-1, 1) * m.ang * DG * 0.85, v = rand(0.75, 1.15) * L * 2.6; f.add(i % 2 ? P.SMOKE : P.SPARK, p.x + Math.sin(a) * 0.5, p.y + rand(-0.15, 0.15), p.z + Math.cos(a) * 0.5, Math.sin(a) * v, -p.y * 2.1 + rand(-0.5, 0.8), Math.cos(a) * v, i % 2 ? 0.5 : 0.16, rand(0.35, 0.6), i % 3 ? '#e4f7ff' : '#9be4ff', 0, i % 2 ? 1.6 : 0, 2); } if (((n | 0) & 7) === 0) u.w.snd('breath', 0.5); } }
    else if (act === 3) { const m = T.ice, up = q.sc(m.up), c = (n - up) / m.gap, g = c >= 0 && c < 3 ? c % 1 : 1; aR = aL = n < up ? -2.5 * ease(n / up) : n < up + m.gap * 3 ? -2.5 + bell(g * 2) * 0.7 : 0; b = n < up ? -0.12 : 0.05; helm = Math.sin(t * 24) * 0.05; k = 14; if (Math.random() < 0.5) f.add(P.STAR, q.x + rand(-1.6, 1.6), u.h + rand(-0.2, 0.7), q.z + rand(-1.6, 1.6), 0, 1.5, 0, 0.12, 0.6, '#bff0ff'); }
    else if (act === 4) { const m = T.suck, up = q.sc(m.up), v = clamp(n / up, 0, 1); door = outB(v); core = v; b = 0.12 * v; aR = aL = 0.55 * v; ch = n > up ? Math.sin(t * 70) * 0.025 : 0; q.m('b', K.FAN, q.x, q.z, m.reach, '#9fe2ff', v, { yaw: q.yaw, half: m.ang * DG, a: 0.26 }); q.m('e', K.FAN, q.x, q.z, T.r + R + 0.45, '#ff3a2a', 1, { yaw: q.yaw, half: 0.86, a: 0.8 }); if (n > up * 0.6) for (let i = 0; i < 4; i++) { const a = q.yaw + rand(-1, 1) * m.ang * DG * 0.9, d = rand(4, m.reach), y0 = rand(0.1, 2.6); f.add(i % 2 ? P.SMOKE : P.SPARK, q.x + Math.sin(a) * d, y0, q.z + Math.cos(a) * d, -Math.sin(a) * d * 1.9, (1.8 - y0) * 1.2, -Math.cos(a) * d * 1.9, i % 2 ? 0.34 : 0.17, 0.62, i % 2 ? '#e9f8ff' : '#ffffff', 0, -0.5, 3); } if (((n | 0) % 14) === 0) u.w.snd('suck', 0.6); }
    else if (act === 7) { door = n < 40 ? Math.abs(Math.sin(n * 0.42)) * 0.12 : 0; b = n < 6 ? 0.35 : -0.05 + Math.sin(n * 0.42) * 0.08; k = 30; helm = Math.sin(n * 0.42) * 0.06; }
    else if (q.dn) { const o = clamp((S[e + E.D3] - n) / 24, 0, 1); door = o * (0.94 + Math.sin(t * 3) * 0.06); core = o; b = 0.2 * o; aR = aL = -0.25 + Math.sin(t * 2.2) * 0.06; rz = Math.sin(t * 2) * 0.05; if (Math.random() < 0.35) f.add(P.GLOW, q.x + q.sx * 1.5 + rand(-0.5, 0.5), 1.8, q.z + q.sz * 1.5 + rand(-0.5, 0.5), 0, 1.4, 0, 0.3, 0.5, '#7ff0ff'); }
    else if (q.hu) { b = -0.32 * (1 - n / 100); aR = -1.2; aL = -0.9; rz = Math.sin(n * 0.5) * 0.06; k = 18; }
    else if (q.ro) { const v = clamp(n / 34, 0, 1); b = n < 38 ? 0.3 * v : -0.32 * (1 - clamp((n - 50) / 26, 0, 1)); aR = aL = n < 38 ? 0.6 * v : -2.4; ch = Math.sin(t * 70) * 0.04 * v; k = 14; helm = Math.sin(t * 40) * 0.08; }
    const r = q.dt * k; u.to('body', 'rx', b, r); u.to('body', 'px', ch, 1); u.to('body', 'rz', rz, r); u.to('body', 'py', y, r * 2); u.to('armr', 'rx', aR, r); u.to('arml', 'rx', aL, r); u.to('armr', 'rz', act === 3 || q.ro ? 0.25 : 0, r); u.to('arml', 'rz', act === 3 || q.ro ? -0.25 : 0, r); u.to('doorr', 'ry', -2.15 * door, r * 1.6); u.to('doorl', 'ry', 2.15 * door, r * 1.6); u.to('core', 'pz', 0.72 * core, r); u.to('helm', 'ry', helm, 1); u.to('legr', 'rx', -sn * 0.4 * q.run, 1); u.to('legl', 'rx', sn * 0.4 * q.run, 1); u.n.core.scale.setScalar(1 + (core > 0.5 ? 0.12 + 0.1 * Math.sin(t * 10) : 0));
    const st = u.step; u.step = Math.sin(q.ph) > 0; if (st !== u.step && q.run > 0.3) { u.w.shake(0.09); u.w.snd('bstep', 0.6); FX.dust(u.w, q.x + (u.step ? -q.sz : q.sz) * 0.6, q.z + (u.step ? q.sx : -q.sx) * 0.6, 3, '#e9f6ff'); }
    const ar2 = u.v.arena; if (ar2) { const w = q.p2 && !(q.ro && n < 40) ? 1 : 0, v = ar2.mat.userData.u.uIce; v.value += (w - v.value) * Math.min(1, q.dt * 2.2); }
  },
  // クレーン親方
  crane(u, q) {
    const T = u.T, { n, act, t, S, e, dt } = q, f = u.w.fx, R = B.radius; let boom = 0.86, side = 0.5, arm = Math.sin(t * 1.3) * 0.06, up = 0, hd = Math.sin(t * 0.9) * 0.12, rock = 0, y = 0, k = 7, spin = null, rad = 0;
    if (act === 0 && u.sp > 0.2) { rock = Math.sin(t * 9) * 0.008; if (Math.random() < 0.2) FX.dust(u.w, q.x + rand(-1.2, 1.2), q.z + rand(-1.2, 1.2), 1); }
    if (act === 1) { const m = T.crush, U = q.sc(m.up), v = m.v * (u.P[0].on ? 1 : 0.75), L = (v * (n < U ? m.on : Math.max(0, U + m.on - n))) / 60 + T.r + m.reach + R; if (n < U + m.on) q.m('b', K.LINE, q.x + q.sx * (L / 2), q.z + q.sz * (L / 2), L / 2, '#ff3a2a', n < U ? n / U : 1, { yaw: q.yaw, w: T.r + 0.55 }); if (n < U) { rock = -0.1 * (n / U); y = Math.abs(Math.sin(t * 40)) * 0.04; for (const s of [-0.6, 0.6]) if (Math.random() < 0.6) f.smoke(q.x - q.sx * 0.9 + q.sz * s, 2.9, q.z - q.sz * 0.9 - q.sx * s, 1, '#4e4a45', 0.1, 0.35, 0.8, 2.6); boom = 0.5; } else if (n < U + m.on) { rock = 0.1; boom = 1.2; arm = -1.1; FX.dust(u.w, q.x - q.sx * 1.4 + rand(-1.2, 1.2), q.z - q.sz * 1.4 + rand(-1.2, 1.2), 3); if (((n | 0) % 5) === 0) { u.w.shake(0.08); u.w.snd('bstep', 0.5); } } }
    else if (act === 2) { const m = T.spin, U = q.sc(m.up), on = q.sc(m.on), v = clamp(n / U, 0, 1); if (n < U + on) q.m('b', K.BAND, q.x, q.z, m.R + m.r + R, '#ff3a2a', v, { half: (m.R - m.r - R) / (m.R + m.r + R) }); if (n < U + on + 14) { spin = ((n - U) / on) * 2 * TAU; rad = mix(3.2, m.R, ease(v)); boom = mix(0.86, 1.34, v); side = 0.5 * (1 - v); } arm = 0.5; hd = 0; if (n >= U && n < U + on && ((n | 0) % 12) === 0) u.w.snd('whoosh', 0.7); if (n >= U && n < U + on) rock = Math.sin(t * 30) * 0.01; }
    else if (act === 3) { const m = T.hook, U = q.sc(m.up), L = (m.v * m.life) / 60 + 0.8; if (n < U + 4) q.m('b', K.LINE, q.x + q.sx * (T.r + L / 2), q.z + q.sz * (T.r + L / 2), L / 2, '#ffb02e', n / U, { yaw: q.yaw, w: m.r + R - 0.1 }); arm = n < U ? 1.0 * ease(n / U) : n < U + 26 ? -1.35 : mix(-1.35, 0, clamp((n - U - 26) / 20, 0, 1)); k = n < U ? 9 : 22; hd = 0; }
    else if (act === 4) { const m = T.stomp; q.m('b', K.FAN, q.x, q.z, T.r + m.reach + R, '#ff3a2a', n / m.up, { yaw: q.yaw, half: m.ang * DG, a: n < m.up + 4 ? 1 : 0 }); rock = n < m.up ? -0.34 * ease(clamp(n / (m.up - 4), 0, 1)) : 0.09 * (1 - clamp((n - m.up) / 16, 0, 1)); y = n < m.up ? 0.35 * ease(clamp(n / (m.up - 4), 0, 1)) : 0; k = n < m.up ? 12 : 40; }
    else if (act === 5) { const m = T.beam, U = q.sc(m.up); arm = n < U ? -2.7 * ease(n / U) : -2.7 + Math.max(0, Math.sin(((n - U) / m.gap) * TAU)) * 0.5; boom = 0.35; hd = Math.sin(t * 8) * 0.1; k = 12; if (n < U && ((n | 0) % 16) === 0) u.w.snd('whistle', 0.6); }
    else if (q.dn) { rock = Math.sin(t * 3) * 0.02; boom = 1.5; arm = Math.sin(t * 2.4) * 0.2; hd = Math.sin(t * 4) * 0.5; up = Math.sin(t * 1.7) * 0.18; if (Math.random() < 0.4) f.smoke(q.x + rand(-0.6, 0.6), 3.6, q.z + rand(-0.6, 0.6), 1, '#4e4a45', 0.3, 0.5, 1, 1.8); }
    else if (q.hu) { rock = -0.12 * (1 - n / 100); arm = -0.8; hd = Math.sin(n * 0.6) * 0.3; }
    else if (q.ro) { const v = clamp(n / 34, 0, 1); rock = n < 38 ? 0.05 * v : -0.14 * (1 - clamp((n - 50) / 26, 0, 1)); boom = n < 38 ? 1.1 : 0.1; arm = n < 38 ? 0.6 : -2.6; y = Math.abs(Math.sin(t * 50)) * 0.05 * v; for (const s of [-0.6, 0.6]) f.smoke(q.x - q.sx * 0.9 + q.sz * s, 2.9, q.z - q.sz * 0.9 - q.sx * s, 1, n > 38 ? '#ff9a2e' : '#4e4a45', 0.1, 0.4, 0.7, 4); k = 12; }
    const r = dt * k, bent = u.P[0].on ? 0 : 0.22; u.to('boom', 'rx', boom + bent, r); u.to('boom', 'rz', side + bent * 1.4, r); u.to('arml', 'rx', arm, r); u.to('head', 'ry', hd, r); tw(u.sq.position, 'y', y, r * 2); tw(u.o.rotation, 'x', rock, r * 1.4);
    if (spin != null) { const df = spin + 0.41 - u.spin; u.spin += Math.atan2(Math.sin(df), Math.cos(df)) * (n < 16 ? 0.25 : 1); } else { u.spin = Math.atan2(Math.sin(u.spin), Math.cos(u.spin)); u.spin += (up - u.spin) * Math.min(1, dt * 4); } u.n.upper.rotation.y = u.y0.upper[4] + u.spin; if (u.thrown != null) { const h = u.n.hook; if (h) h.visible = !u.thrown; } u.thrown = false;
    // 鉄球とくさり
    const tip = u.at('boom', 0, 3.0, 0, u.tip || (u.tip = new V3())), b = u.ball.position; if (!u.bp) { u.bp = new V3(tip.x, tip.y - 1.7, tip.z); } const p = u.bp;
    if (spin != null) { const a = q.yaw + spin, m = T.spin, U = q.sc(m.up), g = clamp(n / U, 0, 1); _v.set(q.x + Math.sin(a) * rad, mix(tip.y - 1.7, 0.95, ease(g)), q.z + Math.cos(a) * rad); const c = n < 14 ? 0.18 : 1; u.bv.subVectors(_v, p).multiplyScalar(c / Math.max(dt, 0.004)); p.lerp(_v, c); if (n > U) { f.add(P.SMOKE, p.x, 0.25, p.z, 0, 0.6, 0, 0.45, 0.4, '#e0d2ba', 0, 1.2, 1); if (Math.random() < 0.5) f.sparks(p.x, 0.15, p.z, 2, '#ffd35a', 4, 2, 0.3, 0.09); } }
    else { u.bv.y -= 24 * dt; u.bv.multiplyScalar(1 - dt * 1.1); if (u.bv.length() > 22) u.bv.setLength(22); p.addScaledVector(u.bv, dt); const L = 1.75; _v.subVectors(p, tip); const d = _v.length(); if (d > L) { _v.multiplyScalar(1 / d); p.copy(tip).addScaledVector(_v, L); const o = u.bv.dot(_v); if (o > 0) u.bv.addScaledVector(_v, -o); } if (p.y < 0.86) { p.y = 0.86; if (u.bv.y < 0) u.bv.y *= -0.25; } }
    b.copy(p); u.ball.rotation.y = u.spin; u.chain.set(tip, _v2.set(p.x, p.y + 0.9, p.z).clone(), spin != null ? 0.25 : 0);
  },
  // ゼンマイ大将軍。背中のネジは、残り（U8）のとおりに回る
  general(u, q) {
    const T = u.T, { n, act, t, S, e, dt } = q, f = u.w.fx, R = B.radius, s = Math.sin(q.ph), run = q.run, nj = T.neji, left = S[e + E.D8] / nj.max, p2 = q.p2;
    let b = 0.02 + Math.sin(t * 1.6) * 0.01, rz = s * 0.09 * run, y = Math.abs(Math.cos(q.ph)) * 0.1 * run, lr = -s * 0.55 * run, ll = s * 0.55 * run, aR = s * 0.35 * run, aL = -s * 0.2 * run, fo = 0, gn = 0, hd = 0, hy = Math.sin(t * 1.1) * 0.1, hat = 0, ch = 0, bk = 0, tw2 = 0, spin = null, k = 10, kz = left * 6 * TAU, pw = left < 0.25 && !q.dn ? 1 + 0.9 * Math.sin(t * 15) : 1;
    if (act === 1) { const m = T.march, U = q.sc(m.up), c = Math.floor((n - U) / m.gap), g = n - U - c * m.gap, v = m.v * (p2 ? 1.15 : 1), L = T.r + m.reach + R, on = n < U + m.gap * m.n; hy = 0; // 足を高く上げる行進。印は、次にふむ所
      if (n < U) { const w = ease(clamp(n / (U * 0.7), 0, 1)); aR = -2.6 * w; fo = 0.5 * w; ll = -1.25 * w; b = -0.12 * w; rz = -0.1 * w; aL = 0.4 * w; k = 12; } else if (on) { const o = c % 2 ? 1 : -1, up = g < 14 ? bell(g / 15) : 0, st = g >= 14 ? 1 - (g - 14) / 10 : 0; if (o < 0) { ll = -1.3 * up; lr = 0.45 * up; } else { lr = -1.3 * up; ll = 0.45 * up; } rz = o * (0.13 * up - 0.05 * st); y = 0.16 * up - 0.12 * st; b = 0.05 + 0.12 * st; aR = -2.6 + (g >= 14 ? 0.5 * st : 0); fo = 0.5; aL = o * 0.4 * up; hat = 0.1 * up; k = 40; }
      if (on) { const go = (v * 14) / 60, now = n >= U && g >= 14 && g < 18, d = n < U ? go : g < 14 ? (v * (14 - g)) / 60 : now ? 0 : go, z = n < U + 14 ? n / (U + 14) : now ? 1 : (g < 14 ? g + m.gap - 18 : g - 18) / (m.gap - 4); if (n < U || g < 18 || c < m.n - 1) q.m('b', K.WARN, q.x + q.sx * d, q.z + q.sz * d, L, '#ff3a2a', z, { a: 0.95 }); } }
    else if (act === 2) { const m = T.saber, U = q.sc(m.up), N = p2 ? 2 : 1, L = T.r + m.reach * (u.P[0].on ? 1 : 0.6) + R, c = n > U + 14 && N > 1 ? 1 : 0, s0 = U + c * m.gap; hy = 0; aR = -1.35; fo = 2.4; aL = 0.5; k = 16; // 体ごと、こまのように1回転
      if (n < s0 + m.on) q.m('b', K.WARN, q.x, q.z, L, '#ff3a2a', c ? clamp((n - U - 14) / (m.gap - 14), 0, 1) : n / U, { a: 0.95 }); if (n < s0 - 2) { const w = ease(clamp((c ? (n - U - 14) / (m.gap - 16) : n / (U * 0.75)), 0, 1)); tw2 = -0.85 * w; b = -0.06 * w; y = -0.1 * w; if (n > s0 - 14 && Math.random() < 0.7) { const p = u.at('forer', 0, rand(0.4, 1.7), rand(0.9, 1.6), new V3()); f.add(P.STAR, p.x, p.y, p.z, 0, 0, 0, 0.2, 0.2, '#bff4ff', 0, 0, 4); } } else if (n < s0 + 16) { const w = clamp((n - s0 + 2) / 18, 0, 1); spin = -0.85 + (TAU + 0.85) * (1 - Math.pow(1 - w, 1.7)); y = 0.05; k = 50; const p = u.at('forer', 0, 1.5, 1.4, new V3()); f.add(P.SPARK, p.x, p.y, p.z, 0, 0, 0, 0.3, 0.16, '#bff4ff'); FX.dust(u.w, q.x, q.z, 1); } else { b = 0.12; aR = -0.5; fo = 0.8; } }
    else if (act === 3) { const m = T.cork, U = q.sc(m.up), c = Math.max(0, Math.floor((n - U) / m.gap) + 1), nx = c < m.n ? U + c * m.gap : 1e9, g = n < U ? 99 : (n - U) % m.gap, rc = n >= U && n < U + m.gap * m.n ? clamp(1 - g / 9, 0, 1) : 0, L = (m.v * m.life) / 60 + 0.6, w = ease(clamp(n / (U * 0.6), 0, 1)); hy = 0; aL = -1.05 * w + 0.25 * rc; gn = 1.05 * w - 0.7 * rc; b = 0.05 * w - 0.13 * rc; aR = 0.5 * w; fo = 0.3; tw2 = 0.14 * w; k = 22; bk = -0.12 * rc; if (n > U + m.gap * m.n) { aL = -0.3; gn = 0.3; k = 8; }
      if (nx < 1e8) for (const a of p2 ? [-16, 0, 16] : [0]) { const ya = q.yaw + a * DG; q.m('c' + a, K.LINE, q.x + Math.sin(ya) * (T.r + L / 2), q.z + Math.cos(ya) * (T.r + L / 2), L / 2, '#ffb02e', clamp(1 - (nx - n) / (c ? m.gap : U), 0, 1), { yaw: ya, w: m.r + R - 0.05, a: 0.8 }); } if (n < U && n > 6 && Math.random() < 0.6) { const p = u.at('gun', 0.05, 0.44, -0.17, new V3()); f.sparks(p.x, p.y, p.z, 1, '#ffd35a', 1.5, 2, 0.25, 0.06); } }
    else if (act === 4) { const m = T.rush, U = q.sc(m.up), v = m.v * (p2 ? 1.12 : 1), go = n < U ? m.on : Math.max(0, U + m.on - n), L = (v * go) / 60 + T.r + m.reach + R; hy = 0; if (n < U + m.on) q.m('b', K.LINE, q.x + q.sx * (L / 2), q.z + q.sz * (L / 2), L / 2, '#ff3a2a', n < U ? n / U : 1, { yaw: q.yaw, w: T.r + 0.5 });
      if (n < U) { const w = ease(clamp(n / (U * 0.7), 0, 1)); aR = -2.7 * w; fo = 0.4 * w; b = -0.16 * w; lr = Math.sin(t * 26) * 0.35 * w; aL = 0.4; k = 14; if (Math.random() < 0.5) FX.dust(u.w, q.x - q.sx * 0.8, q.z - q.sz * 0.8, 1); } else if (n < U + m.on) { u.ph += dt * 24; const a = Math.sin(u.ph); lr = -a * 0.95; ll = a * 0.95; aR = -1.35; fo = 2.42; aL = 0.7; b = 0.3; y = Math.abs(Math.cos(u.ph)) * 0.12; k = 34; FX.dust(u.w, q.x - q.sx, q.z - q.sz, 2); for (let i = 0; i < 2; i++) f.add(P.SPARK, q.x + rand(-1, 1), rand(0.4, 3.4), q.z + rand(-1, 1), -q.sx * 13, 0, -q.sz * 13, 0.2, 0.25, '#ffd9a0'); } else { const w = 1 - clamp((n - U - m.on) / 26, 0, 1); b = -0.22 * w; lr = -0.4 * w; ll = 0.3 * w; aR = -0.8 * w; fo = 1.2 * w; } }
    else if (act === 5) { const w = clamp(n / nj.wind, 0, 1); kz = ease(w) * 6 * TAU; b = 0.3; aR = aL = 1.1 + Math.sin(n * 0.85) * 0.25; tw2 = Math.sin(n * 0.85) * 0.12; hd = 0.2; hat = Math.abs(Math.sin(n * 0.85)) * 0.08; k = 26; pw = 0.4 + w; hy = 0; if (((n | 0) % 7) === 0 && u.rt !== (n | 0)) { u.rt = n | 0; u.w.snd('ratchet1', 1); } } // 自分でネジを巻き直す
    else if (q.dn) { const rem = S[e + E.D3] - n, o = clamp(rem / 20, 0, 1) * clamp(n / 18, 0, 1), jk = n < 34 ? Math.sin(n * 0.9) * (1 - n / 34) * 0.16 : rem < 50 ? Math.sin(t * 40) * 0.02 : 0; b = 0.44 * o + jk; hd = 0.42 * o; aR = aL = -0.42 * o; fo = 0.42 * o; gn = 0.3 * o; rz = 0.05 * o; hat = 0; hy = 0; k = 9; pw = 0.12; if (Math.random() < 0.3) f.smoke(q.x - q.sx * 1.3 + rand(-0.3, 0.3), 1.9, q.z - q.sz * 1.3 + rand(-0.3, 0.3), 1, '#f2ece4', 0.2, 0.4, 0.9, 1.5); } // ネジが切れて、かたまる
    else if (q.hu) { b = -0.3 * (1 - n / 100); aR = -1.1; aL = -0.9; rz = Math.sin(n * 0.5) * 0.08; hat = 0.2 * (1 - n / 100); hy = Math.sin(n * 0.4) * 0.3; k = 18; }
    else if (q.ro) { const v = clamp(n / 34, 0, 1); b = n < 38 ? 0.26 * v : -0.26 * (1 - clamp((n - 50) / 26, 0, 1)); aR = n < 38 ? 0.6 * v : -2.9; fo = n < 38 ? 0 : 0.3; aL = n < 38 ? 0.6 * v : -1.2; gn = n < 38 ? 0 : 0.6; ch = Math.sin(t * 70) * 0.03 * v; kz = t * 22; hat = n > 38 ? Math.abs(Math.sin(n * 0.3)) * 0.2 : 0; y = n > 38 ? Math.abs(Math.sin((n - 38) * 0.2)) * 0.22 * (1 - clamp((n - 60) / 16, 0, 1)) : 0; k = 14; pw = 2; for (const q2 of [-0.5, 0.5]) if (Math.random() < 0.5) f.smoke(q.x - q.sx * 1.1 + q.sz * q2, 2.6, q.z - q.sz * 1.1 - q.sx * q2, 1, '#fff4fa', 0.1, 0.4, 0.7, 4); }
    const r = dt * k; u.to('body', 'rx', b, r); u.to('body', 'rz', rz, r); u.to('body', 'px', ch, 1); u.to('body', 'pz', bk, r); u.to('head', 'rx', hd - b * 0.45, r); u.to('head', 'ry', hy, r); u.to('hat', 'py', hat, r * 1.4); u.to('armr', 'rx', aR, r); u.to('arml', 'rx', aL, r); u.to('armr', 'rz', q.ro || act === 1 ? -0.18 : -0.06, r); u.to('arml', 'rz', act === 5 ? -0.3 : 0.06, r); u.to('forer', 'rx', fo, r); u.to('gun', 'rx', gn, r); u.to('legr', 'rx', lr, r * 1.5); u.to('legl', 'rx', ll, r * 1.5); tw(u.sq.position, 'y', y, r * 2);
    if (spin != null) u.o.rotation.y = spin; else { const a = u.o.rotation.y; u.o.rotation.y = Math.atan2(Math.sin(a), Math.cos(a)); tw(u.o.rotation, 'y', tw2, r); }
    u.kz = u.kz == null ? kz : u.kz + (kz - u.kz) * Math.min(1, dt * 12); u.n.key.rotation.z = u.y0.key[5] + u.kz; u.n.gear.rotation.z = u.kz * 2.2; u.n.gearb.rotation.z = -u.kz * 2.75; const gp = u.body.g.userData.u.uPow; gp.value += (Math.max(0.1, pw) - gp.value) * Math.min(1, dt * 14);
    const st = u.step; u.step = Math.sin(q.ph) > 0; if (st !== u.step && run > 0.3 && act === 0) { u.w.shake(0.07); u.w.snd('bstep', 0.55); FX.dust(u.w, q.x + (u.step ? -q.sz : q.sz) * 0.5, q.z + (u.step ? q.sx : -q.sx) * 0.5, 3, '#fff0e4'); }
  },
  // 夜鳴きピアノ。床の鍵盤の「曲」は、計算（sim.js の song）が決めた場所に、光る板（PLATE）で出る
  piano(u, q) {
    const T = u.T, { n, act, t, S, e, dt, p2 } = q, f = u.w.fx, R = B.radius, s = Math.sin(q.ph), run = q.run, ar = u.P[0].on, al = u.P[1].on, idle = (i) => Math.max(0, Math.sin(t * 2.2 + i * 2.1)) * 0.07;
    let b = Math.sin(t * 1.5) * 0.012, rz = s * 0.05 * run, y = Math.abs(Math.cos(q.ph)) * 0.07 * run, lr = s * 0.4 * run, aR = Math.sin(t * 1.5) * 0.05, aL = -aR, fR = 0, fL = 0, lid = -0.03, core = 0, ped = Math.max(0, Math.sin(t * 1.1)) * 0.06, hx = Math.sin(t * 1.5 + 1) * 0.03, hz = Math.sin(t * 1.5) * 0.05, ka = idle(0), kb = idle(1), kc = idle(2), ch = 0, k = 9, pw = p2 ? 1.25 : 1, bt = p2 ? 4.4 : 2.6, cry = 0;
    if (act === 1) { // 曲：両手のしょく台で、かわるがわる鍵盤をたたく
      const m = T.song, U = q.sc(m.up), aim = S[e + E.D3] === 1, gp = Math.round((aim ? q.sc(m.gap) : 8) * (S[e + E.D6] > 0 ? 1 : 1.35)), N = aim ? m.n + (p2 ? 2 : 0) : p2 ? 7 : 14, c = Math.floor((n - U) / gp), g = n - U - c * gp, on = c >= 0 && c < N, h = on ? clamp(1 - g / Math.min(8, gp), 0, 1) : 0; cry = 1; bt = 9; pw = 1.4; k = 26;
      if (n < U) { const w = ease(clamp(n / (U * 0.7), 0, 1)); b = -0.13 * w; aR = aL = -0.5 * w; fR = fL = -0.35 * w; hx = -0.22 * w; lid = -0.35 * w; k = 12; if (Math.random() < 0.3) { const p = u.at('body', rand(-1, 1), 0.6, 1.1, new V3()); f.notes(p.x, p.y, p.z, 1, NOTEC, 1, 0.26); } } else if (on) { const o = c % 2 ? h : 0, l = c % 2 ? 0 : h; aR = -0.35 + 0.85 * o; aL = -0.35 + 0.85 * l; fR = -0.2 + 0.5 * o; fL = -0.2 + 0.5 * l; b = 0.05 + 0.05 * h; y = -0.05 * h; rz = (c % 2 ? -1 : 1) * 0.05 * h; hx = 0.1 * h; hz = (c % 2 ? -1 : 1) * 0.14; lid = -0.35 - 0.1 * h; ka = c % 3 === 0 ? 0.2 * h : 0; kb = c % 3 === 1 ? 0.2 * h : 0; kc = c % 3 === 2 ? 0.2 * h : 0; ped = 0.22 * h; } else { const w = clamp((n - U - gp * N) / 20, 0, 1); aR = aL = -0.3 + 0.3 * w; b = 0.06; hx = 0.25 * w; lid = -0.35 * (1 - w); hz = Math.sin(t * 9) * 0.05; k = 12; }
    } else if (act === 2) { // ふた：大きく開けて、バタン
      const m = T.lid, U = q.sc(m.up); if (n < U + 5) q.m('b', K.FAN, q.x, q.z, T.r + m.reach + R, '#ff3a2a', n / U, { yaw: q.yaw, half: m.ang * DG }); if (n < U - 3) { const w = ease(clamp(n / (U * 0.75), 0, 1)); lid = -1.3 * w; b = -0.24 * w; aR = aL = -0.7 * w; hx = -0.25 * w; core = 0.35 * w; y = 0.12 * w; ch = n > U * 0.6 ? Math.sin(t * 60) * 0.015 : 0; k = 13; } else { const w = 1 - clamp((n - U - 8) / (m.rec - 14), 0, 1); lid = 0; b = 0.34 * w; aR = aL = 0.75 * w; fR = fL = 0.3 * w; hx = 0.3 * w; y = -0.05 * w; ka = kb = kc = 0.16 * w; k = 40; }
    } else if (act === 3) { // ペダル：とびあがって、ふみならす。輪が広がる
      const m = T.pedal, U = q.sc(m.up), N = m.n + (p2 ? 1 : 0), c = Math.max(0, Math.ceil((n - U) / m.gap)), d = c < N ? U + c * m.gap - n : 99, g = n >= U ? (n - U) % m.gap : 99; q.m('b', K.WARN, q.x, q.z, T.r + 1.25, '#ff3a2a', d < 99 ? 1 - d / (c ? m.gap : U) : 0, { a: c < N ? 0.95 : 0 }); if (d < 17) { y = Math.sin((1 - d / 17) * PI) * 0.8; b = -0.1; lr = 0.35; aR = aL = -0.9; lid = -0.4; ped = d < 5 ? 0.4 : 0; k = 30; } else if (n < U) { const w = clamp(n / (U - 17), 0, 1); y = -0.16 * w; b = 0.1 * w; aR = aL = 0.4 * w; k = 12; } if (g < 12 && n - U < m.gap * (N - 1) + 12) { const w = 1 - g / 12; y = -0.18 * w; aR = aL = 0.5 * w; ped = 0.4 * w; ch = Math.sin(t * 70) * 0.03 * w; lid = -0.15 * Math.abs(Math.sin(g)) * w; k = 45; }
    } else if (act === 4) { // 音符：しょく台をふって、おうぎ形にとばす
      const m = T.notes, U = q.sc(m.up), c = Math.max(0, Math.floor((n - U) / m.gap) + 1), nx = c < m.n ? U + c * m.gap : 1e9, g = n < U ? 99 : (n - U) % m.gap, h = n >= U && n < U + m.gap * m.n ? clamp(1 - g / 8, 0, 1) : 0, w = ease(clamp(n < U ? n / (U * 0.7) : (g - 8) / (m.gap - 12), 0, 1)) * (nx < 1e8 ? 1 : 0), L = (m.v * m.life) / 60 + 0.6; aR = -0.75 * w + 0.6 * h; aL = -0.75 * w + 0.6 * h; fR = fL = -0.3 * w + 0.5 * h; b = -0.12 * w + 0.14 * h; hx = -0.15 * w + 0.12 * h; lid = -0.3 * w; pw = 1 + 0.5 * w; bt = 6; k = 24; ka = kb = kc = 0.12 * h;
      if (nx < 1e8) for (let i = -2; i <= 2; i++) if ((i > -1 || ar) && (i < 1 || al) && (p2 || c & 1 || i % 2 === 0)) { const ya = q.yaw + i * 17 * DG; q.m('c' + i, K.LINE, q.x + Math.sin(ya) * (T.r + L / 2), q.z + Math.cos(ya) * (T.r + L / 2), L / 2, '#ffb02e', clamp(1 - (nx - n) / (c ? m.gap : U), 0, 1), { yaw: ya, w: m.r + R - 0.1, a: 0.75 }); }
    } else if (act === 5) { // すべって体当たり：鍵盤が、だーっと鳴る
      const m = T.slide, U = q.sc(m.up), v = m.v * (p2 ? 1.12 : 1), go = n < U ? m.on : Math.max(0, U + m.on - n), L = (v * go) / 60 + T.r + m.reach + R; if (n < U + m.on) q.m('b', K.LINE, q.x + q.sx * (L / 2), q.z + q.sz * (L / 2), L / 2, '#ff3a2a', n < U ? n / U : 1, { yaw: q.yaw, w: T.r + 0.5 });
      if (n < U) { const w = ease(clamp(n / (U * 0.7), 0, 1)); b = -0.17 * w; aR = aL = -0.5 * w; hx = -0.2 * w; lr = Math.sin(t * 24) * 0.25 * w; ch = Math.sin(t * 50) * 0.02 * w; k = 13; if (Math.random() < 0.5) FX.dust(u.w, q.x - q.sx * 1.2, q.z - q.sz * 1.2, 1, '#e6dcf4'); } else if (n < U + m.on) { b = 0.16; aR = aL = 0.95; fR = fL = 0.2; hx = -0.1; lr = 0.3; rz = Math.sin(n * 0.35) * 0.05; ka = Math.max(0, Math.sin(n * 0.8)) * 0.2; kb = Math.max(0, Math.sin(n * 0.8 - 2.1)) * 0.2; kc = Math.max(0, Math.sin(n * 0.8 - 4.2)) * 0.2; k = 30; FX.dust(u.w, q.x - q.sx, q.z - q.sz, 2, '#e6dcf4'); for (let i = 0; i < 2; i++) f.add(P.SPARK, q.x + rand(-1.2, 1.2), rand(0.4, 3.4), q.z + rand(-1.2, 1.2), -q.sx * 13, 0, -q.sz * 13, 0.2, 0.25, '#d9b8ff'); if (((n | 0) & 3) === 0 && u.gl2 !== (n | 0)) { u.gl2 = n | 0; f.notes(q.x - q.sx, 1.2, q.z - q.sz, 1, NOTEC, 1, 0.26); u.w.snd('piano', 0.5, { n: [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26][((n - U) / 4) | 0] || 0 }); } } else { const w = 1 - clamp((n - U - m.on) / 26, 0, 1); b = -0.2 * w; aR = aL = -0.4 * w; hx = 0.2 * w; }
    } else if (q.dn) { // ひき終わって、ふたが開いたまま、うとうと。中の光が弱点
      const o = clamp((S[e + E.D3] - n) / 24, 0, 1) * clamp(n / 14, 0, 1), z = Math.sin(t * 1.9); hx = 1.05 * o + z * 0.06 * o; lid = -1.32 * o + z * 0.02; core = 0.82 * o + z * 0.03 * o; b = 0.1 * o; aR = aL = 0.8 * o + z * 0.05; fR = fL = 0.25 * o; y = -0.1 * o; hz = z * 0.08; pw = 0.5; bt = 0.9; k = 8; ka = kb = kc = 0.14 * o; if (Math.random() < 0.3) { const p = u.at('core', rand(-0.5, 0.5), 0.3, 0, new V3()); if (Math.random() < 0.5) f.notes(p.x, p.y, p.z, 1, ['#ffe98a', '#c9b0ff'], 0.8, 0.24); else f.add(P.STAR, p.x, p.y, p.z, rand(-1, 1), rand(1.5, 3), rand(-1, 1), 0.15, 0.9, '#ffe98a', 1.5); }
    } else if (q.hu) { const w = 1 - n / 100; b = -0.26 * w; aR = -0.9 * w; aL = -0.7 * w; hx = -0.3 * w; hz = Math.sin(n * 0.5) * 0.15 * w; lid = -0.7 * Math.abs(Math.sin(n * 0.3)) * w; rz = Math.sin(n * 0.5) * 0.06 * w; ka = Math.abs(Math.sin(n * 0.9)) * 0.18 * w; kb = Math.abs(Math.sin(n * 0.7)) * 0.18 * w; kc = Math.abs(Math.sin(n * 1.1)) * 0.18 * w; k = 18; cry = 1; }
    else if (q.ro) { const v = clamp(n / 34, 0, 1), w = 1 - clamp((n - 54) / 24, 0, 1); if (n < 38) { b = 0.16 * v; hx = 0.4 * v; aR = aL = 0.5 * v; y = -0.12 * v; } else { b = -0.22 * w; hx = -0.35 * w; aR = aL = -1.1 * w; fR = fL = -0.4 * w; lid = -1.2 * w; core = 0.4 * w; ka = Math.abs(Math.sin(n * 0.8)) * 0.2; kb = Math.abs(Math.sin(n * 1.1)) * 0.2; kc = Math.abs(Math.sin(n * 0.9)) * 0.2; if (Math.random() < 0.7) f.notes(q.x + rand(-1.5, 1.5), 3, q.z + rand(-1.5, 1.5), 1, NOTEC, 5, 0.34); } ch = Math.sin(t * 70) * 0.04 * v; k = 15; pw = 2; bt = 12; cry = 1; }
    const r = dt * k; u.to('body', 'rx', b, r); u.to('body', 'rz', rz, r); u.to('body', 'px', ch, 1); u.to('head', 'rx', hx - b * 0.4, r); u.to('head', 'rz', hz, r); u.to('armr', 'rx', aR, r); u.to('arml', 'rx', aL, r); u.to('forer', 'rx', fR, r); u.to('forel', 'rx', fL, r); u.to('lid', 'rx', lid, r * (act === 2 && n > 20 ? 2.4 : 1)); u.to('core', 'py', core, r); u.to('pedal', 'rx', ped, r * 1.5); u.to('keysa', 'rx', ka, r * 2); u.to('keysb', 'rx', kb, r * 2); u.to('keysc', 'rx', kc, r * 2); u.to('legr', 'rx', lr, r); u.to('legl', 'rx', -lr, r); u.to('legb', 'rx', lr * 0.6, r); u.to('cap', 'rz', -hz * 1.6 + Math.sin(t * 1.5) * 0.08, r); tw(u.sq.position, 'y', y, r * 2);
    u.pd = (u.pd || 0) + dt * bt; u.n.pend.rotation.z = u.y0.pend[5] + Math.sin(u.pd) * 0.5; const a = (t * 0.9) % 1; for (const [m, o] of [['tearr', 0], ['tearl', 0.45]]) { const g = cry ? (a + o) % 1 : 0; u.n[m].position.y = u.y0[m][1] - g * g * 0.55; u.n[m].scale.setScalar(cry ? Math.min(1, g * 5) * (g > 0.85 ? (1 - g) / 0.15 : 1) * 1.25 + 0.01 : 0.7); } u.n.core.scale.setScalar(1 + (core > 0.5 ? 0.1 + 0.09 * Math.sin(t * 8) : 0));
    const gp = u.body.g.userData.u.uPow; gp.value += (pw - gp.value) * Math.min(1, dt * 12); if (p2 && !q.dn && Math.random() < 0.06) f.notes(q.x + rand(-1.6, 1.6), rand(1.5, 3.8), q.z + rand(-1.6, 1.6), 1, ['#ff8fc8', '#b79aff'], 0.8, 0.24);
    const st = u.step; u.step = s > 0; if (st !== u.step && run > 0.3 && act === 0) { u.w.shake(0.07); u.w.snd('bstep', 0.4); u.w.snd('bkey', 0.3, { n: [0, 7, 3, 10, 5][(u.sn = (u.sn || 0) + 1) % 5] }); FX.dust(u.w, q.x + (u.step ? -q.sz : q.sz) * 0.9, q.z + (u.step ? q.sx : -q.sx) * 0.9, 3, '#e6dcf4'); } // 歩くたびに、低い鍵盤が鳴る
  },
  // からくり武者：前に畳を4枚立てて守る。4枚ともこわれると、よろいのとびらが開いて、中の歯車が見える
  musha(u, q) {
    const T = u.T, { n, act, t, S, e, dt, p2 } = q, f = u.w.fx, R = B.radius, s = Math.sin(q.ph), run = q.run, ar = u.P[0].on, al = u.P[1].on, wl = S[e + E.D8], left = wl > 0 ? Math.ceil(wl / (wallMax(u.v.M, T) / T.wall.n)) : 0, kr = ar ? 1 : 0.65; if (!u.op) { u.op = [0, 0, 0, 0]; u.mj = u.ry = 0; for (const k of MATS) u.n[k].rotation.order = 'YXZ'; }
    let b = 0.02 + Math.sin(t * 1.5) * 0.014, by = 0, rz = s * 0.045 * run, y = Math.abs(Math.cos(q.ph)) * 0.09 * run, lr = s * 0.42 * run, ll = -lr, aR = -0.15 + Math.sin(t * 1.5) * 0.03 - s * 0.18 * run, aL = -0.2 + Math.sin(t * 1.5 + 1) * 0.03 + s * 0.18 * run, zR = -0.06, zL = 0.06, fR = 0.05, fL = 0.2, hx = Math.sin(t * 1.5 + 1) * 0.03, hy = act ? 0 : Math.sin(t * 0.8) * 0.14, door = 0, cs = 1, pull = 0.12, arrow = 1, out = 0, k = 10, pw = p2 ? 1.25 : 1, spin = 0, jump = 0, ch = 0;
    if (act === 1) { // 大太刀のなぎ払い
      const m = T.sweep, U = q.sc(m.up); if (n < U + m.on) q.m('b', K.FAN, q.x, q.z, T.r + m.reach * kr + R, '#ff3a2a', n / U, { yaw: q.yaw, half: m.ang * DG });
      if (n < U - 2) { const w = ease(clamp(n / (U * 0.7), 0, 1)); by = -1.05 * w; b = -0.06 * w; aR = -0.75 * w; zR = -0.75 * w; fR = -0.35 * w; aL = 0.35 * w; hy = 0.8 * w; lr = 0.35 * w; ll = -0.35 * w; y = -0.1 * w; ch = n > U * 0.65 ? Math.sin(t * 60) * 0.015 : 0; k = 12; } else { const w = 1 - clamp((n - U - 14) / (m.rec - 20), 0, 1); by = 1.25 * w; b = 0.18 * w; aR = -0.35 * w; zR = -0.35 * w; fR = 1.3 * w; aL = -0.5 * w; zL = 0.5 * w; hy = -0.7 * w; lr = -0.4 * w; ll = 0.4 * w; y = -0.16 * w; k = 30; }
    } else if (act === 2) { // 弓：つづけて撃つ
      const m = T.bow, U = q.sc(m.up), c = Math.max(0, Math.floor((n - U) / m.gap) + 1), nx = c < m.n ? U + c * m.gap : 1e9, g = n < U ? 99 : (n - U) % m.gap, more = nx < 1e8, d = more ? clamp(n < U ? (n - 8) / (U - 12) : (g - 6) / (m.gap - 9), 0, 1) : 0, h = n >= U && n < U + m.gap * m.n ? clamp(1 - g / 8, 0, 1) : 0, w = ease(clamp(n / 14, 0, 1)) * (1 - clamp((n - U - m.gap * (m.n - 1) - 14) / 20, 0, 1)), L = (m.v * m.life) / 60 + 0.6;
      aL = -1.1 * w - 0.1 * h; fL = 0.2 + 0.9 * w - 0.12 * h; aR = -0.5 * w + 0.35 * d * w; zR = -0.25 * w; fR = -0.5 * w; hy = 0.22 * w; b = -0.03 * w - 0.07 * h; lr = 0.3 * w; ll = -0.3 * w; y = -0.1 * w; pull = more ? 0.12 + 0.88 * ease(d) : 0.12; arrow = more && (n < U || g > 5) ? 1 : 0; k = 20;
      if (more) for (const a of p2 ? [-14, 0, 14] : [0]) { const ya = q.yaw + a * DG; q.m('c' + a, K.LINE, q.x + Math.sin(ya) * (T.r + L / 2), q.z + Math.cos(ya) * (T.r + L / 2), L / 2, '#ffb02e', clamp(1 - (nx - n) / (c ? m.gap : U), 0, 1), { yaw: ya, w: m.r + R - 0.1, a: 0.8 }); }
    } else if (act === 3) { // 足をふみ鳴らすと、床の畳が手前から順番にはね上がる
      const m = T.flip, U = q.sc(m.up), L = 0.9 + (m.n - 1) * m.step + m.w + 0.25; if (n < U + 1) for (const a of p2 ? [-30, 0, 30] : [0]) { const ya = q.yaw + a * DG; q.m('d' + a, K.LINE, q.x + Math.sin(ya) * (T.r + L / 2 - 0.3), q.z + Math.cos(ya) * (T.r + L / 2 - 0.3), L / 2 + 0.3, '#ff3a2a', n / U, { yaw: ya, w: m.w + 0.25 }); }
      if (n < U - 4) { const w = ease(clamp(n / (U * 0.75), 0, 1)); lr = -1.0 * w; rz = -0.1 * w; b = -0.16 * w; aR = -0.9 * w; aL = -0.8 * w; zR = -0.5 * w; zL = 0.5 * w; hx = 0.12 * w; k = 12; } else { const w = 1 - clamp((n - U - 14) / (m.rec - 26), 0, 1); b = 0.24 * w; y = -0.18 * w; aR = 0.3 * w; aL = 0.25 * w; zR = -0.3 * w; zL = 0.3 * w; lr = 0.1 * w; ll = -0.1 * w; hx = 0.15 * w; ch = n < U + 8 ? Math.sin(t * 70) * 0.04 : 0; k = 42; }
    } else if (act === 4) { // とびかかり切り
      const m = T.leap, U = q.sc(m.up), g = S[e + E.TGT], d0 = n >= U - 1 ? S[e + E.D3] / 10 : g >= 0 ? clamp(Math.hypot(S[ent(g)] - q.x, S[ent(g) + 2] - q.z) - 0.6, 1, m.far) : 3, v = clamp((n - U) / m.air, 0, 1), l = d0 * (1 - v); if (v < 1) q.m('b', K.WARN, q.x + q.sx * l, q.z + q.sz * l, T.r + m.reach * kr + R, '#ff3a2a', n / (U + m.air), { a: n < U - 4 ? 0.7 : 1 });
      if (n < U) { const w = ease(clamp(n / (U * 0.75), 0, 1)); y = -0.4 * w; b = 0.2 * w; lr = -0.4 * w; ll = 0.35 * w; aR = 0.55 * w; aL = 0.5 * w; zR = -0.3 * w; zL = 0.3 * w; hx = -0.25 * w; k = 13; } else if (v < 1) { jump = 1; y = Math.sin(v * PI) * 2.9; const w = v < 0.7 ? 1 : 1 - (v - 0.7) / 0.3; b = -0.18 * w + 0.28 * (1 - w); aR = -2.55 * w - 0.4 * (1 - w); fR = -0.35 * w + 1.4 * (1 - w); aL = -1.0; zL = 0.4; lr = -0.7; ll = 0.4; hx = 0.25; k = 34; for (let i = 0; i < 2; i++) f.add(P.SPARK, q.x + rand(-1, 1), y + rand(0.6, 4), q.z + rand(-1, 1), -q.sx * 6, -Math.cos(v * PI) * 7, -q.sz * 6, 0.18, 0.24, '#ffd8a0'); } else { const w = 1 - clamp((n - U - m.air - 20) / (m.rec - 30), 0, 1); y = -0.42 * w; b = 0.4 * w; aR = -0.45 * w; fR = 1.5 * w; aL = 0.45 * w; zL = 0.4 * w; lr = -0.55 * w; ll = 0.55 * w; hx = -0.2 * w; k = 45; }
    } else if (act === 5) { // 畳を、1枚ずつ立て直す
      const w = bell(n / T.wall.mend); door = 1 - clamp(n / 14, 0, 1); b = -0.12 * w; aR = aL = -0.45 * w; zR = -0.9 * w; zL = 0.9 * w; y = -0.12 * w; hx = 0.2 * w; cs = 3; k = 12;
    } else if (act === 6) { // 回転切り。回りすぎると、目を回す
      const m = T.spin, U = q.sc(m.up), L = T.r + m.reach * kr + R; out = 1; if (n < U + m.on) q.m('b', K.WARN, q.x, q.z, L, '#ff3a2a', n < U ? n / U : 1, { a: n < U ? 1 : 0.7 }); if (n < U) { const w = ease(clamp(n / (U * 0.7), 0, 1)); by = -0.9 * w; y = -0.22 * w; b = 0.08 * w; aR = -0.4 * w; zR = -0.9 * w; zL = 0.9 * w; fR = 0.4 * w; hy = 0.6 * w; ch = n > U * 0.6 ? Math.sin(t * 60) * 0.02 : 0; k = 12; } else { spin = 1; aR = -0.15; zR = -1.25; fR = 1.1; aL = -0.1; zL = 1.15; b = 0.06; y = 0.04; lr = 0.15; ll = -0.15; k = 24; pw = 1.8; FX.dust(u.w, q.x + rand(-1, 1), q.z + rand(-1, 1), 1); const a = Math.random() * TAU; f.add(P.SPARK, q.x + Math.sin(a) * L * 0.8, rand(0.8, 2.6), q.z + Math.cos(a) * L * 0.8, Math.cos(a) * 11, 0, -Math.sin(a) * 11, 0.2, 0.25, '#ffd8a0'); }
    } else if (q.dn && !wl) { // 畳が全部こわれた：とびらが開いて、歯車が見える
      const o = clamp((S[e + E.D3] - n) / 18, 0, 1) * clamp(n / 8, 0, 1), z = Math.sin(t * 2.4); door = o; cs = -0.5; b = -0.05 * o + z * 0.025 * o; hx = 0.35 * o; hy = z * 0.2 * o; aR = 0.2 * o; aL = 0.15 * o; zR = -0.45 * o; zL = 0.45 * o; y = -0.24 * o; lr = -0.25 * o; ll = 0.25 * o; fR = 0.5 * o; ch = Math.sin(t * 31) * 0.012 * o; pw = 2; k = 9; if (Math.random() < 0.5) { const c = u.at('core', rand(-0.5, 0.5), rand(-0.5, 0.5), 0.2, _v2); if (Math.random() < 0.6) f.sparks(c.x, c.y, c.z, 2, '#ffd35a', 3, 3, 0.4, 0.1, q.sx * 3, q.sz * 3); else f.smoke(c.x, c.y, c.z, 1, '#e9e2d4', 0.2, 0.3, 0.8, 1.4); }
    } else if (q.dn) { const o = clamp((S[e + E.D3] - n) / 18, 0, 1), a = t * 3.2; out = 0.9; rz = Math.sin(a) * 0.13 * o; b = Math.cos(a) * 0.11 * o + 0.06 * o; hx = 0.3 * o; hy = Math.sin(a + 1) * 0.35 * o; aR = 0.3 * o; aL = 0.25 * o; zR = -0.25 * o; zL = 0.25 * o; fR = 0.6 * o; y = -0.2 * o; lr = -0.2 * o; ll = 0.2 * o; k = 8; } // 目が回っている
    else if (q.hu) { const w = 1 - n / 100; out = 0.7 * Math.min(1, w * 3); b = -0.24 * w; by = Math.sin(n * 0.4) * 0.12 * w; aR = -0.8 * w; aL = -0.6 * w; zR = -0.5 * w; zL = 0.5 * w; hx = -0.3 * w; y = -0.06 * w; rz = Math.sin(n * 0.5) * 0.05 * w; k = 18; }
    else if (q.ro) { const v = clamp(n / 34, 0, 1), w = 1 - clamp((n - 54) / 24, 0, 1); out = 0.5 * w; if (n < 38) { b = 0.2 * v; hx = 0.3 * v; aR = 0.4 * v; aL = 0.4 * v; y = -0.18 * v; } else { b = -0.2 * w; hx = -0.35 * w; aR = -2.3 * w; fR = -0.3 * w; zR = -0.35 * w; aL = -0.9 * w; zL = 0.8 * w; } ch = Math.sin(t * 70) * 0.04 * v; k = 15; pw = 2; cs = 5; }
    const r = dt * k; u.to('body', 'rx', b, r); u.to('body', 'ry', by, r); u.to('body', 'rz', rz, r); u.to('body', 'px', ch, 1); u.to('head', 'rx', hx - b * 0.4, r); u.to('head', 'ry', hy, r); u.to('armr', 'rx', aR, r); u.to('arml', 'rx', aL, r); u.to('armr', 'rz', zR, r); u.to('arml', 'rz', zL, r); u.to('forer', 'rx', fR, r); u.to('forel', 'rx', fL, r); u.to('legr', 'rx', lr, r); u.to('legl', 'rx', ll, r); u.to('doorr', 'ry', -1.95 * door, dt * 10); u.to('doorl', 'ry', 1.95 * door, dt * 10); u.to('str', 'pz', -0.66 * pull, dt * (arrow ? 30 : 60)); u.n.arrow.visible = !!arrow; tw(u.sq.position, 'y', y, jump ? 1 : r * 2);
    if (spin) u.ry += dt * 15.7; else { u.ry = ((u.ry + PI) % TAU) - PI; u.ry += -u.ry * Math.min(1, dt * 9); } u.o.rotation.y = u.ry; const c = dt * cs * (p2 ? 2.4 : 1.4); u.n.core.rotation.z += c; for (const [m, w] of [['gb', -2.1], ['gc', -2.1], ['gd', 2.7], ['ge', 2.7]]) u.n[m].rotation.z += c * w; u.n.core.scale.setScalar(1 + (door > 0.5 ? 0.06 + 0.06 * Math.sin(t * 9) : 0)); u.n.flag.rotation.z = u.y0.flag[5] + Math.sin(t * 2.1) * 0.07 - 0.12 * run; u.to('helm', 'rx', -Math.abs(Math.sin(q.ph)) * 0.05 * run + (q.hu ? Math.sin(n) * 0.06 : 0), r);
    // 畳：前に立てて守る。守っていない時は、外がわへ倒れる
    u.mj *= Math.exp(-dt * 13); MATS.forEach((m, i) => { const o = u.n[m], on = act === 5 ? n > 7 + i * 12 : i < left; if (on && !o.visible) { o.visible = true; u.op[i] = 1.5; if (act === 5) { const g = u.at(m, 0, 0.6, 0.2, _v2); f.smoke(g.x, g.y, g.z, 4, '#e6dcae', 0.4, 0.35, 0.5); u.w.snd('mat', 1); } } else if (!on) o.visible = false; u.op[i] += (out * 1.05 - u.op[i]) * Math.min(1, dt * 11); o.rotation.x = u.op[i] - 0.13 * u.mj * Math.cos(u.mj * 5 + i) + (run > 0.2 ? Math.sin(q.ph * 2 + i) * 0.02 * run : 0); });
    const gp = u.body.g.userData.u.uPow; gp.value += (pw - gp.value) * Math.min(1, dt * 12); if (p2 && !q.dn && Math.random() < 0.25) f.add(P.GLOW, q.x + rand(-1.4, 1.4), rand(0.6, 4.2), q.z + rand(-1.4, 1.4), 0, rand(0.8, 2), 0, rand(0.07, 0.15), 0.8, Math.random() < 0.5 ? '#ff8a3a' : '#ffd84d', 0, -0.5);
    const st = u.step; u.step = s > 0; if (st !== u.step && run > 0.3 && act === 0) { u.w.shake(0.08); u.w.snd('bstep', 0.4); u.w.snd('geta', 0.7, { n: u.step ? -7 : -9 }); FX.dust(u.w, q.x + (u.step ? -q.sz : q.sz) * 0.7, q.z + (u.step ? q.sx : -q.sx) * 0.7, 3); }
  },
  // 走る人体模型
  anatomy(u, q) {
    const T = u.T, { n, act, t, S, e, dt } = q, f = u.w.fx, R = B.radius, s = Math.sin(q.ph), c = Math.cos(q.ph), run = q.run; if (!u.hk || !u.P[u.hk === 'forer' ? 0 : 1].on) { u.hk = u.P[0].on ? 'forer' : 'forel'; if (u.held) { const g = u.held; u.held = null; u.hold(0); u.hold(g.k); g.o.removeFromParent(); } } u.hold(S[e + E.D8]);
    const right = u.hk === 'forer'; let lr = -s * 0.8 * run, ll = s * 0.8 * run, sr = 0.08 + Math.max(0, -c) * 1.2 * run, sl = 0.08 + Math.max(0, c) * 1.2 * run, ar = s * 0.85 * run, al = -s * 0.85 * run, fr = -0.25 - 0.95 * run, fl = fr, to = 0.05 + 0.2 * run + Math.sin(t * 2) * 0.015, ty = s * 0.12 * run, hy = Math.abs(c) * 0.09 * run, hd = -0.05, k = 20, hop = 0, rz = 0; const wd = (v, w) => { if (right) { ar = v; fr = w; } else { al = v; fl = w; } };
    if (act === 1) { const m = T.punch, U = m.up, two = n >= U + m.gap - 9; q.m('b', K.FAN, q.x, q.z, T.r + m.reach + R, '#ff3a2a', n < U ? n / U : clamp((n - U) / m.gap, 0, 1), { yaw: q.yaw, half: m.ang * DG, a: n < U + m.gap + 4 ? 0.9 : 0 }); if (n < U - 3) { ar = 0.9; fr = -1.9; al = -0.7; fl = -1.2; ty = -0.7; to = 0.05; } else if (!two) { ar = -1.55; fr = -0.05; al = 0.6; fl = -1.6; ty = 0.7; to = 0.3; } else if (n < U + m.gap - 3) { ar = -0.4; fr = -1.2; al = 0.9; fl = -1.9; ty = 0.6; } else if (n < U + m.gap + 14) { al = -1.55; fl = -0.05; ar = 0.6; fr = -1.6; ty = -0.7; to = 0.3; } lr = -0.4; ll = 0.4; sr = 0.4; sl = 0.2; k = 32; hy = -0.06; }
    else if (act === 2) { const m = T.dash, U = dashUp(T, S, e), v = m.v * (u.P[3].on ? 1 : 0.7), left = n < U ? m.on : Math.max(0, U + m.on - n), L = (v * left) / 60 + T.r + m.reach + R; if (n < U + m.on) q.m('b', K.LINE, q.x + q.sx * (L / 2), q.z + q.sz * (L / 2), L / 2, '#ff3a2a', n < U ? n / U : 1, { yaw: q.yaw, w: 1.15, a: n < U - m.lock ? 0.5 : 1 }); if (n < U) { const g = ease(clamp(n / (U * 0.7), 0, 1)); to = 0.85 * g; lr = -1.25 * g; sr = 1.4 * g; ll = 0.55 * g; sl = 0.5 * g; hy = -0.42 * g; ar = 0.9 * g; al = -0.7 * g; fr = fl = -1.5; hd = -0.7 * g; k = 16; if (n > U - m.lock && ((n | 0) & 3) === 0) FX.dust(u.w, q.x - q.sx * 0.7, q.z - q.sz * 0.7, 2); } else { u.ph += dt * 26; const a = Math.sin(u.ph), b = Math.cos(u.ph); to = 0.6; lr = -a * 1.15; ll = a * 1.15; sr = 0.2 + Math.max(0, -b) * 1.5; sl = 0.2 + Math.max(0, b) * 1.5; ar = 1.5 + a * 0.25; al = 1.5 - a * 0.25; fr = fl = 0; hd = -0.5; k = 60; for (let i = 0; i < 2; i++) f.add(P.SPARK, q.x + rand(-0.5, 0.5), rand(0.4, 3.2), q.z + rand(-0.5, 0.5), -q.sx * 14, 0, -q.sz * 14, 0.2, 0.25, '#ffb8a8'); FX.dust(u.w, q.x, q.z, 2); } }
    else if (act === 3) { const m = T.throw, U = q.sc(m.up), L = (m.v * m.out) / 60; if (n < U + 4) q.m('b', K.LINE, q.x + q.sx * (0.6 + L / 2), q.z + q.sz * (0.6 + L / 2), L / 2, '#ffb02e', n / U, { yaw: q.yaw, w: m.r + R }); const both = q.p2 && u.P[0].on && u.P[1].on; if (n < U) { const g = ease(n / U); ar = -2.9 * g; al = both ? -2.9 * g : 0.6 * g; to = -0.25 * g; ty = both ? 0 : -0.5 * g; } else if (n < U + 20) { ar = -1.3; al = both ? -1.3 : 0.7; fr = 0; to = 0.4; ty = both ? 0 : 0.5; k = 40; } else { ar = al = -0.6; to = 0.1; } if (!u.P[0].on) { const g = ar; ar = al; al = g; } }
    else if (act === 6) { wd(-2.9, -0.1); hop = bell(n / 30) * 0.35; to = -0.12; hd = -0.3; if (Math.random() < 0.6) f.add(P.STAR, q.x + rand(-0.8, 0.8), 4.2, q.z + rand(-0.8, 0.8), 0, 2, 0, 0.16, 0.5, '#ffe14a'); }
    else if (act === 5) { const h = S[e + E.D8] - 1, g = h >= 0 ? groupOf(u.v.M.inst[h].def.type) : 3, m = g === 1 ? T.wind : g === 2 ? T.burst : T.smash, U = q.sc(m.up), L = g === 1 ? T.r + m.reach + R : g === 2 ? 6.5 : T.r + m.reach + R; if (n < U + 4) q.m('b', K.FAN, q.x, q.z, L, g === 2 ? '#ffb02e' : '#ff3a2a', n / U, { yaw: q.yaw, half: (g === 2 ? 46 : m.ang) * DG, a: g === 2 ? 0.55 : 0.95 }); if (g === 3) { if (n < U) { wd(-2.9 * ease(n / U), -0.4); to = -0.3 * ease(n / U); hy = 0.05; } else { wd(-0.75, 0); to = 0.65 * (1 - clamp((n - U - 14) / 28, 0, 1)); hy = -0.25; k = 44; } } else { wd(n < U ? -1.1 * ease(n / U) : -1.5 - Math.max(0, 0.5 - (n - U) * 0.05), n < U ? -0.8 : 0); to = n < U ? -0.12 : 0.15; k = 26; } lr = -0.35; ll = 0.4; }
    else if (q.dn) { const o = clamp((S[e + E.D3] - n) / 18, 0, 1), br = Math.sin(t * 9); to = (0.8 + br * 0.07) * o; hd = -0.35 * o; ar = al = -0.95 * o; fr = fl = 0.1; lr = ll = -0.3 * o; sr = sl = 0.65 * o; hy = -0.2 * o; k = 10; if (Math.random() < 0.25) f.add(P.DROP, q.x + q.sx * 0.9 + rand(-0.4, 0.4), 2.7, q.z + q.sz * 0.9 + rand(-0.4, 0.4), rand(-1, 1), 2, rand(-1, 1), 0.1, 0.5, '#8fd8ff', 9); this.pant = (this.pant || 0) + dt; }
    else if (q.hu) { const g = 1 - clamp(n / 90, 0, 1); to = -0.55 * g; ar = -1.4 * g + Math.sin(n * 0.7) * 0.3; al = -1.9 * g; fr = fl = -0.3; lr = -0.3; ll = 0.2; k = 18; }
    else if (q.ro) { const g = clamp(n / 34, 0, 1); to = n < 38 ? 0.35 * g : -0.35; ar = al = n < 38 ? 0.4 : -2.7; fr = fl = n < 38 ? -1.8 : -0.4; hop = n > 38 ? Math.abs(Math.sin((n - 38) * 0.16)) * 0.6 * (1 - clamp((n - 60) / 14, 0, 1)) : 0; hd = n < 38 ? 0.2 : -0.4; }
    const r = dt * k; if (!u.P[3].on) { hop += Math.abs(Math.sin(q.ph)) * 0.22 * Math.min(1, run * 2); rz = 0.06; } u.to('hips', 'py', hy + hop, r); u.to('hips', 'rz', rz, r); u.to('torso', 'rx', to, r); u.to('torso', 'ry', ty, r); u.to('head', 'rx', hd - to * 0.5, r); u.to('head', 'ry', act === 0 ? Math.sin(t * 1.4) * 0.15 : -ty * 0.7, r); u.to('armr', 'rx', ar, r); u.to('arml', 'rx', al, r); u.to('armr', 'rz', act === 2 && n > 30 ? -0.35 : -0.1, r); u.to('arml', 'rz', act === 2 && n > 30 ? 0.35 : 0.1, r); u.to('forer', 'rx', fr, r); u.to('forel', 'rx', fl, r); u.to('legr', 'rx', lr, r); u.to('legl', 'rx', ll, r); u.to('shinr', 'rx', sr, r); u.to('shinl', 'rx', sl, r); u.n.forer.visible = !u.tr; u.n.forel.visible = !u.tl; u.tr = u.tl = false; if (u.held) u.held.o.visible = true;
    const st = u.step; u.step = Math.sin(u.ph) > 0; if (st !== u.step && run > 0.35) { u.w.snd('run', act === 2 ? 0.7 : 0.35); FX.dust(u.w, q.x, q.z, 1); }
  },
};

// 床の氷・鉄骨など、モデルの無い物
const iceGeo = new THREE.DodecahedronGeometry(1, 0); let iceMat = null, beamMat = null; const iGeo = [new THREE.BoxGeometry(1.0, 0.16, 7.4), new THREE.BoxGeometry(0.18, 0.8, 7.4)];
const waterGeo = new THREE.SphereGeometry(0.32, 12, 9); let waterMat = null;

const MobView = { // SimView に足す働き
  vol(p) { if (this.me < 0) return 0.6; const q = this.r[this.me].root.position; return clamp(1.25 - Math.hypot(p.x - q.x, p.z - q.z) / 24, 0, 1); },
  // 床の印。毎コマ呼んでいる間だけ見える
  tele(key, kind, x, z, r, col, k, o = {}) { const y = 0.05 + (this.ground ? this.ground(x, z) : 0); let q = this.tl.get(key); if (q && q.q.kind !== kind) { this.w.mk.off(q.q); q = null; } if (!q) { const m = this.w.mk.add(kind, x, y, z, r, col, 1, { keep: true }); if (!m) return; q = { q: m, col }; this.tl.set(key, q); } const m = q.q.m, u = m.material.uniforms; m.position.set(x, y, z); m.rotation.set(-PI / 2, (o.yaw || 0) + PI, 0); m.scale.set(o.w || r, r, 1); u.k.value = clamp(k, 0, 1); u.a.value = o.a == null ? 1 : o.a; u.half_.value = o.half || 0.7; if (q.col !== col) { q.col = col; u.col.value.set(col).convertLinearToSRGB(); } q.seen = this.tn; },
  hitMob(x, nr) {
    const m = this.mobs[x.t - MAXP], w = this.w; if (!m || m.dead) return; const p = this.pos(x.t, new V3()), boss = isBoss(m.kind), r = m.T.r, y = p.y + (boss ? m.hitY(x.slot) : m.h * 0.55), cx = p.x - x.kx * r * 0.95, cz = p.z - x.kz * r * 0.95; if (x.soft) { m.flashAll(0.4); w.fx.add(P.DROP, p.x + rand(-0.3, 0.3), y, p.z + rand(-0.3, 0.3), 0, 1.5, 0, 0.09, 0.5, '#9bff6a'); return; }
    FX.hit(w, cx, y, cz, x.dmg, x.kx, x.kz, x.type, nr); m.hit(x.slot, x.kx, x.kz, x.dmg); if (x.dmg >= 70) this.freeze(clamp(x.dmg / 2200, 0.03, 0.07)); if (x.weak && x.dmg > 30) w.fx.stars(cx, y, cz, 4, '#ffe14a', 5); if (x.type === 'drill') w.fx.sparks(cx, y, cz, 6, '#ffb02e', 7, 4, 0.3, 0.08);
  },
  statMobs(A) {
    for (let j = 0; j < MAXM; j++) {
      const i = MAXP + j, e = ent(i), kind = A[e + E.KIND], live = A[e + E.LIVE]; let m = this.mobs[j];
      if (kind && live && (!m || m.dead || m.kind !== kind)) { if (m) m.dispose(); m = this.mobs[j] = isBoss(kind) ? new BossV(this, i, A) : new Foe(this, i, A); this.hp[i] = A[e + E.HP]; this.live[i] = 1; this.pop[i] = 0; this.popT[i] = 0; const k = i * 4; for (let c = 0; c < 4; c++) this.prev[k + c] = this.cur[k + c] = A[e + (c < 3 ? c : E.DIR)]; m.k = m.g = A[e + E.HP] / A[e + E.HPM]; if (m.P) m.parts(A, e, true); }
      if (!m || m.dead) continue; if (!kind) { m.dispose(); this.mobs[j] = null; this.live[i] = 0; continue; }
      const h = A[e + E.HP], dh = this.hp[i] - h; if (dh > 0.5) { this.pop[i] += dh; if (this.popT[i] <= 0) this.popT[i] = 0.09; m.hurtT = 2.4; } this.hp[i] = h; m.k = h / A[e + E.HPM]; if (m.P) m.parts(A, e);
      if (!live) { this.live[i] = 0; const l = A[e + E.LAST]; m.die(A, e, l >= 0 && this.r[l] ? this.r[l].root.position : null); }
    }
  },
  frameMobs(dt, da, a) {
    const S = this.S, w = this.w; for (let j = 0; j < MAXM; j++) {
      const m = this.mobs[j]; if (!m) continue; const i = MAXP + j; if (m.dead) { m.deadFrame(da); if (m.gone) { m.dispose(); this.mobs[j] = null; } } else {
        const k = i * 4, c = this.cur, p = this.prev; let x = mix(p[k], c[k], a), z = mix(p[k + 2], c[k + 2], a), y = mix(p[k + 1], c[k + 1], a); if (!m.ox) m.ox = [0, 0]; const o = m.ox, rp = m.root.position; if (Math.hypot(c[k] - p[k], c[k + 2] - p[k + 2]) > 1.1) { x = c[k]; z = c[k + 2]; } if (da < dt) { o[0] = rp.x - x; o[1] = rp.z - z; } else { const q = Math.exp(-dt * 20); o[0] *= q; o[1] *= q; } if (Math.abs(o[0]) + Math.abs(o[1]) > 3) o[0] = o[1] = 0; let dd = c[k + 3] - p[k + 3]; dd = ((dd + 6144) & 4095) - 2048; m.frame(da, S, ent(i), a, x + o[0], y, z + o[1], ((p[k + 3] + dd * a) / TURN) * TAU); }
      if (this.popT[i] > 0) { this.popT[i] -= dt; if (this.popT[i] <= 0) { const n = Math.round(this.pop[i]); this.pop[i] = 0; if (n >= 1) { const q = m.root.position; w.num(q.x + rand(-0.4, 0.4), q.y + (isBoss(m.kind) ? 3.2 : m.h + 0.5), q.z, String(n), n >= 60 ? 'dm big' : 'dm'); } } }
    }
    for (const [k, q] of this.tl) if (q.seen !== this.tn) { w.mk.off(q.q); this.tl.delete(k); } this.tn++;
  },
  mobEvent(x) { // 敵とボスの出来事。知らない物なら false
    const w = this.w, f = w.fx, j = (x.t >= MAXP ? x.t : x.a >= MAXP ? x.a : -1) - MAXP, m = j >= 0 ? this.mobs[j] : null, p = m ? m.root.position : null, vo = p ? this.vol(p) : 1;
    switch (x.k) {
      case 'see': if (m && m.see) { m.see(); w.snd('notice', vo); } return true;
      case 'dizzy': if (m) { w.num(p.x, p.y + 1.7, p.z, 'ゴチン！', 'ding'); f.stars(p.x, p.y + 1, p.z, 6, '#ffe14a', 3); f.flash(p.x, p.y + 0.8, p.z, 0.8, '#fff2c0', 0.14); w.shake(0.14 * vo); w.snd('guard', vo); m.sv -= 6; } return true;
      case 'ffire': if (m) { const d = m.root.rotation.y, c = m.P ? m.hand() : _v2.set(p.x + Math.sin(d) * 0.7, p.y + 0.8, p.z + Math.cos(d) * 0.7); if (m.ai === 'piano') { // 曲は、床の場所のとおりの高さで鳴る（手前から見て、左が低い）
          if (x.song) { const p2 = 13 - x.i; f.notes(c.x, c.y, c.z, 2, NOTEC, 1.4, 0.28); w.snd('piano', 0.75, { n: [0, 2, 4, 5, 7, 9, 11][p2 % 7] + 12 * Math.floor(p2 / 7) - 12 }); } else { f.flash(c.x, c.y, c.z, 1.6, '#e6d4ff', 0.16); f.notes(c.x, c.y, c.z, 5, NOTEC, 2.4, 0.28); w.shake(0.12); w.snd('toot', 0.8, { n: [-5, 0, -3][x.i % 3] }); m.kick(-Math.sin(d), -Math.cos(d), 1); } return true; }
        if (m.T.how === 'drum') { w.mk.add(K.SHOCK, p.x, p.y + 0.05, p.z, 1.9, '#ffb45a', 0.34); f.notes(p.x, p.y + 0.9, p.z, 3, ['#ff9a5a', '#ffd84d'], 1.8, 0.2); FX.dust(w, p.x, p.z, 4); w.shake(0.16 * vo); w.snd('taiko', 0.75 * vo); m.sv += 4; return true; } if (m.T.key === 'fo_rappa') { f.flash(c.x, c.y, c.z, 0.7, '#ffe9a8', 0.12); f.notes(c.x, c.y, c.z, 2, NOTEC, 1.4, 0.18); w.snd('toot', 0.65 * vo, { n: 5 }); m.sv -= 3; return true; }
        if (m.ai === 'musha') { f.flash(c.x, c.y, c.z, 0.9, '#fff2c8', 0.1); for (let i = 0; i < 6; i++) f.add(P.SPARK, c.x, c.y, c.z, Math.sin(d) * rand(8, 18) + rand(-1, 1), rand(-1, 1), Math.cos(d) * rand(8, 18) + rand(-1, 1), 0.13, 0.2, '#fff2dc'); w.snd('yumi', 0.9, { n: [0, 2, 4][x.i % 3] }); m.kick(-Math.sin(d), -Math.cos(d), 0.7); return true; } if (m.T.key === 'fo_chochin') { f.flash(p.x + Math.sin(d) * 0.6, p.y, p.z + Math.cos(d) * 0.6, 0.8, '#ffb04a', 0.16); w.snd('flame', 0.6 * vo, { k: 0 }); m.sv += 3; return true; } if (m.ai === 'general') { f.flash(c.x, c.y, c.z, 1.7, '#ffb02e', 0.16); f.smoke(c.x, c.y, c.z, 8, '#fff6ea', 0.5, 0.5, 0.7, 0.8); w.shake(0.16); w.snd('cannon', 0.75); m.kick(-Math.sin(d), -Math.cos(d), 1.2); return true; } if (m.T.how === 'shoot' || (m.P && m.ai !== 'fridge' && (m.ai !== 'crane' || x.hook))) f.flash(c.x, c.y, c.z, m.P ? 1.1 : 0.5, '#fff2c8', 0.12); w.snd(x.hook ? 'chain' : m.T.how === 'shoot' ? 'pop' : m.T.how === 'lob' ? 'toss' : m.P ? (m.ai === 'anatomy' ? 'throw' : 'whistle') : 'pop', 0.8 * vo); } return true;
      case 'mobdie': return true;
      case 'bbreak': if (m) { const y = m.hitY(x.part); w.num(p.x, y + 1, p.z, m.T.pn[x.part] + 'をこわした！', 'brk'); } return true;
      case 'bdrop': if (m) { w.num(p.x, 3.4, p.z, '部品が外れた！', 'brk'); const c = m.hand(); f.flash(c.x, c.y, c.z, 1.4, '#fff2c0', 0.16); f.sparks(c.x, c.y, c.z, 16, '#ffd35a', 7, 5, 0.5, 0.12); w.shake(0.25); w.snd('break', 0.9); } return true;
      case 'bget': if (m) { const c = m.hand(); f.flash(c.x, c.y, c.z, 1.2, '#ffffff', 0.18); f.add(P.RING, c.x, c.y, c.z, 0, 0, 0, 1.6, 0.35, '#ffe14a', 0, -0.7); w.num(p.x, 4.2, p.z, PARTS[x.id].name + '！', 'ding'); w.snd('attach', 1); } return true;
      case 'tell': w.snd('tell', 0.7); return true;
      case 'bwind': if (m) { w.num(p.x, m.h + 0.4, p.z, 'ネジを巻いている！', 'ding'); w.snd('ratchet', 1); } return true;
      case 'bkey': if (m) { const c = m.at('key', 0, 0, -0.5, new V3()); f.sparks(c.x, c.y, c.z, 12, '#ffd35a', 6, 4, 0.4, 0.11); f.stars(c.x, c.y, c.z, 3, '#ffe14a', 4); w.snd('ratchet1', 1); if (w.time - (m.bkT == null ? -9 : m.bkT) > 1.6) { m.bkT = w.time; w.num(c.x, c.y + 1, c.z, 'ネジがゆるんだ！', 'ding'); } } return true;
      case 'shell': if (m) { const a = p.x - x.kx * 0.75, b = p.z - x.kz * 0.75; f.flash(a, p.y + 0.6, b, 0.55, '#dff0ff', 0.12); f.sparks(a, p.y + 0.6, b, x.soft ? 2 : 9, '#e4f2ff', 5, 3, 0.3, 0.08, -x.kx * 3, -x.kz * 3); m.kick(x.kx, x.kz, x.soft ? 0.4 : 1.6); if (!x.soft) m.sv -= 2.5; w.snd('guard', (x.soft ? 0.3 : 0.75) * vo); if (!x.soft && w.time - (m.shT == null ? -9 : m.shT) > 0.9) { m.shT = w.time; m.shN = (m.shN || 0) + 1; w.num(p.x, p.y + 1.6, p.z, m.shN % 3 === 2 ? 'うしろから ねらおう！' : 'カキン！', 'ding'); } } return true;
      case 'tatami': if (m) { const s = x.soft ? 0.3 : clamp(x.dmg / 50, 0.5, 1.6); m.mj = Math.max(m.mj || 0, Math.min(1, s)); f.flash(x.x, 1.2, x.z, 0.5 * s + 0.2, '#fff6d0', 0.12); f.chips(x.x, 1.2, x.z, Math.round(5 * s), ['#b8c46a', '#8fa04a', '#e8dfb0'], 3, 3.5, 0.09, 0.8); f.smoke(x.x, 1.1, x.z, Math.round(2 * s), '#e6dcae', 0.3, 0.35, 0.5); w.snd('mat', clamp(s, 0.3, 1)); if (!x.soft) w.shake(0.05 * s); if (!x.soft && w.time - (m.tmT == null ? -9 : m.tmT) > 2.6) { m.tmT = w.time; w.num(x.x, 2.7, x.z, '畳が ふせいだ！', 'ding'); } } return true;
      case 'tbreak': if (m) { const c = MATS[x.i]; if (m.n[c] && m.n[c].visible) { const g = m.at(c, 0, 1, 0, new V3()); f.flash(g.x, g.y, g.z, 1.6, '#ffffff', 0.12); f.flash(g.x, g.y, g.z, 1.7, '#ffb02e', 0.24); f.chips(g.x, g.y, g.z, 26, ['#b8c46a', '#8fa04a', '#e8dfb0', '#24604a'], 6, 7, 0.15, 1.4); f.smoke(g.x, g.y, g.z, 9, '#e6dcae', 0.8, 0.6, 0.8, 1); f.stars(g.x, g.y, g.z, 6, '#ffe14a', 5); w.num(g.x, 3, g.z, x.i ? `畳を こわした！ あと${x.i}枚` : '畳が 全部こわれた！', 'brk'); m.fling(c, 1.1); } w.shake(0.35); w.snd('break', 0.9); w.snd('tatami', 0.8); this.freeze(0.05); } return true;
      case 'bmend': if (m) { w.num(p.x, m.h + 0.4, p.z, '畳を 立て直している！', 'ding'); w.snd('ratchet', 1); } return true;
      case 'chance': case 'clang': if (m) { if (x.k === 'clang') { f.flash(x.x, 1.2, x.z, 3, '#ffffff', 0.16); f.sparks(x.x, 1.2, x.z, 46, '#ffd35a', 14, 9, 0.7, 0.18); f.stars(x.x, 1.4, x.z, 10, '#ffe14a', 7); w.mk.add(K.SHOCK, x.x, 0.05, x.z, 4.5, '#ffe2a8', 0.45); w.num(x.x, 2.6, x.z, 'ガキーン！', 'brk'); w.shake(0.9); w.snd('clang', 1); this.freeze(0.12); m.body.hit = 1; m.bv && m.bv.set((p.x - x.x) * 2.4, 4, (p.z - x.z) * 2.4); } w.later(x.k === 'clang' ? 0.5 : 0.05, () => { if (!m.dead) { w.num(p.x, m.h + 0.4, p.z, m.T.neji ? 'ネジが切れた！ チャンス！' : m.ai === 'piano' ? 'ふたが開いた！ チャンス！' : m.ai === 'musha' ? (x.spin ? '目が回った！ チャンス！' : '中の歯車が 見えた！ チャンス！') : 'チャンス！', 'lot'); w.snd('chance', 1); if (m.T.neji) w.snd('unwind', 1); } }); } return true;
      case 'roar': if (m) { for (let i = 0; i < 4; i++) w.mk.add(K.SHOCK, p.x, 0.06 + i * 0.5, p.z, 11, m.gl, 0.6 + i * 0.06, { delay: i * 0.1, a: 0.7 }); f.flash(p.x, 2.6, p.z, 3.4, m.gl, 0.3); for (let i = 0; i < 28; i++) { const a = (i / 28) * TAU; f.add(m.ai === 'fridge' ? P.SMOKE : P.SPARK, p.x, 1.6, p.z, Math.sin(a) * 24, 0, Math.cos(a) * 24, m.ai === 'fridge' ? 0.8 : 0.24, 0.6, m.ai === 'fridge' ? '#dff4ff' : '#ffcf8a', 0, 1.2); } w.shake(0.8); w.snd('roar', 1); if (m.ai === 'fridge') w.num(0, 1.2, 4, '床がこおった！', 'ding'); } return true;
      case 'bfx': { const c = m ? m.gl : '#fff'; if (m && m.ai === 'musha') { // からくり武者
          const T = m.T, y = m.root.rotation.y, kr = m.P[0].on ? 1 : 0.65; if (x.m === 'sweep') { const r = T.r + T.sweep.reach * kr + 0.45; for (const [h, a, g, cl] of [[1.5, 1, 0, '#ffd8a0'], [0.9, 0.55, 0.03, '#ffffff']]) w.mk.add(K.SWEEP, p.x, h, p.z, r, cl, 0.3, { yaw: y, half: -T.sweep.ang * DG, a, delay: g }); FX.dust(w, x.x, x.z, 8); w.shake(0.3); w.snd('katana', 1, { k: 1 }); w.snd('swing3', 0.8); }
          else if (x.m === 'spin') { const r = T.r + T.spin.reach * kr + 0.45; for (const [h, a, g] of [[1.7, 0.9, 0], [1.0, 0.5, 0.04]]) w.mk.add(K.SWEEP, p.x, h, p.z, r, h > 1.2 ? '#ffd8a0' : '#ffffff', 0.32, { yaw: y + m.ry, half: PI, a, delay: g }); w.shake(0.16); w.snd('whoosh', 0.9); w.snd('katana', 0.5, { k: 0 }); }
          else { const big = x.m === 'land'; w.mk.add(K.SHOCK, x.x, 0.05, x.z, big ? 4.6 : 3.2, '#ffe2a8', 0.42); w.mk.add(K.CRACK, x.x, 0.02, x.z, big ? 2.6 : 1.7, '#000', 2.2); f.smoke(x.x, 0.15, x.z, big ? 18 : 12, '#e6dcae', 1.7, 0.8, 0.8); f.chips(x.x, 0.1, x.z, big ? 18 : 10, ['#b8c46a', '#8fa04a', '#d9ccb6'], 6, 7, 0.14, 1.1); f.flash(x.x, 0.7, x.z, big ? 2 : 1.2, '#fff2c0', 0.14); w.shake(big ? 0.7 : 0.42); w.snd(big ? 'slam' : 'stomp', 1); w.snd(big ? 'katana' : 'geta', 1, big ? { k: 1 } : { n: -12 }); }
          return true; } if (x.m === 'slam') { w.mk.add(K.SHOCK, x.x, 0.05, x.z, 3.6, '#ffe2a8', 0.4); w.mk.add(K.CRACK, x.x, 0.02, x.z, 2.1, '#000', 2.2); f.smoke(x.x, 0.15, x.z, 14, '#e2d6c2', 1.6, 0.8, 0.8); f.chips(x.x, 0.1, x.z, 16, ['#8a7a60', '#d9ccb6', '#565c63'], 6, 7, 0.16, 1); f.flash(x.x, 0.7, x.z, 1.5, '#fff2c0', 0.14); w.shake(0.55); w.snd('slam', 1); if (m && m.ai === 'piano') { w.snd('bkey', 1, { n: -7 }); f.notes(x.x, 0.8, x.z, 7, NOTEC, 3, 0.28); } } else if (x.m === 'step') { w.mk.add(K.SHOCK, x.x, 0.05, x.z, 2.9, '#ffe2a8', 0.34); w.mk.add(K.CRACK, x.x, 0.02, x.z, 1.3, '#000', 1.6); f.smoke(x.x, 0.12, x.z, 10, '#f2e4d8', 1.3, 0.6, 0.7); w.shake(0.34); w.snd('stomp', 1); } else if (x.m === 'pedal') { w.mk.add(K.SHOCK, x.x, 0.05, x.z, 3.4, '#d9b8ff', 0.36); w.mk.add(K.CRACK, x.x, 0.02, x.z, 1.7, '#000', 1.8); f.smoke(x.x, 0.12, x.z, 12, '#e6dcf4', 1.6, 0.7, 0.8); f.notes(x.x, 0.6, x.z, 6, NOTEC, 3.4, 0.28); w.shake(0.4); w.snd('stomp', 1); w.snd('bkey', 0.9, { n: -12 }); } else if (x.m === 'saber' && m) { const r = m.T.r + m.T.saber.reach * (m.P[0].on ? 1 : 0.6) + 0.45, y = m.root.rotation.y; for (const [h, a, g] of [[1.25, 1, 0], [0.8, 0.5, 0.03]]) w.mk.add(K.SWEEP, p.x, h, p.z, r, h > 1 ? '#8fe8ff' : '#ffffff', 0.3, { yaw: y, half: PI, a, delay: g }); w.shake(0.24); w.snd('swing3', 1); w.snd('whoosh', 0.8); } else if (x.m === 'eat') { f.flash(x.x, 1.6, x.z, 1.8, '#ffffff', 0.16); f.stars(x.x, 1.8, x.z, 8, '#ffe14a', 5); w.num(x.x, 3, x.z, 'ガブッ！', 'brk me'); w.shake(0.5); w.snd('bite', 1); } else if (x.m === 'wind' && m) { const d = m.root.rotation.y, T = m.T.wind, h = T.ang * DG; for (let k = 0; k < 40; k++) { const a = d + rand(-h, h) * 0.9, v = rand(0.7, 1.2) * T.reach * 3.4; f.add(k % 4 ? P.SPARK : P.SMOKE, p.x + Math.sin(a), rand(0.3, 2.4), p.z + Math.cos(a), Math.sin(a) * v, 0, Math.cos(a) * v, k % 4 ? 0.2 : 0.4, rand(0.3, 0.55), k % 4 ? '#f2fbff' : '#cfe6f2', 0, k % 4 ? 0 : 1, 2, Math.random() * 0.1); } w.snd('wind', 1); w.shake(0.2); } return true; }
      case 'fall': { const v2 = clamp(1.2 - (this.me >= 0 ? Math.hypot(x.x - this.r[this.me].root.position.x, x.z - this.r[this.me].root.position.z) / 26 : 0.4), 0, 1), gy = this.ground ? this.ground(x.x, x.z) : 0; if (x.sub === 8) { // 光った鍵盤から、音波がふき上がった
          const R0 = this.arena ? this.arena.R : 14, h = Math.sqrt(Math.max(1, R0 * R0 - Math.max(0, Math.abs(x.x) - 1) ** 2)), p2 = 13 - Math.round((x.x + 13) / 2), v3 = this.me >= 0 ? clamp(1.15 - Math.abs(x.x - this.r[this.me].root.position.x) / 16, 0.25, 1) : 0.6; w.mk.add(K.PLATE, x.x, 0.05, 0, h, '#ffffff', 0.42, { w: 0.97, half: R0, rev: true, fade: true });
          for (let i = 0; i < 12; i++) { const z = rand(-h, h) * 0.96; f.add(P.SPARK, x.x + rand(-0.85, 0.85), 0.1, z, 0, rand(6, 15), 0, 0.2, rand(0.25, 0.45), i % 2 ? '#ffffff' : '#c79bff', 5); if (i % 4 === 0) f.notes(x.x, 0.5, z, 1, NOTEC, 0.9, 0.28); if (i % 3 === 0) f.flash(x.x + rand(-0.4, 0.4), 0.4, z, 0.9, '#e6d4ff', 0.16); } w.shake(0.12 * v3); w.snd('bkey', v3, { n: [0, 2, 4, 5, 7, 9, 11][p2 % 7] + 12 * Math.floor(p2 / 7) }); return true;
        } if (x.sub === 9) { // 床の畳が、はね上がった
          const a = (x.dir / TURN) * TAU, h = x.r, o = grp(w.deck, x.x + Math.sin(a) * h, gy + 0.03, x.z + Math.cos(a) * h), g = grp(o), c = cloneModel('fx_tatami', false, { m: G.sceneMatte, g: G.sceneGlow }); o.rotation.y = a; if (c) { c.scale.set(h * 2 / 2.6, h * 2 / 1.48, 0.8); g.add(c); } w.play(0.7, (k) => { g.rotation.x = k < 0.2 ? -PI / 2 * (1 - outB(k / 0.2)) : k < 0.55 ? 0.06 * Math.sin(k * 40) * (0.55 - k) : -PI / 2 * ease((k - 0.55) / 0.35); o.position.y = gy + 0.03 - Math.max(0, k - 0.9) * 1.2; }, () => o.removeFromParent());
          f.flash(x.x, gy + 0.5, x.z, 1.1, '#fff6d0', 0.14); for (let i = 0; i < 9; i++) f.add(P.SMOKE, x.x + rand(-h, h), gy + 0.1, x.z + rand(-h, h), Math.sin(a) * rand(0, 3), rand(1.5, 5), Math.cos(a) * rand(0, 3), rand(0.25, 0.45), rand(0.35, 0.65), i % 3 ? '#d9cf9a' : '#f4ecd0', 2, 1, 1); f.chips(x.x, gy + 0.3, x.z, 7, ['#b8c46a', '#8fa04a', '#e8dfb0'], 3, 6, 0.1, 0.9); w.shake(0.14 * v2); w.snd('tatami', 0.8 * v2); return true;
        } if (x.sub === 7 && infoM(x.id).hot) { // 熱いお茶がこぼれた
          for (let i = 0; i < 18; i++) { const a = Math.random() * TAU, s = rand(1, 4.5); f.add(P.DROP, x.x, gy + 0.2, x.z, Math.sin(a) * s, rand(2, 6), Math.cos(a) * s, rand(0.07, 0.16), 0.7, i % 3 ? '#c4d84a' : '#eef7b0', 13); } f.chips(x.x, gy + 0.3, x.z, 8, ['#7fb09a', '#fff6e4'], 3.5, 4.5, 0.08, 0.9); f.smoke(x.x, gy + 0.3, x.z, 7, '#ffffff', 0.7, 0.5, 1, 1.6); w.mk.add(K.SHOCK, x.x, 0.05 + gy, x.z, x.r + 0.5, '#f0ffb0', 0.35); w.snd('cup', v2); return true;
        } if (infoM(x.id).fx === 'fx_hinotama') { // 火の玉が落ちた
          f.flash(x.x, gy + 0.3, x.z, 0.9, '#ffb04a', 0.2); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; f.add(P.GLOW, x.x, gy + 0.2, x.z, Math.sin(a) * rand(1.5, 3.2), rand(0.6, 2.4), Math.cos(a) * rand(1.5, 3.2), rand(0.2, 0.34), rand(0.3, 0.5), i % 3 ? '#ff7a1f' : '#ffd84d', 0, -0.5); } f.sparks(x.x, gy + 0.2, x.z, 8, '#ffd35a', 4, 4, 0.4, 0.09); w.mk.add(K.SHOCK, x.x, 0.05 + gy, x.z, x.r + 0.5, '#ff9a3a', 0.3); w.snd('flame', 0.7 * v2, { k: 1 }); return true;
        } if (x.sub === 5) { w.mk.add(K.CRACK, x.x, 0.02, x.z, 2.6, '#000', 2.4); const a = (x.dir / TURN) * TAU; for (let i = -3; i <= 3; i++) { FX.dust(w, x.x + Math.sin(a) * i, x.z + Math.cos(a) * i, 4, '#e0c9a4'); f.sparks(x.x + Math.sin(a) * i, 0.2, x.z + Math.cos(a) * i, 4, '#ffd35a', 6, 4, 0.4, 0.11); } f.flash(x.x, 0.5, x.z, 1.8, '#fff2c0', 0.14); w.shake(0.5 * v2); w.snd('beamfall', v2); const o = grp(w.deck, x.x, 0.42, x.z), g = this.beamO(); o.rotation.y = a; o.add(g); w.play(0.9, (k) => { o.position.y = k < 0.25 ? 0.42 + Math.sin(k * 4 * PI) * 0.3 : 0.42 - Math.max(0, k - 0.6) * 3; }, () => o.removeFromParent()); } else if (x.sub === 7) { for (let i = 0; i < 22; i++) { const a = Math.random() * TAU, s = rand(1, 4.5); f.add(P.DROP, x.x, gy + 0.2, x.z, Math.sin(a) * s, rand(2, 6), Math.cos(a) * s, rand(0.07, 0.18), 0.7, '#8fd8ff', 13); } w.mk.add(K.SHOCK, x.x, 0.05 + gy, x.z, x.r + 0.6, '#bfe8ff', 0.35); w.snd('splat', v2); } else if (isBoss(x.id)) { f.chips(x.x, 0.5, x.z, 26, ['#e4f7ff', '#9be4ff', '#ffffff'], 7, 7, 0.22, 1.1); f.flash(x.x, 0.6, x.z, 1.7, '#dff6ff', 0.16); f.smoke(x.x, 0.2, x.z, 9, '#eefaff', 1.2, 0.7, 0.8); w.mk.add(K.SHOCK, x.x, 0.05, x.z, x.r + 1.2, '#bff0ff', 0.4); w.mk.add(K.CRACK, x.x, 0.02, x.z, 1.4, '#000', 1.8); w.shake(0.34 * v2); w.snd('icefall', v2); } else { f.sparks(x.x, gy + 0.1, x.z, 6, '#cfd8dd', 3, 3, 0.3, 0.08); FX.dust(w, x.x, x.z, 3); w.snd('clank', 0.4 * v2); } return true; }
      default: return false;
    }
  },
  beamO() { beamMat = beamMat || new THREE.MeshStandardMaterial({ map: tileTex('rust', '#ff9a7a'), roughness: 0.7, metalness: 0.1 }); const g = new THREE.Group(); for (const [i, y] of [[0, 0.36], [0, -0.36], [1, 0]]) { const m = new THREE.Mesh(iGeo[i], beamMat); m.position.y = y; m.castShadow = true; g.add(m); } return g; },
  mkFoeBullet(v, k, own, id, S, b, put) {
    const w = this.w, f = w.fx, sub = S[b + 17], T = infoM(id), boss = isBoss(id), R0 = S[b + 11], tot = S[b + 15] || 1, m0 = this.mobs[own - MAXP], gy = this.ground ? this.ground(S[b + 3], S[b + 5]) : 0, rem = () => this.S[b + 8], fill = () => { v.mk && (v.mk.m.material.uniforms.k.value = clamp(1 - rem() / tot, 0, 1)); };
    if (k === BK.FOE) {
      if (sub === 3) { put('fx_hook', 2.6); const ch = new Chain(w, 18, 0.55), c = new V3(); v.go = (q, dt, x, y, z, vx, vz) => { q.o.rotation.y = Math.atan2(vx, vz); if (m0 && m0.P) { m0.thrown = true; ch.set(m0.hand(c), new V3(x, y, z), 0); } f.sparks(x, y, z, 1, '#ffd35a', 2, 1, 0.2, 0.07); }; v.end = () => ch.dispose(); }
      else if (sub === 4) { const side = m0 && m0.P && !m0.P[0].on ? 'forel' : S[b + 6] * COS[S[ent(own) + E.DIR]] - S[b + 7] * SIN[S[ent(own) + E.DIR]] > 0.6 ? 'forel' : 'forer'; v.o = grp(w.deck); const c = grp(v.o); if (m0 && m0.n[side]) { const n = m0.n[side].clone(true); n.position.set(0, 0.45, 0); n.rotation.set(0, 0, 0); n.visible = true; c.add(n); } v.go = (q, dt, x, y, z) => { c.rotation.x += dt * 17; c.rotation.z = 0.9; if (m0 && m0.P) m0[side === 'forer' ? 'tr' : 'tl'] = true; f.add(P.SPARK, x, y, z, rand(-1, 1), rand(-1, 1), rand(-1, 1), 0.16, 0.25, '#ffb8a8'); if (((q.t * 60) | 0) % 5 === 0) f.add(P.RING, x, y, z, 0, 0, 0, 0.5, 0.18, '#ffd9cf', 0, 0.5); }; }
      else { const h = boss && m0 && m0.held ? m0.held.id : 0, key = T.fx || (h === 11 ? 'fx_toast' : h === 33 ? 'fx_flask' : 'fx_ball'); if (key === 'fx_ya') { // 武者の矢：弓の所から出て、まっすぐ飛ぶ
          put(key, 1.2); const h0 = m0 && m0.P ? m0.hand(new V3()) : null, x0 = S[b + 3], y0 = S[b + 4], z0 = S[b + 5]; v.go = (q, dt, x, y, z, vx, vz) => { const g = 1 - clamp(q.t / 0.22, 0, 1), k2 = h0 ? g * g : 0; q.o.rotation.y = Math.atan2(vx, vz); if (h0) { q.o.position.x += (h0.x - x0) * k2; q.o.position.y += (h0.y - y0) * k2; q.o.position.z += (h0.z - z0) * k2; } q.c.rotation.z += dt * 9; const p = q.o.position; for (let i = 0; i < 2; i++) f.add(P.SPARK, p.x + rand(-0.06, 0.06), p.y + rand(-0.06, 0.06), p.z + rand(-0.06, 0.06), vx * 0.35, 0, vz * 0.35, 0.13, 0.16, i ? '#ffffff' : '#ffb46a'); }; v.end = () => { if (this.gone) return; const p = v.o.position; f.chips(p.x, p.y, p.z, 4, ['#d9a566', '#cf3329', '#fff1d2'], 2.5, 3, 0.07, 0.7); }; return; } put(key, boss ? (key === 'fx_cork' ? 3.2 : 1.5) : key === 'fx_chalk' ? 1.4 : key === 'fx_cork' ? 1.9 : 1.25); if (key === 'fx_note') { v.go = (q, dt, x, y, z) => { q.o.position.y += (this.ground ? this.ground(x, z) : 0) + Math.sin(q.t * 9) * 0.08; const c = w.cam.position; q.o.rotation.y = Math.atan2(c.x - x, c.z - z) + Math.sin(q.t * 5) * 0.45; q.c.rotation.z = Math.sin(q.t * 9 + 1) * 0.3; if (Math.random() < 0.45) f.add(P.GLOW, x, q.o.position.y, z, 0, 0, 0, boss ? 0.5 : 0.36, 0.26, boss ? '#c79bff' : '#ffc45a', 0, -0.5); if (Math.random() < 0.07) f.notes(x, q.o.position.y, z, 1, NOTEC, 0.4, 0.15); }; v.end = () => { if (this.gone) return; const p = v.o.position; f.add(P.RING, p.x, p.y, p.z, 0, 0, 0, 0.36, 0.22, '#e6d4ff', 0, 1.8); }; return; }
        v.go = (q, dt, x, y, z, vx, vz) => { q.o.rotation.y = Math.atan2(vx, vz); q.o.position.y += this.ground ? this.ground(x, z) : 0; if (key === 'fx_toast' || key === 'fx_flask' || key === 'fx_ball') q.c.rotation.x += dt * 14; if (Math.random() < 0.6) f.smoke(x, q.o.position.y, z, 1, key === 'fx_chalk' ? '#ffffff' : '#fff2dc', 0.05, 0.17, 0.35); if (boss) f.add(P.GLOW, x, y, z, 0, 0, 0, 0.45, 0.2, '#ff9a5a', 0, -0.5); }; }
    } else if (k === BK.FOELOB) {
      const A0 = m0 ? m0.root.position.clone() : new V3(S[b + 3], 3, S[b + 5]), hot = sub === 7 && T.hot, hi = T.fx === 'fx_hinotama', col = hot ? '#ff9a3a' : sub === 7 ? '#58b8ff' : '#ff3a2a';
      if (sub === 9) { // 床の畳：がたがたゆれて、順番にはね上がる
        const a = ((S[b + 14] * 16) / TURN) * TAU, h = R0; v.mk = w.mk.add(K.LINE, S[b + 3], 0.06, S[b + 5], h + 0.2, col, 1, { keep: true, yaw: a, w: h + 0.2 }); v.o = grp(w.deck); v.o.rotation.y = a; const g = grp(v.o, 0, 0, h), c = cloneModel('fx_tatami', false, { m: G.sceneMatte, g: G.sceneGlow }); if (c) { c.scale.set(h * 2 / 2.6, h * 2 / 1.48, 0.8); g.add(c); } g.rotation.x = -PI / 2; v.go = (q) => { fill(); const r = rem(); q.o.position.y = -0.1 + 0.12 * Math.min(1, q.t * 8) + (r < 16 ? Math.abs(Math.sin(q.t * 62)) * 0.05 : 0); g.rotation.z = r < 16 ? Math.sin(q.t * 55) * 0.02 : 0; }; return;
      }
      if (sub === 8) { const R1 = this.arena ? this.arena.R : 14; v.mk = w.mk.add(K.PLATE, S[b + 3], 0.045, 0, Math.sqrt(Math.max(1, R1 * R1 - Math.max(0, Math.abs(S[b + 3]) - 1) ** 2)), '#ff3a4a', 1, { keep: true, w: 0.97, half: R1 }); v.go = fill; return; } // 光った鍵盤（だんだん明るくなって、音波が出る）
      if (sub === 5) { const a = ((S[b + 14] * 16) / TURN) * TAU, bm = T.beam; v.mk = w.mk.add(K.LINE, S[b + 3], 0.045, S[b + 5], bm.l + 0.35, col, 1, { keep: true, yaw: a, w: bm.w + 0.35 }); v.o = grp(w.deck); v.o.add(this.beamO()); v.o.rotation.y = a; v.go = (q) => { fill(); const r = rem(); q.o.position.y = 0.42 + Math.max(0, r - 1) * 0.5; q.o.visible = r < 34; }; }
      else { v.mk = w.mk.add(K.WARN, S[b + 3], 0.045, S[b + 5], R0 + (sub === 7 ? 0.1 : 0.35), col, 1, { keep: true, a: boss ? 1 : 0.8 }); if (hot) put('fx_yunomi', 1.7); else if (hi) put('fx_hinotama', 1.25); else if (sub === 7) { waterMat = waterMat || new THREE.MeshStandardMaterial({ color: '#6fc8f4', roughness: 0.1, transparent: true, opacity: 0.85 }); v.o = grp(w.deck); v.o.add(new THREE.Mesh(waterGeo, waterMat)); } else if (boss) { iceMat = iceMat || new THREE.MeshStandardMaterial({ color: '#c4ecff', roughness: 0.08, transparent: true, opacity: 0.9, flatShading: true, emissive: '#1f6a9a', emissiveIntensity: 0.4 }); v.o = grp(w.deck); const m = new THREE.Mesh(iceGeo, iceMat); m.scale.set(R0 * 0.62, R0 * 0.8, R0 * 0.62); m.castShadow = true; m.rotation.y = S[b + 3]; v.o.add(m); } else put(T.fx || 'fx_nail', 1.7);
        v.go = (q, dt, x, y, z) => { fill(); const r = rem(), t = clamp(1 - (r - 0) / tot, 0, 1); if (boss && sub !== 7) { q.o.position.y = R0 * 0.5 + Math.max(0, r - 1) * 0.58; q.o.visible = r < 30; if (r < 30) f.add(P.SMOKE, x + rand(-0.6, 0.6), q.o.position.y + 0.8, z + rand(-0.6, 0.6), 0, 0.5, 0, 0.35, 0.4, '#e4f7ff', 0, 1, 1); } else { q.o.position.set(mix(A0.x, x, t), mix(A0.y + (sub === 7 ? 0.9 : -0.2), gy + 0.1, t) + bell(t) * (sub === 7 ? 1.9 : 0.8), mix(A0.z, z, t)); if (hot) { q.c.rotation.x += dt * 9; q.c.rotation.z += dt * 4; const p = q.o.position; if (Math.random() < 0.6) f.smoke(p.x, p.y + 0.1, p.z, 1, '#ffffff', 0.05, 0.16, 0.5, 0.7); f.add(P.DROP, p.x, p.y, p.z, rand(-0.7, 0.7), 0.4, rand(-0.7, 0.7), 0.07, 0.4, '#c4d84a', 7); } else if (hi) { const p = q.o.position, c = w.cam.position; q.o.rotation.y = Math.atan2(c.x - p.x, c.z - p.z); q.c.rotation.z = Math.sin(q.t * 15) * 0.2; q.c.scale.y = 1.25 * (1 + Math.sin(q.t * 31) * 0.1); f.add(P.GLOW, p.x + rand(-0.1, 0.1), p.y + 0.15, p.z + rand(-0.1, 0.1), 0, rand(1, 2.4), 0, rand(0.2, 0.36), 0.3, Math.random() < 0.5 ? '#ff7a1f' : '#ffc84a', 0, -0.6); } else if (sub === 7) { q.o.scale.set(1 + Math.sin(q.t * 22) * 0.12, 1 - Math.sin(q.t * 22) * 0.12, 1); f.add(P.DROP, q.o.position.x, q.o.position.y, q.o.position.z, rand(-0.5, 0.5), 0, rand(-0.5, 0.5), 0.09, 0.4, '#8fd8ff', 6); } else { q.o.rotation.set(mix(0.4, 1.5, t), Math.atan2(x - A0.x, z - A0.z), 0); } } }; }
    } else if (sub === 7 && S[b + 9] > 0) { v.mk = w.mk.add(K.POOL, S[b + 3], 0.045, S[b + 5], R0 + 0.15, '#b4cc3a', 1, { keep: true, a: 0.8 }); v.go = (q, dt, x, y, z) => { if (q.mk) q.mk.m.material.uniforms.a.value = 0.8 * Math.min(1, rem() / 40); if (Math.random() < 0.3) f.smoke(x + rand(-1, 1), gy + 0.1, z + rand(-1, 1), 1, '#ffffff', 0.15, 0.3, 0.9, 1.3); if (Math.random() < 0.1) f.add(P.DROP, x + rand(-1, 1), gy + 0.06, z + rand(-1, 1), 0, 1.6, 0, 0.07, 0.4, '#eef7b0', 6); }; // 熱いお茶（ゆげが立つ）
    } else if (sub === 7) { v.mk = w.mk.add(K.POOL, S[b + 3], 0.045, S[b + 5], R0 + 0.15, '#58b8ff', 1, { keep: true, a: 0.75 }); v.go = (q, dt, x, y, z) => { if (q.mk) { q.mk.m.material.uniforms.a.value = 0.75 * Math.min(1, rem() / 40); } if (Math.random() < 0.12) f.add(P.DROP, x + rand(-1, 1), gy + 0.06, z + rand(-1, 1), 0, 1.4, 0, 0.07, 0.4, '#dff4ff', 6); }; }
    else if (sub === 6) { const mu = T.fx === 'fx_note' || T.how === 'drum'; v.mk = w.mk.add(K.BAND, S[b + 3], 0.05, S[b + 5], 1, '#ff6a3a', 1, { keep: true }); // mu=音の輪（けむりのかわりに、光と音ぷ）
        v.go = (q, dt, x, y, z) => { const r = ringR(this.S, b), o = r + 0.75, u = q.mk && q.mk.m.material.uniforms; if (u) { q.mk.m.scale.set(o, o, 1); u.half_.value = Math.max(0, (r - 0.75) / o); u.k.value = 1; u.a.value = Math.min(1, rem() / 14); } if (mu) { for (let i = 0; i < 4; i++) { const a = Math.random() * TAU; f.add(P.SPARK, x + Math.sin(a) * r, 0.08 + gy, z + Math.cos(a) * r, 0, rand(2.5, 5.5), 0, 0.13, 0.26, i % 2 ? '#fff2c8' : '#ffb02e', 5); } if (Math.random() < 0.45) { const a = Math.random() * TAU; f.notes(x + Math.sin(a) * r, gy + 0.4, z + Math.cos(a) * r, 1, NOTEC, 0.6, 0.2); } return; } for (let i = 0; i < 5; i++) { const a = Math.random() * TAU; f.add(P.SMOKE, x + Math.sin(a) * r, 0.15, z + Math.cos(a) * r, 0, 1.8, 0, 0.4, 0.35, i % 2 ? '#ffd9b0' : '#e2d6c2', 0, 1, 1); } if (Math.random() < 0.7) { const a = Math.random() * TAU; f.chips(x + Math.sin(a) * r, 0.1, z + Math.cos(a) * r, 1, ['#8a7a60', '#ffb02e'], 1, 4, 0.12, 0.5); } }; }
  },
  endMobs() { for (const m of this.mobs) if (m) m.dispose(); this.mobs.length = 0; for (const q of this.tl.values()) this.w.mk.off(q.q); this.tl.clear(); },
};
for (const k in MobView) SimView.prototype[k] = MobView[k];

// ============================================================
//  対戦のカメラ（自分・相手・舞台の端がいつも見える）
// ============================================================
export class FightCam {
  constructor(v, o = {}) { this.v = v; this.yaw = null; this.D = 11; this.l = new V3(); this.t = 0; this.o = o; this.focus = 0; this.endT = 0; this.spinY = 0; }
  frame(dt) {
    const v = this.v, w = v.w, n = v.n, me = v.me, S = v.S, M = v.M, cam = w.cam; this.t += dt; const alive = []; for (let i = 0; i < n; i++) if (v.live[i]) alive.push(i);
    const see = me >= 0 && v.live[me] ? me : alive.length ? alive[0] : 0, mp = v.r[see].root.position; let t = S[ent(see) + E.TGT]; if (t < 0 || (t < MAXP && !v.live[t])) { t = -1; let bd = 1e9; for (const i of alive) if (i !== see && M.team[i] !== M.team[see]) { const d = v.r[i].root.position.distanceToSquared(mp); if (d < bd) { bd = d; t = i; } } } if (t < 0 && v.mobs[0] && !v.mobs[0].dead) t = MAXP; // ボス戦は、いつもボスを見る
    const op = t >= 0 ? v.pos(t, new V3()) : new V3(0, 0, 0), big = t >= MAXP ? 1 : 0; let dx = op.x - mp.x, dz = op.z - mp.z; const dist = Math.hypot(dx, dz), want = Math.atan2(dx, dz); if (this.yaw == null) { this.yaw = dist > 0.5 ? want : Math.atan2(-mp.x, -mp.z); this.l.set((mp.x + op.x) / 2, 0.7, (mp.z + op.z) / 2); }
    if (dist > 1.7) { let df = want - this.yaw; df = Math.atan2(Math.sin(df), Math.cos(df)); const dead = n > 2 || big ? 0.75 : 0.62, ex = Math.max(0, Math.abs(df) - dead); if (ex > 0 && !this.lock) this.yaw += Math.sign(df) * Math.min(ex, dt * Math.min(1.5, ex * 2.2)); }
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = -fz, rz = fx; const pts = [[mp.x, mp.z, 1, mp.y], [op.x, op.z, 1, op.y + big * 3]]; const R0 = Math.min(S[H.R], 30);
    if (n > 2) for (const i of alive) if (i !== see && i !== t) { const q = v.r[i].root.position; if (Math.hypot(q.x - mp.x, q.z - mp.z) < 8.5) pts.push([q.x, q.z, 0.8, 0]); }
    if (R0 < 30) for (const [px, pz] of [[mp.x, mp.z], [op.x, op.z]]) { const r = Math.hypot(px, pz); if (r > R0 - 4 && r > 0.1) pts.push([(px / r) * (R0 + 0.5), (pz / r) * (R0 + 0.5), 0.7, 0]); }
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const [px, pz, k] of pts) { const a = px * fx + pz * fz, b = px * rx + pz * rz; if (k === 1 || n > 2) { a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); } } const ca = mix(a0, a1, 0.46), cb = (b0 + b1) / 2, lx = fx * ca + rx * cb, lz = fz * ca + rz * cb;
    const pit = clamp(0.56 + (this.D - 7) * 0.024, 0.52, 0.86), cp = Math.cos(pit), sp = Math.sin(pit), tv = Math.tan((cam.fov * PI) / 360), th = tv * cam.aspect; let D = 6; for (const [px, pz, k, py] of pts) { const u = (px - lx) * fx + (pz - lz) * fz, s = (px - lx) * rx + (pz - lz) * rz, h = Math.max(1.6, py + 1.6); D = Math.max(D, (Math.abs(s) + 0.9) / (th * 0.8) - u * cp, (Math.abs(u) * sp + 0.9) / (tv * (u < 0 ? 0.62 : 0.72)) - u * cp, u * cp * -1 + (u * sp + h * cp) / (tv * 0.8)); } D = clamp(D, big ? 10 : 6.6, big ? 21 : n > 4 ? 19 : 17);
    if (v.zoom > 0) { v.zoom -= dt; D *= 0.87; } const kd = 1 - Math.exp(-dt * (D > this.D ? 4.5 : 2.6)); this.D += (D - this.D) * kd; const kl = 1 - Math.exp(-dt * 6.5); this.l.x += (lx - this.l.x) * kl; this.l.z += (lz - this.l.z) * kl; const ty = clamp(Math.min(mp.y, 2) * 0.35 + 0.55, -1.5, 2) + big * 1.2; this.l.y += (ty - this.l.y) * kl;
    let yaw = this.yaw, d = this.D, p2 = pit, L = _v2.copy(this.l); const pre = this.o.intro === false ? 1 : clamp(this.t / 1.9, 0, 1); if (pre < 1 && M.pre > 0) { const k = 1 - Math.pow(1 - pre, 3), k1 = clamp(this.t / 0.95, 0, 1); const bs = big && k1 < 1; yaw += (1 - k) * (big ? 0.9 : 1.9); d = mix(big ? 8 : 4.4, d, k); p2 = mix(big ? 0.1 : 0.16, pit, k); L = L.clone().lerp(_v.copy(k1 < 1 && t >= 0 ? op : mp).setY(bs ? 2.2 : 0.95), 1 - k); }
    if (v.over) { this.endT += dt; const wt = S[H.WIN], wi = alive.find((i) => M.team[i] === wt), k = ease(clamp((this.endT - 0.9) / 1.1, 0, 1)); if (wi != null && k > 0) { const q = v.r[wi].root, yy = q.rotation.y + PI + 0.35 * Math.sin(this.endT * 0.5); let df = yy - yaw; df = Math.atan2(Math.sin(df), Math.cos(df)); yaw += df * k; d = mix(d, 4.7, k); p2 = mix(pit, 0.2, k); L = L.clone().lerp(_v.copy(q.position).setY(1.0), k); } }
    w.camL.copy(L); w.camP.set(L.x - Math.sin(yaw) * Math.cos(p2) * d, L.y + Math.sin(p2) * d, L.z - Math.cos(yaw) * Math.cos(p2) * d); w.place(w.camP, w.camL); w.L.at(this.l.x * 0.6, 0, this.l.z * 0.6); w.sky.position.copy(cam.position);
    if (big) { CUT.uCut.value.set(R0 + 0.3, 5.5, d); CUT.uSee.value[0].set(mp.x, mp.y + 0.9, mp.z, 1.3); CUT.uSee.value[1].set(op.x, op.y + 2.2, op.z, 2.6); } // じゃまな物を切りぬく
  }
}

// ============================================================
//  島（広場と10のエリアの景色、通りぬけられない物、カメラ、歩く人）
//   北=+Z。向きは +Z が 0、+X の方へ増える（画面では北を向くと +X が左）
// ============================================================
export const AREA_ANG = { 1: -18, 2: 18, 3: 54, 4: 90, 5: 126, 6: 162, 7: 198, 8: 234, 9: 270, 10: 306 };
const RAD = PI / 180, PLAZA_R = 26.3, hash = (i, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
export const areaAt = (x, z) => ((Math.floor(Math.atan2(x, z) / (36 * RAD)) + 11) % 10) + 1;
export const inA = (n, x, z) => { const a = AREA_ANG[n] * RAD, c = Math.cos(a), s = Math.sin(a); return [x * c - z * s, x * s + z * c]; }; // 島の位置 → そのエリアから見た位置（横、外向き）
export const outA = (n, u, v) => { const a = AREA_ANG[n] * RAD, c = Math.cos(a), s = Math.sin(a); return [u * c + v * s, -u * s + v * c]; };
// 歩ける所（広場の円・開いている門・エリアの扇形）の外に出たら、いちばん近い所へもどす。cur=今いるエリア
export function boundIsle(o, open, cur) {
  const r = Math.hypot(o[0], o[1]); if (r <= PLAZA_R) return false; const n = cur > 0 && r > 27.5 ? cur : areaAt(o[0], o[1]), [u, v] = inA(n, o[0], o[1]); let bu = (u * PLAZA_R) / r, bv = (v * PLAZA_R) / r, bd = Math.hypot(bu - u, bv - v);
  const near = (a, b) => { const d = Math.hypot(a - u, b - v); if (d < bd) { bd = d; bu = a; bv = b; } };
  if (open[n]) { near(clamp(u, -3.1, 3.1), clamp(v, 20, 31)); const w = clamp(v, 30.6, 112), m = w * 0.325 - 1.7; near(clamp(u, -m, m), w); }
  if (bd < 1e-6) return false; [o[0], o[1]] = outA(n, bu, bv); return true;
}
const inBox = (q, x, z, R) => { const dx = x - q.x, dz = z - q.z; if (q.r) return dx * dx + dz * dz < (q.r + R) * (q.r + R); return Math.abs(dx * q.c - dz * q.s) < q.w + R && Math.abs(dx * q.s + dz * q.c) < q.d + R; };

// 大きな1枚を升目ごとに分ける（見えない所を描かないため。点のデータは共有する）
function cells(mesh, size) {
  const g = mesh.geometry, p = g.attributes.position.array, ix = g.index.array, M = new Map(), out = [];
  for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3, k = Math.floor((p[a] + p[b] + p[c]) / 3 / size) * 4096 + Math.floor((p[a + 2] + p[b + 2] + p[c + 2]) / 3 / size); let L = M.get(k); if (!L) M.set(k, (L = [])); L.push(ix[i], ix[i + 1], ix[i + 2]); }
  for (const [k, L] of M) { const h = new THREE.BufferGeometry(), b = new THREE.Box3(); for (const a in g.attributes) h.setAttribute(a, g.attributes[a]); h.setIndex(new THREE.BufferAttribute(ix instanceof Uint32Array ? new Uint32Array(L) : new Uint16Array(L), 1)); for (const i of L) b.expandByPoint(_v.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])); h.boundingBox = b; h.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); const m = new THREE.Mesh(h, mesh.material); m.castShadow = mesh.castShadow; m.receiveShadow = mesh.receiveShadow; m.userData.k = k; out.push(m); }
  return out;
}

// 空と明かり。0=広場、1〜6=エリア。門をくぐると少しずつ変わる
const MOODS = [
  { sky: ['#2f8fe4', '#c4e8ff', '#9cc3cf'], cloud: 0.95, star: 0, sun: [0.5, 0.6, -0.62], sunC: '#fff3cf', fog: ['#cde6f3', 46, 185], hs: '#edf6ff', hg: '#ab9478', hemi: 1.62, sc: '#fff1d2', pw: 2.75, dir: [0.55, 1.15, -0.5], sea: ['#1f7fb4', '#5fd0d2'] },
  { sky: ['#4a9fdc', '#ffe2b4', '#c79a68'], cloud: 0.85, star: 0, sun: [0.55, 0.42, 0.72], sunC: '#fff0c0', fog: ['#efd2a4', 40, 150], hs: '#e8f4ff', hg: '#a8835c', hemi: 1.55, sc: '#fff0d0', pw: 2.75, dir: [0.65, 1.1, -0.45], sea: ['#2f7f9c', '#7ec9b8'] },
  { sky: ['#3f70b8', '#ffb765', '#b06848'], cloud: 0.7, star: 0, sun: [0.45, 0.2, 0.86], sunC: '#ffb45a', fog: ['#f0ab6c', 36, 150], hs: '#fff0e0', hg: '#94705a', hemi: 1.42, sc: '#ffdca8', pw: 2.8, dir: [0.8, 0.85, -0.4], sea: ['#6b5f7c', '#d99a6c'] },
  { sky: ['#0c1538', '#3d4c94', '#171c3c'], cloud: 0.25, star: 1, sun: [0.75, 0.42, 0.45], sunC: '#dfe8ff', fog: ['#2a3468', 34, 135], hs: '#a9bcff', hg: '#4a4470', hemi: 1.45, sc: '#e6ecff', pw: 1.9, dir: [0.2, 1.15, -0.62], sea: ['#111b46', '#33488c'] },
  { sky: ['#5db6f2', '#ffe6f2', '#efb3cb'], cloud: 0.95, star: 0, sun: [0.8, 0.5, 0.25], sunC: '#fff6d8', fog: ['#fbdce9', 40, 155], hs: '#fff4fb', hg: '#b88ea0', hemi: 1.6, sc: '#fff2da', pw: 2.65, dir: [-0.35, 1.15, -0.6], sea: ['#58a6d4', '#ffc4d8'] },
  { sky: ['#3b3f9e', '#e9a8dc', '#7a5a9c'], cloud: 0.6, star: 0.7, sun: [0.74, 0.34, -0.58], sunC: '#fff2c8', fog: ['#a98ccf', 36, 145], hs: '#dfe0ff', hg: '#6a5a86', hemi: 1.5, sc: '#ffe6c8', pw: 2.3, dir: [-0.55, 1.15, 0.35], sea: ['#3a3f8c', '#9a86d8'] },
  { sky: ['#5747a0', '#ffa88c', '#a8686c'], cloud: 0.8, star: 0.25, sun: [0.66, 0.17, -0.74], sunC: '#ff9a5c', fog: ['#f2b096', 38, 150], hs: '#ffeadf', hg: '#97705f', hemi: 1.5, sc: '#ffe2b8', pw: 2.65, dir: [-0.62, 1.1, 0.5], sea: ['#5a4688', '#ee9a88'] },
];
const srgb = (c) => new C3(c).convertLinearToSRGB();
const MD = MOODS.map((m) => ({ ...m, a: srgb(m.sky[0]), b: srgb(m.sky[1]), c: srgb(m.sky[2]), sv: new V3(...m.sun).normalize(), sC: srgb(m.sunC), fC: new C3(m.fog[0]), hS: new C3(m.hs), hG: new C3(m.hg), sL: new C3(m.sc), dv: new V3(...m.dir).normalize(), s0: srgb(m.sea[0]), s1: srgb(m.sea[1]) }));

export function islandWorld() { const m = MOODS[0]; return new World({ sky: m.sky, sky2: { cloud: m.cloud, sun: m.sun, sunC: m.sunC }, fog: m.fog, light: { sky: m.hs, ground: m.hg, hemi: m.hemi, sun: m.sc, power: m.pw, dir: m.dir, range: 15, map: 1024 }, env: 0.5, fov: 48, far: 900, marks: 44, max: 1500 }); }

const GROUND = ['#b4946a', '#8a8172', '#c2a3ae', '#a596b4', '#82955a', '#c4b083', '#8b90a4', '#d6c9a0', '#c39c74', '#b19a7c']; // エリア2,3,4…10,1 の地面の色
function lumOf(name) { const [c, g] = mkCv(16); cellTo(g, name, 0, 0, 16, 16); const d = g.getImageData(0, 0, 16, 16).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += Math.pow((d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255, 2.2); return s / 256; }
function groundMat() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.97, metalness: 0 }), u = (m.userData.u = { uT: { value: tileTex('stone') }, uC: { value: tileTex('concrete') }, uG: { value: GROUND.map((c) => new C3(c)) }, uO: { value: new Float32Array(10) }, uL: { value: new THREE.Vector2(1 / lumOf('stone'), 1 / lumOf('concrete')) } });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vW; uniform sampler2D uT, uC; uniform vec3 uG[10]; uniform float uO[10]; uniform vec2 uL;
      float hh(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
      float nn(vec2 q){ vec2 i = floor(q), f = fract(q); f = f*f*(3.-2.*f); return mix(mix(hh(i), hh(i+vec2(1,0)), f.x), mix(hh(i+vec2(0,1)), hh(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `
        float r = length(vW), dg = degrees(atan(vW.x, vW.y)), si = floor(dg / 36.); int ix = int(mod(si + 10., 10.) + .5); if (ix > 9) ix = 0;
        float an = radians(dg - (si + .5) * 36.), pu = r * sin(an), pv = r * cos(an);
        float w1 = nn(vW * .55), w2 = nn(vW * .13 + 7.), px = fwidth(vW.x) + fwidth(vW.y);
        float t1 = dot(texture2D(uT, vW * .17).rgb, vec3(.33)) * uL.x, t2 = dot(texture2D(uT, vW.yx * .046 + .37).rgb, vec3(.33)) * uL.x;
        float lum = mix(t1, 1., clamp(px * 5., 0., .8)) * .62 + t2 * .38;
        vec3 gr = uG[ix] * mix(.7, 1.22, clamp(lum * .55 + w2 * .35, 0., 1.)) * (.93 + .14 * w1);
        float pth = smoothstep(2.9, 1.7, abs(pu + (w2 - .5) * 3.4 * smoothstep(34., 48., pv)) + (w1 - .5) * 1.5) * uO[ix]; gr = mix(gr, uG[ix] * vec3(1.24, 1.2, 1.12), pth * .75);
        gr *= 1. - .3 * smoothstep(.66, .8, nn(vW * .21 + 31.)) * (1. - pth);
        // 広場の石だたみ
        float q = r / 1.7, k = floor(q), nb = floor(6.2832 * (k + .5) * 1.7 / 2.3), a2 = (dg / 360. + .5) * nb + mod(k, 2.) * .5; vec2 f = vec2(.5 - abs(fract(q) - .5), .5 - abs(fract(a2) - .5)) * vec2(1.7, 2.3);
        float jn = smoothstep(.075, .02, min(f.x, f.y)) * clamp(1.4 - px * 9., 0., 1.), id = hh(vec2(k, mod(floor(a2), nb))), out1 = step(12.6, r) * step(r, 26.6);
        float ct = dot(texture2D(uC, vW * .13).rgb, vec3(.33)) * uL.y; vec3 pz = vec3(.60, .50, .37) * mix(1., ct, .55) * (.94 + .1 * w2); pz *= mix(1., (.9 + .2 * id) * (1. - .42 * jn), out1); pz = mix(pz, pz * vec3(1.1, 1.03, .92), step(.82, id) * out1);
        pz *= 1. - .16 * smoothstep(7.4, 9.4, r) * smoothstep(12.4, 9.4, r);
        diffuseColor.rgb = mix(pz, gr, smoothstep(26.4, 28.4, r + (w1 - .5) * 1.4));`);
  };
  m.customProgramCacheKey = () => 'pk-ground'; return m;
}
const SEA = () => new THREE.ShaderMaterial({ uniforms: { uTime: G.time, s0: { value: MD[0].s0.clone() }, s1: { value: MD[0].s1.clone() }, hz: { value: MD[0].b.clone() } }, vertexShader: 'varying vec3 w; void main(){ vec4 q = modelMatrix * vec4(position, 1.); w = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }',
  fragmentShader: `varying vec3 w; uniform float uTime; uniform vec3 s0, s1, hz; float h(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); } float n(vec2 q){ vec2 i = floor(q), f = fract(q); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
    void main(){ float r = length(w.xz), d = length(w.xz - cameraPosition.xz); float a = n(w.xz * .07 + uTime * vec2(.22, .1)) * .6 + n(w.xz * .19 - uTime * vec2(.2, .33)) * .4; vec3 c = mix(s0, s1, smoothstep(200., 119., r) * .8 + a * .2); c += smoothstep(.62, .68, a) * .09 * smoothstep(260., 60., d);
      float fo = smoothstep(.35, .8, sin((r - 119.) * .9 - uTime * 1.1 + a * 7.)) * smoothstep(131., 119., r); c = mix(c, vec3(.96, 1., 1.), fo * .6); c = mix(c, hz, smoothstep(140., 640., d)); gl_FragColor = vec4(c, 1.); }` });

const SPEED = { fan: 2.4, lamp: 3.2, bigfan: 0.9, wheel: 0.12, train: 0.42, mobile: 0.2, wind0: 1.7, wind1: 2.3, wind2: 1.4, wind3: 2, gate: 0.45, gkey: 0.8, record: 2, notes0: 0.35, notes1: -0.28, gnote: 0.6, gkasa: 0.5 };
const HN = 960, HC = 0.25, ON = 500, OC = 0.5, NEAR = 26; // NEAR=これより遠い所（m）は、軽い形（Blender で、角の数を少なくして作った物）で見せる
const isMark = (b, glow) => b.max.y > 16 || (b.max.y > (glow ? 8 : 12) && Math.hypot(b.min.x + b.max.x, b.min.z + b.max.z) > 170); // 遠くからの目印（城・校舎・タワー）。門の前からも見せる
export class Land {
  constructor() {
    const root = (this.root = new THREE.Group()), M = G.models; this.n = {}; this.spin = []; this.sway = []; this.flick = []; this.tiles = []; this.mvs = []; this.movs = []; this.cols = Array.from({ length: 11 }, () => []); this.spots = {}; this.open = {}; this.bars = {}; this.has = {}; this.t = 0; this.ct = 0; this.mw = -1; this.hm = new Uint8Array(HN * HN); this.ol = new Uint8Array(ON * ON).fill(255); this.oh = new Uint8Array(ON * ON);
    // 地面・がけ・海
    const own = (g, m) => { const o = new THREE.Mesh(g, m); root.add(o); return o; }; this.gm = groundMat(); const gd = own(new THREE.CircleGeometry(119.5, 128).rotateX(-PI / 2), this.gm); gd.receiveShadow = true; gd.frustumCulled = false;
    const ct = tileTex('stone', '#b89a78').clone(); ct.repeat.set(60, 2.2); own(new THREE.CylinderGeometry(119.5, 113, 9, 128, 1, true), new THREE.MeshStandardMaterial({ map: ct, roughness: 1 })).position.y = -4.52;
    this.sea = own(new THREE.RingGeometry(108, 860, 96, 6).rotateX(-PI / 2), SEA()); this.sea.position.y = -6.5; this.sea.renderOrder = -5;
    // 広場
    this.put([['plaza', 0, 0]], 13, 0); const ex = (this.ex = M.plaza.userData); for (const k in ex.spot) { const q = ex.spot[k]; this.spots[k] = { k, a: 0, x: q[0], z: q[2], r: q[3], d: k === 'podium' ? 0 : k === 'gacha' ? q[4] : q[4] + PI }; }
    // 門（開くエリアは専用の門。専用の形がまだ無ければ家電の門を借りる。ほかは工事中の門）と、その向こうの影
    const gx = [], sl = []; for (let n = 1; n <= 10; n++) { const a = AREA_ANG[n] * RAD, s = Math.sin(a), c = Math.cos(a), on = AREAS[n].open; if (on) this.put([[M['gate' + n] ? 'gate' + n : 'gate1', s * 28, c * 28, a]], 60, [0, n]); else { gx.push(['gatex', s * 28, c * 28, a]); if (M['sil' + n]) sl.push(['sil' + n, s * 64, c * 64, a, 1.35]); } }
    this.put(gx, 24, 0); this.put(sl, 46, -1, { shadow: false, far: 999 });
    // エリアのさかいの壁（どちらかのエリアが開いている所だけ）
    for (let n = 1; n <= 10; n++) { if (!AREAS[n].open && !AREAS[n === 1 ? 10 : n - 1].open) continue; const b = AREA_ANG[n] - 18, W = []; for (let i = 0; i < 21; i++) { const r = 34.5 + i * 4, k = i + b, a = b * RAD; W.push([['wall1', 'wall0', 'wall1', 'wall2', 'wall1'][Math.floor(hash(k, 1) * 5)], Math.sin(a) * r, Math.cos(a) * r, a + PI / 2 + (hash(k, 2) - 0.5) * 0.24 + (hash(k, 5) > 0.5 ? PI : 0), 1.04 + hash(k, 3) * 0.32]); } this.put(W, 17, -1, { side: -n, far: 70 }); } // 印 -1=10と1の間 -2=1と2 -3=2と3 -4=3と4 …
    // エリアの外のはしに積もったガラクタ（遠くから見えるだけ）
    const E2 = Array.from({ length: 11 }, () => []), KS = JUNK.filter((k) => M[k]); for (let i = 0; i < 54; i++) { const a = (i / 54) * TAU + hash(i, 6) * 0.06, r = 116.6 - hash(i, 7) * 2, x = Math.sin(a) * r, z = Math.cos(a) * r; E2[areaAt(x, z)].push([KS[Math.floor(hash(i, 8) * KS.length)], x, z, hash(i, 9) * 6, 2.2 + hash(i, 10) * 2.4, 0.3]); } E2.forEach((l, sec) => l.length && this.put(l, 999, -1, { shadow: false, far: 130, useFar: true, sec }));
    // 強化台の画面と、順位板
    this.kyo = ex.kyo.map((q, i) => { const a = (90 + 120 * i) * RAD, x = Math.sin(a) * 5.6, z = Math.cos(a) * 5.6, y = a + PI, [cv, g] = mkCv(512, 244), t = canvasTex(cv), m = own(new THREE.PlaneGeometry(2.08, 0.99), new THREE.MeshBasicMaterial({ map: t, toneMapped: false })); m.position.set(x - Math.sin(y) * 1.155, 3.55, z - Math.cos(y) * 1.155); m.rotation.y = y; const m2 = own(m.geometry, m.material); m2.position.set(x - Math.sin(y) * 1.4, 3.55, z - Math.cos(y) * 1.4); m2.rotation.y = y + PI; return { i, x, z, y, cv, g, t, m, top: new V3(q[0], q[1], q[2]) }; });
    { const q = ex.board, [cv, g] = mkCv(1024, 532), t = canvasTex(cv), m = own(new THREE.PlaneGeometry(7.86, 4.08), new THREE.MeshBasicMaterial({ map: t, toneMapped: false })); m.position.set(q[0], q[1], q[2]); m.rotation.y = q[3] * RAD; this.board = { cv, g, t }; }
    for (const q of AREAS) { if (!q || !q.open) continue; const n = q.id, a = AREA_ANG[n] * RAD, b = cloneModel('lockbar', false, { m: G.sceneMatte, g: G.sceneGlow }); if (!b) continue; b.position.set(Math.sin(a) * 28, 0, Math.cos(a) * 28); b.rotation.y = a; root.add(b); this.bars[n] = b; this.setOpen(n, false); }
  }
  setOpen(n, v) { this.open[n] = v; if (this.bars[n]) this.bars[n].visible = !v; this.gm.userData.u.uO.value[(n + 8) % 10] = v ? 1 : 0; }
  // 同じ種類の物をまとめて置く。list = [[名前, x, z, 向き, 大きさ, 高さ]…]、zone = 当たりを入れるエリア（-1 なら当たりなし）
  put(list, size, zone, o = {}) {
    const L = [], LF = [], box = []; let light = false; for (const [key, x, z, ry = 0, s = 1, y = 0] of list) {
      const md = G.models[key], mf = G.models[key + '_far']; if (!md) continue; const mt = TRS(x, y, z, ry, s), st = new THREE.Group(), fs = new THREE.Group(); let dy = null; for (const c of mf ? [...md.children, ...mf.children] : md.children) { const nm = nameOf(c); if (nm.startsWith('far_')) fs.add(c.clone(true)); else if (nm.startsWith('m_')) st.add(c.clone(true)); else if (!o.useFar) { dy = dy || new THREE.Group(); dy.add(c.clone(true)); } }
      const hf = fs.children.length > 0; if (o.useFar) L.push([fs, mt]); else { L.push([st, mt]); LF.push([hf ? fs : st, mt]); light = light || hf; } if (dy) { dy.applyMatrix4(mt); this.root.add(dy); this.moving(dy, o, zone); } if (zone !== -1) this.addCols(md.userData.col, x, z, ry, s, zone, box);
    }
    // 升目ごとに分ける。同じ升目の「近く用」と「遠く用」は、同じ q（場所と高さ）を見て、いつも同時に入れかわる。lod 0=いつも同じ形 1=近く用 2=遠く用
    const g = bake(L, G.sceneMatte, G.sceneGlow, o.shadow !== false), gf = light && bake(LF, G.sceneMatte, G.sceneGlow, false), ps = g.children.map((m) => m.geometry.attributes.position.array), Q = new Map(), my = [], Z = this.zoneOf(zone, o);
    for (const lod of light ? [1, 2] : [0]) for (const m of (lod === 2 ? gf : g).children) for (const c of cells(m, size)) { const b = c.geometry.boundingBox, u = c.userData; let q = Q.get(u.k); if (!q) Q.set(u.k, (q = { b: new THREE.Box3(), far: lod === 2, on: true })); if (q.far === (lod === 2)) { q.b.union(b); q.mark = q.mark || isMark(b, c.material === G.sceneGlow); } u.q = q; u.lod = lod; u.far = o.far || 80; u.z = Z; u.sec = o.sec || 0; my.push(c); }
    for (const q of Q.values()) { q.top = q.b.max.y; q.s = q.b.getBoundingSphere(new THREE.Sphere()); } for (const c of my) { this.root.add(c); this.tiles.push(c); }
    if (zone !== -1) for (const m of g.children) this.steps(m.geometry); for (const m of g.children) this.shade(m.geometry);
    for (const q of box) q.h = 0.4; if (box.length) for (const p of ps) for (let i = 0; i < p.length; i += 3) { const y = p[i + 1]; for (const q of box) if (y > q.h && inBox(q, p[i], p[i + 2], 0)) q.h = y; } // 当たりの高さ（カメラと弾に使う）
  }
  zoneOf(zone, o) { return o.side || (typeof zone === 'number' && zone > 0 ? zone : 0); }
  steps(g) { // 低い所（0.02〜0.8m）の上向きの面を、高さの表に書きこむ
    const p = g.attributes.position.array, ix = g.index.array, M = this.hm; for (let i = 0; i < ix.length; i += 3) {
      const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3, ya = p[a + 1], yb = p[b + 1], yc = p[c + 1], hi = Math.max(ya, yb, yc); if (hi > 0.8 || hi < 0.02) continue; const ax = p[a] / HC + HN / 2, az = p[a + 2] / HC + HN / 2, bx = p[b] / HC + HN / 2, bz = p[b + 2] / HC + HN / 2, cx = p[c] / HC + HN / 2, cz = p[c + 2] / HC + HN / 2, D = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (D > -0.02) continue; // 上向きだけ
      const x0 = Math.floor(Math.min(ax, bx, cx)), x1 = Math.floor(Math.max(ax, bx, cx)), z0 = Math.floor(Math.min(az, bz, cz)), z1 = Math.floor(Math.max(az, bz, cz)); if (x0 < 0 || z0 < 0 || x1 >= HN || z1 >= HN) continue;
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const X = x + 0.5, Z = z + 0.5, u = ((bz - cz) * (X - cx) + (cx - bx) * (Z - cz)) / D, v = ((cz - az) * (X - cx) + (ax - cx) * (Z - cz)) / D; if (u < 0 || v < 0 || u + v > 1) continue; const h = Math.round((u * ya + v * yb + (1 - u - v) * yc) * 250), k = z * HN + x; if (h > M[k]) M[k] = Math.min(255, h); }
    }
  }
  shade(g) { // カメラの前をふさぐ物の、いちばん低い所と高い所（10cm単位）を、50cm の升目ごとに書きとめる
    const p = g.attributes.position.array, ix = g.index.array, L = this.ol, T = this.oh, M = this.hm; for (let i = 0; i < ix.length; i += 3) {
      const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3, ax = p[a], ay = p[a + 1], az = p[a + 2], bx = p[b], by = p[b + 1], bz = p[b + 2], cx = p[c], cy = p[c + 1], cz = p[c + 2]; if (Math.max(ay, by, cy) < 0.6) continue;
      const n = Math.ceil(Math.max(Math.abs(ax - bx), Math.abs(bx - cx), Math.abs(cx - ax), Math.abs(az - bz), Math.abs(bz - cz), Math.abs(cz - az), Math.abs(ay - by), Math.abs(by - cy), Math.abs(cy - ay)) / 0.42) || 1;
      for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) { const w = n - u - v, x = (ax * u + bx * v + cx * w) / n, y = (ay * u + by * v + cy * w) / n, z = (az * u + bz * v + cz * w) / n, X = Math.floor(x / OC) + ON / 2, Z = Math.floor(z / OC) + ON / 2; if (X < 0 || Z < 0 || X >= ON || Z >= ON) continue; const f = M[Math.min(HN - 1, Math.max(0, Math.floor(z / HC) + HN / 2)) * HN + Math.min(HN - 1, Math.max(0, Math.floor(x / HC) + HN / 2))] / 250; if (y < f + 0.4) continue; const k = Z * ON + X, q = Math.min(254, Math.round(y * 10)); if (q < L[k]) L[k] = q; if (q > T[k]) T[k] = q; }
    }
  }
  floor(x, z) { // 足もとの高さ（まわり4つの升目をなめらかに）
    const X = x / HC + HN / 2 - 0.5, Z = z / HC + HN / 2 - 0.5, i = Math.floor(X), j = Math.floor(Z), M = this.hm; if (i < 0 || j < 0 || i >= HN - 1 || j >= HN - 1) return 0; const u = X - i, v = Z - j, k = j * HN + i; return ((M[k] * (1 - u) + M[k + 1] * u) * (1 - v) + (M[k + HN] * (1 - u) + M[k + HN + 1] * u) * v) / 250;
  }
  // 建物や物を通りぬけないように、外へ押し出す。o=[x,z] R=自分の半径
  push(o, R, zone) {
    let hit = false; for (const q of this.cols[zone] || []) {
      const dx = o[0] - q.x, dz = o[1] - q.z; if (q.r) { const r = q.r + R, d2 = dx * dx + dz * dz; if (d2 >= r * r) continue; const d = Math.sqrt(d2) || 0.01; o[0] = q.x + (dx / d) * r; o[1] = q.z + (dz / d) * r; hit = true; continue; }
      if (dx * dx + dz * dz > (q.w + q.d + R) ** 2) continue; let u = dx * q.c - dz * q.s, v = dx * q.s + dz * q.c; const au = Math.abs(u), av = Math.abs(v); if (au >= q.w + R || av >= q.d + R) continue;
      if (au <= q.w && av <= q.d) { if (q.w - au < q.d - av) u = (u < 0 ? -1 : 1) * (q.w + R); else v = (v < 0 ? -1 : 1) * (q.d + R); } else { const cu = clamp(u, -q.w, q.w), cv = clamp(v, -q.d, q.d), eu = u - cu, ev = v - cv, d = Math.hypot(eu, ev); if (d >= R) continue; u = cu + (eu / d) * R; v = cv + (ev / d) * R; }
      o[0] = q.x + u * q.c + v * q.s; o[1] = q.z - u * q.s + v * q.c; hit = true;
    } return hit;
  }
  moving(g, o, zone) {
    g.updateMatrixWorld(true); for (const c of [...g.children]) { const w = new THREE.Group(), b = new THREE.Box3().setFromObject(c); g.add(w); w.add(c); w.userData = { q: { b, top: b.max.y, mark: isMark(b, false), s: b.getBoundingSphere(new THREE.Sphere()) }, far: o.far || 80, z: this.zoneOf(zone, o), sec: 0 }; this.movs.push(w); const nm = nameOf(c); if (/^swing/.test(nm) && !/crane|boom/.test(nm) && Math.min(b.max.x - b.min.x, b.max.z - b.min.z) > 1.3) c.traverse((m) => { if (!m.isMesh) return; const q = m.geometry.attributes.position, A = new Float32Array(q.count * 3); for (let i = 0; i < q.count; i++) _v.fromBufferAttribute(q, i).applyMatrix4(m.matrixWorld).toArray(A, i * 3); this.shade({ attributes: { position: { array: A } }, index: m.geometry.index }); }); } // 遠くて土台が見えない時は、動く部品も出さない。ガチャのトラックの荷台のような大きな部品は、カメラの前をふさぐ物にも数える
    g.traverse((c) => { const nm = nameOf(c), m = NODE.exec(nm); if (c.isMesh) { const gl = c.userData.glow; c.material = gl ? G.sceneGlow : G.sceneMatte; c.castShadow = !gl && o.shadow !== false; c.receiveShadow = !gl; this.mvs.push(c); } if (m) { this.n[m[3]] = c; c.userData.p0 = c.position.clone(); if (m[1] === 'spin') this.spin.push([c, m[2], SPEED[m[3]] || 1]); else if (/crane|boom/.test(m[3])) this.sway.push([c, m[2], c.rotation[m[2]], /metro/.test(m[3])]); } else if (nm.startsWith('flick_')) this.flick.push([c, +nm.slice(6)]); }); }
  addCols(col, x, z, ry, s, zone, box) { const c = Math.cos(ry), n = Math.sin(ry), zs = Array.isArray(zone) ? zone : [zone]; for (const q of col || []) { const X = x + (q[0] * c + q[1] * n) * s, Z = z + (-q[0] * n + q[1] * c) * s, t = (q[4] || 0) + ry, b = q.length < 4 ? { x: X, z: Z, r: q[2] * s } : { x: X, z: Z, w: q[2] * s, d: q[3] * s, c: Math.cos(t), s: Math.sin(t) }; for (const k of zs) this.cols[k].push(b); box.push(b); } }
  addArea(n) { if (this.has[n] || !G.models['area' + n]) return; this.has[n] = true; const a = AREA_ANG[n] * RAD; this.put([['area' + n, 0, 0, a]], 17, n); const sp = G.models['area' + n].userData.spot || {}; for (const k in sp) { const q = sp[k], [x, z] = outA(n, q[0], q[2]); this.spots[k + n] = { k, a: n, x, z, r: q[3], d: q[4] + PI + a }; } this.ct = 0; }
  attach(w) { this.w = w; w.scene.add(this.root); this.mw = -1; this.ct = 0; }
  detach() { this.root.removeFromParent(); this.w = null; }
  tick(dt, cp, x, z, zone) {
    this.t += dt; const t = this.t; for (const [o, a, v] of this.spin) o.rotation[a] += v * dt; for (const [o, a, r, me] of this.sway) o.rotation[a] = r + (me ? Math.sin(t * 2.6) * 0.42 : Math.sin(t * 0.21) * 0.35); /* me=メトロノームのふりこ */ for (const [o, n] of this.flick) o.visible = hash(Math.floor(t * (n % 3 ? 5 : 9)) + n * 7) > (Math.sin(t * 0.7 + n) > 0.6 ? 0.45 : 0.06);
    if ((this.ct -= dt) <= 0) { this.ct = 0.15; for (const L of [this.tiles, this.movs]) for (const m of L) { const u = m.userData, p = u.q, s = p.s, d = Math.hypot(s.center.x - cp.x, s.center.z - cp.z) - s.radius, q = u.z; let far = u.far; if (u.sec) { const k = Math.abs(u.sec - zone); if (zone ? k > 1 && k < 9 : this.open[u.sec] && this.has[u.sec]) far = 0; } else if (q > 0) { if (zone && zone !== q) far = p.top > 7 ? 60 : 0; else if (!zone) far = !this.open[q] ? 46 : p.mark ? 124 : 62; } else if (q < 0) far = zone ? (q === -zone || q === -(zone % 10) - 1 ? far : 0) : 46; if (u.lod) p.on = d < (q > 0 && q !== zone ? (zone ? 9 : 20) : NEAR) + (p.on ? 3 : 0); /* 自分がいないエリアは、壁の上や門の中に少し見えるだけなので、早めに軽い形にする */ m.visible = d < far && (!u.lod || p.on === (u.lod === 1)); } }
    this.mood(x, z, zone, dt);
  }
  mood(x, z, zone, dt) { // 空・霧・明かりを、いる場所に合わせてまぜる
    const r = Math.hypot(x, z), n = zone || (r > 24 ? areaAt(x, z) : 0), g = n && MD[n] && this.open[n] ? ease(clamp((r - 27) / 17, 0, 1)) : 0, id = g > 0 ? n : 0; if (this.mw < 0) { this.mw = g; this.mi = id; } if (id && id !== this.mi && this.mw < 0.02) this.mi = id; this.mw += clamp((id === this.mi || !id ? g : 0) - this.mw, -dt * 1.4, dt * 1.4); const k = this.mw, A = MD[0], B2 = MD[this.mi || 0], w = this.w; if (Math.abs(k - (this.mk2 == null ? -9 : this.mk2)) < 0.001 && this.mw2 === w) return; this.mk2 = k; this.mw2 = w;
    const u = w.sky.material.uniforms, S = this.sea.material.uniforms, f = w.scene.fog, L = w.L; u.a.value.copy(A.a).lerp(B2.a, k); u.b.value.copy(A.b).lerp(B2.b, k); u.c.value.copy(A.c).lerp(B2.c, k); u.star.value = mix(A.star, B2.star, k); u.cl.value = mix(A.cloud, B2.cloud, k); u.sun.value.copy(A.sv).lerp(B2.sv, k).normalize(); u.sunC.value.copy(A.sC).lerp(B2.sC, k);
    S.s0.value.copy(A.s0).lerp(B2.s0, k); S.s1.value.copy(A.s1).lerp(B2.s1, k); S.hz.value.copy(u.b.value); f.color.copy(A.fC).lerp(B2.fC, k); f.near = mix(A.fog[1], B2.fog[1], k); f.far = mix(A.fog[2], B2.fog[2], k); L.hemi.color.copy(A.hS).lerp(B2.hS, k); L.hemi.groundColor.copy(A.hG).lerp(B2.hG, k); L.hemi.intensity = mix(A.hemi, B2.hemi, k); L.sun.color.copy(A.sL).lerp(B2.sL, k); L.sun.intensity = mix(A.pw, B2.pw, k); L.d.copy(A.dv).lerp(B2.dv, k).normalize();
  }
  tall(x, z, y, zone) { const i = Math.floor(x / OC) + ON / 2, j = Math.floor(z / OC) + ON / 2, v = y * 10; if (i >= 0 && j >= 0 && i < ON && j < ON) { const k = j * ON + i; if (this.oh[k] > v && this.ol[k] < v + 5) return true; } if (!zone) for (const p of this.ex.podium || []) if (y < Math.max(p[1], p[1] * 0.75 + 1.1) && Math.hypot(x - p[0], z - p[2]) < 2.3) return true; return false; } // 展示台は、足元まで見えるように少し高めに見る
  // カメラから (x,y,z) までの間に、物があるか（自分のロボが隠れたかを知るため）
  hides(cp, x, y, z) {
    const r = (this.ry = this.ry || new THREE.Raycaster()); _v.set(x, y, z).sub(cp); const L = _v.length(); r.set(cp, _v.divideScalar(L)); r.near = 0; r.far = L - 0.5;
    const hit = (m) => { const b = m.geometry.boundingSphere; if (b && m.userData.z != null && !r.ray.intersectsSphere(b)) return false; return r.intersectObject(m, false).length > 0; }; for (const m of this.tiles) if (m.visible && hit(m)) return true; for (const m of this.mvs) if (hit(m)) return true; return false;
  }
  // 強化台の画面に描く。d = {id, p, rate, name, s:状態} か null
  screenKyo(i, d) {
    const k = this.kyo[i], g = k.g, W = 512, H0 = 244; g.fillStyle = '#141d2b'; g.fillRect(0, 0, W, H0); g.fillStyle = 'rgba(120,190,255,.07)'; for (let y = 0; y < H0; y += 6) g.fillRect(0, y, W, 2); g.textAlign = 'center'; g.textBaseline = 'middle'; const F2 = (s) => `900 ${s}px "Hiragino Maru Gothic ProN","Yu Gothic UI",Meiryo,sans-serif`;
    if (!d) { g.fillStyle = '#ffb347'; g.font = F2(64); g.fillText('強化台', W / 2, 92); g.fillStyle = '#cfe2f5'; g.font = F2(30); g.fillText('たたけば、強くなる…かも', W / 2, 172); } else {
      const c = ICON.at[d.id]; if (c != null && ICON.cv) { const C = ICON.cols, s = ICON.cv.width / C; g.drawImage(ICON.cv, (c % C) * s, Math.floor(c / C) * s, s, s, 16, 34, 176, 176); g.strokeStyle = RC[PARTS[d.id].rar]; g.lineWidth = 8; g.strokeRect(16, 34, 176, 176); } g.textAlign = 'left'; const res = { o: ['成功！', '#7dff8a'], x: ['+0に…', '#9db7d6'], b: ['こわれた', '#ff6a55'] }[d.s];
      g.fillStyle = '#cfe2f5'; g.font = F2(28); g.fillText(String(d.name || '').slice(0, 10), 210, 36); if (res) { g.fillStyle = res[1]; g.font = F2(d.s === 'b' ? 66 : 74); g.fillText(res[0], 210, 102); g.fillStyle = '#fff'; g.font = F2(52); g.fillText(d.s === 'b' ? `+${d.p} ここに眠る` : `+${d.p}`, 210, 186); } else { g.fillStyle = '#fff'; g.font = F2(66); g.fillText(`+${d.p}→+${d.p + 1}`, 210, 98); g.fillStyle = d.rate >= 0.7 ? '#7dff8a' : d.rate >= 0.4 ? '#ffd84a' : '#ff7a5c'; g.font = F2(40); g.fillText('成功', 210, 188); g.font = F2(80); g.fillText(Math.round(d.rate * 100) + '%', 304, 182); }
    } k.t.needsUpdate = true;
  }
}

// ============================================================
//  ゴミ山（はじめての人が、頭とコアだけで目を覚ます谷）。道は「太い線」をつないだ形
// ============================================================
const WAY = [[0, -3, 0, 3, 6.2], [0, 3, 4, 15, 3.2], [4, 17, 2, 21, 5.4], [2, 21, -6, 36, 3.2], [-6, 41, -5, 44, 7.2], [-5, 44, 0, 66, 3.4]]; // [x0, z0, x1, z1, 太さ]
const wayOf = (x, z, out, list = WAY) => { let b = 1e9; for (const [a, c, e, f, r] of list) { const u = e - a, v = f - c, k = clamp(((x - a) * u + (z - c) * v) / (u * u + v * v || 1), 0, 1), px = a + u * k, pz = c + v * k, d = Math.hypot(x - px, z - pz) - r; if (d < b) { b = d; if (out) { out[0] = px; out[1] = pz; out[2] = r; } } } return b; }; // 道のはしまでの距離（中はマイナス）
const WAY2 = [...WAY, [0, 66, 0, 120, 9]], hillY = (x, z) => { const d = wayOf(x, z, null, WAY2) - 0.1; if (d < -1) return 0; const n = hash(Math.round(x * 3) + Math.round(z * 3) * 57, 4); return d < 0 ? 0 : 7.6 * (1 - Math.exp(-d / 6)) + (n - 0.5) * Math.min(1, d / 2.4) * 1.1; };
const onWay = (i, t) => { const [a, c, e, f] = WAY[i]; return [mix(a, e, t), mix(c, f, t), Math.atan2(e - a, f - c)]; };
export function yardWorld() { return new World({ sky: ['#4f86c8', '#ffdcb4', '#b98a6a'], sky2: { cloud: 0.9, sun: [-0.14, 0.17, 0.97], sunC: '#fff0c4' }, fog: ['#f3d3ae', 16, 98], light: { sky: '#eef2ff', ground: '#a67f60', hemi: 1.5, sun: '#ffe9c8', power: 2.6, dir: [-0.62, 1.0, -0.4], range: 13, map: 1024 }, env: 0.5, fov: 48, far: 420, marks: 40, max: 1200 }); }
const _yo = [0, 0, 0];
export class Yard {
  constructor(w) {
    this.w = w; this.t = 0; const M = G.models, own = (g, m) => { const o = new THREE.Mesh(g, m); o.userData.own = o.userData.ownMat = true; w.scene.add(o); return o; };
    // 地面とゴミの山（1枚の地形）
    const X0 = -34, Z0 = -28, S = 1.2, NX = 58, NZ = 108, pos = [], uv = [], col = [], idx = [], c0 = new C3('#c9ab84'), c1 = new C3('#7d6650'), c2 = new C3('#5f5044'), c = new C3();
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const jx = i && i < NX ? (hash(i + j * 91, 1) - 0.5) * 0.5 : 0, jz = j && j < NZ ? (hash(i + j * 91, 2) - 0.5) * 0.5 : 0, x = X0 + (i + jx) * S, z = Z0 + (j + jz) * S, d = wayOf(x, z, null, WAY2), n = hash(i + j * 91, 3); pos.push(x, hillY(x, z), z); uv.push(x * 0.17, z * 0.17); c.copy(c0).lerp(c1, ease(clamp((d + 1.1) / 2.2, 0, 1))).lerp(c2, ease(clamp((d - 2) / 9, 0, 1)) * 0.7).multiplyScalar(0.86 + n * 0.26); col.push(c.r, c.g, c.b); }
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, e = a + NX + 1, f = e + 1; if ((i + j) & 1) idx.push(a, e, b, b, e, f); else idx.push(a, e, f, a, f, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); const gd = own(g, new THREE.MeshStandardMaterial({ map: tileTex('stone'), vertexColors: true, roughness: 0.98 })); gd.receiveShadow = true; gd.material.color.setScalar(1.55);
    const out = own(new THREE.CircleGeometry(300, 40).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ color: '#c79f74', roughness: 1 })); out.position.y = -0.35;
    // 山に積もったガラクタ
    const L = [], KS = JUNK.filter((k) => M[k]), farOf = (k) => { const f = new THREE.Group(); for (const q of M[k].children) if (nameOf(q).startsWith('far_')) f.add(q.clone()); f.traverse((q) => { if (q.isMesh) q.userData = { ...q.userData }; }); return f; }; let no = 0; const mid = {}, midOf = (k) => { if (mid[k]) return mid[k]; const b = new THREE.Box3().setFromObject(farOf(k)), e = b.getSize(new V3()); return (mid[k] = [b.getCenter(new V3()), Math.max(e.x, e.y, e.z)]); }; this.big = [];
    for (let z = -20; z < 92; z += 2.4) for (let x = -30; x < 32; x += 2.4) { no++; const px = x + (hash(no, 11) - 0.5) * 1.9, pz = z + (hash(no, 12) - 0.5) * 1.9, d = wayOf(px, pz, null, WAY2), r = hash(no, 13); if (d < 0.75 || d > 15 || r > (d < 2.6 ? 0.92 : d < 6.5 ? 0.6 : 0.34) || (px > 2.5 && px < 13 && pz < -3 && Math.abs(pz + 3 + px * 0.86) < 3)) continue; const s = d < 2.6 ? 1.25 + hash(no, 14) * 0.8 : d < 6.5 ? 2 + hash(no, 14) * 1.3 : 3 + hash(no, 14) * 2; const k = KS[Math.floor(hash(no, 15) * KS.length)], [m, e] = midOf(k), sc = Math.min(s, (d < 2.6 ? 1.75 : d < 6.5 ? 3 : 5) / e), y = hillY(px, pz) + 0.14 * e * sc, h = new THREE.Group(), o = farOf(k); o.position.copy(m).multiplyScalar(-1); h.add(o); L.push([h, TRS(px, y, pz, hash(no, 16) * 6.28, sc, (hash(no, 17) - 0.5) * 1.5, (hash(no, 18) - 0.5) * 1.5)]); if (d < 6.5) this.big.push([px, pz, e * sc * 0.55 + 0.25, y + e * sc * 0.55]); }
    this.back = bake(L, G.sceneMatte, G.sceneGlow, true); for (const m of [...this.back.children]) for (const q of cells(m, 15)) { q.userData.own = true; w.scene.add(q); }
    // 遠くの島の影
    const sl = []; for (const [k, x, z, ry, s] of [['sil7', 26, 150, 0.2, 1.5], ['sil6', -34, 140, 0.5, 1.4], ['sil5', -8, 176, 0, 1.3], ['sil9', 58, 120, -0.6, 1.4]]) if (M[k]) sl.push([cloneModel(k), TRS(x, -1, z, ry + PI, s)]); if (sl.length) w.scene.add(bake(sl));
    // 出口の光と、立て札
    this.gl = own(new THREE.PlaneGeometry(26, 15).translate(0, 7.5, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, uniforms: { uTime: G.time, a: { value: 0.55 } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; uniform float uTime, a; void main(){ float x = (u.x - .5) * 2., r = pow(max(0., 1. - abs(x)), 1.6) * pow(max(0., 1. - u.y), 1.1); float b = .75 + .25 * sin(x * 26. + sin(uTime * .5) * 2.) * sin(x * 11. - uTime * .4); gl_FragColor = vec4(vec3(1., .86, .55) * r * b * a, 1.); }' })); this.gl.position.set(0, -0.2, 70); this.gl.rotation.y = PI; this.gl.renderOrder = 11;
    { const [cv, q] = mkCv(512, 256); cellTo(q, 'card', 0, 0, 512, 256); q.fillStyle = '#4a2c14'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = '900 118px "Hiragino Maru Gothic ProN","Yu Gothic UI",Meiryo,sans-serif'; q.fillText('広場', 176, 136); q.lineWidth = 26; q.lineCap = q.lineJoin = 'round'; q.strokeStyle = '#d8401c'; q.beginPath(); q.moveTo(316, 132); q.lineTo(456, 132); q.moveTo(402, 78); q.lineTo(458, 132); q.lineTo(402, 186); q.stroke(); const [x, z, a] = onWay(5, 0.12), b = own(new THREE.BoxGeometry(2.1, 1.05, 0.08), new THREE.MeshStandardMaterial({ map: canvasTex(cv), roughness: 0.95 })), p = own(new THREE.CylinderGeometry(0.06, 0.07, 1.9, 8), new THREE.MeshStandardMaterial({ map: tileTex('wood'), roughness: 1 })), sx = x - Math.cos(a) * -2.7, sz = z - Math.sin(a) * 2.7; b.position.set(sx, 1.75, sz); b.rotation.set(0, a + PI + 0.25, -0.07); p.position.set(sx, 0.85, sz + 0.09); b.castShadow = p.castShadow = true; }
    // 道をふさぐガラクタの山（0=ダッシュ 1=パンチ 2=敵をたおすと開く）
    this.bars = [onWay(1, 0.62), onWay(3, 0.33), onWay(5, 0.36)].map(([x, z, a], n) => { const q = { x, z, a, s: Math.sin(a), c: Math.cos(a), on: true, sh: 0, hp: 3, t: 0, ps: [], root: grp(w.scene, x, 0, z) }; q.root.rotation.y = a; const T = [[-3.1, 0.5, 0], [-2, 0.45, 0.1], [-0.8, 0.5, -0.1], [0.4, 0.45, 0.12], [1.6, 0.5, -0.05], [2.9, 0.5, 0.05], [-2.4, 1.5, 0], [-1.1, 1.55, 0.05], [0.1, 1.6, -0.05], [1.2, 1.5, 0.05], [2.3, 1.45, 0], [-0.5, 2.5, 0], [0.8, 2.45, 0]]; T.forEach(([u, y, v], i) => { const k = KS[Math.floor(hash(i + n * 31, 21) * KS.length)], o = farOf(k), b = new THREE.Box3().setFromObject(o), e = b.getSize(new V3()), m = b.getCenter(new V3()), sc = 1.45 / Math.max(e.x, e.y, e.z), h = grp(q.root, u, y, v); o.position.copy(m).multiplyScalar(-1); const h2 = grp(h); h2.scale.setScalar(sc); h2.rotation.set((hash(i + n * 31, 22) - 0.5) * 2, hash(i, 23 + n) * 6, (hash(i, 24 + n) - 0.5) * 2); h2.add(o); o.traverse((f) => { if (f.isMesh) { f.material = f.userData.glow ? G.sceneGlow : G.sceneMatte; f.castShadow = f.receiveShadow = !f.userData.glow; } }); q.ps.push({ h, x: u, y, z: v, v: null }); }); return q; });
  }
  tall(x, z, y) { const d = wayOf(x, z); if (d > 0.7 && y < hillY(x, z) + 1.5) return true; if (d > -0.4) for (const b of this.big) if (Math.abs(x - b[0]) < b[2] && y < b[3] && Math.hypot(x - b[0], z - b[1]) < b[2]) return true; return false; }
  // 道の外と、ふさがっている所から押し返す。o=[x,z]
  bound(o, R) {
    let hit = false; const d = wayOf(o[0], o[1], _yo) + R; if (d > 0) { const dx = o[0] - _yo[0], dz = o[1] - _yo[1], l = Math.hypot(dx, dz) || 1, r = _yo[2] - R; o[0] = _yo[0] + (dx / l) * r; o[1] = _yo[1] + (dz / l) * r; hit = true; }
    for (const q of this.bars) { if (!q.on) continue; const dx = o[0] - q.x, dz = o[1] - q.z, u = dx * q.c - dz * q.s, v = dx * q.s + dz * q.c, m = 0.75 + R; if (Math.abs(u) > 4.4 || v < -m || v > 3) continue; o[0] -= q.s * (v + m); o[1] -= q.c * (v + m); hit = true; } return hit;
  }
  near(i, p) { const q = this.bars[i], dx = p.x - q.x, dz = p.z - q.z, u = dx * q.c - dz * q.s, v = dx * q.s + dz * q.c; return Math.abs(u) < 4.2 ? -v : 99; } // 手前にいる時の、かべまでの距離
  hit(i, v = 1) { const q = this.bars[i], w = this.w; q.sh = 1; for (let k = 0; k < 3; k++) w.fx.chips(q.x + rand(-1.4, 1.4), rand(0.6, 2), q.z - 0.6, 5, ['#8a7a60', '#9aa3aa', '#c99a63', '#e4472f'], 3, 4, 0.13, 1); w.fx.smoke(q.x, 0.8, q.z - 0.7, 6, '#d9c8a8', 0.9, 0.5, 0.7); w.shake(0.25 * v); }
  burst(i, dx = null, dz = null) { // はじけ飛んで、道が開く
    const q = this.bars[i], w = this.w; if (!q.on) return; q.on = false; q.t = 0; for (const p of q.ps) p.v = [p.x * rand(0.9, 1.9) + rand(-1, 1), rand(5, 10), rand(3, 9), rand(-7, 7), rand(-7, 7), rand(0, 0.12)]; w.shake(0.85); w.snd('fall', 1); w.snd('thud', 1); w.later(0.25, () => w.snd('clang', 0.7)); for (let k = -3; k <= 3; k++) { const x = q.x + q.c * k, z = q.z - q.s * k; w.fx.smoke(x, 0.5, z, 5, '#d9c8a8', 1, 0.9, 1.2, 1); w.fx.chips(x, 1.2, z, 7, ['#8a7a60', '#9aa3aa', '#c99a63', '#e4472f', '#58a8e0'], 6, 8, 0.17, 1.5); } w.mk.add(K.SHOCK, q.x, 0.07, q.z, 4.6, '#ffe2a8', 0.5);
  }
  tick(dt) {
    this.t += dt; for (const q of this.bars) {
      if (q.on) { if (q.sh > 0) { q.sh = Math.max(0, q.sh - dt * 3.4); q.root.rotation.z = Math.sin(this.t * 60) * 0.035 * q.sh; q.root.position.y = Math.abs(Math.sin(this.t * 47)) * 0.05 * q.sh; } continue; }
      if (!q.root.visible) continue; q.t += dt; for (const p of q.ps) { const v = p.v; if (q.t < v[5]) continue; v[1] -= 20 * dt; p.x += v[0] * dt; p.y += v[1] * dt; p.z += v[2] * dt; if (p.y < 0.3 && v[1] < 0) { p.y = 0.3; v[1] *= -0.35; v[0] *= 0.6; v[2] *= 0.6; } p.h.position.set(p.x, p.y, p.z); p.h.rotation.x += v[3] * dt; p.h.rotation.z += v[4] * dt; p.h.scale.setScalar(clamp((1.7 - q.t) * 2.2, 0.001, 1)); } if (q.t > 1.7) q.root.visible = false;
    }
  }
}
export const yardAt = onWay;

// ---------- 島のカメラ（指でなぞって回す。施設の前では決まった場所へ動く） ----------
export class WalkCam {
  constructor(w, land, yaw = 0) { this.w = w; this.land = land; this.yaw = yaw; this.pit = 0.27; this.D = 6.9; this.d = 6.9; this.l = new V3(); this.first = true; this.idle = 9; this.shot = null; this.from = null; this.t = 1; this.dur = 0.7; this.P = new V3(); this.L = new V3(); this.off = 0; this.ox = 0; this.lift = 0; this.aim = null; this.hi = 0; }
  look(dx, dy, inv = 1) { if (this.shot) return; this.yaw -= dx * 0.0056 * inv; this.pit = clamp(this.pit + dy * 0.0036, -0.1, 1.15); this.idle = 0; }
  to(P, L, sec = 0.75) { if (!this.P.lengthSq()) { this.P.copy(P); this.L.copy(L); } this.from = [this.P.clone(), this.L.clone()]; this.shot = [new V3().copy(P), new V3().copy(L)]; this.t = 0; this.dur = sec; }
  free(sec = 0.6) { if (!this.shot) return; this.from = [this.P.clone(), this.L.clone()]; this.shot = null; this.t = 0; this.dur = sec; this.off = 0; }
  // 頭からカメラまでの線が、何かに当たるまでの長さ。low＝足もとからの線も通るか（体が見えるか）
  clear(pit, D0, zone) {
    const l = this.l, g = this.land, cp = Math.cos(pit), sp = Math.sin(pit), sx = -Math.sin(this.yaw) * cp, sz = -Math.cos(this.yaw) * cp; let D = D0; for (let d = 0.8; d <= D0; d += 0.4) if (g.tall(l.x + sx * d, l.z + sz * d, l.y + sp * d - 0.15, zone)) { D = Math.max(1.4, d - 0.5); break; }
    const y = l.y - 0.7, k = (l.y + sp * D - y) / D; this.low = true; for (let d = 0.8; d < D - 0.3; d += 0.4) if (g.tall(l.x + sx * d, l.z + sz * d, y + k * d, zone)) { this.low = false; break; } return D;
  }
  frame(dt, p, st, zone) {
    const w = this.w; this.idle += dt; this.D += ((this.aim == null ? 6.9 : 8.3) - this.D) * Math.min(1, dt * 2);
    if (this.aim != null && this.idle > 0.7) { let df = this.aim - this.yaw; df = Math.atan2(Math.sin(df), Math.cos(df)); const a = Math.abs(df), s = df < 0 ? -1 : 1; if (a > 0.72) this.yaw += s * Math.min(a - 0.72, dt * Math.min(2.2, (a - 0.72) * 2.6 + 0.2)); else if (a < 0.44) this.yaw -= s * Math.min(0.44 - a, dt * 0.9); } // 戦っている時は、相手が画面に入って、自分のかげに隠れない角度へ少しずつ回す
    else if (st.spd > 1 && this.idle > 1.1) { let df = Math.atan2(st.mx, st.mz) - this.yaw; df = Math.atan2(Math.sin(df), Math.cos(df)); if (Math.abs(df) < 2.2) this.yaw += clamp(df, -0.9, 0.9) * dt * 0.85; }
    const l = this.l, k = this.first ? 1 : 1 - Math.exp(-dt * 13); _v.set(p.x, Math.max(0, p.y * 0.6) + 1.3 + this.lift, p.z); l.lerp(_v, k); this.hi += ((this.aim == null ? 0 : 0.18) - this.hi) * Math.min(1, dt * 2.2); const pit = this.pit + this.hi, D0 = this.D * (1 + Math.max(0, pit - 0.5) * 0.5); let up = 0, D1 = this.clear(pit, D0, zone), sc = Math.min(5, D1) + (this.low ? 2.2 : 0); for (let a = 0.15; sc < 7.19 - up * 1.6 && pit + a < 1.3; a += 0.15) { const q = this.clear(pit + a, D0, zone), v = Math.min(5, q) + (this.low ? 2.2 : 0) - a * 1.6; if (v > sc + 0.25) { sc = v; D1 = q; up = a; } } // 体がよく見える、いちばん低い角度をえらぶ
    const kk = this.first ? 1 : Math.min(1, dt * (up > (this.up || 0) ? 6 : 1.8)); this.up = (this.up || 0) + (up - (this.up || 0)) * kk; this.d += (D1 - this.d) * (this.first ? 1 : D1 < this.d ? Math.min(1, dt * 14) : Math.min(1, dt * 3.5)); this.first = false;
    const d = this.d, pt = pit + this.up, cp = Math.cos(pt), sp = Math.sin(pt), sx = -Math.sin(this.yaw) * cp, sz = -Math.cos(this.yaw) * cp, P1 = _v.set(l.x + sx * d, Math.max(0.35, l.y + sp * d), l.z + sz * d), L1 = _v2.set(l.x, l.y + 0.12, l.z);
    if (this.t < 1) this.t = Math.min(1, this.t + dt / this.dur); const q = ease(this.t); if (this.shot) { if (this.t < 1) { this.P.copy(this.from[0]).lerp(this.shot[0], q); this.L.copy(this.from[1]).lerp(this.shot[1], q); } else { this.P.copy(this.shot[0]); this.L.copy(this.shot[1]); } } else if (this.t < 1) { this.P.copy(this.from[0]).lerp(P1, q); this.L.copy(this.from[1]).lerp(L1, q); } else { this.P.copy(P1); this.L.copy(L1); }
    this.ox += (this.off - this.ox) * Math.min(1, dt * 6); const c = w.cam; if (Math.abs(this.ox) > 0.5) c.setViewOffset(R.w, R.h, this.ox, 0, R.w, R.h); else if (c.view) c.clearViewOffset(); w.place(this.P, this.L); w.sky.position.copy(c.position);
  }
}

// ---------- 歩く人（ほかの住人、留守番ロボ、展示台のロボ） ----------
const _wo = [0, 0];
export class Walker { // o = {parts, a, b, c, x, z, y, d:向き(rad), s:大きさ, win}
  constructor(w, o) { this.w = w; this.s = o.s || 1; this.o = o; this.rb = new Robot({ parts: o.parts, a: o.a, b: o.b, c: o.c || '#ffe28a', far: !!o.far }); w.deck.add(this.rb.root); this.rb.root.scale.setScalar(this.s); this.x = this.sx = o.x || 0; this.z = this.sz = o.z || 0; this.y = o.y || 0; this.dir = this.sd = o.d || 0; this.v = 0; this.age = 0; this.st = { spd: 0, mx: 0, mz: 0, y: 0, cd: [0, 0, 0, 0, 0, 0], win: !!o.win }; this.rb.root.position.set(this.x, this.y, this.z); this.vis = true; this.d2 = 0; this.sk = 0; }
  set(x, z, d, v) { if (Math.hypot(x - this.x, z - this.z) > 12) { this.x = x; this.z = z; } this.sx = x; this.sz = z; this.sd = d; this.v = v; this.age = 0; }
  tick(dt, cp, max = 75) {
    this.age += dt; const g = Math.min(this.age, 4), sn = Math.sin(this.sd), cs = Math.cos(this.sd), k = 1 - Math.exp(-dt * 7), ox = this.x, oz = this.z; this.x += (this.sx + sn * this.v * g - this.x) * k; this.z += (this.sz + cs * this.v * g - this.z) * k; if (this.v && this.zone != null) { _wo[0] = this.x; _wo[1] = this.z; if (this.land.push(_wo, 0.45, this.zone)) { this.x = _wo[0]; this.z = _wo[1]; } } let df = this.sd - this.dir; df = Math.atan2(Math.sin(df), Math.cos(df)); this.dir += df * Math.min(1, dt * 9);
    const st = this.st, sp = Math.hypot(this.x - ox, this.z - oz) / Math.max(dt, 0.001); st.spd += ((sp > 0.25 ? sp : 0) - st.spd) * Math.min(1, dt * 12); st.mx = sn; st.mz = cs; const r = this.rb, p = r.root.position; p.set(this.x, this.y + (this.land ? this.land.floor(this.x, this.z) : 0), this.z); r.root.rotation.y = this.dir; const d2 = (this.d2 = cp.distanceToSquared(p)), q = d2 / (this.s * this.s); this.vis = r.root.visible = d2 < max * max; if (!this.vis) return;
    if (!r.farOnly) { const n = this.o.lod || 13, L = r.far ? q > (n - 2) * (n - 2) : q > n * n; if (L !== r.far) r.setLod(L); } this.sk += dt; if (q > 24 * 24 && (this.skip = !this.skip)) return; r.anim(this.sk, st); this.sk = 0;
  }
  dispose() { this.rb.dispose(); }
}

// ---------- パーツ1個（や小物）を、その場に浮かべて見せる ----------
export class Piece {
  constructor(w, key, size = 1, o = {}) { this.w = w; this.own = !o.share; this.m = o.share ? G.sceneMatte : makeMatte(); this.g = o.share ? G.sceneGlow : makeGlow(); if (this.own) { this.m.userData.u.uA.value.set(o.a || '#ff8a3d'); this.m.userData.u.uB.value.set(o.b || '#3fa7ff'); if (o.plus >= 10) this.m.userData.u.uFx.value.y = 1; if (o.c) this.g.userData.u.uA.value.set(o.c); } this.root = grp(w.scene); this.in = grp(this.root); const md = cloneModel(typeof key === 'number' ? PARTS[key].key : key, false, { m: this.m, g: this.g }); if (md) { md.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(md), c = b.getCenter(new V3()), e = b.getSize(new V3()), r = Math.max(e.x, e.y, e.z); this.k = size / r; md.position.set(-c.x, -c.y, -c.z); const h = grp(this.in); h.scale.setScalar(this.k); h.add(md); this.h = (e.y * this.k) / 2; this.n = nodesOf(md); if (this.n.eye) this.n.eye.visible = false; } }
  tint(c) { this.m.userData.u.uTint.value.set(c); }
  gold(v) { this.m.userData.u.uFx.value.y = v; }
  flash(v) { this.m.userData.u.uFx.value.x = v; }
  dispose() { this.root.removeFromParent(); if (this.own) { this.m.dispose(); this.g.dispose(); } }
}
// 空までのびる光の柱
const pilGeo = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, 0.5, 0);
export function pillar(w, x, y, z, col, sec = 2.4, r = 0.9, h = 26) {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: G.time, a: { value: 0 }, col: { value: srgb(col) } }, vertexShader: 'varying vec3 n,v; varying vec2 u; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); n = normalize(normalMatrix * normal); v = normalize(-p.xyz); u = uv; gl_Position = projectionMatrix * p; }', fragmentShader: 'varying vec3 n,v; varying vec2 u; uniform float uTime,a; uniform vec3 col; void main(){ float f = pow(abs(dot(normalize(n), normalize(v))), 1.5); float s = .7 + .3 * sin(u.x * 60. + uTime * 3.) * sin(u.y * 40. - uTime * 14.); gl_FragColor = vec4(mix(col, vec3(1.), f * .5) * f * s * a * pow(1. - u.y, .8), 1.); }' }), o = new THREE.Mesh(pilGeo, m); o.position.set(x, y, z); o.frustumCulled = false; o.renderOrder = 12; w.scene.add(o);
  w.play(sec, (k) => { const q = Math.min(1, k * 7), e = Math.min(1, (1 - k) * 3); o.scale.set(r * (0.4 + 0.6 * q) * (0.7 + 0.3 * e), h * q, r * (0.4 + 0.6 * q) * (0.7 + 0.3 * e)); m.uniforms.a.value = 0.95 * e; if (Math.random() < 0.6) w.fx.add(P.STAR, x + rand(-r, r), y + 0.1, z + rand(-r, r), 0, rand(3, 9), 0, rand(0.08, 0.18), rand(0.6, 1.2), col); }, () => { o.removeFromParent(); m.dispose(); });
}
export { RC };
