// 単位 Z7: プレビューの画面を、本物の Chrome で見る(画面なし。設計書 第 4 版 書き戻し 2 の 2-4・6 章 Z7・10-6)
// 動かし方: node tests/z7-pv-panel-browser.mjs
// A. ローカル版(テンプレート cafe・画面 1280×800): 上の帯の押す所・出し方 3 つ(横に並べる・全画面・なし)・機械 3 つ(枠の幅 1280・768・390)・
//    直してから 1 秒以内に更新・更新してもスクロールと見ているページが変わらない・続けて直しても重ならない・Esc で戻る(枠の中をクリックしたあとも)・閉じている間は何も作らない。
//    白い画面(編集の窓の iframe)は、出し方を変えても読み込み直しにならない(ミスの記録 B-43)。
// B. 物 500 個より多いサイト(cafe に字を 430 個足した物): 直してから 3 秒以内に更新。
// C. ネット版の作り(ネット用に作る.mjs の出力を、置き場のまねで配る): 切りかえと更新を 1 回。
// 待ちは状態(出た回数の印 data-shown が増えるまで)。「何も起きない」を見る所だけ、決まった時間を待つ(ミスの記録 T1)。
// 外へは通信しない(127.0.0.1 だけ。ほかへ行こうとした頼みは止めて数える)。サーバーは空き番号。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 書き先は 出力/_tmp/(終わりに片づけ)だけ。Playwright か Chrome が無ければ、飛ばして終わりの番号 3。落ちがあれば 1。
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { build } from '../ネット用に作る.mjs';
import { startOkiba } from './net-okiba.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { NAMES } from '../public/v4/words.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `z7pv-${process.pid}`);
const SHOTS = path.join(ROOT, '出力', '_tmp', 'z7-pv-panel');
const BLOCKED = [8830, 4800, 4801, 4910, 8765, 8820, 8770, 8807];
const KEEP_SHOTS = process.argv.includes('--shots');

let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { chromium = null; }
if (!chromium) { console.log('飛ばしました(Playwright が見つかりません)'); process.exit(3); }

const results = [];
function ok(name, cond, detail) {
  results.push({ name, ok: !!cond });
  console.log(`${cond ? '○' : '×'} ${name}${cond ? '' : ' ── ' + JSON.stringify(detail ?? null).slice(0, 700)}`);
}
function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => (BLOCKED.includes(p) ? freePort().then(resolve, reject) : resolve(p))); });
  });
}

const outward = [];
const bridge = [];
const blockedByCsp = [];
const pvLoads = []; // /pv.html を読んだ回数(閉じている間は 0 のまま)
function watch(ctx, origins) {
  return ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (/\/pv(\.html)?(#|$)/.test(u)) pvLoads.push(u);
    if (u.startsWith('blob:') || u.startsWith('data:') || origins.some((o) => u.startsWith(o + '/'))) return route.continue();
    // ネット版の編集画面は、今までの作りで鍵の窓の小窓(/kagi/bridge.html)を読もうとする。止めて、別に数える(プレビューとは別の物)
    if (/^https:\/\/[a-z0-9.-]+\/kagi\/bridge\.html$/.test(u)) { bridge.push(u); return route.abort(); }
    outward.push(u);
    return route.abort();
  });
}
function listen(page, tag) {
  page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) blockedByCsp.push(`[${tag}] ${m.text().slice(0, 200)}`); });
  page.on('pageerror', (e) => { blockedByCsp.push(`[${tag}] ${String(e.message).slice(0, 200)}`); });
}

