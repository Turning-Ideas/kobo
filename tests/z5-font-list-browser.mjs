// 単位 Z5: 字の形の一覧を、本物の Chrome で見る(画面なし。設計書 第 4 版 書き戻し 2 の 2-3・6 章 Z5・10-6)
// 動かし方: node tests/z5-font-list-browser.mjs   (画面撮りを残す時は --shots。出力/_tmp/z5-font-list/ に置く)
// A. ローカル版(テンプレート cafe・画面 1280×800)
//    一覧を開く前は字のファイルを読まない / 開くと名簿の全部と今までの 4 つが出る / 読んだ字のファイルは見本の枚だけ・合計 1MB 以内 /
//    見本の行が、その字(持ちこみの字)で描かれている / 分類で絞る / 名前でさがす / 0 件は「見つかりません」 /
//    選ぶと窓の字が 1 秒以内に変わる / 一覧は開いたまま / プレビューが自動で更新される / 戻す 1 回で元に戻る /
//    「サイト全体と同じ」で元に戻る / 今までの字(PC の字)も選べる / ページのいちばん外の箱で、サイト全体の字を変えられる・戻せる。
// B. ネット版の作り(ネット用に作る.mjs の出力を、置き場のまねで配る): 開く・見本・選ぶ・窓の字が変わる。
// 待ちは状態(見本が読めた印・字が読めた・出た回数の印)。決まった時間だけには頼らない(ミスの記録 T1)。
// 外へは通信しない(127.0.0.1 だけ。ほかへ行こうとした頼みは止めて数える)。サーバーは空き番号。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 書き先は 出力/_tmp/(終わりに片づけ。画面撮りは残す)だけ。Playwright か Chrome が無ければ、飛ばして終わりの番号 3。落ちがあれば 1。
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { build } from '../ネット用に作る.mjs';
import { startOkiba } from './net-okiba.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { NAMES, NOTICES } from '../public/v4/words.mjs';
import { FONT_LIST, OLD_FONT_NAMES } from '../public/shared/model.mjs';
import { SAMPLE_FILES, SAMPLE_EN, SAMPLE_TAIL } from '../public/v4/font-samples.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `z5fl-${process.pid}`);
const SHOTS = path.join(ROOT, '出力', '_tmp', 'z5-font-list');
const BLOCKED = [8830, 4800, 4801, 4910, 8765, 8820, 8770, 8807];
const KEEP_SHOTS = process.argv.includes('--shots');
const MB = 1024 * 1024;
const SAMPLE_WANT = Object.entries(SAMPLE_FILES).flatMap(([id, list]) => list.map(([file]) => `/fonts/${id}/${file}`)).sort();

let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { chromium = null; }
if (!chromium) { console.log('飛ばしました(Playwright が見つかりません)'); process.exit(3); }

const results = [];
function ok(name, cond, detail) {
  results.push({ name, ok: !!cond });
  console.log(`${cond ? '○' : '×'} ${name}${cond ? '' : ' ── ' + JSON.stringify(detail ?? null).slice(0, 900)}`);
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
function watch(ctx, origins) {
  return ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith('blob:') || u.startsWith('data:') || origins.some((o) => u.startsWith(o + '/'))) return route.continue();
    if (/^https:\/\/[a-z0-9.-]+\/kagi\/bridge\.html$/.test(u)) { bridge.push(u); return route.abort(); } // ネット版の鍵の窓の小窓(今までの作り。別に数える)
    outward.push(u);
    return route.abort();
  });
}
function listen(page, tag) {
  page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) blockedByCsp.push(`[${tag}] ${m.text().slice(0, 200)}`); });
  page.on('pageerror', (e) => { blockedByCsp.push(`[${tag}] ${String(e.message).slice(0, 200)}`); });
}
// 画面が読んだ字のファイル(/fonts/ の下)を、道と大きさで控える
function watchFonts(page) {
  const got = [];
  page.on('response', async (res) => {
    let p = '';
    try { p = new URL(res.url()).pathname; } catch { return; }
    if (!p.startsWith('/fonts/')) return;
    const rec = { path: decodeURIComponent(p), status: res.status(), bytes: -1 };
    got.push(rec);
    try { rec.bytes = (await res.body()).length; } catch { rec.bytes = -1; }
  });
  return got;
}
const settledBytes = async (page, got) => { for (let i = 0; i < 200 && got.some((g) => g.bytes < 0); i++) await page.evaluate(() => new Promise((r) => requestAnimationFrame(r))); };

