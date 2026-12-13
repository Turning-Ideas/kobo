// public/v4/motion-panel.js : 右の欄の 2 つ目の札「動き」(設計書 第 4 版 4-2・7-3 の W19-1。単位 W19)
// 選んでいる物に当たっているテンプレートの項目を、名簿(shared/kits.mjs)の「項目」から欄にして出す。
// 上の方は、画面なしで試せる「決まり」(Node の試験 tests/v4-kits.test.mjs が動かす)。mount を呼んだ時だけ画面に触れる。
// 守る事: この中の JS に日本語を直接書かない(コメントは可)。画面の字は words.mjs から。サイトの値の日本語の名前は、下の K の表と RECIPES に \uXXXX で持つ。
//   サイトの値の言葉(項目の名前・選べる物)は、名簿のものをそのまま textContent で出す(自分では決めない)。
//   innerHTML は使わない。style 属性・style タグを書かない。値は名簿の範囲だけ(外は断る)。
//
// ■ 行ごとの「どこへ何を書けば当たるか」の表 = RECIPES
//   at: 'motion' = 要素の「動き」/ 'look' = 要素の「見た目」の pc(PC の見た目に書く。ほかの幅へは書かない)
//   map: 名簿の項目の名前 -> サイトに書く名前   main: 当てる時に最初に書く項目   lead: 名簿の項目に無いが、主になる動きの名前(スクロール)
//   fix: 当てる時に決まった値で書く物(背景の絵の 4 種・紙吹雪)   only: その項目を出す部品の種類   not: 一緒に置けない名前   family: 同じ場所の仲間(1 つだけ)
//   どの種類の物に当てられるか: look の時は model の STYLE_NAMES の「使える部品」から出す。motion の時は、決まった形(kit)以外ならどれでも。

import { MOTION_NAMES, STYLE_NAMES, walkElements } from '../shared/model.mjs';
import { KIT_ROWS, resolveValues, kitRowFor } from '../shared/kits.mjs';
import { NAMES, NOTICES, NOTICE_FNS, KIT_IDS } from './words.mjs';
import { icon } from './icons.mjs';

// サイトの値・名簿の日本語の名前(コメントが読み方)
export const K = {
  motion: '\u52d5\u304d',
  look: '\u898b\u305f\u76ee',
  pc: 'pc',
  kids: '\u5b50',
  body: '\u4e2d\u8eab',
  vals: '\u5024',
  kind: '\u7a2e\u985e',
  pages: '\u30da\u30fc\u30b8',
  sect: '\u533a\u5206',
  part: '\u90e8\u54c1',
  type: '\u578b',
  items: '\u9805\u76ee',
  iname: '\u540d\u524d',
  opts: '\u9078\u3079\u308b\u7269',
  range: '\u7bc4\u56f2',
  chars: '\u5b57\u6570',
  dflt: '\u65e2\u5b9a',
  only: '\u4f7f\u3048\u308b\u90e8\u54c1',
  tChoice: '\u9078\u3076',
  tInt: '\u6574\u6570',
  tColor: '\u8272',
  tStr: '\u5b57',
  item: '\u7a2e\u985e',
  try: '\u8a66\u3059', // canvas port name for trying a motion (app.js studio.tryMotion looks for another name, so ask the port directly when it says no)
  flip: '\u88cf\u8fd4\u3059',
  qaColor: '\u554f\u3044\u306e\u5370\u306e\u8272',
  qaCorner: '\u554f\u3044\u306e\u89d2',
  noTyping: '1\u5b57\u305a\u3064\u51fa\u308b',
  noCount: '\u6570\u304c\u5897\u3048\u308b',
};

const has = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const HEX = /^#[0-9A-Fa-f]{6}$/;