// ---------- 画面の中で動かす小さな道具 ----------
const EDITOR_UP = () => !!(window.v4studio && window.v4pv && window.v4studio.canvas && document.querySelector('.canvas-frame'));
const shownOf = (pg) => pg.evaluate(() => Number(document.getElementById('v4-pv').dataset.shown));
async function waitShown(pg, n, timeout = 20000) { await pg.waitForFunction((k) => Number(document.getElementById('v4-pv').dataset.shown) >= k, n, { timeout }); }
// プレビューの枠(見えている方)
async function frameOf(pg) {
  const h = await pg.evaluateHandle(() => [...document.querySelectorAll('#v4-pv iframe.v4-pv-frame')].find((f) => getComputedStyle(f).visibility !== 'hidden') || null);
  const el = h.asElement();
  return el ? el.contentFrame() : null;
}
const SETTLED = () => document.readyState === 'complete';
async function frameInfo(pg) {
  const fr = await frameOf(pg);
  if (!fr) return null;
  await fr.waitForFunction(SETTLED, null, { timeout: 15000 });
  return fr.evaluate(() => ({ w: innerWidth, h: innerHeight, y: Math.round(scrollY), text: document.body.innerText, path: location.pathname, docH: document.documentElement.scrollHeight, sb: document.documentElement.style.scrollbarWidth }));
}
// 出し方を、上の帯の押す所と品書きで選ぶ(本物のクリック)
async function pickMode(pg, mode) {
  await pg.click('#btn-pv');
  await pg.waitForSelector('#v4-pv-menu:not([hidden])', { timeout: 5000 });
  await pg.click(`#v4-pv-menu [data-pv-mode="${mode}"]`);
}
const layoutOf = (pg) => pg.evaluate(() => {
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
  const root = document.getElementById('v4-pv');
  return {
    mode: root.dataset.mode, dev: root.dataset.dev, hidden: root.hidden, scale: Number(root.dataset.scale || 0),
    root: r(root), center: r(document.querySelector('.v4-center')), area: r(root.querySelector('.v4-pv-area')), box: r(root.querySelector('.v4-pv-box')),
    size: document.getElementById('v4-pv-size').textContent, time: document.getElementById('v4-pv-time').textContent,
    frames: root.querySelectorAll('iframe').length, vw: innerWidth, vh: innerHeight,
    topInert: document.getElementById('v4-top').hasAttribute('inert'), centerInert: document.querySelector('.v4-center').hasAttribute('inert'),
    canvasLoads: window.__canvasLoads, canvasSame: document.querySelector('.canvas-frame') === window.__canvasEl, editWidth: window.v4studio.width().kind,
    pressed: [...root.querySelectorAll('[data-pv-dev]')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.pvDev),
    checked: [...document.querySelectorAll('#v4-pv-menu [aria-checked="true"]')].map((b) => b.dataset.pvMode),
  };
});
// 枠の中の、リンクでもボタンでもない字の所を、本物のマウスで押す(押したあとは、キーが枠の中へ行く)。戻り: 押した所と、的が枠にあるか
async function clickInFrame(pg) {
  const fr = await frameOf(pg);
  const at = await fr.evaluate(() => {
    for (const el of document.querySelectorAll('h1,h2,h3,p')) {
      if (el.closest('a,button,form,label')) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth) return { x: r.left + Math.min(r.width / 2, 20), y: r.top + r.height / 2 };
    }
    return null;
  });
  if (!at) return { at: null, inFrame: false };
  const box = await pg.evaluate(() => {
    const f = [...document.querySelectorAll('#v4-pv iframe.v4-pv-frame')].find((x) => getComputedStyle(x).visibility !== 'hidden');
    const b = f.getBoundingClientRect();
    return { x: b.x, y: b.y, scale: b.width / f.offsetWidth };
  });
  await pg.mouse.click(box.x + at.x * box.scale, box.y + at.y * box.scale);
  const inFrame = await pg.evaluate(() => !!document.activeElement && document.activeElement.tagName === 'IFRAME' && document.activeElement.classList.contains('v4-pv-frame'));
  return { at, inFrame };
}
// 今のページの、はじめの字の物を書きかえる(studio.change = 人が直した時と同じ道)。戻り: 直してから「出た」までの ms(画面の中の時計)
const EDIT = ({ text, pageIndex }) => new Promise((resolve) => {
  const st = window.v4studio;
  const root = document.getElementById('v4-pv');
  const before = Number(root.dataset.shown);
  const t0 = performance.now();
  let done = false;
  const finish = (v) => { if (done) return; done = true; mo.disconnect(); resolve(v); };
  const mo = new MutationObserver(() => { if (Number(root.dataset.shown) > before) finish({ ms: Math.round(performance.now() - t0), changed: true }); });
  mo.observe(root, { attributes: true, attributeFilter: ['data-shown'] });
  const walk = (n) => { if (!n || typeof n !== 'object') return null; if (n['種類'] === 'text' && n['中身'] && typeof n['中身']['字'] === 'string') return n; for (const k of n['子'] || []) { const hit = walk(k); if (hit) return hit; } return null; };
  const r = st.change((d) => { const t = walk(d['ページ'][pageIndex || 0]['中身']); if (t) t['中身']['字'] = text; });
  if (!r.ok || !r.changed) finish({ ms: -1, changed: false, r });
  setTimeout(() => finish({ ms: -1, changed: true, timeout: true }), 10000);
});

fs.mkdirSync(TMP, { recursive: true });
let app = null;
let okiba = null;
let browser = null;

