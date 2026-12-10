// 単位 W7: 並びの中で動かす(public/v4/move-flow.js)。W7-1 の見本 5 つ・W7-2 の計算(あそび・自動スクロールの速さ・Esc・戻す 1 回)
// 実行: node --test tests/v4-move-flow.test.mjs   (偽の画面と、本物の history.js につないだ偽の骨組みで動かす。本物のブラウザは tests/v4-move-flow-browser.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHistory } from '../public/history.js';
import { newSite, checkSite } from '../public/shared/model.mjs';
import * as MV from '../public/v4/move-flow.js';

const J = (x) => JSON.stringify(x);
const copy = (x) => JSON.parse(J(x));
const sig = (el) => el.id + (el.子 && el.子.length ? '(' + el.子.map(sig).join(',') + ')' : '');
const T = (id, s = 'あ') => ({ id, 種類: 'text', 中身: { 字: s, 見出しの段: 'p' } });

// ---------- 見本のサイト ----------
// e1(根)─ e2(箱)─ e3・e4(字) / e5(字) / e6(空の箱) / e8(箱)─ s2(字) / 深い鎖 e12 > … > e17(箱。e12 は 2 段目・e17 は 7 段目)
function base() {
  const s = newSite('試験', { id: 'abcdefghij12', now: '2026-12-08T10:00:00+09:00' });
  let chain = { id: 'e17', 種類: 'box', 中身: {}, 子: [] };
  for (let i = 6; i >= 2; i--) chain = { id: 'e' + (10 + i), 種類: 'box', 中身: {}, 子: [chain] };
  s.ページ[0].中身.子 = [
    { id: 'e2', 種類: 'box', 中身: {}, 子: [T('e3'), T('e4')] },
    T('e5'),
    { id: 'e6', 種類: 'box', 中身: {}, 子: [] },
    { id: 'e8', 種類: 'box', 中身: {}, 子: [T('e9')] },
    chain,
  ];
  return s;
}
const rootOf = (s) => s.ページ[0].中身;
// 窓の測り(stage)。縦に積む(列)。e12〜e17 は少しずつ内側へ
function rects() {
  const items = [
    ['e1', 0, 0, 800, 1400],
    ['e2', 0, 0, 800, 300], ['e3', 0, 60, 800, 40], ['e4', 0, 110, 800, 40],
    ['e5', 0, 310, 800, 40],
    ['e6', 0, 360, 800, 100],
    ['e8', 0, 470, 800, 80], ['e9', 0, 490, 800, 40],
  ];
  for (let k = 2; k <= 7; k++) items.push(['e' + (10 + k), (k - 2) * 20, 600 + (k - 2) * 20, 800 - (k - 2) * 40, 700 - (k - 2) * 30]);
  return { items };
}
const run = (site, plan) => { const d = copy(site); plan.run(d); return d; };
const okSite = (s) => { const c = checkSite(s); assert.equal(c.ok, true, J(c.errors)); };
const PG = (site) => site.ページ[0].id;

// ====================================================================
// W7-1 見本 5 つ(dropTarget + planMove)
// ====================================================================
test('W7-1 ① 前へ: 字 e5 を、箱 e2 の中の e3 の上半分へ → e2 の中の先頭。線と枠が出る', () => {
  const site = base();
  const p = MV.planDrop(site, PG(site), 'e5', { x: 400, y: 70 }, rects());
  assert.equal(p.ok, true);
  assert.equal(p.noop, false);
  const out = run(site, p);
  okSite(out);
  assert.equal(sig(rootOf(out).子[0]), 'e2(e5,e3,e4)');
  assert.equal(rootOf(out).子.some((c) => c.id === 'e5'), false, '元の所からは無くなる');
  const g = MV.guideShapes(p.target);
  assert.ok(g.line && g.box, '線と枠が出る');
});

