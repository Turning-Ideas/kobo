// 鍵の窓(設計書_使いながら直すAI 20 章)の、本物の Chrome(頭なし)での通し。
// 工房と鍵の窓を 127.0.0.1 の 2 つの番号で配り(本番の no-ko-do.pages.dev と kagi.no-ko-do.pages.dev と同じ「同じサイト・別の出どころ」)、
// 紫のカード → 鍵の窓の確かめの窓 → 頼みの欄 → 試し → 全員に入れる → 鍵の窓の版の一覧から戻す、を人と同じ手で通す。
// 本物の AI・本物の GitHub は呼ばない(どの窓の頼みも DevTools の Fetch の口で止め、にせの返事を返す。名前も「無い」に向ける)。鍵は にせ物。
// 見る物: 鍵は鍵の窓の保存にだけある・工房の窓の保存と工房の頼みに鍵が出ない・工房が外へ直接送らない・確かめの窓は 1 秒と手の動きまで押せない・
//   署名の行が付く・札の違反 0・例外 0。
// 動かし方: node tests/kagi-browser.mjs   (この PC の中・127.0.0.1 だけ。番号は空き番号。8765・8770・4800・4801・4910・8807・8820・8830 に触れない)
// 書き先: 出力/_tmp/kagib-<pid>-<時刻>/(一時)・出力/_tmp/kagi-browser-result.json・出力/点検/net/(撮った絵)
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch } from '../試し/cdp-lib.mjs';
import { MODEL } from '../public/net/ai-call.mjs';
import { W as KW } from '../public/kagi/kagi-words.mjs';
import { startTwo, seedVault, readVault, catchPopups, pressConfirm, shotOf } from './kagi-browser-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `kagib-${process.pid}-${Date.now()}`);
const SHOT = path.join(ROOT, '出力', '点検', 'net');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {} };
const ok = (name, pass, detail = {}) => { R.項目[name] = { pass: !!pass, ...detail }; console.log(pass ? '○' : '×', name, JSON.stringify(detail).slice(0, 400)); };
const BLOCKED = [8830, 4800, 4801, 4910, 8765, 8770, 8807, 8820];
const AI_KEY = 'sk-ant-api99-test-' + 'Ab3'.repeat(14);
const GH_KEY = 'github_pat_' + 'Zt7Q9'.repeat(17);
const REPO = 'kobo-org/kobo-site';
const BOT = 'kobo-iru-kakari[bot]';
const SHA1 = 'a1'.repeat(20);
const VER = 'kobo-ban-20261212-1500';
const START_UP = '!!document.getElementById("v4-start") && document.querySelectorAll("#v4-start [data-card]").length >= 1';
const EDITOR_UP = '!!document.querySelector(\'[data-v4="screen"]\') && !document.getElementById("v4-start") && !!(window.v4studio && window.v4studio.canvas && window.v4studio.canvas.測り())';

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => (BLOCKED.includes(p) ? freePort().then(resolve, reject) : resolve(p))); });
  });
}

const MEMO = { title: 'ボタンが固く見える', scene: '上の帯のボタン', trouble: 'ボタンの角が四角くて固い感じがする', idea: 'ボタンの角を丸くして、やさしい色にする', weight: 'low', weightNote: '小さな望み', bigArea: 'look' };
const voiceBody = (message, memo) => ({ id: 'msg_fake_v', type: 'message', role: 'assistant', model: MODEL, content: [{ type: 'text', text: JSON.stringify({ message, hasMemo: !!memo, memo }) }], stop_reason: 'end_turn', usage: { input_tokens: 600, output_tokens: 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } });

