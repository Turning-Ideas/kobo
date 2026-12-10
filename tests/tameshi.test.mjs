// 試しのサーバー(試し/serve.mjs)の自動試験。ブラウザは使わない(Node から送る)。番号は空いている物を自動で選ぶ。
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { start, FRAMES, CANDS, CANVAS_CSP, CANVAS_PATH, frameCsp } from '../試し/serve.mjs';

function req(port, { method = 'GET', path = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, method, path, headers: { Host: `127.0.0.1:${port}`, ...headers } }, res => {
      let d = ''; res.setEncoding('utf8'); res.on('data', c => { d += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: d }));
    });
    r.on('error', reject);
    if (body !== undefined) r.write(body);
    r.end();
  });
}

test('U2-2: 出どころ null の POST は断られ、書かれたファイルは 0', async () => {
  const s = await start({ port: 0 });
  try {
    for (const o of ['null', 'http://evil.example', undefined]) {
      const h = { 'Content-Type': 'text/plain', 'Sec-Fetch-Site': 'cross-site' };
      if (o !== undefined) h.Origin = o;
      const r = await req(s.port, { method: 'POST', path: '/save', headers: h, body: 'from-frame' });
      assert.equal(r.status, 403, 'Origin=' + o);
    }
    assert.equal(s.files().length, 0);
  } finally { await s.stop(); }
});

test('U2-2: 同じ出どころのふつうの POST は通り、1 ファイル書かれる(比べる相手)', async () => {
  const s = await start({ port: 0 });
  try {
    const r = await req(s.port, { method: 'POST', path: '/save', headers: { 'Content-Type': 'text/plain', Origin: `http://127.0.0.1:${s.port}`, 'Sec-Fetch-Site': 'same-origin' }, body: 'from-parent' });
    assert.equal(r.status, 200);
    assert.deepEqual(s.files().map(f => f.body), ['from-parent']);
  } finally { await s.stop(); }
});

test('U2-3: 守りの部品の既定のままの札は窓を断る(frame-ancestors none)・F3 は自分の画面だけ許す', async () => {
  const s = await start({ port: 0 });
  try {
    const f1 = await req(s.port, { path: '/frame/F1.html', headers: { 'Sec-Fetch-Site': 'same-origin' } });
    assert.match(f1.headers['content-security-policy'], /frame-ancestors 'none'/);
    const f3 = await req(s.port, { path: '/frame/F3.html', headers: { 'Sec-Fetch-Site': 'same-origin' } });
    assert.match(f3.headers['content-security-policy'], /frame-ancestors 'self'/);
    assert.equal(f3.headers['x-frame-options'], 'SAMEORIGIN');
    assert.doesNotMatch(f3.headers['content-security-policy'], /unsafe-inline|\*/);
    assert.match(FRAMES.F5.csp, /unsafe-inline/); // 比べる相手だけ
  } finally { await s.stop(); }
});

test('守りの部品のままだと、窓の中(出どころ null)の JS の読みこみは断られる。open の形なら通る', async () => {
  const hs = { 'Sec-Fetch-Site': 'cross-site' };
  const g = await start({ port: 0, mode: 'guard' });
  try { assert.equal((await req(g.port, { path: '/frame/frame-agent.js', headers: hs })).status, 403); } finally { await g.stop(); }
  const o = await start({ port: 0, mode: 'open' });
  try {
    const r = await req(o.port, { path: '/frame/frame-agent.js', headers: hs });
    assert.equal(r.status, 200);
    const p = await req(o.port, { method: 'POST', path: '/save', headers: { ...hs, Origin: 'null' }, body: 'x' });
    assert.equal(p.status, 403); // open の形でも、書く口は断る
  } finally { await o.stop(); }
});

test('書き出すページの札の候補に、unsafe-inline と外の道が無い(Z は比べる相手)', () => {
  for (const [k, v] of Object.entries(CANDS)) {
    if (k === 'Z') continue;
    assert.doesNotMatch(v, /unsafe-inline|https?:|\*/, k);
  }
});

test('追加: 窓の札に base-uri・form-action・sandbox・connect-src none が入り、unsafe-inline と * が無い', () => {
  assert.match(CANVAS_CSP, /base-uri 'none'/);
  assert.match(CANVAS_CSP, /form-action 'none'/);
  assert.match(CANVAS_CSP, /sandbox allow-scripts/);
  assert.match(CANVAS_CSP, /connect-src 'none'/);
  assert.match(CANVAS_CSP, /img-src blob:(;|$)/);
  assert.match(CANVAS_CSP, /frame-ancestors 'self'/);
  assert.doesNotMatch(CANVAS_CSP, /unsafe-inline|unsafe-eval|\*|allow-same-origin|allow-top-navigation|allow-popups|allow-forms/);
});

test('追加: 窓の札は canvas の道に完全一致の時だけ。ほかの道は null(= frame-ancestors none のまま)', () => {
  assert.equal(frameCsp(CANVAS_PATH), CANVAS_CSP);
  for (const p of ['/frame/canvas.html/', '/frame/canvas.htm', '/frame/canvas.html.x', '/frame/canvas.htmlx', '/frame/Canvas.html', '/FRAME/CANVAS.HTML',
    '/frame/canvas%2ehtml', '/frame/../frame/canvas.html', '/frame/canvas.html?x', '/frame/', '/', '/frame/F1.html', '']) assert.equal(frameCsp(p), null, p);
});

test('追加: サーバーの返事も、canvas の道だけ窓の札・ほかの /frame/ の道は frame-ancestors none のまま', async () => {
  const s = await start({ port: 0 });
  try {
    const h = { 'Sec-Fetch-Site': 'same-origin' };
    const c = await req(s.port, { path: CANVAS_PATH, headers: h });
    assert.equal(c.status, 200);
    assert.match(c.headers['content-security-policy'], /frame-ancestors 'self'/);
    assert.match(c.headers['content-security-policy'], /sandbox allow-scripts/);
    assert.equal(c.headers['x-frame-options'], 'SAMEORIGIN');
    assert.equal(c.headers['cache-control'], 'no-store');
    const nonce = c.headers['content-security-policy'].match(/'nonce-([^']+)'/)[1];
    assert.ok(c.body.includes(`<script nonce="${nonce}">`));
    const c2 = await req(s.port, { path: CANVAS_PATH, headers: h });
    assert.notEqual(c2.headers['content-security-policy'].match(/'nonce-([^']+)'/)[1], nonce); // 返事ごとに変わる
    for (const p of ['/frame/canvas.html/', '/frame/canvas.htm', '/frame/F1.html', '/frame/canvas.html.js']) {
      const r = await req(s.port, { path: p, headers: h });
      assert.match(r.headers['content-security-policy'], /frame-ancestors 'none'/, p);
      assert.equal(r.headers['x-frame-options'], 'DENY', p);
    }
  } finally { await s.stop(); }
});

test('追加: T4 の試しのページは、札の meta が <base>・読みこみより前にあり、base-uri と form-action を含む', async () => {
  const fs = await import('node:fs');
  const html = fs.readFileSync(new URL('../試し/t4-base.html', import.meta.url), 'utf8');
  const i = html.indexOf('Content-Security-Policy');
  assert.ok(i > 0 && i < html.indexOf('<base') && i < html.indexOf('<link') && i < html.indexOf('<script'));
  assert.match(html, /base-uri 'none'; form-action 'none'/);
});
