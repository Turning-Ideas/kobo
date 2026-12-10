// 第 4 版 単位 W18-1: 手ざわりの一覧 15 項目(設計書 7-4)を、本物の Chrome で ○× にする(作った人とは別の目で数える)。
// 動かし方: node tests/v4-feel-browser.mjs      (1 本ずつ。ほかの台本と同時に動かさない)
// 外へは通信しない。サーバーは空き番号(port 0)。8830・8765・4800・4801・4910・8770・8807・8820 には触れない。
// 正しい答えは、窓の中の本物の位置(窓の側で getBoundingClientRect)と、親の画面の elementFromPoint・getComputedStyle から取る。
// 待ちは「状態」で待つ。書き先: 出力/_tmp/v4feel-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-feel/(画面撮り 4 枚)・出力/_tmp/v4-feel-browser-result.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { checkSite } from '../public/shared/model.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { NAMES } from '../public/v4/words.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `v4feel-${process.pid}`);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-feel');
const PUB = path.join(ROOT, 'public');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {}, 測り: {} };
const ok = (name, pass, detail) => { R.項目[name] = { pass: !!pass, ...detail }; console.log(pass ? '○' : '×', name, JSON.stringify(detail)); };

// ---------- サイトを作る ----------
const T = (id, 字, extra = {}) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 'p' }, ...extra });
const BOX = (id, 子, view = {}) => ({ id, 種類: 'box', 中身: {}, 子, 見た目: { pc: view } });
const FREE = (id, 字, left, top) => T(id, 字, { 見た目: { pc: { 位置: '自由', 置く所: { 左: left, 上: top } }, tablet: { 位置: '並ぶ' } } });
function makeSite(app, name, build) {
  const made = app.store.createSite(name);
  const dir = app.store.siteDir(made.site.id);
  const site = JSON.parse(fs.readFileSync(path.join(dir, 'site.json'), 'utf8'));
  build(site);
  const c = checkSite(site);
  if (!c.ok) throw new Error('見本のサイトが model の確かめを通らない: ' + JSON.stringify(c.errors).slice(0, 300));
  fs.writeFileSync(path.join(dir, 'site.json'), JSON.stringify(site));
  fs.mkdirSync(path.join(dir, '絵'), { recursive: true });
  return site.id;
}
const PAD = { 並び: '縦', すき間: 16, 内余白: [24, 24, 24, 24] };
const E2_KIDS = [T('e3', 'あいうえお'), FREE('e4', '自由の字', 200, 60), T('e5', 'かきくけこ')];
const E6_KIDS = [T('e7', 'ひとつめ'), T('e8', 'ふたつめ'), T('e9', 'みっつめ')];
const E10_KIDS = [BOX('e12', [], { 高さ: 1200 }), T('e11', 'いちばん下の字')];
const ROOT_KIDS = [
  BOX('e2', E2_KIDS, { 高さ: 260, 内余白: [24, 24, 24, 24], 背景: '#EEF2FF' }),
  BOX('e6', E6_KIDS, { 内余白: [16, 16, 16, 16], 背景: '#FFF7ED' }),
  BOX('e10', E10_KIDS, { 内余白: [24, 24, 24, 24] }),
];
function buildSite(s) { s.ページ[0].中身 = BOX('e1', ROOT_KIDS, PAD); }
// 手ざわりの見本: 箱 e2(自由の字 e4 を含む)・並ぶ箱 e6(e7〜e9)・下の深い所(e10 → 空の箱 e12 の下に字 e11)
function feelSite(app) { return makeSite(app, '手ざわりの見本', buildSite); }

