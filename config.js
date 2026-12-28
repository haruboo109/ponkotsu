// ============================================================
//  設定（ここだけ書きかえる）
//  Firebase のコンソール →「プロジェクトの設定」→「マイアプリ」に出る値を写す。
//  この値は公開されてもよい物です（守っているのは、データベースのルールの方）
// ============================================================
export const FIREBASE = {
  apiKey: 'AIzaSyApeXCBF0hiFpru1e9Zy34ndkvo2Aoj_oA',
  authDomain: 'ponkotsu-tenkaichi.firebaseapp.com',
  databaseURL: 'https://ponkotsu-tenkaichi-default-rtdb.asia-southeast1.firebasedatabase.app', // 例: https://（プロジェクト名）-default-rtdb.asia-southeast1.firebasedatabase.app
  projectId: 'ponkotsu-tenkaichi',
  appId: '1:248516874127:web:cbbbcf36820d7e4ab2c5fa',
};

// 中継サーバー（TURN）を足す場所。どうしても直接つながらない組み合わせを助けたい時だけ使う。
// 例: export const TURN = [{ urls: 'turn:example.com:3478', username: '名前', credential: '合言葉' }];
export const TURN = [];
