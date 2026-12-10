// kits-parts-a.mjs : 部品・動きのテンプレート K4(設計書 4-2 の表の 11〜15)。名簿 kits.mjs の KIT_ROWS に足す行。
// 11 問い(qa の印の色・角)/ 12 回る印 / 13 待つ印 / 14 天気 / 15 はじめの幕。JS は要らない。
// 元の HTML は見ていない(地図の説明から書いた)。
// 注意: このファイルを先に読み込まない(kits.mjs から読む。kits-css-a/b と同じ)。
//
// 決まり(K1〜K3 と同じ):
//  - 11 は model の「見た目」(STYLE_NAMES)の名前(問いの印の色・問いの角。問い=qa だけ)。値は PC の見た目に書く。
//    12〜15 は部品(種類 kit)。値は 中身.値。どちらも値は名簿の物だけ(外の値は既定に戻る)。色は #RRGGBB だけ。
//  - 動く決まり(animation)は `html:not([data-still])` の時だけ。編集の窓(data-still)では止まった 1 枚。!important は使わない。
//  - 「動きを減らす」設定: animation を止める。止まった形が見える(はじめの幕だけは、出さない)。
//  - @keyframes は k4- で始まる名前。使った行の共通 css に出す(使っていない行の決まりは出ない)。
//  - 読み上げ: 回る印・待つ印 = role="status" と名前(aria-label)。天気 = svg に role="img" と種類の名前。
//  - 天気の svg は、この行が決まった形で描く。使う人の svg は受けない。style 属性は使わない(色は currentColor と CSS 変数)。
//  - はじめの幕は、開いた時だけ全面に出て、決まった時間で消える(CSS の animation だけ)。消えたあとは visibility:hidden。
//    出ている間も pointer-events:none なので、下の物を押せる。編集の窓では全面を覆わず、小さな札で場所だけ見せる。
import { defineKit } from './kits.mjs';

const has = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const pcBlock = (el) => (el && typeof el === 'object' && has(el.見た目, 'pc') && el.見た目.pc && typeof el.見た目.pc === 'object' ? el.見た目.pc : null);
const rgba = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;
const STILL = 'html:not([data-still])'; // 編集の窓の印が無い時だけ

// ---------- 11 問い(qa)の印の色・角 ----------
const qaLook = defineKit({
  id: 'kitQa',
  クラス: 'k-qa',
  区分: '動き',
  型: '問いの印の色',
  項目: [
    { 名前: '印の色', 型: '色', 既定: '#222222' },
    { 名前: '角', 型: '整数', 範囲: [0, 40], 既定: 0 },
  ],
  当てる(el) {
    const b = pcBlock(el);
    if (!b || el.種類 !== 'qa' || !(has(b, '問いの印の色') || has(b, '問いの角'))) return null;
    return { 印の色: b.問いの印の色, 角: b.問いの角 };
  },
  css(v, c) {
    const out = [`${c} .qa-q::marker{color:${v.印の色}}`];
    if (v.角 > 0) out.push(`${c}{border:1px solid ${rgba(v.印の色, 0.4)};border-radius:${v.角}px;padding:8px 12px}`);
    return out;
  },
  html: null,
  js: null,
});

// ---------- 12 回る印 ----------
const SPIN = ['輪', '点', '線'];
const spinner = defineKit({
  id: 'kitSpinner',
  クラス: 'k-spinner',
  区分: '部品',
  型: '回る印',
  項目: [
    { 名前: '種類', 型: '選ぶ', 選べる物: SPIN, 既定: '輪' },
    { 名前: '色', 型: '色', 既定: '#336699' },
    { 名前: '大きさ', 型: '整数', 範囲: [16, 200], 既定: 48 },
  ],
  css(v, c) {
    const I = `${c} .k4-i`;
    const out = [
      `${c}{--k4c:${v.色};--k4s:${v.大きさ}px}`,
      `${I}{display:block;position:relative;width:var(--k4s);height:var(--k4s);border-radius:50%}`,
    ];
    if (v.種類 === '輪') {
      out.push(`${I}{border:calc(var(--k4s) / 8) solid ${rgba(v.色, 0.2)};border-top-color:var(--k4c)}`,
        `${STILL} ${I}{animation:k4-spin 1s linear 5}`);
    } else if (v.種類 === '点') {
      out.push(`${I}{border:calc(var(--k4s) / 8) dotted var(--k4c)}`,
        `${STILL} ${I}{animation:k4-spin 3s linear 1}`);
    } else { // 線: 円の中心を回る 1 本の針
      out.push(`${I}{border:2px solid ${rgba(v.色, 0.2)}}`,
        `${I}::after{content:"";position:absolute;left:calc(50% - 2px);top:0;width:2px;height:50%;background:var(--k4c);transform-origin:50% 100%}`,
        `${STILL} ${I}::after{animation:k4-spin 1.2s linear 4}`);
    }
    return out;
  },
  共通css() {
    return ['@keyframes k4-spin{to{transform:rotate(360deg)}}'];
  },
  減らす(v, c) {
    return [`${STILL} ${c} .k4-i${v.種類 === '線' ? '::after' : ''}{animation:none}`];
  },
  html(v) {
    return `<span class="k4-i" role="status" aria-label="読み込み中"></span>`;
  },
  js: null,
});

