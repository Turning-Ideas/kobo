// public/v4/kits-panel.js : 左の欄「テンプレート」(設計書 第 4 版 4-2・7-3 の W19-1。単位 W19)
// 24 枚のカード(動き 17・部品 7)。動きのカード: 選んでいる物へクリックで当てる・真ん中の物へドラッグでも当てる。
// 部品のカード: クリックで足す・真ん中へドラッグで置く(add-panel.js と同じ手。Alt を押しながら離すと「自由」。PC の幅だけ)。
// 当てる・置く = 既定の値で、戻す 1 回の変更。当てたら右の欄の「動き」(motion-panel.js)を開く。
// 守る事: この中の JS に日本語を直接書かない(コメントは可)。画面の字は words.mjs から。サイトの値の日本語の名前は、motion-panel.js の K の表と、下の Q の表に \uXXXX で持つ。
//   innerHTML は使わない。style 属性・style タグを書かない(JS からの el.style.x は可)。
//
// 画面なしで試せる関数: planKey・placeKit・pickTarget(Node の試験 tests/v4-kits.test.mjs が動かす)

import { walkElements } from '../shared/model.mjs';
import { NAMES, NOTICES } from './words.mjs';
import { icon } from './icons.mjs';
import { applyAdd, planAdd, clickTarget, dropTarget, freePlace, placeTarget, targetOf, findPage, locate, classOf, itemHeightOf } from './add-panel.js';
import { placeMode } from './place-mode.js';
import { K, MOTION_IDS, PART_IDS, rowOf, findEl, fits, applyRecipe } from './motion-panel.js';

// 名前(Unicode の書き方。コメントが読み方)
const Q = {
  assets: '\u7d75',              // 絵
  measure: '\u6e2c\u308a',           // 測り(窓の口)
};

const ICON_OF = {
  kitReveal: 'motion', kitScroll: 'down', kitHoverCard: 'box', kitButtonFeel: 'button', kitImageFeel: 'assets', kitTextFx: 'text', kitToggle: 'down',
  kitBackdrop: 'look', kitMarquee: 'stackH', kitCountUp: 'add', kitTyping: 'text', kitQa: 'part', kitCarousel: 'flow',
  kitCanvasA: 'look', kitCanvasB: 'look', kitCanvasC: 'look', kitSeason: 'look', kitConfetti: 'motion',
  kitSpinner: 'part', kitLoader: 'part', kitWeather: 'part', kitSplash: 'part', kitMenu: 'part', kitNav: 'part', kitProductCard: 'box', kit3d: 'box',
};
const DRAG_START = 5; // これだけ動いたらドラッグ(px)
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

// ---------- 画面なしの決まり ----------
// 部品を置く時の「形の見積もり」は、同じ段数の箱(商品カードだけは、その集まり)で行う
export const planKey = (id) => (id === 'kitProductCard' ? 'setProductCard' : 'box');

// 本物の木(draft)に部品を足す。箱を 1 つ足して、決まった形(kit)に直す(自由に置く時の決まりも add-panel.js のまま)。戻り {ok, id}
export function placeKit(draft, pageId, id, target, assets = []) {
  if (!PART_IDS.includes(id)) return { ok: false, reason: 'outside' };
  const r = applyAdd(draft, pageId, planKey(id), target, assets);
  if (!r.ok) return r;
  const page = findPage(draft, pageId);
  const loc = locate(page[K.body], r.id);
  if (!loc) return { ok: false, reason: 'outside' };
  const el = loc.el;
  if (id === 'kitProductCard') { // 集まり「商品カード」に、さわると「浮く」を当てた形
    const a = applyRecipe(el, 'kitHoverCard');
    return a.ok ? { ok: true, id: r.id } : { ok: false, reason: 'outside' };
  }
  const row = rowOf(id);
  el[K.kind] = 'kit';
  el[K.body] = { [K.type]: row[K.type], [K.vals]: {} };
  delete el[K.kids];
  return { ok: true, id: r.id };
}

// 点(窓の中の座標)の下にある、動きを当てられる物のうち、いちばん小さい物。rects = 測りの返事か items の配列
export function pickTarget(site, pageId, pt, rects, id) {
  const page = findPage(site, pageId);
  const items = Array.isArray(rects) ? rects : rects && Array.isArray(rects.items) ? rects.items : [];
  if (!page || !page[K.body] || !pt) return { ok: false, reason: 'outside' };
  const map = new Map();
  for (const it of items) if (Array.isArray(it) && it.length === 5) map.set(it[0], { x: it[1], y: it[2], w: it[3], h: it[4] });
  let best = null;
  walkElements(page[K.body], (el) => {
    const r = map.get(classOf(el.id));
    if (!r || pt.x < r.x || pt.x > r.x + r.w || pt.y < r.y || pt.y > r.y + r.h) return;
    if (!fits(el, id)) return;
    const area = r.w * r.h;
    if (!best || area <= best.area) best = { el, r, area };
  });
  return best ? { ok: true, id: best.el.id, box: { ...best.r } } : { ok: false, reason: 'outside' };
}

