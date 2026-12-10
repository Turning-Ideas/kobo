// kits-k6.test.mjs : 部品・動きのテンプレート K6(設計書 4-2 の表の 21〜25。7-3 の K6-1。K6-2 以降の画面は tests/kits-k6-browser.mjs)
// 21〜24 背景の絵の canvas 4 種(粒・つなぐ点・波・季節の粒。JS は kits/bg-canvas.js)/ 25 見えたら紙吹雪(JS は kits/confetti.js)
import test, { after } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import assert from 'node:assert/strict';
import { newSite, checkSite, STYLE_NAMES } from '../public/shared/model.mjs';
import { renderSite, renderCss, renderPage } from '../public/shared/render.mjs';
import { KIT_ROWS, resolveValues } from '../public/shared/kits.mjs'; // kits.mjs から先に読む(行のファイルと読み合うため)
import { KITS_JS_D } from '../public/shared/kits-js-d.mjs';
import { createStore } from '../lib/store.mjs';
import { exportSite, previewSite, KIT_MAX } from '../lib/export.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `k6-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { try { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 1000 }); } catch { /* 次の回で掃除 */ } });
const NOW = '2026-12-08T00:00:00.000Z';
const BOX = (id, 子, pc, extra = {}) => ({ id, 種類: 'box', 中身: {}, 子, ...(pc ? { 見た目: { pc } } : {}), ...extra });
const T = (id, 字 = '字', 段 = 'p') => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段 } });
function withRoot(children) {
  const s = newSite('試験のサイト', { id: 's7k2m9q4x1ab', now: NOW });
  s.ページ[0].中身 = BOX('e1', children);
  return s;
}
const siteOf = (el) => withRoot([T('e9', '見出し', 'h1'), el]);
const ok = (s) => assert.equal(checkSite(s).ok, true, JSON.stringify(checkSite(s).errors.slice(0, 3)));
const count = (s, re) => (s.match(re) || []).length;
const fuda = (html) => ({
  style: count(html, /style\s*=/gi), styleTag: count(html, /<style/gi),
  scriptNoSrc: count(html, /<script(?![^>]*\ssrc=)/gi), on: count(html, /<[^>]*\son[a-z]+\s*=/gi),
});
const row = (id) => KITS_JS_D.find((r) => r.id === id);
const CV = (pc = {}, kids = [T('e3', '中の字')]) => BOX('e2', kids, { 背景: '#ffffff', 背景の絵: '粒', 背景絵の色2: '#3377CC', 背景絵の数: 12, 背景絵の速さ: 'ふつう', ...pc });
const CF = (pc = {}) => BOX('e2', [T('e3', '中の字')], { 紙吹雪: '見えたら', 紙吹雪の色: '#CC3366', 紙吹雪の量: 'ふつう', ...pc });
const EVIL = ['<script>alert(1)</script>', '"onerror="alert(1)', "'><img src=x onerror=alert(1)>", '</style><script>x</script>',
  'a;b{c:d}', '}body{display:none}', 'x";}</style>', '\\"; background:url(http://x/)', '`${alert(1)}`', '{{;;}}"""'];

// ---------- 見本(種類ごと。背景の絵 4 + 季節の形 3(桜は季節の粒の既定と同じ)+ 紙吹雪 3 量)----------
const KINDS = [
  ['粒', CV({ 背景の絵: '粒' })],
  ['つなぐ点', CV({ 背景の絵: 'つなぐ点', 背景絵の数: 40 })],
  ['波', CV({ 背景の絵: '波', 背景絵の数: 3 })],
  ['季節の粒 桜', CV({ 背景の絵: '季節の粒', 季節の形: '桜', 背景絵の色2: '#FFB7C5' })],
  ['季節の粒 雪', CV({ 背景の絵: '季節の粒', 季節の形: '雪', 背景絵の色2: '#FFFFFF' })],
  ['季節の粒 落ち葉', CV({ 背景の絵: '季節の粒', 季節の形: '落ち葉', 背景絵の色2: '#C8641E' })],
  ['紙吹雪 少ない', CF({ 紙吹雪の量: '少ない' })],
  ['紙吹雪 ふつう', CF()],
  ['紙吹雪 多い', CF({ 紙吹雪の量: '多い' })],
];
const isCanvas = (name) => !name.startsWith('紙吹雪');

