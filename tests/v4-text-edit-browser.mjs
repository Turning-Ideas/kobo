// 第 4 版 単位 W15 の本物のブラウザの確かめ(Chrome を頭なしで動かす。この PC の中・127.0.0.1 だけ)。
// W15-1: ダブルクリックで字を直し、Esc で終わり、戻す 1 回で元の字
// W15-2: 日本語の変換の途中の Esc で終わらない・変換の途中の Enter で改行も入らず終わりもしない・確定後の Esc で終わる
// W15-3: 直し終えた後の Ctrl+Z が工房の戻すとして効く(キーの的が親にある)
// 動かし方: node tests/v4-text-edit-browser.mjs      (1 本ずつ。ほかの台本と同時に動かさない)
// 外へは通信しない。サーバーは空き番号(port 0)。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 待ちは「状態」で待つ。環境変数 V4_TEXTEDIT_PUBLIC で、見る public/ を 出力/_tmp/ の下の物に変えられる(「外すと落ちる」の確かめ用)。
// 書き先: 出力/_tmp/v4textedit-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-text-edit-browser-result.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { checkSite } from '../public/shared/model.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { LIMITS } from '../public/shared/model.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `v4textedit-${process.pid}`);
const PUB = process.env.V4_TEXTEDIT_PUBLIC && path.resolve(process.env.V4_TEXTEDIT_PUBLIC).startsWith(path.join(ROOT, '出力', '_tmp') + path.sep)
  ? path.resolve(process.env.V4_TEXTEDIT_PUBLIC) : path.join(ROOT, 'public');
fs.mkdirSync(TMP, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {} };
const ok = (name, pass, detail) => { R.項目[name] = { pass: !!pass, ...detail }; console.log(pass ? '○' : '×', name, JSON.stringify(detail)); };

// ---------- サイトを作る ----------
const T = (id, 字) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 'p' } });
const BOX = (id, 子) => ({ id, 種類: 'box', 中身: {}, 子, 見た目: { pc: { 並び: '縦', すき間: 16, 内余白: [24, 24, 24, 24] } } });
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
function textSite(app) {
  return makeSite(app, '字の見本', (s) => {
    s.ページ[0].中身 = BOX('e1', [
      T('e2', 'いらっしゃいませ'),
      { id: 'e3', 種類: 'button', 中身: { 字: 'メニュー' } },
      T('e4', '朝 8 時から開いています'),
      { id: 'e5', 種類: 'box', 中身: {}, 子: [], 見た目: { pc: { 高さ: 80 } } },
    ]);
  });
}

