// 単位 9(U9-1)の試験: 戻す・やり直す
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHistory, keyAction, HISTORY_LIMIT } from '../public/history.js';

const base = () => ({ 名前: 'x', n: 0, 字: '', 木: { a: [1, 2] } });
const J = (x) => JSON.stringify(x);
const inc = (d) => { d.n += 1; };

test('上限は 50(案)', () => assert.equal(HISTORY_LIMIT, 50));

test('U9-1: 50 回変えて 50 回戻すと最初と同じ(差 0)・50 回やり直すと最後と同じ', () => {
  const first = base();
  const h = createHistory(first);
  for (let i = 0; i < 50; i++) assert.equal(h.apply(inc), true);
  const last = h.get();
  assert.equal(last.n, 50);
  for (let i = 0; i < 50; i++) assert.equal(h.undo(), true);
  assert.equal(J(h.get()), J(first));
  assert.equal(h.undo(), false);
  for (let i = 0; i < 50; i++) assert.equal(h.redo(), true);
  assert.equal(J(h.get()), J(last));
  assert.equal(h.redo(), false);
});

test('51 回目の変更で、いちばん古い 1 回が落ちる(戻せるのは 50 回まで)', () => {
  const h = createHistory(base());
  for (let i = 0; i < 51; i++) h.apply(inc);
  let k = 0;
  while (h.undo()) k++;
  assert.equal(k, 50);
  assert.equal(h.get().n, 1); // 最初の 0 には戻れない
});

test('U9-1: 1 字ずつ 10 字打って欄を出ると 1 回', () => {
  const h = createHistory(base());
  for (let i = 1; i <= 10; i++) h.apply((d) => { d.字 = 'a'.repeat(i); }, { まとめ: 'field:e1:字' });
  h.close();
  assert.equal(h.get().字, 'aaaaaaaaaa');
  assert.equal(h.counts().戻せる, 1);
  h.undo();
  assert.equal(h.get().字, '');
  assert.equal(h.canUndo(), false);
});

test('引いている間は 1 回・手を離した後の次の引きは別の 1 回', () => {
  const h = createHistory(base());
  for (let i = 1; i <= 20; i++) h.apply((d) => { d.n = i; }, { まとめ: 'move:e1' });
  h.close();
  for (let i = 21; i <= 30; i++) h.apply((d) => { d.n = i; }, { まとめ: 'move:e1' });
  h.close();
  assert.equal(h.counts().戻せる, 2);
  h.undo();
  assert.equal(h.get().n, 20);
  h.undo();
  assert.equal(h.get().n, 0);
});

test('別の まとめ に変わると前の まとめ は自動で閉じる', () => {
  const h = createHistory(base());
  h.apply((d) => { d.n = 1; }, { まとめ: 'a' });
  h.apply((d) => { d.n = 2; }, { まとめ: 'a' });
  h.apply((d) => { d.字 = 'q'; }, { まとめ: 'b' });
  assert.equal(h.counts().戻せる, 2);
});

test('まとめの途中で戻すと、途中までを 1 回として戻す', () => {
  const h = createHistory(base());
  h.apply((d) => { d.n = 1; }, { まとめ: 'a' });
  h.apply((d) => { d.n = 2; }, { まとめ: 'a' });
  h.undo();
  assert.equal(h.get().n, 0);
  h.redo();
  assert.equal(h.get().n, 2);
});

test('引いて元の場所に戻した(結局変わらない)まとめは積まない', () => {
  const h = createHistory(base());
  h.apply((d) => { d.n = 5; }, { まとめ: 'm' });
  h.apply((d) => { d.n = 0; }, { まとめ: 'm' });
  h.close();
  assert.equal(h.canUndo(), false);
});

test('変わらない命令は積まない', () => {
  const h = createHistory(base());
  assert.equal(h.apply(() => {}), false);
  assert.equal(h.canUndo(), false);
  assert.equal(h.version(), 0);
});

test('戻した後に新しい変更をすると、やり直しの列を捨てる', () => {
  const h = createHistory(base());
  h.apply(inc); h.apply(inc); h.apply(inc);
  h.undo(); h.undo();
  assert.equal(h.canRedo(), true);
  h.apply((d) => { d.字 = 'new'; });
  assert.equal(h.canRedo(), false);
  assert.equal(h.redo(), false);
  assert.equal(h.get().n, 1);
});

test('渡した状態・取り出した状態を外から書きかえても、履歴は壊れない', () => {
  const first = base();
  const h = createHistory(first);
  first.n = 999; first.木.a.push(9); // 渡した元を書きかえる
  h.apply(inc);
  const got = h.get();
  got.n = -1; got.木.a.length = 0; // 取り出した物を書きかえる
  assert.equal(h.get().n, 1);
  h.undo();
  assert.equal(J(h.get()), J(base()));
  h.redo();
  assert.equal(J(h.get()), J({ ...base(), n: 1 }));
});

test('命令が新しい形を return してもよい。命令が投げたら何も変わらない', () => {
  const h = createHistory(base());
  h.apply((d) => ({ ...d, n: 7 }));
  assert.equal(h.get().n, 7);
  assert.throws(() => h.apply((d) => { d.n = 100; throw new Error('x'); }));
  assert.equal(h.get().n, 7);
  assert.equal(h.counts().戻せる, 1);
});