// ---------- にせの GitHub ----------
const GH = { issues: [], comments: new Map(), calls: [], next: 1 };
function ghAnswer(rq) {
  const u = new URL(rq.url);
  const body = rq.postData ? JSON.parse(rq.postData) : undefined;
  const auth = rq.headers.Authorization || rq.headers.authorization || '';
  GH.calls.push({ method: rq.method, path: u.pathname, body, auth });
  if (auth !== `Bearer ${GH_KEY}`) return [401, { message: 'Bad credentials' }];
  if (u.pathname === '/user') return [200, { login: 'designer', type: 'User' }];
  const base = `/repos/${REPO}`;
  if (!u.pathname.startsWith(base)) return [404, {}];
  const p = u.pathname.slice(base.length);
  if (p === '/issues' && rq.method === 'GET') {
    const st = u.searchParams.get('state') || 'open'; const lb = u.searchParams.get('labels'); const cr = u.searchParams.get('creator');
    return [200, GH.issues.filter((i) => (st === 'all' || i.state === st) && (!lb || i.labels.includes(lb)) && (!cr || i.user.login === cr)).slice().reverse()];
  }
  if (p === '/issues' && rq.method === 'POST') {
    const it = { number: GH.next++, title: body.title, body: body.body, labels: [...body.labels], state: 'open', user: { login: 'designer', type: 'User' } };
    GH.issues.push(it); GH.comments.set(it.number, []);
    return [201, it];
  }
  if (decodeURIComponent(p) === '/contents/機械/押す人の名簿.json') {
    if (!Array.isArray(GH.roster)) return [404, {}];
    return [200, { encoding: 'base64', content: Buffer.from(JSON.stringify({ 版: 1, 端末: GH.roster }), 'utf8').toString('base64') }];
  }
  let m = /^\/issues\/(\d+)$/.exec(p);
  if (m) { const it = GH.issues.find((i) => i.number === Number(m[1])); return it ? [200, it] : [404, {}]; }
  m = /^\/issues\/(\d+)\/comments$/.exec(p);
  if (m) {
    const list = GH.comments.get(Number(m[1]));
    if (!list) return [404, {}];
    if (rq.method === 'POST') { const c = { body: body.body, user: { login: 'designer', type: 'User' } }; list.push(c); return [201, c]; }
    return [200, list];
  }
  m = /^\/issues\/(\d+)\/labels$/.exec(p);
  if (m && rq.method === 'POST') { const it = GH.issues.find((i) => i.number === Number(m[1])); if (!it) return [404, {}]; it.labels.push(...body.labels); return [200, it.labels.map((name) => ({ name }))]; }
  m = /^\/pulls\/(\d+)$/.exec(p);
  if (m) return [200, { number: Number(m[1]), state: 'open', head: { ref: 'claude/issue-1-1', sha: SHA1 } }];
  return [404, {}];
}

const AI_QUEUE = [];
const AI_SEEN = [];
const NET = { main: [], popup: [], bridge: [] }; // 窓ごとの頼み(url と、送った札)
const VIOL = [];
const BRIDGES = [];
const ERR = [];

// 1 つの窓(工房・確かめの窓)に、見張りとにせの返事を付ける
async function wire(cdp, sessionId, kind, resume) {
  const STEPS = (wire.steps = wire.steps || []);
  const S = (m, p) => { STEPS.push(kind + ":" + m); return cdp.send(m, p, sessionId).then((r) => { STEPS.push(kind + ":" + m + " ok"); return r; }); };
  const fulfill = (requestId, code, headers, text) => S('Fetch.fulfillRequest', { requestId, responseCode: code, responseHeaders: headers, body: Buffer.from(text).toString('base64') }).catch(() => {});
  cdp.handlers.push((m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Runtime.exceptionThrown') ERR.push(`${kind}: 例外 ${String(p.exceptionDetails.text).slice(0, 160)} ${String(p.exceptionDetails.exception?.description || '').slice(0, 160)}`);
    else if (m.method === 'Network.requestWillBeSent') NET[kind].push({ url: p.request.url, headers: p.request.headers, frame: p.frameId, body: p.request.postData || '' });
    else if (m.method === 'Log.entryAdded') {
      const t = String(p.entry.text);
      if (/Content Security Policy|Refused to/.test(t)) VIOL.push(`${kind}: ${t.slice(0, 200)}`);
      else if (p.entry.level === 'error' && !t.startsWith('Failed to load resource')) ERR.push(`${kind}: ログ ${t.slice(0, 160)}`);
    } else if (false) {
      const rq = p.request;
      const origin = rq.headers.Origin || rq.headers.origin || '*';
      const cors = [{ name: 'access-control-allow-origin', value: origin }, { name: 'access-control-allow-headers', value: 'authorization, accept, x-github-api-version, content-type, x-api-key, anthropic-version, anthropic-dangerous-direct-browser-access' }, { name: 'access-control-allow-methods', value: 'GET, POST, OPTIONS' }, { name: 'content-type', value: 'application/json' }];
      if (rq.method === 'OPTIONS') { fulfill(p.requestId, 204, cors, ''); return; }
      if (rq.url.startsWith('https://api.github.com/')) { const [code, data] = ghAnswer(rq); fulfill(p.requestId, code, cors, JSON.stringify(data)); return; }
      AI_SEEN.push({ kind, url: rq.url, headers: rq.headers, body: rq.postData || '' });
      const r = AI_QUEUE.shift() || { status: 500, body: { type: 'error', error: { type: 'api_error', message: 'fake' } } };
      fulfill(p.requestId, r.status, cors, JSON.stringify(r.body));
    }
  });
  // 止めている窓でも答える物(Fetch・Network)を先に入れ、動かしてから残り(Page などは動くまで答えない事がある)
  // 止めている窓は Fetch のほかは動くまで答えない事がある。Fetch を入れたらすぐ動かす
  if (resume) await resume();
  await S('Network.enable');
  await S('Network.setCacheDisabled', { cacheDisabled: true });
  await S('Runtime.enable');
  await S('Log.enable');
  await S('Page.enable');
  await S('Emulation.setFocusEmulationEnabled', { enabled: true });
}

