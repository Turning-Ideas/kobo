// W23 の台本: はじめの画面(public/v4/start.js)。設計書 第 4 版 7-3 の W23-1。
// 動かし方: node tests/v4-start-browser.mjs            (本物の Chrome。画面撮りは 出力/_tmp/v4-start/)
//           node tests/v4-start-browser.mjs --no-browser (ブラウザなし。サーバーの口と配り物だけを確かめる)
// この PC の中(127.0.0.1)だけ・空き番号(0 番)・外へは通信しない。8830・4800・4801・4910・8765・8820・8770 には触れない。
// 書き先: 出力/_tmp/v4start-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-start/(画面撮り)・出力/_tmp/v4-start-browser-result.json
// テンプレートの本物はまだ無いので、にせのテンプレート 5 つを台本の中で作る(public/ の写しの templates/ に。tests/templates-open.test.mjs の作り方と同じ)。
//
// 見る事(W23-1):
//  1. カードが 6 枚(空白+5)・名前は words.mjs の物・見本の絵が出る
//  2. 5 枚それぞれを押すと、テンプレートの写しが新しいサイトとして開く(id・名前・日時などを除いて差 0)。空白は空のサイトが開く
//  3. 画面の字が、words.mjs の物と使う人の字(サイトの名前・日時・数)だけ=説明の文 0
//  4. 作ったサイトのカードから開ける・控えから開ける・こわれた行が出る
//  5. テンプレートが 0 個なら、空白のカードだけ(作ったサイトも 0 なら下の欄は出ない)
//  6. 幅 1280 と 1024 で、横のはみ出し 0・字 14px 以上・押す所 44px 以上
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { stripMeta } from '../lib/strip-meta.mjs';
import { newSite, newElement, checkSite } from '../public/shared/model.mjs';
import { NAMES, NOTICES } from '../public/v4/words.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', 'v4start-' + process.pid);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-start');
const NO_BROWSER = process.argv.includes('--no-browser');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {} };
const ok = (name, pass, detail) => { R.項目[name] = Object.assign({ pass: !!pass }, detail); console.log(pass ? '○' : '×', name, JSON.stringify(detail)); };

const TPL = [ // [id, words のキー, にせのサイトの名前, 見本の色]
  ['cafe', 'tplCafe', 'にせの喫茶店', [150, 90, 60]],
  ['shop', 'tplShop', 'にせのお店', [60, 130, 150]],
  ['product', 'tplProduct', 'にせの商品', [120, 150, 60]],
  ['profile', 'tplProfile', 'にせの自己紹介', [150, 60, 120]],
  ['event', 'tplEvent', 'にせのイベント', [90, 60, 150]],
  ['wire-works', 'wireWorks', 'にせの作品集', [120, 120, 120]],
  ['wire-corp', 'wireCorp', 'にせの会社', [140, 140, 140]],
  ['wire-blog', 'wireBlog', 'にせのブログ', [160, 160, 160]],
];
const SAMPLE = '見本.png';

// ---------- 絵(PNG)を作る ----------
const CRC_T = (() => { const t = []; for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t.push(c >>> 0); } return t; })();
const crc = (b) => { let c = 0xFFFFFFFF; for (const x of b) c = CRC_T[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const pchunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, c]);
};
function solidPng(w, h, [r, g, b]) { // 1 色の正しい PNG(各行の頭の 1 バイトは 0=フィルターなし)
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { const o = y * (w * 3 + 1); raw[o] = 0; for (let x = 0; x < w; x++) { raw[o + 1 + x * 3] = r; raw[o + 2 + x * 3] = g; raw[o + 3 + x * 3] = b; } }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), pchunk('IHDR', ihdr), pchunk('IDAT', zlib.deflateSync(raw)), pchunk('IEND', Buffer.alloc(0))]);
}

