// 単位 Z4: 字の形の描き方と書き出し(設計書 第 4 版 書き戻し 2 の 3 章・10-3・10-4・10-6)。
// 動かし方: node --test tests/z4-fonts.test.mjs   ブラウザは使わない(本物の Chrome は tests/z4-fonts-browser.mjs)。
// 外へは通信しない。サーバーは空き番号(port 0)。書き先は 出力/_tmp/ の下だけ。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  checkSite, newSite, usesNewItems, formatVersionFor, stampFormatVersion, STYLE_NAMES,
  FONT_LIST, FONT_IDS, FONT_VALUES, OLD_FONT_NAMES, FONT_LICENSE_SHA, fontById,
} from '../public/shared/model.mjs';
import {
  renderSite, renderCss, usedFonts, fontChars, fontWeights, fontSheets, renderFontsCss, fontLicensePath, FONT_FAMILY,
  CSP_TEXT, CSP_TEXT_VIDEO, CSP_TEXT_FONT, CSP_TEXT_VIDEO_FONT, cspTextFor,
} from '../public/shared/render.mjs';
import { planExport, shapeOk, fontSheetsFor, shownTexts, prefetchFonts, sha256Hex, FONT_SRC, FONT_OUT } from '../public/core/export-core.mjs';
import { createKuchi } from '../public/shared/kuchi.mjs';
import { createKuchi as createNetKuchi } from '../public/net/kuchi-net.mjs';
import { createSagyou, createMemoryStore } from '../public/net/sagyou.mjs';
import { readZip } from '../public/core/zip.mjs';
import { start, CANVAS_CSP, PREVIEW_CSP, previewReadView } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FONTS = path.join(ROOT, 'public', 'fonts');
const TMP = path.join(ROOT, '出力', '_tmp', `z4-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 2000 }); });

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const dec = (b) => new TextDecoder().decode(b);
const T = (id, 字, 段 = 'p', pc = null) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段 }, ...(pc ? { 見た目: { pc } } : {}) });
const VIDEO = (id) => ({ id, 種類: 'video', 中身: { 動画: 'a1', 絵: '', 説明: '紹介', ボタン: true } });
const VID = { id: 'a1', ファイル: 'a1.mp4', 種類: 'video/mp4', 横: 0, 縦: 0, バイト: 10, 元の名前: 'c.mp4', 隠す: false, 向き: 1 };
function site(kids, top = {}) {
  const s = newSite('字の試し', { id: 'abcdefghij12', now: '2026-12-16T00:00:00.000Z' });
  s.ページ[0].中身.子.push(...kids);
  if (JSON.stringify(kids).includes('"video"')) s.絵 = [VID];
  return Object.assign(s, top);
}
const readFont = (rel) => fs.readFileSync(path.join(FONTS, rel));
function plan(s, over = {}) {
  const calls = [];
  const r = planExport({
    site: s, render: renderSite, readMotion: () => null, readKit: () => null, readImage: () => null, strip: (b) => ({ ok: true, data: b }),
    readFont: (rel) => { calls.push(rel); return readFont(rel); }, ...over,
  });
  return { r, calls };
}
const fontFiles = (r) => [...r.plan.keys()].filter((k) => k.startsWith('fonts/'));

// ---------- 名簿との突き合わせ ----------
test('Z4-1 model.mjs の字の一覧は、字の名簿(public/fonts/名簿.json)と同じ(id・名前・分類・太さ・可変・並び)。予備は今までの 4 つのどれか', () => {
  const roster = JSON.parse(fs.readFileSync(path.join(FONTS, '名簿.json'), 'utf8'));
  const pick = (f) => ({ id: f.id, 名前: f.名前, 分類: f.分類, 太さ: [...f.太さ], 可変: f.可変 });
  assert.deepEqual(FONT_LIST.map(pick), roster.字.map(pick));
  assert.deepEqual(FONT_IDS, roster.字.map((f) => f.id));
  assert.deepEqual(FONT_VALUES, [...OLD_FONT_NAMES, ...FONT_IDS]);
  assert.deepEqual(OLD_FONT_NAMES, ['ゴシック', '明朝', '丸ゴシック', '等幅']);
  for (const f of FONT_LIST) {
    assert.ok(OLD_FONT_NAMES.includes(f.予備), f.id);
    assert.ok(Object.isFrozen(f) && fontById(f.id) === f);
    // font-family は「字の名前, 予備の字の組」。外の住所・url( は無い
    const fam = FONT_FAMILY.get(f.id);
    assert.equal(fam, `"${f.名前}",${FONT_FAMILY.get(f.予備)}`);
    assert.ok(!/url\(|http|\/\//.test(fam));
  }
  // ライセンスの指紋の表(書き出しが見比べる物)は、名簿と同じで、置いてある LICENSE の本物の指紋とも同じ
  assert.deepEqual(Object.keys(FONT_LICENSE_SHA), FONT_IDS);
  assert.ok(Object.isFrozen(FONT_LICENSE_SHA));
  for (const f of roster.字) {
    assert.equal(FONT_LICENSE_SHA[f.id], f.ライセンス.指紋, f.id);
    assert.equal(sha(fs.readFileSync(path.join(FONTS, f.id, 'LICENSE'))), f.ライセンス.指紋, f.id);
  }
  assert.equal(fontById('nai'), null);
  assert.equal(fontById('__proto__'), null);
  assert.deepEqual(STYLE_NAMES.get('字の形').選べる物, FONT_VALUES);
});

// ---------- データ(版・断る) ----------
test('Z4-2 字の形: 名簿の id を全部書ける。知らない id は断る(物の字の形・サイト全体の字の形)', () => {
  for (const v of FONT_VALUES) {
    assert.equal(checkSite(site([T('t1', 'あ', 'p', { 字の形: v })])).ok, true, v);
    assert.equal(checkSite(site([], { 字の形: v })).ok, true, v);
  }
  for (const bad of ['noto-sans-jp', 'Zen Maru Gothic', 'ZEN-MARU-GOTHIC', '', 'url(x)', 400, null, ['montserrat'], { id: 'montserrat' }]) {
    const a = checkSite(site([T('t1', 'あ', 'p', { 字の形: bad })]));
    assert.equal(a.ok, false, JSON.stringify(bad));
    const b = checkSite(site([], { 字の形: bad }));
    assert.equal(b.ok, false, JSON.stringify(bad));
    assert.ok(b.errors.some((e) => e.場所 === '字の形'), JSON.stringify(b.errors));
  }
  // 断ったサイトは、描かない
  assert.throws(() => renderSite(site([], { 字の形: 'nai' })), /形が合わない/);
});

test('Z4-3 版: 今までの 4 つだけ=2。新しい字=3。サイト全体の字の形は、値が今までの物でも 3。作業スペース・部品の中でも数える', () => {
  const old = site([T('t1', 'あ', 'p', { 字の形: '明朝' })]);
  assert.equal(usesNewItems(old), false);
  assert.equal(formatVersionFor(old), 2);
  for (const id of FONT_IDS) {
    assert.equal(formatVersionFor(site([T('t1', 'あ', 'p', { 字の形: id })])), 3, id);
    assert.equal(formatVersionFor(site([{ ...T('t1', 'あ'), 見た目: { phone: { 字の形: id } } }])), 3, id);
  }
  assert.equal(formatVersionFor(site([], { 字の形: 'montserrat' })), 3);
  assert.equal(formatVersionFor(site([], { 字の形: 'ゴシック' })), 3);
  const ws = site([]);
  ws.作業スペース = [{ 左: 0, 上: 0, 幅: 300, 要素: T('t9', 'あ', 'p', { 字の形: 'inter' }) }];
  assert.equal(checkSite(ws).ok, true, JSON.stringify(checkSite(ws).errors)); // 見本は、決まりを通る形(点検の 低-1)
  assert.equal(usesNewItems(ws), true);
  assert.equal(formatVersionFor(ws), 3);
  const wsOld = site([]);
  wsOld.作業スペース = [{ 左: 0, 上: 0, 幅: 300, 要素: T('t9', 'あ', 'p', { 字の形: '明朝' }) }];
  assert.equal(checkSite(wsOld).ok && usesNewItems(wsOld), false, '作業スペースでも、今までの 4 つだけなら 2 のまま');
  // 保存の時の版: 使えば 3・やめれば 2 に戻る
  const up = stampFormatVersion(site([], { 字の形: 'montserrat' }));
  assert.equal(up.形の版, 3);
  assert.equal(checkSite(up).ok, true);
  const back = { ...up };
  delete back.字の形;
  assert.equal(stampFormatVersion(back).形の版, 2);
});

// ---------- 描き方 ----------
test('Z4-4 字を使ったサイトだけ: ページに fonts.css の 1 行・CSS に font-family・使う字の一覧。style.css に @font-face も url( も出さない', () => {
  const s = site([T('t1', 'こんにちは', 'p', { 字の形: 'zen-maru-gothic' }), T('t2', 'Hello', 'p', { 字の形: '明朝' })]);
  const r = renderSite(s);
  assert.ok(r.files['index.html'].includes('<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="fonts.css">\n'));
  assert.ok(r.files['style.css'].includes('font-family:"Zen Maru Gothic","Hiragino Maru Gothic ProN","Meiryo UI","Meiryo",sans-serif'));
  assert.ok(!/@font-face|url\(/.test(r.files['style.css']));
  assert.ok(!('fonts.css' in r.files), 'fonts.css は、字のファイルを読める側が作る');
  assert.deepEqual(r.使う字, [{ id: 'zen-maru-gothic', 名前: 'Zen Maru Gothic', 太さ: [400, 700], 可変: false }]);
  assert.deepEqual(usedFonts(s).map((f) => f.id), ['zen-maru-gothic']);
  // タブレット・スマホの値だけに書いた字も数える。並びは名簿の順
  const s2 = site([{ ...T('t1', 'あ'), 見た目: { phone: { 字の形: 'montserrat' }, tablet: { 字の形: 'inter' } } }], { 字の形: 'yusei-magic' });
  assert.deepEqual(usedFonts(s2).map((f) => f.id), ['yusei-magic', 'inter', 'montserrat']);
  // サイト全体の字の形: body に 1 行(今までの 4 つでも出る。その時、字のファイルは使わない)
  assert.ok(renderCss(s2).includes('\nbody{font-family:"Yusei Magic","Hiragino Maru Gothic ProN","Meiryo UI","Meiryo",sans-serif}\n'));
  const s3 = site([], { 字の形: '明朝' });
  const r3 = renderSite(s3);
  assert.ok(r3.files['style.css'].includes('\nbody{font-family:"Yu Mincho","MS PMincho","Hiragino Mincho ProN",serif}\n'));
  assert.deepEqual(r3.使う字, []);
  assert.ok(!r3.files['index.html'].includes('fonts.css') && !r3.files['index.html'].includes('font-src'));
});

test('Z4-5 字を使わないサイト: fonts.css の行も、札の font-src も、body の足しも無い(使う字は空)。今までの 4 つの字だけのサイトも同じ', () => {
  for (const s of [site([T('t1', 'こんにちは')]), site([T('t1', 'こんにちは', 'p', { 字の形: '丸ゴシック' })])]) {
    const r = renderSite(s);
    assert.deepEqual(r.使う字, []);
    assert.ok(!/fonts\.css|font-src|@font-face/.test(JSON.stringify(r.files)));
    assert.ok(r.files['index.html'].includes(`content="${CSP_TEXT}"`));
    assert.equal(r.files['style.css'].split('\n').filter((l) => l.startsWith('body{')).length, 1);
    const { r: p, calls } = plan(s);
    assert.equal(p.ok, true);
    assert.deepEqual([...p.plan.keys()].sort(), ['index.html', 'style.css']);
    assert.equal(calls.length, 0, '字を使わないサイトでは、字の置き場を 1 回も読まない');
    assert.ok(!('字の数' in p));
  }
});

test('Z4-6 札は 4 通り(字 × 動画): 足すのは font-src \'self\' と media-src \'self\' だけ。外の住所は無い', () => {
  assert.equal(CSP_TEXT, "default-src 'none'; style-src 'self'; img-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'");
  assert.equal(CSP_TEXT_VIDEO, "default-src 'none'; style-src 'self'; img-src 'self'; media-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'");
  assert.equal(CSP_TEXT_FONT, "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'");
  assert.equal(CSP_TEXT_VIDEO_FONT, "default-src 'none'; style-src 'self'; img-src 'self'; media-src 'self'; font-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'");
  assert.equal(cspTextFor(), CSP_TEXT);
  assert.equal(cspTextFor({ video: true }), CSP_TEXT_VIDEO);
  assert.equal(cspTextFor({ font: true }), CSP_TEXT_FONT);
  assert.equal(cspTextFor({ video: true, font: true }), CSP_TEXT_VIDEO_FONT);
  const FONT = { 字の形: 'montserrat' };
  const cases = [
    [site([T('t1', 'a')]), CSP_TEXT],
    [site([VIDEO('v1')]), CSP_TEXT_VIDEO],
    [site([T('t1', 'a', 'p', FONT)]), CSP_TEXT_FONT],
    [site([T('t1', 'a', 'p', FONT), VIDEO('v1')]), CSP_TEXT_VIDEO_FONT],
  ];
  for (const [s, want] of cases) {
    const html = renderSite(s).files['index.html'];
    const m = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(html);
    assert.equal(m && m[1], want);
    assert.equal(html.split('Content-Security-Policy').length, 2, '札は 1 つだけ');
  }
  // 字は、サイトのどこかで使えば全部のページに付く。動画は、使うページだけ
  const two = site([T('t1', 'a', 'p', FONT)]);
  two.絵 = [VID];
  two.ページ.push({ id: 'p2', 名前: 'に', ファイル名: 'two', 中身: { id: 'b2', 種類: 'box', 中身: {}, 子: [VIDEO('v2')] } });
  const r = renderSite(two);
  assert.ok(r.files['index.html'].includes(`content="${CSP_TEXT_FONT}"`));
  assert.ok(r.files['two.html'].includes(`content="${CSP_TEXT_VIDEO_FONT}"`) && r.files['two.html'].includes('href="fonts.css"'));
  // 窓・下見の札の字は、今までどおり(font-src を足していない)
  assert.equal(CANVAS_CSP, "default-src 'none'; script-src 'nonce-@N'; style-src 'self'; img-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts");
  assert.ok(/font-src 'self'/.test(PREVIEW_CSP) && !/https?:/.test(PREVIEW_CSP), '下見の札は、守りの部品の既定(同じ出どころの字だけ)のまま');
});

// ---------- 書き出し ----------
test('Z4-7 書き出し: 使った字・使った太さ・サイトの字が入った枚だけ。使っていない字は 0。中身は 1 バイトも変えない。ライセンスも入る', () => {
  const s = site([T('t1', 'こんにちは、世界', 'p', { 字の形: 'zen-maru-gothic' }), T('t2', 'Hello', 'p', { 字の形: 'montserrat' })]);
  const { r, calls } = plan(s);
  assert.equal(r.ok, true);
  const files = fontFiles(r);
  assert.ok(files.length > 3 && files.every((k) => FONT_OUT.test(k) && shapeOk(k)), files.join());
  assert.equal(r.字の数, files.filter((k) => k.endsWith('.woff2')).length);
  // 使っていない字は、ファイルも、読んだ跡も 0
  const ids = new Set(files.map((k) => k.slice(6).split('--')[0]));
  assert.deepEqual([...ids].sort(), ['montserrat', 'zen-maru-gothic']);
  assert.ok(calls.every((c) => c.startsWith('zen-maru-gothic/') || c.startsWith('montserrat/')) && calls.every((c) => FONT_SRC.test(c)), calls.join());
  // 太い字が無いサイト: 700 の枚は 0(丸ゴシックは 400 と 700 を別のファイルで持つ)
  assert.ok(files.some((k) => k.startsWith('fonts/zen-maru-gothic--400-')) && !files.some((k) => k.startsWith('fonts/zen-maru-gothic--700-')));
  // 中身は、工房のファイルと同じ(指紋)。ライセンスも同じ
  for (const k of files) {
    const [id, name] = k.slice(6).split('--');
    const src = readFont(name === 'LICENSE.txt' ? `${id}/LICENSE` : `${id}/${name}`);
    assert.equal(sha(r.plan.get(k)), sha(src), k);
  }
  assert.ok(files.includes(fontLicensePath('montserrat')) && files.includes(fontLicensePath('zen-maru-gothic')));
  // 全部の束ではない(丸ゴシックの 400 は 16 束)。入る束は、手で書いた一覧とちょうど同じ(設計書_字の束.md 7-1)。
  // かな・、・数字・& < > " ' は、よく使う字の束 b01。世(元の 112 の枚)・界(元の 111 の枚)は b02。& と < は b01 の範囲にあるので、b02・b03 を呼ばない
  const face = JSON.parse(readFont('zen-maru-gothic/face.json'));
  const all400 = face.ファイル.filter((e) => e.太さ.includes(400));
  const got = files.filter((k) => k.startsWith('fonts/zen-maru-gothic--400-')).sort();
  assert.deepEqual(got, ['fonts/zen-maru-gothic--400-b01.woff2', 'fonts/zen-maru-gothic--400-b02.woff2']);
  assert.equal(all400.length, 16, '丸ゴシックの 400 は 16 束');
  const css = dec(r.plan.get('fonts.css'));
  const chars = [...'こんにちは、世界'].map((c) => c.codePointAt(0));
  const inRange = (range, cp) => range.split(',').some((p) => { const m = /U\+([0-9a-f]+)(?:-([0-9a-f]+))?/i.exec(p); const lo = parseInt(m[1], 16); const hi = m[2] ? parseInt(m[2], 16) : lo; return cp >= lo && cp <= hi; });
  const maru = css.split('\n').filter((l) => l.startsWith('@font-face{font-family:"Zen Maru Gothic"'));
  for (const cp of chars) assert.ok(maru.some((l) => inRange(/unicode-range:([^}]*)\}/.exec(l)[1], cp)), `U+${cp.toString(16)} の入った枚が無い`);
});

test('Z4-8 fonts.css: @font-face だけ。src は fonts/ の相対の道で、全部が中身にある。font-display は swap。外の住所は 0(HTML・CSS)', () => {
  const s = site([T('t1', '太い見出しです', 'h2', { 字の形: 'zen-old-mincho' }), T('t2', 'Hello World', 'p', { 字の形: 'inter' })], { 字の形: 'yusei-magic' });
  const { r } = plan(s);
  assert.equal(r.ok, true);
  const css = dec(r.plan.get('fonts.css'));
  const lines = css.trim().split('\n');
  const faces = lines.filter((l) => !l.startsWith('/*'));
  assert.ok(faces.length > 0);
  const seen = new Set();
  for (const l of faces) {
    const m = /^@font-face\{font-family:"([A-Za-z0-9 ]+)";font-style:normal;font-weight:(400|700|400 700);font-display:swap;src:url\((fonts\/[a-z0-9-]+--[a-z0-9-]+\.woff2)\) format\("woff2"\);unicode-range:[Uu+0-9A-Fa-f, -]+\}$/.exec(l);
    assert.ok(m, l.slice(0, 200));
    assert.ok(r.plan.has(m[3]), `${m[3]} が中身に無い`);
    seen.add(m[3]);
  }
  // 中身の字のファイルは、全部 fonts.css から読まれる(余りが無い)
  assert.deepEqual(fontFiles(r).filter((k) => k.endsWith('.woff2')).sort(), [...seen].sort());
  // 太い見出し(h2)があるので、明朝は 700 の枚が入る。可変の字(Inter)は 400 700 と書く。Yusei Magic は 400 だけ
  assert.ok(faces.some((l) => l.includes('"Zen Old Mincho";font-style:normal;font-weight:700;')));
  assert.ok(faces.some((l) => l.includes('"Inter";font-style:normal;font-weight:400 700;')));
  assert.ok(faces.filter((l) => l.includes('"Yusei Magic"')).every((l) => l.includes('font-weight:400;')));
  // 外の住所は 0(ライセンスの文は、もとの文のまま=住所が入っているので、ここでは見ない。今ある決まりと同じ)
  for (const [k, v] of r.plan) {
    if (!/\.(html|css)$/.test(k)) continue;
    assert.ok(!/https?:|\/\/[a-z]|@import/i.test(dec(v)), k);
  }
  // 札は font-src 'self'(同じ場所の字だけ)
  assert.ok(dec(r.plan.get('index.html')).includes(`content="${CSP_TEXT_FONT}"`));
});

test('Z4-9 こわれる道: 字のファイルが無い時は、その分だけ出さずに知らせる(止めない)。大きさの違う物・ライセンスの無い字は写さない', () => {
  const s = site([T('t1', 'こんにちは', 'p', { 字の形: 'zen-maru-gothic' }), T('t2', 'Hello', 'p', { 字の形: 'montserrat' })]);
  const base = plan(s).r;
  const one = fontFiles(base).find((k) => k.startsWith('fonts/zen-maru-gothic--400-'));
  const src = one.slice(6).replace('--', '/');
  { // 1 枚だけ読めない
    const { r } = plan(s, { readFont: (rel) => (rel === src ? null : readFont(rel)) });
    assert.equal(r.ok, true);
    assert.ok(!r.plan.has(one) && !dec(r.plan.get('fonts.css')).includes(one.slice(6)));
    assert.equal(fontFiles(r).length, fontFiles(base).length - 1);
    assert.ok(r.知らせ.some((n) => n.コード === '字なし' && /Zen Maru Gothic/.test(n.場所) && /一部/.test(n.理由)));
  }
  { // 大きさが face.json と違う(中身がすりかわった)
    const { r } = plan(s, { readFont: (rel) => (rel === src ? Buffer.concat([readFont(rel), Buffer.from([0])]) : readFont(rel)) });
    assert.ok(r.ok && !r.plan.has(one));
  }
  { // face.json が読めない字: その字は 1 つも写さない。ほかの字は写す
    const { r } = plan(s, { readFont: (rel) => { if (rel === 'montserrat/face.json') throw new Error('x'); return readFont(rel); } });
    assert.equal(r.ok, true);
    assert.ok(!fontFiles(r).some((k) => k.startsWith('fonts/montserrat--')) && fontFiles(r).some((k) => k.startsWith('fonts/zen-maru-gothic--')));
    assert.ok(r.知らせ.some((n) => n.コード === '字なし' && /Montserrat/.test(n.場所)));
  }
  { // ライセンスが読めない字は、字のファイルも写さない
    const { r } = plan(s, { readFont: (rel) => (rel === 'montserrat/LICENSE' ? null : readFont(rel)) });
    assert.ok(r.ok && !fontFiles(r).some((k) => k.startsWith('fonts/montserrat--')));
  }
  { // 読む口が無い: ページは fonts.css を読むので、空の印だけのファイルを置く。字のファイルは 0
    const { r } = plan(s, { readFont: undefined });
    assert.equal(r.ok, true);
    assert.deepEqual(fontFiles(r), []);
    assert.equal(dec(r.plan.get('fonts.css')), '/* (no font files) */\n');
    assert.equal(r.知らせ.filter((n) => n.コード === '字なし').length, 2);
  }
  { // face.json の中の名前・範囲が変な行は、出さない(道を作らない)
    const evil = { id: 'montserrat', ファイル: [
      { ファイル: '../x.woff2', 太さ: [400], 範囲: 'U+0-7F', 大きさ: 1 },
      { ファイル: 'a.woff2', 太さ: [400], 範囲: 'U+0-7F}body{background:url(http://x)', 大きさ: 1 },
      { ファイル: 'a.js', 太さ: [400], 範囲: 'U+0-7F', 大きさ: 1 },
    ] };
    const out = fontSheets({ used: [{ id: 'montserrat' }], faces: { montserrat: evil }, chars: fontChars(['abc']), weights: new Set([400]) });
    assert.deepEqual(out, []);
    assert.equal(renderFontsCss([{ id: 'montserrat', 名前: 'Montserrat', ファイル: 'a.woff2', 太さ: [400], 範囲: 'U+0-7F;x' }]), '');
    assert.equal(renderFontsCss([{ id: 'nai', 名前: 'Montserrat', ファイル: 'a.woff2', 太さ: [400], 範囲: 'U+0-7F' }]), '');
  }
});

test('Z4-13 指紋: 書き出しの時、字の枚は face.json の指紋、ライセンスは字の一覧の指紋と見比べる。1 バイトでも違えば入れない(点検の 低-2)', () => {
  // 指紋の道具(Node でもブラウザでも動く同期の sha256)は、Node の crypto と同じ答え
  for (const b of [new Uint8Array(0), new TextEncoder().encode('abc'), new Uint8Array(55).fill(7), new Uint8Array(56).fill(7), new Uint8Array(64).fill(7), new Uint8Array(1000).fill(255), readFont('inter/v-latin.woff2'), readFont('inter/LICENSE')]) {
    assert.equal(sha256Hex(b), sha(b), `${b.length} バイト`);
  }
  const s = site([T('t1', 'こんにちは', 'p', { 字の形: 'zen-maru-gothic' }), T('t2', 'Hello', 'p', { 字の形: 'montserrat' })]);
  const base = plan(s).r;
  assert.equal(base.ok, true);
  assert.equal(base.知らせ.filter((n) => n.コード === '字なし').length, 0, '本物の中身は、全部通る');
  const one = fontFiles(base).find((k) => k.startsWith('fonts/zen-maru-gothic--400-'));
  const src = one.slice(6).replace('--', '/');
  const flip = (buf, at) => { const b = Buffer.from(buf); b[at] ^= 1; return b; }; // 大きさは同じまま、1 バイトだけ変える
  for (const at of [0, 100, readFont(src).length - 1]) { // 字の枚の 1 バイト(頭・中・最後)
    const { r } = plan(s, { readFont: (rel) => (rel === src ? flip(readFont(rel), at) : readFont(rel)) });
    assert.equal(r.ok, true);
    assert.ok(!r.plan.has(one) && !dec(r.plan.get('fonts.css')).includes(one.slice(6)), `${at} バイト目`);
    assert.equal(fontFiles(r).length, fontFiles(base).length - 1, 'ほかの枚は入る');
    assert.ok(r.知らせ.some((n) => n.コード === '字なし' && /Zen Maru Gothic/.test(n.場所) && /工房に入れた時と違う/.test(n.理由)));
    assert.ok(!r.知らせ.some((n) => /Montserrat/.test(n.場所)));
  }
  for (const change of [(b) => flip(b, 0), (b) => flip(b, b.length - 1), (b) => Buffer.concat([b, Buffer.from('\n')])]) { // ライセンスの文の 1 バイト: その字は 1 つも入れない
    const { r } = plan(s, { readFont: (rel) => (rel === 'montserrat/LICENSE' ? change(readFont(rel)) : readFont(rel)) });
    assert.equal(r.ok, true);
    assert.ok(!fontFiles(r).some((k) => k.startsWith('fonts/montserrat--')), fontFiles(r).join());
    assert.ok(fontFiles(r).some((k) => k.startsWith('fonts/zen-maru-gothic--')) && r.plan.has(fontLicensePath('zen-maru-gothic')));
    assert.ok(!dec(r.plan.get('fonts.css')).includes('montserrat--'));
    assert.ok(r.知らせ.some((n) => n.コード === '字なし' && /Montserrat/.test(n.場所) && /工房に入れた時と違う/.test(n.理由)));
  }
  { // 別の字のライセンスにすりかえた(本物の文だが、その字の物ではない)
    const { r } = plan(s, { readFont: (rel) => readFont(rel === 'montserrat/LICENSE' ? 'inter/LICENSE' : rel) });
    assert.ok(r.ok && !fontFiles(r).some((k) => k.startsWith('fonts/montserrat--')));
  }
  { // face.json の指紋が無い・形が違う枚は、入れない(見比べられない物は通さない)
    const strip = (rel, fn) => { const j = JSON.parse(readFont(rel)); for (const e of j.ファイル) fn(e); return Buffer.from(JSON.stringify(j)); };
    for (const fn of [(e) => { delete e.指紋; }, (e) => { e.指紋 = ''; }, (e) => { e.指紋 = e.指紋.toUpperCase(); }, (e) => { e.指紋 = 1; }]) {
      const { r } = plan(s, { readFont: (rel) => (rel === 'montserrat/face.json' ? strip(rel, fn) : readFont(rel)) });
      assert.ok(r.ok && !fontFiles(r).some((k) => k.startsWith('fonts/montserrat--')), fontFiles(r).join());
      assert.ok(fontFiles(r).some((k) => k.startsWith('fonts/zen-maru-gothic--')));
    }
  }
  // 入った物は、全部、工房の指紋と同じ(字の枚 = face.json・ライセンス = 名簿)
  const roster = JSON.parse(fs.readFileSync(path.join(FONTS, '名簿.json'), 'utf8'));
  for (const k of fontFiles(base)) {
    const [id, name] = k.slice(6).split('--');
    const want = name === 'LICENSE.txt' ? roster.字.find((f) => f.id === id).ライセンス.指紋 : JSON.parse(readFont(`${id}/face.json`)).ファイル.find((e) => e.ファイル === name).指紋;
    assert.equal(sha(base.plan.get(k)), want, k);
  }
});

test('Z4-10 置ける道: fonts/ は、決まった形の名前だけ。字を数える所は、画面に出る字だけを拾う', () => {
  for (const okp of ['fonts/montserrat--v-latin.woff2', 'fonts/zen-maru-gothic--400-012.woff2', 'fonts/montserrat--LICENSE.txt', 'fonts.css']) assert.equal(shapeOk(okp), true, okp);
  for (const ng of ['fonts/a.woff2', 'fonts/montserrat--x.js', 'fonts/montserrat/x.woff2', 'fonts/montserrat--LICENSE', 'fonts/../x--y.woff2', 'fonts/montserrat--x.woff2/..', 'fonts\\montserrat--x.woff2', 'fonts/MONTSERRAT--x.woff2']) assert.equal(shapeOk(ng), false, ng);
  for (const ng of ['../x/face.json', 'montserrat/../../x.woff2', 'montserrat/x.js', 'montserrat/名簿.json', '/montserrat/face.json', 'montserrat/face.json?x']) assert.equal(FONT_SRC.test(ng), false, ng);
  // タグの名前や CSS の記号は数えない。見える値(placeholder など)・CSS の引用符の中・\HEX は数える
  const texts = shownTexts({ 'a.html': '<p class="zzz" data-x="あ" placeholder="い">う</p>', 'style.css': '.q::before{content:"\\3048";color:red}' });
  const set = fontChars(texts);
  for (const ch of 'あいうえ') assert.ok(set.has(ch.codePointAt(0)), ch);
  assert.ok(!set.has('z'.codePointAt(0)) && !set.has('{'.codePointAt(0)));
  assert.ok(set.has('5'.codePointAt(0)), '数字は、いつも数える');
  // 太さ: 400 はいつも。見出し・b・CSS の font-weight
  assert.deepEqual([...fontWeights({ 'a.html': '<p>x</p>', 'style.css': '' })], [400]);
  assert.ok(fontWeights({ 'a.html': '<h2 class="x">x</h2>' }).has(700));
  assert.ok(fontWeights({ 'style.css': '.e1{font-weight:700}' }).has(700) && fontWeights({ 'style.css': '.e1{font-weight:500}' }).has(500));
  // 500 は細い方・700 は太い方に当たる
  const face = JSON.parse(readFont('zen-kaku-gothic-new/face.json'));
  const pick = (w) => new Set(fontSheets({ used: [{ id: 'zen-kaku-gothic-new' }], faces: { 'zen-kaku-gothic-new': face }, chars: fontChars(['あ']), weights: new Set([w]) }).map((x) => x.太さ[0]));
  assert.deepEqual([...pick(500)], [400]);
  assert.deepEqual([...pick(300)], [400]);
  assert.deepEqual([...pick(700)], [700]);
});

test('Z4-11 口: fontBytes は、決まった形の道だけ読む(PC 版・ネット版)。先読みは、使う物だけを読み、2 回目は読まない', async () => {
  const asked = [];
  const fetchFn = async (u) => { asked.push(String(u)); return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer, json: async () => ({}) }; };
  const pc = createKuchi({ fetchFn, base: 'http://127.0.0.1:1' });
  const netK = createNetKuchi({ fetchFn });
  for (const k of [pc, netK]) {
    asked.length = 0;
    for (const ng of ['../x', 'montserrat/../x.woff2', 'montserrat/x.js', '', 'montserrat', 'http://x/montserrat/face.json', 'montserrat/face.json#x']) {
      const r = await k.fontBytes(ng);
      assert.equal(r.ok, false, ng);
    }
    assert.equal(asked.length, 0, '形の違う道は、頼まない');
    const r = await k.fontBytes('montserrat/v-latin.woff2');
    assert.ok(r.ok && r.body instanceof Uint8Array && r.body.length === 3);
    assert.ok(asked.length === 1 && asked[0].endsWith('/fonts/montserrat/v-latin.woff2'), asked.join());
  }
  // 先読み(ブラウザの書き出し・プレビューが使う)
  const s = site([T('t1', 'Hello', 'p', { 字の形: 'montserrat' })]);
  const rendered = renderSite(s);
  const got = [];
  const cache = new Map();
  const fetchFont = async (rel) => { got.push(rel); return new Uint8Array(readFont(rel)); };
  const read = await prefetchFonts({ rendered, fetchFont, cache });
  assert.ok(got.includes('montserrat/face.json') && got.includes('montserrat/LICENSE') && got.includes('montserrat/v-latin.woff2'));
  assert.ok(got.every((g) => g.startsWith('montserrat/')) && got.length < 6, got.join());
  const n = got.length;
  await prefetchFonts({ rendered, fetchFont, cache });
  assert.equal(got.length, n, '2 回目は、読まない');
  const { r } = plan(s, { readFont: read });
  assert.ok(r.ok && r.plan.has('fonts/montserrat--v-latin.woff2') && r.plan.has('fonts/montserrat--LICENSE.txt'));
  // 字を使わないサイトは、何も読まない
  const got2 = [];
  await prefetchFonts({ rendered: renderSite(site([T('t1', 'a')])), fetchFont: async (rel) => { got2.push(rel); return null; } });
  assert.deepEqual(got2, []);
  assert.deepEqual(fontSheetsFor(renderSite(site([T('t1', 'a')])), {}), []);
});

// ---------- ネット版の口の書き出し(点検の 中-2) ----------
// 同じ出どころの静的なファイルを public/ から返す、作り物の fetch(tests/net-kuchi.test.mjs と同じ作り)。change(道, 中身) で、返す中身を変えられる
function staticFetch(seen, change = null) {
  const PUB = path.join(ROOT, 'public');
  return async (url, init = {}) => {
    const u = String(url).split('?')[0];
    seen.push(u);
    const f = path.join(PUB, decodeURIComponent(u));
    const ok = u.startsWith('/') && !u.startsWith('//') && !u.includes('..') && fs.existsSync(f) && fs.statSync(f).isFile();
    let buf = ok && init.method !== 'HEAD' ? fs.readFileSync(f) : Buffer.alloc(0);
    if (ok && change) buf = Buffer.from(change(u, buf));
    return { ok, status: ok ? 200 : 404, text: async () => buf.toString('utf8'), arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), headers: { get: () => null } };
  };
}
async function netExport(kids, top = {}, change = null) {
  const seen = [];
  const k = createNetKuchi({ sagyou: createSagyou({ store: createMemoryStore(), channel: null }), fetchFn: staticFetch(seen, change), origin: 'https://koubou.example', makeUrl: (b) => URL.createObjectURL(b), now: () => '2026-12-16T03:00:00.000Z' });
  const made = await k.createSite('字の試し');
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const id = made.body.サイト.id;
  const st = (await k.openSite(id)).body.サイト;
  st.ページ[0].中身.子.push(...kids);
  Object.assign(st, top);
  const saved = await k.saveSite(id, st.保存の番号, st);
  assert.equal(saved.ok, true, JSON.stringify(saved.body));
  seen.length = 0;
  const ex = await k.exportSite(id);
  assert.equal(ex.ok, true, JSON.stringify(ex.body));
  const z = readZip(new Uint8Array(await ex.body.ダウンロード.blob.arrayBuffer()));
  assert.equal(z.ok, true, z.message);
  return { ex, seen, site: (await k.openSite(id)).body.サイト, files: new Map(z.files.map((f) => [f.名前, Buffer.from(f.データ)])) };
}

test('Z4-14 ネット版の口の書き出し(exportSite): 字つきのサイトの ZIP に fonts.css・字の枚・ライセンスが入り、指紋が public/fonts/ と同じ(点検の 中-2)', async () => {
  const kids = [T('zf1', 'こんにちは、世界', 'p', { 字の形: 'zen-maru-gothic' }), T('zf2', 'Hello World', 'h2', { 字の形: 'montserrat' })];
  const { ex, seen, site: st, files } = await netExport(kids, { 字の形: 'yusei-magic' });
  const USED = ['montserrat', 'yusei-magic', 'zen-maru-gothic'];
  const fontNames = [...files.keys()].filter((n) => n.startsWith('fonts/'));
  assert.deepEqual(ex.body.ファイル, [...files.keys()].sort(), '返事のファイルの並びは、ZIP の中身と同じ');
  assert.equal(ex.body.知らせ.filter((n) => n.コード === '字なし').length, 0, JSON.stringify(ex.body.知らせ));
  // fonts.css・字の枚・ライセンスが入る(使った 3 つの字だけ)
  assert.ok(files.has('fonts.css'));
  assert.ok(fontNames.every((n) => FONT_OUT.test(n) && shapeOk(n)), fontNames.join());
  assert.deepEqual([...new Set(fontNames.map((n) => n.slice(6).split('--')[0]))].sort(), USED);
  for (const id of USED) {
    assert.ok(files.has(fontLicensePath(id)), `${id} のライセンス`);
    assert.ok(fontNames.some((n) => n.startsWith(`fonts/${id}--`) && n.endsWith('.woff2')), `${id} の字の枚`);
  }
  // 指紋: 字の枚 = face.json の指紋・ライセンス = 名簿の指紋。public/fonts/ のファイルとも 1 バイトも違わない
  const roster = JSON.parse(fs.readFileSync(path.join(FONTS, '名簿.json'), 'utf8'));
  for (const n of fontNames) {
    const [id, name] = n.slice(6).split('--');
    const isLic = name === 'LICENSE.txt';
    const src = readFont(isLic ? `${id}/LICENSE` : `${id}/${name}`);
    const want = isLic ? roster.字.find((f) => f.id === id).ライセンス.指紋 : JSON.parse(readFont(`${id}/face.json`)).ファイル.find((e) => e.ファイル === name).指紋;
    assert.equal(sha(files.get(n)), want, n);
    assert.ok(files.get(n).equals(src), `${n}: 1 バイトも違わない`);
  }
  // fonts.css: 書いてある枚は全部 ZIP にあり、ZIP の字の枚は全部 fonts.css に書いてある。外の住所は 0
  const css = files.get('fonts.css').toString('utf8');
  const urls = [...css.matchAll(/url\(([^)]*)\)/g)].map((m) => m[1].replace(/["']/g, ''));
  assert.deepEqual([...new Set(urls)].sort(), fontNames.filter((n) => n.endsWith('.woff2')).sort());
  assert.ok(!/https?:|\/\//.test(css.replace(/\/\*[^]*?\*\//g, '')));
  // ページ: fonts.css の 1 行と、札の font-src 'self'
  const html = files.get('index.html').toString('utf8');
  assert.ok(html.includes('<link rel="stylesheet" href="fonts.css">') && /font-src 'self'/.test(html));
  // Node で同じサイトを書き出した物(planExport)と、字の物が同じ
  const local = plan(st).r;
  assert.equal(local.ok, true);
  assert.deepEqual(fontNames.slice().sort(), fontFiles(local).sort());
  assert.ok(files.get('fonts.css').equals(Buffer.from(local.plan.get('fonts.css'))));
  // 読んだ字の物は、同じ出どころの /fonts/ の、使った字の物だけ(名簿.json は読まない)
  const asked = seen.filter((u) => u.startsWith('/fonts/'));
  assert.ok(asked.length > 0 && asked.every((u) => USED.some((id) => u.startsWith(`/fonts/${id}/`)) && FONT_SRC.test(u.slice(7))), asked.join());
  assert.ok(seen.every((u) => u.startsWith('/') && !u.startsWith('//')), seen.join());
});

test('Z4-15 ネット版の口の書き出し: 字を使わないサイトは、字の物を読まず、入れない。中身の違うライセンス・字の枚は、ZIP に入れない', async () => {
  { // 字なし
    const { seen, files } = await netExport([T('zf1', 'こんにちは')]);
    assert.ok(!files.has('fonts.css') && ![...files.keys()].some((n) => n.startsWith('fonts/')));
    assert.deepEqual(seen.filter((u) => u.startsWith('/fonts/')), []);
    assert.ok(!/font-src/.test(files.get('index.html').toString('utf8')));
  }
  const kids = [T('zf1', 'こんにちは', 'p', { 字の形: 'zen-maru-gothic' }), T('zf2', 'Hello', 'p', { 字の形: 'montserrat' })];
  const flip = (buf) => { const b = Buffer.from(buf); b[b.length - 1] ^= 1; return b; };
  { // ライセンスの文が 1 バイト違う字: その字は 1 つも入らない
    const { ex, files } = await netExport(kids, {}, (u, buf) => (u === '/fonts/montserrat/LICENSE' ? flip(buf) : buf));
    const names = [...files.keys()];
    assert.ok(!names.some((n) => n.startsWith('fonts/montserrat--')), names.join());
    assert.ok(names.some((n) => n.startsWith('fonts/zen-maru-gothic--')) && files.has(fontLicensePath('zen-maru-gothic')));
    assert.ok(ex.body.知らせ.some((n) => n.コード === '字なし' && /Montserrat/.test(n.場所)));
  }
  { // 字の枚が 1 バイト違う: その枚は入らない
    const { ex, files } = await netExport(kids, {}, (u, buf) => (u === '/fonts/montserrat/v-latin.woff2' ? flip(buf) : buf));
    assert.ok(!files.has('fonts/montserrat--v-latin.woff2') && !files.get('fonts.css').toString('utf8').includes('montserrat--v-latin.woff2'));
    assert.ok(ex.body.知らせ.some((n) => n.コード === '字なし' && /Montserrat/.test(n.場所)));
  }
});

// ---------- サーバー(書き出し・下見) ----------
function req(port, { method = 'GET', path: p = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { const buf = Buffer.concat(chunks); resolve({ status: res.statusCode, headers: res.headers, buf, body: buf.toString('utf8') }); });
    });
    r.on('error', reject);
    if (body !== undefined) r.write(body);
    r.end();
  });
}
const SAME = (port) => ({ Origin: `http://127.0.0.1:${port}`, 'Sec-Fetch-Site': 'same-origin' });
const post = async (port, p, obj) => JSON.parse((await req(port, { method: 'POST', path: p, body: JSON.stringify(obj), headers: { 'Content-Type': 'application/json', ...SAME(port) } })).body);

test('Z4-12 ローカルの書き出しと下見: fonts/ に、使った字のファイルとライセンスだけ。下見は、字のファイルを「字を読む頼み」の形の時だけ返す', async () => {
  const app = await start({ port: 0, outDir: path.join(TMP, 'out1'), backupEveryMs: 0, log: () => {} });
  try {
    const made = await post(app.port, '/api/sites', { 名前: '字の試し' });
    const s = made.サイト;
    s.ページ[0].中身.子.push(T('f1', 'こんにちは', 'p', { 字の形: 'zen-maru-gothic' }));
    const saved = await post(app.port, `/api/sites/${s.id}/save`, { 元の番号: s.保存の番号, サイト: s });
    assert.equal(saved.ok, true, JSON.stringify(saved).slice(0, 300));
    assert.equal(saved.サイト.形の版, 3);
    const out = await post(app.port, `/api/sites/${s.id}/export`, {});
    assert.equal(out.ok, true, JSON.stringify(out).slice(0, 300));
    const dir = path.join(app.store.outDir, '書き出し', s.id);
    const onDisk = fs.readdirSync(path.join(dir, 'fonts')).sort();
    assert.deepEqual(onDisk.map((f) => `fonts/${f}`), out.ファイル.filter((f) => f.startsWith('fonts/')).sort());
    assert.ok(onDisk.includes('zen-maru-gothic--LICENSE.txt') && onDisk.every((f) => f.startsWith('zen-maru-gothic--')) && onDisk.length >= 2);
    assert.equal(sha(fs.readFileSync(path.join(dir, 'fonts', 'zen-maru-gothic--LICENSE.txt'))), sha(readFont('zen-maru-gothic/LICENSE')));
    assert.ok(fs.readFileSync(path.join(dir, 'fonts.css'), 'utf8').startsWith('/* Zen Maru Gothic (license: fonts/zen-maru-gothic--LICENSE.txt) */\n@font-face{'));
    // 下見
    const pv = await post(app.port, `/api/sites/${s.id}/preview`, {});
    assert.equal(pv.ok, true);
    const woff = out.ファイル.find((f) => f.endsWith('.woff2'));
    const FONT_REQ = { Origin: 'null', 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Dest': 'font' };
    const good = await req(app.port, { path: `/preview/${s.id}/${woff}`, headers: FONT_REQ });
    assert.equal(good.status, 200);
    assert.equal(good.headers['content-type'], 'font/woff2');
    assert.equal(good.headers['access-control-allow-origin'], '*');
    assert.equal(sha(good.buf), sha(readFont(woff.slice(6).replace('--', '/'))));
    const cssRes = await req(app.port, { path: `/preview/${s.id}/fonts.css`, headers: { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'style' } });
    assert.equal(cssRes.status, 200);
    assert.equal(cssRes.headers['access-control-allow-origin'], undefined, '印は、字のファイルだけ');
    // 断る形: よその出どころ・字でない物を cors で・字の道でない所
    for (const h of [
      { ...FONT_REQ, Origin: 'http://evil.example' },
      { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Dest': 'font' },
      { ...FONT_REQ, 'Sec-Fetch-Mode': 'no-cors' },
      { ...FONT_REQ, 'Sec-Fetch-Dest': 'empty' },
    ]) assert.equal((await req(app.port, { path: `/preview/${s.id}/${woff}`, headers: h })).status, 403, JSON.stringify(h));
    assert.equal((await req(app.port, { path: `/preview/${s.id}/style.css`, headers: FONT_REQ })).status, 403, '字の頼みの形で、字でない物は読めない');
    assert.equal((await req(app.port, { path: `/api/sites/${s.id}`, headers: FONT_REQ })).status, 403);
    assert.equal(previewReadView({ method: 'GET', url: `/preview/${s.id}/${woff}`, socket: {}, headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'font', origin: 'null' } }) !== null, true);
    assert.equal(previewReadView({ method: 'GET', url: `/preview/${s.id}/fonts/x.txt`, socket: {}, headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'font', origin: 'null' } }), null);
    // 下見にライセンスの文(.txt)は出さない(今までどおり、決まった種類だけ)。工房の口は、ライセンスの文を字として返す
    assert.equal((await req(app.port, { path: `/preview/${s.id}/fonts/zen-maru-gothic--LICENSE.txt` })).status, 404);
    const lic = await req(app.port, { path: '/fonts/zen-maru-gothic/LICENSE' });
    assert.equal(lic.status, 200);
    assert.ok(/^text\/plain/.test(lic.headers['content-type']) && sha(lic.buf) === sha(readFont('zen-maru-gothic/LICENSE')));
    for (const ng of ['/fonts/nai/LICENSE', '/fonts/..%2Fshared/LICENSE', '/fonts/zen-maru-gothic/LICENSE/']) assert.equal((await req(app.port, { path: ng })).status, 404, ng);
  } finally { await app.stop(); }
});
