// ズームの直しと、ページを縦に並べる(設計書_ズームとページの並び.md の 4)の本物のブラウザの確かめ(Chrome を頭なしで動かす。この PC の中・127.0.0.1 だけ)
// Z-1 縮め 0.5・1.5・1 で、ページの物の測り(窓の px)が同じ・上に重ねた枠のずれ 2px 以内
// Z-2 縮めを変えた直後も、作業スペースの物の大きさ(ページの px に直した数)が変わらない(決まりの高さ 80 に跳ばない)。ページとの距離も同じ
// Z-3 縮めを 1 → 0.5 → 1.5 → 1 と戻すと、位置・大きさが元どおり
// Z-4 縮め 0.5 と 1.5 で、自由の物を画面の 100px 引くと置く所が 100 / 縮め 動く・右のつまみを 60px 引くと幅が 60 / 縮め 変わる(差 1 以内)
// Z-5 短いページで、白い画面の高さ(ページの px)が縮めで変わらない
// Z-6 縮めを変えても、保存した site.json と書き出したファイルが 1 字も変わらない
// Z-7 ページの上の Ctrl+ホイール・Ctrl と + ・Ctrl と 0 で、工房の縮めが変わる
// P-1 並びの「ページを足す」と左の欄の「ページを足す」で、今のページのすぐ次にページが入り、編集画面で今のページのすぐ下に出る
// P-2 並びの小さな窓を押すとそのページを選べて、物を足せる(そのページの値だけ変わる)。外の物の位置は変わらない
// P-3 札のダブルクリックで名前を変えられ、左の欄の[下へ]で順番を変えると、並びの札と位置が付いてくる
// P-4 保存して開き直すと、ページの数・順番・名前が残り、並びも同じ順
// P-5 書き出しに全部のページのファイルが出る
// P-6 画面のエラー(例外・エラーの記録)が 0
// 動かし方: node tests/v4-zoom-pages-browser.mjs      (1 本ずつ。ほかの台本と同時に動かさない)
// 外へは通信しない。サーバーは空き番号(port 0)。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 書き先: 出力/_tmp/v4zp-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-zoom-pages/(画面撮り)・出力/_tmp/v4-zoom-pages-browser-result.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { checkSite } from '../public/shared/model.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `v4zp-${process.pid}`);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-zoom-pages');
const PUB = process.env.V4_ZP_PUBLIC && path.resolve(process.env.V4_ZP_PUBLIC).startsWith(path.join(ROOT, '出力', '_tmp') + path.sep)
  ? path.resolve(process.env.V4_ZP_PUBLIC) : path.join(ROOT, 'public');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), public: path.relative(ROOT, PUB), 項目: {} };
const ok = (name, pass, detail) => { R.項目[name] = { pass: !!pass, ...detail }; console.log(pass ? '○' : '×', name, JSON.stringify(detail).slice(0, 500)); };
const near = (a, b, d = 1) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= d;

// ---------- サイトを作る(短いページ 1 枚。並ぶ字 1 つ・自由の字 1 つ) ----------
const T = (id, 字, extra = {}) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 'p' }, ...extra });
const FREE = (id, 字, left, top, width) => T(id, 字, { 見た目: { pc: { 位置: '自由', 置く所: { 左: left, 上: top }, 幅: width }, tablet: { 位置: '並ぶ' } } });
function makeSite(app) {
  const made = app.store.createSite('ズームとページの見本');
  const dir = app.store.siteDir(made.site.id);
  const site = JSON.parse(fs.readFileSync(path.join(dir, 'site.json'), 'utf8'));
  site.ページ[0].中身 = { id: 'e1', 種類: 'box', 中身: {}, 子: [T('e2', 'PAGE1-FLOW'), FREE('e3', 'PAGE1-FREE', 300, 160, 240)], 見た目: { pc: { 並び: '縦', すき間: 16, 内余白: [24, 24, 24, 24] } } };
  const c = checkSite(site);
  if (!c.ok) throw new Error('見本のサイトが model の確かめを通らない: ' + JSON.stringify(c.errors).slice(0, 300));
  fs.writeFileSync(path.join(dir, 'site.json'), JSON.stringify(site));
  return { id: site.id, dir };
}