// にせのテンプレート 1 つ(絵 1 枚)を dir/<id>/ に作る。戻り=その site.json の中身
function makeTemplate(dir, id, siteName, color) {
  const td = path.join(dir, id);
  fs.mkdirSync(path.join(td, '絵'), { recursive: true });
  const site = newSite(siteName, { now: '2026-01-01T00:00:00.000Z' });
  const buf = solidPng(8, 6, color);
  const s = stripMeta(buf);
  site.絵 = [{ id: 'a1', ファイル: `a1.${s.ext}`, 種類: s.type, 横: s.width, 縦: s.height, バイト: s.data.length, 元の名前: '見本1.png', 隠す: false, 向き: s.orientation }];
  fs.writeFileSync(path.join(td, '絵', site.絵[0].ファイル), buf);
  const root = site.ページ[0].中身;
  const t1 = newElement(site, 'text'); t1.中身.字 = siteName;
  root.子.push(t1);
  const p1 = newElement({ ...site, ページ: [{ ...site.ページ[0], 中身: root }] }, 'image'); p1.中身.絵 = 'a1';
  root.子.push(p1);
  assert.equal(checkSite(site).ok, true, JSON.stringify(checkSite(site).errors));
  fs.writeFileSync(path.join(td, 'site.json'), JSON.stringify(site, null, 2));
  fs.writeFileSync(path.join(td, SAMPLE), solidPng(320, 200, color));
  return site;
}
const STRIP_KEYS = ['id', '名前', '作った日時', '保存した日時', '保存の番号', '元のテンプレート'];
const strip = (s) => { const c = JSON.parse(JSON.stringify(s)); for (const k of STRIP_KEYS) delete c[k]; return c; };
const sameShape = (a, b) => { try { assert.deepStrictEqual(strip(a), strip(b)); return true; } catch { return false; } };

