// 機械の係(門・入れる係・戻す係・配る係・段の行・gh)の試験。にせの GitHub(手元の入れ物)で動かす。本物には送らない。
// 設計書_使いながら直すAI 15-3・15-5。外すと落ちる: 権限・印・指紋・確かめ・見張り・持ち主・main が進んだ時・fork・作り手を 1 つずつ外す。
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readState } from '../public/net/gh-call.mjs';
import { stateLine, cleanReasons, NOTES } from '../機械/段の行.mjs';
import { makeGh } from '../機械/gh.mjs';
import { gateBefore, gateAfter, afterArgs } from '../機械/門.mjs';
import { runPut } from '../機械/入れる係.mjs';
import { runRevert } from '../機械/戻す係.mjs';
import { deliverBefore, deliverAfter, overlay, previewOrigin } from '../機械/配る係.mjs';
import { jstDayStart, banName, loadConfig, isRevertBranch, issueOfPull, modeOf } from '../機械/共通.mjs';
import { safeCleanTmp } from './_片づけ.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `kikai-${process.pid}-${Date.now()}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { try { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 500 }); } catch (e) { console.log('掃除できませんでした: ' + e.message); } });

const REPO = 'kobo-org/kobo';
const MAKE = 'kobo-tsukuru[bot]';
const PUT = 'kobo-ireru[bot]';
const CFG = { makeApp: MAKE, putApp: PUT, pages: 'no-ko-do', limits: { day: 8, person: 4, request: 4 }, owner: 'mochinushi', makers: ['tsukurite'] };
const S = (c) => c.repeat(40);
const NOW = Date.UTC(2026, 11, 10, 5, 0); // 日本時間 14:00
const human = (login) => ({ login, type: 'User' });
const bot = (login) => ({ login, type: 'Bot' });

// にせの GitHub(機械の gh と同じ形の入れ物)
function fakeGh(o = {}) {
  const g = {
    repo: REPO, calls: [], written: [], removed: [], closed: [], merged: [], tags: [], updated: [], pullsMade: [],
    perms: { designer: 'write', mochinushi: 'admin', tsukurite: 'write', reader: 'read', ...o.perms },
    issues: { 7: { number: 7, state: 'open', user: human('designer'), body: '', isPull: false, labels: ['kobo-big'] }, ...o.issues },
    commentData: o.comments || {},
    runsList: o.runs || [], jobsList: o.jobs || {}, checkRuns: o.checkRuns,
    pullMap: o.pulls || {},
    mainSha: o.mainSha || S('b'),
    mergeOk: o.mergeOk !== false, updateOk: o.updateOk !== false,
    async permission(l) { return this.perms[l] || 'none'; },
    async issue(n) { if (!this.issues[n]) throw new Error('404'); return this.issues[n]; },
    async comments(n) { return [...(this.commentData[n] || []), ...this.written.filter((w) => w.n === n).map((w) => ({ body: w.body, user: bot(PUT) }))]; },
    async comment(n, body) { this.written.push({ n, body }); },
    async removeLabel(n, l) { this.removed.push([n, l]); },
    async closeIssue(n) { this.closed.push(['issue', n]); },
    async closePull(n) { this.closed.push(['pull', n]); },
    async runs(file, q = {}) {
      if (file === 'kobo-check.yml') return this.checkRuns ?? [{ id: 5, status: 'completed', conclusion: 'success', head_sha: q.headSha, event: 'pull_request' }];
      return this.runsList;
    },
    async jobs(id) { return this.jobsList[id] || []; },
    async pulls() { return Object.values(this.pullMap); },
    async pull(n) { if (!this.pullMap[n]) throw new Error('404'); return this.pullMap[n]; },
    async merge(n, sha) { this.merged.push([n, sha]); return this.mergeOk ? { ok: true, sha: S('f') } : { ok: false, status: 405 }; },
    async updateBranch(n, sha) { this.updated.push([n, sha]); return this.updateOk ? { ok: true } : { ok: false, status: 422 }; },
    async branchSha() { return this.mainSha; },
    async tag(name, sha) { this.tags.push([name, sha]); return true; },
    async createPull(p) { this.pullsMade.push(p); return { number: 30, head: { sha: S('e'), ref: p.head } }; },
  };
  return g;
}
const lastState = (g, n) => readState(g.written.filter((w) => w.n === n).map((w) => ({ body: w.body, user: bot(PUT) })), [PUT]);
const appPull = (o = {}) => ({ number: 12, state: 'open', user: bot(MAKE), body: '', head: { sha: S('a'), ref: 'claude/issue-7-20261210', repo: REPO }, base: { ref: 'main', repo: REPO }, ...o });

// ---- 段の行 ----
test('K-1 段の行: 作った行を工房の readState が同じに読む(base つき)・形の違う値は作らない', () => {
  const body = stateLine({ state: 'passed', pr: 12, sha: S('a'), base: S('b') }, 'passed');
  const r = readState([{ body, user: bot(PUT) }], [PUT]);
  assert.deepEqual(r, { state: 'passed', pr: 12, sha: S('a'), base: S('b'), ver: null, note: NOTES.passed });
  const m = readState([{ body: stateLine({ state: 'merged', pr: 12, sha: S('a'), ver: 'kobo-ban-20261210-1400' }, 'merged'), user: bot(PUT) }], [PUT]);
  assert.equal(m.ver, 'kobo-ban-20261210-1400');
  assert.throws(() => stateLine({ state: 'nope' }));
  assert.throws(() => stateLine({ state: 'passed', sha: 'xyz' }));
  assert.throws(() => stateLine({ state: 'passed', base: 'main' }));
  assert.throws(() => stateLine({ state: 'merged', ver: 'main' }));
  assert.throws(() => stateLine({ state: 'failed' }, 'なにか'));
  const lines = cleanReasons(['@someone を呼ぶ <b>x</b> --> と ' + String.fromCharCode(0x202e), 'a'.repeat(400)]);
  assert.ok(!lines.join('').includes('@') && !lines.join('').includes('<') && !lines.join('').includes(String.fromCharCode(0x202e)));
  assert.ok(lines.join('').length <= 320);
  for (const w of Object.values(NOTES)) assert.ok([...w].length <= 30 && (w.match(/、/g) || []).length <= 2, w);
});

test('K-2 日と版の名前は日本時間', () => {
  assert.equal(jstDayStart(NOW), '2026-12-09T15:00:00.000Z');
  assert.equal(banName(NOW), 'kobo-ban-20261210-1400');
  assert.equal(jstDayStart(Date.UTC(2026, 11, 10, 16, 0)), '2026-12-10T15:00:00.000Z');
});

test('K-3 機械/設定.json が空のあいだは、どの係も何もしない(準備中)', async () => {
  const cfg = { ...loadConfig(), makeApp: '', putApp: '' }; // 置き場では設定.json に名前が入るので、空の設定をここで作る(批判係 2026-12-10)
  const g = fakeGh();
  assert.equal((await gateBefore({ event: {}, gh: g, cfg })).why, 'notReady');
  assert.equal((await runPut({ event: {}, gh: g, cfg })).did, 'notReady');
  assert.equal((await runRevert({ event: {}, gh: g, cfg })).did, 'notReady');
  assert.equal((await deliverBefore({ event: {}, gh: g, cfg })).why, 'notReady');
  assert.equal(g.written.length, 0);
});

// ---- 門 ----
const commentEv = (who = human('designer'), body = '@claude 直して', n = 7) => ({ action: 'created', issue: { number: n }, comment: { user: who, body } });

