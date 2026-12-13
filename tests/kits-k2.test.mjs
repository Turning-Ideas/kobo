// kits-k2.test.mjs : 部品・動きのテンプレート K2(設計書 4-2 の表の 6〜8。7-3 の K2-1・K2-2。K2-3 は tests/kits-k2-browser.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { newSite, checkSite, STYLE_NAMES, MOTION_NAMES } from '../public/shared/model.mjs';
import { renderSite, renderCss, renderPage } from '../public/shared/render.mjs';
import { KIT_ROWS, resolveValues } from '../public/shared/kits.mjs'; // kits.mjs から先に読む(kits-css-b.mjs と読み合うため)
import { KITS_B } from '../public/shared/kits-css-b.mjs';

const NOW = '2026-12-08T00:00:00.000Z';
const BOX = (id, 子, pc, extra = {}) => ({ id, 種類: 'box', 中身: {}, 子, ...(pc ? { 見た目: { pc } } : {}), ...extra });
const T = (id, 字 = '字', pc, 段 = 'p') => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段 }, ...(pc ? { 見た目: { pc } } : {}) });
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
const row = (id) => KITS_B.find((r) => r.id === id);

// ---------- 見本(3 + 9 + 1 = 13 種類) ----------
const TEXTS = ['流れる色', '光沢', 'ずれ'];
const BGS = ['ストライプ', '市松', 'メッシュ', '浮かぶ図形', 'ボケ', '雲', '一日の空', '波紋', '溶岩'];
const TXT = (id, k, extra = {}) => T(id, '字', { 文字の動き: k, 文字の色2: '#cc3366', 文字の速さ: 'ふつう', ...extra });
const BG = (id, k, extra = {}) => BOX(id, [T(`${id}t`, '中の字')], { 背景: '#ffffff', 背景の動き: k, 背景の色2: '#33aa77', 背景の速さ: 'ふつう', 背景の向き: '右へ', ...extra });
const MQ = (id, extra = {}, 子 = [T(`${id}a`, 'A'), T(`${id}b`, 'B')]) => BOX(id, 子, { 流れる帯: '左へ', 帯の速さ: 'ふつう', 乗せると止まる: 'はい', ...extra });
const KINDS = [
  ...TEXTS.map((k) => [`文字 ${k}`, TXT('e2', k)]),
  ...BGS.map((k) => [`背景 ${k}`, BG('e2', k)]),
  ['流れる帯', MQ('e2')],
];

// ---------- K2-1: 3 行・項目が表どおり(背景の動きは CSS 9 種) ----------
const TABLE = {
  kitTextFx: ['文字の動き', [['種類', '選ぶ', TEXTS], ['色2', '色', null], ['速さ', '選ぶ', ['ゆっくり', 'ふつう', '速い']]]],
  kitBackdrop: ['背景の動き', [['種類', '選ぶ', BGS], ['色2', '色', null], ['速さ', '選ぶ', ['ゆっくり', 'ふつう', '速い']], ['向き', '選ぶ', ['右へ', '左へ', '上へ', '下へ']]]],
  kitMarquee: ['流れる帯', [['速さ', '整数', [0, 1000]], ['向き', '選ぶ', ['左へ', '右へ', '上へ', '下へ']], ['スマホの向き', '選ぶ', ['同じ', '左へ', '右へ', '上へ', '下へ']], ['乗せると止まる', '選ぶ', ['はい', 'いいえ']]]], // 第 4 版 11 章で 1 秒の px・上下・スマホの向き・乗せると止まる
};
test('K2-1a 名簿に 3 行(words.mjs の KIT_IDS の id)・項目の名前と型と値が設計書 4-2 の表どおり・背景の動きは 9 種・名簿(KIT_ROWS)に入っている', () => {
  assert.deepEqual(KITS_B.map((r) => r.id), Object.keys(TABLE));
  for (const [id, [型, items]] of Object.entries(TABLE)) {
    const r = row(id);
    assert.ok(r, id);
    assert.ok(KIT_ROWS.includes(r), `${id} が KIT_ROWS に入っていない`);
    assert.equal(r.区分, '動き');
    assert.equal(r.型, 型);
    assert.deepEqual(r.項目.map((i) => [i.名前, i.型, i.型 === '選ぶ' ? [...i.選べる物] : i.型 === '整数' ? i.範囲 : null]), items, id);
    assert.equal(r.js, id === 'kitMarquee' ? 'marquee' : null, `${id}: JS は流れる帯(長さを測る・止めるボタン。第 4 版 11 章)だけ`);
  }
  assert.equal(row('kitBackdrop').項目[0].選べる物.length, 9);
  assert.equal(KINDS.length, 13);
});

