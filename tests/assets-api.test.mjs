// 単位 16 のサーバー側: 絵の口(受け取り・隠す/戻す)と、「新しいサイトとして残す」「控えから開く」で絵が持ち越される所。
// 動かし方: node --test tests/assets-api.test.mjs   ブラウザは使わない。番号は空き番号(port 0)。書き先は 出力/_tmp/ の下だけ。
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

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `assetsapi-${process.pid}`);
const FIX = path.join(ROOT, 'tests', 'fixtures', 'public');
fs.mkdirSync(TMP, { recursive: true });
let seq = 0;
const newOut = () => path.join(TMP, `o${++seq}`);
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
const upload = (port, id, buf, { name, type = 'application/octet-stream', headers = {} } = {}) => req(port, {
  method: 'POST', path: `/api/sites/${id}/assets`, body: buf,
  headers: { ...(type ? { 'Content-Type': type } : {}), ...(name !== undefined ? { 'X-File-Name': encodeURIComponent(name) } : {}), ...SAME(port), ...headers },
});
const get = (port, p) => req(port, { path: p });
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

// ---- 見本の絵(バイトから作る。位置・来歴つき)----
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
    parts.push(pchunk('tIME', Buffer.from([7, 232, 12, 7, 5, 0, 0])));
  }
  parts.push(pchunk('IDAT', zlib.deflateSync(Buffer.alloc((w * 3 + 1) * h, 0x7F))));
  parts.push(pchunk('IEND', Buffer.alloc(0)));
  parts.push(Buffer.from('TRAILING-SECRET'));
  return Buffer.concat(parts);
}
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const seg = (marker, data) => Buffer.concat([Buffer.from([0xFF, marker]), u16(data.length + 2), data]);
function makeJpeg({ w = 64, h = 48 } = {}) {
  return Buffer.concat([
    Buffer.from([0xFF, 0xD8]),
    seg(0xE0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')),
    seg(0xE1, Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>GPSLatitude 35</x:xmpmeta>', 'latin1')),
    seg(0xFE, Buffer.from('comment-with-place', 'latin1')),
    seg(0xDB, Buffer.alloc(65, 1)),
    seg(0xC0, Buffer.concat([Buffer.from([8]), u16(h), u16(w), Buffer.from([1, 1, 0x11, 0])])),
    seg(0xDA, Buffer.from([1, 1, 0, 0, 63, 0])),
    Buffer.from([0x12, 0x34, 0x56, 0x78, 0xFF, 0xD9]),
  ]);
}
const has = (buf, s) => buf.includes(Buffer.from(s, 'latin1'));
const SECRETS = ['GPS', 'C2PA', 'PROVENANCE', 'TRAILING-SECRET', 'Location', 'xmpmeta', 'comment-with-place'];

async function withApp(fn) {
  const outDir = newOut();
  const app = await start({ port: 0, outDir, publicDir: FIX, backupEveryMs: 0 });
  try {
    const id = json(await post(app.port, '/api/sites', { 名前: '絵の試験' })).サイト.id;
    await fn(app, outDir, id);
  } finally { await app.stop(); }
}
const siteJson = (out, id) => JSON.parse(fs.readFileSync(path.join(out, 'サイト', id, 'site.json'), 'utf8'));
const assetDir = (out, id) => path.join(out, 'サイト', id, '絵');

test('絵を受け取る(1): PNG・JPEG が 201。撮影情報と来歴が外れて保存され、元のバイトはどこにも無い。名簿だけが変わる(ページ・保存の番号はそのまま)', async () => {
  await withApp(async (app, out, id) => {
    const before = siteJson(out, id);
    const png = makePng();
    const r = await upload(app.port, id, png, { name: '店の写真.png', type: 'image/png' });
    assert.equal(r.status, 201, r.body);
    const b = json(r);
    assert.equal(b.ok, true);
    assert.equal(b.絵.id, 'a1');
    assert.equal(b.絵.ファイル, 'a1.png');
    assert.equal(b.絵.元の名前, '店の写真.png');
    assert.equal(b.絵.隠す, false);
    assert.ok(b.外した数 >= 3, `外した数 ${b.外した数}`);
    assert.match(b.知らせ, /撮影情報を外しました/);
    assert.equal(b.見る道, `/site-img/${id}/a1.png`);
    assert.deepEqual(b.絵の一覧.map((x) => x.id), ['a1']);
    const saved = fs.readFileSync(path.join(assetDir(out, id), 'a1.png'));
    for (const s of SECRETS) assert.equal(has(saved, s), false, `${s} が残っている`);
    assert.notDeepEqual(saved, png);
    assert.equal(saved.length, b.絵.バイト);
    // 返す絵も同じ(外した後のバイト)
    const img = await get(app.port, b.見る道);
    assert.equal(img.status, 200);
    assert.deepEqual(img.buf, saved);
    // 名簿だけが変わった
    const after = siteJson(out, id);
    assert.deepEqual(after.絵, b.絵の一覧);
    assert.equal(after.保存の番号, before.保存の番号);
    assert.equal(after.保存した日時, before.保存した日時);
    assert.deepEqual({ ...after, 絵: 0 }, { ...before, 絵: 0 });
    // 2 枚目(JPEG)は a2
    const r2 = await upload(app.port, id, makeJpeg(), { name: 'x.jpg', type: 'image/jpeg' });
    assert.equal(r2.status, 201, r2.body);
    assert.equal(json(r2).絵.ファイル, 'a2.jpg');
    assert.deepEqual(fs.readdirSync(assetDir(out, id)).sort(), ['a1.png', 'a2.jpg']);
    // 絵を足したあと、前の番号のままの保存が通る(絵の口が保存の番号を動かさない)。保存しても絵は消えない
    const site = json(await get(app.port, `/api/sites/${id}`)).サイト;
    const sv = await post(app.port, `/api/sites/${id}/save`, { 元の番号: before.保存の番号, サイト: { ...site, 絵: [] } });
    assert.equal(sv.status, 200, sv.body);
    assert.deepEqual(json(sv).サイト.絵.map((x) => x.id), ['a1', 'a2']);
  });
});

test('絵を受け取る(2): 悪い見本(SVG・HTML・名前だけ png のにせ物・空・文字の種類)は断り、1 バイトも書かない', async () => {
  await withApp(async (app, out, id) => {
    const base = fingerprint(out);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const html = Buffer.from('<!doctype html><script>alert(1)</script>');
    const cases = [
      ['SVG', svg, { name: 'a.svg', type: 'image/svg+xml' }, 415],
      ['SVG(名前だけ png)', svg, { name: 'a.png', type: 'image/png' }, 415],
      ['HTML(名前だけ png)', html, { name: 'a.png', type: 'image/png' }, 415],
      ['HTML(文字の種類)', html, { name: 'a.html', type: 'text/html' }, 415],
      ['JSON の種類で絵を送る', makePng(), { name: 'a.png', type: 'application/json' }, 415],
      ['空', Buffer.alloc(0), { name: 'a.png', type: 'image/png' }, 400],
      ['ただの文字', Buffer.from('hello'), { name: 'a.png' }, 415],
      ['PNG の頭だけ', Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), { name: 'a.png' }, 400],
    ];
    for (const [label, buf, opt, want] of cases) {
      const r = await upload(app.port, id, buf, opt);
      assert.equal(r.status, want, `${label}: ${r.status} ${r.body}`);
      assert.equal(json(r).ok, false, label);
    }
    assert.equal(fingerprint(out), base, '断った後に 1 バイトも増えていない');
    assert.equal(fs.existsSync(assetDir(out, id)), false);
  });
});

test('絵を受け取る(3): 10MB の線。長さを先に言う送り方は体を読む前に断る・長さを言わない送り方も超えた所で断る・ちょうど 10MB は大きさでは断らない', async () => {
  await withApp(async (app, out, id) => {
    const base = fingerprint(out);
    const LIM = 10 * 1024 * 1024;
    // (a) Content-Length が 10MB+1: 体を送り始める前に 413 が返る(体は数バイトしか送らない)
    const early = await new Promise((resolve, reject) => {
      const r = http.request({ host: '127.0.0.1', port: app.port, method: 'POST', path: `/api/sites/${id}/assets`,
        headers: { Host: `127.0.0.1:${app.port}`, 'Content-Type': 'application/octet-stream', 'Content-Length': String(LIM + 1), ...SAME(app.port) } }, (res) => {
        const ch = []; res.on('data', (c) => ch.push(c)); res.on('end', () => { resolve({ status: res.statusCode, body: Buffer.concat(ch).toString('utf8') }); r.destroy(); });
      });
      r.on('error', (e) => { if (e.code !== 'ECONNRESET') reject(e); });
      r.write(Buffer.from('abc')); // 体はこれだけ。end しない
    });
    assert.equal(early.status, 413);
    assert.match(json(early).message, /10MB/);
    // (b) 長さを言わない(chunked)10MB+1: 413
    const chunked = await new Promise((resolve, reject) => {
      const r = http.request({ host: '127.0.0.1', port: app.port, method: 'POST', path: `/api/sites/${id}/assets`,
        headers: { Host: `127.0.0.1:${app.port}`, 'Content-Type': 'application/octet-stream', 'Transfer-Encoding': 'chunked', ...SAME(app.port) } }, (res) => {
        const ch = []; res.on('data', (c) => ch.push(c)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(ch).toString('utf8') }));
      });
      r.on('error', reject);
      r.write(Buffer.alloc(LIM, 1)); r.end(Buffer.alloc(1, 1));
    });
    assert.equal(chunked.status, 413);
    // (c) ちょうど 10MB(絵ではない中身): 大きさの 413 ではなく、種類の 415 で断る
    const exact = await upload(app.port, id, Buffer.alloc(LIM, 1), { name: 'a.png', type: 'image/png' });
    assert.equal(exact.status, 415);
    assert.equal(fingerprint(out), base);
  });
});