test('K-4 門: 書く権限のある人の @claude だけで動き、working を書く', async () => {
  const g = fakeGh();
  const r = await gateBefore({ event: commentEv(), gh: g, cfg: CFG, now: NOW });
  assert.equal(r.go, true);
  assert.equal(lastState(g, 7).state, 'working');
  const opened = await gateBefore({ event: { action: 'opened', issue: { number: 7, user: human('designer'), body: '本文\n\n@claude' } }, gh: fakeGh(), cfg: CFG, now: NOW });
  assert.equal(opened.go, true);
});

test('K-5 門: 止まる(書かない): @claude なし・書き直し・人でない・読むだけの人・印の無い欄・PR・閉じた欄', async () => {
  const cases = [
    [commentEv(human('designer'), 'ありがとう'), 'noTrigger'],
    [{ ...commentEv(), action: 'edited' }, 'noTrigger'],
    [commentEv(bot(MAKE)), 'notUser'],
    [commentEv(human('reader')), 'notWriter'],
    [commentEv(human('stranger')), 'notWriter'],
  ];
  for (const [ev, why] of cases) {
    const g = fakeGh();
    const r = await gateBefore({ event: ev, gh: g, cfg: CFG, now: NOW });
    assert.equal(r.go, false); assert.equal(r.why, why); assert.equal(g.written.length, 0, why);
  }
  for (const issue of [{ labels: [] }, { isPull: true }, { state: 'closed' }]) {
    const g = fakeGh({ issues: { 7: { number: 7, state: 'open', user: human('designer'), body: '', isPull: false, labels: ['kobo-big'], ...issue } } });
    assert.equal((await gateBefore({ event: commentEv(), gh: g, cfg: CFG, now: NOW })).why, 'notRequest');
  }
});

test('K-6 門: 上限(頼み 4 回・1 日 8・1 人 4)と混み具合で止まり、段の行を書く', async () => {
  const w = (n) => Array.from({ length: n }, () => ({ body: stateLine({ state: 'working' }, 'working'), user: bot(PUT) }));
  let g = fakeGh({ comments: { 7: w(4) } });
  assert.equal((await gateBefore({ event: commentEv(), gh: g, cfg: CFG, now: NOW })).why, 'limitRequest');
  assert.equal(lastState(g, 7).state, 'limit');
  // 人の書いた working の行は数えない(人が書いても上限を使い切らせられない・逃げられない)
  g = fakeGh({ comments: { 7: Array.from({ length: 4 }, () => ({ body: stateLine({ state: 'working' }, 'working'), user: human('designer') })) } });
  assert.equal((await gateBefore({ event: commentEv(), gh: g, cfg: CFG, now: NOW })).go, true);

  const today = '2026-12-10T01:00:00Z';
  const runs = (n, actor) => Array.from({ length: n }, (_, i) => ({ id: 100 + i, status: 'completed', conclusion: 'success', created_at: today, actor }));
  const done = (rs) => Object.fromEntries(rs.map((r) => [r.id, [{ name: 'gate', status: 'completed', conclusion: 'success' }, { name: 'claude', status: 'completed', conclusion: 'success' }]]));
  let rs = runs(8, 'other');
  g = fakeGh({ runs: rs, jobs: done(rs) });
  assert.equal((await gateBefore({ event: commentEv(), gh: g, cfg: CFG, now: NOW })).why, 'limitDay');
  rs = runs(4, 'designer');
  g = fakeGh({ runs: rs, jobs: done(rs) });
  assert.equal((await gateBefore({ event: commentEv(), gh: g, cfg: CFG, now: NOW })).why, 'limitPerson');
  // Claude まで進まなかった回(門で止まった)は数えない・きのうの回も数えない
  rs = [...runs(8, 'designer'), { id: 300, status: 'completed', conclusion: 'success', created_at: '2026-12-09T10:00:00Z', actor: 'designer' }];
  const jobs = Object.fromEntries(rs.map((r) => [r.id, [{ name: 'claude', status: 'completed', conclusion: 'skipped' }]]));
  g = fakeGh({ runs: rs, jobs });
  assert.equal((await gateBefore({ event: commentEv(), gh: g, cfg: CFG, now: NOW })).go, true);
  // 自分の実行は数えない・ほかの Claude が動いていたら busy
  rs = [{ id: 400, status: 'in_progress', conclusion: null, created_at: today, actor: 'x' }];
  g = fakeGh({ runs: rs, jobs: { 400: [{ name: 'claude', status: 'in_progress', conclusion: null }] } });
  assert.equal((await gateBefore({ event: commentEv(), gh: g, cfg: CFG, now: NOW })).why, 'busy');
  assert.equal(lastState(g, 7).state, 'busy');
  g = fakeGh({ runs: rs, jobs: { 400: [{ name: 'claude', status: 'in_progress', conclusion: null }] } });
  assert.equal((await gateBefore({ event: commentEv(), gh: g, cfg: CFG, now: NOW, runId: 400 })).go, true);
});

const RUN = 48700000001;
const BR = `claude/issue-7-${RUN}`;
const afterOf = (g, o = {}) => gateAfter({ event: commentEv(), gh: g, cfg: CFG, claude: 'success', dasu: 'success', refused: 'false', runId: RUN, ...o });
const runPull = (o = {}) => appPull({ head: { sha: S('a'), ref: BR, repo: REPO }, ...o });

test('K-7 門(後): この回の枝の申し出があれば checking・前の回や人の申し出は選ばない', async () => {
  let g = fakeGh({ pulls: { 12: runPull(), 13: runPull({ number: 13, user: human('designer') }) } });
  const r = await afterOf(g);
  assert.equal(r.wrote, 'checking'); assert.equal(r.pr, 12, '人が作った同じ名前の枝は選ばない');
  assert.deepEqual([lastState(g, 7).pr, lastState(g, 7).sha], [12, S('a')]);
  // 前の回の申し出だけがある(今回は直しが 0 個だった)
  g = fakeGh({ pulls: { 12: appPull() } });
  assert.equal((await afterOf(g)).wrote, 'stopped');
  assert.equal(lastState(g, 7).note, NOTES.noPull);
  g = fakeGh({ pulls: { 12: runPull({ head: { sha: S('a'), ref: `claude/issue-70-${RUN}`, repo: REPO } }) } });
  assert.equal((await afterOf(g)).wrote, 'stopped', '7 と 70 を取り違えない');
});

test('K-7b 門(後): 作る係と出す係の組み合わせ 5 つ・作る係が動かなければ書かない', async () => {
  const cases = [
    [{ claude: 'cancelled', dasu: 'skipped', refused: '' }, 'timeout', NOTES.timeout],
    [{ claude: 'failure', dasu: 'skipped', refused: '' }, 'stopped', NOTES.stopped],
    [{ dasu: 'failure' }, 'stopped', NOTES.stopped],
    [{ refused: 'true' }, 'stopped', NOTES.toMaker],
    [{}, 'checking', NOTES.checking],
  ];
  for (const [o, wrote, note] of cases) {
    const g = fakeGh({ pulls: { 12: runPull() } });
    assert.equal((await afterOf(g, o)).wrote, wrote, JSON.stringify(o));
    assert.equal(lastState(g, 7).note, note, JSON.stringify(o));
  }
  const g = fakeGh();
  assert.equal((await afterOf(g, { claude: 'skipped', dasu: 'skipped' })).wrote, null);
  assert.equal(g.written.length, 0);
});

