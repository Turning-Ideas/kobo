// public/v4/props-look.js : 右の欄の「見た目」(設計書 第 4 版 1-2・1-4・2-4・3-1。単位 W13)
// 部品のつなぎ方は app.js の頭のコメントのとおり: `export function mount(studio)`。
// 守る事: ① JS に日本語を直接書かない(コメントは可)。画面の字は words.mjs から。サイトの値の名前は、下の K に \uXXXX で持つ。
//   ② innerHTML は使わない・style 属性は書かない。サイトの字は textContent だけで入れる。
//   ③ 全部の変更は studio.change を通す。続けて打つ字・数・色は group を付け、欄を出る・Enter・離す時に studio.closeGroup()。
// 幅ごとの差分(設計書 3-3): PC の値が元。タブレットは PC との違いだけ・スマホはタブレットとの違いだけ。
//   上の幅と同じ値を入れると、その幅の差分は消える。差分の欄には点(.pp-dot)が出て、押すと「上の幅に戻す」が出る。
// 右の欄の頭と「位置と大きさ」(位置・幅・高さ)は props-place.js の持ち分。ここは並び方・余白・色・字・角と影・はめ方・ずらす・重なり・中身。
//   studio.propsHost(要素)があれば、その中へ自分の組を足す。無ければ studio.right.add('look', 要素) で自分の面を作る。

import { partFields } from './props-parts.js';
import { SHAPE_IDS } from './add-panel.js';
import { STYLE_NAMES, SHAPE_NAMES, LIMITS, FONT_VALUES, checkStyleBlock, checkLink, walkElements, ANCHOR } from '../shared/model.mjs';
import { NAMES, NOTICES, NOTICE_FNS, tip } from './words.mjs';
import { icon } from './icons.mjs';
import { findWsElement, findWsRoot } from './workspace-core.mjs';
import { createFontList, faceName } from './font-list.js'; // 字の形の一覧(書き戻し 2 の 2-3・単位 Z5)
import { fontBytes as kuchiFontBytes } from '../shared/kuchi.mjs';

// サイトの値の日本語の名前(Unicode の書き方。コメントが読み方)
const K = {
  look: '\u898b\u305f\u76ee', // 見た目
  shift: '\u305a\u3089\u3059', // ずらす
  content: '\u4e2d\u8eab', // 中身
  anchor: '\u98db\u3073\u5148', // 飛び先(第 4 版 11 章)
  newTab: '\u65b0\u3057\u3044\u30bf\u30d6', // 新しいタブ
  kidsK: '\u5b50', // 子
  carousel: '\u6a2a\u306b\u9001\u308b', // 横に送る
  kind: '\u7a2e\u985e', // 種類
  pages: '\u30da\u30fc\u30b8', // ページ
  assets: '\u7d75', // 絵
  pname: '\u540d\u524d', // 名前
  hidden: '\u96a0\u3059', // 隠す
  orig: '\u5143\u306e\u540d\u524d', // 元の名前
  reason: '\u7406\u7531', // 理由
  dir: '\u4e26\u3073', // 並び
  justify: '\u5bc4\u305b', // 寄せ
  align: '\u305d\u308d\u3048', // そろえ
  gap: '\u3059\u304d\u9593', // すき間
  wrap: '\u6298\u308a\u8fd4\u3057', // 折り返し
  overflow: '\u306f\u307f\u51fa\u3057', // はみ出し
  margin: '\u4f59\u767d', // 余白
  padding: '\u5185\u4f59\u767d', // 内余白
  bg: '\u80cc\u666f', // 背景
  fcolor: '\u5b57\u306e\u8272', // 字の色
  fsize: '\u5b57\u306e\u5927\u304d\u3055', // 字の大きさ
  fweight: '\u5b57\u306e\u592a\u3055', // 字の太さ
  leading: '\u884c\u306e\u9ad8\u3055', // 行の高さ
  talign: '\u5b57\u306e\u5bc4\u305b', // 字の寄せ
  face: '\u5b57\u306e\u5f62', // 字の形
  round: '\u4e38\u307f', // 丸み
  shadow: '\u5f71', // 影
  fit: '\u306f\u3081\u65b9', // はめ方
  x: '\u6a2a', // 横
  y: '\u7e26', // 縦
  layer: '\u91cd\u306a\u308a', // 重なり
  text: '\u5b57', // 字
  heading: '\u898b\u51fa\u3057\u306e\u6bb5', // 見出しの段
  alt: '\u8aac\u660e', // 説明
  asset: '\u7d75', // 絵
  link: '\u30ea\u30f3\u30af', // リンク
  lpage: '\u30da\u30fc\u30b8', // ページ
  lbox: '\u7bb1', // 箱
  lext: '\u5916', // 外
  lenText: '\u5b57\u6570', // 字数
  lenAlt: '\u8aac\u660e\u5b57\u6570', // 説明字数
  stype: '\u578b', // 型
  srange: '\u7bc4\u56f2', // 範囲
  schoices: '\u9078\u3079\u308b\u7269', // 選べる物
  sonly: '\u4f7f\u3048\u308b\u90e8\u54c1', // 使える部品
  shiftMax: '\u305a\u3089\u3057', // ずらし
  width: '\u5e45', // 幅
  tnum: '\u6574\u6570', // 整数
  tedge: '\u56db\u65b9', // 四方
  tcolor: '\u8272', // 色
  shapeK: '\u5f62', // 形(書き戻し 2 の 2-2)
  skinds: '\u4f7f\u3048\u308b\u7a2e\u985e', // 使える種類
};
export const STYLE_KEYS = Object.freeze({ ...K });

// ====================================================================
// 値の決まり(DOM に触れない。tests/v4-props-look.test.mjs が Node で動かす)
// ====================================================================

export const WIDTH_KEYS = Object.freeze(['pc', 'tablet', 'phone']);
export const UPPER = Object.freeze({ pc: null, tablet: 'pc', phone: 'tablet' });
export const SHIFT_KEYS = Object.freeze([K.x, K.y, K.layer]);
const HEADINGS = Object.freeze({ h1: 'lkH1', h2: 'lkH2', h3: 'lkH3', p: 'lkP' });
const WEIGHT_NAME = Object.freeze({ 300: 'lkW300', 400: 'lkW400', 500: 'lkW500', 700: 'lkW700' });

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const rangeText = (min, max) => NOTICE_FNS.lkRange[0](min, max);

// 右の欄に出す欄の名簿。名前は model の見た目の名簿(STYLE_NAMES)にある物だけ(自由な CSS の欄は作らない)。
// 「位置・幅・高さ」は props-place.js の持ち分なので、ここには無い。
const FONT_ONLY = new Set([K.fcolor, K.fsize, K.fweight, K.leading, K.talign, K.face]); // 絵には出さない
export const SECTIONS = Object.freeze([
  { id: 'shape', name: 'lkShape', fields: [K.shapeK] },
  { id: 'layout', name: 'lkLayout', fields: [K.dir, K.justify, K.align, K.gap, K.wrap, K.overflow] },
  { id: 'margin', name: 'margin', fields: [K.margin, K.padding] },
  { id: 'color', name: 'color', fields: [K.bg, K.fcolor] },
  { id: 'font', name: 'font', fields: [K.fsize, K.fweight, K.leading, K.talign, K.face] },
  { id: 'corner', name: 'lkCorner', fields: [K.round, K.shadow] },
  { id: 'fit', name: 'lkFitMode', fields: [K.fit] },
]);
// 欄の名前(words.mjs の NAMES のキー)
export const LABEL_KEY = Object.freeze({
  [K.dir]: 'lkDir', [K.justify]: 'lkJustify', [K.align]: 'lkAlign', [K.gap]: 'lkGap', [K.wrap]: 'lkWrap', [K.overflow]: 'lkOverflow',
  [K.margin]: 'margin', [K.padding]: 'lkPadding', [K.bg]: 'lkBackground', [K.fcolor]: 'lkTextColor',
  [K.fsize]: 'lkSize', [K.fweight]: 'lkWeight', [K.leading]: 'lkLeading', [K.talign]: 'lkTextAlign', [K.face]: 'lkFace',
  [K.round]: 'lkRound', [K.shadow]: 'lkShadow', [K.fit]: 'lkFitMode', [K.x]: 'lkX', [K.y]: 'lkY', [K.layer]: 'layer',
});

