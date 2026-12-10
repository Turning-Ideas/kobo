// 単位 W9: 大きさ(public/v4/resize.js)。W9-2(つまみの数・絵の比・3 つの限り)と、W9-1 の中身(引いた量・戻す 1 回・今の幅だけ・Esc・ダブルクリック)を偽の画面で見る。
// 実行: node --test tests/v4-resize.test.mjs   (本物の Chrome での引き方は、出力/_tmp/ の小さな台本で別に確かめる)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHistory } from '../public/history.js';
import { newSite, checkSite } from '../public/shared/model.mjs';
import { handlesFor } from '../public/v4/overlay.js';
import * as RZ from '../public/v4/resize.js';
import { locate } from '../public/v4/props-place.js';

const J = (x) => JSON.stringify(x);
const copy = (x) => JSON.parse(J(x));
const AUTO = '中身に合わせる';

// ====================================================================
// W9-2 つまみの数(2-3 の表)。overlay の handlesFor の表を読む
// ====================================================================
test('W9-2 部品 6 種のつまみの数が 2-3 の表どおり(箱 8・文字 2・ボタン 8・絵 4・問い 2・部品=回る印と天気は 4・ほかは 2・根は 0)', () => {
  const n = (node) => handlesFor({ root: false, ...node }).length;
  assert.equal(n({ kind: 'box' }), 8);
  assert.equal(n({ kind: 'text' }), 2);
  assert.equal(n({ kind: 'button' }), 8);
  assert.equal(n({ kind: 'image' }), 4);
  assert.equal(n({ kind: 'qa' }), 2);
  assert.equal(n({ kind: 'kit', kit: '回る印' }), 4);
  assert.equal(n({ kind: 'kit', kit: '天気' }), 4);
  assert.equal(n({ kind: 'kit', kit: '流れる帯' }), 2);
  assert.equal(handlesFor({ kind: 'box', root: true }).length, 0);
  assert.deepEqual(handlesFor({ kind: 'text', root: false }), ['w', 'e']);
});

test('W9-2 比を保つのは、角の 4 つの物だけ。絵は Shift の間だけ外す', () => {
  assert.equal(RZ.ratioKept(4, 'image', false), true);
  assert.equal(RZ.ratioKept(4, 'image', true), false);
  assert.equal(RZ.ratioKept(4, 'kit', true), true);
  assert.equal(RZ.ratioKept(8, 'box', false), false);
  assert.equal(RZ.ratioKept(2, 'text', false), false);
});

// ====================================================================
// 計算
// ====================================================================
test('W9-1 計算: 引いた量だけ幅・高さが変わる(差 1px 以内)。辺は 1 方向だけ。縮めも効く', () => {
  const b = { w: 600, h: 300, left: 0, top: 0, free: false };
  const se = RZ.computeResize({ ...b, part: 'se', dx: 40, dy: -20 });
  assert.deepEqual([se.width, se.height, se.setW, se.setH, se.setPos], [640, 280, true, true, false]);
  const e = RZ.computeResize({ ...b, part: 'e', dx: 33.4, dy: 99 });
  assert.deepEqual([e.width, e.height, e.setW, e.setH], [633, 300, true, false]);
  const s = RZ.computeResize({ ...b, part: 's', dx: 99, dy: 10 });
  assert.deepEqual([s.width, s.height, s.setW, s.setH], [600, 310, false, true]);
  const w = RZ.computeResize({ ...b, part: 'w', dx: -30, dy: 0 });
  assert.equal(w.width, 630);
  assert.equal(w.setPos, false, '並ぶ物は、左・上を動かさない');
});

test('W9-1 計算: 自由の物の左・上のつまみは、左・上も一緒に動く(右下は動かない)', () => {
  const f = { w: 200, h: 100, left: 50, top: 40, free: true };
  const nw = RZ.computeResize({ ...f, part: 'nw', dx: -20, dy: -10 });
  assert.deepEqual([nw.width, nw.height, nw.left, nw.top, nw.setPos], [220, 110, 30, 30, true]);
  assert.equal(nw.left + nw.width, 250);
  assert.equal(nw.top + nw.height, 140);
  const se = RZ.computeResize({ ...f, part: 'se', dx: 20, dy: 10 });
  assert.deepEqual([se.left, se.top, se.setPos], [50, 40, false]);
  const onlyW = RZ.computeResize({ ...f, part: 'w', dx: 10, dy: 50, onlyWidth: true });
  assert.deepEqual([onlyW.width, onlyW.left, onlyW.setH], [190, 60, false]);
});

