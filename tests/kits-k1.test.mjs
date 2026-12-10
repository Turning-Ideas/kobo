// kits-k1.test.mjs : 部品・動きのテンプレート K1(設計書 4-2 の表の 1〜5。7-3 の K1-1・K1-2。K1-3 は tests/kits-k1-browser.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newSite, checkSite, MOTION_NAMES, STYLE_NAMES } from '../public/shared/model.mjs';
import { renderSite, renderCss, renderPage } from '../public/shared/render.mjs';
import { KIT_ROWS, resolveValues } from '../public/shared/kits.mjs'; // kits.mjs から先に読む(kits-css-a.mjs と読み合うため)
import { KITS_A } from '../public/shared/kits-css-a.mjs';

const NOW = '2026-12-08T00:00:00.000Z';
const BOX = (id, 子, extra = {}) => ({ id, 種類: 'box', 中身: {}, 子, ...extra });
const T = (id, 字 = '字', extra = {}) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 'p' }, ...extra });
const BTN = (id, pc = {}) => ({ id, 種類: 'button', 中身: { 字: 'ボタン' }, 見た目: { pc } });
const IMG = (id, pc = {}) => ({ id, 種類: 'image', 中身: { 絵: '', 説明: '絵' }, 見た目: { pc } });
function withRoot(children) {
  const s = newSite('試験のサイト', { id: 's7k2m9q4x1ab', now: NOW });
  s.ページ[0].中身 = BOX('e1', children);
  return s;
}
const ok = (s) => assert.equal(checkSite(s).ok, true, JSON.stringify(checkSite(s).errors.slice(0, 3)));
const count = (s, re) => (s.match(re) || []).length;
const fuda = (html) => ({
  style: count(html, /style\s*=/gi), styleTag: count(html, /<style/gi),
  scriptNoSrc: count(html, /<script(?![^>]*\ssrc=)/gi), on: count(html, /<[^>]*\son[a-z]+\s*=/gi),
});
const CARD = (id, pc, 子 = [T(`${id}a`), T(`${id}b`)]) => BOX(id, 子, { 見た目: { pc } });
const REVEAL = (id, 動き, 子 = [T(`${id}a`), T(`${id}b`), T(`${id}c`)]) => BOX(id, 子, { 動き });

const row = (id) => KITS_A.find((r) => r.id === id);

// ---------- K1-1: 5 行・項目が表どおり ----------
const TABLE = {
  kitReveal: ['出てくる', [
    ['種類', '選ぶ', ['ふわっと', '下から', '左から', '右から', '大きくなる', 'ぼかしから', '回りながら']],
    ['遅らせる', '整数', [0, 1000]], ['時間', '整数', [200, 1500]], ['順番', '整数', [0, 300]]]],
  kitScroll: ['スクロール', [['強さ', '選ぶ', ['弱い', 'ふつう', '強い']]]],
  kitHoverCard: ['さわると', [
    ['種類', '選ぶ', ['浮く', 'ズーム', '裏返す', '枠が回る']], ['速さ', '選ぶ', ['ゆっくり', 'ふつう', '速い']], ['枠の色', '色', null]]],
  kitButtonFeel: ['ボタンのさわり方', [['種類', '選ぶ', ['へこむ', '光る', '波紋']], ['光の色', '色', null]]],
  kitImageFeel: ['絵のさわり方', [['種類', '選ぶ', ['ズーム', '傾き']], ['強さ', '選ぶ', ['弱い', 'ふつう', '強い']]]],
};
test('K1-1a 名簿に 5 行(words.mjs の KIT_IDS の id)・項目の名前と型と値が設計書 4-2 の表どおり・名簿(KIT_ROWS)に入っている', () => {
  assert.deepEqual(KITS_A.map((r) => r.id), Object.keys(TABLE));
  for (const [id, [型, items]] of Object.entries(TABLE)) {
    const r = row(id);
    assert.ok(r, id);
    assert.ok(KIT_ROWS.includes(r), `${id} が KIT_ROWS に入っていない`);
    assert.equal(r.区分, '動き');
    assert.equal(r.型, 型);
    assert.deepEqual(r.項目.map((i) => [i.名前, i.型, i.型 === '選ぶ' ? [...i.選べる物] : i.型 === '整数' ? i.範囲 : null]), items, id);
    assert.equal(r.js, null, `${id}: JS は増やさない`);
  }
});

