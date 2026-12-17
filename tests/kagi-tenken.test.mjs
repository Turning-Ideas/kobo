// 鍵の窓の、点検 2026-12-12(別の目 4 つ)の直しの試験(設計書_使いながら直すAI 20-9)。にせの通信だけ。本物には送らない。
// 外すと落ちる: 中身を出してから数える(S-1)・古い鍵を消す script の形(S-2・T-4・T-7)・AI の回数と預け(S-3)・絵の守り(S-4)・祖先の確かめ(M-2)・試しの名簿(D-1)・鍵の断りの文(D-7)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeBridge, AI_PER_MIN, AI_TIMES_NAME, AI_HOLD_NAME } from '../public/kagi/bridge.mjs';
import { makeHand, putKey, HAND_MS } from '../public/kagi/confirm.mjs';
import { W as KW } from '../public/kagi/kagi-words.mjs';
import { OLD_KEY_NAMES } from '../public/net/kagi-client.mjs';
import { saveGhKey } from '../public/net/gh-key.mjs';
import { saveKey } from '../public/net/ai-key.mjs';
import { USAGE_STORE_NAME, MONTHLY_LIMIT, monthKey, maxCostOf } from '../public/net/ai-budget.mjs';
import { collect, importsOf, withWipe, WIPE, svgProblem } from '../ネット用に作る.mjs';
import { isAncestor } from '../機械/見張りを当てる.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAIN = 'https://no-ko-do.pages.dev';
const ORIG = { main: MAIN, host: 'no-ko-do.pages.dev' };
const REPO = 'kobo-org/kobo';
const BOT = 'kobo-iru[bot]';
const GH_KEY = 'github_pat_' + 'Q7w'.repeat(25);
const AI_KEY = 'sk-ant-api03-' + 'x9'.repeat(30);
const memStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
const keyed = () => { const st = memStore(); saveGhKey(GH_KEY, st); saveKey(AI_KEY, st); return st; };
const aiNet = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ content: [], usage: { input_tokens: 10, output_tokens: 10 } }) });
const noNet = async () => ({ ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) });
const M = (op, args, id = 'abcdefghijkl0001') => ({ v: 1, id, op, args });
const bridge = (store, fetchFn = aiNet) => makeBridge({ store, fetchFn, origins: ORIG, repo: REPO, bots: [BOT] });

test('KT-1 確かめの窓は、中身を出したあとに数え始める(S-1)。1 秒は 1000(D-8)', () => {
  assert.equal(HAND_MS, 1000);
  let t = 0;
  const h = makeHand(() => t);
  h.front(); t = 60000;
  assert.equal(h.moved(), false, '中身を出す前は、何秒たって手が動いても押せない');
  h.show(); h.front(); t += HAND_MS - 1;
  assert.equal(h.moved(), false, '出してから 1 秒たつ前');
  t += 1;
  assert.equal(h.moved(), true);
  const src = fs.readFileSync(path.join(ROOT, 'public', 'kagi', 'confirm.mjs'), 'utf8');
  const run = src.slice(src.indexOf('async function runJob'));
  assert.equal((run.match(/hand\.show\(\); front\(\);/g) || []).length, 2, '鍵を入れる時と、ほかの頼みの時の 2 か所');
  const last = run.lastIndexOf('hand.show(); front();');
  assert.ok(run.indexOf('await review(') < last, '読み直しのあとで数え始める');
  assert.ok(run.indexOf('root.append(acts, devBox)') < last, '押す所を出したあとで数え始める');
  assert.equal((run.match(/[^.]front\(\);/g) || []).length, 2, '中身を出す前に front() を呼ぶ所が無い');
});

