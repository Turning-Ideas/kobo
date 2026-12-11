// 工房への声の AI の「bigArea の look」の説明の試験(設計書_使いながら直すAI 17-5。決定事項 2026-12-11 / 4・5)
// look は 2 つ: 工房の画面の見た目 と、全部のサイトの、大きさや色を自分で決めていない文字・見出し・ボタンの初めの見た目(public/shared/hajime.mjs。今ある物も変わる)。
// 人が自分のページに置いた物の中身は none のまま。本物の AI は呼ばない(決まりの文の字だけを見る)。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VOICE_SYSTEM_TEXT } from '../public/net/ai-voice-prompt.mjs';
import { HAJIME_KEYS } from '../見張り.mjs';

const line = (head) => VOICE_SYSTEM_TEXT.split('\n').find((l) => l.startsWith(head)) || '';
const RULE = line('- "bigArea": ');
const EXAMPLES = new Map([...line('- "bigArea" examples: ').matchAll(/"([^"]+)" -> "(look|template|none)"/g)].map((m) => [m[1], m[2]]));

test('VL-1 決まりの文は英語・ASCII だけのまま', () => {
  assert.ok(/^[\x20-\x7e\n]*$/.test(VOICE_SYSTEM_TEXT));
  assert.ok(RULE && EXAMPLES.size >= 7);
});

test('VL-2 look の説明に「工房の画面の見た目」と「初めの見た目(今あるサイトの物も変わる)」の 2 つがある', () => {
  assert.match(RULE, /\(1\) how the editor screens themselves look/);
  assert.match(RULE, /\(2\) the starting look that every site gets for text, headings and buttons/);
  assert.match(RULE, /also changes such items already on existing sites/);
  assert.ok(!RULE.includes('newly added'));
  assert.match(RULE, /the person has not set themselves/);
});

test('VL-3 初めの見た目の説明は、hajime.mjs の 11 項目を全部言っている', () => {
  // 項目(日本語) -> 決まりの文の言葉(英語)
  const words = {
    本文の字の大きさ: 'starting text size', 本文の行の高さ: 'line height', 字の色: 'text color', 地の色: 'page background color',
    見出し1の大きさ: 'heading sizes', 見出し2の大きさ: 'heading sizes', 見出し3の大きさ: 'heading sizes',
    ボタンの字の大きさ: 'button text size', ボタンの色: 'button color', ボタンの字の色: 'button text color', ボタンの丸み: 'button rounded corners',
  };
  assert.deepEqual(Object.keys(words), [...HAJIME_KEYS]);
  for (const [k, w] of Object.entries(words)) assert.ok(RULE.includes(w), `${k}: ${w}`);
});

test('VL-4 人の自分のページの中身・動き・新しい機能は none のまま', () => {
  const none = RULE.slice(RULE.indexOf('"none" for everything else'));
  assert.ok(none.length > 0);
  for (const w of ["the person's own page content", 'new buttons or features', 'behavior', 'saving']) assert.ok(none.includes(w), w);
  assert.match(RULE, /If you are not sure, use "none"/);
});

test('VL-5 分け方の例: 画面と初めの見た目は look・テンプレートは template・自分のページと機能は none', () => {
  const want = [
    ['the right panel text is too small', 'look'],
    ['text I add is too small at first', 'look'],
    ['new buttons should be blue from the start', 'look'],
    ['change the words in the cafe template', 'template'],
    ['change the title text on my page', 'none'],
    ['add a button that sends an email', 'none'],
    ['saving is slow', 'none'],
    ['the heading I already placed is too small', 'none'],
  ];
  for (const [ask, area] of want) assert.equal(EXAMPLES.get(ask), area, ask);
  assert.deepEqual(new Set(EXAMPLES.values()), new Set(['look', 'template', 'none']));
});
