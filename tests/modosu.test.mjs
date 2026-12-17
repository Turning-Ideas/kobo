// U9: 戻す機械(戻す機械.mjs)の試験。設計書_使いながら直すAI の 11-4 U9・12-3。決定事項 2026-12-10 / 12
// 出力/_tmp/ の下に小さな置き場を作って試す(本物の置き場・GitHub は使わない)。
// 外すと落ちる: 1 つ前に戻すと 1 バイトも違わない・2 つ前に戻す・ぶつかる時・段 1 の外の版・形の違う名前・一覧に無い版・最初の版・書きかけ。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { planRevert, doRevert } from '../戻す機械.mjs';
import { safeCleanTmp } from './_片づけ.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `modosu-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 5000 }); });

// 小さい置き場の git の設定。置き場ごとに git config を 4 回立てて書く代わりに、git を立てるたびに渡す(git を立てる回数を減らす。設計書_字の束 7-2 の 3)
const GIT_CFG = [['user.email', 'test@example.invalid'], ['user.name', 'test'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']];
const GIT_C = GIT_CFG.flatMap(([k, v]) => ['-c', `${k}=${v}`]);
// 戻す機械.mjs は自分で git を立てる(revert は版を作るので名前が要る・autocrlf が true だと戻した中身の改行が変わる)。そこには -c を足せないので、
// -c と同じ働きの GIT_CONFIG_COUNT / KEY_n / VALUE_n(git 2.31 から)でも渡す。この試験のプロセスと、その子のプロセスだけに効く
// 外の環境にもう GIT_CONFIG_COUNT がある時は、消さずに後ろへ足す(コード点検 L7)
const GIT_BASE = Number.parseInt(process.env.GIT_CONFIG_COUNT || '0', 10) || 0;
GIT_CFG.forEach(([k, v], i) => { process.env[`GIT_CONFIG_KEY_${GIT_BASE + i}`] = k; process.env[`GIT_CONFIG_VALUE_${GIT_BASE + i}`] = v; });
process.env.GIT_CONFIG_COUNT = String(GIT_BASE + GIT_CFG.length);
const git = (cwd, ...a) => execFileSync('git', [...GIT_C, ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const CSS = 'public/v4/editor.css';
const TPL = 'public/templates/cafe/site.json';
let n = 0;
// steps: [[版の名前, { 道: 中身 }], ...]。最初の版も含む
function makeRepo(steps) {
  const dir = path.join(TMP, `r${n++}`);
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  for (const [ver, files] of steps) {
    for (const [p, text] of Object.entries(files)) { fs.mkdirSync(path.join(dir, path.dirname(p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), text); }
    git(dir, 'add', '.');
    git(dir, 'commit', '-q', '-m', ver);
    if (ver.startsWith('kobo-ban-')) git(dir, 'tag', ver);
  }
  return dir;
}
const V0 = 'kobo-ban-20261201-0000', V1 = 'kobo-ban-20261202-0000', V2 = 'kobo-ban-20261203-0000', V3 = 'kobo-ban-20261204-0000';
const base = { [CSS]: '.a{color:red}\n.b{color:blue}\n', [TPL]: '{"名前":"v0"}\n', 'lib/x.mjs': 'export const x = 0;\n' };
const read = (dir, p) => fs.readFileSync(path.join(dir, p));

test('U9-8 版と版のあいだに印の無い変更(機械の直しなど段 1 の外)があっても、その版の変更だけを戻し、あいだの変更は残す', () => {
  const dir = makeRepo([[V0, base], [V1, { [CSS]: '.a{color:green}\n.b{color:blue}\n' }], ['機械の直し', { 'lib/x.mjs': 'export const x = 1;\n' }], [V2, { [TPL]: '{"名前":"v2"}\n' }]]);
  const p = planRevert({ version: V2, cwd: dir });
  assert.deepEqual(p, { ok: true, base: V1, target: V2, files: [TPL] });
  const r = doRevert({ version: V2, cwd: dir });
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual(read(dir, TPL), Buffer.from(base[TPL]));
  assert.deepEqual(read(dir, 'lib/x.mjs'), Buffer.from('export const x = 1;\n'), 'あいだの変更は残る');
  assert.deepEqual(read(dir, CSS), Buffer.from('.a{color:green}\n.b{color:blue}\n'));
});

test('U9-9 印の付いた変更が合わせた変更(親が 2 つ)でも、その版の変更だけを戻す', () => {
  const dir = makeRepo([[V0, base], [V1, { [TPL]: '{"名前":"v1"}\n' }]]);
  git(dir, 'switch', '-q', '-c', 'side');
  fs.writeFileSync(path.join(dir, CSS), '.a{color:green}\n.b{color:blue}\n');
  git(dir, 'commit', '-q', '-am', 'side');
  git(dir, 'switch', '-q', 'main');
  git(dir, 'merge', '-q', '--no-ff', '-m', 'merge', 'side');
  git(dir, 'tag', V2);
  assert.deepEqual(planRevert({ version: V2, cwd: dir }).files, [CSS]);
  const r = doRevert({ version: V2, cwd: dir });
  assert.equal(r.ok, true, r.reason);
  assert.equal(git(dir, 'rev-parse', 'HEAD^{tree}'), git(dir, 'rev-parse', `${V1}^{tree}`));
});

test('U9-10 頼みの番号を渡すと、枝の名前に付く(同じ版をもう一度戻してもぶつからない)', () => {
  const dir = makeRepo([[V0, base], [V1, { [TPL]: '{"名前":"v1"}\n' }]]);
  assert.deepEqual(doRevert({ version: V1, cwd: dir, n: 24 }), { ok: true, branch: `kobo-revert/${V1}-24`, base: V0, target: V1 });
  git(dir, 'switch', '-q', 'main');
  assert.equal(doRevert({ version: V1, cwd: dir, n: 26 }).branch, `kobo-revert/${V1}-26`);
});

test('U9-1 版を 2 つ入れたあと 1 つ前に戻すと、中身が前の版と 1 バイトも違わない', () => {
  const dir = makeRepo([[V0, base], [V1, { [CSS]: '.a{color:green}\n.b{color:blue}\n' }], [V2, { [TPL]: '{"名前":"v2"}\n' }]]);
  const r = doRevert({ version: V2, cwd: dir });
  assert.deepEqual(r, { ok: true, branch: `kobo-revert/${V2}`, base: V1, target: V2 });
  assert.equal(git(dir, 'rev-parse', 'HEAD^{tree}'), git(dir, 'rev-parse', `${V1}^{tree}`), '木の指紋が 1 つ前の版と同じ');
  assert.equal(git(dir, 'rev-parse', '--abbrev-ref', 'HEAD'), `kobo-revert/${V2}`);
});

test('U9-2 2 つ前の版を戻す: その版の変更だけが戻り、あとの版の変更は残る', () => {
  const dir = makeRepo([[V0, base], [V1, { [CSS]: '.a{color:green}\n.b{color:blue}\n' }], [V2, { [TPL]: '{"名前":"v2"}\n' }]]);
  const r = doRevert({ version: V1, cwd: dir });
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual(read(dir, CSS), Buffer.from(base[CSS]));
  assert.deepEqual(read(dir, TPL), Buffer.from('{"名前":"v2"}\n'));
});

test('U9-3 あとの版とぶつかる時は断り、元の枝・書きかけ無し・戻す枝も作らない', () => {
  const dir = makeRepo([[V0, base], [V1, { [CSS]: '.a{color:green}\n.b{color:blue}\n' }], [V2, { [CSS]: '.a{color:purple}\n.b{color:blue}\n' }]]);
  const head = git(dir, 'rev-parse', 'HEAD');
  const r = doRevert({ version: V1, cwd: dir });
  assert.equal(r.ok, false);
  assert.match(r.reason, /ぶつかる/);
  assert.equal(git(dir, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main');
  assert.equal(git(dir, 'rev-parse', 'HEAD'), head);
  assert.equal(git(dir, 'status', '--porcelain'), '');
  assert.equal(git(dir, 'branch', '--list', 'kobo-revert/*'), '');
});

test('U9-4 段 1 の外を変えた版は断る(JS・lib など)', () => {
  const dir = makeRepo([[V0, base], [V1, { 'lib/x.mjs': 'export const x = 1;\n', [CSS]: '.a{color:green}\n.b{color:blue}\n' }]]);
  const r = planRevert({ version: V1, cwd: dir });
  assert.equal(r.ok, false);
  assert.match(r.reason, /段 1 の外.*lib\/x\.mjs/);
  assert.equal(doRevert({ version: V1, cwd: dir }).ok, false);
  assert.equal(git(dir, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main');
});

test('U9-5 形の違う名前・一覧に無い版・別の枝だけの版・最初の版・書きかけは断る', () => {
  const dir = makeRepo([[V0, base], [V1, { [CSS]: '.a{color:green}\n.b{color:blue}\n' }]]);
  for (const v of ['main', 'kobo-ban-2026120-0000', `${V1}; echo x`, '--help', `${V1}^`, '', null]) {
    assert.match(planRevert({ version: v, cwd: dir }).reason, /形が違います/, String(v));
  }
  assert.match(planRevert({ version: V3, cwd: dir }).reason, /一覧にありません/);
  assert.match(planRevert({ version: V0, cwd: dir }).reason, /最初の版/);
  // 別の枝にだけある版(今の枝に入っていない)は一覧に入らない
  git(dir, 'switch', '-q', '-c', 'other');
  fs.writeFileSync(path.join(dir, CSS), '.a{color:black}\n.b{color:blue}\n');
  git(dir, 'commit', '-q', '-am', 'x');
  git(dir, 'tag', V2);
  git(dir, 'switch', '-q', 'main');
  assert.match(planRevert({ version: V2, cwd: dir }).reason, /一覧にありません/);
  // 書きかけがあれば動かない
  fs.writeFileSync(path.join(dir, CSS), 'かきかけ');
  assert.match(doRevert({ version: V1, cwd: dir }).reason, /書きかけ/);
});

test('U9-6 命令として: 断った時は 1・使い方の誤りは 2', () => {
  const dir = makeRepo([[V0, base], [V1, { [CSS]: '.a{color:green}\n.b{color:blue}\n' }]]);
  const run = (args) => { try { execFileSync(process.execPath, [path.join(ROOT, '戻す機械.mjs'), ...args], { cwd: dir, stdio: 'pipe', env: { ...process.env, KOBO_REVERT_VERSION: '' } }); return 0; } catch (e) { return e.status; } };
  assert.equal(run(['--版', 'main']), 1);
  assert.equal(run([]), 2);
  assert.equal(run(['--版', V1]), 0);
  assert.equal(git(dir, 'rev-parse', 'HEAD^{tree}'), git(dir, 'rev-parse', `${V0}^{tree}`));
});

// ---- 設計書_使いながら直すAI 17 章: 初めの見た目(public/shared/hajime.mjs)は段 1。shared のほかの物は外のまま ----
test('U9-7 hajime.mjs を変えた版は戻せる(中身が前の版と同じ)・同じ shared の model.mjs を変えた版は断る', () => {
  const H = 'public/shared/hajime.mjs';
  const dir = makeRepo([[V0, { ...base, [H]: 'v0\n' }], [V1, { [H]: 'v1\n' }], [V2, { 'public/shared/model.mjs': 'export const m = 1;\n' }]]);
  assert.equal(planRevert({ version: V1, cwd: dir }).ok, true, 'hajime.mjs だけの版は段 1 の中');
  const dir2 = makeRepo([[V0, { ...base, [H]: 'v0\n' }], [V1, { [H]: 'v1\n' }]]);
  assert.deepEqual(doRevert({ version: V1, cwd: dir2 }), { ok: true, branch: `kobo-revert/${V1}`, base: V0, target: V1 });
  assert.equal(read(dir2, H).toString('utf8'), 'v0\n');
  const p = planRevert({ version: V2, cwd: dir });
  assert.equal(p.ok, false);
  assert.match(p.reason, /段 1 の外.*public\/shared\/model\.mjs/);
});

test('U9-11 段「全部」: JS を直し・足した版も戻せる(足した物は消える)。持ち主の物にかかる版は名前を出さずに断る(20-7 の 10)', () => {
  const JS = 'public/v4/app.js';
  const NEW = 'public/v4/new-panel.js';
  const dir = makeRepo([[V0, { ...base, [JS]: 'export const a = 0;\n' }], [V1, { [JS]: 'export const a = 1;\n', [NEW]: 'export const p = 1;\n' }]]);
  assert.equal(planRevert({ version: V1, cwd: dir }).ok, false, '段 1 では今までどおり断る');
  const r = doRevert({ version: V1, cwd: dir, stage: 'all' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(read(dir, JS).toString(), 'export const a = 0;\n');
  assert.equal(fs.existsSync(path.join(dir, NEW)), false, '足した物は戻すと無くなる');
  const own = makeRepo([[V0, base], [V1, { '機械/設定.json': '{}\n', [CSS]: '.a{color:green}\n.b{color:blue}\n' }]]);
  const p = planRevert({ version: V1, cwd: own, stage: 'all' });
  assert.equal(p.ok, false);
  assert.match(p.reason, /機械と守りの物にかかる版.*1 個/);
  assert.doesNotMatch(p.reason, /設定\.json/);
});
