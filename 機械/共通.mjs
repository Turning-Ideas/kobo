// 機械の係たちが使う小さな部品(設計書_使いながら直すAI 15・15-5)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const BOT = /^[A-Za-z0-9-]{1,39}\[bot\]$/;

import { loadRoster, verifySig, firstUse } from './署名.mjs';

// 署名を確かめる。cfg.needSig が false の時(試験の古い形)だけ確かめない。戻り true/false
export async function signedOk(cfg, args, repo) {
  if (cfg.needSig === false) return true;
  const r = await verifySig({ ...args, repo, roster: cfg.roster || [] });
  return r.ok;
}

// 頼む・戻すの署名が、この欄で初めて使われたか(点検 M-3)。cfg.needSig が false の時だけ見ない
export async function firstSigned(cfg, { text, issue }, gh) {
  if (cfg.needSig === false) return true;
  return firstUse({ text, issue, gh });
}

// サイトの形の確かめ(public/shared/model.mjs の checkSite)を読む。段「全部」では AI が model.mjs を書けるので、鍵を持つ job では読まない
// (読むと、AI が書いたコードが鍵のそばで動く。設計書_使いながら直すAI 20-7 の 1)。その時は JSON として読めるか・外の URL が無いかだけを見て、形は確かめ(試験。秘密なし)に任せる
export async function siteChecker(cfg, root = ROOT) {
  if (!cfg || cfg.stage === 'all') return undefined;
  const { pathToFileURL } = await import('node:url');
  const { checkSite } = await import(pathToFileURL(path.join(root, 'public', 'shared', 'model.mjs')).href);
  return checkSite;
}

export function loadConfig(root = ROOT) {
  const c = JSON.parse(fs.readFileSync(path.join(root, '機械', '設定.json'), 'utf8'));
  const m = JSON.parse(fs.readFileSync(path.join(root, '機械', '作り手.json'), 'utf8'));
  const lim = c.上限 || {};
  const n = (v, d) => (Number.isInteger(v) && v > 0 && v <= 100 ? v : d);
  const opt = (v) => (v === null || v === undefined ? null : n(v, 1)); // null = 上限なし。形の違う値は 1(閉じる側)
  return {
    makeApp: BOT.test(c.作るアプリ || '') ? c.作るアプリ : '',
    putApp: BOT.test(c.入れるアプリ || '') ? c.入れるアプリ : '',
    pages: /^[a-z0-9-]{1,58}$/.test(c.試しの置き場 || '') ? c.試しの置き場 : '',
    limits: { day: opt(lim['1日の全体']), person: opt(lim['1日の1人']), request: n(lim['頼み1つ'], 4) },
    // 変えてよい所(設計書 19 章): 「全部」の字の時だけ all。無い・おかしい時は段 1(閉じる側)
    stage: c.変えてよい所 === '全部' ? 'all' : 'stage1',
    owner: LOGIN.test(m.持ち主 || '') ? m.持ち主 : '',
    makers: (Array.isArray(m.作り手) ? m.作り手 : []).filter((x) => typeof x === 'string' && LOGIN.test(x)),
    // 押した証し(設計書_使いながら直すAI 20-7 の 2): 本物はいつも署名を確かめる(設定のファイルでは外せない)
    needSig: true,
    roster: loadRoster(root),
  };
}

// 見張りの形: 作り手=maker / 作るアプリと戻す係=設定の段(段「全部」の戻す機械は、持ち主の物の外を戻す。20-7 の 10)/ ほか=段 1
// 戻す申し出も、段「全部」の時は全部の見張り(AI の足した JS も戻せる。設計書_使いながら直すAI 20-7 の 10)
export const modeOf = (kind, cfg) => (kind === 'maker' ? 'maker' : (kind === 'app' || kind === 'revert') && cfg.stage === 'all' ? 'all' : 'stage1');

// 準備ができているか(アプリの名前が空のあいだは、機械は何もしない)
export const ready = (cfg) => !!(cfg.makeApp && cfg.putApp);

