// U8: 大きい直しの GitHub の鍵(gh-key.mjs)と通信(gh-call.mjs)の試験。設計書_使いながら直すAI の 11-2・11-4・12 章
// 本物の GitHub・本物の鍵は使わない(にせの GitHub=下の fakeGitHub)。
// 外すと落ちる: 鍵の形・伏せ字・断る文・送る先・印の一覧・版の名前の形・人の書いた段の行を読まない、を 1 つずつ見る。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkGhKeyShape, saveGhKey, loadGhKey, hasGhKey, maskGhKey, hideGh, GH_KEY_STORE_NAME } from '../public/net/gh-key.mjs';
import { parseRepo, checkAccess, createRequest, sayAgain, askMerge, askClose, askRevert, readComments, listRequests, readState, API, ACTION_LABELS, BIG_LABEL } from '../public/net/gh-call.mjs';
import { NOTICES } from '../public/v4/words.mjs';
import { ghWord } from '../public/net/ai-big-ui.js';

const KEY = 'github_pat_' + 'A1b2C3d4E5'.repeat(8); // にせの鍵(91 字)
const REPO = 'kobo-org/kobo-site';
const BOTNAME = 'kobo-iru-kakari[bot]';
const SHA1 = 'a'.repeat(40);
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

// ---- にせの GitHub(覚えておくだけ。決まった道だけ答える) ----
function fakeGitHub({ key = KEY, status } = {}) {
  const s = { issues: [], comments: new Map(), calls: [], nextId: 1 };
  const reply = (code, data, headers = {}) => ({ ok: code >= 200 && code < 300, status: code, json: async () => data, headers: { get: (h) => headers[h.toLowerCase()] ?? null } });
  s.fetch = async (url, opt) => {
    s.calls.push({ url, method: opt.method, body: opt.body ? JSON.parse(opt.body) : undefined, opt });
    if (status) return reply(status.code, { message: status.message || '' }, status.headers || {});
    if (opt.headers.Authorization !== `Bearer ${key}`) return reply(401, { message: 'Bad credentials' });
    const u = new URL(url);
    if (u.pathname === '/user' && opt.method === 'GET') return reply(200, { login: 'designer', type: 'User' });
    const p = u.pathname.replace('/repos/kobo-org/kobo-site', '');
    if (!u.pathname.startsWith('/repos/kobo-org/kobo-site/')) return reply(404, { message: 'Not Found' });
    if (p === '/issues' && opt.method === 'POST') {
      const b = JSON.parse(opt.body);
      const it = { number: s.nextId++, title: b.title, body: b.body, labels: [...b.labels], state: 'open', user: { login: 'designer', type: 'User' } };
      s.issues.push(it); s.comments.set(it.number, []);
      return reply(201, it);
    }
    if (p === '/issues' && opt.method === 'GET') {
      const st = u.searchParams.get('state') || 'open'; const lb = u.searchParams.get('labels'); const cr = u.searchParams.get('creator');
      return reply(200, s.issues.filter((i) => i.state === st && (!lb || i.labels.includes(lb)) && (!cr || i.user.login === cr)));
    }
    let m = /^\/issues\/(\d+)\/comments$/.exec(p);
    if (m) {
      const list = s.comments.get(Number(m[1])); if (!list) return reply(404, { message: 'Not Found' });
      if (opt.method === 'POST') { const c = { body: JSON.parse(opt.body).body, user: { login: 'designer', type: 'User' } }; list.push(c); return reply(201, c); }
      return reply(200, list);
    }
    m = /^\/issues\/(\d+)\/labels$/.exec(p);
    if (m && opt.method === 'POST') { const it = s.issues.find((i) => i.number === Number(m[1])); if (!it) return reply(404, {}); it.labels.push(...JSON.parse(opt.body).labels); return reply(200, it.labels.map((name) => ({ name }))); }
    return reply(404, { message: 'Not Found' });
  };
  s.bot = (issue, body, login = BOTNAME, type = 'Bot') => s.comments.get(issue).push({ body, user: { login, type } });
  return s;
}

