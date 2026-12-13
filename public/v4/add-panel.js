// public/v4/add-panel.js : 左の欄「足す」(設計書 第 4 版 2-1・2-2・4-3。単位 W10)
// 基本の部品と「集まり」4 つのカード。クリックで足す・真ん中へドラッグで置く・Alt を押しながら離すと「自由」(PC の幅だけ)。
// 守る事: この中の JS に日本語を直接書かない(コメントは可)。画面の字は words.mjs から。サイトの値の日本語の名前は、下の K の表に \uXXXX で持つ。
//   innerHTML は使わない。style 属性・style タグを書かない(JS からの el.style.x は可)。
//
// 画面なしで試せる関数(W7「並びで動かす」も使う): dropTarget・freePlace・planAdd・applyAdd・buildItem・itemHeight・clickTarget。
//   点(窓の中の座標。窓の左上が 0,0。縮めは掛けない)と、窓の測り(canvas.js の 測り() の items=[[クラス, x, y, 幅, 高さ], ...])から、入る箱と順番を出す。
//
// dropTarget(site, pageId, pt, rects, opt) -> 入る先
//   pt={x,y}  rects=測りの返事({items})か items の配列
//   opt.skipId   動かす物の id(W7 用。この物と中の物には入らない。index は、この物を抜いた子の並びでの位置)
//   opt.height   入れる物の段数(既定 1。集まりは itemHeight(key))
//   opt.widthKind 'pc'|'tablet'|'phone'(箱の向きの読みに使う。既定 'pc')
//   戻り {ok:true, parentId, index, mode:'inside'|'before'|'after', anchorId|null, axis:'row'|'col', box:{x,y,w,h}, line:{x,y,w,h}|null}
//        {ok:false, reason:'outside'|'tooDeep'}   (線を出さない)
// freePlace(site, pageId, pt, rects, opt) -> {ok:true, parentId, left, top, box} か {ok:false, reason}   (Alt の「自由」。箱の左上からの距離)

import { LIMITS, newElement, walkElements } from '../shared/model.mjs';
import { NAMES, NOTICES } from './words.mjs';
import { icon } from './icons.mjs';
import { placeMode } from './place-mode.js';

// サイトの値・窓の口の日本語の名前(コメントが読み方)
const K = {
  pages: '\u30da\u30fc\u30b8',        // ページ
  body: '\u4e2d\u8eab',          // 中身
  kids: '\u5b50',            // 子
  kind: '\u7a2e\u985e',          // 種類
  look: '\u898b\u305f\u76ee',        // 見た目
  pos: '\u4f4d\u7f6e',           // 位置
  flow: '\u4e26\u3076',          // 並ぶ
  free: '\u81ea\u7531',          // 自由
  place: '\u7f6e\u304f\u6240',       // 置く所
  left: '\u5de6',            // 左
  top: '\u4e0a',             // 上
  height: '\u9ad8\u3055',        // 高さ
  width: '\u5e45',           // 幅
  auto: '\u4e2d\u8eab\u306b\u5408\u308f\u305b\u308b', // 中身に合わせる
  full: '\u3044\u3063\u3071\u3044',      // いっぱい
  assets: '\u7d75',          // 絵
  hidden: '\u96a0\u3059',        // 隠す
  text: '\u5b57',            // 字
  level: '\u898b\u51fa\u3057\u306e\u6bb5',   // 見出しの段
  dir: '\u4e26\u3073',           // 並び
  row: '\u6a2a',             // 横
  col: '\u7e26',             // 縦
  gap: '\u3059\u304d\u9593',         // すき間
  wrap: '\u6298\u308a\u8fd4\u3057',      // 折り返し
  wrapOn: '\u6298\u308a\u8fd4\u3059',    // 折り返す
  pad: '\u5185\u4f59\u767d',         // 内余白
  bg: '\u80cc\u666f',            // 背景
  round: '\u4e38\u307f',         // 丸み
  shadow: '\u5f71',          // 影
  weak: '\u5f31\u3044',          // 弱い
  align: '\u305d\u308d\u3048',       // そろえ
  middle: '\u771f\u3093\u4e2d',      // 真ん中
  size: '\u5b57\u306e\u5927\u304d\u3055',    // 字の大きさ
  weight: '\u5b57\u306e\u592a\u3055',    // 字の太さ
  measure: '\u6e2c\u308a',       // 測り(窓の口)
  limDepth: '\u6df1\u3055',      // 深さ(LIMITS の名前)
  limLeft: '\u7f6e\u304f\u5de6',     // 置く左
  limTop: '\u7f6e\u304f\u4e0a',      // 置く上
  limWh: '\u5e45\u9ad8\u3055',       // 幅高さ
  limCount: '\u8981\u7d20\u6570',    // 要素数
  samHead: '\u898b\u51fa\u3057',     // 見出し(サイトに入る見本の字)
  samText: '\u6587\u5b57\u3092\u5165\u308c\u3066\u304f\u3060\u3055\u3044', // 文字を入れてください
  samName: '\u5546\u54c1\u306e\u540d\u524d', // 商品の名前
  samPrice: '1,000\u5186',   // 1,000円
  // 第 4 版 10 章: セクションのひな形(サイトに入る見本の字と値の名前)
  justify: '\u5bc4\u305b', // 寄せ
  both: '\u4e21\u306f\u3057', // 両はし
  talign: '\u5b57\u306e\u5bc4\u305b', // 字の寄せ
  tcenter: '\u4e2d\u592e', // 中央
  alt: '\u8aac\u660e', // 説明
  kitType: '\u578b', // 型
  kitVals: '\u5024', // 値
  shape: '\u5f62', // 形
  room: '\u90e8\u5c4b', // 部屋
  t3d: '3D', // 3D
  wShop: '\u5e97\u306e\u540d\u524d', // 店の名前
  wNav1: '\u30e1\u30cb\u30e5\u30fc', // メニュー
  wNav2: '\u304a\u5e97\u306e\u3053\u3068', // お店のこと
  wNav3: '\u30a2\u30af\u30bb\u30b9', // アクセス
  wHero: '\u3053\u3053\u306b\u5927\u304d\u306a\u4e00\u8a00', // ここに大きな一言
  wHeroSub: '\u5e97\u306e\u826f\u3055\u3092 1\u301c2 \u884c\u3067\u66f8\u304d\u307e\u3059', // 店の良さを 1〜2 行で書きます
  wReserve: '\u3054\u4e88\u7d04\u306f\u3053\u3061\u3089', // ご予約はこちら
  wMenu: '\u30e1\u30cb\u30e5\u30fc', // メニュー
  wItem: '\u54c1\u306e\u540d\u524d', // 品の名前
  wPrice: '500\u5186', // 500円
  wHead: '\u898b\u51fa\u3057', // 見出し
  wBand: '\u3053\u3053\u306b\u6848\u5185\u306e\u4e00\u8a00', // ここに案内の一言
  wMore: '\u304f\u308f\u3057\u304f\u898b\u308b', // くわしく見る
  w3dHead: '\u5e97\u5185\u3092 3D \u3067\u898b\u308b', // 店内を 3D で見る
  w3dNote: '\u5e97\u306e\u4e2d\u3092\u3050\u308b\u3063\u3068\u898b\u3089\u308c\u307e\u3059', // 店の中をぐるっと見られます
  wMapHead: '\u30a2\u30af\u30bb\u30b9', // アクセス
  wMapAlt: '\u5730\u56f3\u306e\u7d75\u3092\u5165\u308c\u308b\u6240', // 地図の絵を入れる所
  wAddr: '\u4f4f\u6240: \u3053\u3053\u306b\u4f4f\u6240\u3092\u66f8\u304d\u307e\u3059', // 住所: ここに住所を書きます
  wContactHead: '\u304a\u554f\u3044\u5408\u308f\u305b', // お問い合わせ
  wTel: '\u96fb\u8a71: \u3053\u3053\u306b\u96fb\u8a71\u756a\u53f7', // 電話: ここに電話番号
  wMail: '\u30e1\u30fc\u30eb: \u3053\u3053\u306b\u30e1\u30fc\u30eb\u30a2\u30c9\u30ec\u30b9', // メール: ここにメールアドレス
  wMailBtn: '\u30e1\u30fc\u30eb\u3067\u554f\u3044\u5408\u308f\u305b\u308b', // メールで問い合わせる
  wCopy: '\u00a9 \u5e97\u306e\u540d\u524d', // © 店の名前
  wPicAlt: '\u7d75\u3092\u5165\u308c\u308b\u6240', // 絵を入れる所
};

