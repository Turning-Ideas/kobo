// fuda-check.mjs : 起動の時の確かめ(ネット版)。設計書(ネット版)6-4 の N16・4-7 の 3・4・7・2-4 の止まる画面。
// 置き場の札(CSP など)が効いているかを、工房自身が起動の時に見る。画面(止まる画面の絵と字)は N17。
//
//   await checkStartup({ expectedOrigin, origin, isTop, path, fetchFn, sagyou })
//     expectedOrigin … 作る時に決めた出どころ(`--出どころ`。作る道具 N21a が入れる)。省くと出どころは見ない扱いにはせず「出どころ」で止める
//     origin         … いまの出どころ(省くと location.origin)
//     isTop          … 自分がいちばん上の窓か(省くと window.top === window.self)
//     path           … 自分の道(省くと location.pathname)
//     fetchFn        … 同じ出どころへの HEAD(試験で差しかえる。省くと fetch)
//     sagyou         … 作業中の倉庫(isAvailable() を持つ物)
//   戻り:
//     { ok:true, 見た:[ '埋め込み','出どころ','札','倉庫' ] }
//     { ok:false, 理由, 正しい住所?, 詳しく, 保存を出せる }
//       理由   … '埋め込み' | '出どころ' | '札' | '倉庫'(上から順に見て、最初に当たった物)
//       正しい住所 … 理由が '出どころ' の時、渡された住所(expectedOrigin + '/')
//       詳しく … どこが合わなかったか(確かめる人向けの短い字。画面には出さなくてよい)
//       保存を出せる … 止まる画面に「保存(HTML)」を出してよいか。'埋め込み' だけ偽(埋め込んだ側に押させない。作業中の倉庫に物があるかは画面が見る)
//   例外は投げない。HEAD が失敗(つながらない・200 でない)も「札が効いていない」として止める(札を確かめられないまま進まない)。
//
// 札の見方(4-3): 返事の Content-Security-Policy を見る。
//   工房(自分の道): 1 つだけ・script-src が 'self' だけ・default-src 'self'・connect-src 'self'・frame-ancestors 'none'・object-src 'none'・
//                   'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' * http: https: data: blob: を script-src と default-src に持たない
//   窓(/canvas.html): 1 つだけ・script-src が 'sha256-…' 1 つだけ・default-src 'none'・connect-src 'none'・frame-ancestors 'self'・
//                   sandbox が allow-scripts だけ
// 外へは送らない。送るのは同じ出どころ(相対の道)への HEAD 2 回だけ。

import { ENDPOINT } from './ai-call.mjs';
import { API as GH_API } from './gh-call.mjs'; // 大きい直し(設計書_使いながら直すAI 14 章): 編集画面の道だけ GitHub の送り先(gh-call.mjs の API)も足す

export const 理由 = Object.freeze({ 埋め込み: '埋め込み', 出どころ: '出どころ', 札: '札', 倉庫: '倉庫' });

const SHA = /^'sha256-[A-Za-z0-9+/]{43}='$/;
const BAD_SRC = /'unsafe-inline'|'unsafe-eval'|'wasm-unsafe-eval'|'unsafe-hashes'|'strict-dynamic'|^\*$|^https?:|^data:|^blob:|^wss?:|^\*\./i;

// 1 つの札(字)を { 名前: [値…] } にする。同じ名前が 2 回出たら null(2 つ目は効かない。曖昧にしない)
export function parsePolicy(text) {
  const out = {};
  for (const part of String(text).split(';')) {
    const toks = part.trim().split(/\s+/).filter(Boolean);
    if (!toks.length) continue;
    const name = toks[0].toLowerCase();
    if (Object.prototype.hasOwnProperty.call(out, name)) return null;
    out[name] = toks.slice(1);
  }
  return out;
}

// AI の欄(AI チャット欄 4-3・単位 A8): 編集画面の道だけ、送り先を Anthropic の 1 つ(ai-call.mjs の ENDPOINT)だけ足してよい
export const AI_PATHS = Object.freeze(['/v4/', '/v4/index.html', '/v4']);
export const kindForPath = (p) => (AI_PATHS.includes(p) ? 'kobo-ai' : 'kobo');

const only = (arr, ...want) => Array.isArray(arr) && arr.length === want.length && want.every((w, i) => arr[i] === w);

