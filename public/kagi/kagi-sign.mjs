// kagi-sign.mjs : 鍵の窓の署名(設計書_使いながら直すAI 20-7 の 2)。機械/署名.mjs と同じ決まりで署名の行を作る。
// 端末の鍵は取り出せない形(extractable:false)で作り、鍵の窓の IndexedDB にだけ置く。工房の窓からは住所が違うので届かない。
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const b64u = (buf) => { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const loose = (s) => String(s ?? '').replace(/\r\n?/g, '\n');

export const sha256hex = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(String(s))));

// 頼むの中身は「題の指紋:本文の指紋」(題も書きかえられないように。安全点検 低-4)
export async function subjectOf(action, { rest = '', issue, sha, version, title = '' } = {}) {
  const body = await sha256hex(loose(rest).trim());
  if (action === 'request') return `${await sha256hex(String(title ?? '').trim())}:${body}`;
  if (action === 'again') return `${issue}:${body}`;
  if (action === 'merge') return `${issue}:${sha}`;
  if (action === 'close') return `${issue}:close`;
  if (action === 'revert') return `revert:${version}`;
  throw new Error('動きの名前が違います');
}

export const messageOf = (action, repo, subject, t) => `kobo1\n${action}\n${repo}\n${subject}\n${t}`;
export const deviceIdOf = async (jwk) => (await sha256hex(`${jwk.x}.${jwk.y}`)).slice(0, 16);

// 端末の鍵を作る(取り出せない)。戻り { privateKey, publicJwk, id }
export async function makeDeviceKey() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const publicJwk = { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y };
  return { privateKey: pair.privateKey, publicJwk, id: await deviceIdOf(publicJwk) };
}

// 本文(rest)に付ける署名の行を作る
export async function signLine({ privateKey, id, action, repo, rest = '', issue, sha, version, title, now = Date.now() }) {
  if (!/^[0-9a-f]{16}$/.test(String(id))) throw new Error('端末の番号の形が違います');
  const t = Math.floor(now / 1000);
  const subject = await subjectOf(action, { rest, issue, sha, version, title });
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, enc.encode(messageOf(action, repo, subject, t)));
  return `<!-- kobo:sig v=1 d=${id} t=${t} s=${b64u(sig)} -->`;
}

// 本文に署名の行を足した字を返す
export async function signed(text, args) {
  const rest = loose(text).replace(/\s+$/, '');
  return `${rest}\n${await signLine({ ...args, rest })}`;
}
