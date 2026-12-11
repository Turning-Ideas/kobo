// AI チャット欄 A6(入れる・戻す・カードの状態)の試験。history.js と model.mjs の checkSite を使う studio のまね。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHistory } from '../public/history.js';
import { checkSite } from '../public/shared/model.mjs';
import { applyFix, applyAll, stateOf, fixFits, contrast } from '../public/net/ai-apply.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// 固定の写しを読む(本物の public/templates/ は AI の大きい直しで字の大きさや色が変わる。ミスの記録 B-9)
const cafe = () => JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/templates/cafe/site.json'), 'utf8'));

// app.js の studio.change と同じ作り(checkSite を通らない形は積まない・投げたら何も積まない)
function makeStudio(site, { readOnly = false } = {}) {
  const H = createHistory(site);
  const studio = {
    readOnly,
    site: { read: () => H.get() },
    change(fn) {
      const before = H.get();
      let refused = null;
      let changed = false;
      try {
        changed = H.apply((d) => { const r = fn(d); const next = r === undefined ? d : r; const c = checkSite(next); if (!c.ok) { refused = c.errors; return before; } return next; });
      } catch { return { ok: false, changed: false, errors: [] }; }
      return { ok: refused === null, changed, errors: refused || [] };
    },
    undo: () => H.undo(),
    redo: () => H.redo(),
    H,
  };
  return studio;
}
const fx = (op, target, value) => ({ op, target, value, what: 'w', why: 'y' });
const P = (s) => s.site.read().ページ[0].id;
// cafe の最初のページの、字の大きさを持つ text を 1 つ探す
function firstText(site) {
  let hit = null;
  const walk = (el) => { if (!hit && el.種類 === 'text') hit = el; (el.子 || []).forEach(walk); };
  walk(site.ページ[0].中身);
  return hit;
}

test('A6-1 バグ②: 同じ直しが 2 枚 → A を入れると B も「入れました」・戻す 1 回で両方まだに戻る・やり直すで両方', () => {
  const s = makeStudio(cafe());
  const t = firstText(s.site.read());
  const A = fx('fontSize', t.id, '19');
  const B = fx('fontSize', t.id, '19');
  assert.equal(stateOf(s.site.read(), P(s), A), 'pending');
  const before = s.H.counts().戻せる;
  assert.equal(applyFix(s, P(s), A).ok, true);
  assert.equal(s.H.counts().戻せる, before + 1);
  assert.equal(stateOf(s.site.read(), P(s), A), 'in');
  assert.equal(stateOf(s.site.read(), P(s), B), 'in');
  s.undo();
  assert.equal(stateOf(s.site.read(), P(s), A), 'pending');
  assert.equal(stateOf(s.site.read(), P(s), B), 'pending');
  s.redo();
  assert.equal(stateOf(s.site.read(), P(s), B), 'in');
});
test('A6-2 型ごとに入れて戻すと元と 1 字も違わない', () => {
  const site = cafe();
  const t = firstText(site);
  for (const f of [fx('fontSize', t.id, '30'), fx('fontWeight', t.id, '300'), fx('lineHeight', t.id, '200'), fx('textColor', t.id, '#000000'), fx('headingLevel', t.id, 'h3'), fx('replaceText', t.id, '新しい文')]) {
    const s = makeStudio(site);
    const orig = JSON.stringify(s.site.read());
    const r = applyFix(s, P(s), f);
    assert.equal(r.ok, true, f.op);
    assert.notEqual(JSON.stringify(s.site.read()), orig, f.op);
    s.undo();
    assert.equal(JSON.stringify(s.site.read()), orig, f.op);
  }
});
test('A6-3 move: 入れると「入れました」・自分の中へは入れない', () => {
  const s = makeStudio(cafe());
  const root = s.site.read().ページ[0].中身;
  const last = root.子[root.子.length - 1];
  const f = fx('move', last.id, `${root.id}:0`);
  assert.equal(stateOf(s.site.read(), P(s), f), 'pending');
  assert.equal(applyFix(s, P(s), f).ok, true);
  assert.equal(s.site.read().ページ[0].中身.子[0].id, last.id);
  assert.equal(stateOf(s.site.read(), P(s), f), 'in');
  const inner = root.子[0];
  assert.equal(fixFits(s.site.read(), P(s), fx('move', root.子[1].id, `${root.子[1].id}:0`)), false);
  assert.ok(inner);
});
test('A6-4 当たる物が無い時は gone・見るだけの時は入れない', () => {
  const s = makeStudio(cafe());
  assert.equal(stateOf(s.site.read(), P(s), fx('fontSize', 'e99999', '20')), 'gone');
  const ro = makeStudio(cafe(), { readOnly: true });
  const t = firstText(ro.site.read());
  assert.equal(applyFix(ro, P(ro), fx('fontSize', t.id, '20')).ok, false);
});
test('A6-5 色の差が 4.5:1 より小さい案は入れない', () => {
  const s = makeStudio(cafe());
  const t = firstText(s.site.read());
  assert.ok(contrast('#000000', '#ffffff') > 20);
  assert.equal(fixFits(s.site.read(), P(s), fx('textColor', t.id, '#eadfcc')), false);
  assert.equal(applyFix(s, P(s), fx('textColor', t.id, '#f0f0f0')).ok, false);
});
test('A6-6 全部入れる: 戻す 1 段で全部入り、1 回で全部戻る・文の差しかえは入れない', () => {
  const s = makeStudio(cafe());
  const t = firstText(s.site.read());
  const list = [fx('fontSize', t.id, '21'), fx('lineHeight', t.id, '190'), fx('replaceText', t.id, '差しかえ')];
  const orig = JSON.stringify(s.site.read());
  const before = s.H.counts().戻せる;
  assert.equal(applyAll(s, P(s), list).ok, true);
  assert.equal(s.H.counts().戻せる, before + 1);
  assert.equal(stateOf(s.site.read(), P(s), list[0]), 'in');
  assert.equal(stateOf(s.site.read(), P(s), list[1]), 'in');
  assert.equal(stateOf(s.site.read(), P(s), list[2]), 'pending');
  s.undo();
  assert.equal(JSON.stringify(s.site.read()), orig);
});
test('A6-7 全部入れる: もう入っている物は数えない・無ければ none', () => {
  const s = makeStudio(cafe());
  const t = firstText(s.site.read());
  const f = fx('fontSize', t.id, '22');
  applyFix(s, P(s), f);
  assert.equal(applyAll(s, P(s), [f]).reason, 'none');
});
test('A6-8 checkSite を通らない形は入れない(字数の上限を超える差しかえ)', () => {
  const s = makeStudio(cafe());
  const t = firstText(s.site.read());
  const r = applyFix(s, P(s), fx('replaceText', t.id, 'あ'.repeat(2500)));
  assert.equal(r.ok, false);
});