test('絵を受け取る(4): 出どころ null・よその出どころ・出どころなしの POST は 403 で、何も書かない。GET は 404 で何も書かない', async () => {
  await withApp(async (app, out, id) => {
    const base = fingerprint(out);
    const png = makePng();
    for (const h of [{ Origin: 'null' }, { Origin: 'http://evil.example' }, { Origin: undefined }]) {
      const hh = { 'Content-Type': 'image/png', ...SAME(app.port), ...h };
      for (const k of Object.keys(hh)) if (hh[k] === undefined) delete hh[k];
      const r = await req(app.port, { method: 'POST', path: `/api/sites/${id}/assets`, body: png, headers: hh });
      assert.equal(r.status, 403, JSON.stringify(h));
      const r2 = await req(app.port, { method: 'POST', path: `/api/sites/${id}/assets/a1/hide`, body: '{"隠す":true}', headers: { ...hh, 'Content-Type': 'application/json' } });
      assert.equal(r2.status, 403, JSON.stringify(h));
    }
    assert.equal((await get(app.port, `/api/sites/${id}/assets`)).status, 404);
    assert.equal((await get(app.port, `/api/sites/${id}/assets/a1/hide`)).status, 404);
    assert.equal(fingerprint(out), base);
  });
});

test('絵を受け取る(5): 人が入れた名前は道に使わない(../・\\・制御文字)・こわれた名前の頭でも止まらない・形の違う id と無いサイトは断る', async () => {
  await withApp(async (app, out, id) => {
    const r = await upload(app.port, id, makePng(), { name: '../../わるい\\..\\x<script>\u202e.png', type: 'image/png' });
    assert.equal(r.status, 201, r.body);
    const rec = json(r).絵;
    assert.equal(rec.ファイル, 'a1.png');
    assert.doesNotMatch(rec.元の名前, /[\\/\u202e]/);
    assert.deepEqual(fs.readdirSync(path.join(out, 'サイト', id)).sort(), ['site.json', '絵']);
    assert.deepEqual(fs.readdirSync(out), ['サイト']);
    assert.equal(fs.existsSync(path.join(ROOT, '出力', 'わるい')), false);
    // こわれた % の名前の頭
    const bad = await req(app.port, { method: 'POST', path: `/api/sites/${id}/assets`, body: makePng(), headers: { 'Content-Type': 'image/png', 'X-File-Name': '%E3%81', ...SAME(app.port) } });
    assert.equal(bad.status, 201, bad.body);
    assert.equal(json(bad).絵.元の名前, '');
    // 形の違う id・無いサイト
    const base = fingerprint(out);
    for (const bid of ['..', 'AAAAAAAAAAAA', 'abc', 'zzzzzzzzzzzz']) {
      const x = await upload(app.port, bid, makePng(), { name: 'a.png' });
      assert.equal(x.status, 404, bid);
    }
    assert.equal(fingerprint(out), base);
  });
});

