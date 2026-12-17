// 前の版に戻す.mjs : 工房を、版を残すで残した版に戻す(設計書(工房の改善を集める AI) B2)
// 使い方:
//   node 前の版に戻す.mjs                      … 残した版の一覧を出す
//   node 前の版に戻す.mjs <名札>               … 戻すと何が変わるかを出すだけ(何も書かない)
//   node 前の版に戻す.mjs <名札> --本当に      … 戻す(新しい commit になる。作り直した commit は消えない)
//   付け足し: --形の版が違っても(保存の形の版が違っても戻す。持ち主が言った時だけ)
//   2026-12-16 の決め(新しい項目を使ったサイトだけ版 3 で書く)より前の版に戻すと、版 3 のサイトが開けなくなる
// 守る事: 消さない(前の版に無いファイルは いらないファイル/ へ移す)・checkout/restore/reset を使わない・出力/ に触らない・
//   戻さないファイル(版の一覧・この道具・ミスの記録・README・設計書・手順)は戻さない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listBans, revertPlan, revertDo, LIST_NAME, findRoot } from './版の道具.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// git の置き場の一番上と工房の道は、決め打ちせずに求める(設計書 改善を集めるAI 第 3 稿の直し)
let ROOT, KOBO;
try { ({ root: ROOT, kobo: KOBO } = findRoot(HERE)); } catch (e) { console.log('止めました: ' + e.message); process.exit(1); }
const args = process.argv.slice(2);
const ban = args.find((a) => !a.startsWith('--'));

if (!ban) {
  const bans = listBans(ROOT);
  console.log(bans.length ? '残した版(古い順):\n' + bans.map((b) => '  ' + b).join('\n') : '残した版はまだありません。');
  try { console.log('\n' + fs.readFileSync(path.join(HERE, LIST_NAME), 'utf8').split('\n').filter((l) => l.startsWith('| kobo-ban-')).slice(-10).join('\n')); } catch { /* 一覧なし */ }
  process.exit(0);
}
if (!args.includes('--本当に')) {
  const p = revertPlan({ root: ROOT, kobo: KOBO, ban });
  if (!p.ok) { console.log(p.reason === 'empty' ? '止めました: その版には、戻す物(public/ の中)がありません: ' + ban : 'その名札の版はありません: ' + ban); process.exit(1); }
  console.log(`版 ${ban} に戻すと(まだ何も書いていません):\n  書きかえる ${p.write.length} 個\n  いらないファイル/ へ移す ${p.move.length} 個\n  形の版: 今 ${p.sigCur} / その版 ${p.sigOld}${p.sameSig ? '(同じ)' : '(違う!戻すと、新しい版で保存した作業が開けない事があります。開ける版が 3 → 2 になる時は、版 3 のサイト=図形・形・入れた字・サイト全体の字を使ったサイトが開けなくなります)'}`);
  for (const w of p.write.slice(0, 30)) console.log('  書く ' + w.rel);
  for (const m of p.move.slice(0, 30)) console.log('  移す ' + m);
  console.log(`戻す時: node 前の版に戻す.mjs ${ban} --本当に`);
  process.exit(0);
}
const r = revertDo({ root: ROOT, kobo: KOBO, ban, allowSig: args.includes('--形の版が違っても') });
if (!r.ok) {
  if (r.reason === 'dirty') console.log('止めました: 工房に commit していない変更があります。先に commit してください。\n' + r.files.slice(0, 20).map((f) => '  ' + f).join('\n'));
  else if (r.reason === 'sig') console.log(`止めました: 保存の形の版が違います(今 ${r.sigCur} / その版 ${r.sigOld})。戻すと、新しい版で保存した作業が開けない事があります(開ける版が 3 → 2 になる時は、版 3 のサイトが開けなくなります)。持ち主に聞いてください。`);
  else if (r.reason === 'empty') console.log('止めました: その版には、戻す物(public/ の中)がありません: ' + ban);
  else console.log('止めました: その名札の版はありません: ' + ban);
  process.exit(1);
}
console.log(`版 ${ban} に戻しました(書いた ${r.wrote}・移した ${r.moved.length})。新しい commit になりました。\n次: node ネット用に作る.mjs --出どころ <URL> で ZIP を作り、版の一覧の指紋と比べてから、持ち主が置き場に上げる(または Cloudflare の Rollback)。`);
