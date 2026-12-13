// 第 4 版 11 章 飛び先(名前を付けた物へのリンク)と、まとめ・保存した部品の形の試験
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newSite, newPage, checkSite, checkLink, ANCHOR } from '../public/shared/model.mjs';
import { renderPage } from '../public/shared/render.mjs';
import { 気をつける事 } from '../public/shared/checks.mjs';
import { groupPick, groupUp } from '../public/v4/workspace-core.mjs';
import { resolvePick, marqueePick, buildIndex } from '../public/v4/overlay.js';
import { setComponents, applyAdd, dropDupAnchors, cloneWithIds } from '../public/v4/add-panel.js';
import { planGroupMany } from '../public/v4/keys.js';

const T = (id, 字, extra = {}) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 'p' }, ...extra });
const B = (id, 字, link) => ({ id, 種類: 'button', 中身: { 字, ...(link ? { リンク: link } : {}) } });
function site2() {
  const s = newSite('飛び先', { id: 'abc123def456', now: '2026-12-13T00:00:00.000Z' });
  s.ページ.push(newPage(s));
  s.ページ[1].ファイル名 = 'about';
  s.ページ[0].中身 = { id: 'e1', 種類: 'box', 中身: {}, 子: [
    B('e2', 'GO', { 箱: 'e3' }),
    T('e3', 'HERE', { 飛び先: 'menu' }),
    B('e4', 'FAR', { 箱: 'e9' }),
    B('e5', 'OUT', { 外: 'https://example.com/', 新しいタブ: true }),
  ] };
  s.ページ[1].中身 = { id: 'e8', 種類: 'box', 中身: {}, 子: [T('e9', 'THERE', { 飛び先: 'access' })] };
  return s;
}

test('AN-1 飛び先の名前の決まり: 頭が英字・英数字と-_・32 字まで。同じ木の中で重ならない', () => {
  assert.ok(ANCHOR.test('menu') && ANCHOR.test('a-b_9') && !ANCHOR.test('9a') && !ANCHOR.test('a b') && !ANCHOR.test('あ') && !ANCHOR.test('a'.repeat(33)));
  const s = site2();
  assert.equal(checkSite(s).ok, true, JSON.stringify(checkSite(s).errors));
  s.ページ[0].中身.子[0].飛び先 = 'menu';
  assert.equal(checkSite(s).ok, false, '同じページで 2 つ目の menu は断る');
  s.ページ[0].中身.子[0].飛び先 = 'access'; // 別のページの名前と同じなのは、よい
  assert.equal(checkSite(s).ok, true);
});

test('AN-2 書き出し: 名前が HTML の id・同じページは #名前・別のページは ファイル.html#名前・新しいタブは target=_blank と noopener', () => {
  const s = site2();
  const { html, 知らせ } = renderPage(s, s.ページ[0].id);
  assert.match(html, /<p class="e3 txt" id="menu">HERE<\/p>/);
  assert.match(html, /<a class="e2 btn" href="#menu">GO<\/a>/);
  assert.match(html, /<a class="e4 btn" href="about\.html#access">FAR<\/a>/);
  assert.match(html, /<a class="e5 btn" href="https:\/\/example\.com\/" rel="noopener noreferrer" target="_blank">OUT<\/a>/);
  assert.deepEqual(知らせ.filter((w) => w.コード === 'リンク切れ'), []);
  const other = renderPage(s, s.ページ[1].id).html;
  assert.match(other, /<p class="e9 txt" id="access">THERE<\/p>/);
});

