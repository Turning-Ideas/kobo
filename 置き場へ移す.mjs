// 置き場へ移す(設計書_使いながら直すAI 3-1・15-2・15-5。単位 U3)
// 工房のフォルダから、共有の置き場(GitHub の組織の工房の置き場)に入れる物だけを、新しいフォルダに写す。
//   - 写すのは git が知っているファイル(まだ commit していない新しい物も。.gitignore の物は写さない)。
//   - 入れない物: 設計書・調べ・プレビュー・古い画面・途中の作業・進み具合・ミスの記録・手順書・README。
//   - `置き場の型/<道>` は、置き場のいちばん上の `<道>` に写す(.github と CLAUDE.md)。
//   - いちばん上に `置き場.json` を置く(試験の後片づけが「置き場の中」と分かる印。tests/_片づけ.mjs)。
//   - 写したあと、絵でない全部のファイルと道の名前に、会社の言葉・名前・PC の道・鍵の形を当て、鍵のファイルの名前も見る。
//     1 つでもあれば終わりの番号 1。写した物は残すが、印(置き場.json)を置かない(直してから写し直す)。
// git には送らない(置き場へ上げるのは持ち主)。消す命令は使わない(写す先は毎回新しいフォルダ)。
// 使い方: node 置き場へ移す.mjs            … 出力/置き場/<日時>/ に写す
//         node 置き場へ移す.mjs --下見     … 写さずに、写す物の数と当たりだけ出す
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { W, re } from './外に出さない言葉.mjs';

export const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const TEMPLATE_DIR = '置き場の型';
export const MARKER = '置き場.json';

