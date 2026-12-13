// kits.test.mjs : 部品・動きのテンプレートの名簿の受け口(単位 K0。設計書 7-3 の K0-1・K0-2)
import test from 'node:test';
import assert from 'node:assert/strict';
import { newSite, checkSite, KIT_TYPES } from '../public/shared/model.mjs';
import { renderSite, renderCss, renderPage, withKitRows } from '../public/shared/render.mjs';
import {
  KIT_ROWS, KIT_VALUE_TYPES, KIT_ID_RE, KIT_CLASS_RE, resolveValues, cssEscape, defineKit,
} from '../public/shared/kits.mjs';

// ---------- 試験の中だけの写しの名簿(本番の KIT_ROWS には、見本の行を置かない。区切り C のコード点検 1) ----------
// 見本の動き: 動き「強さ」だけを使った物に、揺れる animation を足す(版 1 の「強さ」だけのサイトは、本番では何も増えない事を W2-0 が見る)
const sampleMotion = defineKit({
  id: 'sample-motion', クラス: 'sample-motion', 区分: '動き', 型: '強さ',
  項目: [{ 名前: '強さ', 型: '選ぶ', 選べる物: ['弱い', 'ふつう', '強い'], 既定: 'ふつう' }],
  当てる(el) {
    const m = el && typeof el === 'object' ? el.動き : null;
    if (m === null || typeof m !== 'object' || Array.isArray(m)) return null;
    if (Object.prototype.hasOwnProperty.call(m, 'スクロール')) return null;
    if (!Object.prototype.hasOwnProperty.call(m, '強さ')) return null;
    return { 強さ: m.強さ };
  },
  css(v, c) {
    const px = { 弱い: 2, ふつう: 6, 強い: 12 }[v.強さ];
    return [`${c}{animation:sample-sway 3s ease-in-out infinite;--sample-px:${px}px}`];
  },
  共通css() { return ['@keyframes sample-sway{0%,100%{transform:translateX(0)}50%{transform:translateX(var(--sample-px,6px))}}']; },
  減らす(v, c) { return [`${c}{animation:none}`]; },
  html: null, js: null,
});
const SPLASH = KIT_ROWS.find((r) => r.id === 'kitSplash');
const TEST_ROWS = [...KIT_ROWS, sampleMotion];
const withSample = (fn) => withKitRows(TEST_ROWS, fn); // 写しの名簿で動かす(終わると本番の名簿に戻る)

const NOW = '2026-12-08T00:00:00.000Z';
const BOX = (id, 子, extra = {}) => ({ id, 種類: 'box', 中身: {}, 子, ...extra });
const T = (id, 字, 段 = 'p') => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段 } });
function withRoot(children) {
  const s = newSite('試験のサイト', { id: 's7k2m9q4x1ab', now: NOW });
  s.ページ[0].中身 = BOX('e1', children);
  return s;
}
const ok = (s) => assert.equal(checkSite(s).ok, true, JSON.stringify(checkSite(s).errors.slice(0, 3)));
const count = (s, re) => (s.match(re) || []).length;
const PART = (id, 値 = {}, extra = {}) => ({ id, 種類: 'kit', 中身: { 型: 'はじめの幕', 値 }, ...extra });
const MOTION = (id, 強さ) => ({ ...T(id, '動く字'), 動き: { 強さ } });

// 札(書き出しの HTML)
const fuda = (html) => ({
  style: count(html, /style\s*=/gi), styleTag: count(html, /<style/gi),
  scriptNoSrc: count(html, /<script(?![^>]*\ssrc=)/gi), on: count(html, /<[^>]*\son[a-z]+\s*=/gi), // 付け所(タグの中)だけ。字の中の「onerror=」は、escape されて字のまま
});

