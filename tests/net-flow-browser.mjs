// ネット版の通しの台本(設計書_ネット版 N22)。本物の Chrome(頭なし)で、ネット用の ZIP の中身を「置き場のまね」(tests/net-okiba.mjs)で配って通す。
// 流れ(項目の番号 N22-1〜13 は、設計書 N22「出来た」の並びのまま):
//   起動(札が効いている時に開く)→ 1 テンプレートから作る → 2 字を直す → 3 撮影情報つきの絵を入れる → 4 開き直す(作業中の倉庫から同じ形)
//   → 5 HTML保存(ダウンロード)→ 11 2 つ目のタブの帯 → 13 確かめのページ → 6 新しい入れ物(別のプロファイル)で工房を開く
//   → 7 保存したファイルを開く → 8 同じ形(指紋)→ 9 書き出す(ZIP)→ 10 保存の HTML を file:// で開く → 12 止まる画面 4 つ
// 項目ごとに ○×。出来ない物は「未」と理由(○にしない)。待ちは、印(data- の属性・画面の状態)を待つ(ミスの記録 T2。時間は上限だけ)。
// 動かし方: node tests/net-flow-browser.mjs   (本物の Chrome・頭なし。この PC の中・127.0.0.1 だけ。外へ通信しない)
// 鍵の窓(設計書_使いながら直すAI 20 章)の形: 工房と鍵の窓を、127.0.0.1 の 2 つの番号で配る(tests/kagi-browser-lib.mjs の startTwo。置き場は「準備中」=repo '')。
// 工房の編集画面は鍵の窓の小窓(橋 /kagi/bridge.html)を読む。本番の名前(*.no-ko-do.pages.dev)・api.github.com・api.anthropic.com は、ブラウザの名前引きで行き先なしにする。
// 番号は全部 0(空き番号)。8830・8765・8770・4800・4801・4910・8807・8820 には触れない。
// 書き先: 出力/_tmp/net22-<pid>-<時刻>/(一時。NET22_KEEP=1 なら残す)・出力/_tmp/net-flow-browser-result.json・出力/点検/net/(撮った絵)
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch } from '../試し/cdp-lib.mjs';
import { startOkiba } from './net-okiba.mjs';
import { startTwo } from './kagi-browser-lib.mjs';
import { readSaveHtml } from '../public/core/save-data.mjs';
import { readZip } from '../public/core/zip.mjs';
import { NOTICES } from '../public/v4/words.mjs';
// 札の見分け(judgePolicy)は、作った物の写しの net/fuda-check.mjs を使う(その写しの gh-config.mjs の鍵の窓=この試験の 127.0.0.1 の番号で見る。鍵の窓 20 章)

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `net22-${process.pid}-${Date.now()}`);
const SHOT = path.join(ROOT, '出力', '点検', 'net');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {}, 未: {}, 接続: {} };
const ok = (name, pass, detail) => { R.項目[name] = { pass: !!pass, ...detail }; console.log(pass ? '○' : '×', name, JSON.stringify(detail).slice(0, 500)); };
const miss = (name, reason) => { R.未[name] = reason; console.log('未', name, reason); };
const BLOCKED = [8830, 4800, 4801, 4910, 8765, 8770, 8807, 8820];
// 外へ出ない: 本番の名前と GitHub・Anthropic を、ブラウザの名前引きで行き先なしにする(tests/kagi-browser.mjs と同じ)
const NO_OUT = ['--host-resolver-rules=MAP api.anthropic.com ~NOTFOUND, MAP api.github.com ~NOTFOUND, MAP *.no-ko-do.pages.dev ~NOTFOUND'];

// ---------- 見本の絵(撮影情報のにせ物つきの PNG) ----------
const GPS = [['tEXt', 'GPSLatitude\0fake 35.0'], ['tEXt', 'DateTime\0fake']];
function png(w, h, pixel, extra = []) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const [r, g, b] = pixel(x, y); const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; } }
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), ...extra.map(([t, d]) => chunk(t, Buffer.from(d))), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}
const PIC = png(160, 100, (x, y) => [(x * 255 / 160) % 256, (y * 255 / 100) % 256, 90], GPS);
const hasMeta = (buf) => { const s = Buffer.from(buf).toString('latin1'); return s.includes('GPSLatitude') || s.includes('DateTime'); };

// ---------- サイトの指紋(日時・番号・サイトの番号は外す。並びの順番に左右されない) ----------
const DROP = new Set(['id', '保存した日時', '保存の番号']);
const stable = (v) => (Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable(v[k])])) : v);
const fp = (site) => { const o = {}; for (const k of Object.keys(site)) if (!DROP.has(k)) o[k] = site[k]; return crypto.createHash('sha256').update(JSON.stringify(stable(o))).digest('hex').slice(0, 16); };

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => (BLOCKED.includes(p) ? freePort().then(resolve, reject) : resolve(p))); });
  });
}

// ---------- 接続の記録(ブラウザが出した接続を全部見る) ----------
const CONN = [];      // { url, method, phase }
const VIOL = [];      // 札の違反
let PHASE = '';
function watch(cdp) {
  cdp.handlers.push((m) => {
    const p = m.params || {};
    if (m.method === 'Network.requestWillBeSent') CONN.push({ url: p.request.url, method: p.request.method, phase: PHASE });
    else if (m.method === 'Network.webSocketCreated') CONN.push({ url: p.url, method: 'WS', phase: PHASE });
    else if (m.method === 'Log.entryAdded' && /Content Security Policy|Refused to/.test(String(p.entry.text))) VIOL.push(PHASE + ': ' + String(p.entry.text).slice(0, 160));
    else if (m.method === 'Target.attachedToTarget' && p.sessionId) {
      // 窓(iframe)の中の接続も見る
      for (const d of ['Network', 'Log', 'Runtime']) cdp.send(d + '.enable', {}, p.sessionId).catch(() => {});
    }
  });
}

