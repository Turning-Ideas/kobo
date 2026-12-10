// 単位 F3: 置くモードで、クリックした所に置く先を出す関数(public/v4/add-panel.js の placeTarget・targetOf)
// 実行: node --test tests/v4-place-mode.test.mjs   (画面なし。本物のマウスの確かめは tests/v4-freedom-f3-browser.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { newSite, checkSite } from '../public/shared/model.mjs';
import { placeTarget, targetOf, applyAdd, itemHeightOf } from '../public/v4/add-panel.js';

const copy = (x) => JSON.parse(JSON.stringify(x));
const T = (id) => ({ id, 種類: 'text', 中身: { 字: 'あ', 見出しの段: 'p' } });

// e1(根)─ e2(箱)─ e3・e4(字) / e5(字) / 深い鎖 e12 > … > e17(箱。e17 は 7 段目)
function base() {
  const s = newSite('試験', { id: 'abcdefghij12', now: '2026-12-08T10:00:00+09:00' });
  let chain = { id: 'e17', 種類: 'box', 中身: {}, 子: [] };
  for (let i = 6; i >= 2; i--) chain = { id: 'e' + (10 + i), 種類: 'box', 中身: {}, 子: [chain] };
  s.ページ[0].中身.子 = [{ id: 'e2', 種類: 'box', 中身: {}, 子: [T('e3'), T('e4')] }, T('e5'), chain];
  return s;
}
function rects() {
  const items = [['e1', 10, 20, 800, 1400], ['e2', 10, 20, 800, 300], ['e3', 10, 80, 800, 40], ['e4', 10, 130, 800, 40], ['e5', 10, 330, 800, 40]];
  for (let k = 2; k <= 7; k++) items.push(['e' + (10 + k), 10 + (k - 2) * 20, 600 + (k - 2) * 20, 800 - (k - 2) * 40, 700 - (k - 2) * 30]);
  return { items };
}
const PG = (s) => s.ページ[0].id;

test('F3 自由: 点 → いちばん深い箱と、その箱の左上からの距離', () => {
  const s = base();
  const r = placeTarget(s, PG(s), { x: 60, y: 100 }, rects(), { mode: 'free', height: 1, widthKind: 'pc' });
  assert.equal(r.ok, true);
  assert.equal(r.free, true);
  assert.equal(r.parentId, 'e2');
  assert.equal(r.left, 50);
  assert.equal(r.top, 80);
  assert.equal(r.box.h, 300);
});

test('F3 自由: 根の外の点(下の空いた所) → 根の中に、その点の左・上で。boxH は根の高さ', () => {
  const s = base();
  const r = placeTarget(s, PG(s), { x: 110, y: 1500 }, rects(), { mode: 'free', height: 1, widthKind: 'pc' });
  assert.equal(r.ok, true);
  assert.equal(r.free, true);
  assert.equal(r.parentId, 'e1');
  assert.equal(r.left, 100);
  assert.equal(r.top, 1480);
  assert.equal(r.box.h, 1400);
  const t = targetOf(r, 'pc');
  assert.deepEqual(t, { parentId: 'e1', free: { kind: 'pc', left: 100, top: 1480, boxH: 1400 } });
  // 上は 10000 までに収める
  const far = placeTarget(s, PG(s), { x: 0, y: 99999 }, rects(), { mode: 'free', height: 1 });
  assert.equal(far.top, 10000);
  assert.equal(far.left, 0);
});

test('F3 並び: 2 つの物の間 → その間(順番)。線が出る', () => {
  const s = base();
  const r = placeTarget(s, PG(s), { x: 400, y: 128 }, rects(), { mode: 'flow', height: 1, widthKind: 'pc' });
  assert.equal(r.ok, true);
  assert.equal(r.parentId, 'e2');
  assert.equal(r.index, 1);
  assert.equal(r.free, undefined);
  assert.deepEqual(targetOf(r, 'pc'), { parentId: 'e2', index: 1 });
});