test('W7-1 ② 後ろへ: 字 e3 を、e4 の下半分へ → e4 のあと', () => {
  const site = base();
  const p = MV.planDrop(site, PG(site), 'e3', { x: 400, y: 145 }, rects());
  assert.equal(p.ok, true);
  const out = run(site, p);
  okSite(out);
  assert.equal(sig(rootOf(out).子[0]), 'e2(e4,e3)');
});

test('W7-1 ③ 別の箱へ: 字 e5 を、空の箱 e6 の真ん中へ → e6 の中', () => {
  const site = base();
  const p = MV.planDrop(site, PG(site), 'e5', { x: 400, y: 410 }, rects());
  assert.equal(p.ok, true);
  assert.equal(p.where, 'inside');
  const out = run(site, p);
  okSite(out);
  assert.equal(sig(rootOf(out).子.find((c) => c.id === 'e6')), 'e6(e5)');
  assert.equal(rootOf(out).子.some((c) => c.id === 'e5'), false);
});

test('W7-1 ④ 自分の中へは入らない: 箱 e2 を、自分の中の点へ → 線なし・移せない', () => {
  const site = base();
  const p = MV.planDrop(site, PG(site), 'e2', { x: 400, y: 70 }, rects());
  assert.equal(p.ok, false);
  assert.equal(p.reason, 'self');
  assert.deepEqual(MV.guideShapes(p), { box: null, line: null });
  assert.equal(MV.planDrop(site, PG(site), 'e2', { x: 400, y: 125 }, rects()).ok, false, '自分の子の上も同じ');
  assert.equal(MV.planDrop(site, PG(site), 'e2', { x: 400, y: 290 }, rects()).ok, false, '自分の余白も同じ');
});

test('W7-1 ⑤ 9 段目へは入らない: 字を持つ箱 e8(高さ 2)を 7 段目の箱 e17 の中へ → 線なし・移せない。字は 8 段目へ入る', () => {
  const site = base();
  const r = rects();
  const e17 = r.items.find((i) => i[0] === 'e17');
  const mid = { x: e17[1] + e17[3] / 2, y: e17[2] + e17[4] / 2 };
  const p = MV.planDrop(site, PG(site), 'e8', mid, r);
  assert.equal(p.ok, false);
  assert.equal(p.reason, 'tooDeep');
  assert.deepEqual(MV.guideShapes(p), { box: null, line: null });
  const q = MV.planDrop(site, PG(site), 'e5', mid, r);
  assert.equal(q.ok, true);
  okSite(run(site, q));
});

test('W7-1 同じ所へ離したら noop(積まない)・根は動かせない', () => {
  const site = base();
  const p = MV.planDrop(site, PG(site), 'e3', { x: 400, y: 112 }, rects()); // e4 の上半分 = e3 のすぐあと
  assert.equal(p.ok, true);
  assert.equal(p.noop, true);
  assert.equal(MV.planDrop(site, PG(site), 'e1', { x: 400, y: 410 }, rects()).ok, false);
});

// ====================================================================
// W7-2 計算
// ====================================================================
test('W7-2 あそび 4px: 3px では動かず、5px で動く', () => {
  assert.equal(MV.passedSlop(3, 0), false);
  assert.equal(MV.passedSlop(0, -3), false);
  assert.equal(MV.passedSlop(2, 2), false);
  assert.equal(MV.passedSlop(5, 0), true);
  assert.equal(MV.passedSlop(0, 5), true);
});

test('W7-2 自動スクロールの速さ: 端から 40px 以内は 1 秒に 200px 以上・40px を超えると 0・近いほど速い', () => {
  for (const d of [40, 30, 20, 10, 0, -20]) assert.ok(MV.autoScrollSpeed(d) >= 200, 'd=' + d);
  assert.equal(MV.autoScrollSpeed(41), 0);
  assert.equal(MV.autoScrollSpeed(300), 0);
  assert.ok(MV.autoScrollSpeed(5) > MV.autoScrollSpeed(35));
  const rect = { top: 100, bottom: 800 };
  let down = 0;
  for (let i = 0; i < 10; i++) down += MV.autoScrollStep(790, rect, 100);
  assert.ok(down >= 200, 'down=' + down);
  let up = 0;
  for (let i = 0; i < 10; i++) up += MV.autoScrollStep(110, rect, 100);
  assert.ok(up <= -200, 'up=' + up);
  assert.equal(MV.autoScrollStep(450, rect, 100), 0);
  assert.equal(MV.autoScrollStep(790, rect, 0), 0);
});

