// 大きい直しの画面(public/net/ai-big-ui.js)の、通信しない部品の試験。安全点検(2026-12-10)の 中-1・軽-3・軽-4 を直した事を確かめる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPublic, requestText, trialUrl, viewOf, ghWord, verLabel, mountBig, POLL_MS, REQ_STORE_NAME, showCard, whereName } from '../public/net/ai-big-ui.js';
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
  // 鍵の窓のにせ物(鍵はある・確かめの窓は押されたことにする。設計書_使いながら直すAI 20 章)
  const kagi = { opened: [], hasGh: () => true, open(action) { this.opened.push(action); return Promise.resolve({ ok: true }); } };
  return { doc: {}, make: mkEl, button, store, win, log, timers, tickAll, findAll, byAi, kagi };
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

// 頼みのカードを出し、頼むまで進める(本物の試し 2026-12-11 の見つけた事 3 つの試験に使う)
async function startBigRun(env, api) {
  const ui = mountBig({ ...env, repo: 'kobo-org/kobo-site', gh: api });
  ui.show(true); // 画面を開いた形(見張りの時計が動く)
  const box = ui.card({ title: '本文の字', idea: '本文の字を 18 に' }, 'look');
  await env.byAi(box, 'big-ask')[0].click();
  const bodySheet = ui.sheets.find((s) => s.getAttribute('data-ai') === 'big-body');
  await env.byAi(bodySheet, 'big-body-send')[0].click();
  const confirmSheet = ui.sheets.find((s) => s.getAttribute('data-ai') === 'big-confirm');
  const run = env.byAi(env.log, 'big-run').pop();
  return { ui, box, run, confirmSheet, one: (name) => env.byAi(run, name)[0] };
}
const SHA = 'a'.repeat(40);

test('UI-13 「やめる」の確かめは「全員に効きます」を出さない。入れる・戻すの確かめは出す(本物の試し 2026-12-11)', async () => {
  const env = makeFakeEnv();
  const api = { parseRepo: () => ({ owner: 'kobo-org', repo: 'kobo-site' }), createRequest: async () => ({ ok: true, issue: 50 }), readComments: async () => ({ ok: true, comments: [{ state: 'passed', pr: 51, sha: SHA }] }), readState: (c) => c[0] || null, askClose: async () => ({ ok: true }), askMerge: async () => ({ ok: true }) };
  const { confirmSheet, one } = await startBigRun(env, api);
  const sub = env.byAi(confirmSheet, 'big-confirm-sub')[0];
  one('big-stop').click();
  assert.equal(sub.textContent, NOTICES.bigStopWho);
  assert.doesNotMatch(sub.textContent, /全員に効きます/);
  env.byAi(confirmSheet, 'big-confirm-no')[0].click();
  one('big-trial').click();
  one('big-merge').click();
  assert.equal(sub.textContent, NOTICES.bigWho, '入れる時は全員に効く事を出す');
});

test('UI-14 やめる頼みを出したら、閉じたと分かる前でも新しい頼みを出せる・やめた頼みは開き直しで戻らない(本物の試し 2026-12-11)', async () => {
  const env = makeFakeEnv();
  let made = 60;
  const api = { parseRepo: () => ({ owner: 'kobo-org', repo: 'kobo-site' }), createRequest: async () => ({ ok: true, issue: made++ }), readComments: async () => ({ ok: true, comments: [{ state: 'working' }] }), readState: (c) => c[0] || null, askClose: async () => ({ ok: true }) };
  const { ui, confirmSheet, one } = await startBigRun(env, api);
  // やめる前は、新しいカードの「頼む」は前の頼みへ案内する
  const box2 = ui.card({ title: '別の頼み', idea: '別' }, 'look');
  await env.byAi(box2, 'big-ask')[0].click();
  assert.equal(env.findAll(box2, (e) => e.className === 'ai-card-state')[0].textContent, NOTICES.bigResume);
  one('big-stop').click();
  await env.byAi(confirmSheet, 'big-confirm-yes')[0].click();
  assert.equal(env.store.getItem(REQ_STORE_NAME), 'null', 'やめた頼みの番号を残さない');
  assert.equal(one('big-stop').hidden, true, 'やめたあとは、やめるを出さない');
  // やめたあとは、閉じたと分かる前でも新しい頼みを出せる
  const box3 = ui.card({ title: '新しい頼み', idea: '新' }, 'look');
  await env.byAi(box3, 'big-ask')[0].click();
  const bodySheet = ui.sheets.find((s) => s.getAttribute('data-ai') === 'big-body');
  assert.equal(bodySheet.hidden, false, '本文の確かめが出る');
  assert.notEqual(env.findAll(box3, (e) => e.className === 'ai-card-state')[0].textContent, NOTICES.bigResume);
});

