// 単位 N0a: 置き場のまね(tests/net-okiba.mjs)の試験。動かし方: node --test tests/net-okiba.test.mjs
// ブラウザは使わない。番号は空き番号(0)。書き先は 出力/_tmp/ の下だけ。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startOkiba, parseHeaders, matchPath } from './net-okiba.mjs';
import { safeCleanTmp } from './_片づけ.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `net-okiba-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
let seq = 0;
const opened = [];
after(async () => {
  for (const o of opened) await o.close();
  safeCleanTmp(TMP, { workDir: ROOT });
});

// 見本の置き場: web/ が配る所。s?/secret.txt は配る所の外(抜け道で出てはいけない物)
function make(files, headersText) {
  const base = path.join(TMP, `s${++seq}`);
  const web = path.join(base, 'web');
  fs.mkdirSync(web, { recursive: true });
  fs.writeFileSync(path.join(base, 'secret.txt'), 'TOP-SECRET');
  for (const [n, c] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(web, n)), { recursive: true });
    fs.writeFileSync(path.join(web, n), c);
  }
  if (headersText !== undefined) fs.writeFileSync(path.join(web, '_headers'), headersText);
  return web;
}
async function open(files, headersText) {
  const o = await startOkiba(make(files, headersText));
  opened.push(o);
  return o;
}
function get(o, p, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: o.port, method, path: p, headers: { Host: `127.0.0.1:${o.port}`, ...headers } }, (res) => {
      const bufs = [];
      res.on('data', (d) => bufs.push(d));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(bufs).toString('utf8') }));
    });
    r.on('error', reject);
    r.end();
  });
}

const HEADERS = [
  '# 見本', '/*', '  X-Content-Type-Options: nosniff', '  Cache-Control: no-cache', '',
  '/about.html', '/about', "  Content-Security-Policy: default-src 'self'", '  X-Frame-Options: DENY', '',
  '/v4/*', '  X-Extra: one', '',
].join('\n');
const SITE = { 'index.html': '<h1>top</h1>', 'about.html': '<h1>about</h1>', '404.html': '<h1>nf</h1>', 'v4/index.html': '<h1>v4</h1>', 'app.js': 'var a=1;', 'img/a.png': 'x' };

test('1 札の読み取り: 道・札・コメント・外す印', () => {
  const r = parseHeaders('# c\n/a\n  A: 1\n  B: x: y\n  ! C\n\n/b/*\n  D: 2\n');
  assert.equal(r.length, 2);
  assert.deepEqual(r[0].set, [['A', '1'], ['B', 'x: y']]);
  assert.deepEqual(r[0].unset, ['c']);
  assert.equal(r[1].path, '/b/*');
});

test('2 道の一致: * は「/」も含む・:名前は 1 区切り・全体が合う事', () => {
  assert.ok(matchPath('/*', '/a/b/c'));
  assert.ok(matchPath('/v4/*', '/v4/x/y.js'));
  assert.ok(!matchPath('/v4/*', '/v4'));
  assert.ok(matchPath('/a/:id', '/a/12'));
  assert.ok(!matchPath('/a/:id', '/a/12/x'));
  assert.ok(!matchPath('/about', '/about/'));
  assert.ok(!matchPath('/about.html', '/aboutxhtml')); // 「.」は字そのもの
});

test('3 同じ名前の札が 2 つの規則に当たれば「, 」でつなぐ(当たらない道は 1 つだけ)', async () => {
  const o = await open(SITE, '/*\n  X-Extra: A\n/v4/*\n  X-Extra: B\n');
  assert.equal((await get(o, '/v4/app.js')).headers['x-extra'], 'A, B');
  assert.equal((await get(o, '/app.js')).headers['x-extra'], 'A');
});

test('4 /* の札も、取った道・.html つきの道の規則も付く。当たらない規則は付かない', async () => {
  const o = await open(SITE, HEADERS);
  const r = await get(o, '/about');
  assert.equal(r.status, 200);
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  assert.equal(r.headers['content-security-policy'], "default-src 'self'");
  assert.equal(r.headers['x-frame-options'], 'DENY');
  const j = await get(o, '/app.js');
  assert.equal(j.headers['content-security-policy'], undefined);
  assert.equal(j.headers['cache-control'], 'no-cache');
  assert.equal((await get(o, '/v4/')).headers['x-extra'], 'one');
});