test('KT-2 古い鍵を消す script は、形で見て、script のある全部のページに入る(S-2・T-4)', () => {
  const page = (head) => `<!doctype html>\n<html lang="ja">\n${head}\n<meta charset="utf-8">\n<script type="module" src="/v4/app.js"></script>\n</head><body></body></html>`;
  const ok = withWipe(page('<head>'), 'x.html');
  assert.equal(ok.search(/<script/i), ok.indexOf(WIPE));
  const bad = [['注釈で包む', '<!-- <head> -->'], ['title で包む', '<title><head></title>'], ['template で包む', '<template><head></template>'], ['前に注釈', '<!-- a --><head>'], ['head が 2 つ', '<head><head>'], ['head に飾り', '<head data-x="1">']];
  for (const [name, head] of bad) assert.throws(() => withWipe(page(head), 'x.html'), /形ではありません|1 つではありません/, name);
  assert.throws(() => withWipe('<html><head><script src="/a.js"></script></head></html>', 'x.html'), /形ではありません/, 'doctype が無い');
  const plain = '<!doctype html><html><head><title>a</title></head><body>字だけ</body></html>';
  assert.equal(withWipe(plain), plain, 'script の無いページはそのまま');
  for (const 試し of [false, true]) {
    const files = collect({ origin: MAIN, 試し }).files;
    for (const f of files) {
      if (!f.道.endsWith('.html') || f.道 === 'canvas.html' || f.道 === 'pv.html') continue; // 窓とプレビューの枠は砂場の中(保存に届かない)
      const t = f.データ.toString('utf8');
      if (/<script/i.test(t)) assert.equal(t.search(/<script/i), t.indexOf(WIPE), `${f.道}(試し=${試し}): 最初の script が古い鍵を消す script`);
    }
    assert.ok(files.some((f) => f.道 === 'net/wipe-old.js'), '消す script そのものも載る');
    const k = files.find((f) => f.道 === 'net/kakunin.html');
    assert.ok(k && k.データ.toString('utf8').includes(WIPE), '確かめのページにも入る');
  }
});

test('KT-3 古い鍵を消す script を動かす: 3 つの鍵だけが消え、保存が投げても止まらない(T-7)', () => {
  const code = fs.readFileSync(path.join(ROOT, 'public', 'net', 'wipe-old.js'), 'utf8');
  const st = memStore();
  for (const n of OLD_KEY_NAMES) st.setItem(n, 'x');
  st.setItem('nocode-koubou-site', '残す');
  vm.runInNewContext(code, { window: { localStorage: st } });
  for (const n of OLD_KEY_NAMES) assert.equal(st.getItem(n), null, n);
  assert.equal(st.getItem('nocode-koubou-site'), '残す');
  vm.runInNewContext(code, { window: { get localStorage() { throw new Error('使えない'); } } });
});

test('KT-4 AI の 1 分の回数は、橋をいくつ作っても合わせて数える(S-3)', async () => {
  const st = keyed();
  let okN = 0; let busy = 0;
  for (let i = 0; i < AI_PER_MIN + 3; i++) {
    const r = await bridge(st).handle(MAIN, M('aiVoice', { voiceData: { turns: [] } }));
    if (r.out.ok) okN++; else if (r.out.kind === 'busy') busy++;
  }
  assert.equal(okN, AI_PER_MIN, '橋を毎回作り直しても 6 回まで');
  assert.equal(busy, 3);
  assert.equal(JSON.parse(st.getItem(AI_TIMES_NAME)).length, AI_PER_MIN, '回数は鍵の窓の保存に置く');
});

test('KT-5 月の上限は、同時に出した分も数える(S-3): 1 つ目が飛んでいる間の 2 つ目は断る・答えが来たら預けを戻す', async () => {
  const st = keyed();
  const big = { pageData: { a: 'x'.repeat(100000) } };
  const one = maxCostOf({ chars: JSON.stringify(big.pageData).length });
  st.setItem(USAGE_STORE_NAME, JSON.stringify({ v: 1, month: monthKey(Date.now()), spent: MONTHLY_LIMIT - one - 1 }));
  let free;
  const gate = new Promise((ok) => { free = ok; });
  const slow = async (...a) => { await gate; return aiNet(...a); };
  const p1 = bridge(st, slow).handle(MAIN, M('aiFix', big));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(JSON.parse(st.getItem(AI_HOLD_NAME)).length, 1, '送る前に預ける');
  const r2 = await bridge(st, slow).handle(MAIN, M('aiFix', big));
  assert.equal(r2.out.kind, 'limit');
  free();
  assert.equal((await p1).out.ok, true);
  assert.deepEqual(JSON.parse(st.getItem(AI_HOLD_NAME)), []);
});

