// 大きい直しの画面(public/net/ai-big-ui.js)の、通信しない部品の試験。安全点検(2026-12-10)の 中-1・軽-3・軽-4 を直した事を確かめる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPublic, requestText, trialUrl, viewOf, ghWord, verLabel } from '../public/net/ai-big-ui.js';
import { listRequests, sayAgain } from '../public/net/gh-call.mjs';
import { NAMES, NOTICES } from '../public/v4/words.mjs';

const GH_KEY = 'github_pat_' + 'Q7w'.repeat(25);
const AI_KEY = 'sk-ant-api03-' + 'x9'.repeat(30);
const RLO = String.fromCharCode(0x202e);
const ZW = String.fromCharCode(0x200b);

test('UI-1 公開の頼みの欄に書く字は、鍵(GitHub・古い形・Anthropic)・メールを伏せる', () => {
  for (const k of [GH_KEY, 'ghp_' + 'a'.repeat(36), AI_KEY]) {
    const t = cleanPublic(`鍵は ${k} です`);
    assert.ok(!t.includes(k.slice(0, 15)), t);
    assert.match(t, /\[key\]/);
  }
  assert.doesNotMatch(cleanPublic('連絡は someone@example.com まで'), /someone@example\.com/);
  assert.equal(cleanPublic(null), '');
});

test('UI-2 頼みの本文: メモの字に鍵があっても出ない・題名は字ごとに 40 字で切る', () => {
  const memo = { title: 'あ'.repeat(50), scene: '上の帯', trouble: `困る ${GH_KEY}`, idea: `欲しい ${AI_KEY}` };
  const r = requestText(memo, 'look');
  assert.equal([...r.title].length, 40);
  assert.ok(!r.body.includes(GH_KEY) && !r.body.includes(AI_KEY), r.body);
  const emoji = requestText({ title: String.fromCodePoint(0x1f600).repeat(45) }, 'look');
  assert.equal([...emoji.title].length, 40);
  assert.ok(!emoji.title.includes(String.fromCharCode(0xfffd)));
});

test('UI-3 GitHub から来た題名は、見えない字・向きを変える字を外し、字ごとに切る', async () => {
  const fetchFn = async () => ({ ok: true, status: 200, json: async () => [{ number: 3, title: `前${RLO}後${ZW}`, user: { login: 'designer' } }] });
  const r = await listRequests({ key: GH_KEY, repo: 'kobo-org/kobo-site', state: 'closed', fetchFn });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.list[0].title, '前後');
});

test('UI-4 置き場を組の形で渡しても . と .. は断る(送らない)', async () => {
  let sent = 0;
  const fetchFn = async () => { sent++; return { ok: true, status: 201, json: async () => ({}) }; };
  for (const repo of [{ owner: 'kobo-org', repo: '..' }, { owner: 'kobo-org', repo: '.' }]) {
    const r = await sayAgain({ key: GH_KEY, repo, issue: 1, body: 'x', fetchFn });
    assert.equal(r.ok, false);
  }
  assert.equal(sent, 0);
});

test('UI-5 試しの工房の URL は番号だけから。おかしな番号は空', () => {
  assert.equal(trialUrl(12, 'no-ko-do.pages.dev'), 'https://pr-12.no-ko-do.pages.dev');
  for (const bad of [0, -1, 1.5, '12', 1e10, NaN]) assert.equal(trialUrl(bad, 'no-ko-do.pages.dev'), '');
});

test('UI-6 段の見え方と断りの字は words の字', () => {
  assert.equal(ghWord('expired'), NOTICES.ghExpired);
  assert.equal(ghWord('なにか'), NOTICES.ghServer);
  assert.equal(viewOf({ state: 'merged' }).msg, NOTICES.bigMerged);
  assert.equal(viewOf({ state: 'merged' }).done, true);
});

test('UI-7 版の名前は人の読む形で出す(機械の形 kobo-ban- を見せない)', () => {
  assert.equal(verLabel('kobo-ban-20261210-1500'), '2026年12月10日 15:00');
  assert.equal(verLabel('kobo-ban-20270105-0905'), '2027年1月5日 09:05');
  assert.equal(verLabel('kobo-ban-2026121-1500'), 'kobo-ban-2026121-1500');
  assert.equal(verLabel('<b>x</b>'), '<b>x</b>');
  assert.equal(verLabel(undefined), '');
});

test('UI-8 見た目の頼みは「工房の見た目」と決めつけない(初めの見た目もある)・届く人に、今あるサイトも変わる事を出す(設計書_使いながら直すAI 17 章)', () => {
  const r = requestText({ title: '字が小さい', scene: '本文', trouble: '小さい', idea: '大きく' }, 'look');
  assert.ok(r.body.endsWith(`: ${NAMES.bigLook}`), r.body);
  assert.ok(!NAMES.bigLook.includes('工房'), NAMES.bigLook);
  assert.match(NOTICES.bigWho, /初めの見た目/);
  assert.match(NOTICES.bigWho, /今あるサイトも変わります/);
  assert.ok(requestText({}, 'template').body.endsWith(`: ${NAMES.bigTemplate}`));
});
