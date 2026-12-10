// public/v4/move-free.js : 「自由」の物を、真ん中でドラッグして好きな所に置く(設計書 第 4 版 2-2・2-5・2-7。単位 W8)
// 部品の口(app.js の約束)。親の層(studio.overlay)の onGrab を使い、押した物が「自由」の時だけ受け持つ(「並ぶ」の物は W7=move-flow.js)。
//
// 守る事: ① この中の JS に日本語を直接書かない(サイトの値の名前は下の K に \uXXXX で持つ。画面の字は words.mjs から)。
//   ② innerHTML・style 属性・style タグは使わない。③ 全部の変更は studio.change を通す(引く間は group で 1 回にまとめ、離した時に閉じる)。
//
// ■ 動き
//   あそび 4px(画面の px)を超えるまで動かさない。引いた距離(縮めを戻した数)だけ、今選んでいる幅の「置く所」(左・上)が変わる。
//   動かし方が「並び」の時や、タブレット・スマホの幅では、箱の外へ出ない(左・上が 0〜箱の幅-物の幅)。「自由」の時の上は 0〜10000。
//   兄弟と親の端・真ん中に 5px 以内で吸いつき、赤い線を出す。Ctrl の間は吸いつかない。Shift の間は縦か横の一方だけ。
//   動かし方が「自由」(PC の幅)の時は、指の下が別の箱なら、入る箱の枠とうすい写しを出し、離した時にその箱へ移す(同じ group の中=戻す 1 回)。
//   同じ箱で下端が箱の高さを超えたら、離した時に箱を大きくする。箱へ移す手が失敗したら、Esc と同じく元の形に戻す(履歴に残さない)。
//   Esc で取り消し(見た目を元の形に戻す=履歴にも残らない)。1 回のドラッグ=戻す 1 回。
//   今選んでいる幅の値だけを変える(タブレットで引いても PC の値は変わらない)。
// ■ 出す関数(画面なしで試せる)
//   passedSlop(dx, dy, slop?) / clampAxis(v, size, box, max) / snapAxis(pos, size, targets, th?) / buildTargets(parentRect, siblingRects)
//   computeMove({start, delta, size, box, targets, ctrl, shift, snap}) -> {left, top, snapX, snapY}
//   setPlaceValue(draft, id, kind, left, top) / growBox(draft, parentId, kind, bottom, boxH)
//   planFreeDrop(site, pageId, srcId, {pt, topLeft, size, rects, widthKind, off}) -> {ok, parentId, left, top, reparent, box, run(draft)}   離した所の計画(別の箱へも)
//   dropAsFreeAt(studio, id, {pt, topLeft, size}) -> {ok, changed, reason?}   点と左上から「自由」に切りかえる 1 回の変更(move-flow.js の Alt で離す手が呼ぶ。PC の幅だけ)
//   planAlign(site, id, kind, want, rect, parentRect) -> {left, top} | null   置いた後に箱が動いた分の直し(F-自由11)
//   alignAfterDrop(studio, id, want, {drawn})   新しい測りを待って planAlign を {amend:true} で入れる(戻すは 1 回のまま)

import { locate, effectivePlace, effectiveValue, toFree } from './props-place.js';
import { freePlace, classOf } from './add-panel.js';
import { pageRoot, locate as locateTree, heightOf, planMove } from './tree.js';
import { LIMITS } from '../shared/model.mjs';
import { NAMES } from './words.mjs';

const K = {
  view: '\u898b\u305f\u76ee',   // 見た目
  place: '\u7f6e\u304f\u6240',  // 置く所
  left: '\u5de6',               // 左
  top: '\u4e0a',                // 上
  kids: '\u5b50',               // 子
  kind: '\u7a2e\u985e',           // 種類
  height: '\u9ad8\u3055',        // 高さ
  width: '\u5e45',               // 幅
  auto: '\u4e2d\u8eab\u306b\u5408\u308f\u305b\u308b', // 中身に合わせる
  limSize: '\u5e45\u9ad8\u3055', // 幅高さ(LIMITS)
  limDepth: '\u6df1\u3055',      // 深さ(LIMITS)
  state: '\u72b6\u614b',         // state (canvas)
  drawn: '\u63cf\u3044\u305f\u6570', // drawn count
  measure: '\u6e2c\u308a',       // 測り(窓の口)
};
export const SLOP = 4;
export const SNAP = 5;
const MAX_LEFT = 2000, MAX_TOP = 10000;
const WIDTHS = ['pc', 'tablet', 'phone'];
const UPPER = { pc: null, tablet: 'pc', phone: 'tablet' };

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const copy = (x) => JSON.parse(JSON.stringify(x));

