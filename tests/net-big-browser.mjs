// 大きい直し(設計書_使いながら直すAI 14 章・単位 U6')の、本物の Chrome(頭なし)での通し。鍵の窓の形(20 章)に合わせた版。
// 工房と鍵の窓を 127.0.0.1 の 2 つの番号で配る(startTwo。本番の no-ko-do.pages.dev と kagi.no-ko-do.pages.dev と同じ関係)。
// 本物の AI・本物の GitHub・本物の試しの工房は呼ばない:
//   api.anthropic.com と api.github.com への頼みは、ブラウザ全体の DevTools の Fetch の口で止めて、にせの返事を返す(にせの GitHub はこの台本の中の覚え書き)。
//   さらに念のため、このブラウザだけ api.anthropic.com・api.github.com・*.no-ko-do.pages.dev の名前を「無い」に向ける。
//   置き場の設定(net/gh-config.mjs)は、作った物の写し(出力/_tmp の中)だけを setConfig で書きかえる(元のファイルは書きかえない)。
// 鍵は にせ物。本物の鍵は使わない・読まない。鍵は鍵の窓の保存にだけ入れる(工房の窓には入れない)。
// 見る物: 準備中の断り・紫のカード・鍵の窓の確かめの窓で鍵を入れる(断る形)・送る本文の確かめ・頼みの欄(署名の行)・段・落ちた理由・
//   言い直す・試しを開く前は入れられない・試しを開く(番号だけの URL)・全員に入れる(見た指紋+印)・入った・歴史から戻す・
//   開き直すと作りかけが戻る・鍵が外へ出ない・札の違反 0・大きさ。
// 動かし方: node tests/net-big-browser.mjs   (この PC の中・127.0.0.1 だけ。番号は空き番号。8765・8770・4800・4801・4910・8807・8820・8830 に触れない)
// 書き先: 出力/_tmp/netbig-<pid>-<時刻>/(一時)・出力/_tmp/net-big-browser-result.json・出力/点検/net/(撮った絵)
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch } from '../試し/cdp-lib.mjs';
import { NOTICES, NAMES } from '../public/v4/words.mjs';
import { MODEL } from '../public/net/ai-call.mjs';
import { KEY_STORE_NAME } from '../public/net/ai-key.mjs';
import { GH_KEY_STORE_NAME } from '../public/net/gh-key.mjs';
import { REQ_STORE_NAME } from '../public/net/ai-big-ui.js';
import { W as KW } from '../public/kagi/kagi-words.mjs';
import { startTwo, seedVault, readVault, catchPopups, pressConfirm, shotOf } from './kagi-browser-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `netbig-${process.pid}-${Date.now()}`);
const SHOT = path.join(ROOT, '出力', '点検', 'net');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {}, 未: {} };
const ok = (name, pass, detail = {}) => { R.項目[name] = { pass: !!pass, ...detail }; console.log(pass ? '○' : '×', name, JSON.stringify(detail).slice(0, 400)); };
const BLOCKED = [8830, 4800, 4801, 4910, 8765, 8770, 8807, 8820];
const AI_KEY = 'sk-ant-api99-test-' + 'Ab3'.repeat(14);
const GH_KEY = 'github_pat_' + 'Zt7Q9'.repeat(17);
const REPO = 'kobo-org/kobo-site';
const BOT = 'kobo-iru-kakari[bot]';
const SHA1 = 'a1'.repeat(20);
const SHA2 = 'b2'.repeat(20);
const VER = 'kobo-ban-20261210-1500';
const SIG = /\n<!-- kobo:sig v=1 d=[0-9a-f]{16} t=\d{10} s=[A-Za-z0-9_-]+ -->$/;
const START_UP = '!!document.getElementById("v4-start") && document.querySelectorAll("#v4-start [data-card]").length >= 1';
const EDITOR_UP = '!!document.querySelector(\'[data-v4="screen"]\') && !document.getElementById("v4-start") && !!(window.v4studio && window.v4studio.canvas && window.v4studio.canvas.測り())';

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => (BLOCKED.includes(p) ? freePort().then(resolve, reject) : resolve(p))); });
  });
}

// ---------- にせの AI(工房への声の答え) ----------
const MEMO = { title: 'ボタンが固く見える', scene: '上の帯のボタン', trouble: 'ボタンの角が四角くて固い感じがする', idea: 'ボタンの角を丸くして、やさしい色にする', weight: 'low', weightNote: '小さな望み', bigArea: 'look', intent: 'ボタンの角を丸くしたい', unsure: false };
// 答えは新しい形(asking・intent・unsure。設計書_使いながら直すAI 21 章)。前の形は net-ai-browser.mjs が通す
const voiceBody = (message, memo) => ({
  id: 'msg_fake_v', type: 'message', role: 'assistant', model: MODEL,
  content: [{ type: 'text', text: JSON.stringify({ message, hasMemo: !!memo, asking: !memo, memo: memo || { title: '', scene: '', trouble: '', idea: '', weight: 'mid', weightNote: '', bigArea: 'none', intent: '', unsure: false } }) }],
  stop_reason: 'end_turn', usage: { input_tokens: 600, output_tokens: 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
});

// ---------- にせの GitHub(覚えておくだけ) ----------
const GH = { issues: [], comments: new Map(), calls: [], next: 1, authBad: 0 };
const ghBot = (issue, body) => GH.comments.get(issue).push({ body, user: { login: BOT, type: 'Bot' } });
function ghAnswer(rq) {
  const u = new URL(rq.url);
  const body = rq.postData ? JSON.parse(rq.postData) : undefined;
  const auth = rq.headers.Authorization || rq.headers.authorization || '';
  GH.calls.push({ method: rq.method, url: rq.url, body, auth, origin: rq.headers.Origin || rq.headers.origin || '' });
  if (auth !== `Bearer ${GH_KEY}`) { GH.authBad++; return [401, { message: 'Bad credentials' }]; }
  if (u.pathname === '/user') return [200, { login: 'designer', type: 'User' }];
  const base = `/repos/${REPO}`;
  if (!u.pathname.startsWith(base + '/')) return [404, { message: 'Not Found' }];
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
  let m = /^\/issues\/(\d+)$/.exec(p);
  if (m && rq.method === 'GET') { const it = GH.issues.find((i) => i.number === Number(m[1])); return it ? [200, it] : [404, { message: 'Not Found' }]; }
  m = /^\/issues\/(\d+)\/comments$/.exec(p);
  if (m) {
    const list = GH.comments.get(Number(m[1]));
    if (!list) return [404, { message: 'Not Found' }];
    if (rq.method === 'POST') { const c = { body: body.body, user: { login: 'designer', type: 'User' } }; list.push(c); return [201, c]; }
    return [200, list];
  }
  m = /^\/issues\/(\d+)\/labels$/.exec(p);
  if (m && rq.method === 'POST') { const it = GH.issues.find((i) => i.number === Number(m[1])); if (!it) return [404, {}]; it.labels.push(...body.labels); return [200, it.labels.map((name) => ({ name }))]; }
  // 申し出(試しの工房の元)。12 番だけ、頼みの欄 1 番の枝で開いている
  m = /^\/pulls\/(\d+)$/.exec(p);
  if (m && rq.method === 'GET') return Number(m[1]) === 12 ? [200, { number: 12, state: 'open', head: { ref: 'claude/issue-1-1', sha: SHA1 }, changed_files: 2 }] : [404, { message: 'Not Found' }];
  return [404, { message: 'Not Found' }];
}

const NET = { main: [], bridge: [], popup: [] }; // 窓ごとの頼み(url・札・本文・枠)
const VIOL = [];
const ERR = [];
const AI_SEEN = [];
const AI_QUEUE = [];
const DIALOGS = [];

// 1 つの窓(工房・橋・確かめの窓)に見張りを付ける
async function wire(cdp, sessionId, kind) {
  const S = (m, p) => cdp.send(m, p, sessionId);
  cdp.handlers.push((m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Page.javascriptDialogOpening') { DIALOGS.push(p.type + ' ' + String(p.message).slice(0, 80)); S('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); return; }
    if (m.method === 'Runtime.exceptionThrown') ERR.push(`${kind}: 例外 ${String(p.exceptionDetails.text).slice(0, 160)} ${String(p.exceptionDetails.exception?.description || '').slice(0, 160)}`);
    else if (m.method === 'Network.requestWillBeSent') NET[kind].push({ url: p.request.url, method: p.request.method, headers: p.request.headers, frame: p.frameId, body: p.request.postData || '' });
    else if (m.method === 'Log.entryAdded') {
      const t = String(p.entry.text);
      if (/Content Security Policy|Refused to/.test(t)) VIOL.push(`${kind}: ${t.slice(0, 200)}`);
      else if (p.entry.level === 'error' && !t.startsWith('Failed to load resource')) ERR.push(`${kind}: ログ ${t.slice(0, 160)}`);
    }
  });
  await S('Network.enable');
  await S('Network.setCacheDisabled', { cacheDisabled: true });
  await S('Runtime.enable');
  await S('Log.enable');
  await S('Page.enable').catch(() => {});
  await S('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
}

