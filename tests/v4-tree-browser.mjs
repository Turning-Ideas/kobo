// W11 が通す「レイヤー」の台本(設計書 第 4 版 7-3 の W11-1。単位 W11)
// 動かし方: node tests/v4-tree-browser.mjs
// この PC の中(127.0.0.1)だけ・空き番号(0 番)・外へは通信しない。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 待ちは「状態」で待つ(決まった時間だけ待たない。マウスの間の短い間は別)。
// 書き先: 出力/_tmp/v4tree-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-tree/(画面撮り)・出力/_tmp/v4-tree-browser-result.json
// 台本の自己確かめ: 環境変数 V4_TEST_PUBLIC で、見る public/ を 出力/_tmp/ の下の物に変えられる(わざと壊した写しで、台本が落ちるかを見るため)。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', 'v4tree-' + process.pid);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-tree');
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
const Q_ROOT = () => JSON.parse(JSON.stringify(window.v4studio.site.read()['ページ'][0]['中身']));
const Q_ROWS = () => [...document.querySelectorAll('.v4t-row')].map((b) => b.dataset.id + ':' + b.dataset.depth);
const Q_ROW = (id) => { const b = document.querySelector('.v4t-row[data-id="' + id + '"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
const Q_MARKS = () => [...document.querySelectorAll('.v4t-row')].filter((b) => /drop-/.test(b.className)).map((b) => b.dataset.id + ':' + (b.className.match(/drop-[a-z]+/) || [''])[0]);
const Q_CAN_UNDO = () => window.v4studio.canUndo();
const Q_SEL = () => window.v4studio.selected();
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
// その物が、真ん中の灰色の地の中で見えているか(窓の測り×縮め+窓の場所)
const Q_INVIEW = (id) => {
  const m = window.v4studio.canvas['測り']();
  const it = m && m.items.find((i) => i[0] === id);
  if (!it) return { 測りに無い: true };
  const f = document.querySelector('.canvas-frame'), fr = f.getBoundingClientRect(), s = fr.width / f.offsetWidth;
  const top = fr.top + it[2] * s, bottom = top + it[4] * s;
  const sb = window.v4studio.el.stage.getBoundingClientRect();
  return { 見える: top >= sb.top - 1 && bottom <= sb.bottom + 1, 上: Math.round(top), 下: Math.round(bottom), 地の上: Math.round(sb.top), 地の下: Math.round(sb.bottom), 動いた量: window.v4studio.el.stage.scrollTop };
};
const Q_ROW_INVIEW = (id) => {
  const b = document.querySelector('.v4t-row[data-id="' + id + '"]');
  const box = b && b.closest('.v4-pane-body');
  if (!b || !box) return { 行が無い: true };
  const r = b.getBoundingClientRect(), bb = box.getBoundingClientRect();
  return { 見える: r.top >= bb.top - 1 && r.bottom <= bb.bottom + 1, 動いた量: box.scrollTop, 欄の高さ: Math.round(bb.height), 全体の高さ: box.scrollHeight };
};
const Q_LOOK = () => {
  const rows = [...document.querySelectorAll('.v4t-row')];
  const small = [], tiny = [];
  let overflow = 0;
  const box = document.querySelector('.v4t-root');
  for (const b of rows) {
    const r = b.getBoundingClientRect();
    if (r.height < 44) tiny.push(b.dataset.id);
    for (const e of b.querySelectorAll('.v4t-name,.v4t-head')) if (parseFloat(getComputedStyle(e).fontSize) < 14) small.push(b.dataset.id);
    if (r.right > box.getBoundingClientRect().right + 1) overflow++;
  }
  const pane = document.querySelector('.v4-pane-body');
  return { 行: rows.length, 小さい字: small.length, 低い行: tiny.length, はみ出す行: overflow, 欄の横はみ出し: pane.scrollWidth - pane.clientWidth, style属性: document.querySelectorAll('.v4t-root [style]').length, 絵記号の無い行: rows.filter((b) => !b.querySelector('.v4t-ic > *')).length };
};

// ---------- 見本のサイト ----------
//  e1(ページの箱)─ e2(箱・背が高い)─ e3(文字)
//                 ├ e4(文字)
//                 ├ e5(箱・背が高い)─ e6(文字)
//                 └ e7(箱・背が高い)─ e8(文字)
const BASE_SIG = 'e1:box(e2:box(e3:text),e4:text,e5:box(e6:text),e7:box(e8:text))';
const tall = (n) => ({ pc: { 背景: '#dce6fb', 内余白: [n, 24, n, 24] } });
const T = (id, s) => ({ id, 種類: 'text', 中身: { 字: s, 見出しの段: 'p' } });
function baseKids() {
  return [
    { id: 'e2', 種類: 'box', 中身: {}, 見た目: tall(400), 子: [T('e3', '一つ目の字')] },
    T('e4', '二つ目の字'),
    { id: 'e5', 種類: 'box', 中身: {}, 見た目: tall(400), 子: [T('e6', '三つ目の字')] },
    { id: 'e7', 種類: 'box', 中身: {}, 見た目: tall(400), 子: [T('e8', '四つ目の字')] },
  ];
}
// 箱を 7 段入れ子にする(根が 1 段目・e8 が 8 段目の箱)+ 2 段目の文字 e9
function deepKids() {
  let inner = { id: 'e8', 種類: 'box', 中身: {}, 子: [] };
  for (let n = 7; n >= 2; n--) inner = { id: 'e' + n, 種類: 'box', 中身: {}, 子: [inner] };
  return [inner, T('e9', '浅い字')];
}
function manyKids() {
  const k = [];
  for (let i = 2; i <= 36; i++) k.push(T('e' + i, '文字' + i));
  return k;
}
function makeSite(app, name, kids) {
  const made = app.store.createSite(name);
  const file = path.join(app.store.siteDir(made.site.id), 'site.json');
  const site = JSON.parse(fs.readFileSync(file, 'utf8'));
  site.ページ[0].中身.子 = kids;
  fs.writeFileSync(file, JSON.stringify(site));
  return made.site.id;
}
const sig = (el) => el.id + ':' + el['種類'] + (el['子'] && el['子'].length ? '(' + el['子'].map(sig).join(',') + ')' : '');
const sigNow = async (pg) => sig(await call(pg, Q_ROOT));

// ---------- マウス ----------
const mouse = (pg, type, x, y, mods = 0) => pg.S('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: type === 'mouseMoved' ? 0 : 1, modifiers: mods });
async function clickRow(pg, id) {
  const r = await call(pg, Q_ROW, id);
  const x = r.x + r.w / 2, y = r.y + r.h / 2;
  await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await mouse(pg, 'mousePressed', x, y);
  await mouse(pg, 'mouseReleased', x, y);
}
// 行 src から、行 dst の上から frac の所(0=上の端・1=下の端)まで引く。離す前の印を返す。escape=true なら Esc で取り消す
async function dragRow(pg, src, dst, frac, { escape = false } = {}) {
  const a = await call(pg, Q_ROW, src), b = await call(pg, Q_ROW, dst);
  const from = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const to = { x: b.x + b.w / 2, y: b.y + b.h * frac };
  await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y });
  await mouse(pg, 'mousePressed', from.x, from.y);
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    await mouse(pg, 'mouseMoved', from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps);
    await sleep(15);
  }
  await pg.waitFor('!!document.querySelector(".v4t-ghost") && document.querySelectorAll(".v4t-row[class*=drop-]").length === 1', 3000);
  const marks = await call(pg, Q_MARKS);
  const ghost = await pg.ev('(() => { const g = document.querySelector(".v4t-ghost"); return g ? g.dataset.ok : null; })()');
  if (escape) {
    await pg.S('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await pg.S('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  }
  await mouse(pg, 'mouseReleased', to.x, to.y);
  return { marks, ghost };
}

// ---------- 場面 ----------
async function openLayers(cdp, base, id, h = 900) {
  const pg = await openPage(cdp, base + '/v4/?site=' + id, 1280, h);
  await pg.waitFor('!!(window.v4studio && window.v4studio.canvas && window.v4studio.canvas["測り"]())', 12000);
  await pg.waitFor('!!document.querySelector("[data-rail=layers]")', 8000);
  await pg.ev('document.querySelector("[data-rail=layers]").click()');
  await pg.waitFor('document.querySelectorAll(".v4t-row").length > 0', 6000);
  await pg.waitFor(inPage(Q_SETTLED), 8000);
  // 欄が開いて窓が縮む(見た目の動き)が止まるまで待つ(窓の幅が 4 回続けて同じ)
  let last = -1, same = 0;
  for (let i = 0; i < 60 && same < 4; i++) {
    const w = await pg.ev('document.querySelector(".canvas-frame").getBoundingClientRect().width');
    same = w === last ? same + 1 : 0;
    last = w;
    await sleep(80);
  }
  return pg;
}
const settle = (pg) => pg.waitFor(inPage(Q_SETTLED), 8000);

// ---------- W11-1a〜d: 見本 4 つ(前へ・後ろへ・箱の中へ・入らない) ----------
async function moveCase(cdp, base, app, name, src, dst, frac, expectSig, expectMark) {
  const id = makeSite(app, name, baseKids());
  const pg = await openLayers(cdp, base, id);
  const before = await sigNow(pg);
  const d = await dragRow(pg, src, dst, frac);
  await pg.waitFor('document.querySelectorAll(".v4t-ghost").length === 0', 3000);
  await pg.waitFor('window.v4studio.canUndo()', 3000);
  await settle(pg);
  const after = await sigNow(pg);
  const rows = await call(pg, Q_ROWS);
  const undoCan = await call(pg, Q_CAN_UNDO);
  await pg.ev('document.getElementById("btn-undo").click()');
  await pg.waitFor('!window.v4studio.canUndo()', 3000);
  await settle(pg);
  const undone = await sigNow(pg);
  const stillCanUndo = await call(pg, Q_CAN_UNDO);
  const sel = await call(pg, Q_SEL);
  await pg.close();
  return {
    名前: name, 前: before, 後: after, 期待: expectSig, 入る線: d.marks, 線の期待: expectMark, 札: d.ghost, 欄の行の並び: rows.join(','),
    合う: before === BASE_SIG && after === expectSig && d.marks.join() === expectMark && d.ghost === 'true' && undoCan && undone === BASE_SIG && !stillCanUndo && sel === src,
    戻す1回で元: undone === BASE_SIG && !stillCanUndo,
    エラー: pg.errors.slice(0, 2),
  };
}

async function w111(cdp, base, app) {
  const res = [];
  // 前へ: 箱 e5 を 文字 e4 の上半分へ → e4 の前
  res.push(await moveCase(cdp, base, app, '前へ', 'e5', 'e4', 0.2, 'e1:box(e2:box(e3:text),e5:box(e6:text),e4:text,e7:box(e8:text))', 'e4:drop-before'));
  // 後ろへ: 箱 e2 を 文字 e4 の下半分へ → e4 の後ろ
  res.push(await moveCase(cdp, base, app, '後ろへ', 'e2', 'e4', 0.8, 'e1:box(e4:text,e2:box(e3:text),e5:box(e6:text),e7:box(e8:text))', 'e4:drop-after'));
  // 箱の中へ: 文字 e4 を 箱 e7 の真ん中へ → e7 の最後の子
  res.push(await moveCase(cdp, base, app, '箱の中へ', 'e4', 'e7', 0.5, 'e1:box(e2:box(e3:text),e5:box(e6:text),e7:box(e8:text,e4:text))', 'e7:drop-inside'));
  ok('W11-1a 行を引くと 前へ・後ろへ・箱の中へ が期待の形になり、入る線が出て、戻す 1 回で元に戻る', res.every((x) => x.合う), { 見本: res });
}

// 入らない形: 自分の中・9 段目・根の外・Esc
async function w111b(cdp, base, app) {
  const out = {};
  // (1) 自分の中: 箱 e2 を 自分の子 e3 へ
  {
    const id = makeSite(app, '入らない1', baseKids());
    const pg = await openLayers(cdp, base, id);
    const d = await dragRow(pg, 'e2', 'e3', 0.8);
    await pg.waitFor('document.querySelectorAll(".v4t-ghost").length === 0', 3000);
    await sleep(150);
    out.自分の中 = { 線: d.marks, 札: d.ghost, 形: await sigNow(pg), 戻すが効く: await call(pg, Q_CAN_UNDO), 知らせ: await pg.ev('(document.getElementById("v4-toast")||{}).textContent || ""') };
    await pg.close();
  }
  // (2) 9 段目: 浅い文字 e9 を 8 段目の箱 e8 の中へ
  {
    const id = makeSite(app, '入らない2', deepKids());
    const pg = await openLayers(cdp, base, id);
    const rows = await call(pg, Q_ROWS);
    const d = await dragRow(pg, 'e9', 'e8', 0.5);
    await pg.waitFor('document.querySelectorAll(".v4t-ghost").length === 0', 3000);
    await sleep(150);
    out.九段目 = { 段: rows.slice(-2), 線: d.marks, 札: d.ghost, 形: (await sigNow(pg)).slice(-40), 戻すが効く: await call(pg, Q_CAN_UNDO), 知らせ: await pg.ev('(document.getElementById("v4-toast")||{}).textContent || ""') };
    await pg.close();
  }
  // (3) Esc: 引いている途中で Esc → 何も変わらない
  {
    const id = makeSite(app, '入らない3', baseKids());
    const pg = await openLayers(cdp, base, id);
    const d = await dragRow(pg, 'e4', 'e7', 0.5, { escape: true });
    await pg.waitFor('document.querySelectorAll(".v4t-ghost").length === 0', 3000);
    await sleep(150);
    out.Esc = { 線: d.marks, 形: await sigNow(pg), 戻すが効く: await call(pg, Q_CAN_UNDO), 札が残る: await pg.ev('document.querySelectorAll(".v4t-ghost").length'), 印が残る: (await call(pg, Q_MARKS)).length };
    await pg.close();
  }
  const a = out.自分の中, b = out.九段目, c = out.Esc;
  ok('W11-1b 入れない形(自分の中・9 段目)は、赤い印が出て、離しても形が変わらず・履歴に積まず・知らせが出る。Esc で取り消せる',
    a.線.join() === 'e3:drop-no' && a.札 === 'false' && a.形 === BASE_SIG && !a.戻すが効く && a.知らせ.length > 0 &&
    b.線.join() === 'e8:drop-no' && b.札 === 'false' && /e8:box\){6},e9:text\)$/.test(b.形) && !b.戻すが効く && b.知らせ.length > 0 &&
    c.線.join() === 'e7:drop-inside' && c.形 === BASE_SIG && !c.戻すが効く && c.札が残る === 0 && c.印が残る === 0, out);
}

