// W25 の台本: 入れかえ(「/」が新しい画面になる)。設計書 第 4 版 7-3 の W25-1 の画面の側。
// 動かし方: node tests/v4-switch-browser.mjs   (本物の Chrome。この PC の中の 0 番だけ。外へは通信しない)
// 8830・4800・4801・4910・8765・8820・8770 には触れない。書き先: 出力/_tmp/v4switch-<pid>/(一時・終わりに掃除)
//
// 見る事:
//  1. 「/」を開くと、新しい画面(/v4/)のはじめの画面が出る(古い画面の物は出ない)
//  2. 古い道「/?site=<id>」は、新しい画面の同じサイトを開く(道は /v4/?site=<id> になる)
//  3. 新しい画面の「マイサイト」(/ へ戻る所)を押すと、はじめの画面に着く(?site= が無い)
//  4. 版 1 のサイトを開いて直すと、保存したファイルは版 2 になる(開く前は版 1)
//  5. 下見の道の形(/preview/<12 字>/…)が違えば、窓を開かず、やさしい知らせを出す(安全点検 軽-3)
//  6. 「新しいサイトとして残す」の返事の番号の形が違えば、移らない(安全点検 軽-3)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', 'v4switch-' + process.pid);
fs.mkdirSync(TMP, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {} };
const ok = (name, pass, detail) => { R.項目[name] = Object.assign({ pass: !!pass }, detail); console.log(pass ? '○' : '×', name, JSON.stringify(detail)); };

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


const EDITOR_UP = '!!document.querySelector(\'[data-v4="screen"]\') && !document.getElementById("v4-start") && !!(window.v4studio && window.v4studio.canvas)';
const START_UP = '!!document.getElementById("v4-start") && document.querySelectorAll("#v4-start [data-card]").length >= 1';
const readSiteFile = (app, id) => { try { return JSON.parse(fs.readFileSync(app.store.siteFile(id), 'utf8')); } catch { return null; } };

