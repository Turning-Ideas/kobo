// 単位 Z6: プレビューの枠を、本物の Chrome で見る(画面なし。設計書 第 4 版 書き戻し 2 の 6 章 Z6・10-2・10-6)
// 動かし方: node tests/z6-pv-browser.mjs
// A. 同じに見えるか: テンプレート cafe・shop・event と、cafe に絵・外へのリンク・# のリンク・図形 2 つ(形つきの箱・形つきの絵)・フォームを足したサイトで、全部のページ × 幅 1280・768・390。
//    サーバーが書き出したファイルを file:// でそのまま開いた時と、工房の画面(/v4/)に作った枠の中とで、
//    物の数・場所・大きさ・字・濃さ・色・切り抜き・絵の大きさ・ページの高さが全部同じ事。動きは止めて比べる(「動きを減らす」の設定)。
//    字つきの cafe(サイト全体の字=丸ゴシック・明朝の見出し 1 つ・欧文 Montserrat 1 つ)でも同じ比べをする(点検の 中-1)。字のファイルが、書き出しでも枠でも読めた事も見る。
// B. 守りとリンク(cafe に足したサイト・幅 1280): 枠の中から親の画面・保存・サーバーに届かない / 合言葉の違う枠には中身を渡さない /
//    サイトの中のリンクで切りかわる / # はそのまま / 外へのリンクとフォームは動かず知らせが出る / 作り直してもスクロールが変わらない / 続けて渡しても枠は 1 つ。
// C. ネット版の作り(ネット用に作る.mjs の出力を、置き場のまねで配る): 枠が開き、A と同じ見え方になる。
// D. スクロールバーが幅を取る Chrome(--hide-scrollbars を外して開く): 機械がスマホ・タブレットの枠は、スクロールバーが幅を取らない(幅 390 で中の幅も 390)。
//    スクロールは出来る。PC の枠は今までどおり幅を取る(〔対照〕)。見え方は、A で書き出しをそのまま開いた時と同じ。
// 親の画面の札(frame-src は同じ出どころだけ)は変えていない。札に止められた物が 0 件である事も見る。
// 待ちは状態(出たの知らせ・測りが落ち着くまで)。決まった時間だけには頼らない(ミスの記録 T1)。
// 外へは通信しない(file:// と 127.0.0.1 だけ。ほかへ行こうとした頼みは止めて数える)。サーバーは空き番号。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 書き先は 出力/_tmp/(終わりに片づけ)だけ。Playwright か Chrome が無ければ、飛ばして終わりの番号 3。落ちがあれば 1。
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { start } from '../server.mjs';
import { build } from '../ネット用に作る.mjs';
import { startOkiba } from './net-okiba.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { NOTICES } from '../public/v4/words.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `z6pv-${process.pid}`);
const WIDTHS = [1280, 768, 390];
const BLOCKED = [8830, 4800, 4801, 4910, 8765, 8820, 8770, 8807];

let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { chromium = null; }
if (!chromium) { console.log('飛ばしました(Playwright が見つかりません)'); process.exit(3); }

const results = [];
function ok(name, cond, detail) {
  results.push({ name, ok: !!cond });
  console.log(`${cond ? '○' : '×'} ${name}${cond ? '' : ' ── ' + JSON.stringify(detail ?? null).slice(0, 600)}`);
}

function png(w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = (x * 255 / w) & 255; raw[o + 1] = (y * 255 / h) & 255; raw[o + 2] = 90; }
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}
function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => (BLOCKED.includes(p) ? freePort().then(resolve, reject) : resolve(p))); });
  });
}