// ====================================================================
// 画面(偽の窓と、本物の history.js につないだ偽の骨組みで)
// ====================================================================
function makeStudio(site = base()) {
  const H = createHistory(site);
  const rc = rects();
  const state = { guide: [], boxes: 0, grabFns: [], changes: 0, selected: 'e5', notices: [] };
  const rectMap = Object.fromEntries(rc.items.map((i) => [i[0], { x: i[1], y: i[2], w: i[3], h: i[4] }]));
  const parents = {};
  const walk = (el, par) => { parents[el.id] = par; for (const k of el.子 || []) walk(k, el.id); };
  walk(site.ページ[0].中身, null);
  const studio = {
    width: () => ({ kind: 'pc', px: 1280, zoom: 1 }),
    page: () => site.ページ[0].id,
    site: { read: () => H.get() },
    change: (fn, o = {}) => { const changed = H.apply(fn, o.group ? { まとめ: o.group } : {}); if (changed) state.changes++; return { ok: true, changed, errors: [] }; },
    closeGroup: () => H.close(), undo: () => H.undo(), canUndo: () => H.canUndo(),
    selected: () => state.selected, select: (id) => { state.selected = id; },
    notify: (t) => state.notices.push(t),
    canvas: { 測り: () => rc },
    overlay: {
      kindOf: (id) => (rectMap[id] ? { kind: 'box', root: id === 'e1', free: false, z: 0, parent: parents[id], depth: 1 } : null),
      rectOf: (id) => (rectMap[id] ? { ...rectMap[id] } : null),
      stageRectOf: (id) => (rectMap[id] ? { ...rectMap[id] } : null),
      toStage: (cx, cy) => ({ x: cx, y: cy }),
      onGrab: (fn) => { state.grabFns.push(fn); return () => {}; },
      guide: { line: (a, b, o) => state.guide.push({ a, b, kind: o && o.kind }), box: () => { state.boxes++; }, clear: () => { state.guide = []; state.boxes = 0; } },
    },
  };
  return { studio, H, state };
}
function makeWin() {
  const map = new Map();
  const win = { addEventListener: (t, f) => { if (!map.has(t)) map.set(t, new Set()); map.get(t).add(f); }, removeEventListener: (t, f) => { if (map.has(t)) map.get(t).delete(f); } };
  const doc = { defaultView: win, body: { style: {} }, querySelector: () => null };
  const fire = (t, e) => { for (const f of [...(map.get(t) || [])]) f({ preventDefault() {}, stopImmediatePropagation() {}, ...e }); };
  const count = () => [...map.values()].reduce((n, s) => n + s.size, 0);
  return { doc, fire, count };
}
// 押して → 動かして → 離す/Esc。moves=[[x,y,{alt}],…](画面の点)
function drag(ctx, id, moves, { release = true, esc = false, x0 = 400, y0 = 330, loadFree } = {}) {
  const w = makeWin();
  MV.mount(ctx.studio, w.doc, { loadFree: loadFree || (() => Promise.resolve(null)) });
  const g = ctx.state.grabFns[ctx.state.grabFns.length - 1];
  g({ id, part: 'body', event: { clientX: x0, clientY: y0, altKey: false } });
  let last = [x0, y0];
  for (const [x, y, o = {}] of moves) { w.fire('pointermove', { clientX: x, clientY: y, altKey: !!o.alt }); last = [x, y, o]; }
  if (esc) w.fire('keydown', { key: 'Escape' });
  else if (release) w.fire('pointerup', { clientX: last[0], clientY: last[1], altKey: !!(last[2] && last[2].alt) });
  return w;
}

