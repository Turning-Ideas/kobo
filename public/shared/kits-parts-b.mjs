// kits-parts-b.mjs : 部品・動きのテンプレート K5(設計書 4-2 の表の 16〜19)。名簿 kits.mjs の KIT_ROWS に足す行。
// 16 横に送る(箱の見た目。JS は kits/carousel.js)/ 17 メニュー / 18 ページの案内。
// 19 商品カード = 集まり(add-panel.js の setProductCard)+ 見た目「さわると」(K1 の kitHoverCard)。新しい行は足さない(下の「数え方」)。
// 20 問い合わせは入れない(2026-12-07 の決定)。元の HTML は見ていない(地図の説明から書いた)。
// 注意: このファイルを先に読み込まない(kits.mjs から読む。kits-parts-a と同じ)。
//
// 数え方: 名簿の行は 3(横に送る・メニュー・ページの案内)。商品カードは、新しい型も新しい見た目の名前も持たない
//   (箱の組=集まり、と、今ある「さわると」)ので、名簿に行を足さない。words.mjs の KIT_IDS の kitProductCard は、左の欄のカードの名前だけ。
//
// 決まり(K1〜K4 と同じ):
//  - 16 は model の「見た目」(STYLE_NAMES)の名前(横に送る・送る間隔・点の色)。値は PC の見た目に書く。値は名簿の物だけ。色は #RRGGBB だけ。
//    17・18 は部品(種類 kit)。値は 中身.値。
//  - 横に送る: JS が無くても、横に並んだまま手で送れる(scroll-snap)。字は隠れない(子は箱の幅を越えない)。
//    箱の中身は、描く部品が 1 つの入れもの(.k5-car > .k5-track)で包む(row.包む)。編集の窓(canvas)では包まず、箱が横に送れるだけ。
//    矢印・点・自動送りは kits/carousel.js が足す(値は data- 属性。編集の窓・動きを減らす設定では自動送りしない)。
//  - メニュー・ページの案内の中は、サイトのページの名簿(html の 2 つ目の引数)から作る。リンクは同じサイトのファイル名(英小文字・数字・「-」)だけ。
//    外の URL は受けない。今のページに aria-current="page"。
//  - メニュー: <details><summary>。広い幅(768px 以上)では横(または縦)に並んで見え、三本線は消える(::details-content が使える版だけ。
//    使えない版は、広い幅でも三本線から開く)。スマホ幅では三本線から開く。JS は要らない。
//  - 三本線は CSS だけで描く(絵記号の画像・SVG は置かない)。style 属性・!important は使わない。
import { defineKit } from './kits.mjs';

