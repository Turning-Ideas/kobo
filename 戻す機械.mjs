// 戻す機械(設計書_使いながら直すAI の 11-4 U9・12-1・12-3。決定事項 2026-12-10 / 12)
// 印 kobo:revert の頼みで、GitHub の機械の中の「戻す係」が動かす。AI は使わない(決まった手順だけ)。
//  1. 版の名前の形を見る(kobo-ban-YYYYMMDD-HHMM)。字をそのまま命令に入れない。
//  2. 版の印の一覧(今の枝に入っている物)と照らす。無ければ断る。
//  3. その版の印が付いた変更(1 つ目の親との差)が、全部「段 1 で変えてよい所」(見張り.mjs の kindOf)の中かを見る。外なら断る。
//     段「全部」の時(--段 全部)は、持ち主の物(見張り.mjs の ownerOnly)にかからなければ戻す(足した物を消す事も含む。20-7 の 10)。
//  4. 新しい枝で、その版の変更だけを git revert する(あいだの直しは残る。ミスの記録 B-12)。ぶつかったら止めて断る(枝は残さず元に戻す)。
// 申し出(PR)を作る・確かめ・入れるは、機械の決まり(U4)がする。この道具は枝を作るところまで。
// 使い方: node 戻す機械.mjs --版 kobo-ban-20261210-1437   (版の名前は、機械の決まりから環境の値で渡す)
//   終わりの番号: 0=枝を作った / 1=断った(理由を書く) / 2=使い方の誤り
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kindOf, ownerOnly } from './見張り.mjs';

export const VERSION = /^kobo-ban-\d{8}-\d{4}$/;

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}
function tryGit(args, cwd) {
  try { return { ok: true, out: git(args, cwd) }; } catch (e) { return { ok: false, out: String((e && e.stderr) || '') }; }
}

// 戻す計画を立てる(書きかえない)。戻り { ok:true, base, target, files } / { ok:false, reason }
export function planRevert({ version, cwd = process.cwd(), stage = 'stage1' } = {}) {
  if (typeof version !== 'string' || !VERSION.test(version)) return { ok: false, reason: '版の名前の形が違います' };
  const tags = git(['tag', '--list', 'kobo-ban-*', '--merged', 'HEAD'], cwd).split('\n').map((s) => s.trim()).filter((s) => VERSION.test(s)).sort();
  const i = tags.indexOf(version);
  if (i < 0) return { ok: false, reason: 'その版は、今の工房の版の一覧にありません' };
  if (i === 0) return { ok: false, reason: 'いちばん最初の版なので、その前には戻せません' };
  const base = tags[i - 1];
  // 見るのは、その版の印が付いた変更だけ(1 つ目の親との差)。版と版のあいだに人が入れた機械の直しは数えない(ミスの記録 B-12)
  // -z: 道を字のまま受ける(-z が無いと日本語の道は「\346…」の形で来て、持ち主の物かを見落とす。ミスの記録 B-21)
  const files = git(['diff', '-z', '--relative', '--name-only', `refs/tags/${version}^1`, `refs/tags/${version}`, '--', '.'], cwd).split('\0').filter(Boolean);
  if (files.length === 0) return { ok: false, reason: 'その版では何も変わっていません' };
  if (stage === 'all') {
    // 持ち主の物の名前は理由に出さない(数だけ)
    const own = files.filter((p) => ownerOnly(p));
    if (own.length) return { ok: false, reason: `機械と守りの物にかかる版なので、この道具では戻せません(${own.length} 個)` };
    return { ok: true, base, target: version, files };
  }
  const outside = files.filter((p) => kindOf(p) === null);
  if (outside.length) return { ok: false, reason: `段 1 の外の変更を含む版なので、この道具では戻せません(${outside.slice(0, 3).join('、')}${outside.length > 3 ? ' ほか' : ''})` };
  return { ok: true, base, target: version, files };
}

// 新しい枝を作って戻す。戻り { ok:true, branch, base, target } / { ok:false, reason }
export function doRevert({ version, cwd = process.cwd(), n, stage = 'stage1' } = {}) {
  const plan = planRevert({ version, cwd, stage });
  if (!plan.ok) return plan;
  if (git(['status', '--porcelain'], cwd).trim()) return { ok: false, reason: '作業場に書きかけがあります' };
  const start = git(['rev-parse', '--abbrev-ref', 'HEAD'], cwd).trim();
  const branch = Number.isInteger(n) && n > 0 && n < 1e9 ? `kobo-revert/${version}-${n}` : `kobo-revert/${version}`;
  if (tryGit(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], cwd).ok) return { ok: false, reason: 'この版を戻す枝はもうあります' };
  // 枝の名前は、うまくいった後で付ける(ぶつかった時に枝を消さずに済むように。名前の無い所で試す)
  git(['switch', '--detach'], cwd);
  // その版の変更だけを戻す。合わせた変更(親が 2 つ)なら 1 つ目の親の側に戻す
  const merge = tryGit(['rev-parse', '--verify', '--quiet', `refs/tags/${plan.target}^2`], cwd).ok;
  const r = tryGit(['revert', '--no-edit', ...(merge ? ['-m', '1'] : []), `refs/tags/${plan.target}`], cwd);
  if (!r.ok) {
    tryGit(['revert', '--abort'], cwd);
    git(['switch', start], cwd);
    return { ok: false, reason: 'あとの版の直しとぶつかるので、自動では戻せません' };
  }
  git(['switch', '-c', branch], cwd);
  return { ok: true, branch, base: plan.base, target: plan.target };
}

// ---- 命令として動かした時 ----
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  const i = a.indexOf('--版');
  const version = i >= 0 ? a[i + 1] : process.env.KOBO_REVERT_VERSION;
  const stage = a.includes('--段') && a[a.indexOf('--段') + 1] === '全部' ? 'all' : 'stage1';
  if (!version) { console.error('使い方: node 戻す機械.mjs --版 kobo-ban-YYYYMMDD-HHMM'); process.exit(2); }
  let r;
  try { r = doRevert({ version, stage }); } catch { r = { ok: false, reason: '戻す機械が止まりました' }; }
  if (r.ok) { console.log(`戻す枝を作りました: ${r.branch}(版 ${r.target} の変更を取り消す)`); process.exit(0); }
  console.log('断りました: ' + r.reason);
  process.exit(1);
}