// 物の場所・大きさ・字・濃さ・色・切り抜き・絵の大きさを全部はかる(クラスが e で始まる物)。ブラウザの中で動く
const MEASURE = () => {
  const out = [];
  for (const el of document.querySelectorAll('[class]')) {
    const cls = String(el.getAttribute('class') || '').split(' ')[0];
    if (!/^e(\d+|-[A-Za-z0-9]+)$/.test(cls)) continue;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    out.push([cls, el.tagName, Math.round(r.x + scrollX), Math.round(r.y + scrollY), Math.round(r.width), Math.round(r.height),
      cs.fontFamily.slice(0, 24), cs.fontSize, cs.opacity, cs.color, cs.backgroundColor, cs.clipPath.slice(0, 40), el.tagName === 'IMG' ? el.naturalWidth : 0]);
  }
  return { n: out.length, h: document.documentElement.scrollHeight, w: document.documentElement.clientWidth, sheets: document.styleSheets.length, inputs: document.querySelectorAll('input,textarea,select').length, list: out };
};
const SETTLED = () => document.readyState === 'complete' && [...document.images].every((i) => i.complete);
// 字のファイルの読みこみが終わっているか(字を使わないページは、いつも true)
const FONTS_DONE = () => document.fonts.status === 'loaded';
// 読めた字の形(名前ごとの枚数)と、読めなかった枚の数。ブラウザの中で動く
const FONT_PROBE = () => {
  const loaded = {};
  let error = 0;
  for (const f of document.fonts) {
    const fam = f.family.replace(/["']/g, '');
    if (f.status === 'loaded') loaded[fam] = (loaded[fam] || 0) + 1;
    if (f.status === 'error') error++;
  }
  return { loaded: Object.fromEntries(Object.entries(loaded).sort()), error, faces: document.fonts.size, body: getComputedStyle(document.body).fontFamily.slice(0, 24) };
};
// 測りが 2 回続けて同じになるまで待つ(target = ページか枠)
async function measure(target) {
  await target.waitForFunction(SETTLED, null, { timeout: 15000 });
  await target.evaluate(() => document.fonts.ready.then(() => true)); // 字のファイルを読み終わるまで待つ(font-display: swap なので、待たないと予備の字で測る)
  let prev = null;
  for (let i = 0; i < 40; i++) {
    const m = await target.evaluate(MEASURE);
    const s = (await target.evaluate(FONTS_DONE)) ? JSON.stringify(m) : `loading ${i}`; // 字を読んでいる間の測りは、数えない
    if (s === prev) return m;
    prev = s;
    await target.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  }
  return JSON.parse(prev);
}
const firstDiff = (a, b) => { for (let i = 0; i < Math.max(a.list.length, b.list.length); i++) if (JSON.stringify(a.list[i]) !== JSON.stringify(b.list[i])) return [a.list[i], b.list[i]]; return [a.h, b.h, a.w, b.w]; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 親の画面の中で動かす: 枠を作って中身を渡す。window.__z = { pv, plan, events, notes }
const SETUP = async ({ id, template, page, waitMs, device }) => {
  const kuchi = await import('/shared/kuchi.mjs');
  const { planFromSite } = await import('/v4/pv-plan.mjs');
  const { createPvFrame } = await import('/v4/pv-frame.js');
  let site = null;
  if (template) { const r = await kuchi.openTemplate(template); site = r && r.ok ? r.body['サイト'] : null; }
  else { const r = await kuchi.openSite(id); site = r && r.ok ? r.body['サイト'] : null; }
  if (!site) return { ok: false, why: 'site' };
  const p = await planFromSite(site);
  if (!p.ok) return { ok: false, why: 'plan', status: p.status, message: p.message };
  const host = document.createElement('div');
  host.id = 'z6-host';
  Object.assign(host.style, { position: 'fixed', left: '0', top: '0', width: '100vw', height: '100vh', zIndex: '2147483647', background: '#fff' });
  document.body.appendChild(host);
  const z = { plan: p.plan, pages: p.pages, events: [], notes: [], host, make: createPvFrame };
  z.pv = createPvFrame({ host, notify: (t) => z.notes.push(t), ...(waitMs ? { waitMs } : {}), ...(device ? { device } : {}) });
  z.pv.on((e) => z.events.push(e));
  window.__z = z;
  z.pv.show(p.plan, page);
  return { ok: true, pages: p.pages, files: [...p.plan.keys()], mode: kuchi.MODE };
};
const shownCount = (page) => page.evaluate(() => window.__z.events.filter((e) => e.type === 'shown').length);
async function waitShown(page, n) { await page.waitForFunction((k) => window.__z && window.__z.events.filter((e) => e.type === 'shown').length >= k, n, { timeout: 20000 }); }
async function frameOf(page) {
  const h = await page.evaluateHandle(() => window.__z.pv.frame());
  const el = h.asElement();
  return el ? el.contentFrame() : null;
}

fs.mkdirSync(TMP, { recursive: true });
let app = null;
let okiba = null;
let browser = null;
const outward = [];
const blockedByCsp = [];
let probing = false; // 枠の中から、わざと届かない所へ頼む間(札に止められるのが正しい)は数えない
function watch(ctx, origins) {
  return ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith('file:') || u.startsWith('blob:') || u.startsWith('data:') || origins.some((o) => u.startsWith(o + '/'))) return route.continue();
    outward.push(u);
    return route.abort();
  });
}
function listen(page, tag) {
  page.on('console', (m) => { if (!probing && m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) blockedByCsp.push(`[${tag}] ${m.text().slice(0, 200)}`); });
  page.on('pageerror', (e) => { if (/pv-|z6/i.test(String(e && e.stack))) blockedByCsp.push(`[${tag}] ${String(e.message).slice(0, 200)}`); });
}

