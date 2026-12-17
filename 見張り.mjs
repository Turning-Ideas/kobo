// 守りの見張り(設計書(使いながら直す AI) の 4-2・10 章・12 章。決定事項 2026-12-10 / 12)
// AI(GitHub の機械の中の Claude)が作った「大きい直し」が、変えてよい所(段 1)だけを変えたかを見る。
//   段 1 で変えてよい物: public/v4/ の下の .css / public/templates/<名前>/site.json / public/templates/<名前>/見本.png
//                        / public/shared/hajime.mjs(初めの見た目。設計書 17 章。public/shared/ のほかの物は外のまま)
//   hajime.mjs: 字が「決まった 1 行目+export default +JSON(決まった並べ方)+;+LF 1 つ」と全部一致し、
//               11 項目が表の中・読める濃さの差・見出しの順を守る物だけ通す(checkHajimeText。BOM・CR は落とす)。
//               作り手の申し出(--作り手)でも、hajime.mjs の形だけは同じように見る(消す時は見ない)。
//   変えてよいのは「今ある物を直す」だけ(足す・消す・名前を変えるは段 1 の外)。
//   1 回の上限: ファイル 10 個・500 行(足した行+消した行)。見本.png は 200KB まで。
//   CSS: @import・外を指す url(・content: の字・expression( などを「増やす」と落とす(前からある物は数えない)。
//   site.json: JSON として読めて、サイトの形の確かめ(public/shared/model.mjs の checkSite)を通り、外の URL が 0 件。
// 使い方(機械 ② から。この見張りは必ず本物の側=main の版を使う):
//   node 見張り.mjs --基 <main の版> --先 <申し出の版> [--作り手]   … 通れば 0、落ちれば 1。理由を 1 行ずつ出す
//   --作り手: 作り手の一覧の人の申し出(15-5 の 4)。段 1 の外も通し、機械と守りを変える時は「持ち主の印が要る」と出す
// 中の決まりは checkChange() にまとめた(試験は tests/mihari.test.mjs)。プログラムは動かさない(申し出の中身は字として読むだけ)。

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const LIMITS = Object.freeze({ files: 10, lines: 500, pngBytes: 200 * 1024 });

const CSS_OK = /^public\/v4\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.css$/;
const TPL_JSON = /^public\/templates\/[a-z0-9-]+\/site\.json$/;
const TPL_PNG = /^public\/templates\/[a-z0-9-]+\/見本\.png$/;
export const HAJIME_PATH = 'public/shared/hajime.mjs';

