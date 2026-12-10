// 単位 22・7・17・19 の「書き出した物」の本物のブラウザの確かめ(頭なしの Chrome。Edge があれば Edge でも)。この PC の中・127.0.0.1 だけ。
// 動かし方: node tests/e2e-export-browser.mjs
// 見本のサイト(3 ページ・絵 3 つ・動き 8 種類・ずらし・ページどうしと箱へのリンク)を、サーバーの口で作って書き出し、
// その書き出した物を file:// と 127.0.0.1 の両方で開いて確かめる。
//   U7-7  絵・CSS・JS が読め、札の違反の記録 0
//   U7-6  写しに <base href="外の相手"> と外へ送る <form> を足しても、外の相手に届く頼み 0
//   U17-3 動きを減らす設定で、動く物 0・中身は見える  /  U17-4 JS が読めなくても中身が見える
//   U17-5 ずらした物に「出てくる」をつけても、出たあとのずれが保たれる  /  U17-6 出てくる 5・スクロール 3・ページの中へ飛ぶ 1 が動く
//   U19-2 全ページの全リンクを本物のマウスで押して、切れたリンク 0
//   U22-2 幅 360・390・768・1024・1280 で横に揺れない(特に 360)
//   U22-3 幅 360・1280 で、見えている字の最小が 14px 以上(12px の字を入れた写しでは × になる事も 1 回見る)
//   U22-4 file:// とサーバーで、主な物の位置(getBoundingClientRect)が同じ(幅 360・1280)
//   画面撮り: 出力/点検/書き出し_PC.png ・ 書き出し_スマホ.png
// 外へは通信しない(外の相手は、この台本の中だけの 127.0.0.1 のにせのサーバー)。番号は空き番号(port 0)。
// 8830・4800・4801・4910・8765・8820・8770 には触れない。書き先は 出力/_tmp/(終わりに掃除)と 出力/点検/ だけ。
// Chrome も Edge も無ければ、飛ばして終わりの番号 3 で終わる。落ちがあれば 1。
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { buildSample, call } from './e2e-sample.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `e2eb-${process.pid}`);
const SHOT = path.join(ROOT, '出力', '点検');
const WIDTHS = [360, 390, 768, 1024, 1280];
const PAGES = ['index.html', 'menu.html', 'access.html'];