test('絵を受け取る(6): こわれた site.json には書かない・絵が 500 枚あれば 413 で、ファイルも増えない', async () => {
  await withApp(async (app, out, id) => {
    // 500 枚の名簿(ファイルは無くてよい)
    const s = siteJson(out, id);
    s.絵 = Array.from({ length: 500 }, (_, i) => ({ id: `a${i + 1}`, ファイル: `a${i + 1}.png`, 種類: 'image/png', 横: 1, 縦: 1, バイト: 1, 元の名前: 'x.png', 隠す: false, 向き: 1 }));
    fs.writeFileSync(path.join(out, 'サイト', id, 'site.json'), JSON.stringify(s));
    const base = fingerprint(out);
    const r = await upload(app.port, id, makePng(), { name: 'a.png', type: 'image/png' });
    assert.equal(r.status, 413, r.body);
    assert.equal(fingerprint(out), base);
    // こわれた site.json
    fs.writeFileSync(path.join(out, 'サイト', id, 'site.json'), '{こわれた');
    const base2 = fingerprint(out);
    const r2 = await upload(app.port, id, makePng(), { name: 'a.png', type: 'image/png' });
    assert.equal(r2.status, 422, r2.body);
    const r3 = await post(app.port, `/api/sites/${id}/assets/a1/hide`, { 隠す: true });
    assert.equal(r3.status, 422, r3.body);
    assert.equal(fingerprint(out), base2);
  });
});

