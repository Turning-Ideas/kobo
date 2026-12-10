// 単位 15: 絵の受け取りの検査と、撮影情報を消す。見本の絵は、ここでバイトから作る(人の写真・外の絵は使わない)。
// 動かし方: node --test tests/assets.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { receiveImage, setHidden, visibleBytes, visibleRecords, hiddenRecords, displayName, LIMITS } from '../lib/assets.mjs';
import { stripMeta, detectType } from '../lib/strip-meta.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `assets-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
let seq = 0;
const newDir = () => path.join(TMP, `d${++seq}`, '絵');
const count = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).length : 0);

// ---- 見本を作る道具 ----
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const seg = (marker, data) => Buffer.concat([Buffer.from([0xFF, marker]), u16(data.length + 2), data]);

// 位置(GPS)つきの Exif(小さい端から)。向き・機械の名前・位置の 3 つ
function exifTiff(orientation) {
  const le16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
  const le32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
  const make = Buffer.from('SECRETCAM\0');
  const gpsLat = Buffer.from('35.6812N-GPSLATITUDE\0');
  const entry = (tag, type, cnt, val) => Buffer.concat([le16(tag), le16(type), le32(cnt), val]);
  const ifd0Len = 2 + 3 * 12 + 4;
  const makeOff = 8 + ifd0Len;
  const gpsOff = makeOff + make.length;
  const gpsIfdLen = 2 + 12 + 4;
  const latOff = gpsOff + gpsIfdLen;
  const ifd0 = Buffer.concat([
    le16(3),
    entry(0x010F, 2, make.length, le32(makeOff)),
    entry(0x0112, 3, 1, Buffer.concat([le16(orientation), le16(0)])),
    entry(0x8825, 4, 1, le32(gpsOff)),
    le32(0),
  ]);
  const gps = Buffer.concat([le16(1), entry(0x0002, 2, gpsLat.length, le32(latOff)), le32(0)]);
  return Buffer.concat([Buffer.from([0x49, 0x49, 0x2A, 0, 8, 0, 0, 0]), ifd0, make, gps, gpsLat]);
}
const exifBlock = (o) => Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), exifTiff(o)]);

function makeJpeg({ orientation = 6, w = 640, h = 480, withExif = true } = {}) {
  const parts = [Buffer.from([0xFF, 0xD8])];
  parts.push(seg(0xE0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')));
  if (withExif) parts.push(seg(0xE1, exifBlock(orientation)));
  parts.push(seg(0xE1, Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>GPSLatitude 35</x:xmpmeta>', 'latin1')));
  parts.push(seg(0xED, Buffer.from('Photoshop 3.0\0photographer-name', 'latin1')));
  parts.push(seg(0xFE, Buffer.from('comment-with-place', 'latin1')));
  parts.push(seg(0xE2, Buffer.concat([Buffer.from('ICC_PROFILE\0\x01\x01', 'latin1'), Buffer.from('ICCDATA')])));
  parts.push(seg(0xE2, Buffer.concat([Buffer.from('MPF\0', 'latin1'), Buffer.from('mpfdata')])));
  parts.push(seg(0xDB, Buffer.alloc(65, 1)));
  parts.push(seg(0xC0, Buffer.concat([Buffer.from([8]), u16(h), u16(w), Buffer.from([1, 1, 0x11, 0])])));
  parts.push(seg(0xDA, Buffer.from([1, 1, 0, 0, 63, 0])));
  parts.push(Buffer.from([0x12, 0x34, 0xFF, 0x00, 0x56, 0xFF, 0xD0, 0x78])); // 本体(FF 00 と RST を含む)
  parts.push(Buffer.from([0xFF, 0xD9]));
  parts.push(Buffer.from('TRAILING-SECRET-after-EOI'));
  return Buffer.concat(parts);
}

const CRC_T = (() => { const t = []; for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t.push(c >>> 0); } return t; })();
const crc = (b) => { let c = 0xFFFFFFFF; for (const x of b) c = CRC_T[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const pchunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, c]);
};
function makePng({ w = 2, h = 2, withMeta = true } = {}) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h, 0x7F);
  const parts = [Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), pchunk('IHDR', ihdr)];
  if (withMeta) {
    parts.push(pchunk('eXIf', exifTiff(6)));
    parts.push(pchunk('tEXt', Buffer.from('Location\0GPSLatitude 35.68', 'latin1')));
    parts.push(pchunk('iTXt', Buffer.from('XML:com.adobe.xmp\0\0\0\0\0<x:xmpmeta>GPS</x:xmpmeta>', 'latin1')));
    parts.push(pchunk('zTXt', Buffer.concat([Buffer.from('Comment\0\0', 'latin1'), zlib.deflateSync(Buffer.from('secret place'))])));
    parts.push(pchunk('tIME', Buffer.from([7, 232, 12, 7, 5, 0, 0])));
  }
  parts.push(pchunk('IDAT', zlib.deflateSync(raw)));
  parts.push(pchunk('IEND', Buffer.alloc(0)));
  parts.push(Buffer.from('TRAILING-SECRET'));
  return Buffer.concat(parts);
}

