// 試しを Chrome と Edge(画面なし)で測る。使い方: node 試し/測る.mjs
// 外へは通信しない(開くのは file:// と 127.0.0.1:8831 だけ)。結果は 出力/_tmp/results.json と tables.md に出す。
// ブラウザは --remote-debugging-port=0(このPCの中だけ・番号は自動)で動かし、DevTools の口(CDP)から測る。
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { start, CANDS, FRAMES, PORT } from './serve.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const TMP = path.join(ROOT, '出力', '_tmp');
const BROWSERS = [
  { name: 'Chrome', exe: 'C:/Program Files/Google/Chrome/Application/chrome.exe' },
  { name: 'Edge', exe: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' },
];
const sleep = ms => new Promise(r => setTimeout(r, ms));

class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url); this.id = 0; this.cb = new Map(); this.handlers = [];
    this.ready = new Promise((ok, ng) => { this.ws.onopen = ok; this.ws.onerror = () => ng(new Error('CDP に つながらない')); });
    this.ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id && this.cb.has(m.id)) { const { ok, ng } = this.cb.get(m.id); this.cb.delete(m.id); m.error ? ng(new Error(m.error.message)) : ok(m.result); }
      else this.handlers.forEach(h => h(m));
    };
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    return new Promise((ok, ng) => { this.cb.set(id, { ok, ng }); this.ws.send(JSON.stringify({ id, method, params, sessionId })); });
  }
}

async function launch(b) {
  const dir = path.join(TMP, 'prof-' + b.name);
  fs.mkdirSync(dir, { recursive: true });
  const t0 = Date.now();
  const child = spawn(b.exe, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--disable-component-update', '--disable-background-networking',
    '--disable-sync', 'about:blank'], { stdio: 'ignore' });
  const f = path.join(dir, 'DevToolsActivePort');
  let info;
  for (let i = 0; i < 100; i++) {
    await sleep(150);
    try { if (fs.statSync(f).mtimeMs >= t0 - 1500) { info = fs.readFileSync(f, 'utf8').trim().split('\n'); if (info.length >= 2) break; } } catch { /* まだ */ }
  }
  if (!info) throw new Error(b.name + ' が起きなかった');
  const cdp = new Cdp(`ws://127.0.0.1:${info[0]}${info[1]}`);
  await cdp.ready;
  const ver = await cdp.send('Browser.getVersion');
  return { ...b, child, cdp, version: ver.product };
}

async function openCase(cdp, url, { width, mobile = false, settle = 800 } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const failed = [], logs = [], reqs = new Map();
  let loadedResolve; const loaded = new Promise(r => { loadedResolve = r; });
  const h = m => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Network.requestWillBeSent') reqs.set(p.requestId, p.request.url);
    else if (m.method === 'Network.loadingFailed') failed.push({ url: (reqs.get(p.requestId) || '').split('/').pop() || '?', error: p.errorText, blocked: p.blockedReason || null });
    else if (m.method === 'Log.entryAdded') logs.push((p.entry.text || '').slice(0, 220));
    else if (m.method === 'Page.loadEventFired') loadedResolve();
  };
  cdp.handlers.push(h);
  await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable'); await S('Log.enable');
  if (width) await S('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile });
  await S('Page.navigate', { url });
  await Promise.race([loaded, sleep(8000)]);
  await sleep(settle);
  const ev = async expr => (await S('Runtime.evaluate', { expression: expr, returnByValue: true })).result.value;
  return {
    failed, logs, ev, S,
    close: async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } },
  };
}

const PROBE = `(()=>{const c=id=>{const e=document.getElementById(id);return e?getComputedStyle(e).color:null};
const i=document.getElementById('img');
return {css:c('css')==='rgb(11, 22, 33)',img:!!(i&&i.complete&&i.naturalWidth>0),plain:window.__plain===true,mod:window.__mod===true,
inlAttr:c('inl')==='rgb(1, 2, 3)',inlStyleEl:c('inls')==='rgb(4, 5, 6)',jsStyle:c('js')==='rgb(7, 8, 9)',
violations:window.__v||null,result:document.getElementById('result').textContent,innerWidth:window.innerWidth,origin:location.origin}})()`;

function makeFilePages() {
  const out = {};
  for (const [k, csp] of Object.entries(CANDS)) {
    const dir = path.join(TMP, 'file', k);
    fs.mkdirSync(dir, { recursive: true });
    for (const f of ['style.css', 'motion.js', 'early.js', 'mod.js', 'one.png']) fs.copyFileSync(path.join(HERE, f), path.join(dir, f));
    const html = fs.readFileSync(path.join(HERE, 'page.html'), 'utf8').replace('<!--CSP-->', `<meta http-equiv="Content-Security-Policy" content="${csp}">`);
    fs.writeFileSync(path.join(dir, 'page.html'), html);
    out[k] = pathToFileURL(path.join(dir, 'page.html')).href;
  }
  return out;
}

async function pageCase(br, url) {
  const c = await openCase(br.cdp, url);
  const r = await c.ev(PROBE);
  const out = { ...r, failed: c.failed, logs: c.logs.filter(t => /Content Security|CSP|CORS|blocked|Refused/i.test(t)) };
  await c.close();
  return out;
}

async function layoutCase(br, variant, width, mobile) {
  const url = pathToFileURL(path.join(HERE, 'layout.html')).href + '?' + variant;
  const c = await openCase(br.cdp, url, { width, mobile, settle: 400 });
  const r = await c.ev(`({scrollWidth:document.documentElement.scrollWidth,bodyScrollWidth:document.body.scrollWidth,clientWidth:document.documentElement.clientWidth,innerWidth:window.innerWidth,boxRight:Math.round(document.querySelector('.box').getBoundingClientRect().right)})`);
  await c.close();
  return r;
}