test('K-7f 門(後): 同じ頼みの前の申し出だけを閉じる(checking の時だけ・番号の小さい物だけ)', async () => {
  const mk = (n, o = {}) => appPull({ number: n, head: { sha: S('a'), ref: 'claude/issue-7-' + (4870000000 + n), repo: REPO }, ...o });
  const pulls = {
    5: mk(5), 6: mk(6),
    8: mk(8, { user: human('designer') }), // 人の申し出
    9: mk(9, { head: { sha: S('a'), ref: 'claude/issue-70-1', repo: REPO } }), // ほかの頼み(70)
    10: mk(10, { head: { sha: S('a'), ref: 'claude/issue-7-x', repo: REPO } }), // 形の違う枝
    11: mk(11, { state: 'closed' }),
    12: runPull(),
    13: mk(13), // 後から出た申し出
    4: mk(4, { user: bot('other-app[bot]') }), // ほかのアプリの申し出
  };
  let g = fakeGh({ pulls });
  const r = await afterOf(g);
  assert.equal(r.wrote, 'checking');
  assert.deepEqual(r.closed, [5, 6]);
  assert.deepEqual(g.closed, [['pull', 5], ['pull', 6]]);
  // 落ちた・止まった・出なかった・断った時は、前のよい申し出を閉じない
  for (const o of [{ dasu: 'failure', redo: 'x' }, { claude: 'failure', dasu: 'skipped' }, { refused: 'true' }, { claude: 'cancelled' }]) {
    g = fakeGh({ pulls: { 5: mk(5), 12: runPull() } });
    await afterOf(g, o);
    assert.deepEqual(g.closed, [], JSON.stringify(o));
  }
  g = fakeGh({ pulls: { 5: mk(5) } }); // 今回の申し出が無い
  await afterOf(g);
  assert.deepEqual(g.closed, []);
  // 閉じられなくても checking は書いてあり、失敗にしない
  g = fakeGh({ pulls: { 5: mk(5), 12: runPull() } });
  g.closePull = async () => { throw new Error('403'); };
  const r2 = await afterOf(g);
  assert.equal(r2.wrote, 'checking'); assert.deepEqual(r2.closed, []);
  // 2 回目の一覧が読めなくても失敗にしない
  g = fakeGh({ pulls: { 5: mk(5), 12: runPull() } });
  let n = 0; const orig = g.pulls.bind(g); g.pulls = async () => { if (n++) throw new Error('502'); return orig(); };
  const r3 = await afterOf(g);
  assert.equal(r3.wrote, 'checking'); assert.deepEqual(r3.closed, []);
  // 今回の枝の申し出がもう閉じていたら、選ばない(前の申し出も閉じない)
  g = fakeGh({ pulls: { 5: mk(5), 12: runPull({ state: 'closed' }) } });
  assert.equal((await afterOf(g)).wrote, 'stopped'); assert.deepEqual(g.closed, []);
});

test('K-7c 門(後)の値の読み方: 4 つそろって決まった形の時だけ', () => {
  const ok = ['後', '--作る', 'success', '--出す', 'failure', '--断り', '', '--理由', ''];
  assert.deepEqual(afterArgs(ok), { claude: 'success', dasu: 'failure', refused: '', redo: '' });
  const set = (i, v) => ok.map((x, j) => (j === i ? v : x));
  for (const bad of [['後'], ok.slice(0, 7), set(2, 'ok'), set(4, ''), set(6, 'yes'), set(8, 'x'.repeat(201))]) {
    assert.equal(afterArgs(bad), null, bad.join(' '));
  }
});

test('K-7e 門(後): 直しが決まりの外で止まった時は、理由つきの failed(画面に[言い直す]が出る段)', async () => {
  const g = fakeGh();
  assert.equal((await afterOf(g, { dasu: 'failure', redo: '変えた行が多すぎます(900 行) @designer' })).wrote, 'failed');
  const st = lastState(g, 7);
  assert.equal(st.state, 'failed');
  assert.ok(st.note.startsWith(NOTES.watchFail) && st.note.includes('900 行') && !st.note.includes('@'), st.note);
  // 作る係が失敗した時は、理由があっても stopped
  assert.equal((await afterOf(fakeGh(), { claude: 'failure', dasu: 'skipped', redo: 'x' })).wrote, 'stopped');
});

test('K-7f 門(前): 前の書きこみは、書く権限のある人の @claude だけ・今回の分は入れない・新しいほうから 5 つ', async () => {
  const c = (id, who, body) => ({ id, body, user: who, created_at: '' });
  const list = [
    c(1, human('designer'), '@claude いちばん古い'),
    c(2, human('designer'), '@claude 2'),
    c(3, human('reader'), '@claude 読むだけの人'),
    c(4, bot(PUT), '@claude 機械'),
    c(5, human('designer'), 'ただの感想'),
    ...[6, 7, 8, 9].map((i) => c(i, human('tsukurite'), `@claude ${i}`)),
    c(10, human('designer'), '@claude 今回'),
  ];
  const g = fakeGh({ comments: { 7: list } });
  const ev = { ...commentEv(), comment: { id: 10, user: human('designer'), body: '@claude 今回' } };
  const r = await gateBefore({ event: ev, gh: g, cfg: CFG, now: NOW });
  assert.equal(r.go, true);
  assert.deepEqual(r.history, ['@claude 2', '@claude 6', '@claude 7', '@claude 8', '@claude 9']);
});

test('K-7d 門: 出す係が申し出を作っている間も busy', async () => {
  const rs = [{ id: 400, status: 'in_progress', conclusion: null, created_at: '2026-12-10T01:00:00Z', actor: 'x' }];
  const g = fakeGh({ runs: rs, jobs: { 400: [{ name: 'claude', status: 'completed', conclusion: 'success' }, { name: 'dasu', status: 'in_progress', conclusion: null }] } });
  assert.equal((await gateBefore({ event: commentEv(), gh: g, cfg: CFG, now: NOW })).why, 'busy');
});

// ---- 入れる係 ----
const passedComments = (o = {}) => [
  { body: stateLine({ state: 'passed', pr: 12, sha: S('a'), base: S('b') }, 'passed'), user: bot(PUT) },
  { body: `<!-- kobo:seen sha=${o.seen || S('a')} -->\n全員に入れてください`, user: human(o.seer || 'designer') },
];
const labelEv = (label = 'kobo:merge', sender = human('designer'), n = 7) => ({ action: 'labeled', label: { name: label }, issue: { number: n }, sender });
const okWatch = async () => ({ ok: true, reasons: [], needOwner: false, files: [] });

test('K-8 入れる係: 全部合う時だけ、指紋つきで Merge → 版の印 → merged・欄を閉じる・印を外す', async () => {
  const g = fakeGh({ comments: { 7: passedComments() }, pulls: { 12: appPull() } });
  const r = await runPut({ event: labelEv(), gh: g, cfg: CFG, watch: okWatch, now: NOW });
  assert.equal(r.did, 'merged');
  assert.deepEqual(g.merged, [[12, S('a')]]);
  assert.deepEqual(g.tags, [['kobo-ban-20261210-1400', S('f')]]);
  const st = lastState(g, 7);
  assert.equal(st.state, 'merged'); assert.equal(st.ver, 'kobo-ban-20261210-1400');
  assert.deepEqual(g.removed, [[7, 'kobo:merge']]);
  assert.deepEqual(g.closed, [['issue', 7]]);
  // 頼んだ本人でなくても、書く権限があれば入れられる(決定事項 2026-12-10 / 13)
  const g2 = fakeGh({ comments: { 7: passedComments({ seer: 'tsukurite' }) }, pulls: { 12: appPull() } });
  assert.equal((await runPut({ event: labelEv('kobo:merge', human('tsukurite')), gh: g2, cfg: CFG, watch: okWatch, now: NOW })).did, 'merged');
});

