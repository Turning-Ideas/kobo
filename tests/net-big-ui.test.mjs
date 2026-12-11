// 大きい直しの画面(public/net/ai-big-ui.js)の、通信しない部品の試験。安全点検(2026-12-10)の 中-1・軽-3・軽-4 を直した事を確かめる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPublic, requestText, trialUrl, viewOf, ghWord, verLabel, mountBig, POLL_MS } from '../public/net/ai-big-ui.js';
import { listRequests, sayAgain } from '../public/net/gh-call.mjs';
import { saveGhKey } from '../public/net/gh-key.mjs';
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

function makeFakeEnv() {
  const mkEl = (tag, cls, text) => {
    const attrs = new Map();
    const el = {
      tag,
      className: cls || '',
      textContent: text == null ? '' : String(text),
      hidden: false,
      disabled: false,
      value: '',
      title: '',
      dataset: {},
      children: [],
      scrollTop: 0,
      scrollHeight: 0,
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k); },
      appendChild(c) { el.children.push(c); return c; },
      append(...cs) { for (const c of cs) el.children.push(c); },
      replaceChildren(...cs) { el.children = [...cs]; },
      addEventListener() {},
      focus() {},
      remove() {},
      scrollIntoView() {},
      getBoundingClientRect() { return { bottom: 0 }; },
    };
    return el;
  };
  const button = (cls, text, onClick) => {
    const b = mkEl('button', cls, text);
    b.click = () => { if (!b.disabled) return onClick(); };
    return b;
  };
  const map = new Map();
  const store = {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
  };
  const saved = saveGhKey(GH_KEY, store);
  assert.equal(saved.ok, true);
  let nextId = 1;
  const timers = new Map();
  const win = {
    setInterval(fn, ms) {
      const id = nextId++;
      timers.set(id, { fn, ms });
      return id;
    },
    clearInterval(id) { timers.delete(id); },
    open() {},
  };
  const tickAll = async () => {
    for (const { fn } of [...timers.values()]) await fn();
  };
  const log = mkEl('div', 'ai-log');
  const findAll = (root, pred, out = []) => {
    if (pred(root)) out.push(root);
    for (const c of root.children || []) findAll(c, pred, out);
    return out;
  };
  const byAi = (root, name) => findAll(root, (e) => e.getAttribute('data-ai') === name);
  return { doc: {}, make: mkEl, button, store, win, log, timers, tickAll, findAll, byAi };
}

test('UI-9 直しの歴史に reverted(ver つき)も出し、題は戻した版なら決まった字(ver 無し・failed は出さない)', async () => {
  const env = makeFakeEnv();
  const states = new Map([
    [10, { state: 'merged', ver: 'kobo-ban-20261210-1500' }],
    [11, { state: 'reverted', ver: 'kobo-ban-20261211-0900' }],
    [12, { state: 'reverted', ver: null }],
    [13, { state: 'failed', ver: 'kobo-ban-20261211-0930', note: '失敗' }],
  ]);
  const api = {
    parseRepo: () => ({ owner: 'kobo-org', repo: 'kobo-site' }),
    listRequests: async () => ({
      ok: true,
      list: [
        { issue: 10, title: 'ボタンを大きく' },
        { issue: 11, title: '前の版に戻す: kobo-ban-20261210-1500' },
        { issue: 12, title: 'ver 無しの戻し' },
        { issue: 13, title: '失敗した戻し' },
      ],
    }),
    readComments: async ({ issue }) => ({ ok: true, comments: [issue] }),
    readState: (comments) => states.get(comments[0]) || null,
  };
  const ui = mountBig({ ...env, repo: 'kobo-org/kobo-site', gh: api });
  await ui.histOpen.click();
  const histSheet = ui.sheets.find((s) => s.getAttribute('data-ai') === 'big-hist');
  const rows = env.byAi(histSheet, 'big-hist-row');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].children[0].textContent, 'ボタンを大きく');
  assert.equal(rows[0].children[1].title, 'kobo-ban-20261210-1500');
  assert.equal(rows[1].children[0].textContent, NOTICES.bigRevertedTitle, '戻した版の題に機械の名前を出さない');
  assert.equal(rows[1].children[1].title, 'kobo-ban-20261211-0900');
});