async function frameCase(br, srv, id) {
  const e0 = srv.events.length, f0 = srv.files().length;
  const c = await openCase(br.cdp, `http://127.0.0.1:${srv.port}/parent.html?f=${id}`, { settle: 2500 });
  const result = await c.ev(`document.getElementById('result').textContent`);
  const tg = (await br.cdp.send('Target.getTargets')).targetInfos.filter(t => t.type === 'iframe');
  const child = tg[0] ? { url: tg[0].url, securityOrigin: '(別の窓の対象として見えた)' } : null;
  const out = {
    result: result ? JSON.parse(result) : null,
    childFrame: child ? { url: child.url, unreachableUrl: child.unreachableUrl || null, securityOrigin: child.securityOrigin } : null,
    events: srv.events.slice(e0).map(e => `${e.method} ${e.url} -> ${e.status} (origin=${e.origin}, site=${e.site})`),
    newFiles: srv.files().slice(f0).map(f => f.body),
    failed: c.failed, logs: c.logs.filter(t => /Content Security|CSP|CORS|blocked|Refused|frame/i.test(t)),
  };
  await c.close();
  return out;
}

const sym = v => (v === true ? '○' : v === false ? '×' : String(v));
function row(r) { return `絵${sym(r.img)} CSS${sym(r.css)} JS${sym(r.plain)} module${sym(r.mod)} | style属性${sym(r.inlAttr)} styleタグ${sym(r.inlStyleEl)} js直接${sym(r.jsStyle)}`; }

async function main() {
  fs.mkdirSync(TMP, { recursive: true });
  let srv;
  try { srv = await start({ port: PORT, mode: 'guard' }); }
  catch (e) { console.error(e.code === 'EADDRINUSE' ? `番号 ${PORT} がふさがっています。止まります。` : String(e)); process.exit(2); }
  const brs = [];
  const R = { when: new Date().toISOString(), browsers: {}, page: {}, layout: {}, frame: {} };
  try {
    for (const b of BROWSERS) { const br = await launch(b); brs.push(br); R.browsers[b.name] = br.version; }
    const files = makeFilePages();
    for (const br of brs) {
      const N = br.name;
      for (const k of Object.keys(CANDS)) {
        R.page[`${N}|${k}|file`] = await pageCase(br, files[k]);
        for (const how of ['meta', 'header']) R.page[`${N}|${k}|127-${how}`] = await pageCase(br, `http://127.0.0.1:${PORT}/page/${k}/${how}/page.html`);
      }
      for (const v of ['none', 'hidden', 'clip', 'both']) {
        R.layout[`${N}|${v}|desktop360`] = await layoutCase(br, v, 360, false);
        R.layout[`${N}|${v}|mobile360`] = await layoutCase(br, v, 360, true);
      }
      for (const id of ['F1', 'F2', 'F3', 'F4', 'F5']) R.frame[`${N}|${id}|guard`] = await frameCase(br, srv, id);
    }
    await srv.stop();
    srv = await start({ port: PORT, mode: 'open' });
    for (const br of brs) R.frame[`${br.name}|F6|open`] = await frameCase(br, srv, 'F6');
    R.saveFilesAll = srv.files().map(f => f.body);
  } finally {
    if (srv) await srv.stop();
    for (const br of brs) { try { await br.cdp.send('Browser.close'); } catch { /* 閉じた */ } await sleep(300); try { br.child.kill(); } catch { /* もう無い */ } }
  }
  fs.writeFileSync(path.join(TMP, 'results.json'), JSON.stringify(R, null, 1));
  let t = '# 測った結果(自動で出した表)\n\n' + Object.entries(R.browsers).map(([k, v]) => `- ${k}: ${v}`).join('\n') + '\n\n## 書き出すページ(絵・CSS・JS)\n\n| 札 | 場所 | ブラウザ | 結果 |\n|---|---|---|---|\n';
  for (const [k, v] of Object.entries(R.page)) { const [n, c, l] = k.split('|'); t += `| ${c} | ${l} | ${n} | ${row(v)} |\n`; }
  t += '\n## 横の広さ(幅 360)\n\n| ブラウザ | 外枠 | 画面 | innerWidth | clientWidth | scrollWidth | body.scrollWidth | 箱の右端 |\n|---|---|---|---|---|---|---|---|\n';
  for (const [k, v] of Object.entries(R.layout)) { const [n, c, m] = k.split('|'); t += `| ${n} | ${c} | ${m} | ${v.innerWidth} | ${v.clientWidth} | ${v.scrollWidth} | ${v.bodyScrollWidth} | ${v.boxRight} |\n`; }
  t += '\n## 窓\n\n';
  for (const [k, v] of Object.entries(R.frame)) t += `### ${k}\n\n\`\`\`json\n${JSON.stringify({ report: v.result?.frameReport ?? null, parentPost: v.result?.parentPost ?? null, frameOrigin: v.result?.frameOrigin ?? null, childFrame: v.childFrame, events: v.events, newFiles: v.newFiles, logs: v.logs }, null, 1)}\n\`\`\`\n\n`;
  fs.writeFileSync(path.join(TMP, 'tables.md'), t);
  console.log('済み。出力/_tmp/results.json と tables.md');
}
main().catch(e => { console.error(e); process.exit(1); });
