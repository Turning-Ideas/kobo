// public/v4/tree.js : 左の欄「レイヤー」(設計書 第 4 版 1-2・2-2・7-3 の W11。単位 W11)
// ページの中の物を木にして並べる。行を押すと選び、真ん中の窓がその物の見える所まで動く。
// 行を引くと、順番と入る箱が変わる(前・後ろ・箱の中)。自分の中と 9 段目へは入れない。1 回引く=戻す 1 回。Esc で取り消し。
// 守る事: この中の JS に日本語を直接書かない(コメントは可)。画面の字は words.mjs から。サイトの値の日本語の名前は、下の K の表に \uXXXX で持つ。
//   innerHTML は使わない(サイトの字は textContent だけ)。style 属性・style タグを書かない(JS からの el.style.x は可)。
//
// 画面なしで試せる関数: pageRoot・locate・heightOf・flatRows・zoneFor・planMove。
// planMove(site, pageId, srcId, dstId, where) -> {ok:true, noop, run(draft)} か {ok:false, reason:'self'|'tooDeep'|'cannot'}
//   where = 'before' | 'after' | 'inside'。noop=true は「引いても形が変わらない」(履歴に積まない)。

import { LIMITS } from '../shared/model.mjs';
import { NAMES, NOTICES } from './words.mjs';
import { icon } from './icons.mjs';

// サイトの値・窓の口の日本語の名前(コメントが読み方)
const K = {
  pages: '\u30da\u30fc\u30b8',        // ページ
  body: '\u4e2d\u8eab',               // 中身
  kids: '\u5b50',                     // 子
  kind: '\u7a2e\u985e',               // 種類
  text: '\u5b57',                     // 字
  alt: '\u8aac\u660e',                // 説明
  level: '\u898b\u51fa\u3057\u306e\u6bb5', // 見出しの段
  depth: '\u6df1\u3055',              // 深さ(LIMITS)
  measure: '\u6e2c\u308a',            // 測り(窓の口)
  ws: '\u4f5c\u696d\u30b9\u30da\u30fc\u30b9', // 作業スペース
  el: '\u8981\u7d20',                  // 要素
};
const MAX_WALK = 40; // 形は model が確かめ済み(深さ 8)。それでも、こわれた形で止まらないための歯止め
const DRAG_START = 5; // px。これだけ動くまでは「押しただけ」
const EDGE = 28; // px。引いて欄の上下の端に近づくと、欄が動く
const MARGIN = 24; // px。窓を動かす時の余白

const kidsOf = (el) => (el && Array.isArray(el[K.kids]) ? el[K.kids] : []);

export function pageRoot(site, pageId) {
  const p = site && Array.isArray(site[K.pages]) ? site[K.pages].find((x) => x && x.id === pageId) : null;
  return p && p[K.body] && typeof p[K.body] === 'object' ? p[K.body] : null;
}

// root の中の id を探す。戻り {el, parent, index, depth}(root は parent=null・depth=1)か null
export function locate(root, id) {
  if (!root) return null;
  const stack = [{ el: root, parent: null, index: 0, depth: 1 }];
  while (stack.length) {
    const n = stack.pop();
    if (n.el && n.el.id === id) return n;
    if (n.depth >= MAX_WALK) continue;
    const k = kidsOf(n.el);
    for (let i = 0; i < k.length; i++) if (k[i] && typeof k[i] === 'object') stack.push({ el: k[i], parent: n.el, index: i, depth: n.depth + 1 });
  }
  return null;
}

export function heightOf(el, d = 0) {
  if (!el || d > MAX_WALK) return 0;
  let h = 0;
  for (const k of kidsOf(el)) h = Math.max(h, heightOf(k, d + 1));
  return h + 1;
}

// 見える順(上から下)の行。戻り [{el, depth, isRoot}]
export function flatRows(root) {
  const out = [];
  const go = (el, depth, isRoot) => {
    if (!el || typeof el !== 'object' || depth > MAX_WALK) return;
    out.push({ el, depth, isRoot });
    for (const k of kidsOf(el)) go(k, depth + 1, false);
  };
  go(root, 1, true);
  return out;
}

// 行の中の高さの割合(0〜1)→ 前・後ろ・箱の中。根の行は、中だけ
export function zoneFor(frac, isBox, isRoot) {
  if (isRoot) return 'inside';
  if (isBox) return frac < 0.25 ? 'before' : frac > 0.75 ? 'after' : 'inside';
  return frac < 0.5 ? 'before' : 'after';
}

