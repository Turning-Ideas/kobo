// N3(ネット版)芯: 書き出しの中身の並び。public/core/export-core.mjs と、それを呼ぶ lib/export.mjs の試験。
//   (1) 芯が node: ・Buffer を使わない(字で数える)
//   (2) 試験の見本 5 つ+テンプレート 5 つ+断る形 9 つで、「直す前の書き出し」と 1 バイトも違わない
//       (フォルダの中身=名前と sha256・戻りの 知らせ/ファイル/ページ数/絵の数・断りの文。指紋 tests/fixtures/core-export-before.json)
//   (3) 芯の planExport の並びが、PC 版の書き出しのフォルダの名前も中身も同じ
//   (4) 読む所を差しかえて(メモリだけで)動く・外すと落ちる
// 動かし方: node --test tests/core-export.test.mjs   書き先は 出力/_tmp/ の下だけ。
// 指紋の作り方(直す前の export.mjs の写し <道> がある時だけ。1 回): CORE_EXPORT_GOLDEN=<道> node tests/core-export.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createStore } from '../lib/store.mjs';
import { exportSite, previewSite, MOTION_FILE, KIT_DIR } from '../lib/export.mjs';
import { stripMeta } from '../lib/strip-meta.mjs';
import { safeJoin } from '../lib/mamori.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { planExport } from '../public/core/export-core.mjs';
import { renderSite, RenderError, withHajime, HAJIME_DEFAULTS } from '../public/shared/render.mjs';
import { newSite } from '../public/shared/model.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `core-export-${process.pid}`);
const GOLDEN = path.join(ROOT, 'tests', 'fixtures', 'core-export-before.json');
fs.mkdirSync(TMP, { recursive: true });
let seq = 0;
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
  if (withMeta) {
    parts.push(chunk('tEXt', Buffer.from('Location\0GPSLatitude 35.68', 'latin1')));
    parts.push(chunk('tIME', Buffer.from([7, 232, 12, 7, 5, 0, 0])));
  }
  parts.push(chunk('IDAT', zlib.deflateSync(Buffer.alloc(14, 0x7F))));
  parts.push(chunk('IEND', Buffer.alloc(0)));
  if (withMeta) parts.push(Buffer.from('TRAILING-SECRET'));
  return Buffer.concat(parts);
}

const T = (id, 字, 段 = 'p', extra = {}) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段 }, ...extra });
const BOX = (id, 子, extra = {}) => ({ id, 種類: 'box', 中身: {}, 子, ...extra });
const REC = (n, extra = {}) => ({ id: `a${n}`, ファイル: `a${n}.png`, 種類: 'image/png', 横: 2, 縦: 2, バイト: 100, 元の名前: `p${n}.png`, 隠す: false, 向き: 1, ...extra });
const IMG = (id, 絵) => ({ id, 種類: 'image', 中身: { 絵, 説明: `絵 ${絵}` } });

