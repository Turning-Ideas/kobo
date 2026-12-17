// 単位 Z6: プレビューの枠(設計書 第 4 版 書き戻し 2 の 10-2)。札の文・配り方・名簿・手紙の確かめ・中身の作り方を、ブラウザなしで見る。
// 動かし方: node --test tests/z6-pv.test.mjs   番号は空き番号(port 0)。書き先は 出力/_tmp/ の下だけ。外へは通信しない。
// 本物の Chrome での見え方(書き出しと同じか・枠から親へ届かないか)は tests/z6-pv-browser.mjs。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start, PV_CSP, PV_AGENT_PATH, pvAgentReadView } from '../server.mjs';
import { DEFAULT_CSP } from '../lib/mamori.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { PV_CSP as NET_PV_CSP, collect, withWipe, WIPE } from '../ネット用に作る.mjs';
import { renderSite } from '../public/shared/render.mjs';
import { planExport } from '../public/core/export-core.mjs';
import { createPlanner } from '../public/v4/pv-plan.mjs';
import { createPvFrame, checkFromPv, checkFromPvPort, resolveLink, payloadOf, FROM_PV_KINDS, PV_URL } from '../public/v4/pv-frame.js';
import { NOTICES } from '../public/v4/words.mjs';
import { createKuchi as createPc } from '../public/shared/kuchi.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const TMP = path.join(ROOT, '出力', '_tmp', `z6-pv-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { safeCleanTmp(TMP, { workDir: ROOT }); });

// 設計書 10-2 の札の文(ここに、もう 1 度、字で書く。3 か所の字が、これと同じ事を見る)
const DESIGN_CSP = "default-src 'none'; script-src 'self' blob:; style-src blob:; img-src blob:; font-src blob:; media-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts";

function req(port, { method = 'GET', path: p = '/', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    r.on('error', reject);
    r.end();
  });
}
const FROM_SANDBOX = { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'script' };

test('Z6-1 札の文: 設計書の字と 1 字も違わない(server.mjs・ネット用に作る.mjs・_headers.tmpl)。外の住所が無い', () => {
  assert.equal(PV_CSP, DESIGN_CSP);
  assert.equal(NET_PV_CSP, DESIGN_CSP);
  assert.ok(!/https?:|\*|unsafe|data:/.test(DESIGN_CSP), '外の住所・何でも・ゆるめる字が無い');
  assert.ok(fs.readFileSync(path.join(PUB, 'net', 'kakunin.js'), 'utf8').includes(`const PV_CSP = "${DESIGN_CSP}";`), '確かめのページの字も同じ');
  const tmpl = fs.readFileSync(path.join(PUB, 'net', '_headers.tmpl'), 'utf8');
  for (const route of ['/pv.html', '/pv']) {
    const block = tmpl.split('\n\n').find((b) => b.split('\n')[0] === route);
    assert.ok(block, `${route} の規則がある`);
    assert.deepEqual(block.split('\n').slice(1), [`  Content-Security-Policy: ${DESIGN_CSP}`, '  X-Frame-Options: SAMEORIGIN'], route);
  }
});

test('Z6-2 ローカル版: /pv.html は決まった札で返る。ほかの書き方では出ない。親の画面(/v4/)の札は今のまま', async () => {
  const app = await start({ port: 0, outDir: path.join(TMP, 'o1'), backupEveryMs: 0, log: () => {} });
  try {
    const r = await req(app.port, { path: '/pv.html' });
    assert.equal(r.status, 200);
    assert.equal(r.headers['content-security-policy'], DESIGN_CSP);
    assert.equal(r.headers['x-frame-options'], 'SAMEORIGIN');
    assert.equal(r.body, fs.readFileSync(path.join(PUB, 'pv.html'), 'utf8'));
    assert.ok(/<script src="\/pv-agent\.js"><\/script>/.test(r.body) && (r.body.match(/<script/g) || []).length === 1, 'script は係の 1 つだけ(中に書いた JS は無い)');
    for (const p of ['/pv.html?x=1', '/pv.html/', '/%70v.html', '/./pv.html', '/PV.HTML', '/v4/../pv.html']) {
      const x = await req(app.port, { path: p });
      assert.ok(x.status === 404 || x.headers['content-security-policy'] === DESIGN_CSP, `${p} → ${x.status}(ゆるい札では出さない)`);
      if (p !== '/v4/../pv.html') assert.equal(x.status, 404, p);
    }
    const v4 = await req(app.port, { path: '/v4/' });
    assert.equal(v4.status, 200);
    assert.equal(v4.headers['content-security-policy'], DEFAULT_CSP, '親の画面の札は変えていない');
    assert.equal(v4.headers['x-frame-options'], 'DENY');
  } finally { await app.stop(); }
});

