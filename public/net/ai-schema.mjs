// ai-schema.mjs : AI の答えの形(JSON スキーマ)と、工房の確かめ(AI チャット欄 設計書 3-2・第 2 稿の直し 6・10・13・19。単位 A4)
// DOM に触れない。答えの字は、字としてだけ扱う(画面では textContent)。
// スキーマは型・enum・required・additionalProperties だけ(構造化出力は字数・数の範囲を書けない)。範囲はここで見る。
// 確かめの順: stop_reason → text の所だけを JSON.parse → 一番上の鍵 → 案ごとの鍵 → op・target・value の範囲 → 同じ案を 1 枚に。
// 1 つでも違う案は、その案だけ捨てる(dropped に数える)。

export const MAX_FIXES = 8;
export const OPS = Object.freeze(['fontSize', 'fontWeight', 'lineHeight', 'textColor', 'bgColor', 'headingLevel', 'move', 'replaceText', 'setAlt']);
export const RANGES = Object.freeze({
  fontSize: [14, 72],
  fontWeight: [300, 400, 500, 700],
  lineHeight: [100, 240],
  headings: ['h1', 'h2', 'h3', 'p'],
  replaceText: 300,
  setAlt: 100,
  message: 400,
  what: 40,
  why: 80,
});
// op ごとに当ててよい物の種類
export const OP_KINDS = Object.freeze({
  fontSize: ['text', 'button', 'qa'],
  fontWeight: ['text', 'button', 'qa'],
  lineHeight: ['text', 'button', 'qa'],
  textColor: ['text', 'button', 'qa'],
  bgColor: ['box', 'button'],
  headingLevel: ['text'],
  move: ['box', 'text', 'image', 'button', 'qa', 'kit'],
  replaceText: ['text', 'button'],
  setAlt: ['image'],
});

export const SCHEMA = Object.freeze({
  type: 'object',
  properties: {
    message: { type: 'string' },
    fixes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          op: { type: 'string', enum: [...OPS] },
          target: { type: 'string' },
          value: { type: 'string' },
          what: { type: 'string' },
          why: { type: 'string' },
        },
        required: ['op', 'target', 'value', 'what', 'why'],
        additionalProperties: false,
      },
    },
  },
  required: ['message', 'fixes'],
  additionalProperties: false,
});

const HEX = /^#[0-9a-fA-F]{6}$/;
const INT = /^\d{1,4}$/;
const MOVE = /^([A-Za-z0-9_-]{1,40}):(\d{1,3})$/;
// 差しかえ・絵の説明の字に入れてはいけない物(住所・メール・電話の形は ai-page-data の maskText でも見る)
const BAD_TEXT = /https?:|www\.|@|<|>|javascript:/i;
// 見た目と中身が違って見える字(向きを変える字・幅の無い字)
const HIDDEN = /[\u0300-\u036f\u20d0-\u20ff\u00ad\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u{e0000}-\u{e007f}]/u;
// AI の説明の字(message・what・why)に出してはいけない物(行き先・鍵を入れさせる誘い)
// 全角の ＜ ＠ ｈｔｔｐ： も見る(NFKC でそろえてから。安全点検 2026-12-10 工房への声 所見 1)
// 元の字とそろえた字の両方を見る(< + U+0338 は NFKC で ≮ になるため。見直し N1)。制御の字も見る(N3)
const oneOk = (x) => !BAD_TEXT.test(x) && !HIDDEN.test(x) && !/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/.test(x);
const plainOk = (s) => oneOk(s) && oneOk(s.normalize('NFKC'));

const len = (s) => [...s].length;
function cut(s, max) {
  const a = [...s];
  return a.length > max ? a.slice(0, max).join('') : s;
}

// 字の差しかえの字が使えるか。maskFn は ai-page-data の maskText(住所・電話などが入っていれば masked)
export function safeText(s, max, maskFn) {
  if (typeof s !== 'string') return false;
  const t = s.trim();
  const n = t.normalize('NFKC');
  if (!t || len(t) > max) return false;
  for (const x of [t, n]) if (BAD_TEXT.test(x) || HIDDEN.test(x) || /[\u0000-\u001f\u007f-\u009f]/.test(x.replace(/\n/g, ''))) return false;
  if (typeof maskFn === 'function' && maskFn(t).masked) return false;
  return true;
}