test('W7-2 画面: 3px では動かない(線も出ない)・5px で動いて線が出る', () => {
  const c = makeStudio();
  const w = drag(c, 'e5', [[400, 333]], { release: false });
  assert.equal(c.state.guide.length, 0);
  assert.equal(c.state.boxes, 0);
  w.fire('pointerup', { clientX: 400, clientY: 333 });
  assert.equal(c.state.changes, 0);
  const c2 = makeStudio();
  drag(c2, 'e5', [[400, 70]], { release: false });
  assert.ok(c2.state.guide.length >= 1 && c2.state.boxes >= 1, '動かしてすぐ線と枠が出る');
});

test('W7-1 画面: 離すと順番が変わる・戻す 1 回で元・動かした物は選ばれたまま・あとの動きは効かない', () => {
  const c = makeStudio();
  const before = J(c.H.get());
  const w = drag(c, 'e5', [[400, 200], [400, 70]]);
  assert.equal(sig(rootOf(c.H.get()).子[0]), 'e2(e5,e3,e4)');
  assert.equal(c.state.selected, 'e5');
  assert.equal(c.state.guide.length, 0, '離したら線は消える');
  assert.equal(w.count(), 0, '聞き耳は外れる');
  assert.equal(c.H.counts().戻せる, 1);
  c.studio.undo();
  assert.equal(J(c.H.get()), before, '戻す 1 回で元');
  w.fire('pointermove', { clientX: 400, clientY: 80 });
  assert.equal(c.H.counts().戻せる, 0);
});

test('W7-2 画面: Esc で取り消し(差 0・戻す履歴も増えない・線も消える)', () => {
  const c = makeStudio();
  const before = J(c.H.get());
  const w = drag(c, 'e5', [[400, 200], [400, 70]], { esc: true });
  assert.equal(J(c.H.get()), before);
  assert.equal(c.state.guide.length, 0);
  assert.equal(c.state.changes, 0);
  assert.equal(w.count(), 0);
  w.fire('pointerup', { clientX: 400, clientY: 70 });
  assert.equal(J(c.H.get()), before, 'Esc のあとに離しても変わらない');
});

test('W7-1 画面: 自分の中へ・9 段目へ離しても変わらない(線も出ない)・同じ所は積まない', () => {
  const c = makeStudio();
  const before = J(c.H.get());
  drag(c, 'e2', [[400, 100], [400, 70]], { x0: 400, y0: 20 });
  assert.equal(J(c.H.get()), before);
  const c2 = makeStudio();
  drag(c2, 'e8', [[420, 500], [420, 1000]], { x0: 400, y0: 480, release: false });
  assert.equal(c2.state.guide.length, 0, '9 段目には線を出さない');
  const w = drag(c2, 'e8', [[420, 1000]], { x0: 400, y0: 480 });
  assert.equal(J(c2.H.get()), J(base()));
  assert.ok(c2.state.notices.length >= 1, '知らせが出る');
  assert.equal(w.count(), 0);
  const c3 = makeStudio();
  drag(c3, 'e3', [[400, 112]], { x0: 400, y0: 80 });
  assert.equal(c3.state.changes, 0, '同じ所は積まない');
});

test('W7-1 画面: 根・つまみ・自由の物は受け持たない', () => {
  const c = makeStudio();
  const w = makeWin();
  MV.mount(c.studio, w.doc);
  c.state.grabFns[0]({ id: 'e1', part: 'body', event: { clientX: 1, clientY: 1 } });
  assert.equal(w.count(), 0);
  c.state.grabFns[0]({ id: 'e5', part: 'nw', event: { clientX: 1, clientY: 1 } });
  assert.equal(w.count(), 0);
  c.studio.overlay.kindOf = () => ({ kind: 'text', root: false, free: true, z: 0, parent: 'e1', depth: 1 });
  c.state.grabFns[0]({ id: 'e5', part: 'body', event: { clientX: 1, clientY: 1 } });
  assert.equal(w.count(), 0);
});