try {
  app = await start({ port: 0, outDir: path.join(TMP, 'out'), backupEveryMs: 0, log: () => {} });
  const ORIGIN = `http://127.0.0.1:${app.port}`;
  const post = async (p, body, raw) => {
    const r = await fetch(ORIGIN + p, { method: 'POST', headers: { Origin: ORIGIN, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': raw ? 'application/octet-stream' : 'application/json', ...(raw ? { 'X-File-Name': 'z.png' } : {}) }, body: raw || JSON.stringify(body) });
    return r.json();
  };
  // サイトを用意して、サーバーに書き出させる
  const sites = [];
  for (const name of ['cafe', 'shop', 'event']) {
    const r = await post('/api/templates/open', { テンプレート: name });
    sites.push({ name, site: r.サイト });
  }
  { // cafe に、絵・外へのリンク 2 つ(1 つは新しいタブ)・# のリンク・図形 2 つ(形つきの箱・形つきの絵)・フォーム(入力 1 つ)を足す
    const r = await post('/api/templates/open', { テンプレート: 'cafe' });
    const site = r.サイト;
    const a = await post(`/api/sites/${site.id}/assets`, null, png(320, 200));
    site.絵 = a.絵の一覧;
    const top = site.ページ[0].中身;
    const target = top.子[0].id;
    top.子.push(
      { id: 'z1', 種類: 'image', 中身: { 絵: a.絵.id, 説明: '色の絵' }, 見た目: { pc: { 幅: 320, 高さ: 200 } } },
      { id: 'z2', 種類: 'button', 中身: { 字: 'そと', リンク: { 外: 'https://example.com/' } } },
      { id: 'z4', 種類: 'button', 中身: { 字: 'そと 2', リンク: { 外: 'https://example.com/b', 新しいタブ: true } } },
      { id: 'z3', 種類: 'button', 中身: { 字: 'うえへ', リンク: { 箱: target } } },
      { id: 'z5', 種類: 'box', 中身: {}, 子: [], 見た目: { pc: { 幅: 200, 高さ: 200, 背景: '#336699', 形: '丸' } } },
      { id: 'z6', 種類: 'image', 中身: { 絵: a.絵.id, 説明: '星の形の絵' }, 見た目: { pc: { 幅: 240, 高さ: 240, 形: '星' } } },
      { id: 'z7', 種類: 'form', 中身: {}, 子: [{ id: 'z8', 種類: 'field', 中身: { 型: '入力', 項目名: 'お名前' } }] },
    );
    const s = await post(`/api/sites/${site.id}/save`, { 元の番号: site.保存の番号, サイト: site });
    ok('用意: 絵・リンク・図形 2 つ・フォームを足したサイトを保存できた(形を使ったので版 3)', s.ok === true && (s.サイト || {})['形の版'] === 3, s);
    sites.push({ name: 'cafe+', site: s.サイト || site, target });
  }
  { // 字つきの cafe(点検の 中-1): サイト全体の字=丸ゴシック(日本語)・明朝の見出し 1 つ・欧文(Montserrat)1 つ
    const r = await post('/api/templates/open', { テンプレート: 'cafe' });
    const site = r.サイト;
    site.字の形 = 'zen-maru-gothic';
    site.ページ[0].中身.子.push(
      { id: 'zf1', 種類: 'text', 中身: { 字: '季節のおすすめと、今月のお知らせ', 見出しの段: 'h2' }, 見た目: { pc: { 字の形: 'zen-old-mincho' } } },
      { id: 'zf2', 種類: 'text', 中身: { 字: 'Hello World 123', 見出しの段: 'p' }, 見た目: { pc: { 字の形: 'montserrat' } } },
    );
    const s = await post(`/api/sites/${site.id}/save`, { 元の番号: site.保存の番号, サイト: site });
    ok('用意: 字つきの cafe を保存できた(新しい字を使ったので版 3)', s.ok === true && (s.サイト || {})['形の版'] === 3, s);
    sites.push({ name: 'cafe+字', site: s.サイト || site, fonts: ['Montserrat', 'Zen Maru Gothic', 'Zen Old Mincho'] });
  }
  for (const s of sites) {
    const r = await post(`/api/sites/${s.site.id}/export`, {});
    s.dir = path.join(app.store.outDir, '書き出し', s.site.id);
    s.pages = (r.ファイル || []).filter((f) => f.endsWith('.html'));
    ok(`用意: ${s.name} を書き出した(${(r.ファイル || []).length} ファイル)`, r.ok === true && s.pages.length > 0 && fs.existsSync(path.join(s.dir, s.pages[0])), r);
  }

  try { browser = await chromium.launch(); } catch (e) { console.log('飛ばしました(Chrome を起動できません): ' + String(e.message).split('\n')[0]); process.exitCode = 3; throw new Error('skip'); }

  // ---------- A. 同じに見えるか ----------
  const refs = new Map(); // 'サイトの名前|ページ|幅' -> 測り
  for (const width of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
    await watch(ctx, [ORIGIN]);
    for (const s of sites) {
      const ref = await ctx.newPage();
      const pg = await ctx.newPage();
      listen(pg, `${s.name} ${width}`);
      await pg.goto(`${ORIGIN}/v4/?site=${s.site.id}`);
      const set = await pg.evaluate(SETUP, { id: s.site.id, page: s.pages[0] });
      let all = set.ok === true;
      const bad = [];
      const fontLog = [];
      for (let i = 0; all && i < s.pages.length; i++) {
        const name = s.pages[i];
        await ref.goto(pathToFileURL(path.join(s.dir, name)).href);
        const a = await measure(ref);
        refs.set(`${s.name}|${name}|${width}`, a);
        if (i > 0) await pg.evaluate((n) => window.__z.pv.show(null, n), name);
        await waitShown(pg, i + 1);
        const fr = await frameOf(pg);
        const b = fr ? await measure(fr) : null;
        if (!b || !same(a, b) || a.n < 3 || a.sheets < 1) { all = false; bad.push({ name, 物: [a.n, b && b.n], 高さ: [a.h, b && b.h], 違い: b ? firstDiff(a, b) : '枠が無い' }); }
        if (s.fonts && fr) fontLog.push({ name, 書き出し: await ref.evaluate(FONT_PROBE), 枠: await fr.evaluate(FONT_PROBE) });
      }
      const n = [...refs.entries()].filter(([k]) => k.startsWith(`${s.name}|`) && k.endsWith(`|${width}`)).reduce((t, [, v]) => t + v.n, 0);
      ok(`A 幅 ${width} ${s.name}: ${s.pages.length} ページとも、書き出しをそのまま開いた時と全部同じ(物 ${n} 個)`, all, set.ok ? bad : set);
      if (s.name === 'cafe+' && all) {
        const a = refs.get(`cafe+|${s.pages[0]}|${width}`);
        const img = a.list.find((x) => x[0] === 'e-z1');
        ok(`A 幅 ${width} cafe+: 足した絵が、書き出しでも枠でも読めている(元の幅 320)`, !!img && img[12] === 320, img);
        // 図形とフォーム(上の「全部同じ」が、この 3 つを本当に含んでいる事)
        const box = a.list.find((x) => x[0] === 'e-z5');
        const star = a.list.find((x) => x[0] === 'e-z6');
        const field = a.list.find((x) => x[0] === 'e-z8');
        ok(`A 幅 ${width} cafe+: 形つきの箱(丸)と形つきの絵(星)が、書き出しでも枠でも同じ切り抜き・縦横の差 1px 以内。フォームの入力も同じ場所にある`,
          !!box && /^(circle|ellipse)\(/.test(box[11]) && Math.abs(box[4] - box[5]) <= 1 && box[4] > 0 && !!star && /^polygon\(/.test(star[11]) && star[12] === 320 && Math.abs(star[4] - star[5]) <= 1 && !!field && field[4] > 0 && field[5] > 0 && a.inputs >= 1, { box, star, field, inputs: a.inputs });
      }
      if (s.fonts) {
        // 字のファイルが、書き出しでも枠でも読めている(予備の字どうしを比べたのではない事)。読めた字の形と枚数が同じ・読めない枚 0
        const first = fontLog[0] || null;
        const a = refs.get(`${s.name}|${s.pages[0]}|${width}`);
        const z1 = a && a.list.find((x) => x[0] === 'e-zf1');
        const z2 = a && a.list.find((x) => x[0] === 'e-zf2');
        ok(`A 幅 ${width} ${s.name}: 字のファイルが、書き出しでも枠でも読めている(${s.pages.length} ページとも、読めた字の形と枚数が同じ・読めない枚 0)。サイト全体の字は body に付く。足した 2 つは自分の字の形`,
          all && fontLog.length === s.pages.length
          && fontLog.every((f) => same(f.書き出し, f.枠) && f.書き出し.error === 0 && (f.書き出し.loaded['Zen Maru Gothic'] || 0) > 0 && f.書き出し.body.startsWith('"Zen Maru Gothic"'))
          && !!first && same(Object.keys(first.書き出し.loaded), s.fonts)
          && !!z1 && z1[6].startsWith('"Zen Old Mincho"') && z1[4] > 0 && !!z2 && z2[6].startsWith('Montserrat') && z2[4] > 0,
          { fontLog: fontLog.map((f) => [f.name, f.書き出し.loaded, f.枠.loaded, f.書き出し.error, f.枠.error, f.書き出し.body]), z1, z2 });
      }
      await ref.close();
      await pg.close();
    }
    await ctx.close();
  }

  // ---------- B. 守りとリンク ----------
  {
    const s = sites.find((x) => x.name === 'cafe+');
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 844 }, reducedMotion: 'reduce' });
    await watch(ctx, [ORIGIN]);
    const pg = await ctx.newPage();
    listen(pg, 'B');
    const res = await pg.goto(`${ORIGIN}/v4/?site=${s.site.id}`);
    const parentCsp = res.headers()['content-security-policy'] || '';
    const pvHead = (await ctx.request.get(`${ORIGIN}/pv.html`)).headers()['content-security-policy'] || '';
    ok("B 枠の札に frame-ancestors 'self' がある(入れてよい親は、同じ出どころの画面だけ)。この札のまま、下の全部で枠が開く", /; frame-ancestors 'self'; sandbox allow-scripts$/.test(pvHead), pvHead);
    ok('B 親の画面の札は今のまま(frame-src を足していない・外の住所が無い)', !/frame-src|https?:/.test(parentCsp) && /default-src 'self'/.test(parentCsp), parentCsp);
    await pg.evaluate(SETUP, { id: s.site.id, page: 'index.html' });
    await waitShown(pg, 1);
    let fr = await frameOf(pg);
    await measure(fr);
    probing = true;
    const info = await fr.evaluate(async () => {
      const r = { origin: self.origin, url: location.pathname };
      try { r.parentDoc = !!parent.document; } catch { r.parentDoc = false; }
      try { r.ls = !!localStorage; } catch { r.ls = false; }
      try { r.cookie = typeof document.cookie === 'string'; } catch { r.cookie = false; }
      try { r.idb = !!indexedDB.open('x'); } catch { r.idb = false; }
      try { const x = await fetch('/api/sites'); r.api = x.status; } catch { r.api = false; }
      try { const x = await fetch('/v4/app.js'); r.file = x.status; } catch { r.file = false; }
      r.csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
      r.scripts = [...document.scripts].map((x) => x.src.slice(0, 5));
      return r;
    });
    await pg.evaluate(() => new Promise((r) => setTimeout(r, 100)));
    probing = false;
    ok('B 枠の中から、親の画面・保存・サーバーに届かない(出どころは null)', info.origin === 'null' && info.url === '/pv.html' && !info.parentDoc && !info.ls && !info.cookie && !info.idb && info.api === false && info.file === false, info);
    ok('B 枠の中の札と道は blob: だけ(外の住所なし)', !/https?:|'self'/.test(info.csp) && info.scripts.length > 0 && info.scripts.every((x) => x === 'blob:'), info);
    const attr = await pg.evaluate(() => { const f = window.__z.pv.frame(); return { sandbox: f.getAttribute('sandbox'), src: f.getAttribute('src').replace(/[0-9a-f]{32}$/, 'T'), n: window.__z.host.querySelectorAll('iframe').length }; });
    ok('B 枠は sandbox="allow-scripts" だけ・道は /pv.html#合言葉・枠は 1 つ', attr.sandbox === 'allow-scripts' && attr.src === '/pv.html#T' && attr.n === 1, attr);

    // 合言葉の違う枠: 中身を渡さない(出ないまま捨てる)。〔対照〕同じ入れ物で、合言葉の合う枠は出る
    const tok = await pg.evaluate(async () => {
      const z = window.__z;
      const host = document.createElement('div');
      Object.assign(host.style, { position: 'fixed', left: '0', top: '0', width: '300px', height: '200px' });
      document.body.appendChild(host);
      const ev = [];
      const pv = z.make({ host, waitMs: 1500 });
      pv.on((e) => ev.push(e.type));
      pv.show(z.plan, 'index.html');
      host.querySelector('iframe').src = '/pv.html#' + 'f'.repeat(32); // 枠が、親の作っていない合言葉で開いた形
      await new Promise((r) => { const t = setInterval(() => { if (ev.includes('fail') || ev.includes('shown')) { clearInterval(t); r(); } }, 50); });
      const st1 = pv.state();
      const left = host.querySelectorAll('iframe').length;
      pv.show(z.plan, 'index.html');
      await new Promise((r) => { const t = setInterval(() => { if (ev.filter((x) => x === 'shown' || x === 'fail').length >= 2) { clearInterval(t); r(); } }, 50); });
      const st2 = pv.state();
      pv.destroy();
      const after = host.querySelectorAll('iframe').length;
      host.remove();
      return { ev, why: st1.why, shown1: st1.shown, left, shown2: st2.shown, after };
    });
    ok('B 合言葉の違う枠には中身を渡さない(捨てた理由 token・出ない・枠を外す)。〔対照〕合う枠は出る。片づけると枠 0', tok.why.includes('token') && tok.shown1 === 0 && tok.left === 0 && tok.ev.filter((x) => x !== 'page')[0] === 'fail' && tok.shown2 === 1 && tok.after === 0, tok);
    const mainDrops = await pg.evaluate(() => window.__z.pv.state());
    ok('B よその枠の ready は、元の枠が受けない(見えている枠はそのまま)', mainDrops.ready && mainDrops.shown === 1 && mainDrops.why.every((w) => w === 'no-frame'), mainDrops);

    // # のリンク: そのまま動く(枠は作り直さない)
    await fr.evaluate(() => { window.__mark = 1; });
    const before = await pg.evaluate(() => ({ ev: window.__z.events.length, notes: window.__z.notes.length }));
    await fr.evaluate(() => document.querySelector('a.e-z3').click());
    await fr.waitForFunction((t) => location.hash === '#' + t, s.target, { timeout: 5000 }).catch(() => {});
    const hashInfo = { hash: await fr.evaluate(() => location.hash), mark: await fr.evaluate(() => window.__mark), after: await pg.evaluate(() => ({ ev: window.__z.events.length, notes: window.__z.notes.length })) };
    ok('B # のリンクは、そのまま動く(同じ枠のまま・親への知らせなし)', hashInfo.hash === '#' + s.target && hashInfo.mark === 1 && same(hashInfo.after, before), hashInfo);

    // 外へのリンク(ふつう・新しいタブ): 動かず、知らせが出る
    const pagesBefore = ctx.pages().length;
    await fr.evaluate(() => document.querySelector('a.e-z2').click());
    await pg.waitForFunction(() => window.__z.events.filter((e) => e.type === 'out').length >= 1, null, { timeout: 5000 }).catch(() => {});
    await fr.evaluate(() => document.querySelector('a.e-z4').click());
    await pg.waitForFunction(() => window.__z.events.filter((e) => e.type === 'out').length >= 2, null, { timeout: 5000 }).catch(() => {});
    const out = { notes: await pg.evaluate(() => window.__z.notes.slice()), mark: await fr.evaluate(() => window.__mark), url: fr.url().split('#')[0], pages: ctx.pages().length, outward: outward.slice() };
    ok('B 外へのリンクは動かない(同じ枠のまま・新しいタブも開かない・外へ頼まない)。知らせが 2 回出る', same(out.notes, [NOTICES.pvOut, NOTICES.pvOut]) && out.mark === 1 && out.url === `${ORIGIN}/pv.html` && out.pages === pagesBefore && out.outward.length === 0, out);

    // フォームの送信: 動かず、知らせが出る
    await fr.evaluate(() => { const f = document.createElement('form'); f.setAttribute('action', 'https://example.com/send'); const b = document.createElement('button'); f.appendChild(b); document.body.appendChild(f); b.click(); });
    await pg.waitForFunction(() => window.__z.events.some((e) => e.type === 'form'), null, { timeout: 5000 }).catch(() => {});
    const form = { notes: await pg.evaluate(() => window.__z.notes.slice(-1)), mark: await fr.evaluate(() => window.__mark), outward: outward.slice() };
    ok('B フォームの送信は動かない。知らせが出る', form.notes[0] === NOTICES.pvForm && form.mark === 1 && form.outward.length === 0, form);

    // スクロール: 親が覚えて、作り直した枠に戻す。作り直しの間、枠は白くならない(前の枠が見えたまま)
    await fr.evaluate(() => scrollTo({ left: 0, top: 420, behavior: 'instant' }));
    await pg.waitForFunction(() => window.__z.pv.scroll().y === 420, null, { timeout: 5000 }).catch(() => {});
    const mid = await pg.evaluate(() => { const z = window.__z; const old = z.pv.frame(); z.pv.show(z.plan); const fs = [...z.host.querySelectorAll('iframe')]; return { n: fs.length, oldVisible: getComputedStyle(old).visibility, newVisible: getComputedStyle(fs[1]).visibility, sameSize: fs[0].offsetWidth === fs[1].offsetWidth && fs[0].offsetHeight === fs[1].offsetHeight }; });
    await waitShown(pg, 2);
    fr = await frameOf(pg);
    const sc = { mid, y: await fr.evaluate(() => scrollY), mark: await fr.evaluate(() => window.__mark === undefined), n: await pg.evaluate(() => window.__z.host.querySelectorAll('iframe').length), remembered: await pg.evaluate(() => window.__z.pv.scroll()) };
    ok('B 作り直してもスクロールの場所が変わらない(420)。作り直しの間は前の枠が見えたまま・終わると枠は 1 つ(新しい枠)', sc.y === 420 && sc.mark && sc.n === 1 && mid.n === 2 && mid.oldVisible === 'visible' && mid.newVisible === 'hidden' && mid.sameSize, sc);

    // 続けて 3 回渡す: 出るのは 1 回だけ・枠は 1 つ
    const nBefore = await shownCount(pg);
    await pg.evaluate(() => { const z = window.__z; z.pv.show(z.plan); z.pv.show(z.plan); z.pv.show(z.plan); });
    await waitShown(pg, nBefore + 1);
    await pg.evaluate(() => new Promise((r) => setTimeout(r, 400)));
    const rapid = await pg.evaluate(() => ({ shown: window.__z.events.filter((e) => e.type === 'shown').length, n: window.__z.host.querySelectorAll('iframe').length, st: window.__z.pv.state() }));
    ok('B 続けて 3 回渡しても、出るのは最後の 1 回・枠は 1 つ(前の作り直しを捨てる)', rapid.shown === nBefore + 1 && rapid.n === 1 && rapid.st.discarded >= 2 && !rapid.st.waiting, rapid);

    // サイトの中のリンク: 親がそのページに切りかえる。切りかえた先も、書き出しと同じ
    fr = await frameOf(pg);
    const n0 = await shownCount(pg);
    const href = await fr.evaluate(() => { const a = [...document.querySelectorAll('a[href]')].find((x) => /^[a-z0-9-]+\.html/.test(x.getAttribute('href')) && !x.getAttribute('href').startsWith('index.html')); if (a) a.click(); return a ? a.getAttribute('href') : null; });
    await waitShown(pg, n0 + 1);
    fr = await frameOf(pg);
    const linked = { href, page: await pg.evaluate(() => window.__z.pv.page()), last: await pg.evaluate(() => window.__z.events.slice(-2)), y: await fr.evaluate(() => scrollY) };
    const want = href ? refs.get(`cafe+|${href.split('#')[0]}|1280`) : null;
    const got = await measure(fr);
    ok(`B サイトの中のリンク(${href})で、そのページに切りかわる(上から出る)。中身は書き出しと同じ`, !!href && linked.page === href.split('#')[0] && linked.last[0].type === 'page' && linked.last[1].type === 'shown' && linked.y === 0 && !!want && same(want, got), { linked, 違い: want ? firstDiff(want, got) : null });

    await pg.evaluate(() => window.__z.pv.destroy());
    ok('B 片づけると、枠が 0 になる', (await pg.evaluate(() => window.__z.host.querySelectorAll('iframe').length)) === 0);
    await ctx.close();
  }

  // ---------- C. ネット版の作り ----------
  {
    const port = await freePort();
    const NET = `http://127.0.0.1:${port}`;
    const made = build({ origin: NET, outBase: path.join(TMP, 'net') });
    okiba = await startOkiba(made.中身, { port });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 844 }, reducedMotion: 'reduce' });
    await watch(ctx, [NET]);
    const pg = await ctx.newPage();
    listen(pg, 'C');
    const res = await pg.goto(`${NET}/v4/`);
    const pvRes = await ctx.request.get(`${NET}/pv.html`, { maxRedirects: 5 });
    ok('C ネット版の作り: /pv.html は /pv へ移り、枠の札で返る。親の画面の札の枠は同じ出どころと鍵の窓だけ', pvRes.url() === `${NET}/pv` && /sandbox allow-scripts$/.test(pvRes.headers()['content-security-policy'] || '') && /frame-src 'self' https:\/\/[a-z0-9.-]+;/.test(res.headers()['content-security-policy'] || ''), { url: pvRes.url(), pv: pvRes.headers()['content-security-policy'], v4: res.headers()['content-security-policy'] });
    const set = await pg.evaluate(SETUP, { template: 'cafe', page: 'index.html' });
    let fr = null;
    let got = null;
    if (set.ok) { await waitShown(pg, 1); fr = await frameOf(pg); got = await measure(fr); }
    const want = refs.get('cafe|index.html|1280');
    ok('C ネット版の作り: 枠が開き、テンプレート cafe が、PC 版の書き出しをそのまま開いた時と全部同じ(ネット版の口)', set.ok && set.mode === 'net' && !!got && same(want, got), set.ok ? (got ? firstDiff(want, got) : null) : set);
    if (fr) {
      const info = await fr.evaluate(async () => { const r = { origin: self.origin }; try { r.parentDoc = !!parent.document; } catch { r.parentDoc = false; } try { r.ls = !!localStorage; } catch { r.ls = false; } try { r.idb = !!indexedDB.open('x'); } catch { r.idb = false; } return r; });
      ok('C ネット版の作り: 枠の中から、親の画面・保存(作りかけの倉庫)に届かない', info.origin === 'null' && !info.parentDoc && !info.ls && !info.idb, info);
      await fr.evaluate(() => document.querySelector('a[href="menu.html"]').click());
      await waitShown(pg, 2);
      ok('C ネット版の作り: サイトの中のリンクで切りかわる', (await pg.evaluate(() => window.__z.pv.page())) === 'menu.html');
    }
    await ctx.close();
  }

  // ---------- D. スクロールバーが幅を取る Chrome ----------
  {
    let b2 = null;
    try { b2 = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] }); } catch { b2 = null; }
    if (!b2) ok('D スクロールバーの出る Chrome を起動できた', false, 'launch');
    else {
      try {
        const s = sites.find((x) => x.name === 'cafe+');
        for (const [dev, width] of [['phone', 390], ['tablet', 768]]) {
          const ctx = await b2.newContext({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
          await watch(ctx, [ORIGIN]);
          // 〔対照〕このChrome は、スクロールバーが幅を取る(書き出しをそのまま開くと、中の幅が画面の幅より小さい)
          const ref = await ctx.newPage();
          await ref.goto(pathToFileURL(path.join(s.dir, 'index.html')).href);
          await ref.waitForFunction(SETTLED, null, { timeout: 15000 });
          const bar = await ref.evaluate(() => innerWidth - document.documentElement.clientWidth);
          await ref.close();
          const pg = await ctx.newPage();
          listen(pg, `D ${dev}`);
          await pg.goto(`${ORIGIN}/v4/?site=${s.site.id}`);
          const set = await pg.evaluate(SETUP, { id: s.site.id, page: 'index.html', device: dev });
          await waitShown(pg, 1);
          let fr = await frameOf(pg);
          const got = await measure(fr);
          const size = () => fr.evaluate(() => ({ inner: innerWidth, client: document.documentElement.clientWidth, style: document.documentElement.getAttribute('style'), docH: document.documentElement.scrollHeight }));
          const a = await size();
          const want = refs.get(`cafe+|index.html|${width}`);
          ok(`D ${dev}(幅 ${width}): スクロールバーが幅を取る Chrome(${bar}px)でも、枠の中の幅は ${width} のまま(スクロールバーが幅を取らない)`, set.ok === true && bar > 0 && a.inner === width && a.client === width && a.docH > 844, { bar, a });
          ok(`D ${dev}(幅 ${width}): 見え方は、A で書き出しをそのまま開いた時(スクロールバーの出ない Chrome)と全部同じ`, !!want && same(want, got), want ? firstDiff(want, got) : null);
          // スクロールは今までどおり出来る(JS からも、マウスの車輪でも)。親もスクロールの場所を覚える
          await fr.evaluate(() => scrollTo({ left: 0, top: 300, behavior: 'instant' }));
          const y1 = await fr.evaluate(() => scrollY);
          await pg.mouse.move(Math.round(width / 2), 400);
          await pg.mouse.wheel(0, 240);
          await fr.waitForFunction(() => scrollY >= 500, null, { timeout: 5000 }).catch(() => {});
          const y2 = await fr.evaluate(() => Math.round(scrollY));
          await pg.waitForFunction((y) => window.__z.pv.scroll().y === y, y2, { timeout: 5000 }).catch(() => {});
          ok(`D ${dev}: スクロールは今までどおり出来る(JS で 300・車輪で ${y2})。親も場所を覚える`, y1 === 300 && y2 > 300 && (await pg.evaluate(() => window.__z.pv.scroll().y)) === y2, { y1, y2 });
          // 機械を PC に変える: 同じ枠のまま、スクロールバーが幅を取る(〔対照〕。PC の時は何も入れない)。戻すと、また取らない
          const n0 = await shownCount(pg);
          await pg.evaluate(() => window.__z.pv.setDevice('pc'));
          await fr.waitForFunction((w) => document.documentElement.clientWidth < w, width, { timeout: 5000 }).catch(() => {});
          const p = await size();
          await pg.evaluate((d) => window.__z.pv.setDevice(d), dev);
          await fr.waitForFunction((w) => document.documentElement.clientWidth === w, width, { timeout: 5000 }).catch(() => {});
          const q = await size();
          ok(`D ${dev} → PC → ${dev}: PC の時は入れない(中の幅 ${p.client}=スクロールバーの分だけ小さい・style 属性なし)。戻すと ${width}。枠は作り直さない`,
            p.client === width - bar && p.style === null && q.client === width && (await shownCount(pg)) === n0 && (await pg.evaluate(() => window.__z.host.querySelectorAll('iframe').length)) === 1, { p, q, bar });
          // 作り直した枠(直した時)にも入っている。スクロールの場所もそのまま
          await pg.evaluate(() => { const z = window.__z; z.pv.show(z.plan); });
          await waitShown(pg, n0 + 1);
          fr = await frameOf(pg);
          const r = { ...(await size()), y: await fr.evaluate(() => Math.round(scrollY)) };
          ok(`D ${dev}: 作り直した枠でも、中の幅は ${width}・スクロールの場所は前のまま(${y2})`, r.client === width && r.y === y2, r);
          await ctx.close();
        }
        { // PC の枠(はじめから PC): 何も入れない
          const ctx = await b2.newContext({ viewport: { width: 1280, height: 844 }, reducedMotion: 'reduce' });
          await watch(ctx, [ORIGIN]);
          const pg = await ctx.newPage();
          listen(pg, 'D pc');
          await pg.goto(`${ORIGIN}/v4/?site=${s.site.id}`);
          await pg.evaluate(SETUP, { id: s.site.id, page: 'index.html' });
          await waitShown(pg, 1);
          const fr = await frameOf(pg);
          await measure(fr);
          const a = await fr.evaluate(() => ({ inner: innerWidth, client: document.documentElement.clientWidth, style: document.documentElement.getAttribute('style') }));
          ok('D PC の枠: 何も入れない(本物の PC と同じく、スクロールバーが幅を取る)', a.inner === 1280 && a.client < 1280 && a.style === null, a);
          await ctx.close();
        }
      } finally { await b2.close().catch(() => {}); }
    }
  }

  ok('止められた物(札)・枠の係のエラーが 0 件', blockedByCsp.length === 0, blockedByCsp.slice(0, 5));
  ok('外へ行こうとした頼みが 0 件', outward.length === 0, outward.slice(0, 5));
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