try {
  app = await start({ port: 0, outDir: path.join(TMP, 'out'), backupEveryMs: 0, log: () => {} });
  const ORIGIN = `http://127.0.0.1:${app.port}`;
  const post = async (p, body) => {
    const r = await fetch(ORIGIN + p, { method: 'POST', headers: { Origin: ORIGIN, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return r.json();
  };
  const cafe = (await post('/api/templates/open', { テンプレート: 'cafe' })).サイト;
  let big = (await post('/api/templates/open', { テンプレート: 'cafe' })).サイト;
  { // 物 500 個より多いサイト: 1 ページ目と 2 ページ目に、字を 215 個ずつ足す(1 ページの上限は 300)
    for (const pi of [0, 1]) for (let i = 0; i < 215; i++) big.ページ[pi].中身.子.push({ id: `q${pi}x${i}`, 種類: 'text', 中身: { 字: `足した字 ${pi}-${i}` } });
    const s = await post(`/api/sites/${big.id}/save`, { 元の番号: big.保存の番号, サイト: big });
    const count = (n) => 1 + (n.子 || []).reduce((t, k) => t + count(k), 0);
    const total = (s.サイト || big).ページ.reduce((t, p) => t + count(p.中身) - 1, 0);
    ok(`用意: 物 500 個より多いサイトを保存できた(物 ${total} 個)`, s.ok === true && total >= 500, s);
    big = s.サイト || big;
  }

  try { browser = await chromium.launch(); } catch (e) { console.log('飛ばしました(Chrome を起動できません): ' + String(e.message).split('\n')[0]); process.exitCode = 3; throw new Error('skip'); }

  // ---------- A. ローカル版 ----------
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    await watch(ctx, [ORIGIN]);
    const pg = await ctx.newPage();
    listen(pg, 'A');
    await pg.goto(`${ORIGIN}/v4/?site=${cafe.id}`);
    await pg.waitForFunction(EDITOR_UP, null, { timeout: 20000 });
    // 白い画面の iframe に印を付ける(このあと、読み込み直しになっていない事を見る)
    await pg.evaluate(() => { const f = document.querySelector('.canvas-frame'); window.__canvasEl = f; window.__canvasLoads = 0; f.addEventListener('load', () => { window.__canvasLoads++; }); });

    const first = await pg.evaluate(() => {
      const b = document.getElementById('btn-pv');
      const prev = document.getElementById('btn-preview');
      const zone = document.getElementById('v4-top-right');
      const kids = [...zone.children];
      return { has: !!b, title: b && b.title, label: b && b.textContent, svg: b ? b.querySelectorAll('svg').length : 0, prevShown: !!prev && !prev.hidden, beforePrev: kids.indexOf(b.parentNode) >= 0 && kids.indexOf(b.parentNode) < kids.indexOf(prev), topFits: zone.getBoundingClientRect().right <= innerWidth && document.getElementById('v4-top').scrollWidth <= innerWidth };
    });
    ok('A 上の帯に「プレビュー」の押す所がある(絵記号つき・「下見」の手前)。今の「下見」も残っている。帯は画面からはみ出さない', first.has && first.title === NAMES.pv && first.label === NAMES.pv && first.svg === 1 && first.prevShown && first.beforePrev && first.topFits, first);

    // 閉じている間は、直しても何も作らない
    let lay = await layoutOf(pg);
    const idle0 = await pg.evaluate(EDIT_NOWAIT_SRC());
    await pg.waitForTimeout(700);
    const idle = await pg.evaluate(() => window.v4pv.state());
    ok('A はじめは閉じている。閉じている間に直しても、何も作らない(枠 0・/pv.html を読まない・作り直し 0 回)', lay.hidden && lay.mode === 'off' && lay.frames === 0 && idle0 === true && pvLoads.length === 0 && idle.refresher.started === 0 && idle.refresher.asked === 0 && !idle.refresher.waiting, { lay, idle, pvLoads });

    // 品書き: 3 つ・今の出し方に印
    await pg.click('#btn-pv');
    const menu = await pg.evaluate(() => ({ open: !document.getElementById('v4-pv-menu').hidden, items: [...document.querySelectorAll('#v4-pv-menu [data-pv-mode]')].map((b) => [b.dataset.pvMode, b.textContent, b.getAttribute('aria-checked')]), expanded: document.getElementById('btn-pv').getAttribute('aria-expanded') }));
    ok('A 押すと、出し方の品書きが出る(横に並べる・全画面・なし。今は「なし」に印)', menu.open && menu.expanded === 'true' && JSON.stringify(menu.items) === JSON.stringify([['side', NAMES.pvSide, 'false'], ['full', NAMES.pvFull, 'false'], ['off', NAMES.pvOff, 'true']]), menu);
    await pg.keyboard.press('Escape');
    ok('A 品書きは Esc で閉じる', await pg.evaluate(() => document.getElementById('v4-pv-menu').hidden && document.getElementById('v4-pv').hidden));

    // 横に並べる
    await pickMode(pg, 'side');
    await waitShown(pg, 1);
    lay = await layoutOf(pg);
    let info = await frameInfo(pg);
    ok('A 横に並べる: 真ん中の窓の右にプレビューが並ぶ(重ならない・画面の中)。枠は 1 つ。白い画面は読み込み直しにならない',
      lay.mode === 'side' && !lay.hidden && lay.root.x >= lay.center.x + lay.center.w - 1 && lay.root.w >= 300 && lay.root.x + lay.root.w <= lay.vw + 1 && lay.center.w >= 300 && lay.frames === 1 && lay.canvasLoads === 0 && lay.canvasSame && lay.checked.join() === 'side', lay);
    ok('A 横に並べる・PC: 枠の中の幅は 1280(入らないので縮めて、割合を出す)。高さは出せる場所いっぱい。更新の時刻が出る',
      !!info && info.w === 1280 && lay.scale < 1 && lay.size === `1280・${Math.round(lay.scale * 100)}%` && lay.box.w <= lay.area.w - 32 + 1 && Math.abs(lay.box.h - (lay.area.h - 32)) <= 2 && /\d\d:\d\d:\d\d$/.test(lay.time) && info.path === '/pv.html', { lay, info });
    if (KEEP_SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await pg.screenshot({ path: path.join(SHOTS, '1-side-pc.png') }); }

    // 機械の切りかえ(編集の幅とは別)
    const devs = {};
    for (const [dev, w, h] of [['tablet', 768, 1024], ['phone', 390, 844], ['pc', 1280, 0]]) {
      await pg.click(`#v4-pv [data-pv-dev="${dev}"]`);
      await pg.waitForFunction((d) => document.getElementById('v4-pv').dataset.dev === d, dev);
      const l = await layoutOf(pg);
      await (await frameOf(pg)).waitForFunction((want) => document.documentElement.style.scrollbarWidth === want, dev === 'pc' ? '' : 'none', { timeout: 5000 }).catch(() => {});
      const i = await frameInfo(pg);
      devs[dev] = { l, i };
      ok(`A 機械 ${dev}: 枠の中の幅は ${w}${h ? `・高さは ${h}` : ''}。押した所に印・編集の幅は PC のまま・枠は作り直さない。スクロールバーの幅は ${dev === 'pc' ? '今のまま(PC は何も入れない)' : '取らない'}`,
        !!i && i.sb === (dev === 'pc' ? '' : 'none') && i.w === w && (!h || i.h === h) && l.pressed.join() === dev && l.editWidth === 'pc' && l.size === `${w}・${Math.round(l.scale * 100)}%` && l.box.w === Math.round(w * l.scale) && l.box.w <= l.area.w - 32 + 1 && l.box.h <= l.area.h - 32 + 1 && (await shownOf(pg)) === 1, { l, i });
      if (KEEP_SHOTS && dev === 'phone') await pg.screenshot({ path: path.join(SHOTS, '2-side-phone.png') });
    }
    await pg.evaluate(() => window.v4studio.setWidth('phone'));
    lay = await layoutOf(pg);
    ok('A 編集の幅をスマホにしても、プレビューの機械は PC のまま(別に持つ)', lay.editWidth === 'phone' && lay.dev === 'pc' && (await frameInfo(pg)).w === 1280, lay);
    await pg.evaluate(() => window.v4studio.setWidth('pc'));

    // 直してから 1 秒以内に更新
    const e1 = await pg.evaluate(EDIT, { text: 'なおした字その一' });
    info = await frameInfo(pg);
    ok(`A テンプレート cafe: 字を直してから 1 秒以内に、プレビューの字が変わる(${e1.ms}ms。0.3 秒は待ってから作る)`, e1.changed && e1.ms >= 300 && e1.ms < 1000 && !!info && info.text.includes('なおした字その一'), { e1, text: info && info.text.slice(0, 80) });

    // 更新しても、スクロールの場所が変わらない
    await pg.click('#v4-pv [data-pv-dev="phone"]');
    let fr = await frameOf(pg);
    await fr.evaluate(() => scrollTo({ left: 0, top: 420, behavior: 'instant' }));
    await pg.waitForFunction(() => window.v4pv.state().scroll.y === 420, null, { timeout: 5000 }).catch(() => {});
    const e2 = await pg.evaluate(EDIT, { text: 'なおした字その二' });
    info = await frameInfo(pg);
    ok('A 更新しても、スクロールの場所が変わらない(スマホの枠・420 のまま)。字は新しい', e2.changed && e2.ms > 0 && !!info && info.y === 420 && info.docH > 844 + 420 && info.text.includes('なおした字その二'), { e2, info: info && { y: info.y, docH: info.docH } });

    // 更新しても、見ているページが変わらない(プレビューの中のリンクで 2 ページ目へ → 編集は 1 ページ目のまま直す)
    fr = await frameOf(pg);
    const n0 = await shownOf(pg);
    const href = await fr.evaluate(() => { const a = [...document.querySelectorAll('a[href]')].find((x) => /^[a-z0-9-]+\.html/.test(x.getAttribute('href')) && !x.getAttribute('href').startsWith('index.html')); if (a) a.click(); return a ? a.getAttribute('href').split('#')[0] : null; });
    await waitShown(pg, n0 + 1);
    const e3 = await pg.evaluate(EDIT, { text: 'なおした字その三' });
    const st3 = await pg.evaluate(() => ({ page: window.v4pv.state().page, edit: window.v4studio.page(), first: window.v4studio.site.read()['ページ'][0].id }));
    ok(`A 更新しても、見ているページが変わらない(プレビューは ${href}・編集は 1 ページ目のまま)`, !!href && e3.changed && e3.ms > 0 && st3.page === href && st3.edit === st3.first, { href, e3, st3 });
    // 編集の側でページを変えると、プレビューもそのページになる
    const n1 = await shownOf(pg);
    await pg.evaluate(() => { const s = window.v4studio; s.selectPage(s.site.read()['ページ'][2].id); });
    await waitShown(pg, n1 + 1);
    const st4 = await pg.evaluate(() => ({ page: window.v4pv.state().page, want: `${window.v4studio.site.read()['ページ'][2]['ファイル名']}.html` }));
    ok('A 編集の側でページを変えると、プレビューもそのページになる', st4.page === st4.want, st4);
    await pg.evaluate(() => { const s = window.v4studio; s.selectPage(s.site.read()['ページ'][0].id); });
    await waitShown(pg, n1 + 2);

    // 続けて直す: 重ならない(作り直しは、直した回数よりずっと少ない・枠は 1 つ・最後の字が出る)
    const before = await pg.evaluate(() => window.v4pv.state());
    await pg.evaluate(async () => {
      const walk = (n) => { if (n['種類'] === 'text' && n['中身'] && typeof n['中身']['字'] === 'string') return n; for (const k of n['子'] || []) { const hit = walk(k); if (hit) return hit; } return null; };
      for (let i = 0; i < 12; i++) { window.v4studio.change((d) => { walk(d['ページ'][0]['中身'])['中身']['字'] = `つづけて ${i}`; }); await new Promise((r) => setTimeout(r, 60)); }
    });
    await pg.waitForFunction(() => { const s = window.v4pv.state(); return !s.refresher.waiting && !s.refresher.running && s.frame && !s.frame.waiting; }, null, { timeout: 10000 });
    const after = await pg.evaluate(() => window.v4pv.state());
    info = await frameInfo(pg);
    lay = await layoutOf(pg);
    ok('A 続けて 12 回直しても、作り直しは 1〜2 回・枠は 1 つ・最後の字が出る(更新が重ならない)', after.refresher.asked - before.refresher.asked === 12 && after.refresher.started - before.refresher.started >= 1 && after.refresher.started - before.refresher.started <= 2 && lay.frames === 1 && !!info && info.text.includes('つづけて 11'), { d: [after.refresher, before.refresher], frames: lay.frames });

    // 全画面
    const selId = await pg.evaluate(() => { const s = window.v4studio; const id = s.site.read()['ページ'][0]['中身']['子'][0].id; s.select(id); return id; });
    const shownBeforeFull = await shownOf(pg);
    await pickMode(pg, 'full');
    await pg.waitForFunction(() => document.getElementById('v4-pv').dataset.mode === 'full');
    lay = await layoutOf(pg);
    info = await frameInfo(pg);
    const hit = await pg.evaluate(() => { const t = document.elementFromPoint(20, 20); return !!t && !!t.closest('#v4-pv'); });
    ok('A 全画面: プレビューが画面いっぱい(編集の画面は下に隠れて、さわれない)。枠は作り直さない・白い画面も読み込み直しにならない',
      lay.mode === 'full' && lay.root.x === 0 && lay.root.y === 0 && lay.root.w === lay.vw && lay.root.h === lay.vh && hit && lay.topInert && lay.centerInert && lay.frames === 1 && (await shownOf(pg)) === shownBeforeFull && lay.canvasLoads === 0 && lay.canvasSame && lay.checked.join() === 'full', lay);
    ok('A 全画面・スマホ: 画面 1280×800 では高さ 844 が入らないので、縮めて割合を出す(枠の中は 390×844 のまま)', !!info && info.w === 390 && info.h === 844 && lay.scale < 1 && lay.size === `390・${Math.round(lay.scale * 100)}%`, { lay, info });
    await pg.setViewportSize({ width: 1500, height: 1000 });
    await pg.waitForFunction(() => document.getElementById('v4-pv').dataset.scale === '1', null, { timeout: 5000 }).catch(() => {});
    lay = await layoutOf(pg);
    ok('A 全画面・スマホ: 画面 1500×1000 なら等倍(「390・100%」・箱は 390×844)', lay.scale === 1 && lay.size === '390・100%' && lay.box.w === 390 && lay.box.h === 844, lay);
    if (KEEP_SHOTS) await pg.screenshot({ path: path.join(SHOTS, '3-full-phone.png') });
    await pg.click('#v4-pv [data-pv-dev="pc"]');
    lay = await layoutOf(pg);
    info = await frameInfo(pg);
    ok('A 全画面・PC: 画面 1500×1000 なら等倍(「1280・100%」)。高さは出せる場所いっぱい', lay.scale === 1 && lay.size === '1280・100%' && !!info && info.w === 1280 && Math.abs(info.h - (lay.area.h - 32)) <= 1, { lay, info });
    if (KEEP_SHOTS) await pg.screenshot({ path: path.join(SHOTS, '4-full-pc.png') });
    await pg.setViewportSize({ width: 1280, height: 800 });
    // 全画面の間は、隠れた編集の画面の近道が動かない(Delete で、選んでいる物が消えない)
    await pg.keyboard.press('Delete');
    const kept = await pg.evaluate((id) => JSON.stringify(window.v4studio.site.read()).includes(`"id":"${id}"`), selId);
    ok('A 全画面の間は、隠れた編集の画面の近道が動かない(Delete を押しても、選んでいる物は消えない)', kept === true);
    await pg.keyboard.press('Escape');
    lay = await layoutOf(pg);
    ok('A 全画面は Esc で戻る(前の出し方=横に並べる)。編集の画面は、またさわれる。枠はそのまま', lay.mode === 'side' && !lay.topInert && !lay.centerInert && lay.frames === 1 && lay.root.x >= lay.center.x + lay.center.w - 1 && lay.canvasLoads === 0, lay);
    // 〔対照〕全画面でなければ、Delete は効く(上の「消えない」が、近道そのものが無いせいではない事)
    await pg.evaluate((id) => { window.v4studio.select(null); window.v4studio.select(id); document.body.focus(); }, selId);
    await pg.keyboard.press('Delete');
    const gone = await pg.evaluate((id) => !JSON.stringify(window.v4studio.site.read()).includes(`"id":"${id}"`), selId);
    ok('A 〔対照〕全画面でない時は、Delete で選んでいる物が消える', gone === true);
    await pg.evaluate(() => window.v4studio.undo());

    // 全画面で、枠の中をクリックしたあとも Esc で戻る(キーは枠の中へ行く。枠の係が Esc だけを知らせる)
    await pickMode(pg, 'full');
    await pg.waitForFunction(() => document.getElementById('v4-pv').dataset.mode === 'full');
    await pg.waitForFunction(() => { const s = window.v4pv.state(); return !s.refresher.waiting && !s.refresher.running && s.frame && !s.frame.waiting; }, null, { timeout: 10000 }); // 上の「戻す」の作り直しが終わるまで待つ
    const shownBeforeEsc = await shownOf(pg);
    const c1 = await clickInFrame(pg);
    await pg.keyboard.press('a');
    await pg.keyboard.press('Delete');
    await pg.waitForTimeout(200);
    const stay = await layoutOf(pg);
    ok('A 全画面で枠の中をクリックすると、的は枠の中へ行く。Esc のほかのキーでは戻らない', !!c1.at && c1.inFrame && stay.mode === 'full' && (await shownOf(pg)) === shownBeforeEsc, { c1, mode: stay.mode });
    await pg.keyboard.press('Escape');
    await pg.waitForFunction(() => document.getElementById('v4-pv').dataset.mode !== 'full', null, { timeout: 5000 }).catch(() => {});
    lay = await layoutOf(pg);
    const focusBack = await pg.evaluate(() => document.activeElement && document.activeElement.id);
    ok('A 全画面で枠の中をクリックしたあとも、Esc で戻る(前の出し方=横に並べる)。編集の画面は、またさわれる。的は「プレビュー」の押す所へ戻る', lay.mode === 'side' && !lay.topInert && !lay.centerInert && lay.frames === 1 && focusBack === 'btn-pv', { lay, focusBack });
    // 横に並べている時は、枠の中で Esc を押しても何も起きない(閉じない)
    const c2 = await clickInFrame(pg);
    await pg.keyboard.press('Escape');
    await pg.waitForTimeout(200);
    lay = await layoutOf(pg);
    ok('A 横に並べている時は、枠の中で Esc を押しても閉じない(出し方はそのまま)', c2.inFrame && lay.mode === 'side' && lay.frames === 1, { c2, mode: lay.mode });

    // なし → 閉じている間は作らない → 開き直すと、同じページ・同じスクロールへ戻る
    fr = await frameOf(pg);
    await pg.click('#v4-pv [data-pv-dev="phone"]');
    await fr.evaluate(() => scrollTo({ left: 0, top: 300, behavior: 'instant' }));
    await pg.waitForFunction(() => window.v4pv.state().scroll.y === 300, null, { timeout: 5000 }).catch(() => {});
    await pickMode(pg, 'off');
    lay = await layoutOf(pg);
    const loads0 = pvLoads.length;
    const st0 = await pg.evaluate(() => window.v4pv.state());
    await pg.evaluate(EDIT_NOWAIT_SRC());
    await pg.waitForTimeout(700);
    const st1 = await pg.evaluate(() => window.v4pv.state());
    ok('A なし: プレビューが消える(枠 0)。閉じている間に直しても、何も作らない', lay.hidden && lay.mode === 'off' && lay.frames === 0 && lay.checked.join() === 'off' && pvLoads.length === loads0 && st1.refresher.started === st0.refresher.started && st1.refresher.asked === st0.refresher.asked && !st1.refresher.waiting, { lay, st0: st0.refresher, st1: st1.refresher });
    // なしから全画面 → Esc で「なし」へ戻る
    const n2 = await shownOf(pg);
    await pickMode(pg, 'full');
    await waitShown(pg, n2 + 1);
    info = await frameInfo(pg);
    ok('A 開き直すと、閉じている間の直しが入っていて、スクロールの場所も前のまま(300)。機械もスマホのまま枠へ伝わる(スクロールバーが幅を取らない)', !!info && info.text.includes('とじている間') && info.y === 300 && info.sb === 'none', info && { y: info.y, sb: info.sb, t: info.text.slice(0, 60) });
    await pg.click('#btn-pv-close');
    lay = await layoutOf(pg);
    ok('A 全画面の「閉じる」を押すと、前の出し方(なし)へ戻る', lay.mode === 'off' && lay.hidden && lay.frames === 0 && !lay.topInert, lay);
    await ctx.close();
  }

  // ---------- B. 物 500 個より多いサイト ----------
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    await watch(ctx, [ORIGIN]);
    const pg = await ctx.newPage();
    listen(pg, 'B');
    await pg.goto(`${ORIGIN}/v4/?site=${big.id}`);
    await pg.waitForFunction(EDITOR_UP, null, { timeout: 30000 });
    await pickMode(pg, 'side');
    await waitShown(pg, 1, 30000);
    const times = [];
    let last = null;
    for (let i = 0; i < 3; i++) { last = await pg.evaluate(EDIT, { text: `大きいサイトの字 ${i}` }); times.push(last.ms); }
    const info = await frameInfo(pg);
    ok(`B 物 500 個より多いサイト: 直してから 3 秒以内に更新(3 回: ${times.join('・')}ms)`, times.every((t) => t > 0 && t < 3000) && !!info && info.text.includes('大きいサイトの字 2') && info.text.includes('足した字 0-214'), { times, last });
    await ctx.close();
  }

  // ---------- C. ネット版の作り ----------
  {
    const port = await freePort();
    const NET = `http://127.0.0.1:${port}`;
    const made = build({ origin: NET, outBase: path.join(TMP, 'net') });
    okiba = await startOkiba(made.中身, { port });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    await watch(ctx, [NET]);
    const pg = await ctx.newPage();
    listen(pg, 'C');
    await pg.goto(`${NET}/v4/`);
    const made2 = await pg.evaluate(async () => { const k = await import('/shared/kuchi.mjs'); const r = await k.openTemplate('cafe'); return { mode: k.MODE, id: r && r.ok && r.body && r.body['サイト'] ? r.body['サイト'].id : null }; });
    await pg.goto(`${NET}/v4/?site=${made2.id}`);
    await pg.waitForFunction(EDITOR_UP, null, { timeout: 30000 });
    const top = await pg.evaluate(() => ({ pv: !!document.getElementById('btn-pv') && !document.getElementById('btn-pv').hidden, prevHidden: document.getElementById('btn-preview').hidden }));
    ok('C ネット版の作り: 上の帯に「プレビュー」の押す所が出る(「下見」は、今までどおりネット版には出ない)', made2.mode === 'net' && !!made2.id && top.pv && top.prevHidden, { made2, top });
    await pickMode(pg, 'side');
    await waitShown(pg, 1, 30000);
    let lay = await layoutOf(pg);
    let info = await frameInfo(pg);
    ok('C ネット版の作り: 横に並べると、真ん中の窓の右にプレビューが出る(枠の中の幅 1280)', lay.mode === 'side' && lay.root.x >= lay.center.x + lay.center.w - 1 && lay.frames === 1 && !!info && info.w === 1280 && info.text.length > 20, { lay, info: info && info.w });
    await pg.click('#v4-pv [data-pv-dev="phone"]');
    info = await frameInfo(pg);
    ok('C ネット版の作り: 機械をスマホにすると、枠の中は 390×844', !!info && info.w === 390 && info.h === 844, info && [info.w, info.h]);
    const e = await pg.evaluate(EDIT, { text: 'ネット版でなおした字' });
    info = await frameInfo(pg);
    ok(`C ネット版の作り: 字を直してから 1 秒以内に、プレビューの字が変わる(${e.ms}ms)`, e.changed && e.ms >= 300 && e.ms < 1000 && !!info && info.text.includes('ネット版でなおした字'), { e });
    await pickMode(pg, 'full');
    await pg.waitForFunction(() => document.getElementById('v4-pv').dataset.mode === 'full');
    lay = await layoutOf(pg);
    await pg.keyboard.press('Escape');
    const lay2 = await layoutOf(pg);
    ok('C ネット版の作り: 全画面にして、Esc で戻る', lay.root.w === lay.vw && lay.root.h === lay.vh && lay2.mode === 'side', { lay, lay2 });
    await pickMode(pg, 'full');
    await pg.waitForFunction(() => document.getElementById('v4-pv').dataset.mode === 'full');
    const cn = await clickInFrame(pg);
    await pg.keyboard.press('Escape');
    await pg.waitForFunction(() => document.getElementById('v4-pv').dataset.mode !== 'full', null, { timeout: 5000 }).catch(() => {});
    const lay3 = await layoutOf(pg);
    ok('C ネット版の作り: 全画面で枠の中をクリックしたあとも、Esc で戻る', cn.inFrame && lay3.mode === 'side', { cn, mode: lay3.mode });
    await pickMode(pg, 'off');
    lay = await layoutOf(pg);
    ok('C ネット版の作り: 「なし」で閉じる(枠 0)', lay.hidden && lay.frames === 0, lay);
    await ctx.close();
  }

  ok('止められた物(札)・画面のエラーが 0 件', blockedByCsp.length === 0, blockedByCsp.slice(0, 5));
  ok(`外へ行こうとした頼みが 0 件(ネット版の鍵の窓の小窓 ${bridge.length} 件は、今までの作り。止めて、別に数えた)`, outward.length === 0, outward.slice(0, 5));
} catch (e) {
  if (String(e && e.message) !== 'skip') { ok('台本が最後まで動いた', false, String(e && e.stack).slice(0, 800)); }
} finally {
  if (browser) await browser.close().catch(() => {});
  if (okiba) await okiba.close().catch(() => {});
  if (app) await app.stop().catch(() => {});
  try { safeCleanTmp(TMP, { workDir: ROOT }); } catch { /* 片づけは、できる時だけ */ }
}
const pass = results.filter((r) => r.ok).length;
console.log(`通った ${pass} / 全部 ${results.length}`);
if (process.exitCode !== 3) process.exitCode = pass === results.length && results.length > 0 ? 0 : 1;

// 閉じている間の直し(出たの知らせを待たない)。画面の中で動かす関数を返す
function EDIT_NOWAIT_SRC() {
  return () => {
    const walk = (n) => { if (n['種類'] === 'text' && n['中身'] && typeof n['中身']['字'] === 'string') return n; for (const k of n['子'] || []) { const hit = walk(k); if (hit) return hit; } return null; };
    const r = window.v4studio.change((d) => { walk(d['ページ'][0]['中身'])['中身']['字'] = `とじている間 ${Date.now()}`; });
    return r.ok && r.changed;
  };
}
