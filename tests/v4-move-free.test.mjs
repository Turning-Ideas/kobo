// 単位 W8: 自由に置く(public/v4/move-free.js)。W8-1 計算・W8-2・W8-3(toFree を通した期待)・W8-4(戻す 1 回)・W8-5(吸いつき・Ctrl・Shift)
// 実行: node --test tests/v4-move-free.test.mjs   (偽の画面と、本物の history.js につないだ偽の骨組みで動かす。本物のブラウザは tests/v4-move-free-browser.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHistory } from '../public/history.js';
import { newSite, checkSite } from '../public/shared/model.mjs';
import * as MF from '../public/v4/move-free.js';

const J = (x) => JSON.stringify(x);
const copy = (x) => JSON.parse(J(x));

// ---------- 見本のサイト ----------
// 根 e1 の中に 箱 e2(高さ指定なし)。e2 の中に 自由の文字 e3(左 40・上 20)と 並ぶ文字 e4・並ぶ文字 e5
function base() {
  const s = newSite('試験', { id: 'abcdefghij12', now: '2026-12-08T10:00:00+09:00' });
  s.ページ[0].中身.子 = [
    { id: 'e2', 種類: 'box', 中身: {}, 子: [
      { id: 'e3', 種類: 'text', 中身: { 字: 'あ', 見出しの段: 'p' }, 見た目: { pc: { 位置: '自由', 置く所: { 左: 40, 上: 20 } }, tablet: { 位置: '並ぶ' } } },
      { id: 'e4', 種類: 'text', 中身: { 字: 'い', 見出しの段: 'p' } },
      { id: 'e5', 種類: 'text', 中身: { 字: 'う', 見出しの段: 'p' } },
    ] },
  ];
  return s;
}
const find = (s, id) => {
  let f = null;
  const walk = (n) => { if (n.id === id) f = n; (n.子 || []).forEach(walk); };
  walk(s.ページ[0].中身);
  return f;
};
const okSite = (s) => { const c = checkSite(s); assert.equal(c.ok, true, J(c.errors)); };

// 偽の骨組み: 本物の history.js につなぐ。測り(stage)は表で与える。zoom=縮め
function makeStudio({ site = base(), kind = 'pc', zoom = 1, rects } = {}) {
  const H = createHistory(site);
  const R = rects || { e1: { x: 0, y: 0, w: 800, h: 600 }, e2: { x: 0, y: 0, w: 600, h: 300 }, e3: { x: 40, y: 20, w: 100, h: 30 }, e4: { x: 0, y: 100, w: 200, h: 30 }, e5: { x: 0, y: 140, w: 200, h: 30 } };
  const parents = { e2: 'e1', e3: 'e2', e4: 'e2', e5: 'e2' };
  const state = { guide: [], badge: null, grabFns: [], changes: 0 };
  const studio = {
    width: () => ({ kind, px: 1280, zoom }),
    site: { read: () => H.get() },
    change: (fn, opt = {}) => {
      const changed = H.apply(fn, opt.group ? { まとめ: opt.group } : {});
      if (changed) state.changes++;
      return { ok: true, changed, errors: [] };
    },
    page: () => site.ページ[0].id,
    canvas: { 測り: () => ({ items: Object.entries(R).map(([k, r]) => [k, r.x, r.y, r.w, r.h]) }) },
    closeGroup: () => H.close(), undo: () => H.undo(), canUndo: () => H.canUndo(),
    overlay: {
      kindOf: (id) => {
        if (id === 'e1') return { kind: 'box', root: true, free: false, z: 0, parent: null, depth: 0 };
        if (!parents[id]) return null;
        const el = find(H.get(), id);
        const v = el.見た目 || {};
        let free = false;
        for (const w of ['pc', 'tablet', 'phone']) { if (v[w] && v[w].位置) free = v[w].位置 === '自由'; if (w === kind) break; }
        return { kind: id === 'e2' ? 'box' : 'text', root: false, free, z: 0, parent: parents[id], depth: id === 'e2' ? 1 : 2 };
      },
      stageRectOf: (id) => (R[id] ? { ...R[id] } : null),
      toStage: (cx, cy) => ({ x: cx / zoom, y: cy / zoom }),
      fromStage: (x, y) => ({ x: x * zoom, y: y * zoom }),
      onGrab: (fn) => { state.grabFns.push(fn); return () => {}; },
      guide: { line: (a, b, o) => state.guide.push({ a, b, kind: o && o.kind }), box: () => {}, clear: () => { state.guide = []; } },
      badge: (t) => { state.badge = t; },
    },
  };
  return { studio, H, state, R };
}

