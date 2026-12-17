// 単位 W13(第 4 版): 右の欄の見た目(public/v4/props-look.js・props.css)。Node で確かめられる所
//  1) 中身の決まり: 今の tests/props.test.mjs の「中身の決まり」の試験を写した物(W13-1)
//  2) 偽の画面(小さな作り物の DOM と、history.js につないだ作り物の studio)で、欄・差分の点・戻す印・まとめを動かす
// 動かし方: node --test tests/v4-props-look.test.mjs   (本物のブラウザでの見た目は画面撮りで)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHistory } from '../public/history.js';
import { newSite, checkSite, STYLE_NAMES, LIMITS } from '../public/shared/model.mjs';
import { renderCss } from '../public/shared/render.mjs';
import * as P from '../public/v4/props-look.js';
import { NAMES, NOTICES, NOTICE_FNS } from '../public/v4/words.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const J = (x) => JSON.stringify(x);

function site() {
  const s = newSite('試験', { id: 'abcdefghij12', now: '2026-12-07T10:00:00+09:00' });
  s.絵 = [{ id: 'a1', ファイル: 'a1.png', 種類: 'image/png', 横: 10, 縦: 10, バイト: 1, 元の名前: 'x.png', 隠す: false, 向き: 1 }];
  s.ページ.push({ id: 'p2', ファイル名: 'menu', 名前: 'メニュー', 中身: { id: 'e90', 種類: 'box', 中身: {}, 子: [] } });
  s.ページ[0].中身.子 = [
    { id: 'e2', 種類: 'text', 中身: { 字: 'こんにちは', 見出しの段: 'p' } },
    { id: 'e3', 種類: 'button', 中身: { 字: 'メニュー' } },
    { id: 'e4', 種類: 'image', 中身: { 絵: 'a1', 説明: '' } },
    { id: 'e5', 種類: 'box', 中身: {}, 子: [] },
  ];
  return s;
}
const el = (s, id) => P.findElement(s, id);
// 画面と同じ形: 履歴に命令を積む
function run(h, id, fn, opt) { return h.apply((d) => { const e = P.findElement(d, id); fn(e, d); }, opt); }

// ====================================================================
// 1) 今の props.test.mjs から写した「中身の決まり」(W13-1)
// ====================================================================

test('U12-1: 欄の名簿は、種類ごとに model の名簿(STYLE_NAMES)にある物だけで、使えない部品の欄は出ない', () => {
  for (const kind of ['box', 'text', 'image', 'button']) {
    const names = P.fieldsFor(kind).flatMap((s) => s.fields);
    assert.ok(names.length > 0);
    for (const n of names) {
      const spec = STYLE_NAMES.get(n);
      assert.ok(spec, `${n} は名簿にある`);
      assert.ok(!spec.使える部品 || spec.使える部品 === kind, `${kind} に ${n} は出ない`);
    }
    assert.equal(new Set(names).size, names.length);
  }
  const has = (k, n) => P.fieldsFor(k).some((s) => s.fields.includes(n));
  assert.ok(has('box', '並び') && has('box', 'すき間'));
  assert.ok(!has('text', '並び') && !has('button', '折り返し') && !has('image', 'すき間'));
  assert.ok(has('image', 'はめ方') && !has('text', 'はめ方'));
  assert.ok(!has('image', '字の大きさ') && !has('image', '字の色') && has('text', '字の大きさ') && has('button', '字の色'));
  assert.ok(P.fieldsFor('box').flatMap((s) => s.fields).includes('背景'));
  // 位置・幅・高さは props-place.js の持ち分(ここには出さない)
  for (const k of ['box', 'text', 'image', 'button']) for (const n of ['位置', '幅', '高さ', '置く所']) assert.ok(!has(k, n), `${k} に ${n} は出ない`);
});

test('U12-3: 範囲の外の値は断る(字 13・境目 14/13・120/121・余白 400/401・丸み・すき間・行の高さ・色)。断る文は words の物', () => {
  const ok = (kind, n, v) => assert.equal(P.checkStyleValue(kind, n, v).ok, true, `${n}=${J(v)}`);
  const ng = (kind, n, v) => { const r = P.checkStyleValue(kind, n, v); assert.equal(r.ok, false, `${n}=${J(v)}`); assert.ok(r.text && r.text.length > 4); return r.text; };
  assert.match(ng('text', '字の大きさ', 13), /14 から 120/);
  ok('text', '字の大きさ', 14); ok('text', '字の大きさ', 120); ng('text', '字の大きさ', 121); ng('text', '字の大きさ', 1.5);
  ok('box', '余白', [0, 0, 0, 400]); assert.match(ng('box', '余白', [0, 0, 0, 401]), /0 から 400/); ng('box', '余白', [0, 0, 0]);
  ok('box', '丸み', 200); ng('box', '丸み', 201); ng('box', '丸み', -1);
  ok('box', 'すき間', 0); ng('box', 'すき間', 201);
  ok('text', '行の高さ', 100); ng('text', '行の高さ', 99); ok('text', '行の高さ', 300); ng('text', '行の高さ', 301);
  ok('box', '背景', '#AABBCC'); ng('box', '背景', 'red'); ng('box', '背景', 'url(x)'); ng('box', '背景', '#12345');
  ok('box', '幅', 10); ng('box', '幅', 9); ok('box', '幅', 2000); ng('box', '幅', 2001); ok('box', '幅', '100%'); ng('box', '幅', '9%'); ng('box', '幅', '101%'); ok('box', '幅', 'いっぱい');
  ng('text', '字の太さ', 600); ok('text', '字の太さ', 700);
  ng('text', '並び', '横'); // 文字には並びが無い
  // 自由な CSS は入らない
  ng('text', '字の形', 'Arial; color:red'); ng('box', '背景', '#000000;}');
  // 断る文は words.mjs の文と同じ(JS に日本語を書かない)
  assert.equal(P.checkStyleValue('text', '字の大きさ', 13).text, NOTICE_FNS.lkRange[0](14, 120));
  assert.equal(P.checkStyleValue('box', '背景', 'red').text, NOTICES.lkBadValue);
  // ずらす
  const sh = (k, v) => P.checkShiftValue(k, v);
  assert.equal(sh('横', 400).ok, true); assert.equal(sh('横', -400).ok, true);
  const r401 = sh('横', 401); assert.equal(r401.ok, false); assert.match(r401.text, /-400 から 400/);
  assert.equal(sh('縦', -401).ok, false); assert.equal(sh('重なり', 10).ok, true); assert.equal(sh('重なり', -10).ok, true); assert.equal(sh('重なり', 11).ok, false); assert.equal(sh('重なり', 0.5).ok, false);
  assert.match(sh('重なり', 11).text, /-10 から 10/);
});

