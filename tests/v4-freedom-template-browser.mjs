// 自由度の、本物のテンプレート(cafe)での確かめ(Chrome を頭なしで動かす。この PC の中・127.0.0.1 だけ)
// 見つかった事(2026-12-09・本物の置き場): 選んでいない物を押すと右の欄が開いて白い画面が縮み(縮め 0.91 → 0.70)、
//   並ぶ物を自由モードで引いた時の、うすい写し(点線の四角)が押した時の縮めのまま描かれ、離した後の物と大きさ・所がずれた(ミスの記録 F-自由11)。
// 確かめる事:
//   T-a  縦に引く(右の欄が閉じた所から=引く間に縮む)     → 離した後の物の四角 = 離す直前の写しの四角(±2)
//   T-a2 縦に 200(右の欄が開いた後=縮めが変わらない)       → 上が 200±2 増える・左 ±2・写しの四角 ±2
//   (2 つ目の原因: 並ぶ物が元の箱から抜けると並びが詰まり、入った箱そのものが上がる。離した後の測りで合わせる=move-free.js の alignAfterDrop)
//   T-d  斜めに引く(右の欄が閉じた所から。ボタン e5 → 下の帯 e34。e6 が詰まって e34 が上がる) → 写しの四角 ±2・戻す 1 回で差 0
//   T-d2 幅いっぱいの文字 e3 を斜めに → 左上と高さ ±2(幅は中身に合わせて縮む=記録だけ)
//   T-b  別の箱の上で離す(右の欄が閉じた所から。縮んだ後の画面で狙う) → その箱の子・写しの四角 ±2
//   T-c  並びモード: e8 を e9 の右側へ(横並びの帯)         → 順番が e9,e8,… に変わる・位置は並ぶのまま
//   T-c2 並びモード: e8 を真下へ(横並びの帯なので、指は e8 自身の上)→ 変わらない(本物の置き場の台本の引き方。本体は正しい)
//   T-c3 並びモード: 右の欄が閉じた所から、縮んだ後の画面で e9 の右側を狙う → 順番が変わる
// 動かし方: node tests/v4-freedom-template-browser.mjs      (1 本ずつ。ほかの台本と同時に動かさない)
// 外へは通信しない。サーバーは空き番号(port 0)。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 書き先: 出力/_tmp/v4tpl-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-freedom-template-browser-result.json
// 自己確かめ: 環境変数 V4_TPL_PUBLIC で、見る public/ を 出力/_tmp/ の下の写しに変えられる(直す前の写しで落ちるかを見る)。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `v4tpl-${process.pid}`);
const PUB = process.env.V4_TPL_PUBLIC && path.resolve(process.env.V4_TPL_PUBLIC).startsWith(path.join(ROOT, '出力', '_tmp') + path.sep)
  ? path.resolve(process.env.V4_TPL_PUBLIC) : path.join(ROOT, 'public');
fs.mkdirSync(TMP, { recursive: true });
const R = { when: new Date().toISOString(), public: path.relative(ROOT, PUB), 項目: {} };
const ok = (name, pass, detail) => { R.項目[name] = { pass: !!pass, ...detail }; console.log(pass ? '○' : '×', name, JSON.stringify(detail)); };
const round = (n) => Math.round(n * 10) / 10;
const near = (a, b, tol) => Math.abs(a - b) <= tol;

async function openPage(cdp, url) {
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
  await S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setFocusEmulationEnabled', { enabled: true });
  await S('Page.navigate', { url });
  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('評価の失敗: ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text));
    return r.result.value;
  };
  const waitFor = async (expr, ms = 20000) => {
    const t = Date.now();
    for (;;) {
      let v = null;
      try { v = await ev(expr); } catch { /* まだ */ }
      if (v) return true;
      if (Date.now() - t > ms) throw new Error('待ちきれません: ' + expr.slice(0, 120));
      await sleep(50);
    }
  };
  const mouse = (type, x, y, o = {}) => S('Input.dispatchMouseEvent', { type, x, y, button: o.button || 'none', buttons: o.buttons || 0, clickCount: o.clickCount || 0, modifiers: o.mods || 0 });
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } };
  await waitFor('!!(window.v4studio && window.v4studio.overlay && v4studio.canvas.測り() && v4studio.canvas.測り().items.length > 0)');
  return { ev, waitFor, mouse, close, errors };
}

