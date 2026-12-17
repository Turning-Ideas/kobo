// public/v4/box-fit.js : はみ出したら、箱の高さを自動で大きくする見張り(設計書 書き戻し1_自由度 5 章「3・4 高さ」・6 章。単位 F4)
// 部品の口(app.js の約束)。import しただけでは画面に触れない(planFit は Node の試験でそのまま動く)。
//
// 守る事: ① この中の JS に日本語を直接書かない(サイトの値の名前は下の K に \uXXXX で持つ)。② innerHTML・style 属性・style タグは使わない。
//   ③ 全部の変更は studio.change を通す({amend:true}=直前の変更と同じ 1 回の「戻す」にまとめる)。
//
// ■ 計画の関数(画面なしで試せる)
//   planFit(site, pageId, rects, {widthKind}) -> [{id, height: 数 | 'auto'}]   直す箱の一覧(無ければ空)
//     rects = id -> {x,y,w,h}(stage の数)を返す関数か、Map か、普通の物。測りに無い物は null/無し。
//     見るのは PC の幅('pc')の時だけ(それ以外は空)。
//     対象の箱: 今のページの箱(根も)で、① PC で効いている高さが px ② 「はみ出し」が「切る」でない ③ 子に PC で「位置: 自由」の物が 1 つ以上ある ④ PC の「形」が四角(か、形なし)。
//       形が四角以外の箱(丸・星 など)は、縦横の比を保つ物なので、高さだけを伸ばさない(伸ばすと形がくずれる。設計書 書き戻し 2 の 10-5)。
//     中身の下端 = 子(測りに無い物は除く)の下端のいちばん大きい物。並ぶ子がある時は、それに箱の下の内余白を足す。自由の子は下端そのまま。
//     箱の下端を 1px を超えてはみ出していたら、新しい高さ = 切り上げ(中身の下端 - 箱の上端)。2000 を超えるなら 'auto'(中身に合わせる)。小さくはしない。
// ■ 動き(mount)
//   人の変更の知らせ(change が 'apply' の時だけ。undo・redo・assets=絵の名簿だけ入れかえ・replace などでは動かない)のあと、窓の新しい測りが来てから見る(最長 2 秒)。
//   待つ間(直さない): 引いている間・字をその場で直している間(studio.textEditing)・文字を打つ欄(INPUT・TEXTAREA・contenteditable)に的がある間(右の欄の数の欄=履歴の「まとめ」が開いている間)。終わってから 1 回見る。
//   待つ間にページか幅が変わったら、その回は捨てる。
//   直す時は studio.change(…, {amend:true}) を 1 回(複数の箱もまとめて)。高さは PC の値(見た目.pc.高さ)だけ書く。
//   自分の直しの結果の知らせでまた直すのは、続けて 3 回まで。
//   人が自分で箱を小さくした時も、はみ出していれば戻る(中身が切れない守り。切りたい箱は「はみ出し: 切る」を選ぶ)。

import { locate, effectiveValue, ownValue, effectivePosition, readSize } from './props-place.js';
import { LIMITS } from '../shared/model.mjs';

const K = {
  pages: '\u30da\u30fc\u30b8',        // ページ
  body: '\u4e2d\u8eab',               // 中身
  kids: '\u5b50',                     // 子
  kind: '\u7a2e\u985e',               // 種類
  view: '\u898b\u305f\u76ee',         // 見た目
  height: '\u9ad8\u3055',             // 高さ
  overflow: '\u306f\u307f\u51fa\u3057', // はみ出し
  clip: '\u5207\u308b',               // 切る
  shape: '\u5f62',                    // 形
  square: '\u56db\u89d2',             // 四角
  pad: '\u5185\u4f59\u767d',          // 内余白
  auto: '\u4e2d\u8eab\u306b\u5408\u308f\u305b\u308b', // 中身に合わせる
  limSize: '\u5e45\u9ad8\u3055',      // 幅高さ
  measure: '\u6e2c\u308a',            // 測り
  state: '\u72b6\u614b',              // 状態
  drawn: '\u63cf\u3044\u305f\u6570',  // 描いた数
};
const MAX_H = LIMITS[K.limSize][1];
const MAX_DEPTH = 30;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function rectGetter(rects) {
  if (typeof rects === 'function') return rects;
  if (rects instanceof Map) return (id) => rects.get(id) || null;
  if (isObj(rects)) return (id) => (Object.prototype.hasOwnProperty.call(rects, id) ? rects[id] : null);
  return () => null;
}
const okRect = (r) => isObj(r) && [r.x, r.y, r.w, r.h].every((n) => typeof n === 'number' && Number.isFinite(n));

