// ai-page-data.mjs : AI に渡すページのまとめ(AI チャット欄 設計書 3-1・第 2 稿の直し 8・12。単位 A3)
// DOM に触れない。渡すのは今のページ 1 つの、並び・字・PC の幅の見た目の一部だけ。
// 渡さない物: 絵の中身とファイル名・リンクの行き先・サイトの名前・ほかのページ・保存の番号と日時・前の会話。
// 伏せる字: メール・電話(全角の数字・+81・- や空白入り)・郵便番号・住所の形(都道府県+市区町村)。人の名前は伏せきれない。
// 伏せた字のある物の id は masked に入れる(その物への「文の差しかえ」を断るため)。
// この JS の日本語の名前は Unicode の書き方(\uXXXX)で持つ(工房の決まり)。

export const MAX_CHARS = 20000;
export const MAX_REQUEST = 500;
const TEXT_MAX = 400;
const ALT_MAX = 100;

// サイトの値の日本語の名前
export const K = {
  pages: '\u30da\u30fc\u30b8',
  body: '\u4e2d\u8eab',
  kids: '\u5b50',
  kind: '\u7a2e\u985e',
  text: '\u5b57',
  heading: '\u898b\u51fa\u3057\u306e\u6bb5',
  look: '\u898b\u305f\u76ee',
  fontSize: '\u5b57\u306e\u5927\u304d\u3055',
  fontWeight: '\u5b57\u306e\u592a\u3055',
  lineHeight: '\u884c\u306e\u9ad8\u3055',
  textColor: '\u5b57\u306e\u8272',
  bg: '\u80cc\u666f',
  alt: '\u8aac\u660e',
  q: '\u554f\u3044',
  a: '\u7b54\u3048',
  link: '\u30ea\u30f3\u30af',
};

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const POSTAL = /\u3012\s*\d{3}\s*-?\s*\d{4}|(?<!\d)\d{3}-\d{4}(?!\d)/g;
const PHONE = /(?:\+81[\s-]?\(?|(?<!\d)\(?0)\d(?:[\s\-.()]{0,2}\d){8,9}(?!\d)/g;
const ADDRESS = /(?:\u5317\u6d77\u9053|\u6771\u4eac\u90fd|\u4eac\u90fd\u5e9c|\u5927\u962a\u5e9c|[^\s\u3001\u3002,.!?\u300c\u300d()]{2,3}\u770c)\s*[^\s\u3001\u3002,.!?\u300c\u300d()]{0,20}?[\u5e02\u533a\u753a\u6751\u90e1][^\s\u3001\u3002,.!?\u300c\u300d()]{0,30}/g;

// 都道府県の無い住所(〇〇市/区 のあとに番地の数字)。伏せすぎは安全の側
const ADDRESS2 = /[\u4e00-\u9fff\u3041-\u3096\u30a1-\u30fa]{1,6}[\u5e02\u533a]\s*[^\s\u3001\u3002,.!?\u300c\u300d()]{0,20}?\d{1,4}(?:[-\u2010-\u2015\u2212\u30fc]\d{1,4}){0,3}/g;

const SAFE_ID = /^[A-Za-z0-9_-]{1,40}$/;
const SAFE_HEX = /^#[0-9a-fA-F]{6}$/;
const HEADINGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p'];

// 鍵らしい字が入っているか(空白・改行・見えない字を取ってから見る)。入っていれば、伏せずに送らない(設計書 16-9 の 1・安全点検 中-1)
// 伏せ字は改行や見えない字の所で止まるので、途中で折れた鍵の後ろ半分が残るため
const KEY_LOOSE_GAP = /[\s\u00A0\u200B-\u200F\u2028\u2029\u2060\u3000\uFEFF]/g;
const KEY_HEADS = /kobo1:|github_pat_|sk-ant-|gh[pousr]_[A-Za-z0-9]{20}/;
export function hasKeyLoose(s) {
  return typeof s === 'string' && KEY_HEADS.test(s.normalize('NFKC').replace(KEY_LOOSE_GAP, ''));
}

// 字を伏せる。戻り { text, masked:boolean }
export function maskText(s) {
  if (typeof s !== 'string') return { text: '', masked: false };
  let t = s.normalize('NFKC');
  const before = t;
  t = t.replace(/kobo1:[^\s]*/g, '[key]').replace(/sk-ant-[A-Za-z0-9_-]+/g, '[key]').replace(/github_pat_[A-Za-z0-9_]+|gh[pousr]_[A-Za-z0-9_]+/g, '[key]').replace(EMAIL, '[email]').replace(POSTAL, '[postal]').replace(PHONE, '[phone]').replace(ADDRESS, '[address]').replace(ADDRESS2, '[address]');
  return { text: t, masked: t !== before };
}

function cut(s, max) {
  const a = [...s];
  return a.length > max ? `${a.slice(0, max).join('')}\u2026` : s;
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function findPage(site, pageId) {
  const pages = isObj(site) && Array.isArray(site[K.pages]) ? site[K.pages] : [];
  return pages.find((p) => isObj(p) && p.id === pageId) || null;
}

// ページの物を、親・番号・深さつきで上から順に並べる(深さ 1=中身の箱)
export function listElements(page) {
  const out = [];
  if (!isObj(page) || !isObj(page[K.body])) return out;
  const walk = (el, parent, order, depth) => {
    if (!isObj(el) || depth > 8 || out.length >= 300) return;
    out.push({ el, parent, order, depth });
    const kids = Array.isArray(el[K.kids]) ? el[K.kids] : [];
    kids.forEach((k, i) => walk(k, el.id, i, depth + 1));
  };
  walk(page[K.body], null, 0, 1);
  return out;
}

export function pcLook(el) {
  const look = isObj(el) && isObj(el[K.look]) && isObj(el[K.look].pc) ? el[K.look].pc : {};
  return look;
}

// 戻り { ok:true, data, masked:[id…], chars } か { ok:false, reason:'noPage'|'tooBig'|'emptyRequest' }
export function buildPageData(site, pageId, request) {
  const page = findPage(site, pageId);
  if (!page) return { ok: false, reason: 'noPage' };
  const req = typeof request === 'string' ? request.trim() : '';
  if (!req) return { ok: false, reason: 'emptyRequest' };
  const masked = new Set();
  const take = (id, s, max) => {
    const m = maskText(typeof s === 'string' ? s : '');
    if (m.masked) masked.add(id);
    return cut(m.text, max);
  };
  const items = [];
  for (const { el, parent, order, depth } of listElements(page)) {
    const kind = typeof el[K.kind] === 'string' ? el[K.kind] : 'box';
    const body = isObj(el[K.body]) ? el[K.body] : {};
    if (typeof el.id !== 'string' || !SAFE_ID.test(el.id)) continue;
    const it = { id: el.id, kind, parent, order, depth };
    if (kind === 'text' || kind === 'button') {
      it.text = take(el.id, body[K.text], TEXT_MAX);
      if (kind === 'text') it.heading = HEADINGS.includes(body[K.heading]) ? body[K.heading] : 'p';
      it.link = isObj(body[K.link]);
    } else if (kind === 'image') {
      it.alt = take(el.id, body[K.alt], ALT_MAX);
    } else if (kind === 'qa') {
      it.question = take(el.id, body[K.q], TEXT_MAX);
      it.answer = take(el.id, body[K.a], TEXT_MAX);
    }
    const look = pcLook(el);
    if (Number.isInteger(look[K.fontSize])) it.fontSize = look[K.fontSize];
    if (Number.isInteger(look[K.fontWeight])) it.fontWeight = look[K.fontWeight];
    if (Number.isInteger(look[K.lineHeight])) it.lineHeight = look[K.lineHeight];
    if (typeof look[K.textColor] === 'string' && SAFE_HEX.test(look[K.textColor])) it.textColor = look[K.textColor];
    if (typeof look[K.bg] === 'string' && SAFE_HEX.test(look[K.bg])) it.bgColor = look[K.bg];
    items.push(it);
  }
  const reqText = take('', cut(req, MAX_REQUEST), MAX_REQUEST);
  masked.delete('');
  const data = { request: reqText, width: 'pc', items, masked: [...masked] };
  const chars = JSON.stringify(data).length;
  if (chars > MAX_CHARS) return { ok: false, reason: 'tooBig' };
  return { ok: true, data, masked: [...masked], chars };
}