async function openMain(cdp, url) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  await wire(cdp, sessionId, 'main');
  // 鍵の窓の橋が別の的になる時も、同じ見張りを付ける
  cdp.handlers.push(async (m) => {
    if (m.method !== 'Target.attachedToTarget' || m.sessionId !== sessionId) return;
    const { sessionId: child, targetInfo, waitingForDebugger } = m.params;
    if (targetInfo.type === 'iframe') wire(cdp, child, 'bridge').catch((e) => ERR.push('wire ' + e.message));
    if (waitingForDebugger) cdp.send('Runtime.runIfWaitingForDebugger', {}, child).catch(() => {});
  });
  await S('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  await S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await S('Page.navigate', { url });
  const ev = async (expr, tries = 0) => {
    // 開き直しの途中は「動く所が無い」と返る。少し待って聞き直す。答えが来ない時は 20 秒で切る
    let r;
    try {
      r = await Promise.race([S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }), sleep(20000).then(() => { throw new Error('評価の答えが来ない: ' + expr.slice(0, 80)); })]);
    } catch (e) {
      if (tries < 20 && /execution context|Execution context was destroyed|Cannot find default execution context/.test(String(e.message))) { await sleep(250); return ev(expr, tries + 1); }
      throw e;
    }
    if (r.exceptionDetails) throw new Error('評価の失敗: ' + String(r.exceptionDetails.text).slice(0, 160));
    return r.result.value;
  };
  const wait = async (expr, ms = 15000) => {
    const t = Date.now();
    for (;;) {
      let v = null;
      try { v = await ev(expr); } catch { v = null; }
      if (v) return true;
      if (Date.now() - t > ms) return false;
      await sleep(40);
    }
  };
  const mouse = (type, x, y, o = {}) => S('Input.dispatchMouseEvent', { type, x, y, button: o.button || 'none', buttons: o.buttons || 0, clickCount: o.clickCount || 0 });
  const rectOf = (sel) => ev(`var e = document.querySelector(${JSON.stringify(sel)}); if (!e || e.closest('[hidden]')) { null; } else { var r = e.getBoundingClientRect(); ({ x: r.left, y: r.top, w: r.width, h: r.height }); }`);
  const pressEl = async (sel, ms = 15000) => {
    const t = Date.now();
    let last = '', same = 0, r = null;
    for (;;) {
      r = await rectOf(sel);
      const k = r && r.w > 0 && r.h > 0 ? [r.x, r.y, r.w, r.h].join(',') : '';
      if (k && k === last) same++; else { same = 0; last = k; }
      if (k && same >= 2) break;
      if (Date.now() - t > ms) {
        const see = await ev(`JSON.stringify({ n: document.querySelectorAll(${JSON.stringify(sel)}).length, r: (() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const h = e.closest('[hidden]'); const x = e.getBoundingClientRect(); return { hid: h ? (h.getAttribute('data-ai') || h.className || h.tagName) : '', w: x.width, h: x.height, y: x.top }; })(), vis: [...document.querySelectorAll('[data-ai]')].filter((e) => !e.closest('[hidden]') && e.getBoundingClientRect().width > 0).map((e) => e.dataset.ai).join(',').slice(0, 300) })`).catch((e) => e.message);
        throw new Error('画面に無い: ' + sel + ' ' + see);
      }
      await sleep(60);
    }
    await ev(`var e = document.querySelector(${JSON.stringify(sel)}); if (e) e.scrollIntoView({ block: 'nearest' }); true;`);
    r = await rectOf(sel);
    const x = r.x + r.w / 2, y = r.y + r.h / 2;
    await mouse('mouseMoved', x, y);
    await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 });
    await mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: 1 });
  };
  const typeInto = async (sel, text) => { await ev(`var e = document.querySelector(${JSON.stringify(sel)}); e.focus(); e.value = ''; true;`); await S('Input.insertText', { text }); };
  const shot = async (file) => { const r = await S('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
  const reload = async () => { await S('Page.reload', { ignoreCache: true }); await sleep(500); };
  return { S, ev, wait, pressEl, typeInto, shot, reload, targetId };
}

const q = (s) => `document.querySelector(${JSON.stringify(s)})`;
const txt = (s) => `((${q(s)} || {}).textContent || '')`;
const shown = (s) => `(() => { const e = ${q(s)}; if (!e) return false; const r = e.getBoundingClientRect(); return !e.closest('[hidden]') && r.width > 0 && r.height > 0; })()`;

// 鍵の窓の保存を読む・入れる(開いたばかりの窓は「動く所が無い」と返る事がある。その時は開き直して聞き直す)
async function vaultRetry(fn) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) { if (i >= 4 || !/execution context/i.test(String(e.message))) throw e; await sleep(300); }
  }
}
const vaultRead = (cdp, KORIGIN, expr) => vaultRetry(() => readVault(cdp, KORIGIN, expr));

