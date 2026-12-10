// 芯: 保存の HTML の「データの所」(ネット版の設計書 N9・3-1・3-2)。ブラウザでも Node でも同じに動く。
// Node だけの部品(Buffer など)・innerHTML・DOMParser・eval・Function は使わない。ファイルにも通信にも触れない。
//
//   makeDataBlock({ site, images, savedAt })
//       site    … サイト(作る画面の中身)
//       images  … { '名前.png': Uint8Array, … }(サイトの絵の名簿にある全部。隠した絵も)
//       savedAt … 保存した日時の文字(省くと今)
//     -> '<script type="application/json" id="nocode-koubou-data">…</script>' の文字
//        (中の `<` は <・U+2028/2029 は \u2028/\u2029 に置きかえてある)
//
//   readSaveHtml(text, { limits, checkImage, size })
//       text        … 保存の HTML の文字
//       limits      … { saveHtmlBytes, imagesTotalBytes, siteBytes, oneBytes, maxSide } の差しかえ。省くと ./net-limits.mjs と芯の数
//       checkImage  … 絵の芯(省くと ./image-core.mjs の checkImage)
//       size        … ファイルの大きさ(file.size)。読む前に断るために使う。省くと文字数で見る
//     -> { ok:true, site, images }   images は { '名前': Uint8Array(撮影情報を外した物) }。site の絵の名簿の 横・縦・バイト・向き は芯の値に直してある
//      | { ok:false, code, message } 全部か無し。1 つでも違えば何も返さない。入力が悪くても投げない
//
//   checkSaveSize(size, limits) -> null | { ok:false, code:'大きすぎる', message }   開く前の大きさだけの確かめ
import { NET_LIMITS } from './net-limits.mjs';
import { checkImage as coreCheckImage, LIMITS as IMAGE_LIMITS } from './image-core.mjs';
import { checkSite } from '../shared/model.mjs';

export const DATA_ID = 'nocode-koubou-data';
export const DATA_MARKER = `<script type="application/json" id="${DATA_ID}">`;
export const FORMAT_NAME = 'nocode-koubou-save';
export const SAVE_VERSION = 1;
export const SITE_BYTES = 5 * 1024 * 1024; // 保存の中身の上限(PC 版の SAVE_LIMIT と同じ 5MB)

const TOP_KEYS = ['形', '版', '保存した日時', 'サイト', '絵'];
const NAME_RE = /^[A-Za-z0-9]{1,12}\.(png|jpg|jpeg|webp|gif)$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;
const B64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const MB = 1024 * 1024;

const MSG = {
  big: (limit) => `ファイルが大きすぎます(${Math.floor(limit / MB)}MB まで)`,
  notMine: 'このファイルは工房で保存した物ではありません',
  broken: 'このファイルはこわれていて開けません',
  newer: '新しい版の工房で保存されたファイルです',
  image: 'ファイルの中の絵が使えない形です',
};
const refuse = (code, message) => ({ ok: false, code, message });

// ---- base64(Buffer・atob に頼らない。厳しく見る) ----
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_INDEX = (() => { const t = new Int16Array(128).fill(-1); for (let i = 0; i < 64; i++) t[B64.charCodeAt(i)] = i; return t; })();

export function toBase64(bytes) {
  const parts = [];
  let chunk = '';
  const n = bytes.length;
  let i = 0;
  for (; i + 2 < n; i += 3) {
    const v = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    chunk += B64[v >> 18] + B64[(v >> 12) & 63] + B64[(v >> 6) & 63] + B64[v & 63];
    if (chunk.length >= 65536) { parts.push(chunk); chunk = ''; }
  }
  if (n - i === 1) {
    const v = bytes[i] << 16;
    chunk += B64[v >> 18] + B64[(v >> 12) & 63] + '==';
  } else if (n - i === 2) {
    const v = (bytes[i] << 16) | (bytes[i + 1] << 8);
    chunk += B64[v >> 18] + B64[(v >> 12) & 63] + B64[(v >> 6) & 63] + '=';
  }
  parts.push(chunk);
  return parts.join('');
}

