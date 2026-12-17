// 試し/字を束にする.mjs : 日本語 5 書体の字の形を、太さごとに 16 の束にまとめる台本(設計書_字の束.md)。
// 持ち主の OK ずみ(2026-12-17「束にまとめて」)。ふつうの試験(確かめる.mjs)は、この台本を動かさない。
//   node 試し/字を束にする.mjs           … 下書き(出力/字の道具/束/)に束を作り、今の細かい枚と比べる。public/ は変えない
//   node 試し/字を束にする.mjs --入れる  … 比べて違いが 0 なら、束を public/fonts/ に入れる。古い細かい枚は、工房の外の「いらない物の置き場」へ移す(消さない)
// 外へ行く相手は 1 つだけ: raw.githubusercontent.com の google/fonts(決まった commit の元の字。指紋が合わなければ止まる)。元の字は 出力/字の元/ に置く。
// 書く所: 出力/字の元/・出力/字の道具/(_頼み・束)・試し/字の束/元/<id>.記録.json(無い時だけ)。--入れる の時だけ public/fonts/・public/net/名簿.json と、会社のフォルダの いらないファイル/<日付>/(移すだけ)。
// 字を切るのは Python の fonttools(工房の 出力/字の道具/venv にだけ入れる。版が違えば止まる)。係は 試し/字の束/切り出す.py と 比べる.py。
// 字を足す時: 試し/字を取る.mjs で細かい枚を取る → その face.json を 試し/字の束/元/<id>.face.json へ → ここの JA と SOURCES に足す → この台本。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FONTS_DIR = path.join(ROOT, 'public', 'fonts');
const BASE = path.join(ROOT, '試し', '字の束');
const MOTO = path.join(BASE, '元');
const WORK = path.join(ROOT, '出力', '字の道具');
const STAGE = path.join(WORK, '束');
const JOBS = path.join(WORK, '_頼み');
const SRC_DIR = path.join(ROOT, '出力', '字の元');
const PY = path.join(WORK, 'venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const MOVED_DAY = '2026-12-17'; // 古い細かい枚を移した日(いらない物の置き場の日付のフォルダ)
const MADE_DAY = '2026-12-17'; // 束を作った日(日本時間)
export const TOOLS = { fonttools: '4.69.1', brotli: '1.2.1' };
const COMMIT = '214da10a99e5a6d390cb7465c4bd217f4d3f41ce'; // google/fonts の main(2026-12-17 に取った)
export const SPLIT = 'google-120-16束';
// 切れ目: 番号の枚を、よく使う順(番号の大きい順)に 16 に分ける。b01 には欧文などの枚も入れる
export const CUTS = [119, 113, 107, 101, 95, 89, 83, 77, 71, 63, 55, 47, 39, 29, 19, 9, -1];
export const LIMITS = { 範囲の長さ: 20000, 大きさ: 2 * 1024 * 1024 }; // render.mjs の RANGE_OK・canvas-agent.js の FONT_RANGE / MAX_FONT
// 字の一覧の見本の字(public/v4/font-samples.mjs と同じ。永・遠・あいう・ASCII)
export const SAMPLE_RANGE = 'U+20-7E, U+3042, U+3044, U+3046, U+6C38, U+9060';
const SAMPLE_FROM = ['400-098', '400-105', '400-119', '400-latin'];
export const SAMPLE_FILE = '400-mihon.woff2';
export const JA = [
  { id: 'zen-kaku-gothic-new', ofl: 'zenkakugothicnew', 太さ: { 400: 'ZenKakuGothicNew-Regular', 700: 'ZenKakuGothicNew-Bold' } },
  { id: 'zen-maru-gothic', ofl: 'zenmarugothic', 太さ: { 400: 'ZenMaruGothic-Regular', 700: 'ZenMaruGothic-Bold' } },
  { id: 'zen-old-mincho', ofl: 'zenoldmincho', 太さ: { 400: 'ZenOldMincho-Regular', 700: 'ZenOldMincho-Bold' } },
  { id: 'yusei-magic', ofl: 'yuseimagic', 太さ: { 400: 'YuseiMagic-Regular' } },
  { id: 'dela-gothic-one', ofl: 'delagothicone', 太さ: { 400: 'DelaGothicOne-Regular' } },
];
const SHA = {
  'DelaGothicOne-Regular': '4ff87a0965f1b0505e5a2c58424bc6ad3cff27e56a82f21c2fc9d6b0e3857ee2',
  'YuseiMagic-Regular': '82098615f39ed9da6a8ccc674b9006e49c70dd5b775a7a1697f6bedd22ce25a2',
  'ZenKakuGothicNew-Bold': '0081cedabc4921982fcd061f845a005664ac7fb642af2dd34b4007bc63ccd235',
  'ZenKakuGothicNew-Regular': 'b840cd07a67d89cacca44249ae49aa99ee7640eb5ce623be8d8983d6aabac801',
  'ZenMaruGothic-Bold': 'fe24426b9c8b5523a0146a8235c8674eccf0493af354a53ec895c3596d9eb745',
  'ZenMaruGothic-Regular': 'a0c0b53543e0993ae2225e629c833f3d51495ad31720694ff112ce4ce11111ef',
  'ZenOldMincho-Bold': 'd6b95c1ff45c8dac153d28961e4c37d7d03b648330c71f884d124dc652a13c0d',
  'ZenOldMincho-Regular': '4c051a78a21c4e8e9dccf1c754776d33f356b8cc6ef95d9b64761b9bae814b84',
};
const srcUrl = (f, file) => `https://raw.githubusercontent.com/google/fonts/${COMMIT}/ofl/${f.ofl}/${file}.ttf`;
const sha256hex = (b) => crypto.createHash('sha256').update(b).digest('hex');

// ---- 範囲の計算(試験からも使う) ----
export function parseRange(r) {
  const s = new Set();
  for (let p of String(r).split(',')) {
    p = p.trim().replace(/^U\+/i, '');
    if (!p) continue;
    const [a, b] = p.split('-');
    for (let c = parseInt(a, 16); c <= parseInt(b || a, 16); c++) s.add(c);
  }
  return s;
}
export function formatRange(set) {
  const a = [...set].sort((x, y) => x - y);
  const out = [];
  for (let i = 0; i < a.length;) {
    let j = i;
    while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
    out.push(i === j ? `U+${a[i].toString(16)}` : `U+${a[i].toString(16)}-${a[j].toString(16)}`);
    i = j + 1;
  }
  return out.join(', ');
}
// 細かい枚の名前(400-012.woff2)から番号。欧文などの枚(400-latin.woff2)は -1
export const chunkIndex = (name, w) => { const m = new RegExp(`^${w}-(\\d{3})(?:\\.woff2)?$`).exec(name); return m ? Number(m[1]) : -1; };
export const bandName = (w, i) => `${w}-b${String(i + 1).padStart(2, '0')}.woff2`;
// 元の face.json の 1 つの太さの枚を、16 の束に分ける。b01 の範囲にある字は、b02〜b16 の範囲から外す(設計書 1-2)
export function planBands(files, w) {
  const mine = files.filter((f) => f.太さ.includes(w));
  const bands = [];
  for (let i = 0; i < CUTS.length - 1; i++) {
    const lo = CUTS[i + 1] + 1, hi = CUTS[i];
    const mem = mine.filter((f) => { const k = chunkIndex(f.ファイル.replace(/\.woff2$/, ''), w); return (k >= lo && k <= hi) || (i === 0 && k < 0); });
    if (mem.length) bands.push({ 名前: bandName(w, i), 元: mem.map((f) => f.ファイル.replace(/\.woff2$/, '')), 元の範囲: mem.map((f) => f.範囲) });
  }
  const used = bands.flatMap((b) => b.元);
  if (used.length !== mine.length || new Set(used).size !== mine.length) throw new Error(`太さ ${w} の枚が、束にちょうど 1 回ずつ入りません`);
  const top = new Set();
  for (const r of bands[0].元の範囲) for (const c of parseRange(r)) top.add(c);
  for (const [i, b] of bands.entries()) {
    const s = new Set();
    for (const r of b.元の範囲) for (const c of parseRange(r)) if (i === 0 || !top.has(c)) s.add(c);
    b.範囲 = formatRange(s);
    if (b.範囲.length > LIMITS.範囲の長さ) throw new Error(`${b.名前} の範囲の文字列が ${b.範囲.length} 字で、上限 ${LIMITS.範囲の長さ} を越えます`);
    delete b.元の範囲;
  }
  return [...bands.slice(1), bands[0]]; // b01 を最後に(今 latin が最後にあるのと同じ形)
}

// ---- 動かす所 ----
function py(args) {
  return new Promise((resolve) => {
    // -I: 環境の変数・利用者の場所・台本のフォルダの .py を読まない(venv の部品だけ)。-X utf8: 返事を UTF-8 で
    const c = spawn(PY, ['-I', '-X', 'utf8', ...args], { cwd: ROOT, windowsHide: true });
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { out += d; });
    c.on('close', (code) => resolve({ code, out }));
  });
}
async function pool(items, n, fn) {
  const res = [];
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; res[k] = await fn(items[k]); } }));
  return res;
}
function checkTools() {
  if (!fs.existsSync(PY)) throw new Error(`字の道具がありません: ${path.relative(ROOT, PY)}(出力/字の道具/venv に fonttools==${TOOLS.fonttools}・brotli==${TOOLS.brotli} を入れる)`);
  const v = execFileSync(PY, ['-I', '-c', 'import fontTools, brotli; print(fontTools.version, brotli.__version__)'], { encoding: 'utf8' }).trim().split(' ');
  if (v[0] !== TOOLS.fonttools || v[1] !== TOOLS.brotli) throw new Error(`字の道具の版が違います(今 ${v.join('・')} / 使う ${TOOLS.fonttools}・${TOOLS.brotli})`);
}
function getSource(f, file) {
  fs.mkdirSync(SRC_DIR, { recursive: true });
  const dst = path.join(SRC_DIR, `${file}.ttf`);
  if (!fs.existsSync(dst) || sha256hex(fs.readFileSync(dst)) !== SHA[file]) {
    const part = dst + '.part';
    // -q: 利用者の .curlrc を読まない。https だけ・転送について行かない(相手は 1 つだけ)・大きさの上限 40MB
    execFileSync('curl', ['-q', '-sS', '-f', '--proto', '=https', '--max-redirs', '0', '--max-filesize', '40000000', '--max-time', '300', '-o', part, srcUrl(f, file)], { windowsHide: true });
    if (sha256hex(fs.readFileSync(part)) !== SHA[file]) throw new Error(`元の字の指紋が違います: ${file}`);
    fs.renameSync(part, dst);
  }
  return dst;
}
// 古い細かい枚の場所。public にまだあれば public。無ければ、細かい枚が最後にあった版(git の札 OLD_REF)から 出力/字の道具/古い枚/ へ写して使う。
// (いらない物の置き場は 持ち主が空にするので、そこには頼らない。2026-12-17 に空になった)
const OLD_REF = 'kobo-ban-20261217-1216';
const OLD_DIR = path.join(WORK, '古い枚');
function oldChunkPath(id, name) {
  const p = path.join(FONTS_DIR, id, `${name}.woff2`);
  if (fs.existsSync(p)) return p;
  const q = path.join(OLD_DIR, id, `${name}.woff2`);
  if (!fs.existsSync(q)) {
    const gitPath = path.relative(gitTop(), p).split(path.sep).join('/');
    const buf = execFileSync('git', ['-c', 'core.quotepath=false', 'show', `${OLD_REF}:${gitPath}`], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
    fs.mkdirSync(path.dirname(q), { recursive: true });
    fs.writeFileSync(q, buf);
  }
  return q;
}
// 会社のフォルダのいちばん上。git のいちばん上が会社のフォルダで、工房がその中にある時だけ返す(ほかの git の中では動かない)
let _top;
function gitTop() {
  if (_top) return _top;
  const top = path.resolve(execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: ROOT, encoding: 'utf8' }).trim());
  const rel = path.relative(top, ROOT);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('工房が git の置き場の中にありません');
  if (!fs.existsSync(path.join(top, '記録', 'いらないファイルの一覧.md')) || !fs.existsSync(path.join(top, 'いらないファイル'))) throw new Error(`会社のフォルダの外で動いています: ${top}`);
  return (_top = top);
}
// ライセンスの文の頭(著作権の行。本文「This Font Software is licensed under …」より前)に Reserved Font Name が無いか。
// tests/z3-fonts.test.mjs の Z3-10 と同じ切り方(本文の中の言葉の説明は、どの字にもある)
export function licenseHeadOk(text) {
  const at = String(text).indexOf('This Font Software is licensed under the SIL Open Font License');
  if (at <= 0) return false;
  const head = String(text).slice(0, at);
  return !/reserved\s+font\s+name/i.test(head) && !/\bRFN\b/.test(head);
}