const wchunk = (id, data) => {
  const h = Buffer.alloc(8); h.write(id, 0, 'latin1'); h.writeUInt32LE(data.length, 4);
  return Buffer.concat([h, data, data.length & 1 ? Buffer.alloc(1) : Buffer.alloc(0)]);
};
const riff = (chunks) => {
  const body = Buffer.concat([Buffer.from('WEBP'), ...chunks]);
  const h = Buffer.alloc(8); h.write('RIFF', 0, 'latin1'); h.writeUInt32LE(body.length, 4);
  return Buffer.concat([h, body]);
};
function makeWebp({ w = 100, h = 50, orientation = 6, withMeta = true } = {}) {
  const vp8x = Buffer.alloc(10);
  vp8x[0] = withMeta ? 0x08 | 0x04 | 0x20 : 0;
  vp8x.writeUIntLE(w - 1, 4, 3); vp8x.writeUIntLE(h - 1, 7, 3);
  const vp8l = Buffer.alloc(9); vp8l[0] = 0x2F; vp8l.writeUInt32LE((w - 1) | ((h - 1) << 14), 1);
  const chunks = [wchunk('VP8X', vp8x), wchunk('ICCP', Buffer.from('ICCDATA')), wchunk('VP8L', vp8l)];
  if (withMeta) {
    chunks.push(wchunk('EXIF', exifBlock(orientation)));
    chunks.push(wchunk('XMP ', Buffer.from('<x:xmpmeta>GPSLatitude</x:xmpmeta>')));
  }
  return riff(chunks);
}

function makeGif({ withMeta = true } = {}) {
  const sub = (s) => Buffer.concat([Buffer.from([s.length]), Buffer.from(s, 'latin1'), Buffer.from([0])]);
  const parts = [Buffer.from('GIF89a', 'latin1'), Buffer.from([3, 0, 2, 0, 0x80, 0, 0]), Buffer.alloc(6, 0x55)];
  if (withMeta) {
    parts.push(Buffer.from([0x21, 0xFE]), sub('place: Tokyo-SECRET'));
    parts.push(Buffer.from([0x21, 0xFF, 11]), Buffer.from('XMP DataXMP', 'latin1'), sub('<x:xmpmeta>GPS</x:xmpmeta>'));
  }
  parts.push(Buffer.from([0x21, 0xFF, 11]), Buffer.from('NETSCAPE2.0', 'latin1'), Buffer.from([3, 1, 0, 0, 0]));
  parts.push(Buffer.from([0x2C, 0, 0, 0, 0, 3, 0, 2, 0, 0, 2, 2, 0x44, 1, 0]));
  parts.push(Buffer.from([0x3B]), Buffer.from('TRAILING-SECRET'));
  return Buffer.concat(parts);
}