// ---- 見本(サイトの形 と 置く絵) ----
function sample(kind) {
  const s = newSite('試験の店', { id: `smpl0000000${kind}`, now: '2026-12-08T00:00:00.000Z' });
  const imgs = {};
  const page2 = (kids) => ({ id: 'p2', ファイル名: 'menu', 名前: 'メニュー', 中身: BOX('e6', kids) });
  if (kind === 1) { // 動き・絵 2 ページ・使わない絵・隠した絵
    s.ページ[0].中身 = BOX('e1', [T('e2', 'いらっしゃいませ', 'h1', { 動き: { 出てくる: '下から' } }), IMG('e3', 'a1'), { id: 'e4', 種類: 'button', 中身: { 字: 'メニュー', リンク: { ページ: 'p2' } } }]);
    s.ページ.push(page2([T('e7', 'メニュー', 'h1'), IMG('e8', 'a1')]));
    s.絵 = [REC(1), REC(2), REC(3, { 隠す: true })];
    for (const n of [1, 2, 3]) imgs[`a${n}.png`] = makePng(true);
  } else if (kind === 2) { // 隠した絵が使われている
    s.ページ[0].中身 = BOX('e1', [T('e2', '隠し', 'h1'), IMG('e3', 'a4'), IMG('e5', 'a1')]);
    s.絵 = [REC(1), REC(4, { 隠す: true })];
    imgs['a1.png'] = makePng(true); imgs['a4.png'] = makePng(true);
  } else if (kind === 3) { // 動きなし・絵なし・1 ページ
    s.ページ[0].中身 = BOX('e1', [T('e2', 'はじめまして', 'h1'), T('e3', '本文です')]);
  } else if (kind === 4) { // 絵のファイルが無い・絵の名簿に無い
    s.ページ[0].中身 = BOX('e1', [IMG('e2', 'a1'), IMG('e3', 'a2')]);
    s.絵 = [REC(1)];
  } else { // 3 ページ・絵が 2 枚(片方は撮影情報なし)
    s.ページ[0].中身 = BOX('e1', [T('e2', 'ひとつめ', 'h1'), IMG('e3', 'a1')]);
    s.ページ.push(page2([T('e7', 'ふたつめ', 'h1'), IMG('e8', 'a2')]));
    s.ページ.push({ id: 'p3', ファイル名: 'about', 名前: '紹介', 中身: BOX('e9', [T('e10', 'みっつめ', 'h1'), IMG('e11', 'a1')]) });
    s.絵 = [REC(1), REC(2)];
    imgs['a1.png'] = makePng(true); imgs['a2.png'] = makePng(false);
  }
  return { site: s, imgs };
}
function template(name) {
  // 指紋は、固定の写しで取る(本物の public/templates/ は AI の大きい直しで変わる。ミスの記録 B-9)
  const dir = path.join(ROOT, 'tests', 'fixtures', 'templates', name);
  const site = JSON.parse(fs.readFileSync(path.join(dir, 'site.json'), 'utf8'));
  const imgs = {};
  for (const a of site.絵 || []) imgs[a.ファイル] = fs.readFileSync(path.join(dir, a.ファイル));
  return { site, imgs };
}

// サイトを置いた 出力 の場所を作る
function place({ site, imgs }) {
  const outDir = path.join(TMP, `o${++seq}`);
  const store = createStore({ outDir });
  const dir = store.siteDir(site.id);
  fs.mkdirSync(path.join(dir, '絵'), { recursive: true });
  fs.writeFileSync(store.siteFile(site.id), JSON.stringify(site, null, 2));
  for (const [f, b] of Object.entries(imgs)) fs.writeFileSync(path.join(dir, '絵', f), b);
  return { outDir, store, id: site.id, dest: path.join(outDir, '書き出し', site.id) };
}

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const walk = (dir) => {
  const out = [];
  const go = (d, rel) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) go(path.join(d, e.name), r); else out.push(r);
    }
  };
  go(dir, '');
  return out;
};
const folderPrint = (dir) => Object.fromEntries(walk(dir).map((r) => [r, sha(fs.readFileSync(path.join(dir, r)))]));
const resultPrint = (r, dest) => JSON.parse(JSON.stringify(r.ok
  ? { ok: true, 出力先: r.出力先, ファイル: r.ファイル, ページ数: r.ページ数, 絵の数: r.絵の数, 知らせ: r.知らせ, 残り: r.残っているファイル, フォルダ: folderPrint(dest) }
  : { ok: false, status: r.status, message: r.message, errors: r.errors, フォルダ: folderPrint(dest) }));

