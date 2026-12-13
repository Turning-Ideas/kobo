// public/v4/keys.js : キーの近道と、工房の中の写し(設計書 第 4 版 2-5・2-2。単位 W14)
// 素の ES module。つなぎ方は app.js の頭のコメント(`export function mount(studio)`)。
// 守る事: ① この中の JS に日本語を直接書かない(コメントは可)。サイトの値の名前は下の K に \uXXXX で持つ。画面の字は words.mjs から。
//   ② innerHTML・style 属性・style タグは使わない。
//
// ■ 出す物(画面なしで試せる)
//   KEY_ROWS                          2-5 の表のキーの 20 行(表の行・キー・命令の名前)
//   keyToCommand(e, state) -> {name, arg?}|null   e = {key, code, ctrlKey, metaKey, shiftKey, altKey, isComposing, keyCode, target}
//                                     state = {textEditing, hasSelection, hasClip, readOnly, dragging}。字を打っている間・変換中・引いている間(dragging)は必ず null
//   commands[name](studio, arg) -> {ok, changed?, reason?}   1 回の命令 = 戻す 1 回。ほかの単位(右クリックの品書きなど)も、この口を呼ぶ
//     remove duplicate copy cut paste group ungroup nudge({dx,dy,step}) moveUp moveDown front back
//     selectParent firstChild nextSibling prevSibling togglePanes openPane(1〜5) toFree toFlow
//   hasClip() / clearClip()   工房の中の写し(このページの変数。OS のクリップボードは使わない。別のページ・別の幅にも貼れる)
//   mount(studio) -> off              document の keydown につなぎ、`studio.commands` を置く。選んだ物が消えたら、残っている親を選ぶ(7-4 の 15)
// ■ 約束: Ctrl+Z / Ctrl+Y は骨組み(app.js)が持つので、ここでは束縛しない。字を直している間は studio.textEditing === true(W15)。

import { LIMITS, PARTS_LIMITS, newElement } from '../shared/model.mjs';
import { NOTICES, NOTICE_FNS } from './words.mjs';
import { pageRoot, locate, heightOf, planMove } from './tree.js';
import { allocIds, clickTarget } from './add-panel.js';
import { toFree, toFlow, effectivePosition, effectivePlace } from './props-place.js';
import { nudgeShift, applyShiftValues, STYLE_KEYS } from './props-look.js';

// サイトの値の名前(Unicode の書き方。コメントが読み方)
const K = {
  pages: '\u30da\u30fc\u30b8',      // ページ
  kids: '\u5b50',                   // 子
  kind: '\u7a2e\u985e',             // 種類
  look: '\u898b\u305f\u76ee',       // 見た目
  pos: '\u4f4d\u7f6e',              // 位置
  place: '\u7f6e\u304f\u6240',      // 置く所
  left: '\u5de6',                   // 左
  top: '\u4e0a',                    // 上
  free: '\u81ea\u7531',             // 自由
  limCount: '\u8981\u7d20\u6570',   // 要素数(LIMITS)
  limDepth: '\u6df1\u3055',         // 深さ(LIMITS)
  group: '\u307e\u3068\u3081',     // まとめ(第 4 版 11 章)
  parts: '\u90e8\u54c1', partName: '\u540d\u524d', elem: '\u8981\u7d20', partsMax: '\u6570', ws: '\u4f5c\u696d\u30b9\u30da\u30fc\u30b9', // 部品・名前・要素・数・作業スペース
  width: '\u5e45', height: '\u9ad8\u3055', // 幅・高さ
  limLeft: '\u7f6e\u304f\u5de6',    // 置く左(LIMITS)
  limTop: '\u7f6e\u304f\u4e0a',     // 置く上(LIMITS)
  body: '\u4e2d\u8eab',             // 中身
  link: String.fromCodePoint(0x30ea, 0x30f3, 0x30af), // リンク(中身の中)
  boxRef: String.fromCodePoint(0x7bb1),               // 箱(リンクの行き先の名前)
};
const BPS = ['pc', 'tablet', 'phone'];
const PANE_KEYS = ['add', 'pages', 'layers', 'assets', 'templates'];