test('UI-10 戻す頼みを出したら 20 秒ごとに見張り、reverted で「前の版に戻しました」を出し止める', async () => {
  const env = makeFakeEnv();
  let revCalls = 0;
  const polled = [];
  const api = {
    parseRepo: () => ({ owner: 'kobo-org', repo: 'kobo-site' }),
    listRequests: async () => ({ ok: true, list: [{ issue: 10, title: '見出し' }] }),
    askRevert: async () => ({ ok: true, issue: 77 }),
    readComments: async ({ issue }) => {
      if (issue === 10) return { ok: true, comments: [{ state: 'merged', ver: 'kobo-ban-20261210-1500' }] };
      polled.push(issue);
      revCalls++;
      return { ok: true, comments: [revCalls < 2 ? null : { state: 'reverted', ver: 'kobo-ban-20261211-1000' }] };
    },
    readState: (comments) => comments[0] || null,
  };
  const ui = mountBig({ ...env, repo: 'kobo-org/kobo-site', gh: api });
  await ui.histOpen.click();
  const histSheet = ui.sheets.find((s) => s.getAttribute('data-ai') === 'big-hist');
  const confirmSheet = ui.sheets.find((s) => s.getAttribute('data-ai') === 'big-confirm');
  const row = env.byAi(histSheet, 'big-hist-row')[0];
  const revertBtn = env.byAi(row, 'big-revert')[0];
  const msg = env.findAll(row, (e) => e.className === 'ai-card-state')[0];
  const confirmYes = env.byAi(confirmSheet, 'big-confirm-yes')[0];

  revertBtn.click();
  await confirmYes.click();
  assert.equal(msg.textContent, NOTICES.bigRevertSent);
  assert.equal(revertBtn.disabled, true);
  assert.equal(env.timers.size, 1);
  assert.equal([...env.timers.values()][0].ms, POLL_MS);
  assert.equal(POLL_MS, 20000);

  await env.tickAll();
  assert.deepEqual(polled, [77]);
  assert.equal(msg.textContent, NOTICES.bigRevertSent);
  assert.equal(env.timers.size, 1);

  await env.tickAll();
  assert.deepEqual(polled, [77, 77]);
  assert.equal(NOTICES.bigReverted, '前の版に戻しました');
  assert.equal(msg.textContent, NOTICES.bigReverted);
  assert.equal(env.timers.size, 0);
});

test('UI-11 戻す頼みが failed なら note を textContent で出し止める(note が空なら既定の字)', async () => {
  for (const [note, expected] of [
    ['<b>ぶつかり</b>で戻せませんでした', '<b>ぶつかり</b>で戻せませんでした'],
    ['', NOTICES.bigRevertFailed],
  ]) {
    const env = makeFakeEnv();
    const api = {
      parseRepo: () => ({ owner: 'kobo-org', repo: 'kobo-site' }),
      listRequests: async () => ({ ok: true, list: [{ issue: 10, title: '見出し' }] }),
      askRevert: async () => ({ ok: true, issue: 78 }),
      readComments: async ({ issue }) => ({
        ok: true,
        comments: [issue === 10 ? { state: 'merged', ver: 'kobo-ban-20261210-1500' } : { state: 'failed', note }],
      }),
      readState: (comments) => comments[0] || null,
    };
    const ui = mountBig({ ...env, repo: 'kobo-org/kobo-site', gh: api });
    await ui.histOpen.click();
    const histSheet = ui.sheets.find((s) => s.getAttribute('data-ai') === 'big-hist');
    const confirmSheet = ui.sheets.find((s) => s.getAttribute('data-ai') === 'big-confirm');
    const row = env.byAi(histSheet, 'big-hist-row')[0];
    const msg = env.findAll(row, (e) => e.className === 'ai-card-state')[0];

    env.byAi(row, 'big-revert')[0].click();
    await env.byAi(confirmSheet, 'big-confirm-yes')[0].click();
    assert.equal(env.timers.size, 1);

    await env.tickAll();
    assert.equal(msg.textContent, expected);
    assert.equal('innerHTML' in msg, false);
    assert.equal(env.timers.size, 0);
  }
});

test('UI-12 戻す見張りは、歴史の紙を閉じた時・画面を閉じた時・破棄した時に止まる', async () => {
  const env = makeFakeEnv();
  let seq = 88;
  const api = {
    parseRepo: () => ({ owner: 'kobo-org', repo: 'kobo-site' }),
    listRequests: async () => ({ ok: true, list: [{ issue: 10, title: '見出し' }] }),
    askRevert: async () => ({ ok: true, issue: seq++ }),
    readComments: async ({ issue }) => ({
      ok: true,
      comments: [issue === 10 ? { state: 'merged', ver: 'kobo-ban-20261210-1500' } : null],
    }),
    readState: (comments) => comments[0] || null,
  };
  const ui = mountBig({ ...env, repo: 'kobo-org/kobo-site', gh: api });
  const histSheet = ui.sheets.find((s) => s.getAttribute('data-ai') === 'big-hist');
  const confirmSheet = ui.sheets.find((s) => s.getAttribute('data-ai') === 'big-confirm');
  const startRevert = async () => {
    await ui.histOpen.click();
    const row = env.byAi(histSheet, 'big-hist-row')[0];
    env.byAi(row, 'big-revert')[0].click();
    await env.byAi(confirmSheet, 'big-confirm-yes')[0].click();
    assert.equal(env.timers.size, 1);
  };

  // 歴史の紙を閉じた時
  await startRevert();
  env.byAi(histSheet, 'big-hist-back')[0].click();
  assert.equal(histSheet.hidden, true);
  assert.equal(env.timers.size, 0);

  // 画面を閉じた時
  await startRevert();
  ui.closed();
  assert.equal(histSheet.hidden, true);
  assert.equal(env.timers.size, 0);

  // 隠した時は止まり、開き直しで再開、破棄で止まる
  await startRevert();
  ui.show(false);
  assert.equal(env.timers.size, 0);
  ui.show(true);
  assert.equal(env.timers.size, 1);
  ui.destroy();
  assert.equal(env.timers.size, 0);
});