// ---------- 画面 ----------
let KAGI_ORIGIN_NOW = ''; // この試験の鍵の窓の住所(main で決める)。窓の中に入る時、鍵の窓の橋の小窓を除くため
async function openWin(cdp, url, w, h, pre) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const kids = [];
  const errors = [];
  const h1 = (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Target.attachedToTarget') kids.push({ sessionId: p.sessionId, type: p.targetInfo.type });
    if (m.method === 'Runtime.exceptionThrown') errors.push('例外 ' + String(p.exceptionDetails.text).slice(0, 160));
    if (m.method === 'Log.entryAdded' && p.entry.level === 'error' && !String(p.entry.text).startsWith('Failed to load resource')) errors.push('ログ ' + String(p.entry.text).slice(0, 160));
    if (m.method === 'Network.responseReceived' && p.response.status >= 400 && !/favicon\.ico$/.test(p.response.url)) errors.push('読めない ' + p.response.status + ' ' + p.response.url.slice(-60));
  };
  cdp.handlers.push(h1);
  await S('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  for (const d of ['Page', 'Runtime', 'Log', 'Network']) await S(d + '.enable');
  await S('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setFocusEmulationEnabled', { enabled: true });
  if (pre) await S('Page.addScriptToEvaluateOnNewDocument', { source: pre });
  await S('Page.navigate', { url });
  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('評価の失敗: ' + String(r.exceptionDetails.text).slice(0, 160));
    return r.result.value;
  };
  const fev = async (expr) => {
    // 鍵の窓(20 章)の橋も、別の出どころの小窓(iframe)としてつながる。編集の窓(canvas)は、鍵の窓の住所でない小窓のうち最後の物
    const frames = kids.filter((x) => x.type === 'iframe');
    let k = null;
    for (let i = frames.length - 1; i >= 0 && !k; i--) {
      const x = frames[i];
      if (x.kagi === undefined) {
        const hr = await cdp.send('Runtime.evaluate', { expression: 'location.href', returnByValue: true }, x.sessionId).then((r) => String((r.result || {}).value || '')).catch(() => '');
        if (hr && hr !== 'about:blank') x.kagi = !!KAGI_ORIGIN_NOW && hr.startsWith(KAGI_ORIGIN_NOW + '/');
        else if (!hr) continue;
      }
      if (!x.kagi) k = x;
    }
    // ページの並び(小さな窓)が出来てから、編集の窓のほかにも canvas の小窓がある。編集の窓は、親の画面の 1 つ目の .canvas-frame(page-stack.js ④)。
    // その src の印(# のうしろ)と同じ住所の小窓を選ぶ(見つからない時だけ、前の決め=最後の物)
    const mark = await ev('(() => { const f = document.querySelector(".canvas-frame"); const s = f ? String(f.getAttribute("src") || "") : ""; const i = s.indexOf("#"); return i >= 0 ? s.slice(i) : ""; })()').catch(() => '');
    if (mark) {
      const hrefOf = (x) => cdp.send('Runtime.evaluate', { expression: 'location.href', returnByValue: true }, x.sessionId).then((r) => String((r.result || {}).value || '')).catch(() => '');
      let m = frames.find((x) => x.hr && x.hr.endsWith(mark));
      if (!m) { for (const x of frames) x.hr = await hrefOf(x); m = frames.find((x) => x.hr && x.hr.endsWith(mark)); }
      if (m) k = m;
    }
    if (!k) throw new Error('窓の中に入れません');
    const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, k.sessionId);
    if (r.exceptionDetails) throw new Error('窓の評価の失敗');
    return r.result.value;
  };
  // 待ちは状態(印)で見る。時間は上限だけ(ミスの記録 T2)
  const wait = async (expr, ms = 15000, inFrame = false) => {
    const t = Date.now();
    for (;;) {
      let v = null;
      try { v = inFrame ? await fev(expr) : await ev(expr); } catch { v = null; }
      if (v) return true;
      if (Date.now() - t > ms) return false;
      await sleep(40);
    }
  };
  const mouse = (type, x, y, o = {}) => S('Input.dispatchMouseEvent', { type, x, y, button: o.button || 'none', buttons: o.buttons || 0, clickCount: o.clickCount || 0 });
  const click = async (x, y) => { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 }); await mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: 1 }); };
  const dbl = async (x, y) => { await mouse('mouseMoved', x, y); for (let c = 1; c <= 2; c++) { await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: c }); await mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: c }); } };
  const outerRect = (sel) => ev(`var e = document.querySelector(${JSON.stringify(sel)}); if (!e) { null; } else { var r = e.getBoundingClientRect(); ({ x: r.left, y: r.top, w: r.width, h: r.height }); }`);
  // 押す前に、押す所が「出ている・大きさがあり・位置が落ち着いている(60ms おきに 3 回同じ)」を状態で待つ(出る前に押す・動いている所を押す、を防ぐ。N22-直4)。時間は上限だけ
  const pressEl = async (sel, ms = 15000) => {
    const t = Date.now();
    let last = '', same = 0, r = null;
    for (;;) {
      r = await outerRect(sel);
      const key = r && r.w > 0 && r.h > 0 ? [r.x, r.y, r.w, r.h].join(',') : '';
      if (key && key === last) same++; else { same = 0; last = key; }
      if (key && same >= 2) break;
      if (Date.now() - t > ms) throw new Error('画面に無い: ' + sel);
      await sleep(60);
    }
    await click(r.x + r.w / 2, r.y + r.h / 2);
  };
  const innerRect = async (cls) => {
    const inner = await fev(`var e = document.querySelector('.${cls}'); if (!e) { null; } else { var r = e.getBoundingClientRect(); ({ l: r.left, t: r.top, w: r.width, h: r.height }); }`);
    if (!inner) return null;
    const f = await ev('var f = document.querySelector(".canvas-frame"); var r = f.getBoundingClientRect(); ({ l: r.left, t: r.top, w: r.width, iw: f.offsetWidth });');
    const s = f.w / f.iw;
    return { x: f.l + inner.l * s, y: f.t + inner.t * s, w: inner.w * s, h: inner.h * s };
  };
  const key = async (k, code, vk) => { await S('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk }); await S('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }); };
  const shot = async (file) => { const r = await S('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
  const resize = (width, height) => S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const SITE = async () => JSON.parse(await ev('JSON.stringify(v4studio.site.read())'));
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(h1), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* 閉じた */ } };
  // カードに的(focus)を当てて Enter(はじめが自由・カードのクリックは置くモードになったため)
  const pressCard = async (sel) => { await ev('document.querySelector(' + JSON.stringify(sel) + ').focus()'); await S('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }); await S('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); };
  const frameList = async () => { const o = []; for (const x of kids) { const hr = await cdp.send('Runtime.evaluate', { expression: 'location.href + " | " + document.querySelectorAll("*").length', returnByValue: true }, x.sessionId).then((r) => String((r.result || {}).value || '')).catch((e) => 'x ' + e.message); o.push({ type: x.type, kagi: x.kagi, hr: hr.replace(/:\d+/, ':P') }); } return o; };
  return { S, ev, fev, wait, click, dbl, key, outerRect, pressEl, pressCard, innerRect, shot, resize, SITE, close, errors, frameList };
}

