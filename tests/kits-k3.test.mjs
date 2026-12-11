// kits-k3.test.mjs : 部品・動きのテンプレート K3(設計書 4-2 の表の 9・10。7-3 の K3-1・K1〜K5-1・K1〜K5-2。動く所の試験は tests/motion.test.mjs の K3-1。本物の Chrome は tests/kits-k3-browser.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { newSite, checkSite, STYLE_NAMES, MOTION_NAMES } from '../public/shared/model.mjs';
import { renderSite, renderCss, renderPage, withHajime, HAJIME_DEFAULTS } from '../public/shared/render.mjs';
import { KIT_ROWS, resolveValues } from '../public/shared/kits.mjs'; // kits.mjs から先に読む
import { KITS_C } from '../public/shared/kits-js-c.mjs';

const NOW = '2026-12-08T00:00:00.000Z';
const BOX = (id, 子, pc) => ({ id, 種類: 'box', 中身: {}, 子, ...(pc ? { 見た目: { pc } } : {}) });
const T = (id, 字 = '字', pc, 段 = 'p', 中身 = {}) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段, ...中身 }, ...(pc ? { 見た目: { pc } } : {}) });
function withRoot(children) {
  const s = newSite('試験のサイト', { id: 's7k2m9q4x1ab', now: NOW });
  s.ページ[0].中身 = BOX('e1', children);
  return s;
}
const siteOf = (el) => withRoot([T('e9', '見出し', undefined, 'h1'), el]);
const ok = (s) => assert.equal(checkSite(s).ok, true, JSON.stringify(checkSite(s).errors.slice(0, 3)));
const count = (s, re) => (s.match(re) || []).length;
const fuda = (html) => ({
  style: count(html, /style\s*=/gi), styleTag: count(html, /<style/gi),
  scriptNoSrc: count(html, /<script(?![^>]*\ssrc=)/gi), on: count(html, /<[^>]*\son[a-z]+\s*=/gi),
});
const row = (id) => KITS_C.find((r) => r.id === id);
const CNT = (id, extra = {}, 字 = '元の字') => T(id, 字, { 数が増える: 1200, 数の時間: 2000, 数の前: '約', 数の後: '人', ...extra });
const TYP = (id, 速さ = 'ふつう', 字 = 'こんにちは', 段 = 'p') => T(id, 字, { '1字ずつ出る': 速さ }, 段);

// ---------- K3-1(名簿): 2 行・項目が表どおり ----------
test('K3-1a 名簿に 2 行(words.mjs の KIT_IDS の id)・項目の名前と型と値が設計書 4-2 の表どおり・名簿(KIT_ROWS)に入っている', () => {
  assert.deepEqual(KITS_C.map((r) => r.id), ['kitCountUp', 'kitTyping']);
  const words = fs.readFileSync(new URL('../public/v4/words.mjs', import.meta.url), 'utf8');
  for (const r of KITS_C) {
    assert.ok(KIT_ROWS.includes(r), `${r.id} が KIT_ROWS に入っていない`);
    assert.ok(words.includes(`'${r.id}'`), `${r.id} が words.mjs の KIT_IDS に無い`);
    assert.equal(r.区分, '動き');
    assert.equal(typeof r.本文, 'function');
    assert.equal(r.js, null, `${r.id}: kits/ の別ファイルは要らない(motion.js が動かす)`);
  }
  const sh = (r) => r.項目.map((i) => [i.名前, i.型, i.型 === '選ぶ' ? [...i.選べる物] : i.型 === '整数' ? i.範囲 : i.字数 ?? null]);
  assert.equal(row('kitCountUp').型, '数が増える');
  assert.deepEqual(sh(row('kitCountUp')), [['終わりの数', '整数', [0, 99999999]], ['時間', '整数', [300, 10000]], ['前', '字', 6], ['後', '字', 6]]);
  assert.equal(row('kitTyping').型, '1字ずつ出る');
  assert.deepEqual(sh(row('kitTyping')), [['速さ', '選ぶ', ['ゆっくり', 'ふつう', '速い']]]);
});