// 偽の窓(イベントを集めて、あとで配る)と、ドラッグの台本
function makeWin() {
  const map = new Map();
  const win = { addEventListener: (t, f) => { if (!map.has(t)) map.set(t, new Set()); map.get(t).add(f); }, removeEventListener: (t, f) => { if (map.has(t)) map.get(t).delete(f); } };
  const doc = { defaultView: win, body: { style: {} }, querySelector: () => null };
  const fire = (t, e) => { for (const f of [...(map.get(t) || [])]) f({ preventDefault() {}, stopImmediatePropagation() {}, ...e }); };
  const count = () => [...map.values()].reduce((n, s) => n + s.size, 0);
  return { doc, fire, count };
}
// 押して → 動かして → (離す)。moves=[[dx,dy,{ctrl,shift}],…] は押した点からの距離(画面の px)
function drag(ctx, id, moves, { release = true, esc = false, x0 = 300, y0 = 100 } = {}) {
  const w = makeWin();
  MF.mount(ctx.studio, w.doc);
  const g = ctx.state.grabFns[ctx.state.grabFns.length - 1];
  g({ id, part: 'body', event: { clientX: x0, clientY: y0, altKey: false } });
  for (const [dx, dy, o = {}] of moves) w.fire('pointermove', { clientX: x0 + dx, clientY: y0 + dy, ctrlKey: !!o.ctrl, shiftKey: !!o.shift });
  if (esc) w.fire('keydown', { key: 'Escape' });
  else if (release) w.fire('pointerup', { clientX: x0, clientY: y0 });
  return w;
}
// Alt で離す手(dropAsFreeAt)。画面の点 → stage の点(縮め)・置く物の左上=その点・大きさ=今の四角(move-flow.js が渡す形)
function dropAt(c, id, cx, cy) {
  const pt = c.studio.overlay.toStage(cx, cy);
  const r = c.R[id];
  return MF.dropAsFreeAt(c.studio, id, { pt, topLeft: pt, size: r ? { w: r.w, h: r.h } : { w: 10, h: 10 } });
}
const place = (s, id, w = 'pc') => { const v = (find(s, id).見た目 || {})[w]; return v && v.置く所; };

// ====================================================================
// W8-1 計算
// ====================================================================
test('W8-1 あそび 4px: 3px では動かず、5px で動く', () => {
  assert.equal(MF.passedSlop(3, 0), false);
  assert.equal(MF.passedSlop(0, -3), false);
  assert.equal(MF.passedSlop(5, 0), true);
  assert.equal(MF.passedSlop(0, 5), true);
  assert.equal(MF.passedSlop(4, 0), true);
});

test('W8-1 箱の外へ出ない: 左・上は 0〜(箱-物)。物が箱より大きい時は 0', () => {
  assert.equal(MF.clampAxis(-30, 100, 600, 2000), 0);
  assert.equal(MF.clampAxis(999, 100, 600, 2000), 500);
  assert.equal(MF.clampAxis(250, 100, 600, 2000), 250);
  assert.equal(MF.clampAxis(10, 700, 600, 2000), 0);
  const m = MF.computeMove({ start: { left: 40, top: 20 }, delta: { dx: -500, dy: 9999 }, size: { w: 100, h: 30 }, box: { w: 600, h: 300 }, ctrl: true });
  assert.deepEqual([m.left, m.top], [0, 270]);
});

test('W8-1 引いた距離 = 左・上の変化(吸いつかない時)', () => {
  const m = MF.computeMove({ start: { left: 40, top: 20 }, delta: { dx: 37, dy: 61 }, size: { w: 100, h: 30 }, box: { w: 600, h: 300 }, ctrl: true });
  assert.deepEqual([m.left, m.top, m.snapX, m.snapY], [77, 81, null, null]);
});

// ====================================================================
// W8-5 吸いつき・Ctrl・Shift
// ====================================================================
const T0 = MF.buildTargets({ x: 0, y: 0, w: 600, h: 300 }, [{ x: 0, y: 100, w: 200, h: 30 }]);
test('W8-5 兄弟と親の端・真ん中: 5px 以内で吸いつく(線の場所も返す)・6px では吸いつかない', () => {
  assert.deepEqual(T0.xs.slice(0, 3), [0, 300, 600]);
  assert.ok(T0.ys.includes(100) && T0.ys.includes(115) && T0.ys.includes(130));
  const near = (dx, dy) => MF.computeMove({ start: { left: 0, top: 0 }, delta: { dx, dy }, size: { w: 100, h: 30 }, box: { w: 600, h: 300 }, targets: T0 });
  // 左が箱の左(0)に 5px まで
  let m = near(5, 150);
  assert.equal(m.left, 0); assert.equal(m.snapX, 0);
  m = near(6, 150);
  assert.equal(m.left, 6); assert.equal(m.snapX, null);
  // 物の真ん中(左+50)が箱の真ん中(300)に 4px 手前
  m = near(246, 150);
  assert.equal(m.left, 250); assert.equal(m.snapX, 300);
  // 上が兄弟の上(100)に 5px 手前・真ん中が兄弟の真ん中(115)にも近い所
  m = near(150, 95);
  assert.equal(m.top, 100); assert.equal(m.snapY, 100);
  m = near(150, 94);
  assert.equal(m.top, 94); assert.equal(m.snapY, null);
});