// 案 1 つの範囲を見る(サイトの値までは見ない。move の親・色の差・checkSite は ai-apply)
export function checkFixShape(fix, itemsById, maskedSet, maskFn) {
  const it = itemsById.get(fix.target);
  if (!it) return false;
  if (!OP_KINDS[fix.op] || !OP_KINDS[fix.op].includes(it.kind)) return false;
  const v = fix.value;
  switch (fix.op) {
    case 'fontSize': {
      if (!INT.test(v)) return false;
      const n = Number(v);
      return n >= RANGES.fontSize[0] && n <= RANGES.fontSize[1];
    }
    case 'fontWeight':
      return INT.test(v) && RANGES.fontWeight.includes(Number(v));
    case 'lineHeight': {
      if (!INT.test(v)) return false;
      const n = Number(v);
      return n >= RANGES.lineHeight[0] && n <= RANGES.lineHeight[1];
    }
    case 'textColor':
    case 'bgColor':
      return HEX.test(v);
    case 'headingLevel':
      return RANGES.headings.includes(v);
    case 'move': {
      const m = MOVE.exec(v);
      if (!m || it.depth <= 1) return false;
      const parent = itemsById.get(m[1]);
      return !!parent && parent.kind === 'box' && m[1] !== fix.target;
    }
    case 'replaceText':
      return !maskedSet.has(fix.target) && safeText(v, RANGES.replaceText, maskFn);
    case 'setAlt':
      return !maskedSet.has(fix.target) && safeText(v, RANGES.setAlt, maskFn);
    default:
      return false;
  }
}

// apiBody: Anthropic の答え(JSON)。pageData: buildPageData の data。
// 戻り { ok:true, message, fixes, dropped } か { ok:false, reason:'refusal'|'cut'|'shape' }
export function readAnswer(apiBody, pageData, maskFn) {
  if (!apiBody || typeof apiBody !== 'object') return { ok: false, reason: 'shape' };
  if (apiBody.stop_reason === 'refusal') return { ok: false, reason: 'refusal' };
  if (apiBody.stop_reason === 'max_tokens') return { ok: false, reason: 'cut' };
  const blocks = Array.isArray(apiBody.content) ? apiBody.content : [];
  const text = blocks.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('');
  let ans;
  try { ans = JSON.parse(text); } catch { return { ok: false, reason: 'shape' }; }
  if (!ans || typeof ans !== 'object' || Array.isArray(ans)) return { ok: false, reason: 'shape' };
  const top = Object.keys(ans).sort();
  if (top.length !== 2 || top[0] !== 'fixes' || top[1] !== 'message') return { ok: false, reason: 'shape' };
  if (typeof ans.message !== 'string' || !Array.isArray(ans.fixes)) return { ok: false, reason: 'shape' };
  const items = pageData && Array.isArray(pageData.items) ? pageData.items : [];
  const itemsById = new Map(items.map((i) => [i.id, i]));
  const maskedSet = new Set(pageData && Array.isArray(pageData.masked) ? pageData.masked : []);
  const fixes = [];
  const seen = new Set();
  let dropped = 0;
  for (const f of ans.fixes) {
    if (fixes.length >= MAX_FIXES) { dropped++; continue; }
    const keys = f && typeof f === 'object' && !Array.isArray(f) ? Object.keys(f).sort() : [];
    const okKeys = keys.join(',') === 'op,target,value,what,why' && keys.every((k) => typeof f[k] === 'string');
    if (!okKeys || !OPS.includes(f.op) || !plainOk(f.what) || !plainOk(f.why) || !checkFixShape(f, itemsById, maskedSet, maskFn)) { dropped++; continue; }
    const sig = `${f.op}\u0000${f.target}\u0000${f.value}`;
    if (seen.has(sig)) { dropped++; continue; }
    seen.add(sig);
    fixes.push({ op: f.op, target: f.target, value: f.op === 'replaceText' || f.op === 'setAlt' ? f.value.trim() : f.value, what: cut(f.what, RANGES.what), why: cut(f.why, RANGES.why) });
  }
  return { ok: true, message: plainOk(ans.message) ? cut(ans.message, RANGES.message) : '', fixes, dropped };
}
