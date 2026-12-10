// W20: サイトのテンプレートを開く口(lib/templates.mjs と server.mjs の /api/templates)。
// 動かし方: node --test tests/templates-open.test.mjs   ブラウザは使わない。番号は空き番号(port 0)。書き先は 出力/_tmp/ の下だけ。
// テンプレートの本物はまだ無いので、にせのテンプレートを 出力/_tmp/ に作る(start の templatesDir で渡す)。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { stripMeta } from '../lib/strip-meta.mjs';
import { newSite, newElement, checkSite } from '../public/shared/model.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `tplopen-${process.pid}`);
const FIX = path.join(ROOT, 'tests', 'fixtures', 'public');
fs.mkdirSync(TMP, { recursive: true });
let seq = 0;
const fresh = (p) => path.join(TMP, `${p}${++seq}`);
after(() => { safeCleanTmp(TMP, { workDir: ROOT }); });

function req(port, { method = 'GET', path: p = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { const buf = Buffer.concat(chunks); resolve({ status: res.statusCode, headers: res.headers, buf, body: buf.toString('utf8') }); });
    });
    r.on('error', reject);
    if (body !== undefined) r.write(body);
    r.end();
  });
}
const SAME = (port) => ({ Origin: `http://127.0.0.1:${port}`, 'Sec-Fetch-Site': 'same-origin' });
const post = (port, p, obj, extra = {}) => req(port, { method: 'POST', path: p, body: JSON.stringify(obj), headers: { 'Content-Type': 'application/json', ...SAME(port), ...extra } });
const json = (r) => JSON.parse(r.body);

function fingerprint(dir) {
  const rows = [];
  const walk = (d, rel) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { rows.push(`D ${r}`); walk(path.join(d, e.name), r); }
      else rows.push(`F ${r} ${crypto.createHash('sha256').update(fs.readFileSync(path.join(d, e.name))).digest('hex')}`);
    }
  };
  walk(dir, '');
  return rows.join('\n');
}

// ---- 見本の絵(撮影情報つき)----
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
  const parts = [Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), pchunk('IHDR', ihdr)];
  if (withMeta) {
    parts.push(pchunk('tEXt', Buffer.from('Location\0GPSLatitude 35.68', 'latin1')));
    parts.push(pchunk('caBX', Buffer.from('C2PA-PROVENANCE-SECRET')));
  }
  parts.push(pchunk('IDAT', zlib.deflateSync(Buffer.alloc((w * 3 + 1) * h, 0x7F))));
  parts.push(pchunk('IEND', Buffer.alloc(0)));
  if (withMeta) parts.push(Buffer.from('TRAILING-SECRET'));
  return Buffer.concat(parts);
}
const SECRETS = ['GPS', 'C2PA', 'PROVENANCE', 'TRAILING-SECRET', 'Location'];
const leaks = (buf) => SECRETS.filter((s) => buf.includes(Buffer.from(s, 'latin1'))).length;

// にせのテンプレート 1 つ(絵 2 枚=撮影情報つき)を dir/<name>/ に作る
function makeTemplate(dir, name, { bad } = {}) {
  const td = path.join(dir, name);
  fs.mkdirSync(path.join(td, '絵'), { recursive: true });
  const site = newSite('にせのお店', { now: '2026-01-01T00:00:00.000Z' });
  const imgs = [makePng({ w: 3, h: 2 }), makePng({ w: 4, h: 4 })];
  site.絵 = imgs.map((b, i) => {
    const s = stripMeta(b);
    return { id: `a${i + 1}`, ファイル: `a${i + 1}.${s.ext}`, 種類: s.type, 横: s.width, 縦: s.height, バイト: s.data.length, 元の名前: `見本${i + 1}.png`, 隠す: false, 向き: s.orientation };
  });
  imgs.forEach((b, i) => fs.writeFileSync(path.join(td, '絵', site.絵[i].ファイル), b));
  const root = site.ページ[0].中身;
  const t1 = newElement(site, 'text'); t1.中身.字 = 'ようこそ';
  root.子.push(t1);
  const p1 = newElement({ ...site, ページ: [{ ...site.ページ[0], 中身: root }] }, 'image'); p1.中身.絵 = 'a1';
  root.子.push(p1);
  const p2 = { ...p1, id: 'e90', 中身: { 絵: 'a2', 説明: '' } };
  root.子.push(p2);
  assert.equal(checkSite(site).ok, true, JSON.stringify(checkSite(site).errors));
  if (bad === 'json') fs.writeFileSync(path.join(td, 'site.json'), '{こわれた');
  else if (bad === 'shape') fs.writeFileSync(path.join(td, 'site.json'), JSON.stringify({ ...site, ページ: 'x' }));
  else if (bad === 'noimg') { fs.writeFileSync(path.join(td, 'site.json'), JSON.stringify(site)); fs.renameSync(path.join(td, '絵', 'a2.png'), path.join(td, '絵', 'zz.txt')); }
  else if (bad === 'order') { site.絵[0].id = 'a2'; site.絵[1].id = 'a1'; fs.writeFileSync(path.join(td, 'site.json'), JSON.stringify(site)); }
  else if (bad === 'notimage') { fs.writeFileSync(path.join(td, 'site.json'), JSON.stringify(site)); fs.writeFileSync(path.join(td, '絵', 'a2.png'), 'これは絵ではない'); }
  else fs.writeFileSync(path.join(td, 'site.json'), JSON.stringify(site, null, 2));
  return site;
}

