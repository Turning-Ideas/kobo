// 自由度 F-自由11: 置いた後の合わせ(public/v4/move-free.js の planAlign・alignAfterDrop)
// 実行: node --test tests/v4-freedom-align.test.mjs   (偽の画面。本物のブラウザは tests/v4-freedom-template-browser.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { newSite } from '../public/shared/model.mjs';
import * as MF from '../public/v4/move-free.js';

// 根 e1 の中に 箱 e2。e2 の中に 自由の文字 e3(左 40・上 20)
function base() {
  const s = newSite('試験', { id: 'abcdefghij12', now: '2026-12-09T10:00:00+09:00' });
  s.ページ[0].中身.子 = [
    { id: 'e2', 種類: 'box', 中身: {}, 子: [
      { id: 'e3', 種類: 'text', 中身: { 字: 'あ', 見出しの段: 'p' }, 見た目: { pc: { 位置: '自由', 置く所: { 左: 40, 上: 20 } }, tablet: { 位置: '並ぶ' } } },
    ] },
  ];
  return s;
}
const find = (s, id) => { let f = null; const w = (n) => { if (n.id === id) f = n; (n.子 || []).forEach(w); }; w(s.ページ[0].中身); return f; };

test('A1 箱が 52 上がった分だけ、上を足す(左はそのまま)', () => {
  const s = base();
  // ねらい(写し)は (140, 300)。箱が詰まって、物は (140, 248) に見えている
  const a = MF.planAlign(s, 'e3', 'pc', { x: 140, y: 300 }, { x: 140, y: 248, w: 100, h: 30 }, { x: 100, y: 228, w: 1000, h: 200 });
  assert.deepEqual(a, { left: 40, top: 72 });
});

test('A2 ずれが 1px 以内なら直さない(null)', () => {
  const s = base();
  assert.equal(MF.planAlign(s, 'e3', 'pc', { x: 140.6, y: 248.9 }, { x: 140, y: 248, w: 100, h: 30 }, { x: 100, y: 228, w: 1000, h: 200 }), null);
});

test('A3 左は、実際の幅で箱の中に止める・上は 0 より小さくしない', () => {
  const s = base();
  const a = MF.planAlign(s, 'e3', 'pc', { x: 2000, y: -500 }, { x: 140, y: 248, w: 300, h: 30 }, { x: 100, y: 228, w: 1000, h: 200 });
  assert.deepEqual(a, { left: 700, top: 0 });
});

test('A4 形がおかしい時・自由でない物・知らない幅は null', () => {
  const s = base();
  const r = { x: 140, y: 248, w: 100, h: 30 }, pr = { x: 100, y: 228, w: 1000, h: 200 };
  assert.equal(MF.planAlign(s, 'e9', 'pc', { x: 1, y: 1 }, r, pr), null);
  assert.equal(MF.planAlign(s, 'e3', 'wide', { x: 1, y: 1 }, r, pr), null);
  assert.equal(MF.planAlign(s, 'e3', 'pc', null, r, pr), null);
  assert.equal(MF.planAlign(s, 'e3', 'pc', { x: NaN, y: 1 }, r, pr), null);
});