// ---------- ブラウザの 1 画面 ----------
// 窓の口(親の評価・窓の中の評価・待ち・マウス・キー)を作る。深い入れ子を避けて、関数を分けた
function evalIn(S) {
  return async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('評価の失敗: ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text));
    return r.result.value;
  };
}
function evalInFrame(cdp, kids) {
  return async (expr) => {
    const k = [...kids].reverse().find((x) => x.type === 'iframe');
    if (!k) throw new Error('窓の中に入れません');
    const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, k.sessionId);
    if (r.exceptionDetails) throw new Error('窓の評価の失敗: ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text));
    return r.result.value;
  };
}
function trackPage(kids, errors, sessionId) {
  return (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Target.attachedToTarget') kids.push({ sessionId: p.sessionId, type: p.targetInfo.type });
    else if (m.method === 'Runtime.exceptionThrown') errors.push('例外 ' + String((p.exceptionDetails.exception || {}).description || p.exceptionDetails.text).slice(0, 200));
    else if (m.method === 'Log.entryAdded' && p.entry.level === 'error' && !String(p.entry.text).startsWith('Failed to load resource')) errors.push('ログ ' + String(p.entry.text).slice(0, 160));
  };
}
function keyFns(S) {
  const key = (type, k, code, vk, mods = 0) => S('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: mods });
  // 押して離す(Esc・矢印・Ctrl+Z・Alt+数字など。mods: 1=Alt 2=Ctrl 8=Shift)
  const press = async (k, code, vk, mods = 0) => { await key('rawKeyDown', k, code, vk, mods); await key('keyUp', k, code, vk, mods); };
  const commit = (text) => S('Input.insertText', { text });
  return { press, commit };
}
function mouseFns(S) {
  const mouse = (type, x, y, o = {}) => S('Input.dispatchMouseEvent', { type, x, y, button: o.button || 'none', buttons: o.buttons || 0, clickCount: o.clickCount || 0, modifiers: o.mods || 0 });
  const click = async (x, y, mods = 0) => {
    await mouse('mouseMoved', x, y, { mods });
    await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1, mods });
    await mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: 1, mods });
  };
  return { mouse, click };
}
async function openShell(cdp, base, id, width, height) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const kids = [], errors = [];
  const h = trackPage(kids, errors, sessionId);
  cdp.handlers.push(h);
  await S('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  for (const d of ['Page', 'Runtime', 'Log']) await S(d + '.enable');
  await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setFocusEmulationEnabled', { enabled: true });
  await S('Page.navigate', { url: `${base}/v4/?site=${id}` });
  const ev = evalIn(S);
  const fev = evalInFrame(cdp, kids);
  const waitFor = async (expr, ms = 15000) => {
    const t = Date.now();
    for (;;) {
      let v = null;
      try { v = await ev(expr); } catch { /* まだ */ }
      if (v) return true;
      if (Date.now() - t > ms) throw new Error('待ちきれません: ' + expr.slice(0, 120));
      await sleep(40);
    }
  };
  const { mouse, click } = mouseFns(S);
  const { press, commit } = keyFns(S);
  const shot = async (file) => { const r = await S('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } };
  await waitFor('!!(window.v4studio && window.v4studio.overlay)');
  await ev('window.v4studio.setMoveMode("flow")'); // 動かし方は台本で決める(はじめは自由。並びの確かめは並びに切りかえる)
  return { ev, fev, waitFor, mouse, click, shot, press, commit, close, errors };
}

// ---------- 測りと待ち(状態で待つ) ----------
// 窓の測りと窓の置き場所が落ち着くまで待つ(状態で見る)
async function settle(pg) {
  await pg.waitFor('!!(v4studio.canvas.測り() && v4studio.overlay.live())');
  let last = '';
  let same = 0;
  for (let i = 0; i < 100 && same < 4; i++) {
    const m = await pg.ev(MEASURE_KEY);
    if (m === last && m !== '') same++;
    else { same = 0; last = m; }
    await sleep(60);
  }
}
const MEASURE_KEY = 'v4studio.canvas.測り() ? v4studio.canvas.測り().rev + ":" + v4studio.canvas.測り().seq + ":" + v4studio.width().zoom : ""';
// 1 つ選んで右の欄を開いてから測る(選ぶと右の欄が開いて真ん中が狭くなり、縮めが変わる)
async function prime(pg) {
  await settle(pg);
  await pg.ev("v4studio.select('e2')");
  await sleep(100);
  await settle(pg);
  await pg.ev('v4studio.select(null)');
  await settle(pg);
}
const zoomNow = (pg) => pg.ev('v4studio.width().zoom');
// 窓の中の物の四角の式(窓の側で測る)。cls は物のクラス名。式は文字で作る
function innerRectExpr(cls) {
  return "(() => { const e = document.querySelector('." + cls + "'); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; })()";
}
// 親の画面の、窓の枠の四角と窓の中の幅(縮めを出すため)
function frameRectFn() {
  const f = document.querySelector('.canvas-frame');
  const r = f.getBoundingClientRect();
  return { l: r.left, t: r.top, w: r.width, iw: f.offsetWidth };
}
// 本物の窓の中の位置 → 親の画面の座標。縮めは、窓の外形の大きさ ÷ 窓の中の幅
async function truthRect(pg, cls) {
  const inner = await pg.fev(innerRectExpr(cls));
  if (!inner) throw new Error('窓の中に ' + cls + ' が無い');
  const f = await pg.ev('(' + frameRectFn.toString() + ')()');
  const s = f.w / f.iw;
  return { x: f.l + inner.l * s, y: f.t + inner.t * s, w: inner.w * s, h: inner.h * s, s };
}
// 外側の灰色の地(.v4-stage)の四角と、縦のスクロール
function stageFn() {
  const s = document.querySelector('.v4-stage');
  const r = s.getBoundingClientRect();
  return { l: r.left, t: r.top, r: r.right, b: r.bottom, sh: s.scrollHeight, ch: s.clientHeight, st: s.scrollTop, max: s.scrollHeight - s.clientHeight };
}
const stageInfo = (pg) => pg.ev('(' + stageFn.toString() + ')()');

// ---------- 親の画面の見え方(枠・つまみ・札・線) ----------
function hoverFn() {
  const e = document.querySelector('[data-ov=hover]');
  if (!e || e.hidden) return null;
  const r = e.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height, border: getComputedStyle(e).borderTopWidth };
}
function handlesFn() {
  const out = [];
  for (const h of document.querySelectorAll('[data-ov=handle]')) {
    if (h.hidden) continue;
    const r = h.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const after = parseFloat(getComputedStyle(h, '::after').width);
    const hits = [[-5.9, -5.9], [5.9, 5.9], [-5.9, 5.9], [5.9, -5.9]].every(([dx, dy]) => document.elementFromPoint(cx + dx, cy + dy) === h);
    out.push({ part: h.dataset.part, x: r.left, y: r.top, w: r.width, h: r.height, vis: after, edgeHit: hits });
  }
  return out;
}
function badgeFn() {
  const b = document.querySelector('[data-ov=badge]');
  const w = document.querySelector('[data-pp="width-num"]');
  const hh = document.querySelector('[data-pp="height-num"]');
  return { badge: b && !b.hidden ? b.textContent : null, inputW: w ? w.value : null, inputH: hh ? hh.value : null };
}
const Q_HOVER = '(' + hoverFn.toString() + ')()';
const Q_HANDLES = '(' + handlesFn.toString() + ')()';
const Q_BADGE = '(' + badgeFn.toString() + ')()';
const LINE_Q = (kind) => 'document.querySelectorAll(\'[data-ov="guide-line"][data-kind="' + kind + '"]\').length';
const diff = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.x + a.w - b.x - b.w), Math.abs(a.y + a.h - b.y - b.h));
const round = (n) => Math.round(n * 10) / 10;
const num = (s) => { const m = /^\s*(\d+)/.exec(s || ''); return m ? Number(m[1]) : null; };
const center = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const CTRL = 2;
const SHIFT = 8;
const AUTO = '中身に合わせる';

