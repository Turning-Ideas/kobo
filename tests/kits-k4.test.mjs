// kits-k4.test.mjs : 部品・動きのテンプレート K4(設計書 4-2 の表の 11〜15。7-3 の K4-1・K4-2。K4-3 は tests/kits-k4-browser.mjs)
// 11 問い(印の色・角)/ 12 回る印 / 13 待つ印 / 14 天気 / 15 はじめの幕
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import assert from 'node:assert/strict';
import { newSite, checkSite, STYLE_NAMES, KIT_TYPES } from '../public/shared/model.mjs';
import { renderSite, renderCss, renderPage } from '../public/shared/render.mjs';
import { KIT_ROWS, resolveValues } from '../public/shared/kits.mjs'; // kits.mjs から先に読む(行のファイルと読み合うため)
import { KITS_PARTS_A } from '../public/shared/kits-parts-a.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOW = '2026-12-08T00:00:00.000Z';
const BOX = (id, 子, pc, extra = {}) => ({ id, 種類: 'box', 中身: {}, 子, ...(pc ? { 見た目: { pc } } : {}), ...extra });
const T = (id, 字 = '字', 段 = 'p') => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段 } });
function withRoot(children) {
  const s = newSite('試験のサイト', { id: 's7k2m9q4x1ab', now: NOW });
  s.ページ[0].中身 = BOX('e1', children);
  return s;
}
const KIT = (id, 型, 値 = {}, extra = {}) => ({ id, 種類: 'kit', 中身: { 型, 値 }, ...extra });
const QA = (id, pc) => ({ id, 種類: 'qa', 中身: { 問い: 'いつ開く?', 答え: '朝です' }, ...(pc ? { 見た目: { pc } } : {}) });
const siteOf = (el) => withRoot([T('e9', '見出し', 'h1'), el]);
const ok = (s) => assert.equal(checkSite(s).ok, true, JSON.stringify(checkSite(s).errors.slice(0, 3)));
const count = (s, re) => (s.match(re) || []).length;
const fuda = (html) => ({
  style: count(html, /style\s*=/gi), styleTag: count(html, /<style/gi),
  scriptNoSrc: count(html, /<script(?![^>]*\ssrc=)/gi), on: count(html, /<[^>]*\son[a-z]+\s*=/gi),
});
const row = (id) => KITS_PARTS_A.find((r) => r.id === id);

// ---------- 見本(種類ごと。問い 1 + 回る印 3 + 待つ印 3 + 天気 4 + 幕 1 = 12 種類)----------
const SPIN = ['輪', '点', '線'];
const LOAD = ['点が跳ねる', '棒が伸びる', '輪が満ちる'];
const WX = ['晴れ', 'くもり', '雨', '雪'];
const KINDS = [
  ['問い', QA('e2', { 問いの印の色: '#cc3366', 問いの角: 12 })],
  ...SPIN.map((k) => [`回る印 ${k}`, KIT('e2', '回る印', { 種類: k, 色: '#336699', 大きさ: 64 })]),
  ...LOAD.map((k) => [`待つ印 ${k}`, KIT('e2', '待つ印', { 種類: k, 色: '#336699', 大きさ: 64 })]),
  ...WX.map((k) => [`天気 ${k}`, KIT('e2', '天気', { 種類: k, 色: '#3b82c4' })]),
  ['はじめの幕', KIT('e2', 'はじめの幕', { 字: 'ようこそ', 色: '#336699', 時間: 2000 })],
];