test('U12-3: リンクは https:// か mailto: だけ(javascript: は断る)・字と説明と絵の確かめ', () => {
  const s = site();
  const c = (id, key, v) => P.checkContentValue(s, el(s, id), key, v);
  assert.equal(c('e2', 'リンク', { 外: 'javascript:alert(1)' }).ok, false);
  assert.equal(c('e2', 'リンク', { 外: 'javascript:alert(1)' }).text, NOTICES.lkBadLink);
  assert.equal(c('e2', 'リンク', { 外: 'http://example.com' }).ok, false);
  assert.equal(c('e2', 'リンク', { 外: 'https://example.com/a' }).ok, true);
  assert.equal(c('e3', 'リンク', { 外: 'mailto:a@example.com' }).ok, true);
  assert.equal(c('e3', 'リンク', { ページ: 'p2' }).ok, true);
  assert.equal(c('e3', 'リンク', { 箱: 'e5' }).ok, true);
  assert.equal(c('e3', 'リンク', null).ok, true);
  assert.equal(c('e3', 'リンク', { 外: 'https://a', ページ: 'p2' }).ok, false);
  assert.equal(c('e4', 'リンク', { ページ: 'p2' }).ok, false); // 絵にはリンクの欄が無い
  assert.equal(c('e5', 'リンク', { ページ: 'p2' }).ok, false);
  assert.equal(c('e2', '字', 'あ'.repeat(LIMITS.字数)).ok, true);
  assert.equal(c('e2', '字', 'あ'.repeat(LIMITS.字数 + 1)).ok, false);
  assert.equal(c('e2', '字', 'a\u0007b').ok, false);
  assert.equal(c('e5', '字', 'x').ok, false);
  assert.equal(c('e2', '見出しの段', 'h1').ok, true); assert.equal(c('e2', '見出しの段', 'h4').ok, false); assert.equal(c('e3', '見出しの段', 'h1').ok, false);
  assert.equal(c('e4', '説明', 'あ'.repeat(LIMITS.説明字数)).ok, true); assert.equal(c('e4', '説明', 'あ'.repeat(LIMITS.説明字数 + 1)).ok, false); assert.equal(c('e2', '説明', 'x').ok, false);
  assert.equal(c('e4', '絵', 'a1').ok, true); assert.equal(c('e4', '絵', 'zz').ok, false);
});

test('整数の読み取り(全角・マイナス・空・変な字)', () => {
  assert.deepEqual(P.parseIntText('12'), { ok: true, n: 12 });
  assert.deepEqual(P.parseIntText(' １４ '), { ok: true, n: 14 });
  assert.deepEqual(P.parseIntText('−24'), { ok: true, n: -24 });
  assert.equal(P.parseIntText('').empty, true);
  for (const bad of ['1.5', 'abc', '1e3', '--1', '１２３４５６７８９０']) { const r = P.parseIntText(bad); assert.equal(r.ok, false, bad); assert.equal(r.text, NOTICES.lkBadInt); }
  assert.equal(P.normalizeColor('aabbcc'), '#aabbcc'); assert.equal(P.normalizeColor('#AABBCC'), '#AABBCC'); assert.equal(P.normalizeColor('red'), 'red');
});

test('U14-2: PC で入れた値はタブレット・スマホにも見える。スマホで変えた値はスマホだけに残る(PC・タブレットの差 0)', () => {
  const s = site();
  const h = createHistory(s);
  assert.equal(run(h, 'e2', (e) => P.setStyle(e, 'pc', '字の大きさ', 32)), true);
  const pcTabBefore = J([P.effectiveValue(el(h.get(), 'e2'), 'pc', '字の大きさ'), P.effectiveValue(el(h.get(), 'e2'), 'tablet', '字の大きさ')]);
  assert.equal(run(h, 'e2', (e) => P.setStyle(e, 'phone', '字の大きさ', 22)), true);
  const now = h.get();
  const e = el(now, 'e2');
  assert.equal(P.effectiveValue(e, 'pc', '字の大きさ'), 32);
  assert.equal(P.effectiveValue(e, 'tablet', '字の大きさ'), 32);
  assert.equal(P.effectiveValue(e, 'phone', '字の大きさ'), 22);
  assert.deepEqual(e.見た目, { pc: { 字の大きさ: 32 }, phone: { 字の大きさ: 22 } });
  assert.equal(checkSite(now).ok, true, J(checkSite(now).errors));
  assert.equal(J([P.effectiveValue(e, 'pc', '字の大きさ'), P.effectiveValue(e, 'tablet', '字の大きさ')]), pcTabBefore);
});

test('U14-2: タブレットで変えてもスマホは受け継ぐ(スマホは「タブレットとの違いだけ」)', () => {
  const s = site();
  const e = el(s, 'e2');
  P.setStyle(e, 'pc', '字の大きさ', 32);
  P.setStyle(e, 'tablet', '字の大きさ', 28);
  assert.equal(P.effectiveValue(e, 'phone', '字の大きさ'), 28);
  assert.equal(P.ownValue(e, 'phone', '字の大きさ'), undefined);
  P.setStyle(e, 'phone', '字の大きさ', 32);
  assert.equal(P.ownValue(e, 'phone', '字の大きさ'), 32);
});

test('U14-3: 上の幅と同じ値を入れると差分が消える・「上の幅に戻す」で 1 つ上の幅の値に戻る', () => {
  const s = site();
  const e = el(s, 'e2');
  P.setStyle(e, 'pc', '字の大きさ', 32);
  P.setStyle(e, 'phone', '字の大きさ', 22);
  P.setStyle(e, 'phone', '字の大きさ', 32); // PC(=タブレット)と同じ
  assert.equal(P.ownValue(e, 'phone', '字の大きさ'), undefined);
  assert.equal(e.見た目.phone, undefined, '空の幅の入れ物は残さない');
  P.setStyle(e, 'tablet', '字の大きさ', 28);
  P.setStyle(e, 'phone', '字の大きさ', 20);
  P.setStyle(e, 'phone', '字の大きさ', undefined);
  assert.equal(P.effectiveValue(e, 'phone', '字の大きさ'), 28);
  P.setStyle(e, 'tablet', '字の大きさ', undefined);
  assert.equal(P.effectiveValue(e, 'tablet', '字の大きさ'), 32);
  P.setStyle(e, 'pc', '字の大きさ', undefined);
  assert.equal(e.見た目, undefined, '全部消えたら見た目ごと無い');
});

test('U14-4: PC で直す時、下の幅に別の値があれば見つかり、「同じにする」で差分が消える', () => {
  const s = site();
  const e = el(s, 'e2');
  P.setStyle(e, 'pc', '字の大きさ', 32);
  P.setStyle(e, 'phone', '字の大きさ', 22);
  P.setStyle(e, 'pc', '字の大きさ', 40);
  const d = P.lowerDiffs(e, 'pc', (x, w) => P.ownValue(x, w, '字の大きさ'));
  assert.deepEqual(d, [{ width: 'phone', value: 22 }]);
  assert.equal(P.showValue(d[0].value), '22');
  P.setStyle(e, 'phone', '字の大きさ', P.effectiveValue(e, 'pc', '字の大きさ'));
  assert.equal(P.ownValue(e, 'phone', '字の大きさ'), undefined);
  assert.equal(P.effectiveValue(e, 'phone', '字の大きさ'), 40);
  assert.deepEqual(P.lowerDiffs(e, 'pc', (x, w) => P.ownValue(x, w, '字の大きさ')), []);
  P.setStyle(e, 'tablet', '字の大きさ', 30); P.setStyle(e, 'phone', '字の大きさ', 20);
  assert.deepEqual(P.lowerDiffs(e, 'tablet', (x, w) => P.ownValue(x, w, '字の大きさ')).map((x) => x.width), ['phone']);
  assert.deepEqual(P.lowerDiffs(e, 'phone', (x, w) => P.ownValue(x, w, '字の大きさ')), []);
});

