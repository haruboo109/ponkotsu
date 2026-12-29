// ============================================================
//  クラウド（Firebase）とのやり取りは、全部ここ
//  ・ネジやパーツが増える所は、データベースのルールが「正しい計算か」を必ず確かめる（docs/firebase-rules.json）
//  ・練習モードでは、このファイルは何も読み込まない（open() を呼んだ時に初めて Firebase を読む）
// ============================================================
import * as D from './data.js';
import { FIREBASE } from './config.js';

const CDN = 'https://www.gstatic.com/firebasejs/12.15.0/', SK = 'pk_box_';
let F = null, db = null, au = null, off = 0, unMe = [], chain = Promise.resolve();
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), ref = (p) => F.ref(db, p), ts = () => F.serverTimestamp(), upd = (o) => F.update(F.ref(db), o), read = async (p) => (await F.get(typeof p === 'string' ? ref(p) : p)).val();
const seq = (fn) => { const r = chain.then(fn, fn); chain = r.catch(() => {}); return r; }; // ネジが動く書き込みは、必ず1つずつ順番に
export const FAKE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('fake');

// いまの状態。me=自分だけのデータ、pub=みんなに見える自分、box=まだ書いていない物（画面を閉じても残る）
export const C = {
  ok: () => FAKE || !!FIREBASE.apiKey, uid: null, me: null, pub: null, conn: false, muted: null, admin: false, i: 1, a: 0, box: { nj: 0, part: [], junk: [] }, on: {}, cap: false,
  get name() { return (C.pub && C.pub.n) || ''; },
};
const say = (k, v) => { const f = C.on[k]; if (f) f(v); };
export const now = () => Date.now() + off, day = () => D.dayOf(now()), week = () => D.weekOf(now());
const rid = () => { const A = 'abcdefghijkmnpqrstuvwxyz23456789', r = crypto.getRandomValues(new Uint8Array(6)); return Math.floor(now()).toString(36).slice(-7) + [...r].map((x) => A[x % 32]).join(''); }; // パーツ1個ごとの名札

