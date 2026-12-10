// tests/net-roster-v4.test.mjs : public/v4/ で読まれる物が、ネット用の名簿(public/net/名簿.json)の「写す」に全部あるかを見張る(ミスの記録 F-自由3)
// 読まれる物 = parts.mjs の部品・public/v4/*.js(.mjs)の `from './x'`・`import('./x')`・`studio.css('x.css')`・`cssOnce(studio, 'x.css')`。
// 足し忘れると、ネット版の作る画面が 404 で開かない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, posix } from 'node:path';

const PUB = fileURLToPath(new URL('../public/', import.meta.url));
const V4 = join(PUB, 'v4');
const rosterJson = JSON.parse(readFileSync(join(PUB, 'net', '名簿.json'), 'utf8'));
const WRITTEN = rosterJson['写す']; // 写す=そのまま載せる物
// 載る物 = 「写す」+「作る」(道具が作って載せる。例 shared/kuchi.mjs)+「あれば」(あれば載せる。例 net/net-panel.js)。外から来た 'v4/parts.mjs' の部品の見張りは「写す」だけを見る
const roster = new Set([...WRITTEN, ...(rosterJson['作る'] || []), ...(rosterJson['あれば'] || [])]);
// 名簿でわざと外している物(public/ からの道 → 理由)。ここに無い欠けは、足し忘れとして落とす(N1)
const ALLOWED_MISSING = new Map([
  ['canvas-agent.js', '窓の JS は単独のファイルでは載せない決まり(設計書_ネット版.md 4 章。窓の中へ埋めて渡す)'],
]);

// コメントを雑に外す(行の頭か空白のあとの // と /* */)。文字列の中の http:// は残す
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '$1');
const PATH_RE = '(\\.{1,2}\\/[A-Za-z0-9._\\/-]+\\.(?:js|mjs|css))';
const Q = '([\'"])';
const RES = [
  new RegExp(`\\bfrom\\s*${Q}${PATH_RE}\\1`, 'g'),                 // import … from './x' / "../x"
  new RegExp(`\\bimport\\s*${Q}${PATH_RE}\\1`, 'g'),               // import './x'(from なし)
  new RegExp(`\\bimport\\s*\\(\\s*${Q}${PATH_RE}\\1`, 'g'),       // import('./x.js')
  new RegExp(`\\bnew\\s+URL\\(\\s*${Q}${PATH_RE}\\1\\s*,\\s*import\\.meta\\.url`, 'g'), // import(new URL('../x', import.meta.url).href)
];
const CSS_RE = new RegExp(`(?:\\.css|cssOnce)\\(\\s*(?:studio\\s*,\\s*)?${Q}([A-Za-z0-9._-]+\\.css)\\1`, 'g');

export function wantedFrom(files) { // files = [[名前, 中身]] → Map(public/ からの道 → 読んだ所)
  const out = new Map();
  const add = (rel, from) => { const p = posix.normalize(posix.join('v4', rel)); if (!out.has(p)) out.set(p, from); };
  for (const [f, raw] of files) {
    const src = stripComments(raw);
    for (const re of RES) for (const m of src.matchAll(re)) add(m[2], f);
    for (const m of src.matchAll(CSS_RE)) add(m[2], f);
  }
  return out;
}
function wanted() {
  const files = readdirSync(V4).filter((n) => /\.(js|mjs)$/.test(n)).map((f) => [f, readFileSync(join(V4, f), 'utf8')]);
  return wantedFrom(files);
}
const missingIn = (w, set) => [...w].filter(([p]) => !set.has(p) && !ALLOWED_MISSING.has(p)).map(([p, f]) => `${p}(${f} が読む)`);

test('F-自由3: v4 で読まれるファイルは、名簿の「写す」に全部ある(../ の道・import だけ・二重引用・動的 import・css も)', () => {
  const missing = missingIn(wanted(), roster);
  assert.deepEqual(missing, [], `名簿に足し忘れ: ${missing.join(', ')}`);
});

test('N1: 読み取りの形 ── ../ の道・from なし・二重引用・動的 import・new URL・css を全部拾う', () => {
  const w = wantedFrom([['x.js', [
    "import { a } from '../shared/a.mjs';", 'import b from "../b.js";', "import './side.js';",
    "const m = await import('./dyn.js');", "const n = await import(new URL('../net/p.js', import.meta.url).href);",
    "studio.css('one.css'); cssOnce(studio, \"two.css\");", "// import './commented.js';", "/* from './block.js' */",
  ].join('\n')]]);
  for (const p of ['shared/a.mjs', 'b.js', 'v4/side.js', 'v4/dyn.js', 'net/p.js', 'v4/one.css', 'v4/two.css']) assert.ok(w.has(p) || w.has(`v4/${p}`) , p);
  assert.ok(w.has('shared/a.mjs') && w.has('b.js') && w.has('net/p.js'));
  assert.ok(!w.has('v4/commented.js') && !w.has('v4/block.js'));
});

test('N1: 壊して落ちる ── 名簿から history.js(../ の道)を外した写しで、足し忘れが出る', () => {
  const w = wanted();
  assert.ok(w.has('history.js'), 'app.js の ../history.js を拾えていない');
  assert.ok(w.has('canvas.js') && w.has('shared/model.mjs'));
  const broken = new Set(roster); broken.delete('history.js');
  assert.ok(missingIn(w, broken).some((s) => s.startsWith('history.js(')));
  const broken2 = new Set(roster); broken2.delete('shared/model.mjs');
  assert.ok(missingIn(w, broken2).some((s) => s.startsWith('shared/model.mjs(')));
});

test('N1: 許しの表は、本当に名簿に無い物だけ(名簿に載せたのに許しが残る、を防ぐ)', () => {
  for (const [p, why] of ALLOWED_MISSING) { assert.ok(!roster.has(p), `${p} は名簿にある。許しの表から外す`); assert.ok(why.length > 5); }
});

test('F-自由3: 部品(parts.mjs)の名前は、名簿の「写す」に全部ある', async () => {
  const { PARTS } = await import(pathToFileURL(join(V4, 'parts.mjs')).href);
  assert.ok(PARTS.length > 10);
  const missing = PARTS.filter((n) => !WRITTEN.includes(`v4/${n}`));
  assert.deepEqual(missing, [], `名簿に足し忘れ: ${missing.join(', ')}`);
});

test('F-自由3: 見張りが空振りでない(今日足した 3 つと、部品の CSS を見つけている)', () => {
  const w = wanted();
  for (const p of ['v4/box-fit.js', 'v4/place-mode.js', 'v4/place-mode.css', 'v4/add-panel.css', 'v4/tree.css']) assert.ok(w.has(p) || roster.has(p), p);
  assert.ok(w.has('v4/place-mode.js') && w.has('v4/place-mode.css'));
});
