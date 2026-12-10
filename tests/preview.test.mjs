// 単位 20 のサーバー側: 下見の口(POST /api/sites/<id>/preview)。書き出しと同じ中身を 出力/下見/<id>/ に作り、/preview/<id>/ で見る。
// 動かし方: node --test tests/preview.test.mjs   ブラウザは使わない。番号は空き番号(port 0)。書き先は 出力/_tmp/ の下だけ。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { start, PREVIEW_CSP } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { newElement } from '../public/shared/model.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `preview-${process.pid}`);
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
function listFiles(dir) {
  const out = [];
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), r); else out.push(r);
    }
  };
  walk(dir, '');
  return out.sort();
}

const CRC_T = (() => { const t = []; for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t.push(c >>> 0); } return t; })();
const crc = (b) => { let c = 0xFFFFFFFF; for (const x of b) c = CRC_T[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const pchunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, c]);
};
function makePng() {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(2, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), pchunk('IHDR', ihdr),
    pchunk('tEXt', Buffer.from('Location\0GPSLatitude 35.68', 'latin1')), pchunk('IDAT', zlib.deflateSync(Buffer.alloc(14, 0x7F))), pchunk('IEND', Buffer.alloc(0))]);
}

// 文字と絵の要素が入ったサイトを作って保存する
async function makeSite(app, 名前 = '下見の試験') {
  const id = json(await post(app.port, '/api/sites', { 名前 })).サイト.id;
  const up = await req(app.port, { method: 'POST', path: `/api/sites/${id}/assets`, body: makePng(), headers: { 'Content-Type': 'image/png', 'X-File-Name': 'a.png', ...SAME(app.port) } });
  assert.equal(up.status, 201, up.body);
  const site = json(await get(app.port, `/api/sites/${id}`)).サイト;
  const edit = structuredClone(site);
  const t = newElement(edit, 'text'); t.中身.字 = '下見の字';
  edit.ページ[0].中身.子.push(t);
  edit.ページ[0].中身.子.push(newElement(edit, 'image')); // 絵 a1
  const sv = await post(app.port, `/api/sites/${id}/save`, { 元の番号: site.保存の番号, サイト: edit });
  assert.equal(sv.status, 200, sv.body);
  return id;
}
async function withApp(fn) {
  const outDir = newOut();
  const app = await start({ port: 0, outDir, publicDir: FIX, backupEveryMs: 0 });
  try { await fn(app, outDir); } finally { await app.stop(); }
}

test('下見を作る: 出力/下見/<id>/ に、書き出しと同じ中身(差 0)ができ、/preview/<id>/ で見られる。札は sandbox つきのまま', async () => {
  await withApp(async (app, out) => {
    const id = await makeSite(app);
    const kaeBefore = fingerprint(path.join(out, 'サイト', id, '控え'));
    const r = await post(app.port, `/api/sites/${id}/preview`, {});
    assert.equal(r.status, 200, r.body);
    const b = json(r);
    assert.equal(b.ok, true);
    assert.equal(b.出力先, `出力/下見/${id}`);
    assert.equal(b.見る道, `/preview/${id}/`);
    assert.ok(b.ファイル.includes('index.html') && b.ファイル.includes('style.css'));
    assert.equal(b.絵の数, 1);
    assert.equal(b.控え, null, '下見では控えを取らない');
    assert.equal(fingerprint(path.join(out, 'サイト', id, '控え')), kaeBefore, '控えの数も中身も増えない');
    // 見られる
    const page = await get(app.port, b.見る道);
    assert.equal(page.status, 200);
    assert.match(page.body, /下見の字/);
    assert.equal(page.headers['content-security-policy'], PREVIEW_CSP);
    assert.match(page.headers['content-security-policy'], /sandbox allow-scripts$/);
    assert.equal((await get(app.port, `/preview/${id}/style.css`)).status, 200);
    assert.equal((await get(app.port, `/preview/${id}/img/a1.png`)).status, 200);
    // 書き出しと同じ(差 0): ファイルの名前も中身も
    const ex = await post(app.port, `/api/sites/${id}/export`, {});
    assert.equal(ex.status, 200, ex.body);
    const pv = path.join(out, '下見', id);
    const exd = path.join(out, '書き出し', id);
    assert.deepEqual(listFiles(pv), listFiles(exd));
    for (const f of listFiles(exd)) assert.deepEqual(fs.readFileSync(path.join(pv, f)), fs.readFileSync(path.join(exd, f)), f);
    // 絵の撮影情報は下見にも出ない
    assert.equal(fs.readFileSync(path.join(pv, 'img', 'a1.png')).includes(Buffer.from('GPSLatitude')), false);
    // 書く場所は 出力/下見/<id>/ だけ(出力の直下は サイト・下見・書き出し の 3 つ)
    assert.deepEqual(fs.readdirSync(out).sort(), ['サイト', '下見', '書き出し']);
  });
});