const has = (buf, s) => buf.includes(Buffer.from(s, 'latin1'));
const FORBIDDEN = ['GPS', 'SECRETCAM', 'Exif', 'eXIf', 'EXIF', 'XMP ', 'xmpmeta', 'TRAILING-SECRET', 'photographer', 'comment-with-place', 'Tokyo', 'secret place', 'Location'];
function assertNoMeta(buf, { allowExifApp1 = false } = {}) {
  for (const f of FORBIDDEN) {
    if (allowExifApp1 && f === 'Exif') continue;
    assert.equal(has(buf, f), false, `${f} が残っている`);
  }
}

// 外した後も絵として開ける形かを、別の目で見る
function jpegSegments(b) {
  assert.equal(b[0], 0xFF); assert.equal(b[1], 0xD8);
  const segs = []; let p = 2;
  for (;;) {
    assert.equal(b[p], 0xFF, `位置 ${p} に印がない`);
    const m = b[p + 1];
    if (m === 0xD9) { assert.equal(p + 2, b.length, 'EOI のあとに余りがある'); return segs; }
    const len = b.readUInt16BE(p + 2);
    assert.ok(p + 2 + len <= b.length);
    segs.push({ m, data: b.subarray(p + 4, p + 2 + len) });
    p += 2 + len;
    if (m === 0xDA) { // 本体を飛ばす
      while (!(b[p] === 0xFF && b[p + 1] !== 0 && !(b[p + 1] >= 0xD0 && b[p + 1] <= 0xD7))) p++;
    }
  }
}
function pngCheck(b) {
  let p = 8; const types = [];
  while (p < b.length) {
    const len = b.readUInt32BE(p);
    assert.equal(crc(b.subarray(p + 4, p + 8 + len)), b.readUInt32BE(p + 8 + len), 'PNG の CRC が合わない');
    types.push(b.toString('latin1', p + 4, p + 8)); p += 12 + len;
  }
  assert.equal(p, b.length); assert.equal(types.at(-1), 'IEND'); return types;
}

// ---------------------------------------------------------------------------
test('U15-1: PNG・JPEG・WebP・GIF を受け取り、名前が <id>.<種類> で保存される', () => {
  const dir = newDir();
  const cases = [[makeJpeg(), 'jpg', 'image/jpeg'], [makePng(), 'png', 'image/png'], [makeWebp(), 'webp', 'image/webp'], [makeGif(), 'gif', 'image/gif']];
  const records = [];
  for (const [buf, ext, type] of cases) {
    const r = receiveImage({ dir, buf, originalName: `photo.${ext}`, records });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.match(r.record.id, /^a\d+$/);
    assert.equal(r.record.ファイル, `${r.record.id}.${ext}`);
    assert.equal(r.record.種類, type);
    assert.ok(fs.existsSync(path.join(dir, r.record.ファイル)));
    assert.equal(fs.statSync(path.join(dir, r.record.ファイル)).size, r.record.バイト);
    records.push(r.record);
  }
  assert.equal(new Set(records.map((x) => x.id)).size, 4);
  assert.equal(count(dir), 4); // 一時ファイルが残らない
  assert.deepEqual([records[0].横, records[0].縦], [640, 480]);
  assert.deepEqual([records[1].横, records[1].縦], [2, 2]);
  assert.deepEqual([records[2].横, records[2].縦], [100, 50]);
  assert.deepEqual([records[3].横, records[3].縦], [3, 2]);
});