test('W7-1 画面: Alt を押して離すと「自由」で置く手を呼ぶ(並びは変えない)。無い時は何もしない', async () => {
  const c = makeStudio();
  const calls = [];
  const before = J(c.H.get());
  drag(c, 'e5', [[400, 200], [450, 210, { alt: true }]], { loadFree: () => Promise.resolve((s, id, o) => { calls.push([id, o]); }) });
  await new Promise((r) => setTimeout(r, 10));
  // 指の点 (450,210)・うすい写しの左上 = e5 の四角 (0,310) + 動いた分 (50,-120) = (50,190)・大きさ = e5 の四角
  assert.deepEqual(calls, [['e5', { pt: { x: 450, y: 210 }, topLeft: { x: 50, y: 190 }, size: { w: 800, h: 40 } }]]);
  assert.equal(J(c.H.get()), before);
  const d = makeStudio();
  drag(d, 'e5', [[400, 200], [450, 210, { alt: true }]]);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(J(d.H.get()), before);
});

// ====================================================================
// 直し V4-W7b: 本物のテンプレート(喫茶店)の形 = 横並び・ぴったりの入れ子・余白の大きい帯。狙った所に入る
// ====================================================================
// e1(根)─ e2(横並びの箱)─ e3・e5・e7(カードの箱。それぞれ中に字 1 つが全部をおおう)
//         e9(字)/ e10(縦の箱。余白なし)─ e11・e12(字)/ e13(縦の箱。余白 40)─ e14(字)
function cafeLike() {
  const s = newSite('試験', { id: 'abcdefghij12', now: '2026-12-08T10:00:00+09:00' });
  const card = (id, tid) => ({ id, 種類: 'box', 中身: {}, 見た目: { pc: { 幅: '31%' } }, 子: [T(tid)] });
  s.ページ[0].中身.子 = [
    { id: 'e2', 種類: 'box', 中身: {}, 見た目: { pc: { 並び: '横' } }, 子: [card('e3', 'e4'), card('e5', 'e6'), card('e7', 'e8')] },
    T('e9'),
    { id: 'e10', 種類: 'box', 中身: {}, 子: [T('e11'), T('e12')] },
    { id: 'e13', 種類: 'box', 中身: {}, 見た目: { pc: { 内余白: [40, 40, 40, 40] } }, 子: [T('e14')] },
  ];
  return s;
}
function cafeRects() {
  return { items: [
    ['e1', 0, 0, 800, 700],
    ['e2', 0, 0, 800, 200],
    ['e3', 0, 0, 260, 200], ['e4', 0, 0, 260, 200],
    ['e5', 270, 0, 260, 200], ['e6', 270, 0, 260, 200],
    ['e7', 540, 0, 260, 200], ['e8', 540, 0, 260, 200],
    ['e9', 0, 210, 800, 40],
    ['e10', 0, 260, 800, 100], ['e11', 0, 260, 800, 40], ['e12', 0, 300, 800, 60],
    ['e13', 0, 400, 800, 140], ['e14', 40, 440, 720, 60],
  ] };
}

test('V4-W7b-1 横並び: カード e7 を、カード e5 の左半分へ → e5 の前。e5 の中(字の前)へは入らない', () => {
  const site = cafeLike();
  const p = MV.planDrop(site, PG(site), 'e7', { x: 300, y: 100 }, cafeRects());
  assert.equal(p.ok, true);
  assert.equal(p.target.parentId, 'e2');
  assert.equal(p.target.mode, 'before');
  assert.equal(p.target.axis, 'row');
  const out = run(site, p);
  okSite(out);
  assert.equal(sig(rootOf(out).子[0]), 'e2(e3(e4),e7(e8),e5(e6))');
});