// 種類ごとに出る欄(順番つき)。{id, name, fields:[名前…]} の並び
export function fieldsFor(kind) {
  const out = [];
  for (const s of SECTIONS) {
    const names = s.fields.filter((n) => {
      const spec = STYLE_NAMES.get(n);
      if (!spec) return false;
      if (spec[K.sonly] && spec[K.sonly] !== (kind === 'form' ? 'box' : kind)) return false; // フォームは箱と同じ見た目
      if (spec[K.skinds] && !spec[K.skinds].includes(kind)) return false; // 形: 箱と絵だけ(フォームには出さない)
      if (kind === 'image' && FONT_ONLY.has(n)) return false;
      return true;
    });
    if (names.length) out.push({ id: s.id, name: s.name, fields: names });
  }
  return out;
}

export function findElement(site, id) {
  let found = null;
  if (!site || !Array.isArray(site[K.pages]) || !id) return null;
  for (const p of site[K.pages]) walkElements(p[K.content], (el) => { if (el.id === id && !found) found = el; });
  return found;
}
export function findPageOf(site, id) {
  if (!site || !Array.isArray(site[K.pages])) return null;
  for (const p of site[K.pages]) {
    let hit = false;
    walkElements(p[K.content], (el) => { if (el.id === id) hit = true; });
    if (hit) return p;
  }
  return null;
}

// ---------- 幅ごとの値 ----------
function blockOf(el, w) {
  const s = el && el[K.look];
  return isObj(s) && isObj(s[w]) ? s[w] : null;
}
export function ownValue(el, w, name) {
  const b = blockOf(el, w);
  return b && has(b, name) ? b[name] : undefined;
}
// その幅で見える値(PC から順に重ねる)。どこにも無ければ undefined
export function effectiveValue(el, w, name) {
  let v;
  for (const k of WIDTH_KEYS) {
    const o = ownValue(el, k, name);
    if (o !== undefined) v = o;
    if (k === w) break;
  }
  return v;
}
export function shiftOwn(el, w, key) {
  const b = blockOf(el, w);
  const s = b && b[K.shift];
  return isObj(s) && has(s, key) ? s[key] : undefined;
}
// ずらすは 3 つの値ごとに重ねる。どこにも無ければ 0
export function shiftEffective(el, w, key) {
  let v = 0;
  for (const k of WIDTH_KEYS) {
    const o = shiftOwn(el, k, key);
    if (o !== undefined) v = o;
    if (k === w) break;
  }
  return v;
}

function ensureBlock(el, w) {
  if (!isObj(el[K.look])) el[K.look] = {};
  if (!isObj(el[K.look][w])) el[K.look][w] = {};
  return el[K.look][w];
}
function tidy(el, w) {
  const b = blockOf(el, w);
  if (b && isObj(b[K.shift]) && Object.keys(b[K.shift]).length === 0) delete b[K.shift];
  if (b && Object.keys(b).length === 0) delete el[K.look][w];
  if (isObj(el[K.look]) && Object.keys(el[K.look]).length === 0) delete el[K.look];
}

// その幅に値を入れる(draft を直す)。undefined = その幅の値を消す(上の幅の値に戻る)。
// PC 以外では、上の幅と同じ値になる時は差分を残さず消す
export function setStyle(el, w, name, value) {
  const up = UPPER[w];
  const upper = up ? effectiveValue(el, up, name) : undefined;
  if (value === undefined || (up && same(value, upper))) {
    const b = blockOf(el, w);
    if (b) delete b[name];
  } else ensureBlock(el, w)[name] = value;
  tidy(el, w);
}
export function setShiftKey(el, w, key, value) {
  const up = UPPER[w];
  const upper = up ? shiftEffective(el, up, key) : 0;
  if (value === undefined || same(value, upper)) {
    const b = blockOf(el, w);
    if (b && isObj(b[K.shift])) delete b[K.shift][key];
  } else {
    const b = ensureBlock(el, w);
    if (!isObj(b[K.shift])) b[K.shift] = {};
    b[K.shift][key] = value;
  }
  tidy(el, w);
}
// 「この幅ではずらさない」: その幅の横・縦・重なりを 0 にする(上が 0 なら差分は残らない)
export function clearShift(el, w) {
  for (const k of SHIFT_KEYS) setShiftKey(el, w, k, 0);
}
// ---------- 形(書き戻し 2 の 2-2・10-5)。PC の値だけに書く(どの幅を見ていても同じ形) ----------
// SHAPE_IDS(絵の名前)は model の SHAPE_NAMES と同じ順。0 番が四角
export const SHAPE_HIDES = Object.freeze([K.round, K.shadow]); // 形が四角以外の間は出さない欄(切り抜きで見えなくなる物)
// いまの形の番号(SHAPE_NAMES の位置)。形なし・知らない値・箱と絵のほかは 0(四角)
export function shapeIndex(el) {
  if (!el || (el[K.kind] !== 'box' && el[K.kind] !== 'image')) return 0;
  const i = SHAPE_NAMES.indexOf(ownValue(el, 'pc', K.shapeK));
  return i > 0 ? i : 0;
}
export const hiddenByShape = (el, name) => SHAPE_HIDES.includes(name) && shapeIndex(el) > 0;
// 形を入れる(draft を直す)。四角は名前ごと消す(形なしと同じ=版も元に戻る)。
// 絵に四角以外の形をつけた時は、はめ方を全部の幅で「切る」にする(形いっぱいに絵を広げる)。戻り = 書けたか
export function setShape(el, value) {
  if (!el || (el[K.kind] !== 'box' && el[K.kind] !== 'image')) return false;
  const i = SHAPE_NAMES.indexOf(value);
  if (i < 0) return false;
  setStyle(el, 'pc', K.shapeK, i === 0 ? undefined : value);
  if (i > 0 && el[K.kind] === 'image') {
    const cut = STYLE_NAMES.get(K.fit)[K.schoices][0];
    for (const w of WIDTH_KEYS) setStyle(el, w, K.fit, cut);
  }
  return true;
}

// 下の幅(上の幅の値と違う物)の一覧。PC → [タブレット, スマホ] のうち別の値を持つ物
export function lowerDiffs(el, w, ownFn) {
  const out = [];
  const at = WIDTH_KEYS.indexOf(w);
  for (const lw of WIDTH_KEYS.slice(at + 1)) {
    const v = ownFn(el, lw);
    if (v !== undefined) out.push({ width: lw, value: v });
  }
  return out;
}

