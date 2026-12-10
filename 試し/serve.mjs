// 試しのサーバー(127.0.0.1 だけ。番号は 8831)。lib/mamori.mjs の createLocalServer を使う。
// 使い方: node 試し/serve.mjs  (止めるのは Ctrl+C)。測る道具(測る.mjs)と自動試験は start() を呼ぶ。
// mode: 'guard' = 守りの部品のまま / 'open' = 窓の中の部品(/frame/ の中の JS)だけ、よその出どころからの読みこみを通す形(比べる相手)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createLocalServer, listenLocal, checkRequest, setSecurityHeaders, readBody, sendText, writeFileAtomic } from '../lib/mamori.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
export const PORT = 8831;

// 書き出すページの札の候補(U1-1・U2-1)
export const CANDS = {
  A: "default-src 'none'; style-src 'self'; img-src 'self'; script-src 'self'",
  B: "default-src 'self'",
  C: "default-src 'none'; style-src file:; img-src file:; script-src file:",
  D: "default-src 'none'; style-src 'self' file:; img-src 'self' file:; script-src 'self' file:",
  Z: "default-src * 'unsafe-inline' data: blob:", // 比べる相手(ほぼ札なし)
};

// 窓の札の候補(U2-2・U2-3)。F1 は守りの部品の既定のまま
const WIN_BASE = "default-src 'none'; connect-src 'self'; ";
export const FRAMES = {
  F1: { csp: null, xfo: null, how: 'src' },
  F2: { csp: WIN_BASE + "script-src 'self'; style-src 'self'; frame-ancestors 'self'", xfo: null, how: 'src' },
  F3: { csp: WIN_BASE + "script-src 'self'; style-src 'self'; frame-ancestors 'self'", xfo: 'SAMEORIGIN', how: 'src' },
  F4: { csp: WIN_BASE + "script-src 'nonce-@N'; style-src 'self'; frame-ancestors 'self'", xfo: 'SAMEORIGIN', how: 'nonce' },
  F5: { csp: WIN_BASE + "script-src 'nonce-@N'; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'", xfo: 'SAMEORIGIN', how: 'nonce' },
  F6: { csp: WIN_BASE + "script-src 'self'; style-src 'self'; frame-ancestors 'self'", xfo: 'SAMEORIGIN', how: 'src' },
};

// 窓(canvas)の札の最終案(安全点検の所見 4-6)。この道に「完全一致」の時だけ使う。ほかの道は守りの部品の既定(frame-ancestors 'none')のまま
export const CANVAS_PATH = '/frame/canvas.html';
export const CANVAS_CSP = "default-src 'none'; script-src 'nonce-@N'; style-src 'self'; img-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts";
export function frameCsp(pathname) { return pathname === CANVAS_PATH ? CANVAS_CSP : null; }
// 試し専用の窓(本体には持ちこまない)。札は最終案と同じか、1 か所だけ変えた物
const NAV_PATH = '/frame/canvas-nav.html';
export const CANVAS_TEST = {
  '/frame/canvas-selfimg.html': { csp: CANVAS_CSP.replace('img-src blob:', "img-src 'self' blob:"), agent: 'canvas-agent.js' },
  '/frame/canvas-data.html': { csp: CANVAS_CSP.replace('img-src blob:', 'img-src blob: data:'), agent: 'canvas-agent.js' },
  [NAV_PATH]: { csp: CANVAS_CSP, agent: 'nav-agent.js' },
};

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' };
const ASSETS = new Set(['style.css', 'motion.js', 'early.js', 'mod.js', 'one.png', 't5a.js', 't5b.js', 't5a.css', 't5b.css']);
const TPAGES = new Set(['t4-base.html', 't4-ctrl.html', 't4-nocsp.html', 't5-first.html', 't5-late.html']);

function send(res, status, type, body) { res.writeHead(status, { 'Content-Type': type }); res.end(body); }
const read = f => fs.readFileSync(path.join(HERE, f));