// ---------- 操作(押す・引く・待つ) ----------
// 押して → 少しずつ動かして → (離す)。dx・dy は押した点からの距離(画面の px)
async function dragBy(pg, from, dx, dy, opt = {}) {
  const mods = opt.mods || 0;
  const steps = opt.steps || 6;
  const release = opt.release !== false;
  await pg.mouse('mouseMoved', from.x, from.y, { mods });
  await pg.mouse('mousePressed', from.x, from.y, { button: 'left', buttons: 1, clickCount: 1, mods });
  for (let i = 1; i <= steps; i++) {
    await pg.mouse('mouseMoved', from.x + (dx * i) / steps, from.y + (dy * i) / steps, { buttons: 1, mods });
    await sleep(25);
  }
  if (release) await pg.mouse('mouseReleased', from.x + dx, from.y + dy, { button: 'left', buttons: 0, clickCount: 1, mods });
}
// ダブルクリック(clickCount 2 の押す・離す)
async function dbl(pg, x, y) {
  await pg.mouse('mouseMoved', x, y);
  await pg.mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 });
  await pg.mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: 1 });
  await pg.mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 2 });
  await pg.mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: 2 });
}
// 状態を待つ(fnv が真になるまで。時間切れは false)
async function until(fnv, ms = 3000) {
  const t = Date.now();
  for (;;) {
    let v = false;
    try { v = await fnv(); } catch { /* まだ */ }
    if (v) return true;
    if (Date.now() - t > ms) return false;
    await sleep(30);
  }
}
// 見本の物を、サイトから深さ順に探す(page の中身から)
// 見本の物を、サイトから深さ順に探す(page の中身から)。式は文字で作る(窓・親のどちらでも動く)
function findExpr(id) {
  return "(() => { const walk = (el) => { if (el.id === '" + id + "') return el; for (const c of el.子 || []) { const r = walk(c); if (r) return r; } return null; }; return walk(v4studio.site.read().ページ[0].中身); })()";
}
// 物の置く所(自由の左・上)と見た目(pc)を、サイトから読む
async function elemOf(pg, id) {
  const src = findExpr(id);
  const s = await pg.ev('(() => { const r = ' + src + '; return r ? JSON.stringify(r) : null; })()');
  return s ? JSON.parse(s) : null;
}
const pcPlace = async (pg, id) => { const e = await elemOf(pg, id); return (e && e.見た目 && e.見た目.pc && e.見た目.pc.置く所) || null; };
const pcLook = async (pg, id) => { const e = await elemOf(pg, id); return (e && e.見た目 && e.見た目.pc) || {}; };
const textOf = async (pg, id) => { const e = await elemOf(pg, id); return e && e.中身 ? e.中身.字 : null; };
const siteText = (pg) => pg.ev('JSON.stringify(v4studio.site.read())');
// 物を選ぶ(箱は左上の余白を押す。子に覆われない所)
async function selectItem(pg, id) {
  const r = await truthRect(pg, id);
  const p = id === 'e2' ? { x: r.x + 6 * r.s, y: r.y + 6 * r.s } : center(r);
  await pg.click(p.x, p.y);
  await pg.waitFor("v4studio.selected() === '" + id + "'");
  await settle(pg);
}
// 1 画面を開いて、台本を動かし、必ず閉じる
async function withPage(cdp, base, id, fn) {
  const pg = await openShell(cdp, base, id, 1280, 800);
  try { return await fn(pg); } finally { await pg.close(); }
}

// ---------- 15 項目(それぞれ {pass, d} を返す) ----------
// 1 乗せると細い枠: 乗せて 100ms 以内に、1px の枠が物に重なる・離れると消える
async function f1(pg) {
  await prime(pg);
  const c = center(await truthRect(pg, 'e3'));
  const t0 = Date.now();
  await pg.mouse('mouseMoved', c.x, c.y);
  let seen = null;
  for (let i = 0; i < 300 && !seen; i++) {
    seen = await pg.ev(Q_HOVER);
    if (!seen) await sleep(2);
  }
  const ms = Date.now() - t0;
  const dh = seen ? diff(seen, await truthRect(pg, 'e3')) : 999;
  await pg.mouse('mouseMoved', 5, 5);
  await sleep(50);
  const gone = await pg.ev("(() => { const e = document.querySelector('[data-ov=hover]'); return !e || e.hidden; })()");
  const pass = !!seen && ms <= 100 && dh <= 2 && seen.border === '1px' && gone;
  return { pass, d: { 乗せてから枠まで_ms: ms, 差: round(dh), 太さ: seen ? seen.border : null, 離れて消えた: gone, エラー: pg.errors.slice(0, 2) } };
}

