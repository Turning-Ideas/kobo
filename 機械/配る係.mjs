// 配る係(設計書_使いながら直すAI 15-1・15-2・15-5 の 1・7・8)。AI は使わない。入れるアプリの鍵で動く。
// 確かめ(kobo-check.yml)が終わった時に、試しの工房を作る。③ の作った物は使わない:
//   main の道具(見張り・ネット用に作る・ネット用を確かめる)を使い、申し出の「段 1 の直すだけの物」を、見張りが見た指紋から字として重ねる。
//   前:  出来事を確かめる(決まりの道・同じ置き場・作り手)→ 確かめが ✗ なら failed → main の見張りを指紋に当てる → 重ねる → go=true
//   (機械の決まりが、作る・確かめる・Cloudflare に上げる)
//   後:  上げ終わってから passed(base= つき)。戻す申し出なら、そのまま入れる係の確かめで入れて reverted
//   落ちた: 作る・上げるで落ちた時 failed
//   出どころ: 本番(main)の出どころの字を出す
// 使い方(機械の決まりから): node 機械/配る係.mjs 前 | 後 | 落ちた | 出どころ
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { overlayOk, overlayDelOk } from '../見張り.mjs';
import { makeGh } from './gh.mjs';
import { stateLine } from './段の行.mjs';
import { ROOT, loadConfig, ready, readEvent, setOutput, issueOfPull, authorKind, sameRepoToMain, modeOf } from './共通.mjs';
import { watchAt } from './見張りを当てる.mjs';
import { mergeChecked } from './入れる係.mjs';
import { readState } from '../public/net/gh-call.mjs';

const REVERT_TO = /<!-- kobo:revert-to=kobo-ban-\d{8}-\d{4} -->/;
// 開いている戻す頼みの欄か(本文に版の印。申し出・閉じた欄は違う)。閉じる時・入れる時の両方で使う(安全点検 2026-12-11 の 3)
export async function isOpenRevertIssue(gh, n) {
  const it = await gh.issue(n).catch(() => null);
  return !!(it && !it.isPull && it.state === 'open' && REVERT_TO.test(it.body || ''));
}
// 戻す係が申し出を出した時の指紋(入れるアプリの書いた checking の行。人は書けない)
export async function madeShaOf(gh, cfg, issue, pr) {
  for (const c of await gh.comments(issue)) {
    const s = readState([c], [cfg.putApp]);
    if (s && s.state === 'checking' && s.pr === pr && s.sha) return s.sha;
  }
  return null;
}
const NOTE_CHANGED = '戻す申し出が、機械が作った時から変わったので、自動では入れません。もう一度「前の版に戻す」を押してください';

export const CHECK_PATH = '.github/workflows/kobo-check.yml';
const SHA = /^[0-9a-f]{40}$/;

export const previewOrigin = (cfg, pr) => `https://pr-${pr}.${cfg.pages}.pages.dev`;
export const mainOrigin = (cfg) => `https://${cfg.pages}.pages.dev`;

// 持ち主の物の外を足す・直す物を、作業場に重ねる(見張りの overlayOk。設計書_使いながら直すAI 20-3。外へ書かない)
// commit はしない。作る段の版の見張り(ネット用に作る.mjs --土台)は、HEAD が土台のままである事に頼る(設計書_kobo案2 2-1)
export function overlay(files, root = ROOT) {
  const done = [];
  for (const f of files) {
    // 消す直しは、試しの工房からも消す(全員に入る物と同じに見せる。安全点検 低-5)。ふつうのファイルだけ
    if (overlayDelOk(f)) {
      const gone = path.resolve(root, ...f.path.split('/'));
      if (!gone.startsWith(path.resolve(root) + path.sep)) continue;
      let st = null;
      try { st = fs.lstatSync(gone); } catch { st = null; }
      if (st && st.isFile()) { fs.unlinkSync(gone); done.push(f.path); }
      continue;
    }
    if (!overlayOk(f)) continue;
    const dest = path.resolve(root, ...f.path.split('/'));
    if (!dest.startsWith(path.resolve(root) + path.sep)) continue;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, f.after);
    done.push(f.path);
  }
  return done;
}

const NOTE_TEST = '確かめ(試験)で落ちました。もう一度「前の版に戻す」を押してください';

