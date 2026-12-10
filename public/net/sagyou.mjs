// 単位 N15: ネット版の「作業中の倉庫」(設計書 3-3)とタブの知らせ。
// 主の保存は保存の HTML。ここは「閉じた時のための途中の 1 件」と
// 「はじめの画面から作る画面へ移る時の受け渡し」だけ。消える前提。
//
// 作りの決まり:
// - 入れ物(store)は差しかえられる: 本物は IndexedDB(createIdbStore)、試験はメモリ(createMemoryStore)。
//   入れ物の形: { get(), put(value), remove() }(どれも Promise)。1 件だけ(鍵は固定の 'current')。
// - 例外で画面を止めない。失敗は { ok:false, 理由 } で返す。
//     理由: 'つかえない'(倉庫が開けない・読めない)/ 'いっぱい'(QuotaExceededError)/
//           '新しい版'(古い工房が新しい形を見た)/ 'あとのタブ'(2 つ目のタブ)/ 'ふさわしくない形'/ '消えていない'
// - 書いて失敗した時、前の中身は変わらない(入れ物の put が失敗すれば前のまま)。
// - 2 つ目のタブは書かない・消さない(write は { ok:false, 書かない:true, 理由:'あとのタブ' })。
//
// 使い方(N16・N17):
//   const s = createSagyou();                       // ブラウザ: IndexedDB + BroadcastChannel
//   await s.claim();                                // → { ok:true, あと:false } か { ok:true, あと:true }
//   await s.read();                                 // → { ok:true, record|null } / { ok:false, 理由 }
//   await s.write({ サイト, 絵, 保存した });        // → { ok:true, 書いた日時 } / { ok:false, 理由, 書かない? }
//   await s.markSaved();                            // 保存(HTML)をした印を付ける
//   await s.summary();                              // → { ok:true, あり:false } か { ok:true, あり:true, id, 名前, 書いた日時, 保存した }
//   await s.clear();                                // 消して、読み直して確かめる → { ok:true } / { ok:false, 理由 }
//   await s.isAvailable();                          // → true / false
//   s.isSecondTab();  s.close();
// 外の部品は使わない。通信しない。

export const FORMAT_VERSION = 1;
export const DB_NAME = 'nocode-koubou-net';
export const STORE_NAME = 'sagyou';
export const KEY = 'current';
export const CHANNEL_NAME = 'nocode-koubou-net-tab';

// ---- 入れ物 ----

// 入れた物の大きさの見積り(サイトの JSON の長さ + 絵の Blob の大きさ)。メモリの入れ物の「いっぱい」の試験用。
export function estimateBytes(record) {
  let n = 0;
  try { n += JSON.stringify(record.サイト || null).length; } catch { /* 数えられない物は 0 */ }
  for (const b of Object.values(record.絵 || {})) n += (b && typeof b.size === 'number') ? b.size : 0;
  return n;
}

function quotaError() {
  const e = new Error('倉庫がいっぱいです');
  e.name = 'QuotaExceededError';
  return e;
}

// 試験用のメモリの入れ物。quotaBytes を超える物は QuotaExceededError で断り、前の中身は変えない。
// failOn: 'get' | 'put' | 'remove' を入れると、その操作が(量の不足ではなく)ふつうの失敗になる。
export function createMemoryStore({ quotaBytes = Infinity } = {}) {
  let value;
  const st = {
    failOn: null,
    async get() {
      if (st.failOn === 'get') throw new Error('読めません');
      return value === undefined ? undefined : structuredClone(value);
    },
    async put(v) {
      if (st.failOn === 'put') throw new Error('書けません');
      if (estimateBytes(v) > quotaBytes) throw quotaError();
      value = structuredClone(v);
    },
    async remove() {
      if (st.failOn === 'remove') throw new Error('消せません');
      if (st.failOn === 'remove-silent') return; // 消したふりをして残る(確かめの試験用)
      value = undefined;
    },
  };
  return st;
}

// 本物の入れ物(ブラウザの IndexedDB)。Node の試験では動かさない(本物の確かめは N22)。
export function createIdbStore(idb = globalThis.indexedDB) {
  let dbPromise = null;
  function open() {
    if (!idb) return Promise.reject(new Error('IndexedDB がありません'));
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      let req;
      try { req = idb.open(DB_NAME, 1); } catch (e) { reject(e); return; }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('倉庫を開けません'));
      req.onblocked = () => reject(new Error('倉庫が開けません'));
    });
    dbPromise.catch(() => { dbPromise = null; }); // 失敗したら次に開き直せる
    return dbPromise;
  }
  // 1 つの操作を 1 つの取引(transaction)にして、終わり(oncomplete)まで待つ。
  async function run(mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      let tx, result;
      try {
        tx = db.transaction(STORE_NAME, mode);
        const req = fn(tx.objectStore(STORE_NAME));
        req.onsuccess = () => { result = req.result; };
      } catch (e) { reject(e); return; }
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error || new Error('倉庫の操作に失敗'));
      tx.onabort = () => reject(tx.error || new Error('倉庫の操作が取り消されました'));
    });
  }
  return {
    get: () => run('readonly', (s) => s.get(KEY)),
    put: (v) => run('readwrite', (s) => s.put(v, KEY)),
    remove: () => run('readwrite', (s) => s.delete(KEY)),
  };
}

// ---- 形の確かめ ----

function isPlainObject(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }

function checkRecordShape(r) {
  if (!isPlainObject(r) || !isPlainObject(r.サイト)) return false;
  if (r.絵 !== undefined && !isPlainObject(r.絵)) return false;
  return true;
}

function reasonOf(err) {
  if (err && (err.name === 'QuotaExceededError' || err.code === 22)) return 'いっぱい';
  return 'つかえない';
}