// ---------- 計算(DOM に触れない) ----------
export function passedSlop(dx, dy, slop = SLOP) {
  return Math.hypot(dx, dy) >= slop;
}

// 0〜(箱-物)。物が箱より大きい時は 0。max は 2000(左)・10000(上)
export function clampAxis(v, size, box, max) {
  const hi = Math.min(max, Math.max(0, box - size));
  return Math.min(hi, Math.max(0, v));
}

// 物の 3 点(始め・真ん中・終わり)と、的の座標の近さを見る。th 以内でいちばん近い所に吸いつく。戻り: {pos, line(的の座標 | null)}
export function snapAxis(pos, size, targets, th = SNAP) {
  let best = null;
  for (const t of targets) {
    if (!Number.isFinite(t)) continue;
    for (const off of [0, size / 2, size]) {
      const d = t - (pos + off);
      if (Math.abs(d) <= th && (best === null || Math.abs(d) < Math.abs(best.d))) best = { d, line: t };
    }
  }
  return best ? { pos: pos + best.d, line: best.line } : { pos, line: null };
}

// 吸いつく的(箱の左上から測った座標)。箱の 0・真ん中・終わりと、兄弟の始め・真ん中・終わり
export function buildTargets(parentRect, siblingRects = []) {
  const xs = [0, parentRect.w / 2, parentRect.w];
  const ys = [0, parentRect.h / 2, parentRect.h];
  for (const s of siblingRects) {
    if (!s) continue;
    const x = s.x - parentRect.x, y = s.y - parentRect.y;
    xs.push(x, x + s.w / 2, x + s.w);
    ys.push(y, y + s.h / 2, y + s.h);
  }
  return { xs, ys };
}

// 引いた先を決める。start・戻りの left/top は箱の左上から測った数。ctrl=吸いつかない・shift=一方向だけ
export function computeMove({ start, delta, size, box, targets = { xs: [], ys: [] }, ctrl = false, shift = false, snap = SNAP }) {
  let dx = delta.dx, dy = delta.dy, lock = null;
  if (shift) {
    if (Math.abs(dx) >= Math.abs(dy)) { dy = 0; lock = 'y'; } else { dx = 0; lock = 'x'; }
  }
  let left = start.left + dx, top = start.top + dy;
  if (lock !== 'x') left = clampAxis(left, size.w, box.w, MAX_LEFT);
  if (lock !== 'y') top = clampAxis(top, size.h, box.h, MAX_TOP);
  let snapX = null, snapY = null;
  if (!ctrl) {
    if (lock !== 'x') { const r = snapAxis(left, size.w, targets.xs, snap); left = clampAxis(r.pos, size.w, box.w, MAX_LEFT); snapX = r.line; }
    if (lock !== 'y') { const r = snapAxis(top, size.h, targets.ys, snap); top = clampAxis(r.pos, size.h, box.h, MAX_TOP); snapY = r.line; }
  }
  return { left: Math.round(left), top: Math.round(top), snapX, snapY };
}