// ---------- 2-5 の表のキー 20 行(名前は命令の名前。Ctrl+Z / Ctrl+Y は骨組みが持つので入れない) ----------
export const KEY_ROWS = Object.freeze([
  { row: 1, keys: 'Escape', name: 'selectParent' },
  { row: 2, keys: 'Enter', name: 'firstChild' },
  { row: 3, keys: 'Tab', name: 'nextSibling' },
  { row: 4, keys: 'Shift+Tab', name: 'prevSibling' },
  { row: 5, keys: 'Delete', name: 'remove' },
  { row: 6, keys: 'Backspace', name: 'remove' },
  { row: 7, keys: 'Ctrl+D', name: 'duplicate' },
  { row: 8, keys: 'Ctrl+C', name: 'copy' },
  { row: 9, keys: 'Ctrl+X', name: 'cut' },
  { row: 10, keys: 'Ctrl+V', name: 'paste' },
  { row: 11, keys: 'Ctrl+G', name: 'group' },
  { row: 12, keys: 'Ctrl+Shift+G', name: 'ungroup' },
  { row: 13, keys: 'Arrow', name: 'nudge' },
  { row: 14, keys: 'Shift+Arrow', name: 'nudge' },
  { row: 15, keys: 'Alt+ArrowUp', name: 'moveUp' },
  { row: 16, keys: 'Alt+ArrowDown', name: 'moveDown' },
  { row: 17, keys: 'Ctrl+]', name: 'front' },
  { row: 18, keys: 'Ctrl+[', name: 'back' },
  { row: 19, keys: 'Ctrl+.', name: 'togglePanes' },
  { row: 20, keys: 'Alt+1..5', name: 'openPane' },
]);
const MODIFYING = new Set(['remove', 'duplicate', 'cut', 'paste', 'group', 'ungroup', 'nudge', 'moveUp', 'moveDown', 'front', 'back']);

// ---------- キー → 命令(画面なし) ----------
const TEXT_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const CONTROL_TAGS = new Set(['BUTTON', 'A', 'SUMMARY']);
function inTextField(t) {
  if (!t) return false;
  if (TEXT_TAGS.has(t.tagName)) return true;
  if (t.isContentEditable) return true;
  if (typeof t.closest === 'function') { try { return !!t.closest('[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]'); } catch { return false; } }
  return false;
}
function onControl(t) {
  if (!t) return false;
  if (CONTROL_TAGS.has(t.tagName)) return true;
  const role = typeof t.getAttribute === 'function' ? t.getAttribute('role') : null;
  return role === 'button' || role === 'menuitem' || role === 'tab' || role === 'option' || role === 'treeitem' || role === 'link';
}
function onBody(t) { // 欄の中の物に的が無い(Tab・Enter を欄の操作に使うため)
  if (!t || !t.tagName) return true;
  if (t.tagName === 'BODY' || t.tagName === 'HTML') return true;
  return typeof t.closest === 'function' && !!t.closest('.ov-surface');
}
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function keyToCommand(e, state = {}) {
  if (!e) return null;
  if (e.isComposing || e.keyCode === 229 || e.key === 'Process') return null; // 日本語の変換中
  if (state.textEditing) return null; // 窓の中で字を直している間
  if (state.dragging) return null; // 動かす・大きさを引いている間(Esc は引いている部品が先に受ける)
  if (inTextField(e.target)) return null; // 字の欄
  const key = String(e.key || '');
  const ctrl = !!(e.ctrlKey || e.metaKey);
  const alt = !!e.altKey;
  const shift = !!e.shiftKey;
  const sel = !!state.hasSelection;
  const out = (name, arg) => {
    if (state.readOnly && MODIFYING.has(name)) return null;
    return arg === undefined ? { name } : { name, arg };
  };
  const lower = key.length === 1 ? key.toLowerCase() : key;

  if (!ctrl && !alt) {
    if (key === 'Escape' && !shift) return sel ? out('selectParent') : null;
    if (key === 'Enter' && !shift) return sel && onBody(e.target) ? out('firstChild') : null;
    if (key === 'Tab') return sel && onBody(e.target) ? out(shift ? 'prevSibling' : 'nextSibling') : null;
    if ((key === 'Delete' || key === 'Backspace') && !shift) return sel ? out('remove') : null;
    if (Object.hasOwn(ARROWS, key)) {
      if (!sel) return null;
      if (onControl(e.target) && !onBody(e.target)) return null; // 欄の押す所の上では、矢印は欄のもの
      return out('nudge', { dx: ARROWS[key][0], dy: ARROWS[key][1], step: shift ? 10 : 1 });
    }
    return null;
  }
  if (alt && !ctrl) {
    if (!shift && key === 'ArrowUp') return sel ? out('moveUp') : null;
    if (!shift && key === 'ArrowDown') return sel ? out('moveDown') : null;
    if (!shift) {
      const m = /^Digit([1-5])$/.exec(String(e.code || '')) || /^([1-5])$/.exec(key);
      if (m) return out('openPane', Number(m[1]));
    }
    return null;
  }
  if (ctrl && !alt) {
    if (lower === 'd' && !shift) return sel ? out('duplicate') : null;
    if (lower === 'c' && !shift) return sel ? out('copy') : null;
    if (lower === 'x' && !shift) return sel ? out('cut') : null;
    if (lower === 'v' && !shift) return state.hasClip ? out('paste') : null;
    if (lower === 'g') return sel ? out(shift ? 'ungroup' : 'group') : null;
    if (key === ']' && !shift) return sel ? out('front') : null;
    if (key === '[' && !shift) return sel ? out('back') : null;
    if (key === '.' && !shift) return out('togglePanes');
  }
  return null; // Ctrl+Z / Ctrl+Y もここ(骨組みの持ち分)
}

