// kits-css-a.mjs : 部品・動きのテンプレート K1(設計書 4-2 の表の 1〜5)。名簿 kits.mjs の KIT_ROWS に足す行。
// 1 出てくる(今の 5 種+ぼかしから・回りながら+順番に出す)/ 2 スクロール(今の 3 種のまま)/ 3 さわると(カード)/
// 4 ボタンのさわり方 / 5 絵のさわり方。JS は増やさない(今の motion.js だけ)。
// 注意: このファイルを先に読み込まない(kits.mjs と、たがいに読み合う作り。kits.mjs から読む)。
//
// 決まり:
//  - 値は名簿の物だけ(kits.mjs の resolveValues が、外の値を既定に戻す)。色は #RRGGBB だけ。字の値は無い。
//  - 「さわると」系は、見た目の PC の値を読む(さわれない画面の分は、PC の値を引き継いで同じに出る)。
//  - 編集の窓(html[data-still])では、さわった時の変わりを出さない(`html:not([data-still]) …`)。窓の止める決まりに、!important は使わない。
//  - 「動きを減らす」設定: 動き(animation)と変わる時間(transition)を止める。出てくる系は最初から見える。
//  - 「裏返す」は、子がちょうど 2 つの箱だけ。それ以外の箱では、何も出さない(当てても出ない)。
import { defineKit } from './kits.mjs';

const has = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const pcBlock = (el) => (el && typeof el === 'object' && has(el.見た目, 'pc') && el.見た目.pc && typeof el.見た目.pc === 'object' ? el.見た目.pc : null);
const rgba = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;
const STILL = 'html:not([data-still])'; // 編集の窓の印が無い時だけ

// ---------- 1 出てくる ----------
const FROM = {
  ふわっと: '', 下から: 'transform:translateY(24px)', 左から: 'transform:translateX(-24px)', 右から: 'transform:translateX(24px)',
  大きくなる: 'transform:scale(.9)', ぼかしから: 'filter:blur(8px)', 回りながら: 'transform:rotate(-90deg) scale(.8)',
};
const NEW_IN = ['ぼかしから', '回りながら'];
const ORDER_MAX = 12; // 子の順番は、12 番めまで(それより後ろは、12 番めと同じ時に出る)
const kitReveal = defineKit({
  id: 'kitReveal',
  クラス: 'k-reveal',
  区分: '動き',
  型: '出てくる',
  項目: [
    { 名前: '種類', 型: '選ぶ', 選べる物: ['ふわっと', '下から', '左から', '右から', '大きくなる', 'ぼかしから', '回りながら'], 既定: 'ふわっと' },
    { 名前: '遅らせる', 型: '整数', 範囲: [0, 1000], 既定: 0 },
    { 名前: '時間', 型: '整数', 範囲: [200, 1500], 既定: 600 },
    { 名前: '順番', 型: '整数', 範囲: [0, 300], 既定: 0 },
  ],
  // 今の 5 種だけ(順番なし)は、今の描く部品と motion.js に任せる(ここでは何も足さない)
  当てる(el) {
    const m = el && typeof el === 'object' ? el.動き : null;
    if (!has(m, '出てくる') || !Object.prototype.hasOwnProperty.call(FROM, m.出てくる)) return null;
    const order = Number.isInteger(m.順番) && m.順番 > 0 && m.順番 <= 300 ? m.順番 : 0;
    if (!NEW_IN.includes(m.出てくる) && order === 0) return null;
    if (order > 0 && el.種類 !== 'box') return null; // 順番は、子を持つ箱だけ
    return { 種類: m.出てくる, 遅らせる: m.遅らせる, 時間: m.時間, 順番: order };
  },
  css(v, c) {
    const from = FROM[v.種類];
    const on = `html.m-on ${c}[data-in]`;
    const tr = (d) => `transition:opacity var(--mt,600ms) ease ${d},transform var(--mt,600ms) ease ${d},filter var(--mt,600ms) ease ${d}`;
    const out = [];
    if (v.順番 === 0) { // 1 つだけ。ぼかしから・回りながら
      out.push(`@media (prefers-reduced-motion:no-preference){${on}{${from};${tr('var(--md,0ms)')}}${on}.m-seen{transform:none;filter:none}}`);
      return out;
    }
    out.push(`${c}{--ks:${v.順番}ms}`);
    const d = 'calc(var(--md,0ms) + var(--ki,0) * var(--ks,0ms))';
    const rules = [
      `${on}{opacity:1;transform:none;filter:none;transition:none}`, // 箱そのものは出さずに、子を 1 つずつ出す
      `${on}>*{opacity:0;${from ? from + ';' : ''}${tr(d)}}`,
    ];
    for (let n = 2; n <= ORDER_MAX; n++) rules.push(`${on}>:nth-child(${n}){--ki:${n - 1}}`);
    rules.push(`${on}.m-seen>*{opacity:1;transform:none;filter:none}`);
    out.push(`@media (prefers-reduced-motion:no-preference){${rules.join('')}}`);
    return out;
  },
  減らす(v, c) {
    const sel = `html.m-on ${c}[data-in]${v.順番 > 0 ? `,html.m-on ${c}[data-in]>*` : ''}`;
    return [`${sel}{opacity:1;transform:none;filter:none;transition:none}`];
  },
  html: null,
  js: null,
});