// 自由で置く空の箱の、はじめの大きさ(px)
export const EMPTY_BOX = Object.freeze({ w: 320, h: 160 });
export const BASIC_KEYS = Object.freeze(['box', 'text', 'heading', 'image', 'button', 'qa']);
export const SET_KEYS = Object.freeze(['setHeadText', 'setThreeBoxes', 'setImageText', 'setProductCard']);
// 第 4 版 10 章: セクションのひな形(ワイヤーフレームの区切り)。押す・ページへ引く・作業スペースへ引く(足す欄と同じ手)
export const SECTION_KEYS = Object.freeze(['secHeader', 'secHero', 'secMenu', 'secText', 'secButton', 'sec3d', 'secMap', 'secContact', 'secFooter']);
const ICON_OF = {
  box: 'box', text: 'text', heading: 'text', image: 'assets', button: 'button', qa: 'part',
  setHeadText: 'text', setThreeBoxes: 'flow', setImageText: 'assets', setProductCard: 'box',
  secHeader: 'stackH', secHero: 'assets', secMenu: 'flow', secText: 'text', secButton: 'button', sec3d: 'part', secMap: 'assets', secContact: 'text', secFooter: 'stackH',
};
const BPS = ['pc', 'tablet', 'phone'];
const DRAG_START = 5; // これだけ動いたらドラッグ(px)

// ---------- 小さな道具(画面なし) ----------
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const kidsOf = (el) => (el && Array.isArray(el[K.kids]) ? el[K.kids] : []);
export const classOf = (id) => (/^e[0-9]+$/.test(id) ? id : `e-${id}`);

export function findPage(site, pageId) {
  const pages = site && Array.isArray(site[K.pages]) ? site[K.pages] : [];
  return pages.find((p) => p && p.id === pageId) || null;
}
// 木から探す。戻り {el, parent, index, depth}(ページの一番外の箱が depth 1)
export function locate(root, id) {
  const go = (el, parent, index, depth) => {
    if (!isObj(el) || depth > 20) return null;
    if (el.id === id) return { el, parent, index, depth };
    const ks = kidsOf(el);
    for (let i = 0; i < ks.length; i++) {
      const r = go(ks[i], el, i, depth + 1);
      if (r) return r;
    }
    return null;
  };
  return go(root, null, -1, 1);
}
function countAll(el, d = 0) {
  if (!isObj(el) || d > 20) return 0;
  return 1 + kidsOf(el).reduce((n, k) => n + countAll(k, d + 1), 0);
}
export function itemHeight(el, d = 0) {
  if (!isObj(el) || d > 20) return 0;
  return 1 + kidsOf(el).reduce((h, k) => Math.max(h, itemHeight(k, d + 1)), 0);
}