// 今選んでいる幅の「置く所」だけを書く。タブレット・スマホは、上の幅と同じ値になる時は差分を残さない(差分は違う所だけ)
export function setPlaceValue(draft, id, kind, left, top) {
  const hit = locate(draft, id);
  if (!hit || !WIDTHS.includes(kind)) return false;
  const el = hit.el;
  const pair = { [K.left]: left, [K.top]: top };
  const up = UPPER[kind];
  const upper = up ? effectivePlace(el, up) : null;
  const sameAsUpper = upper && upper[K.left] === left && upper[K.top] === top;
  if (!isObj(el[K.view])) el[K.view] = {};
  const v = el[K.view];
  if (sameAsUpper) {
    if (isObj(v[kind])) { delete v[kind][K.place]; if (Object.keys(v[kind]).length === 0) delete v[kind]; }
    if (Object.keys(v).length === 0) delete el[K.view];
  } else {
    if (!isObj(v[kind])) v[kind] = {};
    v[kind][K.place] = pair;
  }
  return true;
}


// ---------- 好きな所へ(別の箱へも)置く計画(単位 F2。画面なしで試せる) ----------
const finite = (...v) => v.every((n) => typeof n === 'number' && Number.isFinite(n));
const mapOf = (rects) => {
  const items = Array.isArray(rects) ? rects : rects && Array.isArray(rects.items) ? rects.items : [];
  const m = new Map();
  for (const it of items) if (Array.isArray(it) && it.length === 5) m.set(it[0], { x: it[1], y: it[2], w: it[3], h: it[4] });
  return m;
};

// 箱の高さを、下端 bottom(箱の左上から)が入るまで大きくする(小さくはしない。2000 で止まる)。draft を直す。変えたら true。
// 高さが「中身に合わせる」(か指定なし)の時は boxH(今見えている高さ)より下端が深い時だけ px にする。割合・いっぱいは触らない。
export function growBox(draft, parentId, kind, bottom, boxH) {
  const hit = locate(draft, parentId);
  if (!hit || !finite(bottom) || !WIDTHS.includes(kind)) return false;
  const el = hit.el;
  const [lo, hi] = LIMITS[K.limSize];
  const cur = effectiveValue(el, kind, K.height);
  let want;
  let wasAuto = false;
  if (typeof cur === 'number') {
    if (bottom <= cur) return false;
    want = Math.min(hi, Math.ceil(bottom));
    if (want <= cur) return false;
  } else if (cur === undefined || cur === K.auto) {
    if (!(bottom > boxH)) return false;
    want = Math.min(hi, Math.max(lo, Math.ceil(bottom)));
    wasAuto = true;
  } else return false;
  const put = (w, v) => {
    if (!isObj(el[K.view])) el[K.view] = {};
    if (!isObj(el[K.view][w])) el[K.view][w] = {};
    el[K.view][w][K.height] = v;
  };
  const up = UPPER[kind];
  if (up && effectiveValue(el, up, K.height) === want) {
    if (isObj(el[K.view]) && isObj(el[K.view][kind])) delete el[K.view][kind][K.height];
  } else put(kind, want);
  if (wasAuto && kind === 'pc' && !(isObj(el[K.view]) && isObj(el[K.view].tablet) && el[K.view].tablet[K.height] !== undefined)) put('tablet', K.auto);
  return true;
}

// 子の無い空の箱は、幅が px でないと「自由」の時に 0×0 で見えなくなる。今見えている大きさ(size)を、その幅の値に入れる(10〜2000 に丸める。高さは px でない時だけ)
export function giveSize(draft, id, kind, size) {
  const hit = locate(draft, id);
  if (!hit || !size || !finite(size.w, size.h) || !WIDTHS.includes(kind)) return false;
  const el = hit.el;
  if (el[K.kind] !== 'box' || (Array.isArray(el[K.kids]) && el[K.kids].length > 0)) return false;
  if (typeof effectiveValue(el, kind, K.width) === 'number') return false;
  const [lo, hi] = LIMITS[K.limSize];
  const clamp = (v) => Math.min(hi, Math.max(lo, Math.round(v)));
  if (!isObj(el[K.view])) el[K.view] = {};
  if (!isObj(el[K.view][kind])) el[K.view][kind] = {};
  el[K.view][kind][K.width] = clamp(size.w);
  if (typeof effectiveValue(el, kind, K.height) !== 'number') el[K.view][kind][K.height] = clamp(size.h);
  return true;
}

