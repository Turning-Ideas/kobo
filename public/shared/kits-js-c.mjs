// kits-js-c.mjs : 部品・動きのテンプレート K3(設計書 4-2 の表の 9・10)。名簿 kits.mjs の KIT_ROWS に足す行。
// 9 数が増える / 10 1 字ずつ出る。JS は public/shared/motion.js(合計 4,096 バイト以下)。元の HTML は見ていない(地図の説明から書いた)。
// 注意: このファイルを先に読み込まない(kits.mjs から読む。kits-css-a/b と同じ)。
//
// 決まり:
//  - 2 つとも model の「見た目」(STYLE_NAMES)の名前。文字(text)だけ。値は PC の見た目に書く。
//  - HTML には最初から、終わりの形が全部書いてある(JS が動かない時・動きを減らす設定の時・編集の窓は、そのまま全部見える)。
//    数が増える : 前の字 + <span data-count="終わりの数" data-ms="時間">終わりの数</span> + 後ろの字(その文字の「字」の代わりにこれが出る)。
//    1 字ずつ   : <span data-type="1 字の ms">その文字の字</span>。JS が見えた時に、字を 1 字ずつの <span> に分けて出す。
//                 全部の字は最初から HTML の中にあるので、読み上げには全部の字が 1 回だけ伝わる(aria-label も見えない写しも使わない)。
//  - 値は data- 属性に整数だけ。style= を使わない。JS は class と textContent だけ(innerHTML なし)。
//  - 字の値(前・後)は escapeHtml 済みで本文に入る(属性には入らない)。
//  - 本文(v, body) を持つ行は、描く部品が「文字の中身」を作りかえ、書き出しに motion.js を足す。
import { defineKit } from './kits.mjs';

const has = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const pcBlock = (el) => (el && typeof el === 'object' && has(el.見た目, 'pc') && el.見た目.pc && typeof el.見た目.pc === 'object' ? el.見た目.pc : null);
const textBlock = (el, key) => {
  const b = pcBlock(el);
  return b && el.種類 === 'text' && has(b, key) ? b : null;
};
const TYPE_MS = { ゆっくり: 120, ふつう: 60, 速い: 30 };

// ---------- 9 数が増える ----------
const countUp = defineKit({
  id: 'kitCountUp',
  クラス: 'k-count',
  区分: '動き',
  型: '数が増える',
  項目: [
    { 名前: '終わりの数', 型: '整数', 範囲: [0, 99999999], 既定: 0 },
    { 名前: '時間', 型: '整数', 範囲: [300, 10000], 既定: 2000 },
    { 名前: '前', 型: '字', 字数: 6, 既定: '' },
    { 名前: '後', 型: '字', 字数: 6, 既定: '' },
  ],
  当てる(el) {
    const b = textBlock(el, '数が増える');
    if (!b) return null;
    return { 終わりの数: b.数が増える, 時間: b.数の時間, 前: b.数の前, 後: b.数の後 };
  },
  本文(v) {
    return `${v.前}<span data-count="${v.終わりの数}" data-ms="${v.時間}">${v.終わりの数}</span>${v.後}`;
  },
  css(v, c) {
    return [`${c} [data-count]{font-variant-numeric:tabular-nums}`];
  },
  html: null,
  js: null, // motion.js が動かす(kits/ の別ファイルは要らない)
});

// ---------- 10 1 字ずつ出る ----------
const typing = defineKit({
  id: 'kitTyping',
  クラス: 'k-typing',
  区分: '動き',
  型: '1字ずつ出る',
  項目: [
    { 名前: '速さ', 型: '選ぶ', 選べる物: ['ゆっくり', 'ふつう', '速い'], 既定: 'ふつう' },
  ],
  当てる(el) {
    const b = textBlock(el, '1字ずつ出る');
    if (!b || has(b, '数が増える')) return null; // 数が増えるを使っている文字には、当てない
    return { 速さ: b['1字ずつ出る'] };
  },
  本文(v, body) {
    return `<span data-type="${TYPE_MS[v.速さ]}">${body}</span>`;
  },
  css(v, c) {
    return [`${c} .k3-h{opacity:0}`]; // 出す前の字(JS が付ける)。場所は空けたまま、見えないだけ
  },
  減らす(v, c) {
    return [`${c} .k3-h{opacity:1}`]; // 動きを減らす設定では、全部見える(JS も動かない)
  },
  html: null,
  js: null,
});

export const KITS_C = Object.freeze([countUp, typing]);