test('KT-6 絵(.svg)の中の動く物は、名前空間の頭つきでも落とす(S-4)。今の絵は全部通る', () => {
  const svg = (x) => `<svg xmlns="http://www.w3.org/2000/svg">${x}</svg>`;
  const bad = ['<script>1</script>', '<x:script xmlns:x="http://www.w3.org/2000/svg">1</x:script>', '<SCRIPT href="a.js"/>', '<foreignObject><p>a</p></foreignObject>', '<svg:foreignObject/>',
    '<rect onclick="a()"/>', '<a href="javascript:a()">a</a>', '<a xlink:href=" javascript:a()">a</a>', '<rect width="1"\nonload="a()"/>', '<iframe src="/v4/"/>'];
  for (const x of bad) assert.ok(svgProblem(svg(x)), x);
  assert.equal(svgProblem('<!DOCTYPE svg [<!ENTITY a "b">]><svg/>'), '絵(.svg)の中の ENTITY');
  for (const x of ['<rect width="10" height="10" fill="#333"/>', '<path d="M0 0L1 1"/><title>description</title>', '<g transform="scale(2)"><circle r="3"/></g>']) assert.equal(svgProblem(svg(x)), null, x);
  for (const f of collect({ origin: MAIN }).files) if (f.道.endsWith('.svg')) assert.equal(svgProblem(f.データ.toString('utf8')), null, f.道);
});

test('KT-7 試しの形でも、載せた JS の読みこみは載せた物の中で閉じている(D-1)', () => {
  for (const 試し of [false, true]) {
    const files = collect({ origin: MAIN, 試し }).files;
    const names = new Set(files.map((f) => f.道));
    for (const f of files) {
      if (!/\.(mjs|js)$/.test(f.道)) continue;
      for (const spec of importsOf(f.データ.toString('utf8')).specs) {
        if (!spec.startsWith('.') && !spec.startsWith('/')) continue;
        const to = spec.startsWith('/') ? spec.slice(1) : path.posix.normalize(path.posix.join(path.posix.dirname(f.道), spec));
        assert.ok(names.has(to), `${f.道} が読む ${spec} が載っていない(試し=${試し})`);
      }
    }
  }
});

test('KT-8 鍵の断りの文は、わけごとに違う(D-7)。古い種類の鍵は classic', async () => {
  const kinds = ['shape', 'expired', 'notVisible', 'noPermission', 'pending', 'classic', 'storage', 'network', 'busy'];
  assert.equal(new Set(kinds.map((k) => KW.keysBadWhy(k))).size, kinds.length - 0);
  assert.equal(KW.keysBadWhy('何か'), KW.keysBad);
  assert.equal((await putKey({ raw: 'ghp_' + 'a'.repeat(36), store: memStore(), repo: REPO, fetchFn: noNet })).why, 'classic');
  assert.equal((await putKey({ raw: 'ちがう字', store: memStore(), repo: REPO, fetchFn: noNet })).why, 'shape');
  const src = fs.readFileSync(path.join(ROOT, 'public', 'kagi', 'confirm.mjs'), 'utf8');
  assert.match(src, /say\.textContent = W\.keysBadWhy\(r\.why\)/);
});

test('KT-9 見張りは、基(今の main)が先(申し出)の祖先の時だけ当てる(M-2)', () => {
  const dir = fs.mkdtempSync(path.join(ROOT, '出力', '_tmp', 'kt9-'));
  const g = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 'a@example.invalid'); g('config', 'user.name', 'a'); g('config', 'commit.gpgsign', 'false');
  fs.writeFileSync(path.join(dir, 'a.txt'), '1'); g('add', '.'); g('commit', '-q', '-m', '1');
  const c1 = g('rev-parse', 'HEAD');
  g('checkout', '-q', '-b', 'eda'); fs.writeFileSync(path.join(dir, 'b.txt'), '1'); g('add', '.'); g('commit', '-q', '-m', 'eda');
  const head = g('rev-parse', 'HEAD');
  g('checkout', '-q', 'main'); fs.writeFileSync(path.join(dir, 'a.txt'), '2'); g('add', '.'); g('commit', '-q', '-m', '2');
  const c2 = g('rev-parse', 'HEAD');
  assert.equal(isAncestor(c1, head, dir), true, '枝を切った所は祖先');
  assert.equal(isAncestor(c2, head, dir), false, 'main が進んだあとは、祖先でない(枝を最新にする)');
  const src = fs.readFileSync(path.join(ROOT, '機械', '見張りを当てる.mjs'), 'utf8');
  const at = src.indexOf('if (!isAncestor(base, head, cwd)) return { ok: false');
  assert.ok(at > 0 && at < src.indexOf('const change = collect(base, head, cwd)'), '差を集める前に見る');
});

