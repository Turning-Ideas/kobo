// ai-key.mjs : AI 欄の鍵の保存と形の確かめ(AI チャット欄 設計書 2-3・3-3・第 2 稿の直し 3・4。単位 A1)
// DOM に触れない。入れ物(localStorage と同じ形 getItem/setItem)は引数で差しかえられる(試験用)。
// 守り: 鍵を返す関数は loadKey だけ。console に何も書かない。消す関数は作らない(【決定】2026-12-09 / 9「鍵を消す」を外す)。
// 鍵の形: sk-ant-api か sk-ant-usr(個人の鍵。ミスの記録 A-10)で始まり、英数字と - _ だけ、40〜300 字(字数は【仮】)。中身は確かめない(確かめると API を呼ぶ=お金)。

export const KEY_STORE_NAME = 'nocode-koubou-ai-key';
const SHAPE = /^sk-ant-(?:api|usr)[A-Za-z0-9_-]+$/;
const MIN = 40;
const MAX = 300;

function defaultStore() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

// 写した時に混ざりやすい物(空白・改行・全角の空白・見えない字)は取り、全角の英数字は半角にしてから見る(ミスの記録 A-9)
const LOOSE = /[\s\u00A0\u200B-\u200F\u2028\u2029\u2060\u3000\uFEFF]/g;
const MASKED = /\u2026|\.\.\.|[\u2022\u25CF*]/;

// 形だけ見る。戻り { ok:true, key } か { ok:false, reason:'shape', why }
// why: 'masked'(一覧の伏せ字)/ 'prefix'(頭が sk-ant-api・sk-ant-usr でない)/ 'short' / 'long' / 'chars'(使えない字)。鍵の字は返さない
export function checkKeyShape(text) {
  if (typeof text !== 'string') return { ok: false, reason: 'shape', why: 'short' };
  const t = text.normalize('NFKC').replace(LOOSE, '');
  if (MASKED.test(t)) return { ok: false, reason: 'shape', why: 'masked' };
  if (!/^sk-ant-(?:api|usr)/.test(t)) return { ok: false, reason: 'shape', why: t.length < MIN ? 'short' : 'prefix' };
  if (!SHAPE.test(t)) return { ok: false, reason: 'shape', why: 'chars' };
  if (t.length < MIN) return { ok: false, reason: 'shape', why: 'short' };
  if (t.length > MAX) return { ok: false, reason: 'shape', why: 'long' };
  return { ok: true, key: t };
}

// 形が正しければ保存する。上書きする(401 の入れ直し)。戻り { ok:true } / { ok:false, reason:'shape'|'storage' }
export function saveKey(text, store = defaultStore()) {
  const c = checkKeyShape(text);
  if (!c.ok) return c;
  try {
    if (!store) return { ok: false, reason: 'storage' };
    store.setItem(KEY_STORE_NAME, c.key);
    if (store.getItem(KEY_STORE_NAME) !== c.key) return { ok: false, reason: 'storage' };
    return { ok: true };
  } catch {
    return { ok: false, reason: 'storage' };
  }
}

// 鍵を返すただ 1 つの関数(送る所だけが呼ぶ)。無い・形が違う・読めない時は null
export function loadKey(store = defaultStore()) {
  try {
    const v = store ? store.getItem(KEY_STORE_NAME) : null;
    return typeof v === 'string' && checkKeyShape(v).ok ? v : null;
  } catch {
    return null;
  }
}

export function hasKey(store = defaultStore()) {
  return loadKey(store) !== null;
}

// 字の中の鍵の形を [key] に置きかえる(誤りの字・知らせに鍵を出さないため)
export function hide(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/sk-ant-[A-Za-z0-9_-]+/g, '[key]');
}