test('K3-1b 名簿の値の範囲が model(STYLE_NAMES)と同じ・文字だけに使える・見た目として足した(動きの名簿 MOTION_NAMES には足していない)', () => {
  const S = (n) => STYLE_NAMES.get(n);
  assert.deepEqual(S('数が増える').範囲, [0, 99999999]);
  assert.deepEqual(S('数の時間').範囲, [300, 10000]);
  assert.equal(S('数の前').字数, 6);
  assert.equal(S('数の後').字数, 6);
  assert.deepEqual([...S('1字ずつ出る').選べる物], ['ゆっくり', 'ふつう', '速い']);
  for (const n of ['数が増える', '数の時間', '数の前', '数の後', '1字ずつ出る']) {
    assert.equal(S(n).使える部品, 'text', n);
    assert.equal(MOTION_NAMES.has(n), false, n);
  }
  assert.equal(checkSite(withRoot([BOX('e2', [], { 数が増える: 5 })])).ok, false);
  assert.equal(checkSite(withRoot([BOX('e2', [], { '1字ずつ出る': 'ふつう' })])).ok, false);
  assert.match(checkSite(withRoot([BOX('e2', [], { 数が増える: 5 })])).errors[0].理由, /文字だけ/);
});

test('K3-1c 値は名簿の物だけ: 外の値は model が断り、名簿を直に通しても既定に戻る', () => {
  for (const bad of [{ 数が増える: -1 }, { 数が増える: 100000000 }, { 数が増える: 1.5 }, { 数が増える: '12' }, { 数の時間: 299 }, { 数の時間: 10001 }, { 数の前: '1234567' }, { 数の前: 5 }, { 数の後: '<b>' }, { 数の後: 'a;b' }, { 数の前: 'a\u0000' }]) {
    assert.equal(checkSite(siteOf(CNT('e2', bad))).ok, false, JSON.stringify(bad));
  }
  for (const bad of ['光速', '', 5, null]) assert.equal(checkSite(siteOf(TYP('e2', bad))).ok, false, String(bad));
  assert.equal(checkSite(siteOf(CNT('e2', { 数が増える: 0 }))).ok, true);
  assert.equal(checkSite(siteOf(CNT('e2', { 数が増える: 99999999, 数の前: '123456', 数の後: '１２３４５６' }))).ok, true);
  assert.deepEqual(resolveValues(row('kitCountUp'), { 終わりの数: 1e9, 時間: 5, 前: 'あいうえおかき', 後: 7 }), { 終わりの数: 0, 時間: 2000, 前: '', 後: '' });
  assert.deepEqual(resolveValues(row('kitCountUp'), { 終わりの数: 75, 前: '$' }), { 終わりの数: 75, 時間: 2000, 前: '$', 後: '' });
  assert.deepEqual(resolveValues(row('kitTyping'), { 速さ: 'x' }), { 速さ: 'ふつう' });
});

// ---------- K3-2: HTML・CSS・札 ----------
test('K3-2a 数が増える: HTML に前の字+終わりの数+後ろの字が最初から書いてある・data- は整数だけ・元の「字」は出ない・書き出しに motion.js の script が入る', () => {
  const s = siteOf(CNT('e2'));
  ok(s);
  const r = renderSite(s);
  const html = r.files['index.html'];
  assert.ok(html.includes('<p class="e2 txt">約<span data-count="1200" data-ms="2000">1200</span>人</p>'), html);
  assert.equal(count(html, /元の字/g), 0);
  assert.ok(html.includes('<script src="motion.js" defer></script>'));
  assert.equal(r.動きあり, true);
  assert.deepEqual(fuda(html), { style: 0, styleTag: 0, scriptNoSrc: 0, on: 0 });
  // 見出し(h1)にも当たる(1 つのまま)・リンクつきの字でも終わりの形が出る
  const h = renderPage(siteOf(CNT('e2')), 'p1').html;
  assert.equal(count(h, /<h1/g), 1);
  const lk = renderPage(withRoot([T('e9', 'h', undefined, 'h1'), { ...CNT('e2'), 中身: { 字: 'x', リンク: { 外: 'https://example.com/' } } }]), 'p1').html;
  assert.ok(/<a href="https:\/\/example\.com\/"[^>]*>約<span data-count="1200"/.test(lk), lk);
});