// ---------- K0-1: 見本の型 2 つが model を通り、使った物の CSS だけが出る ----------
test('K0-1a 部品の型(はじめの幕=K4 の本物の行)が model を通り、名簿の行の CSS と HTML が出る', () => {
  const s = withRoot([T('e2', '見出し', 'h1'), PART('e3', { 字: 'ようこそ', 色: '#AA5500' })]);
  ok(s);
  const css = renderCss(s);
  assert.ok(/\.e3\{position:fixed;[^}]*background-color:#aa5500;[^}]*animation:k4-splash 2000ms ease forwards\}/.test(css), css);
  const r = renderPage(s, 'p1');
  assert.ok(r.html.includes('<div class="e3 kit kit-k-splash" id="e3"><span class="k4-sp-t">ようこそ</span></div>'), r.html);
  assert.deepEqual(fuda(r.html), { style: 0, styleTag: 0, scriptNoSrc: 0, on: 0 });
});

test('K0-1b 見本の動きが model を通り、使った時だけ CSS(@keyframes と動きを減らす設定)が出る', () => {
  const s = withRoot([T('e2', '見出し', 'h1'), MOTION('e3', '強い')]);
  ok(s);
  assert.equal(count(renderCss(s), /sample/g), 0, '本番の名簿には見本の動きが無い(強さ だけの動きは何も出ない)');
  const css = withSample(() => renderCss(s));
  assert.ok(css.includes('.e3{animation:sample-sway 3s ease-in-out infinite;--sample-px:12px}'), css);
  assert.equal(count(css, /@keyframes sample-sway/g), 1);
  assert.ok(css.includes('@media (prefers-reduced-motion:reduce){\n.e3{animation:none}\n}'), css);
});

test('K0-1c 使っていない型の CSS は 0 字(部品も動きも)・同じ型を 2 つ使っても共通の決まりは 1 回', () => {
  const none = withRoot([T('e2', '見出し', 'h1')]);
  const cn = withSample(() => renderCss(none));
  assert.equal(count(cn, /sample/g), 0);
  assert.equal(count(cn, /reduced-motion:reduce/g), 0);
  const onlyPart = withRoot([T('e2', '見出し', 'h1'), PART('e3')]);
  const cp = withSample(() => renderCss(onlyPart));
  assert.equal(count(cp, /sample-sway|sample-px/g), 0); // 動きの行は使っていない
  assert.ok(cp.includes('.e3{'));
  const onlyMotion = withRoot([T('e2', '見出し', 'h1'), MOTION('e3', 'ふつう')]);
  assert.equal(count(withSample(() => renderCss(onlyMotion)), /k4-splash|k-splash|content:/g), 0); // 部品の行は使っていない
  const two = withRoot([T('e2', '見出し', 'h1'), MOTION('e3', '弱い'), MOTION('e4', '強い')]);
  assert.equal(count(withSample(() => renderCss(two)), /@keyframes sample-sway/g), 1);
});

test('K0-1d 動きの行は、今の動き(スクロール)と一緒の時は当たらない', () => {
  const s = withRoot([T('e2', '見出し', 'h1'), { ...T('e3', 'x'), 動き: { スクロール: 'うすくなる', 強さ: '強い' } }]);
  ok(s);
  assert.equal(count(withSample(() => renderCss(s)), /sample/g), 0);
});

test('K0-1d2 名簿に行が無い kit の型は何も出さない(写しの名簿から「はじめの幕」の行を抜いて見る)', () => {
  const s = withRoot([T('e2', '見出し', 'h1'), PART('e3', { 字: 'ようこそ' })]);
  ok(s);
  assert.ok(renderCss(s).includes('.e3{'), '行がある時は出る(比べる元)');
  const noRows = KIT_ROWS.filter((r) => r.id !== 'kitSplash');
  withKitRows(noRows, () => {
    const css = renderCss(s);
    assert.equal(count(css, /\.e3\{|k4-splash/g), 0);
    const r = renderPage(s, 'p1');
    assert.equal(count(r.html, /e3|kit/g), 0);
    assert.deepEqual(r.部品JS, []);
  });
});

// ---------- 注入(字 10 種)----------
const KIT_EVIL = [
  '<script>alert(1)</script>', '"onerror="alert(1)', "'><img src=x onerror=alert(1)>", '</style><script>x</script>',
  'a;b{c:d}', '}body{display:none}', 'x";}</style>', '\\"; background:url(http://x/)', '`${alert(1)}`', '{{;;}}"""',
];
test('K0-1e 部品の字に悪い字 10 種を入れても、HTML にも CSS にも生で出ない', () => {
  const base = withRoot([T('e2', '見出し', 'h1'), PART('e3', { 字: 'abc' })]);
  const cssBase = renderCss(base);
  for (const e of KIT_EVIL) {
    const s = withRoot([T('e2', '見出し', 'h1'), PART('e3', { 字: e })]);
    ok(s);
    const css = renderCss(s);
    assert.equal(css, cssBase, `CSS の形が変わった: ${e}`); // 字は HTML だけに入る(CSS は字の外と同じ)
    const r = renderPage(s, 'p1');
    const inner = /<span class="k4-sp-t">(.*?)<\/span><\/div>/.exec(r.html);
    assert.ok(inner, r.html);
    assert.equal(/[<>"]/.test(inner[1]), false, `HTML の字に生の記号: ${inner[1]}`);
    assert.equal(count(r.html, /<script|<img|<\/style/g), 0);
    assert.deepEqual(fuda(renderSite(s).files['index.html']), { style: 0, styleTag: 0, scriptNoSrc: 0, on: 0 });
  }
});

test('K0-1f 値は名簿の物だけ: 範囲の外・選べる物の外・色の形の外は既定に戻す(model を通らない値を直に入れても)', () => {
  const row = KIT_ROWS.find((r) => r.id === 'kitSplash');
  const v = resolveValues(row, { 色: 'red;}', 時間: 99999, 字: 'x'.repeat(61), 知らない: 1 });
  assert.deepEqual(v, { 字: 'ようこそ', 色: '#336699', 時間: 2000 });
  assert.equal(cssEscape('a;{}"<\\'), 'a\\3b \\7b \\7d \\22 \\3c \\5c ');
});

// ---------- 自由の kit ----------
test('K0-1g 位置が「自由」の kit も、ほかの物と同じに position:absolute が出る(親の箱に relative)', () => {
  const s = withRoot([T('e2', '見出し', 'h1'),
    BOX('e5', [PART('e6', {}, { 見た目: { pc: { 位置: '自由', 置く所: { 左: 120, 上: 40 } }, tablet: { 位置: '並ぶ' } } })])]);
  ok(s);
  const css = renderCss(s);
  assert.ok(/\.e6\{[^}]*position:absolute;left:120px;top:40px/.test(css), css);
  assert.ok(css.includes('.e5{position:relative}'), css);
  assert.ok(css.includes('@media (max-width:1023px){\n.e6{position:relative;left:auto;top:auto}'), css);
});

// ---------- JS が要る行 ----------
test('K0-1h JS が要る行は <script src="kits/名前.js" defer> だけ 1 本(部品JS に入る)・JS の無い行は script を出さない(インラインの script は 0)', () => {
  assert.equal(SPLASH.js, null);
  const s = withRoot([T('e2', '見出し', 'h1'), PART('e3'), PART('e4')]);
  const none = renderSite(s); // JS の無い行
  assert.deepEqual(none.部品JS, []);
  assert.equal(count(none.files['index.html'], /<script/g), 0);
  const withJs = [...KIT_ROWS.filter((r) => r.id !== 'kitSplash'), defineKit({ ...SPLASH, js: 'sample-js' })]; // 写しの行(JS あり)
  withKitRows(withJs, () => {
    const r = renderSite(s);
    assert.deepEqual(r.部品JS, ['sample-js']); // 2 つ使っても 1 つ
    const html = r.files['index.html'];
    assert.equal(count(html, /<script/g), 1);
    assert.ok(html.includes('<script src="kits/sample-js.js" defer></script>'), html);
    assert.deepEqual(fuda(html), { style: 0, styleTag: 0, scriptNoSrc: 0, on: 0 });
  });
  const bad = [...KIT_ROWS.filter((r) => r.id !== 'kitSplash'), defineKit({ ...SPLASH, js: '../x"y' })]; // 名前の形が悪い行は読まない
  withKitRows(bad, () => { assert.deepEqual(renderSite(s).部品JS, []); });
});

// ---------- 字を CSS に出す道(区切り C のコード点検 4)。字の項目を content に使う試験用の行を、試験の中だけで作る ----------
test('K0-1i 字を CSS に使う行: 悪い字 10 種が CSS に生で出ない(cssEscape と valuesFor の CSS 側を通る)', () => {
  const row = defineKit({
    ...SPLASH,
    css(v, c) { return [`${c}{position:static}`, `${c}::before{content:"${v.字}"}`]; },
    共通css: undefined, 減らす: undefined,
  });
  const rows = [...KIT_ROWS.filter((r) => r.id !== 'kitSplash'), row];
  const SAFE = /^[A-Za-z0-9 \\぀-ヿ一-鿿]*$/; // escape 済みの字に残る字(英数字・空白・\HEX・かな・漢字)
  withKitRows(rows, () => {
    for (const e of KIT_EVIL) {
      const s = withRoot([T('e2', '見出し', 'h1'), PART('e3', { 字: e })]);
      ok(s);
      const css = renderCss(s);
      const m = /\.e3::before\{content:"([^"]*)"\}/.exec(css);
      assert.ok(m, `字が content に入っていない: ${e}\n${css}`);
      assert.equal(m[1], cssEscape(e), e);
      assert.ok(SAFE.test(m[1]), `CSS の字に生の記号: ${m[1]}`);
      assert.equal(count(css, /<\/style|<script/gi), 0);
      assert.equal(count(css, /\{/g), count(renderCss(withRoot([T('e2', '見出し', 'h1'), PART('e3', { 字: 'abc' })])), /\{/g), `決まりの数が変わった: ${e}`);
      assert.deepEqual(fuda(renderSite(s).files['index.html']), { style: 0, styleTag: 0, scriptNoSrc: 0, on: 0 });
    }
  });
});

// ---------- 名簿の形の見張り(K1〜K6 が足す行も自動で見る)----------
test('K0-2a 名簿の行の形: 要る項目が全部あり、型と値が model と合う', () => {
  assert.ok(KIT_ROWS.length >= 2);
  const ids = new Set();
  const classes = new Set();
  const partTypes = new Set();
  for (const r of KIT_ROWS) {
    const w = `行 ${r && r.id}`;
    assert.ok(typeof r.id === 'string' && KIT_ID_RE.test(r.id), `${w}: id`);
    assert.ok(!ids.has(r.id), `${w}: id の重なり`);
    ids.add(r.id);
    assert.ok(typeof r.クラス === 'string' && KIT_CLASS_RE.test(r.クラス), `${w}: クラス`);
    assert.ok(!classes.has(r.クラス), `${w}: クラスの重なり`);
    classes.add(r.クラス);
    assert.ok(r.区分 === '動き' || r.区分 === '部品', `${w}: 区分`);
    assert.ok(typeof r.型 === 'string' && r.型 !== '', `${w}: 型`);
    assert.ok(Array.isArray(r.項目) && r.項目.length > 0, `${w}: 項目`);
    assert.equal(typeof r.css, 'function', `${w}: css`);
    assert.ok(r.js === null || (typeof r.js === 'string' && KIT_CLASS_RE.test(r.js)), `${w}: js は null か名前`);
    for (const f of ['共通css', '減らす']) assert.ok(r[f] === undefined || typeof r[f] === 'function', `${w}: ${f}`);
    const names = new Set();
    for (const it of r.項目) {
      assert.ok(typeof it.名前 === 'string' && !names.has(it.名前), `${w}: 項目名`);
      names.add(it.名前);
      assert.ok(KIT_VALUE_TYPES.includes(it.型), `${w}/${it.名前}: 型`);
      assert.ok('既定' in it, `${w}/${it.名前}: 既定`);
      if (it.型 === '選ぶ') { assert.ok(Array.isArray(it.選べる物) && it.選べる物.length > 0 && it.選べる物.includes(it.既定), `${w}/${it.名前}: 選べる物`); }
      if (it.型 === '整数') { assert.ok(Array.isArray(it.範囲) && it.範囲.length === 2 && it.既定 >= it.範囲[0] && it.既定 <= it.範囲[1], `${w}/${it.名前}: 範囲`); }
      if (it.型 === '色') assert.ok(/^#[0-9A-Fa-f]{6}$/.test(it.既定), `${w}/${it.名前}: 色の既定`);
      if (it.型 === '字') { assert.ok(Number.isInteger(it.字数) && it.字数 > 0 && typeof it.既定 === 'string' && it.既定.length <= it.字数, `${w}/${it.名前}: 字数`); }
    }
    if (r.区分 === '部品') {
      assert.equal(typeof r.html, 'function', `${w}: 部品は html が要る`);
      assert.ok(!partTypes.has(r.型), `${w}: 部品の型の重なり`);
      partTypes.add(r.型);
      const items = KIT_TYPES.get(r.型);
      assert.ok(items, `${w}: 型「${r.型}」が model の KIT_TYPES に無い`);
      assert.deepEqual([...names].sort(), [...items.keys()].sort(), `${w}: 項目が model と違う`);
      for (const it of r.項目) { // model の範囲と名簿の範囲が同じ
        const spec = items.get(it.名前);
        assert.equal(spec.型 === '字' ? '字' : spec.型, it.型, `${w}/${it.名前}: 型が model と違う`);
        if (it.型 === '選ぶ') assert.deepEqual([...it.選べる物], [...spec.選べる物], `${w}/${it.名前}`);
        if (it.型 === '整数') assert.deepEqual(it.範囲, spec.範囲, `${w}/${it.名前}`);
        if (it.型 === '字') assert.equal(it.字数, spec.字数, `${w}/${it.名前}`);
      }
    } else {
      assert.equal(typeof r.当てる, 'function', `${w}: 動きは 当てる が要る`);
    }
  }
});

test('K0-2b 名簿の id は、words.mjs の KIT_IDS の 26 個のどれか(見本の行は本番に無い)', async () => {
  const { KIT_IDS } = await import('../public/v4/words.mjs'); // 読めない時は、黙って飛ばさず落ちる(区切り C のコード点検 9)
  assert.equal(KIT_IDS.length, 26); // 第 4 版 10 章で 3D・11 章でトグルを足した
  for (const r of KIT_ROWS) assert.ok(KIT_IDS.includes(r.id), `名簿の外の id: ${r.id}`);
  assert.equal(KIT_ROWS.some((r) => r.id.startsWith('sample-')), false, '見本の行は本番の名簿に置かない');
  const real = KIT_ROWS.map((r) => r.id);
  assert.equal(new Set(real).size, real.length);
});

test('K0-2c 名簿のどの行も、出す CSS・HTML に札の違反と生の記号が出ない(全部の行に悪い字を入れて見る)', () => {
  for (const r of KIT_ROWS) {
    const evil = {};
    for (const it of r.項目) evil[it.名前] = it.型 === '字' ? '<b>"x";{}</style>' : it.既定;
    if (r.区分 === '部品') {
      const s = withRoot([T('e2', '見出し', 'h1'), { id: 'e3', 種類: 'kit', 中身: { 型: r.型, 値: evil } }]);
      ok(s);
      const css = renderCss(s);
      assert.equal(count(css, /<|<\/style/g), 0, `${r.id}: CSS に <`);
      assert.equal(count(css, /\.e3\{/g) >= 1, true, `${r.id}: その物の CSS が出ない`);
      const f = renderSite(s);
      assert.deepEqual(fuda(f.files['index.html']), { style: 0, styleTag: 0, scriptNoSrc: 0, on: 0 }, r.id);
      assert.equal(count(f.files['index.html'], /<b>|<\/style/g), 0, `${r.id}: HTML に生の字`);
      for (const j of f.部品JS) assert.ok(f.files['index.html'].includes(`<script src="kits/${j}.js" defer></script>`), r.id);
    }
  }
});