// 窓の測りと縮めが落ち着くまで待つ(状態で見る)
async function settle(pg) {
  await pg.waitFor('!!(v4studio.canvas.測り() && v4studio.overlay.live())');
  let last = '', same = 0;
  for (let i = 0; i < 120 && same < 5; i++) {
    const m = await pg.ev('(() => { const m = v4studio.canvas.測り(); const f = document.querySelector(".canvas-frame").getBoundingClientRect(); return m ? [m.rev, m.seq, f.left, f.top, f.width, f.height, v4studio.width().zoom].join(":") : ""; })()');
    if (m === last && m !== '') same++; else { same = 0; last = m; }
    await sleep(60);
  }
}
// 右の欄を開いておく(1 つ選んで外す。開いた欄は閉じない=この後は縮めが変わらない)
async function prime(pg) {
  await settle(pg);
  await pg.ev('v4studio.select("e7")');
  await settle(pg);
  await pg.ev('v4studio.select(null)');
  await settle(pg);
}
const GEO = '(() => { const f = document.querySelector(".canvas-frame"); const r = f.getBoundingClientRect(); return { l: r.left, t: r.top, s: r.width / f.offsetWidth }; })()';
const rectOf = async (pg, id) => { const it = await pg.ev(`(() => { const it = v4studio.canvas.測り().items.find((i) => i[0] === ${JSON.stringify(id)}); return it ? it.slice(1) : null; })()`); return it ? { x: it[0], y: it[1], w: it[2], h: it[3] } : null; };
const toScreen = (g, r) => ({ x: g.l + r.x * g.s, y: g.t + r.y * g.s, w: r.w * g.s, h: r.h * g.s });
const grabPoint = (g, r) => ({ x: g.l + (r.x + Math.min(r.w / 2, 60)) * g.s, y: g.t + (r.y + r.h / 2) * g.s });
// 写しの四角(画面)を、今の窓の形で stage に直す
const ghostStage = (pg) => pg.ev(`(() => { const e = document.querySelector('[data-ov=ghost]'); if (!e) return null; const r = e.getBoundingClientRect(); const f = document.querySelector('.canvas-frame'); const fr = f.getBoundingClientRect(); const s = fr.width / f.offsetWidth; return { x: (r.left - fr.left) / s, y: (r.top - fr.top) / s, w: r.width / s, h: r.height / s }; })()`);
const viewPc = (pg, id) => pg.ev(`(() => { const f = (n) => n.id === '${id}' ? n : (n.子 || []).map(f).find(Boolean); const e = f(v4studio.site.read().ページ[0].中身); return (e.見た目 || {}).pc || null; })()`);
const parentOf = (pg, id) => pg.ev(`(() => { const f = (n, p) => n.id === '${id}' ? p : (n.子 || []).map((c) => f(c, n.id)).find((x) => x !== undefined && x !== null); return f(v4studio.site.read().ページ[0].中身, null) || null; })()`);
const orderOf = (pg, id) => pg.ev(`(() => { const f = (n) => n.id === '${id}' ? n : (n.子 || []).map(f).find(Boolean); return (f(v4studio.site.read().ページ[0].中身).子 || []).map((c) => c.id).join(','); })()`);