// ---------- 行ごとの表 ----------
const CANVAS_MAP = { '\u82722': '\u80cc\u666f\u7d75\u306e\u82722', '\u6570': '\u80cc\u666f\u7d75\u306e\u6570', '\u901f\u3055': '\u80cc\u666f\u7d75\u306e\u901f\u3055' };
export const RECIPES = Object.freeze({
  kitReveal: { at: 'motion', main: '\u7a2e\u985e', map: { '\u7a2e\u985e': '\u51fa\u3066\u304f\u308b', '\u9045\u3089\u305b\u308b': '\u9045\u3089\u305b\u308b', '\u6642\u9593': '\u6642\u9593', '\u9806\u756a': '\u9806\u756a' }, only: { '\u9806\u756a': 'box' } },
  kitScroll: { at: 'motion', lead: '\u30b9\u30af\u30ed\u30fc\u30eb', map: { '\u5f37\u3055': '\u5f37\u3055' } },
  kitHoverCard: { at: 'look', main: '\u7a2e\u985e', map: { '\u7a2e\u985e': '\u3055\u308f\u308b\u3068', '\u901f\u3055': '\u3055\u308f\u308b\u901f\u3055', '\u67a0\u306e\u8272': '\u67a0\u306e\u8272' } },
  kitButtonFeel: { at: 'look', main: '\u7a2e\u985e', map: { '\u7a2e\u985e': '\u30dc\u30bf\u30f3\u306e\u3055\u308f\u308a\u65b9', '\u5149\u306e\u8272': '\u5149\u306e\u8272' } },
  kitImageFeel: { at: 'look', main: '\u7a2e\u985e', map: { '\u7a2e\u985e': '\u7d75\u306e\u3055\u308f\u308a\u65b9', '\u5f37\u3055': '\u7d75\u306e\u5f37\u3055' } },
  kitTextFx: { at: 'look', main: '\u7a2e\u985e', map: { '\u7a2e\u985e': '\u6587\u5b57\u306e\u52d5\u304d', '\u82722': '\u6587\u5b57\u306e\u82722', '\u901f\u3055': '\u6587\u5b57\u306e\u901f\u3055' } },
  kitBackdrop: { at: 'look', main: '\u7a2e\u985e', map: { '\u7a2e\u985e': '\u80cc\u666f\u306e\u52d5\u304d', '\u82722': '\u80cc\u666f\u306e\u82722', '\u901f\u3055': '\u80cc\u666f\u306e\u901f\u3055', '\u5411\u304d': '\u80cc\u666f\u306e\u5411\u304d' } },
  kitMarquee: { at: 'look', main: '\u5411\u304d', map: { '\u901f\u3055': '\u5e2f\u306e\u6bce\u79d2', '\u5411\u304d': '\u6d41\u308c\u308b\u5e2f', '\u30b9\u30de\u30db\u306e\u5411\u304d': '\u30b9\u30de\u30db\u306e\u5e2f', '\u4e57\u305b\u308b\u3068\u6b62\u307e\u308b': '\u4e57\u305b\u308b\u3068\u6b62\u307e\u308b' } },
  kitCountUp: { at: 'look', main: '\u7d42\u308f\u308a\u306e\u6570', map: { '\u7d42\u308f\u308a\u306e\u6570': '\u6570\u304c\u5897\u3048\u308b', '\u6642\u9593': '\u6570\u306e\u6642\u9593', '\u524d': '\u6570\u306e\u524d', '\u5f8c': '\u6570\u306e\u5f8c' }, not: ['1\u5b57\u305a\u3064\u51fa\u308b'] },
  kitTyping: { at: 'look', main: '\u901f\u3055', map: { '\u901f\u3055': '1\u5b57\u305a\u3064\u51fa\u308b' }, not: ['\u6570\u304c\u5897\u3048\u308b'] },
  kitQa: { at: 'look', main: '\u5370\u306e\u8272', map: { '\u5370\u306e\u8272': '\u554f\u3044\u306e\u5370\u306e\u8272', '\u89d2': '\u554f\u3044\u306e\u89d2' } },
  kitCarousel: { at: 'look', main: '\u9001\u308a\u65b9', map: { '\u9001\u308a\u65b9': '\u6a2a\u306b\u9001\u308b', '\u9593\u9694': '\u9001\u308b\u9593\u9694', '\u70b9\u306e\u8272': '\u70b9\u306e\u8272', '\u5411\u304d': '\u9001\u308b\u5411\u304d', '\u898b\u3048\u308b\u6570': '\u898b\u3048\u308b\u6570', '\u9001\u308b\u901f\u3055': '\u9001\u308b\u901f\u3055', '\u4e57\u305b\u308b\u3068\u6b62\u307e\u308b': '\u4e57\u305b\u308b\u3068\u6b62\u307e\u308b' } },
  kitToggle: { at: 'look', main: '\u958b\u304d\u65b9', map: { '\u958b\u304d\u65b9': '\u3072\u3089\u304f', '\u521d\u3081\u306b\u958b\u304f': '\u521d\u3081\u306b\u958b\u304f', '\u5916\u3067\u9589\u3058\u308b': '\u5916\u3067\u9589\u3058\u308b', '\u901f\u3055': '\u3072\u3089\u304f\u901f\u3055' } },
  kitCanvasA: { at: 'look', fix: { '\u80cc\u666f\u306e\u7d75': '\u7c92' }, map: CANVAS_MAP, family: 'canvas' },
  kitCanvasB: { at: 'look', fix: { '\u80cc\u666f\u306e\u7d75': '\u3064\u306a\u3050\u70b9' }, map: CANVAS_MAP, family: 'canvas' },
  kitCanvasC: { at: 'look', fix: { '\u80cc\u666f\u306e\u7d75': '\u6ce2' }, map: CANVAS_MAP, family: 'canvas' },
  kitSeason: { at: 'look', fix: { '\u80cc\u666f\u306e\u7d75': '\u5b63\u7bc0\u306e\u7c92' }, map: { ...CANVAS_MAP, '\u5f62': '\u5b63\u7bc0\u306e\u5f62' }, family: 'canvas' },
  kitConfetti: { at: 'look', fix: { '\u7d19\u5439\u96ea': '\u898b\u3048\u305f\u3089' }, map: { '\u8272': '\u7d19\u5439\u96ea\u306e\u8272', '\u91cf': '\u7d19\u5439\u96ea\u306e\u91cf' } },
});
export const RECIPE_IDS = Object.freeze(KIT_IDS.filter((id) => Object.hasOwn(RECIPES, id)));
const CANVAS_KEYS = (() => {
  const s = new Set();
  for (const r of Object.values(RECIPES)) if (r.family === 'canvas') { Object.values(r.map).forEach((k) => s.add(k)); Object.keys(r.fix).forEach((k) => s.add(k)); }
  return [...s];
})();

