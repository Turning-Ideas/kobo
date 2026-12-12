// 入れる係(設計書_使いながら直すAI 12-1・15-2・15-5 の 1・2・4・8)。AI は使わない。入れるアプリの鍵で動く。
// 頼みの欄に印 kobo:merge / kobo:close が付いた時に動く。うまくいっても行かなくても、付いた印は必ず外す。
// [全員に入れる] で Merge するのは、次の全部が合う時だけ:
//   - 印を付けたのが人(sender.type が User)で、書く権限がある(頼んだ本人でなくてよい。決定事項 2026-12-10 / 13)
//   - 印を付けた人が書いた「見た指紋」の行がある(書き手が印を付けた人と同じ)
//   - 申し出の番号と指紋は、入れるアプリの段の行(passed)から取る。見た指紋 = 段の指紋 = 申し出の今の指紋
//   - 申し出の作り手が作るアプリ・戻す係・作り手の一覧の人。行き先が main・同じ置き場(fork は断る)
//   - その指紋の確かめ(kobo-check.yml)が ✓。main の見張りを、その指紋に当て直して通る
//   - 機械と守りを変える申し出と、段「全部」で段 1 の外にかかる申し出は、印では入れない(持ち主が GitHub の画面で入れる。設計書 16-2 の 1・19-2)
//   - main が試しの時(段の base=)から進んでいたら Merge せず、枝を最新にする(AI なし)。ぶつかれば failed
// 使い方(機械の決まりから): node 機械/入れる係.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readState, BIG_LABEL, ACTION_LABELS } from '../public/net/gh-call.mjs';
import { makeGh } from './gh.mjs';
import { stateLine } from './段の行.mjs';
import { loadConfig, ready, readEvent, isWriter, banName, authorKind, sameRepoToMain, modeOf, signedOk } from './共通.mjs';
import { watchAt } from './見張りを当てる.mjs';

const SEEN = /<!-- kobo:seen sha=([0-9a-f]{40}) -->/;
const CLOSE = /<!-- kobo:close -->/;
export const CHECK_FILE = 'kobo-check.yml';

// その指紋の確かめが ✓ か(いちばん新しい実行。申し出の出来事の物だけ)
export async function checkPassed(gh, sha) {
  const runs = (await gh.runs(CHECK_FILE, { headSha: sha })).filter((r) => r.head_sha === sha && r.event === 'pull_request');
  const last = runs.sort((a, b) => b.id - a.id)[0];
  return !!last && last.status === 'completed' && last.conclusion === 'success';
}

// 申し出を確かめてから入れる(入れる係と、戻す申し出の自動の入れ方で使う)。戻り { ok, why, ver }
export async function mergeChecked({ gh, cfg, issue, pr, sha, base, labeler, watch = watchAt, now = Date.now() }) {
  const pull = await gh.pull(pr);
  if (pull.state !== 'open' || !sameRepoToMain(pull, gh.repo)) return { ok: false, why: 'pullShape' };
  const kind = authorKind(pull, cfg);
  if (!kind) return { ok: false, why: 'author' };
  if (pull.head.sha !== sha) return { ok: false, why: 'stale' };
  if (!(await checkPassed(gh, sha))) return { ok: false, why: 'check', note: 'testFail' };
  const w = await watch({ base, head: sha, mode: modeOf(kind, cfg) });
  if (!w.ok) return { ok: false, why: 'watch', note: 'watchFail', reasons: w.reasons };
  // 機械と守りを変える申し出は、印では入れない(だれの印でも。持ち主が GitHub の画面で自分で入れる)。
  // デザイナーの鍵は持ち主が作るので、GitHub からは持ち主の印と見分けられない(設計書 16-2 の 1・決定事項 2026-12-10 / 19)
  if (w.needOwner) return { ok: false, why: 'owner', note: 'ownerOnly' };
  const mainSha = await gh.branchSha('main');
  if (mainSha !== base) {
    const u = await gh.updateBranch(pr, sha);
    if (!u.ok) return { ok: false, why: 'conflict', note: 'conflict' };
    await gh.comment(issue, stateLine({ state: 'rebasing', pr }, 'rebasing'));
    return { ok: false, why: 'rebasing', wrote: true };
  }
  const m = await gh.merge(pr, sha);
  if (!m.ok) return { ok: false, why: 'mergeRefused', note: 'conflict' };
  const ver = banName(now);
  const tagged = /^[0-9a-f]{40}$/.test(m.sha) ? await gh.tag(ver, m.sha) : false;
  return { ok: true, why: 'merged', ver: tagged ? ver : null };
}

