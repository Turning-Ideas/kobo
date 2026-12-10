// public/v4/move-flow.js : 「並ぶ」の物を、真ん中でドラッグして順番と入れ先を変える(設計書 第 4 版 2-2 の(ア)・2-5・2-7。単位 W7)
// 部品の口(app.js の約束)。親の層(studio.overlay)の onGrab を使い、押した物が「並ぶ」(自由でない)時だけ受け持つ。
// 「自由」の物は W8(move-free.js)の番。根(ページのいちばん外の箱)は動かさない。
//
// 守る事: ① この中の JS に日本語を直接書かない(サイトの値の名前は下の K に \uXXXX で持つ。画面の字は words.mjs から)。
//   ② innerHTML・style 属性・style タグは使わない(JS からの el.style.x は可)。③ 変える時は studio.change を 1 回だけ(離した時。1 回のドラッグ=戻す 1 回)。
//
// ■ 動き
//   あそび 4px(画面の px)を超えるまで動かさない。超えると、つかむ形のカーソルと、引いている物のうすい写しが出る。
//   引いている間、動かすたびに(すぐ)入る線と入る箱の枠を出す。入れ先と順番は add-panel.js の dropTarget で出し、移す計画は tree.js の planMove と同じ
//   (自分の中へは入らない・9 段目へは入らない。そこでは線を出さず、離しても変わらない)。同じ所へ離したら何も積まない。
//   真ん中の地(studio.el.stage)の上下の端から 40px 以内へ引くと、地が自動でスクロールする(1 秒に 240px 以上。端へ近いほど速い)。
//   Esc で取り消し(変えていないので site.json の差 0・線も消える)。動かし方が「並び」で、PC の幅の時は、Alt を押して離すと、
//   move-free.js の dropAsFreeAt でその所に「自由」で置く(無ければ何もしない)。タブレット・スマホの幅では Alt は何も変えない(その幅の自由は右の欄の「位置」)。
//   離す時に計算が投げても、必ず片づける(引いている印 studio.dragging・受け手・線・写しを残さない)。
// ■ 画面なしで試せる関数
//   passedSlop(dx, dy, slop?) -> bool              あそびを超えたか
//   autoScrollSpeed(distToEdge) -> px/秒            端までの距離(内側が正・外が負)から速さ。40 を超えたら 0
//   autoScrollStep(y, rect, dtMs) -> px(符号つき)   rect={top,bottom}(地の四角)。上の端は負・下の端は正・間は 0
//   planDrop(site, pageId, srcId, pt, rects, {widthKind}) -> {ok, noop, run(draft), target, dstId, where} | {ok:false, reason}
//   guideShapes(target) -> {box, line:{a,b}|null}   入る先(dropTarget の戻り)から、層に描く形(stage)
//   commitDrop(studio, plan) -> {ok, changed}       1 回の変更で入れる

import { dropTarget } from './add-panel.js';
import { planMove, pageRoot, locate, heightOf } from './tree.js';
import { NOTICES } from './words.mjs';
import { planFreeDrop, alignAfterDrop } from './move-free.js';

const K = {
  state: '\u72b6\u614b',            // state (canvas)
  drawn: '\u63cf\u3044\u305f\u6570', // drawn count
  measure: '\u6e2c\u308a',          // 測り(窓の口)
};
export const SLOP = 4;
export const EDGE = 40;               // 端から、この px 以内で自動スクロール
export const SPEED_MIN = 240;         // px/秒(端の入り口)
export const SPEED_MAX = 600;         // px/秒(端、または端の外)

// ---------- 計算(DOM に触れない) ----------
export function passedSlop(dx, dy, slop = SLOP) {
  return Math.hypot(dx, dy) >= slop;
}

export function autoScrollSpeed(distToEdge) {
  if (!Number.isFinite(distToEdge) || distToEdge > EDGE) return 0;
  const depth = Math.min(1, Math.max(0, (EDGE - distToEdge) / EDGE));
  return SPEED_MIN + (SPEED_MAX - SPEED_MIN) * depth;
}

// 上の端に近い → 負(上へ)。下の端に近い → 正(下へ)。1 回に進む px は、速さ × 経った時間(経った時間は 100ms までに丸める)
export function autoScrollStep(y, rect, dtMs) {
  if (!rect || !Number.isFinite(y) || !Number.isFinite(dtMs) || dtMs <= 0) return 0;
  const dt = Math.min(100, dtMs) / 1000;
  const up = autoScrollSpeed(y - rect.top);
  const down = autoScrollSpeed(rect.bottom - y);
  if (up > 0 && up >= down) return -up * dt;
  if (down > 0) return down * dt;
  return 0;
}

