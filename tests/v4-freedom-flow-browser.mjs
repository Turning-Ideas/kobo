// 自由のままの通し(設計書 書き戻し1 自由度 5 章の 11 の最後。単位 F4)。
// 流れ: 新しいサイト → 動かし方は「自由」のまま(切りかえない)→ カードをクリック → 地をクリックで 3 つ置く(文字・箱・ボタン)
//       → 1 つをドラッグで別の所へ → 保存 → 書き出す → 書き出した HTML を 幅 1280 と 幅 390 で開いて撮る
// 確かめ: 書き出しが出来る / 幅 1280 の 3 つの左上が、工房の窓の中の位置と 2px 以内 / 幅 390 で 3 つが重ならず縦に並び、横にはみ出さない
//         (スマホでは並びに戻る守り)/ ページのエラー 0
// 動かし方: node tests/v4-freedom-flow-browser.mjs   (ほかのブラウザの台本と同時に回さない: flock 出力/_tmp/browser.lock)
// この PC の中(127.0.0.1)だけ・空き番号(0 番)・外へは通信しない。4800・4801・4910・8765・8820・8770・8807 には触れない。
// 書き先: 出力/_tmp/v4flowfree-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-freedom-flow/(画面撮り)・出力/_tmp/v4-freedom-flow-browser-result.json
import fs from 'node:fs';
import path from 'node:path';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { ROOT, openPage, call, inPage, Q_SITE, Q_SETTLED, Q_CARD, click, rootOf } from '../試し/自由度_共通.mjs';

const TMP = path.join(ROOT, '出力', '_tmp', 'v4flowfree-' + process.pid);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-freedom-flow');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {} };
const ok = (name, pass, detail) => { R.項目[name] = Object.assign({ pass: !!pass }, detail); console.log(pass ? '○' : '×', name, JSON.stringify(detail).slice(0, 700)); };

// 窓の中の物の四角(窓の中の座標)。測りの items = [class, x, y, w, h]
const Q_RECT = (id) => { const m = window.v4studio.canvas['測り'](); const it = m && m.items.find((i) => i[0] === id); return it ? it.slice(1) : null; };
// 窓の中の点 → 画面の点
const Q_TO_SCREEN = (px, py) => { const f = document.querySelector('.canvas-frame'), fr = f.getBoundingClientRect(), s = fr.width / f.offsetWidth; return { x: fr.left + px * s, y: fr.top + py * s }; };
const Q_IDS = () => (JSON.stringify(window.v4studio.site.read()).match(/"id":"e\d+"/g) || []).map((s) => s.slice(6, -1));
const findEl = (el, id) => { if (el.id === id) return el; for (const k of el['子'] || []) { const r = findEl(k, id); if (r) return r; } return null; };

async function mouseDrag(pg, from, to, steps = 10) {
  await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y });
  await pg.S('Input.dispatchMouseEvent', { type: 'mousePressed', x: from.x, y: from.y, button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= steps; i++) {
    await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps, button: 'left', buttons: 1 });
    await sleep(25);
  }
  await pg.S('Input.dispatchMouseEvent', { type: 'mouseReleased', x: to.x, y: to.y, button: 'left', buttons: 0, clickCount: 1 });
}
async function settle(pg) {
  await pg.waitFor('!!(window.v4studio.canvas["測り"]() && window.v4studio.overlay.live())', 8000);
  await pg.waitFor(inPage(Q_SETTLED), 8000);
  await sleep(250);
}

// 書き出した HTML の中の物の四角(根の左上を 0 にした値)。字で見つける物は、見分けの字を渡す
const Q_EXPORT = () => {
  const out = {};
  const root = document.body.firstElementChild;
  const rr = root.getBoundingClientRect();
  for (const el of document.querySelectorAll('[class]')) {
    const m = /\be(\d+)\b/.exec(String(el.className));
    if (!m) continue;
    const r = el.getBoundingClientRect();
    out['e' + m[1]] = { x: r.left, y: r.top, w: r.width, h: r.height, rootX: rr.left, rootY: rr.top };
  }
  return { rects: out, scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth, bodyW: document.body.scrollWidth };
};