// 入れない物(道の頭)。試しは、試験が使う助け(cdp-lib・serve・窓の部品など)を入れ、結果のメモ・テンプレートを作る台本・再現の台本は入れない
const SKIP_HEAD = [/^設計書[^/]*\.md$/, /^調べ\//, /^試し\/.*\.md$/, /^試し\/テンプレートを作る\//, /^試し\/自由度_再現/, /^プレビュー\//, /^古い画面_第3版\//, /^途中の作業_N13b\//, /^出力\//,
  /^持ち主の道具\//, /^進み具合\.md$/, /^lib\/safe_clean_tmp\.(mjs|py)$/, /^ミスの記録\.md$/, /^README\.md$/, /^ネット版を上げる手順\.md$/, /^前の版に戻す手順\.md$/];

// 当てる言葉(ネット用を確かめる.mjs の決まりを、置き場のために広げた物)
export const WORDS = [
  [re(W.name), '社内の名前(1 字)'], [re(W.co, 'i'), '社内のフォルダの名前'], [re(W.office), '社内の部屋の名前'], [re(W.checker), '社内の役の名前'],
  [re(W.namePart, 'i'), '名前の一部'], [re(W.account, 'i'), 'アカウント名'], [re(W.downloads), 'PC の道(ダウンロード)'], [/会社\//, '社内の道「会社/」'],
  [re(W.works), '社内の道(作った物の置き場)'], [/\b[A-Za-z]:\\{1,2}Users/, 'PC の道(C:\\Users)'], [/\/Users\/[a-z]/, 'PC の道(/Users/…)'],
  [re(W.mail, 'i'), 'メールの形'],
];
export const KEYS = [
  [/\bsk-ant-[A-Za-z0-9_-]{16,}/, '鍵の形(sk-ant-)'], [/\bsk-(proj-)?[A-Za-z0-9_-]{32,}/, '鍵の形(sk-)'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, '鍵の形(ghp_ など)'], [/github_pat_[A-Za-z0-9_]{40,}/, '鍵の形(github_pat_)'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY/, '鍵の形(PRIVATE KEY)'], [/\bAKIA[0-9A-Z]{16}\b/, '鍵の形(AKIA)'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, '鍵の形(AIza)'], [/\bxox[abprs]-[A-Za-z0-9-]{10,}/, '鍵の形(xox)'],
  [/\bBearer\s+[A-Za-z0-9._~+\/-]{30,}/, '鍵の形(Bearer)'],
  [/(CLOUDFLARE_API_TOKEN|ANTHROPIC_API_KEY|KOBO_[A-Z_]*KEY)\s*[=:]\s*["']?[A-Za-z0-9_-]{20,}/, '鍵の形(名前=値)'],
];
// 鍵のファイルの名前(写す物に入っていたら止める)
export const KEY_FILES = /(^|\/)(\.env(\..*)?|.*\.(pem|key|p12|pfx|dat|keystore)|id_(rsa|ed25519|ecdsa)(\.pub)?|\.npmrc|credentials(\.json)?)$/i;
// 言葉の当たりを許す所。[ファイル, 言葉の名前の一部]。言葉そのものは 外に出さない言葉.mjs から作るので、どのファイルも「全部許す」はしない
// (コード点検 2026-12-10 高 1: 前は一覧のファイルを全部許していて、名前がそのまま置き場に写っていた)。足す時は理由をそえる
export const ALLOW = [
  ['tests/bat.test.mjs', '作った物の置き場'],
  // 道の形の見本(C:\\Users・/Users/・会社/)は、見張りの決まりそのものと、その試験にだけ書いてある(人の名前ではない)
  ...['置き場へ移す.mjs', 'ネット用を確かめる.mjs', 'tests/net-build.test.mjs'].flatMap((x) => [[x, 'PC の道'], [x, '会社/']]), // 作り手の PC の .gitattributes の行を見る試験(置き場の中では、置き場の .gitattributes を見る)
];

// 絵などの字でない物(はじめの 8000 バイトに 0 の字がある物)は当てない。それ以外は、拡張子によらず全部当てる(高 2)
const isBinary = (buf) => buf.subarray(0, 8000).includes(0);

// 入れない物か(大文字小文字を区別しない WindowsPC で、README.MD などがすり抜けないように、小文字大文字をそろえて見る)
export const isSkipped = (rel) => SKIP_HEAD.some((re) => new RegExp(re.source, 'i').test(rel));

// 工房の道 → 置き場の道(入れない物は null)
export function mapPath(rel) {
  if (typeof rel !== 'string' || !rel || rel.includes('\\') || rel.split('/').includes('..')) return null;
  if (rel === MARKER) return null;
  if (rel.startsWith(TEMPLATE_DIR + '/')) return rel.slice(TEMPLATE_DIR.length + 1) || null;
  if (isSkipped(rel)) return null;
  return rel;
}

// 置き場の道 → 工房の道は、工房を取り込む.mjs の backPath

export function listSource(root = ROOT) {
  const out = execFileSync('git', ['-c', 'core.quotepath=false', 'ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', '.'], { cwd: root, encoding: 'utf8' });
  // リンク(ショートカット)は辿らない(工房の外の物を写さない)
  return [...new Set(out.split('\0').filter(Boolean))].filter((f) => { try { return fs.lstatSync(path.join(root, f)).isFile(); } catch { return false; } }).sort();
}

// 機械/作り手.json の「持ち主」は、入れる係が持ち主の印を見分けるために要る(持ち主の準備の手順 8)。
// その値がちょうど GitHub の名前の形の時だけ、その値を外して当てる。ほかの欄・ほかのファイルでは許さない(批判係 2026-12-10)
function withoutOwner(rel, text) {
  if (rel !== '機械/作り手.json') return text;
  try {
    const j = JSON.parse(text);
    if (typeof j.持ち主 === 'string' && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(j.持ち主)) {
      // 作り手の欄は、持ち主とちょうど同じ名前だけ許す(決定事項 2026-12-11 / 3。ほかの名前は止めたまま)
      const owner = j.持ち主;
      if (Array.isArray(j.作り手)) j.作り手 = j.作り手.filter((x) => x !== owner);
      j.持ち主 = '';
      return JSON.stringify(j);
    }
  } catch { /* 形が違えばそのまま当てる */ }
  return text;
}

export function scanText(rel, text) {
  text = withoutOwner(rel, text);
  const ok = (l) => ALLOW.some(([f, w]) => f === rel && (w === '*' || l.includes(w)));
  const hits = [];
  for (const [re, l] of WORDS) if (re.test(text) && !ok(l)) hits.push(l);
  for (const [re, l] of KEYS) if (re.test(text)) hits.push(l); // 鍵の形は、どこでも許さない
  return hits;
}

export function plan(root = ROOT) {
  const files = [];
  for (const rel of listSource(root)) {
    const to = mapPath(rel);
    if (to) files.push({ from: rel, to });
  }
  const seen = new Set();
  const problems = [];
  for (const f of files) {
    if (seen.has(f.to)) problems.push(`${f.to}: 同じ道に 2 つ写そうとしています`);
    seen.add(f.to);
    if (KEY_FILES.test(f.from)) { problems.push(`${f.from}: 鍵のファイルの名前です`); continue; }
    for (const h of scanText(f.from, f.from)) problems.push(`${f.from}: 道の名前に${h}が入っています`);
    const buf = fs.readFileSync(path.join(root, f.from));
    if (isBinary(buf)) continue;
    for (const h of scanText(f.from, buf.toString('utf8'))) problems.push(`${f.from}: ${h}が入っています`);
  }
  return { files, problems };
}

export function copyOut(root = ROOT, dest) {
  if (fs.existsSync(dest)) throw new Error('写す先がもうあります(毎回新しいフォルダに写します): ' + dest);
  const p = plan(root);
  fs.mkdirSync(dest, { recursive: true });
  for (const f of p.files) {
    const to = path.join(dest, ...f.to.split('/'));
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(root, f.from), to);
  }
  // 当たりがある写しには印を置かない(印が無いと、取り込みも置き場の試験の片づけも断る。コード点検 中)
  if (p.problems.length === 0) fs.writeFileSync(path.join(dest, MARKER), JSON.stringify({ 名前: 'kobo', 説明: '共有の置き場の印。試験の後片づけがこの印を見る(tests/_片づけ.mjs)', 数: p.files.length }, null, 2) + '\n');
  return p;
}

function stamp() {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${z(d.getUTCMonth() + 1)}${z(d.getUTCDate())}-${z(d.getUTCHours())}${z(d.getUTCMinutes())}${z(d.getUTCSeconds())}`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dry = process.argv.includes('--下見');
  try {
    let p, dest = null;
    if (dry) p = plan();
    else { dest = path.join(ROOT, '出力', '置き場', stamp()); p = copyOut(ROOT, dest); }
    console.log(`写す物: ${p.files.length} 個${dest ? ` → ${path.relative(ROOT, dest)}` : '(下見)'}`);
    for (const x of p.problems) console.log('当たり: ' + x);
    console.log(p.problems.length ? `当たり ${p.problems.length} 件。直してから写し直してください` : '当たり 0 件');
    process.exitCode = p.problems.length ? 1 : 0;
  } catch (e) { console.log('止まりました: ' + e.message); process.exitCode = 2; }
}