test('隠す・戻す: ファイルは消さず、名簿の「隠す」だけが変わる。隠した絵も /site-img/ で出る【案】。形の違う頼み・無い絵は断る', async () => {
  await withApp(async (app, out, id) => {
    const up = json(await upload(app.port, id, makePng(), { name: 'a.png', type: 'image/png' }));
    const file = path.join(assetDir(out, id), 'a1.png');
    const bytes = fs.readFileSync(file);
    const h = await post(app.port, `/api/sites/${id}/assets/a1/hide`, { 隠す: true });
    assert.equal(h.status, 200, h.body);
    assert.equal(json(h).絵.隠す, true);
    assert.equal(json(h).絵の一覧[0].隠す, true);
    assert.equal(siteJson(out, id).絵[0].隠す, true);
    assert.deepEqual(fs.readFileSync(file), bytes, 'ファイルは残っている・同じ中身');
    assert.deepEqual((await get(app.port, up.見る道)).buf, bytes, '隠した絵も、戻す画面のために出る');
    const back = await post(app.port, `/api/sites/${id}/assets/a1/hide`, { 隠す: false });
    assert.equal(json(back).絵.隠す, false);
    assert.equal(siteJson(out, id).絵[0].隠す, false);
    // 同じ値をもう一度送っても同じ
    assert.equal((await post(app.port, `/api/sites/${id}/assets/a1/hide`, { 隠す: false })).status, 200);
    // 悪い見本
    const base = fingerprint(out);
    for (const body of [{}, { 隠す: 'true' }, { 隠す: 1 }, { 隠す: null }, []]) {
      assert.equal((await post(app.port, `/api/sites/${id}/assets/a1/hide`, body)).status, 400, JSON.stringify(body));
    }
    assert.equal((await post(app.port, `/api/sites/${id}/assets/a99/hide`, { 隠す: true })).status, 404);
    assert.equal((await post(app.port, `/api/sites/${id}/assets/..%2Fa1/hide`, { 隠す: true })).status, 404);
    assert.equal((await post(app.port, `/api/sites/${id}/assets/AAAA/hide`, { 隠す: true })).status, 404);
    assert.equal((await req(app.port, { method: 'POST', path: `/api/sites/${id}/assets/a1/hide`, body: '{"隠す":true}', headers: { 'Content-Type': 'text/plain', ...SAME(app.port) } })).status, 415);
    assert.equal(fingerprint(out), base, '断った後は何も変わらない');
  });
});