async function buildOne(f) {
  const motoFace = JSON.parse(fs.readFileSync(path.join(MOTO, `${f.id}.face.json`), 'utf8'));
  const recPath = path.join(MOTO, `${f.id}.記録.json`);
  if (!licenseHeadOk(fs.readFileSync(path.join(FONTS_DIR, f.id, 'LICENSE'), 'utf8'))) throw new Error(`${f.id}: ライセンスの頭に Reserved Font Name があります(束にしない)`);
  // 記録(枚ごとの字・機能・名前の番号・表)。無ければ今の細かい枚から作る
  if (!fs.existsSync(recPath)) {
    const job = { 枚: motoFace.ファイル.map((x) => ({ 名前: x.ファイル.replace(/\.woff2$/, ''), 道: oldChunkPath(f.id, x.ファイル.replace(/\.woff2$/, '')) })), 出す: recPath };
    const jp = path.join(JOBS, `${f.id}-記録.json`);
    fs.writeFileSync(jp, JSON.stringify(job));
    const r = await py([path.join(BASE, '切り出す.py'), '記録', jp]);
    if (r.code !== 0) throw new Error(`${f.id}: 記録を作れません\n${r.out}`);
  }
  const rec = JSON.parse(fs.readFileSync(recPath, 'utf8'));
  const union = (names, k) => [...new Set(names.flatMap((n) => rec[n][k]))].sort();
  const out = { id: f.id, files: [], sample: null, sources: [] };
  for (const w of Object.keys(f.太さ).map(Number)) {
    const src = getSource(f, f.太さ[w]);
    out.sources.push({ 太さ: w, 住所: srcUrl(f, f.太さ[w]), 指紋: SHA[f.太さ[w]] });
    const bands = planBands(motoFace.ファイル, w);
    const items = bands.map((b) => ({ ...b, 字: formatRange(new Set(b.元.flatMap((n) => [...parseRange(rec[n].cmap)]))) }));
    if (w === 400) items.push({ 名前: SAMPLE_FILE, 元: SAMPLE_FROM, 範囲: SAMPLE_RANGE, 字: SAMPLE_RANGE, 見本: true });
    for (const n of items.flatMap((b) => b.元)) if (JSON.stringify(rec[n].名前の番号) !== JSON.stringify(rec[items[0].元[0]].名前の番号)) throw new Error(`${f.id}: 枚どうしで名前の番号が違います`);
    const job = { 元: src, 束: items.map((b) => ({ 出す: path.join(STAGE, f.id, b.名前), 字: b.字, GSUB: union(b.元, 'GSUB'), GPOS: union(b.元, 'GPOS'), 名前の番号: rec[b.元[0]].名前の番号, 表: union(b.元, '表') })) };
    const jp = path.join(JOBS, `${f.id}-${w}-作る.json`);
    fs.writeFileSync(jp, JSON.stringify(job));
    const r = await py([path.join(BASE, '切り出す.py'), '作る', jp]);
    if (r.code !== 0) throw new Error(`${f.id} ${w}: 束を作れません\n${r.out}`);
    for (const b of items) {
      const buf = fs.readFileSync(path.join(STAGE, f.id, b.名前));
      const row = { ファイル: b.名前, 太さ: [w], 範囲: b.範囲, 大きさ: buf.length, 指紋: sha256hex(buf), 元: b.元 };
      if (b.見本) { delete row.太さ; out.sample = row; } else out.files.push(row);
    }
    // 比べる(C2〜C4)
    const cmp = {
      古い: motoFace.ファイル.filter((x) => x.太さ.includes(w)).map((x) => ({ 名前: x.ファイル.replace(/\.woff2$/, ''), 道: oldChunkPath(f.id, x.ファイル.replace(/\.woff2$/, '')), 範囲: x.範囲 })),
      新しい: items.map((b) => ({ 名前: b.名前, 道: path.join(STAGE, f.id, b.名前), 範囲: b.範囲, 元: b.元, 見本: !!b.見本 })),
      上限: LIMITS,
    };
    const cp = path.join(JOBS, `${f.id}-${w}-比べる.json`);
    fs.writeFileSync(cp, JSON.stringify(cmp));
    const c = await py([path.join(BASE, '比べる.py'), cp]);
    out[`比べ${w}`] = c.out.trim();
    if (c.code !== 0) throw new Error(`${f.id} ${w}: 今の枚と違いがあります\n${c.out}`);
  }
  const face = {
    版: 1, id: motoFace.id, 名前: motoFace.名前, 配られた版: motoFace.配られた版, 可変: false, 取った日: motoFace.取った日,
    作り方: { 分け方: SPLIT, 元の字: out.sources, 道具: TOOLS, 作った日: MADE_DAY, 元の枚の一覧: `試し/字の束/元/${f.id}.face.json` },
    見本: out.sample,
    ファイル: out.files,
  };
  fs.writeFileSync(path.join(STAGE, f.id, 'face.json'), JSON.stringify(face, null, 1) + '\n');
  return out;
}

