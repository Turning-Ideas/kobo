// AI チャット欄(ノーコードサイト工房_AIチャット 設計書 第 2 稿)の、本物の Chrome(頭なし)での通し。
// 鍵の窓の形(設計書_使いながら直すAI 20 章): 工房の窓は鍵を持たない。AI は鍵の窓の見えない小窓(橋)から、鍵の窓の鍵で呼ぶ。
//   鍵を入れるのは、鍵の窓の確かめの窓(別のウインドウ)。工房と鍵の窓は 127.0.0.1 の 2 つの番号で配る(本番の no-ko-do.pages.dev と kagi.no-ko-do.pages.dev と同じ関係)。
// 本物の AI は呼ばない: api.anthropic.com への頼みは、どの窓から出てもブラウザ全体の DevTools の Fetch の口で止めて、にせの返事を返す。
// さらに念のため、このブラウザだけ api.anthropic.com・api.github.com・*.no-ko-do.pages.dev の名前を「無い」に向ける(止め損ねても外へ出ない)。
// 鍵は にせ物(sk-ant-api99-test-…)。本物の鍵は使わない・読まない。
// 見る物: 鍵の窓(バグ①: 鍵の前の頼みを、鍵の窓で鍵を入れた後に送る)・送る中身(鍵の窓の住所から・鍵は札だけ)・案のカード・入れる/戻す(バグ②)・
//   全部入れる(1 回の戻すで全部戻る)・401 で鍵の小窓がもう一度出る・429 の知らせ・鍵は鍵の窓の保存にだけある(工房の窓の保存と工房の頼みに出ない)・
//   札の違反 0・足すの欄の吹き出し。
// 動かし方: node tests/net-ai-browser.mjs   (この PC の中・127.0.0.1 だけ。番号は空き番号。8765・8770・4800・4801・4910・8807・8820・8830 に触れない)
// 書き先: 出力/_tmp/netai-<pid>-<時刻>/(一時)・出力/_tmp/net-ai-browser-result.json・出力/点検/net/(撮った絵)
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch } from '../試し/cdp-lib.mjs';
import { NOTICES } from '../public/v4/words.mjs';
import { buildPageData } from '../public/net/ai-page-data.mjs';
import { ENDPOINT, MODEL } from '../public/net/ai-call.mjs';
import { KEY_STORE_NAME } from '../public/net/ai-key.mjs';
import { USAGE_STORE_NAME } from '../public/net/ai-budget.mjs';
import { startTwo, catchPopups, pressConfirm } from './kagi-browser-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `netai-${process.pid}-${Date.now()}`);
const SHOT = path.join(ROOT, '出力', '点検', 'net');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {}, 未: {} };
const ok = (name, pass, detail = {}) => { R.項目[name] = { pass: !!pass, ...detail }; console.log(pass ? '○' : '×', name, JSON.stringify(detail).slice(0, 400)); };
const miss = (name, reason) => { R.未[name] = reason; console.log('未', name, reason); };
const BLOCKED = [8830, 4800, 4801, 4910, 8765, 8770, 8807, 8820];
const FAKE_KEY = 'sk-ant-api99-test-' + 'Ab3'.repeat(14);
const START_UP = '!!document.getElementById("v4-start") && document.querySelectorAll("#v4-start [data-card]").length >= 1';
const EDITOR_UP = '!!document.querySelector(\'[data-v4="screen"]\') && !document.getElementById("v4-start") && !!(window.v4studio && window.v4studio.canvas && window.v4studio.canvas.測り())';

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => (BLOCKED.includes(p) ? freePort().then(resolve, reject) : resolve(p))); });
  });
}

