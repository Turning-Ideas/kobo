// 通しの台本(新しい画面 /v4/)。設計書 第 4 版 7-3 の W26-2。第 3 版の台本の写しは 古い画面_第3版/tests/flow-browser.第3版の写し.mjs.txt(読むだけ)。
// 流れ: / を開く → テンプレート(cafe)を開く → 物を足す(クリック・ドラッグ)→ 字を直す(ダブルクリック)→ 並びの中で動かす
//       → 自由に置く(Alt で引く)→ 大きさ(つまみ)→ 部品・動きを 1 つ当てる(欄から)→ ページを足す → 戻す・やり直す
//       → 保存(保存済みになるまで待つ)→ 開き直して同じ中身 → 下見 → 書き出す → 書き出した HTML を開いて見る
// 項目ごとに ○×。最後の項目(書き出した物)は、途中が全部 ○ の時だけ ○(ミスの記録 T1)。
// 動かし方: node tests/flow-browser.mjs   (本物の Chrome・頭なし。この PC の中・127.0.0.1 だけ。外へ通信しない)
// 番号は 0(空き番号)。8830・8765・4800・4801・4910・8770・8807・8820 には触れない。
// 書き先: 出力/_tmp/flowbrowser-<pid>/(一時・終わりに掃除)・出力/_tmp/flow-browser-result.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `flowbrowser-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {}, 手: 0 };
const ok = (name, pass, detail) => { R.項目[name] = { pass: !!pass, ...detail }; console.log(pass ? '○' : '×', name, JSON.stringify(detail).slice(0, 400)); };
const hand = () => { R.手 += 1; };
const center = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

// ---------- 画面(本物の Chrome の 1 つの窓。窓の中の iframe は別の session) ----------
async function openPg(cdp, url, w, h) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const kids = [];
  const errors = [];
  const h1 = (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Target.attachedToTarget') kids.push({ sessionId: p.sessionId, type: p.targetInfo.type });
    if (m.method === 'Runtime.exceptionThrown') errors.push('例外 ' + String(p.exceptionDetails.text).slice(0, 160));
    if (m.method === 'Log.entryAdded' && p.entry.level === 'error' && !String(p.entry.text).startsWith('Failed to load resource')) errors.push('ログ ' + String(p.entry.text).slice(0, 160));
    if (m.method === 'Network.responseReceived' && p.response.status >= 400 && !/favicon\.ico$/.test(p.response.url)) errors.push('読めない ' + p.response.status + ' ' + p.response.url.slice(-60));
  };
  cdp.handlers.push(h1);
  await S('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  for (const d of ['Page', 'Runtime', 'Log', 'Network']) await S(d + '.enable');
  await S('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setFocusEmulationEnabled', { enabled: true });
  await S('Page.navigate', { url });
  return { S, kids, errors, h1, targetId, cdp, sessionId };
}

