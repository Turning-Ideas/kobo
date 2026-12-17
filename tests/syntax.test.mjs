// 文法の確かめ: public/・lib/・直下の .js と .mjs を全部、node の --check に通す(本物のブラウザで開く前の、いちばん安い網)。
// 作った理由: N13b で start.js に同じ名前の宣言が 2 つ入り(let panel と const panel)、はじめの画面が開かなくなったのに、
//   試験が中身を読み込まない形だった。さらに .js を「ファイルの名前」で --check すると、拡張子だけでは CommonJS として読まれ、
//   モジュールの誤りを見逃す。だから、中身を標準入力で渡し、--input-type=module で読ませる。
// どれがモジュールか: HTML が <script type="module"> で読む物(app.js・kakunin.js)と、そこから import される物は、モジュール。
//   モジュールでない(ふつうの script として配る)のは、次の道の物だけ(import も export も無い事は SYN-1 で見る):
//     public/canvas-agent.js(白い窓の中に入れて、script として読む)・public/kits/*.js・public/shared/motion.js(書き出す HTML に script として入る)
//   上の物は、ふつうの --check(--input-type 無し)で通す。.mjs は、いつもモジュール。
// 実行: node --test tests/syntax.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, relative, sep } from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SKIP_DIR = new Set(['node_modules', '出力', 'いらないファイル', '.git']);
// 字(public/fonts/)は JS でないので、のぞかない(字のファイルが多く、1 つずつ見ると遅い。設計書_字の束 7-2 の 2)
const SKIP_PATH = new Set([join(ROOT, 'public', 'fonts')]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (!SKIP_DIR.has(name) && !SKIP_PATH.has(p)) walk(p, out); continue; }
    if (/\.(js|mjs)$/.test(name)) out.push(p);
  }
  return out;
}

const files = [];
for (const d of ['public', 'lib']) walk(join(ROOT, d), files);
for (const n of readdirSync(ROOT)) if (n.endsWith('.mjs') && statSync(join(ROOT, n)).isFile()) files.push(join(ROOT, n));

const rel = (p) => relative(ROOT, p).split(sep).join('/');
const isPlainScript = (r) => r === 'public/canvas-agent.js' || r === 'public/shared/motion.js' || /^public\/kits\/[^/]+\.js$/.test(r);

function check(p, asModule) {
  const args = asModule ? ['--input-type=module', '--check'] : ['--check'];
  return spawnSync(process.execPath, args, { input: readFileSync(p), encoding: 'utf8' });
}

test('SYN-0 見る物が十分にある(道を間違えて 0 件にならない)', () => {
  assert.ok(files.length >= 40, `見つかった ${files.length} 件`);
  assert.ok(files.some((f) => rel(f) === 'public/v4/start.js'));
  assert.ok(files.some((f) => rel(f) === 'public/shared/motion.js'));
});

test('SYN-1 ふつうの script として配る物は、import も export も持たない(持つなら、モジュールとして見る側に入れる)', () => {
  for (const f of files.filter((x) => isPlainScript(rel(x)))) {
    assert.ok(!/^\s*(import|export)\s/m.test(readFileSync(f, 'utf8')), rel(f));
  }
});

for (const f of files) {
  const r = rel(f);
  const asModule = !isPlainScript(r);
  test(`SYN ${r}(${asModule ? 'モジュール' : 'ふつうの script'})`, () => {
    const c = check(f, asModule);
    assert.equal(c.status, 0, `${r}: ${String(c.stderr).split('\n').slice(0, 6).join(' / ')}`);
  });
}

test('SYN-9 見張り役: 同じ名前の宣言が 2 つある形を、本当に落とす(この試験が空振りでない事)', () => {
  const bad = 'export function f() { let panel = null; const panel = 1; return panel; }\n';
  const c = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: bad, encoding: 'utf8' });
  assert.notEqual(c.status, 0);
  assert.match(String(c.stderr), /already been declared/);
});
