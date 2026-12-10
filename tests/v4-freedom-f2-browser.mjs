// 自由度 F2 の本物のブラウザの確かめ(Chrome を頭なしで動かす。この PC の中・127.0.0.1 だけ)
// 置いた物(「並ぶ」の物)を、自由モードで好きな所へ動かす・別の箱へも入る。並びモードでは順番だけ。
// 動かし方: flock 出力/_tmp/browser.lock node tests/v4-freedom-f2-browser.mjs      (1 本ずつ。ほかの台本と同時に動かさない)
// 外へは通信しない。サーバーは空き番号(port 0)。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 正しい答えは、窓の中の本物の位置(窓の側で getBoundingClientRect)から取る。待ちは「状態」で待つ。
// F1(動かし方の切りかえ)が無い時は、その項目を落とす(F1 を壊しても通ってしまわないため。点検の直し G-3)。
// 書き先: 出力/_tmp/v4free2-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-freedom-f2/(画面撮り)・出力/_tmp/v4-freedom-f2-browser-result.json
// 自己確かめ: 環境変数 V4_F2_PUBLIC で、見る public/ を 出力/_tmp/ の下の写しに変えられる(わざと壊した写しで落ちるかを見る)。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { checkSite } from '../public/shared/model.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `v4free2-${process.pid}`);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-freedom-f2');
const PUB = process.env.V4_F2_PUBLIC && path.resolve(process.env.V4_F2_PUBLIC).startsWith(path.join(ROOT, '出力', '_tmp') + path.sep)
  ? path.resolve(process.env.V4_F2_PUBLIC) : path.join(ROOT, 'public');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {} };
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
  return site.id;
}
const PAD = { 並び: '縦', すき間: 16, 内余白: [24, 24, 24, 24] };
// 見本 1(背の高い箱): 箱 e2(高さ 600・横並び)の中に 並ぶ文字 e3・e4。箱の下に 文字 e7
function tallSite(app) {
  return makeSite(app, '背の高い箱', (s) => {
    s.ページ[0].中身 = BOX('e1', [
      BOX('e2', [T('e3', 'AAAAAAAAAA'), T('e4', 'BBBBBBBBBB')], { 並び: '横', すき間: 16, 高さ: 600, 内余白: [0, 0, 0, 0] }),
      T('e7', 'CCCCCCCCCC'),
    ], PAD);
  });
}
// 見本 2(箱がいくつか): 横並びの箱 e2(中身に合わせる)に e3・e4 / 高さ 200 の箱 e5 に e6 / 文字 e7 / 文字 e8
function nestSite(app) {
  return makeSite(app, '箱がいくつか', (s) => {
    s.ページ[0].中身 = BOX('e1', [
      BOX('e2', [T('e3', 'AAAAAAAAAA'), T('e4', 'BBBBBBBBBB')], { 並び: '横', すき間: 16, 内余白: [0, 0, 0, 0] }),
      BOX('e5', [T('e6', 'in the box')], { 高さ: 200, 内余白: [0, 0, 0, 0] }),
      T('e7', 'CCCCCCCCCC'),
      T('e8', 'DDDDDDDDDD'),
    ], PAD);
  });
}
// 見本 3(自由の物): 高さ 300 の箱 e2 の中に 自由の文字 e3(60, 40) / 高さ 200 の箱 e5 に e6
function freeSite(app) {
  return makeSite(app, '自由の物', (s) => {
    s.ページ[0].中身 = BOX('e1', [
      BOX('e2', [FREE('e3', 'AAAAAAAAAA', 60, 40)], { 高さ: 300, 内余白: [0, 0, 0, 0] }),
      BOX('e5', [T('e6', 'in the box')], { 高さ: 200, 内余白: [0, 0, 0, 0] }),
    ], PAD);
  });
}

// 見本 4(空の箱): 横並びの箱 e5(内余白 0)の中に、中身の無い箱 e2(内余白 20 で 40×40 くらいに見える)と文字 e3 / 文字 e7
// (幅が 1024 より大きい px は 100% になる決まり(render.mjs の H4)なので、幅いっぱいの箱は使わない)
function emptySite(app) {
  return makeSite(app, '空の箱', (s) => {
    s.ページ[0].中身 = BOX('e1', [
      BOX('e5', [BOX('e2', [], { 内余白: [20, 20, 20, 20] }), T('e3', 'AAAAAAAAAA')], { 並び: '横', すき間: 16, 内余白: [0, 0, 0, 0] }),
      T('e7', 'CCCCCCCCCC'),
    ], PAD);
  });
}

