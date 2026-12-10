// 単位 7(U7-1〜U7-5 と足し)の試験: 書き出し。ブラウザは使わない(U7-6・U7-7 は試験係)。
// 動かし方: node --test tests/export.test.mjs   書き先は 出力/_tmp/ の下だけ。サーバーは空き番号(port 0)。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createStore } from '../lib/store.mjs';
import { createBackup } from '../lib/backup.mjs';
import { exportSite, MOTION_MAX } from '../lib/export.mjs';
import { stripMeta } from '../lib/strip-meta.mjs';
import { start } from '../server.mjs';
import { CSP_TEXT } from '../public/shared/render.mjs';
import { safeCleanTmp } from './_片づけ.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `export-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
let seq = 0;
after(() => { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 1000 }); });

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

// サイトを 1 つ作り、中身を書きこむ(絵 a1=使う・a2=使わない・a3=隠した・a4=隠したが使われている場合あり)
function setup({ motion = false, name = '試験の店', pageName = 'メニュー', useHidden = false } = {}) {
  const outDir = path.join(TMP, `o${++seq}`);
  const store = createStore({ outDir });
  const backup = createBackup({ store });
  const id = store.createSite(name).site.id;
  const site = store.openSite(id).site;
  const kids = [
    T('e2', 'いらっしゃいませ', 'h1', motion ? { 動き: { 出てくる: '下から' } } : {}),
    { id: 'e3', 種類: 'image', 中身: { 絵: 'a1', 説明: '店の外' } },
    { id: 'e4', 種類: 'button', 中身: { 字: 'メニュー', リンク: { ページ: 'p2' } } },
    { id: 'e5', 種類: 'text', 中身: { 字: '地図', 見出しの段: 'p', リンク: { 外: 'https://example.com/map' } } },
  ];
  if (useHidden) kids.push({ id: 'e9', 種類: 'image', 中身: { 絵: 'a4', 説明: '隠した絵' } });
  site.ページ[0].中身 = BOX('e1', kids);
  site.ページ.push({ id: 'p2', ファイル名: 'menu', 名前: pageName, 中身: BOX('e6', [T('e7', 'メニュー', 'h1'), { id: 'e8', 種類: 'image', 中身: { 絵: 'a1', 説明: 'もう一度' } }]) });
  site.絵 = [REC(1), REC(2), REC(3, { 隠す: true }), REC(4, { 隠す: true })];
  fs.writeFileSync(store.siteFile(id), JSON.stringify(site, null, 2));
  const imgDir = path.join(store.siteDir(id), '絵');
  fs.mkdirSync(imgDir, { recursive: true });
  for (let n = 1; n <= 4; n++) fs.writeFileSync(path.join(imgDir, `a${n}.png`), makePng(true)); // 撮影情報つきのまま置く(書き出しでも外す事を見る)
  return { outDir, store, backup, id, dest: path.join(outDir, '書き出し', id) };
}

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
const fingerprint = (dir) => walk(dir).map((r) => `${r} ${crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, r))).digest('hex')}`).join('\n');
const read = (c, rel) => fs.readFileSync(path.join(c.dest, rel), 'utf8');

test('U7-1: 3-4 の形のフォルダ・ページ数 = HTML の数・使っている絵だけ写る(使っていない絵・隠した絵は写らない)', () => {
  const c = setup({ motion: true });
  const r = exportSite(c);
  assert.equal(r.ok, true);
  assert.deepEqual(walk(c.dest), ['img/a1.png', 'index.html', 'menu.html', 'motion.js', 'style.css']);
  assert.equal(walk(c.dest).filter((f) => f.endsWith('.html')).length, c.store.openSite(c.id).site.ページ.length);
  assert.equal(r.ページ数, 2);
  assert.equal(r.絵の数, 1);
  assert.deepEqual(walk(path.join(c.dest, 'img')), ['img/a1.png'].map((x) => x.slice(4)));
});