// ---------- 値の確かめ。断る時は {ok:false, text}(text は words.mjs の文) ----------
export function refuseText(name) {
  const spec = STYLE_NAMES.get(name);
  if (spec && (spec[K.stype] === K.tnum || spec[K.stype] === K.tedge) && spec[K.srange]) return rangeText(...spec[K.srange]);
  return NOTICES.lkBadValue;
}
export function checkStyleValue(kind, name, value) {
  if (value === undefined) return { ok: true };
  const r = checkStyleBlock({ [name]: value }, kind);
  return r.ok ? { ok: true } : { ok: false, text: refuseText(name) };
}
// サイト全体の字の形(書き戻し 2 の 2-3・10-3)。値は、物の「字の形」と同じ物。undefined = 決めない(キーごと消す)
export const siteFace = (site) => (isObj(site) && has(site, K.face) ? site[K.face] : undefined);
export function setSiteFace(site, value) {
  if (!isObj(site)) return;
  if (value === undefined) delete site[K.face]; else site[K.face] = value;
}
export function checkSiteFace(value) {
  return value === undefined || FONT_VALUES.includes(value) ? { ok: true } : { ok: false, text: refuseText(K.face) };
}
export function checkShiftValue(key, value) {
  const r = checkStyleBlock({ [K.shift]: { [key]: value } }, 'box');
  if (r.ok) return { ok: true };
  return { ok: false, text: key === K.layer ? rangeText(-LIMITS[K.layer], LIMITS[K.layer]) : rangeText(-LIMITS[K.shiftMax], LIMITS[K.shiftMax]) };
}
// 打った字 -> 整数。全角の数字・「−」も受ける。空は {empty:true}
export function parseIntText(text) {
  const t = String(text === undefined || text === null ? '' : text).trim()
    .replace(/[\uff10-\uff19]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[\u2212\u30fc\uff0d]/g, '-');
  if (t === '') return { ok: true, empty: true };
  if (!/^-?\d{1,9}$/.test(t)) return { ok: false, text: NOTICES.lkBadInt };
  return { ok: true, n: Number(t) };
}
// 色: #RRGGBB。# を忘れた 6 字は補う
export function normalizeColor(text) {
  const t = String(text || '').trim();
  if (/^[0-9A-Fa-f]{6}$/.test(t)) return `#${t}`;
  return t;
}
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

// 中身(字・見出しの段・説明・絵・リンク)の確かめ。key: K.text|K.heading|K.alt|K.asset|K.link。リンクの value は {…} か null(消す)
export function checkContentValue(site, el, key, value) {
  const no = (text) => ({ ok: false, text });
  if (!el) return no(NOTICES.lkNotFound);
  const k = el[K.kind];
  if (key === K.text) {
    if (k !== 'text' && k !== 'button') return no(NOTICES.lkBadValue);
    if (typeof value !== 'string') return no(NOTICES.lkBadValue);
    if (value.length > LIMITS[K.lenText]) return no(NOTICE_FNS.lkTooLong[0](LIMITS[K.lenText]));
    if (CONTROL.test(value)) return no(NOTICES.lkBadValue);
    return { ok: true };
  }
  if (key === K.heading) {
    if (k !== 'text') return no(NOTICES.lkBadValue);
    return has(HEADINGS, value) ? { ok: true } : no(NOTICES.lkBadValue);
  }
  if (key === K.alt) {
    if (k !== 'image') return no(NOTICES.lkBadValue);
    if (typeof value !== 'string') return no(NOTICES.lkBadValue);
    if (value.length > LIMITS[K.lenAlt]) return no(NOTICE_FNS.lkTooLong[0](LIMITS[K.lenAlt]));
    if (CONTROL.test(value)) return no(NOTICES.lkBadValue);
    return { ok: true };
  }
  if (key === K.asset) {
    if (k !== 'image') return no(NOTICES.lkBadValue);
    const ok = site && Array.isArray(site[K.assets]) && site[K.assets].some((a) => a.id === value);
    return ok ? { ok: true } : no(NOTICES.lkNoAssets);
  }
  if (key === K.link) {
    if (k !== 'text' && k !== 'button') return no(NOTICES.lkBadValue);
    if (value === null) return { ok: true };
    const r = checkLink(value);
    return r.ok ? { ok: true } : no(NOTICES.lkBadLink);
  }
  return no(NOTICES.lkBadValue);
}
// 中身を書く(draft を直す)。リンクの null は消す
export function setContent(el, key, value) {
  if (!isObj(el[K.content])) el[K.content] = {};
  if (key === K.link && value === null) delete el[K.content][K.link];
  else el[K.content][key] = value;
}

// 矢印キー・前へ後ろへ用: いまの幅のずらしに、足す数を入れた時の新しい値(範囲の外なら text)
export function nudgeShift(el, w, delta) {
  const next = {};
  for (const k of SHIFT_KEYS) {
    const d = delta[k] || 0;
    if (!d) continue;
    next[k] = shiftEffective(el, w, k) + d;
    const c = checkShiftValue(k, next[k]);
    if (!c.ok) return { ok: false, text: c.text };
  }
  return { ok: true, values: next };
}
export function applyShiftValues(el, w, values) {
  for (const [k, v] of Object.entries(values)) setShiftKey(el, w, k, v);
}

// この幅で切れそうか(目安)。窓の中の本当の位置は親から読めないので、数だけで見る
export function maybeClipped(el, w, viewWidth) {
  const x = shiftEffective(el, w, K.x);
  if (!x) return false;
  const wd = effectiveValue(el, w, K.width);
  const size = Number.isInteger(wd) ? wd : 0;
  return Math.abs(x) >= viewWidth || (x > 0 && size > 0 && x + size > viewWidth);
}

// 値の見せ方(「別の値」の点の中に出す値)
export function showValue(v) {
  if (Array.isArray(v)) return v.join(' ');
  if (typeof v === 'number' && has(WEIGHT_NAME, v)) return NAMES[WEIGHT_NAME[v]];
  return String(v);
}

// ====================================================================
// 画面(DOM)。mount を呼んだ時だけ動く
// ====================================================================

let uid = 0;

function h(doc, tag, attrs = {}, ...kids) {
  const e = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'style') throw new Error('style attribute is not allowed');
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'data') for (const [dk, dv] of Object.entries(v)) e.dataset[dk] = dv;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids) if (c) e.append(c);
  return e;
}

