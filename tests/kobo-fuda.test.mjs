// 持ち主の道具「koboに札を付ける」の試験(設計書_kobo札.md の 6・7 章。KF-0〜KF-10)。
// 本物の置き場には触らない: 出力/_tmp/kobo-fuda-<番号>-<時刻>/ に、試しの置き場(bare の git)と作業の git を作る。網には出ない。
// 置き場の中(印 置き場.json があり、道具が無い時)は、道具を読まずに全部飛ばす。工房の中で道具が無い時は、飛ばさずに落とす(ミスの記録 A-23)。
// 速さ(設計書 C14): git を何百回も動かすので、場面を 9 つの組に分け、組ごとに別の node で同時に動かす。このファイルを
// ふつうに動かすと「並べて動かす 1 つの試験」になり、組の印(KF_GROUP)を付けて動かすと、その組の場面だけを動かす。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOL = path.join(ROOT, '持ち主の道具', 'koboに札を付ける.mjs');
const IN_KOBO = fs.existsSync(path.join(ROOT, '置き場.json')) && !fs.existsSync(TOOL);
const GROUP = process.env.KF_GROUP || '';
// 組と、組ごとの場面の数(数が合わない・飛ばした場面がある組は、全部の試験で落とす)
const EXPECT = { g1: 3, g2: 2, g3: 1, g4: 1, g5: 1, g6: 2, g7: 1, g8: 1, g9: 1, g10: 2 };
const GROUPS = Object.keys(EXPECT);
// 場面を組に入れる。置き場の中では飛ばす(置き場の中には持ち主の道具を写さない)
const scenario = (group, name, fn) => {
  if (!GROUPS.includes(group)) throw new Error(`知らない組です: ${group}`);
  if (IN_KOBO) test.skip(name, fn); else if (GROUP === group) test(name, fn);
};
// 置き場の中でも動く 1 つ(場面が全部飛ぶと、確かめる.mjs が「1 つも通っていない」で落とすため。kobo-key-maker の KM-2a と同じ形)
if (!GROUP) {
  test('KF-K 札を付ける道具は、置き場に写さない(置き場の中でも動く)', async () => {
    const { isSkipped } = await import('../置き場へ移す.mjs');
    assert.equal(isSkipped('持ち主の道具/koboに札を付ける.mjs'), true, '置き場へ写さない');
    if (IN_KOBO) assert.ok(!fs.existsSync(TOOL), '置き場の中に道具が無い');
  });
}
const T = IN_KOBO ? null : await import(pathToFileURL(TOOL).href);
const V = IN_KOBO ? null : await import('../版の道具.mjs');
const O = IN_KOBO ? null : await import('../置き場へ移す.mjs');
const TMP = path.join(ROOT, '出力', '_tmp', `kobo-fuda-${process.pid}-${Date.now()}`);
if (!IN_KOBO && GROUP) {
  fs.mkdirSync(TMP, { recursive: true });
  after(() => { try { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 10000 }); } catch (e) { console.log('片づけ: ' + e.message); } });
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff, 0x00, 0x10, 0x80, 0x0d, 0x0a, 0x00]);
function g(cwd, args, date) {
  const env = { ...process.env };
  if (date) { env.GIT_COMMITTER_DATE = date; env.GIT_AUTHOR_DATE = date; }
  return execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd, env, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
}
const w = (dir, rel, body) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
// 設定は git を動かさずに書く(速さのため)
function setup(dir) {
  fs.appendFileSync(path.join(dir, '.git', 'config'), '[user]\n\tname = test\n\temail = test@example.invalid\n[commit]\n\tgpgsign = false\n[tag]\n\tgpgsign = false\n[core]\n\tautocrlf = false\n');
  return dir;
}
function init(dir) { fs.mkdirSync(dir, { recursive: true }); g(dir, ['init', '-q', '--template=', '-b', 'main']); return setup(dir); }
function commit(dir, msg, date) { g(dir, ['add', '-A']); g(dir, ['commit', '-q', '-m', msg], date); return g(dir, ['rev-parse', 'HEAD']).trim(); }
const sigFiles = (newest) => ({
  'public/core/save-data.mjs': 'export const SAVE_VERSION = 1;\n',
  'public/net/sagyou.mjs': 'export const FORMAT_VERSION = 1;\n',
  'public/shared/model.mjs': `export const FORMAT_VERSION = 2;\nexport const NEWEST_FORMAT_VERSION = ${newest};\n`,
});
const LIST_HEAD = '# 版の一覧\n\n| 名札 | 日時 | 何を | 形の版 | 中身の指紋 | ZIP の指紋 |\n|---|---|---|---|---|---|\n';