test('W9-2 絵の比を保つ(差 1% 以内)。どの角でも・横に引いても縦に引いても', () => {
  const img = { w: 320, h: 200, left: 100, top: 100, free: true, keepRatio: true };
  const cases = [['se', 80, 3], ['se', 2, 50], ['nw', -60, -4], ['ne', 40, -90], ['sw', -70, 10], ['se', -120, -75]];
  for (const [part, dx, dy] of cases) {
    const r = RZ.computeResize({ ...img, part, dx, dy });
    const diff = Math.abs(r.width / r.height - 320 / 200) / (320 / 200);
    assert.ok(diff <= 0.01, `${part} ${dx},${dy}: ${r.width}x${r.height} 差 ${diff}`);
    assert.ok(r.setW && r.setH);
  }
  const free = RZ.computeResize({ ...img, part: 'se', dx: 80, dy: 3, keepRatio: false });
  assert.deepEqual([free.width, free.height], [400, 203], 'Shift の間は比を外す');
});

test('W9-2 限り 3 つ: 10 で止まる・2000 で止まる・ボタンの高さは 32 より小さくならない(絵も比を保ったまま止まる)', () => {
  const b = { w: 600, h: 300, left: 0, top: 0, free: false };
  const small = RZ.computeResize({ ...b, part: 'se', dx: -9999, dy: -9999 });
  assert.deepEqual([small.width, small.height], [10, 10]);
  const big = RZ.computeResize({ ...b, part: 'se', dx: 99999, dy: 99999 });
  assert.deepEqual([big.width, big.height], [2000, 2000]);
  const btn = RZ.computeResize({ ...b, h: 44, w: 120, part: 'se', dx: -50, dy: -99, minH: 32 });
  assert.deepEqual([btn.width, btn.height], [70, 32]);
  const img = RZ.computeResize({ w: 320, h: 200, left: 0, top: 0, free: false, keepRatio: true, part: 'se', dx: 99999, dy: 99999 });
  assert.equal(img.width, 2000);
  assert.ok(Math.abs(img.width / img.height - 1.6) / 1.6 <= 0.01);
  const imgMin = RZ.computeResize({ w: 320, h: 200, left: 0, top: 0, free: false, keepRatio: true, part: 'se', dx: -9999, dy: -9999 });
  assert.ok(imgMin.width >= 10 && imgMin.height >= 10);
});

test('W9-2 箱の外へは出ない: 自由の物を左へ引き伸ばしても、左は 0 で止まる(右端は動かない)', () => {
  const r = RZ.computeResize({ w: 200, h: 100, left: 30, top: 10, free: true, part: 'nw', dx: -500, dy: -500 });
  assert.deepEqual([r.left, r.top, r.width, r.height], [0, 0, 230, 110]);
});

// ====================================================================
// 書く: その幅の差分だけ・上と同じなら差分を消す・自動
// ====================================================================
function base() {
  const s = newSite('試験', { id: 'abcdefghij12', now: '2026-12-08T10:00:00+09:00' });
  s.ページ[0].中身.子 = [
    { id: 'e10', 種類: 'box', 中身: {}, 子: [
      { id: 'e11', 種類: 'text', 中身: { 字: 'あ', 見出しの段: 'p' } },
      { id: 'e13', 種類: 'box', 中身: {}, 見た目: { pc: { 位置: '自由', 置く所: { 左: 50, 上: 40 }, 幅: '80%' } } },
    ] },
  ];
  return s;
}
const find = (s, id) => locate(s, id).el;
const ok = (s) => { const c = checkSite(s); assert.equal(c.ok, true, J(c.errors)); };

test('W9-1 書く: タブレットで引くと、タブレットの差分だけ変わる(PC の値は 1 つも変わらない)・% の幅も px になる', () => {
  const s = base();
  const pcBefore = J(find(s, 'e13').見た目.pc);
  const r = RZ.computeResize({ part: 'nw', dx: -10, dy: -5, w: 300, h: 100, left: 50, top: 40, free: true });
  assert.equal(RZ.applyResize(s, 'e13', 'tablet', r), true);
  assert.equal(J(find(s, 'e13').見た目.pc), pcBefore);
  assert.deepEqual(find(s, 'e13').見た目.tablet, { 幅: 310, 高さ: 105, 置く所: { 左: 40, 上: 35 } });
  ok(s);
  const p = base();
  RZ.applyResize(p, 'e13', 'pc', RZ.computeResize({ part: 'e', dx: 20, dy: 0, w: 300, h: 100, left: 50, top: 40, free: true }));
  assert.equal(find(p, 'e13').見た目.pc.幅, 320);
  assert.equal(find(p, 'e13').見た目.tablet, undefined);
  ok(p);
});

test('W9-1 書く: 上の幅と同じ値になる時は、差分を残さない', () => {
  const s = base();
  find(s, 'e11').見た目 = { pc: { 幅: 200 } };
  RZ.applyResize(s, 'e11', 'tablet', { setW: true, width: 300 });
  assert.equal(find(s, 'e11').見た目.tablet.幅, 300);
  RZ.applyResize(s, 'e11', 'tablet', { setW: true, width: 200 });
  assert.equal(find(s, 'e11').見た目.tablet, undefined);
  ok(s);
});