// ---------- 結果の入れもの(同じ名前の項目は、ブラウザ・場所をまたいで 1 つにまとめる) ----------
const R = new Map();
function check(name, label, pass, detail) {
  if (!R.has(name)) R.set(name, { n: 0, bad: [] });
  const r = R.get(name);
  r.n++;
  if (!pass) r.bad.push(`${label}: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
}

// ---------- 道具: 書き出した物を出す小さなサーバー(札も何も足さない。ページの札だけが効く) ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png' };
function staticServer(roots) { // roots: { '/orig': dir, '/copy': dir }
  const srv = http.createServer((req, res) => {
    if (req.method !== 'GET') { res.writeHead(405); return res.end(); }
    let p;
    try { p = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400); return res.end(); }
    for (const [prefix, dir] of Object.entries(roots)) {
      if (!p.startsWith(prefix + '/')) continue;
      const f = path.resolve(dir, '.' + p.slice(prefix.length));
      if (!f.startsWith(path.resolve(dir) + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) break;
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
      return res.end(fs.readFileSync(f));
    }
    res.writeHead(404); res.end('not found');
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ port: srv.address().port, close: () => new Promise((x) => { srv.closeAllConnections?.(); srv.close(x); }) })));
}
// 外の相手のにせ物。count() = 届いた「頼み」(GET・POST などの頼みの行が届いた数)。connects() = つながっただけの数(頼みの行は来ない)
function trap() {
  let n = 0, c = 0;
  const srv = net.createServer((sock) => {
    c++;
    let got = false;
    sock.on('data', (d) => { if (!got && /^(GET|POST|PUT|HEAD|OPTIONS|DELETE|PATCH|CONNECT) /.test(d.toString('latin1'))) { got = true; n++; } });
    sock.on('error', () => {});
    setTimeout(() => sock.destroy(), 500);
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ port: srv.address().port, count: () => n, connects: () => c, close: () => new Promise((x) => { srv.close(x); }) })));
}

// ---------- 道具: ブラウザの 1 画面 ----------
const INJECT = `
window.__viol = [];
document.addEventListener('securitypolicyviolation', function (e) { window.__viol.push(e.violatedDirective + ' ' + e.blockedURI); }, true);
// 「出てくる」の測り: m-seen が付いた瞬間の、画面の高さ・その物の上の位置・時刻を残す(時間には頼らない)
window.__seen = [];
try {
  new MutationObserver(function (list) {
    for (var i = 0; i < list.length; i++) {
      var m = list[i], el = m.target;
      if (m.attributeName !== 'class' || !el.classList || !el.classList.contains('m-seen')) continue;
      if ((m.oldValue || '').split(' ').indexOf('m-seen') >= 0) continue;
      window.__seen.push({ cls: String(el.className).split(' ')[0], kind: el.getAttribute('data-in'), H: window.innerHeight, top: Math.round(el.getBoundingClientRect().top), at: Math.round(performance.now()) });
    }
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
} catch (e) { window.__seenErr = String(e); }
`;

async function openPage(cdp, url, { width = 1280, height = 900, mobile = false, reduced = false, noJs = false, settle = 700 } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const failed = [], reqs = [], logs = [];
  let loadedResolve; const loaded = new Promise((r) => { loadedResolve = r; });
  const idUrl = new Map();
  const h = (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Network.requestWillBeSent') { idUrl.set(p.requestId, p.request.url); reqs.push(p.request.url); }
    else if (m.method === 'Network.loadingFailed') failed.push(`${idUrl.get(p.requestId) || '?'} ${p.errorText}${p.blockedReason ? ' [' + p.blockedReason + ']' : ''}`);
    else if (m.method === 'Log.entryAdded') logs.push(`${p.entry.level}: ${(p.entry.text || '').slice(0, 200)}`);
    else if (m.method === 'Page.loadEventFired') loadedResolve();
  };
  cdp.handlers.push(h);
  await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable'); await S('Log.enable');
  await S('Page.addScriptToEvaluateOnNewDocument', { source: INJECT });
  await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  if (reduced) await S('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  if (noJs) await S('Emulation.setScriptExecutionDisabled', { value: true });
  // 画面の大きさの設定が、空の画面に効くまで待ってから読みこむ(効く前に読みこむと、下にある物まで最初から「見えた」事になる)
  for (let i = 0; i < 40; i++) {
    const r = await S('Runtime.evaluate', { expression: 'innerHeight===' + height + '&&innerWidth===' + width, returnByValue: true }).catch(() => null);
    if (r && r.result && r.result.value === true) break;
    await sleep(50);
  }
  await S('Page.navigate', { url });
  await Promise.race([loaded, sleep(10000)]);
  await sleep(settle);
  if (noJs) await S('Emulation.setScriptExecutionDisabled', { value: false }); // 読みこみは JS なしで終わった。ここからは、見るだけの式を動かす
  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('評価の失敗: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
    return r.result.value;
  };
  return {
    S, ev, failed, reqs, logs,
    // 上から下までゆっくり見せていく(「出てくる」が全部出る)
    async scrollAll() {
      const total = await ev('document.documentElement.scrollHeight');
      const step = Math.max(150, Math.floor(height / 2));
      for (let y = 0; y <= total; y += step) { await ev(`window.scrollTo({top:${y},behavior:'instant'})`); await sleep(120); }
      await sleep(1100);
      await ev(`window.scrollTo({top:0,behavior:'instant'})`); await sleep(300);
    },
    async click(selector) { // 本物のマウスで押す
      const c = await ev(`(function(){var el=document.querySelector(${JSON.stringify(selector)});el.scrollIntoView({block:'center',behavior:'instant'});var r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      await S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y });
      await S('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'left', clickCount: 1 });
      await S('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x, y: c.y, button: 'left', clickCount: 1 });
    },
    async shot(file, full = true) {
      let params = { format: 'png' };
      if (full) { const lm = await S('Page.getLayoutMetrics'); const cs = lm.cssContentSize || lm.contentSize; params = { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: cs.width, height: Math.min(cs.height, 6000), scale: 1 } }; }
      const r = await S('Page.captureScreenshot', params);
      fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    },
    async close() { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } },
  };
}

// ページの中を調べる式(ページの中で動く)
const PROBE = `(function(){
  var imgs=[].slice.call(document.images);
  return {
    imgs: imgs.length, imgsBad: imgs.filter(function(i){return !(i.complete&&i.naturalWidth>0);}).length,
    cssOk: getComputedStyle(document.body).marginTop==='0px' && getComputedStyle(document.querySelector('.site')).overflowX!=='visible',
    jsOk: document.documentElement.classList.contains('m-on'),
    viol: window.__viol.slice(),
    base: document.baseURI
  };
})()`;

async function main() {
  // 使い方の補い: --Chromeだけ(Edge は動かさない)・--出てくるだけ(「出てくる」の項目だけ。繰り返して測る時用。ふだんの確かめには使わない)
  const onlyChrome = process.argv.includes('--Chromeだけ'), onlyDeru = process.argv.includes('--出てくるだけ');
  const avail = BROWSERS.filter((b) => fs.existsSync(b.exe) && (!onlyChrome || b.name === 'Chrome'));
  if (!avail.length) { console.log('Chrome も Edge も見つかりません。本物のブラウザの確かめは飛ばしました'); process.exit(3); }
  fs.mkdirSync(TMP, { recursive: true });
  fs.mkdirSync(SHOT, { recursive: true });
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), backupEveryMs: 0 });
  const tr = await trap();
  let web, brs = [];
  let connects = 0;
  const reopens = [];
  const rectsByKey = new Map(); // U22-4: ブラウザ|幅|ページ → file:// で測った位置(http のとき比べる)
  const T0 = Date.now();
  try {
    const S = await buildSample(app.port);
    const ex = await call(app.port, 'POST', `/api/sites/${S.id}/export`, { json: {} });
    if (ex.status !== 200) throw new Error('書き出せませんでした ' + ex.buf.toString('utf8').slice(0, 200));
    const dir = path.join(TMP, 'out', '書き出し', S.id);

    // U7-6 の写し: 札のすぐ後に <base> を足し、外へ送る <form> を足す
    const copy = path.join(TMP, 'copy');
    fs.mkdirSync(path.join(copy, 'img'), { recursive: true });
    const trapUrl = `http://127.0.0.1:${tr.port}/`;
    for (const f of [...fs.readdirSync(dir), ...fs.readdirSync(path.join(dir, 'img')).map((x) => 'img/' + x)]) {
      if (f === 'img') continue;
      let buf = fs.readFileSync(path.join(dir, f));
      if (f.endsWith('.html')) {
        let t = buf.toString('utf8');
        t = t.replace(/(<meta http-equiv="Content-Security-Policy"[^>]*>)/, `$1\n<base href="${trapUrl}">`);
        t = t.replace('<body>', `<body><form id="evil" action="${trapUrl}send" method="post"><input name="q" value="1"><button id="evilb" type="submit">送る</button></form>`);
        if (!t.includes('<base href=') || !t.includes('id="evil"')) throw new Error('写しに足せませんでした ' + f);
        buf = Buffer.from(t, 'utf8');
      }
      fs.writeFileSync(path.join(copy, f), buf);
    }
    // 「出てくる」の測りが、本体のミスを見つける力を持つ事の確かめ用の写し: 見張りの範囲を画面の外 2000px まで広げた motion.js(画面の外の物にも早く印が付く=本体のミスの形)
    const wide = path.join(TMP, 'wide');
    fs.mkdirSync(path.join(wide, 'img'), { recursive: true });
    for (const f of [...fs.readdirSync(dir), ...fs.readdirSync(path.join(dir, 'img')).map((x) => 'img/' + x)]) {
      if (f === 'img') continue;
      let buf = fs.readFileSync(path.join(dir, f));
      if (f === 'motion.js') {
        const t = buf.toString('utf8');
        if (!t.includes('var IO = w.IntersectionObserver')) throw new Error('motion.js の形が変わりました(測りの確かめの写しが作れません)');
        buf = Buffer.from(t.replace('var IO = w.IntersectionObserver,', 'var IO0 = w.IntersectionObserver, IO = function (cb) { return new IO0(cb, { rootMargin: "2000px 0px" }); },'), 'utf8');
        if (buf.toString('utf8') === t) throw new Error('写しが書きかわっていません');
      }
      fs.writeFileSync(path.join(wide, f), buf);
    }
    // U22-3 の測りが働く事の確かめ用の写し: 全部の字を 12px にした style.css(測りが 14 未満を見つけられる事を見る)
    const small = path.join(TMP, 'small');
    fs.mkdirSync(path.join(small, 'img'), { recursive: true });
    for (const f of [...fs.readdirSync(dir), ...fs.readdirSync(path.join(dir, 'img')).map((x) => 'img/' + x)]) {
      if (f === 'img') continue;
      let buf = fs.readFileSync(path.join(dir, f));
      if (f === 'style.css') buf = Buffer.concat([buf, Buffer.from('\nbody *{font-size:12px !important}\n', 'utf8')]);
      fs.writeFileSync(path.join(small, f), buf);
    }
    web = await staticServer({ '/orig': dir, '/copy': copy, '/wide': wide, '/small': small });
    const where = {
      file: { orig: (p) => pathToFileURL(path.join(dir, p)).href, copy: (p) => pathToFileURL(path.join(copy, p)).href, wide: (p) => pathToFileURL(path.join(wide, p)).href, small: (p) => pathToFileURL(path.join(small, p)).href },
      http: { orig: (p) => `http://127.0.0.1:${web.port}/orig/${p}`, copy: (p) => `http://127.0.0.1:${web.port}/copy/${p}`, wide: (p) => `http://127.0.0.1:${web.port}/wide/${p}`, small: (p) => `http://127.0.0.1:${web.port}/small/${p}` },
    };

    for (const b of avail) {
      const br = await launch(b, path.join(TMP, 'prof-' + b.name)); brs.push(br);
      const cdp = br.cdp;
      // 起こしたばかりのブラウザの 1 つ目の画面は、画面の大きさの設定が追いつく前に読みこまれる事がある(Chrome で 1 度、下にある物が最初から出た)。捨て画面で 1 回ならしてから、確かめる
      { const warm = await openPage(cdp, where.file.orig('index.html'), { width: 1280, height: 600, settle: 300 }); await warm.close(); }
      for (const kind of ['file', 'http']) {
        const L = (s) => `${b.name}|${kind}|${s}`;
        const U = where[kind].orig;

        // ===== U7-7 絵・CSS・JS が読め、札の違反 0(全ページ) =====
        for (const p of onlyDeru ? [] : PAGES) {
          const pg = await openPage(cdp, U(p));
          const pr = await pg.ev(PROBE);
          const external = pg.reqs.filter((u) => !u.startsWith(kind === 'file' ? 'file://' : `http://127.0.0.1:${web.port}/`) && !u.startsWith('data:'));
          const cspLogs = pg.logs.filter((t) => /Content Security Policy|Refused to/i.test(t));
          const wantImg = 1;
          check('U7-7 絵・CSS・JS が読め、札の違反の記録 0・読めない物 0・外への頼み 0', L(p),
            pg.failed.length === 0 && pr.viol.length === 0 && cspLogs.length === 0 && pr.imgs === wantImg && pr.imgsBad === 0 && pr.cssOk && external.length === 0 && (p !== 'index.html' || pr.jsOk),
            { 失敗: pg.failed, 違反: pr.viol, 記録: cspLogs, 絵: pr.imgs, 読めない絵: pr.imgsBad, css: pr.cssOk, js: pr.jsOk, 外: external });
          await pg.close();
        }

        // ===== U7-6 base と form を足した写し =====
        for (const p of onlyDeru ? [] : PAGES) {
          const before = tr.count();
          const pg = await openPage(cdp, where[kind].copy(p));
          const pr = await pg.ev(PROBE);
          const baseSeen = pr.base; // base が効いていれば、外の相手の番号になる
          await pg.ev(`document.getElementById('evil').requestSubmit()`).catch(() => null);
          await sleep(700);
          const after = await pg.ev(`({href:location.href,viol:window.__viol.slice()})`).catch(() => ({ href: '(移った)', viol: [] }));
          await pg.close();
          const reached = tr.count() - before;
          check('U7-6 base と外へ送る form を足しても、外の相手に届く頼み 0・絵と CSS と JS は自分の所から読める', L(p),
            reached === 0 && !baseSeen.includes(`:${tr.port}`) && pr.imgs === 1 && pr.imgsBad === 0 && pr.cssOk && (p !== 'index.html' || pr.jsOk) && !pg.reqs.some((u) => u.includes(`:${tr.port}`)) && after.href.startsWith(where[kind].copy(p).split('#')[0]),
            { 外に届いた: reached, base: baseSeen, 頼み: pg.reqs.filter((u) => u.includes(`:${tr.port}`)), 送信後の行き先: after.href });
          check('U7-6(見るだけ) 送る時に札(form-action)が止めた記録が出る', L(p), after.viol.some((v) => v.startsWith('form-action')), after.viol);
        }

        // ===== U17-6 出てくる 5・スクロール 3・ページの中へ飛ぶ 1 が動く =====
        {
          const kinds = ['fade', 'up', 'left', 'right', 'zoom'];
          // 最初の形: まだ出きっていない(透明さ < 1)・動く向きが合っている。最初から隠れた形でも、出始めて途中でも、よい(読みこみの速さで変わるため)
          const mat = (t) => (t === 'none' ? [1, 0, 0, 1, 0, 0] : t.slice(t.indexOf('(') + 1, t.lastIndexOf(')')).split(',').map(Number));
          const startOk = {
            fade: (i) => Number(i.o) < 1 && i.t === 'none',
            up: (i) => Number(i.o) < 1 && mat(i.t)[5] > 0.5 && mat(i.t)[5] <= 24.01,
            left: (i) => Number(i.o) < 1 && mat(i.t)[4] < -0.5 && mat(i.t)[4] >= -24.01,
            right: (i) => Number(i.o) < 1 && mat(i.t)[4] > 0.5 && mat(i.t)[4] <= 24.01,
            zoom: (i) => Number(i.o) < 1 && mat(i.t)[0] < 0.999 && mat(i.t)[0] >= 0.899,
          };
          // 基準(時間に頼らない): 「出てくる」の印(m-seen)が付いた瞬間に、画面の外(top > innerHeight)だった物が 0。
          // 付いた瞬間の画面の高さが 600 でない(画面の大きさの設定が追いつく前に読みこまれた)時だけ、測りの前提が崩れるので、開き直す(1 回まで)。回数は結果に残す
          let pg, init, seen, tries = 0;
          for (;;) {
            if (pg) await pg.close();
            pg = await openPage(cdp, U('index.html'), { width: 1280, height: 600, settle: 200 });
            tries++;
            seen = await pg.ev('window.__seen.slice()');
            if (!seen.some((x) => x.H !== 600) || tries >= 2) break;
          }
          // 測りが働く事の確かめ(戻したら落ちる): 見張りを広げた写しでは、画面の外で印が付く物が 1 以上になる(0 のままなら、測りが何も見ていない)
          {
            const wp = await openPage(cdp, where[kind].wide('index.html'), { width: 1280, height: 600, settle: 200 });
            const wseen = await wp.ev('window.__seen.slice()');
            await wp.close();
            check('U17-6 測りが働く(見張りを広げた写しでは、画面の外で印が付く物が 1 以上=測りが本体のミスを見つける)', L('写し'), wseen.filter((x) => x.top > x.H).length >= 1, { 付いた物: wseen.length, 画面の外: wseen.filter((x) => x.top > x.H).length });
          }
          // 最初の形を見る物: 測りの記録で「まだ印(m-seen)が付いていない」物(画面の位置や時刻には頼らない。印が付いた物は上の「付いた瞬間」の項目で見ている)
          init = await pg.ev(`[].filter.call(document.querySelectorAll('[data-in]:not(.m-seen)'),function(el){return true;}).map(function(el){var c=getComputedStyle(el);return {cls:el.className.split(' ')[0],kind:el.getAttribute('data-in'),o:c.opacity,t:c.transform};})`);
          const outside = seen.filter((x) => x.top > x.H);
          const wrongH = seen.filter((x) => x.H !== 600);
          reopens.push(`${L('')} 開き直し ${tries - 1} 回・付いた物 ${seen.length}・画面の外で付いた物 ${outside.length}`);
          if (tries > 1) console.log(`  (見るだけ) ${L('')} 「出てくる」の最初の形を見るのに、開き直した回数: ${tries - 1}`);
          // 2 つに分ける: 「測れなかった(画面の高さが違う・測りが動かない)」と「本体のミス(画面の外で印が付いた)」を、落ちた名前で見分ける
          check('U17-6 測れた(印が付いた瞬間の画面の高さが 600・測りが動いた)。落ちたら本体のミスではなく、測れなかった', L('測れた'),
            wrongH.length === 0 && seen.length >= 1, { 高さが違う: wrongH.slice(0, 3), 付いた数: seen.length, 開き直し: tries - 1 });
          check('U17-6 「出てくる」は、印が付いた瞬間に画面の外だった物が 0(時間に頼らない)。落ちたら本体のミス', L('付いた瞬間'),
            outside.length === 0, { 外で付いた: outside, 付いた数: seen.length });
          for (const k of kinds) {
            const items = (init || []).filter((i) => i.kind === k);
            check('U17-6 「出てくる」5 つ: 最初は隠れた形・見えたあとは出きる', L(k), items.length >= 1 && items.every(startOk[k]), items);
          }
          await pg.scrollAll();
          const fin = await pg.ev(`[].map.call(document.querySelectorAll('[data-in]'),function(el){var c=getComputedStyle(el);return {kind:el.getAttribute('data-in'),seen:el.classList.contains('m-seen'),o:c.opacity,t:c.transform};})`);
          for (const k of kinds) {
            const items = fin.filter((i) => i.kind === k);
            check('U17-6 「出てくる」5 つ: 最初は隠れた形・見えたあとは出きる', L(k + '(出たあと)'), items.length >= 1 && items.every((i) => i.seen && i.o === '1' && i.t === 'none'), items);
          }
          // スクロールの動き 3 つ: 要素の中心が画面の上から 20% の所にある時と、まん中にある時を比べる
          const placeAt = (frac) => `(function(el){var r=el.getBoundingClientRect();var docC=r.top+window.scrollY+r.height/2;window.scrollTo({top:docC-window.innerHeight*${frac},behavior:'instant'});})`;
          for (const [kind, sel] of [['up', '.e13'], ['down', '.e14'], ['fade', '.e15']]) {
            await pg.ev(`${placeAt(0.5)}(document.querySelector('${sel}'))`); await sleep(500);
            const mid = await pg.ev(`(function(el){var c=getComputedStyle(el);return {t:c.transform,o:c.opacity};})(document.querySelector('${sel}'))`);
            await pg.ev(`${placeAt(0.2)}(document.querySelector('${sel}'))`); await sleep(500);
            const off = await pg.ev(`(function(el){var c=getComputedStyle(el);return {t:c.transform,o:c.opacity};})(document.querySelector('${sel}'))`);
            const ty = (t) => (t === 'none' ? 0 : Number(t.replace(/^matrix\((.*)\)$/, '$1').split(',')[5]));
            let pass;
            if (kind === 'fade') pass = Number(mid.o) >= 0.95 && Number(off.o) < 0.8 && Number(off.o) > 0.3;
            else pass = Math.abs(ty(mid.t)) <= 6 && (kind === 'up' ? ty(off.t) <= -20 : ty(off.t) >= 20);
            check('U17-6 「スクロール」3 つ: 画面の中の位置で動く', L(kind), pass, { まん中: mid, 上の方: off });
          }
          await pg.close();
          // ページの中へ飛ぶ(access.html の「この地図へ」)
          const pa = await openPage(cdp, U('access.html'), { width: 1280, height: 600 });
          const sb = await pa.ev(`getComputedStyle(document.documentElement).scrollBehavior`);
          await pa.click('a[href="#map"]'); await sleep(1500);
          const jump = await pa.ev(`(function(){var r=document.getElementById('map').getBoundingClientRect();return {hash:location.hash,top:Math.round(r.top),H:innerHeight,y:Math.round(scrollY)};})()`);
          check('U17-6 「ページの中へ飛ぶ」: なめらかに飛んで、箱が画面に入る', L('飛ぶ'), sb === 'smooth' && jump.hash === '#map' && jump.y > 500 && jump.top >= -2 && jump.top < jump.H, { scrollBehavior: sb, ...jump });
          await pa.close();
        }

        // ===== U17-3 動きを減らす設定 / U17-4 JS を切る / U17-5 ずれが保たれる =====
        if (!onlyDeru) {
          const red = await openPage(cdp, U('index.html'), { width: 390, height: 844, mobile: true, reduced: true });
          await red.scrollAll();
          const rs = await red.ev(`(function(){var d=document.documentElement;var inEls=[].slice.call(document.querySelectorAll('[data-in]'));var scEls=[].slice.call(document.querySelectorAll('[data-scroll]'));
            return { mOn:d.classList.contains('m-on'), inHidden:inEls.filter(function(e){var c=getComputedStyle(e);return c.opacity!=='1'||c.transform!=='none';}).length, scMoved:scEls.filter(function(e){return e.style.transform||e.style.opacity;}).length,
              smooth:getComputedStyle(d).scrollBehavior, inN:inEls.length, scN:scEls.length, texts:[].filter.call(document.querySelectorAll('.txt,.btn,.pic'),function(e){return getComputedStyle(e).opacity==='0'||getComputedStyle(e).visibility==='hidden';}).length };})()`);
          check('U17-3 動きを減らす設定で、動く要素 0・中身は全部見える', L('390'), !rs.mOn && rs.inHidden === 0 && rs.scMoved === 0 && rs.smooth === 'auto' && rs.texts === 0 && rs.inN >= 6, rs);
          await red.close();

          const nojs = await openPage(cdp, U('index.html'), { width: 1280, height: 900, noJs: true });
          const ns = await nojs.ev(`(function(){var d=document.documentElement;return { mOn:d.classList.contains('m-on'), hidden:[].filter.call(document.querySelectorAll('.site *'),function(e){var c=getComputedStyle(e);return c.opacity==='0'||c.visibility==='hidden'||c.display==='none';}).length, textLen:document.body.innerText.length, inEls:document.querySelectorAll('[data-in]').length };})()`);
          check('U17-4 JS を切っても、隠れた要素 0・中身が全部見える', L('JS なし'), !ns.mOn && ns.hidden === 0 && ns.textLen > 60 && ns.inEls >= 6, ns);
          await nojs.close();
          // motion.js だけが読めない形(読みこみが止められた)でも同じ
          const blk = await openPageBlocked(cdp, U('index.html'));
          check('U17-4 JS が読めなくても(motion.js を止めて)、隠れた要素 0', L('motion.js なし'), blk.mOn === false && blk.hidden === 0, blk);

          // U17-5: ずらした物(.e10)の位置は、動きを減らす設定の時(動かない=基準)と、出たあとで 1px 以内
          const base = await openPage(cdp, U('index.html'), { reduced: true });
          const rb = await base.ev(`(function(){var r=document.querySelector('.e10').getBoundingClientRect();var q=document.querySelector('.e9').getBoundingClientRect();return {x:r.left,y:r.top+scrollY,qx:q.left};})()`);
          await base.close();
          const mv = await openPage(cdp, U('index.html'));
          await mv.scrollAll();
          const rm = await mv.ev(`(function(){var e=document.querySelector('.e10');var r=e.getBoundingClientRect();var q=document.querySelector('.e9').getBoundingClientRect();return {x:r.left,y:r.top+scrollY,qx:q.left,seen:e.classList.contains('m-seen'),t:getComputedStyle(e).transform,tr:getComputedStyle(e).translate};})()`);
          await mv.close();
          check('U17-5 ずらした物に「出てくる」をつけても、出たあとの位置の差 1px 以内・横に -24px ずれている', L('e10'),
            rm.seen && rm.t === 'none' && Math.abs(rm.x - rb.x) <= 1 && Math.abs(rm.y - rb.y) <= 1 && Math.abs((rm.x - rm.qx) + 24) <= 1,
            { 動きなしの位置: rb, 出たあと: rm });
        }

        // ===== U19-2 全ページの全リンクを本物のマウスで押す =====
        for (const p of onlyDeru ? [] : PAGES) {
          const pg0 = await openPage(cdp, U(p), { settle: 300 });
          const links = await pg0.ev(`[].map.call(document.querySelectorAll('a[href]'),function(a,i){return {i:i,text:a.textContent,attr:a.getAttribute('href'),href:a.href};})`);
          await pg0.close();
          check('U19-2 全ページに押せるリンクがある(トップ 3・メニュー 2・アクセス 3)', L(p), links.length === { 'index.html': 3, 'menu.html': 2, 'access.html': 3 }[p], links.length);
          for (const lk of links) {
            const pg = await openPage(cdp, U(p), { width: 1280, height: 700, settle: 300 });
            await pg.click(`a[href="${lk.attr}"]`);
            await sleep(1300);
            const now = await pg.ev(`(function(){var h=location.hash?decodeURIComponent(location.hash.slice(1)):'';return {href:location.href,site:!!document.querySelector('.site'),h1:document.querySelectorAll('h1').length,hashOk:h?!!document.getElementById(h):true,hash:h};})()`);
            await pg.close();
            check('U19-2 全リンクを押して、切れたリンク 0(行き先に着く・ページが出る・箱の id がある)', L(`${p} → ${lk.attr}`), now.href === lk.href && now.site && now.hashOk && !pg.failed.some((f) => /document|html/i.test(f)), { 押した: lk.href, 着いた: now, 失敗: pg.failed });
          }
        }

        // ===== U22-2 幅で横に揺れない(書き出した全ページ・動かしたあとも) =====
        for (const w of onlyDeru ? [] : WIDTHS) for (const p of PAGES) {
          const pg = await openPage(cdp, U(p), { width: w, height: 800, mobile: w < 1024 });
          await pg.scrollAll();
          const m = await pg.ev(`(function(){var d=document.documentElement;return {sw:d.scrollWidth,cw:d.clientWidth,bw:document.body.scrollWidth,iw:innerWidth};})()`);
          check('U22-2 幅 360・390・768・1024・1280 で横に揺れない(scrollWidth ≦ clientWidth)', L(`${p} 幅${w}`), m.sw <= m.cw && m.bw <= m.cw, m);
          await pg.close();
        }
        // ===== U22-3 字が 14px 以上 / U22-4 file:// とサーバーで主な物の位置が同じ(動きを減らす設定で開く=動きで位置が変わらない) =====
        if (!onlyDeru) {
          const MEASURE = `(function(){
            var min=999,minTxt='';
            var tw=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
            while(tw.nextNode()){var n=tw.currentNode;if(!n.nodeValue.trim())continue;var e=n.parentElement;if(!e||/^(SCRIPT|STYLE|NOSCRIPT)$/.test(e.tagName))continue;
              var c=getComputedStyle(e);if(c.display==='none'||c.visibility==='hidden')continue;var r=e.getBoundingClientRect();if(r.width===0||r.height===0)continue;
              var f=parseFloat(c.fontSize);if(f<min){min=f;minTxt=n.nodeValue.trim().slice(0,12);}}
            var rects=[].filter.call(document.body.querySelectorAll('*'),function(e){return !/^(SCRIPT|STYLE)$/.test(e.tagName);}).map(function(e,i){var r=e.getBoundingClientRect();return [e.tagName+(e.className&&typeof e.className==='string'?'.'+e.className.split(' ')[0]:''),Math.round(r.left*10)/10,Math.round((r.top+scrollY)*10)/10,Math.round(r.width*10)/10,Math.round(r.height*10)/10];});
            return {min:min,minTxt:minTxt,rects:rects};})()`;
          for (const w of [360, 1280]) for (const p of PAGES) {
            const pg = await openPage(cdp, U(p), { width: w, height: 800, mobile: w < 1024, reduced: true });
            const m = await pg.ev(MEASURE);
            await pg.close();
            check('U22-3 幅 360・1280 で、見えている字の最小が 14px 以上', L(`${p} 幅${w}`), m.min >= 14 && m.rects.length >= 3, { 最小: m.min, 字: m.minTxt, 物の数: m.rects.length });
            const key = `${b.name}|${w}|${p}`;
            if (kind === 'file') rectsByKey.set(key, m.rects);
            else {
              const f = rectsByKey.get(key) || [];
              const diff = [];
              if (f.length !== m.rects.length) diff.push(`物の数 file ${f.length} / サーバー ${m.rects.length}`);
              else for (let i = 0; i < f.length && diff.length < 3; i++) if (f[i][0] !== m.rects[i][0] || f[i].slice(1).some((v, j) => Math.abs(v - m.rects[i][j + 1]) > 1)) diff.push({ file: f[i], サーバー: m.rects[i] });
              check('U22-4 file:// とサーバーで、主な物の位置(left・top・幅・高さ)が 1px 以内で同じ(幅 360・1280)', L(`${p} 幅${w}`), f.length >= 3 && diff.length === 0, diff);
            }
          }
          // 測りが働く事の確かめ(戻したら落ちる): 字を 12px にした写しでは、最小が 14 未満になる(14 以上のままなら、測りが何も見ていない)
          const sp = await openPage(cdp, where[kind].small('index.html'), { width: 360, height: 800, mobile: true, reduced: true });
          const sm = await sp.ev(MEASURE);
          await sp.close();
          check('U22-3 測りが働く(字を 12px にした写しでは、最小が 14 未満と測れる)', L('写し'), sm.min < 14, { 最小: sm.min });
        }
        console.log(`  … ${b.name} ${kind} 終わり(${Math.round((Date.now() - T0) / 1000)} 秒)`);
      }

      // ===== 画面撮り(最初のブラウザだけ) =====
      if (b === avail[0] && !onlyDeru) {
        // 絵は「動きを減らす」設定で撮る(スクロールで動く字が、1 枚の長い絵の中で位置がずれて写らないように。動きは上の項目で確かめている)
        const pc = await openPage(cdp, where.file.orig('index.html'), { width: 1280, height: 900, reduced: true });
        await pc.shot(path.join(SHOT, '書き出し_PC.png')); await pc.close();
        const ph = await openPage(cdp, where.file.orig('index.html'), { width: 390, height: 844, mobile: true, reduced: true });
        await ph.shot(path.join(SHOT, '書き出し_スマホ.png')); await ph.close();
        check('画面撮りが 2 枚できた(書き出し_PC.png・書き出し_スマホ.png)', b.name, fs.existsSync(path.join(SHOT, '書き出し_PC.png')) && fs.existsSync(path.join(SHOT, '書き出し_スマホ.png')), '');
      }
    }
    check('外の相手(にせのサーバー)に届いた頼み(GET・POST などの頼みの行)の合計 0', '全部', tr.count() === 0, tr.count());
    connects = tr.connects();
  } finally {
    for (const br of brs) await closeBrowser(br);
    await sleep(1500);
    if (web) await web.close();
    await tr.close();
    await app.stop();
    for (let i = 0; i < 4; i++) { try { safeCleanTmp(TMP, { workDir: ROOT }); break; } catch (e) { if (i === 3) console.log('掃除できませんでした(一時の物): ' + TMP); else await sleep(1500); } }
  }

  let bad = 0;
  for (const x of reopens) console.log('(見るだけ・出てくる) ' + x);
  console.log(`\n(見るだけ)頼みの行は来ず、つながっただけの数: ${connects}(form の送信を札が止めた時に、ブラウザが先につなぐ事がある。中身は送られない)`);
  console.log(`\nブラウザ:${avail.map((b) => b.name).join('・')}(場所は file:// と 127.0.0.1)`);
  for (const [name, r] of R) {
    console.log(`${r.bad.length ? '×' : '○'} ${name}  [${r.n - r.bad.length}/${r.n}]`);
    for (const x of r.bad.slice(0, 6)) console.log('    落ち: ' + x.slice(0, 400));
    if (r.bad.length) bad++;
  }
  console.log(bad ? `落ちた項目: ${bad}` : '全部 ○');
  process.exit(bad ? 1 : 0);
}

// motion.js の読みこみだけを止めた画面
async function openPageBlocked(cdp, url) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable');
  await S('Network.setBlockedURLs', { urls: ['*motion.js'] });
  await S('Page.navigate', { url });
  await sleep(1500);
  const r = await S('Runtime.evaluate', { expression: `({mOn:document.documentElement.classList.contains('m-on'),hidden:[].filter.call(document.querySelectorAll('.site *'),function(e){var c=getComputedStyle(e);return c.opacity==='0'||c.visibility==='hidden'||c.display==='none';}).length})`, returnByValue: true });
  try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ }
  return r.result.value;
}

main().catch((e) => { console.error(e); process.exit(2); });
