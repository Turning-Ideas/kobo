// W7 が通す「並びの中で動かす」の台本(設計書 第 4 版 7-3 の W7-1・W7-2。単位 W7)。本物のマウスで動かす。
// 動かし方: node tests/v4-move-flow-browser.mjs
// この PC の中(127.0.0.1)だけ・空き番号(0 番)・外へは通信しない。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 待ちは「状態」で待つ(決まった時間だけ待たない。マウスの間の短い間と、端のスクロールを 1 秒見る所は別)。
// 書き先: 出力/_tmp/v4mf-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-move-flow/(画面撮り)・出力/_tmp/v4-move-flow-browser-result.json
// 台本の自己確かめ: 環境変数 V4_TEST_PUBLIC で、見る public/ を 出力/_tmp/ の下の物に変えられる(わざと壊した写しで、台本が落ちるかを見るため)。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', 'v4mf-' + process.pid);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-move-flow');
const PUB_SRC = process.env.V4_TEST_PUBLIC && path.resolve(process.env.V4_TEST_PUBLIC).startsWith(path.join(ROOT, '出力', '_tmp') + path.sep) ? path.resolve(process.env.V4_TEST_PUBLIC) : path.join(ROOT, 'public');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {} };
const ok = (name, pass, detail) => { R.項目[name] = Object.assign({ pass: !!pass }, detail); console.log(pass ? '○' : '×', name, JSON.stringify(detail).slice(0, 600)); };