test('下見を作る: GET は何も書かない(404)・同じ下見を作り直しても同じ・サイトのファイルは変わらない', async () => {
  await withApp(async (app, out) => {
    const id = await makeSite(app);
    const siteBefore = fingerprint(path.join(out, 'サイト'));
    assert.equal((await get(app.port, `/api/sites/${id}/preview`)).status, 404);
    assert.equal((await get(app.port, `/preview/${id}/`)).status, 404, '作る前は見えない');
    assert.equal(fs.existsSync(path.join(out, '下見')), false, 'GET では 下見/ もできない');
    assert.equal((await post(app.port, `/api/sites/${id}/preview`, {})).status, 200);
    const once = fingerprint(path.join(out, '下見'));
    assert.equal((await post(app.port, `/api/sites/${id}/preview`, {})).status, 200);
    assert.equal(fingerprint(path.join(out, '下見')), once);
    assert.equal(fingerprint(path.join(out, 'サイト')), siteBefore, '下見はサイトを書きかえない');
  });
});

test('下見を作る: 悪い見本(形の違う id・無いサイト・こわれた site.json・形の合わない site.json)は断り、下見を書かない', async () => {
  await withApp(async (app, out) => {
    const id = await makeSite(app);
    for (const bad of ['..', '%2e%2e', 'AAAAAAAAAAAA', 'abc', 'zzzzzzzzzzzz']) {
      assert.equal((await post(app.port, `/api/sites/${bad}/preview`, {})).status, 404, bad);
    }
    fs.writeFileSync(path.join(out, 'サイト', id, 'site.json'), '{こわれた');
    const r = await post(app.port, `/api/sites/${id}/preview`, {});
    assert.equal(r.status, 422, r.body);
    fs.writeFileSync(path.join(out, 'サイト', id, 'site.json'), JSON.stringify({ 形の版: 1, id }));
    assert.equal((await post(app.port, `/api/sites/${id}/preview`, {})).status, 422);
    assert.equal(fs.existsSync(path.join(out, '下見')), false);
  });
});

