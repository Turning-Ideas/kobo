// kits-k5.test.mjs : 部品・動きのテンプレート K5(設計書 4-2 の表の 16〜19。7-3 の K5-1・K5-2。K5-3・K5-4 は tests/kits-k5-browser.mjs)
// 16 横に送る(箱の見た目+kits/carousel.js)/ 17 メニュー / 18 ページの案内 / 19 商品カード(集まり+さわると。新しい行は足さない)
// 20 問い合わせは入れない。
import test, { after } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import assert from 'node:assert/strict';
import { newSite, checkSite, STYLE_NAMES, KIT_TYPES } from '../public/shared/model.mjs';
import { renderSite, renderCss, renderPage } from '../public/shared/render.mjs';
import { KIT_ROWS, resolveValues } from '../public/shared/kits.mjs'; // kits.mjs から先に読む(行のファイルと読み合うため)
import { KITS_PARTS_B } from '../public/shared/kits-parts-b.mjs';
import { createStore } from '../lib/store.mjs';
import { exportSite, previewSite, KIT_MAX } from '../lib/export.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `k5-${process.pid}`);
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
const KIT = (id, 型, 値 = {}, extra = {}) => ({ id, 種類: 'kit', 中身: { 型, 値 }, ...extra });
const siteOf = (el) => withRoot([T('e9', '見出し', 'h1'), el]);
const ok = (s) => assert.equal(checkSite(s).ok, true, JSON.stringify(checkSite(s).errors.slice(0, 3)));
const count = (s, re) => (s.match(re) || []).length;
const fuda = (html) => ({
  style: count(html, /style\s*=/gi), styleTag: count(html, /<style/gi),
  scriptNoSrc: count(html, /<script(?![^>]*\ssrc=)/gi), on: count(html, /<[^>]*\son[a-z]+\s*=/gi),
});
const row = (id) => KITS_PARTS_B.find((r) => r.id === id);
const CAR = (pc = {}, kids = [T('e3', 'あ'), T('e4', 'い'), T('e5', 'う')]) => BOX('e2', kids, { 横に送る: '自動で', 送る間隔: '速い', 点の色: '#CC3366', ...pc });
const EVIL = ['<script>alert(1)</script>', '"onerror="alert(1)', "'><img src=x onerror=alert(1)>", '</style><script>x</script>',
  'a;b{c:d}', '}body{display:none}', 'x";}</style>', '\\"; background:url(http://x/)', '`${alert(1)}`', '{{;;}}"""'];

// ---------- 見本(種類ごと。横に送る 2 + メニュー 2 + ページの案内 3 = 7 種類)----------
const KINDS = [
  ['横に送る 手で', CAR({ 横に送る: '手で' })],
  ['横に送る 自動で', CAR()],
  ['メニュー 横', KIT('e2', 'メニュー', { 色: '#223355', 並び: '横' })],
  ['メニュー 縦', KIT('e2', 'メニュー', { 色: '#223355', 並び: '縦' })],
  ...['下線', '丸', '背景'].map((k) => [`ページの案内 ${k}`, KIT('e2', 'ページの案内', { 色: '#336699', 印の形: k })]),
];

