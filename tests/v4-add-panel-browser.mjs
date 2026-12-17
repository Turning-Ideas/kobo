// W10 が通す「足す」の台本(設計書 第 4 版 7-3 の W10-1。単位 W10)。
// 動かし方: node tests/v4-add-panel-browser.mjs
// この PC の中(127.0.0.1)だけ・空き番号(0 番)・外へは通信しない。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 待ちは「状態」で待つ(決まった時間だけ待たない。マウスの間の短い間は別)。
// 書き先: 出力/_tmp/v4add-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-add/(画面撮り)・出力/_tmp/v4-add-browser-result.json
// 台本の自己確かめ: 環境変数 V4_TEST_PUBLIC で、見る public/ を 出力/_tmp/ の下の物に変えられる(わざと壊した写しで、台本が落ちるかを見るため)。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', 'v4add-' + process.pid);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-add');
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
const Q_CARD = (key) => { const b = document.querySelector('[data-add="' + key + '"]'); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

// 調べる時だけ(V4_DEBUG=1): 離す点で、親の層・窓の測り・落とす先の計算がどうなっているか
const Q_DEBUG = async (x, y) => {
  const st = window.v4studio, m = st.canvas['測り'](), mod = await import('/v4/add-panel.js');
  const e = document.elementFromPoint(x, y), f = document.querySelector('.canvas-frame'), fr = f.getBoundingClientRect(), s = fr.width / f.offsetWidth;
  const pt = { x: (x - fr.left) / s, y: (y - fr.top) / s };
  return { dbg: window.__dbg, 札の下: e && e.className, 地の中: st.el.stage.contains(e), pt, 測りの数: m && m.items.length, 結果: mod.dropTarget(st.site.read(), st.page(), pt, m, {}) };
};

// ---------- 見本のサイト ----------
//  e1(ページの箱)─ e2(箱・色つき)─ e3(文字)
//                 └ e4(文字)
function makeSite(app) {
  const made = app.store.createSite('足すの試験');
  const file = path.join(app.store.siteDir(made.site.id), 'site.json');
  const site = JSON.parse(fs.readFileSync(file, 'utf8'));
  site.ページ[0].中身.子 = [
    { id: 'e2', 種類: 'box', 中身: {}, 見た目: { pc: { 背景: '#dce6fb', 内余白: [24, 24, 24, 24] } }, 子: [{ id: 'e3', 種類: 'text', 中身: { 字: '箱の中の字', 見出しの段: 'p' } }] },
    { id: 'e4', 種類: 'text', 中身: { 字: 'ページの字', 見出しの段: 'p' } },
  ];
  fs.writeFileSync(file, JSON.stringify(site));
  return made.site.id;
}
// 木の形を、短い字にする(id と種類と子)
const sig = (el) => el.id + ':' + el['種類'] + (el['子'] && el['子'].length ? '(' + el['子'].map(sig).join(',') + ')' : '');
const rootOf = (site) => site['ページ'][0]['中身'];
const BASE_SIG = 'e1:box(e2:box(e3:text),e4:text)';

// ---------- マウス ----------
const mouse = (pg, type, x, y, mods = 0, extra = {}) => pg.S('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !extra.held ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: type === 'mouseMoved' ? 0 : 1, modifiers: mods });
async function click(pg, x, y) {
  await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await mouse(pg, 'mousePressed', x, y);
  await mouse(pg, 'mouseReleased', x, y);
}
// カードに的(focus)を当てて Enter(F3: マウスのクリックは置くモード。キーの Enter は今までの足し方=選んだ物の後ろ・無ければ終わり)
async function pressCard(pg, key, which = 'Enter') {
  await pg.ev('document.querySelector(\'[data-add="' + key + '"]\').focus()');
  const k = which === 'Space' ? { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' } : { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' };
  await pg.S('Input.dispatchKeyEvent', { type: 'keyDown', ...k });
  await pg.S('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
}
// カードから (x,y) まで引いて離す。alt=true なら Alt を押したまま。escape=true なら、離す前に Esc を押す
async function drag(pg, key, to, { alt = false, escape = false } = {}) {
  const from = await call(pg, Q_CARD, key);
  const mods = alt ? 1 : 0;
  await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y });
  await mouse(pg, 'mousePressed', from.x, from.y, mods);
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    await mouse(pg, 'mouseMoved', from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps, mods, { held: true });
    await sleep(15);
  }
  // 札が、いまの点を読み終えた(ghost に状態が出る)
  await pg.waitFor('!!document.querySelector(".v4-add-ghost")', 3000);
  pg.lastGuides = await pg.ev('document.querySelectorAll(".ov-guides > *").length');
  pg.lastGhost = await pg.ev('(() => { const g = document.querySelector(".v4-add-ghost"); return g ? JSON.stringify(g.dataset) : null; })()');
  if (process.env.V4_DEBUG) console.log('札', pg.lastGhost, JSON.stringify(await pg.ev(inPage(Q_DEBUG, to.x, to.y))));
  if (escape) {
    await pg.S('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await pg.S('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  }
  await mouse(pg, 'mouseReleased', to.x, to.y, mods);
  if (process.env.V4_DEBUG) { await sleep(300); console.log('離した後', JSON.stringify(await pg.ev('JSON.stringify({ dbg: window.__dbg, ghost: document.querySelectorAll(".v4-add-ghost").length, ev: (window.__evlog || []).slice(-14) })'))); }
}

async function undoOnce(pg) {
  await pg.ev('document.getElementById("btn-undo").click()');
  await pg.waitFor(inPage(Q_SETTLED), 8000);
}
async function afterChange(pg, beforeCount) {
  // サイトの形が変わり、窓の描き直しが済むまで待つ
  await pg.waitFor('window.v4studio.site.read()["ページ"][0]["中身"]["子"] !== undefined', 2000);
  return pg.waitFor(inPage(Q_SETTLED), 8000);
}

// ---------- 場面 ----------
async function openShell(cdp, base, id) {
  const pg = await openPage(cdp, base + '/v4/?site=' + id, 1280, 900);
  await pg.waitFor('!!(window.v4studio && window.v4studio.canvas && window.v4studio.canvas["測り"]())', 12000);
  await pg.ev('document.querySelector("[data-rail=add]").click()');
  await pg.waitFor('!!document.querySelector("[data-add=box]")', 6000);
  await pg.waitFor(inPage(Q_SETTLED), 8000);
  await sleep(300); // 欄が開いて窓が縮む(見た目の動き)が止まる
  return pg;
}

// W10-1a: クリックで足す先 3 つ
async function clickCases(pg) {
  const res = [];
  const sel = (id) => pg.ev('window.v4studio.select(' + JSON.stringify(id) + ')');
  const clickCard = (key) => pressCard(pg, key); // 的を当てて Enter(F3 前は、マウスのクリックだった)
  const read = () => call(pg, Q_SITE);
  const waitNew = (n) => pg.waitFor('(() => { const s = window.v4studio.site.read(); const c = JSON.stringify(s).match(/"id":"e\\d+"/g) || []; return c.length === ' + n + '; })()', 5000);
  const countIds = (site) => (JSON.stringify(site).match(/"id":"e\d+"/g) || []).length;
  const base = await read();
  const n0 = countIds(base);

  // ① 何も選ばない → ページの最後
  await sel(null);
  await clickCard('text');
  await waitNew(n0 + 1);
  let s = await read();
  const selA = await pg.ev('window.v4studio.selected()');
  const newA = rootOf(s)['子'][2];
  res.push({ 場面: '何も選ばない→ページの最後', 形: sig(rootOf(s)), 選び: selA, 新しい物: newA && newA.id, 合う: sig(rootOf(s)) === 'e1:box(e2:box(e3:text),e4:text,' + (newA && newA.id) + ':text)' && selA === (newA && newA.id) });
  await undoOnce(pg);
  const afterUndoA = sig(rootOf(await read()));

  // ② 箱を選ぶ → その箱の最後
  await sel('e2');
  await clickCard('button');
  await waitNew(n0 + 1);
  s = await read();
  const e2 = rootOf(s)['子'][0];
  const newB = e2['子'][1];
  res.push({ 場面: '箱を選ぶ→その箱の最後', 形: sig(rootOf(s)), 合う: !!newB && newB['種類'] === 'button' && e2['子'].length === 2 && sig(rootOf(s)).startsWith('e1:box(e2:box(e3:text,') && rootOf(s)['子'].length === 2 });
  await undoOnce(pg);
  const afterUndoB = sig(rootOf(await read()));

  // ③ 箱でない物を選ぶ → その物の次(e3 は e2 の中・e4 は ページの中)
  await sel('e3');
  await clickCard('heading');
  await waitNew(n0 + 1);
  s = await read();
  const e2c = rootOf(s)['子'][0]['子'];
  res.push({ 場面: '字を選ぶ→その物の次(箱の中)', 形: sig(rootOf(s)), 合う: e2c.length === 2 && e2c[0].id === 'e3' && e2c[1]['種類'] === 'text' && e2c[1]['中身']['見出しの段'] === 'h2' && rootOf(s)['子'].length === 2 });
  await undoOnce(pg);
  await sel('e4');
  await clickCard('qa');
  await waitNew(n0 + 1);
  s = await read();
  const rk = rootOf(s)['子'];
  res.push({ 場面: 'ページの字を選ぶ→その次(e4 のあと)', 形: sig(rootOf(s)), 合う: rk.length === 3 && rk[1].id === 'e4' && rk[2]['種類'] === 'qa' });
  await undoOnce(pg);
  const afterUndoC = sig(rootOf(await read()));
  const canUndo = await pg.ev('window.v4studio.canUndo()');
  return { res, 戻した後: [afterUndoA, afterUndoB, afterUndoC], 元の形: BASE_SIG, 戻すが残る: canUndo };
}

// W10-1b: 見本 4 つ(集まり)
async function setCases(pg) {
  const want = {
    setHeadText: (el) => el['種類'] === 'box' && el['子'].length === 2 && el['子'][0]['中身']['見出しの段'] === 'h2' && el['子'][1]['種類'] === 'text',
    setThreeBoxes: (el) => el['種類'] === 'box' && el['子'].length === 3 && el['子'].every((c) => c['種類'] === 'box' && c['子'].length === 1 && c['子'][0]['種類'] === 'text'),
    setImageText: (el) => el['種類'] === 'box' && el['子'].length === 2 && el['子'][0]['種類'] === 'image' && el['子'][1]['種類'] === 'box' && el['子'][1]['子'].length === 2,
    setProductCard: (el) => el['種類'] === 'box' && el['子'].map((c) => c['種類']).join() === 'image,text,text,button',
  };
  const out = [];
  for (const key of Object.keys(want)) {
    await pg.ev('window.v4studio.select(null)');
    await pressCard(pg, key); // 的を当てて Enter
    await pg.waitFor('window.v4studio.site.read()["ページ"][0]["中身"]["子"].length === 3', 5000);
    const s = await call(pg, Q_SITE);
    const top = rootOf(s)['子'][2];
    const selected = await pg.ev('window.v4studio.selected()');
    const ids = JSON.stringify(s).match(/"id":"[^"]+"/g) || [];
    out.push({ 見本: key, 形: top ? sig(top) : null, 合う: !!top && want[key](top) && selected === top.id && new Set(ids).size === ids.length, 選び: selected });
    await undoOnce(pg);
    const back = sig(rootOf(await call(pg, Q_SITE)));
    out[out.length - 1].戻す1回で元 = back === BASE_SIG;
  }
  return out;
}

// W10-1c: ドラッグで置ける
async function dragCases(pg) {
  const out = [];
  await pg.ev('window.v4studio.setMoveMode("flow")'); // F3: 動かし方が「自由」だと離した所に自由で入る。ここは並びの確かめ
  const read = () => call(pg, Q_SITE);
  await pg.ev('window.v4studio.select(null)');
  // ① e3(箱 e2 の中の字)の下半分 → e2 の中の e3 のあと
  let p = await call(pg, Q_POINT, 'e3', 0.5, 0.8);
  await drag(pg, 'text', p);
  await pg.waitFor('window.v4studio.site.read()["ページ"][0]["中身"]["子"][0]["子"].length === 2', 4000);
  let s = await read();
  let e2k = rootOf(s)['子'][0]['子'];
  out.push({ 場面: '箱の中の字の下半分へ→箱の中・その字のあと', 入る線の数: pg.lastGuides, 形: sig(rootOf(s)), 合う: pg.lastGuides >= 1 && e2k.length === 2 && e2k[0].id === 'e3' && rootOf(s)['子'].length === 2, 選び: await pg.ev('window.v4studio.selected()') === (e2k[1] && e2k[1].id) });
  await undoOnce(pg);
  // ② e4 の上半分 → ページの中の e4 の前
  p = await call(pg, Q_POINT, 'e4', 0.5, 0.2);
  await drag(pg, 'box', p);
  await pg.waitFor('window.v4studio.site.read()["ページ"][0]["中身"]["子"].length === 3', 4000);
  s = await read();
  let rk = rootOf(s)['子'];
  out.push({ 場面: 'ページの字の上半分へ→その字の前', 形: sig(rootOf(s)), 合う: rk.length === 3 && rk[0].id === 'e2' && rk[1]['種類'] === 'box' && rk[2].id === 'e4' });
  await undoOnce(pg);
  // ③ 集まりも置ける(e3 の上半分 → e3 の前)
  p = await call(pg, Q_POINT, 'e3', 0.5, 0.2);
  await drag(pg, 'setHeadText', p);
  await pg.waitFor('window.v4studio.site.read()["ページ"][0]["中身"]["子"][0]["子"].length === 2', 4000);
  s = await read();
  e2k = rootOf(s)['子'][0]['子'];
  out.push({ 場面: '集まりを字の上半分へ→その字の前', 形: sig(rootOf(s)), 合う: e2k.length === 2 && e2k[0]['種類'] === 'box' && e2k[0]['子'].length === 2 && e2k[1].id === 'e3' });
  await undoOnce(pg);
  // ④ 左の欄の上で離す・Esc → 何も足さない
  const before = sig(rootOf(await read()));
  const verCount = await pg.ev('window.v4studio.canUndo()');
  await drag(pg, 'text', { x: 120, y: 500 });
  await sleep(200);
  const afterPane = sig(rootOf(await read()));
  p = await call(pg, Q_POINT, 'e4', 0.5, 0.8);
  await drag(pg, 'text', p, { escape: true });
  await sleep(200);
  const afterEsc = sig(rootOf(await read()));
  const ghosts = await pg.ev('document.querySelectorAll(".v4-add-ghost").length');
  out.push({ 場面: '左の欄で離す・Esc→何も足さない・札が残らない', 値: { before, afterPane, afterEsc, ghosts, 戻せる前: verCount, 戻せる後: await pg.ev('window.v4studio.canUndo()') }, 合う: before === BASE_SIG && afterPane === BASE_SIG && afterEsc === BASE_SIG && ghosts === 0 && !verCount && !(await pg.ev('window.v4studio.canUndo()')) });
  return out;
}

// W10-1d: Alt で自由
async function freeCases(pg) {
  const out = [];
  await pg.ev('window.v4studio.setMoveMode("flow")'); // 並びのとき Alt を押して離すと自由(F3 の決め)
  const read = () => call(pg, Q_SITE);
  await pg.ev('window.v4studio.select(null)');
  for (const where of [{ 名前: 'ページの中(e4 の上)', id: 'e4', parent: 'e1', fx: 0.9, fy: 0.5 }, { 名前: '色つきの箱の中(e2 の余白)', id: 'e2', parent: 'e2', fx: 0.95, fy: 0.85 }]) {
    const rootRect = await call(pg, Q_RECT, where.parent);
    const p = await call(pg, Q_POINT, where.id, where.fx, where.fy);
    const before = await read();
    await drag(pg, 'text', p, { alt: true });
    await pg.waitFor('(() => { const s = JSON.stringify(window.v4studio.site.read()); return (s.match(/"id":"e\\d+"/g) || []).length === 5; })()', 4000);
    const s = await read();
    const parentEl = where.parent === 'e1' ? rootOf(s) : rootOf(s)['子'][0];
    const el = parentEl['子'][parentEl['子'].length - 1];
    await pg.waitFor(inPage(Q_SETTLED), 8000);
    const r = el ? await call(pg, Q_RECT, el.id) : null; // [x, y, 幅, 高さ](窓の中)
    const pc = el && el['見た目'] && el['見た目'].pc, tab = el && el['見た目'] && el['見た目'].tablet;
    const px = parentEl['見た目'] && parentEl['見た目'].pc, tb = parentEl['見た目'] && parentEl['見た目'].tablet;
    const dx = r ? Math.abs(r[0] - p.px) : null, dy = r ? Math.abs(r[1] - p.py) : null;
    const boxH = rootRect ? rootRect[3] : null;
    out.push({
      場面: where.名前, 離した所: [Math.round(p.px * 10) / 10, Math.round(p.py * 10) / 10], 置いた所: r && [r[0], r[1]], 差: [dx, dy],
      位置: pc && pc['位置'], 置く所: pc && pc['置く所'], タブレット: tab, 箱の高さ_pc: px && px['高さ'], 箱の高さ_タブレット: tb && tb['高さ'], 測った箱の高さ: boxH,
      合う: !!el && el['種類'] === 'text' && pc && pc['位置'] === '自由' && dx <= 1 && dy <= 1 && tab && tab['位置'] === '並ぶ' &&
        px && px['高さ'] !== undefined && Math.abs(px['高さ'] - boxH) <= 1 && tb && tb['高さ'] === '中身に合わせる',
    });
    // 戻す 1 回で、位置・左・上・箱の高さ・タブレットの差分が全部元
    await undoOnce(pg);
    const after = await read();
    out[out.length - 1].戻す1回で元 = JSON.stringify(rootOf(after)) === JSON.stringify(rootOf(before));
  }
  return out;
}

// W10-1f: 見た目の値(字 14px 以上・押す所 44px 以上・説明の文が無い)
const Q_LOOK = () => {
  const every = [...document.querySelectorAll('.v4-add-card')];
  const cards = every.filter((c) => c.querySelector('.v4-add-name')); // 図形のカード(Z2)は絵だけで字が無い。字の確かめは、字のあるカードで
  return {
    数: every.length,
    図形: every.length - cards.length,
    小さい札の全部: every.filter((c) => { const r = c.getBoundingClientRect(); return r.width < 44 || r.height < 44; }).length,
    小さい字: cards.filter((c) => parseFloat(getComputedStyle(c.querySelector('.v4-add-name')).fontSize) < 14).length,
    小さい札: cards.filter((c) => { const r = c.getBoundingClientRect(); return r.width < 44 || r.height < 44; }).length,
    はみ出す札: cards.filter((c) => { const n = c.querySelector('.v4-add-name'); return n.scrollWidth > n.clientWidth + 1 || c.scrollWidth > c.clientWidth + 1; }).length,
    名前: cards.map((c) => c.querySelector('.v4-add-name').textContent),
    字の長さ: Math.max(...cards.map((c) => [...c.querySelector('.v4-add-name').textContent].length)),
    欄の中の字: [...document.querySelectorAll('.v4-add p')].length,
    欄の横はみ出し: (() => { const p = document.querySelector('.v4-add').closest('.v4-surface'); return p.scrollWidth - p.clientWidth; })(),
    style属性: document.querySelectorAll('.v4-add [style]').length,
  };
};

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
    const look = await call(pg, Q_LOOK);
    ok('W10-1f 札の見た目(字 14px 以上・押す所 44px 以上・名前 6 字まで・説明の文なし・はみ出さない)',
      look.数 === 44 && look.図形 === 7 && look.小さい札の全部 === 0 && /* 基本 6・図形 7(書き戻し 2 の Z2)・集まり 4・ひな形 9(第 4 版 10 章)・できた部品 4・フォーム 14(11 章) */ look.小さい字 === 0 && look.小さい札 === 0 && look.はみ出す札 === 0 && look.字の長さ <= 6 && look.欄の中の字 === 0 && look.欄の横はみ出し <= 0 && look.style属性 === 0, look);

    const c = await clickCases(pg);
    ok('W10-1a クリックで足す先(何も選ばない・箱・箱でない物)が 2-1 のとおり・足した物が選ばれ・戻す 1 回で元',
      c.res.every((x) => x.合う) && c.戻した後.every((x) => x === BASE_SIG) && !c.戻すが残る, c);

    const sets = await setCases(pg);
    ok('W10-1b 集まり 4 つが期待の形・id が重ならない・足した物が選ばれ・戻す 1 回で元', sets.length === 4 && sets.every((x) => x.合う && x.戻す1回で元), { sets });

    const d = await dragCases(pg);
    ok('W10-1c 真ん中へドラッグで、落とした箱と順番に入る・左の欄で離す/Esc は何も足さない', d.every((x) => x.合う && x.選び !== false), { d });

    const f = await freeCases(pg);
    ok('W10-1d Alt を押して離すと自由・離した所との差 1px 以内・タブレットは並ぶ・箱の高さ px とタブレットの中身に合わせる・戻す 1 回で元', f.every((x) => x.合う && x.戻す1回で元), { f });

    await pg.ev('window.v4studio.select(null)');
    await pressCard(pg, 'setProductCard');
    await pg.waitFor(inPage(Q_SETTLED), 8000);
    await sleep(500);
    await pg.shot(path.join(SHOT, 'left-open.png'));
    ok('W10-1 例外・エラーの記録 0', pg.errors.length === 0, { エラー: pg.errors.slice(0, 4) });
    await pg.close();
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-add-browser-result.json'), JSON.stringify(R, null, 2));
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
