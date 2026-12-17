// ネット用を確かめる.mjs : 置き場に上げる前の「中身のフォルダ」と ZIP を見張る道具。単位 N21b。設計書_ネット版.md 4-6 の表を全部見る。
// 使い方:
//   node ネット用を確かめる.mjs <出力/ネット用/<日時>> --本番   … 本番の出どころ(https://…pages.dev)だけを通す
//   node ネット用を確かめる.mjs <フォルダ>                     … 試験用(http://127.0.0.1:番号 の出どころも通す)
//   <フォルダ> は「中身/」と ZIP が 1 つ入った、日時のフォルダ。「中身/」を渡した時は、1 つ上のフォルダの ZIP を見る。
// 当たり(問題)を 1 行ずつ日本語で出し、1 つでもあれば終わりの番号を 1 にする(なければ 0)。見るだけ: 直さない・消さない・通信しない。
// 見る物(4-6 の表の行): 名簿 / 種類 / 社内と PC の道 / 鍵の形 / メールの形 / 通信 / 絵の撮影情報 / 札 / 大きさ / ZIP と数 / 出どころ。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { zipFingerprint, checkOrigin, rosterProblem, svgProblem, PV_CSP } from './ネット用に作る.mjs';
import { W, re } from './外に出さない言葉.mjs';
import { readZip } from './public/core/zip.mjs';
import { stripMeta, detectType } from './public/core/strip-meta.mjs';
import { judgePolicy, parsePolicy, kindForPath } from './public/net/fuda-check.mjs';
import { ENDPOINT as AI_ENDPOINT } from './public/net/ai-call.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MAX_FILES = 20000;
const MAX_BYTES = 25 * 1024 * 1024;
const MAX_HEADER_LINES = 100;
const TEXT_EXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg']);
const IMG_EXT = new Set(['.png', '.webp', '.jpg', '.jpeg', '.gif']);
const sha256hex = (b) => crypto.createHash('sha256').update(b).digest('hex');
const sha256b64 = (b) => crypto.createHash('sha256').update(b).digest('base64');

