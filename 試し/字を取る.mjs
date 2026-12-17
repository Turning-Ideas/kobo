// 試し/字を取る.mjs : 字の形のファイル(woff2)とライセンスの文を取り、public/fonts/ に置く台本(設計書 第 4 版 書き戻し 2 の 10-3。単位 Z3)。
// 持ち主の OK ずみ(2026-12-16)。外へ行く相手は 3 つだけ: fonts.googleapis.com(CSS)・fonts.gstatic.com(woff2)・raw.githubusercontent.com の google/fonts(OFL.txt)。
// 送るのは字の名前だけ。woff2 とライセンスの文は、中身を 1 バイトも変えずに置く。字を削る道具は使わない。
//   node 試し/字を取る.mjs            … 全部を取る(もうあるファイルは、大きさが合えば取り直さない)
//   node 試し/字を取る.mjs --名簿だけ  … 外へ行かず、置いてあるファイルと控えた CSS から 名簿.json と face.json を作り直す
// どちらも、ネット用の名簿(public/net/名簿.json)の「写す」の fonts/ の行を入れかえる
// 取れない字は、その字を外して最後に名前を出す(別の字に変えない)。ふつうの試験(確かめる.mjs)は、この台本を動かさない。
// 2026-12-17 から: 日本語の 5 書体は 試し/字を束にする.mjs で束にした。束にした字がある間、この台本は何も書かずに止まる(設計書_字の束.md 3-5)。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FONTS_DIR = path.join(ROOT, 'public', 'fonts');
const TMP = path.join(ROOT, '出力', '_tmp', 'fonts-get');
const DAY = '2026-12-16'; // 取った日(日本時間)
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const LICENSE_NAME = 'SIL Open Font License 1.1';

// 入れる字(決定事項 2026-12-16 / 25)。id は英小文字と - だけ。ofl は google/fonts の ofl/ の下のフォルダ名
export const FONTS = [
  { id: 'zen-kaku-gothic-new', 名前: 'Zen Kaku Gothic New', 分類: 'ゴシック', 太さ: [400, 700], ofl: 'zenkakugothicnew' },
  { id: 'zen-maru-gothic', 名前: 'Zen Maru Gothic', 分類: '丸ゴシック', 太さ: [400, 700], ofl: 'zenmarugothic' },
  { id: 'zen-old-mincho', 名前: 'Zen Old Mincho', 分類: '明朝', 太さ: [400, 700], ofl: 'zenoldmincho' },
  { id: 'yusei-magic', 名前: 'Yusei Magic', 分類: '手書き', 太さ: [400], ofl: 'yuseimagic' },
  { id: 'dela-gothic-one', 名前: 'Dela Gothic One', 分類: '見出し', 太さ: [400], ofl: 'delagothicone' },
  { id: 'inter', 名前: 'Inter', 分類: '欧文', 太さ: [400, 700], ofl: 'inter' },
  { id: 'montserrat', 名前: 'Montserrat', 分類: '欧文', 太さ: [400, 700], ofl: 'montserrat' },
  // 外した字(2026-12-16): Playfair Display(ofl: playfairdisplay)と Lora(ofl: lora)。
  // 理由: この 2 つのライセンスの文の頭に「Reserved Font Name」があり、分けた枚をその名前のまま配ってよいかを AI は決められない(設計書 4 章「迷う物は外します」)。
  // 字のフォルダは消さずに、工房の外の「いらない物の置き場」へ移した(移した物の一覧に 1 行)。持ち主が専門家に確かめたら、フォルダを戻して、ここに行を戻す。
];

const cssUrl = (f) => `https://fonts.googleapis.com/css2?family=${f.名前.split(' ').join('+')}:wght@${f.太さ.join(';')}&display=swap`;
const licenseUrl = (f) => `https://raw.githubusercontent.com/google/fonts/main/ofl/${f.ofl}/OFL.txt`;
const sha256hex = (b) => crypto.createHash('sha256').update(b).digest('hex');
const OK_HOST = /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|raw\.githubusercontent\.com\/google\/fonts)\//;

function curl(url, out) {
  if (!OK_HOST.test(url)) return Promise.reject(new Error(`行ってよい相手ではありません: ${url}`));
  return new Promise((resolve, reject) => {
    execFile('curl', ['-sS', '-f', '--retry', '3', '--max-time', '120', '-A', UA, '-o', out, url], (err, _o, stderr) => (err ? reject(new Error(`${url}: ${String(stderr).trim()}`)) : resolve()));
  });
}
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
}

