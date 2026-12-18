// ネット用に作る.mjs : ネット版の工房を、無料の置き場(Cloudflare Pages の予定)に上げられる形(中身のフォルダと ZIP)にする道具。単位 N21a。
// 使い方:
//   node ネット用に作る.mjs --出どころ https://<名前>.pages.dev        … 本番の形を作る
//   node ネット用に作る.mjs --出どころ https://<名前>.pages.dev --試し   … 窓・札・404・確かめのページだけの小さな試しを作る
//   試験用だけ: --出どころ http://127.0.0.1:<番号>(この形だけ http を許す)  ・  --出力先 <工房の 出力/ の中のフォルダ>
// 作る場所: 出力/ネット用/<年月日-時分>/中身/ と、同じフォルダの nocode-koubou-net_<ファイルの数>files_<指紋 8 字>.zip
//   (試しは フォルダ名の終わりに「-試し」・ZIP の名前は nocode-koubou-net-shiken_…)。同じ名前のフォルダがあれば -2・-3 …を付ける。
//   前のフォルダは触らない(消さない・書きかえない)。外へ通信しない。入れる物は 名簿(public/net/名簿.json)に載った物と、この道具が作る物だけ。
//
// この道具が作る物(中身/ の道):
//   canvas.html      … public/canvas.html の <!--AGENT--> に、窓の JS(canvas-agent.js。"__PARENT_ORIGIN__" を --出どころ に置きかえた物)を <script> で入れた物。
//                      札は nonce でなく sha256(その script の中身を UTF-8 で見た指紋)。
//   _headers         … public/net/_headers.tmpl の {{窓の指紋}} に、その sha256(base64 の 44 字)を入れた物
//   index.html       … いちばん上。/v4/ への案内
//   404.html         … 無い道の返事(これが無いと無い道にも index.html が 200 で返る)
//   shared/kuchi.mjs … ネット版の口に向ける 1 行 `export * from '../net/kuchi-net.mjs';`(頭にコメント)
//   v4/index.html    … public/v4/index.html に、次の 3 つを足した物
//       <meta name="koubou-origin" content="<--出どころ>">   … expectedOrigin を画面が読める 1 か所。fuda-check の checkStartup({ expectedOrigin }) へ渡す値。
//                                                              読み方: document.querySelector('meta[name="koubou-origin"]').content(札で止まらない=ただの字)
//       <script type="module" src="/net/fuda-check.mjs"> と <script type="module" src="/net/net-panel.js">(app.js の後ろ。net-panel.js が無い時は足さずに警告)
//       <link rel="stylesheet" href="/net/net-panel.css">(あれば)
//   名簿.json        … { 版, 出どころ, 窓の指紋, ファイル:[{ 道, 大きさ, 指紋(sha256 の 16 進) }…], 欠け:[…] }。自分(名簿.json)は載せない。
//
// ZIP の名前の「指紋 8 字」: 中身の全ファイル(名簿.json を含む)を道の順に並べ、「道 NUL sha256 の 16 進 改行」をつないだ字の sha256 の先頭 8 字。
//   zipFingerprint(ファイルの並び) として export してある(N21b の確かめる道具が同じ式で数える)。ZIP の中の並びも道の順。
// 同じ元から 2 回作ると、中身も ZIP の中身も同じ(日時はフォルダ名にだけ入る)。
import { banCheck, baseCheck, lastBan, contentPrint, findRoot, isShallow } from './版の道具.mjs';
import { W, re } from './外に出さない言葉.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeZip } from './public/core/zip.mjs';
import { ownerOnly } from './見張り.mjs';
import { KAGI_ORIGIN } from './public/net/gh-config.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const OUT_BASE = path.join(ROOT, '出力', 'ネット用');
const TEXT_EXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg']);
const ALLOWED_EXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.png', '.webp', '.jpg', '.gif', '.svg', '.woff2']); // .woff2 = 字の形(public/fonts/。名簿の「写す」に 1 つずつ書く。「フォルダ」には入れない)
const BLOCK_PORTS = [8830, 4800, 4801, 4910, 8765, 8770, 8807, 8820];
// 作る側でも、社内の言葉・PC の道が入らないように止める(全部の確かめは N21b の道具)
const BAD_WORDS = [re(W.name), re(W.co, 'i'), re(W.office), re(W.checker), re(W.downloads), /\b[A-Za-z]:\\{1,2}[A-Za-z]/, /\\Users\\/, /\/Users\//, /\/home\//, re(W.pcUser, 'i'), re(W.account, 'i')];

export const WINDOW_TOKEN = '__PARENT_ORIGIN__';

function fail(msg) { const e = new Error(msg); e.やさしい = true; return e; }
const sha256hex = (b) => crypto.createHash('sha256').update(b).digest('hex');
const sha256b64 = (b) => crypto.createHash('sha256').update(b).digest('base64');

// --出どころ の形を確かめて、同じ字を返す。https の名前だけ(道・?・#・番号・ログイン情報が無い形)。試験用だけ http://127.0.0.1:<番号>
export function checkOrigin(s) {
  if (typeof s !== 'string' || !s) throw fail('--出どころ を書いてください(例: https://名前.pages.dev)');
  let u;
  try { u = new URL(s); } catch { throw fail(`--出どころ の形が違います: ${s}`); }
  if (s !== u.origin) throw fail('--出どころ は、道・?・# の無い形(https://名前.pages.dev)だけです');
  if (u.protocol === 'https:') {
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(u.hostname) || /^[0-9.]+$/.test(u.hostname) || u.port) {
      throw fail('--出どころ の https は、名前のついたサイト(番号なし)だけです');
    }
    return s;
  }
  if (u.protocol === 'http:' && u.hostname === '127.0.0.1' && u.port) {
    if (BLOCK_PORTS.includes(Number(u.port))) throw fail('その番号は使えません');
    return s;
  }
  throw fail('--出どころ は https:// で始まる形だけです(試験用に http://127.0.0.1:番号 だけ許します)');
}

