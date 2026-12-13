// F3 の台本: 左の欄のカードをクリック → 置くモード → 真ん中でクリックした所に置く(自由度 単位 D)。本物のマウスとキー。
// 動かし方: flock 出力/_tmp/browser.lock node tests/v4-freedom-f3-browser.mjs
// この PC の中(127.0.0.1)だけ・空き番号(0 番)・外へは通信しない。4800・4801・4910・8765・8820・8770・8807 には触れない。
// 待ちは「状態」で待つ(決まった時間だけ待たない。マウスの間の短い間は別)。
// 書き先: 出力/_tmp/v4f3-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-freedom-f3/(画面撮り)・出力/_tmp/v4-freedom-f3-browser-result.json
// 台本の自己確かめ: 環境変数 V4_TEST_PUBLIC で、見る public/ を 出力/_tmp/ の下の物に変えられる(わざと壊した写しで、台本が落ちるかを見るため)。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', 'v4f3-' + process.pid);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-freedom-f3');
const PUB_SRC = process.env.V4_TEST_PUBLIC && path.resolve(process.env.V4_TEST_PUBLIC).startsWith(path.join(ROOT, '出力', '_tmp') + path.sep) ? path.resolve(process.env.V4_TEST_PUBLIC) : path.join(ROOT, 'public');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {} };
const ok = (name, pass, detail) => { R.項目[name] = Object.assign({ pass: !!pass }, detail); console.log(pass ? '○' : '×', name, JSON.stringify(detail).slice(0, 700)); };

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
const Q_IDS = () => (JSON.stringify(window.v4studio.site.read()).match(/"id":"e\d+"/g) || []).map((s) => s.slice(6, -1));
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
  return { x: fr.left + px * s, y: fr.top + py * s, px, py };
};
// 画面の点 → 窓の中の点
const Q_TO_PAGE = (x, y) => { const f = document.querySelector('.canvas-frame'), fr = f.getBoundingClientRect(), s = fr.width / f.offsetWidth; return { x: fr.left + x * s, y: fr.top + y * s, px: x, py: y }; };
const Q_FROM_CLIENT = (x, y) => { const f = document.querySelector('.canvas-frame'), fr = f.getBoundingClientRect(), s = fr.width / f.offsetWidth; return { px: (x - fr.left) / s, py: (y - fr.top) / s }; };
const Q_RECT = (id) => {
  const m = window.v4studio.canvas['測り']();
  const cls = /^e[0-9]+$/.test(id) ? id : 'e-' + id;
  const it = m && m.items.find((i) => i[0] === cls);
  return it ? it.slice(1) : null;
};
const Q_CENTER = (sel) => { const b = document.querySelector(sel); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
const Q_PM = () => {
  const s = document.querySelector('.v4-place-surface');
  const sh = s && s.querySelector('[data-place="shape"]');
  return { 受け面: document.querySelectorAll('.v4-place-surface').length, 置く形: !!sh && !sh.hidden, 印: [...document.querySelectorAll('[aria-pressed="true"][data-add],[aria-pressed="true"][data-kit]')].map((b) => b.dataset.add || b.dataset.kit), 欄: window.v4studio.left.isOpen() };
};
const Q_TOP = () => document.getElementById('v4-stage').scrollTop;
const Q_SURFACE_AT = (x, y) => { const e = document.elementFromPoint(x, y); return e ? e.className + '|' + e.tagName : null; };

// ---------- 見本のサイト(長いページ) ----------
//  e1(根)─ e2(箱・色つき・高さ 220)─ e3(字) / e4(字) / e5(字) / e6(箱・高さ 1800)─ e7(字) / e8(字)
function makeSite(app) {
  const made = app.store.createSite('置くモードの試験');
  const file = path.join(app.store.siteDir(made.site.id), 'site.json');
  const site = JSON.parse(fs.readFileSync(file, 'utf8'));
  site.ページ[0].中身.子 = [
    { id: 'e2', 種類: 'box', 中身: {}, 見た目: { pc: { 背景: '#dce6fb', 内余白: [24, 24, 24, 24], 高さ: 220 } }, 子: [{ id: 'e3', 種類: 'text', 中身: { 字: '箱の中の字', 見出しの段: 'p' } }] },
    { id: 'e4', 種類: 'text', 中身: { 字: 'ページの字 1', 見出しの段: 'p' } },
    { id: 'e5', 種類: 'text', 中身: { 字: 'ページの字 2', 見出しの段: 'p' } },
    { id: 'e6', 種類: 'box', 中身: {}, 見た目: { pc: { 背景: '#eef0f5', 高さ: 1800 } }, 子: [{ id: 'e7', 種類: 'text', 中身: { 字: '長い箱の字', 見出しの段: 'p' } }] },
    { id: 'e8', 種類: 'text', 中身: { 字: '終わりの字', 見出しの段: 'p' } },
  ];
  fs.writeFileSync(file, JSON.stringify(site));
  return made.site.id;
}
// 深い見本: 箱 e2 の中に e3 … e8(8 段目)。e8 の中へ置くと 9 段目になって置けない。外に字 e9
function deepSite(app) {
  const made = app.store.createSite('深い箱の試験');
  const file = path.join(app.store.siteDir(made.site.id), 'site.json');
  const site = JSON.parse(fs.readFileSync(file, 'utf8'));
  let inner = { id: 'e8', 種類: 'box', 中身: {}, 見た目: { pc: { 背景: '#dce6fb', 高さ: 120 } }, 子: [] };
  for (let i = 7; i >= 2; i--) inner = { id: 'e' + i, 種類: 'box', 中身: {}, 見た目: { pc: { 内余白: [8, 8, 8, 8] } }, 子: [inner] };
  site.ページ[0].中身.子 = [inner, { id: 'e9', 種類: 'text', 中身: { 字: '深い箱の外の字', 見出しの段: 'p' } }];
  fs.writeFileSync(file, JSON.stringify(site));
  return made.site.id;
}
const sig = (el) => el.id + ':' + el['種類'] + (el['子'] && el['子'].length ? '(' + el['子'].map(sig).join(',') + ')' : '');
const rootOf = (site) => site['ページ'][0]['中身'];
const BASE_SIG = 'e1:box(e2:box(e3:text),e4:text,e5:text,e6:box(e7:text),e8:text)';
const findEl = (el, id) => { if (el.id === id) return el; for (const k of el['子'] || []) { const r = findEl(k, id); if (r) return r; } return null; };

// ---------- マウスとキー ----------
const mouse = (pg, type, x, y, mods = 0, extra = {}) => pg.S('Input.dispatchMouseEvent', { type, x, y, button: extra.button || (type === 'mouseMoved' && !extra.held ? 'none' : 'left'), buttons: type === 'mouseReleased' ? 0 : (extra.buttons || 1), clickCount: type === 'mouseMoved' ? 0 : 1, modifiers: mods });
async function click(pg, x, y) {
  await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await mouse(pg, 'mousePressed', x, y);
  await mouse(pg, 'mouseReleased', x, y);
}
const key = async (pg, k, mods = 0) => {
  await pg.S('Input.dispatchKeyEvent', { type: 'rawKeyDown', modifiers: mods, ...k });
  await pg.S('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: mods, ...k });
};
const ESC = { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 };
const CTRL_Z = { key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90 };
// カードに的(focus)を当てて Enter か Space
async function pressCard(pg, sel, which = 'Enter') {
  await pg.ev('document.querySelector(' + JSON.stringify(sel) + ').focus()');
  const k = which === 'Space' ? { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' } : { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' };
  await pg.S('Input.dispatchKeyEvent', { type: 'keyDown', ...k });
  await pg.S('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
}
const ADD = (k) => '[data-add="' + k + '"]';
const KIT = (k) => '.kp-card[data-kit="' + k + '"]';
// カードを本物のマウスでクリック → 置くモードに入るまで待つ
async function enter(pg, sel) {
  const c = await call(pg, Q_CENTER, sel);
  await click(pg, c.x, c.y);
  return pg.waitFor('document.querySelectorAll(".v4-place-surface").length === 1', 3000);
}
async function undoOnce(pg) {
  await pg.ev('document.getElementById("btn-undo").click()');
  await pg.waitFor(inPage(Q_SETTLED), 8000);
}
const settle = (pg) => pg.waitFor(inPage(Q_SETTLED), 8000);
const countIds = async (pg) => (await call(pg, Q_IDS)).length;
// 数が n になるまで待って、増えた id を返す
async function waitNew(pg, before, ms = 4000) {
  await pg.waitFor('(' + Q_IDS.toString() + ')().length >= ' + (before.length + 1), ms);
  await sleep(150);
  const now = await call(pg, Q_IDS);
  return { added: now.filter((i) => !before.includes(i)), total: now.length };
}
const hasMove = (pg) => pg.ev('typeof window.v4studio.moveMode === "function"');

// ---------- 場面 ----------
async function openShell(cdp, base, id, w, h, extra = '') {
  const pg = await openPage(cdp, base + '/v4/?site=' + id + extra, w, h);
  await pg.waitFor('!!(window.v4studio && window.v4studio.canvas && window.v4studio.canvas["測り"]())', 12000);
  await pg.ev('document.querySelector("[data-rail=add]").click()');
  await pg.waitFor('!!document.querySelector("[data-add=box]")', 6000);
  await settle(pg);
  await sleep(300);
  return pg;
}

// 自由モードで置く: 点と置いた物の左上の差(窓の中の本物の位置)
async function placeFree(pg, sel, target, label) {
  const before = await call(pg, Q_IDS);
  const ent = await enter(pg, sel);
  const st = await call(pg, Q_PM);
  const hitOK = await pg.ev(inPage(Q_SURFACE_AT, target.x, target.y));
  await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: target.x, y: target.y });
  await pg.waitFor('(() => { const s = document.querySelector(".v4-place-shape"); return !!s && !s.hidden; })()', 3000);
  const mid = await call(pg, Q_PM);
  if (label) await pg.shot(path.join(SHOT, label + '-placing.png'));
  const top0 = await pg.ev(inPage(Q_TOP));
  await click(pg, target.x, target.y);
  const n = await waitNew(pg, before);
  await settle(pg);
  const top1 = await pg.ev(inPage(Q_TOP));
  const id = n.added[0];
  const r = id ? await call(pg, Q_RECT, id) : null;
  const s = await call(pg, Q_SITE);
  const el = id ? findEl(rootOf(s), id) : null;
  const pc = el && el['見た目'] && el['見た目'].pc;
  const after = await call(pg, Q_PM);
  if (label) await pg.shot(path.join(SHOT, label + '-placed.png'));
  return { 入れた: ent, 開始: st, 受け面が上: /v4-place-surface/.test(String(hitOK)), 当たる物: hitOK, 動かして: mid, 数: n.total - before.length, id, 差: r ? [Math.abs(r[0] - target.px), Math.abs(r[1] - target.py)] : null, 大きさ: r ? [r[2], r[3]] : null, 位置: pc && pc['位置'], スクロール: [top0, top1], 終わり: after, 選び: await pg.ev('window.v4studio.selected()') };
}

async function main() {
  const pub = path.join(TMP, 'pub');
  fs.cpSync(PUB_SRC, pub, { recursive: true });
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  const id = makeSite(app);
  const deepId = deepSite(app);
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    const pg = await openShell(br.cdp, base, id, 1280, 900);
    const move = await hasMove(pg);
    ok('F1 の口 studio.moveMode がある(無ければ、ここで止める。点検の直し G-3)', move, {});
    if (!move) throw new Error('F1 の口(studio.moveMode)が無い');
    if (move) await pg.ev('window.v4studio.setMoveMode("free")');
    const sig0 = sig(rootOf(await call(pg, Q_SITE)));
    ok('見本のサイトの形', sig0 === BASE_SIG, { sig0 });

    // ---- ① 自由モード: クリック → 地の点をクリック ----
    if (move) {
      await pg.ev('window.v4studio.select(null)');
      const p1 = await call(pg, Q_POINT, 'e2', 0.85, 0.7);
      const a = await placeFree(pg, ADD('text'), p1, 'free-1280');
      ok('① 自由: カードをクリック→受け面が出て印が付く→点をクリック→足した物の左上が点と 2px 以内・1 個・選ばれる・置くモードは終わる',
        a.入れた && a.開始.受け面 === 1 && a.開始.印.join() === 'text' && a.受け面が上 && a.動かして.置く形 && a.数 === 1 && a.差 && a.差[0] <= 2 && a.差[1] <= 2 && a.位置 === '自由' &&
        a.終わり.受け面 === 0 && a.終わり.印.length === 0 && a.選び === a.id && Math.abs(a.スクロール[0] - a.スクロール[1]) <= 1, a);
      await undoOnce(pg);

      // 長いページを下までスクロールしてから置く(地のスクロールは変わらない)
      await pg.ev('(() => { const s = document.getElementById("v4-stage"); s.scrollTop = window.v4studio.workspace ? window.v4studio.workspace.homeBottom() : s.scrollHeight; })()');
      await sleep(400);
      const far = await pg.ev(inPage(Q_TOP));
      const sc = await pg.ev('(() => { const r = document.getElementById("v4-stage").getBoundingClientRect(); const f = document.querySelector(".canvas-frame").getBoundingClientRect(); return { x: f.left + f.width * 0.7, y: r.top + r.height * 0.4 }; })()');
      const pp = await call(pg, Q_FROM_CLIENT, sc.x, sc.y);
      const a2 = await placeFree(pg, ADD('button'), { x: sc.x, y: sc.y, px: pp.px, py: pp.py }, 'free-scrolled-1280');
      ok('① 自由: 下までスクロールしてから置いても、その点に入る・地の scrollTop は変わらない', far > 100 && a2.数 === 1 && a2.差 && a2.差[0] <= 2 && a2.差[1] <= 2 && Math.abs(a2.スクロール[0] - a2.スクロール[1]) <= 1 && Math.abs(far - a2.スクロール[1]) <= 1, { 下まで: far, ...a2 });
      await undoOnce(pg);
      await pg.ev('document.getElementById("v4-stage").scrollTop = (window.v4studio.workspace ? window.v4studio.workspace.homeTop() : 0)');
      await sleep(200);

      // 基本の「箱」を自由で置く → 0×0 で見えなくならない(幅 320・高さ 160)
      const pBox = await call(pg, Q_POINT, 'e2', 0.1, 0.3);
      const a3 = await placeFree(pg, ADD('box'), pBox, 'free-box-1280');
      const el3 = a3.id ? findEl(rootOf(await call(pg, Q_SITE)), a3.id) : null;
      ok('① 自由: 基本の「箱」を置くと、窓の中の大きさが 幅 320・高さ 160(±2)で見える・その幅の値に 幅と高さが入る',
        a3.数 === 1 && a3.位置 === '自由' && a3.大きさ && Math.abs(a3.大きさ[0] - 320) <= 2 && Math.abs(a3.大きさ[1] - 160) <= 2 && el3 && el3['見た目'].pc['幅'] === 320 && el3['見た目'].pc['高さ'] === 160, { 大きさ: a3.大きさ, 見た目: el3 && el3['見た目'] });
      await undoOnce(pg);

      // 根の外(下の空いた所)→ 根の中に、その点の左・上で
      const rootR = await call(pg, Q_RECT, 'e1');
      await pg.ev('(() => { const s = document.getElementById("v4-stage"); s.scrollTop = window.v4studio.workspace ? window.v4studio.workspace.homeBottom() : s.scrollHeight; })()');
      await sleep(300);
      const below = await pg.ev('(() => { const f = document.querySelector(".canvas-frame").getBoundingClientRect(); const r = document.getElementById("v4-screen").getBoundingClientRect(); return { y: r.bottom, fb: f.bottom }; })()');
      ok('見本: 根の外の点の確かめは、Node の試験(tests/v4-place-mode.test.mjs)。ここでは根の四角が測れる', !!rootR, { 根: rootR, below });
      await pg.ev('document.getElementById("v4-stage").scrollTop = (window.v4studio.workspace ? window.v4studio.workspace.homeTop() : 0)');
      await sleep(200);
    }

    // ---- ② 並びモード: 2 つの物の間 ----
    await pg.ev('window.v4studio.setMoveMode("flow")');
    await pg.ev('window.v4studio.select(null)');
    {
      const before = await call(pg, Q_IDS);
      const p = await call(pg, Q_POINT, 'e5', 0.5, 0.2); // e4 と e5 の間
      const ent = await enter(pg, ADD('heading'));
      await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
      await sleep(150);
      const mid = await call(pg, Q_PM);
      const guides = await pg.ev('document.querySelectorAll(".ov-guides > *").length');
      await pg.shot(path.join(SHOT, 'flow-1280-placing.png'));
      await click(pg, p.x, p.y);
      const n = await waitNew(pg, before);
      const s = await call(pg, Q_SITE);
      const kids = rootOf(s)['子'].map((k) => k.id);
      const newEl = findEl(rootOf(s), n.added[0] || '');
      ok('② 並び: クリック→2 つの物(e4 と e5)の間をクリック→その間に入る・置く形は出さず入る線が出る・自由ではない',
        ent && n.added.length === 1 && kids.join() === 'e2,e4,' + n.added[0] + ',e5,e6,e8' && !mid.置く形 && guides >= 1 && newEl && newEl['種類'] === 'text' && !(newEl['見た目'] && newEl['見た目'].pc && newEl['見た目'].pc['位置']), { kids, guides, 置く形: mid.置く形 });
      await undoOnce(pg);
    }
    if (move) await pg.ev('window.v4studio.setMoveMode("free")');

    // ---- ③ 取り消し(7 通りを 1 つずつ。受け面・印・入る線と箱の枠が残らない・何も足さない) ----
    {
      const cases = [];
      const GUIDES = '(document.querySelectorAll(".ov-guides > *").length)';
      const probe = async (name, doCancel) => {
        const before = JSON.stringify(await call(pg, Q_SITE));
        const ent = await enter(pg, ADD('box'));
        const on = await call(pg, Q_PM);
        const hp = await call(pg, Q_POINT, 'e4', 0.5, 0.5); // 受け面の上に指を置く(入る線か枠が出る)
        await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: hp.x, y: hp.y });
        await pg.waitFor(GUIDES + ' >= 1', 2000);
        const g0 = await pg.ev(GUIDES);
        await doCancel();
        await sleep(200);
        const off = await call(pg, Q_PM);
        const g1 = await pg.ev(GUIDES);
        const after = JSON.stringify(await call(pg, Q_SITE));
        cases.push({ 名前: name, 入れた: ent, 印あり: on.印.join() === 'box', 線は出ていた: g0 >= 1, 受け面なし: off.受け面 === 0, 印なし: off.印.length === 0, 線と枠なし: g1 === 0, 足さない: after === before, 線の数: [g0, g1] });
      };
      await probe('Esc', () => key(pg, ESC));
      await probe('同じカードをもう一度', async () => { const c = await call(pg, Q_CENTER, ADD('box')); await click(pg, c.x, c.y); });
      await probe('受け面の上の右クリック', async () => { const p = await call(pg, Q_POINT, 'e4', 0.5, 0.5); await mouse(pg, 'mousePressed', p.x, p.y, 0, { button: 'right', buttons: 2 }); await mouse(pg, 'mouseReleased', p.x, p.y, 0, { button: 'right', buttons: 0 }); });
      await probe('幅の切りかえ(タブレット)', async () => { await pg.ev('window.v4studio.setWidth("tablet")'); await settle(pg); });
      await pg.ev('window.v4studio.setWidth("pc")');
      await settle(pg);
      await sleep(300);
      await probe('人が左の欄を閉じる', () => pg.ev('window.v4studio.left.close()'));
      await pg.ev('document.querySelector("[data-rail=add]").click()');
      await pg.waitFor('!!document.querySelector("[data-add=box]")', 3000);
      await sleep(300);
      await probe('別の欄に切りかえる(テンプレート)', () => pg.ev('document.querySelector("[data-rail=templates]").click()'));
      await pg.ev('document.querySelector("[data-rail=add]").click()');
      await pg.waitFor('!!document.querySelector("[data-add=box]")', 3000);
      await sleep(300);
      // 戻す(Ctrl+Z): 先に 1 個足しておく(キーの Enter)
      const n0 = await countIds(pg);
      await pg.ev('window.v4studio.select(null)');
      await pressCard(pg, ADD('box'));
      await pg.waitFor('(' + Q_IDS.toString() + ')().length === ' + (n0 + 1), 3000);
      {
        const beforeZ = JSON.stringify(await call(pg, Q_SITE));
        const cz = await enter(pg, ADD('text'));
        const hp = await call(pg, Q_POINT, 'e4', 0.5, 0.5);
        await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: hp.x, y: hp.y });
        await pg.waitFor(GUIDES + ' >= 1', 2000);
        const g0 = await pg.ev(GUIDES);
        await key(pg, CTRL_Z, 2);
        await sleep(300);
        const offz = await call(pg, Q_PM);
        const g1 = await pg.ev(GUIDES);
        const n1 = await countIds(pg);
        cases.push({ 名前: '戻す(Ctrl+Z)', 入れた: cz, 印あり: true, 線は出ていた: g0 >= 1, 受け面なし: offz.受け面 === 0, 印なし: offz.印.length === 0, 線と枠なし: g1 === 0, 足さない: n1 === n0 && JSON.stringify(await call(pg, Q_SITE)) !== beforeZ, 線の数: [g0, g1] });
      }
      await settle(pg);
      for (const c of cases) {
        ok('③ 取り消し: ' + c.名前 + ' → 受け面・選んだ印・入る線と箱の枠が残らない・何も足さない', Object.entries(c).filter(([k]) => k !== '名前' && k !== '線の数').every(([, v]) => v === true), c);
      }
      // 別のカードをクリック → 持ちかえ(印は新しい方だけ・受け面は 1 枚)
      await enter(pg, ADD('box'));
      const c2 = await call(pg, Q_CENTER, ADD('text'));
      await click(pg, c2.x, c2.y);
      await sleep(150);
      const sw = await call(pg, Q_PM);
      ok('③ 別のカードをクリックすると持ちかえ(受け面は 1 枚・印は新しい方だけ)', sw.受け面 === 1 && sw.印.join() === 'text', { 受け面: sw.受け面, 印: sw.印 });
      await key(pg, ESC);
      await sleep(150);
    }

    // ---- ④ 素早く 2 回クリックしても 1 個 ----
    {
      await pg.ev('window.v4studio.select(null)');
      const before = await call(pg, Q_IDS);
      const p = await call(pg, Q_POINT, 'e2', 0.85, 0.7);
      await enter(pg, ADD('text'));
      await click(pg, p.x, p.y);
      await click(pg, p.x, p.y);
      await sleep(500);
      await settle(pg);
      const now = await call(pg, Q_IDS);
      ok('④ 素早く 2 回クリックしても、足すのは 1 個', now.length === before.length + 1, { 前: before.length, 後: now.length });
      await undoOnce(pg);
      const back = await call(pg, Q_IDS);
      if (back.length !== before.length) { await undoOnce(pg); }
    }

    // ---- ⑤ キー(的を当てて Enter・Space)は今までの所 ----
    {
      await pg.ev('window.v4studio.select(null)');
      const b0 = await call(pg, Q_IDS);
      await pressCard(pg, ADD('text'), 'Enter');
      const n = await waitNew(pg, b0);
      const s = await call(pg, Q_SITE);
      const kids = rootOf(s)['子'].map((k) => k.id);
      const st = await call(pg, Q_PM);
      const e1ok = n.added.length === 1 && kids[kids.length - 1] === n.added[0] && st.受け面 === 0 && st.印.length === 0;
      await undoOnce(pg);
      await pg.ev('window.v4studio.select("e4")');
      const b1 = await call(pg, Q_IDS);
      await pressCard(pg, ADD('button'), 'Space');
      const n2 = await waitNew(pg, b1);
      const s2 = await call(pg, Q_SITE);
      const kids2 = rootOf(s2)['子'].map((k) => k.id);
      const st2 = await call(pg, Q_PM);
      ok('⑤ 的を当てて Enter(何も選ばない→終わり)・Space(e4 を選ぶ→e4 の後ろ)は今までの所に入り、置くモードには入らない',
        e1ok && n2.added.length === 1 && kids2.join() === 'e2,e4,' + n2.added[0] + ',e5,e6,e8' && st2.受け面 === 0, { Enter: { kids }, Space: { kids2 }, st, st2 });
      await undoOnce(pg);
      await pg.ev('window.v4studio.select(null)');
    }

    // ---- ⑥ 置くモードの間、物は選べない・つかめない・ホイールは効く ----
    {
      await pg.ev('window.v4studio.select("e4")');
      const base0 = JSON.stringify(await call(pg, Q_SITE));
      await enter(pg, ADD('text'));
      const pe2 = await call(pg, Q_POINT, 'e2', 0.5, 0.5);
      await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pe2.x, y: pe2.y });
      await mouse(pg, 'mousePressed', pe2.x, pe2.y);
      await sleep(100);
      const sel1 = await pg.ev('window.v4studio.selected()');
      await mouse(pg, 'mouseMoved', pe2.x + 80, pe2.y + 60, 0, { held: true });
      await sleep(100);
      const siteDuring = JSON.stringify(await call(pg, Q_SITE));
      await mouse(pg, 'mouseReleased', pe2.x + 80, pe2.y + 60);
      await sleep(300);
      await settle(pg);
      const after = await call(pg, Q_SITE);
      const e2after = findEl(rootOf(after), 'e2');
      const e2before = findEl(rootOf(JSON.parse(base0)), 'e2');
      ok('⑥ 置くモードの間、物を押しても選ばれない(選んでいる物が変わらない)・つかんで動かせない(e2 の位置は変わらない)',
        sel1 === 'e4' && siteDuring === base0 && JSON.stringify(e2after) === JSON.stringify(e2before), { sel1, 変わらない: siteDuring === base0 });
      await undoOnce(pg);
      await pg.ev('window.v4studio.select(null)');
      // ホイール
      await enter(pg, ADD('text'));
      const pw = await call(pg, Q_POINT, 'e4', 0.5, 0.5);
      await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pw.x, y: pw.y });
      const t0 = await pg.ev(inPage(Q_TOP));
      await pg.S('Input.dispatchMouseEvent', { type: 'mouseWheel', x: pw.x, y: pw.y, deltaX: 0, deltaY: 400 });
      const scrolled = await pg.waitFor('document.getElementById("v4-stage").scrollTop > ' + (t0 + 100), 3000);
      const stw = await call(pg, Q_PM);
      ok('⑥ 置くモードの間も、ホイールで地がスクロールする(置くモードは続く)', scrolled && stw.受け面 === 1, { t0, 後: await pg.ev(inPage(Q_TOP)), 受け面: stw.受け面 });
      await key(pg, ESC);
      await pg.ev('document.getElementById("v4-stage").scrollTop = (window.v4studio.workspace ? window.v4studio.workspace.homeTop() : 0)');
      await sleep(200);
    }

    // ---- ⑦ カードのドラッグ: 動かし方で分ける ----
    {
      const drag = async (sel, to, mods = 0) => {
        const from = await call(pg, Q_CENTER, sel);
        await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y });
        await mouse(pg, 'mousePressed', from.x, from.y, mods);
        for (let i = 1; i <= 8; i++) { await mouse(pg, 'mouseMoved', from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8, mods, { held: true }); await sleep(15); }
        await pg.waitFor('!!document.querySelector(".v4-add-ghost")', 3000);
        const ghost = await pg.ev('(() => { const g = document.querySelector(".v4-add-ghost"); return g ? g.dataset.free : null; })()');
        await mouse(pg, 'mouseReleased', to.x, to.y, mods);
        return ghost;
      };
      const dragCase = async (name, modeName, alt, pointFn, expectFree) => {
        await pg.ev('window.v4studio.setMoveMode(' + JSON.stringify(modeName) + ')');
        await pg.ev('window.v4studio.select(null)');
        const before = await call(pg, Q_IDS);
        const p = await call(pg, ...pointFn);
        const ghost = await drag(ADD('text'), p, alt ? 1 : 0);
        const n = await waitNew(pg, before);
        await settle(pg);
        const s = await call(pg, Q_SITE);
        const el = findEl(rootOf(s), n.added[0] || '');
        const pc = el && el['見た目'] && el['見た目'].pc;
        const r = n.added[0] ? await call(pg, Q_RECT, n.added[0]) : null;
        const isFree = !!pc && pc['位置'] === '自由';
        const near = r ? Math.abs(r[0] - p.px) <= 2 && Math.abs(r[1] - p.py) <= 2 : false;
        const kids = rootOf(s)['子'].map((k) => k.id);
        const res = { 名前: name, 足した: n.added.length, ghost, 自由: isFree, 点の近く: near, 順番: kids.join(), 合う: n.added.length === 1 && isFree === expectFree && ghost === String(expectFree) && (expectFree ? near : kids.join() === 'e2,e4,' + n.added[0] + ',e5,e6,e8') };
        await undoOnce(pg);
        return res;
      };
      const out = [];
      if (move) out.push(await dragCase('自由モードで離す→その点に自由', 'free', false, [Q_POINT, 'e2', 0.85, 0.7], true));
      out.push(await dragCase('並びモードで離す→入る線の所(今のまま)', 'flow', false, [Q_POINT, 'e5', 0.5, 0.2], false));
      out.push(await dragCase('並びモードで Alt を押して離す→自由(今の動き)', 'flow', true, [Q_POINT, 'e2', 0.85, 0.7], true));
      ok('⑦ カードのドラッグ: 自由モードはその点に自由・並びモードは今のまま・並びで Alt は自由', out.every((x) => x.合う), { out });
      // タブレットの幅では Alt を押してドラッグしても自由にならない(並びの動き。点検の直し G-1)
      for (const kind of ['tablet', 'phone']) {
        await pg.ev('window.v4studio.setWidth("' + kind + '")');
        await settle(pg);
        await sleep(300);
        await pg.ev('window.v4studio.select(null)');
        const before = await call(pg, Q_IDS);
        const p = await call(pg, Q_POINT, 'e5', 0.5, 0.2);
        const ghost = await drag(ADD('text'), p, 1);
        const n = await waitNew(pg, before);
        await settle(pg);
        const s = await call(pg, Q_SITE);
        const el = findEl(rootOf(s), n.added[0] || '');
        const kids = rootOf(s)['子'].map((k) => k.id);
        const anyFree = JSON.stringify(s).includes('自由');
        await undoOnce(pg);
        ok('⑦ ' + (kind === 'tablet' ? 'タブレット' : 'スマホ') + 'の幅: Alt を押してカードをドラッグしても、並びの線の所に入り、自由の値はどこにも入らない',
          n.added.length === 1 && ghost === 'false' && !anyFree && kids.join() === 'e2,e4,' + n.added[0] + ',e5,e6,e8' && !!el, { 足した: n.added.length, ghost, 順番: kids.join(), 自由あり: anyFree });
      }
      await pg.ev('window.v4studio.setWidth("pc")');
      await settle(pg);
      await sleep(300);
    }

    // ---- ⑧ 部品の欄(テンプレート)の置く物のカード ----
    {
      if (move) await pg.ev('window.v4studio.setMoveMode("free")');
      await pg.ev('document.querySelector("[data-rail=templates]").click()');
      await pg.waitFor('!!document.querySelector(".kp-card")', 5000);
      await sleep(300);
      const kitPt = await call(pg, Q_POINT, 'e2', 0.85, 0.7);
      let kit = null;
      if (move) {
        const before = await call(pg, Q_IDS);
        const ent = await enter(pg, KIT('kitSpinner'));
        const st = await call(pg, Q_PM);
        await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: kitPt.x, y: kitPt.y });
        await pg.waitFor('(() => { const s = document.querySelector(".v4-place-shape"); return !!s && !s.hidden; })()', 3000);
        await click(pg, kitPt.x, kitPt.y);
        const n = await waitNew(pg, before);
        await settle(pg);
        const s = await call(pg, Q_SITE);
        const el = findEl(rootOf(s), n.added[0] || '');
        const r = n.added[0] ? await call(pg, Q_RECT, n.added[0]) : null;
        kit = { 入れた: ent, 印: st.印, 足した: n.added.length, 種類: el && el['種類'], 差: r && [Math.abs(r[0] - kitPt.px), Math.abs(r[1] - kitPt.py)], 位置: el && el['見た目'] && el['見た目'].pc && el['見た目'].pc['位置'] };
        await undoOnce(pg);
      }
      // 並び
      await pg.ev('window.v4studio.setMoveMode("flow")');
      const before2 = await call(pg, Q_IDS);
      const p2 = await call(pg, Q_POINT, 'e5', 0.5, 0.2);
      await enter(pg, KIT('kitLoader'));
      await click(pg, p2.x, p2.y);
      const n2 = await waitNew(pg, before2);
      const s2 = await call(pg, Q_SITE);
      const kids2 = rootOf(s2)['子'].map((k) => k.id);
      await undoOnce(pg);
      // 動きのカードは今のまま(選んだ物に当てる。置くモードに入らない)
      await pg.ev('window.v4studio.select("e4")');
      const mc = await call(pg, Q_CENTER, KIT('kitReveal'));
      await click(pg, mc.x, mc.y);
      await sleep(300);
      const stm = await call(pg, Q_PM);
      const motionApplied = await pg.ev('JSON.stringify(window.v4studio.site.read()).includes("kitReveal") || !!(window.__find)'); // 当たったかは台本 v4-kits-browser に任せる。ここは入らない事だけ
      await pg.ev('window.v4studio.select(null)');
      ok('⑧ 部品の欄の置く物のカードも、クリック→クリックした所に置ける(自由は点に・並びは線の所)・動きのカードは置くモードに入らない',
        (!move || (kit && kit.入れた && kit.印.join() === 'kitSpinner' && kit.足した === 1 && kit.種類 === 'kit' && kit.差 && kit.差[0] <= 2 && kit.差[1] <= 2 && kit.位置 === '自由')) &&
        n2.added.length === 1 && kids2.join() === 'e2,e4,' + n2.added[0] + ',e5,e6,e8' && stm.受け面 === 0, { kit, 並び: kids2, 動きのカード: stm, motionApplied });
      await pg.ev('document.querySelector("[data-rail=add]").click()');
      await pg.waitFor('!!document.querySelector("[data-add=box]")', 3000);
      await sleep(300);
    }
    // ---- ⑪ 置くモードの間は、知らせが消えない(4.5 秒を過ぎても)・終わると消える ----
    {
      const T = '(() => { const t = document.getElementById("v4-toast"); return { 見える: !t.hidden, 字: t.textContent, role: t.getAttribute("role") }; })()';
      await pg.ev('window.v4studio.select(null)');
      await enter(pg, ADD('text'));
      const t0 = await pg.ev(T);
      await sleep(5200);
      const t1 = await pg.ev(T);
      await pg.shot(path.join(SHOT, 'placing-notice-1280.png'));
      await key(pg, ESC);
      await sleep(200);
      const t2 = await pg.ev(T);
      ok('⑪ 置くモードの間は、知らせ(role=status)が 5 秒を過ぎても出続け、終わると消える', t0.見える && t1.見える && t1.字 === t0.字 && t1.字.length > 0 && t1.role === 'status' && !t2.見える, { 入った時: t0, 五秒後: t1, 終わり: t2 });
    }
    ok('1280 の例外・エラーの記録 0', pg.errors.length === 0, { エラー: pg.errors.slice(0, 4) });
    await pg.close();

    // ---- ⑨ 読むだけでは入らない ----
    {
      const pr = await openPage(br.cdp, base + '/v4/?site=' + id + '&' + encodeURIComponent('見るだけ') + '=1', 1280, 900);
      await pr.waitFor('!!(window.v4studio && window.v4studio.canvas && window.v4studio.canvas["測り"]())', 12000);
      await pr.ev('document.querySelector("[data-rail=add]").click()');
      await pr.waitFor('!!document.querySelector("[data-add=box]")', 6000);
      await settle(pr);
      await sleep(300);
      const ro = await pr.ev('window.v4studio.readOnly');
      const c = await call(pr, Q_CENTER, ADD('box'));
      await click(pr, c.x, c.y);
      await sleep(200);
      const st = await call(pr, Q_PM);
      await pressCard(pr, ADD('box'));
      await sleep(200);
      const same = sig(rootOf(await call(pr, Q_SITE))) === BASE_SIG;
      ok('⑨ 読むだけでは、クリックでもキーでも、置くモードに入らず足さない', ro === true && st.受け面 === 0 && st.印.length === 0 && same, { ro, st, same });
      await pr.close();
    }

    // ---- ⑩ 狭い幅(1100): 欄が真ん中に重なって開く。クリックすると欄が閉じ、置くモードは続く ----
    {
      const pn = await openShell(br.cdp, base, id, 1100, 800);
      await pn.waitFor('window.v4studio.left.isOpen()', 3000);
      if (move) await pn.ev('window.v4studio.setMoveMode("free")');
      await pn.ev('window.v4studio.select(null)');
      const before = await call(pn, Q_IDS);
      const ent = await enter(pn, ADD('text'));
      await sleep(300);
      const st = await call(pn, Q_PM);
      const p = await call(pn, Q_POINT, 'e2', 0.8, 0.6);
      await pn.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
      await sleep(250);
      const mid = await call(pn, Q_PM);
      const tn = await pn.ev('(() => { const t = document.getElementById("v4-toast"); return { 見える: !t.hidden, 字: t.textContent }; })()');
      await pn.shot(path.join(SHOT, 'narrow-1100-placing.png'));
      await click(pn, p.x, p.y);
      const n = await waitNew(pn, before);
      await settle(pn);
      const r = n.added[0] ? await call(pn, Q_RECT, n.added[0]) : null;
      const s = await call(pn, Q_SITE);
      const el = findEl(rootOf(s), n.added[0] || '');
      const fr = el && el['見た目'] && el['見た目'].pc && el['見た目'].pc['位置'];
      await pn.shot(path.join(SHOT, 'narrow-1100-placed.png'));
      const near = r && Math.abs(r[0] - p.px) <= 2 && Math.abs(r[1] - p.py) <= 2;
      ok('⑩ 狭い幅(1100)でも、クリック→欄が閉じて置くモードは続く→クリックした所に置ける', ent && st.受け面 === 1 && st.欄 === false && st.印.join() === 'text' && n.added.length === 1 && (move ? near && fr === '自由' : true) && tn.見える && tn.字.length > 0, { st, 知らせ: tn, 置く形: mid.置く形, 差: r && [Math.abs(r[0] - p.px), Math.abs(r[1] - p.py)], 位置: fr });
      ok('1100 の例外・エラーの記録 0', pn.errors.length === 0, { エラー: pn.errors.slice(0, 4) });
      await pn.close();
    }

    // ---- ⑫ 置けない所(9 段目になる所)では、置く形が赤め・カーソルが not-allowed。置ける所では十字 ----
    {
      const pd = await openShell(br.cdp, base, deepId, 1280, 900);
      await pd.ev('window.v4studio.setMoveMode("free")');
      await pd.ev('window.v4studio.select(null)');
      await enter(pd, ADD('text'));
      const S = '(() => { const sh = document.querySelector(".v4-place-shape"); const sf = document.querySelector(".v4-place-surface"); const t = document.getElementById("v4-toast"); return { ok: sh && sh.dataset.ok, 色: sh && getComputedStyle(sh).borderTopColor, 見える: !!sh && !sh.hidden, カーソル: sf && sf.style.cursor, 知らせ: t && !t.hidden ? t.textContent : "" }; })()';
      const bad = await call(pd, Q_POINT, 'e8', 0.5, 0.5);
      await pd.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: bad.x, y: bad.y });
      await pd.waitFor('(() => { const sh = document.querySelector(".v4-place-shape"); return !!sh && sh.dataset.ok === "false"; })()', 3000);
      const ng = await pd.ev(S);
      await pd.shot(path.join(SHOT, 'cannot-place-1280.png'));
      const good = await call(pd, Q_POINT, 'e9', 0.5, 0.5);
      await pd.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: good.x, y: good.y });
      await pd.waitFor('(() => { const sh = document.querySelector(".v4-place-shape"); return !!sh && sh.dataset.ok === "true"; })()', 3000);
      const gd = await pd.ev(S);
      const m = /rgb\((\d+), (\d+), (\d+)\)/.exec(ng.色 || '');
      const reddish = !!m && Number(m[1]) > 150 && Number(m[2]) < 90 && Number(m[3]) < 90;
      ok('⑫ 置けない所(9 段目)の上では、置く形の点線が赤め・カーソルが not-allowed・知らせが「ここには置けません」。置ける所では十字・元の知らせ', ng.ok === 'false' && reddish && ng.カーソル === 'not-allowed' && /置けません/.test(ng.知らせ) && gd.ok === 'true' && gd.カーソル === 'crosshair' && /クリックしてください/.test(gd.知らせ) && !/置けません/.test(gd.知らせ), { 置けない: ng, 置ける: gd });
      await key(pd, ESC);
      await pd.close();
    }
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-freedom-f3-browser-result.json'), JSON.stringify(R, null, 2));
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
