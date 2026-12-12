// gh-call.mjs : 大きい直しの GitHub とのやりとり(設計書_使いながら直すAI の 11-1・11-2・12-1・12-2。単位 U8)
// 守り:
//  - 送る先は API(GitHub)の「repos/<持ち主>/<置き場>/」の下と、決まった USER_URL だけ。URL を外から渡す口は作らない(道は下の関数の中で組む)。
//  - デザイナーの鍵は Issues の読み書きだけ(12-1)。できるのは「頼みの欄を作る・書き足す・印を付ける・読む」だけ。
//    Merge・閉じる・戻すは、印を見た機械(入れる係・戻す係)がする。
//  - 付けてよい印は決まった物だけ。版の名前・指紋は形を見てから使う。
//  - 段の表示は、決まった機械(bot)が書いた行だけを読む(人の書いた行は、印が書いてあっても読まない)。
//  - 自動の送り直しはしない。返す字に鍵を入れない。console に何も書かない。
//  - fetchFn は差しかえられる(試験用のにせの GitHub)。
//  - sign(鍵の窓だけが渡す): 書く字に押した証し(署名の行)を付ける口。async (字, 動き, 中身) => 署名つきの字(設計書_使いながら直すAI 20-7 の 2)
const signedText = async (sign, text, action, info) => (typeof sign === 'function' ? sign(text, action, info) : text);

export const API = 'https://api.github.com';
export const API_VERSION = '2022-11-28';
export const TIMEOUT_MS = 20000;
export const BIG_LABEL = 'kobo-big';
export const ACTION_LABELS = Object.freeze({ merge: 'kobo:merge', close: 'kobo:close', revert: 'kobo:revert' });
export const STATES = Object.freeze(['working', 'checking', 'passed', 'failed', 'rebasing', 'merged', 'closed', 'reverted', 'limit', 'timeout', 'stopped', 'busy']);

const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;
const SHA = /^[0-9a-f]{40}$/;
const VERSION = /^kobo-ban-\d{8}-\d{4}$/;
const BOT = /^[A-Za-z0-9-]{1,39}\[bot\]$/;
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
export const USER_URL = 'https://api.github.com/user'; // 自分の名前を聞く、ただ 1 つの置き場の外の道(決まった字。中身を足せない)
const MAX_TITLE = 120;
const MAX_BODY = 6000;

// 置き場の名前の形を見る。戻り { owner, repo } か null
export function parseRepo(text) {
  if (typeof text !== 'string') return null;
  const m = /^([^/\s]+)\/([^/\s]+)$/.exec(text.trim());
  if (!m || !OWNER.test(m[1]) || !REPO.test(m[2]) || m[2] === '.' || m[2] === '..') return null;
  return { owner: m[1], repo: m[2] };
}

// 道を組む(外に出さない)。置き場の下だけ
function repoUrl(repo, tail) {
  const r = typeof repo === 'string' ? parseRepo(repo) : repo && OWNER.test(repo.owner) && REPO.test(repo.repo) && repo.repo !== '.' && repo.repo !== '..' ? repo : null;
  if (!r) return null;
  return `${API}/repos/${r.owner}/${r.repo}${tail}`;
}

// GitHub から来た字(題名・理由)を字のまま出す前に、見えない字・制御の字・向きを変える字を外す。切る時は字ごと(安全点検 軽-3)
const INVISIBLE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
const stripInvisible = (s) => String(s).replace(INVISIBLE, '');
const cutChars = (s, max) => { const a = [...s]; return a.length > max ? a.slice(0, max).join('') : s; };

const isNum = (n) => Number.isInteger(n) && n > 0 && n < 1e9;

