// AI チャット欄(ノーコードサイト工房_AIチャット 設計書 第 2 稿)の、本物の Chrome(頭なし)での通し。
// 本物の AI は呼ばない: api.anthropic.com への頼みは、DevTools の Fetch の口で止めて、にせの返事を返す。
// さらに念のため、このブラウザだけ api.anthropic.com の名前を「無い」に向ける(止め損ねても外へ出ない)。
// 鍵は にせ物(sk-ant-api99-test-…)。本物の鍵は使わない・読まない。
// 見る物: 鍵の窓(バグ①: 鍵の前の頼みを、鍵を入れた後に送る)・送る中身・案のカード・入れる/戻す(バグ②: 戻すとカードが元の状態に戻る)・
//   全部入れる(1 回の戻すで全部戻る)・401 で鍵の窓が出る・429 の知らせ・鍵が外へ出ない・札の違反 0・足すの欄の吹き出し。
// 動かし方: node tests/net-ai-browser.mjs   (この PC の中・127.0.0.1 だけ。番号は空き番号。8765・8770・4800・4801・4910・8807・8820・8830 に触れない)
// 書き先: 出力/_tmp/netai-<pid>-<時刻>/(一時)・出力/_tmp/net-ai-browser-result.json・出力/点検/net/(撮った絵)
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch } from '../試し/cdp-lib.mjs';
import { build } from '../ネット用に作る.mjs';
import { startOkiba } from './net-okiba.mjs';
import { NOTICES } from '../public/v4/words.mjs';
import { buildPageData } from '../public/net/ai-page-data.mjs';
import { ENDPOINT, MODEL } from '../public/net/ai-call.mjs';
import { KEY_STORE_NAME } from '../public/net/ai-key.mjs';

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
const SEEN = [];    // 止めた頼み { method, headers, body }
const CONN = [];    // ブラウザが出した接続 { url, method }
const VIOL = [];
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

