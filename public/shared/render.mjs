// render.mjs : 要素の木 -> HTML と CSS(設計書 2-7・2-8・3-3・3-4・3-5 H1〜H11・4-4・4-7)
// 素の ES module。Node の機能を使わない(真ん中の窓と書き出しの両方で import する。ファイルは読み書きしない)。
//
// 出す物(後の単位が使う名前と引数):
//   escapeHtml(v)                   : 字を無害にする(守りの部品の escapeHtml と同じ結果)
//   CSP_TEXT / CSP_META             : 書き出しの札の文 / その meta 1 行(H1。1 字も変えない)
//   RenderError                     : 投げる物。.errors に model.mjs の checkSite の errors が入る
//   renderCss(site)                 : style.css の中身(全ページ分。字の文字列)。HTML には style も <style> も出さない(H10)
//   renderPage(site, pageId, opts)  : 1 ページ。戻り {html, 動きあり, 知らせ:[{場所,理由,コード}], 使う絵:[{id,ファイル,種類}]}
//        opts.mode = 'export'(既定。1 ページ分の完全な HTML)| 'canvas'(真ん中の窓用。<div class="site"> だけ)
//        opts.imgSrc(asset) = 絵の src の決め方(省略: export は img/<ファイル>、canvas は src なしで data-asset だけ)
//   renderSite(site)                : 書き出し用。戻り {files:{'index.html':…, 'style.css':…}, 動きあり, 知らせ, 使う絵}
//                                     motion.js の中身は含めない(動きあり=true なら、呼んだ側が motion.js を足す。単位 17)
//   styleToDecls(kind, block, opts) : 1 つの幅の見た目 -> ['font-size:16px', …]。名簿の外の値は出さない(試験用に出す)
//
// 入れた木は、はじめに model.mjs の checkSite を通す。1 か所でも通らなければ RenderError を投げる(出さない)。
// そのうえで、見た目の値は名簿の表(下の MAP 類)から引いた字だけを出す(入れた字をそのまま CSS に使わない)。
//
// 決めた物(案): クラスは id が e+数字ならそのまま(.e12)、ほかは e-<id>。部品の印は box / txt / pic / btn。
//   動きの印: data-in=fade|up|left|right|zoom・data-scroll=up|down|fade・data-power=30|60|120。遅らせる・時間は --md・--mt。
//
// 第 4 版で足した物(設計書_第4版 2-2・3-1・3-3。形の版 1 のサイトの書き出しは 1 字も変わらない=tests/render.test.mjs の W2-0):
//   自由   : 見た目の「位置: 自由」+「置く所 {左,上}」-> その物に position:absolute;left;top。自由の子がある箱だけに position:relative。
//            幅ごとに引き継ぐ(前の幅が自由なら次の幅も自由)。ページの一番外の箱は自由にならない。「ずらす」とは一緒に使える(transform は使わない)。
//   タブレットで戻す: 「位置: 並ぶ」の差分があれば、その幅の media に position:relative;left:auto;top:auto。
//            箱の差分に「高さ: 中身に合わせる」があれば、同じ media に height:auto(並びに戻った子が px の箱からはみ出して切れないため)。
//            スマホはタブレットを受け継ぐので、書くのはタブレットだけ(重ね方は第 3 版 3-3 のまま)。
//   箱の高さ: 高さの px は、そのまま height:<px>。「中身に合わせる」は height:auto。
//   qa     : 種類 qa -> <details><summary>問い</summary><p>答え</p></details>(字は無害にする)。qa を使うサイトだけ .qa の決まりを出す。
//   kit    : 種類 kit(決まった形の部品)は、名簿(kits.mjs の KIT_ROWS)に行がある型だけ描く(単位 K0)。
//            行が無い型は、今までどおり「受けて何も出さない」(HTML も CSS も出さない)。行がある型は、
//            <div class="eN kit kit-<クラス>" id=…>(行の html の中身)</div> と、見た目(自由を含む)の CSS を出す。
//            CSS は「使った行」の決まりだけ(使っていない行は 0 字)。動きの行は、今ある物の動きから当てる。
//            字の値は、HTML では escapeHtml、CSS では \HEX に直して出す。JS が要る行は <script src="kits/<名前>.js" defer> だけ(写しは K0b)。
//            戻りの 部品JS = 使った行の JS の名前(重複なし)。
//   空の絵 : 中身.絵 が空(""。まだ入れていない絵)は、書き出しでは出さず、知らせに「絵が空」を足す。canvas(窓)では場所だけ残す。
// 書き出す HTML に style= ・<style・src の無い <script は出さない(H10)。出す決まりは名簿の表から引いた字だけ。
import { ANCHOR, FIT_NAMES,
  checkSite, checkLink, STYLE_NAMES, LIMITS,
} from './model.mjs'; import {
  KIT_ROWS as BASE_ROWS, kitRowFor as kitRowIn, motionRowsFor as motionRowsIn, valuesFor, KIT_CLASS_RE,
} from './kits.mjs'; // (読みこむ先は model・kits・hajime の 3 つだけ。tests/render.test.mjs の U4-5 が見る)
import HAJIME from './hajime.mjs'; // 初めの見た目(設計書_使いながら直すAI 17 章)。値は下の hajimeValues でもう一度確かめる

// 名簿。ふだんは本番の KIT_ROWS。試験だけが withKitRows で、写しの名簿に一時に入れかえる(終わると必ず戻る)
let KIT_ROWS = BASE_ROWS;
const kitRowFor = (el) => kitRowIn(el, KIT_ROWS);
const motionRowsFor = (el) => motionRowsIn(el, KIT_ROWS);
export function withKitRows(rows, fn) {
  const saved = KIT_ROWS;
  KIT_ROWS = rows;
  try { return fn(); } finally { KIT_ROWS = saved; }
}

