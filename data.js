// ============================================================
//  ポンコツ天下一  数字の置き場所（ここだけ直せばバランスが変わる）
//  ・パーツを増やす時は PARTS に1行足す
//  ・エリアを増やす時は AREAS の open を true にして、パーツ・敵・ボスを足す（くわしくは docs の「増やし方」）
//  このファイルはブラウザの機能を使わない（Node.js でも読める）
// ============================================================

export const VERSION = '1.6.0';
// 3Dのファイルの大きさと、中身のしるし。この端末にしまってある物がこれと同じなら、ネットから読まない（tests/glb.py が書く。手では直さない）
export const FILES = { 'area1.glb': [544992, '89bca1adf72103aa'], 'area2.glb': [8250625, '1f154a8cfbf0d267'], 'foes.glb': [1916310, 'cf3cdd3b73d5f409'], 'parts.glb': [5018654, '8162b64e63641ba8'], 'plaza.glb': [1571572, 'c78dab3660532f82'] };
export const TPS = 60; // 対戦の計算は1秒60回

// ---------- 部位 ----------
export const SLOT_NAMES = ['頭', '胴体', '右腕', '左腕', '背中', '足'];
export const SLOT_KEYS = ['head', 'body', 'armR', 'armL', 'back', 'legs'];
export const HEAD = 0, BODY = 1, ARMR = 2, ARML = 3, BACK = 4, LEGS = 5;
// パーツの「部位の種類」。腕は左右どちらにも付く
export const K_HEAD = 0, K_BODY = 1, K_ARM = 2, K_BACK = 4, K_LEGS = 5;
export const KIND_NAMES = { 0: '頭', 1: '胴体', 2: '腕', 4: '背中', 5: '足' };
export const kindOfSlot = (s) => (s === ARML ? K_ARM : s);

// ---------- レア度 ----------
export const RARITY = [
  { name: '普通', color: '#8d9aa5', grow: 0.03, cost: 20, sell: 1, breaks: false },
  { name: 'レア', color: '#3fa7ff', grow: 0.04, cost: 60, sell: 3, breaks: false },
  { name: '激レア', color: '#ff5fb0', grow: 0.05, cost: 200, sell: 10, breaks: true },
  { name: '伝説', color: '#ffc22e', grow: 0.06, cost: 1000, sell: 50, breaks: true },
];

// ---------- 技の型 ----------
// zone: 当たる部位（arm=向かい合う腕 / body / legs / head / combo=1発目腕・2発目胴体・3発目足）
// low: 低い技（ジャンプでよけられる） / move: 技の間の移動の効き / lunge: 前への踏み込み(m)
export const TYPES = {
  combo: { name: '連打', zone: 'combo', move: 0.45, lunge: 0.4, plus7: '3発目に衝撃波が出る' },
  heavy: { name: '大振り', zone: 'arm', move: 0.25, lunge: 0.6, plus7: '地面がめくれて2m先まで届く' },
  drill: { name: 'ドリル', zone: 'arm', move: 0.25, lunge: 0.8, plus7: '当てている間、相手を引き寄せる' },
  gust: { name: '強風', zone: 'body', move: 0.3, plus7: '小さな竜巻が1秒残る' },
  shot: { name: '直線弾', zone: 'body', move: 0.35, plus7: '3方向に分かれる' },
  boomer: { name: '往復弾', zone: 'arm', move: 0.35, plus7: '2枚同時に投げる' },
  lob: { name: '山なり弾', zone: 'legs', move: 0.35, plus7: '落ちた後に3つに割れて跳ねる' },
  magnet: { name: '磁石', zone: 'arm', move: 0.25, plus7: '引き寄せた相手をしびれさせる' },
  lottery: { name: '福引き', zone: 'arm', move: 0.35, lunge: 0.6, plus7: '2つ同時に出る（強さは半分ずつ）' },
  shield: { name: '盾', zone: 'body', move: 0.4, plus7: '弾をはね返す' },
  ring: { name: '輪', zone: 'body', move: 0.3, plus7: '範囲が1.3倍になる' },
  hook: { name: 'フック', zone: 'body', move: 0.1, plus7: '引き寄せた相手を後ろへ投げる' },
  charge: { name: '突進', zone: 'body', move: 0, plus7: '途中で1回だけ曲がれる' },
  dash: { name: 'ダッシュ', zone: 'legs', move: 0, low: true, plus7: '通った跡に火花が残る' },
  spring: { name: 'バネ', zone: 'head', move: 1, plus7: '着地の範囲が1.5倍になる' },
  headbutt: { name: '頭突き', zone: 'head', move: 0.1, lunge: 2.5, gauge: 100, plus7: '必要なゲージが30減る' },
  beam: { name: 'ビーム', zone: 'head', move: 0.05, gauge: 100, plus7: '必要なゲージが30減る' },
  roll: { name: '転がり', zone: 'body', move: 0, low: true, gauge: 75, plus7: '必要なゲージが30減る' },
  wind: { name: 'ゼンマイ', zone: 'body', move: 0.35, plus7: '速く動ける時間が1.3倍になる' },
  mine: { name: 'しかけ箱', zone: 'legs', move: 0.35, plus7: '1つの箱が2回はねる' },
  keys: { name: '鍵盤', zone: 'legs', move: 0.1, gauge: 100, plus7: '必要なゲージが30減る' },
  organ: { name: '長押し音波', zone: 'body', move: 0.3, plus7: 'はじめから遠くまで届く' },
  zip: { name: '飛びつき', zone: 'arm', move: 0.1, plus7: '飛びついた一撃が1.4倍になる' },
  hanabi: { name: '打ち上げ花火', zone: 'head', move: 0.25, plus7: '最後に大玉がもう1発上がる' },
  tatami: { name: '畳返し', zone: 'legs', move: 0.2, plus7: '畳の壁が5秒残る' },
  float: { name: '風船', zone: 'body', move: 0.4, plus7: '空にうく時間が1.3倍になる' },
  pop: { name: 'はじけ弾', zone: 'body', move: 0.4, plus7: '最後に大つぶが1つはじける' },
  decoy: { name: 'にせ者', zone: 'body', move: 0.1, gauge: 80, cut7: 20, plus7: '必要なゲージが20減る' }, // cut7=+7で減る量（書かなければ30）
  orbit: { name: '回る木馬', zone: 'body', move: 0.45, plus7: '木馬の回る時間が1.3倍になる' },
  lift: { name: '持ち上げ', zone: 'arm', move: 0.1, lunge: 0.5, plus7: 'もう1周まわして、強く落とす' },
  jam: { name: '混線', zone: 'head', move: 0.15, gauge: 90, cut7: 20, plus7: '必要なゲージが20減る' },
  boost: { name: '噴射', zone: 'body', move: 0, plus7: '後ろの炎が1.6倍長くなる' },
  hole: { name: '黒い玉', zone: 'body', move: 0.35, plus7: '吸いよせる広さが1.3倍になる' },
  laser: { name: '空の光', zone: 'head', move: 0.3, plus7: '光の柱が1.3倍ふとくなる' },
  panel: { name: 'ため撃ち', zone: 'body', move: 0.35, plus7: '光線が1.4倍ふとくなる' },
  pump: { name: '放水', zone: 'body', move: 0.4, plus7: 'タンクの水が1.3倍長くもつ' },
  surge: { name: '大波', zone: 'legs', move: 0.1, low: true, gauge: 100, plus7: '必要なゲージが30減る' },
  trap: { name: 'つぼ', zone: 'legs', move: 0.35, plus7: 'つぼにはまる時間が1.3倍になる' },
  anchor: { name: '錨', zone: 'arm', move: 0.25, lunge: 0.6, plus7: 'たぐりよせた時に、もう1回ダメージ' },
  cord: { name: 'コード', zone: 'body', move: 0.6, plus7: 'コードが1.3倍長くのびる' },
  cannon: { name: '大砲', zone: 'body', move: 0.3, plus7: 'いっせい射撃の玉が、9発にふえる' },
  passive: { name: '常時', zone: 'body', move: 1, plus7: '効果が1.3倍になる' },
  tackle: { name: '体当たり', zone: 'body', move: 0.3, lunge: 0.9 },
};

// ---------- エリア ----------
// open:true のエリアだけ遊べる。false は「工事中」の門と影だけ。file=3Dモデルのファイル（いくつかのエリアを1つに入れてよい）
// v=確率の表の何番目の版から入っているか（足したエリアは、いまの TABLE_V の次の数にして、TABLE_V も同じ数にする）
export const AREAS = [
  null,
  { id: 1, key: 'kaden', name: '家電', full: '家電の丘', open: true, boss: 'fridge', color: '#ff8a5c', file: 'area1' },
  { id: 2, key: 'kouji', name: '工事現場', full: '止まった工事現場', open: true, boss: 'crane', color: '#ffc933', file: 'area2' },
  { id: 3, key: 'gakkou', name: '学校', full: '夜の校舎', open: true, boss: 'anatomy', color: '#6f8cff', file: 'area2' },
  { id: 4, key: 'omocha', name: 'おもちゃ', full: 'おもちゃの国', open: true, boss: 'general', color: '#ff6fa3', file: 'area2', v: 2 },
  { id: 5, key: 'gakki', name: '楽器', full: '楽器の森', open: true, boss: 'piano', color: '#b07cff', file: 'area2', v: 3 },
  { id: 6, key: 'wafuu', name: '和風', full: '和風の庭', open: true, boss: 'musha', color: '#e8574a', file: 'area2', v: 4 },
  { id: 7, key: 'yuuenchi', name: '遊園地', full: 'さびた遊園地', open: true, boss: 'merry', color: '#ff9ad5', file: 'area2', v: 5 },
  { id: 8, key: 'uchuu', name: '宇宙', full: '宇宙ゴミ基地', open: true, boss: 'sat', color: '#58d5ff', file: 'area2', v: 6 },
  { id: 9, key: 'umi', name: '海', full: '沈んだ港', open: true, boss: 'tako', color: '#2fb6b0', file: 'area2', v: 7 },
  { id: 10, key: 'tabemono', name: '食べ物', full: '食べ物工場', open: false, color: '#ffa94d' },
];
export const AREA_HEN = 99; // 変なパーツ（ガチャだけ）

// ---------- パーツ ----------
// 番号は変えないこと（セーブに使う）。エリアn = n0〜n7、変なパーツ = 110〜
// 前からあるエリアやガチャにパーツだけを足す時は、{ } の中に tv（確率の表の何番目の版からか）を書く。いまの TABLE_V の次の数にして、TABLE_V も同じ数にする
// f = [出だし, 当たる, 終わり]（コマ）  reach = 届く(m)  ang = 左右の角度(度)  cd = 待ち秒
export const PARTS = [];
function P(id, key, name, area, kind, rar, hp, w, type, f, dmg, push, reach, ang, cd, sp, desc) {
  PARTS[id] = { id, key, name, area, kind, rar, hp, w, type, f, dmg, push, reach, ang, cd, sp: sp || {}, desc };
}