// Google の CSS を読む。戻り [{ 札, 太さ, 住所, 範囲 }…](CSS に出た順)
export function parseCss(css) {
  const out = [];
  // 日本語の分かれた枚には札(コメント)が無く、住所の終わりが「.番号.woff2」。その番号を札 [番号] にする
  const re = /(?:\/\*\s*([^*]+?)\s*\*\/\s*)?@font-face\s*\{([^}]*)\}/g;
  for (const m of css.matchAll(re)) {
    const body = m[2];
    if (!m[1]) { const k = /\.(\d+)\.woff2\)/.exec(body); if (!k) throw new Error('札も番号も無い枚があります'); m[1] = `[${k[1]}]`; }
    const pick = (k) => { const x = new RegExp(`${k}\\s*:\\s*([^;]+);`).exec(body); return x ? x[1].trim() : ''; };
    const url = /url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.woff2)\)\s*format\('woff2'\)/.exec(body);
    if (!url) throw new Error(`woff2 の住所が読めません: ${m[1]}`);
    if (pick('font-style') !== 'normal') throw new Error(`立った字(normal)ではありません: ${m[1]}`);
    out.push({ 札: m[1], 太さ: Number(pick('font-weight')), 住所: url[1], 範囲: pick('unicode-range') });
  }
  return out;
}
// 札 → ファイル名の後ろ。[12] → 012。latin-ext → latin-ext
function tail(label) {
  const n = /^\[(\d+)\]$/.exec(label);
  if (n) return n[1].padStart(3, '0');
  if (!/^[a-z0-9-]+$/.test(label)) throw new Error(`札の形が違います: ${label}`);
  return label;
}
// 同じ住所が 2 つの太さに出る = 可変の字(1 つのファイルに 400〜700 が入っている)。1 回だけ置き、名前の頭を v にする
export function plan(faces) {
  const byUrl = new Map();
  for (const f of faces) {
    if (!byUrl.has(f.住所)) byUrl.set(f.住所, { 札: f.札, 太さ: [], 住所: f.住所, 範囲: f.範囲 });
    const e = byUrl.get(f.住所);
    if (e.範囲 !== f.範囲 || e.札 !== f.札) throw new Error(`同じ住所なのに範囲が違います: ${f.住所}`);
    e.太さ.push(f.太さ);
  }
  const files = [...byUrl.values()].map((e) => ({ ファイル: `${e.太さ.length > 1 ? 'v' : e.太さ[0]}-${tail(e.札)}.woff2`, 太さ: e.太さ.slice().sort((a, b) => a - b), 範囲: e.範囲, 住所: e.住所 }));
  const names = new Set(files.map((f) => f.ファイル));
  if (names.size !== files.length) throw new Error('ファイルの名前が重なりました');
  return files;
}