// ---------- ページを開く ----------
async function openPage(cdp, url, w, h) {
  const t = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const a = await cdp.send('Target.attachToTarget', { targetId: t.targetId, flatten: true });
  const sessionId = a.sessionId;
  const S = (m, p) => cdp.send(m, p, sessionId);
  const errors = [];
  const hnd = (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Runtime.exceptionThrown') errors.push('例外 ' + ((p.exceptionDetails.exception || {}).description || p.exceptionDetails.text || '').slice(0, 140));
    else if (m.method === 'Log.entryAdded' && p.entry.level === 'error' && !(p.entry.text || '').startsWith('Failed to load resource')) errors.push('ログ ' + (p.entry.text || '').slice(0, 140));
  };
  cdp.handlers.push(hnd);
  for (const d of ['Page', 'Runtime', 'Log']) await S(d + '.enable');
  await S('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setFocusEmulationEnabled', { enabled: true });
  await S('Page.navigate', { url });
  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + ((r.exceptionDetails.exception || {}).description || '').slice(0, 120));
    return r.result.value;
  };
  const waitFor = async (expr, ms = 8000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      try { if (await ev(expr)) return true; } catch (e) { /* まだ */ }
      await sleep(100);
    }
    return false;
  };
  const shot = async (file) => { const r = await S('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(hnd), 1); try { await cdp.send('Target.closeTarget', { targetId: t.targetId }); } catch (e) { /* 閉じた */ } };
  return { ev, waitFor, shot, close, errors, S };
}
const inPage = (fn, ...args) => '(' + fn.toString() + ').apply(null,' + JSON.stringify(args) + ')';
const call = async (pg, fn, ...args) => JSON.parse(await pg.ev('JSON.stringify(' + inPage(fn, ...args) + ')'));

// ---------- 画面の中で動かす小さな関数 ----------
const Q_SITE = () => JSON.parse(JSON.stringify(window.v4studio.site.read()));
const classOf = (id) => (/^e[0-9]+$/.test(id) ? id : 'e-' + id);
// 窓の測りが、いまのサイトの全部の物を含んでいる(描き直しが済んだ)
const Q_SETTLED = () => {
  const s = window.v4studio, m = s.canvas['測り']();
  if (!m) return false;
  const have = new Set(m.items.map((i) => i[0]));
  let all = true;
  const walk = (el) => { const c = /^e[0-9]+$/.test(el.id) ? el.id : 'e-' + el.id; if (!have.has(c)) all = false; for (const k of el['子'] || []) walk(k); };
  for (const p of s.site.read()['ページ']) if (p.id === s.page()) walk(p['中身']);
  return all;
};
// 窓の中の点(物の四角の中の割合)→ 画面の点
const Q_POINT = (id, fx, fy) => {
  const m = window.v4studio.canvas['測り']();
  const cls = /^e[0-9]+$/.test(id) ? id : 'e-' + id;
  const it = m.items.find((i) => i[0] === cls);
  const f = document.querySelector('.canvas-frame'), fr = f.getBoundingClientRect(), s = fr.width / f.offsetWidth;
  const px = it[1] + it[3] * fx, py = it[2] + it[4] * fy;
  return { x: fr.left + px * s, y: fr.top + py * s, px, py, rect: it.slice(1) };
};
const Q_FROM_PAGE = (px, py) => {
  const f = document.querySelector('.canvas-frame'), fr = f.getBoundingClientRect(), s = fr.width / f.offsetWidth;
  return { x: fr.left + px * s, y: fr.top + py * s };
};
const Q_RECT = (id) => {
  const m = window.v4studio.canvas['測り']();
  const cls = /^e[0-9]+$/.test(id) ? id : 'e-' + id;
  const it = m && m.items.find((i) => i[0] === cls);
  return it ? it.slice(1) : null;
};

// ---------- 見本のサイト ----------
//  e1(ページの箱)─ e2(箱・色つき・余白 60)─ e3(字)・e4(字)
//                 ├ e5(字)
//                 ├ e6(空の箱・高さ 100)
//                 └ e7(空の箱・高さ 2000。ページを縦に長くして、端でスクロールできるように)
function makeSite(app) {
  const made = app.store.createSite('並びの試験');
  const file = path.join(app.store.siteDir(made.site.id), 'site.json');
  const site = JSON.parse(fs.readFileSync(file, 'utf8'));
  site.ページ[0].中身.子 = [
    { id: 'e2', 種類: 'box', 中身: {}, 見た目: { pc: { 背景: '#dce6fb', 内余白: [60, 60, 60, 60] } }, 子: [
      { id: 'e3', 種類: 'text', 中身: { 字: '一つめの字', 見出しの段: 'p' } },
      { id: 'e4', 種類: 'text', 中身: { 字: '二つめの字', 見出しの段: 'p' } },
    ] },
    { id: 'e5', 種類: 'text', 中身: { 字: '動かす字', 見出しの段: 'p' } },
    { id: 'e6', 種類: 'box', 中身: {}, 見た目: { pc: { 背景: '#fde8d8', 高さ: 100 } }, 子: [] },
    { id: 'e7', 種類: 'box', 中身: {}, 見た目: { pc: { 背景: '#eef3e2', 高さ: 2000 } }, 子: [] },
  ];
  fs.writeFileSync(file, JSON.stringify(site));
  return made.site.id;
}
const sig = (el) => el.id + (el['子'] && el['子'].length ? '(' + el['子'].map(sig).join(',') + ')' : '');
const rootOf = (site) => site['ページ'][0]['中身'];
const BASE_SIG = 'e1(e2(e3,e4),e5,e6,e7)';

// ---------- マウス(動かす間も左ボタンを押した形で送る) ----------
const mouse = (pg, type, x, y, mods = 0, extra = {}) => pg.S('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !extra.held ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: type === 'mouseMoved' ? 0 : 1, modifiers: mods });

// 窓の測りと窓の置き場所が落ち着くまで待つ(選ぶと右の欄が開いて縮めが変わる。落ち着いてから測る=ミスの記録 V4-W6)
async function settle(pg) {
  await pg.waitFor('!!(v4studio.canvas.測り() && v4studio.overlay.live())');
  let last = '', same = 0;
  for (let i = 0; i < 100 && same < 4; i++) {
    const m = await pg.ev('(() => { const m = v4studio.canvas.測り(); const f = document.querySelector(".canvas-frame").getBoundingClientRect(); return m ? [m.rev, m.seq, f.left, f.top, f.width, f.height, v4studio.width().zoom].join(":") : ""; })()');
    if (m === last && m !== '') same++; else { same = 0; last = m; }
    await sleep(60);
  }
}
async function prime(pg) {
  await settle(pg);
  await pg.ev('v4studio.select("e5")');
  await sleep(100);
  await settle(pg);
  await pg.ev('v4studio.select(null)');
  await settle(pg);
}
const Q_GUIDES = () => document.querySelectorAll('.ov-guides > *').length;
const Q_GHOST = () => document.querySelectorAll('.v4-mf-ghost').length;
const Q_STAGE = () => { const r = window.v4studio.el.stage.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, scrollTop: window.v4studio.el.stage.scrollTop, scrollMax: window.v4studio.el.stage.scrollHeight - window.v4studio.el.stage.clientHeight }; };
// 入る線が、動かしてから出るまでの時間(ページの中で測る。動かし始めと、線の部品が増えた時)
const Q_WATCH = () => {
  window.__mf = { t0: null, t1: null };
  const g = document.querySelector('.ov-guides');
  if (window.__mfObs) window.__mfObs.disconnect();
  window.__mfObs = new MutationObserver(() => { if (window.__mf.t1 === null && g.children.length > 0) window.__mf.t1 = performance.now(); });
  window.__mfObs.observe(g, { childList: true });
  if (!window.__mfOn) { window.__mfOn = true; window.addEventListener('pointerdown', () => { window.__mf.t0 = null; window.__mf.t1 = null; }, true); window.addEventListener('pointermove', () => { if (window.__mf.t0 === null) window.__mf.t0 = performance.now(); }, true); }
  return true;
};
const Q_WATCH_READ = () => ({ ...window.__mf });

// 物を押す(押した所の物が選ばれ、右の欄が開いて縮めが変わる → 落ち着くのを待つ)。戻り: 押した画面の点
async function grab(pg, id, fx, fy, mods = 0) {
  const p = await call(pg, Q_POINT, id, fx, fy);
  await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
  await mouse(pg, 'mousePressed', p.x, p.y, mods);
  await settle(pg);
  return { x: p.x, y: p.y };
}
// いまの点 from から to まで、動かす間も左ボタンを押して動かす
async function glide(pg, from, to, { steps = 6, mods = 0 } = {}) {
  for (let i = 1; i <= steps; i++) {
    await mouse(pg, 'mouseMoved', from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps, mods, { held: true });
    await sleep(15);
  }
  return to;
}
const release = (pg, at, mods = 0) => mouse(pg, 'mouseReleased', at.x, at.y, mods);
const pressEsc = async (pg) => {
  await pg.S('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await pg.S('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
};
async function undoOnce(pg) {
  await pg.ev('document.getElementById("btn-undo").click()');
  await pg.waitFor(inPage(Q_SETTLED), 8000);
}
const readSite = (pg) => call(pg, Q_SITE);

// 目的の点(物の中の割合)まで、押した所から引いて離す。戻り: 離す前の入る線・離した後の形
async function moveCase(pg, id, from, to, expectSig, { grabAt = [0.5, 0.5] } = {}) {
  await pg.ev(inPage(Q_WATCH));
  const a = await grab(pg, id, grabAt[0], grabAt[1]);
  const dest = await call(pg, Q_POINT, to.id, to.fx, to.fy);
  const first = { x: a.x + 20, y: a.y + 20 }; // あそびを超える最初の動き
  await mouse(pg, 'mouseMoved', first.x, first.y, 0, { held: true });
  await glide(pg, first, { x: dest.x, y: dest.y });
  await sleep(40);
  const guides = await pg.ev(inPage(Q_GUIDES));
  const ghost = await pg.ev(inPage(Q_GHOST));
  const w = await pg.ev(inPage(Q_WATCH_READ));
  await release(pg, dest);
  await pg.waitFor('window.v4studio.canUndo()', 3000);
  await pg.waitFor(inPage(Q_SETTLED), 8000);
  const s = await readSite(pg);
  const got = sig(rootOf(s));
  const selected = await pg.ev('window.v4studio.selected()');
  const guidesAfter = await pg.ev(inPage(Q_GUIDES));
  const ghostAfter = await pg.ev(inPage(Q_GHOST));
  await undoOnce(pg);
  const back = sig(rootOf(await readSite(pg)));
  const canUndo = await pg.ev('window.v4studio.canUndo()');
  return { 期待: expectSig, 形: got, 入る線の部品: guides, 写し: ghost, 線が出るまで_ms: w.t1 !== null && w.t0 !== null ? Math.round((w.t1 - w.t0) * 10) / 10 : null, 選び: selected, 離した後の線: guidesAfter, 離した後の写し: ghostAfter, 戻す1回で元: back === BASE_SIG && !canUndo,
    合う: got === expectSig && guides >= 1 && ghost === 1 && w.t1 !== null && w.t1 - w.t0 <= 50 && selected === id && guidesAfter === 0 && ghostAfter === 0 && back === BASE_SIG && !canUndo };
}

// ---------- 本物の喫茶店のテンプレート(public/templates/cafe/site.json)で、狙った所に入るか(直し=第 4 版 ミスの記録 V4-W7b) ----------
// 見本のサイトは単純(縦に並んだ字と箱)。本物は、横並びのカード・余白の大きい帯・入れ子の深い箱がある。窓の高さ 2400 で、ページ全部を見えるようにする。
function makeCafe(app) {
  const made = app.store.createSite('喫茶店の並び');
  const file = path.join(app.store.siteDir(made.site.id), 'site.json');
  const site = JSON.parse(fs.readFileSync(file, 'utf8'));
  const tpl = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'templates', 'cafe', 'site.json'), 'utf8'));
  for (const k of ['幅', '境目', 'ページ', '絵']) if (tpl[k] !== undefined) site[k] = tpl[k];
  fs.writeFileSync(file, JSON.stringify(site));
  return made.site.id;
}
// 物の今の場所(親の id と、親の中の番号)
const whereOf = (site, id) => {
  let r = null;
  const walk = (el, parent, i) => { if (el.id === id) r = (parent ? parent.id : '-') + '#' + i; (el['子'] || []).forEach((k, j) => walk(k, el, j)); };
  walk(rootOf(site), null, 0);
  return r;
};
// opt.via = 先にこの物を選び、Alt を押して押す(上の物へ 1 段上がる=中の物が全部をおおっているカードを、つかむやり方)
async function cafeCase(pg, id, to, expect, opt = {}) {
  const grabAt = opt.grabAt || [0.5, 0.5];
  const before = whereOf(await readSite(pg), id);
  if (opt.via) { await pg.ev('v4studio.select("' + opt.via + '")'); await settle(pg); }
  const a = await grab(pg, id, grabAt[0], grabAt[1], opt.via ? 1 : 0);
  const grabbed = await pg.ev('window.v4studio.selected()');
  const dest = await call(pg, Q_POINT, to.id, to.fx, to.fy);
  const first = { x: a.x + 20, y: a.y + 20 };
  await mouse(pg, 'mouseMoved', first.x, first.y, 0, { held: true });
  await glide(pg, first, { x: dest.x, y: dest.y }, { steps: 10 });
  await sleep(60);
  const guides = await pg.ev(inPage(Q_GUIDES));
  await release(pg, dest);
  await pg.waitFor('window.v4studio.canUndo()', 3000);
  await pg.waitFor(inPage(Q_SETTLED), 8000);
  const got = whereOf(await readSite(pg), id);
  await undoOnce(pg);
  const back = whereOf(await readSite(pg), id);
  await pg.ev('v4studio.select(null)');
  await settle(pg);
  return { 動かした物: id, つかんだ物: grabbed, 期待: expect, 離した後: got, 前: before, 戻した後: back, 入る線の部品: guides, 合う: grabbed === id && got === expect && back === before && guides >= 1 };
}