test('W8-5 Ctrl を押している間は吸いつかない', () => {
  const m = MF.computeMove({ start: { left: 0, top: 0 }, delta: { dx: 3, dy: 98 }, size: { w: 100, h: 30 }, box: { w: 600, h: 300 }, targets: T0, ctrl: true });
  assert.deepEqual([m.left, m.top, m.snapX, m.snapY], [3, 98, null, null]);
  const s = MF.computeMove({ start: { left: 0, top: 0 }, delta: { dx: 3, dy: 98 }, size: { w: 100, h: 30 }, box: { w: 600, h: 300 }, targets: T0 });
  assert.deepEqual([s.left, s.top], [0, 100]);
});

test('W8-5 Shift は縦か横の一方だけ(大きい方。動かない方は始めの値のまま・吸いつかない)', () => {
  const o = { start: { left: 40, top: 20 }, size: { w: 100, h: 30 }, box: { w: 600, h: 300 }, targets: T0, shift: true };
  let m = MF.computeMove({ ...o, delta: { dx: 80, dy: 30 } });
  assert.deepEqual([m.left, m.top, m.snapY], [120, 20, null]);
  m = MF.computeMove({ ...o, delta: { dx: 10, dy: 40 } });
  assert.deepEqual([m.left, m.top, m.snapX], [40, 60, null]);
});

// ====================================================================
// W8-2・W8-3 dropAsFreeAt(Alt で離す手。toFree を通した期待。見本 2 つ・タブレット)
// ====================================================================
test('W8-2 見本 1: 並ぶ物を Alt で離す(箱の高さは指定なし)→ 自由・左・上・箱の px・タブレットの差分(期待の site.json と差 0)', () => {
  const c = makeStudio();
  const r = dropAt(c, 'e4', 150, 200);
  assert.deepEqual([r.ok, r.changed], [true, true]);
  const want = base();
  find(want, 'e4').見た目 = { pc: { 位置: '自由', 置く所: { 左: 150, 上: 200 } }, tablet: { 位置: '並ぶ' } };
  find(want, 'e2').見た目 = { pc: { 高さ: 300 }, tablet: { 高さ: '中身に合わせる' } };
  assert.equal(J(c.H.get()), J(want));
  okSite(c.H.get());
});

test('W8-2 見本 2: 縮め 65% で離す → 縮めを戻した数が入る・箱が px の高さなら箱は変わらない', () => {
  const s = base();
  find(s, 'e2').見た目 = { pc: { 高さ: 300 } };
  const c = makeStudio({ site: s, zoom: 0.65 });
  const r = dropAt(c, 'e4', 130, 65); // 画面の点 → stage (200, 100)
  assert.equal(r.ok, true);
  const want = copy(s);
  find(want, 'e4').見た目 = { pc: { 位置: '自由', 置く所: { 左: 200, 上: 100 } }, tablet: { 位置: '並ぶ' } };
  assert.equal(J(c.H.get()), J(want));
  okSite(c.H.get());
});

test('W8-2 離した所は箱の幅の外へ出さない(右の端で離すと、左は 箱の幅-物の幅 まで。下は箱が伸びる)・根は何もしない', () => {
  const c = makeStudio();
  dropAt(c, 'e4', 590, 295);
  assert.deepEqual(place(c.H.get(), 'e4'), { 左: 400, 上: 295 });
  assert.equal(find(c.H.get(), 'e2').見た目.pc.高さ, 325, '下端が箱の高さを超えたので箱が伸びる');
  okSite(c.H.get());
  const r = dropAt(makeStudio(), 'e1', 1, 1); // 根は何もしない(落ちない)
  assert.deepEqual([r.ok, r.changed], [false, false]);
});

test('W8-3 タブレットの幅で自由にする → PC の値の変化 0・その幅の差分だけ', () => {
  const c = makeStudio({ kind: 'tablet' });
  const before = c.H.get();
  const r = dropAt(c, 'e4', 120, 80);
  assert.equal(r.ok, true);
  const after = c.H.get();
  assert.equal(J(find(after, 'e4').見た目.pc), J(find(before, 'e4').見た目 && find(before, 'e4').見た目.pc)); // どちらも undefined
  assert.deepEqual(find(after, 'e4').見た目.tablet, { 位置: '自由', 置く所: { 左: 120, 上: 80 } });
  assert.deepEqual(find(after, 'e2').見た目, { tablet: { 高さ: 300 } });
  okSite(after);
});