// 段ボール一式（強化も売却もできない。なくならない）
P(1, 'cb_head', '段ボールの頭', 0, K_HEAD, 0, 120, 10, 'headbutt', [20, 6, 24], 100, 4.5, 1.0, 40, 0, {}, '必殺の頭突き');
P(2, 'cb_body', '段ボールの胴体', 0, K_BODY, 0, 260, 25, 'passive', null, 0, 0, 0, 0, 0, {}, 'ふつうの胴体');
P(3, 'cb_arm', '段ボールの腕', 0, K_ARM, 0, 100, 10, 'combo', [8, 4, 10], 30, 0.7, 1.1, 50, 0, { push3: 1.8 }, '左右交互に押すと3発つながる');
P(4, 'cb_back', '段ボールの盾', 0, K_BACK, 0, 120, 10, 'shield', null, 0, 0, 0, 0, 1.0, { max: 1.5, push: 0.3, body: 0.15, part: 1 }, '押している間、前からの攻撃を防ぐ');
P(5, 'cb_legs', '段ボールの足', 0, K_LEGS, 0, 140, 15, 'dash', [8, 13, 8], 30, 2.0, 0.25, 60, 1.5, { dist: 3.68, jump: 1.0, move: 1.0 }, 'ダッシュとジャンプ');

// 家電
P(10, 'kd_fan', '扇風機の腕', 1, K_ARM, 0, 120, 12, 'gust', [14, 6, 16], 32, 5.5, 6, 40, 2.0, {}, '相手の技を止めて大きく押す');
P(11, 'kd_toaster', 'トースターの背中', 1, K_BACK, 0, 120, 12, 'shot', [12, 0, 14], 27, 0.8, 11, 0, 3.1, { n: 2, gap: 8, spd: 14 }, '食パンを2枚続けて撃つ');
P(12, 'kd_vacuum', 'そうじロボの足', 1, K_LEGS, 0, 140, 15, 'dash', [8, 18, 8], 34, 2, 0.25, 60, 1.3, { dist: 5.1, jump: 0.5, move: 1.1 }, '低くすべる。ジャンプは低い');
P(13, 'kd_microwave', '電子レンジの胴体', 1, K_BODY, 1, 240, 30, 'passive', null, 0, 0, 0, 0, 0, { ding: 8, dingMul: 1.5 }, '8秒ごとに「チン！」と鳴り、次の攻撃が1.5倍');
P(14, 'kd_iron', 'アイロンの腕', 1, K_ARM, 1, 140, 20, 'heavy', [15, 5, 16], 60, 1.8, 1.3, 45, 0.8, {}, '前に出て押しつける');
P(15, 'kd_washer', '雷の洗濯機', 1, K_BACK, 2, 140, 25, 'ring', [16, 6, 20], 42, 2, 2.6, 180, 7, { stun: 40 }, '周りをしびれさせる');
P(16, 'kd_fridge', '冷蔵庫大将の胴体', 1, K_BODY, 2, 340, 50, 'passive', null, 0, 0, 0, 0, 0, { hpMul: 1.1, aura: 2.6, auraSlow: 0.3, boss: true }, '本体HP1.1倍。近くの敵の足をおそくする');
P(17, 'kd_rice', '黄金の炊飯器', 1, K_HEAD, 3, 160, 15, 'beam', [24, 10, 26], 150, 5, 8, 12, 0, {}, '必殺。まっすぐの蒸気ビーム');

// 工事現場
P(20, 'kj_scoop', 'スコップの腕', 2, K_ARM, 0, 130, 14, 'combo', [9, 4, 13], 30, 0.8, 1.4, 50, 0, { push3: 2.0 }, '少し長く届く連打');
P(21, 'kj_cone', '三角コーンの頭', 2, K_HEAD, 0, 130, 10, 'headbutt', [16, 6, 24], 85, 3.8, 1.0, 30, 0, { lunge: 3.6 }, '必殺。遠くまで突っこむ');
P(22, 'kj_boots', '安全ブーツの足', 2, K_LEGS, 0, 170, 24, 'dash', [10, 13, 8], 42, 2.8, 0.25, 60, 1.8, { dist: 3.3, jump: 1.0, move: 0.95 }, '重い体当たり');
P(23, 'kj_drill', 'ドリルの腕', 2, K_ARM, 1, 160, 20, 'drill', [12, 30, 18], 20, 1.5, 1.2, 35, 2.5, { hits: 6, partMul: 1.5 }, '6回当たる。パーツには1.5倍');
P(24, 'kj_mixer', 'ミキサー車の胴体', 2, K_BODY, 1, 280, 40, 'passive', null, 0, 0, 0, 0, 0, { regen: 14, regenWait: 2.5 }, '攻撃を受けないと、全パーツが直っていく');
P(25, 'kj_ball', '鉄球の腕', 2, K_ARM, 2, 180, 30, 'heavy', [20, 6, 20], 105, 4.5, 2.0, 70, 1.4, {}, '横に広くなぎ払う');
P(26, 'kj_hook', '親方のフック', 2, K_BACK, 2, 140, 22, 'hook', [14, 6, 18], 40, 0, 8, 10, 4.5, { stun: 28, boss: true }, '当たると引き寄せて動けなくする');
P(27, 'kj_shovel', '黒鉄のショベル', 2, K_ARM, 3, 240, 36, 'heavy', [22, 6, 22], 112, 3.6, 2.6, 90, 1.6, {}, 'とても広く、遠くまで届く');

// 学校
P(30, 'gk_broom', 'ほうきの腕', 3, K_ARM, 0, 110, 10, 'combo', [10, 4, 12], 26, 0.8, 1.8, 80, 0, { push3: 2.4 }, '広くはらう連打');
P(31, 'gk_bag', 'ランドセルの背中', 3, K_BACK, 0, 170, 14, 'shield', null, 0, 0, 0, 0, 1.0, { max: 2.0, push: 0.2, body: 0.1, part: 0.8 }, 'じょうぶで長く防げる盾');
P(32, 'gk_eraser', '黒板消しの足', 3, K_LEGS, 0, 130, 13, 'dash', [8, 16, 8], 30, 2, 0.25, 60, 1.3, { dist: 4.5, jump: 1.0, move: 1.02, slow: 2.0 }, '当たるとチョークの粉で相手がおそくなる');
P(33, 'gk_ruler', '三角定規の刃', 3, K_ARM, 1, 120, 12, 'boomer', [12, 0, 16], 36, 1.2, 7, 0, 2.6, { spd: 14 }, '行きと帰りの2回当たる');
P(34, 'gk_globe', '地球儀の頭', 3, K_HEAD, 1, 150, 18, 'roll', [16, 80, 16], 140, 4.5, 0.3, 180, 0, { spd: 11, gauge: 70 }, '必殺。曲がりながら転がる');
P(35, 'gk_flask', 'フラスコ砲', 3, K_ARM, 2, 110, 15, 'lob', [14, 0, 18], 70, 2, 9, 0, 3.5, { delay: 0.6, blast: 1.8, pool: 3, poolDmg: 12, poolEvery: 0.5 }, '落ちて爆発し、薬品が残る');
P(36, 'gk_anatomy', '人体模型の足', 3, K_LEGS, 2, 130, 10, 'dash', [8, 11, 8], 33, 1.9, 0.25, 60, 1.8, { dist: 3.5, jump: 1.0, move: 1.18, charges: 2, boss: true }, '続けて2回ダッシュできる');
P(37, 'gk_locker', '開かずのロッカー', 3, K_BODY, 3, 420, 45, 'passive', null, 0, 0, 0, 0, 0, { guard: 0.12, burst: 120, burstPush: 6, burstR: 3 }, '本体が受けるダメージ12%減。外れる時に大爆発');

// おもちゃ
P(40, 'om_blocks', '積み木の胴体', 4, K_BODY, 0, 260, 28, 'passive', null, 0, 0, 0, 0, 0, { rebuild: 0.6 }, 'こわれても、1回だけ自分で積み直す');
P(41, 'om_bubble', 'しゃぼん玉の腕', 4, K_ARM, 0, 110, 11, 'shot', [14, 0, 14], 26, 5.5, 8, 0, 2.2, { n: 1, spd: 5, size: 0.8 }, 'ゆっくり進む大きな玉。当たると遠くへ押す');
P(42, 'om_top', 'コマの足', 4, K_LEGS, 0, 140, 14, 'dash', [8, 14, 10], 30, 2.2, 0.55, 180, 1.5, { dist: 3.9, jump: 1.0, move: 1.0 }, '回りながら体当たり。まわり全部に当たる');
P(43, 'om_punch', '飛び出すパンチ', 4, K_ARM, 1, 130, 15, 'heavy', [14, 8, 18], 46, 2.8, 3.4, 14, 1.8, { lunge: 0.2, ext: 1 }, 'バネのグローブが、まっすぐ遠くへのびる');
P(44, 'om_plush', 'ぬいぐるみの頭', 4, K_HEAD, 1, 170, 9, 'headbutt', [18, 8, 24], 75, 6.5, 1.4, 75, 0, { lunge: 2.2, gauge: 90 }, '必殺。ふかふかの頭突きで、大きく押す');
P(45, 'om_rc', '暴走リモコンカーの足', 4, K_LEGS, 2, 140, 16, 'dash', [8, 26, 10], 36, 2.4, 0.3, 60, 2.2, { dist: 7.0, jump: 0.9, move: 1.1, steer: 30 }, 'とても長いダッシュ。走りながら曲がれる');
P(46, 'om_key', '大将軍のゼンマイ', 4, K_BACK, 2, 170, 20, 'wind', [20, 0, 6], 0, 0, 0, 0, 8, { fast: 6, fastMul: 1.35, slow: 2, slowMul: 0.85, boss: true }, '巻くと6秒、足も技の待ちも速くなる。そのあと2秒おそい');
P(47, 'om_jack', '王様のびっくり箱', 4, K_BACK, 3, 150, 18, 'mine', [14, 0, 12], 105, 4.8, 2.1, 180, 7, { near: 1.25, arm: 0.6, life: 10 }, '箱を置く。近づいた相手を、王様がはね飛ばす');