// ---------- 画面 ----------
function h(tag, cls) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}

export function mount(studio) {
  studio.css('kits-panel.css');
  const root = h('div', 'kp');
  root.dataset.kp = 'templates';
  const cards = [];
  const cardOf = new Map();

  const group = (titleKey, sect, ids) => {
    const sec = h('section', 'kp-group');
    sec.dataset.sect = sect;
    const title = h('h2', 'kp-title');
    title.textContent = NAMES[titleKey];
    const grid = h('div', 'kp-grid');
    for (const id of ids) {
      const card = h('button', 'kp-card');
      card.type = 'button';
      card.dataset.kit = id;
      card.dataset.sect = sect;
      card.title = NAMES[id];
      card.setAttribute('aria-label', NAMES[id]);
      const ic = h('span', 'kp-ic');
      ic.append(icon(ICON_OF[id]));
      const name = h('span', 'kp-name');
      name.textContent = NAMES[id];
      card.append(ic, name);
      grid.append(card);
      cards.push(card);
      cardOf.set(id, card);
      wire(card, id);
    }
    sec.append(title, grid);
    root.append(sec);
  };

  const guideApi = () => { const g = studio.overlay && studio.overlay.guide; return g && typeof g.line === 'function' && typeof g.box === 'function' && typeof g.clear === 'function' ? g : null; };
  const guide = (r) => {
    const g = guideApi();
    if (!g) return;
    try {
      g.clear();
      if (!r || !r.ok) return;
      if (r.box) g.box(r.box, { kind: 'drop' });
      if (!r.free && r.line && r.axis) {
        const l = r.line;
        if (r.axis === 'row') g.line({ x: l.x, y: l.y }, { x: l.x, y: l.y + l.h }, { kind: 'drop' });
        else g.line({ x: l.x, y: l.y }, { x: l.x + l.w, y: l.y }, { kind: 'drop' });
      }
    } catch { /* the line is only a hint; the template still goes in */ }
  };
  const fail = (reason) => studio.notify(reason === 'tooDeep' ? NOTICES.tooDeep : reason === 'tooMany' ? NOTICES.tooMany : NOTICES.cannotDropHere, { kind: 'error' });

  // ---- 動きを当てる ----
  function applyTo(elId, id) {
    const site = studio.site.read();
    const el = findEl(site, elId);
    if (!el) { studio.notify(NOTICES.lkNotFound, { kind: 'error' }); return false; }
    const probe = JSON.parse(JSON.stringify(el));
    const pre = applyRecipe(probe, id);
    if (!pre.ok) { studio.notify(pre.text, { kind: 'error' }); return false; }
    const res = studio.change((d) => { const e = findEl(d, elId); const r = applyRecipe(e, id); if (!r.ok) throw new Error('refused'); });
    if (!res.ok) { studio.notify(NOTICES.somethingWrong, { kind: 'error' }); return false; }
    studio.select(elId);
    studio.right.open('motion');
    return true;
  }
  function clickMotion(id) {
    const sel = studio.selected();
    if (!sel) { studio.notify(NOTICES.lkNoSelect, { kind: 'error' }); return; }
    applyTo(sel, id);
  }

  // ---- 部品を置く ----
  function putPart(id, target) {
    const site = studio.site.read();
    const pageId = studio.page();
    const plan = planAdd(site, pageId, planKey(id), target);
    if (!plan.ok) { fail(plan.reason); return false; }
    let made = null;
    const res = studio.change((d) => {
      const r = placeKit(d, pageId, id, target, site[Q.assets] || []);
      if (!r.ok) throw new Error('refused');
      made = r.id;
    });
    if (!res.ok || !made) { fail('x'); return false; }
    studio.select(made);
    studio.left.afterPlace();
    studio.right.open('motion');
    return true;
  }
  const pm = placeMode(studio);
  function clickPart(id) {
    pm.cancel();
    const target = clickTarget(studio.site.read(), studio.page(), studio.selected());
    if (!target) { fail('x'); return; }
    putPart(id, target);
  }

  function click(id, e) {
    if (studio.readOnly) return;
    if (!PART_IDS.includes(id)) { clickMotion(id); return; }
    if (e.detail === 0) { clickPart(id); return; } // キーの Enter・Space: 今までの足し方
    pm.start({ // マウス・指: 置くモード(クリックした所に置く)
      card: cardOf.get(id),
      paneKey: 'templates',
      target: (pt, m, mode, kind) => placeTarget(studio.site.read(), studio.page(), pt, m, { mode, height: itemHeightOf(planKey(id)), widthKind: kind }),
      check: (res) => planAdd(studio.site.read(), studio.page(), planKey(id), targetOf(res, studio.width().kind)),
      commit: (res) => putPart(id, targetOf(res, studio.width().kind)),
    });
  }

  // ---- ドラッグ ----
  function framePoint(e) {
    const frame = studio.el.host.querySelector('iframe');
    if (!frame) return null;
    const fr = frame.getBoundingClientRect();
    if (e.clientX < fr.left || e.clientX > fr.right || e.clientY < fr.top || e.clientY > fr.bottom) return null;
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    if (!hit || !studio.el.stage.contains(hit)) return null;
    const s = fr.width / (frame.offsetWidth || 1);
    return { x: (e.clientX - fr.left) / s, y: (e.clientY - fr.top) / s };
  }
  const wantFree = (e) => (typeof studio.moveMode === 'function' ? studio.moveMode() : 'flow') === 'free' || (!!e.altKey && studio.width().kind === 'pc'); // Alt が効くのは PC の幅だけ
  function compute(id, e) {
    const canvas = studio.canvas;
    const m = canvas && typeof canvas[Q.measure] === 'function' ? canvas[Q.measure]() : null;
    const pt = m ? framePoint(e) : null;
    if (!pt) return { ok: false, reason: 'outside' };
    const site = studio.site.read();
    if (!PART_IDS.includes(id)) return pickTarget(site, studio.page(), pt, m, id);
    const o = { height: itemHeightOf(planKey(id)), widthKind: studio.width().kind };
    if (wantFree(e)) {
      const f = freePlace(site, studio.page(), pt, m, o);
      return f.ok ? { ...f, free: true } : f;
    }
    return dropTarget(site, studio.page(), pt, m, o);
  }

  let drag = null;
  let suppressClick = false;
  function endDrag() {
    if (!drag) return;
    if (drag.ghost) drag.ghost.remove();
    guide(null);
    document.removeEventListener('keydown', onKey, true);
    drag = null;
  }
  function onKey(e) { if (e.key === 'Escape' && drag) { e.preventDefault(); e.stopPropagation(); endDrag(); } }
  function paintGhost(e, res) {
    const g = drag.ghost;
    g.style.left = `${e.clientX + 12}px`;
    g.style.top = `${e.clientY + 12}px`;
    g.dataset.ok = String(!!res.ok);
    g.dataset.free = String(wantFree(e));
    g.dataset.reason = res.ok ? '' : String(res.reason || '');
    if (res.ok) g.dataset.target = String(res.id || res.parentId || ''); else delete g.dataset.target;
  }
  function wire(card, id) {
    card.addEventListener('click', (e) => { if (suppressClick) return; click(id, e); });
    card.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || studio.readOnly) return;
      suppressClick = false;
      drag = { id, pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, active: false, ghost: null, result: null };
      try { card.setPointerCapture(e.pointerId); } catch { /* capture failed: still works over the card */ }
      document.addEventListener('keydown', onKey, true);
    });
    card.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (!drag.active) {
        if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < DRAG_START) return;
        drag.active = true;
        pm.cancel();
        suppressClick = true;
        const g = h('div', 'kp-ghost');
        g.setAttribute('aria-hidden', 'true');
        g.append(icon(ICON_OF[id]));
        const n = h('span', 'kp-ghost-name');
        n.textContent = NAMES[id];
        g.append(n);
        document.body.append(g);
        drag.ghost = g;
      }
      drag.result = compute(id, e);
      paintGhost(e, drag.result);
      guide(drag.result);
    });
    const finish = (e, cancel) => {
      setTimeout(() => { suppressClick = false; }, 0);
      if (!drag || e.pointerId !== drag.pointerId) return;
      const d = drag;
      const was = d.active;
      let res = null;
      if (was && !cancel) res = compute(d.id, e);
      endDrag();
      try { card.releasePointerCapture(e.pointerId); } catch { /* not captured */ }
      if (was && !cancel && (!res || !res.ok) && PART_IDS.includes(d.id) && studio.workspace && typeof studio.workspace.dropWith === 'function'
        && studio.workspace.dropWith((draft, pageId, target) => placeKit(draft, pageId, d.id, target, studio.site.read()[Q.assets] || []), e, d.id === 'kitProductCard' ? 640 : 320)) return; // let go on the workspace (design v4 ch.9)
      if (!was || cancel || !res || !res.ok) return;
      if (!PART_IDS.includes(d.id)) { applyTo(res.id, d.id); return; }
      putPart(d.id, targetOf(res, studio.width().kind));
    };
    card.addEventListener('pointerup', (e) => finish(e, false));
    card.addEventListener('pointercancel', (e) => finish(e, true));
  }

  group('motion', 'motion', MOTION_IDS);
  group('part', 'part', PART_IDS);
  studio.left.add('templates', root);
  const paintReadOnly = () => { for (const c of cards) c.disabled = !!studio.readOnly; };
  paintReadOnly();
  studio.on((e) => { if (e && e.type === 'site') paintReadOnly(); });
}