// ---------- サーバーの口(Node から。同じ出どころの印をつける) ----------
function req(port, { method = 'GET', path: p = '/', body } = {}) {
  return new Promise((resolve, reject) => {
    const headers = { Host: `127.0.0.1:${port}` };
    if (body !== undefined) Object.assign(headers, { 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${port}`, 'Sec-Fetch-Site': 'same-origin' });
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { const buf = Buffer.concat(chunks); resolve({ status: res.statusCode, headers: res.headers, buf, text: buf.toString('utf8') }); });
    });
    r.on('error', reject);
    if (body !== undefined) r.write(JSON.stringify(body));
    r.end();
  });
}
const jsonOf = (r) => { try { return JSON.parse(r.text); } catch { return null; } };

// ---------- 画面(本物の Chrome)。書き方は tests/v4-shell-browser.mjs と同じ ----------
function makeListener(sessionId, errors, notFound) {
  const reqs = new Map();
  return (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Network.requestWillBeSent') reqs.set(p.requestId, p.request.url);
    else if (m.method === 'Network.loadingFailed') { if (p.errorText !== 'net::ERR_ABORTED') errors.push('失敗 ' + reqs.get(p.requestId) + ' ' + p.errorText); }
    else if (m.method === 'Network.responseReceived' && p.response.status >= 400) {
      if (!p.response.url.endsWith('favicon.ico')) notFound.push(p.response.status + ' ' + p.response.url);
    } else if (m.method === 'Log.entryAdded' && p.entry.level === 'error') {
      const tx = p.entry.text || '';
      if (!tx.startsWith('Failed to load resource')) errors.push('ログ ' + tx.slice(0, 160));
    } else if (m.method === 'Runtime.exceptionThrown') {
      const d = p.exceptionDetails;
      const ex = d.exception || {};
      errors.push('例外 ' + (d.text || '') + ' ' + (ex.description || '').slice(0, 120));
    }
  };
}
async function openPage(cdp, url, w, h) {
  const t = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const a = await cdp.send('Target.attachToTarget', { targetId: t.targetId, flatten: true });
  const sessionId = a.sessionId;
  const S = (m, p) => cdp.send(m, p, sessionId);
  const errors = [], notFound = [];
  const hnd = makeListener(sessionId, errors, notFound);
  cdp.handlers.push(hnd);
  for (const d of ['Page', 'Runtime', 'Network', 'Log']) await S(d + '.enable');
  await S('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setFocusEmulationEnabled', { enabled: true });
  await S('Page.navigate', { url });
  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r.result.value;
  };
  const waitFor = async (expr, ms = 8000) => { // 時間でなく、状態を待つ
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      try { if (await ev(expr)) return true; } catch (e) { /* まだ */ }
      await sleep(120);
    }
    return false;
  };
  const shot = async (file) => {
    const r = await S('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  };
  const close = async () => {
    cdp.handlers.splice(cdp.handlers.indexOf(hnd), 1);
    try { await cdp.send('Target.closeTarget', { targetId: t.targetId }); } catch (e) { /* 閉じた */ }
  };
  return { ev, waitFor, shot, close, errors, notFound };
}
function inPage(fn, ...args) { return '(' + fn.toString() + ').apply(null,' + JSON.stringify(args) + ')'; }
const call = async (pg, fn, ...args) => JSON.parse(await pg.ev('JSON.stringify(' + inPage(fn, ...args) + ')'));

// 画面の中で動かす小さな関数
const Q_CARDS = () => [...document.querySelectorAll('#v4-start [data-card]')].map((b) => b.getAttribute('data-card'));
const Q_CARD_NAMES = () => [...document.querySelectorAll('#v4-start [data-card] .v4-card-name')].map((e) => e.textContent);
const Q_IMGS = () => [...document.querySelectorAll('#v4-start img.v4-card-img')].map((i) => i.complete && i.naturalWidth > 0);
const Q_SITES_SHOWN = () => document.querySelectorAll('#v4-start .v4-site').length;
const Q_TEXTS = () => { // 見えている字を全部(隠れた物は数えない)
  const root = document.getElementById('v4-start');
  const out = [];
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const n = w.currentNode;
    const t = n.textContent.trim();
    if (!t) continue;
    const p = n.parentElement;
    if (!p || p.closest('[hidden]') || getComputedStyle(p).display === 'none') continue;
    out.push(t);
  }
  return out;
};
const Q_SIZES = () => { // 字 14px 未満・押す所 44px 未満
  const root = document.getElementById('v4-start');
  const bad = [];
  for (const e of root.querySelectorAll('*')) {
    const r = e.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) {
      const fs = parseFloat(getComputedStyle(e).fontSize);
      if (fs < 14) bad.push('字 ' + e.className + ' ' + fs);
    }
    if (e.matches('button,a[href]') && (r.width < 44 || r.height < 44)) bad.push('押す所 ' + e.className + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
  }
  return bad;
};
const Q_HSCROLL = () => {
  const root = document.getElementById('v4-start');
  return { 横の広さ: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth), 窓: innerWidth, 中の広さ: root ? root.scrollWidth : -1, 中の窓: root ? root.clientWidth : -1 };
};
const EDITOR_UP = '!!document.querySelector(\'[data-v4="screen"]\') && !document.getElementById("v4-start") && location.search.indexOf("site=") >= 0';
const siteIdOf = (pg) => pg.ev('new URLSearchParams(location.search).get("site")');
const readSiteFile = (app, id) => { try { return JSON.parse(fs.readFileSync(app.store.siteFile(id), 'utf8')); } catch { return null; } };

const DATE_TEXT = /^\d\d\/\d\d \d\d:\d\d$/;
function textAudit(texts, userStrings) {
  const words = new Set([...Object.values(NAMES), ...Object.values(NOTICES)]);
  const users = new Set(userStrings);
  return texts.filter((t) => !(words.has(t) || users.has(t) || DATE_TEXT.test(t) || /^\d+$/.test(t)));
}

async function startServer(label, { withTemplates }) {
  const pub = path.join(TMP, label + '-pub');
  fs.cpSync(path.join(ROOT, 'public'), pub, { recursive: true, filter: (src) => path.relative(path.join(ROOT, 'public'), src) !== 'templates' }); // 本物のテンプレートが入っても、台本は台本のにせの物だけ使う
  const tpls = {};
  fs.mkdirSync(path.join(pub, 'templates'), { recursive: true });
  if (withTemplates) for (const [id, , nm, color] of TPL) tpls[id] = makeTemplate(path.join(pub, 'templates'), id, nm, color);
  const app = await start({ port: 0, outDir: path.join(TMP, label + '-out'), publicDir: pub, backupEveryMs: 0 });
  return { app, base: 'http://127.0.0.1:' + app.port, tpls };
}

// ---------- ブラウザなし: 口と配り物 ----------
async function httpChecks() {
  const { app, tpls } = await startServer('http', { withTemplates: true });
  try {
    const list = jsonOf(await req(app.port, { path: '/api/templates' }));
    ok('W23-0a 一覧の口が 5 つ返す', list && list.ok && list.テンプレート.map((x) => x.名前).join() === TPL.map((x) => x[0]).join(), { 返事: list && list.テンプレート && list.テンプレート.length });
    const img = await req(app.port, { path: '/templates/cafe/' + encodeURIComponent(SAMPLE) });
    ok('W23-0b 見本の絵が配られる(image/png)', img.status === 200 && /image\/png/.test(img.headers['content-type'] || ''), { status: img.status, 型: img.headers['content-type'] });
    const files = await Promise.all(['/v4/start.js', '/v4/start.css'].map((p) => req(app.port, { path: p })));
    ok('W23-0c start.js と start.css が配られる', files.every((f) => f.status === 200), { status: files.map((f) => f.status) });
    const diffs = [];
    for (const [id] of TPL) {
      const r = await req(app.port, { method: 'POST', path: '/api/templates/open', body: { テンプレート: id } });
      const b = jsonOf(r);
      const disk = b && b.サイト ? readSiteFile(app, b.サイト.id) : null;
      if (r.status !== 201 || !disk || !sameShape(disk, tpls[id]) || disk.元のテンプレート !== id) diffs.push(id);
    }
    ok('W23-0d 5 つとも、開くと写しができる(差 0)', diffs.length === 0, { 差のある物: diffs });
  } finally { await app.stop(); }
}

// ---------- 画面: 5 つあるとき ----------
async function withTemplates(cdp) {
  const { app, base, tpls } = await startServer('five', { withTemplates: true });
  try {
    const S1 = app.store.createSite('作った店').site.id;
    const S2 = app.store.createSite('こわれた').site.id;
    fs.writeFileSync(app.store.siteFile(S2), '{こわれた');
    await req(app.port, { method: 'POST', path: `/api/sites/${S1}/opened`, body: {} }); // 控えを 1 つ作る

    // --- 幅 1280: 並び・字・大きさ・はみ出し ---
    let pg = await openPage(cdp, base + '/v4/', 1280, 800);
    const up = await pg.waitFor('document.querySelectorAll("#v4-start [data-card]").length === 9 && document.querySelectorAll("#v4-start .v4-site").length === 2');
    const cards = up ? await call(pg, Q_CARDS) : [];
    const names = up ? await call(pg, Q_CARD_NAMES) : [];
    const wantNames = [NAMES.blank, ...TPL.map((t) => NAMES[t[1]])];
    const imgsOk = await pg.waitFor('[...document.querySelectorAll("#v4-start img.v4-card-img")].length === 8 && [...document.querySelectorAll("#v4-start img.v4-card-img")].every((i) => i.complete && i.naturalWidth > 0)');
    ok('W23-1a カードが 9 枚(空白+テンプレート 5+ワイヤーフレーム 3)・名前は words.mjs の物・見本の絵が 8 枚出る', up && cards.length === 9 && cards.join() === ['blank', ...TPL.map((t) => t[0])].join() && names.join('|') === wantNames.join('|') && imgsOk,
      { 画面が出た: up, カード: cards, 名前: names, 絵が出た: imgsOk });
    // ワイヤーフレームは 2 つ目の組(見出し+カード 3 枚)に入る(設計書_ワイヤーフレーム.md 5 の 2)
    const wire = up ? JSON.parse(await pg.ev(`JSON.stringify((() => { const ul = document.querySelector('#v4-start [data-v4="start-wire"]'); const h = ul && ul.previousElementSibling; return { ids: ul ? [...ul.querySelectorAll('[data-card]')].map((b) => b.getAttribute('data-card')) : [], head: h && !h.hidden ? h.textContent : "" }; })())`)) : null;
    ok('W23-1a2 ワイヤーフレームの組: 見出しが出て、カード 3 枚(作品集・会社・ブログ)がその組に入る', !!wire && wire.ids.join() === 'wire-works,wire-corp,wire-blog' && wire.head === NOTICES.wireHead, { 組: wire });
    const texts = up ? await call(pg, Q_TEXTS) : [];
    const extra = textAudit(texts, ['作った店']);
    ok('W23-1b 画面の字が、words.mjs の物と使う人の字だけ(説明の文 0)', up && texts.length > 0 && extra.length === 0, { 字の数: texts.length, 外の字: extra.slice(0, 5) });
    const sizes = up ? await call(pg, Q_SIZES) : ['画面が出ていない'];
    const hs = await call(pg, Q_HSCROLL);
    await pg.shot(path.join(SHOT, 'w1280-テンプレート5つ.png'));
    ok('W23-1c 幅 1280: 横のはみ出し 0・字 14px 以上・押す所 44px 以上', up && sizes.length === 0 && hs.横の広さ <= hs.窓 && hs.中の広さ <= hs.中の窓, { 大きさの外: sizes.slice(0, 5), はみ出し: hs });
    const rows = up ? await pg.ev('[...document.querySelectorAll("#v4-start .v4-site")].map((li) => li.querySelector("a[data-site]") ? "open" : "bad").sort().join()') : '';
    ok('W23-1d 作ったサイトのカード 2 枚(開ける物・こわれた物。並びは番号順)', rows === 'bad,open', { 行: rows });
    const badTitle = up ? await pg.ev('[...document.querySelectorAll("#v4-start .v4-site-bad")].map((p) => p.getAttribute("title")).join("|")') : '';
    ok('W25-軽4 こわれたサイトの title は、サーバーの理由の字でなく、短い決まった文(開けません)', badTitle === '開けません', { title: badTitle });
    const err1 = pg.errors.concat(pg.notFound);
    await pg.close();

    // --- 5 枚とも、押すと写しが開く ---
    const bad = [];
    const shown = {};
    for (const [id] of TPL) {
      pg = await openPage(cdp, base + '/v4/', 1280, 800);
      const ready = await pg.waitFor(`!!document.querySelector('#v4-start [data-card="${id}"]')`);
      if (ready) await pg.ev(`document.querySelector('#v4-start [data-card="${id}"]').click()`);
      const opened = ready && await pg.waitFor(EDITOR_UP, 10000);
      const nid = opened ? await siteIdOf(pg) : null;
      const disk = nid ? readSiteFile(app, nid) : null;
      if (!opened || !disk || !sameShape(disk, tpls[id]) || disk.元のテンプレート !== id || disk.名前 !== tpls[id].名前) bad.push(id);
      shown[id] = !!nid;
      if (id === 'cafe' && opened) await pg.shot(path.join(SHOT, 'w1280-写しが開いた.png'));
      await pg.close();
    }
    ok('W23-1e 5 枚を押すと、テンプレートの写しが新しいサイトとして開く(差 0)', bad.length === 0, { 開かなかった物: bad, 開いた: shown });

    // --- 空白: 空のサイトが開く ---
    pg = await openPage(cdp, base + '/v4/', 1280, 800);
    await pg.waitFor('!!document.querySelector("#v4-start [data-card=blank]")');
    await pg.ev('document.querySelector("#v4-start [data-card=blank]").click()');
    const bUp = await pg.waitFor(EDITOR_UP, 10000);
    const bid = bUp ? await siteIdOf(pg) : null;
    const bs = bid ? readSiteFile(app, bid) : null;
    ok('W23-1f 空白を押すと、空のサイトが開く', !!bs && bs.名前 === NAMES.newSite && bs.ページ.length === 1 && bs.ページ[0].中身.子.length === 0 && !bs.元のテンプレート, { 開いた: bUp, 名前: bs && bs.名前 });
    await pg.close();

    // --- 作ったサイトのカードから開ける ---
    pg = await openPage(cdp, base + '/v4/', 1280, 800);
    await pg.waitFor(`!!document.querySelector('#v4-start a[data-site="${S1}"]')`);
    await pg.ev(`document.querySelector('#v4-start a[data-site="${S1}"]').click()`);
    const sUp = await pg.waitFor(EDITOR_UP, 10000);
    const sid = sUp ? await siteIdOf(pg) : null;
    ok('W23-1g 作ったサイトのカードを押すと、そのサイトが開く', sUp && sid === S1, { 開いた番号が同じ: sid === S1 });
    await pg.close();

    // --- 控えから開く(新しいサイトとして開く。元は変わらない) ---
    const before = fs.readFileSync(app.store.siteFile(S1), 'utf8');
    pg = await openPage(cdp, base + '/v4/', 1280, 800);
    await pg.waitFor(`!!document.querySelector('#v4-start [data-backup-of="${S1}"]')`);
    await pg.ev(`document.querySelector('#v4-start [data-backup-of="${S1}"]').click()`);
    const items = await pg.waitFor('document.querySelectorAll("#v4-start .v4-bk-item").length >= 1');
    await pg.shot(path.join(SHOT, 'w1280-控えを開いた.png'));
    if (items) await pg.ev('document.querySelector("#v4-start .v4-bk-item:not(:disabled)").click()');
    const kUp = items && await pg.waitFor(EDITOR_UP, 10000);
    const kid = kUp ? await siteIdOf(pg) : null;
    const kdisk = kid ? readSiteFile(app, kid) : null;
    ok('W23-1h 控えから開くと新しいサイトが開く・元は変わらない', !!kdisk && kid !== S1 && fs.readFileSync(app.store.siteFile(S1), 'utf8') === before, { 控えが出た: items, 開いた: kUp });
    await pg.close();

    // --- こわれたサイトの控えの口を開いても、画面が壊れない ---
    pg = await openPage(cdp, base + '/v4/', 1280, 800);
    await pg.waitFor(`!!document.querySelector('#v4-start [data-backup-of="${S2}"]')`);
    await pg.ev(`document.querySelector('#v4-start [data-backup-of="${S2}"]').click()`);
    const panelOk = await pg.waitFor('(!document.querySelector("#v4-start [data-v4=start-backups]").hidden) && (document.querySelectorAll("#v4-start .v4-bk-item").length >= 1 || !!document.querySelector("#v4-start .v4-bk-msg:not([hidden])"))');
    ok('W23-1i こわれたサイトの「控えから開く」を押すと、控えの欄か知らせが出る', panelOk, {});
    await pg.close();

    // --- 幅 1024 ---
    pg = await openPage(cdp, base + '/v4/', 1024, 768);
    const up2 = await pg.waitFor('document.querySelectorAll("#v4-start [data-card]").length === 9 && document.querySelectorAll("#v4-start .v4-site").length >= 2');
    const sizes2 = up2 ? await call(pg, Q_SIZES) : ['画面が出ていない'];
    const hs2 = await call(pg, Q_HSCROLL);
    await pg.shot(path.join(SHOT, 'w1024-テンプレート5つ.png'));
    ok('W23-1j 幅 1024: カード 9 枚・横のはみ出し 0・字 14px 以上・押す所 44px 以上', up2 && sizes2.length === 0 && hs2.横の広さ <= hs2.窓 && hs2.中の広さ <= hs2.中の窓, { 大きさの外: sizes2.slice(0, 5), はみ出し: hs2 });
    const err2 = pg.errors.concat(pg.notFound);
    await pg.close();
    ok('W23-1k エラーの記録 0・404 の記録 0(読み込み)', err1.length === 0 && err2.length === 0 && bad.length === 0, { 幅1280: err1.slice(0, 3), 幅1024: err2.slice(0, 3) });
  } finally { await app.stop(); }
}

// ---------- 画面: テンプレート 0 個・サイト 0 個 ----------
async function withoutTemplates(cdp) {
  const { app, base } = await startServer('zero', { withTemplates: false });
  try {
    const pg = await openPage(cdp, base + '/v4/', 1280, 800);
    const up = await pg.waitFor('document.querySelectorAll("#v4-start [data-card]").length >= 1');
    await sleep(700); // 一覧の返事を待つ(空の時は、出る物が無いので、状態では待てない)
    const cards = up ? await call(pg, Q_CARDS) : [];
    const sitesHidden = up ? await pg.ev('getComputedStyle(document.querySelector("#v4-start .v4-start-sites")).display === "none"') : false;
    const msgHidden = up ? await pg.ev('document.querySelector("#v4-start .v4-start-msg").hidden') : false;
    const hs = await call(pg, Q_HSCROLL);
    await pg.shot(path.join(SHOT, 'w1280-テンプレート0個.png'));
    ok('W23-1l テンプレート 0 個・サイト 0 個: 空白のカードだけ・下の欄と知らせは出ない・はみ出し 0',
      cards.join() === 'blank' && sitesHidden && msgHidden && hs.横の広さ <= hs.窓 && pg.errors.length === 0, { カード: cards, 下の欄が隠れている: sitesHidden, 知らせが隠れている: msgHidden, エラー: pg.errors.slice(0, 3) });
    await pg.close();
  } finally { await app.stop(); }
}

async function main() {
  await httpChecks();
  if (NO_BROWSER) return;
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    await withTemplates(br.cdp);
    await withoutTemplates(br.cdp);
  } finally {
    if (br) await closeBrowser(br);
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-start-browser-result.json'), JSON.stringify(R, null, 2));
  const opt = { workDir: ROOT, maxEntries: 5000 };
  for (let i = 0; i < 4; i++) {
    try { safeCleanTmp(TMP, opt); break; } catch (e) { if (i === 3) console.log('掃除できませんでした(あとで片づけてください): ' + TMP); else await sleep(2500); }
  }
  const items = Object.values(R.項目);
  const bad = items.filter((x) => !x.pass).length;
  console.log('\n通った ' + (items.length - bad) + ' / 全部 ' + items.length);
  process.exit(code || (bad ? 1 : 0));
}
main().then(() => finish(0), (e) => { console.log('× 台本が止まった ' + String((e && e.message) || e).slice(0, 200)); finish(1); });