// 新しい id(今のサイトの全部のページで使われていない e1・e2 …)を、続けて出す物
export function allocIds(site) {
  const used = new Set();
  for (const p of (site && Array.isArray(site[K.pages]) ? site[K.pages] : [])) if (p && p[K.body]) walkElements(p[K.body], (el) => { if (typeof el.id === 'string') used.add(el.id); });
  let n = 1;
  return () => {
    while (used.has(`e${n}`)) n++;
    used.add(`e${n}`);
    return `e${n}`;
  };
}

// ---------- 足す物を作る ----------
function mk(nid, kind, patch) {
  const el = newElement({}, kind); // 部品の種類ごとの既定は model のまま
  el.id = nid();
  if (patch && patch.content) Object.assign(el[K.body], patch.content);
  if (patch && patch.look) el[K.look] = patch.look;
  return el;
}
const pcOnly = (pc, phone) => ({ pc, ...(phone ? { phone } : {}) });

// key: BASIC_KEYS か SET_KEYS。nid=allocIds の物。assets=絵の名簿(最初の絵を入れるため)
export function buildItem(key, nid, assets = []) {
  const first = Array.isArray(assets) ? (assets.find((a) => a && a[K.hidden] !== true) || assets[0]) : null;
  const imageId = first && typeof first.id === 'string' ? first.id : null;
  const image = (look) => { const e = mk(nid, 'image', look ? { look } : null); if (imageId) e[K.body][K.assets] = imageId; return e; };
  const para = (s = K.samText) => mk(nid, 'text', { content: { [K.text]: s } });
  const head = (level, s = K.samHead, size = 28) => mk(nid, 'text', { content: { [K.text]: s, [K.level]: level }, look: pcOnly({ [K.size]: size, [K.weight]: 700 }) });
  // ひな形の絵: 空(あとで入れる)。高さだけ決めた灰色の場所。説明に「〜を入れる所」
  const blank = (hgt, alt) => { const e = mk(nid, 'image', { look: pcOnly({ [K.width]: K.full, [K.height]: hgt }) }); e[K.body][K.assets] = ''; e[K.body][K.alt] = alt; return e; };
  const section = (bg) => mk(nid, 'box', { look: pcOnly({ [K.width]: K.full, [K.dir]: K.col, [K.gap]: 16, [K.pad]: [40, 24, 40, 24], ...(bg ? { [K.bg]: bg } : {}) }) });
  switch (key) {
    case 'box': case 'text': case 'button': case 'qa':
      return mk(nid, key);
    case 'heading':
      return mk(nid, 'text', { content: { [K.text]: K.samHead, [K.level]: 'h2' } });
    case 'image':
      return image(null);
    case 'setHeadText': {
      const box = mk(nid, 'box', { look: pcOnly({ [K.dir]: K.col, [K.gap]: 8 }) });
      box[K.kids] = [head('h2'), para()];
      return box;
    }
    case 'setThreeBoxes': {
      const box = mk(nid, 'box', { look: pcOnly({ [K.dir]: K.row, [K.gap]: 16, [K.wrap]: K.wrapOn }, { [K.dir]: K.col }) });
      box[K.kids] = [0, 1, 2].map(() => {
        const cell = mk(nid, 'box', { look: pcOnly({ [K.width]: '30%', [K.dir]: K.col, [K.pad]: [16, 16, 16, 16], [K.bg]: '#eef0f5', [K.round]: 8 }, { [K.width]: K.full }) });
        cell[K.kids] = [para()];
        return cell;
      });
      return box;
    }
    case 'setImageText': {
      const box = mk(nid, 'box', { look: pcOnly({ [K.dir]: K.row, [K.gap]: 24, [K.align]: K.middle, [K.wrap]: K.wrapOn }, { [K.dir]: K.col }) });
      const pic = image(pcOnly({ [K.width]: '45%' }, { [K.width]: K.full }));
      const side = mk(nid, 'box', { look: pcOnly({ [K.width]: '45%', [K.dir]: K.col, [K.gap]: 8 }, { [K.width]: K.full }) });
      side[K.kids] = [head('h3', K.samHead, 24), para()];
      box[K.kids] = [pic, side];
      return box;
    }
    case 'setProductCard': {
      const box = mk(nid, 'box', { look: pcOnly({ [K.dir]: K.col, [K.gap]: 12, [K.width]: 320, [K.pad]: [16, 16, 16, 16], [K.bg]: '#ffffff', [K.round]: 12, [K.shadow]: K.weak }, { [K.width]: K.full }) });
      box[K.kids] = [image(pcOnly({ [K.width]: K.full })), head('h3', K.samName, 22), para(K.samPrice), mk(nid, 'button')];
      return box;
    }
    // ---------- 第 4 版 10 章: セクションのひな形(色は灰色と白だけ。絵は空=あとで入れる) ----------
    case 'secHeader': {
      const box = mk(nid, 'box', { look: pcOnly({ [K.width]: K.full, [K.dir]: K.row, [K.justify]: K.both, [K.align]: K.middle, [K.wrap]: K.wrapOn, [K.gap]: 16, [K.pad]: [16, 24, 16, 24], [K.bg]: '#ffffff' }) });
      const nav = mk(nid, 'box', { look: pcOnly({ [K.dir]: K.row, [K.gap]: 24, [K.wrap]: K.wrapOn }) });
      nav[K.kids] = [K.wNav1, K.wNav2, K.wNav3].map((t) => para(t));
      box[K.kids] = [mk(nid, 'text', { content: { [K.text]: K.wShop, [K.level]: 'p' }, look: pcOnly({ [K.size]: 22, [K.weight]: 700 }) }), nav];
      return box;
    }
    case 'secHero': {
      const box = mk(nid, 'box', { look: pcOnly({ [K.width]: K.full, [K.dir]: K.col, [K.align]: K.middle, [K.gap]: 16, [K.pad]: [48, 24, 48, 24], [K.bg]: '#f3f4f6' }) });
      box[K.kids] = [blank(320, K.wPicAlt), mk(nid, 'text', { content: { [K.text]: K.wHero, [K.level]: 'h2' }, look: pcOnly({ [K.size]: 36, [K.weight]: 700, [K.talign]: K.tcenter }) }), para(K.wHeroSub), mk(nid, 'button', { content: { [K.text]: K.wReserve } })];
      return box;
    }
    case 'secMenu': {
      const box = section();
      const row = mk(nid, 'box', { look: pcOnly({ [K.width]: K.full, [K.dir]: K.row, [K.gap]: 16, [K.wrap]: K.wrapOn }, { [K.dir]: K.col }) });
      row[K.kids] = [0, 1, 2].map(() => {
        const card = mk(nid, 'box', { look: pcOnly({ [K.width]: '30%', [K.dir]: K.col, [K.gap]: 8, [K.pad]: [12, 12, 12, 12], [K.bg]: '#ffffff', [K.round]: 8 }, { [K.width]: K.full }) });
        card[K.kids] = [blank(160, K.wPicAlt), mk(nid, 'text', { content: { [K.text]: K.wItem, [K.level]: 'p' }, look: pcOnly({ [K.weight]: 700 }) }), para(K.wPrice)];
        return card;
      });
      box[K.kids] = [head('h2', K.wMenu), row];
      return box;
    }
    case 'secText': {
      const box = section();
      box[K.kids] = [head('h2', K.wHead), para()];
      return box;
    }
    case 'secButton': {
      const box = mk(nid, 'box', { look: pcOnly({ [K.width]: K.full, [K.dir]: K.row, [K.justify]: K.both, [K.align]: K.middle, [K.wrap]: K.wrapOn, [K.gap]: 16, [K.pad]: [32, 24, 32, 24], [K.bg]: '#eef0f5' }) });
      box[K.kids] = [para(K.wBand), mk(nid, 'button', { content: { [K.text]: K.wMore } })];
      return box;
    }
    case 'sec3d': {
      const box = section();
      const kit = mk(nid, 'kit', { look: pcOnly({ [K.width]: K.full }) });
      kit[K.body] = { [K.kitType]: K.t3d, [K.kitVals]: { [K.shape]: K.room } };
      box[K.kids] = [head('h2', K.w3dHead), kit, para(K.w3dNote)];
      return box;
    }
    case 'secMap': {
      const box = section();
      box[K.kids] = [head('h2', K.wMapHead), blank(240, K.wMapAlt), para(K.wAddr)];
      return box;
    }
    case 'secContact': {
      const box = section('#f3f4f6');
      box[K.kids] = [head('h2', K.wContactHead), para(K.wTel), para(K.wMail), mk(nid, 'button', { content: { [K.text]: K.wMailBtn } })];
      return box;
    }
    case 'secFooter': {
      const box = mk(nid, 'box', { look: pcOnly({ [K.width]: K.full, [K.dir]: K.col, [K.align]: K.middle, [K.gap]: 4, [K.pad]: [24, 24, 24, 24], [K.bg]: '#e5e7eb' }) });
      box[K.kids] = [mk(nid, 'text', { content: { [K.text]: K.wShop, [K.level]: 'p' }, look: pcOnly({ [K.weight]: 700 }) }), mk(nid, 'text', { content: { [K.text]: K.wCopy, [K.level]: 'p' }, look: pcOnly({ [K.size]: 14 }) })];
      return box;
    }
    default:
      throw new Error(`add-panel: unknown key ${key}`);
  }
}
export function itemHeightOf(key) {
  let n = 0;
  return itemHeight(buildItem(key, () => `x${++n}`, []));
}
const itemCountOf = (key) => { let n = 0; buildItem(key, () => `x${++n}`, []); return n; };