export function readEvent(file = process.env.GITHUB_EVENT_PATH) {
  if (!file) throw new Error('出来事のファイルがありません');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// GitHub の機械に値を返す(name=value の 1 行。値は決まった形だけ)
export function setOutput(name, value, file = process.env.GITHUB_OUTPUT) {
  const v = String(value);
  if (!/^[a-z_]{1,30}$/.test(name) || /[\r\n]/.test(v) || v.length > 200) throw new Error('返す値の形');
  if (file) fs.appendFileSync(file, `${name}=${v}\n`);
  return `${name}=${v}`;
}

export const isWriter = (perm) => perm === 'admin' || perm === 'maintain' || perm === 'write';

// 日本時間のきょうの始まり(UTC の ISO の字)
export function jstDayStart(now = Date.now()) {
  const j = new Date(now + 9 * 3600 * 1000);
  return new Date(Date.UTC(j.getUTCFullYear(), j.getUTCMonth(), j.getUTCDate()) - 9 * 3600 * 1000).toISOString();
}

// 版の名前(日本時間 kobo-ban-YYYYMMDD-HHMM)
export function banName(now = Date.now()) {
  const j = new Date(now + 9 * 3600 * 1000);
  const p = (x) => String(x).padStart(2, '0');
  return `kobo-ban-${j.getUTCFullYear()}${p(j.getUTCMonth() + 1)}${p(j.getUTCDate())}-${p(j.getUTCHours())}${p(j.getUTCMinutes())}`;
}

// 戻す係の枝の名前: kobo-revert/<版>-<頼みの番号>(番号は 1〜9 けた。番号の無い枝は戻す係の申し出と見ない。安全点検 2026-12-11 の 2)。3 か所(issueOfPull・authorKind・戻す係の pushBranch)で同じ決まりを使う
const REVERT_BRANCH = /^kobo-revert\/(kobo-ban-\d{8}-\d{4})-([1-9]\d{0,8})$/;
export function isRevertBranch(ref) { return REVERT_BRANCH.test(ref || ''); }

// 申し出(PR)がどの頼みの欄の物か。枝の名前だけで決める(本文や題は人が書けるので読まない)
//   作るアプリの申し出: claude/issue-<番号>-<実行の番号>(出す係が付ける)/ 戻す係の申し出: kobo-revert/… は本文の印(入れるアプリだけが書く)
export function issueOfPull(pull, cfg) {
  const m = /^claude\/issue-(\d{1,9})(?:-|$)/.exec(pull.head.ref || '');
  if (m && pull.user.login === cfg.makeApp) return Number(m[1]);
  const rb = REVERT_BRANCH.exec(pull.head.ref || '');
  if (rb && pull.user.login === cfg.putApp) {
    const r = /<!-- kobo:revert-issue=(\d{1,9}) -->/.exec(pull.body || '');
    if (!r) return null;
    if (rb[2] !== r[1]) return null; // 枝の番号と本文の番号が違う(本文が直された)時は、どの頼みの欄でもない
    return Number(r[1]);
  }
  return null;
}

// 申し出の作り手の種類: 'app'(作るアプリ)/ 'revert'(戻す係)/ 'maker'(作り手の一覧の人)/ null(断る)
export function authorKind(pull, cfg) {
  const u = pull.user;
  if (u.type === 'Bot' && cfg.makeApp && u.login === cfg.makeApp) return 'app';
  if (u.type === 'Bot' && cfg.putApp && u.login === cfg.putApp && isRevertBranch(pull.head.ref)) return 'revert';
  if (u.type === 'User' && cfg.makers.includes(u.login)) return 'maker';
  return null;
}

// 申し出が「この置き場の main へ・この置き場の枝から」か(fork は断る)
export const sameRepoToMain = (pull, repo) => pull.base.ref === 'main' && pull.base.repo === repo && pull.head.repo === repo;
