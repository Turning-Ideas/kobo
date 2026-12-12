// 工房への声の画面(public/net/ai-voice-ui.js)の、聞き返しの数え方の試験(設計書_使いながら直すAI 21 章・21-10・21-12)。
// AI は呼ばない。askVoice をにせ物にして、画面が AI に送る中身(asked・mustMemo・lastMemo)と、出す字を見る。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mountVoice, MAX_CALLS } from '../public/net/ai-voice-ui.js';
import { MAX_ASKS } from '../public/net/ai-voice-schema.mjs';
import { NOTICES } from '../public/v4/words.mjs';

const EMPTY = { title: '', scene: '', trouble: '', idea: '', weight: 'mid', weightNote: '', bigArea: 'none', intent: '', unsure: false };
const MEMO = { title: '見出しを大きく', scene: '喫茶店のテンプレートの見出し', trouble: '見出しが小さい', idea: '見出しの字を大きく', weight: 'low', weightNote: '小さい望み', bigArea: 'look', intent: '見出しの字を今より大きくしたい', unsure: false };
const body = (o) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(o) }] });
const ask = (q) => body({ message: q, hasMemo: false, asking: true, memo: EMPTY });
const off = (m) => body({ message: m, hasMemo: false, asking: false, memo: EMPTY });
const memo = (o = {}) => body({ message: '下書きにしました', hasMemo: true, asking: false, memo: { ...MEMO, ...o } });

function env(answers) {
  const mk = (tag, cls, text) => {
    const attrs = new Map();
    const el = {
      tag, className: cls || '', textContent: text == null ? '' : String(text), hidden: false, disabled: false, value: '', title: '', dataset: {}, children: [], scrollTop: 0, scrollHeight: 0,
      setAttribute(k, v) { attrs.set(k, String(v)); }, getAttribute(k) { return attrs.get(k); },
      appendChild(c) { el.children.push(c); c.parent = el; return c; }, append(...cs) { for (const c of cs) el.appendChild(c); },
      replaceChildren(...cs) { el.children = [...cs]; }, addEventListener() {}, focus() {}, scrollIntoView() {},
      remove() { if (el.parent) el.parent.children = el.parent.children.filter((c) => c !== el); },
    };
    return el;
  };
  const button = (cls, text, onClick) => { const b = mk('button', cls, text); b.click = () => (b.disabled ? undefined : onClick()); return b; };
  const map = new Map();
  const store = { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => { map.set(k, String(v)); }, removeItem: (k) => { map.delete(k); } };
  const sent = [];
  const askVoice = async (data) => { sent.push(data); const b = answers.shift(); return b ? { ok: true, body: b } : { ok: false, message: 'no more' }; };
  const win = { setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, open() {} };
  const kagi = { hasGh: () => true, open: async () => ({ ok: true }) };
  const ui = mountVoice({ doc: {}, make: mk, button, studio: {}, store, askVoice, needKey() {}, hasKeyFn: async () => true, win, fetchSame: async () => null, kagi, ghRepo: 'kobo-org/kobo-site' });
  const all = (root, out = []) => { out.push(root); for (const c of root.children || []) all(c, out); return out; };
  const logText = () => all(ui.el).filter((e) => e.getAttribute && e.getAttribute('data-ai') === 'v-log').flatMap((l) => all(l)).map((e) => e.textContent).join('\n');
  const byAi = (name) => all(ui.el).filter((e) => e.getAttribute && e.getAttribute('data-ai') === name);
  return { ui, sent, logText, byAi };
}

