import { test } from 'node:test';
import assert from 'node:assert/strict';
import { 気をつける事, まとめる, contrastRatio, countCommas, splitSentences, 種類名 } from '../lib/checks.mjs';
import { IN_REPO } from './_片づけ.mjs';
// 文の決まりの元(作り手の PC にだけある)。共有の置き場の中では読まず、U21-2 を飛ばす
const orig = IN_REPO ? null : await import('../../../../ルール/文を確かめる.mjs');
import { checkSite, newSite, newElement } from '../public/shared/model.mjs';

// ---- 見本 ----
const text = (id, 字, extra = {}, 見た目) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 'p', ...extra }, ...(見た目 ? { 見た目 } : {}) });
const img = (id, 説明) => ({ id, 種類: 'image', 中身: { 絵: 'a1', 説明 } });
const box = (id, 子, 見た目) => ({ id, 種類: 'box', 子, ...(見た目 ? { 見た目 } : {}) });
const siteOf = (...children) => {
  const s = newSite('見本', { id: 'abcdefghijkl' });
  s.ページ[0].中身 = box('root', [text('h', '見出し', { 見出しの段: 'h1' }), ...children]);
  return s;
};
const kinds = (list) => list.map((x) => x.種類);

test('ない見本では 0 件', () => {
  const s = siteOf(img('i', '犬の写真'), text('t', 'こんにちは。'));
  assert.deepEqual(気をつける事(s), []);
});

test('新しいサイト(h1 なし)は大見出しだけ出る', () => {
  const l = 気をつける事(newSite('x', { id: 'abcdefghijkl' }));
  assert.deepEqual(kinds(l), [種類名.大見出しなし]);
});

test('説明の無い絵(空・空白・無い)が出る', () => {
  const l = 気をつける事(siteOf(img('i1', ''), img('i2', '  '), { id: 'i3', 種類: 'image', 中身: { 絵: 'a1' } }, img('i4', 'ok')));
  assert.equal(kinds(l).filter((k) => k === 種類名.説明なし).length, 3);
});

test('切れたリンク(消したページ・箱)が出る。ある行き先は出ない', () => {
  const s = siteOf(
    text('l1', 'a', { リンク: { ページ: 'nai' } }),
    text('l2', 'b', { リンク: { 箱: 'nai' } }),
    text('l3', 'c', { リンク: { 箱: 'root' } }),
    text('l4', 'd', { リンク: { 外: 'https://example.com' } }),
  );
  s.ページ[0].id = 'p1';
  s.ページ[0].中身.子.push(text('l5', 'e', { リンク: { ページ: 'p1' } }));
  const l = 気をつける事(s);
  assert.equal(kinds(l).filter((k) => k === 種類名.切れたリンク).length, 2);
});

test('別のページの箱へのリンクは切れていない', () => {
  const s = siteOf();
  s.ページ.push({ id: 'p2', ファイル名: 'two', 名前: '2', 中身: box('b2', [text('h2', 'x', { 見出しの段: 'h1' })]) });
  s.ページ[0].中身.子.push(text('l', 'a', { リンク: { 箱: 'b2' } }));
  assert.deepEqual(気をつける事(s), []);
});

test('h1 が無いページを数える', () => {
  const s = siteOf();
  s.ページ.push({ id: 'p2', ファイル名: 'two', 名前: '2', 中身: box('b2', [text('x', 'a')]) });
  const l = 気をつける事(s).filter((x) => x.種類 === 種類名.大見出しなし);
  assert.equal(l.length, 1);
  assert.match(l[0].場所, /「2」/);
});

test('「、」: 2 つは出ない・3 つは出る(境界)', () => {
  const two = '今日は、天気が良いので、外へ出ます。';
  const three = '今日は、天気が良いので、外へ出て、歩きます。';
  assert.equal(countCommas(two).counted, 2);
  assert.equal(countCommas(three).counted, 3);
  assert.deepEqual(気をつける事(siteOf(text('t', two))), []);
  assert.deepEqual(kinds(気をつける事(siteOf(text('t', three)))), [種類名.読点が多い]);
});

test('「、」: 名前を並べる「、」は数えない', () => {
  const s = '犬、猫、鳥、魚、亀を飼っています。';
  assert.equal(countCommas(s).counted, 0);
  assert.deepEqual(気をつける事(siteOf(text('t', s))), []);
});

test('「、」: 文ごとに数える(2 つ+2 つは出ない)', () => {
  const a = '今日は、天気が良いので、外へ出ます。明日は、雨なので、家にいます。';
  assert.deepEqual(気をつける事(siteOf(text('t', a))), []);
});

