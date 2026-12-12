// kagi-client.mjs : 工房の側から鍵の窓を使う口(設計書_使いながら直すAI 20-2・20-5 の 2)。持ち主の物(AI には変えられない)。
// 工房の窓には鍵を置かない。読むだけの GitHub と AI は、見えない小窓(橋)に頼む。GitHub に書く事と鍵を入れる事は、確かめの窓(別のウインドウ)を開く。
// gh-call と同じ名前の口(ghVia)を出すので、紫のカード(ai-big-ui.js)は鍵を持たずに今までどおり呼べる。
import * as cfg from './gh-config.mjs';
import { parseRepo, readState, BIG_LABEL, ACTION_LABELS } from './gh-call.mjs';
import { GH_KEY_STORE_NAME } from './gh-key.mjs';
import { KEY_STORE_NAME } from './ai-key.mjs';
import { USAGE_STORE_NAME } from './ai-budget.mjs';

// 前の作りで工房の窓に置いていた鍵を消す(鍵は鍵の窓にだけ置く。20-2 の最後)。消すだけで、守りの本体は鍵の取りかえ(20-7 の 3)
export const OLD_KEY_NAMES = Object.freeze([GH_KEY_STORE_NAME, KEY_STORE_NAME, USAGE_STORE_NAME]);
export function wipeOldKeys(store) {
  let n = 0;
  for (const k of OLD_KEY_NAMES) { try { if (store && store.getItem(k) !== null) { store.removeItem(k); n++; } } catch { /* none */ } }
  return n;
}

export const PROTO = 1;
export const CALL_MS = 90000;
export const JOB_MS = 15 * 60 * 1000;

// 頼みの番号は当てられない乱数で作る(安全点検 低-1)。試験だけ rand を渡せる
const cryptoRand = () => { const a = new Uint32Array(1); globalThis.crypto.getRandomValues(a); return a[0] / 4294967296; };
const newId = (rand = cryptoRand) => { let s = ''; while (s.length < 24) s += Math.floor(rand() * 36).toString(36); return s.slice(0, 24); };

