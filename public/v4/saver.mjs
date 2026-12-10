// public/v4/saver.mjs : 保存の数え方(設計書 第 4 版 7-1。app.js から分けた物。DOM に触れない・画面なしで試せる)
// 守る事: この中の JS に日本語を直接書かない(コメントは可)。サイトの値の名前は下の K に \uXXXX で持つ。
// createSaver({history, id, base, api, delay, onState, readOnly, setTimer, clearTimer})
//   history = history.js の createHistory の戻り / api.save(id, baseNo, site) -> {ok, status, body}
//   state(): 'saved' | 'dirty' | 'saving' | 'failed' | 'conflict' | 'readonly' / saveNow() -> Promise<bool> / isDirty()
//   setTimer / clearTimer は試験用(省くと globalThis の setTimeout / clearTimeout)。

import { FORMAT_VERSION } from '../shared/model.mjs';

const K = {
  fmt: String.fromCodePoint(0x5f62, 0x306e, 0x7248),                 // 形の版
  kind: String.fromCodePoint(0x7a2e, 0x985e),                      // 種類(history の知らせの種類)
  savedNo: String.fromCodePoint(0x4fdd, 0x5b58, 0x306e, 0x756a, 0x53f7), // 保存の番号
};

export const SAVE_DELAY = 2000;

// 保存する時に送る形に、新しい画面が書く版(FORMAT_VERSION=2)を書く。版 1 のサイトも開けて、保存すると版 2 になる(設計書 3-1・W25)。
// 履歴の中の形は書きかえない(写しを返す)。版が同じか新しければ、そのまま返す(新しい版を古くしない)。
export function stampVersion(site) {
  if (!site || typeof site !== 'object' || Array.isArray(site)) return site;
  const v = site[K.fmt];
  if (Number.isInteger(v) && v >= FORMAT_VERSION) return site;
  return { ...site, [K.fmt]: FORMAT_VERSION };
}

export function createSaver({ history, id, base, api, delay = SAVE_DELAY, onState = () => {}, readOnly = false, setTimer, clearTimer }) {
  const setT = setTimer || ((fn, ms) => globalThis.setTimeout(fn, ms));
  const clearT = clearTimer || ((t) => globalThis.clearTimeout(t));
  let state = readOnly ? 'readonly' : 'saved';
  let baseNo = base;
  let timer = null;
  let busy = null;
  let lastVer = history.version();
  const set = (s, d = {}) => { state = s; onState(s, d); };
  const schedule = () => { clearT(timer); timer = setT(() => { timer = null; saveNow(); }, delay); };
  history.subscribe((e) => {
    if (readOnly || e[K.kind] === 'close') return;
    if (e[K.kind] === 'replace') { lastVer = history.version(); return; }
    if (state === 'conflict') return;
    if (history.version() === lastVer) return;
    if (state !== 'saving') set('dirty');
    schedule();
  });
  async function saveNow() {
    if (readOnly || state === 'conflict') return false;
    if (busy) return busy;
    clearT(timer); timer = null;
    if (history.version() === lastVer && state !== 'failed') return true;
    const ver = history.version();
    const site = history.get();
    set('saving');
    busy = (async () => {
      let r;
      try { r = await api.save(id, baseNo, stampVersion(site)); } catch { r = { ok: false, status: 0, body: null }; }
      busy = null;
      if (r.ok && r.body && Number.isInteger(r.body[K.savedNo])) {
        baseNo = r.body[K.savedNo];
        lastVer = ver;
        if (history.version() !== ver) { set('dirty'); schedule(); } else set('saved');
        return true;
      }
      if (r.status === 409) { set('conflict'); return false; }
      set('failed', { status: r.status });
      return false;
    })();
    return busy;
  }
  return { state: () => state, saveNow, isDirty: () => state === 'dirty' || state === 'saving' || state === 'failed' || state === 'conflict' };
}