// ---------- 工房の中の写し ----------
let clip = null; // 文字(JSON)で持つ。外から触れない
export const hasClip = () => clip !== null;
export const clearClip = () => { clip = null; clipPage = null; };
let clipPage = null; // 写した時のページ(別のページへ貼る時だけ、行き先の無いリンクを外す)

// ---------- 木の小道具 ----------
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const kidsOf = (el) => (el && Array.isArray(el[K.kids]) ? el[K.kids] : []);
function countAll(el, d = 0) {
  if (!isObj(el) || d > 20) return 0;
  return 1 + kidsOf(el).reduce((n, k) => n + countAll(k, d + 1), 0);
}
function freshCopy(el, nid, opt = {}) { // 写して、id を全部新しくする。写しの中どうしのリンクは新しい id に付けかえる
  const c = JSON.parse(JSON.stringify(el));
  const map = new Map();
  const go = (x) => { if (!isObj(x)) return; const old = x.id; x.id = nid(); if (typeof old === 'string') map.set(old, x.id); kidsOf(x).forEach(go); };
  go(c);
  eachEl(c, (x) => {
    const t = linkTarget(x);
    if (t === null) return;
    if (map.has(t)) x[K.body][K.link][K.boxRef] = map.get(t);
    else if (typeof opt.exists === 'function' && !opt.exists(t)) { delete x[K.body][K.link]; if (opt.tally) opt.tally.cut += 1; } // 行き先の無いページへ貼った
  });
  return c;
}
// 箱へのリンク(中身 > リンク > 箱)の小道具
function eachEl(el, fn, d = 0) { if (!isObj(el) || d > 20) return; fn(el); kidsOf(el).forEach((k) => eachEl(k, fn, d + 1)); }
function linkTarget(el) {
  const b = el && el[K.body];
  const l = isObj(b) ? b[K.link] : null;
  return isObj(l) && typeof l[K.boxRef] === 'string' ? l[K.boxRef] : null;
}
function idsIn(el) { const set = new Set(); eachEl(el, (x) => { if (typeof x.id === 'string') set.add(x.id); }); return set; }
function eachInSite(site, fn) { for (const p of (site && Array.isArray(site[K.pages]) ? site[K.pages] : [])) if (p) eachEl(p[K.body], fn); }
function countLinksTo(site, gone) { // gone の外にあって、gone の中の箱を指すリンクの数
  let n = 0;
  eachInSite(site, (x) => { const t = linkTarget(x); if (t !== null && gone.has(t) && !gone.has(x.id)) n += 1; });
  return n;
}
function stripLinksTo(d, gone) {
  eachInSite(d, (x) => { const t = linkTarget(x); if (t !== null && gone.has(t)) delete x[K.body][K.link]; });
}
function anyFree(el) {
  return BPS.some((w) => effectivePosition(el, w) === 'free');
}
function ctxOf(studio) {
  const site = studio.site.read();
  const pageId = studio.page();
  const root = pageRoot(site, pageId);
  const id = studio.selected();
  const loc = id && root ? locate(root, id) : null;
  return { site, pageId, root, id, loc };
}
const no = (reason) => ({ ok: false, changed: false, reason });
function refuse(studio, text, reason) {
  if (typeof studio.notify === 'function') studio.notify(text, { kind: 'error' });
  return no(reason);
}
function inDraft(d, pageId, id) {
  const r = pageRoot(d, pageId);
  return r ? locate(r, id) : null;
}
function afterChange(studio, r, selectId) {
  if (r && !r.ok && typeof studio.notify === 'function') studio.notify(studio.readOnly ? NOTICES.readOnly : NOTICES.keyRefused, { kind: 'error' }); // 断られた(形が通らない・見るだけ)
  if (r && r.changed && selectId !== undefined) studio.select(selectId);
  return { ok: !!(r && r.ok), changed: !!(r && r.changed), reason: r && r.ok ? undefined : 'refused' };
}