test('U14-4: 四方の値(余白)・文字列(並び)も、差分の入れ方が同じ', () => {
  const s = site();
  const e = el(s, 'e5');
  P.setStyle(e, 'pc', '余白', [10, 10, 10, 10]);
  P.setStyle(e, 'phone', '余白', [10, 10, 10, 10]);
  assert.equal(P.ownValue(e, 'phone', '余白'), undefined);
  P.setStyle(e, 'phone', '余白', [4, 4, 4, 4]);
  assert.deepEqual(e.見た目.phone.余白, [4, 4, 4, 4]);
  P.setStyle(e, 'pc', '並び', '横'); P.setStyle(e, 'phone', '並び', '縦');
  assert.equal(P.showValue(P.ownValue(e, 'phone', '並び')), '縦');
  assert.equal(P.showValue([1, 2, 3, 4]), '1 2 3 4');
  assert.equal(P.showValue(700), NAMES.lkW700);
  assert.equal(checkSite(s).ok, true, J(checkSite(s).errors));
});

test('U13-1: ずらす。矢印 3 回で 3・Shift+矢印 2 回で 20・欄に 40 で 40(同じ値が入る)', () => {
  const s = site();
  const h = createHistory(s);
  for (let i = 0; i < 3; i++) {
    const r = P.nudgeShift(el(h.get(), 'e2'), 'pc', { 横: 1 });
    assert.equal(r.ok, true);
    run(h, 'e2', (e) => P.applyShiftValues(e, 'pc', r.values), { まとめ: undefined });
  }
  assert.equal(P.shiftEffective(el(h.get(), 'e2'), 'pc', '横'), 3);
  assert.equal(h.counts().戻せる, 3);
  for (let i = 0; i < 2; i++) {
    const r = P.nudgeShift(el(h.get(), 'e2'), 'pc', { 縦: 10 });
    run(h, 'e2', (e) => P.applyShiftValues(e, 'pc', r.values));
  }
  assert.equal(P.shiftEffective(el(h.get(), 'e2'), 'pc', '縦'), 20);
  run(h, 'e2', (e) => P.setShiftKey(e, 'pc', '横', 40));
  assert.equal(P.shiftEffective(el(h.get(), 'e2'), 'pc', '横'), 40);
  assert.deepEqual(el(h.get(), 'e2').見た目.pc.ずらす, { 横: 40, 縦: 20 });
  assert.equal(checkSite(h.get()).ok, true);
});

test('U13-1: 続けて押している間(同じ まとめ)は履歴 1 回・閉じると次は別の 1 回', () => {
  const s = site();
  const h = createHistory(s);
  for (let i = 0; i < 5; i++) run(h, 'e2', (e) => P.setShiftKey(e, 'pc', '横', i + 1), { まとめ: 'props:e2:ずらす-矢印:pc' });
  h.close();
  assert.equal(h.counts().戻せる, 1);
  assert.equal(P.shiftEffective(el(h.get(), 'e2'), 'pc', '横'), 5);
  h.undo();
  assert.equal(P.shiftEffective(el(h.get(), 'e2'), 'pc', '横'), 0);
});

test('2-2: 1 字ずつ打っても、欄を出る(閉じる)まで履歴 1 回', () => {
  const s = site();
  const h = createHistory(s);
  let text = '';
  for (const ch of 'いらっしゃいませ') { text += ch; run(h, 'e2', (e) => P.setContent(e, '字', text), { まとめ: 'props:e2:中身-字:pc' }); }
  h.close();
  assert.equal(h.counts().戻せる, 1);
  assert.equal(el(h.get(), 'e2').中身.字, 'いらっしゃいませ');
  run(h, 'e2', (e) => P.setStyle(e, 'pc', '字の大きさ', 20), { まとめ: 'props:e2:字の大きさ:pc' });
  run(h, 'e2', (e) => P.setStyle(e, 'pc', '字の大きさ', 21), { まとめ: 'props:e2:字の大きさ:pc' });
  h.close();
  assert.equal(h.counts().戻せる, 2);
});

test('U13-4: 範囲の外(401・−401・重なり 11)は断る。矢印でも、400 から 1 足すと断って値は変わらない', () => {
  const s = site();
  const e = el(s, 'e2');
  P.setShiftKey(e, 'pc', '横', 400);
  const r = P.nudgeShift(e, 'pc', { 横: 1 });
  assert.equal(r.ok, false); assert.match(r.text, /-400 から 400/);
  assert.equal(P.shiftEffective(e, 'pc', '横'), 400);
  assert.equal(P.nudgeShift(e, 'pc', { 横: -1 }).ok, true);
  const f = el(s, 'e3');
  P.setShiftKey(f, 'pc', '重なり', 10);
  assert.equal(P.nudgeShift(f, 'pc', { 重なり: 1 }).ok, false);
  assert.match(P.nudgeShift(f, 'pc', { 重なり: 1 }).text, /-10 から 10/);
  P.setShiftKey(f, 'pc', '重なり', -10);
  assert.equal(P.nudgeShift(f, 'pc', { 重なり: -1 }).ok, false);
});

test('U13-2: 前へ・後ろへで重なりの順が入れかわる(2 つの物で上下が逆になる)', () => {
  const s = site();
  const a = el(s, 'e2'); const b = el(s, 'e3');
  P.applyShiftValues(a, 'pc', P.nudgeShift(a, 'pc', { 重なり: 1 }).values);
  assert.ok(P.shiftEffective(a, 'pc', '重なり') > P.shiftEffective(b, 'pc', '重なり'));
  P.applyShiftValues(b, 'pc', P.nudgeShift(b, 'pc', { 重なり: 2 }).values);
  assert.ok(P.shiftEffective(a, 'pc', '重なり') < P.shiftEffective(b, 'pc', '重なり'));
  const out = renderCss(s);
  assert.match(out, /\.e2\b[^}]*z-index:1\b/);
  assert.match(out, /\.e3\b[^}]*z-index:2\b/);
});

test('U14-5: 「この幅ではずらさない」で、その幅のずれが 0 になり、ほかの幅は変わらない', () => {
  const s = site();
  const e = el(s, 'e2');
  P.setShiftKey(e, 'pc', '横', -24); P.setShiftKey(e, 'pc', '縦', 12); P.setShiftKey(e, 'pc', '重なり', 1);
  const pcBefore = J(e.見た目.pc);
  P.clearShift(e, 'phone');
  assert.deepEqual(e.見た目.phone.ずらす, { 横: 0, 縦: 0, 重なり: 0 });
  assert.equal(P.shiftEffective(e, 'phone', '横'), 0);
  assert.equal(P.shiftEffective(e, 'tablet', '横'), -24);
  assert.equal(J(e.見た目.pc), pcBefore);
  assert.equal(checkSite(s).ok, true, J(checkSite(s).errors));
  P.clearShift(e, 'phone'); assert.deepEqual(e.見た目.phone.ずらす, { 横: 0, 縦: 0, 重なり: 0 });
  P.clearShift(e, 'pc');
  assert.equal(e.見た目.pc, undefined);
  const f = el(s, 'e3'); P.clearShift(f, 'phone'); assert.equal(f.見た目, undefined);
  P.setShiftKey(e, 'pc', '横', 50);
  P.setShiftKey(e, 'phone', '横', undefined);
  assert.equal(P.shiftEffective(e, 'phone', '横'), 50);
});