test('W8-3 タブレットで引く → タブレットの差分だけが変わる(PC の値は 1 文字も変わらない)', () => {
  const s = base();
  find(s, 'e3').見た目.tablet = { 位置: '自由', 置く所: { 左: 10, 上: 10 } };
  const c = makeStudio({ site: s, kind: 'tablet', rects: { e1: { x: 0, y: 0, w: 800, h: 600 }, e2: { x: 0, y: 0, w: 600, h: 300 }, e3: { x: 10, y: 10, w: 100, h: 30 }, e4: { x: 0, y: 100, w: 200, h: 30 }, e5: { x: 0, y: 140, w: 200, h: 30 } } });
  const pcBefore = J(find(s, 'e3').見た目.pc);
  drag(c, 'e3', [[0, 0], [60, 30]]);
  const a = c.H.get();
  assert.equal(J(find(a, 'e3').見た目.pc), pcBefore);
  assert.deepEqual(place(a, 'e3', 'tablet'), { 左: 70, 上: 40 }); // 始め (10,10) から (60,30) 引いた
  okSite(a);
});

// ====================================================================
// W8-4 どの手も戻す 1 回で元に戻る・W8-1/2 ドラッグ(偽の窓)
// ====================================================================
test('W8-4 Alt で離す(dropAsFreeAt)は、戻す 1 回で元に戻る', () => {
  const c = makeStudio();
  const first = J(c.H.get());
  dropAt(c, 'e4', 150, 200);
  assert.notEqual(J(c.H.get()), first);
  assert.equal(c.H.counts().戻せる, 1);
  c.H.undo();
  assert.equal(J(c.H.get()), first);
});

test('W8-4 欄の切りかえ(toFree を 1 回の change で)も、戻す 1 回で元(箱の高さ・タブレットの差分まで)', async () => {
  const { toFree } = await import('../public/v4/props-place.js');
  const c = makeStudio();
  const first = J(c.H.get());
  c.studio.change((d) => { toFree(d, 'e5', { kind: 'pc', left: 10, top: 10, boxSize: 300 }); });
  assert.equal(c.H.counts().戻せる, 1);
  c.H.undo();
  assert.equal(J(c.H.get()), first);
});

test('W8-4 ドラッグは、何回動かしても離して戻す 1 回で元に戻る・離した時にまとまりが閉じる', () => {
  const c = makeStudio();
  const first = J(c.H.get());
  const w = drag(c, 'e3', [[2, 1], [8, 6], [30, 20], [60, 40], [90, 50]]);
  assert.deepEqual(place(c.H.get(), 'e3'), { 左: 130, 上: 70 });
  assert.equal(c.H.counts().戻せる, 1);
  assert.equal(w.count(), 0, '離したあと、窓に残る受け手は 0');
  assert.deepEqual(c.state.guide, []);
  assert.equal(c.state.badge, null);
  c.H.undo();
  assert.equal(J(c.H.get()), first);
  // 次のドラッグは別の 1 回
  drag(c, 'e3', [[20, 20]]);
  assert.equal(c.H.counts().戻せる, 1);
});

test('W8-1 引いた距離だけ動く(縮め 100% と 65%。差 1px 以内)', () => {
  for (const zoom of [1, 0.65]) {
    const c = makeStudio({ zoom });
    drag(c, 'e3', [[0, 0], [78, 39, { ctrl: true }]], { x0: 300, y0: 100 });
    const p = place(c.H.get(), 'e3');
    // 画面の 78px・39px は、stage では 78/zoom・39/zoom。始めは (40,20)
    assert.ok(Math.abs(p.左 - (40 + 78 / zoom)) <= 1 && Math.abs(p.上 - (20 + 39 / zoom)) <= 1, `zoom ${zoom}: ${J(p)}`);
  }
});

test('W8-1 あそび: 3px 引いて離しても何も変わらない(戻す 0)・5px なら動く', () => {
  let c = makeStudio();
  const first = J(c.H.get());
  drag(c, 'e3', [[3, 0], [0, 3], [3, 3]].slice(0, 2));
  assert.equal(J(c.H.get()), first);
  assert.equal(c.H.counts().戻せる, 0);
  c = makeStudio();
  drag(c, 'e3', [[5, 0, { ctrl: true }]]);
  assert.equal(c.H.counts().戻せる, 1);
  assert.equal(place(c.H.get(), 'e3').左, 45);
});