test('K1-1b 名簿の値の範囲が model(MOTION_NAMES・STYLE_NAMES)と同じ・新しい名前は model に入っている', () => {
  const M = (n) => MOTION_NAMES.get(n);
  assert.deepEqual([...M('出てくる').選べる物], TABLE.kitReveal[1][0][2]);
  assert.deepEqual(M('遅らせる').範囲, [0, 1000]);
  assert.deepEqual(M('時間').範囲, [200, 1500]);
  assert.deepEqual(M('順番').範囲, [0, 300]);
  const S = (n) => STYLE_NAMES.get(n);
  assert.deepEqual([...S('さわると').選べる物], TABLE.kitHoverCard[1][0][2]);
  assert.deepEqual([...S('さわる速さ').選べる物], TABLE.kitHoverCard[1][1][2]);
  assert.equal(S('枠の色').型, '色');
  assert.deepEqual([...S('ボタンのさわり方').選べる物], TABLE.kitButtonFeel[1][0][2]);
  assert.equal(S('光の色').型, '色');
  assert.deepEqual([...S('絵のさわり方').選べる物], TABLE.kitImageFeel[1][0][2]);
  assert.deepEqual([...S('絵の強さ').選べる物], TABLE.kitImageFeel[1][1][2]);
  // 部品の種類に合わせる: さわると=箱・ボタンのさわり方=ボタン・絵のさわり方=絵だけ
  assert.equal(checkSite(withRoot([T('e2', 'x', { 見た目: { pc: { さわると: '浮く' } } })])).ok, false);
  assert.equal(checkSite(withRoot([BTN('e2', { さわると: '浮く' })])).ok, false);
  assert.equal(checkSite(withRoot([CARD('e2', { ボタンのさわり方: '光る' })])).ok, false);
  assert.equal(checkSite(withRoot([BTN('e2', { 絵のさわり方: 'ズーム' })])).ok, false);
});

test('K1-1c 値は名簿の物だけ: 外の値は model が断り、名簿を直に通しても既定に戻る', () => {
  for (const bad of [{ 順番: 301 }, { 順番: -1 }, { 順番: 1.5 }, { 順番: '100' }, { 出てくる: 'ぐるぐる' }, { 出てくる: 'ふわっと;}' }]) {
    assert.equal(checkSite(withRoot([REVEAL('e2', { 出てくる: 'ふわっと', ...bad })])).ok, false, JSON.stringify(bad));
  }
  assert.equal(checkSite(withRoot([CARD('e2', { さわると: '浮く', 枠の色: 'red' })])).ok, false);
  assert.equal(checkSite(withRoot([CARD('e2', { さわると: '浮く', さわる速さ: '光速' })])).ok, false);
  const hv = row('kitHoverCard');
  assert.deepEqual(resolveValues(hv, { 種類: '裏返す;', 速さ: 5, 枠の色: '#12345;' }), { 種類: '浮く', 速さ: 'ふつう', 枠の色: '#4a90d9' });
  assert.deepEqual(resolveValues(row('kitReveal'), { 種類: 'ぼかしから', 順番: 9999, 時間: 1 }), { 種類: 'ぼかしから', 遅らせる: 0, 時間: 600, 順番: 0 });
});

// ---------- 見本のサイト(5 行 × 種類ごと) ----------
const KINDS = [
  ...['ぼかしから', '回りながら'].map((k) => [`出てくる ${k}`, REVEAL('e2', { 出てくる: k })]),
  ...['ふわっと', '下から', '左から', '右から', '大きくなる', 'ぼかしから', '回りながら'].map((k) => [`順番 ${k}`, REVEAL('e2', { 出てくる: k, 順番: 120 })]),
  ...['浮く', 'ズーム', '裏返す', '枠が回る'].map((k) => [`さわると ${k}`, CARD('e2', { さわると: k, さわる速さ: 'ふつう', 枠の色: '#cc3366' })]),
  ...['へこむ', '光る', '波紋'].map((k) => [`ボタン ${k}`, BTN('e2', { ボタンのさわり方: k, 光の色: '#33aa77' })]),
  ...['ズーム', '傾き'].map((k) => [`絵 ${k}`, IMG('e2', { 絵のさわり方: k, 絵の強さ: '強い' })]),
];
const siteOf = (el) => withRoot([T('e9', '見出し', { 中身: { 字: '見出し', 見出しの段: 'h1' } }), el]);