test('F3 並び: 根の外の点 → 根の終わりに(子の数)', () => {
  const s = base();
  const r = placeTarget(s, PG(s), { x: 300, y: 1600 }, rects(), { mode: 'flow', height: 1, widthKind: 'pc' });
  assert.equal(r.ok, true);
  assert.equal(r.parentId, 'e1');
  assert.equal(r.index, 3);
  assert.equal(r.line, null);
});

test('F3 9 段目: 深い所では tooDeep(根の外へ逃がさない)。浅い所なら置ける', () => {
  const s = base();
  const h = itemHeightOf('setHeadText'); // 2 段
  for (const mode of ['free', 'flow']) {
    const deep = placeTarget(s, PG(s), { x: 200, y: 900 }, rects(), { mode, height: h, widthKind: 'pc' });
    assert.equal(deep.ok, false, mode);
    assert.equal(deep.reason, 'tooDeep', mode);
    const shallow = placeTarget(s, PG(s), { x: 200, y: 100 }, rects(), { mode, height: h, widthKind: 'pc' });
    assert.equal(shallow.ok, true, mode);
  }
});

test('F3 測りが無い・ページが無い: 置けない(outside)', () => {
  const s = base();
  assert.equal(placeTarget(s, PG(s), { x: 5, y: 5 }, { items: [] }, { mode: 'free' }).ok, false);
  assert.equal(placeTarget(s, 'nope', { x: 5, y: 5 }, rects(), { mode: 'flow' }).ok, false);
  assert.equal(placeTarget(s, PG(s), null, rects(), { mode: 'flow' }).ok, false);
});

test('F3 targetOf の形を applyAdd に渡すと、サイトの確かめを通る(自由・並び・根の外)', () => {
  const s = base();
  for (const [pt, mode] of [[{ x: 60, y: 100 }, 'free'], [{ x: 400, y: 128 }, 'flow'], [{ x: 110, y: 1500 }, 'free'], [{ x: 300, y: 1600 }, 'flow']]) {
    const r = placeTarget(s, PG(s), pt, rects(), { mode, height: 1, widthKind: 'pc' });
    const d = copy(s);
    const a = applyAdd(d, PG(s), 'text', targetOf(r, 'pc'), []);
    assert.equal(a.ok, true, mode);
    assert.equal(checkSite(d).ok, true, mode + JSON.stringify(checkSite(d).errors));
  }
});

test('G-8 基本の「箱」を自由で置くと、その幅の値に 幅 320・高さ 160 が入る(字・集まりには入れない・並びで置く時も入れない)', () => {
  const s = base();
  const r = placeTarget(s, PG(s), { x: 60, y: 100 }, rects(), { mode: 'free', height: 1, widthKind: 'pc' });
  for (const kind of ['pc', 'tablet']) {
    const d = copy(s);
    const a = applyAdd(d, PG(s), 'box', targetOf(r, kind), []);
    assert.equal(a.ok, true);
    const el = d.ページ[0].中身.子[0].子.find((k) => k.id === a.id);
    assert.equal(el.見た目[kind].幅, 320, kind);
    assert.equal(el.見た目[kind].高さ, 160, kind);
    assert.equal(el.見た目[kind].位置, '自由');
    assert.equal(checkSite(d).ok, true, JSON.stringify(checkSite(d).errors));
  }
  for (const key of ['text', 'setThreeBoxes']) {
    const d = copy(s);
    const a = applyAdd(d, PG(s), key, targetOf(r, 'pc'), []);
    const el = d.ページ[0].中身.子[0].子.find((k) => k.id === a.id);
    assert.equal(el.見た目.pc.幅, key === 'setThreeBoxes' ? el.見た目.pc.幅 : undefined, key);
    assert.notEqual(el.見た目.pc.高さ, 160, key);
  }
  const f = placeTarget(s, PG(s), { x: 400, y: 128 }, rects(), { mode: 'flow', height: 1, widthKind: 'pc' });
  const d2 = copy(s);
  const b = applyAdd(d2, PG(s), 'box', targetOf(f, 'pc'), []);
  const parent = d2.ページ[0].中身.子.flatMap((k) => k.子 || []).find((k) => k.id === b.id) || d2.ページ[0].中身.子.find((k) => k.id === b.id);
  assert.equal(parent && parent.見た目, undefined, '並びで置く箱には何も入れない');
});