// ---------- K4-1: 5 行・項目が表どおり ----------
const TABLE = {
  kitQa: ['動き', '問いの印の色', [['印の色', '色', null], ['角', '整数', [0, 40]]]],
  kitSpinner: ['部品', '回る印', [['種類', '選ぶ', SPIN], ['色', '色', null], ['大きさ', '整数', [16, 200]]]],
  kitLoader: ['部品', '待つ印', [['種類', '選ぶ', LOAD], ['色', '色', null], ['大きさ', '整数', [16, 200]]]],
  kitWeather: ['部品', '天気', [['種類', '選ぶ', WX], ['色', '色', null]]],
  kitSplash: ['部品', 'はじめの幕', [['字', '字', null], ['色', '色', null], ['時間', '整数', [500, 5000]]]],
};
test('K4-1a 名簿に 5 行(words.mjs の KIT_IDS の id)・項目の名前と型と値が設計書 4-2 の表どおり・名簿(KIT_ROWS)に入っている・JS は要らない', () => {
  assert.deepEqual(KITS_PARTS_A.map((r) => r.id), Object.keys(TABLE));
  for (const [id, [区分, 型, items]] of Object.entries(TABLE)) {
    const r = row(id);
    assert.ok(KIT_ROWS.includes(r), `${id} が KIT_ROWS に入っていない`);
    assert.equal(r.区分, 区分);
    assert.equal(r.型, 型);
    assert.deepEqual(r.項目.map((i) => [i.名前, i.型, i.型 === '選ぶ' ? [...i.選べる物] : i.型 === '整数' ? i.範囲 : null]), items, id);
    assert.equal(r.js, null, `${id}: JS は要らない`);
  }
  assert.equal(row('kitSplash').項目[0].字数, 60);
  assert.equal(KIT_ROWS.filter((r) => r.id === 'sample-part').length, 0, '見本の部品(はじめの幕を借りた物)は外した');
  assert.equal(KINDS.length, 12);
});

test('K4-1b 部品の 4 行は model の KIT_TYPES と項目・範囲が同じ・問いの 2 つは model の見た目の名前(問い=qa だけ)', () => {
  for (const id of ['kitSpinner', 'kitLoader', 'kitWeather', 'kitSplash']) {
    const r = row(id);
    const items = KIT_TYPES.get(r.型);
    assert.deepEqual(r.項目.map((i) => i.名前).sort(), [...items.keys()].sort(), id);
    for (const it of r.項目) {
      const sp = items.get(it.名前);
      if (it.型 === '選ぶ') assert.deepEqual([...it.選べる物], [...sp.選べる物], id);
      if (it.型 === '整数') assert.deepEqual(it.範囲, sp.範囲, id);
    }
  }
  assert.deepEqual(STYLE_NAMES.get('問いの印の色'), { 型: '色', 使える部品: 'qa' });
  assert.deepEqual(STYLE_NAMES.get('問いの角').範囲, [0, 40]);
  // 問い(qa)だけ・箱や文字には使えない
  assert.equal(checkSite(withRoot([BOX('e2', [], { 問いの印の色: '#112233' })])).ok, false);
  assert.match(checkSite(withRoot([T('e2', 'x')].map((t) => ({ ...t, 見た目: { pc: { 問いの角: 4 } } })))).errors[0].理由, /問いだけ/);
  for (const bad of [{ 問いの印の色: 'red' }, { 問いの印の色: '#12345' }, { 問いの角: 41 }, { 問いの角: -1 }, { 問いの角: 3.5 }, { 問いの角: '4' }]) {
    assert.equal(checkSite(withRoot([QA('e2', bad)])).ok, false, JSON.stringify(bad));
  }
  ok(withRoot([QA('e2', { 問いの印の色: '#112233', 問いの角: 40 })]));
});