async function openShell(cdp, base, id, h = 900) {
  const pg = await openPage(cdp, base + '/v4/?site=' + id, 1280, h);
  await pg.waitFor('!!(window.v4studio && window.v4studio.overlay && window.v4studio.canvas && window.v4studio.canvas["測り"]())', 12000);
  await pg.ev('window.v4studio.setMoveMode("flow")'); // 動かし方は台本で決める(はじめは自由なので、並びの確かめは並びに切りかえる)
  await pg.waitFor(inPage(Q_SETTLED), 8000);
  await prime(pg);
  return pg;
}

async function main() {
  const pub = path.join(TMP, 'pub');
  fs.cpSync(PUB_SRC, pub, { recursive: true });
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  const id = makeSite(app);
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    const pg = await openShell(br.cdp, base, id);
    const start0 = sig(rootOf(await readSite(pg)));
    ok('W7-0 見本のサイトの形', start0 === BASE_SIG, { 形: start0 });

    // 入る点は、物の中の割合。字の上半分・下半分(箱の端から 60px 内側なので、箱の「となり」にはならない)
    const c1 = await moveCase(pg, 'e5', null, { id: 'e3', fx: 0.5, fy: 0.25 }, 'e1(e2(e5,e3,e4),e6,e7)');
    ok('W7-1a 前へ: 字を、箱の中の字の上半分へ → 箱の中・その字の前。入る線と枠・うすい写しが出て、50ms 以内。離すと消える・選ばれたまま・戻す 1 回で元', c1.合う, c1);
    const c2 = await moveCase(pg, 'e3', null, { id: 'e4', fx: 0.5, fy: 0.75 }, 'e1(e2(e4,e3),e5,e6,e7)');
    ok('W7-1b 後ろへ: 字を、同じ箱の中の字の下半分へ → その字のあと', c2.合う, c2);
    const c3 = await moveCase(pg, 'e5', null, { id: 'e6', fx: 0.5, fy: 0.5 }, 'e1(e2(e3,e4),e6(e5),e7)');
    ok('W7-1c 別の箱へ: 字を、空の箱の真ん中へ → その箱の中', c3.合う, c3);

    // 自分の中へは入らない: 色つきの箱 e2 を、自分の中の字の上へ
    await pg.ev(inPage(Q_WATCH));
    const a = await grab(pg, 'e2', 0.5, 0.05);
    const inner = await call(pg, Q_POINT, 'e3', 0.5, 0.5);
    await mouse(pg, 'mouseMoved', a.x + 20, a.y + 20, 0, { held: true });
    await glide(pg, { x: a.x + 20, y: a.y + 20 }, { x: inner.x, y: inner.y });
    await sleep(40);
    const gSelf = await pg.ev(inPage(Q_GUIDES));
    const ghSelf = await pg.ev(inPage(Q_GHOST));
    await release(pg, inner);
    await sleep(150);
    const afterSelf = sig(rootOf(await readSite(pg)));
    ok('W7-1d 自分の中へは入らない: 線は出ない(写しは出る)・離しても変わらない・戻す履歴も増えない', gSelf === 0 && ghSelf === 1 && afterSelf === BASE_SIG && !(await pg.ev('window.v4studio.canUndo()')), { 線: gSelf, 写し: ghSelf, 形: afterSelf });

    // あそび 4px: 3px では動かず、5px で動く(写しとカーソルで見る)
    const g0 = await grab(pg, 'e5', 0.5, 0.5);
    await mouse(pg, 'mouseMoved', g0.x + 3, g0.y, 0, { held: true });
    await sleep(60);
    const at3 = { 写し: await pg.ev(inPage(Q_GHOST)), 線: await pg.ev(inPage(Q_GUIDES)), カーソル: await pg.ev('document.body.style.cursor') };
    await mouse(pg, 'mouseMoved', g0.x + 3, g0.y + 4, 0, { held: true }); // 斜め: 縦 4・横 3 = 5px
    await mouse(pg, 'mouseMoved', g0.x + 5, g0.y + 3, 0, { held: true });
    await pg.waitFor('document.querySelectorAll(".v4-mf-ghost").length === 1', 1500);
    const at5 = { 写し: await pg.ev(inPage(Q_GHOST)), カーソル: await pg.ev('document.body.style.cursor') };
    await release(pg, { x: g0.x + 5, y: g0.y + 3 });
    await sleep(150);
    ok('W7-2a あそび 4px: 3px では動かない(写しなし・線なし・カーソルそのまま)・5px で動く(写しが出る・つかむ形のカーソル)', at3.写し === 0 && at3.線 === 0 && at3.カーソル !== 'grabbing' && at5.写し === 1 && at5.カーソル === 'grabbing', { at3, at5 });
    const afterSlop = sig(rootOf(await readSite(pg)));
    ok('W7-2a2 同じ所へ離した(元の場所の上)→ 何も積まない', afterSlop === BASE_SIG && !(await pg.ev('window.v4studio.canUndo()')), { 形: afterSlop });

    // 端で自動スクロール: 字を押して、真ん中の地の下の端から 20px の所まで引き、動かさずに 1 秒
    const st0 = await call(pg, Q_STAGE);
    const g1 = await grab(pg, 'e5', 0.5, 0.5);
    const mid = { x: (st0.left + st0.right) / 2, y: (st0.top + st0.bottom) / 2 };
    await glide(pg, g1, mid);
    const sBefore = (await call(pg, Q_STAGE));
    const edgeDown = { x: mid.x, y: st0.bottom - 20 };
    await glide(pg, mid, edgeDown, { steps: 3 });
    const t0 = Date.now();
    const sA = (await call(pg, Q_STAGE)).scrollTop;
    await sleep(1000);
    const sB = (await call(pg, Q_STAGE)).scrollTop;
    const dt = (Date.now() - t0) / 1000;
    const guidesWhileScroll = await pg.ev(inPage(Q_GUIDES));
    const edgeUp = { x: mid.x, y: st0.top + 20 };
    await glide(pg, edgeDown, edgeUp, { steps: 4 });
    const sC0 = (await call(pg, Q_STAGE)).scrollTop;
    await sleep(1000);
    const sC = (await call(pg, Q_STAGE)).scrollTop;
    // 端から遠ければ動かない
    await glide(pg, edgeUp, mid, { steps: 3 });
    const sD0 = (await call(pg, Q_STAGE)).scrollTop;
    await sleep(400);
    const sD = (await call(pg, Q_STAGE)).scrollTop;
    await pressEsc(pg);
    await release(pg, mid);
    ok('W7-2b 端から 40px 以内へ引くと自動でスクロール(下の端: 1 秒に 200px 以上。上の端: 戻る)・端から離れると止まる', sBefore.scrollMax > 400 && sB - sA >= 200 && sC0 - sC >= 100 && Math.abs(sD - sD0) <= 1, { 動ける幅: sBefore.scrollMax, 下で: Math.round(sB - sA), 秒: dt, 上で戻った: Math.round(sC0 - sC), 真ん中で動いた: sD - sD0, 動かす間の線: guidesWhileScroll });
    await pg.ev('window.v4studio.el.stage.scrollTop = (window.v4studio.workspace ? window.v4studio.workspace.homeTop() : 0)'); // 作業スペースの広い地では 0 が画面の上ではない(第 4 版 9 章)
    await settle(pg);

    // Esc で取り消し: 引いている途中で Esc → 線も写しも消え、site は差 0・履歴も増えない。そのあと離しても変わらない
    const sigBefore = JSON.stringify(await readSite(pg));
    const g2 = await grab(pg, 'e5', 0.5, 0.5);
    const dest = await call(pg, Q_POINT, 'e3', 0.5, 0.25);
    await glide(pg, g2, { x: dest.x, y: dest.y });
    await sleep(40);
    const during = { 線: await pg.ev(inPage(Q_GUIDES)), 写し: await pg.ev(inPage(Q_GHOST)) };
    await pressEsc(pg);
    await sleep(40);
    const afterEsc = { 線: await pg.ev(inPage(Q_GUIDES)), 写し: await pg.ev(inPage(Q_GHOST)), カーソル: await pg.ev('document.body.style.cursor') };
    await release(pg, { x: dest.x, y: dest.y });
    await sleep(200);
    const siteAfter = JSON.stringify(await readSite(pg));
    ok('W7-2c Esc で取り消し: 引く間は線と写しがあり、Esc で消える・離しても site.json の差 0・戻す履歴が増えない', during.線 >= 1 && during.写し === 1 && afterEsc.線 === 0 && afterEsc.写し === 0 && afterEsc.カーソル !== 'grabbing' && siteAfter === sigBefore && !(await pg.ev('window.v4studio.canUndo()')), { during, afterEsc, 差0: siteAfter === sigBefore });

    // Alt を押して離すと「自由」(move-free.js)。並びの順番は変わらない。戻す 1 回で元
    await pg.ev('v4studio.select(null)');
    await settle(pg);
    const g3 = await grab(pg, 'e5', 0.5, 0.5, 1);
    const dest3 = await call(pg, Q_POINT, 'e2', 0.9, 0.5);
    await glide(pg, g3, { x: dest3.x, y: dest3.y }, { mods: 1 });
    await release(pg, { x: dest3.x, y: dest3.y }, 1);
    await pg.waitFor('window.v4studio.canUndo()', 3000);
    const sAlt = await readSite(pg);
    const e5 = rootOf(sAlt)['子'].concat(rootOf(sAlt)['子'][0]['子']).find((x) => x.id === 'e5');
    const pcv = e5 && e5['見た目'] && e5['見た目'].pc;
    await undoOnce(pg);
    ok('W7-1e Alt を押して離すと「自由」になる(1 回の変更・戻す 1 回で元)', !!pcv && pcv['位置'] === '自由' && sig(rootOf(await readSite(pg))) === BASE_SIG && !(await pg.ev('window.v4studio.canUndo()')), { e5の見た目: pcv });

    // ===== 本物の喫茶店(トップ)で、a〜d が狙った所に入る =====
    const cafeId = makeCafe(app);
    const pc = await openShell(br.cdp, base, cafeId, 2400);
    const PAD = 40 / 1280; // 帯の左の余白(帯そのものをつかむ所)
    // a 縦並びの箱 e6 の中の字 e4 を、前の字 e3 の上へ(上半分・左上の角のすぐ内側)
    const ca1 = await cafeCase(pc, 'e4', { id: 'e3', fx: 0.5, fy: 0.25 }, 'e6#1');
    ok('V4-W7b-a1 喫茶店 縦並び: 字 e4 を、前の字 e3 の上半分へ → e3 の前(番号 1)', ca1.合う, ca1);
    const ca2 = await cafeCase(pc, 'e4', { id: 'e3', fx: 0.002, fy: 0.03 }, 'e6#1');
    ok('V4-W7b-a2 喫茶店 縦並び: 字 e4 を、前の字 e3 の左上の角へ → 外の箱 e7 の先頭ではなく、e3 の前(番号 1)', ca2.合う, ca2);
    const ca3 = await cafeCase(pc, 'e4', { id: 'e3', fx: 0.5, fy: 0.75 }, 'e6#2');
    ok('V4-W7b-a3 喫茶店 縦並び: 字 e4 を、前の字 e3 の下半分へ → e3 のあと(今の所のまま)', ca3.合う, ca3);
    // b 横並び(向き=横)のカード 3 つを左右に入れかえ(カードは、中の物が全部をおおうので、Alt で 1 段上がってつかむ)
    const cb1 = await cafeCase(pc, 'e26', { id: 'e20', fx: 0.25, fy: 0.5 }, 'e33#0', { via: 'e24' });
    ok('V4-W7b-b1 喫茶店 横並び: 2 枚目のカード e26 を、1 枚目 e20 の左半分へ → 先頭(番号 0)', cb1.合う, cb1);
    const cb2 = await cafeCase(pc, 'e20', { id: 'e26', fx: 0.75, fy: 0.5 }, 'e33#1', { via: 'e18' });
    ok('V4-W7b-b2 喫茶店 横並び: 1 枚目のカード e20 を、2 枚目 e26 の右半分へ → 2 枚目のあと(番号 1)', cb2.合う, cb2);
    const cb3 = await cafeCase(pc, 'e32', { id: 'e26', fx: 0.02, fy: 0.5 }, 'e33#1', { via: 'e30' });
    ok('V4-W7b-b3 喫茶店 横並び: 3 枚目のカード e32 を、2 枚目 e26 の左のふちへ → 2 枚目の前(番号 1。カードの中へは入らない)', cb3.合う, cb3);
    // c 帯から別の帯へ(帯は、左の余白をつかむ)
    const cc1 = await cafeCase(pc, 'e35', { id: 'e13', fx: 0.5, fy: 0.25 }, 'e76#3', { grabAt: [PAD, 0.5] });
    ok('V4-W7b-c1 喫茶店 帯: 帯 e35 を、流れる帯 e13 の上半分へ → e13 の前(帯の中へは入らない・番号 3。先頭は見本の帯)', cc1.合う, cc1);
    const cc2 = await cafeCase(pc, 'e57', { id: 'e7', fx: 0.5, fy: 0.75 }, 'e76#3', { grabAt: [PAD, 0.5] });
    ok('V4-W7b-c2 喫茶店 帯: 帯 e57 を、大きい帯 e7 の下半分へ → e7 のあと(番号 3。先頭は見本の帯)', cc2.合う, cc2);
    // d 足したばかりの字(ページの最後)を、上の帯の中・帯の前へ
    await pc.ev('document.querySelector("[data-rail=add]").click()');
    await pc.waitFor('!!document.querySelector("[data-add=text]")', 8000);
    await pc.ev('document.querySelector("[data-add=text]").click()');
    await pc.waitFor(inPage(Q_SETTLED), 8000);
    await settle(pc);
    const newId = await pc.ev('(() => { const s = v4studio.site.read(); const k = s["ページ"].find((p) => p.id === v4studio.page())["中身"]["子"]; return k[k.length - 1].id; })()');
    const cd1 = await cafeCase(pc, newId, { id: 'e8', fx: 0.25, fy: 0.5 }, 'e13#0');
    ok('V4-W7b-d1 喫茶店 足した字: ページの最後の字を、上の流れる帯の字 e8 の左半分へ → 帯の中の先頭(番号 0)', cd1.合う, cd1);
    const cd2 = await cafeCase(pc, newId, { id: 'e13', fx: 0.5, fy: 0.08 }, 'e76#3');
    ok('V4-W7b-d2 喫茶店 足した字: ページの最後の字を、流れる帯 e13 の上のふちへ → 帯の前(番号 3。先頭は見本の帯)', cd2.合う, cd2);
    ok('V4-W7b 喫茶店の台本 例外・エラーの記録 0', pc.errors.length === 0, { エラー: pc.errors.slice(0, 4) });
    await pc.close();

    await pg.shot(path.join(SHOT, 'after.png'));
    ok('W7 例外・エラーの記録 0', pg.errors.length === 0, { エラー: pg.errors.slice(0, 4) });
    await pg.close();
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}

async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-move-flow-browser-result.json'), JSON.stringify(R, null, 2));
  const opt = { workDir: ROOT, maxEntries: 5000 };
  for (let i = 0; i < 4; i++) {
    try { safeCleanTmp(TMP, opt); break; } catch (e) { if (i === 3) console.log('掃除できませんでした(あとで片づけてください): ' + TMP); else await sleep(2500); }
  }
  const items = Object.values(R.項目);
  const bad = items.filter((x) => !x.pass).length;
  console.log('\n通った ' + (items.length - bad) + ' / 全部 ' + items.length);
  process.exit(code || (bad ? 1 : 0));
}
main().then(() => finish(0), (e) => { console.log('× 台本が止まった ' + String((e && e.message) || e).slice(0, 300)); finish(1); });