test('K2-1b 名簿の値の範囲が model(STYLE_NAMES)と同じ・部品の種類に合わせる(動きの名簿 MOTION_NAMES には足していない)', () => {
  const S = (n) => STYLE_NAMES.get(n);
  assert.deepEqual([...S('文字の動き').選べる物], TEXTS);
  assert.equal(S('文字の色2').型, '色');
  assert.deepEqual([...S('背景の動き').選べる物], BGS);
  assert.equal(S('背景の色2').型, '色');
  assert.deepEqual([...S('背景の向き').選べる物], TABLE.kitBackdrop[1][3][2]);
  assert.deepEqual([...S('流れる帯').選べる物], ['左へ', '右へ', '上へ', '下へ']);
  assert.deepEqual([...S('乗せると止まる').選べる物], ['はい', 'いいえ']);
  for (const n of ['文字の動き', '背景の動き', '流れる帯', '帯の速さ']) assert.equal(MOTION_NAMES.has(n), false, n); // 見た目として足した
  // 文字=文字だけ・背景/帯=箱だけ
  assert.equal(checkSite(withRoot([BOX('e2', [], { 文字の動き: '光沢' })])).ok, false);
  assert.equal(checkSite(withRoot([T('e2', 'x', { 背景の動き: '雲' })])).ok, false);
  assert.equal(checkSite(withRoot([T('e2', 'x', { 流れる帯: '左へ' })])).ok, false);
  assert.match(checkSite(withRoot([T('e2', 'x', { 流れる帯: '左へ' })])).errors[0].理由, /箱だけ/);
});

test('K2-1c 値は名簿の物だけ: 外の値は model が断り、名簿を直に通しても既定に戻る', () => {
  for (const bad of [{ 文字の動き: 'ぐるぐる' }, { 文字の動き: '光沢;}' }, { 文字の色2: 'red' }, { 文字の速さ: '光速' }]) {
    assert.equal(checkSite(withRoot([TXT('e2', '光沢', bad)])).ok, false, JSON.stringify(bad));
  }
  for (const bad of [{ 背景の動き: '花火' }, { 背景の色2: '#12345' }, { 背景の速さ: 5 }, { 背景の向き: '斜め' }]) {
    assert.equal(checkSite(withRoot([BG('e2', '雲', bad)])).ok, false, JSON.stringify(bad));
  }
  for (const bad of [{ 流れる帯: '斜め' }, { 帯の速さ: 'ゆっくりめ' }, { 乗せると止まる: 'たぶん' }, { 帯の毎秒: 1001 }]) {
    assert.equal(checkSite(withRoot([MQ('e2', bad)])).ok, false, JSON.stringify(bad));
  }
  assert.deepEqual(resolveValues(row('kitBackdrop'), { 種類: '花火;', 色2: 'url(x)', 速さ: 1, 向き: null }), { 種類: 'ストライプ', 色2: '#6aa7ff', 速さ: 'ふつう', 向き: '右へ' });
  assert.deepEqual(resolveValues(row('kitMarquee'), {}), { 速さ: 60, 向き: '左へ', スマホの向き: '同じ', 乗せると止まる: 'はい' }); // 第 4 版 11 章: 止めるボタンがあるので、乗せると止まるは選べる
  assert.deepEqual(resolveValues(row('kitTextFx'), { 種類: 'ずれ', 色2: '#ABCDEF' }), { 種類: 'ずれ', 色2: '#abcdef', 速さ: 'ふつう' });
});