test('AN-3 名前を変えると、リンクは新しい名前についていく(リンクは物の id を指す)', () => {
  const s = site2();
  s.ページ[0].中身.子[1].飛び先 = 'food';
  const { html } = renderPage(s, s.ページ[0].id);
  assert.match(html, /href="#food"/);
  assert.doesNotMatch(html, /#menu/);
});

test('AN-4 行き先を消す・名前を外すと、ボタンに「行き先が無いリンク」の知らせ(書き出しは a にしない)', () => {
  const s = site2();
  delete s.ページ[0].中身.子[1].飛び先;
  const r = renderPage(s, s.ページ[0].id);
  assert.ok(r.知らせ.some((w) => w.コード === 'リンク切れ'));
  assert.match(r.html, /<button type="button" class="e2 btn">GO<\/button>/);
  assert.ok(気をつける事(s).some((x) => x.種類 === '行き先が無いリンク'));
  const s2 = site2();
  s2.ページ[1].中身.子 = [];
  assert.ok(気をつける事(s2).some((x) => x.種類 === '行き先が無いリンク'));
});

test('AN-5 リンクの形: 新しいタブは外のサイトだけ・はい(true)だけ', () => {
  assert.equal(checkLink({ 外: 'https://a.jp/', 新しいタブ: true }).ok, true);
  assert.equal(checkLink({ 外: 'https://a.jp/', 新しいタブ: false }).ok, false);
  assert.equal(checkLink({ 箱: 'e1', 新しいタブ: true }).ok, false);
  assert.equal(checkLink({ 外: 'https://a.jp/', 新しいタブ: true, x: 1 }).ok, false);
});

test('AN-6 名前の無い箱へのリンク(昔のサイト)は、今までどおり #id で行ける', () => {
  const s = site2();
  s.ページ[0].中身.子.push({ id: 'e7', 種類: 'box', 中身: {}, 子: [] }, B('e6', 'OLD', { 箱: 'e7' }));
  const { html } = renderPage(s, s.ページ[0].id);
  assert.match(html, /<a class="e6 btn" href="#e7">OLD<\/a>/);
  assert.match(html, /<div class="e7 box" id="e7">/);
});

// ---------- まとめ・中を選ぶ ----------
const page = () => ({ ページ: [{ id: 'p1', 名前: 'トップ', ファイル名: 'index', 中身: { id: 'e1', 種類: 'box', 中身: {}, 子: [
  { id: 'g1', 種類: 'box', まとめ: true, 中身: {}, 子: [{ id: 'g2', 種類: 'box', まとめ: true, 中身: {}, 子: [T('t1', 'a')] }, T('t2', 'b')] },
  T('t3', 'c'),
] } }] });
test('GR-1 ふつうのクリックはいちばん外のまとめ・中に入ると 1 段ずつ奥へ・Esc で 1 段ずつ外へ', () => {
  const idx = buildIndex(page(), 'p1', 'pc');
  assert.equal(resolvePick(idx, 't1', null), 'g1');
  assert.equal(resolvePick(idx, 't1', 'g1'), 'g2');
  assert.equal(resolvePick(idx, 't1', 'g2'), 't1');
  assert.equal(resolvePick(idx, 't2', 'g1'), 't2');
  assert.equal(resolvePick(idx, 't3', null), 't3');
  const root = page().ページ[0].中身;
  assert.equal(groupPick(root, 't1', null), 'g1');
  assert.equal(groupPick(root, 't1', 'g1'), 'g2');
  assert.equal(groupUp(root, 'g2'), 'g1');
  assert.equal(groupUp(root, 'g1'), null);
  const ws = root.子[0]; // 作業スペースの物の根がまとめの時も、ふつうはまとめ
  assert.equal(groupPick(ws, 't2', null), 'g1');
});
test('GR-2 範囲選択: 入る物のうち外側だけ・まとめの中は数えない', () => {
  const idx = buildIndex(page(), 'p1', 'pc');
  const rects = new Map([['e1', [0, 0, 500, 500]], ['g1', [10, 10, 200, 100]], ['g2', [10, 10, 100, 50]], ['t1', [10, 10, 50, 20]], ['t2', [10, 70, 50, 20]], ['t3', [10, 200, 50, 20]]]);
  assert.deepEqual(marqueePick(idx, rects, [0, 0, 300, 300], null).sort(), ['g1', 't3']);
  assert.deepEqual(marqueePick(idx, rects, [0, 0, 300, 150], 'g1').sort(), ['g2', 't2']);
});
test('GR-3 複数をまとめる: 同じ箱の中だけ・並びの順・まとめの印', () => {
  const s = page();
  const bad = planGroupMany(s, 'p1', ['t2', 't3'], null);
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'parent');
  const p = planGroupMany(s, 'p1', ['t3', 'g1'], null);
  assert.equal(p.ok, true);
  const d = JSON.parse(JSON.stringify(s));
  const id = p.run(d);
  const box = d.ページ[0].中身.子[0];
  assert.equal(box.id, id);
  assert.equal(box.まとめ, true);
  assert.deepEqual(box.子.map((k) => k.id), ['g1', 't3']);
  assert.equal(d.ページ[0].中身.子.length, 1);
});
test('GR-4 保存した部品: 写しは id が全部新しい・ページで重なる飛び先の名前は外す', () => {
  const s = page();
  s.ページ[0].中身.子[1].飛び先 = 'top';
  const el = { id: 'x1', 種類: 'box', まとめ: true, 中身: {}, 子: [T('x2', 'z', { 飛び先: 'top' }), T('x3', 'y', { 飛び先: 'new' })] };
  setComponents([{ id: 'p1', 名前: '部品 1', 要素: el }]);
  const r = applyAdd(s, 'p1', 'comp:p1', { parentId: 'e1', index: 2 }, []);
  assert.equal(r.ok, true);
  assert.equal(r.dropped, 1);
  const put = s.ページ[0].中身.子[2];
  assert.equal(put.まとめ, true);
  assert.ok(!['x1', 'x2', 'x3'].includes(put.id) && !put.子.some((k) => ['x1', 'x2', 'x3'].includes(k.id)));
  assert.equal(put.子[0].飛び先, undefined);
  assert.equal(put.子[1].飛び先, 'new');
  assert.equal(el.子[0].id, 'x2', '元の部品は変わらない');
  let n = 0;
  const c = cloneWithIds(el, () => `n${++n}`);
  assert.equal(n, 3);
  assert.equal(dropDupAnchors({ id: 'r', 子: [c] }, c), 0);
});
test('GR-5 部品は 50 個まで・名前は 1〜60 字・まとめは箱だけ', () => {
  const s = newSite('部品', { id: 'abc123def457', now: '2026-12-13T00:00:00.000Z' });
  s.部品 = Array.from({ length: 51 }, (_, i) => ({ id: `p${i}`, 名前: `部品 ${i}`, 要素: T('e1', 'a') }));
  assert.equal(checkSite(s).ok, false);
  s.部品 = s.部品.slice(0, 50);
  assert.equal(checkSite(s).ok, true, JSON.stringify(checkSite(s).errors));
  s.部品[0].名前 = 'あ'.repeat(61); // 名前の上限はサイト・ページと同じ LIMITS.名前字数(60)
  assert.equal(checkSite(s).ok, false);
  s.部品[0].名前 = 'ok';
  s.ページ[0].中身.子 = [T('e5', 'a', { まとめ: true })];
  assert.equal(checkSite(s).ok, false, 'まとめは箱だけ');
});
