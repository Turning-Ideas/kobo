// 部品の名前の一覧(設計書 第 4 版 7-1・7-2)。app.js が、この順に 1 つずつ読み込む。
// 名前は /v4/ からの道(英小文字・数字・「-」・「.」だけ)。まだ無いファイルは、骨組みが飛ばす(エラーの記録を出さない)。
// 各単位は、自分のファイルを public/v4/ に置くだけでつながる。この一覧は毎回直さない。
// 部品のファイルは、`export function mount(studio)` を出す(つなぎ方は app.js の頭のコメント)。
export const PARTS = [
  'overlay.js',        // W6  親の層(選ぶ枠・つまみ)
  'move-flow.js',      // W7  並びの中で動かす
  'move-free.js',      // W8  自由に置く
  'resize.js',         // W9  大きさ
  'add-panel.js',      // W10 足す
  'tree.js',           // W11 レイヤー
  'props-place.js',    // W12 右の欄の位置
  'props-look.js',     // W13 右の欄の見た目
  'keys.js',           // W14 キーの近道
  'menu.js',           // W14 右クリックの品書き
  'text-edit.js',      // W15 その場で字を直す
  'pages.js',          // W16 ページの欄
  'checks.js',         // W16 気をつける事
  'assets-panel.js',   // W17 絵の欄
  'kits-panel.js',     // W19 テンプレートの欄
  'motion-panel.js',   // W19 右の欄の動き
  'box-fit.js',        // F4  はみ出したら箱を伸ばす見張り
  'workspace.js',      // 第 4 版 9 章 画面の外の作業スペース(パン・ズーム・置く・入れる・出す)
  'page-stack.js',     // ページを縦に並べる(設計書_ズームとページの並び.md。workspace.js の後)
  'wire.js',           // 第 4 版 10 章 ワイヤーフレームの表示と仕上げの切りかえ
  'crumbs.js',         // 第 4 版 11 章 パンくず(選んでいる物の道)
  'pv-panel.js',      // 書き戻し 2 の 2-4 プレビューの画面(上の帯の押す所・横に並べる・全画面)
  'start.js',          // W23 はじめの画面
];
export default PARTS;
