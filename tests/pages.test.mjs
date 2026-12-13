// 単位 19 の試験: ページ(足す・名前とファイル名・並べかえる・複製・消す)の計画(pages.js。画面なし)
// 全部、history を通す(戻す・やり直しが効く)・どの形も checkSite を通る。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHistory } from '../public/history.js';
import { checkSite, newSite, LIMITS } from '../public/shared/model.mjs';
import {
  PMSG, countPageLinks, planAddPage, planRenamePage, planMovePage, planDuplicatePage, planDeletePage,
} from '../public/pages.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = (id, 字, extra = {}) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 'p', ...extra } });
const files = (s) => s.ページ.map((p) => p.ファイル名).join(',');
const valid = (s) => { const r = checkSite(s); assert.equal(r.ok, true, JSON.stringify(r.errors)); };

// 3 ページの見本: index(p1)・menu(p2)・about(p3)。p1 の e2 から p2 へ、p3 の e5 から p2 へ・e6 から p1 へ
function sample() {
  const s = newSite('見本');
  s.ページ[0].中身.子.push(T('e2', 'メニューへ', { リンク: { ページ: 'p2' } }), { id: 'e3', 種類: 'box', 中身: {}, 子: [T('e4', '箱の中')] });
  s.ページ.push({ id: 'p2', ファイル名: 'menu', 名前: 'メニュー', 中身: { id: 'e10', 種類: 'box', 中身: {}, 子: [T('e11', '箱へ', { リンク: { 箱: 'e12' } }), { id: 'e12', 種類: 'box', 中身: {}, 子: [] }] } });
  s.ページ.push({ id: 'p3', ファイル名: 'about', 名前: '会社について', 中身: { id: 'e20', 種類: 'box', 中身: {}, 子: [T('e5', '戻る', { リンク: { ページ: 'p2' } }), T('e6', 'トップへ', { リンク: { ページ: 'p1' } })] } });
  valid(s);
  return s;
}
const run = (h, plan) => { assert.equal(plan.ok, true, plan.message); return h.apply(plan.run); };

test('U19-1 足す: 最後に新しいページが入る・ファイル名がかぶらない・戻す 1 回で戻る', () => {
  const h = createHistory(sample());
  const before = JSON.stringify(h.get());
  const p = planAddPage(h.get());
  assert.equal(run(h, p), true);
  assert.equal(h.get().ページ.length, 4);
  assert.equal(h.get().ページ[3].id, p.id);
  assert.equal(h.get().ページ[3].ファイル名, 'page4');
  valid(h.get());
  // page4 がもうある時は、別のファイル名になる
  const s2 = sample(); s2.ページ[1].ファイル名 = 'page4'; valid(s2);
  const h2 = createHistory(s2); run(h2, planAddPage(s2));
  assert.equal(new Set(h2.get().ページ.map((x) => x.ファイル名)).size, 4);
  valid(h2.get());
  h.undo();
  assert.equal(JSON.stringify(h.get()), before);
});

test('U19-1b 足す(after): 選んだページのすぐ次に入る(1 枚目・真ん中・最後)・無いページなら最後・戻す 1 回で戻る', () => {
  for (const [after, at] of [['p1', 1], ['p2', 2], ['p3', 3], ['nope', 3]]) {
    const h = createHistory(sample());
    const before = JSON.stringify(h.get());
    const p = planAddPage(h.get(), { after });
    assert.equal(p.index, at);
    assert.equal(run(h, p), true);
    assert.equal(h.get().ページ.length, 4);
    assert.equal(h.get().ページ[at].id, p.id, `${after} の次`);
    assert.equal(h.get().ページ[0].ファイル名, 'index'); // 最初のページは index のまま
    valid(h.get());
    h.undo();
    assert.equal(JSON.stringify(h.get()), before);
  }
});