// 2 引き始めのあそび: 3px では動かず・5px で動く(吸いつきを止めて測る)
async function f2(pg) {
  await prime(pg);
  await selectItem(pg, 'e4');
  const z = await zoomNow(pg);
  const before = await pcPlace(pg, 'e4');
  await dragBy(pg, center(await truthRect(pg, 'e4')), 3, 0, { steps: 3, mods: CTRL });
  await settle(pg);
  const after3 = await pcPlace(pg, 'e4');
  await dragBy(pg, center(await truthRect(pg, 'e4')), 5, 0, { steps: 5, mods: CTRL });
  await settle(pg);
  const after5 = await pcPlace(pg, 'e4');
  const still3 = JSON.stringify(after3) === JSON.stringify(before);
  const movedPx = before && after5 ? round((after5.左 - before.左) * z) : null;
  const pass = still3 && movedPx !== null && Math.abs(movedPx - 5) <= 1.5;
  return { pass, d: { '3px 後は同じ': still3, '5px 後に動いた_px': movedPx, 縮め: round(z) } };
}

// 3 端へ引くと自動スクロール: 端から 40px 以内で 1 秒に 200px 以上
async function f3(pg) {
  await prime(pg);
  const st = await stageInfo(pg);
  const from = center(await truthRect(pg, 'e7'));
  await pg.mouse('mouseMoved', from.x, from.y);
  await pg.mouse('mousePressed', from.x, from.y, { button: 'left', buttons: 1, clickCount: 1 });
  await pg.mouse('mouseMoved', from.x + 12, from.y + 12, { buttons: 1 });
  await sleep(60);
  const edgeY = st.b - 15;
  await pg.mouse('mouseMoved', from.x + 12, edgeY, { buttons: 1 });
  await sleep(30);
  const s0 = (await stageInfo(pg)).st;
  const t = Date.now();
  await sleep(1000);
  const s1 = (await stageInfo(pg)).st;
  const dt = Date.now() - t;
  await pg.mouse('mouseReleased', from.x + 12, edgeY, { button: 'left', buttons: 0, clickCount: 1 });
  const per1s = round(((s1 - s0) * 1000) / dt);
  const pass = st.max - s0 > 300 && per1s >= 200;
  return { pass, d: { 端からの距離_px: 15, 測った時間_ms: dt, 動いた_px: s1 - s0, 一秒あたり_px: per1s, 最大まで余り_px: st.max - s0 } };
}

// 入る線の高さ(上の辺)。線が無ければ null
const LINE_Y = '(() => { const e = document.querySelector(\'[data-ov="guide-line"][data-kind="drop"]\'); return e ? e.getBoundingClientRect().top : null; })()';
// 4 入る線がすぐ出る: 動かしてから 50ms 以内に、入る線が目的の所(e8 の上の辺)に出る
async function f4(pg) {
  await prime(pg);
  const from = center(await truthRect(pg, 'e9'));
  const t8 = await truthRect(pg, 'e8');
  const dst = { x: t8.x + t8.w / 2, y: t8.y + 2 };
  await pg.mouse('mouseMoved', from.x, from.y);
  await pg.mouse('mousePressed', from.x, from.y, { button: 'left', buttons: 1, clickCount: 1 });
  await pg.mouse('mouseMoved', from.x + 12, from.y + 12, { buttons: 1 });
  await sleep(150);
  const beforeCount = await pg.ev(LINE_Q('drop'));
  const beforeY = await pg.ev(LINE_Y);
  const t0 = Date.now();
  await pg.mouse('mouseMoved', dst.x, dst.y, { buttons: 1 });
  let y = null;
  for (let i = 0; i < 400; i++) {
    y = await pg.ev(LINE_Y);
    if (y !== null && Math.abs(y - t8.y) <= 12) break;
    await sleep(1);
  }
  const ms = Date.now() - t0;
  await pg.mouse('mouseReleased', dst.x, dst.y, { button: 'left', buttons: 0, clickCount: 1 });
  const landed = y !== null && Math.abs(y - t8.y) <= 12;
  return { pass: landed && ms <= 50, d: { 動かしてから目的の線まで_ms: ms, 目的の線の上の辺: round(y === null ? -1 : y), 目的の上の辺_e8: round(t8.y), 動く前の線の数: beforeCount, 動く前の線の上の辺: beforeY === null ? null : round(beforeY) } };
}
// 5 引いている間のカーソル: 動かす(体)=つかむ形・つまみ=向きの矢印。押している所の見た目の形を測る
// 式は文字で作る(窓の測りの closure を page に送らない)
function cursorExpr(x, y) {
  return "(() => { const e = document.elementFromPoint(" + x + ", " + y + "); const sf = document.querySelector('[data-ov=surface]'); return { 押す所: e ? (e.dataset.ov || e.tagName) : null, 形: e ? getComputedStyle(e).cursor : null, 面の形: sf ? sf.style.cursor : null, 体の形: document.body.style.cursor, htmlの形: document.documentElement.style.cursor, 手の数: document.querySelectorAll('[data-ov=handle]:not([hidden])').length }; })()";
}
const cursorAt = (pg, x, y) => pg.ev(cursorExpr(x, y));
async function f5(pg) {
  await prime(pg);
  await selectItem(pg, 'e2');
  const hs = await pg.ev(Q_HANDLES);
  const he = hs.find((h) => h.part === 'e');
  const hc = { x: he.x + he.w / 2, y: he.y + he.h / 2 };
  await pg.mouse('mouseMoved', hc.x, hc.y);
  await pg.mouse('mousePressed', hc.x, hc.y, { button: 'left', buttons: 1, clickCount: 1 });
  await pg.mouse('mouseMoved', hc.x + 10, hc.y, { buttons: 1 });
  await sleep(60);
  const hcur = await cursorAt(pg, hc.x + 10, hc.y);
  await pg.mouse('mouseReleased', hc.x + 10, hc.y, { button: 'left', buttons: 0, clickCount: 1 });
  await settle(pg);
  await selectItem(pg, 'e4');
  const c4 = center(await truthRect(pg, 'e4'));
  await pg.mouse('mouseMoved', c4.x, c4.y);
  await pg.mouse('mousePressed', c4.x, c4.y, { button: 'left', buttons: 1, clickCount: 1 });
  await pg.mouse('mouseMoved', c4.x + 10, c4.y + 10, { buttons: 1 });
  await sleep(60);
  const bcur = await cursorAt(pg, c4.x + 10, c4.y + 10);
  await pg.mouse('mouseReleased', c4.x + 10, c4.y + 10, { button: 'left', buttons: 0, clickCount: 1 });
  await settle(pg);
  const bodyGrab = [bcur.形, bcur.面の形, bcur.体の形].includes('grabbing');
  const handleArrow = [hcur.形, hcur.面の形, hcur.体の形].includes('ew-resize');
  return { pass: bodyGrab && handleArrow, d: { つまみを引く間: hcur, 物を動かす間: bcur, つかむ形: bodyGrab, 向きの矢印: handleArrow } };
}

