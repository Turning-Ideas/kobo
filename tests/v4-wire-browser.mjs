// 第 4 版 10 章「ワイヤーフレーム」と「作業スペースの見た目」の本物のブラウザの確かめ(WF-2。Chrome を頭なしで動かす。この PC の中・127.0.0.1 だけ)
// WF2-1 作業スペースの文字を押す → 右の欄「見た目」が開く → 字・字の形・大きさ・色を変える → 作業スペースの小さな窓の字が変わる
// WF2-2 その物をページへ引いて入れる → ページの中の物の字・形・大きさ・色が同じ
// WF2-3 作業スペースの箱の中の子を押すと、その子が選ばれ、見た目が変えられる(Delete で子だけ外れる)
// WF2-4 [ワイヤー表示] → 窓の中の色が灰色になる・絵が隠れる・サイトの値は変わらない。[仕上げ] で戻る
// WF2-5 ひな形 9 つを押して足す / ひな形を作業スペースへ引く → そこからページへ入れる
// WF2-6 自由レイアウト: 自由で置いた箱を引いて動かす・角で大きさ・重ねる(手前へ)・並べかえ(Alt+↑)
// WF2-7 スマホ幅(390)にして、ワイヤーフレームで横のはみ出しが無い
// WF2-8 仕上げで店内3D の 3D の面が出る・右の欄の「動き」で 3D の色を変える
// WF2-9 保存して開き直す → 配置とワイヤーフレームの切りかえが残る
// WF2-10 本物の「書き出す」→ ひな形と 3D がある・ワイヤーフレームの決まりは無い・作業スペースの物は無い
// WF2-11 画面のエラー 0
// 動かし方: node tests/v4-wire-browser.mjs   (1 本ずつ。ほかの台本と同時に動かさない)
// 外へは通信しない。サーバーは空き番号(port 0)。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 書き先: 出力/_tmp/v4wf-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-wire/(画面撮り)・出力/_tmp/v4-wire-browser-result.json
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { checkSite } from '../public/shared/model.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `v4wf-${process.pid}`);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-wire');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {} };
const ok = (name, pass, detail) => { R.項目[name] = { pass: !!pass, ...detail }; console.log(pass ? '○' : '×', name, JSON.stringify(detail).slice(0, 500)); };

// ---------- 見本の絵(PNG を作る) ----------
function crc32(buf) { let c, crc = 0xffffffff; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; }
function png(w, h, f) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const [r, g, b] = f(x, y); const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; } }
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// ---------- サイトを作る ----------
// ページ: e1 ─ e2(文字 PAGE-TEXT)・e3(橙の箱。子 e4 文字)・e5(絵)
// 作業スペース: w3(文字 WS-TEXT。見た目を直す物)・w1(箱。子 w2 文字 WS-INNER と w4 文字 WS-ONLY)・e2(文字 WS-DUP。ページの e2 と同じ id)
const T = (id, 字, pc) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 'p' }, ...(pc ? { 見た目: { pc } } : {}) });
function makeSite(app) {
  const made = app.store.createSite('WFの見本');
  const dir = app.store.siteDir(made.site.id);
  const site = JSON.parse(fs.readFileSync(path.join(dir, 'site.json'), 'utf8'));
  site.絵 = [{ id: 'a1', ファイル: 'a1.png', 種類: 'image/png', 横: 160, 縦: 100, バイト: 0, 元の名前: 'みせ.png', 隠す: false, 向き: 1 }];
  site.ページ[0].中身 = { id: 'e1', 種類: 'box', 中身: {}, 見た目: { pc: { 並び: '縦', すき間: 16, 内余白: [24, 24, 24, 24] } }, 子: [
    T('e2', 'PAGE-TEXT'),
    { id: 'e3', 種類: 'box', 中身: {}, 見た目: { pc: { 背景: '#ff8800', 内余白: [16, 16, 16, 16] } }, 子: [T('e4', 'ORANGE-INNER')] },
    { id: 'e5', 種類: 'image', 中身: { 絵: 'a1', 説明: '' }, 見た目: { pc: { 幅: 160 } } },
  ] };
  site.作業スペース = [
    { 要素: T('w3', 'WS-TEXT', { 字の大きさ: 18 }), 左: -520, 上: 40, 幅: 320 },
    { 要素: { id: 'w1', 種類: 'box', 中身: {}, 見た目: { pc: { 並び: '縦', すき間: 24, 内余白: [0, 0, 0, 0] } }, 子: [T('w2', 'WS-INNER', { 字の大きさ: 24 }), T('w4', 'WS-ONLY')] }, 左: -520, 上: 260, 幅: 320 },
    { 要素: T('e2', 'WS-DUP'), 左: -520, 上: 520, 幅: 320 }, // ページの e2 と同じ id(ページから外した物の番号は、ページでまた使われる)
  ];
  const c = checkSite(site);
  if (!c.ok) throw new Error('見本のサイトが model の確かめを通らない: ' + JSON.stringify(c.errors).slice(0, 300));
  fs.writeFileSync(path.join(dir, 'site.json'), JSON.stringify(site));
  fs.mkdirSync(path.join(dir, '絵'), { recursive: true });
  fs.writeFileSync(path.join(dir, '絵', 'a1.png'), png(160, 100, (x, y) => [200, (x * 255 / 160) % 256, (y * 255 / 100) % 256]));
  return site.id;
}