export const rowOf = (id) => KIT_ROWS.find((r) => r.id === id) || null;
export const isPartId = (id) => id === 'kitProductCard' || (!!rowOf(id) && rowOf(id)[K.sect] === K.part);
export const PART_IDS = Object.freeze(KIT_IDS.filter(isPartId));
export const MOTION_IDS = Object.freeze(KIT_IDS.filter((id) => !isPartId(id)));

// ---------- 木から探す ----------
export function findEl(site, id) {
  let found = null;
  if (!site || !Array.isArray(site[K.pages]) || !id) return null;
  for (const p of site[K.pages]) if (p && isObj(p[K.body])) walkElements(p[K.body], (el) => { if (el.id === id && !found) found = el; });
  return found;
}

// ---------- 書く場所 ----------
export function keysOf(id) { // このテンプレートが使う、サイトの名前の全部
  const r = RECIPES[id];
  const out = new Set([...Object.values(r.map), ...Object.keys(r.fix || {})]);
  if (r.lead) out.add(r.lead);
  if (r.family === 'canvas') CANVAS_KEYS.forEach((k) => out.add(k));
  return [...out];
}
function mainKey(id) { const r = RECIPES[id]; return r.lead || (r.fix ? Object.keys(r.fix)[0] : r.map[r.main]); }
// どの種類の物に当てられるか。null = 決まった形(kit)以外ならどれでも
export function kindOf(id) {
  const r = RECIPES[id];
  if (!r || r.at === 'motion') return null;
  const spec = STYLE_NAMES.get(mainKey(id));
  return spec && spec[K.only] ? spec[K.only] : null;
}
export function fits(el, id) {
  if (!isObj(el) || el[K.kind] === 'kit') return false;
  const k = kindOf(id);
  return !k || el[K.kind] === k;
}
function blockOf(el, id, create) {
  if (!isObj(el)) return null;
  if (RECIPES[id].at === 'motion') {
    if (!isObj(el[K.motion])) { if (!create) return null; el[K.motion] = {}; }
    return el[K.motion];
  }
  if (!isObj(el[K.look])) { if (!create) return null; el[K.look] = {}; }
  if (!isObj(el[K.look][K.pc])) { if (!create) return null; el[K.look][K.pc] = {}; }
  return el[K.look][K.pc];
}
function tidy(el, id) { // 空になった入れものを片づける
  if (!isObj(el)) return;
  if (RECIPES[id].at === 'motion') { if (isObj(el[K.motion]) && Object.keys(el[K.motion]).length === 0) delete el[K.motion]; return; }
  if (isObj(el[K.look]) && isObj(el[K.look][K.pc]) && Object.keys(el[K.look][K.pc]).length === 0) delete el[K.look][K.pc];
  if (isObj(el[K.look]) && Object.keys(el[K.look]).length === 0) delete el[K.look];
}