// ---------- K6-1: 5 行・項目が表どおり ----------
const TABLE = {
  kitCanvasA: ['背景の絵', 'bg-canvas', [['色2', '色', null], ['数', '整数', null], ['速さ', '選ぶ', ['ゆっくり', 'ふつう', '速い']]]],
  kitCanvasB: ['背景の絵', 'bg-canvas', [['色2', '色', null], ['数', '整数', null], ['速さ', '選ぶ', ['ゆっくり', 'ふつう', '速い']]]],
  kitCanvasC: ['背景の絵', 'bg-canvas', [['色2', '色', null], ['数', '整数', null], ['速さ', '選ぶ', ['ゆっくり', 'ふつう', '速い']]]],
  kitSeason: ['背景の絵', 'bg-canvas', [['色2', '色', null], ['数', '整数', null], ['速さ', '選ぶ', ['ゆっくり', 'ふつう', '速い']], ['形', '選ぶ', ['桜', '雪', '落ち葉']]]],
  kitConfetti: ['紙吹雪', 'confetti', [['色', '色', null], ['量', '選ぶ', ['少ない', 'ふつう', '多い']]]],
};
test('K6-1a 名簿に 5 行(words.mjs の KIT_IDS の id)・項目の名前と型と値が設計書 4-2 の表どおり・名簿(KIT_ROWS)に入っている・JS は 2 本', async () => {
  assert.deepEqual(KITS_JS_D.map((r) => r.id), Object.keys(TABLE));
  for (const [id, [型, js, items]] of Object.entries(TABLE)) {
    const r = row(id);
    assert.ok(KIT_ROWS.includes(r), `${id} が KIT_ROWS に入っていない`);
    assert.equal(r.区分, '動き');
    assert.equal(r.型, 型);
    assert.deepEqual(r.項目.map((i) => [i.名前, i.型, i.型 === '選ぶ' ? [...i.選べる物] : null]), items, id);
    for (const it of r.項目.filter((i) => i.型 === '整数')) assert.deepEqual(it.範囲, [1, 80], id);
    assert.equal(r.js, js, id);
    assert.equal(typeof r.包む, 'function', id);
  }
  assert.deepEqual([...new Set(KITS_JS_D.map((r) => r.js))].sort(), ['bg-canvas', 'confetti']);
  let KIT_IDS = null;
  try { ({ KIT_IDS } = await import('../public/v4/words.mjs')); } catch { KIT_IDS = null; }
  if (KIT_IDS !== null) for (const id of Object.keys(TABLE)) assert.ok(KIT_IDS.includes(id), `名簿の外の id: ${id}`);
  assert.equal(KINDS.length, 9);
  assert.equal(KIT_ROWS.filter((r) => /問い合わせ|inquiry|form/i.test(r.id + r.型)).length, 0, '問い合わせは入れない');
});

