// 区切り 3 の安全点検の指摘 5: JPEG の撮影情報の外し方を「残す物の一覧だけ残す」に。
//   APP0 は JFIF の字と 0 の 1 バイトで始まる物だけ(JFXX の小さい絵は外す)・APP 以外の知らないかたまり(0xF0〜0xFD など)は外す。
//   絵として壊れない: SOF・DHT・DQT・DRI・SOS・EOI・Adobe の APP14・ICC の APP2 は残る。
// 動かし方: node --test tests/assets-jpeg.test.mjs   見本の絵は、ここでバイトから作る。ファイルは書かない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { stripMeta } from '../lib/strip-meta.mjs';

const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const seg = (marker, data) => Buffer.concat([Buffer.from([0xFF, marker]), u16(data.length + 2), Buffer.from(data)]);
const str = (s) => Buffer.from(s, 'latin1');
const has = (buf, s) => buf.includes(str(s));

// 区切りの並びを、外から読む(別の目)。SOS のあとの本体は飛ばす
function markers(b) {
  assert.equal(b[0], 0xFF); assert.equal(b[1], 0xD8);
  const out = []; let p = 2;
  for (;;) {
    assert.equal(b[p], 0xFF, `位置 ${p} に印がない`);
    const m = b[p + 1];
    if (m === 0xD9) { assert.equal(p + 2, b.length, 'EOI のあとに余りがある'); out.push(m); return out; }
    const len = b.readUInt16BE(p + 2);
    assert.ok(p + 2 + len <= b.length, '区間の長さが合わない');
    out.push(m);
    p += 2 + len;
    if (m === 0xDA) { while (!(b[p] === 0xFF && b[p + 1] !== 0 && !(b[p + 1] >= 0xD0 && b[p + 1] <= 0xD7))) p++; }
  }
}

// 見本: 外すべき物(JFXX・知らないかたまり・APP1 ほか)と、残すべき物(JFIF・Adobe・ICC・DQT・SOF・DHT・DRI・SOS)を両方入れる
function sample({ jfif = true } = {}) {
  const parts = [Buffer.from([0xFF, 0xD8])];
  if (jfif) parts.push(seg(0xE0, Buffer.concat([str('JFIF\0'), Buffer.from([1, 1, 0, 0, 1, 0, 1, 0, 0])])));
  parts.push(seg(0xE0, Buffer.concat([str('JFXX\0'), Buffer.from([0x10]), str('JFXX-SECRET-THUMB')]))); // JFXX の小さい絵
  parts.push(seg(0xE0, str('NOTJFIF-SECRET'))); // JFIF でない APP0
  for (const m of [0xF0, 0xF5, 0xFA, 0xFD]) parts.push(seg(m, str(`UNKNOWN-F${m.toString(16)}-SECRET`))); // APP 以外の知らないかたまり
  parts.push(seg(0x02, str('RESERVED02-SECRET')));
  parts.push(seg(0xC8, str('JPGEXT-SECRET')));
  parts.push(seg(0xE1, str('Exif\0\0GPSLatitude-SECRET')));
  parts.push(seg(0xED, str('APP13-SECRET')));
  parts.push(seg(0xFE, str('comment-SECRET')));
  parts.push(seg(0xEF, str('APP15-SECRET')));
  parts.push(seg(0xEE, Buffer.concat([str('Adobe'), Buffer.from([0, 100, 0, 0, 0, 0, 1])])));
  parts.push(seg(0xE2, Buffer.concat([str('ICC_PROFILE\0'), Buffer.from([1, 1]), str('ICCDATA')])));
  parts.push(seg(0xE2, str('MPF\0-SECRET')));
  parts.push(seg(0xEE, str('NOTADOBE-SECRET')));
  parts.push(seg(0xDB, Buffer.concat([Buffer.from([0]), Buffer.alloc(64, 8)]))); // DQT
  parts.push(seg(0xC0, Buffer.from([8, 0, 50, 0, 100, 1, 1, 0x11, 0]))); // SOF0: 高さ 50・幅 100
  parts.push(seg(0xC4, Buffer.concat([Buffer.from([0x00]), Buffer.alloc(16, 0), Buffer.from([1])]))); // DHT
  parts.push(seg(0xDD, Buffer.from([0, 4]))); // DRI
  parts.push(seg(0xDA, Buffer.from([1, 1, 0, 0, 0x3F, 0])));
  parts.push(Buffer.from([0x12, 0x34, 0xFF, 0x00, 0x56, 0xFF, 0xD0, 0x78])); // 本体
  parts.push(Buffer.from([0xFF, 0xD9]), str('TRAILING-SECRET'));
  return Buffer.concat(parts);
}

