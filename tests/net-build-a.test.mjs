// 単位 N21a: ネット用に作る道具(ネット用に作る.mjs)の試験。動かし方: node --test tests/net-build-a.test.mjs
// ブラウザは使わない。置き場のまね(tests/net-okiba.mjs)に作った中身を配り、fuda-check の起動の確かめを通す。
// 書き先は 出力/_tmp/ の下だけ。番号は空き番号。外へ通信しない。N21b の tests/net-build.test.mjs(悪い見本 28 通り)は別。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { build, checkOrigin, rosterProblem, zipFingerprint } from '../ネット用に作る.mjs';
import { startOkiba } from './net-okiba.mjs';
import { checkStartup } from '../public/net/fuda-check.mjs';
import { readZip } from '../public/core/zip.mjs';
import { safeCleanTmp } from './_片づけ.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `net-build-a-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 2000 }); }); // 上限: AI の欄で 1 回の中身が 9 ファイル増えた(2026-12-10)

const freePort = () => new Promise((res, rej) => {
  const s = net.createServer();
  s.on('error', rej);
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
});
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
function walk(dir, base = dir, out = {}) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out);
    else out[path.relative(base, p).split(path.sep).join('/')] = fs.readFileSync(p);
  }
  return out;
}
// 窓の指紋が _headers と canvas.html で合うか(外すと落ちる所の見本に使う)
function windowHashMatches(dir) {
  const html = fs.readFileSync(path.join(dir, 'canvas.html'), 'utf8');
  const m = /<script>([\s\S]*)<\/script>/.exec(html);
  if (!m) return false;
  const want = `'sha256-${crypto.createHash('sha256').update(m[1], 'utf8').digest('base64')}'`;
  const h = fs.readFileSync(path.join(dir, '_headers'), 'utf8');
  const line = h.split('\n').find((l) => l.includes('sandbox allow-scripts')) || '';
  return line.includes(want);
}

let n = 0;
async function buildWithPort(opts = {}) {
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const r = build({ origin, outBase: path.join(TMP, `b${++n}`), ...opts });
  return { r, origin, port };
}
let sharedFull = null; // 全部入りは 1 回だけ作る(後始末の道具が 500 個までしか片づけないため)
const full = async () => (sharedFull ??= await buildWithPort());
const startupOn = (o, expectedOrigin) => checkStartup({
  expectedOrigin, origin: o.url, isTop: true, path: '/v4/',
  fetchFn: (p, init) => fetch(`${o.url}${p}`, init), sagyou: { isAvailable: async () => true },
});

test('1 作った中身を置き場に配ると、起動の確かめが ok:true になる', async () => {
  const { r, origin, port } = await full();
  const o = await startOkiba(r.中身, { port });
  try {
    const res = await startupOn(o, origin);
    assert.equal(res.ok, true, JSON.stringify(res));
    assert.deepEqual(res.見た, ['埋め込み', '出どころ', '札', '倉庫']);
    // 画面が読める 1 か所に、出どころが入っている
    const html = await (await fetch(`${o.url}/v4/`)).text();
    assert.ok(html.includes(`<meta name="koubou-origin" content="${origin}">`));
    // 窓の JS は単独で配らない・いちばん上は工房へ案内・無い道は 404
    assert.equal((await fetch(`${o.url}/canvas-agent.js`)).status, 404);
    assert.ok((await (await fetch(`${o.url}/`)).text()).includes('/v4/'));
    assert.equal((await fetch(`${o.url}/ない道`)).status, 404);
    // 違う出どころで頼むと「出どころ」で止まる
    const bad = await startupOn(o, 'https://other.pages.dev');
    assert.equal(bad.ok, false);
    assert.equal(bad.理由, '出どころ');
  } finally { await o.close(); }
});