// ---------- 幅ごとの見た目を読む ----------
function effective(el, kind, name) { // 幅 kind で効いている値(pc → タブレット → スマホの順に引き継ぐ)
  const look = isObj(el && el[K.look]) ? el[K.look] : {};
  let v;
  for (const bp of BPS) {
    if (isObj(look[bp]) && look[bp][name] !== undefined) v = look[bp][name];
    if (bp === kind) break;
  }
  return v;
}
const isFreeAt = (el, kind) => effective(el, kind, K.pos) === K.free;

// ---------- 窓の測り ----------
function rectMap(rects) {
  const items = Array.isArray(rects) ? rects : rects && Array.isArray(rects.items) ? rects.items : [];
  const map = new Map();
  for (const it of items) if (Array.isArray(it) && it.length === 5) map.set(it[0], { x: it[1], y: it[2], w: it[3], h: it[4] });
  return map;
}
const rectOf = (map, el) => map.get(classOf(el.id)) || null;
const inRect = (r, p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
function distTo(r, p) {
  const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
  const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.h));
  return Math.hypot(dx, dy);
}
function axisOf(box, flow, map, kind) { // 子が並んでいる向き
  if (flow.length >= 2) {
    const a = rectOf(map, flow[0]), b = rectOf(map, flow[1]);
    return b.x >= a.x + a.w - 1 && b.y < a.y + a.h && b.y + b.h > a.y ? 'row' : 'col';
  }
  return effective(box, kind, K.dir) === K.row ? 'row' : 'col';
}
// 点を含む、いちばん深い箱(の道)。skipId の中には入らない
function boxPath(root, map, pt, skipId) {
  const rr = rectOf(map, root);
  if (!rr || !inRect(rr, pt)) return null;
  const path = [root];
  for (;;) {
    const node = path[path.length - 1];
    const hit = kidsOf(node).filter((k) => isObj(k) && k[K.kind] === 'box' && k.id !== skipId && rectOf(map, k) && inRect(rectOf(map, k), pt));
    if (!hit.length) break;
    path.push(hit[hit.length - 1]); // 重なる時は、あとに描かれる物
  }
  return path;
}