// 元の試しの置き場(1 回だけ作り、場面ごとに写す)。本物の kobo と同じ形: 中身の札の日時が commit より後・持ち主の Merge には札が無い
let B0 = null;
function base() {
  if (B0) return B0;
  const W = init(path.join(TMP, 'w0'));
  for (const [k, v] of Object.entries(sigFiles(2))) w(W, k, v);
  w(W, 'public/v4/日本語の名前.js', 'export const a = 1;\n');
  w(W, 'public/絵.png', PNG);
  w(W, '.gitattributes', '*.bat text eol=crlf\n');
  w(W, '版の一覧.md', LIST_HEAD);
  const c0 = commit(W, 'c0', '2026-12-10T09:00:00+09:00');
  g(W, ['tag', '-a', 'kobo-ban-20261210-0900', '-m', 'old', c0], '2026-12-10T09:50:00+09:00');
  w(W, 'public/v4/b.js', 'b\n');
  const c1 = commit(W, 'c1', '2026-12-10T09:30:00+09:00');
  g(W, ['tag', 'kobo-ban-20261210-0930', c1]);
  w(W, 'public/v4/c.js', 'c\n');
  const c2 = commit(W, 'c2', '2026-12-10T10:00:00+09:00');
  g(W, ['tag', 'kobo-ban-20261210-1000', c2]);
  // 持ち主の直し: 形の版を 3 にする → 版を残す(行) → Merge(札なし)
  w(W, 'public/shared/model.mjs', sigFiles(3)['public/shared/model.mjs']);
  w(W, 'public/v4/d.js', 'd\n');
  const c3 = commit(W, 'c3', '2026-12-11T09:00:00+09:00');
  const print = V.contentPrint(W, '');
  const sig = V.sigNow(W, '');
  fs.appendFileSync(path.join(W, '版の一覧.md'), `| kobo-ban-20261211-0900 | 2026-12-11 09:00 | 残した: 形の版 3 | ${sig} | ${print} | - |\n`);
  const c4 = commit(W, 'c4', '2026-12-11T09:05:00+09:00');
  const B = path.join(TMP, 'base.git');
  g(TMP, ['clone', '-q', '--bare', '--template=', W, B]);
  B0 = { W, B, c0, c1, c2, c3, c4, print, sig };
  return B0;
}
let n = 0;
const copyRemote = (name) => { const d = path.join(TMP, `${name}.git`); fs.cpSync(base().B, d, { recursive: true }); return d; };
const refs = (B) => g(TMP, ['ls-remote', B]).trim().split(/\r?\n/).sort();
const worker = (B, name) => { const d = path.join(TMP, name); g(TMP, ['clone', '-q', '--template=', '-c', 'core.autocrlf=false', B, d]); return setup(d); };
function ctxFor(url, { now = '2026-12-11T12:00:00+09:00', inject, workshop, stamp, okiba } = {}) {
  const ok = okiba || path.join(TMP, `oki-${++n}`);
  const logs = [];
  const sleeps = [];
  const calls = [];
  const real = T.defaultCtx({ okiba: ok }).git; // 本番と同じ git(上の git へさかのぼらない決まりごと)
  const git = (args, opt) => { calls.push(args); const r = inject ? inject(args, opt, real) : null; return r || real(args, opt); };
  const ctx = T.defaultCtx({ url, okiba: ok, git, sleep: (ms) => sleeps.push(ms), now: () => Date.parse(now), log: (s) => logs.push(s), ...(workshop ? { workshop } : {}), ...(stamp ? { stamp } : {}) });
  return { ctx, logs, sleeps, calls, okiba: ok };
}
const said = (logs, re) => logs.some((l) => re.test(l));
const refusedWith = (logs, code) => said(logs, new RegExp(`断りました\\(${code}\\)`));

scenario('g1', 'KF-0 見分け・版の一覧・最後の行・札の一覧・名前の式・道具の字の守り', () => {
  assert.equal(T.classify('fatal: unable to access x: Could not resolve host: github.com'), 'net');
  assert.equal(T.classify('fatal: unable to access x: The requested URL returned error: 403'), 'refused');
  assert.equal(T.classify('remote: error: GH013: Repository rule violations found'), 'refused');
  assert.equal(T.classify('fatal: Authentication failed for x'), 'login');
  assert.equal(T.classify('fatal: not a git repository'), 'other');
  assert.equal(T.classify(`x\n${T.LOCAL_TIMEOUT}`), 'hang');
  // 秘密を隠す・受けつがない環境の値
  assert.equal(T.redact('https://x-access-token:ghp_ABCDEFGHIJKLMNOP@github.com/a'), 'https://***@github.com/a');
  assert.equal(T.redact('key ghp_ABCDEFGHIJKLMNOP and github_pat_ABCDEFGHIJ_KLMN'), 'key ghp_*** and github_pat_***');
  const env = T.cleanEnv({ PATH: 'p', GIT_DIR: 'x', GIT_CONFIG_PARAMETERS: 'y', GIT_CONFIG_KEY_0: 'k', GIT_SSH_COMMAND: 's', GIT_ASKPASS: 'a', HOME: 'h' });
  assert.deepEqual(Object.keys(env).sort(), ['HOME', 'PATH']);
  // 本番の git は、上のフォルダの git へさかのぼらない
  const okiba = path.join(TMP, 'ceil', '置き場');
  fs.mkdirSync(okiba, { recursive: true });
  init(path.join(TMP, 'ceil'));
  const rg = T.defaultCtx({ okiba }).git(['rev-parse', '--git-dir'], { cwd: okiba });
  assert.notEqual(rg.code, 0, rg.out);
  const rows = T.parseList(`${LIST_HEAD}| kobo-ban-20261211-0900 | 2026-12-11 09:00 | 残した: a | s1 | p1 | z1 |\n| kobo-ban-20261211-0900-2 | 2026-12-11 09:00 | 戻した: b | s2 | p2 | z2 |\n`);
  assert.deepEqual(rows.map((r) => [r.name, r.what, r.sig, r.print]), [['kobo-ban-20261211-0900', '残した: a', 's1', 'p1'], ['kobo-ban-20261211-0900-2', '戻した: b', 's2', 'p2']]);
  const code = (f) => { try { f(); return 'ok'; } catch (e) { return e.code; } };
  assert.equal(code(() => T.judgeLastRow(rows[1], { print: 'p2', sig: 's2' })), 'R6');
  assert.equal(code(() => T.judgeLastRow({ ...rows[1], what: '残した: b' }, { print: 'p2', sig: 's2' })), 'R7');
  assert.equal(code(() => T.judgeLastRow(rows[0], { print: 'p1', sig: 'sX' })), 'R5');
  assert.equal(code(() => T.judgeLastRow(rows[0], { print: 'pX', sig: 's1' })), 'R5');
  assert.equal(code(() => T.judgeLastRow(undefined, { print: 'p1', sig: 's1' })), 'R5');
  assert.equal(T.judgeLastRow(rows[0], { print: 'p1', sig: 's1' }), 'kobo-ban-20261211-0900');
  const r = T.parseLsRemote(`${'a'.repeat(40)}\trefs/heads/main\n${'b'.repeat(40)}\trefs/tags/kobo-ban-20261210-0900\n${'c'.repeat(40)}\trefs/tags/kobo-ban-20261210-0900^{}\n${'d'.repeat(40)}\trefs/tags/kobo-ban-20261210-0930\n`);
  assert.equal(r.main, 'a'.repeat(40));
  assert.deepEqual([r.tags.get('kobo-ban-20261210-0900').commit, r.tags.get('kobo-ban-20261210-0900').annotated], ['c'.repeat(40), true]);
  assert.deepEqual([r.tags.get('kobo-ban-20261210-0930').commit, r.tags.get('kobo-ban-20261210-0930').annotated], ['d'.repeat(40), false]);
  assert.equal(T.banNameAt(Date.parse('2026-12-11T10:00:30+09:00')), 'kobo-ban-20261211-1000');
  // 道具の字(注釈を除く)に、強い push の言葉が無い
  const code2 = fs.readFileSync(TOOL, 'utf8').split(/\r?\n/).filter((l) => !l.trim().startsWith('//')).join('\n');
  for (const bad of ['--tags', '--force', '--mirror', '--delete', "'+refs", '"+refs', '--all']) assert.ok(!code2.includes(bad), bad);
  // この試験は kobo(公開の置き場)に写る。会社の言葉・名前・PC の道が入っていない(ミスの記録 A-札2)
  const me = fileURLToPath(import.meta.url);
  assert.deepEqual(O.scanText('tests/kobo-fuda.test.mjs', fs.readFileSync(me, 'utf8')), []);
});

