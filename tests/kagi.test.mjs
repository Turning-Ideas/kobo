// 鍵の窓の試験(設計書_使いながら直すAI 20 章)。にせの GitHub・にせの Anthropic・にせの窓で動かす。本物には送らない。
// 外すと落ちる: 住所の決まり・橋の送り主の確かめ・試しの工房の確かめ・AI の回数と月の上限・確かめの窓の押せる時・署名・作る道具の読みこみの閉じ方・工房の窓の古い鍵。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { originKind, checkJob, signerOf } from '../public/kagi/kagi-core.mjs';
import { makeBridge, trialOk, AI_PER_MIN, MAX_DATA } from '../public/kagi/bridge.mjs';
import { makeHand, review, perform, putKey, HAND_MS, clean } from '../public/kagi/confirm.mjs';
import { makeDeviceKey } from '../public/kagi/kagi-sign.mjs';
import { makeKagi, ghVia, aiVia, wipeOldKeys, OLD_KEY_NAMES } from '../public/net/kagi-client.mjs';
import { saveGhKey, GH_KEY_STORE_NAME } from '../public/net/gh-key.mjs';
import { saveKey } from '../public/net/ai-key.mjs';
import { USAGE_STORE_NAME, MONTHLY_LIMIT, monthKey } from '../public/net/ai-budget.mjs';
import { SYSTEM_TEXT, } from '../public/net/ai-prompt.mjs';
import { MODEL } from '../public/net/ai-call.mjs';
import * as gh from '../public/net/gh-call.mjs';
import { verifySig } from '../機械/署名.mjs';
import { ownerOnly } from '../見張り.mjs';
import { collectKagi, importsOf, KAGI_NET, collect } from '../ネット用に作る.mjs';
import { mountBig } from '../public/net/ai-big-ui.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAIN = 'https://no-ko-do.pages.dev';
const HOST = 'no-ko-do.pages.dev';
const ORIG = { main: MAIN, host: HOST };
const REPO = 'kobo-org/kobo';
const BOT = 'kobo-iru[bot]';
const GH_KEY = 'github_pat_' + 'Q7w'.repeat(25);
const AI_KEY = 'sk-ant-api03-' + 'x9'.repeat(30);
const S = (c) => c.repeat(40);
const memStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
const keyed = () => { const st = memStore(); saveGhKey(GH_KEY, st); saveKey(AI_KEY, st); return st; };
const stateBody = (state, pr, sha) => `<!-- kobo:state=${state} pr=${pr} sha=${sha} base=${S('b')} -->`;

// にせの GitHub と Anthropic(道ごとに返す)
function fakeNet(routes = {}) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : undefined, headers: init.headers });
    for (const [re, out] of Object.entries(routes)) {
      if (new RegExp(re).test(url)) { const o = typeof out === 'function' ? out(url, init) : out; return { ok: (o.status || 200) < 300, status: o.status || 200, headers: { get: () => null }, json: async () => o.data }; }
    }
    return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
  };
  fn.calls = calls;
  return fn;
}
const trialRoutes = (o = {}) => ({
  [`/repos/${REPO}/pulls/12$`]: { data: { state: o.prState || 'open', head: { ref: 'claude/issue-7-123', sha: S('a') } } },
  [`/repos/${REPO}/issues/7/comments`]: { data: [{ body: stateBody(o.state || 'passed', o.statePr || 12, S('a')), user: { login: BOT, type: 'Bot' } }] },
  'api.anthropic.com': { data: { content: [], usage: { input_tokens: 10, output_tokens: 10 } } },
});

test('KG-1 住所: 本番は字の完全一致・試しは pr-<数>.<置き場> だけ(kagi.・古い版の指紋の住所・http・ほかの置き場は入らない)', () => {
  assert.deepEqual(originKind(MAIN, ORIG), { kind: 'main' });
  assert.deepEqual(originKind(`https://pr-12.${HOST}`, ORIG), { kind: 'trial', pr: 12 });
  for (const o of [`https://kagi.${HOST}`, `https://a1b2c3d4.${HOST}`, `http://${HOST}`, `https://pr-12.${HOST}.evil.example`, `https://pr-0.${HOST}`, `https://pr-x.${HOST}`,
    `https://evil.example`, `https://${HOST}:8443`, `https://pr-12.kagi.${HOST}`, '', null, `${MAIN}/`, 'null']) assert.equal(originKind(o, ORIG), null, String(o));
});

test('KG-2 頼みの形: 決まった動きと形だけ(大きさの上限・指紋・版の名前)', () => {
  assert.ok(checkJob('request', { title: '題', body: '本文' }));
  assert.equal(checkJob('request', { title: '題', body: 'x'.repeat(6001) }), null);
  assert.equal(checkJob('request', { title: ' ', body: '本文' }), null);
  assert.ok(checkJob('merge', { issue: 7, seenSha: S('a') }));
  assert.equal(checkJob('merge', { issue: 7, seenSha: 'abc' }), null);
  assert.equal(checkJob('close', { issue: -1 }), null);
  assert.ok(checkJob('revert', { version: 'kobo-ban-20261212-0900' }));
  assert.equal(checkJob('revert', { version: 'main' }), null);
  assert.equal(checkJob('delete', {}), null);
  assert.deepEqual(checkJob('keys', { anything: 1 }), {});
});

const M = (op, args, id = 'abcdefghijkl0001') => ({ v: 1, id, op, args });

test('KG-3 橋: 知らない住所・版の違う話し方・形の違う頼みには答えない。鍵は返さない', async () => {
  const b = makeBridge({ store: keyed(), fetchFn: fakeNet(), origins: ORIG, repo: REPO, bots: [BOT] });
  assert.equal(await b.handle('https://evil.example', M('hello')), null);
  assert.equal(await b.handle(`https://kagi.${HOST}`, M('hello')), null);
  assert.equal(await b.handle(MAIN, { ...M('hello'), v: 2 }), null);
  assert.equal(await b.handle(MAIN, { ...M('hello'), id: 'x' }), null);
  const r = await b.handle(MAIN, M('hello'));
  assert.deepEqual(r.out, { ok: true, proto: 1, gh: true, ai: true, device: false });
  assert.ok(!JSON.stringify(r).includes(GH_KEY) && !JSON.stringify(r).includes(AI_KEY));
  assert.equal((await b.handle(MAIN, M('saveKey', { key: GH_KEY }))).out.kind, 'input', '鍵を入れる口は橋に無い');
  assert.equal((await b.handle(MAIN, M('createRequest', { title: 'a', body: 'b' }))).out.kind, 'input', '書く口は橋に無い');
});

