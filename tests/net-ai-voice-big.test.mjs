// 工房への声の AI の答えに足した「大きい直しにできるか(bigArea)」の試験(設計書_使いながら直すAI 14 章・U6')
import test from 'node:test';
import assert from 'node:assert/strict';
import { readVoiceAnswer, VOICE_SCHEMA, BIG_AREAS } from '../public/net/ai-voice-schema.mjs';
import { VOICE_SYSTEM_TEXT } from '../public/net/ai-voice-prompt.mjs';
import { maskText } from '../public/net/ai-page-data.mjs';

const memo = (o = {}) => ({ title: 'ボタンの角', scene: '上の帯', trouble: 'ボタンが固く見える', idea: 'ボタンの角を丸くする', weight: 'low', weightNote: '小さな望み', ...o });
const api = (obj) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(obj) }] });
const EMPTY = { title: '', scene: '', trouble: '', idea: '', weight: 'mid', weightNote: '' };

test('VB-1 bigArea は 4 つだけ(maker は設計書_使いながら直すAI 21 章で足した)・決まった形に入る・指示文に書いてある', () => {
  assert.deepEqual([...BIG_AREAS], ['look', 'template', 'none', 'maker']);
  assert.ok(VOICE_SCHEMA.properties.memo.required.includes('bigArea'));
  assert.deepEqual(VOICE_SCHEMA.properties.memo.properties.bigArea.enum, ['look', 'template', 'none', 'maker']);
  assert.match(VOICE_SYSTEM_TEXT, /"bigArea"/);
  assert.match(VOICE_SYSTEM_TEXT, /If you are not sure, use "none"/);
  assert.doesNotMatch(VOICE_SYSTEM_TEXT, /[^\x00-\x7f]/);
});

test('VB-2 読み: 値を返す・メモ(保存する物)には入れない・前の形は none', () => {
  for (const b of ['look', 'template', 'none']) {
    const r = readVoiceAnswer(api({ message: 'm', hasMemo: true, memo: memo({ bigArea: b }) }), maskText);
    assert.equal(r.bigArea, b);
    assert.equal('bigArea' in r.memo, false);
  }
  assert.equal(readVoiceAnswer(api({ message: 'm', hasMemo: true, memo: memo() }), maskText).bigArea, 'none');
});

test('VB-3 外すと落ちる: 3 つの外は形の誤り・メモを落とした時とメモが無い時は none', () => {
  assert.equal(readVoiceAnswer(api({ message: 'm', hasMemo: true, memo: memo({ bigArea: 'code' }) }), maskText).reason, 'shape');
  assert.equal(readVoiceAnswer(api({ message: 'm', hasMemo: true, memo: memo({ bigArea: 1 }) }), maskText).reason, 'shape');
  assert.equal(readVoiceAnswer(api({ message: 'm', hasMemo: true, memo: memo({ bigArea: 'look', idea: 'https://x' }) }), maskText).bigArea, 'none');
  assert.equal(readVoiceAnswer(api({ message: 'q', hasMemo: false, memo: { ...EMPTY, bigArea: 'look' } }), maskText).bigArea, 'none');
});
