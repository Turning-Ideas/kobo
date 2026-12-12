// 門(設計書_使いながら直すAI 13・15-2・15-5 の 5・6)。AI は使わない。入れるアプリの鍵で動く。
//   前: 頼みの欄の「@claude」で、Claude を動かしてよいかを決める(go=true/false を返す)。
//       見る物: 頼みの欄(PR でない・開いている・印 kobo-big)・書いた人(人・書く権限)・混み具合(ほかの Claude が動いていない)・
//               頼み 1 つで 4 回(入れるアプリの working の行の数)・1 日の上限(今は無し。決定事項 2026-12-10 / 14。設定に数を入れた時だけ Actions の記録で数える)
//   後: 作る係(job claude)と出す係(job dasu)の結果で段の行を書く(checking / stopped / timeout)。作る係が動かなかった時は何もしない
// 使い方(機械の決まりから): node 機械/門.mjs 前   /   node 機械/門.mjs 後 --作る <結果> --出す <結果> --断り <true|false|空>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readState, BIG_LABEL } from '../public/net/gh-call.mjs';
import { makeGh } from './gh.mjs';
import { stateLine } from './段の行.mjs';
import { loadConfig, ready, readEvent, setOutput, isWriter, jstDayStart, signedOk, firstSigned } from './共通.mjs';

export const CLAUDE_FILE = 'kobo-claude.yml';
export const CLAUDE_JOB = 'claude';
// 混み具合を見る job。AI が動いている間と、その直しを申し出にしている間は、次を始めない
const WORK_JOBS = [CLAUDE_JOB, 'dasu'];
const MOVING = ['queued', 'in_progress', 'waiting'];
const TRIGGER = /(^|\s)@claude(\s|$)/;

// 出来事から、頼みの欄の番号と書いた人を取る(字は読まない。@claude があるかだけ)
export function triggerOf(event) {
  const issue = event?.issue;
  if (!issue || !Number.isInteger(issue.number)) return null;
  if (event.comment) {
    if (event.action !== 'created') return null;
    return { issue: issue.number, who: event.comment.user, text: String(event.comment.body || ''), title: String(issue.title || '') };
  }
  if (event.action !== 'opened') return null;
  return { issue: issue.number, who: issue.user, text: String(issue.body || ''), title: String(issue.title || '') };
}

