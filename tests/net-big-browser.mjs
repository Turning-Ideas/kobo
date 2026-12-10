// 大きい直し(設計書_使いながら直すAI 14 章・単位 U6')の、本物の Chrome(頭なし)での通し。
// 本物の AI・本物の GitHub・本物の試しの工房は呼ばない:
//   api.anthropic.com と api.github.com への頼みは DevTools の Fetch の口で止めて、にせの返事を返す(にせの GitHub はこの台本の中の覚え書き)。
//   さらに念のため、このブラウザだけ api.anthropic.com・api.github.com・*.no-ko-do.pages.dev の名前を「無い」に向ける。
//   置き場の設定(net/gh-config.mjs)は、試しの置き場の名前の物を、この台本が返す(作った工房のファイルは書きかえない)。
// 鍵は にせ物。本物の鍵は使わない・読まない。
// 見る物: 準備中の断り・紫のカード・GitHub の鍵の窓(断る文)・送る本文の確かめ・頼みの欄・段・落ちた理由・言い直す・試しを開く前は入れられない・
//   試しを開く(番号だけの URL)・全員に入れる(見た指紋+印)・入った・歴史から戻す・開き直すと作りかけが戻る・鍵が外へ出ない・札の違反 0・大きさ。
// 動かし方: node tests/net-big-browser.mjs   (この PC の中・127.0.0.1 だけ。番号は空き番号。8765・8770・4800・4801・4910・8807・8820・8830 に触れない)
// 書き先: 出力/_tmp/netbig-<pid>-<時刻>/(一時)・出力/_tmp/net-big-browser-result.json・出力/点検/net/(撮った絵)
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch } from '../試し/cdp-lib.mjs';
import { build } from '../ネット用に作る.mjs';
import { startOkiba } from './net-okiba.mjs';
import { NOTICES, NAMES } from '../public/v4/words.mjs';
import { MODEL } from '../public/net/ai-call.mjs';
import { KEY_STORE_NAME } from '../public/net/ai-key.mjs';
import { GH_KEY_STORE_NAME } from '../public/net/gh-key.mjs';
import { REQ_STORE_NAME } from '../public/net/ai-big-ui.js';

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
const MEMO = { title: 'ボタンが固く見える', scene: '上の帯のボタン', trouble: 'ボタンの角が四角くて固い感じがする', idea: 'ボタンの角を丸くして、やさしい色にする', weight: 'low', weightNote: '小さな望み', bigArea: 'look' };
const voiceBody = (message, memo) => ({
  id: 'msg_fake_v', type: 'message', role: 'assistant', model: MODEL,
  content: [{ type: 'text', text: JSON.stringify({ message, hasMemo: !!memo, memo }) }],
  stop_reason: 'end_turn', usage: { input_tokens: 600, output_tokens: 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
});

// ---------- にせの GitHub(覚えておくだけ) ----------
const GH = { issues: [], comments: new Map(), calls: [], next: 1, authBad: 0 };
const ghBot = (issue, body) => GH.comments.get(issue).push({ body, user: { login: BOT, type: 'Bot' } });
function ghAnswer(rq) {
  const u = new URL(rq.url);
  const body = rq.postData ? JSON.parse(rq.postData) : undefined;
  GH.calls.push({ method: rq.method, url: rq.url, body, auth: rq.headers.Authorization || rq.headers.authorization || '' });
  const auth = rq.headers.Authorization || rq.headers.authorization || '';
  if (auth !== `Bearer ${GH_KEY}`) { GH.authBad++; return [401, { message: 'Bad credentials' }]; }
  if (u.pathname === '/user') return [200, { login: 'designer', type: 'User' }];
  const base = `/repos/${REPO}`;
  if (!u.pathname.startsWith(base + '/')) return [404, { message: 'Not Found' }];
  const p = u.pathname.slice(base.length);
  if (p === '/issues' && rq.method === 'GET') {
    const st = u.searchParams.get('state') || 'open'; const lb = u.searchParams.get('labels'); const cr = u.searchParams.get('creator');
    return [200, GH.issues.filter((i) => i.state === st && (!lb || i.labels.includes(lb)) && (!cr || i.user.login === cr)).slice().reverse()];
  }
  if (p === '/issues' && rq.method === 'POST') {
    const it = { number: GH.next++, title: body.title, body: body.body, labels: [...body.labels], state: 'open', user: { login: 'designer', type: 'User' } };
    GH.issues.push(it); GH.comments.set(it.number, []);
    return [201, it];
  }
  let m = /^\/issues\/(\d+)\/comments$/.exec(p);
  if (m) {
    const list = GH.comments.get(Number(m[1]));
    if (!list) return [404, { message: 'Not Found' }];
    if (rq.method === 'POST') { const c = { body: body.body, user: { login: 'designer', type: 'User' } }; list.push(c); return [201, c]; }
    return [200, list];
  }
  m = /^\/issues\/(\d+)\/labels$/.exec(p);
  if (m && rq.method === 'POST') { const it = GH.issues.find((i) => i.number === Number(m[1])); if (!it) return [404, {}]; it.labels.push(...body.labels); return [200, it.labels.map((name) => ({ name }))]; }
  return [404, { message: 'Not Found' }];
}

const CONN = [];
const VIOL = [];
const AI_SEEN = [];
const AI_QUEUE = [];
const DIALOGS = [];
let serveTestConfig = false;

async function openWin(cdp, url, ORIGIN) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const errors = [];
  const cors = (allowHeaders, methods) => [
    { name: 'access-control-allow-origin', value: ORIGIN },
    { name: 'access-control-allow-headers', value: allowHeaders },
    { name: 'access-control-allow-methods', value: methods },
    { name: 'content-type', value: 'application/json' },
  ];
  const aiCors = cors('x-api-key, anthropic-version, anthropic-dangerous-direct-browser-access, content-type', 'POST, OPTIONS');
  const ghCors = cors('authorization, accept, x-github-api-version, content-type', 'GET, POST, OPTIONS');
  const fulfill = (requestId, code, headers, text) => S('Fetch.fulfillRequest', { requestId, responseCode: code, responseHeaders: headers, body: Buffer.from(text).toString('base64') }).catch(() => {});
  cdp.handlers.push((m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Page.javascriptDialogOpening') { DIALOGS.push(p.type + ' ' + String(p.message).slice(0, 80)); S('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); return; }
    if (m.method === 'Runtime.exceptionThrown') errors.push('例外 ' + String(p.exceptionDetails.text).slice(0, 160));
    else if (m.method === 'Network.requestWillBeSent') CONN.push({ url: p.request.url, method: p.request.method, headers: p.request.headers, body: p.request.postData || '' });
    else if (m.method === 'Log.entryAdded') {
      const t = String(p.entry.text);
      if (/Content Security Policy|Refused to/.test(t)) VIOL.push(t.slice(0, 160));
      else if (p.entry.level === 'error' && !t.startsWith('Failed to load resource')) errors.push('ログ ' + t.slice(0, 160));
    } else if (m.method === 'Fetch.requestPaused') {
      const rq = p.request;
      if (rq.url.startsWith(ORIGIN + '/net/gh-config.mjs')) {
        if (!serveTestConfig) { S('Fetch.continueRequest', { requestId: p.requestId }).catch(() => {}); return; }
        const js = `export const REPO = '${REPO}';\nexport const BOTS = Object.freeze(['${BOT}']);\nexport const TRIAL_HOST = 'no-ko-do.pages.dev';\n`;
        fulfill(p.requestId, 200, [{ name: 'content-type', value: 'text/javascript; charset=utf-8' }, { name: 'cache-control', value: 'no-store' }], js);
        return;
      }
      if (rq.url.startsWith('https://api.github.com/')) {
        if (rq.method === 'OPTIONS') { fulfill(p.requestId, 204, ghCors, ''); return; }
        const [code, data] = ghAnswer(rq);
        fulfill(p.requestId, code, ghCors, JSON.stringify(data));
        return;
      }
      if (rq.method === 'OPTIONS') { fulfill(p.requestId, 204, aiCors, ''); return; }
      AI_SEEN.push({ url: rq.url, body: rq.postData || '' });
      const r = AI_QUEUE.shift() || { status: 500, body: { type: 'error', error: { type: 'api_error', message: 'fake' } } };
      fulfill(p.requestId, r.status, aiCors, JSON.stringify(r.body));
    }
  });
  for (const d of ['Page', 'Runtime', 'Log', 'Network']) await S(d + '.enable');
  await S('Network.setCacheDisabled', { cacheDisabled: true });
  await S('Fetch.enable', { patterns: [
    { urlPattern: 'https://api.anthropic.com/*', requestStage: 'Request' },
    { urlPattern: 'https://api.github.com/*', requestStage: 'Request' },
    { urlPattern: ORIGIN + '/net/gh-config.mjs*', requestStage: 'Request' },
  ] });
  await S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setFocusEmulationEnabled', { enabled: true });
  await S('Page.navigate', { url });
  const ev = async (expr) => {
    // 開き直しの間などに答えが来ないことがあるので、20 秒で切る(台本が止まったままにならない)
    const r = await Promise.race([S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }), sleep(20000).then(() => { throw new Error('評価の答えが来ない: ' + expr.slice(0, 80)); })]);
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
  const rectOf = (sel) => ev(`var e = document.querySelector(${JSON.stringify(sel)}); if (!e) { null; } else { var r = e.getBoundingClientRect(); ({ x: r.left, y: r.top, w: r.width, h: r.height }); }`);
  const pressEl = async (sel, ms = 15000) => {
    const t = Date.now();
    let last = '', same = 0, r = null;
    for (;;) {
      r = await rectOf(sel);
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
  const reload = async () => { await S('Page.reload', { ignoreCache: true }); await sleep(500); };
  return { S, ev, wait, pressEl, typeInto, shot, errors, reload };
}

const q = (s) => `document.querySelector(${JSON.stringify(s)})`;
const txt = (s) => `((${q(s)} || {}).textContent || '')`;
const shown = (s) => `(() => { const e = ${q(s)}; if (!e) return false; const r = e.getBoundingClientRect(); return !e.closest('[hidden]') && r.width > 0 && r.height > 0; })()`;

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
  await w.pressEl('[data-ai=v-send]');
  return w.wait(shown('[data-ai=big-card]'), 8000);
}

