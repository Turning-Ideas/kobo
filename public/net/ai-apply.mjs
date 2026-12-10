// ai-apply.mjs : AI の案を入れる・カードの状態を読む(AI チャット欄 設計書 2-4・3-2・第 2 稿の直し 5〜8・13。単位 A6)
// DOM に触れない。サイトを変えるのは studio.change だけ(=「戻す」1 段)。値は PC の幅(見た目.pc)だけに入れる。
// バグ②を防ぐ作り: カードは状態を持たない。stateOf が、今のページの値から毎回読む(pending=まだ / in=今その値 / gone=当たる物が無い)。
// 「全部入れる」は studio.change 1 回(戻す 1 回で全部戻る)。文の差しかえは「全部入れる」に入れない。

import { K, findPage, listElements, pcLook } from './ai-page-data.mjs';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const LOOK_KEY = { fontSize: K.fontSize, fontWeight: K.fontWeight, lineHeight: K.lineHeight, textColor: K.textColor, bgColor: K.bg };

// 当たる物と、親・番号・祖先の並び(近い順)
export function locate(site, pageId, id) {
  const page = findPage(site, pageId);
  if (!page) return null;
  const list = listElements(page);
  const byId = new Map(list.map((x) => [x.el.id, x]));
  const hit = byId.get(id);
  if (!hit) return null;
  const ancestors = [];
  let p = hit.parent;
  while (p && byId.has(p)) { ancestors.push(byId.get(p).el); p = byId.get(p).parent; }
  return { el: hit.el, parent: hit.parent, order: hit.order, depth: hit.depth, ancestors, byId };
}

// 今の値(字で。無ければ '')
export function currentValue(site, pageId, fix) {
  const at = locate(site, pageId, fix.target);
  if (!at) return null;
  const body = isObj(at.el[K.body]) ? at.el[K.body] : {};
  if (LOOK_KEY[fix.op]) {
    const v = pcLook(at.el)[LOOK_KEY[fix.op]];
    return v === undefined || v === null ? '' : String(v);
  }
  if (fix.op === 'headingLevel') return typeof body[K.heading] === 'string' ? body[K.heading] : 'p';
  if (fix.op === 'replaceText') return typeof body[K.text] === 'string' ? body[K.text] : '';
  if (fix.op === 'setAlt') return typeof body[K.alt] === 'string' ? body[K.alt] : '';
  if (fix.op === 'move') return `${at.parent}:${at.order}`;
  return '';
}

function moveTarget(value) {
  const i = value.lastIndexOf(':');
  return { parent: value.slice(0, i), index: Number(value.slice(i + 1)) };
}

export function stateOf(site, pageId, fix) {
  const cur = currentValue(site, pageId, fix);
  if (cur === null) return 'gone';
  if (fix.op === 'move') {
    const at = locate(site, pageId, fix.target);
    const { parent, index } = moveTarget(fix.value);
    if (!at.byId.has(parent)) return 'gone';
    const kids = at.byId.get(parent).el[K.kids];
    const n = Array.isArray(kids) ? kids.length : 0;
    return at.parent === parent && at.order === Math.min(index, Math.max(0, n - 1)) ? 'in' : 'pending';
  }
  return cur === fix.value ? 'in' : 'pending';
}

// ---- 色の差(WCAG の相対輝度。4.5:1 より小さい案は捨てる) ----
function lum(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function contrast(a, b) {
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
const HEX = /^#[0-9a-fA-F]{6}$/;
function inherited(at, key, fallback) {
  for (const el of [at.el, ...at.ancestors]) {
    const v = pcLook(el)[key];
    if (typeof v === 'string' && HEX.test(v)) return v;
  }
  return fallback;
}

// サイトの値まで見て、入れてよい案か(色の差・move の親)
export function fixFits(site, pageId, fix) {
  const at = locate(site, pageId, fix.target);
  if (!at) return false;
  if (fix.op === 'textColor') return contrast(fix.value, inherited({ el: { }, ancestors: [at.el, ...at.ancestors] }, K.bg, '#ffffff')) >= 4.5;
  if (fix.op === 'bgColor') return contrast(fix.value, inherited(at, K.textColor, '#000000')) >= 4.5;
  if (fix.op === 'move') {
    const { parent } = moveTarget(fix.value);
    const p = at.byId.get(parent);
    if (!p || p.el[K.kind] !== 'box') return false;
    // 自分の中へは入れない
    let q = parent;
    while (q) { if (q === fix.target) return false; q = at.byId.get(q) ? at.byId.get(q).parent : null; }
  }
  return true;
}

// draft(サイトの写し)に 1 件を入れる。戻り 入れたか
export function applyToDraft(draft, pageId, fix) {
  const at = locate(draft, pageId, fix.target);
  if (!at) return false;
  const el = at.el;
  if (LOOK_KEY[fix.op]) {
    if (!isObj(el[K.look])) el[K.look] = {};
    if (!isObj(el[K.look].pc)) el[K.look].pc = {};
    el[K.look].pc[LOOK_KEY[fix.op]] = fix.op === 'textColor' || fix.op === 'bgColor' ? fix.value : Number(fix.value);
    return true;
  }
  if (!isObj(el[K.body])) el[K.body] = {};
  if (fix.op === 'headingLevel') { el[K.body][K.heading] = fix.value; return true; }
  if (fix.op === 'replaceText') { el[K.body][K.text] = fix.value; return true; }
  if (fix.op === 'setAlt') { el[K.body][K.alt] = fix.value; return true; }
  if (fix.op === 'move') {
    const { parent, index } = moveTarget(fix.value);
    const from = at.byId.get(at.parent);
    const to = at.byId.get(parent);
    if (!from || !to || !Array.isArray(from.el[K.kids])) return false;
    if (!Array.isArray(to.el[K.kids])) to.el[K.kids] = [];
    const i = from.el[K.kids].indexOf(el);
    if (i < 0) return false;
    from.el[K.kids].splice(i, 1);
    const kids = to.el[K.kids];
    kids.splice(Math.min(index, kids.length), 0, el);
    return true;
  }
  return false;
}

// 1 件を入れる(「戻す」1 段)。戻り { ok, reason? }
export function applyFix(studio, pageId, fix) {
  return applyMany(studio, pageId, [fix]);
}

// 「全部入れる」: 今 pending の物だけ(文の差しかえは除く)を、studio.change 1 回で入れる
export function applyAll(studio, pageId, fixes) {
  const site = studio.site.read();
  const list = fixes.filter((f) => f.op !== 'replaceText' && stateOf(site, pageId, f) === 'pending');
  return applyMany(studio, pageId, list);
}

function applyMany(studio, pageId, fixes) {
  if (!studio || studio.readOnly) return { ok: false, reason: 'readOnly' };
  if (!fixes.length) return { ok: false, reason: 'none' };
  const site = studio.site.read();
  for (const f of fixes) if (!fixFits(site, pageId, f)) return { ok: false, reason: 'fit' };
  let bad = false;
  // 1 件でも入らなければ投げる(studio.change は投げると何も積まない)
  const r = studio.change((draft) => {
    for (const f of fixes) if (!applyToDraft(draft, pageId, f)) { bad = true; throw new Error('apply'); }
  });
  if (bad) return { ok: false, reason: 'apply' };
  return r && r.ok ? { ok: true, changed: !!r.changed } : { ok: false, reason: 'check' };
}
