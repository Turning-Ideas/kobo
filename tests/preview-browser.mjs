// 下見(/preview/<id>/)の本物のブラウザの確かめ(頭なしの Chrome。Edge があれば Edge でも)。この PC の中・127.0.0.1 だけ。
// 動かし方: node tests/preview-browser.mjs
// 下見は「出どころが null(sandbox の札)」で開く。そこから style.css・絵・motion.js・ほかのページを読めるか、本物のブラウザで数える。
//   P1 下見を一番上の画面として開いて、CSS が効く・絵が読める(naturalWidth > 0)・motion.js が動く・札の違反 0・読めない物 0
//   P2 2 ページ目へのリンクを押して移れる(本物のマウス)。移った先でも P1 と同じ
//   P3 守りが残っている: 下見の中の JS から保存の口へ POST は 403・道具の画面と /api/ の GET は下見の中からは読めない
//   画面撮り: 出力/点検/下見_1280.png
// 外へは通信しない。番号は空き番号(port 0)。8830・4800・4801・4910・8765・8820・8770 には触れない。
// 書き先は 出力/_tmp/(終わりに掃除)と 出力/点検/ だけ。Chrome も Edge も無ければ、飛ばして終わりの番号 3。落ちがあれば 1。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { buildSample, call } from './e2e-sample.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `prevb-${process.pid}`);
const SHOT = path.join(ROOT, '出力', '点検');
const SHOW = process.argv.includes('--数だけ'); // 直す前後の数を、見やすく出すだけ