function install() {
  const top = gitTop();
  const rel = path.relative(top, FONTS_DIR);
  const moveTo = path.join(top, 'いらないファイル', MOVED_DAY, rel);
  let moved = 0;
  for (const f of JA) {
    const dir = path.join(FONTS_DIR, f.id);
    const stage = path.join(STAGE, f.id);
    const face = JSON.parse(fs.readFileSync(path.join(stage, 'face.json'), 'utf8'));
    const keep = new Set(['face.json', 'LICENSE', ...face.ファイル.map((x) => x.ファイル), face.見本.ファイル]);
    for (const name of fs.readdirSync(dir)) {
      if (keep.has(name) || !name.endsWith('.woff2')) continue;
      fs.mkdirSync(path.join(moveTo, f.id), { recursive: true });
      // 行き先に同じ名前があれば止める(rename は黙って上書きするので、前に移した物が消える)
      if (fs.existsSync(path.join(moveTo, f.id, name))) throw new Error(`移す先にもう同じ名前があります: ${path.relative(top, path.join(moveTo, f.id, name))}`);
      fs.renameSync(path.join(dir, name), path.join(moveTo, f.id, name)); // 消さずに移す
      moved++;
    }
    for (const name of keep) if (name !== 'LICENSE') fs.copyFileSync(path.join(stage, name), path.join(dir, name));
  }
  // 名簿(public/fonts/名簿.json)
  const rosterPath = path.join(FONTS_DIR, '名簿.json');
  const roster = JSON.parse(fs.readFileSync(rosterPath, 'utf8'));
  roster.説明 = '工房に入れた字の形の一覧。欧文の 2 書体(inter・montserrat)は、配られた形のまま(中身を変えていない)。日本語の 5 書体は、元の字(google/fonts の決まった版)から、Google と同じ分け方の範囲で切り出し、太さごとに 16 の束にした(字の形・名前・機能は配られた枚と同じ。作り方と元の枚の名前は字ごとの face.json)。ファイルごとの範囲・大きさ・指紋は face.json にある。可変の字(可変: true)は 1 つのファイルに太さ 400〜700 が入っていて、ファイル名の頭が v。';
  for (const r of roster.字) {
    const face = JSON.parse(fs.readFileSync(path.join(FONTS_DIR, r.id, 'face.json'), 'utf8'));
    r.枚数 = face.ファイル.length;
    r.大きさ = face.ファイル.reduce((s, x) => s + x.大きさ, 0);
    if (face.作り方) r.束 = { 分け方: face.作り方.分け方, 作った日: face.作り方.作った日, 見本: face.見本.ファイル };
  }
  roster.大きさ = roster.字.reduce((s, r) => s + r.大きさ, 0);
  fs.writeFileSync(rosterPath, JSON.stringify(roster, null, 1) + '\n');
  // ネット用の名簿の「写す」(試し/字を取る.mjs の syncNetRoster と同じやり方。見本の枚も載せる)
  const netPath = path.join(ROOT, 'public', 'net', '名簿.json');
  const net = JSON.parse(fs.readFileSync(netPath, 'utf8'));
  const paths = ['fonts/名簿.json'];
  for (const r of roster.字) {
    const face = JSON.parse(fs.readFileSync(path.join(FONTS_DIR, r.id, 'face.json'), 'utf8'));
    paths.push(`fonts/${r.id}/LICENSE`, `fonts/${r.id}/face.json`, ...face.ファイル.map((x) => `fonts/${r.id}/${x.ファイル}`), ...(face.見本 ? [`fonts/${r.id}/${face.見本.ファイル}`] : []));
  }
  net.写す = [...net.写す.filter((p) => !p.startsWith('fonts/')), ...paths.sort()];
  fs.writeFileSync(netPath, JSON.stringify(net, null, 1) + '\n');
  return { moved, moveTo: path.relative(top, moveTo) };
}