// 楽器
P(50, 'mu_castanet', 'カスタネットの手', 5, K_ARM, 0, 115, 11, 'combo', [9, 4, 12], 28, 0.7, 1.15, 50, 0, { push3: 1.8, rally: 60 }, '続けて当てるほど、リズムに乗って速くなる');
P(51, 'mu_drum', 'たいこの胴体', 5, K_BODY, 0, 270, 28, 'passive', null, 0, 0, 0, 0, 0, { drum: 2.2, drumDmg: 16, drumPush: 2.8, drumWait: 4 }, '強くなぐられると「ドン！」と鳴って、まわりを押し返す');
P(52, 'mu_accordion', 'アコーディオンの足', 5, K_LEGS, 0, 140, 14, 'dash', [8, 26, 8], 37, 2.3, 0.25, 60, 1.4, { dist: 3.9, jump: 1.0, move: 1.02, back: 1 }, '体当たりしたあと、もとの場所へもどってくる');
P(53, 'mu_trumpet', 'ラッパの大砲', 5, K_ARM, 1, 125, 15, 'shot', [15, 0, 17], 44, 3.0, 9.5, 0, 2.4, { n: 1, spd: 9.5, size: 0.3, grow: 0.02 }, '進むほど大きくなる、音の玉を撃つ');
P(54, 'mu_cymbal', 'シンバルの盾', 5, K_BACK, 1, 112, 17, 'shield', null, 0, 0, 0, 0, 1.6, { max: 1.2, push: 0.25, body: 0.14, part: 1.0, parry: 12 }, '当たる直前に出すと、弾をはね返し、なぐった相手をひるませる');
P(55, 'mu_guitar', 'エレキギターの斧', 5, K_ARM, 2, 160, 24, 'heavy', [18, 6, 19], 80, 2.4, 1.9, 80, 1.3, { volt: 3, voltMul: 1.3, voltR: 2.8, stun: 34 }, '広くなぎ払う。3回当てると、次の1回に電気が走る');
P(56, 'mu_piano', '夜鳴きピアノの頭', 5, K_HEAD, 2, 150, 16, 'keys', [22, 6, 24], 36, 1.7, 7.5, 0, 0, { rows: 5, gap: 7, wide: 1.5, last: 4.5, boss: true }, '必殺。前の床が大きな鍵盤になって、順番にふき上がる');
P(57, 'mu_organ', '幻のパイプオルガン', 5, K_BACK, 3, 160, 22, 'organ', [14, 180, 18], 24, 0.8, 10.5, 26, 5, { every: 12, near: 2.8, far: 0.75, stun: 9 }, '押している間ひき続ける。長くひくほど、音が遠くまで届く');

// 和風
P(60, 'wa_kasa', '番傘の盾', 6, K_BACK, 0, 130, 11, 'shield', null, 0, 0, 0, 0, 1.0, { max: 1.6, push: 0.28, body: 0.14, part: 0.95, glide: 1.5 }, '前からの攻撃を防ぐ。空中で開くと、ふわふわ ゆっくり落ちる');
P(61, 'wa_daruma', 'だるまの胴体', 6, K_BODY, 0, 255, 30, 'passive', null, 0, 0, 0, 0, 0, { tough: 0.5 }, 'なぐられてひるんでも、すぐに起き上がる');
P(62, 'wa_takeuma', '竹馬の足', 6, K_LEGS, 0, 125, 12, 'dash', [8, 18, 9], 32, 2, 0.3, 60, 1.6, { dist: 4.8, jump: 1.4, move: 1.0, tall: 1 }, '大またのダッシュ。その間は、床の攻撃に当たらない。高く跳べる');
P(63, 'wa_kendama', 'けん玉の鎖鎌', 6, K_ARM, 1, 120, 13, 'zip', [13, 8, 26], 44, 1.8, 6.5, 11, 2.8, { spd: 20, stun: 24, tip: 0.25, hit: 1.1 }, '玉が当たると、相手の所へ飛んでいって切りつける');
P(64, 'wa_shishi', 'ししおどしの頭', 6, K_HEAD, 1, 140, 14, 'headbutt', [18, 6, 24], 88, 4, 1.2, 45, 0, { water: 8, waterMul: 0.8 }, '必殺。ゲージがたまった後も、待つほど「カコーン」が強くなる');
P(65, 'wa_hanabi', '花火の大筒', 6, K_ARM, 2, 130, 20, 'hanabi', [12, 26, 12], 60, 2.4, 8.5, 0, 2.6, { n: 3, gap: 12, far: [2.4, 5, 7.6, 3.7], delay: 0.6, blast: 1.9 }, '花火を3発、近く・中くらい・遠くへ順番に打ち上げる');
P(66, 'wa_tatami', 'からくり武者の畳返し', 6, K_BACK, 2, 150, 20, 'tatami', [16, 5, 14], 48, 4.2, 1.5, 50, 6, { wide: 1.3, life: 3, boss: true }, '床から畳がはね上がって、3秒だけ壁になる。弾も止める');
P(67, 'wa_sabimaru', '妖刀・錆丸', 6, K_ARM, 3, 160, 18, 'heavy', [13, 5, 15], 50, 1.5, 1.6, 65, 0.9, { rust: 5, rustMul: [0.65, 0.8, 0.95, 1.1, 1.25, 1.45] }, '当てるほど さびが落ちて、5回で名刀になる。はずすと1段もどる');

// 遊園地
P(70, 'yu_balloon', '風船の背中', 7, K_BACK, 0, 125, 8, 'float', [9, 4, 6], 28, 3.6, 1.3, 180, 5, { time: 1.8, high: 2.2 }, 'ふくらんで、空へふわっとうく。弾が当たると、われて落ちる');
P(71, 'yu_popcorn', 'ポップコーンの腕', 7, K_ARM, 0, 115, 12, 'pop', [9, 0, 12], 14, 1.2, 4.6, 0, 1.5, { n: 3, gap: 6, spd: 11, size: 0.3, side: 0.8, fan: [[0, -20, 20], [-9, -31, 12], [9, 31, -12]] }, '近くへ広く、ポンポンとはじけてとぶ。遠くへは とどかない');
P(72, 'yu_kigurumi', '着ぐるみの胴体', 7, K_BODY, 0, 255, 27, 'passive', null, 0, 0, 0, 0, 0, { fluff: 0.5 }, 'もこもこで、なぐられても、飛ばされる長さが半分');
P(73, 'yu_cup', 'コーヒーカップの足', 7, K_LEGS, 1, 140, 16, 'dash', [8, 28, 10], 34, 2.3, 0.4, 180, 1.8, { dist: 5.6, jump: 1.0, move: 1.04, steer: 24, cup: 1 }, 'ぐるぐる回って進む。回っている間は、弾をはじく');
P(74, 'yu_pierrot', 'ピエロの頭', 7, K_HEAD, 1, 140, 12, 'decoy', [14, 4, 12], 95, 4.2, 2.3, 180, 0, { life: 5, back: 3.2 }, '必殺。自分そっくりの「にせ者」を置く。なぐると、ばくはつする');
P(75, 'yu_coaster', 'コースターの足', 7, K_LEGS, 2, 135, 15, 'dash', [10, 20, 8], 50, 3.4, 0.35, 70, 2.2, { dist: 7.4, jump: 1.0, move: 1.08, thru: 1, rise: 1.9 }, 'レールが出て、一気に走りぬける。最後に高くとび上がる');
P(76, 'yu_horse', 'メリーゴーランドの木馬', 7, K_BACK, 2, 155, 22, 'orbit', [16, 0, 8], 17, 2.4, 1.45, 180, 8.5, { time: 3.2, every: 20, boss: true }, '木馬が4頭、まわりを回って、近づいた相手をはね飛ばす');
P(77, 'yu_wheel', '真夜中の観覧車', 7, K_ARM, 3, 165, 24, 'lift', [15, 5, 18], 130, 3.4, 2.1, 40, 2.2, { tip: 0.15, carry: 46, high: 3.2, far: 2.1, loop: 2.4, room: 0.8, turn: 30 }, '相手をゴンドラで高く運んで、後ろへ落とす。舞台の端では、横へ落とす');

// 宇宙
P(80, 'uc_antenna', 'アンテナの頭', 8, K_HEAD, 0, 125, 10, 'jam', [16, 8, 22], 62, 2.0, 7, 32, 0, { jam: 2 }, '必殺。前へ「ザザーッ」と電波。当たった相手は、少しの間、技が使えない');
P(81, 'uc_glove', '重力手ぶくろの腕', 8, K_ARM, 0, 115, 11, 'combo', [9, 4, 11], 27, 0.8, 1.15, 50, 0, { push3: 2.0, grav: 40 }, 'なぐった相手が、ふわっとうく。ういている間は、遠くへ飛ばされる');
P(82, 'uc_magnet', '磁石ぐつ', 8, K_LEGS, 0, 150, 20, 'dash', [8, 13, 8], 34, 2.2, 0.25, 60, 1.5, { dist: 3.8, jump: 0.95, move: 0.98, stick: 1 }, 'ダッシュの後の1秒、床にくっついて、ほとんど飛ばされない');
P(83, 'uc_booster', 'ブースターの背中', 8, K_BACK, 1, 130, 15, 'boost', [5, 16, 8], 40, 2.6, 1.7, 55, 3.9, { dist: 5.4 }, '好きな向きへ一気に飛ぶ。空中でも使える。後ろの炎に当たると熱い');
P(84, 'uc_hole', 'ブラックホールのゴミ箱', 8, K_ARM, 1, 130, 16, 'hole', [12, 0, 14], 58, 3, 7.5, 0, 3.4, { spd: 7, size: 0.4, time: 1.5, pull: 3.2, v: 4.4, core: 1, blast: 1.6 }, '黒い玉が止まった所で、相手と弾と、落ちたパーツを吸いよせる');
P(85, 'uc_laser', 'レーザー衛星', 8, K_ARM, 2, 135, 19, 'laser', [16, 4, 14], 11, 0, 9, 0, 5.5, { wait: 0.6, time: 3, spd: 3.3, r: 0.85, every: 10 }, '空から光の柱が落ちて、3秒、相手を追いかける。走れば、にげられる');
P(86, 'uc_panel', '迷子の衛星のパネル', 8, K_BACK, 2, 155, 20, 'panel', [7, 90, 10], 126, 3.6, 9.5, 6, 3.2, { low: 0.4, gain: 25, fill: 3, boss: true }, '押している間、光をためる。前から来た弾も吸う。はなすと、太い光線');
P(87, 'uc_meteor', '流れ星の胴体', 8, K_BODY, 3, 330, 36, 'passive', null, 0, 0, 0, 0, 0, { star: 5, starDmg: 62, starPush: 2.6, starR: 1.5, starT: 0.6 }, '攻撃を5回当てるごとに、空から流れ星が、相手に落ちる');