// 正しい形(4 字ずつ・末尾の = だけ)の文字だけを戻す。違えば null
export function fromBase64(str) {
  if (typeof str !== 'string' || str.length === 0 || str.length % 4 !== 0 || !B64_RE.test(str)) return null;
  let pad = 0;
  if (str.endsWith('==')) pad = 2; else if (str.endsWith('=')) pad = 1;
  const out = new Uint8Array((str.length / 4) * 3 - pad);
  let o = 0;
  for (let i = 0; i < str.length; i += 4) {
    const a = B64_INDEX[str.charCodeAt(i)], b = B64_INDEX[str.charCodeAt(i + 1)];
    const c = str[i + 2] === '=' ? 0 : B64_INDEX[str.charCodeAt(i + 2)];
    const d = str[i + 3] === '=' ? 0 : B64_INDEX[str.charCodeAt(i + 3)];
    const v = (a << 18) | (b << 12) | (c << 6) | d;
    if (o < out.length) out[o++] = v >> 16;
    if (o < out.length) out[o++] = (v >> 8) & 255;
    if (o < out.length) out[o++] = v & 255;
  }
  return out;
}

// ---- 書く ----
export function makeDataBlock({ site, images = {}, savedAt } = {}) {
  const pics = {};
  for (const name of Object.keys(images)) pics[name] = toBase64(images[name]);
  const data = { 形: FORMAT_NAME, 版: SAVE_VERSION, 保存した日時: savedAt ?? new Date().toISOString(), サイト: site, 絵: pics };
  const json = JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return `${DATA_MARKER}${json}</script>`;
}

// ---- 読む ----
function resolveLimits(limits) {
  return {
    saveHtmlBytes: limits?.saveHtmlBytes ?? NET_LIMITS.saveHtmlBytes,
    imagesTotalBytes: limits?.imagesTotalBytes ?? NET_LIMITS.imagesTotalBytes,
    siteBytes: limits?.siteBytes ?? SITE_BYTES,
    oneBytes: limits?.oneBytes ?? IMAGE_LIMITS.oneBytes,
    maxSide: limits?.maxSide ?? IMAGE_LIMITS.maxSide,
  };
}

export function checkSaveSize(size, limits) {
  const L = resolveLimits(limits);
  if (typeof size !== 'number' || !Number.isFinite(size) || size < 0 || size > L.saveHtmlBytes) {
    return refuse('大きすぎる', MSG.big(L.saveHtmlBytes));
  }
  return null;
}

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const utf8Length = (s) => new TextEncoder().encode(s).length;

export function readSaveHtml(text, { limits, checkImage = coreCheckImage, size } = {}) {
  try {
    return readInner(text, { limits, checkImage, size });
  } catch {
    return refuse('こわれている', MSG.broken);
  }
}