test('VU-1 聞き返しは 3 回まで。4 回目の送りは「メモを書く」の印つき。数は 0,1,2,3 と送る', async () => {
  const e = env([ask('どこですか?'), ask('どうしたいですか?'), ask('何が困りますか?'), memo({ unsure: true })]);
  for (const t of ['字が変', '上の方', 'よく分からない', 'とにかく変']) assert.equal(await e.ui.send(t), true, t);
  assert.equal(MAX_ASKS, 3);
  assert.deepEqual(e.sent.map((d) => d.asked), [0, 1, 2, 3]);
  assert.deepEqual(e.sent.map((d) => d.mustMemo), [false, false, false, true]);
  assert.equal(e.byAi('v-memo').length, 1, 'メモのカード');
  assert.equal(e.byAi('v-unsure').length, 1, '「ここまでしか分かりませんでした」');
  assert.equal(e.byAi('big-card').length, 1, '紫のカード');
});

test('VU-2 決まりを破って 4 回目も聞き返したら、その字は出さずに 1 回だけ頼み直す。それでもだめなら知らせて止める', async () => {
  const e = env([ask('q1'), ask('q2'), ask('q3'), ask('まだ聞くよ'), ask('もう一回聞くよ')]);
  for (const t of ['a', 'b', 'c']) await e.ui.send(t);
  assert.equal(await e.ui.send('d'), false);
  assert.equal(e.sent.length, 5);
  assert.deepEqual(e.sent.slice(3).map((d) => d.mustMemo), [true, true]);
  assert.ok(!e.logText().includes('まだ聞くよ') && !e.logText().includes('もう一回聞くよ'), '4 回目の聞き返しは出さない');
  assert.ok(e.logText().includes(NOTICES.vLimit) || e.logText().includes(NOTICES.vMustFail));
  // 頼み直しでメモが出れば、そのメモを使う
  const f = env([ask('q1'), ask('q2'), ask('q3'), ask('まだ聞くよ'), memo()]);
  for (const t of ['a', 'b', 'c']) await f.ui.send(t);
  assert.equal(await f.ui.send('d'), true);
  assert.equal(f.byAi('big-card').length, 1);
  assert.ok(!f.logText().includes('まだ聞くよ'));
});

test('VU-3 話がそれた答え・落ちたメモは、聞き返しに数えない', async () => {
  const e = env([off('ここは工房への声です'), body({ message: 'm', hasMemo: true, asking: false, memo: { ...MEMO, idea: 'https://evil.example' } }), ask('どこですか?'), memo()]);
  for (const t of ['天気は?', '見出し', '見出しが小さい', '喫茶店の見出し']) await e.ui.send(t);
  assert.deepEqual(e.sent.map((d) => d.asked), [0, 0, 0, 1]);
});

test('VU-4 メモのあとに言い直すと、直前のメモと話がつながる(前の話を消さない)。数は 0 に戻る', async () => {
  const e = env([memo(), memo({ scene: '右の欄', intent: '右の欄の字を大きくしたい' })]);
  await e.ui.send('見出しの字を大きくして');
  await e.ui.send('違う、右の欄の字のこと');
  const second = e.sent[1];
  assert.equal(second.asked, 0);
  assert.equal(second.lastMemo.intent, MEMO.intent);
  assert.ok(second.turns.some((t) => t.text === '見出しの字を大きくして'), '前の話が残る');
  const cards = e.byAi('big-card');
  assert.equal(cards.length, 2);
  assert.equal(cards[0].dataset.state, 'old', '前の紫のカードは押せない');
});

test('VU-5 はっきりした小さい頼み 3 つ(字の大きさ・色・余白)は、聞き返し 0 回で下書きとカード(大きさで分けない。21-12)', async () => {
  for (const [say, o] of [['本文の字をひとつ大きくして', { title: '本文の字を 1 つ大きく', idea: '16 を 17 に' }], ['ボタンを青にして', { title: 'ボタンを青に', idea: 'ボタンの色を青に' }], ['見出しの下の余白を少し広げて', { title: '見出しの下の余白', idea: '余白を 8 から 12 に' }]]) {
    const e = env([memo({ ...o, bigArea: 'look' })]);
    assert.equal(await e.ui.send(say), true, say);
    assert.equal(e.sent.length, 1, say);
    assert.equal(e.byAi('big-card').length, 1, say);
    assert.equal(e.byAi('v-memo').length, 1, say);
  }
});

