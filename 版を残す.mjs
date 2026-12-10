// 版を残す.mjs : AI が工房を作り直す前に、その時の工房を「版」として残す(設計書(工房の改善を集める AI) B1)
// 使い方: node 版を残す.mjs --何を "<これから何を変えるか>"
//   - 工房のフォルダに commit していない変更があれば止める(先に commit してから)
//   - git の名札(タグ kobo-ban-YYYYMMDD-HHMM)をつけ、版の一覧.md に 1 行足して、その 1 行だけ commit する
//   - 名札を GitHub に上げるのは、ふだんの流れ(git push origin <名札>)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { leaveBan, findRoot } from './版の道具.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// git の置き場の一番上と工房の道は、決め打ちせずに求める(設計書 改善を集めるAI 第 3 稿の直し)
let ROOT, KOBO;
try { ({ root: ROOT, kobo: KOBO } = findRoot(HERE)); } catch (e) { console.log('止めました: ' + e.message); process.exit(1); }

const i = process.argv.indexOf('--何を');
const what = i >= 0 ? process.argv[i + 1] : '';
const r = leaveBan({ root: ROOT, kobo: KOBO, what });
if (!r.ok) {
  if (r.reason === 'noWhat') console.log('止めました: --何を "<これから何を変えるか>" を書いてください。');
  else if (r.reason === 'dirty') console.log('止めました: 工房に commit していない変更があります。先に commit してください。\n' + r.files.slice(0, 20).map((f) => '  ' + f).join('\n'));
  process.exit(1);
}
console.log(`版を残しました: ${r.name}\n形の版: ${r.sig}\n中身の指紋: ${r.print}\nZIP の指紋(いちばん新しい本番): ${r.zip || 'なし'}\n戻す時: node 前の版に戻す.mjs ${r.name}`);
