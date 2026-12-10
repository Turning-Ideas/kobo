// N1(ネット版)芯: 撮影情報を外す。public/core/strip-meta.mjs と、それを包む lib/strip-meta.mjs の試験。
//   (1) 芯が Buffer・node: を使わない(字で数える)  (2) 見本の絵の全部で、直す前の出力と 1 バイトも違わない(指紋)
//   (3) 絵が途中で切れた形(全部の長さ)でも、直す前と同じ答え  (4) 芯が Uint8Array だけで動き、lib は今までどおり Buffer を返す
// 動かし方: node --test tests/core-strip-meta.test.mjs   見本は、ここでバイトから作る。ファイルは書かない。
// 指紋の作り方(直す前の物が出力/_tmp にある時だけ): N1_OLD=<直す前の strip-meta.mjs の道> node tests/core-strip-meta.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as core from '../public/core/strip-meta.mjs';
import * as lib from '../lib/strip-meta.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORE_FILE = path.join(HERE, '..', 'public', 'core', 'strip-meta.mjs');

// ---- 見本を作る道具(Buffer で作る。試験の側は Node を使ってよい) ----
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const le16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const le32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const seg = (marker, data) => Buffer.concat([Buffer.from([0xFF, marker]), u16(data.length + 2), Buffer.from(data)]);
const str = (s) => Buffer.from(s, 'latin1');

function exifTiff(orientation, { be = false } = {}) {
  // 向き 1 項目+撮影者名 1 項目(外から見て分かる字)。be=true は MM(ビッグエンディアン)
  if (be) {
    const b = Buffer.alloc(8 + 2 + 12 + 4);
    b.write('MM', 0, 'latin1'); b.writeUInt16BE(42, 2); b.writeUInt32BE(8, 4);
    b.writeUInt16BE(1, 8); b.writeUInt16BE(0x0112, 10); b.writeUInt16BE(3, 12); b.writeUInt32BE(1, 14); b.writeUInt16BE(orientation, 18);
    return b;
  }
  const maker = str('SECRET-CAMERA\0');
  const makerOff = 8 + 2 + 12 * 2 + 4;
  return Buffer.concat([
    Buffer.from([0x49, 0x49, 0x2A, 0, 8, 0, 0, 0]), le16(2),
    le16(0x010F), le16(2), le32(maker.length), le32(makerOff),
    le16(0x0112), le16(3), le32(1), le16(orientation), le16(0),
    le32(0), maker,
  ]);
}
const exifBlock = (o, opt) => Buffer.concat([str('Exif\0\0'), exifTiff(o, opt)]);

function jpeg({ orientation = 1, exif = true, be = false, jfif = true, extra = [], trailer = true, w = 100, h = 50, exifAfterDqt = false } = {}) {
  const parts = [Buffer.from([0xFF, 0xD8])];
  if (jfif) parts.push(seg(0xE0, Buffer.concat([str('JFIF\0'), Buffer.from([1, 1, 0, 0, 1, 0, 1, 0, 0])])));
  if (exif && !exifAfterDqt) parts.push(seg(0xE1, exifBlock(orientation, { be })));
  parts.push(seg(0xE1, str('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>GPSLatitude</x:xmpmeta>')));
  parts.push(seg(0xED, str('Photoshop 3.0\0photographer')));
  parts.push(seg(0xFE, str('comment-with-place')));
  parts.push(seg(0xE2, Buffer.concat([str('ICC_PROFILE\0'), Buffer.from([1, 1]), str('ICCDATA')])));
  parts.push(seg(0xE2, str('MPF\0mpf')));
  parts.push(seg(0xEE, Buffer.concat([str('Adobe'), Buffer.from([0, 100, 0, 0, 0, 0, 1])])));
  parts.push(seg(0xDB, Buffer.concat([Buffer.from([0]), Buffer.alloc(64, 8)])));
  if (exif && exifAfterDqt) parts.push(seg(0xE1, exifBlock(orientation, { be })));
  for (const e of extra) parts.push(e);
  parts.push(seg(0xC0, Buffer.from([8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0])));
  parts.push(seg(0xC4, Buffer.concat([Buffer.from([0x00]), Buffer.alloc(16, 0), Buffer.from([1])])));
  parts.push(seg(0xDD, Buffer.from([0, 4])));
  parts.push(seg(0xDA, Buffer.from([1, 1, 0, 0, 0x3F, 0])));
  parts.push(Buffer.from([0x12, 0x34, 0xFF, 0x00, 0x56, 0xFF, 0xD0, 0x78]));
  parts.push(Buffer.from([0xFF, 0xD9]));
  if (trailer) parts.push(str('TRAILING-SECRET'));
  return Buffer.concat(parts);
}