async function withApp(tplDir, fn) {
  const outDir = fresh('o');
  const app = await start({ port: 0, outDir, publicDir: FIX, backupEveryMs: 0, templatesDir: tplDir });
  try { await fn(app, outDir); } finally { await app.stop(); }
}
const siteIds = (out) => (fs.existsSync(path.join(out, 'サイト')) ? fs.readdirSync(path.join(out, 'サイト')) : []);
const strip = (s) => { const c = structuredClone(s); for (const k of ['id', '名前', '作った日時', '保存した日時', '保存の番号', '元のテンプレート']) delete c[k]; return c; };

test('W20-1a テンプレートを開くと写しができる: id・名前・日時・番号・元のテンプレートを除いて差 0。絵の撮影情報の残り 0。元のファイルの変化 0', async () => {
  const tdir = fresh('t');
  const tpl = makeTemplate(tdir, 'cafe');
  assert.ok(leaks(fs.readFileSync(path.join(tdir, 'cafe', '絵', 'a1.png'))) > 0, '見本の絵に撮影情報が入っている');
  const before = fingerprint(tdir);
  await withApp(tdir, async (app, out) => {
    const r = await post(app.port, '/api/templates/open', { テンプレート: 'cafe' });
    assert.equal(r.status, 201);
    const site = json(r).サイト;
    assert.match(site.id, /^[a-z0-9]{12}$/);
    assert.equal(site.元のテンプレート, 'cafe');
    assert.equal(site.保存の番号, 1);
    assert.notEqual(site.作った日時, tpl.作った日時);
    assert.equal(site.名前, 'にせのお店');
    assert.deepEqual(strip(site), strip(tpl)); // 差 0
    // ディスクの site.json も同じ・ふつうの口で開ける
    const disk = JSON.parse(fs.readFileSync(path.join(out, 'サイト', site.id, 'site.json'), 'utf8'));
    assert.deepEqual(disk, site);
    assert.equal(json(await req(app.port, { path: `/api/sites/${site.id}` })).サイト.id, site.id);
    // 絵: 撮影情報の残り 0
    for (const a of site.絵) {
      const buf = fs.readFileSync(path.join(out, 'サイト', site.id, '絵', a.ファイル));
      assert.equal(leaks(buf), 0, `${a.ファイル} に撮影情報が残っている`);
      assert.equal(buf.length, a.バイト);
    }
    // 2 回開くと別のサイト
    const r2 = json(await post(app.port, '/api/templates/open', { テンプレート: 'cafe', 名前: '自分の店' })).サイト;
    assert.notEqual(r2.id, site.id);
    assert.equal(r2.名前, '自分の店');
    assert.deepEqual(strip({ ...r2, 名前: tpl.名前 }), strip(tpl));
  });
  assert.equal(fingerprint(tdir), before, 'テンプレートのファイルが変わった'); // 元のファイルの変化 0
});

test('W20-1b 一覧: フォルダのある決まった名前だけ。空なら空', async () => {
  const tdir = fresh('t');
  await withApp(tdir, async (app) => { assert.deepEqual(json(await req(app.port, { path: '/api/templates' })).テンプレート, []); });
  makeTemplate(tdir, 'shop'); makeTemplate(tdir, 'cafe');
  fs.mkdirSync(path.join(tdir, 'other')); fs.writeFileSync(path.join(tdir, 'other', 'site.json'), '{}');
  fs.mkdirSync(path.join(tdir, 'event')); // site.json の無いフォルダ
  await withApp(tdir, async (app) => {
    const list = json(await req(app.port, { path: '/api/templates' })).テンプレート;
    assert.deepEqual(list.map((x) => x.名前), ['cafe', 'shop']);
  });
});