async function toEditor(w) {
  // 開き直したときは、作りかけのページがそのまま戻る(はじめの画面は出ない)
  if (!(await w.wait(`(${START_UP}) || (${EDITOR_UP})`, 25000))) throw new Error('はじめの画面も作る画面も出ません');
  if (await w.ev(EDITOR_UP)) { await sleep(300); return; }
  await w.pressEl('#v4-start [data-card="cafe"]');
  if (!(await w.wait(EDITOR_UP, 25000))) throw new Error('作る画面が出ません');
  await sleep(300);
}
async function openVoice(w) {
  if (!(await w.wait('!!document.querySelector("[data-ai=top]")', 10000))) throw new Error('AI のボタンが出ません');
  const open = await w.ev('!document.querySelector("[data-ai=win]").hidden');
  if (!open) await w.pressEl('[data-ai=top]');
  await w.wait('!document.querySelector("[data-ai=win]").hidden', 5000);
  if (await w.ev('!document.querySelector("[data-ai=key]").hidden')) await w.pressEl('[data-ai=key-cancel]');
  await w.pressEl('[data-ai=tab-voice]');
  await w.wait(shown('[data-ai=v-input]'), 5000);
}
// 段を読み直す(20 秒を待たずに、面を切りかえて読む)
async function repoll(w) {
  await w.pressEl('[data-ai=tab-fix]');
  await sleep(100);
  await w.pressEl('[data-ai=tab-voice]');
  await sleep(600);
}
async function askMemo(w) {
  AI_QUEUE.push({ status: 200, body: voiceBody('メモにしました。見てください', MEMO) });
  await w.typeInto('[data-ai=v-input]', 'ボタンが固く見えるので、角を丸くしたい');
  const t0 = Date.now();
  await w.pressEl('[data-ai=v-send]');
  const got = await w.wait(shown('[data-ai=big-card]'), 10000);
  if (!got) {
    // 見えなかった時の手がかり(後で読む)
    R.未['カードが出ない_' + Object.keys(R.未).length] = { ms: Date.now() - t0, ai: AI_SEEN.length, queue: AI_QUEUE.length, key: await w.ev(shown('[data-ai=key]')).catch(() => '?'),
      log: await w.ev("[...document.querySelectorAll('[data-ai=win] .ai-msg')].map((e) => e.textContent).join('|').slice(-300)").catch((e) => e.message), later: await w.wait(shown('[data-ai=big-card]'), 30000), laterMs: Date.now() - t0, ERR: ERR.slice(0, 3) };
    // 橋に直接 hello を聞く(鍵の窓の答え)
    R.未.hello = await w.ev(`new Promise((r) => { const f = [...document.querySelectorAll('iframe')].find((x) => /\\/kagi\\/bridge/.test(x.src));
        if (!f) return r('no frame');
        addEventListener('message', (e) => { if (e.source === f.contentWindow && e.data && e.data.id === 'z'.repeat(24)) r(JSON.stringify(e.data).slice(0, 200)); });
        f.contentWindow.postMessage({ v: 1, id: 'z'.repeat(24), op: 'hello', args: {} }, new URL(f.src).origin);
        setTimeout(() => r('no answer'), 8000); })`).catch((e) => e.message);
    console.log('診断 カード', JSON.stringify(R.未).slice(0, 900));
  }
  return got;
}