test('W9-1 自動: 軸ごとに「中身に合わせる」。いちばん外の箱・知らない物は触らない', () => {
  const s = base();
  find(s, 'e13').見た目.pc.高さ = 120;
  assert.equal(RZ.applyAuto(s, 'e13', 'pc', { w: true, h: true }), true);
  assert.equal(find(s, 'e13').見た目.pc.幅, AUTO);
  assert.equal(find(s, 'e13').見た目.pc.高さ, AUTO);
  ok(s);
  const t = base();
  const before = J(t);
  assert.equal(RZ.applyAuto(t, 'zzz', 'pc', { w: true }), false);
  assert.equal(RZ.applyAuto(t, t.ページ[0].中身.id, 'pc', { w: true }), false);
  assert.equal(RZ.applyResize(t, 'e11', 'wide', { setW: true, width: 20 }), false);
  assert.equal(J(t), before);
});

// ====================================================================
// 引く動き(偽の画面。mount が window に付ける物を、そのまま動かす)
// ====================================================================
const RECTS = { e10: { x: 100, y: 100, w: 600, h: 300 }, e11: { x: 140, y: 120, w: 250, h: 40 }, e13: { x: 150, y: 140, w: 300, h: 100 } };
function setup(site = base()) {
  const win = new EventTarget();
  const rootEl = { style: { cursor: '' } };
  globalThis.window = win;
  globalThis.document = { documentElement: rootEl };
  const H = createHistory(site);
  let selected = 'e10';
  let kind = 'pc';
  const grabs = [];
  const badges = [];
  const screen = new EventTarget();
  const index = (id) => {
    const el = find(H.get(), id);
    const t = el.種類;
    return { kind: t, root: false, free: id === 'e13' };
  };
  const overlay = {
    onGrab: (fn) => { grabs.push(fn); return () => {}; },
    kindOf: (id) => index(id),
    stageRectOf: (id) => RECTS[id],
    handlesOf: (id) => handlesFor({ ...index(id), root: false }),
    toStage: (x, y) => ({ x, y }),
    badge: (text) => badges.push(text),
  };
  const studio = {
    overlay,
    site: { read: () => H.get() },
    change(fn, opt = {}) {
      const before = H.get();
      let refused = null;
      const o = {};
      if (typeof opt.group === 'string' && opt.group) o['まとめ'] = opt.group;
      const changed = H.apply((draft) => {
        const r = fn(draft);
        const next = r === undefined ? draft : r;
        const c = checkSite(next);
        if (!c.ok) { refused = c.errors; return before; }
        return next;
      }, o);
      return { ok: refused === null, changed, errors: refused || [] };
    },
    closeGroup: () => H.close(),
    undo: () => H.undo(),
    canUndo: () => H.canUndo(),
    canRedo: () => H.canRedo(),
    selected: () => selected,
    width: () => ({ kind, px: 1280, zoom: 1 }),
    setWidth: (k) => { kind = k; },
    readOnly: false,
    el: { screen },
  };
  RZ.mount(studio);
  const grab = (id, part, x, y) => grabs.forEach((fn) => fn({ id, part, event: { clientX: x, clientY: y } }));
  const ev = (type, props) => win.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props));
  return { studio, H, grab, ev, badges, screen, rootEl, site: () => H.get() };
}

test('W9-1 引く: 引いた量だけ幅・高さが変わり、数の札は site.json の値と同じ・離すと戻す 1 回で元に戻る', () => {
  const t = setup();
  const original = J(t.site());
  t.grab('e10', 'se', 700, 400);
  assert.equal(t.rootEl.style.cursor, 'nwse-resize');
  for (const [x, y] of [[710, 405], [725, 412], [740, 420]]) t.ev('pointermove', { clientX: x, clientY: y, shiftKey: false });
  const el = find(t.site(), 'e10');
  assert.deepEqual([el.見た目.pc.幅, el.見た目.pc.高さ], [640, 320]);
  assert.equal(t.badges.at(-1), '640 × 320');
  t.ev('pointerup', {});
  assert.equal(t.badges.at(-1), null, '離すと札は消える');
  assert.equal(t.rootEl.style.cursor, '');
  assert.equal(t.studio.undo(), true);
  assert.equal(J(t.site()), original, '戻す 1 回で、引く前と同じ');
  ok(t.site());
});