// ---- 断る形(render と部品の置き場を差しかえる) ----
const KITS_TMP = path.join(TMP, 'kits'); fs.mkdirSync(KITS_TMP, { recursive: true });
const kitFile = (n, size) => fs.writeFileSync(path.join(KITS_TMP, `${n}.js`), Buffer.alloc(size, 0x61));
kitFile('big', 8193); kitFile('ok8', 8192); kitFile('k9a', 9000); kitFile('k9b', 9000); kitFile('k9c', 9000);
const baseRender = (over) => () => ({ files: { 'index.html': '<html></html>', 'style.css': 'a{}' }, 動きあり: false, 知らせ: [{ 場所: 'x', 理由: 'y', コード: 'z' }], 使う絵: [], 部品JS: [], ...over });
const kitTag = (n) => `<script src="kits/${n}.js" defer></script>`;
const edge = {
  断り_RenderError: { render: () => { throw new RenderError('形が合いません', [{ 場所: 'a', 理由: 'b', 余分: 1 }]); } },
  断り_ふつうの例外: { render: () => { throw new Error('boom'); } },
  断り_ファイル名: { render: baseRender({ files: { 'Bad.html': 'x' } }) },
  断り_動きの部品が無い: { render: baseRender({ 動きあり: true }), motionFile: path.join(TMP, 'nai.js') },
  断り_部品が8KB超: { render: baseRender({ 部品JS: ['big'] }), kitsDir: KITS_TMP },
  断り_部品の名前: { render: baseRender({ 部品JS: ['Bad_Name'] }), kitsDir: KITS_TMP },
  断り_部品が無い: { render: baseRender({ files: { 'index.html': kitTag('nai') } }), kitsDir: KITS_TMP },
  断り_1ページ24KB超: { render: baseRender({ files: { 'index.html': kitTag('k9a') + kitTag('k9b') + kitTag('k9c') } }), kitsDir: KITS_TMP },
  部品は通る: { render: baseRender({ files: { 'index.html': kitTag('ok8') } }), kitsDir: KITS_TMP },
};

// ---- 全部の形を集める ----
const cases = {};
for (const k of [1, 2, 3, 4, 5]) cases[`見本${k}`] = { build: () => place(sample(k)) };
for (const n of ['cafe', 'shop', 'product', 'profile', 'event']) cases[`テンプレート_${n}`] = { build: () => place(template(n)) };
for (const [n, o] of Object.entries(edge)) cases[n] = { build: () => place(sample(3)), opts: o };

const exportOld = process.env.CORE_EXPORT_GOLDEN ? (await import(pathToFileURL(process.env.CORE_EXPORT_GOLDEN).href)).exportSite : exportSite;
function runCase(c) {
  const p = c.build();
  // 指紋は、決まった元の値で取る(初めの見た目 hajime.mjs は AI の大きい直しで変わる。ミスの記録 B-9)
  const r = withHajime(HAJIME_DEFAULTS, () => exportOld({ store: p.store, backup: null, id: p.id, ...(c.opts || {}) }));
  return { p, r, print: resultPrint(r, p.dest) };
}

if (process.env.CORE_EXPORT_GOLDEN) {
  const g = {};
  for (const [n, c] of Object.entries(cases)) g[n] = runCase(c).print;
  fs.writeFileSync(GOLDEN, JSON.stringify(g, null, 1) + '\n');
  console.log('指紋を書きました', Object.keys(g).length);
  safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 3000 });
  process.exit(0);
}

const golden = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'));

test('N3-1: 芯が node: ・Buffer・require を使わない', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public', 'core', 'export-core.mjs'), 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  assert.ok(!/node:/.test(src));
  assert.ok(!/\bBuffer\b/.test(src));
  assert.ok(!/\brequire\b|process\./.test(src));
});

test('N3-2: 指紋は 見本 5・テンプレート 5・断る形 9 を全部持っている', () => {
  assert.equal(Object.keys(golden).length, 19);
  assert.deepEqual(Object.keys(golden).sort(), Object.keys(cases).sort());
});

for (const [name, c] of Object.entries(cases)) {
  test(`N3-3 ${name}: 直す前の書き出しと 1 バイトも違わない(名前・中身・戻り・断りの文)`, () => {
    assert.deepEqual(runCase(c).print, golden[name]);
  });
}