scenario('g1', 'KF-9 中身の指紋の木の式が contentPrint と同じ・CRLF が索引にある時はちがう', () => {
  const X = init(path.join(TMP, 'x9'));
  w(X, 'public/v4/日本語の名前.js', 'a\n');
  w(X, 'public/絵.png', PNG);
  w(X, 'public/core/a.mjs', 'export const x = 1;\n');
  w(X, 'README.md', 'r\n');
  commit(X, 'x');
  const { ctx } = ctxFor(path.join(TMP, 'none.git'));
  const G = path.join(X, '.git');
  assert.equal(T.printOfEntries(T.treeEntries(ctx, G, 'HEAD')), V.contentPrint(X, ''));
  // CRLF のまま索引に入った後で、改行を LF にそろえる決まりを足す → 作業場の式(hash-object)は LF にして数えるので、木の式とちがう
  const Y = init(path.join(TMP, 'y9'));
  w(Y, 'public/crlf.js', 'a\r\nb\r\n');
  commit(Y, 'y');
  w(Y, '.gitattributes', '* text=auto eol=lf\n');
  g(Y, ['add', '--', '.gitattributes']); // crlf.js は足し直さない(索引の CRLF を残す)
  g(Y, ['commit', '-q', '-m', 'attrs']);
  assert.notEqual(T.printOfEntries(T.treeEntries(ctx, path.join(Y, '.git'), 'HEAD')), V.contentPrint(Y, ''));
});

scenario('g1', 'KF-9 まとめ読み(cat-file --batch)が、絵・日本語・CRLF・改行の無いファイルの後も正しく読む', () => {
  const X = init(path.join(TMP, 'x9b'));
  const JP = '| 名札 | 日本語の行 |\r\n| kobo-ban-20261211-0900 | 残した: あ |\r\n';
  w(X, 'public/絵.png', PNG);
  w(X, '版の一覧.md', JP);
  w(X, 'public/core/a.mjs', 'export const x = 1;'); // 終わりに改行が無い
  commit(X, 'x');
  const { ctx } = ctxFor(path.join(TMP, 'none.git'));
  const got = T.readFiles(ctx, path.join(X, '.git'), 'HEAD', ['public/絵.png', '版の一覧.md', 'public/core/a.mjs', 'nope.txt', 'public']);
  assert.equal(got.get('public/絵.png'), PNG.toString('utf8'));
  assert.equal(got.get('版の一覧.md'), JP);
  assert.equal(got.get('public/core/a.mjs'), 'export const x = 1;');
  assert.equal(got.get('nope.txt'), null);
  assert.equal(got.get('public'), null); // フォルダは読まない
});

scenario('g2', 'KF-3 見るだけは何も上げない・名前は版の一覧から', () => {
  const B = copyRemote('k3');
  const before = refs(B);
  const { ctx, logs, calls } = ctxFor(B);
  assert.equal(T.main([], ctx), 0, logs.join('\n'));
  assert.deepEqual(refs(B), before);
  assert.ok(said(logs, /付ける札: kobo-ban-20261211-0900(.*)版の一覧/), logs.join('\n'));
  assert.ok(!calls.some((a) => a.includes('push')));
});