test('K-9 入れる係: 止まる(Merge しない・印は外す)', async () => {
  const cases = [
    ['人でない(アプリが付けた印)', { event: labelEv('kobo:merge', bot(MAKE)) }, 'notUser'],
    ['読むだけの人', { event: labelEv('kobo:merge', human('reader')) }, 'notWriter'],
    ['見た指紋を書いたのが別の人', { comments: passedComments({ seer: 'tsukurite' }) }, 'seenMismatch'],
    ['見た指紋が段と違う', { comments: passedComments({ seen: S('c') }) }, 'seenMismatch'],
    ['人の書いた passed の行だけ', { comments: [{ ...passedComments()[0], user: human('designer') }, passedComments()[1]] }, 'notPassed'],
    ['申し出の指紋が変わった', { pulls: { 12: appPull({ head: { sha: S('c'), ref: 'claude/issue-7-x', repo: REPO } }) } }, 'stale'],
    ['fork の申し出', { pulls: { 12: appPull({ head: { sha: S('a'), ref: 'claude/issue-7-x', repo: 'evil/kobo' } }) } }, 'pullShape'],
    ['main 以外へ', { pulls: { 12: appPull({ base: { ref: 'dev', repo: REPO } }) } }, 'pullShape'],
    ['作り手でない人の申し出', { pulls: { 12: appPull({ user: human('designer') }) } }, 'author'],
    ['確かめが ✗', { checkRuns: [{ id: 5, status: 'completed', conclusion: 'failure', head_sha: S('a'), event: 'pull_request' }] }, 'check'],
    ['確かめが動いていない', { checkRuns: [] }, 'check'],
    ['確かめが push の物だけ', { checkRuns: [{ id: 5, status: 'completed', conclusion: 'success', head_sha: S('a'), event: 'push' }] }, 'check'],
    ['ぶつかる', { mainSha: S('d'), updateOk: false }, 'conflict'],
  ];
  for (const [name, o, did] of cases) {
    const g = fakeGh({ comments: { 7: o.comments || passedComments() }, pulls: o.pulls || { 12: appPull() }, checkRuns: o.checkRuns, mainSha: o.mainSha, updateOk: o.updateOk });
    const r = await runPut({ event: o.event || labelEv(), gh: g, cfg: CFG, watch: okWatch, now: NOW });
    assert.equal(r.did, did, name);
    assert.equal(g.merged.length, 0, name);
    assert.deepEqual(g.removed, [[7, 'kobo:merge']], name + ': 印を外す');
  }
  // 見張りに落ちる・持ち主の印が要る
  let g = fakeGh({ comments: { 7: passedComments() }, pulls: { 12: appPull() } });
  let r = await runPut({ event: labelEv(), gh: g, cfg: CFG, watch: async () => ({ ok: false, reasons: ['段 1 で変えてよい所の外の物が 1 個あります'], needOwner: false }), now: NOW });
  assert.equal(r.did, 'watch'); assert.equal(lastState(g, 7).state, 'failed'); assert.match(lastState(g, 7).note, /段 1 で変えてよい所の外/);
  const makerPull = appPull({ user: human('tsukurite'), head: { sha: S('a'), ref: 'fix-x', repo: REPO } });
  const ownerWatch = async (a) => { assert.equal(a.mode, 'maker'); return { ok: true, reasons: [], needOwner: true }; };
  g = fakeGh({ comments: { 7: passedComments() }, pulls: { 12: makerPull } });
  r = await runPut({ event: labelEv(), gh: g, cfg: CFG, watch: ownerWatch, now: NOW });
  assert.equal(r.did, 'owner'); assert.equal(g.merged.length, 0);
  g = fakeGh({ comments: { 7: passedComments({ seer: 'mochinushi' }) }, pulls: { 12: makerPull } });
  r = await runPut({ event: labelEv('kobo:merge', human('mochinushi')), gh: g, cfg: CFG, watch: ownerWatch, now: NOW });
  // 設計書 16-2 の 1: デザイナーの鍵も持ち主の名前で動くので、持ち主の印でも入れない(持ち主が GitHub の画面で入れる)
  assert.equal(r.did, 'owner', '持ち主の名前の印でも、機械を変える申し出は入れない'); assert.equal(g.merged.length, 0);
  assert.match(lastState(g, 7).note, /持ち主が GitHub で中身を見て入れます/);
  assert.deepEqual(g.removed, [[7, 'kobo:merge']], '印は外す');
});

test('K-10 入れる係: main が進んでいたら Merge せず枝を最新にして rebasing・やめるは申し出も閉じる・途中で落ちても印は外す', async () => {
  let g = fakeGh({ comments: { 7: passedComments() }, pulls: { 12: appPull() }, mainSha: S('d') });
  let r = await runPut({ event: labelEv(), gh: g, cfg: CFG, watch: okWatch, now: NOW });
  assert.equal(r.did, 'rebasing'); assert.deepEqual(g.updated, [[12, S('a')]]); assert.equal(g.merged.length, 0);
  assert.equal(lastState(g, 7).state, 'rebasing');
  g = fakeGh({ comments: { 7: passedComments() }, pulls: { 12: appPull() } });
  r = await runPut({ event: labelEv('kobo:close'), gh: g, cfg: CFG, now: NOW });
  assert.equal(r.did, 'closed'); assert.deepEqual(g.closed, [['pull', 12], ['issue', 7]]); assert.equal(lastState(g, 7).state, 'closed');
  assert.deepEqual(g.removed, [[7, 'kobo:close']]);
  g = fakeGh({ comments: { 7: passedComments() }, pulls: {} });
  await assert.rejects(runPut({ event: labelEv(), gh: g, cfg: CFG, watch: okWatch, now: NOW }));
  assert.deepEqual(g.removed, [[7, 'kobo:merge']]);
  g = fakeGh();
  assert.equal((await runPut({ event: labelEv('kobo:revert'), gh: g, cfg: CFG })).did, 'skip');
});

// ---- 配る係 ----
const wrEv = (o = {}) => ({ action: 'completed', workflow_run: { path: '.github/workflows/kobo-check.yml', event: 'pull_request', conclusion: 'success', head_sha: S('a'), head_repository: { full_name: REPO }, repository: { full_name: REPO }, pull_requests: [{ number: 12 }], ...o } });

