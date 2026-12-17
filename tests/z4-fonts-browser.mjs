// 単位 Z4: 字の形が、本物の Chrome で読みこまれて描かれるかを見る(画面なし。設計書 第 4 版 書き戻し 2 の 6 章 Z4・10-3・10-6)
// 動かし方: node tests/z4-fonts-browser.mjs
// 見るサイト: テンプレート cafe に、字の形つきの字を 3 つ足した物(丸ゴシック=日本語・Montserrat=欧文・明朝の太い見出し)。
// A. 書き出したファイルを file:// でそのまま開く: document.fonts で字が読めている・日本語の字が、選んだ字(工房に入れた字)で描かれている。
//    「描かれている」は、ブラウザに「この物を、どの字のファイルで描いたか」を聞いて見る(CDP の CSS.getPlatformFontsForNode。持ちこみの字か・字の名前・描いた字の数)。
// B. 下見(/preview/<id>/。出どころ null のページ)でも同じ。
// C. プレビューの枠(pv.html)でも同じ。
// D. 編集の窓(canvas.html)でも同じ。窓の札は変えていない(font-src は無いまま。親が中身を手紙で渡す)。
// E. ネット版の作り(ネット用に作る.mjs の出力を、置き場のまねで配る)で、プレビューの枠と編集の窓でも同じ。
// F. サイト全体の字の形だけを選んだサイト: 書き出しで、もとからある字が、選んだ字で描かれている。
// G. 字の形を使わないサイト: fonts.css も fonts/ も無く、document.fonts は 0。
// 待ちは状態(字が読めた・出たの知らせ)。決まった時間だけには頼らない(ミスの記録 T1)。
// 外へは通信しない(file:// と 127.0.0.1 だけ。ほかへ行こうとした頼みは止めて数える)。サーバーは空き番号。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 書き先は 出力/_tmp/(終わりに片づけ)だけ。Playwright か Chrome が無ければ、飛ばして終わりの番号 3。落ちがあれば 1。
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { start, CANVAS_CSP } from '../server.mjs';
import { build } from '../ネット用に作る.mjs';
import { startOkiba } from './net-okiba.mjs';
import { safeCleanTmp } from './_片づけ.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `z4f-${process.pid}`);
const BLOCKED = [8830, 4800, 4801, 4910, 8765, 8820, 8770, 8807];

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

// 足す字(id・字・見出しの段・字の形・字の名前)
const ADD = [
  { id: 'f1', 字: 'こんにちは、世界', 段: 'p', 形: 'zen-maru-gothic', 名前: 'Zen Maru Gothic' },
  { id: 'f2', 字: 'Hello World', 段: 'p', 形: 'montserrat', 名前: 'Montserrat' },
  { id: 'f3', 字: '太い見出しです', 段: 'h2', 形: 'zen-old-mincho', 名前: 'Zen Old Mincho' },
];
const addFonts = (site) => {
  for (const a of ADD) site.ページ[0].中身.子.push({ id: a.id, 種類: 'text', 中身: { 字: a.字, 見出しの段: a.段 }, 見た目: { pc: { 字の形: a.形 } } });
  return site;
};
const WANTS = ADD.map((a) => [`.e-${a.id}`, a.名前, a.字]);