export async function start({ port = PORT, mode = 'guard', saveDir } = {}) {
  saveDir ??= path.join(ROOT, '出力', '_tmp', 'tameshi-save', String(Date.now()));
  fs.mkdirSync(saveDir, { recursive: true });
  const events = [];
  let n = 0;

  async function handler(req, res) {
    const u = new URL(req.url, 'http://127.0.0.1');
    const p = u.pathname;
    if (req.method === 'POST' && p === '/save') {
      const body = await readBody(req, { limit: 2000 });
      writeFileAtomic(path.join(saveDir, `s${++n}.txt`), body);
      return send(res, 200, 'application/json', '{"ok":true}');
    }
    if (req.method !== 'GET') return sendText(res, 405, 'method not allowed');
    let m;
    if ((m = p.match(/^\/page\/([A-DZ])\/(meta|header)\/([A-Za-z.]+)$/))) {
      const [, cand, how, file] = m;
      if (file === 'page.html') {
        let html = read('page.html').toString('utf8');
        if (how === 'meta') { res.removeHeader('Content-Security-Policy'); html = html.replace('<!--CSP-->', `<meta http-equiv="Content-Security-Policy" content="${CANDS[cand]}">`); }
        else { res.setHeader('Content-Security-Policy', CANDS[cand]); html = html.replace('<!--CSP-->', ''); }
        return send(res, 200, TYPES['.html'], html);
      }
      if (!ASSETS.has(file)) return sendText(res, 404, 'not found');
      return send(res, 200, TYPES[path.extname(file)], read(file));
    }
    if ((m = p.match(/^\/t\/([A-Za-z0-9.-]+)$/))) { // 追加の試し T1・T4・T5 の置き場(札は meta だけにするので頭の札は外す)
      if (TPAGES.has(m[1])) { res.removeHeader('Content-Security-Policy'); return send(res, 200, TYPES['.html'], read(m[1])); }
      if (!ASSETS.has(m[1])) return sendText(res, 404, 'not found');
      return send(res, 200, TYPES[path.extname(m[1])], read(m[1]));
    }
    if (p === '/parent-canvas.html') { // ?open=1 = 親の札から frame-src の縛りを外す(窓の側の守りだけを測るため。本体では使わない)
      if (u.searchParams.get('open') === '1') res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; connect-src 'self'; frame-src *");
    }
    if (p === '/parent-canvas.html') return send(res, 200, TYPES['.html'], read('parent-canvas.html'));
    if (p === '/parent-canvas.js') return send(res, 200, TYPES['.js'], read('parent-canvas.js'));
    if (p === CANVAS_PATH || CANVAS_TEST[p]) {
      const t = p === CANVAS_PATH ? { csp: frameCsp(p), agent: 'canvas-agent.js' } : CANVAS_TEST[p];
      const nonce = crypto.randomBytes(16).toString('base64');
      res.setHeader('Content-Security-Policy', t.csp.replace('@N', nonce));
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
      const q = u.searchParams;
      const kase = /^[a-g]$/.test(q.get('case') ?? '') ? q.get('case') : 'a';
      const stop = /^[0-3]$/.test(q.get('stop') ?? '') ? q.get('stop') : '0';
      const T = `http://127.0.0.1:8832/x?case=${kase}&stop=${stop}`;
      const head = kase === 'd' && p === NAV_PATH ? `<meta http-equiv="refresh" content="0;url=${T}">` : '';
      const link = kase === 'e' && p === NAV_PATH ? `<a id="l" href="${T}">link</a>` : '';
      return send(res, 200, TYPES['.html'], `<!doctype html><html data-case="${kase}" data-stop="${stop}"><head><meta charset="utf-8">${head}</head><body>${link}<script nonce="${nonce}">${read(t.agent)}</script></body></html>`);
    }
    if (p === '/parent.html') return send(res, 200, TYPES['.html'], read('parent.html'));
    if (p === '/parent.js') return send(res, 200, TYPES['.js'], read('parent.js'));
    if (p === '/frame/frame-agent.js') { if (mode === 'open') res.removeHeader('Cross-Origin-Resource-Policy'); } 
    if (p === '/frame/frame-agent.js') return send(res, 200, TYPES['.js'], read('frame-agent.js'));
    if ((m = p.match(/^\/frame\/(F[1-6])\.html$/))) {
      const f = FRAMES[m[1]];
      const nonce = crypto.randomBytes(16).toString('base64');
      if (f.csp) res.setHeader('Content-Security-Policy', f.csp.replace('@N', nonce));
      if (f.xfo) res.setHeader('X-Frame-Options', f.xfo);
      const agent = f.how === 'nonce' ? `<script nonce="${nonce}">${read('frame-agent.js')}</script>` : '<script src="/frame/frame-agent.js"></script>';
      return send(res, 200, TYPES['.html'], `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="target">a</div><div id="t2">b</div><div id="t3">c</div><div id="t4">d</div>${agent}</body></html>`);
    }
    if (p === '/') return sendText(res, 200, 'tameshi server');
    return sendText(res, 404, 'not found');
  }

  let server;
  if (mode === 'guard') {
    server = await createLocalServer(handler, { port });
  } else {
    server = http.createServer(async (req, res) => {
      setSecurityHeaders(res);
      const p = new URL(req.url, 'http://127.0.0.1').pathname;
      const open = req.method === 'GET' && p.startsWith('/frame/') && !p.endsWith('.html');
      if (!open) {
        const bad = checkRequest(req, { port: server.address().port });
        if (bad) return sendText(res, bad.status, bad.reason);
      }
      try { await handler(req, res); } catch { if (!res.headersSent) sendText(res, 500, 'server error'); }
    });
    await listenLocal(server, port);
  }
  server.on('request', (req, res) => {
    res.on('finish', () => events.push({ method: req.method, url: req.url, status: res.statusCode, origin: req.headers.origin ?? null, site: req.headers['sec-fetch-site'] ?? null }));
  });
  return {
    server, events, saveDir, port: server.address().port,
    files: () => fs.readdirSync(saveDir).filter(f => f.endsWith('.txt')).map(f => ({ f, body: fs.readFileSync(path.join(saveDir, f), 'utf8') })),
    stop: () => new Promise(r => { server.closeAllConnections?.(); server.close(() => r()); }),
  };
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const s = await start();
    console.log(`試しのサーバー: http://127.0.0.1:${s.port}/ (止めるのは Ctrl+C)`);
  } catch (e) {
    console.error(e.code === 'EADDRINUSE' ? `番号 ${PORT} がふさがっています。止まります(ほかの物は止めません)。` : String(e));
    process.exit(2);
  }
}