// 離した所の計画。pt=指の点(stage)・topLeft=置く物の左上(stage)・size={w,h}・rects=窓の測り(stage)・off={x,y}=箱の枠のぶん(分かる時だけ)
// -> {ok:true, parentId, left, top, reparent, box, run(draft)} | {ok:false, reason:'cannot'|'outside'|'tooDeep'}
export function planFreeDrop(site, pageId, srcId, o = {}) {
  const { pt, topLeft, size, rects } = o;
  const kind = o.widthKind || 'pc';
  const root = pageRoot(site, pageId);
  const src = root ? locateTree(root, srcId) : null;
  if (!src || !src.parent) return { ok: false, reason: 'cannot' };
  if (!pt || !topLeft || !size || !finite(pt.x, pt.y, topLeft.x, topLeft.y, size.w, size.h) || !WIDTHS.includes(kind)) return { ok: false, reason: 'outside' };
  const need = heightOf(src.el);
  const t = freePlace(site, pageId, pt, rects, { skipId: srcId, height: need });
  let parentId, box;
  if (t.ok) { parentId = t.parentId; box = t.box; }
  else if (t.reason === 'tooDeep') return { ok: false, reason: 'tooDeep' };
  else { // 根の四角の外(下の空いた地など)は、根へ
    const rr = mapOf(rects).get(classOf(root.id));
    if (!rr) return { ok: false, reason: 'outside' };
    if (1 + need > LIMITS[K.limDepth]) return { ok: false, reason: 'tooDeep' };
    parentId = root.id; box = { ...rr };
  }
  const off = o.off && finite(o.off.x, o.off.y) ? o.off : { x: 0, y: 0 };
  const left = Math.round(clampAxis(topLeft.x - box.x - off.x, size.w, box.w, MAX_LEFT));
  const top = Math.round(Math.min(MAX_TOP, Math.max(0, topLeft.y - box.y - off.y)));
  const reparent = parentId !== src.parent.id;
  const [lo, hi] = LIMITS[K.limSize];
  const boxSize = Math.min(hi, Math.max(lo, Math.round(Math.max(box.h, top + size.h))));
  const bottom = top + size.h;
  return {
    ok: true, parentId, left, top, reparent, box,
    run(draft) {
      if (reparent) {
        const p = planMove(draft, pageId, srcId, parentId, 'inside');
        if (!p.ok) throw new Error(`move:${p.reason}`);
        p.run(draft);
      }
      const r = toFree(draft, srcId, { kind, left, top, boxSize });
      if (!r || !r.ok) throw new Error(`free:${r && r.reason}`);
      giveSize(draft, srcId, kind, size);
      growBox(draft, parentId, kind, bottom, box.h);
    },
  };
}

// 置いた後の合わせ(F-自由11): 並ぶ物を自由にして別の箱へ移すと、元の並びが詰まって、入った箱そのものが動く事がある
// (例: cafe で e5 を下の帯 e34 へ → e6 が 52px 縮み、e34 が 52px 上がる)。窓の新しい測りで、物の左上(r)が
// ねらった左上(want。うすい写しの左上・stage)と 1px を超えてずれていたら、置く所を直す値を出す。左は今の箱の幅の中(実際の幅で)。
// 戻り {left, top} | null(直さなくてよい・直せない)。r・pr = 物と今の親の四角(stage)
export function planAlign(site, id, kind, want, r, pr) {
  if (!want || !r || !pr || !finite(want.x, want.y, r.x, r.y, r.w, pr.w) || !WIDTHS.includes(kind)) return null;
  const hit = locate(site, id);
  if (!hit) return null;
  const place = effectivePlace(hit.el, kind);
  if (!place || !finite(place[K.left], place[K.top])) return null;
  const dx = want.x - r.x, dy = want.y - r.y;
  if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) return null;
  const left = Math.round(clampAxis(place[K.left] + dx, r.w, pr.w, MAX_LEFT));
  const top = Math.round(Math.min(MAX_TOP, Math.max(0, place[K.top] + dy)));
  if (left === place[K.left] && top === place[K.top]) return null;
  return { left, top };
}

