// main の見張り(見張り.mjs)を、申し出の指紋(head_sha)に固定して当てる(設計書 15-5 の 1・4・7)
// 手元に無い指紋は、鍵なしで origin から取る(公開の置き場の前提。非公開なら取れない【本物の試しで見る】)
// 使い方(確かめ ② から): node 機械/見張りを当てる.mjs --基 <main の指紋> --先 <申し出の指紋> --作者 <申し出の作り手の名前>
//   作り手の一覧の人なら「作り手の形」、ほかは「段 1 の形」。通れば 0・落ちれば 1(理由を 1 行ずつ)
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { collect, checkChange } from '../見張り.mjs';
import { ROOT, loadConfig, siteChecker } from './共通.mjs';

const SHA = /^[0-9a-f]{40}$/;

export function ensureCommit(sha, cwd = ROOT) {
  if (!SHA.test(sha)) throw new Error('指紋の形');
  try { execFileSync('git', ['cat-file', '-e', `${sha}^{commit}`], { cwd, stdio: 'ignore' }); return; } catch { /* 取る */ }
  execFileSync('git', ['fetch', '--no-tags', '--quiet', 'origin', sha], { cwd, stdio: 'ignore' });
}

export function isAncestor(base, head, cwd = ROOT) {
  try { execFileSync('git', ['merge-base', '--is-ancestor', base, head], { cwd, stdio: 'ignore' }); return true; } catch { return false; }
}

// 戻り { ok, reasons, needOwner, files }(files は collect の結果。配る係が重ねる時に使う)
export async function watchAt({ base, head, mode = 'stage1', cwd = ROOT, cfg = loadConfig(cwd) }) {
  if (!SHA.test(base) || !SHA.test(head)) return { ok: false, reasons: ['指紋の形が違います'], needOwner: false, files: [] };
  ensureCommit(base, cwd); ensureCommit(head, cwd);
  // 見る差(基...先)と、本当に入る差を同じにする: 基(今の main)が、先(申し出)の祖先である事。枝が古い・合流点が 2 つある形は通さない(点検 2026-12-12 M-2)
  if (!isAncestor(base, head, cwd)) return { ok: false, reasons: ['申し出の枝が、今の main から始まっていません(枝を最新にしてから確かめ直します)'], needOwner: false, files: [] };
  const checkSite = await siteChecker(cfg, cwd);
  const change = collect(base, head, cwd);
  const r = checkChange(change, { checkSite, mode });
  return { ...r, files: change.files };
}

// 見張りの形。作り手 = maker / 作るアプリ = 段のとおり / 入れるアプリ(戻す係の申し出を出す)= 段のとおり / ほかは段 1。
// 入れるアプリを段のとおりに見るのは、段「全部」で入れた直しを戻す申し出が、ここで落ちて戻せなくならないように(点検 2026-12-12 の 9-2)。
// ここ(確かめの機械。秘密なし)は枝の名前を受け取らない(機械の定義で枝の名前を使わない決まり。試験 KY-2)。
// 入れる時は、入れる係と配る係が「戻す係の枝か」まで見て決め直す(共通.mjs の authorKind・modeOf)
export const modeFor = (cfg, author) => {
  if (cfg.makers.includes(author)) return 'maker';
  const byApp = !!author && (author === cfg.makeApp || author === cfg.putApp);
  return byApp && cfg.stage === 'all' ? 'all' : 'stage1';
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  const at = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : ''; };
  const author = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})(?:\[bot\])?$/.test(at('--作者')) ? at('--作者') : '';
  watchAt({ base: at('--基'), head: at('--先'), mode: modeFor(loadConfig(), author) }).then((r) => {
    if (r.ok) { console.log(r.needOwner ? '通りました(持ち主が GitHub の画面で中身を見て入れる直しです)' : '通りました'); process.exitCode = 0; return; }
    console.log('落ちました:'); for (const x of r.reasons) console.log('- ' + x);
    process.exitCode = 1;
  }, (e) => { console.log('見張りが止まりました: ' + String(e.message).slice(0, 200)); process.exitCode = 1; });
}