test('U15-2: SVG・HTML・にせの絵・10MB 超を断り、何も書かない', () => {
  const dir = newDir();
  const svg = Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  const html = Buffer.from('<!doctype html><html><script>alert(1)</script></html>');
  const fake = Buffer.concat([Buffer.from('<html>'), Buffer.alloc(100)]); // 名前は .png でも中身は HTML
  const big = Buffer.concat([makePng({ withMeta: false }), Buffer.alloc(LIMITS.oneBytes)]);
  const r1 = receiveImage({ dir, buf: svg, originalName: 'a.svg' });
  assert.equal(r1.ok, false); assert.match(r1.message, /SVG は今は使えません/);
  const r1b = receiveImage({ dir, buf: svg, originalName: 'a.png' }); // 名前を偽っても同じ
  assert.equal(r1b.ok, false); assert.match(r1b.message, /SVG/);
  const r2 = receiveImage({ dir, buf: html, originalName: 'a.html' });
  assert.equal(r2.ok, false); assert.equal(r2.message, '絵のファイルだけ入れられます');
  const r3 = receiveImage({ dir, buf: fake, originalName: 'cute.png' });
  assert.equal(r3.ok, false); assert.equal(r3.message, '絵のファイルだけ入れられます');
  const r4 = receiveImage({ dir, buf: big, originalName: 'big.png' });
  assert.equal(r4.ok, false); assert.equal(r4.message, '絵が大きすぎます(10MB まで)');
  for (const r of [r1, r1b, r2, r3, r4]) assert.ok(r.status >= 400);
  assert.equal(count(dir), 0);
  // 空・Buffer でない物
  assert.equal(receiveImage({ dir, buf: Buffer.alloc(0) }).ok, false);
  assert.equal(receiveImage({ dir, buf: 'text' }).ok, false);
  assert.equal(receiveImage({ dir }).ok, false);
});

test('U15-2b: 縦横 8000 点超・置き場の合計 200MB 超を断る', () => {
  const dir = newDir();
  const wide = makePng({ w: 8001, h: 1, withMeta: false }); // 頭に書いてある大きさだけ見る(中身は 1 行ぶん足りなくても、大きさで先に断る)
  const wideOk = stripMeta(wide);
  assert.equal(wideOk.ok, true); // 形としては読める
  const r = receiveImage({ dir, buf: wide });
  assert.equal(r.ok, false); assert.match(r.message, /8000 点まで/);
  const full = [{ id: 'a1', バイト: LIMITS.totalBytes - 10, 隠す: false }];
  const r2 = receiveImage({ dir, buf: makePng(), records: full });
  assert.equal(r2.ok, false); assert.match(r2.message, /200MB/);
  // 隠した絵は数えない
  const r3 = receiveImage({ dir, buf: makePng(), records: [{ id: 'a1', バイト: LIMITS.totalBytes, 隠す: true }] });
  assert.equal(r3.ok, true);
  assert.equal(r3.record.id, 'a2'); // 隠した絵の番号は使い回さない
});

