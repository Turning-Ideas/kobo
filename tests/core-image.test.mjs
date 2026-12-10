// N2(ネット版)芯: 絵の確かめ。public/core/image-core.mjs と、それを呼ぶ lib/assets.mjs の試験。
//   (1) 芯が Buffer・node: を使わない  (2) 見本の全部で、PC 版の絵の受け取りの答え(断りの文・record・書いた中身)が直す前と 1 字も違わない(指紋)
//   (3) 芯に limits を渡すと上限が変わる  (4) exists で名前の重なりを避ける  (5) 芯はファイルに触らない
// 動かし方: node --test tests/core-image.test.mjs
// 指紋の作り方(直す前の lib/assets.mjs の写しが出力/_tmp にある時だけ): N2_OLD=<直す前の assets.mjs の道> node tests/core-image.test.mjs > tests/fixtures/core-image-before.json
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as core from '../public/core/image-core.mjs';
import * as lib from '../lib/assets.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const CORE_FILE = path.join(ROOT, 'public', 'core', 'image-core.mjs');
const TMP = path.join(ROOT, '出力', '_tmp', `core-image-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });

// ---- 見本(バイトから作る。ファイルは書かない) ----
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const le16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const le32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const str = (s) => Buffer.from(s, 'latin1');
const seg = (m, d) => Buffer.concat([Buffer.from([0xFF, m]), u16(d.length + 2), Buffer.from(d)]);
function exifTiff(o) {
  const maker = str('SECRET-CAMERA\0'); const off = 8 + 2 + 24 + 4;
  return Buffer.concat([Buffer.from([0x49, 0x49, 0x2A, 0, 8, 0, 0, 0]), le16(2), le16(0x010F), le16(2), le32(maker.length), le32(off), le16(0x0112), le16(3), le32(1), le16(o), le16(0), le32(0), maker]);
}
function jpeg({ w = 100, h = 50, o = 1, exif = true } = {}) {
  const p = [Buffer.from([0xFF, 0xD8])];
  p.push(seg(0xE0, Buffer.concat([str('JFIF\0'), Buffer.from([1, 1, 0, 0, 1, 0, 1, 0, 0])])));
  if (exif) p.push(seg(0xE1, Buffer.concat([str('Exif\0\0'), exifTiff(o)])));
  p.push(seg(0xFE, str('comment-with-place')), seg(0xDB, Buffer.concat([Buffer.from([0]), Buffer.alloc(64, 8)])));
  p.push(seg(0xC0, Buffer.from([8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0])));
  p.push(seg(0xC4, Buffer.concat([Buffer.from([0x00]), Buffer.alloc(16, 0), Buffer.from([1])])));
  p.push(seg(0xDA, Buffer.from([1, 1, 0, 0, 0x3F, 0])), Buffer.from([0x12, 0x34, 0xFF, 0xD9]), str('TRAILING-SECRET'));
  return Buffer.concat(p);
}
const CRC_T = (() => { const t = []; for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t.push(c >>> 0); } return t; })();
const crc = (b) => { let c = 0xFFFFFFFF; for (const x of b) c = CRC_T[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function pchunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([str(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, c]);
}
function png({ w = 2, h = 2, meta = true } = {}) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const p = [Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), pchunk('IHDR', ihdr)];
  if (meta) p.push(pchunk('eXIf', exifTiff(6)), pchunk('tEXt', str('Location\0GPSLatitude 35.68')), pchunk('tIME', Buffer.from([7, 232, 12, 7, 5, 0, 0])));
  p.push(pchunk('IDAT', Buffer.alloc((w * 3 + 1) * h, 0x7F)), pchunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(p);
}
const wchunk = (id, d) => { const h = Buffer.alloc(8); h.write(id, 0, 'latin1'); h.writeUInt32LE(d.length, 4); return Buffer.concat([h, d, d.length & 1 ? Buffer.alloc(1) : Buffer.alloc(0)]); };
function webp() {
  const l = Buffer.alloc(9); l[0] = 0x2F; l.writeUInt32LE(99 | (49 << 14), 1);
  const body = Buffer.concat([str('WEBP'), wchunk('VP8L', l), wchunk('EXIF', Buffer.concat([str('Exif\0\0'), exifTiff(3)]))]);
  const h = Buffer.alloc(8); h.write('RIFF', 0, 'latin1'); h.writeUInt32LE(body.length, 4);
  return Buffer.concat([h, body]);
}
function gif() {
  const sub = (d) => Buffer.concat([Buffer.from([d.length]), d, Buffer.from([0])]);
  return Buffer.concat([str('GIF89a'), le16(3), le16(2), Buffer.from([0x80, 0, 0]), Buffer.alloc(6, 5), Buffer.from([0x21, 0xFE]), sub(str('comment-SECRET')),
    Buffer.from([0x21, 0xF9, 4, 0, 10, 0, 0, 0]), Buffer.from([0x2C, 0, 0, 0, 0, 3, 0, 2, 0, 0, 2]), sub(Buffer.from([1, 2, 3])), Buffer.from([0x3B]), str('TRAILING-SECRET')]);
}
const rec = (id, ext, bytes, hidden = false) => ({ id, ファイル: `${id}.${ext}`, 種類: ext, 横: 1, 縦: 1, バイト: bytes, 元の名前: 'x', 隠す: hidden, 向き: 1 });

// 事例。existing=その絵の置き場に前からあるファイル名(名前の重なり)・limits=合計の上限の差しかえ
function cases() {
  const c = [];
  const add = (name, buf, extra = {}) => c.push({ name, buf, originalName: 'photo.jpg', records: [], existing: [], ...extra });
  add('jpeg普通', jpeg());
  for (const o of [3, 6, 8]) add(`jpeg向き${o}`, jpeg({ o }));
  add('jpegExifなし', jpeg({ exif: false }));
  add('jpeg縦横8000', jpeg({ w: 8000, h: 8000 }));
  add('jpeg横8001', jpeg({ w: 8001, h: 10 }));
  add('jpeg縦8001', jpeg({ w: 10, h: 8001 }));
  add('png撮影情報あり', png());
  add('png撮影情報なし', png({ meta: false }));
  add('webp', webp());
  add('gif', gif());
  add('空', Buffer.alloc(0));
  add('3バイト', Buffer.from([0xFF, 0xD8, 0xFF]));
  add('svg', str('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"></svg>'));
  add('ただの字', str('hello world'));
  add('こわれたPNG', png().subarray(0, 40));
  add('10MBより大きい', Buffer.concat([jpeg(), Buffer.alloc(10 * 1024 * 1024)]));
  add('10MBちょうど手前', Buffer.concat([jpeg({ exif: false }).subarray(0, -15), Buffer.alloc(10 * 1024 * 1024 - 400)]));
  add('名前にフォルダと制御文字', jpeg(), { originalName: 'C:\\dir\\a/b\\ph\u0001o\u202Eto\u2028.jpg' });
  add('名前が長い', jpeg(), { originalName: 'あ'.repeat(150) + '.jpg' });
  add('名前なし', jpeg(), { originalName: undefined });
  add('名簿に a3 と隠した a7', jpeg(), { records: [rec('a3', 'png', 10), rec('a7', 'jpeg', 10, true), rec('zz', 'png', 10)] });
  add('a1 のファイルが前からある', jpeg(), { existing: ['a1.jpeg', 'a2.jpeg'] });
  add('合計が 200MB を超える', jpeg(), { records: [rec('a1', 'png', 200 * 1024 * 1024 - 10)] });
  add('隠した絵は 200MB に数えない', jpeg(), { records: [rec('a1', 'png', 300 * 1024 * 1024, true)] });
  add('隠した絵も入れて 1GB を超える', jpeg(), { records: [rec('a1', 'png', 1024 * 1024 * 1024 - 10, true)] });
  add('limits の合計を小さくする', jpeg(), { limits: { totalBytes: 100 } });
  add('limits の全部を小さくする', jpeg(), { limits: { allBytes: 100 } });
  return c;
}

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
// 答えの指紋の形: 断り=status・message / 受け取り=record・notice・warning・removed と、書いた(渡した)中身の SHA-256
function shape(r, data) {
  if (!r.ok) return { ok: false, status: r.status, message: r.message };
  return { ok: true, record: r.record, notice: r.notice, warning: r.warning, removed: r.removed, sha: sha(data), bytes: data.length };
}
// PC 版の receiveImage(lib か、直す前の写し)で事例を動かす。ファイルは出力/_tmp の中だけ
function runWith(receive, k, i) {
  const dir = path.join(TMP, `c${i}`, '絵');
  fs.mkdirSync(dir, { recursive: true });
  for (const f of k.existing) fs.writeFileSync(path.join(dir, f), 'x');
  const before = fs.readdirSync(dir).length;
  const r = receive({ dir, buf: k.buf, originalName: k.originalName, records: k.records, ...(k.limits ? { limits: k.limits } : {}) });
  const files = fs.readdirSync(dir).filter((f) => !k.existing.includes(f));
  if (!r.ok) return { ...shape(r), 書いたファイル数: fs.readdirSync(dir).length - before };
  assert.equal(files.length, 1);
  assert.equal(files[0], r.record.ファイル);
  return { ...shape(r, fs.readFileSync(path.join(dir, files[0]))), 書いたファイル数: 1 };
}

if (process.env.N2_OLD) {
  const old = await import(pathToFileURL(process.env.N2_OLD).href);
  const out = {};
  cases().forEach((k, i) => { out[k.name] = runWith(old.receiveImage, k, i); });
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
}

const BEFORE = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'core-image-before.json'), 'utf8'));

test('N2-1: 芯の中に Buffer・node:・import が 0 か所', () => {
  const src = fs.readFileSync(CORE_FILE, 'utf8');
  assert.equal((src.match(/Buffer/g) || []).length, 0);
  assert.equal((src.match(/node:/g) || []).length, 0);
  assert.equal((src.match(/\brequire\s*\(/g) || []).length, 0);
  // strip-meta の芯だけは呼んでよい(同じ public/core の中)。ほかの import は無い
  const imps = [...src.matchAll(/^\s*import\s[^\n]*from\s+'([^']+)'/gm)].map((m) => m[1]);
  assert.deepEqual(imps, ['./strip-meta.mjs']);
});

test('N2-2: 見本の全部で、PC 版の答え(断りの文・status・record・書いた中身)が直す前と 1 字も違わない', () => {
  const all = cases();
  assert.equal(all.length, Object.keys(BEFORE).length, '事例の数が指紋の数と違う');
  all.forEach((k, i) => {
    assert.deepEqual(runWith(lib.receiveImage, k, 1000 + i), BEFORE[k.name], `${k.name}: 直す前と違う`);
  });
});

test('N2-3: 芯の checkImage の答えも、同じ(断りの文・record・中身)で、ファイルに触らない', () => {
  const dirsBefore = fs.readdirSync(TMP).length;
  cases().forEach((k) => {
    const exists = (f) => k.existing.includes(f);
    const r = core.checkImage({ bytes: new Uint8Array(k.buf), originalName: k.originalName, records: k.records, limits: k.limits ? { ...core.LIMITS, ...k.limits } : undefined, exists });
    const b = BEFORE[k.name];
    if (!b.ok) { assert.equal(r.ok, false, k.name); assert.equal(r.status, b.status, k.name); assert.equal(r.message, b.message, k.name); return; }
    assert.equal(r.ok, true, k.name);
    const { 書いたファイル数, ...want } = b;
    assert.deepEqual({ ok: true, record: r.record, notice: r.notice, warning: r.warning, removed: r.removed, sha: sha(r.data), bytes: r.data.length }, want, k.name);
    assert.ok(r.data instanceof Uint8Array && !Buffer.isBuffer(r.data), `${k.name}: data が Uint8Array でない`);
  });
  assert.equal(fs.readdirSync(TMP).length, dirsBefore, '芯がフォルダを作った');
});

test('N2-4: 芯の LIMITS と lib の LIMITS は同じ物で、数は今までどおり', () => {
  assert.equal(lib.LIMITS, core.LIMITS);
  assert.deepEqual({ ...core.LIMITS }, { oneBytes: 10485760, totalBytes: 209715200, allBytes: 1073741824, maxSide: 8000 });
  assert.ok(Object.isFrozen(core.LIMITS));
});

test('N2-5: limits を差しかえると上限が変わる(1 つ・合計・隠した絵も入れた合計・縦横)', () => {
  const j = new Uint8Array(jpeg());
  const run = (limits, records = []) => core.checkImage({ bytes: j, originalName: 'a.jpg', records, limits: { ...core.LIMITS, ...limits }, exists: () => false });
  assert.equal(run({}).ok, true);
  assert.equal(run({ oneBytes: 10 }).status, 413);
  assert.equal(run({ oneBytes: 10 }).message, '絵が大きすぎます(10MB まで)');
  assert.equal(run({ totalBytes: 10 }).status, 413);
  assert.equal(run({ allBytes: 10 }).status, 413);
  assert.equal(run({ maxSide: 40 }).message, '絵の縦横が大きすぎます(8000 点まで)');
  assert.equal(run({ maxSide: 100 }).ok, true);
  assert.equal(run({ maxSide: 99 }).ok, false);
  // 大きくすると通る
  const big = [rec('a1', 'png', core.LIMITS.totalBytes - 10)];
  assert.equal(run({}, big).ok, false);
  assert.equal(run({ totalBytes: core.LIMITS.totalBytes * 2 }, big).ok, true);
  // limits を省くと既定の数
  assert.equal(core.checkImage({ bytes: j, originalName: '', records: [], exists: () => false }).ok, true);
});

test('N2-6: exists で名前の重なりを避ける・番号は隠した絵の分まで数える', () => {
  const j = new Uint8Array(jpeg());
  const asked = [];
  const r = core.checkImage({ bytes: j, originalName: 'a.jpg', records: [rec('a4', 'png', 1, true)], exists: (f) => { asked.push(f); return /^a[56]\./.test(f); } });
  assert.equal(r.record.id, 'a7');
  assert.equal(asked.length, 3);
  assert.deepEqual(asked.map((f) => f.split('.')[0]), ['a5', 'a6', 'a7']);
  assert.equal(r.record.ファイル, asked[2]);
});

test('N2-7: 入れ物が Uint8Array でない・空は、今までの文で断る。投げない', () => {
  for (const bad of [null, undefined, 'x', 5, {}, new Uint8Array(0)]) {
    const r = core.checkImage({ bytes: bad, originalName: '', records: [], exists: () => false });
    assert.equal(r.ok, false); assert.equal(r.status, 400); assert.equal(r.message, '絵のファイルだけ入れられます');
  }
  assert.doesNotThrow(() => core.checkImage({}));
});

test('N2-8: 元の名前の掃除(フォルダ・制御文字・向きを変える字・100 字)と、撮影情報の知らせ', () => {
  const j = new Uint8Array(jpeg({ o: 6 }));
  const r = core.checkImage({ bytes: j, originalName: 'C:\\x\\y/z\\ph\u0001o\u202Eto\u0085.jpg', records: [], exists: () => false });
  assert.equal(r.record.元の名前, 'photo.jpg');
  assert.equal(r.record.向き, 6);
  assert.match(r.notice, /^撮影情報を外しました\(\d+ か所\)$/);
  assert.equal(r.warning, null);
  assert.equal(core.checkImage({ bytes: j, originalName: 'あ'.repeat(150), records: [], exists: () => false }).record.元の名前.length, 100);
  const w = core.checkImage({ bytes: new Uint8Array(webp()), originalName: '', records: [], exists: () => false });
  assert.equal(w.warning, '向きが変わって見えるかもしれません');
  assert.equal(core.checkImage({ bytes: new Uint8Array(png({ meta: false })), originalName: '', records: [], exists: () => false }).notice, null);
});

test('N2-9: 撮影情報は芯が外した物を返す(秘密の字が data に残らない)', () => {
  for (const b of [jpeg({ o: 6 }), png(), webp(), gif()]) {
    const r = core.checkImage({ bytes: new Uint8Array(b), originalName: '', records: [], exists: () => false });
    const t = Buffer.from(r.data).toString('latin1');
    for (const s of ['SECRET', 'GPSLatitude']) assert.equal(t.includes(s), false, s);
  }
});

test('N2-10: lib の合計の数え方(visibleBytes など)は今までどおり', () => {
  const rs = [rec('a1', 'png', 5), rec('a2', 'png', 7, true)];
  assert.equal(lib.visibleBytes(rs), 5);
  assert.equal(lib.allBytes(rs), 12);
  assert.equal(lib.visibleRecords(rs).length, 1);
  assert.equal(lib.hiddenRecords(rs).length, 1);
  assert.equal(lib.displayName({ 元の名前: '<b>&' }), '&lt;b&gt;&amp;');
  assert.equal(lib.setHidden(rs, 'a2', false).records[1].隠す, false);
});

test('N2-11: lib は Buffer でない入れ物・空を、今までの文で断り、何も書かない', () => {
  const dir = path.join(TMP, 'n11', '絵');
  for (const buf of [null, 'x', new Uint8Array([1, 2]), Buffer.alloc(0)]) {
    const r = lib.receiveImage({ dir, buf, originalName: '', records: [] });
    assert.deepEqual([r.ok, r.status, r.message], [false, 400, '絵のファイルだけ入れられます']);
  }
  assert.equal(fs.existsSync(dir), false);
});

test('N2-12: 断った時は、フォルダも作らない(lib)', () => {
  const dir = path.join(TMP, 'n12', '絵');
  assert.equal(lib.receiveImage({ dir, buf: Buffer.from('<svg>'), records: [] }).status, 415);
  assert.equal(fs.existsSync(dir), false);
});

test('N2-13: lib が書いた中身は、芯が返した中身と同じ・ファイル名は record と同じ', () => {
  const dir = path.join(TMP, 'n13', '絵');
  const b = jpeg({ o: 8 });
  const r = lib.receiveImage({ dir, buf: b, originalName: 'q.jpg', records: [] });
  const c = core.checkImage({ bytes: new Uint8Array(b), originalName: 'q.jpg', records: [], exists: () => false });
  assert.deepEqual(r.record, c.record);
  assert.ok(fs.readFileSync(path.join(dir, r.record.ファイル)).equals(Buffer.from(c.data)));
});

test('N2-14: lib の limits(合計)の差しかえは、今までどおり効く', () => {
  const dir = path.join(TMP, 'n14', '絵');
  const r = lib.receiveImage({ dir, buf: jpeg(), records: [], limits: { totalBytes: 10 } });
  assert.equal(r.status, 413);
  assert.equal(r.message, '絵の置き場がいっぱいです(合計 200MB まで)');
});

test('N2-15: 芯のほかの口(cleanName など)に、絵の置き場のフォルダの道の話は無い', () => {
  const src = fs.readFileSync(CORE_FILE, 'utf8');
  assert.equal(/safeJoin|writeFile|mkdir|existsSync/.test(src), false);
});