test('V4-W7b-2 横並び: カード e3 を、カード e5 の右半分へ → e5 の後ろ', () => {
  const site = cafeLike();
  const p = MV.planDrop(site, PG(site), 'e3', { x: 500, y: 100 }, cafeRects());
  assert.equal(p.ok, true);
  assert.equal(p.target.mode, 'after');
  const out = run(site, p);
  okSite(out);
  assert.equal(sig(rootOf(out).子[0]), 'e2(e5(e6),e3(e4),e7(e8))');
});

test('V4-W7b-3 ぴったりの入れ子: 字 e9 を、箱 e10 の中の字 e11 の左上の角へ → e10 の中の e11 の前(外の e10 の前ではない)', () => {
  const site = cafeLike();
  const t = MV.planDrop(site, PG(site), 'e9', { x: 1, y: 261 }, cafeRects());
  assert.equal(t.ok, true);
  assert.equal(t.target.parentId, 'e10');
  assert.equal(t.target.anchorId, 'e11');
  assert.equal(t.target.mode, 'before');
  const out = run(site, t);
  okSite(out);
  assert.equal(sig(rootOf(out).子.find((c) => c.id === 'e10')), 'e10(e9,e11,e12)');
});

test('V4-W7b-4 余白の大きい箱: 上のふち(16px 以内)は箱の前・余白の奥(40px)は箱の中の先頭', () => {
  const site = cafeLike();
  const edge = MV.planDrop(site, PG(site), 'e9', { x: 400, y: 408 }, cafeRects());
  assert.equal(edge.ok, true);
  assert.equal(edge.target.parentId, 'e1');
  assert.equal(edge.target.anchorId, 'e13');
  assert.equal(edge.target.mode, 'before');
  const pad = MV.planDrop(site, PG(site), 'e9', { x: 400, y: 430 }, cafeRects());
  assert.equal(pad.ok, true);
  assert.equal(pad.target.parentId, 'e13');
  assert.equal(pad.target.anchorId, 'e14');
  assert.equal(pad.target.mode, 'before');
});

test('V4-W7b-5 字を、横並びのカード e5 の左のふち(カードの中ではなく外)へ → e5 の前', () => {
  const site = cafeLike();
  // 字は、同じ親の箱ではないので「となり 30%」ではなく、箱の端の帯(16px 以内)で外へ入る
  const p = MV.planDrop(site, PG(site), 'e9', { x: 272, y: 100 }, cafeRects());
  assert.equal(p.ok, true);
  assert.equal(p.target.parentId, 'e2');
  assert.equal(p.target.anchorId, 'e5');
  assert.equal(p.target.mode, 'before');
});

// ====================================================================
// F2 自由モード(studio.moveMode() === 'free'): 離した所に「自由」で置く
// ====================================================================
const place = (s, id) => { let f = null; const w = (n) => { if (n.id === id) f = n; (n.子 || []).forEach(w); }; w(s.ページ[0].中身); return f; };
test('F2-W7 自由モード: 離すと、うすい写しの左上に「自由」で置く(順番は変えない・Alt は何も変えない・入る線は出ない)', () => {
  for (const alt of [false, true]) {
    const c = makeStudio();
    c.studio.moveMode = () => 'free';
    // e5(0,310 800×40)を (400,330) でつかみ、(450,200) へ。写しの左上 = (50,180)。根の中なので、左は 0〜0(幅いっぱいの物)
    drag(c, 'e5', [[430, 250], [450, 200, { alt }]]);
    const d = c.H.get();
    okSite(d);
    const e5 = place(d, 'e5');
    assert.equal(e5.見た目.pc.位置, '自由');
    assert.equal(e5.見た目.pc.置く所.上, 180, 'alt=' + alt);
    assert.equal(c.state.guide.length, 0, '入る線は出さない');
  }
});