// 1 回だけ送る。戻り { ok:true, status, data } / { ok:false, kind, status, need? }
// kind: 'notVisible'(404) / 'expired'(401: 期限切れ・取り消された) / 'pending'(承認待ち) / 'noPermission'(403。need=どの権限)
//       / 'busy'(429・回数の上限) / 'bad'(422) / 'network' / 'timeout' / 'server' / 'input'
async function send({ key, url, method = 'GET', body, fetchFn = globalThis.fetch, timeoutMs = TIMEOUT_MS }) {
  if (typeof key !== 'string' || !key.startsWith('github_pat_') || !url || typeof fetchFn !== 'function') return { ok: false, kind: 'input', status: 0 };
  if (!url.startsWith(API + '/repos/') && url !== USER_URL) return { ok: false, kind: 'input', status: 0 };
  const ac = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ac ? setTimeout(() => ac.abort(), timeoutMs) : null;
  let res;
  try {
    res = await fetchFn(url, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${key}`,
        'X-GitHub-Api-Version': API_VERSION,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ac ? ac.signal : undefined,
      credentials: 'omit',
      redirect: 'error',
    });
  } catch (e) {
    return { ok: false, kind: e && e.name === 'AbortError' ? 'timeout' : 'network', status: 0 };
  } finally {
    if (timer) clearTimeout(timer);
  }
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (res.ok) return { ok: true, status: res.status, data };
  const msg = data && typeof data.message === 'string' ? data.message.toLowerCase() : '';
  const remaining = res.headers && typeof res.headers.get === 'function' ? res.headers.get('x-ratelimit-remaining') : null;
  if (res.status === 401) return { ok: false, kind: 'expired', status: 401 };
  if (res.status === 404) return { ok: false, kind: 'notVisible', status: 404 };
  if (res.status === 429 || (res.status === 403 && (remaining === '0' || msg.includes('rate limit')))) return { ok: false, kind: 'busy', status: res.status };
  if (res.status === 403 && (msg.includes('approv') || msg.includes('pending'))) return { ok: false, kind: 'pending', status: 403 };
  if (res.status === 403) {
    const need = res.headers && typeof res.headers.get === 'function' ? res.headers.get('x-accepted-github-permissions') : null;
    return { ok: false, kind: 'noPermission', status: 403, need: typeof need === 'string' ? need.replace(/[^a-z_=;, ]/gi, '').slice(0, 80) : '' };
  }
  if (res.status === 422) return { ok: false, kind: 'bad', status: 422 };
  return { ok: false, kind: 'server', status: res.status };
}

// 断る文は words.mjs の NOTICES(gh + kind の頭を大きく。noPermission は ghNoPerm)。ai-big-ui.js が出す

// 鍵を入れた時の確かめ: 置き場が見えて、頼みの欄を読めるか(1 回)。そのあと自分の名前を 1 回聞く(別の PC で作りかけを探すため。14 章)
// 戻り { ok:true, login }(名前が読めなければ login は '')
export async function checkAccess({ key, repo, fetchFn, timeoutMs } = {}) {
  const url = repoUrl(repo, '/issues?per_page=1&labels=' + encodeURIComponent(BIG_LABEL));
  const r = await send({ key, url, fetchFn, timeoutMs });
  if (!r.ok) return r;
  const u = await send({ key, url: USER_URL, fetchFn, timeoutMs });
  const login = u.ok && u.data && typeof u.data.login === 'string' && LOGIN.test(u.data.login) ? u.data.login : '';
  return { ok: true, login };
}

export const byLine = (by) => (typeof by === 'string' && /^[a-z][a-z0-9]{0,7}$/.test(by) ? `\n\n<!-- kobo:by=${by} -->依頼者: ${by}` : '');

// 頼みの欄を作る(印 kobo-big)。本文はデザイナーが [この字で頼む] で見た字のまま
// by: 依頼者の呼び名(記号だけ。設計書 16-2 の 2・Q24)。形が違えば書かない。自己申告で、守りには使わない
export async function createRequest({ key, repo, title, body, by, fetchFn, timeoutMs, sign } = {}) {
  if (typeof title !== 'string' || !title.trim() || title.length > MAX_TITLE) return { ok: false, kind: 'input', status: 0 };
  if (typeof body !== 'string' || !body.trim() || body.length > MAX_BODY) return { ok: false, kind: 'input', status: 0 };
  const r = await send({ key, url: repoUrl(repo, '/issues'), method: 'POST', body: { title: title.trim(), body: await signedText(sign, body + byLine(by) + '\n\n@claude', 'request', { title: title.trim() }), labels: [BIG_LABEL] }, fetchFn, timeoutMs });
  return r.ok ? { ok: true, issue: r.data && r.data.number } : r;
}

// 言い直す: 同じ頼みの欄に @claude で書き足す
export async function sayAgain({ key, repo, issue, body, fetchFn, timeoutMs, sign } = {}) {
  if (!isNum(issue) || typeof body !== 'string' || !body.trim() || body.length > MAX_BODY) return { ok: false, kind: 'input', status: 0 };
  const r = await send({ key, url: repoUrl(repo, `/issues/${issue}/comments`), method: 'POST', body: { body: await signedText(sign, '@claude ' + body, 'again', { issue }) }, fetchFn, timeoutMs });
  return r.ok ? { ok: true } : r;
}

// [全員に入れる]: 試しの工房で見た版の指紋を書いてから、印 kobo:merge を付ける(12-2)
export async function askMerge({ key, repo, issue, seenSha, fetchFn, timeoutMs, sign } = {}) {
  if (!isNum(issue) || typeof seenSha !== 'string' || !SHA.test(seenSha)) return { ok: false, kind: 'input', status: 0 };
  const c = await send({ key, url: repoUrl(repo, `/issues/${issue}/comments`), method: 'POST', body: { body: await signedText(sign, `<!-- kobo:seen sha=${seenSha} -->\n全員に入れてください(試しの工房で見た版)`, 'merge', { issue, sha: seenSha }) }, fetchFn, timeoutMs });
  if (!c.ok) return c;
  return addLabel({ key, repo, issue, label: ACTION_LABELS.merge, fetchFn, timeoutMs });
}

// [やめる]: 「やめる」の行(署名つき)を書いてから、印 kobo:close を付ける(入れる係はこの行の署名を見る)
export async function askClose({ key, repo, issue, fetchFn, timeoutMs, sign } = {}) {
  if (!isNum(issue)) return { ok: false, kind: 'input', status: 0 };
  const c = await send({ key, url: repoUrl(repo, `/issues/${issue}/comments`), method: 'POST', body: { body: await signedText(sign, '<!-- kobo:close -->\nやめます', 'close', { issue }) }, fetchFn, timeoutMs });
  if (!c.ok) return c;
  return addLabel({ key, repo, issue, label: ACTION_LABELS.close, fetchFn, timeoutMs });
}

// [この前の版に戻す]: 版の名前を書いた頼みの欄を作り、印 kobo:revert を付ける(AI は呼ばない。@claude を書かない)
export async function askRevert({ key, repo, version, fetchFn, timeoutMs, sign } = {}) {
  if (typeof version !== 'string' || !VERSION.test(version)) return { ok: false, kind: 'input', status: 0 };
  const r = await send({ key, url: repoUrl(repo, '/issues'), method: 'POST', body: { title: `版を戻す: ${version}`, body: await signedText(sign, `<!-- kobo:revert-to=${version} -->\nこの版の前に戻してください`, 'revert', { version }), labels: [ACTION_LABELS.revert, BIG_LABEL] }, fetchFn, timeoutMs });
  return r.ok ? { ok: true, issue: r.data && r.data.number } : r;
}

async function addLabel({ key, repo, issue, label, fetchFn, timeoutMs }) {
  if (!isNum(issue) || !Object.values(ACTION_LABELS).includes(label)) return { ok: false, kind: 'input', status: 0 };
  const r = await send({ key, url: repoUrl(repo, `/issues/${issue}/labels`), method: 'POST', body: { labels: [label] }, fetchFn, timeoutMs });
  return r.ok ? { ok: true } : r;
}

// 頼みの欄の書きこみを読む(20 秒ごとに呼ぶ側が決める)
export async function readComments({ key, repo, issue, fetchFn, timeoutMs } = {}) {
  if (!isNum(issue)) return { ok: false, kind: 'input', status: 0 };
  const r = await send({ key, url: repoUrl(repo, `/issues/${issue}/comments?per_page=100`), fetchFn, timeoutMs });
  return r.ok ? { ok: true, comments: Array.isArray(r.data) ? r.data : [] } : r;
}

// 自分の開いている頼み(作りかけを戻す。12-3 の 9)と、閉じた頼み(歴史)
// creator(自分の名前)を渡すと、その人の頼みだけ。per: 1〜30
export async function listRequests({ key, repo, state = 'open', creator, per = 30, fetchFn, timeoutMs } = {}) {
  if (state !== 'open' && state !== 'closed') return { ok: false, kind: 'input', status: 0 };
  if (creator !== undefined && (typeof creator !== 'string' || !LOGIN.test(creator))) return { ok: false, kind: 'input', status: 0 };
  if (!Number.isInteger(per) || per < 1 || per > 30) return { ok: false, kind: 'input', status: 0 };
  const who = creator ? `&creator=${creator}` : '';
  const r = await send({ key, url: repoUrl(repo, `/issues?state=${state}&labels=${encodeURIComponent(BIG_LABEL)}${who}&per_page=${per}`), fetchFn, timeoutMs });
  if (!r.ok) return r;
  const list = (Array.isArray(r.data) ? r.data : []).filter((x) => x && !x.pull_request && isNum(x.number))
    .map((x) => ({ issue: x.number, title: typeof x.title === 'string' ? cutChars(stripInvisible(x.title).trim(), MAX_TITLE) : '', by: x.user && typeof x.user.login === 'string' ? x.user.login : '' }));
  return { ok: true, list };
}

// 頼みの欄 1 つを読む(鍵の窓の確かめの窓が、題を GitHub から読み直す。20-7 の 5)
export async function readIssue({ key, repo, issue, fetchFn, timeoutMs } = {}) {
  if (!isNum(issue)) return { ok: false, kind: 'input', status: 0 };
  const r = await send({ key, url: repoUrl(repo, '/issues/' + issue), fetchFn, timeoutMs });
  if (!r.ok) return r;
  const x = r.data || {};
  return { ok: true, issue, title: typeof x.title === 'string' ? cutChars(stripInvisible(x.title).trim(), MAX_TITLE) : '', state: x.state === 'open' ? 'open' : 'closed', isPull: !!x.pull_request,
    by: x.user && typeof x.user.login === 'string' && LOGIN.test(x.user.login) ? x.user.login : '', labels: Array.isArray(x.labels) ? x.labels.map((l) => String((l && l.name) || l)) : [] };
}

// 押す人の名簿(機械/押す人の名簿.json)を main から読む。戻り { ok, devices:[{x,y}] }。確かめの窓が「この端末は名簿にあるか」を見るため(読むだけ)
export async function readRoster({ key, repo, fetchFn, timeoutMs } = {}) {
  const r = await send({ key, url: repoUrl(repo, '/contents/' + encodeURIComponent('機械') + '/' + encodeURIComponent('押す人の名簿.json')), fetchFn, timeoutMs });
  if (!r.ok) return r;
  try {
    const b64 = String((r.data && r.data.content) || '').replace(/\s+/g, '');
    if (!b64 || (r.data.encoding && r.data.encoding !== 'base64')) return { ok: false, kind: 'shape', status: 0 };
    const bin = atob(b64);
    const j = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    if (!j || !Array.isArray(j.端末)) return { ok: false, kind: 'shape', status: 0 };
    const devices = j.端末.filter((e) => e && e.鍵 && e.鍵.kty === 'EC' && e.鍵.crv === 'P-256' && typeof e.鍵.x === 'string' && typeof e.鍵.y === 'string').map((e) => ({ x: e.鍵.x, y: e.鍵.y }));
    return { ok: true, devices };
  } catch { return { ok: false, kind: 'shape', status: 0 }; }
}

// 申し出 1 つを読む(試しの工房 pr-N の申し出が開いているか。20-7 の 4)
export async function readPull({ key, repo, pr, fetchFn, timeoutMs } = {}) {
  if (!isNum(pr)) return { ok: false, kind: 'input', status: 0 };
  const r = await send({ key, url: repoUrl(repo, '/pulls/' + pr), fetchFn, timeoutMs });
  if (!r.ok) return r;
  const x = r.data || {};
  return { ok: true, pr, state: x.state === 'open' ? 'open' : 'closed', ref: x.head && typeof x.head.ref === 'string' ? x.head.ref : '', sha: x.head && SHA.test(String(x.head.sha)) ? x.head.sha : '', files: isNum(x.changed_files) ? x.changed_files : null };
}

// ---- 段を読む(通信なし。試験しやすいように分けた) ----
const STATE_LINE = /<!--\s*kobo:state=([a-z]+)(?:\s+pr=(\d{1,9}))?(?:\s+sha=([0-9a-f]{40}))?(?:\s+base=([0-9a-f]{40}))?(?:\s+ver=(kobo-ban-\d{8}-\d{4}))?\s*-->/;
const NOTE_MAX = 300;
// 段の行の 2 行目からの字(落ちた理由など)。字のまま出すので、見えない字・制御の字だけ外して 300 字まで
const noteOf = (body, end) => cutChars(stripInvisible(body.slice(end)).trim(), NOTE_MAX);

// comments: GitHub の返す形 [{ body, user:{ login, type } }]。bots: 段を書いてよい機械の名前(例 'kobo-iru-kakari[bot]')
// 戻り { state, pr, sha, base, ver, note }(base=試しを作った時の main の指紋) か null(まだ段が無い)。人(type が Bot でない・名前が一覧に無い)の行は読まない。最後の正しい行を使う
export function readState(comments, bots) {
  const allow = new Set((Array.isArray(bots) ? bots : []).filter((b) => typeof b === 'string' && BOT.test(b)));
  let last = null;
  for (const c of Array.isArray(comments) ? comments : []) {
    if (!c || !c.user || c.user.type !== 'Bot' || !allow.has(c.user.login) || typeof c.body !== 'string') continue;
    const m = STATE_LINE.exec(c.body);
    if (!m || !STATES.includes(m[1])) continue;
    last = { state: m[1], pr: m[2] ? Number(m[2]) : null, sha: m[3] || null, base: m[4] || null, ver: m[5] || null, note: noteOf(c.body, m.index + m[0].length) };
  }
  return last;
}