// ---- 端末が名簿に無い時(2026-12-12。書いても機械が動かない頼みを作らせない)----
test('KT-10 名簿の読み: 端末が名簿にあれば true・無ければ false・読めない時や形が違う時は null(止めない)', async () => {
  const { readRoster } = await import('../public/net/gh-call.mjs');
  const { deviceOnRoster } = await import('../public/kagi/confirm.mjs');
  const { makeDeviceKey } = await import('../public/kagi/kagi-sign.mjs');
  const dev = await makeDeviceKey();
  const other = await makeDeviceKey();
  const KEY = 'github_pat_' + 'A'.repeat(60);
  const REPO = 'kobo-org/kobo-site';
  const urls = [];
  const net = (status, data) => async (url) => { urls.push(String(url)); return { ok: status < 300, status, headers: { get: () => null }, json: async () => data }; };
  const file = (j) => ({ encoding: 'base64', content: Buffer.from(JSON.stringify(j), 'utf8').toString('base64').replace(/(.{60})/g, '$1\n') });
  const ent = (d, name = 'pc') => ({ 名前: name, 鍵: d.publicJwk });
  const on = (fetchFn) => deviceOnRoster({ device: dev, key: KEY, repo: REPO, fetchFn });
  assert.equal(await on(net(200, file({ 版: 1, 端末: [ent(other), ent(dev, '日本語の名前')] }))), true, '名簿にある');
  assert.match(urls[0], /^https:\/\/api\.github\.com\/repos\/kobo-org\/kobo-site\/contents\/%E6%A9%9F%E6%A2%B0\/%E6%8A%BC%E3%81%99%E4%BA%BA%E3%81%AE%E5%90%8D%E7%B0%BF\.json$/, '読むのは名簿の 1 ファイルだけ');
  assert.equal(await on(net(200, file({ 版: 1, 端末: [ent(other)] }))), false, '名簿に無い');
  assert.equal(await on(net(200, file({ 版: 1, 端末: [] }))), false, '空の名簿');
  // x だけ同じ・形の違う行は、ある事にしない
  assert.equal(await on(net(200, file({ 版: 1, 端末: [{ 名前: 'x', 鍵: { ...dev.publicJwk, y: other.publicJwk.y } }, { 名前: 'y', 鍵: { kty: 'RSA', x: dev.publicJwk.x, y: dev.publicJwk.y } }, null] }))), false);
  // 読めない(404・403)・形が違う(配列でない・base64 でない・JSON でない)時は null
  assert.equal(await on(net(404, {})), null);
  assert.equal(await on(net(403, {})), null);
  assert.equal(await on(net(200, file({ 版: 1, 端末: 'x' }))), null);
  assert.equal(await on(net(200, { encoding: 'none', content: '' })), null);
  assert.equal(await on(net(200, { encoding: 'base64', content: Buffer.from('{こわれた', 'utf8').toString('base64') })), null);
  assert.equal((await readRoster({ key: KEY, repo: REPO, fetchFn: net(200, file({ 版: 1, 端末: [ent(dev)] })) })).devices.length, 1);
  // 確かめの窓: 名簿に無い時は、数え始める(hand.show)より前に止める
  const src = fs.readFileSync(path.join(ROOT, 'public', 'kagi', 'confirm.mjs'), 'utf8');
  const a = src.indexOf('deviceOnRoster({ device, key })) === false');
  assert.ok(a > 0 && a < src.indexOf('hand.show(); front(); // 中身を出した今から'), '止めるのは、押せるようにする前');
  assert.match(src.slice(a, a + 200), /W\.noDevice; okB\.hidden = true; devBox\.open = true; return;/);
});