async function main() {
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  let br = null;
  try {
    const S1 = app.store.createSite('入れかえの試験').site.id;
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    const cdp = br.cdp;

    // 1. 「/」→ はじめの画面
    let pg = await openPage(cdp, base + '/', 1280, 800);
    const up1 = await pg.waitFor(START_UP);
    const where1 = await pg.ev('location.pathname + location.search');
    const oldUi = await pg.ev('!!document.getElementById("moved-note") || !!document.querySelector("script[src=\'/app.js\']") || !!document.querySelector("link[href=\'/editor.css\']")');
    ok('W25-1a 「/」を開くと、新しい画面(/v4/)のはじめの画面が出る・古い画面の物は無い', up1 && where1 === '/v4/' && !oldUi && pg.errors.length === 0 && pg.notFound.length === 0, { 道: where1, 古い物: oldUi, エラー: pg.errors.slice(0, 3), 無い物: pg.notFound.slice(0, 3) });
    await pg.close();

    // 2. 古い道 /?site=<id> → 新しい画面の同じサイト
    pg = await openPage(cdp, base + '/?site=' + S1, 1280, 800);
    const up2 = await pg.waitFor(EDITOR_UP);
    const where2 = await pg.ev('location.pathname + location.search');
    const name2 = await pg.ev('document.title');
    ok('W25-1b 古い道 /?site=<id> は、新しい画面の同じサイトを開く', up2 && where2 === '/v4/?site=' + S1 && /入れかえの試験/.test(name2) && pg.errors.length === 0, { 道: where2, タイトル: name2, エラー: pg.errors.slice(0, 3) });

    // 3. マイサイト → はじめの画面
    const home = await pg.ev('(() => { const a = [...document.querySelectorAll("a[href=\'/\']")]; return a.length; })()');
    await pg.ev('(() => { const a = document.querySelector("a[href=\'/\']"); if (a) a.click(); })()');
    const up3 = await pg.waitFor(START_UP);
    const where3 = await pg.ev('location.pathname + location.search');
    ok('W25-1c 「マイサイト」(/ へ戻る所)を押すと、はじめの画面に着く(?site= が無い)', home >= 1 && up3 && where3 === '/v4/', { マイサイトの数: home, 道: where3 });
    await pg.close();

    // 4. 版 1 のサイトを開いて直す → 保存は版 2
    const file = app.store.siteFile(S1);
    const before = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file, before.replace('"形の版": 2', '"形の版": 1'));
    const v1 = readSiteFile(app, S1);
    pg = await openPage(cdp, base + '/v4/?site=' + S1, 1280, 800);
    const up4 = await pg.waitFor(EDITOR_UP);
    const opened = up4 ? await pg.ev('window.v4studio.site.read().形の版') : null;
    await pg.ev('window.v4studio.change((d) => { d.名前 = "直した名前"; })');
    const saved = await pg.ev('window.v4studio.save()');
    const after = readSiteFile(app, S1);
    ok('W25-4 版 1 のサイトを開いて直して保存すると、ファイルは版 2(開いた時は版 1・履歴の中は版 1 のまま)', v1 && v1.形の版 === 1 && up4 && opened === 1 && saved === true && after && after.形の版 === 2 && after.名前 === '直した名前', { 前: v1 && v1.形の版, 開いた時: opened, 保存: saved, 後: after && after.形の版 });
    await pg.close();

    // 5. 下見の道の形(にせの返事)
    pg = await openPage(cdp, base + '/v4/?site=' + S1, 1280, 800);
    await pg.waitFor(EDITOR_UP);
    const run5 = (view) => pg.ev(`(async () => {
      const real = window.fetch; window.__opened = [];
      window.open = (u) => { window.__opened.push(String(u)); return null; };
      window.fetch = (u, init) => (String(u).endsWith('/preview') ? Promise.resolve(new Response(JSON.stringify({ ok: true, 見る道: ${JSON.stringify(view)}, ページ数: 1, 知らせ: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } })) : real(u, init));
      const b = [...document.querySelectorAll('button')].find((x) => /下見/.test(x.getAttribute('aria-label') || ''));
      if (!b) return 'ボタンなし';
      b.click();
      for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 100)); if (document.querySelector('.out-title') && !/中/.test(document.querySelector('.out-title').textContent)) break; }
      window.fetch = real;
      return JSON.stringify({ opened: window.__opened, link: [...document.querySelectorAll('.out-link')].map((a) => a.getAttribute('href')) });
    })()`);
    const bads = ['https://evil.example/', '//evil.example/x', 'javascript:alert(1)', '/preview/ABCDEFGHIJKL/', '/preview/abcdefghijkl/../../api/sites', '/api/sites'];
    const results = [];
    for (const v of bads) results.push(await run5(v));
    const good = await run5('/preview/abcdefghijkl/');
    const badOk = results.every((r) => { try { const j = JSON.parse(r); return j.opened.length === 0 && j.link.length === 0; } catch { return false; } });
    let goodOk = false; try { const j = JSON.parse(good); goodOk = j.opened.length === 1 && j.opened[0].endsWith('/preview/abcdefghijkl/'); } catch { goodOk = false; }
    ok('W25-軽3a 下見の道の形が違えば窓を開かない・リンクも出さない(6 種類)・正しい形は開く', badOk && goodOk, { 悪い: results.map((r) => String(r).slice(0, 80)), 良い: String(good).slice(0, 120) });
    await pg.close();

    // 6. 新しいサイトとして残す: 返事の番号の形が違えば移らない
    pg = await openPage(cdp, base + '/v4/?site=' + S1, 1280, 800);
    await pg.waitFor(EDITOR_UP);
    // 画面の保存をぶつけて、バナーの「新しいサイトとして残す」を出す(別の番号で書き換え → 保存)
    const f2 = readSiteFile(app, S1);
    f2.保存の番号 = 50; f2.名前 = '別のタブ';
    fs.writeFileSync(file, JSON.stringify(f2, null, 2));
    await pg.ev('window.v4studio.change((d) => { d.名前 = "ぶつかる名前"; })');
    const conflict = await pg.ev('window.v4studio.save()');
    const showed = await pg.waitFor('!document.getElementById("v4-banner").hidden && !!document.querySelector("#v4-banner button.primary")');
    const tryNew = async (newId) => pg.ev(`(async () => {
      const real = window.fetch;
      window.fetch = (u, init) => (String(u).endsWith('/save-as-new') ? Promise.resolve(new Response(JSON.stringify({ ok: true, サイト: { id: ${JSON.stringify(newId)} }, 写せなかった絵: 0 }), { status: 201, headers: { 'Content-Type': 'application/json' } })) : real(u, init));
      document.querySelector('#v4-banner button.primary').click();
      await new Promise((r) => setTimeout(r, 800));
      window.fetch = real;
      return location.pathname + location.search;
    })()`);
    const stayed = [];
    for (const v of ['../../x', 'ABCDEFGHIJKL', 'abc', 'a/b', '']) stayed.push(await tryNew(v));
    ok('W25-軽3b 「新しいサイトとして残す」の返事の番号の形が違えば、移らない(5 種類)', conflict === false && showed && stayed.every((x) => x === '/v4/?site=' + S1), { ぶつかった: conflict, 帯が出た: showed, 道: stayed });
    await pg.close();
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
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