// ---------- 箱の端(となりへ入れる所) ----------
// 端の帯 = 箱の大きさの 4 分の 1(いちばん広くて 16px)。親の並びの向きの 2 辺。いちばん深い箱から外へ順に見て、最初に当たった所。
// 例外: 箱と親が同じ向きで、その端に中の物がぴったり付いている時は、外へ出さない(同じ線になるので、中の物の前・後ろを選ぶ)。
// 動かす物が箱の時は、同じ親の中のとなりの箱の「前の 30%・後ろの 30%」でも、そのとなりに入れる(帯どうし・カードどうしの入れかえ)。
const BAND_MAX = 16;
const SIB_ZONE = 0.3;
const flowOf = (box, skip, map, kind) => kidsOf(box).filter((k) => isObj(k) && k.id !== skip && !isFreeAt(k, kind) && rectOf(map, k));
function sideOf(pt, r, ax, zone) { // 'before' | 'after' | null
  const size = ax === 'row' ? r.w : r.h;
  const z = typeof zone === 'function' ? zone(size) : zone * size;
  const lo = ax === 'row' ? pt.x - r.x : pt.y - r.y;
  const hi = ax === 'row' ? r.x + r.w - pt.x : r.y + r.h - pt.y;
  if (lo >= z && hi >= z) return null;
  return lo <= hi ? 'before' : 'after';
}
function pickEdge(site, body, path, map, pt, skip, kind) {
  const src = skip ? locate(body, skip) : null;
  if (src && src.parent && src.el[K.kind] === 'box') {
    for (let i = 1; i < path.length; i++) {
      if (path[i - 1].id !== src.parent.id || isFreeAt(path[i], kind)) continue;
      const ax = axisOf(path[i - 1], flowOf(path[i - 1], skip, map, kind), map, kind);
      const side = sideOf(pt, rectOf(map, path[i]), ax, SIB_ZONE);
      if (side) return { i, mode: side };
    }
  }
  for (let i = path.length - 1; i >= 1; i--) {
    const b = path[i];
    if (isFreeAt(b, kind)) continue;
    const ax = axisOf(path[i - 1], flowOf(path[i - 1], skip, map, kind), map, kind);
    const r = rectOf(map, b);
    const side = sideOf(pt, r, ax, (size) => Math.max(1, Math.min(BAND_MAX, size / 4)));
    if (!side) continue;
    const inner = flowOf(b, skip, map, kind);
    if (inner.length && axisOf(b, inner, map, kind) === ax) {
      const c = rectOf(map, side === 'before' ? inner[0] : inner[inner.length - 1]);
      const gap = ax === 'row'
        ? (side === 'before' ? c.x - r.x : r.x + r.w - (c.x + c.w))
        : (side === 'before' ? c.y - r.y : r.y + r.h - (c.y + c.h));
      if (gap <= 1) continue;
    }
    return { i, mode: side };
  }
  return null;
}

export function dropTarget(site, pageId, pt, rects, opt = {}) {
  const page = findPage(site, pageId);
  if (!page || !page[K.body] || !pt) return { ok: false, reason: 'outside' };
  const kind = opt.widthKind || 'pc';
  const need = Number.isInteger(opt.height) && opt.height > 0 ? opt.height : 1;
  const skip = opt.skipId || null;
  const map = rectMap(rects);
  const path = boxPath(page[K.body], map, pt, skip);
  if (!path) return { ok: false, reason: 'outside' };
  let target = path[path.length - 1];
  let depth = path.length;
  let mode = 'inside';
  let anchor = null;
  const hit = pickEdge(site, page[K.body], path, map, pt, skip, kind);
  if (hit) {
    mode = hit.mode;
    anchor = path[hit.i];
    target = path[hit.i - 1];
    depth = hit.i;
  }
  if (depth + need > LIMITS[K.limDepth]) return { ok: false, reason: 'tooDeep' };
  const arr = kidsOf(target).filter((k) => !(isObj(k) && k.id === skip));
  const flow = arr.filter((k) => isObj(k) && !isFreeAt(k, kind) && rectOf(map, k));
  const axis = axisOf(target, flow, map, kind);
  if (!anchor && flow.length) {
    let best = null, bd = Infinity;
    for (const k of flow) { const d = distTo(rectOf(map, k), pt); if (d < bd) { bd = d; best = k; } }
    anchor = best;
    const r = rectOf(map, best);
    let before;
    if (axis === 'row') before = pt.y < r.y ? true : pt.y > r.y + r.h ? false : pt.x < r.x + r.w / 2;
    else before = pt.y < r.y + r.h / 2;
    mode = before ? 'before' : 'after';
  }
  const tr = rectOf(map, target);
  let index = arr.length;
  let line = null;
  if (anchor) {
    const ai = arr.findIndex((k) => k.id === anchor.id);
    index = mode === 'before' ? ai : ai + 1;
    const r = rectOf(map, anchor);
    line = axis === 'row'
      ? { x: mode === 'before' ? r.x : r.x + r.w, y: r.y, w: 2, h: r.h }
      : { x: r.x, y: mode === 'before' ? r.y : r.y + r.h, w: r.w, h: 2 };
  }
  return { ok: true, parentId: target.id, index, mode, anchorId: anchor ? anchor.id : null, axis, box: tr ? { ...tr } : null, line };
}

