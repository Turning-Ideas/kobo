// ブラウザ(Chrome・Edge。画面なし)を DevTools の口で動かす小さな道具。追加を測る.mjs が使う。
// 口は --remote-debugging-port=0(このPCの中だけ・番号は自動)。外へは通信しない。
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const BROWSERS = process.platform === 'linux' ? [
  // クラウド(Linux)の候補。Chrome の起動の口 → Playwright の Chromium の順
  { name: 'Chrome', exe: '/usr/bin/google-chrome' },
  { name: 'Chrome', exe: '/opt/pw-browsers/chromium' },
].filter((b, i, a) => a.findIndex((x) => fs.existsSync(x.exe)) === i) : [
  { name: 'Chrome', exe: 'C:/Program Files/Google/Chrome/Application/chrome.exe' },
  { name: 'Edge', exe: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' },
];
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export class Cdp {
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

export async function launch(b, profileDir, extraArgs = []) {
  fs.mkdirSync(profileDir, { recursive: true });
  const t0 = Date.now();
  const child = spawn(b.exe, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profileDir, '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--disable-component-update', '--disable-background-networking',
    '--disable-sync', ...extraArgs, ...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore' });
  const f = path.join(profileDir, 'DevToolsActivePort');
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

export async function closeBrowser(br) {
  try { await br.cdp.send('Browser.close'); } catch { /* 閉じた */ }
  await sleep(300);
  try { br.child.kill(); } catch { /* もう無い */ }
}

// 1 ページ開いて、settle ミリ秒待つ。失敗した読みこみ・ログ・評価の道具を返す
export async function openCase(cdp, url, { settle = 800 } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const failed = [], logs = [], reqs = new Map();
  let loadedResolve; const loaded = new Promise(r => { loadedResolve = r; });
  const h = m => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Network.requestWillBeSent') reqs.set(p.requestId, p.request.url);
    else if (m.method === 'Network.loadingFailed') failed.push({ url: reqs.get(p.requestId) || '?', error: p.errorText, blocked: p.blockedReason || null });
    else if (m.method === 'Log.entryAdded') logs.push((p.entry.text || '').slice(0, 260));
    else if (m.method === 'Page.loadEventFired') loadedResolve();
  };
  cdp.handlers.push(h);
  await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable'); await S('Log.enable');
  await S('Page.navigate', { url });
  await Promise.race([loaded, sleep(8000)]);
  await sleep(settle);
  const ev = async expr => (await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.value;
  return {
    failed, logs, ev, S,
    frames: async () => {
      const t = (await S('Page.getFrameTree')).frameTree;
      return (t.childFrames || []).map(c => ({ url: c.frame.url, unreachableUrl: c.frame.unreachableUrl || null, securityOrigin: c.frame.securityOrigin }));
    },
    close: async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } },
  };
}
