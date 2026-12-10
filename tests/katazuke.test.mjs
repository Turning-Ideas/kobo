// 試験の後片づけ(tests/_片づけ.mjs)の、共有の置き場の中だけで動く枝の試験。
// 作り手の PC では置き場の印が無いのでこの枝は動かない。そこで、出力/_tmp の下に「にせの置き場の根」を作り、その根で試す。
// 見る事: 出力/_tmp の下の 1 つだけ消す・外は断る・workDir が根と違えば断る・数の上限・道の途中のリンクを断る。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, makeRepoClean, safeCleanTmp } from './_片づけ.mjs';

const FAKE = path.join(ROOT, '出力', '_tmp', `katazuke-${process.pid}-${Date.now()}`);
const TMP = path.join(FAKE, '出力', '_tmp');
const clean = makeRepoClean(FAKE);
const mk = (rel, files = 1) => { const d = path.join(TMP, rel); fs.mkdirSync(d, { recursive: true }); for (let i = 0; i < files; i++) fs.writeFileSync(path.join(d, `f${i}.txt`), 'x'); return d; };

test.before(() => { fs.mkdirSync(TMP, { recursive: true }); fs.writeFileSync(path.join(FAKE, 'keep.txt'), 'keep'); });
test.after(() => {
  // 試験が作ったリンクだけを先に外す(リンクの先は消さない)。そのあと、にせの根を守りの部品で片づける
  const link = path.join(TMP, 'link');
  try { if (fs.lstatSync(link).isSymbolicLink()) fs.unlinkSync(link); } catch {}
  safeCleanTmp(FAKE, { workDir: ROOT });
});

test('KZ-1 出力/_tmp の下の 1 つだけを消す', () => {
  const d = mk('one', 2);
  const other = mk('other', 1);
  assert.deepEqual(clean(d, { workDir: FAKE }), { removed: 1 });
  assert.equal(fs.existsSync(d), false);
  assert.equal(fs.existsSync(other), true);
  assert.equal(fs.existsSync(path.join(FAKE, 'keep.txt')), true);
});

test('KZ-2 出力/_tmp そのもの・外・根は断る', () => {
  assert.throws(() => clean(TMP, { workDir: FAKE }), /出力\/_tmp の下だけ/);
  assert.throws(() => clean(FAKE, { workDir: FAKE }), /出力\/_tmp の下だけ/);
  assert.throws(() => clean(path.join(TMP, '..', '..', 'keep.txt'), { workDir: FAKE }), /出力\/_tmp の下だけ/);
  assert.equal(fs.existsSync(path.join(FAKE, 'keep.txt')), true);
});

test('KZ-3 workDir が置き場の根と違えば断る', () => {
  const d = mk('wd', 1);
  assert.throws(() => clean(d, { workDir: ROOT }), /workDir/);
  assert.equal(fs.existsSync(d), true);
});

test('KZ-4 中の数が上限より多いと消さない・無い物は 0', () => {
  const d = mk('many', 5);
  assert.throws(() => clean(d, { workDir: FAKE, maxEntries: 3 }), /上限/);
  assert.equal(fs.existsSync(d), true);
  assert.deepEqual(clean(d, { workDir: FAKE, maxEntries: 10 }), { removed: 1 });
  assert.deepEqual(clean(path.join(TMP, 'nai'), { workDir: FAKE }), { removed: 0 });
});

test('KZ-5 道の途中がリンク(ジャンクション)なら消さない', () => {
  const outside = path.join(FAKE, 'outside');
  fs.mkdirSync(outside, { recursive: true });
  fs.writeFileSync(path.join(outside, 'precious.txt'), 'p');
  const link = path.join(TMP, 'link');
  try { fs.symlinkSync(outside, link, 'junction'); } catch { return; } // リンクを作れない PC では見ない
  assert.throws(() => clean(path.join(link, 'precious.txt'), { workDir: FAKE }), /リンク|外/);
  assert.throws(() => clean(link, { workDir: FAKE }), /リンク|外/);
  assert.equal(fs.existsSync(path.join(outside, 'precious.txt')), true);
});