test('F2-W7 自由モードで引いている間は、入る線を出さず、入る箱の枠だけ(引いている間は site は変わらない)', () => {
  const c = makeStudio();
  c.studio.moveMode = () => 'free';
  const before = J(c.H.get());
  let maxBoxes = 0;
  const box = c.studio.overlay.guide.box;
  c.studio.overlay.guide.box = (...a) => { maxBoxes++; box(...a); };
  const lines = [];
  const line = c.studio.overlay.guide.line;
  c.studio.overlay.guide.line = (...a) => { lines.push(a); line(...a); };
  drag(c, 'e5', [[430, 250], [450, 200]], { release: false });
  assert.ok(maxBoxes >= 1);
  assert.equal(lines.length, 0);
  assert.equal(J(c.H.get()), before);
});

test('F2-W7 縮め 50%: 画面の動き 100px は stage の 200px(上が 200 増える)', () => {
  const c = makeStudio();
  c.studio.moveMode = () => 'free';
  c.studio.width = () => ({ kind: 'pc', px: 1280, zoom: 0.5 });
  c.studio.overlay.toStage = (cx, cy) => ({ x: cx / 0.5, y: cy / 0.5 });
  c.studio.overlay.rectOf = (id) => { const r = c.studio.overlay.stageRectOf(id); return r && { x: r.x * 0.5, y: r.y * 0.5, w: r.w * 0.5, h: r.h * 0.5 }; };
  // e4(e2 の中・stage (0,110)) を、画面で下へ 100px(= stage 200)。つかむ点は画面 (100, 70)
  drag(c, 'e4', [[100, 170], [100, 170]], { x0: 100, y0: 70 });
  const e4 = place(c.H.get(), 'e4');
  assert.equal(e4.見た目.pc.置く所.上, 110 + 200);
});

test('F2-W7 並びモード(moveMode が無い・flow)では今までどおり順番だけ', () => {
  const c = makeStudio();
  drag(c, 'e5', [[430, 250], [400, 70]]);
  const d = c.H.get();
  okSite(d);
  assert.equal(place(d, 'e5').見た目, undefined);
});

// ====================================================================
// 点検の直し(G): Alt は PC の幅だけ・離す時に計算が投げても片づける
// ====================================================================
test('G-1 タブレット・スマホの幅では、Alt を押して離しても「自由」の手を呼ばない(並びのまま・順番は変わる)', async () => {
  for (const kind of ['tablet', 'phone']) {
    const c = makeStudio();
    c.studio.width = () => ({ kind, px: 768, zoom: 1 });
    const calls = [];
    const before = J(c.H.get());
    drag(c, 'e5', [[400, 70], [400, 70, { alt: true }]], { loadFree: () => Promise.resolve((s, id, o) => { calls.push([id, o]); }) });
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(calls, [], kind);
    assert.notEqual(J(c.H.get()), before, kind + ': 並びとして順番は変わる');
    assert.equal(place(c.H.get(), 'e5').見た目, undefined, kind + ': 自由の値は入らない');
  }
});

test('G-6 離す時に計算(測り)が投げても、引いている印・受け手・線・写しが残らない。次のつかみが出来る', () => {
  const c = makeStudio();
  const w = makeWin();
  MV.mount(c.studio, w.doc, { loadFree: () => Promise.resolve(null) });
  const grab = c.state.grabFns[c.state.grabFns.length - 1];
  grab({ id: 'e5', part: 'body', event: { clientX: 400, clientY: 330, altKey: false } });
  w.fire('pointermove', { clientX: 400, clientY: 200 });
  assert.equal(c.studio.dragging, true);
  const ok = c.studio.canvas.測り;
  c.studio.canvas.測り = () => { throw new Error('測りが投げた'); };
  w.fire('pointerup', { clientX: 400, clientY: 200 });
  assert.equal(c.studio.dragging, false, '引いている印が残らない');
  assert.equal(w.count(), 0, '窓に残る受け手は 0');
  assert.equal(c.state.guide.length, 0);
  assert.equal(c.state.changes, 0, '何も変えない');
  c.studio.canvas.測り = ok;
  grab({ id: 'e5', part: 'body', event: { clientX: 400, clientY: 330, altKey: false } });
  assert.equal(c.studio.dragging, true, '次のつかみが出来る');
  assert.equal(w.count(), 4);
});