// 段 1 の中か(いけない所を先に見る)
export function kindOf(p) {
  if (typeof p !== 'string' || p.includes('..') || p.includes('\\')) return null;
  if (p === HAJIME_PATH) return 'hajime'; // 道が字で全部一致する 1 つだけ。shared の外しより先に見る(17-3)
  if (/^public\/(net|core|shared)\//.test(p)) return null;
  if (CSS_OK.test(p)) return 'css';
  if (TPL_JSON.test(p)) return 'json';
  if (TPL_PNG.test(p)) return 'png';
  return null;
}

// タブ・改行・改ページ以外の制御の字と、UTF-8 として読めなかった所(U+FFFD)
const BAD_TEXT = /[\u0000-\u0008\u000b\u000e-\u001f\u007f�]/;

// CSS の危ない形。「前にあった、まったく同じ字」でない物は全部落とす(数でなく字そのもので比べる。15-5 の 7)
// どの形も、値の終わり(; } ) まで)を含めて取り出す。同じ数のまま行き先や字を入れかえても見つかる
const CSS_BAD = [
  ['@import', /@import\b[^;]*/gi],
  ['外を指す url(', /url\(\s*['"]?\s*(?!data:image\/)(?:[a-z][a-z0-9+.-]*:|\/\/)[^)]*\)?/gi],
  ['content: の字', /(?:^|[;{\s])content\s*:\s*(?!\s*(?:none|normal|""|''|"\s*"|'\s*')\s*[;}])[^;}]*/gim],
  ['expression(', /expression\s*\(/gi],
  ['behavior:', /behavior\s*:/gi],
  ['-moz-binding', /-moz-binding/gi],
  ['javascript:', /javascript\s*:/gi],
  ['\\ の書き方(字をかくす)', /\\[0-9a-f]{1,6}/gi],
];
const hitsOf = (re, s) => (String(s || '').match(re) || []).map((x) => x.replace(/\s+/g, ' ').trim().toLowerCase());
// after の当たりのうち、before に同じ字が無い物(同じ字は、before にある数まで許す)
function newHits(re, before, after) {
  const left = new Map();
  for (const h of hitsOf(re, before)) left.set(h, (left.get(h) || 0) + 1);
  const out = [];
  for (const h of hitsOf(re, after)) { const n = left.get(h) || 0; if (n > 0) left.set(h, n - 1); else out.push(h); }
  return out;
}

// 作り手の形(15-5 の 4): 段 1 の外も通すが、機械と守りを変える物は「持ち主の印」が要る
// 機械が鍵を持ったまま読みこむ物(gh-call・model)・試しの工房を作る道具・確かめの道具も入れる(安全点検 中-3)
const OWNER_ONLY = [/^\.github\//, /^置き場の型\//, /^機械\//, /^見張り\.mjs$/, /^CLAUDE\.md$/,
  /^public\/net\/gh-call\.mjs$/, /^public\/shared\/model\.mjs$/, /^ネット用に作る\.mjs$/, /^ネット用を確かめる\.mjs$/, /^戻す機械\.mjs$/, /^版の道具\.mjs$/,
  /^確かめる\.mjs$/, /^tests\//, /^package(-lock)?\.json$/, /^\.npmrc$/, /(^|\/)\.gitattributes$/,
  // 段「全部」の安全点検 3: 試しの工房を作る job(Cloudflare の鍵がある)が読みこむ物・CSP の札・配る名簿・版の道具
  /^public\/net\/(fuda-check|ai-call|ai-schema|ai-prompt|ai-budget)\.mjs$/, /^public\/net\/_headers\.tmpl$/, /^public\/net\/名簿\.json$/, /^public\/fonts\/名簿\.json$/, // 字の形の名簿(設計書 第 4 版 書き戻し 2 の 10-3)も配る名簿
  /^public\/core\/(zip|strip-meta)\.mjs$/, /^外に出さない言葉\.mjs$/, /^版を残す\.mjs$/, /^前の版に戻す\.mjs$/, /^版の一覧\.md$/,
  // 安全点検 6: git の決まりと Claude の設定
  /(^|\/)\.gitmodules$/, /(^|\/)\.gitignore$/, /^\.claude\//,
  // 安全点検 N1: どの階層でも、Claude の決まり・MCP・Cloudflare の動く物と札
  /(^|\/)CLAUDE(\.local)?\.md$/, /(^|\/)\.mcp\.json$/, /^functions\//, /(^|\/)_worker\.js$/, /(^|\/)_(headers|redirects)$/,
  // 鍵の窓(設計書_使いながら直すAI 20 章): 鍵の窓の中身と、鍵の窓が読む物・鍵と札にかかわる物は、AI には変えられない
  /^public\/kagi\//, /^public\/net\/(gh-key|ai-key|kobo-key|kagi-client|ai-page-data|ai-voice-schema|ai-voice-prompt|gh-config)\.mjs$/, /^public\/net\/wipe-old\.js$/];
export function ownerOnly(p) { return typeof p === 'string' && OWNER_ONLY.some((re) => re.test(p)); }

// site.json の中の外の URL を数える(字の中のどこでも)
function externalUrls(value, out = []) {
  if (typeof value === 'string') { if (/(?:https?:|javascript:|data:|\/\/)/i.test(value)) out.push(value.slice(0, 60)); }
  else if (Array.isArray(value)) for (const v of value) externalUrls(v, out);
  else if (value && typeof value === 'object') for (const k of Object.keys(value)) { externalUrls(k, out); externalUrls(value[k], out); }
  return out;
}

// ---- 初めの見た目 hajime.mjs の決まり(設計書 17-2・17-3) ----
// 決まり 1 つずつを関数にした(試験 tests/mihari.test.mjs の U17 が、1 つずつ外すと、すり抜けの例が通る事を確かめる)。
// 形の決まりは「ゆるく読んだ字」(BOM を外し、CR LF を LF にした字)で見る。BOM と CR は、それぞれ専用の決まりだけが落とす。
export const HAJIME_HEADER = '// 初めの見た目(設計書_使いながら直すAI 17 章)。この形のまま、値だけを表の中で直す。形を変えると見張りが落とす。';
export const HAJIME_KEYS = Object.freeze(['本文の字の大きさ', '本文の行の高さ', '字の色', '地の色', '見出し1の大きさ', '見出し2の大きさ', '見出し3の大きさ',
  'ボタンの字の大きさ', 'ボタンの色', 'ボタンの字の色', 'ボタンの丸み']);
const HEX6 = /^#[0-9a-f]{6}$/;
const intIn = (a, b) => (v) => Number.isInteger(v) && v >= a && v <= b;
const isColor = (v) => typeof v === 'string' && HEX6.test(v);
export const HAJIME_RANGES = Object.freeze({
  本文の字の大きさ: intIn(12, 32),
  本文の行の高さ: (v) => typeof v === 'number' && v >= 1 && v <= 2.5 && /^[12](?:\.\d{1,2})?$/.test(String(v)),
  字の色: isColor, 地の色: isColor,
  見出し1の大きさ: intIn(14, 96), 見出し2の大きさ: intIn(14, 96), 見出し3の大きさ: intIn(14, 96),
  ボタンの字の大きさ: intIn(12, 40),
  ボタンの色: isColor, ボタンの字の色: isColor,
  ボタンの丸み: intIn(0, 40),
});
function luminance(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const loose = (t) => String(t).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
const EXPORT = 'export default ';
const lineEnd = (s) => s.indexOf('\n');
// 1 行目のあと・export default のあと・終わりの「;」と改行の前の字(JSON の所)。形が合わなければ null
function middleOf(t) {
  const s = loose(t);
  const i = lineEnd(s);
  const body = i < 0 ? '' : s.slice(i + 1);
  return body.startsWith(EXPORT) && body.endsWith(';\n') ? body.slice(EXPORT.length, -2) : null;
}
function parsed(t) {
  const m = middleOf(t);
  if (m === null) return undefined;
  try { return JSON.parse(m); } catch { return undefined; }
}
const plainObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const okValues = (o) => plainObj(o) && HAJIME_KEYS.every((k) => own(o, k) && HAJIME_RANGES[k](o[k]));

function ruleHeader(t) {
  const s = loose(t);
  const i = lineEnd(s);
  return i >= 0 && s.slice(0, i) === HAJIME_HEADER ? null : '1 行目が決まりの字と違います';
}
function ruleExport(t) {
  const s = loose(t);
  const i = lineEnd(s);
  return i >= 0 && s.slice(i + 1).startsWith(EXPORT) ? null : '2 行目が export default で始まっていません';
}
function ruleEnd(t) {
  const s = loose(t);
  return s.endsWith(';\n') && !s.endsWith('\n;\n') ? null : '終わりが「;」と改行 1 つではありません';
}
function ruleJson(t) {
  return middleOf(t) !== null && parsed(t) === undefined ? '中身が JSON として読めません' : null;
}
function ruleCanon(t) {
  const o = parsed(t);
  return o === undefined || middleOf(t) === JSON.stringify(o, null, 2) ? null : 'JSON の書き方が決まった並べ方(2 字下げ・\\u なし・同じ項目なし・指数なし)と違います';
}
function ruleKeys(t) {
  const o = parsed(t);
  return o === undefined || (plainObj(o) && JSON.stringify(Object.keys(o)) === JSON.stringify(HAJIME_KEYS)) ? null : '項目が決まりの 11 個(名前と順)と違います';
}
function ruleRanges(t) {
  const o = parsed(t);
  if (!plainObj(o)) return null;
  const bad = HAJIME_KEYS.filter((k) => own(o, k) && !HAJIME_RANGES[k](o[k]));
  return bad.length ? `値が表の外です(${bad.join('・')})` : null;
}
// 読める濃さの組と、いちばん小さい差。render.mjs の HAJIME_PAIRS と同じ表(tests/hajime.test.mjs の HJ-4 が見る)
export const HAJIME_PAIRS = Object.freeze([
  Object.freeze([Object.freeze(['字の色', '地の色']), 4.5]),
  Object.freeze([Object.freeze(['ボタンの字の色', 'ボタンの色']), 4.5]),
  Object.freeze([Object.freeze(['ボタンの色', '地の色']), 3]),
]);
const pairRule = (i) => {
  const [[a, b], min] = HAJIME_PAIRS[i];
  const msg = `${a}と${b}の濃さの差が ${min}:1 より小さいです`;
  return (t) => {
    const o = parsed(t);
    return !okValues(o) || contrastRatio(o[a], o[b]) >= min ? null : msg;
  };
};
function ruleHeads(t) {
  const o = parsed(t);
  return !okValues(o) || (o.見出し1の大きさ >= o.見出し2の大きさ && o.見出し2の大きさ >= o.見出し3の大きさ) ? null : '見出しの大きさが 見出し1 >= 見出し2 >= 見出し3 の順になっていません';
}
// [名前, 決まり(字 -> 落ちる理由 | null)]
export const HAJIME_RULES = Object.freeze([
  ['BOM', (t) => (String(t).startsWith('\uFEFF') ? 'BOM が付いています' : null)],
  ['LF だけ', (t) => (String(t).includes('\r') ? '改行に CR があります(LF だけ)' : null)],
  ['1 行目', ruleHeader],
  ['export default', ruleExport],
  ['終わり', ruleEnd],
  ['JSON', ruleJson],
  ['並べ方', ruleCanon],
  ['項目', ruleKeys],
  ['値の範囲', ruleRanges],
  ['字と地', pairRule(0)],
  ['ボタンの字とボタン', pairRule(1)],
  ['ボタンと地', pairRule(2)],
  ['見出しの順', ruleHeads],
]);
/** hajime.mjs の字を見る。skip は試験だけが使う(決まりを 1 つ外す) @returns {string[]} 落ちる理由 */
export function checkHajimeText(text, { skip = null } = {}) {
  if (typeof text !== 'string') return ['字として読めません'];
  const out = [];
  for (const [name, rule] of HAJIME_RULES) {
    if (name === skip) continue;
    const r = rule(text);
    if (r) out.push(r);
  }
  return out;
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * @param {{ files: Array<{ path: string, status: string, added?: number, removed?: number, before?: string|Buffer, after?: string|Buffer }> }} change
 * @param {{ checkSite?: (site: any) => { ok: boolean, errors?: any[] } }} [opt]
 * @returns {{ ok: boolean, reasons: string[] }}
 */
export function checkChange(change, opt = {}) {
  const reasons = [];
  const files = Array.isArray(change?.files) ? change.files : [];
  if (!files.length) reasons.push('変えたファイルがありません');
  if (opt.mode === 'maker') {
    // 作り手の申し出: 大きさの上限も段 1 も見ない。道の形と hajime.mjs の形だけ見て、持ち主の印が要るかを返す(試験は ③、試しの工房は ④ が見る)
    let bad = 0;
    for (const f of files) if (typeof f?.path !== 'string' || !f.path || f.path.includes('..') || f.path.includes('\\') || f.path.startsWith('/')) bad++;
    if (bad) reasons.push(`道の形がおかしい物が ${bad} 個あります`);
    // hajime.mjs だけは作り手の申し出でも形を見る(③ が必ず通す確かめになっていなくても、壊れた形を ② の main のコードで止める)
    for (const f of files) {
      if (f?.path !== HAJIME_PATH || String(f.status || '').startsWith('D')) continue;
      for (const x of checkHajimeText(typeof f.after === 'string' ? f.after : undefined)) reasons.push(`${HAJIME_PATH}: ${x}`);
    }
    // hajime.mjs を消す・名前を変える時は、持ち主の印が要る(消すと render.mjs の読みこみが失敗し、工房が止まるため。安全点検 低-2)
    const goneHajime = files.some((f) => f?.path === HAJIME_PATH && /^[DR]/.test(String(f.status || '')));
    const needOwner = goneHajime || files.some((f) => ownerOnly(f?.path));
    return { ok: reasons.length === 0, reasons, needOwner };
  }
  if (opt.mode === 'all') return checkAll(files, opt, reasons);
  if (files.length > LIMITS.files) reasons.push(`変えたファイルが多すぎます(${files.length} 個。${LIMITS.files} 個まで)`);
  let lines = 0;
  let outside = 0;
  for (const f of files) {
    const p = f?.path;
    const kind = kindOf(p);
    // 段 1 の外の道は、理由の字に出さない(申し出の道に @ などを入れて人を呼べないように。15-5 の 7)
    if (!kind) { outside++; continue; }
    if (f.status !== 'M') { reasons.push(`${p}: 足す・消す・名前を変えるは段 1 の外です(直すだけ)`); continue; }
    lines += checkStage1File(f, kind, opt, reasons);
  }
  if (outside) reasons.unshift(`段 1 で変えてよい所の外の物が ${outside} 個あります`);
  if (lines > LIMITS.lines) reasons.push(`変えた行が多すぎます(${lines} 行。${LIMITS.lines} 行まで)`);
  return { ok: reasons.length === 0, reasons, needOwner: false };
}

// 段「全部」(設計書_使いながら直すAI 19・20 章): 機械と守り(OWNER_ONLY)は落とす。段 1 の物は今までの確かめ。ほかは自動の道(鍵は鍵の窓にあるので、持ち主の道は無い。needOwner はいつも false)
export const LIMITS_ALL = Object.freeze({ files: 100, lines: 10000 });
const badPath = (p) => typeof p !== 'string' || !p || p.includes('..') || p.includes('\\') || p.startsWith('/') || /^[A-Za-z]:/.test(p) || p.includes('\0');
function checkAll(files, opt, reasons) {
  if (files.length > LIMITS_ALL.files) reasons.push(`変えたファイルが多すぎます(${files.length} 個。${LIMITS_ALL.files} 個まで)`);
  let lines = 0;
  let bad = 0;
  let guard = 0;
  let odd = 0;
  const needOwner = false;
  for (const f of files) {
    const p = f?.path;
    if (badPath(p)) { bad++; continue; }
    // 機械と守りの道も、理由の字には出さない(数だけ)
    if (guarded(p)) { guard++; continue; }
    if (f.mode !== undefined && !/^100(644|755)$/.test(String(f.mode)) && !String(f.status || '').startsWith('D')) { odd++; continue; }
    const kind = kindOf(p);
    if (kind && f.status === 'M') { lines += checkStage1File(f, kind, opt, reasons); continue; }
    lines += (Number(f.added) || 0) + (Number(f.removed) || 0);
  }
  if (odd) reasons.unshift(`ふつうのファイルでない物(近道・下の置き場)が ${odd} 個あります`);
  if (bad) reasons.unshift(`道の形がおかしい物が ${bad} 個あります`);
  if (guard) reasons.unshift(`機械と守りの物が ${guard} 個あります(AI では変えられません)`);
  if (lines > LIMITS_ALL.lines) reasons.push(`変えた行が多すぎます(${lines} 行。${LIMITS_ALL.lines} 行まで)`);
  return { ok: reasons.length === 0, reasons, needOwner: reasons.length === 0 && needOwner };
}

// 試しの工房に重ねてよい物: 持ち主の物の外を、足す・直すだけ(設計書_使いながら直すAI 20-3)。
// 鍵は鍵の窓(別の住所)にだけあり、試しを作る job は秘密を持たない(20-7 の 1)。持ち主の物・.git・node_modules・.env・近道は重ねない
export function overlayOk(f) {
  if (!f || !['M', 'A'].includes(f.status) || badPath(f.path) || f.after === undefined) return false;
  if (f.mode !== undefined && !/^100(644|755)$/.test(String(f.mode))) return false;
  return !guarded(f.path);
}
// 試しの工房から消してよい物: 持ち主の物の外の、消す直しだけ(全員に入る物と同じに見せる。安全点検 低-5)
export function overlayDelOk(f) {
  return !!f && String(f.status || '').startsWith('D') && !badPath(f.path) && !guarded(f.path);
}
const guarded = (p) => ownerOnly(p) || /(^|\/)\.git(\/|$)/.test(p) || /(^|\/)node_modules\//.test(p) || /(^|\/)\.env/.test(p);

// 段 1 の物 1 つの確かめ。数えた行を返す
function checkStage1File(f, kind, opt, reasons) {
  const p = f.path;
  let lines = 0;
  {
    // 字のファイルは、ふつうの字(UTF-8)だけ。NUL などがあると git が行を数えず、人も差分を読めない。UTF-16 は下の確かめをすり抜ける
    if (kind !== 'png' && typeof f.after === 'string' && BAD_TEXT.test(f.after)) { reasons.push(`${p}: ふつうの字でない物が入っています(UTF-8 の字だけ)`); return 0; }
    if (kind !== 'png') lines += (Number(f.added) || 0) + (Number(f.removed) || 0);
    if (kind === 'css') {
      for (const [name, re] of CSS_BAD) {
        const n = newHits(re, f.before, f.after).length;
        if (n) reasons.push(`${p}: 前に無かった ${name} が ${n} 個あります`);
      }
    } else if (kind === 'json') {
      let site;
      try { site = JSON.parse(String(f.after)); } catch { reasons.push(`${p}: JSON として読めません`); return lines; }
      const urls = externalUrls(site);
      if (urls.length) reasons.push(`${p}: 外の URL などが ${urls.length} 件あります(0 件まで)`);
      if (opt.checkSite) {
        const r = opt.checkSite(site);
        if (!r || !r.ok) reasons.push(`${p}: サイトの形の確かめで落ちました(${(r?.errors || []).slice(0, 2).map((e) => e.理由 || e.コード || '').join('・')})`);
      }
    } else if (kind === 'hajime') {
      for (const x of checkHajimeText(typeof f.after === 'string' ? f.after : undefined)) reasons.push(`${p}: ${x}`);
    } else if (kind === 'png') {
      const b = Buffer.isBuffer(f.after) ? f.after : Buffer.from(f.after || '');
      if (b.length > LIMITS.pngBytes) reasons.push(`${p}: 見本の絵が大きすぎます(${b.length} バイト)`);
      if (!PNG_SIG.every((x, i) => b[i] === x)) reasons.push(`${p}: PNG の絵ではありません`);
    }
  }
  return lines;
}

// ---- git から集める(CLI) ----
const REF = /^[A-Za-z0-9._\/~^-]{1,100}$/;
function git(args, cwd, asBuffer = false) {
  return execFileSync('git', args, { cwd, encoding: asBuffer ? null : 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}
export function collect(base, head, cwd) {
  if (!REF.test(base) || !REF.test(head) || base.startsWith('-') || head.startsWith('-')) throw new Error('版の名前の形が違います');
  const root = git(['rev-parse', '--show-toplevel'], cwd).trim();
  const prefix = git(['rev-parse', '--show-prefix'], cwd).trim(); // 工房のフォルダ(置き場の中の道)
  const st = git(['-c', 'core.quotepath=false', 'diff', '--no-renames', '--name-status', `${base}...${head}`, '--', '.'], cwd).trim();
  const num = git(['-c', 'core.quotepath=false', 'diff', '--no-renames', '--numstat', `${base}...${head}`, '--', '.'], cwd).trim();
  const raw = git(['-c', 'core.quotepath=false', 'diff', '--no-renames', '--raw', `${base}...${head}`, '--', '.'], cwd).trim();
  const modes = new Map();
  for (const line of raw ? raw.split('\n') : []) { const m = /^:(\d{6}) (\d{6}) \S+ \S+ \S+\t(.*)$/.exec(line); if (m) modes.set(m[3], m[2] === '000000' ? m[1] : m[2]); }
  const counts = new Map();
  for (const line of num ? num.split('\n') : []) { const [a, r, ...rest] = line.split('\t'); counts.set(rest.join('\t'), [a, r]); }
  const files = [];
  for (const line of st ? st.split('\n') : []) {
    const [status, ...rest] = line.split('\t');
    const full = rest.join('\t');
    const rel = prefix && full.startsWith(prefix) ? full.slice(prefix.length) : full;
    const [a, r] = counts.get(full) || ['0', '0'];
    const show = (ref) => { try { return git(['show', `${ref}:${full}`], root, true); } catch { return Buffer.alloc(0); } };
    const kind = kindOf(rel);
    // 段 1 の物と、全部の時に試しへ重ねうる物(持ち主の物の外)は中身も取る
    const want = kind || !guarded(rel);
    const text = kind !== 'png' && /\.(m?js|css|html?|json|md|txt|svg|tmpl)$/i.test(rel);
    const before = want && !status.startsWith('A') ? show(base) : undefined;
    const after = want && !status.startsWith('D') ? show(head) : undefined;
    files.push({ path: rel, status: status.trim(), mode: modes.get(full), added: a === '-' ? 0 : Number(a), removed: r === '-' ? 0 : Number(r),
      before: text ? before?.toString('utf8') : before, after: text ? after?.toString('utf8') : after });
  }
  return { files };
}

async function main(argv) {
  const at = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const base = at('--基'); const head = at('--先');
  if (!base || !head) { console.log('使い方: node 見張り.mjs --基 <main の版> --先 <申し出の版>'); return 2; }
  const here = path.dirname(fileURLToPath(import.meta.url));
  const { checkSite } = await import(pathToFileURL(path.join(here, 'public', 'shared', 'model.mjs')).href);
  const maker = argv.includes('--作り手');
  const r = checkChange(collect(base, head, here), { checkSite, mode: maker ? 'maker' : 'stage1' });
  if (r.ok && maker) { console.log(r.needOwner ? '通りました(作り手の直し。機械か守りを変えるので、持ち主が GitHub の画面で入れます)' : '通りました(作り手の直し)'); return 0; }
  if (r.ok) { console.log('通りました(段 1 の中だけの直しです)'); return 0; }
  console.log('落ちました:'); for (const x of r.reasons) console.log('- ' + x);
  return 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.log('見張りが止まりました: ' + e.message); process.exitCode = 1; });
}