// 離した後、窓の新しい測りを待って(最長 2 秒)、planAlign の直しを {amend:true}(直前の変更と同じ 1 回の「戻す」)で入れる。
// 待つ間に、ほかの引く手が始まった・幅かページが変わった・戻す/やり直す があった時は、やめる。
// 待つ間に、箱の高さのほかが変わっていた時(人の変更・次の離し)も、やめる(その人の段に混ぜない・値を上書きしない。コード点検 F-自由11b)。
export function alignAfterDrop(studio, id, want, opts = {}) {
  if (!studio || !want || typeof studio.on !== 'function' || !studio.overlay) return;
  const kind = studio.width().kind;
  const page = studio.page();
  const d0 = Number.isFinite(opts.drawn) ? opts.drawn : drawnOf(studio);
  const t0 = Date.now();
  // the site as it stood right after the drop, heights left out (box-fit.js may grow a box while we wait)
  const shape = (v) => JSON.stringify(dropHeights(v));
  const base = shape(studio.site.read());
  let stop = false;
  const off = studio.on((e) => { if (e && (e.type === 'page' || e.type === 'width' || (e.type === 'site' && e.change !== 'apply'))) stop = true; });
  const end = () => { stop = true; if (typeof off === 'function') off(); };
  const tick = () => {
    if (stop) { end(); return; }
    if (studio.dragging || studio.width().kind !== kind || studio.page() !== page || Date.now() - t0 > 2000) { end(); return; }
    if (!(drawnOf(studio) > d0 && studio.overlay.live())) { setTimeout(tick, 50); return; }
    end();
    const site = studio.site.read();
    if (shape(site) !== base) return; // someone changed the site while we waited (other than a box height): do not amend into their step
    const hit = locate(site, id);
    if (!hit || !hit.parent) return;
    const a = planAlign(site, id, kind, want, studio.overlay.stageRectOf(id), studio.overlay.stageRectOf(hit.parent.id));
    if (a) studio.change((d) => { setPlaceValue(d, id, kind, a.left, a.top); }, { amend: true });
  };
  setTimeout(tick, 50);
}
// a copy without any height value, and without the objects that hold nothing else (so a height added to a box that had no view yet reads the same)
function dropHeights(v) {
  if (Array.isArray(v)) return v.map(dropHeights);
  if (!v || typeof v !== 'object') return v;
  const o = {};
  for (const k of Object.keys(v)) {
    if (k === K.height) continue;
    const x = dropHeights(v[k]);
    if (x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length === 0) continue;
    o[k] = x;
  }
  return o;
}
function drawnOf(studio) {
  const c = studio && studio.canvas;
  const st = c && typeof c[K.state] === 'function' ? c[K.state]() : null;
  return st && typeof st[K.drawn] === 'number' ? st[K.drawn] : 0;
}

// 点と左上から「自由」で置く(Alt で離した時など。測りが使える時)。戻り {ok, changed, reason?}
export function dropAsFreeAt(studio, id, { pt, topLeft, size }) {
  const m = studio && studio.canvas && typeof studio.canvas[K.measure] === 'function' ? studio.canvas[K.measure]() : null;
  if (!m || typeof studio.page !== 'function') return { ok: false, changed: false, reason: 'stale' };
  const plan = planFreeDrop(studio.site.read(), studio.page(), id, { pt, topLeft, size, rects: m, widthKind: studio.width().kind });
  if (!plan.ok) return { ok: false, changed: false, reason: plan.reason };
  const d0 = drawnOf(studio);
  const res = studio.change((d) => { plan.run(d); });
  const ok = !!(res && res.ok !== false);
  if (ok && res.changed) alignAfterDrop(studio, id, topLeft, { drawn: d0 });
  return { ok, changed: !!(res && res.changed) };
}