test('2 窓の指紋が _headers と canvas.html で合う。ずらすと合わない', async () => {
  const { r, origin } = await full();
  assert.equal(windowHashMatches(r.中身), true);
  const html = fs.readFileSync(path.join(r.中身, 'canvas.html'), 'utf8');
  assert.ok(!html.includes('__PARENT_ORIGIN__'));
  assert.ok(html.includes(JSON.stringify(origin)));
  // 窓の JS を 1 字変えた写し → 指紋が合わなくなる
  const copy = path.join(TMP, 'copy1');
  fs.mkdirSync(copy, { recursive: true });
  fs.copyFileSync(path.join(r.中身, '_headers'), path.join(copy, '_headers'));
  fs.writeFileSync(path.join(copy, 'canvas.html'), html.replace('use strict', 'use strict '));
  assert.equal(windowHashMatches(copy), false);
  // 窓の札に未置換の印が残っていない
  assert.ok(!fs.readFileSync(path.join(r.中身, '_headers'), 'utf8').includes('{{'));
});

test('3 窓の札が重なると、起動の確かめが「札」で止まる(重ねないことが大事)', async () => {
  const { r, origin, port } = await buildWithPort({ 試し: true });
  fs.appendFileSync(path.join(r.中身, '_headers'), "\n/canvas\n  Content-Security-Policy: default-src 'none'\n");
  const o = await startOkiba(r.中身, { port });
  try {
    const res = await checkStartup({ expectedOrigin: origin, origin: o.url, isTop: true, path: '/', fetchFn: (p, init) => fetch(`${o.url}${p}`, init), sagyou: { isAvailable: async () => true } });
    assert.equal(res.ok, false);
    assert.equal(res.理由, '札');
  } finally { await o.close(); }
});

test('4 同じ元から 2 回作ると、中身も ZIP も同じ。前のフォルダは触らない', async () => {
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const outBase = path.join(TMP, 'twice');
  const now = new Date('2026-12-08T03:04:00Z');
  const a = build({ origin, outBase, now });
  const before = walk(a.dir);
  const b = build({ origin, outBase, now });
  assert.notEqual(a.dir, b.dir);
  assert.equal(a.zipName, b.zipName);
  const wa = walk(a.中身);
  const wb = walk(b.中身);
  assert.deepEqual(Object.keys(wa), Object.keys(wb));
  for (const [k, v] of Object.entries(wa)) assert.ok(v.equals(wb[k]), k);
  assert.ok(fs.readFileSync(a.zipPath).equals(fs.readFileSync(b.zipPath)));
  const after1 = walk(a.dir);
  assert.deepEqual(Object.keys(after1), Object.keys(before));
  for (const k of Object.keys(before)) assert.ok(before[k].equals(after1[k]), `前のフォルダが変わった: ${k}`);
  assert.equal(path.basename(a.dir), '20261208-1204');
  assert.equal(path.basename(b.dir), '20261208-1204-2');
});

test('5 名簿の指紋・数・ZIP の名前が中身と合う。名簿に無い物は無い', async () => {
  const { r } = await full();
  const files = walk(r.中身);
  const roster = JSON.parse(files['名簿.json'].toString('utf8'));
  const listed = roster.ファイル.map((f) => f.道).sort();
  assert.deepEqual(Object.keys(files).filter((k) => k !== '名簿.json').sort(), listed);
  for (const f of roster.ファイル) {
    assert.equal(sha(files[f.道]), f.指紋, f.道);
    assert.equal(files[f.道].length, f.大きさ);
  }
  assert.equal(roster.窓の指紋, `sha256-${/sha256-([^']+)'/.exec(files._headers.toString())[1]}`);
  const m = /^nocode-koubou-net_(\d+)files_([0-9a-f]{8})\.zip$/.exec(r.zipName);
  assert.ok(m, r.zipName);
  assert.equal(Number(m[1]), Object.keys(files).length);
  assert.equal(m[2], zipFingerprint(Object.entries(files).map(([道, データ]) => ({ 道, データ }))));
  // ZIP を開いた中身が、フォルダの中身と 1 バイトも違わない
  const z = readZip(new Uint8Array(fs.readFileSync(r.zipPath)));
  assert.equal(z.ok, true);
  assert.equal(z.files.length, Object.keys(files).length);
  for (const f of z.files) assert.ok(Buffer.from(f.データ).equals(files[f.名前]), f.名前);
  // 入れない物
  for (const k of Object.keys(files)) {
    const bad = /^(出力|tests|試し|lib)\//.test(k) || k.endsWith('.md') || k === 'server.mjs' || k === 'canvas-agent.js' || k.split('/').some((s) => s.startsWith('.'));
    assert.ok(!bad, k);
  }
  assert.ok(files['v4/icons/LICENSE'] && files['net/about.html'] && files['net/licenses.html'] && files['net/page.css']);
  assert.ok(files['shared/kuchi.mjs'].toString().includes("export * from '../net/kuchi-net.mjs';"));
  // 札の規則: 名簿の HTML ごとに、.html つきの道の規則がある。_headers は 100 行以下
  const h = files._headers.toString();
  assert.ok(h.split('\n').length <= 100);
  for (const k of Object.keys(files).filter((x) => x.endsWith('.html') && x !== 'canvas.html')) {
    assert.ok(h.split('\n').includes(`/${k}`), `札の規則が無い: /${k}`);
  }
});

