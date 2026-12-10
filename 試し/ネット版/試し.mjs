// N0b 試し(ネット版): ブラウザと置き場の性質を、本物のブラウザ(このPCの Chrome。画面なし)で確かめる。
// 使い方: node 試し/ネット版/試し.mjs        (番号は 0 番=空いた番号。127.0.0.1 の中だけ。外へは通信しない)
// 置き場のまね(Cloudflare の _headers の規則)は、この中の小さなサーバーが持つ(N0a の tests/net-okiba.mjs とは別の物。試しだけの簡単な形)。
// 結果は表に出し、出力/_tmp/net-n0b-result.json にも書く。結果.md は人が表を見て書く。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { BROWSERS, launch, closeBrowser, openCase, sleep } from '../cdp-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const TMP = path.join(ROOT, '出力', '_tmp');
fs.mkdirSync(TMP, { recursive: true });
const sha256b64 = s => 'sha256-' + crypto.createHash('sha256').update(s, 'utf8').digest('base64');
const MB = 1024 * 1024;

// ---------- 窓の中の JS(canvas.html の中に入れる形) ----------
const AGENT1 = `(function(){var P="__PARENT_ORIGIN__";var ch=new MessageChannel();var n=0;
ch.port1.onmessage=function(e){n++;if(e.data&&e.data.go){location.href="/win/2";return;}ch.port1.postMessage({type:"pong",tag:"w1",n:n});};
parent.postMessage({type:"ready",tag:"w1"},P,[ch.port2]);})();`;
const AGENT2 = `(function(){var P="__PARENT_ORIGIN__";var n=0;
window.addEventListener("message",function(){n++;});
parent.postMessage({type:"moved",tag:"w2"},P);
setTimeout(function(){parent.postMessage({type:"count",tag:"w2",n:n},P);},1500);})();`;
const AGENTBAD = `(function(){parent.postMessage({type:"ready",tag:"bad"},"__PARENT_ORIGIN__");})();`;
const winPage = js => `<!doctype html><meta charset="utf-8"><title>窓</title><script>${js}</script>`;

// ---------- 置き場のまね ----------
const files = new Map();       // 道 → { body: Buffer, type }
const rules = [];              // { pat, headers: {名: 値} }
function addFile(p, body, type = 'text/html; charset=utf-8') { files.set(p, { body: Buffer.isBuffer(body) ? body : Buffer.from(body), type }); }
function matches(pat, p) { return pat.endsWith('*') ? p.startsWith(pat.slice(0, -1)) : p === pat; }
function headersFor(p) { // 同じ名前の札が 2 つの規則に当たれば「, 」でつなぐ(Cloudflare の形)
  const h = new Map();
  for (const r of rules) if (matches(r.pat, p)) for (const [k, v] of Object.entries(r.headers)) h.set(k, h.has(k) ? h.get(k) + ', ' + v : v);
  return h;
}
function serve(req, res) {
  let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
  if (p.includes('..')) { res.writeHead(404); return res.end(); }
  if (p.startsWith('/big/')) { const b = bigPages.get(p); if (!b) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': b.length }); return res.end(b); }
  if (p.endsWith('.html') && p.startsWith('/p/')) { res.writeHead(308, { Location: p.slice(0, -5) }); return res.end(); } // /x.html → /x
  let f = files.get(p) || (p.startsWith('/p/') ? files.get(p + '.html') : null);
  let status = 200;
  if (!f) { f = files.get('/404.html'); status = 404; }
  const hs = headersFor(p);
  const head = { 'Content-Type': f.type, 'Content-Length': f.body.length };
  for (const [k, v] of hs) head[k] = v;
  res.writeHead(status, head); res.end(f.body);
}

// ---------- 大きい保存の HTML のまね ----------
const bigPages = new Map();
function makeBig(mb) {
  const target = mb * MB;
  const head = Buffer.from('<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>大きい保存のまね</title><style>body{font:16px sans-serif;color:#222;background:#fff}</style></head><body><section><h1>1 ページ目</h1><p>これが出れば、ブラウザは開けています。</p></section><script type="application/json" id="d">{"images":[');
  const tail = Buffer.from(']}</' + 'script></body></html>');
  const per = 2 * MB; const parts = [head]; let size = head.length + tail.length; let first = true;
  while (size < target) {
    const n = Math.min(per, target - size - (first ? 2 : 3)); if (n < 8) break;
    const s = crypto.randomBytes(Math.floor(n * 3 / 4)).toString('base64').slice(0, n);
    parts.push(Buffer.from((first ? '"' : ',"') + s + '"')); size += s.length + (first ? 2 : 3); first = false;
  }
  parts.push(tail);
  return Buffer.concat(parts);
}

// ---------- 道具 ----------
const R = {}; // 結果 R[1]..R[9]
const note = (k, ok, text, data) => { R[k] = { ok, text, data }; console.log(`  ${k}: ${ok === true ? '○' : ok === false ? '×' : '未'} ${text}`); };
const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, ng) => setTimeout(() => ng(new Error(what + ' が ' + ms / 1000 + ' 秒で終わらない')), ms))]);
async function waitFor(fn, ms = 5000, step = 100) { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await fn(); if (v) return v; } catch { /* まだ */ } await sleep(step); } return null; }