test('K4-1c 値は名簿の物だけ: model が断る・名簿を直に通すと既定に戻る(範囲の外・選べる物の外・色の形の外)', () => {
  for (const [型, bad] of [['回る印', { 種類: '渦' }], ['回る印', { 大きさ: 15 }], ['回る印', { 大きさ: 201 }], ['回る印', { 色: 'blue' }],
    ['待つ印', { 種類: '玉' }], ['待つ印', { 大きさ: 1e6 }], ['天気', { 種類: '嵐' }], ['天気', { 色: 'url(x)' }],
    ['はじめの幕', { 時間: 499 }], ['はじめの幕', { 時間: 5001 }], ['はじめの幕', { 字: 'x'.repeat(61) }]]) {
    assert.equal(checkSite(siteOf(KIT('e2', 型, bad))).ok, false, `${型} ${JSON.stringify(bad)}`);
  }
  assert.deepEqual(resolveValues(row('kitSpinner'), { 種類: '渦;', 色: 'url(x)', 大きさ: 9999 }), { 種類: '輪', 色: '#336699', 大きさ: 48 });
  assert.deepEqual(resolveValues(row('kitLoader'), {}), { 種類: '点が跳ねる', 色: '#336699', 大きさ: 48 });
  assert.deepEqual(resolveValues(row('kitWeather'), { 種類: '雪', 色: '#ABCDEF' }), { 種類: '雪', 色: '#abcdef' });
  assert.deepEqual(resolveValues(row('kitSplash'), { 時間: 10 }), { 字: 'ようこそ', 色: '#336699', 時間: 2000 });
  assert.deepEqual(resolveValues(row('kitQa'), { 印の色: 'x', 角: 99 }), { 印の色: '#222222', 角: 0 });
});