// ---------- 2 スクロール(今の 3 種のまま。足さない) ----------
const kitScroll = defineKit({
  id: 'kitScroll',
  クラス: 'k-scroll',
  区分: '動き',
  型: 'スクロール',
  項目: [
    { 名前: '強さ', 型: '選ぶ', 選べる物: ['弱い', 'ふつう', '強い'], 既定: 'ふつう' },
  ],
  当てる(el) { // 名簿に載せるだけ。動きは今の motion.js と描く部品(data-scroll・data-power)が出す
    const m = el && typeof el === 'object' ? el.動き : null;
    return has(m, 'スクロール') ? { 強さ: m.強さ } : null;
  },
  css() { return []; },
  減らす() { return []; }, // motion.js が、動きを減らす設定の時は何も動かさない
  html: null,
  js: null,
});

// ---------- 3 さわると(カード) ----------
const MS = { ゆっくり: 600, ふつう: 300, 速い: 150 };
const RING = { ゆっくり: 4000, ふつう: 2000, 速い: 1000 };
const hoverCard = defineKit({
  id: 'kitHoverCard',
  クラス: 'k-hover-card',
  区分: '動き',
  型: 'さわると',
  項目: [
    { 名前: '種類', 型: '選ぶ', 選べる物: ['浮く', 'ズーム', '裏返す', '枠が回る'], 既定: '浮く' },
    { 名前: '速さ', 型: '選ぶ', 選べる物: ['ゆっくり', 'ふつう', '速い'], 既定: 'ふつう' },
    { 名前: '枠の色', 型: '色', 既定: '#4a90d9' },
  ],
  当てる(el) {
    const b = pcBlock(el);
    if (!b || el.種類 !== 'box' || !has(b, 'さわると')) return null;
    if (b.さわると === '裏返す' && !(Array.isArray(el.子) && el.子.length === 2)) return null; // 子が 2 つの箱だけ
    return { 種類: b.さわると, 速さ: b.さわる速さ, 枠の色: b.枠の色 };
  },
  css(v, c) {
    const ms = MS[v.速さ];
    const H = `${STILL} ${c}`;
    const on = `${H}:hover,${H}:focus-within`;
    const n = c.slice(1);
    switch (v.種類) {
      case '浮く':
        return [`${c}{transition:transform ${ms}ms ease,box-shadow ${ms}ms ease}`,
          `${on}{transform:translateY(-6px);box-shadow:0 12px 24px ${rgba(v.枠の色, 0.35)}}`];
      case 'ズーム':
        return [`${c}{transition:transform ${ms}ms ease,box-shadow ${ms}ms ease}`,
          `${on}{transform:scale(1.05);box-shadow:0 0 0 2px ${v.枠の色}}`];
      case '裏返す':
        return [`${c}{display:grid;perspective:800px}`,
          `${c}>*{grid-area:1/1;backface-visibility:hidden;outline:2px solid ${v.枠の色};outline-offset:-2px;transition:transform ${ms * 2}ms ease}`,
          `${c}>:nth-child(2){transform:rotateY(180deg)}`,
          `${H}:hover>:nth-child(1),${H}:focus-within>:nth-child(1){transform:rotateY(180deg)}`,
          `${H}:hover>:nth-child(2),${H}:focus-within>:nth-child(2){transform:rotateY(360deg)}`];
      default: // 枠が回る
        // 回る角度の変数と @keyframes は、その物の名前で 1 組ずつ(使っていない種類の決まりを、出さないため)
        return [`@property --ka-${n}{syntax:'\\3c angle\\3e ';inherits:false;initial-value:0deg}`, // <angle>(「<」は、書き出しの札で断るので \3c で書く)
          `@keyframes k1-ring-${n}{to{--ka-${n}:360deg}}`,
          `${c}{border:3px solid transparent;border-image:conic-gradient(from var(--ka-${n},0deg),${v.枠の色},transparent 40%,${v.枠の色}) 1}`,
          `${on}{animation:k1-ring-${n} ${RING[v.速さ]}ms linear ${Math.floor(5000 / RING[v.速さ])}}`]; // 乗せている間も、合計 5 秒以内で止まる(N8・S2)
    }
  },
  減らす(v, c) {
    const H = `${STILL} ${c}`;
    return [`${c},${c}>*,${H}:hover,${H}:focus-within{transition:none;animation:none}`];
  },
  html: null,
  js: null,
});