// ---------- 13 待つ印 ----------
const LOAD = ['点が跳ねる', '棒が伸びる', '輪が満ちる'];
const loader = defineKit({
  id: 'kitLoader',
  クラス: 'k-loader',
  区分: '部品',
  型: '待つ印',
  項目: [
    { 名前: '種類', 型: '選ぶ', 選べる物: LOAD, 既定: '点が跳ねる' },
    { 名前: '色', 型: '色', 既定: '#336699' },
    { 名前: '大きさ', 型: '整数', 範囲: [16, 200], 既定: 48 },
  ],
  css(v, c) {
    const I = `${c} .k4-i`;
    const T = `${c} .k4-t`;
    const out = [
      `${c}{--k4c:${v.色};--k4s:${v.大きさ}px}`,
      `${I}{display:flex;position:relative;width:var(--k4s);height:var(--k4s)}`,
    ];
    if (v.種類 === '点が跳ねる') {
      out.push(`${I}{align-items:flex-end;justify-content:space-between}`,
        `${T}{width:calc(var(--k4s) / 4);height:calc(var(--k4s) / 4);border-radius:50%;background:var(--k4c)}`,
        `${STILL} ${T}{animation:k4-bounce .9s ease-in-out 5}`,
        `${STILL} ${c} .k4-t:nth-child(2){animation-delay:.15s}`,
        `${STILL} ${c} .k4-t:nth-child(3){animation-delay:.3s}`);
    } else if (v.種類 === '棒が伸びる') {
      out.push(`${I}{align-items:center;justify-content:space-between}`,
        `${T}{width:calc(var(--k4s) / 7);height:100%;background:var(--k4c);transform:scaleY(.6)}`,
        `${STILL} ${T}{animation:k4-grow 1s ease-in-out 4}`,
        `${STILL} ${c} .k4-t:nth-child(2){animation-delay:.12s}`,
        `${STILL} ${c} .k4-t:nth-child(3){animation-delay:.24s}`,
        `${STILL} ${c} .k4-t:nth-child(4){animation-delay:.36s}`);
    } else { // 輪が満ちる: 輪の中で、真ん中から色の円が広がる
      out.push(`${I}{border-radius:50%;border:calc(var(--k4s) / 10) solid var(--k4c)}`,
        `${T}{position:absolute;inset:0;border-radius:50%;background:var(--k4c);transform:scale(.5)}`,
        `${STILL} ${T}{animation:k4-fill 1.6s ease-in-out 3}`);
    }
    return out;
  },
  共通css() {
    return [
      '@keyframes k4-bounce{0%,100%{transform:translateY(0)}50%{transform:translateY(calc(var(--k4s) / -2))}}',
      '@keyframes k4-grow{0%,100%{transform:scaleY(.3)}50%{transform:scaleY(1)}}',
      '@keyframes k4-fill{0%{transform:scale(0);opacity:1}80%{transform:scale(1);opacity:1}100%{transform:scale(1);opacity:0}}',
    ];
  },
  減らす(v, c) {
    return [`${STILL} ${c} .k4-t{animation:none}`];
  },
  html(v) {
    const n = v.種類 === '点が跳ねる' ? 3 : v.種類 === '棒が伸びる' ? 4 : 1;
    return `<span class="k4-i" role="status" aria-label="待っています">${'<span class="k4-t"></span>'.repeat(n)}</span>`;
  },
  js: null,
});

// ---------- 14 天気(決まった形の svg) ----------
const WEATHER = ['晴れ', 'くもり', '雨', '雪'];
const CLOUD = '<g class="k4-cl"><circle cx="34" cy="50" r="14"/><circle cx="52" cy="42" r="18"/><circle cx="70" cy="52" r="12"/><rect x="34" y="50" width="36" height="14"/></g>';
const rays = () => [0, 45, 90, 135, 180, 225, 270, 315]
  .map((a) => `<line x1="48" y1="10" x2="48" y2="20" stroke="currentColor" stroke-width="5" stroke-linecap="round" transform="rotate(${a} 48 48)"/>`).join('');