export function planMove(site, pageId, srcId, dstId, where) {
  const root = pageRoot(site, pageId);
  if (!root) return { ok: false, reason: 'cannot' };
  const src = locate(root, srcId);
  if (!src || !src.parent) return { ok: false, reason: 'cannot' }; // 根は動かせない
  const dst = locate(root, dstId);
  if (!dst) return { ok: false, reason: 'cannot' };
  if (where !== 'before' && where !== 'after' && where !== 'inside') return { ok: false, reason: 'cannot' };
  if (dstId === srcId || locate(src.el, dstId)) return { ok: false, reason: 'self' }; // 自分の中・自分の隣へは入れない
  let newDepth;
  if (where === 'inside') {
    if (dst.el[K.kind] !== 'box' && dst.el[K.kind] !== 'form') return { ok: false, reason: 'cannot' }; // フォームにも入れられる
    newDepth = dst.depth + 1;
  } else {
    if (!dst.parent) return { ok: false, reason: 'cannot' };
    newDepth = dst.depth;
  }
  if (newDepth + heightOf(src.el) - 1 > LIMITS[K.depth]) return { ok: false, reason: 'tooDeep' };
  // 引いても形が変わらないか
  let noop = false;
  if (where === 'inside') {
    const k = kidsOf(dst.el);
    noop = dst.el === src.parent && k[k.length - 1] === src.el;
  } else if (dst.parent === src.parent) {
    let to = dst.index + (where === 'after' ? 1 : 0);
    if (src.index < to) to -= 1;
    noop = to === src.index;
  }
  return {
    ok: true,
    noop,
    run(d) {
      const r = pageRoot(d, pageId);
      const s = r && locate(r, srcId);
      if (!s || !s.parent) throw new Error('move');
      s.parent[K.kids].splice(s.index, 1);
      const t = locate(r, dstId);
      if (!t) throw new Error('move'); // 投げれば、履歴は変わらない
      if (where === 'inside') {
        if (!Array.isArray(t.el[K.kids])) t.el[K.kids] = [];
        t.el[K.kids].push(s.el);
      } else {
        t.parent[K.kids].splice(t.index + (where === 'after' ? 1 : 0), 0, s.el);
      }
    },
  };
}

// 種類 → 絵記号の名前・名前の字のキー(絵と問いは、絵の置き場と同じ形)
const ICON_OF = { box: 'box', text: 'text', heading: 'text', button: 'button', image: 'assets', part: 'part' };
function kindKey(el) {
  const k = el[K.kind];
  if (k === 'text') {
    const lv = el[K.body] && el[K.body][K.level];
    return typeof lv === 'string' && lv !== 'p' ? 'heading' : 'text';
  }
  return k === 'box' || k === 'button' || k === 'image' ? k : 'part';
}
// サイトの字の頭(今の木と同じ決まり: 空白を 1 つに・14 字まで)
function headOf(el) {
  const c = el[K.body] || {};
  const k = el[K.kind];
  let t = k === 'text' || k === 'button' ? c[K.text] : k === 'image' ? c[K.alt] : '';
  t = String(t || '').replace(/\s+/g, ' ').trim();
  return t.length > 14 ? t.slice(0, 14) + String.fromCharCode(0x2026) : t;
}

const h = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };

export function mount(studio) {
  studio.css('tree.css');
  const root = h('div', 'v4t-root');
  const list = h('div', 'v4t-list');
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', NAMES.layers);
  root.append(list);
  // 第 4 版 11 章: 作業スペースの物も、一覧の下の組に出す(押すと選ぶ)
  const wsBox = h('div', 'v4t-ws');
  const wsHead = h('p', 'v4t-ws-head');
  wsHead.textContent = NOTICES.lblWs;
  const wsList = h('div', 'v4t-list v4t-ws-list');
  wsList.setAttribute('role', 'group');
  wsList.setAttribute('aria-label', NOTICES.lblWs);
  wsBox.append(wsHead, wsList);
  root.append(wsBox);
  studio.left.add('layers', root);
  const shut = new Set(); // 閉じた箱の id(開け閉め。第 4 版 11 章)

  let drag = null; // {id, pointerId, sx, sy, active, ghost, row, mark}
  let suppress = false;

  const rowOf = (id) => (id ? list.querySelector(`.v4t-row[data-id="${CSS.escape(id)}"]`) : null);
  const allRows = () => [...list.querySelectorAll('.v4t-row')];

  function render() {
    if (drag && drag.active) return;
    const site = studio.site.read();
    const rootEl = site ? pageRoot(site, studio.page()) : null;
    const a = document.activeElement;
    const focusId = a && list.contains(a) && a.dataset ? a.dataset.id || null : null;
    list.textContent = '';
    let hideBelow = Infinity;
    for (const r of rootEl ? flatRows(rootEl) : []) {
      if (r.depth <= hideBelow) hideBelow = Infinity;
      if (r.depth > hideBelow) continue; // 閉じた箱の中
      const hasKids = kidsOf(r.el).length > 0;
      if (hasKids && shut.has(r.el.id)) hideBelow = r.depth;
      const key = kindKey(r.el);
      const b = h('button', `v4t-row d${Math.min(r.depth, 9)}`);
      b.type = 'button';
      b.dataset.id = r.el.id;
      b.dataset.kind = String(r.el[K.kind]);
      b.dataset.depth = String(r.depth);
      if (r.isRoot) b.dataset.root = '1';
      b.tabIndex = -1;
      const ic = h('span', 'v4t-ic');
      ic.append(icon(ICON_OF[key]));
      // 種類の名前と名前の 2 重にしない: 字の頭(名前)があればそれだけ・無ければ種類の名前だけ(種類は絵記号でも分かる)
      const t = headOf(r.el);
      const label = h('span', t ? 'v4t-head' : 'v4t-name');
      label.textContent = t || NAMES[key];
      b.title = t ? `${NAMES[key]} ${t}` : NAMES[key];
      b.setAttribute('aria-label', b.title);
      if (hasKids) {
        const open = !shut.has(r.el.id);
        const car = h('span', 'v4t-caret');
        car.dataset.caret = '1';
        car.setAttribute('aria-hidden', 'true');
        car.textContent = open ? '\u25be' : '\u25b8';
        b.setAttribute('aria-expanded', open ? 'true' : 'false');
        b.prepend(car);
      }
      b.append(ic, label);
      list.append(b);
    }
    renderWs(site);
    paintSel();
    if (focusId) { const f = rowOf(focusId); if (f) f.focus(); }
  }

  // 作業スペースの組(1 段目は物・その下に中の物)
  function renderWs(site) {
    wsList.textContent = '';
    const items = site && Array.isArray(site[K.ws]) ? site[K.ws] : [];
    wsBox.hidden = items.length === 0;
    for (const it of items) {
      const top = it && it[K.el];
      if (!top || typeof top.id !== 'string') continue;
      for (const r of flatRows(top)) {
        const key = kindKey(r.el);
        const b = h('button', `v4t-row d${Math.min(r.depth, 9)}`);
        b.type = 'button';
        b.dataset.wsItem = top.id;
        b.dataset.id = r.el.id;
        const ic = h('span', 'v4t-ic');
        ic.append(icon(ICON_OF[key]));
        const t = headOf(r.el);
        const label = h('span', t ? 'v4t-head' : 'v4t-name');
        label.textContent = t || NAMES[key];
        b.title = t ? `${NAMES[key]} ${t}` : NAMES[key];
        b.setAttribute('aria-label', b.title);
        b.append(ic, label);
        wsList.append(b);
      }
    }
    paintWs();
  }
  function paintWs() {
    const cur = studio.workspace && typeof studio.workspace.selectedEl === 'function' ? studio.workspace.selectedEl() : null;
    for (const b of wsList.querySelectorAll('.v4t-row')) {
      const on = !!cur && b.dataset.wsItem === cur.item && b.dataset.id === cur.el;
      b.classList.toggle('is-sel', on);
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    }
  }
  wsList.addEventListener('click', (e) => {
    const row = e.target.closest ? e.target.closest('.v4t-row') : null;
    if (!row || !studio.workspace) return;
    studio.workspace.select(row.dataset.wsItem, row.dataset.id === row.dataset.wsItem ? null : row.dataset.id);
    paintWs();
  });
  // 選んだ物が閉じた箱の中なら、その上の箱を開く(一覧と画面の選びを合わせる)
  function openTo(id) {
    const site = studio.site.read();
    const rootEl = site ? pageRoot(site, studio.page()) : null;
    if (!rootEl || !id || rowOf(id)) return false;
    let changed = false;
    const walk = (el, path) => {
      if (!el || typeof el !== 'object') return false;
      if (el.id === id) { for (const p of path) if (shut.delete(p)) changed = true; return true; }
      return kidsOf(el).some((k) => walk(k, [...path, el.id]));
    };
    walk(rootEl, []);
    if (changed) render();
    return changed;
  }
  function toggleOpen(id, open) {
    if (open === undefined) open = shut.has(id);
    if (open) shut.delete(id); else shut.add(id);
    render();
    const r = rowOf(id);
    if (r) r.focus();
  }

  function paintSel() {
    const sel = studio.selected();
    const rows = allRows();
    let anchor = null;
    for (const b of rows) {
      const on = b.dataset.id === sel;
      b.classList.toggle('is-sel', on);
      if (on) { b.setAttribute('aria-current', 'true'); anchor = b; } else b.removeAttribute('aria-current');
    }
    if (!anchor) anchor = rows[0] || null;
    for (const b of rows) b.tabIndex = b === anchor ? 0 : -1;
  }

  // 選んだ行が、欄の中で見える所へ(欄の中だけを動かす。ほかの所は動かさない)
  function revealRow() {
    const row = rowOf(studio.selected());
    const box = root.closest('.v4-pane-body');
    if (!row || !box || box.clientHeight === 0) return;
    const rb = row.getBoundingClientRect();
    const bb = box.getBoundingClientRect();
    if (rb.top < bb.top) box.scrollTop -= bb.top - rb.top + 4;
    else if (rb.bottom > bb.bottom) box.scrollTop += rb.bottom - bb.bottom + 4;
  }

  // 真ん中の窓を、その物が見える所まで動かす(窓の測りと窓の場所から、親の側で動かす。見えていれば動かさない)
  function revealInCanvas(id) {
    const c = studio.canvas;
    const m = c && typeof c[K.measure] === 'function' ? c[K.measure]() : null;
    const frame = studio.el.host.querySelector('iframe');
    if (!m || !frame) return false;
    const cls = /^e[0-9]+$/.test(id) ? id : `e-${id}`;
    const it = m.items.find((i) => i[0] === cls);
    if (!it) return false;
    const fr = frame.getBoundingClientRect();
    const s = fr.width / (frame.offsetWidth || 1);
    const top = fr.top + it[2] * s;
    const bottom = top + it[4] * s;
    const stage = studio.el.stage;
    const sb = stage.getBoundingClientRect();
    if (top >= sb.top + 2 && bottom <= sb.bottom - 2) return true; // もう見えている
    if (top < sb.top + 2 || bottom - top > sb.height - MARGIN * 2) stage.scrollTop += top - sb.top - MARGIN; // 上が隠れている・大きすぎる物は、上を合わせる
    else stage.scrollTop += bottom - sb.bottom + MARGIN;
    return true;
  }

  // ----- 引く -----
  function clearMark() {
    if (drag && drag.mark) { drag.mark.row.classList.remove('drop-before', 'drop-after', 'drop-inside', 'drop-no'); drag.mark = null; }
  }
  function setMark(row, zone, okFlag) {
    if (drag.mark && drag.mark.row === row && drag.mark.zone === zone && drag.mark.ok === okFlag) return;
    clearMark();
    row.classList.add(okFlag ? `drop-${zone}` : 'drop-no');
    drag.mark = { row, zone, ok: okFlag };
  }
  function endDrag() {
    if (!drag) return;
    clearMark();
    if (drag.ghost) drag.ghost.remove();
    const r = rowOf(drag.id);
    if (r) { r.classList.remove('is-drag'); try { r.releasePointerCapture(drag.pointerId); } catch { /* ok */ } }
    document.removeEventListener('keydown', onKey, true);
    drag = null;
  }
  function onKey(e) { if (e.key === 'Escape' && drag) { e.preventDefault(); e.stopPropagation(); endDrag(); } }

  // 指の下の行と入れ先を決める。戻り {row, zone, plan} か null
  function targetAt(x, y) {
    const hit = document.elementFromPoint(x, y);
    const row = hit && hit.closest ? hit.closest('.v4t-row') : null;
    if (!row || !list.contains(row)) return null;
    const r = row.getBoundingClientRect();
    const frac = r.height > 0 ? (y - r.top) / r.height : 0.5;
    const zone = zoneFor(frac, row.dataset.kind === 'box' || row.dataset.kind === 'form', row.dataset.root === '1');
    const plan = planMove(studio.site.read(), studio.page(), drag.id, row.dataset.id, zone);
    return { row, zone, plan };
  }
  function nudgeScroll(y) {
    const box = root.closest('.v4-pane-body');
    if (!box) return;
    const bb = box.getBoundingClientRect();
    if (y < bb.top + EDGE) box.scrollTop -= 12;
    else if (y > bb.bottom - EDGE) box.scrollTop += 12;
  }

  list.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || studio.readOnly) return;
    const row = e.target.closest ? e.target.closest('.v4t-row') : null;
    if (!row || row.dataset.root === '1') return;
    drag = { id: row.dataset.id, pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, active: false, ghost: null, mark: null };
    try { row.setPointerCapture(e.pointerId); } catch { /* ok */ }
    document.addEventListener('keydown', onKey, true);
  });
  list.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (!drag.active) {
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < DRAG_START) return;
      drag.active = true;
      const src = rowOf(drag.id);
      if (src) src.classList.add('is-drag');
      const g = h('div', 'v4t-ghost');
      g.setAttribute('aria-hidden', 'true');
      const gn = h('span', 'v4t-ghost-name');
      gn.textContent = src ? src.getAttribute('aria-label') || '' : '';
      g.append(gn);
      document.body.append(g);
      drag.ghost = g;
    }
    drag.ghost.style.left = `${e.clientX + 12}px`;
    drag.ghost.style.top = `${e.clientY + 12}px`;
    nudgeScroll(e.clientY);
    const t = targetAt(e.clientX, e.clientY);
    if (!t) { clearMark(); drag.ghost.dataset.ok = 'false'; return; }
    drag.ghost.dataset.ok = String(t.plan.ok);
    setMark(t.row, t.zone, t.plan.ok);
  });
  const finish = (e, cancel) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const d = drag;
    const t = d.active && !cancel ? targetAt(e.clientX, e.clientY) : null;
    const was = d.active;
    endDrag();
    if (!was) return;
    suppress = true;
    setTimeout(() => { suppress = false; }, 0);
    if (!t) return; // 欄の外・Esc: 何も変えない
    const plan = t.plan;
    if (!plan.ok) { studio.notify(plan.reason === 'tooDeep' ? NOTICES.tooDeep : NOTICES.cannotDropHere, { kind: 'error' }); return; }
    if (plan.noop) return;
    const res = studio.change((draft) => plan.run(draft));
    if (!res.ok) { studio.notify(NOTICES.cannotDropHere, { kind: 'error' }); return; }
    studio.select(d.id);
  };
  list.addEventListener('pointerup', (e) => finish(e, false));
  list.addEventListener('pointercancel', (e) => finish(e, true));

  // ----- 押す・キー -----
  list.addEventListener('click', (e) => {
    if (suppress) return;
    const row = e.target.closest ? e.target.closest('.v4t-row') : null;
    if (!row) return;
    if (e.target.closest('[data-caret]')) { toggleOpen(row.dataset.id); return; } // 開け閉め
    studio.select(row.dataset.id);
    paintSel();
    revealInCanvas(row.dataset.id);
  });
  list.addEventListener('focusin', (e) => {
    const row = e.target.closest ? e.target.closest('.v4t-row') : null;
    if (!row) return;
    for (const b of allRows()) b.tabIndex = b === row ? 0 : -1;
  });
  list.addEventListener('keydown', (e) => {
    const row = e.target.closest ? e.target.closest('.v4t-row') : null;
    if (!row) return;
    const rows = allRows();
    const i = rows.indexOf(row);
    let next = null;
    if (e.key === 'ArrowDown') next = rows[i + 1];
    else if (e.key === 'ArrowUp') next = rows[i - 1];
    else if (e.key === 'Home') next = rows[0];
    else if (e.key === 'End') next = rows[rows.length - 1];
    else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && row.hasAttribute('aria-expanded')) { e.preventDefault(); toggleOpen(row.dataset.id, e.key === 'ArrowRight'); return; }
    else return;
    e.preventDefault();
    if (next) next.focus();
  });

  studio.on((ev) => {
    if (ev.type === 'site' || ev.type === 'page') render();
    else if (ev.type === 'select') { openTo(studio.selected()); paintSel(); revealRow(); }
    else if (ev.type === 'wsSelect') paintWs();
    else if (ev.type === 'pane' && ev.open && ev.side === 'left' && ev.key === 'layers') revealRow();
  });
  render();
}