// N2: 高さ 160(px)の箱に、自由の字 e2(PC)。字を足すと箱からはみ出す
function fitSite(app) {
  return makeSite(app, '見張りの見本', (s) => {
    s.ページ[0].中身 = { id: 'e1', 種類: 'box', 中身: {}, 見た目: { pc: { 高さ: 160, 内余白: [20, 20, 20, 20], 背景: '#dce6fb' } }, 子: [
      { id: 'e2', 種類: 'text', 中身: { 字: 'いらっしゃいませ', 見出しの段: 'p' }, 見た目: { pc: { 位置: '自由', 置く所: { 左: 20, 上: 20 } }, tablet: { 位置: '並ぶ' } } },
    ] };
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
  const fev = async (expr) => {
    const k = [...kids].reverse().find((x) => x.type === 'iframe');
    if (!k) throw new Error('窓の中に入れません');
    const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, k.sessionId);
    if (r.exceptionDetails) throw new Error('窓の評価の失敗: ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text));
    return r.result.value;
  };
  const waitFor = async (expr, ms = 15000, inFrame = false) => {
    const t = Date.now();
    for (;;) {
      let v = null;
      try { v = inFrame ? await fev(expr) : await ev(expr); } catch { /* まだ */ }
      if (v) return true;
      if (Date.now() - t > ms) throw new Error('待ちきれません: ' + expr.slice(0, 120));
      await sleep(40);
    }
  };
  const mouse = (type, x, y, o = {}) => S('Input.dispatchMouseEvent', { type, x, y, button: o.button || 'none', buttons: o.buttons || 0, clickCount: o.clickCount || 0, modifiers: o.mods || 0 });
  const click = async (x, y, n = 1) => {
    await mouse('mouseMoved', x, y);
    for (let i = 1; i <= n; i++) {
      await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: i });
      await mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: i });
    }
  };
  // キー(頭なし Chrome は、押した所の窓=フォーカスのある窓へ送る)。mods: 1=Alt 2=Ctrl 4=Meta 8=Shift
  const KEYS = { Escape: 27, Enter: 13, z: 90 };
  const key = async (k, mods = 0, composing = false) => {
    const vk = composing ? 229 : KEYS[k];
    const base = { key: composing ? 'Process' : k, code: k === 'z' ? 'KeyZ' : k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: mods };
    await S('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
    await S('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  };
  // 変換の真似: 変換中の文字を出す → (keydown 229 の Enter/Esc)→ 確定の字を入れる
  const compose = (text) => S('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  const commit = (text) => S('Input.insertText', { text });
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } };
  await waitFor('!!(window.v4studio && window.v4studio.overlay)');
  return { ev, fev, waitFor, mouse, click, key, compose, commit, close, errors };
}

// 窓の測りと窓の置き場所が落ち着くまで待つ(状態で見る)
async function settle(pg) {
  await pg.waitFor('!!(v4studio.canvas.測り() && v4studio.overlay.live())');
  let last = '', same = 0;
  for (let i = 0; i < 100 && same < 4; i++) {
    const m = await pg.ev('(() => { const m = v4studio.canvas.測り(); const f = document.querySelector(".canvas-frame").getBoundingClientRect(); return m ? [m.rev, m.seq, f.left, f.top, f.width, f.height, v4studio.width().zoom].join(":") : ""; })()');
    if (m === last && m !== '') same++; else { same = 0; last = m; }
    await sleep(60);
  }
}
// 1 つ選んで右の欄を開いてから測る(選ぶと真ん中が狭くなり、縮めが変わる。そのあとの形で確かめる)
async function prime(pg) {
  await settle(pg);
  await pg.ev(`v4studio.select('e2')`);
  await sleep(100);
  await settle(pg);
  await pg.ev(`v4studio.select(null)`);
  await settle(pg);
}
// 本物の窓の中の位置(窓の側で測る)→ 親の画面の座標の中心
async function center(pg, cls) {
  const inner = await pg.fev(`(() => { const e = document.querySelector('.${cls}'); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; })()`);
  if (!inner) throw new Error('窓の中に ' + cls + ' が無い');
  const f = await pg.ev(`(() => { const f = document.querySelector('.canvas-frame'); const r = f.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, iw: f.offsetWidth }; })()`);
  const s = f.w / f.iw;
  return { x: f.l + (inner.l + inner.w / 2) * s, y: f.t + (inner.t + inner.h / 2) * s };
}

const SITE_TEXT = (id) => `(() => { const f = (el) => { if (el.id === '${id}') return el; for (const c of el.子 || []) { const r = f(c); if (r) return r; } return null; }; for (const p of v4studio.site.read().ページ) { const r = f(p.中身); if (r) return r.中身.字; } return null; })()`;
const EDITING = `(() => ({ flag: v4studio.textEditing === true, frame: !!document.querySelector('[data-ov=frame][data-editing="1"]'), count: v4studio.canvas.状態().字を受けた }))()`;
const WIN = `(() => { const e = document.querySelector('.editing'); return e ? { cls: e.classList[0], ce: e.isContentEditable, text: e.innerText } : null; })()`;
const winText = async (pg, cls) => pg.fev(`document.querySelector('.${cls}').innerText`);

// 字を直す手順: ダブルクリックして、窓の中の字を全部選び、打つ
async function openEdit(pg, cls) {
  const c = await center(pg, cls);
  await pg.click(c.x, c.y, 2);
  await pg.waitFor(`!!document.querySelector('.editing')`, 8000, true);
  await pg.waitFor(`document.hasFocus() || true`, 2000, true);
  return c;
}
const selectAllInWin = (pg, cls) => pg.fev(`(() => { const e = document.querySelector('.${cls}'); const r = document.createRange(); r.selectNodeContents(e); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; })()`);

// ---------- W15-1 ----------
async function w151(cdp, base, ids) {
  const pg = await openShell(cdp, base, ids.text, 1280, 800);
  await prime(pg);
  const before = await pg.ev(SITE_TEXT('e2'));
  const hist0 = await pg.ev('v4studio.canUndo()');
  await openEdit(pg, 'e2');
  const during = { ...(await pg.ev(EDITING)), win: await pg.fev(WIN), enabled: await pg.ev(`getComputedStyle(document.querySelector('[data-ov=surface]') || document.body).pointerEvents`) };
  await selectAllInWin(pg, 'e2');
  await pg.commit('新しい字です');
  await pg.key('Escape');
  await pg.waitFor(`v4studio.canvas.状態().字を受けた === 1 && v4studio.textEditing === false`, 8000);
  await pg.waitFor(`(${SITE_TEXT('e2')}) === '新しい字です'`, 8000);
  await settle(pg);
  const after = await pg.ev(SITE_TEXT('e2'));
  const winAfter = await pg.fev(`JSON.stringify({ ce: document.querySelector('.e2').isContentEditable, editing: !!document.querySelector('.editing'), text: document.querySelector('.e2').textContent })`);
  const end = await pg.ev(EDITING);
  await pg.ev(`v4studio.undo()`);
  await pg.waitFor(`(${SITE_TEXT('e2')}) === ${JSON.stringify(before)}`, 8000);
  const undone = await pg.ev(SITE_TEXT('e2'));
  const canUndoNow = await pg.ev('v4studio.canUndo()');
  ok('W15-1 ダブルクリックで字を直し、Esc で終わり、戻す 1 回で元の字', during.flag && during.frame && during.enabled === 'none' && during.win && during.win.cls === 'e2' && during.win.ce === true
    && after === '新しい字です' && JSON.parse(winAfter).ce === false && JSON.parse(winAfter).editing === false && !end.flag && !end.frame && undone === before && canUndoNow === hist0 && pg.errors.length === 0,
    { 直している間: during, 前: before, 後: after, 窓の後: JSON.parse(winAfter), 終わり: end, 戻した後: undone, エラー: pg.errors });
  // 字が変わっていなければ積まない
  await openEdit(pg, 'e2');
  await pg.key('Escape');
  await pg.waitFor(`v4studio.textEditing === false`, 8000);
  await sleep(300);
  const same = await pg.ev(`({ undo: v4studio.canUndo(), text: ${SITE_TEXT('e2')} })`);
  ok('W15-1 字が変わっていない時は履歴に積まない', same.undo === hist0 && same.text === before, { 結果: same });
  // 文字・ボタン以外は始まらない(箱)・ボタンは直せる
  const cb = await center(pg, 'e5');
  await pg.click(cb.x, cb.y, 2);
  await sleep(300);
  const box = await pg.ev(EDITING);
  await openEdit(pg, 'e3');
  const btn = { ...(await pg.ev(EDITING)), win: await pg.fev(WIN) };
  await pg.key('Escape');
  await pg.waitFor(`v4studio.textEditing === false`, 8000);
  ok('W15-1 箱では始まらず、ボタンは直せる', !box.flag && btn.flag && btn.win && btn.win.cls === 'e3', { 箱: box, ボタン: btn });
  await pg.close();
}

// ---------- W15-2 ----------
async function w152(cdp, base, ids) {
  const pg = await openShell(cdp, base, ids.text, 1280, 800);
  await prime(pg);
  const before = await pg.ev(SITE_TEXT('e4'));
  await openEdit(pg, 'e4');
  await selectAllInWin(pg, 'e4');
  // ① 変換の途中の Esc: 直すのが終わらない
  await pg.key('Process', 0, true);
  await pg.compose('にほんご');
  await pg.key('Escape', 0, true); // 変換の途中の Esc(keyCode 229)
  await sleep(300);
  const a = { win: await pg.fev(WIN), top: await pg.ev(EDITING) };
  // ② 変換の途中の Enter: 改行も入らず、終わりもしない
  await pg.key('Enter', 0, true);
  await sleep(300);
  const b = { win: await pg.fev(WIN), top: await pg.ev(EDITING) };
  // 確定(変換の字が日本語になる)
  await pg.commit('日本語');
  await sleep(200);
  const c = { win: await pg.fev(WIN), top: await pg.ev(EDITING) };
  // ③ 確定後の Esc で終わる
  await pg.key('Escape');
  await pg.waitFor(`v4studio.canvas.状態().字を受けた === 1 && v4studio.textEditing === false`, 8000);
  await pg.waitFor(`(${SITE_TEXT('e4')}) === '日本語'`, 8000);
  const d = await pg.ev(SITE_TEXT('e4'));
  ok('W15-2 ① 変換の途中の Esc で、直すのが終わらない', a.win && a.win.ce === true && a.top.flag && a.top.count === 0 && /にほんご/.test(a.win.text), { 結果: a });
  ok('W15-2 ② 変換の途中の Enter で、改行も入らず、終わりもしない', b.win && b.win.ce === true && b.top.flag && b.top.count === 0 && !/\n/.test(b.win.text.replace(/\n$/, '')) && /にほんご/.test(b.win.text), { 結果: b });
  ok('W15-2 ③ 変換を確定した後の Esc で終わり、確定した字が入る', c.win && c.win.text.includes('日本語') && c.top.flag && c.top.count === 0 && d === '日本語' && before !== d && pg.errors.length === 0, { 確定直後: c, サイトの字: d, 前: before, エラー: pg.errors });
  await pg.close();
}

// ---------- W15-3 ----------
// 区切り B のコード点検 中 8: 字数の上限+1 を打つ。窓の側(canvas-agent.js)が上限で切るので、サイトに入るのは上限ちょうどまで。
//   サイトは壊れず・窓は書きかえた後の形で止まらず・エラー 0・戻す 1 回で元。親の側の「断って元に戻す」枝(textProblem)は tests/v4-text-edit.test.mjs が見る。
async function w15long(cdp, base, ids) {
  const pg = await openShell(cdp, base, ids.text, 1280, 800);
  await prime(pg);
  const max = LIMITS['字数'];
  const before = await pg.ev(SITE_TEXT('e2'));
  const hist0 = await pg.ev('v4studio.canUndo()');
  await openEdit(pg, 'e2');
  await selectAllInWin(pg, 'e2');
  await pg.commit('あ'.repeat(max + 1));
  await pg.key('Escape');
  await pg.waitFor(`v4studio.textEditing === false && (${SITE_TEXT('e2')}).length !== ${before.length}`, 8000);
  await settle(pg);
  const after = await pg.ev(SITE_TEXT('e2'));
  const winText = await pg.fev(`document.querySelector('.e2').innerText.replace(/\\n$/, '')`);
  const editing = await pg.ev(EDITING);
  const toast = await pg.ev(`({ hidden: document.getElementById('v4-toast').hidden, kind: document.getElementById('v4-toast').dataset.kind })`);
  const checked = await pg.ev(`(${SITE_TEXT('e2')}).length`);
  ok('点検 中 8 字数の上限+1 を打つ: サイトに入るのは上限ちょうどまで(窓が切る)・窓は元通りに描かれ・終わった印が残らず・エラー 0', after.length === max && winText.length === max && checked === max && !editing.flag && !editing.frame && pg.errors.length === 0 && (toast.hidden || toast.kind !== 'error'),
    { 字数: after.length, 窓の字数: winText.length, 上限: max, 終わり: editing, 知らせ: toast, エラー: pg.errors });
  await pg.ev('v4studio.undo()');
  await pg.waitFor(`(${SITE_TEXT('e2')}) === ${JSON.stringify(before)}`, 8000);
  const hist1 = await pg.ev('v4studio.canUndo()');
  ok('点検 中 8 そのあと戻す 1 回で元の字・履歴も元(1 回しか積まない)', (await pg.ev(SITE_TEXT('e2'))) === before && hist1 === hist0, { 履歴: [hist0, hist1] });
  await pg.close();
}

// N2: 字を編集中に、箱からはみ出す所まで字を足しても、編集が切れない(見張りは待つ)。終わった後に箱が伸びる・戻す 1 回で字も高さも戻る
async function w15fit(cdp, base, ids) {
  const pg = await openShell(cdp, base, ids.fit, 1280, 800);
  await prime(pg);
  const BOXH = `(() => { const s = v4studio.site.read().ページ[0].中身; return (s.見た目 && s.見た目.pc && s.見た目.pc.高さ); })()`;
  const OVER = `(() => { const o = v4studio.overlay, a = o.stageRectOf('e1'), b = o.stageRectOf('e2'); return a && b ? Math.round((b.y + b.h) - (a.y + a.h)) + 0 : null; })()`;
  const before = await pg.ev(SITE_TEXT('e2'));
  const h0 = await pg.ev(BOXH);
  const hist0 = await pg.ev('v4studio.canUndo()');
  await openEdit(pg, 'e2');
  await selectAllInWin(pg, 'e2');
  const long = 'あ'.repeat(600);
  await pg.commit(long);
  // 見張りの待ちの上限(2 秒)より長く、編集のまま待つ
  await sleep(2600);
  const during = await pg.ev(EDITING);
  const winLen = await pg.fev(`document.querySelector('.e2').innerText.replace(/\\n$/, '').length`);
  const hMid = await pg.ev(BOXH);
  await pg.key('Escape');
  await pg.waitFor(`v4studio.textEditing === false && (${SITE_TEXT('e2')}).length === ${long.length}`, 8000);
  await pg.waitFor(`(${BOXH}) !== ${h0}`, 8000);
  await settle(pg);
  const over = await pg.ev(OVER);
  const h1 = await pg.ev(BOXH);
  ok('N2 字を編集中に、箱からはみ出す所まで字を足しても、編集が切れない(編集中のまま・字が全部入る・箱の高さは動かない)。終わった後に箱が伸びる',
    during.flag === true && during.frame === true && winLen === long.length && hMid === h0 && typeof h1 === 'number' && h1 > h0 && over !== null && over <= 1 && (await pg.ev(SITE_TEXT('e2'))) === long && pg.errors.length === 0,
    { 編集中: during, 窓の字数: winLen, 高さ: [h0, hMid, h1], はみ出し: over, エラー: pg.errors });
  await pg.ev('v4studio.undo()');
  await pg.waitFor(`(${SITE_TEXT('e2')}) === ${JSON.stringify(before)}`, 8000);
  await settle(pg);
  ok('N2b 戻す 1 回で、字も箱の高さも元(見張りの直しは、字を直した 1 回に含まれる)', (await pg.ev(BOXH)) === h0 && (await pg.ev('v4studio.canUndo()')) === hist0, { 高さ: await pg.ev(BOXH), 履歴: [hist0, await pg.ev('v4studio.canUndo()')] });
  await pg.close();
}

async function w153(cdp, base, ids) {
  const pg = await openShell(cdp, base, ids.text, 1280, 800);
  await prime(pg);
  const before = await pg.ev(SITE_TEXT('e2'));
  await openEdit(pg, 'e2');
  await selectAllInWin(pg, 'e2');
  await pg.commit('もどす字');
  await pg.key('Escape');
  await pg.waitFor(`(${SITE_TEXT('e2')}) === 'もどす字' && v4studio.textEditing === false`, 8000);
  await settle(pg);
  const focus = await pg.ev(`({ top: document.hasFocus(), tag: document.activeElement && document.activeElement.tagName })`);
  // 直し終えた後の Ctrl+Z(窓の中の戻すではなく、工房の戻す)
  await pg.key('z', 2);
  await pg.waitFor(`(${SITE_TEXT('e2')}) === ${JSON.stringify(before)}`, 8000);
  const undone = await pg.ev(SITE_TEXT('e2'));
  ok('W15-3 直し終えた後の Ctrl+Z が工房の戻すとして効く(キーの的が親にある)', undone === before && pg.errors.length === 0, { 親の的: focus, 戻した後: undone, エラー: pg.errors });
  await pg.close();
}

// ---------- 安全に終える(取り消す) ----------
async function w15abort(cdp, base, ids) {
  const pg = await openShell(cdp, base, ids.text, 1280, 800);
  await prime(pg);
  const before = await pg.ev(SITE_TEXT('e2'));
  const out = {};
  // 直している間に、ほかの物を選ぶ → 取り消し(字は入らない・印が残らない・窓は元の形)
  await openEdit(pg, 'e2');
  await pg.fev(`document.querySelector('.e2').textContent = '入れない字'; 1`);
  await pg.ev(`v4studio.select('e4')`);
  await pg.waitFor(`v4studio.textEditing === false`, 8000);
  await settle(pg);
  out.選ぶ = { ...(await pg.ev(EDITING)), サイト: await pg.ev(SITE_TEXT('e2')), 窓: await pg.fev(WIN), 窓の字: await winText(pg, 'e2') };
  // 幅を変える
  await openEdit(pg, 'e2');
  await pg.ev(`v4studio.setWidth('tablet')`);
  await pg.waitFor(`v4studio.textEditing === false`, 8000);
  await settle(pg);
  out.幅 = { ...(await pg.ev(EDITING)), 窓: await pg.fev(WIN) };
  await pg.ev(`v4studio.setWidth('pc')`);
  await settle(pg);
  // 戻す(別の変更がある時)
  await pg.ev(`v4studio.change((d) => { d.ページ[0].中身.子[2].中身.字 = '別の変更'; })`);
  await settle(pg);
  await openEdit(pg, 'e2');
  await pg.ev(`v4studio.undo()`);
  await pg.waitFor(`v4studio.textEditing === false`, 8000);
  await settle(pg);
  out.戻す = { ...(await pg.ev(EDITING)), 窓: await pg.fev(WIN) };
  // 窓が入れ直される(窓が字の手紙を送らずに終わる): 窓を入れ直す口
  await openEdit(pg, 'e2');
  await pg.ev(`(() => { const f = document.querySelector('.canvas-frame'); f.src = f.src.replace(/#.*/, '') + '?moved=1'; return 1; })()`); // 数えていない読み込み=窓が移った
  await pg.waitFor(`v4studio.textEditing === false`, 8000);
  out.窓の入れ直し = await pg.ev(EDITING);
  await pg.waitFor(`v4studio.canvas.状態().準備できた === true`, 15000);
  ok('W15 安全に終える: 選びなおす・幅を変える・戻す・窓が入れ直される で、字は入らず、印(textEditing・枠・受け面)が残らない',
    !out.選ぶ.flag && !out.選ぶ.frame && out.選ぶ.サイト === before && out.選ぶ.窓 === null && out.選ぶ.窓の字 === before
    && !out.幅.flag && !out.幅.frame && out.幅.窓 === null && !out.戻す.flag && !out.戻す.frame && out.戻す.窓 === null
    && !out.窓の入れ直し.flag && !out.窓の入れ直し.frame && pg.errors.filter((e) => !/Framing/.test(e)).length === 0, { ...out, エラー: pg.errors });
  // 印が戻れば、つぎのダブルクリックでまた直せる(受け面が止まったままではない)
  await settle(pg);
  await openEdit(pg, 'e2');
  const again = await pg.ev(EDITING);
  await pg.key('Escape');
  await pg.waitFor(`v4studio.textEditing === false`, 8000);
  ok('W15 終えた後に、もう一度ダブルクリックで直せる(受け面が戻っている)', again.flag, { 結果: again });
  await pg.close();
}

// ---------- 全体 ----------
async function main() {
  if (!fs.existsSync(path.join(PUB, 'v4', 'text-edit.js'))) { ok('W15 public/v4/text-edit.js が無い', false, {}); return; }
  const pub = path.join(TMP, 'pub');
  fs.cpSync(PUB, pub, { recursive: true });
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  const ids = { text: textSite(app), fit: fitSite(app) };
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    await w151(br.cdp, base, ids);
    await w152(br.cdp, base, ids);
    await w153(br.cdp, base, ids);
    await w15long(br.cdp, base, ids);
    await w15abort(br.cdp, base, ids);
    await w15fit(br.cdp, base, ids);
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-text-edit-browser-result.json'), JSON.stringify(R, null, 2));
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