test('motion.js は、動きを使った時だけ・4KB 以下・ふつうの script(type=module でない)', () => {
  const a = setup({ motion: true });
  assert.equal(exportSite(a).ok, true);
  const js = fs.readFileSync(path.join(a.dest, 'motion.js'));
  assert.ok(js.length > 0 && js.length <= MOTION_MAX);
  assert.ok(read(a, 'index.html').includes('<script src="motion.js" defer></script>'));
  assert.ok(!/type="module"/.test(read(a, 'index.html')));
  const b = setup({ motion: false });
  assert.equal(exportSite(b).ok, true);
  assert.equal(fs.existsSync(path.join(b.dest, 'motion.js')), false);
  assert.ok(!read(b, 'index.html').includes('<script'));
});

test('U7-2: 全ファイルで、外への読みこみ 0・道が全部相対・style= と <style が 0', () => {
  const c = setup({ motion: true });
  exportSite(c);
  let checked = 0;
  for (const rel of walk(c.dest)) {
    if (rel.startsWith('img/')) continue;
    const text = read(c, rel);
    checked++;
    if (rel !== 'motion.js') assert.ok(!/style\s*=/i.test(text), `${rel}: style=`); // motion.js は el.style.x= の形(H10)
    assert.ok(!/<style/i.test(text), `${rel}: <style`);
    assert.ok(!/url\(/i.test(text), `${rel}: url(`);
    assert.ok(!/@import/i.test(text), `${rel}: @import`);
    if (rel.endsWith('.html')) {
      // <a href> 以外の src・href は、相対の道だけ
      for (const m of text.matchAll(/<(?!a\b)[a-z0-9]+\b[^>]*?\b(?:src|href)="([^"]*)"/gi)) {
        assert.ok(!/^(?:[a-z][a-z0-9+.-]*:|\/\/|\/)/i.test(m[1]), `${rel}: 絶対の道 ${m[1]}`);
      }
    }
    if (rel.endsWith('.js')) assert.ok(!/https?:\/\/|\bfetch\(|XMLHttpRequest|import\(/.test(text), `${rel}: 通信`);
  }
  assert.equal(checked, 4);
  assert.ok(read(c, 'index.html').includes('href="menu.html"') && read(c, 'index.html').includes('src="img/a1.png"'));
});

test('U7-3: 名前に ../ などを入れた見本でも、書き出しのフォルダの外のファイル 0', () => {
  // (a) サイトの名前・ページの名前に危ない字(道には使われず、title に無害にして出る)
  const c = setup({ name: '../../evil<script>', pageName: '..\\..\\x" onerror="1' });
  const was = walk(c.outDir).filter((f) => !f.includes('控え/'));
  const r = exportSite(c);
  assert.equal(r.ok, true);
  const now = walk(c.outDir).filter((f) => !f.startsWith(`書き出し/${c.id}/`) && !f.includes('控え/'));
  assert.deepEqual(now, was, '書き出しのフォルダの外が増えていない');
  assert.ok(!fs.existsSync(path.join(c.outDir, 'evil')) && !fs.existsSync(path.join(TMP, 'evil.html')));
  assert.ok(!read(c, 'index.html').includes('<script>'));

  // (b) 描く側が危ない道を返した時(render を差しかえる)は、1 バイトも書かずに止まる
  const evil = ['../evil.html', 'img/../../evil.png', 'a/b.html', '/abs.html', 'C:\\x.html', 'x\\y.html', 'ok.txt', '.hidden.html', 'con.html'];
  for (const name of evil) {
    const d = setup();
    const before2 = fingerprint(d.outDir);
    const rr = exportSite({ ...d, render: () => ({ files: { 'index.html': '<p>x</p>', [name]: 'x' }, 動きあり: false, 知らせ: [], 使う絵: [] }) });
    assert.equal(rr.ok, false, name);
    assert.equal(fingerprint(d.outDir), before2, `${name}: 何も書かれていない`);
    assert.equal(fs.existsSync(d.dest), false, name);
  }
  // 絵の名前が危ない時は、その絵だけ写さない
  const e = setup();
  const s = e.store.openSite(e.id).site;
  s.絵[0].ファイル = '../../x.png';
  fs.writeFileSync(e.store.siteFile(e.id), JSON.stringify(s));
  // 保存した形は checkSite が断るので、開けない=書き出さない(これも外へ書かない)
  const er = exportSite({ ...e, render: () => ({ files: { 'index.html': 'x' }, 動きあり: false, 知らせ: [], 使う絵: [{ id: 'a1' }] }) });
  assert.equal(er.ok, false);
  assert.equal(fs.existsSync(e.dest), false);
  // 番号の形が違う
  assert.equal(exportSite({ ...e, id: '../evil' }).ok, false);
  assert.equal(exportSite({ ...e, id: 'AAAAAAAAAAAA' }).ok, false);
});

test('U7-4: 書き出しは POST だけ・GET では 0 件書かれる・書き出しの時に控えが 1 つ増える', async () => {
  const outDir = path.join(TMP, `o${++seq}`);
  const app = await start({ port: 0, outDir, backupEveryMs: 0, publicDir: path.join(ROOT, 'tests', 'fixtures', 'public') });
  const req = (method, p, body) => new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: app.port, method, path: p, headers: { Host: `127.0.0.1:${app.port}`, 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${app.port}`, 'Sec-Fetch-Site': 'same-origin' } }, (res) => {
      const ch = []; res.on('data', (x) => ch.push(x)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(ch).toString('utf8') }));
    });
    r.on('error', reject); if (body !== undefined) r.write(body); r.end();
  });
  try {
    const id = JSON.parse((await req('POST', '/api/sites', '{"名前":"a"}')).body).サイト.id;
    const before = fingerprint(outDir);
    for (const m of ['GET', 'HEAD', 'PUT', 'DELETE']) assert.ok([404, 405].includes((await req(m, `/api/sites/${id}/export`)).status), m);
    assert.equal(fingerprint(outDir), before, 'GET などでは何も書かれない');
    assert.equal(fs.existsSync(path.join(outDir, '書き出し')), false);

    const n0 = JSON.parse((await req('GET', `/api/sites/${id}/backups`)).body).控え.length;
    const r = await req('POST', `/api/sites/${id}/export`, '{}');
    assert.equal(r.status, 200);
    assert.equal(JSON.parse(r.body).ok, true);
    assert.deepEqual(walk(path.join(outDir, '書き出し', id)), ['index.html', 'style.css']);
    const list = JSON.parse((await req('GET', `/api/sites/${id}/backups`)).body).控え;
    assert.equal(list.length, n0 + 1);
    assert.ok(list.some((x) => x.種類 === '書き出しの時'));
    assert.equal((await req('POST', `/api/sites/${id}/preview`, '{}')).status, 200); // 下見は単位 20(tests/preview.test.mjs)。控えは取らない
    assert.equal(JSON.parse((await req('GET', `/api/sites/${id}/backups`)).body).控え.length, n0 + 1);
    assert.equal((await req('POST', '/api/sites/aaaaaaaaaaaa/export', '{}')).status, 404);
  } finally { await app.stop(); }
});

test('U7-5: 全ページに札がちょうど 1 つ・文の差 0・<meta charset> の次・最初の <link>・<script> より前', () => {
  const c = setup({ motion: true });
  exportSite(c);
  const meta = `<meta http-equiv="Content-Security-Policy" content="${CSP_TEXT}">`;
  const pages = walk(c.dest).filter((f) => f.endsWith('.html'));
  assert.equal(pages.length, 2);
  for (const f of pages) {
    const t = read(c, f);
    assert.equal((t.match(/http-equiv="Content-Security-Policy"/g) || []).length, 1, f);
    assert.equal(t.split(meta).length - 1, 1, `${f}: 文の差`);
    const iCharset = t.indexOf('<meta charset');
    const iCsp = t.indexOf(meta);
    assert.ok(iCharset >= 0 && iCsp > iCharset, f);
    assert.equal(t.slice(iCharset, iCsp).split('\n').length, 2, `${f}: charset のすぐ次`); // charset の行の次の行が札
    for (const re of [/<link\b/, /<script\b/]) { const m = re.exec(t); if (m) assert.ok(m.index > iCsp, `${f}: ${re}`); }
  }
});

test('足し: 書き出した絵に撮影情報が残っていない(元の絵が撮影情報つきでも)', () => {
  const c = setup();
  const srcFile = path.join(c.store.siteDir(c.id), '絵', 'a1.png');
  const src = fs.readFileSync(srcFile);
  assert.ok(stripMeta(src).removed > 0, '元は撮影情報つき');
  exportSite(c);
  const out = fs.readFileSync(path.join(c.dest, 'img', 'a1.png'));
  const s = stripMeta(out);
  assert.equal(s.ok, true);
  assert.equal(s.removed, 0);
  assert.ok(!out.includes('GPSLatitude') && !out.includes('TRAILING-SECRET'));
  assert.ok(src.equals(fs.readFileSync(srcFile)), '元の絵は書きかえない');
});

test('隠した絵が使われている時は、写さずに知らせを出す', () => {
  const c = setup({ useHidden: true });
  const r = exportSite(c);
  assert.equal(r.ok, true);
  assert.deepEqual(walk(path.join(c.dest, 'img')), ['a1.png']);
  assert.ok(r.知らせ.some((x) => x.コード === '隠した絵'));
});

test('前の書き出しが残っている時: 消さない・同じ名前は上書き・使わないファイルは知らせに名前が出る・2 回目で控えが 1 つ増える', () => {
  const c = setup();
  assert.equal(exportSite(c).ok, true);
  fs.writeFileSync(path.join(c.dest, 'old.html'), 'ふるい');
  fs.writeFileSync(path.join(c.dest, 'img', 'a9.png'), 'x');
  fs.writeFileSync(path.join(c.dest, 'style.css'), '/* ふるい */');
  const n0 = c.backup.list(c.id).控え.length;
  const r = exportSite(c);
  assert.equal(r.ok, true);
  assert.deepEqual(r.残っているファイル, ['img/a9.png', 'old.html']);
  assert.ok(r.知らせ.some((x) => x.コード === '残り' && x.場所.endsWith('old.html')));
  assert.ok(r.知らせ.some((x) => x.コード === '残り' && x.場所.endsWith('img/a9.png')));
  assert.equal(fs.readFileSync(path.join(c.dest, 'old.html'), 'utf8'), 'ふるい');
  assert.ok(fs.existsSync(path.join(c.dest, 'img', 'a9.png')));
  assert.ok(!read(c, 'style.css').includes('ふるい'));
  assert.equal(c.backup.list(c.id).控え.length, n0 + 1);
  assert.deepEqual(exportSite(c).残っているファイル, ['img/a9.png', 'old.html']);
});

test('削除と通信をしない: export.mjs のコードに、消す関数・http・コマンド実行が無い', () => {
  const t = fs.readFileSync(path.join(ROOT, 'lib', 'export.mjs'), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.ok(!/\b(unlink|unlinkSync|rmSync|rmdir|rmdirSync|rm)\s*\(|Remove-Item/.test(t));
  assert.ok(!/node:(http|https|net|child_process)|\bfetch\(/.test(t));
});

test('C1: 控えが取れなくても書き出しは続く(控えが投げる形・{ok:false} を返す形・どちらも ok:true・書かれる・知らせ「控えなし」)', () => {
  const fakes = { 投げる: { onExport() { throw new Error('控えが壊れた'); } }, 断る: { onExport: () => ({ ok: false, status: 500, message: 'x' }) }, 空: { onExport: () => null } };
  for (const [label, fake] of Object.entries(fakes)) {
    const c = setup();
    const r = exportSite({ ...c, backup: fake });
    assert.equal(r.ok, true, label);
    assert.deepEqual(walk(c.dest), ['img/a1.png', 'index.html', 'menu.html', 'style.css'], `${label}: 書かれる`);
    assert.equal(r.控え, null, label);
    assert.ok(r.知らせ.some((n) => n.コード === '控えなし' && n.場所 === '控え'), `${label}: 知らせ`);
  }
  // 控えが取れた時は、知らせが出ない(上の確かめが「いつも出る」物でない事)
  const ok = setup();
  const rr = exportSite(ok);
  assert.equal(rr.ok, true);
  assert.ok(!rr.知らせ.some((n) => n.コード === '控えなし'));
});

test('C9: 形の確かめを通さない偽物の openSite でも、危ない絵の名前は export.mjs の番人が断る(その絵だけ写さない・外へ書かない)', () => {
  const bad = ['../../x.png', '..\\x.png', 'a/b.png', 'C:\\x.png', '/abs.png', 'x.png.exe', '.png', 'a b.png', 'x.svg', ''];
  for (const name of bad) {
    const c = setup();
    const real = c.store;
    const fakeStore = { ...real, openSite: (id) => { const r = real.openSite(id); r.site.絵[0].ファイル = name; return r; } };
    // その名前のファイルが本当に絵のフォルダにあっても(置ける名前の時だけ)、名前の番人が断る事を見る
    try { if (name) fs.writeFileSync(path.join(c.store.siteDir(c.id), '絵', name), makePng(true)); } catch { /* 置けない名前は置かない */ }
    const before = walk(c.outDir).filter((f) => !f.includes('控え/') && !f.startsWith(`サイト/${c.id}/絵/`));
    // 描く側(render)も形の確かめを通るので、偽物に差しかえる。ここで見るのは export.mjs 自身の番人だけ
    const r = exportSite({ ...c, store: fakeStore, backup: undefined, render: () => ({ files: { 'index.html': 'x' }, 動きあり: false, 知らせ: [], 使う絵: [{ id: 'a1' }] }) });
    assert.equal(r.ok, true, name);
    assert.equal(r.絵の数, 0, `${name}: 絵は写らない`);
    assert.ok(r.知らせ.some((n) => n.コード === '絵なし' && n.場所 === '絵(a1)'), `${name}: 知らせ`);
    assert.ok(!walk(c.dest).some((f) => f.startsWith('img/')), `${name}: img/ に何も無い`);
    const now = walk(c.outDir).filter((f) => !f.includes('控え/') && !f.startsWith(`書き出し/${c.id}/`) && !f.startsWith(`サイト/${c.id}/絵/`));
    assert.deepEqual(now, before.filter((f) => !f.startsWith(`書き出し/${c.id}/`)), `${name}: 書き出しの外が増えていない`);
  }
});

// ---- K0b-1: 使った部品の JS だけ kits/ に写す・上限 ----
// 名簿の JS(public/kits/ の本物 3 本)は使わず、にせの置き場(kitsDir)とにせの render で、上限・名前・大きさの決まりだけを確かめる(本物の 3 本は kits-k5・k6 の試験)
let sharedC = null; // サイトと部品の置き場は 1 つを使い回す(後片づけの上限 500 個のため)
let sharedKits = null;
const KIT_FILES = { carousel: 100, confetti: 200, unused: 300, ok8192: 8192, big8193: 8193, p1: 8192, p2: 8192, p3: 8192, p4: 1, q1: 8192, q2: 8192, q3: 8192, q4: 8192, one: 10, evil: 10, Up: 10, 'a.b': 10 };
function kitSetup() {
  const c = sharedC || (sharedC = setup());
  if (!sharedKits) {
    sharedKits = path.join(TMP, 'kits');
    fs.mkdirSync(sharedKits, { recursive: true });
    for (const [n, size] of Object.entries(KIT_FILES)) fs.writeFileSync(path.join(sharedKits, `${n}.js`), 'a'.repeat(size));
  }
  return { c, kitsDir: sharedKits };
}
// 1 ページ目が names・2 ページ目が names2 の script を出す
const fakeRender = (names, names2 = [], extra = {}) => () => ({
  files: {
    'index.html': `<html>${names.map((n) => `<script src="kits/${n}.js" defer></script>`).join('')}</html>`,
    'menu.html': `<html>${names2.map((n) => `<script src="kits/${n}.js" defer></script>`).join('')}</html>`,
    'style.css': 'a{}',
  },
  動きあり: false, 知らせ: [], 使う絵: [], 部品JS: [...new Set([...names, ...names2])], ...extra,
});

test('K0b-1a: 使った JS だけ kits/ に写る(使わない JS は 0 本)・中身は同じ', () => {
  const { c, kitsDir } = kitSetup();
  const r = exportSite({ store: c.store, id: c.id, render: fakeRender(['carousel'], ['confetti']), kitsDir });
  assert.equal(r.ok, true);
  assert.deepEqual(walk(path.join(c.dest, 'kits')), ['carousel.js', 'confetti.js']);
  assert.equal(read(c, 'kits/carousel.js').length, 100);
  const none = exportSite({ store: c.store, id: c.id, render: fakeRender([]), kitsDir });
  assert.ok(!none.ファイル.some((f) => f.startsWith('kits/')));
});

test('K0b-1b: ちょうど 8192 は通り、8193 は書き出し 0 件', () => {
  const ok = kitSetup();
  assert.equal(exportSite({ store: ok.c.store, id: ok.c.id, render: fakeRender(['ok8192']), kitsDir: ok.kitsDir }).ok, true);
  const bad = kitSetup();
  const fp = fingerprint(bad.c.dest);
  const r = exportSite({ store: bad.c.store, id: bad.c.id, render: fakeRender(['big8193']), kitsDir: bad.kitsDir });
  assert.equal(r.ok, false);
  assert.equal(fingerprint(bad.c.dest), fp, '断った時は 1 バイトも変わらない');
});

test('K0b-1c: 1 ページの合計は 24576 まで(3 本ちょうど OK・1 バイト超えは書き出し 0)。別ページに分かれれば足さない', () => {
  const ok = kitSetup();
  assert.equal(exportSite({ store: ok.c.store, id: ok.c.id, render: fakeRender(['p1', 'p2', 'p3']), kitsDir: ok.kitsDir }).ok, true);
  const bad = kitSetup();
  const fp = fingerprint(bad.c.dest);
  const r = exportSite({ store: bad.c.store, id: bad.c.id, render: fakeRender(['p1', 'p2', 'p3', 'p4']), kitsDir: bad.kitsDir });
  assert.equal(r.ok, false);
  assert.equal(fingerprint(bad.c.dest), fp, '断った時は 1 バイトも変わらない');
  const split = kitSetup();
  assert.equal(exportSite({ store: split.c.store, id: split.c.id, render: fakeRender(['q1', 'q2'], ['q3', 'q4']), kitsDir: split.kitsDir }).ok, true);
});

test('K0b-1d: 名前に ../ ・大文字・スラッシュが来ても写さず、書き出し 0 件(外に 1 つも書かない)', () => {
  const { c, kitsDir } = kitSetup();
  const fp = fingerprint(c.dest);
  for (const bad of ['../evil', '..', 'a/b', 'A', 'a.b', '']) {
    const r = exportSite({ store: c.store, id: c.id, render: fakeRender([], [], { 部品JS: [bad] }), kitsDir });
    assert.equal(r.ok, false, bad);
    assert.equal(fingerprint(c.dest), fp, bad);
  }
});

test('K0b-1e: 前の書き出しの kits/*.js は消さず、知らせに名前が出る。motion.js の 4KB の決まりは今のまま', () => {
  const { c, kitsDir } = kitSetup();
  exportSite({ store: c.store, id: c.id, render: fakeRender(['one']), kitsDir });
  const r = exportSite({ store: c.store, id: c.id, render: fakeRender([]), kitsDir });
  assert.ok(fs.existsSync(path.join(c.dest, 'kits', 'one.js')));
  assert.ok(r.残っているファイル.includes('kits/one.js'));
  assert.ok(r.知らせ.some((n) => n.コード === '残り' && n.場所.endsWith('kits/one.js')));
  assert.equal(MOTION_MAX, 4096);
});