test('K6-1b model の見た目の名前 8 つ(箱だけ)・値は名簿の物だけ・名簿を直に通すと外の値は既定に戻る・K2 の「背景の動き」は変わらない', () => {
  assert.deepEqual([...STYLE_NAMES.get('背景の絵').選べる物], ['粒', 'つなぐ点', '波', '季節の粒']);
  assert.deepEqual([...STYLE_NAMES.get('背景絵の速さ').選べる物], ['ゆっくり', 'ふつう', '速い']);
  assert.deepEqual([...STYLE_NAMES.get('季節の形').選べる物], ['桜', '雪', '落ち葉']);
  assert.deepEqual([...STYLE_NAMES.get('紙吹雪').選べる物], ['見えたら']);
  assert.deepEqual([...STYLE_NAMES.get('紙吹雪の量').選べる物], ['少ない', 'ふつう', '多い']);
  assert.deepEqual(STYLE_NAMES.get('背景絵の数').範囲, [1, 80]);
  for (const n of ['背景の絵', '背景絵の色2', '背景絵の数', '背景絵の速さ', '季節の形', '紙吹雪', '紙吹雪の色', '紙吹雪の量']) assert.equal(STYLE_NAMES.get(n).使える部品, 'box', n);
  assert.equal(STYLE_NAMES.get('背景の動き').選べる物.length, 9, 'K2 の 9 種は変わらない');
  for (const pc of [{ 背景の絵: '粒' }, { 紙吹雪: '見えたら' }, { 背景絵の数: 5 }, { 紙吹雪の色: '#112233' }]) { // 箱だけ
    assert.equal(checkSite(withRoot([{ ...T('e2', 'x'), 見た目: { pc } }])).ok, false, JSON.stringify(pc));
  }
  for (const bad of [{ 背景の絵: '花火' }, { 背景絵の色2: '#12345' }, { 背景絵の数: 0 }, { 背景絵の数: 81 }, { 背景絵の数: 2.5 }, { 背景絵の速さ: 5 }, { 季節の形: '梅' },
    { 紙吹雪: 'いつも' }, { 紙吹雪の色: 'red' }, { 紙吹雪の量: '山ほど' }, { 背景絵の数: '30' }]) {
    assert.equal(checkSite(withRoot([BOX('e2', [], bad)])).ok, false, JSON.stringify(bad));
  }
  for (const [, el] of KINDS) ok(siteOf(el));
  assert.deepEqual(resolveValues(row('kitCanvasA'), { 色2: 'url(x)', 数: 999, 速さ: '光' }), { 色2: '#6aa7ff', 数: 30, 速さ: 'ふつう' });
  assert.deepEqual(resolveValues(row('kitCanvasB'), { 数: 2.5 }), { 色2: '#6aa7ff', 数: 40, 速さ: 'ふつう' });
  assert.deepEqual(resolveValues(row('kitCanvasC'), { 数: 0 }), { 色2: '#6aa7ff', 数: 3, 速さ: 'ふつう' });
  assert.deepEqual(resolveValues(row('kitSeason'), { 形: '梅', 色2: '#FFB7C5' }), { 色2: '#ffb7c5', 数: 25, 速さ: 'ふつう', 形: '桜' });
  assert.deepEqual(resolveValues(row('kitConfetti'), { 色: 'blue', 量: '山ほど' }), { 色: '#e0457b', 量: 'ふつう' });
});