export async function deliverBefore({ event, gh, cfg, mainSha, watch = watchAt, put = overlay }) {
  if (!ready(cfg) || !cfg.pages) return { go: false, why: 'notReady' };
  const wr = event?.workflow_run;
  if (!wr || event.action !== 'completed') return { go: false, why: 'skip' };
  // 15-5 の 1: 決まりの道・申し出の出来事・同じ置き場(fork は断る)
  if (wr.path !== CHECK_PATH || wr.event !== 'pull_request') return { go: false, why: 'wrongWorkflow' };
  if (wr.head_repository?.full_name !== gh.repo || wr.repository?.full_name !== gh.repo) return { go: false, why: 'fork' };
  const prNo = Array.isArray(wr.pull_requests) && wr.pull_requests[0]?.number;
  if (!Number.isInteger(prNo) || !SHA.test(wr.head_sha || '') || !SHA.test(mainSha || '')) return { go: false, why: 'shape' };
  const pull = await gh.pull(prNo);
  if (pull.state !== 'open' || !sameRepoToMain(pull, gh.repo)) return { go: false, why: 'pullShape' };
  const kind = authorKind(pull, cfg);
  if (!kind) return { go: false, why: 'author' };
  if (pull.head.sha !== wr.head_sha) return { go: false, why: 'stale' }; // 新しい指紋の確かめが、あとで来る
  const issue = kind === 'maker' ? null : issueOfPull(pull, cfg);
  const line = (state, note, reasons) => (issue ? gh.comment(issue, stateLine({ state, pr: prNo, sha: wr.head_sha }, note, reasons)) : null);
  // 戻す申し出が落ちた時は、申し出と頼みの欄を閉じる(残すと、もう一度戻す時の邪魔になる。ミスの記録 B-13)
  const shut = async () => {
    if (kind !== 'revert') return;
    await gh.closePull(prNo).catch(() => {});
    if (!issue) return;
    // 閉じるのは、開いている戻す頼み(本文に版の印)の欄だけ(点検 2026-12-11 の中 2)
    if (await isOpenRevertIssue(gh, issue)) await gh.closeIssue(issue).catch(() => {});
  };
  // 戻す申し出の確かめが、取り消し・飛ばし(別の実行が来る)の時は、何も書かず閉じない(点検 2026-12-11 の中 1)
  if (kind === 'revert' && (wr.conclusion === 'cancelled' || wr.conclusion === 'skipped' || wr.conclusion === 'stale')) return { go: false, why: 'notDone', issue };
  if (wr.conclusion !== 'success') { await line('failed', kind === 'revert' ? 'revertNo' : 'testFail', kind === 'revert' ? [NOTE_TEST] : undefined); await shut(); return { go: false, why: 'testFail', issue }; }
  const mode = modeOf(kind, cfg);
  const w = await watch({ base: mainSha, head: wr.head_sha, mode });
  if (!w.ok) { await line('failed', kind === 'revert' ? 'revertNo' : 'watchFail', w.reasons); await shut(); return { go: false, why: 'watchFail', issue }; }
  // 段「全部」で持ち主の確かめが要る申し出(段 1 の外にかかる)は、試しを作らず持ち主に回す(安全点検 1。設計書 19-2)
  if (mode === 'all' && w.needOwner) { await line('failed', 'ownerOnly'); return { go: false, why: 'owner', issue }; }
  const laid = put(w.files);
  return { go: true, why: 'ok', issue, pr: prNo, sha: wr.head_sha, base: mainSha, origin: previewOrigin(cfg, prNo), laid, mode };
}

// 秘密の無い作る job で: 前の job が通した指紋に、同じ見張りを当て直してから重ねる(鍵を持つ job では重ねない・作らない。20-7 の 1)
export const MODES = Object.freeze(['stage1', 'all', 'maker']);
export async function layAgain({ sha, base, mode, watch = watchAt, put = overlay }) {
  if (!SHA.test(sha || '') || !SHA.test(base || '') || !MODES.includes(mode)) return { ok: false, why: 'shape' };
  const w = await watch({ base, head: sha, mode });
  if (!w.ok) return { ok: false, why: 'watchFail' };
  return { ok: true, why: 'ok', laid: put(w.files) };
}