// 6 Esc で引くのを取り消す: 引いている途中で Esc・そのあと離しても、site.json の差 0
async function f6(pg) {
  await prime(pg);
  await selectItem(pg, 'e4');
  const before = await siteText(pg);
  const c = center(await truthRect(pg, 'e4'));
  await dragBy(pg, c, 80, 30, { mods: CTRL, release: false, steps: 6 });
  await pg.press('Escape', 'Escape', 27);
  await sleep(80);
  await pg.mouse('mouseMoved', c.x + 80, c.y + 30, { buttons: 1 });
  await pg.mouse('mouseReleased', c.x + 80, c.y + 30, { button: 'left', buttons: 0, clickCount: 1 });
  await settle(pg);
  const after = await siteText(pg);
  return { pass: after === before, d: { site差: after === before ? 0 : 'あり' } };
}

// 7 吸いつく線: 5px 以内で赤い線が出て吸いつく・Ctrl を押すと吸いつかない
async function f7(pg) {
  await prime(pg);
  await selectItem(pg, 'e4');
  const z = await zoomNow(pg);
  const p0 = await pcPlace(pg, 'e4');
  // (a) Ctrl: 左の端から 3px の所(左 = 3)に置く。吸いつかない
  let c = center(await truthRect(pg, 'e4'));
  await dragBy(pg, c, (3 - p0.左) * z, 0, { mods: CTRL });
  await settle(pg);
  const pCtrl = await pcPlace(pg, 'e4');
  await pg.ev('v4studio.undo()');
  await settle(pg);
  // (b) Ctrl なし: 同じ所へ持っていき、離す前に赤い線を見る
  const p1 = await pcPlace(pg, 'e4');
  c = center(await truthRect(pg, 'e4'));
  const dx = (3 - p1.左) * z;
  await pg.mouse('mouseMoved', c.x, c.y);
  await pg.mouse('mousePressed', c.x, c.y, { button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 6; i++) {
    await pg.mouse('mouseMoved', c.x + (dx * i) / 6, c.y, { buttons: 1 });
    await sleep(25);
  }
  await sleep(60);
  const snapLines = await pg.ev(LINE_Q('snap'));
  await pg.mouse('mouseReleased', c.x + dx, c.y, { button: 'left', buttons: 0, clickCount: 1 });
  await settle(pg);
  const pNo = await pcPlace(pg, 'e4');
  const ctrlOk = !!pCtrl && Math.abs(pCtrl.左 - 3) <= 1;
  const snapOk = snapLines >= 1 && !!pNo && Math.abs(pNo.左) <= 1;
  return { pass: ctrlOk && snapOk, d: { Ctrl_左: pCtrl ? pCtrl.左 : null, 赤い線_離す前: snapLines, Ctrlなし_左: pNo ? pNo.左 : null, 縮め: round(z) } };
}

// 8 Shift で一方向: 斜めに引いても、動くのは 1 つの向きだけ(もう 1 つの向きの動き 0)
async function f8(pg) {
  await prime(pg);
  await selectItem(pg, 'e4');
  const z = await zoomNow(pg);
  const b = await pcPlace(pg, 'e4');
  await dragBy(pg, center(await truthRect(pg, 'e4')), 60, 40, { mods: SHIFT, steps: 6 });
  await settle(pg);
  const a = await pcPlace(pg, 'e4');
  const dl = a.左 - b.左;
  const dt = a.上 - b.上;
  const oneAxis = (dl === 0) !== (dt === 0);
  const amount = dl !== 0 ? Math.abs(dl * z - 60) <= 2 : Math.abs(dt * z - 40) <= 2;
  return { pass: oneAxis && amount, d: { 左の動き_stage: dl, 上の動き_stage: dt, 縮め: round(z) } };
}

// 9 つまみの当たり: 見た目 8px・当たり 12px(箱は 8 つ・文字は 2 つ)
async function f9(pg) {
  await prime(pg);
  const res = {};
  const want = { e2: 8, e4: 2 };
  for (const id of ['e2', 'e4']) {
    await selectItem(pg, id);
    const hs = await pg.ev(Q_HANDLES);
    const sized = hs.every((h) => Math.abs(h.w - 12) < 0.01 && Math.abs(h.h - 12) < 0.01 && Math.abs(h.vis - 8) < 0.01);
    res[id] = { つまみ: hs.length, 期待: want[id], 見た目と当たり: sized, 当たりの端で押せる: hs.every((h) => h.edgeHit) };
  }
  const pass = Object.keys(res).every((k) => res[k].つまみ === res[k].期待 && res[k].見た目と当たり && res[k].当たりの端で押せる);
  return { pass, d: res };
}

// 10 大きさの数の札: 引いている間ずっと出る・値が右の欄の数と同じ(e2 の右の辺を引く)
async function f10(pg) {
  await prime(pg);
  await selectItem(pg, 'e2');
  const hs = await pg.ev(Q_HANDLES);
  const he = hs.find((h) => h.part === 'e');
  const hc = { x: he.x + he.w / 2, y: he.y + he.h / 2 };
  await pg.mouse('mouseMoved', hc.x, hc.y);
  await pg.mouse('mousePressed', hc.x, hc.y, { button: 'left', buttons: 1, clickCount: 1 });
  const samples = [];
  for (let i = 1; i <= 6; i++) {
    await pg.mouse('mouseMoved', hc.x + 10 * i, hc.y, { buttons: 1 });
    await sleep(40);
    samples.push(await pg.ev(Q_BADGE));
  }
  await pg.mouse('mouseReleased', hc.x + 60, hc.y, { button: 'left', buttons: 0, clickCount: 1 });
  await settle(pg);
  const look = await pcLook(pg, 'e2');
  const shownAll = samples.every((s) => s.badge !== null);
  const sameAll = samples.every((s) => num(s.badge) !== null && num(s.badge) === num(s.inputW));
  const lastW = num(samples[samples.length - 1].badge);
  const sitePx = typeof look.幅 === 'number' ? look.幅 : null;
  const pass = shownAll && sameAll && lastW !== null && lastW === sitePx;
  return { pass, d: { 札が出た回数: samples.filter((s) => s.badge !== null).length + '/' + samples.length, 札と欄が同じ: sameAll, 最後の札: samples[samples.length - 1], '離した後の site の幅': sitePx } };
}

// 11 つまみのダブルクリックで自動: 箱の角(se)をダブルクリックすると、幅と高さが「中身に合わせる」
async function f11(pg) {
  await prime(pg);
  await selectItem(pg, 'e2');
  const hs = await pg.ev(Q_HANDLES);
  const hse = hs.find((h) => h.part === 'se');
  await dbl(pg, hse.x + hse.w / 2, hse.y + hse.h / 2);
  await settle(pg);
  const look = await pcLook(pg, 'e2');
  const pass = look.幅 === AUTO && look.高さ === AUTO;
  return { pass, d: { 幅: look.幅 === undefined ? null : look.幅, 高さ: look.高さ === undefined ? null : look.高さ } };
}

// 12 レイヤーで選ぶと見える所まで動く: 欄の行を押すと、深い所の物が真ん中の見える所に入る
function rowCenterFn() {
  const r = document.querySelector('.v4t-row[data-id="e11"]').getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
async function insideStage(pg, id) {
  const st = await stageInfo(pg);
  const t = await truthRect(pg, id);
  return t.x >= st.l && t.x + t.w <= st.r && t.y >= st.t && t.y + t.h <= st.b;
}
async function f12(pg) {
  await prime(pg);
  await pg.ev('document.querySelector(".v4-stage").scrollTop = 0');
  await sleep(100);
  await pg.press('3', 'Digit3', 51, 1);
  await until(() => pg.ev('!!document.querySelector(\'.v4t-row[data-id="e11"]\')'), 5000);
  const before = await insideStage(pg, 'e11');
  const rc = await pg.ev('(' + rowCenterFn.toString() + ')()');
  await pg.click(rc.x, rc.y);
  await pg.waitFor("v4studio.selected() === 'e11'");
  await sleep(150);
  await settle(pg);
  const after = await insideStage(pg, 'e11');
  const sel = await pg.ev('v4studio.selected()');
  return { pass: !before && after && sel === 'e11', d: { 選ぶ前に見えていた: before, 選んだ後に見える所: after, 選んだ物: sel } };
}

// 13 右クリックの品書きが画面の外に出ない: 四隅で開き、はみ出し 0
function menuFn() {
  const e = document.querySelector('.v4-ctx');
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height, rows: e.querySelectorAll('.v4-ctx-row').length, iw: innerWidth, ih: innerHeight };
}
function overflowOf(m) {
  return Math.max(0, -m.x, -m.y, m.x + m.w - m.iw, m.y + m.h - m.ih);
}
async function f13(pg) {
  await prime(pg);
  const st = await stageInfo(pg);
  const corners = [['左上', st.l, st.t, 1, 1], ['右上', st.r, st.t, -1, 1], ['左下', st.l, st.b, 1, -1], ['右下', st.r, st.b, -1, -1]];
  const out = {};
  let shotDone = false;
  for (const cn of corners) {
    const name = cn[0];
    const spot = await findSpot(pg, cn);
    if (!spot) { out[name] = { 当たる所なし: true }; continue; }
    await pg.mouse('mouseMoved', spot.x, spot.y);
    await pg.mouse('mousePressed', spot.x, spot.y, { button: 'right', buttons: 2, clickCount: 1 });
    await pg.mouse('mouseReleased', spot.x, spot.y, { button: 'right', buttons: 0, clickCount: 1 });
    await sleep(150);
    const m = await pg.ev('(' + menuFn.toString() + ')()');
    if (m) {
      out[name] = { 物: spot.id, 開いた: true, はみ出し_px: overflowOf(m), 行数: m.rows, 位置: [round(m.x), round(m.y)] };
      if (!shotDone) { await pg.shot(path.join(SHOT, '右クリックの品書き.png')); shotDone = true; }
    } else out[name] = { 開いた: false };
    await pg.press('Escape', 'Escape', 27);
    await sleep(80);
  }
  const vals = Object.values(out);
  const cornersPass = vals.length === 4 && vals.every((v) => v.開いた && v.はみ出し_px === 0);
  // 区切り B のコード点検 中 6: 品書きの DOM(行を押すとその命令・使えない行は押せない・開いている間は Delete が効かない・Esc で閉じる)
  const dom = await menuDom(pg);
  out.品書きの中身 = dom.d;
  return { pass: cornersPass && dom.pass, d: out };
}
const KIDS_OF_E6 = "(() => { const f = (n) => n.id === 'e6' ? n : (n.子 || []).map(f).find(Boolean); return v4studio.site.read().ページ.map((p) => f(p.中身)).find(Boolean).子.length; })()";
const MENU_ITEMS = "[...document.querySelectorAll('.v4-ctx-item')].map((b) => { const r = b.getBoundingClientRect(); return { name: b.querySelector('.v4-ctx-name').textContent, disabled: b.disabled, x: r.left + r.width / 2, y: r.top + r.height / 2 }; })";
async function openMenuOn(pg, id) {
  const r = await truthRect(pg, id);
  const c = center(r);
  await pg.mouse('mouseMoved', c.x, c.y);
  await pg.mouse('mousePressed', c.x, c.y, { button: 'right', buttons: 2, clickCount: 1 });
  await pg.mouse('mouseReleased', c.x, c.y, { button: 'right', buttons: 0, clickCount: 1 });
  await sleep(150);
  return pg.ev(MENU_ITEMS);
}
async function menuDom(pg) {
  await pg.ev('v4studio.select(null)');
  await settle(pg);
  const n0 = await pg.ev(KIDS_OF_E6);
  const items = await openMenuOn(pg, 'e8');
  const dup = items.find((i) => i.name === NAMES.duplicate);
  const paste = items.find((i) => i.name === NAMES.paste);
  const copy = items.find((i) => i.name === NAMES.copy);
  const opened = items.length >= 11 && !!dup && !!paste && !!copy;
  // 使えない行(写しが無い時の「貼りつけ」)は押せない: 押しても何も変わらず、品書きは開いたまま
  if (paste) await pg.click(paste.x, paste.y);
  await sleep(120);
  const stillOpen = await pg.ev("!!document.querySelector('.v4-ctx')");
  const n1 = await pg.ev(KIDS_OF_E6);
  // 開いている間は Delete が効かない(選んでいる物は消えない)
  await pg.press('Delete', 'Delete', 46, 0);
  await sleep(120);
  const n2 = await pg.ev(KIDS_OF_E6);
  const openAfterDel = await pg.ev("!!document.querySelector('.v4-ctx')");
  // 行を押すと、その命令が動く(複製 → 子が 1 つ増え、品書きは閉じる)
  if (dup) await pg.click(dup.x, dup.y);
  await sleep(200);
  const n3 = await pg.ev(KIDS_OF_E6);
  const closedAfterClick = await pg.ev("!document.querySelector('.v4-ctx')");
  // Esc で閉じる(選びは変えない)
  const items2 = await openMenuOn(pg, 'e7');
  const open2 = items2.length >= 11;
  const sel2 = await pg.ev('v4studio.selected()');
  await pg.press('Escape', 'Escape', 27);
  await sleep(100);
  const closedByEsc = await pg.ev("!document.querySelector('.v4-ctx')");
  const sel3 = await pg.ev('v4studio.selected()');
  const d = { 開いた_11行以上: opened, 使えない貼りつけは押せない印: !!paste && paste.disabled, 押しても変わらず開いたまま: stillOpen && n1 === n0, 開いている間のDelete後の子の数: n2, Deleteで閉じない: openAfterDel, 複製を押した後の子の数: n3, 押すと閉じる: closedAfterClick, Escで閉じる: closedByEsc && open2, 選びはそのまま: sel2 === sel3 && !!sel2 };
  const pass = opened && !!paste && paste.disabled === true && stillOpen && n1 === n0 && n2 === n0 && openAfterDel && n3 === n0 + 1 && closedAfterClick && open2 && closedByEsc && sel2 === sel3 && !!sel2;
  return { pass, d };
}
// 角の近くで、物の上の点を探す(角から内側へ 4px ずつ)
async function findSpot(pg, cn) {
  const dx = cn[3];
  const dy = cn[4];
  for (let k = 4; k <= 80; k += 4) {
    const x = cn[1] + dx * k;
    const y = cn[2] + dy * k;
    const id = await pg.ev('v4studio.overlay.hit(' + x + ', ' + y + ')');
    if (id) return { x, y, id };
  }
  return null;
}

// 14 字を直した後、キーが工房に効く: 字を直して Esc → Ctrl+Z で元の字
async function f14(pg) {
  await prime(pg);
  const orig = await textOf(pg, 'e3');
  const c = center(await truthRect(pg, 'e3'));
  await dbl(pg, c.x, c.y);
  const opened = await until(() => pg.fev("!!document.querySelector('.editing')"), 8000);
  await pg.fev("(() => { const e = document.querySelector('.e3'); const r = document.createRange(); r.selectNodeContents(e); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; })()");
  await pg.commit('新しい字です');
  await pg.press('Escape', 'Escape', 27);
  const saved = await until(async () => (await textOf(pg, 'e3')) === '新しい字です', 8000);
  await settle(pg);
  const editing = await pg.ev('v4studio.textEditing');
  const focusP = await pg.ev('document.activeElement && document.activeElement.tagName');
  const focusW = await pg.fev('document.activeElement && document.activeElement.tagName');
  await pg.press('z', 'KeyZ', 90, 2);
  const back = await until(async () => (await textOf(pg, 'e3')) === orig, 3000);
  const after = await textOf(pg, 'e3');
  const pass = opened && saved && !editing && back && pg.errors.length === 0;
  return { pass, d: { 直した字: saved, 直し後の編集中: editing, 前の字: orig, 戻した後: after, 戻す時のキーの的_親: focusP, 戻す時のキーの的_窓: focusW, エラー: pg.errors.slice(0, 2) } };
}

// 15 戻した後に選んでいる物: 残っていればその物・消えていれば親
async function f15(pg) {
  await prime(pg);
  await selectItem(pg, 'e4');
  const p0 = await pcPlace(pg, 'e4');
  await pg.press('ArrowRight', 'ArrowRight', 39, 0);
  await sleep(80);
  const moved = await pcPlace(pg, 'e4');
  await pg.press('z', 'KeyZ', 90, 2);
  await settle(pg);
  const selA = await pg.ev('v4studio.selected()');
  const backA = JSON.stringify(await pcPlace(pg, 'e4')) === JSON.stringify(p0);
  await pg.press('d', 'KeyD', 68, 2);
  await sleep(120);
  const copy = await pg.ev('v4studio.selected()');
  await pg.press('z', 'KeyZ', 90, 2);
  await settle(pg);
  const selB = await pg.ev('v4studio.selected()');
  const movedOk = !!moved && JSON.stringify(moved) !== JSON.stringify(p0);
  const pass = movedOk && selA === 'e4' && backA && !!copy && copy !== 'e4' && selB === 'e2';
  return { pass, d: { 矢印で動いた: movedOk, '戻した後に選んでいた物(残る)': selA, '複製した後に選んでいた物': copy, '複製を戻した後に選んでいた物(親)': selB } };
}

// 画面を 4 枚撮る(幅 1280)
async function shots(cdp, base, id) {
  await withPage(cdp, base, id, async (pg) => {
    await settle(pg);
    R.測り.撮った幅 = await pg.ev('innerWidth');
    await pg.shot(path.join(SHOT, '開いた直後.png'));
    await selectItem(pg, 'e4');
    await pg.shot(path.join(SHOT, '物を選んだ時.png'));
    await pg.ev("document.getElementById('v4-plus').click()");
    await sleep(300);
    await settle(pg);
    await pg.shot(path.join(SHOT, '左の足すを開いた時.png'));
  });
}

// ---------- 全体 ----------
const ITEMS = [
  ['1 乗せると細い枠(100ms 以内)', f1],
  ['2 引き始めのあそび(3px は動かず・5px は動く)', f2],
  ['3 端へ引くと自動スクロール(端から 40px 以内で 1 秒に 200px 以上)', f3],
  ['4 入る線がすぐ出る(動かしてから 50ms 以内)', f4],
  ['5 引いている間のカーソルの形(動かす=つかむ・つまみ=向きの矢印)', f5],
  ['6 Esc で引くのを取り消す(site.json の差 0)', f6],
  ['7 吸いつく線(5px 以内で出る・Ctrl で出ない)', f7],
  ['8 Shift で一方向(曲がった向きの動き 0)', f8],
  ['9 つまみの当たり(見た目 8px・当たり 12px)', f9],
  ['10 大きさの数の札(引いている間ずっと出る・欄と同じ)', f10],
  ['11 つまみのダブルクリックで自動', f11],
  ['12 レイヤーで選ぶと見える所まで動く', f12],
  ['13 右クリックの品書きが画面の外に出ない(四隅で開いてはみ出し 0)', f13],
  ['14 字を直した後、Ctrl+Z が工房の戻す', f14],
  ['15 戻した後に選んでいる物(残っていればその物・消えていれば親)', f15],
];
async function runOne(cdp, base, id, item) {
  let r = null;
  try {
    r = await withPage(cdp, base, id, item[1]);
  } catch (e) {
    const msg = String((e && e.message) || e).slice(0, 300);
    r = { pass: false, d: { 例外: msg } };
  }
  ok(item[0], r.pass, r.d);
}
async function runAll(base, id, br) {
  for (const item of ITEMS) await runOne(br.cdp, base, id, item);
  await shots(br.cdp, base, id);
}
async function main() {
  const pub = path.join(TMP, 'pub');
  fs.cpSync(PUB, pub, { recursive: true });
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  const id = feelSite(app);
  const br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
  R.ブラウザ = br.version;
  try {
    await runAll(base, id, br);
  } finally {
    await closeBrowser(br);
    await app.stop();
  }
}
function cleanTmp() {
  const opt = { workDir: ROOT, maxEntries: 5000 };
  try { safeCleanTmp(TMP, opt); } catch (e) { console.log('掃除できませんでした(あとで片づけてください): ' + TMP + ' ' + String(e.message || e).slice(0, 120)); }
}
function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-feel-browser-result.json'), JSON.stringify(R, null, 2));
  cleanTmp();
  const items = Object.values(R.項目);
  const bad = items.filter((x) => !x.pass).length;
  console.log('\n通った ' + (items.length - bad) + ' / 全部 ' + items.length);
  process.exit(code || (bad ? 1 : 0));
}
main().then(() => finish(0), (e) => { console.log('× 台本が止まった ' + String((e && e.message) || e).slice(0, 300)); finish(1); });
