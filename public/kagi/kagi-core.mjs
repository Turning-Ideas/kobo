// kagi-core.mjs : 鍵の窓の共通(設計書_使いながら直すAI 20 章)。鍵の窓は持ち主の物だけで動く(AI の書いたファイルを読まない)。
// ここに置く物: 住所の決まり・端末の署名の鍵(IndexedDB)・鍵の出し入れ・頼みの登録の形。
import * as cfg from '../net/gh-config.mjs';
import { loadGhKey } from '../net/gh-key.mjs';
import { hasKey } from '../net/ai-key.mjs';
import { makeDeviceKey, signed } from './kagi-sign.mjs';

export const PROTO = 1; // 工房と鍵の窓の話し方の版(ずれたら止まる。20-7 の 10)
export const CHANNEL = 'kobo-kagi-1';
export const ACTIONS = Object.freeze(['request', 'again', 'merge', 'close', 'revert', 'keys']);
export const TRIAL_ACTIONS = Object.freeze(['merge', 'close']); // 試しの工房(pr-N)から頼めるのは、その申し出を入れる・やめるだけ
export const ID = /^[a-z0-9]{12,40}$/;

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// 頼んできた住所を見る。戻り { kind:'main' } / { kind:'trial', pr } / null。
// 本番は字の完全一致。試しは pr-<数>.<置き場> だけ(古い版の <hash>. や kagi. は入らない)
export function originKind(origin, { main = cfg.MAIN_ORIGIN, host = cfg.TRIAL_HOST } = {}) {
  if (typeof origin !== 'string' || !origin) return null;
  if (origin === main) return { kind: 'main' };
  const m = new RegExp('^https://pr-(\\d{1,6})\\.' + esc(host) + '$').exec(origin);
  if (m && Number(m[1]) > 0) return { kind: 'trial', pr: Number(m[1]) };
  return null;
}

// 頼みの中身の形を見る(工房から来た字は信じない。大きさと形だけ通す)
const isNum = (n) => Number.isInteger(n) && n > 0 && n < 1e9;
const str = (s, max) => typeof s === 'string' && s.length <= max;
export function checkJob(action, args) {
  const a = args && typeof args === 'object' ? args : {};
  if (action === 'request') return str(a.title, 120) && a.title.trim() && str(a.body, 6000) && a.body.trim() ? { title: a.title, body: a.body } : null;
  if (action === 'again') return isNum(a.issue) && str(a.body, 6000) && a.body.trim() ? { issue: a.issue, body: a.body } : null;
  if (action === 'merge') return isNum(a.issue) && typeof a.seenSha === 'string' && /^[0-9a-f]{40}$/.test(a.seenSha) ? { issue: a.issue, seenSha: a.seenSha } : null;
  if (action === 'close') return isNum(a.issue) ? { issue: a.issue } : null;
  if (action === 'revert') return typeof a.version === 'string' && /^kobo-ban-\d{8}-\d{4}$/.test(a.version) ? { version: a.version } : null;
  if (action === 'keys') return {};
  return null;
}

// ---- 端末の署名の鍵(IndexedDB。取り出せない鍵) ----
const DB = 'kobo-kagi'; const STORE = 'device'; const KEY = 'k';
function openDb(idb = globalThis.indexedDB) {
  return new Promise((ok, no) => {
    const r = idb.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
export async function loadDevice(idb) {
  try {
    const db = await openDb(idb);
    return await new Promise((ok) => { const t = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY); t.onsuccess = () => ok(t.result || null); t.onerror = () => ok(null); });
  } catch { return null; }
}
export async function ensureDevice(idb) {
  const have = await loadDevice(idb);
  if (have && have.privateKey && have.id) return have;
  const d = await makeDeviceKey();
  const db = await openDb(idb);
  await new Promise((ok, no) => { const t = db.transaction(STORE, 'readwrite').objectStore(STORE).put(d, KEY); t.onsuccess = () => ok(); t.onerror = () => no(t.error); });
  return d;
}
// 名簿(機械/押す人の名簿.json)に貼る 1 行
export const rosterEntry = (d, name = 'この端末') => JSON.stringify({ 名前: name, 鍵: d.publicJwk });

// gh-call の sign の口
export const signerOf = (d, repo = cfg.REPO) => (text, action, info) => signed(text, { privateKey: d.privateKey, id: d.id, repo, action, ...info });

export const keyStatus = (store) => ({ gh: !!loadGhKey(store), ai: hasKey(store) });