// ---------- ログイン（ユーザー名とパスワード。メールは使わない） ----------
//  ・Firebase にあるのは「メールとパスワード」のログインなので、ユーザー名から、だれにも届かない決まったあて先を作って渡す（example.com は見本用に取ってある名前で、だれの物にもならない）
//  ・打ったパスワードは、この端末の中で「かぎ」に計算し直してから渡す。打った文字そのものは、どこにも送らず、残さない
//  ・「合いかぎ」（12文字）は、パスワードを忘れた時に決め直すための物。本人と管理者だけが読める（spare）。かぎを合いかぎで閉じた箱（safe）は、ログインしなくても読めるが、合いかぎが無いと開かない
//  ★ loginId・grind・secret の計算を変えると、みんながログインできなくなる
const te = new TextEncoder(), rnd = (n) => crypto.getRandomValues(new Uint8Array(n)), b64 = (u) => btoa(String.fromCharCode(...new Uint8Array(u))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), unb = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const loginId = async (n) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode('ponkotsu:' + D.nameKey(n))))].slice(0, 16).map((x) => x.toString(16).padStart(2, '0')).join('') + '@example.com';
const grind = async (t, salt) => crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 300000 }, await crypto.subtle.importKey('raw', te.encode(t), 'PBKDF2', false, ['deriveBits']), 256); // わざと時間のかかる計算（約0.1秒）。総当たりをむずかしくする
const secret = async (n, p) => b64(await grind(p.normalize('NFKC'), te.encode('ponkotsu:' + D.nameKey(n))));
const lockOf = async (key, salt) => crypto.subtle.importKey('raw', await grind(key, salt), 'AES-GCM', false, ['encrypt', 'decrypt']);
const seal = async (key, l) => { const s = rnd(16), iv = rnd(12), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await lockOf(key, s), te.encode(l.join(' ')))), u = new Uint8Array(28 + c.length); u.set(s); u.set(iv, 16); u.set(c, 28); return b64(u); };
const unseal = async (key, t) => { const u = unb(t); return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(16, 28) }, await lockOf(key, u.slice(0, 16)), u.slice(28))).split(' '); };
const newKey = () => [...rnd(12)].map((x) => '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[x % 32]).join(''); // まちがえやすい I L O と、U は使わない
export const keyFix = (t) => t.normalize('NFKC').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, ''), keyShow = (k) => (k || '').replace(/(.{4})(?=.)/g, '$1-');
const oops = (t, o) => Object.assign(new Error(t), { say: t }, o); // そのまま画面に出す文
let W = null; // いまログインした人の名前とかぎ（画面を閉じるまで）。登録の仕上げと、合いかぎの箱を作る時に使う
const ERR = {
  'auth/email-already-in-use': 'その名前は、もう使われています。自分の名前なら、上の「つづきから」をおしてください',
  'auth/invalid-credential': 'ユーザー名かパスワードがちがいます', 'auth/wrong-password': 'ユーザー名かパスワードがちがいます', 'auth/user-not-found': 'ユーザー名かパスワードがちがいます', 'auth/user-disabled': 'このアカウントは止められています', 'auth/too-many-requests': '何度もまちがえたので、少し待ってからためしてください', 'auth/network-request-failed': '電波がとどきません。つながる場所でもう一度ためしてください',
  'auth/unauthorized-domain': 'この場所からのログインがまだ許可されていません（Firebaseの「承認済みドメイン」に追加してください）', 'auth/operation-not-allowed': 'ログインの準備がまだです（Firebaseの「Authentication」→「ログイン方法」で「メール/パスワード」を有効にしてください）',
  'auth/configuration-not-found': 'ログインの準備がまだです（Firebaseの「Authentication」で「始める」か「使ってみる」をおしてください）', 'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'config.js の apiKey がちがいます。設定の値を写し直してください', 'auth/invalid-api-key': 'config.js の apiKey がちがいます。設定の値を写し直してください',
};
export const errText = (e) => (e && e.say) || ERR[e && e.code] || (/offline/i.test(String(e)) ? '電波がとどきません' : /PERMISSION/i.test(String(e)) ? '書きこめませんでした。もう一度ためしてください' : 'うまくいきませんでした。もう一度ためしてください' + (e && /^auth\//.test(e.code) ? `（${e.code}）` : ''));
let booting = null;
export function open() { // Firebase を読み込み、前にログインしていればその人を返す
  return booting || (booting = (async () => {
    if (!crypto.subtle) throw oops('https:// で始まるアドレスで開いてください'); if (!FAKE && !FIREBASE.databaseURL) throw oops('config.js に databaseURL がありません。Firebaseで「Realtime Database」を作ってから、設定の値を写し直してください'); if (FAKE) F = await import('../tests/fakefire.js'); else { const [a, b, c] = await Promise.all(['app', 'auth', 'database'].map((k) => import(`${CDN}firebase-${k}.js`))); F = { ...a, ...b, ...c }; }
    const app = F.initializeApp(FIREBASE); au = F.initializeAuth(app, { persistence: [F.indexedDBLocalPersistence, F.browserLocalPersistence, F.browserSessionPersistence] }); // getAuth だと、iPad では、使わない「別窓ログイン」の部品まで読みに行って、開くのがおそくなる
    return new Promise((ok) => { let first = true; F.onAuthStateChanged(au, (u) => { C.uid = u ? u.uid : null; if (first) { first = false; ok(u); } else if (!u && C.me) say('out'); }); }); // out=遊んでいる間に、ログインが切れた（別の端末でパスワードを変えると、1時間以内に切れる）
  })().catch((e) => { booting = null; throw e; }));
}
// ユーザー名はみんなに見える名前なので、すぐ当たるパスワードは使わせない
export function passError(n, p) {
  p = p.normalize('NFKC'); if (p.length < 8) return 'パスワードは8文字以上にしてください'; if (!/^[\x21-\x7e]+$/.test(p)) return 'パスワードは、英語の文字・数字・記号で書いてください'; const q = p.toLowerCase();
  return /^(.)\1*$/.test(q) || '01234567890123456789'.includes(q) || '98765432109876543210'.includes(q) || /^(passw[o0]rd|qwerty[a-z]*|asdfgh[a-z]*|abcdefgh[a-z]*|ponkotsu)[0-9]*$/.test(q) || q.replace(/[0-9]+$/, '') === D.nameKey(n) ? 'そのパスワードは、すぐに当てられてしまいます。もう少し むずかしくしてください' : '';
}
export const typed = () => (W ? W.n : ''), drop = () => { unMe.forEach((f) => f()); unMe = []; C.me = C.pub = null; };
export async function signUp(n, p) {
  n = n.trim(); const bad = nameError(n) || passError(n, p); if (bad) throw oops(bad); const [id, k] = await Promise.all([loginId(n), secret(n, p)]);
  if (W && W.fresh) { if (W.n === n && W.k === k) return; await undo(); } // 登録のとちゅうで電波が切れて、もう一度押した時は、その続きから
  const r = await F.createUserWithEmailAndPassword(au, id, k); C.uid = r.user.uid; W = { n, k, fresh: true };
}
export async function undo() { W = null; drop(); try { await F.deleteUser(au.currentUser); } catch { /* 消せなくても、別の名前で登録できる */ } } // 名前が取れなかった登録を取り消す
export async function signIn(n, p) { n = n.trim(); if (!n) throw oops('ユーザー名を入れてください'); if (!p) throw oops('パスワードを入れてください'); const [id, k] = await Promise.all([loginId(n), secret(n, p)]), r = await F.signInWithEmailAndPassword(au, id, k); C.uid = r.user.uid; W = { n, k }; }
export async function signOut() { try { await leave(); } catch { /* 電波が無くても出られる */ } drop(); await F.signOut(au); C.uid = W = null; }
// 合いかぎで、パスワードを決め直す。箱から今のかぎを出してログインし、新しいかぎに変える
const again = async (n, key, box) => { let l; try { l = await unseal(key, box); } catch { throw oops('ユーザー名か合いかぎがちがいます'); } const id = await loginId(n); let err; for (const k of l) { try { const r = await F.signInWithEmailAndPassword(au, id, k); C.uid = r.user.uid; W = { n, k }; return k; } catch (e) { err = e; if (!/credential|password|not-found/.test(e.code)) throw e; } } throw err; };
const swap = async (n, key, old, p) => { const at = 'safe/' + D.nameKey(n), k = await secret(n, p); await upd({ [at]: await seal(key, [old, k]) }); await F.updatePassword(au.currentUser, k); W = { n, k }; await upd({ [at]: await seal(key, [k]) }).catch(() => {}); }; // とちゅうで切れても合いかぎが使えるように、先に「前のかぎと新しいかぎ」の両方を入れておく
export async function revive(n, key, p) {
  n = n.trim(); key = keyFix(key); if (!n) throw oops('ユーザー名を入れてください'); if (key.length !== 12) throw oops('合いかぎは12文字です。もう一度たしかめてね'); const bad = passError(n, p); if (bad) throw oops(bad); const at = D.nameKey(n); if (!at || /[.#$[\]/\x00-\x1f\x7f]/.test(at)) throw oops('ユーザー名か合いかぎがちがいます'); // データベースの場所の名前に使えない字
  if (!(await connect())) throw oops('つながりません。少し待ってから、もう一度ためしてください'); const box = await read('safe/' + at); if (!box) throw oops('ユーザー名か合いかぎがちがいます'); await swap(n, key, await again(n, key, box), p);
}
export const myKey = async () => (await read('spare/' + C.uid)) || ''; // 自分の合いかぎ
export async function newPass(p) { const n = C.name, bad = passError(n, p); if (bad) throw oops(bad); const key = await myKey(); await swap(n, key, await again(n, key, await read('safe/' + D.nameKey(n))), p); } // 島にいる人が、パスワードを変える

// データベースにつなぐ。島が満員（同時に100人）の時は、いつまでもつながらない
export async function connect(ms = 12000) {
  if (!db) { db = F.getDatabase(); F.onValue(ref('.info/connected'), (s) => { C.conn = s.val() === true; say('conn', C.conn); }); F.onValue(ref('.info/serverTimeOffset'), (s) => { off = s.val() || 0; }); } else F.goOnline(db);
  for (let t = 0; t < ms; t += 50) { if (C.conn) return true; await wait(50); } return false;
}
const fill = (v) => ({ nj: 0, py: 0, inv: {}, junk: {}, robo: {}, pg: {}, st: {}, set: {}, fd: {}, bl: {}, tu: 0, ...(v || {}) });
// 自分のデータを読む。つづきの挑戦（強化や鑑定の途中で閉じた物）があれば結果を出して返す
export async function enter() {
  if (!(await connect())) return { full: true }; const u = C.uid; unMe.forEach((f) => f()); unMe = [];
  try { C.box = { nj: 0, part: [], junk: [], ...JSON.parse(localStorage.getItem(SK + u) || '{}') }; } catch { /* こわれていたら空から */ }
  const hear = (p, f) => new Promise((ok, no) => { unMe.push(F.onValue(ref(p), (s) => { f(s.val()); ok(); }, no)); });
  await Promise.all([hear('users/' + u, (v) => { C.me = fill(v); C.fresh = !v || v.nj === undefined; say('me'); }), hear('public/' + u, (v) => { C.pub = v; say('me'); }), hear('muted/' + u, (v) => { C.muted = v; say('muted', v); }), read('admins/' + u).then((v) => { C.admin = v != null; })]);
  if (C.muted && C.muted.b) return { banned: true }; if (!C.name) return { needName: true }; await hear('master/v', (v) => { C.master = v | 0; if (v) D.useTable(v); say('table'); }); if (!C.master) return { noMaster: true }; if (C.master > D.TABLE_V) return { old: true }; // 表が新しくなったら、遊んでいる間でもすぐ合わせる
  const back = await settle(null); pump(); return { back };
}

// ---------- 名前 ----------
export function nameError(n) { const l = [...n].length; if (l < 2 || l > 10 || n.length > 10) return '名前は2〜10文字にしてください'; if (/[\s\u0000-\u001f\u200b-\u200f\u2028-\u202e\ufeff]/.test(n)) return '空白は使えません'; if (/[.#$[\]/]/.test(n.normalize('NFKC'))) return '「. # $ / [ ]」は使えません'; if (D.badWord(n)) return 'その名前は使えません'; if (/\d{7,}/.test(n.normalize('NFKC'))) return '数字が長すぎます'; const k = D.nameKey(n); if (k.length < 2 || k.length > 20) return 'その名前は使えません'; return ''; }
export async function setName(n) { // 登録の仕上げ：名前と番号と合いかぎを、1回でまとめて書く
  n = n.trim(); const bad = nameError(n); if (bad) throw oops(bad); if (!W) throw oops('もう一度、ユーザー名とパスワードを入れてください'); const u = C.uid, k = D.nameKey(n), raw = n.toLowerCase(), key = newKey(), box = await seal(key, [W.k]); // 同じ名前に見える物を防ぐため、そろえた形と元の形の両方をおさえる
  for (let i = 0; i < 6; i++) {
    const [who, cnt, w2] = await Promise.all([read('names/' + k), read('count'), read('names/' + raw)]); if ((who && who !== u) || (w2 && w2 !== u)) throw oops('その名前は、もう使われています。別の名前にしてください', { taken: true }); const no = (cnt || 0) + 1;
    try {
      await upd({ ['names/' + k]: u, ['names/' + raw]: u, ['spare/' + u]: key, ['safe/' + k]: box, count: no, [`public/${u}/n`]: n, [`public/${u}/k`]: k, [`public/${u}/no`]: no, [`public/${u}/t`]: ts(), [`public/${u}/ti`]: 'new', ...(C.fresh ? { [`users/${u}/nj`]: 0, [`users/${u}/py`]: 0, [`users/${u}/tu`]: 0 } : {}), [`news/${u}`]: { k: 'new', n, p: no, u, t: ts() } });
      await pub(); W.fresh = false; return { no, key };
    } catch (e) { if (i === 5) throw e; await wait(150 + Math.random() * 400); } // 同じ瞬間に始めた人がいたら、番号を取り直す
  }
}
const pub = async () => { for (let i = 0; i < 40 && !C.name; i++) await wait(50); };

// ---------- ためておいて、まとめて書く物（ネジ・拾ったパーツ・ガラクタ） ----------
const keep = () => { try { localStorage.setItem(SK + C.uid, JSON.stringify(C.box)); } catch { /* 保存できない端末でも遊べる */ } };
export const neji = () => (C.me ? C.me.nj + C.box.nj : 0);
export const capLeft = () => { const e = C.me && C.me.e; return 30000 - (e && e.d === day() ? e.s : 0); }; // 今日、あといくつ かせげるか
export const items = () => { const a = Object.entries(C.me ? C.me.inv : {}).map(([k, v]) => ({ k, i: +v.i, p: v.p })); for (const q of C.box.part) if (!C.me.inv[q.k]) a.push({ k: q.k, i: q.i, p: 0, late: true }); return a; };
export const junks = () => { const o = C.me ? Object.entries(C.me.junk).map(([j, v]) => ({ j, a: +v.a })) : []; for (const q of C.box.junk) if (!C.me.junk[q.j]) o.push({ j: q.j, a: q.a, late: true }); return o.sort((x, y) => (x.j < y.j ? -1 : 1)); };
export function earn(n) { if (n <= 0) return; C.box.nj += Math.round(n); keep(); say('me'); pump(); }
export function pickPart(id) { if (items().length >= D.INV_MAX) return false; C.box.part.push({ k: rid(), i: id }); keep(); say('me'); pump(); return true; }
export function pickJunk(a) { const h = new Set(junks().map((x) => x.j)); for (let i = 0; i < D.JUNK_MAX; i++) if (!h.has('j' + i)) { C.box.junk.push({ j: 'j' + i, a }); keep(); say('me'); pump(); return true; } return false; }
export async function dropJunk(n) { // やられた時：後ろから n 個落とす
  const l = junks().slice(-n); for (const x of l) C.box.junk = C.box.junk.filter((q) => q.j !== x.j); keep(); say('me'); const o = {}; for (const x of l) if (C.me.junk[x.j]) o[`users/${C.uid}/junk/${x.j}`] = null; if (Object.keys(o).length) await upd(o).catch(() => {}); return l.length;
}
let pumping = 0, lastE = 0, lastP = 0, lastJ = 0, bad = 0;
function pump() { if (!pumping && C.me && C.name) { pumping = 1; setTimeout(run, 0); } }
async function run() {
  try {
    while (C.uid && C.me && (C.box.nj || C.box.part.length || C.box.junk.length)) {
      if (!C.conn || hold) { await wait(400); continue; } const t = now(), U = `users/${C.uid}/`; lastE = Math.max(lastE, (C.me.e && C.me.e.t) || 0); lastP = Math.max(lastP, (C.me.pk && C.me.pk.t) || 0); lastJ = Math.max(lastJ, C.me.jt || 0); let did = false;
      if (C.box.junk.length && t - lastJ >= 1060) { did = true; const q = C.box.junk[0]; await seq(async () => { if (C.box.junk[0] !== q) return; if (!C.me.junk[q.j]) await upd({ [U + 'junk/' + q.j]: { a: '' + q.a, t: ts() }, [U + 'jt']: ts() }); C.box.junk.shift(); }); keep(); lastJ = now(); }
      if (C.box.part.length && t - lastP >= 20100) { did = true; const q = C.box.part[0]; await seq(async () => { await upd({ [U + 'inv/' + q.k]: { i: '' + q.i, p: 0 }, [U + 'pk']: { t: ts(), k: q.k } }); C.box.part.shift(); }); keep(); lastP = now(); }
      if (C.box.nj && t - lastE >= 3100) {
        did = true; await seq(async () => {
          const d = day(), e = C.me.e, s = e && e.d === d ? e.s : 0, add = Math.min(1000, C.box.nj, 30000 - s); if (add <= 0) { C.box.nj = 0; C.cap = true; say('cap'); return; }
          await upd({ [U + 'nj']: C.me.nj + add, [U + 'e']: { t: ts(), d, s: s + add } }); C.box.nj -= add; C.cap = false;
        }); keep(); lastE = now(); say('me');
      }
      bad = 0; if (!did) await wait(200);
    }
  } catch (e) { bad++; say('late', e); if (bad > 8) { bad = 0; C.box.part.shift(); C.box.junk = []; keep(); } await wait(Math.min(20000, 1500 * bad)); pumping = 0; pump(); return; } // 何度やっても通らない物は、あきらめて先へ進む
  pumping = 0;
}
// ネジが足りる所まで、ためた分を書いてから使う
async function need(n) { for (let t = 0; t < 9000 && C.me.nj < n && C.me.nj + C.box.nj >= n; t += 100) { pump(); await wait(100); } if (C.me.nj < n) throw new Error('ネジが足りません'); }

// ---------- 強化・鑑定・ガチャ・ボスの抽選 ----------
// ①挑戦を書く（費用も同時に引く。t はサーバーの時刻）②t を読む ③結果と、挑戦の削除を1回で書く
async function start(o, extra) { await upd({ [`attempt/${C.uid}`]: { ...o, t: ts() }, ...extra }); return read('attempt/' + C.uid); }
export async function upgrade(key) { const cost = D.upCost(+C.me.inv[key].i); await need(cost); return seq(async () => { const it = C.me.inv[key]; return settle(await start({ k: 'up', n: key, q: '' + it.p }, { [`users/${C.uid}/nj`]: C.me.nj - cost })); }); }
export async function appraise(j) { await need(D.COST.ap); if (C.box.junk.some((q) => q.j === j)) for (let t = 0; t < 8000 && !C.me.junk[j]; t += 100) await wait(100); return seq(async () => settle(await start({ k: 'ap', n: rid(), a: C.me.junk[j].a, j }, { [`users/${C.uid}/nj`]: C.me.nj - D.COST.ap, [`users/${C.uid}/junk/${j}`]: null }))); }
export const freeGacha = () => !!C.me && (!C.me.fr || C.me.fr < day());
export async function gacha() { const f = freeGacha(); if (!f) await need(D.COST.ga); return seq(async () => settle(await start({ k: 'ga', n: rid(), ...(f ? { f: true } : {}) }, f ? { [`users/${C.uid}/fr`]: day() } : { [`users/${C.uid}/nj`]: C.me.nj - D.COST.ga }))); }
export async function bossDraw(a) { return seq(async () => settle(await start({ k: 'bo', n: rid(), a: '' + a }, { [`users/${C.uid}/bt`]: ts() }))); }
export async function bossFirst(a) { const g = 'b' + a, id = D.DRAWS[g].ids[0], k = rid(); return seq(async () => { await upd({ [`users/${C.uid}/inv/${k}`]: { i: '' + id, p: 0, g, m: '0' }, [`users/${C.uid}/pg/${g}`]: k, [`public/${C.uid}/bp`]: D.openAreas().filter((x) => x === a || C.me.pg['b' + x]).length }); return { k: 'bo', id, key: k, first: true }; }); } // はじめて倒した時は必ずもらえる
export async function settle(a, quiet) { // quiet=守りの試験。鑑定の回数・最高強化・ニュースには残さない
  a = a || (await read('attempt/' + C.uid)); if (!a) return null; const u = C.uid, U = `users/${u}/`, me = C.me, P = { [`attempt/${u}`]: null }, st = (k) => { P[U + 'st/' + k] = (me.st[k] || 0) + 1; }, slot = [0, 1, 2, 3, 4, 5].find((s) => me.robo['s' + s] === a.n);
  const R = { k: a.k, key: a.n, late: now() - a.t > 20000 };
  if (a.k === 'up') {
    const it = me.inv[a.n], id = +it.i, r = D.RARITY[D.PARTS[id].rar]; R.id = id; R.from = it.p; R.ok = D.luck(a.t, it.p) < Math.round(D.upRate(it.p) * 10000); R.broke = !R.ok && r.breaks; R.to = R.ok ? it.p + 1 : 0;
    P[U + 'inv/' + a.n] = R.broke ? null : { ...it, p: R.to }; if (R.broke) { P['grave/' + a.n] = { n: C.name, i: it.i, p: it.p, t: ts(), u }; st('gv'); P[`public/${u}/st/gv`] = (me.st.gv || 0) + 1; }
    if (slot !== undefined) { P[`public/${u}/r/s${slot}`] = R.broke ? null : { n: a.n, i: it.i, p: R.to }; if (R.broke) P[U + 'robo/s' + slot] = null; }
  } else {
    R.first = a.k === 'ap' ? !me.pg.ap1 : a.k === 'ga' ? !me.pg.ga1 : false; const q = D.drawResult(a.k, a.a, a.t, me.py || 0, R.first); if (q) { R.id = q.id; P[U + 'inv/' + a.n] = { i: '' + q.id, p: 0, g: q.g, m: q.m }; if (R.first) P[U + 'pg/' + (a.k === 'ap' ? 'ap1' : 'ga1')] = true; } if (a.k === 'ga') { P[U + 'py'] = q.pity; R.pity = q.pity; R.sure = q.g === 'gp'; } if (a.k !== 'bo' && !quiet) st(a.k);
  }
  await upd(P); if (R.id && !R.broke && !quiet) boast(R).catch(() => {}); return R;
}
// 島のニュース・最高強化の記録（書けなくても、結果は変わらない）
async function boast(R) {
  const u = C.uid, p = R.to || 0, i = '' + R.id, id = { n: C.name, i, t: ts() };
  if (R.k === 'up' && R.ok) {
    if (p >= 10) await upd({ [`news/${R.key}_${p}`]: { ...id, k: 'plus', p, q: '' + p, u, v: R.key } }).catch(() => {});
    const h = (C.pub && C.pub.hi) || null; if (!h || p > h.p) await upd({ [`public/${u}/hi`]: { v: R.key, i, p }, [`plusRank/${u}`]: { ...id, p, v: R.key } });
  } else if (R.k !== 'up' && D.PARTS[R.id].rar === 3) await upd({ [`news/${R.key}`]: { ...id, k: 'leg', u, v: R.key } });
}
export const pending = () => read('attempt/' + C.uid);

// ---------- 売る・ロボを保存・しるし ----------
export async function sell(key) { return seq(async () => { const it = C.me.inv[key]; if (!it) throw new Error('まだ島にとどいていません。少し待ってください'); const v = D.sellOf(+it.i, it.p); await upd({ [`users/${C.uid}/nj`]: C.me.nj + v, [`users/${C.uid}/inv/${key}`]: null, [`users/${C.uid}/sl`]: { k: key, q: '' + it.p } }); return v; }); }
// robo = 6つの部位の名札（null は段ボール）、col = [主な色, 差し色]、bd = 相棒パーツの名札
export async function saveRobo(robo, col, bd) {
  const u = C.uid, a = {}, r = {}; robo.forEach((k, s) => { const it = k && C.me.inv[k]; if (it) { a['s' + s] = k; r['s' + s] = { n: k, i: it.i, p: it.p }; } }); a.a = r.a = col[0]; a.b = r.b = col[1]; const b = bd && C.me.inv[bd]; if (b) { a.bd = bd; r.bd = b.i; } await seq(() => upd({ [`users/${u}/robo`]: a, [`public/${u}/r`]: r }));
}
export const flag = (p) => (C.me.pg[p] ? Promise.resolve() : upd({ [`users/${C.uid}/pg/${p}`]: true })), tut = (n) => (n > C.me.tu ? upd({ [`users/${C.uid}/tu`]: n }) : Promise.resolve()), setOpt = (k, v) => upd({ [`users/${C.uid}/set/${k}`]: v });
export async function stat(o) { const u = C.uid, P = {}; for (const k in o) if (o[k]) { P[`users/${u}/st/${k}`] = (C.me.st[k] || 0) + o[k]; if (['gw', 'gl', 'bw', 'bl', 'br', 'ko'].includes(k)) P[`public/${u}/st/${k}`] = ((C.pub.st || {})[k] || 0) + o[k]; } if (Object.keys(P).length) await upd(P).catch(() => {}); }
export const setTitle = (id) => upd({ [`public/${C.uid}/ti`]: id });
export async function daily() { const d = day(); if (C.me.lg === d) return 0; await upd({ [`users/${C.uid}/lg`]: d, [`public/${C.uid}/t`]: ts() }); earn(D.NEJI.login); return D.NEJI.login; }

// ---------- 島にいる人 ----------
export async function pickIsland() { const o = (await read('online')) || {}, n = {}; for (const k in o) if (k !== C.uid) n[o[k].i] = (n[o[k].i] || 0) + 1; C.i = 1; while ((n[C.i] || 0) >= 20) C.i++; return { total: Object.keys(o).length, here: n[C.i] || 0 }; }
let disOn = false;
export async function presence(a) { C.a = a; if (!C.name || !C.conn) return; const p = 'online/' + C.uid; if (!disOn) { disOn = true; await F.onDisconnect(ref(p)).remove(); } await F.set(ref(p), { n: C.name, t: ts(), i: C.i, a, h: !!C.me.set.hide }).catch(() => {}); }
export const who = (f) => F.onValue(ref('online'), (s) => f(s.val() || {})), whoNow = async () => (await read('online')) || {};
// 同じ島・同じエリアの人の位置だけを受け取る。f(uid, 文字 か null)
let posOff = null, posP = '';
export function posJoin(a, f) { posLeave(); const p = `pos/${C.i}/${a}`; posP = `${p}/${C.uid}`; F.onDisconnect(ref(posP)).remove().catch(() => {}); const g = (s) => { if (s.key !== C.uid) f(s.key, s.val()); }, q = ref(p), L = [F.onChildAdded(q, g), F.onChildChanged(q, g), F.onChildRemoved(q, (s) => { if (s.key !== C.uid) f(s.key, null); })]; posOff = () => L.forEach((x) => x()); }
export function posLeave() { if (posOff) { posOff(); posOff = null; if (C.conn) { F.remove(ref(posP)).catch(() => {}); F.onDisconnect(ref(posP)).cancel().catch(() => {}); } posP = ''; } }
export const posSend = (t) => { if (posP && C.conn) F.set(ref(posP), t).catch(() => {}); };
export const posOf = (i, a, u) => read(`pos/${i}/${a}/${u}`);
export async function leave() { posLeave(); if (C.conn && C.uid) await F.remove(ref('online/' + C.uid)); }
export function rest(v) { if (!db) return; if (v) { posLeave(); disOn = false; F.goOffline(db); } else F.goOnline(db); } // 3分さわらないと休む（同時100人の席をゆずる）
export const resetPresence = () => { disOn = false; };
export const profile = (u) => read('public/' + u);
export async function people(k = 30) { const s = await F.get(F.query(ref('public'), F.orderByChild('t'), F.limitToLast(k))), a = []; s.forEach((c) => { const v = c.val(); if (v && v.n) a.push({ u: c.key, ...v }); }); return a.reverse(); }
export async function findName(t) { const k = D.nameKey(t); if (!k) return people(40); const s = await F.get(F.query(ref('public'), F.orderByChild('k'), F.startAt(k), F.endAt(k + '\uf8ff'), F.limitToFirst(20))), a = []; s.forEach((c) => { const v = c.val(); if (v && v.n) a.push({ u: c.key, ...v }); }); return a; }

// ---------- 強化台の見物（周りの人にも、挑戦の様子が見える） ----------
export const showSet = (k, o) => F.set(ref(`show/${C.i}/k${k}`), o ? { u: C.uid, t: ts(), n: C.name, ...o } : null).catch(() => {}), showOn = (f) => F.onValue(ref('show/' + C.i), (s) => f(s.val() || {}));

// ---------- チャット・ニュース・墓 ----------
const recent = (p, k, f) => { let t = null; const q = F.query(ref(p), F.orderByChild('t'), F.limitToLast(k)); return F.onValue(q, (s) => { clearTimeout(t); t = setTimeout(() => { const a = []; s.forEach((c) => { a.push({ id: c.key, ...c.val() }); }); f(a); }, 30); }); };
export const chatOn = (c, f) => { const t0 = now() - 86400000; return F.onChildAdded(F.query(ref('chat/' + c), F.orderByChild('t'), F.limitToLast(30)), (s) => { const v = s.val(); if (v.t > t0 && !(C.me && C.me.bl[v.u])) f({ id: s.key, c, ...v }); }); };
let lastC = 0;
export async function chatSend(c, m) { m = m.trim(); const b = D.badChat(m); if (b) throw new Error(b); if (!m || [...m].length > 40 || m.length > 40) throw new Error('40文字までです'); if (C.muted) throw new Error('発言が止められています'); if (now() - Math.max(lastC, C.me.ct || 0) < 2050) throw new Error('2秒に1回までです'); lastC = now(); const id = F.push(ref('chat/' + c)).key; await upd({ [`chat/${c}/${id}`]: { u: C.uid, t: ts(), n: C.name, m }, [`users/${C.uid}/ct`]: ts() }); }
export const newsOn = (f) => recent('news', 20, f), graves = async (k = 40) => { const a = [], s = await F.get(F.query(ref('grave'), F.orderByChild('t'), F.limitToLast(k))); s.forEach((c) => { a.push({ id: c.key, ...c.val() }); }); return a.reverse(); };

// ---------- 友だち・いいね・ブロック・通報・さそい ----------
export const friend = (u, on) => upd({ [`users/${C.uid}/fd/${u}`]: on ? true : null }), block = (u, on) => upd({ [`users/${C.uid}/bl/${u}`]: on ? true : null, ...(on ? { [`users/${C.uid}/fd/${u}`]: null } : {}) });
export const liked = (u) => read(`likes/${u}/${C.uid}`);
export async function like(u) { for (let i = 0; i < 4; i++) { const [me, n] = await Promise.all([liked(u), read(`public/${u}/lk`)]); if (me) return n || 1; try { await upd({ [`likes/${u}/${C.uid}`]: true, [`public/${u}/lk`]: (n || 0) + 1 }); return (n || 0) + 1; } catch (e) { if (i === 3) throw e; await wait(200); } } }
export const report = (u, n, w, m) => F.set(F.push(ref('reports')), { u: C.uid, v: u, n: n.slice(0, 40), w: w.slice(0, 80), m: (m || '').slice(0, 80), t: ts() });
export const invite = (u, k, r = '', m = '') => F.set(ref(`inbox/${u}/${C.uid}`), { k, n: C.name, r, m, t: ts() }), inboxOn = (f) => { const p = ref('inbox/' + C.uid); return F.onValue(p, (s) => { s.forEach((c) => { const v = c.val(), u = c.key; F.remove(c.ref).catch(() => {}); if (now() - v.t < 120000 && !C.me.bl[u]) f({ u, ...v }); }); }); };
// 留守番ロボと遊んでくれたお礼（持ち主に5ネジ、1日100まで）
export async function gift(u) { const p = `gift/${u}/${C.uid}`, v = await read(p).catch(() => null); await F.set(ref(p), { t: ts(), c: ((v && v.c) || 0) + 1 }).catch(async () => { await F.set(ref(p), { t: ts(), c: 1 }).catch(() => {}); }); }
export async function takeGifts() { const v = await read('gift/' + C.uid); if (!v) return null; let c = 0; const P = {}; for (const u in v) { c += Math.min(20, v[u].c); P[`gift/${C.uid}/${u}`] = null; } await upd(P); const d = day(), k = SK + 'gift_' + C.uid; let g = {}; try { g = JSON.parse(localStorage.getItem(k) || '{}'); } catch { /* 空から */ } const got = g.d === d ? g.n : 0, n = Math.max(0, Math.min(D.NEJI.idleMax - got, c * D.NEJI.idle)); localStorage.setItem(k, JSON.stringify({ d, n: got + n })); if (n) earn(n); return { n, c }; }

// ---------- 順位 ----------
export async function rankTop(w, m, k = 30) { const s = await F.get(F.query(ref(`rank/${w}/${m}`), F.orderByChild('s'), F.limitToLast(k))), a = []; s.forEach((c) => { a.push({ u: c.key, ...c.val() }); }); return a.reverse(); }
export async function plusTop(k = 30) { const s = await F.get(F.query(ref('plusRank'), F.orderByChild('p'), F.limitToLast(k))), a = []; s.forEach((c) => { a.push({ u: c.key, ...c.val() }); }); return a.reverse().sort((x, y) => y.p - x.p || D.sellOf(+y.i, 0) - D.sellOf(+x.i, 0) || x.t - y.t); }
export const myRank = async (m, u = C.uid) => (await read(`rank/${week()}/${m}/${u}`)) || { s: 1000, w: 0, n: C.name, z: true };
// 試合の記録は、審判役（先に待っていた人）が作る。勝った時に動く点は、ルールが2人の点から計算して確かめる
export async function matchNew(b, m) { const id = F.push(ref('match')).key, [x, y] = await Promise.all([myRank(m), myRank(m, b)]); await F.set(ref('match/' + id), { a: C.uid, b, m, w: week(), t: ts(), d: D.rankGain(x.s, y.s) }); return id; }
// 自分の見た結果('a' 'b' 'd')を書き、相手の報告を待つ。2人が同じなら順位の点を動かす
export async function matchEnd(id, r, ms = 12000) {
  const M = await read('match/' + id); if (!M) return null; const s = M.a === C.uid ? 'a' : 'b'; if (r && !M['r' + s]) await F.set(ref(`match/${id}/r${s}`), r); if (M['d' + s]) return null; try { localStorage.setItem(SK + 'match_' + C.uid, id); } catch { /* なくてもよい */ }
  let v = null; for (let t = 0; t < ms; t += 400) { v = await read('match/' + id); if (v && v.ra && v.rb) break; v = null; await wait(400); } if (!v) return { wait: true }; const done = () => localStorage.removeItem(SK + 'match_' + C.uid); if (v.ra !== v.rb) { done(); return { differ: true }; } if (v.w !== week()) { done(); return null; }
  const me = await myRank(v.m), k = v.ra === 'd' ? 0 : v.ra === s ? (s === 'a' ? v.d : 32 - v.d) : s === 'a' ? v.d - 32 : -v.d; await upd({ [`rank/${v.w}/${v.m}/${C.uid}`]: { s: me.s + k, w: v.w, n: C.name, l: id, c: (me.c || 0) + 1, t: ts() }, [`match/${id}/d${s}`]: true }); done(); return { from: me.s, to: me.s + k, d: k };
}
export async function matchLeft() { const id = localStorage.getItem(SK + 'match_' + C.uid); if (!id) return null; try { return await matchEnd(id, null, 800); } catch { localStorage.removeItem(SK + 'match_' + C.uid); return null; } } // 前に相手の報告を待てなかった分

// ---------- ランク戦の相手さがし ----------
// 待ち列は、ガチンコ戦(g)と相棒戦(b)に1つずつ。階級では分けない。何人も待っている時は、総合力が近い人から選ぶ
// 先に待っている人がいればその人を選び、いなければ自分が待つ（待っていた方が審判役）
export function seek(m, pow) {
  const base = `queue/${m}/0`, mine = `${base}/${C.uid}`; let stop = false, unBy = null, unSee = null, done = null, busy = false; const res = new Promise((ok) => { done = ok; });
  const end = async (r) => { if (stop) return; stop = true; unBy && unBy(); unSee && unSee(); await F.remove(ref(mine)).catch(() => {}); F.onDisconnect(ref(mine)).cancel().catch(() => {}); done(r); };
  const good = (u, v) => u !== C.uid && !v.by && v.v === D.VERSION && now() - v.t < 30000 && !C.me.bl[u];
  (async () => {
    const my = (await myRank(m)).s, rec = { s: Math.round(pow), n: C.name, r: my, v: D.VERSION };
    const grab = async (list) => { for (const [u, v] of list) { try { await F.set(ref(`${base}/${u}/by`), C.uid); await end({ host: false, u, n: v.n, room: 'q' + u + v.t }); return true; } catch { /* ほかの人が先に選んだ */ } } return false; };
    const list = (o) => Object.entries(o || {}).filter(([u, v]) => good(u, v)).sort((a, b) => Math.abs(a[1].s - pow) - Math.abs(b[1].s - pow) || Math.abs(a[1].r - my) - Math.abs(b[1].r - my));
    for (const [u, v] of Object.entries((await read(base)) || {})) if (now() - v.t > 61000) F.remove(ref(`${base}/${u}`)).catch(() => {});
    if (await grab(list(await read(base)))) return; if (stop) return;
    await F.onDisconnect(ref(mine)).remove(); await F.set(ref(mine), { ...rec, t: ts() }); const t0 = (await read(mine + '/t')) || now();
    unBy = F.onValue(ref(mine + '/by'), async (s) => { const u = s.val(); if (u && !stop) { const p = await profile(u); end({ host: true, u, n: p ? p.n : '？', room: 'q' + C.uid + t0 }); } });
    // 同じ瞬間に2人が待ち始めた時は、後から来た方が、先の人を選びに行く
    unSee = F.onValue(ref(base), async (s) => { if (stop || busy) return; const l = list(s.val()).filter(([u, v]) => v.t < t0 || (v.t === t0 && u < C.uid)); if (l.length && !(s.val()[C.uid] || {}).by) { busy = true; await F.remove(ref(mine)).catch(() => {}); if (!(await grab(l)) && !stop) await F.set(ref(mine), { ...rec, t: ts() }).catch(() => {}); busy = false; } });
  })().catch((e) => { end({ err: errText(e) }); });
  return { res, cancel: () => end(null) };
}
// ---------- 合言葉の部屋（友だちと・協力ボス） ----------
export async function roomOpen(info) { for (let i = 0; i < 6; i++) { const code = String(100000 + Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296) * 900000)); try { await roomKeep(code, info); return code; } catch (e) { if (i === 5) throw e; } } }
export async function roomKeep(code, info) { await F.set(ref('rooms/' + code), { h: C.uid, t: ts(), n: C.name, v: D.VERSION, c: 1, ...info }); await F.onDisconnect(ref('rooms/' + code)).remove(); } // 電波が切れると消えるので、部屋にもどるたびに書き直す
export const roomSet = (code, info) => upd(Object.fromEntries(Object.entries(info).map(([k, v]) => [`rooms/${code}/${k}`, v]))).catch(() => {}), roomGet = (code) => read('rooms/' + code), roomClose = (code) => { F.onDisconnect(ref('rooms/' + code)).cancel().catch(() => {}); return F.remove(ref('rooms/' + code)).catch(() => {}); };
// 接続情報の受け渡し（net.js の sig と同じ形）。読んだらすぐ消す
export class Signal {
  constructor(room) { this.room = room; this.p = `sig/${room}/${C.uid}`; this.un = null; F.onDisconnect(ref(this.p)).remove().catch(() => {}); }
  on(fn) { this.un = F.onChildAdded(ref(this.p), (s) => { const v = s.val(); F.remove(s.ref).catch(() => {}); if (now() - v.t < 60000) { let d = null; try { d = JSON.parse(v.d); } catch { return; } fn(v.f, d); } }); }
  send(to, d) { F.set(F.push(ref(`sig/${this.room}/${to}`)), { f: C.uid, t: ts(), d: JSON.stringify(d) }).catch(() => {}); }
  close() { this.un && this.un(); this.un = null; if (C.conn) { F.remove(ref(this.p)).catch(() => {}); F.onDisconnect(ref(this.p)).cancel().catch(() => {}); } }
}

// ---------- 片づけ（島に入った時に、古い物を少しずつ消す） ----------
export async function tidy(areas) {
  const old = async (p, ms, k) => { const s = await F.get(F.query(ref(p), F.orderByChild('t'), F.endAt(now() - ms - 60000), F.limitToFirst(k))), P = {}; s.forEach((c) => { P[`${p}/${c.key}`] = null; }); if (Object.keys(P).length) await upd(P); };
  for (const [p, ms, k] of [['chat/all', 86400000, 20], ...areas.map((a) => [`chat/n${C.i}_${a}`, 86400000, 10]), ['news', 604800000, 10], ['grave', 5184000000, 10]]) await old(p, ms, k).catch(() => {});
  const on = await whoNow(); for (const a of areas) { const o = (await read(`pos/${C.i}/${a}`).catch(() => null)) || {}, P = {}; for (const u in o) if (!on[u]) P[`pos/${C.i}/${a}/${u}`] = null; if (Object.keys(P).length) await upd(P).catch(() => {}); }
}

// ---------- 管理者 ----------
export const A = {
  setup: () => upd({ master: D.buildMaster() }), reports: async () => { const a = [], s = await F.get(F.query(ref('reports'), F.orderByChild('t'), F.limitToLast(50))); s.forEach((c) => { a.push({ id: c.key, ...c.val() }); }); return a.reverse(); }, done: (id) => F.remove(ref('reports/' + id)),
  spare: async (u) => (await read('spare/' + u)) || '', muted: async () => (await read('muted')) || {}, mute: (u, o) => F.set(ref('muted/' + u), o), chat: async (c) => { const a = [], s = await F.get(F.query(ref('chat/' + c), F.orderByChild('t'), F.limitToLast(40))); s.forEach((x) => { a.push({ id: x.key, ...x.val() }); }); return a.reverse(); }, delChat: (c, id) => F.remove(ref(`chat/${c}/${id}`)),
};

// ---------- ルールの自己試験（管理者画面のボタン／自動試験の両方から使う） ----------
// 「拒否されるべき書き込み」が1つでも通ったら不合格。o = {up, ap, ga の回数, log(文), bank(ネジを足す・自動試験だけ)}
// o.real＝本物の島で使う時。自分の物は へらさない：
//  ・試験に使うネジ（purse）は、自分のネジと分けて用意する。終わったら残りを捨てて、元の数にもどす
//  ・強化するのも売るのも、試験で出たパーツ（got）だけ。鑑定の回数・最高強化・ニュースにも残さない
//  ・名簿・発言・部屋など、友達が来てから使う読み書きも、本物で通るかを確かめる
let hold = false; // 試験の間は、ためた物（ネジ・拾ったパーツ）を書くのを止める。とちゅうで数が変わると、まちがった結果になる
export async function selfTest(o) {
  const u = C.uid, U = `users/${u}/`, T = ts, k1 = rid(), other = o.other || 'x_someone_else_0000000000', out = { bad: 0, badPass: [], good: 0, goodFail: [], wins: { up: [0, 0], ap: [0, 0, 0, 0], ga: [0, 0, 0, 0] }, same: true };
  const me = () => C.me, log = o.log || (() => {}), worn = (k) => Object.values(me().robo).includes(k), got = new Set(), jk = new Set(); let purse = 0; // got=試験で出たパーツ、jk=試験で拾ったガラクタ、purse=試験用のネジの残り
  const deny = (name, ch) => seq(async () => { out.bad++; try { await upd(ch); out.badPass.push(name); log('×通ってしまった: ' + name); } catch (e) { if (!/PERMISSION/i.test(String(e.code || e))) throw e; } });
  const ok = async (name, f) => { out.good++; try { return await f(); } catch (e) { out.goodFail.push(name + ' ' + String(e.message || e).slice(0, 160)); log('×通らなかった: ' + name); return null; } };
  const wrong = async () => {
    log('① 不正な書き込み（全部こばまれるはず）');
    await deny('ほかの人のネジ', { [`users/${other}/nj`]: 0 }); await deny('ほかの人の持ち物', { [`users/${other}/inv/${k1}`]: { i: '10', p: 0 }, [`users/${other}/pk`]: { t: T(), k: k1 } }); await deny('ほかの人のプロフィール', { [`public/${other}/ti`]: 'new' }); await deny('ほかの人の位置', { [`pos/1/0/${other}`]: '0,0' });
    for (const [name, p] of [['ほかの人の中身を読む', 'users/' + other], ['みんなの合いかぎを読む', 'spare'], ['合いかぎの箱を全部読む', 'safe'], ...(C.admin ? [] : [['ほかの人の合いかぎを読む', 'spare/' + other]])]) { out.bad++; try { await read(p); out.badPass.push(name); log('×読めてしまった: ' + name); } catch { /* 読めないのが正しい */ } }
    await deny('ほかの人の合いかぎを書く', { ['spare/' + other]: '000000000000' }); await deny('合いかぎの形がちがう', { ['spare/' + u]: 'abc' }); await deny('ほかの人の箱を書きかえる', { ['safe/' + (o.taken || 'zzだれか')]: 'AAAA' }); await deny('ほかの人の箱を消す', { ['safe/' + (o.taken || 'zzだれか')]: null }); await deny('箱に長い物を入れる', { ['safe/' + D.nameKey(C.name)]: 'A'.repeat(401) }); await ok('自分の合いかぎを読む', async () => { if ((await myKey()).length !== 12) throw new Error('読めない'); });
    await deny('ネジを直接ふやす', { [U + 'nj']: me().nj + 5000 }); await deny('稼いだ記録なしでふやす', { [U + 'nj']: me().nj + 10 }); await deny('1回に1000より多く', { [U + 'nj']: me().nj + 1001, [U + 'e']: { t: T(), d: day(), s: 1001 } }); await deny('合計の数字をごまかす', { [U + 'nj']: me().nj + 500, [U + 'e']: { t: T(), d: day(), s: 1 } }); await deny('マイナスのネジ', { [U + 'nj']: -5 }); await deny('ネジを消す', { [U + 'nj']: null }); await deny('自分のデータを丸ごと', { [`users/${u}`]: { ...me(), nj: 99999 } });
    await deny('強化済みの新品', { [`${U}inv/${k1}`]: { i: '10', p: 5 }, [U + 'pk']: { t: T(), k: k1 } }); await deny('激レアを拾う', { [`${U}inv/${k1}`]: { i: '15', p: 0 }, [U + 'pk']: { t: T(), k: k1 } }); await deny('伝説を拾う', { [`${U}inv/${k1}`]: { i: '17', p: 0 }, [U + 'pk']: { t: T(), k: k1 } }); await deny('変なパーツを拾う', { [`${U}inv/${k1}`]: { i: '110', p: 0 }, [U + 'pk']: { t: T(), k: k1 } }); await deny('拾った記録なし', { [`${U}inv/${k1}`]: { i: '10', p: 0 } }); await deny('ボスのパーツを直接', { [`${U}inv/${k1}`]: { i: '16', p: 0, g: 'b1', m: '0' } }); await deny('無いパーツ番号', { [`${U}inv/${k1}`]: { i: '999', p: 0 }, [U + 'pk']: { t: T(), k: k1 } });
    await deny('払わずガチャ', { [`attempt/${u}`]: { k: 'ga', n: k1, t: T() } }); await deny('安くガチャ', { [`attempt/${u}`]: { k: 'ga', n: k1, t: T() }, [U + 'nj']: Math.max(0, me().nj - 1) }); await deny('時刻をごまかす', { [`attempt/${u}`]: { k: 'ga', n: k1, t: now() - 5000 }, [U + 'nj']: Math.max(0, me().nj - 500) }); await deny('無料を2回', { [`attempt/${u}`]: { k: 'ga', n: k1, t: T(), f: true }, [U + 'fr']: day() - 1 }); await deny('ガラクタなしで鑑定', { [`attempt/${u}`]: { k: 'ap', n: k1, a: '1', j: 'j9', t: T() }, [U + 'nj']: Math.max(0, me().nj - 20) }); await deny('倒していないボスの抽選', { [`attempt/${u}`]: { k: 'bo', n: k1, a: '9', t: T() }, [U + 'bt']: T() });
    await deny('ほかの人の名前を取る', { ['names/' + (o.taken || D.nameKey(C.name))]: 'someone' }); await deny('名前をもう1つ', { 'names/zzぽんこつzz': u }); await deny('住人の数を2つ進める', { count: 999999 }); await deny('自分の番号を変える', { [`public/${u}/no`]: 1 }); await deny('名前だけ変える', { [`public/${u}/n`]: 'べつの名前' });
    await deny('ほかの人の名前で発言', { ['chat/all/' + k1]: { u, t: T(), n: 'だれか', m: 'てすと' }, [U + 'ct']: T() }); await deny('長すぎる発言', { ['chat/all/' + k1]: { u, t: T(), n: C.name, m: 'あ'.repeat(41) }, [U + 'ct']: T() }); await deny('URLの発言', { ['chat/all/' + k1]: { u, t: T(), n: C.name, m: 'http://example.com' }, [U + 'ct']: T() }); await deny('電話番号の発言', { ['chat/all/' + k1]: { u, t: T(), n: C.name, m: '09012345678' }, [U + 'ct']: T() });
    await deny('うそのニュース', { ['news/' + k1]: { k: 'plus', n: C.name, i: '17', p: 15, q: '15', u, v: k1, t: T() } }); await deny('うその伝説', { ['news/' + k1]: { k: 'leg', n: C.name, i: '17', u, v: k1, t: T() } }); await deny('うその墓', { ['grave/' + k1]: { n: C.name, i: '17', p: 9, u, t: T() } }); await deny('うその最高強化', { [`plusRank/${u}`]: { n: C.name, i: '17', p: 20, v: k1, t: T() } }); await deny('順位を直接', { [`rank/${week()}/g/${u}`]: { s: 9999, w: week(), n: C.name, l: 'none', c: 1, t: T() } }); await deny('自分をいいね', { [`likes/${u}/${u}`]: true, [`public/${u}/lk`]: 999 }); await deny('管理者になる', { [`admins/${u}`]: true }); if (!C.admin) { await deny('確率を変える', { 'master/up/0/r': 10000 }); await deny('発言停止を消す', { [`muted/${other}`]: true }); }
  };
  const lie = async (a) => { // 途中の挑戦に対する、いろいろな「うその結果」
    const P = { [`attempt/${u}`]: null }, it = me().inv[a.n];
    if (a.k === 'up') { const id = +it.i, br = D.RARITY[D.PARTS[id].rar].breaks, win = D.luck(a.t, it.p) < Math.round(D.upRate(it.p) * 10000); if (win) { await deny('強化：成功なのに+2', { ...P, [`${U}inv/${a.n}`]: { ...it, p: it.p + 2 } }); await deny('強化：別のパーツに変える', { ...P, [`${U}inv/${a.n}`]: { ...it, i: it.i === '17' ? '27' : '17', p: it.p + 1 } }); } else { await deny('強化：失敗なのに成功', { ...P, [`${U}inv/${a.n}`]: { ...it, p: it.p + 1 } }); if (it.p > 0 || br) await deny('強化：失敗をなかったことに', P); if (br) await deny('強化：消えるはずを+0で残す', { ...P, [`${U}inv/${a.n}`]: { ...it, p: 0 } }); else await deny('強化：残るはずを消す', { ...P, [`${U}inv/${a.n}`]: null }); } await deny('強化：挑戦を残したまま上げる', { [`${U}inv/${a.n}`]: { ...it, p: it.p + 1 } }); await deny('強化：ついでにネジを増やす', { ...P, [`${U}inv/${a.n}`]: win ? { ...it, p: it.p + 1 } : br ? null : { ...it, p: 0 }, [U + 'nj']: me().nj + 100 }); await deny('強化：途中で売る', { [U + 'nj']: me().nj + D.sellOf(id, it.p), [`${U}inv/${a.n}`]: null, [U + 'sl']: { k: a.n, q: '' + it.p } }); return; }
    const first = a.k === 'ap' ? !me().pg.ap1 : !me().pg.ga1, q = D.drawResult(a.k, a.a, a.t, me().py || 0, first), py = a.k === 'ga' ? { [U + 'py']: q.pity } : {}, W = (x, i, m, e) => ({ ...P, [`${U}inv/${a.n}`]: { i: '' + i, p: 0, g: x, m }, ...py, ...e });
    const leg = a.k === 'ap' ? `a${a.a}r3` : 'g3', sr = a.k === 'ap' ? `a${a.a}r2` : 'g2'; if (q.g !== leg) await deny('伝説が出たことにする', W(leg, D.DRAWS[leg].ids[0], '0', a.k === 'ga' ? { [U + 'py']: 0 } : {})); if (q.g !== sr && q.g !== 'gp') await deny('激レアが出たことにする', W(sr, D.DRAWS[sr].ids[0], '0', a.k === 'ga' ? { [U + 'py']: 0 } : {})); if (first) { const z = D.drawResult(a.k, a.a, a.t, me().py || 0, false); if (z) await deny('はじめてなのに、運の結果を選ぶ', W(z.g, z.id, z.m, a.k === 'ga' ? { [U + 'py']: z.pity } : {})); } else { const f1 = a.k === 'ap' ? `a${a.a}f` : 'gf', m1 = D.pickNo(a.t, D.DRAWS[f1].c); await deny('2回目なのに、はじめての物をもらう', W(f1, D.DRAWS[f1].ids[m1], '' + m1, { [U + 'pg/' + (a.k === 'ap' ? 'ap1' : 'ga1')]: true, ...(a.k === 'ga' ? { [U + 'py']: 0 } : {}) })); }
    const g = D.DRAWS[q.g]; if (g.c > 1) { const m2 = (+q.m + 1) % g.c; await deny('ちがうパーツにする', W(q.g, g.ids[m2], '' + m2)); await deny('番号だけ変える', W(q.g, g.ids[m2], q.m)); } await deny('強化済みで受け取る', { ...P, [`${U}inv/${a.n}`]: { i: '' + q.id, p: 3, g: q.g, m: q.m }, ...py }); await deny('ついでにもう1つもらう', { ...W(q.g, q.id, q.m, first ? { [U + 'pg/' + (a.k === 'ap' ? 'ap1' : 'ga1')]: true } : {}), [`${U}inv/${k1}`]: { i: '' + q.id, p: 0, g: q.g, m: q.m } }); await deny('何ももらわず消す', P); await deny('挑戦を残したまま受け取る', { [`${U}inv/${a.n}`]: { i: '' + q.id, p: 0, g: q.g, m: q.m } }); await deny('重ねて挑戦', { [`attempt/${u}`]: { k: 'ga', n: k1, t: T() }, [U + 'nj']: Math.max(0, me().nj - 500) }); if (a.k === 'ga') await deny('天井の数をごまかす', W(q.g, q.id, q.m, { [U + 'py']: q.pity === 29 ? 5 : 29 }));
  };
  // ②〜④ 正しい挑戦を何回もする。その前に、ときどき「うその結果」を書いてみる
  const every = o.every || 1, beat = o.real ? 10 : 50; let n = 0;
  const bank = async () => { if (capLeft() < 1000) return 0; hold = false; earn(1000); for (let i = 0; i < 150 && C.box.nj >= 1000; i++) await wait(200); hold = true; return C.box.nj >= 1000 ? 0 : 1000; };
  const cash = async (x) => { if (!o.real) { if (o.bank && me().nj < x) await o.bank(); return me().nj >= x; } while (purse < x) { const g = await bank(); if (!g) { log('　ネジを用意できなかったので、ここまで'); return false; } purse += g; } return true; };
  const tryOne = async (name, cost, go) => { const r = await ok(name, async () => { if (o.fresh) await o.fresh(); const a = await seq(go); purse -= cost; if (n++ % every === 0) await lie(a); return seq(() => settle(a, o.real)); }); if (r && r.id) got.add(r.key); return r; };
  const play = async () => {
    log('② 鑑定'); for (let i = 0; i < (o.ap || 0); i++) {
      if (!(await cash(D.COST.ap))) break; const j = [0, 1, 2, 3, 4].map((x) => 'j' + ((x + i) % 5)).find((x) => !me().junk[x] && !C.box.junk.some((q) => q.j === x)), ar = D.openAreas(), a = '' + ar[i % ar.length]; if (!j) break;
      await ok('ガラクタを拾う', async () => { if (o.tick) await o.tick(1100); else await wait(Math.max(0, 1100 - (now() - (me().jt || 0)))); await upd({ [`${U}junk/${j}`]: { a, t: T() }, [U + 'jt']: T() }); jk.add(j); });
      const r = await tryOne('鑑定', D.COST.ap, async () => { const q = await start({ k: 'ap', n: rid(), a, j }, { [U + 'nj']: me().nj - D.COST.ap, [`${U}junk/${j}`]: null }); jk.delete(j); return q; }); if (r) out.wins.ap[D.PARTS[r.id].rar]++; if (i % beat === beat - 1) log(`　${i + 1}回`);
    }
    let owe = !!o.real && (me().py || 0) > 0; // 自分でためた「あと何回」が、試験で激レア以上が出て0にもどったら、その1つは売らずに残す
    log('③ ガチャ'); for (let i = 0; i < (o.ga || 0); i++) {
      if (!(await cash(D.COST.ga))) break; const r = await tryOne('ガチャ', D.COST.ga, () => start({ k: 'ga', n: rid() }, { [U + 'nj']: me().nj - D.COST.ga })); if (r) { const q = D.PARTS[r.id].rar; out.wins.ga[q]++; if (owe && q >= 2) { owe = false; got.delete(r.key); log('　激レア以上が出て「あと何回」が数え直しになったので、このパーツは残します'); } } if (i % beat === beat - 1) log(`　${i + 1}回`);
    }
    log('④ 強化'); for (let i = 0; i < (o.up || 0); i++) {
      const l = Object.entries(me().inv).filter(([k, v]) => v.p < 29 && !worn(k) && (!o.real || (got.has(k) && D.PARTS[+v.i].rar === 0))); if (!l.length) break; l.sort((a, b) => b[1].p - a[1].p); const [k, it] = o.pickAny ? l[i % 7 === 0 ? 0 : Math.floor(Math.random() * l.length)] : l.filter(([, v]) => D.PARTS[+v.i].rar === 0)[0] || l[0], c = D.upCost(+it.i);
      if (!(await cash(c))) break; const r = await tryOne('強化', c, () => start({ k: 'up', n: k, q: '' + it.p }, { [U + 'nj']: me().nj - c })); if (r) out.wins.up[r.ok ? 0 : 1]++; if (i % beat === beat - 1) log(`　${i + 1}回`);
    }
  };
  // ⑤ 友達が来てから使う読み書き。試験だけの場所（X）を使うので、ほかの人には見えない。残るのは「試合の記録」1つだけ
  const X = 'tameshi', must = (v, t) => { if (!v) throw new Error(t || '中身がない'); return v; };
  const hear = (f) => new Promise((yes, no) => { let un = null; const t = setTimeout(() => { if (un) un(); no(new Error('とどかない')); }, 8000); un = f((v) => { clearTimeout(t); setTimeout(() => un && un(), 0); yes(v); }); }); // 知らせを1回だけ聞く
  const etc = async (mine) => {
    log('⑤ 名簿・発言・部屋など');
    await ok('名簿を読む', async () => { must((await people(5)).length); must((await findName(C.name)).some((q) => q.u === u), '自分がいない'); });
    await ok('いる事を知らせる', async () => { await presence(C.a); for (let i = 0; ; i++) { const q = (await whoNow())[u]; if (q && now() - q.t < 10000) break; must(i < 15, '書けていない'); await wait(200); } });
    await ok('順位を読む', () => Promise.all([rankTop(week(), 'g', 5), rankTop(week(), 'b', 5), plusTop(5), myRank('g')]));
    await ok('ニュースとお墓を読む', () => Promise.all([hear(newsOn), graves(5)]));
    await ok('発言する', async () => { await wait(Math.max(0, 2100 - (now() - Math.max(lastC, me().ct || 0)))); await chatSend(X, 'てすと'); must((await hear((f) => chatOn(X, f))).m === 'てすと', 'ちがう文'); for (const q of await A.chat(X)) await A.delChat(X, q.id); must(!(await A.chat(X)).length, '消えない'); });
    await ok('場所を知らせる', async () => { const p = ref('pos/0/0/' + u); await F.set(p, '0,0,0,0,0'); must(await posOf(0, 0, u)); await F.remove(p); });
    await ok('強化台の見物', async () => { const p = ref('show/0/k0'); await F.set(p, { u, t: ts(), n: C.name, i: 10, p: 3, r: 90, s: 'w' }); await F.remove(p); });
    await ok('フレンドとブロック', async () => { await friend(X, true); await block(X, true); await block(X, false); });
    await ok('設定', async () => { await setOpt('zz', true); await upd({ [U + 'set/zz']: null }); });
    await ok('さそう', async () => { await invite(X, 'free', '100000', '1'); await F.remove(ref(`inbox/${X}/${u}`)); });
    await ok('合言葉の部屋', async () => { const c = await roomOpen({ k: 'free', m: 'gachi', x: 0 }); must(await roomGet(c)); await roomClose(c); must(!(await roomGet(c)), '消えない'); });
    await ok('つなぐための受け渡し', async () => { const p = F.push(ref(`sig/${X}/${u}`)); await F.set(p, { f: u, t: ts(), d: '{}' }); must(await read(`sig/${X}/${u}`)); await F.remove(p); });
    await ok('対戦の相手さがし', async () => { const p = `queue/g/${X}/${u}`; await F.set(ref(p), { s: 1, n: C.name, r: 1000, v: D.VERSION, t: ts() }); must(await read(p)); await F.remove(ref(p)); });
    await ok('試合の記録', async () => { const id = await matchNew(X, 'g'); await F.set(ref(`match/${id}/ra`), 'a'); must((await read('match/' + id)).ra === 'a'); });
    await ok('通報', async () => { await report(X, X, 'てすと', ''); const l = (await A.reports()).filter((q) => q.v === X); must(l.length); for (const q of l) await A.done(q.id); });
    await ok('戦績と称号', () => upd({ [U + 'st/ap']: me().st.ap || 0, [`public/${u}/st/ko`]: ((C.pub && C.pub.st) || {}).ko || 0, [`public/${u}/ti`]: (C.pub && C.pub.ti) || 'new' }));
    await ok('最高強化の記録', async () => { const top = Math.max(0, ...Object.values(mine).map((v) => v.p)), h = C.pub && C.pub.hi, r = await read('plusRank/' + u); if (top) must(h && h.p >= top && r && r.p >= top, '書けていない'); });
    if (!C.box.part.length) await ok('パーツを拾う', async () => { const k = rid(); await wait(Math.max(0, 20200 - (now() - ((me().pk || {}).t || 0)))); await seq(() => upd({ [`${U}inv/${k}`]: { i: '10', p: 0 }, [U + 'pk']: { t: ts(), k } })); got.add(k); });
  };
  const clean = async () => { // 売れ残りとガラクタを片づけて、試験用のネジの残りを捨てる
    for (const k of [...got]) { if (me().inv[k] && !worn(k)) purse += await sell(k); got.delete(k); } for (const j of [...jk]) { if (me().junk[j]) await upd({ [`${U}junk/${j}`]: null }); jk.delete(j); }
    if (purse > 0) { const p = purse; purse = 0; await seq(() => upd({ [U + 'nj']: me().nj - p })); }
  };
  const shop = async () => {
    log(o.real ? '⑥ 試験で出た物を売って、片づける' : '⑤ 売る'); const l = Object.entries(me().inv).filter(([k]) => !worn(k) && (!o.real || got.has(k))), lies = o.sell || 0;
    for (const [i, [k, it]] of (o.real ? l : l.slice(0, lies)).entries()) {
      const v = D.sellOf(+it.i, it.p); if (i < lies) { await deny('高く売る', { [U + 'nj']: me().nj + v + 1, [`${U}inv/${k}`]: null, [U + 'sl']: { k, q: '' + it.p } }); await deny('売ったのに残す', { [U + 'nj']: me().nj + v, [U + 'sl']: { k, q: '' + it.p } }); await deny('強化値をごまかして売る', { [U + 'nj']: me().nj + D.sellOf(+it.i, it.p + 1), [`${U}inv/${k}`]: null, [U + 'sl']: { k, q: '' + (it.p + 1) } }); }
      const r = await ok('売る', () => sell(k)); if (r) { purse += r; got.delete(k); }
    }
    if (o.real) await ok('ネジを元の数にもどす', clean);
  };
  for (let i = 0; i < 60 && C.box.nj; i++) await wait(200); const mine = JSON.parse(JSON.stringify(me().inv)), nj0 = me().nj; hold = !!o.real;
  try { await wrong(); await play(); if (o.real) await etc(mine); await shop(); } finally { hold = false; if (o.real) await clean().catch(() => {}); }
  if (o.real) { const l = Object.entries(mine); out.parts = l.length; out.nj = me().nj; out.same = me().nj >= nj0 && l.every(([k, v]) => { const q = me().inv[k]; return !!q && q.i === v.i && q.p === v.p; }); }
  out.ok = !out.badPass.length && !out.goodFail.length && out.same; return out;
}
if (FAKE) globalThis.CL = { C, D };