const CRC_T = (() => { const t = []; for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t.push(c >>> 0); } return t; })();
const crc = (b) => { let c = 0xFFFFFFFF; for (const x of b) c = CRC_T[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function pchunk(type, data, { badCrc = false } = {}) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([str(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE((crc(body) ^ (badCrc ? 1 : 0)) >>> 0);
  return Buffer.concat([len, body, c]);
}
function png({ w = 2, h = 2, meta = true, badCrc = false, withIccp = false } = {}) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const parts = [Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), pchunk('IHDR', ihdr)];
  parts.push(pchunk('gAMA', Buffer.from([0, 1, 0x86, 0xA0])), pchunk('pHYs', Buffer.alloc(9, 1)));
  if (withIccp) parts.push(pchunk('iCCP', str('icc\0\0data')));
  if (meta) {
    parts.push(pchunk('eXIf', exifTiff(6)), pchunk('tEXt', str('Location\0GPSLatitude 35.68')));
    parts.push(pchunk('iTXt', str('XML:com.adobe.xmp\0\0\0\0\0<x:xmpmeta>GPS</x:xmpmeta>')), pchunk('tIME', Buffer.from([7, 232, 12, 7, 5, 0, 0])));
    parts.push(pchunk('caBX', str('provenance-SECRET')), pchunk('prVt', str('private-SECRET')));
  }
  parts.push(pchunk('IDAT', Buffer.alloc((w * 3 + 1) * h, 0x7F), { badCrc }), pchunk('IEND', Buffer.alloc(0)), str('TRAILING-SECRET'));
  return Buffer.concat(parts);
}

const wchunk = (id, data) => {
  const h = Buffer.alloc(8); h.write(id, 0, 'latin1'); h.writeUInt32LE(data.length, 4);
  return Buffer.concat([h, data, data.length & 1 ? Buffer.alloc(1) : Buffer.alloc(0)]);
};
const riff = (chunks) => {
  const body = Buffer.concat([str('WEBP'), ...chunks]);
  const h = Buffer.alloc(8); h.write('RIFF', 0, 'latin1'); h.writeUInt32LE(body.length, 4);
  return Buffer.concat([h, body]);
};
function vp8l(w, h) { const b = Buffer.alloc(9); b[0] = 0x2F; b.writeUInt32LE((w - 1) | ((h - 1) << 14), 1); return b; }
function vp8x(w, h, flags) { const b = Buffer.alloc(10); b[0] = flags; b.writeUIntLE(w - 1, 4, 3); b.writeUIntLE(h - 1, 7, 3); return b; }
function webp(kind) {
  const w = 100, h = 50;
  if (kind === 'lossless') return riff([wchunk('VP8L', vp8l(w, h))]);
  if (kind === 'lossy') { const d = Buffer.alloc(11); d[3] = 0x9D; d[4] = 0x01; d[5] = 0x2A; d.writeUInt16LE(w, 6); d.writeUInt16LE(h, 8); return riff([wchunk('VP8 ', d), wchunk('EXIF', exifBlock(3))]); }
  if (kind === 'meta') return riff([wchunk('VP8X', vp8x(w, h, 0x08 | 0x04 | 0x20)), wchunk('ICCP', str('ICCDATA')), wchunk('VP8L', vp8l(w, h)), wchunk('EXIF', exifBlock(6)), wchunk('XMP ', str('<x:xmpmeta>GPS</x:xmpmeta>')), wchunk('C2PA', str('provenance-SECRET'))]);
  if (kind === 'meta-noexifhead') return riff([wchunk('VP8X', vp8x(w, h, 0x08)), wchunk('VP8L', vp8l(w, h)), wchunk('EXIF', exifTiff(8))]);
  if (kind === 'anim') return riff([wchunk('VP8X', vp8x(w, h, 0x02 | 0x10)), wchunk('ANIM', Buffer.alloc(6)), wchunk('ANMF', Buffer.alloc(16, 1)), wchunk('XMP ', str('xmp'))]);
  if (kind === 'alpha') return riff([wchunk('VP8X', vp8x(w, h, 0x10)), wchunk('ALPH', Buffer.alloc(3, 7)), wchunk('VP8L', vp8l(w, h))]);
  throw new Error(kind);
}

function gif({ meta = true, anim = false, trailer = true } = {}) {
  const sub = (data) => Buffer.concat([Buffer.from([data.length]), data, Buffer.from([0])]);
  const parts = [str('GIF89a'), le16(3), le16(2), Buffer.from([0x80, 0, 0]), Buffer.alloc(6, 5)];
  if (anim) parts.push(Buffer.from([0x21, 0xFF, 11]), str('NETSCAPE2.0'), sub(Buffer.from([1, 0, 0])));
  if (meta) {
    parts.push(Buffer.from([0x21, 0xFE]), sub(str('comment-SECRET')));
    parts.push(Buffer.from([0x21, 0xFF, 11]), str('XMP DataXMP'), sub(str('xmp-SECRET')));
  }
  parts.push(Buffer.from([0x21, 0xF9, 4, 0, 10, 0, 0, 0]));
  parts.push(Buffer.from([0x2C, 0, 0, 0, 0, 3, 0, 2, 0, 0, 2]), sub(Buffer.from([1, 2, 3])));
  if (trailer) parts.push(Buffer.from([0x3B]), str('TRAILING-SECRET'));
  return Buffer.concat(parts);
}

// ---- 見本の全部(名前 → バイト) ----
function samples() {
  const s = {};
  s.jpeg普通 = jpeg();
  for (const o of [2, 3, 5, 6, 7, 8]) s[`jpeg向き${o}`] = jpeg({ orientation: o });
  s.jpeg向き6_MM = jpeg({ orientation: 6, be: true });
  s.jpeg向き6_DQTのあと = jpeg({ orientation: 6, exifAfterDqt: true });
  s.jpeg向き9_ふつうでない = jpeg({ orientation: 9 });
  s.jpegExifなし = jpeg({ exif: false });
  s.jpegJFIFなし = jpeg({ jfif: false, orientation: 6 });
  s.jpegJFXXと知らない = jpeg({ extra: [seg(0xE0, Buffer.concat([str('JFXX\0'), Buffer.from([0x10]), str('thumb-SECRET')])), seg(0xF0, str('x-SECRET')), seg(0xFD, str('y-SECRET')), seg(0x02, str('z-SECRET')), seg(0xC8, str('j-SECRET')), seg(0xE0, str('NOTJFIF')), seg(0xEF, str('a15'))] });
  s.jpegRST入り = jpeg({ extra: [Buffer.from([0xFF, 0x01]), Buffer.from([0xFF, 0xD3])] });
  s.jpeg余り無し = jpeg({ trailer: false });
  s.jpeg大きい = jpeg({ w: 4000, h: 3000, orientation: 8 });
  s.png普通 = png();
  s.png撮影情報なし = png({ meta: false });
  s.pngICC入り = png({ withIccp: true });
  s.png大きい = png({ w: 40, h: 30 });
  for (const k of ['lossless', 'lossy', 'meta', 'meta-noexifhead', 'anim', 'alpha']) s[`webp_${k}`] = webp(k);
  s.gif普通 = gif();
  s.gif撮影情報なし = gif({ meta: false });
  s.gifアニメ = gif({ anim: true });
  s.gif余り無し = gif({ trailer: false });
  // 絵でない・こわれた物
  s.空 = Buffer.alloc(0);
  s.三バイト = Buffer.from([0xFF, 0xD8, 0xFF]);
  s.svg = str('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"></svg>');
  s.SVG大文字 = str('  <SVG viewBox="0 0 1 1">');
  s.ただの字 = str('hello world, this is not an image at all');
  s.日本語の字 = Buffer.from('これは絵ではありません。<svgではない', 'utf8');
  s.svgで日本語 = Buffer.from('あ'.repeat(1500) + '<svg>', 'utf8'); // 4096 バイトの内に入らない
  s.pngCRCこわれ = png({ badCrc: true });
  s.webpの長さうそ = (() => { const b = Buffer.from(webp('lossless')); b.writeUInt32LE(9999, 4); return b; })();
  s.webp最初が変 = riff([wchunk('XMP ', str('x')), wchunk('VP8L', vp8l(10, 10))]);
  s.gifのかたまり変 = Buffer.concat([gif().subarray(0, 19), Buffer.from([0x99])]);
  return s;
}

// ---- 答えの指紋: 形(ok・kind・type・ext・大きさ・外した数・向き)と、データの SHA-256 ----
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
function answer(r) {
  if (!r.ok) return { ok: false, message: r.message };
  const { data, ...rest } = r;
  return { ...rest, bytes: data.length, sha: sha(Buffer.from(data.buffer, data.byteOffset, data.byteLength)) };
}
const finger = (r) => sha(JSON.stringify(answer(r)));
// 切れた形(0 バイトから全部の長さまで)の答えを、全部まとめて 1 つの指紋にする
function truncFinger(strip, buf) {
  const h = crypto.createHash('sha256');
  for (let n = 0; n <= buf.length; n++) h.update(JSON.stringify(answer(strip(buf.subarray(0, n)))) + '\n');
  return h.digest('hex');
}
const TRUNC = ['jpeg向き6', 'jpegJFXXと知らない', 'png普通', 'pngICC入り', 'webp_meta', 'webp_anim', 'webp_lossy', 'gif普通', 'gifアニメ'];

// ---- 指紋の作り方(直す前の物を差して動かした時だけ) ----
if (process.env.N1_OLD) {
  const old = await import(pathToFileURL(process.env.N1_OLD).href);
  const all = samples();
  const one = {}, trunc = {};
  for (const [k, v] of Object.entries(all)) one[k] = finger(old.stripMeta(v));
  for (const k of TRUNC) trunc[k] = truncFinger(old.stripMeta, all[k]);
  const det = {};
  for (const [k, v] of Object.entries(all)) det[k] = String(old.detectType(v));
  console.log(JSON.stringify({ one, trunc, det }, null, 1));
  process.exit(0);
}

// 直す前(ネット版の N1 より前)の lib/strip-meta.mjs が出した答えの指紋(2026-12-08 に作った)
const BEFORE = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'core-strip-meta-before.json'), 'utf8'));