test('W20-1c 名簿に無い名前・道の越えは断る(何も作らない)。型の違いも断る', async () => {
  const tdir = fresh('t');
  makeTemplate(tdir, 'cafe');
  fs.mkdirSync(path.join(tdir, '..', 'evil'), { recursive: true });
  fs.writeFileSync(path.join(tdir, '..', 'evil', 'site.json'), fs.readFileSync(path.join(tdir, 'cafe', 'site.json')));
  const before = fingerprint(tdir);
  await withApp(tdir, async (app, out) => {
    for (const n of ['../evil', '..\\evil', 'cafe/../cafe', '/cafe', 'cafe/', 'CAFE', 'Cafe ', 'other', '', 'cafe\0', '%2e%2e/evil', '....//evil', 'c:/x']) {
      const r = await post(app.port, '/api/templates/open', { テンプレート: n });
      assert.equal(r.status, 404, `名前 ${JSON.stringify(n)} が通った: ${r.status}`);
    }
    for (const n of [null, 5, ['cafe'], { a: 1 }, true]) assert.equal((await post(app.port, '/api/templates/open', { テンプレート: n })).status, 404);
    assert.equal((await post(app.port, '/api/templates/open', [])).status, 400);
    assert.equal((await post(app.port, '/api/templates/open', {})).status, 404);
    assert.deepEqual(siteIds(out), []);
    // 口の守り: 出どころが違う・型が違う・GET・大きすぎる体
    const cross = await post(app.port, '/api/templates/open', { テンプレート: 'cafe' }, { Origin: 'http://evil.example', 'Sec-Fetch-Site': 'cross-site' });
    assert.ok(cross.status >= 400 && cross.status < 500); assert.deepEqual(siteIds(out), []);
    const badHost = await req(app.port, { method: 'POST', path: '/api/templates/open', body: '{"テンプレート":"cafe"}', headers: { 'Content-Type': 'application/json', Host: 'evil.example', ...SAME(app.port) } });
    assert.ok(badHost.status >= 400 && badHost.status < 500); assert.deepEqual(siteIds(out), []);
    const textType = await req(app.port, { method: 'POST', path: '/api/templates/open', body: '{"テンプレート":"cafe"}', headers: { 'Content-Type': 'text/plain', ...SAME(app.port) } });
    assert.ok(textType.status >= 400 && textType.status < 500); assert.deepEqual(siteIds(out), []);
    assert.equal((await req(app.port, { path: '/api/templates/open' })).status, 405);
    assert.equal((await post(app.port, '/api/templates', {})).status, 405);
    assert.equal((await req(app.port, { path: '/api/templates/x' })).status, 404);
    const big = await post(app.port, '/api/templates/open', { テンプレート: 'cafe', 名前: 'あ'.repeat(20000) });
    assert.ok(big.status >= 400 && big.status < 500); assert.deepEqual(siteIds(out), []);
    // 道の越えで、名簿の外のテンプレートが読まれて作られる事は無い
    assert.equal((await req(app.port, { path: '/api/templates/../evil/site.json' })).status, 404);
  });
  assert.equal(fingerprint(tdir), before);
});

test('W20-1d こわれたテンプレートは断り、何も残さない(サイトのフォルダ 0)', async () => {
  for (const bad of ['json', 'shape', 'noimg', 'order', 'notimage']) {
    const tdir = fresh('t');
    makeTemplate(tdir, 'cafe', { bad });
    const before = fingerprint(tdir);
    await withApp(tdir, async (app, out) => {
      const r = await post(app.port, '/api/templates/open', { テンプレート: 'cafe' });
      assert.equal(r.status, 422, `${bad}: ${r.status} ${r.body}`);
      assert.equal(json(r).ok, false);
      assert.deepEqual(siteIds(out), [], `${bad}: 作りかけが残った`);
      assert.deepEqual(json(await req(app.port, { path: '/api/sites' })).サイト, []);
    });
    assert.equal(fingerprint(tdir), before);
  }
  // フォルダが無い名前は 404
  await withApp(fresh('t'), async (app, out) => {
    assert.equal((await post(app.port, '/api/templates/open', { テンプレート: 'shop' })).status, 404);
    assert.deepEqual(siteIds(out), []);
  });
});

test('W20-1e 開いた写しはふつうに保存できる・.svg は出さない', async () => {
  const tdir = fresh('t');
  makeTemplate(tdir, 'cafe');
  await withApp(tdir, async (app) => {
    const site = json(await post(app.port, '/api/templates/open', { テンプレート: 'cafe' })).サイト;
    const next = structuredClone(site); next.ページ[0].名前 = '直した';
    const s = await post(app.port, `/api/sites/${site.id}/save`, { 元の番号: 1, サイト: next });
    assert.equal(s.status, 200);
    assert.equal(json(s).サイト.元のテンプレート, 'cafe');
    assert.equal(json(s).サイト.絵.length, 2);
    // 絵が見える
    assert.equal((await req(app.port, { path: `/site-img/${site.id}/a1.png` })).status, 200);
  });
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'server.mjs'), 'utf8').match(/const TYPES = \{[\s\S]*?\n\};/)[0], /\.svg/);
});
