// 署名.mjs : 押した証し(設計書_使いながら直すAI 20-7 の 2)。鍵の窓が端末ごとの取り出せない鍵で付けた署名を、機械が名簿の公開の鍵で確かめる。
// GitHub の鍵だけを盗んでも、署名が無ければ機械は動かない(頼む・言い直す・全員に入れる・やめる・戻す)。
// 署名の行: <!-- kobo:sig v=1 d=<端末の番号 16 字> t=<秒> s=<署名 base64url> -->(本文のいちばん最後の行)
// 署名する字: kobo1\n<動き>\n<置き場>\n<中身>\n<秒>。中身は動きごとに決まる(subjectOf)。鍵の窓の public/kagi/kagi-sign.mjs と同じ決まり。
import fs from 'node:fs';
import path from 'node:path';
import { webcrypto, createHash } from 'node:crypto';

export const ACTIONS = Object.freeze(['request', 'again', 'merge', 'close', 'revert']);
export const MAX_AGE_SEC = 30 * 60; // 押してから機械が見るまで 30 分まで(古い署名の使い回しを止める)
const SIG_LINE = /\n?<!-- kobo:sig v=1 d=([0-9a-f]{16}) t=(\d{10}) s=([A-Za-z0-9_-]{40,200}) -->\s*$/;

export const sha256hex = (s) => createHash('sha256').update(String(s), 'utf8').digest('hex');
const loose = (s) => String(s ?? '').replace(/\r\n?/g, '\n');

// 本文から署名の行を外す。戻り { rest, d, t, s } か null
export function splitSig(text) {
  const t = loose(text);
  const m = SIG_LINE.exec(t);
  if (!m) return null;
  return { rest: t.slice(0, m.index), d: m[1], t: Number(m[2]), s: m[3] };
}

// 動きごとの「中身」(署名した字の 4 行目)
// 頼むの中身は「題の指紋:本文の指紋」(題も書きかえられないように。安全点検 低-4)
export function subjectOf(action, { rest = '', issue, sha, version, title = '' } = {}) {
  const body = sha256hex(loose(rest).trim());
  if (action === 'request') return `${sha256hex(String(title ?? '').trim())}:${body}`;
  if (action === 'again') return `${issue}:${body}`;
  if (action === 'merge') return `${issue}:${sha}`;
  if (action === 'close') return `${issue}:close`;
  if (action === 'revert') return `revert:${version}`;
  return null;
}

export const messageOf = (action, repo, subject, t) => `kobo1\n${action}\n${repo}\n${subject}\n${t}`;

// 端末の番号: 公開の鍵の x と y から作る(鍵の窓と同じ)
export const deviceIdOf = (jwk) => sha256hex(`${jwk?.x}.${jwk?.y}`).slice(0, 16);

// 名簿(機械/押す人の名簿.json)を読む。形が違う物は使わない
export function loadRoster(root) {
  let j;
  try { j = JSON.parse(fs.readFileSync(path.join(root, '機械', '押す人の名簿.json'), 'utf8')); } catch { return []; }
  const list = Array.isArray(j?.端末) ? j.端末 : [];
  return list.filter((e) => e && e.鍵 && e.鍵.kty === 'EC' && e.鍵.crv === 'P-256' && typeof e.鍵.x === 'string' && typeof e.鍵.y === 'string')
    .map((e) => ({ name: String(e.名前 || ''), jwk: { kty: 'EC', crv: 'P-256', x: e.鍵.x, y: e.鍵.y }, id: deviceIdOf(e.鍵) }));
}

const b64u = (s) => Buffer.from(s, 'base64url');

// 確かめる。戻り { ok, why, device }。maxAge は古さの上限(秒)。前の本文・前の書きこみを確かめ直す時だけ Infinity(時刻は見ず、押した証しだけを見る)
export async function verifySig({ text, action, repo, issue, sha, version, title, roster, now = Date.now(), maxAge = MAX_AGE_SEC }) {
  if (!ACTIONS.includes(action)) return { ok: false, why: 'action' };
  if (typeof repo !== 'string' || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) return { ok: false, why: 'repo' };
  const p = splitSig(text);
  if (!p) return { ok: false, why: 'noSig' };
  const age = Math.floor(now / 1000) - p.t;
  if (age > maxAge || age < -300) return { ok: false, why: 'old' };
  const dev = (roster || []).find((e) => e.id === p.d);
  if (!dev) return { ok: false, why: 'unknownDevice' };
  const subject = subjectOf(action, { rest: p.rest, issue, sha, version, title });
  if (!subject || subject.includes('undefined')) return { ok: false, why: 'subject' };
  try {
    const key = await webcrypto.subtle.importKey('jwk', dev.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const good = await webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64u(p.s), new TextEncoder().encode(messageOf(action, repo, subject, p.t)));
    return good ? { ok: true, why: 'ok', device: dev.name } : { ok: false, why: 'bad' };
  } catch {
    return { ok: false, why: 'bad' };
  }
}

// 同じ押した証しの使い回しを止める(点検 M-3)。頼む・戻すの署名には欄の番号が入らない(押す時はまだ欄が無い)ので、
// 同じ「端末の番号 d と秒 t」を持つ欄のうち、いちばん小さい番号の欄だけを本物とする(人が同じ端末で 1 秒に 2 回押す事は無い)。
// s(署名の字)で比べないのは、ECDSA の署名は同じ中身のまま別の字に作り直せる(s を n-s にする)から。
// 署名は 30 分しか効かないので、見るのは署名の時刻の 5 分前から後に作られた欄だけでよい。読めない時は止める(閉じる側に倒す)
export async function firstUse({ text, issue, gh }) {
  const p = splitSig(text);
  if (!p || !Number.isInteger(issue)) return false;
  const since = new Date((p.t - 300) * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  let list;
  try { list = await gh.issuesCreatedSince(since); } catch { return false; }
  return !list.some((x) => x.number < issue && (() => { const q = splitSig(x.body); return !!q && q.d === p.d && q.t === p.t; })());
}