// ---------- 複数を選んだ時(第 4 版 11-1 の 2) ----------
function selectionOf(studio) {
  const ov = studio.overlay;
  const all = ov && typeof ov.selection === 'function' ? ov.selection() : [];
  return Array.isArray(all) && all.length ? all : (studio.selected() ? [studio.selected()] : []);
}
function removeMany(studio, ids) {
  const c = ctxOf(studio);
  if (!c.root) return no('root');
  const locs = ids.map((id) => locate(c.root, id)).filter((l) => l && l.parent);
  if (!locs.length) return no('root');
  const gone = new Set();
  for (const l of locs) for (const x of idsIn(l.el)) gone.add(x);
  const cutLinks = countLinksTo(c.site, gone);
  const parentId = locs[0].parent.id;
  const r = studio.change((d) => {
    for (const id of ids) {
      const l = inDraft(d, c.pageId, id);
      if (l && l.parent) l.parent[K.kids].splice(l.index, 1);
    }
    stripLinksTo(d, gone);
  });
  if (studio.overlay && typeof studio.overlay.setMulti === 'function') studio.overlay.setMulti([]);
  const out = afterChange(studio, r, parentId);
  if (r.ok && r.changed && cutLinks > 0 && typeof studio.notify === 'function') studio.notify(NOTICE_FNS.linkCut[0](cutLinks));
  return out;
}
// 同じ箱の中の物を 1 つのまとめにする。全部が自由(PC)なら、まとめが同じ場所に来て、中の物の場所はまとめから見た場所に直す
export function planGroupMany(site, pageId, ids, rectOf) {
  const root = pageRoot(site, pageId);
  if (!root || ids.length < 2) return { ok: false, reason: 'few' };
  const locs = ids.map((id) => locate(root, id));
  if (locs.some((l) => !l || !l.parent)) return { ok: false, reason: 'root' };
  const parentId = locs[0].parent.id;
  if (locs.some((l) => l.parent.id !== parentId)) return { ok: false, reason: 'parent' };
  const maxH = Math.max(...locs.map((l) => heightOf(l.el)));
  if (locs[0].depth + maxH > LIMITS[K.limDepth]) return { ok: false, reason: 'tooDeep' };
  if (countAll(root) + 1 > LIMITS[K.limCount]) return { ok: false, reason: 'tooMany' };
  const allFree = locs.every((l) => effectivePosition(l.el, 'pc') === 'free');
  const boxes = allFree ? locs.map((l) => { const p = effectivePlace(l.el, 'pc'); const r = rectOf ? rectOf(l.el.id) : null; return { id: l.el.id, x: p[K.left], y: p[K.top], w: r ? r.w : 0, h: r ? r.h : 0 }; }) : null;
  return {
    ok: true,
    run(d) {
      const pl = inDraft(d, pageId, parentId);
      if (!pl) return null;
      const kids = pl.el[K.kids];
      const order = ids.map((id) => kids.findIndex((k) => k && k.id === id)).filter((i) => i >= 0).sort((a, b) => a - b);
      if (order.length !== ids.length) return null;
      const items = order.map((i) => kids[i]);
      const nid = allocIds(d);
      const box = newElement(d, 'box');
      box.id = nid();
      box[K.group] = true;
      box[K.kids] = items;
      if (boxes) {
        const minL = Math.min(...boxes.map((b) => b.x)), minT = Math.min(...boxes.map((b) => b.y));
        const maxR = Math.max(...boxes.map((b) => b.x + b.w)), maxB = Math.max(...boxes.map((b) => b.y + b.h));
        for (const it of items) {
          const b = boxes.find((x) => x.id === it.id);
          if (!it[K.look] || typeof it[K.look] !== 'object') it[K.look] = {};
          it[K.look].pc = it[K.look].pc || {};
          it[K.look].pc[K.place] = { [K.left]: Math.max(0, Math.round(b.x - minL)), [K.top]: Math.max(0, Math.round(b.y - minT)) };
        }
        box[K.look] = { pc: { [K.pos]: K.free, [K.place]: { [K.left]: Math.round(minL), [K.top]: Math.round(minT) } } };
        if (maxR > minL) box[K.look].pc[K.width] = Math.min(2000, Math.max(10, Math.round(maxR - minL)));
        if (maxB > minT) box[K.look].pc[K.height] = Math.min(2000, Math.max(10, Math.round(maxB - minT)));
      }
      for (let i = order.length - 1; i >= 0; i--) kids.splice(order[i], 1);
      kids.splice(order[0], 0, box);
      return box.id;
    },
  };
}
function groupMany(studio, ids) {
  const c = ctxOf(studio);
  const ov = studio.overlay;
  const plan = planGroupMany(c.site, c.pageId, ids, ov && typeof ov.stageRectOf === 'function' ? (id) => ov.stageRectOf(id) : null);
  if (!plan.ok) {
    if (plan.reason === 'tooDeep') return refuse(studio, NOTICES.tooDeep, 'tooDeep');
    if (plan.reason === 'tooMany') return refuse(studio, NOTICES.tooMany, 'tooMany');
    if (plan.reason === 'parent') return refuse(studio, NOTICES.groupParent, 'parent');
    return no(plan.reason);
  }
  let boxId = null;
  const r = studio.change((d) => { boxId = plan.run(d); });
  if (ov && typeof ov.setMulti === 'function') ov.setMulti([]);
  return afterChange(studio, r, boxId || undefined);
}