test('replace で履歴が空になる', () => {
  const h = createHistory(base());
  h.apply(inc);
  h.replace({ 名前: 'y' });
  assert.deepEqual(h.get(), { 名前: 'y' });
  assert.deepEqual(h.counts(), { 戻せる: 0, やり直せる: 0 });
});

test('変わった事を知らせる(版が 1 ずつ増え、戻せる数が付く)・解除できる', () => {
  const h = createHistory(base());
  const seen = [];
  const off = h.subscribe((i) => seen.push(i));
  h.apply(inc); h.undo(); h.redo();
  assert.deepEqual(seen.map((s) => s.種類), ['apply', 'undo', 'redo']);
  assert.deepEqual(seen.map((s) => s.版), [1, 2, 3]);
  assert.equal(seen[0].戻せる, 1);
  assert.equal(seen[1].やり直せる, 1);
  off();
  h.apply(inc);
  assert.equal(seen.length, 3);
});

test('受け手が投げても履歴は止まらない', () => {
  const h = createHistory(base(), { onChange: () => { throw new Error('x'); } });
  h.apply(inc);
  assert.equal(h.get().n, 1);
});

test('上限を変えられる(limit=3)', () => {
  const h = createHistory(base(), { limit: 3 });
  for (let i = 0; i < 5; i++) h.apply(inc);
  assert.equal(h.counts().戻せる, 3);
});

test('Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z / Cmd+Z', () => {
  assert.equal(keyAction({ ctrlKey: true, key: 'z' }), 'undo');
  assert.equal(keyAction({ ctrlKey: true, key: 'Z', shiftKey: true }), 'redo');
  assert.equal(keyAction({ ctrlKey: true, key: 'y' }), 'redo');
  assert.equal(keyAction({ metaKey: true, key: 'z' }), 'undo');
  assert.equal(keyAction({ key: 'z' }), null);
  assert.equal(keyAction({ ctrlKey: true, altKey: true, key: 'z' }), null);
  assert.equal(keyAction({ ctrlKey: true, key: 'x' }), null);
  assert.equal(keyAction(null), null);
});

// 続き(F4): 自動の直しは、新しい「戻す」の段を積まず、直前の段に含める
test('続き: 足す → 続き → 戻す 1 回で両方戻る・やり直す 1 回で両方戻る', () => {
  const first = base();
  const h = createHistory(first);
  h.apply(inc);
  assert.equal(h.apply((d) => { d.n += 10; }, { 続き: true }), true);
  assert.equal(h.get().n, 11);
  assert.equal(h.counts().戻せる, 1);
  assert.equal(h.undo(), true);
  assert.equal(J(h.get()), J(first));
  assert.equal(h.redo(), true);
  assert.equal(h.get().n, 11);
  assert.equal(h.undo(), true);
  assert.equal(h.undo(), false);
});

test('続き: 積んだ段が 1 つも無い時は、ふつうに積む', () => {
  const h = createHistory(base());
  assert.equal(h.apply(inc, { 続き: true }), true);
  assert.equal(h.counts().戻せる, 1);
  assert.equal(h.undo(), true);
  assert.equal(h.get().n, 0);
});

test('続き: まとめの途中の続きは、まとめを壊さない(閉じない・同じまとめは 1 回のまま)', () => {
  const h = createHistory(base());
  h.apply(inc, { まとめ: 'move:e5' });
  h.apply((d) => { d.字 = 'x'; }, { 続き: true });
  h.apply(inc, { まとめ: 'move:e5' });
  h.close();
  assert.equal(h.counts().戻せる, 1);
  assert.equal(h.get().n, 2);
  h.undo();
  assert.equal(h.get().n, 0);
  assert.equal(h.get().字, '');
});

test('続き: 変わらない続きは false で何も積まない・やり直しの列は捨てる', () => {
  const h = createHistory(base());
  h.apply(inc);
  assert.equal(h.apply(() => {}, { 続き: true }), false);
  h.apply(inc);
  h.undo();
  assert.equal(h.canRedo(), true);
  h.apply(inc, { 続き: true });
  assert.equal(h.canRedo(), false);
});

test('N6: 続き(amend)と上限: 上限いっぱいの時に続きを入れても、段の数は増えない・戻す 1 回で両方戻る', () => {
  const h = createHistory({ n: 0, h: 0 }, { limit: 3 });
  for (let i = 1; i <= 3; i++) h.apply((d) => { d.n = i; });
  assert.equal(h.counts().戻せる, 3);
  assert.equal(h.apply((d) => { d.h = 99; }, { 続き: true }), true);
  assert.equal(h.counts().戻せる, 3, '続きは段を足さない(上限を押し出さない)');
  assert.deepEqual(h.get(), { n: 3, h: 99 });
  assert.equal(h.undo(), true);
  assert.deepEqual(h.get(), { n: 2, h: 0 }, '戻す 1 回で、人の変更も続きの直しも戻る');
  assert.equal(h.counts().戻せる, 2);
  assert.equal(h.counts().やり直せる, 1);
});