scenario('g2', 'KF-4・KF-6 --付ける は札 1 つだけ・push は 1 回で決めた形・写しの push の先は外れる・もう付いていれば写しを取らない', () => {
  const B = copyRemote('k4');
  const before = refs(B);
  const { ctx, logs, calls, okiba } = ctxFor(B);
  assert.equal(T.main(['--付ける'], ctx), 0, logs.join('\n'));
  const now = refs(B);
  assert.deepEqual(now.filter((l) => !before.includes(l)), [`${base().c4}\trefs/tags/kobo-ban-20261211-0900`]);
  assert.deepEqual(before.filter((l) => !now.includes(l)), []);
  const pushes = calls.filter((a) => a.includes('push'));
  assert.equal(pushes.length, 1);
  const p = pushes[0];
  assert.deepEqual(p.slice(p.indexOf('push')), ['push', B, 'refs/tags/kobo-ban-20261211-0900']);
  assert.ok(p.includes('push.followTags=false'));
  assert.ok(!p.some((x) => /^(--tags|--force|-f|--mirror|--delete|--all)$/.test(x) || x.startsWith('+')));
  const dir = path.join(okiba, fs.readdirSync(okiba).find((d) => d.startsWith('kobo札-')));
  assert.equal(g(dir, ['--git-dir=' + path.join(dir, '.git'), 'config', '--get', 'remote.origin.pushurl']).trim(), T.PUSH_OFF);
  // 札の並びの式は版の道具と同じ(中身の札の日時が commit より後の物を含む)
  assert.deepEqual(T.localTags(ctx, path.join(dir, '.git')).map((x) => x.name), V.listBans(dir));
  // KF-6
  const again = ctxFor(B);
  assert.equal(T.main([], again.ctx), 0);
  assert.ok(said(again.logs, /もう付いています: kobo-ban-20261211-0900/), again.logs.join('\n'));
  assert.deepEqual(fs.readdirSync(again.okiba), []);
});

scenario('g3', 'KF-5 名前の道: Merge の時刻・今の分', () => {
  // (a) 版の一覧と中身が合わない → Merge の時刻の名前
  const Ba = copyRemote('k5a');
  const X = worker(Ba, 'x5a');
  w(X, 'public/v4/e.js', 'e\n');
  commit(X, 'e', '2026-12-11T11:00:00+09:00');
  g(X, ['push', '-q', 'origin', 'HEAD:main']);
  const a = ctxFor(Ba);
  assert.equal(T.main([], a.ctx), 0, a.logs.join('\n'));
  assert.ok(said(a.logs, /付ける札: kobo-ban-20261211-1100(.*)Merge の時刻/), a.logs.join('\n'));
  // (d) 今の分の名前は作らない(形の版が最後の札とちがう形なので断る)
  const d = ctxFor(Ba, { now: '2026-12-11T11:00:30+09:00' });
  assert.equal(T.main([], d.ctx), 1);
  assert.ok(refusedWith(d.logs, 'R20'), d.logs.join('\n'));
});

scenario('g9', 'KF-5 名前の道(2): 機械の札が後ろ・同じ名前がある', () => {
  // (b) 版を残した後に、機械の札(後ろの名前)ができた → Merge の時刻の名前で付けられる
  const Bb = copyRemote('k5b');
  const Y = worker(Bb, 'x5b');
  g(Y, ['checkout', '-q', '-b', 'd', base().c2]);
  w(Y, 'README.md', 'designer\n');
  commit(Y, 'd', '2026-12-11T09:30:00+09:00');
  g(Y, ['tag', 'kobo-ban-20261211-0930']);
  g(Y, ['checkout', '-q', 'main']);
  g(Y, ['merge', '-q', '--no-ff', '-m', 'merge', 'd'], '2026-12-11T10:00:00+09:00');
  g(Y, ['push', '-q', 'origin', 'main', 'refs/tags/kobo-ban-20261211-0930']);
  const b = ctxFor(Bb);
  assert.equal(T.main([], b.ctx), 0, b.logs.join('\n'));
  assert.ok(said(b.logs, /並び/), b.logs.join('\n'));
  assert.ok(said(b.logs, /付ける札: kobo-ban-20261211-1000(.*)Merge の時刻/), b.logs.join('\n'));
  // (c) 同じ名前の札がもうあり、形の版が同じ → 札を付けずに 0
  const Bc = copyRemote('k5c');
  g(Bc, ['tag', 'kobo-ban-20261211-0900', base().c3]);
  const before = refs(Bc);
  const c = ctxFor(Bc);
  assert.equal(T.main(['--付ける'], c.ctx), 0, c.logs.join('\n'));
  assert.ok(said(c.logs, /札を付けずに終わります/), c.logs.join('\n'));
  assert.deepEqual(refs(Bc), before);
});

scenario('g10', 'KF-5 名前の道(3): 最後の行が「戻した」・形の版だけちがう・同じ名前の札の後に機械の札', () => {
  const B = copyRemote('k5d');
  const X = worker(B, 'x5d');
  // 最後の行が「戻した」(中身は main と同じ)→ Merge の時刻の名前
  fs.appendFileSync(path.join(X, '版の一覧.md'), `| kobo-ban-20261211-1100 | 2026-12-11 11:00 | 戻した: 前の版 | ${base().sig} | ${base().print} | - |\n`);
  commit(X, 'back', '2026-12-11T11:10:00+09:00');
  g(X, ['push', '-q', 'origin', 'HEAD:main']);
  let r = ctxFor(B);
  assert.equal(T.main([], r.ctx), 0, r.logs.join('\n'));
  assert.ok(said(r.logs, /付ける札: kobo-ban-20261211-1110(.*)Merge の時刻/), r.logs.join('\n'));
  // 「残した」で指紋は同じ・形の版だけちがう → Merge の時刻の名前
  fs.appendFileSync(path.join(X, '版の一覧.md'), `| kobo-ban-20261211-1115 | 2026-12-11 11:15 | 残した: x | save9-sagyou9-model9-newest9 | ${base().print} | - |\n`);
  commit(X, 'sig', '2026-12-11T11:20:00+09:00');
  g(X, ['push', '-q', 'origin', 'HEAD:main']);
  r = ctxFor(B);
  assert.equal(T.main([], r.ctx), 0, r.logs.join('\n'));
  assert.ok(said(r.logs, /付ける札: kobo-ban-20261211-1120(.*)Merge の時刻/), r.logs.join('\n'));
  // 同じ名前の札(形の版は同じ)はあるが、その後に形の版のちがう機械の札ができた → 札が要る(Merge の時刻の名前)
  const B2 = copyRemote('k5e');
  g(B2, ['tag', 'kobo-ban-20261211-0900', base().c3]);
  const Y = worker(B2, 'x5e');
  g(Y, ['checkout', '-q', '-b', 'm', base().c2]);
  w(Y, 'README.md', 'machine\n');
  commit(Y, 'm', '2026-12-11T09:02:00+09:00');
  g(Y, ['tag', 'kobo-ban-20261211-0902']);
  g(Y, ['push', '-q', 'origin', 'refs/tags/kobo-ban-20261211-0902']);
  r = ctxFor(B2);
  assert.equal(T.main([], r.ctx), 0, r.logs.join('\n'));
  assert.ok(said(r.logs, /付ける札: kobo-ban-20261211-0905(.*)Merge の時刻/), r.logs.join('\n'));
});