async function main() {
  const outDir = path.join(TMP, 'out');
  const app = await start({ port: 0, outDir, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  const made = app.store.createSite('自由のままの通し');
  const id = made.site.id;
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    // ---- 1 新しいサイトを開く(動かし方は切りかえない=はじめの「自由」のまま)----
    const pg = await openPage(br.cdp, base + '/v4/?site=' + id, 1280, 900);
    await pg.waitFor('!!(window.v4studio && window.v4studio.canvas && window.v4studio.canvas["測り"]())', 12000);
    await pg.ev('document.querySelector("[data-rail=add]").click()');
    await pg.waitFor('!!document.querySelector("[data-add=box]")', 6000);
    await settle(pg);
    const mode0 = await pg.ev('window.v4studio.moveMode()');
    ok('1 新しいサイトを開く: 動かし方は自由のまま(切りかえていない)', mode0 === 'free', { 動かし方: mode0 });

    // ---- 2 カードをクリック → 地をクリックで 3 つ置く ----
    const rootRect = await call(pg, Q_RECT, 'e1');
    const W = rootRect ? rootRect[2] : 0;
    // 置く点(窓の中の点)。根の中の、重ならない 3 か所
    const spots = [{ key: 'text', px: 120, py: 80 }, { key: 'box', px: Math.round(W * 0.45), py: 220 }, { key: 'button', px: 160, py: 420 }];
    const placed = [];
    for (const s of spots) {
      const before = await call(pg, Q_IDS);
      const c = await call(pg, Q_CARD, s.key);
      await click(pg, c.x, c.y); // カードをクリック → 置くモード
      await pg.waitFor('document.querySelectorAll(".v4-place-surface").length === 1', 3000);
      const t = await call(pg, Q_TO_SCREEN, s.px, s.py);
      await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: t.x, y: t.y });
      await sleep(120);
      await click(pg, t.x, t.y); // 地をクリック → そこに置く
      await pg.waitFor('(' + Q_IDS.toString() + ')().length > ' + before.length, 4000);
      await settle(pg);
      const now = await call(pg, Q_IDS);
      const added = now.filter((i) => !before.includes(i));
      // 置くモードは 1 回で終わる(受け面が消える)。もう一度カードを開いても、次の置きで足りる
      placed.push({ key: s.key, id: added[0], px: s.px, py: s.py, n: added.length });
      if (await pg.ev('document.querySelectorAll(".v4-place-surface").length')) await pg.S('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await pg.waitFor('document.querySelectorAll(".v4-place-surface").length === 0', 2000);
    }
    const rects2 = {};
    for (const p of placed) rects2[p.key] = p.id ? await call(pg, Q_RECT, p.id) : null;
    const site2 = await call(pg, Q_SITE);
    const kinds = placed.map((p) => { const e = p.id && findEl(rootOf(site2), p.id); return e ? e['種類'] : null; });
    await pg.shot(path.join(SHOT, '1-置いた.png'));
    const near = placed.every((p) => rects2[p.key] && Math.abs(rects2[p.key][0] - p.px) <= 2 && Math.abs(rects2[p.key][1] - p.py) <= 2);
    ok('2 カードをクリック → 地をクリックで、文字・箱・ボタンを 3 つ置く(押した点に左上が 2px 以内で入る)', placed.every((p) => p.id && p.n === 1) && kinds.join() === 'text,box,button' && near, { 置いた: placed, 種類: kinds, 四角: rects2 });

    // ---- 3 1 つをドラッグで別の所へ(ボタンを右上へ)----
    const bId = placed[2].id;
    const rb = await call(pg, Q_RECT, bId);
    const from = await call(pg, Q_TO_SCREEN, rb[0] + rb[2] / 2, rb[1] + rb[3] / 2);
    const to = await call(pg, Q_TO_SCREEN, rb[0] + rb[2] / 2 + 420, rb[1] + rb[3] / 2 - 300);
    await mouseDrag(pg, from, to);
    await settle(pg);
    const rb2 = await call(pg, Q_RECT, bId);
    const dx = rb2 ? rb2[0] - rb[0] : 0, dy = rb2 ? rb2[1] - rb[1] : 0;
    const moved = !!rb2 && Math.abs(dx - 420) <= 3 && Math.abs(dy + 300) <= 3;
    const site3 = await call(pg, Q_SITE);
    const sameTree = JSON.stringify(rootOf(site3)['子'].map((k) => k.id)) === JSON.stringify(placed.map((p) => p.id));
    await pg.shot(path.join(SHOT, '2-ドラッグ後.png'));
    ok('3 ボタンを右上へドラッグ → 手の動いた分だけ動く・順番は変わらない(自由)', moved && sameTree, { 前: rb, 後: rb2, 動いた: [dx, dy], 順番そのまま: sameTree });
    const finalRects = {};
    for (const p of placed) finalRects[p.key] = await call(pg, Q_RECT, p.id);

    // ---- 4 保存 ----
    const saved = await pg.waitFor('window.v4studio.saveState() === "saved"', 15000);
    let file = null;
    try { file = JSON.parse(fs.readFileSync(app.store.siteFile(id), 'utf8')); } catch (e) { file = null; }
    const sameDisk = !!file && JSON.stringify(file.ページ) === JSON.stringify(site3.ページ);
    ok('4 保存(保存済みの印・サーバーの中身が画面と同じ)', saved && sameDisk, { 保存済み: saved, 同じ中身: sameDisk });

    // ---- 5 書き出す ----
    await pg.ev('document.getElementById("btn-export").click()');
    const exOk = await pg.waitFor('!document.getElementById("output-result").hidden', 25000);
    const exIndex = path.join(outDir, '書き出し', id, 'index.html');
    const exists = fs.existsSync(exIndex);
    ok('5 書き出す(結果が出て index.html ができる)', exOk && exists, { 結果の欄: exOk, index: exists });
    ok('編集画面のエラー 0', pg.errors.length === 0, { エラー: pg.errors.slice(0, 4) });

    // ---- 6 書き出した HTML を 幅 1280 と 幅 390 で開く ----
    if (exists) {
      const url = 'file://' + exIndex.split(path.sep).join('/');
      const pc = await openPage(br.cdp, url, 1280, 900);
      await pc.waitFor('document.readyState === "complete"', 8000);
      await sleep(600);
      const ex1 = await call(pc, Q_EXPORT);
      await pc.shot(path.join(SHOT, '3-書き出し_幅1280.png'));
      const rootEl = ex1.rects.e1 || { rootX: 0, rootY: 0 };
      const diffs = placed.map((p) => {
        const e = ex1.rects[p.id], w = finalRects[p.key];
        // 工房の窓の中の位置 = 根の左上が窓の左上。書き出しは、根の左上からの差で比べる
        return e && w ? { 物: p.key, 書き出し: [Math.round((e.x - e.rootX) * 10) / 10, Math.round((e.y - e.rootY) * 10) / 10], 窓の中: [Math.round(w[0] * 10) / 10, Math.round(w[1] * 10) / 10], 差: [Math.abs(e.x - e.rootX - w[0]), Math.abs(e.y - e.rootY - w[1])] } : { 物: p.key, 無い: true };
      });
      ok('6a 書き出した HTML(幅 1280): 3 つの左上が、工房の窓の中の位置と 2px 以内', diffs.every((d) => d.差 && d.差[0] <= 2 && d.差[1] <= 2) && pc.errors.length === 0, { 比べ: diffs, エラー: pc.errors.slice(0, 3), 根: rootEl.rootX });
      await pc.close();

      const ph = await openPage(br.cdp, url, 390, 800);
      await ph.waitFor('document.readyState === "complete"', 8000);
      await sleep(600);
      const ex2 = await call(ph, Q_EXPORT);
      await ph.shot(path.join(SHOT, '4-書き出し_幅390.png'));
      const rs = placed.map((p) => ({ 物: p.key, r: ex2.rects[p.id] }));
      // 置いた箱は、中が空なので大きさが 0(窓の中でも 0)。大きさ 0 でも「ある」ことと、順番どおり前の物の下から始まることを見る
      const have = rs.every((x) => x.r && x.r.w >= 0 && x.r.h >= 0) && rs.filter((x) => x.r && x.r.h > 0).length >= 2;
      // 縦に並ぶ = 置いた順(木の順)に、前の物の下の端 <= 次の物の上の端(1px の丸めは許す)=重ならない
      let noOverlap = have;
      for (let i = 1; i < rs.length && have; i++) if (rs[i - 1].r.y + rs[i - 1].r.h > rs[i].r.y + 1) noOverlap = false;
      const order = rs.map((x) => x.物).join();
      const inside = have && rs.every((x) => x.r.x >= -1 && x.r.x + x.r.w <= ex2.innerW + 1);
      const noScroll = ex2.scrollW <= ex2.innerW + 1;
      ok('6b 書き出した HTML(幅 390): 3 つが重ならず縦に並び、横にはみ出さない(スマホでは並びに戻る)', have && noOverlap && inside && noScroll && ph.errors.length === 0,
        { 順: order, 四角: rs.map((x) => ({ 物: x.物, x: Math.round(x.r.x), y: Math.round(x.r.y), w: Math.round(x.r.w), h: Math.round(x.r.h) })), 画面の幅: ex2.innerW, ページの幅: ex2.scrollW, エラー: ph.errors.slice(0, 3) });
      await ph.close();
    }
    await pg.close();
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-freedom-flow-browser-result.json'), JSON.stringify(R, null, 2));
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