// ---------- ブラウザの 1 画面(窓の中へ入る口つき) ----------
async function openShell(cdp, base, id, width, height) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const errors = [], kids = [];
  const h = (m) => {
    const p = m.params || {};
    if (m.method === 'Target.detachedFromTarget') { const i = kids.findIndex((k) => k.sessionId === p.sessionId); if (i >= 0) kids.splice(i, 1); return; }
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Runtime.exceptionThrown') errors.push('例外 ' + String((p.exceptionDetails.exception || {}).description || p.exceptionDetails.text).slice(0, 200));
    else if (m.method === 'Log.entryAdded' && p.entry.level === 'error' && !String(p.entry.text).startsWith('Failed to load resource')) errors.push('ログ ' + String(p.entry.text).slice(0, 160));
    else if (m.method === 'Target.attachedToTarget' && p.targetInfo.type === 'iframe') kids.push({ sessionId: p.sessionId });
  };
  cdp.handlers.push(h);
  await S('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  for (const d of ['Page', 'Runtime', 'Log']) await S(d + '.enable');
  await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setFocusEmulationEnabled', { enabled: true });
  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('評価の失敗: ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text));
    return r.result.value;
  };
  // 全部の窓(iframe)で評価して、null でない答えを集める
  const fevAll = async (expr) => {
    const out = [];
    for (const k of [...kids]) {
      try {
        const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, k.sessionId);
        if (!r.exceptionDetails && r.result.value !== null && r.result.value !== undefined) out.push(r.result.value);
      } catch { /* 閉じた窓 */ }
    }
    return out;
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
  const waitFrame = async (expr, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fevAll(expr); if (v.length) return v; if (Date.now() - t > ms) return []; await sleep(80); } };
  const mouse = (type, x, y, o = {}) => S('Input.dispatchMouseEvent', { type, x, y, button: o.button || 'none', buttons: o.buttons || 0, clickCount: o.clickCount || 0, modifiers: o.mods || 0 });
  const drag = async (a, b, steps = 14) => {
    await mouse('mouseMoved', a.x, a.y);
    await mouse('mousePressed', a.x, a.y, { button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= steps; i++) { await mouse('mouseMoved', a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps, { button: 'left', buttons: 1 }); await sleep(16); }
    await mouse('mouseReleased', b.x, b.y, { button: 'left', buttons: 0, clickCount: 1 });
    await sleep(150);
  };
  const click = async (p) => { await mouse('mouseMoved', p.x, p.y); await mouse('mousePressed', p.x, p.y, { button: 'left', buttons: 1, clickCount: 1 }); await mouse('mouseReleased', p.x, p.y, { button: 'left', buttons: 0, clickCount: 1 }); await sleep(150); };
  const key = async (k, code, vk, mods = 0) => { await S('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers: mods }); await S('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers: mods }); };
  const shot = async (file) => { const r = await S('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
  const go = async () => { kids.length = 0; await S('Page.navigate', { url: `${base}/v4/?site=${id}` }); await waitFor('!!(window.v4studio && window.v4studio.overlay && window.v4studio.workspace && window.v4studio.wire)'); };
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } };
  await go();
  return { ev, fevAll, waitFor, waitFrame, mouse, drag, click, key, shot, go, close, errors, S };
}

async function settle(pg) {
  await pg.waitFor('!!(v4studio.canvas.測り() && v4studio.overlay.live())');
  let last = '', same = 0;
  for (let i = 0; i < 100 && same < 4; i++) {
    const m = await pg.ev('(() => { const m = v4studio.canvas.測り(); const f = document.querySelector(".canvas-frame").getBoundingClientRect(); return m ? [m.rev, m.seq, f.left, f.top, f.width, f.height, v4studio.width().zoom, document.querySelectorAll(".v4-ws-item").length].join(":") : ""; })()');
    if (m === last && m !== '') same++; else { same = 0; last = m; }
    await sleep(60);
  }
}
const SITE = 'v4studio.site.read()';
const pageJson = (pg) => pg.ev(`JSON.stringify(${SITE}.ページ)`);
const wsJson = (pg) => pg.ev(`JSON.stringify(${SITE}.作業スペース || [])`);
const wsItem = (pg, id) => pg.ev(`JSON.stringify((${SITE}.作業スペース || []).find((it) => it.要素.id === ${JSON.stringify(id)}) || null)`).then((t) => JSON.parse(t));
const screenRect = (pg) => pg.ev('(() => { const r = v4studio.el.screen.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width }; })()');
const cardRect = (pg, id) => pg.ev(`(() => { const e = document.querySelector('.v4-ws-item[data-ws-id="${id}"]'); if (!e) return null; e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; })()`);
const findPageEl = (pg, text) => pg.ev(`(() => { let f = null; const walk = (e) => { if (f) return; if (e.中身 && e.中身.字 === ${JSON.stringify(text)}) f = e; (e.子 || []).forEach(walk); }; ${SITE}.ページ.forEach((p) => walk(p.中身)); return f ? JSON.stringify(f) : null; })()`).then((t) => (t ? JSON.parse(t) : null));
// 窓の中で、字 text を持つ要素の計算した見た目
const styleOfText = (text) => `(function () { var all = document.querySelectorAll('.txt'); for (var i = 0; i < all.length; i++) { if (all[i].textContent.trim() === ${JSON.stringify(text)}) { var cs = getComputedStyle(all[i]); return JSON.stringify({ size: cs.fontSize, color: cs.color, family: cs.fontFamily, weight: cs.fontWeight }); } } return null; })()`;
const setField = (pg, sel, value, evs = ['input', 'change']) => pg.ev(`(() => { const n = document.querySelector(${JSON.stringify(sel)}); if (!n) return false; n.focus(); n.value = ${JSON.stringify(value)}; for (const t of ${JSON.stringify(evs)}) n.dispatchEvent(new Event(t, { bubbles: true })); n.blur(); return true; })()`);

