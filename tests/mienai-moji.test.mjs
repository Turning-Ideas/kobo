// プログラムのファイルに、本物の見えない字・制御の字が入っていないか(ミスの記録 A-11)
// 道具の書きこみで \u の書き方が本物の見えない字に変わると、正規表現がこわれたり、見た目と中身が違うプログラムになる。
// 見えない字が要る所は、必ず \u の書き方で書く。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXT = /\.(?:m?js|css|html|json)$/;
const SKIP = new Set(['node_modules', '出力', 'fixtures', '保存の見本', '.git']);
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (EXT.test(e.name)) out.push(p);
  }
  return out;
}
export const badChars = (s) => {
  const out = [];
  let line = 1;
  for (const c of s) {
    const cp = c.codePointAt(0);
    if (cp === 10) { line++; continue; }
    const bad = (cp < 32 && cp !== 9 && cp !== 13) || (cp >= 0x7f && cp <= 0x9f) || (cp >= 0x200b && cp <= 0x200f) || (cp >= 0x202a && cp <= 0x202e)
      || (cp >= 0x2060 && cp <= 0x2069) || cp === 0x2028 || cp === 0x2029 || cp === 0xfeff || cp === 0x00ad;
    if (bad) out.push(`${line}行目 U+${cp.toString(16).padStart(4, '0')}`);
  }
  return out;
};

test('MM-1 public・tests・lib・道具の .js/.mjs/.css/.html/.json に、本物の見えない字が無い', () => {
  // 試し/ も見る(字を束にする道具などの台本がある。コード点検 2026-12-17 L3)
  const files = [...walk(path.join(ROOT, 'public')), ...walk(path.join(ROOT, 'tests')), ...walk(path.join(ROOT, 'lib')), ...walk(path.join(ROOT, '試し')),
    ...fs.readdirSync(ROOT).filter((f) => /\.mjs$/.test(f)).map((f) => path.join(ROOT, f))];
  assert.ok(files.length > 100, String(files.length));
  const found = [];
  for (const f of files) {
    const b = badChars(fs.readFileSync(f, 'utf8'));
    if (b.length) found.push(`${path.relative(ROOT, f)}: ${b.slice(0, 3).join(', ')}`);
  }
  assert.deepEqual(found, []);
});

test('MM-2 外すと落ちる: 見えない字を見つける', () => {
  const zw = String.fromCodePoint(0x200b);
  assert.deepEqual(badChars(`a\nb${zw}c`), ['2行目 U+200b']);
  assert.deepEqual(badChars('a\tb\r\nc'), []);
  assert.deepEqual(badChars(String.fromCodePoint(0x2028)), ['1行目 U+2028']);
});
