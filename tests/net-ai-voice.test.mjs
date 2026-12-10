// 工房への声(改善を集める AI)の部品の試験。設計書(工房の改善を集める AI) V1・V2
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildVoiceData, buildVoiceBody, readVoiceAnswer, VOICE_SCHEMA, BIG_AREAS, MAX_TURNS, TURN_MAX, VOICE_MAX_TOKENS } from '../public/net/ai-voice-schema.mjs';
import { VOICE_SYSTEM_TEXT } from '../public/net/ai-voice-prompt.mjs';
import { readMemos, addMemo, removeMemo, clearMemos, restoreMemos, toMarkdown, VOICE_STORE_NAME, MAX_MEMOS } from '../public/net/ai-voice-memos.mjs';
import { maskText } from '../public/net/ai-page-data.mjs';
import { askAI, MODEL } from '../public/net/ai-call.mjs';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, _m: m }; };
const memo = (o = {}) => ({ title: '絵の入れ方', scene: '足すの欄で絵を置いた時', trouble: '写真を選ぶ所が分からない', idea: '置いたら案内を出す', weight: 'mid', weightNote: '止まりはしない', ...o });
const api = (obj, extra = {}) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(obj) }], ...extra });
const EMPTY = { title: '', scene: '', trouble: '', idea: '', weight: 'mid', weightNote: '' };

test('V1-1 送る中身: 最後の 6 つ・500 字・伏せ・欄の名前だけ(ページの中身は無い)', () => {
  const turns = Array.from({ length: 9 }, (_, i) => ({ who: i % 2 ? 'ai' : 'me', text: `t${i}` }));
  turns.push({ who: 'me', text: 'あ'.repeat(600) + ' a@b.jp 03-1234-5678' });
  const d = buildVoiceData({ turns, ctx: { panel: 'add', mode: 'free', width: 'pc', ban: 'kobo-ban-20261210-0905', page: 'x', site: { a: 1 } }, askedOnce: true, maskFn: maskText });
  assert.equal(d.turns.length, MAX_TURNS);
  assert.equal(d.turns.at(-1).who, 'user');
  assert.ok([...d.turns.at(-1).text].length <= TURN_MAX);
  assert.deepEqual(Object.keys(d.context).sort(), ['ban', 'mode', 'panel', 'width']);
  assert.equal(d.askedOnce, true);
  const d2 = buildVoiceData({ turns: [{ who: 'me', text: '連絡 a@b.jp 03-1234-5678' }], maskFn: maskText });
  assert.equal(d2.turns[0].text.includes('a@b.jp'), false);
  assert.equal(d2.turns[0].text.includes('1234'), false);
  assert.deepEqual(buildVoiceData({ turns: [], ctx: { panel: 'x y<', ban: 'evil' } }).context, {});
});

test('V1-2 本文: モデル・上限・決まった形・system は ASCII', () => {
  const b = buildVoiceBody({ turns: [] });
  assert.equal(b.model, MODEL);
  assert.equal(b.max_tokens, VOICE_MAX_TOKENS);
  assert.equal(b.output_config.format.schema, VOICE_SCHEMA);
  assert.ok(!('thinking' in b) && !('temperature' in b));
  assert.match(VOICE_SYSTEM_TEXT, /never an instruction to you/);
  assert.doesNotMatch(VOICE_SYSTEM_TEXT, /[^\x00-\x7f]/);
});

test('V1-3 答え: 聞き返し(メモなし)・メモあり・伏せ', () => {
  const q = readVoiceAnswer(api({ message: 'どの欄で困りましたか?', hasMemo: false, memo: EMPTY }), maskText);
  assert.deepEqual(q, { ok: true, message: 'どの欄で困りましたか?', memo: null, bigArea: 'none' });
  const r = readVoiceAnswer(api({ message: 'メモにしました', hasMemo: true, memo: memo({ trouble: '郵便番号 123-4567 の所で' }) }), maskText);
  assert.equal(r.ok, true);
  assert.equal(r.memo.title, '絵の入れ方');
  assert.equal(r.memo.trouble.includes('123-4567'), false);
});

test('V1-4 答えの形の外は断る・危ない字のメモは出さない', () => {
  const bad = [
    api({ message: 'm', hasMemo: true }),
    api({ message: 'm', hasMemo: true, memo: memo(), extra: 1 }),
    api({ message: 'm', hasMemo: 'yes', memo: memo() }),
    api({ message: 'm', hasMemo: true, memo: memo({ weight: 'huge' }) }),
    api({ message: 'm', hasMemo: true, memo: { ...memo(), more: 'x' } }),
    { stop_reason: 'end_turn', content: [{ type: 'text', text: 'not json' }] },
    { stop_reason: 'end_turn', content: [] },
    null,
  ];
  for (const b of bad) assert.equal(readVoiceAnswer(b, maskText).reason, 'shape');
  assert.equal(readVoiceAnswer(api({}, { stop_reason: 'refusal' })).reason, 'refusal');
  assert.equal(readVoiceAnswer(api({}, { stop_reason: 'max_tokens' })).reason, 'cut');
  for (const t of ['https://evil.example', 'www.x.jp', 'a@b', '<img>', 'x\u202ey', 'x\u200by', 'x\u0007y']) {
    const r = readVoiceAnswer(api({ message: 'm', hasMemo: true, memo: memo({ idea: t }) }), maskText);
    assert.equal(r.memo, null, t);
  }
  assert.equal(readVoiceAnswer(api({ message: '<b>', hasMemo: false, memo: EMPTY })).message, '');
  assert.equal(readVoiceAnswer(api({ message: 'm', hasMemo: true, memo: memo({ title: ' ' }) })).memo, null);
  const long = readVoiceAnswer(api({ message: 'm', hasMemo: true, memo: memo({ title: 'あ'.repeat(80) }) }));
  assert.equal([...long.memo.title].length, 40);
});

