// 第 4 版 単位 W8 の本物のブラウザの確かめ(Chrome を頭なしで動かす。この PC の中・127.0.0.1 だけ)
// W8-2: 自由の物を本物のマウスで引くと、左・上が引いた距離どおり(差 1px 以内。縮め 100% と 約 65%)・箱の外へ出ない・Esc で差 0・3px では動かない(5px で動く)・
//       引いた 1 回は戻す 1 回で元に戻る・5px 以内で兄弟の端に吸いつき赤い線が出る
// 動かし方: node tests/v4-move-free-browser.mjs      (1 本ずつ。ほかの台本と同時に動かさない)
// 外へは通信しない。サーバーは空き番号(port 0)。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 正しい答えは、窓の中の本物の位置(窓の側で getBoundingClientRect)から取る。待ちは「状態」で待つ。
// 書き先: 出力/_tmp/v4movefree-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-move-free/(画面撮り)・出力/_tmp/v4-move-free-browser-result.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { checkSite } from '../public/shared/model.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `v4movefree-${process.pid}`);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-move-free');
const PUB = process.env.V4_MOVEFREE_PUBLIC && path.resolve(process.env.V4_MOVEFREE_PUBLIC).startsWith(path.join(ROOT, '出力', '_tmp') + path.sep)
  ? path.resolve(process.env.V4_MOVEFREE_PUBLIC) : path.join(ROOT, 'public');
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
// 自由の見本: 高さ 300 の箱 e2 の中に、自由の文字 e3(60, 40)と e4(320, 140)。e5 は箱の外(並び)の文字
function freeSite(app) {
  return makeSite(app, '自由の見本', (s) => {
    s.ページ[0].中身 = BOX('e1', [
      BOX('e2', [FREE('e3', 'AAAAAAAAAA', 60, 40), FREE('e4', 'BBBBBBBBBB', 320, 140)], { 高さ: 300, 内余白: [0, 0, 0, 0] }),
      T('e5', 'CCCCCCCCCC'),
    ], PAD);
  });
}

