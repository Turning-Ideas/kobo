// 版を残す・前の版に戻す(版の道具.mjs)の試験。設計書(工房の改善を集める AI) B1・B2・B4・第 2 稿の直し 1・2・3・8・9
// 本物の置き場の git には触らない: 出力/_tmp/ban-<pid>-<時刻>/ に試しの git を毎回新しく作る(終わったら safeCleanTmp で片づける)
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import { contentPrint, banCheck, baseCheck, leaveBan,revertPlan, revertDo, listBans, changedSinceBan, dirtyFiles, isKept, sigNow, readVersion, LIST_NAME } from '../版の道具.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `ban-${process.pid}-${Date.now()}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 2000 }); });

const KOBO = 'kobo';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff, 0x00, 0x10, 0x80, 0x0d, 0x0a, 0x00]);
let n = 0;
function repo() {
  const r = path.join(TMP, `r${++n}`);
  const g = (...a) => execFileSync('git', ['-C', r, '-c', 'core.quotepath=false', ...a], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  const w = (rel, body) => { const f = path.join(r, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
  fs.mkdirSync(r, { recursive: true });
  g('init', '-q');
  g('config', 'user.name', 'test');
  g('config', 'user.email', 'test@example.invalid');
  g('config', 'commit.gpgsign', 'false');
  g('config', 'tag.gpgsign', 'false');
  w('kobo/.gitignore', '出力/\n');
  w('kobo/public/core/save-data.mjs', 'export const SAVE_VERSION = 1;\n');
  w('kobo/public/net/sagyou.mjs', 'export const FORMAT_VERSION = 1;\n');
  w('kobo/public/shared/model.mjs', 'export const FORMAT_VERSION = 2;\nexport const NEWEST_FORMAT_VERSION = 2;\n');
  w('kobo/public/a.js', 'one\n');
  w('kobo/public/絵/写真.png', PNG);
  w('kobo/public/消える.txt', 'old\n');
  w('kobo/README.md', 'readme v1\n');
  w('kobo/出力/ネット用/20261210-0100/nocode-koubou-net_3files_abcd1234.zip', 'zip');
  w('other.txt', 'outside\n');
  g('add', '-A');
  g('commit', '-q', '-m', 'first');
  return { r, g, w, read: (rel) => fs.readFileSync(path.join(r, rel)) };
}

test('B1-1 何をが無い・変更が残っていると止まる', () => {
  const { r, w } = repo();
  assert.equal(leaveBan({ root: r, kobo: KOBO, what: '' }).reason, 'noWhat');
  w('kobo/public/a.js', 'dirty\n');
  const x = leaveBan({ root: r, kobo: KOBO, what: 'x' });
  assert.equal(x.reason, 'dirty');
  assert.deepEqual(x.files, ['kobo/public/a.js']);
});

test('B1-2 名札 1 つと一覧の 1 行・同じ分なら -2・一覧だけ commit・ZIP の指紋', () => {
  const { r, g } = repo();
  const now = Date.UTC(2026, 11, 10, 0, 5);
  const a = leaveBan({ root: r, kobo: KOBO, what: '絵の入れ方を直す前', now });
  const b = leaveBan({ root: r, kobo: KOBO, what: '二つ目', now });
  assert.equal(a.name, 'kobo-ban-20261210-0905');
  assert.equal(b.name, 'kobo-ban-20261210-0905-2');
  assert.deepEqual(listBans(r), [a.name, b.name]);
  assert.equal(a.zip, 'abcd1234');
  assert.equal(a.sig, 'save1-sagyou1-model2-newest2');
  const list = fs.readFileSync(path.join(r, KOBO, LIST_NAME), 'utf8');
  assert.match(list, /\| kobo-ban-20261210-0905 \| 2026-12-10 09:05 \| 残した: 絵の入れ方を直す前 \| save1-sagyou1-model2-newest2 \| [0-9a-f]{8} \| abcd1234 \|/);
  assert.match(a.print, /^[0-9a-f]{8}$/);
  assert.deepEqual(dirtyFiles(r, KOBO), []);
  assert.equal(g('show', '--name-only', '--format=', 'HEAD').trim(), `${KOBO}/${LIST_NAME}`);
});

test('B2-1 見るだけ(revertPlan)は何も書かない・戻さないファイルと 出力/ は出ない', () => {
  const { r, g, w } = repo();
  const ban = leaveBan({ root: r, kobo: KOBO, what: 'x' }).name;
  w('kobo/public/a.js', 'two\n');
  w('kobo/public/新しい.js', 'new\n');
  w('kobo/README.md', 'readme v2\n');
  g('add', '-A'); g('commit', '-q', '-m', 'rebuild');
  const before = g('rev-parse', 'HEAD');
  const p = revertPlan({ root: r, kobo: KOBO, ban });
  assert.deepEqual(p.write.map((x) => x.rel), ['public/a.js']);
  assert.deepEqual(p.move, ['public/新しい.js']);
  assert.equal(g('rev-parse', 'HEAD'), before);
  assert.equal(fs.readFileSync(path.join(r, 'kobo/public/a.js'), 'utf8'), 'two\n');
  assert.equal(revertPlan({ root: r, kobo: KOBO, ban: 'kobo-ban-nai' }).reason, 'noBan');
});

test('B2-2 戻す: バイトまで同じ・画像と日本語の名前・消えた物は戻る・増えた物は いらないファイル へ・出力/ と README は触らない', () => {
  const { r, g, w, read } = repo();
  const ban = leaveBan({ root: r, kobo: KOBO, what: 'x' }).name;
  w('kobo/public/a.js', 'two\n');
  w('kobo/public/絵/写真.png', Buffer.from([1, 2, 3]));
  fs.renameSync(path.join(r, 'kobo/public/消える.txt'), path.join(TMP, `gone-${n}.txt`));
  w('kobo/public/新しい.js', 'new\n');
  w('kobo/README.md', 'readme v2\n');
  g('add', '-A'); g('commit', '-q', '-m', 'rebuild');
  const res = revertDo({ root: r, kobo: KOBO, ban, now: Date.UTC(2026, 11, 10, 1, 0) });
  assert.equal(res.ok, true);
  assert.equal(read('kobo/public/a.js').toString(), 'one\n');
  assert.ok(read('kobo/public/絵/写真.png').equals(PNG));
  assert.equal(read('kobo/public/消える.txt').toString(), 'old\n');
  assert.equal(fs.existsSync(path.join(r, 'kobo/public/新しい.js')), false);
  assert.equal(read('いらないファイル/2026-12-10/kobo/public/新しい.js').toString(), 'new\n');
  assert.match(read('いらないファイル/移した物の一覧.md').toString(), /\| 2026-12-10 \| kobo\/public\/新しい\.js \| いらないファイル\/2026-12-10\/kobo\/public\/新しい\.js \| 版 kobo-ban-/);
  assert.equal(read('kobo/README.md').toString(), 'readme v2\n');
  assert.equal(read('kobo/出力/ネット用/20261210-0100/nocode-koubou-net_3files_abcd1234.zip').toString(), 'zip');
  assert.match(read(`kobo/${LIST_NAME}`).toString(), /戻した: 書いた 3・移した 1/);
  assert.deepEqual(dirtyFiles(r, KOBO), []);
  // 作り直しの commit は消えていない
  assert.match(g('log', '--format=%s'), /rebuild/);
  // 前の版と public/ が同じ
  assert.equal(g('diff', '--name-only', `refs/tags/${ban}`, 'HEAD', '--', 'kobo/public').trim(), '');
  assert.equal(read('other.txt').toString(), 'outside\n');
  // 戻した後の中身の指紋は、版を残した時と同じ(第 2 稿の直し 4)
  const first = read(`kobo/${LIST_NAME}`).toString().split('\n').find((l) => l.startsWith('| kobo-ban-') && l.includes('残した'));
  assert.ok(first.includes(`| ${res.print} |`), first);
});

test('B2-3 変更が残っている時と、形の版が違う時は止まる(--形の版が違っても で通る)', () => {
  const { r, g, w } = repo();
  const ban = leaveBan({ root: r, kobo: KOBO, what: 'x' }).name;
  w('kobo/public/core/save-data.mjs', 'export const SAVE_VERSION = 2;\n');
  assert.equal(revertDo({ root: r, kobo: KOBO, ban }).reason, 'dirty');
  g('add', '-A'); g('commit', '-q', '-m', 'format up');
  const s = revertDo({ root: r, kobo: KOBO, ban });
  assert.equal(s.reason, 'sig');
  assert.equal(s.sigCur, 'save2-sagyou1-model2-newest2');
  assert.equal(revertDo({ root: r, kobo: KOBO, ban, allowSig: true }).ok, true);
  assert.equal(sigNow(r, KOBO), 'save1-sagyou1-model2-newest2');
});

test('B4-1 最後の版より後の public/ の変更を見つける', () => {
  const { r, g, w } = repo();
  assert.deepEqual(changedSinceBan(r, KOBO, null), []);
  const ban = leaveBan({ root: r, kobo: KOBO, what: 'x' }).name;
  assert.deepEqual(changedSinceBan(r, KOBO, ban), []);
  w('kobo/public/a.js', 'two\n');
  assert.deepEqual(changedSinceBan(r, KOBO, ban), ['kobo/public/a.js']);
  g('add', '-A'); g('commit', '-q', '-m', 'c');
  assert.deepEqual(changedSinceBan(r, KOBO, ban), ['kobo/public/a.js']);
});

test('B2-4 戻さないファイルの一覧', () => {
  for (const k of ['版の一覧.md', '版を残す.mjs', '前の版に戻す.mjs', '版の道具.mjs', 'tests/ban.test.mjs', 'ミスの記録.md', 'README.md', '設計書_ネット版.md', 'ネット版を上げる手順.md', '出力/x.zip']) assert.equal(isKept(k), true, k);
  for (const k of ['public/v4/app.js', 'public/net/about.html', 'tests/net-build.test.mjs', 'ネット用に作る.mjs']) assert.equal(isKept(k), false, k);
});

test('B2-5 消すコマンド・力ずくの git を使っていない', () => {
  for (const f of ['版の道具.mjs', '版を残す.mjs', '前の版に戻す.mjs']) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    assert.doesNotMatch(src, /'(checkout|restore|reset|rm|clean)'|rmSync|unlinkSync|rmdirSync|\.rm\(|\.unlink\(/, f);
  }
});

test('B4-2 本番の ZIP の見張り: 版の後の変更・形の版の違いで止まる。版が無い時と --版なしで作る は通る', () => {
  const { r, g, w } = repo();
  assert.equal(banCheck({ root: r, kobo: KOBO }).ok, true);
  const ban = leaveBan({ root: r, kobo: KOBO, what: 'x' }).name;
  assert.equal(banCheck({ root: r, kobo: KOBO }).ok, true);
  w('kobo/public/a.js', 'two\n');
  const c = banCheck({ root: r, kobo: KOBO });
  assert.equal(c.reason, 'noBan');
  assert.equal(c.ban, ban);
  assert.equal(banCheck({ root: r, kobo: KOBO, force: true }).ok, true);
  g('add', '-A'); g('commit', '-q', '-m', 'c');
  const b2 = leaveBan({ root: r, kobo: KOBO, what: 'y' }).name;
  w('kobo/public/core/save-data.mjs', 'export const SAVE_VERSION = 2;\n');
  g('add', '-A'); g('commit', '-q', '-m', 'format');
  // 形の版が上がった: 変更があるので まず noBan。sig だけの場面は、版の後の変更が無いのに形の版が違う時(版の名札を古い所に付けた時)
  assert.equal(banCheck({ root: r, kobo: KOBO }).reason, 'noBan');
  assert.ok(b2);
});
test('B4-3 中身の指紋: 同じ中身なら同じ・変われば違う', () => {
  const { r, w } = repo();
  const a = contentPrint(r, KOBO);
  w('kobo/public/a.js', 'two\n');
  const b = contentPrint(r, KOBO);
  w('kobo/public/a.js', 'one\n');
  assert.notEqual(a, b);
  assert.equal(contentPrint(r, KOBO), a);
});

test('B2-6 名札の形でない物・いらないファイルの一覧に変更が残る時は止まる(安全点検 所見 4・5)', () => {
  const { r, g, w } = repo();
  const ban = leaveBan({ root: r, kobo: KOBO, what: 'x' }).name;
  g('tag', 'other-tag');
  assert.equal(revertPlan({ root: r, kobo: KOBO, ban: 'other-tag' }).reason, 'noBan');
  assert.equal(revertPlan({ root: r, kobo: KOBO, ban: 'HEAD:kobo/README.md' }).reason, 'noBan');
  w('kobo/public/a.js', 'two\n');
  g('add', '-A'); g('commit', '-q', '-m', 'c');
  w('いらないファイル/移した物の一覧.md', '| 誰かの行 |\n');
  const x = revertDo({ root: r, kobo: KOBO, ban });
  assert.equal(x.reason, 'dirty');
  assert.deepEqual(x.files, ['いらないファイル/移した物の一覧.md']);
  assert.equal(fs.readFileSync(path.join(r, 'kobo/public/a.js'), 'utf8'), 'two\n');
});
test('B4-4 --版なしで作る でも形の版の違いは止まる(安全点検 所見 3)', () => {
  const { r, g, w } = repo();
  leaveBan({ root: r, kobo: KOBO, what: 'x' });
  w('kobo/public/core/save-data.mjs', 'export const SAVE_VERSION = 2;\n');
  g('add', '-A'); g('commit', '-q', '-m', 'format');
  const c = banCheck({ root: r, kobo: KOBO, force: true });
  assert.equal(c.reason, 'sig');
});

test('B4-6 形の版の数の読み方(readVersion): 本物は読め、だます書き方は「読めない」になる(出す前の点検 S-1)', () => {
  // 本物の 3 つのファイルは、前と同じ数に読める
  const real = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
  assert.equal(sigNow(ROOT, ''), 'save1-sagyou1-model2-newest3');
  assert.equal(readVersion(real('public/shared/model.mjs'), 'NEWEST_FORMAT_VERSION'), '3');
  // ふつうの形・使う所(値として使う・行の注釈の中)は通る
  const N = 'SAVE_VERSION';
  const ok = [
    ['export const SAVE_VERSION = 2;\n', '2'],
    ['export const SAVE_VERSION = 2; // 上げた\r\nconst d = { 版: SAVE_VERSION };\nif (x > SAVE_VERSION) y();\n', '2'],
    ['//   SAVE_VERSION: 説明\nexport const SAVE_VERSION=4;\n', '4'],
  ];
  for (const [src, want] of ok) assert.equal(readVersion(src, N), want, src);
  // だます書き方・読み方が分からない形は、どれも null(止める側)
  const bad = [
    null, '', '// export const SAVE_VERSION = 1;\n',
    'export const SAVE_VERSION = 1 + 1;\n', // 式
    'export const SAVE_VERSION = 1\n+ 1;\n', // 2 行の式
    'export const SAVE_VERSION = 1 // ; が無い\n+ 1;\n',
    'const s = "export const SAVE_VERSION = 1";\nexport const SAVE_VERSION = 2;\n', // 文字列の中の名前の前に const
    '/*\nexport const SAVE_VERSION = 1;\n*/ export const SAVE_VERSION = 2;\n', // 本物を行の頭から外す
    '/*\nexport const SAVE_VERSION = 1;\n*/\n  export const SAVE_VERSION = 2;\n', // 字下げ
    '/*\nexport const SAVE_VERSION = 1;\n*/\nexport let SAVE_VERSION = 2;\n',
    '/*\nexport const SAVE_VERSION = 1;\n*/\nconst R = 2; export { R as SAVE_VERSION };\n',
    '/*\nexport const SAVE_VERSION = 1;\n// */ export const SAVE_VERSION = 2;\n', // 行の注釈に見せる
    '/*\nexport const SAVE_VERSION = 1;\n*/ export const /* x */ SAVE_VERSION = 2;\n',
    '/*\nexport const SAVE_VERSION = 1;\n*/ export const // x\nSAVE_VERSION = 2;\n', // 名前を次の行に
    '/*\nexport const SAVE_VERSION = 1;\n*/ export const { a: SAVE_VERSION } = { a: 2 };\n', // 分けて受け取る
    '/*\nexport const SAVE_VERSION = 1;\n*/ export const a = 1, SAVE_VERSION = 2;\n',
    '/*\nexport const SAVE_VERSION = 1;\n*/ export { SAVE_VERSION } from "./x.mjs";\n',
    '/*\nexport const SAVE_VERSION = 1;\n*/ export const SAVE_VERSI\\u004FN = 2;\n', // \\u の書き方
    'const t = `\nexport const SAVE_VERSION = 1;\n`;\nexport const SAVE_VERSION = 2;\n', // 2 つ合う
    'export const SAVE_VERSION = 1;\nconst z = "\\u{110000}";\n', // 大きすぎる \u は投げずに読めない
  ];
  for (const src of bad) assert.equal(readVersion(src, N), null, String(src));
});

test('B4-5 置き場の試しの配りの見張り(baseCheck): 札ではなく土台の main と比べる(設計書_kobo案2 2-1)', () => {
  const { r, g, w } = repo();
  const head = () => g('rev-parse', 'HEAD').trim();
  leaveBan({ root: r, kobo: KOBO, what: 'x' }); // 形の版 newest2 の札
  // 札を付けずに形の版を進める(原因 B の形)
  w('kobo/public/shared/model.mjs', 'export const FORMAT_VERSION = 2;\nexport const NEWEST_FORMAT_VERSION = 3;\n');
  g('add', '-A'); g('commit', '-q', '-m', 'newest3');
  const old = head();
  assert.equal(banCheck({ root: r, kobo: KOBO, force: true }).reason, 'sig', '今の見張り(札と比べる)は止まる');
  let c = baseCheck({ root: r, kobo: KOBO, base: head() });
  assert.deepEqual([c.ok, c.sig], [true, 'save1-sagyou1-model2-newest3'], '土台と比べると通る');
  // 形の版に関係ない commit を足す。前の commit は形の版が同じでも、HEAD とちがうので止まる(HEAD の確かめだけが止める形)
  w('kobo/public/a.js', 'two\n');
  g('add', '-A'); g('commit', '-q', '-m', 'a');
  assert.equal(baseCheck({ root: r, kobo: KOBO, base: old }).reason, 'head');
  // 作業場(重ねた物)で保存の数を変える → 止まる
  w('kobo/public/core/save-data.mjs', 'export const SAVE_VERSION = 2;\n');
  c = baseCheck({ root: r, kobo: KOBO, base: head() });
  assert.deepEqual([c.reason, c.sigOld, c.sigCur], ['sig', 'save1-sagyou1-model2-newest3', 'save2-sagyou1-model2-newest3']);
  // コメントや文字列の中に前の数を書いてだます形 → 行の頭の export だけを読むので、変わった数が見える(出す前の点検 S-1)
  w('kobo/public/core/save-data.mjs', '// 前は export const SAVE_VERSION = 1;\nexport const SAVE_VERSION = 2; // 上げた\n');
  c = baseCheck({ root: r, kobo: KOBO, base: head() });
  assert.deepEqual([c.reason, c.sigCur], ['sig', 'save2-sagyou1-model2-newest3'], 'コメントの数に引っかからない');
  // 行の頭の export が 2 つある(文字列の中の行など)→ どちらか分からないので読めない(止める側)
  w('kobo/public/core/save-data.mjs', 'const t = `\nexport const SAVE_VERSION = 1;\n`;\nexport const SAVE_VERSION = 2;\n');
  assert.equal(baseCheck({ root: r, kobo: KOBO, base: head() }).reason, 'unreadNow', '2 つ合えば読めない');
  // 作業場で形の版のファイルを読めなくする → unreadNow
  w('kobo/public/core/save-data.mjs', '// 数が無い\n');
  assert.equal(baseCheck({ root: r, kobo: KOBO, base: head() }).reason, 'unreadNow');
  // 土台そのものが読めない → unreadBase(作業場は読める)
  g('add', '-A'); g('commit', '-q', '-m', 'broken');
  w('kobo/public/core/save-data.mjs', 'export const SAVE_VERSION = 1;\n');
  assert.equal(baseCheck({ root: r, kobo: KOBO, base: head() }).reason, 'unreadBase');
  // 値の形
  for (const b of ['', 'abc', head().slice(0, 7), head().toUpperCase(), undefined]) assert.equal(baseCheck({ root: r, kobo: KOBO, base: b }).reason, 'base', String(b));
  // 試しの git の外では、ok にならない(git が投げるか、上の git の HEAD とちがって止まる。呼ぶ側は投げた時も止める)
  const notRepo = path.join(TMP, `nogit-${++n}`);
  fs.mkdirSync(notRepo, { recursive: true });
  let out;
  try { out = baseCheck({ root: notRepo, kobo: KOBO, base: '0'.repeat(40) }); } catch { out = { ok: false, threw: true }; }
  assert.equal(out.ok, false);
});
