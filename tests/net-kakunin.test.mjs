// 単位 N19: 上げた後の確かめのページ(public/net/kakunin.js)の試験。動かし方: node --test tests/net-kakunin.test.mjs
// ブラウザは使わない。置き場のまね(tests/net-okiba.mjs)に作った中身を配り、kakunin.js の runChecks を Node から呼ぶ。
// 書き先は 出力/_tmp/ の下だけ。番号は空き番号。外へ通信しない。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { build } from '../ネット用に作る.mjs';
import { startOkiba } from './net-okiba.mjs';
import { runChecks, render } from '../public/net/kakunin.js';
import { safeCleanTmp } from './_片づけ.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `net-kakunin-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 1000 }); }); // 中身を何回も作るので 500 では足りない(ワイヤーフレーム 3 つを足した 2026-12-10)

const freePort = () => new Promise((res, rej) => {
  const s = net.createServer();
  s.on('error', rej);
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
});
// 全部入りは 1 回だけ作り、ほかの試験は中身を写して壊す(後始末の道具が 500 個までのため)
// 壊す試験は --試し の小さな中身を写して使う。全部入りは 1 回目と 7 の試験だけ
const shared = {};
async function base(full = false) {
  const key = full ? 'full' : 'small';
  if (!shared[key]) {
    const port = await freePort();
    const origin = `http://127.0.0.1:${port}`;
    shared[key] = { port, origin, r: build({ origin, outBase: path.join(TMP, key), ...(full ? {} : { 試し: true }) }) };
  }
  return shared[key];
}
// 写す時に、除く道(中身の下の道)を指せる(消す代わりに、写さない)
function copyTree(src, dst, skip = [], rel = '') {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (skip.includes(r)) continue;
    if (e.isDirectory()) copyTree(path.join(src, e.name), path.join(dst, e.name), skip, r);
    else fs.copyFileSync(path.join(src, e.name), path.join(dst, e.name));
  }
}
let n = 0;
async function runOn(mutate, skip = [], full = false) {
  const { port, origin, r } = await base(full);
  const dir = path.join(TMP, `c${++n}`);
  copyTree(r.中身, dir, skip);
  if (mutate) mutate(dir);
  const o = await startOkiba(dir, { port });
  try {
    return await runChecks({ origin, fetchFn: (p, init) => fetch(`${o.url}${p}`, { ...init, headers: { connection: 'close' } }) });
  } finally { await o.close(); }
}
const bad = (res) => res.項目.filter((x) => !x.ok).map((x) => x.名前);

test('1 正しい中身は、全部 ○', async () => {
  const res = await runOn(null, [], true);
  assert.deepEqual(bad(res), []);
  assert.equal(res.全部, true);
  assert.ok(res.数 >= 10, `項目の数 ${res.数}`);
});

test('2 名簿の指紋を 1 つ変えると ×', async () => {
  const res = await runOn((d) => {
    const f = path.join(d, '名簿.json');
    const r = JSON.parse(fs.readFileSync(f, 'utf8'));
    r.ファイル[0].指紋 = crypto.createHash('sha256').update('ちがう').digest('hex');
    fs.writeFileSync(f, JSON.stringify(r));
  });
  assert.equal(res.全部, false);
  assert.ok(bad(res).some((x) => x.includes('指紋が合う')), bad(res).join('|'), bad(res).join('|'));
});

test('3 ファイルが 1 つ無いと ×。1 字変わっても ×', async () => {
  const a = await runOn(null, ['net/fuda-check.mjs']);
  assert.ok(bad(a).some((x) => x.includes('指紋が合う')), bad(a).join('|'));
  const b = await runOn((d) => fs.appendFileSync(path.join(d, 'net', 'fuda-check.mjs'), ' '));
  assert.ok(bad(b).some((x) => x.includes('指紋が合う')), bad(b).join('|'));
});

test('4 札を外すと ×(工房の札・窓の札)', async () => {
  const strip = (name) => (d) => {
    const f = path.join(d, '_headers');
    const out = []; let skip = false;
    for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
      if (!line.startsWith(' ') && line.trim()) skip = line.trim() === name;
      if (!skip) out.push(line);
    }
    fs.writeFileSync(f, out.join('\n'));
  };
  const a = await runOn(strip('/net/kakunin'));
  assert.ok(bad(a).some((x) => x.includes('工房の HTML の札')), bad(a).join('|'), bad(a).join('|'));
  const b = await runOn(strip('/canvas'));
  assert.ok(bad(b).some((x) => x.includes('窓の札')), bad(b).join('|'), bad(b).join('|'));
});

