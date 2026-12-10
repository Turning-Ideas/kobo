// 単位 N5: 無圧縮 ZIP の芯(public/core/zip.mjs)とネット版の数(net-limits.mjs)の試験。
// 動かし方: node --test tests/core-zip.test.mjs
// 「外すと落ちる」の確かめ用に、環境変数 ZIP_MODULE で別の zip.mjs を読める(ふだんは使わない)。
// 書き先は 出力/_tmp/ の下だけ。ブラウザ・通信は使わない。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const zipUrl = process.env.ZIP_MODULE ? pathToFileURL(path.resolve(process.env.ZIP_MODULE)).href : new URL('../public/core/zip.mjs', import.meta.url).href;
const { makeZip, readZip, crc32 } = await import(zipUrl);
const { NET_LIMITS } = await import('../public/core/net-limits.mjs');

const TMP = path.join(ROOT, '出力', '_tmp', `core-zip-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { safeCleanTmp(TMP, { workDir: ROOT }); });

const enc = (s) => new TextEncoder().encode(s);
const E = (名前, データ) => ({ 名前, データ: typeof データ === 'string' ? enc(データ) : データ });
const mk = (e) => { const r = makeZip(e); assert.equal(r.ok, true, r.message); return r.data; };
function same(a, b) {
  assert.equal(a.length, b.length);
  a.forEach((x, i) => { assert.equal(x.名前, b[i].名前); assert.deepEqual(Buffer.from(x.データ), Buffer.from(b[i].データ)); });
}
const rand = (n) => { const u = new Uint8Array(n); let s = 12345; for (let i = 0; i < n; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; u[i] = s >> 16; } return u; };

// ---- 作って読むと同じ中身(10 通り) ----
const CASES = {
  '1 から 0 個': [],
  '2 1 つ(ページ)': [E('index.html', '<!doctype html><p>こんにちは</p>')],
  '3 中身が空': [E('empty.txt', '')],
  '4 日本語の名前': [E('ページ/あいう.html', 'x'), E('絵/写真 1.png', 'y')],
  '5 フォルダの深い名前': [E('a/b/c/d/e.js', 'let a=1')],
  '6 バイナリ(全部の値 0〜255)': [E('img/a1.png', Uint8Array.from({ length: 256 }, (_, i) => i))],
  '7 大きめ(1MB の乱数)': [E('img/big.bin', rand(1024 * 1024))],
  '8 たくさん(300 個)': Array.from({ length: 300 }, (_, i) => E(`p${i}.html`, `page ${i}`)),
  '9 書き出しに近い並び': [E('index.html', '<p>1</p>'), E('style.css', 'a{b:c}'), E('motion.js', '"use strict";'), E('img/a1.png', rand(500))],
  '10 同じ中身の別名': [E('a.txt', 'same'), E('b.txt', 'same')],
};
for (const [name, entries] of Object.entries(CASES)) {
  test(`作って読む ${name}`, () => {
    const r = readZip(mk(entries));
    assert.equal(r.ok, true, r.message);
    same(r.files, entries);
  });
}

test('同じ入れ物は同じバイトになる・無圧縮(大きさ=中身+見出し)', () => {
  const e = [E('a.txt', 'hello')];
  assert.deepEqual(Buffer.from(mk(e)), Buffer.from(mk(e)));
  assert.equal(mk(e).length, 30 + 5 + 5 + 46 + 5 + 22);
});
test('crc32 は既知の値(123456789 → cbf43926)', () => {
  assert.equal(crc32(enc('123456789')), 0xcbf43926);
});
test('作る時も悪い名前・同じ名前・Uint8Array でない物を断る', () => {
  for (const n of ['../x', 'a/../x', '/abs', 'a\\b', 'C:x', 'a\u0001b', '']) assert.equal(makeZip([E(n, 'x')]).ok, false, n);
  assert.equal(makeZip([E('a', 'x'), E('a', 'y')]).ok, false);
  assert.equal(makeZip([{ 名前: 'a', データ: 'text' }]).ok, false);
  assert.equal(makeZip('x').ok, false);
  assert.equal(makeZip([E('a..b/c', 'x')]).ok, true); // .. を含むだけの名前は良い
});

// ---- Python の標準の zipfile で開ける ----
const py = spawnSync('python3', ['-I', '-c', 'import zipfile'], { encoding: 'utf8', env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' } });
const hasPy = py.status === 0;
test('Python の zipfile で開けて壊れていない(Python が無ければ飛ばす)', { skip: hasPy ? false : 'python3 が無いので飛ばした' }, () => {
  const entries = [E('index.html', '<p>あ</p>'), E('ページ/い.html', 'x'), E('img/a1.png', rand(70000)), E('empty.txt', '')];
  const f = path.join(TMP, 'a.zip');
  fs.writeFileSync(f, mk(entries));
  const t = spawnSync('python3', ['-I', '-X', 'utf8', '-m', 'zipfile', '-t', f], { encoding: 'utf8', env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' } });
  assert.equal(t.status, 0, t.stderr + t.stdout);
  assert.match(t.stdout + t.stderr, /No errors|Done testing/);
  assert.doesNotMatch(t.stdout + t.stderr, /corrupt/i, '壊れていると Python が言った');
  const l = spawnSync('python3', ['-I', '-X', 'utf8', '-c',
    'import zipfile,sys\nz=zipfile.ZipFile(sys.argv[1])\nfor i in z.infolist(): print(i.filename, i.compress_type, i.file_size, hex(i.flag_bits))', f], { encoding: 'utf8', env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' } });
  assert.equal(l.status, 0, l.stderr);
  const lines = l.stdout.trim().split(/\r?\n/);
  assert.equal(lines.length, 4);
  assert.ok(lines[1].startsWith('ページ/い.html 0 1 0x800'), lines[1]); // 名前は UTF-8・無圧縮
});

// ---- 悪い ZIP 8 通り+α を読む関数が断る ----
const good = () => mk([E('a.txt', 'hello'), E('b/c.txt', 'world')]);
const dvOf = (u) => new DataView(u.buffer, u.byteOffset, u.byteLength);
const cdAt = (u) => dvOf(u).getUint32(u.length - 22 + 16, true); // 目次の位置
function bad(name, mutate, re) {
  test(`悪い ZIP を断る: ${name}`, () => {
    const u = good();
    const m = mutate(u) || u;
    const r = readZip(m);
    assert.equal(r.ok, false, '断らなかった');
    assert.equal(typeof r.message, 'string');
    if (re) assert.match(r.message, re);
  });
}
bad('1 終わりの印が無い', (u) => u.slice(0, u.length - 22), /終わりの印/);
bad('2 途中で切れている', (u) => u.slice(0, 40));
bad('3 圧縮つき(方式 8)', (u) => { dvOf(u).setUint16(cdAt(u) + 10, 8, true); }, /圧縮/);
bad('4 中身が 1 バイト違う(CRC)', (u) => { u[30 + 5]++; }, /CRC/);
bad('5 名前に ..', (u) => { // 目次と中の入口の両方で a.txt -> ../txt にそろえる(長さ同じ)
  const s = Buffer.from(u).toString('latin1'); const f = Buffer.from(u);
  for (let i = 0; ;) { const j = s.indexOf('a.txt', i); if (j < 0) break; f.write('../tx', j, 'latin1'); i = j + 1; }
  return new Uint8Array(f);
}, /\.\./);
bad('6 名前が / で始まる', (u) => {
  const f = Buffer.from(u); const s = f.toString('latin1');
  for (let i = 0; ;) { const j = s.indexOf('a.txt', i); if (j < 0) break; f.write('/a.tx', j, 'latin1'); i = j + 1; }
  return new Uint8Array(f);
}, /\/ で始まっ/);
bad('7 重なり(2 つ目の入口を 1 つ目の位置に向ける)', (u) => {
  // 目次の 2 つ目の入口の位置を、中の入口 0 番目に。名前の長さが違うので入口と目次の食い違いで断られる前に、
  // 同じ長さの名前(b.txt)の ZIP を別に作って確かめる。
  const z = mk([E('a.txt', 'hello'), E('b.txt', 'hello')]);
  const cd = cdAt(z); const second = cd + 46 + 5;
  dvOf(z).setUint32(second + 42, 0, true);
  return z;
}, /重なり|入口|食い違|違います/);
bad('8 同じ名前が 2 つ', (u) => {
  const z = mk([E('a.txt', 'hello'), E('b.txt', 'hello')]);
  const f = Buffer.from(z); const s = f.toString('latin1');
  for (let i = 0; ;) { const j = s.indexOf('b.txt', i); if (j < 0) break; f.write('a.txt', j, 'latin1'); i = j + 1; }
  return new Uint8Array(f);
}, /同じ名前/);
bad('9 暗号の旗', (u) => { dvOf(u).setUint16(cdAt(u) + 8, 0x0801, true); }, /暗号/);
bad('10 ZIP64 の印', (u) => { dvOf(u).setUint32(u.length - 22 + 16, 0xffffffff, true); }, /ZIP64/);
bad('11 目次の数が違う', (u) => { const d = dvOf(u); d.setUint16(u.length - 22 + 10, 3, true); d.setUint16(u.length - 22 + 8, 3, true); });
bad('12 大きさの偽り(中身の大きさを大きく)', (u) => { dvOf(u).setUint32(cdAt(u) + 20, 99999, true); dvOf(u).setUint32(cdAt(u) + 24, 99999, true); });
bad('13 UTF-8 でない名前', (u) => { const f = Buffer.from(u); const j = f.indexOf(Buffer.from('a.txt')); f[j] = 0xff; f[f.indexOf(Buffer.from('a.txt'), j + 1)] = 0xff; return new Uint8Array(f); }, /UTF-8/);
test('悪い入力(文字列・空・でたらめ)も投げずに断る', () => {
  for (const x of ['abc', null, undefined, new Uint8Array(0), rand(1000)]) assert.equal(readZip(x).ok, false);
});

// ---- ネット版の数 ----
test('net-limits: 絵の合計 30MB・保存の HTML 100MB【仮】・変えられない', () => {
  assert.equal(NET_LIMITS.imagesTotalBytes, 30 * 1024 * 1024);
  assert.equal(NET_LIMITS.saveHtmlBytes, 100 * 1024 * 1024);
  assert.equal(Object.isFrozen(NET_LIMITS), true);
});
test('net-limits: 設計書 3-6 の計算(30MB×1.34×2+5MB)が保存の上限に収まる', () => {
  const MB = 1024 * 1024;
  assert.ok((NET_LIMITS.imagesTotalBytes * 1.34 * 2 + 5 * MB) <= NET_LIMITS.saveHtmlBytes);
});
test('外の部品 0: 芯の 2 つに import がなく、node: も使わない', () => {
  for (const f of ['zip.mjs', 'net-limits.mjs']) {
    const src = fs.readFileSync(path.join(ROOT, 'public', 'core', f), 'utf8');
    assert.doesNotMatch(src, /^\s*import\s/m, f);
    assert.doesNotMatch(src, /node:|require\(|Buffer|process\./, f);
  }
});