// Alt を離した所に「自由」で置く先。箱=点を含むいちばん深い箱。左・上=箱の左上からの距離(0〜2000・0〜10000)
export function freePlace(site, pageId, pt, rects, opt = {}) {
  const page = findPage(site, pageId);
  if (!page || !page[K.body] || !pt) return { ok: false, reason: 'outside' };
  const need = Number.isInteger(opt.height) && opt.height > 0 ? opt.height : 1;
  const map = rectMap(rects);
  const path = boxPath(page[K.body], map, pt, opt.skipId || null);
  if (!path) return { ok: false, reason: 'outside' };
  if (path.length + need > LIMITS[K.limDepth]) return { ok: false, reason: 'tooDeep' };
  const box = path[path.length - 1];
  const r = rectOf(map, box);
  const clamp = (v, [lo, hi]) => Math.max(lo, Math.min(hi, Math.round(v)));
  return { ok: true, parentId: box.id, left: clamp(pt.x - r.x, LIMITS[K.limLeft]), top: clamp(pt.y - r.y, LIMITS[K.limTop]), box: { ...r } };
}

// 置くモード(F3)でクリックした所に置く先。opt.mode='free' なら「自由」(点が左上)・'flow' なら入る線の所。
// 指が根(ページのいちばん外の箱)の外(下の空いた所など)なら、free は根の中にその点の左・上で、flow は根の終わりに。
export function placeTarget(site, pageId, pt, rects, opt = {}) {
  const free = opt.mode === 'free';
  const r = free ? freePlace(site, pageId, pt, rects, opt) : dropTarget(site, pageId, pt, rects, opt);
  if (r.ok) return free ? { ...r, free: true } : r;
  if (r.reason !== 'outside' || !pt) return r;
  const page = findPage(site, pageId);
  if (!page || !page[K.body]) return r;
  const root = page[K.body];
  const rr = rectOf(rectMap(rects), root);
  if (!rr) return r;
  const need = Number.isInteger(opt.height) && opt.height > 0 ? opt.height : 1;
  if (1 + need > LIMITS[K.limDepth]) return { ok: false, reason: 'tooDeep' };
  if (free) {
    const clamp = (v, [lo, hi]) => Math.max(lo, Math.min(hi, Math.round(v)));
    return { ok: true, free: true, parentId: root.id, left: clamp(pt.x - rr.x, LIMITS[K.limLeft]), top: clamp(pt.y - rr.y, LIMITS[K.limTop]), box: { ...rr } };
  }
  return { ok: true, parentId: root.id, index: kidsOf(root).length, mode: 'inside', anchorId: null, axis: 'col', box: { ...rr }, line: null };
}
// 先(dropTarget・freePlace・placeTarget の戻り)→ put に渡す形。kind = 今の幅の 'pc'|'tablet'|'phone'
export function targetOf(res, kind) {
  return res.free ? { parentId: res.parentId, free: { kind, left: res.left, top: res.top, boxH: res.box.h } } : { parentId: res.parentId, index: res.index };
}

// クリックで足す先(2-1): 選んでいる物が箱ならその箱の最後・箱でなければその物の次・何も無ければページの最後
export function clickTarget(site, pageId, selectedId) {
  const page = findPage(site, pageId);
  if (!page || !page[K.body]) return null;
  const root = page[K.body];
  if (selectedId) {
    const loc = locate(root, selectedId);
    if (loc && loc.el[K.kind] === 'box') return { parentId: loc.el.id, index: kidsOf(loc.el).length };
    if (loc && loc.parent) return { parentId: loc.parent.id, index: loc.index + 1 };
  }
  return { parentId: root.id, index: kidsOf(root).length };
}

// 足せるか(深さ 8 段・1 ページ 300 個)
export function planAdd(site, pageId, key, target) {
  const page = findPage(site, pageId);
  if (!page || !page[K.body] || !target) return { ok: false, reason: 'outside' };
  const loc = locate(page[K.body], target.parentId);
  if (!loc || loc.el[K.kind] !== 'box') return { ok: false, reason: 'outside' };
  if (loc.depth + itemHeightOf(key) > LIMITS[K.limDepth]) return { ok: false, reason: 'tooDeep' };
  if (countAll(page[K.body]) + itemCountOf(key) > LIMITS[K.limCount]) return { ok: false, reason: 'tooMany' };
  return { ok: true };
}

