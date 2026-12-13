// 第 4 版 9 章「画面の外の作業スペース」の本物のブラウザの確かめ(Chrome を頭なしで動かす。この PC の中・127.0.0.1 だけ)
// WS-1 広い地: 白い画面が広い地の中にあり、周りに空きがある(窓 .canvas-frame の 1 つ目は白い画面の物)
// WS-2 置く: 足す欄のカード(文字)を作業スペースへ引いて離すと、作業スペースに 1 つ増え、ページは増えない。小さな窓で描かれる
// WS-3 出す: ページの物を白い画面の外へ引いて離すと、ページから外れて作業スペースに残る。戻す 1 回で元に戻り、やり直すでまた出る
// WS-4 入れる: 作業スペースの物を白い画面の上へ引いて離すと、ページに入り、作業スペースから消える
// WS-5 中で動かす・消す: 作業スペースの中で引くと場所が変わる / 選んで Delete で消え、戻すで戻る
// WS-6 ズーム: [大きく][小さく][100%][合わせる]・Ctrl+ホイールで縮めが変わる
// WS-7 パン: 何も無い地を引くと、地がスクロールする
// WS-8 保存して開き直す: 作業スペースの物が同じ数・同じ場所に残る
// WS-9 書き出す(本物の「書き出す」を押す): 書き出した全部のファイルに、作業スペースの物の字が 0。ページの字はある
// WS-10 画面のエラー(例外・エラーの記録)が 0
// 動かし方: node tests/v4-workspace-browser.mjs      (1 本ずつ。ほかの台本と同時に動かさない)
// 外へは通信しない。サーバーは空き番号(port 0)。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 書き先: 出力/_tmp/v4ws-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-workspace/(画面撮り)・出力/_tmp/v4-workspace-browser-result.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { checkSite } from '../public/shared/model.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `v4ws-${process.pid}`);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-workspace');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {} };
const ok = (name, pass, detail) => { R.項目[name] = { pass: !!pass, ...detail }; console.log(pass ? '○' : '×', name, JSON.stringify(detail).slice(0, 400)); };

// ---------- サイトを作る ----------
const T = (id, 字) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 'p' } });
const BOX = (id, 子, view = {}) => ({ id, 種類: 'box', 中身: {}, 子, 見た目: { pc: view } });
function makeSite(app) {
  const made = app.store.createSite('WSの見本');
  const dir = app.store.siteDir(made.site.id);
  const site = JSON.parse(fs.readFileSync(path.join(dir, 'site.json'), 'utf8'));
  site.ページ[0].中身 = BOX('e1', [
    T('e2', 'PAGETEXT-KEEP'),
    T('e3', 'OUTTEXT-MOVE'),
    BOX('e4', [T('e5', 'INNER-TEXT')], { 内余白: [16, 16, 16, 16], 背景: '#f0f4ff' }),
  ], { 並び: '縦', すき間: 16, 内余白: [24, 24, 24, 24] });
  const c = checkSite(site);
  if (!c.ok) throw new Error('見本のサイトが model の確かめを通らない: ' + JSON.stringify(c.errors).slice(0, 300));
  fs.writeFileSync(path.join(dir, 'site.json'), JSON.stringify(site));
  return site.id;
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
    await sleep(120);
  };
  const key = async (k, code, vk) => { await S('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk }); await S('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }); };
  const shot = async (file) => { const r = await S('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
  const go = async (extra = '') => { await S('Page.navigate', { url: `${base}/v4/?site=${id}${extra}` }); await waitFor('!!(window.v4studio && window.v4studio.overlay && window.v4studio.workspace)'); };
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } };
  await go();
  return { ev, waitFor, mouse, drag, key, shot, go, close, errors, S0: S };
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
const wsRead = (pg) => pg.ev(`(${SITE}.作業スペース || []).map((it) => ({ id: it.要素.id, 字: JSON.stringify(it.要素), 左: it.左, 上: it.上, 幅: it.幅 }))`);
const screenRect = (pg) => pg.ev('(() => { const r = v4studio.el.screen.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width }; })()');
const stageRect = (pg) => pg.ev('(() => { const r = v4studio.el.stage.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; })()');
const cardCenter = (pg, id) => pg.ev(`(() => { const e = document.querySelector('.v4-ws-item[data-ws-id="${id}"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 40), y: r.top + Math.min(r.height / 2, 12), w: r.width, h: r.height }; })()`);