const R = new Map();
function check(name, label, pass, detail) {
  if (!R.has(name)) R.set(name, { n: 0, bad: [] });
  const r = R.get(name);
  r.n++;
  if (!pass) r.bad.push(`${label}: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
}

const INJECT = `
window.__viol = [];
document.addEventListener('securitypolicyviolation', function (e) { window.__viol.push(e.violatedDirective + ' ' + e.blockedURI); }, true);
`;

async function openPage(cdp, url, { width = 1280, height = 900, settle = 900 } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const failed = [], statuses = [], logs = [];
  let loadedResolve; const loaded = new Promise((r) => { loadedResolve = r; });
  const idUrl = new Map();
  const h = (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Network.requestWillBeSent') idUrl.set(p.requestId, p.request.url);
    else if (m.method === 'Network.responseReceived') statuses.push(`${p.response.status} ${p.response.url.replace(/^http:\/\/127\.0\.0\.1:\d+/, '')}`);
    else if (m.method === 'Network.loadingFailed' && !(idUrl.get(p.requestId) || '').endsWith('/favicon.ico')) failed.push(`${idUrl.get(p.requestId) || '?'} ${p.errorText}${p.blockedReason ? ' [' + p.blockedReason + ']' : ''}`);
    else if (m.method === 'Log.entryAdded') logs.push(`${p.entry.level}: ${(p.entry.text || '').slice(0, 200)}`);
    else if (m.method === 'Page.loadEventFired') loadedResolve();
  };
  cdp.handlers.push(h);
  await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable'); await S('Log.enable');
  await S('Page.addScriptToEvaluateOnNewDocument', { source: INJECT });
  await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await S('Page.navigate', { url });
  await Promise.race([loaded, sleep(10000)]);
  await sleep(settle);
  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('評価の失敗: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
    return r.result.value;
  };
  return {
    S, ev, failed, statuses, logs,
    async click(selector) {
      const c = await ev(`(function(){var el=document.querySelector(${JSON.stringify(selector)});el.scrollIntoView({block:'center',behavior:'instant'});var r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      await S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y });
      await S('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'left', clickCount: 1 });
      await S('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x, y: c.y, button: 'left', clickCount: 1 });
    },
    async shot(file) {
      const r = await S('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    },
    async close() { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } },
  };
}

// ページの中を調べる式。cssBg = 箱(.e1 など)の背景の色(白 = rgb(255, 255, 255)。CSS が無いと透明 rgba(0, 0, 0, 0))
const PROBE = `(function(){
  var imgs=[].slice.call(document.images);
  var box=document.querySelector('.site [class*="e"]');
  var bg=box?getComputedStyle(box).backgroundColor:'(箱なし)';
  return {
    origin: self.origin, href: location.href, title: document.title,
    imgs: imgs.length, imgsOk: imgs.filter(function(i){return i.complete&&i.naturalWidth>0;}).length,
    cssBg: bg, siteOverflow: document.querySelector('.site')?getComputedStyle(document.querySelector('.site')).overflowX:'(なし)',
    motion: document.documentElement.classList.contains('m-on'),
    viol: window.__viol.slice()
  };
})()`;

async function main() {
  const avail = BROWSERS.filter((b) => fs.existsSync(b.exe));
  if (!avail.length) { console.log('Chrome も Edge も見つかりません。本物のブラウザの確かめは飛ばしました'); process.exit(3); }
  fs.mkdirSync(TMP, { recursive: true });
  fs.mkdirSync(SHOT, { recursive: true });
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), backupEveryMs: 0 });
  const brs = [];
  try {
    const S = await buildSample(app.port);
    const pv = await call(app.port, 'POST', `/api/sites/${S.id}/preview`, { json: {} });
    if (pv.status !== 200) throw new Error('下見を作れませんでした ' + pv.buf.toString('utf8').slice(0, 200));
    const base = `http://127.0.0.1:${app.port}/preview/${S.id}/`;

    for (const b of avail) {
      const br = await launch(b, path.join(TMP, 'prof-' + b.name)); brs.push(br);
      const cdp = br.cdp;
      const L = (s) => `${b.name}|${s}`;
      { const warm = await openPage(cdp, base, { settle: 300 }); await warm.close(); }

      // ===== P1 一番上の画面として開く =====
      const pg = await openPage(cdp, base);
      const pr = await pg.ev(PROBE);
      const cspLogs = pg.logs.filter((t) => /Content Security Policy|Refused to/i.test(t));
      if (SHOW) console.log(`${b.name} P1`, JSON.stringify({ ...pr, 失敗: pg.failed, 返事: pg.statuses, 記録: cspLogs }));
      check('P1 下見: 出どころ null・CSS が効く・絵が読める・motion.js が動く・札の違反 0・読めない物 0', L('index.html'),
        pr.origin === 'null' && pr.cssBg === 'rgb(255, 255, 255)' && pr.imgs === 1 && pr.imgsOk === 1 && pr.motion && pr.viol.length === 0 && pg.failed.length === 0 && cspLogs.length === 0,
        { ...pr, 失敗: pg.failed, 返事: pg.statuses.filter((s) => !s.startsWith('200')), 記録: cspLogs });
      await pg.shot(path.join(SHOT, `下見_1280${b === avail[0] ? '' : '_' + b.name}.png`));

      // ===== P2 2 ページ目へのリンクを押して移れる =====
      await pg.click('a[href="menu.html"]');
      await sleep(1300);
      const p2 = await pg.ev(PROBE);
      const ok2 = p2.href === base + 'menu.html' && p2.imgs === 1 && p2.imgsOk === 1 && p2.cssBg === 'rgb(255, 255, 255)' && p2.viol.length === 0;
      if (SHOW) console.log(`${b.name} P2`, JSON.stringify(p2));
      check('P2 下見: 2 ページ目へのリンクを押して移れる(移った先でも CSS・絵が出る)', L('menu.html'), ok2, { ...p2, 返事: pg.statuses.filter((s) => !s.startsWith('200')) });
      await pg.close();

      // ===== P3 守りが残っている(下見の中の JS から、道具の口へ) =====
      const pg3 = await openPage(cdp, base, { settle: 500 });
      const probeCalls = `(async function(){
        var out = {};
        var r1 = await fetch('/api/sites', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"名前":"悪い"}' }).then(function(r){return r.status;}, function(e){return 'エラー';});
        out.postSites = r1;
        var r2 = await fetch('/api/sites').then(function(r){return r.status;}, function(e){return 'エラー';});
        out.getSites = r2;
        var r3 = await fetch('/preview/${S.id}/style.css').then(function(r){return r.status;}, function(e){return 'エラー';});
        out.fetchCss = r3;
        return out;
      })()`;
      const c3 = await pg3.ev(probeCalls);
      if (SHOW) console.log(`${b.name} P3`, JSON.stringify(c3));
      const list = await call(app.port, 'GET', '/api/sites');
      const made = (list.json.サイト || []).filter((s) => s.名前 === '悪い').length;
      check('P3 下見の中の JS から、保存の口への POST は通らず・サイトが増えない・/api/ の GET も読めない', L('JS から'),
        c3.postSites !== 200 && c3.postSites !== 201 && made === 0 && c3.getSites !== 200, { ...c3, 増えたサイト: made });
      await pg3.close();
    }
  } finally {
    for (const br of brs) await closeBrowser(br);
    await sleep(2500);
    await app.stop();
    for (let i = 0; i < 4; i++) { try { safeCleanTmp(TMP, { workDir: ROOT }); break; } catch (e) { if (i === 3) console.log('掃除できませんでした(一時の物): ' + TMP); else await sleep(1500); } }
  }

  let bad = 0;
  console.log(`\nブラウザ:${avail.map((b) => b.name).join('・')}`);
  for (const [name, r] of R) {
    console.log(`${r.bad.length ? '×' : '○'} ${name}  [${r.n - r.bad.length}/${r.n}]`);
    for (const x of r.bad.slice(0, 6)) console.log('    落ち: ' + x.slice(0, 700));
    if (r.bad.length) bad++;
  }
  console.log(bad ? `落ちた項目: ${bad}` : '全部 ○');
  process.exit(bad ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
