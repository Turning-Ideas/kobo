// 置き場のまね(単位 N0a)。ネット版の ZIP の中身を、Cloudflare Pages の置き場のように、この PC の中だけ(空き番号)で配る。
// 使い方: node tests/net-okiba.mjs <フォルダ> [番号]   試験からは startOkiba(フォルダ) を呼ぶ。
// まねる動き(Cloudflare の動き方そのものは【確かめていない】。上げた後の確かめのページ N19 で見る):
//   1. `_headers` の規則を当てる。道の一致は `*`(何でも・「/」も含む)と `:名前`(「/」を含まない 1 区切り)。
//      同じ名前の札が 2 つの規則に当たれば「, 」でつなぐ。「! 札の名前」はその札を外す。
//   2. `/x.html` は `/x` へ 308 で移す。`/index.html` は `/` へ、`/a/index.html` は `/a/` へ。`/a` が a/index.html なら `/a/` へ移す【確かめていない】。
//   3. 無い道は `404.html` を 404 で返す。`404.html` が無ければ `index.html` を 200 で返す。
//   4. `_headers`・`_redirects` そのものは配らない(404 と同じ扱い)。
// 守りの部品(lib/mamori.mjs)の listenLocal(この PC の中だけ)・checkRequest(なりすまし断り)・safeJoin(道の抜け道断り)を使う。
// 札は `_headers` の物だけ付ける(部品の既定の札と二重にしない)。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { listenLocal, checkRequest, safeJoin } from '../lib/mamori.mjs';

export const MAX_RULES = 100;      // Cloudflare の規則の数の上限
export const MAX_LINE = 2000;      // 1 行の長さの上限

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.zip': 'application/zip', '.woff2': 'font/woff2',
};

// `_headers` の文を、規則の並び [{ path, set:[[名前,値]…], unset:[名前…] }] にする。
export function parseHeaders(text) {
  const rules = [];
  let cur = null;
  for (const raw of String(text).split(/\r?\n/)) {
    if (raw.length > MAX_LINE) throw new Error(`_headers の 1 行が ${MAX_LINE} 字を超えています`);
    if (raw.trim() === '' || raw.trim().startsWith('#')) continue;
    if (!/^\s/.test(raw)) { cur = { path: raw.trim(), set: [], unset: [] }; rules.push(cur); continue; }
    if (!cur) throw new Error('_headers: 道の行の前に札の行があります');
    const line = raw.trim();
    if (line.startsWith('!')) { cur.unset.push(line.slice(1).trim().toLowerCase()); continue; }
    const i = line.indexOf(':');
    if (i < 1) throw new Error(`_headers: 札の行の形が違います: ${line.slice(0, 40)}`);
    cur.set.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
  }
  if (rules.length > MAX_RULES) throw new Error(`_headers の規則が ${MAX_RULES} を超えています(${rules.length})`);
  return rules;
}

// 規則の道(`*`・`:名前` つき)が、頼まれた道に当たるか。全体が合う事。大文字小文字は区別する。
export function matchPath(pattern, reqPath) {
  const src = pattern.split(/(\*|:[A-Za-z_][A-Za-z0-9_]*)/).map((p) => {
    if (p === '*') return '.*';
    if (/^:[A-Za-z_]/.test(p)) return '[^/]+';
    return p.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  }).join('');
  return new RegExp(`^${src}$`, 's').test(reqPath);
}

// 頼まれた道に当たる全部の規則から、札の一覧 { 小文字の名前: [名前, 値] } を作る。同じ名前は「, 」でつなぐ。
export function headersFor(rules, reqPath) {
  const out = new Map();
  for (const r of rules) {
    if (!matchPath(r.path, reqPath)) continue;
    for (const n of r.unset) out.delete(n);
    for (const [name, value] of r.set) {
      const k = name.toLowerCase();
      if (out.has(k)) out.get(k)[1] += `, ${value}`;
      else out.set(k, [name, value]);
    }
  }
  return out;
}

function isFile(f) { try { return fs.statSync(f).isFile(); } catch { return false; } }
function isDir(f) { try { return fs.statSync(f).isDirectory(); } catch { return false; } }

