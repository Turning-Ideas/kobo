// ノーコードサイト工房のサーバー(設計書 3-7・4-1〜4-3・4-6。単位 5)。
// 使い方: node server.mjs  (127.0.0.1 の 8830 だけ。止めるのは Ctrl+C)。8830 がふさがっていたら、別の番号にせず止まる。
// Node の標準の機能と lib/mamori.mjs(守りの部品)だけ。外への通信なし。
//
// 窓のページ(public/canvas.html)の約束(単位 10 が作る側):
//   - 本文のどこかに <!--AGENT--> を 1 つ書く。サーバーが、そこに <script nonce="…">窓の JS</script> を差しこむ
//   - 窓の JS(public/canvas-agent.js)の中の "__PARENT_ORIGIN__"(引用符つき)を、親の出どころ("http://127.0.0.1:8830")に置きかえる
//   - 窓の JS は単独では読ませない(/canvas-agent.js は 404)。元のファイルに </script か <!-- があれば、返さずに止まる(500)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createLocalServer, readJson, safeJoin, urlToFile, sendText, DEFAULT_CSP, checkRequest, setSecurityHeaders } from './lib/mamori.mjs';
import { createStore, isSiteId } from './lib/store.mjs';
import { createBackup } from './lib/backup.mjs';
import { createTemplates } from './lib/templates.mjs';
import { exportSite, previewSite } from './lib/export.mjs';
import { receiveImage, setHidden, LIMITS as IMG_LIMITS } from './lib/assets.mjs';
import { LIMITS as MODEL_LIMITS } from './public/shared/model.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_PORT = 8830;
export const SAVE_LIMIT = 5 * 1024 * 1024; // 保存の上限 5MB【案】

// 窓の札(設計書 4-6 の 2。1 字も変えない)。@N は返事ごとの乱数に置きかえる
export const CANVAS_CSP = "default-src 'none'; script-src 'nonce-@N'; style-src 'self'; img-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts";