async function main() {
  const P = await freePort();
  const ORIGIN = `http://127.0.0.1:${P}`;
  const built = build({ origin: ORIGIN, outBase: path.join(TMP, 'build') });
  const okiba = await startOkiba(built.中身, { port: P });
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'), ['--host-resolver-rules=MAP api.anthropic.com ~NOTFOUND, MAP api.github.com ~NOTFOUND, MAP *.no-ko-do.pages.dev ~NOTFOUND']);
    R.ブラウザ = br.version;
    const w = await openWin(br.cdp, ORIGIN + '/', ORIGIN);
    await toEditor(w);
    await w.ev(`localStorage.setItem(${JSON.stringify(KEY_STORE_NAME)}, ${JSON.stringify(AI_KEY)}); true`);

    // ----- B1 置き場の設定が空(本物の今の形): 紫のカードは出るが、頼まない -----
    await openVoice(w);
    const card0 = await askMemo(w);
    const what = await w.ev(txt('[data-ai=big-card] .ai-card-what'));
    await w.pressEl('[data-ai=big-ask]');
    await w.wait(`${txt('[data-ai=big-state]')} === ${JSON.stringify(NOTICES.bigNotReady)}`, 3000);
    const st0 = await w.ev(txt('[data-ai=big-state]'));
    ok('B1 置き場の設定が空なら、紫のカードは出るが「まだ準備中です」で頼まない(GitHub への頼み 0)', card0 && what === MEMO.title && st0 === NOTICES.bigNotReady && GH.calls.length === 0, { card0, what, st0, GH: GH.calls.length });
    const memoCard = await w.ev(shown('[data-ai=v-memo]'));
    ok('B1b 紫のカードはメモのカードの下に出る(メモの足すも今までどおり)', memoCard, {});

    // ----- 試しの置き場の設定で開き直す -----
    serveTestConfig = true;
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

    // ----- B3 GitHub の鍵の窓 -----
    await w.pressEl('[data-ai=big-ask]');
    const keyOpen = await w.wait(shown('[data-ai=big-key-input]'), 3000);
    await w.typeInto('[data-ai=big-key-input]', 'ghp_' + 'x'.repeat(36));
    await w.pressEl('[data-ai=big-key-ok]');
    await w.wait(`${txt('[data-ai=big-key-err]')} === ${JSON.stringify(NOTICES.ghClassic)}`, 3000);
    const err1 = await w.ev(txt('[data-ai=big-key-err]'));
    const callsBefore = GH.calls.length;
    await w.typeInto('[data-ai=big-key-input]', 'github_pat_' + 'W'.repeat(60));
    await w.pressEl('[data-ai=big-key-ok]');
    await w.wait(`${txt('[data-ai=big-key-err]')} === ${JSON.stringify(NOTICES.ghExpired)}`, 5000);
    const err2 = await w.ev(txt('[data-ai=big-key-err]'));
    const storedBad = await w.ev(`localStorage.getItem(${JSON.stringify(GH_KEY_STORE_NAME)})`);
    ok('B3 鍵の窓: 古い形は送らずに断る・GitHub に断られた鍵は残さない(断る文は words の字)', keyOpen && err1 === NOTICES.ghClassic && callsBefore === 0 && err2 === NOTICES.ghExpired && storedBad === null, { keyOpen, err1, err2, storedBad, callsBefore });
    // 工房の鍵(設計書 16-3): 形が違えば送らずに断る。正しければ中の GitHub の鍵で聞いてから 3 つに分けて入れる
    const calls2 = GH.calls.length;
    await w.typeInto('[data-ai=big-key-input]', `kobo1:Taro:${GH_KEY}:${AI_KEY}`);
    await w.pressEl('[data-ai=big-key-ok]');
    await w.wait(`${txt('[data-ai=big-key-err]')} === ${JSON.stringify(NOTICES.koboKeyShape)}`, 3000);
    const err3 = await w.ev(txt('[data-ai=big-key-err]'));
    ok('B3c 工房の鍵の形が違えば(呼び名が記号でない)送らずに断る', err3 === NOTICES.koboKeyShape && GH.calls.length === calls2, { err3 });
    await w.typeInto('[data-ai=big-key-input]', `kobo1:d1:${GH_KEY}:${AI_KEY}`);
    await w.pressEl('[data-ai=big-key-ok]');
    const bodyOpen = await w.wait(shown('[data-ai=big-body-text]'), 5000);
    const kept = await w.ev(`({ ai: localStorage.getItem(${JSON.stringify(KEY_STORE_NAME)}), name: localStorage.getItem('nocode-koubou-name'), kobo: Object.keys(localStorage).some((k) => String(localStorage.getItem(k)).startsWith('kobo1:')) })`);
    const stored = await w.ev(`localStorage.getItem(${JSON.stringify(GH_KEY_STORE_NAME)})`);
    ok('B3d 工房の鍵を貼ると、GitHub の鍵・Claude の鍵・呼び名に分けて入り、工房の鍵そのものは残らない', kept.ai === AI_KEY && kept.name === 'd1' && !kept.kobo, { name: kept.name, kobo: kept.kobo });
    ok('B3b 正しい鍵は GitHub に 1 回聞いてから、このブラウザだけに残す。続けて本文の確かめが出る', bodyOpen && stored === GH_KEY && GH.calls.some((c) => c.url.endsWith('/user')), { bodyOpen, 置いた: stored === GH_KEY });

    // ----- B4 本文の確かめ → 頼みの欄 -----
    const shownBody = await w.ev(txt('[data-ai=big-body-text]'));
    const inBody = [NAMES.bigQWhere, NAMES.bigQTrouble, NAMES.bigQWant, MEMO.trouble, MEMO.idea].every((s) => shownBody.includes(s));
    await w.shot(path.join(SHOT, '大きい直し_本文の確かめ_1280.png'));
    await w.pressEl('[data-ai=big-body-send]');
    const run1 = await w.wait(shown('[data-ai=big-run]'), 5000);
    const issue = GH.issues[0];
    ok('B4 [この字で頼む] で頼みの欄が 1 枚できる: 見せた本文+依頼者(記号)+@claude・印 kobo-big', run1 && !!issue && issue.labels.join() === 'kobo-big' && issue.body.endsWith('依頼者: d1\n\n@claude') && issue.body.startsWith(shownBody.split('\n\n').slice(1).join('\n\n')) && inBody,
      { run1, labels: issue && issue.labels, inBody });
    // 作っているページ(見本の喫茶)の字: 見本の site.json から 6 字以上の字を拾う
    const pageWords = [];
    (function walk(o) { if (typeof o === 'string') { if (o.length >= 6 && !/^[#./a-z0-9_:-]+$/i.test(o)) pageWords.push(o); } else if (o && typeof o === 'object') Object.values(o).forEach(walk); })(JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'templates', 'cafe', 'site.json'), 'utf8')));
    ok('B4b 頼みの本文に、作っているページの字が入らない', !!issue && pageWords.length >= 20 && pageWords.every((s) => !issue.body.includes(s)), { 見た字: pageWords.length });

    // ----- B5 開き直すと作りかけが戻る -----
    const saved = await w.ev(`localStorage.getItem(${JSON.stringify(REQ_STORE_NAME)})`);
    await w.reload();
    await toEditor(w);
    await openVoice(w);
    const resumed = await w.wait(shown('[data-ai=big-run]'), 5000);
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
    const note = await w.ev(txt('[data-ai=big-note]'));
    const stepsF = await w.ev(`[...document.querySelectorAll('[data-ai=big-step]')].map(e => e.dataset.mark).join(',')`);
    ok('B6b 落ちた時: 段は「確かめ」に ✗・理由を字のまま出す・言い直すが出る', note.includes('はみ出します') && stepsF === 'ok,ok,ng,' && (await w.ev(shown('[data-ai=big-again]'))), { note, stepsF });
    await w.shot(path.join(SHOT, '大きい直し_落ちた_1280.png'));
    await w.pressEl('[data-ai=big-again]');
    await w.typeInto('[data-ai=big-again-input]', '見出しを短くしてください');
    await w.pressEl('[data-ai=big-again-send]');
    await w.wait(`${txt('[data-ai=big-status]')} === ${JSON.stringify(NOTICES.bigSaidAgain)}`, 3000);
    const again = GH.comments.get(1).find((c) => c.user.login === 'designer' && c.body.startsWith('@claude '));
    ok('B6c 言い直す: 同じ頼みの欄に @claude で書き足す', !!again && again.body.includes('見出しを短く'), {});

    // ----- B7 通った → 試しを開く前は入れられない → 試しを開く → 全員に入れる -----
    ghBot(1, `<!-- kobo:state=passed pr=12 sha=${SHA1} -->`);
    await repoll(w);
    const mergeDisabled = await w.ev(`${q('[data-ai=big-merge]')}.disabled`);
    const before = GH.calls.length;
    const targetsBefore = (await br.cdp.send('Target.getTargets')).targetInfos.length;
    await w.pressEl('[data-ai=big-trial]');
    await sleep(800);
    const targets = (await br.cdp.send('Target.getTargets')).targetInfos;
    const trial = targets.find((t) => /pr-12\.no-ko-do\.pages\.dev/.test(t.url));
    ok('B7 通った時: 試しを開く前は [全員に入れる] を押せない。試しは番号だけで組んだ URL を新しいタブで開く', mergeDisabled && !!trial && targets.length > targetsBefore, { mergeDisabled, trial: trial && trial.url });
    await w.shot(path.join(SHOT, '大きい直し_通った_1280.png'));
    const btnsSeen = await w.ev(`(() => { const box = ${q('[data-ai=big-merge]')}.closest('.ai-log'); const lb = box.getBoundingClientRect().bottom; return ['big-trial', 'big-merge', 'big-again', 'big-stop'].every((n) => { const b = document.querySelector('[data-ai=' + n + ']'); return !b || b.hidden || b.getBoundingClientRect().bottom <= lb + 1; }); })()`);
    ok('B7b 通った時: カードの押す所が、窓の下で切れずに全部見える(画面点検 2026-12-10)', btnsSeen, {});
    const mergeOn = await w.ev(`!${q('[data-ai=big-merge]')}.disabled`);
    await w.pressEl('[data-ai=big-merge]');
    const askShown = await w.wait(shown('[data-ai=big-confirm-yes]'), 3000);
    const askText = await w.ev(txt('[data-ai=big-confirm-text]'));
    await w.pressEl('[data-ai=big-confirm-yes]');
    await w.wait(`${txt('[data-ai=big-status]')} === ${JSON.stringify(NOTICES.bigMergeAsked)}`, 3000);
    const seen = GH.comments.get(1).find((c) => c.body.includes(`kobo:seen sha=${SHA1}`));
    ok('B7b 全員に入れる: 確かめの問いのあと、見た版の指紋を書いてから印 kobo:merge を付ける(Merge は機械)', mergeOn && askShown && askText === NOTICES.bigMergeQ && !!seen && issue.labels.includes('kobo:merge') && GH.calls.length > before, { askText });

    // ----- B8 入った → 段が止まる -----
    ghBot(1, `<!-- kobo:state=merged pr=12 sha=${SHA1} ver=${VER} -->`);
    issue.state = 'closed';
    await repoll(w);
    const doneMsg = await w.ev(txt('[data-ai=big-status]'));
    const reqAfter = await w.ev(`localStorage.getItem(${JSON.stringify(REQ_STORE_NAME)})`);
    ok('B8 入った: 「全員の工房に入りました」・作りかけの覚えは消える・止めるボタンは消える', doneMsg === NOTICES.bigMerged && reqAfter === 'null' && (await w.ev(`${q('[data-ai=big-stop]')}.hidden`)), { doneMsg, reqAfter });

    // ----- B9 歴史から戻す(AI を呼ばない) -----
    const aiBefore = AI_SEEN.length;
    await w.pressEl('[data-ai=big-hist-open]');
    const row = await w.wait(shown('[data-ai=big-hist-row]'), 5000);
    const rowText = await w.ev(txt('[data-ai=big-hist-row]'));
    await w.shot(path.join(SHOT, '大きい直し_歴史_1280.png'));
    await w.pressEl('[data-ai=big-revert]');
    await w.wait(shown('[data-ai=big-confirm-yes]'), 3000);
    const rq = await w.ev(txt('[data-ai=big-confirm-text]'));
    await w.pressEl('[data-ai=big-confirm-yes]');
    for (let i = 0; i < 50 && !GH.issues.some((x) => x.labels.includes('kobo:revert')); i++) await sleep(100);
    const rev = GH.issues.find((i) => i.labels.includes('kobo:revert'));
    const histMsg = await w.ev(txt('[data-ai=big-hist]'));
    ok('B9 歴史: 入った版が出る・[前の版に戻す] は問いのあと、版の名前と印 kobo:revert の頼みを作る(@claude なし・AI を呼ばない)',
      row && rowText.includes('2026年12月10日 15:00') && !rowText.includes('kobo-ban') && rq === NOTICES.bigRevertQ && !!rev && rev.body.includes(`kobo:revert-to=${VER}`) && !rev.body.includes('@claude') && AI_SEEN.length === aiBefore, { rowText: rowText.slice(0, 80), rq, rev: rev && rev.body, aiDiff: AI_SEEN.length - aiBefore, histMsg: histMsg.slice(-60) });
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
    await w.wait(shown('[data-ai=big-hist-row]'), 5000);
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
    const gh = CONN.filter((c) => c.url.startsWith('https://api.github.com/'));
    const outside = CONN.filter((c) => !c.url.startsWith(ORIGIN) && !c.url.startsWith('https://api.github.com/') && !c.url.startsWith('https://api.anthropic.com/') && !/^(data|blob|about|chrome):/.test(c.url) && !/pr-12\.no-ko-do\.pages\.dev/.test(c.url));
    const keyInUrl = CONN.filter((c) => c.url.includes(GH_KEY) || c.url.includes(AI_KEY));
    const ghKeyToOthers = CONN.filter((c) => !c.url.startsWith('https://api.github.com/') && JSON.stringify(c.headers || {}).includes(GH_KEY));
    const ghKeyInBody = GH.calls.filter((c) => JSON.stringify(c.body || {}).includes(GH_KEY));
    const shownKey = await w.ev(`document.body.innerText.includes(${JSON.stringify(GH_KEY)})`);
    ok('B11 GitHub の鍵は GitHub の Authorization にだけ(URL・本文・ほかの行き先・画面に無い)・ほかの行き先 0', gh.length > 0 && outside.length === 0 && keyInUrl.length === 0 && ghKeyToOthers.length === 0 && ghKeyInBody.length === 0 && !shownKey && GH.authBad === 1,
      { 外れ: outside.slice(0, 5).map((c) => c.method + ' ' + c.url.slice(0, 80)), authBad: GH.authBad });
    ok('B12 札の違反 0・画面のエラー 0', VIOL.length === 0 && w.errors.length === 0, { 違反: VIOL.slice(0, 3), エラー: w.errors.slice(0, 3) });
  } finally {
    if (br) {
      try { br.cdp.ws.close(); } catch { /* 閉じた */ }
      const exited = new Promise((r) => br.child.once('exit', r));
      try { br.child.kill(); } catch { /* もう無い */ }
      await Promise.race([exited, sleep(5000)]);
      await sleep(500);
    }
    await okiba.close();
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