// 今、この物に当たっているか(名簿の「当てる」とは別に、この欄が見る。出てくるの「今の 5 種」も当たりに数える)
export function isOn(el, id) {
  if (!RECIPES[id] || !fits(el, id)) return false;
  const b = blockOf(el, id, false);
  if (!b) return false;
  const r = RECIPES[id];
  if (r.fix) { const [k, v] = Object.entries(r.fix)[0]; return b[k] === v; }
  if (id === 'kitQa') return has(b, K.qaColor) || has(b, K.qaCorner);
  return has(b, mainKey(id));
}
// 今この物に当たっているテンプレートの id(決まった形の部品なら、その部品の id)
export function appliedIds(el) {
  if (!isObj(el)) return [];
  if (el[K.kind] === 'kit') { const row = kitRowFor(el); return row ? [row.id] : []; }
  return RECIPE_IDS.filter((id) => isOn(el, id));
}

// ---------- 項目 ----------
// その物に出す項目の並び [{name, spec, key}]。spec は名簿の項目の形。key = サイトに書く名前(部品は項目の名前そのもの)
export function fieldsFor(el, id) {
  const row = rowOf(id);
  if (!row) return [];
  if (isPartId(id)) return row[K.items].map((spec) => ({ name: spec[K.iname], spec, key: spec[K.iname] }));
  const r = RECIPES[id];
  const out = [];
  if (r.lead) {
    const spec = MOTION_NAMES.get(r.lead);
    out.push({ name: r.lead, key: r.lead, lead: true, spec: { [K.iname]: r.lead, [K.type]: K.tChoice, [K.opts]: [...spec[K.opts]], [K.dflt]: spec[K.opts][0] } });
  }
  for (const spec of row[K.items]) {
    const key = r.map[spec[K.iname]];
    if (!key) continue;
    if (r.only && r.only[spec[K.iname]] && isObj(el) && el[K.kind] !== r.only[spec[K.iname]]) continue;
    out.push({ name: spec[K.iname], spec, key });
  }
  return out;
}
export function valueOf(el, id, field) { // 欄に出す今の値(無い時は名簿の既定)
  if (isPartId(id)) {
    const raw = isObj(el) && isObj(el[K.body]) && isObj(el[K.body][K.vals]) ? el[K.body][K.vals] : {};
    return resolveValues(rowOf(id), raw)[field.name];
  }
  const b = blockOf(el, id, false);
  if (b && has(b, field.key)) return b[field.key];
  return field.spec[K.dflt];
}