// 社内の言葉(字の物だけで見る)
const WORDS = [
  [re(W.name), `社内の言葉「${W.name}」`], [re(W.co, 'i'), `社内の言葉「${W.co}」`], [re(W.office), `社内の言葉「${W.office}」`], [re(W.checker), `社内の言葉「${W.checker}」`],
  [re(W.namePart, 'i'), `名前の一部「${W.namePart}」`], [re(W.account, 'i'), `名前の一部「${W.account}」`], [re(W.downloads), `PC の道「${W.downloads}」`], [/会社\//, '社内の道「会社/」'],
  [re(W.works), `社内の言葉「${W.works}」`], [/出力\//, '社内の道「出力/」'], [/localhost/i, '「localhost」'],
  [/\b(8830|4800|4801|4910|8765|8770|8807|8820)\b/, '会社の道具の番号'],
];
// 道の形(絵の中の字にも当てる)。ドライブの道は、正規表現の字そのもの(https:\/\/ の s:\/)に当たらないよう「字:\ を 1〜2 個+英字」で見る
const PATHS = [
  [/\b[A-Za-z]:\\{1,2}[A-Za-z]/, 'PC のドライブの道の形(C:\\…)'], [/\\Users\\/, 'PC の道の形(\\Users\\)'], [/\/Users\//, 'PC の道の形(/Users/)'], [/\/home\//, 'PC の道の形(/home/)'],
  [re(W.pcUser, 'i'), 'PC の利用者名'], [re(W.account, 'i'), 'アカウント名'],
];
const KEYS = [
  [/\bsk-[A-Za-z0-9_-]{16,}/, '鍵の形(sk-)'], [/\bAKIA[0-9A-Z]{12,}/, '鍵の形(AKIA)'], [/\bghp_[A-Za-z0-9]{16,}/, '鍵の形(ghp_)'], [/github_pat_[A-Za-z0-9_]{20,}/, '鍵の形(github_pat_)'],
  [/-----BEGIN/, '鍵の形(-----BEGIN)'], [/\.env\b/, '鍵の置き場の名前(.env)'], [/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/, '鍵の形(Bearer )'],
];
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/;
const NET_WORDS = [[/sendBeacon/, 'sendBeacon'], [/\bWebSocket\b/, 'WebSocket'], [/\bEventSource\b/, 'EventSource'], [/\bXMLHttpRequest\b/, 'XMLHttpRequest']];
const BIG_OK = Object.freeze({ 'net/gh-call.mjs': ['https://api.github.com', 'https://api.github.com/user'], 'net/ai-big-ui.js': ['https://pr-${pr'], 'net/gh-config.mjs': ['https://', 'https://kagi.'] }); // gh-config.mjs: 本番と鍵の窓の住所を TRIAL_HOST から組む 2 つ(設計書_使いながら直すAI 20 章) // 住所の拾い方(urlsIn)は } の前で切るので、試しの工房の形 `https://pr-${pr}.${host}` はこの字で見える
const URL_OK = [/^http:\/\/www\.w3\.org\//, /^https:\/\/(www\.)?(github\.com|lucide\.dev|opensource\.org|creativecommons\.org)\b/];

function walk(dir, base, out, bad) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    const rel = path.relative(base, p).split(path.sep).join('/');
    if (e.isSymbolicLink()) bad.push(`${rel}: ショートカット(リンク)です`);
    else if (e.isDirectory()) walk(p, base, out, bad);
    else if (e.isFile()) out[rel] = fs.readFileSync(p);
  }
  return out;
}

function urlsIn(text) {
  const a = text.match(/https?:\/\/[A-Za-z0-9][^\s"'`<>)\]}\\,;]+/g) || [];
  // https: の無い形(//名前.名前)。注釈の「// …」や正規表現の字に当たらないよう、引用符・( ・= の直後だけ数える
  const b = [...text.matchAll(/["'(=]\/\/([A-Za-z0-9][A-Za-z0-9-]*\.[A-Za-z0-9][^\s"'`<>)\]}\\,;]*)/g)].map((m) => `//${m[1]}`);
  return a.concat(b);
}

// _headers を [{ 道, 札:[[名前, 値]…] }…] にする
function parseHeaders(text) {
  const blocks = [];
  let cur = null;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) { cur = { 道: line.trim(), 札: [] }; blocks.push(cur); continue; }
    if (!cur) continue;
    const i = line.indexOf(':');
    if (i > 0) cur.札.push([line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim()]);
  }
  return blocks;
}

// 名簿の HTML 1 つにつき、札の規則が要る道(.html つきの道と、取った道)
function routesFor(p) {
  if (p === 'index.html') return ['/', '/index.html'];
  if (p.endsWith('/index.html')) { const d = p.slice(0, -'index.html'.length); return [`/${d}`, `/${p}`, `/${d.slice(0, -1)}`]; }
  if (p === '404.html') return ['/404.html'];
  return [`/${p}`, `/${p.slice(0, -'.html'.length)}`];
}

// 字の形(fonts/)で載せてよい物(設計書 第 4 版 書き戻し 2 の 10-3。単位 Z3)。元の public/fonts/名簿.json と、字ごとの face.json から作る。
// 戻り Map(道 → 指紋(sha256 の 16 進))。元の名簿が無い・読めない時は空(fonts/ の物は全部「字の名簿に載っていない物」になる)
export const FONT_FACE_PATH = /^fonts\/[a-z0-9-]+\/face\.json$/;
export function fontsAllowed(pubDir) {
  const out = new Map();
  try {
    const rosterBuf = fs.readFileSync(path.join(pubDir, 'fonts', '名簿.json'));
    const roster = JSON.parse(rosterBuf.toString('utf8'));
    for (const f of roster.字) {
      if (!/^[a-z0-9-]+$/.test(f.id)) continue;
      const faceBuf = fs.readFileSync(path.join(pubDir, 'fonts', f.id, 'face.json'));
      const face = JSON.parse(faceBuf.toString('utf8'));
      out.set(`fonts/${f.id}/face.json`, sha256hex(faceBuf));
      out.set(`fonts/${f.id}/LICENSE`, f.ライセンス.指紋);
      for (const w of face.ファイル) if (/^[a-z0-9-]+\.woff2$/.test(w.ファイル)) out.set(`fonts/${f.id}/${w.ファイル}`, w.指紋);
      // 字の一覧の見本の枚(設計書_字の束.md 2 章)。書き出しには入らないが、ネット版の工房の画面が読む
      if (face.見本 && /^[a-z0-9-]+\.woff2$/.test(face.見本.ファイル)) out.set(`fonts/${f.id}/${face.見本.ファイル}`, face.見本.指紋);
    }
    out.set('fonts/名簿.json', sha256hex(rosterBuf));
  } catch { return new Map(); }
  return out;
}
// face.json の中の字の範囲(U+8805-8807 など)は、会社の道具の番号と同じ数字になる事がある。範囲の形の所だけを伏せてから、社内の言葉を見る
export const hideRanges = (text) => text.replace(/U\+[0-9a-fA-F?]{1,6}(-[0-9a-fA-F]{1,6})?/g, 'U+');

// 戻り: 当たりの文の並び(空なら通った)
export function check(inputDir, { 本番 = false, rosterPath = path.join(ROOT, 'public', 'net', '名簿.json') } = {}) {
  const problems = [];
  const add = (m) => problems.push(m);
  let dated = path.resolve(inputDir);
  if (!fs.existsSync(dated) || !fs.statSync(dated).isDirectory()) return [`フォルダが見つかりません: ${inputDir}`];
  if (path.basename(dated) === '中身') dated = path.dirname(dated);
  const root = path.join(dated, '中身');
  if (!fs.existsSync(root)) return [`「中身」フォルダがありません: ${inputDir}`];
  const files = walk(root, root, {}, problems);
  const names = Object.keys(files).sort();

  // --- 大きさ ---
  if (names.length > MAX_FILES) add(`ファイルが多すぎます: ${names.length} 個(上限 ${MAX_FILES} 個)`);
  for (const n of names) if (files[n].length > MAX_BYTES) add(`${n}: 大きすぎます(${files[n].length} バイト。上限 25MiB)`);

  // --- 名簿(出力側の 名簿.json) ---
  let roster = null;
  if (!files['名簿.json']) add('名簿.json がありません');
  else { try { roster = JSON.parse(files['名簿.json'].toString('utf8')); } catch { add('名簿.json を読めません'); } }
  const listed = new Set();
  if (roster) {
    if (!Array.isArray(roster.ファイル)) add('名簿.json に「ファイル」の並びがありません');
    else {
      for (const f of roster.ファイル) {
        listed.add(f.道);
        if (!(f.道 in files)) { add(`名簿にあるのに、中身に無いファイル: ${f.道}`); continue; }
        if (files[f.道].length !== f.大きさ) add(`${f.道}: 名簿の大きさと中身が違います`);
        if (sha256hex(files[f.道]) !== f.指紋) add(`${f.道}: 名簿の指紋と中身が違います(書きかえられた疑い)`);
      }
      for (const n of names) if (n !== '名簿.json' && !listed.has(n)) add(`名簿に無いファイルが入っています: ${n}`);
    }
  }
  // 元の名簿(public/net/名簿.json)に載っていない物
  try {
    const src = JSON.parse(fs.readFileSync(rosterPath, 'utf8'));
    const ok = new Set([...(src.写す || []), ...(src.作る || []), ...(src.あれば || []), '名簿.json']);
    for (const n of names) if (!ok.has(n)) add(`元の名簿(public/net/名簿.json)に載っていない物です: ${n}`);
    // 字の形(fonts/)は、元の名簿に加えて、字の名簿(public/fonts/名簿.json と face.json)にも載っていて、指紋が同じ物だけを通す
    if (names.some((n) => n.startsWith('fonts/'))) {
      const fonts = fontsAllowed(path.dirname(path.dirname(rosterPath)));
      for (const n of names) {
        if (!n.startsWith('fonts/')) continue;
        if (!fonts.has(n)) add(`字の名簿(public/fonts/名簿.json)に載っていない物です: ${n}`);
        else if (sha256hex(files[n]) !== fonts.get(n)) add(`${n}: 字の名簿の指紋と中身が違います(書きかえられた疑い)`);
      }
    }
  } catch { add('元の名簿(public/net/名簿.json)を読めません'); }

  // --- 名前・種類 ---
  for (const n of names) {
    if (n === '名簿.json') continue;
    const prob = rosterProblem(n);
    if (prob) add(`${n}: ${prob}`);
    if (path.basename(n) === 'canvas-agent.js') add(`${n}: 窓の JS を単独のファイルで入れてはいけません`);
    if (n.split('/').some((s) => s.startsWith('.'))) add(`${n}: 点で始まる名前です`);
    if (n.toLowerCase().endsWith('.md')) add(`${n}: 説明の文書(.md)は入れません`);
  }

  // --- 出どころ ---
  const origin = roster && roster.出どころ;
  if (roster) {
    if (typeof origin !== 'string') add('名簿.json に出どころがありません');
    else if (本番) {
      if (!/^https:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.pages\.dev$/.test(origin)) add(`本番の出どころ(https://名前.pages.dev)ではありません: ${origin}`);
    } else { try { checkOrigin(origin); } catch { add(`出どころの形が違います: ${origin}`); } }
  }

  // --- 中の字(社内の言葉・道・鍵・メール・通信) ---
  for (const n of names) {
    const ext = path.extname(n).toLowerCase();
    const isText = TEXT_EXT.has(ext) || n === '_headers' || n.endsWith('LICENSE');
    const isImg = IMG_EXT.has(ext);
    if (!isText && !isImg) continue;
    let text = isText ? files[n].toString('utf8') : files[n].toString('latin1');
    if (origin && !本番 && isText) text = text.split(origin).join('(出どころ)');
    if (FONT_FACE_PATH.test(n)) text = hideRanges(text);
    const seen = new Set();
    const hit = (re, label) => { if (!seen.has(label) && re.test(text)) { seen.add(label); add(`${n}: ${label}が入っています`); } };
    if (isText) {
      WORDS.forEach(([re, l]) => hit(re, l));
      if (本番) hit(/127\.0\.0\.1/, '試験用の住所「127.0.0.1」');
    }
    PATHS.forEach(([re, l]) => hit(re, l));
    KEYS.forEach(([re, l]) => hit(re, l));
    const licenseLike = n.endsWith('LICENSE') || n === 'net/licenses.html';
    if (isText && EMAIL.test(text) && !licenseLike) add(`${n}: メールの形が入っています`);
    if (isText && !licenseLike && n !== '名簿.json' && (ext === '.js' || ext === '.mjs' || ext === '.html' || ext === '.svg')) {
      if (ext === '.svg') { const sp = svgProblem(files[n].toString('utf8')); if (sp) add(`${n}: ${sp}`); }
      NET_WORDS.forEach(([re, l]) => hit(re, `通信の命令(${l})`));
      for (const u of urlsIn(text)) {
        if (URL_OK.some((re) => re.test(u))) continue;
        // AI の欄の送り先(AI チャット欄 4-3・A9b): net/ai-call.mjs の中の、ちょうどこの住所だけ許す
        if (n === 'net/ai-call.mjs' && u === AI_ENDPOINT) continue;
        // 大きい直し(設計書_使いながら直すAI 14 章): GitHub の送り先は net/gh-call.mjs の中の、ちょうどこの 2 つだけ。試しの工房の形は net/ai-big-ui.js の 1 つだけ
        if (Object.prototype.hasOwnProperty.call(BIG_OK, n) && BIG_OK[n].includes(u)) continue;
        if (origin && u.startsWith(origin)) continue;
        if (!seen.has(`u${u}`)) { seen.add(`u${u}`); add(`${n}: 外の住所が入っています(${u.slice(0, 60)})`); }
      }
    }
  }

  // --- 絵の撮影情報 ---
  for (const n of names) {
    if (!IMG_EXT.has(path.extname(n).toLowerCase())) continue;
    const buf = new Uint8Array(files[n]);
    if (!detectType(buf)) { add(`${n}: 絵として読めません`); continue; }
    const r = stripMeta(buf);
    if (!r.ok) add(`${n}: 絵を確かめられません`);
    else if (r.removed > 0) add(`${n}: 撮影情報などが ${r.removed} か所残っています`);
  }

  // --- 札 ---
  const headersText = files._headers ? files._headers.toString('utf8') : null;
  if (headersText === null) add('_headers がありません');
  else {
    if (headersText.split('\n').length > MAX_HEADER_LINES + 1) add(`_headers が ${MAX_HEADER_LINES} 行を超えています`);
    if (headersText.includes('{{')) add('_headers に未置換の印({{…}})が残っています');
    const blocks = parseHeaders(headersText);
    const byRoute = new Map();
    for (const b of blocks) {
      if (byRoute.has(b.道)) add(`_headers に同じ道の規則が 2 つあります: ${b.道}`);
      byRoute.set(b.道, b);
      if (b.道 !== '/*' && b.札.filter(([k]) => k === 'content-security-policy').length > 1) add(`${b.道}: CSP が重なっています`);
    }
    const star = byRoute.get('/*');
    if (!star) add('_headers に「/*」の規則がありません');
    else if (star.札.some(([k]) => k === 'content-security-policy' || k === 'x-frame-options')) add('_headers の「/*」に CSP か X-Frame-Options があります(重なって窓が止まります)');
    // 絵(.svg)を載せる時は、絵の道の札(CSP 1 つ・script を動かさない)がある事(点検 2026-12-12 S-4)
    if (names.some((n) => n.endsWith('.svg'))) {
      const sv = byRoute.get('/*.svg');
      const c = sv ? sv.札.filter(([k]) => k === 'content-security-policy') : [];
      if (!sv) add('絵(.svg)があるのに、_headers に「/*.svg」の規則がありません');
      else if (c.length !== 1) add(`/*.svg: CSP が ${c.length} 個です(1 個だけ)`);
      else {
        const pol = parsePolicy(c[0][1]);
        if (!pol['default-src'] || pol['default-src'].join(' ') !== "'none'") add("/*.svg: default-src が 'none' ではありません");
        if (pol['script-src']) add('/*.svg: script-src があります(絵で script を動かさない)');
        if (!('sandbox' in pol)) add('/*.svg: sandbox がありません');
      }
    }
    for (const n of names) {
      if (!n.endsWith('.html')) continue;
      const kind = n === 'canvas.html' ? 'mado' : 'kobo';
      const routes = n === 'canvas.html' ? ['/canvas.html', '/canvas'] : n === 'pv.html' ? ['/pv.html', '/pv'] : routesFor(n);
      for (const rt of routes) {
        const b = byRoute.get(rt);
        if (!b) { add(`札の規則が無い道: ${rt}(${n})`); continue; }
        const csps = b.札.filter(([k]) => k === 'content-security-policy');
        if (csps.length !== 1) { add(`${rt}: CSP が ${csps.length} 個です(1 個だけ)`); continue; }
        if (b.札.filter(([k]) => k === 'x-frame-options').length !== 1) add(`${rt}: X-Frame-Options が 1 個ではありません`);
        // プレビューの枠(pv.html)は、決まった札と 1 字も違わない事(外の住所なし・砂場つき。設計書 第 4 版 書き戻し 2 の 10-2)
        if (n === 'pv.html') { if (csps[0][1] !== PV_CSP) add(`${rt}: プレビューの枠の札が、決まった字と違います`); continue; }
        const j = judgePolicy(csps[0][1], kind === 'mado' ? 'mado' : kindForPath(rt));
        if (!j.ok) add(`${rt}: 札が基準に合いません(${j.詳しく})`);
      }
    }
    if (!('404.html' in files)) add('404.html がありません');
    // 窓の指紋
    const cv = files['canvas.html'] ? files['canvas.html'].toString('utf8') : null;
    if (cv === null) add('canvas.html がありません');
    else {
      const scripts = [...cv.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)];
      if (scripts.length !== 1 || /\ssrc\s*=/.test(scripts[0][1] || '')) add('canvas.html の中の JS が、中に書いた 1 つだけの形ではありません');
      else {
        const want = `'sha256-${sha256b64(Buffer.from(scripts[0][2], 'utf8'))}'`;
        const win = byRoute.get('/canvas.html');
        const csp = win && win.札.find(([k]) => k === 'content-security-policy');
        const pol = csp && parsePolicy(csp[1]);
        if (!pol || !pol['script-src'] || pol['script-src'].join(' ') !== want) add('窓の指紋が、_headers と canvas.html で合いません');
        const win2 = byRoute.get('/canvas');
        const csp2 = win2 && win2.札.find(([k]) => k === 'content-security-policy');
        if (csp2 && csp && csp2[1] !== csp[1]) add('/canvas と /canvas.html の窓の札が違います');
        if (roster && roster.窓の指紋 !== want.slice(1, -1)) add('名簿の窓の指紋が、canvas.html と合いません');
        if (cv.includes('__PARENT_ORIGIN__')) add('canvas.html に「親の出どころの印」が残っています');
        if (origin && !scripts[0][2].includes(JSON.stringify(origin))) add('canvas.html の中の JS に、出どころが入っていません');
      }
    }
    if (origin && files['v4/index.html']) {
      const m = /<meta name="koubou-origin" content="([^"]*)">/.exec(files['v4/index.html'].toString('utf8'));
      if (!m || m[1] !== origin) add('v4/index.html の「出どころ」の印が、名簿と違います');
    }
  }

  // --- ZIP と数 ---
  const zips = fs.readdirSync(dated).filter((x) => x.toLowerCase().endsWith('.zip'));
  if (zips.length !== 1) add(`ZIP が ${zips.length} 個あります(1 個だけ)`);
  for (const zname of zips.slice(0, 1)) {
    const re = 本番 ? /^nocode-koubou-net_(\d+)files_([0-9a-f]{8})\.zip$/ : /^nocode-koubou-net(?:-shiken)?_(\d+)files_([0-9a-f]{8})\.zip$/;
    const m = re.exec(zname);
    if (!m) add(`ZIP の名前の形が違います: ${zname}`);
    const bytes = fs.readFileSync(path.join(dated, zname));
    if (bytes.length > MAX_BYTES) add('ZIP が大きすぎます(25MiB 超え)');
    const z = readZip(new Uint8Array(bytes));
    if (!z.ok) add('ZIP を開けません');
    else {
      const zmap = new Map(z.files.map((f) => [f.名前, Buffer.from(f.データ)]));
      if (m && Number(m[1]) !== names.length) add(`ZIP の名前の数(${m[1]})が、中身の数(${names.length})と違います`);
      if (m && m[2] !== zipFingerprint(names.map((n) => ({ 道: n, データ: files[n] })))) add('ZIP の名前の指紋が、中身と違います');
      if (z.files.length !== names.length) add(`ZIP の中のファイルの数(${z.files.length})が、中身の数(${names.length})と違います`);
      for (const n of names) {
        if (!zmap.has(n)) add(`ZIP の中に無いファイル: ${n}`);
        else if (!zmap.get(n).equals(files[n])) add(`ZIP の中身がフォルダと違います: ${n}`);
      }
      for (const n of zmap.keys()) if (!(n in files)) add(`ZIP にだけ入っているファイル: ${n}`);
    }
  }
  return problems;
}

function main(argv) {
  const args = argv.filter((a) => !a.startsWith('--'));
  if (argv.includes('--help') || args.length !== 1) { console.log('使い方: node ネット用を確かめる.mjs <出力/ネット用/<日時>のフォルダ> [--本番]'); return argv.includes('--help') ? 0 : 2; }
  const 本番 = argv.includes('--本番');
  let ps;
  try { ps = check(args[0], { 本番 }); } catch (e) { console.error(`確かめられませんでした: ${e.message}`); return 1; }
  if (ps.length) {
    for (const p of ps) console.log(`当たり: ${p}`);
    console.log(`止めます。当たりが ${ps.length} 個あります。上げないでください。`);
    return 1;
  }
  console.log(`通りました(${本番 ? '本番' : '試験用'}の見張り。当たり 0)。`);
  return 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