// ---------- W11-1c: 行を押すと、真ん中がその物の見える所まで動く / 真ん中で選ぶと、行が欄の中で見える所へ動く ----------
async function w111c(cdp, base, app) {
  const id = makeSite(app, '見える所', baseKids());
  const pg = await openLayers(cdp, base, id);
  const first = await call(pg, Q_INVIEW, 'e8');
  await clickRow(pg, 'e8');
  await pg.waitFor('window.v4studio.selected() === "e8"', 3000);
  await pg.waitFor('window.v4studio.el.stage.scrollTop > 0', 3000);
  await sleep(200);
  const a = await call(pg, Q_INVIEW, 'e8');
  const sel = await call(pg, Q_SEL);
  await pg.shot(path.join(SHOT, 'tree-select-far.png'));
  // 上の物へ戻る
  await clickRow(pg, 'e3');
  await pg.waitFor('window.v4studio.selected() === "e3"', 3000);
  await pg.waitFor('window.v4studio.el.stage.scrollTop < 5', 3000);
  const b = await call(pg, Q_INVIEW, 'e3');
  const look = await call(pg, Q_LOOK);
  await pg.close();

  // 行が多いサイト: 真ん中で選んだ物の行が、欄の中で見える所へ動く
  const id2 = makeSite(app, '行が多い', manyKids());
  const pg2 = await openLayers(cdp, base, id2, 700);
  const r0 = await call(pg2, Q_ROW_INVIEW, 'e36');
  await pg2.ev('window.v4studio.select("e36")');
  await pg2.waitFor(inPage(() => { const b = document.querySelector('.v4t-row[data-id="e36"]'); const bb = b.closest('.v4-pane-body').getBoundingClientRect(), r = b.getBoundingClientRect(); return r.bottom <= bb.bottom + 1 && r.top >= bb.top - 1; }), 3000);
  const r1 = await call(pg2, Q_ROW_INVIEW, 'e36');
  await pg2.ev('window.v4studio.select("e2")');
  await pg2.waitFor(inPage(() => { const b = document.querySelector('.v4t-row[data-id="e2"]'); const bb = b.closest('.v4-pane-body').getBoundingClientRect(), r = b.getBoundingClientRect(); return r.bottom <= bb.bottom + 1 && r.top >= bb.top - 1; }), 3000);
  const r2 = await call(pg2, Q_ROW_INVIEW, 'e2');
  await pg2.shot(path.join(SHOT, 'tree-many.png'));
  await pg2.close();

  ok('W11-1c 行を押すと、真ん中がその物の見える所まで動く(上へも下へも)', first.見える === false && a.見える === true && sel === 'e8' && b.見える === true, { 押す前: first, 下の物: a, 上の物: b });
  ok('W11-1d 真ん中で選んだ物の行が、欄の中で見える所へ動く', r0.見える === false && r1.見える === true && r2.見える === true && r0.全体の高さ > r0.欄の高さ, { 選ぶ前: r0, 下の行: r1, 上の行: r2 });
  ok('W11-1e 行の見た目(字 14px 以上・行の高さ 44px 以上・絵記号つき・はみ出し 0・style 属性なし)', look.小さい字 === 0 && look.低い行 === 0 && look.絵記号の無い行 === 0 && look.はみ出す行 === 0 && look.欄の横はみ出し <= 0 && look.style属性 === 0 && look.行 === 8, look);
}