scenario('g10', 'KF-5 門は札の作った日時で見る(中身の札の日時が main より後)', () => {
  const B = copyRemote('k5f');
  g(B, ['tag', '-a', 'kobo-ban-20261211-0800', '-m', 'late', base().c3], '2026-12-11T12:00:00+09:00');
  const before = refs(B);
  const r = ctxFor(B, { now: '2026-12-11T13:00:00+09:00' });
  assert.equal(T.main(['--付ける'], r.ctx), 0, r.logs.join('\n'));
  assert.ok(said(r.logs, /札を付けずに終わります: main の日時が/), r.logs.join('\n'));
  assert.deepEqual(refs(B), before);
});

scenario('g4', 'KF-1 --出す前: 同じ→0・名前がある・並び・前の Merge の札・中身がちがう', () => {
  const C = init(path.join(TMP, 'c1'));
  w(C, '.gitattributes', 'kobo/** text=auto eol=lf\n');
  for (const [k, v] of Object.entries(sigFiles(3))) w(C, `kobo/${k}`, v);
  w(C, 'kobo/public/v4/x.js', 'x\n');
  w(C, 'kobo/版の道具.mjs', '// 試し\n');
  commit(C, 'c', '2026-12-12T07:00:00+09:00');
  const leave = (at) => { const r = V.leaveBan({ root: C, kobo: 'kobo', what: '試し', now: Date.parse(at) }); assert.ok(r.ok, JSON.stringify(r)); return r.name; };
  const workshop = { root: C, kobo: 'kobo' };
  const Bt = copyRemote('k1');
  g(Bt, ['tag', 'kobo-ban-20261211-0900', base().c4]); // 前の Merge に札がある
  const run = (B) => { const r = ctxFor(B, { workshop }); return { code: T.main(['--出す前'], r.ctx), ...r }; };
  assert.equal(leave('2026-12-12T08:00:00+09:00'), 'kobo-ban-20261212-0800');
  let r = run(Bt);
  assert.equal(r.code, 0, r.logs.join('\n'));
  assert.ok(said(r.logs, /出してよい: 版 kobo-ban-20261212-0800/));
  leave('2026-12-11T09:00:00+09:00');
  r = run(Bt);
  assert.ok(r.code === 1 && refusedWith(r.logs, 'R8'), r.logs.join('\n'));
  leave('2026-12-10T08:00:00+09:00');
  r = run(Bt);
  assert.ok(r.code === 1 && refusedWith(r.logs, 'R10'), r.logs.join('\n'));
  leave('2026-12-12T09:00:00+09:00');
  // 前の Merge に札が無く、いちばん新しい札の形の版がちがう → 止まる
  r = run(copyRemote('k1b'));
  assert.ok(r.code === 1 && refusedWith(r.logs, 'R16'), r.logs.join('\n'));
  assert.ok(said(r.logs, /保存の形の版が下がります/), r.logs.join('\n'));
  // 札は無いが、いちばん新しい札の形の版が同じ → 知らせだけで通す
  const Bs = copyRemote('k1c');
  g(Bs, ['tag', 'kobo-ban-20261211-0900', base().c3]);
  r = run(Bs);
  assert.equal(r.code, 0, r.logs.join('\n'));
  assert.ok(said(r.logs, /知らせ: kobo の main に札はありません\(形の版は最後の札と同じです\)/));
  assert.ok(!r.logs.join('\n').includes('試しの配りは止まりません'));
  // いちばん新しい札(作った日時の順)の形の版は同じだが、名前が字の順でいちばん後ろでない → 止まる
  const Bn = copyRemote('k1d');
  g(Bn, ['tag', '-a', 'kobo-ban-20261210-0800', '-m', 'late', base().c3], '2026-12-11T12:00:00+09:00');
  r = run(Bn);
  assert.ok(r.code === 1 && refusedWith(r.logs, 'R16'), r.logs.join('\n'));
  // 版を残した後に中身を変えた → 止まる
  w(C, 'kobo/public/v4/x.js', 'x2\n');
  r = run(Bt);
  assert.ok(r.code === 1 && refusedWith(r.logs, 'R5'), r.logs.join('\n'));
});