test('U21-2 「、」の数え方が 文を確かめる.mjs と同じ(見本 10 文)', { skip: IN_REPO ? '文の決まりは作り手の PC にだけある' : false }, () => {
  const samples = [
    '今日は、天気が良いので、外へ出ます。',
    '今日は、天気が良いので、外へ出て、歩きます。',
    '犬、猫、鳥、魚、亀を飼っています。',
    'りんご、みかん、ぶどうが好きですが、梨は苦手で、柿も食べません。',
    '、、、、',
    'こんにちは',
    '東京、大阪、名古屋に行き、京都で泊まり、奈良を見て、神戸で食べた。',
    '「あ、い、う、え」と言った。',
    'A, B, C',
    'はい、そうです、でも、違うかも、しれません、たぶん。',
  ];
  for (const t of samples) {
    assert.deepEqual(countCommas(t), orig.countCommas(t), t);
    assert.deepEqual(splitSentences(t), orig.splitSentences(t), t);
  }
});

test('色の比: 白と黒は 21、同じ色は 1', () => {
  assert.ok(Math.abs(contrastRatio('#000000', '#FFFFFF') - 21) < 1e-9);
  assert.ok(Math.abs(contrastRatio('#336699', '#336699') - 1) < 1e-9);
  assert.equal(contrastRatio('red', '#FFFFFF'), null);
});

test('色の境界: 4.5 のすぐ上は出ない・すぐ下は出る', () => {
  const up = contrastRatio('#767676', '#FFFFFF'); // 約 4.54
  const down = contrastRatio('#777777', '#FFFFFF'); // 約 4.48
  assert.ok(up > 4.5 && up < 4.6, String(up));
  assert.ok(down < 4.5 && down > 4.4, String(down));
  const withColor = (c) => siteOf(text('t', 'あ', {}, { pc: { 字の色: c, 背景: '#FFFFFF' } }));
  assert.deepEqual(気をつける事(withColor('#767676')), []);
  assert.deepEqual(kinds(気をつける事(withColor('#777777'))), [種類名.読みにくい色]);
});

test('背景は親の箱から引き継ぐ。決まっていないときは知らせない', () => {
  const dark = box('b', [text('t', 'あ', {}, { pc: { 字の色: '#222222' } })], { pc: { 背景: '#000000' } });
  assert.deepEqual(kinds(気をつける事(siteOf(dark))), [種類名.読みにくい色]);
  assert.deepEqual(気をつける事(siteOf(text('t', 'あ', {}, { pc: { 字の色: '#FFFFFF' } }))), []);
});

test('スマホだけ読みにくくなる場合も 1 件だけ出る', () => {
  const t = text('t', 'あ', {}, { pc: { 字の色: '#000000', 背景: '#FFFFFF' }, phone: { 背景: '#111111' } });
  assert.deepEqual(kinds(気をつける事(siteOf(t))), [種類名.読みにくい色]);
});

test('U21-1 6 つ全部が見本ごとに 1 件ずつ・まとめが数える(6 つ目は Z2 の「形で切れる」)', () => {
  const s = siteOf(
    img('i', ''),
    text('l', 'a', { リンク: { ページ: 'nai' } }),
    text('c', '今日は、天気が良いので、外へ出て、歩きます。'),
    text('r', 'あ', {}, { pc: { 字の色: '#999999', 背景: '#FFFFFF' } }),
    box('sb', [text('st', '中の字。')], { pc: { 形: '丸', 幅: 120, 高さ: 120 } }),
  );
  s.ページ.push({ id: 'p2', ファイル名: 'two', 名前: '2', 中身: box('b2', []) });
  const l = 気をつける事(s);
  assert.deepEqual(new Set(kinds(l)), new Set(Object.values(種類名)));
  assert.equal(l.length, 6);
  assert.equal(まとめる(l).length, 6);
  assert.ok(l.every((x) => x.場所 && x.種類 && x.文));
});

test('こわれた形でも投げない・サイトを書きかえない', () => {
  for (const bad of [null, undefined, 1, 'x', [], {}, { ページ: 5 }, { ページ: [null, 1, { 中身: 3 }] }]) {
    assert.ok(Array.isArray(気をつける事(bad)));
  }
  const s = siteOf(img('i', ''));
  const before = JSON.stringify(s);
  気をつける事(s);
  assert.equal(JSON.stringify(s), before);
});