// 海
P(90, 'um_float', '浮き輪の胴体', 9, K_BODY, 0, 240, 22, 'passive', null, 0, 0, 0, 0, 0, { buoy: 0.5 }, '場外に落ちても、1回だけ ぷかっと浮いて もどれる。使うと しぼむ');
P(91, 'um_pump', 'ポンプの腕', 9, K_ARM, 0, 120, 13, 'pump', [8, 100, 10], 9.5, 1.8, 5.6, 14, 1.8, { every: 8, v: 5.4, slow: 14 }, '押している間、水で相手を押しもどす。タンクの水は、休むとたまる');
P(92, 'um_helmet', '潜水かぶとの頭', 9, K_HEAD, 0, 145, 17, 'surge', [20, 4, 22], 100, 0, 8.5, 0, 0, { spd: 8.5, wide: 1.5 }, '必殺。前へ大波が走って、相手を押し流す。ジャンプでよけられる');
P(93, 'um_screw', 'スクリューの足', 9, K_LEGS, 1, 140, 15, 'dash', [8, 20, 9], 42, 2.2, 1.2, 180, 1.9, { dist: 4.8, jump: 1.0, move: 1.02, swim: 1, up: 5 }, '床にもぐって泳ぐ。その間は当たらない。出る時の水しぶきではね上げる');
P(94, 'um_tsubo', 'たこつぼの背中', 9, K_BACK, 1, 140, 17, 'trap', [12, 0, 11], 22, 0, 0.9, 180, 6.2, { arm: 0.55, life: 10, hold: 1.02, roll: 1.5 }, 'つぼを置く。ふんだ相手がはまる。つぼごとなぐると、遠くへころがる');
P(95, 'um_anchor', '錨のハンマー', 9, K_ARM, 2, 170, 28, 'anchor', [18, 6, 18], 90, 3.4, 1.9, 65, 1.6, { chain: 1.1, yank: 15, len: 2.7, stun: 20 }, '当たると、くさりでつながる。飛ばした相手が、手元へもどってくる');
P(96, 'um_cord', 'タコ足配線のコード', 9, K_BACK, 2, 150, 18, 'cord', [12, 4, 8], 15, 0, 3.2, 180, 7, { time: 3.2, every: 22, zap: 14, suck: 5, boss: true }, '近い相手につながって、しびれさせ、必殺ゲージを吸う。はなれるとぬける');
P(97, 'um_cannon', '沈没船の大砲', 9, K_ARM, 3, 170, 28, 'cannon', [15, 4, 17], 62, 3, 11, 0, 2.2, { spd: 11, size: 0.42, gap: 1.25, n: 5, n7: 9 }, '床をはねる鉄の玉。3発目は、まぼろしの船が横一列にいっせいに撃つ');

// 変なパーツ（ガチャだけで手に入る）
P(110, 'hn_pickle', '漬物石の胴体', AREA_HEN, K_BODY, 0, 220, 75, 'passive', null, 0, 0, 0, 0, 0, { hpMul: 1.5 }, '本体HP1.5倍。重くておそい');
P(111, 'hn_shoes', 'あべこべ靴', AREA_HEN, K_LEGS, 0, 130, 10, 'dash', [8, 13, 8], 30, 2, 0.25, 60, 1.0, { dist: 3.7, jump: 1.0, move: 1.3, mirror: true }, '左右の操作が逆。とても速い');
P(112, 'hn_bed', 'バネのベッド', AREA_HEN, K_LEGS, 0, 140, 18, 'spring', null, 50, 1.5, 1.5, 180, 0, { jump: 3.0, land: 14, move: 0.85, rejump: 1 }, '高く跳んで踏みつける。場外でも1回跳び直せる');
P(113, 'hn_clock', '目覚まし時計の頭', AREA_HEN, K_HEAD, 0, 120, 10, 'headbutt', [20, 6, 24], 100, 4.5, 1.0, 40, 0, { sleepEvery: 20, sleep: 1.5, wake: 6, wakeMul: 2.2 }, 'たまに寝る。起きた直後はすごく強い');
P(114, 'hn_kettle', '逆ギレやかん', AREA_HEN, K_HEAD, 1, 120, 12, 'headbutt', [20, 6, 24], 80, 3.5, 1.0, 40, 0, { atkMul: 1.4, hpMul: 0.65 }, '全部の攻撃1.4倍、本体HP35%減');
P(115, 'hn_lottery', '福引きの腕', AREA_HEN, K_ARM, 1, 130, 14, 'lottery', [12, 6, 14], 80, 3, 1.4, 60, 1.2, {
  // 打撃 / 弾 / 突風 / 回復 / ハズレ の出やすさ(%)と中身
  odds: [35, 25, 20, 10, 10], shotDmg: 80, shotPush: 2, shotSpd: 14, shotRange: 9, gustDmg: 15, gustPush: 5, gustReach: 5, gustAng: 40, heal: 40, two: 0.5, // two=+7で2つ同時に出た時の、1つずつの強さ
}, '5種類のどれかが出る。ハズレもある');
P(116, 'hn_cat', '招き猫の頭', AREA_HEN, K_HEAD, 1, 140, 14, 'headbutt', [20, 6, 24], 100, 4.5, 1.0, 40, 0, { catFull: 0.85, catHalf: 1.0, catLow: 1.64 }, '負けそうなほど強い。HP満タンでは弱い');
P(117, 'hn_wallet', 'すっからかんの財布', AREA_HEN, K_BODY, 1, 200, 15, 'passive', null, 0, 0, 0, 0, 0, { missMul: 0.2, fullMul: 0.85 }, '無い部位1つにつき攻撃+20%。全部揃うと弱い');
P(118, 'hn_glass', 'ガラスの大砲', AREA_HEN, K_ARM, 2, 1, 12, 'shot', [14, 0, 20], 180, 2.5, 19, 0, 2.5, { n: 1, spd: 18, fragile: true }, 'すごい威力。1発で割れて、付け直せない');
P(119, 'hn_rocket', '片道ロケット', AREA_HEN, K_BACK, 2, 120, 20, 'charge', [18, 38, 30], 200, 7, 0.35, 60, 0, { spd: 22 }, '1試合に1回だけ。まっすぐ突っこんで使い切る');
P(120, 'hn_magnet', '強力磁石の腕', AREA_HEN, K_ARM, 2, 150, 22, 'magnet', [16, 6, 18], 46, 0, 7, 30, 3, { rip: 140, stun7: 22 }, 'パーツを強く削って引き寄せる');
P(121, 'hn_megaphone', '天の声の拡声器', AREA_HEN, K_HEAD, 3, 150, 15, 'ring', [32, 6, 20], 115, 4, 10, 180, 0, { gauge: 100 }, '必殺。周り10mの全員に届く');

export const CARDBOARD = [1, 2, 3, 3, 4, 5]; // 部位ごとの段ボールの番号
export const TACKLE = { id: 0, key: 'tackle', name: '体当たり', type: 'tackle', f: [10, 6, 16], dmg: 20, push: 1, reach: 0.5, ang: 60, cd: 0.6, sp: {}, rar: 0, area: 0, kind: -1 };
export const PART_LIST = PARTS.filter((p) => p && p.area > 0); // 84種
export const partByKey = (k) => PARTS.find((p) => p && p.key === k);

