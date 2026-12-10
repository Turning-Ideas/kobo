// U6' で gh-call.mjs に足した所の試験(設計書_使いながら直すAI 14 章): 落ちた理由の字・版の名前・自分の頼みだけ・/user の 1 つだけの道
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readState, listRequests, checkAccess, USER_URL, API } from '../public/net/gh-call.mjs';
import { REPO, BOTS, TRIAL_HOST } from '../public/net/gh-config.mjs';

const KEY = 'github_pat_' + 'A1b2C3d4E5'.repeat(8);
const BOT = 'kobo-iru-kakari[bot]';
const SHA = 'c'.repeat(40);
const bot = (body) => ({ body, user: { login: BOT, type: 'Bot' } });

test('GM-1 落ちた理由は機械の行の 2 行目から・見えない字を外し 300 字まで・版の名前は形が合う時だけ', () => {
  const r = readState([bot(`<!-- kobo:state=failed pr=3 sha=${SHA} -->\n見出しが長すぎます\u202e\u200b。\n2 行目`)], [BOT]);
  assert.equal(r.state, 'failed');
  assert.equal(r.note, '見出しが長すぎます。\n2 行目');
  assert.equal([...readState([bot(`<!-- kobo:state=failed -->\n${'あ'.repeat(400)}`)], [BOT]).note].length, 300);
  assert.equal(readState([bot(`<!-- kobo:state=merged pr=3 sha=${SHA} ver=kobo-ban-20261210-1437 -->`)], [BOT]).ver, 'kobo-ban-20261210-1437');
  assert.equal(readState([bot(`<!-- kobo:state=merged pr=3 sha=${SHA} ver=main -->`)], [BOT]), null, '形の違う版の名前の行は読まない');
  // base=(試しを作った時の main の指紋。設計書 15-5 の 8)と busy(混んでいます。15-5 の 5)
  const B2 = 'b'.repeat(40);
  const withBase = readState([bot(`<!-- kobo:state=passed pr=3 sha=${SHA} base=${B2} -->`)], [BOT]);
  assert.equal(withBase.base, B2);
  assert.equal(withBase.sha, SHA);
  assert.equal(readState([bot(`<!-- kobo:state=passed pr=3 sha=${SHA} base=xyz -->`)], [BOT]), null, '形の違う base の行は読まない');
  assert.equal(readState([bot('<!-- kobo:state=busy -->')], [BOT]).state, 'busy');
});

test('GM-2 自分の頼みだけ(creator)・数・名前の形', async () => {
  const urls = [];
  const f = async (url) => { urls.push(url); return { ok: true, status: 200, json: async () => [], headers: { get: () => null } }; };
  assert.equal((await listRequests({ key: KEY, repo: 'o/r', creator: 'designer', per: 10, fetchFn: f })).ok, true);
  assert.match(urls[0], /&creator=designer&per_page=10$/);
  for (const c of ['a b', 'x&labels=y', '../', '']) assert.equal((await listRequests({ key: KEY, repo: 'o/r', creator: c, fetchFn: f })).kind, 'input', c);
  for (const p of [0, 31, 1.5]) assert.equal((await listRequests({ key: KEY, repo: 'o/r', per: p, fetchFn: f })).kind, 'input', String(p));
  assert.equal(urls.length, 1);
});

test('GM-3 置き場の外へ行けるのは決まった /user だけ・名前の形が違えば空', async () => {
  assert.equal(USER_URL, API + '/user');
  const urls = [];
  const f = async (url) => { urls.push(url); return { ok: true, status: 200, json: async () => (url === USER_URL ? { login: '<b>' } : []), headers: { get: () => null } }; };
  assert.deepEqual(await checkAccess({ key: KEY, repo: 'o/r', fetchFn: f }), { ok: true, login: '' });
  assert.deepEqual(urls.map((u) => u.startsWith(API + '/repos/o/r/') || u === USER_URL), [true, true]);
});

test('GM-4 置き場の設定は、持ち主の準備までは空(空なら頼まない)', () => {
  // 工房では空。置き場 kobo では、持ち主の準備の手順 8 で入れたちょうどの値だけ(形が合うだけの別の名前は通さない。批判係 2026-12-10)
  if (REPO === '') assert.deepEqual([...BOTS], []);
  else { assert.equal(REPO, 'Turning-Ideas/kobo'); assert.deepEqual([...BOTS], ['kobo-ireru[bot]']); }
  assert.equal(TRIAL_HOST, 'no-ko-do.pages.dev');
});