// 窓の道具(評価・待ち・マウス・キー・測り)
function evOf(p) {
  return async (expr) => {
    const r = await p.S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('評価の失敗: ' + String(r.exceptionDetails.text).slice(0, 160));
    return r.result.value;
  };
}
function fevOf(p) {
  return async (expr) => {
    // ページの並び(小さな窓)が出来てから、canvas の小窓は編集の窓のほかにもある。編集の窓は、親の画面の 1 つ目の .canvas-frame(page-stack.js)。
    // その src の印(# のうしろ)と同じ住所の小窓を選ぶ(見つからない時だけ、前の決め=最後の物)
    const frames = p.kids.filter((x) => x.type === 'iframe');
    let k = frames[frames.length - 1];
    const top = await p.S('Runtime.evaluate', { expression: '(() => { const f = document.querySelector(".canvas-frame"); const s = f ? String(f.getAttribute("src") || "") : ""; const i = s.indexOf("#"); return i >= 0 ? s.slice(i) : ""; })()', returnByValue: true }).catch(() => null);
    const mark = top && top.result ? String(top.result.value || '') : '';
    if (mark && frames.length > 1) {
      const hrefOf = (x) => p.cdp.send('Runtime.evaluate', { expression: 'location.href', returnByValue: true }, x.sessionId).then((r) => String((r.result || {}).value || '')).catch(() => '');
      let m = frames.find((x) => x.hr && x.hr.endsWith(mark));
      if (!m) { for (const x of frames) x.hr = await hrefOf(x); m = frames.find((x) => x.hr && x.hr.endsWith(mark)); }
      if (m) k = m;
    }
    if (!k) throw new Error('窓の中に入れません');
    const r = await p.cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, k.sessionId);
    if (r.exceptionDetails) throw new Error('窓の評価の失敗: ' + String(r.exceptionDetails.text).slice(0, 160));
    return r.result.value;
  };
}
function waitOf(ev, fev) {
  // 待ちは状態で見る。時間は上限だけ
  return async (expr, ms = 15000, inFrame = false) => {
    const t = Date.now();
    for (;;) {
      let v = null;
      try { v = inFrame ? await fev(expr) : await ev(expr); } catch (e) { v = null; }
      if (v) return true;
      if (Date.now() - t > ms) return false;
      await sleep(40);
    }
  };
}
function mouseOf(S) {
  return (type, x, y, o = {}) => S('Input.dispatchMouseEvent', { type, x, y, button: o.button || 'none', buttons: o.buttons || 0, clickCount: o.clickCount || 0, modifiers: o.mods || 0 });
}

// 手の道具(押す・ダブルクリック・引く・キー)。どれも本物のマウスとキーの入力
function gestOf(mouse, S) {
  const click = async (x, y, mods = 0) => {
    await mouse('mouseMoved', x, y, { mods });
    await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1, mods });
    await mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: 1, mods });
  };
  const dbl = async (x, y) => {
    await mouse('mouseMoved', x, y);
    for (let c = 1; c <= 2; c++) {
      await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: c });
      await mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: c });
    }
  };
  return { click, dbl };
}