test('K-11 配る係(前): 決まりの道・同じ置き場・作り手・指紋を見て、main の見張りを当て、段 1 の物だけ重ねる', async () => {
  const seen = [];
  const g = fakeGh({ pulls: { 12: appPull() } });
  const r = await deliverBefore({ event: wrEv(), gh: g, cfg: CFG, mainSha: S('b'), watch: async (a) => { seen.push(a); return { ok: true, reasons: [], files: [{ path: 'public/v4/editor.css', status: 'M', after: 'x' }] }; }, put: (f) => f.map((x) => x.path) });
  assert.equal(r.go, true); assert.equal(r.issue, 7); assert.equal(r.origin, 'https://pr-12.no-ko-do.pages.dev');
  assert.deepEqual(seen, [{ base: S('b'), head: S('a'), mode: 'stage1' }]);
  assert.deepEqual(r.laid, ['public/v4/editor.css']);
  assert.equal(g.written.length, 0, 'passed は上げ終わってから');
  const no = [
    [wrEv({ path: '.github/workflows/other.yml' }), 'wrongWorkflow'],
    [wrEv({ event: 'push' }), 'wrongWorkflow'],
    [wrEv({ head_repository: { full_name: 'evil/kobo' } }), 'fork'],
    [wrEv({ pull_requests: [] }), 'shape'],
    [wrEv({ head_sha: S('c') }), 'stale'],
    [{ action: 'requested', workflow_run: wrEv().workflow_run }, 'skip'],
  ];
  for (const [ev, why] of no) {
    const g2 = fakeGh({ pulls: { 12: appPull() } });
    assert.equal((await deliverBefore({ event: ev, gh: g2, cfg: CFG, mainSha: S('b'), watch: okWatch, put: () => [] })).why, why);
  }
  const g3 = fakeGh({ pulls: { 12: appPull({ user: human('designer') }) } });
  assert.equal((await deliverBefore({ event: wrEv(), gh: g3, cfg: CFG, mainSha: S('b'), watch: okWatch, put: () => [] })).why, 'author');
  const g4 = fakeGh({ pulls: { 12: appPull() } });
  assert.equal((await deliverBefore({ event: wrEv({ conclusion: 'failure' }), gh: g4, cfg: CFG, mainSha: S('b'), watch: okWatch })).why, 'testFail');
  assert.equal(lastState(g4, 7).state, 'failed');
  const g5 = fakeGh({ pulls: { 12: appPull() } });
  assert.equal((await deliverBefore({ event: wrEv(), gh: g5, cfg: CFG, mainSha: S('b'), watch: async () => ({ ok: false, reasons: ['x'] }) })).why, 'watchFail');
  assert.deepEqual(g4.closed, [], '作るアプリの申し出は閉じない(言い直しを待つ)');
  // 戻す申し出が落ちたら、申し出と頼みの欄を閉じる(ミスの記録 B-13)。番号の付いた枝の名前でも頼みの欄が分かる
  const rvp = appPull({ number: 12, user: bot(PUT), head: { sha: S('a'), ref: 'kobo-revert/kobo-ban-20261209-1000-9', repo: REPO }, body: '<!-- kobo:revert-issue=9 -->' });
  const rvIssue = (o = {}) => ({ 9: { number: 9, state: 'open', user: human('designer'), body: '<!-- kobo:revert-to=kobo-ban-20261209-1000 -->\nこの版の前に戻してください', isPull: false, labels: [], ...o } });
  for (const [ev, w] of [[wrEv({ conclusion: 'failure' }), okWatch], [wrEv({ conclusion: 'timed_out' }), okWatch], [wrEv(), async () => ({ ok: false, reasons: ['x'] })]]) {
    const g6 = fakeGh({ pulls: { 12: rvp }, issues: rvIssue() });
    const r6 = await deliverBefore({ event: ev, gh: g6, cfg: CFG, mainSha: S('b'), watch: w, put: () => [] });
    assert.equal(r6.go, false); assert.equal(r6.issue, 9);
    assert.equal(lastState(g6, 9).state, 'failed');
    assert.deepEqual(g6.closed, [['pull', 12], ['issue', 9]]);
  }
  // 点検 2026-12-11 の中 1: 取り消し・飛ばしの時は、何も書かず閉じない(別の実行が来る)
  for (const c of ['cancelled', 'skipped', 'stale']) {
    const g7 = fakeGh({ pulls: { 12: rvp }, issues: rvIssue() });
    assert.equal((await deliverBefore({ event: wrEv({ conclusion: c }), gh: g7, cfg: CFG, mainSha: S('b'), watch: okWatch, put: () => [] })).why, 'notDone');
    assert.deepEqual(g7.closed, []); assert.equal(g7.written.length, 0, c);
  }
  // 点検 2026-12-11 の中 2: 閉じるのは、開いている戻す頼みの欄だけ(作るアプリの頼み・申し出の番号・閉じた欄は閉じない)
  for (const it of [{ body: '本文の字を大きく' }, { isPull: true }, { state: 'closed' }]) {
    const g8 = fakeGh({ pulls: { 12: rvp }, issues: rvIssue(it) });
    await deliverBefore({ event: wrEv({ conclusion: 'failure' }), gh: g8, cfg: CFG, mainSha: S('b'), watch: okWatch, put: () => [] });
    assert.deepEqual(g8.closed, [['pull', 12]], JSON.stringify(it));
  }
  // 枝の番号と本文の番号が違う(本文が直された)時は、頼みの欄に何も書かず、申し出だけ閉じる
  const g9 = fakeGh({ pulls: { 12: { ...rvp, body: '<!-- kobo:revert-issue=7 -->' } }, issues: rvIssue() });
  const r9 = await deliverBefore({ event: wrEv({ conclusion: 'failure' }), gh: g9, cfg: CFG, mainSha: S('b'), watch: okWatch, put: () => [] });
  assert.equal(r9.issue, null); assert.equal(g9.written.length, 0); assert.deepEqual(g9.closed, [['pull', 12]]);
  // 点検 2026-12-11 の低 4: 戻す申し出が通った時・作り手の申し出が落ちた時は、閉じない
  const ga = fakeGh({ pulls: { 12: rvp }, issues: rvIssue() });
  assert.equal((await deliverBefore({ event: wrEv(), gh: ga, cfg: CFG, mainSha: S('b'), watch: okWatch, put: () => [] })).go, true);
  assert.deepEqual(ga.closed, []);
  const gm = fakeGh({ pulls: { 12: appPull({ user: human('tsukurite'), head: { sha: S('a'), ref: 'naoshi', repo: REPO } }) } });
  assert.equal((await deliverBefore({ event: wrEv({ conclusion: 'failure' }), gh: gm, cfg: CFG, mainSha: S('b'), watch: okWatch, put: () => [] })).why, 'testFail');
  assert.deepEqual(gm.closed, []);
  assert.equal(previewOrigin(CFG, 3), 'https://pr-3.no-ko-do.pages.dev');
});

test('K-12 配る係(後): passed に base を付ける・指紋が変わったら書かない・戻す申し出はそのまま入れて reverted', async () => {
  let g = fakeGh({ pulls: { 12: appPull() } });
  assert.equal((await deliverAfter({ gh: g, cfg: CFG, pr: 12, sha: S('a'), base: S('b'), issue: 7, watch: okWatch, now: NOW })).did, 'passed');
  assert.deepEqual([lastState(g, 7).state, lastState(g, 7).base], ['passed', S('b')]);
  g = fakeGh({ pulls: { 12: appPull() } });
  assert.equal((await deliverAfter({ gh: g, cfg: CFG, pr: 12, sha: S('c'), base: S('b'), issue: 7, watch: okWatch, now: NOW })).did, 'stale');
  // 作っている間に閉じた申し出は「できました」を書かない(設計書 18-20 の 1)
  const gc = fakeGh({ pulls: { 12: appPull({ state: 'closed' }) } });
  assert.equal((await deliverAfter({ gh: gc, cfg: CFG, pr: 12, sha: S('a'), base: S('b'), issue: 7, watch: okWatch, now: NOW })).did, 'closedPull');
  assert.equal(gc.written.length, 0);
  assert.equal(g.written.length, 0);
  const rp = appPull({ number: 30, user: bot(PUT), head: { sha: S('e'), ref: 'kobo-revert/kobo-ban-20261209-1000-9', repo: REPO }, body: '<!-- kobo:revert-issue=9 -->' });
  const rv9 = (o = {}) => ({ 9: { number: 9, state: 'open', user: human('designer'), body: '<!-- kobo:revert-to=kobo-ban-20261209-1000 -->', isPull: false, labels: [], ...o } });
  const made = (sha = S('e'), who = bot(PUT)) => ({ 9: [{ body: stateLine({ state: 'checking', pr: 30, sha }, 'checking'), user: who }] });
  g = fakeGh({ pulls: { 30: rp }, issues: rv9(), comments: made() });
  const r = await deliverAfter({ gh: g, cfg: CFG, pr: 30, sha: S('e'), base: S('b'), issue: 9, watch: okWatch, now: NOW });
  assert.equal(r.did, 'reverted'); assert.deepEqual(g.merged, [[30, S('e')]]); assert.equal(lastState(g, 9).state, 'reverted');
  // 戻す申し出が入れられなかった時は、failed を書いて頼みの欄を閉じる(決定事項 2026-12-11 / 24)
  g = fakeGh({ pulls: { 30: rp }, issues: rv9(), comments: made() });
  const rf = await deliverAfter({ gh: g, cfg: CFG, pr: 30, sha: S('e'), base: S('b'), issue: 9, watch: async () => ({ ok: false, reasons: ['だめ'] }), now: NOW });
  assert.notEqual(rf.did, 'reverted'); assert.deepEqual(g.merged, []); assert.deepEqual(g.closed, [['issue', 9]]);
  // 安全点検 2026-12-11 の 1: 戻す係が作った時と指紋が違う(人が枝に足した)時は入れず、閉じる。人の書いた checking の行は数えない
  for (const c of [made(S('f')), made(S('e'), human('designer')), {}]) {
    const gx = fakeGh({ pulls: { 30: rp }, issues: rv9(), comments: c });
    const rx = await deliverAfter({ gh: gx, cfg: CFG, pr: 30, sha: S('e'), base: S('b'), issue: 9, watch: okWatch, now: NOW });
    assert.equal(rx.did, 'changed'); assert.deepEqual(gx.merged, []); assert.equal(lastState(gx, 9).state, 'failed');
    assert.deepEqual(gx.closed, [['pull', 30], ['issue', 9]]);
  }
  // 安全点検 2026-12-11 の 3: 頼みの欄が閉じた・版の印が無い時は、何も書かず入れない
  for (const it of [{ state: 'closed' }, { body: '本文の字を大きく' }]) {
    const gy = fakeGh({ pulls: { 30: rp }, issues: rv9(it), comments: made() });
    const ry = await deliverAfter({ gh: gy, cfg: CFG, pr: 30, sha: S('e'), base: S('b'), issue: 9, watch: okWatch, now: NOW });
    assert.equal(ry.did, 'notRevertIssue'); assert.deepEqual(gy.merged, []); assert.equal(gy.written.length, 0); assert.deepEqual(gy.closed, [['pull', 30]]);
  }
});

