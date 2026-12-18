// 版の道具.mjs : 工房の「版」を残す・前の版に戻す(設計書(工房の改善を集める AI) 第 2 稿 B1・B2・B4)
// 守る事(設計書 4 章・第 2 稿の直し 1・2・9):
//   - 消さない: 前の版に無いファイルは いらないファイル/<日付>/<元の道> へ移し、移した物の一覧.md に 1 行書く
//   - 力ずくの git(checkout・restore・reset)を使わない。前の版のファイルは git cat-file blob でバイトのまま読んで書く
//   - 比べるのは git が管理しているファイルだけ(ls-files と ls-tree)。出力/ と git の外の物には触らない
//   - 戻さないファイル(KEEP)は戻さない。道は -z で受け、日本語の名前を崩さない
//   - 戻す前に、工房のフォルダに commit していない変更があれば止める
// root=git の置き場の一番上・kobo=その中の工房のフォルダの道(共有の置き場では工房がいちばん上で、kobo は空の字)
// 工房がいちばん上の時(共有の置き場)は、戻す物を public/ の中だけにする(機械・決まり・.github/ は戻さない。設計書 改善を集めるAI 第 3 稿の直し 高 2)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';

export const TAG_PREFIX = 'kobo-ban-';
export const LIST_NAME = '版の一覧.md';
export const TRASH_DIR = 'いらないファイル';
export const TRASH_LIST = 'いらないファイル/移した物の一覧.md';
// 戻さないファイル(工房のフォルダからの道)。第 2 稿の直し 2
export const KEEP = [
  /^版の一覧\.md$/, /^版を残す\.mjs$/, /^前の版に戻す\.mjs$/, /^版の道具\.mjs$/, /^tests\/ban[^/]*\.mjs$/,
  /^ミスの記録\.md$/, /^README\.md$/, /^設計書[^/]*\.md$/, /^[^/]*手順[^/]*\.md$/, /^出力\//,
];
export const isKept = (rel) => KEEP.some((re) => re.test(rel));
// 名札の形(安全点検 所見 5)。この形でない物は「その版は無い」として扱う
export const BAN_NAME = /^kobo-ban-\d{8}-\d{4}(-\d+)?$/;

// 保存の形の版(第 2 稿の直し 3)。これが変わる作り直しは、決めた時だけ(2026-12-16 の決め: 新しい項目を使ったサイトだけ版 3 で書く。開ける版 newest が 2 → 3)
// 数の読み方は readVersion(下)。読み方が少しでも怪しい時は「読めない(?)」にして止める側に倒す(2026-12-18 案 2 の出す前の点検 S-1)
const SIG_SOURCES = [
  ['save', 'public/core/save-data.mjs', 'SAVE_VERSION'],
  ['sagyou', 'public/net/sagyou.mjs', 'FORMAT_VERSION'],
  ['model', 'public/shared/model.mjs', 'FORMAT_VERSION'],
  ['newest', 'public/shared/model.mjs', 'NEWEST_FORMAT_VERSION'],
];