test('作った見本は model.mjs の形の確かめを通る', () => {
  const s = siteOf(newElement(siteOf(), 'text'));
  s.ページ[0].中身.子[1].id = 'e9';
  assert.equal(checkSite(s).ok, true, JSON.stringify(checkSite(s).errors));
});

// ---- 区切り 3 の画面点検の直し(#3・#4・#5) ----
import { 場所の言い方 } from '../public/shared/checks.mjs';
import { renderPage } from '../public/shared/render.mjs';

// 画面に出してはいけない物: 機械の中の道・null・undefined・要素の id(e12 の形)・slot・h1・数だけの差
const MACHINE = /\/中身|子\[|\bnull\b|\bundefined\b|\be\d+\b|slot|\bh1\b|対 1|\[object/;

test('#3 場所の言い方: 機械の道が、人の言い方になる(番号は 1 から・字は先頭の 12 字)', () => {
  const s = siteOf(text('t1', '朝 8 時から開いています。どうぞ'), img('i1', ''), box('b1', [img('i2', ''), { id: 'k1', 種類: 'button', 中身: { 字: 'メニュー' } }]));
  s.ページ[0].名前 = 'トップ';
  s.絵 = [{ id: 'a1', 元の名前: 'cafe.png' }];
  const pid = s.ページ[0].id;
  const at = (道) => 場所の言い方(s, 道);
  assert.equal(at(`ページ(${pid})`), '「トップ」のページ');
  assert.equal(at(`ページ(${pid})/中身`), '「トップ」のページ');
  // 子[0] は見出し・子[1] は文字・子[2] は 1 番目の絵・子[3]/子[0] は 2 番目の絵
  assert.equal(at(`ページ(${pid})/中身/子[1]/中身/リンク`), '「トップ」のページの、文字『朝 8 時から開いていま…』');
  assert.equal(at(`ページ(${pid})/中身/子[2]/中身/説明`), '「トップ」のページの、1 番目の絵');
  assert.equal(at(`ページ(${pid})/中身/子[3]/子[0]/中身/説明`), '「トップ」のページの、2 番目の絵');
  assert.equal(at(`ページ(${pid})/中身/子[3]/子[1]/中身/リンク`), '「トップ」のページの、ボタン『メニュー』');
  assert.equal(at('絵(a1)'), '絵の置き場の「cafe.png」');
  assert.equal(at('控え'), '控え');
  // 分からない道は、ページの言い方か空(機械の道をそのまま出さない)・投げない
  assert.equal(at(`ページ(${pid})/中身/子[99]/中身/説明`), '「トップ」のページ');
  for (const bad of ['ページ(zzz)', '出力/書き出し/x/old.html', '', null, undefined, 12]) assert.equal(at(bad), '', String(bad));
  assert.equal(場所の言い方(null, 'ページ(p1)'), '');
  // 本物の書き出しの知らせの場所を、全部言いかえても、機械の道は出ない
  const w = siteOf(img('i1', ''), box('b1', [img('i2', ''), text('t9', '行き先が無い', { リンク: { ページ: 'nai' } })]));
  w.ページ[0].名前 = 'トップ';
  const notes = renderPage(w, w.ページ[0].id, { mode: 'export' }).知らせ;
  assert.ok(notes.length >= 2);
  for (const n of notes) { const r = 場所の言い方(w, n.場所); assert.ok(r !== '' && !MACHINE.test(r), `${n.場所} -> ${r}`); }
});

test('#4・#5 気をつける事の文: 色の数・h1・数を出さない。1 文に「、」は 2 つまで', () => {
  const s = siteOf(
    img('i', ''),
    text('l', 'a', { リンク: { ページ: 'nai' } }),
    text('c', 'あ', {}, { pc: { 字の色: '#777777', 背景: '#FFFFFF' } }),
  );
  s.ページ.push({ id: 'p2', ファイル名: 'two', 名前: '2', 中身: box('b2', []) }); // 大見出しの無いページ
  const list = 気をつける事(s);
  assert.ok(list.some((x) => x.種類 === 種類名.読みにくい色 && /字と背景の色が近くて読みにくい/.test(x.文)));
  assert.ok(list.some((x) => x.種類 === 種類名.大見出しなし && /大見出しがありません/.test(x.文)));
  for (const x of list) {
    assert.ok(!MACHINE.test(x.文) && !/\d\.\d/.test(x.文), x.文);
    for (const sen of splitSentences(x.文.replace(/「[^」]*」/g, 'X'))) assert.ok(countCommas(sen).total <= 2, `「、」が多い: ${x.文}`);
  }
});