test('K-13 重ねる: 段 1 の直すだけの物だけ・外へは書かない', () => {
  const root = path.join(TMP, 'ov');
  fs.mkdirSync(path.join(root, 'public', 'v4'), { recursive: true });
  fs.writeFileSync(path.join(root, 'public', 'v4', 'editor.css'), 'old');
  const done = overlay([
    { path: 'public/v4/editor.css', status: 'M', after: 'new' },
    { path: 'server.mjs', status: 'M', after: 'evil' },
    { path: 'public/v4/x.css', status: 'A', after: 'add' },
  ], root);
  assert.deepEqual(done, ['public/v4/editor.css']);
  assert.equal(fs.readFileSync(path.join(root, 'public', 'v4', 'editor.css'), 'utf8'), 'new');
  assert.ok(!fs.existsSync(path.join(root, 'server.mjs')) && !fs.existsSync(path.join(root, 'public', 'v4', 'x.css')));
});

test('K-14b 戻す枝の名前の決まり(issueOfPull・authorKind・pushBranch の 3 か所が同じ関数を使う)', () => {
  for (const ok of ['kobo-revert/kobo-ban-20261211-1715-24', 'kobo-revert/kobo-ban-20261211-1715-123456789']) assert.equal(isRevertBranch(ok), true, ok);
  for (const no of ['kobo-revert/kobo-ban-20261211-1715', 'kobo-revert/kobo-ban-20261211-1715-', 'kobo-revert/kobo-ban-20261211-1715-abc', 'kobo-revert/kobo-ban-20261211-1715-0', 'kobo-revert/kobo-ban-20261211-1715-1234567890', 'kobo-revert/x', 'kobo-revert/kobo-ban-20261211-1715/../main', '', undefined]) assert.equal(isRevertBranch(no), false, String(no));
  const p = (ref, body) => ({ user: bot(PUT), head: { ref }, body });
  assert.equal(issueOfPull(p('kobo-revert/kobo-ban-20261211-1715-24', '<!-- kobo:revert-issue=24 -->'), CFG), 24);
  assert.equal(issueOfPull(p('kobo-revert/kobo-ban-20261211-1715-24', '<!-- kobo:revert-issue=7 -->'), CFG), null);
  assert.equal(issueOfPull(p('kobo-revert/kobo-ban-20261211-1715', '<!-- kobo:revert-issue=7 -->'), CFG), null, '番号の無い枝は本文の番号を信じない(安全点検 2026-12-11 の 2)');
  assert.equal(issueOfPull({ ...p('kobo-revert/kobo-ban-20261211-1715-24', '<!-- kobo:revert-issue=24 -->'), user: human('designer') }, CFG), null);
  // 戻す係は、決まりの外の枝を上げない(上げる前に止める)
  const src = fs.readFileSync(path.join(ROOT, '機械', '戻す係.mjs'), 'utf8');
  assert.match(src, /if \(!isRevertBranch\(branch\)\) throw new Error\('枝の形'\)/);
  assert.match(fs.readFileSync(path.join(ROOT, '機械', '共通.mjs'), 'utf8'), /isRevertBranch\(pull\.head\.ref\)\) return 'revert'/);
});

// ---- 戻す係 ----
test('K-14 戻す係: 書く権限・版の名前の形を見て、枝を作り、上げ、申し出を出して checking', async () => {
  const issue9 = (body) => ({ 9: { number: 9, state: 'open', user: human('designer'), body, isPull: false, labels: ['kobo:revert'] } });
  const ev = (sender = human('designer')) => ({ action: 'labeled', label: { name: 'kobo:revert' }, issue: { number: 9 }, sender });
  const pushed = [];
  let g = fakeGh({ issues: issue9('<!-- kobo:revert-to=kobo-ban-20261209-1000 -->\nこの版の前に戻してください') });
  const args = [];
  const r = await runRevert({ event: ev(), gh: g, cfg: CFG, revert: (v, n) => { args.push([v, n]); return { ok: true, branch: `kobo-revert/${v}-${n}`, base: 'kobo-ban-20261208-0900' }; }, push: (b) => pushed.push(b) });
  assert.equal(r.did, 'pulled'); assert.deepEqual(pushed, ['kobo-revert/kobo-ban-20261209-1000-9']);
  assert.deepEqual(args, [['kobo-ban-20261209-1000', 9]], '頼みの番号を枝の名前に渡す(ミスの記録 B-13)');
  assert.match(g.pullsMade[0].body, /<!-- kobo:revert-issue=9 -->/);
  assert.equal(lastState(g, 9).state, 'checking');
  let called = 0;
  const rv = () => { called++; return { ok: true, branch: 'kobo-revert/x' }; };
  g = fakeGh({ issues: issue9('<!-- kobo:revert-to=main; rm -->') });
  assert.equal((await runRevert({ event: ev(), gh: g, cfg: CFG, revert: rv, push: () => {} })).did, 'badVersion');
  assert.equal(called, 0); assert.equal(lastState(g, 9).state, 'failed');
  g = fakeGh({ issues: issue9('<!-- kobo:revert-to=kobo-ban-20261209-1000 -->') });
  assert.equal((await runRevert({ event: ev(human('reader')), gh: g, cfg: CFG, revert: rv, push: () => {} })).did, 'notWriter');
  assert.equal((await runRevert({ event: ev(bot(MAKE)), gh: g, cfg: CFG, revert: rv, push: () => {} })).did, 'notUser');
  g = fakeGh({ issues: issue9('<!-- kobo:revert-to=kobo-ban-20261209-1000 -->') });
  const r2 = await runRevert({ event: ev(), gh: g, cfg: CFG, revert: () => ({ ok: false, reason: 'あとの版の直しとぶつかるので、自動では戻せません' }), push: () => { throw new Error('上げない'); } });
  assert.equal(r2.did, 'refused'); assert.match(lastState(g, 9).note, /ぶつかる/);
  assert.deepEqual(g.closed, [['issue', 9]], '戻せなかった頼みの欄は閉じる');
  assert.equal(called, 0);
});