// 返事の札の字 → { ok, 詳しく }。種類は 'kobo'(工房)・'kobo-ai'(工房の編集画面。connect-src が self と AI の送り先のちょうど 2 つ)か 'mado'(窓)
export function judgePolicy(headerText, kind) {
  if (typeof headerText !== 'string' || !headerText.trim()) return { ok: false, 詳しく: '札が無い' };
  // 置き場が同じ名前の札を「, 」でつなぐことがある。2 つの札が重なると両方が効くので、1 つだけを求める
  if (headerText.includes(',')) return { ok: false, 詳しく: '札が 2 つ重なっている' };
  const p = parsePolicy(headerText);
  if (!p) return { ok: false, 詳しく: '同じ項目が 2 回ある' };
  if (kind === 'kobo' || kind === 'kobo-ai') {
    if (!only(p['script-src'], "'self'")) return { ok: false, 詳しく: 'script-src が self だけではない' };
    if (!only(p['default-src'], "'self'")) return { ok: false, 詳しく: 'default-src が self ではない' };
    if (kind === 'kobo' && !only(p['connect-src'], "'self'")) return { ok: false, 詳しく: 'connect-src が self ではない' };
    if (kind === 'kobo-ai' && !only(p['connect-src'], "'self'", ENDPOINT, GH_API)) return { ok: false, 詳しく: 'connect-src が self と AI の送り先と GitHub だけではない' };
    if (!only(p['frame-ancestors'], "'none'")) return { ok: false, 詳しく: 'frame-ancestors が none ではない' };
    if (!only(p['object-src'], "'none'")) return { ok: false, 詳しく: 'object-src が none ではない' };
    if (!only(p['frame-src'], "'self'")) return { ok: false, 詳しく: 'frame-src が self ではない' };
    if (!only(p['base-uri'], "'none'")) return { ok: false, 詳しく: 'base-uri が none ではない' };
    if (!only(p['form-action'], "'none'")) return { ok: false, 詳しく: 'form-action が none ではない' };
    if ((p['script-src'] || []).concat(p['default-src'] || []).some((t) => BAD_SRC.test(t))) return { ok: false, 詳しく: '許してはいけない書き方がある' };
    return { ok: true, 詳しく: '' };
  }
  if (!Array.isArray(p['script-src']) || p['script-src'].length !== 1 || !SHA.test(p['script-src'][0])) return { ok: false, 詳しく: 'script-src が指紋 1 つだけではない' };
  if (!only(p['default-src'], "'none'")) return { ok: false, 詳しく: 'default-src が none ではない' };
  if (!only(p['connect-src'], "'none'")) return { ok: false, 詳しく: 'connect-src が none ではない' };
  if (!only(p['frame-ancestors'], "'self'")) return { ok: false, 詳しく: 'frame-ancestors が self ではない' };
  if (!only(p['img-src'], 'blob:')) return { ok: false, 詳しく: 'img-src が blob: だけではない' };
  if (!only(p['style-src'], "'self'")) return { ok: false, 詳しく: 'style-src が self だけではない' };
  if (!only(p['sandbox'], 'allow-scripts')) return { ok: false, 詳しく: 'sandbox が allow-scripts だけではない' };
  return { ok: true, 詳しく: '' };
}

function headerOf(res, name) {
  try { const v = res && res.headers && typeof res.headers.get === 'function' ? res.headers.get(name) : null; return typeof v === 'string' ? v : null; } catch { return null; }
}

export async function checkStartup({ expectedOrigin, origin, isTop, path, fetchFn: fetchOpt, sagyou } = {}) {
  // 呼ぶ所は道を字で書く(bat.test の B6 が public/net の道を見る。ミスの記録 N16)
  const fetchFn = (...a) => (fetchOpt ?? globalThis.fetch)(...a);
  const here = origin ?? globalThis.location?.origin;
  const top = isTop ?? (globalThis.window ? globalThis.window.top === globalThis.window.self : true);
  const ownPath = typeof path === 'string' ? path : globalThis.location?.pathname;
  const seen = [];

  // 1. 埋め込み(ほかのサイトの中に入れられていないか)
  if (top !== true) return { ok: false, 理由: 理由.埋め込み, 詳しく: '自分がいちばん上の窓ではない', 保存を出せる: false };
  seen.push(理由.埋め込み);

  // 2. 出どころ(作る時の住所と同じか)
  if (typeof expectedOrigin !== 'string' || !expectedOrigin || typeof here !== 'string' || here !== expectedOrigin) {
    return { ok: false, 理由: 理由.出どころ, 正しい住所: typeof expectedOrigin === 'string' && expectedOrigin ? `${expectedOrigin}/` : null, 詳しく: '出どころが作る時の物と違う', 保存を出せる: true };
  }
  seen.push(理由.出どころ);

  // 3. 札(工房の札と窓の札)。同じ出どころへの HEAD だけ
  const stop = (詳しく) => ({ ok: false, 理由: 理由.札, 詳しく, 保存を出せる: true });
  if (typeof ownPath !== 'string' || !ownPath.startsWith('/') || ownPath.startsWith('//')) return stop('自分の道が分からない');
  let own; let win;
  try { own = await fetchFn(`/${ownPath.slice(1)}`, { method: 'HEAD', cache: 'no-store' }); } catch { return stop('工房の札を確かめられない'); }
  if (!own || !own.ok) return stop('工房の札を確かめられない');
  const a = judgePolicy(headerOf(own, 'content-security-policy'), kindForPath(`/${ownPath.slice(1)}`));
  if (!a.ok) return stop(`工房の札: ${a.詳しく}`);
  try { win = await fetchFn('/canvas.html', { method: 'HEAD', cache: 'no-store' }); } catch { return stop('窓の札を確かめられない'); }
  if (!win || !win.ok) return stop('窓の札を確かめられない');
  const b = judgePolicy(headerOf(win, 'content-security-policy'), 'mado');
  if (!b.ok) return stop(`窓の札: ${b.詳しく}`);
  seen.push(理由.札);

  // 4. 倉庫(作業中の倉庫が開けるか)
  let usable = false;
  try { usable = !!sagyou && (await sagyou.isAvailable()) === true; } catch { usable = false; }
  if (!usable) return { ok: false, 理由: 理由.倉庫, 詳しく: '作業中の倉庫が開けない', 保存を出せる: true };
  seen.push(理由.倉庫);

  return { ok: true, 見た: seen };
}