test('U19-1c 並びの形(page-stack.js の stackGeometry): 上の位置はページの順に、高さ + 間を足していく。今のページは白い画面の高さ', async () => {
  const { stackGeometry, GAP, MIN_H } = await import('../public/v4/page-stack.js');
  const g = stackGeometry([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 'b', 900, (id) => ({ a: 500, c: 100 })[id]);
  assert.deepEqual(Object.fromEntries(g.tops), { a: 0, b: 500 + GAP, c: 500 + GAP + 900 + GAP });
  assert.equal(g.cur, 500 + GAP);
  assert.equal(g.heights.get('c'), MIN_H); // 低すぎる窓は MIN_H
  assert.equal(g.total, 500 + GAP + 900 + GAP + MIN_H);
  const one = stackGeometry([], 'x', 700, () => 0);
  assert.equal(one.cur, 0); assert.equal(one.total, 700);
});

test('U19-1 足す: 30 ページまで。31 ページ目は断る(文が出る・形は変わらない)', () => {
  const h = createHistory(newSite('たくさん'));
  for (let i = 1; i < LIMITS.ページ数; i++) run(h, planAddPage(h.get()));
  assert.equal(h.get().ページ.length, 30);
  valid(h.get());
  const p = planAddPage(h.get());
  assert.equal(p.ok, false);
  assert.equal(p.message, PMSG.max);
  assert.equal(planDuplicatePage(h.get(), h.get().ページ[1].id).message, PMSG.max);
});

test('U19-1 名前とファイル名を変える: 通る・戻る', () => {
  const h = createHistory(sample());
  assert.equal(run(h, planRenamePage(h.get(), 'p2', { 名前: '  お品書き  ', ファイル名: 'okimono-1' })), true);
  assert.equal(h.get().ページ[1].名前, 'お品書き');
  assert.equal(h.get().ページ[1].ファイル名, 'okimono-1');
  valid(h.get());
  h.undo();
  assert.equal(h.get().ページ[1].ファイル名, 'menu');
  assert.equal(planRenamePage(h.get(), 'p2', { 名前: 'メニュー', ファイル名: 'menu' }).変わらない, true);
});

test('U19-4 ファイル名の断り: 同じ名前・予約名・index・最初のページの名前変え・使えない字。やさしい文で', () => {
  const s = sample();
  const msg = (id, file) => { const p = planRenamePage(s, id, { ファイル名: file }); assert.equal(p.ok, false, `${id} ${file}`); return p.message; };
  assert.equal(msg('p2', 'about'), 'そのファイル名は、もう使われています');
  assert.equal(msg('p2', 'ABOUT'), 'そのファイル名は、もう使われています');
  assert.equal(msg('p2', 'con'), 'そのファイル名は使えません');
  assert.equal(msg('p2', 'lpt3'), 'そのファイル名は使えません');
  assert.equal(msg('p2', 'index'), 'そのファイル名は、もう使われています', 'index は最初のページが使っている');
  assert.equal(msg('p1', 'top'), '最初のページのファイル名は index から変えられません');
  assert.match(msg('p2', 'メニュー'), /そのファイル名は使えません/);
  assert.match(msg('p2', 'a'.repeat(41)), /1〜40 字/);
  assert.match(msg('p2', ''), /1〜40 字/);
  assert.equal(new Set([msg('p2', 'about'), msg('p2', 'nul'), msg('p1', 'top')]).size, 3, '3 つの文');
  assert.equal(planRenamePage(s, 'p2', { 名前: '   ' }).message, PMSG.nameBad);
  assert.equal(planRenamePage(s, 'p2', { 名前: 'あ'.repeat(61) }).message, PMSG.nameBad);
  assert.equal(planRenamePage(s, 'zzz', { 名前: 'x' }).message, PMSG.noPage);
});

test('U19-1 並べかえる: 上へ・下へ。最初のページ(index)は動かせず、その上にも置けない', () => {
  const h = createHistory(sample());
  assert.equal(run(h, planMovePage(h.get(), 'p3', -1)), true);
  assert.equal(files(h.get()), 'index,about,menu');
  valid(h.get());
  assert.equal(run(h, planMovePage(h.get(), 'p3', 1)), true);
  assert.equal(files(h.get()), 'index,menu,about');
  h.undo();
  assert.equal(files(h.get()), 'index,about,menu');
  assert.equal(planMovePage(h.get(), 'p1', 1).message, PMSG.firstFixed);
  assert.equal(planMovePage(sample(), 'p2', -1).message, PMSG.aboveFirst);
  assert.equal(planMovePage(sample(), 'p3', 1).message, PMSG.edge);
});

test('U19-1 複製: 新しい id・新しいファイル名・名前に「のコピー」。要素の id は全部新しい。中の箱へのリンクは新しい箱へ', () => {
  const h = createHistory(sample());
  const p = planDuplicatePage(h.get(), 'p2');
  assert.equal(run(h, p), true);
  const s = h.get();
  assert.equal(s.ページ.length, 4);
  assert.equal(s.ページ[2].id, p.id, '元の次に入る');
  assert.equal(s.ページ[2].名前, 'メニューのコピー');
  assert.equal(s.ページ[2].ファイル名, 'menu-2');
  valid(s); // id の重なりが無い(checkSite が見る)
  const link = s.ページ[2].中身.子[0].中身.リンク.箱;
  assert.equal(link, s.ページ[2].中身.子[1].id, 'コピーの中のリンクは、コピーの箱へ');
  assert.notEqual(link, 'e12');
  assert.equal(s.ページ[1].中身.子[0].中身.リンク.箱, 'e12', '元は変わらない');
  run(h, planDuplicatePage(h.get(), 'p2'));
  assert.equal(h.get().ページ.map((x) => x.ファイル名).includes('menu-3'), true);
  valid(h.get());
  h.undo(); h.undo();
  assert.equal(h.get().ページ.length, 3);
  const h3 = createHistory(sample()); run(h3, planDuplicatePage(h3.get(), 'p1'));
  assert.equal(h3.get().ページ[1].ファイル名, 'index-2');
  valid(h3.get());
});

test('U19-3 消す(リンクあり): 外れる数を返し、消すとリンクが外れ、戻すと戻る', () => {
  const h = createHistory(sample());
  assert.equal(countPageLinks(h.get(), 'p2'), 2);
  const p = planDeletePage(h.get(), 'p2');
  assert.equal(p.外れるリンク, 2);
  assert.equal(p.近く, 'p3');
  assert.equal(p.最初のページ, false);
  const before = JSON.stringify(h.get());
  assert.equal(run(h, p), true);
  const s = h.get();
  assert.equal(files(s), 'index,about');
  assert.equal(s.ページ[0].中身.子[0].中身.リンク, undefined);
  assert.equal(s.ページ[1].中身.子[0].中身.リンク, undefined);
  assert.deepEqual(s.ページ[1].中身.子[1].中身.リンク, { ページ: 'p1' }, 'ほかのリンクは残る');
  assert.equal(countPageLinks(s, 'p2'), 0, '残るリンク 0');
  valid(s);
  h.undo();
  assert.equal(JSON.stringify(h.get()), before);
});

test('U19-1 消す: 最後の 1 ページは消せない。最初のページを消すと、次のページが index になる【案】', () => {
  const s1 = newSite('一枚');
  assert.equal(planDeletePage(s1, s1.ページ[0].id).message, PMSG.lastOne);
  const h = createHistory(sample());
  const p = planDeletePage(h.get(), 'p1');
  assert.equal(p.最初のページ, true);
  assert.equal(p.外れるリンク, 1);
  run(h, p);
  assert.equal(files(h.get()), 'index,about');
  assert.equal(h.get().ページ[0].id, 'p2');
  assert.equal(countPageLinks(h.get(), 'p1'), 0);
  valid(h.get());
  h.undo();
  assert.equal(files(h.get()), 'index,menu,about');
  valid(h.get());
});

test('計画は、いまの形を書きかえない(命令を動かすまで)', () => {
  const s = sample();
  const copy = JSON.stringify(s);
  planAddPage(s); planRenamePage(s, 'p2', { 名前: 'x', ファイル名: 'y' }); planMovePage(s, 'p3', -1); planDuplicatePage(s, 'p2'); planDeletePage(s, 'p2');
  assert.equal(JSON.stringify(s), copy);
});

test('コード: pages.js は innerHTML・style 属性・通信を使わない。ページの CSS は 14px 以上・押す所は 44px 以上', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public', 'pages.js'), 'utf8').split(/\r?\n/).filter((l) => !/^\s*\/\//.test(l)).join(' ');
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML|document\.write|eval\(|new Function|setAttribute\(\s*['"]style|\.cssText|fetch\(|XMLHttpRequest/.test(src));
  const part = fs.readFileSync(path.join(ROOT, 'public', 'v4', 'pages.css'), 'utf8'); // 新しい画面のページの欄の CSS(古い editor.css は 古い画面_第3版/ へ移した)
  assert.ok(part.length > 100);
  for (const m of part.matchAll(/font-size:\s*(\d+)px/g)) assert.ok(Number(m[1]) >= 14, m[0]);
  for (const m of part.matchAll(/min-height:\s*(\d+)px/g)) assert.ok(Number(m[1]) >= 44, m[0]);
});