export function mount(studio, doc = (typeof document !== 'undefined' ? document : null)) {
  if (!studio || !doc) return null;
  if (typeof studio.css === 'function') studio.css('props.css');
  const root = h(doc, 'div', { class: 'pp-look', data: { pp: 'look' } });
  let hosted = false;
  let removeSurface = null;
  if (studio.propsHost && typeof studio.propsHost.append === 'function') { studio.propsHost.append(root); hosted = true; }
  else if (studio.right && typeof studio.right.add === 'function') removeSurface = studio.right.add('look', root);

  let mine = false;
  let sig = '';
  let refreshers = [];
  let keyed = new Map();
  // 組の開け閉め: はじめは、その種類でよく使う組だけ開く。手で開け閉めした組は、このページを開いている間おぼえる(userOpen)
  const OFTEN = { text: ['content', 'font'], box: ['layout', 'color'], image: ['content'], button: ['content', 'color'] };
  const userOpen = new Map();
  // 字の形の一覧の開け閉め・さがす字・分類(右の欄を作り直しても持ち越す。el = 物の字の形 / site = サイト全体の字の形)
  const faceState = { el: { open: false, q: '', cat: '', top: 0 }, site: { open: false, q: '', cat: '', top: 0 } };
  const fontBytes = typeof studio.fontBytes === 'function' ? studio.fontBytes : kuchiFontBytes;
  const oftenOpen = (kind, id) => (id === 'siteface' ? true : id === 'shape' ? shapeIndex(curEl()) > 0 : (OFTEN[kind] || OFTEN.box).includes(id)); // 「形」の組は、形のついた物(図形)を選んだ時だけ、はじめから開く

  // 作業スペースの物を選んでいる時(ページの物は選んでいない時)は、その物の木の中を見る(第 4 版 10 章)。戻り {item, el} か null
  const wsSel = () => {
    if (studio.selected()) return null;
    const ws = studio.workspace;
    const s = ws && typeof ws.selectedEl === 'function' ? ws.selectedEl() : null;
    return s && typeof s.item === 'string' && typeof s.el === 'string' ? s : null;
  };
  const curId = () => { const p = studio.selected(); if (p) return p; const s = wsSel(); return s ? s.el : null; };
  // site の中の今の物(ページか作業スペース)。id は curId() の物
  const findCur = (site, id) => { const s = wsSel(); return s ? findWsElement(site, s.item, id) : findElement(site, id); };
  const curW = () => studio.width().kind;
  const siteNow = () => studio.site.read();
  const curEl = () => findCur(siteNow(), curId());
  // id の親が「横に送る」箱なら、id の兄弟(カード)を返す。そうでなければ []
  const carouselSiblings = (d, id) => {
    const ws = wsSel();
    const roots = ws ? [findWsRoot(d, ws.item)] : (d[K.pages] || []).map((p) => p[K.content]);
    let out = [];
    const walk = (el) => {
      if (!isObj(el) || out.length) return;
      const kids = Array.isArray(el[K.kidsK]) ? el[K.kidsK] : [];
      if (kids.some((k) => k && k.id === id)) {
        const pc = isObj(el[K.look]) && isObj(el[K.look].pc) ? el[K.look].pc : null;
        const me = kids.find((k) => k && k.id === id);
        if (pc && has(pc, K.carousel)) out = kids.filter((k) => k && k.id !== id && me && k[K.kind] === me[K.kind]); // 同じ種類のカードだけ
        return;
      }
      kids.forEach(walk);
    };
    roots.forEach(walk);
    return out;
  };
  const readOnly = () => !!studio.readOnly;
  const focused = (node) => doc.activeElement === node;
  const kindNow = () => { const e = curEl(); return e ? e[K.kind] : 'box'; };
  const closeGroup = () => studio.closeGroup();

  function signature() {
    const site = siteNow();
    const id = curId();
    const el = site && id ? findCur(site, id) : null;
    const ws = wsSel();
    const pages = site && site[K.pages] ? site[K.pages].map((p) => [p.id, p[K.pname]]) : [];
    const assets = site && site[K.assets] ? site[K.assets].map((a) => [a.id, a[K.orig], a[K.hidden]]) : [];
    return JSON.stringify([id, ws ? ws.item : null, el, curW(), pages, assets, studio.page ? studio.page() : null, readOnly(), siteFace(site) ?? null]);
  }

  // ---------- 変更を積む ----------
  // look = 見た目の直し。カルーセル(横に送る箱)のカードは、形を共有する: 1 枚の見た目を直すと、同じ箱のカード全部に同じ直しを当てる(第 4 版 11 章)
  function change(fn, group, look = false) {
    const id = curId();
    if (!id || readOnly()) return false;
    mine = true;
    try {
      const ws = wsSel();
      const r = studio.change((d) => {
        const e = findCur(d, id);
        if (!e) return;
        fn(e, d);
        if (!look) return;
        for (const sib of carouselSiblings(d, id)) fn(sib, d);
      }, group ? { group: `look:${ws ? 'ws:' + ws.item + ':' : ''}${id}:${group}:${curW()}` } : undefined);
      return !!(r && r.ok);
    } finally { mine = false; }
  }

  // ---------- 欄の枠(名前・差分の点・戻す品書き・断る文) ----------
  // b = {id, own(el,w), eff(el,w), set(el,w,v), check(kind,v)}
  function frame(b, labelKey, build) {
    const n = ++uid;
    const wrap = h(doc, 'div', { class: 'pp-row', data: { field: b.id } });
    const head = h(doc, 'div', { class: 'pp-row-head' });
    const labelEl = h(doc, 'label', { class: 'pp-label', for: `pp-c-${n}`, text: NAMES[labelKey] });
    const dot = h(doc, 'button', { type: 'button', class: 'pp-dot', hidden: true, data: { role: 'dot' }, 'aria-expanded': 'false', title: tip('resetWidth'), 'aria-label': tip('resetWidth') });
    head.append(labelEl, dot);
    const pop = h(doc, 'div', { class: 'pp-pop', hidden: true, data: { role: 'pop' } });
    const msg = h(doc, 'p', { class: 'pp-msg', role: 'alert', hidden: true, data: { role: 'msg' } });
    const ui = { id: `pp-c-${n}`, show: (t) => { msg.textContent = t || ''; msg.hidden = !t; } };
    const ctl = build(ui);
    wrap.append(head, ctl.node, pop, msg);

    const togglePop = (open) => { pop.hidden = !open; dot.setAttribute('aria-expanded', String(open)); };
    dot.addEventListener('click', () => togglePop(pop.hidden));

    function refresh() {
      const el = curEl();
      if (!el) return;
      const w = curW();
      const diff = w !== 'pc' && b.own(el, w) !== undefined;
      const lows = lowerDiffs(el, w, b.own);
      dot.hidden = !(diff || lows.length > 0);
      dot.dataset.state = diff ? 'diff' : 'low';
      wrap.classList.toggle('pp-diff', diff);
      pop.textContent = '';
      if (dot.hidden) togglePop(false);
      if (diff && !readOnly()) {
        const reset = h(doc, 'button', { type: 'button', class: 'pp-btn pp-reset', data: { role: 'reset' }, title: tip('resetWidth'), 'aria-label': tip('resetWidth') }, icon('resetWidth', doc), h(doc, 'span', { text: NAMES.resetWidth }));
        reset.addEventListener('click', () => {
          closeGroup();
          const cw = curW();
          change((e) => b.set(e, cw, undefined), undefined, true);
          ui.show('');
          togglePop(false);
        });
        pop.append(reset);
      }
      if (!readOnly()) for (const d of lows) {
        const text = `${NAMES[d.width]} ${NAMES.lkSame}`;
        const btn = h(doc, 'button', { type: 'button', class: 'pp-btn pp-same', data: { role: 'same', width: d.width }, title: `${text} (${showValue(d.value)})`, 'aria-label': text, text });
        btn.addEventListener('click', () => {
          closeGroup();
          const cw = curW();
          change((e) => b.set(e, d.width, b.eff(e, cw)), undefined, true);
          togglePop(false);
        });
        pop.append(btn);
      }
      ctl.refresh(el, w);
    }
    refreshers.push(refresh);
    return { wrap, refresh, ctl };
  }

  const styleB = (name) => ({
    id: name,
    own: (e, w) => ownValue(e, w, name),
    eff: (e, w) => effectiveValue(e, w, name),
    set: (e, w, v) => setStyle(e, w, name, v),
    check: (kind, v) => checkStyleValue(kind, name, v),
  });
  const shiftB = (key) => ({
    id: `${K.shift}/${key}`,
    own: (e, w) => shiftOwn(e, w, key),
    eff: (e, w) => shiftEffective(e, w, key),
    set: (e, w, v) => setShiftKey(e, w, key, v),
    check: (kind, v) => checkShiftValue(key, v),
  });

  // 値を入れる(確かめて、積む)。戻り {ok, text}
  function put(b, value, group) {
    const c = b.check(kindNow(), value);
    if (!c.ok) return c;
    const w = curW();
    change((e) => b.set(e, w, value), group, true);
    return { ok: true };
  }
  function nudgeInput(input, e) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return false;
    const p = parseIntText(input.value);
    if (!p.ok) return false;
    e.preventDefault();
    input.value = String((p.empty ? 0 : p.n) + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }
  const leaveOnEnter = (input) => input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); closeGroup(); } else nudgeInput(input, e); });
  const key = (node, k) => { keyed.set(k, node); node.dataset.key = k; return node; };

  // ---------- 欄の作り方(型ごと) ----------
  function selectField(name) {
    const spec = STYLE_NAMES.get(name);
    const b = styleB(name);
    return frame(b, LABEL_KEY[name], (ui) => {
      const sel = key(h(doc, 'select', { id: ui.id, class: 'pp-select' }), name);
      sel.append(h(doc, 'option', { value: '', text: NAMES.lkUnset }));
      spec[K.schoices].forEach((v, i) => sel.append(h(doc, 'option', { value: String(i), text: name === K.fweight ? NAMES[WEIGHT_NAME[v]] : String(v) })));
      sel.addEventListener('change', () => {
        const v = sel.value === '' ? undefined : spec[K.schoices][Number(sel.value)];
        const r = put(b, v);
        ui.show(r.ok ? '' : r.text);
      });
      return {
        node: sel,
        refresh(el, w) {
          if (focused(sel)) return;
          const v = effectiveValue(el, w, name);
          const i = v === undefined ? -1 : spec[K.schoices].indexOf(v);
          sel.value = i < 0 ? '' : String(i);
        },
      };
    });
  }

  // ---------- 字の形(書き戻し 2 の 2-3)。押すと開く一覧。選んでも開いたまま ----------
  function faceField() {
    const b = styleB(K.face);
    return frame(b, LABEL_KEY[K.face], (ui) => {
      const fl = createFontList({
        doc, h, key, scope: 'el', id: ui.id, state: faceState.el, fontBytes, show: ui.show,
        current: () => { const e = curEl(); return e ? effectiveValue(e, curW(), K.face) : undefined; },
        pick: (v) => { closeGroup(); return put(b, v); },
        sameName: NOTICES.fnSame,
        sameSub: () => faceName(siteFace(siteNow())) || NAMES.fnStd,
      });
      return { node: fl.node, refresh() { fl.refresh(); } };
    });
  }
  // サイト全体の字の形(ページのいちばん外の箱を選んだ時に出す)。幅ごとの差分は無い
  function siteFaceField() {
    const n = ++uid;
    const wrap = h(doc, 'div', { class: 'pp-row', data: { field: 'site/face' } });
    const head = h(doc, 'div', { class: 'pp-row-head' }, h(doc, 'label', { class: 'pp-label', for: `pp-c-${n}`, text: NAMES.lkFace }));
    const msg = h(doc, 'p', { class: 'pp-msg', role: 'alert', hidden: true, data: { role: 'msg' } });
    const show = (t) => { msg.textContent = t || ''; msg.hidden = !t; };
    const fl = createFontList({
      doc, h, key, scope: 'site', id: `pp-c-${n}`, state: faceState.site, fontBytes, show,
      current: () => siteFace(siteNow()),
      pick: (v) => {
        closeGroup();
        const c = checkSiteFace(v);
        if (!c.ok) return c;
        if (readOnly() || siteFace(siteNow()) === v) return { ok: true }; // 同じ値: 何も積まない
        mine = true;
        try { studio.change((d) => { setSiteFace(d, v); }); } finally { mine = false; }
        return { ok: true };
      },
      sameName: NAMES.fnStd,
      sameSub: () => '',
    });
    wrap.append(head, fl.node, msg);
    refreshers.push(() => fl.refresh());
    return wrap;
  }

  function numberInput(ui, b, { group, allowEmpty }) {
    const input = key(h(doc, 'input', { id: ui.id, type: 'text', inputmode: 'numeric', autocomplete: 'off', class: 'pp-num' }), b.id);
    let bad = false;
    input.addEventListener('input', () => {
      const p = parseIntText(input.value);
      if (!p.ok) { bad = true; ui.show(p.text); return; }
      if (p.empty) {
        bad = false; ui.show('');
        if (allowEmpty) put(b, undefined, group);
        return;
      }
      const r = put(b, p.n, group);
      bad = !r.ok;
      ui.show(r.ok ? '' : r.text);
    });
    input.addEventListener('change', closeGroup);
    input.addEventListener('blur', () => { closeGroup(); if (bad) { bad = false; refreshAll(); } }); // 入らなかった値は、いまの値に戻して見せる(断る文は残す)
    leaveOnEnter(input);
    return input;
  }
  function numberField(labelKey, b, allowEmpty) {
    return frame(b, labelKey, (ui) => {
      const input = numberInput(ui, b, { group: b.id, allowEmpty });
      return {
        node: input,
        refresh(el, w) {
          if (focused(input)) return;
          const v = b.eff(el, w);
          input.value = v === undefined ? '' : String(v);
        },
      };
    });
  }

  // 余白: 上 右 下 左
  function edgeField(name) {
    const b = styleB(name);
    const FACES = ['top', 'lkRight', 'lkBottom', 'left'];
    return frame(b, LABEL_KEY[name], (ui) => {
      const ins = FACES.map((f, i) => key(h(doc, 'input', { id: i === 0 ? ui.id : undefined, type: 'text', inputmode: 'numeric', autocomplete: 'off', class: 'pp-num pp-edge', title: `${NAMES[LABEL_KEY[name]]} ${NAMES[f]}`, 'aria-label': `${NAMES[LABEL_KEY[name]]} ${NAMES[f]}` }), `${name}-${f}`));
      const box = h(doc, 'div', { class: 'pp-edges' });
      ins.forEach((x, i) => box.append(h(doc, 'span', { class: 'pp-edge-cell' }, h(doc, 'span', { class: 'pp-edge-name', text: NAMES[FACES[i]] }), x)));
      const send = () => {
        const cells = ins.map((x) => parseIntText(x.value));
        const badCell = cells.find((c) => !c.ok);
        if (badCell) { ui.show(rangeText(0, LIMITS[K.margin][1])); return; }
        if (cells.every((c) => c.empty)) { const r = put(b, undefined, name); ui.show(r.ok ? '' : r.text); return; }
        const r = put(b, cells.map((c) => (c.empty ? 0 : c.n)), name);
        ui.show(r.ok ? '' : r.text);
      };
      for (const x of ins) {
        x.addEventListener('input', send);
        x.addEventListener('change', closeGroup);
        x.addEventListener('blur', () => { closeGroup(); refreshAll(); });
        leaveOnEnter(x);
      }
      return {
        node: box,
        refresh(el, w) {
          const v = effectiveValue(el, w, name);
          ins.forEach((x, i) => { if (!focused(x)) x.value = Array.isArray(v) ? String(v[i]) : ''; });
        },
      };
    });
  }

  // 色: #RRGGBB と、色の選び窓
  function colorField(name) {
    const b = styleB(name);
    return frame(b, LABEL_KEY[name], (ui) => {
      const hex = key(h(doc, 'input', { id: ui.id, type: 'text', autocomplete: 'off', class: 'pp-num pp-hex', placeholder: '#RRGGBB' }), name);
      const pick = key(h(doc, 'input', { type: 'color', class: 'pp-color', title: NAMES[LABEL_KEY[name]], 'aria-label': NAMES[LABEL_KEY[name]] }), `${name}-pick`);
      const box = h(doc, 'div', { class: 'pp-pair' }, hex, pick);
      hex.addEventListener('input', () => {
        const t = normalizeColor(hex.value);
        if (t === '') { put(b, undefined, name); ui.show(''); return; }
        if (!/^#[0-9A-Fa-f]{6}$/.test(t)) return; // 打っている途中。やめた時(change)に知らせる
        const r = put(b, t, name);
        ui.show(r.ok ? '' : r.text);
      });
      hex.addEventListener('change', () => {
        closeGroup();
        const t = normalizeColor(hex.value);
        if (t !== '' && !/^#[0-9A-Fa-f]{6}$/.test(t)) { refreshAll(); ui.show(NOTICES.lkBadColor); }
      });
      hex.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); closeGroup(); } });
      pick.addEventListener('input', () => { const r = put(b, pick.value, name); ui.show(r.ok ? '' : r.text); });
      pick.addEventListener('change', closeGroup);
      return {
        node: box,
        refresh(el, w) {
          const v = effectiveValue(el, w, name);
          if (!focused(hex)) hex.value = typeof v === 'string' ? v : '';
          if (!focused(pick)) pick.value = typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v) ? v.toLowerCase() : '#ffffff';
        },
      };
    });
  }

  // ---------- 形(書き戻し 2 の 2-2): 8 つの小さい絵が並び、押すと変わる。1 回押す = 1 回の「戻す」 ----------
  function shapeField() {
    const wrap = h(doc, 'div', { class: 'pp-row', data: { field: K.shapeK } });
    const box = h(doc, 'div', { class: 'pp-shapes', role: 'group', 'aria-label': NAMES.lkShape });
    const msg = h(doc, 'p', { class: 'pp-msg', role: 'alert', hidden: true, data: { role: 'msg' } });
    const show = (t) => { msg.textContent = t || ''; msg.hidden = !t; };
    const btns = SHAPE_IDS.map((id, i) => {
      const name = NAMES[`sh${id.charAt(0).toUpperCase()}${id.slice(1)}`];
      const b = key(h(doc, 'button', { type: 'button', class: 'pp-shape', data: { shape: id }, title: name, 'aria-label': name, 'aria-pressed': 'false' },
        h(doc, 'span', { class: 'v4-shape-ic', data: { shape: id }, 'aria-hidden': 'true' })), `shape-${id}`);
      b.addEventListener('click', () => {
        closeGroup();
        const v = SHAPE_NAMES[i];
        const c = checkStyleValue(kindNow(), K.shapeK, v);
        if (!c.ok) { show(c.text); return; }
        if (shapeIndex(curEl()) === i) { show(''); return; } // 同じ形: 何も積まない
        change((e) => { setShape(e, v); }, undefined, true);
        show('');
      });
      return b;
    });
    box.append(...btns);
    wrap.append(box, msg);
    refreshers.push(() => {
      const el = curEl();
      if (!el) return;
      const cur = shapeIndex(el);
      btns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === cur)));
    });
    return { wrap };
  }

  // ---------- 中身(字・見出しの段・説明・絵・リンク)。どの幅でも同じ ----------
  function contentFrame(labelKey, build) {
    const n = ++uid;
    const wrap = h(doc, 'div', { class: 'pp-row', data: { field: `content/${labelKey}` } });
    const msg = h(doc, 'p', { class: 'pp-msg', role: 'alert', hidden: true, data: { role: 'msg' } });
    const ui = { id: `pp-c-${n}`, show: (t) => { msg.textContent = t || ''; msg.hidden = !t; } };
    const ctl = build(ui);
    wrap.append(h(doc, 'div', { class: 'pp-row-head' }, h(doc, 'label', { class: 'pp-label', for: ui.id, text: NAMES[labelKey] })), ctl.node, msg);
    refreshers.push(() => { const el = curEl(); if (el) ctl.refresh(el); });
    return wrap;
  }
  function putContent(k, value, group) {
    const c = checkContentValue(siteNow(), curEl(), k, value);
    if (!c.ok) return c;
    change((e) => setContent(e, k, value), group);
    return { ok: true };
  }
  function textContentField(labelKey, k, multiline) {
    return contentFrame(labelKey, (ui) => {
      const input = multiline
        ? h(doc, 'textarea', { id: ui.id, rows: 3, class: 'pp-num pp-textarea' })
        : h(doc, 'input', { id: ui.id, type: 'text', autocomplete: 'off', class: 'pp-num' });
      key(input, `content-${labelKey}`);
      input.addEventListener('input', () => { const r = putContent(k, input.value, `content-${labelKey}`); ui.show(r.ok ? '' : r.text); });
      input.addEventListener('change', closeGroup);
      input.addEventListener('blur', closeGroup);
      if (!multiline) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); closeGroup(); } });
      return {
        node: input,
        refresh(el) {
          if (focused(input)) return;
          const v = el[K.content] && el[K.content][k];
          input.value = typeof v === 'string' ? v : '';
          if (k === K.alt) ui.show(input.value === '' ? NOTICES.lkAltEmpty : '');
        },
      };
    });
  }
  function headingField() {
    return contentFrame('lkHeading', (ui) => {
      const sel = key(h(doc, 'select', { id: ui.id, class: 'pp-select' }), 'content-heading');
      for (const [v, nameKey] of Object.entries(HEADINGS)) sel.append(h(doc, 'option', { value: v, text: NAMES[nameKey] }));
      sel.addEventListener('change', () => { const r = putContent(K.heading, sel.value); ui.show(r.ok ? '' : r.text); });
      return { node: sel, refresh(el) { if (!focused(sel)) sel.value = el[K.content] && has(HEADINGS, el[K.content][K.heading]) ? el[K.content][K.heading] : 'p'; } };
    });
  }
  function assetField() {
    return contentFrame('image', (ui) => {
      const sel = key(h(doc, 'select', { id: ui.id, class: 'pp-select' }), 'content-asset');
      const rebuild = (el) => {
        const site = siteNow();
        sel.textContent = '';
        const cur = el[K.content] && el[K.content][K.asset];
        const rows = (site[K.assets] || []).filter((a) => !a[K.hidden] || cur === a.id);
        for (const a of rows) sel.append(h(doc, 'option', { value: a.id, text: a[K.orig] || a.id }));
        if (cur && !rows.some((a) => a.id === cur)) sel.append(h(doc, 'option', { value: cur, text: NAMES.lkMissing }));
        ui.show(rows.length ? '' : NOTICES.lkNoAssets);
      };
      sel.addEventListener('change', () => { const r = putContent(K.asset, sel.value); ui.show(r.ok ? '' : r.text); });
      return { node: sel, refresh(el) { if (focused(sel)) return; rebuild(el); sel.value = el[K.content] && el[K.content][K.asset] ? el[K.content][K.asset] : ''; } };
    });
  }
  function linkField() {
    return contentFrame('lkLink', (ui) => {
      const kind = key(h(doc, 'select', { id: ui.id, class: 'pp-select' }), 'content-link-kind');
      const KINDS = [['none', 'lkNoLink', null], ['page', 'pages', K.lpage], ['box', 'lkToAnchor', K.lbox], ['ext', 'lkExternal', K.lext]];
      for (const [v, nameKey] of KINDS) kind.append(h(doc, 'option', { value: v, text: NAMES[nameKey] }));
      const target = key(h(doc, 'select', { class: 'pp-select', title: NAMES.lkTarget, 'aria-label': NAMES.lkTarget }), 'content-link-target');
      const url = key(h(doc, 'input', { type: 'text', autocomplete: 'off', class: 'pp-num', placeholder: 'https://  mailto:', title: NAMES.lkExternal, 'aria-label': NAMES.lkExternal }), 'content-link-ext');
      const tabBox = key(h(doc, 'input', { type: 'checkbox', class: 'pp-check' }), 'content-link-tab');
      const tabRow = h(doc, 'label', { class: 'pp-checkrow' }, tabBox, h(doc, 'span', { text: NAMES.lkNewTab }));
      const box = h(doc, 'div', { class: 'pp-stack' }, kind, target, url, tabRow);
      const extLink = (t) => (tabBox.checked ? { [K.lext]: t, [K.newTab]: true } : { [K.lext]: t });
      tabBox.addEventListener('change', () => { const t = url.value.trim(); if (t && checkLink({ [K.lext]: t }).ok) { const r = putContent(K.link, extLink(t)); ui.show(r.ok ? '' : r.text); } });
      const kindKey = () => (KINDS.find((x) => x[0] === kind.value) || [])[2] || null;
      const options = (el) => {
        const site = siteNow();
        target.textContent = '';
        let count = 0;
        if (kind.value === 'page') for (const p of site[K.pages]) { target.append(h(doc, 'option', { value: p.id, text: p[K.pname] })); count++; }
        if (kind.value === 'box') { // 飛び先(第 4 版 11 章): 名前を付けた物だけ。ページの物は、全部のページの名前(今のページが先)
          const ws = wsSel(); // 作業スペースの物は、その物の木の中だけ(ページの同じ id の物と取り違えない)
          const root = ws ? findWsRoot(site, ws.item) : null;
          const pg = ws ? null : findPageOf(site, el.id);
          const named = (x) => typeof x[K.anchor] === 'string' && x[K.anchor] !== '';
          if (root) walkElements(root, (x) => { if (named(x)) { target.append(h(doc, 'option', { value: x.id, text: `#${x[K.anchor]}` })); count++; } });
          if (pg) {
            const order = [pg, ...site[K.pages].filter((p) => p !== pg)];
            for (const p of order) walkElements(p[K.content], (x) => { if (named(x)) { target.append(h(doc, 'option', { value: x.id, text: p === pg ? `#${x[K.anchor]}` : `${p[K.pname]} #${x[K.anchor]}` })); count++; } });
          }
          const l = el[K.content] && el[K.content][K.link];
          if (isObj(l) && l[K.lbox] && ![...target.options].some((o) => o.value === l[K.lbox])) target.append(h(doc, 'option', { value: l[K.lbox], text: NAMES.lkMissing })); // 名前の無い(昔の)行き先・消えた行き先
        }
        return count;
      };
      const show = () => { target.hidden = !(kind.value === 'page' || kind.value === 'box'); url.hidden = kind.value !== 'ext'; tabRow.hidden = kind.value !== 'ext'; };
      kind.addEventListener('change', () => {
        const el = curEl();
        if (!el) return;
        show();
        const count = options(el);
        if (kind.value === 'none') { const r = putContent(K.link, null); ui.show(r.ok ? '' : r.text); return; }
        if (kind.value === 'ext') { ui.show(''); if (typeof url.focus === 'function') url.focus(); return; } // 先の字が正しくなるまで、書かない
        if (!count) { ui.show(kind.value === 'box' ? NOTICES.lkNoAnchor : NOTICES.lkNoPageLink); return; }
        const r = putContent(K.link, { [kindKey()]: target.value });
        ui.show(r.ok ? '' : r.text);
      });
      target.addEventListener('change', () => { const r = putContent(K.link, { [kindKey()]: target.value }); ui.show(r.ok ? '' : r.text); });
      url.addEventListener('input', () => {
        const t = url.value.trim();
        if (t === '') return;
        if (checkLink({ [K.lext]: t }).ok) { const r = putContent(K.link, extLink(t), 'content-link'); ui.show(r.ok ? '' : r.text); }
      });
      url.addEventListener('change', () => {
        closeGroup();
        const t = url.value.trim();
        if (t === '') { const r = putContent(K.link, null); ui.show(r.ok ? '' : r.text); return; }
        ui.show(checkLink({ [K.lext]: t }).ok ? '' : NOTICES.lkBadLink);
      });
      url.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); url.dispatchEvent(new Event('change')); } });
      return {
        node: box,
        refresh(el) {
          if (focused(url) || focused(kind) || focused(target)) return;
          const l = el[K.content] && el[K.content][K.link];
          const lk = isObj(l) ? Object.keys(l)[0] : '';
          kind.value = lk === K.lpage ? 'page' : lk === K.lbox ? 'box' : lk === K.lext ? 'ext' : 'none';
          show();
          options(el);
          if (lk === K.lpage || lk === K.lbox) target.value = l[lk];
          url.value = lk === K.lext ? l[lk] : '';
          tabBox.checked = lk === K.lext && l[K.newTab] === true;
        },
      };
    });
  }

  // ---------- 飛び先の名前(第 4 版 11 章)。どの種類にも付けられる。ページ(作業スペースの物)の中で重ならない ----------
  function anchorField() {
    return contentFrame('lkAnchor', (ui) => {
      const input = key(h(doc, 'input', { id: ui.id, type: 'text', autocomplete: 'off', spellcheck: 'false', class: 'pp-num', placeholder: 'menu', maxlength: '32' }), 'content-anchor');
      const treeRoot = () => { const site = siteNow(); const ws = wsSel(); if (ws) return findWsRoot(site, ws.item); const pg = findPageOf(site, curId()); return pg ? pg[K.content] : null; };
      const linkedTo = (id) => { let n = 0; for (const p of siteNow()[K.pages]) walkElements(p[K.content], (x) => { const l = x[K.content] && x[K.content][K.link]; if (isObj(l) && l[K.lbox] === id) n++; }); return n; };
      const apply = () => {
        const el = curEl();
        if (!el) return;
        const t = input.value.trim();
        const was = typeof el[K.anchor] === 'string' ? el[K.anchor] : '';
        if (t === was) { ui.show(''); return; }
        if (t !== '' && !ANCHOR.test(t)) { ui.show(NOTICES.anBad); return; }
        if (t !== '') {
          let dup = false;
          walkElements(treeRoot(), (x) => { if (x.id !== el.id && x[K.anchor] === t) dup = true; });
          if (dup) { ui.show(NOTICES.anDup); return; }
        }
        change((e) => { if (t === '') delete e[K.anchor]; else e[K.anchor] = t; });
        // 名前を外した時: この物を指すリンクは行き先を失う(箱は今までどおり id で行けるので、箱でない物だけ)
        const cut = t === '' && el[K.kind] !== 'box' ? linkedTo(el.id) : 0;
        ui.show(cut ? NOTICES.anCut : '');
      };
      input.addEventListener('change', apply);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } });
      return {
        node: input,
        refresh(el) { if (!focused(input)) input.value = typeof el[K.anchor] === 'string' ? el[K.anchor] : ''; },
      };
    });
  }

  // ---------- ずらす・重なり ----------
  function shiftBlock() {
    const parts = [];
    parts.push(numberField('lkX', shiftB(K.x), false).wrap);
    parts.push(numberField('lkY', shiftB(K.y), false).wrap);
    parts.push(numberField('layer', shiftB(K.layer), false).wrap);
    const row = h(doc, 'div', { class: 'pp-btnrow' });
    const mk = (role, nameKey, iconKey) => {
      const t = iconKey ? tip(iconKey) : NAMES[nameKey];
      return h(doc, 'button', { type: 'button', class: 'pp-btn', data: { role }, title: t, 'aria-label': t }, iconKey ? icon(iconKey, doc) : null, h(doc, 'span', { text: NAMES[nameKey] }));
    };
    const front = mk('front', 'front', 'front');
    const back = mk('back', 'back', 'back');
    const none = mk('noshift', 'lkNoShift', null);
    row.append(front, back, none);
    const msg = h(doc, 'p', { class: 'pp-msg', role: 'alert', hidden: true, data: { role: 'shift-msg' } });
    const clip = h(doc, 'p', { class: 'pp-warn', role: 'status', hidden: true, data: { role: 'clip' }, text: NOTICES.lkClip });
    const doNudge = (delta) => {
      const e = curEl();
      if (!e) return;
      const w = curW();
      const r = nudgeShift(e, w, delta);
      msg.textContent = r.ok ? '' : r.text; msg.hidden = r.ok;
      if (!r.ok) return;
      closeGroup();
      change((x) => applyShiftValues(x, w, r.values), undefined, true);
    };
    front.addEventListener('click', () => doNudge({ [K.layer]: 1 }));
    back.addEventListener('click', () => doNudge({ [K.layer]: -1 }));
    none.addEventListener('click', () => { closeGroup(); const w = curW(); change((x) => clearShift(x, w)); msg.hidden = true; });
    parts.push(row, msg, clip);
    refreshers.push(() => {
      const e = curEl();
      if (!e) return;
      const w = curW();
      clip.hidden = !maybeClipped(e, w, studio.width().px);
      const any = SHIFT_KEYS.some((k) => shiftEffective(e, w, k) !== 0);
      none.disabled = !any || readOnly();
      front.disabled = back.disabled = readOnly();
    });
    return parts;
  }

  // ---------- 全体 ----------
  // hasValues() = その組に値が入っているか(入っていれば見出しに点の印)
  function group(id, nameKey, kids, kind, hasValues, title) {
    const d = h(doc, 'details', { class: 'pp-group', data: { group: id } });
    d.open = userOpen.has(id) ? userOpen.get(id) : oftenOpen(kind, id);
    const sum = h(doc, 'summary', { class: 'pp-group-title', text: title || NAMES[nameKey] });
    // 手で押した時だけおぼえる(組み立てで d.open を入れた時の toggle は数えない)
    sum.addEventListener('click', () => { setTimeout(() => userOpen.set(id, d.open), 0); });
    const mark = h(doc, 'span', { class: 'pp-group-mark', hidden: true, data: { role: 'group-mark' } });
    sum.append(mark);
    if (typeof hasValues === 'function') refreshers.push(() => { const e = curEl(); mark.hidden = !(e && hasValues(e, curW())); });
    d.append(sum);
    const body = h(doc, 'div', { class: 'pp-group-body' });
    for (const k of kids) body.append(k);
    d.append(body);
    return d;
  }
  const note = (text, cls) => h(doc, 'p', { class: cls, text, role: cls === 'pp-error' ? 'alert' : 'status' });

  function build() {
    const focusKey = doc.activeElement && doc.activeElement.dataset ? doc.activeElement.dataset.key : null;
    root.textContent = '';
    refreshers = [];
    keyed = new Map();
    const site = siteNow();
    const id = curId();
    root.hidden = false;
    if (!site || !id) {
      if (hosted) root.hidden = true; else root.append(note(NOTICES.lkNoSelect, 'pp-empty'));
      sig = signature();
      return;
    }
    const el = findCur(site, id);
    if (!el) { root.append(note(NOTICES.lkNotFound, 'pp-error')); sig = signature(); return; }
    const kind = el[K.kind];
    const w = curW();
    if (w !== 'pc') root.append(note(NOTICE_FNS.widthOnly[0](w), 'pp-hint'));
    if (readOnly()) root.append(note(NOTICES.readOnly, 'pp-hint'));
    const fs = h(doc, 'fieldset', { class: 'pp-fieldset' });
    fs.disabled = readOnly();
    root.append(fs);

    const content = [];
    if (kind === 'text') content.push(textContentField('lkText', K.text, true), headingField(), linkField());
    if (kind === 'button') content.push(textContentField('lkText', K.text, false), linkField());
    if (kind === 'image') content.push(assetField(), textContentField('lkAlt', K.alt, false));
    if (kind === 'video' || kind === 'form' || kind === 'field') content.push(...partFields({ doc, h, contentFrame, change, curEl, siteNow, key, focused, closeGroup, rebuild: () => setTimeout(build, 0) }, kind)); // 第 4 版 11 章
    if (!(findPageOf(site, id) && findPageOf(site, id)[K.content] && findPageOf(site, id)[K.content].id === id)) content.push(anchorField()); // ページのいちばん上の箱は、ページそのもの
    const isPageRoot = !!(findPageOf(site, id) && findPageOf(site, id)[K.content] && findPageOf(site, id)[K.content].id === id);
    // ページのいちばん外の箱: サイト全体の字の形(書き戻し 2 の 2-3)
    if (isPageRoot) fs.append(group('siteface', 'lkFace', [siteFaceField()], kind, () => siteFace(siteNow()) !== undefined, NOTICES.fnSite));
    if (content.length) fs.append(group('content', 'lkContent', content, kind));

    for (const s of fieldsFor(kind)) {
      const kids = s.fields.map((n) => {
        const spec = STYLE_NAMES.get(n);
        if (n === K.shapeK) return shapeField().wrap;
        if (n === K.face) return faceField().wrap;
        if (spec[K.stype] === K.tedge) return edgeField(n).wrap;
        if (spec[K.stype] === K.tcolor) return colorField(n).wrap;
        if (spec[K.stype] === K.tnum) return numberField(LABEL_KEY[n], styleB(n), true).wrap;
        return selectField(n).wrap;
      });
      const g = group(s.id, s.name, kids, kind, (e, ww) => (s.id === 'shape' ? shapeIndex(e) > 0 : s.fields.some((n) => effectiveValue(e, ww, n) !== undefined)));
      fs.append(g);
      // 形が四角以外の間は、丸み・影の欄を出さない(10-5)。組の欄が全部かくれたら、組ごと出さない
      if (s.fields.some((n) => SHAPE_HIDES.includes(n))) refreshers.push(() => {
        const e = curEl();
        if (!e) return;
        let shown = 0;
        s.fields.forEach((n, i) => { const hide = hiddenByShape(e, n); kids[i].hidden = hide; if (!hide) shown++; });
        g.hidden = shown === 0;
      });
    }
    fs.append(group('shift', 'shift', shiftBlock(), kind, (e, ww) => SHIFT_KEYS.some((k) => shiftEffective(e, ww, k) !== 0)));
    refreshAll();
    sig = signature();
    if (focusKey && keyed.has(focusKey)) { const t = keyed.get(focusKey); if (!t.disabled && typeof t.focus === 'function') t.focus(); }
  }

  function refreshAll() { for (const f of refreshers) { try { f(); } catch { /* 1 つの欄の失敗で止めない */ } } }

  const off = studio.on((e) => {
    if (!e || e.type === 'save' || e.type === 'pane' || e.type === 'export') return;
    if (e.type === 'site') {
      if (mine) { refreshAll(); sig = signature(); return; }
      if (signature() === sig) return;
    }
    build();
  });

  build();
  return {
    rebuild: build,
    state: () => ({ selected: curId(), width: curW() }),
    unmount() { if (typeof off === 'function') off(); if (typeof removeSurface === 'function') removeSurface(); root.remove(); },
  };
}