test('U14-5: ずらす 3 つは別々に差分になる(横だけスマホで別)・「同じにする」', () => {
  const s = site();
  const e = el(s, 'e2');
  P.setShiftKey(e, 'pc', '横', -24); P.setShiftKey(e, 'pc', '縦', 12);
  P.setShiftKey(e, 'phone', '横', 0);
  assert.deepEqual(e.見た目.phone.ずらす, { 横: 0 });
  assert.equal(P.shiftEffective(e, 'phone', '縦'), 12);
  assert.deepEqual(P.lowerDiffs(e, 'pc', (x, w) => P.shiftOwn(x, w, '横')), [{ width: 'phone', value: 0 }]);
  P.setShiftKey(e, 'phone', '横', P.shiftEffective(e, 'pc', '横'));
  assert.equal(P.shiftOwn(e, 'phone', '横'), undefined);
  assert.equal(e.見た目.phone, undefined);
  assert.deepEqual(e.見た目.pc.ずらす, { 横: -24, 縦: 12 });
});

test('U14-5: はみ出して切れそうかの目安(数だけで見る)', () => {
  const s = site();
  const e = el(s, 'e2');
  P.setShiftKey(e, 'pc', '横', 400);
  assert.equal(P.maybeClipped(e, 'pc', 1280), false);
  assert.equal(P.maybeClipped(e, 'phone', 390), true);
  P.setShiftKey(e, 'phone', '横', 0);
  assert.equal(P.maybeClipped(e, 'phone', 390), false);
  P.setShiftKey(e, 'phone', '横', 100); P.setStyle(e, 'pc', '幅', 300);
  assert.equal(P.maybeClipped(e, 'phone', 390), true); // 100 + 300 > 390
});

test('文字・ボタンの字・見出しの段・リンク先・絵の説明と絵を変えられ、サイトの形の確かめを通る', () => {
  const s = site();
  const h = createHistory(s);
  run(h, 'e2', (e) => P.setContent(e, '字', '<b>いらっしゃい</b>'));
  run(h, 'e2', (e) => P.setContent(e, '見出しの段', 'h1'));
  run(h, 'e2', (e) => P.setContent(e, 'リンク', { ページ: 'p2' }));
  run(h, 'e3', (e) => P.setContent(e, '字', 'もっと見る'));
  run(h, 'e3', (e) => P.setContent(e, 'リンク', { 外: 'https://example.com/' }));
  run(h, 'e4', (e) => P.setContent(e, '説明', '店の外の写真'));
  const now = h.get();
  assert.equal(el(now, 'e2').中身.字, '<b>いらっしゃい</b>', '字はそのまま持つ(画面には textContent で出す)');
  assert.deepEqual(el(now, 'e3').中身, { 字: 'もっと見る', リンク: { 外: 'https://example.com/' } });
  assert.equal(el(now, 'e4').中身.説明, '店の外の写真');
  assert.equal(checkSite(now).ok, true, J(checkSite(now).errors));
  run(h, 'e2', (e) => P.setContent(e, 'リンク', null));
  assert.equal('リンク' in el(h.get(), 'e2').中身, false);
});

test('命令の形: 変わらない値は履歴に積まない・戻すと元の形・サイトの形の確かめを通る', () => {
  const s = site();
  const h = createHistory(s);
  assert.equal(run(h, 'e2', (e) => P.setStyle(e, 'pc', '字の大きさ', 32)), true);
  assert.equal(run(h, 'e2', (e) => P.setStyle(e, 'pc', '字の大きさ', 32)), false);
  assert.equal(run(h, 'e2', (e) => P.setStyle(e, 'phone', '字の大きさ', 32)), false); // 上と同じ=差分なし=変わらない
  assert.equal(h.counts().戻せる, 1);
  h.undo();
  assert.equal(J(h.get()), J(s));
  const e = el(s, 'e2');
  const vals = { 字の色: '#AA0000', 背景: '#ffffff', 字の大きさ: 20, 字の太さ: 700, 行の高さ: 150, 字の寄せ: '中央', 字の形: '明朝', 丸み: 8, 影: '弱い', 幅: '50%', 高さ: 'いっぱい', 余白: [1, 2, 3, 4], 内余白: [0, 0, 0, 0] };
  for (const [k, v] of Object.entries(vals)) { assert.equal(P.checkStyleValue('text', k, v).ok, true, k); P.setStyle(e, 'tablet', k, v); }
  assert.equal(checkSite(s).ok, true, J(checkSite(s).errors));
});

test('見つからない物・消えた物でも落ちない', () => {
  const s = site();
  assert.equal(P.findElement(s, 'zz'), null);
  assert.equal(P.findElement(null, 'e2'), null);
  assert.equal(P.findPageOf(s, 'e90').id, 'p2');
  assert.equal(P.checkContentValue(s, null, '字', 'x').ok, false);
  assert.equal(P.mount(null), null);
});

test('画面の書き方: innerHTML・style 属性・外への通信・危ない関数を使っていない・字 14px 以上・外の字体を読まない', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public', 'v4', 'props-look.js'), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new Function|setAttribute\(\s*['"]style/.test(src), '危ない書き方');
  assert.ok(!/\bfetch\s*\(|XMLHttpRequest|WebSocket|\.style\.|\.cssText/.test(src), '通信・style');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'v4', 'props.css'), 'utf8');
  for (const m of css.matchAll(/font-size:\s*(\d+)px/g)) assert.ok(Number(m[1]) >= 14, `字 ${m[1]}px`);
  assert.ok(!/@import|url\(/.test(css));
  for (const sel of ['.pp-dot {', '.pp-btn {', '.pp-num, .pp-select']) assert.ok(css.includes(sel), sel);
  assert.match(css.match(/\.pp-dot \{[^}]*\}/)[0], /width: 44px; height: 44px/);
});

// ====================================================================
// 2) 偽の画面。作り物の DOM と、履歴につないだ作り物の studio
// ====================================================================