// ---------- 通し ----------
async function run(cdp, base, id) {
  const pg = await openShell(cdp, base, id, 1600, 1000);
  try { await settle(pg); } catch (e) {
    console.log('止まった時の様子', JSON.stringify({ エラー: pg.errors, 状態: await pg.ev('(() => { const c = v4studio.canvas; return { st: c && c.状態 ? c.状態() : null, m: !!(c && c.測り()), live: v4studio.overlay.live(), frames: document.querySelectorAll(".canvas-frame").length }; })()').catch((x) => String(x)) }).slice(0, 1500));
    throw e;
  }
  // WS-1 広い地
  const w1 = await pg.ev(`(() => { const w = document.querySelector('.v4-ws-world'); const s = v4studio.el.screen; const fr = document.querySelector('.canvas-frame'); return { world: !!w, inWorld: !!w && s.parentNode === v4studio.el.stage && w.parentNode === v4studio.el.stage && w.offsetHeight > s.offsetHeight * 2, firstFrameInScreen: !!fr && s.contains(fr), worldW: w ? w.offsetWidth : 0, screenW: s.offsetWidth, sl: v4studio.el.stage.scrollLeft, st: v4studio.el.stage.scrollTop, bar: document.querySelectorAll('[data-ws-zoom]').length }; })()`);
  ok('WS-1 白い画面が広い地の上にあり(白い画面は動かさない)、周りに空きがある(地は白い画面の 2 倍より広い・横と上にスクロールの余地・ズームの押す所 4 つ)', w1.world && w1.inWorld && w1.firstFrameInScreen && w1.worldW > w1.screenW * 2 && w1.sl > 100 && w1.st > 100 && w1.bar === 4, w1);
  await pg.shot(path.join(SHOT, '1_はじめ.png'));

  const fit0 = await pg.ev('v4studio.width().zoom');
  // 周りの作業スペースが見えるように、[小さく]を 3 回押す(縮めが約半分)
  for (let i = 0; i < 3; i++) await pg.ev(`document.querySelector('[data-ws-zoom="zoomOut"]').click(); true`);
  await sleep(200);
  await settle(pg);
  // WS-2 置く(足す欄の「文字」カードを、白い画面の左の作業スペースへ)
  await pg.ev(`v4studio.left.open('add'); true`);
  await sleep(300);
  await settle(pg);
  const card = await pg.ev(`(() => { const c = document.querySelector('[data-add="text"]'); const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  let sr = await screenRect(pg);
  const st = await stageRect(pg);
  const before2 = await pageJson(pg);
  const dropAt = { x: Math.max(st.l + 20, sr.l - 160), y: sr.t + 60 };
  await pg.drag(card, dropAt);
  await sleep(300);
  const ws2 = await wsRead(pg);
  const after2 = await pageJson(pg);
  await pg.waitFor('document.querySelectorAll(".v4-ws-item .canvas-frame").length === 1', 8000).catch(() => {});
  const mini = await pg.ev('document.querySelectorAll(".v4-ws-item .canvas-frame").length');
  ok('WS-2 足す欄のカードを作業スペースで離すと、作業スペースに 1 つ増え、ページは同じ・小さな窓 1 つで描く', ws2.length === 1 && before2 === after2 && mini === 1, { 数: ws2.length, ページ同じ: before2 === after2, 小さな窓: mini, 場所: ws2[0] });
  const newId = ws2[0] && ws2[0].id;
  const z2a = await pg.ev('v4studio.width().zoom');
  const want2 = { x: (dropAt.x - sr.l) / z2a, y: (dropAt.y - sr.t) / z2a };
  ok('WS-2c 置いた場所が、離した点(ページの座標=画面の差÷縮め)と合う(±3)', !!ws2[0] && Math.abs(ws2[0].左 - want2.x) <= 3 && Math.abs(ws2[0].上 - want2.y) <= 3, { 置いた: ws2[0] && [ws2[0].左, ws2[0].上], 計算: [Math.round(want2.x), Math.round(want2.y)], 縮め: z2a });
  // WS-2d 引いて Esc・足す欄の上で離す は、何も置かない(V4-W10)
  const hist0 = await pg.ev('[v4studio.canUndo(), v4studio.canRedo()].join()');
  await pg.mouse('mouseMoved', card.x, card.y);
  await pg.mouse('mousePressed', card.x, card.y, { button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 10; i++) { await pg.mouse('mouseMoved', card.x + ((dropAt.x - card.x) * i) / 10, card.y + ((dropAt.y + 80 - card.y) * i) / 10, { button: 'left', buttons: 1 }); await sleep(16); }
  await pg.key('Escape', 'Escape', 27);
  await pg.mouse('mouseMoved', dropAt.x + 4, dropAt.y + 84, { button: 'left', buttons: 1 });
  await pg.mouse('mouseReleased', dropAt.x + 4, dropAt.y + 84, { button: 'left', buttons: 0, clickCount: 1 });
  await sleep(200);
  const escWs = (await wsRead(pg)).length;
  const escPage = await pageJson(pg);
  await pg.drag(card, { x: card.x + 30, y: card.y + 120 }); // 足す欄の中で離す
  await sleep(200);
  const paneWs = (await wsRead(pg)).length;
  const panePage = await pageJson(pg);
  ok('WS-2d 足す欄のカードを引いて Esc してから作業スペースで離す・足す欄の上で離す は、何も置かない(作業スペースもページも同じ)', escWs === 1 && escPage === after2 && paneWs === 1 && panePage === after2, { Escの後: escWs, 欄の上: paneWs, ページ同じ: escPage === after2 && panePage === after2, 履歴: hist0 });
  // WS-2b テンプレートの欄の部品(天気)も、作業スペースで離すと置ける
  await pg.ev(`v4studio.left.open('templates'); true`);
  await sleep(300);
  const kc = await pg.ev(`(() => { const c = document.querySelector('[data-kit="kitWeather"]'); if (!c) return null; c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  sr = await screenRect(pg);
  const beforeK = await pageJson(pg);
  if (kc) await pg.drag(kc, { x: Math.max(st.l + 20, sr.l - 160), y: sr.t + 420 });
  await sleep(300);
  const wsK = await wsRead(pg);
  const kit = wsK.find((x) => x.字.includes('"kit"'));
  ok('WS-2b テンプレートの欄の部品(天気)を作業スペースで離すと、作業スペースに置ける(ページは同じ)', !!kc && wsK.length === 2 && !!kit && beforeK === (await pageJson(pg)), { カード: !!kc, 数: wsK.length, 部品: kit && kit.字.slice(0, 120) });
  if (kit) await pg.ev(`v4studio.change((d) => { d.作業スペース = d.作業スペース.filter((it) => it.要素.id !== ${JSON.stringify(kit.id)}); }).ok`);
  await pg.ev(`v4studio.left.close(); true`);
  await sleep(300);
  await settle(pg);

  // WS-3e ページの物を外へ引いて Esc してから離すと、何も変わらない
  const r3e = await pg.ev(`(() => { const r = v4studio.overlay.rectOf('e3'); return r ? { x: r.x + 30, y: r.y + r.h / 2 } : null; })()`);
  sr = await screenRect(pg);
  const p3e0 = await pageJson(pg);
  const out3 = { x: Math.min(sr.r + 120, st.r - 60), y: r3e.y + 40 };
  await pg.mouse('mouseMoved', r3e.x, r3e.y);
  await pg.mouse('mousePressed', r3e.x, r3e.y, { button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 14; i++) { await pg.mouse('mouseMoved', r3e.x + ((out3.x - r3e.x) * i) / 14, r3e.y + ((out3.y - r3e.y) * i) / 14, { button: 'left', buttons: 1 }); await sleep(16); }
  const ghostShown = await pg.ev(`!document.querySelector('.v4-ws-ghost').hidden`);
  await pg.key('Escape', 'Escape', 27);
  await pg.mouse('mouseReleased', out3.x, out3.y, { button: 'left', buttons: 0, clickCount: 1 });
  await sleep(250);
  const p3e1 = await pageJson(pg);
  const ws3e = (await wsRead(pg)).length;
  ok('WS-3e ページの物を外へ引くと「離すと作業スペースに置きます」の写しが出て、Esc してから離すと何も変わらない', ghostShown && p3e0 === p3e1 && ws3e === 1, { 写し: ghostShown, ページ同じ: p3e0 === p3e1, 数: ws3e });

  // WS-3 出す(ページの文字 e3 を、白い画面の右の外へ)
  const r3 = await pg.ev(`(() => { const r = v4studio.overlay.rectOf('e3'); return r ? { x: r.x + 30, y: r.y + r.h / 2 } : null; })()`);
  sr = await screenRect(pg);
  const drop3 = { x: Math.min(sr.r + 120, st.r - 60), y: r3.y + 40 };
  await pg.drag(r3, drop3, 20);
  await sleep(300);
  const p3 = await pageJson(pg);
  const ws3 = await wsRead(pg);
  const outItem = ws3.find((x) => x.字.includes('OUTTEXT-MOVE'));
  const outOk = !p3.includes('OUTTEXT-MOVE') && !!outItem && ws3.length === 2;
  const card3 = outItem ? await pg.ev(`(() => { const e = document.querySelector('.v4-ws-item[data-ws-id="${outItem.id}"]'); const r = e.getBoundingClientRect(); return { l: r.left, t: r.top }; })()`) : null;
  ok('WS-3c 外へ出した物は、離した所(つかんだ点の分を引いた左)に出る(±3)', !!card3 && Math.abs(card3.l - (drop3.x - 30)) <= 3, { 物の左: card3 && card3.l, 計算: drop3.x - 30 });
  await pg.shot(path.join(SHOT, '2_外へ出した.png'));
  await pg.ev('v4studio.undo()');
  await sleep(200);
  const pu = await pageJson(pg);
  const wsu = await wsRead(pg);
  await pg.ev('v4studio.redo()');
  await sleep(200);
  const pr = await pageJson(pg);
  ok('WS-3 ページの物を外へ出すと、ページから外れて作業スペースに残る(場所は白い画面の右)・戻す 1 回で元に戻り・やり直すでまた出る', outOk && outItem.左 > 1280 && pu.includes('OUTTEXT-MOVE') && wsu.length === 1 && !pr.includes('OUTTEXT-MOVE'),
    { 出した: outOk, 左: outItem && outItem.左, 戻すとページに: pu.includes('OUTTEXT-MOVE'), 戻すと数: wsu.length, やり直すと外: !pr.includes('OUTTEXT-MOVE'), エラー: pg.errors.slice(0, 2) });
  await settle(pg);

  // WS-5 中で動かす(足した物を 150px 下へ)・消す・戻す
  const c5 = await cardCenter(pg, newId);
  const before5 = (await wsRead(pg)).find((x) => x.id === newId);
  await pg.drag(c5, { x: c5.x, y: c5.y + 150 });
  await sleep(200);
  const after5 = (await wsRead(pg)).find((x) => x.id === newId);
  const z5 = await pg.ev('v4studio.width().zoom');
  const moved = after5 && before5 && Math.abs(after5.上 - before5.上 - 150 / z5) <= 2 && after5.左 === before5.左;
  await pg.ev('v4studio.undo()');
  await sleep(150);
  const undo5 = (await wsRead(pg)).find((x) => x.id === newId);
  await pg.ev('v4studio.redo()');
  await sleep(150);
  const redo5 = (await wsRead(pg)).find((x) => x.id === newId);
  ok('WS-5b 中で動かした 1 回は、戻す 1 回で元の場所・やり直すで動かした場所', !!undo5 && undo5.上 === before5.上 && !!redo5 && redo5.上 === after5.上, { 戻す: undo5 && undo5.上, やり直す: redo5 && redo5.上 });
  await settle(pg);
  const c5b = await cardCenter(pg, newId);
  await pg.mouse('mouseMoved', c5b.x, c5b.y);
  await pg.mouse('mousePressed', c5b.x, c5b.y, { button: 'left', buttons: 1, clickCount: 1 });
  await pg.mouse('mouseReleased', c5b.x, c5b.y, { button: 'left', buttons: 0, clickCount: 1 });
  await sleep(100);
  const sel5 = await pg.ev('v4studio.workspace.selected()');
  await pg.key('Delete', 'Delete', 46);
  await sleep(200);
  const del5 = (await wsRead(pg)).some((x) => x.id === newId);
  await pg.ev('v4studio.undo()');
  await sleep(200);
  const back5 = (await wsRead(pg)).some((x) => x.id === newId);
  ok('WS-5 作業スペースの中で引くと場所が変わる(下へ 150px)・選んで Delete で消え・戻すで戻る', moved && sel5 === newId && !del5 && back5, { 前: before5 && before5.上, 後: after5 && after5.上, 縮め: z5, 選んだ: sel5, 消えた: !del5, 戻った: back5 });
  await settle(pg);

  // WS-4 入れる(外へ出した OUTTEXT-MOVE を、白い画面の上へ)
  const ws4 = await wsRead(pg);
  const it4 = ws4.find((x) => x.字.includes('OUTTEXT-MOVE'));
  const c4 = await cardCenter(pg, it4.id);
  const e2r = await pg.ev(`(() => { const r = v4studio.overlay.rectOf('e2'); return { x: r.x + r.w / 2, y: r.y + r.h + 4 }; })()`);
  await pg.drag(c4, e2r, 20);
  await sleep(300);
  const p4 = await pageJson(pg);
  const ws4b = await wsRead(pg);
  ok('WS-4 作業スペースの物を白い画面の上で離すと、ページに入り、作業スペースから消える', p4.includes('OUTTEXT-MOVE') && !ws4b.some((x) => x.字.includes('OUTTEXT-MOVE')) && ws4b.length === ws4.length - 1, { ページに: p4.includes('OUTTEXT-MOVE'), 数: [ws4.length, ws4b.length], エラー: pg.errors.slice(0, 2) });
  await pg.ev('v4studio.undo()');
  await sleep(200);
  const p4u = await pageJson(pg);
  const ws4u = await wsRead(pg);
  await pg.ev('v4studio.redo()');
  await sleep(200);
  const p4r = await pageJson(pg);
  ok('WS-4b 入れた 1 回は、戻す 1 回でページから消えて作業スペースに戻り・やり直すでまたページに入る', !p4u.includes('OUTTEXT-MOVE') && ws4u.some((x) => x.字.includes('OUTTEXT-MOVE')) && p4r.includes('OUTTEXT-MOVE'), { 戻すとページ: p4u.includes('OUTTEXT-MOVE'), 戻すと作業スペース: ws4u.some((x) => x.字.includes('OUTTEXT-MOVE')), やり直す: p4r.includes('OUTTEXT-MOVE') });
  await settle(pg);

  // WS-3d 動かし方「並び」でも、外へ出すとページから外れて作業スペースに 1 つだけ残る(戻すで元どおり)
  await pg.ev(`v4studio.setMoveMode('flow'); true`);
  await settle(pg);
  const idOut = await pg.ev(`(() => { const p = v4studio.site.read().ページ[0].中身; const f = p.子.find((x) => x.中身 && x.中身.字 === 'OUTTEXT-MOVE'); return f ? f.id : null; })()`);
  const rf = await pg.ev(`(() => { const r = v4studio.overlay.rectOf(${JSON.stringify(idOut)}); return r ? { x: r.x + 20, y: r.y + r.h / 2 } : null; })()`);
  sr = await screenRect(pg);
  const nWs0 = (await wsRead(pg)).length;
  if (rf) await pg.drag(rf, { x: Math.min(sr.r + 120, st.r - 60), y: rf.y + 60 }, 20);
  await sleep(300);
  const pf = await pageJson(pg);
  const wf = await wsRead(pg);
  const countIn = (txt, w) => (txt.match(new RegExp(w, 'g')) || []).length;
  const flowOk = !!rf && countIn(pf, 'OUTTEXT-MOVE') === 0 && wf.filter((x) => x.字.includes('OUTTEXT-MOVE')).length === 1 && wf.length === nWs0 + 1;
  await pg.ev('v4studio.undo()');
  await sleep(200);
  const pfu = await pageJson(pg);
  const wfu = await wsRead(pg);
  ok('WS-3d 並びの動かし方でも、外へ出すとページから外れて 1 つだけ作業スペースに残る・戻すでページに 1 つ', flowOk && countIn(pfu, 'OUTTEXT-MOVE') === 1 && !wfu.some((x) => x.字.includes('OUTTEXT-MOVE')), { 出した: flowOk, 戻すとページに: countIn(pfu, 'OUTTEXT-MOVE'), エラー: pg.errors.slice(0, 2) });
  await pg.ev(`v4studio.setMoveMode('free'); true`);
  await settle(pg);

  // もう 1 つ、書き出しの確かめ用に、ページの物を外へ出しておく(INNER-TEXT の箱 e4 ごと)
  const r4b = await pg.ev(`(() => { const r = v4studio.overlay.rectOf('e4'); return r ? { x: r.x + 8, y: r.y + 6 } : null; })()`);
  sr = await screenRect(pg);
  await pg.drag(r4b, { x: sr.l - 120, y: r4b.y + 200 }, 20);
  await sleep(300);
  const p4c = await pageJson(pg);
  const ws4c = await wsRead(pg);
  ok('WS-3b 箱ごと(中の文字つき)外へ出せる', !p4c.includes('INNER-TEXT') && ws4c.some((x) => x.字.includes('INNER-TEXT')), { 数: ws4c.length });
  await settle(pg);

  // WS-6 ズーム
  const z0 = await pg.ev('v4studio.width().zoom');
  await pg.ev(`document.querySelector('[data-ws-zoom="zoomIn"]').click(); true`);
  await sleep(150);
  const z1 = await pg.ev('v4studio.width().zoom');
  await pg.ev(`document.querySelector('[data-ws-zoom="zoomOut"]').click(); document.querySelector('[data-ws-zoom="zoomOut"]').click(); true`);
  await sleep(150);
  const z2 = await pg.ev('v4studio.width().zoom');
  await pg.ev(`document.querySelector('[data-ws-zoom="zoom100"]').click(); true`);
  await sleep(150);
  const z3 = await pg.ev('v4studio.width().zoom');
  const fw3 = await pg.ev(`document.querySelector('.canvas-frame').getBoundingClientRect().width`);
  sr = await screenRect(pg);
  const wx = sr.l + 100, wy = sr.t + 100;
  const p6a = { x: (wx - sr.l) / z3, y: (wy - sr.t) / z3 };
  await pg.mouse('mouseWheel', wx, wy, { mods: 2, dy: -200 });
  await sleep(200);
  const z4 = await pg.ev('v4studio.width().zoom');
  const sr6 = await screenRect(pg);
  const p6b = { x: (wx - sr6.l) / z4, y: (wy - sr6.t) / z4 };
  const fw4 = await pg.ev(`document.querySelector('.canvas-frame').getBoundingClientRect().width`);
  ok('WS-6b Ctrl+ホイールのズームで、指の下のページの点が動かない(±2)・1 より大きい縮めで窓が 1280×縮め の幅に描かれる(±2)', Math.abs(p6a.x - p6b.x) <= 2 && Math.abs(p6a.y - p6b.y) <= 2 && Math.abs(fw4 - 1280 * z4) <= 2, { 前: p6a, 後: p6b, 窓の幅: fw4, 縮め: z4 });
  await pg.shot(path.join(SHOT, '3_ズームイン.png'));
  await pg.ev(`document.querySelector('[data-ws-zoom="fitZoom"]').click(); true`);
  await sleep(200);
  const z5b = await pg.ev('v4studio.width().zoom');
  const auto = await pg.ev('v4studio.zoomIsAuto()');
  const want = await pg.ev('(() => { const a = Math.floor(v4studio.el.stage.clientWidth * 0.96); return a > 0 && a < 1280 ? a / 1280 : 1; })()');
  ok('WS-6 [大きく]で 1.25 倍・[小さく]2 回で小さく・[100%]で 1(窓の幅 1280)・Ctrl+ホイールで大きく(1 より上)・[合わせる]で自動に戻る', Math.abs(z1 - z0 * 1.25) < 0.01 && z2 < z1 && Math.abs(z3 - 1) < 0.001 && Math.abs(fw3 - 1280) < 2 && z4 > 1.05 && auto && Math.abs(z5b - want) < 0.01,
    { z0, z1, z2, z3, 窓の幅: fw3, Ctrlホイール: z4, 合わせる: z5b, はじめの自動: fit0, 自動の値: want, 自動: auto });
  await settle(pg);

  // WS-7 パン(何も無い地を引く)。白い画面の右に地が見えるように、[小さく]を 2 回
  for (let i = 0; i < 2; i++) await pg.ev(`document.querySelector('[data-ws-zoom="zoomOut"]').click(); true`);
  await sleep(200);
  sr = await screenRect(pg);
  const st7 = await stageRect(pg);
  const sl0 = await pg.ev('[v4studio.el.stage.scrollLeft, v4studio.el.stage.scrollTop]');
  const from = { x: Math.round((sr.r + st7.r - 20) / 2), y: Math.round(sr.t + 300) };
  const hitOk = await pg.ev(`(() => { const e = document.elementFromPoint(${from.x}, ${from.y}); return !!e && (e.classList.contains('v4-ws-world') || e.classList.contains('v4-stage')); })()`);
  await pg.drag(from, { x: from.x - 200, y: from.y - 150 });
  const sl1 = await pg.ev('[v4studio.el.stage.scrollLeft, v4studio.el.stage.scrollTop]');
  ok('WS-7 何も無い地を引くと、地がスクロールする(左へ 200・上へ 150 引くと、右へ 200・下へ 150 動く)', hitOk && Math.abs(sl1[0] - sl0[0] - 200) <= 2 && Math.abs(sl1[1] - sl0[1] - 150) <= 2, { 地の上: hitOk, 前: sl0, 後: sl1 });
  // WS-7b スペースを押しながら白い画面の上を引く・真ん中のボタンで引く も、地がスクロールし、ページの物は動かない
  sr = await screenRect(pg);
  const p7 = await pageJson(pg);
  const on = { x: Math.round(sr.l + 60), y: Math.round(sr.t + 40) };
  await pg.ev('document.activeElement && document.activeElement.blur && document.activeElement.blur(); true');
  await pg.S0('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
  const s7a = await pg.ev('[v4studio.el.stage.scrollLeft, v4studio.el.stage.scrollTop]');
  await pg.drag(on, { x: on.x - 120, y: on.y - 90 });
  await pg.S0('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
  const s7b = await pg.ev('[v4studio.el.stage.scrollLeft, v4studio.el.stage.scrollTop]');
  await pg.mouse('mouseMoved', on.x, on.y);
  await pg.mouse('mousePressed', on.x, on.y, { button: 'middle', buttons: 4, clickCount: 1 });
  for (let i = 1; i <= 8; i++) { await pg.mouse('mouseMoved', on.x - 15 * i, on.y - 10 * i, { button: 'middle', buttons: 4 }); await sleep(16); }
  await pg.mouse('mouseReleased', on.x - 120, on.y - 80, { button: 'middle', buttons: 0, clickCount: 1 });
  await sleep(120);
  const s7c = await pg.ev('[v4studio.el.stage.scrollLeft, v4studio.el.stage.scrollTop]');
  const p7b = await pageJson(pg);
  ok('WS-7b スペース+引く・真ん中のボタンで引く で地がスクロールし(各 120・90 と 120・80 ±2)、ページの物は動かない', Math.abs(s7b[0] - s7a[0] - 120) <= 2 && Math.abs(s7b[1] - s7a[1] - 90) <= 2 && Math.abs(s7c[0] - s7b[0] - 120) <= 2 && Math.abs(s7c[1] - s7b[1] - 80) <= 2 && p7 === p7b, { スペース: [s7a, s7b], 真ん中: s7c, ページ同じ: p7 === p7b });

  // WS-8 保存して開き直す
  const wsBefore = await wsRead(pg);
  await pg.ev('v4studio.save()');
  await pg.waitFor(`v4studio.saveState() === 'saved'`, 10000);
  await pg.go();
  await settle(pg);
  const wsAfter = await wsRead(pg);
  await pg.waitFor(`document.querySelectorAll('.v4-ws-item .canvas-frame').length === ${wsBefore.length}`, 10000).catch(() => {});
  const cards8 = await pg.ev('document.querySelectorAll(".v4-ws-item .canvas-frame").length');
  ok('WS-8 保存して開き直すと、作業スペースの物が同じ数・同じ場所・同じ中身で残り、小さな窓で描かれる', wsBefore.length >= 2 && JSON.stringify(wsBefore) === JSON.stringify(wsAfter) && cards8 === wsBefore.length, { 前: wsBefore.length, 後: wsAfter.length, 同じ: JSON.stringify(wsBefore) === JSON.stringify(wsAfter), 小さな窓: cards8 });
  for (let i = 0; i < 3; i++) await pg.ev(`document.querySelector('[data-ws-zoom="zoomOut"]').click(); true`); // 周りが見える縮めで撮る
  await sleep(2500); // 小さな窓の字の形が読めるまで(撮る絵のためだけ)
  await pg.shot(path.join(SHOT, '4_開き直した.png'));
  await pg.ev(`document.querySelector('[data-ws-zoom="fitZoom"]').click(); true`);
  await settle(pg);

  // WS-9 書き出す(本物の押す所)
  await pg.ev(`window.__exp = null; v4studio.on((e) => { if (e.type === 'export') window.__exp = e.body; }); true`);
  await pg.waitFor(`!document.getElementById('btn-export').disabled`, 10000);
  await pg.ev(`document.getElementById('btn-export').click(); true`);
  await pg.waitFor('!!window.__exp', 20000);
  const body = await pg.ev('window.__exp');
  const wsWords = (await wsRead(pg)).map((x) => JSON.parse(x.字)).flatMap((el) => { const out = []; const walk = (e) => { if (e.中身 && typeof e.中身.字 === 'string') out.push(e.中身.字); (e.子 || []).forEach(walk); }; walk(el); return out; });
  const dir = body && typeof body.出力先 === 'string' ? path.join(TMP, 'out', body.出力先.replace(/^出力[\\/]/, '')) : null;
  const files = [];
  const walk = (d) => { for (const n of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, n.name); if (n.isDirectory()) walk(p); else files.push(p); } };
  if (dir && fs.existsSync(dir)) walk(dir);
  const all = files.map((f) => fs.readFileSync(f).toString('utf8')).join('\n');
  const leaked = wsWords.filter((w) => all.includes(w));
  ok('WS-9 書き出した全部のファイルに、作業スペースの物の字が 0(ページの字はある)', !!body && body.ok !== false && files.length > 0 && wsWords.length >= 2 && leaked.length === 0 && all.includes('PAGETEXT-KEEP') && all.includes('OUTTEXT-MOVE') && !all.includes('作業スペース'),
    { ファイル: files.length, 作業スペースの字: wsWords, 入っていた: leaked, ページの字: [all.includes('PAGETEXT-KEEP'), all.includes('OUTTEXT-MOVE')], 鍵の名前: all.includes('作業スペース') });

  // WS-11 見るだけで開くと、置く・入れる・出す・消すはできず、ズームはできる
  await pg.go('&' + encodeURIComponent('見るだけ') + '=1');
  await settle(pg);
  await pg.waitFor(`document.querySelectorAll('.v4-ws-item').length >= 2`, 8000).catch(() => {});
  for (let i = 0; i < 3; i++) await pg.ev(`document.querySelector('[data-ws-zoom="zoomOut"]').click(); true`);
  await sleep(200);
  await settle(pg);
  const ro0 = { ws: JSON.stringify(await wsRead(pg)), page: await pageJson(pg), z: await pg.ev('v4studio.width().zoom') };
  const roIds = await pg.ev('v4studio.workspace.ids()');
  const cro = await cardCenter(pg, roIds[0]);
  sr = await screenRect(pg);
  if (cro) await pg.drag(cro, { x: sr.l + sr.w / 2, y: sr.t + 60 }, 16); // 入れる
  if (cro) { await pg.mouse('mousePressed', cro.x, cro.y, { button: 'left', buttons: 1, clickCount: 1 }); await pg.mouse('mouseReleased', cro.x, cro.y, { button: 'left', buttons: 0, clickCount: 1 }); }
  await pg.key('Delete', 'Delete', 46); // 消す
  const rro = await pg.ev(`(() => { const r = v4studio.overlay.rectOf('e2'); return r ? { x: r.x + 10, y: r.y + r.h / 2 } : null; })()`);
  if (rro) await pg.drag(rro, { x: Math.max(sr.l - 120, 80), y: rro.y + 80 }, 16); // 出す
  await sleep(300);
  await pg.ev(`document.querySelector('[data-ws-zoom="zoomIn"]').click(); true`);
  await sleep(150);
  const ro1 = { ws: JSON.stringify(await wsRead(pg)), page: await pageJson(pg), z: await pg.ev('v4studio.width().zoom') };
  ok('WS-11 見るだけの時は、入れる・消す・出すをしても作業スペースもページも同じ・ズームはできる', !!cro && !!rro && ro0.ws === ro1.ws && ro0.page === ro1.page && ro1.z > ro0.z, { 物: !!cro, ページの物: !!rro, 作業スペース同じ: ro0.ws === ro1.ws, ページ同じ: ro0.page === ro1.page, 縮め: [ro0.z, ro1.z] });

  ok('WS-10 画面のエラー(例外・エラーの記録)が 0', pg.errors.length === 0, { エラー: pg.errors.slice(0, 5) });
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
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-workspace-browser-result.json'), JSON.stringify(R, null, 2));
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