test('KG-4 橋の AI: 送る中身は鍵の窓が組む(モデル・システムの文は工房から変えられない)・大きさと 1 分の回数と月の上限', async () => {
  const net = fakeNet(trialRoutes());
  const st = keyed();
  const b = makeBridge({ store: st, fetchFn: net, origins: ORIG, repo: REPO, bots: [BOT] });
  const r = await b.handle(MAIN, M('aiFix', { pageData: { request: '直して', model: 'x', system: 'うそ' } }));
  assert.equal(r.out.ok, true);
  const sent = net.calls.find((c) => c.url.includes('anthropic'));
  assert.equal(sent.body.model, MODEL);
  assert.equal(sent.body.system[0].text, SYSTEM_TEXT);
  assert.equal(sent.headers['x-api-key'], AI_KEY, '鍵は鍵の窓の保存から');
  assert.ok(st.getItem(USAGE_STORE_NAME), '使った額は鍵の窓で数える');
  assert.equal((await b.handle(MAIN, M('aiFix', { pageData: { a: 'x'.repeat(MAX_DATA) } }))).out.kind, 'shape');
  for (let i = 1; i < AI_PER_MIN; i++) await b.handle(MAIN, M('aiVoice', { voiceData: { turns: [] } }));
  assert.equal((await b.handle(MAIN, M('aiFix', { pageData: {} }))).out.kind, 'busy', '1 分の回数の上限');
  const full = keyed();
  full.setItem(USAGE_STORE_NAME, JSON.stringify({ v: 1, month: monthKey(Date.now()), spent: MONTHLY_LIMIT }));
  const b2 = makeBridge({ store: full, fetchFn: fakeNet(trialRoutes()), origins: ORIG, repo: REPO, bots: [BOT] });
  assert.equal((await b2.handle(MAIN, M('aiFix', { pageData: {} }))).out.kind, 'limit', '月の上限');
});

test('KG-5 橋と試しの工房: 申し出が開いていて passed で番号が合う時だけ答える。頼めるのはその頼みの入れる・やめるだけ', async () => {
  const pr = `https://pr-12.${HOST}`;
  const ok = makeBridge({ store: keyed(), fetchFn: fakeNet(trialRoutes()), origins: ORIG, repo: REPO, bots: [BOT] });
  assert.equal((await ok.handle(pr, M('readComments', { issue: 7 }))).out.ok, true);
  assert.equal((await ok.handle(pr, M('expect', { id: 'jobjobjobjob0001', action: 'merge', args: { issue: 7, seenSha: S('a') } }))).out.ok, true);
  assert.equal((await ok.handle(pr, M('expect', { id: 'jobjobjobjob0002', action: 'request', args: { title: 'a', body: 'b' } }))).out.kind, 'trial');
  assert.equal((await ok.handle(pr, M('expect', { id: 'jobjobjobjob0003', action: 'merge', args: { issue: 8, seenSha: S('a') } }))).out.kind, 'trial', 'ほかの頼みは入れられない');
  // 試しの工房(AI の書いた物)から読めるのは、その頼みの欄だけ(安全点検 低-2)
  const lst = makeBridge({ store: keyed(), fetchFn: fakeNet({ ...trialRoutes(), [`/repos/${REPO}/issues\\?`]: { data: [{ number: 7, title: 'a', user: { login: 'd' } }, { number: 8, title: 'b', user: { login: 'd' } }] } }), origins: ORIG, repo: REPO, bots: [BOT] });
  assert.equal((await lst.handle(pr, M('readComments', { issue: 8 }))).out.kind, 'trial', 'ほかの頼みの欄は読めない');
  assert.deepEqual((await lst.handle(pr, M('listRequests', { state: 'open', per: 10 }))).out.list.map((x) => x.issue), [7], '一覧はその頼みだけ');
  assert.deepEqual((await lst.handle(MAIN, M('listRequests', { state: 'open', per: 10 }))).out.list.map((x) => x.issue), [7, 8], '本番の工房は全部読める');
  for (const bad of [{ prState: 'closed' }, { state: 'checking' }, { statePr: 13 }]) {
    const b = makeBridge({ store: keyed(), fetchFn: fakeNet(trialRoutes(bad)), origins: ORIG, repo: REPO, bots: [BOT] });
    assert.equal((await b.handle(pr, M('aiFix', { pageData: {} }))).out.kind, 'trial', JSON.stringify(bad));
  }
  assert.deepEqual(await trialOk({ pr: 12, key: GH_KEY, repo: REPO, bots: [BOT], fetchFn: fakeNet(trialRoutes()) }), { issue: 7, sha: S('a') });
});

test('KG-6 橋の預かり: 確かめの窓に中身を渡し、結果を頼んだ住所へだけ返す。知らない番号には答えない', async () => {
  const b = makeBridge({ store: keyed(), fetchFn: fakeNet(), origins: ORIG, repo: REPO, bots: [BOT] });
  await b.handle(MAIN, M('expect', { id: 'jobjobjobjob0009', action: 'request', args: { title: '題', body: '本文', extra: 'x' } }));
  const a = b.fromConfirm({ t: 'ask', id: 'jobjobjobjob0009' });
  assert.deepEqual(a.reply, { t: 'job', id: 'jobjobjobjob0009', who: { kind: 'main', pr: null }, action: 'request', args: { title: '題', body: '本文' } });
  assert.deepEqual(b.fromConfirm({ t: 'ask', id: 'otherotherot0001' }), {});
  const d = b.fromConfirm({ t: 'done', id: 'jobjobjobjob0009', out: { ok: true, issue: 5 } });
  assert.deepEqual(d.forward, { origin: MAIN, msg: { v: 1, job: 'jobjobjobjob0009', out: { ok: true, issue: 5 } } });
  assert.deepEqual(b.fromConfirm({ t: 'done', id: 'jobjobjobjob0009', out: {} }), {}, '1 回だけ');
});

test('KG-7 確かめの窓: 前に来て 1 秒たち、マウスかキーが動くまで押せない。後ろへ回ると戻る', () => {
  let t = 0;
  const h = makeHand(() => t);
  assert.equal(h.moved(), false, '前に来る前');
  h.front(); t = HAND_MS * 5; assert.equal(h.moved(), false, '中身を出す前は、何秒たっても押せない(S-1: GitHub の読み直しが遅い時)');
  t = 0; h.show(); h.front();
  t = HAND_MS - 1; assert.equal(h.moved(), false, '1 秒たつ前');
  t = HAND_MS; assert.equal(h.ready, false, '動くまで');
  assert.equal(h.moved(), true);
  h.back(); assert.equal(h.ready, false);
  h.front(); t += 10; assert.equal(h.moved(), false, '前に戻ってすぐ(ダブルクリックの手口)');
});