// ---------- 敵 ----------
// how=動き方（新しいエリアの敵も、この14から選べば数字だけで作れる）
//   bite=くねって近づき飛びつく  shoot=離れて撃つ  suck=吸い寄せて体当たり  rush=まっすぐ突進
//   bomb=転がってきて爆発  drop=空から落とす  lob=投げた物が床に残る  drum=たたいて、広がる輪を出す（ジャンプでよける）
//   toss=山なりに、いくつもばらまく  dive=とび上がって、印の所へ落ちてくる（ring があれば、着地で輪が広がる）  beam=赤い線でねらって、まっすぐの光線
//   yado=からを投げて、はだかで拾いに走る（shell=からの中の、効く割合 bare=はだかの時）  zap=頭の上まで飛んできて、真下に電気
//   under=床の下を泳いで（ほとんど効かない）、足もとからとび出す。その後は、床にはさまって休む
//   どの動き方にも足せる物：guard=[度] 休んでいる時のほかは、前からの攻撃をはじく（後ろへ回る） tr=近づく時の向きの変わる速さ hot=床に残った物が熱い（1回のダメージ） bounce=突進が、壁で何回はね返るか
// hp=体力 atk=攻撃 push=押す力 r=半径 w=重さ spd=近づく速さ st=[構え,攻撃,休み](コマ) at=攻撃を始める体のすき間(m)
// keep=[これより近いと下がる,これより遠いと近づく] zone=当たる部位 neji=[最小,最大] fx=撃つ物の3Dモデル
// 番号：1〜10と、21から（11〜20はボスの番号＝10＋エリアの番号）
export const FOES = [], isBoss = (k) => k > 10 && k < 21;
const F = (id, key, name, area, how, o) => { FOES[id] = { id, key, name, area, how, see: 9, ...o }; };
F(1, 'fo_plug', 'コンセントヘビ', 1, 'bite', { hp: 115, atk: 44, push: 1.2, r: 0.45, w: 55, spd: 3.4, st: [26, 14, 58], at: 2.2, go: 3.0, zone: 'legs', neji: [8, 11] });
F(2, 'fo_toaster', 'とびだしトースター', 1, 'shoot', { hp: 110, atk: 40, push: 0.8, r: 0.5, w: 60, spd: 2.4, st: [32, 20, 76], at: 8, keep: [4, 7], n: 2, gap: 14, shot: [9.5, 9.5, 0.34], zone: 'body', neji: [8, 12], fx: 'fx_toast' });
F(3, 'fo_vacuum', 'あばれ掃除機', 1, 'suck', { hp: 135, atk: 52, push: 2.6, r: 0.55, w: 90, spd: 2.7, st: [22, 88, 62], at: 4.6, suck: [56, 6.2, 42, 2.7], rush: 9, zone: 'legs', neji: [9, 13] });
F(4, 'fo_cone', 'コーン兵', 2, 'rush', { hp: 165, atk: 60, push: 3, r: 0.45, w: 70, spd: 3.0, st: [38, 46, 46], at: 7, rush: 7.6, turn: 0, zone: 'body', neji: [9, 12] });
F(5, 'fo_drum', 'ころがりドラム缶', 2, 'bomb', { hp: 160, atk: 82, push: 4.5, r: 0.5, w: 95, spd: 4.3, st: [42, 1, 0], at: 0.8, blast: 2.3, zone: 'body', neji: [10, 14] });
F(6, 'fo_bird', 'くぎ打ち鳥', 2, 'drop', { hp: 150, atk: 40, push: 1, r: 0.55, w: 40, spd: 4.0, fly: 2.1, st: [30, 26, 84], at: 6.5, n: 3, gap: 9, fall: [36, 0.95], zone: 'head', neji: [9, 13], fx: 'fx_nail' });
F(7, 'fo_desk', '机ムカデ', 3, 'rush', { hp: 230, atk: 56, push: 3, r: 0.6, w: 120, spd: 3.4, st: [40, 54, 62], at: 7, rush: 7.6, turn: 7, zone: 'body', neji: [11, 15], tail: 'fo_desk2' });
F(8, 'fo_chalk', 'チョーク隊', 3, 'shoot', { hp: 205, atk: 32, push: 0.7, r: 0.55, w: 80, spd: 2.4, st: [32, 36, 84], at: 8.5, keep: [4.5, 7.5], n: 3, gap: 12, shot: [12, 10.5, 0.28], zone: 'body', neji: [10, 14], fx: 'fx_chalk' });
F(9, 'fo_bucket', 'バケツ坊', 3, 'lob', { hp: 215, atk: 44, push: 1.4, r: 0.5, w: 85, spd: 2.6, st: [28, 12, 92], at: 7, keep: [3.5, 6.5], fall: [42, 1.6], pool: [240, 1.9], zone: 'legs', neji: [10, 14] });
F(10, 'fo_plug', 'よれよれヘビ', 0, 'bite', { hp: 120, atk: 22, push: 1.3, r: 0.45, w: 50, spd: 2.7, st: [36, 14, 84], at: 2.2, go: 3.0, zone: 'arm', neji: [0, 0] }); // 最初のゴミ山だけ
F(21, 'fo_mouse', 'ゼンマイねずみ', 4, 'rush', { hp: 250, atk: 37, push: 2.8, r: 0.5, w: 80, spd: 3.8, st: [34, 50, 104], at: 7.5, rush: 8.6, turn: 9, zone: 'legs', neji: [12, 16] }); // 走った後は、ネジが切れて長く休む
F(22, 'fo_soldier', 'ブリキの兵隊', 4, 'shoot', { hp: 260, atk: 24, push: 1, r: 0.5, w: 95, spd: 2.5, st: [34, 40, 82], at: 8.5, keep: [4.5, 7.5], n: 3, gap: 14, shot: [11, 10.5, 0.3], zone: 'body', neji: [12, 16], fx: 'fx_cork' });
F(23, 'fo_bear', 'だきつきグマ', 4, 'suck', { hp: 310, atk: 41, push: 3.2, r: 0.65, w: 130, spd: 2.6, st: [26, 92, 68], at: 4.8, suck: [58, 6.2, 42, 2.9], rush: 9, zone: 'body', neji: [13, 17] });
F(24, 'fo_maraca', 'マラカスヘビ', 5, 'bite', { hp: 300, atk: 32, push: 1.6, r: 0.5, w: 90, spd: 3.9, st: [26, 16, 54], at: 2.8, go: 3.9, zone: 'legs', neji: [13, 17] });
F(25, 'fo_rappa', 'ラッパ草', 5, 'shoot', { hp: 285, atk: 18, push: 1.6, r: 0.5, w: 100, spd: 2.5, st: [34, 26, 80], at: 8.5, keep: [4.2, 7.2], n: 2, gap: 20, fan: [-15, 0, 15], shot: [9.5, 10, 0.34], zone: 'body', neji: [13, 17], fx: 'fx_note' });
F(26, 'fo_tanuki', '太鼓ダヌキ', 5, 'drum', { hp: 345, atk: 22, push: 2.6, r: 0.65, w: 150, spd: 2.7, st: [36, 30, 76], at: 2.6, n: 2, gap: 26, life: 27, zone: 'legs', neji: [14, 18] });
F(27, 'fo_kame', 'かわらガメ', 6, 'rush', { hp: 300, atk: 30, push: 3.2, r: 0.62, w: 170, spd: 2.2, st: [36, 54, 96], at: 6.5, rush: 8.4, turn: 5, zone: 'legs', neji: [15, 20], guard: 80, tr: 26 }); // 甲羅は、前からの攻撃をはじく。後ろへ回るか、つかれて休んだ時をねらう
F(28, 'fo_chochin', 'ちょうちんオバケ', 6, 'drop', { hp: 300, atk: 22, push: 1, r: 0.5, w: 60, spd: 3.6, fly: 2.0, st: [30, 34, 84], at: 6.5, n: 3, gap: 12, fall: [40, 1.0], zone: 'head', neji: [15, 19], fx: 'fx_hinotama' });
F(29, 'fo_chahako', '茶運び人形', 6, 'lob', { hp: 320, atk: 27, push: 1.6, r: 0.5, w: 110, spd: 2.8, st: [30, 12, 88], at: 7.5, keep: [3.5, 6.5], fall: [42, 1.5], pool: [220, 1.8], hot: 5, zone: 'legs', neji: [15, 20], fx: 'fx_yunomi' });
F(30, 'fo_kart', '暴走ゴーカート', 7, 'rush', { hp: 340, atk: 37, push: 3.2, r: 0.6, w: 150, spd: 3.4, st: [36, 92, 92], at: 8, rush: 9.4, turn: 5, zone: 'legs', neji: [16, 21], bounce: 3 }); // 壁に当たると、はね返って走り続ける。3回はねると目を回す
F(31, 'fo_fusen', 'はぐれ風船', 7, 'bomb', { hp: 210, atk: 38, push: 6, r: 0.5, w: 45, spd: 3.3, fly: 1.0, st: [44, 1, 0], at: 1.0, blast: 2.5, zone: 'body', neji: [15, 19] }); // 近くで われて、まわりを飛ばす
F(32, 'fo_corn', 'ポップコーン屋台', 7, 'toss', { hp: 350, atk: 27, push: 1.4, r: 0.62, w: 160, spd: 2.4, st: [32, 34, 86], at: 7.5, keep: [3.6, 6.6], n: 6, gap: 4, fall: [40, 0.95], zone: 'head', neji: [16, 21], fx: 'fx_popcorn' });
F(33, 'fo_kan', '空きカンロケット', 8, 'dive', { hp: 420, atk: 58, push: 3, r: 0.5, w: 110, spd: 3.1, st: [30, 60, 80], at: 7.5, keep: [3.5, 6.5], fall: [58, 1.35], high: 7.5, zone: 'head', neji: [16, 20] }); // 落ちた後は、床にささって休む
F(34, 'fo_bouenkyo', 'ねらいうち望遠鏡', 8, 'beam', { hp: 400, atk: 56, push: 2.4, r: 0.55, w: 130, spd: 2.5, st: [52, 8, 60], at: 9, keep: [5, 8.5], reach: 10.5, zone: 'body', neji: [16, 20] }); // 赤い線は、構えの3分の2から動かない
F(35, 'fo_uchufuku', 'からっぽの宇宙服', 8, 'dive', { hp: 450, atk: 44, push: 2.4, r: 0.6, w: 90, spd: 2.9, st: [24, 48, 56], at: 6, keep: [2.5, 5.5], fall: [46, 1.2], high: 2.5, ring: [30, 28, 2.2], zone: 'legs', neji: [17, 21] });
F(36, 'fo_yado', 'カンづめヤドカリ', 9, 'yado', { hp: 450, atk: 45, push: 2.4, r: 0.58, w: 130, spd: 2.7, st: [32, 14, 40], at: 8, keep: [4, 7], shot: [11, 8.5, 0.5], shell: 0.5, bare: 1.6, zone: 'body', neji: [18, 22], fx: 'fx_kanzume' }); // 投げた後は、からを拾うまで、はだか
F(37, 'fo_kurage', 'ビニールがさクラゲ', 9, 'zap', { hp: 400, atk: 45, push: 2, r: 0.55, w: 45, spd: 3.3, fly: 2.0, st: [46, 14, 74], at: 0.6, fall: [46, 1.55], zone: 'head', neji: [17, 21] }); // 光ったら、真下からにげる
F(38, 'fo_same', 'のこぎりザメ', 9, 'under', { hp: 500, atk: 53, push: 3, r: 0.6, w: 150, spd: 4.2, st: [48, 34, 104], at: 4.5, fall: [28, 1.35], high: 2.0, zone: 'legs', neji: [18, 23] }); // 背びれだけ見える。とび出した後、床にはさまっている間が ねらい目
export const foesOf = (a) => FOES.filter((q) => q && q.area === a);

// ---------- ボス ----------
// parts=[右腕,左腕,頭,足]のこわれるまでのHP（0なら、こわれない）  技の数字：up=構え on=当たる間 rec=休み（コマ） ang=左右の角度
// 人数が1人増えるごとに、HPは+70%、部位のHPは+50%
export const BOSS = [];
BOSS[11] = { id: 11, ai: 'fridge', down: 1.5, body: 0.47, key: 'bo_fridge', name: '冷蔵庫大将', area: 1, hp: 3000, r: 1.5, spd: 1.7, turn: 16, wait: [38, 72], parts: [420, 420, 380, 0], pn: ['右腕', '左腕', 'かぶと', ''], prize: 16,
  slam: { up: 42, rec: 44, reach: 2.7, ang: 60, dmg: 52, push: 3.5 }, breath: { up: 50, on: 84, rec: 34, every: 12, reach: 7.4, ang: 26, dmg: 10 },
  ice: { up: 36, gap: 22, rec: 44, fall: 55, r: 1.7, dmg: 50, push: 3 }, suck: { up: 46, on: 150, reach: 12.5, ang: 75, v: 3.8, dmg: 95, push: 6, open: 240 } };
BOSS[12] = { id: 12, ai: 'crane', down: 1, body: 0.29, key: 'bo_crane', name: 'クレーン親方', area: 2, hp: 4000, r: 1.5, spd: 1.8, turn: 18, wait: [26, 52], parts: [520, 460, 420, 0], pn: ['クレーンの腕', '左腕', '頭', ''], prize: 26, pillar: [10.2, 1.05],
  crush: { up: 34, on: 40, rec: 40, v: 9, reach: 0.35, ang: 80, dmg: 54, push: 4 }, spin: { up: 54, on: 116, rec: 40, R: 6.2, r: 1, dmg: 78, push: 5, back: 300, self: 150 },
  hook: { up: 42, rec: 40, v: 24, life: 30, r: 0.55, dmg: 36, stun: 36 }, stomp: { up: 22, rec: 36, reach: 2, ang: 85, dmg: 46, push: 4.5 }, beam: { up: 40, gap: 17, n: 3, fall: 62, w: 0.75, l: 3.6, dmg: 64, push: 2.5, rec: 46 } };
BOSS[13] = { id: 13, ai: 'anatomy', down: 1.2, body: 0.5, key: 'bo_anatomy', name: '走る人体模型', area: 3, hp: 4500, r: 0.75, spd: 4.4, turn: 60, wait: [38, 72], parts: [360, 360, 380, 420], pn: ['右腕', '左腕', '頭', '足'], prize: 36, items: [[10], [33, 11], [14, 20, 25]], itemHP: 200,
  punch: { up: 22, gap: 16, rec: 30, reach: 1.5, ang: 58, dmg: 32, push: 3 }, dash: { up: 40, up2: 32, lock: 26, on: 20, v: 30, n: 3, tired: 110, reach: 0.3, ang: 75, dmg: 45, push: 3.5 },
  throw: { up: 28, v: 15, out: 44, r: 0.5, dmg: 35, push: 1.5, rec: 100 }, wind: { up: 32, on: 6, rec: 40, reach: 6.5, ang: 42, dmg: 28, push: 7 }, burst: { up: 28, gap: 17, rec: 52, v: 11, life: 66, r: 0.34, dmg: 26, push: 1 }, smash: { up: 34, rec: 44, reach: 2.4, ang: 90, dmg: 60, push: 5, wave: 0.13, life: 58, dmg2: 34 } };