test('N1-1: 芯の中に Buffer・node: が 0 か所(字で数える)', () => {
  const src = fs.readFileSync(CORE_FILE, 'utf8');
  assert.equal((src.match(/Buffer/g) || []).length, 0, 'Buffer が書かれている');
  assert.equal((src.match(/node:/g) || []).length, 0, 'node: が書かれている');
  assert.equal((src.match(/\brequire\s*\(/g) || []).length, 0);
  // 芯の import は 0 本(ほかの部品に頼らない)
  assert.equal((src.match(/^\s*import\s/gm) || []).length, 0, 'import がある');
});

test('N1-2: 見本の絵の全部で、直す前と 1 バイトも違わない(lib の出力の指紋)', () => {
  const all = samples();
  assert.equal(Object.keys(all).length, Object.keys(BEFORE.one).length, '見本の数が指紋の数と違う');
  for (const [k, v] of Object.entries(all)) {
    assert.equal(finger(lib.stripMeta(v)), BEFORE.one[k], `${k}: 出力が直す前と違う`);
    assert.equal(String(lib.detectType(v)), BEFORE.det[k], `${k}: detectType が直す前と違う`);
  }
});

test('N1-3: 切れた形(0 バイトから全部の長さまで)の答えも、直す前と同じ(読めない時の文も同じ)', () => {
  const all = samples();
  for (const k of TRUNC) assert.equal(truncFinger(lib.stripMeta, all[k]), BEFORE.trunc[k], `${k}: 切れた形の答えが直す前と違う`);
});

test('N1-4: 芯は Uint8Array だけで動き、lib の答えと同じ中身を Uint8Array で返す(Buffer に頼らない)', () => {
  const all = samples();
  for (const [k, v] of Object.entries(all)) {
    const plain = new Uint8Array(v); // Buffer でない普通の Uint8Array
    assert.equal(Buffer.isBuffer(plain), false);
    const a = core.stripMeta(plain);
    const b = lib.stripMeta(v);
    assert.equal(a.ok, b.ok, k);
    if (a.ok) {
      assert.equal(Buffer.isBuffer(a.data), false, `${k}: 芯が Buffer を返した`);
      assert.ok(a.data instanceof Uint8Array);
      assert.ok(Buffer.from(a.data).equals(b.data), `${k}: 芯と lib の中身が違う`);
      assert.equal(a.removed, b.removed, k);
    } else assert.equal(a.message, b.message, k);
    assert.equal(core.detectType(plain), lib.detectType(v), k);
  }
});

test('N1-5: lib は今までどおり Buffer を返し・Buffer でない入れ物は断る', () => {
  const r = lib.stripMeta(jpeg({ orientation: 6 }));
  assert.equal(r.ok, true);
  assert.ok(Buffer.isBuffer(r.data), 'data が Buffer でない');
  assert.equal(r.orientation, 6);
  assert.equal(lib.detectType(new Uint8Array(jpeg())), null, 'Buffer でない物は見分けない(今までどおり)');
  const x = lib.stripMeta(new Uint8Array(jpeg()));
  assert.equal(x.ok, false);
  assert.equal(x.message, '絵のファイルだけ入れられます');
  for (const bad of [null, undefined, 'x', 5, {}]) assert.equal(lib.stripMeta(bad).ok, false);
});

test('N1-6: 撮影情報は本当に外れ(秘密の字が残らない)・残す物は残る・もう一度かけても同じ', () => {
  for (const [k, v] of Object.entries(samples())) {
    const r = core.stripMeta(new Uint8Array(v));
    if (!r.ok) continue;
    const text = Buffer.from(r.data).toString('latin1');
    for (const s of ['SECRET', 'GPSLatitude', 'xmpmeta', 'SECRET-CAMERA', 'Exif']) {
      // 向きの小さな APP1(JPEG・向き 1 以外)だけが "Exif" の字を持つ
      if (s === 'Exif' && r.kind === 'jpeg' && r.orientation !== 1) continue;
      assert.equal(text.includes(s), false, `${k}: ${s} が残っている`);
    }
    const again = core.stripMeta(r.data);
    assert.equal(again.ok, true, k);
    assert.ok(Buffer.from(again.data).equals(Buffer.from(r.data)), `${k}: 2 回かけると変わる`);
  }
  // 向きの 1 項目は残る(JPEG)・WebP は向きを知らせるだけで EXIF は外れる
  const j = core.stripMeta(new Uint8Array(jpeg({ orientation: 6 })));
  assert.equal(j.orientation, 6);
  const w = core.stripMeta(new Uint8Array(webp('meta')));
  assert.equal(w.orientation, 6); assert.equal(w.orientationWarning, true);
  assert.deepEqual([...core.PNG_KEEP].sort(), ['IDAT', 'IEND', 'IHDR', 'PLTE', 'acTL', 'bKGD', 'cHRM', 'fcTL', 'fdAT', 'gAMA', 'iCCP', 'pHYs', 'sBIT', 'sRGB', 'tRNS']);
  assert.deepEqual([...core.WEBP_KEEP].sort(), ['ALPH', 'ANIM', 'ANMF', 'ICCP', 'VP8 ', 'VP8L', 'VP8X']);
});
