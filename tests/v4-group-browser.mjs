// 第 4 版 11 章の試し(ブラウザ): 作業スペースの大きさ・複数を選ぶ・まとめる・中を選ぶ(Ctrl・ダブルクリック・Esc)・パンくず・保存した部品・保存して開き直す。
// node tests/v4-group-browser.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { checkSite } from '../public/shared/model.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `v4gr-${process.pid}`);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-group');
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
// ページ: e1 ─ e2(文字 G-A)・e3(箱。子 e4 文字 G-IN)・e5(文字 G-B)
// 作業スペース: w1(まとめの箱。子 w2 文字 WS-INNER)・w3(文字 WS-TEXT)
const T = (id, 字, pc) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 'p' }, ...(pc ? { 見た目: { pc } } : {}) });
function makeSite(app) {
  const made = app.store.createSite('まとめの見本');
  const dir = app.store.siteDir(made.site.id);
  const site = JSON.parse(fs.readFileSync(path.join(dir, 'site.json'), 'utf8'));
  site.ページ[0].中身 = { id: 'e1', 種類: 'box', 中身: {}, 見た目: { pc: { 並び: '縦', すき間: 16, 内余白: [24, 24, 24, 24], 高さ: 900 } }, 子: [
    T('e2', 'G-A', { 字の大きさ: 24 }),
    { id: 'e3', 種類: 'box', 中身: {}, 見た目: { pc: { 背景: '#ffcc88', 内余白: [16, 16, 16, 16] } }, 子: [T('e4', 'G-IN', { 字の大きさ: 24 })] },
    T('e5', 'G-B', { 字の大きさ: 24 }),
  ] };
  site.作業スペース = [
    { 要素: { id: 'w1', 種類: 'box', まとめ: true, 中身: {}, 見た目: { pc: { 並び: '縦', 内余白: [8, 8, 8, 8] } }, 子: [T('w2', 'WS-INNER', { 字の大きさ: 24 })] }, 左: -520, 上: 40, 幅: 320 },
    { 要素: T('w3', 'WS-TEXT', { 字の大きさ: 18 }), 左: -520, 上: 300, 幅: 300 },
  ];
  const c = checkSite(site);
  if (!c.ok) throw new Error('見本のサイトが model の確かめを通らない: ' + JSON.stringify(c.errors).slice(0, 300));
  fs.writeFileSync(path.join(dir, 'site.json'), JSON.stringify(site));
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
const fontIndex = (name) => ['ゴシック', '明朝', '丸ゴシック', '等幅'].indexOf(name);

const rectOf = (pg, id) => pg.ev(`JSON.stringify(v4studio.overlay.rectOf(${JSON.stringify(id)}))`).then((t) => JSON.parse(t));
const mid = (r) => ({ x: r.x + Math.min(20, r.w / 2), y: r.y + r.h / 2 });
const elById = (pg, id) => pg.ev(`(() => { let f = null; const walk = (e) => { if (f || !e) return; if (e.id === ${JSON.stringify(id)}) f = e; (e.子 || []).forEach(walk); }; ${SITE}.ページ.forEach((p) => walk(p.中身)); return f ? JSON.stringify(f) : null; })()`).then((t) => (t ? JSON.parse(t) : null));
const crumbs = (pg) => pg.ev(`[...document.querySelectorAll('#v4-crumbs .v4-crumb')].map((b) => b.textContent).join('>')`);
const CTRL = 2, SHIFT = 8;

async function run(cdp, base, id) {
  const pg = await openShell(cdp, base, id, 1600, 1000);
  await settle(pg);
  for (let i = 0; i < 2; i++) await pg.ev(`document.querySelector('[data-ws-zoom="zoomOut"]').click(); true`);
  await sleep(300);
  await settle(pg);
  await pg.waitFor('document.querySelectorAll(".v4-ws-item .canvas-frame").length === 2', 10000);
  await sleep(800);

  // G1 作業スペースの物の角を引いて大きさを変える → ページに入れても残る
  let c3 = await cardRect(pg, 'w3');
  await pg.click({ x: c3.l + 20, y: c3.t + c3.h / 2 });
  await sleep(200);
  const hs = await pg.ev(`(() => { const h = document.querySelector('.v4-ws-item[data-ws-id="w3"] .v4-ws-h[data-h="se"]'); if (!h) return null; const r = h.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, shown: getComputedStyle(h).display !== 'none', n: document.querySelectorAll('.v4-ws-item[data-ws-id="w3"] .v4-ws-h').length }; })()`);
  const z = await pg.ev('v4studio.width().zoom');
  await pg.drag({ x: hs.x, y: hs.y }, { x: hs.x + 100 * z, y: hs.y + 60 * z });
  await sleep(300);
  const it3 = JSON.parse(await pg.ev(`JSON.stringify((${SITE}.作業スペース || []).find((it) => it.要素.id === 'w3'))`));
  const w3pc = it3.要素.見た目.pc;
  ok('G1a 選んだ作業スペースの物に、大きさのつまみ 8 つが出る', hs && hs.shown && hs.n === 8, hs);
  ok('G1b 右下のつまみを引くと、幅が約 100 広がり、高さが入る(物の幅と、根の見た目の幅が同じ)', Math.abs(it3.幅 - 400) <= 3 && w3pc.幅 === it3.幅 && Number.isInteger(w3pc.高さ) && w3pc.高さ >= 40, { 幅: it3.幅, pc: w3pc });
  await pg.ev('v4studio.undo(); true');
  await sleep(150);
  const back = JSON.parse(await pg.ev(`JSON.stringify((${SITE}.作業スペース || []).find((it) => it.要素.id === 'w3'))`));
  ok('G1c 戻す 1 回で元の大きさ', back.幅 === 300 && !(back.要素.見た目.pc.高さ), { 幅: back.幅 });
  await pg.ev('v4studio.redo(); true');
  await sleep(300);
  // ページに入れる(つかむ所を引いて、白い画面の G-B の下へ)
  c3 = await cardRect(pg, 'w3');
  const rb = await rectOf(pg, 'e5');
  await pg.drag({ x: c3.l + 20, y: c3.t + 10 }, { x: rb.x + 30, y: rb.y + rb.h + 6 }, 20);
  await sleep(400);
  const inPage = await elById(pg, 'w3') || JSON.parse(await pg.ev(`(() => { let f = null; const walk = (e) => { if (f || !e) return; if (e.中身 && e.中身.字 === 'WS-TEXT') f = e; (e.子 || []).forEach(walk); }; ${SITE}.ページ.forEach((p) => walk(p.中身)); return JSON.stringify(f); })()`));
  ok('G1d 大きさを変えた物をページに入れても、幅と高さが残る', !!inPage && inPage.見た目 && inPage.見た目.pc && inPage.見た目.pc.幅 === it3.幅 && inPage.見た目.pc.高さ === w3pc.高さ, { ページの物: inPage && inPage.見た目 });

  // G2 Shift+クリックで 2 つ選ぶ → Ctrl+G でまとめる
  await pg.ev('v4studio.select(null); true');
  const ra = await rectOf(pg, 'e2');
  const rb2 = await rectOf(pg, 'e5');
  await pg.click(mid(ra));
  await pg.mouse('mouseMoved', mid(rb2).x, mid(rb2).y);
  await pg.mouse('mousePressed', mid(rb2).x, mid(rb2).y, { button: 'left', buttons: 1, clickCount: 1, mods: SHIFT });
  await pg.mouse('mouseReleased', mid(rb2).x, mid(rb2).y, { button: 'left', buttons: 0, clickCount: 1, mods: SHIFT });
  await sleep(200);
  const two = await pg.ev('JSON.stringify(v4studio.overlay.selection())');
  const multiFrames = await pg.ev(`[...document.querySelectorAll('[data-ov="multi"]')].filter((e) => !e.hidden).length`);
  ok('G2a Shift+クリックで 2 つ選べる(2 つ目にも枠)', two === JSON.stringify(['e2', 'e5']) && multiFrames === 1, { 選んだ: two, 枠: multiFrames });
  const note = await pg.ev(`document.querySelector('#v4-crumbs').textContent`);
  ok('G2b パンくずに「2 個を選んでいます」', note.includes('2 個を選んでいます'), { 帯: note });
  await pg.key('g', 'KeyG', 71, CTRL);
  await sleep(300);
  const root1 = JSON.parse(await pg.ev(`JSON.stringify(${SITE}.ページ[0].中身)`));
  const grp = root1.子.find((k) => k.まとめ === true);
  ok('G2c Ctrl+G で、2 つが 1 つのまとめ(まとめの印つきの箱)に入る。並びは元の順', !!grp && grp.子.map((k) => k.id).join() === 'e2,e5' && root1.子.length === 3, { 根の子: root1.子.map((k) => k.id + (k.まとめ ? '*' : '')) });
  const gid = grp ? grp.id : '';
  const selG = await pg.ev('v4studio.selected()');
  ok('G2d まとめた後は、まとめが選ばれている', selG === gid, { 選んだ: selG });

  // G3 ふつうのクリック = まとめごと・Ctrl+クリック = いちばん奥・ダブルクリック = 中に入る・Esc = 外へ
  await pg.ev('v4studio.select(null); true');
  await sleep(100);
  let r2 = await rectOf(pg, 'e2');
  await pg.click(mid(r2));
  const s1 = await pg.ev('v4studio.selected()');
  ok('G3a まとめの中の物を、ふつうにクリックすると、まとめが選ばれる', s1 === gid, { 選んだ: s1 });
  await pg.mouse('mouseMoved', mid(r2).x, mid(r2).y, { mods: CTRL });
  await sleep(120);
  const hov = await pg.ev(`(() => { const h = document.querySelector('[data-ov="hover"]'); const r = v4studio.overlay.rectOf('e2'); if (!h || h.hidden) return null; const b = h.getBoundingClientRect(); return Math.abs(b.width - r.w) < 3 && Math.abs(b.height - r.h) < 3; })()`);
  ok('G3b Ctrl を押したまま乗せると、いちばん奥の物に枠が出る', hov === true, { 枠: hov });
  await pg.mouse('mousePressed', mid(r2).x, mid(r2).y, { button: 'left', buttons: 1, clickCount: 1, mods: CTRL });
  await pg.mouse('mouseReleased', mid(r2).x, mid(r2).y, { button: 'left', buttons: 0, clickCount: 1, mods: CTRL });
  await sleep(150);
  const s2 = await pg.ev('v4studio.selected()');
  ok('G3c Ctrl+クリックで、外側を飛ばして中の物を直接選ぶ', s2 === 'e2', { 選んだ: s2 });
  await pg.ev('v4studio.select(null); true');
  r2 = await rectOf(pg, 'e2');
  const p2 = mid(r2);
  await pg.mouse('mouseMoved', p2.x, p2.y);
  await pg.mouse('mousePressed', p2.x, p2.y, { button: 'left', buttons: 1, clickCount: 1 });
  await pg.mouse('mouseReleased', p2.x, p2.y, { button: 'left', buttons: 0, clickCount: 1 });
  await pg.mouse('mousePressed', p2.x, p2.y, { button: 'left', buttons: 1, clickCount: 2 });
  await pg.mouse('mouseReleased', p2.x, p2.y, { button: 'left', buttons: 0, clickCount: 2 });
  await sleep(250);
  const s3 = await pg.ev('[v4studio.selected(), v4studio.overlay.scope()].join()');
  const cr3 = await crumbs(pg);
  ok('G3d ダブルクリックでまとめの中に入り、押した物が選ばれる。パンくずは「ページ>まとめ>文字」', s3 === `e2,${gid}` && cr3 === 'ページ>まとめ>文字', { 選んだ: s3, パンくず: cr3 });
  r2 = await rectOf(pg, 'e5');
  await pg.click(mid(r2));
  const s4 = await pg.ev('v4studio.selected()');
  ok('G3e 中に入っている間は、ふつうのクリックで中の物を選べる', s4 === 'e5', { 選んだ: s4 });
  await pg.key('Escape', 'Escape', 27);
  await sleep(150);
  const s5 = await pg.ev('[v4studio.selected(), v4studio.overlay.scope() || ""].join()');
  ok('G3f Esc で一つ外へ(まとめが選ばれ、外に出る)', s5 === `${gid},`, { 選んだ: s5 });

  // G4 パンくずを押すと、その段が選ばれる
  const r4 = await rectOf(pg, 'e4');
  await pg.click(mid(r4));
  const cr4 = await crumbs(pg);
  await pg.ev(`[...document.querySelectorAll('#v4-crumbs .v4-crumb')][1].click(); true`);
  await sleep(100);
  const s6 = await pg.ev('v4studio.selected()');
  ok('G4a パンくずは「ページ>箱>文字」。2 段目を押すと、その箱が選ばれる', cr4 === 'ページ>箱>文字' && s6 === 'e3', { パンくず: cr4, 選んだ: s6 });

  // G5 範囲選択: 白い画面の何も無い所から引く
  await pg.ev('v4studio.select(null); true');
  const rr = await pg.ev(`(() => { const f = v4studio.overlay.rectOf('e1'); return JSON.stringify(f); })()`).then(JSON.parse);
  const rg = await rectOf(pg, gid);
  const re3 = await rectOf(pg, 'e3');
  await pg.drag({ x: rr.x + rr.w - 10, y: Math.max(rg.y + rg.h, re3.y + re3.h) + 30 }, { x: rr.x + 4, y: rr.y + 4 }, 16);
  await sleep(200);
  const sel5 = JSON.parse(await pg.ev('JSON.stringify(v4studio.overlay.selection())'));
  ok('G5a 何も無い所から引くと、範囲に入る物(まとめ・箱。まとめの中の物は数えない)が選ばれる', sel5.length >= 2 && sel5.includes(gid) && sel5.includes('e3') && !sel5.includes('e2') && !sel5.includes('e4'), { 選んだ: sel5 });

  // G6 部品として保存 → 足す欄から置く
  await pg.ev(`v4studio.select(${JSON.stringify(gid)}); true`);
  await sleep(100);
  const r6 = await rectOf(pg, gid);
  await pg.mouse('mouseMoved', r6.x + 8, r6.y + 8);
  await pg.mouse('mousePressed', r6.x + 8, r6.y + 8, { button: 'right', buttons: 2, clickCount: 1 });
  await pg.mouse('mouseReleased', r6.x + 8, r6.y + 8, { button: 'right', buttons: 0, clickCount: 1 });
  await sleep(200);
  const menuHas = await pg.ev(`(() => { const b = [...document.querySelectorAll('.v4-ctx button')].find((x) => x.textContent.includes('部品として保存')); if (!b) return false; b.click(); return true; })()`);
  await sleep(250);
  const parts = JSON.parse(await pg.ev(`JSON.stringify(${SITE}.部品 || [])`));
  ok('G6a 右クリックの「部品として保存」で、サイトの部品に写しが入る(名前は 部品 1)', menuHas && parts.length === 1 && parts[0].名前 === '部品 1' && parts[0].要素.まとめ === true, { 部品: parts.map((p) => [p.id, p.名前]) });
  await pg.ev(`v4studio.left.open('add'); true`);
  await sleep(200);
  const compCard = await pg.ev(`(() => { const c = document.querySelector('.v4-add-card[data-add="comp:p1"]'); return c ? c.textContent : null; })()`);
  await pg.ev(`v4studio.select(null); document.querySelector('.v4-add-card[data-add="comp:p1"]').click(); true`); // 何も選ばない時は、ページの終わりに置く
  await sleep(300);
  const root6 = JSON.parse(await pg.ev(`JSON.stringify(${SITE}.ページ[0].中身)`));
  const groups = root6.子.filter((k) => k.まとめ === true);
  const ids6 = [];
  const walk = (e) => { ids6.push(e.id); (e.子 || []).forEach(walk); };
  walk(root6);
  ok('G6b 足す欄の「保存した部品」に出て、押すと、新しい番号の写しが置かれる', compCard && compCard.includes('部品 1') && groups.length === 2 && new Set(ids6).size === ids6.length && groups[1].子.length === 2, { 札: compCard, まとめ: groups.map((g) => g.id) });

  // G7 作業スペースでも: ふつう = まとめ・Ctrl = 奥・ダブルクリック = 中・Esc = 外
  await pg.ev('v4studio.select(null); true');
  let c1 = await cardRect(pg, 'w1');
  const pw = { x: c1.l + 24, y: c1.t + 18 };
  await pg.click(pw);
  const w1 = await pg.ev('JSON.stringify(v4studio.workspace.selectedEl())');
  await pg.mouse('mousePressed', pw.x, pw.y, { button: 'left', buttons: 1, clickCount: 1, mods: CTRL });
  await pg.mouse('mouseReleased', pw.x, pw.y, { button: 'left', buttons: 0, clickCount: 1, mods: CTRL });
  await sleep(200);
  const w2 = await pg.ev('JSON.stringify(v4studio.workspace.selectedEl())');
  ok('G7a 作業スペースのまとめ: ふつうのクリックはまとめ・Ctrl+クリックは中の文字', w1 === JSON.stringify({ item: 'w1', el: 'w1' }) && w2 === JSON.stringify({ item: 'w1', el: 'w2' }), { ふつう: w1, Ctrl: w2 });
  await pg.ev(`window.__dbl = ''; document.addEventListener('dblclick', (e) => { window.__dbl += String(e.target.className) + '|'; }, true); true`);
  await pg.click(pw);
  await pg.mouse('mousePressed', pw.x, pw.y, { button: 'left', buttons: 1, clickCount: 2 });
  await pg.mouse('mouseReleased', pw.x, pw.y, { button: 'left', buttons: 0, clickCount: 2 });
  await sleep(250);
  const w3 = await pg.ev('JSON.stringify(v4studio.workspace.selectedEl())');
  const cr7 = await crumbs(pg);
  await pg.key('Escape', 'Escape', 27);
  await sleep(150);
  const w4 = await pg.ev('JSON.stringify(v4studio.workspace.selectedEl())');
  ok('G7b ダブルクリックで中に入り(パンくず「まとめ>文字」)、Esc でまとめに戻る', w3 === JSON.stringify({ item: 'w1', el: 'w2' }) && cr7 === 'まとめ>文字' && w4 === JSON.stringify({ item: 'w1', el: 'w1' }), { 入る: w3, パンくず: cr7, Esc: w4, dbl: await pg.ev('window.__dbl') });

  // G10 飛び先: 名前を付けた物だけがリンク先に出る・選ぶと書ける・名前を変えても指したまま
  await pg.ev(`v4studio.select('e4'); v4studio.right.open('look'); true`);
  await sleep(300);
  const hasAnchor = await setField(pg, '.pp-look [data-key="content-anchor"]', 'about', ['change']);
  await sleep(200);
  const a1 = (await elById(pg, 'e4')).飛び先;
  await pg.ev(`v4studio.select('e2'); true`);
  await sleep(300);
  await setField(pg, '.pp-look [data-key="content-link-kind"]', 'box', ['change']);
  await sleep(200);
  const opts = await pg.ev(`[...document.querySelectorAll('.pp-look [data-key="content-link-target"] option')].map((o) => o.textContent).join(',')`);
  const lk = (await elById(pg, 'e2')).中身.リンク;
  ok('G10a 飛び先の名前の欄で名前を付けると、リンク先には名前を付けた物だけが「#名前」で出て、選ぶと書ける', hasAnchor && a1 === 'about' && opts === '#about' && lk && lk.箱 === 'e4', { 名前: a1, 候補: opts, リンク: lk });
  await pg.ev(`v4studio.select('e3'); true`);
  await sleep(250);
  await setField(pg, '.pp-look [data-key="content-anchor"]', 'about', ['change']);
  await sleep(150);
  const dupMsg = await pg.ev(`(() => { const r = document.querySelector('.pp-look [data-field="content/lkAnchor"] .pp-msg'); return r && !r.hidden ? r.textContent : ''; })()`);
  ok('G10b 同じページで重なる名前は断る(知らせが出る・書かない)', dupMsg.includes('使われています') && !(await elById(pg, 'e3')).飛び先, { 知らせ: dupMsg });
  await pg.ev(`v4studio.select('e4'); true`);
  await sleep(250);
  await setField(pg, '.pp-look [data-key="content-anchor"]', 'info', ['change']);
  await sleep(150);
  const prev = await pg.ev(`(async () => { const m = await import('/shared/render.mjs'); const s = v4studio.site.read(); return m.renderPage(s, s.ページ[0].id).html; })()`);
  ok('G10c 名前を info に変えると、書き出しの HTML は id="info" と href="#info"(リンクは付いてくる)', /id="info"/.test(prev) && /href="#info"/.test(prev) && !/#about/.test(prev), { 長さ: prev.length });

  // G8 保存して開き直す
  await pg.ev('v4studio.save(); true');
  await pg.waitFor(`v4studio.saveState() === 'saved'`, 10000);
  await pg.go();
  await settle(pg);
  const again = JSON.parse(await pg.ev(`JSON.stringify({ g: ${SITE}.ページ[0].中身.子.filter((k) => k.まとめ === true).length, p: (${SITE}.部品 || []).length, w: ((${SITE}.作業スペース || []).find((it) => it.要素.id === 'w1') || {}).要素 })`));
  ok('G8 保存して開き直しても、まとめ・保存した部品・作業スペースのまとめが残る', again.g === 2 && again.p === 1 && again.w && again.w.まとめ === true, again);
  await pg.shot(path.join(SHOT, 'group.png'));
  ok('G9 画面のエラー 0 件', pg.errors.length === 0, { エラー: pg.errors.slice(0, 5) });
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
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-group-browser-result.json'), JSON.stringify(R, null, 2));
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