async function main() {
  // 窓のページと札の規則
  const o = () => `http://127.0.0.1:${PORT}`;
  let PORT = 0;
  const server = http.createServer(serve);
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  PORT = server.address().port;
  const origin = o();
  const a1 = AGENT1.replaceAll('__PARENT_ORIGIN__', origin), a2 = AGENT2.replaceAll('__PARENT_ORIGIN__', origin), ab = AGENTBAD.replaceAll('__PARENT_ORIGIN__', origin);
  addFile('/win/1', winPage(a1)); addFile('/win/2', winPage(a2)); addFile('/win/bad', winPage(ab));
  addFile('/t.html', fs.readFileSync(path.join(HERE, '試し.html')));
  rules.push({ pat: '/win/*', headers: { 'Content-Security-Policy': 'sandbox allow-scripts' } });
  rules.push({ pat: '/win/1', headers: { 'Content-Security-Policy': `default-src 'none'; script-src '${sha256b64(a1)}'` } });
  rules.push({ pat: '/win/2', headers: { 'Content-Security-Policy': `default-src 'none'; script-src '${sha256b64(a2)}'` } });
  rules.push({ pat: '/win/bad', headers: { 'Content-Security-Policy': `default-src 'none'; script-src '${sha256b64('ちがう中身')}'` } });
  // ⑧ の規則
  const pg = '<!doctype html><meta charset="utf-8"><title>まだ</title><script>document.title="ran"</script><p>ページ</p>';
  addFile('/p/x.html', pg); addFile('/p/y.html', pg); addFile('/404.html', '<!doctype html><meta charset="utf-8"><p>404ページ</p>');
  rules.push({ pat: '/p/*', headers: { 'X-Test': 'one', 'Content-Security-Policy': "script-src 'unsafe-inline'" } });
  rules.push({ pat: '/p/x*', headers: { 'X-Test': 'two', 'Content-Security-Policy': "script-src 'none'" } });
  // ⑦ の道
  addFile('/dl/att', 'control'); rules.push({ pat: '/dl/att', headers: { 'Content-Disposition': 'attachment; filename=att.txt' } });
  addFile('/dl/sample', '<!doctype html><meta charset="utf-8"><p>道からの保存 日本語</p>');

  const bro = BROWSERS[0];
  if (!bro) { console.log('ブラウザが見つからない'); server.close(); process.exit(2); }
  const profile = path.join(TMP, 'net-n0b-profile');
  let br = await launch(bro, profile);
  console.log('ブラウザ:', br.version, ' 試しのサーバー:', origin);
  const cdp = () => br.cdp;
  const open = (u, settle = 500) => openCase(cdp(), u, { settle });

  // ① ② ③ 窓
  try {
    const pg1 = await open(origin + '/t.html');
    await pg1.ev(`T.openWin('/win/1')`);
    const ready = await waitFor(() => pg1.ev(`T.ev('ready','w1').length`), 4000);
    const evs = await pg1.ev(`JSON.stringify(T.ev('ready','w1'))`);
    note(1, !!ready && JSON.parse(evs)[0].origin === 'null', `窓(札: 窓の JS の指紋+sandbox。iframe も sandbox)の JS が動いて ready が親に届いた=${!!ready}。手紙の出どころ=${ready ? JSON.parse(evs)[0].origin : '-'}`);
    // 比べる相手: 指紋がちがう窓は動かない
    const pgb = await open(origin + '/t.html');
    await pgb.ev(`T.openWin('/win/bad')`); await sleep(1200);
    const badRan = await pgb.ev(`T.ev('ready','bad').length`);
    R[1].data = { 指紋がちがう窓が動いた数: badRan };
    if (badRan) { R[1].ok = false; R[1].text += '。ただし指紋がちがう窓も動いた(札が効いていない)'; } else R[1].text += '。指紋がちがう窓は動かなかった(札は効いている)';
    console.log('   ', R[1].text);
    await pgb.close();
    // ②
    const hasPort = ready && JSON.parse(evs)[0].hasPort;
    await pg1.ev(`T.ping('w1', 3)`);
    const got = await waitFor(async () => (await pg1.ev(`T.replyCount('w1')`)) >= 3, 3000);
    note(2, !!hasPort && !!got, `sandbox の窓から親へ管の片方が届いた=${!!hasPort}。管で 3 回送って 3 回返ってきた=${!!got}`);
    // ③ 窓が移った後
    const before = await pg1.ev(`T.replyCount('w1')`);
    await pg1.ev(`T.ports['w1'].postMessage({go:1})`);
    const moved = await waitFor(() => pg1.ev(`T.ev('moved','w2').length`), 4000);
    const gapReplies = (await pg1.ev(`T.replyCount('w1')`)) - before; // 移るまでの間に古い窓が返した数(go の送りは数えない)
    const afterStart = await pg1.ev(`T.replyCount('w1')`);
    await pg1.ev(`T.ping('w1', 20)`); await sleep(1000);
    const afterEnd = await pg1.ev(`T.replyCount('w1')`);
    await sleep(900);
    const cnt = await pg1.ev(`JSON.stringify(T.ev('count','w2'))`); const c = JSON.parse(cnt)[0];
    const newGot = c ? c.n : -1;
    const lost = afterEnd - afterStart === 0 && newGot === 0;
    note(3, !!moved && lost, `窓が location.href で移った=${!!moved}。移った後に古い管へ 20 回送り、返事 ${afterEnd - afterStart} 回・移った先に届いた手紙 ${newGot} 通(0 が期待)。移る前のすき間の返事 ${gapReplies} 回`, { moved: !!moved, gapReplies, 古い管から返事: afterEnd - afterStart, 移った先に届いた: newGot });
    await pg1.close();
  } catch (e) { for (const k of [1, 2, 3]) if (!R[k]) note(k, false, '動かせなかった: ' + e.message); }

  // ④ file://
  try {
    const css = 'section{display:none}#p1{display:block}body:has(#p2:target) #p1{display:none}#p2:target{display:block}';
    const html = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src '${sha256b64(css)}'; img-src data:"><title>file の試し</title><style>${css}</style></head><body><section id="p1"><p>ページ 1</p><a href="#p2">2へ</a></section><section id="p2"><p>ページ 2</p><a href="#p1">1へ</a></section><p id="red" style="color:rgb(255,0,0)">わざと入れた style 属性</p><script>document.title="script-ran";document.getElementById("p1").setAttribute("data-ran","1");</script></body></html>`;
    const fp = path.join(TMP, 'net-n0b-file.html'); fs.writeFileSync(fp, html);
    const pg = await open('file://' + fp.replaceAll('\\', '/'), 600);
    const st = async () => JSON.parse(await pg.ev(`JSON.stringify({title:document.title,ran:document.getElementById('p1').getAttribute('data-ran'),d1:getComputedStyle(document.getElementById('p1')).display,d2:getComputedStyle(document.getElementById('p2')).display,red:getComputedStyle(document.getElementById('red')).color})`));
    const s1 = await st();
    await pg.ev(`location.hash='#p2'`); await sleep(300);
    const s2 = await st();
    const scriptBlocked = s1.title !== 'script-ran' && !s1.ran;
    const styleAttrBlocked = s1.red !== 'rgb(255, 0, 0)';
    const pageSwitch = s1.d1 === 'block' && s1.d2 === 'none' && s2.d1 === 'none' && s2.d2 === 'block';
    const csp = pg.logs.filter(l => /Content Security Policy|Content-Security-Policy/i.test(l)).length;
    note(4, scriptBlocked && pageSwitch && styleAttrBlocked, `file:// で meta の札つき: わざと入れた script が動かない=${scriptBlocked}・style 属性も止まる=${styleAttrBlocked}(札が効いている印)・:target でページ切りかえ(1→2)=${pageSwitch}・札の違反の記録 ${csp} 件`, { s1, s2 });
    await pg.close();
  } catch (e) { note(4, false, '動かせなかった: ' + e.message); }

  // ⑧ 置き場のまね
  try {
    const pg = await open(origin + '/t.html');
    const info = JSON.parse(await pg.ev(`(async()=>{const a=await fetch('/p/x');const b=await fetch('/p/x.html');const c=await fetch('/p/none');const t=await c.text();return JSON.stringify({xt:a.headers.get('x-test'),csp:a.headers.get('content-security-policy'),redir:b.redirected,url:b.url,st:b.status,s404:c.status,t404:t.includes('404ページ')})})()`));
    const px = await open(origin + '/p/x'); const tx = await px.ev('document.title'); await px.close();
    const py = await open(origin + '/p/y'); const ty = await py.ev('document.title'); await py.close();
    const ok = info.xt === 'one, two' && info.redir && info.url.endsWith('/p/x') && info.st === 200 && info.s404 === 404 && info.t404 && tx !== 'ran' && ty === 'ran';
    note(8, ok, `2 つの規則の札が「${info.xt}」につながった・.html が /x へ移った(redirected=${info.redir})・無い道は 404=${info.s404}・札が 2 つ(script-src 'unsafe-inline' と 'none')の道の script は ${tx === 'ran' ? '動いた(×)' : '止まった'}・規則 1 つだけの道の script は ${ty === 'ran' ? '動いた(比べる相手が動いた)' : '動かない(×)'}`, info);
    await pg.close();
  } catch (e) { note(8, false, '動かせなかった: ' + e.message); }

  // ⑨ BroadcastChannel
  try {
    const A = await open(origin + '/t.html'); const B = await open(origin + '/t.html');
    await A.ev(`T.bcListen('n0b')`);
    await B.ev(`T.bcPost('n0b', {hello:'from-B'})`);
    const got = await waitFor(async () => (await A.ev(`T.bc.length`)) >= 1, 3000);
    const v = await A.ev(`JSON.stringify(T.bc)`);
    note(9, !!got && v.includes('from-B'), `2 つのタブの間で知らせが届いた=${!!got}(${v})`);
    await A.close(); await B.close();
  } catch (e) { note(9, false, '動かせなかった: ' + e.message); }

  // ⑦ ダウンロード
  try {
    const dir = path.join(TMP, 'net-n0b-dl-' + Date.now()); fs.mkdirSync(dir, { recursive: true });
    await cdp().send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir, eventsEnabled: true });
    const pg = await open(origin + '/t.html');
    const body = '<!doctype html><meta charset="utf-8"><p>保存のまね 日本語</p>';
    const click = async pos => { for (const type of ['mousePressed', 'mouseReleased']) await pg.S('Input.dispatchMouseEvent', { type, x: pos.x, y: pos.y, button: 'left', clickCount: 1 }); };
    await click(await pg.ev(`T.dlBlob('見本_工房.html', ${JSON.stringify(body)})`));
    const f1 = await waitFor(() => fs.readdirSync(dir).includes('見本_工房.html'), 6000);
    await click(await pg.ev(`T.dlHref('/dl/sample', '工房_道から.html')`));
    const f2 = await waitFor(() => fs.readdirSync(dir).includes('工房_道から.html'), 6000);
    const same1 = f1 && fs.readFileSync(path.join(dir, '見本_工房.html'), 'utf8') === body;
    const same2 = f2 && fs.readFileSync(path.join(dir, '工房_道から.html'), 'utf8').includes('道からの保存');
    let control = null;
    if (!f1 && !f2) { // 比べる相手: 札つきの道(Content-Disposition)でも保存が出ないなら、この画面なし Chrome ではダウンロードを見られない
      await pg.S('Page.navigate', { url: origin + '/dl/att' }); control = await waitFor(() => fs.readdirSync(dir).length > 0, 4000);
    }
    if (!f1 && !f2 && !control) { note(7, null, `この環境(画面なし Chrome を DevTools の口で動かす形)では、ダウンロードが 1 つも出せない(blob も道も、比べる相手の Content-Disposition の道も)。保存の動きは見られなかったので ○× を付けず「未」。Windows の Chrome・Edge で見る`, { files: fs.readdirSync(dir) }); await pg.close(); }
    else {
    note(7, !!(f1 && f2 && same1 && same2), `blob の道で「見本_工房.html」が保存された=${!!f1}(中身が同じ=${!!same1})・同じ出どころの道+download で日本語の名前が保存された=${!!f2}(中身 ${same2 ? '合う' : '合わない'})。置き場: ${path.relative(ROOT, dir)}`, { files: fs.readdirSync(dir) });
    await pg.close(); }
  } catch (e) { note(7, false, '動かせなかった: ' + e.message); }

  // ⑤ 大きい保存の HTML
  const r5 = {};
  try {
    for (const mb of [50, 100]) {
      const t0 = Date.now(); bigPages.set('/big/' + mb, makeBig(mb)); const gen = (Date.now() - t0) / 1000;
      const pg = await open('about:blank', 100);
      const tn = Date.now();
      await pg.S('Page.navigate', { url: origin + '/big/' + mb });
      const done = await waitFor(async () => (await pg.ev(`location.href.includes('/big/') && document.readyState`)) === 'complete', 150000, 200);
      const wall = (Date.now() - tn) / 1000;
      let perf = null, shown = null;
      try { perf = JSON.parse(await pg.ev(`JSON.stringify({fcp:(performance.getEntriesByType('paint').find(p=>p.name==='first-contentful-paint')||{}).startTime,dcl:performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd,load:performance.getEntriesByType('navigation')[0].loadEventEnd})`)); shown = await pg.ev(`document.querySelector('section h1')&&document.querySelector('section h1').textContent`); } catch { /* 取れない */ }
      await pg.close();
      const pgr = await open(origin + '/t.html');
      let rd = null; try { rd = await withTimeout(pgr.ev(`T.read5('/big/${mb}').then(r=>JSON.stringify(r))`), 150000, 'T.read5'); rd = JSON.parse(rd); } catch (e) { rd = { error: e.message }; }
      await pgr.close();
      r5[mb] = { 作る秒: gen, 開く壁時計秒: wall, 完了: !!done, 一ページ目の字: shown, 最初の描画秒: perf && perf.fcp != null ? perf.fcp / 1000 : null, DCL秒: perf ? perf.dcl / 1000 : null, 読み込み完了秒: perf ? perf.load / 1000 : null, 工房の読み: rd };
      console.log('   ', mb + 'MB', JSON.stringify(r5[mb]));
      bigPages.delete('/big/' + mb);
    }
    const f100 = r5[100], ok100 = f100.完了 && f100.一ページ目の字 && (f100.最初の描画秒 ?? f100.開く壁時計秒) <= 10 && f100.工房の読み && f100.工房の読み.totalSec <= 10;
    const ok50 = r5[50].完了 && r5[50].一ページ目の字 && r5[50].工房の読み && r5[50].工房の読み.totalSec <= 10;
    note(5, !!(ok50 && ok100), `50MB: 1 ページ目が出るまで ${fmt(r5[50].最初の描画秒)} 秒・工房の読み ${fmt(r5[50].工房の読み.totalSec)} 秒 / 100MB: ${fmt(f100.最初の描画秒)} 秒・${fmt(f100.工房の読み && f100.工房の読み.totalSec)} 秒(10 秒以下なら 100MB に上げてよい=${ok100 ? 'はい' : 'いいえ'})`, r5);
  } catch (e) { note(5, false, '動かせなかった: ' + e.message, r5); }

  // ⑥ IndexedDB(開き直しは、ブラウザを閉じて同じ入れ物で起こし直す)
  try {
    const pg = await open(origin + '/t.html');
    await pg.ev(`T.idbReset()`);
    const w16 = await withTimeout(pg.ev(`T.idbPut('k16',16).then(r=>JSON.stringify(r))`), 90000, '16MB'); const p16 = JSON.parse(w16);
    const w30 = await withTimeout(pg.ev(`T.idbPut('k30',30).then(r=>JSON.stringify(r))`), 120000, '30MB'); const p30 = JSON.parse(w30);
    const g16a = JSON.parse(await pg.ev(`T.idbGet('k16').then(r=>JSON.stringify(r))`));
    await pg.close();
    await closeBrowser(br); await sleep(2000);
    br = await launch(bro, profile);
    const pg2 = await open(origin + '/t.html');
    const g16 = JSON.parse(await pg2.ev(`T.idbGet('k16').then(r=>JSON.stringify(r))`));
    const g30 = JSON.parse(await pg2.ev(`T.idbGet('k30').then(r=>JSON.stringify(r))`));
    await pg2.close();
    const ok = p16.ok && p30.ok && g16.ok && g30.ok && g16.sha === p16.sha && g30.sha === p30.sha && g16.same && g30.same;
    note(6, ok, `16MB を入れた=${p16.ok}(${fmt(p16.sec)} 秒)・30MB を入れた=${p30.ok}(${fmt(p30.sec)} 秒)・ブラウザを閉じて起こし直して読んだ指紋が入れた時と同じ: 16MB=${g16.sha === p16.sha}・30MB=${g30.sha === p30.sha}(読み ${fmt(g16.sec)}/${fmt(g30.sec)} 秒)`, { p16, p30, g16a, g16, g30 });
  } catch (e) { note(6, false, '動かせなかった: ' + e.message); }

  await closeBrowser(br); server.close();
  fs.writeFileSync(path.join(TMP, 'net-n0b-result.json'), JSON.stringify({ browser: br.version, when: new Date().toISOString(), R }, null, 1));
  console.log('\n==== N0b 結果(' + br.version + ') ====');
  for (let k = 1; k <= 9; k++) console.log(`${k} ${R[k] ? (R[k].ok === true ? '○' : R[k].ok === false ? '×' : '未') : '?'} ${R[k] ? R[k].text : ''}`);
  const bad = Object.values(R).filter(r => r.ok === false).length;
  process.exit(bad ? 1 : 0);
}
function fmt(x) { return x == null || Number.isNaN(x) ? '?' : (+x).toFixed(2); }
main().catch(e => { console.error('試しが止まった:', e); process.exit(2); });