test('W9-1 引く: Esc で取り消し(差 0)・Esc のあとは動かしても変わらない', () => {
  const t = setup();
  const original = J(t.site());
  const canUndoBefore = t.studio.canUndo();
  t.grab('e10', 'e', 700, 250);
  t.ev('pointermove', { clientX: 760, clientY: 250, shiftKey: false });
  assert.equal(find(t.site(), 'e10').見た目.pc.幅, 660);
  assert.equal(t.studio.dragging, true, '引いている間は印が立つ(keys.js が近道を止める)');
  const esc = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' });
  window.dispatchEvent(esc);
  assert.equal(J(t.site()), original);
  assert.equal(esc.defaultPrevented, true);
  assert.equal(t.studio.dragging, false, '終わると印は消える');
  assert.equal(t.studio.canRedo(), false, 'Esc の取り消しは、やり直し(Ctrl+Y)に残らない');
  assert.equal(t.studio.canUndo(), canUndoBefore, 'Esc の取り消しは、戻す履歴にも積まない');
  t.ev('pointermove', { clientX: 900, clientY: 250, shiftKey: false });
  assert.equal(J(t.site()), original);
  assert.equal(t.badges.at(-1), null);
});

test('W9-1 引く: 今選んでいる幅(タブレット)の値だけ変わる。PC の物は変わらない', () => {
  const t = setup();
  t.studio.setWidth('tablet');
  const pcBefore = J(find(t.site(), 'e10').見た目 || null);
  t.grab('e10', 's', 400, 400);
  t.ev('pointermove', { clientX: 400, clientY: 450, shiftKey: false });
  t.ev('pointerup', {});
  assert.deepEqual(find(t.site(), 'e10').見た目, { tablet: { 高さ: 350 } });
  assert.equal(pcBefore, 'null');
});

test('W9-1 引く: 自由の物を左上から引くと、左・上も欄の値と同じに変わる。文字は幅だけ(高さに触れない)', () => {
  const t = setup();
  t.grab('e13', 'nw', 150, 140);
  t.ev('pointermove', { clientX: 130, clientY: 130, shiftKey: false });
  t.ev('pointerup', {});
  assert.deepEqual(find(t.site(), 'e13').見た目.pc, { 位置: '自由', 置く所: { 左: 30, 上: 30 }, 幅: 320, 高さ: 110 });
  assert.equal(t.badges.at(-2), '320 × 110');
  const u = setup();
  u.grab('e11', 'e', 390, 140);
  u.ev('pointermove', { clientX: 450, clientY: 300, shiftKey: false });
  u.ev('pointerup', {});
  assert.deepEqual(find(u.site(), 'e11').見た目, { pc: { 幅: 310 } });
  assert.equal(u.badges.at(-2), '310 × 自動');
});

test('W9-1 引く: 体を押しただけ・つまみが無い向き・引いていない時は何も変えない', () => {
  const t = setup();
  const original = J(t.site());
  t.grab('e10', 'body', 700, 400);
  t.grab('e11', 's', 200, 160); // 文字に下のつまみは無い
  t.ev('pointermove', { clientX: 900, clientY: 900, shiftKey: false });
  assert.equal(J(t.site()), original);
});

test('W9-1 つまみのダブルクリック: 引いた幅が「中身に合わせる」に戻る(1 回の戻す)', () => {
  const t = setup();
  t.grab('e10', 'se', 700, 400);
  t.ev('pointermove', { clientX: 740, clientY: 420, shiftKey: false });
  t.ev('pointerup', {});
  const handle = { dataset: { ov: 'handle', part: 'se' } };
  const e = Object.assign(new Event('dblclick'), {});
  Object.defineProperty(e, 'target', { value: { closest: (q) => (q === '[data-ov="handle"]' ? handle : null) } });
  t.screen.dispatchEvent(e);
  assert.deepEqual(find(t.site(), 'e10').見た目.pc, { 幅: AUTO, 高さ: AUTO });
  t.studio.undo();
  assert.deepEqual(find(t.site(), 'e10').見た目.pc, { 幅: 640, 高さ: 320 });
});

test('点検 中 2 引く: 元から見た目のある物も、Esc で元の値に戻る(消えない)・やり直しに残らない・離した時は印が消える', () => {
  const t = setup();
  // e13 は自由の文字(見た目に位置・左・上・幅がある)
  const original = J(find(t.site(), 'e13').見た目);
  t.grab('e13', 'e', 400, 140);
  t.ev('pointermove', { clientX: 440, clientY: 140, shiftKey: false });
  assert.notEqual(J(find(t.site(), 'e13').見た目), original);
  window.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' }));
  assert.equal(J(find(t.site(), 'e13').見た目), original);
  assert.equal(t.studio.canRedo(), false);
  // 離した時
  t.grab('e10', 'e', 700, 250);
  assert.equal(t.studio.dragging, true);
  t.ev('pointerup', {});
  assert.equal(t.studio.dragging, false);
});