test('U15-3: 元の名前に ../ や <script> があっても、外に書かず、画面の字は無害', () => {
  const dir = newDir();
  const evil = '../../evil<script>alert(1)</script>.png';
  const r = receiveImage({ dir, buf: makePng(), originalName: evil });
  assert.equal(r.ok, true);
  assert.equal(r.record.ファイル, `${r.record.id}.png`);
  assert.deepEqual(fs.readdirSync(dir), [r.record.ファイル]);
  assert.equal(fs.existsSync(path.join(dir, '..', 'evil')), false);
  const shown = displayName(r.record);
  assert.equal(/[<>"]/.test(shown), false);
  assert.equal(shown, displayName({ 元の名前: r.record.元の名前 }));
  const tag = receiveImage({ dir, buf: makePng(), originalName: '<img src=x onerror=alert(1)>.png' });
  assert.equal(tag.ok, true, JSON.stringify(tag));
  assert.equal(displayName(tag.record), '&lt;img src=x onerror=alert(1)&gt;.png');
  // 制御文字・長すぎる名前・Windows の道
  const r2 = receiveImage({ dir, buf: makePng(), originalName: 'C:\\x\\y\u0000\u202E' + 'あ'.repeat(300) });
  assert.equal(r2.ok, true);
  assert.ok(r2.record.元の名前.length <= 100);
  assert.equal(/[\u0000\u202E\\]/.test(r2.record.元の名前), false);
  // 置き場の道が外へ出る指定は書かない
  // 外の場所に前から同じ名前の物があっても誤らないよう、呼ぶ前と後で比べる
  const outside = path.join(ROOT, '..', '..', 'zzz');
  const had = fs.existsSync(outside);
  const bad = receiveImage({ dir: path.join(TMP, 'x', '..', '..', '..', 'zzz'), buf: makePng() });
  assert.equal(bad.ok === true && !had ? fs.existsSync(outside) : false, false);
});

test('U15-4: 位置つき JPEG・PNG・WebP・GIF から撮影情報が外れて保存される(バイトを調べる)', () => {
  const dir = newDir();
  for (const [buf, name] of [[makeJpeg(), 'j.jpg'], [makePng(), 'p.png'], [makeWebp(), 'w.webp'], [makeGif(), 'g.gif']]) {
    assert.equal(has(buf, 'GPS') || has(buf, 'SECRET'), true, '見本に位置が入っていない');
    const r = receiveImage({ dir, buf, originalName: name });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.ok(r.removed > 0);
    assert.equal(r.notice, `撮影情報を外しました(${r.removed} か所)`);
    const saved = fs.readFileSync(path.join(dir, r.record.ファイル));
    assertNoMeta(saved, { allowExifApp1: name.endsWith('.jpg') });
    if (name.endsWith('.jpg')) { // 向きの小さなかたまり以外に、位置の物は 0
      assert.equal(has(saved, 'GPSLatitude'), false);
      assert.equal(has(saved, '35.6812N'), false);
    }
  }
});

test('U15-4b: 外したあとも絵として開ける形(JPEG の印・PNG の CRC・WebP の RIFF の長さ・GIF の終わり)', () => {
  const j = stripMeta(makeJpeg());
  const segs = jpegSegments(j.data);
  assert.deepEqual(segs.map((s) => s.m), [0xE0, 0xE1, 0xE2, 0xDB, 0xC0, 0xDA]); // APP0・向き・ICC・表・SOF・SOS
  assert.equal(segs.some((s) => s.m === 0xED || s.m === 0xFE), false);
  assert.equal(segs.filter((s) => s.m === 0xE2).every((s) => s.data.toString('latin1', 0, 11) === 'ICC_PROFILE'), true);
  assert.ok(has(j.data, 'ICCDATA')); // 色の情報は残る
  assert.ok(has(j.data, '\x12\x34\xFF\x00\x56\xFF\xD0\x78')); // 本体はそのまま

  const p = stripMeta(makePng());
  assert.deepEqual(pngCheck(p.data), ['IHDR', 'IDAT', 'IEND']);
  assert.equal(p.removed, 5);

  const w = stripMeta(makeWebp());
  assert.equal(w.data.readUInt32LE(4) + 8, w.data.length);
  assert.equal(w.data.toString('latin1', 0, 4), 'RIFF');
  assert.equal(w.data[20] & (0x08 | 0x04), 0); // VP8X の EXIF・XMP の印が下りている
  assert.equal(w.data[20] & 0x20, 0x20);       // ICC の印は残る
  assert.ok(has(w.data, 'ICCP'));
  assert.equal(w.removed, 2);

  const g = stripMeta(makeGif());
  assert.equal(g.data.at(-1), 0x3B);
  assert.ok(has(g.data, 'NETSCAPE2.0')); // 動きの印は残る
  assert.equal(g.removed, 2);

  // 外したものをもう一度通しても同じ(外す物が 0)
  for (const x of [j, p, w, g]) { const again = stripMeta(x.data); assert.equal(again.ok, true); assert.equal(again.removed, x === j ? 1 : 0); /* JPEG は向きの小さなかたまりを作り直すので 1 */ assert.ok(again.data.equals(x.data)); }
});

test('U15-5: 向き 6 の JPEG は、外したあとも向き 6 だけ残る(ほかの項目 0)', () => {
  const r = stripMeta(makeJpeg({ orientation: 6 }));
  assert.equal(r.orientation, 6);
  const app1 = jpegSegments(r.data).filter((s) => s.m === 0xE1);
  assert.equal(app1.length, 1);
  const d = app1[0].data;
  assert.equal(d.toString('latin1', 0, 6), 'Exif\0\0');
  const t = d.subarray(6);
  assert.equal(t.readUInt16LE(8), 1);          // 項目は 1 つだけ
  assert.equal(t.readUInt16LE(10), 0x0112);    // 向き
  assert.equal(t.readUInt16LE(18), 6);         // 値 6
  assert.equal(d.length, 32);                  // 位置・日時・機械の名前が入る余地がない
  assert.equal(stripMeta(r.data).orientation, 6); // もう一度読んでも 6
  // 向き 1 や Exif なしの時は、かたまりを作らない
  assert.equal(jpegSegments(stripMeta(makeJpeg({ orientation: 1 })).data).some((s) => s.m === 0xE1), false);
  assert.equal(jpegSegments(stripMeta(makeJpeg({ withExif: false })).data).some((s) => s.m === 0xE1), false);
  // 保存した記録にも向きが残る
  const dir = newDir();
  const rec = receiveImage({ dir, buf: makeJpeg({ orientation: 8 }) });
  assert.equal(rec.record.向き, 8);
});

test('U15-5b: WebP の向きが 1 以外なら、あとで「向きが変わって見えるかもしれません」と出す', () => {
  const dir = newDir();
  const r = receiveImage({ dir, buf: makeWebp({ orientation: 6 }) });
  assert.equal(r.warning, '向きが変わって見えるかもしれません');
  const r2 = receiveImage({ dir, buf: makeWebp({ orientation: 1 }) });
  assert.equal(r2.warning, null);
  const r3 = receiveImage({ dir, buf: makeWebp({ withMeta: false }) });
  assert.equal(r3.warning, null); assert.equal(r3.notice, null);
});

test('U15-6: 隠した絵は一覧から外れ、合計に数えず、ファイルは残る', () => {
  const dir = newDir();
  let records = [];
  for (const b of [makePng(), makePng({ w: 4, h: 4 }), makeGif()]) {
    const r = receiveImage({ dir, buf: b, records });
    records = [...records, r.record];
  }
  const before = visibleBytes(records);
  const filesBefore = count(dir);
  const h = setHidden(records, records[1].id, true);
  assert.equal(h.ok, true);
  assert.equal(visibleRecords(h.records).length, 2);
  assert.equal(hiddenRecords(h.records).length, 1);
  assert.equal(visibleBytes(h.records), before - records[1].バイト);
  assert.equal(count(dir), filesBefore);
  assert.equal(records[1].隠す, false); // 元の一覧は変えない
  const back = setHidden(h.records, records[1].id, false);
  assert.equal(visibleBytes(back.records), before);
  assert.equal(setHidden(records, 'a999', true).ok, false);
});

test('こわれた絵・途中で切れた絵・長さがうその絵は、落ちずに断り、何も書かない', () => {
  const dir = newDir();
  const good = { jpg: makeJpeg(), png: makePng(), webp: makeWebp(), gif: makeGif() };
  const bads = [];
  for (const [k, b] of Object.entries(good)) {
    for (const cut of [4, 12, 20, Math.floor(b.length / 2), b.length - 30]) {
      // 切ると、ちょうど外す物が全部先に出てくる場合もあるので、切った物は「断る」か「開ける形で出す」のどちらか
      bads.push([`${k} 切り ${cut}`, b.subarray(0, cut)]);
    }
  }
  for (const [name, b] of bads) {
    let r;
    assert.doesNotThrow(() => { r = stripMeta(b); }, name);
    if (r.ok) { assert.ok(r.width > 0 && r.height > 0, name); } else assert.equal(typeof r.message, 'string');
  }
  // 頭だけで中身がない物は必ず断る
  for (const k of ['jpg', 'png', 'webp', 'gif']) assert.equal(stripMeta(good[k].subarray(0, 14)).ok, false, k);
  // JPEG は EOI がなければ断る・PNG は IEND がなければ断る・GIF はトレーラがなければ断る
  assert.equal(stripMeta(good.jpg.subarray(0, good.jpg.indexOf(Buffer.from([0xFF, 0xD9])))).ok, false);
  assert.equal(stripMeta(good.png.subarray(0, good.png.length - 15 - 12)).ok, false);
  assert.equal(stripMeta(good.gif.subarray(0, good.gif.indexOf(0x3B, 40))).ok, false);
  // PNG の中身を 1 バイト変えると CRC が合わず断る
  const badCrc = Buffer.from(good.png); badCrc[badCrc.indexOf(Buffer.from('IDAT')) + 6] ^= 0xFF;
  assert.equal(stripMeta(badCrc).ok, false);
  // 長さがうそ: PNG のかたまりの長さが大きい・WebP の RIFF の長さが大きい・かたまりの長さが大きい・JPEG の区間の長さが大きい
  const lie1 = Buffer.from(good.png); lie1.writeUInt32BE(0x7FFFFFFF, 8);
  const lie2 = Buffer.from(good.webp); lie2.writeUInt32LE(lie2.length + 1000, 4);
  const lie3 = Buffer.from(good.webp); lie3.writeUInt32LE(0xFFFFFFF0, 16);
  const lie4 = Buffer.from(good.jpg); lie4.writeUInt16BE(0xFFF0, 4);
  const lie5 = Buffer.from(good.gif); lie5[13 + 6 + 2] = 255;
  for (const b of [lie1, lie2, lie3, lie4]) assert.equal(stripMeta(b).ok, false);
  assert.doesNotThrow(() => stripMeta(lie5));
  // ゴミ・種類を偽った物・ほぼ空
  const junk = Buffer.alloc(300); for (let i = 0; i < junk.length; i++) junk[i] = (i * 37 + 11) & 0xFF;
  for (const b of [junk, Buffer.from([0xFF, 0xD8, 0xFF]), Buffer.from('RIFF\0\0\0\0WEBP'), Buffer.from('GIF89a'), Buffer.from('\x89PNG\r\n\x1a\n', 'latin1')]) {
    assert.doesNotThrow(() => receiveImage({ dir, buf: b }));
    assert.equal(receiveImage({ dir, buf: b }).ok, false);
  }
  assert.equal(count(dir), 0);
});

test('前のミスに戻したら落ちる: 外し忘れの見張り(位置の文字列が 1 つでも残ったら落ちる)', () => {
  // 外す種類を 1 つでも足りなくすると、この見本のどれかが残るため、U15-4 が落ちる。ここでは見本そのものが位置を持つ事を確かめる
  for (const b of [makeJpeg(), makePng(), makeWebp(), makeGif()]) {
    const r = stripMeta(b);
    assert.ok(r.data.length < b.length);
    assert.equal(has(r.data, 'SECRETCAM'), false);
    assert.equal(has(r.data, 'GPS'), false);
  }
  assert.equal(detectType(Buffer.from('<SVG viewBox="0 0 1 1"></SVG>')), 'svg');
  assert.equal(detectType(Buffer.from('<html></html>')), null);
});

// ---- 安全点検 S3: 残す物の一覧だけ残す(独自のかたまりも外れる・絵として壊れていない) ----
const walkPng = (b) => { // かたまりの並びと CRC を全部確かめる。名前の並びを返す
  assert.ok(b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])));
  const names = []; let p = 8;
  while (p < b.length) {
    const len = b.readUInt32BE(p);
    assert.equal(crc(b.subarray(p + 4, p + 8 + len)), b.readUInt32BE(p + 8 + len), 'CRC');
    names.push(b.toString('latin1', p + 4, p + 8)); p += 12 + len;
  }
  assert.equal(p, b.length, '末尾の余りが無い');
  return names;
};
test('S3 PNG: 独自のかたまり(prVT・caBX)は外れ、残す一覧の物と絵は残る(並びと CRC が正しい)', () => {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(2, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 8; ihdr[9] = 2;
  const src = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), pchunk('IHDR', ihdr),
    pchunk('prVT', Buffer.from('PROVENANCE-SECRET')), pchunk('gAMA', Buffer.from([0, 1, 0x86, 0xA0])), pchunk('pHYs', Buffer.alloc(9)),
    pchunk('caBX', Buffer.from('C2PA-SECRET')), pchunk('IDAT', zlib.deflateSync(Buffer.alloc(14, 0x7F))), pchunk('IEND', Buffer.alloc(0)),
  ]);
  const r = stripMeta(src);
  assert.equal(r.ok, true);
  assert.deepEqual(walkPng(r.data), ['IHDR', 'gAMA', 'pHYs', 'IDAT', 'IEND']);
  assert.equal(has(r.data, 'SECRET'), false);
  assert.equal(r.removed, 2);
  assert.deepEqual([r.width, r.height], [2, 2]);
});
test('S3 WebP: 独自のかたまり(C2PA・ABCD)は外れ、ICCP は残り、VP8X の旗と RIFF の長さが合う', () => {
  const vp8x = Buffer.alloc(10); vp8x[0] = 0x08 | 0x04; // 旗は EXIF・XMP だけ(ICC の旗が無いのに ICCP がある=旗を直すはず)
  vp8x.writeUIntLE(99, 4, 3); vp8x.writeUIntLE(49, 7, 3);
  const vp8l = Buffer.alloc(9); vp8l[0] = 0x2F; vp8l.writeUInt32LE(99 | (49 << 14), 1);
  const src = riff([wchunk('VP8X', vp8x), wchunk('ICCP', Buffer.from('ICCDATA')), wchunk('C2PA', Buffer.from('PROVENANCE-SECRET')), wchunk('VP8L', vp8l), wchunk('ABCD', Buffer.from('ORIGIN-SECRET'))]);
  const r = stripMeta(src);
  assert.equal(r.ok, true);
  assert.equal(has(r.data, 'SECRET'), false);
  assert.equal(has(r.data, 'C2PA') || has(r.data, 'ABCD'), false);
  assert.equal(r.data.readUInt32LE(4) + 8, r.data.length, 'RIFF の長さ');
  assert.equal(r.data[20] & 0x0C, 0, 'EXIF・XMP の旗は下りている');
  assert.equal(r.data[20] & 0x20, 0x20, 'ICC の旗は、ICCP を残したので立つ');
  assert.ok(has(r.data, 'ICCP') && has(r.data, 'VP8L'));
  assert.deepEqual([r.width, r.height], [100, 50]);
  assert.equal(r.removed, 2);
});
test('S3 GIF: コメントとほかのアプリのかたまりは外れ、アニメの印(NETSCAPE2.0)と GCE は残る', () => {
  const sub = (s) => Buffer.concat([Buffer.from([s.length]), Buffer.from(s, 'latin1'), Buffer.from([0])]);
  const src = Buffer.concat([
    Buffer.from('GIF89a', 'latin1'), Buffer.from([3, 0, 2, 0, 0x80, 0, 0]), Buffer.alloc(6, 0x55),
    Buffer.from([0x21, 0xFF, 11]), Buffer.from('MYAPPXYZ1.0', 'latin1'), sub('ORIGIN-SECRET'),
    Buffer.from([0x21, 0xFE]), sub('comment-SECRET'),
    Buffer.from([0x21, 0xFF, 11]), Buffer.from('NETSCAPE2.0', 'latin1'), Buffer.from([3, 1, 0, 0, 0]),
    Buffer.from([0x21, 0xF9, 4, 0, 10, 0, 0, 0]),
    Buffer.from([0x2C, 0, 0, 0, 0, 3, 0, 2, 0, 0, 2, 2, 0x44, 1, 0]), Buffer.from([0x3B]),
  ]);
  const r = stripMeta(src);
  assert.equal(r.ok, true);
  assert.equal(has(r.data, 'SECRET') || has(r.data, 'MYAPP'), false);
  assert.ok(has(r.data, 'NETSCAPE2.0'));
  assert.ok(r.data.includes(Buffer.from([0x21, 0xF9, 4, 0, 10, 0, 0, 0])), 'GCE');
  assert.equal(r.data[r.data.length - 1], 0x3B);
  assert.equal(r.removed, 2);
  assert.equal(stripMeta(r.data).ok, true, '外したあとの絵も、もう一度読める');
});
