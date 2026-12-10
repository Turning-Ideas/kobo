// 本物の置き場(https://no-ko-do.pages.dev/)で、編集画面の自由度(F1〜F3)が動くかを確かめる台本。確かめるだけ(直さない)。
// 動かし方: node 試し/本物の置き場_自由度.mjs
// つなぐ先は no-ko-do.pages.dev だけ。ブラウザは試験用の空のプロフィール(出力/_tmp/honmono-jiyuu/profile)。サーバーは立てない。
// 書き先: 出力/_tmp/honmono-jiyuu/(絵と result.json)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BROWSERS, sleep, launch, closeBrowser } from './cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '出力', '_tmp', 'honmono-jiyuu');
fs.mkdirSync(OUT, { recursive: true });
const URL0 = 'https://no-ko-do.pages.dev/';
const R = { when: new Date().toISOString(), 項目: {} };
const ok = (n, p, d) => { R.項目[n] = { pass: !!p, ...d }; console.log(p ? '○' : '×', n, JSON.stringify(d).slice(0, 600)); };
const errors = [];

async function main() {
  const br = await launch(BROWSERS[0], path.join(OUT, 'profile-' + Date.now()));
  R.ブラウザ = br.version;
  const cdp = br.cdp;
  try {
    const t = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const a = await cdp.send('Target.attachToTarget', { targetId: t.targetId, flatten: true });
    const sid = a.sessionId;
    const S = (m, p) => cdp.send(m, p, sid);
    cdp.handlers.push((m) => {
      if (m.sessionId !== sid) return;
      const p = m.params || {};
      if (m.method === 'Runtime.exceptionThrown') errors.push('例外 ' + ((p.exceptionDetails.exception || {}).description || p.exceptionDetails.text || '').slice(0, 160));
      else if (m.method === 'Runtime.consoleAPICalled' && p.type === 'error') errors.push('console.error ' + (p.args || []).map((x) => x.value || x.description || '').join(' ').slice(0, 160));
      else if (m.method === 'Log.entryAdded' && p.entry.level === 'error' && !(p.entry.text || '').startsWith('Failed to load resource')) errors.push('ログ ' + (p.entry.text || '').slice(0, 160));
    });
    for (const d of ['Page', 'Runtime', 'Log']) await S(d + '.enable');
    await S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await S('Emulation.setFocusEmulationEnabled', { enabled: true });
    const ev = async (expr) => {
      const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + ((r.exceptionDetails.exception || {}).description || '').slice(0, 120));
      return r.result.value;
    };
    const waitFor = async (expr, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await ev(expr)) return true; } catch { /* まだ */ } await sleep(100); } return false; };
    const shot = async (n) => { const r = await S('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(r.data, 'base64')); };
    const mouse = (type, x, y, o = {}) => S('Input.dispatchMouseEvent', { type, x, y, button: o.button || 'none', buttons: o.buttons || 0, clickCount: o.cc || 0, modifiers: o.mods || 0 });
    const click = async (x, y) => { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, { button: 'left', buttons: 1, cc: 1 }); await mouse('mouseReleased', x, y, { button: 'left', buttons: 0, cc: 1 }); };
    const drag = async (x, y, dx, dy) => {
      await mouse('mouseMoved', x, y);
      await mouse('mousePressed', x, y, { button: 'left', buttons: 1, cc: 1 });
      for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', x + dx * i / 8, y + dy * i / 8, { buttons: 1 }); await sleep(25); }
      await mouse('mouseReleased', x + dx, y + dy, { button: 'left', buttons: 0, cc: 1 });
    };
    const centerOf = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({block:'nearest'}); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const ctrlZ = async () => {
      await S('Input.dispatchKeyEvent', { type: 'rawKeyDown', modifiers: 2, key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90 });
      await S('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: 2, key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90 });
    };
    // 窓の測り(物の四角・窓の中の座標)
    const SCALE = '(() => { const f = document.querySelector(".canvas-frame"); const r = f.getBoundingClientRect(); return { l: r.left, t: r.top, s: r.width / f.offsetWidth }; })()';
    const rectOf = (id) => ev(`(() => { const m = v4studio.canvas["測り"](); const c = /^e[0-9]+$/.test(${JSON.stringify(id)}) ? ${JSON.stringify(id)} : "e-" + ${JSON.stringify(id)}; const it = m && m.items.find((i) => i[0] === c); return it ? it.slice(1) : null; })()`);
    const ids = () => ev('(JSON.stringify(v4studio.site.read()).match(/"id":"e\\d+"/g) || []).map((s) => s.slice(6, -1))');
    const siteOf = () => ev('JSON.parse(JSON.stringify(v4studio.site.read()))');
    const pcOf = async (id) => ev(`(() => { const f = (n) => n.id === ${JSON.stringify(id)} ? n : (n.子 || []).map(f).find(Boolean); const e = f(v4studio.site.read().ページ[0].中身); return e && e.見た目 ? e.見た目.pc || null : null; })()`);
    const settle = async () => {
      let last = '', same = 0;
      for (let i = 0; i < 100 && same < 4; i++) {
        const m = await ev('(() => { const m = v4studio.canvas["測り"](); const f = document.querySelector(".canvas-frame").getBoundingClientRect(); return m ? [m.rev, m.seq, f.left, f.top, f.width, f.height].join(":") : ""; })()').catch(() => '');
        if (m === last && m !== '') same++; else { same = 0; last = m; }
        await sleep(60);
      }
    };
    const top = () => ev('document.getElementById("v4-stage").scrollTop');
    const textIds = () => ev('(() => { const o = []; const w = (n) => { if (n.種類 === "text") o.push(n.id); (n.子 || []).forEach(w); }; w(v4studio.site.read().ページ[0].中身); return o; })()');

    // ---- 0 開く・テンプレートを選ぶ ----
    await S('Page.navigate', { url: URL0 });
    const start = await waitFor('document.querySelectorAll("#v4-start [data-card]").length >= 1', 20000);
    if (!start) { ok('0 はじめの画面が出た', false, { 道: await ev('location.href'), 本文: await ev('document.body.innerText.slice(0,200)') }); throw new Error('はじめの画面が出ない'); }
    const card = (await ev('!!document.querySelector("#v4-start [data-card=cafe]")')) ? '#v4-start [data-card="cafe"]' : '#v4-start [data-card]';
    const cardName = await ev(`document.querySelector(${JSON.stringify(card)}).dataset.card`);
    await shot('0-はじめの画面');
    const cc = await centerOf(card);
    await click(cc.x, cc.y);
    const up = await waitFor('!!(window.v4studio && window.v4studio.canvas && window.v4studio.canvas["測り"]())', 25000);
    await waitFor('/^\\/v4\\/\\?site=/.test(location.pathname + location.search) && v4studio.canvas["測り"]().items.length > 0', 20000);
    await settle();
    const where =await ev('location.pathname + location.search');
    const meas = up ? await ev('!!v4studio.canvas["測り"]() && v4studio.canvas["測り"]().items.length') : 0;
    await shot('0-編集画面');
    ok('0 テンプレートを選んで編集画面に入った(v4studio と窓の測りがある)', up && /^\/v4\//.test(where) && meas > 0, { テンプレート: cardName, 道: where, 測りの物数: meas });
    if (!up) throw new Error('編集画面に入れない');

    // ---- 1 切りかえ ----
    const hasMove = await ev('typeof v4studio.moveMode === "function"');
    const mode0 = hasMove ? await ev('v4studio.moveMode()') : null;
    const pressed = await ev('[...document.querySelectorAll("[data-move]")].map((b) => b.dataset.move + "=" + b.getAttribute("aria-pressed") + (b.getAttribute("aria-disabled") ? "(無効)" : ""))');
    ok('1 上の帯に「自由/並び」があり、はじめが「自由」', hasMove && mode0 === 'free' && pressed.length === 2 && pressed.includes('free=true') && pressed.includes('flow=false'), { moveMode: mode0, 印: pressed });

    // ---- 2 縦 200・横 150 ----
    const texts = await textIds();
    // 見えていて、並びの中の文字(自由でない)で、画面の中にある物を選ぶ
    let pick = null;
    const sc0 = await ev(SCALE);
    for (const id of texts) {
      const r = await rectOf(id);
      const pc = await pcOf(id);
      if (!r || (pc && pc['位置'] === '自由')) continue;
      const cy = sc0.t + (r[1] + r[3] / 2) * sc0.s;
      if (r[2] > 20 && r[3] > 8 && cy > 150 && cy < 450) { pick = id; break; }
    }
    if (!pick) pick = texts[0];
    await ev('v4studio.select(null)');
    const r0 = await rectOf(pick);
    const sc = await ev(SCALE);
    const px = sc.l + (r0[0] + Math.min(r0[2] / 2, 60)) * sc.s, py = sc.t + (r0[1] + r0[3] / 2) * sc.s;
    await shot('2-引く前');
    await drag(px, py, 0, 200 * sc.s);
    await settle();
    const r1 = await rectOf(pick);
    const pc1 = await pcOf(pick);
    await shot('2-縦に引いた後');
    const dy = r1[1] - r0[1], dx1 = r1[0] - r0[0];
    const sc1 = await ev(SCALE);
    const px2 = sc1.l + (r1[0] + Math.min(r1[2] / 2, 60)) * sc1.s, py2 = sc1.t + (r1[1] + r1[3] / 2) * sc1.s;
    await drag(px2, py2, 150 * sc1.s, 0);
    await settle();
    const r2 = await rectOf(pick);
    const pc2 = await pcOf(pick);
    await shot('2-横に引いた後');
    const dx2 = r2[0] - r1[0], dy2 = r2[1] - r1[1];
    await ctrlZ(); await settle();
    const r3 = await rectOf(pick);
    const afterUndo1 = { 横の戻し_左の差: Math.round((r3[0] - r1[0]) * 10) / 10, 上の差: Math.round((r3[1] - r1[1]) * 10) / 10 };
    await ctrlZ(); await settle();
    const r4 = await rectOf(pick);
    const pc4 = await pcOf(pick);
    const afterUndo2 = { 縦の戻し_元との差: [Math.round((r4[0] - r0[0]) * 10) / 10, Math.round((r4[1] - r0[1]) * 10) / 10], 位置: pc4 && pc4['位置'] };
    ok('2 縦に 200 引く→位置が自由・上が約 200 動く', pc1 && pc1['位置'] === '自由' && Math.abs(dy - 200) <= 4 && Math.abs(dx1) <= 4, { 物: pick, 縮め: Math.round(sc.s * 1000) / 1000, 引いた画面px: 200 * sc.s, 動いた上: Math.round(dy * 10) / 10, 前の四角: r0.map(Math.round), 後の四角: r1.map(Math.round), 位置の値: pc1, 左のずれ: Math.round(dx1 * 10) / 10, 位置: pc1 && pc1['位置'] });
    ok('2 横に 150 引く→左が約 150 動く', pc2 && Math.abs(dx2 - 150) <= 4 && Math.abs(dy2) <= 4, { 動いた左: Math.round(dx2 * 10) / 10, 上のずれ: Math.round(dy2 * 10) / 10 });
    ok('2 戻す(Ctrl+Z)で 1 回ずつ戻る', Math.abs(afterUndo1['横の戻し_左の差']) <= 4 && Math.abs(afterUndo1['上の差']) <= 4 && Math.abs(afterUndo2.縦の戻し_元との差[0]) <= 4 && Math.abs(afterUndo2.縦の戻し_元との差[1]) <= 4, { ...afterUndo1, ...afterUndo2 });

    // ---- 3 足す(クリック→置くモード→クリック) ----
    await ev('v4studio.select(null)');
    await ev('document.querySelector("[data-rail=add]").click()');
    await waitFor('!!document.querySelector("[data-add=text]")', 8000);
    await settle();
    await sleep(300);
    const place = async (label, prepScrollFrac) => {
      if (prepScrollFrac != null) { await ev(`(() => { const s = document.getElementById("v4-stage"); s.scrollTop = Math.round((s.scrollHeight - s.clientHeight) * ${prepScrollFrac}); })()`); await sleep(400); }
      const before = await ids();
      const top0 = await top();
      const c = await centerOf('[data-add="text"]');
      await click(c.x, c.y);
      const inMode = await waitFor('document.querySelectorAll(".v4-place-surface").length === 1', 4000);
      await sleep(200);
      const afterCard = await ids();
      const toast = await ev('(() => { const t = document.getElementById("v4-toast"); return t && !t.hidden ? t.textContent : ""; })()');
      // 見えている所(地)の上から 60%
      const pt = await ev('(() => { const r = document.getElementById("v4-stage").getBoundingClientRect(); const f = document.querySelector(".canvas-frame").getBoundingClientRect(); const s = f.width / document.querySelector(".canvas-frame").offsetWidth; const x = f.left + f.width * 0.6, y = r.top + r.height * 0.6; return { x, y, px: (x - f.left) / s, py: (y - f.top) / s }; })()');
      await mouse('mouseMoved', pt.x, pt.y);
      await sleep(250);
      await shot(label + '-置くモード');
      await click(pt.x, pt.y);
      await waitFor(`(JSON.stringify(v4studio.site.read()).match(/"id":"e\\d+"/g) || []).length >= ${before.length + 1}`, 5000);
      await sleep(250);
      await settle();
      const now = await ids();
      const added = now.filter((i) => !before.includes(i));
      const top1 = await top();
      const r = added[0] ? await rectOf(added[0]) : null;
      const pc = added[0] ? await pcOf(added[0]) : null;
      await shot(label + '-置いた後');
      return { 足す前: before.length, カード後: afterCard.length, 置くモード: inMode, 知らせ: toast.slice(0, 50), 点: [Math.round(pt.px), Math.round(pt.py)], 入った点: r ? [Math.round(r[0]), Math.round(r[1])] : null, 差: r ? [Math.round(Math.abs(r[0] - pt.px) * 10) / 10, Math.round(Math.abs(r[1] - pt.py) * 10) / 10] : null, 位置: pc && pc['位置'], 足した数: added.length, 置いた後: now.length, スクロール: [top0, top1], 上端から: r ? Math.round(r[1]) : null };
    };
    const p1 = await place('3', 0);
    ok('3 カードのクリックでは足されず置くモード→クリックした点に 1 個入る・ページの一番上に入らない・スクロール不変',
      p1.カード後 === p1.足す前 && p1.置くモード && p1.知らせ.length > 0 && p1.足した数 === 1 && p1.差 && p1.差[0] <= 6 && p1.差[1] <= 6 && p1.上端から > 100 && Math.abs(p1.スクロール[0] - p1.スクロール[1]) <= 1, p1);

    // ---- 4 スクロールした後にもう 1 回 ----
    const maxScroll = await ev('(() => { const s = document.getElementById("v4-stage"); return s.scrollHeight - s.clientHeight; })()');
    const p2 = await place('4', 0.7);
    ok('4 下へスクロールした後も、クリックした点の近くに入り、スクロールが 0 に戻らない', p2.足した数 === 1 && p2.差 && p2.差[0] <= 6 && p2.差[1] <= 6 && p2.スクロール[0] > 0 && Math.abs(p2.スクロール[0] - p2.スクロール[1]) <= 1, { 動かせる量: maxScroll, ...p2 });

    // ---- 5 並びに切りかえ ----
    await ev('document.getElementById("v4-stage").scrollTop = 0');
    await sleep(300);
    await ev('v4studio.select(null)');
    const mc = await centerOf('[data-move="flow"]');
    await click(mc.x, mc.y);
    await sleep(300);
    const mode5 = await ev('v4studio.moveMode()');
    const pr5 = await ev('[...document.querySelectorAll("[data-move]")].map((b) => b.dataset.move + "=" + b.getAttribute("aria-pressed"))');
    // 並びの中の文字(自由でない)を 2 つ選び、1 つ目を 2 つ目の下へ引く
    const tx = await textIds();
    const cand = [];
    const scF = await ev(SCALE);
    for (const id of tx) {
      const pc = await pcOf(id);
      const r = await rectOf(id);
      if (!r || (pc && pc['位置'] === '自由')) continue;
      const cy = scF.t + (r[1] + r[3] / 2) * scF.s;
      if (cy > 120 && cy < 800 && r[2] > 20) cand.push({ id, r, cy });
    }
    const parentIdOf = (id) => ev(`(function find(n, par) { if (n.id === ${JSON.stringify(id)}) return par; for (const k of n.子 || []) { const x = find(k, n.id); if (x) return x; } return null; })(v4studio.site.read().ページ[0].中身, null)`);
    for (const c of cand) c.par = await parentIdOf(c.id);
    cand.sort((a, b) => a.r[1] - b.r[1]);
    const grp = {};
    for (const c of cand) (grp[c.par] = grp[c.par] || []).push(c);
    const best = Object.values(grp).sort((a, b) => b.length - a.length)[0] || [];
    cand.length = 0; cand.push(...best);
    let r5 = { 候補数: cand.length };
    if (cand.length >= 2) {
      const A = cand[0], B = cand[1];
      const orderOf = () => ev(`(() => { const f = (n) => n.id === ${JSON.stringify(A.id)} ? n : (n.子 || []).map(f).find(Boolean); const p = (function find(n, par) { if (n.id === ${JSON.stringify(A.id)}) return par; for (const k of n.子 || []) { const x = find(k, n); if (x) return x; } return null; })(v4studio.site.read().ページ[0].中身, null); return p ? p.子.map((c) => c.id).join(",") : ""; })()`);
      const o0 = await orderOf();
      const ax = scF.l + (A.r[0] + Math.min(A.r[2] / 2, 60)) * scF.s, ay = A.cy;
      const by = scF.t + (B.r[1] + B.r[3] * 0.85) * scF.s;
      await shot('5-引く前');
      await drag(ax, ay, 0, by - ay);
      await settle();
      const o1 = await orderOf();
      const pcA = await pcOf(A.id);
      await shot('5-引いた後');
      r5 = { 引いた物: A.id, 下に置いた物: B.id, 順番前: o0, 順番後: o1, 位置: pcA && pcA['位置'], 動かし方: mode5, 印: pr5 };
      ok('5 並びに切りかえ→引くと順番だけ変わり、位置は「並ぶ」のまま', mode5 === 'flow' && o0 !== o1 && !(pcA && pcA['位置'] === '自由'), r5);
    } else {
      ok('5 並びに切りかえ→引くと順番だけ変わる', false, { 理由: '並びの文字が 2 つ見つからない', 動かし方: mode5, 印: pr5, ...r5 });
    }

    // ---- 6 エラー ----
    const banner = await ev('(() => { const e = document.querySelector(".v4-fail-text"); return e && e.textContent && e.offsetParent ? e.textContent.trim().slice(0, 80) : ""; })()');
    const alerts = await ev('[...document.querySelectorAll("[role=alert]")].map((e) => e.className + "|" + (e.offsetParent ? "見える" : "隠れ") + "|" + e.textContent.trim().slice(0, 40))');
    ok('6 画面の赤い知らせ・コンソールのエラーがない', errors.length === 0 && !banner, { エラー: errors.slice(0, 5), 赤い知らせ: banner, role_alert: alerts });
  } finally {
    await closeBrowser(br);
  }
}
main().then(() => fin(0), (e) => { console.log('× 台本が止まった ' + String((e && e.message) || e).slice(0, 300)); R.止まった = String((e && e.message) || e); fin(1); });
function fin(code) {
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(R, null, 2));
  const items = Object.values(R.項目);
  console.log('通った ' + items.filter((x) => x.pass).length + ' / 全部 ' + items.length);
  process.exit(code);
}