// ---------- 画面(ブラウザだけ) ----------
export function mount(studio, doc = globalThis.document) {
  const ov = studio && studio.overlay;
  if (!ov || typeof ov.onGrab !== 'function' || !doc) return;
  const win = doc.defaultView || globalThis;
  let session = null;

  const badgeText = (left, top) => `${NAMES.left} ${left}   ${NAMES.top} ${top}`;

  function begin(id, event) {
    const k = ov.kindOf(id);
    if (!k || k.root || !k.free || !k.parent) return; // 並ぶ物は W7 の受け持ち
    const kind = studio.width().kind;
    const site = studio.site.read();
    const me = locate(site, id), parent = locate(site, k.parent);
    const rect = ov.stageRectOf(id), prect = ov.stageRectOf(k.parent);
    const p0 = ov.toStage(event.clientX, event.clientY);
    if (!me || !parent || !rect || !prect || !p0) return;
    const place = effectivePlace(me.el, kind);
    const sibs = (Array.isArray(parent.el[K.kids]) ? parent.el[K.kids] : []).filter((c) => c && c.id !== id).map((c) => ov.stageRectOf(c.id));
    const startL = place[K.left], startT = place[K.top];
    const offX = rect.x - prect.x - startL, offY = rect.y - prect.y - startT; // 箱の枠・ずらしの分(測った場所と置く数の差)
    session = {
      id, kind, parentId: k.parent, p0, cx: event.clientX, cy: event.clientY, active: false, changed: false,
      view: me.el[K.view] === undefined ? undefined : copy(me.el[K.view]),
      start: { left: rect.x - prect.x, top: rect.y - prect.y }, off: { x: offX, y: offY },
      size: { w: rect.w, h: rect.h }, box: { w: prect.w, h: prect.h }, rect,
      targets: buildTargets(prect, sibs), prect,
    };
    win.addEventListener('pointermove', onMove, true);
    win.addEventListener('pointerup', onUp, true);
    win.addEventListener('pointercancel', onCancel, true);
    win.addEventListener('keydown', onKey, true);
    studio.dragging = true; // 引いている間は、キーの近道を止める(keys.js)
  }

  const group = () => `move-free:${session.id}`;
  const surfaceEl = () => doc.querySelector('[data-ov=surface]');
  const setCursor = (v) => { const s = surfaceEl(); if (s) s.style.cursor = v; if (doc.body) doc.body.style.cursor = v; };

  const modeNow = () => (typeof studio.moveMode === 'function' ? studio.moveMode() : 'flow'); // 口が無い間は、今までの動き(箱の中で止まる)
  const crossTopLeft = (cur) => ({ x: session.rect.x + (cur.x - session.p0.x), y: session.rect.y + (cur.y - session.p0.y) });
  function crossPlan(cur) {
    const s = session;
    const m = studio.canvas && typeof studio.canvas[K.measure] === 'function' ? studio.canvas[K.measure]() : null;
    if (!m || typeof studio.page !== 'function') return null;
    const plan = planFreeDrop(studio.site.read(), studio.page(), s.id, { pt: cur, topLeft: crossTopLeft(cur), size: s.size, rects: m, widthKind: s.kind });
    return plan.ok && plan.reparent ? plan : null;
  }
  function paintGhost(topLeft, size) {
    const s = session;
    if (!topLeft) { if (s.ghost) { s.ghost.remove(); s.ghost = null; } return; }
    const a = ov.fromStage(topLeft.x, topLeft.y), b = ov.fromStage(topLeft.x + size.w, topLeft.y + size.h);
    if (!a || !b || typeof doc.createElement !== 'function') return;
    if (!s.ghost) {
      const g = doc.createElement('div');
      g.className = 'v4-mf-ghost';
      g.setAttribute('aria-hidden', 'true');
      g.dataset.ov = 'ghost';
      Object.assign(g.style, { position: 'fixed', boxSizing: 'border-box', pointerEvents: 'none', zIndex: '40', opacity: '0.45', border: '2px dashed #1d4ed8', background: 'rgba(29, 78, 216, 0.12)', borderRadius: '4px' });
      doc.body.append(g);
      s.ghost = g;
    }
    Object.assign(s.ghost.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${b.x - a.x}px`, height: `${b.y - a.y}px` });
  }

  function onMove(e) {
    const s = session;
    if (!s) return;
    if (!s.active) {
      if (!passedSlop(e.clientX - s.cx, e.clientY - s.cy)) return;
      s.active = true;
      setCursor('grabbing');
    }
    const cur = ov.toStage(e.clientX, e.clientY);
    if (!cur) return;
    const freeMode = modeNow() === 'free';
    // 自由モード: 指の下が別の箱なら、入る箱の枠とうすい写しだけを出す(離した時に移す)。同じ箱(か入れない)なら、今までの動き
    const x = freeMode ? crossPlan(cur) : null;
    s.cross = !!x;
    if (x) {
      ov.guide.clear();
      ov.guide.box(x.box, { kind: 'drop' });
      paintGhost(crossTopLeft(cur), s.size);
      ov.badge(null);
      return;
    }
    paintGhost(null);
    const r = computeMove({
      start: s.start, delta: { dx: cur.x - s.p0.x, dy: cur.y - s.p0.y }, size: s.size,
      box: freeMode ? { w: s.box.w, h: MAX_TOP + s.size.h } : s.box, // 自由モードの「上」は、箱の今の高さで止めない(0〜10000)
      targets: s.targets, ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey,
    });
    const left = Math.max(0, Math.round(r.left - s.off.x)), top = Math.max(0, Math.round(r.top - s.off.y));
    s.last = { left, top };
    const res = studio.change((d) => { setPlaceValue(d, s.id, s.kind, left, top); }, { group: group() });
    if (res && res.changed) s.changed = true;
    ov.guide.clear();
    const px = s.prect.x, py = s.prect.y;
    if (r.snapX !== null) ov.guide.line({ x: px + r.snapX, y: py }, { x: px + r.snapX, y: py + s.box.h }, { kind: 'snap' });
    if (r.snapY !== null) ov.guide.line({ x: px, y: py + r.snapY }, { x: px + s.box.w, y: py + r.snapY }, { kind: 'snap' });
    const at = ov.fromStage(s.rect.x + (r.left - s.start.left), s.rect.y + (r.top - s.start.top));
    ov.badge(badgeText(left, top), at || s.id);
  }

  function finish() {
    win.removeEventListener('pointermove', onMove, true);
    win.removeEventListener('pointerup', onUp, true);
    win.removeEventListener('pointercancel', onCancel, true);
    win.removeEventListener('keydown', onKey, true);
    if (session && session.ghost) session.ghost.remove();
    ov.guide.clear();
    ov.badge(null);
    setCursor('');
    session = null;
    studio.dragging = false;
  }
  function onUp(e) {
    const s = session;
    if (!s) return;
    let failed = false;
    if (s.active && modeNow() === 'free') {
      // 自由モード: 別の箱の上で離したら、同じ group の中でその箱へ移す。同じ箱なら、物の下端が箱の高さを超えた時だけ箱を大きくする
      try {
        const cur = e && Number.isFinite(e.clientX) ? ov.toStage(e.clientX, e.clientY) : null;
        const x = cur ? crossPlan(cur) : null;
        let res = null;
        if (x) res = studio.change((d) => { x.run(d); }, { group: group() });
        else if (s.last) res = studio.change((d) => { growBox(d, s.parentId, s.kind, s.last.top + s.size.h, s.box.h); }, { group: group() });
        if (res && res.ok === false) failed = true;
      } catch { failed = true; }
    }
    if (failed) { onCancel(); return; } // 入れなかった時は、Esc と同じく元の形に戻す(途中の位置で止まらない)
    studio.closeGroup();
    finish();
  }
  function onCancel() {
    const s = session;
    if (!s) return;
    if (s.changed) {
      studio.change((d) => {
        const h = locate(d, s.id);
        if (!h) return;
        if (s.view === undefined) delete h.el[K.view]; else h.el[K.view] = copy(s.view);
      }, { group: group() });
    }
    studio.closeGroup();
    finish();
  }
  function onKey(e) {
    if (e.key !== 'Escape' || !session) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    onCancel();
  }

  ov.onGrab(({ id, part, event }) => {
    if (part !== 'body' || session) return;
    begin(id, event);
  });
}