// ---------- 命令(1 回 = 戻す 1 回) ----------
export const commands = {
  remove(studio) {
    const many = selectionOf(studio);
    if (many.length > 1) return removeMany(studio, many);
    const c = ctxOf(studio);
    if (!c.loc || !c.loc.parent) return no('root');
    const parentId = c.loc.parent.id;
    const gone = idsIn(c.loc.el);
    const cutLinks = countLinksTo(c.site, gone);
    const r = studio.change((d) => {
      const l = inDraft(d, c.pageId, c.id);
      if (!l || !l.parent) return;
      l.parent[K.kids].splice(l.index, 1);
      stripLinksTo(d, gone); // その箱(と中の物)を指すリンクは外す(今の tree.js の planDelete と同じ決まり)
    });
    const out = afterChange(studio, r, parentId);
    if (r.ok && r.changed && cutLinks > 0 && typeof studio.notify === 'function') studio.notify(NOTICE_FNS.linkCut[0](cutLinks));
    return out;
  },

  duplicate(studio) {
    const c = ctxOf(studio);
    if (!c.loc || !c.loc.parent) return no('root');
    if (countAll(c.root) + countAll(c.loc.el) > LIMITS[K.limCount]) return refuse(studio, NOTICES.tooMany, 'tooMany');
    let newId = null;
    const r = studio.change((d) => {
      const l = inDraft(d, c.pageId, c.id);
      if (!l || !l.parent) return;
      const nid = allocIds(d);
      const cp = freshCopy(l.el, nid);
      newId = cp.id;
      l.parent[K.kids].splice(l.index + 1, 0, cp);
    });
    return afterChange(studio, r, newId || undefined);
  },

  copy(studio) {
    const c = ctxOf(studio);
    if (!c.loc || !c.loc.parent) return no('root');
    clip = JSON.stringify(c.loc.el);
    clipPage = c.pageId;
    if (typeof studio.notify === 'function') studio.notify(NOTICES.copied);
    return { ok: true, changed: false };
  },

  cut(studio) {
    const c = ctxOf(studio);
    if (!c.loc || !c.loc.parent) return no('root');
    const saved = JSON.stringify(c.loc.el);
    const r = commands.remove(studio);
    if (r.ok && r.changed) { clip = saved; clipPage = c.pageId; }
    return r;
  },

  paste(studio) {
    if (clip === null) return no('empty');
    const c = ctxOf(studio);
    if (!c.root) return no('page');
    const src = JSON.parse(clip);
    const target = clickTarget(c.site, c.pageId, c.id);
    if (!target) return no('page');
    const parentLoc = locate(c.root, target.parentId);
    if (!parentLoc || (parentLoc.el[K.kind] !== 'box' && parentLoc.el[K.kind] !== 'form')) return no('outside'); // フォームにも入れられる
    if (parentLoc.depth + heightOf(src) > LIMITS[K.limDepth]) return refuse(studio, NOTICES.tooDeep, 'tooDeep');
    if (countAll(c.root) + countAll(src) > LIMITS[K.limCount]) return refuse(studio, NOTICES.tooMany, 'tooMany');
    let newId = null;
    const tally = { cut: 0 };
    const r = studio.change((d) => {
      const pl = inDraft(d, c.pageId, target.parentId);
      if (!pl) return;
      const nid = allocIds(d);
      const root = pageRoot(d, c.pageId);
      const sameClipPage = clipPage === c.pageId;
      const cp = freshCopy(src, nid, { tally, exists: sameClipPage ? null : (t) => !!(root && locate(root, t)) });
      newId = cp.id;
      if (!Array.isArray(pl.el[K.kids])) pl.el[K.kids] = [];
      const at = Math.max(0, Math.min(pl.el[K.kids].length, Number.isInteger(target.index) ? target.index : pl.el[K.kids].length));
      pl.el[K.kids].splice(at, 0, cp);
      if (anyFree(cp)) for (const w of BPS) toFlow(d, cp.id, { kind: w }); // 別の箱へ貼ると場所の元が違うので、並びに入れる
    });
    const out = afterChange(studio, r, newId || undefined);
    if (r.ok && r.changed && tally.cut > 0 && typeof studio.notify === 'function') studio.notify(NOTICE_FNS.linkCut[0](tally.cut));
    return out;
  },

  group(studio) {
    const many = selectionOf(studio);
    if (many.length > 1) return groupMany(studio, many);
    const c = ctxOf(studio);
    if (!c.loc || !c.loc.parent) return no('root');
    if (c.loc.depth + heightOf(c.loc.el) > LIMITS[K.limDepth]) return refuse(studio, NOTICES.tooDeep, 'tooDeep');
    if (countAll(c.root) + 1 > LIMITS[K.limCount]) return refuse(studio, NOTICES.tooMany, 'tooMany');
    let boxId = null;
    const r = studio.change((d) => {
      const l = inDraft(d, c.pageId, c.id);
      if (!l || !l.parent) return;
      const nid = allocIds(d);
      const box = newElement(d, 'box');
      box.id = nid();
      boxId = box.id;
      // 自由の物なら、包みの箱が同じ場所を引き継ぐ(位置・置く所だけ移す)
      const look = isObj(l.el[K.look]) ? l.el[K.look] : null;
      if (look) {
        for (const w of BPS) {
          const b = look[w];
          if (!isObj(b)) continue;
          for (const name of [K.pos, K.place]) {
            if (!Object.hasOwn(b, name)) continue;
            if (!isObj(box[K.look])) box[K.look] = {};
            if (!isObj(box[K.look][w])) box[K.look][w] = {};
            box[K.look][w][name] = b[name];
            delete b[name];
          }
          if (Object.keys(b).length === 0) delete look[w];
        }
        if (Object.keys(look).length === 0) delete l.el[K.look];
      }
      box[K.kids] = [l.el];
      box[K.group] = true; // まとめの印(第 4 版 11 章): ふつうのクリックでは、まとめごと選ばれる
      l.parent[K.kids][l.index] = box;
    });
    return afterChange(studio, r, boxId || undefined);
  },

  ungroup(studio) {
    const c = ctxOf(studio);
    if (!c.loc || !c.loc.parent) return no('root');
    if (c.loc.el[K.kind] !== 'box' || kidsOf(c.loc.el).length === 0) return no('notBox');
    let firstId = null;
    const r = studio.change((d) => {
      const l = inDraft(d, c.pageId, c.id);
      if (!l || !l.parent) return;
      const kids = kidsOf(l.el);
      if (!kids.length) return;
      firstId = kids[0].id;
      const free = kids.filter((k) => anyFree(k)).map((k) => k.id);
      l.parent[K.kids].splice(l.index, 1, ...kids);
      for (const id of free) for (const w of BPS) toFlow(d, id, { kind: w }); // 箱の中の場所は、箱が無くなると意味が変わる
    });
    return afterChange(studio, r, firstId || undefined);
  },

  nudge(studio, arg) {
    const c = ctxOf(studio);
    if (!c.loc || !c.loc.parent) return no('root');
    const a = arg || {};
    const dx = Math.sign(a.dx || 0) * (a.step || 1);
    const dy = Math.sign(a.dy || 0) * (a.step || 1);
    if (!dx && !dy) return no('zero');
    const kind = studio.width().kind;
    const el = c.loc.el;
    if (effectivePosition(el, kind) === 'free') {
      const cur = effectivePlace(el, kind);
      const clampTo = (v, [lo, hi]) => Math.max(lo, Math.min(hi, v));
      const left = clampTo(cur[K.left] + dx, LIMITS[K.limLeft]);
      const top = clampTo(cur[K.top] + dy, LIMITS[K.limTop]);
      if (left === cur[K.left] && top === cur[K.top]) return { ok: true, changed: false };
      const rect = studio.overlay && typeof studio.overlay.stageRectOf === 'function' ? studio.overlay.stageRectOf(c.loc.parent.id) : null;
      const r = studio.change((d) => { toFree(d, c.id, { kind, left, top, boxSize: rect ? rect.h : 0 }); }, { group: `nudge:${c.id}` });
      armNudgeClose(studio);
      return afterChange(studio, r);
    }
    const n = nudgeShift(el, kind, { [STYLE_KEYS.x]: dx, [STYLE_KEYS.y]: dy });
    if (!n.ok) return refuse(studio, n.text, 'range');
    const r = studio.change((d) => {
      const l = inDraft(d, c.pageId, c.id);
      if (l) applyShiftValues(l.el, kind, n.values);
    }, { group: `nudge:${c.id}` }); // 続けて押した矢印は、戻す 1 回にまとまる(キーを離すか、少しあくと閉じる)
    armNudgeClose(studio);
    return afterChange(studio, r);
  },

  moveUp(studio) { return stepSibling(studio, -1); },
  moveDown(studio) { return stepSibling(studio, 1); },
  front(studio) { return layerStep(studio, 1); },
  back(studio) { return layerStep(studio, -1); },

  // 部品として保存(第 4 版 11 章): 選んでいる物(作業スペースの物も)の写しを、サイトの「部品」に足す。名前は「部品 n」
  saveComp(studio) {
    const site = studio.site.read();
    let src = null;
    const c = ctxOf(studio);
    if (c.loc && c.loc.parent) src = c.loc.el;
    else if (!c.id && studio.workspace && typeof studio.workspace.selectedEl === 'function') {
      const ws = studio.workspace.selectedEl();
      const list = Array.isArray(site[K.ws]) ? site[K.ws] : [];
      const item = ws ? list.find((it) => it && it[K.elem] && it[K.elem].id === ws.item) : null;
      src = item ? locate(item[K.elem], ws.el)?.el || null : null;
    }
    if (!src) return no('none');
    const have = Array.isArray(site[K.parts]) ? site[K.parts] : [];
    if (have.length >= PARTS_LIMITS[K.partsMax]) return refuse(studio, NOTICES.compFull, 'full');
    let n = have.length + 1;
    const names = new Set(have.map((p) => p[K.partName]));
    while (names.has(`${NOTICES.compBase} ${n}`)) n++;
    const used = new Set(have.map((p) => p.id));
    let k = 1;
    while (used.has(`p${k}`)) k++;
    const copy = JSON.parse(JSON.stringify(src));
    const r = studio.change((d) => {
      if (!Array.isArray(d[K.parts])) d[K.parts] = [];
      d[K.parts].push({ id: `p${k}`, [K.partName]: `${NOTICES.compBase} ${n}`, [K.elem]: copy });
    });
    if (r.ok && r.changed && typeof studio.notify === 'function') studio.notify(NOTICES.compSaved);
    return { ok: !!r.ok, changed: !!r.changed };
  },
  selectParent(studio) {
    const c = ctxOf(studio);
    if (!c.id) return no('none');
    if (!c.loc) { studio.select(null); return { ok: true, changed: false }; }
    studio.select(c.loc.parent ? c.loc.parent.id : null); // ページのいちばん上の箱では、選ぶのをやめる
    return { ok: true, changed: false };
  },
  firstChild(studio) {
    const c = ctxOf(studio);
    const k = c.loc ? kidsOf(c.loc.el) : [];
    if (!k.length) return no('none');
    studio.select(k[0].id);
    return { ok: true, changed: false };
  },
  nextSibling(studio) { return pickSibling(studio, 1); },
  prevSibling(studio) { return pickSibling(studio, -1); },

  togglePanes(studio) {
    const l = studio.left;
    const r = studio.right;
    const lo = l && l.isOpen && l.isOpen();
    const ro = r && r.isOpen && r.isOpen();
    if (lo || ro) {
      paneMemo = { left: lo ? l.current() : null, right: ro ? r.current() : null };
      if (lo) l.close();
      if (ro) r.close();
    } else {
      if (l && l.open) l.open(paneMemo.left || PANE_KEYS[2]);
      if (r && r.open && (!r.has || r.has(paneMemo.right || 'look'))) r.open(paneMemo.right || 'look');
    }
    return { ok: true, changed: false };
  },
  openPane(studio, n) {
    const key = PANE_KEYS[Number(n) - 1];
    if (!key || !studio.left || !studio.left.toggle) return no('none');
    studio.left.toggle(key);
    return { ok: true, changed: false };
  },
  toFree(studio) { return placeStep(studio, 'free'); },
  toFlow(studio) { return placeStep(studio, 'flow'); },
};
let paneMemo = { left: null, right: null };