const START_UP = '!!document.getElementById("v4-start") && document.querySelectorAll("#v4-start [data-card]").length >= 1';
const EDITOR_UP = '!!document.querySelector(\'[data-v4="screen"]\') && !document.getElementById("v4-start") && !!(window.v4studio && window.v4studio.canvas && window.v4studio.canvas.測り())';
const SAVED = 'window.v4studio.saveState() === "saved"';
const STOP_UP = '!!document.querySelector("[data-np=stop]")';
const clsOf = (id) => (/^e[0-9]+$/.test(id) ? id : `e-${id}`);
function textNodes(site, pid) {
  const out = [];
  const page = site.ページ.find((p) => p.id === pid) || site.ページ[0];
  const walk = (n) => { if (n.種類 === 'text') out.push(n); (n.子 || []).forEach(walk); };
  walk(page.中身);
  return out;
}

// ダウンロードの置き場(ブラウザごと)。新しく出たファイルを、できあがる(.crdownload が消える)まで待つ
async function allowSaveFiles(cdp, dir) {
  fs.mkdirSync(dir, { recursive: true });
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir, eventsEnabled: true });
  if (process.env.NET22_DL_DEBUG === '1') cdp.handlers.push((m) => { if (/ownload/.test(m.method || '')) console.log('  [dl]', m.method, JSON.stringify(m.params).slice(0, 260)); }); // 診断用: ダウンロードの出来事を出す
}
async function waitDownload(dir, ext, before, ms = 20000) {
  const t = Date.now();
  for (;;) {
    const names = fs.readdirSync(dir);
    const done = names.find((n) => n.endsWith(ext) && !before.includes(n) && !names.includes(n + '.crdownload'));
    if (done) return path.join(dir, done);
    if (Date.now() - t > ms) return null;
    await sleep(60);
  }
}
const hostOf = (u) => { try { return new URL(u).host; } catch { return ''; } };