test('KG-8 確かめの窓の読み直し: 全員に入れるは passed で指紋が同じ時だけ・試しの工房はその申し出だけ', async () => {
  const net = fakeNet({ ...trialRoutes(), [`/repos/${REPO}/issues/7$`]: { data: { title: '写真を大きく', state: 'open' } } });
  const main = { who: { kind: 'main' }, action: 'merge', args: { issue: 7, seenSha: S('a') } };
  const seen = await review({ job: main, key: GH_KEY, repo: REPO, bots: [BOT], fetchFn: net });
  assert.equal(seen.ok, true);
  // どの申し出かを見せる(安全点検 低-3)
  const shown = Object.fromEntries(seen.lines);
  assert.equal(shown['申し出'], '12 番');
  assert.match(shown['試しの工房'], /^https:\/\/pr-12\./);
  const net2 = fakeNet({ ...trialRoutes(), [`/repos/${REPO}/issues/7$`]: { data: { title: '写真を大きく', state: 'open' } }, [`/repos/${REPO}/pulls/12$`]: { data: { state: 'open', head: { ref: 'claude/issue-7-123', sha: S('a') }, changed_files: 3 } } });
  assert.equal(Object.fromEntries((await review({ job: main, key: GH_KEY, repo: REPO, bots: [BOT], fetchFn: net2 })).lines)['変えたファイル'], '3 個');
  const moved = fakeNet({ ...trialRoutes(), [`/repos/${REPO}/issues/7$`]: { data: { title: '写真を大きく', state: 'open' } }, [`/repos/${REPO}/pulls/12$`]: { data: { state: 'open', head: { ref: 'claude/issue-7-123', sha: S('c') } } } });
  assert.equal((await review({ job: main, key: GH_KEY, repo: REPO, bots: [BOT], fetchFn: moved })).ok, false, '申し出の版が見た版から動いていたら入れない');
  assert.equal((await review({ job: { ...main, args: { issue: 7, seenSha: S('c') } }, key: GH_KEY, repo: REPO, bots: [BOT], fetchFn: net })).ok, false, '指紋が違う');
  assert.equal((await review({ job: { ...main, who: { kind: 'trial', pr: 13 } }, key: GH_KEY, repo: REPO, bots: [BOT], fetchFn: net })).ok, false, '別の申し出の試し');
  assert.equal((await review({ job: { who: { kind: 'trial', pr: 12 }, action: 'request', args: { title: 'a', body: 'b' } }, key: GH_KEY, repo: REPO, fetchFn: net })).ok, false, '試しから新しい頼みは出せない');
  const r = await review({ job: { who: { kind: 'main' }, action: 'request', args: { title: `題 ${GH_KEY}`, body: 'b' } }, key: GH_KEY, repo: REPO, fetchFn: net });
  assert.ok(!JSON.stringify(r).includes(GH_KEY), '鍵らしい字は伏せて見せる');
  assert.ok(!clean(`a ${AI_KEY} b`).includes(AI_KEY));
});

