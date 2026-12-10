// ai-voice-memos.mjs : 工房への声の改善メモの置き場(設計書 改善を集めるAI 3 章・単位 V2)
// ブラウザの localStorage の 1 つの名前に {v:1, memos:[…]} で置く。50 件まで。
// こわれた字(読めない・形が違う)は 0 件として読み、上書きしない(空にする時だけ書きかえる)。
// 画面の字は持たない(まとめの見出しの字は、呼ぶ側が words.mjs から渡す)。
export const VOICE_STORE_NAME = 'nocode-koubou-voice';
export const MAX_MEMOS = 50;
const LEN = Object.freeze({ title: 40, scene: 120, trouble: 200, idea: 200, weightNote: 60 });
const WEIGHTS = ['high', 'mid', 'low'];
const cut = (s, n) => { const a = [...String(s ?? '')]; return a.length > n ? a.slice(0, n).join('') : a.join(''); };
const defaultStore = () => { try { return globalThis.localStorage || null; } catch { return null; } };

function tidy(m) {
  if (!m || typeof m !== 'object') return null;
  const out = {
    id: typeof m.id === 'string' && /^[a-z0-9]{1,20}$/.test(m.id) ? m.id : '',
    at: Number.isFinite(m.at) ? m.at : 0,
    ban: typeof m.ban === 'string' && /^kobo-ban-[0-9-]{1,20}$/.test(m.ban) ? m.ban : '',
    self: !!m.self,
    weight: WEIGHTS.includes(m.weight) ? m.weight : 'mid',
  };
  for (const k of Object.keys(LEN)) out[k] = cut(m[k], LEN[k]).trim();
  return out.title && out.trouble ? out : null;
}

// 戻り { memos, broken }
export function readMemos(store = defaultStore()) {
  if (!store) return { memos: [], broken: false };
  let raw = null;
  try { raw = store.getItem(VOICE_STORE_NAME); } catch { return { memos: [], broken: false }; }
  if (raw === null) return { memos: [], broken: false };
  try {
    const o = JSON.parse(raw);
    if (!o || o.v !== 1 || !Array.isArray(o.memos)) return { memos: [], broken: true };
    const memos = o.memos.map(tidy);
    if (memos.some((m) => !m || !m.id)) return { memos: [], broken: true };
    return { memos: memos.slice(0, MAX_MEMOS), broken: false };
  } catch { return { memos: [], broken: true }; }
}

function write(store, memos) {
  try { store.setItem(VOICE_STORE_NAME, JSON.stringify({ v: 1, memos })); return true; } catch { return false; }
}

let seq = 0;
const newId = (now) => `${now.toString(36)}${(seq++ % 1296).toString(36).padStart(2, '0')}`.slice(-20);

// 戻り { ok:true, memo } か { ok:false, reason:'noStore'|'broken'|'full'|'shape'|'storage' }
export function addMemo(memo, { store = defaultStore(), now = Date.now(), ban = '', self = false } = {}) {
  if (!store) return { ok: false, reason: 'noStore' };
  const cur = readMemos(store);
  if (cur.broken) return { ok: false, reason: 'broken' };
  if (cur.memos.length >= MAX_MEMOS) return { ok: false, reason: 'full' };
  const m = tidy({ ...memo, id: newId(now), at: now, ban, self });
  if (!m) return { ok: false, reason: 'shape' };
  if (!write(store, [...cur.memos, m])) return { ok: false, reason: 'storage' };
  return { ok: true, memo: m };
}

export function removeMemo(id, { store = defaultStore() } = {}) {
  if (!store) return false;
  const cur = readMemos(store);
  if (cur.broken) return false;
  const next = cur.memos.filter((m) => m.id !== id);
  return next.length !== cur.memos.length && write(store, next);
}

// 空にする。戻りの backup を restoreMemos に渡すと戻る(小窓を閉じるまで)
export function clearMemos({ store = defaultStore() } = {}) {
  if (!store) return { ok: false, backup: null };
  let backup = null;
  try { backup = store.getItem(VOICE_STORE_NAME); } catch { backup = null; }
  return { ok: write(store, []), backup };
}
export function restoreMemos(backup, { store = defaultStore() } = {}) {
  if (!store || typeof backup !== 'string') return false;
  try { store.setItem(VOICE_STORE_NAME, backup); return true; } catch { return false; }
}

// まとめ(Markdown)。L = words.mjs の字 { head, ban, noBan, scene, trouble, idea, weight, weights:{high,mid,low}, self }
export function toMarkdown(memos, { L, ban = '', day = '' }) {
  const lines = [`# ${L.head}(${memos.length})`, '', `- ${L.ban}: ${ban || L.noBan}${day ? ` / ${day}` : ''}`, ''];
  memos.forEach((m, i) => {
    lines.push(`## ${i + 1}. ${m.title}${m.self ? ` (${L.self})` : ''}`);
    if (m.scene) lines.push(`- ${L.scene}: ${m.scene}`);
    lines.push(`- ${L.trouble}: ${m.trouble}`);
    if (m.idea) lines.push(`- ${L.idea}: ${m.idea}`);
    lines.push(`- ${L.weight}: ${L.weights[m.weight] || m.weight}${m.weightNote ? ` (${m.weightNote})` : ''}`);
    if (m.ban && m.ban !== ban) lines.push(`- ${L.ban}: ${m.ban}`);
    lines.push('');
  });
  // ](…) のリンクの形を崩す(まとめは資料。開いた道具がリンクにしないように。安全点検 所見 8)
  return lines.join('\n').split('](').join('] (');
}
