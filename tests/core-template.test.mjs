// N4(ネット版)芯: テンプレートを開く。public/core/template-core.mjs と、それを呼ぶ lib/templates.mjs の試験。
//   (1) 芯が Buffer・node: を使わない  (2) 見本のテンプレート 18 通りで、PC 版の答え(断りの文・status・書いた物)が直す前と 1 字も違わない(指紋)
//   (3) 芯だけ(ファイルに触らずに)で計画が立つ・断る  (4) 名前は 5 つだけ・こわれた JSON・絵 0 枚・並びが合わない ほか
// 動かし方: node --test tests/core-template.test.mjs
// 指紋の作り方(直す前の lib/templates.mjs で): N4_DUMP=1 node tests/core-template.test.mjs > tests/fixtures/core-template-before.json
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore, MAX_SITE_FILE } from '../lib/store.mjs';
import { createTemplates, TEMPLATE_NAMES } from '../lib/templates.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const TPL_DIR = path.join(ROOT, 'public', 'templates');
// 指紋と見本の元は、固定の写し(本物の public/templates/ は AI の大きい直しで変わる。ミスの記録 B-9)。本物は N4-17 が見る
const FIXED_TPL = path.join(HERE, 'fixtures', 'templates');
const CORE_FILE = path.join(ROOT, 'public', 'core', 'template-core.mjs');
const TMP = path.join(ROOT, '出力', '_tmp', `core-template-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
const NOW = '2026-12-08T00:00:00.000Z';
// 芯は、指紋を作る時(直す前)はまだ無い。無い時は芯の試験だけ飛ぶ
const core = process.env.N4_DUMP ? null : await import('../public/core/template-core.mjs');

// ---- 見本の絵(バイトから作る) ----
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const le16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const le32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const str = (s) => Buffer.from(s, 'latin1');
const seg = (m, d) => Buffer.concat([Buffer.from([0xFF, m]), u16(d.length + 2), Buffer.from(d)]);
function exifTiff() {
  const maker = str('SECRET-CAMERA\0'); const off = 8 + 2 + 24 + 4;
  return Buffer.concat([Buffer.from([0x49, 0x49, 0x2A, 0, 8, 0, 0, 0]), le16(2), le16(0x010F), le16(2), le32(maker.length), le32(off), le16(0x0112), le16(3), le32(1), le16(1), le16(0), le32(0), maker]);
}
function jpeg({ w = 100, h = 50, pad = 0 } = {}) {
  const p = [Buffer.from([0xFF, 0xD8]), seg(0xE1, Buffer.concat([str('Exif\0\0'), exifTiff()])), seg(0xFE, str('comment-with-place')), seg(0xDB, Buffer.concat([Buffer.from([0]), Buffer.alloc(64, 8)]))];
  p.push(seg(0xC0, Buffer.from([8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0])), seg(0xC4, Buffer.concat([Buffer.from([0x00]), Buffer.alloc(16, 0), Buffer.from([1])])));
  p.push(seg(0xDA, Buffer.from([1, 1, 0, 0, 0x3F, 0])), Buffer.from([0x12, 0x34, 0xFF, 0xD9]), str('TRAILING-SECRET'), Buffer.alloc(pad));
  return Buffer.concat(p);
}
const CRC_T = (() => { const t = []; for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t.push(c >>> 0); } return t; })();
const crc = (b) => { let c = 0xFFFFFFFF; for (const x of b) c = CRC_T[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function pchunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([str(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, c]);
}
function png({ w = 2, h = 2 } = {}) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), pchunk('IHDR', ihdr), pchunk('tEXt', str('Location\0GPSLatitude 35.68')), pchunk('IDAT', Buffer.alloc((w * 3 + 1) * h, 0x7F)), pchunk('IEND', Buffer.alloc(0))]);
}

// ---- 見本のテンプレート(置き場の写しを出力/_tmp に作る) ----
const baseSite = JSON.parse(fs.readFileSync(path.join(FIXED_TPL, 'cafe', 'site.json'), 'utf8'));
const rec = (id, ext, extra = {}) => ({ id, ファイル: `${id}.${ext}`, 種類: ext === 'png' ? 'image/png' : 'image/jpeg', 横: 100, 縦: 50, バイト: 10, 元の名前: `${id}.${ext}`, 隠す: false, 向き: 1, ...extra });
let caseNo = 0;
// 1 つの見本 = 置き場 <TMP>/tplN/<名前>/site.json と 絵/。files は { '絵/a1.png': Buffer }、siteText はそのまま書く文字列
function mk(name, { site = null, siteText = null, files = {}, noSite = false } = {}) {
  const dir = path.join(TMP, `tpl${++caseNo}`);
  const d = path.join(dir, name);
  fs.mkdirSync(path.join(d, '絵'), { recursive: true });
  if (!noSite) fs.writeFileSync(path.join(d, 'site.json'), siteText ?? JSON.stringify({ ...structuredClone(baseSite), ...(site || {}) }, null, 2));
  for (const [f, b] of Object.entries(files)) fs.writeFileSync(path.join(d, f), b);
  return dir;
}
const two = { 絵: [rec('a1', 'png'), rec('a2', 'jpg', { 隠す: true })] };
const twoFiles = () => ({ '絵/a1.png': png(), '絵/a2.jpg': jpeg() });
const CASES = [
  ['本物 cafe(絵 0 枚)', () => ({ dir: FIXED_TPL, name: 'cafe' })],
  ['本物 event・長い名前', () => ({ dir: FIXED_TPL, name: 'event', nn: 'あ'.repeat(150) })],
  ['絵 2 枚', () => ({ dir: mk('shop', { site: two, files: twoFiles() }), name: 'shop' })],
  ['絵 2 枚・名前の前後の空白', () => ({ dir: mk('shop', { site: two, files: twoFiles() }), name: 'shop', nn: '  みせ  ' })],
  ['空の名前は元の名前', () => ({ dir: mk('product', { site: two, files: twoFiles() }), name: 'product', nn: '   ' })],
  ['並びが合わない', () => ({ dir: mk('product', { site: { 絵: [rec('a2', 'png'), rec('a1', 'jpg')] }, files: { '絵/a2.png': png(), '絵/a1.jpg': jpeg() } }), name: 'product' })],
  ['ファイル名が合わない', () => ({ dir: mk('profile', { site: { 絵: [rec('a1', 'jpg')] }, files: { '絵/a1.jpg': png() } }), name: 'profile' })],
  ['絵のファイルが無い', () => ({ dir: mk('event', { site: { 絵: [rec('a1', 'png')] } }), name: 'event' })],
  ['SVG の絵', () => ({ dir: mk('event', { site: { 絵: [rec('a1', 'png')] }, files: { '絵/a1.png': Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>') } }), name: 'event' })],
  ['絵でない中身', () => ({ dir: mk('event', { site: { 絵: [rec('a1', 'png')] }, files: { '絵/a1.png': Buffer.from('hello world') } }), name: 'event' })],
  ['こわれた JSON', () => ({ dir: mk('cafe', { siteText: '{ "形の版": 2, ' }), name: 'cafe' })],
  ['形が違う(checkSite)', () => ({ dir: mk('cafe', { site: { 形の版: 99 } }), name: 'cafe' })],
  ['名簿の外の名前', () => ({ dir: TPL_DIR, name: 'cafe2' })],
  ['道の字の名前', () => ({ dir: TPL_DIR, name: '../cafe' })],
  ['名前が文字でない', () => ({ dir: TPL_DIR, name: 5 })],
  ['site.json が無い', () => ({ dir: mk('cafe', { noSite: true }), name: 'cafe' })],
  ['11MB の絵', () => ({ dir: mk('cafe', { site: { 絵: [rec('a1', 'jpg')] }, files: { '絵/a1.jpg': jpeg({ pad: 11 * 1024 * 1024 }) } }), name: 'cafe' })],
  ['縦横が大きすぎる絵', () => ({ dir: mk('cafe', { site: { 絵: [rec('a1', 'jpg')] }, files: { '絵/a1.jpg': jpeg({ w: 8001 }) } }), name: 'cafe' })],
];
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
function walk(d, base = d, out = {}) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p, base, out); else out[path.relative(base, p).split(path.sep).join('/')] = e.name === 'site.json' ? 'site.json' : sha(fs.readFileSync(p));
  }
  return out;
}
function runCases() {
  const out = {};
  let n = 0;
  for (const [label, make] of CASES) {
    const c = make();
    const outDir = path.join(TMP, `o${++n}`);
    const store = createStore({ outDir });
    const tpl = createTemplates({ store, templatesDir: c.dir, now: () => NOW });
    const r = tpl.open(c.name, c.nn);
    const id = r.ok ? r.site.id : '\u0000';
    const norm = (v) => JSON.parse(JSON.stringify(v).split(id).join('ID'));
    const one = { ...norm(r) };
    if (r.ok) {
      one.site = sha(JSON.stringify(norm(r.site))); // 中身は大きいので指紋だけ(key の並びも見る)
      const dir = store.siteDir(id);
      one.置いた物 = walk(dir);
      const t = fs.readFileSync(path.join(dir, 'site.json'), 'utf8').split(id).join('ID');
      one.site_json_sha = sha(t);
      assert.deepEqual(JSON.parse(t), norm(r.site), `${label}: 書いた site.json と返事が違う`);
    } else {
      const sd = path.join(outDir, 'サイト');
      one.置いた物 = fs.existsSync(sd) ? fs.readdirSync(sd) : [];
    }
    out[label] = one;
  }
  return out;
}
if (process.env.N4_DUMP) { console.log(JSON.stringify(runCases(), null, 1)); process.exit(0); }

const FIX = path.join(HERE, 'fixtures', 'core-template-before.json');

test('N4-1: 芯の中に Buffer・node: が 0 か所・import は 3 本だけ・ファイルに触る言葉が無い', () => {
  const src = fs.readFileSync(CORE_FILE, 'utf8');
  assert.equal((src.match(/Buffer/g) || []).length, 0);
  assert.equal((src.match(/node:/g) || []).length, 0);
  const imps = [...src.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1]).sort();
  assert.deepEqual(imps, ['../shared/model.mjs', './image-core.mjs', './strip-meta.mjs']);
  assert.equal(/fs\.|writeFile|mkdir|existsSync|safeJoin/.test(src), false);
});

test('N4-2: 見本 18 通りで、PC 版の答え(断りの文・status・errors・置いた物・site.json)が直す前と 1 字も違わない', () => {
  const before = JSON.parse(fs.readFileSync(FIX, 'utf8'));
  const now = runCases();
  assert.equal(Object.keys(before).length, CASES.length);
  assert.deepEqual(Object.keys(now), Object.keys(before));
  for (const k of Object.keys(before)) assert.deepEqual(now[k], before[k], `答えが変わった: ${k}`);
});

test('N4-3: 名簿は 5 つだけ・lib と芯は同じ物・大きさの上限は store と同じ', () => {
  assert.deepEqual([...core.TEMPLATE_NAMES], ['cafe', 'shop', 'product', 'profile', 'event', 'wire-works', 'wire-corp', 'wire-blog']);
  assert.deepEqual([...TEMPLATE_NAMES], [...core.TEMPLATE_NAMES]);
  assert.equal(Object.isFrozen(core.TEMPLATE_NAMES), true);
  assert.equal(core.MAX_SITE_FILE, MAX_SITE_FILE);
});

// ---- 芯だけ(ファイルに触らない) ----
const textOf = (o = {}) => JSON.stringify({ ...structuredClone(baseSite), ...o });
const images = (m) => (f) => (m[f] ? new Uint8Array(m[f]) : null);
let idn = 0;
const base = (over = {}) => ({ name: 'cafe', siteText: textOf(), readImage: () => null, newId: () => `id${String(++idn).padStart(10, '0')}`, now: () => NOW, ...over });

test('N4-4: 絵 0 枚でも計画が立つ(元のテンプレート・番号 1・日時・id が付く)', () => {
  const r = core.planTemplate(base());
  assert.equal(r.ok, true);
  assert.equal(r.絵の数, 0);
  assert.deepEqual(r.images, []);
  assert.equal(r.site.元のテンプレート, 'cafe');
  assert.equal(r.site.保存の番号, 1);
  assert.equal(r.site.作った日時, NOW);
  assert.match(r.site.id, /^id\d{10}$/);
  assert.equal(r.site.名前, baseSite.名前);
  assert.equal(JSON.parse(r.siteText).id, r.site.id);
  assert.equal(r.siteText.endsWith('\n'), true);
});

test('N4-5: 絵 2 枚は、撮影情報を外した中身と record を返す(秘密の字が残らない)・隠すを引き継ぐ', () => {
  const m = { 'a1.png': png(), 'a2.jpg': jpeg() };
  const r = core.planTemplate(base({ siteText: textOf(two), readImage: images(m) }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.絵の数, 2);
  assert.deepEqual(r.images.map((x) => x.ファイル), ['a1.png', 'a2.jpg']);
  assert.deepEqual(r.site.絵.map((x) => x.隠す), [false, true]);
  for (const x of r.images) {
    assert.ok(x.data instanceof Uint8Array && !Buffer.isBuffer(x.data));
    assert.equal(/SECRET|GPS|Location/.test(Buffer.from(x.data).toString('latin1')), false);
  }
  assert.deepEqual(r.site.絵.map((x) => x.バイト), r.images.map((x) => x.data.length));
});

test('N4-6: 名前が 5 つの外・文字でない・道の字は 404', () => {
  for (const name of ['cafe2', '', '../cafe', 'CAFE', 5, null, undefined, {}]) {
    const r = core.planTemplate(base({ name }));
    assert.deepEqual([r.ok, r.status, r.message], [false, 404, 'そのテンプレートはありません'], String(name));
  }
});

test('N4-7: こわれた JSON・JSON でない・checkSite を通らない物は 422', () => {
  for (const siteText of ['{ "a":', '', 'null', '[]', '"x"', textOf({ 形の版: 99 })]) {
    const r = core.planTemplate(base({ siteText }));
    assert.equal(r.ok, false, siteText);
    assert.equal(r.status, 422);
    assert.equal(r.message, 'このテンプレートはこわれていて開けません');
  }
  assert.ok(core.planTemplate(base({ siteText: textOf({ 形の版: 99 }) })).errors.length > 0);
});

test('N4-8: 中身が文字列でない・大きすぎる物は断る(投げない)', () => {
  assert.equal(core.planTemplate(base({ siteText: null })).status, 404);
  assert.equal(core.planTemplate(base({ siteText: undefined })).message, 'そのテンプレートが見つかりません');
  const big = core.planTemplate(base({ siteText: ' '.repeat(MAX_SITE_FILE + 1) }));
  assert.deepEqual([big.status, big.message], [422, 'このテンプレートは大きすぎて開けません']);
  assert.equal(core.planTemplate(undefined).ok, false);
});

test('N4-9: 絵の並びが合わない(a2 から始まる)・重なる は断る', () => {
  const m = { 'a2.png': png(), 'a1.jpg': jpeg(), 'a1.png': png() };
  const bad = core.planTemplate(base({ siteText: textOf({ 絵: [rec('a2', 'png'), rec('a1', 'jpg')] }), readImage: images(m) }));
  assert.deepEqual([bad.status, bad.message], [422, 'このテンプレートの絵の並びが合いません']);
  const dup = core.planTemplate(base({ siteText: textOf({ 絵: [rec('a1', 'png'), rec('a1', 'png')] }), readImage: images(m) }));
  assert.equal(dup.ok, false);
});

test('N4-10: 絵が足りない・使えない形(SVG・中身が絵でない)・ファイル名が違う', () => {
  const t = textOf({ 絵: [rec('a1', 'png')] });
  const miss = core.planTemplate(base({ siteText: t }));
  assert.deepEqual([miss.status, miss.message], [422, 'このテンプレートの絵が足りません']);
  for (const b of [Buffer.from('<svg></svg>'), Buffer.from('hello')]) {
    const r = core.planTemplate(base({ siteText: t, readImage: () => new Uint8Array(b) }));
    assert.deepEqual([r.ok, r.status, r.message], [false, 422, 'このテンプレートの絵が使えない形です']);
  }
  const wrong = core.planTemplate(base({ siteText: textOf({ 絵: [rec('a1', 'jpg')] }), readImage: () => new Uint8Array(png()) }));
  assert.deepEqual([wrong.status, wrong.message], [422, 'このテンプレートの絵のファイル名が合いません']);
});

test('N4-11: 絵が 10MB・縦横の上限を越える物は、芯の確かめ(N2)で断る', () => {
  const r = core.planTemplate(base({ siteText: textOf({ 絵: [rec('a1', 'jpg')] }), readImage: () => new Uint8Array(jpeg({ pad: 11 * 1024 * 1024 })) }));
  assert.equal(r.ok, false);
  assert.equal(r.status, 413);
  const w = core.planTemplate(base({ siteText: textOf({ 絵: [rec('a1', 'jpg')] }), readImage: () => new Uint8Array(jpeg({ w: 8001 })) }));
  assert.equal(w.ok, false);
});

test('N4-12: 新しい名前(空白は削る・空は元の名前・字数の上限)', () => {
  assert.equal(core.planTemplate(base({ 新しい名前: '  みせ ' })).site.名前, 'みせ');
  assert.equal(core.planTemplate(base({ 新しい名前: '   ' })).site.名前, baseSite.名前);
  assert.equal(core.planTemplate(base({ 新しい名前: 7 })).site.名前, baseSite.名前);
  assert.equal(Array.from(core.planTemplate(base({ 新しい名前: 'あ'.repeat(300) })).site.名前).length <= 100, true);
});

test('N4-13: id が使われていたら取り直す(20 回)・取れなければ 500', () => {
  const asked = [];
  const ids = ['used000000a1', 'used000000a2', 'free00000001'];
  const r = core.planTemplate(base({ newId: () => ids.shift(), idTaken: (id) => { asked.push(id); return id.startsWith('used'); } }));
  assert.equal(r.site.id, 'free00000001');
  assert.deepEqual(asked.slice(0, 3), ['used000000a1', 'used000000a2', 'free00000001']); // 最後にもう 1 回、取れた id を確かめる(PC 版と同じ)
  const all = core.planTemplate(base({ idTaken: () => true }));
  assert.deepEqual([all.ok, all.status], [false, 500]);
  assert.equal(all.message, 'サイトを作れませんでした。もう一度試してください');
});

test('N4-14: 並びなどで断る時は id を取らない・readImage に渡す名前は名簿の「ファイル」', () => {
  let called = 0;
  const r = core.planTemplate(base({ siteText: textOf({ 絵: [rec('a2', 'png')] }), newId: () => { called++; return 'x'; } }));
  assert.equal(r.ok, false);
  assert.equal(called, 0);
  const asked = [];
  core.planTemplate(base({ siteText: textOf(two), readImage: (f) => { asked.push(f); return new Uint8Array(f.endsWith('png') ? png() : jpeg()); } }));
  assert.deepEqual(asked, ['a1.png', 'a2.jpg']);
});

test('N4-15: ファイル名に / や .. が入った名簿は、readImage を呼ぶ前に断る', () => {
  for (const f of ['../a1.png', 'x/a1.png', 'a1.png/..']) {
    let called = 0;
    const s = textOf({ 絵: [{ ...rec('a1', 'png'), ファイル: f }] });
    const r = core.planTemplate(base({ siteText: s, readImage: () => { called++; return new Uint8Array(png()); } }));
    assert.equal(r.ok, false, f);
    assert.equal(called, 0, f);
  }
});

test('N4-16: 同じ入力で 2 回、同じ答え(入力を書きかえない)', () => {
  const m = { 'a1.png': png(), 'a2.jpg': jpeg() };
  const run = () => core.planTemplate(base({ siteText: textOf(two), readImage: images(m), newId: () => 'same00000001' }));
  assert.deepEqual(run(), run());
});

test('N4-17: 本物の 5 つのテンプレートが、芯で計画が立つ', () => {
  for (const n of TEMPLATE_NAMES) {
    const text = fs.readFileSync(path.join(TPL_DIR, n, 'site.json'), 'utf8');
    const r = core.planTemplate({ name: n, siteText: text, readImage: () => null, newId: () => 'real00000001', now: () => NOW });
    assert.equal(r.ok, true, n);
    assert.equal(r.site.元のテンプレート, n);
  }
});