// ---------- 通し ----------
async function run(cdp, base, id) {
  const pg = await openShell(cdp, base, id, 1600, 1000);
  await settle(pg);
  for (let i = 0; i < 2; i++) await pg.ev(`document.querySelector('[data-ws-zoom="zoomOut"]').click(); true`);
  await sleep(300);
  await settle(pg);
  await pg.waitFor('document.querySelectorAll(".v4-ws-item .canvas-frame").length === 3', 10000);
  await sleep(800);

  // WF2-1 作業スペースの文字を押す → 見た目の欄
  let c3 = await cardRect(pg, 'w3');
  await pg.click({ x: c3.l + 20, y: c3.t + c3.h / 2 });
  await sleep(300);
  const sel1 = await pg.ev('JSON.stringify(v4studio.workspace.selectedEl())');
  const panel1 = await pg.ev(`(() => { const t = document.querySelector('.pp-look [data-key="content-lkText"]'); return { open: v4studio.right.isOpen(), text: t ? t.value : null, face: !!document.querySelector('.pp-look [data-key="face-el-open"]'), size: !!document.querySelector('.pp-look [data-key="字の大きさ"]'), color: !!document.querySelector('.pp-look [data-key="字の色"]'), err: !!document.querySelector('.pp-look .pp-error') }; })()`);
  ok('WF2-1a 作業スペースの文字を押すと選ばれ、右の欄「見た目」が開いて字・字の形・大きさ・色の欄が出る', sel1 === JSON.stringify({ item: 'w3', el: 'w3' }) && panel1.open && panel1.text === 'WS-TEXT' && panel1.face && panel1.size && panel1.color && !panel1.err, { 選んだ: sel1, 欄: panel1 });
  // 中を開いておく(字の組は既定で開いている)
  await pg.ev(`document.querySelectorAll('.pp-look details.pp-group').forEach((d) => { d.open = true; }); true`);
  const page1 = await pageJson(pg);
  await setField(pg, '.pp-look [data-key="content-lkText"]', 'WS-AFTER');
  await sleep(150);
  // 字の形は、押すと開く一覧(書き戻し 2 の単位 Z5)。開いて「明朝」の行を押す
  await pg.ev(`(() => { const o = document.querySelector('.pp-look [data-key="face-el-open"]'); if (o.getAttribute('aria-expanded') !== 'true') o.click(); const r = document.querySelector('.pp-look [data-face="el"] [data-role="face-row"][data-value="明朝"]'); if (r) r.click(); return !!r; })()`);
  await sleep(150);
  await setField(pg, '.pp-look [data-key="字の大きさ"]', '40');
  await sleep(150);
  await setField(pg, '.pp-look [data-key="字の色"]', '#aa3311');
  await sleep(600);
  const w3 = await wsItem(pg, 'w3');
  const page1b = await pageJson(pg);
  const look3 = w3 && w3.要素.見た目 && w3.要素.見た目.pc;
  ok('WF2-1b 作業スペースの物の字・字の形・大きさ・色が変わり、ページは変わらない', !!w3 && w3.要素.中身.字 === 'WS-AFTER' && look3 && look3.字の形 === '明朝' && look3.字の大きさ === 40 && look3.字の色 === '#aa3311' && page1 === page1b, { 物: w3 && w3.要素, ページ同じ: page1 === page1b });
  const mini = await pg.waitFrame(styleOfText('WS-AFTER'));
  const m1 = mini.length ? JSON.parse(mini[0]) : null;
  ok('WF2-1c 作業スペースの小さな窓の字が、変えた見た目で描かれる(40px・rgb(170, 51, 17)・明朝の字の形)', !!m1 && m1.size === '40px' && m1.color === 'rgb(170, 51, 17)' && /serif|Mincho|明朝/i.test(m1.family) && !/sans-serif/i.test(m1.family.split(',')[0]), m1 || {});
  const undo1 = await pg.ev('v4studio.canUndo()');
  ok('WF2-1d 作業スペースでの見た目の直しも「戻す」に積まれる', undo1 === true, { 戻せる: undo1 });
  await pg.shot(path.join(SHOT, '1_作業スペースで見た目を変えた.png'));

  // WF2-2 ページへ入れる
  c3 = await cardRect(pg, 'w3');
  const sr = await screenRect(pg);
  await pg.drag({ x: c3.l + 20, y: c3.t + 10 }, { x: sr.l + sr.w * 0.5, y: sr.t + 30 }, 18);
  await sleep(500);
  await settle(pg);
  const inPage = await findPageEl(pg, 'WS-AFTER');
  const stillWs = await wsItem(pg, 'w3');
  const lp = inPage && inPage.見た目 && inPage.見た目.pc;
  ok('WF2-2a 作業スペースの物をページへ引くと入り、字・字の形・大きさ・色がそのまま残る(作業スペースからは消える)', !!inPage && !stillWs && lp && lp.字の形 === '明朝' && lp.字の大きさ === 40 && lp.字の色 === '#aa3311', { ページの物: inPage });
  const mainStyle = await pg.waitFrame(styleOfText('WS-AFTER'));
  const m2 = mainStyle.length ? JSON.parse(mainStyle[0]) : null;
  ok('WF2-2b ページの窓でも同じ見た目で描かれる(40px・同じ色)', !!m2 && m2.size === '40px' && m2.color === 'rgb(170, 51, 17)', m2 || {});

  // WF2-1c ページと同じ id(e2)の作業スペースの物を選んで直す → ページの e2 は変わらない
  await pg.ev(`v4studio.select(null); v4studio.workspace.select('e2', 'e2'); true`);
  await sleep(400);
  const tDup = await pg.ev(`(() => { const t = document.querySelector('.pp-look [data-key="content-lkText"]'); return t ? t.value : null; })()`);
  await setField(pg, '.pp-look [data-key="content-lkText"]', 'WS-DUP-AFTER');
  await sleep(400);
  const dupWs = await wsItem(pg, 'e2');
  const dupPage = await pg.ev(`(() => { const f = (e) => e.id === 'e2' ? e : (e.子 || []).map(f).find(Boolean); return f(v4studio.site.read().ページ[0].中身).中身.字; })()`);
  ok('WF2-1c ページと同じ id の作業スペースの物を直しても、ページの物は変わらない', tDup === 'WS-DUP' && !!dupWs && dupWs.要素.中身.字 === 'WS-DUP-AFTER' && dupPage === 'PAGE-TEXT', { 欄: tDup, 作業スペース: dupWs && dupWs.要素.中身.字, ページ: dupPage });
  // WF2-3 箱の中の子を押す
  await pg.ev(`v4studio.select(null); true`);
  const c1 = await cardRect(pg, 'w1');
  await pg.click({ x: c1.l + 12, y: c1.t + 6 }); // 1 つ目の子(WS-INNER)の上
  await sleep(300);
  const sel3 = await pg.ev('JSON.stringify(v4studio.workspace.selectedEl())');
  const t3 = await pg.ev(`(() => { const t = document.querySelector('.pp-look [data-key="content-lkText"]'); return t ? t.value : null; })()`);
  ok('WF2-3a 作業スペースの箱の中の子(文字)を押すと、その子が選ばれ、見た目の欄にその字が出る', sel3 === JSON.stringify({ item: 'w1', el: 'w2' }) && t3 === 'WS-INNER', { 選んだ: sel3, 字: t3 });
  // 窓の中の選ぶ枠(.sel)が、その子(WS-INNER)の上にある
  const selBox = await pg.waitFrame(`(function () { var t = null; var all = document.querySelectorAll('.txt'); for (var i = 0; i < all.length; i++) if (all[i].textContent.trim() === 'WS-INNER') t = all[i]; if (!t) return null; var s = document.querySelector('.sel'); if (!s) return null; var a = s.getBoundingClientRect(), b = t.getBoundingClientRect(); var cx = b.left + b.width / 2, cy = b.top + b.height / 2; return cx >= a.left && cx <= a.right && cy >= a.top && cy <= a.bottom && a.height < b.height + 40 ? 'yes' : null; })()`);
  await pg.ev(`document.querySelectorAll('.pp-look details.pp-group').forEach((d) => { d.open = true; }); true`);
  await setField(pg, '.pp-look [data-key="字の色"]', '#0066cc');
  await sleep(400);
  const w1 = await wsItem(pg, 'w1');
  const kid = w1 && w1.要素.子.find((k) => k.id === 'w2');
  ok('WF2-3b 選んだ子の色だけが変わり、窓の中の選ぶ枠はその子の上にある(箱と、ほかの子は同じ)', selBox.includes('yes') && !!kid && kid.見た目.pc.字の色 === '#0066cc' && !(w1.要素.見た目.pc.字の色) && !(w1.要素.子.find((k) => k.id === 'w4').見た目), { 子: kid, 窓: selBox });
  await pg.key('Delete', 'Delete', 46);
  await sleep(300);
  const w1b = await wsItem(pg, 'w1');
  ok('WF2-3c Delete で、選んだ子だけが作業スペースの物から外れる(物は残る)', !!w1b && w1b.要素.子.length === 1 && w1b.要素.子[0].id === 'w4', { 子: w1b && w1b.要素.子.map((k) => k.id) });
  await pg.ev('v4studio.undo(); true');
  await sleep(300);
  const w1c = await wsItem(pg, 'w1');
  ok('WF2-3d 戻す 1 回で子が戻る', !!w1c && w1c.要素.子.length === 2, { 子: w1c && w1c.要素.子.map((k) => k.id) });

  // WF2-4 ワイヤーフレーム
  const beforeWire = { page: await pageJson(pg), ws: await wsJson(pg), undo: await pg.ev('[v4studio.canUndo(), v4studio.canRedo()].join()'), save: await pg.ev('v4studio.saveState()') };
  const orange0 = await pg.waitFrame(`(function () { var all = document.querySelectorAll('.box'); for (var i = 0; i < all.length; i++) { if (all[i].textContent.trim() === 'ORANGE-INNER') return getComputedStyle(all[i]).backgroundColor; } return null; })()`);
  await pg.ev(`document.querySelector('[data-wire="wire"]').click(); true`);
  await sleep(600);
  await settle(pg);
  const wireNow = await pg.ev(`[v4studio.wire(), document.querySelector('[data-wire="wire"]').getAttribute('aria-pressed'), document.documentElement.hasAttribute('data-wire')].join()`);
  const orange1 = await pg.waitFrame(`(function () { var all = document.querySelectorAll('.box'); for (var i = 0; i < all.length; i++) { if (all[i].textContent.trim() === 'ORANGE-INNER') { var c = getComputedStyle(all[i]).backgroundColor; return c.indexOf('255, 136, 0') < 0 ? c : null; } } return null; })()`);
  const pic1 = await pg.waitFrame(`(function () { var p = document.querySelector('img.pic'); return p ? getComputedStyle(p).objectPosition : null; })()`);
  const wsWire = await pg.waitFrame(`(function () { var all = document.querySelectorAll('.txt'); for (var i = 0; i < all.length; i++) if (all[i].textContent.trim() === 'WS-ONLY') { var c = getComputedStyle(all[i]).color; return c === 'rgb(75, 85, 99)' ? c : null; } return null; })()`);
  const afterWire = { page: await pageJson(pg), ws: await wsJson(pg), undo: await pg.ev('[v4studio.canUndo(), v4studio.canRedo()].join()'), save: await pg.ev('v4studio.saveState()') };
  ok('WF2-4a [ワイヤー表示] で、窓の中の橙の箱が灰色・絵が隠れる・作業スペースの小さな窓も灰色の字になる', wireNow === 'true,true,true' && orange0.includes('rgb(255, 136, 0)') && orange1.length > 0 && pic1.some((x) => x.includes('-99999')) && wsWire.length > 0, { 切りかえ: wireNow, 前: orange0, 後: orange1, 絵: pic1, 作業スペース: wsWire });
  ok('WF2-4b ワイヤーフレームに切りかえても、サイトの値・戻すの段・保存の状態は変わらない', JSON.stringify(beforeWire) === JSON.stringify(afterWire), { 同じ: JSON.stringify(beforeWire) === JSON.stringify(afterWire) });
  await pg.shot(path.join(SHOT, '2_ワイヤーフレーム.png'));

  // WF2-5 ひな形
  await pg.ev(`v4studio.left.open('add'); true`);
  await sleep(300);
  const secCards = await pg.ev(`[...document.querySelectorAll('[data-add^="sec"]')].map((c) => c.dataset.add)`);
  const kids0 = await pg.ev(`${SITE}.ページ[0].中身.子.length`);
  await pg.ev(`v4studio.select(null); true`);
  for (const k of secCards) { await pg.ev(`document.querySelector('[data-add="${k}"]').click(); v4studio.select(null); true`); await sleep(120); }
  await settle(pg);
  const kids1 = await pg.ev(`${SITE}.ページ[0].中身.子.length`);
  const texts = await pageJson(pg);
  ok('WF2-5a 左の欄「足す」にひな形 9 枚(ヘッダー・メイン画像・メニュー・本文・ボタンの帯・店内3D・地図・連絡先・足もと)。押すと 9 つともページに入る', secCards.length === 9 && kids1 - kids0 === 9 && texts.includes('ここに大きな一言') && texts.includes('"型":"3D"') && texts.includes('地図の絵を入れる所'), { カード: secCards, 増えた: kids1 - kids0 });
  await pg.ev(`v4studio.left.open('add'); true`);
  await sleep(300);
  for (let i = 0; i < 3; i++) await pg.ev(`document.querySelector('[data-ws-zoom="zoomOut"]').click(); true`); // 周りの作業スペースが見える縮めにする
  await sleep(300);
  await settle(pg);
  const hero = await pg.ev(`(() => { const c = document.querySelector('[data-add="secHero"]'); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  let sr5 = await screenRect(pg);
  const st5 = await pg.ev('(() => { const r = v4studio.el.stage.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; })()');
  const ws5a = JSON.parse(await wsJson(pg)).length;
  const drop5 = { x: Math.round(sr5.r + 60 < st5.r - 20 ? sr5.r + 60 : Math.max(st5.l + 20, sr5.l - 60)), y: Math.round((st5.t + st5.b) / 2) }; // 白い画面の右の作業スペース(右の欄の上ではない所)
  const hit5 = await pg.ev(`(() => { const h = document.elementFromPoint(${drop5.x}, ${drop5.y}); return h ? (h.className || h.tagName) + '' : null; })()`);
  await pg.drag(hero, drop5, 18);
  await sleep(500);
  const ws5 = JSON.parse(await wsJson(pg));
  const heroWs = ws5.find((it) => JSON.stringify(it.要素).includes('ここに大きな一言'));
  ok('WF2-5b ひな形(メイン画像)を作業スペースへ引くと、作業スペースに置ける(幅 800)', ws5.length === ws5a + 1 && !!heroWs && heroWs.幅 === 800, { 数: [ws5a, ws5.length], 幅: heroWs && heroWs.幅, 離した所: drop5, 下の物: hit5, 欄: st5, 白: sr5 });
  await pg.ev(`v4studio.left.close(); true`);
  await sleep(300);
  await settle(pg);
  if (heroWs) {
    const ch = await cardRect(pg, heroWs.要素.id);
    sr5 = await screenRect(pg);
    const kids2 = await pg.ev(`${SITE}.ページ[0].中身.子.length`);
    await pg.drag({ x: ch.l + 30, y: ch.t + 10 }, { x: sr5.l + sr5.w * 0.5, y: sr5.t + 40 }, 18);
    await sleep(500);
    const kids3 = await pg.ev(`${SITE}.ページ[0].中身.子.length`);
    const gone = !(await wsItem(pg, heroWs.要素.id));
    ok('WF2-5c 作業スペースのひな形を、ページへ引くと入る', gone && (kids3 === kids2 + 1 || (await pageJson(pg)).split('ここに大きな一言').length === 3), { 前: kids2, 後: kids3, 外れた: gone });
  }
  await settle(pg);

  // WF2-6 自由レイアウト(PC・自由の動かし方)
  await pg.ev(`v4studio.setMoveMode('free'); v4studio.select(null); true`);
  await pg.ev(`v4studio.el.stage.scrollTop = v4studio.workspace.homeTop(); true`);
  await sleep(200);
  await settle(pg);
  // ページの一番上に、高さ 360 の空の箱(fz)を置き、その中に自由の箱を 2 つ(ほかの物と重ならない所で試す)
  const free = await pg.ev(`(() => {
    v4studio.change((d) => {
      const kid = (id, dx) => ({ id, 種類: 'box', 中身: {}, 子: [], 見た目: { pc: { 位置: '自由', 置く所: { 左: dx, 上: 30 }, 幅: 200, 高さ: 120, 背景: '#3366ff' }, tablet: { 位置: '並ぶ' } } });
      d.ページ[0].中身.子.unshift({ id: 'fz', 種類: 'box', 中身: {}, 見た目: { pc: { 高さ: 360 } }, 子: [kid('fa', 40), kid('fb', 400)] });
    });
    return ['fa', 'fb'];
  })()`);
  const FREE = (fid) => `${SITE}.ページ[0].中身.子[0].子.find((e) => e.id === '${fid}')`;
  await settle(pg);
  const r6 = await pg.ev(`(() => { const r = v4studio.overlay.rectOf('${free[1]}'); return r ? { x: r.x, y: r.y, w: r.w, h: r.h } : null; })()`);
  const look6a = (await pg.ev(`JSON.stringify(${FREE(free[1])}.見た目.pc)`));
  if (r6) await pg.drag({ x: r6.x + r6.w / 2, y: r6.y + r6.h / 2 }, { x: r6.x + r6.w / 2 + 60, y: r6.y + r6.h / 2 + 40 }, 12);
  await sleep(300);
  const look6b = JSON.parse(await pg.ev(`JSON.stringify(${FREE(free[1])}.見た目.pc)`));
  const moved = look6b.置く所.左 !== JSON.parse(look6a).置く所.左 && look6b.置く所.上 !== JSON.parse(look6a).置く所.上;
  ok('WF2-6a 自由の箱を引くと置く所が変わる(ワイヤーフレームの間も)', !!r6 && moved, { 前: JSON.parse(look6a).置く所, 後: look6b.置く所 });
  await pg.ev(`v4studio.select('${free[1]}'); true`);
  await sleep(300);
  const r6b = await pg.ev(`(() => { const r = v4studio.overlay.rectOf('${free[1]}'); return r ? { x: r.x, y: r.y, w: r.w, h: r.h } : null; })()`);
  if (r6b) await pg.drag({ x: r6b.x + r6b.w - 1, y: r6b.y + r6b.h - 1 }, { x: r6b.x + r6b.w + 60, y: r6b.y + r6b.h + 30 }, 12);
  await sleep(300);
  const look6c = JSON.parse(await pg.ev(`JSON.stringify(${FREE(free[1])}.見た目.pc)`));
  ok('WF2-6b 角を引くと大きさが変わる', look6c.幅 > 200 && look6c.高さ > 120, { 幅: look6c.幅, 高さ: look6c.高さ });
  // 重ねる: 1 つ目を 2 つ目に重なる所へ動かし、1 つ目を手前へ
  const over6 = { 左: ((look6c.置く所 && look6c.置く所.左) || 0) + 20, 上: ((look6c.置く所 && look6c.置く所.上) || 0) + 20 };
  const moved6 = await pg.ev(`v4studio.change((d) => { const e = d.ページ[0].中身.子[0].子.find((x) => x.id === '${free[0]}'); e.見た目.pc.置く所 = ${JSON.stringify(over6)}; }).ok`);
  await pg.ev(`v4studio.select('${free[0]}'); true`);
  await sleep(300);
  await pg.ev(`v4studio.el.stage.focus(); true`);
  await pg.key(']', 'BracketRight', 221, 2);
  await sleep(300);
  const layer = await pg.ev(`JSON.stringify(${FREE(free[0])}.見た目.pc)`).then(JSON.parse);
  const hasLayer = JSON.stringify(layer).includes('重なり');
  ok('WF2-6c 2 つの自由の箱を重ね、選んで「手前へ」(Ctrl+])で、重なりが付く', moved6 && hasLayer, { 重ねた: moved6, 見た目: layer });
  const order0 = await pg.ev(`${SITE}.ページ[0].中身.子.map((e) => e.id).join()`);
  await pg.ev(`v4studio.select('e3'); true`);
  await sleep(200);
  await pg.key('ArrowUp', 'ArrowUp', 38, 1);
  await sleep(300);
  const order1 = await pg.ev(`${SITE}.ページ[0].中身.子.map((e) => e.id).join()`);
  const i0 = order0.split(',').indexOf('e3'), i1 = order1.split(',').indexOf('e3');
  ok('WF2-6d 並べかえ(Alt+↑)で、箱の順が 1 つ上がる', i1 === i0 - 1, { 前: order0, 後: order1 });
  await pg.shot(path.join(SHOT, '3_自由に置く_ワイヤーフレーム.png'));

  // WF2-7 スマホ幅
  await pg.ev(`v4studio.select(null); v4studio.setWidth('phone'); true`);
  await sleep(600);
  await settle(pg);
  const over = await pg.waitFrame(`(function () { var d = document.documentElement; return d.clientWidth > 0 && d.clientWidth <= 400 && d.innerHTML.indexOf('PAGE-TEXT') >= 0 ? JSON.stringify({ sw: d.scrollWidth, cw: d.clientWidth }) : null; })()`);
  const o7 = over.length ? JSON.parse(over[0]) : null;
  const wireStill = await pg.ev('v4studio.wire()');
  ok('WF2-7 スマホ幅(390)で、ワイヤーフレームのまま横のはみ出しが無い', !!o7 && o7.sw <= o7.cw + 1 && wireStill === true, { 窓: o7, ワイヤー: wireStill });
  // 作業スペースの小さな窓も、スマホ幅(390 以下)で描く(第 4 版 10-1 の 5)
  await sleep(400);
  const wsW = await pg.ev(`[...document.querySelectorAll('.v4-ws-item .canvas-frame')].map((f) => parseFloat(f.style.width))`);
  const wsOver = await pg.waitFrame(`(function () { var d = document.documentElement; return d.clientWidth > 0 && d.clientWidth <= 390 && d.innerHTML.indexOf('WS-INNER') >= 0 ? JSON.stringify({ sw: d.scrollWidth, cw: d.clientWidth }) : null; })()`);
  const wo = wsOver.length ? JSON.parse(wsOver[0]) : null;
  ok('WF2-7b スマホ幅では、作業スペースの小さな窓も 390 以下の幅で描き、横のはみ出しが無い', wsW.length > 0 && wsW.every((w) => w > 0 && w <= 390) && !!wo && wo.sw <= wo.cw + 1, { 窓の幅: wsW, 中: wo });
  await pg.ev(`v4studio.el.stage.scrollTop = v4studio.workspace.homeTop(); true`);
  await sleep(300);
  await pg.shot(path.join(SHOT, '4_スマホ_ワイヤーフレーム.png'));
  await pg.ev(`v4studio.setWidth('pc'); true`);
  await sleep(400);
  await settle(pg);

  // WF2-8 仕上げ: 3D
  await pg.ev(`document.querySelector('[data-wire="finish"]').click(); true`);
  await sleep(600);
  await settle(pg);
  const d3 = await pg.waitFrame(`(function () { var v = document.querySelector('.k3d-v'); if (!v) return null; var s = v.querySelector('.k3d-s'); return JSON.stringify({ faces: v.querySelectorAll('.k3d-f').length, ts: getComputedStyle(s).transformStyle, tr: getComputedStyle(s).transform, vis: getComputedStyle(v).visibility, h: Math.round(v.getBoundingClientRect().height), bg: getComputedStyle(v.querySelector('.k3d-f')).backgroundColor }); })()`);
  const v3 = d3.length ? JSON.parse(d3[0]) : null;
  ok('WF2-8a [仕上げ] で、店内3D の 3D の面が立体で出る(面 5 枚以上・preserve-3d・回した transform・見える)', !!v3 && v3.faces >= 5 && v3.ts === 'preserve-3d' && v3.tr !== 'none' && v3.vis === 'visible' && v3.h >= 200 && (await pg.ev('v4studio.wire()')) === false, v3 || {});
  const kitId = await pg.ev(`(() => { let f = null; const walk = (e) => { if (!f && e.種類 === 'kit' && e.中身.型 === '3D') f = e.id; (e.子 || []).forEach(walk); }; walk(${SITE}.ページ[0].中身); return f; })()`);
  await pg.ev(`v4studio.select('${kitId}'); v4studio.right.open('motion'); true`);
  await sleep(500);
  const mpOk = await setField(pg, '.mp-field[data-kit="kit3d"][data-field="色"] input.mp-hex', '#2255aa');
  await sleep(600);
  const kitVals = await pg.ev(`(() => { let f = null; const walk = (e) => { if (!f && e.id === '${kitId}') f = e; (e.子 || []).forEach(walk); }; walk(${SITE}.ページ[0].中身); return JSON.stringify(f.中身.値); })()`).then(JSON.parse);
  const face = await pg.waitFrame(`(function () { var f = document.querySelector('.k3d-f'); if (!f) return null; var c = getComputedStyle(f).backgroundColor; return c === 'rgb(34, 85, 170)' ? c : null; })()`);
  ok('WF2-8b 右の欄「動き」の 3D の色を変えると、値と窓の面の色が変わる', mpOk && kitVals.色 === '#2255aa' && face.length > 0, { 欄: mpOk, 値: kitVals, 面: face });
  await pg.ev(`v4studio.select(null); true`);
  await pg.ev(`(() => { let y = 0; const r = v4studio.overlay.rectOf('${kitId}'); return true; })()`);
  await pg.shot(path.join(SHOT, '5_仕上げ.png'));

  // WF2-9 保存して開き直す(ワイヤーフレームにしてから)
  await pg.ev(`document.querySelector('[data-wire="wire"]').click(); true`);
  await sleep(300);
  const before9 = { page: await pageJson(pg), ws: await wsJson(pg) };
  await pg.ev('v4studio.save()');
  await pg.waitFor(`v4studio.saveState() === 'saved'`, 10000);
  await pg.go();
  await settle(pg);
  const after9 = { page: await pageJson(pg), ws: await wsJson(pg) };
  const wire9 = await pg.ev(`[v4studio.wire(), document.querySelector('[data-wire="wire"]').getAttribute('aria-pressed')].join()`);
  ok('WF2-9 保存して開き直すと、配置(ページと作業スペース)とワイヤーフレームの切りかえが残る', before9.page === after9.page && before9.ws === after9.ws && wire9 === 'true,true', { ページ同じ: before9.page === after9.page, 作業スペース同じ: before9.ws === after9.ws, 切りかえ: wire9 });
  await sleep(800);
  await pg.shot(path.join(SHOT, '6_開き直した.png'));

  // WF2-10 書き出す(本物の押す所)
  await pg.ev(`window.__exp = null; v4studio.on((e) => { if (e.type === 'export') window.__exp = e.body; }); true`);
  await pg.waitFor(`!document.getElementById('btn-export').disabled`, 10000);
  await pg.ev(`document.getElementById('btn-export').click(); true`);
  await pg.waitFor('!!window.__exp', 20000);
  const body = await pg.ev('window.__exp');
  const dir = body && typeof body.出力先 === 'string' ? path.join(TMP, 'out', body.出力先.replace(/^出力[\\/]/, '')) : null;
  const files = [];
  const walk = (d) => { for (const n of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, n.name); if (n.isDirectory()) walk(p); else files.push(p); } };
  if (dir && fs.existsSync(dir)) walk(dir);
  const all = files.filter((f) => /\.(html|css|js)$/.test(f)).map((f) => fs.readFileSync(f).toString('utf8')).join('\n');
  ok('WF2-10 書き出した HTML に、ひな形と 3D がある・ワイヤーフレームの決まりは無い・作業スペースの物(WS-ONLY)は無い', files.length > 0 && all.includes('ここに大きな一言') && all.includes('k3d-v') && all.includes('k3d-sway') && !all.includes('object-position:-99999px') && !all.includes('WS-ONLY') && all.includes('WS-AFTER'),
    { ファイル: files.length, ひな形: all.includes('ここに大きな一言'), 立体: all.includes('k3d-v'), ワイヤー: all.includes('object-position:-99999px'), 作業スペース: all.includes('WS-ONLY'), 入れた物: all.includes('WS-AFTER') });

  ok('WF2-11 画面のエラー(例外・エラーの記録)が 0', pg.errors.length === 0, { エラー: pg.errors.slice(0, 5) });
  await pg.close();
}

async function main() {
  const pub = path.join(TMP, 'pub');
  fs.cpSync(path.join(ROOT, 'public'), pub, { recursive: true });
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  const id = makeSite(app);
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    await run(br.cdp, base, id);
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-wire-browser-result.json'), JSON.stringify(R, null, 2));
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