async function main() {
  const doInstall = process.argv.includes('--入れる');
  checkTools();
  fs.mkdirSync(JOBS, { recursive: true });
  fs.mkdirSync(STAGE, { recursive: true });
  const t0 = Date.now();
  const res = await pool(JA, 3, async (f) => { try { return await buildOne(f); } catch (e) { return { id: f.id, error: e.message }; } });
  let bad = 0;
  for (const r of res) {
    if (r.error) { bad++; console.log(`× ${r.id}: ${r.error}`); continue; }
    const kb = Math.round(r.files.reduce((s, x) => s + x.大きさ, 0) / 1024);
    const now = fs.existsSync(path.join(FONTS_DIR, r.id, 'face.json')) ? JSON.parse(fs.readFileSync(path.join(FONTS_DIR, r.id, 'face.json'), 'utf8')) : null;
    const same = now && now.作り方 ? r.files.every((x) => now.ファイル.some((y) => y.ファイル === x.ファイル && y.指紋 === x.指紋)) && now.見本?.指紋 === r.sample.指紋 : null;
    console.log(`○ ${r.id}: 束 ${r.files.length} 枚 ${kb}KB・見本 ${Math.round(r.sample.大きさ / 1024)}KB${same === null ? '' : same ? '・public の束と指紋が全部同じ' : '・public の束と指紋が違う'}`);
    for (const k of Object.keys(r).filter((k) => k.startsWith('比べ'))) console.log(`   ${k}: ${r[k]}`);
  }
  console.log(`かかった秒: ${Math.round((Date.now() - t0) / 1000)}`);
  if (bad) { console.log('止めました: 束を作れない字か、今の枚と違う字があります。public/ は変えていません。'); process.exit(1); }
  if (!doInstall) { console.log(`下書きは ${path.relative(ROOT, STAGE)} にあります。入れる時は --入れる`); return; }
  const r = install();
  console.log(`入れました。古い細かい枚 ${r.moved} 枚を ${r.moveTo} へ移しました(消していません)。`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.log('止めました: ' + e.message); process.exit(1); });
}
