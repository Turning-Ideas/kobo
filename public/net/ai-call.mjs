// ai-call.mjs : Anthropic への送り(AI チャット欄 設計書 3-5・2-6・第 2 稿の直し 2・9・10。単位 A5)
// ブラウザの fetch で 1 回だけ送る(自動の送り直しはしない=お金を守る)。送り口 fetchFn は差しかえられる(試験用)。
// 送る住所は ENDPOINT の 1 つだけ。この住所はこのファイルの中だけに書く(ZIP の確かめる道具が見る)。
// 誤りの時は、状態の番号と error.type だけを返す。Anthropic の説明の文(英語)は返さない(鍵や中身が入る恐れを消す)。
// thinking・temperature・top_p・top_k は送らない(Sonnet 5.5 は adaptive が既定。effort だけで深さを決める)。

import { SCHEMA } from './ai-schema.mjs';
import { SYSTEM_TEXT } from './ai-prompt.mjs';
import { MAX_TOKENS } from './ai-budget.mjs';

export const ENDPOINT = 'https://api.anthropic.com/v1/messages';
export const MODEL = 'claude-sonnet-5-5';
export const API_VERSION = '2023-06-01';
export const EFFORT = 'low';
export const TIMEOUT_MS = 60000;

// 送る本文(鍵は入らない)。system は毎回同じ字
export function buildBody(pageData) {
  return {
    model: MODEL,
    max_tokens: MAX_TOKENS,
    system: [{ type: 'text', text: SYSTEM_TEXT, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: JSON.stringify(pageData) }],
    output_config: { effort: EFFORT, format: { type: 'json_schema', schema: SCHEMA } },
  };
}

function kindOf(status) {
  if (status === 401) return 'auth';
  if (status === 403) return 'forbidden';
  if (status === 429) return 'busy';
  if (status === 529 || status >= 500) return 'overloaded';
  return 'rejected';
}

const TYPE = /^[a-z_]{1,40}$/;

// 戻り { ok:true, body, usage } か { ok:false, kind, status, errorType }
// kind = auth | forbidden | busy | overloaded | rejected | offline | timeout | shape
export async function askAI({ key, pageData, request, fetchFn = globalThis.fetch, signal, endpoint = ENDPOINT, timeoutMs = TIMEOUT_MS } = {}) {
  if (typeof key !== 'string' || !key || typeof fetchFn !== 'function') return { ok: false, kind: 'auth', status: 0, errorType: '' };
  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, timeoutMs);
  const onOuter = () => ctl.abort();
  if (signal) { if (signal.aborted) ctl.abort(); else signal.addEventListener('abort', onOuter, { once: true }); }
  let res;
  try {
    res = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': API_VERSION,
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify(request && typeof request === 'object' ? request : buildBody(pageData)),
      signal: ctl.signal,
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });
  } catch {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onOuter);
    return { ok: false, kind: timedOut ? 'timeout' : 'offline', status: 0, errorType: '' };
  }
  let body = null;
  try { body = await res.json(); } catch { body = null; }
  clearTimeout(timer);
  if (signal) signal.removeEventListener('abort', onOuter);
  if (timedOut && !body) return { ok: false, kind: 'timeout', status: 0, errorType: '' };
  if (!res.ok) {
    const t = body && body.error && typeof body.error.type === 'string' && TYPE.test(body.error.type) ? body.error.type : '';
    return { ok: false, kind: kindOf(res.status), status: res.status, errorType: t };
  }
  if (!body || typeof body !== 'object') return { ok: false, kind: 'shape', status: res.status, errorType: '' };
  return { ok: true, body, usage: body.usage && typeof body.usage === 'object' ? body.usage : {} };
}