test('4-2 プレビューの枠の札: 1 字でも違うと ×(/pv.html と /pv を別々に見る)。〔対照〕変えなければ ○', async () => {
  // 全部入りの中身を、写さずにそのまま配る(後始末の道具の数の上限のため)。札は、返事の頭を途中で書きかえて変える
  const { port, origin, r } = await base(true);
  const o = await startOkiba(r.中身, { port });
  const PV = 'プレビューの枠の札';
  const run = (route, change) => runChecks({
    origin,
    fetchFn: async (p, init) => {
      const res = await fetch(`${o.url}${p}`, { ...init, headers: { connection: 'close' } });
      if (p !== route || !change || !init || init.method !== 'HEAD') return res; // 札を見る頼み(HEAD)だけ変える。中身の指紋を見る頼み(GET)はそのまま
      const h = new Headers(res.headers);
      const csp = h.get('content-security-policy');
      assert.equal(typeof csp, 'string', `${p} に札がある`);
      const next = change(csp);
      assert.notEqual(next, csp, '試験の書きかえが効いている');
      h.set('content-security-policy', next);
      return new Response(null, { status: res.status, headers: h });
    },
  });
  try {
    const good = await run(null, null);
    const item = good.項目.find((x) => x.名前.includes(PV));
    assert.ok(item && item.ok === true, '〔対照〕変えなければ ○');
    const changes = [
      ['/pv.html', (c) => c.replace("frame-ancestors 'self'", "frame-ancestors 'selg'")], // 1 字ちがい
      ['/pv.html', (c) => c.replace('sandbox allow-scripts', 'sandbox allow-script')],     // 1 字足りない
      ['/pv', (c) => `${c};`],                                                              // 1 字多い
      ['/pv', (c) => c.replace("connect-src 'none'", "connect-src 'self'")],                // ゆるめた
    ];
    for (const [route, change] of changes) {
      const res = await run(route, change);
      const x = res.項目.find((y) => y.名前.includes(PV));
      assert.ok(x && x.ok === false, `${route}: × になる`);
      assert.equal(x.詳しく, `${route}(札が違う)`, 'どの道の札かが出る(もう片方は当たらない)');
      assert.deepEqual(bad(res), [x.名前], 'ほかの項目は ○ のまま');
      assert.equal(res.全部, false);
    }
  } finally { await o.close(); }
});

test('5 札が 2 つ重なると ×。script-src に外の物が入ると ×', async () => {
  const a = await runOn((d) => fs.appendFileSync(path.join(d, '_headers'), "\n/net/kakunin\n  Content-Security-Policy: default-src 'none'\n"));
  assert.ok(bad(a).some((x) => x.includes('工房の HTML の札')), bad(a).join('|'));
  const b = await runOn((d) => {
    const f = path.join(d, '_headers');
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace("script-src 'self';", "script-src 'self' https://x.example;"));
  });
  assert.ok(bad(b).some((x) => x.includes('工房の HTML の札')), bad(b).join('|'));
});

test('6 無い道が 200 になる・canvas-agent.js が出ると ×', async () => {
  const a = await runOn(null, ['404.html']);
  assert.ok(bad(a).some((x) => x.includes('無い道')), bad(a).join('|'), bad(a).join('|'));
  const b = await runOn((d) => fs.writeFileSync(path.join(d, 'canvas-agent.js'), '// x'));
  assert.ok(bad(b).some((x) => x.includes('canvas-agent.js')), bad(b).join('|'), bad(b).join('|'));
});

test('7 出どころが名簿と違うと ×', async () => {
  // 別の出どころで作った中身(名簿の出どころが、いまの住所と違う)を、この住所に置いた形
  const res = await runOn((d) => {
    const f = path.join(d, '名簿.json');
    const ro = JSON.parse(fs.readFileSync(f, 'utf8'));
    ro.出どころ = 'https://other.pages.dev';
    fs.writeFileSync(f, JSON.stringify(ro));
  });
  assert.ok(bad(res).some((x) => x.includes('出どころ')), bad(res).join('|'));
});

test('8 画面に出す字は textContent だけ。インラインの script・style が無い', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public', 'net', 'kakunin.js'), 'utf8');
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(src));
  const html = fs.readFileSync(path.join(ROOT, 'public', 'net', 'kakunin.html'), 'utf8');
  assert.ok(!/<script(?![^>]*\bsrc=)/.test(html), 'インラインの script');
  assert.ok(!/<style|style=/.test(html), 'インラインの style');
  const mk = () => ({ textContent: '', children: [], appendChild(c) { this.children.push(c); } });
  const els = { matome: mk(), kekka: mk() };
  const doc = { getElementById: (i) => els[i], createElement: () => mk() };
  render(doc, { 項目: [{ 名前: '<b>x</b>', ok: false, 詳しく: '<img>' }], 数: 1, 良い: 0, 全部: false });
  assert.equal(els.kekka.children[0].textContent, '× <b>x</b>(<img>)');
});