// 置き場を立てる。戻り値 { server, port, url, rules, close() }。番号を渡さなければ空き番号(0)。
export async function startOkiba(dir, { port = 0 } = {}) {
  const root = path.resolve(dir);
  if (!isDir(root)) throw new Error(`置き場のフォルダが見つかりません: ${dir}`);
  const hf = path.join(root, '_headers');
  const rules = isFile(hf) ? parseHeaders(fs.readFileSync(hf, 'utf8')) : [];
  let myPort = 0;

  function send(res, status, headers, body, method) {
    const h = {};
    for (const [name, value] of headers.values()) h[name] = value;
    h['content-length'] = Buffer.byteLength(body);
    res.writeHead(status, h);
    res.end(method === 'HEAD' ? undefined : body);
  }

  function serveFile(req, res, status, file, reqPath) {
    const headers = headersFor(rules, reqPath);
    if (!headers.has('content-type')) headers.set('content-type', ['Content-Type', TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream']);
    send(res, status, headers, fs.readFileSync(file), req.method);
  }

  function notFound(req, res, reqPath) {
    const nf = path.join(root, '404.html');
    if (isFile(nf)) return serveFile(req, res, 404, nf, reqPath);
    const ix = path.join(root, 'index.html');
    if (isFile(ix)) return serveFile(req, res, 200, ix, reqPath);
    send(res, 404, new Map([['content-type', ['Content-Type', 'text/plain; charset=utf-8']]]), 'Not Found', req.method);
  }

  function redirect(req, res, to, search) {
    // 移す時は、置き場の札を付けない【確かめていない】
    res.writeHead(308, { Location: to + search, 'content-length': 0 });
    res.end();
  }

  const server = http.createServer((req, res) => {
    try {
      // プレビューの枠の係(/pv-agent.js)は、砂場の枠(出どころ null)が script として読む。本物の置き場は、この頼みを断らない。
      // まねの「なりすまし断り」は、その形(GET・no-cors・script・Origin なし)に限って、cross-site の 1 項目を見ない(server.mjs の pvAgentReadView と同じ形)
      let view = req;
      if (req.url === '/pv-agent.js' && req.method === 'GET' && req.headers['sec-fetch-site'] === 'cross-site' && req.headers['sec-fetch-mode'] === 'no-cors' && req.headers['sec-fetch-dest'] === 'script' && req.headers.origin === undefined) {
        const headers = { ...req.headers }; delete headers['sec-fetch-site'];
        view = { socket: req.socket, method: req.method, headers };
      }
      const bad = checkRequest(view, { port: myPort });
      if (bad) { res.writeHead(bad.status, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Forbidden'); }
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { allow: 'GET, HEAD' }); return res.end(); }
      const q = req.url.indexOf('?');
      const rawPath = q < 0 ? req.url : req.url.slice(0, q);
      const search = q < 0 ? '' : req.url.slice(q);
      let reqPath;
      try { reqPath = decodeURIComponent(rawPath); } catch { return notFound(req, res, '/'); }
      if (!reqPath.startsWith('/')) return notFound(req, res, '/');

      // 配らない物と、道の抜け道(.. ・ 隠しファイル・外へのリンク)は、無い道と同じ
      const file = safeJoin(root, reqPath);
      if (!file) return notFound(req, res, reqPath);
      const rel = path.relative(root, file).split(path.sep).join('/');
      if (rel === '_headers' || rel === '_redirects') return notFound(req, res, reqPath);

      // `.html` つきの道は、取った道へ 308 で移す
      if (/\/index\.html$/.test(reqPath) && isFile(file)) return redirect(req, res, reqPath.slice(0, -'index.html'.length), search);
      if (/\.html$/.test(reqPath) && isFile(file)) return redirect(req, res, reqPath.slice(0, -'.html'.length), search);

      if (reqPath.endsWith('/')) {
        const ix = safeJoin(root, reqPath + 'index.html');
        if (ix && isFile(ix)) return serveFile(req, res, 200, ix, reqPath);
        return notFound(req, res, reqPath);
      }
      if (isFile(file)) return serveFile(req, res, 200, file, reqPath);
      const asHtml = safeJoin(root, reqPath + '.html');
      if (asHtml && isFile(asHtml)) return serveFile(req, res, 200, asHtml, reqPath);
      if (isDir(file)) {
        const ix = safeJoin(root, reqPath + '/index.html');
        if (ix && isFile(ix)) return redirect(req, res, reqPath + '/', search);
      }
      return notFound(req, res, reqPath);
    } catch (e) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Server Error');
    }
  });

  await listenLocal(server, port);
  myPort = server.address().port;
  return {
    server, port: myPort, url: `http://127.0.0.1:${myPort}`, rules,
    close: () => new Promise((resolve) => { server.close(() => resolve()); server.closeAllConnections?.(); }),
  };
}

// 命令から動かす: node tests/net-okiba.mjs <フォルダ> [番号]
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const dir = process.argv[2];
  if (!dir) { console.error('使い方: node tests/net-okiba.mjs <フォルダ> [番号]'); process.exit(2); }
  const p = Number(process.argv[3] || 0);
  if ([8830, 4800, 4801, 4910, 8765, 8770, 8807, 8820].includes(p)) { console.error('その番号は使えません'); process.exit(2); }
  startOkiba(dir, { port: p }).then((o) => { console.log(`置き場のまね: ${o.url}/  (止めるには Ctrl+C)`); }).catch((e) => { console.error(e.message); process.exit(1); });
}
void fileURLToPath;