async function openMain(cdp, url) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  await wire(cdp, sessionId, 'main');
  // 鍵の窓の橋は Origin-Agent-Cluster で別の動き手になる(別の的)。読みこむ前に止めて、同じ見張りとにせの返事を付ける
  cdp.handlers.push(async (m) => {
    if (m.method !== 'Target.attachedToTarget' || m.sessionId !== sessionId) return;
    const { sessionId: child, targetInfo, waitingForDebugger } = m.params;
    if (targetInfo.type === 'iframe') { BRIDGES.push(child); wire(cdp, child, 'bridge').catch((e) => ERR.push('wire ' + e.message)); }
    if (waitingForDebugger) cdp.send('Runtime.runIfWaitingForDebugger', {}, child).catch(() => {});
  });
  await S('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  await S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await S('Page.navigate', { url });
  const ev = async (expr, tries = 0) => {
    // 読みこみ直しの途中は「動く所が無い」と返る。少し待って聞き直す(試験の道具の都合。工房の動きは変えない)
    let r;
    try {
      r = await Promise.race([S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }), sleep(20000).then(() => { throw new Error('評価の答えが来ない: ' + expr.slice(0, 80)); })]);
    } catch (e) {
      if (tries < 20 && /execution context|Execution context was destroyed/.test(String(e.message))) { await sleep(250); return ev(expr, tries + 1); }
      throw e;
    }
    if (r.exceptionDetails) throw new Error('評価の失敗: ' + String(r.exceptionDetails.text).slice(0, 160));
    return r.result.value;
  };
  const wait = async (expr, ms = 15000) => { const t = Date.now(); for (;;) { let v = null; try { v = await ev(expr); } catch { v = null; } if (v) return true; if (Date.now() - t > ms) return false; await sleep(50); } };
  const mouse = (type, x, y, o = {}) => S('Input.dispatchMouseEvent', { type, x, y, button: o.button || 'none', buttons: o.buttons || 0, clickCount: o.clickCount || 0 });
  const pressEl = async (sel, ms = 15000) => {
    if (!(await wait(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const r = e.getBoundingClientRect(); return !e.closest('[hidden]') && r.width > 0; })()`, ms))) throw new Error('画面に無い: ' + sel);
    await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'nearest' }); true`);
    const r = await ev(`(() => { const x = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; })()`);
    await mouse('mouseMoved', r.x, r.y);
    await mouse('mousePressed', r.x, r.y, { button: 'left', buttons: 1, clickCount: 1 });
    await mouse('mouseReleased', r.x, r.y, { button: 'left', buttons: 0, clickCount: 1 });
  };
  const typeInto = async (sel, text) => { await ev(`var e = document.querySelector(${JSON.stringify(sel)}); e.focus(); e.value = ''; true;`); await S('Input.insertText', { text }); };
  const shot = async (file) => { const r = await S('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
  return { S, ev, wait, pressEl, typeInto, shot, sessionId };
}
const shown = (s) => `(() => { const e = document.querySelector(${JSON.stringify(s)}); if (!e) return false; const r = e.getBoundingClientRect(); return !e.closest('[hidden]') && r.width > 0 && r.height > 0; })()`;
const txt = (s) => `((document.querySelector(${JSON.stringify(s)}) || {}).textContent || '')`;

async function main() {
  const two = await startTwo({ tmp: TMP, freePort, repo: REPO, bots: [BOT] });
  const { ORIGIN, KORIGIN } = two;
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'), ['--host-resolver-rules=MAP api.anthropic.com ~NOTFOUND, MAP api.github.com ~NOTFOUND, MAP *.no-ko-do.pages.dev ~NOTFOUND']);
    R.ブラウザ = br.version;
    const cdp = br.cdp;
    // GitHub と AI の頼みは、どの窓から出ても、ブラウザ全体の Fetch の口で止めてにせの返事を返す(窓ごとに止めないので順番の取り合いが無い)
    const bFulfill = (requestId, code, headers, text) => cdp.send('Fetch.fulfillRequest', { requestId, responseCode: code, responseHeaders: headers, body: Buffer.from(text).toString('base64') }).catch(() => {});
    cdp.handlers.push((m) => {
      if (m.method !== 'Fetch.requestPaused' || m.sessionId) return;
      const p = m.params; const rq = p.request;
      const origin = rq.headers.Origin || rq.headers.origin || '*';
      const cors = [{ name: 'access-control-allow-origin', value: origin }, { name: 'access-control-allow-headers', value: 'authorization, accept, x-github-api-version, content-type, x-api-key, anthropic-version, anthropic-dangerous-direct-browser-access' }, { name: 'access-control-allow-methods', value: 'GET, POST, OPTIONS' }, { name: 'content-type', value: 'application/json' }];
      if (rq.method === 'OPTIONS') { bFulfill(p.requestId, 204, cors, ''); return; }
      if (rq.url.startsWith('https://api.github.com/')) { const [code, data] = ghAnswer(rq); bFulfill(p.requestId, code, cors, JSON.stringify(data)); return; }
      AI_SEEN.push({ kind: origin, url: rq.url, headers: rq.headers, body: rq.postData || '' });
      const r = AI_QUEUE.shift() || { status: 500, body: { type: 'error', error: { type: 'api_error', message: 'fake' } } };
      bFulfill(p.requestId, r.status, cors, JSON.stringify(r.body));
    });
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: 'https://api.anthropic.com/*', requestStage: 'Request' }, { urlPattern: 'https://api.github.com/*', requestStage: 'Request' }] });
    const popups = await catchPopups(cdp, KORIGIN + '/kagi/confirm.html', async (sessionId) => { await wire(cdp, sessionId, 'popup'); return {}; });
    const TG = []; cdp.handlers.push((m) => { if (!m.sessionId && /^Target\.(targetCreated|attachedToTarget)$/.test(m.method)) TG.push(m.method.slice(7, 13) + ' ' + (m.params.targetInfo.type) + ' ' + String(m.params.targetInfo.url).slice(0, 50) + ' op=' + !!m.params.targetInfo.openerId); });
    await cdp.send('Target.setDiscoverTargets', { discover: true });
    const used = new Set();
    const hrefOf = (x) => cdp.send('Runtime.evaluate', { expression: 'location.href', returnByValue: true }, x.sessionId).then((r) => String(r.result.value || '')).catch(() => '');
    const hrefOfT = (x) => Promise.race([hrefOf(x), sleep(2000).then(() => 'TIMEOUT')]);
    const nextPopup = async (n, ms = 10000) => {
      const t = Date.now();
      for (;;) {
        for (const x of popups) {
          await Promise.race([x.ready, sleep(3000)]);
          if (used.has(x)) continue;
          const href = await hrefOfT(x);
          if (/^\/kagi\/confirm(\.html)?([?#]|$)/.test(href.slice(KORIGIN.length)) && href.startsWith(KORIGIN)) { used.add(x); await Promise.race([x.ready, sleep(10000)]); await sleep(300); return x; }
          if (href && href !== 'about:blank') used.add(x);
        }
        if (Date.now() - t > ms) return null;
        await sleep(100);
      }
    };

    // 前の作りの鍵が工房の窓に残っていても、開くと消える(20-2 の最後)
    const w = await openMain(cdp, ORIGIN + '/');
    await w.wait(`location.origin === ${JSON.stringify(ORIGIN)}`, 5000);
    await w.ev(`localStorage.setItem('nocode-koubou-gh-key', ${JSON.stringify(GH_KEY)}); localStorage.setItem('nocode-koubou-ai-key', ${JSON.stringify(AI_KEY)}); true`);
    await seedVault(cdp, KORIGIN, { gh: GH_KEY, ai: AI_KEY });
    await w.S('Page.reload', { ignoreCache: true });
    if (!(await w.wait(`(${START_UP}) || (${EDITOR_UP})`, 25000))) throw new Error('はじめの画面が出ません');
    if (!(await w.ev(EDITOR_UP))) { await w.pressEl('#v4-start [data-card="cafe"]'); if (!(await w.wait(EDITOR_UP, 25000))) throw new Error('作る画面が出ません'); }
    await sleep(500);
    const wiped = await w.ev("({ gh: localStorage.getItem('nocode-koubou-gh-key'), ai: localStorage.getItem('nocode-koubou-ai-key') })");
    ok('KB-1 工房の窓に前の作りの鍵があっても、開くと消える', wiped.gh === null && wiped.ai === null, wiped);
    const bridge = await w.wait(`!!document.querySelector('iframe[src^=${JSON.stringify(KORIGIN + '/kagi/bridge.html')}]')`, 8000);
    ok('KB-2 工房は鍵の窓の橋を、見えない小窓で 1 つだけ入れる', bridge && (await w.ev(`document.querySelectorAll('iframe[src^=${JSON.stringify(KORIGIN)}]').length`)) === 1, {});

    // ----- 工房への声 → 紫のカード(AI は鍵の窓の橋から) -----
    await w.wait('!!document.querySelector("[data-ai=top]")', 10000);
    if (await w.ev('document.querySelector("[data-ai=win]").hidden')) await w.pressEl('[data-ai=top]');
    await w.wait('!document.querySelector("[data-ai=win]").hidden', 5000);
    if (await w.ev('!document.querySelector("[data-ai=key]").hidden')) await w.pressEl('[data-ai=key-cancel]').catch(() => {});
    await w.pressEl('[data-ai=tab-voice]');
    AI_QUEUE.push({ status: 200, body: voiceBody('メモにしました。見てください', MEMO) });
    await w.typeInto('[data-ai=v-input]', 'ボタンが固く見えるので、角を丸くしたい');
    await w.pressEl('[data-ai=v-send]');
    const card = await w.wait(shown('[data-ai=big-card]'), 10000);
    if (!card) {
      const js = `new Promise((r) => { const f = [...document.querySelectorAll("iframe")].find((x) => x.src.startsWith(${JSON.stringify(KORIGIN)}));
        if (!f) return r("no frame");
        addEventListener("message", (e) => { if (e.source === f.contentWindow) r(JSON.stringify(e.data).slice(0, 200)); });
        f.contentWindow.postMessage({ v: 1, id: "a".repeat(24), op: "hello", args: {} }, ${JSON.stringify(KORIGIN)});
        setTimeout(() => r("no answer"), 5000); })`;
      R.診断5 = await w.ev(js).catch((e) => e.message);
      console.log("診断5", R.診断5);
    }
    if (!card) R.診断2 = { bridges: BRIDGES.length, inBridge: BRIDGES.length ? (await cdp.send('Runtime.evaluate', { expression: 'JSON.stringify({ o: location.origin, k: Object.keys(localStorage), p: window.parent !== window })', returnByValue: true }, BRIDGES[BRIDGES.length - 1]).catch((e) => e.message)) : null, bridgeNet: NET.bridge.map((c) => c.url.slice(0, 60)), err: ERR.slice(0, 4), kagiNet: NET.main.filter((c) => c.url.startsWith(KORIGIN)).map((c) => c.url.slice(KORIGIN.length)), frames: JSON.stringify((await w.S('Page.getFrameTree')).frameTree.childFrames?.map((f) => f.frame.url)) };
    if (!card) R.診断 = await w.ev("({ log: (document.querySelector('[data-ai=log]') || {}).textContent?.slice(-300), vlog: [...document.querySelectorAll('[data-ai=win] *')].map((e) => e.children.length ? '' : e.textContent).filter(Boolean).join('|').slice(-500) })").catch((e) => String(e));
    const aiFrom = AI_SEEN.map((a) => a.headers.Origin || a.headers.origin);
    ok('KB-3 工房への声の AI は、鍵の窓(橋)から鍵の窓の鍵で送る。工房の窓からは送らない', card && AI_SEEN.length === 1 && aiFrom[0] === KORIGIN && AI_SEEN[0].headers['x-api-key'] === AI_KEY, { card, aiFrom, n: AI_SEEN.length });

    // ----- 頼む → 確かめの窓 → 頼みの欄 -----
    await w.pressEl('[data-ai=big-ask]');
    if (await w.wait(shown('[data-ai=big-body-send]'), 5000)) await w.pressEl('[data-ai=big-body-send]');
    const p1 = await nextPopup(1);
    R.診断3 = { hrefs: await Promise.all(popups.map((x) => hrefOfT(x))), types: popups.map((x) => x.url), perr: popups.errors, n: popups.length, screen: await w.ev("[...document.querySelectorAll('[data-ai=win] [data-ai]')].filter((e) => !e.closest('[hidden]') && e.getBoundingClientRect().width > 0).map((e) => e.dataset.ai).join(',')") };
    ok('KB-4 [頼む] で、鍵の窓の確かめの窓が開く(工房から GitHub へは送らない)', !!p1, { url: p1 && p1.url });
    const early = p1 ? await pressConfirm(cdp, p1.sessionId, { handMs: 300 }) : { ok: false };
    await sleep(1500);
    ok('KB-5b 前に来て 300ms で押しても書かれない(ボタンは押せないまま・頼みの欄 0)', early.ok && early.disabledAfterHand === true && GH.issues.length === 0 && !GH.calls.some((c) => c.method === 'POST'), early);
    const pr1 = p1 ? await pressConfirm(cdp, p1.sessionId, { shots: { before: path.join(SHOT, '鍵の窓_確かめ_押せない.png'), ready: path.join(SHOT, '鍵の窓_確かめ_押せる.png'), device: path.join(SHOT, '鍵の窓_端末の字.png') } }) : { ok: false };
    ok('KB-5 確かめの窓のボタンは、前に来て 1 秒と手の動きまで押せない', pr1.ok && pr1.disabledBeforeHand === true && pr1.disabledAfterHand === false, pr1);
    const run1 = await w.wait(shown('[data-ai=big-run]'), 10000);
    const issue = GH.issues[0];
    ok('KB-6 押すと頼みの欄が 1 枚でき、本文に署名の行と @claude が付く', run1 && !!issue && /<!-- kobo:sig v=1 d=[0-9a-f]{16} t=\d{10} s=[A-Za-z0-9_-]+ -->/.test(issue.body) && issue.body.includes('\n@claude\n<!-- kobo:sig'), { run1, body: issue && issue.body.slice(-160) });

    // ----- 試しができた → 全員に入れる(確かめの窓) -----
    GH.comments.get(1).push({ body: `<!-- kobo:state=passed pr=12 sha=${SHA1} base=${'c3'.repeat(20)} -->`, user: { login: BOT, type: 'Bot' } });
    await w.pressEl('[data-ai=tab-fix]'); await sleep(100); await w.pressEl('[data-ai=tab-voice]'); await sleep(800);
    await w.wait(shown('[data-ai=big-trial]'), 8000);
    await w.pressEl('[data-ai=big-trial]').catch(() => {});
    await sleep(300);
    const mergeOn = await w.wait(`(() => { const b = document.querySelector('[data-ai=big-merge]'); return !!b && !b.closest('[hidden]') && !b.disabled; })()`, 8000);
    if (mergeOn) await w.pressEl('[data-ai=big-merge]');
    if (await w.wait(shown('[data-ai=big-confirm-yes]'), 3000)) await w.pressEl('[data-ai=big-confirm-yes]');
    const p2 = await nextPopup(2);
    const pr2 = p2 ? await pressConfirm(cdp, p2.sessionId) : { ok: false };
    if (!pr2.ok && p2) R.診断4 = { n: popups.length, urls: popups.map((x) => x.url), page: await cdp.send('Runtime.evaluate', { expression: 'location.href + " | " + document.body.innerText.slice(0, 300)', returnByValue: true }, p2.sessionId).then((r) => r.result.value).catch((e) => e.message) };
    await sleep(800);
    const seen = (GH.comments.get(1) || []).find((c) => c.user.login === 'designer' && /kobo:seen/.test(c.body));
    ok('KB-7 全員に入れる: 確かめの窓で押すと、見た版の指紋と署名の行を書き、印を付ける', mergeOn && pr2.ok && !!seen && /kobo:sig/.test(seen.body) && issue.labels.includes('kobo:merge'), { mergeOn, pr2, labels: issue.labels });

    // ----- 入った → 鍵の窓の版の一覧から戻す -----
    GH.comments.get(1).push({ body: `<!-- kobo:state=merged pr=12 sha=${SHA1} ver=${VER} -->`, user: { login: BOT, type: 'Bot' } });
    issue.state = 'closed';
    await w.pressEl('[data-ai=big-hist-open]').catch(() => {});
    await w.wait(shown('[data-ai=big-hist-kagi]'), 8000);
    await w.pressEl('[data-ai=big-hist-kagi]');
    const p3 = await nextPopup(3);
    let listed = false;
    if (p3) {
      const S3 = (m, p) => cdp.send(m, p, p3.sessionId);
      for (let i = 0; i < 100 && !listed; i++) { const r = await S3('Runtime.evaluate', { expression: "document.querySelectorAll('.k-row').length", returnByValue: true }).catch(() => null); listed = !!(r && r.result && r.result.value >= 1); if (!listed) await sleep(100); }
      if (listed) await S3('Runtime.evaluate', { expression: "document.querySelector('.k-row .k-btn').click(); true", returnByValue: true });
    }
    const pr3 = p3 && listed ? await pressConfirm(cdp, p3.sessionId) : { ok: false };
    await sleep(800);
    const rev = GH.issues.find((i) => i.labels.includes('kobo:revert'));
    ok('KB-8 鍵の窓の版の一覧(工房を通さない)から戻す頼みを出せる。本文に版の名前と署名の行', listed && pr3.ok && !!rev && rev.body.includes(VER) && /kobo:sig/.test(rev.body), { listed, pr3, rev: rev && rev.body.slice(0, 200) });

    // ----- 端末が名簿に無い時: 書かずに、持ち主に渡す字を見せる -----
    GH.roster = [];
    const postsBefore = GH.calls.filter((c) => c.method === 'POST').length;
    await w.pressEl('[data-ai=big-hist-kagi]');
    const p4 = await nextPopup(4);
    let seen4 = null;
    if (p4) {
      const S4 = (m, p) => cdp.send(m, p, p4.sessionId);
      const ev4 = async (x) => { const r = await S4('Runtime.evaluate', { expression: x, returnByValue: true }).catch(() => null); return r && r.result ? r.result.value : null; };
      for (let i = 0; i < 100; i++) { if ((await ev4("document.querySelectorAll('.k-row').length")) >= 1) break; await sleep(100); }
      await ev4("document.querySelector('.k-row .k-btn').click(); true");
      for (let i = 0; i < 100; i++) { seen4 = await ev4("(() => { const d = document.querySelector('.k-device'); const b = document.querySelector('.k-main'); const s = document.querySelector('.k-say'); return d && d.open ? { say: s ? s.textContent : '', hidden: !b || b.hidden, pre: (d.querySelector('.k-pre') || {}).textContent || '' } : null; })()"); if (seen4) break; await sleep(100); }
      await ev4("(() => { const d = document.querySelector('.k-device'); if (d) d.scrollIntoView({ block: 'center' }); return true; })()");
      await shotOf(cdp, p4.sessionId, path.join(SHOT, '鍵の窓_名簿に無い.png'));
    }
    await sleep(500);
    ok('KB-8b 端末が名簿に無い時は、押す所を出さずに知らせ、持ち主に渡す字を開く(GitHub に書かない)', !!seen4 && seen4.say === KW.noDevice && seen4.hidden === true && /"kty":"EC"/.test(seen4.pre) && GH.calls.filter((c) => c.method === 'POST').length === postsBefore, { seen4 });
    GH.roster = null;
    if (p4) { await cdp.send('Runtime.evaluate', { expression: 'window.close(); true' }, p4.sessionId).catch(() => {}); await sleep(500); } // 開いたままだと、次の鍵の窓の読みとぶつかる

    // ----- 鍵の居場所と、工房の窓の頼み -----
    const mainStore = await w.ev('JSON.stringify(Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])))');
    const vault = await readVault(cdp, KORIGIN, "({ gh: localStorage.getItem('nocode-koubou-gh-key'), ai: localStorage.getItem('nocode-koubou-ai-key') })");
    ok('KB-9 鍵は鍵の窓の保存にだけあり、工房の窓の保存には無い', !mainStore.includes(GH_KEY) && !mainStore.includes(AI_KEY) && vault.gh === GH_KEY && vault.ai === AI_KEY, { vault: { gh: vault.gh === GH_KEY, ai: vault.ai === AI_KEY } });
    const mainFrame = (await w.S('Page.getFrameTree')).frameTree.frame.id;
    const fromEditor = NET.main.filter((c) => c.frame === mainFrame);
    const editorOut = fromEditor.filter((c) => !c.url.startsWith(ORIGIN) && !c.url.startsWith(KORIGIN) && !/^(data|blob|about|chrome):/.test(c.url));
    const keyInEditorReq = fromEditor.filter((c) => JSON.stringify(c.headers || {}).includes(GH_KEY) || JSON.stringify(c.headers || {}).includes(AI_KEY) || c.body.includes(GH_KEY) || c.body.includes(AI_KEY));
    ok('KB-10 工房の窓(上の枠)は、自分と鍵の窓のほかへ送らない・鍵を送らない', fromEditor.length > 5 && editorOut.length === 0 && keyInEditorReq.length === 0, { n: fromEditor.length, out: editorOut.map((c) => c.url).slice(0, 3) });
    ok('KB-11 札の違反 0・例外 0', VIOL.length === 0 && ERR.length === 0, { VIOL: VIOL.slice(0, 3), ERR: ERR.slice(0, 3) });
    await w.shot(path.join(SHOT, '鍵の窓_通し_1280.png'));
  } catch (e) {
    ok('台本が最後まで動いた', false, { 止まった所: String(e.message).slice(0, 300), ERR: ERR.slice(0, 3), VIOL: VIOL.slice(0, 3) });
  } finally {
    if (br) { try { await br.cdp.send('Browser.close'); } catch { /* 閉じた */ } }
    await two.close().catch(() => {});
  }
  const items = Object.values(R.項目);
  R.結果 = { 合格: items.filter((x) => x.pass).length, 全部: items.length };
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'kagi-browser-result.json'), JSON.stringify(R, null, 1));
  console.log(`鍵の窓の通し: ${R.結果.合格} / ${R.結果.全部}`);
  if (R.診断4) console.log('診断4', JSON.stringify(R.診断4));
  if (R.診断3) console.log('診断3', JSON.stringify(R.診断3).slice(0, 1500));
  if (R.診断2) console.log('診断2', JSON.stringify(R.診断2));
  if (R.診断) console.log('診断', JSON.stringify(R.診断).slice(0, 800));
  await sleep(300);
  for (let i = 0; i < 5; i++) { try { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 8000 }); break; } catch { if (i === 4) console.log('掃除できませんでした: ' + TMP); else await sleep(2500); } }
  process.exitCode = R.結果.合格 === R.結果.全部 && R.結果.全部 >= 11 ? 0 : 1;
}
main();