test('K1-2a どの種類を書き出しても、HTML に style=・<style・src の無い <script・on…= が 0・CSS に < と !important が無い', () => {
  for (const [name, el] of KINDS) {
    const s = siteOf(el);
    ok(s);
    const r = renderSite(s);
    assert.deepEqual(fuda(r.files['index.html']), { style: 0, styleTag: 0, scriptNoSrc: 0, on: 0 }, name);
    const css = r.files['style.css'];
    assert.equal(count(css, /<|!important/g), 0, `${name}: CSS に < か !important`);
    assert.equal(count(css, /url\(|@import|expression/gi), 0, name);
    assert.deepEqual(r.部品JS, [], `${name}: 部品の JS は要らない`);
    assert.equal(count(r.files['index.html'], /kits\//g), 0, name);
  }
});

test('K1-2b 色に悪い字を入れても出ない(model が断る・描く時も断る・名簿を直に通すと既定に戻る)', () => {
  const EVIL = ['#fff;}body{display:none}', '</style><script>x</script>', 'red', '#12345', 'url(http://x/)', '#ggg000', '#00ff00"}'];
  for (const e of EVIL) {
    const a = siteOf(CARD('e2', { さわると: '枠が回る', 枠の色: e }));
    const b = siteOf(BTN('e2', { ボタンのさわり方: '光る', 光の色: e }));
    for (const s of [a, b]) {
      assert.equal(checkSite(s).ok, false, e);
      assert.throws(() => renderCss(s), /形が合わない/, e); // 描く部品も、形の外のサイトは出さない
    }
    assert.equal(resolveValues(row('kitHoverCard'), { 枠の色: e }).枠の色, '#4a90d9');
    assert.equal(resolveValues(row('kitButtonFeel'), { 光の色: e }).光の色, '#ffd54a');
  }
  // 大文字の色は小文字にそろう
  const css = renderCss(siteOf(CARD('e2', { さわると: '枠が回る', 枠の色: '#AABBCC' })));
  assert.ok(css.includes('#aabbcc') && !css.includes('#AABBCC'));
});

test('K1-2c 使っていない種類の CSS は 0 字(使った種類の決まりと、その物の @keyframes・@property だけが出る)', () => {
  const NOT = /k1-|--ka-|--ks|--ki|:nth-child|:hover|:active|:focus|backface|radial-gradient|border-image|reduced-motion:reduce|m-on \./g;
  const plain = renderCss(siteOf(T('e2', '字')));
  assert.equal(count(plain, NOT), 0);
  // 今の 5 種+順番 0 = これまでと同じ(名簿の動きの行は何も足さない)
  for (const k of ['ふわっと', '下から', '左から', '右から', '大きくなる']) {
    const c = renderCss(siteOf(REVEAL('e2', { 出てくる: k, 遅らせる: 100, 時間: 400 })));
    assert.equal(count(c, NOT), 0, k);
    assert.ok(c.includes('html.m-on [data-in]{'), k);
  }
  const scroll = renderCss(siteOf(T('e2', '字', { 動き: { スクロール: 'うすくなる', 強さ: '強い' } })));
  assert.equal(count(scroll, NOT), 0, 'スクロールは今のまま');
  // 浮くだけ: 枠が回る・波紋・裏返す の決まりは出ない
  const up = renderCss(siteOf(CARD('e2', { さわると: '浮く' })));
  assert.ok(up.includes('translateY(-6px)'));
  assert.equal(count(up, /k1-ring|--ka-|backface|border-image|ripple|rotateY/g), 0);
  const ring = renderCss(siteOf(CARD('e2', { さわると: '枠が回る' })));
  assert.equal(count(ring, /@keyframes k1-ring-e2\{/g), 1);
  assert.equal(count(ring, /@property --ka-e2\{/g), 1);
  assert.equal(count(ring, /k1-ripple/g), 0);
  // 同じ種類を 2 つ使っても、その物の名前で 1 組ずつ(名前がぶつからない)
  const two = renderCss(siteOf(BOX('e5', [CARD('e2', { さわると: '枠が回る' }), CARD('e3', { さわると: '枠が回る' })])));
  assert.equal(count(two, /@keyframes k1-ring-e2\{/g), 1);
  assert.equal(count(two, /@keyframes k1-ring-e3\{/g), 1);
  // 光る・へこむに、波紋の @keyframes は出ない
  assert.equal(count(renderCss(siteOf(BTN('e2', { ボタンのさわり方: '光る' }))), /k1-ripple|@keyframes/g), 0);
  // 順番を使わない出てくるに、順番の決まりは付かない
  const blur = renderCss(siteOf(REVEAL('e2', { 出てくる: 'ぼかしから' })));
  assert.equal(count(blur, /--ks|--ki|\]>\*|nth-child/g), 0);
  assert.ok(blur.includes('filter:blur(8px)'));
});

test('K1-2d 動きを減らす設定の決まりがある(@media (prefers-reduced-motion:reduce) の中。止まって最初から見える)', () => {
  for (const r of KITS_A) assert.equal(typeof r.減らす, 'function', r.id);
  const red = (el) => { const c = renderCss(siteOf(el)); const i = c.indexOf('@media (prefers-reduced-motion:reduce){'); return i < 0 ? '' : c.slice(i, c.indexOf('\n}', i)); };
  for (const k of ['ぼかしから', '回りながら']) {
    const m = red(REVEAL('e2', { 出てくる: k }));
    assert.ok(/html\.m-on \.e2\[data-in\][^{]*\{opacity:1;transform:none;filter:none;transition:none\}/.test(m), `${k}: ${m}`);
  }
  assert.ok(/\.e2\[data-in\]>\*\{opacity:1/.test(red(REVEAL('e2', { 出てくる: '下から', 順番: 100 }))));
  for (const k of ['浮く', 'ズーム', '裏返す', '枠が回る']) {
    const m = red(CARD('e2', { さわると: k }));
    assert.ok(/transition:none;animation:none/.test(m) && m.includes('.e2:hover'), `${k}: ${m}`); // さわった時の動き(枠が回る)も止まる
  }
  for (const k of ['へこむ', '光る', '波紋']) assert.ok(/animation:none/.test(red(BTN('e2', { ボタンのさわり方: k }))), k);
  for (const k of ['ズーム', '傾き']) assert.ok(/transition:none/.test(red(IMG('e2', { 絵のさわり方: k }))), k);
  // 動きを減らす設定で動く決まり(animation)は、その外の通常の決まりにだけある
  const ring = renderCss(siteOf(CARD('e2', { さわると: '枠が回る' })));
  assert.ok(ring.indexOf('animation:k1-ring') < ring.indexOf('reduced-motion:reduce'));
});

test('K1-2e 編集の窓(html[data-still])では、さわった時の変わりが出ない作り(印があれば当たらない・!important を使わない)', () => {
  for (const [name, el] of KINDS) {
    if (!/^(さわると|ボタン|絵)/.test(name)) continue;
    const css = renderCss(siteOf(el));
    const lines = css.split('\n').filter((l) => /:hover|:active|:focus/.test(l) && !/transition:none;animation:none/.test(l)); // 動きを減らす側の止める行は外す
    assert.ok(lines.length > 0, name);
    for (const l of lines) assert.ok(l.startsWith('html:not([data-still]) '), `${name}: ${l}`);
  }
});

test('K1-2f 順番: 子に少しずつ遅れ(決まった数 12 番まで・JS を使わない)・箱の子が増えても決まりは増えない・箱ではないものには出ない', () => {
  const css = renderCss(siteOf(REVEAL('e2', { 出てくる: '下から', 順番: 150 }, Array.from({ length: 20 }, (_, i) => T(`t${i}`)))));
  assert.ok(css.includes('.e2{--ks:150ms}'));
  assert.equal(count(css, /:nth-child\(/g), 11); // 2〜12 番め(1 番めは遅れ 0)
  assert.ok(css.includes('.e2[data-in]>:nth-child(12){--ki:11}'));
  assert.equal(count(css, /nth-child\(13\)/g), 0);
  assert.ok(css.includes('translateY(24px)'));
  const r = renderSite(siteOf(REVEAL('e2', { 出てくる: '下から', 順番: 150 })));
  assert.ok(r.files['index.html'].includes('data-in="up"'));
  assert.ok(r.動きあり); // motion.js を使う
  // 文字(子を持たない)に順番は当たらない
  const txt = renderCss(siteOf(T('e2', '字', { 動き: { 出てくる: '下から', 順番: 150 } })));
  assert.equal(count(txt, /--ks|nth-child/g), 0);
  // ぼかしから・回りながらは、今の描く部品が data-in を付ける
  assert.ok(renderPage(siteOf(REVEAL('e2', { 出てくる: 'ぼかしから' })), 'p1').html.includes('data-in="blur"'));
  assert.ok(renderPage(siteOf(REVEAL('e2', { 出てくる: '回りながら' })), 'p1').html.includes('data-in="spin"'));
});

test('K1-2g 裏返すは、子がちょうど 2 つの箱だけ(それ以外の箱には、何も出ない。model は断らない)', () => {
  const two = renderCss(siteOf(CARD('e2', { さわると: '裏返す' })));
  assert.ok(two.includes('backface-visibility:hidden') && two.includes('rotateY(180deg)'));
  for (const kids of [[], [T('a')], [T('a'), T('b'), T('c')]]) {
    const s = siteOf(CARD('e2', { さわると: '裏返す' }, kids));
    ok(s);
    const css = renderCss(s);
    assert.equal(count(css, /backface|rotateY|:hover/g), 0, `子 ${kids.length} 個`);
  }
});

test('K1-2h 今の 5 種の出てくる・スクロールの書き出しが、1 バイトも変わらない(名簿の行を足す前と同じ形)', () => {
  const s = withRoot([T('e2', '見出し', { 動き: { 出てくる: '下から', 遅らせる: 200, 時間: 500 } }), T('e3', '字', { 動き: { スクロール: 'ゆっくり上へ', 強さ: '強い' } })]);
  const css = renderCss(s);
  assert.ok(css.includes('.e2{--md:200ms;--mt:500ms}'));
  assert.equal(count(css, /k1-|--ks|--ka-/g), 0);
  const html = renderPage(s, 'p1').html;
  assert.ok(html.includes('data-in="up"') && html.includes('data-scroll="up" data-power="120"'));
});

test('K1-2i motion.js は 4096 バイト以下のまま(JS を増やさない)', () => {
  const n = fs.statSync(new URL('../public/shared/motion.js', import.meta.url)).size;
  assert.ok(n <= 4096, `motion.js ${n} バイト`);
});

test('K1-2j 版 1 のサイトは今までどおり通る・新しい値を書いても通る(版は画面が 2 で書く)', () => {
  const s = withRoot([CARD('e2', { さわると: '浮く' })]);
  s.形の版 = 1; // 版 1 のサイトとして確かめる(newSite は版 2 で作る)
  ok(s);
  s.形の版 = 2;
  ok(s);
});

// ---------- 区切り C のコード点検 6: さわる速さ 3 つ・絵の強さ 3 つを、1 回ずつ書き出す ----------
test('K1-2k さわる速さ(ゆっくり・ふつう・速い)と絵の強さ(弱い・ふつう・強い)が、それぞれ書き出しに別の値で出る', () => {
  const MS_ = { ゆっくり: 600, ふつう: 300, 速い: 150 };
  const RING_ = { ゆっくり: 4000, ふつう: 2000, 速い: 1000 };
  for (const sp of Object.keys(MS_)) {
    const s1 = siteOf(CARD('e2', { さわると: '浮く', さわる速さ: sp, 枠の色: '#cc3366' }));
    ok(s1);
    assert.ok(renderCss(s1).includes(`transition:transform ${MS_[sp]}ms ease`), `浮く/${sp}`);
    const s2 = siteOf(CARD('e2', { さわると: '枠が回る', さわる速さ: sp, 枠の色: '#cc3366' }));
    ok(s2);
    assert.ok(renderCss(s2).includes(`animation:k1-ring-e2 ${RING_[sp]}ms linear ${Math.floor(5000 / RING_[sp])}`), `枠が回る(合計 5 秒以内で止まる)/${sp}`);
  }
  const ZOOM_ = { 弱い: 1.04, ふつう: 1.08, 強い: 1.15 };
  const TILT_ = { 弱い: 3, ふつう: 6, 強い: 10 };
  for (const p of Object.keys(ZOOM_)) {
    const z = siteOf(IMG('e2', { 絵のさわり方: 'ズーム', 絵の強さ: p }));
    ok(z);
    assert.ok(renderCss(z).includes(`transform:scale(${ZOOM_[p]})`), `ズーム/${p}`);
    const t = siteOf(IMG('e2', { 絵のさわり方: '傾き', 絵の強さ: p }));
    ok(t);
    assert.ok(renderCss(t).includes(`rotateX(${TILT_[p]}deg) rotateY(${-TILT_[p]}deg)`), `傾き/${p}`);
  }
});
