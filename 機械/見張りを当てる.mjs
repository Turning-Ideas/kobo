// main の見張り(見張り.mjs)を、申し出の指紋(head_sha)に固定して当てる(設計書 15-5 の 1・4・7)
// 手元に無い指紋は、鍵なしで origin から取る(公開の置き場の前提。非公開なら取れない【本物の試しで見る】)
// 使い方(確かめ ② から): node 機械/見張りを当てる.mjs --基 <main の指紋> --先 <申し出の指紋> --作者 <申し出の作り手の名前>
//   作り手の一覧の人なら「作り手の形」、ほかは「段 1 の形」。通れば 0・落ちれば 1(理由を 1 行ずつ)
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { collect, checkChange } from '../見張り.mjs';
import { ROOT, loadConfig } from './共通.mjs';

const SHA = /^[0-9a-f]{40}$/;

export function ensureCommit(sha, cwd = ROOT) {
  if (!SHA.test(sha)) throw new Error('指紋の形');
  try { execFileSync('git', ['cat-file', '-e', `${sha}^{commit}`], { cwd, stdio: 'ignore' }); return; } catch { /* 取る */ }
  execFileSync('git', ['fetch', '--no-tags', '--quiet', 'origin', sha], { cwd, stdio: 'ignore' });
}

// 戻り { ok, reasons, needOwner, files }(files は collect の結果。配る係が重ねる時に使う)
export async function watchAt({ base, head, mode = 'stage1', cwd = ROOT }) {
  if (!SHA.test(base) || !SHA.test(head)) return { ok: false, reasons: ['指紋の形が違います'], needOwner: false, files: [] };
  ensureCommit(base, cwd); ensureCommit(head, cwd);
  const { checkSite } = await import(pathToFileURL(path.join(cwd, 'public', 'shared', 'model.mjs')).href);
  const change = collect(base, head, cwd);
  const r = checkChange(change, { checkSite, mode });
  return { ...r, files: change.files };
}

export const modeFor = (cfg, author) => (cfg.makers.includes(author) ? 'maker' : author && author === cfg.makeApp && cfg.stage === 'all' ? 'all' : 'stage1');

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