test('W8-1 箱の外へ出ない: 大きく引いても 0〜(箱-物)', () => {
  const c = makeStudio();
  drag(c, 'e3', [[2000, 2000]]);
  assert.deepEqual(place(c.H.get(), 'e3'), { 左: 500, 上: 270 });
  okSite(c.H.get());
  const c2 = makeStudio();
  drag(c2, 'e3', [[-4000, -4000]]);
  assert.deepEqual(place(c2.H.get(), 'e3'), { 左: 0, 上: 0 });
});

test('W8-1 Esc で取り消し: site の差 0・戻す履歴も増えない(引いている間の線・札も消える)', () => {
  const c = makeStudio();
  const first = J(c.H.get());
  const w = drag(c, 'e3', [[30, 30], [60, 60]], { esc: true });
  assert.equal(J(c.H.get()), first);
  assert.equal(c.H.counts().戻せる, 0);
  assert.equal(w.count(), 0);
  assert.equal(c.state.badge, null);
  // 見た目を持たない物(自由の元が無い)でも、元の形に戻る
  const s = base();
  find(s, 'e3').見た目 = { pc: { 位置: '自由', 置く所: { 左: 40, 上: 20 } } };
  const c2 = makeStudio({ site: s });
  drag(c2, 'e3', [[30, 30]], { esc: true });
  assert.equal(J(c2.H.get()), J(s));
});

test('W8-1 引いている間は数の札(左・上)を出す・離すと消える', () => {
  const c = makeStudio();
  const w = makeWin();
  MF.mount(c.studio, w.doc);
  c.state.grabFns[0]({ id: 'e3', part: 'body', event: { clientX: 300, clientY: 100 } });
  w.fire('pointermove', { clientX: 330, clientY: 120 });
  assert.match(c.state.badge, /70/);
  assert.match(c.state.badge, /40/);
  assert.equal(w.doc.body.style.cursor, 'grabbing');
  w.fire('pointerup', {});
  assert.equal(c.state.badge, null);
  assert.equal(w.doc.body.style.cursor, '');
});

test('W8-5 ドラッグで、兄弟の端に吸いついて線が出る・Ctrl で吸いつかない・Shift で一方向', () => {
  // e3(100×30)の上を、兄弟 e4 の上(100)へ。始め (40,20) → 上 +77 で 97(3px 手前)
  let c = makeStudio();
  drag(c, 'e3', [[0, 0], [7, 77]], { release: false });
  assert.equal(place(c.H.get(), 'e3').上, 100);
  assert.ok(c.state.guide.some((g) => g.kind === 'snap' && g.a.y === 100 && g.b.y === 100), '横の赤い線が出る');
  c = makeStudio();
  drag(c, 'e3', [[0, 0], [7, 77, { ctrl: true }]], { release: false });
  assert.equal(place(c.H.get(), 'e3').上, 97);
  assert.equal(c.state.guide.length, 0);
  c = makeStudio();
  drag(c, 'e3', [[0, 0], [60, 20, { shift: true }]], { release: false });
  assert.deepEqual(place(c.H.get(), 'e3'), { 左: 100, 上: 20 });
});

test('W8-4 自分の番でない時は何もしない: 並ぶ物・根・並ぶ幅(タブレット)を押しても動かない', () => {
  let c = makeStudio();
  const first = J(c.H.get());
  drag(c, 'e4', [[50, 50]]);
  drag(c, 'e1', [[50, 50]]);
  assert.equal(J(c.H.get()), first);
  c = makeStudio({ kind: 'tablet' }); // e3 はタブレットで「並ぶ」
  drag(c, 'e3', [[50, 50]]);
  assert.equal(c.H.counts().戻せる, 0);
  // つまみ(part が body 以外)も受け持たない
  c = makeStudio();
  const w = makeWin();
  MF.mount(c.studio, w.doc);
  c.state.grabFns[0]({ id: 'e3', part: 'se', event: { clientX: 1, clientY: 1 } });
  assert.equal(w.count(), 0);
});

test('W8-3 setPlaceValue: タブレットで上の幅(PC)と同じ値にすると差分を残さない', () => {
  const s = base();
  find(s, 'e3').見た目.tablet = { 位置: '自由', 置く所: { 左: 5, 上: 5 } };
  const d = copy(s);
  MF.setPlaceValue(d, 'e3', 'tablet', 40, 20);
  assert.deepEqual(find(d, 'e3').見た目.tablet, { 位置: '自由' });
  okSite(d);
});

