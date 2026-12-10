// kobo-key.mjs : 工房の鍵(GitHub の鍵・Claude の鍵・呼び名を 1 つにまとめた字)を読む・分けて入れる
// (設計書_使いながら直すAI 16-3・16-9 の 1。決定事項 2026-12-10 / 19 の Q20・Q24)
// 形: kobo1:<呼び名>:github_pat_…:sk-ant-…   頭が見える形(base64 にしない。GitHub の秘密の見張りと工房の伏せ字が働く)
// 呼び名は記号だけ(英小文字で始まる英小文字と数字 1〜8 字。例 d1)。公開の頼みの「依頼者」に出るので、本名を入れさせない。
// DOM に触れない。console に何も書かない。鍵を返す関数は parseKoboKey だけ(入れる前の確かめ用)。
// 工房の鍵を作る所は、配る工房に入れない(持ち主の道具/工房の鍵を作る.html。16-9 の 2)。

import { checkGhKeyShape, saveGhKey } from './gh-key.mjs';
import { checkKeyShape, saveKey } from './ai-key.mjs';

export const NAME_STORE_NAME = 'nocode-koubou-name';
export const KOBO_HEAD = 'kobo1:';
const NAME = /^[a-z][a-z0-9]{0,7}$/;
const LOOSE = /[\s\u00A0\u200B-\u200F\u2028\u2029\u2060\u3000\uFEFF]/g;

function defaultStore() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

// 工房の鍵らしいか(頭だけ見る。貼った欄が、どちらの鍵の欄でも使えるように)
export function looksKobo(text) {
  return typeof text === 'string' && text.normalize('NFKC').replace(LOOSE, '').startsWith(KOBO_HEAD);
}

export function checkName(name) {
  return typeof name === 'string' && NAME.test(name);
}

// 形を見て分ける。戻り { ok:true, name, gh, claude } か { ok:false, reason:'shape', why }
// why: 'head'(kobo1: で始まらない)/ 'parts'(区切りの数が違う)/ 'name' / 'gh' / 'claude'
export function parseKoboKey(text) {
  if (typeof text !== 'string') return { ok: false, reason: 'shape', why: 'head' };
  const t = text.normalize('NFKC').replace(LOOSE, '');
  if (!t.startsWith(KOBO_HEAD)) return { ok: false, reason: 'shape', why: 'head' };
  const parts = t.slice(KOBO_HEAD.length).split(':');
  if (parts.length !== 3) return { ok: false, reason: 'shape', why: 'parts' };
  const [name, ghRaw, claudeRaw] = parts;
  if (!checkName(name)) return { ok: false, reason: 'shape', why: 'name' };
  const gh = checkGhKeyShape(ghRaw);
  if (!gh.ok) return { ok: false, reason: 'shape', why: 'gh' };
  const cl = checkKeyShape(claudeRaw);
  if (!cl.ok) return { ok: false, reason: 'shape', why: 'claude' };
  return { ok: true, name, gh: gh.key, claude: cl.key };
}

// 作る(持ち主の道具だけが使う)。戻り { ok:true, key } か parseKoboKey と同じ断り
export function makeKoboKey({ name, gh, claude } = {}) {
  const n = typeof name === 'string' ? name.trim() : '';
  if (!checkName(n)) return { ok: false, reason: 'shape', why: 'name' };
  const g = checkGhKeyShape(gh);
  if (!g.ok) return { ok: false, reason: 'shape', why: 'gh' };
  const c = checkKeyShape(claude);
  if (!c.ok) return { ok: false, reason: 'shape', why: 'claude' };
  return { ok: true, key: `${KOBO_HEAD}${n}:${g.key}:${c.key}` };
}

// 分けて、今の場所に入れる(GitHub の鍵・Claude の鍵・呼び名)。工房の鍵そのものは残さない。
// 戻り { ok:true, name } / { ok:false, reason:'shape', why } / { ok:false, reason:'storage' }
export function saveKoboKey(text, store = defaultStore()) {
  const p = parseKoboKey(text);
  if (!p.ok) return p;
  if (!store) return { ok: false, reason: 'storage' };
  const g = saveGhKey(p.gh, store);
  if (!g.ok) return { ok: false, reason: 'storage' };
  const c = saveKey(p.claude, store);
  if (!c.ok) return { ok: false, reason: 'storage' };
  try {
    store.setItem(NAME_STORE_NAME, p.name);
    if (store.getItem(NAME_STORE_NAME) !== p.name) return { ok: false, reason: 'storage' };
  } catch { return { ok: false, reason: 'storage' }; }
  return { ok: true, name: p.name };
}

// 呼び名(頼みの「依頼者」に使う)。無ければ ''
export function loadName(store = defaultStore()) {
  try {
    const v = store ? store.getItem(NAME_STORE_NAME) : null;
    return checkName(v) ? v : '';
  } catch { return ''; }
}

// 字の中の工房の鍵を伏せる(ほかの伏せ字より先に当てる)
export const KOBO_IN_TEXT = /kobo1:[^\s]*/g;
export function hideKobo(text) {
  return typeof text === 'string' ? text.replace(KOBO_IN_TEXT, '[key]') : '';
}