test('K3-2b 1 字ずつ: HTML には全部の字が 1 回だけある・aria-label も見えない写しも無い・速さが data-type に整数で入る・改行(<br>)も残る', () => {
  for (const [sp, ms] of [['ゆっくり', 120], ['ふつう', 60], ['速い', 30]]) {
    const r = renderSite(siteOf(TYP('e2', sp)));
    const html = r.files['index.html'];
    assert.ok(html.includes(`<p class="e2 txt"><span data-type="${ms}">こんにちは</span></p>`), html);
    assert.equal(count(html, /こんにちは/g), 1);
    assert.equal(count(html, /aria-|inert|hidden|sr-only/g), 0);
    assert.ok(html.includes('<script src="motion.js" defer></script>'));
    assert.deepEqual(fuda(html), { style: 0, styleTag: 0, scriptNoSrc: 0, on: 0 });
  }
  const br = renderPage(siteOf(TYP('e2', 'ふつう', '一行目\n二行目')), 'p1').html;
  assert.ok(br.includes('<span data-type="60">一行目<br>二行目</span>'), br);
  // 数が増えるを使っている文字には、1 字ずつを当てない
  const both = renderPage(siteOf(T('e2', '字', { 数が増える: 10, '1字ずつ出る': '速い' })), 'p1').html;
  assert.equal(count(both, /data-type/g), 0);
  assert.equal(count(both, /data-count/g), 1);
});

