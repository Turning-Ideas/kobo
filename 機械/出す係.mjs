// 出す係(設計書_使いながら直すAI 18-4・18-12・18-16)。AI は使わない。作るアプリの鍵で動く。
// 作る係の「包み」を調べて、通った物だけを、枝 1 つ・commit 1 つ・申し出 1 つにする。
// 守り: 道の形・鍵の形・足した/消した・main の見張り。どれか 1 つでも当たれば、GitHub に何も書かずに止まる。
// 記録は公開されるので、鍵と AI の字は出さない。
// 使い方(機械の決まりから): node 機械/出す係.mjs
//   環境の値: KOBO_TOKEN・GITHUB_REPOSITORY・GITHUB_EVENT_PATH・GITHUB_RUN_ID・KOBO_BUNDLE・KOBO_BASE・KOBO_REFUSED・KOBO_TURNS・KOBO_COST
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkChange, kindOf, LIMITS, LIMITS_ALL } from '../見張り.mjs';
import { makeGh } from './gh.mjs';
import { cleanReasons } from './段の行.mjs';
import { ensureCommit } from './見張りを当てる.mjs';
import { loadConfig, ready, readEvent, setOutput, ROOT, siteChecker } from './共通.mjs';
import { hasKey } from './作る係/鍵の形.mjs';

export const REFUSE_MARK = '<!-- kobo:to-maker -->';
// 置き場の型/CLAUDE.md の 3 の字と同じ(試験が比べる)。断りの時は、AI の字を使わずこれだけを書く
export const REFUSE_TEXT = `${REFUSE_MARK}\nこれは安全のため AI では変えられません。作り手に回します`;
const SHA = /^[0-9a-f]{40}$/;
const FILE_MAX = 400 * 1024;
const MEMO_MAX = 20 * 1024;
const KINDS = ['modified', 'added', 'deleted'];

class Stop extends Error {
  // redo=true は「AI の直しが決まりの外」。言い直せば通ることがあるので、門が画面に理由と[言い直す]を出す
  constructor(code, why, reasons = [], redo = false) { super(why); this.code = code; this.why = why; this.reasons = reasons; this.redo = redo; }
}

// AI の字を書きこむ前に整える: 機械の印・人を呼ぶ @・頼みの欄を閉じる #番号・URL をなくす(18-12 の 10・18-16)
export function cleanText(s, max) {
  return String(s)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u034f\u061c\u180e\u2060-\u2064\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ')
    .replace(/(?:[a-z][a-z0-9+.-]*:\/\/|www\.)[^\s)\]>]*/gi, '(URL は消しました)')
    // # は数字の前だけ全角にする(#5・repo#5 で頼みの欄を閉じさせない。見出しの ## は残す。設計書 18-20 の 3)
    // [ ] と逆スラッシュも全角にする(「[ここ](//ほかの所)」の形のリンクを作らせない)。GH-5 の形の番号の参照も切る
    .replace(/</g, '＜').replace(/>/g, '＞').replace(/@/g, '＠').replace(/&/g, '＆')
    .split('\n').map((l) => { const h = /^#{1,6}[ \t]+/.exec(l)?.[0] || ''; return h + l.slice(h.length).replace(/#(?=[\s\u3000]*[0-9０-９])/g, '＃'); }).join('\n')
    .replace(/\[/g, '［').replace(/\]/g, '］').replace(/\\/g, '＼').replace(/\bGH-(?=\d)/gi, 'GH－')
    .trim()
    .slice(0, max);
}

// 断りの理由: 案の字から印と決まった字を外し、最初の 1 行だけを整えて返す(無ければ空)。AI の字なので cleanText を必ず通す(18-12 の 10)
export function refusalReason(an) {
  if (!String(an).includes(REFUSE_MARK)) return ''; // 印の無い案は、断りの字ではなく直しの案。理由にしない
  const fixed = REFUSE_TEXT.split('\n')[1];
  const line = String(an).split(REFUSE_MARK).join('\n').split('\n')
    .map((l) => l.replace(/^[\s　]*(理由|りゆう)[\s　]*[:：][\s　]*/, '').trim())
    .find((l) => l && l !== fixed);
  return line ? cleanText(line, 100).split('\n')[0] : '';
}

function readSmall(file, max, what) {
  const st = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!st || !st.isFile() || st.size > max) throw new Stop(1, `包みの形が違います(${what})`);
  return fs.readFileSync(file);
}

// 包みの files/ の下の全部の道。リンクやほかの種類の物があれば止まる
function walk(dir, prefix = '', out = [], max = LIMITS.files) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.isDirectory()) walk(path.join(dir, e.name), rel, out, max);
    else if (e.isFile()) out.push(rel);
    else throw new Stop(1, '包みの形が違います(リンク)');
    if (out.length > max) throw new Stop(1, '包みの形が違います(多すぎる)');
  }
  return out;
}

