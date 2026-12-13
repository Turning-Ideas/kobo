// kits-parts-d.mjs : 動き「トグル」(ひらく箱。設計書 第 4 版 11 章)。名簿 kits.mjs の KIT_ROWS に足す行。
// 箱の 1 つ目の子が押す所(ボタン)、2 つ目から後ろが開く中身。値は PC の見た目に書く(ひらく・初めに開く・外で閉じる・ひらく速さ)。
// 決まり:
//  - 書き出しの HTML は、箱の中身を 1 つの入れもの(.k-tg)で包むだけ。押す所と中身を分けるのは kits/toggle.js(JS が無い時は、全部開いて見える)。
//  - 開け閉めは CSS の grid の行の高さ(0fr ⇔ 1fr)で動かす。矢印は 180 度回る。編集の窓(data-still)では包まない・閉じない。
//  - 「動きを減らす」設定: 動かさない(すぐ開く・すぐ閉じる)。style 属性・!important は使わない。外へ通信しない。
import { defineKit } from './kits.mjs';

const has = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const pcBlock = (el) => (el && typeof el === 'object' && has(el.見た目, 'pc') && el.見た目.pc && typeof el.見た目.pc === 'object' ? el.見た目.pc : null);
const STILL = 'html:not([data-still])';
const SP_MS = { ゆっくり: 600, ふつう: 300, 速い: 150 };

const toggle = defineKit({
  id: 'kitToggle',
  クラス: 'k-toggle',
  区分: '動き',
  型: 'ひらく',
  項目: [
    { 名前: '開き方', 型: '選ぶ', 選べる物: ['クリック', '乗せる'], 既定: 'クリック' },
    { 名前: '初めに開く', 型: '選ぶ', 選べる物: ['はい', 'いいえ'], 既定: 'いいえ' },
    { 名前: '外で閉じる', 型: '選ぶ', 選べる物: ['はい', 'いいえ'], 既定: 'いいえ' },
    { 名前: '速さ', 型: '選ぶ', 選べる物: ['ゆっくり', 'ふつう', '速い'], 既定: 'ふつう' },
  ],
  当てる(el) {
    const b = pcBlock(el);
    if (!b || el.種類 !== 'box' || !has(b, 'ひらく')) return null;
    return { 開き方: b.ひらく, 初めに開く: b.初めに開く, 外で閉じる: b.外で閉じる, 速さ: b.ひらく速さ };
  },
  包む(inner, v) {
    const a = `${v.開き方 === '乗せる' ? ' data-hover="1"' : ''}${v.初めに開く === 'はい' ? ' data-open="1"' : ''}${v.外で閉じる === 'はい' && v.開き方 === 'クリック' ? ' data-out="1"' : ''}`;
    return `<div class="k-tg"${a}>${inner}</div>`;
  },
  css(v, c) {
    const ms = SP_MS[v.速さ];
    return [
      `${c}>.k-tg{display:flex;flex-direction:column;align-items:stretch;gap:inherit;width:100%;min-width:0}`,
      `${c} .k-tg-btn{cursor:pointer}`,
      `${c} .k-tg-btn::after{content:"";display:inline-block;width:8px;height:8px;margin-left:10px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:translateY(-3px) rotate(45deg);transition:transform ${ms}ms ease}`,
      `${c} .k-tg.is-open>.k-tg-btn::after{transform:translateY(2px) rotate(225deg)}`, // 180 度回る
      `${c} .k-tg-btn:focus-visible{outline:2px solid currentColor;outline-offset:2px}`,
      `${c} .k-tg-body{display:grid;grid-template-rows:0fr;transition:grid-template-rows ${ms}ms ease}`,
      `${c} .k-tg.is-open>.k-tg-body{grid-template-rows:1fr}`,
      `${c} .k-tg-in{min-height:0;overflow:hidden;display:flex;flex-direction:column;gap:inherit}`,
    ];
  },
  減らす(v, c) {
    return [`${STILL} ${c} .k-tg-body,${STILL} ${c} .k-tg-btn::after{transition:none}`];
  },
  html: null,
  js: 'toggle',
});

export const KITS_PARTS_D = Object.freeze([toggle]);