async function one(font, { net }) {
  const dir = path.join(FONTS_DIR, font.id);
  fs.mkdirSync(dir, { recursive: true });
  const cssFile = path.join(TMP, `${font.id}.css`);
  if (net) await curl(cssUrl(font), cssFile);
  const files = plan(parseCss(fs.readFileSync(cssFile, 'utf8')));
  const got = new Set(files.flatMap((f) => f.太さ));
  for (const w of font.太さ) if (!got.has(w)) throw new Error(`太さ ${w} が来ませんでした`);
  await pool(files, 12, async (f) => {
    const dst = path.join(dir, f.ファイル);
    if (!fs.existsSync(dst)) {
      if (!net) throw new Error(`ファイルがありません: ${f.ファイル}`);
      const part = path.join(TMP, `${font.id}__${f.ファイル}`);
      await curl(f.住所, part);
      if (fs.readFileSync(part).subarray(0, 4).toString('latin1') !== 'wOF2') throw new Error(`woff2 ではありません: ${f.住所}`);
      fs.copyFileSync(part, dst); // 中身は変えない(写すだけ)
    }
    const buf = fs.readFileSync(dst);
    f.大きさ = buf.length;
    f.指紋 = sha256hex(buf);
  });
  const lic = path.join(dir, 'LICENSE');
  if (!fs.existsSync(lic)) {
    if (!net) throw new Error('LICENSE がありません');
    const part = path.join(TMP, `${font.id}__OFL.txt`);
    await curl(licenseUrl(font), part);
    if (!/SIL OPEN FONT LICENSE Version 1\.1/.test(fs.readFileSync(part, 'utf8'))) throw new Error('ライセンスの文が OFL 1.1 ではありません');
    fs.copyFileSync(part, lic);
  }
  const 可変 = files.some((f) => f.太さ.length > 1);
  const version = (/\/s\/[a-z0-9]+\/(v\d+)\//.exec(files[0].住所) || [])[1] || '';
  const face = { 版: 1, id: font.id, 名前: font.名前, 配られた版: version, 可変, 取った日: DAY, ファイル: files };
  fs.writeFileSync(path.join(dir, 'face.json'), JSON.stringify(face, null, 1) + '\n');
  return {
    id: font.id, 名前: font.名前, 分類: font.分類, 太さ: font.太さ, 可変,
    枚数: files.length, 大きさ: files.reduce((s, f) => s + f.大きさ, 0), 一覧: 'face.json',
    ライセンス: { 名前: LICENSE_NAME, ファイル: 'LICENSE', 指紋: sha256hex(fs.readFileSync(lic)) },
    出どころ: { 字: cssUrl(font), ライセンス: licenseUrl(font), 配られた版: version, 取った日: DAY },
  };
}

// ネット用の名簿(public/net/名簿.json)の「写す」に、字の形の物を 1 つずつ書く(前の fonts/ の行は入れかえる)。「フォルダ」には入れない:
// 「フォルダ」は、あとから足されたファイルも載せる決まりの場所で、字の形は、名簿に書いた物だけを載せるため
function syncNetRoster(rows) {
  const file = path.join(ROOT, 'public', 'net', '名簿.json');
  const net = JSON.parse(fs.readFileSync(file, 'utf8'));
  const paths = ['fonts/名簿.json'];
  for (const r of rows) {
    const face = JSON.parse(fs.readFileSync(path.join(FONTS_DIR, r.id, 'face.json'), 'utf8'));
    paths.push(`fonts/${r.id}/LICENSE`, `fonts/${r.id}/face.json`, ...face.ファイル.map((f) => `fonts/${r.id}/${f.ファイル}`));
  }
  net.写す = [...net.写す.filter((p) => !p.startsWith('fonts/')), ...paths.sort()];
  fs.writeFileSync(file, JSON.stringify(net, null, 1) + '\n');
}

// 束にした字(face.json に「作り方」がある字)が 1 つでもあれば、何も書かずに止まる(設計書_字の束.md 3-5)。
// この台本は細かい枚の face.json と名簿を書き直すので、動かすと束が消える(--名簿だけ でも、日本語の字が黙って名簿から落ちる)
export function bundledFonts(fontsDir = FONTS_DIR) {
  const out = [];
  for (const f of FONTS) {
    try { if (JSON.parse(fs.readFileSync(path.join(fontsDir, f.id, 'face.json'), 'utf8')).作り方) out.push(f.id); } catch { /* 無い字は飛ばす */ }
  }
  return out;
}

async function main() {
  const bundled = bundledFonts();
  if (bundled.length) {
    console.log(`止めました: 束にした字があります(${bundled.join('・')})。この台本は細かい枚に書き戻すので使いません。字を足す・作り直す時は 試し/字を束にする.mjs の頭の手順を見てください。`);
    process.exit(1);
  }
  const net = !process.argv.includes('--名簿だけ');
  fs.mkdirSync(TMP, { recursive: true });
  fs.mkdirSync(FONTS_DIR, { recursive: true });
  const rows = [];
  const failed = [];
  for (const font of FONTS) {
    try { const r = await one(font, { net }); rows.push(r); console.log(`○ ${font.名前}: ${r.枚数} 枚 ${Math.round(r.大きさ / 1024)}KB${r.可変 ? '(可変)' : ''}`); }
    catch (e) { failed.push(font.名前); console.log(`× ${font.名前}: ${e.message}`); }
  }
  const total = rows.reduce((s, r) => s + r.大きさ, 0);
  const roster = {
    版: 1,
    説明: '工房に入れた字の形の一覧。字のファイル(woff2)は、配られた形のまま(中身を変えていない)。ファイルごとの範囲・大きさ・指紋・取った住所は、字ごとの face.json にある。可変の字(可変: true)は 1 つのファイルに太さ 400〜700 が入っていて、ファイル名の頭が v。',
    取った日: DAY, 上限: 18 * 1024 * 1024, 大きさ: total, 字: rows,
  };
  fs.writeFileSync(path.join(FONTS_DIR, '名簿.json'), JSON.stringify(roster, null, 1) + '\n');
  syncNetRoster(rows);
  console.log(`合計 ${rows.length} 字 ${rows.reduce((s, r) => s + r.枚数, 0)} 枚 ${total} バイト(${(total / 1024 / 1024).toFixed(2)}MiB)`);
  if (failed.length) { console.log(`取れなかった字: ${failed.join('・')}`); process.exitCode = 1; }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