test('K4-1d 問い(qa)は <details><summary> のまま・印の色と角が CSS に出る(角 0 は枠を足さない)・使っていない問いには出ない', () => {
  const s = siteOf(QA('e2', { 問いの印の色: '#CC3366', 問いの角: 12 }));
  ok(s);
  const html = renderPage(s, 'p1').html;
  assert.ok(html.includes('<details class="e2 qa"><summary class="qa-q">いつ開く?</summary><p class="qa-a">朝です</p></details>'), html);
  const css = renderCss(s);
  assert.ok(css.includes('.e2 .qa-q::marker{color:#cc3366}'), css);
  assert.ok(css.includes('.e2{border:1px solid rgba(204,51,102,0.4);border-radius:12px;padding:8px 12px}'), css);
  const flat = renderCss(siteOf(QA('e2', { 問いの印の色: '#CC3366', 問いの角: 0 })));
  assert.equal(count(flat, /border:1px/g), 0);
  const plain = renderCss(siteOf(QA('e2')));
  assert.equal(count(plain, /::marker|border:1px/g), 0);
  assert.equal(count(plain, /\.e2\{/g), 0);
  // qa でない物には当たらない(箱・文字)
  assert.equal(count(renderCss(siteOf(BOX('e2', []))), /::marker/g), 0);
});

// ---------- K4-2: 札・悪い字・BAD_TAG の見張り・使っていない型は出ない・減らす設定 ----------
test('K4-2a どの種類(12)を書き出しても、HTML に style=・<style・src の無い <script・on…= が 0・CSS に < と !important と url( が無い・部品の JS は 0', () => {
  for (const [name, el] of KINDS) {
    const s = siteOf(el);
    ok(s);
    const r = renderSite(s);
    assert.deepEqual(fuda(r.files['index.html']), { style: 0, styleTag: 0, scriptNoSrc: 0, on: 0 }, name);
    const css = r.files['style.css'];
    assert.equal(count(css, /<|!important|url\(|@import|expression/gi), 0, `${name}: 悪い字`);
    assert.deepEqual(r.部品JS, [], `${name}: 部品の JS は要らない`);
    assert.equal(count(r.知らせ.map((w) => w.理由 || '').join(''), /決まりに合わない/g), 0, name);
    if (name !== '問い') assert.ok(count(r.files['index.html'], /class="e2 kit kit-k-/g) === 1, `${name}: 部品が 1 つ出る`);
  }
});

test('K4-2b 札が 0・悪い字(10 種)は出ない・「幕の字」は HTML だけに入り CSS には入らない', () => {
  const EVIL = ['<script>alert(1)</script>', '"onerror="alert(1)', "'><img src=x onerror=alert(1)>", '</style><script>x</script>',
    'a;b{c:d}', '}body{display:none}', 'x";}</style>', '\\"; background:url(http://x/)', '`${alert(1)}`', '{{;;}}"""'];
  const base = renderCss(siteOf(KIT('e2', 'はじめの幕', { 字: 'abc' })));
  for (const e of EVIL) {
    const s = siteOf(KIT('e2', 'はじめの幕', { 字: e }));
    ok(s);
    assert.equal(renderCss(s), base, `CSS の形が変わった: ${e}`);
    const html = renderPage(s, 'p1').html;
    const inner = /<span class="k4-sp-t">(.*?)<\/span><\/div>/.exec(html);
    assert.ok(inner, html);
    assert.equal(/[<>"]/.test(inner[1]), false, `HTML の字に生の記号: ${inner[1]}`);
    assert.deepEqual(fuda(renderSite(s).files['index.html']), { style: 0, styleTag: 0, scriptNoSrc: 0, on: 0 });
  }
  // 問いの字も同じ(問い・答えに入れても、タグにならない)
  const q = { id: 'e2', 種類: 'qa', 中身: { 問い: '<img src=x onerror=1>', 答え: '<script>x</script>' }, 見た目: { pc: { 問いの印の色: '#112233', 問いの角: 8 } } };
  ok(siteOf(q));
  assert.equal(count(renderPage(siteOf(q), 'p1').html, /<img|<script/g), 0);
});

test('K4-2c 見張り(BAD_TAG): 行の HTML に style= ・<script・on…= を混ぜた写しは、その部品を出さずに知らせる・本物の行は混ざらない・見張りを外した写しでは落ちる', async () => {
  // 本物の全部の種類は、見張りに当たらない = 部品が出て、「形が決まりに合わない」の知らせが 0
  for (const [name, el] of KINDS) {
    const r = renderPage(siteOf(el), 'p1');
    assert.equal(r.知らせ.filter((w) => w.コード === '部品を出さない').length, 0, name);
  }
  // 写し(出力/_tmp/k4c-<pid>/shared/)で、回る印の HTML に悪い形を混ぜる。本物のファイルは変えない
  const tmp = path.join(ROOT, '出力', '_tmp', `k4c-${process.pid}`);
  const mk = (name, patch, { stripGuard = false } = {}) => {
    const dir = path.join(tmp, name, 'shared');
    fs.mkdirSync(dir, { recursive: true });
    for (const f of fs.readdirSync(path.join(ROOT, 'public', 'shared'))) {
      let t = fs.readFileSync(path.join(ROOT, 'public', 'shared', f), 'utf8');
      if (f === 'kits-parts-a.mjs') { const t2 = t.replace('<span class="k4-i" role="status" aria-label="読み込み中"></span>', patch); assert.notEqual(t2, t, '写しの直しが当たっていない'); t = t2; }
      if (stripGuard && f === 'render.mjs') { const t2 = t.replace('if (BAD_TAG.test(html)) {', 'if (false) {'); assert.notEqual(t2, t, '見張りを外す直しが当たっていない'); t = t2; }
      fs.writeFileSync(path.join(dir, f), t);
    }
    return pathToFileURL(path.join(dir, 'render.mjs')).href;
  };
  const BADS = [
    '<span style="color:red"></span>', '<span onclick="x()"></span>', '<svg onload="x()"></svg>',
    '<script>1</script>', '<style>a{}</style>', '<span class="a"\nstyle = "x"></span>',
  ];
  try {
    for (const [i, h] of BADS.entries()) {
      const mod = await import(mk(`bad${i}`, h) + `?k4=${process.pid}${i}`);
      const model = await import(pathToFileURL(path.join(tmp, `bad${i}`, 'shared', 'model.mjs')).href + `?k4=${process.pid}${i}`);
      const site = model.newSite('試験', { id: 's7k2m9q4x1ab', now: NOW });
      site.ページ[0].中身 = BOX('e1', [T('e9', '見出し', 'h1'), KIT('e2', '回る印')]);
      const r = mod.renderPage(site, 'p1');
      assert.equal(count(r.html, /kit-k-spinner/g), 0, `出ている: ${h}`);
      assert.equal(count(r.html, /style=|<script|onclick|onload/g), 0, `悪い形が出ている: ${h}`);
      assert.equal(r.知らせ.filter((w) => w.コード === '部品を出さない').length, 1, `知らせが無い: ${h}`);
      // 見張りを外した写しでは、同じ測りが「出ている」と言う(測りが効いている)
      const loose = await import(mk(`loose${i}`, h, { stripGuard: true }) + `?k4=${process.pid}${i}`);
      const lm = await import(pathToFileURL(path.join(tmp, `loose${i}`, 'shared', 'model.mjs')).href + `?k4=${process.pid}${i}`);
      const site2 = lm.newSite('試験', { id: 's7k2m9q4x1ab', now: NOW });
      site2.ページ[0].中身 = BOX('e1', [T('e9', '見出し', 'h1'), KIT('e2', '回る印')]);
      assert.equal(count(loose.renderPage(site2, 'p1').html, /kit-k-spinner/g), 1, `測りが効いていない: ${h}`);
    }
  } finally {
    for (let i = 0; i < 4; i++) { try { safeCleanTmp(tmp, { workDir: ROOT }); break; } catch { /* もう一度 */ } }
  }
  // 天気の svg は、使う人の svg を受けない: 型にも値にも svg の字を入れる所が無い
  assert.deepEqual(row('kitWeather').項目.map((i) => i.名前), ['種類', '色']);
  assert.equal(checkSite(siteOf(KIT('e2', '天気', { svg: '<svg onload=x>' }))).ok, false);
  assert.equal(checkSite(siteOf(KIT('e2', '天気', { 種類: '<svg onload=x>' }))).ok, false);
});

test('K4-2d 使っていない型の CSS は 0 字(使った種類の決まりと、その種類の @keyframes だけが出る)', () => {
  const NOT = /k4-|k-spinner|k-loader|k-weather|k-splash|::marker|reduced-motion:reduce/g;
  assert.equal(count(renderCss(siteOf(T('e2', '字'))), NOT), 0, '何も使わないサイト');
  const only = (name) => renderCss(siteOf(KINDS.find((k) => k[0] === name)[1]));
  // 回る印: 回る keyframes だけ・待つ印と天気と幕の決まりは出ない
  for (const k of SPIN) {
    const c = only(`回る印 ${k}`);
    assert.equal(count(c, /@keyframes k4-spin/g), 1, k);
    assert.equal(count(c, /k4-bounce|k4-grow|k4-fill|k4-turn|k4-drift|k4-fall|k4-snow|k4-splash/g), 0, k);
  }
  assert.equal(count(only('回る印 輪'), /dotted|k4-i::after/g), 0);
  assert.equal(count(only('回る印 点'), /border-top-color|k4-i::after/g), 0);
  assert.equal(count(only('回る印 線'), /dotted|border-top-color/g), 0);
  for (const k of LOAD) {
    const c = only(`待つ印 ${k}`);
    assert.equal(count(c, /@keyframes k4-(bounce|grow|fill)/g), 3, k); // 待つ印の 3 つ(使った行の共通の決まり)
    assert.equal(count(c, /k4-spin|k4-turn|k4-splash/g), 0, k);
  }
  assert.equal(count(only('待つ印 点が跳ねる'), /animation:k4-(grow|fill) /g), 0);
  assert.equal(count(only('待つ印 棒が伸びる'), /animation:k4-(bounce|fill) /g), 0);
  assert.equal(count(only('待つ印 輪が満ちる'), /animation:k4-(bounce|grow) /g), 0);
  const w = only('天気 晴れ');
  assert.equal(count(w, /k4-spin|k4-bounce|k4-splash/g), 0);
  const sp = only('はじめの幕');
  assert.equal(count(sp, /@keyframes k4-splash/g), 1);
  assert.equal(count(sp, /k4-spin|k4-bounce|k4-turn|::marker/g), 0);
  // 同じ型を 2 つ使っても共通の決まりは 1 回
  const two = renderCss(withRoot([T('e9', '見出し', 'h1'), KIT('e2', '回る印'), KIT('e3', '回る印', { 種類: '線' })]));
  assert.equal(count(two, /@keyframes k4-spin/g), 1);
});

const reducedBlock = (css) => { const i = css.indexOf('@media (prefers-reduced-motion:reduce){'); return i < 0 ? '' : css.slice(i, css.indexOf('\n}', i)); };
test('K4-2e 動きを減らす設定の決まりがある(動く物は止める・はじめの幕は出さない)・編集の窓では動く決まりが当たらない・測りは壊した写しで落ちる', () => {
  for (const r of KITS_PARTS_A.filter((x) => x.id !== 'kitQa')) assert.equal(typeof r.減らす, 'function', r.id);
  for (const [name, el] of KINDS.filter((k) => k[0] !== '問い')) {
    const css = renderCss(siteOf(el));
    const b = reducedBlock(css);
    assert.ok(b.includes('html:not([data-still]) .e2'), `${name}: 減らす設定の決まりが無い`);
    if (name === 'はじめの幕') assert.ok(b.includes('html:not([data-still]) .e2{display:none}'), name);
    else assert.ok(/animation:none/.test(b), `${name}: 止める決まりが無い`);
    assert.ok(css.indexOf('@keyframes') < css.indexOf('reduced-motion:reduce'), name); // 動く決まりのあとで止める
    const broken = css.replace(b, '');
    assert.equal(reducedBlock(broken), '', `${name}: 測りが効いていない`);
    // 編集の窓: animation を付ける決まりは、全部 html:not([data-still]) から始まる
    const run = css.split('\n').filter((l) => /animation:(?!none)/.test(l) && !/^@keyframes/.test(l));
    assert.ok(run.length > 0, name);
    for (const l of run) assert.ok(/^html:not\(\[data-still\]\) /.test(l), `${name}: ${l}`);
    // 止める決まりの強さ(selector)が、動かす決まりと同じ書き方である事(弱いと、あとから止めても勝てない)
    const stops = b.slice(b.indexOf('{') + 1).split('{')[0].split(',').map((x) => x.trim());
    for (const l of run) assert.ok(stops.includes(l.slice(0, l.indexOf('{')).trim()), `${name}: 止める決まりの selector が動かす決まりと違う: ${l}`);
    const brokenStill = css.split('html:not([data-still]) ').join('');
    assert.ok(brokenStill.split('\n').some((l) => /animation:(?!none)/.test(l) && !/^@keyframes/.test(l) && !/^html:not\(\[data-still\]\) /.test(l)), `${name}: 窓の測りが効いていない`);
    assert.equal(count(css, /!important/g), 0, name);
  }
  // はじめの幕: 編集の窓では全面を覆わず、小さな札になる
  const sp = renderCss(siteOf(KIT('e2', 'はじめの幕')));
  const still = sp.split('\n').find((l) => l.startsWith('html[data-still] .e2{'));
  assert.ok(still && /position:static/.test(still) && /align-self:flex-start/.test(still) && !/fixed|inset/.test(still), sp);
  // 時間のあと消える・消えても、出ている間も押すのを邪魔しない
  assert.ok(/\.e2\{[^}]*pointer-events:none;animation:k4-splash 2000ms ease forwards\}/.test(sp), sp);
  assert.ok(sp.includes('@keyframes k4-splash{0%,70%{opacity:1;visibility:visible}100%{opacity:0;visibility:hidden}}'), sp);
  assert.ok(renderCss(siteOf(KIT('e2', 'はじめの幕', { 時間: 5000 }))).includes('animation:k4-splash 5000ms'));
  assert.ok(renderCss(siteOf(KIT('e2', 'はじめの幕', { 時間: 500 }))).includes('animation:k4-splash 500ms'));
});

test('K4-2f 読み上げ: 回る印・待つ印は role="status" と名前・天気は svg に role="img" と種類の名前・はじめの幕の字は HTML に残る', () => {
  const h = (el) => renderPage(siteOf(el), 'p1').html;
  for (const k of SPIN) assert.ok(h(KIT('e2', '回る印', { 種類: k })).includes('role="status" aria-label="読み込み中"'), k);
  for (const k of LOAD) assert.ok(h(KIT('e2', '待つ印', { 種類: k })).includes('role="status" aria-label="待っています"'), k);
  for (const k of WX) {
    const html = h(KIT('e2', '天気', { 種類: k }));
    assert.equal(count(html, /<svg /g), 1, k);
    assert.ok(html.includes(`role="img" aria-label="${k}"`), k);
    assert.equal(count(html, /style=/g), 0, k);
  }
  assert.equal(count(h(KIT('e2', '待つ印', { 種類: '点が跳ねる' })), /class="k4-t"/g), 3);
  assert.equal(count(h(KIT('e2', '待つ印', { 種類: '棒が伸びる' })), /class="k4-t"/g), 4);
  assert.equal(count(h(KIT('e2', '待つ印', { 種類: '輪が満ちる' })), /class="k4-t"/g), 1);
  assert.ok(h(KIT('e2', 'はじめの幕', { 字: 'ようこそ工房へ' })).includes('ようこそ工房へ'));
});

test('K4-2g 自由の kit: 回る印・はじめの幕も position:absolute が出る(親の箱に relative)・値を書かない kit は既定で出る', () => {
  for (const 型 of ['回る印', '待つ印', '天気']) {
    const s = withRoot([T('e2', '見出し', 'h1'),
      BOX('e5', [KIT('e6', 型, {}, { 見た目: { pc: { 位置: '自由', 置く所: { 左: 120, 上: 40 } }, tablet: { 位置: '並ぶ' } } })])]);
    ok(s);
    const css = renderCss(s);
    assert.ok(/\.e6\{[^}]*position:absolute;left:120px;top:40px/.test(css), `${型}: ${css}`);
    assert.ok(css.includes('.e5{position:relative}'), 型);
    assert.ok(css.includes('@media (max-width:1023px){\n.e6{position:relative;left:auto;top:auto}'), 型);
  }
  const d = renderPage(siteOf(KIT('e2', '回る印')), 'p1').html;
  assert.ok(d.includes('class="e2 kit kit-k-spinner"'), d);
  assert.ok(renderCss(siteOf(KIT('e2', '回る印'))).includes('.e2{--k4c:#336699;--k4s:48px}'));
});

test('K4-2h 値を書かない(使っていない)サイトの書き出しは今まで通り(k4 が 0)・版 1 のサイトは通る', () => {
  const s = withRoot([T('e2', '字'), BOX('e3', [T('e4', '字')])]);
  const r = renderSite(s);
  assert.equal(count(r.files['style.css'] + r.files['index.html'], /k4-|kit-k-|::marker/g), 0);
  const t = withRoot([KIT('e2', '天気')]);
  t.形の版 = 1; // 版 1 のサイトとして確かめる(newSite は版 2 で作る)
  ok(t);
  t.形の版 = 2;
  ok(t);
});

// 区切り C の安全点検 S8: はじめの幕は印刷で出さない(全面の幕が紙に残らない)
test('K4-2i はじめの幕は @media print で display:none(動く決まりより後ろに書く)・窓の札の決まりの前にある', () => {
  const s = withRoot([T('e2', '見出し', 'h1'), { id: 'e3', 種類: 'kit', 中身: { 型: 'はじめの幕', 値: {} } }]);
  ok(s);
  const css = renderCss(s);
  const rule = '@media print{html:not([data-still]) .e3{display:none}}';
  assert.equal(count(css, /@media print\{/g), 1);
  assert.ok(css.includes(rule), css);
  assert.ok(css.indexOf(rule) > css.indexOf('.e3{position:fixed') || css.indexOf(rule) > css.indexOf('position:fixed;inset:0'), '幕の決まりより後ろ');
  assert.equal(count(renderCss(withRoot([T('e2', '見出し', 'h1')])), /@media print/g), 0, '使っていないサイトには出ない');
});