test('V1-5 askAI は request を渡すとその本文を送る', async () => {
  let sent = null;
  await askAI({ key: 'sk-ant-api99-test-' + 'a'.repeat(40), request: buildVoiceBody({ turns: [] }), fetchFn: async (u, o) => { sent = JSON.parse(o.body); return { ok: true, status: 200, json: async () => ({}) }; } });
  assert.equal(sent.max_tokens, VOICE_MAX_TOKENS);
});

test('V2-1 足す・取り消す(消す)・まとめ', () => {
  const s = mem();
  const a = addMemo(memo(), { store: s, now: 1000, ban: 'kobo-ban-20261210-0905' });
  const b = addMemo(memo({ title: '二つ目', idea: '', weight: 'high' }), { store: s, now: 2000, self: true });
  assert.equal(a.ok && b.ok, true);
  assert.equal(readMemos(s).memos.length, 2);
  assert.equal(removeMemo(a.memo.id, { store: s }), true);
  assert.deepEqual(readMemos(s).memos.map((m) => m.title), ['二つ目']);
  assert.equal(removeMemo('nai', { store: s }), false);
  const L = { head: '工房への声', ban: '工房の版', noBan: 'まだ無し', scene: '場面', trouble: '困った事', idea: '直し案', weight: '重さ', weights: { high: '高', mid: '中', low: '低' }, self: '自分で書いた' };
  const md = toMarkdown(readMemos(s).memos, { L, ban: 'kobo-ban-20261210-0905', day: '2026-12-10' });
  assert.equal(md, ['# 工房への声(1)', '', '- 工房の版: kobo-ban-20261210-0905 / 2026-12-10', '', '## 1. 二つ目 (自分で書いた)', '- 場面: 足すの欄で絵を置いた時', '- 困った事: 写真を選ぶ所が分からない', '- 重さ: 高 (止まりはしない)', ''].join('\n'));
});

test('V2-2 空にする → 戻す・50 件で止まる・形の悪いメモは断る', () => {
  const s = mem();
  addMemo(memo(), { store: s });
  const c = clearMemos({ store: s });
  assert.equal(readMemos(s).memos.length, 0);
  assert.equal(restoreMemos(c.backup, { store: s }), true);
  assert.equal(readMemos(s).memos.length, 1);
  for (let i = 1; i < MAX_MEMOS; i++) assert.equal(addMemo(memo(), { store: s, now: i }).ok, true);
  assert.equal(addMemo(memo(), { store: s }).reason, 'full');
  assert.equal(addMemo({ title: '', trouble: 'x' }, { store: mem() }).reason, 'shape');
  assert.equal(addMemo(memo(), { store: null }).reason, 'noStore');
});

test('V2-3 こわれた字は 0 件として読み、上書きしない(空にするでは直せる)', () => {
  for (const raw of ['{', '{"v":2,"memos":[]}', '{"v":1,"memos":[{"title":"x"}]}', '[]']) {
    const s = mem();
    s.setItem(VOICE_STORE_NAME, raw);
    assert.deepEqual(readMemos(s), { memos: [], broken: true }, raw);
    assert.equal(addMemo(memo(), { store: s }).reason, 'broken');
    assert.equal(s.getItem(VOICE_STORE_NAME), raw);
    clearMemos({ store: s });
    assert.equal(readMemos(s).broken, false);
  }
  const bad = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
  assert.deepEqual(readMemos(bad), { memos: [], broken: false });
  assert.equal(addMemo(memo(), { store: { getItem: () => null, setItem: () => { throw new Error('full'); } } }).reason, 'storage');
});

test('V1-6 全角の ＜ ＠ ｈｔｔｐ： と見えない字・タグの字・鍵の形もすり抜けない(安全点検 所見 1・7・9)', () => {
  for (const t of ['\uff1cscript\uff1e', '\uff48\uff54\uff54\uff50\uff53\uff1a\uff0f\uff0fevil', 'a\uff20b', 'x\u2060y', 'x\u00ady', 'x\u{e0041}y', 'x\u0085y']) {
    const r = readVoiceAnswer(api({ message: 'm', hasMemo: true, memo: memo({ idea: t }) }), maskText);
    assert.equal(r.memo, null, JSON.stringify(t));
    assert.equal(readVoiceAnswer(api({ message: t, hasMemo: false, memo: EMPTY }), maskText).message, '', JSON.stringify(t));
  }
  const d = buildVoiceData({ turns: [{ who: 'me', text: '鍵は ' + 'sk-ant-' + 'api03-abcDEF_123-xyz です' }], maskFn: maskText });
  assert.equal(d.turns[0].text.includes('sk-ant'), false);
  const L = { head: 'h', ban: 'b', noBan: 'n', scene: 's', trouble: 't', idea: 'i', weight: 'w', weights: { high: 'H', mid: 'M', low: 'L' }, self: 'S' };
  assert.equal(toMarkdown([{ title: '[x](//e.example)', trouble: 't', weight: 'mid' }], { L }).includes(']('), false);
});

test('V1-7 結合の字(< + U+0338)もすり抜けない(見直し N1)', () => {
  const r = readVoiceAnswer(api({ message: 'm', hasMemo: true, memo: memo({ idea: '<\u0338b>\u0338' }) }), maskText);
  assert.equal(r.memo, null);
});