export async function deliverAfter({ gh, cfg, pr, sha, base, issue, watch = watchAt, now = Date.now() }) {
  const pull = await gh.pull(pr);
  if (pull.head.sha !== sha) return { did: 'stale' };
  if (pull.state !== 'open') return { did: 'closedPull' }; // 作っている間に新しい申し出が出て閉じた(設計書 18-20 の 1)
  if (!issue) return { did: 'noIssue' }; // 作り手の申し出: 段の行は書かない(試しの工房だけ)
  const revert = authorKind(pull, cfg) === 'revert';
  // 戻す申し出: 開いている戻す頼みの欄でなければ、何も書かず入れない(取り消された・別の欄。安全点検 2026-12-11 の 3)
  if (revert && !(await isOpenRevertIssue(gh, issue))) { await gh.closePull(pr).catch(() => {}); return { did: 'notRevertIssue' }; }
  await gh.comment(issue, stateLine({ state: 'passed', pr, sha, base }, 'passed'));
  if (!revert) return { did: 'passed' };
  // 戻す係が作った時の指紋と同じ物だけを入れる(人が枝に足した直しを、そのまま入れない。安全点検 2026-12-11 の 1)
  if ((await madeShaOf(gh, cfg, issue, pr)) !== sha) {
    await gh.comment(issue, stateLine({ state: 'failed', pr, sha }, 'revertNo', [NOTE_CHANGED]));
    await gh.closePull(pr).catch(() => {});
    await gh.closeIssue(issue).catch(() => {});
    return { did: 'changed' };
  }
  // 戻す申し出: 入れる係と同じ確かめで入れる。持ち主の印は要らない(戻す機械は設定の段の中だけ戻す。見張りも同じ段の形で当てる。20-7 の 10)
  const reqIssue = await gh.issue(issue);
  const r = await mergeChecked({ gh, cfg, issue, pr, sha, base, labeler: reqIssue.user.login, watch, now });
  if (r.ok) {
    await gh.comment(issue, stateLine({ state: 'reverted', pr, sha, ...(r.ver ? { ver: r.ver } : {}) }, 'reverted'));
    await gh.closeIssue(issue);
    return { did: 'reverted', ver: r.ver };
  }
  if (r.note) await gh.comment(issue, stateLine({ state: 'failed', pr, sha }, r.note, r.reasons || []));
  await gh.closeIssue(issue).catch(() => {}); // 戻せなかった頼みの欄は残さない(決定事項 2026-12-11 / 24)
  return { did: r.why };
}

const envNum = (k) => { const v = Number(process.env[k]); return Number.isInteger(v) && v > 0 && v < 1e9 ? v : null; };
const envSha = (k) => (SHA.test(process.env[k] || '') ? process.env[k] : null);

async function main(argv) {
  const cfg = loadConfig();
  if (argv[0] === '出どころ') { if (!cfg.pages) { console.log('試しの置き場の名前がありません'); return 2; } setOutput('origin', mainOrigin(cfg)); return 0; }
  if (argv[0] === '場所') {
    // 場所 [出力/配る | 出力/鍵の窓](鍵の窓の作った物は、名前の後ろに -鍵の窓 が付く)
    const top = argv[1] === '出力/鍵の窓' ? '出力/鍵の窓' : '出力/配る';
    const base = path.join(ROOT, ...top.split('/'));
    const dirs = fs.existsSync(base) ? fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory() && /^[0-9-]{1,30}(?:-鍵の窓)?$/.test(d.name)) : [];
    if (dirs.length !== 1) { console.log('作った物の場所が 1 つではありません'); return 2; }
    setOutput('dir', `${top}/${dirs[0].name}/`);
    return 0;
  }
  if (!ready(cfg) || !cfg.pages) { console.log('機械の準備がまだです'); setOutput('go', 'false'); return 0; }
  if (argv[0] === '重ねる') {
    const head = envSha('KOBO_SHA'); const base0 = envSha('KOBO_BASE');
    const here = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
    if (here !== base0) { console.log('main の指紋が、前の job と違います'); return 2; }
    const r = await layAgain({ sha: head, base: base0, mode: process.env.KOBO_MODE });
    console.log('配る係(重ねる): ' + r.why);
    return r.ok ? 0 : 1;
  }
  const gh = makeGh({ token: process.env.KOBO_TOKEN, repo: process.env.GITHUB_REPOSITORY });
  if (argv[0] === '前') {
    const mainSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
    const r = await deliverBefore({ event: readEvent(), gh, cfg, mainSha, put: () => 0 }); // 鍵を持つこの job では重ねない(重ねて作るのは秘密の無い job。20-7 の 1)
    console.log('配る係(前): ' + r.why);
    setOutput('go', r.go ? 'true' : 'false');
    if (r.go) { setOutput('pr', r.pr); setOutput('sha', r.sha); setOutput('base', r.base); setOutput('issue', r.issue || 0); setOutput('origin', r.origin); setOutput('mode', r.mode); }
    return 0;
  }
  const pr = envNum('KOBO_PR'); const sha = envSha('KOBO_SHA'); const base = envSha('KOBO_BASE'); const issue = envNum('KOBO_ISSUE');
  if (!pr || !sha || !base) { console.log('値の形が違います'); return 2; }
  if (argv[0] === '後') { const r = await deliverAfter({ gh, cfg, pr, sha, base, issue }); console.log('配る係(後): ' + r.did); return 0; }
  if (argv[0] === '落ちた') { if (issue) await gh.comment(issue, stateLine({ state: 'failed', pr, sha }, 'buildFail')); return 0; }
  console.log('使い方: node 機械/配る係.mjs 前 | 重ねる | 後 | 落ちた | 出どころ | 場所');
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.log('配る係が止まりました: ' + String(e.message).slice(0, 200)); process.exitCode = 1; });
}
