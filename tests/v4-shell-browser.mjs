// W4 が通す「骨組み」の台本(設計書 第 4 版 7-3 の W4-1〜W4-4)。W0 で試験係が先に書いた物。W4 は書きかえない。
// 今は public/v4/ が無いので、動かすと × になるのが正しい(W4 が作ると ○ になる)。
// 動かし方: node tests/v4-shell-browser.mjs
// この PC の中(127.0.0.1)だけ・空き番号・外へは通信しない。8830・4800・4801・4910・8765・8820・8770 には触れない。
// 書き先: 出力/_tmp/v4shell-<pid>/(一時・終わりに掃除)・出力/試し/v4-shell/(画面撮り)・出力/_tmp/v4-shell-browser-result.json
//
// 【W4 が守る約束(この台本が見る所)】設計書に名前が無い所は、この約束で決める。
//  1. 開く道: /v4/?site=<サイトの id>(/v4/ は index.html に当たる)
//  2. 次の印を、それぞれ 1 つだけ付ける(属性 data-v4 の値): rail=左の帯 / top=上の帯 / left=左の欄 / right=右の欄 /
//     stage=真ん中の灰色の地 / screen=その中の白い画面(PC 幅を縮めて見せる所) / plus=空のページの大きな「+」
//  3. 欄が「閉じている」=印の物があって、幅が 0(display:none でもよい)。印の物が無いのは「閉じている」に数えない。
//  4. 白い画面の割合 = screen の幅 ÷(窓の幅 − rail の幅)。幅 1280 で 0.90 以上。
//  5. 部品の一覧: public/v4/parts.mjs が、名前の並び(文字の配列)を PARTS(または default)で出す。名前は /v4/ からの道。
//     骨組みは、並びの順に 1 つずつ読み込み、無いファイルは飛ばす。読み込めた部品は window.__v4loaded に名前を足す
//     (この台本が作る部品のファイルが足す。骨組みは足さない)。
//  6. 大きな「+」は、ページに物が 1 つも無い時だけ出す(物が入ると、要素ごと無いか display:none)。
//  7. 押す所=button・[role=button]・a[href]・input・select・summary。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', 'v4shell-' + process.pid);
const SHOT = path.join(ROOT, '出力', '試し', 'v4-shell');
// 台本の自己確かめ用: 環境変数 V4_TEST_PUBLIC で、見る public/ を 出力/_tmp/ の下の物に変えられる(にせの骨組みで台本そのものを確かめるため)
const PUB_SRC = process.env.V4_TEST_PUBLIC && path.resolve(process.env.V4_TEST_PUBLIC).startsWith(path.join(ROOT, '出力', '_tmp') + path.sep) ? path.resolve(process.env.V4_TEST_PUBLIC) : path.join(ROOT, 'public');
const REAL_V4 = path.join(PUB_SRC, 'v4');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {} };
const ok = (name, pass, detail) => { R.項目[name] = Object.assign({ pass: !!pass }, detail); console.log(pass ? '○' : '×', name, JSON.stringify(detail)); };
const PART_NAMES = [];
for (let i = 1; i <= 20; i++) PART_NAMES.push('part' + String(i).padStart(2, '0') + '.js');