function readRoster() {
  const r = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'net', '名簿.json'), 'utf8'));
  for (const k of ['写す', '作る', 'あれば', '試し']) if (!r[k]) throw fail(`名簿.json に ${k} がありません`);
  return r;
}

export function rosterProblem(p) {
  if (typeof p !== 'string' || !p || p.startsWith('/') || p.includes('\\') || p.split('/').some((s) => s === '' || s === '..' || s.startsWith('.'))) return '道の形が違います';
  const ext = path.extname(p).toLowerCase();
  const base = path.basename(p);
  if (/^(出力|tests|試し|lib)\//.test(p) || p === 'server.mjs' || base === 'canvas-agent.js' || ext === '.md') return '入れてはいけない物です';
  if (!ALLOWED_EXT.has(ext) && base !== 'LICENSE' && base !== '_headers') return '入れてよい種類ではありません';
  return null;
}

function stampName(now) {
  const f = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const o = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  return `${o.year}${o.month}${o.day}-${o.hour}${o.minute}`;
}

// プレビューの枠(pv.html)の札(設計書 第 4 版 書き戻し 2 の 10-2。server.mjs の PV_CSP と同じ字。tests/z6-pv.test.mjs が見張る)
export const PV_CSP = "default-src 'none'; script-src 'self' blob:; style-src blob:; img-src blob:; font-src blob:; media-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts";

// 窓の JS を入れた canvas.html を作る。{ html, 指紋(base64) }
export function buildCanvas(origin) {
  const tmpl = fs.readFileSync(path.join(PUBLIC, 'canvas.html'), 'utf8');
  let agent = fs.readFileSync(path.join(PUBLIC, 'canvas-agent.js'), 'utf8');
  if (/<\/script/i.test(agent) || agent.includes('<!--')) throw fail('窓の JS に </script か <!-- が入っています。作りません');
  if (!tmpl.includes('<!--AGENT-->')) throw fail('canvas.html に <!--AGENT--> がありません');
  if (!agent.includes(`"${WINDOW_TOKEN}"`)) throw fail('窓の JS に親の出どころの印がありません');
  agent = agent.split(`"${WINDOW_TOKEN}"`).join(JSON.stringify(origin));
  const hash = sha256b64(Buffer.from(agent, 'utf8'));
  return { html: tmpl.replace('<!--AGENT-->', () => `<script>${agent}</script>`), 指紋: hash };
}

const INDEX_HTML = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="0;url=/v4/">
<title>ノーコードサイト工房</title>
<link rel="stylesheet" href="/net/page.css">
</head>
<body>
<main class="page">
<h1>ノーコードサイト工房</h1>
<p>工房の画面は、こちらです。自動で開かない時は、下の言葉を押してください。</p>
<p><a href="/v4/">工房を開く</a></p>
<p class="nav"><a href="/net/about.html">使い方と注意</a> / <a href="/net/licenses.html">権利の表示</a></p>
</main>
</body>
</html>
`;

const NOT_FOUND_HTML = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ページが見つかりません - ノーコードサイト工房</title>
<link rel="stylesheet" href="/net/page.css">
</head>
<body>
<main class="page">
<h1>ページが見つかりません</h1>
<p>開こうとした住所には、ページがありません。住所を打ち間違えていないか、見てください。</p>
<p><a href="/v4/">工房を開く</a></p>
</main>
</body>
</html>
`;

const TRIAL_INDEX_HTML = INDEX_HTML.replace('<h1>ノーコードサイト工房</h1>', '<h1>ノーコードサイト工房(試し)</h1>')
  .replace('<p>工房の画面は、こちらです。自動で開かない時は、下の言葉を押してください。</p>', '<p>これは、置き場の動きを確かめるための試しです。確かめのページは、下の言葉から開けます。</p>')
  .replace('<meta http-equiv="refresh" content="0;url=/v4/">\n', '')
  .replace('<p><a href="/v4/">工房を開く</a></p>', '<p><a href="/net/kakunin.html">確かめのページ</a></p>')
  .replace(/<p class="nav">.*<\/p>\n/, '');

const KUCHI_MJS = `// ネット版の口(ネット用に作る.mjs が作った 1 行)。PC 版の shared/kuchi.mjs と同じ名前を、ブラウザの中だけで答える口に向ける。
export * from '../net/kuchi-net.mjs';
`;

function escAttr(s) { return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }

function buildV4Index(origin, have) {
  return v4IndexFrom(fs.readFileSync(path.join(PUBLIC, 'v4', 'index.html'), 'utf8'), origin, have);
}
// 試験できるように、字から作る所を分けた
export function v4IndexFrom(html, origin, have = new Set()) {
  const a = '<link rel="stylesheet" href="/v4/editor.css">';
  const b = '<script type="module" src="/v4/app.js"></script>';
  if (!html.includes(a) || !html.includes(b)) throw fail('v4/index.html の形が変わっています(足す位置が見つかりません)');
  let head = `${a}\n<meta name="koubou-origin" content="${escAttr(origin)}">`;
  if (have.has('net/net-panel.css')) head += '\n<link rel="stylesheet" href="/net/net-panel.css">';
  let tail = `${b}\n<script type="module" src="/net/fuda-check.mjs"></script>`;
  if (have.has('net/net-panel.js')) tail += '\n<script type="module" src="/net/net-panel.js"></script>';
  return withWipe(html.replace(a, () => head).replace(b, () => tail), 'v4/index.html');
}

// 前の作りの鍵を消す script を <head> のいちばん上に置く(AI の書いた物より先に動かす。安全点検 中-2)。
// 字の位置でなく形で見る: ページは「<!doctype html> → <html …> → <head>」で始まり、その前に何も無い事(注釈・title・template で <head> の字を包む形を通さない。点検 2026-12-12 S-2)。
// script の無いページには入れない(動く物が無いので、鍵を読めない)。工房の住所に載る HTML の全部に当てる(canvas.html と pv.html は砂場の中で保存に届かないので別。T-4・Z6)
export const WIPE = '<script src="/net/wipe-old.js"></script>';
const HEAD_START = /^\uFEFF?\s*<!doctype html>\s*<html(?:\s[^<>]*)?>\s*<head>/i;
export function withWipe(html, name = 'ページ') {
  if (!/<script/i.test(html)) return html;
  const m = HEAD_START.exec(html);
  if (!m) throw fail(`${name} の始まりが「<!doctype html> <html> <head>」の形ではありません(古い鍵を消す script を、いちばん先に置けません)`);
  if ((html.match(/<head[\s>]/gi) || []).length !== 1) throw fail(`${name} の <head> が 1 つではありません`);
  const out = html.slice(0, m[0].length) + '\n' + WIPE + html.slice(m[0].length);
  if (out.search(/<script/i) !== out.indexOf(WIPE)) throw fail(`${name} で、古い鍵を消す script より前に script があります`);
  return out;
}

// 絵(.svg)は、直接開くと工房の住所の文書として動く。動く物(script・foreignObject・ほかの文書を入れる物・on…=・javascript:)を、名前空間の頭つきでも落とす(点検 2026-12-12 S-4)
export function svgProblem(text) {
  const t = String(text);
  if (/<\s*(?:[\w.-]+\s*:\s*)?script[\s>\/]/i.test(t)) return '絵(.svg)の中の <script';
  if (/<\s*(?:[\w.-]+\s*:\s*)?(?:foreignObject|iframe|embed|object|handler|listener|set|animate\w*)[\s>\/]/i.test(t) && /<\s*(?:[\w.-]+\s*:\s*)?(?:foreignObject|iframe|embed|object|handler|listener)[\s>\/]/i.test(t)) return '絵(.svg)の中の、ほかの文書を入れる物';
  if (/[\s"'\/]on[a-z]+\s*=/i.test(t)) return '絵(.svg)の中の on…= の命令';
  if (/(?:href|src)\s*=\s*["']?\s*(?:javascript|data\s*:\s*text\/html)/i.test(t)) return '絵(.svg)の中の javascript: の行き先';
  if (/<!ENTITY/i.test(t)) return '絵(.svg)の中の ENTITY';
  return null;
}

export function zipFingerprint(files) {
  const h = crypto.createHash('sha256');
  for (const f of [...files].sort((x, y) => (x.道 < y.道 ? -1 : x.道 > y.道 ? 1 : 0))) h.update(`${f.道}\0${sha256hex(f.データ)}\n`);
  return h.digest('hex').slice(0, 8);
}

function scanBad(p, buf) {
  if (!TEXT_EXT.has(path.extname(p).toLowerCase())) return;
  const text = buf.toString('utf8');
  for (const re of BAD_WORDS) if (re.test(text)) throw fail(`${p} に、入れてはいけない言葉・道の形があります(${re})。直してから作ってください`);
}

const FOLDER_SKIP = [/^kagi\//, /\.md$/, /\.tmpl$/, /^net\/名簿\.json$/];
// public の下のフォルダを、近道(リンク)を通らずにたどる。道は public からの「/」区切り。近道があれば止める
export function byFolder({ folders = [], skip = new Set(), walk = walkPublic }) {
  const out = [];
  for (const dir of folders) {
    if (!/^[a-z0-9-]+\/$/.test(dir)) throw fail(`名簿の「フォルダ」の形が違います: ${dir}`);
    for (const p of walk(dir)) if (!skip.has(p) && !FOLDER_SKIP.some((re) => re.test(p)) && !out.includes(p)) out.push(p);
  }
  return out;
}
export function walkPublic(dir, base = PUBLIC) {
  const out = [];
  const go = (rel) => {
    const abs = path.join(base, ...rel.split('/').filter(Boolean));
    if (!fs.existsSync(abs)) return;
    for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
      const p = rel + e.name;
      if (e.isSymbolicLink()) throw fail(`近道(リンク)は載せません: ${p}`);
      if (e.isDirectory()) go(p + '/');
      else if (e.isFile()) out.push(p);
    }
  };
  go(dir);
  return out.sort();
}

// 中身の全ファイルを集める(まだ書かない)。{ files:[{道,データ}], 窓の指紋, 欠け:[道…] }
export function collect({ origin, 試し = false, 工房 = null, 鍵の窓 = KAGI_ORIGIN }) {
  checkOrigin(origin);
  checkOrigin(鍵の窓);
  const r = readRoster();
  const sec = 試し ? { 写す: r.試し.写す, 作る: r.試し.作る, あれば: r.試し.あれば } : { 写す: r.写す, 作る: r.作る, あれば: r.あれば };
  const files = new Map();
  const put = (p, data) => {
    const prob = rosterProblem(p);
    if (prob) throw fail(`名簿の ${p}: ${prob}`);
    if (files.has(p)) throw fail(`名簿に同じ道が 2 つあります: ${p}`);
    scanBad(p, data);
    const ext = path.extname(p).toLowerCase();
    if (ext === '.svg') { const sp = svgProblem(data.toString('utf8')); if (sp) throw fail(`${p}: ${sp} は載せません`); }
    if (ext === '.html' && p !== 'canvas.html' && p !== 'pv.html' && p !== 'v4/index.html') data = Buffer.from(withWipe(data.toString('utf8'), p), 'utf8');
    files.set(p, data);
  };
  for (const p of sec.写す) {
    const f = path.join(PUBLIC, p);
    if (!fs.existsSync(f)) throw fail(`名簿にあるファイルがありません: ${p}`);
    put(p, fs.readFileSync(f));
  }
  // フォルダの決まり(20-7 の 8): 本番は、名簿の「フォルダ」の下の物を、名簿に無くても載せる(AI が足した新しいファイルも載る)。
  // 載せないのは、鍵の窓(kagi/。別に作る)・説明(.md)・札の型(.tmpl)・名簿そのもの・作る物・あれば の物だけ。ほかは上と同じ確かめ(rosterProblem・scanBad)を通す
  if (!試し) for (const p of byFolder({ folders: r.フォルダ, skip: new Set([...files.keys(), ...sec.作る, ...sec.あれば]) })) put(p, fs.readFileSync(path.join(PUBLIC, p)));
  const have = new Set();
  const missing = [];
  for (const p of sec.あれば) {
    const f = path.join(PUBLIC, p);
    if (fs.existsSync(f)) { put(p, fs.readFileSync(f)); have.add(p); } else missing.push(p);
  }
  const canvas = buildCanvas(origin);
  const tmpl = fs.readFileSync(path.join(PUBLIC, 'net', '_headers.tmpl'), 'utf8');
  if (!tmpl.includes('{{窓の指紋}}')) throff('_headers.tmpl に {{窓の指紋}} がありません');
  const made = {
    'canvas.html': canvas.html,
    _headers: tmpl.split('{{窓の指紋}}').join(canvas.指紋).split('{{鍵の窓}}').join(鍵の窓),
    'index.html': 試し ? TRIAL_INDEX_HTML : INDEX_HTML,
    '404.html': NOT_FOUND_HTML,
    'shared/kuchi.mjs': KUCHI_MJS,
    'v4/index.html': 試し ? null : buildV4Index(origin, have),
  };
  for (const p of sec.作る) {
    if (!(p in made) || made[p] === null) throw fail(`名簿の「作る」に、作れない物があります: ${p}`);
    put(p, Buffer.from(made[p], 'utf8'));
  }
  const list = [...files.entries()].map(([道, データ]) => ({ 道, データ }));
  const roster = {
    版: 1, 出どころ: origin, 窓の指紋: `sha256-${canvas.指紋}`,
    ファイル: list.map((f) => ({ 道: f.道, 大きさ: f.データ.length, 指紋: sha256hex(f.データ) })).sort((x, y) => (x.道 < y.道 ? -1 : 1)),
    欠け: missing.sort(),
  };
  // 工房の版と中身の指紋(設計書 改善を集めるAI 第 2 稿の直し 4)。git が使えない時は入れない
  if (工房 && 工房.中身) { roster.工房の版 = 工房.版 || ''; roster.工房の中身 = 工房.中身; }
  list.push({ 道: '名簿.json', データ: Buffer.from(JSON.stringify(roster, null, 1) + '\n', 'utf8') });
  list.sort((x, y) => (x.道 < y.道 ? -1 : x.道 > y.道 ? 1 : 0));
  return { files: list, 窓の指紋: canvas.指紋, 欠け: roster.欠け };
}
function throff(m) { throw fail(m); }

// ---- 鍵の窓(設計書_使いながら直すAI 20 章)----
// 鍵の窓に載せるのは public/kagi/ の中と、下の持ち主の net の物だけ。どれも持ち主の物(見張りの OWNER_ONLY)でなければ作らない。
export const KAGI_NET = Object.freeze(['net/gh-call.mjs', 'net/gh-key.mjs', 'net/ai-key.mjs', 'net/kobo-key.mjs', 'net/ai-call.mjs', 'net/ai-schema.mjs', 'net/ai-prompt.mjs',
  'net/ai-budget.mjs', 'net/ai-voice-schema.mjs', 'net/ai-voice-prompt.mjs', 'net/gh-config.mjs', 'net/ai-page-data.mjs']);

// JS の読みこみの道を集める。戻り { specs:[…], dynamic:bool }。字でない import() は dynamic
export function importsOf(text) {
  const t = String(text).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
  const specs = [];
  for (const m of t.matchAll(/\b(?:import|export)\s*(?:[\w*{}\s,$]+?\s*from\s*)?(['"])([^'"\n]+)\1/g)) specs.push(m[2]);
  return { specs, dynamic: /\bimport\s*\(/.test(t) };
}
// HTML の読みこみ(script の src・link の href)
export function htmlRefs(text) {
  return [...String(text).matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*"([^"]+)"/gi)].map((m) => m[1]);
}

// 鍵の窓の中身を集める(書かない)。main: 工房の本番の住所
export function collectKagi({ origin, root = PUBLIC }) {
  checkOrigin(origin);
  const host = new URL(origin).host;
  const files = new Map();
  const add = (rel) => {
    const prob = rosterProblem(rel);
    if (prob) throw fail(`鍵の窓の ${rel}: ${prob}`);
    if (!ownerOnly('public/' + rel)) throw fail(`鍵の窓に、持ち主の物でない物があります: ${rel}`);
    const f = path.join(root, ...rel.split('/'));
    if (!fs.existsSync(f) || fs.lstatSync(f).isSymbolicLink() || !fs.statSync(f).isFile()) throw fail(`鍵の窓のファイルがありません: ${rel}`);
    const data = fs.readFileSync(f);
    scanBad(rel, data);
    files.set(rel, data);
  };
  const dir = path.join(root, 'kagi');
  for (const name of fs.readdirSync(dir).sort()) {
    if (name === '_headers.tmpl') continue;
    if (fs.lstatSync(path.join(dir, name)).isDirectory()) throw fail(`鍵の窓にフォルダは置けません: kagi/${name}`);
    add('kagi/' + name);
  }
  for (const rel of KAGI_NET) add(rel);
  // 読みこみの道が閉じているか(鍵の窓の外の物・AI の書いた物を読まない。20-7 の 8)
  for (const [rel, data] of files) {
    const text = data.toString('utf8');
    let refs = [];
    if (/\.m?js$/.test(rel)) {
      const im = importsOf(text);
      if (im.dynamic) throw fail(`鍵の窓では import() を使えません: ${rel}`);
      refs = im.specs;
    } else if (rel.endsWith('.html')) refs = htmlRefs(text);
    for (const ref of refs) {
      if (!/^\.{1,2}\//.test(ref)) throw fail(`鍵の窓の ${rel} が、外の物を読みます: ${ref}`);
      const to = path.posix.normalize(path.posix.join(path.posix.dirname(rel), ref));
      if (!files.has(to)) throw fail(`鍵の窓の ${rel} が、鍵の窓に無い物を読みます: ${to}`);
    }
  }
  const tmpl = fs.readFileSync(path.join(dir, '_headers.tmpl'), 'utf8');
  if (!tmpl.includes('{{本番}}') || !tmpl.includes('{{置き場}}')) throw fail('kagi/_headers.tmpl に {{本番}} か {{置き場}} がありません');
  files.set('_headers', Buffer.from(tmpl.split('{{本番}}').join(origin).split('{{置き場}}').join(host), 'utf8'));
  const list = [...files.entries()].map(([道, データ]) => ({ 道, データ }));
  const roster = { 版: 1, 鍵の窓: true, 本番: origin, ファイル: list.map((f) => ({ 道: f.道, 大きさ: f.データ.length, 指紋: sha256hex(f.データ) })).sort((x, y) => (x.道 < y.道 ? -1 : 1)) };
  list.push({ 道: '名簿.json', データ: Buffer.from(JSON.stringify(roster, null, 1) + '\n', 'utf8') });
  list.sort((x, y) => (x.道 < y.道 ? -1 : x.道 > y.道 ? 1 : 0));
  return { files: list };
}

export function buildKagi({ origin, outBase = OUT_BASE, now = new Date() } = {}) {
  const base = path.resolve(outBase);
  const rel = path.relative(path.resolve(ROOT, '出力'), base);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw fail('作る場所は、工房の 出力/ の中だけです');
  const c = collectKagi({ origin });
  fs.mkdirSync(base, { recursive: true });
  const stamp = stampName(now) + '-鍵の窓';
  let dir = path.join(base, stamp);
  for (let n = 2; fs.existsSync(dir); n++) dir = path.join(base, `${stamp}-${n}`);
  const root = path.join(dir, '中身');
  for (const f of c.files) {
    const dest = path.join(root, ...f.道.split('/'));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, f.データ, { flag: 'wx' });
  }
  return { dir, 中身: root, 数: c.files.length };
}

// 作って書く。{ dir, 中身, zipPath, zipName, 数, 指紋, 窓の指紋, 欠け }
export function build({ origin, 試し = false, outBase = OUT_BASE, now = new Date(), 工房 = null, 鍵の窓 = KAGI_ORIGIN } = {}) {
  // 近道(リンク)で外へ出られないよう、まだ無い所は手前の在る所まで戻って本物の道に直してから比べる
  const realDeep = (p) => { let cur = path.resolve(p); const rest = []; for (;;) { try { return path.join(fs.realpathSync(cur), ...rest.reverse()); } catch { const up = path.dirname(cur); if (up === cur) return path.resolve(p); rest.push(path.basename(cur)); cur = up; } } };
  const allowed = realDeep(path.resolve(ROOT, '出力'));
  const base = realDeep(outBase);
  const rel = path.relative(allowed, base);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw fail('作る場所は、工房の 出力/ の中だけです');
  const c = collect({ origin, 試し, 工房, 鍵の窓 });
  fs.mkdirSync(base, { recursive: true });
  const stamp = stampName(now) + (試し ? '-試し' : '');
  let dir = path.join(base, stamp);
  for (let n = 2; fs.existsSync(dir); n++) dir = path.join(base, `${stamp}-${n}`);
  const root = path.join(dir, '中身');
  fs.mkdirSync(root, { recursive: true });
  for (const f of c.files) {
    const dest = path.join(root, ...f.道.split('/'));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, f.データ, { flag: 'wx' });
  }
  const zip = makeZip(c.files.map((f) => ({ 名前: f.道, データ: new Uint8Array(f.データ) })));
  if (!zip || zip.ok !== true) throw fail(`ZIP を作れませんでした: ${zip?.message ?? ''}`);
  const bytes = zip.data;
  const fp = zipFingerprint(c.files);
  const zipName = `nocode-koubou-net${試し ? '-shiken' : ''}_${c.files.length}files_${fp}.zip`;
  const zipPath = path.join(dir, zipName);
  fs.writeFileSync(zipPath, bytes, { flag: 'wx' });
  return { dir, 中身: root, zipPath, zipName, 数: c.files.length, 指紋: fp, 窓の指紋: c.窓の指紋, 欠け: c.欠け };
}

// 版の見張り(設計書 改善を集めるAI B4・設計書_kobo案2 2-2)。返す物: { ok, stop?: 止める字, notice?: 知らせの行, warning?: 注意の行 }
// --土台 が無い時: 最後の版(札)と比べる(今までどおり。持ち主の PC の本番)。
// --土台 <commit> がある時: 置き場の試しの配り。札ではなく土台の main と比べる(版の道具.mjs の baseCheck)。
// git が動かない時は投げる(呼ぶ側が止める側に倒す)
export function guardOf(argv, { top, rel }) {
  const has = (k) => argv.includes(k);
  const i = argv.indexOf('--土台');
  const base = i >= 0 ? argv[i + 1] : undefined;
  if (i >= 0 && (!base || base.startsWith('--'))) return { ok: false, stop: '--土台 の後に、土台の commit の番号を書いてください' };
  if (base && has('--試し')) return { ok: false, stop: '--土台 と --試し は一緒に使えません' };
  if (has('--見張りだけ') && !base) return { ok: false, stop: '--見張りだけ は --土台 と一緒の時だけ使えます' };
  if (has('--試し')) return { ok: true };
  if (!base && isShallow(top)) console.log('版を確かめていません(浅い取り込みで、版の名札がありません)');
  if (!base) {
    const c = banCheck({ root: top, kobo: rel, force: has('--版なしで作る') });
    if (!c.ok && c.reason === 'noBan') return { ok: false, stop: `最後の版(${c.ban})より後に工房が変わっていて、新しい版がありません。先に node 版を残す.mjs --何を "…" を動かしてください(持ち主が言った時だけ --版なしで作る)。変わった物: ${c.files.slice(0, 5).join(' ')}` };
    if (!c.ok && c.reason === 'sig') return { ok: false, stop: `保存の形の版が最後の版(${c.ban})と違います(${c.sigOld} → ${c.sigCur})。形の版を変えた作り直しのあとは、先に node 版を残す.mjs --何を "…" で新しい版を残してください(2026-12-16 の決め: 新しい項目を使ったサイトだけ版 3 で書く。使っていないサイトは版 2 のまま)` };
    return { ok: true };
  }
  const k = argv.indexOf('--申し出の種類');
  const mode = k >= 0 && argv[k + 1] && !argv[k + 1].startsWith('--') ? argv[k + 1] : '';
  const c = baseCheck({ root: top, kobo: rel, base });
  const short = String(base).slice(0, 7);
  if (c.ok) return { ok: true, notice: `::notice::版の見張り: 土台 ${short} と比べました(${c.sig})` };
  if (c.reason === 'sig' && mode === 'maker') return { ok: true, warning: `::warning::この申し出は保存の形の版を変えます(${c.sigOld} → ${c.sigCur})。Merge の後に、kobo に版の札を付けてください` };
  if (c.reason === 'sig') return { ok: false, stop: `保存の形の版が、土台の main(${short})と違います(${c.sigOld} → ${c.sigCur})。この申し出は形の版を変えています` };
  if (c.reason === 'unreadBase') return { ok: false, stop: `土台の main の形の版が読めません(${c.sigOld})。main の側を直してください` };
  if (c.reason === 'unreadNow') return { ok: false, stop: `この申し出で、形の版のファイルが読めなくなりました(${c.sigCur})` };
  if (c.reason === 'head') return { ok: false, stop: `土台(${short})と、取り出した commit(${String(c.head).slice(0, 7)})がちがいます。重ねる段より前の取り出しを確かめてください` };
  return { ok: false, stop: '--土台 の値の形がちがいます(40 字の commit の番号だけ)' };
}

export function main(argv, { find = () => findRoot(ROOT) } = {}) {
  const get = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  try {
    if (argv.includes('--help') || argv.length === 0) { console.log('使い方: node ネット用に作る.mjs --出どころ https://名前.pages.dev [--試し](置き場の試しの配り: --土台 <commit> --申し出の種類 <種類> [--見張りだけ])'); return argv.length === 0 ? 2 : 0; }
    const out = get('--出力先');
    if (argv.includes('--鍵の窓')) {
      const k = buildKagi({ origin: get('--出どころ'), outBase: out ? path.resolve(out) : OUT_BASE });
      console.log(`中身: ${k.中身}`);
      console.log(`ファイルの数: ${k.数}(鍵の窓)`);
      return 0;
    }
    // 版の見張り(設計書 改善を集めるAI B4): 本番の時、最後の版より後に public/ が変わっていて新しい版が無い・形の版が違う なら止める
    let 工房 = null;
    try {
      // git の置き場の一番上と工房の道は、決め打ちせずに求める(設計書 改善を集めるAI 第 3 稿の直し。置き場では工房がいちばん上)
      const { root: top, kobo: rel } = find();
      const g = guardOf(argv, { top, rel });
      if (!g.ok) {
        if (argv.includes('--土台')) console.log(`::error::${g.stop}`);
        throw fail(g.stop);
      }
      if (g.notice) console.log(g.notice);
      if (g.warning) console.log(g.warning);
      if (argv.includes('--見張りだけ')) return 0;
      工房 = { 版: lastBan(top) || '', 中身: contentPrint(top, rel) };
    } catch (e) {
      if (e.やさしい) throw e;
      // 本番は、git が使えず版を確かめられない時も止める(安全点検 所見 2)。試しの時だけ印なしで作る
      if (!argv.includes('--試し')) {
        const msg = `版を確かめられませんでした(git が使えない): ${String(e.message).split('\n')[0].slice(0, 120)}`;
        if (argv.includes('--土台')) console.log(`::error::${msg}`);
        throw fail(msg);
      }
      工房 = null;
    }
    const r = build({ origin: get('--出どころ'), 試し: argv.includes('--試し'), outBase: out ? path.resolve(out) : OUT_BASE, 工房 });
    console.log(`中身: ${r.中身}`);
    console.log(`ZIP: ${r.zipPath}`);
    console.log(`ファイルの数: ${r.数}  指紋: ${r.指紋}  窓の指紋: sha256-${r.窓の指紋}`);
    console.log(工房 ? `工房の版: ${工房.版 || 'まだ無し'}  中身の指紋: ${工房.中身}(版の一覧の 中身の指紋 と比べる)` : '工房の版: 数えられませんでした(git が使えない)');
    if (r.欠け.length) console.warn(`知らせ: 次のファイルがまだ無いので入れていません(別の担当が作る物): ${r.欠け.join(' ')}`);
    return 0;
  } catch (e) {
    console.error(e.やさしい ? `作れませんでした: ${e.message}` : `作れませんでした(思いがけない失敗): ${e.message}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