// 矢印の連続を 1 回の「戻す」にまとめる。キーを離した時(mount の keyup)か、NUDGE_IDLE ミリ秒あいたら閉じる
export const NUDGE_IDLE = 600;
let nudgeTimer = null;
function armNudgeClose(studio) {
  if (typeof setTimeout !== 'function') return;
  clearTimeout(nudgeTimer);
  nudgeTimer = setTimeout(() => {
    nudgeTimer = null;
    if (studio.dragging || studio.textEditing) return; // 別の物がまとめを使っている間は閉じない
    if (typeof studio.closeGroup === 'function') studio.closeGroup();
  }, NUDGE_IDLE);
  if (nudgeTimer && typeof nudgeTimer.unref === 'function') nudgeTimer.unref();
}
function closeNudge(studio) {
  clearTimeout(nudgeTimer);
  nudgeTimer = null;
  if (typeof studio.closeGroup === 'function') studio.closeGroup();
}

function pickSibling(studio, dir) {
  const c = ctxOf(studio);
  if (!c.loc || !c.loc.parent) return no('root');
  const sib = kidsOf(c.loc.parent)[c.loc.index + dir];
  if (!sib) return no('edge');
  studio.select(sib.id);
  return { ok: true, changed: false };
}
function stepSibling(studio, dir) {
  const c = ctxOf(studio);
  if (!c.loc || !c.loc.parent) return no('root');
  const sib = kidsOf(c.loc.parent)[c.loc.index + dir];
  if (!sib) return no('edge');
  const plan = planMove(c.site, c.pageId, c.id, sib.id, dir < 0 ? 'before' : 'after');
  if (!plan.ok || plan.noop) return no(plan.reason || 'noop');
  const r = studio.change((d) => { plan.run(d); });
  return afterChange(studio, r);
}
function layerStep(studio, dir) {
  const c = ctxOf(studio);
  if (!c.loc || !c.loc.parent) return no('root');
  const kind = studio.width().kind;
  const n = nudgeShift(c.loc.el, kind, { [STYLE_KEYS.layer]: dir });
  if (!n.ok) return refuse(studio, n.text, 'range');
  const r = studio.change((d) => {
    const l = inDraft(d, c.pageId, c.id);
    if (l) applyShiftValues(l.el, kind, n.values);
  });
  return afterChange(studio, r);
}
// 自由に置く / 並びに戻す(右クリックの品書き)。今の場所のまま自由にする(箱の中の左・上は測りから)
function placeStep(studio, to) {
  const c = ctxOf(studio);
  if (c.loc && !c.loc.parent && to === 'free') return refuse(studio, NOTICES.rootNotFree, 'root');
  if (!c.loc || !c.loc.parent) return no('root');
  const kind = studio.width().kind;
  const cur = effectivePosition(c.loc.el, kind);
  if (cur === to) return { ok: true, changed: false };
  if (to === 'flow') {
    const r = studio.change((d) => { toFlow(d, c.id, { kind }); });
    return afterChange(studio, r);
  }
  const ov = studio.overlay;
  const me = ov && ov.stageRectOf ? ov.stageRectOf(c.id) : null;
  const box = ov && ov.stageRectOf ? ov.stageRectOf(c.loc.parent.id) : null;
  const left = me && box ? Math.round(me.x - box.x) : 0;
  const top = me && box ? Math.round(me.y - box.y) : 0;
  const r = studio.change((d) => { toFree(d, c.id, { kind, left, top, boxSize: box ? box.h : 0 }); });
  return afterChange(studio, r);
}