BOSS[14] = { id: 14, ai: 'general', down: 1.5, body: 0.42, key: 'bo_general', name: 'ゼンマイ大将軍', area: 4, fx: 'fx_cork', hp: 5200, r: 1.3, spd: 2.2, turn: 24, wait: [30, 58], parts: [500, 460, 420, 0], pn: ['サーベルの腕', '大砲の腕', '帽子', ''], prize: 46,
  neji: { max: 10500, use: [6, 10, 10, 6, 18], back: 9, stop: 300, wind: 60 }, // 背中のネジ：use=1コマに減る数（歩く、技1〜4） back=背中に当てた時に減る数（ダメージ1につき） stop=止まるコマ wind=巻き直すコマ
  march: { up: 32, gap: 24, n: 4, v: 6.5, rec: 40, reach: 0.6, dmg: 20, push: 2.6, life: 58, dmg2: 19 }, saber: { up: 40, on: 12, gap: 36, rec: 42, reach: 2.4, dmg: 38, push: 4.5 },
  cork: { up: 38, gap: 20, n: 3, rec: 46, v: 13, life: 70, r: 0.45, dmg: 25, push: 2.4 }, rush: { up: 36, on: 46, rec: 48, v: 10.5, reach: 0.35, ang: 75, dmg: 36, push: 4.5 } };
BOSS[15] = { id: 15, ai: 'piano', down: 1.5, body: 0.4, key: 'bo_piano', name: '夜鳴きピアノ', area: 5, fx: 'fx_note', hp: 5400, r: 1.45, spd: 2.1, turn: 24, wait: [28, 54], parts: [500, 500, 440, 0], pn: ['右のしょく台', '左のしょく台', 'メトロノーム', ''], prize: 58,
  song: { up: 34, gap: 24, n: 5, fall: 52, w: 1, dmg: 32, push: 3, rec: 34, open: 230 }, // 曲：光った鍵盤（はば2m）から、音波が出る。w=はばの半分
  lid: { up: 34, rec: 42, reach: 2.5, ang: 68, dmg: 36, push: 4.5 }, pedal: { up: 34, gap: 30, n: 2, rec: 42, life: 66, dmg: 20, push: 2.4 },
  notes: { up: 32, gap: 22, n: 3, rec: 44, v: 11, life: 80, r: 0.4, dmg: 22, push: 1.8 }, slide: { up: 34, on: 44, rec: 46, v: 11, reach: 0.35, ang: 75, dmg: 36, push: 4.5 } };
BOSS[16] = { id: 16, ai: 'musha', down: 1.8, body: 0.42, key: 'bo_musha', name: 'からくり武者', area: 6, fx: 'fx_ya', hp: 4300, r: 1.35, spd: 2.2, turn: 17, wait: [28, 54], parts: [500, 480, 440, 0], pn: ['刀の腕', '弓の腕', 'かぶと', ''], prize: 70,
  wall: { hp: 380, n: 4, ang: 82, stop: 300, mend: 60 }, // 前に立てた畳：hp=4枚の合計 ang=ふせぐ向き（左右の角度） stop=4枚ともこわれて止まるコマ mend=立て直すコマ
  sweep: { up: 40, on: 6, rec: 46, reach: 2.6, ang: 110, dmg: 40, push: 4.5 }, bow: { up: 36, gap: 20, n: 3, rec: 44, v: 17, life: 56, r: 0.34, dmg: 27, push: 1.8 },
  flip: { up: 36, n: 5, step: 1.9, fall: 26, gap: 9, w: 0.95, rec: 64, dmg: 32, push: 3 }, // 床の畳が、手前から順番にはね上がる。w=畳のはばの半分
  leap: { up: 34, air: 32, far: 9, rec: 56, reach: 1.7, dmg: 41, push: 4.5, life: 58, dmg2: 20 }, spin: { up: 44, on: 96, every: 24, v: 4.2, turn: 22, reach: 1.9, dmg: 26, push: 3, open: 130 } };
BOSS[17] = { id: 17, ai: 'merry', down: 1.9, body: 0.42, key: 'bo_merry', name: '暴走メリーゴーランド', area: 7, fx: 'fx_uma', hp: 3700, r: 3, r0: 0.95, spd: 1.9, turn: 24, wait: [28, 54], parts: [0, 0, 440, 460], pn: ['', '', '屋根の王かん', '床下のモーター'], prize: 84,
  wall: { hp: 420, n: 4, ang: 181, stop: 330, mend: 84 }, // 木馬4頭：hp=4頭の合計。どこから打っても、先に木馬に当たる stop=4頭ともこわれて止まるコマ mend=発車のベルから、また回りだすまで  r=回っている時の大きさ r0=止まっている時の、まん中の柱の太さ（台に乗りこめる）
  touch: { every: 26, reach: 0.12, dmg: 13, push: 3 }, whirl: { up: 38, on: 112, every: 32, rec: 44, v: 5, turn: 13, reach: 0.3, dmg: 26, push: 3.4 },
  horse: { up: 34, gap: 20, rec: 44, v: 12, life: 84, r: 0.62, dmg: 22, push: 2.4 }, // 残っている木馬の数だけ飛んでくる
  music: { up: 34, gap: 32, n: 2, rec: 42, life: 72, dmg: 16, push: 2 },
  bulb: { up: 32, gap: 11, n: 5, rec: 44, fall: 48, r: 1.15, dmg: 22, push: 1.8 }, flee: { up: 44, gap: 10, n: 11, step: 47, v: 9.5, life: 96, dmg: 20, push: 2.4, open: 150 } };
BOSS[18] = { id: 18, ai: 'sat', down: 1.8, body: 0.42, key: 'bo_sat', name: '迷子の人工衛星', area: 8, fx: 'fx_bolt', hp: 5200, r: 1.5, spd: 2.3, turn: 22, wait: [14, 32], parts: [460, 460, 420, 0], pn: ['右のパネル', '左のパネル', 'アンテナ', ''], prize: 100,
  hover: { y: 3.3, n: 3, far: 0.4, stop: 300, rise: 70 }, // y=ういている高さ(m) n=宇宙ゴミを何回当てると落ちるか far=ういている間に、ほかの攻撃が効く割合 stop=落ちて止まるコマ rise=また浮き上がるまで
  junk: { up: 34, gap: 18, n: 3, rec: 46, fall: 52, r: 1.3, dmg: 40, push: 2, life: 7, v: 17, back: 90, k: 0.9 }, // 宇宙ゴミ：落ちた後、life秒のこる。なぐると飛んでいって、back＋なぐった強さxk のダメージ
  ray: { up: 58, lock: 26, rec: 46, l: 7, w: 1.2, dmg: 66, push: 3.4 }, // パネルにためた光を、まっすぐ撃つ。lock=床に線が出てから撃つまで l=長さの半分 w=はばの半分（パネルが1枚こわれるごとに、細くなる）
  wave: { up: 34, gap: 26, n: 3, rec: 42, life: 72, dmg: 28, push: 2, jam: 70 }, // アンテナの電波の輪。当たると、少しの間、技が使えない
  bolt: { up: 30, gap: 7, n: 9, rec: 40, fall: 46, r: 0.95, dmg: 34, push: 1.4 },
  dive: { up: 44, air: 46, high: 5, r: 2.4, dmg: 66, push: 5, open: 150, life: 58, dmg2: 28 } }; // 燃えながら突っこむ（後半だけ）。その後、open コマ止まる
BOSS[19] = { id: 19, ai: 'tako', down: 2.8, grow: 1.25, body: 0.42, key: 'bo_tako', name: 'タコ足配線', area: 9, fx: 'fx_hibana', hp: 4200, r: 1.5, spd: 1.3, turn: 26, wait: [28, 54], parts: [470, 470, 430, 0], pn: ['右の太い足', '左の太い足', 'スイッチ', ''], prize: 116,
  // grow=1人ふえるごとに、体力が何倍ふえるか（書かなければ BOSS_HP）
  plug: { n: 8, R: 9, hp: 34, sag: 63, back: 255, far: 0.35, stop: 300, mend: 76 }, // コンセント：n=コードの数 R=まん中からの長さ hp=1本ぬくのに要る強さ sag=1本ぬくたびに、電気が逆流して へる体力 back=ぬいてから、またささるまで（8コマに1つ。255まで） far=8本ささっている時に、本体に効く割合 stop=全部ぬけて止まるコマ mend=さし直すコマ
  whip: { up: 58, lock: 38, gap: 17, n: 3, rec: 42, l: 4.6, w: 0.7, dmg: 36, push: 3.4 }, // 足のムチ：床に帯が出て、まっすぐ たたきつける。ささっているコードが半分になると、1本へる
  spark: { up: 36, gap: 8, rec: 46, v: 8.5, life: 110, r: 0.42, dmg: 20, push: 1.6 }, // ささっているコンセントの数だけ、電気の玉が、ねらった相手へ飛ぶ
  spin: { up: 40, on: 62, every: 21, rec: 44, reach: 2.4, dmg: 30, push: 4 }, wave: { up: 34, gap: 28, n: 2, rec: 42, life: 78, dmg: 22, push: 2.2 },
  pool: { up: 34, gap: 9, n: 6, rec: 42, fall: 58, r: 1.5, dmg: 30, push: 1.4, time: 210, hot: 5 } }; // 後半だけ：床に水たまりができて、電気が流れる。time=残るコマ hot=ふんでいる間のダメージ