test('新しいサイトとして残す: 形は画面が送った物・絵の名簿とファイルは元のサイトの物が持ち越される(画面が送った絵は見ない)。元のサイトは変わらない', async () => {
  await withApp(async (app, out, id) => {
    json(await upload(app.port, id, makePng(), { name: 'a.png', type: 'image/png' }));
    json(await upload(app.port, id, makeJpeg(), { name: 'b.jpg', type: 'image/jpeg' }));
    await post(app.port, `/api/sites/${id}/assets/a2/hide`, { 隠す: true });
    const src = json(await get(app.port, `/api/sites/${id}`)).サイト;
    const tab = { ...src, 名前: '直した名前', 絵: [{ id: 'a9', ファイル: '../../x.png', 種類: 'image/png', 横: 1, 縦: 1, バイト: 1, 元の名前: 'x', 隠す: false, 向き: 1 }] };
    const srcPrint = fingerprint(path.join(out, 'サイト', id));
    const r = await post(app.port, `/api/sites/${id}/save-as-new`, { サイト: tab });
    assert.equal(r.status, 201, r.body);
    const n = json(r).サイト;
    assert.notEqual(n.id, id);
    assert.equal(n.保存の番号, 1);
    assert.equal(n.名前, '直した名前(このタブの形)', '名前を送らなければ、画面が送った名前に「(このタブの形)」');
    assert.deepEqual(n.絵, src.絵, '名簿は元のサイトの物(隠すの印も同じ)');
    assert.equal(json(r).写せなかった絵, 0);
    for (const a of src.絵) {
      assert.deepEqual(fs.readFileSync(path.join(assetDir(out, n.id), a.ファイル)), fs.readFileSync(path.join(assetDir(out, id), a.ファイル)), a.ファイル);
    }
    assert.deepEqual(siteJson(out, n.id), n);
    assert.equal(fingerprint(path.join(out, 'サイト', id)), srcPrint, '元のサイトは 1 バイトも変わらない');
    assert.deepEqual(fs.readdirSync(out), ['サイト']);
    assert.equal(fs.readdirSync(path.join(out, 'サイト')).length, 2);
    // 新しいサイトとして開ける・絵が /site-img/ で出る
    assert.equal((await get(app.port, `/api/sites/${n.id}`)).status, 200);
    assert.equal((await get(app.port, `/site-img/${n.id}/a1.png`)).status, 200);
    // 名前を送ればその名前・60 字を超える名前は切る
    const r1 = await post(app.port, `/api/sites/${id}/save-as-new`, { サイト: tab, 名前: '決めた名前' });
    assert.equal(json(r1).サイト.名前, '決めた名前');
    const r2 = await post(app.port, `/api/sites/${id}/save-as-new`, { サイト: tab, 名前: 'あ'.repeat(70) });
    assert.equal(r2.status, 201, r2.body);
    assert.equal(Array.from(json(r2).サイト.名前).length, 60);
  });
});

test('新しいサイトとして残す: 悪い見本(形が違う・id が違う・元が無い・出どころ null)は断り、何も書かない', async () => {
  await withApp(async (app, out, id) => {
    const src = json(await get(app.port, `/api/sites/${id}`)).サイト;
    const base = fingerprint(out);
    assert.equal((await post(app.port, `/api/sites/${id}/save-as-new`, { サイト: { ...src, ページ: 'x' } })).status, 400);
    assert.equal((await post(app.port, `/api/sites/${id}/save-as-new`, { サイト: 5 })).status, 400);
    assert.equal((await post(app.port, `/api/sites/${id}/save-as-new`, {})).status, 400);
    assert.equal((await post(app.port, `/api/sites/${id}/save-as-new`, [])).status, 400);
    assert.equal((await post(app.port, `/api/sites/zzzzzzzzzzzz/save-as-new`, { サイト: src })).status, 404);
    assert.equal((await post(app.port, `/api/sites/..%2f../save-as-new`, { サイト: src })).status, 404);
    assert.equal((await post(app.port, `/api/sites/${id}/save-as-new`, { サイト: src }, { Origin: 'null' })).status, 403);
    assert.equal((await get(app.port, `/api/sites/${id}/save-as-new`)).status, 404);
    assert.equal(fingerprint(out), base);
  });
});

test('控えから開く: 絵つきのサイトの控えを開くと、新しいサイトに絵の名簿とファイルが持ち越される', async () => {
  await withApp(async (app, out, id) => {
    json(await upload(app.port, id, makePng(), { name: 'a.png', type: 'image/png' }));
    assert.equal((await post(app.port, `/api/sites/${id}/opened`, {})).status, 200); // 開いた時の控えが 1 つできる(絵つき)
    const list = json(await get(app.port, `/api/sites/${id}/backups`)).控え;
    assert.ok(list.length >= 1);
    const r = await post(app.port, `/api/sites/${id}/backups/${list[0].名前}/open-as-new`, {});
    assert.equal(r.status, 201, r.body);
    const n = json(r).サイト;
    assert.notEqual(n.id, id);
    assert.deepEqual(n.絵.map((a) => a.ファイル), ['a1.png']);
    assert.deepEqual(fs.readFileSync(path.join(assetDir(out, n.id), 'a1.png')), fs.readFileSync(path.join(assetDir(out, id), 'a1.png')));
    assert.equal((await get(app.port, `/site-img/${n.id}/a1.png`)).status, 200);
  });
});