// ---------- ブラウザの 1 画面 ----------
async function openShell(cdp, base, id, width, height, extra = '') {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const kids = [], errors = [];
  const h = (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Target.attachedToTarget') kids.push({ sessionId: p.sessionId, type: p.targetInfo.type });
    else if (m.method === 'Runtime.exceptionThrown') errors.push('例外 ' + String((p.exceptionDetails.exception || {}).description || p.exceptionDetails.text).slice(0, 200));
    else if (m.method === 'Log.entryAdded' && p.entry.level === 'error' && !String(p.entry.text).startsWith('Failed to load resource')) errors.push('ログ ' + String(p.entry.text).slice(0, 160));
  };
  cdp.handlers.push(h);
  await S('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  for (const d of ['Page', 'Runtime', 'Log']) await S(d + '.enable');
  await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setFocusEmulationEnabled', { enabled: true });
  await S('Page.navigate', { url: `${base}/v4/?site=${id}${extra}` });
  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('評価の失敗: ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text));
    return r.result.value;
  };
  // 窓の中(別のプロセスの iframe)で評価する
  const fev = async (expr) => {
    const k = [...kids].reverse().find((x) => x.type === 'iframe');
    if (!k) throw new Error('窓の中に入れません');
    const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, k.sessionId);
    if (r.exceptionDetails) throw new Error('窓の評価の失敗: ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text));
    return r.result.value;
  };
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
  const mouse = (type, x, y, o = {}) => S('Input.dispatchMouseEvent', { type, x, y, button: o.button || 'none', buttons: o.buttons || 0, clickCount: o.clickCount || 0, modifiers: o.mods || 0 });
  const click = async (x, y, mods = 0) => {
    await mouse('mouseMoved', x, y, { mods });
    await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1, mods });
    await mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: 1, mods });
  };
  const shot = async (file) => { const r = await S('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } };
  await waitFor('!!(window.v4studio && window.v4studio.overlay)');
  const key = (type, k, code, vk) => S('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk });
  return { ev, fev, waitFor, mouse, click, shot, close, errors, key };
}

// 窓の測りと窓の置き場所が落ち着くまで待つ(絵・字の形が読めて、測る手紙が増えず、縮めと窓の四角が動かなくなる。状態で見る)
async function settle(pg) {
  await pg.waitFor('!!(v4studio.canvas.測り() && v4studio.overlay.live())');
  let last = '', same = 0;
  for (let i = 0; i < 100 && same < 4; i++) {
    const m = await pg.ev('(() => { const m = v4studio.canvas.測り(); const f = document.querySelector(".canvas-frame").getBoundingClientRect(); return m ? [m.rev, m.seq, f.left, f.top, f.width, f.height, v4studio.width().zoom].join(":") : ""; })()');
    if (m === last && m !== '') same++; else { same = 0; last = m; }
    await sleep(60);
  }
}
// 欄を開いて、白い画面を縮める(真ん中が狭くなる。欄に中身は入れない)
async function openPanes(pg) {
  await pg.ev(`(() => { const s = v4studio; s.left.add('add', document.createElement('div')); s.right.add('look', document.createElement('div')); s.left.open('add'); s.right.open('look'); return true; })()`);
  await sleep(300);
}
// 1 つ選んで右の欄を開いてから測る(選ぶと右の欄が開いて真ん中が狭くなり、縮めが変わる。そのあとの形で確かめる)
async function prime(pg) {
  await settle(pg);
  await pg.ev(`v4studio.select('e2')`);
  await sleep(100);
  await settle(pg);
  await pg.ev(`v4studio.select(null)`);
  await settle(pg);
}
const zoomNow = (pg) => pg.ev('v4studio.width().zoom');

// 本物の窓の中の位置(窓の側で測る)→ 親の画面の座標。縮めは、窓の外形の大きさ ÷ 窓の中の幅
async function truthRect(pg, cls) {
  const inner = await pg.fev(`(() => { const e = document.querySelector('.${cls}'); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; })()`);
  if (!inner) throw new Error('窓の中に ' + cls + ' が無い');
  const f = await pg.ev(`(() => { const f = document.querySelector('.canvas-frame'); const r = f.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, iw: f.offsetWidth }; })()`);
  const s = f.w / f.iw;
  return { x: f.l + inner.l * s, y: f.t + inner.t * s, w: inner.w * s, h: inner.h * s, s };
}
// ---------- 動かす道具 ----------
const round = (n) => Math.round(n * 10) / 10;
const placeNow = (pg, id) => pg.ev(`(() => { const f = (n) => n.id === '${id}' ? n : (n.子 || []).map(f).find(Boolean); const e = f(v4studio.site.read().ページ[0].中身); const p = (e.見た目 || {}).pc || {}; return p.置く所 || null; })()`);
const siteText = (pg) => pg.ev(`JSON.stringify(v4studio.site.read())`);
const center = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
// 押して → 少しずつ動かして → (離す)。dx・dy は押した点からの距離(画面の px)
async function dragBy(pg, from, dx, dy, { mods = 0, relMods = mods, release = true, steps = 6 } = {}) {
  if (![from.x, from.y, dx, dy].every(Number.isFinite)) throw new Error('座標が数でない ' + JSON.stringify([from, dx, dy]));
  await pg.mouse('mouseMoved', from.x, from.y, { mods });
  await pg.mouse('mousePressed', from.x, from.y, { button: 'left', buttons: 1, clickCount: 1, mods });
  for (let i = 1; i <= steps; i++) {
    await pg.mouse('mouseMoved', from.x + (dx * i) / steps, from.y + (dy * i) / steps, { buttons: 1, mods });
    await sleep(25);
  }
  if (release) await pg.mouse('mouseReleased', from.x + dx, from.y + dy, { button: 'left', buttons: 0, clickCount: 1, mods: relMods });
}


// ---------- 道具 ----------
const parentOf = (pg, id) => pg.ev(`(() => { const f = (n, p) => n.id === '${id}' ? p : (n.子 || []).map((c) => f(c, n.id)).find((x) => x !== undefined && x !== null); return f(v4studio.site.read().ページ[0].中身, null) || null; })()`);
const viewOf = (pg, id) => pg.ev(`(() => { const f = (n) => n.id === '${id}' ? n : (n.子 || []).map(f).find(Boolean); const e = f(v4studio.site.read().ページ[0].中身); return e.見た目 || null; })()`);
const orderOf = (pg, id) => pg.ev(`(() => { const f = (n) => n.id === '${id}' ? n : (n.子 || []).map(f).find(Boolean); return (f(v4studio.site.read().ページ[0].中身).子 || []).map((c) => c.id).join(','); })()`);
const hasFree = (pg, w) => pg.ev(`(() => { const hit = []; const walk = (n) => { const v = (n.見た目 || {})['${w}']; if (v && v.位置 === '自由') hit.push(n.id); (n.子 || []).forEach(walk); }; walk(v4studio.site.read().ページ[0].中身); return hit; })()`);
const hasF1 = (pg) => pg.ev(`typeof v4studio.setMoveMode === 'function' && typeof v4studio.moveMode === 'function'`);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const stageDelta = (r1, r0) => ({ dx: (r1.x - r0.x) / r0.s, dy: (r1.y - r0.y) / r0.s });
const ALT = 1;

// ---------- ① 自由モード: 縦・横に 200px(縮め 100% と 約 50%)・自由になる・戻す 1 回・Esc・あそび ----------
async function t1drag(cdp, base, id) {
  for (const small of [false, true]) {
    const pg = await openShell(cdp, base, id, small ? 1040 : 1900, 1200);
    if (small) await openPanes(pg);
    await prime(pg);
    const f1 = await hasF1(pg);
    const zoom = await zoomNow(pg);
    const mode = f1 ? await pg.ev('v4studio.moveMode()') : 'F1 無し';
    const start = await siteText(pg);
    const label = `縮め ${Math.round(zoom * 100)}%`;
    const t0 = await truthRect(pg, 'e3');
    // 縦に stage の 200px(画面では 200 × 縮め)
    await dragBy(pg, center(t0), 0, 200 * zoom, { release: false });
    await sleep(120);
    if (!small) await pg.shot(path.join(SHOT, '引いている途中.png'));
    await pg.mouse('mouseReleased', center(t0).x, center(t0).y + 200 * zoom, { button: 'left', buttons: 0, clickCount: 1 });
    await settle(pg);
    const t1 = await truthRect(pg, 'e3');
    const dv = stageDelta(t1, t0);
    const view = await viewOf(pg, 'e3');
    const parent = await parentOf(pg, 'e3');
    if (!small) await pg.shot(path.join(SHOT, '離した後.png'));
    const freeOk = !!(view && view.pc && view.pc.位置 === '自由');
    ok(`F2-1 自由モード: 並ぶ文字を縦に 200px 引く → 窓の中の上が 200±2 増える・「位置: 自由」(${label})`,
      f1 && near(dv.dy, 200, 2) && near(dv.dx, 0, 2) && freeOk && mode === 'free' && (small ? zoom < 0.75 : zoom === 1),
      f1 ? { 縮め: Math.round(zoom * 1000) / 1000, 動いた_stage: [round(dv.dx), round(dv.dy)], 位置: view && view.pc, 親: parent, 動かし方: mode, エラー: pg.errors.slice(0, 2) } : { 'F1 が無い(setMoveMode・moveMode)': true });
    if (!f1) { await pg.close(); continue; }
    // 戻す 1 回 = 元の形(差 0)
    await pg.ev('v4studio.undo()');
    await settle(pg);
    const undone = (await siteText(pg)) === start;
    const canUndo2 = await pg.ev('v4studio.canUndo()');
    // 横に 200px
    const t2 = await truthRect(pg, 'e3');
    await dragBy(pg, center(t2), 200 * zoom, 0);
    await settle(pg);
    const t3 = await truthRect(pg, 'e3');
    const dh = stageDelta(t3, t2);
    ok(`F2-1 自由モード: 横に 200px 引く → 窓の中の左が 200±2 増える・戻す 1 回で差 0(${label})`,
      near(dh.dx, 200, 2) && near(dh.dy, 0, 2) && undone && canUndo2 === false,
      { 縮め: Math.round(zoom * 1000) / 1000, 動いた_stage: [round(dh.dx), round(dh.dy)], 戻して差0: undone, 戻す残り: canUndo2, エラー: pg.errors.slice(0, 2) });
    if (small) { await pg.close(); continue; }
    // Esc で差 0・3px では動かない・5px 以上は動く
    await pg.ev('v4studio.undo()');
    await settle(pg);
    const s0 = await siteText(pg);
    const t4 = await truthRect(pg, 'e3');
    await dragBy(pg, center(t4), 0, 160, { release: false });
    await pg.key('keyDown', 'Escape', 'Escape', 27);
    await pg.key('keyUp', 'Escape', 'Escape', 27);
    await pg.mouse('mouseReleased', center(t4).x, center(t4).y + 160, { button: 'left', buttons: 0, clickCount: 1 });
    await settle(pg);
    const escOk = (await siteText(pg)) === s0 && (await pg.ev('v4studio.canUndo()')) === false;
    await dragBy(pg, center(t4), 3, 0, { steps: 3 });
    await sleep(150);
    const slop = (await siteText(pg)) === s0;
    ok('F2-1 Esc で site.json の差 0・3px 引いても動かない', escOk && slop, { Esc差0: escOk, 三px動かず: slop, エラー: pg.errors.slice(0, 2) });
    await pg.close();
  }
}

// ---------- ② 箱の外(根)へ出す・別の箱の子になる・中身の下端より 300px 下 ----------
async function t2boxes(cdp, base, id) {
  const pg = await openShell(cdp, base, id, 1900, 1500);
  await prime(pg);
  if (!(await hasF1(pg))) { ok('F2-2 別の箱・根へ出す(F1 が無い)', false, { 'F1 が無い': true }); await pg.close(); return; }
  const start = await siteText(pg);
  const z = await zoomNow(pg);
  // 横並びの箱 e2 の中の e4 を、箱の外(根の上の文字 e7 の上)へ → 親が根 e1
  const e4 = await truthRect(pg, 'e4'), e7 = await truthRect(pg, 'e7');
  const to7 = center(e7);
  await dragBy(pg, center(e4), to7.x - center(e4).x, to7.y - center(e4).y);
  await settle(pg);
  const p1 = await parentOf(pg, 'e4');
  await pg.shot(path.join(SHOT, '箱の外へ出した.png'));
  await pg.ev('v4studio.undo()');
  await settle(pg);
  const back = (await siteText(pg)) === start;
  // 別の箱 e5 の上で離す → e5 の子
  const e4b = await truthRect(pg, 'e4'), e5 = await truthRect(pg, 'e5');
  await dragBy(pg, center(e4b), center(e5).x - center(e4b).x, center(e5).y - center(e4b).y);
  await settle(pg);
  const p2 = await parentOf(pg, 'e4');
  const v2 = await viewOf(pg, 'e4');
  ok('F2-2 横並びの箱の中の物を、下へ引いて箱の外(根)へ出せる・別の箱の上で離すとその箱の子になる',
    p1 === 'e1' && back && p2 === 'e5' && !!(v2 && v2.pc && v2.pc.位置 === '自由'),
    { 外へ_親: p1, 戻して差0: back, 別の箱_親: p2, 縮め: z, 見た目: v2, エラー: pg.errors.slice(0, 2) });
  // 中身の下端より 300px 下へ置ける(根の高さが伸びる)
  await pg.ev('v4studio.undo()');
  await settle(pg);
  const s1 = await siteText(pg);
  const root0 = await truthRect(pg, 'e1'), t0 = await truthRect(pg, 'e8');
  const bottom0 = root0.y + root0.h;
  const wantBottom = bottom0 + 300 * z;                 // 物の下端を、根の下端より 300 下へ
  const dy = wantBottom - (t0.y + t0.h);
  await dragBy(pg, center(t0), 0, dy);
  await settle(pg);
  const t1 = await truthRect(pg, 'e8'), root1 = await truthRect(pg, 'e1');
  const below = ((t1.y + t1.h) - bottom0) / z;
  const grew = (root1.h - root0.h) / z;
  await pg.shot(path.join(SHOT, '下端より下へ.png'));
  await pg.ev('v4studio.undo()');
  await settle(pg);
  const back2 = (await siteText(pg)) === s1;
  ok('F2-3 中身の下端より 300px 下へ置ける(物の下端が 300±2 下・根の高さが伸びる・戻す 1 回で元)',
    near(below, 300, 2) && grew >= 295 && back2, { 下端より下_stage: round(below), 根の伸び_stage: round(grew), 戻して差0: back2, エラー: pg.errors.slice(0, 2) });
  await pg.close();
}

// ---------- ③ 並びモード: 順番だけ・Alt で離すと自由 ----------
async function t3flow(cdp, base, id) {
  const pg = await openShell(cdp, base, id, 1900, 1500);
  await prime(pg);
  if (!(await hasF1(pg))) { ok('F2-4 並びモード(F1 が無い)', false, { 'F1 が無い': true }); await pg.close(); return; }
  await pg.ev('v4studio.setMoveMode("flow")');
  await sleep(80);
  const mode = await pg.ev('v4studio.moveMode()');
  const start = await siteText(pg);
  // e8 を e7 の上半分へ → 順番が変わる(位置は並ぶのまま)
  const e8 = await truthRect(pg, 'e8'), e7 = await truthRect(pg, 'e7');
  await dragBy(pg, center(e8), 0, (e7.y + 2) - center(e8).y);
  await settle(pg);
  const order = await orderOf(pg, 'e1');
  const v8 = await viewOf(pg, 'e8');
  const reorder = order.indexOf('e8') < order.indexOf('e7') && v8 === null;
  await pg.ev('v4studio.undo()');
  await settle(pg);
  // 並びのまま e4 を 箱 e5 の中へ(順番・入れ先は今までどおり。位置は並ぶ)
  // Alt で離す → 自由
  const e8b = await truthRect(pg, 'e8');
  await dragBy(pg, center(e8b), 120 * (await zoomNow(pg)), 60 * (await zoomNow(pg)), { relMods: ALT });
  await settle(pg);
  const v8b = await viewOf(pg, 'e8');
  const freeAlt = !!(v8b && v8b.pc && v8b.pc.位置 === '自由');
  ok('F2-4 並びモード: 順番だけ変わり(位置は並ぶのまま)・Alt を押して離すと自由になる', mode === 'flow' && reorder && freeAlt,
    { 動かし方: mode, 順番: order, 位置_並び: v8 === null, Alt後: v8b && v8b.pc, エラー: pg.errors.slice(0, 2) });
  await pg.close();
}

// ---------- ④ もう自由の物: 自由モードでは別の箱へ・並びモードでは箱から出ない ----------
async function t4free(cdp, base, id) {
  const pg = await openShell(cdp, base, id, 1900, 1500);
  await prime(pg);
  if (!(await hasF1(pg))) { ok('F2-5 もう自由の物(F1 が無い)', false, { 'F1 が無い': true }); await pg.close(); return; }
  const start = await siteText(pg);
  await pg.ev('v4studio.setMoveMode("flow")');
  await sleep(80);
  const e3 = await truthRect(pg, 'e3'), e5 = await truthRect(pg, 'e5');
  await dragBy(pg, center(e3), 0, center(e5).y - center(e3).y);
  await settle(pg);
  const pFlow = await parentOf(pg, 'e3');
  await pg.ev('v4studio.undo()');
  await settle(pg);
  const restored = (await siteText(pg)) === start;
  await pg.ev('v4studio.setMoveMode("free")');
  await sleep(80);
  const e3b = await truthRect(pg, 'e3'), e5b = await truthRect(pg, 'e5');
  await dragBy(pg, center(e3b), center(e5b).x - center(e3b).x, center(e5b).y - center(e3b).y);
  await settle(pg);
  const pFree = await parentOf(pg, 'e3');
  const v3 = await viewOf(pg, 'e3');
  // 箱をまたいだ 1 回は、戻す 1 回で元の形(差 0)に戻る(点検の直し G-4)
  await pg.ev('v4studio.undo()');
  await settle(pg);
  const undoneCross = (await siteText(pg)) === start;
  const canUndoCross = await pg.ev('v4studio.canUndo()');
  ok('F2-5 もう自由の物: 並びモードでは箱から出ない(親 e2 のまま)・自由モードでは別の箱 e5 へ入る・戻す 1 回で元の形(差 0)',
    pFlow === 'e2' && restored && pFree === 'e5' && !!(v3 && v3.pc && v3.pc.位置 === '自由') && undoneCross && canUndoCross === false,
    { 並びモード_親: pFlow, 自由モード_親: pFree, 見た目: v3, 戻して差0: undoneCross, 戻す残り: canUndoCross, エラー: pg.errors.slice(0, 2) });
  await pg.close();
}

// ---------- ⑤ タブレット・スマホの幅: 自由が差分にも PC にも入らない。ふつうに引くと並びとして順番が変わる・Alt で離しても自由にならない ----------
async function t5narrow(cdp, base, id) {
  for (const kind of ['tablet', 'phone']) {
    const label = kind === 'tablet' ? 'タブレット' : 'スマホ';
    const pg = await openShell(cdp, base, id, 1900, 1500);
    await prime(pg);
    if (!(await hasF1(pg))) { ok(`F2-6 ${label}の幅(F1 が無い)`, false, { 'F1 が無い': true }); await pg.close(); return; }
    await pg.ev(`v4studio.setWidth("${kind}")`);
    await settle(pg);
    const mode = await pg.ev('v4studio.moveMode()');
    const z = await zoomNow(pg);
    const start = await siteText(pg);
    const order0 = await orderOf(pg, 'e2');
    // (a) ふつうに引く: e3 を e4 の右側へ → 順番が変わる(並びとして働いた)・自由の値はどこにも入らない
    const e3 = await truthRect(pg, 'e3'), e4 = await truthRect(pg, 'e4');
    await dragBy(pg, center(e3), (e4.x + e4.w - 4) - center(e3).x, (e4.y + e4.h / 2) - center(e3).y);
    await settle(pg);
    const orderA = await orderOf(pg, 'e2');
    const freeA = [await hasFree(pg, 'tablet'), await hasFree(pg, 'phone'), await hasFree(pg, 'pc')];
    await pg.ev('v4studio.undo()');
    await settle(pg);
    const backA = (await siteText(pg)) === start;
    // (b) Alt を押して離す: 自由にならない(Alt は PC の幅だけ。並びの動きのまま)
    const e3b = await truthRect(pg, 'e3'), e4b = await truthRect(pg, 'e4');
    await dragBy(pg, center(e3b), (e4b.x + e4b.w - 4) - center(e3b).x, (e4b.y + e4b.h / 2) - center(e3b).y, { relMods: ALT });
    await settle(pg);
    const orderB = await orderOf(pg, 'e2');
    const freeB = [await hasFree(pg, 'tablet'), await hasFree(pg, 'phone'), await hasFree(pg, 'pc')];
    const noFreeA = freeA.every((x) => x.length === 0), noFreeB = freeB.every((x) => x.length === 0);
    ok(`F2-6 ${label}の幅: (a) ふつうに引くと順番が変わり、自由の値は差分にも PC にも入らない (b) Alt を押して離しても自由にならない`,
      mode === 'flow' && orderA !== order0 && noFreeA && backA && orderB !== order0 && noFreeB,
      { 動かし方: mode, 縮め: round(z), 順番_前: order0, 順番_a: orderA, 順番_b: orderB, 自由_a: freeA, 自由_b: freeB, 戻して差0: backA, エラー: pg.errors.slice(0, 2) });
    await pg.close();
  }
}

// ---------- ⑤b 空の箱(中身も大きさも無い並びの箱)を引いて自由にする: 大きさは引く前と同じ ----------
async function t5empty(cdp, base, id) {
  const pg = await openShell(cdp, base, id, 1900, 1500);
  await prime(pg);
  if (!(await hasF1(pg))) { ok('F2-8 空の箱を引く(F1 が無い)', false, { 'F1 が無い': true }); await pg.close(); return; }
  await pg.ev('v4studio.setMoveMode("free")');
  await sleep(80);
  const z = await zoomNow(pg);
  const b0 = await truthRect(pg, 'e2');
  const t7 = await truthRect(pg, 'e7');
  await dragBy(pg, center(b0), 0, (t7.y + t7.h + 30) - center(b0).y);
  await settle(pg);
  const b1 = await truthRect(pg, 'e2');
  const view = await viewOf(pg, 'e2');
  const w0 = b0.w / z, h0 = b0.h / z, w1 = b1.w / z, h1 = b1.h / z;
  ok('F2-8 空の箱(中身なし)を引いて自由にする → 窓の中の大きさが引く前と同じ(±2)・幅と高さが px で入る',
    !!(view && view.pc && view.pc.位置 === '自由') && near(w1, w0, 2) && near(h1, h0, 2) && h0 > 10 && typeof view.pc.幅 === 'number' && typeof view.pc.高さ === 'number',
    { 前: [round(w0), round(h0)], 後: [round(w1), round(h1)], 見た目: view && view.pc, エラー: pg.errors.slice(0, 2) });
  await pg.close();
}

// ---------- ⑥ 読むだけでは動かない ----------
async function t6readonly(cdp, base, id) {
  const pg = await openShell(cdp, base, id, 1900, 1200, '&' + encodeURIComponent('見るだけ') + '=1');
  await settle(pg);
  const start = await siteText(pg);
  const e3 = await truthRect(pg, 'e3');
  await dragBy(pg, center(e3), 0, 150);
  await sleep(200);
  const same = (await siteText(pg)) === start;
  ok('F2-7 読むだけ(?見るだけ=1)では動かない(site.json の差 0)', same, { 差0: same, エラー: pg.errors.slice(0, 2) });
  await pg.close();
}

// ---------- 全体 ----------
async function main() {
  if (!fs.existsSync(path.join(PUB, 'v4', 'move-free.js'))) { ok('F2 public/v4/move-free.js が無い', false, {}); return; }
  const pub = path.join(TMP, 'pub');
  fs.cpSync(PUB, pub, { recursive: true });
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  const tall = tallSite(app), nest = nestSite(app), fre = freeSite(app), emp = emptySite(app);
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    await t1drag(br.cdp, base, tall);
    await t2boxes(br.cdp, base, nest);
    await t3flow(br.cdp, base, nest);
    await t4free(br.cdp, base, fre);
    await t5narrow(br.cdp, base, tall);
    await t5empty(br.cdp, base, emp);
    await t6readonly(br.cdp, base, tall);
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-freedom-f2-browser-result.json'), JSON.stringify(R, null, 2));
  const opt = { workDir: ROOT, maxEntries: 5000 };
  for (let i = 0; i < 4; i++) {
    try { safeCleanTmp(TMP, opt); break; } catch (e) { if (i === 3) console.log('掃除できませんでした(あとで片づけてください): ' + TMP); else await sleep(2500); }
  }
  const items = Object.values(R.項目);
  const bad = items.filter((x) => !x.pass).length;
  console.log('\n通った ' + (items.length - bad) + ' / 全部 ' + items.length);
  process.exit(code || (bad ? 1 : 0));
}
main().then(() => finish(0), (e) => { console.log('× 台本が止まった ' + String((e && e.stack) || e).slice(0, 600)); finish(1); });