BOSS[11].hint = '「吸いこみ」にたえると、扉が開いて弱点が出る！';
BOSS[12].hint = '鉄球を柱にぶつけさせると、親方がのびる！';
BOSS[13].hint = '3回つづけて走ったあとは、つかれている。落とした部品は拾って使える！';
BOSS[14].hint = '動くほど、背中のネジがゆるむ。切れると5秒止まる！ 背中をねらおう！';
BOSS[15].hint = '光った鍵盤から音波が出る！ ひき終わると、ふたが開いて弱点が出る！';
BOSS[16].hint = '前は畳でふせがれる！ 横や後ろへ回るか、畳を4枚ともこわそう！';
BOSS[17].hint = '木馬を4頭ともこわすと、回転が止まる！ 台に乗りこんで、まん中の柱をたたこう！';
BOSS[18].hint = '高くて とどかない！ 落ちてきた宇宙ゴミをなぐって、衛星にぶつけよう！';
BOSS[19].hint = 'コンセントから、コードを8本ともぬこう！ 電気が止まって、5秒のびる！';
export const bossOf = (a) => BOSS.find((q) => q && q.area === a);
// 設計図（ボスをはじめて倒すと1枚もらえる。10枚で「天下一のロボ」の絵が完成する）
// name=ロボのどこ  d=線の絵（たて520 よこ400）  say=書いてある言葉  note=読んだ時の気持ち
export const PLAN = [
  null,
  { name: 'むね', d: 'M140 190h120v130H140z M140 236h120 M152 200v26 M152 248v44', say: 'むねには、いちばん古い冷蔵庫を使う。\nみんなのごはんを、ずっと守ってきたから。', note: 'だれかの手書きの文字だ。\n「天下一のロボ」……？' },
  { name: '右うで', d: 'M134 198L70 250l9 13 61-47z M124 212l-13 6-1 13-14 2-3 13 M66 256h16v52H66z M74 308v10 M74 318a14 14 0 1 1-14 14', say: '右うでは、あのクレーン。\nこの島の家は、ぜんぶ こいつが建てた。', note: '冷蔵庫も、クレーンも……。\n捨てられたんじゃなくて、だれかが集めていた？' },
  { name: '足', d: 'M150 328h40l-6 116h-28z M210 328h40l-6 116h-28z M160 346c8 24 8 56 2 88 M179 346c-6 24-6 56-2 88 M220 346c8 24 8 56 2 88 M239 346c-6 24-6 56-2 88', say: '足は、理科室のあいつ。\nだれよりも速く、かけつけられるように。', note: 'わかってきた。島のガラクタはぜんぶ、\n「天下一のロボ」の材料だったんだ。\nじゃあ、きみのそのコアは……？' },
  { name: '頭', d: 'M160 108a40 40 0 0 1 80 0v34a12 12 0 0 1-12 12h-56a12 12 0 0 1-12-12z M175 118a9 9 0 1 0 18 0a9 9 0 1 0-18 0 M207 118a9 9 0 1 0 18 0a9 9 0 1 0-18 0 M184 142h32', say: '頭は、ゼンマイの大将軍。\nだれよりも たくさん、遊んでもらった やつだから。', note: '「遊んでもらった」……？\nよく見ると、線がガタガタで、字も大きい。\nこれを書いたのは、もしかして、子ども……？' },
  { name: '左うで', d: 'M266 198l64 52-9 13-61-47z M318 256h16v34l18 38h-52l18-38z', say: '左うでは、ラッパにする。\nまいごになっても、音で見つけられるように。', note: 'うらに、小さな字で書いてある。\n「いっしょに つくろうね」\n……ひとりで書いた設計図じゃ、ないんだ。' },
  { name: '背中', d: 'M150 184V60h-46v72h46 M250 184V60h46v72h-46', say: '背中は、からくり武者の畳。\nころんでも、いたくないように。', note: 'うらに、きれいな大人の字で書いてある。\n「つかれたら、ここで ひと休み」\n……いっしょに書いていたのは、大人の人だ。' },
  { name: 'かた', d: 'M112 196a22 22 0 1 0 44 0a22 22 0 1 0-44 0 M134 174v44 M112 196h44 M244 196a22 22 0 1 0 44 0a22 22 0 1 0-44 0 M266 174v44 M244 196h44', say: 'かたは、メリーゴーランド。\nいつでも、かたぐるまが できるように。', note: 'うらに、くしゃくしゃの きっぷが はってある。\n「おとな 1まい・こども 1まい」\n……ふたりで、ここへ来たんだ。' },
  { name: 'コア', d: 'M200 262l8 18 20 2-15 13 5 20-18-11-18 11 5-20-15-13 20-2z', say: 'コアは、星から おちてきた やつ。\nどんなに とおくても、帰ってこられるように。', note: 'この形……きみの むねのコアと、おなじだ！\nうらに、小さな字で書いてある。\n「とおくに いっても、みつけてね」' },
  { name: 'くつ', d: 'M146 450h46v30h-60c0-17 4-23 14-30z M208 450h46c10 7 14 13 14 30h-60z', say: 'くつは、長ぐつ。\n水たまりも、海も、あるいて行けるように。', note: 'うらに、潮でにじんだ字で書いてある。\n「むかえに いくね」\n……8枚目の「みつけてね」の、へんじだ。' },
  { name: 'かぶと', d: 'M150 94h100c0-44-24-56-50-56s-50 12-50 56z M186 38h28 M200 38V22', say: '', note: '' },
];
export const BOSS_FLOOR = { r: 14, spawn: 9, steps: [] }, BOSS_HP = 0.7, BOSS_PART = 0.5;
export const BOSS_MUL = { part: 0.85, bare: 1.8, hurt: 1.2 }; // ボスの本体へのダメージ＝その攻撃 x 胴体のかたさ(body) x（部位の上から／こわれた部位の所） x（ひるんだ時 か チャンスの間 down）

// ---------- 対戦の決まり ----------
export const B = {
  coreW: 20, // コアの重さ
  bodyHP: 1200,
  gachiHP: 1.3, // ガチンコ戦だけの本体HP倍率（技が強い分、試合が早く終わりすぎないように）
  growAtk: 0.7, growPart: 0.7, growBody: 0.7, // 強化の伸びが、攻撃・パーツHP・本体HPに効く割合
  speed: 6, // 移動 秒速(m)
  spdMin: 0.6, spdMax: 1.25, // 重さによる速さの倍率
  knockMax: 2.5, // 吹き飛びの倍率の上限
  knockKeep: 0.88, // 1コマごとに残る吹き飛びの勢い（約0.5秒で止まる）
  noLegs: 0.45, // 足が無い時の速さ
  accel: 60, // 動き出しの速さ(m/s^2)
  air: 0.25, // 空中での移動の効き
  gravity: 25,
  radius: 0.5, // 体の半径(m)
  partToBody: 0.5, // パーツに当たった時の本体ダメージ
  bareToBody: 1.2, // 部位が無い所に当たった時の本体ダメージ
  dropDist: 2.5, dropWait: 60, // パーツが落ちる距離と、拾えるまでのコマ
  pickR: 1.15, // 近づくだけで付く距離
  reHP: 0.5, // 付け直したパーツのHP
  stun: 12, stunBig: 24, bigPush: 2.0,
  chainN: 4, chainDrill: 7, chainWin: 90, inv: 45,
  gaugeSec: 3, gaugeHit: 4, gaugeTake: 3,
  setMul: 1.05, setNeed: 3, // 同じエリア3つで攻撃5%
  fences: 24, fenceHP: 200, fenceDmg: 60, fenceDown: 40, fenceH: 1.25,
  warn: 3, // 床が崩れる前に光る秒数
  fall: 3, // 何m落ちたら負けか
  time: 120, sudden: 3, suddenDiff: 0.01,
  guardBreak: 42, // 盾が壊れた時に動けないコマ
  lockRange: 8, // 自動で向く距離
  pick: 15, // 相棒戦の拾う時間(秒)
  slowMul: 0.7, // 粉や冷気でおそくなる倍率
  back: 120, // 後ろ何度から当てたら背中か
  twist: [0.11, 0.5, 0.9, 60, 20], // 扇風機+7のたつまき：ダメージ（もとの技に対する割合）、押す長さ(m)、大きさ(m)、残るコマ、何コマごとに当たるか
};

// 人数ごとの床。[秒, 残る半径]
export const FLOORS = [
  { max: 2, r: 9, steps: [[60, 7.5], [80, 6], [100, 4.5]], spawn: 5 },
  { max: 4, r: 12, steps: [[60, 10], [80, 8], [100, 6]], spawn: 7.5 },
  { max: 10, r: 17, steps: [[55, 14], [70, 11], [85, 8], [100, 6]], spawn: 11.5 },
];
export const floorFor = (n) => FLOORS.find((x) => n <= x.max) || FLOORS[2];

// 舞台の仕掛け（弱めにして、腕前で勝てるようにする）。cut=せまいボタンで2行にする時の、名前の切れ目
export const STAGES = [
  { id: 0, key: 'kaden', name: 'コンベア工場', cut: 4, note: '床が動く', belt: 0.9, beltW: 2.6 },
  { id: 1, key: 'kouji', name: '鉄骨やぐら', cut: 2, note: '床が揺れる', sway: 0.7, swayT: 6 },
  { id: 2, key: 'gakkou', name: '夜のろうか', cut: 2, note: '床がすべる', slip: 0.45, slide: 0.888 },
  { id: 3, key: 'omocha', name: 'オルゴールの台', cut: 6, note: '床がゆっくり回る', turn: 1 }, // turn=床の端の速さ 秒速(m)
  { id: 4, key: 'gakki', name: '木琴の広場', cut: 3, note: '光った板がはねる', xylo: 80, hop: 4.6 }, // xylo=何コマごとに1枚鳴るか hop=はねる速さ 秒速(m)
  { id: 5, key: 'wafuu', name: '風鈴の庭', cut: 3, note: '時々、横風がふく', wind: 2.4, windT: 480, warn: 84, on: 108 }, // wind=風の速さ 秒速(m) windT=何コマごとに吹くか warn=風鈴が鳴ってから吹くまで on=吹いているコマ
  { id: 6, key: 'yuuenchi', name: 'コースター横丁', cut: 5, note: '時々、コースターが通る', coast: 3.2, coastT: 600, warn: 108 }, // coast=はね飛ばす長さ(m) coastT=何コマごとに通るか warn=ベルが鳴ってから来るまで
  { id: 7, key: 'uchuu', name: '無重力デッキ', cut: 3, note: '時々、重力がへる', grav: 0.45, gravT: 780, warn: 90, on: 270, far: 1.35 }, // grav=へった時の重力の割合 gravT=何コマごとか warn=お知らせから on=へっているコマ far=飛ばされる長さの倍率
  { id: 8, key: 'umi', name: '沈没船の甲板', cut: 4, note: '時々、うず潮に回される', uzu: 3.4, pull: 1.5, uzuT: 720, warn: 90, on: 210 }, // uzu=回される速さ 秒速(m) pull=まん中へ引きよせる速さ uzuT=何コマごとか warn=お知らせから on=回っているコマ
];
export const stageTag = (s) => `<span class="nb">${s.name.slice(0, s.cut)}<wbr>${s.name.slice(s.cut)}</span>`;

// ---------- 総合力と階級 ----------
export const growOf = (id, plus) => (PARTS[id] && PARTS[id].area ? RARITY[PARTS[id].rar].grow * plus : 0);
export function powerOf(parts) { // parts = [[番号, 強化値] x6]
  let s = 0;
  for (const q of parts) if (q && q[0]) s += growOf(q[0], q[1] || 0);
  return 100 + (s / 6) * 100;
}
export const CLASSES = [
  { key: 'light', name: '軽量級', max: 112 },
  { key: 'mid', name: '中量級', max: 125 },
  { key: 'heavy', name: '重量級', max: Infinity },
];
export const classOf = (pow) => { const p = Math.round(pow); return p <= 112 ? 0 : p <= 125 ? 1 : 2; };

