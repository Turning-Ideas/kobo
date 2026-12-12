// bridge.mjs : 鍵の窓の「橋」(見えない小窓。設計書_使いながら直すAI 20-2 の 1・20-7 の 4)。
// 工房(本番か pr-N の試し)から postMessage で頼まれて、読むだけの GitHub と AI を、鍵の窓の中で呼んで答えだけを返す。鍵は返さない。
// GitHub に書く事(頼む・言い直す・全員に入れる・やめる・戻す)と鍵を入れる事は、ここではしない。確かめの窓(confirm.html)が人の押した時だけ行う。
// 橋は、その頼みを「預かる」(expect)だけ。確かめの窓が BroadcastChannel で中身を聞きに来て、終わったら結果を返しに来る。
import * as cfg from '../net/gh-config.mjs';
import * as gh from '../net/gh-call.mjs';
import { loadGhKey } from '../net/gh-key.mjs';
import { loadKey } from '../net/ai-key.mjs';
import { askAI, buildBody } from '../net/ai-call.mjs';
import { add, readSpent, maxCostOf, MONTHLY_LIMIT, MAX_TOKENS, SYSTEM_TOKENS_GUESS } from '../net/ai-budget.mjs';
import { buildVoiceBody, VOICE_MAX_TOKENS } from '../net/ai-voice-schema.mjs';
import { PROTO, CHANNEL, ID, TRIAL_ACTIONS, ACTIONS, originKind, checkJob, keyStatus, loadDevice } from './kagi-core.mjs';

export const MAX_DATA = 200000; // 工房から来る字の大きさの上限(AI に送る中身)
export const AI_PER_MIN = 6; // 1 分あたりの AI の回数の上限
const JOB_MS = 15 * 60 * 1000;
export const AI_TIMES_NAME = 'kobo-kagi-ai-times';
export const AI_HOLD_NAME = 'kobo-kagi-ai-hold';
const HOLD_MS = 3 * 60 * 1000; // 預けは 3 分で消える(窓を閉じて戻せなかった分が、いつまでも残らないように)
const TRIAL_MS = 60 * 1000;
const BRANCH = /^claude\/issue-(\d{1,9})-\d{1,20}$/;

// 試しの工房 pr-N に答えてよいか: 申し出 N が開いていて、その頼みの段が passed で、段の申し出の番号が N(20-7 の 4)
export async function trialOk({ pr, key, repo = cfg.REPO, bots = cfg.BOTS, fetchFn }) {
  const p = await gh.readPull({ key, repo, pr, fetchFn });
  if (!p.ok || p.state !== 'open') return null;
  const m = BRANCH.exec(p.ref);
  if (!m) return null;
  const issue = Number(m[1]);
  const c = await gh.readComments({ key, repo, issue, fetchFn });
  if (!c.ok) return null;
  const st = gh.readState(c.comments, bots);
  if (!st || st.state !== 'passed' || st.pr !== pr) return null;
  return { issue, sha: st.sha };
}