async function openWin(cdp, url, ORIGIN) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const errors = [];
  const cors = [
    { name: 'access-control-allow-origin', value: ORIGIN },
    { name: 'access-control-allow-headers', value: 'x-api-key, anthropic-version, anthropic-dangerous-direct-browser-access, content-type' },
    { name: 'access-control-allow-methods', value: 'POST, OPTIONS' },
    { name: 'content-type', value: 'application/json' },
  ];
  cdp.handlers.push((m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Runtime.exceptionThrown') errors.push('例外 ' + String(p.exceptionDetails.text).slice(0, 160));
    else if (m.method === 'Network.requestWillBeSent') CONN.push({ url: p.request.url, method: p.request.method });
    else if (m.method === 'Log.entryAdded') {
      const t = String(p.entry.text);
      if (/Content Security Policy|Refused to/.test(t)) VIOL.push(t.slice(0, 160));
      else if (p.entry.level === 'error' && !t.startsWith('Failed to load resource')) errors.push('ログ ' + t.slice(0, 160));
    } else if (m.method === 'Fetch.requestPaused') {
      const rq = p.request;
      if (rq.method === 'OPTIONS') { S('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 204, responseHeaders: cors }).catch(() => {}); return; }
      SEEN.push({ method: rq.method, url: rq.url, headers: rq.headers, body: rq.postData || '' });
      const r = QUEUE.shift() || { status: 500, body: errBody('api_error') };
      S('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: r.status, responseHeaders: cors, body: Buffer.from(r.raw !== undefined ? r.raw : JSON.stringify(r.body)).toString('base64') }).catch(() => {});
    }
  });
  for (const d of ['Page', 'Runtime', 'Log', 'Network']) await S(d + '.enable');
  await S('Fetch.enable', { patterns: [{ urlPattern: 'https://api.anthropic.com/*', requestStage: 'Request' }] });
  await S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setFocusEmulationEnabled', { enabled: true });
  await S('Page.navigate', { url });
  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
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
  return { S, ev, wait, pressEl, typeInto, shot, mouse, rectOf, errors };
}

async function main() {
  const P = await freePort();
  const ORIGIN = `http://127.0.0.1:${P}`;
  const built = build({ origin: ORIGIN, outBase: path.join(TMP, 'build') });
  const okiba = await startOkiba(built.中身, { port: P });
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'), ['--host-resolver-rules=MAP api.anthropic.com ~NOTFOUND']);
    R.ブラウザ = br.version;
    const w = await openWin(br.cdp, ORIGIN + '/', ORIGIN);
    if (!(await w.wait(START_UP, 25000))) throw new Error('はじめの画面が出ません');
    await w.pressEl('#v4-start [data-card="cafe"]');
    if (!(await w.wait(EDITOR_UP, 25000))) throw new Error('作る画面が出ません');
    await sleep(300);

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
    const REQ = '見出しを目立たせて、文を読みやすくして';
    await w.typeInto('[data-ai=input]', REQ);
    await w.pressEl('[data-ai=send]');
    const keyShown = await w.wait('!document.querySelector("[data-ai=key]").hidden', 5000);
    ok('A10-1 鍵が無い時に送ると、鍵の窓が出る(まだ AI に送らない)', winOpen && keyShown && SEEN.length === 0, { 窓: winOpen, 鍵の窓: keyShown, 送った数: SEEN.length });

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

    await w.typeInto('[data-ai=key-input]', FAKE_KEY);
    await w.pressEl('[data-ai=key-use]');
    const cardsUp = await w.wait('document.querySelectorAll("[data-ai=card]").length === 2', 15000);
    if (!cardsUp) R.診断_送り = await w.ev('({ log: document.querySelector("[data-ai=log]").textContent.slice(-300), key: document.querySelector("[data-ai=key]").textContent.slice(0, 300), keyHidden: document.querySelector("[data-ai=key]").hidden, conn: localStorage.getItem("nocode-koubou-ai-key"), inp: document.querySelector("[data-ai=input]").value, win: document.querySelector("[data-ai=win]").hidden })');
    const sent = SEEN[0] || { headers: {}, body: '' };
    const hd = Object.fromEntries(Object.entries(sent.headers).map(([k, v]) => [k.toLowerCase(), v]));
    let bodyObj = null; try { bodyObj = JSON.parse(sent.body); } catch { bodyObj = null; }
    ok('A10-2 鍵を入れると、待っていた頼みがそのまま送られる(バグ①)', cardsUp && SEEN.length === 1 && sent.body.includes(JSON.stringify(REQ).slice(1, -1)), { 送った数: SEEN.length, カード: cardsUp });
    ok('A10-3 送り先・札・中身(住所は 1 つ・鍵は札だけ・モデル・認証の札)',
      sent.url === ENDPOINT && sent.method === 'POST' && hd['x-api-key'] === FAKE_KEY && hd['anthropic-dangerous-direct-browser-access'] === 'true' && hd['anthropic-version'] === '2023-06-01'
        && !!bodyObj && bodyObj.model === MODEL && !sent.body.includes(FAKE_KEY) && !('thinking' in bodyObj) && !('temperature' in bodyObj) && !('cookie' in hd),
      { url: sent.url, model: bodyObj && bodyObj.model, 札: Object.keys(hd).sort() });

    // ----- 2 入れる → 戻す(バグ②) -----
    const fsOf = (id) => `(() => { const s = v4studio.site.read(); let f = null; const walk = (a) => { for (const e of a || []) { if (e.id === ${JSON.stringify(id)}) f = e; walk(e['子']); } }; for (const p of s['ページ']) walk([p['中身']]); return f && f['見た目'] && f['見た目'].pc ? f['見た目'].pc : {}; })()`;
    await w.pressEl('[data-ai=card] [data-ai=apply]');
    let st1 = await w.ev('[...document.querySelectorAll("[data-ai=card]")].map((c) => c.dataset.state)');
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

    // ----- 4 401 → 鍵の窓 / 429 → 知らせ -----
    QUEUE.push({ status: 401, body: errBody('authentication_error') });
    await w.typeInto('[data-ai=input]', 'もう一度見て');
    await w.pressEl('[data-ai=send]');
    const reKey = await w.wait('!document.querySelector("[data-ai=key]").hidden', 8000);
    const logText401 = await w.ev('document.querySelector("[data-ai=log]").textContent');
    ok('A10-6 401 で鍵の窓がもう一度出る(知らせと番号つき)', reKey && SEEN.length === 2 && logText401.includes(NOTICES.aiAuth), { 鍵の窓: reKey, 送った数: SEEN.length });
    await w.pressEl('[data-ai=key-cancel]');
    await w.wait('document.querySelector("[data-ai=key]").hidden', 3000);

    QUEUE.push({ status: 429, body: errBody('rate_limit_error') });
    await w.typeInto('[data-ai=input]', 'もう一度見て');
    await w.pressEl('[data-ai=send]');
    const busy = await w.wait(`document.querySelector("[data-ai=log]").textContent.includes(${JSON.stringify(NOTICES.aiBusy)})`, 8000);
    ok('A10-7 429 は「混んでいる」の知らせ(やり直しを自分でしない)', busy && SEEN.length === 3, { 送った数: SEEN.length });

    // 形の崩れた返事でも、見込みの最大を数える(安全点検の所見 1)。maxCostOf の出力の分だけで 4000*100 = 400000
    const usedOf = () => w.ev('(() => { try { return JSON.parse(localStorage.getItem("nocode-koubou-ai-usage")).spent; } catch (e) { return 0; } })()');
    const used0 = await usedOf();
    QUEUE.push({ status: 200, raw: 'not json' });
    await w.typeInto('[data-ai=input]', 'もう一度見て');
    await w.pressEl('[data-ai=send]');
    await w.wait(`document.querySelector("[data-ai=log]").textContent.includes(${JSON.stringify(NOTICES.aiShape)})`, 8000);
    const used1 = await usedOf();
    ok('A10-7b 形の崩れた返事でも、使った額を多めに数える', SEEN.length === 4 && used1 - used0 >= 400000, { 前: used0, 後: used1 });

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
    if (await w.wait(`!${q('[data-ai=key]')}.hidden`, 1500)) { await w.typeInto('[data-ai=key-input]', FAKE_KEY); await w.pressEl('[data-ai=key-use]'); }
    const asked = await w.wait(`${q('[data-ai=v-log]')}.textContent.includes('どの欄で困りましたか')`, 8000);
    const MEMO = { title: '絵の入れ方が分からない', scene: '足すの欄で絵を置いた時', trouble: '写真を選ぶ所が見つからない', idea: '置いたらすぐ写真を選ぶ窓を出す', weight: 'high', weightNote: '先に進めない' };
    QUEUE.push({ status: 200, body: voiceBody('メモにしました。足すか決めてください', MEMO) });
    await w.typeInto('[data-ai=v-input]', '足すの欄です');
    await w.pressEl('[data-ai=v-send]');
    const memoUp = await w.wait(`!!${q('[data-ai=v-memo]')}`, 8000);
    const vb = SEEN.slice(nSent).map((s) => { try { return JSON.parse(s.body); } catch { return null; } });
    const pageWords = texts.map((t) => t.text || t['字'] || '').filter((s) => s.length >= 4);
    const leaked = SEEN.slice(nSent).some((s) => pageWords.some((pw) => s.body.includes(JSON.stringify(pw).slice(1, -1))));
    const second = vb[1] && JSON.parse(vb[1].messages[0].content);
    ok('V10-2 聞き返し 1 回 → メモのカード。送るのは話だけ(ページの字は無い・上限 1500)',
      asked && memoUp && vb.length === 2 && vb.every((b) => b && b.max_tokens === 1500 && b.model === MODEL) && !leaked && second && second.askedOnce === true && second.turns.length === 3 && second.context.width === 'pc' && !('site' in second) && !('items' in second),
      { 聞いた: asked, カード: memoUp, 送った: vb.length, 漏れ: leaked, 二つ目: second && { askedOnce: second.askedOnce, turns: second.turns.length, context: second.context } });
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

    // ----- 5 鍵が外へ出ない・札の違反 0 -----
    const stored = await w.ev(`localStorage.getItem(${JSON.stringify(KEY_STORE_NAME)})`);
    const siteNow = await w.ev('JSON.stringify(v4studio.site.read())');
    const shownKey = await w.ev(`document.body.innerText.includes(${JSON.stringify(FAKE_KEY)}) || [...document.querySelectorAll("input")].some((i) => i.value === ${JSON.stringify(FAKE_KEY)})`);
    const outside = CONN.filter((c) => !c.url.startsWith(ORIGIN) && !c.url.startsWith('data:') && !c.url.startsWith('blob:') && !(c.url === ENDPOINT && (c.method === 'POST' || c.method === 'OPTIONS')));
    const keyInUrl = CONN.filter((c) => c.url.includes(FAKE_KEY));
    ok('A10-8 鍵はこのブラウザの中だけ(サイトの中身・画面・URL に無い。ほかの行き先 0)', stored === FAKE_KEY && !siteNow.includes(FAKE_KEY) && !shownKey && outside.length === 0 && keyInUrl.length === 0,
      { 置いた: stored === FAKE_KEY, 外れ: outside.slice(0, 5).map((c) => c.method + ' ' + c.url.slice(0, 80)) });
    ok('A10-9 札の違反 0・画面のエラー 0', VIOL.length === 0 && w.errors.length === 0, { 違反: VIOL.slice(0, 3), エラー: w.errors.slice(0, 3) });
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
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'net-ai-browser-result.json'), JSON.stringify(R, null, 2));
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
