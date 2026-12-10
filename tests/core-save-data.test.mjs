// N9(ネット版)芯: 保存の HTML のデータの所。public/core/save-data.mjs の試験。
//   (1) 作る→読むで、サイトと絵の中身が同じ(見本 5 つ+テンプレート 5 つ)
//   (2) 悪い見本 18 通り以上を全部断る(全部か無し)
//   (3) 名簿の 横・縦・バイト を偽っても、読んだ後は芯の値
//   (4) 外すと落ちる: `<` の置きかえ・厳しい base64 の確かめ・名前の組の確かめ
//   (5) 芯は innerHTML・DOMParser・eval・Function・Buffer を使わない
// 動かし方: node --test tests/core-save-data.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeDataBlock, readSaveHtml, checkSaveSize, toBase64, fromBase64, DATA_MARKER, FORMAT_NAME } from '../public/core/save-data.mjs';
import { NET_LIMITS } from '../public/core/net-limits.mjs';
import { newSite, checkSite } from '../public/shared/model.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const SRC = path.join(ROOT, 'public', 'core', 'save-data.mjs');
const TMP = path.join(ROOT, '出力', '_tmp', `core-save-data-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });

// ---- 見本の絵(バイトから作る) ----
const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xFFFFFFFF; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
const chunk = (type, data) => { const td = Buffer.concat([Buffer.from(type, 'latin1'), data]); return Buffer.concat([u32(data.length), td, u32(crc32(td))]); };
function png({ w = 20, h = 10, extra = false } = {}) {
  const ihdr = Buffer.concat([u32(w), u32(h), Buffer.from([8, 2, 0, 0, 0])]);
  const parts = [Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', ihdr)];
  if (extra) parts.push(chunk('tEXt', Buffer.from('Comment\0secret-place')));
  parts.push(chunk('IDAT', Buffer.from([1, 2, 3, 4])), chunk('IEND', Buffer.alloc(0)));
  return new Uint8Array(Buffer.concat(parts));
}
const svg = new Uint8Array(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'));

const rec = (id, ext, w, h, bytes, 隠す = false) => ({ id, ファイル: `${id}.${ext}`, 種類: ext === 'png' ? 'image/png' : 'image/jpeg', 横: w, 縦: h, バイト: bytes, 元の名前: 'x.png', 隠す, 向き: 1 });
const NOW = '2026-12-08T10:00:00.000Z';

function sampleSite(name, imgs = {}) {
  const s = newSite(name, { id: 'abcdefghij12', now: NOW });
  s.絵 = Object.entries(imgs).map(([f, b], i) => { const m = /^(\w+)\.(\w+)$/.exec(f); return rec(m[1], m[2], 20, 10, b.length, i === 1); });
  return s;
}
function samples() {
  const a = png(), b = png({ w: 30, h: 15 });
  return [
    ['絵なし', sampleSite('絵なし'), {}],
    ['絵 1 つ', sampleSite('絵 1 つ', { 'a1.png': a }), { 'a1.png': a }],
    ['絵 2 つ(1 つ隠す)', sampleSite('絵 2 つ', { 'a1.png': a, 'a2.png': b }), { 'a1.png': a, 'a2.png': b }],
    ['</script> 入りの名前', sampleSite('</script><script>alert(1)</script> \u2028\u2029'), {}],
    ['長い名前', sampleSite('あ'.repeat(40)), {}],
  ];
}
// 絵のある見本は、名簿の 横・縦 を芯の値(20x10・30x15)に合わせてから使う
function fitRecords(site, imgs) {
  const sizes = { 'a1.png': [20, 10], 'a2.png': [30, 15] };
  for (const r of site.絵) { [r.横, r.縦] = sizes[r.ファイル]; r.バイト = imgs[r.ファイル].length; }
  return site;
}
const htmlOf = (data) => `<!doctype html><html><head><title>t</title></head><body><main></main>${data}</body></html>`;
const build = (site, imgs) => htmlOf(makeDataBlock({ site, images: imgs, savedAt: NOW }));

// データの所の JSON を取り出して、書きかえて、元の形に戻す(悪い見本づくり用)
function tweak(site, imgs, fn) {
  const text = build(site, imgs);
  const from = text.indexOf(DATA_MARKER) + DATA_MARKER.length;
  const end = text.indexOf('</script>', from);
  const data = JSON.parse(text.slice(from, end));
  const r = fn(data);
  const d2 = r === undefined ? data : r;
  const json = JSON.stringify(d2).replace(/</g, '\\u003c');
  return text.slice(0, from) + json + text.slice(end);
}
const readOk = (t, o) => readSaveHtml(t, o);
function assertRefused(t, o, why) {
  const r = readSaveHtml(t, o);
  assert.equal(r.ok, false, `断られるはず: ${why}`);
  assert.equal(typeof r.message, 'string');
  assert.equal(Object.keys(r).includes('site'), false, '全部か無し: 断る時は site を返さない');
  assert.equal(Object.keys(r).includes('images'), false);
  return r;
}

test('1 作る→読む: 見本 5 つで、サイトも絵も同じ', () => {
  for (const [name, site0, imgs] of samples()) {
    const site = fitRecords(site0, imgs);
    assert.equal(checkSite(site).ok, true, name);
    const r = readOk(build(site, imgs));
    assert.equal(r.ok, true, `${name}: ${r.message}`);
    assert.deepEqual(r.site, site, name);
    assert.deepEqual(Object.keys(r.images).sort(), Object.keys(imgs).sort(), name);
    for (const k of Object.keys(imgs)) assert.deepEqual(Buffer.from(r.images[k]), Buffer.from(imgs[k]), `${name}:${k}`);
  }
});

test('2 作る→読む: テンプレート 5 つで、サイトが同じ', () => {
  const dir = path.join(ROOT, 'public', 'templates');
  const names = fs.readdirSync(dir).filter((n) => fs.existsSync(path.join(dir, n, 'site.json')));
  assert.equal(names.length >= 5, true);
  for (const n of names) {
    const site = JSON.parse(fs.readFileSync(path.join(dir, n, 'site.json'), 'utf8'));
    const r = readOk(build(site, {}));
    assert.equal(r.ok, true, `${n}: ${r.message}`);
    assert.deepEqual(r.site, site, n);
  }
});

test('3 データの所の形: 印が 1 つ・`<` が無い・名前は 1 つの鍵', () => {
  const [, site0, imgs] = samples()[3];
  const block = makeDataBlock({ site: site0, images: imgs, savedAt: NOW });
  assert.equal(block.startsWith(DATA_MARKER), true);
  const inner = block.slice(DATA_MARKER.length, -'</script>'.length);
  assert.equal(inner.includes('<'), false);
  assert.equal(inner.includes('\u2028'), false);
  assert.equal(inner.includes('\u2029'), false);
  assert.deepEqual(Object.keys(JSON.parse(inner)), ['形', '版', '保存した日時', 'サイト', '絵']);
  assert.equal(JSON.parse(inner).形, FORMAT_NAME);
});

test('4 base64: 戻る・厳しい', () => {
  for (const n of [0, 1, 2, 3, 4, 5, 100, 1001]) {
    const b = new Uint8Array(n).map((_, i) => (i * 37 + 11) & 255);
    assert.equal(toBase64(b), Buffer.from(b).toString('base64'));
    if (n > 0) assert.deepEqual(Buffer.from(fromBase64(toBase64(b))), Buffer.from(b));
  }
  for (const bad of ['', 'abc', 'ab=c', 'a b=', 'AAAA\n', 'AA=A', '====', 'AAA*', 'AA==AAAA', '日本語です!']) assert.equal(fromBase64(bad), null, bad);
});

// ---- 悪い見本 ----
const [, S1, I1] = samples()[2];
const SITE = fitRecords(S1, I1);

test('5 悪い見本 18 通り以上は、全部断る', () => {
  const good = build(SITE, I1);
  const cases = [];
  const add = (why, text, opt) => cases.push([why, text, opt]);

  add('1 印が無い', good.replace(DATA_MARKER, '<script type="application/json" id="other">'));
  add('2 印が 2 つ', good + makeDataBlock({ site: SITE, images: I1 }));
  add('3 </script> を中に入れた JSON(置きかえていない)', (() => {
    const s = fitRecords(sampleSite('</script><b>', { 'a1.png': I1['a1.png'], 'a2.png': I1['a2.png'] }), I1);
    return htmlOf(`${DATA_MARKER}${JSON.stringify({ 形: FORMAT_NAME, 版: 1, 保存した日時: NOW, サイト: s, 絵: { 'a1.png': toBase64(I1['a1.png']), 'a2.png': toBase64(I1['a2.png']) } })}</script>`);
  })());
  add('4 JSON でない', htmlOf(`${DATA_MARKER}{not json</script>`));
  add('5 知らない鍵', tweak(SITE, I1, (d) => { d.おまけ = 1; }));
  add('5b 鍵が足りない', tweak(SITE, I1, (d) => { delete d.保存した日時; }));
  add('6 形の名前が違う', tweak(SITE, I1, (d) => { d.形 = 'other'; }));
  add('7 版 2', tweak(SITE, I1, (d) => { d.版 = 2; }));
  add('7b 版が文字', tweak(SITE, I1, (d) => { d.版 = '1'; }));
  add('8 checkSite を通らない', tweak(SITE, I1, (d) => { d.サイト.幅.pc = 999; }));
  add('8b サイトが配列', tweak(SITE, I1, (d) => { d.サイト = []; }));
  add('9 サイトが 5MB を超える', tweak(SITE, I1, (d) => { d.サイト.名前 = 'x'; d.サイト.ページ[0].名前 = 'y'; }), { limits: { siteBytes: 100 } });
  add('10 絵の名前が名簿より多い', tweak(SITE, I1, (d) => { d.絵['a9.png'] = d.絵['a1.png']; }));
  add('11 絵の名前が名簿より少ない', tweak(SITE, I1, (d) => { delete d.絵['a2.png']; }));
  add('12 名前に ..', tweak(SITE, I1, (d) => { d.サイト.絵[0].ファイル = '../a1.png'; d.絵['../a1.png'] = d.絵['a1.png']; delete d.絵['a1.png']; }));
  add('13 base64 でない字', tweak(SITE, I1, (d) => { d.絵['a1.png'] = '!!!!' + d.絵['a1.png']; }));
  add('13b base64 の途中に空白', tweak(SITE, I1, (d) => { d.絵['a1.png'] = d.絵['a1.png'].slice(0, 8) + ' ' + d.絵['a1.png'].slice(8); }));
  add('14 絵が絵でない', tweak(SITE, I1, (d) => { d.絵['a1.png'] = toBase64(new Uint8Array(Buffer.from('これは絵ではありません'))); }));
  add('15 SVG', tweak(SITE, I1, (d) => { d.絵['a1.png'] = toBase64(svg); }));
  add('16 1 枚 10MB を超える', build(SITE, I1), { limits: { oneBytes: 30 } });
  add('17 縦横 8000 を超える', tweak(SITE, I1, (d) => { d.絵['a1.png'] = toBase64(png({ w: 8001, h: 10 })); }));
  add('18 合計がネット版の上限を超える', build(SITE, I1), { limits: { imagesTotalBytes: 50 } });
  add('19 ファイルが上限を超える(文字数)', build(SITE, I1), { limits: { saveHtmlBytes: 100 } });
  add('19b ファイルが上限を超える(size だけ大きい。読む前に断る)', build(SITE, I1), { size: NET_LIMITS.saveHtmlBytes + 1 });
  add('20 種類が名簿と合わない(PNG の中身を JPEG と書く)', tweak(SITE, I1, (d) => { d.サイト.絵[0].種類 = 'image/jpeg'; d.サイト.絵[0].ファイル = 'a1.jpg'; d.絵['a1.jpg'] = d.絵['a1.png']; delete d.絵['a1.png']; }));
  add('21 データの所が終わらない', htmlOf(`${DATA_MARKER}{"形":"x"`));
  add('22 JSON が配列', htmlOf(`${DATA_MARKER}[]</script>`));
  add('23 保存した日時が変', tweak(SITE, I1, (d) => { d.保存した日時 = 'きのう'; }));
  add('24 絵が文字でない', tweak(SITE, I1, (d) => { d.絵['a1.png'] = 5; }));
  add('25 印の中身が空', htmlOf(`${DATA_MARKER}</script>`));
  add('26 絵が壊れた PNG(CRC が違う)', tweak(SITE, I1, (d) => { const b = Buffer.from(I1['a1.png']); b[b.length - 20] ^= 0xFF; d.絵['a1.png'] = b.toString('base64'); }));

  assert.equal(cases.length >= 18, true);
  for (const [why, text, opt] of cases) assertRefused(text, opt, why);
  // 良い物は同じ入れ方で通る
  assert.equal(readOk(good).ok, true);
});

test('6 断りの文は、やさしい決まった文', () => {
  assert.equal(readSaveHtml('<html></html>').message, 'このファイルは工房で保存した物ではありません');
  assert.equal(readSaveHtml(htmlOf(`${DATA_MARKER}{x</script>`)).message, 'このファイルはこわれていて開けません');
  assert.equal(readSaveHtml(tweak(SITE, I1, (d) => { d.サイト.形の版 = 99; })).message, '新しい版の工房で保存されたファイルです');
  assert.equal(readSaveHtml(tweak(SITE, I1, (d) => { d.絵['a1.png'] = toBase64(svg); })).message, 'ファイルの中の絵が使えない形です');
  assert.equal(readSaveHtml('x', { size: NET_LIMITS.saveHtmlBytes + 1 }).message, `ファイルが大きすぎます(${NET_LIMITS.saveHtmlBytes / 1024 / 1024}MB まで)`);
  assert.equal(checkSaveSize(1, undefined), null);
  assert.equal(checkSaveSize(-1).ok, false);
  assert.equal(readSaveHtml(undefined).ok, false);
  assert.equal(readSaveHtml(null).ok, false);
});

test('7 名簿の 横・縦・バイト・向き を偽っても、読んだ後は芯の値', () => {
  const b = png({ w: 33, h: 21, extra: true }); // 余計なかたまり(tEXt)つき
  const site = sampleSite('偽り', { 'a1.png': b });
  site.絵[0].横 = 7999; site.絵[0].縦 = 5; site.絵[0].バイト = 12345; site.絵[0].向き = 6;
  assert.equal(checkSite(site).ok, true);
  const r = readOk(build(site, { 'a1.png': b }));
  assert.equal(r.ok, true, r.message);
  assert.equal(r.site.絵[0].横, 33);
  assert.equal(r.site.絵[0].縦, 21);
  assert.equal(r.site.絵[0].向き, 1);
  assert.equal(r.site.絵[0].バイト, r.images['a1.png'].length);
  assert.equal(r.images['a1.png'].length < b.length, true, '撮影情報(tEXt)が外れている');
  assert.equal(Buffer.from(r.images['a1.png']).includes(Buffer.from('secret-place')), false);
  // 元のサイトの物は書きかえない
  assert.equal(site.絵[0].横, 7999);
});

test('8 絵の芯と上限の差しかえ: checkImage を渡せる・上限は net-limits から読む', () => {
  let called = 0;
  const spy = (a) => { called++; return { ok: false, status: 400, message: 'x' }; };
  const r = readSaveHtml(build(SITE, I1), { checkImage: spy });
  assert.equal(r.ok, false);
  assert.equal(called >= 1, true);
  const src = fs.readFileSync(SRC, 'utf8');
  assert.match(src, /from '\.\/net-limits\.mjs'/);
  assert.equal(/(50|100|16|30) \* (1024|MB)/.test(src), false, 'ネット版の数を写していない');
});

test('9 芯は危ない物を使わない', () => {
  const src = fs.readFileSync(SRC, 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  for (const w of ['innerHTML', 'DOMParser', 'eval(', 'new Function', 'Function(', 'Buffer', 'node:', 'require(', 'fetch(', 'XMLHttpRequest', 'document.', 'window.']) {
    assert.equal(src.includes(w), false, `${w} を使っている`);
  }
});

test('10 外すと落ちる: 書き写しを壊して、試験が落ちる事を見る', async () => {
  const src = fs.readFileSync(SRC, 'utf8');
  const make = async (tag, from, to) => {
    assert.equal(src.includes(from), true, `写しの元の字が見つからない: ${tag}`);
    const f = path.join(TMP, `save-data-${tag}.mjs`);
    // 写しは public/core に無いので、相対 import を本物の道に直す
    const fixed = src.replaceAll("from './net-limits.mjs'", `from '${pathToFileURL(path.join(ROOT, 'public/core/net-limits.mjs')).href}'`)
      .replaceAll("from './image-core.mjs'", `from '${pathToFileURL(path.join(ROOT, 'public/core/image-core.mjs')).href}'`)
      .replaceAll("from '../shared/model.mjs'", `from '${pathToFileURL(path.join(ROOT, 'public/shared/model.mjs')).href}'`)
      .replace(from, to);
    fs.writeFileSync(f, fixed);
    return import(pathToFileURL(f).href + `?t=${Date.now()}${tag}`);
  };
  const evil = sampleSite('</script><script>alert(1)</script>');
  const evilHtml = (m) => htmlOf(m.makeDataBlock({ site: evil, images: {}, savedAt: NOW }));
  // 壊していない写しは通る(写しの作り方が正しい事の確かめ)
  const same = await make('same', 'const json =', 'const json =');
  assert.equal(same.readSaveHtml(evilHtml(same)).ok, true);
  // (a) `<` の置きかえを外す → 「</script> 入り」が読めなくなる
  const a = await make('lt', ".replace(/</g, '\\\\u003c')", '');
  assert.equal(a.readSaveHtml(evilHtml(a)).ok, false, '`<` の置きかえを外すと、</script> 入りの名前が読めなくなる(=試験が落ちる)');
  // (b) 絵の名前の組の確かめを外す → 名簿に無い絵が通る
  const b = await make('names', "if (have.length !== want.length || !have.every((n) => want.includes(n))) return refuse('こわれている', MSG.broken);", '');
  const extra = tweak(SITE, I1, (d) => { d.絵['a9.png'] = d.絵['a1.png']; });
  assert.equal(readSaveHtml(extra).ok, false);
  assert.equal(b.readSaveHtml(extra).ok, true, '名前の組の確かめを外すと、多い絵が通ってしまう(=本物は断る)');
  // (c) 絵の芯を通さない(偽りの値を信じる) → 値が芯の値にならない
  const c = await make('trust', 'rec.横 = r.record.横; rec.縦 = r.record.縦; rec.バイト = r.data.length; rec.向き = r.record.向き;', '');
  const fake = sampleSite('偽り', { 'a1.png': png({ w: 33, h: 21 }) });
  fake.絵[0].横 = 100; fake.絵[0].縦 = 100;
  assert.equal(c.readSaveHtml(build(fake, { 'a1.png': png({ w: 33, h: 21 }) })).site.絵[0].横, 100);
  assert.equal(readSaveHtml(build(fake, { 'a1.png': png({ w: 33, h: 21 }) })).site.絵[0].横, 33);
});

test('11 N13c-2: 前に İ など小文字で長さが変わる字があっても、正しい保存ファイルを読める・閉じ印は大文字でも見つける', () => {
  const [, site, imgs] = samples()[0];
  const good = build(site, imgs);
  assert.equal(readOk(good).ok, true);
  // 印より前に、小文字にすると長さが変わる字を置く(前の作りだと位置がずれて断っていた)
  const shifted = good.replace('<title>t</title>', '<title>' + '\u0130'.repeat(50) + '</title>');
  assert.equal(shifted.length > good.length, true);
  const r = readOk(shifted);
  assert.equal(r.ok, true, 'İ が前にあっても読める');
  assert.deepEqual(r.site, readOk(good).site);
  // 閉じ印が大文字でも、そこで終わりとして見つける(JSON の後ろに足した字があれば、こわれていると断る)
  const upper = good.replace('</script>', '</SCRIPT>');
  assert.equal(readOk(upper).ok, true);
});