export async function runPut({ event, gh, cfg, watch = watchAt, now = Date.now() }) {
  if (!ready(cfg)) return { did: 'notReady' };
  const label = String(event?.label?.name || '');
  const issueNo = event?.issue?.number;
  if (event?.action !== 'labeled' || ![ACTION_LABELS.merge, ACTION_LABELS.close].includes(label) || !Number.isInteger(issueNo)) return { did: 'skip' };
  try {
    const sender = event.sender || {};
    if (sender.type !== 'User') return { did: 'notUser' };
    if (!isWriter(await gh.permission(sender.login))) return { did: 'notWriter' };
    const issue = await gh.issue(issueNo);
    if (issue.isPull || issue.state !== 'open' || !issue.labels.includes(BIG_LABEL)) return { did: 'notRequest' };
    const comments = await gh.comments(issueNo);
    const st = readState(comments, [cfg.putApp]);

    const mine = comments.filter((c) => c.user.login === sender.login && c.user.type === 'User');
    if (label === ACTION_LABELS.close) {
      // やめる: 印を付けた人の、署名つきの「やめる」の行が要る(20-7 の 2)
      const lastClose = mine.filter((c) => CLOSE.test(c.body)).pop();
      if (!(await signedOk(cfg, { text: lastClose?.body, action: 'close', issue: issueNo }, gh.repo))) return { did: 'notSigned' };
      if (st?.pr) { const p = await gh.pull(st.pr); if (p.state === 'open' && authorKind(p, cfg) && sameRepoToMain(p, gh.repo)) await gh.closePull(st.pr); }
      await gh.comment(issueNo, stateLine({ state: 'closed' }, 'closed'));
      await gh.closeIssue(issueNo);
      return { did: 'closed' };
    }

    // 試しの工房ができる前(passed でない)は何もしない(画面は passed の時だけ押せる。段の行は増やさない)
    if (!st || st.state !== 'passed' || !st.pr || !st.sha || !st.base) return { did: 'notPassed' };
    // 見た指紋: 印を付けた人の、いちばん新しい行
    const seenC = mine.filter((c) => SEEN.test(c.body)).pop();
    const seen = seenC && SEEN.exec(seenC.body);
    if (!seen || seen[1] !== st.sha) return { did: 'seenMismatch' }; // 工房の画面が「もう一度開いてください」を出す
    if (!(await signedOk(cfg, { text: seenC.body, action: 'merge', issue: issueNo, sha: st.sha }, gh.repo))) return { did: 'notSigned' };
    const r = await mergeChecked({ gh, cfg, issue: issueNo, pr: st.pr, sha: st.sha, base: st.base, labeler: sender.login, watch, now });
    if (r.ok) {
      await gh.comment(issueNo, stateLine({ state: 'merged', pr: st.pr, sha: st.sha, ...(r.ver ? { ver: r.ver } : {}) }, 'merged'));
      await gh.closeIssue(issueNo);
      return { did: 'merged', ver: r.ver };
    }
    if (r.note) await gh.comment(issueNo, stateLine({ state: 'failed', pr: st.pr, sha: st.sha }, r.note, r.reasons || []));
    return { did: r.why };
  } finally {
    await gh.removeLabel(issueNo, label).catch(() => {});
  }
}

async function main() {
  const cfg = loadConfig();
  if (!ready(cfg)) { console.log('機械の準備がまだです'); return 0; }
  const gh = makeGh({ token: process.env.KOBO_TOKEN, repo: process.env.GITHUB_REPOSITORY });
  const r = await runPut({ event: readEvent(), gh, cfg });
  console.log('入れる係: ' + r.did);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((c) => { process.exitCode = c; }, (e) => { console.log('入れる係が止まりました: ' + String(e.message).slice(0, 200)); process.exitCode = 1; });
}