// ---------- K5-1: 3 行・項目が表どおり ----------
const TABLE = {
  kitCarousel: ['動き', '横に送る', [['送り方', '選ぶ', ['手で', '自動で']], ['間隔', '選ぶ', ['ゆっくり', 'ふつう', '速い']], ['点の色', '色', null], ['向き', '選ぶ', ['横', '縦']], ['見える数', '整数', null], ['送る速さ', '選ぶ', ['ゆっくり', 'ふつう', '速い']], ['乗せると止まる', '選ぶ', ['はい', 'いいえ']]]], // 第 4 版 11 章で 4 つ足した
  kitMenu: ['部品', 'メニュー', [['色', '色', null], ['並び', '選ぶ', ['横', '縦']]]],
  kitNav: ['部品', 'ページの案内', [['色', '色', null], ['印の形', '選ぶ', ['下線', '丸', '背景']]]],
};
test('K5-1a 名簿に 3 行(words.mjs の KIT_IDS の id)・項目の名前と型と値が設計書 4-2 の表どおり・名簿(KIT_ROWS)に入っている・JS は横に送るだけ', () => {
  assert.deepEqual(KITS_PARTS_B.map((r) => r.id), Object.keys(TABLE));
  for (const [id, [区分, 型, items]] of Object.entries(TABLE)) {
    const r = row(id);
    assert.ok(KIT_ROWS.includes(r), `${id} が KIT_ROWS に入っていない`);
    assert.equal(r.区分, 区分);
    assert.equal(r.型, 型);
    assert.deepEqual(r.項目.map((i) => [i.名前, i.型, i.型 === '選ぶ' ? [...i.選べる物] : null]), items, id);
    assert.equal(r.js, id === 'kitCarousel' ? 'carousel' : null, id);
  }
  assert.equal(KIT_ROWS.filter((r) => r.id === 'kitProductCard').length, 0, '商品カードは新しい行を持たない(集まり+さわると)');
  assert.equal(KIT_ROWS.filter((r) => /問い合わせ|inquiry|form/i.test(r.id + r.型)).length, 0, '問い合わせは入れない');
  assert.equal(KINDS.length, 7);
});

test('K5-1b メニュー・ページの案内は model の KIT_TYPES と項目が同じ・横に送るの 3 つは model の見た目の名前(箱だけ)・値は名簿の物だけ', () => {
  for (const id of ['kitMenu', 'kitNav']) {
    const r = row(id);
    const items = KIT_TYPES.get(r.型);
    assert.deepEqual(r.項目.map((i) => i.名前).sort(), [...items.keys()].sort(), id);
    for (const it of r.項目) if (it.型 === '選ぶ') assert.deepEqual([...it.選べる物], [...items.get(it.名前).選べる物], `${id}/${it.名前}`);
  }
  assert.deepEqual([...STYLE_NAMES.get('横に送る').選べる物], ['手で', '自動で']);
  assert.deepEqual([...STYLE_NAMES.get('送る間隔').選べる物], ['ゆっくり', 'ふつう', '速い']);
  assert.deepEqual(STYLE_NAMES.get('点の色'), { 型: '色', 使える部品: 'box' });
  for (const n of ['横に送る', '送る間隔', '点の色']) assert.equal(STYLE_NAMES.get(n).使える部品, 'box', n);
  // 箱だけ(文字・絵・ボタンには使えない)
  for (const pc of [{ 横に送る: '手で' }, { 送る間隔: '速い' }, { 点の色: '#112233' }]) {
    assert.equal(checkSite(withRoot([{ ...T('e2', 'x'), 見た目: { pc } }])).ok, false, JSON.stringify(pc));
  }
  for (const bad of [{ 横に送る: 'する' }, { 送る間隔: '1秒' }, { 点の色: 'red' }, { 点の色: '#12345' }, { 横に送る: true }]) {
    assert.equal(checkSite(withRoot([BOX('e2', [], bad)])).ok, false, JSON.stringify(bad));
  }
  ok(withRoot([CAR()]));
  for (const [型, bad] of [['メニュー', { 並び: '斜め' }], ['メニュー', { 色: 'blue' }], ['ページの案内', { 印の形: '星' }], ['ページの案内', { 色: 'url(x)' }]]) {
    assert.equal(checkSite(siteOf(KIT('e2', 型, bad))).ok, false, `${型} ${JSON.stringify(bad)}`);
  }
  // 名簿を直に通すと、外の値は既定に戻る
  assert.deepEqual(resolveValues(row('kitCarousel'), { 送り方: '自動;', 間隔: '1', 点の色: 'url(x)' }), { 送り方: '手で', 間隔: 'ふつう', 点の色: '#336699', 向き: '横', 見える数: 1, 送る速さ: 'ふつう', 乗せると止まる: 'はい' });
  assert.deepEqual(resolveValues(row('kitMenu'), { 並び: 'x', 色: '#ABCDEF' }), { 色: '#abcdef', 並び: '横' });
  assert.deepEqual(resolveValues(row('kitNav'), {}), { 色: '#336699', 印の形: '下線' });
});