const badPath = (p) => typeof p !== 'string' || !p || p.length > 200 || p.includes('\\') || p.startsWith('/') || /^[A-Za-z]:/.test(p)
  || /[\u0000-\u001f]/.test(p) || p.split('/').some((s) => s === '' || s === '.' || s === '..');

export function readBundle(dir, max = LIMITS.files) {
  if (!dir || !fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new Stop(1, '包みがありません');
  const an = readSmall(path.join(dir, '案.md'), MEMO_MAX, '案').toString('utf8');
  const mo = readSmall(path.join(dir, '申し出.md'), MEMO_MAX, '申し出').toString('utf8');
  let list;
  try { list = JSON.parse(readSmall(path.join(dir, '一覧.json'), MEMO_MAX, '一覧').toString('utf8')); } catch (e) {
    if (e instanceof Stop) throw e;
    throw new Stop(1, '包みの形が違います(一覧)');
  }
  if (!Array.isArray(list) || list.length > max) throw new Stop(1, '包みの形が違います(一覧)');
  for (const c of list) if (!c || badPath(c.path) || !KINDS.includes(c.kind)) throw new Stop(1, '包みの道の形が違います');
  if (new Set(list.map((c) => c.path)).size !== list.length) throw new Stop(1, '包みの道が重なっています');
  const filesDir = path.join(dir, 'files');
  const st = fs.lstatSync(filesDir, { throwIfNoEntry: false });
  if (st && !st.isDirectory()) throw new Stop(1, '包みの形が違います(files)');
  const inside = st ? walk(filesDir, '', [], max) : [];
  const want = list.filter((c) => c.kind !== 'deleted').map((c) => c.path);
  if (inside.length !== want.length || inside.some((p) => !want.includes(p))) throw new Stop(1, '包みの中身と一覧が合いません');
  const files = want.map((p) => ({ path: p, data: readSmall(path.join(filesDir, p), FILE_MAX, 'ファイル') }));
  return { an, mo, list, files };
}

// base の指紋の中の、その道の中身。無ければ null
export function gitShow(base, p, cwd = ROOT) {
  try { return execFileSync('git', ['show', `${base}:${p}`], { cwd, maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; }
}

// 足した行と消した行の数(git に数えさせる)
export function gitCount(before, after, cwd = ROOT) {
  const put = (b) => execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd, input: b, encoding: 'utf8' }).trim();
  const out = execFileSync('git', ['diff', '--numstat', put(before), put(after)], { cwd, encoding: 'utf8' }).trim();
  if (!out) return { added: 0, removed: 0 };
  const [a, r] = out.split('\t');
  // 「-」は git が字として数えられなかった印。0 行にせず、上限より多いことにする(閉じる側)
  return { added: a === '-' ? Number.MAX_SAFE_INTEGER : Number(a), removed: r === '-' ? 0 : Number(r) };
}

const ledger = (turns, cost) => `帳面: AI とのやりとり ${/^\d{1,3}$/.test(turns) ? turns : '?'} 回・見込みの値段 ${/^\d{1,3}(\.\d{1,4})?$/.test(cost) ? cost : '?'} ドル`;

// 本体。戻り { did: 'pull' | 'refused' | 'nothing' | 'already', pr? }。止める時は Stop を投げる(その時は何も書いていない)
export async function deliver({ gh, event, bundle, base, runId, refused, turns = '', cost = '', secrets = [], readBase, countLines, checkSite, stage = 'stage1' }) {
  const all = stage === 'all';
  const issue = event?.issue?.number;
  if (!Number.isInteger(issue) || issue <= 0) throw new Stop(1, '頼みの欄がありません');
  if (!SHA.test(base || '')) throw new Stop(1, 'main の指紋の形が違います');
  if (!/^\d{1,20}$/.test(String(runId || ''))) throw new Stop(1, '実行の番号の形が違います');
  if (refused !== 'true' && refused !== 'false') throw new Stop(1, '断ったかどうかが分かりません');
  const branch = `claude/issue-${issue}-${runId}`;
  // やり直しで申し出が 2 つにならないように、同じ枝があるかを先に見る(18-12 の 4)。申し出まで出来ていれば何もしない
  const pushed = await gh.hasBranch(branch);
  if (pushed) {
    const done = await gh.pullOfBranch(branch);
    if (done) return { did: 'already', pr: done };
  }

  const b = readBundle(bundle, all ? LIMITS_ALL.files : LIMITS.files);
  const texts = [b.an, b.mo, JSON.stringify(b.list), ...b.files.map((f) => f.data.toString('utf8')), ...b.files.map((f) => f.data.toString('latin1'))];
  if (texts.some((t) => hasKey(t, secrets))) throw new Stop(4, '鍵の形があります');

  // 断り(印とファイルの変更が両方ある時も、断り)
  if (refused === 'true' || b.an.includes(REFUSE_MARK)) {
    // 理由があれば、決まった字の下に足す(決まった字そのものは変えない。設計書 18-20)
    const reason = refusalReason(b.an);
    await gh.comment(issue, reason ? `${REFUSE_TEXT}\n理由(AI の説明): ${reason}` : REFUSE_TEXT);
    await gh.comment(issue, ledger(turns, cost));
    return { did: 'refused', reason };
  }
  // 段 1 は直すだけ。全部の時は足すのも出せる(消すは作る係の道具に無いので、どちらでも断る)
  if (b.list.some((c) => c.kind === 'deleted' || (c.kind === 'added' && !all))) throw new Stop(1, '足した・消したファイルがあります(直すだけ)', [], true);
  const plan = cleanText(b.an, 2800);
  if (!b.list.length) {
    if (plan) await gh.comment(issue, plan);
    await gh.comment(issue, ledger(turns, cost));
    return { did: 'nothing' };
  }

  // main の見張り。比べる相手は、作る係が取り出した指紋の中身
  const change = b.files.map((f) => {
    const kind = kindOf(f.path);
    const before = kind || all ? readBase(f.path) : null;
    if (kind && before === null && !all) throw new Stop(1, '前に無かったファイルがあります', [], true);
    const status = before === null ? 'A' : 'M';
    const n = (kind && kind !== 'png') || (all && !kind) ? countLines(before || Buffer.alloc(0), f.data) : { added: 0, removed: 0 };
    return { path: f.path, status, added: n.added, removed: n.removed, before: kind === 'png' ? before : before?.toString('utf8'), after: kind === 'png' ? f.data : f.data.toString('utf8') };
  });
  const watch = checkChange({ files: change }, { checkSite, mode: all ? 'all' : 'stage1' });
  if (!watch.ok) throw new Stop(1, '見張りで落ちました', watch.reasons, true);

  const title = `大きい直し: 頼み ${issue}`;
  // 前の回が枝まで作って、申し出で失敗した時は、申し出だけを出す
  if (!pushed) {
    if (plan) await gh.comment(issue, plan);
    const tree = [];
    for (const f of b.files) tree.push({ path: f.path, sha: await gh.createBlob(f.data) });
    // commit は作る係が取り出した指紋の上に作る(main が進んでいても、ほかの直しは消えない)
    const commit = await gh.createCommit({ message: title, tree: await gh.createTree(await gh.treeOf(base), tree, all), parent: base });
    await gh.createBranch(branch, commit);
  }
  const body = `頼みの欄 ${issue} 番の直しです(AI が作りました)。\n\n${cleanText(b.mo, 1800)}`;
  const pull = await gh.createPull({ title, head: branch, body });
  // 申し出はもう出来ている。帳面の 1 行が書けなくても、失敗にしない(失敗にすると、画面が出来た試しを見失う)
  let noLedger = false;
  try { await gh.comment(issue, ledger(turns, cost)); } catch { noLedger = true; }
  return { did: 'pull', pr: pull.number, noLedger };
}

// 終わりの数: 0 うまくいった / 1 止めた・失敗 / 4 鍵の形があった
export async function run(args, { log = (s) => console.log(s), output = setOutput } = {}) {
  try {
    const r = await deliver(args);
    if (r.pr) output('pr', String(r.pr));
    if (r.did === 'refused') output('refused', 'true'); // 印だけの断りも、門が「作り手に」と書く
    // 断りの理由は、既にある出力 redo(門の --理由)で渡す。断りの時の門は、段の行の下に理由を書く
    if (r.did === 'refused' && r.reason) output('redo', r.reason);
    log('出す係: ' + r.did + (r.pr ? ` ${r.pr}` : '') + (r.noLedger ? '(帳面の 1 行は書けませんでした: ' + ledger(args.turns, args.cost) + ')' : ''));
    return 0;
  } catch (e) {
    if (e instanceof Stop) {
      log('出す係は止めました: ' + e.why);
      const lines = cleanReasons(e.reasons);
      for (const x of lines) log(x);
      if (e.redo) output('redo', (lines.length ? lines.map((x) => x.replace(/^- /, '')).join(' / ') : e.why).slice(0, 190));
      return e.code;
    }
    log('出す係が止まりました: ' + (e && e.name === 'GhError' ? String(e.message).slice(0, 120) : '決まった形の外のエラー'));
    return 1;
  }
}

async function main() {
  const cfg = loadConfig();
  if (!ready(cfg)) { console.log('機械の準備がまだです'); return 0; }
  const env = process.env;
  const gh = makeGh({ token: env.KOBO_TOKEN, repo: env.GITHUB_REPOSITORY });
  const base = env.KOBO_BASE || '';
  ensureCommit(base);
  const checkSite = await siteChecker(cfg);
  return run({
    gh, event: readEvent(), bundle: env.KOBO_BUNDLE, base, runId: env.GITHUB_RUN_ID, refused: env.KOBO_REFUSED,
    turns: env.KOBO_TURNS, cost: env.KOBO_COST, secrets: [env.KOBO_TOKEN],
    readBase: (p) => gitShow(base, p), countLines: (a, b) => gitCount(a, b), checkSite, stage: cfg.stage,
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((c) => { process.exitCode = c; }, () => { console.log('出す係を始められませんでした'); process.exitCode = 1; });
}
