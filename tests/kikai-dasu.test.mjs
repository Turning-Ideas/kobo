// 出す係と、gh.mjs の commit を作る口(設計書_使いながら直すAI 18-4・18-12・18-16 の U2)。にせの GitHub で動かす。
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { safeCleanTmp, TEMPLATE_ROOT } from './_片づけ.mjs';
import { run, cleanText, gitShow, gitCount, REFUSE_TEXT, REFUSE_MARK } from '../機械/出す係.mjs';
import { makeGh } from '../機械/gh.mjs';
import { run as tsukuru } from '../機械/作る係/作る.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', 'dasu-' + process.pid);
// この試験の作業の場所は、包みが多く 500 を超える(DS-14 で足した。決まった場所 出力/_tmp/dasu-<番号> だけ)
after(() => { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 1000 }); });

const BASE = 'b'.repeat(40);
const CSS = 'public/v4/a.css';
const BEFORE = '.a { font-size: 12px; }\n';
const AFTER = '.a { font-size: 14px; }\n';
const TOKEN = 'ghs_' + 'T'.repeat(36);

// にせの GitHub: 呼ばれた順と中身を残す
function fakeGh({ branch = false, pull = 0 } = {}) {
  const calls = [];
  const rec = (name, value) => async (...a) => { calls.push([name, ...a]); return value; };
  return {
    calls,
    writes: () => calls.filter((c) => !['hasBranch', 'treeOf', 'pullOfBranch'].includes(c[0])),
    of: (name) => calls.filter((c) => c[0] === name),
    hasBranch: rec('hasBranch', branch),
    pullOfBranch: rec('pullOfBranch', pull),
    treeOf: rec('treeOf', '1'.repeat(40)),
    createBlob: rec('createBlob', '2'.repeat(40)),
    createTree: rec('createTree', '3'.repeat(40)),
    createCommit: rec('createCommit', '4'.repeat(40)),
    createBranch: rec('createBranch'),
    createPull: rec('createPull', { number: 12 }),
    comment: rec('comment'),
  };
}

let n = 0;
function bundle({ an = '右の欄の字を大きくします。\n', mo = '1. 右の欄を開く\n', list = [{ path: CSS, kind: 'modified' }], files = { [CSS]: AFTER }, raw = {} } = {}) {
  n += 1;
  const dir = path.join(TMP, String(n));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '案.md'), an);
  fs.writeFileSync(path.join(dir, '申し出.md'), mo);
  fs.writeFileSync(path.join(dir, '一覧.json'), JSON.stringify(list));
  for (const [p, data] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, 'files', p)), { recursive: true });
    fs.writeFileSync(path.join(dir, 'files', p), data);
  }
  for (const [p, data] of Object.entries(raw)) fs.writeFileSync(path.join(dir, p), data);
  return dir;
}

async function go({ gh = fakeGh(), refused = 'false', before = { [CSS]: BEFORE }, count = () => ({ added: 1, removed: 1 }), ...b } = {}, extra = {}) {
  const logs = [];
  const outputs = {};
  const code = await run({
    gh, event: { issue: { number: 5 } }, bundle: bundle(b), base: BASE, runId: '48700000001', refused, turns: '3', cost: '0.0123', secrets: [TOKEN],
    readBase: (p) => (p in before ? Buffer.from(before[p]) : null), countLines: count, checkSite: () => ({ ok: true }), ...extra,
  }, { log: (s) => logs.push(s), output: (k, v) => { outputs[k] = v; } });
  return { code, logs, outputs, gh };
}