test('K5-1c 商品カード(19): 集まり(add-panel の setProductCard)+さわると(K1)で、新しい行なしに動く(名簿を通る・書き出せる・さわるとの決まりが出る)', async () => {
  const { buildItem } = await import('../public/v4/add-panel.js'); // 読めない時は、黙って飛ばさず落ちる(区切り C のコード点検 9)
  let n = 1;
  const card = buildItem('setProductCard', () => `e${++n}`, []);
  assert.equal(card.種類, 'box');
  assert.deepEqual(card.子.map((k) => k.種類), ['image', 'text', 'text', 'button'], '絵+名前+値段の字+ボタン');
  card.見た目.pc.さわると = '浮く';
  card.見た目.pc.枠の色 = '#CC3366';
  const s = withRoot([T('e90', '見出し', 'h1'), card]);
  card.子[0].中身.絵 = '';
  ok(s);
  const r = renderSite(s);
  const css = r.files['style.css'];
  assert.ok(new RegExp(`html:not\\(\\[data-still\\]\\) \\.${card.id}:hover`).test(css), css.slice(0, 300));
  assert.equal(count(css, /k5-/g), 0, 'k5 の決まりは出ない');
  assert.deepEqual(r.部品JS, []);
});

// ---------- K5-2: 札・悪い字・ファイル名・使っていない物は出ない ----------
function threePages(name2 = '2 ページ目') {
  const s = withRoot([T('e9', '見出し', 'h1'), KIT('e2', 'メニュー'), KIT('e3', 'ページの案内')]);
  s.ページ.push({ id: 'p2', ファイル名: 'menu', 名前: name2, 中身: BOX('e6', [T('e7', '見出し', 'h1'), KIT('e8', 'ページの案内')]) });
  s.ページ.push({ id: 'p3', ファイル名: 'access-2', 名前: '3 ページ目', 中身: BOX('e10', [T('e11', '見出し', 'h1')]) });
  return s;
}
test('K5-2a どの種類(7)を書き出しても、HTML に style=・<style・src の無い <script・on…= が 0・CSS に < と !important と url( が無い・横に送るだけ JS が 1 本', () => {
  for (const [name, el] of KINDS) {
    const s = siteOf(el);
    ok(s);
    const r = renderSite(s);
    assert.deepEqual(fuda(r.files['index.html']), { style: 0, styleTag: 0, scriptNoSrc: 0, on: 0 }, name);
    assert.equal(count(r.files['style.css'], /<|!important|url\(|@import|expression/gi), 0, `${name}: 悪い字`);
    assert.deepEqual(r.部品JS, name.startsWith('横に送る') ? ['carousel'] : [], name);
    assert.equal(count(r.知らせ.map((w) => w.理由 || '').join(''), /決まりに合わない/g), 0, name);
    if (!name.startsWith('横に送る')) assert.equal(count(r.files['index.html'], /class="e2 kit kit-k-/g), 1, `${name}: 部品が 1 つ出る`);
    else assert.ok(r.files['index.html'].includes('<script src="kits/carousel.js" defer></script>'), name);
  }
});

test('K5-2b 悪い字: ページの名前に < と " などを入れても、メニュー・ページの案内の HTML に生で出ない・リンクはサイトのファイル名だけ・今のページに印', () => {
  for (const e of EVIL) {
    const s = threePages(e);
    ok(s);
    const r = renderSite(s);
    for (const [file, html] of Object.entries(r.files).filter(([n]) => n.endsWith('.html'))) {
      assert.deepEqual(fuda(html), { style: 0, styleTag: 0, scriptNoSrc: 0, on: 0 }, `${file}: ${e}`);
      assert.equal(count(html, /<script>|<img |<\/style/g), 0, `${file}: 生の字 ${e}`);
      const hrefs = [...html.matchAll(/<a href="([^"]*)"/g)].map((m) => m[1]);
      for (const h of hrefs) assert.ok(['index.html', 'menu.html', 'access-2.html'].includes(h), `${file}: 名簿の外の行き先 ${h}`);
    }
    // 名前の字は、escape されて残る(消えない)
    assert.ok(r.files['index.html'].includes(`&lt;`) || !e.includes('<'), e);
    assert.equal(renderCss(s), renderCss(threePages('x')), `CSS の形が変わった: ${e}`);
  }
  const r = renderSite(threePages());
  const idx = r.files['index.html'];
  assert.equal(count(idx, /<li><a href="/g), 6, '2 つの部品 × 3 ページ');
  assert.equal(count(idx, /aria-current="page"/g), 2, '今のページの印は、部品ごとに 1 つ');
  assert.ok(idx.includes('<a href="index.html" aria-current="page">トップ</a>'), idx);
  assert.ok(!idx.includes('<a href="menu.html" aria-current'), '別のページに印は付かない');
  const menu = r.files['menu.html'];
  assert.ok(menu.includes('<a href="menu.html" aria-current="page">2 ページ目</a>') && count(menu, /aria-current/g) === 1, menu);
  assert.equal(count(idx, /href="https?:|href="\/\/|href="javascript|href="\.\./gi), 0);
});

test('K5-2c リンクの行き先は名簿の物だけ: 行に外の URL・../ ・javascript: ・大文字を渡しても出さない・見張りを外した写しでは出る(測りが効いている)', async () => {
  const BADF = ['javascript:alert(1)', 'https://evil.example/x', '../x', 'a/b', 'A', '', 'x'.repeat(41), 'a b', 'a"b'];
  const ctx = { ページ: [...BADF.map((f) => ({ 名前: 'x', ファイル名: f })), { 名前: '本物', ファイル名: 'menu' }], 今: 'menu' };
  for (const id of ['kitMenu', 'kitNav']) {
    const h = row(id).html({ 色: '#223355', 並び: '横', 印の形: '下線' }, ctx);
    assert.deepEqual([...h.matchAll(/href="([^"]*)"/g)].map((m) => m[1]), ['menu.html'], id);
    assert.equal(row(id).html({ 色: '#223355' }, undefined).includes('<a '), false, `${id}: 名簿が無ければ空`);
  }
  // 写し(出力/_tmp/k5-<pid>/…/shared/)で、名簿のファイル名の見張り(FILE.test)を外す。本物は変えない
  const dir = path.join(TMP, 'loose', 'shared');
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(path.join(ROOT, 'public', 'shared'))) {
    let t = fs.readFileSync(path.join(ROOT, 'public', 'shared', f), 'utf8');
    if (f === 'kits-parts-b.mjs') { const t2 = t.replace('FILE.test(p.ファイル名)', 'true'); assert.notEqual(t2, t, '写しの直しが当たっていない'); t = t2; }
    fs.writeFileSync(path.join(dir, f), t);
  }
  const url = (f) => pathToFileURL(path.join(dir, f)).href; // 写しは専用の場所(道が違うので、本物と混ざらない)。query は付けない(読み合う行のファイルが別物になるため)
  await import(url('kits.mjs'));
  const loose = await import(url('kits-parts-b.mjs'));
  const lh = loose.KITS_PARTS_B.find((r) => r.id === 'kitNav').html({ 色: '#223355', 印の形: '下線' }, ctx);
  assert.ok(lh.includes('javascript:alert(1)'), '測りが効いていない(見張りを外した写しでは、悪い行き先が出る)');
});

test('K5-2d 使っていない物の CSS と script は出ない(何も使わない・横に送るだけ・メニューだけ)・同じ型を 2 つ使っても共通の決まりは増えない', () => {
  const NOT = /k5-|k-menu|k-nav|k-carousel|carousel\.js|details-content/g;
  const none = renderSite(withRoot([T('e9', '見出し', 'h1'), T('e2', '字')]));
  assert.equal(count(none.files['style.css'] + none.files['index.html'], NOT), 0);
  assert.deepEqual(none.部品JS, []);
  const car = renderSite(siteOf(CAR()));
  assert.equal(count(car.files['style.css'], /k5-(l|s|bars|nl|d)\b|details-content/g), 0, '横に送るだけ: メニュー・案内の決まりは出ない');
  const men = renderSite(siteOf(KIT('e2', 'メニュー')));
  assert.equal(count(men.files['style.css'], /k5-(car|track|btn|dot|nl)|aria-current=true/g), 0, 'メニューだけ: 横に送る・案内の決まりは出ない');
  assert.equal(count(men.files['index.html'], /<script/g), 0);
  const nv = renderSite(siteOf(KIT('e2', 'ページの案内')));
  assert.equal(count(nv.files['style.css'], /k5-(car|track|btn|dot|s|l|bars)\b/g), 0, '案内だけ: ほかの決まりは出ない');
  // 横に送るを使うと、送る入れものは 1 つ・script は 1 本(2 つ使っても)
  const two = renderSite(withRoot([T('e9', '見出し', 'h1'), CAR(), BOX('e7', [T('e8', 'あ'), T('e10', 'い')], { 横に送る: '手で' })]));
  assert.equal(count(two.files['index.html'], /<script src="kits\/carousel\.js" defer><\/script>/g), 1);
  assert.equal(count(two.files['index.html'], /class="k5-car"/g), 2);
});

test('K5-2e 横に送る: 箱の子を入れものに包む(JS なしで手で送れる決まり)・自動送りの値は data- 属性・編集の窓(canvas)では包まない・今の箱の並びの決まりは残る', () => {
  const s = siteOf(CAR({ 並び: '横', すき間: 12 }));
  ok(s);
  const html = renderPage(s, 'p1').html;
  assert.ok(html.includes('<div class="e2 box" id="e2"><div class="k5-car" data-auto="1" data-ms="3000" data-n="1" data-sp="500" data-hover="1"><div class="k5-track" role="group" aria-label="横に送る" tabindex="0"><p class="e3 txt">あ</p>'), html);
  const manual = renderPage(siteOf(CAR({ 横に送る: '手で', 送る間隔: 'ゆっくり' })), 'p1').html;
  assert.ok(manual.includes('<div class="k5-car" data-ms="8000" data-n="1" data-sp="500" data-hover="1">') && !manual.includes('data-auto'), manual);
  assert.ok(renderPage(siteOf(CAR({ 送る間隔: 'ふつう' })), 'p1').html.includes('data-ms="5000"'));
  const canvas = renderPage(s, 'p1', { mode: 'canvas' }).html;
  assert.equal(count(canvas, /k5-car|k5-track|<script/g), 0, '編集の窓では包まない');
  assert.ok(canvas.includes('<div class="e2 box" id="e2"><p class="e3 txt">あ</p>'), canvas);
  const css = renderCss(s);
  assert.ok(css.includes('.e2 .k5-track{display:flex;position:relative;gap:inherit;overflow-x:auto;scroll-snap-type:x mandatory}'), css);
  assert.ok(css.includes('.e2 .k5-track>*{flex:none;max-width:100%;scroll-snap-align:start}'), css);
  assert.ok(/\.e2\{[^}]*gap:12px/.test(css), '箱のすき間は残る');
  assert.ok(css.includes('.e2{--k5c:#cc3366}'));
  assert.ok(css.includes('.e2 .k5-car[data-k5] .k5-track{scrollbar-width:none}'), '矢印と点が付いた時だけ棒を隠す');
  assert.equal(css.split('\n').filter((l) => /scrollbar|-webkit-scrollbar/.test(l) && !l.includes('[data-k5]')).length, 0, 'JS が無い時は棒を隠さない');
  assert.ok(css.includes('html[data-still] .e2{flex-wrap:nowrap;overflow-x:auto}'), '編集の窓では箱が横に送れる');
  // 動きを減らす設定: なめらかに動く決まりを止める
  const i = css.indexOf('@media (prefers-reduced-motion:reduce){');
  assert.ok(i >= 0 && css.slice(i).includes('html:not([data-still]) .e2 .k5-track{scroll-behavior:auto}'), css);
  assert.equal(count(css, /!important/g), 0);
  // 動く決まり(animation・transition)は CSS に無い(動かすのは JS だけ。JS は動きを減らす設定で自動送りを止める)
  assert.equal(count(css.split('\n').filter((l) => /k5-/.test(l)).join('\n'), /animation|transition|@keyframes/g), 0);
});

test('K5-2f carousel.js: 8192 バイト以下・ふつうの script(module でない)・innerHTML・eval・通信・外の読み込みなし・編集の窓の印・動きを減らす設定・乗せる/キーの的で止まる', () => {
  const file = path.join(ROOT, 'public', 'kits', 'carousel.js');
  const js = fs.readFileSync(file, 'utf8');
  assert.ok(fs.statSync(file).size <= KIT_MAX, `${fs.statSync(file).size} バイト`);
  assert.equal(KIT_MAX, 8192);
  const code = js.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  for (const bad of [/innerHTML/, /outerHTML/, /insertAdjacentHTML/, /document\.write/, /\beval\s*\(/, /new Function|Function\s*\(/, /\bfetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /sendBeacon/, /\bimport\b/, /\bexport\b/, /https?:/, /setTimeout\s*\(\s*['"]/, /localStorage|sessionStorage|cookie/]) {
    assert.equal(bad.test(code), false, `使ってはいけない形: ${bad}`);
  }
  assert.ok(/data-still/.test(code), '編集の窓の印');
  assert.ok(/prefers-reduced-motion: reduce/.test(code), '動きを減らす設定');
  for (const ev of ['mouseenter', 'mouseleave', 'focusin', 'focusout']) assert.ok(code.includes(`'${ev}'`), ev);
  assert.ok(/d\.hidden/.test(code), 'タブが見えない間は止まる');
  assert.ok(/createElement/.test(code) && /textContent/.test(code), '矢印と点は createElement で作る');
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

test('K5-2g 書き出しと下見: 横に送るを使ったサイトだけ kits/carousel.js が写る(本物と同じ中身・8192 以下)・script は kits/carousel.js を指す・使わないサイトでは kits/ が出来ない', () => {
  const car = siteInStore('car', (site) => { site.ページ[0].中身 = BOX('e1', [T('e9', '見出し', 'h1'), CAR()]); return site; });
  const r = exportSite({ store: car.store, id: car.id });
  assert.equal(r.ok, true, JSON.stringify(r));
  const dest = path.join(car.outDir, '書き出し', car.id);
  assert.ok(listing(dest).includes('kits/carousel.js'), listing(dest).join(','));
  const written = fs.readFileSync(path.join(dest, 'kits', 'carousel.js'));
  assert.deepEqual(written, fs.readFileSync(path.join(ROOT, 'public', 'kits', 'carousel.js')));
  assert.ok(written.length <= 8192);
  assert.ok(fs.readFileSync(path.join(dest, 'index.html'), 'utf8').includes('<script src="kits/carousel.js" defer></script>'));
  assert.equal(listing(dest).filter((f) => f.startsWith('kits/')).length, 1, 'kits/ の下は 1 本だけ');
  const pv = previewSite({ store: car.store, id: car.id });
  assert.equal(pv.ok, true, JSON.stringify(pv));
  const pdir = path.join(car.outDir, '下見', car.id);
  assert.deepEqual(fs.readFileSync(path.join(pdir, 'kits', 'carousel.js')), written, '下見にも写る');
  // メニュー・ページの案内・横に送るの手送りだけ(メニューと案内)では、kits/ が出来ない
  const men = siteInStore('men', (site) => { site.ページ[0].中身 = BOX('e1', [T('e9', '見出し', 'h1'), KIT('e2', 'メニュー'), KIT('e3', 'ページの案内')]); return site; });
  assert.equal(exportSite({ store: men.store, id: men.id }).ok, true);
  assert.deepEqual(listing(path.join(men.outDir, '書き出し', men.id)).filter((f) => f.startsWith('kits')), [], 'kits/ が出来ない');
  const none = siteInStore('none', (site) => site);
  assert.equal(exportSite({ store: none.store, id: none.id }).ok, true);
  assert.deepEqual(listing(path.join(none.outDir, '書き出し', none.id)).filter((f) => f.startsWith('kits')), []);
});

test('K5-2h 外すと落ちる: 描く部品が「包んだ時に JS を足す」をやめた写しでは、書き出しが carousel.js を読まず(部品JS が空)・測りがそれを見つける', async () => {
  const dir = path.join(TMP, 'nojs', 'shared');
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(path.join(ROOT, 'public', 'shared'))) {
    let t = fs.readFileSync(path.join(ROOT, 'public', 'shared', f), 'utf8');
    if (f === 'render.mjs') { const t2 = t.replace('kids = w; if (typeof row.js', 'kids = w; if (false && typeof row.js'); assert.notEqual(t2, t, '写しの直しが当たっていない'); t = t2; }
    fs.writeFileSync(path.join(dir, f), t);
  }
  const u = (f) => pathToFileURL(path.join(dir, f)).href + `?k5n=${process.pid}`;
  const model = await import(u('model.mjs'));
  const mod = await import(u('render.mjs'));
  const s = model.newSite('試験', { id: 's7k2m9q4x1ab', now: NOW });
  s.ページ[0].中身 = BOX('e1', [T('e9', '見出し', 'h1'), CAR()]);
  const r = mod.renderSite(s);
  assert.deepEqual(r.部品JS, []);
  assert.equal(r.files['index.html'].includes('kits/carousel.js'), false);
  assert.ok(r.files['index.html'].includes('k5-car'), '包みは出ている(だから、JS が無いと矢印が付かない形になる)');
  assert.deepEqual(renderSite(siteOf(CAR())).部品JS, ['carousel'], '本物は読む');
});

test('K5-2i 自由の部品: メニュー・ページの案内も position:absolute が出る(親の箱に relative)・値を書かない kit は既定で出る・版 1 のサイトは通る・使わないサイトの書き出しは今まで通り', () => {
  for (const 型 of ['メニュー', 'ページの案内']) {
    const s = withRoot([T('e2', '見出し', 'h1'),
      BOX('e5', [KIT('e6', 型, {}, { 見た目: { pc: { 位置: '自由', 置く所: { 左: 120, 上: 40 } }, tablet: { 位置: '並ぶ' } } })])]);
    ok(s);
    const css = renderCss(s);
    assert.ok(/\.e6\{[^}]*position:absolute;left:120px;top:40px/.test(css), `${型}: ${css}`);
    assert.ok(css.includes('.e5{position:relative}'), 型);
  }
  assert.ok(renderCss(siteOf(KIT('e2', 'メニュー'))).includes('.e2{--k5c:#223355}'));
  const t = withRoot([KIT('e2', 'ページの案内')]);
  t.形の版 = 1; // 版 1 のサイトとして確かめる(newSite は版 2 で作る)
  ok(t);
  const plain = renderSite(withRoot([T('e2', '字'), BOX('e3', [T('e4', '字')])]));
  assert.equal(count(plain.files['style.css'] + plain.files['index.html'], /k5-|kit-k-/g), 0);
});
