// 芯: 保存の HTML の「見た目の所」と、全体を 1 つの HTML にする関数(ネット版の設計書 N10・3-1)。
// ブラウザでも Node でも同じに動く。`node:`・Buffer・innerHTML・DOMParser・eval・Function は使わない。ファイルにも通信にも触れない。
//
//   buildSaveHtml({ site, images, render, strip, savedAt })
//       site    … サイト(作る画面の中身)
//       images  … { '名前.png': Uint8Array, … }(サイトの絵の名簿にある全部。隠した絵も。撮影情報はここでも外す)
//       render  … 書き出しの描き方 renderSite(public/shared/render.mjs)。呼ぶ側が渡す(PC 版の試験を守るため render.mjs は触らない)
//       strip   … 撮影情報をもう一度外す関数(省くと ./strip-meta.mjs の stripMeta。書き出しと同じ決まり)
//       savedAt … 保存した日時の文字(省くと今)
//     -> { ok:true, html, 名前, 知らせ, ページ数, 絵の数, バイト }
//          html … 3-1 の形の HTML 1 つの文字 / 名前 … `<サイトの名前>_工房.html`(saveFileName)
//      | { ok:false, status, message, errors? }   何も作らない
//
//   saveFileName(siteName) -> '<掃除した名前>_工房.html'   (\ / : * ? " < > | ・制御文字・前後の空白と点を外し、40 字まで。空なら site)
//   sha256Base64(text)     -> CSS の指紋(CSP の 'sha256-…' に入れる文字。同期の SHA-256)
//   SAVE_VIEW_CSS          -> ページの切りかえの CSS(JS なし。:target と :has)
//
// 作り方: 書き出しの描き方の結果(planExport)を、あとから書きかえて 1 つにする(render.mjs は触らない)。
//   各ページの <body> の中身 → <section id="page-<ファイル名>" class="koubou-page"> / 同じサイトのページへのリンク xxx.html → #page-xxx
//   (xxx.html#箱 → #箱。ページの切りかえの CSS が「箱を含むページ」も出す) / 絵 img/a1.png → data URI(使っていて隠していない絵だけ)
//   <script> の行(motion.js・部品の JS)と各ページの CSP の行は入れない。JS は 1 つも動かない(データの所は type=application/json で動かない)。
import { planExport, sha256Bytes } from './export-core.mjs';
import { stripMeta } from './strip-meta.mjs';
import { makeDataBlock, toBase64, DATA_ID } from './save-data.mjs';
import { NET_LIMITS } from './net-limits.mjs';

export const NOTE_TEXT = 'ノーコードサイト工房で保存したファイルです。続きは工房の「保存したファイルを開く」で';
export const NAME_MAX = 40;

// 1 ページ目だけ見える → リンク(#page-xxx か、箱を含むページ)で切りかわる。JS なし
export const SAVE_VIEW_CSS = [
  '.koubou-note{margin:0;padding:8px 12px;background:#fff8d6;color:#333333;font-size:14px;line-height:1.5;text-align:center;border-bottom:1px solid #e6d98f}',
  '.koubou-page{display:none}',
  '.koubou-page:first-of-type{display:block}',
  'main:has(:target)>.koubou-page:first-of-type{display:none}',
  'main:has(:target)>.koubou-page:target,main:has(:target)>.koubou-page:has(:target){display:block}',
].join('\n');

const fail = (status, message, extra = {}) => ({ ok: false, status, message, ...extra });
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8');
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };

// ---- ファイルの名前 ----
export function saveFileName(siteName) {
  let s = typeof siteName === 'string' ? siteName : '';
  s = s.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '');
  const trimEnds = (t) => t.replace(/^[\s.]+|[\s.]+$/g, '');
  s = trimEnds(s);
  s = trimEnds(Array.from(s).slice(0, NAME_MAX).join(''));
  if (s === '') s = 'site';
  return `${s}_工房.html`;
}

// ---- SHA-256(同期。本体は export-core.mjs の sha256Bytes。書き出しの字の指紋と同じ 1 つを使う) ----
export function sha256Base64(text) { return toBase64(sha256Bytes(enc.encode(String(text)))); }