// ---------- 画面へのつなぎ ----------
function idsOf(site) { // id → 親の id(全部のページ)
  const map = new Map();
  const go = (el, parent, d) => {
    if (!isObj(el) || d > 20) return;
    if (typeof el.id === 'string') map.set(el.id, parent);
    for (const k of kidsOf(el)) go(k, el.id, d + 1);
  };
  for (const p of (site && Array.isArray(site[K.pages]) ? site[K.pages] : [])) if (p) go(p[K.body], null, 0);
  return map;
}

export function mount(studio, doc = globalThis.document) {
  studio.commands = commands;
  const onKey = (e) => {
    if (e.defaultPrevented) return; // 引いている間の Esc など、先に受けた物がある
    const st = {
      textEditing: studio.textEditing === true,
      hasSelection: !!studio.selected(),
      hasClip: hasClip(),
      readOnly: !!studio.readOnly,
      dragging: studio.dragging === true,
    };
    const cmd = keyToCommand(e, st);
    if (!cmd) return;
    e.preventDefault();
    commands[cmd.name](studio, cmd.arg);
  };
  const onKeyUp = (e) => { if (e && typeof e.key === 'string' && e.key.startsWith('Arrow')) closeNudge(studio); };
  if (doc && doc.addEventListener) { doc.addEventListener('keydown', onKey); doc.addEventListener('keyup', onKeyUp); }

  // 選んでいる物が消えたら(消す・戻す・やり直す)、残っている親を選ぶ(7-4 の 15)
  let lastSel = null;
  let parents = idsOf(studio.site.read());
  const off = studio.on((ev) => {
    if (ev.type === 'select') {
      if (ev.id) { lastSel = ev.id; parents = idsOf(studio.site.read()); return; }
      const now = idsOf(studio.site.read());
      if (lastSel && !now.has(lastSel)) { // 形が変わって消えた(選びをやめただけなら、残っている)
        let p = parents.get(lastSel);
        while (p && !now.has(p)) p = parents.get(p);
        const lost = lastSel;
        lastSel = null;
        if (p && studio.page && ctxPageHas(studio, p) && lost) studio.select(p);
      } else lastSel = null;
      parents = now;
    } else if (ev.type === 'site') {
      if (studio.selected()) parents = idsOf(studio.site.read());
    }
  });
  return () => { off(); if (doc && doc.removeEventListener) { doc.removeEventListener('keydown', onKey); doc.removeEventListener('keyup', onKeyUp); } };
}
function ctxPageHas(studio, id) {
  const root = pageRoot(studio.site.read(), studio.page());
  return !!(root && locate(root, id));
}