test('W8 言葉: この単位の JS に日本語を直接書いていない(コメントを除く)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../public/v4/move-free.js', import.meta.url), 'utf8');
  const code = src.split('\n').filter((l) => !/^\s*\/\//.test(l)).map((l) => l.replace(/\/\/.*$/, '')).join('\n');
  assert.equal(/[^\x00-\x7F]/.test(code), false);
  assert.equal(/innerHTML|style\s*=\s*['"`]|<style/.test(code), false);
});

// ====================================================================
// F2 planFreeDrop(離した所に「自由」で置く計画。別の箱へも入る)
// ====================================================================
const TX = (id) => ({ id, 種類: 'text', 中身: { 字: 'あ', 見出しの段: 'p' } });
// e1(根)─ e2(箱・高さ指定なし)─ e3・e4(字) / e5(字) / e6(箱・高さ 150px)─ e7(字) / 深い鎖 e12(2 段目)… e18(8 段目)
function fsite() {
  const s = newSite('試験', { id: 'abcdefghij12', now: '2026-12-08T10:00:00+09:00' });
  let chain = { id: 'e18', 種類: 'box', 中身: {}, 子: [] };
  for (let i = 7; i >= 2; i--) chain = { id: 'e' + (10 + i), 種類: 'box', 中身: {}, 子: [chain] };
  s.ページ[0].中身.子 = [
    { id: 'e2', 種類: 'box', 中身: {}, 子: [TX('e3'), TX('e4')] },
    TX('e5'),
    { id: 'e6', 種類: 'box', 中身: {}, 見た目: { pc: { 高さ: 150 } }, 子: [TX('e7')] },
    chain,
  ];
  return s;
}
// 窓の測り(stage)。根 (10,20)〜800×1000・e2 (10,20, 600×300)・e6 (10,400, 400×150)
function frects() {
  const items = [
    ['e1', 10, 20, 800, 1000],
    ['e2', 10, 20, 600, 300], ['e3', 10, 20, 600, 40], ['e4', 10, 70, 600, 40],
    ['e5', 10, 330, 800, 40],
    ['e6', 10, 400, 400, 150], ['e7', 10, 400, 400, 40],
  ];
  for (let k = 2; k <= 8; k++) items.push(['e' + (10 + k), 10 + (k - 2) * 10, 600 + (k - 2) * 20, 700 - (k - 2) * 20, 380 - (k - 2) * 40]);
  return { items };
}
const FP = (site, src, o) => MF.planFreeDrop(site, site.ページ[0].id, src, { rects: frects(), widthKind: 'pc', size: { w: 100, h: 30 }, ...o });
const find2 = (s, id) => { let f = null; const walk = (n) => { if (n.id === id) f = n; (n.子 || []).forEach(walk); }; walk(s.ページ[0].中身); return f; };
const hOf = (s, id, w = 'pc') => { const v = (find2(s, id).見た目 || {})[w]; return v && v.高さ; };
const runPlan = (site, p) => { const d = copy(site); p.run(d); return d; };

test('F2-1 同じ箱: 親は変わらず、左・上は(置く物の左上 − 箱の左上)', () => {
  const s = fsite();
  const p = FP(s, 'e4', { pt: { x: 100, y: 100 }, topLeft: { x: 60, y: 90 } });
  assert.equal(p.ok, true);
  assert.deepEqual([p.parentId, p.reparent, p.left, p.top], ['e2', false, 50, 70]);
  const d = runPlan(s, p);
  okSite(d);
  assert.deepEqual(find2(d, 'e4').見た目.pc, { 位置: '自由', 置く所: { 左: 50, 上: 70 } });
  assert.equal(hOf(d, 'e2'), 300, '箱の高さ(今 300)に合わせて px になる');
});

test('F2-2 別の箱へ入る: 親が移り、「自由」になる。検査を通る', () => {
  const s = fsite();
  const p = FP(s, 'e4', { pt: { x: 100, y: 450 }, topLeft: { x: 40, y: 420 } });
  assert.equal(p.ok, true);
  assert.deepEqual([p.parentId, p.reparent, p.left, p.top], ['e6', true, 30, 20]);
  const d = runPlan(s, p);
  okSite(d);
  assert.deepEqual(find2(d, 'e2').子.map((k) => k.id), ['e3']);
  assert.deepEqual(find2(d, 'e6').子.map((k) => k.id), ['e7', 'e4']);
  assert.equal(find2(d, 'e4').見た目.pc.位置, '自由');
});

test('F2-3 自分と自分の中へは入らない(箱 e2 を、自分の中の点で離す → 根のまま)・根は動かせない', () => {
  const s = fsite();
  const p = FP(s, 'e2', { pt: { x: 100, y: 100 }, topLeft: { x: 100, y: 100 }, size: { w: 600, h: 300 } });
  assert.equal(p.ok, true);
  assert.deepEqual([p.parentId, p.reparent], ['e1', false]);
  assert.equal(FP(s, 'e1', { pt: { x: 100, y: 100 }, topLeft: { x: 0, y: 0 } }).ok, false);
});

test('F2-4 9 段目は tooDeep(字は 8 段目の箱 e18 の中へ入れない)・7 段目の箱 e17 の中へは入る', () => {
  const s = fsite();
  const at = (id, dx, dy) => { const r = frects().items.find((i) => i[0] === id); return { x: r[1] + dx, y: r[2] + dy }; };
  const a = at('e18', 5, 5);
  const p = FP(s, 'e5', { pt: a, topLeft: a });
  assert.deepEqual([p.ok, p.reason], [false, 'tooDeep']);
  // e17 の中で e18 の外(e18 は e17 の左上から 10・20 ずれる=その下の隙間)
  const b = at('e17', 5, 5);
  const q = FP(s, 'e5', { pt: b, topLeft: b });
  assert.equal(q.ok, true);
  assert.equal(q.parentId, 'e17');
});

test('F2-5 根の四角の外(下の空いた地)の点は、根へ。左・上は 0 以上・根の高さが下端まで伸びる', () => {
  const s = fsite();
  const p = FP(s, 'e4', { pt: { x: 400, y: 1300 }, topLeft: { x: 5, y: 1250 } });
  assert.equal(p.ok, true);
  assert.deepEqual([p.parentId, p.reparent, p.left, p.top], ['e1', true, 0, 1230]);
  const d = runPlan(s, p);
  okSite(d);
  assert.equal(hOf(d, 'e1'), 1260);
});

test('F2-6 縮めに依らない: 測りも指も stage の数。同じ stage の数なら、窓の縮めに関わらず同じ答え', () => {
  const s = fsite();
  const a = FP(s, 'e4', { pt: { x: 100, y: 450 }, topLeft: { x: 40, y: 420 } });
  const b = FP(s, 'e4', { pt: { x: 100, y: 450 }, topLeft: { x: 40, y: 420 } });
  assert.equal(J(runPlan(s, a)), J(runPlan(s, b)));
});

test('F2-7 上が箱の高さを超えると箱が伸びる: 中身に合わせる→px・px→大きく・2000 で止まる・小さくはしない', () => {
  const s = fsite();
  const p = FP(s, 'e4', { pt: { x: 100, y: 100 }, topLeft: { x: 60, y: 540 } });
  assert.equal(p.top, 520);
  const d = runPlan(s, p);
  okSite(d);
  assert.equal(hOf(d, 'e2'), 550);
  assert.equal(hOf(d, 'e2', 'tablet'), '中身に合わせる');
  const q = FP(s, 'e4', { pt: { x: 100, y: 450 }, topLeft: { x: 40, y: 800 } });
  assert.equal(hOf(runPlan(s, q), 'e6'), 430);
  const r = FP(s, 'e7', { pt: { x: 100, y: 450 }, topLeft: { x: 40, y: 450 } });
  assert.equal(hOf(runPlan(s, r), 'e6'), 150);
  const t = FP(s, 'e4', { pt: { x: 100, y: 100 }, topLeft: { x: 50, y: 4000 } });
  assert.equal(t.top, 3980);
  const dt = runPlan(s, t);
  assert.equal(hOf(dt, 'e2'), 2000);
  assert.equal(find2(dt, 'e4').見た目.pc.置く所.上, 3980);
  okSite(dt);
  assert.equal(FP(s, 'e4', { pt: { x: 100, y: 100 }, topLeft: { x: 50, y: 99999 } }).top, 10000);
});

test('F2-8 もう「自由」の物にも使える・箱の枠(off)の分を引く・左は 箱の幅-物の幅 まで', () => {
  const s = fsite();
  find2(s, 'e3').見た目 = { pc: { 位置: '自由', 置く所: { 左: 5, 上: 5 } }, tablet: { 位置: '並ぶ' } };
  const p = FP(s, 'e3', { pt: { x: 100, y: 100 }, topLeft: { x: 110, y: 80 }, off: { x: 2, y: 3 } });
  assert.deepEqual([p.left, p.top], [98, 57]);
  const d = runPlan(s, p);
  okSite(d);
  assert.deepEqual(find2(d, 'e3').見た目.pc.置く所, { 左: 98, 上: 57 });
  assert.equal(FP(s, 'e4', { pt: { x: 100, y: 100 }, topLeft: { x: 9999, y: 0 } }).left, 500);
});

test('F2-9 run は 1 回の変更: 履歴に 1 つ積まれ、戻す 1 回で元の形。失敗したら投げる', () => {
  const s = fsite();
  const H = createHistory(s);
  const p = FP(H.get(), 'e4', { pt: { x: 100, y: 450 }, topLeft: { x: 40, y: 1500 } });
  const before = J(H.get());
  assert.equal(H.apply((d) => { p.run(d); }), true);
  okSite(H.get());
  assert.equal(H.undo(), true);
  assert.equal(J(H.get()), before);
  assert.equal(H.canUndo(), false);
  const d = copy(s);
  find2(d, 'e4').id = 'zz';
  assert.throws(() => p.run(d));
});

test('F2-10 タブレットで置くと、タブレットの差分だけが変わる(PC の値は増えない)', () => {
  const s = fsite();
  const p = FP(s, 'e4', { widthKind: 'tablet', pt: { x: 100, y: 100 }, topLeft: { x: 60, y: 90 } });
  const d = runPlan(s, p);
  okSite(d);
  assert.equal((find2(d, 'e4').見た目 || {}).pc, undefined);
  assert.equal(find2(d, 'e4').見た目.tablet.位置, '自由');
});

// ====================================================================
// 点検の直し(G): 空の箱の大きさ・箱へ移す手が失敗した時は元の形に戻す
// ====================================================================
const withEmptyBox = () => { const s = fsite(); find2(s, 'e2').子.push({ id: 'e30', 種類: 'box', 中身: {} }); return s; };

test('G-8 空の箱を引いて自由にする: 今見えている大きさを 幅・高さ に入れる(10〜2000 に丸める)', () => {
  const s = withEmptyBox();
  const d = runPlan(s, FP(s, 'e30', { pt: { x: 100, y: 100 }, topLeft: { x: 60, y: 90 }, size: { w: 200, h: 80 } }));
  okSite(d);
  assert.deepEqual([find2(d, 'e30').見た目.pc.幅, find2(d, 'e30').見た目.pc.高さ], [200, 80]);
  const e = runPlan(s, FP(s, 'e30', { pt: { x: 100, y: 100 }, topLeft: { x: 60, y: 90 }, size: { w: 5, h: 3000 } }));
  assert.deepEqual([find2(e, 'e30').見た目.pc.幅, find2(e, 'e30').見た目.pc.高さ], [10, 2000]);
  const t = runPlan(s, FP(s, 'e30', { widthKind: 'tablet', pt: { x: 100, y: 100 }, topLeft: { x: 60, y: 90 }, size: { w: 200, h: 80 } }));
  assert.equal((find2(t, 'e30').見た目 || {}).pc, undefined, 'タブレットで置くと PC の値は増えない');
  assert.equal(find2(t, 'e30').見た目.tablet.幅, 200);
});

test('G-8 大きさを入れない物: 子のある箱・字・幅が px の箱', () => {
  const s = withEmptyBox();
  const a = runPlan(s, FP(s, 'e6', { pt: { x: 100, y: 100 }, topLeft: { x: 60, y: 90 }, size: { w: 200, h: 80 } }));
  assert.equal((find2(a, 'e6').見た目.pc || {}).幅, undefined, '子のある箱');
  const b = runPlan(s, FP(s, 'e4', { pt: { x: 100, y: 100 }, topLeft: { x: 60, y: 90 }, size: { w: 200, h: 80 } }));
  assert.equal(find2(b, 'e4').見た目.pc.幅, undefined, '字');
  const px = copy(s);
  find2(px, 'e30').見た目 = { pc: { 幅: 400, 高さ: 50 } };
  const c = runPlan(px, FP(px, 'e30', { pt: { x: 100, y: 100 }, topLeft: { x: 60, y: 90 }, size: { w: 200, h: 80 } }));
  assert.deepEqual([find2(c, 'e30').見た目.pc.幅, find2(c, 'e30').見た目.pc.高さ], [400, 50], '幅が px の箱はそのまま');
});

test('G-4 自由モードで別の箱へ離す手が失敗したら、Esc と同じく元の形に戻る(途中の位置で止まらない・戻す履歴も増えない)', () => {
  const c = makeStudio();
  c.studio.moveMode = () => 'free';
  const first = J(c.H.get());
  const w = makeWin();
  MF.mount(c.studio, w.doc);
  c.state.grabFns[0]({ id: 'e3', part: 'body', event: { clientX: 300, clientY: 100 } });
  w.fire('pointermove', { clientX: 330, clientY: 120 }); // 同じ箱の中で動く(置く所が変わる)
  assert.notEqual(J(c.H.get()), first);
  const change = c.studio.change;
  // 移す 1 回だけ失敗する
  c.studio.change = (fn, o) => { if (c.state.failNow) { c.state.failNow = false; throw new Error('移せない'); } return change(fn, o); };
  w.fire('pointermove', { clientX: 300, clientY: 450 }); // 根の中・e2 の外(別の箱へ)
  c.state.failNow = true;
  w.fire('pointerup', { clientX: 300, clientY: 450 });
  assert.equal(J(c.H.get()), first, '元の形に戻る');
  assert.equal(c.H.counts().戻せる, 0);
  assert.equal(w.count(), 0);
  assert.equal(c.studio.dragging, false);
  assert.equal(c.state.badge, null);
});
