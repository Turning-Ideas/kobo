// 版の道具の「git の置き場の一番上」を求める所の試験(設計書 改善を集めるAI 第 3 稿の直し。ミスの記録 A-24)。
// 道具(版を残す.mjs・前の版に戻す.mjs)を子のプロセスとして、3 つの形の試しの git で動かす:
//   ① 工房がいちばん上(共有の置き場) ② 工房が一番上から 3 つ下(作り手の PC) ③ 外の git の中の、git でない写し(止まる)
// 本物の置き場の git には触らない: 出力/_tmp/ban-root-<pid>-<時刻>/ に毎回新しく作る(終わったら safeCleanTmp で片づける)
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import { findRoot, contentPrint, banCheck, isShallow } from '../版の道具.mjs';
import { plan as copyPlan } from '../置き場へ移す.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `ban-root-${process.pid}-${Date.now()}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 2000 }); });

const TOOLS = ['版の道具.mjs', '版を残す.mjs', '前の版に戻す.mjs'];
let n = 0;
// top: git の一番上。kobo: その中の工房の道(空の字なら一番上)。git: false なら git を作らない
function make({ kobo, git = true, inside = null, trackTools = true }) {
  const top = inside || path.join(TMP, `r${++n}`);
  const dir = kobo ? path.join(top, ...kobo.split('/')) : top;
  const g = (...a) => execFileSync('git', ['-C', top, '-c', 'core.quotepath=false', ...a], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  const w = (rel, body) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
  fs.mkdirSync(dir, { recursive: true });
  for (const t of TOOLS) fs.copyFileSync(path.join(ROOT, t), path.join(dir, t));
  w('.gitignore', '出力/\n');
  w('public/core/save-data.mjs', 'export const SAVE_VERSION = 1;\n');
  w('public/net/sagyou.mjs', 'export const FORMAT_VERSION = 1;\n');
  w('public/shared/model.mjs', 'export const FORMAT_VERSION = 2;\nexport const NEWEST_FORMAT_VERSION = 2;\n');
  w('public/a.js', 'one\n');
  w('.github/workflows/kobo-check.yml', 'v1\n');
  w('機械/見張り.mjs', 'v1\n');
  if (git) {
    g('init', '-q');
    for (const [k, v] of [['user.name', 'test'], ['user.email', 'test@example.invalid'], ['commit.gpgsign', 'false'], ['tag.gpgsign', 'false']]) g('config', k, v);
    g('add', '-A');
    if (!trackTools) g('rm', '-q', '--cached', '--', ...TOOLS.map((t) => (kobo ? kobo + '/' : '') + t));
    g('commit', '-q', '-m', 'first');
  }
  const run = (tool, ...args) => spawnSync(process.execPath, [path.join(dir, tool), ...args], { cwd: TMP, encoding: 'utf8' });
  const read = (rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
  return { top, dir, g, w, run, read };
}
const tags = (g) => g('tag', '--list', 'kobo-ban-*').split('\n').filter(Boolean);

test('BR-1 工房がいちばん上(置き場): 残す → 変える → 戻すと public だけ戻り、機械と .github は戻さない', () => {
  const x = make({ kobo: '' });
  assert.deepEqual(findRoot(x.dir), { root: fs.realpathSync.native(x.top), kobo: '' });
  const a = x.run('版を残す.mjs', '--何を', '試し');
  assert.equal(a.status, 0, a.stdout + a.stderr);
  assert.equal(tags(x.g).length, 1);
  const ban = tags(x.g)[0];
  const root = fs.realpathSync.native(x.top);
  const print0 = contentPrint(root, '');
  assert.equal(banCheck({ root, kobo: '' }).ok, true, '残した直後は通る');
  x.w('public/a.js', 'two\n');
  x.w('public/新しい.txt', 'new\n');
  x.w('.github/workflows/kobo-check.yml', 'v2\n');
  x.w('機械/見張り.mjs', 'v2\n');
  x.g('add', '-A');
  x.g('commit', '-q', '-m', 'change');
  const c = banCheck({ root, kobo: '' });
  assert.equal(c.ok, false, '版より後に public が変わったら止める');
  assert.equal(c.reason, 'noBan');
  assert.ok(c.files.includes('public/a.js'), JSON.stringify(c.files));
  assert.ok(!c.files.some((f) => f.startsWith('.github/') || f.startsWith('機械/')), 'public の外は数えない');
  const plan = x.run('前の版に戻す.mjs', ban);
  assert.equal(plan.status, 0, plan.stdout + plan.stderr);
  assert.match(plan.stdout, /書きかえる 1 個/);
  assert.match(plan.stdout, /移す 1 個/);
  const r = x.run('前の版に戻す.mjs', ban, '--本当に');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(x.read('public/a.js'), 'one\n');
  assert.ok(!fs.existsSync(path.join(x.dir, 'public', '新しい.txt')), '前の版に無い物は移す');
  assert.ok(fs.readdirSync(path.join(x.dir, 'いらないファイル')).length, 'いらないファイル/ へ移した');
  assert.equal(x.read('.github/workflows/kobo-check.yml'), 'v2\n', '.github は戻さない');
  assert.equal(x.read('機械/見張り.mjs'), 'v2\n', '機械は戻さない');
  assert.equal(x.g('status', '--porcelain').trim(), '', '戻した分は、いらないファイル/ へ移した先も含めて commit 済み');
  assert.equal(contentPrint(root, ''), print0, '戻すと中身の指紋が残した時と同じ');
  const again = x.run('版を残す.mjs', '--何を', '戻したあと');
  assert.equal(again.status, 0, '戻したあとにもう一度残せる: ' + again.stdout);
});

test('BR-2 工房が 3 つ下(作り手の PC): 今までどおり残せて、中身の指紋は ① と同じ', () => {
  const x = make({ kobo: 'a/b/kobo' });
  const y = make({ kobo: '' });
  assert.deepEqual(findRoot(x.dir), { root: fs.realpathSync.native(x.top), kobo: 'a/b/kobo' });
  const a = x.run('版を残す.mjs', '--何を', '試し');
  assert.equal(a.status, 0, a.stdout + a.stderr);
  assert.equal(tags(x.g).length, 1);
  assert.equal(contentPrint(x.top, 'a/b/kobo'), contentPrint(y.top, ''), '2 つの形で中身の指紋が同じ');
});

test('BR-3 外の git の中の、git でない写しでは止まり、外の git に名札を付けない', () => {
  const outer = make({ kobo: 'a/b/kobo' });
  const copy = make({ kobo: '', git: false, inside: path.join(outer.dir, '出力', '置き場', 'c1') });
  const a = copy.run('版を残す.mjs', '--何を', '試し');
  assert.notEqual(a.status, 0);
  assert.match(a.stdout, /止めました/);
  assert.equal(tags(outer.g).length, 0, '外の git に名札が無い');
  const b = copy.run('前の版に戻す.mjs');
  assert.notEqual(b.status, 0);
  assert.throws(() => findRoot(copy.dir), /置き方|入っていません/);
});

test('BR-4 版の道具は、工房の道を 3 つの道具(sub・spec・strip)だけで組む・3 つ上の決め打ちが写す道具に無い', () => {
  const src = fs.readFileSync(path.join(ROOT, '版の道具.mjs'), 'utf8');
  assert.ok(!/\$\{kobo\}\//.test(src), '${kobo}/ の字で道を組まない');
  assert.ok(!/kobo\.length/.test(src), 'kobo.length で切らない');
  for (const f of ['版を残す.mjs', '前の版に戻す.mjs', 'ネット用に作る.mjs']) {
    const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(!/'\.\.',\s*'\.\.',\s*'\.\.'/.test(s), f + ' に 3 つ上の決め打ちが残っている');
    assert.match(s, /findRoot/, f + ' は findRoot を使う');
  }
});

test('BR-5 3 つ下でも、版の道具が git に入っていない置き場では止まり、名札を付けない', () => {
  const x = make({ kobo: 'a/b/kobo', trackTools: false });
  const a = x.run('版を残す.mjs', '--何を', '試し');
  assert.notEqual(a.status, 0);
  assert.match(a.stdout, /版の道具が入っていません/);
  assert.equal(tags(x.g).length, 0);
});

test('BR-6 写す道具(試験のほか)に、3 つ上の決め打ちが無い', () => {
  const bad = [];
  for (const f of copyPlan().files.map((x) => x.to).filter((t) => /\.(mjs|js|cjs)$/.test(t) && !t.startsWith('tests/'))) {
    const text = fs.readFileSync(path.join(ROOT, f), 'utf8');
    if (/(['"])\.\.\1\s*,\s*(['"])\.\.\2\s*,\s*(['"])\.\.\3|\.\.\/\.\.\/\.\./.test(text)) bad.push(f);
  }
  assert.deepEqual(bad, []);
});

test('BR-7 浅く取ってきた置き場を見分ける(本番の作り方が 1 行出す)', () => {
  const x = make({ kobo: '' });
  assert.equal(isShallow(x.top), false);
  const shallow = path.join(TMP, 'shallow' + n);
  execFileSync('git', ['clone', '-q', '--depth', '1', 'file://' + x.top.split(path.sep).join('/'), shallow], { stdio: ['pipe', 'pipe', 'pipe'] });
  assert.equal(isShallow(shallow), true);
  const src = fs.readFileSync(path.join(ROOT, 'ネット用に作る.mjs'), 'utf8');
  assert.match(src, /isShallow\(top\)[^\n]*console\.log\('版を確かめていません/);
});