// ---------- 字を無害にする(H7) ----------
const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };
export function escapeHtml(v) {
  return String(v ?? '').replace(/[&<>"'`]/g, (c) => HTML_ESC[c]);
}

// ---------- 札(H1) ----------
export const CSP_TEXT = "default-src 'none'; style-src 'self'; img-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'";
// 動画を使うページだけ(第 4 版 11 章): media-src 'self' を 1 つ足す。ほかは 1 字も同じ。フォームは送らない(form-action 'none' のまま)
export const CSP_TEXT_VIDEO = CSP_TEXT.replace("img-src 'self'; ", "img-src 'self'; media-src 'self'; ");
export const CSP_META = `<meta http-equiv="Content-Security-Policy" content="${CSP_TEXT}">`;

export class RenderError extends Error {
  constructor(message, errors = []) {
    super(message);
    this.name = 'RenderError';
    this.errors = errors;
  }
}

// ---------- 名簿 -> CSS の値の表(入れた字は使わない。表から引く) ----------
const BPS = ['pc', 'tablet', 'phone'];
const MEDIA = { tablet: '(max-width:1023px)', phone: '(max-width:767px)' }; // 設計書 3-3 の境目
const EDGE = { pc: 1024, tablet: 768, phone: 360 }; // H4: その幅の範囲の下の端
const MIN_FONT = LIMITS.字の大きさ[0]; // H3

const T = (pairs) => new Map(pairs);
const TABLE = {
  並び: ['flex-direction', T([['横', 'row'], ['縦', 'column']])],
  寄せ: ['justify-content', T([['始め', 'flex-start'], ['真ん中', 'center'], ['終わり', 'flex-end'], ['両はし', 'space-between']])],
  そろえ: ['align-items', T([['始め', 'flex-start'], ['真ん中', 'center'], ['終わり', 'flex-end']])],
  折り返し: ['flex-wrap', T([['折り返す', 'wrap'], ['しない', 'nowrap']])],
  はみ出し: ['overflow', T([['見せる', 'visible'], ['切る', 'hidden']])],
  字の寄せ: ['text-align', T([['左', 'left'], ['中央', 'center'], ['右', 'right']])],
  字の太さ: ['font-weight', T([[300, '300'], [400, '400'], [500, '500'], [700, '700']])],
  はめ方: ['object-fit', T([['切る', 'cover'], ['全部入れる', 'contain']])],
  影: ['box-shadow', T([['なし', 'none'], ['弱い', '0 2px 6px rgba(0,0,0,.18)'], ['強い', '0 8px 24px rgba(0,0,0,.28)']])],
  字の形: ['font-family', T([
    ['ゴシック', '"Yu Gothic","Meiryo","Hiragino Sans",sans-serif'],
    ['明朝', '"Yu Mincho","MS PMincho","Hiragino Mincho ProN",serif'],
    ['丸ゴシック', '"Hiragino Maru Gothic ProN","Meiryo UI","Meiryo",sans-serif'],
    ['等幅', '"MS Gothic","Consolas",monospace'],
  ])],
};
const IN_MAP = T([['ふわっと', 'fade'], ['下から', 'up'], ['左から', 'left'], ['右から', 'right'], ['大きくなる', 'zoom'], ['ぼかしから', 'blur'], ['回りながら', 'spin']]);
const SCROLL_MAP = T([['ゆっくり上へ', 'up'], ['ゆっくり下へ', 'down'], ['うすくなる', 'fade']]);
const POWER_MAP = T([['弱い', 30], ['ふつう', 60], ['強い', 120]]); // 動く量の上限 120(2-7)

const has = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const COLOR = /^#[0-9A-Fa-f]{6}$/;
const PERCENT = /^(\d{2,3})%$/;
// 最後の砦: 出す 1 つの文(名前:値)に、CSS を壊す字・書き方があれば出さない
const DANGER = /url\(|expression|@import|[;{}<>\\]|\/\*/i;

const toClass = (id) => (/^e[0-9]+$/.test(id) ? id : `e-${id}`);

function valueOk(name, spec, v, kind) {
  if (spec.使える部品 && spec.使える部品 !== (kind === 'form' ? 'box' : kind)) return false; // フォームは箱と同じ見た目を持つ(第 4 版 11 章)
  switch (spec.型) {
    case '選ぶ': return spec.選べる物.includes(v);
    case '整数': return isInt(v) && v >= spec.範囲[0] && v <= spec.範囲[1];
    case '色': return typeof v === 'string' && COLOR.test(v);
    case '四方': return Array.isArray(v) && v.length === 4 && v.every((x) => isInt(x) && x >= spec.範囲[0] && x <= spec.範囲[1]);
    case '大きさ':
      if (v === '中身に合わせる' || v === 'いっぱい') return true;
      if (isInt(v)) return v >= LIMITS.幅高さ[0] && v <= LIMITS.幅高さ[1];
      if (typeof v === 'string') {
        const m = PERCENT.exec(v);
        return !!m && Number(m[1]) >= LIMITS.割合[0] && Number(m[1]) <= LIMITS.割合[1];
      }
      return false;
    default: return false;
  }
}

function sizeDecls(prop, v, edge) {
  if (v === '中身に合わせる') return prop === 'width' ? ['width:fit-content', 'max-width:100%'] : ['height:auto'];
  if (v === 'いっぱい') return [`${prop}:100%`];
  if (isInt(v)) {
    if (prop === 'width') return v > edge ? ['width:100%'] : [`width:${v}px`, 'max-width:100%']; // H4
    return [`height:${v}px`];
  }
  const m = PERCENT.exec(v);
  return [`${prop}:${Number(m[1])}%`];
}

// 1 つの幅の見た目 -> 文のならび。幅(width)とずらすは、幅をまたいで決めるので、ここでは出さない(opts.幅 が true の時だけ幅)
export function styleToDecls(kind, block, { edge = EDGE.pc, 幅 = false } = {}) {
  const out = [];
  if (block === null || typeof block !== 'object' || Array.isArray(block)) return out;
  for (const [name, spec] of STYLE_NAMES) {
    if (!has(block, name) || spec.型 === 'ずらす') continue;
    const v = block[name];
    if (!valueOk(name, spec, v, kind)) continue;
    let d = [];
    if (TABLE[name]) {
      const hit = TABLE[name][1].get(v);
      if (hit !== undefined) d = [`${TABLE[name][0]}:${hit}`];
    } else if (name === 'すき間') d = [`gap:${v}px`];
    else if (name === '幅') { if (幅) d = sizeDecls('width', v, edge); } else if (name === '高さ') d = sizeDecls('height', v, edge);
    else if (name === '余白') d = [`margin:${v.map((x) => `${x}px`).join(' ')}`];
    else if (name === '内余白') d = [`padding:${v.map((x) => `${x}px`).join(' ')}`];
    else if (name === '背景') d = [`background-color:${v.toLowerCase()}`];
    else if (name === '字の色') d = [`color:${v.toLowerCase()}`];
    else if (name === '字の大きさ') d = [`font-size:${Math.max(MIN_FONT, v)}px`]; // H3
    else if (name === '行の高さ') d = [`line-height:${v}%`];
    else if (name === '丸み') d = [`border-radius:${v}px`];
    else if (name === '見える数') d = [`--k5n:${v}`]; // カルーセルの見える数(幅ごと。kits/carousel.js が読む。第 4 版 11 章)
    for (const s of d) {
      const val = s.slice(s.indexOf(':') + 1);
      if (!DANGER.test(val)) out.push(s);
    }
  }
  return out;
}

const shiftOf = (b, cur) => {
  const s = b && has(b, 'ずらす') ? b.ずらす : null;
  const n = { ...cur };
  if (s && typeof s === 'object') {
    for (const k of ['横', '縦', '重なり']) {
      const lim = k === '重なり' ? LIMITS.重なり : LIMITS.ずらし;
      if (has(s, k) && isInt(s[k]) && Math.abs(s[k]) <= lim) n[k] = s[k];
    }
  }
  return n;
};
const translateStr = (s) => (s.横 || s.縦 ? `${s.横}px ${s.縦}px` : 'none');
const anyShift = (s) => s.横 !== 0 || s.縦 !== 0 || s.重なり !== 0;

function motionOf(el) {
  const m = el.動き;
  if (m === null || typeof m !== 'object') return null;
  const inn = has(m, '出てくる') && IN_MAP.has(m.出てくる) ? IN_MAP.get(m.出てくる) : null;
  const scr = has(m, 'スクロール') && SCROLL_MAP.has(m.スクロール) ? SCROLL_MAP.get(m.スクロール) : null;
  if (!inn && !scr) return null;
  const okIn = (k, [a, b], d) => (has(m, k) && isInt(m[k]) && m[k] >= a && m[k] <= b ? m[k] : d);
  return {
    in: inn,
    delay: okIn('遅らせる', LIMITS.遅らせる, 0),
    time: okIn('時間', LIMITS.時間, 600),
    scroll: scr,
    power: scr ? (has(m, '強さ') && POWER_MAP.has(m.強さ) ? POWER_MAP.get(m.強さ) : 60) : 0,
  };
}

// ---------- CSS ----------
// 初めの見た目(設計書_使いながら直すAI 17 章)。hajime.mjs の 11 の値から BASE_CSS を組む。
// 見張り(見張り.mjs)が外れても CSS が壊れないよう、ここでも 1 つずつ確かめる(守るのは CSS の字だけ。hajime.mjs にプログラムを入れさせない守りは見張り)。外れた項目は今の値(HAJIME_DEFAULTS)を使う。
// 読める濃さの組(字と地・ボタンの字とボタン 4.5:1 以上、ボタンと地 3:1 以上)が外れたら、その組の 2 つとも今の値に戻す。
// 見出しの大きさの順(見出し1 >= 見出し2 >= 見出し3)が外れたら、3 つとも今の値に戻す。
export const HAJIME_DEFAULTS = Object.freeze({
  本文の字の大きさ: 16, 本文の行の高さ: 1.6, 字の色: '#222222', 地の色: '#ffffff',
  見出し1の大きさ: 32, 見出し2の大きさ: 26, 見出し3の大きさ: 20,
  ボタンの字の大きさ: 16, ボタンの色: '#333333', ボタンの字の色: '#ffffff', ボタンの丸み: 6,
});
const HEX6 = /^#[0-9a-f]{6}$/;
const intIn = (a, b) => (v) => isInt(v) && v >= a && v <= b;
const isColor = (v) => typeof v === 'string' && HEX6.test(v);
export const HAJIME_RULES = Object.freeze({
  本文の字の大きさ: intIn(12, 32),
  本文の行の高さ: (v) => typeof v === 'number' && v >= 1 && v <= 2.5 && /^[12](?:\.\d{1,2})?$/.test(String(v)),
  字の色: isColor, 地の色: isColor,
  見出し1の大きさ: intIn(14, 96), 見出し2の大きさ: intIn(14, 96), 見出し3の大きさ: intIn(14, 96),
  ボタンの字の大きさ: intIn(12, 40),
  ボタンの色: isColor, ボタンの字の色: isColor,
  ボタンの丸み: intIn(0, 40),
});
// 読める濃さの差(WCAG の式)。#rrggbb の 2 つ
function luminance(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
export const HAJIME_PAIRS = Object.freeze([
  [['字の色', '地の色'], 4.5],
  [['ボタンの字の色', 'ボタンの色'], 4.5],
  [['ボタンの色', '地の色'], 3],
]);
const HEADS = ['見出し1の大きさ', '見出し2の大きさ', '見出し3の大きさ'];
export function hajimeValues(raw) {
  const D = HAJIME_DEFAULTS;
  const v = {};
  // 値は 1 回だけ読み、読んだ物を確かめて使う(2 回読むと、読むたびに違う値を返す物で、確かめていない字が CSS に入る。ミスの記録)
  for (const k of Object.keys(D)) {
    let x;
    try { x = has(raw, k) ? raw[k] : undefined; } catch { x = undefined; }
    v[k] = HAJIME_RULES[k](x) ? x : D[k];
  }
  // 組を戻すと、ほかの組が外れる事がある(地の色を戻した時など)。変わらなくなるまで見る(戻す先は今の値なので必ず止まる)
  for (let changed = true; changed;) {
    changed = false;
    const reset = (keys) => { for (const k of keys) if (v[k] !== D[k]) { v[k] = D[k]; changed = true; } };
    for (const [[a, b], min] of HAJIME_PAIRS) if (contrastRatio(v[a], v[b]) < min) reset([a, b]);
    if (!(v[HEADS[0]] >= v[HEADS[1]] && v[HEADS[1]] >= v[HEADS[2]])) reset(HEADS);
  }
  return Object.freeze(v);
}
// 値 -> CSS の行(どの値がどの行に出るかは、設計書 17 章の表と tests/render.test.mjs の U17 が見る)
function baseCss(v) {
  return [
    '*,*::before,*::after{box-sizing:border-box}',
    'html{-webkit-text-size-adjust:100%}',
    `body{margin:0;font-family:"Yu Gothic","Meiryo","Hiragino Sans",sans-serif;font-size:${v.本文の字の大きさ}px;line-height:${v.本文の行の高さ};color:${v.字の色};background-color:${v.地の色}}`,
    '.site{overflow-x:hidden;overflow-x:clip;max-width:100%}',
    '.box{display:flex;flex-direction:column;max-width:100%;overflow-wrap:anywhere}',
    '.box>*{min-width:0}',
    `.txt{margin:0;font-size:${v.本文の字の大きさ}px;overflow-wrap:anywhere;max-width:100%}`,
    `:where(h1).txt{font-size:${v.見出し1の大きさ}px;line-height:1.3}`,
    `:where(h2).txt{font-size:${v.見出し2の大きさ}px;line-height:1.3}`,
    `:where(h3).txt{font-size:${v.見出し3の大きさ}px;line-height:1.4}`,
    '.txt a,.btn{color:inherit}',
    '.pic{display:block;max-width:100%;height:auto}',
    `.btn{display:inline-block;max-width:100%;padding:12px 24px;border:0;border-radius:${v.ボタンの丸み}px;background-color:${v.ボタンの色};color:${v.ボタンの字の色};font-family:inherit;font-size:${v.ボタンの字の大きさ}px;line-height:1.4;text-align:center;text-decoration:none;cursor:pointer;overflow-wrap:anywhere}`,
  ];
}
let BASE_CSS = baseCss(hajimeValues(HAJIME));
// 試験だけ: 初めの見た目を一時に入れかえる(終わると必ず戻る)
export function withHajime(raw, fn) {
  const saved = BASE_CSS;
  BASE_CSS = baseCss(hajimeValues(raw));
  try { return fn(); } finally { BASE_CSS = saved; }
}

// 自由(2-2・3-3): 位置が「自由」の見た目と置く所を、幅ごとに引き継いで読む
function posValue(kind, block) {
  return block && has(block, '位置') && valueOk('位置', STYLE_NAMES.get('位置'), block.位置, kind) ? block.位置 : null;
}
function placeOf(block, cur) {
  const p = block && has(block, '置く所') ? block.置く所 : null;
  const n = { ...cur };
  if (p && typeof p === 'object' && !Array.isArray(p)) {
    if (has(p, '左') && isInt(p.左) && p.左 >= LIMITS.置く左[0] && p.左 <= LIMITS.置く左[1]) n.左 = p.左;
    if (has(p, '上') && isInt(p.上) && p.上 >= LIMITS.置く上[0] && p.上 <= LIMITS.置く上[1]) n.上 = p.上;
  }
  return n;
}
function usesFree(el) {
  if (!el || typeof el !== 'object' || (el.種類 === 'kit' && !kitRowFor(el))) return false;
  const v = el.見た目;
  return !!v && typeof v === 'object' && BPS.some((bp) => has(v, bp) && posValue(el.種類, v[bp]) === '自由');
}

// 問い(qa)の既定の決まり。qa を使うサイトだけに出す(使わないサイトの style.css は変えない)
const QA_CSS = [
  '.qa{max-width:100%;overflow-wrap:anywhere}',
  '.qa-q{cursor:pointer;font-weight:700}',
  '.qa-a{margin:8px 0 0}',
];
function hasKind(el, kind) {
  if (!el || typeof el !== 'object') return false;
  return el.種類 === kind || (Array.isArray(el.子) && el.子.some((k) => hasKind(k, kind)));
}

function elementCss(kind, el, parentIso, groups, isRoot = false, needRel = false) {
  const id = el.id;
  const cls = `.${toClass(id)}`;
  let eff幅;
  let prevWidth = '';
  let sh = { 横: 0, 縦: 0, 重なり: 0 };
  let prevSh = { 横: 0, 縦: 0, 重なり: 0 };
  let touchesZ = false;
  let effFree = false; // いまの幅で自由か(前の幅から引き継ぐ)
  let place = { 左: 0, 上: 0 };
  let posState = ''; // '' | 'relative' | 'absolute'(いま出している position)
  let cssPlace = { 左: 'auto', 上: 'auto' };
  const view = el.見た目;
  for (const bp of BPS) {
    const block = view && typeof view === 'object' && has(view, bp) ? view[bp] : null;
    const decls = styleToDecls(kind, block, { edge: EDGE[bp] });
    // 幅(H4: その幅の範囲の下の端より大きい数は「いっぱい」)
    if (block && has(block, '幅') && valueOk('幅', STYLE_NAMES.get('幅'), block.幅, kind)) eff幅 = block.幅;
    if (eff幅 !== undefined) {
      const w = sizeDecls('width', eff幅, EDGE[bp]).join(';');
      if (w !== prevWidth) { decls.unshift(...sizeDecls('width', eff幅, EDGE[bp])); prevWidth = w; }
    }
    // ずらし(2-8・H10): translate + position:relative + z-index。3 つとも 0 なら何も出さない
    // 自由(2-2・3-3): 入っている箱の中の左・上。並びに戻る時は relative に戻し、左・上は auto。ページの一番外の箱は並びの外へ出さない
    const pv = posValue(kind, block);
    if (pv !== null) effFree = pv === '自由';
    place = placeOf(block, place);
    const freeDecls = [];
    if (effFree && !isRoot) {
      const L = `${place.左}px`;
      const U = `${place.上}px`;
      if (posState !== 'absolute') { freeDecls.push('position:absolute'); posState = 'absolute'; }
      if (cssPlace.左 !== L) { freeDecls.push(`left:${L}`); cssPlace.左 = L; }
      if (cssPlace.上 !== U) { freeDecls.push(`top:${U}`); cssPlace.上 = U; }
    } else if (posState === 'absolute') {
      freeDecls.push('position:relative', 'left:auto', 'top:auto');
      posState = 'relative';
      cssPlace = { 左: 'auto', 上: 'auto' };
    }
    sh = shiftOf(block, sh);
    if (sh.重なり !== 0) touchesZ = true;
    const shiftDecls = [];
    if (sh.横 !== prevSh.横 || sh.縦 !== prevSh.縦 || sh.重なり !== prevSh.重なり) {
      if (!anyShift(prevSh) && anyShift(sh) && posState !== 'absolute') { shiftDecls.push('position:relative'); if (posState === '') posState = 'relative'; }
      if (sh.重なり !== prevSh.重なり) shiftDecls.push(`z-index:${sh.重なり === 0 ? 'auto' : sh.重なり}`);
      if (translateStr(sh) !== translateStr(prevSh)) shiftDecls.push(`translate:${translateStr(sh)}`);
    }
    prevSh = sh;
    decls.push(...freeDecls, ...shiftDecls);
    if (bp === 'pc') {
      if (needRel && posState === '') { decls.push('position:relative'); posState = 'relative'; } // 自由の子がある箱(3-3)
      if (parentIso) decls.push('isolation:isolate'); // 子に重なりの順を使う物がある箱(H11)
      const mo = motionOf(el);
      if (mo && mo.in) decls.push(`--md:${mo.delay}ms`, `--mt:${mo.time}ms`);
    }
    if (decls.length) groups[bp].push(`${cls}{${decls.join(';')}}`);
  }
  return touchesZ;
}

function usesZ(el) {
  const v = el.見た目;
  if (!v || typeof v !== 'object') return false;
  return BPS.some((bp) => has(v, bp) && v[bp] && has(v[bp], 'ずらす') && v[bp].ずらす && isInt(v[bp].ずらす.重なり) && v[bp].ずらす.重なり !== 0);
}

// 第 4 版 11 章: フォームと動画の決まり(使った時だけ出す。今までのサイトの書き出しは 1 バイトも変えない)
const FORM_CSS = [
    '.fld{display:flex;flex-direction:column;gap:6px;max-width:100%;border:0;margin:0;padding:0;min-width:0}',
    '.fld-l{font-weight:700}',
    '.fld-req{margin-left:8px;padding:0 6px;border-radius:4px;background-color:#b91c1c;color:#ffffff;font-size:12px;font-weight:700}',
    '.fld-i{display:block;box-sizing:border-box;width:100%;min-height:44px;padding:10px 12px;border:1px solid #8a8f99;border-radius:6px;background-color:#ffffff;color:#1a1f2b;font:inherit}',
    '.fld-ta{min-height:120px}',
    '.fld-o{display:flex;align-items:center;gap:8px;min-height:32px}',
    '.fld-o input{width:20px;height:20px;margin:0}',
    '.fld-err{color:#b91c1c;font-size:14px}',
    '.fld-err[hidden],.k-form-msg[hidden]{display:none}',
    '.k-form-msg{padding:12px 16px;border-radius:6px;background-color:#e8f5ec;color:#14532d}',
    '.fld-mail a{color:inherit;font-weight:700}',
];
const VIDEO_CSS = [
    '.vid{position:relative;display:block;max-width:100%}',
    '.vid-v{display:block;width:100%;height:auto}',
    '.vid-b{position:absolute;left:50%;top:50%;width:64px;height:64px;margin:-32px 0 0 -32px;border:0;border-radius:50%;background-color:rgba(0,0,0,0.6);color:#ffffff;font-size:24px;line-height:64px;text-align:center;cursor:pointer}',
    '.vid-b:focus-visible{outline:3px solid #ffffff;outline-offset:2px}',
    '.vid-blank{display:block;width:100%;aspect-ratio:16/9;background-color:#d1d5db}',
];

function cssWalk(el, groups, flags, isRoot = false) {
  if (!el || typeof el !== 'object') return;
  const kitRow = el.種類 === 'kit' ? kitRowFor(el) : null;
  if (el.種類 === 'kit' && !kitRow) return; // 名簿に行が無い kit は何も出さない(3-1)
  const kids = Array.isArray(el.子) ? el.子 : [];
  const iso = BOXY.has(el.種類) && kids.some((k) => k && typeof k === 'object' && usesZ(k));
  const needRel = BOXY.has(el.種類) && kids.some(usesFree);
  elementCss(el.種類, el, iso, groups, isRoot, needRel);
  if (kitRow) addKitRules(kitRow, el.中身.値, `.${toClass(el.id)}`, groups, flags);
  for (const { row, raw } of motionRowsFor(el)) addKitRules(row, raw, `.${toClass(el.id)}`, groups, flags);
  const mo = motionOf(el);
  if (mo) flags.motion = true;
  if (BOXY.has(el.種類)) for (const k of kids) cssWalk(k, groups, flags);
}

// 名簿の行の CSS を足す。出した 1 つの決まりに、<・> や url( などがあれば出さない(最後の砦)
const RULE_BAD = /<|url\(|expression|@import|\/\*/i;
function safeRules(list) {
  return (Array.isArray(list) ? list : []).filter((r) => typeof r === 'string' && !RULE_BAD.test(r));
}
function addKitRules(row, raw, cls, groups, flags) {
  flags.rows.set(row.id, row);
  groups.pc.push(...safeRules(row.css(valuesFor(row, raw, 'css'), cls)));
  if (typeof row.減らす === 'function') flags.reduced.push(...safeRules(row.減らす(valuesFor(row, raw, 'css'), cls)));
}

function motionCss(smooth) {
  const L = [
    '@media (prefers-reduced-motion:no-preference){',
    'html.m-on [data-in]{opacity:0;transition:opacity var(--mt,600ms) ease var(--md,0ms),transform var(--mt,600ms) ease var(--md,0ms)}',
    'html.m-on [data-in=up]{transform:translateY(24px)}',
    'html.m-on [data-in=left]{transform:translateX(-24px)}',
    'html.m-on [data-in=right]{transform:translateX(24px)}',
    'html.m-on [data-in=zoom]{transform:scale(.9)}',
    'html.m-on [data-in].m-seen{opacity:1;transform:none}',
  ];
  if (smooth) L.push('html{scroll-behavior:smooth}');
  L.push('}');
  return L;
}

function findPage(site, pageId) {
  const p = Array.isArray(site && site.ページ) ? site.ページ.find((x) => x && x.id === pageId) : null;
  if (!p) throw new RenderError('そのページが見つかりません');
  return p;
}

function assertSite(site) {
  const r = checkSite(site);
  if (!r.ok) throw new RenderError('サイトの形が合わないので、出せません', r.errors);
}

export function renderCss(site) {
  assertSite(site);
  const groups = { pc: [], tablet: [], phone: [] };
  const flags = { motion: false, rows: new Map(), reduced: [] };
  let usesQa = false;
  let usesForm = false;
  let usesVideo = false;
  for (const p of site.ページ) {
    cssWalk(p.中身, groups, flags, true);
    usesQa = usesQa || hasKind(p.中身, 'qa');
    usesForm = usesForm || hasKind(p.中身, 'form') || hasKind(p.中身, 'field');
    usesVideo = usesVideo || hasKind(p.中身, 'video');
  }
  const smooth = site.ページ.some((p) => usesBoxLink(p.中身));
  const out = [...BASE_CSS, ...(usesQa ? QA_CSS : []), ...(usesForm ? FORM_CSS : []), ...(usesVideo ? VIDEO_CSS : []), ...groups.pc];
  if (flags.motion || smooth) out.push(...motionCssFor(flags.motion, smooth));
  for (const row of KIT_ROWS) { // 使った行の共通の決まり(@keyframes など)。名簿の並びの順
    if (flags.rows.has(row.id) && typeof row.共通css === 'function') out.push(...safeRules(row.共通css()));
  }
  if (flags.reduced.length) out.push('@media (prefers-reduced-motion:reduce){', ...flags.reduced, '}');
  for (const bp of ['tablet', 'phone']) {
    if (groups[bp].length) out.push(`@media ${MEDIA[bp]}{`, ...groups[bp], '}');
  }
  return `${out.join('\n')}\n`;
}

function motionCssFor(motion, smooth) {
  if (motion) return motionCss(smooth);
  return ['@media (prefers-reduced-motion:no-preference){', 'html{scroll-behavior:smooth}', '}'];
}

function usesBoxLink(el) {
  if (!el || typeof el !== 'object') return false;
  if (el.中身 && el.中身.リンク && has(el.中身.リンク, '箱')) return true;
  return Array.isArray(el.子) && el.子.some(usesBoxLink);
}

// ---------- HTML ----------
function makeCtx(site, page, opts) {
  const assets = new Map((site.絵 || []).map((a) => [a.id, a]));
  const boxFile = new Map();
  const anchorOf = new Map();
  const fileOf = new Map();
  for (const p of site.ページ) {
    fileOf.set(p.id, p.ファイル名);
    const stack = [p.中身];
    while (stack.length) {
      const e = stack.pop();
      if (!e || typeof e !== 'object') continue;
      // 飛び先(第 4 版 11 章): 名前のある物は、どの種類でも行き先になる(HTML の id = 名前)。名前の無い箱は、今までどおり id で
      if (typeof e.飛び先 === 'string' && ANCHOR.test(e.飛び先)) anchorOf.set(e.id, { file: p.ファイル名, name: e.飛び先 });
      if (e.種類 === 'box') boxFile.set(e.id, p.ファイル名);
      if (Array.isArray(e.子)) stack.push(...e.子);
    }
  }
  return {
    site, page, assets, boxFile, anchorOf, fileOf, mode: opts.mode, imgSrc: opts.imgSrc,
    warnings: [], h1: 0, motion: false, used: new Map(), kitJs: new Set(),
  };
}

function warn(ctx, 場所, 理由, コード) {
  ctx.warnings.push({ 場所, 理由, コード });
}

// リンク -> {href, rel}。使えない・行き先が無い時は null(知らせを足す)
function hrefOf(ctx, link, where) {
  if (link === undefined) return null;
  if (!checkLink(link).ok) return null;
  if (has(link, '外')) {
    const u = link.外;
    const tab = link.新しいタブ === true && /^https:/i.test(u) ? ' target="_blank"' : '';
    return { href: u, rel: (/^https:/i.test(u) ? ' rel="noopener noreferrer"' : '') + tab };
  }
  if (has(link, 'ページ')) {
    const f = ctx.fileOf.get(link.ページ);
    if (f === undefined) { warn(ctx, where, 'リンク先のページが見つかりません', 'リンク切れ'); return null; }
    return { href: `${f}.html`, rel: '' };
  }
  const an = ctx.anchorOf.get(link.箱);
  if (an) return { href: an.file === ctx.page.ファイル名 ? `#${an.name}` : `${an.file}.html#${an.name}`, rel: '' };
  const f = ctx.boxFile.get(link.箱);
  if (f === undefined) { warn(ctx, where, 'リンク先が見つかりません(消したか、飛び先の名前を外した)', 'リンク切れ'); return null; }
  return { href: f === ctx.page.ファイル名 ? `#${link.箱}` : `${f}.html#${link.箱}`, rel: '' };
}

function motionAttrs(el, ctx) {
  const mo = motionOf(el);
  if (!mo) return '';
  ctx.motion = true;
  let s = '';
  if (mo.in) s += ` data-in="${mo.in}"`;
  if (mo.scroll) s += ` data-scroll="${mo.scroll}" data-power="${mo.power}"`;
  return s;
}

// ---------- 動画とフォーム(第 4 版 11 章) ----------
const BOXY = new Set(['box', 'form']); // 子を持ち、箱と同じに並べる種類
const FORM_THANKS = '入力ありがとうございます。下のメールアドレスへお送りください。';
const FIELD_KINDS = { 文字: 'text', メール: 'email', 電話: 'tel' };
function videoHtml(ctx, el, where, cls, mo) {
  const c = el.中身 || {};
  const v = c.動画 ? ctx.assets.get(c.動画) : null;
  const poster = c.絵 ? ctx.assets.get(c.絵) : null;
  const label = typeof c.説明 === 'string' ? c.説明 : '';
  if (!v || !/^video\//.test(v.種類 || '')) {
    warn(ctx, `${where}/中身/動画`, c.動画 ? '選んだ動画が見つかりません' : '動画が入っていません。動画を入れるか、この部品を消してください', '動画なし');
    return ctx.mode === 'canvas' ? `<div class="${cls} vid"${idA(el)}${mo}><span class="vid-blank"></span></div>` : '';
  }
  if (ctx.mode !== 'canvas') { ctx.used.set(v.id, { id: v.id, ファイル: v.ファイル, 種類: v.種類 }); ctx.video = true; }
  if (poster) ctx.used.set(poster.id, { id: poster.id, ファイル: poster.ファイル, 種類: poster.種類 });
  const btn = c.ボタン !== false || (c.自動再生 === true && c.プレーヤー !== true); // 自動再生で止める手が無い形は作らない(N8。コード点検 中)
  if (ctx.mode === 'canvas') { // 編集の窓には video を入れない(窓の表に無い)。最初の絵があれば絵、無ければ灰色
    const img = poster ? `<img class="vid-v" data-asset="${escapeHtml(poster.id)}" alt="">` : '<span class="vid-blank"></span>';
    return `<div class="${cls} vid"${idA(el)}${mo}>${img}${btn ? '<span class="vid-b" aria-hidden="true">▶</span>' : ''}</div>`;
  }
  const src = (a) => (ctx.imgSrc ? ctx.imgSrc(a) : `img/${a.ファイル}`);
  const fit = FIT_NAMES.includes(c.はめ方) ? c.はめ方 : 'cover';
  const auto = c.自動再生 === true;
  const at = [
    c.プレーヤー === true ? ' controls' : '',
    auto ? ' autoplay muted' : c.ミュート === true ? ' muted' : '', // 自動再生は音を消す(ブラウザの決まり)
    c.くり返し === true ? ' loop' : '',
    c.その場で !== false ? ' playsinline' : '',
    c.小窓禁止 === true ? ' disablepictureinpicture' : '',
    poster ? ` poster="${escapeHtml(src(poster))}"` : '',
  ].join('');
  if (btn) ctx.kitJs.add('video');
  const play = btn ? `<button type="button" class="vid-b" aria-label="${auto ? '止める' : '再生する'}">${auto ? '❚❚' : '▶'}</button>` : '';
  return `<div class="${cls} vid vid-${fit}"${idA(el)}${mo}><video class="vid-v" src="${escapeHtml(src(v))}" preload="metadata"${at}${label ? ` aria-label="${escapeHtml(label)}"` : ''}></video>${play}</div>`;
}
function fieldHtml(ctx, el, where, cls, mo) {
  const c = el.中身 || {};
  const t = c.型;
  if (!ctx.inForm && t !== 'メール' && t !== '検索') warn(ctx, where, 'フォームのパーツが、フォームの外にあります。フォームの中へ入れてください', 'フォームの外');
  const canvas = ctx.mode === 'canvas';
  const fid = `f-${el.id}`;
  const name = escapeHtml(typeof c.項目名 === 'string' ? c.項目名 : '');
  const req = c.必須 === true;
  const reqA = req ? ' required aria-required="true"' : '';
  const reqMark = req ? '<span class="fld-req">必須</span>' : '';
  const ph = typeof c.うすい字 === 'string' && c.うすい字 !== '' ? c.うすい字 : '';
  const phA = ph ? ` placeholder="${escapeHtml(ph)}"` : '';
  const opts = Array.isArray(c.選択肢) ? c.選択肢.filter((o) => typeof o === 'string') : [];
  const err = canvas ? '' : `<span class="fld-err" id="${fid}-e" hidden>${req ? '入力してください' : ''}</span>`;
  const lab = (tag = 'label') => (canvas ? `<span class="fld-l">${name}${reqMark}</span>` : `<${tag} class="fld-l"${tag === 'label' ? ` for="${fid}"` : ''}>${name}${reqMark}</${tag}>`);
  const wrap = (inner, tag = 'div') => `<${tag} class="${cls} fld"${idA(el)}${mo}${req && !canvas ? ' data-req="1"' : ''}>${inner}</${tag}>`;
  if (t === '送信') return canvas ? `<button type="button" class="${cls} btn"${idA(el)}${mo}>${textHtml(c.字 || '送信')}</button>` : `<button type="submit" class="${cls} btn"${idA(el)}${mo}>${textHtml(c.字 || '送信')}</button>`;
  if (t === 'メール') {
    const a = typeof c.アドレス === 'string' ? c.アドレス : '';
    if (!a) { warn(ctx, `${where}/中身/アドレス`, 'メールの置き場に、メールアドレスが入っていません', 'メールなし'); return canvas ? `<p class="${cls} fld-mail"${idA(el)}${mo}>${textHtml(c.字 || 'メールアドレスを入れてください')}</p>` : ''; }
    return `<p class="${cls} fld-mail"${idA(el)}${mo}>${canvas ? '<span>' : `<a href="mailto:${escapeHtml(a)}">`}${textHtml(c.字 || a)}${canvas ? '</span>' : '</a>'}</p>`;
  }
  if (canvas) { // 編集の窓: 入力の部品は入れない(窓の表に無い)。見た目だけ同じ形
    if (t === 'ひとつ' || t === 'いくつでも') return wrap(lab() + opts.map((o) => `<span class="fld-o"><span class="fld-i" aria-hidden="true"></span>${escapeHtml(o)}</span>`).join(''));
    if (t === '確認') return wrap(`<span class="fld-o"><span class="fld-i" aria-hidden="true"></span>${name}${reqMark}</span>`);
    const shown = t === '選ぶ' ? (ph || opts[0] || '') : t === 'ファイル' ? (c.字 || 'ファイルを選ぶ') : t === 'パスワード' ? '●●●●' : ph;
    return wrap(lab() + `<span class="fld-i${t === '文章' ? ' fld-ta' : ''}">${escapeHtml(shown)}</span>`);
  }
  const desc = ` aria-describedby="${fid}-e"`;
  if (t === '入力' || t === 'パスワード' || t === '検索') {
    const ty = t === 'パスワード' ? 'password' : t === '検索' ? 'search' : FIELD_KINDS[c.入力の種類] || 'text';
    const extra = t === 'パスワード' ? ' autocomplete="off"' : t === '検索' ? ` data-k-search="${escapeHtml(c.対象 || '')}"` : ty === 'email' ? ' autocomplete="email"' : ty === 'tel' ? ' autocomplete="tel"' : '';
    if (t === '検索') ctx.kitJs.add('form');
    return wrap(lab() + `<input class="fld-i" id="${fid}" name="${fid}" type="${ty}"${phA}${reqA}${extra}${desc}>` + err);
  }
  if (t === '文章') return wrap(lab() + `<textarea class="fld-i fld-ta" id="${fid}" name="${fid}" rows="5"${phA}${reqA}${desc}></textarea>` + err);
  if (t === '選ぶ') return wrap(lab() + `<select class="fld-i" id="${fid}" name="${fid}"${reqA}${desc}>${ph ? `<option value="">${escapeHtml(ph)}</option>` : ''}${opts.map((o) => `<option>${escapeHtml(o)}</option>`).join('')}</select>` + err);
  if (t === 'ひとつ' || t === 'いくつでも') {
    const ty = t === 'ひとつ' ? 'radio' : 'checkbox';
    return wrap(lab('legend') + opts.map((o, i) => `<label class="fld-o"><input type="${ty}" name="${fid}" value="${escapeHtml(o)}"${i === 0 && ty === 'radio' ? reqA : ''}>${escapeHtml(o)}</label>`).join('') + err, 'fieldset');
  }
  if (t === '確認') return wrap(`<label class="fld-o"><input type="checkbox" id="${fid}" name="${fid}"${reqA}${desc}>${name}${reqMark}</label>` + err);
  if (t === 'ファイル') return wrap(lab() + `<input class="fld-i" id="${fid}" name="${fid}" type="file"${reqA}${desc} aria-label="${escapeHtml(c.字 || 'ファイルを選ぶ')}">` + err);
  return '';
}

// 飛び先の名前(第 4 版 11 章)。決まりに合う時だけ HTML の id にする
const anchorId = (el) => (typeof el.飛び先 === 'string' && ANCHOR.test(el.飛び先) ? el.飛び先 : '');
const idA = (el) => (anchorId(el) ? ` id="${anchorId(el)}"` : '');
const textHtml = (s) => escapeHtml(s).replace(/\r\n|\r|\n/g, '<br>');

// kit(決まった形の部品)。名簿に行がある型だけ描く。行が無い型は何も出さない
const BAD_TAG = /<\s*(style|script)|<[^>]*\s(style|on[a-z]+)\s*=/i; // 出す HTML の札(style=・<style・<script・on…=)
function kitHtml(ctx, el, where) {
  const row = kitRowFor(el);
  if (!row) return '';
  const v = valuesFor(row, el.中身.値, 'html');
  // 2 つ目の引数 = サイトのページの名簿(メニュー・ページの案内が使う)。名前は escape 済み・ファイル名は model の決まり(英小文字・数字・「-」)のもの
  const pages = { ページ: ctx.site.ページ.map((p) => ({ 名前: escapeHtml(p.名前), ファイル名: p.ファイル名 })), 今: ctx.page.ファイル名 };
  const inner = typeof row.html === 'function' ? row.html(v, pages) : '';
  const motionA = motionAttrs(el, ctx);
  const cls = toClass(el.id);
  const html = `<div class="${cls} kit kit-${row.クラス}" id="${escapeHtml(anchorId(el) || el.id)}"${motionA}>${typeof inner === 'string' ? inner : ''}</div>`;
  if (BAD_TAG.test(html)) {
    warn(ctx, where, 'この部品の形が決まりに合わないので、出していません', '部品を出さない');
    return '';
  }
  if (typeof row.js === 'string' && KIT_CLASS_RE.test(row.js)) ctx.kitJs.add(row.js);
  return html;
}

function elHtml(ctx, el, where) {
  const cls = toClass(el.id);
  const mo = motionAttrs(el, ctx);
  const c = el.中身 || {};
  if (el.種類 === 'box') {
    let kids = (Array.isArray(el.子) ? el.子 : []).map((k, i) => elHtml(ctx, k, `${where}/子[${i}]`)).join('');
    if (ctx.mode !== 'canvas') { // 流れる帯など: 名簿の行が、中身の包み方を決める(編集の窓では包まない)
      for (const { row, raw } of motionRowsFor(el)) {
        if (typeof row.包む !== 'function') continue;
        const w = row.包む(kids, valuesFor(row, raw, 'html'));
        if (typeof w === 'string' && !BAD_TAG.test(w)) { kids = w; if (typeof row.js === 'string' && KIT_CLASS_RE.test(row.js)) ctx.kitJs.add(row.js); } // 横に送る(K5): 包んだ時だけ、その JS を読む
      }
    }
    return `<div class="${cls} box" id="${escapeHtml(anchorId(el) || el.id)}"${mo}>${kids}</div>`;
  }
  if (el.種類 === 'text') {
    const tag = c.見出しの段 && ['h1', 'h2', 'h3', 'p'].includes(c.見出しの段) ? c.見出しの段 : 'p';
    if (tag === 'h1') ctx.h1++;
    let body = textHtml(c.字);
    for (const { row, raw } of motionRowsFor(el)) { // 数が増える・1 字ずつ(K3): 最初から終わりの形を書き、motion.js を足す
      if (typeof row.本文 !== 'function') continue;
      const w = row.本文(valuesFor(row, raw, 'html'), body);
      if (typeof w === 'string' && !BAD_TAG.test(w)) { body = w; ctx.motion = true; }
    }
    const h = hrefOf(ctx, c.リンク, `${where}/中身/リンク`);
    const inner = h ? `<a href="${escapeHtml(h.href)}"${h.rel}>${body}</a>` : body;
    return `<${tag} class="${cls} txt"${idA(el)}${mo}>${inner}</${tag}>`;
  }
  if (el.種類 === 'button') {
    const h = hrefOf(ctx, c.リンク, `${where}/中身/リンク`);
    if (h) return `<a class="${cls} btn"${idA(el)} href="${escapeHtml(h.href)}"${h.rel}${mo}>${textHtml(c.字)}</a>`;
    return `<button type="button" class="${cls} btn"${idA(el)}${mo}>${textHtml(c.字)}</button>`;
  }
  if (el.種類 === 'qa') {
    return `<details class="${cls} qa"${idA(el)}${mo}><summary class="qa-q">${escapeHtml(c.問い)}</summary><p class="qa-a">${textHtml(c.答え)}</p></details>`;
  }
  if (el.種類 === 'kit') return kitHtml(ctx, el, where);
  if (el.種類 === 'video') return videoHtml(ctx, el, where, cls, mo);
  if (el.種類 === 'form') {
    const was = ctx.inForm;
    ctx.inForm = true; // 写さずに立てて戻す(h1 の数・動き・動画の札を親と共有する)
    const kids = (Array.isArray(el.子) ? el.子 : []).map((k, i) => elHtml(ctx, k, `${where}/子[${i}]`)).join('');
    ctx.inForm = was;
    const msg = typeof c.送信後の文 === 'string' && c.送信後の文 !== '' ? c.送信後の文 : FORM_THANKS;
    if (ctx.mode === 'canvas') return `<div class="${cls} box form"${idA(el)}${mo}>${kids}</div>`;
    ctx.kitJs.add('form');
    return `<form class="${cls} box form"${idA(el)} novalidate data-k-form="1"${mo}>${kids}<p class="k-form-msg" role="status" hidden>${textHtml(msg)}</p></form>`;
  }
  if (el.種類 === 'field') return fieldHtml(ctx, el, where, cls, mo);
  // image
  if (c.絵 === '') { // まだ入れていない絵(3-3): 書き出しでは出さず、「気をつける事」に出す。窓には、場所だけ残す
    warn(ctx, `${where}/中身/絵`, '絵の入っていない絵があります。絵を入れるか、この部品を消してください', '絵が空');
    return ctx.mode === 'canvas' ? `<img class="${cls} pic" alt=""${mo}>` : '';
  }
  const a = ctx.assets.get(c.絵);
  const alt = typeof c.説明 === 'string' ? c.説明 : '';
  if (!a) warn(ctx, `${where}/中身/絵`, '選んだ絵が見つかりません', '絵なし');
  else ctx.used.set(a.id, { id: a.id, ファイル: a.ファイル, 種類: a.種類 });
  if (alt === '') warn(ctx, `${where}/中身/説明`, '絵の説明が空です(目の不自由な人に伝わりません)', '説明なし');
  let src = '';
  if (a) {
    const s = ctx.imgSrc ? ctx.imgSrc(a) : (ctx.mode === 'export' ? `img/${a.ファイル}` : null);
    if (typeof s === 'string' && s !== '') src = ` src="${escapeHtml(s)}"`;
  }
  const da = ctx.mode === 'canvas' && a ? ` data-asset="${escapeHtml(a.id)}"` : '';
  return `<img class="${cls} pic"${idA(el)}${src}${da} alt="${escapeHtml(alt)}"${mo}>`;
}

export function renderPage(site, pageId, opts = {}) {
  assertSite(site);
  const mode = opts.mode === 'canvas' ? 'canvas' : 'export';
  const page = findPage(site, pageId);
  const ctx = makeCtx(site, page, { mode, imgSrc: opts.imgSrc });
  const body = `<div class="site">${elHtml(ctx, page.中身, `ページ(${page.id})/中身`)}</div>`;
  if (ctx.h1 === 0) warn(ctx, `ページ(${page.id})`, 'このページには見出し(h1)がありません', 'h1なし');
  if (ctx.h1 > 1) warn(ctx, `ページ(${page.id})`, '見出し(h1)が 2 つ以上あります。1 つにしてください', 'h1が多い');
  let html = body;
  if (mode === 'export') {
    html = [
      '<!DOCTYPE html>',
      '<html lang="ja">',
      '<head>',
      '<meta charset="utf-8">',
      ctx.video ? `<meta http-equiv="Content-Security-Policy" content="${CSP_TEXT_VIDEO}">` : CSP_META,
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
      `<title>${escapeHtml(page.名前)} - ${escapeHtml(site.名前)}</title>`,
      '<link rel="stylesheet" href="style.css">',
      ...(ctx.motion ? ['<script src="motion.js" defer></script>'] : []),
      ...[...ctx.kitJs].map((j) => `<script src="kits/${j}.js" defer></script>`),
      '</head>',
      '<body>',
      body,
      '</body>',
      '</html>',
      '',
    ].join('\n');
  }
  return { html, 動きあり: ctx.motion, 知らせ: ctx.warnings, 使う絵: [...ctx.used.values()], 部品JS: [...ctx.kitJs] };
}

export function renderSite(site) {
  assertSite(site);
  const files = {};
  const warnings = [];
  const used = new Map();
  let motion = false;
  const kitJs = new Set();
  for (const p of site.ページ) {
    const r = renderPage(site, p.id, { mode: 'export' });
    files[`${p.ファイル名}.html`] = r.html;
    warnings.push(...r.知らせ);
    motion = motion || r.動きあり;
    for (const a of r.使う絵) used.set(a.id, a);
    for (const j of r.部品JS) kitJs.add(j);
  }
  files['style.css'] = renderCss(site);
  return { files, 動きあり: motion, 知らせ: warnings, 使う絵: [...used.values()], 部品JS: [...kitJs] };
}