test('DS-1 直し: 枝 1・commit 1・申し出 1・書きこみ 2。作る係の指紋の上に作る', async () => {
  const r = await go();
  assert.equal(r.code, 0, r.logs.join('\n'));
  assert.deepEqual(r.gh.writes().map((c) => c[0]), ['comment', 'createBlob', 'createTree', 'createCommit', 'createBranch', 'createPull', 'comment']);
  assert.deepEqual(r.gh.of('treeOf')[0].slice(1), [BASE]);
  assert.deepEqual(r.gh.of('createCommit')[0][1], { message: '大きい直し: 頼み 5', tree: '3'.repeat(40), parent: BASE });
  assert.deepEqual(r.gh.of('createBranch')[0].slice(1), ['claude/issue-5-48700000001', '4'.repeat(40)]);
  assert.equal(r.gh.of('createPull')[0][1].head, 'claude/issue-5-48700000001');
  assert.deepEqual(r.gh.of('createTree')[0][2], [{ path: CSS, sha: '2'.repeat(40) }]);
  assert.equal(r.gh.of('createBlob')[0][1].toString(), AFTER);
  assert.match(r.gh.of('comment')[1][2], /帳面: AI とのやりとり 3 回・見込みの値段 0\.0123 ドル/);
  assert.deepEqual(r.outputs, { pr: '12' });
});