// 打った値の確かめ。raw が空なら「ふだんの値に戻す」(value undefined)。戻り {ok, value} か {ok:false, text}
export function checkItem(spec, raw) {
  const t = spec[K.type];
  const s = raw === undefined || raw === null ? '' : String(raw);
  if (t === K.tChoice) {
    if (s === '') return { ok: true, value: undefined };
    return spec[K.opts].includes(raw) ? { ok: true, value: raw } : { ok: false, text: NOTICES.lkBadValue };
  }
  if (t === K.tInt) {
    const x = s.trim();
    if (x === '') return { ok: true, value: undefined };
    if (!/^-?[0-9]+$/.test(x)) return { ok: false, text: NOTICES.lkBadInt };
    const n = Number(x);
    const [lo, hi] = spec[K.range];
    if (!Number.isSafeInteger(n) || n < lo || n > hi) return { ok: false, text: NOTICE_FNS.outOfRange[0](lo, hi) };
    return { ok: true, value: n };
  }
  if (t === K.tColor) {
    const x = s.trim();
    if (x === '') return { ok: true, value: undefined };
    return HEX.test(x) ? { ok: true, value: x.toLowerCase() } : { ok: false, text: NOTICES.lkBadColor };
  }
  if (t === K.tStr) return [...s].length > spec[K.chars] ? { ok: false, text: NOTICE_FNS.lkTooLong[0](spec[K.chars]) } : { ok: true, value: s };
  return { ok: false, text: NOTICES.lkBadValue };
}