// 偽の studio: 測りの描いた数が増えた後に 1 回だけ {amend:true} で直す
function fakeStudio(site, rects) {
  const listeners = new Set();
  const calls = [];
  let drawn = 1;
  const st = {
    site: { read: () => site },
    page: () => site.ページ[0].id,
    width: () => ({ kind: 'pc', px: 1280, zoom: 1 }),
    dragging: false,
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    emit: (e) => { for (const f of [...listeners]) f(e); },
    listeners,
    canvas: { ['状態']: () => ({ ['描いた数']: drawn }) },
    overlay: { live: () => true, stageRectOf: (id) => rects[id] || null },
    change: (fn, opt) => { fn(site); calls.push(opt || {}); return { ok: true, changed: true }; },
    draw: () => { drawn++; },
    calls,
  };
  return st;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('A5 alignAfterDrop: 新しい測りが来てから、amend で 1 回だけ直す・聞き手を残さない', async () => {
  const s = base();
  const st = fakeStudio(s, { e3: { x: 140, y: 248, w: 100, h: 30 }, e2: { x: 100, y: 228, w: 1000, h: 200 } });
  MF.alignAfterDrop(st, 'e3', { x: 140, y: 300 }, { drawn: 1 });
  await wait(150);
  assert.equal(st.calls.length, 0, '新しい測りの前は直さない');
  st.draw();
  await wait(150);
  assert.equal(st.calls.length, 1);
  assert.equal(st.calls[0].amend, true);
  assert.deepEqual(find(s, 'e3').見た目.pc.置く所, { 左: 40, 上: 72 });
  assert.equal(st.listeners.size, 0);
});

test('A6 alignAfterDrop: 待つ間に戻す(undo)があったら直さない', async () => {
  const s = base();
  const st = fakeStudio(s, { e3: { x: 140, y: 248, w: 100, h: 30 }, e2: { x: 100, y: 228, w: 1000, h: 200 } });
  MF.alignAfterDrop(st, 'e3', { x: 140, y: 300 }, { drawn: 1 });
  st.emit({ type: 'site', change: 'undo' });
  st.draw();
  await wait(150);
  assert.equal(st.calls.length, 0);
  assert.deepEqual(find(s, 'e3').見た目.pc.置く所, { 左: 40, 上: 20 });
  assert.equal(st.listeners.size, 0);
});

test('A7 alignAfterDrop: 次の引く手が始まったら直さない', async () => {
  const s = base();
  const st = fakeStudio(s, { e3: { x: 140, y: 248, w: 100, h: 30 }, e2: { x: 100, y: 228, w: 1000, h: 200 } });
  MF.alignAfterDrop(st, 'e3', { x: 140, y: 300 }, { drawn: 1 });
  st.dragging = true;
  st.draw();
  await wait(150);
  assert.equal(st.calls.length, 0);
  assert.equal(st.listeners.size, 0);
});

test('A8 alignAfterDrop: 待つ間に人が同じ物の置く所を直したら、上書きしない(F-自由11b)', async () => {
  const s = base();
  const st = fakeStudio(s, { e3: { x: 140, y: 248, w: 100, h: 30 }, e2: { x: 100, y: 228, w: 1000, h: 200 } });
  MF.alignAfterDrop(st, 'e3', { x: 140, y: 300 }, { drawn: 1 });
  find(s, 'e3').見た目.pc.置く所 = { 左: 7, 上: 9 }; // 人の変更(apply)
  st.emit({ type: 'site', change: 'apply' });
  st.draw();
  await wait(150);
  assert.equal(st.calls.length, 0);
  assert.deepEqual(find(s, 'e3').見た目.pc.置く所, { 左: 7, 上: 9 });
  assert.equal(st.listeners.size, 0);
});

test('A9 alignAfterDrop: 待つ間に別の物が変わっても(次の段)、混ぜない。箱の高さだけの変化(box-fit)なら直す', async () => {
  const s1 = base();
  const st1 = fakeStudio(s1, { e3: { x: 140, y: 248, w: 100, h: 30 }, e2: { x: 100, y: 228, w: 1000, h: 200 } });
  MF.alignAfterDrop(st1, 'e3', { x: 140, y: 300 }, { drawn: 1 });
  find(s1, 'e2').id2 = 'x'; // 別の物の変更
  st1.emit({ type: 'site', change: 'apply' });
  st1.draw();
  await wait(150);
  assert.equal(st1.calls.length, 0);
  const s2 = base();
  const st2 = fakeStudio(s2, { e3: { x: 140, y: 248, w: 100, h: 30 }, e2: { x: 100, y: 228, w: 1000, h: 200 } });
  MF.alignAfterDrop(st2, 'e3', { x: 140, y: 300 }, { drawn: 1 });
  const box = find(s2, 'e2');
  box.見た目 = box.見た目 || {}; box.見た目.pc = box.見た目.pc || {}; box.見た目.pc.高さ = 777; // box-fit の直し(高さだけ)
  st2.emit({ type: 'site', change: 'apply' });
  st2.draw();
  await wait(150);
  assert.equal(st2.calls.length, 1);
  assert.equal(st2.calls[0].amend, true);
});
