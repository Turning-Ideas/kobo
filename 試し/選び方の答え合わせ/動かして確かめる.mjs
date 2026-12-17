// 試し/選び方の答え合わせ/動かして確かめる.mjs : HA-2(tests/hajime-any.test.mjs)が外した試験を、本当に動かして答え合わせをする道具。
// HA-2 の選び方(読みこみを字句でたどる)とは別のやり方: 外した試験を 1 本ずつ、HA-2 と同じ渡し方(--import を引数で)で動かし、
// 試験のプロセスが public/shared/hajime.mjs を読んだかを、Node の読みこみの見張りで見る。読んだ試験があれば、選び方の見落とし。
// 重い(外した試験を全部回す。10〜20 分)ので、ふつうの試験(確かめる.mjs)は動かさない。HA-2 の選び方や EXCLUDED を大きく変えた時に動かす。
//   node 試し/選び方の答え合わせ/動かして確かめる.mjs
// 書くのは 出力/_tmp/選び方の答え合わせ/ だけ。外へ通信しない(試験が立てる 127.0.0.1 のほか)。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const OUT = path.join(ROOT, '出力', '_tmp', '選び方の答え合わせ');
const src = fs.readFileSync(path.join(ROOT, 'tests', 'hajime-any.test.mjs'), 'utf8');
const at = src.indexOf('const EXCLUDED = [');
const ex = [...src.slice(at, src.indexOf('];', at)).matchAll(/'([^']+\.test\.mjs)'/g)].map((m) => m[1]);
if (ex.length < 10) throw new Error(`EXCLUDED が読めません(${ex.length} 本)`);
fs.mkdirSync(OUT, { recursive: true });
const LOG = path.join(OUT, '読んだ記録.txt');
fs.writeFileSync(LOG, '');
const REG = pathToFileURL(path.join(HERE, '見張りを入れる.mjs')).href;
// 見張りが効く事を、先に、本当に hajime を読む試験で確かめる
const probe = ['hajime.test.mjs', ...ex];
for (const t of probe) {
  const t0 = Date.now();
  const env = { ...process.env, HA_RT_LOG: LOG, HA_RT_TEST: t };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_OPTIONS;
  const r = spawnSync(process.execPath, ['--import', REG, '--test', path.join('tests', t)], { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  console.log(`${t}\t終わりの番号 ${r.status}\t${Math.round((Date.now() - t0) / 1000)} 秒`);
}
const hits = new Set(fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t')[0]));
if (!hits.has('hajime.test.mjs')) { console.log('止めました: 見張りが効いていません(hajime.test.mjs が読んだ記録が無い)'); process.exit(2); }
const bad = ex.filter((t) => hits.has(t));
console.log(`外した ${ex.length} 本のうち、試験のプロセスが hajime.mjs を読んだ試験: ${bad.length ? bad.join(', ') : 'なし'}`);
process.exit(bad.length ? 1 : 0);