// 押す → 少しずつ動かす(dx, dy は押した点からの画面の px)。離さない
async function pressMove(pg, from, dx, dy, steps = 8) {
  await pg.mouse('mouseMoved', from.x, from.y);
  await pg.mouse('mousePressed', from.x, from.y, { button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= steps; i++) { await pg.mouse('mouseMoved', from.x + (dx * i) / steps, from.y + (dy * i) / steps, { buttons: 1 }); await sleep(25); }
  return { x: from.x + dx, y: from.y + dy };
}
// 押して少し動かし(あそびを超える)、縮めが落ち着くのを待ってから、その時の画面で target(stage の点)へ動かす。離さない
async function pressAim(pg, from, targetStage, steps = 8) {
  await pressMove(pg, from, 0, 8, 2);
  await settleZoom(pg);
  const g = await pg.ev(GEO);
  const to = { x: g.l + targetStage.x * g.s, y: g.t + targetStage.y * g.s };
  const at = { x: from.x, y: from.y + 8 };
  for (let i = 1; i <= steps; i++) { await pg.mouse('mouseMoved', at.x + ((to.x - at.x) * i) / steps, at.y + ((to.y - at.y) * i) / steps, { buttons: 1 }); await sleep(25); }
  return to;
}
async function settleZoom(pg) {
  let last = '', same = 0;
  for (let i = 0; i < 80 && same < 5; i++) {
    const m = await pg.ev('(() => { const f = document.querySelector(".canvas-frame").getBoundingClientRect(); return [f.left, f.top, f.width].join(":"); })()');
    if (m === last) same++; else { same = 0; last = m; }
    await sleep(50);
  }
}
async function release(pg, at) {
  await sleep(150); // 写しが最後の形で描かれるのを待つ
  const ghost = await ghostStage(pg);
  await pg.mouse('mouseReleased', at.x, at.y, { button: 'left', buttons: 0, clickCount: 1 });
  await settle(pg);
  return ghost;
}
const sameRect = (a, b, tol = 2) => !!(a && b && near(a.x, b.x, tol) && near(a.y, b.y, tol) && near(a.w, b.w, tol) && near(a.h, b.h, tol));
const rr = (r) => (r ? [round(r.x), round(r.y), round(r.w), round(r.h)] : null);

async function newPage(cdp, base, name) {
  const r = await fetch(base + '/api/templates/open', { method: 'POST', headers: { 'content-type': 'application/json', origin: base }, body: JSON.stringify({ テンプレート: 'cafe', 名前: name }) });
  const j = await r.json();
  if (!j.ok) throw new Error('テンプレートが開けない ' + JSON.stringify(j).slice(0, 160));
  const pg = await openPage(cdp, `${base}/v4/?site=${j['サイト'].id}`);
  await settle(pg);
  return pg;
}

// 1 回: 開く → (prime) → 引く → 写しと離した後を比べる
async function freeCase(cdp, base, { name, id, primed, move }) {
  const pg = await newPage(cdp, base, name);
  try {
    if (primed) await prime(pg);
    const mode = await pg.ev('typeof v4studio.setMoveMode === "function" ? (v4studio.setMoveMode("free"), v4studio.moveMode()) : null');
    const start = await pg.ev('JSON.stringify(v4studio.site.read())');
    const g0 = await pg.ev(GEO);
    const r0 = await rectOf(pg, id);
    const p0 = await parentOf(pg, id);
    const at = await move(pg, g0, r0);
    const ghost = await release(pg, at);
    const r1 = await rectOf(pg, id);
    const g1 = await pg.ev(GEO);
    const pc = await viewPc(pg, id);
    const p1 = await parentOf(pg, id);
    return { pg, start, mode, g0, g1, r0, r1, ghost, pc, p0, p1 };
  } catch (e) { await pg.close(); throw e; }
}

async function main() {
  const pub = path.join(TMP, 'pub');
  fs.cpSync(PUB, pub, { recursive: true });
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    const cdp = br.cdp;

    // T-a 縦(右の欄が閉じた所から。本物の置き場と同じ引き方: 画面で 200×縮め)
    {
      const c = await freeCase(cdp, base, { name: 'ta', id: 'e61', primed: false, move: (pg, g, r) => pressMove(pg, grabPoint(g, r), 0, 200 * g.s) });
      ok('T-a 自由モード・右の欄が閉じた所から e61 を縦に引く → 離した後の物の四角 = 写しの四角(±2)・位置が自由',
        c.mode === 'free' && sameRect(c.r1, c.ghost) && !!(c.pc && c.pc.位置 === '自由'),
        { 縮め_前後: [round(c.g0.s * 1000) / 1000, round(c.g1.s * 1000) / 1000], 前: rr(c.r0), 写し: rr(c.ghost), 後: rr(c.r1), 置く所: c.pc && c.pc.置く所, 親: [c.p0, c.p1], エラー: c.pg.errors.slice(0, 2) });
      await c.pg.close();
    }
    // T-a2 縦に 200(右の欄が開いた後)
    {
      const c = await freeCase(cdp, base, { name: 'ta2', id: 'e61', primed: true, move: (pg, g, r) => pressMove(pg, grabPoint(g, r), 0, 200 * g.s) });
      ok('T-a2 自由モード・縮めが変わらない時: e61 を縦に 200 → 上が 200±2・左 ±2・写しの四角 ±2',
        c.mode === 'free' && c.r1 && near(c.r1.y - c.r0.y, 200, 2) && near(c.r1.x, c.r0.x, 2) && sameRect(c.r1, c.ghost),
        { 縮め: round(c.g0.s * 1000) / 1000, 動いた: c.r1 ? [round(c.r1.x - c.r0.x), round(c.r1.y - c.r0.y)] : null, 写し: rr(c.ghost), 後: rr(c.r1), 親: [c.p0, c.p1], エラー: c.pg.errors.slice(0, 2) });
      await c.pg.close();
    }
    // T-d 斜め(右の欄が閉じた所から。ボタン e5)
    {
      const c = await freeCase(cdp, base, { name: 'td', id: 'e5', primed: false, move: (pg, g, r) => pressMove(pg, grabPoint(g, r), 160 * g.s, 120 * g.s) });
      // 戻す 1 回で、引く前と同じ形(合わせの直しも同じ 1 回に入っている)
      await c.pg.ev('v4studio.undo()');
      await settle(c.pg);
      const back = (await c.pg.ev('JSON.stringify(v4studio.site.read())')) === c.start;
      const more = await c.pg.ev('v4studio.canUndo()');
      ok('T-d 自由モード・右の欄が閉じた所から e5 を斜めに引く(元の箱が詰まって入る箱 e34 が上がる)→ 離した後の物の四角 = 写しの四角(±2)・戻す 1 回で差 0',
        c.mode === 'free' && sameRect(c.r1, c.ghost) && !!(c.pc && c.pc.位置 === '自由') && back && more === false,
        { 縮め_前後: [round(c.g0.s * 1000) / 1000, round(c.g1.s * 1000) / 1000], 前: rr(c.r0), 写し: rr(c.ghost), 後: rr(c.r1), 親: [c.p0, c.p1], 戻して差0: back, 戻す残り: more, エラー: c.pg.errors.slice(0, 2) });
      await c.pg.close();
    }
    // T-d2 斜め(幅いっぱいの文字 e3)。自由になると幅が中身に合わせて縮む(書き出しの CSS の決まり。この直しの外)ので、左上と高さだけ ±2 を見る
    {
      const c = await freeCase(cdp, base, { name: 'td2', id: 'e3', primed: false, move: (pg, g, r) => pressMove(pg, grabPoint(g, r), 160 * g.s, 120 * g.s) });
      ok('T-d2 自由モード・幅いっぱいの文字 e3 を斜めに引く → 左上と高さが写しと ±2(幅は中身に合わせて縮む=記録だけ)',
        c.mode === 'free' && c.r1 && c.ghost && near(c.r1.x, c.ghost.x, 2) && near(c.r1.y, c.ghost.y, 2) && near(c.r1.h, c.ghost.h, 2),
        { 縮め_前後: [round(c.g0.s * 1000) / 1000, round(c.g1.s * 1000) / 1000], 前: rr(c.r0), 写し: rr(c.ghost), 後: rr(c.r1), 親: [c.p0, c.p1], エラー: c.pg.errors.slice(0, 2) });
      await c.pg.close();
    }
    // T-b 別の箱の上で離す(右の欄が閉じた所から。縮んだ後の画面で、カードの字の箱 e19 の真ん中を狙う)
    {
      let target = null;
      const c = await freeCase(cdp, base, {
        name: 'tb', id: 'e61', primed: false,
        move: async (pg, g, r) => { target = await rectOf(pg, 'e19'); return pressAim(pg, grabPoint(g, r), { x: target.x + target.w / 2, y: target.y + target.h / 2 }); },
      });
      ok('T-b 自由モード・別の箱 e19 の上で離す → e19 の子になる・離した後の物の四角 = 写しの四角(±2)',
        c.mode === 'free' && c.p1 === 'e19' && sameRect(c.r1, c.ghost) && !!(c.pc && c.pc.位置 === '自由'),
        { 縮め_前後: [round(c.g0.s * 1000) / 1000, round(c.g1.s * 1000) / 1000], 写し: rr(c.ghost), 後: rr(c.r1), 親: [c.p0, c.p1], エラー: c.pg.errors.slice(0, 2) });
      await c.pg.close();
    }
    // T-c 並び: e8 を e9 の右側へ(縮めが変わらない時)/ T-c2 真下へ(自分の上)/ T-c3 右の欄が閉じた所から
    for (const k of ['c', 'c2', 'c3']) {
      const pg = await newPage(cdp, base, 't' + k);
      try {
        if (k !== 'c3') await prime(pg);
        const mode = await pg.ev('typeof v4studio.setMoveMode === "function" ? (v4studio.setMoveMode("flow"), v4studio.moveMode()) : null');
        const o0 = await orderOf(pg, 'e13');
        const g = await pg.ev(GEO);
        const a = await rectOf(pg, 'e8'), b = await rectOf(pg, 'e9');
        const from = grabPoint(g, a);
        let at;
        if (k === 'c') at = await pressMove(pg, from, (g.l + (b.x + b.w * 0.8) * g.s) - from.x, (g.t + (b.y + b.h / 2) * g.s) - from.y);
        else if (k === 'c2') at = await pressMove(pg, from, 0, (g.t + (b.y + b.h * 0.85) * g.s) - from.y);
        else at = await pressAim(pg, from, { x: b.x + b.w * 0.8, y: b.y + b.h / 2 });
        await release(pg, at);
        const o1 = await orderOf(pg, 'e13');
        const pc = await viewPc(pg, 'e8');
        const flowStill = !(pc && pc.位置 === '自由');
        if (k === 'c2') {
          ok('T-c2 並びモード: 横並びの帯で e8 を真下(e9 の高さの 85%)へ引くと、指は e8 自身の上 → 順番は変わらない(本物の置き場の台本の引き方。本体は正しい)',
            mode === 'flow' && o1 === o0 && flowStill, { 動かし方: mode, 順番: [o0, o1], e8: rr(a), e9: rr(b), エラー: pg.errors.slice(0, 2) });
        } else {
          ok(`T-${k} 並びモード${k === 'c3' ? '(右の欄が閉じた所から・縮んだ後の画面で狙う)' : ''}: e8 を e9 の右側へ → 順番が e9,e8,… に変わる・位置は並ぶのまま`,
            mode === 'flow' && o1.startsWith('e9,e8,') && flowStill, { 動かし方: mode, 順番: [o0, o1], 位置: pc && pc.位置, エラー: pg.errors.slice(0, 2) });
        }
      } finally { await pg.close(); }
    }
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-freedom-template-browser-result.json'), JSON.stringify(R, null, 2));
  const opt = { workDir: ROOT, maxEntries: 5000 };
  for (let i = 0; i < 4; i++) {
    try { safeCleanTmp(TMP, opt); break; } catch { if (i === 3) console.log('掃除できませんでした(あとで片づけてください): ' + TMP); else await sleep(2500); }
  }
  const items = Object.values(R.項目);
  const bad = items.filter((x) => !x.pass).length;
  console.log('\n通った ' + (items.length - bad) + ' / 全部 ' + items.length);
  process.exit(code || (bad ? 1 : 0));
}
main().then(() => finish(0), (e) => { console.log('× 台本が止まった ' + String((e && e.stack) || e).slice(0, 600)); finish(1); });