// ---- gh(通信の形) ----
test('K-15 gh: 置き場の下だけに送る・鍵は見出しだけ・形の違う値は送らない・送り直さない', async () => {
  const sent = [];
  const fetchFn = async (url, opt) => { sent.push({ url, opt }); return { status: 200, json: async () => ({ permission: 'write' }) }; };
  const gh = makeGh({ token: 'ghs_' + 'x'.repeat(36), repo: REPO, fetchFn });
  assert.equal(await gh.permission('designer'), 'write');
  assert.equal(sent[0].url, 'https://api.github.com/repos/kobo-org/kobo/collaborators/designer/permission');
  assert.equal(sent[0].opt.headers.Authorization, 'Bearer ghs_' + 'x'.repeat(36));
  assert.equal(sent[0].opt.redirect, 'error');
  assert.equal(await gh.permission('../../x'), 'none');
  assert.equal(sent.length, 1, '形の違う名前は送らない');
  await assert.rejects(gh.issue(-1)); await assert.rejects(gh.tag('main', S('a'))); await assert.rejects(gh.runs('../x.yml'));
  await assert.rejects(gh.comment(7, 'x'.repeat(3001)));
  assert.throws(() => makeGh({ token: 'short', repo: REPO, fetchFn }));
  assert.throws(() => makeGh({ token: 'ghs_' + 'x'.repeat(36), repo: '../x', fetchFn }));
  const bad = makeGh({ token: 'ghs_' + 'y'.repeat(36), repo: REPO, fetchFn: async () => ({ status: 500, json: async () => ({}) }) });
  await assert.rejects(bad.issue(7), (e) => !String(e.message).includes('y'.repeat(10)));
  let n = 0;
  const flaky = makeGh({ token: 'ghs_' + 'x'.repeat(36), repo: REPO, fetchFn: async () => { n++; return { status: 502, json: async () => ({}) }; } });
  await assert.rejects(flaky.issue(7)); assert.equal(n, 1, '送り直さない');
});