// 点 pt(stage)から、入れ先と移す計画を出す。動かす物は skipId で外す(自分の中・自分の隣へは入らない)
export function planDrop(site, pageId, srcId, pt, rects, opt = {}) {
  const root = pageRoot(site, pageId);
  const src = root ? locate(root, srcId) : null;
  if (!src || !src.parent) return { ok: false, reason: 'cannot' };
  // 自分の体(子孫を含む四角)の上は「自分の中」。入る線を出さず、離しても変わらない
  const items = Array.isArray(rects) ? rects : rects && Array.isArray(rects.items) ? rects.items : [];
  const mine = items.find((i) => Array.isArray(i) && i[0] === (/^e[0-9]+$/.test(srcId) ? srcId : `e-${srcId}`));
  if (mine && pt && pt.x >= mine[1] && pt.x <= mine[1] + mine[3] && pt.y >= mine[2] && pt.y <= mine[2] + mine[4]) return { ok: false, reason: 'self' };
  const t = dropTarget(site, pageId, pt, rects, { skipId: srcId, height: heightOf(src.el), widthKind: opt.widthKind || 'pc' });
  if (!t.ok) return { ok: false, reason: t.reason };
  const dstId = t.anchorId || t.parentId;
  const where = t.anchorId ? t.mode : 'inside';
  const p = planMove(site, pageId, srcId, dstId, where);
  if (!p.ok) return { ok: false, reason: p.reason };
  return { ok: true, noop: !!p.noop, run: p.run, target: t, dstId, where };
}

export function guideShapes(t) {
  if (!t || !t.ok) return { box: null, line: null };
  let line = null;
  if (t.line) {
    const l = t.line;
    line = t.axis === 'row' ? { a: { x: l.x, y: l.y }, b: { x: l.x, y: l.y + l.h } } : { a: { x: l.x, y: l.y }, b: { x: l.x + l.w, y: l.y } };
  }
  return { box: t.box ? { ...t.box } : null, line };
}

// 1 回の変更で入れる(戻す 1 回で元)。形が変わらない・入れない計画は積まない
export function commitDrop(studio, plan) {
  if (!plan || !plan.ok || plan.noop) return { ok: false, changed: false };
  const res = studio.change((d) => { plan.run(d); });
  return { ok: !!(res && res.ok !== false), changed: !!(res && res.changed) };
}

// ---------- 画面(ブラウザだけ) ----------
// 離した所に「自由」で置く手(F2: うすい写しの左上・箱を移る・箱の高さまで、move-free.js の planFreeDrop が決める)
const defaultLoadFree = () => import('./move-free.js').then((m) => (typeof m.dropAsFreeAt === 'function' ? m.dropAsFreeAt : null)).catch(() => null);