// 鍵の窓とつなぐ。win・doc はこの窓(試験ではにせ物)。kagiOrigin は鍵の窓の住所
export function makeKagi({ win = globalThis.window, doc = globalThis.document, kagiOrigin = cfg.KAGI_ORIGIN, callMs = CALL_MS, jobMs = JOB_MS, rand, store } = {}) {
  wipeOldKeys(store !== undefined ? store : (() => { try { return win.localStorage; } catch { return null; } })());
  const waits = new Map(); // id → { ok, timer }
  const jobs = new Map(); // job id → { ok, timer }
  let status = { ok: false, gh: false, ai: false, device: false };
  let frame = null; let ready = null; let readyOk = null;

  function mount() {
    if (ready) return ready;
    ready = new Promise((ok) => {
      frame = doc.createElement('iframe');
      frame.setAttribute('src', kagiOrigin + '/kagi/bridge.html');
      frame.setAttribute('title', 'kagi');
      frame.setAttribute('aria-hidden', 'true');
      frame.setAttribute('tabindex', '-1');
      frame.style.display = 'none';
      // 橋が「聞く用意ができた」と知らせてから頼む(読みこみ終わりだけでは、橋がまだ聞いていない事がある)。知らせが来なくても 5 秒で進む
      readyOk = () => ok(true);
      frame.addEventListener('load', () => setTimeout(() => ok(true), 5000), { once: true });
      doc.body.appendChild(frame);
    });
    return ready;
  }

  win.addEventListener('message', (e) => {
    if (e.origin !== kagiOrigin || !frame || e.source !== frame.contentWindow) return;
    const m = e.data;
    if (!m || m.v !== PROTO) return;
    if (m.ready === true) { if (readyOk) readyOk(); return; }
    if (typeof m.id === 'string' && waits.has(m.id)) { const w = waits.get(m.id); waits.delete(m.id); clearTimeout(w.timer); w.ok(m.out && typeof m.out === 'object' ? m.out : { ok: false, kind: 'error' }); }
    if (typeof m.job === 'string' && jobs.has(m.job)) { const j = jobs.get(m.job); jobs.delete(m.job); clearTimeout(j.timer); j.ok(m.out && typeof m.out === 'object' ? m.out : { ok: false, kind: 'error' }); }
  });

  async function call(op, args = {}) {
    await mount();
    const id = newId(rand || undefined);
    return new Promise((ok) => {
      const timer = setTimeout(() => { waits.delete(id); ok({ ok: false, kind: 'timeout', status: 0 }); }, callMs);
      waits.set(id, { ok, timer });
      frame.contentWindow.postMessage({ v: PROTO, id, op, args }, kagiOrigin);
    });
  }

  async function hello() {
    const r = await call('hello');
    if (r && r.ok && r.proto === PROTO) status = { ok: true, gh: !!r.gh, ai: !!r.ai, device: !!r.device };
    else status = { ok: false, gh: false, ai: false, device: false, kind: r && r.proto !== undefined && r.proto !== PROTO ? 'proto' : (r && r.kind) || 'none' };
    return status;
  }

  // 確かめの窓を開く。押した手の中で(同期で)呼ぶこと。戻り 確かめの窓の結果({ ok, issue? } / { ok:false, kind })
  function open(action, args = {}) {
    const id = newId(rand || undefined);
    const done = new Promise((ok) => {
      const timer = setTimeout(() => { jobs.delete(id); ok({ ok: false, kind: 'timeout', status: 0 }); }, jobMs);
      jobs.set(id, { ok, timer });
    });
    win.open(kagiOrigin + '/kagi/confirm.html#' + id, 'kobo-kagi', 'popup,width=560,height=760,noopener,noreferrer');
    call('expect', { id, action, args }).then((r) => {
      if (r && r.ok) return;
      const j = jobs.get(id);
      if (j) { jobs.delete(id); clearTimeout(j.timer); j.ok(r && typeof r === 'object' ? r : { ok: false, kind: 'error' }); }
    });
    return done.then(async (r) => { if (action === 'keys') await hello(); return r; });
  }

  // 鍵の窓だけで版の一覧から戻す窓(工房とは話さない。結果は工房の歴史の見張りが読む)
  function openVersions() { win.open(kagiOrigin + '/kagi/confirm.html#versions', 'kobo-kagi', 'popup,width=560,height=760,noopener,noreferrer'); }

  return { mount, call, hello, open, openVersions, get status() { return status; }, hasGh: () => status.gh, hasAi: () => status.ai };
}

// gh-call と同じ口(鍵は使わない。読むだけは橋・書くのは確かめの窓)
export function ghVia(kagi) {
  return {
    parseRepo, readState, BIG_LABEL, ACTION_LABELS,
    checkAccess: () => kagi.call('checkAccess'),
    readComments: ({ issue } = {}) => kagi.call('readComments', { issue }),
    listRequests: ({ state, creator, per } = {}) => kagi.call('listRequests', { state, creator, per }),
    createRequest: ({ title, body } = {}) => kagi.open('request', { title, body }),
    sayAgain: ({ issue, body } = {}) => kagi.open('again', { issue, body }),
    askMerge: ({ issue, seenSha } = {}) => kagi.open('merge', { issue, seenSha }),
    askClose: ({ issue } = {}) => kagi.open('close', { issue }),
    askRevert: ({ version } = {}) => kagi.open('revert', { version }),
  };
}

// AI の口(鍵と月の上限は鍵の窓が持つ)。戻り askAI と同じ形 { ok, body } / { ok:false, kind, status, errorType }
export function aiVia(kagi) {
  return {
    fix: (pageData) => kagi.call('aiFix', { pageData }),
    voice: (voiceData) => kagi.call('aiVoice', { voiceData }),
  };
}