// ブラウザの中で動く: 字が読めたか(document.fonts)
const LOADED = (wants) => wants.every(([sel, family]) => document.querySelector(sel) && [...document.fonts].some((f) => f.family.replace(/["']/g, '') === family && f.status === 'loaded'));
const LOOK = (wants) => {
  const out = [];
  for (const [sel, family, sample] of wants) {
    const el = document.querySelector(sel);
    const cs = el ? getComputedStyle(el) : null;
    const faces = [...document.fonts].filter((f) => f.family.replace(/["']/g, '') === family);
    out.push({
      sel, has: !!el, fam: cs ? cs.fontFamily.slice(0, 30) : '', weight: cs ? cs.fontWeight : '',
      loaded: faces.filter((f) => f.status === 'loaded').length, error: faces.filter((f) => f.status === 'error').length, total: faces.length,
      check: cs ? document.fonts.check(`${cs.fontWeight} 16px "${family}"`, sample) : false,
    });
  }
  return out;
};
const lookOk = (list) => list.length > 0 && list.every((x) => x.has && x.loaded >= 1 && x.error === 0 && x.check === true);

// ブラウザに聞く: その物を、どの字のファイルで描いたか。target = ページか枠
async function drawnWith(ctx, page, frame, sel) {
  const ask = async (cdp, rootId) => {
    const q = await cdp.send('DOM.querySelector', { nodeId: rootId, selector: sel });
    if (!q.nodeId) return null;
    const r = await cdp.send('CSS.getPlatformFontsForNode', { nodeId: q.nodeId });
    return r.fonts || [];
  };
  if (frame) { // 別の入れもの(プロセス)の枠は、その枠に直につなぐ
    let own = null;
    try { own = await ctx.newCDPSession(frame); } catch { own = null; }
    if (own) {
      await own.send('DOM.enable'); await own.send('CSS.enable');
      const { root } = await own.send('DOM.getDocument', { depth: 0 });
      return ask(own, root.nodeId);
    }
  }
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  if (!frame) return ask(cdp, root.nodeId);
  const docs = [];
  const walk = (n) => { if (n.contentDocument) { docs.push(n.contentDocument.nodeId); walk(n.contentDocument); } for (const c of n.children || []) walk(c); };
  walk(root);
  for (const id of docs) { const r = await ask(cdp, id); if (r) return r; }
  return null;
}
// 全部の物が、選んだ字(持ちこみの字)で描かれているか
async function allDrawn(ctx, page, frame, wants = WANTS) {
  const out = [];
  for (const [sel, family, sample] of wants) {
    const fonts = await drawnWith(ctx, page, frame, sel);
    // ブラウザが答える名前は、字のファイルの中の名前。可変の字は、はじめの太さの名前が付く事がある(Montserrat は「Montserrat Thin」)ので、「字の名前」か「字の名前 + 空白 + 太さの名前」を通す
    const hit = (fonts || []).find((f) => (f.familyName === family || String(f.familyName).startsWith(`${family} `)) && f.isCustomFont === true);
    out.push({ sel, family, ok: !!hit && hit.glyphCount >= [...sample].length, fonts });
  }
  return out;
}
const drawnOk = (list) => list.length > 0 && list.every((x) => x.ok);
async function waitFonts(target, wants = WANTS) { await target.waitForFunction(LOADED, wants, { timeout: 20000 }); }

// 親の画面の中で動かす: 枠を作って中身を渡す(ネット版はテンプレートから作り、画面の中で字を足す)
const SETUP = async ({ id, template, add }) => {
  const kuchi = await import('/shared/kuchi.mjs');
  const { planFromSite } = await import('/v4/pv-plan.mjs');
  const { createPvFrame } = await import('/v4/pv-frame.js');
  let site = null;
  if (template) { const r = await kuchi.openTemplate(template); site = r && r.ok ? r.body['サイト'] : null; }
  else { const r = await kuchi.openSite(id); site = r && r.ok ? r.body['サイト'] : null; }
  if (!site) return { ok: false, why: 'site' };
  if (add) {
    for (const a of add) site['ページ'][0]['中身']['子'].push({ id: a.id, '種類': 'text', '中身': { '字': a['字'], '見出しの段': a['段'] }, '見た目': { pc: { '字の形': a['形'] } } });
    const s = await kuchi.saveSite(site.id, site['保存の番号'], site);
    if (!s || !s.ok) return { ok: false, why: 'save', status: s && s.status, body: s && s.body };
    site = s.body['サイト'] || site;
  }
  const p = await planFromSite(site);
  if (!p.ok) return { ok: false, why: 'plan', status: p.status, message: p.message };
  const host = document.createElement('div');
  Object.assign(host.style, { position: 'fixed', left: '0', top: '0', width: '100vw', height: '100vh', zIndex: '2147483647', background: '#fff' });
  document.body.appendChild(host);
  const z = { events: [], notes: [] };
  z.pv = createPvFrame({ host, notify: (t) => z.notes.push(t) });
  z.pv.on((e) => z.events.push(e));
  window.__z = z;
  z.pv.show(p.plan, 'index.html');
  return { ok: true, files: [...p.plan.keys()], notes: p.notes, mode: kuchi.MODE, id: site.id, version: site['形の版'] };
};
async function waitShown(page, n) { await page.waitForFunction((k) => window.__z && window.__z.events.filter((e) => e.type === 'shown').length >= k, n, { timeout: 30000 }); }
async function pvFrameOf(page) {
  const h = await page.evaluateHandle(() => window.__z.pv.frame());
  const el = h.asElement();
  return el ? el.contentFrame() : null;
}
async function canvasFrameOf(page) {
  await page.waitForFunction(() => [...document.querySelectorAll('iframe')].some((f) => /canvas(\.html)?(#|$)/.test(String(f.getAttribute('src') || ''))), null, { timeout: 20000 });
  for (let i = 0; i < 100; i++) {
    const fr = page.frames().find((f) => /\/canvas(\.html)?(#|$)/.test(f.url()));
    if (fr) return fr;
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
  }
  return null;
}

fs.mkdirSync(TMP, { recursive: true });
let app = null;
let okiba = null;
let browser = null;
const outward = [];
const kagiTried = [];
const blockedByCsp = [];
function watch(ctx, origins) {
  return ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith('file:') || u.startsWith('blob:') || u.startsWith('data:') || origins.some((o) => u.startsWith(o + '/'))) return route.continue();
    // ネット版の画面は、鍵の窓(別の出どころの /kagi/bridge.html)を枠で開こうとする(今までの作り。ここでは止めて、別に数える)
    if (/^https:\/\/[a-z0-9.-]+\/kagi\/bridge\.html$/.test(u)) kagiTried.push(u); else outward.push(u);
    return route.abort();
  });
}
function listen(page, tag) {
  page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Refused to|CORS|Failed to load|font/i.test(m.text())) blockedByCsp.push(`[${tag}] ${m.text().slice(0, 240)}`); });
  page.on('requestfailed', (r) => { if (/\.woff2|fonts\.css/.test(r.url())) blockedByCsp.push(`[${tag}] 読めない ${r.url().slice(-60)} ${r.failure() && r.failure().errorText}`); });
  page.on('response', (r) => { if (/\.woff2|fonts\.css/.test(r.url()) && r.status() >= 400) blockedByCsp.push(`[${tag}] ${r.status()} ${r.url().slice(-60)}`); });
}

try {
  app = await start({ port: 0, outDir: path.join(TMP, 'out'), backupEveryMs: 0, log: () => {} });
  const ORIGIN = `http://127.0.0.1:${app.port}`;
  const post = async (p, body) => {
    const r = await fetch(ORIGIN + p, { method: 'POST', headers: { Origin: ORIGIN, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return r.json();
  };
  const make = async (change) => {
    const r = await post('/api/templates/open', { テンプレート: 'cafe' });
    const site = change(r.サイト);
    const s = await post(`/api/sites/${site.id}/save`, { 元の番号: site.保存の番号, サイト: site });
    const x = await post(`/api/sites/${site.id}/export`, {});
    return { site: s.サイト || site, saved: s, out: x, dir: path.join(app.store.outDir, '書き出し', site.id) };
  };
  const fontSite = await make(addFonts);
  const wideSite = await make((s) => { s.字の形 = 'yusei-magic'; return s; });
  const plainSite = await make((s) => s);
  const files = fontSite.out.ファイル || [];
  ok('用意: 字の形つきのサイトを保存して(版 3)書き出せた。fonts.css と、使った 3 つの字のファイル・ライセンスが入っている',
    fontSite.saved.ok === true && fontSite.site.形の版 === 3 && fontSite.out.ok === true && files.includes('fonts.css')
    && ADD.every((a) => files.some((f) => f.startsWith(`fonts/${a.形}--`) && f.endsWith('.woff2')) && files.includes(`fonts/${a.形}--LICENSE.txt`))
    && files.filter((f) => f.startsWith('fonts/')).every((f) => ADD.some((a) => f.startsWith(`fonts/${a.形}--`))), { saved: fontSite.saved.ok, 版: fontSite.site.形の版, out: fontSite.out.ok, files: files.slice(0, 12) });

  try { browser = await chromium.launch(); } catch (e) { console.log('飛ばしました(Chrome を起動できません): ' + String(e.message).split('\n')[0]); process.exitCode = 3; throw new Error('skip'); }
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 844 }, reducedMotion: 'reduce' });
  await watch(ctx, [ORIGIN]);

  { // ---------- A. 書き出しを file:// でそのまま開く ----------
    const pg = await ctx.newPage();
    listen(pg, 'A');
    await pg.goto(pathToFileURL(path.join(fontSite.dir, 'index.html')).href);
    let waited = true;
    try { await waitFonts(pg); } catch { waited = false; }
    const look = await pg.evaluate(LOOK, WANTS);
    ok('A 書き出し(file://): document.fonts で、3 つの字が読めている(読めた枚 1 以上・失敗 0・check が真)', waited && lookOk(look), look);
    const drawn = await allDrawn(ctx, pg, null);
    ok('A 書き出し(file://): 日本語の字と欧文の字が、選んだ字(持ちこみの字)で描かれている', drawnOk(drawn), drawn);
    const h2 = look.find((x) => x.sel === '.e-f3');
    ok('A 書き出し(file://): 太い見出し(h2)は、太さ 700 で頼まれ、700 の枚が読めている', !!h2 && h2.weight === '700' && await pg.evaluate(() => [...document.fonts].some((f) => /Zen Old Mincho/.test(f.family) && f.weight === '700' && f.status === 'loaded')), h2);
    const none = await pg.evaluate(() => [...document.fonts].filter((f) => f.status === 'error').length);
    ok('A 書き出し(file://): 読めなかった字の枚が 0', none === 0, none);
    await pg.close();
  }

  { // ---------- B. 下見 ----------
    const r = await post(`/api/sites/${fontSite.site.id}/preview`, {});
    const pg = await ctx.newPage();
    listen(pg, 'B');
    const res = await pg.goto(`${ORIGIN}/preview/${fontSite.site.id}/`);
    let waited = true;
    try { await waitFonts(pg); } catch { waited = false; }
    const look = await pg.evaluate(LOOK, WANTS);
    const origin = await pg.evaluate(() => self.origin);
    ok('B 下見: 出どころ null のページで、3 つの字が読めている', r.ok === true && origin === 'null' && /sandbox allow-scripts/.test(res.headers()['content-security-policy'] || '') && waited && lookOk(look), { r: r.ok, origin, look });
    const drawn = await allDrawn(ctx, pg, null);
    ok('B 下見: 日本語の字と欧文の字が、選んだ字で描かれている', drawnOk(drawn), drawn);
    await pg.close();
  }

  { // ---------- C. プレビューの枠 / D. 編集の窓(PC 版) ----------
    const pg = await ctx.newPage();
    listen(pg, 'CD');
    await pg.goto(`${ORIGIN}/v4/?site=${fontSite.site.id}`);
    // D を先に(枠を重ねる前に、窓を見る)
    const cv = await canvasFrameOf(pg);
    let waited = !!cv;
    if (cv) { try { await waitFonts(cv); } catch { waited = false; } }
    const look = cv ? await cv.evaluate(LOOK, WANTS) : [];
    ok('D 編集の窓: 3 つの字が読めている(親が渡した中身から作った字)', waited && lookOk(look), look);
    const drawn = cv ? await allDrawn(ctx, pg, cv) : [];
    ok('D 編集の窓: 日本語の字と欧文の字が、選んだ字で描かれている', drawnOk(drawn), drawn);
    const cres = await ctx.request.get(`${ORIGIN}/canvas.html`);
    const ccsp = cres.headers()['content-security-policy'] || '';
    ok('D 編集の窓: 窓の札は今までどおり(font-src が無い・外の住所が無い・img-src は blob: だけ)', !/font-src/.test(ccsp) && !/https?:/.test(ccsp) && ccsp.replace(/'nonce-[^']+'/, "'nonce-@N'") === CANVAS_CSP, ccsp);

    const set = await pg.evaluate(SETUP, { id: fontSite.site.id });
    let fr = null;
    let w2 = set.ok === true;
    if (set.ok) { await waitShown(pg, 1); fr = await pvFrameOf(pg); try { await waitFonts(fr); } catch { w2 = false; } }
    const look2 = fr ? await fr.evaluate(LOOK, WANTS) : [];
    ok('C プレビューの枠: 3 つの字が読めている(書き出しと同じ中身。字は blob: の道)', w2 && lookOk(look2) && (set.files || []).includes('fonts.css') && (set.notes || []).every((n) => n['コード'] !== '字なし'), set.ok ? { look2, notes: set.notes } : set);
    const drawn2 = fr ? await allDrawn(ctx, pg, fr) : [];
    ok('C プレビューの枠: 日本語の字と欧文の字が、選んだ字で描かれている', drawnOk(drawn2), drawn2);
    ok('C プレビューの枠: 中身の fonts/ は、書き出しと同じ名前(サーバーの書き出しと、画面の中で作った物が同じ)', JSON.stringify((set.files || []).filter((f) => f.startsWith('fonts')).sort()) === JSON.stringify(files.filter((f) => f.startsWith('fonts')).sort()), { pv: (set.files || []).filter((f) => f.startsWith('fonts')).length, out: files.filter((f) => f.startsWith('fonts')).length });
    await pg.close();
  }

  { // ---------- F. サイト全体の字の形 ----------
    const pg = await ctx.newPage();
    listen(pg, 'F');
    await pg.goto(pathToFileURL(path.join(wideSite.dir, 'index.html')).href);
    const wants = [['.e4', 'Yusei Magic', '豆をひいて']]; // 自分の字の形を持たない字(サイト全体の字を受けつぐ)
    let waited = true;
    try { await waitFonts(pg, wants); } catch { waited = false; }
    const look = await pg.evaluate(LOOK, wants);
    const drawn = await allDrawn(ctx, pg, null, wants);
    ok('F サイト全体の字の形: 保存は版 3。書き出しで、自分の字の形を持たない字が、選んだ字で描かれている', wideSite.saved.ok === true && wideSite.site.形の版 === 3 && waited && lookOk(look) && drawnOk(drawn), { look, drawn });
    await pg.close();
  }

  { // ---------- G. 字の形を使わないサイト ----------
    const pg = await ctx.newPage();
    listen(pg, 'G');
    await pg.goto(pathToFileURL(path.join(plainSite.dir, 'index.html')).href);
    await pg.waitForFunction(() => document.readyState === 'complete');
    const n = await pg.evaluate(() => ({ fonts: document.fonts.size, links: document.querySelectorAll('link[rel=stylesheet]').length, csp: document.querySelector('meta[http-equiv]').content }));
    const pf = plainSite.out.ファイル || [];
    ok('G 字なしのサイト: fonts.css も fonts/ も無い。ページの字のファイルは 0・CSS は 1 つ・札に font-src が無い。版は 2', plainSite.site.形の版 === 2 && !pf.some((f) => /font/.test(f)) && !fs.existsSync(path.join(plainSite.dir, 'fonts')) && n.fonts === 0 && n.links === 1 && !/font-src/.test(n.csp), { n, pf });
    await pg.close();
  }
  await ctx.close();

  { // ---------- E. ネット版の作り ----------
    const port = await freePort();
    const NET = `http://127.0.0.1:${port}`;
    const made = build({ origin: NET, outBase: path.join(TMP, 'net') });
    okiba = await startOkiba(made.中身, { port });
    const nctx = await browser.newContext({ viewport: { width: 1280, height: 844 }, reducedMotion: 'reduce' });
    await watch(nctx, [NET]);
    const pg = await nctx.newPage();
    listen(pg, 'E');
    await pg.goto(`${NET}/v4/`);
    const set = await pg.evaluate(SETUP, { template: 'cafe', add: ADD });
    let fr = null;
    let waited = set.ok === true;
    if (set.ok) { await waitShown(pg, 1); fr = await pvFrameOf(pg); try { await waitFonts(fr); } catch { waited = false; } }
    const look = fr ? await fr.evaluate(LOOK, WANTS) : [];
    const drawn = fr ? await allDrawn(nctx, pg, fr) : [];
    ok('E ネット版の作り: プレビューの枠で、3 つの字が読めて、選んだ字で描かれている(ネット版の口。保存は版 3)', set.ok && set.mode === 'net' && set.version === 3 && waited && lookOk(look) && drawnOk(drawn) && (set.notes || []).every((n) => n['コード'] !== '字なし'), set.ok ? { look, drawn, notes: set.notes } : set);
    ok('E ネット版の作り: 中身の fonts/ は、PC 版の書き出しと同じ名前', JSON.stringify((set.files || []).filter((f) => f.startsWith('fonts')).sort()) === JSON.stringify(files.filter((f) => f.startsWith('fonts')).sort()), (set.files || []).filter((f) => f.startsWith('fonts')).length);
    // 編集の窓(ネット版): 作ったサイトを開いた画面で見る
    const pg2 = await nctx.newPage();
    listen(pg2, 'E 窓');
    await pg2.goto(`${NET}/v4/?site=${set.id}`);
    let cv = null;
    let w2 = true;
    try { cv = await canvasFrameOf(pg2); await waitFonts(cv); } catch { w2 = false; }
    const look2 = cv ? await cv.evaluate(LOOK, WANTS) : [];
    const drawn2 = cv && w2 ? await allDrawn(nctx, pg2, cv) : [];
    ok('E ネット版の作り: 編集の窓でも、3 つの字が読めて、選んだ字で描かれている', w2 && lookOk(look2) && drawnOk(drawn2), { look2, drawn2 });
    await nctx.close();
  }

  ok('止められた物(札・CORS)・読めなかった字のファイルが 0 件', blockedByCsp.length === 0, blockedByCsp.slice(0, 6));
  ok('外へ行こうとした頼みが 0 件(ネット版の鍵の窓は止めて、別に数えた)', outward.length === 0 && kagiTried.length <= 4, { outward: outward.slice(0, 5), 鍵の窓: kagiTried.length });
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
