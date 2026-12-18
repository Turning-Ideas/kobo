// 試しの配りの版の見張り(ネット用に作る.mjs の guardOf と main。設計書_kobo案2 の 6・7 章。DO-1〜DO-5)。
// 本物の置き場の git には触らない: 出力/_tmp/kobo-dodai-<番号>-<時刻>/ に試しの git を作る(終わったら safeCleanTmp)。網には出ない。
// DO-4 だけは、今の置き場の git で HEAD を土台にして、見張りだけを動かす(何も作らない・何も書かない)。
// 子の node は出力を受け取る形で動かし、出し直さない(試験の知らせの行が、にせの知らせとして申し出に出ないように)。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import { guardOf, main } from '../ネット用に作る.mjs';
import { findRoot, sigAt, sigNow } from '../版の道具.mjs';
import { scanText } from '../置き場へ移す.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ME = fileURLToPath(import.meta.url);
const TMP = path.join(ROOT, '出力', '_tmp', `kobo-dodai-${process.pid}-${Date.now()}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { try { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 2000 }); } catch (e) { console.log('片づけ: ' + e.message); } });

const KOBO = 'kobo';
let n = 0;
// 原因 B の形: 古い commit(newest2)に中身の札が 1 つ・その後の main(newest3)には札が無い
function repo() {
  const r = path.join(TMP, `r${++n}`);
  const g = (args, date) => {
    const env = { ...process.env };
    if (date) { env.GIT_COMMITTER_DATE = date; env.GIT_AUTHOR_DATE = date; }
    return execFileSync('git', ['-C', r, '-c', 'core.quotepath=false', ...args], { encoding: 'utf8', env, stdio: ['pipe', 'pipe', 'pipe'] });
  };
  const w = (rel, body) => { const f = path.join(r, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
  fs.mkdirSync(r, { recursive: true });
  g(['init', '-q']);
  for (const [k, v] of [['user.name', 'test'], ['user.email', 'test@example.invalid'], ['commit.gpgsign', 'false'], ['tag.gpgsign', 'false'], ['core.autocrlf', 'false']]) g(['config', k, v]);
  w('kobo/public/core/save-data.mjs', 'export const SAVE_VERSION = 1;\n');
  w('kobo/public/net/sagyou.mjs', 'export const FORMAT_VERSION = 1;\n');
  w('kobo/public/shared/model.mjs', 'export const FORMAT_VERSION = 2;\nexport const NEWEST_FORMAT_VERSION = 2;\n');
  w('kobo/public/a.js', 'one\n');
  g(['add', '-A']); g(['commit', '-q', '-m', 'old'], '2026-12-10T09:00:00+09:00');
  g(['tag', '-a', 'kobo-ban-20261210-0900', '-m', 'old'], '2026-12-10T09:00:00+09:00');
  w('kobo/public/shared/model.mjs', 'export const FORMAT_VERSION = 2;\nexport const NEWEST_FORMAT_VERSION = 3;\n');
  g(['add', '-A']); g(['commit', '-q', '-m', 'newest3'], '2026-12-11T09:00:00+09:00');
  const head = () => g(['rev-parse', 'HEAD']).trim();
  return { r, g, w, head, at: { top: r, rel: KOBO } };
}
const SIG3 = 'save1-sagyou1-model2-newest3';
const withBase = (base, mode, ...more) => ['--版なしで作る', '--土台', base, ...(mode === null ? [] : ['--申し出の種類', mode]), ...more];

test('DO-1 原因 B の形: 札と比べると止まり、土台と比べると通る(notice の行)', () => {
  const { w, head, at } = repo();
  w('kobo/public/a.js', 'two\n'); // 形の版に関係ない申し出(重ねた物。commit しない)
  const old = guardOf(['--版なしで作る'], at);
  assert.equal(old.ok, false);
  assert.match(old.stop, /最後の版\(kobo-ban-20261210-0900\)と違います/);
  const g1 = guardOf(withBase(head(), 'all'), at);
  assert.equal(g1.ok, true, g1.stop);
  assert.equal(g1.notice, `::notice::版の見張り: 土台 ${head().slice(0, 7)} と比べました(${SIG3})`);
  assert.equal(g1.warning, undefined);
});

test('DO-2 形の版を変える申し出: maker だけ warning で通り、ほかは止まる', () => {
  const { w, head, at } = repo();
  w('kobo/public/core/save-data.mjs', 'export const SAVE_VERSION = 2;\n');
  for (const mode of ['all', 'stage1', 'revert', 'MAKER', '', null]) {
    const g1 = guardOf(withBase(head(), mode), at);
    assert.equal(g1.ok, false, String(mode));
    assert.match(g1.stop, /保存の形の版が、土台の main\([0-9a-f]{7}\)と違います\(save1-sagyou1-model2-newest3 → save2-sagyou1-model2-newest3\)。この申し出は形の版を変えています/, String(mode));
  }
  const mk = guardOf(withBase(head(), 'maker'), at);
  assert.equal(mk.ok, true);
  assert.match(mk.warning, /^::warning::この申し出は保存の形の版を変えます\(save1-sagyou1-model2-newest3 → save2-sagyou1-model2-newest3\)。Merge の後に、kobo に版の札を付けてください$/);
});

test('DO-3 安全な側に止まる(HEAD・値の形・言葉の組み合わせ・読めない形の版)', () => {
  const { r, g, w, head, at } = repo();
  const sameSigOld = head();
  w('kobo/public/a.js', 'two\n');
  g(['add', '-A']); g(['commit', '-q', '-m', 'a']);
  const stop = (argv) => { const x = guardOf(argv, at); assert.equal(x.ok, false, argv.join(' ')); return x.stop; };
  // 形の版が同じ古い commit を土台にすると、HEAD の確かめだけが止める
  assert.match(stop(withBase(sameSigOld, 'all')), /取り出した commit/);
  assert.match(stop(['--版なしで作る', '--土台']), /土台の commit の番号を書いてください/);
  assert.match(stop(['--版なしで作る', '--土台', '--申し出の種類', 'all']), /土台の commit の番号を書いてください/);
  assert.match(stop(withBase('abc', 'all')), /値の形がちがいます/);
  assert.match(stop(withBase(head(), 'all', '--試し')), /--試し は一緒に使えません/);
  assert.match(stop(['--版なしで作る', '--見張りだけ']), /--土台 と一緒の時だけ/);
  // 作業場の形の版が読めない(maker でも止まる)
  fs.writeFileSync(path.join(r, 'kobo/public/net/sagyou.mjs'), '// 数が無い\n');
  for (const mode of ['all', 'maker']) assert.match(stop(withBase(head(), mode)), /形の版のファイルが読めなくなりました\(save1-sagyou\?-model2-newest3\)/);
  // 土台の形の版が読めない(maker でも止まる)
  g(['add', '-A']); g(['commit', '-q', '-m', 'broken']);
  w('kobo/public/net/sagyou.mjs', 'export const FORMAT_VERSION = 1;\n');
  for (const mode of ['all', 'maker']) assert.match(stop(withBase(head(), mode)), /土台の main の形の版が読めません/);
});

// main を、試しの git の根で動かす(--見張りだけ。何も作らない)。出す字は受け取り、出し直さない
function runMain(argv, find) {
  const out = [];
  const log = console.log, err = console.error;
  console.log = (...a) => out.push(['out', a.join(' ')]);
  console.error = (...a) => out.push(['err', a.join(' ')]);
  let code;
  try { code = main(argv, { find }); } finally { console.log = log; console.error = err; }
  return { code, out: out.filter(([k]) => k === 'out').map(([, s]) => s), err: out.filter(([k]) => k === 'err').map(([, s]) => s) };
}

test('DO-5 main が見張りの結果を出す(::error:: は標準出力・notice・warning・git が動かない時も止まる)', () => {
  const { w, head, at } = repo();
  const find = () => ({ root: at.top, kobo: at.rel });
  // 出力先は試しの置き場。--見張りだけ は何も作らないので、この道は最後まで無いはず(設計書_kobo案2 2-2・C6)
  const outDir = path.join(TMP, 'do5-out');
  const argv = (mode) => ['--出どころ', 'https://example.pages.dev', ...withBase(head(), mode), '--見張りだけ', '--出力先', outDir];
  const madeNothing = (x) => assert.ok(!fs.existsSync(outDir) && !x.out.some((s) => /^(中身|ZIP):/.test(s)), `何か作った: ${x.out.join('\n')}`);
  let x = runMain(argv('all'), find);
  assert.equal(x.code, 0, x.err.join('\n'));
  madeNothing(x);
  assert.ok(x.out.some((s) => s.startsWith('::notice::版の見張り: 土台 ')), x.out.join('\n'));
  w('kobo/public/core/save-data.mjs', 'export const SAVE_VERSION = 2;\n');
  x = runMain(argv('all'), find);
  assert.equal(x.code, 1);
  assert.ok(x.out.some((s) => /^::error::保存の形の版が、土台の main/.test(s)), x.out.join('\n'));
  assert.ok(x.err.some((s) => s.startsWith('作れませんでした: 保存の形の版が、土台の main')), x.err.join('\n'));
  x = runMain(argv('maker'), find);
  assert.equal(x.code, 0);
  madeNothing(x);
  assert.ok(x.out.some((s) => s.startsWith('::warning::この申し出は保存の形の版を変えます')), x.out.join('\n'));
  // 工房の根が求められない(git が動かない)時も止まり、::error:: を出す
  x = runMain(argv('all'), () => { throw new Error('git が無い'); });
  assert.equal(x.code, 1);
  assert.ok(x.out.some((s) => /^::error::版を確かめられませんでした/.test(s)), x.out.join('\n'));
  // --土台 の無い時は、::error:: を出さない(持ち主の PC の本番は今までどおり)
  x = runMain(['--出どころ', 'https://example.pages.dev', '--版なしで作る'], find);
  assert.equal(x.code, 1);
  assert.ok(!x.out.some((s) => s.startsWith('::')), x.out.join('\n'));
  assert.ok(x.err.some((s) => s.includes('最後の版(kobo-ban-20261210-0900)と違います')), x.err.join('\n'));
});

test('DO-4 本物の置き場で、HEAD を土台にして見張りだけを動かす(命令がつながる)', (t) => {
  let at;
  try { at = findRoot(ROOT); } catch (e) { t.skip(`工房の根が求められない(git の無い写しなど): ${e.message}`); return; }
  const tool = path.join(ROOT, 'ネット用に作る.mjs');
  const outDir = path.join(TMP, 'do4-out'); // 何も作らないので、最後まで無いはず
  const once = () => {
    const head = execFileSync('git', ['-C', at.root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const a = sigAt(at.root, at.kobo, head);
    const b = sigNow(at.root, at.kobo);
    const r = spawnSync(process.execPath, [tool, '--出どころ', 'https://example.pages.dev', ...withBase(head, 'all'), '--見張りだけ', '--出力先', outDir], { cwd: ROOT, encoding: 'utf8', stdio: 'pipe', timeout: 60000 });
    return { head, a, b, r };
  };
  let x = once();
  if (/取り出した commit/.test(x.r.stdout)) x = once(); // ほかの人が途中で commit した時は 1 回だけやり直す
  const ok = x.a === x.b && !x.a.includes('?');
  if (ok) {
    assert.equal(x.r.status, 0, x.r.stdout + x.r.stderr);
    assert.match(x.r.stdout, new RegExp(`::notice::版の見張り: 土台 ${x.head.slice(0, 7)} と比べました`));
  } else {
    assert.equal(x.r.status, 1, x.r.stdout + x.r.stderr);
    assert.match(x.r.stdout, /^::error::/m);
  }
  assert.ok(!/版を確かめていません/.test(x.r.stdout), '--土台 の時は浅い取り出しの知らせを出さない');
  assert.ok(!fs.existsSync(outDir) && !/^(中身|ZIP):/m.test(x.r.stdout), '--見張りだけ は何も作らない');
});

test('DO-0 この試験は置き場(公開)に写る: 会社の言葉が無く、子の出力をそのまま流さない', () => {
  const text = fs.readFileSync(ME, 'utf8');
  assert.deepEqual(scanText('tests/kobo-dodai.test.mjs', text), []);
  const pass = 'inh' + 'erit';
  assert.ok(!text.includes(`stdio: '${pass}'`) && !text.includes(`stdio: "${pass}"`));
});