// ---------- ページを開く(窓の大きさを決めて、エラーの記録を集める) ----------
function makeListener(sessionId, errors, notFound) {
  const reqs = new Map();
  return (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Network.requestWillBeSent') reqs.set(p.requestId, p.request.url);
    else if (m.method === 'Network.loadingFailed') errors.push('失敗 ' + reqs.get(p.requestId) + ' ' + p.errorText);
    else if (m.method === 'Network.responseReceived' && p.response.status >= 400) {
      if (!p.response.url.endsWith('favicon.ico')) notFound.push(p.response.status + ' ' + p.response.url);
    }
    else if (m.method === 'Log.entryAdded' && p.entry.level === 'error') {
      const tx = p.entry.text || '';
      if (!tx.startsWith('Failed to load resource')) errors.push('ログ ' + tx.slice(0, 160));
    }
    else if (m.method === 'Runtime.exceptionThrown') {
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
  const waitFor = async (expr, ms = 6000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      try { if (await ev(expr)) return true; } catch (e) { /* まだ */ }
      await sleep(150);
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

// ---------- 画面の中で動かす小さな関数(文字にして送る) ----------
function inPage(fn, ...args) { return '(' + fn.toString() + ').apply(null,' + JSON.stringify(args) + ')'; }
const Q_ALL = () => {
  const out = {};
  for (const k of ['rail', 'top', 'left', 'right', 'stage', 'screen', 'plus']) {
    const all = document.querySelectorAll('[data-v4="' + k + '"]');
    if (all.length === 0) { out[k] = { 有る: false, 数: 0 }; continue; }
    const e = all[0], r = e.getBoundingClientRect(), hidden = getComputedStyle(e).display === 'none';
    out[k] = { 有る: true, 数: all.length, x: r.left, y: r.top, w: hidden ? 0 : r.width, h: hidden ? 0 : r.height };
  }
  out.窓 = { w: innerWidth, h: innerHeight, 横の広さ: Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0) };
  return out;
};
const Q_FIRST_RAIL = () => {
  const b = document.querySelector('[data-v4="rail"] button,[data-v4="rail"] [role=button]');
  if (b) b.click();
  return !!b;
};
const Q_RAILCOUNT = () => document.querySelectorAll('[data-v4="rail"] button,[data-v4="rail"] [role=button]').length;
const Q_LOADED = () => window.__v4loaded || [];
const call = async (pg, fn, ...args) => JSON.parse(await pg.ev('JSON.stringify(' + inPage(fn, ...args) + ')'));
function overlap(a, b) {
  if (!a || !b || !a.有る || !b.有る || a.w <= 0 || b.w <= 0) return 0;
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0.5 && h > 0.5 ? Math.round(w * h) : 0;
}
const HIT_SEL = ['rail', 'top', 'left', 'right'].map((k) => '[data-v4="' + k + '"] :is(button,[role=button],a[href],input,select,summary)').join(',');
const Q_HIT = (selector) => {
  const bad = [];
  let count = 0;
  for (const el of document.querySelectorAll(selector)) {
    // 欄の中でスクロールしないと見えない物(第 4 版 10 章でひな形 9 枚を足し、1024×768 では足す欄の下が見えない)は、欄の中でスクロールしてから見る(重なりは今までどおり落ちる)
    for (let p = el.parentElement; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (/(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight) {
        const pr = p.getBoundingClientRect(), er = el.getBoundingClientRect();
        if (er.top < pr.top || er.bottom > pr.bottom) el.scrollIntoView({ block: 'nearest' });
        break;
      }
    }
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    count++;
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!(hit === el || el.contains(hit))) bad.push(el.getAttribute('title') || el.tagName);
  }
  return { 押す所の数: count, 重なって押せない: bad.slice(0, 8), 重なり数: bad.length };
};

// ---------- サイトを作る(サーバーの保存の入れものに、直接書く) ----------
function makeSite(app, name, withItems) {
  const made = app.store.createSite(name);
  if (!withItems) return made.site.id;
  const file = path.join(app.store.siteDir(made.site.id), 'site.json');
  const site = JSON.parse(fs.readFileSync(file, 'utf8'));
  site.ページ[0].中身.子 = [{ id: 'e2', 種類: 'text', 中身: { 字: 'こんにちは', 見出しの段: 'p' } }];
  fs.writeFileSync(file, JSON.stringify(site));
  return made.site.id;
}
const SHELL_UP = inPage(() => !!document.querySelector('[data-v4="screen"]'));
async function openShell(cdp, base, id, w, h) {
  const pg = await openPage(cdp, base + '/v4/?site=' + id, w, h);
  await pg.waitFor(SHELL_UP, 6000);
  await sleep(900);
  return pg;
}

// ---------- W4-1: 開いた時、両方の欄が閉じていて、白い画面が広い ----------
async function w41(cdp, base, ids) {
  const pg = await openShell(cdp, base, ids.E, 1280, 800);
  const q = await call(pg, Q_ALL);
  await pg.shot(path.join(SHOT, 'w1280-閉じた形.png'));
  const errs = pg.errors.slice();
  await pg.close();
  const marks = ['rail', 'top', 'left', 'right', 'stage', 'screen'];
  const missing = marks.filter((k) => !q[k].有る || q[k].数 !== 1);
  const ratio = q.screen.有る ? q.screen.w / (q.窓.w - (q.rail.有る ? q.rail.w : 0)) : 0;
  const closed = q.left.有る && q.right.有る && q.left.w === 0 && q.right.w === 0;
  ok('W4-1 開いた時に右の欄と左の欄が閉じている・白い画面が 90% 以上(幅 1280)', missing.length === 0 && closed && ratio >= 0.9,
    { 印の無い物か数が違う物: missing, 左の欄の幅: q.left.w, 右の欄の幅: q.right.w, 白い画面の割合: Math.round(ratio * 1000) / 1000, 白い画面の幅: q.screen.w, 帯の幅: q.rail.w, エラー: errs.slice(0, 3) });
}

// ---------- W4-3: 空のページの時だけ大きな「+」 ----------
async function w43(cdp, base, ids) {
  const res = {};
  for (const k of ['E', 'F']) {
    const pg = await openShell(cdp, base, ids[k], 1280, 800);
    res[k] = await call(pg, Q_ALL);
    if (k === 'F') await pg.shot(path.join(SHOT, 'w1280-物が入った形.png'));
    await pg.close();
  }
  const p = res.E.plus, s = res.E.screen;
  const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
  const inside = s.有る && cx >= s.x && cx <= s.x + s.w && cy >= s.y && cy <= s.y + s.h;
  const emptyOk = p.有る && p.数 === 1 && p.w >= 40 && p.h >= 40 && inside;
  const filledOk = !res.F.plus.有る || res.F.plus.w === 0;
  ok('W4-3 空のページの時だけ大きな「+」・物が入ると消える', emptyOk && filledOk,
    { 空のページ: { 有る: p.有る, 幅: p.w, 高さ: p.h, 白い画面の中: inside }, 物が入ったページ: { 有る: res.F.plus.有る, 幅: res.F.plus.w } });
}

// ---------- W4-4: 幅 1024 でも欄が重ならず押せる(閉じた形と、左の欄を開いた形) ----------
function judge4(q, hit) {
  const names = ['rail', 'top', 'left', 'right'];
  let pairs = 0;
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) pairs += overlap(q[names[i]], q[names[j]]);
  return { 重なる面: pairs, 押せない数: hit.重なり数, 押す所の数: hit.押す所の数, 横のはみ出し: Math.max(0, q.窓.横の広さ - q.窓.w) };
}
async function w44(cdp, base, ids) {
  const pg = await openShell(cdp, base, ids.E, 1024, 768);
  const closedQ = await call(pg, Q_ALL);
  const closedHit = await call(pg, Q_HIT, HIT_SEL);
  await pg.shot(path.join(SHOT, 'w1024-閉じた形.png'));
  const railN = await call(pg, Q_RAILCOUNT);
  await call(pg, Q_FIRST_RAIL);
  await sleep(700);
  const openQ = await call(pg, Q_ALL);
  const openHit = await call(pg, Q_HIT, HIT_SEL);
  await pg.shot(path.join(SHOT, 'w1024-左の欄を開いた形.png'));
  await pg.close();
  const a = judge4(closedQ, closedHit), b = judge4(openQ, openHit);
  const pass = railN >= 5 && a.押す所の数 >= 5 && openQ.left.有る && openQ.left.w > 0 &&
    a.重なる面 === 0 && a.押せない数 === 0 && a.横のはみ出し === 0 && b.重なる面 === 0 && b.押せない数 === 0 && b.横のはみ出し === 0;
  ok('W4-4 幅 1024 でも欄が重ならず押せる・横のはみ出し 0', pass,
    { 帯の押す所: railN, 閉じた形: a, 左を開いた形: b, 左の欄の幅: openQ.left.w, 押せない物: closedHit.重なって押せない.concat(openHit.重なって押せない) });
}

// ---------- W4-2: 部品の一覧にあるのにファイルが無い物を飛ばして開く(0 個ある時も 20 個ある時も) ----------
async function realPartsList() {
  try {
    const mod = await import(pathToFileURL(path.join(REAL_V4, 'parts.mjs')).href);
    const list = mod.PARTS || mod.default;
    return { 読めた: Array.isArray(list) && list.every((x) => typeof x === 'string'), 数: Array.isArray(list) ? list.length : -1 };
  } catch (e) { return { 読めた: false, 理由: String(e.message || e).slice(0, 100) }; }
}
async function oneParts(cdp, base, id, withFiles, pubV4) {
  for (const n of PART_NAMES) {
    const f = path.join(pubV4, n);
    if (withFiles) fs.writeFileSync(f, 'window.__v4loaded = window.__v4loaded || []; window.__v4loaded.push("' + n + '");');
    else if (fs.existsSync(f)) fs.writeFileSync(f, '');
  }
  const pg = await openShell(cdp, base, id, 1280, 800);
  await sleep(600);
  const up = await call(pg, () => !!document.querySelector('[data-v4="screen"]'));
  const loaded = await call(pg, Q_LOADED);
  const errs = pg.errors.slice(), nf = pg.notFound.slice();
  await pg.close();
  const other404 = nf.filter((u) => !PART_NAMES.some((n) => u.endsWith('/v4/' + n)));
  return { 開けた: up, 読めた部品: loaded, エラー: errs.slice(0, 4), 部品の404の数: nf.length - other404.length, 部品以外の404: other404.slice(0, 3) };
}
async function w42(cdp, base, ids, pubV4) {
  const real = await realPartsList();
  ok('W4-2a public/v4/parts.mjs が名前の並びを出す', real.読めた, real);
  fs.writeFileSync(path.join(pubV4, 'parts.mjs'), 'export const PARTS = ' + JSON.stringify(PART_NAMES) + ';\nexport default PARTS;\n');
  const none = await oneParts(cdp, base, ids.E, false, pubV4);
  const all = await oneParts(cdp, base, ids.E, true, pubV4);
  const passNone = none.開けた && none.エラー.length === 0 && none.部品以外の404.length === 0 && none.読めた部品.length === 0;
  const passAll = all.開けた && all.エラー.length === 0 && all.部品以外の404.length === 0 && all.読めた部品.join() === PART_NAMES.join();
  ok('W4-2b 一覧 20 個のうち 0 個ある時、エラーの記録 0 で開く', passNone, none);
  ok('W4-2c 一覧 20 個のうち 20 個ある時、エラーの記録 0・順に 20 個読む', passAll, all);
}

// ---------- 全体 ----------
const NAMES = ['W4-1 開いた時に両方の欄が閉じている', 'W4-2 一覧の部品を飛ばして開く', 'W4-3 空のページの時だけ大きな「+」', 'W4-4 幅 1024 で重ならず押せる'];
async function main() {
  if (!fs.existsSync(path.join(REAL_V4, 'index.html'))) {
    for (const n of NAMES) ok(n, false, { 理由: 'public/v4/index.html がまだ無い(W4 が作る前は、これが正しい)' });
    return;
  }
  const pub = path.join(TMP, 'pub');
  fs.cpSync(PUB_SRC, pub, { recursive: true });
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  const ids = { E: makeSite(app, '空', false), F: makeSite(app, '物あり', true) };
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    await w41(br.cdp, base, ids);
    await w43(br.cdp, base, ids);
    await w44(br.cdp, base, ids);
    await w42(br.cdp, base, ids, path.join(pub, 'v4'));
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-shell-browser-result.json'), JSON.stringify(R, null, 2));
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
