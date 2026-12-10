// 門(設計書_使いながら直すAI 13・15-2・15-5 の 5・6)。AI は使わない。入れるアプリの鍵で動く。
//   前: 頼みの欄の「@claude」で、Claude を動かしてよいかを決める(go=true/false を返す)。
//       見る物: 頼みの欄(PR でない・開いている・印 kobo-big)・書いた人(人・書く権限)・混み具合(ほかの Claude が動いていない)・
//               頼み 1 つで 4 回(入れるアプリの working の行の数)・1 日の上限(今は無し。決定事項 2026-12-10 / 14。設定に数を入れた時だけ Actions の記録で数える)
//   後: Claude の job の結果で段の行を書く(checking / stopped / timeout)。Claude の job が動かなかった時は何もしない
// 使い方(機械の決まりから): node 機械/門.mjs 前   /   node 機械/門.mjs 後 --結果 <success|failure|cancelled|skipped>
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readState, BIG_LABEL } from '../public/net/gh-call.mjs';
import { makeGh } from './gh.mjs';
import { stateLine } from './段の行.mjs';
import { loadConfig, ready, readEvent, setOutput, isWriter, jstDayStart } from './共通.mjs';

export const CLAUDE_FILE = 'kobo-claude.yml';
export const CLAUDE_JOB = 'claude';
const TRIGGER = /(^|\s)@claude(\s|$)/;

// 出来事から、頼みの欄の番号と書いた人を取る(字は読まない。@claude があるかだけ)
export function triggerOf(event) {
  const issue = event?.issue;
  if (!issue || !Number.isInteger(issue.number)) return null;
  if (event.comment) {
    if (event.action !== 'created') return null;
    return { issue: issue.number, who: event.comment.user, text: String(event.comment.body || '') };
  }
  if (event.action !== 'opened') return null;
  return { issue: issue.number, who: issue.user, text: String(issue.body || '') };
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

  // 頼み 1 つで 4 回(入れるアプリの working の行)
  const comments = await gh.comments(t.issue);
  const working = comments.filter((c) => c.user.type === 'Bot' && c.user.login === cfg.putApp && readState([c], [cfg.putApp])?.state === 'working').length;
  if (working >= cfg.limits.request) { await gh.comment(t.issue, stateLine({ state: 'limit' }, 'limitRequest')); return { go: false, why: 'limitRequest' }; }

  // 混み具合(動いている実行だけを聞く。きのうから続く物も入る)
  let busy = false;
  for (const status of ['queued', 'in_progress', 'waiting']) {
    for (const r of (await gh.runs(CLAUDE_FILE, { status })).filter((x) => x.id !== runId && x.status === status)) {
      const job = (await gh.jobs(r.id)).find((j) => j.name === CLAUDE_JOB);
      if (job && (job.status === 'queued' || job.status === 'in_progress' || job.status === 'waiting')) busy = true;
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

  await gh.comment(t.issue, stateLine({ state: 'working' }, 'working'));
  return { go: true, why: 'ok', issue: t.issue };
}

// 後。result は機械の決まりの needs.claude.result(決まった 4 つの字)
export async function gateAfter({ event, gh, cfg, result }) {
  if (!ready(cfg)) return { wrote: null };
  const t = triggerOf(event);
  if (!t || result === 'skipped') return { wrote: null };
  if (result === 'success') {
    const mine = (await gh.pulls()).filter((p) => p.user.type === 'Bot' && p.user.login === cfg.makeApp && new RegExp(`^claude/issue-${t.issue}(?:-|$)`).test(p.head.ref));
    const pull = mine.sort((a, b) => b.number - a.number)[0];
    if (pull && /^[0-9a-f]{40}$/.test(pull.head.sha)) {
      await gh.comment(t.issue, stateLine({ state: 'checking', pr: pull.number, sha: pull.head.sha }, 'checking'));
      return { wrote: 'checking', pr: pull.number };
    }
    await gh.comment(t.issue, stateLine({ state: 'stopped' }, 'noPull'));
    return { wrote: 'stopped' };
  }
  // 時間切れは cancelled として届く【本物の 1 回の試しで確かめる】
  if (result === 'cancelled') { await gh.comment(t.issue, stateLine({ state: 'timeout' }, 'timeout')); return { wrote: 'timeout' }; }
  await gh.comment(t.issue, stateLine({ state: 'stopped' }, 'stopped'));
  return { wrote: 'stopped' };
}

async function main(argv) {
  const cfg = loadConfig();
  if (!ready(cfg)) { console.log('機械の準備がまだです(機械/設定.json のアプリの名前が空)'); setOutput('go', 'false'); return 0; }
  const gh = makeGh({ token: process.env.KOBO_TOKEN, repo: process.env.GITHUB_REPOSITORY });
  const event = readEvent();
  if (argv[0] === '前') {
    const r = await gateBefore({ event, gh, cfg, runId: Number(process.env.GITHUB_RUN_ID) || 0 });
    console.log('門: ' + r.why);
    setOutput('go', r.go ? 'true' : 'false');
    return 0;
  }
  if (argv[0] === '後') {
    const i = argv.indexOf('--結果');
    const result = i >= 0 ? argv[i + 1] : '';
    if (!['success', 'failure', 'cancelled', 'skipped'].includes(result)) { console.log('結果の形が違います'); return 2; }
    const r = await gateAfter({ event, gh, cfg, result });
    console.log('門(後): ' + (r.wrote || '書かない'));
    return 0;
  }
  console.log('使い方: node 機械/門.mjs 前 | 後 --結果 <success|failure|cancelled|skipped>');
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.log('門が止まりました: ' + String(e.message).slice(0, 200)); process.exitCode = 1; });
}