// ---- 本体 ----

export function createSagyou({
  store,
  channel,                 // BroadcastChannel 風({ postMessage, onmessage, close })。null なら知らせ合わない
  now = () => new Date().toISOString(),
  tabId = Math.random().toString(36).slice(2, 12) + Date.now().toString(36),
  claimWaitMs = 150,       // 先に開いているタブの返事を待つ長さ
} = {}) {
  const st = store || createIdbStore();
  let ch = channel;
  if (ch === undefined) ch = typeof globalThis.BroadcastChannel === 'function' ? new globalThis.BroadcastChannel(CHANNEL_NAME) : null;

  // 'none'(まだ名のりをしていない)/ 'claiming' / 'first' / 'second'
  let state = 'none';
  let gotPresent = false;
  const listeners = new Set();

  function post(msg) { try { if (ch) ch.postMessage({ ...msg, from: tabId }); } catch { /* 知らせられなくても止めない */ } }

  if (ch) {
    ch.onmessage = (ev) => {
      const m = ev && ev.data;
      if (!isPlainObject(m) || m.from === tabId || typeof m.from !== 'string') return;
      if (m.type === 'hello') {
        // 先に開いているタブ(first)は「いるよ」と答える。同時に開いた時は、番号の小さい方が先とみなす。
        if (state === 'first' || (state === 'claiming' && tabId < m.from)) post({ type: 'present', to: m.from });
      } else if (m.type === 'present' && m.to === tabId) {
        gotPresent = true;
        // 返事が待ち時間(claimWaitMs)に間に合わず、いったん「先」と決めたあとで届いた時も、後のタブに直す
        // (先のタブが忙しくて遅れた時に、2 つのタブが両方「先」になり、両方が書いてしまうのを防ぐ。先のタブは今のまま)
        if (state === 'first') state = 'second';
      } else if (m.type === 'bye' && state === 'second') {
        for (const f of listeners) { try { f({ type: 'bye' }); } catch { /* 画面側の失敗は止めない */ } }
      }
    };
  }

  async function claim() {
    if (state === 'first' || state === 'second') return { ok: true, あと: state === 'second' };
    if (!ch) { state = 'first'; return { ok: true, あと: false, 知らせなし: true }; }
    state = 'claiming';
    gotPresent = false;
    post({ type: 'hello' });
    await new Promise((r) => setTimeout(r, claimWaitMs));
    state = gotPresent ? 'second' : 'first';
    return { ok: true, あと: state === 'second' };
  }

  function isSecondTab() { return state === 'second'; }

  async function isAvailable() {
    try { await st.get(); return true; } catch { return false; }
  }

  async function read() {
    let rec;
    try { rec = await st.get(); } catch { return { ok: false, 理由: 'つかえない' }; }
    if (rec === undefined || rec === null) return { ok: true, record: null };
    if (!isPlainObject(rec) || typeof rec.形の版 !== 'number') return { ok: false, 理由: 'ふさわしくない形' };
    if (rec.形の版 > FORMAT_VERSION) return { ok: false, 理由: '新しい版' };
    // 古い版を読みかえる所(今は版 1 だけ。版を上げる時はここに足す。消さない)
    return { ok: true, record: rec };
  }

  async function summary() {
    const r = await read();
    if (!r.ok) return r;
    if (!r.record) return { ok: true, あり: false };
    const s = r.record.サイト || {};
    return { ok: true, あり: true, id: s.id, 名前: s.名前, 書いた日時: r.record.書いた日時, 保存した: r.record.保存した === true };
  }

  // 書く前に、いまの倉庫の版を見る(古い工房が新しい形を上書きしない)
  async function guardWrite() {
    if (state === 'second') return { ok: false, 書かない: true, 理由: 'あとのタブ' };
    const cur = await read();
    if (!cur.ok && cur.理由 === '新しい版') return { ok: false, 理由: '新しい版' };
    return null;
  }

  async function write(input) {
    if (!checkRecordShape(input)) return { ok: false, 理由: 'ふさわしくない形' };
    const g = await guardWrite();
    if (g) return g;
    const 書いた日時 = now();
    const record = {
      形の版: FORMAT_VERSION,
      サイト: input.サイト,
      絵: input.絵 || {},
      保存した: input.保存した === true,
      書いた日時,
    };
    try {
      await st.put(record);
    } catch (e) {
      return { ok: false, 理由: reasonOf(e) };
    }
    return { ok: true, 書いた日時 };
  }

  // 保存(HTML)をした印だけを付ける(中身は今のまま)
  async function markSaved(value = true) {
    const g = await guardWrite();
    if (g) return g;
    const r = await read();
    if (!r.ok) return r;
    if (!r.record) return { ok: false, 理由: 'ふさわしくない形' };
    return write({ サイト: r.record.サイト, 絵: r.record.絵, 保存した: value === true });
  }

  // 消す(確かめつき): 消したあとに読み直し、本当に無い時だけ ok
  async function clear() {
    const g = await guardWrite();
    if (g) return g;
    try { await st.remove(); } catch (e) { return { ok: false, 理由: reasonOf(e) }; }
    let after;
    try { after = await st.get(); } catch { return { ok: false, 理由: 'つかえない' }; }
    if (after !== undefined && after !== null) return { ok: false, 理由: '消えていない' };
    return { ok: true };
  }

  function onNotice(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  function close() {
    if (state === 'first') post({ type: 'bye' });
    state = 'none';
    listeners.clear();
    if (ch) { try { ch.onmessage = null; ch.close(); } catch { /* 閉じられなくても止めない */ } }
  }

  return { claim, isSecondTab, isAvailable, read, summary, write, markSaved, clear, onNotice, close, tabId };
}