// ---------- 画面の中で動かす小さな道具 ----------
const EDITOR_UP = () => !!(window.v4studio && window.v4pv && window.v4studio.canvas && document.querySelector('.canvas-frame'));
const cls = (id) => (/^e\d+$/.test(id) ? `.${id}` : `.e-${id}`);
async function canvasFrameOf(page) {
  await page.waitForFunction(() => [...document.querySelectorAll('iframe')].some((f) => /canvas(\.html)?(#|$)/.test(String(f.getAttribute('src') || ''))), null, { timeout: 20000 });
  for (let i = 0; i < 100; i++) {
    const fr = page.frames().find((f) => /\/canvas(\.html)?(#|$)/.test(f.url()));
    if (fr) return fr;
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
  }
  return null;
}
async function pvFrameOf(pg) {
  const h = await pg.evaluateHandle(() => [...document.querySelectorAll('#v4-pv iframe.v4-pv-frame')].find((f) => getComputedStyle(f).visibility !== 'hidden') || null);
  const el = h.asElement();
  return el ? el.contentFrame() : null;
}
// はじめのページの、字の入った物(字の形を持たない物)と、いちばん外の箱
const PICK = () => {
  const s = window.v4studio.site.read();
  const page = s['ページ'].find((p) => p.id === window.v4studio.page()) || s['ページ'][0];
  const has = (n) => { const lk = n['見た目']; return !!lk && ['pc', 'tablet', 'phone'].some((w) => lk[w] && Object.hasOwn(lk[w], '字の形')); };
  const texts = [];
  const walk = (n) => { if (n['種類'] === 'text' && n['中身'] && typeof n['中身']['字'] === 'string' && n['中身']['字'].trim().length >= 2 && !has(n)) texts.push(n); for (const k of n['子'] || []) walk(k); };
  walk(page['中身']);
  const ja = texts.find((t) => /[぀-ヿ一-鿿]/.test(t['中身']['字'])) || texts[0];
  return { root: page['中身'].id, text: ja ? ja.id : null, 字: ja ? ja['中身']['字'] : '', siteFace: Object.hasOwn(s, '字の形') };
};
const VALUE = (id) => {
  const s = window.v4studio.site.read();
  let hit = null;
  const walk = (n) => { if (n.id === id) hit = n; for (const k of n['子'] || []) walk(k); };
  for (const p of s['ページ']) walk(p['中身']);
  const lk = hit && hit['見た目'] && hit['見た目'].pc;
  return { face: lk && Object.hasOwn(lk, '字の形') ? lk['字の形'] : null, site: Object.hasOwn(s, '字の形') ? s['字の形'] : null };
};
const LIST = (scope) => {
  const box = document.querySelector(`[data-face="${scope}"]`);
  if (!box) return null;
  const body = box.querySelector('[data-role="face-body"]');
  const rows = [...box.querySelectorAll('[data-role="face-row"]')];
  const none = box.querySelector('[data-role="face-none"]');
  const pane = box.closest('.v4-surface') || box.closest('.v4-right') || document.body;
  return {
    open: !body.hidden, expanded: box.querySelector('[data-role="face-open"]').getAttribute('aria-expanded'),
    cur: box.querySelector('.pp-face-cur').textContent,
    rows: rows.map((b) => ({ kind: b.dataset.kind, value: b.dataset.value, sample: b.querySelector('.pp-face-sample').textContent, name: b.querySelector('.pp-face-name').textContent, fam: getComputedStyle(b.querySelector('.pp-face-sample')).fontFamily, h: Math.round(b.getBoundingClientRect().height), px: parseFloat(getComputedStyle(b.querySelector('.pp-face-name')).fontSize) })),
    pressed: rows.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.value),
    cats: [...box.querySelectorAll('[data-cat]')].map((b) => [b.dataset.cat, b.textContent, b.getAttribute('aria-pressed')]),
    none: none.hidden ? null : none.textContent, noneShown: !none.hidden && none.getBoundingClientRect().height > 0,
    samples: box.dataset.samples || '', bytes: Number(box.dataset.sampleBytes || -1), files: Number(box.dataset.sampleFiles || -1), failed: Number(box.dataset.sampleFailed || -1),
    overflow: pane.scrollWidth - pane.clientWidth, q: box.querySelector('[data-role="face-q"]').value,
  };
};
const openList = async (pg, scope) => {
  await pg.click(`[data-face="${scope}"] [data-role="face-open"]`);
  await pg.waitForFunction((s) => { const b = document.querySelector(`[data-face="${s}"]`); return b && !b.querySelector('[data-role="face-body"]').hidden && b.dataset.samples === 'done'; }, scope, { timeout: 20000 });
};
const clickRow = (pg, scope, value) => pg.click(`[data-face="${scope}"] [data-role="face-row"][data-value="${value}"]`);
// 窓・枠の中: その物が、その字の名前で、字が読めているか
const DRAWN = ({ sel, family }) => {
  const el = document.querySelector(sel);
  if (!el) return false;
  const fam = getComputedStyle(el).fontFamily.replace(/["']/g, '');
  return fam.startsWith(family) && [...document.fonts].some((f) => f.family.replace(/["']/g, '') === family && f.status === 'loaded');
};
const FAM = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).fontFamily.replace(/["']/g, '') : null; };
// ブラウザに聞く: 親の画面のその物を、どの字のファイルで描いたか
async function drawnWith(ctx, page, sel) {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
  const q = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
  if (!q.nodeId) return null;
  const r = await cdp.send('CSS.getPlatformFontsForNode', { nodeId: q.nodeId });
  await cdp.detach().catch(() => {});
  return r.fonts || [];
}
const shot = async (pg, name) => { if (!KEEP_SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await pg.screenshot({ path: path.join(SHOTS, name) }); };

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

  try { browser = await chromium.launch(); } catch (e) { console.log('飛ばしました(Chrome を起動できません): ' + String(e.message).split('\n')[0]); process.exitCode = 3; throw new Error('skip'); }

  // ---------- A. ローカル版 ----------
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    await watch(ctx, [ORIGIN]);
    const pg = await ctx.newPage();
    listen(pg, 'A');
    const got = watchFonts(pg);
    await pg.goto(`${ORIGIN}/v4/?site=${cafe.id}`);
    await pg.waitForFunction(EDITOR_UP, null, { timeout: 20000 });
    const cv = await canvasFrameOf(pg);
    const pick = await pg.evaluate(PICK);
    const sel = cls(pick.text || '');
    ok('用意: テンプレート cafe に、字の形を持たない日本語の字の物がある。サイト全体の字の形は決まっていない', !!pick.text && !!pick.root && pick.siteFace === false && !!cv, pick);

    await pg.evaluate((id) => window.v4studio.select(id), pick.text);
    await pg.waitForSelector('[data-face="el"] [data-role="face-open"]', { timeout: 10000 });
    let li = await pg.evaluate(LIST, 'el');
    ok('A 字の物を選ぶと、「字の形」の欄は、押すと開く所になる(はじめは閉じている・今の値は「サイト全体と同じ」・select は無い)',
      li && li.open === false && li.expanded === 'false' && li.cur === NOTICES.fnSame && await pg.evaluate(() => document.querySelectorAll('[data-field="字の形"] select').length) === 0, li);
    ok('A 一覧を開く前は、字のファイルを 1 つも読まない', got.length === 0, got.map((g) => g.path));
    await shot(pg, '1-closed.png');

    // 開く
    await openList(pg, 'el');
    await settledBytes(pg, got);
    li = await pg.evaluate(LIST, 'el');
    const fontRows = li.rows.filter((r) => r.kind === 'font');
    const pcRows = li.rows.filter((r) => r.kind === 'pc');
    ok('A 開くと、名簿の全部(7 つ)と、今までの 4 つ(PC の字)が出る。いちばん上は「サイト全体と同じ」',
      li.open && li.expanded === 'true' && li.rows.length === 12 && li.rows[0].kind === 'same' && li.rows[0].sample === NOTICES.fnSame && li.rows[0].name === NAMES.fnStd
      && JSON.stringify(fontRows.map((r) => [r.value, r.name])) === JSON.stringify(FONT_LIST.map((f) => [f.id, f.名前]))
      && JSON.stringify(pcRows.map((r) => r.value)) === JSON.stringify([...OLD_FONT_NAMES]) && pcRows.every((r) => r.name === NAMES.fnPc)
      && JSON.stringify(li.pressed) === JSON.stringify(['']), li.rows.map((r) => [r.kind, r.value, r.name]));
    ok('A 行は、見本の文と字の名前。見本は、その字の名前(見本の字)で書いてある。行の高さは 44px 以上・名前の字は 14px 以上',
      fontRows.every((r) => r.fam.replace(/["']/g, '').startsWith(`v4s-${r.value}`) && r.sample === (FONT_LIST.find((f) => f.id === r.value).分類 === '欧文' ? SAMPLE_EN : `${NAMES.fnSample}${SAMPLE_TAIL}`))
      && li.rows.every((r) => r.h >= 44 && r.px >= 14), li.rows.map((r) => [r.value, r.fam.slice(0, 28), r.sample, r.h, r.px]));
    const total = got.reduce((t, g) => t + Math.max(0, g.bytes), 0);
    ok(`A 一覧を開いた時に読んだ字のファイルは、見本の枚だけ(${got.length} 枚・合計 ${total} バイト)。合計 1MB 以内。face.json は読まない。読めなかった枚 0`,
      JSON.stringify(got.map((g) => g.path).sort()) === JSON.stringify(SAMPLE_WANT) && got.every((g) => g.status === 200 && g.bytes > 0) && total > 0 && total <= MB
      && li.bytes === total && li.files === SAMPLE_WANT.length && li.failed === 0, { n: got.length, total, li: [li.bytes, li.files, li.failed], extra: got.map((g) => g.path).filter((p) => !SAMPLE_WANT.includes(p)) });
    const loaded = await pg.evaluate(() => [...document.fonts].filter((f) => /^v4s-/.test(f.family.replace(/["']/g, '')) && f.status === 'loaded').length);
    const d1 = await drawnWith(ctx, pg, '[data-face="el"] [data-role="face-row"][data-value="zen-maru-gothic"] .pp-face-sample');
    const d2 = await drawnWith(ctx, pg, '[data-face="el"] [data-role="face-row"][data-value="montserrat"] .pp-face-sample');
    const d3 = await drawnWith(ctx, pg, '[data-face="el"] [data-role="face-row"][data-value="dela-gothic-one"] .pp-face-sample');
    // ブラウザの答えの名前は、字のファイルの中の名前(見本の名前 v4s-… ではない)
    // ブラウザが答える名前は、字のファイルの中の名前。可変の字は、はじめの太さの名前が付く事がある(Montserrat は「Montserrat Thin」)
    const nameIs = (f, id) => { const nm = FONT_LIST.find((x) => x.id === id).名前; return f.familyName === nm || String(f.familyName).startsWith(`${nm} `); };
    const custom = (fonts, id, n) => (fonts || []).filter((f) => f.isCustomFont === true && nameIs(f, id)).reduce((t, f) => t + f.glyphCount, 0) >= n;
    ok('A 見本の行は、その字(工房に入れた字のファイル)で描かれている(日本語 2 つ・欧文 1 つを、ブラウザに聞いて見る。見本の字が全部、持ちこみの字)',
      loaded === SAMPLE_WANT.length && custom(d1, 'zen-maru-gothic', [...`${NAMES.fnSample}${SAMPLE_TAIL}`].length) && custom(d2, 'montserrat', SAMPLE_EN.length) && custom(d3, 'dela-gothic-one', [...`${NAMES.fnSample}${SAMPLE_TAIL}`].length) && (d1 || []).every((f) => f.isCustomFont), { loaded, d1, d2, d3 });
    ok('A 右の欄は、横にはみ出さない', li.overflow <= 0, li.overflow);
    await shot(pg, '2-open.png');

    // 分類で絞る
    ok('A 分類の押す所は 7 つ(すべて・ゴシック・明朝・丸ゴシック・手書き・見出し・欧文)。はじめは「すべて」', li.cats.length === 7 && li.cats[0][1] === NAMES.fnAll && li.cats[0][2] === 'true' && li.cats.slice(1).every((c) => c[0] === c[1] && c[2] === 'false'), li.cats);
    await pg.click('[data-face="el"] [data-cat="明朝"]');
    li = await pg.evaluate(LIST, 'el');
    ok('A 分類で絞れる: 「明朝」は、Zen Old Mincho と、今までの「明朝」の 2 つ(「サイト全体と同じ」の行は出ない)', JSON.stringify(li.rows.map((r) => r.value)) === JSON.stringify(['zen-old-mincho', '明朝']) && li.none === null, li.rows.map((r) => r.value));
    await pg.click('[data-face="el"] [data-cat="欧文"]');
    li = await pg.evaluate(LIST, 'el');
    ok('A 分類で絞れる: 「欧文」は 2 つ', JSON.stringify(li.rows.map((r) => r.value)) === JSON.stringify(['inter', 'montserrat']), li.rows.map((r) => r.value));
    await shot(pg, '3-cat.png');
    await pg.click('[data-face="el"] [data-cat=""]');

    // 名前でさがす
    await pg.fill('[data-face="el"] [data-role="face-q"]', 'maru');
    li = await pg.evaluate(LIST, 'el');
    ok('A 名前の一部で探せる: 「maru」で Zen Maru Gothic だけ', JSON.stringify(li.rows.map((r) => r.value)) === JSON.stringify(['zen-maru-gothic']), li.rows.map((r) => r.value));
    await pg.fill('[data-face="el"] [data-role="face-q"]', 'ZEN');
    li = await pg.evaluate(LIST, 'el');
    ok('A 名前の一部で探せる: 大文字の「ZEN」で 3 つ', li.rows.length === 3 && li.rows.every((r) => r.value.startsWith('zen-')), li.rows.map((r) => r.value));
    await pg.fill('[data-face="el"] [data-role="face-q"]', 'qqqq');
    li = await pg.evaluate(LIST, 'el');
    ok('A 0 件の時は「見つかりません」と出る(行は 0)', li.rows.length === 0 && li.none === NOTICES.fnNone && li.noneShown, li);
    await shot(pg, '4-none.png');
    await pg.fill('[data-face="el"] [data-role="face-q"]', '');
    li = await pg.evaluate(LIST, 'el');
    ok('A さがす字を消すと、全部に戻る', li.rows.length === 12 && li.none === null, li.rows.length);

    // プレビューを出しておく(横に並べる)
    await pg.click('#btn-pv');
    await pg.waitForSelector('#v4-pv-menu:not([hidden])', { timeout: 5000 });
    await pg.click('#v4-pv-menu [data-pv-mode="side"]');
    await pg.waitForFunction(() => Number(document.getElementById('v4-pv').dataset.shown) >= 1, null, { timeout: 20000 });
    const shown0 = await pg.evaluate(() => Number(document.getElementById('v4-pv').dataset.shown));
    li = await pg.evaluate(LIST, 'el');
    ok('A プレビューを横に並べても、一覧は開いたまま', li && li.open && li.rows.length === 12, li && li.open);

    // 選ぶ → 窓の字が 1 秒以内に変わる
    const fam0 = await cv.evaluate(FAM, sel);
    const nGot = got.length;
    const t0 = Date.now();
    await clickRow(pg, 'el', 'zen-maru-gothic');
    let changed = true;
    try { await cv.waitForFunction(DRAWN, { sel, family: 'Zen Maru Gothic' }, { timeout: 5000, polling: 'raf' }); } catch { changed = false; }
    const ms = Date.now() - t0;
    const v1 = await pg.evaluate(VALUE, pick.text);
    ok(`A 選ぶと、窓の字が 1 秒以内に変わる(${ms}ms。字の名前が Zen Maru Gothic になり、字のファイルも読めている)`, changed && ms < 1000 && v1.face === 'zen-maru-gothic' && !String(fam0).startsWith('Zen Maru Gothic'), { ms, changed, v1, fam0, after: await cv.evaluate(FAM, sel) });
    li = await pg.evaluate(LIST, 'el');
    ok('A 選んでも、一覧は開いたまま(選んだ行に印・押す所に字の名前)', li.open && li.rows.length === 12 && JSON.stringify(li.pressed) === JSON.stringify(['zen-maru-gothic']) && li.cur === 'Zen Maru Gothic', li.pressed);
    // プレビューが自動で更新される
    let pvOk = true;
    try { await pg.waitForFunction((n) => Number(document.getElementById('v4-pv').dataset.shown) > n, shown0, { timeout: 10000 }); } catch { pvOk = false; }
    const pvf = await pvFrameOf(pg);
    let pvDrawn = false;
    if (pvf) { try { await pvf.waitForFunction(DRAWN, { sel, family: 'Zen Maru Gothic' }, { timeout: 10000 }); pvDrawn = true; } catch { pvDrawn = false; } }
    ok('A プレビューを出している時は、選ぶと自動で更新される(枠の中の同じ物が、選んだ字になる)', pvOk && pvDrawn, { pvOk, pvDrawn, fam: pvf ? await pvf.evaluate(FAM, sel) : null });
    await settledBytes(pg, got);
    ok('A 選んだあとに読む字のファイルは、その字の物だけ(ほかの字は読まない)', got.slice(nGot).length > 0 && got.slice(nGot).every((g) => g.path.startsWith('/fonts/zen-maru-gothic/')), got.slice(nGot).map((g) => g.path));
    await shot(pg, '5-picked.png');

    // 続けて別の字
    await clickRow(pg, 'el', 'montserrat');
    let ch2 = true;
    try { await cv.waitForFunction((a) => { const el = document.querySelector(a.sel); return !!el && getComputedStyle(el).fontFamily.replace(/["']/g, '').startsWith(a.family); }, { sel, family: 'Montserrat' }, { timeout: 5000 }); } catch { ch2 = false; }
    li = await pg.evaluate(LIST, 'el');
    ok('A 続けて別の字(Montserrat)を選べる(開いたまま・印が移る)', ch2 && li.open && JSON.stringify(li.pressed) === JSON.stringify(['montserrat']), li.pressed);

    // 戻す 1 回で元に戻る(本物のキー)
    await pg.keyboard.press('Control+z');
    await pg.waitForFunction((id) => { const s = window.v4studio.site.read(); let hit = null; const walk = (n) => { if (n.id === id) hit = n; for (const k of n['子'] || []) walk(k); }; for (const p of s['ページ']) walk(p['中身']); return hit['見た目'].pc['字の形'] === 'zen-maru-gothic'; }, pick.text, { timeout: 5000 }).catch(() => {});
    const v2 = await pg.evaluate(VALUE, pick.text);
    li = await pg.evaluate(LIST, 'el');
    ok('A 戻す 1 回で、1 つ前の字に戻る(一覧は開いたまま・印も戻る)', v2.face === 'zen-maru-gothic' && li && li.open && JSON.stringify(li.pressed) === JSON.stringify(['zen-maru-gothic']), { v2, li: li && [li.open, li.pressed] });
    await pg.keyboard.press('Control+z');
    await pg.waitForFunction((id) => { const s = window.v4studio.site.read(); let hit = null; const walk = (n) => { if (n.id === id) hit = n; for (const k of n['子'] || []) walk(k); }; for (const p of s['ページ']) walk(p['中身']); const lk = hit['見た目'] && hit['見た目'].pc; return !lk || !Object.hasOwn(lk, '字の形'); }, pick.text, { timeout: 5000 }).catch(() => {});
    const v3 = await pg.evaluate(VALUE, pick.text);
    let back = true;
    try { await cv.waitForFunction((a) => { const el = document.querySelector(a.sel); return !!el && getComputedStyle(el).fontFamily.replace(/["']/g, '') === a.fam; }, { sel, fam: fam0 }, { timeout: 5000 }); } catch { back = false; }
    li = await pg.evaluate(LIST, 'el');
    ok('A もう 1 回戻すと、字の形が無い元の形に戻る(窓の字も元の字)', v3.face === null && back && li && li.open && JSON.stringify(li.pressed) === JSON.stringify(['']), { v3, back, fam: await cv.evaluate(FAM, sel), fam0 });

    // 「サイト全体と同じ」で元に戻る・今までの字も選べる
    await clickRow(pg, 'el', '明朝');
    const v4 = await pg.evaluate(VALUE, pick.text);
    let ch4 = true;
    try { await cv.waitForFunction((a) => { const el = document.querySelector(a.sel); return !!el && /Mincho/.test(getComputedStyle(el).fontFamily); }, { sel }, { timeout: 5000 }); } catch { ch4 = false; }
    ok('A 今までの字(PC の字「明朝」)も選べる', v4.face === '明朝' && ch4, { v4, ch4 });
    await clickRow(pg, 'el', '');
    const v5 = await pg.evaluate(VALUE, pick.text);
    let back5 = true;
    try { await cv.waitForFunction((a) => { const el = document.querySelector(a.sel); return !!el && getComputedStyle(el).fontFamily.replace(/["']/g, '') === a.fam; }, { sel, fam: fam0 }, { timeout: 5000 }); } catch { back5 = false; }
    li = await pg.evaluate(LIST, 'el');
    ok('A 「サイト全体と同じ」で元に戻る(字の形が消える・窓の字も元の字・一覧は開いたまま)', v5.face === null && back5 && li.open && li.cur === NOTICES.fnSame && JSON.stringify(li.pressed) === JSON.stringify(['']), { v5, back5 });

    // サイト全体の字の形(ページのいちばん外の箱)
    await pg.evaluate((id) => window.v4studio.select(id), pick.root);
    await pg.waitForSelector('[data-face="site"] [data-role="face-open"]', { timeout: 10000 });
    const head = await pg.evaluate(() => { const g = document.querySelector('[data-group="siteface"]'); return { title: g.querySelector('summary').textContent, open: g.open }; });
    let ls = await pg.evaluate(LIST, 'site');
    ok('A ページのいちばん外の箱を選ぶと、「サイト全体の字の形」の欄が出る(今の値は「標準」)', head.title.includes(NOTICES.fnSite) && head.open && ls && ls.cur === NAMES.fnStd && ls.open === false, { head, ls });
    await settledBytes(pg, got);
    const nGot2 = got.length;
    await openList(pg, 'site');
    ls = await pg.evaluate(LIST, 'site');
    ok('A サイト全体の一覧も、同じ 12 行(いちばん上は「標準」)。見本の字は読み直さない', ls.rows.length === 12 && ls.rows[0].sample === NAMES.fnStd && got.length === nGot2 && ls.samples === 'done' && ls.failed === 0, { n: ls.rows.length, nGot2, now: got.length });
    const shown1 = await pg.evaluate(() => Number(document.getElementById('v4-pv').dataset.shown));
    const t1 = Date.now();
    await clickRow(pg, 'site', 'zen-old-mincho');
    let chS = true;
    try { await cv.waitForFunction(DRAWN, { sel, family: 'Zen Old Mincho' }, { timeout: 5000, polling: 'raf' }); } catch { chS = false; }
    const msS = Date.now() - t1;
    const v6 = await pg.evaluate(VALUE, pick.text);
    ls = await pg.evaluate(LIST, 'site');
    ok(`A サイト全体の字を選ぶと、自分の字の形を持たない物の字が、1 秒以内に変わる(${msS}ms)。一覧は開いたまま`, chS && msS < 1000 && v6.site === 'zen-old-mincho' && v6.face === null && ls.open && JSON.stringify(ls.pressed) === JSON.stringify(['zen-old-mincho']), { msS, chS, v6, fam: await cv.evaluate(FAM, sel) });
    let pvS = true;
    try { await pg.waitForFunction((n) => Number(document.getElementById('v4-pv').dataset.shown) > n, shown1, { timeout: 10000 }); const f2 = await pvFrameOf(pg); await f2.waitForFunction(DRAWN, { sel, family: 'Zen Old Mincho' }, { timeout: 10000 }); } catch { pvS = false; }
    ok('A サイト全体の字でも、プレビューが自動で更新される', pvS);
    await shot(pg, '6-site.png');
    // 物の一覧の「同じ」の行に、サイト全体の字の名前が出る
    await pg.evaluate((id) => window.v4studio.select(id), pick.text);
    await pg.waitForSelector('[data-face="el"] [data-role="face-row"]', { timeout: 10000 });
    li = await pg.evaluate(LIST, 'el');
    ok('A 物の一覧の「サイト全体と同じ」の行に、今のサイト全体の字の名前が出る', li.open && li.rows[0].name === 'Zen Old Mincho', li.rows[0]);
    await pg.evaluate((id) => window.v4studio.select(id), pick.root);
    await pg.waitForSelector('[data-face="site"] [data-role="face-row"]', { timeout: 10000 });
    await pg.locator('[data-face="site"] [data-role="face-row"][data-value="zen-old-mincho"]').focus();
    await pg.keyboard.press('Control+z');
    await pg.waitForFunction(() => !Object.hasOwn(window.v4studio.site.read(), '字の形'), null, { timeout: 5000 }).catch(() => {});
    const v7 = await pg.evaluate(VALUE, pick.text);
    let backS = true;
    try { await cv.waitForFunction((a) => { const el = document.querySelector(a.sel); return !!el && getComputedStyle(el).fontFamily.replace(/["']/g, '') === a.fam; }, { sel, fam: fam0 }, { timeout: 5000 }); } catch { backS = false; }
    ls = await pg.evaluate(LIST, 'site');
    ok('A 戻す 1 回で、サイト全体の字が元に戻る(キーごと消える・窓の字も元・一覧は開いたまま)', v7.site === null && backS && ls && ls.open && JSON.stringify(ls.pressed) === JSON.stringify(['']), { v7, backS, ls: ls && [ls.open, ls.pressed] });
    await ctx.close();
  }

  // ---------- B. ネット版の作り ----------
  {
    const port = await freePort();
    const NET = `http://127.0.0.1:${port}`;
    const made = build({ origin: NET, outBase: path.join(TMP, 'net') });
    okiba = await startOkiba(made.中身, { port });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    await watch(ctx, [NET]);
    const pg = await ctx.newPage();
    listen(pg, 'B');
    const got = watchFonts(pg);
    await pg.goto(`${NET}/v4/`);
    const made2 = await pg.evaluate(async () => { const k = await import('/shared/kuchi.mjs'); const r = await k.openTemplate('cafe'); return { mode: k.MODE, id: r && r.ok && r.body && r.body['サイト'] ? r.body['サイト'].id : null }; });
    await pg.goto(`${NET}/v4/?site=${made2.id}`);
    await pg.waitForFunction(EDITOR_UP, null, { timeout: 30000 });
    const cv = await canvasFrameOf(pg);
    const pick = await pg.evaluate(PICK);
    const sel = cls(pick.text || '');
    await pg.evaluate((id) => window.v4studio.select(id), pick.text);
    await pg.waitForSelector('[data-face="el"] [data-role="face-open"]', { timeout: 10000 });
    await openList(pg, 'el');
    await settledBytes(pg, got);
    let li = await pg.evaluate(LIST, 'el');
    const total = got.reduce((t, g) => t + Math.max(0, g.bytes), 0);
    ok(`B ネット版の作り: 一覧が開き、12 行が出る。読んだ字のファイルは見本の枚だけ(合計 ${total} バイト・1MB 以内・読めなかった枚 0)`,
      made2.mode === 'net' && li.rows.length === 12 && JSON.stringify(got.map((g) => g.path).sort()) === JSON.stringify(SAMPLE_WANT) && total > 0 && total <= MB && li.failed === 0 && li.files === SAMPLE_WANT.length, { mode: made2.mode, n: li.rows.length, got: got.length, total, li: [li.bytes, li.files, li.failed] });
    const t0 = Date.now();
    await clickRow(pg, 'el', 'yusei-magic');
    let changed = true;
    try { await cv.waitForFunction(DRAWN, { sel, family: 'Yusei Magic' }, { timeout: 5000, polling: 'raf' }); } catch { changed = false; }
    const ms = Date.now() - t0;
    li = await pg.evaluate(LIST, 'el');
    ok(`B ネット版の作り: 選ぶと、窓の字が 1 秒以内に変わる(${ms}ms)。一覧は開いたまま`, changed && ms < 1000 && li.open && JSON.stringify(li.pressed) === JSON.stringify(['yusei-magic']), { ms, changed, fam: await cv.evaluate(FAM, sel) });
    await pg.keyboard.press('Control+z');
    await pg.waitForFunction((id) => { const s = window.v4studio.site.read(); let hit = null; const walk = (n) => { if (n.id === id) hit = n; for (const k of n['子'] || []) walk(k); }; for (const p of s['ページ']) walk(p['中身']); const lk = hit['見た目'] && hit['見た目'].pc; return !lk || !Object.hasOwn(lk, '字の形'); }, pick.text, { timeout: 5000 }).catch(() => {});
    const v = await pg.evaluate(VALUE, pick.text);
    ok('B ネット版の作り: 戻す 1 回で元に戻る', v.face === null, v);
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