// ---------- K2-2: 札・CSS だけ・使っていない物は出ない・減らす設定 ----------
test('K2-2a どの種類(13)を書き出しても、HTML に style=・<style・src の無い <script・on…= が 0・CSS に < と !important と url( が無い・部品の JS は 0', () => {
  for (const [name, el] of KINDS) {
    const s = siteOf(el);
    ok(s);
    const r = renderSite(s);
    assert.deepEqual(fuda(r.files['index.html']), { style: 0, styleTag: 0, scriptNoSrc: 0, on: 0 }, name);
    const css = r.files['style.css'];
    assert.equal(count(css, /<|!important|url\(|@import|expression/gi), 0, `${name}: 悪い字`);
    assert.deepEqual(r.部品JS, name === '流れる帯' ? ['marquee'] : [], `${name}: 部品の JS は流れる帯(長さを測る・止めるボタン)だけ`);
    assert.ok(count(css, /\.e2\{/g) >= 1 && count(css, /@keyframes k2-/g) === (name === '流れる帯' ? 2 : 1), `${name}: その物の @keyframes が 1 つ(流れる帯は横と縦の 2 つ)`);
  }
});

test('K2-2b 色に悪い字を入れても出ない(model が断る・描く時も断る・名簿を直に通すと既定に戻る)', () => {
  const EVIL = ['#fff;}body{display:none}', '</style><script>x</script>', 'red', '#12345', 'url(http://x/)', '#ggg000', '#00ff00"}'];
  for (const e of EVIL) {
    for (const s of [siteOf(TXT('e2', '流れる色', { 文字の色2: e })), siteOf(BG('e2', '雲', { 背景の色2: e }))]) {
      assert.equal(checkSite(s).ok, false, e);
      assert.throws(() => renderCss(s), /形が合わない/, e);
    }
    assert.equal(resolveValues(row('kitTextFx'), { 色2: e }).色2, '#e0457b');
    assert.equal(resolveValues(row('kitBackdrop'), { 色2: e }).色2, '#6aa7ff');
  }
  const css = renderCss(siteOf(BG('e2', 'ボケ', { 背景の色2: '#AABBCC' })));
  assert.ok(css.includes('rgba(170,187,204,') && !css.includes('#AABBCC'));
});

test('K2-2c 使っていない種類の CSS は 0 字(使った種類の決まりと、その物の @keyframes だけが出る)', () => {
  const NOT = /k2-|k-marquee|background-clip|text-shadow|conic-gradient|radial-gradient|@property|:hover|reduced-motion:reduce/g;
  assert.equal(count(renderCss(siteOf(T('e2', '字'))), NOT), 0, '何も使わないサイト');
  // 文字: 流れる色は text-shadow を出さない・ずれは background-clip を出さない
  const flow = renderCss(siteOf(TXT('e2', '流れる色')));
  assert.ok(flow.includes('background-clip:text') && count(flow, /text-shadow|110deg/g) === 0);
  const glare = renderCss(siteOf(TXT('e2', '光沢')));
  assert.ok(glare.includes('110deg') && count(glare, /text-shadow|90deg/g) === 0);
  const gl = renderCss(siteOf(TXT('e2', 'ずれ')));
  assert.ok(gl.includes('text-shadow') && count(gl, /background-clip|linear-gradient/g) === 0);
  // 背景: 種類ごとに、ほかの種類の絵を出さない
  const only = { ストライプ: /repeating|conic|radial|@property/g, 市松: /135deg|radial|@property/g, メッシュ: /conic|135deg|@property|ellipse/g, 浮かぶ図形: /conic|135deg|@property|ellipse|at \d/g,
    ボケ: /conic|135deg|@property|ellipse|at \d/g, 雲: /conic|135deg|@property|at \d|60px 60px/g, 一日の空: /conic|radial|@property/g, 波紋: /conic|135deg|ellipse|60px 60px|background-size/g, 溶岩: /conic|135deg|@property|ellipse|at \d/g };
  for (const k of BGS) {
    const c = renderCss(siteOf(BG('e2', k)));
    assert.equal(count(c, only[k]), 0, `${k}: ほかの種類の絵が出ている`);
    assert.equal(count(c, /text-shadow|background-clip|k-marquee/g), 0, k);
    assert.equal(count(c, /@property/g), k === '波紋' ? 1 : 0, `${k}: @property`);
  }
  // 流れる帯: 「いいえ」は乗せても止まらない(キーの的・止めるボタンで止まる)・JS が無い時は 3 周で止まる
  assert.equal(count(renderCss(siteOf(MQ('e2', { 乗せると止まる: 'いいえ' }))), /:hover>/g), 0);
  assert.equal(count(renderCss(siteOf(MQ('e2', { 乗せると止まる: 'いいえ' }))), /:focus-within>/g), 1);
  assert.equal(count(renderCss(siteOf(MQ('e2'))), /:hover>/g), 1);
  assert.equal(count(renderCss(siteOf(MQ('e2', { 流れる帯: '右へ' }))), /linear 3 reverse/g), 1);
  assert.equal(count(renderCss(siteOf(MQ('e2', { 流れる帯: '左へ' }))), /linear 3 reverse/g), 0);
  // 同じ種類を 2 つ使っても、その物の名前で 1 組ずつ(名前がぶつからない)
  const two = renderCss(siteOf(BOX('e5', [BG('e2', '雲'), BG('e3', '雲')])));
  assert.equal(count(two, /@keyframes k2-bg-e2\{/g), 1);
  assert.equal(count(two, /@keyframes k2-bg-e3\{/g), 1);
});

// 「動きを減らす」の決まりと、編集の窓の決まりを測る道具(本物と、わざと壊した写しの両方に当てて、測りが効く事を見る)
const reducedBlock = (css) => { const i = css.indexOf('@media (prefers-reduced-motion:reduce){'); return i < 0 ? '' : css.slice(i, css.indexOf('\n}', i)); };
const stopsAll = (css, cls) => { const b = reducedBlock(css); return b.includes(`html:not([data-still]) ${cls}{animation:none}`) || b.includes(`html:not([data-still]) ${cls}>.k-marquee-run{animation:none}`); };
test('K2-2d 動きを減らす設定の決まりがある(@media (prefers-reduced-motion:reduce) の中。止まって最初から見える)・測りは壊した写しで落ちる', () => {
  for (const r of KITS_B) assert.equal(typeof r.減らす, 'function', r.id);
  for (const [name, el] of KINDS) {
    const css = renderCss(siteOf(el));
    assert.ok(stopsAll(css, '.e2'), `${name}: 止める決まりが無い`);
    // animation が動く決まりは、止める決まりより前にある(後ろで止める)
    assert.ok(css.indexOf('animation:k') < css.indexOf('reduced-motion:reduce'), name);
    // 壊した写し: 止める塊を抜く → 測りが「止まっていない」と言う
    const broken = css.replace(reducedBlock(css), '');
    assert.equal(stopsAll(broken, '.e2'), false, `${name}: 測りが効いていない`);
  }
  // 流れる帯: 写しを消し、手で横へ送れる
  const b = reducedBlock(renderCss(siteOf(MQ('e2'))));
  assert.ok(b.includes('.e2>.k-marquee-run>.k-marquee-track[aria-hidden]{display:none}') && b.includes('.e2{overflow-x:auto;scrollbar-width:none}'));
  assert.ok(b.includes('.e2::-webkit-scrollbar{display:none}'), '太い横の棒は見せない(キーと指では送れる)');
  // 止まった見た目が最初から見える: 背景の絵は動かない時も出ている・文字は塗りが透明にならず、切った絵で出る
  for (const k of BGS) assert.ok(/\.e2\{background-image:/.test(renderCss(siteOf(BG('e2', k)))), `${k}: 止まった見た目が無い`);
  assert.ok(renderCss(siteOf(TXT('e2', '流れる色'))).includes('-webkit-text-fill-color:transparent') && renderCss(siteOf(TXT('e2', '流れる色'))).includes('@supports'));
});

test('K2-2e 編集の窓(html[data-still])では、動く決まりが当たらない(animation を付ける決まりは、全部 html:not([data-still]) から始まる)・!important を使わない', () => {
  const isRun = (l) => /animation:(?!none)/.test(l) || /animation-play-state/.test(l);
  for (const [name, el] of KINDS) {
    const css = renderCss(siteOf(el));
    const lines = css.split('\n').filter((l) => isRun(l) && !/^@keyframes/.test(l));
    assert.ok(lines.length > 0, name);
    for (const l of lines) assert.ok(/^(@supports \([^{]*\)\{)?html:not\(\[data-still\]\) /.test(l), `${name}: ${l}`);
    // 壊した写し(印を外す)で、測りが落ちる
    const broken = css.split('html:not([data-still]) ').join('');
    assert.ok(broken.split('\n').filter((l) => isRun(l) && !/^@keyframes/.test(l)).some((l) => !/^(@supports \([^{]*\)\{)?html:not\(\[data-still\]\) /.test(l)), `${name}: 測りが効いていない`);
    assert.equal(count(css, /!important/g), 0, name);
  }
});

test('K2-2f 背景の絵の色 2 は薄く重ねる(濃さ 0.8 まで)・使う人の「背景」の色を消さない(background-color を出さない)', () => {
  for (const k of BGS) {
    const css = renderCss(siteOf(BG('e2', k)));
    const rule = css.split('\n').find((l) => l.startsWith('.e2{background-image'));
    assert.ok(rule, k);
    for (const m of rule.matchAll(/rgba\(\d+,\d+,\d+,([0-9.]+)\)/g)) assert.ok(Number(m[1]) <= 0.8, `${k}: 濃さ ${m[1]}`);
    assert.equal(count(rule, /background-color|background:/g), 0, k);
    assert.ok(css.includes('.e2{background-color:#ffffff'), `${k}: 使う人の背景の色が出ている`);
  }
});

test('K2-2g 流れる帯の HTML: 中身を 2 回並べる・写しは aria-hidden・さわれない(inert)・id と動きの印が無い・編集の窓では並べない・見出し(h1)は 1 つのまま', () => {
  const s = siteOf(MQ('e2', {}, [BOX('e3', [T('e5', 'お知らせ', undefined, 'h2')]), { id: 'e4', 種類: 'button', 中身: { 字: '押す' } }]));
  ok(s);
  const html = renderPage(s, 'p1').html;
  assert.equal(count(html, /class="k-marquee-run"/g), 1);
  assert.equal(count(html, /class="k-marquee-track"/g), 2);
  assert.equal(count(html, /お知らせ/g), 2);
  assert.equal(count(html, /aria-hidden="true" inert/g), 1);
  const copy = html.slice(html.indexOf('aria-hidden="true" inert'));
  assert.equal(count(copy, /\sid="/g), 0, '写しに id が付いている');
  assert.equal(count(html, /\sid="e3"/g), 1);
  assert.equal(count(html, /\sid="e2"/g), 1); // 帯の箱そのものの id も 1 つ
  assert.equal(count(html, /<h1/g), 1);
  assert.equal(renderPage(s, 'p1').知らせ.filter((w) => /h1/.test(JSON.stringify(w))).length, 0);
  // 動きの印(data-in)も、写しには付かない
  const s2 = siteOf(MQ('e2', {}, [T('e3', '字', undefined), { ...T('e4', '字'), 動き: { 出てくる: '下から' } }]));
  const h2 = renderPage(s2, 'p1').html;
  assert.equal(count(h2, /data-in=/g), 1);
  // 編集の窓(canvas)では、並べない・包まない
  const cv = renderPage(s, 'p1', { mode: 'canvas' }).html;
  assert.equal(count(cv, /k-marquee|aria-hidden|お知らせ/g), 1); // 「お知らせ」が 1 回だけ
  // 流れる帯でない箱は、そのまま
  const plain = renderPage(siteOf(BOX('e2', [T('e3', 'お知らせ')])), 'p1').html;
  assert.equal(count(plain, /k-marquee|inert/g), 0);
});

test('K2-2h 値を書かない(使っていない)サイトの書き出しは今まで通り(k2・k-marquee が 0)・版 1 のサイトは通る・新しい値を書いても通る', () => {
  const s = withRoot([T('e2', '字'), BOX('e3', [T('e4', '字')])]);
  s.形の版 = 1; // 版 1 のサイトとして確かめる(newSite は版 2 で作る)
  const r = renderSite(s);
  assert.equal(count(r.files['style.css'] + r.files['index.html'], /k2-|k-marquee|inert/g), 0);
  const t = withRoot([BG('e2', '雲')]);
  t.形の版 = 1; // 版 1 のサイトとして確かめる(newSite は版 2 で作る)
  ok(t);
  t.形の版 = 2;
  ok(t);
  // 色 2 や速さだけを書いて、種類を書かない時は、何も出ない
  const only = renderCss(siteOf(BOX('e2', [], { 背景の色2: '#336699', 背景の速さ: '速い' })));
  assert.equal(count(only, /k2-/g), 0);
});

// ---------- 区切り C のコード点検 6: 背景の動き 9 種 × 向き 4 × 速さ 3 を、全部書き出して決まりを見る ----------
test('K2-2i 背景の動き 9 種 × 向き 4 × 速さ 3 = 108 通り: 速さで秒が決まり・向きで動く方向(または逆回し)が決まる(SIGN を壊すと落ちる)', () => {
  const SPEEDS = { ゆっくり: 0, ふつう: 1, 速い: 2 };
  const TILE = [4, 2, 1];
  const SEC = [24, 12, 6];
  const DIRS = ['右へ', '左へ', '下へ', '上へ'];
  const SIGNS = { 右へ: [1, 0], 左へ: [-1, 0], 下へ: [0, 1], 上へ: [0, -1] };
  const seenFloat = new Set();
  let n = 0;
  for (const k of BGS) {
    for (const d of DIRS) {
      for (const sp of Object.keys(SPEEDS)) {
        const s = siteOf(BG('e2', k, { 背景の向き: d, 背景の速さ: sp }));
        ok(s);
        const r = renderSite(s);
        assert.deepEqual(fuda(r.files['index.html']), { style: 0, styleTag: 0, scriptNoSrc: 0, on: 0 }, `${k}/${d}/${sp}`);
        const css = r.files['style.css'];
        assert.equal(count(css, /<|!important|url\(|@import|expression/gi), 0, `${k}/${d}/${sp}`);
        const a = /animation:k2-bg-e2 ([\d.]+)s (\S+) (\d+)([^}]*)\}/.exec(css);
        assert.ok(a, `${k}/${d}/${sp}: animation が出ない`);
        const base = k === 'ストライプ' || k === '市松' ? TILE[SPEEDS[sp]] : k === '雲' ? SEC[SPEEDS[sp]] * 2 : SEC[SPEEDS[sp]];
        // N8: 止まる。往復の種類は 2.5 秒以下 × 偶数回、ほかは 5 秒以下 × 整数回(合計 5 秒以内)
        const alt = !['ストライプ', '市松', '雲', '波紋'].includes(k);
        const durWant = Math.min(base, alt ? 2.5 : 5);
        assert.equal(Number(a[1]), durWant, `${k}/${d}/${sp}: 秒`);
        assert.equal(Number(a[3]), alt ? 2 * Math.max(1, Math.floor(2.5 / durWant)) : Math.max(1, Math.floor(5 / durWant)), `${k}/${d}/${sp}: 回数`);
        assert.ok(Number(a[1]) * Number(a[3]) <= 5, `${k}/${d}/${sp}: 合計 5 秒以内`);
        const [sx, sy] = SIGNS[d];
        const kf = /@keyframes k2-bg-e2\{from\{([^}]*)\}to\{([^}]*)\}\}/.exec(css);
        assert.ok(kf, `${k}: keyframes`);
        if (k === 'ストライプ' || k === '市松') {
          assert.ok(kf[2].includes(`background-position:${sx * 40}px ${sy * 40}px`), `${k}/${d}: 向き ${kf[2]}`);
          assert.equal(a[4], '', `${k}/${d}: 逆回しにはしない`);
        } else if (k === '雲') {
          const sgn = sx > 0 || sy > 0 ? 1 : -1; // 右・下=プラス、左・上=マイナス
          assert.ok(kf[2].includes(`${sgn * 320}px 15%`), `${k}/${d}: ${kf[2]}`);
        } else if (k === '浮かぶ図形') {
          seenFloat.add(`${d}:${kf[1]}`);
        } else {
          const rev = d === '左へ' || d === '上へ';
          assert.equal(/reverse/.test(a[4]) || /reverse/.test(a[2]), rev, `${k}/${d}: 逆回し ${a[2]}${a[4]}`);
        }
        n++;
      }
    }
  }
  assert.equal(n, 108);
  // 浮かぶ図形: 4 つの向きで、始めの位置が全部ちがう(向きが決まりを変える)
  assert.equal(new Set([...seenFloat].map((x) => x.slice(x.indexOf(':') + 1))).size, 4);
});
