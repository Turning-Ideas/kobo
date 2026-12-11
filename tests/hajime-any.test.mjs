// 初めの見た目 hajime.mjs の値は、AI の大きい直しで変わる。どの値でも全部の試験が通る事を、ここで確かめる(ミスの記録 B-9)。
// 本物の頼みで「本文の字を 16 → 18」にしたら、今の値を覚えていた試験が 16 個落ち、直しが 1 つも通らなかった。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const HOOK = pathToFileURL(path.join(HERE, '_別の初めの見た目.mjs')).href;
// 中で node --test を動かすので、外の試験の印は渡さない
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;

test('HA-1 差しかえが効いている(別の値が読める)', () => {
  const out = execFileSync(process.execPath, ['--import', HOOK, '--input-type=module', '-e',
    `import v from ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public', 'shared', 'hajime.mjs')).href)}; console.log(v.本文の字の大きさ);`], { env, encoding: 'utf8' });
  assert.equal(out.trim(), '19');
});

test('HA-2 初めの見た目を 11 個とも変えても、見た目と書き出しの試験が全部通る', () => {
  const files = fs.readdirSync(HERE)
    .filter((f) => f.endsWith('.test.mjs') && f !== 'hajime-any.test.mjs')
    .filter((f) => /render|export|hajime/i.test(fs.readFileSync(path.join(HERE, f), 'utf8')))
    .map((f) => path.join('tests', f));
  assert.ok(files.length >= 4, files.join());
  const r = spawnSync(process.execPath, ['--import', HOOK, '--test', '--test-reporter=tap', ...files], { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const failed = r.stdout.split('\n').filter((l) => /^\s*not ok /.test(l)).slice(0, 20);
  assert.equal(r.status, 0, failed.join('\n') || r.stderr.slice(-2000));
});