// ---------- ブラウザの 1 画面 ----------
async function openShell(cdp, base, id, width, height) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const errors = [];
  const h = (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Runtime.exceptionThrown') errors.push('例外 ' + String((p.exceptionDetails.exception || {}).description || p.exceptionDetails.text).slice(0, 200));
    else if (m.method === 'Log.entryAdded' && p.entry.level === 'error' && !String(p.entry.text).startsWith('Failed to load resource')) errors.push('ログ ' + String(p.entry.text).slice(0, 160));
  };
  cdp.handlers.push(h);
  for (const d of ['Page', 'Runtime', 'Log']) await S(d + '.enable');
  await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setFocusEmulationEnabled', { enabled: true });
  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('評価の失敗: ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text));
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
  const mouse = (type, x, y, o = {}) => S('Input.dispatchMouseEvent', { type, x, y, button: o.button || 'none', buttons: o.buttons || 0, clickCount: o.clickCount || 0, modifiers: o.mods || 0, deltaX: o.dx || 0, deltaY: o.dy || 0 });
  const drag = async (a, b, steps = 14) => {
    await mouse('mouseMoved', a.x, a.y);
    await mouse('mousePressed', a.x, a.y, { button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= steps; i++) { await mouse('mouseMoved', a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps, { button: 'left', buttons: 1 }); await sleep(16); }
    await mouse('mouseReleased', b.x, b.y, { button: 'left', buttons: 0, clickCount: 1 });
    await sleep(150);
  };
  const click = async (p, count = 1) => {
    await mouse('mouseMoved', p.x, p.y);
    for (let i = 1; i <= count; i++) {
      await mouse('mousePressed', p.x, p.y, { button: 'left', buttons: 1, clickCount: i });
      await mouse('mouseReleased', p.x, p.y, { button: 'left', buttons: 0, clickCount: i });
    }
    await sleep(150);
  };
  const keyEv = (type, key, code, vk, mods = 0, text) => S('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk, modifiers: mods, ...(text ? { text } : {}) });
  const shot = async (file) => { const r = await S('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
  const go = async () => { await S('Page.navigate', { url: `${base}/v4/?site=${id}` }); await waitFor('!!(window.v4studio && window.v4studio.overlay && window.v4studio.workspace && window.v4studio.pageStack)'); };
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } };
  await go();
  return { ev, waitFor, mouse, drag, click, keyEv, shot, go, close, errors, S };
}

async function settle(pg) {
  await pg.waitFor('!!(v4studio.canvas.測り() && v4studio.overlay.live())', 20000);
  let last = '', same = 0;
  for (let i = 0; i < 120 && same < 5; i++) {
    const m = await pg.ev(`(() => { const m = v4studio.canvas.測り(); const f = document.querySelector(".canvas-frame").getBoundingClientRect(); const c = [...document.querySelectorAll(".v4-ws-item, .v4-ps-page:not([hidden])")].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)].join(","); }).join(";"); return m ? [m.rev, m.seq, f.left, f.top, f.width, f.height, v4studio.width().zoom, v4studio.page(), c].join(":") : ""; })()`);
    if (m === last && m !== '') same++; else { same = 0; last = m; }
    await sleep(70);
  }
}
const SITE = 'v4studio.site.read()';
const zoomTo = (pg, z) => pg.ev(`v4studio.setZoom(${z}); true`);
// 測り(窓の px)・枠(client を縮めで割り、窓の左上から)・作業スペースの物(1 枚目のページの左上が原点。ページの px)・白い画面の高さ(ページの px)
const snapshot = (pg) => pg.ev(`(() => {
  const z = v4studio.width().zoom;
  const m = v4studio.canvas.測り(); const items = Array.isArray(m) ? m : m.items;
  const fr = document.querySelector('.canvas-frame').getBoundingClientRect();
  const sr = v4studio.el.screen.getBoundingClientRect();
  const cur = (v4studio.pageStack.tops()[v4studio.page()] || 0);
  const mm = {}, ov = {};
  for (const r of items) { mm[r[0]] = r.slice(1, 5).map((v) => Math.round(v * 10) / 10); const q = v4studio.overlay.rectOf(r[0].replace(/^e-/, '')); if (q) ov[r[0]] = [(q.x - fr.left) / z, (q.y - fr.top) / z, q.w / z, q.h / z].map((v) => Math.round(v * 10) / 10); }
  const ws = [...document.querySelectorAll('.v4-ws-item')].map((e) => { const r = e.getBoundingClientRect(); return { id: e.dataset.wsId, x: (r.left - sr.left) / z, y: (r.top - sr.top) / z + cur, w: r.width / z, h: r.height / z }; });
  return { z, mm, ov, ws, screenH: sr.height / z, screenW: sr.width / z };
})()`);
const freeOf = (pg, id, pageIdx = 0) => pg.ev(`(() => { const f = (n) => n.id === '${id}' ? n : (n.子 || []).map(f).find(Boolean); const e = f(${SITE}.ページ[${pageIdx}].中身); const p = (e.見た目 || {}).pc || {}; return { 左: (p.置く所 || {}).左, 上: (p.置く所 || {}).上, 幅: p.幅 }; })()`);
const pagesNow = (pg) => pg.ev(`${SITE}.ページ.map((p) => ({ id: p.id, 名前: p.名前, ファイル名: p.ファイル名, 子: ((p.中身 || {}).子 || []).length }))`);
const exportBody = (pg) => pg.ev(`(async () => { const { kuchi } = await import('/shared/kuchi.mjs'); const r = await kuchi.exportSite(new URLSearchParams(location.search).get('site')); return r && r.body; })()`);
function exportFiles(body) {
  const dir = body && typeof body.出力先 === 'string' ? path.join(TMP, 'out', body.出力先.replace(/^出力[\\/]/, '')) : null;
  const files = {};
  const walk = (d) => { for (const n of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, n.name); if (n.isDirectory()) walk(p); else files[path.relative(dir, p).replace(/\\/g, '/')] = fs.readFileSync(p).toString('utf8'); } };
  if (dir && fs.existsSync(dir)) walk(dir);
  return files;
}
// 書き出しの中身から、書き出した時刻のように毎回変わる所を除いて比べる
const exportSig = (files) => JSON.stringify(Object.keys(files).sort().map((k) => [k, files[k].replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, 'T')]));

