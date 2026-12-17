// 区切り B のコード点検 高 2: v4 の保存(public/v4/saver.mjs)の試験。今の画面の U8(tests/app.test.mjs)の 4 本の決まりを写した。
// 実行: node --test tests/v4-saver.test.mjs   (画面なし。時計は引数で差しかえる)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHistory } from '../public/history.js';
import { createSaver, SAVE_DELAY, stampVersion } from '../public/v4/saver.mjs';
import { FORMAT_VERSION } from '../public/shared/model.mjs';

const SAVED_NO = '保存の番号'; // 保存の番号
const NOW_NO = '今の番号';          // 今の番号

function setup(results) {
  const h = createHistory({ n: 0 });
  const timers = [];
  const calls = [];
  const states = [];
  const api = { save: async (id, base, site) => { calls.push({ id, base, n: site.n }); return results.shift(); } };
  const s = createSaver({
    history: h, id: 'a', base: 3, api, onState: (st) => states.push(st),
    setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimer: () => {},
  });
  return { h, s, timers, calls, states };
}
const ok = (n) => ({ ok: true, status: 200, body: { ok: true, [SAVED_NO]: n } });
const inc = (d) => { d.n += 1; };
const tick = () => new Promise((r) => setImmediate(r));

test('v4 保存-1: 2 秒後に保存する(変更あり → 保存中 → 保存済み・元の番号で送り、返事の番号に進む)', async () => {
  assert.equal(SAVE_DELAY, 2000);
  const { h, s, timers, calls, states } = setup([ok(4), ok(5)]);
  h.apply(inc);
  assert.equal(s.state(), 'dirty');
  assert.equal(timers.at(-1).ms, 2000);
  assert.equal(calls.length, 0, '2 秒たつまで送らない');
  await timers.at(-1).fn();
  await tick();
  assert.deepEqual(states, ['dirty', 'saving', 'saved']);
  assert.deepEqual(calls, [{ id: 'a', base: 3, n: 1 }]);
  h.apply(inc);
  await s.saveNow();
  assert.equal(calls[1].base, 4, '次は返事の番号(4)で送る');
  const n = calls.length;
  assert.equal(await s.saveNow(), true);
  assert.equal(calls.length, n, '変わっていなければ、もう一度押しても送らない');
});

test('v4 保存-2: 同じ番号でぶつかったら(409)止まり、以後は上書きしない', async () => {
  const { h, s, calls, timers } = setup([{ ok: false, status: 409, body: { [NOW_NO]: 9 } }]);
  h.apply(inc);
  assert.equal(await s.saveNow(), false);
  assert.equal(s.state(), 'conflict');
  const timersBefore = timers.length;
  h.apply(inc);
  assert.equal(s.state(), 'conflict');
  assert.equal(timers.length, timersBefore, '新しい保存の予約を入れない');
  assert.equal(await s.saveNow(), false);
  assert.equal(calls.length, 1, 'api.save は 1 回だけ');
  assert.equal(s.isDirty(), true);
});

test('v4 保存-3: 見るだけでは保存しない(状態は readonly のまま・api を呼ばない)', async () => {
  const h = createHistory({ n: 0 });
  const timers = [];
  let called = 0;
  const s = createSaver({ history: h, id: 'a', base: 1, readOnly: true, api: { save: async () => { called += 1; return ok(2); } }, setTimer: (fn, ms) => { timers.push(ms); return 1; }, clearTimer: () => {} });
  h.apply(inc);
  assert.equal(s.state(), 'readonly');
  assert.equal(timers.length, 0);
  assert.equal(await s.saveNow(), false);
  assert.equal(called, 0, 'api.save を呼ばない');
  assert.equal(s.state(), 'readonly', '状態も変わらない');
  assert.equal(s.isDirty(), false);
});

test('v4 保存-4: 失敗すると failed。もう一度 saveNow で通ると saved に戻る(同じ元の番号で送り直す)', async () => {
  const { h, s, calls } = setup([{ ok: false, status: 0, body: null }, ok(4)]);
  h.apply(inc);
  assert.equal(await s.saveNow(), false);
  assert.equal(s.state(), 'failed');
  assert.equal(s.isDirty(), true);
  assert.equal(await s.saveNow(), true);
  assert.equal(s.state(), 'saved');
  assert.deepEqual(calls.map((c) => c.base), [3, 3]);
});

test('v4 保存-5: api が投げても failed(止まらない)・保存中に変わったら、まだ保存していない印(dirty)に戻って予約し直す', async () => {
  const h0 = createHistory({ n: 0 });
  const s0 = createSaver({ history: h0, id: 'a', base: 1, api: { save: async () => { throw new Error('x'); } }, setTimer: () => 1, clearTimer: () => {} });
  h0.apply(inc);
  assert.equal(await s0.saveNow(), false);
  assert.equal(s0.state(), 'failed');

  let release;
  const gate = new Promise((r) => { release = r; });
  const timers = [];
  const h = createHistory({ n: 0 });
  const s = createSaver({ history: h, id: 'a', base: 1, api: { save: async () => { await gate; return ok(2); } }, setTimer: (fn, ms) => { timers.push(ms); return 1; }, clearTimer: () => {} });
  h.apply(inc);
  const p = s.saveNow();
  h.apply(inc); // 保存中にもう 1 回変える
  release();
  assert.equal(await p, true);
  assert.equal(s.state(), 'dirty');
  assert.ok(timers.length >= 2);
});

// 入れかえ W25: 新しい画面が書く版は 2。版 1 のサイトを開いて保存すると、送る形は版 2 になる(履歴の中は書きかえない)
const FMT = '形の版'; // 形の版
test('W25 版-1: FORMAT_VERSION は 2・版 1 は 2 にして送り、版 2 はそのまま・履歴の形は変わらない', async () => {
  assert.equal(FORMAT_VERSION, 2);
  const old = { [FMT]: 1, n: 0 };
  const st = stampVersion(old);
  assert.equal(st[FMT], 2);
  assert.equal(old[FMT], 1, '元の形は書きかえない');
  assert.equal(stampVersion({ [FMT]: 2, n: 1 })[FMT], 2);
  assert.equal(stampVersion({ [FMT]: 3, n: 1 })[FMT], 2, '新しい項目を使っていない版 3 は 2 に戻す(書き戻し 2 の 10-4)');
  assert.equal(stampVersion({ [FMT]: 4, n: 1 })[FMT], 4, '知らない新しい版は触らない');
  const sent = [];
  const h = createHistory({ [FMT]: 1, n: 0 });
  const s = createSaver({ history: h, id: 'a', base: 1, api: { save: async (id, base, site) => { sent.push(site); return ok(2); } }, setTimer: () => 1, clearTimer: () => {} });
  h.apply(inc);
  assert.equal(await s.saveNow(), true);
  assert.equal(sent[0][FMT], 2, '保存で送る形は版 2');
  assert.equal(h.get()[FMT], 1, '履歴の中は版 1 のまま');
});