// ---------- W11-1f: キー(上下で行を移る) ----------
async function w111f(cdp, base, app) {
  const id = makeSite(app, 'キー', baseKids());
  const pg = await openLayers(cdp, base, id);
  await pg.ev('document.querySelector(".v4t-row[data-id=e1]").focus()');
  const key = async (k) => { await pg.S('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: k === 'ArrowDown' ? 40 : 38 }); await pg.S('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: k === 'ArrowDown' ? 40 : 38 }); };
  await key('ArrowDown'); await key('ArrowDown');
  await pg.waitFor('document.activeElement && document.activeElement.dataset && document.activeElement.dataset.id === "e3"', 2000);
  const a = await pg.ev('document.activeElement.dataset.id');
  await key('ArrowUp');
  await pg.waitFor('document.activeElement.dataset.id === "e2"', 2000);
  const b = await pg.ev('document.activeElement.dataset.id');
  await pg.S('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await pg.S('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await pg.waitFor('window.v4studio.selected() === "e2"', 2000);
  const sel = await call(pg, Q_SEL);
  await pg.shot(path.join(SHOT, 'tree-base.png'));
  ok('W11-1f 上下のキーで行を移り、Enter で選べる・例外 0', a === 'e3' && b === 'e2' && sel === 'e2' && pg.errors.length === 0, { 下2回: a, 上1回: b, 選び: sel, エラー: pg.errors.slice(0, 3) });
  await pg.close();
}

async function main() {
  const pub = path.join(TMP, 'pub');
  fs.cpSync(PUB_SRC, pub, { recursive: true });
  if (!fs.existsSync(path.join(pub, 'v4', 'tree.js'))) { ok('W11-1 public/v4/tree.js がある', false, { 理由: 'tree.js が無い' }); return; }
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    await w111(br.cdp, base, app);
    await w111b(br.cdp, base, app);
    await w111c(br.cdp, base, app);
    await w111f(br.cdp, base, app);
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-tree-browser-result.json'), JSON.stringify(R, null, 2));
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