test('J1: JPEG は、残す物の一覧だけ残す: JFIF の APP0・Adobe の APP14・ICC の APP2・DQT・SOF・DHT・DRI・SOS・EOI が残り、JFXX・JFIF でない APP0・0xF0〜0xFD などの知らないかたまり・APP1・APP13・コメント・MPF などは外れる', () => {
  const r = stripMeta(sample());
  assert.equal(r.ok, true, r.message);
  assert.equal(r.width, 100); assert.equal(r.height, 50);
  // 残した物の並び(絵として開ける形): SOI の次から、APP0(JFIF)・APP14(Adobe)・APP2(ICC)・DQT・SOF0・DHT・DRI・SOS・EOI
  assert.deepEqual(markers(r.data), [0xE0, 0xEE, 0xE2, 0xDB, 0xC0, 0xC4, 0xDD, 0xDA, 0xD9]);
  for (const s of ['SECRET', 'JFXX', 'NOTJFIF', 'GPS', 'Exif', 'MPF']) assert.equal(has(r.data, s), false, `${s} が残っている`);
  for (const s of ['JFIF\0', 'Adobe', 'ICC_PROFILE\0', 'ICCDATA']) assert.ok(has(r.data, s), `${s} が消えた`);
  assert.ok(r.data.includes(Buffer.from([0x12, 0x34, 0xFF, 0x00, 0x56, 0xFF, 0xD0, 0x78])), '本体はそのまま');
  assert.equal(r.removed, 14, '外した数(JFXX・JFIF でない APP0・F0 F5 FA FD・02・C8・E1・ED・FE・EF・MPF の APP2・Adobe でない APP14)');
  // 外したあとの絵をもう一度かけても同じ(落ち着いた形)
  const again = stripMeta(r.data);
  assert.equal(again.ok, true); assert.ok(again.data.equals(r.data)); assert.equal(again.removed, 0);
});

test('J2: JFIF が無い JPEG でも、APP0 は JFXX 1 つも残らない(JFIF の無い絵は、APP0 なしで通る)', () => {
  const r = stripMeta(sample({ jfif: false }));
  assert.equal(r.ok, true, r.message);
  assert.equal(markers(r.data).includes(0xE0), false);
  assert.equal(has(r.data, 'JFXX'), false);
});

test('J3: 知らないかたまり 0xF0〜0xFD は 1 つずつ全部外れる・絵の組み立ての物 0xC0〜0xCF(C8 以外)・0xDB・0xDD は 1 つも外れない', () => {
  for (let m = 0xF0; m <= 0xFD; m++) {
    const base = sample();
    const bytes = Buffer.concat([base.subarray(0, 2), seg(m, str(`ONLY-F${m.toString(16)}-SECRET`)), base.subarray(2)]);
    const r = stripMeta(bytes);
    assert.equal(r.ok, true, m.toString(16));
    assert.equal(has(r.data, `ONLY-F${m.toString(16)}-SECRET`), false, `0x${m.toString(16)} が残っている`);
    assert.equal(markers(r.data).includes(m), false);
  }
  const r = stripMeta(sample());
  for (const m of [0xDB, 0xC0, 0xC4, 0xDD, 0xDA]) assert.ok(markers(r.data).includes(m), `0x${m.toString(16)} が消えた`);
});