// 形の版の数を 1 つ読む。数(字)か null(読めない)を返す。プログラムを動かさずに読むので、だます書き方は全部「読めない」にする:
//  1. 決まった形の行(行の頭から `export const 名前 = 数;` と、あれば行の終わりの // の注釈だけ。; は要る=次の行に式が続く形を防ぐ)が、ちょうど 1 つ
//  2. ほかの所で、名前を作る・名前を変える形(const・let・var・function・class・as の後、{ や , の後)が無い
//     (例: コメントの中に決まった形の行を置き、本物を `*/ export const 名前 = 2;`・字下げ・export let・export { x as 名前 } にする形)
//  3. 名前を \u の書き方で書く形(英数字を \u で書いた所)が無い
// 前は、ファイルの中で最初に合った所を読んでいたので、コメントに前の数を書くだけですり抜けられた
// 限り: 字だけで読むので、何行にも分けて書いた分けて受け取る形のように、わざとだます書き方を全部は見分けられない(設計書_kobo案2 2-1)
export function readVersion(src, name) {
  if (typeof src !== 'string') return null;
  const lines = [...src.matchAll(new RegExp(`^export const ${name}[ \\t]*=[ \\t]*(\\d+)[ \\t]*;[ \\t]*(?://[^\\r\\n]*)?\\r?$`, 'gm'))];
  if (lines.length !== 1) return null;
  const at = lines[0].index + 'export const '.length; // 決まった形の行の、名前の所
  for (const m of src.matchAll(new RegExp(`(?<![\\w$])${name}(?![\\w$])`, 'g'))) {
    if (m.index === at) continue;
    const pre = src.slice(src.lastIndexOf('\n', m.index - 1) + 1, m.index); // 同じ行の、名前より前
    if (/^\s*$/.test(pre)) return null; // 行の頭(前の行から続く宣言の形を見分けられない)
    if (/^\s*\/\/(?:(?!\*\/).)*$/.test(pre)) continue; // 行の注釈の中(*/ を含まない時だけ)
    const t = pre.trimEnd();
    if (/\*\/$/.test(t)) return null; // すぐ前がブロックの注釈
    if (/(?:^|[^\w$])(?:const|let|var|function|class|as)$/.test(t) || /[{,*[]$/.test(t)) return null;
    if (/\b(?:const|let|var)\s*[{[]|\bexport\s*\{|\bimport\b/.test(pre)) return null; // 分けて受け取る形・名前の一覧
  }
  for (const m of src.matchAll(/\\u(?:\{([0-9a-fA-F]+)\}|([0-9a-fA-F]{4}))/g)) {
    const cp = parseInt(m[1] || m[2], 16);
    if (!(cp <= 0x10FFFF) || /^[\w$]$/.test(String.fromCodePoint(cp))) return null; // 大きすぎる数も読めない(投げない)
  }
  return lines[0][1];
}

export function git(root, args, { buffer = false, input } = {}) {
  return execFileSync('git', ['-C', root, '-c', 'core.quotepath=false', ...args], {
    encoding: buffer ? 'buffer' : 'utf8', maxBuffer: 1024 * 1024 * 1024, input, stdio: ['pipe', 'pipe', 'pipe'],
  });
}
const z = (s) => s.split('\0').filter(Boolean);
const toPosix = (p) => p.split(path.sep).join('/');

// 工房からの道 → git の置き場の一番上からの道。工房がいちばん上(空の字)でも崩れないように、道はこの 3 つだけで組む(第 3 稿の直し 高 3)
export const sub = (k, rel) => (k ? k + '/' + rel : rel);
export const spec = (k, rel = '') => [k, rel].filter(Boolean).join('/') || '.';
export const strip = (k, p) => (k ? p.slice(k.length + 1) : p);
// 戻す物の範囲(工房からの道)。工房がいちばん上の時は public/ だけ
export const revertArea = (k) => (k ? '' : 'public');

// git の置き場の一番上と、その中の工房の道を求める(第 3 稿の直し 1・高 1)。許す形は 2 つだけ:
//   (i) 工房がいちばん上(共有の置き場) (ii) 工房が一番上から 3 つ下(作り手の PC の置き場)
// どちらも、版の道具そのものが git に入っている時だけ。git でない写しの中などで、外の git に名札を付けないように止める
export function findRoot(here) {
  const real = fs.realpathSync.native(here);
  let top;
  try { top = git(real, ['rev-parse', '--show-toplevel']).trim(); } catch { throw new Error('工房が git の置き場の中にありません'); }
  const root = fs.realpathSync.native(top);
  const rel = path.relative(root, real);
  if (path.isAbsolute(rel) || rel === '..' || rel.startsWith('..' + path.sep)) throw new Error('工房が git の置き場の外を指しています');
  const kobo = toPosix(rel);
  if (kobo !== '' && kobo.split('/').length !== 3) throw new Error('工房の置き方が違います(いちばん上か、3 つ下だけ): ' + kobo);
  if (!z(git(root, ['ls-files', '-z', '--', sub(kobo, '版の道具.mjs')])).length) throw new Error('この置き場の git に、版の道具が入っていません');
  return { root, kobo };
}
// GitHub の機械が浅く取ってきた置き場か(名札が無いので、版を確かめられない)
export function isShallow(root) {
  try { return git(root, ['rev-parse', '--is-shallow-repository']).trim() === 'true'; } catch { return false; }
}

// 日本時間の YYYYMMDD-HHMM と YYYY-MM-DD HH:MM
export function jst(now = Date.now()) {
  const d = new Date(now + 9 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  const ymd = `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}`;
  return {
    stamp: `${ymd}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}`,
    day: `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`,
    time: `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`,
  };
}

// 形の版の印(字)。readFn(工房からの道) は中身の字か null
export function formatSig(readFn) {
  return SIG_SOURCES.map(([k, rel, name]) => `${k}${readVersion(readFn(rel), name) ?? '?'}`).join('-');
}
export const sigNow = (root, kobo) => formatSig((rel) => { try { return fs.readFileSync(path.join(root, sub(kobo, rel)), 'utf8'); } catch { return null; } });
export const sigAt = (root, kobo, ref) => formatSig((rel) => { try { return git(root, ['show', `${ref}:${sub(kobo, rel)}`]); } catch { return null; } });

// 版の名札の並び(古い順)
export function listBans(root) {
  const out = git(root, ['for-each-ref', '--sort=creatordate', '--format=%(refname:short)', `refs/tags/${TAG_PREFIX}*`]);
  return out.split('\n').map((s) => s.trim()).filter(Boolean);
}
export const lastBan = (root) => listBans(root).pop() || null;
export function hasTag(root, name) {
  try { git(root, ['rev-parse', '--verify', '--quiet', `refs/tags/${name}`]); return true; } catch { return false; }
}

// 工房のフォルダの、commit していない変更(git の外にしている物は数えない)
export function dirtyFiles(root, kobo) {
  return z(git(root, ['status', '--porcelain', '-z', '--untracked-files=all', '--', spec(kobo)])).map((e) => e.slice(3)).filter((p) => p && !p.includes('\0'));
}

// 最後の版より後に、public/ が変わったか(第 2 稿の直し 8)
export function changedSinceBan(root, kobo, ban) {
  if (!ban) return [];
  const committed = z(git(root, ['diff', '--name-only', '-z', `${ban}`, 'HEAD', '--', spec(kobo, 'public')]));
  const working = z(git(root, ['status', '--porcelain', '-z', '--untracked-files=all', '--', spec(kobo, 'public')])).map((e) => e.slice(3));
  return [...new Set([...committed, ...working])];
}

// 出力/ネット用/ の一番新しい本番の ZIP の指紋 8 字(無ければ '')
export function latestZipPrint(root, kobo) {
  const base = path.join(root, sub(kobo, '出力/ネット用'));
  let dirs = [];
  try { dirs = fs.readdirSync(base).filter((d) => /^\d{8}-\d{4}(-\d+)?$/.test(d)).sort(); } catch { return ''; }
  for (const d of dirs.reverse()) {
    let files = [];
    try { files = fs.readdirSync(path.join(base, d)); } catch { continue; }
    const zf = files.find((f) => /^nocode-koubou-net_\d+files_[0-9a-f]{8}\.zip$/.test(f));
    if (zf) return zf.match(/_([0-9a-f]{8})\.zip$/)[1];
  }
  return '';
}

// 工房の中身の指紋 8 字(public/ の git の管理の物と、まだ管理していない物。道と git の blob の番号から作る)。
// 同じ中身なら、いつ・どの PC で数えても同じ(改行の変換は git の hash-object に任せる)。第 2 稿の直し 4
export function contentPrint(root, kobo) {
  const pub = sub(kobo, 'public');
  const files = [...new Set([...z(git(root, ['ls-files', '-z', '--', pub])), ...z(git(root, ['ls-files', '-z', '--others', '--exclude-standard', '--', pub]))])]
    .filter((p) => fs.existsSync(path.join(root, p))).sort();
  if (!files.length) return '';
  const oids = git(root, ['hash-object', '--stdin-paths'], { input: files.join('\n') + '\n' }).trim().split('\n');
  const h = crypto.createHash('sha256');
  files.forEach((p, i) => h.update(`${p.slice(pub.length + 1)}\0${oids[i]}\n`));
  return h.digest('hex').slice(0, 8);
}

// 本番の ZIP を作ってよいか(第 2 稿の直し 3・8)。版がまだ 1 つも無い時は通す
export function banCheck({ root, kobo, force = false }) {
  const ban = lastBan(root);
  if (!ban) return { ok: true, ban };
  // --版なしで作る(force)が許すのは「新しい版が無い」事だけ。形の版は毎回見る(第 2 稿の直し 3・8。安全点検 所見 3)
  const changed = force ? [] : changedSinceBan(root, kobo, ban);
  if (changed.length) return { ok: false, reason: 'noBan', ban, files: changed };
  const a = sigAt(root, kobo, `refs/tags/${ban}`);
  const b = sigNow(root, kobo);
  if (a !== b) return { ok: false, reason: 'sig', ban, sigOld: a, sigCur: b };
  return { ok: true, ban };
}

// 置き場の試しの配りの見張り(設計書_kobo案2 2-1)。最後の札ではなく、土台の main(base)と比べる。札は読まない。
// 土台=試しの配りの判断の時の main の先。見張りは「土台が申し出の先の祖先」を求めるので、土台は merge-base と同じ。
// 重ねる段(機械/配る係.mjs の overlay)は commit しない。だから HEAD は土台のまま、作業場が「土台+申し出」になる。
// 止める側に倒す: 値の形がちがう・HEAD がちがう・形の版が読めない・git が動かない時は ok にしない
export function baseCheck({ root, kobo, base }) {
  if (typeof base !== 'string' || !/^[0-9a-f]{40}$/.test(base)) return { ok: false, reason: 'base', base: String(base ?? '') };
  const head = git(root, ['rev-parse', '--verify', 'HEAD']).trim();
  if (head !== base) return { ok: false, reason: 'head', base, head };
  const a = sigAt(root, kobo, base);
  const b = sigNow(root, kobo);
  if (a.includes('?')) return { ok: false, reason: 'unreadBase', base, sigOld: a, sigCur: b };
  if (b.includes('?')) return { ok: false, reason: 'unreadNow', base, sigOld: a, sigCur: b };
  if (a !== b) return { ok: false, reason: 'sig', base, sigOld: a, sigCur: b };
  return { ok: true, base, sig: a };
}

const LIST_HEAD = [
  '# 版の一覧(ノーコードサイト工房)',
  '',
  'AI が工房を作り直す前に残した版と、戻した記録。道具: `node 版を残す.mjs --何を "<字>"`・`node 前の版に戻す.mjs <名札>`。',
  '形の版(保存の形)が変わるのは、決めた時だけ(2026-12-16 の決め: 新しい項目を使ったサイトだけ版 3 で書く。使っていないサイトは版 2 のまま。それより前の版に戻すと、版 3 のサイトが開けなくなる)。中身の指紋は public/ の中身から作る 8 字(同じ中身なら同じ。ZIP の 名簿.json の 工房の中身 と比べる)。ZIP の指紋は、その時いちばん新しい本番の ZIP(出力/ネット用/)の物。',
  '',
  '| 名札 | 日時 | 何を | 形の版 | 中身の指紋 | ZIP の指紋 |',
  '|---|---|---|---|---|---|',
  '',
].join('\n');
const cell = (s) => String(s).replace(/[|\r\n]+/g, ' ').trim();
export function appendList(root, kobo, row) {
  const f = path.join(root, sub(kobo, LIST_NAME));
  let text = '';
  try { text = fs.readFileSync(f, 'utf8'); } catch { text = LIST_HEAD; }
  if (!text.endsWith('\n')) text += '\n';
  text += `| ${row.map(cell).join(' | ')} |\n`;
  fs.writeFileSync(f, text);
  return f;
}

// ---------- 版を残す ----------
export function leaveBan({ root, kobo, what, now = Date.now(), commit = true }) {
  if (typeof what !== 'string' || !what.trim()) return { ok: false, reason: 'noWhat' };
  const dirty = dirtyFiles(root, kobo);
  if (dirty.length) return { ok: false, reason: 'dirty', files: dirty };
  const t = jst(now);
  let name = TAG_PREFIX + t.stamp;
  for (let i = 2; hasTag(root, name); i++) name = `${TAG_PREFIX}${t.stamp}-${i}`;
  const sig = sigNow(root, kobo);
  git(root, ['tag', '-a', name, '-m', `kobo ban: ${what.trim()}`, 'HEAD']);
  const zip = latestZipPrint(root, kobo);
  const print = contentPrint(root, kobo);
  const f = appendList(root, kobo, [name, t.time, `残した: ${what.trim()}`, sig, print, zip]);
  if (commit) {
    const rel = toPosix(path.relative(root, f));
    git(root, ['add', '--', rel]);
    git(root, ['commit', '-q', '-m', `版 ${name} を残す(${what.trim().slice(0, 60)})`, '--', rel]);
  }
  return { ok: true, name, sig, zip, print };
}

// ---------- 前の版に戻す ----------
function treeOf(root, kobo, ref, area = '') {
  // <mode> SP <type> SP <oid> TAB <path>
  const m = new Map();
  for (const e of z(git(root, ['ls-tree', '-r', '-z', ref, '--', spec(kobo, area)]))) {
    const tab = e.indexOf('\t');
    const [mode, type, oid] = e.slice(0, tab).split(' ');
    const p = e.slice(tab + 1);
    if (type === 'blob' && mode !== '120000') m.set(strip(kobo, p), oid);
  }
  return m;
}
function indexOf(root, kobo, area = '') {
  // <mode> SP <oid> SP <stage> TAB <path>
  const m = new Map();
  for (const e of z(git(root, ['ls-files', '-s', '-z', '--', spec(kobo, area)]))) {
    const tab = e.indexOf('\t');
    const [, oid] = e.slice(0, tab).split(' ');
    m.set(strip(kobo, e.slice(tab + 1)), oid);
  }
  return m;
}

// 戻すと何が変わるか(何も書かない)
export function revertPlan({ root, kobo, ban }) {
  if (typeof ban !== 'string' || !BAN_NAME.test(ban) || !hasTag(root, ban)) return { ok: false, reason: 'noBan' };
  const area = revertArea(kobo);
  const old = treeOf(root, kobo, `refs/tags/${ban}`, area);
  const cur = indexOf(root, kobo, area);
  if (!old.size) return { ok: false, reason: 'empty' };
  const write = [];
  const move = [];
  for (const [rel, oid] of old) if (!isKept(rel) && cur.get(rel) !== oid) write.push({ rel, oid });
  for (const rel of cur.keys()) if (!isKept(rel) && !old.has(rel)) move.push(rel);
  const sigOld = sigAt(root, kobo, `refs/tags/${ban}`);
  const sigCur = sigNow(root, kobo);
  return { ok: true, ban, write, move, sigOld, sigCur, sameSig: sigOld === sigCur };
}

export function revertDo({ root, kobo, ban, now = Date.now(), allowSig = false, commit = true }) {
  const dirty = dirtyFiles(root, kobo);
  if (dirty.length) return { ok: false, reason: 'dirty', files: dirty };
  // ほかの人(Gemini など)の、まだ commit していない行を巻きこまない(安全点検 所見 4)
  if (git(root, ['status', '--porcelain', '--', TRASH_LIST]).trim()) return { ok: false, reason: 'dirty', files: [TRASH_LIST] };
  const plan = revertPlan({ root, kobo, ban });
  if (!plan.ok) return plan;
  if (!plan.sameSig && !allowSig) return { ok: false, reason: 'sig', sigOld: plan.sigOld, sigCur: plan.sigCur };
  const t = jst(now);
  const base = path.resolve(root, spec(kobo)) + path.sep;
  const realBase = fs.realpathSync(base.slice(0, -1)) + path.sep;
  // 書く先が工房の中か。まだ無いフォルダは、ある一番近い上のフォルダの本物の道を見る(近道・ジャンクションで外へ出ない。見直し N2)
  const inside = (f) => {
    const r = path.resolve(f);
    if (!r.startsWith(base)) throw new Error('工房の外です: ' + f);
    let cur = path.dirname(r);
    while (!fs.existsSync(cur)) { const up = path.dirname(cur); if (up === cur) break; cur = up; }
    if (!(fs.realpathSync(cur) + path.sep).startsWith(realBase)) throw new Error('近道で外へ出ます: ' + f);
    return r;
  };
  for (const { rel, oid } of plan.write) {
    const buf = git(root, ['cat-file', 'blob', oid], { buffer: true });
    const f = inside(path.join(root, sub(kobo, rel)));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, buf);
  }
  const moved = [];
  for (const rel of plan.move) {
    const from = inside(path.join(root, sub(kobo, rel)));
    let to = path.join(root, TRASH_DIR, t.day, kobo, rel);
    for (let i = 2; fs.existsSync(to); i++) to = path.join(root, TRASH_DIR, t.day, kobo, `${rel}.${i}`);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(from, to);
    moved.push({ from: sub(kobo, rel), to: toPosix(path.relative(root, to)) });
  }
  const touched = [];
  if (moved.length) {
    const lf = path.join(root, TRASH_LIST);
    let text = '';
    try { text = fs.readFileSync(lf, 'utf8'); } catch { text = '# いらないファイルに移した物の一覧\n\n| 日付 | 元の道 | 移した先 | わけ |\n|---|---|---|---|\n'; }
    if (!text.endsWith('\n')) text += '\n';
    for (const m of moved) text += `| ${t.day} | ${m.from} | ${m.to} | 版 ${ban} に戻した時、前の版に無かった |\n`;
    fs.mkdirSync(path.dirname(lf), { recursive: true });
    fs.writeFileSync(lf, text);
    touched.push(TRASH_LIST);
  }
  const print = contentPrint(root, kobo);
  appendList(root, kobo, [ban, t.time, `戻した: 書いた ${plan.write.length}・移した ${moved.length}`, plan.sigCur, print, '']);
  if (commit) {
    // 工房がいちばん上の時は、戻す範囲(public/)と版の一覧だけを commit する(置き場のほかのファイルを巻きこまない)
    const paths = kobo ? [kobo] : [spec(kobo, revertArea(kobo)), LIST_NAME, ...moved.map((m) => m.to)];
    git(root, ['add', '--all', '--', ...paths, ...touched]);
    git(root, ['commit', '-q', '-m', `工房を版 ${ban} に戻す(書いた ${plan.write.length}・移した ${moved.length})`, '--', ...paths, ...touched]);
  }
  return { ok: true, ban, wrote: plan.write.length, moved, sig: plan.sigCur, print };
}