async function main() {
  // ===== 準備: ネット用に作る → 置き場のまねで配る =====
  // 工房(ORIGIN)と鍵の窓(KORIGIN)を、2 つの空き番号で配る(置き場は「準備中」=repo ''。本物の今の template と同じ)
  const two = await startTwo({ tmp: TMP, freePort, repo: '' });
  const { ORIGIN, KORIGIN } = two;
  KAGI_ORIGIN_NOW = KORIGIN;
  const P =Number(new URL(ORIGIN).port);
  const KP = Number(new URL(KORIGIN).port);
  const built = two.main;
  R.作った = { ファイル数: built.数, 指紋: built.指紋, 鍵の窓: KORIGIN };
  // startTwo は作った物の写しの net/gh-config.mjs を試験の値に書きかえる。確かめのページ(N22-13)が名簿の指紋で見るので、
  // その 1 ファイルの指紋だけ、写しの名簿(名簿.json)を書きかえた中身に合わせる(元のファイル・ほかの指紋は触らない)
  {
    const rosterFile = path.join(built.中身, '名簿.json');
    const roster = JSON.parse(fs.readFileSync(rosterFile, 'utf8'));
    const ent = roster.ファイル.find((f) => f.道 === 'net/gh-config.mjs');
    if (!ent) throw new Error('名簿に net/gh-config.mjs がありません');
    ent.指紋 = crypto.createHash('sha256').update(fs.readFileSync(path.join(built.中身, 'net', 'gh-config.mjs'))).digest('hex');
    fs.writeFileSync(rosterFile, JSON.stringify(roster, null, 2));
  }
  const { judgePolicy, kindForPath } = await import(pathToFileURL(path.join(built.中身, 'net', 'fuda-check.mjs')).href);
  // 診断用(通常は使わない): NET22_TRY_PATCH=1 のとき、作った中身の写しの v4/start.js の「同じ名前の宣言が 2 つ」(const panel と let panel)を、
  // 作った物の中だけで直して、そのあとの項目まで見る。本体(public/)は直さない。使ったら結果に「診断パッチ」と出る(合格にはならない)。
  if (process.env.NET22_TRY_PATCH === '1') {
    const sf = path.join(built.中身, 'v4', 'start.js');
    const lines = fs.readFileSync(sf, 'utf8').split('\n');
    for (const n of [165, 166, 167, 187, 188, 196, 201]) lines[n - 1] = lines[n - 1].replace(/\bpanel\b/g, 'bkPanel');
    fs.writeFileSync(sf, lines.join('\n'));
    R.診断パッチ = 'start.js の panel 重複を作った中身の中だけで直した';
    console.log('診断パッチを使っています(合格にはなりません)');
  }
  // 診断用(通常は使わない): NET22_SLOW_CLAIM=<ミリ秒> のとき、作った中身の写しの net/sagyou.mjs の「先のタブの返事を待つ長さ」(150ms)を伸ばして、
  // 作る画面の押す所(保存)が遅れて出る形にする(台本が「押す所が出る前に押す」弱さを持っていないかを見る)。本体(public/)は直さない。使ったら結果に「診断」と出る。
  if (/^[0-9]+$/.test(process.env.NET22_SLOW_CLAIM || '')) {
    const sf = path.join(built.中身, 'net', 'sagyou.mjs');
    const src = fs.readFileSync(sf, 'utf8');
    if (src.indexOf('claimWaitMs = 150') < 0) throw new Error('診断の差し替え先(claimWaitMs = 150)が見つかりません');
    fs.writeFileSync(sf, src.replace('claimWaitMs = 150', 'claimWaitMs = ' + process.env.NET22_SLOW_CLAIM));
    R.診断 = '名のりの待ちを ' + process.env.NET22_SLOW_CLAIM + 'ms にした(作った中身の中だけ)';
    console.log('診断: 名のりの待ち ' + process.env.NET22_SLOW_CLAIM + 'ms(合格にはなりません)');
  }
  let okiba = two.servers.main;
  let kagiOkiba = two.servers.kagi;
  let brA = null;
  let brB = null;
  let okiba2 = null;
  try {
    // ----- 起動の確かめ(Node から。札が本当に付いて配られているか) -----
    PHASE = '準備';
    const hv = await fetch(`${ORIGIN}/v4/`, { method: 'HEAD' });
    const hc = await fetch(`${ORIGIN}/canvas.html`, { method: 'HEAD' });
    const cspV4 = hv.headers.get('content-security-policy') || '';
    const pol = { 工房: judgePolicy(cspV4, kindForPath('/v4/')), 窓: judgePolicy(hc.headers.get('content-security-policy'), 'mado') };
    // 鍵の窓 20 章: 編集画面の札の frame-src は「自分と、この試験の鍵の窓」だけ。本番の名前(kagi.no-ko-do.pages.dev)は入っていない
    const frameSrc = ((cspV4.split(';').map((s) => s.trim()).find((s) => s.startsWith('frame-src ')) || '').split(/\s+/)).slice(1);
    pol.小窓 = { frameSrc, ok: frameSrc.length === 2 && frameSrc[0] === "'self'" && frameSrc[1] === KORIGIN && kindForPath('/v4/') === 'kobo-ai' };

    let cdpB = null;
    let flowDead = false;
    // =================== 入れ物 A(最初のプロファイル) ===================
    // Linux で文字の設定(ロケール)が無いと、Chrome は日本語の入ったダウンロードの置き場・ファイルの名前を使えず、
    // 「download」という名前でカレントに落とす(N22-5 が落ちた原因。2026-12-08 に確かめた)。UTF-8 の設定を子のブラウザに渡す
    if (process.platform === 'linux' && !/utf-?8/i.test(process.env.LC_ALL || process.env.LANG || '')) process.env.LC_ALL = 'C.UTF-8';
    brA = await launch(BROWSERS[0], path.join(TMP, 'profileA'), NO_OUT);
    R.ブラウザ = brA.version;
    const cdpA = brA.cdp;
    watch(cdpA);
    const dlA = path.join(TMP, 'dlA');
    await allowSaveFiles(cdpA, dlA);

    try {
    // ----- 起動: 札が効いている時に開く(はじめの画面が出る・止まる画面は出ない) -----
    PHASE = '起動';
    const top = await openWin(cdpA, ORIGIN + '/', 1280, 800, null);
    const up0 = await top.wait(START_UP, 20000);
    const stopShown0 = await top.ev(`!!document.querySelector("[data-np=stop]")`);
    const where0 = await top.ev('location.pathname + location.search');
    const hasOpenBtn = await top.wait('!!document.querySelector("[data-np=start] .np-file")', 8000);
    ok('N22-0 起動: 札が効いている置き場で開く(はじめの画面・止まる画面なし・ファイルを開くが出る・工房と窓の札が合格・編集画面の frame-src は自分と鍵の窓だけ)',
      up0 && !stopShown0 && where0 === '/v4/' && hasOpenBtn && pol.工房.ok && pol.窓.ok && pol.小窓.ok && top.errors.length === 0, { 道: where0, 止まる画面: stopShown0, 開くボタン: hasOpenBtn, 札: pol, エラー: top.errors.slice(0, 3) });
    await top.shot(path.join(SHOT, 'はじめの画面_1280.png'));
    await top.resize(1024, 768); await sleep(150); await top.shot(path.join(SHOT, 'はじめの画面_1024.png'));
    await top.resize(390, 800); await sleep(150); await top.shot(path.join(SHOT, 'はじめの画面_390.png'));
    await top.resize(1280, 800);

    // ----- 1 テンプレートから作る -----
    PHASE = '1 作る';
    if (!(await top.ev('!!document.querySelector("#v4-start [data-card=cafe]")'))) {
      ok('N22-1 テンプレート(cafe)から作る', false, { 理由: 'はじめの画面に cafe のカードが無い(はじめの画面が出ていない)', 画面の失敗の帯: await top.ev('(document.querySelector(".v4-fail-text") || {}).textContent || ""'), エラー: top.errors.slice(0, 3) });
      for (const n of ['N22-2', 'N22-3', 'N22-4', 'N22-5', 'N22-6', 'N22-7', 'N22-8', 'N22-9', 'N22-10', 'N22-11', 'N22-13']) miss(n, 'N22-1 が × で、サイトが作れないため、先へ進めない(止めた)');
      throw new Error('N22-1 が × のため、そのあとの流れは止めました');
    }
    await top.pressEl('#v4-start [data-card="cafe"]');
    const up1 = await top.wait(EDITOR_UP, 25000);
    const where1 = await top.ev('location.pathname + location.search');
    const siteId = where1.indexOf('site=') >= 0 ? where1.split('site=')[1] : null;
    const s1 = up1 ? await top.SITE() : null;
    const saveUp1 = up1 && await top.wait('!!document.querySelector("[data-np=save]") && !!document.querySelector(".canvas-frame")', 15000); // 保存の押す所は、名のり(先のタブの返事待ち)のあとに出る。状態で待つ
    ok('N22-1 テンプレート(cafe)から作る(?site=<番号>・ページ 3 つ・保存の押す所と窓が出る・エラー 0)',
      up1 && /^\/v4\/\?site=[a-z0-9]{12}$/.test(where1) && s1.ページ.length === 3 && saveUp1 && top.errors.length === 0,
      { 道: where1, ページ数: s1 && s1.ページ.length, エラー: top.errors.slice(0, 3) });
    await top.close();
    if (!up1) throw new Error('テンプレートが開けませんでした。以降は止めます');

    let w = await openWin(cdpA, `${ORIGIN}/v4/?site=${siteId}`, 1280, 800, null);
    await w.wait(EDITOR_UP, 25000);
    const pid = await w.ev('v4studio.page()');

    // ----- 16 鍵の窓の小窓(橋)が、この試験の鍵の窓から読まれ、工房の窓の保存に鍵の名前が無い(鍵の窓 20 章) -----
    PHASE = '16 鍵の窓の橋';
    const BRIDGE = KORIGIN + '/kagi/bridge.html';
    const bridgeUp = await w.wait(`[...document.querySelectorAll('iframe')].some((f) => f.getAttribute('src') === ${JSON.stringify(BRIDGE)})`, 15000);
    const bridgeLoaded = bridgeUp && await (async () => { const t = Date.now(); for (;;) { if (CONN.some((c) => c.url.split('#')[0] === BRIDGE)) return true; if (Date.now() - t > 10000) return false; await sleep(60); } })();
    const keyNames = await w.ev("JSON.stringify(Object.keys(localStorage).filter((k) => /nocode-koubou-(gh|ai)-key/.test(k)))").then(JSON.parse);
    ok('N22-16 鍵の窓の橋(小窓)が試験の鍵の窓(127.0.0.1 の 2 つ目の番号)から読まれる・工房の窓の保存に鍵が無い・エラー 0',
      bridgeUp && bridgeLoaded && keyNames.length === 0 && w.errors.length === 0, { 橋: BRIDGE, 小窓あり: bridgeUp, 読んだ: bridgeLoaded, 工房の鍵: keyNames, エラー: w.errors.slice(0, 3) });

    // ----- 2 字を直す -----
    PHASE = '2 字を直す';
    await w.wait('!!(v4studio.canvas && v4studio.canvas.測り() && v4studio.overlay.live())', 15000);
    await sleep(300); // 窓が落ち着く(PC 版の通しの台本と同じ)
    const sTxt = await w.SITE();
    let tid = null; let tr = null;
    // 窓に見えている字を選ぶ。見出し(h1)を先に、なければ最初に見える字(上の見本の帯は除く)
    const cands = textNodes(sTxt, pid).filter((t) => !String((t.中身 || {}).字 || '').startsWith('これは見本です'));
    cands.sort((a, b) => ((b.中身 || {}).見出しの段 === 'h1') - ((a.中身 || {}).見出しの段 === 'h1'));
    for (const t of cands) {
      const rr = await w.innerRect(clsOf(t.id));
      if (rr && rr.y >= 80 && rr.y + rr.h <= 780 && rr.h > 8) { tid = t.id; tr = rr; break; }
    }
    let edited = false; let opened = false;
    if (!tr) { R.診断_小窓 = await w.frameList(); R.診断_枠 = await w.ev(`[...document.querySelectorAll("iframe")].map((f) => f.className + " | " + (f.getAttribute("src") || "").slice(0, 60) + " | " + f.getBoundingClientRect().width + " | " + (f.parentElement ? f.parentElement.className : ""))`); R.診断_字の候補 = []; for (const t of cands.slice(0, 8)) R.診断_字の候補.push({ id: t.id, 字: String((t.中身 || {}).字 || '').slice(0, 12), 位置: await w.innerRect(clsOf(t.id)) }); }
    if (tr) {
      await w.dbl(tr.x + tr.w / 2, tr.y + tr.h / 2);
      opened = await w.wait('!!document.querySelector(".editing")', 8000, true);
      if (!opened) { R.診断_字の枠 = await w.ev(`(() => { var e = document.elementFromPoint(${tr.x + tr.w / 2}, ${tr.y + tr.h / 2}); return e ? e.tagName + '.' + e.className + ' ' + (e.getAttribute('data-ov') || '') : 'なし'; })()`); await w.shot(path.join(TMP, 'edit-fail.png')); R.診断_字一覧 = textNodes(sTxt, pid).slice(0, 8).map((t) => ({ id: t.id, 中身: JSON.stringify(t.中身).slice(0, 80) })); }
      if (opened) {
        await w.fev('var e = document.querySelector(".editing"); var r = document.createRange(); r.selectNodeContents(e); var s = getSelection(); s.removeAllRanges(); s.addRange(r); true;');
        await w.S('Input.insertText', { text: '新しい字です' });
        await w.key('Enter', 'Enter', 13);
        edited = await w.wait(`JSON.stringify(v4studio.site.read()).indexOf("新しい字です") >= 0`, 5000);
      }
    }
    ok('N22-2 字を直す(ダブルクリック→打つ→Enter で、サイトの字が変わる)', edited && w.errors.length === 0, { 字を直した: edited, 編集の枠が開いた: opened, 相手: tid, 位置: tr, エラー: w.errors.slice(0, 3) });

    // ----- 3 撮影情報つきの絵を入れる -----
    PHASE = '3 絵';
    await w.ev('document.querySelector("[data-rail=assets]").click()');
    const panelUp = await w.wait('!!document.querySelector(".v4-as-file") && !document.querySelector(".v4-as-add").disabled', 10000);
    const nBefore = (await w.SITE()).絵.length;
    await w.ev(`(() => { const bin = Uint8Array.from(atob(${JSON.stringify(PIC.toString('base64'))}), (c) => c.charCodeAt(0)); const dt = new DataTransfer(); dt.items.add(new File([bin], 'みせ.png', { type: 'image/png' })); const i = document.querySelector('.v4-as-file'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    const added = await w.wait(`window.v4studio.site.read()['絵'].length === ${nBefore + 1} && !document.querySelector('.v4-as-add').disabled`, 20000);
    const notes = await w.ev(`JSON.stringify([...document.querySelectorAll('.v4-as-notes .v4-as-line')].map((p) => p.textContent))`).then(JSON.parse);
    // 絵を、ページの中に使う(足す欄の「画像」を押す。使わない絵は、書き出しの ZIP に入らないため)
    const countImg = async () => JSON.stringify(await w.SITE()).split('"種類":"image"').length - 1;
    const imgBefore = await countImg();
    if (added) {
      await w.pressEl('[data-rail=add]');
      if (await w.wait('!!document.querySelector("[data-add=image]")', 8000)) await w.pressCard('[data-add=image]');
    }
    const used = added ? await w.wait(`JSON.stringify(window.v4studio.site.read()).split('"種類":"image"').length - 1 > ${imgBefore}`, 8000) : false;
    ok('N22-3 撮影情報つきの絵を入れる(1 枚増える・「撮影情報を外しました」の知らせが出る・ページに使える)',
      panelUp && added && used && notes.some((t) => /^撮影情報を外しました\([0-9]+ か所\)$/.test(t)) && w.errors.length === 0, { 前: nBefore, 増えた: added, ページに使った: used, 知らせ: notes, エラー: w.errors.slice(0, 3) });

    // ----- 4 開き直す(作業中の倉庫から同じ形) -----
    PHASE = '4 開き直す';
    const savedBefore = await w.wait(SAVED, 20000);
    const snap = await w.SITE();
    const fp4 = fp(snap);
    await w.close();
    w = await openWin(cdpA, `${ORIGIN}/v4/?site=${siteId}`, 1280, 800, null);
    const up4 = await w.wait(EDITOR_UP, 25000);
    const again = up4 ? await w.SITE() : null;
    ok('N22-4 開き直す(作業中の倉庫から、同じ形で戻る=サイトの指紋が同じ)', savedBefore && up4 && !!again && fp(again) === fp4 && w.errors.length === 0, { 保存済みだった: savedBefore, 前の指紋: fp4, 後の指紋: again && fp(again), エラー: w.errors.slice(0, 3) });
    await w.wait(SAVED, 10000);

    // ----- 5 HTML保存(ダウンロード) -----
    PHASE = '5 HTML保存';
    const before5 = fs.readdirSync(dlA);
    await w.pressEl('[data-np=save]');
    const resUp = await w.wait('(() => { const r = document.querySelector("[data-np=result]"); return !!r && !r.hidden && r.textContent.length > 0; })()', 20000);
    if (process.env.NET22_DL_DEBUG === '1') console.log('  [dl] 結果の名前:', JSON.stringify(await w.ev('(document.querySelector(".np-result-name") || {}).textContent')));
    const htmlA = await waitDownload(dlA, '.html', before5);
    const text5 = htmlA ? fs.readFileSync(htmlA, 'utf8') : '';
    const rd = htmlA ? readSaveHtml(text5) : { ok: false };
    const picsOk = rd.ok && Object.keys(rd.images).length >= 1 && Object.values(rd.images).every((b) => !hasMeta(b));
    const fpSaved = rd.ok ? fp(rd.site) : null;
    ok('N22-5 HTML保存(ファイルが出る・結果の行が出る・Node の芯で読める・指紋が画面と同じ・絵に撮影情報 0)',
      resUp && !!htmlA && rd.ok && fpSaved === fp(await w.SITE()) && picsOk && text5.indexOf('新しい字です') >= 0, { 結果の行: resUp, ファイル: htmlA && path.basename(htmlA), 読めた: rd.ok, 指紋: fpSaved, 絵: rd.ok ? Object.keys(rd.images).length : null, 絵に撮影情報なし: picsOk });
    await w.shot(path.join(SHOT, '保存直後の編集画面_1280.png'));
    await w.resize(1024, 768); await sleep(150); await w.shot(path.join(SHOT, '保存直後の編集画面_1024.png'));
    await w.resize(390, 800); await sleep(150); await w.shot(path.join(SHOT, '保存直後の編集画面_390.png'));
    await w.resize(1280, 800);

    // ----- 11 2 つ目のタブの帯(同じ入れ物で、もう 1 つ開く) -----
    PHASE = '11 2 つ目のタブ';
    const t2 = await openWin(cdpA, `${ORIGIN}/v4/?site=${siteId}`, 1280, 800, null);
    const bandUp = await t2.wait('!!document.querySelector(".np-banner")', 20000);
    const bandText = bandUp ? await t2.ev('document.querySelector(".np-banner").textContent') : '';
    const t2diag = bandUp ? null : await t2.ev('JSON.stringify({ editor: !!document.querySelector("[data-v4=screen]"), root: !!document.querySelector("[data-np=root]"), stop: !!document.querySelector("[data-np=stop]"), banners: document.querySelectorAll(".np-banners").length, loc: location.search })');
    ok('N22-11 2 つ目のタブに帯が出る(「ほかのタブでも開いています…」)', bandUp && bandText === NOTICES.npSecondTab && t2.errors.length === 0, { 帯の字: bandText, 様子: t2diag, エラー: t2.errors.slice(0, 3) });
    await t2.close();
    await w.close();

    // ----- 13 確かめのページが全部 ○ -----
    PHASE = '13 確かめのページ';
    const kk = await openWin(cdpA, ORIGIN + '/net/kakunin.html', 1280, 800, null);
    // 確かめ終わりは、まとめの行が「確かめています…」でなくなる事(このページには data- の印が無い)
    const kkDone = await kk.wait('(() => { const m = document.getElementById("matome"); return !!m && m.textContent.length > 0 && m.textContent.indexOf("確かめています") < 0; })()', 30000);
    const kkSum = kkDone ? await kk.ev('document.getElementById("matome").textContent') : '';
    const kkBad = kkDone ? await kk.ev('JSON.stringify([...document.querySelectorAll("#kekka li")].filter((li) => li.textContent[0] !== "○").map((li) => li.textContent))').then(JSON.parse) : [];
    const kkN = kkDone ? await kk.ev('document.querySelectorAll("#kekka li").length') : 0;
    ok('N22-13 確かめのページ(/net/kakunin.html)が全部 ○', kkDone && /^全部 ○/.test(kkSum) && kkBad.length === 0 && kkN >= 8 && kk.errors.filter((e) => !e.startsWith('読めない 404')).length === 0, { まとめ: kkSum, バツの行: kkBad, 項目数: kkN, エラー: kk.errors.slice(0, 3) });
    await kk.close();

    // A の入れ物を止める(プロセスの kill。同じ人の別のプロファイルを使うので、先に止める)
    await killBrowser(brA); brA = null;

    // =================== 入れ物 B(新しいプロファイル=新しい人の形) ===================
    PHASE = '6 新しい入れ物';
    brB = await launch(BROWSERS[0], path.join(TMP, 'profileB'), NO_OUT);
    cdpB = brB.cdp;
    watch(cdpB);
    const dlB = path.join(TMP, 'dlB');
    await allowSaveFiles(cdpB, dlB);

    // ----- 6 新しい入れ物で工房を開く -----
    const b = await openWin(cdpB, ORIGIN + '/v4/', 1280, 800, null);
    const up6 = await b.wait(START_UP, 20000);
    const noResume = await b.wait('!!document.querySelector("[data-np=start] .np-file")', 8000) && !(await b.ev('!!document.querySelector("[data-np=resume]")'));
    ok('N22-6 新しい入れ物(別のプロファイル)で工房を開く(はじめの画面・前の人の作りかけが出ない・ファイルを開くが出る)', up6 && noResume && b.errors.length === 0, { 開いた: up6, 作りかけなし: noResume, エラー: b.errors.slice(0, 3) });

    // ----- 7 保存したファイルを開く -----
    PHASE = '7 ファイルを開く';
    let up7 = false; let siteB = null;
    if (htmlA) {
      await b.S('DOM.enable');
      const obj = await b.S('Runtime.evaluate', { expression: 'document.querySelector("[data-np=start] .np-file")' });
      await b.S('DOM.setFileInputFiles', { files: [htmlA], objectId: obj.result.objectId });
      up7 = await b.wait(`location.search.indexOf("site=") >= 0 && ${EDITOR_UP}`, 30000);
      if (up7) siteB = await b.SITE();
    }
    ok('N22-7 保存したファイルを開く(?site=<新しい番号>の編集画面が出る・エラー 0)', up7 && !!siteB && b.errors.length === 0, { 開けた: up7, エラー: b.errors.slice(0, 3) });

    // ----- 8 同じ形 -----
    ok('N22-8 同じ形(サイトの指紋が、保存した時の物と同じ・字と絵が戻っている)', !!siteB && fp(siteB) === fpSaved && JSON.stringify(siteB).indexOf('新しい字です') >= 0 && siteB.絵.length === snap.絵.length,
      { 保存の指紋: fpSaved, 開いた指紋: siteB && fp(siteB), 絵: siteB && siteB.絵.length });

    // ----- 9 書き出す(ZIP) -----
    PHASE = '9 書き出す';
    let zipOk = false; let zdet = {};
    if (up7) {
      await b.wait(SAVED, 15000);
      await b.pressEl('#btn-export');
      const link = await b.wait('!!document.querySelector("#output-result a.out-zip")', 25000);
      const before9 = fs.readdirSync(dlB);
      if (link) await b.pressEl('#output-result a.out-zip');
      const zf = link ? await waitDownload(dlB, '.zip', before9) : null;
      if (zf) {
        const z = readZip(new Uint8Array(fs.readFileSync(zf)));
        const ents = z.ok ? (z.entries || z.files || z.エントリ || []) : [];
        const names = ents.map((e) => e.名前 || e.name);
        const imgs = ents.filter((e) => /\.(png|jpe?g|webp|gif)$/i.test(e.名前 || e.name || ''));
        const allText = ents.filter((e) => /\.html$/.test(e.名前 || e.name || '')).map((e) => Buffer.from(e.データ || e.data || []).toString('utf8')).join('\n');
        zipOk = z.ok && names.some((n) => n === 'index.html') && imgs.length >= 1 && imgs.every((e) => !hasMeta(e.データ || e.data)) && allText.indexOf('新しい字です') >= 0 && !/\.\.|^\/|\\/.test(names.join('\n'));
        zdet = { ファイル: path.basename(zf), 読めた: z.ok, 名前: names.slice(0, 12), 絵の数: imgs.length, 絵に撮影情報なし: imgs.every((e) => !hasMeta(e.データ || e.data)), 字: allText.indexOf('新しい字です') >= 0, 返事の形: z.ok ? Object.keys(z) : z.message };
      }
    }
    ok('N22-9 書き出す(ZIP が出る・index.html と絵が入る・絵に撮影情報 0・直した字が入る・道が安全)', zipOk && b.errors.length === 0, { ...zdet, エラー: b.errors.slice(0, 3) });
    miss('N22-9b ZIP の中身が PC 版の書き出しと同じ(1 バイトも)', 'PC 版のサーバーを同じサイトで動かして書き出す所を、この台本に入れていない。同じ中身になる事は tests/net-kuchi.test.mjs の約束の試験(PC の口とネット版の口に同じ台本を当てて、書き出しの中身が 1 バイトも違わない)で見ている');
    miss('N22-9c ブラウザの中の芯と Node の芯の出力が同じ(書き出しの指紋)', 'N22-5・N22-8 で、ブラウザの芯が書いた保存の HTML を Node の芯が読み、サイトの指紋が同じになる所までは見た。書き出しそのものを Node の芯でも作って比べる所は、まだ入れていない');
    await b.close();

    // ----- 10 保存の HTML を file:// で開いて見た目 -----
    PHASE = '10 file で開く';
    const f10 = await openWin(cdpB, 'file:///' + htmlA.split(path.sep).join('/'), 1280, 800, null);
    const shown = await f10.wait('document.body && document.body.innerText.indexOf("新しい字です") >= 0', 15000);
    const scripts = await f10.ev('JSON.stringify([...document.scripts].map((s) => s.type + "|" + (s.src ? "src" : "")))').then(JSON.parse);
    const onlyData = scripts.every((s) => s.startsWith('application/json|'));
    ok('N22-10 保存の HTML を file:// で開く(直した字が見える・実行する script 0・エラー 0)', shown && onlyData && f10.errors.length === 0, { 字が見える: shown, script: scripts, エラー: f10.errors.slice(0, 3) });
    await f10.shot(path.join(SHOT, '保存のHTML_file_1280.png'));
    await f10.close();

    } catch (e) {
      // 通しの流れが途中で止まった(本体の不具合か台本の不具合)。止まる画面と接続の確かめは、それでも続ける
      flowDead = true;
      R.流れの止まり = String((e && e.message) || e).slice(0, 200);
      console.log('× 通しの流れが途中で止まった: ' + R.流れの止まり);
      R.項目['N22-流れ 通しが最後まで進んだ'] = { pass: false, 止まった理由: R.流れの止まり, 止まった所: PHASE };
      if (brA) { await killBrowser(brA); brA = null; }
    }
    if (!brB) {
      brB = await launch(BROWSERS[0], path.join(TMP, 'profileB'), NO_OUT);
      cdpB = brB.cdp;
      watch(cdpB);
    }
    // ----- 12 止まる画面 4 つ -----
    PHASE = '12 出どころ';
    const SITE_Q = '/v4/?site=abcdefghijkl';
    const stopShot = async (win, name) => {
      await win.shot(path.join(SHOT, `止まる画面_${name}_1280.png`));
      await win.resize(1024, 768); await sleep(150); await win.shot(path.join(SHOT, `止まる画面_${name}_1024.png`));
      await win.resize(390, 800); await sleep(150); await win.shot(path.join(SHOT, `止まる画面_${name}_390.png`));
      await win.resize(1280, 800);
    };
    const stopInfo = (win) => win.ev('JSON.stringify({ reason: document.querySelector("[data-np=stop]").getAttribute("data-reason"), window: !!document.querySelector(".canvas-frame"), rootHidden: !!(document.getElementById("v4-root") && document.getElementById("v4-root").hidden), save: !!document.querySelector("[data-np=stop-save]"), text: document.querySelector("[data-np=stop]").innerText.slice(0, 120) })').then(JSON.parse);

    // 出どころ違い: 同じ置き場を、別の名前(localhost)で開く
    const o = await openWin(cdpB, `http://localhost:${P}${SITE_Q}`, 1280, 800, null);
    const oUp = await o.wait(STOP_UP, 20000);
    const oi = oUp ? await stopInfo(o) : {};
    ok('N22-12a 止まる画面: 出どころ違い(作る時と別の名前で開く)→ 理由「出どころ」・窓なし', oUp && oi.reason === '出どころ' && !oi.window && oi.rootHidden && o.errors.length === 0, { ...oi, エラー: o.errors.slice(0, 3) });
    if (oUp) await stopShot(o, '出どころ');
    await o.close();

    // 倉庫が開けない: IndexedDB を無くした窓
    PHASE = '12 倉庫';
    const sPre = 'Object.defineProperty(window, "indexedDB", { get: function () { return undefined; }, configurable: true });';
    const sg = await openWin(cdpB, ORIGIN + SITE_Q, 1280, 800, sPre);
    const sgUp = await sg.wait(STOP_UP, 20000);
    const sgi = sgUp ? await stopInfo(sg) : {};
    ok('N22-12b 止まる画面: 倉庫が開けない(IndexedDB を無くした窓)→ 理由「倉庫」・窓なし・「HTML保存」なし', sgUp && sgi.reason === '倉庫' && !sgi.window && sgi.rootHidden && !sgi.save, { ...sgi });
    if (sgUp) await stopShot(sg, '倉庫');
    await sg.close();

    // 札が効いていない・埋め込み: 札を空にした置き場(同じ番号で立て直す)
    PHASE = '12 札';
    await okiba.close();
    const noFuda = path.join(TMP, 'no-fuda');
    fs.cpSync(built.中身, noFuda, { recursive: true });
    fs.writeFileSync(path.join(noFuda, '_headers'), '');
    fs.writeFileSync(path.join(noFuda, 'wrap.html'), '<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>wrap</title></head><body><iframe id="in" src="' + SITE_Q + '" width="900" height="600"></iframe></body></html>');
    okiba2 = await startOkiba(noFuda, { port: P });
    okiba = null;
    const f = await openWin(cdpB, ORIGIN + SITE_Q, 1280, 800, null);
    const fUp = await f.wait(STOP_UP, 20000);
    const fi = fUp ? await stopInfo(f) : {};
    ok('N22-12c 止まる画面: 札が効いていない置き場 → 理由「札」・窓なし・作りかけがあれば「HTML保存」が出る', fUp && fi.reason === '札' && !fi.window && fi.rootHidden && (fi.save || flowDead), { ...fi, 作りかけなしで試した: flowDead });
    if (fUp) await stopShot(f, '札');
    await f.close();

    PHASE = '12 埋め込み';
    const em = await openWin(cdpB, ORIGIN + '/wrap.html', 1280, 800, null);
    const emUp = await em.wait('(() => { const f = document.getElementById("in"); const d = f && f.contentDocument; const r = d && d.getElementById("v4-root"); return !!r && r.hidden; })()', 20000);
    const emi = emUp ? await em.ev('(() => { const d = document.getElementById("in").contentDocument; return JSON.stringify({ stop: !!d.querySelector("[data-np=stop]"), window: !!d.querySelector(".canvas-frame"), save: !!d.querySelector("[data-np=stop-save]"), nothing: d.body.innerText.trim().length < 200 }); })()').then(JSON.parse) : {};
    ok('N22-12d 止まる画面: 埋め込み(別の頁の中に入れた)→ 窓なし・押す所なし・「HTML保存」なし', emUp && !emi.window && !emi.save, { ...emi });
    await em.shot(path.join(SHOT, '止まる画面_埋め込み_1280.png'));
    await em.close();
    await okiba2.close(); okiba2 = null;
    okiba = null;
    await kagiOkiba.close(); kagiOkiba = null;

    // ===== 通しの間の接続と札の違反(全部の窓・全部の入れ物) =====
    const probs = []; const kinds = {};
    for (const c of CONN) {
      let sch = ''; try { sch = new URL(c.url).protocol; } catch { sch = '?'; }
      kinds[sch] = (kinds[sch] || 0) + 1;
      if (sch === 'http:' || sch === 'https:' || sch === 'ws:' || sch === 'wss:') {
        const hostPort = hostOf(c.url);
        // 鍵の窓(20 章): 鍵の窓の番号へは、/kagi/ の下の読みこみ(橋の小窓と、その部品)だけを許す
        let kpath = ''; try { kpath = new URL(c.url).pathname; } catch { kpath = ''; }
        const own = hostPort === `127.0.0.1:${P}` || (hostPort === `localhost:${P}` && c.phase === '12 出どころ') || (hostPort === `127.0.0.1:${KP}` && /^\/(kagi|net)\//.test(kpath));
        if (!own || (c.method !== 'GET' && c.method !== 'HEAD')) probs.push(`${c.phase} ${c.method} ${c.url.slice(0, 80)}`);
      } else if (!['blob:', 'data:', 'about:', 'file:', 'chrome:', 'chrome-untrusted:', 'devtools:'].includes(sch)) probs.push(`${c.phase} 変な行き先 ${c.url.slice(0, 80)}`);
    }
    const fileOnlyIn10 = CONN.filter((c) => c.url.startsWith('file:')).every((c) => c.phase === '10 file で開く');
    R.接続 = { 数: CONN.length, 種類: kinds, 外れ: probs.slice(0, 10) };
    ok('N22-14 通しの間の接続が全部、試験の置き場(127.0.0.1 の自分の番号と、鍵の窓の番号の /kagi/・/net/)への GET・HEAD だけ(ほかの行き先 0・POST 0)', CONN.length > 50 && probs.length === 0 && fileOnlyIn10, { 接続の数: CONN.length, 種類: kinds, 外れ: probs.slice(0, 6) });
    ok('N22-15 札の違反 0(ブラウザの記録に「Content Security Policy」「Refused to」が 0)', VIOL.length === 0, { 違反: VIOL.slice(0, 5) });
  } finally {
    if (brA) await killBrowser(brA);
    if (brB) await killBrowser(brB);
    if (okiba) await okiba.close();
    if (okiba2) await okiba2.close();
    if (kagiOkiba) await kagiOkiba.close();
  }
}

// 自分が立ち上げたブラウザを、プロセスの .kill() で止める(Browser.close の命令は使わない)
async function killBrowser(br) {
  try { br.cdp.ws.close(); } catch { /* もう閉じた */ }
  const exited = new Promise((r) => br.child.once('exit', r));
  try { br.child.kill(); } catch { /* もう無い */ }
  await Promise.race([exited, sleep(5000)]);
  await sleep(500);
}

async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'net-flow-browser-result.json'), JSON.stringify(R, null, 2));
  if (process.env.NET22_KEEP !== '1') {
    const opt = { workDir: ROOT, maxEntries: 8000 };
    for (let i = 0; i < 5; i++) {
      try { safeCleanTmp(TMP, opt); break; } catch (e) { if (i === 4) console.log('掃除できませんでした(あとで片づけてください): ' + TMP); else await sleep(2500); }
    }
  } else console.log('残した: ' + TMP);
  const items = Object.values(R.項目);
  const bad = items.filter((x) => !x.pass).length;
  console.log('\n通った ' + (items.length - bad) + ' / 全部 ' + items.length + '(未 ' + Object.keys(R.未).length + ')');
  process.exit(code || (bad ? 1 : 0));
}
main().then(() => finish(0), (e) => { console.log('× 台本が止まった ' + String((e && e.stack) || e).slice(0, 600)); finish(1); });