// 橋の中身(試験できるように、窓とは分けた)。戻り handle(origin, msg) → 返す物か null(答えない)
export function makeBridge({ store = globalThis.localStorage, fetchFn = (...a) => globalThis.fetch(...a), repo = cfg.REPO, bots = cfg.BOTS, now = () => Date.now(), idb, origins } = {}) {
  const jobs = new Map(); // id → { origin, who, action, args, at }
  const trialCache = new Map(); // pr → { at, ok }
  let aiTimes = [];
  // 回数と「送っている途中の額」は、鍵の窓の保存に置く(小窓をいくつ作っても・読み直しても、合わせて数える。点検 2026-12-12 S-3)
  const readList = (name) => { try { const v = JSON.parse(store.getItem(name) || '[]'); return Array.isArray(v) ? v.filter((x) => Array.isArray(x) && Number.isFinite(x[0]) && Number.isFinite(x[1]) && x[1] >= 0) : []; } catch { return null; } };
  const writeList = (name, v) => { try { store.setItem(name, JSON.stringify(v)); return true; } catch { return false; } };
  let memHolds = []; let holdSeq = 0;
  const kindOf = (o) => originKind(o, origins);

  async function trialAllowed(pr) {
    const c = trialCache.get(pr);
    if (c && now() - c.at < TRIAL_MS) return c.ok;
    const ok = await trialOk({ pr, key: loadGhKey(store), repo, bots, fetchFn }).catch(() => null);
    trialCache.set(pr, { at: now(), ok });
    return ok;
  }

  function aiRoom() {
    const t = now();
    const saved = readList(AI_TIMES_NAME);
    const all = [...(saved || []).map((x) => x[0]), ...(saved ? [] : aiTimes)].filter((x) => t - x < 60000 && x <= t + 1000);
    if (all.length >= AI_PER_MIN) return false;
    all.push(t);
    aiTimes = all;
    writeList(AI_TIMES_NAME, all.map((x) => [x, 0]));
    return true;
  }
  // 送る前に、この回の最大の額を預ける(同時に出した分も上限に数える)。戻り 預けの印(上限をこえるなら null)
  function hold(chars) {
    const t = now();
    const holds = (readList(AI_HOLD_NAME) || memHolds).filter((x) => t - x[0] < HOLD_MS);
    const cost = maxCostOf({ chars });
    if (readSpent({ now: t, store }) + holds.reduce((n, x) => n + x[1], 0) + cost > MONTHLY_LIMIT) return null;
    const mine = [t + (holdSeq++ % 1000) / 1000, cost];
    holds.push(mine); memHolds = holds;
    writeList(AI_HOLD_NAME, holds);
    return mine;
  }
  function release(mine) {
    const holds = (readList(AI_HOLD_NAME) || memHolds).filter((x) => !(x[0] === mine[0] && x[1] === mine[1]));
    memHolds = holds;
    writeList(AI_HOLD_NAME, holds);
  }

  async function ai(request, chars, maxTokens) {
    if (!aiRoom()) return { ok: false, kind: 'busy', status: 0, errorType: '' };
    const mine = hold(chars);
    if (!mine) return { ok: false, kind: 'limit', status: 0, errorType: '' };
    let r;
    try { r = await askAI({ key: loadKey(store), request, fetchFn }); } catch { r = { ok: false, kind: 'offline', status: 0, errorType: '' }; }
    release(mine);
    if (!r.ok) {
      if (r.kind === 'timeout' || r.kind === 'shape' || r.kind === 'offline') add({ now: now(), usage: { input_tokens: 0, cache_creation_input_tokens: chars * 2 + SYSTEM_TOKENS_GUESS, cache_read_input_tokens: 0, output_tokens: maxTokens }, store });
      return { ok: false, kind: r.kind, status: r.status || 0, errorType: r.errorType || '' };
    }
    add({ now: now(), usage: r.usage, store });
    return { ok: true, body: r.body };
  }

  async function op(name, args, who) {
    const a = args && typeof args === 'object' ? args : {};
    const key = () => loadGhKey(store);
    if (name === 'hello') { const d = await loadDevice(idb); return { ok: true, proto: PROTO, ...keyStatus(store), device: !!d }; }
    if (name === 'expect') {
      if (typeof a.id !== 'string' || !ID.test(a.id) || !ACTIONS.includes(a.action)) return { ok: false, kind: 'input' };
      if (who.kind === 'trial' && !TRIAL_ACTIONS.includes(a.action)) return { ok: false, kind: 'trial' };
      const job = checkJob(a.action, a.args);
      if (!job) return { ok: false, kind: 'input' };
      for (const [k, v] of jobs) if (now() - v.at > JOB_MS) jobs.delete(k);
      jobs.set(a.id, { who, action: a.action, args: job, at: now() });
      return { ok: true };
    }
    if (name === 'checkAccess') return gh.checkAccess({ key: key(), repo, fetchFn });
    if (name === 'readComments') return gh.readComments({ key: key(), repo, issue: a.issue, fetchFn });
    if (name === 'listRequests') return gh.listRequests({ key: key(), repo, state: a.state, creator: a.creator, per: a.per, fetchFn });
    if (name === 'aiFix' || name === 'aiVoice') {
      let text;
      try { text = JSON.stringify(name === 'aiFix' ? a.pageData : a.voiceData); } catch { return { ok: false, kind: 'shape' }; }
      if (typeof text !== 'string' || text.length > MAX_DATA) return { ok: false, kind: 'shape' };
      const data = JSON.parse(text);
      return name === 'aiFix' ? ai(buildBody(data), text.length, MAX_TOKENS) : ai(buildVoiceBody(data), text.length, VOICE_MAX_TOKENS);
    }
    return { ok: false, kind: 'input' };
  }

  // 工房からの 1 通。戻り 返す物(null なら答えない)
  async function handle(origin, msg) {
    const who = kindOf(origin);
    if (!who || !msg || typeof msg !== 'object' || msg.v !== PROTO || typeof msg.id !== 'string' || !ID.test(msg.id) || typeof msg.op !== 'string') return null;
    if (who.kind === 'trial' && msg.op !== 'hello') {
      const t = await trialAllowed(who.pr);
      if (!t) return { v: PROTO, id: msg.id, out: { ok: false, kind: 'trial' } };
      if (msg.op === 'expect' && msg.args && msg.args.args && msg.args.args.issue !== t.issue) return { v: PROTO, id: msg.id, out: { ok: false, kind: 'trial' } };
      // 試しの工房(AI の書いた物)から読めるのは、その頼みの欄だけ(安全点検 低-2)
      if (msg.op === 'readComments' && !(msg.args && msg.args.issue === t.issue)) return { v: PROTO, id: msg.id, out: { ok: false, kind: 'trial' } };
      if (msg.op === 'listRequests') {
        let lr;
        try { lr = await op(msg.op, msg.args, { ...who, origin }); } catch { lr = { ok: false, kind: 'error' }; }
        if (lr && lr.ok && Array.isArray(lr.list)) lr = { ...lr, list: lr.list.filter((x) => x && x.issue === t.issue) };
        else if (lr && lr.ok) lr = { ok: false, kind: 'trial' };
        return { v: PROTO, id: msg.id, out: lr };
      }
    }
    let out;
    try { out = await op(msg.op, msg.args, { ...who, origin }); } catch { out = { ok: false, kind: 'error' }; }
    return { v: PROTO, id: msg.id, out };
  }

  // 確かめの窓からの 1 通(同じ鍵の窓の住所の中だけ)。戻り { reply?, forward? }
  function fromConfirm(m) {
    if (!m || typeof m !== 'object' || typeof m.id !== 'string' || !ID.test(m.id)) return {};
    const job = jobs.get(m.id);
    if (!job) return {};
    if (m.t === 'ask') return { reply: { t: 'job', id: m.id, who: { kind: job.who.kind, pr: job.who.pr || null }, action: job.action, args: job.args } };
    if (m.t === 'done') { jobs.delete(m.id); return { forward: { origin: job.who.origin, msg: { v: PROTO, job: m.id, out: m.out && typeof m.out === 'object' ? m.out : { ok: false, kind: 'error' } } } }; }
    return {};
  }

  return { handle, fromConfirm, jobs };
}

// 窓で動かす
export function startBridge(win = globalThis.window) {
  const b = makeBridge();
  const ch = new BroadcastChannel(CHANNEL);
  ch.onmessage = (e) => {
    const r = b.fromConfirm(e.data);
    if (r.reply) ch.postMessage(r.reply);
    if (r.forward && win.parent !== win) win.parent.postMessage(r.forward.msg, r.forward.origin);
  };
  win.addEventListener('message', async (e) => {
    if (e.source !== win.parent || win.parent === win) return;
    const out = await b.handle(e.origin, e.data);
    if (out) win.parent.postMessage(out, e.origin);
  });
  // 聞く用意ができた事だけを親に知らせる(中身なし。親の住所はまだ分からないので * 。先に来た頼みが消えないように、親はこれを待つ)
  if (win.parent !== win) win.parent.postMessage({ v: PROTO, ready: true }, '*');
}