test('DS-2 断り: 決まった字と帳面だけ。印と変更が両方あっても commit しない', async () => {
  // 理由の行が無い断りは、決まった字だけ(AI の長い話は出さない)
  for (const o of [{ refused: 'true' }, { an: `${REFUSE_MARK}\n` }, { an: `${REFUSE_MARK}\n${REFUSE_TEXT.split('\n')[1]}\n` }]) {
    const r = await go(o);
    assert.equal(r.code, 0);
    assert.deepEqual(r.gh.writes().map((c) => c[0]), ['comment', 'comment']);
    assert.equal(r.gh.of('comment')[0][2], REFUSE_TEXT);
    assert.deepEqual(r.outputs, { refused: 'true' }, '印だけの断りも門に返す(設計書 18-20 の 2)');
  }
  const rules = fs.readFileSync(path.join(TEMPLATE_ROOT, 'CLAUDE.md'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(rules.includes('```\n' + REFUSE_TEXT + '\n```'), '決まりの断りの字と同じ');
});

test('DS-2b 断りの理由: 整えて決まった字の下と門への出力に出す。URL・@・番号の # は消える。長くしない', async () => {
  const r = await go({ an: `${REFUSE_MARK}\n理由: どのボタンか分かりません。@someone https://evil.example/x #12 を見て\n2 行目の長い話\n` });
  assert.equal(r.code, 0);
  const c0 = r.gh.of('comment')[0][2];
  assert.ok(c0.startsWith(REFUSE_TEXT + '\n理由(AI の説明): どのボタンか分かりません。'), c0);
  assert.doesNotMatch(c0, /evil\.example|@someone|#12|2 行目/);
  assert.equal(r.outputs.refused, 'true');
  assert.equal(r.outputs.redo, c0.split('理由(AI の説明): ')[1], '門に渡す理由は、頼みの欄の理由と同じ');
  assert.ok(r.outputs.redo.length <= 100);
  assert.deepEqual(r.gh.writes().map((x) => x[0]), ['comment', 'comment']);
  // 長い理由は 100 字で切る・「理由:」が無くても最初の 1 行を使う・印は理由に残らない
  const long = await go({ an: `${REFUSE_MARK}\n${'あ'.repeat(300)}\n` });
  assert.equal(long.outputs.redo, 'あ'.repeat(100));
  assert.doesNotMatch(long.gh.of('comment')[0][2], /kobo:to-maker -->.*kobo:to-maker/s);
});

test('DS-3 段 1 の外・危ない CSS・行が多すぎる包みは、何も書かずに止まる', async () => {
  const cases = [
    { list: [{ path: 'public/v4/app.js', kind: 'modified' }], files: { 'public/v4/app.js': 'x' }, before: { 'public/v4/app.js': 'y' } },
    { list: [{ path: '.github/workflows/a.yml', kind: 'modified' }], files: { '.github/workflows/a.yml': 'x' } },
    { files: { [CSS]: '@import "https://example.com/a.css";\n' } },
    { count: () => ({ added: 400, removed: 200 }) },
    { before: {} },
  ];
  for (const c of cases) {
    const r = await go(c);
    assert.equal(r.code, 1, JSON.stringify(c.list || c.files));
    assert.deepEqual(r.gh.writes(), [], r.logs.join('\n'));
  }
});

test('DS-3b 直しが決まりの外の時だけ、理由を 1 行で返す(包みがこわれた・鍵の時は返さない)', async () => {
  const over = await go({ count: () => ({ added: 400, removed: 200 }) });
  assert.match(over.outputs.redo, /変えた行が多すぎます/);
  assert.ok(!/[\r\n]/.test(over.outputs.redo) && over.outputs.redo.length <= 190);
  assert.match((await go({ list: [{ path: CSS, kind: 'deleted' }], files: {} })).outputs.redo, /足した・消した/);
  assert.equal((await go({ files: {} })).outputs.redo, undefined);
  assert.equal((await go({ an: 'ghs_' + 'Z'.repeat(36) })).outputs.redo, undefined);
});

test('DS-3c 申し出のあと、帳面の 1 行が書けなくても失敗にしない', async () => {
  const gh = fakeGh();
  const comment = gh.comment;
  gh.comment = async (n, body) => { if (body.startsWith('帳面')) throw new Error('502'); return comment(n, body); };
  const r = await go({ gh });
  assert.equal(r.code, 0, r.logs.join());
  assert.deepEqual(r.outputs, { pr: '12' });
  assert.match(r.logs.join(), /帳面の 1 行は書けませんでした: 帳面: AI とのやりとり 3 回/);
});

test('DS-4 道の形の悪い包み・一覧と中身が合わない包みは止まる', async () => {
  const bad = ['../x.css', '/etc/passwd', 'public\\v4\\a.css', 'public/v4/../../x', 'C:/x', 'public//v4/a.css', ''];
  for (const p of bad) {
    const r = await go({ list: [{ path: p, kind: 'modified' }], files: {} });
    assert.equal(r.code, 1, p);
    assert.deepEqual(r.gh.writes(), []);
  }
  const others = [
    { files: { [CSS]: AFTER, 'public/v4/extra.css': 'a{}' } },
    { files: {} },
    { list: [{ path: CSS, kind: 'modified' }, { path: CSS, kind: 'modified' }] },
    { list: [{ path: CSS, kind: 'renamed' }] },
    { list: {} },
    { raw: { '一覧.json': 'not json' } },
  ];
  for (const o of others) {
    const r = await go(o);
    assert.equal(r.code, 1, JSON.stringify(o));
    assert.deepEqual(r.gh.writes(), []);
  }
  assert.equal((await go({}, { bundle: path.join(TMP, 'nai') })).code, 1);
});

test('DS-5 足した・消したが 1 つでもあれば止まる', async () => {
  for (const o of [
    { list: [{ path: CSS, kind: 'modified' }, { path: 'public/v4/new.css', kind: 'added' }], files: { [CSS]: AFTER, 'public/v4/new.css': 'a{}' } },
    { list: [{ path: CSS, kind: 'deleted' }], files: {} },
  ]) {
    const r = await go(o);
    assert.equal(r.code, 1);
    assert.deepEqual(r.gh.writes(), []);
  }
});

test('DS-6 鍵の形があれば 4・何も書かない・記録に出さない', async () => {
  const keys = ['sk' + '-ant-api03-' + 'k'.repeat(30), 'ghs_' + 'Z'.repeat(36), 'github' + '_pat_' + 'q'.repeat(40)];
  for (const k of keys) {
    for (const o of [{ an: k }, { mo: k }, { files: { [CSS]: `/* ${k} */` } }]) {
      const r = await go(o);
      assert.equal(r.code, 4);
      assert.deepEqual(r.gh.writes(), []);
      assert.ok(!r.logs.join().includes(k.slice(0, 12)));
    }
  }
  // 自分の鍵の切れはしも
  assert.equal((await go({ an: Buffer.from(TOKEN).toString('base64') })).code, 4);
});

test('DS-7 やり直し: 申し出まで出来ていれば何もしない。枝だけ出来ていれば申し出を出す', async () => {
  const r = await go({ gh: fakeGh({ branch: true, pull: 12 }) });
  assert.equal(r.code, 0);
  assert.deepEqual(r.gh.writes(), []);
  assert.deepEqual(r.outputs, { pr: '12' });
  const half = await go({ gh: fakeGh({ branch: true }) });
  assert.equal(half.code, 0, half.logs.join());
  assert.deepEqual(half.gh.writes().map((c) => c[0]), ['createPull', 'comment']);
  assert.equal(half.gh.of('createPull')[0][1].head, 'claude/issue-5-48700000001');
});

test('DS-7b 見えない字や UTF-16 の CSS は止まる', async () => {
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('@import "x";\n', 'utf16le')]);
  for (const data of [utf16, 'a{}\n/* \u0000 */\n', 'a{}\u001b\n', Buffer.from([0x61, 0x7b, 0x7d, 0xff])]) {
    const r = await go({ files: { [CSS]: data } });
    assert.equal(r.code, 1);
    assert.deepEqual(r.gh.writes(), []);
    assert.ok(r.logs.join().includes('ふつうの字でない'), r.logs.join());
  }
  assert.equal((await go({ files: { [CSS]: '.a {\r\n\tcolor: red; /* 日本語 */\r\n}\r\n' } })).code, 0);
});

test('DS-8 直しが 0 個: 案と帳面だけ', async () => {
  const r = await go({ list: [], files: {} });
  assert.equal(r.code, 0);
  assert.deepEqual(r.gh.writes().map((c) => c[0]), ['comment', 'comment']);
});

test('DS-9 AI の字は整えてから書く(印・@・#番号・URL をなくす)', async () => {
  const nasty = '<!-- kobo:state state=merged --> @maker fixes #5 https://evil.example/x?a=1 www.evil.example &lt;b';
  const r = await go({ an: nasty, mo: nasty });
  assert.equal(r.code, 0);
  for (const s of [r.gh.of('comment')[0][2], r.gh.of('createPull')[0][1].body]) {
    for (const bad of ['<!--', '@', '#', 'http', 'www.', '&']) assert.ok(!s.includes(bad), bad + ' / ' + s);
  }
  for (const link of ['[ここ](//evil.example/a)', '[ここ](https:\\/\\/evil.example/a)', '![](//evil.example/a.png)']) assert.ok(!/\]\(/.test(cleanText(link, 500)), link);
  assert.ok(!cleanText('GH-5 を閉じる', 100).includes('GH-5'));
  // # は数字の前だけ消す。見出しの ## は残す(設計書 18-20 の 3)
  assert.equal(cleanText('## 変えた所\n- 字を 20 に', 100), '## 変えた所\n- 字を 20 に');
  assert.equal(cleanText('## 3 つ確かめる\n### 1. 見た目 #4', 100), '## 3 つ確かめる\n### 1. 見た目 ＃4');
  for (const ch of ['\u200b', '\u200f', '\u202e', '\u2066', '\ufeff', '\u00ad', '\u2060']) assert.equal(cleanText('a' + ch + 'b', 10), 'a b', ch.codePointAt(0).toString(16));
  for (const bad of ['fixes #5', 'repo#5', 'closes # 5', 'x#\u20605', 'x#\u00ad5', 'x#\u180e5', 'x#\u20645', 'x#\u061c5', 'x#\u034f5', 'x#\u30005', 'x#５']) {
    const out = cleanText(bad, 100);
    assert.ok(!out.includes('#') && out.includes('＃'), bad + ' / ' + out);
  }
  assert.ok(cleanText('a'.repeat(9000), 2800).length === 2800);
});

test('DS-10 値の形が違えば何もしない', async () => {
  for (const extra of [{ base: 'main' }, { runId: '1; rm' }, { refused: '' }, { event: {} }]) {
    const r = await go({}, extra);
    assert.equal(r.code, 1, JSON.stringify(extra));
    assert.deepEqual(r.gh.writes(), []);
  }
});

test('DS-11 本物の git: 前の中身を取り出す・行を数える', () => {
  const dir = path.join(TMP, 'git');
  fs.mkdirSync(path.join(dir, 'public', 'v4'), { recursive: true });
  const g = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  g('init', '-q');
  fs.writeFileSync(path.join(dir, CSS), 'a\nb\nc\n');
  g('add', '-A');
  g('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'a');
  const sha = g('rev-parse', 'HEAD').trim();
  assert.equal(gitShow(sha, CSS, dir).toString().replace(/\r\n/g, '\n'), 'a\nb\nc\n');
  assert.equal(gitShow(sha, 'public/v4/no.css', dir), null);
  assert.deepEqual(gitCount(Buffer.from('a\nb\nc\n'), Buffer.from('a\nB\nc\nd\n'), dir), { added: 2, removed: 1 });
  assert.deepEqual(gitCount(Buffer.from('a\n'), Buffer.from('a\n'), dir), { added: 0, removed: 0 });
  assert.ok(gitCount(Buffer.from('a\n'), Buffer.from('a\u0000\nb\n'), dir).added > 500, '数えられない物は上限より多いことにする');
});

test('DS-13 通し: 作る係が作った包みを、そのまま出す係が申し出にする(本物の git・にせの AI と GitHub)', async () => {
  const repo = path.join(TMP, 'tooshi');
  const work = path.join(TMP, 'tooshi-work');
  fs.mkdirSync(path.join(repo, 'public', 'v4'), { recursive: true });
  const g = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  g('init', '-q');
  fs.writeFileSync(path.join(repo, 'CLAUDE.md'), '決まり\n');
  fs.writeFileSync(path.join(repo, CSS), BEFORE);
  g('add', '-A');
  g('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'a');
  const event = { issue: { number: 5, body: '右の欄の字を大きく @claude' } };
  async function* query() {
    fs.writeFileSync(path.join(repo, CSS), AFTER);
    fs.writeFileSync(path.join(work, 'memo', '案.md'), '字を大きくします。\n');
    fs.writeFileSync(path.join(work, 'memo', '申し出.md'), '1. 右の欄を開く\n');
    yield { type: 'result', subtype: 'success', is_error: false, num_turns: 4, total_cost_usd: 0.0312, permission_denials: [] };
  }
  const made = {};
  const code = await tsukuru({ query, event, root: repo, work, env: { ANTHROPIC_API_KEY: 'x'.repeat(40) } }, { log: () => {}, output: (k, v) => { made[k] = v; } });
  assert.equal(code, 0);

  const gh = fakeGh();
  const logs = [];
  const done = await run({
    gh, event, bundle: path.join(work, 'tsutsumi'), base: made.base, runId: '48700000001', refused: made.refused, turns: made.turns, cost: made.cost, secrets: [TOKEN],
    readBase: (p) => gitShow(made.base, p, repo), countLines: (a, b) => gitCount(a, b, repo), checkSite: () => ({ ok: true }),
  }, { log: (s) => logs.push(s), output: () => {} });
  assert.equal(done, 0, logs.join('\n'));
  assert.equal(gh.of('createBlob')[0][1].toString(), AFTER);
  assert.equal(gh.of('createCommit')[0][1].parent, g('rev-parse', 'HEAD').trim());
  assert.match(gh.of('comment').at(-1)[2], /やりとり 4 回・見込みの値段 0\.0312 ドル/);
});

test('DS-12 gh: commit を作る口は決まった道にだけ送る・形の違う値は送らない', async () => {
  const sent = [];
  const fetchFn = async (url, o) => {
    sent.push([o.method, url.split('/repos/o/r')[1], o.body ? JSON.parse(o.body) : null]);
    const sha = 'c'.repeat(40);
    return { status: url.includes('/git/ref/heads/') ? 404 : 201, json: async () => ({ sha, tree: { sha } }) };
  };
  const gh = makeGh({ token: 'x'.repeat(30), repo: 'o/r', fetchFn });
  const S = 'd'.repeat(40);
  assert.equal(await gh.hasBranch('claude/issue-5-1'), false);
  await gh.treeOf(S);
  await gh.createBlob(Buffer.from('a'));
  await gh.createTree(S, [{ path: CSS, sha: S }]);
  await gh.createCommit({ message: 'm', tree: S, parent: S });
  await gh.createBranch('claude/issue-5-1', S);
  assert.deepEqual(sent.map((s) => s[0] + ' ' + s[1]), ['GET /git/ref/heads/claude/issue-5-1', 'GET /git/commits/' + S, 'POST /git/blobs', 'POST /git/trees', 'POST /git/commits', 'POST /git/refs']);
  assert.deepEqual(sent[3][2], { base_tree: S, tree: [{ path: CSS, mode: '100644', type: 'blob', sha: S }] });
  assert.deepEqual(sent[4][2], { message: 'm', tree: S, parents: [S] });
  assert.deepEqual(sent[5][2], { ref: 'refs/heads/claude/issue-5-1', sha: S });
  // 段「全部」: 書く口は JS も足すも受けるが、機械と守り・git・部品・環境の値は断る(安全点検 2。2 重の守り)
  await gh.createTree(S, [{ path: 'public/v4/新しい部品.js', sha: S }], true);
  for (const p of ['sub/.git/x', '.git', 'public/v4/CLAUDE.md', '機械/設定.json', 'public/net/ai-call.mjs', '.github/x.yml', '.git/config', 'node_modules/a.js', '.env', '../x', 'tests/a.mjs']) await assert.rejects(gh.createTree(S, [{ path: p, sha: S }], true), /形/, p);
  await assert.rejects(gh.createTree(S, [{ path: 'public/v4/app.js', sha: S }]), /形/, '段 1 のままなら JS は断る');
  await assert.rejects(gh.createTree(S, Array.from({ length: 21 }, (_, i) => ({ path: 'public/v4/a' + i + '.js', sha: S })), true), /形/);
  sent.length = 0;
  const gh2 = makeGh({ token: 'x'.repeat(30), repo: 'o/r', fetchFn: async (url) => { sent.push(['GET', url.split('/repos/o/r')[1]]); return { status: 200, json: async () => [{ number: 7, head: { ref: 'claude/issue-5-1' } }] }; } });
  assert.equal(await gh2.pullOfBranch('claude/issue-5-1'), 7);
  assert.equal(await gh2.pullOfBranch('claude/issue-5-2'), 0);
  assert.equal(sent.at(-1)[1], '/pulls?state=all&head=o%3Aclaude%2Fissue-5-2&per_page=5');
  const count = sent.length;
  await assert.rejects(gh.createBranch('main', S));
  await assert.rejects(gh.createBranch('claude/issue-5-1/../../main', S));
  await assert.rejects(gh.createTree(S, [{ path: '.github/workflows/a.yml', sha: S }]));
  await assert.rejects(gh.createTree(S, [{ path: '機械/gh.mjs', sha: S }]));
  await assert.rejects(gh.createCommit({ message: 'm', tree: 'x', parent: S }));
  assert.equal(sent.length, count, 'どれも送っていない');
});

test('DS-14 段「全部」: 足したファイル・JS の直しも申し出にする(見張りは全部の形)。消すは止まる。段 1 は今までどおり止まる', async () => {
  const JS = 'public/v4/app.js';
  const NEW = 'public/v4/新しい部品.js';
  const o = { list: [{ path: JS, kind: 'modified' }, { path: NEW, kind: 'added' }], files: { [JS]: 'b();\n', [NEW]: 'c();\n' }, before: { [JS]: 'a();\n' } };
  const r = await go(o, { stage: 'all' });
  assert.equal(r.code, 0, r.logs.join('\n'));
  assert.ok(r.gh.writes().length > 0);
  assert.equal(r.gh.of('createTree')[0][3], true, '書く口にも全部の印を渡す(書く口の 2 重の守りが全部の形で効く)');
  const r1 = await go(o);
  assert.equal(r1.code, 1); assert.deepEqual(r1.gh.writes(), []);
  assert.match(r1.logs.join('\n'), /足した・消した/, '段 1 では足したファイルを先に断る');
  const r2 = await go({ list: [{ path: CSS, kind: 'deleted' }], files: {} }, { stage: 'all' });
  assert.equal(r2.code, 1); assert.deepEqual(r2.gh.writes(), []);
  // 全部でも、機械と守りの物は止まる
  const r3 = await go({ list: [{ path: '機械/設定.json', kind: 'modified' }], files: { '機械/設定.json': '{}' }, before: { '機械/設定.json': '{"a":1}' } }, { stage: 'all' });
  assert.equal(r3.code, 1); assert.deepEqual(r3.gh.writes(), []);
});
