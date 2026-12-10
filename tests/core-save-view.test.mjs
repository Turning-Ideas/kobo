// N10(ネット版)芯: 保存の HTML の見た目の所。public/core/save-view.mjs の試験。
//   (1) 見本 5 つ+テンプレート 5 つで: 各ページの <section> の見える字=書き出しの同じページの <body> の見える字・絵の数が同じ・
//       <script は データの所の 1 つだけ・外への src 0・CSS の指紋が合う・同じサイトのページへのリンクが #page-xxx
//   (2) 作った HTML を N9 の readSaveHtml で読み戻すと、サイトも絵も同じ(隠した絵も。撮影情報は外れている)
//   (3) ファイルの名前の掃除 8 通り以上・断る形(名簿と絵の組が違う・描けない・大きすぎる)
//   (4) 芯は危ない物を使わない・SHA-256 は node の crypto と同じ
//   (5) 外すと落ちる: 指紋を外す・リンクの書きかえを外す・絵を data URI にしない・<script の最後の砦を外す
// 動かし方: node --test tests/core-save-view.test.mjs   書き先は 出力/_tmp/ の下だけ。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSaveHtml, saveFileName, sha256Base64, SAVE_VIEW_CSS, NOTE_TEXT } from '../public/core/save-view.mjs';
import { readSaveHtml } from '../public/core/save-data.mjs';
import { stripMeta } from '../public/core/strip-meta.mjs';
import { NET_LIMITS } from '../public/core/net-limits.mjs';
import { renderSite } from '../public/shared/render.mjs';
import { newSite, checkSite } from '../public/shared/model.mjs';
import { safeCleanTmp } from './_片づけ.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'public', 'core', 'save-view.mjs');
const TMP = path.join(ROOT, '出力', '_tmp', `core-save-view-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 3000 }); });

// ---- 撮影情報つきの小さな PNG ----
const CRC_T = (() => { const t = []; for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t.push(c >>> 0); } return t; })();
const crc = (b) => { let c = 0xFFFFFFFF; for (const x of b) c = CRC_T[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, c]);
};
function makePng(withMeta = true) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(2, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 8; ihdr[9] = 2;
  const parts = [Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', ihdr)];
  if (withMeta) parts.push(chunk('tEXt', Buffer.from('Location\0GPSLatitude 35.68', 'latin1')));
  parts.push(chunk('IDAT', zlib.deflateSync(Buffer.alloc(14, 0x7F))));
  parts.push(chunk('IEND', Buffer.alloc(0)));
  if (withMeta) parts.push(Buffer.from('TRAILING-SECRET'));
  return new Uint8Array(Buffer.concat(parts));
}

const T = (id, 字, 段 = 'p', extra = {}) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段 }, ...extra });
const BOX = (id, 子, extra = {}) => ({ id, 種類: 'box', 中身: {}, 子, ...extra });
const REC = (n, extra = {}) => ({ id: `a${n}`, ファイル: `a${n}.png`, 種類: 'image/png', 横: 2, 縦: 2, バイト: 100, 元の名前: `p${n}.png`, 隠す: false, 向き: 1, ...extra });
const IMG = (id, 絵) => ({ id, 種類: 'image', 中身: { 絵, 説明: `絵 ${絵}` } });
const BTN = (id, 字, リンク) => ({ id, 種類: 'button', 中身: { 字, リンク } });
const NOW = '2026-12-08T00:00:00.000Z';

// 見本 5 つ(サイトの形と置く絵)。絵は撮影情報つき(保存で外れる)
function samples() {
  const mk = (kind, name) => newSite(name, { id: `smpl0000000${kind}`, now: NOW });
  const page = (id, file, name, kids, root) => ({ id, ファイル名: file, 名前: name, 中身: BOX(root, kids) });
  const out = [];
  { // 1 動き・絵・2 ページ・使わない絵・隠した絵・ページへのリンク
    const s = mk(1, 'はじめの店');
    s.ページ[0].中身 = BOX('e1', [T('e2', 'いらっしゃいませ', 'h1', { 動き: { 出てくる: '下から' } }), IMG('e3', 'a1'), BTN('e4', 'メニュー', { ページ: 'p2' })]);
    s.ページ.push(page('p2', 'menu', 'メニュー', [T('e7', 'メニュー', 'h1'), IMG('e8', 'a1'), BTN('e9', 'もどる', { ページ: s.ページ[0].id })], 'e6'));
    s.絵 = [REC(1), REC(2), REC(3, { 隠す: true })];
    out.push(['動き・絵・2 ページ', s, { 'a1.png': makePng(true), 'a2.png': makePng(true), 'a3.png': makePng(true) }]);
  }
  { // 2 隠した絵が使われている
    const s = mk(2, '隠し');
    s.ページ[0].中身 = BOX('e1', [T('e2', '隠し', 'h1'), IMG('e3', 'a4'), IMG('e5', 'a1')]);
    s.絵 = [REC(1), REC(4, { 隠す: true })];
    out.push(['隠した絵が使われている', s, { 'a1.png': makePng(true), 'a4.png': makePng(true) }]);
  }
  { // 3 動きなし・絵なし・1 ページ・文字に危ない字
    const s = mk(3, '<b>"&店');
    s.ページ[0].中身 = BOX('e1', [T('e2', 'はじめまして <script>alert(1)</script>', 'h1'), T('e3', '本文です & "引用"')]);
    out.push(['1 ページ・危ない字', s, {}]);
  }
  { // 4 箱へのリンク(別ページの箱・同じページの箱)
    const s = mk(4, '箱のリンク');
    s.ページ[0].中身 = BOX('e1', [T('e2', 'ひとつめ', 'h1'), BTN('e3', 'ふたつめの下へ', { 箱: 'e8' }), BTN('e4', 'ここの下へ', { 箱: 'e5' }), BOX('e5', [T('e6', 'ここ')])]);
    s.ページ.push(page('p2', 'second', 'ふたつめ', [T('e7', 'ふたつめ', 'h1'), BOX('e8', [T('e9', 'ふたつめの下')])], 'e10'));
    out.push(['箱へのリンク', s, {}]);
  }
  { // 5 3 ページ・絵が 2 枚(片方は撮影情報なし)・外のリンク
    const s = mk(5, 'みっつ');
    s.ページ[0].中身 = BOX('e1', [T('e2', 'ひとつめ', 'h1'), IMG('e3', 'a1'), BTN('e4', '外へ', { 外: 'https://example.com/a.html' }), BTN('e5', '3 つめへ', { ページ: 'p3' })]);
    s.ページ.push(page('p2', 'menu', 'ふたつめ', [T('e7', 'ふたつめ', 'h1'), IMG('e8', 'a2')], 'e6'));
    s.ページ.push(page('p3', 'about', '紹介', [T('e10', 'みっつめ', 'h1'), IMG('e11', 'a1')], 'e9'));
    s.絵 = [REC(1), REC(2)];
    out.push(['3 ページ・絵 2 枚・外のリンク', s, { 'a1.png': makePng(true), 'a2.png': makePng(false) }]);
  }
  return out;
}
function templates() {
  const dir = path.join(ROOT, 'public', 'templates');
  return fs.readdirSync(dir).filter((n) => fs.existsSync(path.join(dir, n, 'site.json'))).sort().map((n) => {
    const site = JSON.parse(fs.readFileSync(path.join(dir, n, 'site.json'), 'utf8'));
    const imgs = {};
    for (const a of site.絵 || []) imgs[a.ファイル] = new Uint8Array(fs.readFileSync(path.join(dir, n, a.ファイル)));
    return [`テンプレート ${n}`, site, imgs];
  });
}
const ALL = () => [...samples(), ...templates()];

const build = (site, imgs, opt = {}) => buildSaveHtml({ site, images: imgs, render: renderSite, savedAt: NOW, ...opt });
const visible = (html) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const sectionOf = (html, file) => { const m = new RegExp(`<section id="page-${file}" class="koubou-page">([\\s\\S]*?)</section>`).exec(html); return m ? m[1] : null; };
const bodyOf = (pageHtml) => pageHtml.slice(pageHtml.indexOf('<body>') + 6, pageHtml.lastIndexOf('</body>'));
const count = (s, re) => (s.match(re) || []).length;

test('1 見本 5 つ+テンプレート 5 つ: 見える字・絵の数・script・src・指紋・リンク', () => {
  const all = ALL();
  assert.equal(all.length >= 10, true);
  for (const [name, site, imgs] of all) {
    assert.equal(checkSite(site).ok, true, `${name}: サイトが正しくない`);
    const r = build(site, imgs);
    assert.equal(r.ok, true, `${name}: ${r.message}`);
    const ref = renderSite(site);
    assert.equal(r.ページ数, site.ページ.length, name);
    for (const p of site.ページ) {
      const sec = sectionOf(r.html, p.ファイル名);
      assert.notEqual(sec, null, `${name}: ${p.ファイル名} の section が無い`);
      const refBody = bodyOf(ref.files[`${p.ファイル名}.html`]);
      assert.equal(visible(sec), visible(refBody), `${name}/${p.ファイル名}: 見える字が書き出しと同じ`);
      assert.equal(count(sec, /<img /g), count(refBody, /<img /g), `${name}/${p.ファイル名}: 絵の数`);
    }
    // 絵: 使っていて隠していない絵だけが data URI
    assert.equal(count(r.html, /<img [^>]*src="data:image\/png;base64,/g), count(Object.values(ref.files).join(''), /<img [^>]*src="img\//g) - count(r.html, /<img (?![^>]*src=)/g), `${name}: 写した絵の数`);
    assert.equal(count(r.html, /<script/g), 1, `${name}: <script は 1 つだけ`);
    assert.equal(/\ssrc="(?!data:)/.test(r.html), false, `${name}: 外への src`);
    assert.equal(/\bhref="[a-z0-9-]+\.html/.test(r.html), false, `${name}: xxx.html のリンクが残っている`);
    assert.equal(r.html.includes('<link '), false, `${name}: link`);
    // 指紋
    const css = /<style>([\s\S]*?)<\/style>/.exec(r.html)[1];
    const csp = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(r.html)[1];
    assert.equal(csp, `default-src 'none'; img-src data:; style-src 'sha256-${crypto.createHash('sha256').update(css, 'utf8').digest('base64')}'; base-uri 'none'; form-action 'none'`, `${name}: 札`);
    assert.equal(csp.includes('script-src'), false);
    assert.equal(css.includes(SAVE_VIEW_CSS), true);
    assert.equal(r.html.includes(NOTE_TEXT), true);
    assert.equal(/<title>[^<]*<\/title>/.test(r.html), true);
  }
});

test('2 リンク: ページへは #page-xxx・箱へは #箱・外のリンクは変えない・書き出しにはある xxx.html', () => {
  const [, site, imgs] = samples()[0];
  const r = build(site, imgs);
  assert.equal(r.html.includes('href="#page-menu"'), true);
  assert.equal(r.html.includes('href="#page-index"'), true);
  const [, s4, i4] = samples()[3];
  const r4 = build(s4, i4);
  assert.equal(r4.html.includes('href="#e8"'), true, '別ページの箱 → #e8(箱を含むページが出る)');
  assert.equal(r4.html.includes('href="#e5"'), true);
  assert.equal(renderSite(s4).files['index.html'].includes('second.html#e8'), true, '(書き出しは xxx.html#箱)');
  const [, s5, i5] = samples()[4];
  assert.equal(build(s5, i5).html.includes('href="https://example.com/a.html"'), true, '外のリンクは変えない');
});

test('3 読み戻し: N9 の readSaveHtml で、サイトも絵も同じ(隠した絵も・撮影情報は外れている)', () => {
  for (const [name, site, imgs] of ALL()) {
    const r = build(site, imgs);
    const back = readSaveHtml(r.html);
    assert.equal(back.ok, true, `${name}: ${back.message}`);
    assert.deepEqual(Object.keys(back.images).sort(), Object.keys(imgs).sort(), name);
    for (const k of Object.keys(imgs)) {
      const want = stripMeta(imgs[k]).data;
      assert.deepEqual(Buffer.from(back.images[k]), Buffer.from(want), `${name}:${k}`);
    }
    // サイトは、絵の名簿の 横・縦・バイト・向き だけ芯の値に直る。そのほかは同じ
    const strip = (s) => ({ ...s, 絵: (s.絵 || []).map((a) => ({ ...a, 横: 0, 縦: 0, バイト: 0, 向き: 0 })) });
    assert.deepEqual(strip(back.site), strip(site), name);
  }
  // 撮影情報(場所・余り)は、保存の HTML の中の絵に残らない(データの所にも見た目の所にも)
  const [, site, imgs] = samples()[0];
  const r = build(site, imgs);
  const first = Buffer.from(makePng(true)).toString('base64');
  assert.equal(r.html.includes(first), false, '撮影情報つきの絵がそのまま入っている');
  const back = readSaveHtml(r.html);
  assert.equal(Buffer.from(back.images['a3.png']).includes(Buffer.from('TRAILING-SECRET')), false);
  assert.equal(Buffer.from(back.images['a3.png']).includes(Buffer.from('GPSLatitude')), false);
});

test('4 隠した絵は見た目に出さず、データの所にだけ入る', () => {
  const [, site, imgs] = samples()[1];
  const r = build(site, imgs);
  assert.equal(r.ok, true);
  assert.equal(r.絵の数, 1, '見た目に入る絵は、隠していない a1 だけ');
  assert.equal(r.知らせ.some((n) => n.コード === '隠した絵'), true);
  assert.equal(count(r.html, /<img [^>]*src="data:/g), 1);
  assert.equal(count(r.html, /<img /g), 2, '隠した絵の img は、道なしで残る(書き出しと同じ数)');
  assert.deepEqual(Object.keys(readSaveHtml(r.html).images).sort(), ['a1.png', 'a4.png']);
});

test('5 危ない字: サイトの名前・文字の中の <script> は、<script の数を増やさず、読み戻しも同じ', () => {
  const [, site, imgs] = samples()[2];
  const r = build(site, imgs);
  assert.equal(r.ok, true);
  assert.equal(count(r.html, /<script/g), 1);
  assert.equal(r.html.includes('<title>&lt;b&gt;&quot;&amp;店</title>'), true);
  assert.equal(readSaveHtml(r.html).site.名前, site.名前);
});

test('6 ファイルの名前の掃除 8 通り以上', () => {
  const cases = [
    ['はじめの店', 'はじめの店_工房.html'],
    ['a\\b/c:d*e?f"g<h>i|j', 'abcdefghij_工房.html'],
    ['  前後の空白  ', '前後の空白_工房.html'],
    ['..点だけ..', '点だけ_工房.html'],
    ['', 'site_工房.html'],
    ['   ', 'site_工房.html'],
    ['\\/:*?"<>|', 'site_工房.html'],
    ['\u0001\u001f\u007f', 'site_工房.html'],
    ['あ'.repeat(41), `${'あ'.repeat(40)}_工房.html`],
    ['あ'.repeat(39) + ' ' + 'い'.repeat(5), `${'あ'.repeat(39)}_工房.html`],
    ['😀'.repeat(41), `${'😀'.repeat(40)}_工房.html`],
    [undefined, 'site_工房.html'],
  ];
  for (const [input, want] of cases) assert.equal(saveFileName(input), want, JSON.stringify(input));
  const [, site, imgs] = samples()[0];
  assert.equal(build(site, imgs).名前, 'はじめの店_工房.html');
});

test('7 断る形: 名簿と絵の組・描けない・大きすぎる・ページ無し(何も作らない)', () => {
  const [, site, imgs] = samples()[0];
  const less = { ...imgs }; delete less['a3.png'];
  const r1 = build(site, less);
  assert.equal(r1.ok, false); assert.match(r1.message, /絵の名簿/);
  const r2 = build(site, { ...imgs, 'a9.png': makePng() });
  assert.equal(r2.ok, false);
  const r3 = build(site, { ...imgs, 'a2.png': new Uint8Array([1, 2, 3, 4]) });
  assert.equal(r3.ok, false); assert.match(r3.message, /読めなかった/);
  const r4 = build({ ...site, ページ: [] }, imgs);
  assert.equal(r4.ok, false);
  const r5 = build(site, imgs, { render: undefined });
  assert.equal(r5.ok, false);
  const r6 = build(site, imgs, { render: () => { throw new Error('x'); } });
  assert.equal(r6.ok, false); assert.equal(r6.status, 500);
  const bad = JSON.parse(JSON.stringify(site)); bad.ページ[0].中身.子[0].中身.見出しの段 = 'h9';
  const r7 = build(bad, imgs);
  assert.equal(r7.ok, false); assert.equal(r7.status, 422);
  // 上限(ネット版の数から読む)
  const big = { 'a1.png': new Uint8Array(NET_LIMITS.imagesTotalBytes + 1) };
  const s = newSite('大', { id: 'bigbigbig000', now: NOW }); s.絵 = [REC(1)];
  const r8 = build(s, big);
  assert.equal(r8.ok, false); assert.equal(r8.status, 413);
});

test('8 SHA-256 は node の crypto と同じ(空・短い・64 バイト前後・日本語・長い)', () => {
  for (const t of ['', 'a', 'abc', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(63), 'x'.repeat(64), 'x'.repeat(65), '日本語の長い字'.repeat(300), 'body{color:red}\n'.repeat(5000)]) {
    assert.equal(sha256Base64(t), crypto.createHash('sha256').update(t, 'utf8').digest('base64'), t.slice(0, 10));
  }
});

test('9 芯は危ない物を使わない・render.mjs と export-core.mjs には書き足していない', () => {
  const src = fs.readFileSync(SRC, 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  for (const w of ['innerHTML', 'DOMParser', 'eval(', 'new Function', 'Function(', 'Buffer', 'node:', 'require(', 'fetch(', 'XMLHttpRequest', 'document.', 'window.', 'crypto']) {
    assert.equal(src.includes(w), false, `${w} を使っている`);
  }
});

test('10 外すと落ちる: 書き写しを壊して、試験が落ちる事を見る', async () => {
  const src = fs.readFileSync(SRC, 'utf8');
  const core = (n) => pathToFileURL(path.join(ROOT, 'public', 'core', n)).href;
  const make = async (tag, from, to) => {
    assert.equal(src.includes(from), true, `写しの元の字が見つからない: ${tag}`);
    const f = path.join(TMP, `save-view-${tag}.mjs`);
    const fixed = src.replace(/from '\.\/([a-z-]+\.mjs)'/g, (_, n) => `from '${core(n)}'`).replace(from, to);
    fs.writeFileSync(f, fixed);
    return import(pathToFileURL(f).href + `?t=${Date.now()}${tag}`);
  };
  const [, site, imgs] = samples()[0];
  const same = await make('same', 'const fail =', 'const fail =');
  const ok = same.buildSaveHtml({ site, images: imgs, render: renderSite, savedAt: NOW });
  assert.equal(ok.ok, true);
  assert.equal(readSaveHtml(ok.html).ok, true);
  // (a) 指紋を CSP に入れない → 指紋の確かめが落ちる
  const a = await make('hash', "style-src 'sha256-${hash}'", "style-src 'unsafe-inline'");
  const ra = a.buildSaveHtml({ site, images: imgs, render: renderSite, savedAt: NOW });
  assert.equal(ra.html.includes("'sha256-"), false, '指紋を外すと、札に指紋が無くなる(=1 の試験が落ちる)');
  // (b) リンクの書きかえを外す → xxx.html が残る
  const b = await make('link', 'body = body.replace(/href="([a-z0-9-]+)', 'body = body.replace(/href="NOMATCH-([a-z0-9-]+)');
  assert.equal(/\bhref="[a-z0-9-]+\.html/.test(b.buildSaveHtml({ site, images: imgs, render: renderSite, savedAt: NOW }).html), true, 'リンクの書きかえを外すと xxx.html が残る');
  // (c) 絵を data URI にしない → 道つきの src が残る・最後の砦が止める
  const c = await make('img', '` src="${dataUri.get(f)}"`', '` src="img/${f}"`');
  const rc = c.buildSaveHtml({ site, images: imgs, render: renderSite, savedAt: NOW });
  assert.equal(rc.ok, false, '絵の data URI を外すと、最後の砦が止める');
  // (d) 最後の砦と、script を入れる事故: 文字に入れた <script> が壊した形で出ると、砦が止める事を見る
  const d = await make('gate', "scripts !== 1 ||", 'false ||');
  const evilRender = (s) => { const o = renderSite(s); o.files['index.html'] = o.files['index.html'].replace('<div class="site">', '<script>alert(1)</script><div class="site">'); return o; };
  assert.equal(buildSaveHtml({ site, images: imgs, render: evilRender, savedAt: NOW }).ok, false, '本物は、script が混ざったら止める');
  assert.equal(d.buildSaveHtml({ site, images: imgs, render: evilRender, savedAt: NOW }).ok, true, '最後の砦を外すと、script が入った HTML が出てしまう(=本物は断る)');
  // (e) 撮影情報を外さない → 絵に残る
  const e = await make('strip', 'clean[f] = r.data;', 'clean[f] = images[f];');
  const re = e.buildSaveHtml({ site, images: imgs, render: renderSite, savedAt: NOW });
  assert.equal(Buffer.from(readSaveHtml(re.html).images['a3.png']).includes(Buffer.from('TRAILING-SECRET')), false, '(読む側が外すので、書いた側の HTML の中を見る)');
  assert.equal(re.html.includes(Buffer.from(imgs['a3.png']).toString('base64')), true, '外さないと、撮影情報つきの絵がそのまま入る(=3 の試験が落ちる)');
});

test('11 N13c-2: 最後の砦は、大文字の <SCRIPT・src の引用符なし/一重引用符・data: 以外を止める。正しい出力と data: は通す', () => {
  const [, site, imgs] = samples()[0];
  const run = (inject) => buildSaveHtml({ site, images: imgs, savedAt: NOW, render: (s) => { const o = renderSite(s); o.files['index.html'] = o.files['index.html'].replace('<div class="site">', inject + '<div class="site">'); return o; } });
  assert.equal(run('').ok, true, '正しい出力は通る');
  assert.equal(run('<p>src=x の話</p>').ok, true, '文字の中の src= は止めない(タグではない)');
  assert.equal(run('<img src="data:image/png;base64,AAAA">').ok, true, 'data: の src は通る');
  for (const bad of ['<SCRIPT>1</SCRIPT>', '<ScRiPt src=x></ScRiPt>', '<img src=x>', "<img src='x.png'>", '<img SRC="x.png">', '<img src = x>', '<img src="http://a/b.png">', "<img src='http://a/b.png'>"]) {
    const r = run(bad);
    assert.equal(r.ok, false, `止めるはず: ${bad}`);
    assert.equal(r.status, 500);
  }
});