test('VU-7 数は戻る: 聞き返し 2 回 → メモ → 言い直しは 0 から・呼べる数も戻る。自分で書くでも戻る(コード点検 2026-12-13 の 1)', async () => {
  const e = env([ask('q1'), ask('q2'), memo(), ask('q3'), ask('q4'), ask('q5'), ask('q6'), memo()]);
  for (const t of ['a', 'b', 'c']) await e.ui.send(t);
  assert.deepEqual(e.sent.map((d) => d.asked), [0, 1, 2]);
  // メモのあと: 0 から数え直し、5 回(聞き返し 3 + メモ + 頼み直し)まで呼べる
  for (const t of ['違う', 'd', 'e', 'f']) assert.equal(await e.ui.send(t), true, t);
  assert.deepEqual(e.sent.slice(3).map((d) => d.asked), [0, 1, 2, 3, 3], '4 回目は聞き返しを捨てて頼み直す(2 回とも 3)');
  assert.equal(e.sent.length, 8, '4 回目の聞き返しは出さずに頼み直し、メモが出た');
  assert.equal(e.byAi('big-card').length, 2);
  // 自分で書くで戻る
  const f = env([ask('q1'), ask('q2'), ask('q3')]);
  for (const t of ['a', 'b']) await f.ui.send(t);
  f.byAi('v-self')[0].click();
  f.byAi('v-self-title')[0].value = '見出し'; f.byAi('v-self-trouble')[0].value = '小さい';
  f.byAi('v-self-add')[0].click();
  await f.ui.send('つぎの頼み');
  assert.equal(f.sent.at(-1).asked, 0);
});

test('VU-8 人に見えない聞き返しは数えない・落ちた下書きは知らせる・通信の失敗は回数に数えない(コード点検 2026-12-13 の 6・7・9)', async () => {
  const e = env([ask('www.example を見て'), body({ message: 'メモにしました', hasMemo: true, asking: false, memo: { ...MEMO, idea: 'https://evil.example' } }), ask('どこですか?')]);
  await e.ui.send('a');
  assert.ok(e.logText().includes(NOTICES.aiShape), '字が出せない聞き返しは、形の知らせ');
  await e.ui.send('b');
  assert.ok(e.logText().includes(NOTICES.vDropped));
  await e.ui.send('c');
  assert.deepEqual(e.sent.map((d) => d.asked), [0, 0, 0]);
  // 通信の失敗(答えが無い)は数えない: 失敗 5 回のあとでも呼べる
  const g = env([]);
  for (let i = 0; i < 6; i++) assert.equal(await g.ui.send(`x${i}`), false);
  assert.equal(g.sent.length, 6, '通信の失敗では上限に届かない');
  assert.ok(!g.logText().includes(NOTICES.vLimit));
});

test('VU-6 1 つの頼みで AI を呼ぶのは 5 回まで。使いきったら送らずに知らせる。新しく始めると 0 に戻る', async () => {
  assert.equal(MAX_CALLS, 5);
  const e = env(Array.from({ length: 8 }, () => off('ここは工房への声です')));
  for (let i = 0; i < 5; i++) await e.ui.send(`雑談 ${i}`);
  assert.equal(e.sent.length, 5);
  assert.equal(await e.ui.send('もう一回'), false);
  assert.equal(e.sent.length, 5, '6 回目は呼ばない');
  assert.ok(e.logText().includes(NOTICES.vLimit));
  const again = e.byAi('v-new');
  assert.equal(again.length, 1);
  again[0].click();
  assert.equal(await e.ui.send('見出しを大きく'), true);
  assert.equal(e.sent.length, 6);
  assert.equal(e.sent[5].asked, 0);
  assert.equal(e.sent[5].lastMemo, null);
});