test('UI-15 入れる頼みを出したら、見張りが同じ段を読んでも「全員に入れる」は押せないまま。言葉は 1 分ほどかかる事を言う(本物の試し 2026-12-11)', async () => {
  const env = makeFakeEnv();
  let merges = 0;
  let st = { state: 'passed', pr: 71, sha: SHA };
  const api = { parseRepo: () => ({ owner: 'kobo-org', repo: 'kobo-site' }), createRequest: async () => ({ ok: true, issue: 70 }), readComments: async () => ({ ok: true, comments: [st] }), readState: (c) => c[0] || null, askMerge: async () => { merges++; return { ok: true }; } };
  const { confirmSheet, one } = await startBigRun(env, api);
  one('big-trial').click();
  one('big-merge').click();
  await env.byAi(confirmSheet, 'big-confirm-yes')[0].click();
  assert.equal(merges, 1);
  assert.equal(one('big-merge').disabled, true);
  assert.equal(one('big-status').textContent, NOTICES.bigMergeAsked);
  assert.match(NOTICES.bigMergeAsked, /1 分ほど/);
  await env.tickAll();
  await env.tickAll();
  assert.equal(one('big-merge').disabled, true, '見張りの書き直しで押せる形に戻らない');
  await one('big-merge').click();
  assert.equal(merges, 1, '二度目の入れる頼みは出ない');
  // 入れられなかった(同じ版のまま failed → 確かめ直して passed)時は、もう一度押せる
  st = { state: 'failed', pr: 71, sha: SHA };
  await env.tickAll();
  st = { state: 'passed', pr: 71, sha: SHA };
  await env.tickAll();
  assert.equal(one('big-merge').disabled, false, '同じ版で passed に戻ったら、もう一度入れられる');
  // 入れる頼み → 言い直す → 見張りがすぐ新しい passed を読む → 開けば押せる(コード点検 2026-12-11 中)
  await env.byAi(confirmSheet, 'big-confirm-no')[0].click();
  one('big-trial').click();
  one('big-merge').click();
  await env.byAi(confirmSheet, 'big-confirm-yes')[0].click();
  assert.equal(merges, 2);
  assert.equal(one('big-merge').disabled, true);
  api.sayAgain = async () => ({ ok: true });
  one('big-again').click();
  one('big-again-input').value = '字をもう少し小さく';
  await one('big-again-send').click();
  st = { state: 'passed', pr: 71, sha: 'c'.repeat(40) };
  await env.tickAll();
  one('big-trial').click();
  assert.equal(one('big-merge').disabled, false, '言い直したあとの新しい版は入れられる');
  // 段が変わって(言い直しで新しい版)passed に戻ったら、開き直してから押せる
  st = { state: 'checking', pr: 72, sha: 'b'.repeat(40) };
  await env.tickAll();
  st = { state: 'passed', pr: 72, sha: 'b'.repeat(40) };
  await env.tickAll();
  one('big-trial').click();
  assert.equal(one('big-merge').disabled, false);
});

