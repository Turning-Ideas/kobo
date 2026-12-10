// 区切り B のコード点検 中 8(画面なしの所): 窓から来た字を断る決まり(public/v4/text-edit.js の textProblem)。
// 窓の側(canvas-agent.js)は上限で先に切り、canvas.js は上限を超えた手紙を捨てる。ここは親の側の二重の壁。本物の Chrome の流れは tests/v4-text-edit-browser.mjs。
// 実行: node --test tests/v4-text-edit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS } from '../public/shared/model.mjs';
import { textProblem } from '../public/v4/text-edit.js';

test('v4 字を断る決まり: 上限ちょうどは通り、上限+1・字でない物・制御文字は断る(改行は通す)', () => {
  const max = LIMITS['字数'];
  assert.equal(textProblem('あ'.repeat(max)), false);
  assert.equal(textProblem('あ'.repeat(max + 1)), true);
  assert.equal(textProblem(''), false);
  assert.equal(textProblem('一行目\n二行目'), false);
  assert.equal(textProblem('あ\u0000い'), true);
  assert.equal(textProblem('あ\u007Fい'), true);
  for (const bad of [null, undefined, 5, {}, ['a']]) assert.equal(textProblem(bad), true);
});