test('6 --試し の小さな ZIP が作れて、窓の札も付く', async () => {
  const { r, port } = await buildWithPort({ 試し: true });
  assert.match(r.zipName, /^nocode-koubou-net-shiken_\d+files_[0-9a-f]{8}\.zip$/);
  assert.ok(r.数 < 20);
  const o = await startOkiba(r.中身, { port });
  try {
    assert.equal((await fetch(`${o.url}/ない道`)).status, 404);
    const win = await fetch(`${o.url}/canvas.html`);
    assert.equal(win.status, 200);
    assert.match(win.headers.get('content-security-policy'), /^default-src 'none'; script-src 'sha256-/);
  } finally { await o.close(); }
});

test('7 --出どころ の形が悪いと止まる。名簿の悪い道は入らない', () => {
  assert.equal(checkOrigin('https://abc.pages.dev'), 'https://abc.pages.dev');
  assert.equal(checkOrigin('http://127.0.0.1:5999'), 'http://127.0.0.1:5999');
  const badOrigins = ['', undefined, 'http://abc.pages.dev', 'https://abc.pages.dev/', 'https://abc.pages.dev/x', 'https://abc.pages.dev?a=1',
    'https://abc.pages.dev#x', 'https://abc.pages.dev:8443', 'https://user@abc.pages.dev', 'http://localhost:5999', 'http://127.0.0.1',
    'http://127.0.0.1:8830', 'https://127.0.0.1', 'ftp://a.b', 'https://ABC.pages.dev', 'https://abc'];
  for (const bad of badOrigins) assert.throws(() => checkOrigin(bad), undefined, String(bad));
  const badPaths = ['出力/x.html', 'tests/a.mjs', '試し/a.html', 'lib/a.mjs', 'server.mjs', 'canvas-agent.js', 'README.md', '.env',
    'a/.hidden.js', '../a.js', '/a.js', 'a\\b.js', 'x.exe', 'x.zip'];
  for (const bad of badPaths) assert.ok(rosterProblem(bad), bad);
  for (const ok of ['net/about.html', 'v4/icons/LICENSE', 'templates/cafe/見本.png', '_headers']) assert.equal(rosterProblem(ok), null, ok);
});

test('8 出力/ の外へは作らない', () => {
  assert.throws(() => build({ origin: 'https://abc.pages.dev', outBase: path.join(ROOT, 'tests', 'x') }));
  assert.throws(() => build({ origin: 'https://abc.pages.dev', outBase: path.join(ROOT, '..') }));
});

test('8b N13c 近道(リンク)で 出力/ の外へ出られない', () => {
  const link = path.join(TMP, 'link-out');
  const sub = `n13c-outside-${process.pid}`;
  try {
    // 出力/ の中の近道が、出力/ の外(tests/)を指す
    try { fs.symlinkSync(path.join(ROOT, 'tests'), link, 'dir'); } catch { return; } // 近道を作れない環境では見ない
    assert.throws(() => build({ origin: 'https://abc.pages.dev', 試し: true, outBase: path.join(link, sub) }), /出力\/ の中だけ/);
    assert.ok(!fs.existsSync(path.join(ROOT, 'tests', sub)), '外へ書いてしまった');
    assert.ok(build({ origin: 'https://abc.pages.dev', 試し: true, outBase: path.join(TMP, 'ok-in') }).dir);
  } finally { try { fs.unlinkSync(link); } catch { /* 無ければよい */ } }
});