// ---------- ブラウザの 1 画面 ----------
async function openShell(cdp, base, id, width, height) {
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
  await S('Page.navigate', { url: `${base}/v4/?site=${id}` });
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
  await ev('window.v4studio.setMoveMode("flow")'); // 動かし方は台本で決める(はじめは自由。並びの確かめは並びに切りかえる)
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
async function dragBy(pg, from, dx, dy, { mods = 0, release = true, steps = 6 } = {}) {
  await pg.mouse('mouseMoved', from.x, from.y, { mods });
  await pg.mouse('mousePressed', from.x, from.y, { button: 'left', buttons: 1, clickCount: 1, mods });
  for (let i = 1; i <= steps; i++) {
    await pg.mouse('mouseMoved', from.x + (dx * i) / steps, from.y + (dy * i) / steps, { buttons: 1, mods });
    await sleep(25);
  }
  if (release) await pg.mouse('mouseReleased', from.x + dx, from.y + dy, { button: 'left', buttons: 0, clickCount: 1, mods });
}
const CTRL = 2;

// ---------- W8-2: 引いた距離どおり(縮め 100% と 約 65%)・箱の外へ出ない・Esc・あそび・戻す 1 回 ----------
async function w8drag(cdp, base, id) {
  for (const mode of ['100', '65']) {
    const pg = await openShell(cdp, base, id, mode === '100' ? 1900 : 1446, 900);
    if (mode === '65') await openPanes(pg);
    await prime(pg);
    const zoom = await zoomNow(pg);
    const res = {};
    const start = await siteText(pg);
    const t0 = await truthRect(pg, 'e3');
    // (1) 引いた距離 = 動いた距離(Ctrl で吸いつきを止めて測る)
    await dragBy(pg, center(t0), 90, 55, { mods: CTRL });
    await settle(pg);
    const t1 = await truthRect(pg, 'e3');
    res.引いた = { 動いた: [round(t1.x - t0.x), round(t1.y - t0.y)], 期待: [90, 55] };
    const p1 = await placeNow(pg, 'e3');
    res.置く所 = p1;
    const d1 = Math.max(Math.abs(t1.x - t0.x - 90), Math.abs(t1.y - t0.y - 55));
    const placeOk = !!p1 && Math.abs(p1.左 - (60 + 90 / zoom)) <= 1 && Math.abs(p1.上 - (40 + 55 / zoom)) <= 1;
    // (2) 戻す 1 回で元(引いた 1 回 = 戻す 1 回)
    await pg.ev('v4studio.undo()');
    await settle(pg);
    const afterUndo = await siteText(pg);
    const undoOk = afterUndo === start;
    // (3) 箱の外へ出ない: 右下へ大きく引く → 物の外形が箱の中に収まり、右下の端に付く
    const t2 = await truthRect(pg, 'e3');
    const box = await truthRect(pg, 'e2');
    const vw = await pg.ev('innerWidth');
    await dragBy(pg, center(t2), vw - 5 - center(t2).x, 550);
    await settle(pg);
    const t3 = await truthRect(pg, 'e3');
    const inside = t3.x >= box.x - 1 && t3.y >= box.y - 1 && t3.x + t3.w <= box.x + box.w + 1 && t3.y + t3.h <= box.y + box.h + 1;
    const atCorner = Math.abs(t3.x + t3.w - (box.x + box.w)) <= 1.5 && Math.abs(t3.y + t3.h - (box.y + box.h)) <= 1.5;
    await pg.shot(path.join(SHOT, `右下の端_${mode}.png`));
    const t3b = await truthRect(pg, 'e3');
    await dragBy(pg, center(t3b), 3 - center(t3b).x, 3 - center(t3b).y);
    await settle(pg);
    const t4 = await truthRect(pg, 'e3');
    const p4 = await placeNow(pg, 'e3');
    const insideTL = Math.abs(t4.x - box.x) <= 1.5 && Math.abs(t4.y - box.y) <= 1.5 && p4 && p4.左 === 0 && p4.上 === 0;
    res.箱の外 = { 右下: inside && atCorner, 左上: !!insideTL };
    ok(`W8-2 本物のマウスで引くと、左・上が引いた距離どおり(差 1px 以内)・戻す 1 回で元・箱の外へ出ない(縮め ${Math.round(zoom * 100)}%)`,
      (mode === '100' ? zoom === 1 : zoom > 0.6 && zoom < 0.68) && d1 <= 1 && placeOk && undoOk && inside && atCorner && insideTL,
      { 縮め: Math.round(zoom * 1000) / 1000, 差: round(d1), ...res, 戻して元: undoOk, エラー: pg.errors.slice(0, 2) });
    await pg.close();
  }
}

async function w8esc(cdp, base, id) {
  const pg = await openShell(cdp, base, id, 1900, 900);
  await prime(pg);
  const start = await siteText(pg);
  const t0 = await truthRect(pg, 'e3');
  const c = center(t0);
  // Esc: 引いている途中(離す前)に押す → 差 0・戻す 0・離しても動かない
  await dragBy(pg, c, 120, 80, { release: false });
  const during = await pg.ev(`(() => { const b = document.querySelector('[data-ov=badge]'); return { 札: b && !b.hidden ? b.textContent : null, カーソル: document.body.style.cursor, 動いた: v4studio.canUndo() }; })()`);
  await pg.key('keyDown', 'Escape', 'Escape', 27);
  await pg.key('keyUp', 'Escape', 'Escape', 27);
  await pg.mouse('mouseReleased', c.x + 120, c.y + 80, { button: 'left', buttons: 0, clickCount: 1 });
  await settle(pg);
  const afterEsc = await siteText(pg);
  const canUndo = await pg.ev('v4studio.canUndo()');
  const t1 = await truthRect(pg, 'e3');
  ok('W8-2 引いている間は数の札とつかむ形のカーソル・Esc で取り消すと site.json の差 0(戻す履歴も増えない・窓の中の位置も元)',
    during.札 !== null && during.カーソル === 'grabbing' && during.動いた === true && afterEsc === start && canUndo === false && Math.abs(t1.x - t0.x) < 0.5 && Math.abs(t1.y - t0.y) < 0.5,
    { 引いている間: during, 差0: afterEsc === start, 戻せる: canUndo, エラー: pg.errors.slice(0, 2) });
  // あそび: 3px では動かない・5px で動く
  await dragBy(pg, c, 3, 0, { steps: 3, mods: CTRL });
  await sleep(150);
  const after3 = await siteText(pg);
  const slow3 = after3 === start && (await pg.ev('v4studio.canUndo()')) === false;
  await dragBy(pg, c, 5, 0, { steps: 5, mods: CTRL });
  await settle(pg);
  const p5 = await placeNow(pg, 'e3');
  ok('W8-2 あそび: 3px 引いても動かない(差 0・戻す 0)・5px 引くと動く(左 +5)', slow3 && !!p5 && p5.左 === 65 && p5.上 === 40, { 三px: slow3, 五px: p5, エラー: pg.errors.slice(0, 2) });
  await pg.close();
}

// ---------- W8-5: 兄弟の端に吸いつく(赤い線)・Ctrl で吸いつかない ----------
async function w8snap(cdp, base, id) {
  const pg = await openShell(cdp, base, id, 1900, 900);
  await prime(pg);
  const e4 = await truthRect(pg, 'e4'), box = await truthRect(pg, 'e2');
  const t0 = await truthRect(pg, 'e3');
  // e3 の左を、e4 の左(= 箱の左から 320)の 3px 手前まで: 左 = 317 になるよう、60 → 317 = +257
  await dragBy(pg, center(t0), 257, 0, { release: false });
  const line = await pg.ev(`(() => [...document.querySelectorAll('[data-ov=guide-line]')].filter((l) => !l.hidden).map((l) => { const r = l.getBoundingClientRect(); const a = getComputedStyle(l); return { w: r.width, h: r.height, kind: l.dataset.kind || null, bg: a.backgroundColor }; }))()`);
  await pg.mouse('mouseReleased', center(t0).x + 257, center(t0).y, { button: 'left', buttons: 0, clickCount: 1 });
  await settle(pg);
  const snapped = await placeNow(pg, 'e3');
  await pg.shot(path.join(SHOT, '吸いつく.png'));
  // 戻して、Ctrl で同じ距離 → 吸いつかない
  await pg.ev('v4studio.undo()');
  await settle(pg);
  const t1 = await truthRect(pg, 'e3');
  await dragBy(pg, center(t1), 257, 0, { mods: CTRL });
  await settle(pg);
  const free = await placeNow(pg, 'e3');
  void e4; void box;
  ok('W8-5 兄弟の端に 3px 手前で吸いつき(左 320)赤い線が出る・Ctrl を押すと吸いつかない(左 317)', !!snapped && snapped.左 === 320 && line.length >= 1 && !!free && free.左 === 317,
    { 吸いついた: snapped, 線: line, Ctrl: free, エラー: pg.errors.slice(0, 2) });
  await pg.close();
}

// ---------- 全体 ----------
async function main() {
  if (!fs.existsSync(path.join(PUB, 'v4', 'move-free.js'))) { ok('W8 public/v4/move-free.js が無い', false, {}); return; }
  const pub = path.join(TMP, 'pub');
  fs.cpSync(PUB, pub, { recursive: true });
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  const id = freeSite(app);
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    await w8drag(br.cdp, base, id);
    await w8esc(br.cdp, base, id);
    await w8snap(br.cdp, base, id);
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-move-free-browser-result.json'), JSON.stringify(R, null, 2));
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