test('Z6-3 ローカル版: 係(/pv-agent.js)は、砂場の枠からの読み(cross-site・no-cors・script)だけ通す。ほかの cross-site は今のまま断る', async () => {
  const app = await start({ port: 0, outDir: path.join(TMP, 'o2'), backupEveryMs: 0, log: () => {} });
  try {
    const ok = await req(app.port, { path: PV_AGENT_PATH, headers: FROM_SANDBOX });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers['cross-origin-resource-policy'], 'cross-origin');
    assert.equal(ok.body, fs.readFileSync(path.join(PUB, 'pv-agent.js'), 'utf8'));
    assert.equal((await req(app.port, { path: PV_AGENT_PATH })).status, 200, '同じ出どころからも読める');
    // 外すと落ちる所: 形が 1 つでも違えば 403
    const bad = [
      ['CORS で中身を読む頼み', { ...FROM_SANDBOX, 'Sec-Fetch-Mode': 'cors', Origin: 'null' }, PV_AGENT_PATH],
      ['Origin つき', { ...FROM_SANDBOX, Origin: 'https://evil.example' }, PV_AGENT_PATH],
      ['script でない', { ...FROM_SANDBOX, 'Sec-Fetch-Dest': 'iframe' }, PV_AGENT_PATH],
      ['道に ? つき', FROM_SANDBOX, `${PV_AGENT_PATH}?x`],
      ['ほかのファイル', FROM_SANDBOX, '/v4/app.js'],
      ['枠のページそのもの', { ...FROM_SANDBOX, 'Sec-Fetch-Dest': 'iframe', 'Sec-Fetch-Mode': 'navigate' }, '/pv.html'],
      ['サイトの一覧', FROM_SANDBOX, '/api/sites'],
    ];
    for (const [name, headers, p] of bad) assert.equal((await req(app.port, { path: p, headers })).status, 403, name);
    assert.equal((await req(app.port, { path: '/v4/app.js', headers: FROM_SANDBOX })).headers['cross-origin-resource-policy'], 'same-origin');
  } finally { await app.stop(); }
  // 入口の見分けそのもの
  const mk = (over = {}) => ({ method: 'GET', url: PV_AGENT_PATH, socket: {}, headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'no-cors', 'sec-fetch-dest': 'script' }, ...over });
  assert.ok(pvAgentReadView(mk()) && !('sec-fetch-site' in pvAgentReadView(mk()).headers));
  assert.equal(pvAgentReadView(mk({ method: 'POST' })), null);
  assert.equal(pvAgentReadView(mk({ url: '/pv-agent.js/' })), null);
  assert.equal(pvAgentReadView(mk({ headers: { 'sec-fetch-site': 'same-origin' } })), null);
});

test('Z6-4 名簿とネット版の作り: 新しい 4 つが載る。pv.html は 1 字も変えずに載る(古い鍵を消す script を足さない)。_headers に枠の札', () => {
  const roster = JSON.parse(fs.readFileSync(path.join(PUB, 'net', '名簿.json'), 'utf8'));
  for (const p of ['pv.html', 'pv-agent.js', 'v4/pv-frame.js', 'v4/pv-plan.mjs']) assert.ok(roster.写す.includes(p), p);
  const c = collect({ origin: 'https://koubou-z6.pages.dev' });
  const file = (p) => c.files.find((f) => f.道 === p);
  assert.equal(file('pv.html').データ.toString('utf8'), fs.readFileSync(path.join(PUB, 'pv.html'), 'utf8'));
  assert.equal(file('pv-agent.js').データ.toString('utf8'), fs.readFileSync(path.join(PUB, 'pv-agent.js'), 'utf8'));
  assert.ok(!file('pv.html').データ.toString('utf8').includes(WIPE));
  assert.ok(withWipe(fs.readFileSync(path.join(PUB, 'pv.html'), 'utf8'), 'pv.html').includes(WIPE), '〔対照〕外しを取ると、script が足される形のページ');
  const headers = file('_headers').データ.toString('utf8');
  assert.equal(headers.split(`Content-Security-Policy: ${DESIGN_CSP}`).length - 1, 2);
  for (const f of c.files) for (const p of ['pv.html', 'pv-agent.js', 'v4/pv-frame.js', 'v4/pv-plan.mjs']) if (f.道 === p) assert.ok(f.データ.length > 0);
});