scenario('g5', 'KF-2 --申し出の前: Merge される木を見る(足した物・消した物・CRLF のまま入った物・道と origin)', () => {
  const B = copyRemote('k2');
  const { ctx, logs, okiba } = ctxFor(B);
  fs.mkdirSync(okiba, { recursive: true });
  const K = path.join(okiba, 'kobo-写し');
  g(okiba, ['clone', '-q', '--template=', '-c', 'core.autocrlf=false', B, K]);
  setup(K);
  const pr = () => { logs.length = 0; return T.main(['--申し出の前', K], ctx); };
  assert.equal(pr(), 0, logs.join('\n'));
  assert.ok(said(logs, new RegExp(`確かめた commit ${base().c4}`)));
  assert.ok(!said(logs, /形の版を変えます|形の版が読めません/), logs.join('\n'));
  // 形の版を変える申し出は、ここで知らせる(設計書_kobo案2 2-5。試しの配りの注意は申し出の画面に出ない)
  const mainAt = (rev) => g(K, ['update-ref', 'refs/remotes/origin/main', rev]);
  mainAt(base().c2);
  assert.equal(pr(), 0, logs.join('\n'));
  assert.ok(said(logs, /知らせ: この申し出は保存の形の版を変えます\(save1-sagyou\d+-model2-newest2 → save1-sagyou\d+-model2-newest3\)。Merge の後に必ず --付ける/), logs.join('\n'));
  // main の形の版が読めない時は、読めないと知らせる(変わらないとは言わない)
  mainAt(g(K, ['commit-tree', '4b825dc642cb6eb9a060e54bf8d69288fbee4904', '-m', 'empty']).trim());
  assert.equal(pr(), 0, logs.join('\n'));
  assert.ok(said(logs, /知らせ: 写しの main の形の版が読めません/) && !said(logs, /形の版を変えます/), logs.join('\n'));
  mainAt(base().c4);
  w(K, 'public/v4/extra.js', 'e\n');
  commit(K, 'extra');
  assert.equal(pr(), 1);
  assert.ok(refusedWith(logs, 'R5'), logs.join('\n'));
  g(K, ['rm', '-q', 'public/v4/extra.js']);
  commit(K, 'back');
  assert.equal(pr(), 0, logs.join('\n'));
  g(K, ['rm', '-q', 'public/v4/b.js']);
  commit(K, 'del');
  assert.equal(pr(), 1);
  assert.ok(refusedWith(logs, 'R5'));
  g(K, ['checkout', base().c4, '--', 'public/v4/b.js']);
  commit(K, 'restore');
  // 親の側(改行を LF にそろえる)で版を残し、写しには CRLF のまま重ねる → 指紋がちがって止まる
  const C = init(path.join(TMP, 'c2'));
  w(C, '.gitattributes', 'kobo/** text=auto eol=lf\n');
  fs.cpSync(path.join(K, 'public'), path.join(C, 'kobo', 'public'), { recursive: true });
  w(C, 'kobo/public/v4/crlf.js', 'a\r\nb\r\n');
  w(C, 'kobo/版の道具.mjs', '// 試し\n');
  commit(C, 'c');
  const left = V.leaveBan({ root: C, kobo: 'kobo', what: '重ねる試し', now: Date.parse('2026-12-12T10:00:00+09:00') });
  assert.ok(left.ok);
  const row = fs.readFileSync(path.join(C, 'kobo', '版の一覧.md'), 'utf8').trim().split(/\r?\n/).pop();
  fs.copyFileSync(path.join(C, 'kobo', 'public', 'v4', 'crlf.js'), path.join(K, 'public', 'v4', 'crlf.js'));
  fs.appendFileSync(path.join(K, '版の一覧.md'), row + '\n');
  commit(K, 'overlay');
  assert.equal(pr(), 1);
  assert.ok(refusedWith(logs, 'R5'), logs.join('\n'));
  // 道と origin
  assert.equal(T.main(['--申し出の前', TMP], ctx), 1);
  assert.ok(refusedWith(logs, 'R1'));
  const other = ctxFor(path.join(TMP, 'other.git'), { okiba });
  assert.equal(T.main(['--申し出の前', K], other.ctx), 1);
  assert.ok(refusedWith(other.logs, 'R1'));
});

scenario('g6', 'KF-7・KF-10 断る時は何も上げない・網の取り直し(git の差しかえ)', () => {
  const B = copyRemote('k7');
  const before = refs(B);
  const first = ctxFor(B);
  const p = T.plan(first.ctx);
  assert.equal(p.name, 'kobo-ban-20261211-0900');
  // 手元の札は 1 回だけ付ける(2 回目からは、付いた事にする)
  const tagOnce = (args) => (args.includes('--no-sign') && g(TMP, ['--git-dir=' + p.G, 'tag', '--list', p.name]).trim() ? { code: 0, out: '', err: '' } : null);
  const run = (inject) => { const c = ctxFor(B, { inject: (a, o, real) => tagOnce(a) || inject(a, o, real) }); const code = (() => { try { T.pushTag(c.ctx, p); return 0; } catch (e) { c.ctx.log(`断りました(${e.code}): ${e.message}`); return 1; } })(); return { code, ...c }; };
  const isLsMain = (a) => a.includes('ls-remote') && a.includes('refs/heads/main');
  const isLsTag = (a) => a.includes('ls-remote') && a.includes(`refs/tags/${p.name}`);
  const cases = [
    ['R15', (a, o, real) => (isLsMain(a) ? { code: 0, out: real(a, o).out.replace(p.main, '0'.repeat(40)), err: '' } : null)],
    ['R8', (a, o, real) => (isLsMain(a) ? { code: 0, out: `${real(a, o).out}${'1'.repeat(40)}\trefs/tags/${p.name}\n`, err: '' } : null)],
    ['R11', (a, o, real) => (a.includes('for-each-ref') ? { code: 0, out: `${real(a, o).out}kobo-ban-20991231-2359\t4102444800\tcommit\t${p.main}\t\n`, err: '' } : null)],
    ['R19', (a) => (a.includes('--get-url') ? { code: 0, out: 'https://example.invalid/x.git\n', err: '' } : null)],
    ['R14', (a) => (a.includes('push') ? { code: 128, out: '', err: 'fatal: Authentication failed for x' } : null)],
    ['R18', (a) => (a.includes('push') ? { code: 1, out: '', err: 'remote: error: GH013: Repository rule violations found' } : null)],
    ['R12', (a) => (a.includes('push') ? { code: 0, out: '', err: '' } : isLsTag(a) && !isLsMain(a) ? { code: 0, out: `${'2'.repeat(40)}\trefs/tags/${p.name}\n${p.main}\trefs/tags/${p.name}^{}\n`, err: '' } : null)],
  ];
  for (const [want, inject] of cases) {
    const r = run(inject);
    assert.ok(r.code === 1 && refusedWith(r.logs, want), `${want}: ${r.logs.join('\n')}`);
    assert.deepEqual(refs(B), before, want);
  }
  // KF-10 網の切れは 3 回まで・待ちは 5 秒と 15 秒
  const net = run((a) => (a.includes('push') ? { code: 128, out: '', err: 'fatal: unable to access x: Could not resolve host: github.com' } : null));
  assert.ok(net.code === 1 && refusedWith(net.logs, 'R2'), net.logs.join('\n'));
  assert.equal(net.calls.filter((a) => a.includes('push')).length, 3);
  assert.deepEqual(net.sleeps, [5000, 15000]);
  // ログインのつまずきは 1 回で止める
  const login = run((a) => (a.includes('push') ? { code: 128, out: '', err: 'fatal: Authentication failed' } : null));
  assert.equal(login.calls.filter((a) => a.includes('push')).length, 1);
  // 1 回目が網で切れても、札がもう上がっていれば押し直さない
  let pushed = 0;
  const landed = run((a) => {
    if (a.includes('push')) { pushed++; return { code: 128, out: '', err: 'fatal: unable to access x: Failed to connect to github.com' }; }
    if (isLsTag(a) && !isLsMain(a)) return { code: 0, out: `${p.main}\trefs/tags/${p.name}\n`, err: '' };
    return null;
  });
  assert.equal(landed.code, 0, landed.logs.join('\n'));
  assert.equal(pushed, 1);
  assert.deepEqual(refs(B), before);
});

