// 区切り B のコード点検 中 9: v4 の「気をつける事」(public/v4/checks.js)の計算の所を、画面なしで試す。
// 今の tests/checks-ui.test.mjs のうち v4 に当たる決まりを写した:
//   写した: 場所から行き先(ページと物)を探す・大見出しの無いページはページだけを指す・一覧を押すとページを移して物を選ぶだけ・
//           続けて変わっても 1 回(まとめる)・壊れたサイトでも投げない・件数と行の対応(数も文も shared/checks.mjs と同じ)
//   写さなかった: 測りが失敗しても止まらない・古い測りを捨てる(v4 には「測り」の経路が無い。色の読みやすさ等は shared/checks.mjs の中で数える)
//                 書き出し後のフォルダの道(v4 は output.js の帯の仕事。tests/v4-polish-browser.mjs が見る)
//                 0 件の時の文「気をつける事はありません」(v4 は 0 件なら丸い数を出さない=画面の確かめ。tests/v4-polish-browser.mjs・v4-pages-checks-browser.mjs)
//                 画面のコードに innerHTML 等が無い(tests/v4-words.test.mjs・守りの確かめが v4 全体を見る)
// 実行: node --test tests/v4-checks.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { newSite } from '../public/shared/model.mjs';
import { 気をつける事, まとめる, 種類名 } from '../public/shared/checks.mjs';
import { resolveItems, computeItems, summarizeItems, coalesce, goToItem } from '../public/v4/checks.js';

const text = (id, 字, extra = {}) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 'p', ...extra } });
const img = (id, 説明) => ({ id, 種類: 'image', 中身: { 絵: 'a1', 説明 } });
const box = (id, 子) => ({ id, 種類: 'box', 中身: {}, 子 });
function siteOf(...kids) {
  const s = newSite('見本', { id: 'abcdefghijkl' });
  s.ページ[0].中身 = box('root', [text('h', '見出し', { 見出しの段: 'h1' }), ...kids]);
  return s;
}

test('v4 気をつける事-1: 場所から、ページと物を探せる(行き先)。無い場所は行き先なし', () => {
  const s = siteOf(img('i1', ''));
  const items = computeItems(s);
  const pic = items.find((x) => x.種類 === 種類名.説明なし);
  assert.equal(pic.elId, 'i1');
  assert.equal(pic.pageId, s.ページ[0].id);
  const none = resolveItems(s, [{ 場所: 'ページ「無い」/zzz', 種類: 'x', 文: 'y' }]);
  assert.equal(none[0].pageId, null);
  assert.equal(none[0].elId, null);
});

test('v4 気をつける事-2: 大見出しの無いページは、ページだけを指す', () => {
  const s = newSite('x', { id: 'abcdefghijkl' });
  const it = computeItems(s)[0];
  assert.equal(it.種類, 種類名.大見出しなし);
  assert.equal(it.elId, null);
  assert.equal(it.pageId, s.ページ[0].id);
});

test('v4 気をつける事-3: 件数と行の対応(行の数 = 見つかった数 = 種類ごとの件数の合計・文は shared と同じ)', () => {
  const s = siteOf(img('i1', ''), img('i2', ''), text('t1', '朝は早く、昼は静かで、夜は賑やかで、とても楽しい店です'));
  const found = 気をつける事(s);
  const items = computeItems(s);
  assert.ok(found.length >= 2);
  assert.equal(items.length, found.length);
  assert.deepEqual(items.map((x) => x.文), found.map((x) => x.文));
  const sum = summarizeItems(items);
  assert.equal(sum.reduce((n, g) => n + g.件数, 0), items.length);
  assert.deepEqual(sum, まとめる(items));
  const pics = sum.find((g) => g.種類 === 種類名.説明なし);
  assert.equal(pics.件数, 2);
  // 絵に説明を入れる → 件数が減る
  const fixed = siteOf(img('i1', '犬の写真'), img('i2', '猫の写真'));
  assert.equal(computeItems(fixed).filter((x) => x.種類 === 種類名.説明なし).length, 0);
});

test('v4 気をつける事-4: 同じ名前のページが続いても、ページごとに行き先が当たる', () => {
  const s = newSite('x', { id: 'abcdefghijkl' });
  s.ページ.push({ id: 'p2', ファイル名: 'two', 名前: s.ページ[0].名前, 中身: box('e90', [text('t', 'あ')]) });
  const items = computeItems(s).filter((x) => x.種類 === 種類名.大見出しなし);
  assert.deepEqual(items.map((x) => x.pageId).sort(), [s.ページ[0].id, 'p2'].sort());
});

test('v4 気をつける事-5: 一覧を押すと、ページを移して物を選ぶだけ(サイトを直さない)', () => {
  const s = siteOf(img('i1', ''));
  s.ページ.push({ id: 'p2', ファイル名: 'menu', 名前: 'お品書き', 中身: box('e90', [img('i9', '')]) });
  const before = JSON.stringify(s);
  const calls = [];
  let page = s.ページ[0].id;
  const studio = { page: () => page, selectPage: (id) => { calls.push(['page', id]); page = id; }, select: (id) => calls.push(['select', id]), change: () => { calls.push(['change']); } };
  const items = computeItems(s);
  goToItem(studio, items.find((x) => x.elId === 'i9'));
  assert.deepEqual(calls, [['page', 'p2'], ['select', 'i9']]);
  goToItem(studio, items.find((x) => x.elId === 'i1'));
  assert.deepEqual(calls.slice(2), [['page', s.ページ[0].id], ['select', 'i1']]);
  goToItem(studio, items.find((x) => x.elId === 'i1')); // 同じページなら、ページは移さない
  assert.deepEqual(calls.slice(4), [['select', 'i1']]);
  assert.ok(!calls.some((c) => c[0] === 'change'));
  assert.equal(JSON.stringify(s), before);
});

test('v4 気をつける事-6: 続けて変わっても 1 回にまとまる(同じ tick の中の呼びは 1 回・次の tick でまた呼べる)', async () => {
  let n = 0;
  const schedule = coalesce(() => { n += 1; });
  schedule(); schedule(); schedule();
  assert.equal(n, 0, 'すぐには計算しない');
  await Promise.resolve();
  assert.equal(n, 1);
  schedule();
  await Promise.resolve();
  assert.equal(n, 2);
});

test('v4 気をつける事-7: 壊れたサイトでも投げない', () => {
  assert.deepEqual(computeItems(null), []);
  assert.deepEqual(computeItems(undefined), []);
  assert.doesNotThrow(() => computeItems({ ページ: 5 }));
  assert.doesNotThrow(() => computeItems({ ページ: [null, 3, { 中身: 7 }] }));
  assert.deepEqual(computeItems({ ページ: 5 }), []);
  assert.deepEqual(resolveItems(null, []), []);
  assert.deepEqual(summarizeItems(null), []);
  assert.doesNotThrow(() => summarizeItems([{ 種類: 1 }, null]));
  assert.deepEqual(resolveItems({ ページ: [{ id: 'p', 名前: 'a', 中身: { id: 'r', 子: 'x' } }] }, [{ 場所: 5, 種類: 'k', 文: 'b' }]).length, 1);
});
