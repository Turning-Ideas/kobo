// 確かめる.mjs : この道具の自動の確かめを、1 つの命令で回す(設計書 U22-5)。
// 使い方: node 確かめる.mjs            … tests/*.test.mjs を 1 ファイルずつ node --test で動かす(Node だけ。ブラウザなし)
//         node 確かめる.mjs --画面も    … さらに tests/*-browser.mjs(本物の Chrome・Edge。頭なし)も順に動かす。ブラウザが無ければ飛ばす
// 終わりの番号: 全部通れば 0・落ちが 1 つでもあれば 1。最後の行は「通った N / 全部 N」。
// 子プロセスは process.execPath(今の node)を、引数の並びで動かすだけ。シェルの文字列は組み立てない。何も消さない・外へ通信しない。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
// 試験用: 環境変数 KAKUNIN_TESTS_DIR で、見る置き場を変えられる(確かめる.mjs 自身の試験が、にせの置き場で動かすため)
// ただし、この道具の 出力/_tmp/ の下だけ(区切り 3 の安全点検 4。ほかの場所の試験は動かさない)
function testsDir() {
  const v = process.env.KAKUNIN_TESTS_DIR;
  if (!v) return path.join(ROOT, 'tests');
  const allowed = path.join(ROOT, '出力', '_tmp');
  const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
  const dir = real(path.resolve(v));
  const rel = path.relative(real(allowed), dir);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    console.error('KAKUNIN_TESTS_DIR の場所は使えません。この道具の 出力/_tmp/ の下のフォルダだけ指せます。動かしません。');
    process.exit(2);
  }
  return dir;
}
const TESTS = testsDir();
const WITH_BROWSER = process.argv.includes('--画面も');
const BROWSER_EXE = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', // クラウド(Linux)
  '/opt/pw-browsers/chromium',
];

const names = fs.readdirSync(TESTS).sort();
const unit = names.filter((f) => f.endsWith('.test.mjs'));
const browser = names.filter((f) => f.endsWith('-browser.mjs'));

// 子の node --test が「親の試験の中」と思って要約を出さなくならないよう、親の試験の印(NODE_TEST_CONTEXT)は渡さない
const CHILD_ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'NODE_TEST_CONTEXT'));

function run(args, timeoutMs) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, args, { cwd: ROOT, env: CHILD_ENV, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: timeoutMs, windowsHide: true });
  return { status: r.status, signal: r.signal, error: r.error, out: `${r.stdout || ''}\n${r.stderr || ''}`, sec: (Date.now() - t0) / 1000 };
}
// node --test の終わりの数(ℹ pass N / ℹ fail N)と、落ちた名前
function parseTest(out) {
  const num = (k) => { const m = new RegExp(`^ℹ ${k} (\\d+)`, 'm').exec(out); return m ? Number(m[1]) : 0; };
  const failed = [...new Set([...out.matchAll(/^\s*✖ (.+?)(?: \(\d[\d.]*ms\))?$/gm)].map((m) => m[1]).filter((x) => x !== 'failing tests:'))];
  return { pass: num('pass'), fail: num('fail'), failed };
}

const rows = [];
let total = 0, passed = 0, bad = 0;
console.log(`ノーコードサイト工房の確かめ(${new Date().toLocaleString('ja-JP')})\n`);

for (const f of unit) {
  const r = run(['--test', '--test-reporter=spec', path.join(TESTS, f)], 10 * 60 * 1000);
  const p = parseTest(r.out);
  let state = r.status === 0 && p.fail === 0 && p.pass > 0 ? '○' : '×';
  if (state === '×' && p.fail === 0) p.failed.push(r.error ? `動かせなかった: ${r.error.message}` : `終わりの番号 ${r.status}${r.signal ? ' ' + r.signal : ''}(試験が 1 つも通っていない・途中で止まった)`);
  const n = p.pass + p.fail;
  total += Math.max(n, state === '×' && n === 0 ? 1 : n); passed += p.pass;
  if (state === '×') bad++;
  rows.push({ f, state, pass: p.pass, n: Math.max(n, state === '×' && n === 0 ? 1 : n), sec: r.sec, failed: p.failed });
}

let browserNote = '';
if (WITH_BROWSER) {
  if (!BROWSER_EXE.some((x) => fs.existsSync(x))) {
    browserNote = '画面の確かめは飛ばしました(Chrome も Edge も見つかりません)';
  } else {
    for (const f of browser) {
      const r = run([path.join(TESTS, f)], 15 * 60 * 1000);
      const ok = r.status === 0;
      total += 1; if (ok) passed += 1; else bad++;
      const tail = r.out.split('\n').filter((l) => /^\s*(×|落ち)/.test(l)).slice(0, 8).map((l) => l.trim());
      rows.push({ f, state: ok ? '○' : '×', pass: ok ? 1 : 0, n: 1, sec: r.sec, failed: ok ? [] : (tail.length ? tail : [`終わりの番号 ${r.status}`]) });
    }
  }
} else if (browser.length) {
  browserNote = `画面の確かめ ${browser.length} 本(tests/*-browser.mjs)は動かしていません。動かすには node 確かめる.mjs --画面も`;
}

const w = Math.max(...rows.map((r) => [...r.f].length), 10);
const pad = (s, n) => s + ' '.repeat(Math.max(0, n - [...s].length));
console.log(`${pad('ファイル', w)} | 結果 | 通った/全部 | 秒`);
console.log(`${'-'.repeat(w)}-+------+-------------+------`);
for (const r of rows) console.log(`${pad(r.f, w)} |  ${r.state}   | ${String(r.pass).padStart(4)} /${String(r.n).padStart(4)}  | ${r.sec.toFixed(1)}`);
const fails = rows.filter((r) => r.state === '×');
if (fails.length) {
  console.log('\n落ちた物:');
  for (const r of fails) { console.log(`  ${r.f}`); for (const x of r.failed.slice(0, 8)) console.log(`    - ${x}`); }
}
if (browserNote) console.log('\n' + browserNote);
console.log(`\n通った ${passed} / 全部 ${total}${bad ? `(落ちたファイル ${bad})` : ''}`);
process.exit(bad ? 1 : 0);