function readInner(text, { limits, checkImage, size }) {
  const L = resolveLimits(limits);
  // 1. 大きさ(読む前)。文字数は、バイト数以下なので、文字数が上限を超えれば確実に超えている
  if (size !== undefined) { const r = checkSaveSize(size, limits); if (r) return r; }
  if (typeof text !== 'string') return refuse('こわれている', MSG.broken);
  if (text.length > L.saveHtmlBytes) return refuse('大きすぎる', MSG.big(L.saveHtmlBytes));

  // 2. 印がちょうど 1 つ
  const first = text.indexOf(DATA_MARKER);
  if (first < 0 || text.indexOf(DATA_MARKER, first + 1) >= 0) return refuse('印', MSG.notMine);
  const from = first + DATA_MARKER.length;
  // 小文字にすると長さが変わる字(İ など)で位置がずれるので、小文字にせず、位置のまま探す
  const closeRe = /<\/script/gi; closeRe.lastIndex = from;
  const closeM = closeRe.exec(text);
  const end = closeM ? closeM.index : -1;
  if (end < 0) return refuse('こわれている', MSG.broken);
  const payload = text.slice(from, end);
  if (payload.includes('<')) return refuse('こわれている', MSG.broken); // 書く時に全部置きかえているので、本物には無い

  // 3. JSON と一番上の鍵
  let data;
  try { data = JSON.parse(payload); } catch { return refuse('こわれている', MSG.broken); }
  if (!isPlain(data)) return refuse('こわれている', MSG.broken);
  const keys = Object.keys(data);
  if (keys.length !== TOP_KEYS.length || !TOP_KEYS.every((k) => Object.hasOwn(data, k))) return refuse('こわれている', MSG.broken);
  if (data.形 !== FORMAT_NAME) return refuse('こわれている', MSG.broken);
  if (typeof data.版 === 'number' && Number.isInteger(data.版) && data.版 > SAVE_VERSION) return refuse('新しい版', MSG.newer);
  if (data.版 !== SAVE_VERSION) return refuse('こわれている', MSG.broken);
  if (typeof data.保存した日時 !== 'string' || data.保存した日時.length > 40 || !ISO.test(data.保存した日時) || Number.isNaN(Date.parse(data.保存した日時))) {
    return refuse('こわれている', MSG.broken);
  }

  // 4. サイト(今の形の確かめ+5MB)
  const site = data.サイト;
  if (!isPlain(site)) return refuse('こわれている', MSG.broken);
  const sc = checkSite(site);
  if (sc.新しい版) return refuse('新しい版', MSG.newer);
  if (!sc.ok) return refuse('こわれている', MSG.broken);
  if (utf8Length(JSON.stringify(site)) > L.siteBytes) return refuse('大きすぎる', MSG.big(L.saveHtmlBytes));

  // 5. 絵の名前の並びが、名簿のファイルと同じ組
  const pics = data.絵;
  if (!isPlain(pics)) return refuse('こわれている', MSG.broken);
  const records = Array.isArray(site.絵) ? site.絵 : [];
  const want = records.map((r) => r.ファイル);
  const have = Object.keys(pics);
  if (new Set(want).size !== want.length) return refuse('こわれている', MSG.broken);
  if (have.length !== want.length || !have.every((n) => want.includes(n))) return refuse('こわれている', MSG.broken);
  if (!have.every((n) => NAME_RE.test(n))) return refuse('こわれている', MSG.broken);

  // 6・7. 各絵(戻す前に大きさを見て、大きい物は戻さない)
  const maxChars = Math.ceil(L.oneBytes / 3) * 4;
  let sumChars = 0;
  for (const n of have) {
    const s = pics[n];
    if (typeof s !== 'string' || s.length === 0) return refuse('絵', MSG.image);
    if (s.length > maxChars) return refuse('絵', MSG.image);
    sumChars += s.length;
  }
  if ((sumChars / 4) * 3 > L.imagesTotalBytes + 3 * have.length) return refuse('絵', MSG.image);

  const images = {};
  const fixed = records.map((r) => ({ ...r }));
  let total = 0;
  for (let i = 0; i < fixed.length; i++) {
    const rec = fixed[i];
    const bytes = fromBase64(pics[rec.ファイル]);
    if (!bytes || bytes.length === 0 || bytes.length > L.oneBytes) return refuse('絵', MSG.image);
    const r = checkImage({ bytes, originalName: '', records: [], limits: { oneBytes: L.oneBytes, maxSide: L.maxSide } });
    if (!r || !r.ok) return refuse('絵', MSG.image);
    if (r.record.種類 !== rec.種類) return refuse('絵', MSG.image); // 形が名簿の種類と合わない
    rec.横 = r.record.横; rec.縦 = r.record.縦; rec.バイト = r.data.length; rec.向き = r.record.向き; // ファイルの値を信じない
    images[rec.ファイル] = r.data;
    total += r.data.length;
  }
  if (total > L.imagesTotalBytes) return refuse('絵', MSG.image);

  // 名簿を直した後も、今の形の確かめを通す(芯の値が範囲に入っているか)
  const out = { ...site, 絵: fixed };
  if (!checkSite(out).ok) return refuse('こわれている', MSG.broken);
  return { ok: true, site: out, images };
}