const escText = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// ---- 作る ----
export function buildSaveHtml({ site, images = {}, render, strip = stripMeta, savedAt } = {}) {
  if (typeof render !== 'function') return fail(500, '保存できませんでした。もう一度試してください');
  if (!site || !Array.isArray(site.ページ) || site.ページ.length === 0) return fail(422, '保存できませんでした。ページがありません');

  // 絵の名簿と、渡された絵の組が同じ(読み戻しで断られる形を、先に止める)
  const listed = (site.絵 || []).map((a) => a.ファイル);
  const given = Object.keys(images);
  if (listed.length !== given.length || listed.some((f) => !has(images, f))) {
    return fail(422, '保存できませんでした。絵の名簿と、絵のファイルが合っていません');
  }
  let total = 0;
  for (const f of given) total += images[f].length;
  if (total > NET_LIMITS.imagesTotalBytes) return fail(413, `絵の合計が大きすぎます(${Math.floor(NET_LIMITS.imagesTotalBytes / 1048576)}MB まで)`);

  // 撮影情報は、データの所に入れる絵からも外す(隠した絵も。書き出しと同じ芯)
  const clean = {};
  for (const f of given) {
    let r = null;
    try { r = strip(images[f]); } catch { r = null; }
    if (!r || !r.ok) return fail(422, `絵(${String(f).slice(0, 48)})が読めなかったので、保存できませんでした`);
    clean[f] = r.data;
  }

  // 書き出しの決まりで、ページ・使う絵を決める(描き方・隠した絵・撮影情報は書き出しと同じ芯)
  const plan = planExport({
    site, render,
    readMotion: () => new Uint8Array(1), // 動きの JS は入れない(要る事の確かめだけ通す)
    readKit: () => new Uint8Array(1),
    readImage: (f) => (has(clean, f) ? clean[f] : null),
    strip,
  });
  if (!plan.ok) return fail(plan.status, plan.message, plan.errors ? { errors: plan.errors } : {});

  const names = new Set(site.ページ.map((p) => p.ファイル名));
  const dataUri = new Map();
  for (const [rel, bytes] of plan.plan) {
    const m = /^img\/(.+)\.([a-z]+)$/.exec(rel);
    if (m) dataUri.set(rel.slice(4), `data:${MIME[m[2]] || 'application/octet-stream'};base64,${toBase64(bytes)}`);
  }

  const sections = [];
  for (const p of site.ページ) {
    const text = dec.decode(plan.plan.get(`${p.ファイル名}.html`) || new Uint8Array());
    const a = text.indexOf('<body>\n');
    const b = text.lastIndexOf('\n</body>');
    if (a < 0 || b < a) return fail(500, '保存できませんでした。もう一度試してください');
    let body = text.slice(a + 7, b);
    body = body.replace(/href="([a-z0-9-]+)\.html(#[^"]*)?"/g, (all, n, hash) => (names.has(n) ? `href="${hash || `#page-${n}`}"` : all));
    body = body.replace(/ src="img\/([^"]*)"/g, (all, f) => (dataUri.has(f) ? ` src="${dataUri.get(f)}"` : '')); // 写していない絵は、道を残さない
    sections.push(`<section id="page-${p.ファイル名}" class="koubou-page">${body}</section>`);
  }

  const css = `${dec.decode(plan.plan.get('style.css') || new Uint8Array())}\n${SAVE_VIEW_CSS}\n`;
  const hash = sha256Base64(css);
  const csp = `default-src 'none'; img-src data:; style-src 'sha256-${hash}'; base-uri 'none'; form-action 'none'`;
  const data = makeDataBlock({ site, images: clean, savedAt });
  const html = [
    '<!doctype html>',
    '<html lang="ja"><head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<meta name="robots" content="noindex"><title>${escText(site.名前)}</title>`,
    `<style>${css}</style>`,
    '</head><body>',
    `<p class="koubou-note">${NOTE_TEXT}</p>`,
    '<main>',
    ...sections,
    '</main>',
    data,
    '</body></html>',
    '',
  ].join('\n');

  // 最後の砦: <script は、データの所の 1 つだけ(大文字小文字を問わない)。data: 以外の src は無い(" ' 無し のどれも見る)
  const scripts = (html.match(/<script/gi) || []).length;
  const outsideData = html.replace(data, ''); // データの所は、サイトの文字をそのまま持つので、src の見張りから外す
  if (scripts !== 1 || !html.includes(`id="${DATA_ID}"`) || /\ssrc\s*=\s*(?!["']?data:)/i.test(outsideData)) return fail(500, '保存できませんでした。もう一度試してください');
  const bytes = enc.encode(html).length;
  if (bytes > NET_LIMITS.saveHtmlBytes) return fail(413, `ファイルが大きすぎます(${Math.floor(NET_LIMITS.saveHtmlBytes / 1048576)}MB まで)`);
  return { ok: true, html, 名前: saveFileName(site.名前), 知らせ: plan.知らせ, ページ数: sections.length, 絵の数: dataUri.size, バイト: bytes };
}