// 引く・キーの道具
async function dragOf(mouse, from, to, opt) {
  const mods = opt && opt.mods ? opt.mods : 0;
  const steps = opt && opt.steps ? opt.steps : 8;
  await mouse('mouseMoved', from.x, from.y, { mods });
  await mouse('mousePressed', from.x, from.y, { button: 'left', buttons: 1, clickCount: 1, mods });
  for (let i = 1; i <= steps; i++) {
    const x = from.x + ((to.x - from.x) * i) / steps;
    const y = from.y + ((to.y - from.y) * i) / steps;
    await mouse('mouseMoved', x, y, { button: 'left', buttons: 1, mods });
    await sleep(25);
  }
  await mouse('mouseReleased', to.x, to.y, { button: 'left', buttons: 0, clickCount: 1, mods: opt && opt.releaseMods ? opt.releaseMods : mods });
}
async function keyOf(S, k, code, vk, mods) {
  await S('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers: mods || 0 });
  await S('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers: mods || 0 });
}

// 窓の中の物の位置(親の画面の座標)。窓の外形 ÷ 窓の中の幅
async function innerRectOf(ev, fev, cls) {
  const inner = await fev(`var e = document.querySelector('.${cls}'); if (!e) { null; } else { var r = e.getBoundingClientRect(); ({ l: r.left, t: r.top, w: r.width, h: r.height }); }`);
  if (!inner) return null;
  const f = await ev('var f = document.querySelector(".canvas-frame"); var r = f.getBoundingClientRect(); ({ l: r.left, t: r.top, w: r.width, iw: f.offsetWidth });');
  const s = f.w / f.iw;
  return { x: f.l + inner.l * s, y: f.t + inner.t * s, w: inner.w * s, h: inner.h * s };
}
async function outerRectOf(ev, sel) {
  const e = `var e = document.querySelector(${JSON.stringify(sel)}); if (!e) { null; } else { var r = e.getBoundingClientRect(); ({ x: r.left, y: r.top, w: r.width, h: r.height }); }`;
  return ev(e);
}

// 1 つの窓を、台本が使う形にまとめる
async function openWin(cdp, url, w, h) {
  const p = await openPg(cdp, url, w, h);
  const ev = evOf(p);
  const fev = fevOf(p);
  const wait = waitOf(ev, fev);
  const mouse = mouseOf(p.S);
  const g = gestOf(mouse, p.S);
  const settle = () => wait('!!(v4studio.canvas && v4studio.canvas.測り() && v4studio.overlay.live())', 15000);
  const SITE = async () => JSON.parse(await ev('JSON.stringify(v4studio.site.read())'));
  const shot = async (file) => { const r = await p.S('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
  const close = async () => { p.cdp.handlers.splice(p.cdp.handlers.indexOf(p.h1), 1); try { await p.cdp.send('Target.closeTarget', { targetId: p.targetId }); } catch (e) { /* 閉じた */ } };
  return {
    ev, fev, wait, mouse, settle, SITE, shot, close, errors: p.errors, S: p.S,
    click: g.click, dbl: g.dbl,
    drag: (from, to, opt) => dragOf(mouse, from, to, opt),
    key: (k, code, vk, mods) => keyOf(p.S, k, code, vk, mods),
    innerRect: (cls) => innerRectOf(ev, fev, cls),
    outerRect: (sel) => outerRectOf(ev, sel),
    // 押す(画面の座標の中心)
    // カードに的(focus)を当てて Enter(はじめが自由・カードのクリックは置くモードになったため。tests/v4-add-panel-browser.mjs の pressCard と同じ)
    pressCard: async (sel) => { await ev('document.querySelector(' + JSON.stringify(sel) + ').focus()'); await p.S('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }); return p.S('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); },
    pressEl: async (sel) => { const r = await outerRectOf(ev, sel); if (!r) throw new Error('画面に無い: ' + sel); return g.click(center(r).x, center(r).y); },
  };
}

// 保存の時刻と番号は、保存のたびに変わる(中身の比べ方から外す)
const contentOf = (site) => JSON.stringify(site, (k, v) => (k === '保存した日時' || k === '保存の番号' ? undefined : v));
// 2 つの字の最初に違う所(-1 は同じ)
function firstDiff(a, b) { const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) { if (a[i] !== b[i]) return i; } return a.length === b.length ? -1 : n; }
// 木の道具(サイトの中身を、ページの中の物の一覧で見る)
function pageOf(site, pid) { return site.ページ.find((p) => p.id === pid) || site.ページ[0]; }
function nodesOf(site, pid) {
  const out = [];
  const walk = (n, parent, idx) => {
    out.push({ id: n.id, kind: n.種類, parent: parent ? parent.id : null, idx, n });
    (n.子 || []).forEach((c, i) => walk(c, n, i));
  };
  walk(pageOf(site, pid).中身, null, 0);
  return out;
}
const findNode = (site, pid, id) => nodesOf(site, pid).find((x) => x.id === id);
const clsOf = (id) => (/^e[0-9]+$/.test(id) ? id : `e-${id}`);
const EDITOR_UP = '!!document.querySelector(\'[data-v4="screen"]\') && !document.getElementById("v4-start") && !!(window.v4studio && window.v4studio.canvas)';
const START_UP = '!!document.getElementById("v4-start") && document.querySelectorAll("#v4-start [data-card]").length >= 1';
const exDirOf = (f) => path.dirname(f);
const PREVIEW_RE = /^\/preview\/[a-z0-9]{12}\/[A-Za-z0-9._-]*$/;

async function main() {
  const outDir = path.join(TMP, 'out');
  const app = await start({ port: 0, outDir, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  let br = null;
  let w = null;
  let siteId = null;
  let pid = null;
  let tid = null;
  let newBox = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    const cdp = br.cdp;

    // ===== 1. / を開く → はじめの画面(6 枚)=====
    const top = await openWin(cdp, base + '/', 1280, 800);
    const up1 = await top.wait(START_UP);
    const cards = up1 ? JSON.parse(await top.ev('JSON.stringify([...document.querySelectorAll("#v4-start [data-card]")].map(function (b) { return b.getAttribute("data-card"); }))')) : [];
    const where1 = await top.ev('location.pathname + location.search');
    ok('W26-2 1 / を開く → はじめの画面(カード 9 枚=空白+テンプレート 5+ワイヤーフレーム 3・道は /v4/ へ移る)', up1 && cards.join() === 'blank,cafe,shop,product,profile,event,wire-works,wire-corp,wire-blog' && where1 === '/v4/' && top.errors.length === 0,
      { カード: cards, 道: where1, エラー: top.errors.slice(0, 3) });

    // ===== 2. テンプレート(本物の cafe)を開く =====
    hand();
    await top.pressEl('#v4-start [data-card="cafe"]');
    const up2 = await top.wait(EDITOR_UP, 20000);
    const where2 = await top.ev('location.pathname + location.search');
    siteId = where2.indexOf('site=') >= 0 ? where2.split('site=')[1] : null;
    const s2 = up2 ? await top.SITE() : null;
    const pages2 = s2 ? s2.ページ.length : 0;
    ok('W26-2 2 テンプレート(cafe)を開く → /v4/?site=<id>・ページ 3 つ・エラー 0', up2 && /^\/v4\/\?site=[^&]+$/.test(where2) && pages2 === 3 && top.errors.length === 0,
      { 道: where2, ページ数: pages2, エラー: top.errors.slice(0, 3) });
    await top.close();
    if (!up2) throw new Error('テンプレートが開けませんでした。以降は止めます');
    // 以降の台本は、開いたサイトを 1 つの窓で続ける
    w = await openWin(cdp, base + '/v4/?site=' + siteId, 1280, 800);
    await w.wait(EDITOR_UP, 20000);
    await w.ev('window.v4studio.setMoveMode("flow")'); // 動かし方は台本で決める(はじめは自由。この通しは並びで確かめる。自由は後の「自由にする」で入れる)
    await w.settle();
    pid = await w.ev('v4studio.page()');
    const pidOf = () => w.ev('v4studio.page()');

    // ===== 3. 物を足す(クリック・ドラッグ)=====
    hand();
    await w.pressEl('[data-rail="add"]');
    await w.wait('!!document.querySelector("[data-add=text]") && !!document.querySelector("[data-add=box]")', 8000);
    await w.settle();
    await sleep(300);
    const n3z = nodesOf(await w.SITE(), pid).length;
    await w.pressCard('[data-add="text"]');
    await sleep(300);
    const s3a = await w.SITE();
    const n3a = nodesOf(s3a, pid);
    const clickAdded = n3a.length === n3z + 1;
    const addedText = clickAdded ? n3a[n3a.length - 1] : null;
    tid = addedText ? addedText.id : null;
    hand();
    const stage = await w.outerRect('#v4-canvas-host');
    const from = center(await w.outerRect('[data-add="box"]'));
    const rootId = nodesOf(await w.SITE(), pid).find((x) => x.parent === null).id;
    const firstTop = nodesOf(await w.SITE(), pid).find((x) => x.parent === rootId && x.idx === 0);
    const dropR = firstTop ? await w.innerRect(clsOf(firstTop.id)) : null;
    await w.drag(from, dropR ? center(dropR) : { x: stage.x + stage.w / 2, y: stage.y + stage.h / 2 }, { steps: 10 });
    await sleep(400);
    const n3b = nodesOf(await w.SITE(), pid);
    const dragAdded = n3b.length === n3a.length + 1;
    newBox = dragAdded ? n3b.find((x) => !n3a.some((y) => y.id === x.id)) || null : null;
    ok('W26-2 3 物を足す(クリックで字 1 つ・ドラッグで箱 1 つ。木が 1 つずつ増える)', clickAdded && dragAdded && !!tid && w.errors.length === 0,
      { クリック後の数: n3a.length, ドラッグ後の数: n3b.length, 足した字: tid, 足した箱: newBox && newBox.id, エラー: w.errors.slice(0, 3) });

    // 足した字は、ページの一番下にあって窓の外(見えない)。字を直す・動かす・自由の相手は、窓に見えている字を選ぶ
    const siteNow = await w.SITE();
    const visList = [];
    for (const x of nodesOf(await w.SITE(), pid)) {
      if (x.kind !== 'text') continue;
      const rr = await w.innerRect(clsOf(x.id));
      if (rr && rr.y >= 80 && rr.y + rr.h <= 780) visList.push(x);
      if (visList.length >= 8) break;
    }
    // 前の物が、流れ(並ぶ)の物であること(自由に置いた物の前へは入れない)
    const flowPrevOk = (x) => { const sib = nodesOf(siteNow, pid).find((y) => y.parent === x.parent && y.idx === x.idx - 1); return !!sib && !(sib.n.見た目 && sib.n.見た目.pc && sib.n.見た目.pc.位置 === '自由'); };
    const tv = visList.find((x) => x.idx > 0 && flowPrevOk(x)) || visList.find((x) => x.idx > 0) || visList[0];
    if (tv) tid = tv.id;
    // ===== 4. 字を直す(ダブルクリック→全部選ぶ→打つ→Enter。サイトの字が変わる)=====
    hand();
    let edited = false;
    let editNow = '';
    const tr4 = tid ? await w.innerRect(clsOf(tid)) : null;
    if (tr4) {
      await w.dbl(center(tr4).x, center(tr4).y);
      const opened = await w.wait(`!!document.querySelector(".editing")`, 8000, true);
      if (opened) {
        await w.fev('var e = document.querySelector(".editing"); var r = document.createRange(); r.selectNodeContents(e); var s = getSelection(); s.removeAllRanges(); s.addRange(r); true;');
        await w.S('Input.insertText', { text: '新しい字です' });
        await w.key('Enter', 'Enter', 13, 0);
        await sleep(300);
        const s4 = await w.SITE();
        const nd = findNode(s4, pid, tid);
        editNow = nd ? JSON.stringify(nd.n.内容 || nd.n) : '';
        edited = editNow.indexOf('新しい字です') >= 0;
      }
    }
    ok('W26-2 4 字を直す(ダブルクリック→打つ→Enter。サイトの字が変わる)', edited && w.errors.length === 0, { 字を直した: edited, 中身: editNow.slice(0, 120), エラー: w.errors.slice(0, 3) });

    // ===== 5. 並びの中で動かす(字を前の物の上へ引く → 並びの番号が 1 つ前へ)=====
    hand();
    const s5 = await w.SITE();
    const k5 = nodesOf(s5, pid);
    const tn = k5.find((x) => x.id === tid);
    const prev5 = tn ? k5.find((x) => x.parent === tn.parent && x.idx === tn.idx - 1) : null;
    let moved = false;
    let idxAfter = null;
    if (tn && prev5) {
      await w.ev(`v4studio.select("${tid}")`);
      await w.settle();
      const trA = await w.innerRect(clsOf(tid));
      const prA = await w.innerRect(clsOf(prev5.id));
      if (trA && prA) {
        // 前の物の「前の半分」へ入れる(縦なら上半分・横なら左半分。ぴったり真ん中は、前か後かが決まらないので狙わない)
        await w.drag(center(trA), { x: prA.x + prA.w / 4, y: prA.y + prA.h / 4 }, { steps: 10 });
        await sleep(400);
        const t5b = findNode(await w.SITE(), pid, tid);
        idxAfter = t5b ? t5b.idx : null;
        const p5b = findNode(await w.SITE(), pid, prev5.id);
        moved = !!t5b && !!p5b && t5b.parent === tn.parent && t5b.idx < p5b.idx;
      }
    }
    ok('W26-2 5 並びの中で動かす(字を前の物の前の半分へ引く → 字が前の物より前に入る)', moved && w.errors.length === 0,
      { 前の番号: tn && tn.idx, あとの番号: idxAfter, 前にあった物: prev5 && prev5.id, 親: tn && tn.parent, 今の親: idxAfter !== null ? findNode(await w.SITE(), pid, tid).parent : null, 前の物の今の番号: findNode(await w.SITE(), pid, prev5 ? prev5.id : tid) ? findNode(await w.SITE(), pid, prev5.id).idx : null });

    // ===== 6. 自由に置く(Alt を押したまま引く → 位置が「自由」・置く所がつく)=====
    hand();
    // 並びで動かした字とは別の、見えている字を選ぶ(動かした字の後ろに箱が重なって、箱を引いてしまうのを防ぐ)
    const freeId = (visList.find((x) => x.id !== tid && x.id !== (prev5 && prev5.id)) || { id: tid }).id;
    let freeOk = false;
    let freePc = null;
    await w.ev(`v4studio.select("${freeId}")`);
    await w.settle();
    const r6 = freeId ? await w.innerRect(clsOf(freeId)) : null;
    if (r6) {
      // 設計: Alt は離す時に押す(押したまま引くと、並びの引き方になる)。押す・動かす間は Alt なし、離す時だけ Alt
      await w.drag(center(r6), { x: center(r6).x + 90, y: center(r6).y + 60 }, { releaseMods: 1, steps: 10 });
      await sleep(400);
      const t6b = findNode(await w.SITE(), pid, freeId);
      freePc = t6b && t6b.n.見た目 && t6b.n.見た目.pc ? t6b.n.見た目.pc : null;
      freeOk = !!freePc && freePc.位置 === '自由' && !!freePc.置く所;
    }
    ok('W26-2 6 自由に置く(Alt を押して引く → 位置が「自由」・置く所がつく)', freeOk && w.errors.length === 0, { 矩形: !!r6, 位置: freePc && freePc.位置, 置く所: freePc && freePc.置く所 });

    // ===== 7. 大きさ(選んだ箱の右下のつまみを引く → 幅か高さが 10px 以上変わる)=====
    hand();
    // 大きさは、窓に見えている箱(高さが 40 以上)を選ぶ。字の幅は決まっていることがある
    const bxList = [];
    for (const x of nodesOf(siteNow, pid)) {
      if (bxList.length || x.kind !== 'box' || x.parent === null) continue;
      const rr = await w.innerRect(clsOf(x.id));
      if (rr && rr.y >= 80 && rr.y + rr.h <= 780 && rr.h >= 40) bxList.push(x);
    }
    const sizeId = bxList.length ? bxList[0].id : tid;
    await w.ev(`v4studio.select("${sizeId}")`);
    await w.settle();
    const bx7 = await w.innerRect(clsOf(sizeId));
    const hd7 = await w.outerRect('[data-ov="handle"]');
    let sized = false;
    let szB = null;
    let szA = null;
    if (bx7 && hd7) {
      szB = { w: Math.round(bx7.w), h: Math.round(bx7.h) };
      await w.drag(center(hd7), { x: center(hd7).x + 70, y: center(hd7).y + 50 }, { steps: 10 });
      await sleep(400);
      const bx7b = await w.innerRect(clsOf(sizeId));
      szA = bx7b ? { w: Math.round(bx7b.w), h: Math.round(bx7b.h) } : null;
      sized = !!szA && (Math.abs(szA.w - szB.w) >= 10 || Math.abs(szA.h - szB.h) >= 10);
    }
    ok('W26-2 7 大きさ(右下のつまみを引く → 幅か高さが 10px 以上変わる)', sized && w.errors.length === 0, { 前: szB, 後: szA, つまみの有無: !!hd7 });

    // ===== 8. 部品・動きのテンプレートを 1 つ当てる(欄から。字を選んだ状態で)=====
    hand();
    await w.ev(`v4studio.select("${tid}")`);
    await w.settle();
    const kitBefore = JSON.stringify(await w.SITE());
    await w.pressEl('[data-rail="templates"]');
    await w.wait('!!document.querySelector(".kp-card[data-kit=kitReveal]")', 8000);
    await w.pressEl('.kp-card[data-kit=kitReveal]');
    await sleep(400);
    const kitAfter = JSON.stringify(await w.SITE());
    ok('W26-2 8 部品・動きを 1 つ当てる(欄の kitReveal を押す → サイトが変わる)', kitBefore !== kitAfter && w.errors.length === 0, { 変わった: kitBefore !== kitAfter, エラー: w.errors.slice(0, 3) });

    // ===== 9. ページを足す =====
    hand();
    await w.pressEl('[data-rail="pages"]');
    await w.wait('!!document.querySelector(".v4-page-add")', 8000);
    const pgBefore = (await w.SITE()).ページ.length;
    await w.pressEl('.v4-page-add');
    await sleep(400);
    const pgAfter = (await w.SITE()).ページ.length;
    ok('W26-2 9 ページを足す(ページの欄の「足す」。ページが 1 つ増える)', pgAfter === pgBefore + 1 && w.errors.length === 0, { 前: pgBefore, 後: pgAfter });

    // ===== 10. 戻す・やり直す(Ctrl+Z で 1 つ戻る、Ctrl+Y で取り直す)=====
    hand();
    await w.key('z', 'KeyZ', 90, 2);
    await sleep(300);
    const undoN = (await w.SITE()).ページ.length;
    await w.key('y', 'KeyY', 89, 2);
    await sleep(300);
    const redoN = (await w.SITE()).ページ.length;
    ok('W26-2 10 戻す・やり直す(Ctrl+Z でページが 1 つ減り、Ctrl+Y で 1 つ戻る)', undoN === pgBefore && redoN === pgAfter, { 戻した後: undoN, やり直した後: redoN });

    // ===== 11. 保存(保存済みの印になるまで待つ・サーバーの中身が画面と同じ)=====
    hand();
    const savedOk = await w.wait('v4studio.saveState() === "saved"', 15000);
    const sNow = await w.SITE();
    let file = null;
    try { file = JSON.parse(fs.readFileSync(app.store.siteFile(siteId), 'utf8')); } catch (e) { file = null; }
    const sameDisk = !!file && contentOf(file.ページ) === contentOf(sNow.ページ);
    ok('W26-2 11 保存する(保存済みの印になるまで待つ・サーバーの中身が画面と同じ)', savedOk && sameDisk && w.errors.length === 0, { 保存済み: savedOk, 同じ中身: sameDisk });
    const snapshot = JSON.stringify(sNow);

    // ===== 12. 開き直す → 同じ中身 =====
    hand();
    await w.close();
    const w2 = await openWin(cdp, base + '/v4/?site=' + siteId, 1280, 800);
    const up12 = await w2.wait(EDITOR_UP, 20000);
    const again = up12 ? await w2.SITE() : null;
    const sameAgain = !!again && contentOf(again) === contentOf(JSON.parse(snapshot));
    const dpos = again ? firstDiff(contentOf(JSON.parse(snapshot)), contentOf(again)) : -1;
    ok('W26-2 12 開き直す → 同じ中身(保存した物がそのまま出る)', up12 && sameAgain && w2.errors.length === 0, { 開けた: up12, 同じ: sameAgain, 違う所: dpos, 違う前: dpos >= 0 ? snapshot.slice(Math.max(0, dpos - 60), dpos + 40) : '', 違う後: dpos >= 0 ? JSON.stringify(again).slice(Math.max(0, dpos - 60), dpos + 40) : '', エラー: w2.errors.slice(0, 3) });
    await w2.settle();

    // ===== 13. 下見(下見のページが開ける・道の形どおり・字が出る)=====
    hand();
    await w2.pressEl('#btn-preview');
    const hrefOk = await w2.wait('!!document.querySelector("#output-result a.out-link")', 15000);
    const href = hrefOk ? await w2.ev('document.querySelector("#output-result a.out-link").getAttribute("href")') : null;
    let prevStatus = 0;
    let prevBody = '';
    if (href && PREVIEW_RE.test(href)) {
      const rr = await fetch(base + href);
      prevStatus = rr.status;
      prevBody = await rr.text();
    }
    ok('W26-2 13 下見を押す → 下見のページが開ける(道の形どおり・200・字が出る)', !!href && PREVIEW_RE.test(href) && prevStatus === 200 && prevBody.indexOf('新しい字です') >= 0 && w2.errors.length === 0,
      { 道: href, 状態: prevStatus, 字がある: prevBody.indexOf('新しい字です') >= 0, エラー: w2.errors.slice(0, 3) });

    // ===== 14. 書き出す(結果が出て、index.html ができる)=====
    hand();
    await w2.pressEl('#btn-export');
    const exOk = await w2.wait('!document.getElementById("output-result").hidden', 25000);
    const exShown = await w2.ev('document.getElementById("output-result").innerText.slice(0, 80)');
    const exIndex = path.join(outDir, '書き出し', siteId, 'index.html');
    const exists = fs.existsSync(exIndex);
    await w2.shot(path.join(TMP, 'after-export.png'));
    ok('W26-2 14 書き出す → 結果が出て、index.html ができる', exOk && exists, { 結果の欄: exOk, 結果の字: exShown, index: exists, 場所: path.join('出力', '_tmp', 'flowbrowser-(一時)', 'out', '書き出し') });

    // ===== 15. 書き出した HTML を開いて見る(字・直した字・自由の位置・当てた動き・style= と <style> が 0)=====
    hand();
    const html = exists ? fs.readFileSync(exIndex, 'utf8') : '';
    const hasNew = html.indexOf('新しい字です') >= 0;
    const noStyleAttr = !/style=/.test(html);
    const noStyleTag = !/<style/.test(html);
    const leftNum = freePc && freePc.置く所 ? String(Math.round(Number(freePc.置く所.左 !== undefined ? freePc.置く所.左 : 0))) : null;
    // 位置は書き出しの CSS(別のファイル)に入る。書き出した物の全部のファイル(html・css・js)を見る
    const exAll = exists ? fs.readdirSync(exDirOf(exIndex)).filter((f) => /\.(html|css|js|mjs)$/.test(f)).map((f) => fs.readFileSync(path.join(exDirOf(exIndex), f), 'utf8')).join('\n') : '';
    const hasFree = leftNum !== null && exAll.indexOf(leftNum) >= 0;
    const cssLeft = (exAll.match(/left\s*:[^;}]{0,24}/g) || []).slice(0, 3);
    const motionTag = html.indexOf('motion.js') >= 0;
    const w3 = await openWin(cdp, 'file://' + exIndex.split(path.sep).join('/'), 1280, 800);
    await sleep(800);
    const shownText = await w3.ev('document.body ? document.body.innerText : ""');
    const shownNew = shownText.indexOf('新しい字です') >= 0;
    await w3.close();
    const earlyAll = Object.values(R.項目).every((x) => x.pass);
    const allOk = hasNew && noStyleAttr && noStyleTag && hasFree && motionTag && shownNew && earlyAll;
    ok('W26-2 15 書き出した HTML を開く(字・直した字・自由の位置・当てた動き・style= と <style> が 0)', allOk,
      { 字: hasNew, 開いた画面に字: shownNew, style属性0: noStyleAttr, style要素0: noStyleTag, 自由の位置の数: hasFree, 置く所の左: leftNum, 出た左: cssLeft, 動きの印: motionTag, '途中の全部○': earlyAll });
    await w2.close();
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'flow-browser-result.json'), JSON.stringify(R, null, 2));
  const opt = { workDir: ROOT, maxEntries: 5000 };
  for (let i = 0; i < 4; i++) {
    try { safeCleanTmp(TMP, opt); break; } catch (e) { if (i === 3) console.log('掃除できませんでした(あとで片づけてください): ' + TMP); else await sleep(2500); }
  }
  const items = Object.values(R.項目);
  const bad = items.filter((x) => !x.pass).length;
  console.log('\n通った ' + (items.length - bad) + ' / 全部 ' + items.length + '(動かした手 ' + R.手 + ')');
  process.exit(code || (bad ? 1 : 0));
}
main().then(() => finish(0), (e) => { console.log('× 台本が止まった ' + String((e && e.message) || e).slice(0, 300)); finish(1); });