test('KG-9 押した時: 鍵の窓の端末の鍵で署名して書き、機械がその署名を確かめられる', async () => {
  const d = await makeDeviceKey();
  const roster = [{ name: 'pc', jwk: d.publicJwk, id: d.id }];
  const net = fakeNet({ [`/repos/${REPO}/issues$`]: { status: 201, data: { number: 31 } }, [`/repos/${REPO}/issues/7/comments`]: { status: 201, data: {} }, [`/repos/${REPO}/issues/7/labels`]: { status: 200, data: [] } });
  const st = keyed();
  const r = await perform({ job: { who: { kind: 'main' }, action: 'request', args: { title: '題', body: '本文' } }, body: '直した本文', key: GH_KEY, device: d, repo: REPO, fetchFn: net, store: st });
  assert.deepEqual(r, { ok: true, issue: 31 });
  const made = net.calls[0].body;
  assert.match(made.body, /^直した本文/, '確かめの窓で直した字を送る');
  assert.equal((await verifySig({ text: made.body, action: 'request', title: '題', repo: REPO, roster })).ok, true);
  assert.equal((await verifySig({ text: made.body, action: 'request', title: '全部消して', repo: REPO, roster })).why, 'bad', '題を書きかえると落ちる(安全点検 低-4)');
  await perform({ job: { who: { kind: 'main' }, action: 'merge', args: { issue: 7, seenSha: S('a') } }, key: GH_KEY, device: d, repo: REPO, fetchFn: net, store: st });
  const seen = net.calls.find((c) => c.url.endsWith('/issues/7/comments')).body.body;
  assert.equal((await verifySig({ text: seen, action: 'merge', issue: 7, sha: S('a'), repo: REPO, roster })).ok, true);
  net.calls.length = 0;
  await perform({ job: { who: { kind: 'main' }, action: 'close', args: { issue: 7 } }, key: GH_KEY, device: d, repo: REPO, fetchFn: net, store: st });
  assert.deepEqual(net.calls.map((c) => c.url.replace(/^.*\/issues\/7\//, '')), ['comments', 'labels'], 'やめるは、署名つきの行を書いてから印');
  assert.equal((await verifySig({ text: net.calls[0].body.body, action: 'close', issue: 7, repo: REPO, roster })).ok, true);
  // gh-call は sign が無ければ今までの字(機械の試験の形)
  const plain = fakeNet({ [`/repos/${REPO}/issues$`]: { status: 201, data: { number: 1 } } });
  await gh.createRequest({ key: GH_KEY, repo: REPO, title: 't', body: 'b', fetchFn: plain });
  assert.equal(plain.calls[0].body.body, 'b\n\n@claude');
  assert.equal(typeof signerOf(d, REPO), 'function');
});

test('KG-10 鍵を入れる(確かめの窓): 工房の鍵・GitHub の鍵は GitHub で確かめてから・形の違う字は入れない', async () => {
  const net = fakeNet({ '/issues\\?per_page=1': { data: [] }, 'api.github.com/user$': { data: { login: 'y1' } } });
  const st = memStore();
  assert.deepEqual(await putKey({ raw: GH_KEY, store: st, repo: REPO, fetchFn: net }), { ok: true });
  assert.equal(st.getItem(GH_KEY_STORE_NAME) !== null, true);
  assert.equal((await putKey({ raw: 'abc', store: memStore(), repo: REPO, fetchFn: net })).ok, false);
  const no = fakeNet({});
  assert.equal((await putKey({ raw: GH_KEY, store: memStore(), repo: REPO, fetchFn: no })).ok, false, 'GitHub で確かめられない鍵は入れない');
  assert.deepEqual(await putKey({ raw: AI_KEY, store: st, repo: REPO, fetchFn: net }), { ok: true });
});

// にせの窓(工房の側)
function fakeWin({ ready = true } = {}) {
  const listeners = []; const posted = []; const opened = [];
  const frameWin = { postMessage: (m, o) => posted.push([m, o]) };
  // 本物の橋と同じく、読みこんだあと「聞く用意ができた」を送る(ready:false なら送らない)
  const doc = { body: { appendChild: (f) => { f.contentWindow = frameWin; setTimeout(() => { f.fire('load'); if (ready) send({ v: 1, ready: true }, `https://kagi.${HOST}`); }, 0); } },
    createElement: () => { const h = {}; return { style: {}, setAttribute() {}, addEventListener: (t, fn) => { h[t] = fn; }, fire: (t) => h[t] && h[t]() }; } };
  const win = { addEventListener: (t, fn) => { if (t === 'message') listeners.push(fn); }, open: (...a) => { opened.push(a); return null; }, localStorage: memStore() };
  const send = (data, origin, source = frameWin) => listeners.forEach((fn) => fn({ data, origin, source }));
  return { win, doc, posted, opened, frameWin, send };
}
const KAGI = `https://kagi.${HOST}`;

test('KG-11 工房の口: 鍵の窓の住所へだけ送り、鍵の窓の橋からの返事だけ受ける。確かめの窓は押した手の中で開く', async () => {
  const w = fakeWin();
  let n = 0;
  const k = makeKagi({ win: w.win, doc: w.doc, kagiOrigin: KAGI, rand: () => ((n++ % 36) / 36), callMs: 1000 });
  const p = k.hello();
  await new Promise((r) => setTimeout(r, 5));
  const [msg, to] = w.posted[0];
  assert.equal(to, KAGI);
  w.send({ v: 1, id: msg.id, out: { ok: true, proto: 1, gh: true, ai: false } }, 'https://evil.example');
  w.send({ v: 1, id: msg.id, out: { ok: true, proto: 1, gh: true, ai: false } }, KAGI, {});
  w.send({ v: 1, id: msg.id, out: { ok: true, proto: 1, gh: true, ai: false } }, KAGI);
  assert.deepEqual(await p, { ok: true, gh: true, ai: false, device: false });
  assert.equal(k.hasGh(), true);
  const done = ghVia(k).askMerge({ issue: 7, seenSha: S('a') });
  assert.equal(w.opened.length, 1, 'すぐに開く(待たない)');
  assert.match(w.opened[0][0], new RegExp(`^${KAGI}/kagi/confirm\\.html#[a-z0-9]{24}$`));
  assert.match(w.opened[0][2], /noopener/);
  await new Promise((r) => setTimeout(r, 5));
  const ex = w.posted.find(([m]) => m.op === 'expect')[0];
  assert.deepEqual(ex.args, { id: w.opened[0][0].split('#')[1], action: 'merge', args: { issue: 7, seenSha: S('a') } });
  w.send({ v: 1, id: ex.id, out: { ok: true } }, KAGI);
  w.send({ v: 1, job: ex.args.id, out: { ok: true } }, KAGI);
  assert.deepEqual(await done, { ok: true });
  const t = aiVia(k).fix({ a: 1 });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(w.posted.at(-1)[0].op, 'aiFix');
  w.send({ v: 1, id: w.posted.at(-1)[0].id, out: { ok: true, body: {} } }, KAGI);
  assert.equal((await t).ok, true);
});

test('KG-11b 橋が「聞く用意ができた」と知らせるまで頼まない(先に送った頼みが消えるのを防ぐ)。よその住所の知らせは無視', async () => {
  const w = fakeWin({ ready: false });
  const k = makeKagi({ win: w.win, doc: w.doc, kagiOrigin: KAGI, callMs: 1000 });
  k.hello();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(w.posted.length, 0, '読みこみ終わりだけでは送らない');
  w.send({ v: 1, ready: true }, 'https://evil.example');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(w.posted.length, 0, 'よその住所の知らせでは送らない');
  w.send({ v: 1, ready: true }, KAGI);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(w.posted.length, 1, '鍵の窓の橋の知らせで送る');
  assert.equal(w.posted[0][0].op, 'hello');
  const src = fs.readFileSync(path.join(ROOT, 'public', 'kagi', 'bridge.mjs'), 'utf8');
  assert.match(src, /postMessage\(\{ v: PROTO, ready: true \}, '\*'\)/, '橋は中身なしの知らせだけを * に送る');
});

test('KG-12 工房の窓の古い鍵: 鍵の窓の口を作る時に消す(GitHub の鍵・AI の鍵・使った額)', () => {
  const st = keyed();
  st.setItem(USAGE_STORE_NAME, '{}');
  st.setItem('other', 'keep');
  assert.equal(wipeOldKeys(st), 3);
  for (const k of OLD_KEY_NAMES) assert.equal(st.getItem(k), null);
  assert.equal(st.getItem('other'), 'keep');
  const w = fakeWin();
  saveGhKey(GH_KEY, w.win.localStorage);
  makeKagi({ win: w.win, doc: w.doc, kagiOrigin: KAGI });
  assert.equal(w.win.localStorage.getItem(GH_KEY_STORE_NAME), null);
});

test('KG-13 作る道具: 鍵の窓は持ち主の物だけで閉じている。外・AI の物・字でない import() を読むと作らない', () => {
  const c = collectKagi({ origin: MAIN });
  const names = c.files.map((f) => f.道);
  for (const n of names.filter((x) => x !== '_headers' && x !== '名簿.json')) assert.ok(ownerOnly('public/' + n), n);
  for (const n of KAGI_NET) assert.ok(names.includes(n), n);
  assert.ok(names.includes('kagi/confirm.html') && names.includes('kagi/bridge.html'));
  assert.ok(!names.some((n) => n.startsWith('v4/') || n === 'net/ai-big-ui.js' || n === 'net/kagi-client.mjs'), 'AI の書ける物は載せない');
  const h = c.files.find((f) => f.道 === '_headers').データ.toString('utf8');
  assert.match(h, new RegExp(`frame-ancestors ${MAIN} https://\\*\\.${HOST.replace(/\./g, '\\.')}`));
  assert.match(h, /\/kagi\/confirm\.html\n  Content-Security-Policy: [^\n]*frame-ancestors 'none'/);
  assert.match(h, /Cross-Origin-Opener-Policy: same-origin/);
  assert.ok(!h.includes('{{'));
  // 読みこみの見方
  assert.deepEqual(importsOf("import { a } from './a.mjs';\nimport './b.mjs';\nexport { c } from '../net/c.mjs';\n// import x from 'http://e'\n").specs, ['./a.mjs', './b.mjs', '../net/c.mjs']);
  assert.equal(importsOf("const m = await import('./a' + x);").dynamic, true);
  // 悪い見本: 作業用の写しで作らせる
  const tmp = path.join(ROOT, '出力', '_tmp', `kagi-${process.pid}-${Date.now()}`);
  const copy = (mut) => {
    const dir = path.join(tmp, String(Math.random()).slice(2));
    fs.cpSync(path.join(ROOT, 'public', 'kagi'), path.join(dir, 'kagi'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'net'), { recursive: true });
    for (const n of KAGI_NET) fs.copyFileSync(path.join(ROOT, 'public', n), path.join(dir, n));
    fs.mkdirSync(path.join(dir, 'v4'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'v4', 'words.mjs'), 'export const W = 1;');
    mut(dir);
    return dir;
  };
  const stops = (mut, re) => assert.throws(() => collectKagi({ origin: MAIN, root: copy(mut) }), re);
  stops((d) => fs.appendFileSync(path.join(d, 'kagi', 'confirm.mjs'), "\nimport { W } from '../v4/words.mjs';\n"), /無い物を読みます: v4\/words\.mjs/);
  stops((d) => fs.appendFileSync(path.join(d, 'kagi', 'confirm.mjs'), "\nimport x from 'https://evil.example/x.mjs';\n"), /外の物を読みます/);
  stops((d) => fs.appendFileSync(path.join(d, 'kagi', 'bridge.mjs'), "\nconst m = import('./x' + y);\n"), /import\(\) を使えません/);
  stops((d) => fs.appendFileSync(path.join(d, 'kagi', 'bridge.html'), '<script type="module" src="../v4/words.mjs"></script>'), /無い物を読みます/);
  stops((d) => fs.mkdirSync(path.join(d, 'kagi', 'sub')), /フォルダは置けません/);
  // 工房の本体には鍵の窓を載せない・札には鍵の窓の住所が入る
  const main = collect({ origin: MAIN, 鍵の窓: KAGI });
  assert.ok(!main.files.some((f) => f.道.startsWith('kagi/')));
  assert.match(main.files.find((f) => f.道 === '_headers').データ.toString('utf8'), new RegExp(`frame-src 'self' ${KAGI};`));
});

test('KG-14 紫のカード: 鍵が無い時は、押した手の中で鍵の窓の「鍵を入れる」を開き、入ったら続ける', async () => {
  const opened = [];
  let gh0 = false;
  const kagi = { hasGh: () => gh0, open(a) { opened.push(a); gh0 = true; return Promise.resolve({ ok: true }); } };
  const els = [];
  const mk = (tag, cls, text) => { const e = { tag, className: cls, textContent: text ?? '', hidden: false, dataset: {}, children: [], attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, append(...c) { this.children.push(...c); }, appendChild(c) { this.children.push(c); return c; }, replaceChildren(...c) { this.children = c; }, addEventListener(t, fn) { this['on' + t] = fn; }, focus() {}, remove() {}, scrollIntoView() {} }; els.push(e); return e; };
  const button = (cls, text, fn) => { const b = mk('button', cls, text); b.onclick = fn; return b; };
  const log = mk('div');
  const api = { parseRepo: gh.parseRepo, readState: gh.readState, checkAccess: async () => ({ ok: true, login: 'y1' }), listRequests: async () => ({ ok: true, list: [] }) };
  const st = memStore();
  const ui = mountBig({ doc: {}, make: mk, button, store: st, win: {}, log, kagi, repo: REPO, gh: api, stage: 'all' });
  const box = ui.card({ title: '写真を大きく', idea: 'x' }, 'none');
  const ask = els.find((e) => e.attrs['data-ai'] === 'big-ask');
  ask.onclick();
  assert.deepEqual(opened, ['keys'], '鍵の窓の「鍵を入れる」');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(els.find((e) => e.attrs['data-ai'] === 'big-body').hidden, false, '鍵が入ったら本文の面に進む');
  assert.equal(st.getItem('nocode-koubou-gh-login'), 'y1');
  assert.ok(box);
});

// 鍵を持つ job(配る・入れる・戻す・出す)で動く node の入口から、たどれる物は全部持ち主の物(20-7 の 1)
const KEY_ENTRIES = () => [...fs.readdirSync(path.join(ROOT, '機械')).filter((n) => n.endsWith('.mjs')).map((n) => '機械/' + n), 'ネット用に作る.mjs', 'ネット用を確かめる.mjs'];
function closureOf(entries) {
  const seen = new Set(); const dyn = []; const stack = [...entries];
  while (stack.length) {
    const f = stack.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    const lines = fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n');
    let inTpl = false;
    for (const l of lines) {
      if ((l.match(/`/g) || []).length % 2 === 1) inTpl = !inTpl;
      if (inTpl) continue;
      const m = /^(?:import|export)\s[^'"]*?from\s*['"](\.[^'"]+)['"]/.exec(l) || /^import\s+['"](\.[^'"]+)['"]/.exec(l);
      if (m) stack.push(path.relative(ROOT, path.resolve(path.dirname(path.join(ROOT, f)), m[1])).split(path.sep).join('/'));
      if (/\bimport\s*\(\s*(?!['"]node:)/.test(l) && !/^\s*\/\//.test(l)) dyn.push(f);
    }
  }
  return { files: [...seen], dyn };
}
test('KG-15 鍵を持つ job の入口からたどれる物は全部持ち主の物。AI が書ける物を import() で読むのは、段「全部」では動かない 1 か所だけ', async () => {
  const { files, dyn } = closureOf(KEY_ENTRIES());
  assert.ok(files.length >= 20, String(files.length));
  for (const f of files) assert.ok(ownerOnly(f), `持ち主の物でない: ${f}`);
  assert.deepEqual([...new Set(dyn)].sort(), ['機械/共通.mjs', '見張り.mjs'], '字でない import() の場所');
  // 見張り.mjs の import() は、手で動かす時の入口(main)の中だけ(機械は checkChange を読むだけで main を動かさない)
  const w = fs.readFileSync(path.join(ROOT, '見張り.mjs'), 'utf8');
  assert.ok(w.indexOf('await import(') > w.indexOf('async function main('), '見張り.mjs の import() は main の中');
  assert.equal(w.split('await import(').length, 2);
  const { siteChecker } = await import('../機械/共通.mjs');
  assert.equal(await siteChecker({ stage: 'all' }, ROOT), undefined, '段「全部」では model.mjs を読まない');
  assert.equal(typeof (await siteChecker({ stage: 'stage1' }, ROOT)), 'function');
  // 見つける力: AI の物を読む入口・import() を足すと見つける
  const fake = closureOf(['tests/kagi.test.mjs']);
  assert.ok(fake.files.some((f) => !ownerOnly(f)), 'AI の物(tests・public/net の口)を読む入口を見つける');
});

test('KG-16 名簿のフォルダの決まり(20-7 の 8): AI が足した新しいファイルも本番に載る。鍵の窓・説明・札の型・名簿は載せない・近道は止める', async () => {
  const { byFolder, walkPublic } = await import('../ネット用に作る.mjs');
  const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'net', '名簿.json'), 'utf8'));
  assert.deepEqual(roster.フォルダ, ['core/', 'kits/', 'net/', 'shared/', 'templates/', 'v4/']);
  const tree = { 'v4/': ['v4/app.js', 'v4/new-panel.js', 'v4/new-panel.css', 'v4/icons/出どころ.md', 'v4/index.html'], 'net/': ['net/_headers.tmpl', 'net/名簿.json', 'net/new.mjs'], 'kagi/': ['kagi/bridge.mjs'] };
  const got = byFolder({ folders: ['v4/', 'net/', 'kagi/'], skip: new Set(['v4/app.js', 'v4/index.html']), walk: (d) => tree[d] || [] });
  assert.deepEqual(got, ['v4/new-panel.js', 'v4/new-panel.css', 'net/new.mjs']);
  assert.throws(() => byFolder({ folders: ['../'], walk: () => [] }), /フォルダ」の形/);
  assert.throws(() => byFolder({ folders: ['/'], walk: () => [] }), /フォルダ」の形/);
  // 本物の public をたどると、名簿に書いた物がみな見つかる(たどる道具が空にならない)
  const v4 = walkPublic('v4/');
  assert.ok(v4.includes('v4/app.js') && v4.includes('v4/words.mjs'));
  assert.ok(!walkPublic('kagi/').some((p) => !p.startsWith('kagi/')));
  // 今の本番の形: 名簿に無い物は載っていない(フォルダの決まりで増えた物は無い=名簿は今も全部書いてある)
  const c = collect({ origin: MAIN, 鍵の窓: KAGI });
  const listed = new Set([...roster.写す, ...roster.作る, ...roster.あれば, '名簿.json']);
  assert.deepEqual(c.files.map((f) => f.道).filter((p) => !listed.has(p)), []);
  assert.ok(!c.files.some((f) => f.道.startsWith('kagi/') || f.道.endsWith('.md') || f.道.endsWith('.tmpl')));
});

test('KG-17 鍵の窓だけで戻す(20-7 の 10): 版の一覧は閉じた頼みの merged・reverted で版の名前がある物だけ・題の鍵らしい字は伏せる・工房の歴史から開ける', async () => {
  const { listVersions } = await import('../public/kagi/confirm.mjs');
  const { W } = await import('../public/kagi/kagi-words.mjs');
  const st = (state, ver) => ({ body: `<!-- kobo:state=${state} pr=3 sha=${S('a')}${ver ? ` ver=${ver}` : ''} -->`, user: { login: BOT, type: 'Bot' } });
  const net = fakeNet({
    [`/repos/${REPO}/issues\\?`]: { data: [1, 2, 3, 4].map((n) => ({ number: n, title: n === 1 ? `写真 ${GH_KEY}` : `題${n}`, labels: [{ name: gh.BIG_LABEL }], state: 'closed', user: { login: 'y1' } })) },
    [`/issues/1/comments`]: { data: [st('merged', 'kobo-ban-20261212-0900')] },
    [`/issues/2/comments`]: { data: [st('reverted', 'kobo-ban-20261212-1000')] },
    [`/issues/3/comments`]: { data: [st('failed')] },
    [`/issues/4/comments`]: { data: [st('merged', 'kobo-ban-20261212-1100'), { body: st('merged', 'kobo-ban-20991231-0000').body, user: { login: 'evil', type: 'User' } }] },
  });
  const r = await listVersions({ key: GH_KEY, repo: REPO, bots: [BOT], fetchFn: net });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.rows.map((x) => x.ver), ['kobo-ban-20261212-0900', 'kobo-ban-20261212-1000', 'kobo-ban-20261212-1100'], '機械でない人の行は読まない');
  assert.ok(!r.rows[0].title.includes(GH_KEY), '鍵らしい字は伏せる');
  assert.equal(r.rows[1].title, W.revertedTitle);
  assert.equal(W.verText('kobo-ban-20261212-0905'), '2026年12月12日 09:05');
  assert.equal((await listVersions({ key: GH_KEY, repo: REPO, fetchFn: fakeNet({}) })).ok, false);
  // 工房の口: openVersions は鍵の窓の #versions を開くだけ(何も送らない)
  const w = fakeWin();
  const k = makeKagi({ win: w.win, doc: w.doc, kagiOrigin: KAGI });
  k.openVersions();
  assert.deepEqual(w.opened.map((o) => o[0]), [`${KAGI}/kagi/confirm.html#versions`]);
  assert.match(w.opened[0][2], /noopener/);
  assert.equal(w.posted.length, 0);
});

test('KG-11c 鍵の有る無しがまだ分からない時は、もう一度鍵の窓に聞いてから決める(ミスの記録 B-23)', () => {
  const chat = fs.readFileSync(path.join(ROOT, 'public', 'net', 'ai-chat.js'), 'utf8');
  const voice = fs.readFileSync(path.join(ROOT, 'public', 'net', 'ai-voice-ui.js'), 'utf8');
  assert.match(chat, /const sureAi = async \(\) => \{ if \(!hasAi\(\) && !\(kagi\.status && kagi\.status\.ok\)\) await kagi\.hello\(\)/);
  assert.match(chat, /hasKeyFn: \(\) => sureAi\(\)/);
  assert.match(chat, /if \(!\(await sureAi\(\)\)\) \{ waiting = text;/);
  assert.match(voice, /if \(!\(await hasKeyFn\(\)\)\) \{ needKey\(/);
  assert.doesNotMatch(chat, /if \(!hasAi\(\)\) \{ waiting = text;/, '古い形(最初の答えだけで決める)に戻っていない');
});

test('KG-18 安全点検 低-1・低-6: 頼みの番号は当てられない乱数・下のフォルダの git の決まりも持ち主の物', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public', 'net', 'kagi-client.mjs'), 'utf8');
  assert.match(src, /crypto\.getRandomValues/);
  assert.match(src, /const newId = \(rand = cryptoRand\)/);
  assert.doesNotMatch(src, /Math\.random/, '番号に Math.random を使わない');
  for (const p of ['.gitattributes', 'public/v4/.gitattributes', '.gitignore', 'public/.gitignore', 'a/b/.gitmodules']) assert.ok(ownerOnly(p), p);
  assert.ok(!ownerOnly('public/v4/gitignore-help.txt'));
});

test('KG-19 古い鍵を消す script は、工房のページで最初に動く(安全点検 中-2)', async () => {
  const { v4IndexFrom, collect } = await import('../ネット用に作る.mjs');
  const wipe = fs.readFileSync(path.join(ROOT, 'public', 'net', 'wipe-old.js'), 'utf8');
  const names = [...wipe.matchAll(/'(nocode-koubou-[a-z-]+)'/g)].map((m) => m[1]);
  assert.deepEqual(names.sort(), [...OLD_KEY_NAMES].sort(), 'kagi-client と同じ名前を消す');
  assert.ok(ownerOnly('public/net/wipe-old.js'));
  const made = collect({ origin: MAIN }).files.find((f) => f.道 === 'v4/index.html').データ.toString('utf8');
  assert.equal(made.search(/<script\b/i), made.indexOf('<script src="/net/wipe-old.js"></script>'), '本物の作りで、最初の script');
  const src = fs.readFileSync(path.join(ROOT, 'public', 'v4', 'index.html'), 'utf8');
  const sneaky = src.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<script src="/v4/read-keys.js"></script>');
  assert.notEqual(sneaky, src);
  assert.throws(() => v4IndexFrom(sneaky.replace('<head>', '<script src="/v4/x.js"></script>\n<head>'), MAIN), /前に script|形ではありません/, '<head> より前に足した script は落とす');
  assert.ok(v4IndexFrom(sneaky, MAIN).indexOf('wipe-old.js') < v4IndexFrom(sneaky, MAIN).indexOf('read-keys.js'), 'head の中に足した物より先');
  assert.throws(() => v4IndexFrom(src.replace('<head>', '<head><head>'), MAIN), /<head>/);
});

// ---- 橋と鍵の試験の穴(点検 2 回目 T-6・T-8・T-10)----
import { startBridge } from '../public/kagi/bridge.mjs';
import { makeKagi as makeKagiForId } from '../public/net/kagi-client.mjs';
import * as ghCfg from '../public/net/gh-config.mjs';

test('KG-20 橋と試しの工房(T-6): 試しの工房からは、その頼みの入れる・やめるだけ預けられる(頼む・言い直す・戻す・鍵を入れる・ほかの頼みのやめるは断る)', async () => {
  const pr = `https://pr-12.${HOST}`;
  const b = makeBridge({ store: keyed(), fetchFn: fakeNet(trialRoutes()), origins: ORIG, repo: REPO, bots: [BOT] });
  let n = 0;
  const id = () => 'jobjobjobjob' + String(++n).padStart(4, '0');
  const ask = (action, args) => b.handle(pr, M('expect', { id: id(), action, args }));
  for (const [action, args] of [['request', { title: 'a', body: 'b' }], ['again', { issue: 7, body: 'x' }], ['revert', { version: 'kobo-ban-20261209-1000' }], ['keys', {}]]) {
    assert.equal((await ask(action, args)).out.kind, 'trial', action);
  }
  assert.equal((await ask('close', { issue: 8 })).out.kind, 'trial', 'ほかの頼みはやめられない');
  assert.equal((await ask('close', { issue: 7 })).out.ok, true, 'その頼みのやめるは預かる');
  assert.equal((await ask('merge', { issue: 7, seenSha: S('a') })).out.ok, true, 'その頼みの入れるは預かる');
  assert.equal(b.jobs.size, 2, '断った物は預かっていない');
  // 試しの工房の預かりは、確かめの窓に「試し・pr 番号つき」で渡る(確かめの窓が中身を読み直す時の手がかり)
  const [first] = [...b.jobs.keys()];
  assert.deepEqual(b.fromConfirm({ t: 'ask', id: first }).reply.who, { kind: 'trial', pr: 12 });
  // 本番の工房からは全部の動きを預けられる(試しだけを絞っている事の確かめ)
  const m = makeBridge({ store: keyed(), fetchFn: fakeNet(), origins: ORIG, repo: REPO, bots: [BOT] });
  assert.equal((await m.handle(MAIN, M('expect', { id: 'mainmainmain0001', action: 'revert', args: { version: 'kobo-ban-20261209-1000' } }))).out.ok, true);
});

test('KG-21 窓の橋(T-8): 送り主が親の窓でない頼みは答えない。答えは頼んだ住所へだけ・結果は預けた住所へだけ・用意の知らせは中身なし', async () => {
  const sent = [];
  const parent = { postMessage: (msg, to) => sent.push({ msg, to }) };
  const listeners = {};
  const win = { parent, addEventListener: (t, fn) => { listeners[t] = fn; } };
  // BroadcastChannel は、にせ物に入れかえる(本物は試験の終わりを止めてしまう。確かめの窓からの知らせも、ここから入れる)
  const RealBC = globalThis.BroadcastChannel;
  let ch = null;
  globalThis.BroadcastChannel = class { constructor(name) { this.name = name; this.posted = []; ch = this; } postMessage(m) { this.posted.push(m); } close() {} };
  try {
    startBridge(win);
    assert.deepEqual(sent.shift(), { msg: { v: 1, ready: true }, to: '*' }, '用意の知らせは中身なし(* で送るのはこれだけ)');
    const MAINO = ghCfg.MAIN_ORIGIN;
    // 親でない窓(ほかの小窓・開いた窓)からの頼み: 住所が本番でも答えない
    await listeners.message({ source: {}, origin: MAINO, data: M('nope') });
    assert.equal(sent.length, 0, '親でない送り主には答えない');
    // 親からでも、知らない住所なら答えない
    await listeners.message({ source: parent, origin: 'https://evil.example', data: M('nope') });
    assert.equal(sent.length, 0, '知らない住所には答えない');
    // 親で本番の住所: 答えは e.origin へ(* ではない)
    await listeners.message({ source: parent, origin: MAINO, data: M('nope') });
    assert.deepEqual(sent.shift(), { msg: { v: 1, id: 'abcdefghijkl0001', out: { ok: false, kind: 'input' } }, to: MAINO });
    // 預けて、確かめの窓の「終わった」を入れると、預けた住所へだけ返る
    await listeners.message({ source: parent, origin: MAINO, data: M('expect', { id: 'jobjobjobjob0100', action: 'close', args: { issue: 7 } }, 'abcdefghijkl0002') });
    assert.equal(sent.shift().to, MAINO);
    ch.onmessage({ data: { t: 'ask', id: 'jobjobjobjob0100' } });
    assert.equal(ch.posted[0].action, 'close', '確かめの窓へ中身を渡す');
    ch.onmessage({ data: { t: 'done', id: 'jobjobjobjob0100', out: { ok: true } } });
    assert.deepEqual(sent.shift(), { msg: { v: 1, job: 'jobjobjobjob0100', out: { ok: true } }, to: MAINO }, '結果は預けた住所へ');
    assert.equal(sent.length, 0);
  } finally { globalThis.BroadcastChannel = RealBC; }
  // 窓が親を持たない(上の窓として開かれた)時は、何も送らない
  const lone = { addEventListener: () => {} }; lone.parent = lone;
  globalThis.BroadcastChannel = class { constructor() {} postMessage() {} close() {} };
  try { startBridge(lone); } finally { globalThis.BroadcastChannel = RealBC; }
});

test('KG-22 端末の鍵は取り出せない(T-8): 秘密の鍵は extractable:false で、どの形でも書き出せない。公開の鍵だけ名簿に出せる', async () => {
  const d = await makeDeviceKey();
  assert.equal(d.privateKey.extractable, false);
  assert.deepEqual([...d.privateKey.usages].sort(), ['sign']);
  for (const fmt of ['jwk', 'pkcs8']) await assert.rejects(crypto.subtle.exportKey(fmt, d.privateKey), undefined, fmt);
  assert.deepEqual(Object.keys(d.publicJwk).sort(), ['crv', 'kty', 'x', 'y'], '名簿に出すのは公開の鍵の x・y だけ(d は無い)');
});

test('KG-23 鍵の窓の札の送り先(T-8): 入口ごとに通信の先・入れてよい親・窓の切り離しが決まった値だけ', () => {
  const h = collectKagi({ origin: MAIN }).files.find((f) => f.道 === '_headers').データ.toString('utf8');
  const blocks = Object.fromEntries(h.split(/\n(?=\S)/).filter((b) => !b.startsWith('#')).map((b) => { const [p, ...rest] = b.trim().split('\n'); return [p.trim(), Object.fromEntries(rest.map((l) => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }))]; }));
  const csp = (p) => Object.fromEntries(blocks[p]['Content-Security-Policy'].split(';').map((x) => x.trim()).filter(Boolean).map((x) => { const [k, ...v] = x.split(/\s+/); return [k, v]; }));
  for (const p of ['/kagi/confirm.html', '/kagi/confirm', '/kagi/bridge.html', '/kagi/bridge', '/']) assert.deepEqual(csp(p)['default-src'], ["'none'"], p);
  for (const p of ['/kagi/confirm.html', '/kagi/confirm']) {
    assert.deepEqual(csp(p)['connect-src'], ['https://api.github.com'], p + ': 確かめの窓は GitHub だけ(AI へは送らない)');
    assert.deepEqual(csp(p)['frame-ancestors'], ["'none'"], p);
    assert.equal(blocks[p]['Cross-Origin-Opener-Policy'], 'same-origin', p);
    assert.equal(blocks[p]['X-Frame-Options'], 'DENY', p);
  }
  for (const p of ['/kagi/bridge.html', '/kagi/bridge']) {
    assert.deepEqual(csp(p)['connect-src'], ['https://api.github.com', 'https://api.anthropic.com/v1/messages'], p);
    assert.deepEqual(csp(p)['frame-ancestors'], [MAIN, `https://*.${HOST}`], p + ': 入れてよい親は工房の本番と試しの住所だけ');
    assert.equal(blocks[p]['X-Frame-Options'], undefined, p + ': 小窓に入るので DENY は付けない');
  }
  assert.equal(blocks['/*']['Origin-Agent-Cluster'], '?1');
  assert.ok(!/'unsafe-inline'|'unsafe-eval'|\bdata:|\*\s*;/.test(h), 'ゆるめる語が無い');
});

test('KG-11c(動き) 鍵の有る無しがまだ分からない時は、もう一度鍵の窓に聞いてから決める(T-10・ミスの記録 B-23)', async () => {
  // 字(正規表現)でなく、にせの鍵の窓と、何もしない画面の部品で、ページの直しの「送る」を動かして見る
  const { mountAiChat } = await import('../public/net/ai-chat.js');
  const mkEl = (tag) => new Proxy({ tagName: String(tag).toUpperCase(), children: [], style: {}, dataset: {}, attrs: {}, hidden: false, value: '', textContent: '', className: '',
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null; }, removeAttribute(k) { delete this.attrs[k]; },
    append(...c) { this.children.push(...c); }, appendChild(c) { this.children.push(c); return c; }, prepend(...c) { this.children.unshift(...c); }, replaceChildren(...c) { this.children = c; },
    addEventListener() {}, removeEventListener() {}, focus() {}, blur() {}, remove() {}, scrollIntoView() {}, querySelector: () => null, querySelectorAll: () => [], contains: () => false,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }) }, { get: (t, k) => (k in t ? t[k] : undefined) });
  const doc = { createElement: mkEl, createTextNode: (s) => ({ textContent: s }), head: mkEl('head'), body: mkEl('body'), documentElement: mkEl('html'), addEventListener() {}, removeEventListener() {}, querySelector: () => null, getElementById: () => null };
  const win = { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
  // answerAt: 何回目の hello で「鍵あり」と答えるか(0 = 答えない)。firstOk: 最初から鍵の窓に聞けているか
  const run = async ({ answerAt, firstOk = false }) => {
    let hellos = 0; let ai = false; let reads = 0;
    const kagi = { status: { ok: firstOk }, hasAi: () => ai, hasGh: () => false,
      hello: async () => { hellos++; if (answerAt && hellos >= answerAt) { ai = true; kagi.status = { ok: true, ai: true }; } return kagi.status; },
      call: async () => ({ ok: false, kind: 'offline' }), open: () => Promise.resolve({ ok: false }) };
    const studio = { site: { read: () => { reads++; return {}; } }, page: () => 'p1', overlay: null };
    const ui = mountAiChat({ kuchi: { MODE: 'net' }, studio, doc, win, store: null, kagi, css: false });
    assert.equal(ui.active, true);
    await ui.send('写真を大きく');
    return { hellos, passed: reads > 0 };
  };
  // 最初の hello の答えがまだ「鍵なし・聞けていない」でも、送る時にもう一度聞き、鍵があれば先へ進む(鍵を入れてと出さない)
  assert.deepEqual(await run({ answerAt: 2 }), { hellos: 2, passed: true }, 'もう一度聞いて進む');
  // 聞き直しても鍵が無ければ、先へ進まない(鍵を入れる面へ)
  assert.deepEqual(await run({ answerAt: 0 }), { hellos: 2, passed: false }, '鍵が無ければ進まない');
  // もう鍵の窓に聞けていて鍵なしと分かっている時は、聞き直さない
  assert.deepEqual(await run({ answerAt: 0, firstOk: true }), { hellos: 1, passed: false }, '分かっている時は聞き直さない');
});

test('KG-18(動き) 頼みの番号は当てられない乱数(T-10): Math.random を固めても番号は毎回ちがい、crypto の乱数を使う', async () => {
  const opened = [];
  const win = { addEventListener() {}, open: (u) => { opened.push(u); return null; }, localStorage: memStore() };
  const doc = { createElement: () => ({ setAttribute() {}, style: {}, addEventListener() {}, contentWindow: { postMessage() {} } }), body: { appendChild() {} } };
  const realRandom = Math.random; const realGet = crypto.getRandomValues;
  let cryptoCalls = 0;
  Math.random = () => 0;
  crypto.getRandomValues = function (a) { cryptoCalls++; return realGet.call(crypto, a); };
  try {
    const k = makeKagiForId({ win, doc, kagiOrigin: `https://kagi.${HOST}`, callMs: 5, jobMs: 5, store: memStore() });
    k.open('close', { issue: 7 }); k.open('close', { issue: 7 });
    await new Promise((r) => setTimeout(r, 20));
  } finally { Math.random = realRandom; crypto.getRandomValues = realGet; }
  const ids = opened.map((u) => u.split('#')[1]);
  assert.equal(ids.length, 2);
  for (const i of ids) assert.match(i, /^[a-z0-9]{24}$/);
  assert.notEqual(ids[0], ids[1], 'Math.random を固めても番号は同じにならない');
  assert.ok(cryptoCalls >= 24, 'crypto の乱数を使う');
});