scenario('g6', 'KF-10 上がった後の網の切れ・時間切れ・push だけの道の書きかえ(git の差しかえ)', () => {
  const B = copyRemote('k10');
  const before = refs(B);
  const p = T.plan(ctxFor(B).ctx);
  const tagOnce = (args) => (args.includes('--no-sign') && g(TMP, ['--git-dir=' + p.G, 'tag', '--list', p.name]).trim() ? { code: 0, out: '', err: '' } : null);
  const run = (inject) => { const c = ctxFor(B, { inject: (a, o, real) => tagOnce(a) || inject(a, o, real) }); const code = (() => { try { T.pushTag(c.ctx, p); return 0; } catch (e) { c.ctx.log(`断りました(${e.code}): ${e.message}`); return 1; } })(); return { code, ...c }; };
  const isLanded = (a) => a.includes('ls-remote') && a.includes(`refs/tags/${p.name}`) && !a.some((x) => x.endsWith('^{}'));
  const isVerify = (a) => a.includes('ls-remote') && a.some((x) => x === `refs/tags/${p.name}^{}`);
  const netErr = { code: 128, out: '', err: 'fatal: unable to access x: Failed to connect to github.com' };
  // 3 回とも網で切れたが、3 回目の後に見ると札はもう上がっていた → 0
  let checks = 0;
  const late = run((a) => {
    if (a.includes('push')) return netErr;
    if (isLanded(a)) { checks++; return { code: 0, out: checks >= 3 ? `${p.main}\trefs/tags/${p.name}\n` : '', err: '' }; }
    if (isVerify(a)) return { code: 0, out: `${p.main}\trefs/tags/${p.name}\n`, err: '' };
    return null;
  });
  assert.equal(late.code, 0, late.logs.join('\n'));
  assert.equal(late.calls.filter((a) => a.includes('push')).length, 3);
  // 上げた後の確かめが網で切れた → R21(上がったかもしれない)
  const unsure = run((a) => (a.includes('push') ? { code: 0, out: '', err: '' } : isVerify(a) ? netErr : null));
  assert.ok(unsure.code === 1 && refusedWith(unsure.logs, 'R21'), unsure.logs.join('\n'));
  // 時間切れ(ログインの窓で止まった)は 1 回で R14
  const hang = run((a) => (a.includes('push') ? { code: -1, out: '', err: `\n${T.LOCAL_TIMEOUT}` } : null));
  assert.ok(hang.code === 1 && refusedWith(hang.logs, 'R14'), hang.logs.join('\n'));
  assert.equal(hang.calls.filter((a) => a.includes('push')).length, 1);
  // push だけに効く道の書きかえがある → 上げない
  const rewrite = run((a) => (a.includes('--get-regexp') ? { code: 0, out: `url.git@example.invalid:.pushinsteadof ${B.slice(0, 5)}\n`, err: '' } : null));
  assert.ok(rewrite.code === 1 && refusedWith(rewrite.logs, 'R19'), rewrite.logs.join('\n'));
  assert.ok(!rewrite.calls.some((a) => a.includes('push') && !a.includes('ls-remote')));
  // 秘密の入った道は、字に出さない
  const leak = run((a) => (a.includes('--get-url') ? { code: 0, out: 'https://u:ghp_ABCDEFGHIJKLMNOP@example.invalid/x.git\n', err: '' } : null));
  assert.ok(refusedWith(leak.logs, 'R19') && !leak.logs.join('\n').includes('ghp_ABCDEFGHIJKLMNOP'), leak.logs.join('\n'));
  assert.deepEqual(refs(B), before);
});