// 前。戻り { go, why }。段の行を書いた時は why にその言葉の名前
export async function gateBefore({ event, gh, cfg, now = Date.now(), runId = 0 }) {
  if (!ready(cfg)) return { go: false, why: 'notReady' };
  const t = triggerOf(event);
  if (!t || !TRIGGER.test(t.text)) return { go: false, why: 'noTrigger' };
  if (!t.who || t.who.type !== 'User') return { go: false, why: 'notUser' };
  const issue = await gh.issue(t.issue);
  if (issue.isPull || issue.state !== 'open' || !issue.labels.includes(BIG_LABEL)) return { go: false, why: 'notRequest' };
  if (!isWriter(await gh.permission(t.who.login))) return { go: false, why: 'notWriter' };
  // 押した証し: 鍵の窓の確かめの窓で押した頼み・言い直しだけ(GitHub の鍵だけでは動かない。20-7 の 2)
  if (!(await signedOk(cfg, event.comment ? { text: t.text, action: 'again', issue: t.issue } : { text: t.text, action: 'request', title: t.title }, gh.repo))) return { go: false, why: 'notSigned' };
  // 言い直しの時は、AI に渡す頼みの本文も、押した証しのある物か確かめ直す(GitHub の鍵だけで本文を書きかえても AI に入らない。安全点検 中-1)
  if (event.comment && !(await signedOk(cfg, { text: String(event.issue?.body || ''), action: 'request', title: t.title, maxAge: Infinity }, gh.repo))) return { go: false, why: 'notSigned' };
  // 頼むの署名には欄の番号が入らないので、同じ署名を別の欄に写して動かす事を止める(点検 M-3)
  if (!event.comment && !(await firstSigned(cfg, { text: t.text, issue: t.issue }, gh))) return { go: false, why: 'notSigned' };

  // 頼み 1 つで 4 回(入れるアプリの working の行)
  const comments = await gh.comments(t.issue);
  const working = comments.filter((c) => c.user.type === 'Bot' && c.user.login === cfg.putApp && readState([c], [cfg.putApp])?.state === 'working').length;
  if (working >= cfg.limits.request) { await gh.comment(t.issue, stateLine({ state: 'limit' }, 'limitRequest')); return { go: false, why: 'limitRequest' }; }

  // 混み具合(動いている実行だけを聞く。きのうから続く物も入る)
  let busy = false;
  for (const status of MOVING) {
    for (const r of (await gh.runs(CLAUDE_FILE, { status })).filter((x) => x.id !== runId && x.status === status)) {
      if ((await gh.jobs(r.id)).some((j) => WORK_JOBS.includes(j.name) && MOVING.includes(j.status))) busy = true;
    }
  }
  if (busy) { await gh.comment(t.issue, stateLine({ state: 'busy' }, 'busy')); return { go: false, why: 'busy' }; }

  // 1 日の上限(決定事項 2026-12-10 / 14 で今は無し。設定に数がある時だけ数える)。全部のページを読み、読みきれない時は止める(安全点検 中-2)
  if (cfg.limits.day !== null || cfg.limits.person !== null) {
  let listed;
  try { listed = await gh.runs(CLAUDE_FILE, { createdFrom: jstDayStart(now) }); } catch (e) {
    if (!e.tooMany) throw e;
    await gh.comment(t.issue, stateLine({ state: 'limit' }, 'limitDay'));
    return { go: false, why: 'limitDay' };
  }
  const runs = listed.filter((r) => r.id !== runId && r.created_at >= jstDayStart(now));
  let day = 0; let mine = 0;
  for (const r of runs) {
    const job = (await gh.jobs(r.id)).find((j) => j.name === CLAUDE_JOB);
    if (!job || job.conclusion === 'skipped') continue;
    day++;
    if (r.actor === t.who.login) mine++;
  }
  if (cfg.limits.day !== null && day >= cfg.limits.day) { await gh.comment(t.issue, stateLine({ state: 'limit' }, 'limitDay')); return { go: false, why: 'limitDay' }; }
  if (cfg.limits.person !== null && mine >= cfg.limits.person) { await gh.comment(t.issue, stateLine({ state: 'limit' }, 'limitPerson')); return { go: false, why: 'limitPerson' }; }
  }

  const history = await historyOf({ event, gh, comments, verify: (body) => signedOk(cfg, { text: body, action: 'again', issue: t.issue, maxAge: Infinity }, gh.repo) });
  await gh.comment(t.issue, stateLine({ state: 'working' }, 'working'));
  return { go: true, why: 'ok', issue: t.issue, history };
}

// 後。claude と dasu は機械の決まりの needs.<job>.result(決まった 4 つの字)。refused は作る係が返した 'true' / 'false'(動かなかった時は空)
// redo は、出す係が「直しが決まりの外」で止めた時の理由(ほかは空)。画面が理由と[言い直す]を出す段にする
export async function gateAfter({ event, gh, cfg, claude, dasu, refused, redo = '', runId }) {
  if (!ready(cfg)) return { wrote: null };
  const t = triggerOf(event);
  if (!t || claude === 'skipped') return { wrote: null };
  const say = async (state, note, why = []) => { await gh.comment(t.issue, stateLine({ state }, note, why)); return { wrote: state }; };
  // 時間切れは cancelled として届く【本物の 1 回の試しで確かめる】
  if (claude === 'cancelled') return say('timeout', 'timeout');
  if (claude === 'success' && dasu === 'failure' && redo) {
    await gh.comment(t.issue, stateLine({ state: 'failed' }, 'watchFail', [redo]));
    return { wrote: 'failed' };
  }
  if (claude !== 'success' || dasu !== 'success') return say('stopped', 'stopped');
  // 断りの理由(出す係が整えた 1 行。無ければ空)を、段の行の下に出す
  if (refused === 'true') return say('stopped', 'toMaker', redo ? [redo] : []);
  // この回の枝の申し出だけを見る(前の回の申し出を、今回の直しと取り違えない)
  const branch = `claude/issue-${t.issue}-${runId}`;
  const pull = (await gh.pulls()).find((p) => p.state === 'open' && p.user.type === 'Bot' && p.user.login === cfg.makeApp && p.head.ref === branch);
  if (pull && /^[0-9a-f]{40}$/.test(pull.head.sha)) {
    await gh.comment(t.issue, stateLine({ state: 'checking', pr: pull.number, sha: pull.head.sha }, 'checking'));
    const closed = await closeOlder({ gh, cfg, issue: t.issue, current: pull.number });
    return { wrote: 'checking', pr: pull.number, closed };
  }
  return say('stopped', 'noPull');
}