// プレビューの枠の札(設計書 第 4 版 書き戻し 2 の 10-2。1 字も変えない)。外の住所は無い。blob: は、枠が受けた中身から自分で作った物だけ
export const PV_CSP = "default-src 'none'; script-src 'self' blob:; style-src blob:; img-src blob:; font-src blob:; media-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts";
// プレビューの枠の係(/pv-agent.js)は、砂場の枠(出どころ null)が読む。ブラウザは、その読む頼みに「よそのサイトから(cross-site)」と書く。
// GET・HEAD の /pv-agent.js で、頼みの種類が no-cors・読みこむ物が script・Origin の頭が無い形に限って、その 1 項目を見ない形で確かめる(下見と同じ考え方)。
// 係の JS は秘密を持たない(だれが読んでも同じ字)。ほかの確かめ(この PC の中か・中継の印・Host)は全部そのまま。
export const PV_AGENT_PATH = '/pv-agent.js';
export function pvAgentReadView(req) {
  if ((req.method !== 'GET' && req.method !== 'HEAD') || req.url !== PV_AGENT_PATH) return null;
  if (req.headers['sec-fetch-site'] !== 'cross-site') return null; // ふつうの確かめで足りる
  if (req.headers['sec-fetch-mode'] !== 'no-cors' || req.headers['sec-fetch-dest'] !== 'script' || req.headers.origin !== undefined) return null;
  const headers = { ...req.headers };
  delete headers['sec-fetch-site'];
  return { socket: req.socket, method: req.method, headers };
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.mp4': 'video/mp4', '.webm': 'video/webm', // 動画(第 4 版 11 章)
  '.woff2': 'font/woff2', // 字の形(public/fonts/。設計書 第 4 版 書き戻し 2 の 10-3)
};
const IMG_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp4', '.webm']);
const PREVIEW_EXT = new Set(['.html', '.css', '.js', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp4', '.webm', '.woff2']); // 下見に .json は出さない(.woff2 = 字の形。Z4)
// 下見の札: 既定の札に sandbox allow-scripts を足す(出どころが null になり、道具の保存の口へ届かない)
export const PREVIEW_CSP = `${DEFAULT_CSP}; sandbox allow-scripts`;

// 下見の道か(GET・HEAD の /preview/<12 字>/…)。handler と、下見だけの確かめの入口の両方が、同じ決め方を使う
const PREVIEW_PATH = /^\/preview\/([a-z0-9]{12})(\/.*)$/;
const PREVIEW_FONT = /^\/preview\/[a-z0-9]{12}\/fonts\/[a-z0-9-]{1,40}--[a-z0-9-]{1,40}\.woff2$/; // 下見の中の字のファイル(書き出しと同じ道)
const FONT_LICENSE = /^\/fonts\/([a-z0-9-]{1,40})\/LICENSE$/; // 字の形のライセンスの文(拡張子が無いので、ここで名前を決めて出す)
const PREVIEW_DESTS = new Set(['document', 'style', 'script', 'image']); // 下見のページが読みこむ物の種類だけ(frame・embed・object などは通さない)
export function previewPathOf(method, url) {
  if (method !== 'GET' && method !== 'HEAD') return null;
  let p;
  try { p = decodeURIComponent(String(url).split('?')[0]); } catch { return null; }
  return PREVIEW_PATH.exec(p);
}
// 下見のページは出どころが null(sandbox の札)なので、そこから style.css・絵・motion.js・ほかのページを読む頼みは、
// ブラウザが「よそのサイトから(Sec-Fetch-Site: cross-site)」と書いて送る。守りの部品の確かめは、その読む頼みを断る。
// 下見の GET だけ、次の形に限って、その 1 項目(cross-site)を見ない形で確かめる。ほかの確かめ(このPCの中か・中継の印・Host)は全部そのまま。
//   頼みの種類(Sec-Fetch-Mode)が navigate か no-cors で、Origin の頭が無く(CORS で中身を読む頼みではない)、読みこむ物が document・style・script・image のどれか
// その形でなければ、ふつうの確かめ(よそからは 403)に回す。
export function previewReadView(req) {
  if (req.headers['sec-fetch-site'] !== 'cross-site') return null; // ふつうの確かめで足りる
  const mode = req.headers['sec-fetch-mode'];
  const dest = req.headers['sec-fetch-dest'];
  // 字の形(Z4): ブラウザは、字のファイルをいつも「中身を読む頼み(cors)」で読み、出どころ null のページは Origin: null と書く。
  // 下見の fonts/ の .woff2 で、その形(cors・font・Origin が null)の時だけ、上と同じく 1 項目を見ない形で確かめる
  if (dest === 'font') {
    if (mode !== 'cors' || req.headers.origin !== 'null' || !PREVIEW_FONT.test(String(req.url).split('?')[0])) return null;
    const h = { ...req.headers };
    delete h['sec-fetch-site'];
    return { socket: req.socket, method: req.method, headers: h };
  }
  if ((mode !== 'navigate' && mode !== 'no-cors') || req.headers.origin !== undefined || !PREVIEW_DESTS.has(dest)) return null;
  const headers = { ...req.headers };
  delete headers['sec-fetch-site'];
  return { socket: req.socket, method: req.method, headers };
}

function send(res, status, type, body) { res.writeHead(status, { 'Content-Type': type }); res.end(body); }
function sendJson(res, status, obj) { send(res, status, 'application/json; charset=utf-8', JSON.stringify(obj)); }
const notFound = (res) => sendText(res, 404, 'not found');

// 公開用のフォルダ(root)の中のファイルだけを出す。ファイルでなければ false
function sendFile(res, file, { onlyExt } = {}) {
  if (!file) return false;
  const ext = path.extname(file).toLowerCase();
  if (!TYPES[ext] || (onlyExt && !onlyExt.has(ext))) return false;
  let st;
  try { st = fs.statSync(file); } catch { return false; }
  if (!st.isFile()) return false;
  send(res, 200, TYPES[ext], fs.readFileSync(file));
  return true;
}

export function startOutDir() { return path.join(ROOT, '出力'); }

export async function start({ port = DEFAULT_PORT, outDir = startOutDir(), publicDir = path.join(ROOT, 'public'), now, log, backupEveryMs, backupLimit, templatesDir } = {}) {
  const store = createStore({ outDir, now });
  const templates = createTemplates({ store, templatesDir: templatesDir ?? path.join(path.resolve(publicDir), 'templates'), now });
  const backup = createBackup({ store, now, ...(backupLimit ? { limitBytes: backupLimit } : {}) });
  let timer = null;
  const pubDir = path.resolve(publicDir);
  const previewRoot = path.join(store.outDir, '下見');
  const imgRoot = store.sitesRoot;
  let server;
  const canvasFiles = new Set(['canvas.html', 'canvas-agent.js'].map((n) => path.resolve(pubDir, n).toLowerCase()));
  const isCanvasFile = (f) => canvasFiles.has(path.resolve(f).toLowerCase());
  const pvFile = path.resolve(pubDir, 'pv.html').toLowerCase();
  const isPvFile = (f) => path.resolve(f).toLowerCase() === pvFile;
  // プレビューの枠のページ: 決まった札(PV_CSP)で返す。枠に入れてよいのは、同じ出どころの画面だけ
  function sendPv(res) {
    res.setHeader('Content-Security-Policy', PV_CSP);
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    send(res, 200, TYPES['.html'], fs.readFileSync(path.join(pubDir, 'pv.html')));
  }
  const netRoot = path.resolve(pubDir, 'net').toLowerCase(); // ネット版の部品(public/net/)は、PC の工房では出さない(設計書 N14)
  const isNetFile = (f) => { const r = path.resolve(f).toLowerCase(); return r === netRoot || r.startsWith(netRoot + path.sep); };

  // 窓のページ: 返すたびに nonce を作り、窓の JS を nonce つきで中に差しこむ(4-6 の 2・3)
  function sendCanvas(res) {
    const tmpl = fs.readFileSync(path.join(pubDir, 'canvas.html'), 'utf8');
    let agent = fs.readFileSync(path.join(pubDir, 'canvas-agent.js'), 'utf8');
    if (/<\/script/i.test(agent) || agent.includes('<!--')) throw new Error('窓の JS に </script か <!-- が入っています。返しません');
    if (!tmpl.includes('<!--AGENT-->')) throw new Error('canvas.html に <!--AGENT--> がありません');
    const origin = `http://127.0.0.1:${server.address().port}`;
    agent = agent.split('"__PARENT_ORIGIN__"').join(JSON.stringify(origin));
    const nonce = crypto.randomBytes(16).toString('base64');
    const html = tmpl.replace('<!--AGENT-->', () => `<script nonce="${nonce}">${agent}</script>`);
    res.setHeader('Content-Security-Policy', CANVAS_CSP.replace('@N', nonce));
    res.setHeader('X-Frame-Options', 'SAMEORIGIN'); // Cache-Control: no-store は守りの部品が付けたまま(外さない)
    send(res, 200, TYPES['.html'], html);
  }

  // 絵の体(バイト)を読む。上限(10MB)は、読みきる前に守る: Content-Length が上限より大きければ 1 バイトも読まず断り、
  // 長さを言わない送り方でも、上限を超えた所で読むのをやめる(たくわえない)。戻り {ok, buf} か {ok:false, status, message}
  function readImageBody(req, limit) {
    return new Promise((resolve) => {
      const ct = String(req.headers['content-type'] || '').trim();
      if (ct && !/^(application\/octet-stream|image\/[a-z0-9.+-]+)\s*(;|$)/i.test(ct)) return resolve({ ok: false, status: 415, message: '絵のファイルだけ入れられます' });
      const tooBig = { ok: false, status: 413, message: '絵が大きすぎます(10MB まで)' };
      const declared = Number(req.headers['content-length']);
      if (declared > limit) return resolve(tooBig);
      const chunks = [];
      let size = 0;
      let done = false;
      const end = (v) => { if (!done) { done = true; resolve(v); } };
      req.on('data', (c) => { if (done) return; size += c.length; if (size > limit) { chunks.length = 0; return end(tooBig); } chunks.push(c); });
      req.on('end', () => end({ ok: true, buf: Buffer.concat(chunks) }));
      req.on('error', () => end({ ok: false, status: 400, message: '絵を受け取れませんでした' }));
    });
  }
  const sendResult = (res, r, okStatus, okBody) => sendJson(res, r.ok ? okStatus : r.status, r.ok ? okBody : r);

  async function api(req, res, pathname) {
    const parts = pathname.split('/').filter(Boolean); // ['api','sites',id,...]
    const isGet = req.method === 'GET' || req.method === 'HEAD';
    if (parts.length === 2) {
      if (isGet) return sendJson(res, 200, { ok: true, サイト: store.listSites(), 控えの知らせ: backup.warnings() });
      if (req.method === 'POST') {
        const body = await readJson(req, { limit: 10_000 });
        const r = store.createSite(body && typeof body === 'object' ? body.名前 : undefined);
        return sendJson(res, r.ok ? 201 : r.status, r.ok ? { ok: true, サイト: r.site } : r);
      }
      return sendText(res, 405, 'method not allowed');
    }
    const id = parts[2];
    if (!isSiteId(id)) return notFound(res);
    if (parts.length === 3) {
      if (!isGet) return sendText(res, 405, 'method not allowed');
      const r = store.openSite(id);
      return sendJson(res, r.ok ? 200 : r.status, r.ok ? { ok: true, サイト: r.site } : r);
    }
    const rest = parts.slice(3).join('/');
    if (req.method === 'POST' && rest === 'save') {
      const body = await readJson(req, { limit: SAVE_LIMIT });
      if (!body || typeof body !== 'object' || Array.isArray(body)) return sendJson(res, 400, { ok: false, message: '送られた形が正しくありません' });
      try { backup.beforeSave(id); } catch { /* 控えが取れなくても、保存は止めない */ }
      const r = store.saveSite(id, body.元の番号, body.サイト);
      return sendJson(res, r.ok ? 200 : r.status, r.ok ? { ok: true, 保存の番号: r.site.保存の番号, 保存した日時: r.site.保存した日時, サイト: r.site } : r);
    }
    // 控え(単位 6)。一覧は読むだけ。opened は、画面がサイトを開いた時に 1 度送る(GET は書かないため)【案】
    if (isGet && rest === 'backups') {
      const r = backup.list(id);
      return sendJson(res, r.ok ? 200 : r.status, r);
    }
    if (req.method === 'POST' && rest === 'opened') {
      let r;
      try { r = backup.onOpen(id); } catch { r = { ok: false, status: 500, message: '控えを取れませんでした' }; }
      return sendJson(res, r.ok ? 200 : r.status, r);
    }
    let bm;
    if (req.method === 'POST' && (bm = /^backups\/([^/]+)\/open-as-new$/.exec(rest))) {
      const r = backup.openAsNew(id, bm[1]);
      return sendJson(res, r.ok ? 201 : r.status, r.ok ? { ok: true, サイト: r.site } : r);
    }
    // 書き出し(単位 7)。POST だけ。GET は下の notFound(何も書かない)
    if (req.method === 'POST' && rest === 'export') {
      let r;
      try { r = exportSite({ store, backup, id }); } catch { r = { ok: false, status: 500, message: '書き出せませんでした。もう一度試してください' }; }
      return sendJson(res, r.ok ? 200 : r.status, r);
    }
    // 絵の口(単位 16 のサーバー側)。体は絵のバイトそのまま。名前は X-File-Name(encodeURIComponent した物。省略できる)
    if (req.method === 'POST' && rest === 'assets') {
      const got = await readImageBody(req, IMG_LIMITS.oneBytes);
      if (!got.ok) return sendJson(res, got.status, got);
      let originalName = '';
      try { originalName = decodeURIComponent(String(req.headers['x-file-name'] || '').slice(0, 1000)); } catch { originalName = ''; }
      const r = store.updateAssets(id, (records) => {
        if (records.length >= MODEL_LIMITS.絵の数) return { ok: false, status: 413, message: `絵は ${MODEL_LIMITS.絵の数} 枚までです` };
        const dir = safeJoin(store.siteDir(id), '絵');
        if (!dir) return { ok: false, status: 500, message: '絵を置く場所が正しくありません' };
        const x = receiveImage({ dir, buf: got.buf, originalName, records });
        return x.ok ? { ok: true, records: [...records, x.record], x } : x;
      });
      if (!r.ok) return sendJson(res, r.status, r);
      const x = r.result.x;
      return sendJson(res, 201, { ok: true, 絵: x.record, 絵の一覧: r.site.絵, 見る道: `/site-img/${id}/${x.record.ファイル}`, 外した数: x.removed, 知らせ: x.notice, 注意: x.warning });
    }
    // 隠す・戻す: 体は { "隠す": true か false }。ファイルは消さない。隠した絵も /site-img/ で出る(「隠した絵を見る」で戻す時に見せるため)【案】
    let am;
    if (req.method === 'POST' && (am = /^assets\/([a-z0-9]{1,12})\/hide$/.exec(rest))) {
      const body = await readJson(req, { limit: 1000 });
      if (!body || typeof body !== 'object' || typeof body.隠す !== 'boolean') return sendJson(res, 400, { ok: false, message: '送られた形が正しくありません(隠す は true か false)' });
      const r = store.updateAssets(id, (records) => {
        const h = setHidden(records, am[1], body.隠す);
        return h.ok ? { ok: true, records: h.records, record: h.record } : { ok: false, status: 404, message: h.message };
      });
      return sendResult(res, r, 200, r.ok ? { ok: true, 絵: r.result.record, 絵の一覧: r.site.絵 } : null);
    }
    // 下見(単位 20 のサーバー側)。POST だけ。書き出しと同じ中身を 出力/下見/<id>/ に作る(控えは取らない)。GET は書かない
    if (req.method === 'POST' && rest === 'preview') {
      let r;
      try { r = previewSite({ store, id }); } catch { r = { ok: false, status: 500, message: '下見を作れませんでした。もう一度試してください' }; }
      return sendJson(res, r.ok ? 200 : r.status, r);
    }
    // 「このタブの形を新しいサイトとして残す」: 絵を持ち越す【案】
    if (req.method === 'POST' && rest === 'save-as-new') {
      const body = await readJson(req, { limit: SAVE_LIMIT });
      if (!body || typeof body !== 'object' || Array.isArray(body)) return sendJson(res, 400, { ok: false, message: '送られた形が正しくありません' });
      const r = store.createFrom(id, body.サイト, body.名前);
      return sendJson(res, r.ok ? 201 : r.status, r.ok ? { ok: true, サイト: r.site, 写せなかった絵: r.写せなかった絵 } : r);
    }
    return notFound(res);
  }

  // テンプレート(W20)。一覧は読むだけ。開くは POST { テンプレート: 名簿の名前, 名前?: 新しいサイトの名前 } → 201 { ok, サイト }
  async function templatesApi(req, res, pathname) {
    if (pathname === '/api/templates') {
      if (req.method === 'GET' || req.method === 'HEAD') return sendJson(res, 200, { ok: true, テンプレート: templates.list() });
      return sendText(res, 405, 'method not allowed');
    }
    if (pathname === '/api/templates/open') {
      if (req.method !== 'POST') return sendText(res, 405, 'method not allowed');
      const body = await readJson(req, { limit: 10_000 });
      if (!body || typeof body !== 'object' || Array.isArray(body)) return sendJson(res, 400, { ok: false, message: '送られた形が正しくありません' });
      const r = templates.open(body.テンプレート, body.名前);
      return sendJson(res, r.ok ? 201 : r.status, r.ok ? { ok: true, サイト: r.site } : r);
    }
    return notFound(res);
  }

  async function handler(req, res) {
    const rawPath = req.url.split('?')[0];
    let pathname;
    try { pathname = decodeURIComponent(rawPath); } catch { return sendText(res, 400, 'bad request'); }

    if (pathname === '/api/templates' || pathname.startsWith('/api/templates/')) return templatesApi(req, res, pathname);
    if (pathname === '/api/sites' || pathname.startsWith('/api/sites/')) return api(req, res, pathname);
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'method not allowed');

    let m;
    if ((m = /^\/site-img\/([a-z0-9]{12})\/([^/]+)$/.exec(pathname))) { // 絵: 出力/サイト/<id>/絵/ だけ
      const dir = safeJoin(imgRoot, `${m[1]}/絵`);
      return sendFile(res, dir && safeJoin(dir, m[2]), { onlyExt: IMG_EXT }) ? undefined : notFound(res);
    }
    if ((m = PREVIEW_PATH.exec(pathname))) { // 下見: 出力/下見/<id>/ だけ
      const dir = safeJoin(previewRoot, m[1]);
      const rel = m[2].endsWith('/') ? m[2] + 'index.html' : m[2];
      res.setHeader('Content-Security-Policy', PREVIEW_CSP);
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin'); // 出どころ null の下見のページが、自分の css・絵・js を読めるように。この道の返事だけ
      // 字のファイルだけ: 出どころ null のページが読めるように「どこからでも読める印」を付ける(中身は配られている字。秘密は無い。設計書 10-3)
      if (PREVIEW_FONT.test(pathname)) res.setHeader('Access-Control-Allow-Origin', '*');
      return sendFile(res, dir && safeJoin(dir, rel), { onlyExt: PREVIEW_EXT }) ? undefined : notFound(res);
    }
    // 入れかえ(W25): 「/」と「/index.html」は新しい画面(/v4/)へ送る。古い道 /?site=<id> は、同じサイトを新しい画面で開く
    if (pathname === '/' || pathname === '/index.html') {
      const q = new URLSearchParams(new URL(req.url, 'http://127.0.0.1').search); // 作り直した query だけ渡す(Location に生の字を入れない)
      const qs = q.toString();
      res.writeHead(302, { Location: '/v4/' + (qs ? '?' + qs : '') });
      return res.end();
    }
    if (req.url === '/canvas.html') return sendCanvas(res); // 完全一致の時だけ窓の札(?x や /x つきは、下で守りの部品の既定のまま)
    if (req.url === '/pv.html') return sendPv(res); // 完全一致の時だけ枠の札(ほかの書き方は、下で出さない)
    if (req.url === PV_AGENT_PATH) res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin'); // 出どころ null の枠が、自分の係を読めるように。この道の返事だけ
    if ((m = FONT_LICENSE.exec(pathname))) { // 字の形のライセンスの文(プレビューの計画が、書き出しと同じ中身を作るために読む)
      const dir = safeJoin(path.join(pubDir, 'fonts'), m[1]);
      const lic = dir && safeJoin(dir, 'LICENSE');
      let buf = null;
      try { buf = lic && fs.statSync(lic).isFile() ? fs.readFileSync(lic) : null; } catch { buf = null; }
      return buf ? send(res, 200, 'text/plain; charset=utf-8', buf) : notFound(res);
    }
    const low = pathname.toLowerCase();
    if (low === '/canvas-agent.js' || low.startsWith('/canvas.html') || low.startsWith('/pv.html')) return notFound(res); // 窓の JS は単独で読ませない・窓の型は完全一致の道だけ
    // 道具の画面: public/ だけ
    const file = urlToFile(pubDir, pathname.endsWith('/') ? pathname + 'index.html' : pathname);
    // 道を 2 回デコードされても(%252D・/./ など)、出るファイルが窓の 2 つなら出さない(道の字ではなく、出るファイルで見る)
    if (file && (isCanvasFile(file) || isNetFile(file) || isPvFile(file))) return notFound(res);
    return sendFile(res, file) ? undefined : notFound(res);
  }

  server = await createLocalServer(handler, { port, ...(log ? { log } : {}) }); // log は試験用(省略で、鍵を伏せて console.error)
  // 下見の GET だけ別の入口を通す(守りの部品の確かめは書きかえない。部品の checkRequest と setSecurityHeaders を、ここから呼ぶ)。ほかの頼みは、部品の入口のまま
  const mamoriEntry = server.listeners('request')[0];
  server.removeAllListeners('request');
  server.on('request', (req, res) => {
    const view = previewPathOf(req.method, req.url) ? previewReadView(req) : pvAgentReadView(req);
    if (!view) return mamoriEntry(req, res);
    setSecurityHeaders(res, {});
    const bad = checkRequest(view, { port: server.address().port });
    if (bad) return sendText(res, bad.status, bad.reason);
    Promise.resolve().then(() => handler(req, res)).catch(() => { if (!res.headersSent) sendText(res, 500, 'server error'); else res.destroy(); });
  });
  // 10 分ごとの控え(開いているサイトだけ。変更がある時だけ取る)。backupEveryMs=0 で動かさない
  const every = backupEveryMs ?? 60_000;
  if (every > 0) { timer = setInterval(() => { try { backup.tickAll(); } catch { /* 次に回す */ } }, every); timer.unref?.(); }
  return {
    server, store, backup, port: server.address().port, address: server.address(),
    stop: () => new Promise((r) => { if (timer) clearInterval(timer); server.closeAllConnections?.(); server.close(() => r()); }),
  };
}

// ふさがっていたら、別の番号にせず、やさしい文を返す(設計書 4-1)
export async function startOrExplain(opts = {}) {
  const port = opts.port ?? DEFAULT_PORT;
  try { return { ok: true, app: await start(opts) }; }
  catch (e) {
    if (e && e.code === 'EADDRINUSE') return { ok: false, message: `${port} が使われています。止まります(ほかの物は止めません)。` };
    return { ok: false, message: '始められませんでした。' + String(e && e.message ? e.message : e).slice(0, 200) };
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = await startOrExplain();
  if (!r.ok) { console.error(r.message); process.exit(2); }
  console.log(`ノーコードサイト工房: http://127.0.0.1:${r.app.port}/ (止めるのは Ctrl+C)`);
}
