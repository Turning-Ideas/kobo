// 第 4 版 11 章の試し(ブラウザ): できている部品(カルーセル・トグル・動画・ループの箱)とフォーム。足す・カードの形の共有・パーツの欄・保存して開き直す・書き出しを PC とスマホの幅で動かす。
// node tests/v4-parts-browser.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { checkSite } from '../public/shared/model.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `v4pt-${process.pid}`);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-parts');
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

// ---------- 第 4 版 11 章: できている部品とフォームの試し ----------
const addCard = (pg, key) => pg.ev(`(() => { const b = document.querySelector('.v4-add-card[data-add="${key}"]'); if (!b) return false; b.click(); return true; })()`);
const rootKids = (pg) => pg.ev(`JSON.stringify(${SITE}.ページ[0].中身.子)`).then((t) => JSON.parse(t));
async function run(cdp, base, id) {
  const pg = await openShell(cdp, base, id, 1600, 1000);
  await settle(pg);
  await pg.ev(`v4studio.left.open('add'); true`);
  await sleep(300);
  const groups = await pg.ev(`[...document.querySelectorAll('.v4-add-title')].map((t) => t.textContent).join(',')`);
  const cards = await pg.ev(`['rdCarousel','rdToggle','rdVideo','rdLoop','form1','form2','form3','fdInput','fdText','fdSelect','fdRadio','fdConfirm','fdCheck','fdFile','fdSubmit','fdSearch','fdPassword','fdMail'].filter((k) => document.querySelector('.v4-add-card[data-add="' + k + '"]')).length`);
  ok('P1 足す欄に「できた部品」と「フォーム」の欄があり、18 個のカードがある', groups.includes('できた部品') && groups.includes('フォーム') && cards === 18, { groups, cards });

  // 足す(ページの根を選んで押す → 根の終わりへ)
  for (const k of ['rdCarousel', 'rdToggle', 'rdVideo', 'rdLoop', 'form1']) {
    await pg.ev(`v4studio.select(${SITE}.ページ[0].中身.id); true`);
    await sleep(120);
    await addCard(pg, k);
    await sleep(250);
  }
  await settle(pg);
  const kids = await rootKids(pg);
  const kinds = kids.map((k) => k.種類 + (k.見た目 && k.見た目.pc ? (k.見た目.pc.横に送る ? ':car' : k.見た目.pc.ひらく ? ':tgl' : k.見た目.pc.流れる帯 ? ':loop' : '') : ''));
  ok('P2 押すとページに入る(カルーセル・トグル・動画・ループの箱・フォーム 1)', ['box:car', 'box:tgl', 'video', 'box:loop', 'form'].every((x) => kinds.includes(x)), { kinds });

  // P3 カルーセルのカードは同じ形: 1 枚の背景を変えると全部変わる・字は 1 枚だけ
  const car = kids.find((k) => k.見た目 && k.見た目.pc && k.見た目.pc.横に送る);
  await pg.ev(`v4studio.select(${JSON.stringify(car.子[1].id)}); v4studio.right.open('look'); true`);
  await sleep(350);
  const setBg = await setField(pg, '.pp-look [data-key="背景"]', '#123456', ['input', 'change']);
  await sleep(250);
  const car2 = await elById(pg, car.id);
  const bgs = car2.子.map((c) => c.見た目 && c.見た目.pc && c.見た目.pc.背景);
  await pg.ev(`v4studio.select(${JSON.stringify(car.子[1].子[1].id)}); true`);
  await sleep(300);
  await setField(pg, '.pp-look [data-key="content-lkText"]', 'CARD-TWO', ['input']);
  await sleep(250);
  const car3 = await elById(pg, car.id);
  const texts = car3.子.map((c) => c.子[1].中身.字);
  ok('P3 カルーセルの 1 枚の背景を変えると 5 枚とも変わる・字は 1 枚だけ変わる', setBg && bgs.every((b) => b === '#123456') && texts.filter((t) => t === 'CARD-TWO').length === 1, { bgs, texts });

  // P4 フォームのパーツの欄: 型・項目名・必須・選択肢(足す・上へ・消す)
  const form = (await rootKids(pg)).find((k) => k.種類 === 'form');
  await pg.ev(`v4studio.select(${JSON.stringify(form.id)}); true`);
  await sleep(300);
  await pg.ev(`(() => { const r = document.querySelector('.v4-add-card[data-add="fdSelect"]'); r.click(); return true; })()`);
  await sleep(400);
  const f2 = await elById(pg, form.id);
  const sel = f2.子.find((c) => c.種類 === 'field' && c.中身.型 === '選ぶ');
  await pg.ev(`v4studio.select(${JSON.stringify(sel ? sel.id : '')}); true`);
  await sleep(350);
  const before = (await elById(pg, sel.id)).中身.選択肢.length;
  await pg.ev(`document.querySelector('.pp-look .pp-optadd').click(); true`);
  await sleep(250);
  await setField(pg, '.pp-look [data-key="part-opt-2"]', 'THIRD', ['input']);
  await sleep(250);
  await pg.ev(`document.querySelectorAll('.pp-look .pp-opt')[2].querySelector('[aria-label="上へ"]').click(); true`);
  await sleep(250);
  await pg.ev(`(() => { const b = document.querySelector('.pp-look [data-key="part-pfReq"]'); b.click(); return true; })()`);
  await sleep(250);
  await setField(pg, '.pp-look [data-key="part-pfLabel"]', 'LABEL-X', ['input']);
  await sleep(250);
  const s2 = await elById(pg, sel.id);
  ok('P4 フォームを選んで「セレクト」を押すとフォームの中に入り、選択肢を足す・名前を直す・上へ・必須・項目名が書ける', !!sel && before === 2 && JSON.stringify(s2.中身.選択肢) === JSON.stringify([s2.中身.選択肢[0], 'THIRD', s2.中身.選択肢[2]]) && s2.中身.必須 === true && s2.中身.項目名 === 'LABEL-X', { 中身: s2.中身 });
  // 型を変えると欄が作り直される(ファイル → 表示の字の欄が出る)
  await setField(pg, '.pp-look [data-key="part-pfType"]', 'ファイル', ['change']);
  await sleep(400);
  const hasText = await pg.ev(`!!document.querySelector('.pp-look [data-key="part-pfText"]') && !document.querySelector('.pp-look .pp-optadd')`);
  ok('P4b パーツの型をファイルに変えると、欄が作り直される(表示の字が出て、選択肢は消える)', hasText, {});

  // P5 トグル・ループの箱の動きの欄の値(動き の欄)と、送信後の文
  await pg.ev(`v4studio.select(${JSON.stringify(form.id)}); true`);
  await sleep(300);
  await setField(pg, '.pp-look [data-key="part-pfThanks"]', 'THANKS-X', ['input']);
  await sleep(250);
  ok('P5 フォームの「送信後の文」が書ける', (await elById(pg, form.id)).中身.送信後の文 === 'THANKS-X', {});

  // P6 作業スペースに置ける(フォーム 2 を作業スペースへ引く口 dropKey は足す欄と同じ。ここでは workspace の API で置く)
  for (let i = 0; i < 2; i++) await pg.ev(`document.querySelector('[data-ws-zoom="zoomOut"]').click(); true`);
  await sleep(300);
  const wsOk = await pg.ev(`(() => { const st = v4studio.el.stage.getBoundingClientRect(), sc = v4studio.el.screen.getBoundingClientRect();
    const x = sc.left - st.left > 60 ? (st.left + sc.left) / 2 : (sc.right + st.right) / 2; const y = st.top + 120;
    return v4studio.workspace.dropKey('form2', { clientX: x, clientY: y }); })()`);
  await sleep(400);
  const wsForms = await pg.ev(`(${SITE}.作業スペース || []).filter((it) => it.要素.種類 === 'form').length`);
  ok('P6 フォーム 2 を作業スペースに置ける', wsOk === true && wsForms === 1, { wsOk, wsForms });

  // P10 レイヤーの一覧: 箱の開け閉め・閉じた箱の中を画面で選ぶと開く・作業スペースの組を押すと選べる
  await pg.ev(`v4studio.left.open('layers'); true`);
  await sleep(300);
  const tr = await pg.ev(`(async () => {
    const q = (id) => document.querySelector('.v4t-list:not(.v4t-ws-list) .v4t-row[data-id="' + id + '"]');
    const out = { before: !!q(${JSON.stringify(car.子[0].id)}) };
    q(${JSON.stringify(car.id)}).querySelector('[data-caret]').click();
    await new Promise((r) => setTimeout(r, 150));
    out.closed = !q(${JSON.stringify(car.子[0].id)}) && q(${JSON.stringify(car.id)}).getAttribute('aria-expanded') === 'false';
    v4studio.select(${JSON.stringify(car.子[2].id)});
    await new Promise((r) => setTimeout(r, 200));
    out.reopened = !!q(${JSON.stringify(car.子[2].id)}) && q(${JSON.stringify(car.子[2].id)}).classList.contains('is-sel');
    const ws = document.querySelector('.v4t-ws-list .v4t-row');
    out.wsRows = document.querySelectorAll('.v4t-ws-list .v4t-row').length;
    if (ws) { ws.click(); await new Promise((r) => setTimeout(r, 200)); }
    const cur = v4studio.workspace.selectedEl();
    out.wsSel = !!cur && !!ws && cur.item === ws.dataset.wsItem;
    return JSON.stringify(out);
  })()`).then((t) => JSON.parse(t));
  ok('P10 レイヤー: 箱を閉じると中が隠れ、画面で中の物を選ぶと開いて光る・作業スペースの組の行を押すと作業スペースの物が選ばれる', tr.before && tr.closed && tr.reopened && tr.wsRows >= 1 && tr.wsSel, tr);

  // P7 保存して開き直す
  await pg.ev('v4studio.save(); true');
  await pg.waitFor(`v4studio.saveState() === 'saved'`, 10000);
  await pg.go();
  await settle(pg);
  const again = await rootKids(pg);
  ok('P7 保存して開き直しても、部品・フォーム・選択肢・カードの形が残る', again.some((k) => k.種類 === 'form' && k.中身.送信後の文 === 'THANKS-X') && again.some((k) => k.種類 === 'video') && again.find((k) => k.id === car.id).子.every((c) => c.見た目.pc.背景 === '#123456'), { n: again.length });
  await pg.shot(path.join(SHOT, 'editor.png'));
  ok('P8 編集の画面のエラー 0 件', pg.errors.length === 0, { エラー: pg.errors.slice(0, 5) });

  // P9 書き出し(下見): PC とスマホの幅。フォームは送らずに必須を知らせる・送信後の文・トグル・ループ・カルーセル
  const pv = await pg.ev(`fetch('/api/sites/${id}/preview', { method: 'POST' }).then((r) => r.status)`);
  for (const [w, hgt, name] of [[1280, 900, 'pc'], [375, 812, 'phone']]) {
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const S = (m, p) => cdp.send(m, p, sessionId);
    const errs = [];
    const hh = (m) => { if (m.sessionId !== sessionId) return; const p = m.params || {}; if (m.method === 'Runtime.exceptionThrown') errs.push(String((p.exceptionDetails.exception || {}).description || p.exceptionDetails.text).slice(0, 200)); if (m.method === 'Log.entryAdded' && p.entry.level === 'error' && !/^Failed to load resource/.test(p.entry.text)) errs.push(p.entry.text.slice(0, 200)); };
    cdp.handlers.push(hh);
    for (const d of ['Page', 'Runtime', 'Log']) await S(d + '.enable');
    await S('Emulation.setDeviceMetricsOverride', { width: w, height: hgt, deviceScaleFactor: 1, mobile: name === 'phone' });
    await S('Page.navigate', { url: `${base}/preview/${id}/index.html` });
    await sleep(1500);
    const ev = async (expr) => { const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.result.value; };
    const r = JSON.parse(await ev(`(async () => {
      const out = {};
      const f = document.querySelector('form[data-k-form]');
      out.form = !!f;
      f.querySelector('button[type=submit]').click();
      await new Promise((r) => setTimeout(r, 200));
      out.errShown = [...f.querySelectorAll('.fld-err')].filter((e) => !e.hidden).length;
      for (const e of f.querySelectorAll('.fld-err')) e.hidden = true;
      const ti = f.querySelector('input[type=text]');
      ti.focus(); ti.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 100));
      out.enterShown = [...f.querySelectorAll('.fld-err')].filter((e) => !e.hidden).length;
      out.msgHidden = f.querySelector('.k-form-msg').hidden;
      out.url1 = location.href;
      for (const i of f.querySelectorAll('input[type=text],input[type=email],textarea')) i.value = 'a@b.jp';
      for (const i of f.querySelectorAll('input[type=file]')) { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'a.txt')); i.files = dt.files; }
      for (const i of f.querySelectorAll('input[type=checkbox]')) i.checked = true;
      f.querySelector('button[type=submit]').click();
      await new Promise((r) => setTimeout(r, 200));
      out.msgShown = !f.querySelector('.k-form-msg').hidden && f.querySelector('.k-form-msg').textContent;
      out.sameUrl = location.href === out.url1;
      const tg = document.querySelector('.k-tg');
      out.tgSetup = !!(tg && tg.querySelector('.k-tg-btn') && tg.querySelector('.k-tg-body'));
      const b0 = tg.classList.contains('is-open');
      tg.querySelector('.k-tg-btn').click();
      out.tgToggled = tg.classList.contains('is-open') !== b0; out.tgNowOpen = tg.classList.contains('is-open');
      const loops = [...document.querySelectorAll('.k-marquee-run.is-loop')];
      out.loop = loops.length >= 1 && loops.every((r) => !!r.parentNode.querySelector(':scope > .k-mq-pause'));
      const pb = document.querySelector('.k-mq-pause');
      pb.click();
      await new Promise((r) => setTimeout(r, 50));
      out.paused = loops[0].classList.contains('is-off') && getComputedStyle(loops[0]).animationPlayState === 'paused';
      pb.click();
      out.car = !!document.querySelector('.k5-car .k5-track');
      out.carPer = document.querySelector('.k5-car') ? document.querySelector('.k5-car').getAttribute('data-n') : null;
      const tk = document.querySelector('.k5-track'); out.cardRatio = tk ? Math.round(tk.children[0].getBoundingClientRect().width / tk.clientWidth * 100) / 100 : 0;
      out.overflowX = document.documentElement.scrollWidth > innerWidth + 1;
      out.video = !!document.querySelector('.vid video') || !!document.querySelector('.vid');
      await new Promise((r) => setTimeout(r, 800)); // トグルが開き終わるまで待つ(絵が開きかけにならない様に)
      out.tgOpenH = Math.round(tg.querySelector('.k-tg-body').getBoundingClientRect().height);
      return JSON.stringify(out);
    })()`));
    await S('Page.captureScreenshot', { format: 'png' }).then((s) => fs.writeFileSync(path.join(SHOT, `export-${name}.png`), Buffer.from(s.data, 'base64')));
    ok(`P9-${name} 書き出し(${w}px): 空の必須で知らせ・送らない・全部入れると送信後の文・トグルが開け閉め・ループに止めるボタン・カルーセル(PC は 3 枚・スマホは 1 枚見える)・横にはみ出さない・エラー 0`,
      pv === 200 && r.form && r.errShown >= 2 && r.enterShown >= 2 && r.paused && r.msgHidden && r.msgShown === 'THANKS-X' && r.sameUrl && r.tgSetup && r.tgToggled && (r.tgOpenH > 0) === r.tgNowOpen && r.loop && r.car && (name === 'pc' ? r.cardRatio < 0.4 : r.cardRatio > 0.9) && !r.overflowX && errs.length === 0, { ...r, errs: errs.slice(0, 4) });
    cdp.handlers.splice(cdp.handlers.indexOf(hh), 1);
    await cdp.send('Target.closeTarget', { targetId });
  }
  await pg.close();
}

function makeSite(app) {
  const made = app.store.createSite('部品の見本');
  const dir = app.store.siteDir(made.site.id);
  const site = JSON.parse(fs.readFileSync(path.join(dir, 'site.json'), 'utf8'));
  site.ページ[0].中身 = { id: 'e1', 種類: 'box', 中身: {}, 見た目: { pc: { 並び: '縦', すき間: 16, 内余白: [24, 24, 24, 24] } }, 子: [
    { id: 'e2', 種類: 'text', 中身: { 字: 'PARTS', 見出しの段: 'h1' } }] };
  fs.writeFileSync(path.join(dir, 'site.json'), JSON.stringify(site));
  return made.site.id;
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
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-parts-browser-result.json'), JSON.stringify(R, null, 2));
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