test('UI-16 試しができた(passed)時にやめたら、試し・入れる・言い直す・やめるを全部隠す・待つ間に替わった頼みに前の返事を書かない(コード点検 2026-12-11)', async () => {
  const env = makeFakeEnv();
  let made = 90;
  const pend = [];
  const api = { parseRepo: () => ({ owner: 'kobo-org', repo: 'kobo-site' }), createRequest: async () => ({ ok: true, issue: made++ }), readComments: async () => ({ ok: true, comments: [{ state: 'passed', pr: 95, sha: SHA }] }), readState: (c) => c[0] || null, askClose: async () => ({ ok: true }) };
  const { ui, confirmSheet, one } = await startBigRun(env, api);
  assert.equal(one('big-trial').hidden, false);
  one('big-stop').click();
  await env.byAi(confirmSheet, 'big-confirm-yes')[0].click();
  for (const n of ['big-trial', 'big-merge', 'big-again', 'big-stop']) assert.equal(one(n).hidden, true, n);
  // やめるに失敗した時は、何も隠さない(もう一度押せる)
  const env2 = makeFakeEnv();
  const r2 = await startBigRun(env2, { ...api, askClose: async () => ({ ok: false, kind: 'net' }) });
  r2.one('big-stop').click();
  await env2.byAi(r2.confirmSheet, 'big-confirm-yes')[0].click();
  assert.equal(r2.one('big-stop').hidden, false);
  assert.equal(r2.one('big-trial').hidden, false);
  // 待つ間に頼みが替わったら、前の頼みの返事は新しいカードに書かない
  const env3 = makeFakeEnv();
  let slow = null;
  const api3 = { ...api, readComments: ({ issue }) => issue === 90 && slow ? new Promise((res) => { pend.push(() => res({ ok: true, comments: [{ state: 'failed', note: '前の頼み' }] })); }) : Promise.resolve({ ok: true, comments: [{ state: 'working' }] }) };
  made = 90;
  const r3 = await startBigRun(env3, api3);
  slow = true;
  const p = env3.tickAll();
  const box = r3.ui.card({ title: '次', idea: '次' }, 'look');
  slow = false;
  await env3.byAi(box, 'big-ask')[0].click(); // 前の頼みは working のまま(やめていない)なので案内だけ
  r3.one('big-stop').click();
  await env3.byAi(r3.confirmSheet, 'big-confirm-yes')[0].click();
  await env3.byAi(box, 'big-ask')[0].click();
  await env3.byAi(r3.ui.sheets.find((s) => s.getAttribute('data-ai') === 'big-body'), 'big-body-send')[0].click();
  const newRun = env3.byAi(env3.log, 'big-run').pop();
  for (const f of pend) f();
  await p;
  assert.notEqual(env3.byAi(newRun, 'big-status')[0].textContent, '前の頼み');
  assert.equal(env3.byAi(newRun, 'big-note')[0].hidden, true, '前の頼みの failed の字を新しいカードに出さない');
});

test('UI-17 段「全部」: メモがある全部の要望に紫のカード(変える所は「工房の動き」)。段 1 は見た目・テンプレートだけ(設計書 19 章)', async () => {
  assert.equal(showCard('none', 'all'), true); assert.equal(showCard('none', 'stage1'), false); assert.equal(showCard('look', 'stage1'), true);
  assert.equal(whereName('none'), NAMES.bigWork); assert.equal(whereName('look'), NAMES.bigLook); assert.equal(whereName('template'), NAMES.bigTemplate);
  const api = { parseRepo: () => ({ owner: 'kobo-org', repo: 'kobo-site' }) };
  const memo = { title: '保存を速く', idea: '保存を速くしたい' };
  const envA = makeFakeEnv();
  const box = mountBig({ ...envA, repo: 'kobo-org/kobo-site', gh: api, stage: 'all' }).card(memo, 'none');
  assert.ok(box);
  assert.ok(envA.findAll(box, (e) => e.textContent === NAMES.bigWhere + ': ' + NAMES.bigWork).length === 1);
  const envB = makeFakeEnv();
  assert.equal(mountBig({ ...envB, repo: 'kobo-org/kobo-site', gh: api, stage: 'stage1' }).card(memo, 'none'), null);
  assert.equal(requestText(memo, 'none').body.split('\n').pop(), NAMES.bigWhere + ': ' + NAMES.bigWork);
});

test('UI-18 画面の段(gh-config の STAGE)と機械の段(機械/設定.json の「変えてよい所」)は同じ(批判 8)', async () => {
  const cfg = await import('../public/net/gh-config.mjs');
  const { loadConfig } = await import('../機械/共通.mjs');
  assert.ok(['all', 'stage1'].includes(cfg.STAGE));
  assert.equal(cfg.STAGE, loadConfig().stage);
});