// ---------- 通し ----------
async function run(cdp, base, site) {
  const pg = await openShell(cdp, base, site.id, 1600, 1000);
  await zoomTo(pg, 1);
  await settle(pg);
  // 作業スペースに物を 1 つ置く(足す欄の「文字」を白い画面の右へ)
  await pg.ev(`v4studio.left.open('add'); true`);
  await sleep(300);
  const card = await pg.ev(`(() => { const c = document.querySelector('[data-add="text"]'); const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await zoomTo(pg, 0.5);
  await settle(pg);
  const sr0 = await pg.ev('(() => { const r = v4studio.el.screen.getBoundingClientRect(); return { r: r.right, t: r.top }; })()');
  await pg.drag(card, { x: sr0.r + 80, y: sr0.t + 60 });
  await pg.ev(`v4studio.left.close(); v4studio.select(null); v4studio.workspace.select(null); true`);
  await zoomTo(pg, 1);
  await sleep(200);
  await settle(pg);
  const base1 = await snapshot(pg);
  const savedBefore = await pg.ev('v4studio.save()').then(() => fs.readFileSync(path.join(site.dir, 'site.json'), 'utf8'));
  const exp0 = exportSig(exportFiles(await exportBody(pg)));
  await pg.shot(path.join(SHOT, '1_縮め100.png'));

  // ---- Z-1・Z-2・Z-3・Z-5 ----
  const rows = [];
  for (const z of [0.5, 1.5, 0.75, 1]) {
    await zoomTo(pg, z);
    await sleep(40); // 直後(次の測りの前)
    const quick = await snapshot(pg);
    await settle(pg);
    const later = await snapshot(pg);
    rows.push({ z, quick, later });
    if (z !== 1) await pg.shot(path.join(SHOT, `1_縮め${Math.round(z * 100)}.png`));
  }
  const diffMm = (a, b) => { let worst = 0; for (const k of Object.keys(a.mm)) { const x = a.mm[k], y = b.mm[k]; if (!y) return Infinity; for (let i = 0; i < 4; i++) worst = Math.max(worst, Math.abs(x[i] - y[i])); } return worst; };
  const diffOv = (s) => { let worst = 0; for (const k of Object.keys(s.ov)) { const x = s.mm[k], y = s.ov[k]; for (let i = 0; i < 4; i++) worst = Math.max(worst, Math.abs(x[i] - y[i])); } return worst; };
  const diffWs = (a, b) => { if (a.ws.length !== b.ws.length || !a.ws.length) return Infinity; let worst = 0; a.ws.forEach((w, i) => { const v = b.ws[i]; for (const k of ['x', 'y', 'w', 'h']) worst = Math.max(worst, Math.abs(w[k] - v[k])); }); return worst; };
  const z1 = rows.map((r) => ({ 縮め: r.z, 測りの差: diffMm(base1, r.later), 枠の差: Math.round(diffOv(r.later) * 10) / 10 }));
  ok('Z-1 縮め 0.5・1.5・0.75・1 で、ページの物の測り(窓の px)が同じ・上に重ねた枠のずれ 2px 以内(ページの px)', z1.every((r) => r.測りの差 <= 0.5 && r.枠の差 <= 2) && Object.keys(base1.mm).length >= 3 && Object.keys(base1.ov).length >= 3 && rows.every((r) => Object.keys(r.later.ov).length === Object.keys(r.later.mm).length), { 物の数: Object.keys(base1.mm).length, 枠の数: rows.map((r) => Object.keys(r.later.ov).length), 縮め: z1 });
  const z2 = rows.map((r) => ({ 縮め: r.z, 直後の差: Math.round(diffWs(base1, r.quick) * 10) / 10, 落ち着いた差: Math.round(diffWs(base1, r.later) * 10) / 10, 直後の高さ: r.quick.ws[0] && Math.round(r.quick.ws[0].h) }));
  ok('Z-2 縮めを変えた直後も、作業スペースの物の位置と大きさ(ページの px)が同じ(差 1.5 以内。80 に跳ばない)', base1.ws.length === 1 && Math.round(base1.ws[0].h) !== 80 && z2.every((r) => r.直後の差 <= 1.5 && r.落ち着いた差 <= 1.5), { はじめ: base1.ws[0], 縮め: z2 });
  const back = rows[rows.length - 1].later;
  ok('Z-3 縮めを 1 → 0.5 → 1.5 → 0.75 → 1 と戻すと、ページの物・作業スペースの物・白い画面の幅が元どおり', back.z === 1 && diffMm(base1, back) <= 0.5 && diffWs(base1, back) <= 1 && near(back.screenW, base1.screenW, 1), { 測りの差: diffMm(base1, back), 外の物の差: diffWs(base1, back), 幅: [base1.screenW, back.screenW] });
  const hs = [base1, ...rows.map((r) => r.later)].map((s) => Math.round(s.screenH));
  ok('Z-5 短いページで、白い画面の高さ(ページの px)が縮めで変わらない(差 2 以内)', hs.every((h) => Math.abs(h - hs[0]) <= 2), { 高さ: hs });

  // ---- Z-4 引く・大きさ(縮め 0.5 と 1.5) ----
  const z4 = [];
  for (const z of [0.5, 1.5]) {
    await zoomTo(pg, z);
    await settle(pg);
    await pg.ev(`(() => { const s = v4studio.el.stage, r = v4studio.overlay.rectOf('e3'); const sr = s.getBoundingClientRect(); s.scrollLeft += (r.x + r.w / 2) - (sr.left + sr.width / 2); s.scrollTop += (r.y + r.h / 2) - (sr.top + sr.height / 2); return true; })()`);
    await settle(pg);
    const p0 = await freeOf(pg, 'e3');
    const r0 = await pg.ev(`v4studio.overlay.rectOf('e3')`);
    await pg.drag({ x: r0.x + 20, y: r0.y + r0.h / 2 }, { x: r0.x + 120, y: r0.y + r0.h / 2 + 50 }, 16);
    await settle(pg);
    const p1 = await freeOf(pg, 'e3');
    await pg.ev(`v4studio.select('e3'); true`);
    await settle(pg);
    const r1 = await pg.ev(`v4studio.overlay.rectOf('e3')`);
    await pg.drag({ x: r1.x + r1.w, y: r1.y + r1.h / 2 }, { x: r1.x + r1.w + 60, y: r1.y + r1.h / 2 }, 12);
    await settle(pg);
    const p2 = await freeOf(pg, 'e3');
    const row = { 縮め: z, 左: [p0.左, p1.左], 上: [p0.上, p1.上], 幅: [p1.幅, p2.幅], 期待: { 左: 100 / z, 上: 50 / z, 幅: 60 / z } };
    row.ok = near(p1.左 - p0.左, 100 / z, 1.5) && near(p1.上 - p0.上, 50 / z, 1.5) && near(p2.幅 - p1.幅, 60 / z, 1.5);
    z4.push(row);
    await pg.ev('v4studio.undo(); v4studio.undo(); v4studio.select(null); true');
    await settle(pg);
  }
  ok('Z-4 縮め 0.5 と 1.5 で、自由の物を引くと置く所が 引いた px / 縮め 動き、右のつまみで幅が 引いた px / 縮め 変わる(差 1.5 以内)', z4.every((r) => r.ok), { 結果: z4 });

  // ---- Z-7 Ctrl+ホイール・Ctrl と + ・Ctrl と 0 ----
  await zoomTo(pg, 1);
  await settle(pg);
  const fr = await pg.ev(`(() => { const r = document.querySelector('.canvas-frame').getBoundingClientRect(); const s = v4studio.el.stage.getBoundingClientRect(); return { x: Math.max(r.left, s.left) + 100, y: Math.max(r.top, s.top) + 100 }; })()`);
  // ブラウザ自体の拡大を止めたか: 窓の泡の段(工房の受け手のあと)で defaultPrevented を見る
  await pg.ev(`window.__dp = []; window.addEventListener('wheel', (e) => { if (e.ctrlKey) window.__dp.push('w:' + e.defaultPrevented); }, { passive: true }); window.addEventListener('keydown', (e) => { if (e.ctrlKey) setTimeout(() => window.__dp.push('k' + e.key + ':' + e.defaultPrevented), 0); }, true); true`);
  await pg.mouse('mouseMoved', fr.x, fr.y);
  await pg.mouse('mouseWheel', fr.x, fr.y, { mods: 2, dy: -200 });
  await sleep(200);
  const zw = await pg.ev('v4studio.width().zoom');
  await pg.ev('document.activeElement && document.activeElement.blur && document.activeElement.blur(); true');
  await pg.keyEv('keyDown', '+', 'Semicolon', 187, 2);
  await pg.keyEv('keyUp', '+', 'Semicolon', 187, 2);
  await sleep(150);
  const zp = await pg.ev('v4studio.width().zoom');
  await pg.keyEv('keyDown', '0', 'Digit0', 48, 2);
  await pg.keyEv('keyUp', '0', 'Digit0', 48, 2);
  await sleep(150);
  const z0 = await pg.ev('v4studio.width().zoom');
  await pg.keyEv('keyDown', '-', 'Minus', 189, 2);
  await pg.keyEv('keyUp', '-', 'Minus', 189, 2);
  await sleep(150);
  const zm = await pg.ev('v4studio.width().zoom');
  const dp = await pg.ev('window.__dp');
  ok('Z-7 ページの上の Ctrl+ホイールで大きく・Ctrl と + でさらに大きく・Ctrl と 0 で 100%・Ctrl と - で小さく(工房の縮め。どれもブラウザの拡大は止める=defaultPrevented)',
    zw > 1.05 && zp > zw + 0.05 && z0 === 1 && zm < 0.95 && dp.join() === 'w:true,k+:true,k0:true,k-:true', { ホイール: zw, プラス: zp, ゼロ: z0, マイナス: zm, 止めた: dp });
  await zoomTo(pg, 1);
  await settle(pg);

  // ---- Z-6 保存した値と書き出しが変わらない ----
  const savedAfter = await pg.ev('v4studio.save()').then(() => fs.readFileSync(path.join(site.dir, 'site.json'), 'utf8'));
  const exp1 = exportSig(exportFiles(await exportBody(pg)));
  const strip = (t) => { const j = JSON.parse(t); delete j.保存の番号; delete j.保存した日時; return JSON.stringify(j); };
  ok('Z-6 縮めを何度変えても、保存した site.json と書き出したファイルが同じ(Z-4 は戻すで元に戻した)', strip(savedBefore) === strip(savedAfter) && exp0 === exp1 && exp0.length > 50, { 保存同じ: strip(savedBefore) === strip(savedAfter), 書き出し同じ: exp0 === exp1, 違う所: (() => { const a = JSON.parse(strip(savedBefore)), b = JSON.parse(strip(savedAfter)); return Object.keys({ ...a, ...b }).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => [k, JSON.stringify(a[k]).slice(0, 300), JSON.stringify(b[k]).slice(0, 300)]); })() });

  // ---- P-1 ページを足す(並びの押す所 → 左の欄の押す所) ----
  await zoomTo(pg, 0.5);
  await settle(pg);
  const p1id = await pg.ev('v4studio.page()');
  const wsBefore = (await snapshot(pg)).ws[0];
  await pg.ev(`document.querySelector('[data-ps-add]').scrollIntoView({ block: 'center' }); true`);
  await settle(pg);
  const addAt = await pg.ev(`(() => { const r = document.querySelector('[data-ps-add]').getBoundingClientRect(); const s = v4studio.el.screen.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, below: r.top >= s.bottom - 1, gap: r.top - s.bottom }; })()`);
  await pg.click(addAt);
  await settle(pg);
  const after1 = await pagesNow(pg);
  const p2id = await pg.ev('v4studio.page()');
  const tops1 = await pg.ev('v4studio.pageStack.tops()');
  const g1 = await pg.ev(`(() => { const z = v4studio.width().zoom; const s = v4studio.el.screen.getBoundingClientRect(); const p = document.querySelector('.v4-ps-page[data-ps-page="${p1id}"]'); const q = p.getBoundingClientRect(); return { prevVisible: !p.hidden, prevAbove: q.bottom <= s.top + 1, gap: Math.round((s.top - q.bottom) / z) }; })()`);
  // 1 枚目を選んで、左の欄の「ページを足す」=1 枚目のすぐ次(2 枚目)に入る
  const prev1 = await pg.ev(`(() => { const r = document.querySelector('.v4-ps-page[data-ps-page="${p1id}"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(40, r.height / 2) }; })()`);
  await pg.click(prev1);
  await settle(pg);
  const back1 = await pg.ev('v4studio.page()');
  await pg.ev(`v4studio.left.open('pages'); true`);
  await sleep(200);
  await pg.ev(`document.querySelector('.v4-page-add').click(); true`);
  await settle(pg);
  const after2 = await pagesNow(pg);
  const p3id = await pg.ev('v4studio.page()');
  const tops2 = await pg.ev('v4studio.pageStack.tops()');
  ok('P-1 並びの[ページを足す](今のページのすぐ下にある)で 2 枚目ができて選ばれ、白い画面が 1 枚目の窓のすぐ下に出る。1 枚目で左の欄の[ページを足す]を押すと、1 枚目のすぐ次に入る',
    addAt.below && after1.length === 2 && after1[1].id === p2id && p2id !== p1id && tops1[p2id] > tops1[p1id] && g1.prevVisible && g1.prevAbove && near(g1.gap, 72, 2) &&
    back1 === p1id && after2.length === 3 && after2[0].id === p1id && after2[1].id === p3id && after2[2].id === p2id && tops2[p1id] < tops2[p3id] && tops2[p3id] < tops2[p2id],
    { 押す所が下: addAt, 一回目: after1.map((p) => p.名前), 上: tops1, 窓: g1, 二回目: after2.map((p) => p.名前), 上2: tops2 });
  await pg.shot(path.join(SHOT, '2_ページの並び.png'));

  // ---- P-2 3 枚目(いちばん下)を押して選び、物を足す。外の物は動かない ----
  const prev3 = await pg.ev(`(() => { const e = document.querySelector('.v4-ps-page[data-ps-page="${p2id}"]'); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(40, r.height / 2) }; })()`);
  await settle(pg);
  const prev3b = await pg.ev(`(() => { const r = document.querySelector('.v4-ps-page[data-ps-page="${p2id}"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(40, r.height / 2), top: r.top }; })()`);
  await pg.click(prev3b);
  await settle(pg);
  const sel3 = await pg.ev(`(() => { const s = v4studio.el.screen.getBoundingClientRect(); return { page: v4studio.page(), screenTop: s.top }; })()`);
  const pagesB = JSON.stringify((await pg.ev(`${SITE}.ページ`)).filter((p) => p.id !== p2id));
  await pg.ev(`v4studio.left.open('add'); true`);
  await sleep(300);
  const card2 = await pg.ev(`(() => { const c = document.querySelector('[data-add="text"]'); const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  const scr = await pg.ev('(() => { const r = v4studio.el.screen.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 30 }; })()');
  const dbg2 = await pg.ev(`(() => { const f = v4studio.el.host.querySelector('iframe').getBoundingClientRect(); const h = document.elementFromPoint(${scr.x}, ${scr.y}); return { frame: [f.left, f.top, f.width, f.height].map(Math.round), hit: h ? h.className + '|' + h.tagName : null, live: v4studio.overlay.live(), m: !!v4studio.canvas.測り() }; })()`);
  await pg.drag(card2, scr);
  await settle(pg);
  const toast2 = await pg.ev(`document.getElementById('v4-toast').textContent`);
  await pg.shot(path.join(SHOT, '2b_足した後.png'));
  await pg.ev(`v4studio.left.close(); true`);
  const after3 = await pagesNow(pg);
  const pagesA = JSON.stringify((await pg.ev(`${SITE}.ページ`)).filter((p) => p.id !== p2id));
  const wsAfter = (await snapshot(pg)).ws[0];
  ok('P-2 いちばん下のページの窓を押すと、そのページを選び(白い画面が窓の所に来る)、物を足すとそのページだけ変わる。外の物の位置(ページの px)は同じ',
    sel3.page === p2id && near(sel3.screenTop, prev3b.top, 3) && after3[2].子 === 1 && pagesB === pagesA && !!wsAfter && near(wsAfter.x, wsBefore.x, 1.5) && near(wsAfter.y, wsBefore.y, 1.5),
    { 様子: dbg2, 知らせ: toast2, 落とした所: scr, 選んだ: sel3.page === p2id, 画面の上: [prev3b.top, sel3.screenTop], 子の数: after3.map((p) => p.子), ほかのページ同じ: pagesB === pagesA, 外の物: [wsBefore, wsAfter] });

  // ---- P-3 札のダブルクリックで名前を変える・左の欄の[下へ]で順番を変える ----
  const lab = await pg.ev(`(() => { const e = document.querySelector('[data-ps-label="${p3id}"]'); e.scrollIntoView({ block: 'center' }); return true; })()`);
  await settle(pg);
  const labAt = await pg.ev(`(() => { const r = document.querySelector('[data-ps-label="${p3id}"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await pg.click(labAt, 2);
  await sleep(250);
  const editing = await pg.ev(`!!document.querySelector('input.v4-page-input') && document.activeElement === document.querySelector('input.v4-page-input')`);
  await pg.ev(`(() => { const i = document.querySelector('input.v4-page-input'); i.value = ''; return true; })()`);
  await pg.S('Input.insertText', { text: 'NEWNAME-3' });
  await pg.keyEv('keyDown', 'Enter', 'Enter', 13);
  await pg.keyEv('keyUp', 'Enter', 'Enter', 13);
  await settle(pg);
  const labelText = await pg.ev(`document.querySelector('[data-ps-label="${p3id}"]').textContent`);
  // 順番: 今は p3(2 枚目)を選んでいる → [下へ] で 3 枚目へ
  const selNow = await pg.ev('v4studio.page()');
  await pg.ev(`document.querySelector('[data-act="down"]').click(); true`);
  await settle(pg);
  const after4 = await pagesNow(pg);
  const tops4 = await pg.ev('v4studio.pageStack.tops()');
  const labelsOrder = await pg.ev(`[...document.querySelectorAll('.v4-ps-label')].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((e) => e.dataset.psLabel)`);
  ok('P-3 並びの札のダブルクリックで名前の欄が開き、名前を変えると札が付いてくる。左の欄の[下へ]で順番を変えると、並びの位置と札の順が付いてくる',
    editing && labelText === 'NEWNAME-3' && selNow === p3id && after4.map((p) => p.id).join() === [p1id, p2id, p3id].join() && tops4[p2id] < tops4[p3id] && labelsOrder.join() === [p1id, p2id, p3id].join() && after4[2].名前 === 'NEWNAME-3',
    { 欄が開いた: editing, 札: labelText, 順: after4.map((p) => p.名前), 札の順: labelsOrder, 上: tops4 });
  await pg.shot(path.join(SHOT, '3_名前と順番.png'));

  // ---- P-7 3 枚の並びで縮めを変える(点検 M2・L2)。今のページは 3 枚目(p3) ----
  const stackAt = () => pg.ev(`(() => { const z = v4studio.width().zoom; const t = v4studio.pageStack.tops(), h = v4studio.pageStack.heights(); const cur = v4studio.page(); const sr = v4studio.el.screen.getBoundingClientRect(); const oy = sr.top - t[cur] * z; const out = { z, cur, tops: t, bad: [] }; for (const e of document.querySelectorAll('.v4-ps-page')) { const id = e.dataset.psPage; const r = e.getBoundingClientRect(); if (Math.abs((r.top - oy) - t[id] * z) > 2 || Math.abs(r.height - h[id] * z) > 2 || Math.abs(r.left - sr.left) > 1 || Math.abs(r.width - sr.width) > 1) out.bad.push(id); const f = e.querySelector('iframe'); const tr = f ? getComputedStyle(f).transform : ''; const sc = tr && tr !== 'none' ? parseFloat(tr.slice(7)) : 1; if (Math.abs(sc - z) > 0.002) out.bad.push(id + ':scale' + sc); } out.n = document.querySelectorAll('.v4-ps-page').length; return out; })()`);
  const p7 = [];
  for (const z of [0.5, 1.5, 1]) { await zoomTo(pg, z); await settle(pg); p7.push(await stackAt()); }
  const topsSame = p7.every((r) => Object.keys(p7[0].tops).every((k) => near(r.tops[k], p7[0].tops[k], 1)));
  await zoomTo(pg, 0.75);
  await settle(pg);
  const za = await pg.ev(`(() => { const s = v4studio.el.stage.getBoundingClientRect(); const x = s.left + s.width / 2, y = s.top + s.height / 2; const z = v4studio.width().zoom; const sr = v4studio.el.screen.getBoundingClientRect(); const c = v4studio.pageStack.tops()[v4studio.page()]; return { x, y, px: (x - sr.left) / z, py: (y - sr.top) / z + c }; })()`);
  await pg.ev(`v4studio.workspace.zoomAt(1.5, ${za.x}, ${za.y}); true`);
  await settle(pg);
  const zb = await pg.ev(`(() => { const z = v4studio.width().zoom; const sr = v4studio.el.screen.getBoundingClientRect(); const c = v4studio.pageStack.tops()[v4studio.page()]; return { z, px: (${za.x} - sr.left) / z, py: (${za.y} - sr.top) / z + c }; })()`);
  ok('P-7 3 枚の並びで縮めを 0.5・1.5・1 と変えても、各ページの上の位置(ページの px)は同じ。小さな窓は 位置・高さ = ページの px × 縮め・窓の中も同じ縮め。3 枚目を選んだままのズームでも、中心の点が動かない',
    p7.every((r) => r.bad.length === 0 && r.n === 2 && r.cur === p3id) && topsSame && zb.z === 1.5 && near(zb.px, za.px, 2) && near(zb.py, za.py, 2),
    { 並び: p7.map((r) => ({ 縮め: r.z, 上: r.tops, ずれ: r.bad, 窓: r.n })), 中心: [za, zb] });

  // ---- P-8 3 枚目を選んだまま、外の物を置く・動かす(点検 M3。原点は 1 枚目のページの左上) ----
  await zoomTo(pg, 0.5);
  await settle(pg);
  const wsN0 = await pg.ev(`(${SITE}.作業スペース || []).length`);
  await pg.ev(`v4studio.left.open('add'); true`);
  await sleep(300);
  await settle(pg);
  // 白い画面の右に 200px 以上の地が見えるように、地を横に送る
  await pg.ev(`(() => { const s = v4studio.el.stage; const sr = v4studio.el.screen.getBoundingClientRect(); const st = s.getBoundingClientRect(); s.scrollLeft += sr.right - (st.right - 240); s.scrollTop += sr.top - (st.top + 60); return true; })()`);
  await settle(pg);
  const card3 = await pg.ev(`(() => { const c = document.querySelector('[data-add="text"]'); const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  const dropP = await pg.ev(`(() => { const z = v4studio.width().zoom; const sr = v4studio.el.screen.getBoundingClientRect(); const st = v4studio.el.stage.getBoundingClientRect(); const c = v4studio.pageStack.tops()[v4studio.page()]; const x = sr.right + 120, y = Math.max(st.top + 80, Math.min(st.bottom - 80, sr.top + 100)); return { x, y, 左: (x - sr.left) / z, 上: (y - sr.top) / z + c, c }; })()`);
  await pg.drag(card3, dropP);
  await settle(pg);
  await pg.ev(`v4studio.left.close(); true`);
  await settle(pg);
  const wsLast = () => pg.ev(`(() => { const a = ${SITE}.作業スペース || []; const it = a[a.length - 1]; return it ? { n: a.length, id: it.要素.id, 左: it.左, 上: it.上 } : null; })()`);
  const wsAdded = await wsLast();
  let wsMoved = null;
  if (wsAdded) {
    const c3 = await pg.ev(`(() => { const e = document.querySelector('.v4-ws-item[data-ws-id="${wsAdded.id}"]'); const r = e.getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 30), y: r.top + Math.min(r.height / 2, 8) }; })()`);
    await pg.drag(c3, { x: c3.x + 60, y: c3.y + 40 });
    await settle(pg);
    wsMoved = await wsLast();
  }
  ok('P-8 3 枚目を選んだまま縮め 0.5 で、足す欄のカードを外へ落とすと、外の物の左・上は 1 枚目の左上が原点の数(差 2 以内)。引くと 引いた px / 縮め だけ動く',
    !!wsAdded && wsAdded.n === wsN0 + 1 && dropP.c > 0 && near(wsAdded.左, dropP.左, 2) && near(wsAdded.上, dropP.上, 2) && !!wsMoved && near(wsMoved.左 - wsAdded.左, 120, 2) && near(wsMoved.上 - wsAdded.上, 80, 2),
    { 前の数: wsN0, 落とした所: dropP, 置いた: wsAdded, 動かした: wsMoved });
  // 戻すのは、この試しで増えた分だけ(多く戻すと P-3 の名前・並びまで戻る)
  const undoN = (wsAdded && wsAdded.n === wsN0 + 1 ? 1 : 0) + (wsMoved && (wsMoved.左 !== wsAdded.左 || wsMoved.上 !== wsAdded.上) ? 1 : 0);
  for (let i = 0; i < undoN; i++) await pg.ev('v4studio.undo(); true');
  await pg.ev('v4studio.workspace.select(null); true');
  await settle(pg);

  // ---- P-4 保存して開き直す ----
  await pg.ev('v4studio.save()');
  const disk = JSON.parse(fs.readFileSync(path.join(site.dir, 'site.json'), 'utf8')).ページ.map((p) => ({ id: p.id, 名前: p.名前 }));
  await pg.go();
  await settle(pg);
  const reopened = await pagesNow(pg);
  const labels2 = await pg.ev(`[...document.querySelectorAll('.v4-ps-label')].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((e) => e.textContent)`);
  ok('P-4 保存して開き直すと、ページの数・順番・名前が残り、並びの札も同じ順', reopened.length === 3 && JSON.stringify(reopened.map((p) => ({ id: p.id, 名前: p.名前 }))) === JSON.stringify(disk) && disk.map((p) => p.id).join() === [p1id, p2id, p3id].join() && labels2.join() === reopened.map((p) => p.名前).join(),
    { 保存: disk, 開き直し: reopened.map((p) => p.名前), 札: labels2 });

  // ---- P-5 書き出し ----
  const files = exportFiles(await exportBody(pg));
  const htmls = Object.keys(files).filter((k) => k.endsWith('.html'));
  const wantFiles = reopened.map((p) => (p.ファイル名 || '') + '.html');
  ok('P-5 書き出しに、3 枚のページのファイルが全部出る(1 枚目の字もある)', wantFiles.every((f) => htmls.some((h) => h.endsWith(f))) && Object.values(files).join('\n').includes('PAGE1-FLOW'), { 書き出したHTML: htmls, 期待: wantFiles });
  // ---- P-9 高いページ(点検 M5): 1 枚目に高さ 1500 の箱を足して選んでから、3 枚目の窓を押しても、押した窓の所に白い画面が来る ----
  await zoomTo(pg, 0.5);
  const tallOk = await pg.ev(`v4studio.change((d) => { d.ページ[0].中身.子.push({ id: 'e90', 種類: 'box', 中身: {}, 子: [], 見た目: { pc: { 高さ: 1500 } } }); }).ok`);
  await pg.ev(`v4studio.selectPage('${p1id}'); true`);
  await settle(pg);
  await sleep(700);
  await settle(pg);
  const dbg9 = await pg.ev(`(() => { const d = v4studio.site.read(); const p = d['ページ'].find((x) => x.id === '${p1id}'); return { cur: v4studio.page(), 子: p && p['中身']['子'].map((c) => c.id), 画面の高さ: Math.round(v4studio.el.screen.getBoundingClientRect().height), 縮め: v4studio.width().zoom }; })()`);
  await pg.ev(`document.querySelector('.v4-ps-page[data-ps-page="${p3id}"]').scrollIntoView({ block: 'center' }); true`);
  await settle(pg);
  const pv = await pg.ev(`(() => { const r = document.querySelector('.v4-ps-page[data-ps-page="${p3id}"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 20, top: r.top }; })()`);
  await pg.click(pv);
  await settle(pg);
  const after9a = await pg.ev(`v4studio.el.screen.getBoundingClientRect().top`);
  await sleep(700);
  await settle(pg);
  const after9 = await pg.ev(`(() => ({ page: v4studio.page(), top: v4studio.el.screen.getBoundingClientRect().top, h1: v4studio.pageStack.heights()['${p1id}'] }))()`);
  ok('P-9 高いページ(1 枚目に高さ 1500 の箱)を選んでから 3 枚目の窓を押しても、白い画面が押した窓の所に来て、あとで測り直しても動かない(差 3 以内)',
    tallOk === true && after9.page === p3id && near(after9a, pv.top, 3) && near(after9.top, pv.top, 3) && after9.h1 >= 1500,
    { 足せた: tallOk, 前: dbg9, 押した窓の上: pv.top, 直後: after9a, あと: after9 });

  ok('P-6 画面のエラー(例外・エラーの記録)が 0', pg.errors.length === 0, { エラー: pg.errors.slice(0, 5) });
  await pg.close();
}

async function main() {
  const pub = path.join(TMP, 'pub');
  fs.cpSync(PUB, pub, { recursive: true });
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  const site = makeSite(app);
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    await run(br.cdp, base, site);
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-zoom-pages-browser-result.json'), JSON.stringify(R, null, 2));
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