// 本物の木(draft)に足す。戻り {ok, id}。足せない時は {ok:false}(draft は変えない)
// target = {parentId, index} か、自由なら {parentId, free:{kind, left, top, boxH}}(kind = 今の幅の 'pc'|'tablet'|'phone'・boxH = 箱の今の高さ px)
export function applyAdd(draft, pageId, key, target, assets = []) {
  const plan = planAdd(draft, pageId, key, target);
  if (!plan.ok) return plan;
  const page = findPage(draft, pageId);
  const parent = locate(page[K.body], target.parentId).el;
  const el = buildItem(key, allocIds(draft), assets);
  if (!Array.isArray(parent[K.kids])) parent[K.kids] = [];
  if (target.free) {
    const f = target.free;
    const kind = BPS.includes(f.kind) ? f.kind : 'pc';
    // ① 箱の高さが「中身に合わせる」なら、いま見えている高さを px で入れる(箱が縮んで中身が飛び出さないため)
    if (isObj(parent) && (effective(parent, kind, K.height) === undefined || effective(parent, kind, K.height) === K.auto)) {
      const h = Math.max(LIMITS[K.limWh][0], Math.min(LIMITS[K.limWh][1], Math.round(f.boxH)));
      if (!isObj(parent[K.look])) parent[K.look] = {};
      if (!isObj(parent[K.look][kind])) parent[K.look][kind] = {};
      parent[K.look][kind][K.height] = h;
      // ② PC で自由にした時は、タブレットで並びに戻るので、箱はタブレットで「中身に合わせる」に戻す(タブレットに自分の高さがある時は触らない)
      if (kind === 'pc') {
        if (!isObj(parent[K.look].tablet)) parent[K.look].tablet = {};
        if (parent[K.look].tablet[K.height] === undefined) parent[K.look].tablet[K.height] = K.auto;
      }
    }
    el[K.look] = isObj(el[K.look]) ? el[K.look] : {};
    el[K.look][kind] = { ...(el[K.look][kind] || {}), [K.pos]: K.free, [K.place]: { [K.left]: f.left, [K.top]: f.top } };
    // ③ 基本の「箱」は、中身が無いと「自由」の時に 0×0 で見えない。その幅の値に 幅 320・高さ 160 を入れる(子のある「集まり」には入れない)
    if (key === 'box') el[K.look][kind] = { ...el[K.look][kind], [K.width]: EMPTY_BOX.w, [K.height]: EMPTY_BOX.h };
    if (kind === 'pc') el[K.look].tablet = { ...(el[K.look].tablet || {}), [K.pos]: K.flow }; // タブレットとスマホは、自動で並びに戻す
    parent[K.kids].push(el);
  } else {
    const at = Math.max(0, Math.min(parent[K.kids].length, Number.isInteger(target.index) ? target.index : parent[K.kids].length));
    parent[K.kids].splice(at, 0, el);
  }
  return { ok: true, id: el.id };
}

// ---------- 画面 ----------
function h(tag, cls) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}