// 同じ頼みの前の申し出を閉じる(決定事項 2026-12-11 / 22「古いのは閉じて」・設計書 18-20 の 1)。
// 閉じるのは、作るアプリが出した・同じ頼みの枝・開いている・今回より番号が小さい、の 4 つがそろう物だけ。
// 閉じられなくても段の行はもう書いてあるので、失敗にしない
export async function closeOlder({ gh, cfg, issue, current }) {
  const prefix = `claude/issue-${issue}-`;
  let all = [];
  try { all = await gh.pulls(); } catch { return []; } // 読めない時も失敗にしない(Gemini の点検 2026-12-11)
  const old = all.filter((p) => p.state === 'open' && p.user.type === 'Bot' && p.user.login === cfg.makeApp
    && p.head.ref.startsWith(prefix) && /^\d+$/.test(p.head.ref.slice(prefix.length)) && p.number < current);
  const done = [];
  for (const p of old) { try { await gh.closePull(p.number); done.push(p.number); } catch { /* 次の回でまた閉じる */ } }
  return done;
}

async function main(argv) {
  const cfg = loadConfig();
  if (!ready(cfg)) { console.log('機械の準備がまだです(機械/設定.json のアプリの名前が空)'); setOutput('go', 'false'); return 0; }
  const gh = makeGh({ token: process.env.KOBO_TOKEN, repo: process.env.GITHUB_REPOSITORY });
  const event = readEvent();
  if (argv[0] === '前') {
    const r = await gateBefore({ event, gh, cfg, runId: Number(process.env.GITHUB_RUN_ID) || 0 });
    console.log('門: ' + r.why);
    if (r.go && process.env.KOBO_HISTORY) {
      fs.mkdirSync(path.dirname(process.env.KOBO_HISTORY), { recursive: true });
      fs.writeFileSync(process.env.KOBO_HISTORY, JSON.stringify(r.history));
    }
    setOutput('go', r.go ? 'true' : 'false');
    return 0;
  }
  if (argv[0] === '後') {
    const a = afterArgs(argv);
    if (!a) { console.log('結果の形が違います'); return 2; }
    const r = await gateAfter({ event, gh, cfg, ...a, runId: Number(process.env.GITHUB_RUN_ID) || 0 });
    console.log('門(後): ' + (r.wrote || '書かない'));
    return 0;
  }
  console.log('使い方: node 機械/門.mjs 前 | 後 --作る <結果> --出す <結果> --断り <true|false|空> --理由 <字|空>');
  return 2;
}

const RESULTS = ['success', 'failure', 'cancelled', 'skipped'];

// 「後」の値を読む。形が違えば null
export function afterArgs(argv) {
  const at = (k) => { const i = argv.indexOf(k); return i >= 0 ? String(argv[i + 1] ?? '') : null; };
  const claude = at('--作る'); const dasu = at('--出す'); const refused = at('--断り'); const redo = at('--理由');
  if (!RESULTS.includes(claude) || !RESULTS.includes(dasu) || !['true', 'false', ''].includes(refused) || redo === null || redo.length > 200) return null;
  return { claude, dasu, refused, redo };
}

// 言い直しの時に AI に渡す、前の書きこみ(書く権限のある人の @claude で、押した証しのある物だけ。今回の分は入れない。古い順に 5 つまで)
// verify が無い時は何も入れない(確かめずに AI に渡さない。安全点検 中-1)
export async function historyOf({ event, gh, comments, verify }) {
  const now = event?.comment?.id;
  const allowed = new Map();
  const out = [];
  for (const c of [...comments].reverse()) {
    if (out.length >= 5) break;
    if (c.id === now || c.user.type !== 'User' || !TRIGGER.test(c.body)) continue;
    if (!allowed.has(c.user.login)) allowed.set(c.user.login, isWriter(await gh.permission(c.user.login)));
    if (allowed.get(c.user.login) && typeof verify === 'function' && (await verify(c.body))) out.unshift(c.body.slice(0, 2000));
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.log('門が止まりました: ' + String(e.message).slice(0, 200)); process.exitCode = 1; });
}