test('N3-4: 見本 1 の中身(絵の撮影情報が外れている・隠した絵は写らない)', () => {
  const { r, p } = runCase(cases['見本1']);
  assert.deepEqual(r.ファイル, ['img/a1.png', 'index.html', 'menu.html', 'motion.js', 'style.css']);
  const png = fs.readFileSync(path.join(p.dest, 'img', 'a1.png'));
  assert.ok(!png.includes('GPSLatitude') && !png.includes('TRAILING-SECRET'));
});

test('N3-5: 芯の並び = PC 版の書き出しのフォルダ(名前も中身も 1 バイトも違わない。見本 5・テンプレート 5)', () => {
  let n = 0;
  for (const [name, c] of Object.entries(cases)) {
    if (name.startsWith('断り') || name === '部品は通る') continue;
    n++;
    const p = c.build();
    const r = exportSite({ store: p.store, backup: null, id: p.id });
    assert.equal(r.ok, true, name);
    const site = p.store.openSite(p.id).site;
    const imgDir = safeJoin(p.store.siteDir(p.id), '絵');
    const core = planExport({
      site, render: renderSite,
      readMotion: () => fs.readFileSync(MOTION_FILE),
      readKit: (k) => fs.readFileSync(path.join(KIT_DIR, `${k}.js`)),
      readImage: (f) => fs.readFileSync(path.join(imgDir, f)),
      strip: stripMeta,
    });
    assert.equal(core.ok, true, name);
    assert.deepEqual([...core.plan.keys()].sort(), walk(p.dest), name);
    for (const [rel, data] of core.plan) assert.ok(Buffer.from(data).equals(fs.readFileSync(path.join(p.dest, rel))), `${name} ${rel}`);
    assert.equal(core.ページ数, r.ページ数);
    assert.equal(core.絵の数, r.絵の数);
    const own = (l) => l.filter((x) => x.コード !== '残り' && x.コード !== '絵の残り');
    assert.deepEqual(own(core.知らせ), own(r.知らせ));
  }
  assert.equal(n, 10);
});

test('N3-6: 読む所を差しかえて、メモリだけで動く(ファイルを使わない)', () => {
  const { site } = sample(1);
  const png = new Uint8Array(makePng(true));
  const r = planExport({
    site, render: renderSite,
    readMotion: () => new Uint8Array([1, 2, 3]),
    readKit: () => null,
    readImage: (f) => (f === 'a1.png' ? png : null),
    strip: (b) => ({ ok: true, data: b.slice(0, 8) }),
  });
  assert.equal(r.ok, true);
  assert.deepEqual([...r.plan.keys()].sort(), ['img/a1.png', 'index.html', 'menu.html', 'motion.js', 'style.css']);
  assert.equal(r.plan.get('img/a1.png').length, 8); // 外す関数の答えが入る
  assert.deepEqual([...r.plan.get('motion.js')], [1, 2, 3]);
  assert.ok(r.plan.get('index.html') instanceof Uint8Array);
  assert.equal(r.絵の数, 1);
});

test('N3-7: 絵の知らせ(見つからない・読めない・隠した・名簿に無い)の文とコードが今のまま', () => {
  const { site } = sample(2);
  const base = { site, render: renderSite, readMotion: () => new Uint8Array(1), readKit: () => null };
  const a = planExport({ ...base, readImage: () => null, strip: stripMeta });
  assert.equal(a.絵の数, 0);
  assert.ok(a.知らせ.some((n) => n.コード === '隠した絵' && n.場所 === '絵(a4)' && n.理由 === '隠した絵が使われています。写していません(絵を戻してください)'));
  assert.ok(a.知らせ.some((n) => n.コード === '絵なし' && n.場所 === '絵(a1)' && n.理由 === '絵のファイルが見つからないので、写しませんでした'));
  const b = planExport({ ...base, readImage: () => new Uint8Array(3), strip: () => ({ ok: false }) });
  assert.ok(b.知らせ.some((n) => n.コード === '絵なし' && n.理由 === '絵が読めなかったので、写しませんでした'));
  const c = planExport({ site: { ...site, 絵: [] }, render: baseRender({ 使う絵: [{ id: 'a9' }] }), readMotion: () => null, readKit: () => null, readImage: () => new Uint8Array(1), strip: stripMeta });
  assert.ok(c.知らせ.some((n) => n.理由 === '絵のファイル名が正しくないので、写しませんでした'));
});