export function mount(studio) {
  studio.css('add-panel.css');
  const root = h('div', 'v4-add');
  const cards = [];
  const group = (nameKey, keys) => {
    const sec = h('section', 'v4-add-group');
    const title = h('h2', 'v4-add-title');
    title.textContent = NAMES[nameKey];
    const grid = h('div', 'v4-add-grid');
    for (const key of keys) {
      const card = h('button', 'v4-add-card');
      card.type = 'button';
      card.dataset.add = key;
      card.setAttribute('aria-label', NAMES[key]);
      const ic = h('span', 'v4-add-ic');
      ic.append(icon(ICON_OF[key]));
      const name = h('span', 'v4-add-name');
      name.textContent = NAMES[key];
      card.append(ic, name);
      const tipText = NOTICES['tip' + key.charAt(0).toUpperCase() + key.slice(1)];
      if (tipText) {
        const tip = h('span', 'v4-add-tip');
        tip.setAttribute('aria-hidden', 'true');
        tip.textContent = tipText;
        card.append(tip);
      }
      grid.append(card);
      cards.push(card);
      wire(card, key);
    }
    sec.append(title, grid);
    root.append(sec);
  };

  // 親の層(overlay.js)の入る線の口 studio.overlay.guide = {line(a,b,{kind}), box(rect,{kind}), clear()}。無い時は線なしで動く
  const guideApi = () => { const g = studio.overlay && studio.overlay.guide; return g && typeof g.line === 'function' && typeof g.box === 'function' && typeof g.clear === 'function' ? g : null; };
  const guide = (r) => {
    const g = guideApi();
    if (!g) return;
    try {
      g.clear();
      if (!r || !r.ok) return;
      if (r.box) g.box(r.box, { kind: 'drop' });
      if (!r.free && r.line) {
        const l = r.line;
        if (r.axis === 'row') g.line({ x: l.x, y: l.y }, { x: l.x, y: l.y + l.h }, { kind: 'drop' });
        else g.line({ x: l.x, y: l.y }, { x: l.x + l.w, y: l.y }, { kind: 'drop' });
      }
    } catch { /* the line is only a hint; adding still works */ }
  };
  const fail = (reason) => studio.notify(reason === 'tooDeep' ? NOTICES.tooDeep : NOTICES.cannotDropHere, { kind: 'error' });

  function put(key, target) {
    const site = studio.site.read();
    const pageId = studio.page();
    const plan = planAdd(site, pageId, key, target);
    if (!plan.ok) { fail(plan.reason); return false; }
    let made = null;
    const res = studio.change((d) => {
      const r = applyAdd(d, pageId, key, target, site[K.assets] || []);
      if (!r.ok) throw new Error('add');
      made = r.id;
    });
    if (!res.ok || !made) { fail('x'); return false; }
    studio.select(made);
    studio.left.afterPlace();
    return true;
  }

  const pm = placeMode(studio);
  function clickAdd(key) {
    if (studio.readOnly) return;
    pm.cancel();
    const target = clickTarget(studio.site.read(), studio.page(), studio.selected());
    if (!target) { fail('x'); return; }
    put(key, target);
  }

  // 指の位置 → 窓の中の点。窓の上にいない時は null
  function framePoint(e) {
    const frame = studio.el.host.querySelector('iframe');
    if (!frame) return null;
    const fr = frame.getBoundingClientRect();
    if (e.clientX < fr.left || e.clientX > fr.right || e.clientY < fr.top || e.clientY > fr.bottom) return null;
    const hit = document.elementFromPoint(e.clientX, e.clientY); // 親の層(選ぶ枠)が窓の上に重なっていてもよい。欄や帯の上は窓ではない
    if (!hit || !studio.el.stage.contains(hit)) return null;
    const s = fr.width / (frame.offsetWidth || 1);
    return { x: (e.clientX - fr.left) / s, y: (e.clientY - fr.top) / s };
  }
  const moveModeNow = () => (typeof studio.moveMode === 'function' ? studio.moveMode() : 'flow');
  const wantFree = (e) => moveModeNow() === 'free' || (!!e.altKey && studio.width().kind === 'pc'); // Alt が効くのは PC の幅だけ
  function compute(key, e) {
    const canvas = studio.canvas;
    const m = canvas && typeof canvas[K.measure] === 'function' ? canvas[K.measure]() : null;
    const pt = m ? framePoint(e) : null;
    if (!pt) return { ok: false, reason: 'outside' };
    const site = studio.site.read();
    const o = { height: itemHeightOf(key), widthKind: studio.width().kind };
    if (wantFree(e)) { // 動かし方が「自由」なら自由で。「並び」の時は Alt を押して離した時だけ自由
      const f = freePlace(site, studio.page(), pt, m, o);
      return f.ok ? { ...f, free: true } : f;
    }
    return dropTarget(site, studio.page(), pt, m, o);
  }

  let drag = null; // {key, pointerId, sx, sy, active, ghost, result}
  let suppressClick = false;
  function endDrag() {
    if (!drag) return;
    if (drag.ghost) drag.ghost.remove();
    guide(null);
    document.removeEventListener('keydown', onKey, true);
    drag = null;
  }
  function onKey(e) { if (e.key === 'Escape' && drag) { e.preventDefault(); e.stopPropagation(); endDrag(); } }
  function paintGhost(e, res) {
    const g = drag.ghost;
    g.style.left = `${e.clientX + 12}px`;
    g.style.top = `${e.clientY + 12}px`;
    g.dataset.ok = String(!!res.ok);
    g.dataset.free = String(wantFree(e));
    g.dataset.reason = res.ok ? '' : String(res.reason || '');
    if (res.ok) { g.dataset.parent = res.parentId; g.dataset.index = String(res.index === undefined ? '' : res.index); } else { delete g.dataset.parent; delete g.dataset.index; }
  }
  function wire(card, key) {
    card.addEventListener('click', (e) => {
      if (suppressClick) return;
      if (e.detail === 0) { clickAdd(key); return; } // キーの Enter・Space: 今までの足し方(選んだ物の後ろ・無ければ終わり)
      if (studio.readOnly) return;
      pm.start({ // マウス・指: 置くモード(クリックした所に置く)
        card,
        paneKey: 'add',
        target: (pt, m, mode, kind) => placeTarget(studio.site.read(), studio.page(), pt, m, { mode, height: itemHeightOf(key), widthKind: kind }),
        check: (res) => planAdd(studio.site.read(), studio.page(), key, targetOf(res, studio.width().kind)),
        commit: (res) => put(key, targetOf(res, studio.width().kind)),
      });
    });
    card.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || studio.readOnly) return;
      suppressClick = false;
      drag = { key, pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, active: false, ghost: null, result: null };
      try { card.setPointerCapture(e.pointerId); } catch { /* capture failed: still works over the card */ }
      document.addEventListener('keydown', onKey, true);
    });
    card.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (!drag.active) {
        if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < DRAG_START) return;
        drag.active = true;
        pm.cancel();
        suppressClick = true; // the click that follows letting go is not an add
        const g = h('div', 'v4-add-ghost');
        g.setAttribute('aria-hidden', 'true');
        g.append(icon(ICON_OF[key]));
        const n = h('span', 'v4-add-ghost-name');
        n.textContent = NAMES[key];
        g.append(n);
        document.body.append(g);
        drag.ghost = g;
      }
      drag.result = compute(key, e);
      paintGhost(e, drag.result);
      const r = drag.result;
      guide(r);
    });
    const finish = (e, cancel) => {
      setTimeout(() => { suppressClick = false; }, 0);
      if (!drag || e.pointerId !== drag.pointerId) return;
      const d = drag;
      const was = d.active;
      let res = null;
      if (was && !cancel) res = compute(d.key, e);
      endDrag();
      try { card.releasePointerCapture(e.pointerId); } catch { /* not captured */ }
      if (was && !cancel && (!res || !res.ok) && studio.workspace && typeof studio.workspace.dropKey === 'function' && studio.workspace.dropKey(d.key, e)) return; // let go on the workspace (design v4 ch.9): keep it there, not in the page
      if (!was || cancel || !res || !res.ok) return; // outside the page / over the pane / Esc: add nothing
      put(d.key, targetOf(res, studio.width().kind));
    };
    card.addEventListener('pointerup', (e) => finish(e, false));
    card.addEventListener('pointercancel', (e) => finish(e, true));
  }

  group('basic', BASIC_KEYS);
  group('sets', SET_KEYS);
  group('sections', SECTION_KEYS);
  studio.left.add('add', root);
  const paintReadOnly = () => { for (const c of cards) c.disabled = !!studio.readOnly; };
  paintReadOnly();
}
