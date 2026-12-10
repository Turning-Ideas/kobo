// kits-js-d.mjs : 部品・動きのテンプレート K6(設計書 4-2 の表の 21〜25)。名簿 kits.mjs の KIT_ROWS に足す行。
// 21〜24 箱の見た目「背景の絵」の canvas の 4 種(kitCanvasA=粒・kitCanvasB=つなぐ点・kitCanvasC=波・kitSeason=季節の粒)。JS は 1 本 kits/bg-canvas.js
// 25 動き「見えたら紙吹雪」(kitConfetti)。JS は kits/confetti.js
// 元の HTML は見ていない(地図の説明から書いた)。
// 注意: このファイルを先に読み込まない(kits.mjs から読む。kits-parts-b と同じ)。
//
// 決まり(K1〜K5 と同じ):
//  - 5 行とも model の「見た目」(STYLE_NAMES)の名前。値は PC の見た目に書く。値は名簿の物だけ。色は #RRGGBB だけ。字の値は無い。
//    背景の絵の 4 種は、同じ名前「背景の絵」の 4 つの値(粒・つなぐ点・波・季節の粒)。1 つの箱には 1 つだけ。
//    K2 の「背景の動き」(CSS の 9 種)とは別の名前(K2 の行は書きかえない)。
//  - 背景の絵: 描く部品が、箱の中の先頭に <canvas class="k6-cv" aria-hidden="true"> の置き場を 1 つ出す(中身の字より後ろ。押すのを邪魔しない)。
//    値は data- 属性(k=種類・c=色・n=数・s=速さ 1〜3・f=季節の形)。描くのは kits/bg-canvas.js。
//    JS が無い時・canvas が使えない時は、箱の背景の色(色 1)がそのまま見える。動きを減らす設定は JS が見る(止まった 1 枚を 1 回だけ描く)。
//    編集の窓(canvas)では包まない(色の面)。
//  - 紙吹雪: 描く部品が、箱の中の先頭に見えない印 <span class="k6-cf" hidden …> を 1 つ出す。見えたら 1 回だけ、kits/confetti.js が全面の canvas に出し、終わったら取り除く。
//    動きを減らす設定では出さない。全面の canvas の見た目(押すのを邪魔しない)は、共通の決まり 1 回だけ。
import { defineKit } from './kits.mjs';

const has = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const pcBlock = (el) => (el && typeof el === 'object' && has(el.見た目, 'pc') && el.見た目.pc && typeof el.見た目.pc === 'object' ? el.見た目.pc : null);
const SPEED = ['ゆっくり', 'ふつう', '速い'];
const SPEED_N = { ゆっくり: 1, ふつう: 2, 速い: 3 };
const AMOUNT = ['少ない', 'ふつう', '多い'];
const AMOUNT_N = { 少ない: 1, ふつう: 2, 多い: 3 };
const SHAPE_KEY = { 桜: 'sakura', 雪: 'snow', 落ち葉: 'leaf' };

// ---------- 21〜24 背景の絵(4 種) ----------
function canvasKit({ id, クラス, 値, k, 色, 数, 季節 }) {
  const 項目 = [
    { 名前: '色2', 型: '色', 既定: 色 },
    { 名前: '数', 型: '整数', 範囲: [1, 80], 既定: 数 },
    { 名前: '速さ', 型: '選ぶ', 選べる物: SPEED, 既定: 'ふつう' },
  ];
  if (季節) 項目.push({ 名前: '形', 型: '選ぶ', 選べる物: ['桜', '雪', '落ち葉'], 既定: '桜' });
  return defineKit({
    id,
    クラス,
    区分: '動き',
    型: '背景の絵',
    項目,
    当てる(el) {
      const b = pcBlock(el);
      if (!b || el.種類 !== 'box' || b.背景の絵 !== 値) return null;
      return { 色2: b.背景絵の色2, 数: b.背景絵の数, 速さ: b.背景絵の速さ, 形: b.季節の形 };
    },
    // 箱の先頭に canvas の置き場を 1 つ。中身(子の HTML)はそのあとに続く
    包む(inner, v) {
      const f = 季節 ? ` data-f="${SHAPE_KEY[v.形]}"` : '';
      return `<canvas class="k6-cv" aria-hidden="true" data-k="${k}" data-c="${v.色2}" data-n="${v.数}" data-s="${SPEED_N[v.速さ]}"${f}></canvas>${inner}`;
    },
    css(v, c) {
      return [
        // 箱の中で、箱いっぱいに広げる。字(子)より後ろ・押すのを邪魔しない。contain:layout で、箱が置き場の基準になる(箱の位置の決まりは変えない)
        `${c}{contain:layout}`,
        `${c}>.k6-cv{position:absolute;left:0;top:0;width:100%;height:100%;z-index:-1;display:block;pointer-events:none}`,
      ];
    },
    html: null,
    js: 'bg-canvas',
  });
}
const canvasA = canvasKit({ id: 'kitCanvasA', クラス: 'k-canvas-a', 値: '粒', k: 'a', 色: '#6aa7ff', 数: 30 });
const canvasB = canvasKit({ id: 'kitCanvasB', クラス: 'k-canvas-b', 値: 'つなぐ点', k: 'b', 色: '#6aa7ff', 数: 40 });
const canvasC = canvasKit({ id: 'kitCanvasC', クラス: 'k-canvas-c', 値: '波', k: 'c', 色: '#6aa7ff', 数: 3 });
const season = canvasKit({ id: 'kitSeason', クラス: 'k-season', 値: '季節の粒', k: 's', 色: '#ffb7c5', 数: 25, 季節: true });

// ---------- 25 見えたら紙吹雪 ----------
const confetti = defineKit({
  id: 'kitConfetti',
  クラス: 'k-confetti',
  区分: '動き',
  型: '紙吹雪',
  項目: [
    { 名前: '色', 型: '色', 既定: '#e0457b' },
    { 名前: '量', 型: '選ぶ', 選べる物: AMOUNT, 既定: 'ふつう' },
  ],
  当てる(el) {
    const b = pcBlock(el);
    if (!b || el.種類 !== 'box' || !has(b, '紙吹雪')) return null;
    return { 色: b.紙吹雪の色, 量: b.紙吹雪の量 };
  },
  // 見えない印を先頭に 1 つ(hidden=画面にも読み上げにも出ない)。JS が、その箱が見えたら 1 回だけ出す
  包む(inner, v) {
    return `<span class="k6-cf" hidden data-c="${v.色}" data-q="${AMOUNT_N[v.量]}"></span>${inner}`;
  },
  css() {
    return [];
  },
  // 全面の canvas(JS が足し、終わったら取り除く)。押すのを邪魔しない
  共通css() {
    return ['.k6-cf-cv{position:fixed;left:0;top:0;width:100%;height:100%;z-index:2147483000;pointer-events:none}'];
  },
  html: null,
  js: 'confetti',
});

export const KITS_JS_D = Object.freeze([canvasA, canvasB, canvasC, season, confetti]);