test('UI-21 頼みを確かめてから送る(設計書 21 章): 本文に「つまり」と「ここまで」・作り手に回る所は [それでも頼む]・新しいカードが出たら前のカードは押せない', async () => {
  const memo = { title: '見出しを大きく', scene: '喫茶店のテンプレートの見出し', trouble: '小さい', idea: '大きく', intent: '見出しの字を今より大きくしたい' };
  const body = requestText(memo, 'look').body.split('\n');
  assert.equal(body[0], `${NOTICES.bigQIntent}: ${memo.intent}`, '1 行目が「つまり」');
  assert.equal(body.at(-1), `${NAMES.bigWhere}: ${NAMES.bigLook}`);
  assert.equal(requestText({ ...memo, unsure: true }, 'look').body.split('\n').at(-1), NOTICES.bigUnsureLine);
  assert.ok(!requestText({ ...memo, intent: '' }, 'look').body.includes(NOTICES.bigQIntent), 'つまりが空なら行を出さない');
  assert.ok(!requestText({ ...memo, intent: `鍵 ${GH_KEY}` }, 'look').body.includes(GH_KEY.slice(0, 15)), 'つまりの字も伏せる');
  // 大きさで分けない・作り手に回る所も段「全部」ならカード(21-12・Q21-4)
  assert.equal(whereName('maker'), NAMES.bigMaker);
  assert.equal(showCard('maker', 'all'), true); assert.equal(showCard('maker', 'stage1'), false);
  const api = { parseRepo: () => ({ owner: 'kobo-org', repo: 'kobo-site' }) };
  const env = makeFakeEnv();
  const ui = mountBig({ ...env, repo: 'kobo-org/kobo-site', gh: api, stage: 'all' });
  assert.equal(ui.stage, 'all');
  const a = ui.card({ ...memo, unsure: true }, 'maker');
  assert.equal(env.byAi(a, 'big-ask')[0].textContent, NAMES.bigAskAnyway);
  assert.equal(env.byAi(a, 'big-maker').length, 1);
  assert.equal(env.byAi(a, 'big-unsure').length, 1);
  assert.ok(env.findAll(a, (e) => e.textContent === `${NAMES.vIntent}: ${memo.intent}`).length === 1);
  const b = ui.card(memo, 'look');
  assert.equal(env.byAi(b, 'big-ask')[0].textContent, NAMES.bigAsk);
  assert.equal(a.dataset.state, 'old');
  assert.equal(env.byAi(a, 'big-ask')[0].disabled, true);
  assert.equal(env.byAi(a, 'big-state')[0].textContent, NOTICES.bigNewer);
  assert.equal(b.dataset.state, 'new');
  assert.equal(env.byAi(b, 'big-ask')[0].disabled, false);
  // 小さい頼み(字の大きさ 1 つ)も段 1 でカードが出る
  const env1 = makeFakeEnv();
  assert.ok(mountBig({ ...env1, repo: 'kobo-org/kobo-site', gh: api, stage: 'stage1' }).card({ title: '本文の字を 1 つ大きく', idea: '16 を 17 に' }, 'look'));
});

test('UI-22 本文の面を通らずに頼みは送らない。本文の面を開いたまま新しい下書きが来たら、面を閉じて送らない。カードを出さない下書きでも前のカードは止まる(コード点検 2026-12-13 の 5・11)', async () => {
  let n = 0;
  const api = { parseRepo: () => ({ owner: 'kobo-org', repo: 'kobo-site' }), createRequest: async () => { n++; return { ok: true, issue: 50 }; }, readComments: async () => ({ ok: true, comments: [] }), readState: () => null };
  const env = makeFakeEnv();
  const ui = mountBig({ ...env, repo: 'kobo-org/kobo-site', gh: api, stage: 'stage1' });
  const a = ui.card({ title: '見出し', idea: '大きく' }, 'look');
  await env.byAi(a, 'big-ask')[0].click();
  const bodySheet = ui.sheets.find((s) => s.getAttribute('data-ai') === 'big-body');
  assert.equal(bodySheet.hidden, false);
  assert.equal(n, 0, '[頼む] だけでは送らない');
  // 段 1 で、カードを出さない下書き(工房の動き)が来た: 前のカードは止まり、開いていた本文の面も閉じる
  assert.equal(ui.card({ title: '保存を速く', idea: '速く' }, 'none'), null);
  assert.equal(a.dataset.state, 'old');
  assert.equal(bodySheet.hidden, true);
  await env.byAi(bodySheet, 'big-body-send')[0].click();
  assert.equal(n, 0, '閉じた面の送るを押しても送らない');
  // 新しいカードは、本文の面の送るで 1 回だけ送る
  const b = ui.card({ title: '見出し', idea: 'もっと大きく' }, 'look');
  await env.byAi(b, 'big-ask')[0].click();
  await env.byAi(bodySheet, 'big-body-send')[0].click();
  assert.equal(n, 1);
});