class FEl {
  constructor(doc, tag) {
    this.doc = doc; this.tag = tag; this.children = []; this.attrs = {}; this.listeners = {}; this.dataset = {};
    this.cls = new Set(); this.parent = null; this._text = ''; this.hidden = false; this.value = ''; this.disabled = false; this.open = false;
    Object.defineProperty(this, 'innerHTML', { set() { throw new Error('innerHTML は使わない'); }, get() { return ''; } });
    this.classList = { add: (c) => this.cls.add(c), remove: (c) => this.cls.delete(c), contains: (c) => this.cls.has(c), toggle: (c, f) => { if (f === undefined ? !this.cls.has(c) : f) this.cls.add(c); else this.cls.delete(c); } };
  }
  set className(v) { this.cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get className() { return [...this.cls].join(' '); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  append(...nodes) { for (const n of nodes) { if (this.tag === 'select' && n.tag === 'option' && this.children.length === 0) this.value = n.attrs.value || ''; n.parent = this; this.children.push(n); } }
  set textContent(v) { for (const c of this.children) c.parent = null; this.children = []; this._text = String(v); if (this.tag === 'select') this.value = ''; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  dispatchEvent(ev) { for (const f of this.listeners[ev.type] || []) f(ev); return true; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  focus() { this.doc.activeElement = this; }
  find(pred, out = []) { for (const c of this.children) { if (pred(c)) out.push(c); c.find(pred, out); } return out; }
}
function fakeDoc() {
  const doc = { activeElement: null, createElement: (t) => new FEl(doc, t), createElementNS: (ns, t) => new FEl(doc, t) };
  return doc;
}
const type = (input, text) => { input.value = text; input.dispatchEvent(new Event('input')); };
const fire = (node, t) => node.dispatchEvent(new Event(t));

function makeStudio({ sel = 'e2', width = 'pc', readOnly = false, host = null, s = site() } = {}) {
  const h = createHistory(s);
  const listeners = new Set();
  const emit = (e) => { for (const f of [...listeners]) f(e); };
  let selected = sel;
  let kind = width;
  const added = [];
  h.subscribe((e) => { if (e.種類 === 'close') return; emit({ type: 'site' }); });
  const studio = {
    site: { read: () => h.get() },
    change(fn, opt = {}) { // app.js の studio.change と同じ形(group → まとめ・checkSite を通らない形は積まない)
      const before = h.get();
      let refused = null;
      const o = {};
      if (typeof opt.group === 'string' && opt.group) o.まとめ = opt.group;
      const changed = h.apply((draft) => { const r = fn(draft); const next = r === undefined ? draft : r; const c = checkSite(next); if (!c.ok) { refused = c.errors; return before; } return next; }, o);
      return { ok: refused === null, changed, errors: refused || [] };
    },
    closeGroup: () => h.close(),
    selected: () => selected,
    width: () => ({ kind, px: { pc: 1280, tablet: 768, phone: 390 }[kind], zoom: 1 }),
    page: () => 'x',
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    get readOnly() { return readOnly; },
    css: () => true,
    right: { add: (k, node) => { added.push([k, node]); return () => {}; } },
    propsHost: host,
  };
  return { studio, h, added, setWidth(k) { kind = k; emit({ type: 'width' }); }, select(id) { selected = id; emit({ type: 'select', id }); }, emit };
}
const rowOf = (root, name) => root.find((n) => n.dataset && n.dataset.field === name)[0];
const inputOf = (row) => row.find((n) => n.tag === 'input' || n.tag === 'select' || n.tag === 'textarea')[0];
const msgOf = (row) => row.find((n) => n.dataset && n.dataset.role === 'msg')[0];
const byRole = (row, role) => row.find((n) => n.dataset && n.dataset.role === role);

test('W13-2a 入れもの: propsHost があればその中へ・無ければ右の欄に「look」の面を作る', () => {
  const doc = fakeDoc();
  const own = makeStudio();
  P.mount(own.studio, doc);
  assert.equal(own.added.length, 1);
  assert.equal(own.added[0][0], 'look');
  assert.ok(Object.hasOwn(NAMES, 'look'));
  const host = new FEl(doc, 'div');
  const hosted = makeStudio({ host });
  P.mount(hosted.studio, doc);
  assert.equal(hosted.added.length, 0);
  assert.equal(host.children.length, 1);
  assert.equal(host.children[0].dataset.pp, 'look');
});

test('W13-2b 種類ごとに出す欄が違う・欄の名前は 6 字まで・説明の文を置かない', () => {
  const doc = fakeDoc();
  const names = (id) => { const m = makeStudio({ sel: id }); const r = P.mount(m.studio, doc); void r; const root = m.added[0][1]; return root.find((n) => n.dataset && n.dataset.field).map((n) => n.dataset.field); };
  const text = names('e2'); const btn = names('e3'); const img = names('e4'); const box = names('e5');
  assert.ok(text.includes('字の大きさ') && text.includes('字の色') && text.includes('content/lkLink') && text.includes('content/lkHeading') && text.includes('ずらす/横'));
  assert.ok(!text.includes('並び') && !text.includes('はめ方'));
  assert.ok(btn.includes('字の色') && btn.includes('content/lkLink') && !btn.includes('content/lkHeading'));
  assert.ok(img.includes('はめ方') && img.includes('content/image') && img.includes('content/lkAlt') && !img.includes('字の大きさ') && !img.includes('すき間'));
  assert.ok(box.includes('並び') && box.includes('背景') && box.includes('丸み') && box.includes('影') && box.includes('余白') && box.includes('字の大きさ'), '箱にも字の欄が出る(中の字に受け継ぐ。今の画面と同じ)');
  // 見出し・ラベルに出る字は全部 words の名前(6 字まで)
  const m = makeStudio({ sel: 'e5' }); P.mount(m.studio, doc);
  const labels = m.added[0][1].find((n) => n.tag === 'label' || (n.tag === 'summary')).map((n) => n.textContent);
  assert.ok(labels.length >= 8);
  for (const t of labels) assert.ok([...t].length <= 6 && t.length > 0, `名前 ${t}`);
  const hints = m.added[0][1].find((n) => n.tag === 'p' && !n.hidden).map((n) => n.textContent);
  for (const t of hints) assert.ok([...t].length <= 30, `文 ${t}`);
});

test('W13-2c 数の欄: 打つ間は履歴 1 回(group)・欄を出ると閉じる・範囲の外と変な字は断って積まない', () => {
  const doc = fakeDoc();
  const m = makeStudio();
  P.mount(m.studio, doc);
  const root = m.added[0][1];
  const row = rowOf(root, '字の大きさ');
  const input = inputOf(row);
  for (const t of ['2', '20', '21', '22']) type(input, t); // 2 は範囲の外=断る・20〜22 は入る
  assert.equal(el(m.h.get(), 'e2').見た目.pc.字の大きさ, 22);
  fire(input, 'blur');
  assert.equal(m.h.counts().戻せる, 1, '打つ間は 1 回');
  type(input, '13');
  assert.equal(msgOf(row).hidden, false);
  assert.equal(msgOf(row).textContent, NOTICE_FNS.lkRange[0](14, 120));
  assert.equal(el(m.h.get(), 'e2').見た目.pc.字の大きさ, 22, '断った値は入らない');
  type(input, 'abc');
  assert.equal(msgOf(row).textContent, NOTICES.lkBadInt);
  type(input, '121'); assert.equal(msgOf(row).hidden, false);
  type(input, '120'); assert.equal(msgOf(row).hidden, true); fire(input, 'blur');
  assert.equal(el(m.h.get(), 'e2').見た目.pc.字の大きさ, 120);
  assert.equal(m.h.counts().戻せる, 2);
  assert.equal(checkSite(m.h.get()).ok, true);
});

test('W13-2d 色の欄: 打つ間は 1 回・#RRGGBB だけ入る・色の窓も同じ・赤い字(red)は断る', () => {
  const doc = fakeDoc();
  const m = makeStudio({ sel: 'e5' });
  P.mount(m.studio, doc);
  const row = rowOf(m.added[0][1], '背景');
  const [hex, pick] = row.find((n) => n.tag === 'input');
  type(hex, '#AA'); type(hex, '#AABBCC');
  assert.equal(el(m.h.get(), 'e5').見た目.pc.背景, '#AABBCC');
  type(hex, '#DDEEFF'); fire(hex, 'change');
  assert.equal(m.h.counts().戻せる, 1);
  type(hex, 'red'); fire(hex, 'change');
  assert.equal(msgOf(row).textContent, NOTICES.lkBadColor);
  assert.equal(el(m.h.get(), 'e5').見た目.pc.背景, '#DDEEFF');
  pick.value = '#112233'; fire(pick, 'input'); fire(pick, 'change');
  assert.equal(el(m.h.get(), 'e5').見た目.pc.背景, '#112233');
  assert.equal(m.h.counts().戻せる, 2);
});

test('W13-2e 余白は 4 つの欄・選ぶ欄(影・字の太さ)・指定なしで消える', () => {
  const doc = fakeDoc();
  const m = makeStudio({ sel: 'e5' });
  P.mount(m.studio, doc);
  const root = m.added[0][1];
  const edges = rowOf(root, '余白').find((n) => n.tag === 'input');
  assert.equal(edges.length, 4);
  type(edges[0], '10'); type(edges[1], '20');
  assert.deepEqual(el(m.h.get(), 'e5').見た目.pc.余白, [10, 20, 0, 0]);
  type(edges[3], '401'); assert.equal(msgOf(rowOf(root, '余白')).hidden, false);
  assert.deepEqual(el(m.h.get(), 'e5').見た目.pc.余白, [10, 20, 0, 0]);
  const shadow = inputOf(rowOf(root, '影'));
  shadow.value = '1'; fire(shadow, 'change');
  assert.equal(el(m.h.get(), 'e5').見た目.pc.影, STYLE_NAMES.get('影').選べる物[1]);
  shadow.value = ''; fire(shadow, 'change');
  assert.equal(el(m.h.get(), 'e5').見た目.pc.影, undefined);
  const w = makeStudio({ sel: 'e2' }); P.mount(w.studio, doc);
  const weight = inputOf(rowOf(w.added[0][1], '字の太さ'));
  assert.equal(weight.children.length, 5);
  assert.deepEqual(weight.children.map((o) => o.textContent), [NAMES.lkUnset, NAMES.lkW300, NAMES.lkW400, NAMES.lkW500, NAMES.lkW700]);
});

test('W13-2f 幅の差分: スマホで変えた欄に点が出る・点を押して「上の幅に戻す」・戻す 1 回で元(やり直しで差分が戻る)', () => {
  const doc = fakeDoc();
  const m = makeStudio();
  P.mount(m.studio, doc);
  const root = () => m.added[0][1];
  type(inputOf(rowOf(root(), '字の大きさ')), '32'); fire(inputOf(rowOf(root(), '字の大きさ')), 'blur');
  assert.equal(byRole(rowOf(root(), '字の大きさ'), 'dot')[0].hidden, true, 'PC で入れただけでは点は出ない');
  m.setWidth('phone');
  assert.ok(root().find((n) => n.cls.has('pp-hint')).some((n) => n.textContent === NOTICE_FNS.widthOnly[0]('phone')));
  let row = rowOf(root(), '字の大きさ');
  assert.equal(inputOf(row).value, '32', 'スマホは PC の値を受け継いで見せる');
  assert.equal(byRole(row, 'dot')[0].hidden, true);
  type(inputOf(row), '22'); fire(inputOf(row), 'blur');
  row = rowOf(root(), '字の大きさ');
  const dot = byRole(row, 'dot')[0];
  assert.equal(dot.hidden, false); assert.equal(dot.dataset.state, 'diff'); assert.ok(row.cls.has('pp-diff'));
  assert.equal(dot.attrs['aria-label'], NAMES.resetWidth);
  assert.equal(byRole(row, 'pop')[0].hidden, true);
  fire(dot, 'click');
  assert.equal(byRole(row, 'pop')[0].hidden, false);
  const reset = byRole(row, 'reset')[0];
  assert.ok(reset && reset.textContent.includes(NAMES.resetWidth));
  const before = J(m.h.get());
  fire(reset, 'click');
  const e = el(m.h.get(), 'e2');
  assert.equal(P.ownValue(e, 'phone', '字の大きさ'), undefined);
  assert.equal(P.effectiveValue(e, 'phone', '字の大きさ'), 32);
  assert.equal(P.effectiveValue(e, 'pc', '字の大きさ'), 32);
  assert.equal(byRole(rowOf(root(), '字の大きさ'), 'dot')[0].hidden, true, '戻したら点が消える');
  // 戻す 1 回で、戻す前の形(差分あり)に戻る
  m.h.undo();
  assert.equal(J(m.h.get()), before);
  assert.equal(P.ownValue(el(m.h.get(), 'e2'), 'phone', '字の大きさ'), 22);
});

test('W13-2g 幅の差分: PC で見ると、スマホに別の値がある欄に点が出て「同じにする」で差分が消える・タブレットは PC の値を受け継ぐ', () => {
  const doc = fakeDoc();
  const m = makeStudio();
  P.mount(m.studio, doc);
  const root = () => m.added[0][1];
  type(inputOf(rowOf(root(), '字の大きさ')), '32'); fire(inputOf(rowOf(root(), '字の大きさ')), 'blur');
  m.setWidth('phone');
  type(inputOf(rowOf(root(), '字の大きさ')), '22'); fire(inputOf(rowOf(root(), '字の大きさ')), 'blur');
  m.setWidth('pc');
  let row = rowOf(root(), '字の大きさ');
  const dot = byRole(row, 'dot')[0];
  assert.equal(dot.hidden, false); assert.equal(dot.dataset.state, 'low');
  assert.ok(!row.cls.has('pp-diff'));
  fire(dot, 'click');
  const same = byRole(row, 'same');
  assert.equal(same.length, 1); assert.equal(same[0].dataset.width, 'phone');
  assert.equal(same[0].textContent, `${NAMES.phone} ${NAMES.lkSame}`);
  fire(same[0], 'click');
  assert.equal(P.ownValue(el(m.h.get(), 'e2'), 'phone', '字の大きさ'), undefined);
  assert.equal(P.effectiveValue(el(m.h.get(), 'e2'), 'phone', '字の大きさ'), 32);
  m.setWidth('tablet');
  assert.equal(inputOf(rowOf(root(), '字の大きさ')).value, '32');
  assert.equal(byRole(rowOf(root(), '字の大きさ'), 'dot')[0].hidden, true);
});

test('W13-2h 中身: リンク(外は https か mailto だけ・ページ・消す)・見出しの段・絵・絵の説明', () => {
  const doc = fakeDoc();
  const m = makeStudio({ sel: 'e2' });
  P.mount(m.studio, doc);
  const root = () => m.added[0][1];
  const link = rowOf(root(), 'content/lkLink');
  const [kind, target, url] = link.find((n) => n.tag === 'select' || n.tag === 'input');
  kind.value = 'ext'; fire(kind, 'change');
  type(url, 'javascript:alert(1)'); fire(url, 'change');
  assert.equal(msgOf(link).textContent, NOTICES.lkBadLink);
  assert.equal(el(m.h.get(), 'e2').中身.リンク, undefined);
  type(url, 'https://example.com/'); fire(url, 'change');
  assert.deepEqual(el(m.h.get(), 'e2').中身.リンク, { 外: 'https://example.com/' });
  kind.value = 'page'; fire(kind, 'change');
  assert.deepEqual(el(m.h.get(), 'e2').中身.リンク, { ページ: target.value });
  kind.value = 'none'; fire(kind, 'change');
  assert.equal(el(m.h.get(), 'e2').中身.リンク, undefined);
  const heading = inputOf(rowOf(root(), 'content/lkHeading'));
  heading.value = 'h1'; fire(heading, 'change');
  assert.equal(el(m.h.get(), 'e2').中身.見出しの段, 'h1');
  const text = inputOf(rowOf(root(), 'content/lkText'));
  for (const t of ['あ', 'あい', 'あいう']) type(text, t);
  fire(text, 'blur');
  const c = m.h.counts().戻せる;
  assert.equal(el(m.h.get(), 'e2').中身.字, 'あいう');
  m.h.undo();
  assert.equal(el(m.h.get(), 'e2').中身.字, 'こんにちは', '字は 1 回で戻る');
  assert.ok(c >= 1);
  // 絵
  const im = makeStudio({ sel: 'e4' }); P.mount(im.studio, doc);
  const alt = rowOf(im.added[0][1], 'content/lkAlt');
  assert.equal(msgOf(alt).textContent, NOTICES.lkAltEmpty);
  type(inputOf(alt), '店の外の写真'); fire(inputOf(alt), 'blur');
  assert.equal(el(im.h.get(), 'e4').中身.説明, '店の外の写真');
  assert.equal(msgOf(alt).hidden, true);
});

test('W13-2i ずらす・重なり: 欄に 40・範囲の外は断る・前へ・後ろへ・この幅ではずらさない', () => {
  const doc = fakeDoc();
  const m = makeStudio();
  P.mount(m.studio, doc);
  const root = () => m.added[0][1];
  const x = rowOf(root(), 'ずらす/横');
  type(inputOf(x), '40'); fire(inputOf(x), 'blur');
  assert.equal(P.shiftEffective(el(m.h.get(), 'e2'), 'pc', '横'), 40);
  type(inputOf(x), '401');
  assert.match(msgOf(x).textContent, /-400 から 400/);
  assert.equal(P.shiftEffective(el(m.h.get(), 'e2'), 'pc', '横'), 40);
  fire(inputOf(x), 'blur');
  assert.equal(inputOf(rowOf(root(), 'ずらす/横')).value, '40', '入らなかった値は、いまの値に戻して見せる');
  const front = byRole(root(), 'front')[0]; const back = byRole(root(), 'back')[0];
  assert.ok(front.attrs.title.startsWith(NAMES.front) && back.attrs['aria-label'].startsWith(NAMES.back));
  fire(front, 'click'); fire(front, 'click'); fire(back, 'click');
  assert.equal(P.shiftEffective(el(m.h.get(), 'e2'), 'pc', '重なり'), 1);
  const none = byRole(root(), 'noshift')[0];
  assert.equal(none.disabled, false);
  fire(none, 'click');
  assert.equal(el(m.h.get(), 'e2').見た目, undefined, 'PC でずらさないにすると、ずれは全部消える');
  assert.equal(byRole(root(), 'noshift')[0].disabled, true);
  // 切れそうな目安: スマホで横 400
  m.setWidth('phone');
  type(inputOf(rowOf(root(), 'ずらす/横')), '400'); fire(inputOf(rowOf(root(), 'ずらす/横')), 'blur');
  assert.equal(byRole(root(), 'clip')[0].hidden, false);
  assert.equal(byRole(root(), 'clip')[0].textContent, NOTICES.lkClip);
});

test('W13-2j 空・エラー・見るだけ: 何も選んでいない・見つからない・見るだけの時の画面', () => {
  const doc = fakeDoc();
  const none = makeStudio({ sel: null });
  P.mount(none.studio, doc);
  assert.equal(none.added[0][1].textContent, NOTICES.lkNoSelect);
  const gone = makeStudio({ sel: 'zz' });
  P.mount(gone.studio, doc);
  assert.equal(gone.added[0][1].textContent, NOTICES.lkNotFound);
  const host = new FEl(doc, 'div');
  const hosted = makeStudio({ sel: null, host }); P.mount(hosted.studio, doc);
  assert.equal(host.children[0].hidden, true, '入れものがある時は、空の文は入れものの持ち分');
  hosted.select('e2');
  assert.equal(host.children[0].hidden, false);
  const ro = makeStudio({ readOnly: true }); P.mount(ro.studio, doc);
  const fs = ro.added[0][1].find((n) => n.tag === 'fieldset')[0];
  assert.equal(fs.disabled, true);
  assert.ok(ro.added[0][1].textContent.includes(NOTICES.readOnly));
  // 物を選びかえると、欄が新しい物になる
  const sw = makeStudio({ sel: 'e2' }); P.mount(sw.studio, doc);
  sw.select('e5');
  assert.ok(rowOf(sw.added[0][1], '並び'));
  assert.equal(rowOf(sw.added[0][1], 'content/lkText'), undefined, '箱には字の中身が無い');
});

test('W13-2k サイトの字は textContent だけ: <b> を含む字も、そのままの字として入る・作り物の innerHTML は呼ばれない', () => {
  const doc = fakeDoc();
  const s = site(); s.ページ[0].中身.子[0].中身.字 = '<b>x</b>';
  const m = makeStudio({ s }); P.mount(m.studio, doc);
  assert.equal(inputOf(rowOf(m.added[0][1], 'content/lkText')).value, '<b>x</b>');
  const un = P.mount(makeStudio().studio, doc);
  assert.equal(typeof un.unmount, 'function');
});

// ====================================================================
// 3) 字の形の一覧(書き戻し 2 の 2-3・単位 Z5)。行の決まりは tests/z5-font-list.test.mjs
// ====================================================================
const faceBox = (root, scope) => root.find((n) => n.dataset && n.dataset.face === scope)[0];
const faceOpen = (box) => box.find((n) => n.dataset && n.dataset.role === 'face-open')[0];
const faceRows = (box) => box.find((n) => n.dataset && n.dataset.role === 'face-row');
const faceRow = (box, value) => faceRows(box).find((n) => n.dataset.value === value);
const pressed = (box) => faceRows(box).filter((n) => n.attrs['aria-pressed'] === 'true').map((n) => n.dataset.value);

test('Z5-6 字の形: 押すと一覧が開く(全部 12 行)。選ぶと値が入り、一覧は開いたまま。「サイト全体と同じ」で元に戻る。戻す 1 回で元に戻る', () => {
  const doc = fakeDoc();
  const m = makeStudio({ sel: 'e2' }); P.mount(m.studio, doc);
  const root = () => m.added[0][1];
  const row = rowOf(root(), '字の形');
  assert.equal(inputOf(row).attrs.type, 'search', '今までの select は無い(さがす欄だけ)');
  let box = faceBox(root(), 'el');
  const body = () => box.find((n) => n.dataset && n.dataset.role === 'face-body')[0];
  assert.equal(body().hidden, true, 'はじめは閉じている');
  assert.equal(faceOpen(box).textContent, NOTICES.fnSame);
  fire(faceOpen(box), 'click');
  assert.equal(body().hidden, false);
  assert.equal(faceOpen(box).attrs['aria-expanded'], 'true');
  assert.equal(faceRows(box).length, 12);
  assert.deepEqual(pressed(box), [''], '何も決めていない時は「同じ」に印');
  const before = m.h.get();
  fire(faceRow(box, 'zen-maru-gothic'), 'click');
  assert.equal(el(m.h.get(), 'e2').見た目.pc.字の形, 'zen-maru-gothic');
  assert.equal(checkSite(m.h.get()).ok, true);
  box = faceBox(root(), 'el');
  assert.equal(body().hidden, false, '選んでも開いたまま');
  assert.deepEqual(pressed(box), ['zen-maru-gothic']);
  assert.equal(faceOpen(box).textContent, 'Zen Maru Gothic');
  // 続けて、今までの字(PC の字)も選べる
  fire(faceRow(box, '明朝'), 'click');
  assert.equal(el(m.h.get(), 'e2').見た目.pc.字の形, '明朝');
  // 戻す 1 回で、1 つ前の字に戻る。一覧は開いたまま(作り直しても持ち越す)
  m.h.undo();
  assert.equal(el(m.h.get(), 'e2').見た目.pc.字の形, 'zen-maru-gothic');
  box = faceBox(root(), 'el');
  assert.equal(body().hidden, false, '戻したあとも開いたまま');
  assert.deepEqual(pressed(box), ['zen-maru-gothic']);
  // 「サイト全体と同じ」で、字の形が消える(元の形と同じ)
  fire(faceRow(box, ''), 'click');
  assert.deepEqual(m.h.get(), before, '元と同じ形');
  assert.deepEqual(pressed(faceBox(root(), 'el')), ['']);
  // 同じ行をもう一度押しても、戻すの段は増えない
  const steps = () => { let n = 0; const h2 = m.h; while (h2.canUndo()) { h2.undo(); n++; } for (let i = 0; i < n; i++) h2.redo(); return n; };
  const n0 = steps();
  fire(faceRow(faceBox(root(), 'el'), ''), 'click');
  assert.equal(steps(), n0);
});

test('Z5-7 字の形: 分類で絞る・名前でさがす・0 件の時は「見つかりません」。絞ったまま選べる', () => {
  const doc = fakeDoc();
  const m = makeStudio({ sel: 'e3' }); P.mount(m.studio, doc);
  const box = faceBox(m.added[0][1], 'el');
  fire(faceOpen(box), 'click');
  const none = box.find((n) => n.dataset && n.dataset.role === 'face-none')[0];
  const q = box.find((n) => n.dataset && n.dataset.role === 'face-q')[0];
  const cat = (name) => box.find((n) => n.dataset && n.dataset.cat === name)[0];
  assert.equal(box.find((n) => n.dataset && n.dataset.cat !== undefined).length, 7, 'すべて + 分類 6 つ');
  fire(cat('欧文'), 'click');
  assert.deepEqual(faceRows(box).map((n) => n.dataset.value), ['inter', 'montserrat']);
  assert.equal(cat('欧文').attrs['aria-pressed'], 'true');
  assert.equal(none.hidden, true);
  type(q, 'MONTS');
  assert.deepEqual(faceRows(box).map((n) => n.dataset.value), ['montserrat']);
  fire(faceRows(box)[0], 'click');
  assert.equal(el(m.h.get(), 'e3').見た目.pc.字の形, 'montserrat');
  assert.deepEqual(faceRows(box).map((n) => n.dataset.value), ['montserrat'], '選んでも、絞りはそのまま');
  type(q, 'zzz');
  assert.equal(faceRows(box).length, 0);
  assert.equal(none.hidden, false);
  assert.equal(none.textContent, NOTICES.fnNone);
  type(q, '');
  fire(cat(''), 'click');
  assert.equal(faceRows(box).length, 12);
});

test('Z5-8 サイト全体の字の形: ページのいちばん外の箱を選んだ時だけ出る。選ぶとサイトの値が入り、戻す 1 回で元に戻る。「標準」でキーごと消える', () => {
  const doc = fakeDoc();
  const s0 = site();
  const rootId = s0.ページ[0].中身.id;
  const m = makeStudio({ sel: 'e2' }); P.mount(m.studio, doc);
  const root = () => m.added[0][1];
  assert.equal(faceBox(root(), 'site'), undefined, '字の物を選んでいる時は出ない');
  m.select(rootId);
  let box = faceBox(root(), 'site');
  assert.ok(box, 'いちばん外の箱で出る');
  assert.ok(root().find((n) => n.dataset && n.dataset.group === 'siteface')[0].textContent.includes(NOTICES.fnSite));
  assert.equal(faceOpen(box).textContent, NAMES.fnStd);
  fire(faceOpen(box), 'click');
  const before = m.h.get();
  fire(faceRow(box, 'zen-old-mincho'), 'click');
  assert.equal(m.h.get().字の形, 'zen-old-mincho');
  assert.equal(checkSite(m.h.get()).ok, true);
  assert.equal(P.siteFace(m.h.get()), 'zen-old-mincho');
  assert.deepEqual(pressed(faceBox(root(), 'site')), ['zen-old-mincho']);
  // 物の字の形の「同じ」の行に、サイト全体の字の名前が出る
  m.select('e2');
  const elBox = faceBox(root(), 'el');
  fire(faceOpen(elBox), 'click');
  assert.ok(faceRow(elBox, '').textContent.includes('Zen Old Mincho'));
  // 戻す 1 回で元に戻る
  m.select(rootId);
  m.h.undo();
  assert.deepEqual(m.h.get(), before);
  assert.equal(Object.hasOwn(m.h.get(), '字の形'), false);
  box = faceBox(root(), 'site');
  assert.deepEqual(pressed(box), [''], '一覧は開いたまま、印は「標準」');
  // 「標準」= キーごと消す
  fire(faceRow(box, '等幅'), 'click');
  assert.equal(m.h.get().字の形, '等幅');
  fire(faceRow(faceBox(root(), 'site'), ''), 'click');
  assert.equal(Object.hasOwn(m.h.get(), '字の形'), false);
  // 決まりの口: 知らない値は断る
  assert.equal(P.checkSiteFace('Arial').ok, false);
  assert.equal(P.checkSiteFace(undefined).ok, true);
  // 見るだけの時は、積まない
  const ro = makeStudio({ sel: rootId, readOnly: true }); P.mount(ro.studio, doc);
  const rb = faceBox(ro.added[0][1], 'site');
  fire(faceOpen(rb), 'click');
  fire(faceRow(rb, 'montserrat'), 'click');
  assert.equal(Object.hasOwn(ro.h.get(), '字の形'), false);
});