// ---- 安全点検(2026-12-10 機械)の直し ----
test('K-16 戻す係: 上げるのに落ちても、鍵の形を字に出さない・failed を書く・印は外す', async () => {
  const issue9 = { 9: { number: 9, state: 'open', user: human('designer'), body: '<!-- kobo:revert-to=kobo-ban-20261209-1000 -->', isPull: false, labels: ['kobo:revert'] } };
  const g = fakeGh({ issues: issue9 });
  const r = await runRevert({ event: { action: 'labeled', label: { name: 'kobo:revert' }, issue: { number: 9 }, sender: human('designer') }, gh: g, cfg: CFG,
    revert: (v) => ({ ok: true, branch: 'kobo-revert/' + v, base: 'kobo-ban-20261208-0900' }), push: () => { throw new Error('枝を上げられませんでした'); } });
  assert.equal(r.did, 'pushFailed');
  assert.equal(lastState(g, 9).state, 'failed');
  assert.deepEqual(g.closed, [['issue', 9]], '戻せなかった頼みの欄は閉じる');
  assert.deepEqual(g.removed, [[9, 'kobo:revert']]);
  const src = fs.readFileSync(path.join(ROOT, '機械', '戻す係.mjs'), 'utf8');
  assert.match(src, /catch \{\n\s*\/\/[^\n]*\n\s*throw new Error\('枝を上げられませんでした'\)/, 'push の失敗は決まった字で投げ直す');
});

test('K-17 門: 実行の記録が読みきれないほど多い日は、上限として止まる(閉じる側)', async () => {
  const g = fakeGh();
  g.runs = async (f, q = {}) => { if (q.status) return []; const e = new Error('多すぎ'); e.tooMany = true; throw e; };
  const r = await gateBefore({ event: commentEv(), gh: g, cfg: CFG, now: NOW });
  assert.equal(r.go, false); assert.equal(r.why, 'limitDay');
  let pages = 0;
  const many = makeGh({ token: 'ghs_' + 'x'.repeat(36), repo: REPO, fetchFn: async () => { pages++; return { status: 200, json: async () => ({ workflow_runs: Array.from({ length: 100 }, (_, i) => ({ id: i + 1 })) }) }; } });
  await assert.rejects(many.runs('kobo-claude.yml'), (e) => e.tooMany === true);
  assert.equal(pages, 10);
});

test('K-18 入れる係: 閉じた頼みの欄では動かない', async () => {
  const g = fakeGh({ comments: { 7: passedComments() }, pulls: { 12: appPull() }, issues: { 7: { number: 7, state: 'closed', user: human('designer'), body: '', isPull: false, labels: ['kobo-big'] } } });
  assert.equal((await runPut({ event: labelEv(), gh: g, cfg: CFG, watch: okWatch, now: NOW })).did, 'notRequest');
  assert.equal(g.merged.length, 0);
});

test('K-19 機械が読みこむ置き場の物(機械/ の外)は、どれも持ち主の印が要る', async () => {
  const { ownerOnly } = await import('../見張り.mjs');
  const dir = path.join(ROOT, '機械');
  const seen = new Set();
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.mjs'))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of src.matchAll(/from '(\.\.\/[^']+)'/g)) seen.add(m[1].slice(3));
    for (const m of src.matchAll(/import\(pathToFileURL\(path\.join\(cwd, ([^)]+)\)\)/g)) seen.add(m[1].split(',').map((s) => s.trim().replace(/'/g, '')).join('/'));
  }
  assert.ok(seen.size >= 4, [...seen].join());
  for (const p of seen) assert.equal(ownerOnly(p), true, p);
  for (const p of ['ネット用に作る.mjs', 'ネット用を確かめる.mjs', '確かめる.mjs', 'tests/a.test.mjs', 'package.json']) assert.equal(ownerOnly(p), true, p);
});

test('K-20 1 日の上限(決定事項 2026-12-10 / 14・19・2026-12-11 / 30): 設定は全体も 1 人も null。上限なしの時はきょう 20 回動いても止めない・頼み 1 つで 4 回と混み具合は残る', async () => {
  const cfg = loadConfig();
  assert.equal(cfg.limits.day, null, '全体の上限は無し(2026-12-11 / 30「上限なくして」)'); assert.equal(cfg.limits.person, null, '1 人ごとは無し'); assert.equal(cfg.limits.request, 4);
  {
    const rs8 = Array.from({ length: 8 }, (_, i) => ({ id: 700 + i, status: 'completed', conclusion: 'success', created_at: '2026-12-10T01:00:00Z', actor: 'designer' }));
    const j8 = Object.fromEntries(rs8.map((r) => [r.id, [{ name: 'claude', status: 'completed', conclusion: 'success' }]]));
    const r8 = await gateBefore({ event: commentEv(), gh: fakeGh({ runs: rs8, jobs: j8 }), cfg: { ...CFG, limits: { ...cfg.limits, day: 8 } }, now: NOW });
    assert.equal(r8.why, 'limitDay', '設定に 8 を入れれば、きょう 8 回動いたら止める(数を戻せる事)');
  }
  const NOLIM = { ...CFG, limits: { day: null, person: null, request: 4 } };
  const rs = Array.from({ length: 20 }, (_, i) => ({ id: 500 + i, status: 'completed', conclusion: 'success', created_at: '2026-12-10T01:00:00Z', actor: 'designer' }));
  const jobs = Object.fromEntries(rs.map((r) => [r.id, [{ name: 'claude', status: 'completed', conclusion: 'success' }]]));
  let g = fakeGh({ runs: rs, jobs });
  assert.equal((await gateBefore({ event: commentEv(), gh: g, cfg: NOLIM, now: NOW })).go, true);
  g = fakeGh({ runs: [{ id: 9, status: 'in_progress', created_at: '2026-12-01T00:00:00Z', actor: 'x' }], jobs: { 9: [{ name: 'claude', status: 'in_progress', conclusion: null }] } });
  assert.equal((await gateBefore({ event: commentEv(), gh: g, cfg: NOLIM, now: NOW })).why, 'busy', 'きのうから続く Claude も混み具合に入る');
  g = fakeGh({ comments: { 7: Array.from({ length: 4 }, () => ({ body: stateLine({ state: 'working' }, 'working'), user: bot(PUT) })) } });
  assert.equal((await gateBefore({ event: commentEv(), gh: g, cfg: NOLIM, now: NOW })).why, 'limitRequest');
});

// ---- 設計書_使いながら直すAI 17 章: 初めの見た目 hajime.mjs は重ねる。shared のほかの物・足す・道のずるは重ねない ----
test('K-21 重ねる: public/shared/hajime.mjs の直すだけは重ねる・shared のほかの物と足すと道のずるは重ねない', () => {
  const root = path.join(TMP, 'ov-hajime');
  fs.mkdirSync(path.join(root, 'public', 'shared'), { recursive: true });
  fs.writeFileSync(path.join(root, 'public', 'shared', 'hajime.mjs'), 'old');
  fs.writeFileSync(path.join(root, 'public', 'shared', 'model.mjs'), 'keep');
  const done = overlay([
    { path: 'public/shared/hajime.mjs', status: 'M', after: 'new' },
    { path: 'public/shared/model.mjs', status: 'M', after: 'evil' },
    { path: 'public/shared/hajime2.mjs', status: 'M', after: 'evil' },
    { path: 'public/shared/x/../hajime.mjs', status: 'M', after: 'evil' },
    { path: 'public/shared/hajime.mjs', status: 'A', after: 'add' },
    { path: 'public/shared/hajime.mjs', status: 'D' },
  ], root);
  assert.deepEqual(done, ['public/shared/hajime.mjs']);
  assert.equal(fs.readFileSync(path.join(root, 'public', 'shared', 'hajime.mjs'), 'utf8'), 'new');
  assert.equal(fs.readFileSync(path.join(root, 'public', 'shared', 'model.mjs'), 'utf8'), 'keep');
  assert.ok(!fs.existsSync(path.join(root, 'public', 'shared', 'hajime2.mjs')));
});

test('K-22 本物の置き場では、機械の設定のアプリの名前が空でない(空だと機械が黙って止まる。ミスの記録 B-14)', { skip: process.env.GITHUB_REPOSITORY !== 'Turning-Ideas/kobo' }, () => {
  const cfg = loadConfig();
  assert.ok(cfg.makeApp, '作るアプリの名前が空です(作業場の型の設定を、そのまま写していないか)');
  assert.ok(cfg.putApp, '入れるアプリの名前が空です');
  assert.ok(cfg.pages, '試しの置き場の名前が空です');
});

test('K-23 段「全部」: 作るアプリの申し出は all で見る(戻す係は段 1・作り手は maker)。設定の字が「全部」の時だけ all', async () => {
  const ALLCFG = { ...CFG, stage: 'all' };
  assert.equal(modeOf('app', ALLCFG), 'all'); assert.equal(modeOf('app', CFG), 'stage1');
  assert.equal(modeOf('revert', ALLCFG), 'stage1'); assert.equal(modeOf('maker', ALLCFG), 'maker'); assert.equal(modeOf(null, ALLCFG), 'stage1');
  const tmp = path.join(TMP, 'stage');
  for (const [v, want] of [['全部', 'all'], ['段1', 'stage1'], [undefined, 'stage1'], ['all', 'stage1'], [1, 'stage1']]) {
    fs.mkdirSync(path.join(tmp, '機械'), { recursive: true });
    fs.writeFileSync(path.join(tmp, '機械', '設定.json'), JSON.stringify(v === undefined ? {} : { 変えてよい所: v }));
    fs.writeFileSync(path.join(tmp, '機械', '作り手.json'), '{}');
    assert.equal(loadConfig(tmp).stage, want, String(v));
  }
  // 配る係: 全部で持ち主の道・重ねられない物がある時は、試しを作らず ownerOnly の段の行
  const seen = [];
  const g = fakeGh({ pulls: { 12: appPull() } });
  const r = await deliverBefore({ event: wrEv(), gh: g, cfg: ALLCFG, mainSha: S('b'), watch: async (a) => { seen.push(a.mode); return { ok: true, reasons: [], needOwner: true, files: [{ path: 'public/net/ai-call.mjs', status: 'M', after: 'x' }] }; }, put: () => { throw new Error('重ねない'); } });
  assert.deepEqual(seen, ['all']);
  assert.equal(r.go, false); assert.equal(r.why, 'owner');
  assert.match(lastState(g, 7).note, /持ち主が GitHub で中身を見て入れます/);
  // 配る係: 持ち主の道なら、v4 の JS を直すだけでも試しを作らない(安全点検 1)
  const g2 = fakeGh({ pulls: { 12: appPull() } });
  const r2 = await deliverBefore({ event: wrEv(), gh: g2, cfg: ALLCFG, mainSha: S('b'), watch: async () => ({ ok: true, reasons: [], needOwner: true, files: [{ path: 'public/v4/app.js', status: 'M', after: 'x' }] }), put: () => { throw new Error('重ねない'); } });
  assert.equal(r2.go, false); assert.equal(r2.why, 'owner');
  // 全部でも、段 1 の中だけの申し出は今までどおり試しを作る
  const g4 = fakeGh({ pulls: { 12: appPull() } });
  const r4 = await deliverBefore({ event: wrEv(), gh: g4, cfg: ALLCFG, mainSha: S('b'), watch: async () => ({ ok: true, reasons: [], needOwner: false, files: [{ path: 'public/v4/editor.css', status: 'M', after: 'x' }] }), put: (f) => f.map((x) => x.path) });
  assert.equal(r4.go, true); assert.deepEqual(r4.laid, ['public/v4/editor.css']);
  // 入れる係: 全部で持ち主の道の申し出は、印では入れない
  const g3 = fakeGh({ comments: { 7: passedComments() }, pulls: { 12: appPull() } });
  const r3 = await runPut({ event: labelEv(), gh: g3, cfg: ALLCFG, watch: async (a) => { assert.equal(a.mode, 'all'); return { ok: true, reasons: [], needOwner: true }; }, now: NOW });
  assert.equal(r3.did, 'owner'); assert.equal(g3.merged.length, 0);
});

test('K-24 重ねる: 段 1 の物だけ(v4 の JS・足す・外・守りは重ねない。安全点検 1)', () => {
  const root = path.join(TMP, 'ov2');
  fs.mkdirSync(path.join(root, 'public', 'v4'), { recursive: true });
  fs.writeFileSync(path.join(root, 'public', 'v4', 'app.js'), 'old');
  const done = overlay([
    { path: 'public/v4/app.js', status: 'M', after: 'new' },
    { path: 'public/net/ai-call.mjs', status: 'M', after: 'evil' },
    { path: 'public/v4/new.js', status: 'A', after: 'add' },
    { path: '機械/設定.json', status: 'M', after: '{}' },
  ], root);
  assert.deepEqual(done, []);
  assert.equal(fs.readFileSync(path.join(root, 'public', 'v4', 'app.js'), 'utf8'), 'old');
  assert.ok(!fs.existsSync(path.join(root, 'public', 'net')) && !fs.existsSync(path.join(root, '機械')));
});