// ---------- K6-1: 札・悪い字・使っていない物は出ない ----------
test('K6-1c どの種類(9)を書き出しても、HTML に style=・<style・src の無い <script・on…= が 0・CSS に < と !important と url( が無い・使う JS だけ script が出る', () => {
  for (const [name, el] of KINDS) {
    const s = siteOf(el);
    ok(s);
    const r = renderSite(s);
    assert.deepEqual(fuda(r.files['index.html']), { style: 0, styleTag: 0, scriptNoSrc: 0, on: 0 }, name);
    assert.equal(count(r.files['style.css'], /<|!important|url\(|@import|expression/gi), 0, `${name}: 悪い字`);
    assert.equal(count(r.知らせ.map((w) => w.理由 || '').join(''), /決まりに合わない/g), 0, name);
    const js = isCanvas(name) ? 'bg-canvas' : 'confetti';
    assert.deepEqual(r.部品JS, [js], name);
    assert.ok(r.files['index.html'].includes(`<script src="kits/${js}.js" defer></script>`), name);
    assert.equal(count(r.files['index.html'], /<script/g), 1, `${name}: script は 1 本だけ`);
    if (isCanvas(name)) {
      assert.equal(count(r.files['index.html'], /<canvas class="k6-cv" aria-hidden="true" data-k="[abcs]" data-c="#[0-9a-f]{6}" data-n="\d+" data-s="[123]"( data-f="(sakura|snow|leaf)")?><\/canvas>/g), 1, name);
      assert.equal(count(r.files['index.html'], /<canvas/g), 1);
    } else {
      assert.equal(count(r.files['index.html'], /<span class="k6-cf" hidden data-c="#[0-9a-f]{6}" data-q="[123]"><\/span>/g), 1, name);
    }
  }
  // 値が html に出る形(色は小文字・速さは 1〜3・数・季節の形・量)
  const html = renderPage(siteOf(CV({ 背景の絵: '季節の粒', 季節の形: '落ち葉', 背景絵の速さ: '速い', 背景絵の数: 7 })), 'p1').html;
  assert.ok(html.includes('<canvas class="k6-cv" aria-hidden="true" data-k="s" data-c="#3377cc" data-n="7" data-s="3" data-f="leaf"></canvas><p class="e3 txt">中の字</p>'), html);
  assert.ok(renderPage(siteOf(CF({ 紙吹雪の量: '多い' })), 'p1').html.includes('<span class="k6-cf" hidden data-c="#cc3366" data-q="3"></span><p class="e3 txt">中の字</p>'));
});

test('K6-1d 背景の絵の決まり: 字より後ろ・押すのを邪魔しない・箱いっぱい・色の面は箱の背景のまま・数が 1〜80 の外は出さない/紙吹雪の全面 canvas は共通の決まり 1 回', () => {
  const css = renderCss(siteOf(CV({ 背景: '#EEF4FF' })));
  assert.ok(css.includes('.e2{contain:layout}'), css);
  assert.ok(css.includes('.e2>.k6-cv{position:absolute;left:0;top:0;width:100%;height:100%;z-index:-1;display:block;pointer-events:none}'), css);
  assert.ok(/\.e2\{background-color:#eef4ff\}/i.test(css), '箱の背景の色(色の面)は残る');
  assert.equal(count(css, /k6-cf-cv/g), 0, '背景の絵だけでは紙吹雪の決まりは出ない');
  assert.equal(count(css, /animation|@keyframes|transition/g), 0, '動かすのは JS だけ');
  const cf = renderCss(withRoot([T('e9', '見出し', 'h1'), CF(), BOX('e7', [T('e8', 'あ')], { 紙吹雪: '見えたら' })]));
  assert.equal(count(cf, /\.k6-cf-cv\{position:fixed;left:0;top:0;width:100%;height:100%;z-index:2147483000;pointer-events:none\}/g), 1, '共通の決まりは 1 回だけ');
  assert.equal(count(cf, /k6-cv/g), 0, '紙吹雪だけでは背景の絵の決まりは出ない');
  assert.equal(count(cf, /!important/g), 0);
});

test('K6-1e 悪い字: 色・数・種類に変な字を入れても、サイトの形の確かめで断られる・名簿を直に通すと既定に戻って HTML に生の字が出ない', () => {
  for (const e of EVIL) {
    for (const bad of [{ 背景絵の色2: e }, { 紙吹雪の色: e }, { 背景の絵: e }, { 季節の形: e }, { 背景絵の数: e }, { 紙吹雪の量: e }]) {
      assert.equal(checkSite(withRoot([BOX('e2', [], bad)])).ok, false, `${JSON.stringify(bad)}`);
    }
    for (const id of Object.keys(TABLE)) {
      const r = row(id);
      const v = resolveValues(r, Object.fromEntries(r.項目.map((i) => [i.名前, e])));
      const w = r.包む('', v);
      assert.equal(count(w, /<script|<img |<\/style|on[a-z]+\s*=|style\s*=/gi), 0, `${id}: ${e}`);
      assert.equal(count(w, /<canvas|<span/g), 1);
    }
  }
});

test('K6-1f 使っていない物の CSS・script・canvas は出ない(何も使わない・背景の絵だけ・紙吹雪だけ)・2 つ使っても script は 1 本ずつ・箱は編集の窓(canvas)で包まない', () => {
  const NOT = /k6-|bg-canvas|confetti|<canvas|contain:layout/g;
  const none = renderSite(withRoot([T('e9', '見出し', 'h1'), T('e2', '字')]));
  assert.equal(count(none.files['style.css'] + none.files['index.html'], NOT), 0);
  assert.deepEqual(none.部品JS, []);
  const cv = renderSite(siteOf(CV()));
  assert.equal(count(cv.files['style.css'] + cv.files['index.html'], /confetti|k6-cf/g), 0, '背景の絵だけ: 紙吹雪は出ない');
  const cf = renderSite(siteOf(CF()));
  assert.equal(count(cf.files['style.css'] + cf.files['index.html'], /bg-canvas|k6-cv|<canvas/g), 0, '紙吹雪だけ: 背景の絵は出ない');
  const two = renderSite(withRoot([T('e9', '見出し', 'h1'), CV(), { ...CV({ 背景の絵: '波' }, [T('e6', 'う')]), id: 'e5' }, BOX('e7', [T('e8', 'あ')], { 紙吹雪: '見えたら' })]));
  assert.deepEqual(two.部品JS.sort(), ['bg-canvas', 'confetti']);
  assert.equal(count(two.files['index.html'], /<script src="kits\/bg-canvas\.js" defer><\/script>/g), 1);
  assert.equal(count(two.files['index.html'], /<script src="kits\/confetti\.js" defer><\/script>/g), 1);
  assert.equal(count(two.files['index.html'], /<canvas/g), 2);
  // 編集の窓(canvas)では包まない・script も出ない(色の面)
  for (const [name, el] of KINDS) {
    const c = renderPage(siteOf(el), 'p1', { mode: 'canvas' }).html;
    assert.equal(count(c, /<canvas|k6-|<script/g), 0, `${name}: 編集の窓では包まない`);
    assert.ok(c.includes('<div class="e2 box" id="e2"><p class="e3 txt">中の字</p></div>'), c);
  }
});

test('K6-1g 箱が 1 つで 2 つの絵を持てる事: 横に送る(K5)と背景の絵を重ねても、canvas は送る入れものの外・字は包みの中に残る', () => {
  const el = BOX('e2', [T('e3', 'あ'), T('e4', 'い')], { 横に送る: '手で', 背景の絵: '粒', 背景絵の数: 5 });
  const s = siteOf(el);
  ok(s);
  const html = renderPage(s, 'p1').html;
  const i = html.indexOf('<canvas'), j = html.indexOf('<div class="k5-car"');
  assert.ok(i >= 0 && j > i, html);
  assert.deepEqual(renderSite(s).部品JS.sort(), ['bg-canvas', 'carousel']);
});

// ---------- JS の中身の見張り ----------
function jsProblems(js) { // 問題の名前の並び(空なら OK)
  const code = js.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  const out = [];
  for (const [name, re] of [['innerHTML', /innerHTML/], ['outerHTML', /outerHTML/], ['insertAdjacentHTML', /insertAdjacentHTML/], ['document.write', /document\.write/], ['eval', /\beval\s*\(/], ['Function', /new Function|Function\s*\(/],
    ['fetch', /\bfetch\s*\(/], ['XMLHttpRequest', /XMLHttpRequest/], ['WebSocket', /WebSocket/], ['sendBeacon', /sendBeacon/], ['import', /\bimport\b/], ['export', /\bexport\b/], ['http', /https?:/],
    ['setTimeout の字', /setTimeout\s*\(\s*['"]/], ['保存', /localStorage|sessionStorage|cookie/], ['style 属性', /setAttribute\(\s*['"]style/]]) {
    if (re.test(code)) out.push(name);
  }
  if (!/data-still/.test(code)) out.push('編集の窓の印が無い');
  if (!/prefers-reduced-motion: reduce/.test(code)) out.push('動きを減らす設定が無い');
  return out;
}
const bgJs = () => fs.readFileSync(path.join(ROOT, 'public', 'kits', 'bg-canvas.js'), 'utf8');
const cfJs = () => fs.readFileSync(path.join(ROOT, 'public', 'kits', 'confetti.js'), 'utf8');

test('K6-1h JS 2 本: それぞれ 8192 バイト以下・2 本使っても合計 24576 以下・ふつうの script・危ない形が 0・編集の窓の印・動きを減らす設定', () => {
  assert.equal(KIT_MAX, 8192);
  let sum = 0;
  for (const f of ['bg-canvas.js', 'confetti.js']) {
    const size = fs.statSync(path.join(ROOT, 'public', 'kits', f)).size;
    assert.ok(size <= KIT_MAX, `${f}: ${size} バイト`);
    sum += size;
  }
  assert.ok(sum + fs.statSync(path.join(ROOT, 'public', 'kits', 'carousel.js')).size <= 24576, `3 本の合計 ${sum}`);
  assert.deepEqual(jsProblems(bgJs()), []);
  assert.deepEqual(jsProblems(cfJs()), []);
});

test('K6-1i 動きの約束(JS の字を見る): 背景=見えない間・タブが見えない間は止まる・窓の大きさで描き直す・止まった 1 枚・createElement 無し/紙吹雪=見えたら 1 回・終わったら取り除く・動きを減らす設定では出さない', () => {
  const bg = bgJs();
  assert.ok(/IntersectionObserver/.test(bg) && /d\.hidden/.test(bg) && /visibilitychange/.test(bg), '見えない間・タブが見えない間');
  assert.ok(/ResizeObserver/.test(bg), '窓の大きさ');
  assert.ok(/reduce\.matches/.test(bg) && /reduce\.addEventListener\('change'/.test(bg), '動きを減らす設定(変わった時も見る)');
  assert.ok(/cancelAnimationFrame/.test(bg));
  assert.ok(/Math\.min\(n, 8\)/.test(bg) && /num\(cv, 'data-n', 1, 80/.test(bg), '粒の数の上限は名簿の 80・波は 8 層まで');
  assert.ok(/devicePixelRatio/.test(bg) && /Math\.min\(w\.devicePixelRatio \|\| 1, 2\)/.test(bg), '高精細は 2 倍まで(重くしない)');
  const cf = cfJs();
  assert.ok(/IntersectionObserver/.test(cf) && /io\.disconnect\(\)/.test(cf), '見えたら 1 回だけ');
  assert.ok(/removeChild\(cv\)/.test(cf), '終わったら全面の canvas を取り除く');
  assert.ok(/reduce && reduce\.matches\) return/.test(cf), '動きを減らす設定では出さない');
  assert.ok(/k6-cf-cv/.test(cf) && !/\.style\b/.test(cf), '見た目は CSS の決まり(JS から style は書かない)');
  assert.ok(/aria-hidden/.test(cf) && /setTimeout\(finish/.test(cf), '読み上げない・かならず終わる');
});

test('K6-1j 外すと落ちる(JS の測り): 守りを外した写しは、測り(jsProblems)が見つける', () => {
  const tries = [
    ['編集の窓の見張りを外す', bgJs().replace("if (h.hasAttribute('data-still')) return;", ''), '編集の窓の印が無い'],
    ['動きを減らす設定を見ない', cfJs().split('prefers-reduced-motion: reduce').join('prefers-reduced-motion: no-preference'), '動きを減らす設定が無い'],
    ['innerHTML を使う', bgJs().replace("cv.setAttribute('data-k6', '1');", "cv.parentNode.innerHTML = '';"), 'innerHTML'],
    ['通信する', cfJs().replace('var SEC = 3.5;', "var SEC = 3.5; fetch('x');"), 'fetch'],
    ['外の読み込み', cfJs().replace('var SEC = 3.5;', "var SEC = 3.5; var u = 'http://x/';"), 'http'],
    ['style 属性を書く', cfJs().replace("cv.className = 'k6-cf-cv';", "cv.setAttribute('style', 'x');"), 'style 属性'],
  ];
  for (const [what, js, want] of tries) {
    assert.ok(jsProblems(js).includes(want), `${what}: 測りが見つけない(${jsProblems(js)})`);
  }
  assert.deepEqual(jsProblems(bgJs()), [], '本物は通る');
});

// ---------- 書き出し・下見で kits/ に写る(K0b の口を、本物の名簿と本物の JS で通す) ----------
function siteInStore(name, makeSite) {
  const outDir = path.join(TMP, name);
  const store = createStore({ outDir });
  const id = store.createSite('試験の店').site.id;
  const site = makeSite(store.openSite(id).site);
  fs.writeFileSync(store.siteFile(id), JSON.stringify(site, null, 2));
  return { store, id, outDir };
}
const listing = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map((x) => String(x).replaceAll('\\', '/')).sort() : []);

test('K6-1k 書き出しと下見: 使った JS だけ kits/ に写る(本物と同じ中身・8192 以下)・script は kits/<名前>.js を指す・使わないサイトでは kits/ が出来ない', () => {
  const both = siteInStore('both', (site) => { site.ページ[0].中身 = BOX('e1', [T('e9', '見出し', 'h1'), CV(), BOX('e7', [T('e8', 'あ')], { 紙吹雪: '見えたら' })]); return site; });
  const r = exportSite({ store: both.store, id: both.id });
  assert.equal(r.ok, true, JSON.stringify(r));
  const dest = path.join(both.outDir, '書き出し', both.id);
  assert.deepEqual(listing(dest).filter((f) => f.startsWith('kits/')), ['kits/bg-canvas.js', 'kits/confetti.js']);
  for (const f of ['bg-canvas.js', 'confetti.js']) {
    const written = fs.readFileSync(path.join(dest, 'kits', f));
    assert.deepEqual(written, fs.readFileSync(path.join(ROOT, 'public', 'kits', f)));
    assert.ok(written.length <= 8192);
  }
  const html = fs.readFileSync(path.join(dest, 'index.html'), 'utf8');
  assert.ok(html.includes('<script src="kits/bg-canvas.js" defer></script>') && html.includes('<script src="kits/confetti.js" defer></script>'));
  const pv = previewSite({ store: both.store, id: both.id });
  assert.equal(pv.ok, true, JSON.stringify(pv));
  const pdir = path.join(both.outDir, '下見', both.id);
  assert.deepEqual(listing(pdir).filter((f) => f.startsWith('kits/')), ['kits/bg-canvas.js', 'kits/confetti.js'], '下見にも写る');
  // 背景の絵だけ → bg-canvas.js だけ
  const only = siteInStore('only', (site) => { site.ページ[0].中身 = BOX('e1', [T('e9', '見出し', 'h1'), CV({ 背景の絵: '波' })]); return site; });
  assert.equal(exportSite({ store: only.store, id: only.id }).ok, true);
  assert.deepEqual(listing(path.join(only.outDir, '書き出し', only.id)).filter((f) => f.startsWith('kits/')), ['kits/bg-canvas.js']);
  const none = siteInStore('none', (site) => site);
  assert.equal(exportSite({ store: none.store, id: none.id }).ok, true);
  assert.deepEqual(listing(path.join(none.outDir, '書き出し', none.id)).filter((f) => f.startsWith('kits')), []);
});

test('K6-1l 外すと落ちる: 描く部品が「包んだ時に JS を足す」をやめた写しでは、書き出しが JS を読まず(部品JS が空)・測りがそれを見つける', async () => {
  const dir = path.join(TMP, 'nojs', 'shared');
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(path.join(ROOT, 'public', 'shared'))) {
    let t = fs.readFileSync(path.join(ROOT, 'public', 'shared', f), 'utf8');
    if (f === 'render.mjs') { const t2 = t.replace('kids = w; if (typeof row.js', 'kids = w; if (false && typeof row.js'); assert.notEqual(t2, t, '写しの直しが当たっていない'); t = t2; }
    fs.writeFileSync(path.join(dir, f), t);
  }
  const u = (f) => pathToFileURL(path.join(dir, f)).href + `?k6n=${process.pid}`;
  const model = await import(u('model.mjs'));
  const mod = await import(u('render.mjs'));
  const s = model.newSite('試験', { id: 's7k2m9q4x1ab', now: NOW });
  s.ページ[0].中身 = BOX('e1', [T('e9', '見出し', 'h1'), CV()]);
  const r = mod.renderSite(s);
  assert.deepEqual(r.部品JS, []);
  assert.equal(r.files['index.html'].includes('kits/bg-canvas.js'), false);
  assert.ok(r.files['index.html'].includes('k6-cv'), '置き場は出ている(だから、JS が無いと色の面のままになる形)');
  assert.deepEqual(renderSite(siteOf(CV())).部品JS, ['bg-canvas'], '本物は読む');
});

test('K6-1m 外すと落ちる: 背景の置き場の「押すのを邪魔しない・字より後ろ」を外した写しでは、決まりの測りが落ちる', async () => {
  const dir = path.join(TMP, 'noptr', 'shared');
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(path.join(ROOT, 'public', 'shared'))) {
    let t = fs.readFileSync(path.join(ROOT, 'public', 'shared', f), 'utf8');
    if (f === 'kits-js-d.mjs') { const t2 = t.replace(';z-index:-1;display:block;pointer-events:none}', ';display:block}'); assert.notEqual(t2, t); t = t2; }
    fs.writeFileSync(path.join(dir, f), t);
  }
  const u = (f) => pathToFileURL(path.join(dir, f)).href + `?k6p=${process.pid}`;
  const model = await import(u('model.mjs'));
  const mod = await import(u('render.mjs'));
  const s = model.newSite('試験', { id: 's7k2m9q4x1ab', now: NOW });
  s.ページ[0].中身 = BOX('e1', [T('e9', '見出し', 'h1'), CV()]);
  const css = mod.renderCss(s);
  assert.equal(css.includes('z-index:-1;display:block;pointer-events:none'), false, '写しは外れている');
  assert.ok(renderCss(siteOf(CV())).includes('z-index:-1;display:block;pointer-events:none'), '本物は付いている(K6-1d の測りが見つける)');
});