test('U8-1 鍵の形: fine-grained だけ通る。伏せ字・古い形・短い・長い・使えない字は断る(理由つき)', () => {
  assert.deepEqual(checkGhKeyShape(KEY), { ok: true, key: KEY });
  assert.equal(checkGhKeyShape(' ' + KEY + '\n').key, KEY, '前後の空白・改行は取る');
  assert.equal(checkGhKeyShape(KEY.replace('A1', 'Ａ1')).key, KEY, '全角の英数字は半角に');
  const why = (t) => checkGhKeyShape(t).why;
  assert.equal(why('github_pat_••••abcd'), 'masked');
  assert.equal(why('github_pat_' + 'x'.repeat(40) + '...'), 'masked');
  assert.equal(why('ghp_' + 'x'.repeat(36)), 'classic');
  assert.equal(why('sk-ant-api03-' + 'x'.repeat(40)), 'prefix');
  assert.equal(why('github_pat_abc'), 'short');
  assert.equal(why('github_pat_' + 'x'.repeat(300)), 'long');
  assert.equal(why('github_pat_' + 'x'.repeat(40) + '-y'), 'chars');
  for (const w of ['masked', 'classic', 'prefix', 'short', 'long', 'chars']) assert.ok(Object.values(NOTICES).includes(ghWord(w)), w);
  assert.equal(JSON.stringify(checkGhKeyShape('github_pat_abc')).includes('github_pat_abc'), false, '断る時に鍵の字を返さない');
});

test('U8-2 鍵の保存・読み・伏せ字・隠す', () => {
  const st = mem();
  assert.equal(hasGhKey(st), false);
  assert.equal(saveGhKey('ghp_' + 'x'.repeat(36), st).ok, false);
  assert.equal(st.getItem(GH_KEY_STORE_NAME), null, '形が違えば保存しない');
  assert.equal(saveGhKey(KEY, st).ok, true);
  assert.equal(loadGhKey(st), KEY);
  st.setItem(GH_KEY_STORE_NAME, 'こわれた');
  assert.equal(loadGhKey(st), null, '形の違う物は返さない');
  assert.equal(saveGhKey(KEY, null).reason, 'storage');
  assert.equal(maskGhKey(KEY), 'github_pat_••••' + KEY.slice(-4));
  assert.equal(maskGhKey('x'), '');
  assert.equal(hideGh(`誤り ${KEY} と ghp_${'y'.repeat(36)}`), '誤り [key] と [key]');
});

test('U8-3 置き場の名前の形', () => {
  assert.deepEqual(parseRepo('kobo-org/kobo-site'), { owner: 'kobo-org', repo: 'kobo-site' });
  for (const bad of ['kobo-org', 'a/b/c', '../x', 'kobo-org/..', 'https://evil.example/x', 'kobo org/x', '-bad/x', '', null]) assert.equal(parseRepo(bad), null, String(bad));
});

test('U8-4 送る先は api.github.com の置き場の下だけ・鍵は Authorization にだけ・送り直さない', async () => {
  const g = fakeGitHub();
  assert.equal((await createRequest({ key: KEY, repo: REPO, title: '見出しを大きく', body: 'どこを: 見出し\nどうしたい: 大きく', fetchFn: g.fetch })).ok, true);
  await askRevert({ key: KEY, repo: REPO, version: 'kobo-ban-20261210-1209', fetchFn: g.fetch });
  await readComments({ key: KEY, repo: REPO, issue: 1, fetchFn: g.fetch });
  for (const c of g.calls) {
    assert.ok(c.url.startsWith(API + '/repos/kobo-org/kobo-site/'), c.url);
    assert.equal(c.url.includes(KEY), false);
    assert.equal(JSON.stringify(c.body || {}).includes(KEY), false);
    assert.equal(c.opt.credentials, 'omit');
    assert.equal(c.opt.redirect, 'error');
  }
  // 変な置き場・変な鍵では送らない
  const n = g.calls.length;
  for (const repo of ['evil.example/x/y', '../../x', 'a b/c']) assert.equal((await checkAccess({ key: KEY, repo, fetchFn: g.fetch })).kind, 'input');
  assert.equal((await checkAccess({ key: 'sk-ant-api03-x', repo: REPO, fetchFn: g.fetch })).kind, 'input');
  assert.equal(g.calls.length, n, '送っていない');
  // 落ちても 1 回だけ
  const bad = fakeGitHub({ status: { code: 500 } });
  assert.equal((await checkAccess({ key: KEY, repo: REPO, fetchFn: bad.fetch })).kind, 'server');
  assert.equal(bad.calls.length, 1);
});