// ---------- にせの AI ----------
const QUEUE = [];   // これから返す返事 { status, body }
const SEEN = [];    // 止めた頼み { method, url, headers, body, origin }
const NET = { main: [], bridge: [], popup: [] }; // 窓ごとの頼み { url, method, headers, body, frame }
const VIOL = [];
const ERR = [];
const TIMING = [];
const okBody = (message, fixes) => ({
  id: 'msg_fake', type: 'message', role: 'assistant', model: MODEL,
  content: [{ type: 'text', text: JSON.stringify({ message, fixes }) }],
  stop_reason: 'end_turn', usage: { input_tokens: 1200, output_tokens: 300, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
});
const voiceBody = (message, memo) => ({
  id: 'msg_fake_v', type: 'message', role: 'assistant', model: MODEL,
  content: [{ type: 'text', text: JSON.stringify({ message, hasMemo: !!memo, memo: memo || { title: '', scene: '', trouble: '', idea: '', weight: 'mid', weightNote: '' } }) }],
  stop_reason: 'end_turn', usage: { input_tokens: 600, output_tokens: 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
});
const errBody = (type) => ({ type: 'error', error: { type, message: 'fake' } });

// 1 つの窓(工房・橋・確かめの窓)に見張りを付ける(例外・札の違反・頼み)
async function wire(cdp, sessionId, kind) {
  const S = (m, p) => cdp.send(m, p, sessionId);
  cdp.handlers.push((m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Runtime.exceptionThrown') ERR.push(`${kind}: 例外 ${String(p.exceptionDetails.text).slice(0, 160)} ${String(p.exceptionDetails.exception?.description || '').slice(0, 160)}`);
    else if (m.method === 'Network.requestWillBeSent') { NET[kind].push({ url: p.request.url, method: p.request.method, headers: p.request.headers || {}, body: p.request.postData || '', frame: p.frameId }); if (/\/kagi\/bridge/.test(p.request.url)) TIMING.push([kind, 'send', p.requestId, p.request.url.slice(-20), p.timestamp]); }
    else if (m.method === 'Network.responseReceived' && /\/kagi\/bridge/.test(p.response.url)) { const t = p.response.timing || {}; TIMING.push([kind, 'resp', p.requestId, p.response.status, p.timestamp, t.requestTime, Math.round(t.connectStart), Math.round(t.connectEnd), Math.round(t.sendStart), Math.round(t.receiveHeadersEnd)]); }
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

async function openWin(cdp, url) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  await wire(cdp, sessionId, 'main');
  // 鍵の窓の橋が別の動き手(別の的)になった時も、同じ見張りを付ける
  cdp.handlers.push((m) => {
    if (m.method !== 'Target.attachedToTarget' || m.sessionId !== sessionId) return;
    const { sessionId: child, targetInfo, waitingForDebugger } = m.params;
    if (targetInfo.type === 'iframe') wire(cdp, child, 'bridge').catch((e) => ERR.push('wire ' + e.message));
    if (waitingForDebugger) cdp.send('Runtime.runIfWaitingForDebugger', {}, child).catch(() => {});
  });
  await S('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  await S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  // 試験の見張り(診断だけ): 上の枠に届いた鍵の窓からの知らせの時刻と中身の形(鍵は来ない作り。来ても字は残さず形だけ)
  await S('Page.addScriptToEvaluateOnNewDocument', { source: "if (window === window.top) { window.__km = []; addEventListener('message', (e) => { const d = e.data || {}; window.__km.push([Math.round(performance.now()), e.origin, d.ready ? 'ready' : d.job ? 'job' : d.id ? 'answer' : '?', d.out && typeof d.out === 'object' ? Object.keys(d.out).join(',') : '']); }, true); }" });
  await S('Page.navigate', { url });
  const ev = async (expr, tries = 0) => {
    // 読みこみ直しの途中は「動く所が無い」と返る。少し待って聞き直す(試験の道具の都合)
    let r;
    try {
      r = await Promise.race([S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }), sleep(20000).then(() => { throw new Error('評価の答えが来ない: ' + expr.slice(0, 80)); })]);
    } catch (e) {
      if (tries < 20 && /execution context|Execution context was destroyed/.test(String(e.message))) { await sleep(250); return ev(expr, tries + 1); }
      throw e;
    }
    if (r.exceptionDetails) throw new Error('評価の失敗: ' + String(r.exceptionDetails.text).slice(0, 160) + ' ' + String(r.exceptionDetails.exception?.description || '').slice(0, 160));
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
  const rectOf = (sel) => ev(`(() => { var e = document.querySelector(${JSON.stringify(sel)}); if (!e || e.closest('[hidden]')) return null; var r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const pressEl = async (sel, ms = 15000) => {
    const t = Date.now();
    let last = '', same = 0, r = null;
    for (;;) {
      r = await rectOf(sel).catch(() => null);
      const k = r && r.w > 0 && r.h > 0 ? [r.x, r.y, r.w, r.h].join(',') : '';
      if (k && k === last) same++; else { same = 0; last = k; }
      if (k && same >= 2) break;
      if (Date.now() - t > ms) throw new Error('画面に無い: ' + sel);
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
  return { S, ev, wait, pressEl, typeInto, shot, mouse, rectOf, sessionId };
}

// 鍵の窓の保存を読む(kagi-browser-lib の readVault と同じ手。開いた直後の「動く所が無い」を聞き直し、終わったら必ず閉じる)
async function readVaultSure(cdp, KORIGIN, expr) {
  for (let round = 0; round < 4; round++) {
    const { targetId } = await cdp.send('Target.createTarget', { url: KORIGIN + '/kagi/kagi.css' });
    try {
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
      const S = (m, p) => cdp.send(m, p, sessionId);
      await S('Runtime.enable');
      for (let i = 0; i < 100; i++) {
        const r = await S('Runtime.evaluate', { expression: 'location.origin', returnByValue: true }).catch(() => null);
        if (r && r.result && r.result.value === KORIGIN) break;
        await sleep(100);
      }
      const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.result && !r.exceptionDetails) return r.result.value;
    } catch (e) {
      if (!/execution context/i.test(String(e.message)) || round === 3) throw e;
    } finally {
      await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
    }
    await sleep(300);
  }
  throw new Error('鍵の窓の保存が読めない');
}

async function main() {
  const two = await startTwo({ tmp: TMP, freePort, repo: '' });
  const { ORIGIN, KORIGIN } = two;
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'), ['--host-resolver-rules=MAP api.anthropic.com ~NOTFOUND, MAP api.github.com ~NOTFOUND, MAP *.no-ko-do.pages.dev ~NOTFOUND']);
    R.ブラウザ = br.version;
    const cdp = br.cdp;
    // AI(と念のため GitHub)の頼みは、どの窓から出ても、ブラウザ全体の Fetch の口で止めてにせの返事を返す
    const bFulfill = (requestId, code, headers, text) => cdp.send('Fetch.fulfillRequest', { requestId, responseCode: code, responseHeaders: headers, body: Buffer.from(text).toString('base64') }).catch(() => {});
    cdp.handlers.push((m) => {
      if (m.method !== 'Fetch.requestPaused' || m.sessionId) return;
      const p = m.params; const rq = p.request;
      const origin = rq.headers.Origin || rq.headers.origin || '*';
      const cors = [{ name: 'access-control-allow-origin', value: origin }, { name: 'access-control-allow-headers', value: 'authorization, accept, x-github-api-version, content-type, x-api-key, anthropic-version, anthropic-dangerous-direct-browser-access' }, { name: 'access-control-allow-methods', value: 'GET, POST, OPTIONS' }, { name: 'content-type', value: 'application/json' }];
      if (rq.method === 'OPTIONS') { bFulfill(p.requestId, 204, cors, ''); return; }
      if (rq.url.startsWith('https://api.github.com/')) { bFulfill(p.requestId, 404, cors, '{}'); return; }
      SEEN.push({ method: rq.method, url: rq.url, headers: rq.headers, body: rq.postData || '', origin });
      const r = QUEUE.shift() || { status: 500, body: errBody('api_error') };
      bFulfill(p.requestId, r.status, cors, r.raw !== undefined ? r.raw : JSON.stringify(r.body));
    });
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: 'https://api.anthropic.com/*', requestStage: 'Request' }, { urlPattern: 'https://api.github.com/*', requestStage: 'Request' }] });
    const popups = await catchPopups(cdp, KORIGIN + '/kagi/confirm.html', async (sessionId) => { await wire(cdp, sessionId, 'popup'); return {}; });
    const used = new Set();
    const hrefOf = (x) => Promise.race([cdp.send('Runtime.evaluate', { expression: 'location.href', returnByValue: true }, x.sessionId).then((r) => String(r.result.value || '')).catch(() => ''), sleep(2000).then(() => 'TIMEOUT')]);
    const nextPopup = async (ms = 10000) => {
      const t = Date.now();
      for (;;) {
        for (const x of popups) {
          await Promise.race([x.ready, sleep(3000)]);
          if (used.has(x)) continue;
          const href = await hrefOf(x);
          if (href.startsWith(KORIGIN) && /^\/kagi\/confirm(\.html)?([?#]|$)/.test(href.slice(KORIGIN.length))) { used.add(x); await Promise.race([x.ready, sleep(10000)]); await sleep(300); return x; }
          if (href && href !== 'about:blank' && href !== 'TIMEOUT') used.add(x);
        }
        if (Date.now() - t > ms) return null;
        await sleep(100);
      }
    };
    const pev = async (x, expr) => { const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, x.sessionId); return r.result ? r.result.value : null; };

    const w = await openWin(cdp, ORIGIN + '/');
    if (!(await w.wait(`(${START_UP}) || (${EDITOR_UP})`, 60000))) throw new Error('はじめの画面が出ません');
    if (!(await w.ev(EDITOR_UP))) { await w.pressEl('#v4-start [data-card="cafe"]'); if (!(await w.wait(EDITOR_UP, 60000))) throw new Error('作る画面が出ません'); }
    await sleep(300);
    const mainFrame = (await w.S('Page.getFrameTree')).frameTree.frame.id;

    // ----- A11 足すの欄の吹き出し -----
    if (!(await w.wait('!!document.querySelector(".v4-add-card") && document.querySelector(".v4-add-card").getBoundingClientRect().width > 0', 1500))) await w.ev("v4studio.left.open('add'); true").catch(() => {});
    await w.wait('!!document.querySelector(".v4-add-card") && document.querySelector(".v4-add-card").getBoundingClientRect().width > 0', 5000);
    await sleep(200);
    const card = await w.rectOf('.v4-add-card');
    if (card && card.w > 0) {
      await w.mouse('mouseMoved', card.x + card.w / 2, card.y + card.h / 2);
      await sleep(100);
      R.診断_吹き出し = { card, at: await w.ev('(() => { const e = document.elementFromPoint(' + (card.x + card.w / 2) + ', ' + (card.y + card.h / 2) + '); return e ? e.tagName + "." + e.className : null; })()') };
      const tip = await w.ev(`(() => { const t = document.querySelector('.v4-add-card .v4-add-tip'); if (!t) return null; const r = t.getBoundingClientRect(); return { show: getComputedStyle(t).display, text: t.textContent, w: r.width, title: document.querySelector('.v4-add-card').hasAttribute('title') }; })()`);
      ok('A11 足すの欄: 上に乗せると吹き出しが出る(title は無い)', !!tip && tip.show === 'block' && tip.w > 0 && tip.text === NOTICES.tipBox && !tip.title, { tip });
      await w.shot(path.join(SHOT, 'AI_吹き出し_1280.png'));
      await w.mouse('mouseMoved', 640, 790);
    } else miss('A11 足すの欄の吹き出し', '足すの欄のカードが画面に無い(欄が閉じている)');

    // ----- 1 窓を開く・鍵の前に送る(バグ①) -----
    const hasTop = await w.wait('!!document.querySelector("[data-ai=top]")', 10000);
    if (!hasTop) throw new Error('AI のボタンが出ません');
    await w.pressEl('[data-ai=top]');
    const winOpen = await w.wait('!document.querySelector("[data-ai=win]").hidden', 5000);
    const keyAtOpen = await w.wait('!document.querySelector("[data-ai=key]").hidden', 5000);
    ok('A10-0 鍵が無い時に開くと、鍵の小窓が出る(設計書 2-3)', winOpen && keyAtOpen, { 窓: winOpen, 鍵の窓: keyAtOpen });
    await w.pressEl('[data-ai=key-cancel]');
    await w.wait('document.querySelector("[data-ai=key]").hidden', 3000);
    // 込んだ PC(頭なしの Chrome を DevTools で見張る形)では、橋の部品の読みこみに 10 秒以上かかる事がある。橋が最初の hello に答えるまで待つ(試験の待ちだけ。工房の動きは変えない)
    const tBridge = Date.now();
    const bridgeUp = await w.wait("Array.isArray(window.__km) && window.__km.some((x) => x[2] === 'answer')", 60000);
    R.橋の用意まで_ms = Date.now() - tBridge;
    if (!bridgeUp) throw new Error('鍵の窓の橋が 60 秒たっても答えません');
    const REQ = '見出しを目立たせて、文を読みやすくして';
    await w.typeInto('[data-ai=input]', REQ);
    await w.pressEl('[data-ai=send]');
    // 鍵の窓にまだ聞けていない時は、工房が橋に聞き直してから鍵の小窓を出す(B-23)。込んだ PC では橋の用意に数秒かかるので長めに待つ
    const tKey = Date.now();
    const keyShown = await w.wait('!document.querySelector("[data-ai=key]").hidden', 25000);
    R.鍵の小窓まで_ms = Date.now() - tKey;
    if (!keyShown) R.診断_知らせ = await w.ev('({ now: Math.round(performance.now()), km: window.__km, load: performance.getEntriesByType("resource").filter((x) => x.name.includes("/kagi/")).map((x) => [x.name.split("/").pop(), Math.round(x.startTime), Math.round(x.responseEnd)]) })').catch((e) => e.message);
    if (!keyShown) R.診断_時刻 = TIMING.slice(0, 20);
    if (!keyShown) R.診断_鍵の小窓 = await w.ev('({ log: document.querySelector("[data-ai=log]").textContent.slice(-200), inp: document.querySelector("[data-ai=input]").value, send: document.querySelector("[data-ai=send]").disabled, frames: [...document.querySelectorAll("iframe")].map((f) => f.src) })').catch((e) => e.message);
    // 鍵の窓の形: 工房の鍵の小窓には鍵を打つ欄が無く、「鍵の窓を開く」ボタンだけがある
    const keyPanel = await w.ev(`(() => { const k = document.querySelector('[data-ai=key]'); const b = document.querySelector('[data-ai=key-use]'); return { inputs: k.querySelectorAll('input, textarea').length, btn: b ? b.textContent : null, line: k.textContent.includes(${JSON.stringify(NOTICES.aiKeyKagi)}) }; })()`);
    ok('A10-1 鍵が無い時に送ると、鍵の小窓が出る(鍵の欄は無く「鍵の窓を開く」だけ・まだ AI に送らない)', winOpen && keyShown && SEEN.length === 0 && keyPanel.inputs === 0 && !!keyPanel.btn && keyPanel.line, { 窓: winOpen, 鍵の窓: keyShown, 送った数: SEEN.length, ms: R.鍵の小窓まで_ms, keyPanel, 診断: R.診断_鍵の小窓 });

    // にせの返事を用意(今のページの字の部品 2 つに直しの案)
    const site = JSON.parse(await w.ev('JSON.stringify(v4studio.site.read())'));
    const pid = await w.ev('v4studio.page()');
    const pd = buildPageData(site, pid, REQ);
    const texts = pd.ok ? pd.data.items.filter((i) => i.kind === 'text') : [];
    if (texts.length < 2) throw new Error('字の部品が 2 つありません: ' + JSON.stringify(pd).slice(0, 200));
    const [t1, t2] = texts;
    QUEUE.push({ status: 200, body: okBody('見出しを大きく、文の行の間を広げます。', [
      { op: 'fontSize', target: t1.id, value: '44', what: '見出しを大きく', why: '一目で題が分かるように' },
      { op: 'lineHeight', target: t2.id, value: '180', what: '行の間を広げる', why: '長い文を読みやすく' },
    ]) });

    // 「鍵の窓を開く」→ 鍵の窓の確かめの窓(鍵を入れる形)が開く → にせの鍵を入れて押す
    await w.pressEl('[data-ai=key-use]');
    const kp = await nextPopup(20000);
    let kpForm = null;
    if (kp) {
      for (let i = 0; i < 300; i++) {
        kpForm = await pev(kp, `(() => { const i = document.querySelector('.k-input'); const b = document.querySelector('.k-main'); return i && b ? { type: i.type, head: (document.querySelector('.k-act') || {}).textContent || '', btn: b.textContent, off: b.disabled, origin: location.origin } : null; })()`).catch(() => null);
        if (kpForm) break;
        await sleep(100);
      }
    }
    if (kp && !kpForm) R.診断_鍵の窓 = await pev(kp, "location.href.slice(-40) + ' | ' + ((document.querySelector('.k-say') || {}).textContent || '')").catch((e) => e.message);
    const notSentYet = SEEN.length === 0;
    ok('A10-1b 「鍵の窓を開く」で、鍵の窓の確かめの窓が「鍵を入れる」の形で開く(鍵の欄は鍵の窓の住所・はじめは押せない)', !!kp && !!kpForm && kpForm.origin === KORIGIN && kpForm.type === 'password' && kpForm.off === true && notSentYet, { 開いた: !!kp, kpForm });
    let prK = { ok: false };
    if (kp && kpForm) {
      await pev(kp, "document.querySelector('.k-input').focus(); true");
      await cdp.send('Input.insertText', { text: FAKE_KEY }, kp.sessionId);
      prK = await pressConfirm(cdp, kp.sessionId);
    }
    ok('A10-1c 確かめの窓のボタンは、前に来て 1 秒と手の動きまで押せない', prK.ok && prK.disabledBeforeHand === true && prK.disabledAfterHand === false, prK);

    const cardsUp = await w.wait('document.querySelectorAll("[data-ai=card]").length === 2', 30000);
    if (!cardsUp) R.診断_送り = await w.ev('({ log: document.querySelector("[data-ai=log]").textContent.slice(-300), key: document.querySelector("[data-ai=key]").textContent.slice(0, 300), keyHidden: document.querySelector("[data-ai=key]").hidden, inp: document.querySelector("[data-ai=input]").value, win: document.querySelector("[data-ai=win]").hidden })').catch((e) => e.message);
    if (!cardsUp && kp) R.診断_鍵の窓 = await pev(kp, "(document.querySelector('.k-say') || {}).textContent || ''").catch((e) => e.message);
    const sent = SEEN[0] || { headers: {}, body: '' };
    const hd = Object.fromEntries(Object.entries(sent.headers).map(([k, v]) => [k.toLowerCase(), v]));
    let bodyObj = null; try { bodyObj = JSON.parse(sent.body); } catch { bodyObj = null; }
    ok('A10-2 鍵の窓で鍵を入れると、待っていた頼みがそのまま送られる(バグ①)', cardsUp && SEEN.length === 1 && sent.body.includes(JSON.stringify(REQ).slice(1, -1)), { 送った数: SEEN.length, カード: cardsUp });
    ok('A10-3 送り先・札・中身(鍵の窓の住所から・住所は 1 つ・鍵は札だけ・モデル・認証の札)',
      sent.url === ENDPOINT && sent.method === 'POST' && sent.origin === KORIGIN && hd['x-api-key'] === FAKE_KEY && hd['anthropic-dangerous-direct-browser-access'] === 'true' && hd['anthropic-version'] === '2023-06-01'
        && !!bodyObj && bodyObj.model === MODEL && !sent.body.includes(FAKE_KEY) && !('thinking' in bodyObj) && !('temperature' in bodyObj) && !('cookie' in hd),
      { url: sent.url, from: sent.origin, model: bodyObj && bodyObj.model, 札: Object.keys(hd).sort() });

    // ----- 2 入れる → 戻す(バグ②) -----
    const fsOf = (id) => `(() => { const s = v4studio.site.read(); let f = null; const walk = (a) => { for (const e of a || []) { if (e.id === ${JSON.stringify(id)}) f = e; walk(e['子']); } }; for (const p of s['ページ']) walk([p['中身']]); return f && f['見た目'] && f['見た目'].pc ? f['見た目'].pc : {}; })()`;
    await w.pressEl('[data-ai=card] [data-ai=apply]');
    const st1 = await w.ev('[...document.querySelectorAll("[data-ai=card]")].map((c) => c.dataset.state)');
    const look1 = await w.ev(fsOf(t1.id));
    const applied = st1[0] === 'in' && look1['字の大きさ'] === 44;
    await w.ev('v4studio.undo(); true');
    await w.wait('document.querySelector("[data-ai=card]").dataset.state === "pending"', 5000);
    const st2 = await w.ev('[...document.querySelectorAll("[data-ai=card]")].map((c) => c.dataset.state)');
    const look2 = await w.ev(fsOf(t1.id));
    ok('A10-4 入れると変わり、戻すとカードも元に戻る(バグ②)', applied && st2[0] === 'pending' && look2['字の大きさ'] !== 44, { 入れた後: st1, 戻した後: st2, 大きさ: [look1['字の大きさ'], look2['字の大きさ']] });
    await w.shot(path.join(SHOT, 'AI_案のカード_1280.png'));

    // ----- 3 全部入れる → 1 回の戻すで全部戻る -----
    await w.pressEl('[data-ai=all]');
    await w.wait('[...document.querySelectorAll("[data-ai=card]")].every((c) => c.dataset.state === "in")', 5000);
    const st3 = await w.ev('[...document.querySelectorAll("[data-ai=card]")].map((c) => c.dataset.state)');
    await w.ev('v4studio.undo(); true');
    await w.wait('[...document.querySelectorAll("[data-ai=card]")].every((c) => c.dataset.state === "pending")', 5000);
    const st4 = await w.ev('[...document.querySelectorAll("[data-ai=card]")].map((c) => c.dataset.state)');
    ok('A10-5 全部入れる → 戻す 1 回で全部戻る', st3.every((s) => s === 'in') && st4.every((s) => s === 'pending'), { 全部入れた後: st3, 戻した後: st4 });

    // ----- 4 401 → 鍵の小窓 / 429 → 知らせ -----
    // 鍵の窓の形: 401 は橋が kind 'auth' で返し、工房は知らせと番号を出して、鍵の小窓(鍵の窓を開くボタン)をもう一度出す。鍵の窓の鍵は消さない
    QUEUE.push({ status: 401, body: errBody('authentication_error') });
    await w.typeInto('[data-ai=input]', 'もう一度見て');
    await w.pressEl('[data-ai=send]');
    const reKey = await w.wait('!document.querySelector("[data-ai=key]").hidden', 20000);
    const logText401 = await w.ev('document.querySelector("[data-ai=log]").textContent');
    const reBtn = await w.ev('(() => { const b = document.querySelector("[data-ai=key-use]"); return !!b && !b.disabled; })()');
    ok('A10-6 401 で鍵の小窓がもう一度出る(知らせと番号つき・鍵の窓を開くボタンが押せる)', reKey && reBtn && SEEN.length === 2 && logText401.includes(NOTICES.aiAuth) && logText401.includes('401'), { 鍵の窓: reKey, ボタン: reBtn, 送った数: SEEN.length });
    await w.pressEl('[data-ai=key-cancel]');
    await w.wait('document.querySelector("[data-ai=key]").hidden', 3000);

    QUEUE.push({ status: 429, body: errBody('rate_limit_error') });
    await w.typeInto('[data-ai=input]', 'もう一度見て');
    await w.pressEl('[data-ai=send]');
    const busy = await w.wait(`document.querySelector("[data-ai=log]").textContent.includes(${JSON.stringify(NOTICES.aiBusy)})`, 20000);
    ok('A10-7 429 は「混んでいる」の知らせ(やり直しを自分でしない)', busy && SEEN.length === 3, { 送った数: SEEN.length });

    // 形の崩れた返事でも、見込みの最大を数える(安全点検の所見 1)。数えるのは鍵の窓(保存も鍵の窓)。maxCostOf の出力の分だけで 4000*100 = 400000
    const usedOf = () => readVaultSure(cdp, KORIGIN, `(() => { try { return JSON.parse(localStorage.getItem(${JSON.stringify(USAGE_STORE_NAME)})).spent; } catch (e) { return 0; } })()`);
    const used0 = await usedOf();
    QUEUE.push({ status: 200, raw: 'not json' });
    await w.typeInto('[data-ai=input]', 'もう一度見て');
    await w.pressEl('[data-ai=send]');
    await w.wait(`document.querySelector("[data-ai=log]").textContent.includes(${JSON.stringify(NOTICES.aiShape)})`, 20000);
    const used1 = await usedOf();
    const usageInEditor = await w.ev(`localStorage.getItem(${JSON.stringify(USAGE_STORE_NAME)})`);
    ok('A10-7b 形の崩れた返事でも、使った額を多めに数える(鍵の窓の保存で数え、工房の窓には置かない)', SEEN.length === 4 && used1 - used0 >= 400000 && usageInEditor === null, { 前: used0, 後: used1, 工房の窓: usageInEditor });

    // ----- V10 工房への声(設計書 改善を集めるAI V3・V4) -----
    const q = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
    await w.pressEl('[data-ai=tab-voice]');
    const vShown = await w.wait(`!${q('[data-ai=voice]')}.hidden && ${q('[data-ai=fix]')}.hidden`, 3000);
    const sel = await w.ev(`[${q('[data-ai=tab-fix]')}.getAttribute('aria-selected'), ${q('[data-ai=tab-voice]')}.getAttribute('aria-selected')]`);
    ok('V10-1 切りかえ: 工房への声を押すと面が替わる', vShown && sel[0] === 'false' && sel[1] === 'true', { sel });
    const nSent = SEEN.length;
    QUEUE.push({ status: 200, body: voiceBody('どの欄で困りましたか?', null) });
    await w.typeInto('[data-ai=v-input]', '絵を入れる所が分からない');
    await w.pressEl('[data-ai=v-send]');
    // 鍵は鍵の窓にもうあるので、鍵の小窓は出ないはず(出たら V10-2 で落とす)
    const keyAgain = await w.wait(`!${q('[data-ai=key]')}.hidden`, 1500);
    const asked = await w.wait(`${q('[data-ai=v-log]')}.textContent.includes('どの欄で困りましたか')`, 20000);
    const MEMO = { title: '絵の入れ方が分からない', scene: '足すの欄で絵を置いた時', trouble: '写真を選ぶ所が見つからない', idea: '置いたらすぐ写真を選ぶ窓を出す', weight: 'high', weightNote: '先に進めない' };
    QUEUE.push({ status: 200, body: voiceBody('メモにしました。足すか決めてください', MEMO) });
    await w.typeInto('[data-ai=v-input]', '足すの欄です');
    await w.pressEl('[data-ai=v-send]');
    const memoUp = await w.wait(`!!${q('[data-ai=v-memo]')}`, 20000);
    const vb = SEEN.slice(nSent).map((s) => { try { return JSON.parse(s.body); } catch { return null; } });
    const pageWords = texts.map((t) => t.text || t['字'] || '').filter((s) => s.length >= 4);
    const leaked = SEEN.slice(nSent).some((s) => pageWords.some((pw) => s.body.includes(JSON.stringify(pw).slice(1, -1))));
    const second = vb[1] && JSON.parse(vb[1].messages[0].content);
    ok('V10-2 聞き返し 1 回(数は 1 と送る)→ メモのカード。送るのは話だけ(ページの字は無い・上限 1500・鍵の小窓は出ない・鍵の窓から送る)',
      !keyAgain && asked && memoUp && vb.length === 2 && vb.every((b) => b && b.max_tokens === 1500 && b.model === MODEL) && SEEN.slice(nSent).every((s) => s.origin === KORIGIN) && !leaked && second && second.asked === 1 && second.mustMemo === false && second.turns.length === 3 && second.context.width === 'pc' && !('site' in second) && !('items' in second),
      { 鍵の小窓: keyAgain, 聞いた: asked, カード: memoUp, 送った: vb.length, 漏れ: leaked, 二つ目: second && { asked: second.asked, turns: second.turns.length, context: second.context } });
    const cnt = () => w.ev(`${q('[data-ai=v-count]')}.textContent`);
    await w.pressEl('[data-ai=v-memo] [data-ai=v-add]');
    const c1 = await cnt();
    await w.pressEl('[data-ai=v-memo] [data-ai=v-undo]');
    const c0 = await cnt();
    await w.pressEl('[data-ai=v-memo] [data-ai=v-add]');
    const c1b = await cnt();
    const stored1 = await w.ev('JSON.parse(localStorage.getItem("nocode-koubou-voice")).memos.length');
    ok('V10-3 足す → 取り消す → 足す(置き場の数も合う)', c1.endsWith(' 1') && c0.endsWith(' 0') && c1b.endsWith(' 1') && stored1 === 1, { c1, c0, c1b, stored1 });
    await w.shot(path.join(SHOT, 'AI_工房への声_1280.png'));
    await w.pressEl('[data-ai=v-self]');
    await w.typeInto('[data-ai=v-self-title]', '保存の場所が分からない');
    await w.typeInto('[data-ai=v-self-trouble]', '保存した後どこにあるか分からない');
    const nBefore = SEEN.length;
    await w.pressEl('[data-ai=v-self-add]');
    const c2 = await cnt();
    ok('V10-4 自分で書くメモは AI を呼ばずに足せる', c2.endsWith(' 2') && SEEN.length === nBefore, { c2, 送った: SEEN.length - nBefore });
    await w.pressEl('[data-ai=v-sheet-open]');
    const sum = await w.ev(`${q('[data-ai=v-summary]')}.textContent`);
    ok('V10-5 まとめに 2 件と版の行が出る', sum.includes('絵の入れ方が分からない') && sum.includes('保存の場所が分からない') && sum.includes('(2)') && sum.split('\n')[2].startsWith('- '), { 頭: sum.split('\n').slice(0, 3) });
    await w.shot(path.join(SHOT, 'AI_工房への声_まとめ_1280.png'));
    await w.pressEl('[data-ai=v-clear]');
    const cleared = await w.ev('JSON.parse(localStorage.getItem("nocode-koubou-voice")).memos.length');
    await w.pressEl('[data-ai=v-clear-undo]');
    const back = await w.ev('JSON.parse(localStorage.getItem("nocode-koubou-voice")).memos.length');
    await w.pressEl('[data-ai=v-clear]');
    await w.pressEl('[data-ai=close]');
    await w.pressEl('[data-ai=top]');
    const noUndo = await w.ev(`!${q('[data-ai=v-clear-undo]')} && ${q('[data-ai=v-sheet]')}.hidden`);
    ok('V10-6 空にする → 取り消すで戻る。閉じたら取り消しは消える', cleared === 0 && back === 2 && noUndo, { cleared, back, noUndo });
    await w.pressEl('[data-ai=tab-fix]');
    const fixBack = await w.wait(`!${q('[data-ai=fix]')}.hidden && ${q('[data-ai=voice]')}.hidden`, 3000);
    ok('V10-7 ページの直しに戻れる', fixBack, {});

    // ----- 5 鍵は鍵の窓の保存にだけある・工房の窓の頼みに出ない・札の違反 0 -----
    const mainStore = await w.ev('JSON.stringify(Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])))');
    const vaultKey = await readVaultSure(cdp, KORIGIN, `localStorage.getItem(${JSON.stringify(KEY_STORE_NAME)})`);
    const siteNow = await w.ev('JSON.stringify(v4studio.site.read())');
    const shownKey = await w.ev(`document.body.innerText.includes(${JSON.stringify(FAKE_KEY)}) || [...document.querySelectorAll("input, textarea")].some((i) => i.value === ${JSON.stringify(FAKE_KEY)})`);
    const fromEditor = NET.main.filter((c) => c.frame === mainFrame);
    const outside = fromEditor.filter((c) => !c.url.startsWith(ORIGIN) && !c.url.startsWith(KORIGIN) && !/^(data|blob|about|chrome):/.test(c.url));
    const editorToAi = fromEditor.filter((c) => c.url.startsWith('https://api.anthropic.com'));
    const keyInEditorReq = fromEditor.filter((c) => c.url.includes(FAKE_KEY) || JSON.stringify(c.headers || {}).includes(FAKE_KEY) || c.body.includes(FAKE_KEY));
    const aiFromVault = SEEN.length >= 6 && SEEN.every((s) => s.origin === KORIGIN);
    // 全部の窓(工房・橋・確かめの窓)の頼みで、ほかの行き先 0・URL に鍵 0・鍵は Anthropic へだけ(点検 2026-12-12 D-6)
    const allNet = [...NET.main, ...NET.bridge, ...NET.popup];
    const outsideAll = allNet.filter((c) => !c.url.startsWith(ORIGIN) && !c.url.startsWith(KORIGIN) && !c.url.startsWith('https://api.github.com/') && !c.url.startsWith('https://api.anthropic.com/') && !/^(data|blob|about|chrome|chrome-extension):/.test(c.url));
    const keyInUrlAll = allNet.filter((c) => c.url.includes(FAKE_KEY));
    const keyToOthers = allNet.filter((c) => !c.url.startsWith('https://api.anthropic.com/') && (JSON.stringify(c.headers || {}).includes(FAKE_KEY) || String(c.body || '').includes(FAKE_KEY)));
    ok('A10-8 鍵は鍵の窓の保存にだけある(工房の窓の保存・サイトの中身・画面に無い。工房の窓の頼みは自分と鍵の窓だけ・鍵を送らない・AI へ直接送らない)',
      vaultKey === FAKE_KEY && !mainStore.includes(FAKE_KEY) && !mainStore.includes(KEY_STORE_NAME) && !siteNow.includes(FAKE_KEY) && !shownKey && fromEditor.length > 5 && outside.length === 0 && editorToAi.length === 0 && keyInEditorReq.length === 0 && aiFromVault
      && NET.bridge.length > 0 && outsideAll.length === 0 && keyInUrlAll.length === 0 && keyToOthers.length === 0,
      { 鍵の窓: vaultKey === FAKE_KEY, 工房の窓: mainStore.includes(FAKE_KEY), 工房の頼み: fromEditor.length, 外れ: outside.slice(0, 5).map((c) => c.method + ' ' + c.url.slice(0, 80)), 鍵入り: keyInEditorReq.length, AIの出どころ: [...new Set(SEEN.map((s) => s.origin))], 橋の頼み: NET.bridge.length, 全部の外れ: outsideAll.slice(0, 5).map((c) => c.url.slice(0, 80)), URLに鍵: keyInUrlAll.length, 鍵がほかへ: keyToOthers.length });
    ok('A10-9 札の違反 0・画面のエラー 0(工房・橋・確かめの窓)', VIOL.length === 0 && ERR.length === 0 && popups.errors.length === 0, { 違反: VIOL.slice(0, 3), エラー: ERR.slice(0, 3), 窓: popups.errors.slice(0, 3) });
  } finally {
    if (br) { try { await br.cdp.send('Browser.close'); } catch { /* 閉じた */ } }
    if (br && br.child) {
      const exited = new Promise((r) => br.child.once('exit', r));
      try { br.child.kill(); } catch { /* もう無い */ }
      await Promise.race([exited, sleep(5000)]);
    }
    await sleep(500);
    await two.close().catch(() => {});
  }
}

async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'net-ai-browser-result.json'), JSON.stringify(R, null, 2));
  const opt = { workDir: ROOT, maxEntries: 8000 };
  for (let i = 0; i < 5; i++) {
    try { safeCleanTmp(TMP, opt); break; } catch { if (i === 4) console.log('掃除できませんでした: ' + TMP); else await sleep(2500); }
  }
  const items = Object.values(R.項目);
  const bad = items.filter((x) => !x.pass).length;
  if (R.診断_送り) console.log('診断_送り', JSON.stringify(R.診断_送り).slice(0, 600));
  console.log('橋の用意まで_ms', R.橋の用意まで_ms, '鍵の小窓まで_ms', R.鍵の小窓まで_ms);
  if (R.診断_鍵の窓) console.log('診断_鍵の窓', JSON.stringify(R.診断_鍵の窓).slice(0, 300));
  console.log('\n通った ' + (items.length - bad) + ' / 全部 ' + items.length + '(未 ' + Object.keys(R.未).length + ')');
  process.exit(code || (bad ? 1 : 0));
}
main().then(() => finish(0), (e) => { console.log('× 台本が止まった ' + String((e && e.stack) || e).slice(0, 600)); finish(1); });
