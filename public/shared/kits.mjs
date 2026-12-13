// kits.mjs : 部品・動きのテンプレートの名簿(設計書 4-2・3-1。単位 K0)
// 素の ES module。Node の機能を使わない。ファイルは読み書きしない。
//
// 1 行 = 1 つのテンプレート。K1〜K6 は、別ファイル(kits-css-a.mjs など)に行を書き、
// このファイルの下の KIT_ROWS に import して 1 行足すだけ(ほかの行は書きかえない)。
//
// 行の形(defineKit に渡す物):
//   id        : 英数字と「-」(40 字まで)。本物は public/v4/words.mjs の KIT_IDS の id(例 'kitReveal')をそのまま使う。
//               見本の行は本番の名簿に置かない(試験の中だけの写しの名簿に置く。tests/kits.test.mjs)。
//   クラス    : CSS のクラス・HTML の印に使う短い名前(英小文字・数字・「-」。必ず書く。id ごとに別)。
//   区分      : '動き'(今ある物に当てる)| '部品'(置く物。種類 kit)
//   型        : 部品=model.mjs の KIT_TYPES の型の名前(項目の名前と同じでなければ試験が落ちる)
//               動き=model.mjs の動きの名前(MOTION_NAMES)。今ある物の名前を、K1 が model.mjs に足してから使う
//   項目      : [{名前, 型:'選ぶ'|'整数'|'色'|'字', 選べる物 | 範囲:[最小,最大] | 字数, 既定}]
//   当てる(el): 動きだけ。その要素が、この動きを使っていれば、値 {項目名: 値} を返す。使っていなければ null
//   css(v, c) : その物 1 つぶんの CSS の決まりの並び(文字列の配列。例 ['.e12{--k1:#f2c14e}'])。c は '.e12'。
//               v の字(型 '字')は CSS 用に escape 済み(英数字・空白・かな・漢字以外は \HEX )。
//   共通css() : 使った時だけ 1 回出す決まり(@keyframes など)。省略できる
//   減らす(v, c): 「動きを減らす」設定の時の決まり。出す時は @media (prefers-reduced-motion:reduce){…} に入る。省略できる
//   html(v)   : 部品だけ。中身の HTML(外側の <div class="e12 kit …"> は描く部品が付ける)。v の字は escapeHtml 済み。
//   js        : 要る JS のファイル名('carousel' なら kits/carousel.js)か null。K0b が書き出しで写す
//
// 値は名簿の物だけ: 範囲の外・選べる物の外・色の形の外は、既定に戻す(model.mjs を通っていても、もう一度見る)。

export const KIT_VALUE_TYPES = ['選ぶ', '整数', '色', '字'];
const COLOR = /^#[0-9A-Fa-f]{6}$/;
const ID_RE = /^[A-Za-z0-9-]{1,40}$/;
const CLASS_RE = /^[a-z0-9-]{1,40}$/;

const isInt = (v) => typeof v === 'number' && Number.isInteger(v);

// 名簿の 1 行の形を、ここで 1 つに決める(足りない項目は、試験 tests/kits.test.mjs が落ちる)
export function defineKit(row) {
  return Object.freeze({ ...row });
}

// ---------- 値を名簿に合わせる(外の値は既定へ) ----------
function valueOf(spec, v) {
  switch (spec.型) {
    case '選ぶ': return spec.選べる物.includes(v) ? v : spec.既定;
    case '整数': return isInt(v) && v >= spec.範囲[0] && v <= spec.範囲[1] ? v : spec.既定;
    case '色': return typeof v === 'string' && COLOR.test(v) ? v.toLowerCase() : spec.既定;
    case '字': return typeof v === 'string' && v.length <= spec.字数 ? v : spec.既定;
    default: return spec.既定;
  }
}
export function resolveValues(row, raw) {
  const src = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const it of row.項目) {
    out[it.名前] = valueOf(it, Object.prototype.hasOwnProperty.call(src, it.名前) ? src[it.名前] : undefined);
  }
  return out;
}

// ---------- escape(CSS 用・HTML 用)。字の値だけに使う ----------
const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };
const htmlEsc = (s) => String(s ?? '').replace(/[&<>"'`]/g, (c) => HTML_ESC[c]);
// CSS の字の中に入れる字: 英数字・空白・かな・漢字だけそのまま。あとは \HEX(終わりに空白)
export function cssEscape(s) {
  let out = '';
  for (const ch of String(s ?? '')) {
    if (/[A-Za-z0-9 ぀-ヿ一-鿿]/.test(ch)) out += ch;
    else out += `\\${ch.codePointAt(0).toString(16)} `;
  }
  return out;
}
export function valuesFor(row, raw, 先) { // 先 = 'css' | 'html'
  const v = resolveValues(row, raw);
  const f = 先 === 'html' ? htmlEsc : cssEscape;
  for (const it of row.項目) if (it.型 === '字') v[it.名前] = f(v[it.名前]);
  return v;
}

// ---------- 名簿 ----------
// K1〜K6: ここに import して、下の並びに足すだけ(上の行は書きかえない)。
//   import { KITS_A } from './kits-css-a.mjs';   // K1 の例。KITS_A は defineKit の行の並び
import { KITS_A } from './kits-css-a.mjs';
import { KITS_B } from './kits-css-b.mjs';
import { KITS_C } from './kits-js-c.mjs';
import { KITS_PARTS_A } from './kits-parts-a.mjs';
import { KITS_PARTS_B } from './kits-parts-b.mjs';
import { KITS_JS_D } from './kits-js-d.mjs';
import { KITS_PARTS_C } from './kits-parts-c.mjs';
import { KITS_PARTS_D } from './kits-parts-d.mjs';
export const KIT_ROWS = Object.freeze([
  ...KITS_A,
  ...KITS_B,
  ...KITS_C,
  ...KITS_PARTS_A,
  ...KITS_PARTS_B,
  ...KITS_JS_D,
  ...KITS_PARTS_C,
  ...KITS_PARTS_D,
]);

// ---------- 引く口(描く部品が使う) ----------
export function kitRowFor(el, rows = KIT_ROWS) { // 種類 kit の要素 -> 部品の行(無ければ null)。rows = 試験用の写しの名簿(ふだんは本番)
  if (!el || typeof el !== 'object' || el.種類 !== 'kit') return null;
  const t = el.中身 && typeof el.中身 === 'object' ? el.中身.型 : undefined;
  return rows.find((r) => r.区分 === '部品' && r.型 === t) || null;
}
export function motionRowsFor(el, rows = KIT_ROWS) { // 今ある物に当たる動きの行と値の並び [{row, raw}]
  const out = [];
  if (!el || typeof el !== 'object' || el.種類 === 'kit') return out;
  for (const r of rows) {
    if (r.区分 !== '動き') continue;
    const raw = r.当てる(el);
    if (raw) out.push({ row: r, raw });
  }
  return out;
}
export const classOf = (row) => row.クラス;
export { ID_RE as KIT_ID_RE, CLASS_RE as KIT_CLASS_RE };
