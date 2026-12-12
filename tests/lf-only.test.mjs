// 字のファイルは LF だけ(bat だけ CRLF)。作業の場所(取り出したあと・AI が書いたあと)で CRLF が混ざると、
// 決まりの字を比べる試験・指紋の試験が、直しと関係なく落ちる(ミスの記録 N-CRLF・B-41)。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIRS = ['public', 'tests', '機械', '置き場の型', 'lib'];
const TEXT = /\.(mjs|js|json|md|css|html|txt|yml|yaml|tmpl)$/i;
const SKIP = new Set(['node_modules', '.git', '出力']);

function walk(dir, out) {
  let list;
  try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of list) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.isFile() && TEXT.test(e.name)) out.push(p);
  }
  return out;
}

test('LF-1 工房の字のファイルに CRLF が無い(bat を除く)', () => {
  const files = DIRS.flatMap((d) => walk(path.join(ROOT, d), []));
  assert.ok(files.length > 100, `見たファイルが少なすぎる: ${files.length}`);
  const bad = files.filter((f) => fs.readFileSync(f).includes('\r\n')).map((f) => path.relative(ROOT, f));
  assert.deepEqual(bad, [], 'CRLF のファイル');
});