test('5 CSP が 2 つの規則に当たると、つながって 1 つの値になる(重なりを見つける土台)', async () => {
  const o = await open(SITE, "/*\n  Content-Security-Policy: default-src 'self'\n/about\n  Content-Security-Policy: default-src 'none'\n");
  const r = await get(o, '/about');
  assert.equal(r.headers['content-security-policy'], "default-src 'self', default-src 'none'");
});

test('6 /x.html は /x へ 308 で移す(問い合わせは残る)・/index.html は /', async () => {
  const o = await open(SITE, HEADERS);
  const a = await get(o, '/about.html?x=1');
  assert.equal(a.status, 308);
  assert.equal(a.headers.location, '/about?x=1');
  const b = await get(o, '/index.html');
  assert.equal(b.status, 308);
  assert.equal(b.headers.location, '/');
  const c = await get(o, '/v4/index.html');
  assert.equal(c.status, 308);
  assert.equal(c.headers.location, '/v4/');
  const d = await get(o, '/v4');
  assert.equal(d.status, 308);
  assert.equal(d.headers.location, '/v4/');
});

test('7 取った道・/ ・/v4/ は 200 で中身が返る。HEAD は中身なし', async () => {
  const o = await open(SITE, HEADERS);
  assert.match((await get(o, '/')).body, /top/);
  assert.match((await get(o, '/about')).body, /about/);
  assert.match((await get(o, '/v4/')).body, /v4/);
  assert.match((await get(o, '/app.js')).headers['content-type'], /javascript/);
  const head = await get(o, '/about', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.body, '');
});

test('8 無い道は 404.html を 404 で返す(その道の札も付く)', async () => {
  const o = await open(SITE, HEADERS);
  const r = await get(o, '/nothing-here');
  assert.equal(r.status, 404);
  assert.match(r.body, /nf/);
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  assert.equal((await get(o, '/v4/none.js')).status, 404);
});

test('9 404.html が無ければ index.html を 200 で返す', async () => {
  const noNf = { ...SITE };
  delete noNf['404.html'];
  const o = await open(noNf, HEADERS);
  const r = await get(o, '/nothing-here');
  assert.equal(r.status, 200);
  assert.match(r.body, /top/);
});

test('10 道の抜け道: .. と %2e%2e などは、外の物を出さずに 404', async () => {
  const o = await open(SITE, HEADERS);
  for (const p of ['/../secret.txt', '/%2e%2e/secret.txt', '/%2E%2E/secret.txt', '/v4/../../secret.txt', '/..%2fsecret.txt', '/a/..%5c..%5csecret.txt']) {
    const r = await get(o, p);
    assert.equal(r.status, 404, p);
    assert.ok(!r.body.includes('TOP-SECRET'), p);
  }
});

test('11 _headers そのもの・隠しファイルは配らない', async () => {
  const o = await open({ ...SITE, '.hidden': 'KEY=1' }, HEADERS);
  for (const p of ['/_headers', '/.hidden']) {
    const r = await get(o, p);
    assert.equal(r.status, 404, p);
    assert.ok(!r.body.includes('X-Extra') && !r.body.includes('KEY=1'), p);
  }
});

test('12 部品の確かめ: 別の名前(Host)・横からの頼み・書きかえの頼み・中継の札は断る', async () => {
  const o = await open(SITE, HEADERS);
  assert.equal((await get(o, '/', { headers: { Host: 'evil.example' } })).status, 400);
  assert.equal((await get(o, '/', { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  assert.equal((await get(o, '/', { method: 'POST' })).status, 403);
  assert.equal((await get(o, '/', { headers: { 'X-Forwarded-For': '1.2.3.4' } })).status, 400);
});

test('13 この PC の中だけで待ち受け、番号は自分で決まる(使えない番号でない)', async () => {
  const o = await open(SITE, HEADERS);
  assert.equal(o.server.address().address, '127.0.0.1');
  assert.ok(o.port > 0 && ![8830, 4800, 4801, 4910, 8765, 8770, 8807, 8820].includes(o.port));
});

test('14 _headers の決まり違反は、立てる前に止まる(規則 101 個・長すぎる行・道の前の札・フォルダ無し)', async () => {
  const many = Array.from({ length: 101 }, (_, i) => `/p${i}\n  A: 1\n`).join('');
  await assert.rejects(startOkiba(make(SITE, many)), /100/);
  await assert.rejects(startOkiba(make(SITE, `/a\n  A: ${'x'.repeat(2001)}\n`)), /2000/);
  await assert.rejects(startOkiba(make(SITE, '  A: 1\n')), /道の行/);
  await assert.rejects(startOkiba(path.join(TMP, 'nai')), /見つかりません/);
});