test('U8-5 断る文: 見えない・期限切れ・承認待ち・権限が足りない(どの権限か)・混んでいる・つながらない', async () => {
  const kind = async (status) => checkAccess({ key: KEY, repo: REPO, fetchFn: fakeGitHub({ status }).fetch });
  assert.equal((await kind({ code: 404 })).kind, 'notVisible');
  assert.equal((await kind({ code: 401 })).kind, 'expired');
  assert.equal((await kind({ code: 403, message: 'This token has not been approved by the organization' })).kind, 'pending');
  const np = await kind({ code: 403, message: 'Resource not accessible by personal access token', headers: { 'x-accepted-github-permissions': 'issues=write' } });
  assert.deepEqual([np.kind, np.need], ['noPermission', 'issues=write']);
  assert.equal((await kind({ code: 403, message: 'API rate limit exceeded', headers: { 'x-ratelimit-remaining': '0' } })).kind, 'busy');
  assert.equal((await checkAccess({ key: KEY, repo: REPO, fetchFn: async () => { throw new TypeError('x'); } })).kind, 'network');
  for (const k of ['notVisible', 'expired', 'pending', 'noPermission', 'busy', 'network', 'timeout', 'server', 'bad', 'input', 'storage']) assert.ok(Object.values(NOTICES).includes(ghWord(k)), k);
  assert.equal(ghWord('知らない'), NOTICES.ghServer, '知らない理由は「止まっています」');
});

test('U8-6 印は決まった物だけ・版の名前と指紋は形を見る', async () => {
  const g = fakeGitHub();
  await createRequest({ key: KEY, repo: REPO, title: 't', body: 'b', fetchFn: g.fetch });
  assert.equal((await askMerge({ key: KEY, repo: REPO, issue: 1, seenSha: 'abc', fetchFn: g.fetch })).kind, 'input');
  assert.equal((await askMerge({ key: KEY, repo: REPO, issue: 1, seenSha: SHA1.toUpperCase(), fetchFn: g.fetch })).kind, 'input');
  for (const v of ['kobo-ban-2026121-1209', 'main', 'kobo-ban-20261210-1209; rm', 'v1']) assert.equal((await askRevert({ key: KEY, repo: REPO, version: v, fetchFn: g.fetch })).kind, 'input', v);
  assert.equal((await askClose({ key: KEY, repo: REPO, issue: 0, fetchFn: g.fetch })).kind, 'input');
  const labels = g.calls.filter((c) => c.url.endsWith('/labels')).flatMap((c) => c.body.labels);
  assert.deepEqual(labels, [], '形の違う頼みでは印を付けない');
});

test('U8-7 段は決まった機械の行だけ読む(人が印の字を書いても段は進まない)', () => {
  const line = (st) => `<!-- kobo:state=${st} pr=12 sha=${SHA1} -->`;
  const cs = [
    { body: line('checking'), user: { login: BOTNAME, type: 'Bot' } },
    { body: line('passed'), user: { login: 'designer', type: 'User' } },
    { body: line('merged'), user: { login: 'claude[bot]', type: 'Bot' } },
    { body: line('merged'), user: { login: BOTNAME, type: 'User' } },
    { body: '<!-- kobo:state=hacked pr=12 -->', user: { login: BOTNAME, type: 'Bot' } },
  ];
  assert.deepEqual(readState(cs, [BOTNAME]), { state: 'checking', pr: 12, sha: SHA1, base: null, ver: null, note: '' });
  assert.equal(readState(cs, []), null, '機械の一覧が空なら何も読まない');
  assert.equal(readState(cs, ['designer']), null, '[bot] で終わらない名前は一覧に入れない');
  assert.equal(readState(null, [BOTNAME]), null);
});