test('Z6-5 係の JS(pv-agent.js): 通信・保存・innerHTML・eval の命令が無い。親へ送る種類は 5 つだけ。砂場の外では動かない形', () => {
  const src = fs.readFileSync(path.join(PUB, 'pv-agent.js'), 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/[^\n]*/g, '$1');
  assert.ok(!/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|localStorage|sessionStorage|indexedDB|document\.cookie|innerHTML|\beval\s*\(|new Function|importScripts/.test(code));
  assert.ok(!/[^\x00-\x7f]/.test(code), '書きつけのほかに日本語が無い');
  const kinds = [...code.matchAll(/kind: '([a-z]+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual([...new Set(kinds)], ['esc', 'link', 'ready', 'scroll', 'shown']);
  assert.deepEqual([...FROM_PV_KINDS].sort(), ['esc', 'link', 'ready', 'scroll', 'shown']);
  assert.deepEqual([...code.matchAll(/d\.kind [!=]== '([a-z]+)'/g)].map((m) => m[1]).sort(), ['dev', 'files'], '親から受ける種類は files と dev だけ');
  assert.ok(code.includes("W.origin !== 'null'") && code.includes('P === W'), '砂場の中で、親がいる時だけ動く');
  assert.equal((code.match(/P\.postMessage\(/g) || []).length, 1, 'window へ出す手紙は ready の 1 通だけ');
  assert.ok(!/postMessage\([^)]*'\*'/.test(code), "'*' 宛ての手紙が無い");
  assert.ok(!/<\/script/i.test(src));
});

// ---- 手紙の確かめ ----
const TOKEN = 'a'.repeat(32);
const port = () => ({ postMessage() {}, close() {}, onmessage: null });
test('Z6-6 window に来る手紙: 作りかけの枠から・出どころ null・合言葉が合う・管つきの ready だけ通す', () => {
  const frameWin = {};
  const good = () => ({ source: frameWin, origin: 'null', data: { kind: 'ready', code: TOKEN }, ports: [port()] });
  assert.equal(checkFromPv(good(), frameWin, TOKEN).ok, true);
  const bad = [
    ['source', { ...good(), source: {} }],
    ['origin', { ...good(), origin: 'http://127.0.0.1:8830' }],
    ['token', { ...good(), data: { kind: 'ready', code: 'b'.repeat(32) } }],
    ['value', { ...good(), data: { kind: 'ready', code: 'xyz' } }],
    ['keys', { ...good(), data: { kind: 'ready', code: TOKEN, extra: 1 } }],
    ['keys', { ...good(), data: { kind: 'ready' } }],
    ['port', { ...good(), ports: [] }],
    ['port', { ...good(), ports: [port(), port()] }],
    ['not-ready', { ...good(), data: { kind: 'shown', page: 'index.html' } }],
    ['kind', { ...good(), data: { kind: 'files', files: {} } }],
    ['shape', { ...good(), data: 'ready' }],
    ['shape', { ...good(), data: null }],
  ];
  for (const [why, e] of bad) assert.deepEqual(checkFromPv(e, frameWin, TOKEN), { ok: false, why }, why);
  assert.equal(checkFromPv(good(), frameWin, '').ok, false, '合言葉を作る前は通さない');
  assert.equal(checkFromPv(good(), null, TOKEN).ok, false);
});

test('Z6-7 管に来る手紙: shown・link・scroll・esc の形だけ通す。余計な項目・範囲の外・知らない種類は捨てる', () => {
  for (const m of [{ kind: 'shown', page: 'index.html' }, { kind: 'link', href: 'menu.html#a', form: false }, { kind: 'link', href: '', form: true }, { kind: 'scroll', x: 0, y: 1200 }, { kind: 'esc' }]) assert.equal(checkFromPvPort(m).ok, true, JSON.stringify(m));
  for (const m of [
    { kind: 'ready', code: TOKEN }, { kind: 'shown', page: '../x.html' }, { kind: 'shown', page: 'a.html', more: 1 }, { kind: 'link', href: 'x'.repeat(2001), form: false },
    { kind: 'link', href: 'a.html' }, { kind: 'link', href: 5, form: false }, { kind: 'scroll', x: -1, y: 0 }, { kind: 'scroll', x: 0, y: 1.5 }, { kind: 'scroll', x: 0, y: 1e9 },
    { kind: 'esc', key: 'Escape' }, { kind: 'key', key: 'a' }, { kind: 'save', site: {} }, { kind: 'text', cls: 'e1' }, [], 'shown', null,
  ]) assert.equal(checkFromPvPort(m).ok, false, JSON.stringify(m));
});

test('Z6-8 リンクの行き先: サイトの中のページだけ切りかえる。外・知らないページ・変な形は null', () => {
  const pages = ['index.html', 'menu.html'];
  assert.deepEqual(resolveLink('menu.html', pages), { page: 'menu.html', hash: '' });
  assert.deepEqual(resolveLink('./menu.html#top', pages), { page: 'menu.html', hash: 'top' });
  assert.deepEqual(resolveLink('index.html#e12', pages), { page: 'index.html', hash: 'e12' });
  assert.deepEqual(resolveLink('menu.html#<b>', pages), { page: 'menu.html', hash: '' });
  for (const h of ['https://example.com/', 'http://127.0.0.1/menu.html', '//evil.example/menu.html', 'mailto:a@example.com', 'tel:0', 'javascript:alert(1)', 'nai.html', '../menu.html', '/menu.html', 'menu.html?x=1', 'img/a.png', '', 5, null]) assert.equal(resolveLink(h, pages), null, String(h));
});

// ---- 親の側の動き(にせの画面) ----
function fakeHost() {
  const listeners = new Set();
  const timers = [];
  const win = {
    addEventListener: (t, fn) => { if (t === 'message') listeners.add(fn); },
    removeEventListener: (t, fn) => listeners.delete(fn),
    setTimeout: (fn, ms) => { const t = { fn, ms, off: false }; timers.push(t); return t; },
    clearTimeout: (t) => { if (t) t.off = true; },
    getComputedStyle: () => ({ position: 'static' }),
  };
  const kids = [];
  const host = {
    style: {},
    ownerDocument: {
      defaultView: win,
      createElement: () => { const el = { attrs: {}, style: {}, contentWindow: {}, parentNode: null, setAttribute(k, v) { el.attrs[k] = v; } }; return el; },
    },
    appendChild(el) { kids.push(el); el.parentNode = host; },
    removeChild(el) { kids.splice(kids.indexOf(el), 1); el.parentNode = null; },
  };
  const fire = (e) => { for (const fn of [...listeners]) fn(e); };
  const runTimers = () => { for (const t of timers.splice(0)) if (!t.off) t.fn(); };
  return { host, kids, fire, runTimers, listeners };
}
const enc = new TextEncoder();
const PLAN = () => new Map([['index.html', enc.encode('<p>a</p>')], ['menu.html', enc.encode('<p>b</p>')], ['style.css', enc.encode('p{}')], ['img/a.png', new Uint8Array([1, 2, 3])]]);
function readyFrom(f, frame, code) {
  const sent = [];
  const p = { sent, postMessage: (m) => sent.push(m), close() { p.closed = true; }, onmessage: null };
  f.fire({ source: frame.contentWindow, origin: 'null', data: { kind: 'ready', code }, ports: [p] });
  return p;
}
const tokenOf = (frame) => frame.src.split('#')[1];

test('Z6-9 枠を作る・中身を渡す: 砂場つきの枠・合言葉つきの道・合う ready にだけ中身を 1 通送る。合言葉の違う ready は捨てる', () => {
  const f = fakeHost();
  const pv = createPvFrame({ host: f.host });
  assert.equal(pv.show(PLAN()), true);
  assert.equal(f.kids.length, 1);
  const fr = f.kids[0];
  assert.equal(fr.attrs.sandbox, 'allow-scripts');
  assert.equal(fr.attrs.title, NOTICES.lblPv);
  assert.match(fr.src, new RegExp(`^${PV_URL.replace('.', '\\.')}#[0-9a-f]{32}$`));
  // 合言葉が違う
  const wrong = readyFrom(f, fr, 'f'.repeat(32) === tokenOf(fr) ? 'e'.repeat(32) : 'f'.repeat(32));
  assert.deepEqual(wrong.sent, [], '合言葉の違う枠へは、何も送らない');
  assert.equal(wrong.closed, true);
  // よその窓から
  const other = { sent: [], postMessage(m) { this.sent.push(m); }, close() {} };
  f.fire({ source: {}, origin: 'null', data: { kind: 'ready', code: tokenOf(fr) }, ports: [other] });
  assert.deepEqual(other.sent, []);
  assert.deepEqual(pv.state().why, ['token', 'source']);
  assert.equal(pv.state().ready, false);
  // 合う ready
  const p = readyFrom(f, fr, tokenOf(fr));
  assert.equal(p.sent.length, 1);
  assert.deepEqual(Object.keys(p.sent[0]).sort(), ['dev', 'files', 'hash', 'kind', 'page', 'x', 'y']);
  assert.equal(p.sent[0].dev, 'pc', '機械を言わなければ PC');
  assert.equal(p.sent[0].kind, 'files');
  assert.equal(p.sent[0].page, 'index.html');
  assert.equal(p.sent[0].files['index.html'], '<p>a</p>');
  assert.equal(p.sent[0].files['style.css'], 'p{}');
  assert.ok(p.sent[0].files['img/a.png'] instanceof Blob);
  // 2 つ目の ready は捨てる
  const again = readyFrom(f, fr, tokenOf(fr));
  assert.deepEqual(again.sent, []);
  // 出た
  const events = [];
  pv.on((e) => events.push(e));
  p.onmessage({ data: { kind: 'shown', page: 'menu.html' } });
  assert.equal(pv.state().ready, false, 'ページの名前が違う shown は捨てる');
  p.onmessage({ data: { kind: 'shown', page: 'index.html' } });
  assert.equal(pv.state().ready, true);
  assert.deepEqual(events, [{ type: 'shown', page: 'index.html' }]);
  assert.equal(pv.frame(), fr);
  pv.destroy();
  assert.equal(f.kids.length, 0);
  assert.equal(f.listeners.size, 0);
});

test('Z6-10 リンク・スクロール・作り直し: 中のページは切りかえ、外とフォームは知らせだけ。スクロールを覚えて次の枠に渡す。出る前の枠は捨てる', () => {
  const f = fakeHost();
  const notes = [];
  const pv = createPvFrame({ host: f.host, notify: (t) => notes.push(t) });
  const events = [];
  pv.on((e) => events.push(e.type + (e.page ? ':' + e.page : '')));
  pv.show(PLAN(), 'index.html');
  const fr1 = f.kids[0];
  const p1 = readyFrom(f, fr1, tokenOf(fr1));
  p1.onmessage({ data: { kind: 'scroll', x: 0, y: 50 } });
  assert.deepEqual(pv.scroll(), { x: 0, y: 0 }, '出る前の枠のスクロールは覚えない');
  p1.onmessage({ data: { kind: 'shown', page: 'index.html' } });
  p1.onmessage({ data: { kind: 'scroll', x: 0, y: 640 } });
  assert.deepEqual(pv.scroll(), { x: 0, y: 640 });
  // 外へのリンク・フォーム: 枠は作り直さない
  p1.onmessage({ data: { kind: 'link', href: 'https://example.com/', form: false } });
  p1.onmessage({ data: { kind: 'link', href: '', form: true } });
  assert.deepEqual(notes, [NOTICES.pvOut, NOTICES.pvForm]);
  assert.equal(f.kids.length, 1);
  // 作り直し(同じページ): 新しい枠は見えない形で重ね、スクロールを渡す。出たら入れかえる
  pv.show(PLAN());
  pv.show(PLAN());
  assert.equal(f.kids.length, 2, '出る前の枠は捨てて、作りかけは 1 つだけ');
  assert.equal(pv.state().discarded, 1);
  const fr2 = f.kids[1];
  assert.equal(fr2.style.visibility, 'hidden');
  assert.notEqual(tokenOf(fr2), tokenOf(fr1), '合言葉は読み込みごとに作る');
  assert.deepEqual(readyFrom(f, fr2, tokenOf(fr1)).sent, [], '前の枠の合言葉では通らない');
  const p2 = readyFrom(f, fr2, tokenOf(fr2));
  assert.equal(p2.sent[0].y, 640);
  p2.onmessage({ data: { kind: 'shown', page: 'index.html' } });
  assert.deepEqual(f.kids, [fr2]);
  assert.equal(fr2.style.visibility, '');
  assert.equal(p1.closed, true);
  p1.onmessage && p1.onmessage({ data: { kind: 'link', href: 'menu.html', form: false } });
  // サイトの中のリンク: 親がそのページに切りかえる(移った先は上から・飛び先つき)
  p2.onmessage({ data: { kind: 'link', href: 'menu.html#price', form: false } });
  assert.equal(pv.page(), 'menu.html');
  const fr3 = f.kids[1];
  const p3 = readyFrom(f, fr3, tokenOf(fr3));
  assert.deepEqual([p3.sent[0].page, p3.sent[0].hash, p3.sent[0].y], ['menu.html', 'price', 0]);
  p3.onmessage({ data: { kind: 'shown', page: 'menu.html' } });
  assert.deepEqual(events, ['page:index.html', 'shown:index.html', 'out', 'form', 'shown:index.html', 'page:menu.html', 'shown:menu.html']);
  // 覚えている物を、新しく作った枠へ渡せる
  const mem = pv.memory();
  assert.deepEqual(mem, { page: 'menu.html', scrolls: { 'index.html': { x: 0, y: 640 }, 'menu.html': { x: 0, y: 0 } } });
  const g = fakeHost();
  const pv2 = createPvFrame({ host: g.host, memory: { page: 'index.html', scrolls: mem.scrolls } });
  pv2.show(PLAN());
  assert.equal(readyFrom(g, g.kids[0], tokenOf(g.kids[0])).sent[0].y, 640);
  // 出ないまま時間が過ぎたら、作りかけを捨てて知らせる(前の枠は残る)
  pv.show(PLAN());
  assert.equal(f.kids.length, 2);
  f.runTimers();
  assert.deepEqual(f.kids, [fr3]);
  assert.equal(events.at(-1), 'fail');
  assert.equal(pv.show(new Map()), false, 'ページの無い中身は渡さない');
});

test('Z6-11 payloadOf: HTML と CSS は字・ほかは Blob・ページの一覧は並びのまま', () => {
  const p = payloadOf(PLAN());
  assert.deepEqual(p.pages, ['index.html', 'menu.html']);
  assert.deepEqual(Object.keys(p.files), ['index.html', 'menu.html', 'style.css', 'img/a.png']);
  assert.equal(typeof p.files['style.css'], 'string');
  assert.equal(p.files['img/a.png'].size, 3);
  assert.deepEqual(payloadOf(null), { files: {}, pages: [] });
});

// ---- 今のサイトから plan を作る口 ----
function fakeKuchi(counts) {
  const read = (rel) => { try { return { ok: true, status: 200, body: new Uint8Array(fs.readFileSync(path.join(PUB, rel))) }; } catch { return { ok: false, status: 404, body: null }; } };
  return {
    motionBytes: async () => { counts.motion++; return read('shared/motion.js'); },
    kitBytes: async (n) => { counts.kit++; return read(`kits/${n}.js`); },
    imageBlob: async () => { counts.img++; return { ok: false, status: 404, body: null }; },
  };
}
function nodePlan(site) {
  return planExport({
    site, render: renderSite,
    readMotion: () => fs.readFileSync(path.join(PUB, 'shared', 'motion.js')),
    readKit: (n) => fs.readFileSync(path.join(PUB, 'kits', `${n}.js`)),
    readImage: () => null, strip: (b) => ({ ok: true, data: b }),
  });
}
test('Z6-12 planFromSite: テンプレート cafe・shop・event で、書き出しの芯(Node)と 1 バイトも違わない。部品の JS は 1 度だけ読む', async () => {
  for (const name of ['cafe', 'shop', 'event']) {
    const site = JSON.parse(fs.readFileSync(path.join(PUB, 'templates', name, 'site.json'), 'utf8'));
    site.id = 'abcdefghijkl';
    const counts = { motion: 0, kit: 0, img: 0 };
    const planner = createPlanner({ kuchi: fakeKuchi(counts) });
    const a = await planner.plan(site);
    const b = nodePlan(site);
    assert.equal(a.ok, true, name);
    assert.deepEqual([...a.plan.keys()], [...b.plan.keys()], name);
    for (const [k, v] of b.plan) assert.ok(Buffer.from(a.plan.get(k)).equals(Buffer.from(v)), `${name} ${k}`);
    assert.deepEqual(a.pages, site.ページ.map((p) => `${p.ファイル名}.html`));
    const first = { ...counts };
    const again = await planner.plan(site);
    assert.equal(again.ok, true);
    assert.deepEqual(counts, first, `${name}: 2 回目は、動きの部品・部品の JS を読み直さない`);
    assert.ok(first.motion <= 1);
  }
});

test('Z6-13 planFromSite: 形の合わないサイトは断る(止まらない)。口が読めない時は、芯の断りがそのまま返る', async () => {
  const planner = createPlanner({ kuchi: fakeKuchi({ motion: 0, kit: 0, img: 0 }) });
  assert.deepEqual(await planner.plan(null), { ok: false, status: 400, message: '' });
  assert.equal((await planner.plan({ id: 'x' })).ok, false);
  const site = JSON.parse(fs.readFileSync(path.join(PUB, 'templates', 'cafe', 'site.json'), 'utf8'));
  site.id = 'abcdefghijkl';
  const dead = { motionBytes: async () => ({ ok: false, status: 0, body: null }), kitBytes: async () => ({ ok: false, status: 0, body: null }), imageBlob: async () => ({ ok: false, status: 0, body: null }) };
  const r = await createPlanner({ kuchi: dead }).plan(site);
  assert.equal(r.ok, false);
  assert.equal(r.status, 500);
});

test('Z6-14 口: PC 版の motionBytes・kitBytes は、決まった道だけを読む(名前の形が違えば 1 回も送らない)', async () => {
  const seen = [];
  const k = createPc({ fetchFn: async (u) => { seen.push(u); return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([7]).buffer }; }, base: 'http://127.0.0.1:1' });
  assert.deepEqual([...(await k.motionBytes()).body], [7]);
  assert.deepEqual([...(await k.kitBytes('marquee')).body], [7]);
  for (const bad of ['../x', 'a/b', 'A', '', 'x.js', 'a'.repeat(41)]) assert.deepEqual(await k.kitBytes(bad), { ok: false, status: 404, body: null }, bad);
  assert.deepEqual(seen, ['http://127.0.0.1:1/shared/motion.js', 'http://127.0.0.1:1/kits/marquee.js']);
});

// ---- 点検の所見の直し(2026-12-16): 機械の種類(スクロールバー)と Esc ----
test('Z6-15 親の側: 機械の種類を files に入れて渡す。変えたら、見えている枠へ dev だけを送る(枠は作り直さない)。Esc の知らせは、見えている枠の物だけ通す', () => {
  const f = fakeHost();
  const pv = createPvFrame({ host: f.host, device: 'phone' });
  assert.equal(pv.device(), 'phone');
  const events = [];
  pv.on((e) => events.push(e.type));
  pv.show(PLAN(), 'index.html');
  const fr1 = f.kids[0];
  const p1 = readyFrom(f, fr1, tokenOf(fr1));
  assert.equal(p1.sent[0].dev, 'phone');
  p1.onmessage({ data: { kind: 'esc' } });
  assert.deepEqual(events.filter((t) => t === 'esc'), [], '出る前の枠の Esc は捨てる');
  p1.onmessage({ data: { kind: 'shown', page: 'index.html' } });
  p1.onmessage({ data: { kind: 'esc' } });
  assert.deepEqual(events.filter((t) => t === 'esc'), ['esc']);
  p1.onmessage({ data: { kind: 'esc', more: 1 } });
  assert.deepEqual(events.filter((t) => t === 'esc'), ['esc'], '余計な項目つきは捨てる');
  // 機械を変える: 同じ枠へ dev の 1 通(作り直さない)。同じ値・知らない値では送らない
  assert.equal(pv.setDevice('tablet'), true);
  assert.deepEqual(p1.sent.slice(1), [{ kind: 'dev', dev: 'tablet' }]);
  assert.equal(pv.setDevice('tablet'), true);
  assert.equal(pv.setDevice('watch'), false);
  assert.equal(pv.setDevice('toString'), false);
  assert.equal(p1.sent.length, 2);
  assert.equal(f.kids.length, 1, '枠は作り直さない');
  assert.equal(pv.state().made, 1);
  // 作りかけの枠: 渡す前に変えた分は files に入る。渡したあとに変えた分は dev で届く
  pv.show(PLAN());
  pv.setDevice('pc');
  const fr2 = f.kids[1];
  const p2 = readyFrom(f, fr2, tokenOf(fr2));
  assert.equal(p2.sent[0].dev, 'pc');
  pv.setDevice('phone');
  assert.deepEqual(p2.sent[1], { kind: 'dev', dev: 'phone' });
  assert.deepEqual(p1.sent.at(-1), { kind: 'dev', dev: 'phone' });
  assert.equal(createPvFrame({ host: fakeHost().host, device: 'watch' }).device(), 'pc', '知らない機械は PC');
  pv.destroy();
  assert.equal(pv.setDevice('pc'), false);
});

// 枠の係(pv-agent.js)を、にせの窓の中で動かす
function runAgent() {
  const src = fs.readFileSync(path.join(PUB, 'pv-agent.js'), 'utf8');
  const sent = [];
  const port1 = { onmessage: null, postMessage: (m) => sent.push(m) };
  const listeners = {};
  const root = () => {
    const el = { style: {}, getAttribute: () => (Object.keys(el.style).some((k) => el.style[k]) ? 'x' : ''), removeAttribute() { el.removed = true; } };
    return el;
  };
  const doc = { documentElement: root(), writes: 0, open() { doc.documentElement = null; }, write() { doc.writes++; doc.documentElement = root(); }, close() {}, getElementById: () => null };
  const first = [];
  const win = {
    origin: 'null',
    location: { hash: `#${TOKEN}`, origin: 'http://127.0.0.1:1' },
    document: doc,
    scrollX: 0, scrollY: 0,
    addEventListener: (t, fn) => { listeners[t] = fn; },
    setTimeout: () => 0,
    scrollTo() {},
    parent: { postMessage: (m, to, ports) => first.push({ m, to, ports }) },
  };
  const fn = new Function('window', 'MessageChannel', 'URL', 'Blob', src);
  fn(win, function FakeChannel() { this.port1 = port1; this.port2 = {}; }, { createObjectURL: () => 'blob:x' }, Blob);
  return { port1, sent, listeners, doc, first };
}
const FILES = (dev) => ({ kind: 'files', files: { 'index.html': '<p>a</p>' }, page: 'index.html', x: 0, y: 0, hash: '', ...(dev ? { dev } : {}) });

test('Z6-16 枠の係: スマホ・タブレットの時だけ、書きこんだあとの根に scrollbar-width: none を入れる。PC の時は何も入れない。あとから dev で変えられる', () => {
  for (const dev of ['phone', 'tablet']) {
    const a = runAgent();
    assert.deepEqual(a.first.map((x) => [x.m.kind, x.to, x.ports.length]), [['ready', 'http://127.0.0.1:1', 1]]);
    a.port1.onmessage({ data: FILES(dev) });
    assert.equal(a.doc.writes, 1);
    assert.equal(a.doc.documentElement.style.scrollbarWidth, 'none', dev);
  }
  for (const dev of ['pc', null, 'watch', 'toString']) { // PC・言わない・知らない値: 何も入れない
    const a = runAgent();
    a.port1.onmessage({ data: FILES(dev) });
    assert.equal(a.doc.writes, 1);
    assert.deepEqual(a.doc.documentElement.style, {}, String(dev));
  }
  // あとから変える: dev の手紙は何通でも受ける。files の 2 通目は今までどおり捨てる
  const a = runAgent();
  a.port1.onmessage({ data: FILES('pc') });
  a.port1.onmessage({ data: { kind: 'dev', dev: 'phone' } });
  assert.equal(a.doc.documentElement.style.scrollbarWidth, 'none');
  a.port1.onmessage({ data: { kind: 'dev', dev: 'watch' } });
  assert.equal(a.doc.documentElement.style.scrollbarWidth, 'none', '知らない値は捨てる(前のまま)');
  a.port1.onmessage({ data: { kind: 'dev', dev: 'pc' } });
  assert.equal(a.doc.documentElement.style.scrollbarWidth, '');
  assert.equal(a.doc.documentElement.removed, true, 'PC に戻したら、空の style も残さない');
  a.port1.onmessage({ data: FILES('phone') });
  assert.equal(a.doc.writes, 1, 'files の 2 通目は捨てる');
  assert.equal(a.doc.documentElement.style.scrollbarWidth, '');
});

test('Z6-17 枠の係: 枠の中で Esc を押すと、esc の 1 通だけを親へ送る。ほかのキーは送らない(打った字は親へ行かない)', () => {
  const a = runAgent();
  assert.equal(a.listeners.keydown, undefined, '中身を受ける前は、キーを見ない');
  a.port1.onmessage({ data: FILES('pc') });
  assert.equal(typeof a.listeners.keydown, 'function');
  for (const key of ['a', 'Enter', 'Delete', 'Esc', ' ']) a.listeners.keydown({ key });
  assert.deepEqual(a.sent, []);
  a.listeners.keydown({ key: 'Escape' });
  assert.deepEqual(a.sent, [{ kind: 'esc' }]);
  assert.equal(checkFromPvPort(a.sent[0]).ok, true, '親の確かめを通る形');
});