const weather = defineKit({
  id: 'kitWeather',
  クラス: 'k-weather',
  区分: '部品',
  型: '天気',
  項目: [
    { 名前: '種類', 型: '選ぶ', 選べる物: WEATHER, 既定: '晴れ' },
    { 名前: '色', 型: '色', 既定: '#3b82c4' },
  ],
  css(v, c) {
    const S = `${c} .k4-wx`;
    return [
      `${c}{--k4c:${v.色}}`,
      `${S}{display:block;width:96px;height:96px;max-width:100%;color:var(--k4c)}`,
      `${S} .k4-rays{transform-box:fill-box;transform-origin:50% 50%}`,
      `${S} .k4-dr,${S} .k4-sn{opacity:.7}`,
      `${STILL} ${S} .k4-rays{animation:k4-turn 5s linear 1}`,
      `${STILL} ${S} .k4-cl{animation:k4-drift 2.5s ease-in-out 2}`,
      `${STILL} ${S} .k4-dr{animation:k4-fall 1s linear 4}`,
      `${STILL} ${S} .k4-sn{animation:k4-snow 3s linear 1}`,
      `${STILL} ${S} .k4-d2{animation-delay:.3s}`,
      `${STILL} ${S} .k4-d3{animation-delay:.6s}`,
    ];
  },
  共通css() {
    return [
      '@keyframes k4-turn{to{transform:rotate(360deg)}}',
      '@keyframes k4-drift{0%,100%{transform:translateX(-3px)}50%{transform:translateX(3px)}}',
      '@keyframes k4-fall{0%{transform:translateY(-6px);opacity:0}30%{opacity:.7}100%{transform:translateY(14px);opacity:0}}',
      '@keyframes k4-snow{0%{transform:translate(0,-6px);opacity:0}30%{opacity:.8}100%{transform:translate(4px,16px);opacity:0}}',
    ];
  },
  減らす(v, c) {
    // 動かす決まり(.k4-wx の中)と同じ強さに合わせる(弱いと、あとから止めても勝てない)
    return [`${['.k4-rays', '.k4-cl', '.k4-dr', '.k4-sn'].map((x) => `${STILL} ${c} .k4-wx ${x}`).join(',')}{animation:none}`];
  },
  html(v) {
    const drops = [38, 52, 66].map((x, i) => `<line class="k4-dr k4-d${i + 1}" x1="${x}" y1="68" x2="${x - 3}" y2="78" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>`).join('');
    const flakes = [38, 52, 66].map((x, i) => `<circle class="k4-sn k4-d${i + 1}" cx="${x}" cy="74" r="3.5"/>`).join('');
    const body = {
      晴れ: `<g class="k4-rays">${rays()}</g><circle cx="48" cy="48" r="18" fill="currentColor"/>`,
      くもり: `<g fill="currentColor">${CLOUD}</g>`,
      雨: `<g fill="currentColor">${CLOUD}${drops}</g>`,
      雪: `<g fill="currentColor">${CLOUD}${flakes}</g>`,
    }[v.種類];
    return `<svg class="k4-wx" viewBox="0 0 96 96" role="img" aria-label="${v.種類}" focusable="false">${body}</svg>`;
  },
  js: null,
});

// ---------- 15 はじめの幕 ----------
const lum = (hex) => {
  const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
const splash = defineKit({
  id: 'kitSplash',
  クラス: 'k-splash',
  区分: '部品',
  型: 'はじめの幕',
  項目: [
    { 名前: '字', 型: '字', 字数: 60, 既定: 'ようこそ' },
    { 名前: '色', 型: '色', 既定: '#336699' },
    { 名前: '時間', 型: '整数', 範囲: [500, 5000], 既定: 2000 },
  ],
  css(v, c) {
    const fg = lum(v.色) > 0.5 ? '#111111' : '#ffffff';
    return [
      // 開いた時だけ全面に出て、時間のあと消える(あとは visibility:hidden)。出ている間も下の物を押せる
      `${STILL} ${c}{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;font-size:32px;font-weight:700;background-color:${v.色};color:${fg};pointer-events:none;animation:k4-splash ${v.時間}ms ease forwards}`,
      `@media print{${STILL} ${c}{display:none}}`, // 印刷では出さない(全面の幕が紙に残らない)
      // 編集の窓: 全面を覆わず、小さな札で場所だけ見せる
      `html[data-still] ${c}{position:static;display:inline-block;align-self:flex-start;max-width:100%;padding:4px 12px;border-radius:4px;font-size:14px;font-weight:700;background-color:${v.色};color:${fg}}`,
    ];
  },
  共通css() {
    return ['@keyframes k4-splash{0%,70%{opacity:1;visibility:visible}100%{opacity:0;visibility:hidden}}'];
  },
  減らす(v, c) { // 動きを減らす設定では出さない
    return [`${STILL} ${c}{display:none}`];
  },
  html(v) {
    return `<span class="k4-sp-t">${v.字}</span>`;
  },
  js: null,
});

export const KITS_PARTS_A = Object.freeze([qaLook, spinner, loader, weather, splash]);