test('U8-8 にせの GitHub で 頼む → 段 → 全員に入れる → 戻す が通る', async () => {
  const g = fakeGitHub();
  const f = g.fetch;
  assert.deepEqual(await checkAccess({ key: KEY, repo: REPO, fetchFn: f }), { ok: true, login: 'designer' });
  const r = await createRequest({ key: KEY, repo: REPO, title: '見出しを丸く', body: 'どこを: ボタン\nどうしたい: 角を丸く', fetchFn: f });
  assert.deepEqual(r, { ok: true, issue: 1 });
  assert.ok(g.issues[0].body.endsWith('@claude'));
  assert.deepEqual(g.issues[0].labels, [BIG_LABEL]);
  // 作りかけは開いている頼みから戻る
  assert.deepEqual((await listRequests({ key: KEY, repo: REPO, fetchFn: f })).list, [{ issue: 1, title: '見出しを丸く', by: 'designer' }]);
  // 機械が段を書く → 工房が読む
  g.bot(1, `<!-- kobo:state=working -->`);
  g.bot(1, `<!-- kobo:state=failed pr=12 sha=${'b'.repeat(40)} -->\n見出しが長すぎます`);
  assert.equal(readState((await readComments({ key: KEY, repo: REPO, issue: 1, fetchFn: f })).comments, [BOTNAME]).state, 'failed');
  assert.equal((await sayAgain({ key: KEY, repo: REPO, issue: 1, body: '短くして', fetchFn: f })).ok, true);
  g.bot(1, `<!-- kobo:state=passed pr=12 sha=${SHA1} -->`);
  const st = readState((await readComments({ key: KEY, repo: REPO, issue: 1, fetchFn: f })).comments, [BOTNAME]);
  assert.deepEqual(st, { state: 'passed', pr: 12, sha: SHA1, base: null, ver: null, note: '' });
  // 見た版の指紋を書いてから印を付ける
  assert.deepEqual(await askMerge({ key: KEY, repo: REPO, issue: 1, seenSha: st.sha, fetchFn: f }), { ok: true });
  assert.ok(g.comments.get(1).some((c) => c.body.includes(`kobo:seen sha=${SHA1}`)));
  assert.ok(g.issues[0].labels.includes(ACTION_LABELS.merge));
  g.bot(1, `<!-- kobo:state=merged pr=12 sha=${SHA1} -->`);
  // 戻す(AI を呼ばない: @claude を書かない)
  const rv = await askRevert({ key: KEY, repo: REPO, version: 'kobo-ban-20261210-1437', fetchFn: f });
  assert.deepEqual(rv, { ok: true, issue: 2 });
  assert.deepEqual(g.issues[1].labels, [ACTION_LABELS.revert, BIG_LABEL], '戻す頼みも kobo-big(付けないと戻した版が直しの歴史に出ない。決定事項 2026-12-11 / 24)');
  assert.equal(g.issues[1].body.includes('@claude'), false);
  assert.ok(g.issues[1].body.includes('kobo:revert-to=kobo-ban-20261210-1437'));
});

test('U8-9 外すと落ちる: 別の鍵では書けない・長すぎる本文は送らない', async () => {
  const g = fakeGitHub({ key: KEY });
  const other = 'github_pat_' + 'Z9'.repeat(40);
  assert.equal((await createRequest({ key: other, repo: REPO, title: 't', body: 'b', fetchFn: g.fetch })).kind, 'expired');
  assert.equal((await createRequest({ key: KEY, repo: REPO, title: 't', body: 'x'.repeat(6001), fetchFn: g.fetch })).kind, 'input');
  assert.equal((await createRequest({ key: KEY, repo: REPO, title: 'x'.repeat(121), body: 'b', fetchFn: g.fetch })).kind, 'input');
});