// ---------- 当てる・外す・値を変える(draft の要素を直す。戻り {ok} か {ok:false, text}) ----------
export function applyRecipe(el, id) {
  const r = RECIPES[id];
  if (!r) return { ok: false, text: NOTICES.kitNotThis };
  if (!isObj(el) || el[K.kind] === 'kit') return { ok: false, text: NOTICES.kitNotThis };
  const k = kindOf(id);
  if (k && el[K.kind] !== k) return { ok: false, text: NOTICE_FNS.kitOnlyFor[0](k) };
  const b = blockOf(el, id, true);
  for (const n of r.not || []) if (has(b, n)) { tidy(el, id); return { ok: false, text: NOTICES.kitTogether }; }
  if (r.family === 'canvas') for (const key of CANVAS_KEYS) delete b[key];
  if (r.fix) Object.assign(b, r.fix);
  else if (r.lead) { if (!has(b, r.lead)) b[r.lead] = MOTION_NAMES.get(r.lead)[K.opts][0]; }
  else if (!has(b, r.map[r.main])) b[r.map[r.main]] = rowOf(id)[K.items].find((s) => s[K.iname] === r.main)[K.dflt];
  return { ok: true };
}
export function dropRecipe(el, id) {
  if (!RECIPES[id] || !isObj(el)) return { ok: false, text: NOTICES.kitNotThis };
  const b = blockOf(el, id, false);
  if (b) for (const key of keysOf(id)) delete b[key];
  tidy(el, id);
  return { ok: true };
}
// 1 つの項目を直す。value undefined = ふだんの値に戻す(その名前を消す)。主の項目は消せない(外す印を使う)
export function setItem(el, id, name, value) {
  if (!isObj(el)) return { ok: false, text: NOTICES.lkNotFound };
  const f = fieldsFor(el, id).find((x) => x.name === name);
  if (!f) return { ok: false, text: NOTICES.kitNotThis };
  const c = checkItem(f.spec, value === undefined ? '' : value);
  if (!c.ok) return c;
  if (isPartId(id)) {
    if (!isObj(el[K.body])) return { ok: false, text: NOTICES.lkNotFound };
    if (!isObj(el[K.body][K.vals])) el[K.body][K.vals] = {};
    if (c.value === undefined) delete el[K.body][K.vals][name]; else el[K.body][K.vals][name] = c.value;
    return { ok: true };
  }
  const r = RECIPES[id];
  const isMain = f.lead || (!r.fix && r.main === name);
  if (isMain && c.value === undefined) return { ok: true }; // 主の項目は、空にしても変えない
  if (id === 'kitHoverCard' && name === K.item && c.value === K.flip && !(Array.isArray(el[K.kids]) && el[K.kids].length === 2)) return { ok: false, text: NOTICES.kitFlipTwo };
  const b = blockOf(el, id, true);
  if (c.value === undefined) delete b[f.key]; else b[f.key] = c.value;
  return { ok: true };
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
  if (!doc.querySelector('link[href$="kits-panel.css"]')) studio.css('kits-panel.css');
  const root = h(doc, 'div', { class: 'mp-root', data: { mp: 'motion' } });
  studio.right.add('motion', root);
  let mine = false;
  let sig = '';

  const curId = () => studio.selected();
  const curEl = () => findEl(studio.site.read(), curId());
  const readOnly = () => !!studio.readOnly;
  const signature = () => JSON.stringify([curId(), curEl(), readOnly()]);

  function commit(fn, group) {
    const id = curId();
    if (!id || readOnly()) return { ok: false, text: NOTICES.readOnly };
    const probe = JSON.parse(JSON.stringify(curEl()));
    const pre = fn(probe);
    if (!pre.ok) return pre;
    mine = true;
    try {
      const r = studio.change((d) => { const e = findEl(d, id); const q = fn(e); if (!q.ok) throw new Error('refused'); }, group ? { group: `kit:${id}:${group}` } : undefined);
      return r && r.ok ? { ok: true } : { ok: false, text: NOTICES.lkBadValue };
    } finally { mine = false; sig = signature(); }
  }

  // 試しに動かす。studio.tryMotion が false の時(app.js が窓の口の名前を取り違えている間)は、窓の口を直接呼ぶ。送れたら true
  function tryNow(id) {
    if (!id) return false;
    if (studio.tryMotion(id)) return true;
    const c = studio.canvas;
    return !!(c && typeof c[K.try] === 'function' && c[K.try](id));
  }

  function fieldNode(id, f, el) {
    const n = ++uid;
    const spec = f.spec;
    const wrap = h(doc, 'div', { class: 'mp-field', data: { field: f.name, kit: id } });
    const msg = h(doc, 'p', { class: 'mp-msg', role: 'alert', hidden: true, data: { role: 'msg' } });
    const show = (t) => { msg.textContent = t || ''; msg.hidden = !t; };
    wrap.append(h(doc, 'label', { class: 'mp-label', for: `mp-c-${n}`, text: f.name }));
    const cur = valueOf(el, id, f);
    const t = spec[K.type];
    if (t === K.tChoice) {
      const sel = h(doc, 'select', { id: `mp-c-${n}`, class: 'mp-input mp-select', data: { key: f.name } });
      for (const v of spec[K.opts]) sel.append(h(doc, 'option', { value: v, text: String(v) }));
      sel.value = String(cur);
      sel.addEventListener('change', () => {
        const r = commit((e) => setItem(e, id, f.name, sel.value));
        if (!r.ok) { show(r.text); sel.value = String(valueOf(curEl(), id, f)); return; }
        show('');
        render();
      });
      wrap.append(sel);
    } else if (t === K.tColor) {
      const hex = h(doc, 'input', { id: `mp-c-${n}`, type: 'text', autocomplete: 'off', class: 'mp-input mp-hex', placeholder: '#RRGGBB', data: { key: f.name } });
      const pick = h(doc, 'input', { type: 'color', class: 'mp-color', 'aria-label': f.name, data: { key: `${f.name}-pick` } });
      hex.value = String(cur);
      pick.value = HEX.test(String(cur)) ? String(cur).toLowerCase() : '#ffffff';
      const put = (text, from) => {
        const c = checkItem(spec, text);
        if (!c.ok || c.value === undefined) return; // 打っている途中。やめた時(change)に知らせる
        const r = commit((e) => setItem(e, id, f.name, c.value), f.name);
        show(r.ok ? '' : r.text);
        if (r.ok && from === 'hex') pick.value = c.value;
        if (r.ok && from === 'pick') hex.value = c.value;
      };
      hex.addEventListener('input', () => put(hex.value, 'hex'));
      hex.addEventListener('change', () => { studio.closeGroup(); const c = checkItem(spec, hex.value); if (!c.ok) show(c.text); });
      hex.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); studio.closeGroup(); } });
      pick.addEventListener('input', () => put(pick.value, 'pick'));
      pick.addEventListener('change', () => studio.closeGroup());
      wrap.append(h(doc, 'div', { class: 'mp-pair' }, hex, pick));
    } else {
      const isNum = t === K.tInt;
      const input = h(doc, 'input', { id: `mp-c-${n}`, type: 'text', autocomplete: 'off', class: 'mp-input', ...(isNum ? { inputmode: 'numeric' } : {}), data: { key: f.name } });
      input.value = String(cur);
      let bad = false;
      input.addEventListener('input', () => {
        const c = checkItem(spec, input.value);
        if (!c.ok) { bad = true; show(c.text); return; }
        bad = false;
        if (c.value === undefined && isNum) { show(''); return; } // 空の間は、まだ変えない(欄を出る時にふだんの値へ)
        const r = commit((e) => setItem(e, id, f.name, c.value), f.name);
        bad = !r.ok;
        show(r.ok ? '' : r.text);
      });
      const leave = () => {
        studio.closeGroup();
        if (isNum && !bad && input.value.trim() === '') commit((e) => setItem(e, id, f.name, undefined));
        if (bad || (isNum && input.value.trim() === '')) { bad = false; input.value = String(valueOf(curEl(), id, f)); }
      };
      input.addEventListener('change', leave);
      input.addEventListener('blur', leave);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); leave(); } });
      wrap.append(input);
    }
    wrap.append(msg);
    if (readOnly()) for (const c of wrap.querySelectorAll('input,select')) c.disabled = true;
    return wrap;
  }

  function render() {
    root.textContent = '';
    sig = signature();
    const el = curEl();
    if (!curId() || !el) { root.append(h(doc, 'p', { class: 'mp-empty', text: NOTICES.lkNoSelect })); return; }
    const ids = appliedIds(el);
    if (!ids.length) { root.append(h(doc, 'p', { class: 'mp-empty', text: NOTICES.kitNone })); return; }
    const tryBtn = h(doc, 'button', { type: 'button', class: 'mp-btn mp-try', data: { act: 'try' }, title: NAMES.play, 'aria-label': NAMES.play }, icon('play', doc), h(doc, 'span', { text: NAMES.play }));
    tryBtn.addEventListener('click', () => { tryNow(curId()); });
    root.append(tryBtn);
    for (const id of ids) {
      const sec = h(doc, 'section', { class: 'mp-sec', data: { kit: id } });
      const head = h(doc, 'div', { class: 'mp-head' }, h(doc, 'h2', { class: 'mp-title', text: NAMES[id] }));
      if (!isPartId(id)) {
        const rm = h(doc, 'button', { type: 'button', class: 'mp-btn mp-remove', data: { act: 'remove', kit: id }, title: NAMES.remove, 'aria-label': `${NAMES[id]} ${NAMES.remove}` }, icon('remove', doc), h(doc, 'span', { text: NAMES.remove }));
        rm.disabled = readOnly();
        rm.addEventListener('click', () => {
          const r = commit((e) => dropRecipe(e, id));
          if (!r.ok) studio.notify(r.text, { kind: 'error' });
          render();
        });
        head.append(rm);
      }
      sec.append(head);
      for (const f of fieldsFor(el, id)) sec.append(fieldNode(id, f, el));
      root.append(sec);
    }
  }

  studio.on((e) => {
    if (!e || (e.type !== 'site' && e.type !== 'select')) return;
    if (mine) return;
    if (signature() === sig) return;
    render();
  });
  render();
  return { render, root };
}