// ---------- 4 ボタンのさわり方 ----------
const buttonFeel = defineKit({
  id: 'kitButtonFeel',
  クラス: 'k-button-feel',
  区分: '動き',
  型: 'ボタンのさわり方',
  項目: [
    { 名前: '種類', 型: '選ぶ', 選べる物: ['へこむ', '光る', '波紋'], 既定: 'へこむ' },
    { 名前: '光の色', 型: '色', 既定: '#ffd54a' },
  ],
  当てる(el) {
    const b = pcBlock(el);
    if (!b || el.種類 !== 'button' || !has(b, 'ボタンのさわり方')) return null;
    return { 種類: b.ボタンのさわり方, 光の色: b.光の色 };
  },
  css(v, c) {
    const H = `${STILL} ${c}`;
    switch (v.種類) {
      case 'へこむ':
        return [`${c}{transition:transform 120ms ease}`, `${H}:active{transform:scale(.94)}`];
      case '光る':
        return [`${c}{transition:box-shadow 200ms ease}`, `${H}:hover,${H}:focus-visible{box-shadow:0 0 16px 4px ${v.光の色}}`];
      default: { // 波紋: 押した所ではなく真ん中から、色の円が広がる(背景の絵だけ。ほかの物は足さない)
        const col = rgba(v.光の色, 0.45);
        return [`${c}{background-image:radial-gradient(circle,${col} 0,${col} 70%,transparent 71%);background-repeat:no-repeat;background-position:center;background-size:0 0}`,
          `@keyframes k1-ripple-${c.slice(1)}{from{background-size:0 0}to{background-size:400% 400%}}`,
          `${H}:active{animation:k1-ripple-${c.slice(1)} 600ms ease-out}`];
      }
    }
  },
  減らす(v, c) {
    return [`${c},${STILL} ${c}:active{transition:none;animation:none}`];
  },
  html: null,
  js: null,
});

// ---------- 5 絵のさわり方(元を見ていない: CSS だけのズーム・傾き) ----------
const ZOOM = { 弱い: 1.04, ふつう: 1.08, 強い: 1.15 };
const TILT = { 弱い: 3, ふつう: 6, 強い: 10 };
const imageFeel = defineKit({
  id: 'kitImageFeel',
  クラス: 'k-image-feel',
  区分: '動き',
  型: '絵のさわり方',
  項目: [
    { 名前: '種類', 型: '選ぶ', 選べる物: ['ズーム', '傾き'], 既定: 'ズーム' },
    { 名前: '強さ', 型: '選ぶ', 選べる物: ['弱い', 'ふつう', '強い'], 既定: 'ふつう' },
  ],
  当てる(el) {
    const b = pcBlock(el);
    if (!b || el.種類 !== 'image' || !has(b, '絵のさわり方')) return null;
    return { 種類: b.絵のさわり方, 強さ: b.絵の強さ };
  },
  css(v, c) {
    const H = `${STILL} ${c}`;
    const t = v.種類 === '傾き' ? `perspective(600px) rotateX(${TILT[v.強さ]}deg) rotateY(${-TILT[v.強さ]}deg)` : `scale(${ZOOM[v.強さ]})`;
    return [`${c}{transition:transform 300ms ease}`, `${H}:hover{transform:${t}}`];
  },
  減らす(v, c) {
    return [`${c}{transition:none}`];
  },
  html: null,
  js: null,
});

export const KITS_A = Object.freeze([kitReveal, kitScroll, hoverCard, buttonFeel, imageFeel]);