test('K3-2c 悪い字(< " & \' `)を前後の字に入れても、生では出ない(model は < を断る・" などは escape で出る)', () => {
  assert.equal(checkSite(siteOf(CNT('e2', { 数の前: '<' }))).ok, false);
  assert.throws(() => renderSite(siteOf(CNT('e2', { 数の前: '<b>' }))), /形が合わない/);
  assert.equal(checkSite(siteOf(CNT('e2', { 数の後: '"x' }))).ok, true);
  const r = renderSite(siteOf(CNT('e2', { 数の前: '"&\'`', 数の後: '"=' })));
  const html = r.files['index.html'];
  assert.equal(count(html, /<p class="e2 txt">&quot;&amp;&#39;&#96;<span/g), 1, html);
  assert.ok(html.includes('</span>&quot;=</p>'), html);
  assert.equal(checkSite(siteOf(CNT('e2', { 数の後: '>' }))).ok, false); // > も model が断る
  assert.deepEqual(fuda(html), { style: 0, styleTag: 0, scriptNoSrc: 0, on: 0 });
  // 名簿を直に通した本文でも、「<」が生で出ない(最後の砦 BAD_TAG は <script・<style・on…= を断る)
  const v = { 終わりの数: 5, 時間: 2000, 前: '&lt;', 後: '' };
  assert.equal(count(row('kitCountUp').本文(v), /<(?!\/?span)/g), 0);
  // 字の長さの上限(6 字)を、名簿を直に通しても守る
  assert.equal(resolveValues(row('kitCountUp'), { 前: '1234567' }).前, '');
});

test('K3-2d 使っていない時は data- も CSS も出ない・使った種類の決まりだけが出る・動く決まり(animation)は無い', () => {
  const NOT = /data-count|data-type|k3-h|tabular-nums|k-count|k-typing/g;
  const plain = renderSite(siteOf(T('e2', '字')));
  assert.equal(count(plain.files['index.html'] + plain.files['style.css'], NOT), 0);
  assert.equal(plain.動きあり, false);
  const c = renderSite(siteOf(CNT('e2')));
  assert.equal(count(c.files['style.css'], /k3-h/g), 0);
  assert.equal(count(c.files['style.css'], /\.e2 \[data-count\]\{font-variant-numeric:tabular-nums\}/g), 1);
  assert.equal(count(c.files['index.html'], /data-type/g), 0);
  const t = renderSite(siteOf(TYP('e2')));
  assert.equal(count(t.files['style.css'], /tabular-nums|data-count/g), 0);
  assert.equal(count(t.files['style.css'], /\.e2 \.k3-h\{opacity:0\}/g), 1);
  assert.equal(count(t.files['index.html'], /data-count/g), 0);
  for (const r of [c, t]) {
    const css = r.files['style.css'];
    assert.equal(count(css, /<|!important|url\(|@import|expression|animation|@keyframes/gi), 0);
    assert.deepEqual(r.部品JS, [], '部品の JS(kits/)は要らない');
  }
});

test('K3-2e 動きを減らす設定: 1 字ずつの見えない字は出さない(opacity:1 の決まり)・数が増えるは JS を動かさないので何も要らない', () => {
  const t = renderCss(siteOf(TYP('e2')));
  const i = t.indexOf('@media (prefers-reduced-motion:reduce){');
  assert.ok(i > 0 && t.slice(i).includes('.e2 .k3-h{opacity:1}'), t);
  assert.equal(count(renderCss(siteOf(CNT('e2'))), /prefers-reduced-motion:reduce/g), 0);
  assert.equal(count(renderCss(siteOf(CNT('e2'))), /opacity/g), 0, '数が増えるは、見えなくしない');
});

test('K3-2f この 2 つを使わない版 1 のサイトの書き出しは 1 バイトも変わらない(W2-0)・版 1 のサイトも新しい値も通る', () => {
  // K3 を足す前の本物(git の HEAD の public/shared)で書き出した物の sha256。1 バイトでも変われば落ちる
  const s = newSite('試験のサイト', { id: 's7k2m9q4x1ab', now: NOW });
  s.ページ[0].中身 = BOX('e1', [T('e9', '見出し', undefined, 'h1'), T('e2', '字\n二行', { 字の色: '#336699' }),
    { ...BOX('e3', [T('e4', '字', { 字の色: '#336699' })], { 背景: '#eeeeee' }), 動き: { 出てくる: '下から' } }]);
  s.形の版 = 1; // 版 1 のサイトとして確かめる(newSite は版 2 で作る)
  const f = withHajime(HAJIME_DEFAULTS, () => renderSite(s).files); // 指紋は元の値で取る(ミスの記録 B-9)
  assert.equal(crypto.createHash('sha256').update(JSON.stringify(f)).digest('hex'), 'c3f582f077b945152a31614d7a5768a366f2dfdbd3fc57ae47f9bd2b8038bd1f');
  assert.equal(count(f['index.html'], /data-count|data-type|<span/g), 0);
  assert.equal(count(f['style.css'], /k3-|tabular/g), 0);
  // 版 1 のサイトに新しい値を書いても通る
  const t = siteOf(CNT('e2'));
  t.形の版 = 1; // 版 1 のサイトとして確かめる(newSite は版 2 で作る)
  ok(t);
  t.形の版 = 2;
  ok(t);
  // 数の時間・数の前だけ書いて、数が増える(終わりの数)を書かない時は、何も出ない
  const only = renderSite(siteOf(T('e2', '字', { 数の時間: 500, 数の前: 'x' })));
  assert.equal(count(only.files['index.html'] + only.files['style.css'], /data-count|tabular/g), 0);
  assert.equal(only.動きあり, false);
});
