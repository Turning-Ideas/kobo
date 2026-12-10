// 試験の後片づけ(設計書_使いながら直すAI 15-5 の「新しく分かった事」)。
// 試験は前から safeCleanTmp(TMP, { workDir: ROOT, … }) を呼ぶ。その呼び方のまま、2 つの場所で動くようにする。
//   - 作り手の PC(会社のフォルダの中): 守りの部品 lib/safe_clean_tmp.mjs にそのまま渡す(会社の根は部品が自分で探す)。
//   - 共有の置き場(GitHub の機械の中。いちばん上に 置き場.json がある): 置き場の 出力/_tmp/ の下の 1 つだけを消す。ほかは断る。
// 守りの部品そのものは変えない。置き場では部品のファイルを読みこまない(会社の形を前提にしているため)。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 共有の置き場の中か(置き場へ移す道具が、いちばん上に 置き場.json を置く)
export const IN_REPO = fs.existsSync(path.join(ROOT, '置き場.json'));
// 置き場の型(.github・CLAUDE.md など)の場所: 置き場の中ではいちばん上・作り手の PC では 置き場の型/
export const TEMPLATE_ROOT = IN_REPO ? ROOT : path.join(ROOT, '置き場の型');

const real = IN_REPO ? null : await import('../lib/safe_clean_tmp.mjs');

// 置き場の中の片づけ。根を渡して作る(試験 tests/katazuke.test.mjs が、にせの置き場の根で試す)
export function makeRepoClean(root) {
  return (target, opt = {}) => repoClean(root, target, opt);
}

function repoClean(ROOT, target, opt = {}) {
  const tmpRoot = path.join(ROOT, '出力', '_tmp');
  const abs = path.resolve(target);
  const rel = path.relative(tmpRoot, abs);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`[片づけ] 置き場の 出力/_tmp の下だけ消せます: ${abs}`);
  if (opt.workDir && path.resolve(opt.workDir) !== ROOT) throw new Error('[片づけ] workDir が置き場の根と違います');
  if (!fs.existsSync(abs)) return { removed: 0 };
  // 道の途中(出力・_tmp・その下)のどこかがリンクなら断る。字の上だけでなく、本当の場所でも _tmp の下かを見る(コード点検 中)
  let p = ROOT;
  for (const seg of path.relative(ROOT, abs).split(path.sep)) {
    p = path.join(p, seg);
    if (fs.lstatSync(p).isSymbolicLink()) throw new Error('[片づけ] 道の途中にリンクがあるので消しません: ' + p);
  }
  const realRel = path.relative(fs.realpathSync(tmpRoot), fs.realpathSync(abs));
  if (!realRel || realRel.startsWith('..') || path.isAbsolute(realRel)) throw new Error('[片づけ] 本当の場所が 出力/_tmp の外です');
  if (Number.isInteger(opt.maxEntries)) {
    let n = 0;
    const count = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { n++; if (n > opt.maxEntries) throw new Error('[片づけ] 数が上限より多いので消しません'); if (e.isDirectory()) count(path.join(d, e.name)); } };
    if (fs.lstatSync(abs).isDirectory()) count(abs);
  }
  fs.rmSync(abs, { recursive: true, force: true });
  return { removed: 1 };
}

// 前の呼び方(safeCleanTmp(target, { workDir, maxEntries? }))と同じ形
export function safeCleanTmp(target, opt = {}) {
  if (IN_REPO) return repoClean(ROOT, target, opt);
  return real.safeCleanTmp(target, opt); // 会社の根は、守りの部品が自分で探す
}
