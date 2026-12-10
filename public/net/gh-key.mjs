// gh-key.mjs : 大きい直しの GitHub の鍵の保存と形の確かめ(設計書_使いながら直すAI の 11-2・12-1・12-3。単位 U8)
// DOM に触れない。入れ物(localStorage と同じ形 getItem/setItem)は引数で差しかえられる(試験用)。
// 守り: 鍵を返す関数は loadGhKey だけ。console に何も書かない。鍵の中身は確かめない(確かめは gh-call.mjs の checkAccess)。
// 鍵の形: fine-grained token(github_pat_ で始まり、英数字と _ だけ、40〜255 字。字数は【仮】)。古い形(ghp_)は断る(権限を絞れないため)。

export const GH_KEY_STORE_NAME = 'nocode-koubou-gh-key';
const SHAPE = /^github_pat_[A-Za-z0-9_]+$/;
const MIN = 40;
const MAX = 255;

function defaultStore() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

// 写した時に混ざりやすい物(空白・改行・全角の空白・見えない字)は取り、全角の英数字は半角にしてから見る(ai-key.mjs と同じ)
const LOOSE = /[\s\u00A0\u200B-\u200F\u2028\u2029\u2060\u3000\uFEFF]/g;
const MASKED = /\u2026|\.\.\.|[\u2022\u25CF*]/;

// 形だけ見る。戻り { ok:true, key } か { ok:false, reason:'shape', why }
// why: 'masked'(伏せ字)/ 'classic'(古い形 ghp_ など)/ 'prefix' / 'short' / 'long' / 'chars'。鍵の字は返さない
export function checkGhKeyShape(text) {
  if (typeof text !== 'string') return { ok: false, reason: 'shape', why: 'short' };
  const t = text.normalize('NFKC').replace(LOOSE, '');
  if (MASKED.test(t)) return { ok: false, reason: 'shape', why: 'masked' };
  if (/^gh[pousr]_/.test(t)) return { ok: false, reason: 'shape', why: 'classic' };
  if (!t.startsWith('github_pat_')) return { ok: false, reason: 'shape', why: t.length < MIN ? 'short' : 'prefix' };
  if (!SHAPE.test(t)) return { ok: false, reason: 'shape', why: 'chars' };
  if (t.length < MIN) return { ok: false, reason: 'shape', why: 'short' };
  if (t.length > MAX) return { ok: false, reason: 'shape', why: 'long' };
  return { ok: true, key: t };
}

// 断る文は words.mjs の NOTICES(gh + why の頭を大きく。例 ghMasked)。ai-big-ui.js が出す

// 形が正しければ保存する(上書き)。戻り { ok:true } / { ok:false, reason:'shape'|'storage', why? }
export function saveGhKey(text, store = defaultStore()) {
  const c = checkGhKeyShape(text);
  if (!c.ok) return c;
  try {
    if (!store) return { ok: false, reason: 'storage' };
    store.setItem(GH_KEY_STORE_NAME, c.key);
    if (store.getItem(GH_KEY_STORE_NAME) !== c.key) return { ok: false, reason: 'storage' };
    return { ok: true };
  } catch {
    return { ok: false, reason: 'storage' };
  }
}

// 鍵を返すただ 1 つの関数(gh-call.mjs だけが使う)。無い・形が違う・読めない時は null
export function loadGhKey(store = defaultStore()) {
  try {
    const v = store ? store.getItem(GH_KEY_STORE_NAME) : null;
    return typeof v === 'string' && checkGhKeyShape(v).ok ? v : null;
  } catch {
    return null;
  }
}

export function hasGhKey(store = defaultStore()) {
  return loadGhKey(store) !== null;
}

// 画面に出す伏せ字: 頭の github_pat_ と最後の 4 字だけ
export function maskGhKey(key) {
  if (typeof key !== 'string' || !checkGhKeyShape(key).ok) return '';
  return 'github_pat_••••' + key.slice(-4);
}

// 字の中の鍵の形を [key] に置きかえる(誤りの字・知らせに鍵を出さないため)
export function hideGh(text) {
  if (typeof text !== 'string') return '';
  // 工房の鍵(kobo1:…。設計書 16-3)は、呼び名ごと伏せる
  return text.replace(/kobo1:[^\s]*/g, '[key]').replace(/github_pat_[A-Za-z0-9_]+|gh[pousr]_[A-Za-z0-9_]+/g, '[key]');
}