test('下見の中の JS から保存の口へ POST しても通らない: 出どころ null の POST は、保存・絵・隠す・下見・書き出し・新しい名前の口のどれも 403 で、何も書かない', async () => {
  await withApp(async (app, out) => {
    const id = await makeSite(app);
    assert.equal((await post(app.port, `/api/sites/${id}/preview`, {})).status, 200);
    const base = fingerprint(out);
    const site = json(await get(app.port, `/api/sites/${id}`)).サイト;
    // 下見の札に sandbox があるので、下見のページの出どころは null になる。その出どころからの POST を送る
    const csp = (await get(app.port, `/preview/${id}/`)).headers['content-security-policy'];
    assert.match(csp, /(^|; )sandbox allow-scripts$/);
    const sends = [
      ['save', { 元の番号: site.保存の番号, サイト: site }],
      ['preview', {}], ['export', {}], ['opened', {}], ['save-as-new', { サイト: site }],
      ['assets/a1/hide', { 隠す: true }],
    ];
    for (const origin of ['null', 'http://null', 'file://']) {
      for (const [p, body] of sends) {
        const r = await req(app.port, { method: 'POST', path: `/api/sites/${id}/${p}`, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', Origin: origin, 'Sec-Fetch-Site': 'same-origin' } });
        assert.equal(r.status, 403, `${origin} ${p}`);
      }
      const up = await req(app.port, { method: 'POST', path: `/api/sites/${id}/assets`, body: makePng(), headers: { 'Content-Type': 'image/png', Origin: origin } });
      assert.equal(up.status, 403, `${origin} assets`);
    }
    assert.equal(fingerprint(out), base);
  });
});

// ---- 指摘 1(区切り 3 の安全点検): 出どころ null の下見のページが、自分の css・絵・js・ほかのページを読める。守りは下見の GET の 1 か所だけ開ける ----
// ブラウザが、下見のページ(出どころ null)から送る頼みの形(ブラウザの本物の台本は tests/preview-browser.mjs)
const FROM_PREVIEW = (dest, mode = 'no-cors') => ({ 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': mode, 'Sec-Fetch-Dest': dest });

test('下見の GET: 出どころ null のページからの css・絵・ほかのページの読みこみは 200(CORP はこの道だけ cross-origin・札は sandbox つきのまま)', async () => {
  await withApp(async (app) => {
    const id = await makeSite(app);
    assert.equal((await post(app.port, `/api/sites/${id}/preview`, {})).status, 200);
    for (const [p, dest, mode, type] of [
      [`/preview/${id}/style.css`, 'style', 'no-cors', /text\/css/],
      [`/preview/${id}/img/a1.png`, 'image', 'no-cors', /image\/png/],
      [`/preview/${id}/`, 'document', 'navigate', /text\/html/],
      [`/preview/${id}/index.html`, 'document', 'navigate', /text\/html/],
    ]) {
      const r = await req(app.port, { path: p, headers: FROM_PREVIEW(dest, mode) });
      assert.equal(r.status, 200, p);
      assert.match(r.headers['content-type'], type, p);
      assert.equal(r.headers['cross-origin-resource-policy'], 'cross-origin', `${p} の CORP`);
      assert.equal(r.headers['content-security-policy'], PREVIEW_CSP, `${p} の札`);
      assert.match(r.headers['content-security-policy'], /(^|; )sandbox allow-scripts$/);
      assert.equal(r.headers['x-content-type-options'], 'nosniff');
    }
    assert.equal((await get(app.port, `/preview/${id}/style.css`)).status, 200);
    assert.equal((await get(app.port, '/')).headers['cross-origin-resource-policy'], 'same-origin');
    assert.equal((await get(app.port, '/api/sites')).headers['cross-origin-resource-policy'], 'same-origin');
  });
});

test('下見の GET の開け方は最小: 下見以外の GET は、よその出どころからは 403(道具の画面・API・絵の道・窓)。形の違う下見の頼みも 403', async () => {
  await withApp(async (app) => {
    const id = await makeSite(app);
    assert.equal((await post(app.port, `/api/sites/${id}/preview`, {})).status, 200);
    const others = ['/', '/index.html', '/canvas.html', '/canvas-agent.js', '/app.js', '/api/sites', `/api/sites/${id}`, `/api/sites/${id}/backups`, `/site-img/${id}/a1.png`, `/previewx/${id}/`, `/preview/${id}`, '/preview/', '/preview/ABCDEFGHIJKL/'];
    for (const p of others) {
      for (const h of [FROM_PREVIEW('style'), FROM_PREVIEW('document', 'navigate'), { Origin: 'http://evil.example', 'Sec-Fetch-Site': 'cross-site' }, { 'Sec-Fetch-Site': 'cross-site' }]) {
        const r = await req(app.port, { path: p, headers: h });
        assert.equal(r.status, 403, `${p} ${JSON.stringify(h)}`);
        assert.equal(r.body, 'cross site');
      }
    }
    // 下見の道でも、形が違えば開けない: CORS で読む頼み(Origin つき・mode が cors)・frame・embed・object・不明な種類・same-site の no-cors
    for (const h of [
      { Origin: 'http://evil.example', 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Dest': 'empty' },
      { Origin: 'null', 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'style' },
      { Origin: 'http://evil.example', 'Sec-Fetch-Site': 'cross-site' },
      { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'iframe' },
      { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'embed' },
      { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'object' },
      { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'no-cors' },
      { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'websocket', 'Sec-Fetch-Dest': 'empty' },
      { 'Sec-Fetch-Site': 'same-site', 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'style' },
    ]) {
      const r = await req(app.port, { path: `/preview/${id}/style.css`, headers: h });
      assert.equal(r.status, 403, JSON.stringify(h));
    }
  });
});

test('下見の GET でも、Host がちがう・中継の印がある頼みは断る。書きかえる頼み(POST ほか)は、下見の道でも今までどおり 403', async () => {
  await withApp(async (app) => {
    const id = await makeSite(app);
    assert.equal((await post(app.port, `/api/sites/${id}/preview`, {})).status, 200);
    const hdr = FROM_PREVIEW('style');
    for (const host of ['evil.example', `evil.example:${app.port}`, `127.0.0.1:${app.port + 1}`]) {
      const r = await req(app.port, { path: `/preview/${id}/style.css`, headers: { ...hdr, Host: host } });
      assert.equal(r.status, 400, `Host=${host}`);
      assert.equal(r.body, 'bad host');
    }
    assert.equal((await req(app.port, { path: `/preview/${id}/style.css`, headers: { ...hdr, Host: `localhost:${app.port}` } })).status, 200, 'localhost:番号 はよい');
    for (const h of ['X-Forwarded-For', 'X-Forwarded-Host', 'Forwarded', 'Via', 'X-Real-IP']) {
      const r = await req(app.port, { path: `/preview/${id}/style.css`, headers: { ...hdr, [h]: 'x' } });
      assert.equal(r.status, 400, h);
    }
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      for (const h of [{ ...hdr, Origin: 'http://evil.example' }, { ...hdr, Origin: 'null' }, hdr]) {
        const r = await req(app.port, { method, path: `/preview/${id}/style.css`, headers: h });
        assert.equal(r.status, 403, `${method} ${JSON.stringify(h)}`);
      }
    }
    assert.equal((await req(app.port, { method: 'POST', path: `/preview/${id}/style.css`, headers: SAME(app.port) })).status, 405);
  });
});

test('下見の道の抜け(../・2 回デコード・.json・フォルダの外)は、下見のページの形の頼みでも 404。道具の画面や API は出ない', async () => {
  await withApp(async (app, out) => {
    const id = await makeSite(app);
    assert.equal((await post(app.port, `/api/sites/${id}/preview`, {})).status, 200);
    fs.writeFileSync(path.join(out, '下見', id, 'secret.json'), '{"ひみつ":1}');
    fs.writeFileSync(path.join(out, '下見', 'note.txt'), 'ひみつ');
    const paths = [
      `/preview/${id}/../../api/sites`, `/preview/${id}/%2e%2e/%2e%2e/api/sites`, `/preview/${id}/%252e%252e/%252e%252e/app.js`,
      `/preview/${id}/..%2f..%2fnote.txt`, `/preview/${id}/..%5c..%5cnote.txt`, `/preview/${id}/%2e%2e%2f%2e%2e%2f${encodeURIComponent("サイト")}/${id}/site.json`,
      `/preview/${id}/secret.json`, `/preview/${id}/SECRET.JSON`, `/preview/${id}/secret%2ejson`, `/preview/${id}/secret%252ejson`,
      `/preview/${id}/img/../../../${encodeURIComponent("サイト")}/${id}/site.json`, `/preview/${id}/style.css/..%2fsecret.json`, `/preview/${id}/nul.json`,
    ];
    for (const p of paths) {
      for (const h of [FROM_PREVIEW('style'), FROM_PREVIEW('document', 'navigate'), {}]) {
        const r = await req(app.port, { path: p, headers: h });
        assert.ok([404, 400].includes(r.status), `${p} → ${r.status}`);
        assert.doesNotMatch(r.body, /ひみつ|形の版/, p);
      }
    }
    assert.equal((await req(app.port, { path: `/preview/${id}/secret.json`, headers: FROM_PREVIEW('script') })).status, 404);
  });
});