async function main() {
  // はじめは「準備中」(置き場の名前が空。本物の今の template と同じ)
  const two = await startTwo({ tmp: TMP, freePort, repo: '', bots: [] });
  const { ORIGIN, KORIGIN } = two;
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'), ['--host-resolver-rules=MAP api.anthropic.com ~NOTFOUND, MAP api.github.com ~NOTFOUND, MAP *.no-ko-do.pages.dev ~NOTFOUND']);
    R.ブラウザ = br.version;
    const cdp = br.cdp;
    // GitHub と AI の頼みは、どの窓から出ても、ブラウザ全体の Fetch の口で止めてにせの返事を返す
    const bFulfill = (requestId, code, headers, text) => cdp.send('Fetch.fulfillRequest', { requestId, responseCode: code, responseHeaders: headers, body: Buffer.from(text).toString('base64') }).catch(() => {});
    cdp.handlers.push((m) => {
      if (m.method !== 'Fetch.requestPaused' || m.sessionId) return;
      const p = m.params; const rq = p.request;
      const origin = rq.headers.Origin || rq.headers.origin || '*';
      const cors = [{ name: 'access-control-allow-origin', value: origin }, { name: 'access-control-allow-headers', value: 'authorization, accept, x-github-api-version, content-type, x-api-key, anthropic-version, anthropic-dangerous-direct-browser-access' }, { name: 'access-control-allow-methods', value: 'GET, POST, OPTIONS' }, { name: 'content-type', value: 'application/json' }];
      if (rq.method === 'OPTIONS') { bFulfill(p.requestId, 204, cors, ''); return; }
      if (rq.url.startsWith('https://api.github.com/')) { const [code, data] = ghAnswer(rq); bFulfill(p.requestId, code, cors, JSON.stringify(data)); return; }
      AI_SEEN.push({ origin, url: rq.url, headers: rq.headers, body: rq.postData || '' });
      const r = AI_QUEUE.shift() || { status: 500, body: { type: 'error', error: { type: 'api_error', message: 'fake' } } };
      bFulfill(p.requestId, r.status, cors, JSON.stringify(r.body));
    });
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: 'https://api.anthropic.com/*', requestStage: 'Request' }, { urlPattern: 'https://api.github.com/*', requestStage: 'Request' }] });
    const popups = await catchPopups(cdp, KORIGIN + '/kagi/confirm.html', async (sessionId) => { await wire(cdp, sessionId, 'popup'); return {}; });
    await cdp.send('Target.setDiscoverTargets', { discover: true });
    const used = new Set();
    const hrefOf = (x) => cdp.send('Runtime.evaluate', { expression: 'location.href', returnByValue: true }, x.sessionId).then((r) => String(r.result.value || '')).catch(() => '');
    const hrefOfT = (x) => Promise.race([hrefOf(x), sleep(2000).then(() => 'TIMEOUT')]);
    // 次の確かめの窓(住所で見分ける。試しのタブも開くので、数では選ばない)
    const nextPopup = async (ms = 10000) => {
      const t = Date.now();
      for (;;) {
        for (const x of popups) {
          await Promise.race([x.ready, sleep(3000)]);
          if (used.has(x)) continue;
          const href = await hrefOfT(x);
          if (href.startsWith(KORIGIN) && /^\/kagi\/confirm(\.html)?([?#]|$)/.test(href.slice(KORIGIN.length))) { used.add(x); await Promise.race([x.ready, sleep(10000)]); await sleep(300); return x; }
          if (href && href !== 'about:blank' && href !== 'TIMEOUT') used.add(x);
        }
        if (Date.now() - t > ms) return null;
        await sleep(100);
      }
    };
    // 確かめの窓で読む(読みこみの途中は「動く所が無い」と返るので、少し待って聞き直す)
    const pev = async (x, expr, tries = 0) => {
      try { const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, x.sessionId); return r.result ? r.result.value : null; } catch (e) {
        if (tries < 20 && /execution context/i.test(String(e.message))) { await sleep(250); return pev(x, expr, tries + 1); }
        throw e;
      }
    };
    const pwait = async (x, expr, ms = 10000) => { const t = Date.now(); for (;;) { const v = await pev(x, expr).catch(() => null); if (v) return v; if (Date.now() - t > ms) return null; await sleep(80); } };
    const PSAY = "((document.querySelector('.k-say') || {}).textContent || '')";

    // AI の鍵だけ、鍵の窓に入れておく(GitHub の鍵は B3 で、確かめの窓から入れる)
    await vaultRetry(() => seedVault(cdp, KORIGIN, { ai: AI_KEY }));
    const w = await openMain(cdp, ORIGIN + '/');
    await toEditor(w);

    // ----- B1 置き場の設定が空(本物の今の形): 紫のカードは出るが、頼まない -----
    await openVoice(w);
    const card0 = await askMemo(w);
    const what = await w.ev(txt('[data-ai=big-card] .ai-card-what'));
    const popsBefore = popups.length;
    await w.pressEl('[data-ai=big-ask]');
    await w.wait(`${txt('[data-ai=big-state]')} === ${JSON.stringify(NOTICES.bigNotReady)}`, 3000);
    const st0 = await w.ev(txt('[data-ai=big-state]'));
    await sleep(300);
    ok('B1 置き場の設定が空なら、紫のカードは出るが「まだ準備中です」で頼まない(GitHub への頼み 0・確かめの窓も開かない)', card0 && what === MEMO.title && st0 === NOTICES.bigNotReady && GH.calls.length === 0 && popups.length === popsBefore, { card0, what, st0, GH: GH.calls.length, 窓: popups.length - popsBefore });
    const memoCard = await w.ev(shown('[data-ai=v-memo]'));
    ok('B1b 紫のカードはメモのカードの下に出る(メモの足すも今までどおり)', memoCard, {});

    // ----- 試しの置き場の設定にして開き直す(作った物の写しの gh-config を書きかえる。工房と鍵の窓の両方) -----
    two.setConfig(REPO, [BOT]);
    await w.reload();
    await toEditor(w);
    await openVoice(w);
    const card1 = await askMemo(w);
    ok('B2 紫のカード: やる事・変える所・届く人・AI のお金が出る', card1 && (await w.ev(`[...document.querySelectorAll('[data-ai=big-card] .ai-card-why')].map(e => e.textContent).join('|')`)).includes(NOTICES.bigCostLine), {});
    // B2b 1280×800 で、紫のカードが題から [頼む] まで、窓の中にまるごと見える(手引きの絵に使う。ミスの記録 A-18)
    await w.ev(`(() => { const c = [...document.querySelectorAll('[data-ai=big-card]')].pop(); if (c) c.scrollIntoView({ block: 'nearest' }); return true; })()`);
    await sleep(200);
    const cardSeen = await w.ev(`(() => {
      const c = [...document.querySelectorAll('[data-ai=big-card]')].pop(); const log = c && c.closest('.ai-log');
      if (!c || !log) return { ok: false, why: 'カードか窓が無い' };
      const r = c.getBoundingClientRect(), l = log.getBoundingClientRect();
      return { ok: r.top >= l.top - 1 && r.bottom <= l.bottom + 1, カード: [Math.round(r.top), Math.round(r.bottom)], 窓: [Math.round(l.top), Math.round(l.bottom)] };
    })()`);
    ok('B2b 1280 の幅: 紫のカードが題から押す所まで窓の中にまるごと見える', cardSeen.ok, cardSeen);
    await w.shot(path.join(SHOT, '大きい直し_カード_1280.png'));

    // ----- B3 鍵の窓で鍵を入れる(工房の画面には鍵の欄が無い。確かめの窓の「鍵を入れる」) -----
    // いちばん新しいカードの [頼む] を押す(試験の目印を付けるだけ)
    await w.ev(`(() => { const b = [...document.querySelectorAll('[data-ai=big-ask]')].pop(); b.setAttribute('data-test-last', '1'); return true; })()`);
    await w.pressEl('[data-test-last="1"]');
    const pk = await nextPopup();
    const keyMode = pk ? await pwait(pk, "(() => { const h = document.querySelector('.k-act'); const i = document.querySelector('.k-input'); return !!h && !!i && i.type === 'password' && h.textContent; })()", 8000) : null;
    const editorKeyField = await w.ev(`!!document.querySelector('[data-ai=big-key-input]') && ${shown('[data-ai=big-key-input]')}`);
    if (pk) await shotOf(cdp, pk.sessionId, path.join(SHOT, '鍵の窓_鍵を入れる.png')); // 手引きの絵
    const putIn = async (raw) => {
      await pev(pk, `document.querySelector('.k-say').textContent = ''; document.querySelector('.k-input').value = ${JSON.stringify(raw)}; true`);
      const pr = await pressConfirm(cdp, pk.sessionId);
      const say = await pwait(pk, `(() => { const s = ${PSAY}; return s && s !== ${JSON.stringify(KW.keysChecking)} ? s : null; })()`, 8000);
      return { pr, say };
    };
    // 古い形(ghp_)は GitHub に送らずに断る
    const callsBefore = GH.calls.length;
    const k1 = pk ? await putIn('ghp_' + 'x'.repeat(36)) : { pr: { ok: false } };
    const callsAfterClassic = GH.calls.length;
    const vault1 = await vaultRead(cdp, KORIGIN, `localStorage.getItem(${JSON.stringify(GH_KEY_STORE_NAME)})`);
    ok('B3 鍵は鍵の窓の確かめの窓で入れる(工房の画面に鍵の欄は無い)。古い形は GitHub に送らずに断り、残さない',
      !!pk && keyMode === KW.act.keys && !editorKeyField && k1.pr.ok && k1.say === KW.keysBadWhy('classic') && callsAfterClassic === callsBefore && vault1 === null,
      { 窓: !!pk, keyMode, editorKeyField, say: k1.say, 送った: callsAfterClassic - callsBefore, vault1 });
    // GitHub に断られた鍵(期限切れなど)は残さない
    const k2 = pk ? await putIn('github_pat_' + 'W'.repeat(60)) : { pr: { ok: false } };
    const vault2 = await vaultRead(cdp, KORIGIN, `localStorage.getItem(${JSON.stringify(GH_KEY_STORE_NAME)})`);
    ok('B3e GitHub に断られた鍵は、1 回聞いてから断り、鍵の窓にも残さない', k2.pr.ok && k2.say === KW.keysBadWhy('expired') && GH.authBad === 1 && vault2 === null, { say: k2.say, authBad: GH.authBad, vault2 });
    // 工房の鍵(設計書 16-3): 形が違えば送らずに断る
    const calls2 = GH.calls.length;
    const k3 = pk ? await putIn(`kobo1:Taro:${GH_KEY}:${AI_KEY}`) : { pr: { ok: false } };
    ok('B3c 工房の鍵の形が違えば(呼び名が記号でない)送らずに断る', k3.pr.ok && k3.say === KW.keysBadWhy('shape') && GH.calls.length === calls2, { say: k3.say, 送った: GH.calls.length - calls2 });
    // 正しい工房の鍵: 中の GitHub の鍵で聞いてから、鍵の窓に 3 つに分けて入れる
    const k4 = pk ? await putIn(`kobo1:d1:${GH_KEY}:${AI_KEY}`) : { pr: { ok: false } };
    const tBody = Date.now();
    const bodyOpen = await w.wait(shown('[data-ai=big-body-text]'), 10000);
    if (!bodyOpen) { R.未['本文が出ない'] = { later: await w.wait(shown('[data-ai=big-body-text]'), 30000), ms: Date.now() - tBody, calls: GH.calls.map((c) => c.method + ' ' + c.url.slice(22)).slice(-5) }; console.log('診断 本文', JSON.stringify(R.未['本文が出ない'])); }
    const vault = await vaultRead(cdp, KORIGIN, `(() => { const all = Object.keys(localStorage).map((k) => String(localStorage.getItem(k))); return { gh: localStorage.getItem(${JSON.stringify(GH_KEY_STORE_NAME)}), ai: localStorage.getItem(${JSON.stringify(KEY_STORE_NAME)}), name: localStorage.getItem('nocode-koubou-name'), kobo: all.some((v) => v.startsWith('kobo1:')) }; })()`);
    ok('B3d 工房の鍵を貼ると、鍵の窓に GitHub の鍵・Claude の鍵・呼び名に分けて入り、工房の鍵そのものは残らない', k4.pr.ok && k4.say === KW.keysSaved && vault.gh === GH_KEY && vault.ai === AI_KEY && vault.name === 'd1' && !vault.kobo, { say: k4.say, name: vault.name, kobo: vault.kobo });
    const editorStore = await w.ev('JSON.stringify(Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])))');
    ok('B3b 正しい鍵は GitHub に 1 回聞いてから鍵の窓にだけ残す(工房の窓の保存には無い)。続けて本文の確かめが出る',
      bodyOpen && vault.gh === GH_KEY && GH.calls.some((c) => c.url.endsWith('/user') && c.auth === `Bearer ${GH_KEY}`) && !editorStore.includes(GH_KEY) && !editorStore.includes(AI_KEY) && !editorStore.includes('kobo1:'),
      { bodyOpen, 鍵の窓: vault.gh === GH_KEY, 工房の窓に鍵: editorStore.includes(GH_KEY) || editorStore.includes(AI_KEY) });

    // ----- B4 本文の確かめ → 確かめの窓 → 頼みの欄 -----
    const shownBody = await w.ev(txt('[data-ai=big-body-text]'));
    const inBody = [NAMES.bigQWhere, NAMES.bigQTrouble, NAMES.bigQWant, MEMO.trouble, MEMO.idea].every((s) => shownBody.includes(s));
    await w.shot(path.join(SHOT, '大きい直し_本文の確かめ_1280.png'));
    const ghBefore4 = GH.calls.filter((c) => c.method === 'POST').length;
    await w.pressEl('[data-ai=big-body-send]');
    const p4 = await nextPopup();
    const noPostYet = GH.calls.filter((c) => c.method === 'POST').length === ghBefore4;
    const popBody = p4 ? await pwait(p4, "(() => { const a = document.querySelector('.k-area'); const m = document.querySelector('.k-main'); return a && m && !m.hidden ? { area: a.value, dd: [...document.querySelectorAll('.k-dl dd')].map((e) => e.textContent), act: (document.querySelector('.k-act') || {}).textContent } : null; })()", 10000) : null;
    const reqBody = shownBody.split('\n\n').slice(1).join('\n\n');
    ok('B4a [この字で頼む] で鍵の窓の確かめの窓が開き、同じ題と本文を見せる(押すまで GitHub に書かない)',
      !!p4 && noPostYet && !!popBody && popBody.act === KW.act.request && popBody.area === reqBody && popBody.dd.includes(MEMO.title),
      { 窓: !!p4, noPostYet, act: popBody && popBody.act, 同じ本文: !!popBody && popBody.area === reqBody });
    const pr4 = p4 ? await pressConfirm(cdp, p4.sessionId) : { ok: false };
    const run1 = await w.wait(shown('[data-ai=big-run]'), 10000);
    const issue = GH.issues[0];
    ok('B4 確かめの窓で押すと頼みの欄が 1 枚できる: 見せた本文+依頼者(記号)+@claude+署名の行・印 kobo-big',
      pr4.ok && run1 && !!issue && issue.labels.join() === 'kobo-big' && SIG.test(issue.body) && issue.body.replace(SIG, '').endsWith('依頼者: d1\n\n@claude') && issue.body.startsWith(reqBody) && inBody,
      { run1, labels: issue && issue.labels, inBody, 終わり: issue && issue.body.slice(-140) });
    // 作っているページ(見本の喫茶)の字: 見本の site.json から 6 字以上の字を拾う
    const pageWords = [];
    (function walk(o) { if (typeof o === 'string') { if (o.length >= 6 && !/^[#./a-z0-9_:-]+$/i.test(o)) pageWords.push(o); } else if (o && typeof o === 'object') Object.values(o).forEach(walk); })(JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'templates', 'cafe', 'site.json'), 'utf8')));
    ok('B4c 頼みの本文の 1 行目は「つまり(画面の AI のまとめ)」・カードにも「つまり」が出る(21 章)', !!issue && issue.body.startsWith(`${NOTICES.bigQIntent}: ${MEMO.intent}`) && (await w.ev(`[...document.querySelectorAll('[data-ai=big-card] .ai-card-why')].map(e => e.textContent).join('|')`)).includes(`${NAMES.vIntent}: ${MEMO.intent}`), { 始め: issue && issue.body.slice(0, 60) });
    ok('B4b 頼みの本文に、作っているページの字が入らない', !!issue && pageWords.length >= 20 && pageWords.every((s) => !issue.body.includes(s)), { 見た字: pageWords.length });

    // ----- B5 開き直すと作りかけが戻る -----
    const saved = await w.ev(`localStorage.getItem(${JSON.stringify(REQ_STORE_NAME)})`);
    await w.reload();
    await toEditor(w);
    await openVoice(w);
    const resumed = await w.wait(shown('[data-ai=big-run]'), 8000);
    if (!resumed) { await repoll(w); R.未['戻らない'] = { 面を切りかえると: await w.wait(shown('[data-ai=big-run]'), 8000) }; console.log('診断 B5', JSON.stringify(R.未['戻らない'])); }
    ok('B5 開き直すと、作りかけの頼みの段が戻る', resumed && /"issue":1/.test(String(saved)), { resumed, saved });

    // ----- B6 段: 人の書いた印は使わない → 機械の「作る」→ 落ちた(理由) -----
    GH.comments.get(1).push({ body: `<!-- kobo:state=passed pr=9 sha=${SHA1} -->`, user: { login: 'someone', type: 'User' } });
    await repoll(w);
    const stepHuman = await w.ev(`[...document.querySelectorAll('[data-ai=big-step]')].map(e => e.dataset.mark).join(',')`);
    const trialHidden = await w.ev(`${q('[data-ai=big-trial]')}.hidden`);
    ok('B6 人が段の印を書いても段は進まない(試しのボタンも出ない)', stepHuman === 'ok,now,,' && trialHidden, { stepHuman });
    ghBot(1, '<!-- kobo:state=working -->');
    ghBot(1, `<!-- kobo:state=failed pr=12 sha=${SHA2} -->\n見出しが長すぎて、スマホの幅ではみ出します`);
    await repoll(w);
    await w.wait(`${txt('[data-ai=big-note]')}.includes('はみ出します')`, 5000);
    const note = await w.ev(txt('[data-ai=big-note]'));
    const stepsF = await w.ev(`[...document.querySelectorAll('[data-ai=big-step]')].map(e => e.dataset.mark).join(',')`);
    ok('B6b 落ちた時: 段は「確かめ」に ✗・理由を字のまま出す・言い直すが出る', note.includes('はみ出します') && stepsF === 'ok,ok,ng,' && (await w.ev(shown('[data-ai=big-again]'))), { note, stepsF });
    await w.shot(path.join(SHOT, '大きい直し_落ちた_1280.png'));
    await w.pressEl('[data-ai=big-again]');
    await w.typeInto('[data-ai=big-again-input]', '見出しを短くしてください');
    await w.pressEl('[data-ai=big-again-send]');
    const p6 = await nextPopup();
    const act6 = p6 ? await pwait(p6, "(() => { const m = document.querySelector('.k-main'); return m && !m.hidden ? (document.querySelector('.k-act') || {}).textContent : null; })()", 10000) : null;
    const pr6 = p6 ? await pressConfirm(cdp, p6.sessionId) : { ok: false };
    await w.wait(`${txt('[data-ai=big-status]')} === ${JSON.stringify(NOTICES.bigSaidAgain)}`, 8000);
    const again = GH.comments.get(1).find((c) => c.user.login === 'designer' && c.body.startsWith('@claude '));
    ok('B6c 言い直す: 確かめの窓で押すと、同じ頼みの欄に @claude で書き足す(署名の行つき)', act6 === KW.act.again && pr6.ok && !!again && again.body.includes('見出しを短く') && SIG.test(again.body), { act6, 書いた: !!again, 終わり: again && again.body.slice(-90) });

    // ----- B7 通った → 試しを開く前は入れられない → 試しを開く → 全員に入れる -----
    ghBot(1, `<!-- kobo:state=passed pr=12 sha=${SHA1} -->`);
    await repoll(w);
    await w.wait(shown('[data-ai=big-trial]'), 5000);
    const mergeDisabled = await w.ev(`${q('[data-ai=big-merge]')}.disabled`);
    const before = GH.calls.length;
    // 前の確かめの窓は自分で閉じるので、窓の数ではなく「前に無かった的」で見る
    const idsBefore = new Set((await cdp.send('Target.getTargets')).targetInfos.map((t) => t.targetId));
    await w.pressEl('[data-ai=big-trial]');
    await sleep(800);
    const targets = (await cdp.send('Target.getTargets')).targetInfos;
    const trial = targets.find((t) => /pr-12\.no-ko-do\.pages\.dev/.test(t.url) && !idsBefore.has(t.targetId) && t.targetId !== w.targetId);
    ok('B7 通った時: 試しを開く前は [全員に入れる] を押せない。試しは番号だけで組んだ URL を新しいタブで開く', mergeDisabled && !!trial && trial.url === 'https://pr-12.no-ko-do.pages.dev/', { mergeDisabled, trial: trial && trial.url });
    await w.shot(path.join(SHOT, '大きい直し_通った_1280.png'));
    const btnsSeen = await w.ev(`(() => { const box = ${q('[data-ai=big-merge]')}.closest('.ai-log'); const lb = box.getBoundingClientRect().bottom; return ['big-trial', 'big-merge', 'big-again', 'big-stop'].every((n) => { const b = document.querySelector('[data-ai=' + n + ']'); return !b || b.hidden || b.getBoundingClientRect().bottom <= lb + 1; }); })()`);
    ok('B7b 通った時: カードの押す所が、窓の下で切れずに全部見える(画面点検 2026-12-10)', btnsSeen, {});
    const mergeOn = await w.ev(`!${q('[data-ai=big-merge]')}.disabled`);
    await w.pressEl('[data-ai=big-merge]');
    const askShown = await w.wait(shown('[data-ai=big-confirm-yes]'), 3000);
    const askText = await w.ev(txt('[data-ai=big-confirm-text]'));
    await w.pressEl('[data-ai=big-confirm-yes]');
    const p7 = await nextPopup();
    const pop7 = p7 ? await pwait(p7, "(() => { const m = document.querySelector('.k-main'); return m && !m.hidden ? { act: (document.querySelector('.k-act') || {}).textContent, dd: [...document.querySelectorAll('.k-dl dd')].map((e) => e.textContent) } : null; })()", 10000) : null;
    if (!pop7) R.未['入れる窓'] = { 窓: !!p7, href: p7 ? await hrefOfT(p7) : '', say: p7 ? await pev(p7, PSAY).catch((e) => e.message) : '', dd: p7 ? await pev(p7, "[...document.querySelectorAll('.k-dl dd')].map((e) => e.textContent)").catch(() => null) : null, n: popups.length, calls: GH.calls.slice(-4).map((c) => c.method + ' ' + c.url.slice(22)) };
    if (!pop7) console.log('診断 B7c', JSON.stringify(R.未['入れる窓']).slice(0, 600));
    const pr7 = p7 ? await pressConfirm(cdp, p7.sessionId) : { ok: false };
    await w.wait(`${txt('[data-ai=big-status]')} === ${JSON.stringify(NOTICES.bigMergeAsked)}`, 8000);
    const seen = GH.comments.get(1).find((c) => c.body.includes(`kobo:seen sha=${SHA1}`));
    ok('B7c 全員に入れる: 工房の問いのあと鍵の窓の確かめの窓(見た版の指紋・申し出の番号・試しの住所を見せる)で押すと、指紋と署名の行を書いてから印 kobo:merge を付ける(Merge は機械)',
      mergeOn && askShown && askText === NOTICES.bigMergeQ && pr7.ok && !!pop7 && pop7.act === KW.act.merge && pop7.dd.includes(SHA1.slice(0, 7)) && pop7.dd.includes('12 番') && pop7.dd.includes('https://pr-12.no-ko-do.pages.dev') && !!seen && SIG.test(seen.body) && issue.labels.includes('kobo:merge') && GH.calls.length > before,
      { askText, act: pop7 && pop7.act, dd: pop7 && pop7.dd, labels: issue.labels });

    // ----- B8 入った → 段が止まる -----
    ghBot(1, `<!-- kobo:state=merged pr=12 sha=${SHA1} ver=${VER} -->`);
    issue.state = 'closed';
    await repoll(w);
    await w.wait(`${txt('[data-ai=big-status]')} === ${JSON.stringify(NOTICES.bigMerged)}`, 5000);
    const doneMsg = await w.ev(txt('[data-ai=big-status]'));
    const reqAfter = await w.ev(`localStorage.getItem(${JSON.stringify(REQ_STORE_NAME)})`);
    ok('B8 入った: 「全員の工房に入りました」・作りかけの覚えは消える・止めるボタンは消える', doneMsg === NOTICES.bigMerged && reqAfter === 'null' && (await w.ev(`${q('[data-ai=big-stop]')}.hidden`)), { doneMsg, reqAfter });

    // ----- B9 歴史から戻す(AI を呼ばない。戻す頼みは鍵の窓の確かめの窓で) -----
    const aiBefore = AI_SEEN.length;
    await w.pressEl('[data-ai=big-hist-open]');
    const row = await w.wait(shown('[data-ai=big-hist-row]'), 8000);
    const rowText = await w.ev(txt('[data-ai=big-hist-row]'));
    await w.shot(path.join(SHOT, '大きい直し_歴史_1280.png'));
    await w.pressEl('[data-ai=big-revert]');
    await w.wait(shown('[data-ai=big-confirm-yes]'), 3000);
    const rq = await w.ev(txt('[data-ai=big-confirm-text]'));
    await w.pressEl('[data-ai=big-confirm-yes]');
    const p9 = await nextPopup();
    const pop9 = p9 ? await pwait(p9, "(() => { const m = document.querySelector('.k-main'); return m && !m.hidden ? { act: (document.querySelector('.k-act') || {}).textContent, dd: [...document.querySelectorAll('.k-dl dd')].map((e) => e.textContent) } : null; })()", 10000) : null;
    const pr9 = p9 ? await pressConfirm(cdp, p9.sessionId) : { ok: false };
    for (let i = 0; i < 80 && !GH.issues.some((x) => x.labels.includes('kobo:revert')); i++) await sleep(100);
    const rev = GH.issues.find((i) => i.labels.includes('kobo:revert'));
    await w.wait(`${txt('[data-ai=big-hist]')}.includes(${JSON.stringify(NOTICES.bigRevertSent)})`, 5000);
    const histMsg = await w.ev(txt('[data-ai=big-hist]'));
    ok('B9 歴史: 入った版が出る・[前の版に戻す] は問いのあと鍵の窓の確かめの窓で押すと、版の名前と印 kobo:revert の頼みを作る(@claude なし・署名の行つき・AI を呼ばない)',
      row && rowText.includes('2026年12月10日 15:00') && !rowText.includes('kobo-ban') && rq === NOTICES.bigRevertQ && !!pop9 && pop9.act === KW.act.revert && pop9.dd.includes(VER) && pr9.ok && !!rev && rev.body.includes(`kobo:revert-to=${VER}`) && !rev.body.includes('@claude') && SIG.test(rev.body) && AI_SEEN.length === aiBefore && histMsg.includes(NOTICES.bigRevertSent),
      { rowText: rowText.slice(0, 80), rq, act: pop9 && pop9.act, rev: rev && rev.body.slice(0, 120), aiDiff: AI_SEEN.length - aiBefore, histMsg: histMsg.slice(-60) });
    // B9b 歴史の面の [鍵の窓で戻す] は、工房を通さない鍵の窓の版の一覧を開く(押さずに閉じる)
    await w.pressEl('[data-ai=big-hist-kagi]');
    const pv = await nextPopup();
    const vrows = pv ? await pwait(pv, "(() => { const r = [...document.querySelectorAll('.k-row .k-line')].map((e) => e.textContent); return r.length ? r : null; })()", 10000) : null;
    if (pv) await cdp.send('Target.closeTarget', { targetId: pv.targetId }).catch(() => {});
    ok('B9b 歴史の [鍵の窓で戻す] は、鍵の窓の版の一覧を開き、入った版が出る', !!pv && !!vrows && vrows.some((s) => s.includes(KW.verText(VER))), { 窓: !!pv, vrows });
    await sleep(300);
    await w.pressEl('[data-ai=big-hist-back]');

    // ----- B10 大きさ(1280 の幅): はみ出し 0・字 14px 以上・押す所 44px 以上 -----
    const SIZE = `(() => {
      const win = document.querySelector('[data-ai=win]');
      const wr = win.getBoundingClientRect();
      const out = [], small = [], low = [];
      for (const e of win.querySelectorAll('.ai-big, .ai-big *, .ai-big-sheet, .ai-big-sheet *')) {
        const r = e.getBoundingClientRect();
        if (!r.width || e.closest('[hidden]')) continue;
        if (r.right > wr.right + 1 || r.left < wr.left - 1) out.push(e.className || e.tagName);
        const fs = parseFloat(getComputedStyle(e).fontSize);
        if (e.childNodes.length && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && fs < 14) small.push((e.className || e.tagName) + ' ' + fs);
        if (e.tagName === 'BUTTON' && r.height < 44) low.push(e.textContent + ' ' + r.height);
      }
      return { out, small, low };
    })()`;
    const size = await w.ev(SIZE);
    ok('B10 1280 の幅: はみ出し 0・字 14px 以上・押す所 44px 以上', size.out.length === 0 && size.small.length === 0 && size.low.length === 0, size);
    await w.S('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false });
    await sleep(400);
    await w.pressEl('[data-ai=big-hist-open]');
    await w.wait(shown('[data-ai=big-hist-row]'), 8000);
    const size1024 = await w.ev(SIZE);
    await w.shot(path.join(SHOT, '大きい直し_歴史_1024.png'));
    await w.pressEl('[data-ai=big-hist-back]');
    ok('B10b 1024 の幅: はみ出し 0・字 14px 以上・押す所 44px 以上', size1024.out.length === 0 && size1024.small.length === 0 && size1024.low.length === 0, size1024);
    // B10c 上の帯の押す所が重ならない(ミスの記録 A-16: 1024 で「並び」と取り消しの矢印が重なった)
    const TOPBAR = `(() => {
      const els = [...document.querySelectorAll('#v4-top button, #v4-top a, #v4-top .v4-site-name')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('[hidden]') && !e.closest('#v4-menu'); });
      const name = (e) => (e.id || e.dataset.move || e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 20);
      const hits = [];
      for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
        if (els[i].contains(els[j]) || els[j].contains(els[i])) continue;
        const a = els[i].getBoundingClientRect(), b = els[j].getBoundingClientRect();
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 1 && h > 1) hits.push(name(els[i]) + ' × ' + name(els[j]));
      }
      const hidden = els.filter(e => e.tagName !== 'SPAN').filter(e => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !(t && (t === e || e.contains(t))); }).map(name);
      const out = els.filter(e => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; }).map(name);
      const tall = els.filter(e => e.tagName === 'BUTTON' && e.getBoundingClientRect().height > 50).map(name); // 字が 2 行に折れた押す所
      const rights = [...document.querySelectorAll('#v4-top-right button')].filter(e => e.getBoundingClientRect().width > 0);
      const maxRight = Math.max(...rights.map(e => e.getBoundingClientRect().right));
      const aiBtn = document.querySelector('#v4-top [data-ai=top]');
      const aiLast = !!aiBtn && aiBtn.getBoundingClientRect().right === maxRight;
      return { 数: els.length, 重なり: hits, 押せない: hidden, はみ出し: out, 折れ: tall, AIが右の端: aiLast };
    })()`;
    const top1024 = await w.ev(TOPBAR);
    await w.S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
    const top1280 = await w.ev(TOPBAR);
    const topOk = (t) => t.数 >= 8 && t.重なり.length === 0 && t.押せない.length === 0 && t.はみ出し.length === 0 && t.折れ.length === 0 && t.AIが右の端;
    ok('B10c 上の帯の押す所が重ならず押せる・字が折れない・AI は右の端(1024・1280)', topOk(top1024) && topOk(top1280), { 幅1024: top1024, 幅1280: top1280 });
    // B10d AI の窓を開いたまま下の知らせが出ても、窓に重ならない(画面点検 2026-12-10・ミスの記録 A-20)
    const NOTE_VS_WIN = `(() => {
      const n = document.querySelector('.np-notice'), win = document.querySelector('[data-ai=win]');
      if (!n || !win || win.hidden || n.hidden) return { ok: false, why: '知らせか窓が出ていない', 知らせ: !!n && !n.hidden, 窓: !!win && !win.hidden };
      const a = n.getBoundingClientRect(), b = win.getBoundingClientRect();
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      return { ok: a.width > 200 && !(w > 0 && h > 0) && a.left >= 0, 知らせ: [Math.round(a.left), Math.round(a.right)], 窓: [Math.round(b.left), Math.round(b.right)] };
    })()`;
    const pressHelp = async () => { await w.ev(`(() => { const b = document.querySelector('.np-help'); if (b) b.click(); return !!b; })()`); await sleep(250); };
    await pressHelp();
    const note1280 = await w.ev(NOTE_VS_WIN);
    await w.S('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
    await pressHelp();
    const note1024 = await w.ev(NOTE_VS_WIN);
    await w.shot(path.join(SHOT, '大きい直し_知らせと窓_1024.png'));
    await w.S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
    ok('B10d AI の窓を開いたまま下の知らせが出ても、窓に重ならない(1280・1024)', note1280.ok && note1024.ok, { 幅1280: note1280, 幅1024: note1024 });

    // ----- B11 鍵と行き先 -----
    const all = [...NET.main, ...NET.bridge, ...NET.popup];
    const editorReq = NET.main.filter((c) => c.frame === w.targetId);
    const editorOut = editorReq.filter((c) => !c.url.startsWith(ORIGIN) && !c.url.startsWith(KORIGIN) && !/^(data|blob|about|chrome):/.test(c.url));
    const ghFromElsewhere = GH.calls.filter((c) => c.origin !== KORIGIN);
    const outside = all.filter((c) => !c.url.startsWith(ORIGIN) && !c.url.startsWith(KORIGIN) && !c.url.startsWith('https://api.github.com/') && !c.url.startsWith('https://api.anthropic.com/') && !/^(data|blob|about|chrome|chrome-extension):/.test(c.url) && !/pr-12\.no-ko-do\.pages\.dev/.test(c.url));
    const keyInUrl = all.filter((c) => c.url.includes(GH_KEY) || c.url.includes(AI_KEY));
    const ghKeyToOthers = all.filter((c) => !c.url.startsWith('https://api.github.com/') && JSON.stringify(c.headers || {}).includes(GH_KEY));
    const keyInEditorReq = editorReq.filter((c) => JSON.stringify(c.headers || {}).includes(GH_KEY) || JSON.stringify(c.headers || {}).includes(AI_KEY) || c.body.includes(GH_KEY) || c.body.includes(AI_KEY));
    const ghKeyInBody = GH.calls.filter((c) => JSON.stringify(c.body || {}).includes(GH_KEY) || JSON.stringify(c.body || {}).includes(AI_KEY));
    const shownKey = await w.ev(`document.body.innerText.includes(${JSON.stringify(GH_KEY)}) || document.body.innerText.includes(${JSON.stringify(AI_KEY)})`);
    const editorStore2 = await w.ev('JSON.stringify(Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])))');
    const aiFrom = [...new Set(AI_SEEN.map((a) => a.origin))];
    ok('B11 GitHub と AI へは鍵の窓(橋・確かめの窓)からだけ。工房の窓は自分と鍵の窓のほかへ送らず、鍵を持たない・送らない。鍵は URL・本文・画面に無い・ほかの行き先 0',
      GH.calls.length > 0 && ghFromElsewhere.length === 0 && aiFrom.length === 1 && aiFrom[0] === KORIGIN && editorReq.length > 5 && editorOut.length === 0 && keyInEditorReq.length === 0 && outside.length === 0 && keyInUrl.length === 0 && ghKeyToOthers.length === 0 && ghKeyInBody.length === 0 && !shownKey && !editorStore2.includes(GH_KEY) && !editorStore2.includes(AI_KEY) && GH.authBad === 1,
      { 外れ: outside.slice(0, 5).map((c) => c.method + ' ' + c.url.slice(0, 80)), 工房から外: editorOut.slice(0, 3).map((c) => c.url.slice(0, 80)), ghFrom: [...new Set(GH.calls.map((c) => c.origin))], aiFrom, authBad: GH.authBad });
    ok('B12 札の違反 0・画面のエラー 0(工房・橋・確かめの窓)', VIOL.length === 0 && ERR.length === 0 && popups.errors.length === 0, { 違反: VIOL.slice(0, 3), エラー: ERR.slice(0, 3), 窓: popups.errors.slice(0, 2) });
  } finally {
    if (br) {
      // 閉じる頼みの答えは来ない事があるので、待ちすぎない
      await Promise.race([br.cdp.send('Browser.close').catch(() => {}), sleep(3000)]);
      try { br.cdp.ws.close(); } catch { /* 閉じた */ }
      const exited = new Promise((r) => br.child.once('exit', r));
      try { br.child.kill(); } catch { /* もう無い */ }
      await Promise.race([exited, sleep(5000)]);
      await sleep(500);
    }
    await two.close().catch(() => {});
  }
}

async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'net-big-browser-result.json'), JSON.stringify(R, null, 2));
  const opt = { workDir: ROOT, maxEntries: 8000 };
  for (let i = 0; i < 5; i++) {
    try { safeCleanTmp(TMP, opt); break; } catch { if (i === 4) console.log('掃除できませんでした: ' + TMP); else await sleep(2500); }
  }
  const items = Object.values(R.項目);
  const bad = items.filter((x) => !x.pass).length;
  console.log('\n通った ' + (items.length - bad) + ' / 全部 ' + items.length + '(未 ' + Object.keys(R.未).length + ')');
  process.exit(code || (bad ? 1 : 0));
}
main().then(() => finish(0), (e) => { console.log('× 台本が止まった ' + String((e && e.stack) || e).slice(0, 600)); finish(1); });