export function planFit(site, pageId, rects, { widthKind } = {}) {
  if (widthKind !== 'pc') return [];
  const pages = site && Array.isArray(site[K.pages]) ? site[K.pages] : [];
  const page = pages.find((p) => p && p.id === pageId);
  if (!page || !isObj(page[K.body])) return [];
  const rect = rectGetter(rects);
  const out = [];
  const walk = (el, depth) => {
    if (!isObj(el) || depth > MAX_DEPTH) return;
    const kids = Array.isArray(el[K.kids]) ? el[K.kids].filter(isObj) : [];
    if (el[K.kind] === 'box' && kids.length) fitOne(el, kids);
    for (const k of kids) walk(k, depth + 1);
  };
  const fitOne = (el, kids) => {
    const size = readSize(el, 'pc', K.height);
    if (size.unit !== 'px') return;
    if (effectiveValue(el, 'pc', K.overflow) === K.clip) return;
    const shape = ownValue(el, 'pc', K.shape);
    if (shape !== undefined && shape !== K.square) return; // 形が四角以外の箱は見ない(比を保つ物)
    if (!kids.some((k) => effectivePosition(k, 'pc') === 'free')) return;
    const box = rect(el.id);
    if (!okRect(box)) return;
    let free = -Infinity;
    let flow = -Infinity;
    for (const k of kids) {
      const r = rect(k.id);
      if (!okRect(r) || (r.w <= 0 && r.h <= 0)) continue; // 測りに無い物・大きさ 0(隠した物)は見ない
      const b = r.y + r.h;
      if (effectivePosition(k, 'pc') === 'free') free = Math.max(free, b); else flow = Math.max(flow, b);
    }
    const pad = effectiveValue(el, 'pc', K.pad);
    const padBottom = Array.isArray(pad) && typeof pad[2] === 'number' ? pad[2] : 0;
    const need = Math.max(free, flow === -Infinity ? -Infinity : flow + padBottom);
    if (need === -Infinity) return;
    if (need <= box.y + box.h + 1) return;
    const h = Math.ceil(need - box.y);
    out.push({ id: el.id, height: h > MAX_H ? 'auto' : h });
  };
  walk(page[K.body], 0);
  return out;
}

// 計画を draft に入れる(PC の高さだけ。タブレット・スマホの差分は触らない)。入れた数を返す
export function applyFit(draft, plan) {
  let n = 0;
  for (const p of plan) {
    const hit = locate(draft, p.id);
    if (!hit) continue;
    const el = hit.el;
    if (!isObj(el[K.view])) el[K.view] = {};
    if (!isObj(el[K.view].pc)) el[K.view].pc = {};
    el[K.view].pc[K.height] = p.height === 'auto' ? K.auto : p.height;
    n++;
  }
  return n;
}

export function mount(studio, opts = {}) {
  const POLL = 50;
  const WAIT_MAX = Number.isFinite(opts.waitMax) ? opts.waitMax : 2000;
  const CHAIN_MAX = 3;
  let token = 0;     // 新しい知らせが来たら古い待ちをやめる
  let chain = 0;     // 自分の直しから続けて直した回数
  let mine = false;  // 自分の直しの最中
  let nextChain = 0;

  const drawn = () => {
    const c = studio.canvas;
    const st = c && typeof c[K.state] === 'function' ? c[K.state]() : null;
    return st && typeof st[K.drawn] === 'number' ? st[K.drawn] : 0;
  };
  const doc = opts.doc || (typeof document !== 'undefined' ? document : null);
  const NOT_TYPING = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'color', 'image', 'range']);
  // 字を打っている最中か(直したい時に割りこまない)。履歴のまとめが開いているかを知る口が studio に無いので、的で代える
  const busy = () => {
    if (studio.dragging || studio.textEditing) return true;
    const a = doc && doc.activeElement;
    if (!a || !a.tagName) return false;
    const t = String(a.tagName).toUpperCase();
    if (t === 'TEXTAREA') return true;
    if (t === 'INPUT') return !NOT_TYPING.has(String(a.type || 'text').toLowerCase());
    return a.isContentEditable === true;
  };
  const live = () => !!(studio.overlay && studio.overlay.live());
  const rectOf = (id) => (studio.overlay ? studio.overlay.stageRectOf(id) : null);

  function run(my, d0) {
    const t0 = Date.now();
    let from = t0;
    const tick = () => {
      if (my !== token || studio.readOnly) return;
      if (busy()) { from = Date.now(); setTimeout(tick, POLL); return; } // 引いている間・字を打っている間は待つ
      if (drawn() > d0 && live()) { settle(); return; }
      if (Date.now() - from > WAIT_MAX) return; // 新しい測りが来ない: 古い数では直さない
      setTimeout(tick, POLL);
    };
    setTimeout(tick, POLL);
  }

  function settle() {
    if (studio.width().kind !== 'pc') return;
    const plan = planFit(studio.site.read(), studio.page(), rectOf, { widthKind: 'pc' });
    if (!plan.length) return;
    mine = true;
    nextChain = chain + 1;
    try { studio.change((draft) => { applyFit(draft, plan); }, { amend: true }); } finally { mine = false; }
  }

  studio.on((e) => {
    if (e && (e.type === 'page' || e.type === 'width')) { token++; chain = 0; return; } // 待つ間に見る所が変わった: その回は捨てる
    if (!e || e.type !== 'site') return;
    if (e.change === 'assets') return; // 絵の名簿だけの入れかえ: 形は変わらない。見ない・待ちも切らない
    if (e.change !== 'apply') { token++; chain = 0; return; } // undo・redo・replace など: 人の変更ではない
    if (mine) { chain = nextChain; } else { chain = 0; }
    if (chain >= CHAIN_MAX) { token++; return; } // 止まらない輪を作らない
    token++;
    run(token, drawn());
  });
  return { planFit };
}