const has = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const pcBlock = (el) => (el && typeof el === 'object' && has(el.見た目, 'pc') && el.見た目.pc && typeof el.見た目.pc === 'object' ? el.見た目.pc : null);
const rgba = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;
const lum = (hex) => {
  const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
const STILL = 'html:not([data-still])'; // 編集の窓の印が無い時だけ
const FILE = /^[a-z0-9-]{1,40}$/; // ページのファイル名(model の決まりと同じ)。これ以外は、リンクにしない

// ---------- 16 横に送る(箱) ----------
const GAP_MS = { ゆっくり: 8000, ふつう: 5000, 速い: 3000 }; // 自動送りの間隔(速くても 3 秒)
const SLIDE_MS = { ゆっくり: 900, ふつう: 500, 速い: 250 }; // 1 枚を送る時間(第 4 版 11 章)
const carousel = defineKit({
  id: 'kitCarousel',
  クラス: 'k-carousel',
  区分: '動き',
  型: '横に送る',
  項目: [
    { 名前: '送り方', 型: '選ぶ', 選べる物: ['手で', '自動で'], 既定: '手で' },
    { 名前: '間隔', 型: '選ぶ', 選べる物: ['ゆっくり', 'ふつう', '速い'], 既定: 'ふつう' },
    { 名前: '点の色', 型: '色', 既定: '#336699' },
    // 第 4 版 11 章: 向き・見える数(1〜7)・送る速さ・乗せると止まる。カードの間は、箱の「すき間」
    { 名前: '向き', 型: '選ぶ', 選べる物: ['横', '縦'], 既定: '横' },
    { 名前: '見える数', 型: '整数', 範囲: [1, 7], 既定: 1 },
    { 名前: '送る速さ', 型: '選ぶ', 選べる物: ['ゆっくり', 'ふつう', '速い'], 既定: 'ふつう' },
    { 名前: '乗せると止まる', 型: '選ぶ', 選べる物: ['はい', 'いいえ'], 既定: 'はい' },
  ],
  当てる(el) {
    const b = pcBlock(el);
    if (!b || el.種類 !== 'box' || !has(b, '横に送る')) return null;
    return { 送り方: b.横に送る, 間隔: b.送る間隔, 点の色: b.点の色, 向き: b.送る向き, 見える数: b.見える数, 送る速さ: b.送る速さ, 乗せると止まる: b.乗せると止まる };
  },
  // 中身(子の HTML)を、横に送る入れものに包む。データは data- 属性(自動送りと間隔)。JS が無くても、手で送れる
  包む(inner, v) {
    const auto = v.送り方 === '自動で' ? ' data-auto="1"' : '';
    const more = ` data-n="${v.見える数}" data-sp="${SLIDE_MS[v.送る速さ]}"${v.向き === '縦' ? ' data-dir="y"' : ''}${v.乗せると止まる === 'はい' ? ' data-hover="1"' : ''}`;
    return `<div class="k5-car"${auto} data-ms="${GAP_MS[v.間隔]}"${more}><div class="k5-track" role="group" aria-label="横に送る" tabindex="0">${inner}</div></div>`;
  },
  css(v, c) {
    const T = `${c} .k5-track`;
    return [
      `${c}{--k5c:${v.点の色}}`,
      `${c}>.k5-car{position:relative;flex:none;width:100%;min-width:0;gap:inherit}`,
      `${T}{display:flex;position:relative;gap:inherit;overflow-x:auto;scroll-snap-type:x mandatory}`,
      `${T}>*{flex:none;max-width:100%;scroll-snap-align:start}`,
      `${T}:focus-visible{outline:2px solid var(--k5c);outline-offset:2px}`,
      // JS が矢印と点を足した時(data-k5)だけ、横の棒は隠す(JS が無い時は、棒で送れる事が見える)
      `${c} .k5-car[data-k5] .k5-track{scrollbar-width:none}`,
      `${c} .k5-car[data-k5] .k5-track::-webkit-scrollbar{display:none}`,
      // JS が足す矢印と点
      `${c} .k5-btn{position:absolute;top:calc(50% - 20px);z-index:1;width:40px;height:40px;padding:0;border:0;border-radius:50%;background:rgba(0,0,0,0.6);color:#ffffff;font-size:24px;line-height:40px;text-align:center;cursor:pointer}`,
      `${c} .k5-prev{left:8px}`,
      `${c} .k5-next{right:8px}`,
      `${c} .k5-btn:focus-visible,${c} .k5-dot:focus-visible{outline:2px solid var(--k5c);outline-offset:2px}`,
      `${c} .k5-dots{display:flex;justify-content:center;gap:8px;padding-top:8px}`,
      `${c} .k5-dot{width:12px;height:12px;padding:0;border:0;border-radius:50%;background:${rgba(v.点の色, 0.3)};cursor:pointer}`,
      `${c} .k5-dot[aria-current=true]{background:var(--k5c)}`,
      `${c} .k5-pause{min-width:28px;height:24px;margin-left:8px;padding:0 6px;border:0;border-radius:12px;background:rgba(0,0,0,0.6);color:#ffffff;font-size:12px;line-height:24px;cursor:pointer}`,
      `${c} .k5-pause:focus-visible{outline:2px solid var(--k5c);outline-offset:2px}`,
      // 縦に送る(第 4 版 11 章): 高さは JS が、見える数のカードに合わせる
      `${c} .k5-car[data-dir=y] .k5-track{flex-direction:column;overflow-x:hidden;overflow-y:auto;scroll-snap-type:y mandatory}`,
      `${c} .k5-car[data-dir=y][data-k5] .k5-track{scrollbar-width:none}`,
      // 編集の窓: 包まないので、箱そのものが横に送れる
      `html[data-still] ${c}{flex-wrap:nowrap;overflow-x:auto}`,
      `html[data-still] ${c}>*{flex:none;max-width:100%}`,
    ];
  },
  減らす(v, c) { // 自動送りは JS が止める。なめらかに動く決まりも使わない
    return [`${STILL} ${c} .k5-track{scroll-behavior:auto}`];
  },
  html: null,
  js: 'carousel',
});

// ---------- ページの名簿から作る(メニューとページの案内) ----------
function pageList(ctx) {
  const src = ctx && Array.isArray(ctx.ページ) ? ctx.ページ : [];
  return src.filter((p) => p && typeof p.名前 === 'string' && typeof p.ファイル名 === 'string' && FILE.test(p.ファイル名));
}
const links = (ctx) => pageList(ctx)
  .map((p) => `<li><a href="${p.ファイル名}.html"${ctx && p.ファイル名 === ctx.今 ? ' aria-current="page"' : ''}>${p.名前}</a></li>`).join('');

// ---------- 17 メニュー ----------
const menu = defineKit({
  id: 'kitMenu',
  クラス: 'k-menu',
  区分: '部品',
  型: 'メニュー',
  項目: [
    { 名前: '色', 型: '色', 既定: '#223355' },
    { 名前: '並び', 型: '選ぶ', 選べる物: ['横', '縦'], 既定: '横' },
  ],
  css(v, c) {
    const out = [
      `${c}{--k5c:${v.色}}`,
      `${c} .k5-menu{color:var(--k5c)}`,
      `${c} .k5-s{display:flex;align-items:center;gap:10px;padding:8px 4px;font-weight:700;cursor:pointer;list-style:none}`,
      `${c} .k5-s::-webkit-details-marker{display:none}`,
      `${c} .k5-s:focus-visible{outline:2px solid var(--k5c);outline-offset:2px}`,
      `${c} .k5-bars{display:block;flex:none;width:22px;height:2px;background:var(--k5c);box-shadow:0 -7px 0 var(--k5c),0 7px 0 var(--k5c)}`,
      `${c} .k5-l{display:flex;flex-direction:column;gap:4px;margin:0;padding:8px 0;list-style:none}`,
      `${c} .k5-l a{display:block;padding:8px 12px;color:var(--k5c);text-decoration:none}`,
      `${c} .k5-l a:hover,${c} .k5-l a:focus-visible{text-decoration:underline}`,
      `${c} .k5-l a[aria-current=page]{font-weight:700;text-decoration:underline}`,
    ];
    // 広い幅: 開かなくても中が見える(三本線は消える)。::details-content が使えない版は、このままスマホの形
    const wide = [`${c} .k5-d::details-content{content-visibility:visible}`, `${c} .k5-s{display:none}`];
    if (v.並び === '横') wide.push(`${c} .k5-l{flex-direction:row;flex-wrap:wrap;gap:4px 16px}`);
    out.push(`@media (min-width:768px){@supports selector(::details-content){${wide.join('')}}}`);
    return out;
  },
  html(v, ctx) {
    return `<nav class="k5-menu" aria-label="メニュー"><details class="k5-d"><summary class="k5-s"><span class="k5-bars" aria-hidden="true"></span><span class="k5-st">メニュー</span></summary><ul class="k5-l">${links(ctx)}</ul></details></nav>`;
  },
  js: null,
});

// ---------- 18 ページの案内 ----------
const nav = defineKit({
  id: 'kitNav',
  クラス: 'k-nav',
  区分: '部品',
  型: 'ページの案内',
  項目: [
    { 名前: '色', 型: '色', 既定: '#336699' },
    { 名前: '印の形', 型: '選ぶ', 選べる物: ['下線', '丸', '背景'], 既定: '下線' },
  ],
  css(v, c) {
    const A = `${c} .k5-nl a`;
    const cur = `${A}[aria-current=page]`;
    const out = [
      `${c}{--k5c:${v.色}}`,
      `${c} .k5-nl{display:flex;flex-wrap:wrap;gap:8px 12px;margin:0;padding:0;list-style:none}`,
      `${A}{display:block;padding:6px 14px;border:2px solid transparent;border-radius:999px;color:inherit;text-decoration:none}`,
      `${A}:hover,${A}:focus-visible{text-decoration:underline}`,
    ];
    if (v.印の形 === '下線') {
      out.push(`${cur}{text-decoration:underline;text-decoration-thickness:3px;text-decoration-color:var(--k5c);text-underline-offset:6px;font-weight:700}`);
    } else if (v.印の形 === '丸') {
      out.push(`${cur}{border-color:var(--k5c);font-weight:700}`);
    } else {
      out.push(`${cur}{background:var(--k5c);color:${lum(v.色) > 0.5 ? '#111111' : '#ffffff'};font-weight:700}`);
    }
    return out;
  },
  html(v, ctx) {
    return `<nav class="k5-nav" aria-label="ページの案内"><ul class="k5-nl">${links(ctx)}</ul></nav>`;
  },
  js: null,
});

export const KITS_PARTS_B = Object.freeze([carousel, menu, nav]);