scenario('g7', 'KF-7 写しを取る前と、取った後の断り(git の差しかえ)', () => {
  const B = copyRemote('k7b');
  const before = refs(B);
  const isLsMain = (a) => a.includes('ls-remote') && a.includes('refs/heads/main');
  const plain = (inject, opts = {}) => { const c = ctxFor(B, { inject, ...opts }); return { code: T.main(opts.argv || [], c.ctx), ...c }; };
  let r = plain((a) => (isLsMain(a) ? { code: 0, out: '', err: '' } : null));
  assert.ok(r.code === 1 && refusedWith(r.logs, 'R4'), r.logs.join('\n'));
  r = plain((a, o, real) => (isLsMain(a) ? { code: 0, out: `${real(a, o).out}${'1'.repeat(40)}\trefs/tags/kobo-ban-20991231-2359\n`, err: '' } : null));
  assert.ok(r.code === 1 && refusedWith(r.logs, 'R3'), r.logs.join('\n'));
  // 形の版のファイルが読めない(まとめ読みの答えを「無い」にする)
  r = plain((a, o) => (a.includes('cat-file') && String(o?.input || '').includes(`${base().c4}:public/shared/model.mjs`) ? { code: 0, out: Buffer.from(o.input.split('\n').filter(Boolean).map((x) => `${x} missing`).join('\n') + '\n'), err: '' } : null));
  assert.ok(r.code === 1 && refusedWith(r.logs, 'R9'), r.logs.join('\n'));
  r = plain((a, o, real) => (a.includes('for-each-ref') ? { code: 0, out: real(a, o).out.replace(/\t\d+\t/g, '\t4102444800\t'), err: '' } : null));
  assert.ok(r.code === 1 && refusedWith(r.logs, 'R10'), r.logs.join('\n'));
  const fixed = path.join(TMP, `oki-${++n}`);
  fs.mkdirSync(path.join(fixed, 'kobo札-同じ'), { recursive: true });
  r = plain(null, { stamp: '同じ', okiba: fixed });
  assert.ok(r.code === 1 && refusedWith(r.logs, 'R17'), r.logs.join('\n'));
  for (const argv of [['--いらない'], ['--出す前', '--付ける'], ['あ']]) {
    r = plain(null, { argv });
    assert.ok(r.code === 1 && refusedWith(r.logs, 'R13'), `${argv}: ${r.logs.join('\n')}`);
  }
  const far = ctxFor(path.join(ROOT, '..', 'elsewhere.git'));
  assert.equal(T.main([], far.ctx), 1);
  assert.ok(refusedWith(far.logs, 'R1'));
  assert.deepEqual(refs(B), before);
});

scenario('g8', 'KF-8 親の git を変えない(写しを取る前の断り・取れなかった時・写しの道に物がある時)', () => {
  const P = init(path.join(TMP, 'p8'));
  w(P, 'a.txt', 'a\n');
  commit(P, 'p');
  const snap = () => [fs.readFileSync(path.join(P, '.git', 'config'), 'utf8'), g(P, ['for-each-ref']), g(P, ['rev-parse', 'HEAD'])].join('\n---\n');
  const before = snap();
  const okiba = path.join(P, '出力', '置き場');
  const B = copyRemote('k8');
  // 取れなかった(思わない止まり)
  let c = ctxFor(B, { okiba, inject: (a) => (a.includes('clone') ? { code: 128, out: '', err: 'fatal: repository not found' } : null) });
  assert.equal(T.main([], c.ctx), 1);
  assert.ok(refusedWith(c.logs, 'R19'), c.logs.join('\n'));
  // 取れた事になったが、写しの道は空(.git が無い)→ 写しの git に何もしない
  c = ctxFor(B, { okiba, stamp: '空', inject: (a) => { if (a.includes('clone')) { fs.mkdirSync(a[a.length - 1], { recursive: true }); return { code: 0, out: '', err: '' }; } return null; } });
  assert.equal(T.main(['--付ける'], c.ctx), 1);
  assert.ok(refusedWith(c.logs, 'R17'), c.logs.join('\n'));
  assert.ok(!c.calls.some((a) => a.includes('set-url')));
  // 写しの道に、もう物がある
  c = ctxFor(B, { okiba, stamp: '空' });
  assert.equal(T.main([], c.ctx), 1);
  assert.ok(refusedWith(c.logs, 'R17'));
  // 使い方の断り
  c = ctxFor(B, { okiba });
  assert.equal(T.main(['--いらない'], c.ctx), 1);
  assert.equal(snap(), before);
  assert.ok(!/pushurl/.test(fs.readFileSync(path.join(P, '.git', 'config'), 'utf8')));
});

// ふつうに動かした時: 9 つの組を別の node で同時に動かし、全部の結果を見る
if (IN_KOBO) test.skip('KF 全部(組ごとに並べて動かす)', () => {});
else if (!GROUP) {
  test('KF 全部(組ごとに並べて動かす)', async () => {
    const runGroup = (name) => new Promise((resolve) => {
      const t0 = Date.now();
      const env = { ...process.env, KF_GROUP: name };
      delete env.NODE_TEST_CONTEXT; // 子の node --test が要約を出すように(確かめる.mjs と同じ)
      const ch = spawn(process.execPath, ['--test', '--test-reporter=spec', fileURLToPath(import.meta.url)], { cwd: ROOT, env, windowsHide: true });
      let out = '';
      ch.stdout.on('data', (d) => { out += d; });
      ch.stderr.on('data', (d) => { out += d; });
      const timer = setTimeout(() => ch.kill(), 5 * 60 * 1000);
      ch.on('close', (code) => { clearTimeout(timer); resolve({ name, code, out, ms: Date.now() - t0 }); });
    });
    const results = await Promise.all(GROUPS.map(runGroup));
    console.log('組の時間: ' + results.map((r) => `${r.name} ${(r.ms / 1000).toFixed(1)}秒`).join('・'));
    for (const r of results) {
      const pass = Number((/ℹ pass (\d+)/.exec(r.out) || [])[1] || 0);
      const fail = Number((/ℹ fail (\d+)/.exec(r.out) || [])[1] || 0);
      const skipped = Number((/ℹ skipped (\d+)/.exec(r.out) || [])[1] || 0);
      const todo = Number((/ℹ todo (\d+)/.exec(r.out) || [])[1] || 0);
      assert.ok(r.code === 0 && fail === 0 && skipped === 0 && todo === 0 && pass === EXPECT[r.name], `${r.name}: pass ${pass}(${EXPECT[r.name]} のはず)\n${r.out.slice(-3000)}`);
    }
  });
}
