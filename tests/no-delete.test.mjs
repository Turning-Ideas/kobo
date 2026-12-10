// C7: 「削除と通信が無い」を、コードの行で調べる試験。lib/*.mjs(守りの部品の mamori.mjs と、片づけ専用の safe_clean_tmp.mjs は除く)と server.mjs を見る。
// 動かし方: node --test tests/no-delete.test.mjs   読むだけ(何も書かない)。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['mamori.mjs', 'safe_clean_tmp.mjs']);
const libs = fs.readdirSync(path.join(ROOT, 'lib')).filter((f) => f.endsWith('.mjs') && !SKIP.has(f)).map((f) => path.join('lib', f));
const targets = [...libs, 'server.mjs'];

// 行ごとの注釈(// で始まる行)と、/* */ の注釈を除いたコード
const codeOf = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');

const DELETE = /\b(unlink|unlinkSync|rmSync|rmdir|rmdirSync|truncate|truncateSync)\s*\(|(?<![.\w])rm\s*\(|\bfs\.(promises\.)?(rm|unlink|rmdir)\b|Remove-Item|\bdel\s+\/|rimraf/;
const NET = /node:(https|net|tls|dgram|dns|child_process|worker_threads)|\bfetch\s*\(|XMLHttpRequest|WebSocket|\b(execSync|spawnSync|execFile|execFileSync)\s*\(|(?<![.\w])(exec|spawn|fork)\s*\(|require\(\s*['"](child_process|https?|net)['"]\)/;

test('C7: 調べる対象が空でない(lib の中身が増えても広がる)・守りの部品 2 つは対象外', () => {
  assert.ok(libs.length >= 5, libs.join(','));
  for (const need of ['store.mjs', 'export.mjs', 'backup.mjs', 'assets.mjs', 'strip-meta.mjs']) assert.ok(libs.includes(path.join('lib', need)), need);
  assert.ok(!libs.some((f) => SKIP.has(path.basename(f))));
});

for (const rel of targets) {
  test(`C7: ${rel.replace(/\\/g, '/')} のコードに、消す関数も、外への通信・コマンド実行も無い`, () => {
    const t = codeOf(rel);
    assert.ok(t.length > 100);
    assert.ok(!DELETE.test(t), `消す関数: ${(DELETE.exec(t) || [])[0]}`);
    assert.ok(!NET.test(t), `通信・コマンド: ${(NET.exec(t) || [])[0]}`);
    // 受け付けるサーバー(node:http)を使ってよいのは server.mjs だけ
    if (rel !== 'server.mjs') assert.ok(!/node:http\b|from 'http'/.test(t), 'node:http は server.mjs だけ');
    else assert.ok(!/http\.(request|get)\s*\(/.test(t), 'server.mjs は外へ頼まない');
  });
}

test('C7: 見つける力の確かめ(消す・通信の見本を渡すと、見つける)', () => {
  for (const bad of ['fs.rmSync(x)', 'fs.unlinkSync(x)', 'rm(x)', 'await fs.promises.rm(x)', 'Remove-Item x', 'rimraf(x)']) assert.ok(DELETE.test(bad), bad);
  for (const bad of ["import https from 'node:https'", 'fetch(u)', "import { exec } from 'node:child_process'", 'spawn(a)']) assert.ok(NET.test(bad), bad);
  for (const good of ['const form = 1', 'const a = arm(x)', 'safeJoin(a, b)', 'mkdirSync(d)', 'writeFileAtomic(f, d)']) assert.ok(!DELETE.test(good) && !NET.test(good), good);
});
