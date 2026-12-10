// ai-voice-schema.mjs : 工房への声(改善を集める AI)の、送る本文と答えの確かめ(設計書 改善を集めるAI 3 章・単位 V1)
// 送るのは: 話した字(最後の 6 つ・1 つ 500 字まで・伏せてから)と、開いている欄の名前・自由/並び・幅・工房の版だけ。作っているページの中身は送らない。
// 答えの形: { message, hasMemo, memo:{ title, scene, trouble, idea, weight, weightNote, bigArea } }(全部いる。hasMemo が false なら memo は空の字)
// bigArea(大きい直しにできるか。設計書_使いながら直すAI 14 章): look / template / none。前の形(bigArea 無し)は none と読む。メモ(保存する物)には入れない
// 確かめの順: stop_reason → text の所だけ JSON.parse → 鍵がちょうど → 字の長さ → URL・@・< >・見えない字の入った字は出さない → 伏せ
import { MODEL, EFFORT } from './ai-call.mjs';
import { VOICE_SYSTEM_TEXT } from './ai-voice-prompt.mjs';

export const VOICE_MAX_TOKENS = 1500;
export const MAX_TURNS = 6;
export const TURN_MAX = 500;
export const WEIGHTS = Object.freeze(['high', 'mid', 'low']);
export const BIG_AREAS = Object.freeze(['look', 'template', 'none']);
export const VOICE_LEN = Object.freeze({ message: 300, title: 40, scene: 120, trouble: 200, idea: 200, weightNote: 60 });
const MEMO_KEYS = ['title', 'scene', 'trouble', 'idea', 'weight', 'weightNote'];

export const VOICE_SCHEMA = Object.freeze({
  type: 'object',
  properties: {
    message: { type: 'string' },
    hasMemo: { type: 'boolean' },
    memo: {
      type: 'object',
      properties: {
        title: { type: 'string' }, scene: { type: 'string' }, trouble: { type: 'string' }, idea: { type: 'string' },
        weight: { type: 'string', enum: [...WEIGHTS] }, weightNote: { type: 'string' },
        bigArea: { type: 'string', enum: [...BIG_AREAS] },
      },
      required: [...MEMO_KEYS, 'bigArea'],
      additionalProperties: false,
    },
  },
  required: ['message', 'hasMemo', 'memo'],
  additionalProperties: false,
});

const BAD = /https?:|www\.|@|<|>|javascript:/i;
const HIDDEN = /[\u0300-\u036f\u20d0-\u20ff\u00ad\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u{e0000}-\u{e007f}]/u;
const CTRL = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/;
const cut = (s, n) => { const a = [...s]; return a.length > n ? a.slice(0, n).join('') : s; };
// 全角の ＜ ＠ ｈｔｔｐ： も見る(NFKC でそろえてから。伏せの maskText も NFKC をかけるので、伏せた後の字にもかける)
export const plainOk = (s) => { if (typeof s !== 'string') return false; return [s, s.normalize('NFKC')].every((n) => !BAD.test(n) && !HIDDEN.test(n) && !CTRL.test(n)); };
const SAFE_NAME = /^[A-Za-z0-9_-]{1,30}$/;

// 送る中身。turns=[{who:'me'|'ai', text}]・ctx={ panel, mode, width, ban }・askedOnce=もう聞き返したか
export function buildVoiceData({ turns = [], ctx = {}, askedOnce = false, maskFn }) {
  const mask = typeof maskFn === 'function' ? maskFn : (s) => ({ text: s });
  const last = turns.filter((t) => t && typeof t.text === 'string' && t.text.trim()).slice(-MAX_TURNS);
  const context = {};
  for (const k of ['panel', 'mode', 'width']) if (typeof ctx[k] === 'string' && SAFE_NAME.test(ctx[k])) context[k] = ctx[k];
  if (typeof ctx.ban === 'string' && /^kobo-ban-[0-9-]{1,20}$/.test(ctx.ban)) context.ban = ctx.ban;
  return {
    context,
    askedOnce: !!askedOnce,
    turns: last.map((t) => ({ who: t.who === 'ai' ? 'ai' : 'user', text: cut(mask(t.text).text, TURN_MAX) })),
  };
}

export function buildVoiceBody(voiceData) {
  return {
    model: MODEL,
    max_tokens: VOICE_MAX_TOKENS,
    system: [{ type: 'text', text: VOICE_SYSTEM_TEXT, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: JSON.stringify(voiceData) }],
    output_config: { effort: EFFORT, format: { type: 'json_schema', schema: VOICE_SCHEMA } },
  };
}

// 戻り { ok:true, message, memo|null, bigArea } か { ok:false, reason:'refusal'|'cut'|'shape' }(bigArea はメモがある時だけ look/template になりうる)
export function readVoiceAnswer(apiBody, maskFn) {
  if (!apiBody || typeof apiBody !== 'object') return { ok: false, reason: 'shape' };
  if (apiBody.stop_reason === 'refusal') return { ok: false, reason: 'refusal' };
  if (apiBody.stop_reason === 'max_tokens') return { ok: false, reason: 'cut' };
  const block = Array.isArray(apiBody.content) ? apiBody.content.find((b) => b && b.type === 'text' && typeof b.text === 'string') : null;
  if (!block) return { ok: false, reason: 'shape' };
  let a;
  try { a = JSON.parse(block.text); } catch { return { ok: false, reason: 'shape' }; }
  if (!a || typeof a !== 'object' || Object.keys(a).sort().join(',') !== 'hasMemo,memo,message') return { ok: false, reason: 'shape' };
  if (typeof a.message !== 'string' || typeof a.hasMemo !== 'boolean' || !a.memo || typeof a.memo !== 'object') return { ok: false, reason: 'shape' };
  const mask = typeof maskFn === 'function' ? maskFn : (s) => ({ text: s });
  const tidy = (s, n) => cut(mask(s.trim()).text, n);
  const message = plainOk(a.message) && plainOk(tidy(a.message, VOICE_LEN.message)) ? tidy(a.message, VOICE_LEN.message) : '';
  if (!a.hasMemo) return { ok: true, message, memo: null, bigArea: 'none' };
  const { bigArea: rawBig, ...m } = a.memo;
  if (Object.keys(m).sort().join(',') !== [...MEMO_KEYS].sort().join(',')) return { ok: false, reason: 'shape' };
  if (rawBig !== undefined && !BIG_AREAS.includes(rawBig)) return { ok: false, reason: 'shape' };
  const bigArea = rawBig === undefined ? 'none' : rawBig;
  if (!MEMO_KEYS.every((k) => typeof m[k] === 'string') || !WEIGHTS.includes(m.weight)) return { ok: false, reason: 'shape' };
  for (const k of ['title', 'scene', 'trouble', 'idea', 'weightNote']) if (!plainOk(m[k])) return { ok: true, message, memo: null, dropped: true, bigArea: 'none' };
  if (!m.title.trim() || !m.trouble.trim()) return { ok: true, message, memo: null, dropped: true, bigArea: 'none' };
  const memo = {};
  for (const k of ['title', 'scene', 'trouble', 'idea', 'weightNote']) memo[k] = tidy(m[k], VOICE_LEN[k]);
  if (!Object.values(memo).every(plainOk)) return { ok: true, message, memo: null, dropped: true, bigArea: 'none' };
  memo.weight = m.weight;
  return { ok: true, message, memo, bigArea };
}