// ============================================================
//  お金と確率
// ============================================================
export const PLUS_MAX = 30;
export const UP_RATE = [1, 1, 1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1]; // いまの強化値から次へ上がる確率
export const upRate = (plus) => (plus < UP_RATE.length ? UP_RATE[plus] : 0.05);
const SELL = [30, 45, 65, 100, 150, 220, 330, 500, 900, 2000, 6000]; // 普通パーツの売値。+11からは1つごとに3倍
export const sellBase = (plus) => (plus < SELL.length ? SELL[plus] : 6000 * 3 ** (plus - 10));
export const sellOf = (id, plus) => sellBase(plus) * RARITY[PARTS[id].rar].sell;
export const upCost = (id) => RARITY[PARTS[id].rar].cost;
export const COST = { ap: 20, ga: 500 }; // 鑑定1個、ガチャ1回
export const PITY = 30; // ガチャは30回以内に激レア以上
export const NEJI = { win: 150, lose: 60, rank: [200, 170, 150, 130, 115, 100, 90, 80, 70, 60], cpu: 0.5, boss1: 1000, boss2: 200, login: 200, idle: 5, idleMax: 100 };
export const nejiFight = (rank, n, win, cpu) => Math.round((n > 2 ? NEJI.rank[Math.min(9, Math.round(((rank - 1) / (n - 1)) * 9))] : win ? NEJI.win : NEJI.lose) * (cpu ? NEJI.cpu : 1));
export const INV_MAX = 200, JUNK_MAX = 5;

// ---- 当たり外れ（データベースのルールでも同じ計算をして、合わない結果を拒否する） ----
export const luck = (t, k) => ((t % 100000) * 7919 + k * 1013) % 10000;
export const pickNo = (t, c) => (((t - (t % 1000)) / 1000) * 31 + (t % 1000) * 17) % c;
const RATE_AP = [[3, 0, 50], [2, 50, 400], [1, 400, 2000], [0, 2000, 10000]], RATE_GA = [[3, 0, 50], [2, 50, 500], [1, 500, 4000], [0, 4000, 10000]];
export const RATE_TEXT = { ap: ['80%', '16%', '3.5%', '0.5%'], ga: ['60%', '35%', '4.5%', '0.5%'] };
// ---- 確率の表の版 ----
// エリアを足して公開しても、データベースの中の表は、管理者が［入れ直す］を押すまで前のまま。その間は useTable で前の表に合わせて、前の候補だけで計算する
//（表と合わない結果を書くと、守りのルールに断られて、ガチャや鑑定が止まってしまう）。足したエリアの門は、表が新しくなったら開く
export const TABLE_V = 7; // エリアやパーツを足して公開するたびに1ふやす。前の公開は6
let table = TABLE_V;
export const openAreas = (v = table) => AREAS.filter((a) => a && a.open && (a.v || 1) <= v).map((a) => a.id); // 開いているエリアの番号
const areaParts = (a, r, v) => PART_LIST.filter((p) => p.area === a && p.rar === r && !p.sp.boss && (p.sp.tv || 1) <= v).map((p) => p.id);
// 候補の表。w=種類 a=エリア k=計算に使う数 lo〜hi=当たりの範囲 y=ガチャの天井(0=数え直す 1=数える 2=天井) first=はじめての1回だけ
export function drawGroups(v = table) {
  const fromOpen = (r) => openAreas(v).flatMap((a) => areaParts(a, r, v)), G = {}, add = (key, o, ids) => { if (ids.length) G[key] = { ...o, c: ids.length, ids }; };
  for (const a of openAreas(v)) {
    for (const [r, lo, hi] of RATE_AP) add(`a${a}r${r}`, { w: 'ap', a: String(a), k: 100 + a, lo, hi }, areaParts(a, r, v));
    add(`a${a}f`, { w: 'ap', a: String(a), k: 100 + a, lo: 0, hi: 0, first: 'ap1' }, areaParts(a, 1, v)); // はじめての鑑定はレア
    add(`b${a}`, { w: 'bo', a: String(a), k: 130 + a, lo: 0, hi: 1000 }, PART_LIST.filter((p) => p.area === a && p.sp.boss).map((p) => p.id));
  }
  const hen = (r) => areaParts(AREA_HEN, r, v), rare = [], h = hen(1), ar = fromOpen(1);
  for (let i = 0; i < Math.max(h.length * 4, ar.length); i++) { if (i < h.length * 4) rare.push(h[i % h.length]); if (i < ar.length) rare.push(ar[i]); } // 変なパーツは4枠、エリアのパーツは1枠ずつ
  const sr = [...hen(2), ...fromOpen(2)], ur = [...hen(3), ...fromOpen(3)], list = { 0: hen(0), 1: rare, 2: sr, 3: ur };
  for (const [r, lo, hi] of RATE_GA) add(`g${r}`, { w: 'ga', k: 120, lo, hi, y: r >= 2 ? 0 : 1 }, list[r]);
  add('gp', { w: 'ga', k: 120, lo: 500, hi: 10000, y: 2 }, sr); // 天井
  add('gf', { w: 'ga', k: 120, lo: 0, hi: 0, y: 0, first: 'ga1' }, hen(0).filter((id) => !PARTS[id].sp.mirror)); // はじめてのガチャは変なパーツ（左右が逆になる靴は、案内の途中で迷うので出さない）
  return G;
}
export let DRAWS = drawGroups();
export const useTable = (v) => { table = Math.min(TABLE_V, Math.max(1, v | 0)); DRAWS = drawGroups(); }; // データベースの表の版に合わせる
// 書き込まれた時刻 t から、出る物を決める。first=はじめて、pity=激レア以上が出ていない回数
export function drawResult(w, a, t, pity = 0, first = false) {
  for (const key in DRAWS) {
    const g = DRAWS[key]; if (g.w !== w || (g.a && g.a !== String(a))) continue;
    if (first ? !g.first : g.first) continue;
    if (!first) { const f = luck(t, g.k); if (f < g.lo || f >= g.hi) continue; if (w === 'ga' && ((g.y === 1 && pity >= PITY - 1) || (g.y === 2 && pity < PITY - 1))) continue; }
    const m = pickNo(t, g.c); return { g: key, m: String(m), id: g.ids[m], pity: w === 'ga' ? (g.y === 1 ? pity + 1 : 0) : pity };
  }
  return null; // ボスの2回目からは、出ないこともある
}
// データベースに入れる「確率と候補の表」（管理者画面から入れる）
export function buildMaster() {
  const G = drawGroups(TABLE_V), m = { v: TABLE_V, p: {}, up: {}, se: {}, dr: {}, co: { ...COST }, ar: {} };
  for (const p of PART_LIST) m.p['' + p.id] = { r: p.rar, c: RARITY[p.rar].cost, s: RARITY[p.rar].sell, b: RARITY[p.rar].breaks, k: p.area !== AREA_HEN && p.rar <= 1 && !p.sp.boss };
  for (let i = 0; i <= PLUS_MAX; i++) { if (i < PLUS_MAX) m.up['' + i] = { n: i, r: Math.round(upRate(i) * 10000) }; m.se['' + i] = { n: i, v: sellBase(i) }; }
  for (const a of openAreas(TABLE_V)) m.ar['' + a] = a;
  for (const k in G) { const { ids, ...o } = G[k]; m.dr[k] = { ...o, l: {} }; ids.forEach((id, i) => { m.dr[k].l['' + i] = { n: i, i: '' + id }; }); }
  return m;
}
// 日と週（日本時間。週は月曜0時から）
export const dayOf = (t) => Math.floor((t + 32400000) / 86400000), weekOf = (t) => Math.floor((t - 313200000) / 604800000), weekStart = (w) => w * 604800000 + 313200000;
// ランク戦：勝った時にもらえる点（相手との点差で変わる。勝ち負け合わせて32点）
export const rankGain = (me, op) => { const d = op - me, v = 16 + (d - (d % 25)) / 25; return v < 2 ? 2 : v > 30 ? 30 : v; };

// ---------- 称号（10種類） ----------
export const TITLES = [
  { id: 'new', name: '新入り', how: '島に着いた', ok: () => true },
  { id: 'rice', name: '炊飯器使い', how: '黄金の炊飯器を持つ', ok: (q) => q.has(17) },
  { id: 'plus10', name: '+10の勇者', how: '+10を成功させる', ok: (q) => q.best >= 10 },
  { id: 'brave', name: '命知らず', how: '墓に5個入れる', ok: (q) => q.st.gv >= 5 },
  { id: 'breaker', name: '壊し屋', how: '対戦で部位を100個外す', ok: (q) => q.st.br >= 100 },
  { id: 'cardboard', name: '段ボール魂', how: '相棒戦で30回勝つ', ok: (q) => (q.st.bw || 0) + (q.st.bc || 0) >= 30 },
  { id: 'junk', name: '目利き', how: '50回鑑定する', ok: (q) => q.st.ap >= 50 },
  { id: 'gacha', name: '粗大ゴミ王', how: 'ガチャを50回引く', ok: (q) => q.st.ga >= 50 },
  { id: 'boss', name: 'ボスハンター', how: 'ボスを3体倒す', ok: (q) => q.pg.b1 && q.pg.b2 && q.pg.b3 },
  { id: 'legend', name: '伝説コレクター', how: '伝説を3種類持つ', ok: (q) => q.legends >= 3 },
];

// ---------- 使えない言葉 ----------
export const kana = (s) => s.normalize('NFKC').toLowerCase().replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
export const nameKey = (s) => kana(s).replace(/\s+/g, ''); // 全角半角・大文字小文字・ひらがなカタカナのちがいは同じ名前。★ログインの計算にも使うので、公開した後は kana も nameKey も変えない（変えると、みんなが入れなくなる）
const NG = ['死ね', '氏ね', 'タヒね', '殺す', '殺し', 'ぶっころ', 'ころす', '自殺', '消えろ', 'きちがい', '気違い', '基地外', 'がいじ', 'ちょうせんじん', 'ちんこ', 'ちんぽ', 'まんこ', 'おまんこ', 'せっくす', 'れいぷ', 'おなにー', 'えっち', 'えろい', 'ちくび', 'ふぇら', '売春', '援交', '麻薬', '覚醒剤', 'fuck', 'shit', 'bitch', 'nigger', 'nigga', 'asshole', 'pussy', 'penis', 'vagina', 'porn', 'sex', 'cunt', 'dick', 'whore', 'slut', 'faggot', 'retard', 'nazi', 'hitler', 'ひとらー'];
export function badWord(t) { const s = kana(t).replace(/[\s.,・。、!！?？_\-ー~〜*＊]/g, ''); return NG.some((w) => s.includes(kana(w).replace(/ー/g, ''))) || /^(おまえ|お前|きみ|君|みんな|はやく|早く)?(しね|4ね)(よ|や|ば)?$/.test(s); }
export function badChat(t) { // 送れない時は、その理由
  const n = t.normalize('NFKC'); if (badWord(n)) return 'その言葉は使えません';
  if (/(\d[\s\-()（）.]*){9,}/.test(n) || /[〇一二三四五六七八九零]{9,}/.test(n)) return '電話番号のような数字は送れません';
  if (/@|アットマーク|あっとまーく/.test(n)) return 'メールアドレスは送れません';
  if (/https?:|:\/\/|www\.|\.(com|net|org|jp|io|gg|me|tv|xyz|info|app|dev|link|site)(\W|$)/i.test(n)) return 'URLは送れません';
  if (/(line|ライン|らいん|インスタ|insta|discord|ディスコ|tiktok|twitter)\s*(の)?\s*(id|アイディー|あいでぃー|交換)/i.test(n)) return '連絡先は送れません';
  return '';
}
