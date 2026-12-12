// 戻す係(設計書_使いながら直すAI 11-4 U9・12-1・15-2)。AI は使わない。入れるアプリの鍵で動く。
// 工房の [この前の版に戻す] が作った頼みの欄(印 kobo:revert・本文の機械の印に版の名前)で動く:
//   1. 印を付けたのが人で、書く権限がある
//   2. 本文の印 <!-- kobo:revert-to=kobo-ban-… --> から版の名前を取る(形を確かめる。字をそのまま命令に入れない)
//   3. 戻す機械.mjs で枝 kobo-revert/<版>-<頼みの番号> を作る(段 1 の外・ぶつかる時は断る)
//   4. 枝を上げ、申し出を出す(本文に頼みの欄の番号の印)。段の行 checking を書く
//   確かめが ✓ になったら、配る係が試しの工房を作り、そのまま入れる(入れる係と同じ確かめ)
// 使い方(機械の決まりから): node 機械/戻す係.mjs
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ACTION_LABELS } from '../public/net/gh-call.mjs';
import { doRevert, VERSION } from '../戻す機械.mjs';
import { makeGh } from './gh.mjs';
import { stateLine } from './段の行.mjs';
import { ROOT, loadConfig, ready, readEvent, isWriter, isRevertBranch, signedOk, firstSigned } from './共通.mjs';

const REVERT_TO = /<!-- kobo:revert-to=(kobo-ban-\d{8}-\d{4}) -->/;

// 枝を上げる(鍵は git の見出しに入れ、URL や字に出さない)
function pushBranch(branch, { token, repo, cwd = ROOT }) {
  if (!isRevertBranch(branch)) throw new Error('枝の形');
  const auth = Buffer.from(`x-access-token:${token}`).toString('base64');
  try {
    execFileSync('git', ['-c', `http.https://github.com/.extraheader=AUTHORIZATION: basic ${auth}`, 'push', `https://github.com/${repo}.git`, `refs/heads/${branch}:refs/heads/${branch}`], { cwd, stdio: ['ignore', 'ignore', 'ignore'] });
  } catch {
    // Node のエラー文には命令の字(鍵を含む見出し)が入るので、決まった字だけで投げ直す(安全点検 中-1)
    throw new Error('枝を上げられませんでした');
  }
}

export async function runRevert({ event, gh, cfg, revert = (v, n) => doRevert({ version: v, cwd: ROOT, n, stage: cfg.stage }), push = (b) => pushBranch(b, { token: process.env.KOBO_TOKEN, repo: gh.repo }) }) {
  if (!ready(cfg)) return { did: 'notReady' };
  const issueNo = event?.issue?.number;
  if (event?.action !== 'labeled' || event?.label?.name !== ACTION_LABELS.revert || !Number.isInteger(issueNo)) return { did: 'skip' };
  try {
    return await revertInner({ event, gh, cfg, revert, push, issueNo });
  } finally {
    await gh.removeLabel(issueNo, ACTION_LABELS.revert).catch(() => {});
  }
}

// 戻せなかった: 段の行 failed を書き、頼みの欄を閉じる(残さない。閉じるのに落ちても止めない)
export async function failRevert(gh, issueNo, reason) {
  await gh.comment(issueNo, stateLine({ state: 'failed' }, 'revertNo', [reason]));
  await gh.closeIssue(issueNo).catch(() => {});
}

async function revertInner({ event, gh, cfg, revert, push, issueNo }) {
  const sender = event.sender || {};
  if (sender.type !== 'User') return { did: 'notUser' };
  if (!isWriter(await gh.permission(sender.login))) return { did: 'notWriter' };
  const issue = await gh.issue(issueNo);
  if (issue.isPull || issue.state !== 'open' || !issue.labels.includes(ACTION_LABELS.revert)) return { did: 'notRequest' };
  const m = REVERT_TO.exec(issue.body);
  if (!m || !VERSION.test(m[1])) { await failRevert(gh, issueNo, '版の名前の形が違います'); return { did: 'badVersion' }; }
  // 押した証し: 頼みの欄を書いた人が印を付け、本文に鍵の窓の署名がある時だけ(20-7 の 2)
  if (issue.user?.login !== sender.login || !(await signedOk(cfg, { text: issue.body, action: 'revert', version: m[1] }, gh.repo))) { await failRevert(gh, issueNo, '鍵の窓で押した頼みではありません'); return { did: 'notSigned' }; }
  // 戻すの署名にも欄の番号が入らないので、同じ署名を別の欄に写して動かす事を止める(点検 M-3)
  if (!(await firstSigned(cfg, { text: issue.body, issue: issueNo }, gh))) { await failRevert(gh, issueNo, '鍵の窓で押した頼みではありません'); return { did: 'notSigned' }; }
  const r = revert(m[1], issueNo); // 枝の名前に頼みの番号を付ける(同じ版をもう一度戻す時にぶつからない。ミスの記録 B-13)
  if (!r.ok) { await failRevert(gh, issueNo, r.reason); return { did: 'refused', reason: r.reason }; }
  try { push(r.branch); } catch (e) { await failRevert(gh, issueNo, '枝を上げられませんでした'); return { did: 'pushFailed' }; }
  const pull = await gh.createPull({ title: `版を戻す: ${m[1]}`, head: r.branch, body: `<!-- kobo:revert-issue=${issueNo} -->\n版 ${m[1]} の変更を取り消します(そのあとの直しは残ります)。確かめが通ったら、試しの工房を作ってから自動で入れます。` });
  await gh.comment(issueNo, stateLine({ state: 'checking', pr: pull.number, sha: pull.head.sha }, 'checking'));
  return { did: 'pulled', pr: pull.number };
}

async function main() {
  const cfg = loadConfig();
  if (!ready(cfg)) { console.log('機械の準備がまだです'); return 0; }
  const gh = makeGh({ token: process.env.KOBO_TOKEN, repo: process.env.GITHUB_REPOSITORY });
  const r = await runRevert({ event: readEvent(), gh, cfg });
  console.log('戻す係: ' + r.did);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((c) => { process.exitCode = c; }, (e) => { console.log('戻す係が止まりました: ' + (e && e.name === 'GhError' ? String(e.message).slice(0, 120) : '決まった形の外のエラー')); process.exitCode = 1; });
}