test('N3-8: 動き・部品の上限(4KB・8KB・24KB)を芯が決める。読む所が例外でも断る', () => {
  const site = sample(3).site;
  const mk = (o) => planExport({ site, render: baseRender(o.r || {}), readMotion: o.m || (() => new Uint8Array(1)), readKit: o.k || (() => new Uint8Array(1)), readImage: () => null, strip: stripMeta });
  assert.equal(mk({ r: { 動きあり: true }, m: () => new Uint8Array(4096) }).ok, true);
  assert.equal(mk({ r: { 動きあり: true }, m: () => new Uint8Array(4097) }).message, '動きの部品(motion.js)が 4KB を超えています');
  assert.equal(mk({ r: { 動きあり: true }, m: () => { throw new Error('x'); } }).message, '動きの部品(motion.js)が読めませんでした');
  assert.equal(mk({ r: { 部品JS: ['a'] }, k: () => new Uint8Array(8192) }).ok, true);
  assert.equal(mk({ r: { 部品JS: ['a'] }, k: () => new Uint8Array(8193) }).status, 500);
  const three = { files: { 'index.html': kitTag('a') + kitTag('b') + kitTag('c') } };
  assert.equal(mk({ r: three, k: () => new Uint8Array(8192) }).ok, true); // 24576 ちょうど
  const four = { files: { 'index.html': kitTag('a') + kitTag('b') + kitTag('c') + kitTag('d') } };
  assert.match(mk({ r: four, k: () => new Uint8Array(8192) }).message, /24KB/);
  assert.match(mk({ r: { 部品JS: ['A_b'] } }).message, /名前が正しくない/);
  assert.match(mk({ r: { 部品JS: ['a'] }, k: () => { throw new Error('x'); } }).message, /見つからない/);
});

test('N3-9: okPath(置き先に収まらない道)で断る', () => {
  const site = sample(3).site;
  const r = planExport({ site, render: renderSite, readMotion: () => null, readKit: () => null, readImage: () => null, strip: stripMeta, okPath: (rel) => rel !== 'style.css' });
  assert.equal(r.ok, false);
  assert.equal(r.status, 400);
  assert.equal(r.message, 'ファイルの名前が正しくないので、書き出しません');
});

test('N3-10: 下見(previewSite)も、書き出しと同じ中身', () => {
  const p = place(sample(5));
  const a = exportSite({ store: p.store, backup: null, id: p.id });
  const b = previewSite({ store: p.store, id: p.id });
  assert.equal(b.ok, true);
  assert.deepEqual(folderPrint(path.join(p.outDir, '下見', p.id)), folderPrint(p.dest));
  assert.deepEqual(a.ファイル, b.ファイル);
});

test('N3-11: 外すと落ちる(撮影情報を外す関数を素通しにすると、撮影情報が残る)', () => {
  const { site, imgs } = sample(1);
  const run = (strip) => planExport({ site, render: renderSite, readMotion: () => new Uint8Array(1), readKit: () => null, readImage: (f) => imgs[f] || null, strip });
  const good = run(stripMeta).plan.get('img/a1.png');
  const bad = run((b) => ({ ok: true, data: b })).plan.get('img/a1.png');
  assert.ok(!Buffer.from(good).includes('TRAILING-SECRET'));
  assert.ok(Buffer.from(bad).includes('TRAILING-SECRET')); // 素通しだと残る = この試験は見分けられる
});
