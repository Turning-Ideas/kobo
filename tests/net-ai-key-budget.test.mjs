// AI チャット欄 A1(鍵)・A2(月の目安)の試験。本物の鍵は使わない(にせの鍵は sk-ant-api99-test- で始まる)。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkKeyShape, saveKey, loadKey, hasKey, hide, KEY_STORE_NAME } from '../public/net/ai-key.mjs';
import * as keyMod from '../public/net/ai-key.mjs';
import { PRICES, monthKey, costOf, maxCostOf, canSend, add, readSpent, UNIT_PER_DOLLAR, MONTHLY_LIMIT, USAGE_STORE_NAME } from '../public/net/ai-budget.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FAKE = 'sk-ant-api99-test-' + 'a'.repeat(40);
function store() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}

test('A1-1 形: 正しい鍵は通り、前後の空白は取る', () => {
  assert.deepEqual(checkKeyShape(`  ${FAKE}\n`), { ok: true, key: FAKE });
});
test('A1-10 個人の鍵(sk-ant-usr で始まる)も通る(ミスの記録 A-10)', () => {
  const usr = 'sk-ant-usr99-test-' + 'a'.repeat(40);
  assert.deepEqual(checkKeyShape(usr), { ok: true, key: usr });
  assert.equal(checkKeyShape('sk-ant-usr99-x').why, 'short');
  assert.equal(hide(`x ${usr} y`), 'x [key] y');
});
test('A1-2 形: 短すぎ・長すぎ・違う頭・管理用の鍵は断る', () => {
  for (const bad of ['sk-ant-api99-x', 'sk-ant-api' + 'a'.repeat(300), 'abc' + FAKE,'sk-ant-admin01-' + 'a'.repeat(40), 'sk-ant-' + 'a'.repeat(40), 12345, null]) {
    assert.equal(checkKeyShape(bad).ok, false, String(bad).slice(0, 20));
  }
});
test('A1-8 写した時に混ざる物は取る(途中の改行・空白・全角の空白・見えない字・全角の英数字)(ミスの記録 A-9)', () => {
  const wide = FAKE.replace(/[a-z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xFEE0));
  for (const t of [FAKE.slice(0, 30) + '\n' + FAKE.slice(30), FAKE.slice(0, 20) + ' ' + FAKE.slice(20), '\u3000' + FAKE + '\u200B', '\uFEFF' + FAKE.slice(0, 10) + '\r\n' + FAKE.slice(10), wide]) {
    assert.deepEqual(checkKeyShape(t), { ok: true, key: FAKE });
  }
});
test('A1-9 形が違う時は、どこが違うかを返す(鍵の字は返さない)(ミスの記録 A-9)', () => {
  const cases = [
    ['sk-ant-api03-abcd\u2026wxyz' + 'a'.repeat(40), 'masked'],
    ['sk-ant-api03-abcd...wxyz' + 'a'.repeat(40), 'masked'],
    ['sk-ant-api03-\u2022\u2022\u2022\u2022' + 'a'.repeat(40), 'masked'],
    ['sk-ant-admin01-' + 'a'.repeat(40), 'prefix'],
    ['sk-ant-oat01-' + 'a'.repeat(40), 'prefix'],
    ['', 'short'],
    ['sk-ant-api99-x', 'short'],
    ['sk-ant-api' + 'a'.repeat(300), 'long'],
    [FAKE + '!', 'chars'],
  ];
  for (const [t, why] of cases) {
    const r = checkKeyShape(t);
    assert.equal(r.ok, false, why);
    assert.equal(r.why, why, String(t).slice(0, 16));
    assert.deepEqual(Object.keys(r).sort(), ['ok', 'reason', 'why']);
  }
});
test('A1-3 保存して読み直すと同じ・上書きできる', () => {
  const s = store();
  assert.equal(hasKey(s), false);
  assert.deepEqual(saveKey(FAKE, s), { ok: true });
  assert.equal(loadKey(s), FAKE);
  const other = FAKE.replace(/a+$/, 'b'.repeat(40));
  saveKey(other, s);
  assert.equal(loadKey(s), other);
  assert.equal(s.m.get(KEY_STORE_NAME), other);
});
test('A1-4 形が違えば保存しない', () => {
  const s = store();
  assert.deepEqual(saveKey('sk-ant-api-short', s), { ok: false, reason: 'shape', why: 'short' });
  assert.equal(s.m.size, 0);
});
test('A1-5 入れ物が使えない時は投げずに storage', () => {
  const broken = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  assert.deepEqual(saveKey(FAKE, broken), { ok: false, reason: 'storage' });
  assert.deepEqual(saveKey(FAKE, null), { ok: false, reason: 'storage' });
  assert.equal(loadKey(broken), null);
});
test('A1-6 hide は鍵の形を伏せる', () => {
  assert.equal(hide(`x ${FAKE} y sk-ant-admin01-zz`), 'x [key] y [key]');
});
test('A1-7 消す関数は無い・鍵を返すのは loadKey だけ', () => {
  assert.deepEqual(Object.keys(keyMod).sort(), ['KEY_STORE_NAME', 'checkKeyShape', 'hasKey', 'hide', 'loadKey', 'saveKey']);
  const src = readFileSync(join(ROOT, 'public/net/ai-key.mjs'), 'utf8');
  assert.ok(!/removeItem|clear\(|console\./.test(src));
});

test('A2-1 値段の表(Sonnet 5.5。1000 万分の 1 ドル/token)', () => {
  assert.deepEqual(PRICES, { input: 20, output: 100, cacheWrite: 25, cacheRead: 1 });
  assert.equal(UNIT_PER_DOLLAR, 10000000);
  assert.equal(MONTHLY_LIMIT, 50 * UNIT_PER_DOLLAR);
});
test('A2-2 costOf の足し算(手で数えた 3 例)', () => {
  // 入力 1000・出力 500 = 1000*2/1e6 + 500*10/1e6 = 0.007 ドル = 70000
  assert.equal(costOf({ input_tokens: 1000, output_tokens: 500 }), 70000);
  // 書きこみ 3000・読み 0 = 3000*2.5/1e6 = 0.0075 = 75000
  assert.equal(costOf({ cache_creation_input_tokens: 3000 }), 75000);
  // 読み 3000 + 入力 200 + 出力 1200 = 0.0003+0.0004+0.012 = 0.0127 = 127000
  assert.equal(costOf({ cache_read_input_tokens: 3000, input_tokens: 200, output_tokens: 1200 }), 127000);
  assert.equal(costOf({ input_tokens: -5, output_tokens: 1.5 }), 0);
  assert.equal(costOf(null), 0);
});
test('A2-3 日本時間の月の境目', () => {
  assert.equal(monthKey(Date.UTC(2026, 11, 31, 14, 59, 59)), '2026-12');
  assert.equal(monthKey(Date.UTC(2026, 11, 31, 15, 0, 0)), '2027-01');
});
test('A2-4 49.97 ドルでは送れず、ちょうど 50 ドルまでは送れる', () => {
  const s = store();
  const now = Date.UTC(2026, 11, 10);
  s.setItem(USAGE_STORE_NAME, JSON.stringify({ v: 1, month: '2026-12', spent: 4997 * 100000 }));
  assert.equal(canSend({ now, chars: 1000, store: s }), false);
  const max = maxCostOf({ chars: 1000 });
  s.setItem(USAGE_STORE_NAME, JSON.stringify({ v: 1, month: '2026-12', spent: MONTHLY_LIMIT - max }));
  assert.equal(canSend({ now, chars: 1000, store: s }), true);
  s.setItem(USAGE_STORE_NAME, JSON.stringify({ v: 1, month: '2026-12', spent: MONTHLY_LIMIT - max + 1 }));
  assert.equal(canSend({ now, chars: 1000, store: s }), false);
});
test('A2-5 最大の額の見込みは 20,000 字で 0.15 ドル以下', () => {
  assert.ok(maxCostOf({ chars: 20000 }) <= 0.15 * UNIT_PER_DOLLAR);
});
test('A2-6 足すと残り、月が変わると 0 から', () => {
  const s = store();
  const dec = Date.UTC(2026, 11, 10);
  add({ now: dec, usage: { input_tokens: 1000, output_tokens: 500 }, store: s });
  add({ now: dec, usage: { input_tokens: 1000, output_tokens: 500 }, store: s });
  assert.equal(readSpent({ now: dec, store: s }), 140000);
  assert.equal(readSpent({ now: Date.UTC(2027, 0, 5), store: s }), 0);
});
test('A2-7 こわれた保存の字は、その月を数え直す(ずっと止まらない)', () => {
  const s = store();
  for (const bad of ['{', 'null', '{"v":1,"month":"2026-12","spent":-1}', '{"v":2,"month":"2026-12","spent":5}', '{"v":1,"month":"2026-12","spent":"9"}']) {
    s.setItem(USAGE_STORE_NAME, bad);
    assert.equal(readSpent({ now: Date.UTC(2026, 11, 10), store: s }), 0, bad);
    assert.equal(canSend({ now: Date.UTC(2026, 11, 10), chars: 10, store: s }), true);
  }
});
test('A2-8 値段の数は ai-budget.mjs の表だけ(ほかの net/ai-* に書かない)', () => {
  for (const f of readdirSync(join(ROOT, 'public/net')).filter((n) => /^ai-.*\.(m?js)$/.test(n) && n !== 'ai-budget.mjs')) {
    const src = readFileSync(join(ROOT, 'public/net', f), 'utf8');
    assert.ok(!/cacheWrite|cacheRead|PRICES/.test(src), f);
  }
});