export function mount(studio, doc = globalThis.document, opt = {}) {
  const ov = studio && studio.overlay;
  if (!ov || typeof ov.onGrab !== 'function' || !doc) return;
  const win = doc.defaultView || globalThis;
  const loadFree = opt.loadFree || defaultLoadFree;
  let session = null;

  const stageEl = () => (studio.el && studio.el.stage) || null;
  const surfaceEl = () => doc.querySelector('[data-ov=surface]');
  const setCursor = (v) => { const s = surfaceEl(); if (s) s.style.cursor = v; if (doc.body) doc.body.style.cursor = v; };
  const raf = (fn) => (typeof win.requestAnimationFrame === 'function' ? win.requestAnimationFrame(fn) : (() => { const t = setTimeout(() => fn(Date.now()), 16); if (t && typeof t.unref === 'function') t.unref(); return t; })());
  const inStage = (cx, cy) => {
    const st = stageEl();
    if (!st || typeof st.getBoundingClientRect !== 'function') return true;
    const r = st.getBoundingClientRect();
    return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
  };

  const modeNow = () => (typeof studio.moveMode === 'function' ? studio.moveMode() : 'flow'); // 口が無い間は、今までの動き(順番を変える)
  const altOn = (e) => !!(e && e.altKey) && studio.width().kind === 'pc'; // Alt が効くのは PC の幅だけ(ほかの幅は並びに固定)
  // うすい写しの左上(stage)。写しは、押した時の四角(stage)に、指の下の stage の点が動いた分を足した所。
  // stage で持つので、引く間に白い画面の縮めが変わっても(選ぶと右の欄が開いて縮む)、写しと離した後の物がずれない(ミスの記録 F-自由11)
  function ghostTopLeft(cx, cy) {
    const s = session;
    if (!s) return null;
    if (s.srect && s.p0) {
      const cur = ov.toStage(cx, cy);
      return cur ? { x: s.srect.x + (cur.x - s.p0.x), y: s.srect.y + (cur.y - s.p0.y) } : null;
    }
    return s.rect ? ov.toStage(s.rect.x + (cx - s.cx), s.rect.y + (cy - s.cy)) : null;
  }
  // 写しを、今の縮めで描く(左上と大きさを stage から画面へ)
  function paintGhost() {
    const s = session;
    if (!s || !s.ghost) return;
    const tl = ghostTopLeft(s.x, s.y);
    const a = tl && s.size ? ov.fromStage(tl.x, tl.y) : null;
    const b = a ? ov.fromStage(tl.x + s.size.w, tl.y + s.size.h) : null;
    if (a && b) Object.assign(s.ghost.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${b.x - a.x}px`, height: `${b.y - a.y}px` });
    else Object.assign(s.ghost.style, { left: `${s.rect.x + (s.x - s.cx)}px`, top: `${s.rect.y + (s.y - s.cy)}px` });
  }
  function evalAt(cx, cy) {
    const pt = ov.toStage(cx, cy);
    const m = studio.canvas && typeof studio.canvas[K.measure] === 'function' ? studio.canvas[K.measure]() : null;
    if (!pt || !m || !session) return { ok: false, reason: 'outside' };
    if (modeNow() === 'free') {
      const topLeft = ghostTopLeft(cx, cy);
      if (!topLeft || !session.size) return { ok: false, reason: 'outside' };
      const p = planFreeDrop(studio.site.read(), studio.page(), session.id, { pt, topLeft, size: session.size, rects: m, widthKind: studio.width().kind });
      return p.ok ? { ...p, freeMode: true } : p;
    }
    return planDrop(studio.site.read(), studio.page(), session.id, pt, m, { widthKind: studio.width().kind });
  }

  function paintGuides(plan, alt) {
    ov.guide.clear();
    if (!plan || !plan.ok) return;
    if (plan.freeMode) { if (plan.box) ov.guide.box(plan.box, { kind: 'drop' }); return; } // 自由モード: 入る線は出さず、入る箱の枠だけ
    if (alt) return;
    const g = guideShapes(plan.target);
    if (g.box) ov.guide.box(g.box, { kind: 'drop' });
    if (g.line) ov.guide.line(g.line.a, g.line.b, { kind: 'drop' });
  }

  function makeGhost(rect) {
    if (!rect || typeof doc.createElement !== 'function') return null;
    const g = doc.createElement('div');
    g.className = 'v4-mf-ghost';
    g.setAttribute('aria-hidden', 'true');
    g.dataset.ov = 'ghost';
    Object.assign(g.style, {
      position: 'fixed', boxSizing: 'border-box', pointerEvents: 'none', zIndex: '40', opacity: '0.45',
      border: '2px dashed #1d4ed8', background: 'rgba(29, 78, 216, 0.12)', borderRadius: '4px',
      left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px`,
    });
    doc.body.append(g);
    return g;
  }

  function begin(id, event) {
    const k = ov.kindOf(id);
    if (!k || k.root || k.free || !k.parent) return; // 根は動かさない・自由の物は W8
    const rect = ov.rectOf(id);
    const sr = typeof ov.stageRectOf === 'function' ? ov.stageRectOf(id) : null;
    const p0 = sr && typeof ov.toStage === 'function' ? ov.toStage(event.clientX, event.clientY) : null; // 押した点(stage)
    session = { size: sr ? { w: sr.w, h: sr.h } : null, srect: sr, p0, id, cx: event.clientX, cy: event.clientY, x: event.clientX, y: event.clientY, active: false, rect, ghost: null, plan: null, tick: 0, lastT: 0 };
    win.addEventListener('pointermove', onMove, { capture: true });
    win.addEventListener('pointerup', onUp, { capture: true });
    win.addEventListener('pointercancel', onCancel, { capture: true });
    win.addEventListener('keydown', onKey, { capture: true });
    studio.dragging = true; // 引いている間は、キーの近道を止める(keys.js)
  }

  function refresh(alt) {
    const s = session;
    if (!s || !s.active) return;
    s.plan = evalAt(s.x, s.y);
    paintGuides(s.plan, alt);
    paintGhost();
  }

  function scrollTick(now) {
    const s = session;
    if (!s || !s.active) return;
    const st = stageEl();
    const dt = s.lastT ? now - s.lastT : 16;
    s.lastT = now;
    if (st && typeof st.getBoundingClientRect === 'function') {
      const d = autoScrollStep(s.y, st.getBoundingClientRect(), dt);
      if (d !== 0) { st.scrollTop += d; refresh(s.alt); }
      else paintGhost(); // 指が止まっていても、縮めが変わったら写しを描き直す
    }
    s.tick = raf(scrollTick);
  }

  function onMove(e) {
    const s = session;
    if (!s) return;
    s.x = e.clientX; s.y = e.clientY; s.alt = altOn(e);
    if (!s.active) {
      if (!passedSlop(e.clientX - s.cx, e.clientY - s.cy)) return;
      s.active = true;
      setCursor('grabbing');
      s.ghost = makeGhost(s.rect);
      s.tick = raf(scrollTick);
    }
    refresh(altOn(e) && modeNow() !== 'free');
  }

  function finish() {
    win.removeEventListener('pointermove', onMove, { capture: true });
    win.removeEventListener('pointerup', onUp, { capture: true });
    win.removeEventListener('pointercancel', onCancel, { capture: true });
    win.removeEventListener('keydown', onKey, { capture: true });
    if (session && session.ghost && typeof session.ghost.remove === 'function') session.ghost.remove();
    ov.guide.clear();
    setCursor('');
    session = null;
    studio.dragging = false;
  }

  const drawnOf = () => {
    const c = studio.canvas;
    const st = c && typeof c[K.state] === 'function' ? c[K.state]() : null;
    return st && typeof st[K.drawn] === 'number' ? st[K.drawn] : 0;
  };
  const notify = (text) => { if (typeof studio.notify === 'function') studio.notify(text, { kind: 'error' }); };

  function onUp(e) {
    const s = session;
    if (!s) return;
    const was = s.active;
    const id = s.id;
    s.x = e.clientX; s.y = e.clientY;
    let alt = false, inside = false, plan = null, pt = null, topLeft = null;
    const size = s.size;
    try {
      const freeMode = modeNow() === 'free';
      alt = altOn(e) && !freeMode; // 自由モードでは Alt は何も変えない
      inside = inStage(e.clientX, e.clientY);
      plan = was && inside ? evalAt(e.clientX, e.clientY) : null;
      pt = was && inside ? ov.toStage(e.clientX, e.clientY) : null;
      topLeft = was && inside ? ghostTopLeft(e.clientX, e.clientY) : null;
    } catch {
      plan = null; pt = null; topLeft = null; inside = false; // 計算が投げたら、何もせずに片づける
    } finally {
      finish();
    }
    if (!was || !inside) return;
    if (alt) {
      loadFree().then((fn) => { if (fn && pt && topLeft && size) fn(studio, id, { pt, topLeft, size }); });
      return;
    }
    if (!plan) return;
    if (!plan.ok) { if (plan.reason === 'tooDeep') notify(NOTICES.tooDeep); return; }
    if (plan.freeMode) {
      let res = null;
      const d0 = drawnOf();
      try { res = studio.change((d) => { plan.run(d); }); } catch { res = null; }
      if (res && res.ok !== false && res.changed && topLeft) alignAfterDrop(studio, id, topLeft, { drawn: d0 }); // 元の並びが詰まって箱が動いたら、写しの所へ合わせる(戻すは 1 回のまま)
      if (res && res.ok !== false && typeof studio.select === 'function' && studio.selected() !== id) studio.select(id);
      return;
    }
    commitDrop(studio, plan);
    if (typeof studio.select === 'function' && studio.selected() !== id) studio.select(id);
  }
  function onCancel() { if (session) finish(); }
  function onKey(e) {
    if (e.key !== 'Escape' || !session) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    finish();
  }

  ov.onGrab(({ id, part, event }) => {
    if (part !== 'body' || session) return;
    begin(id, event);
  });
}
