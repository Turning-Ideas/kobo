// public/v4/workspace-core.mjs : 画面の外の作業スペースの計算(設計書 第 4 版 9 章)。DOM に触れない(Node の試験で動かす)
// 作業スペース = site の一番上の鍵「作業スペース」。並びの 1 つは { 要素, 左, 上, 幅 }(model.mjs の WORKSPACE_LIMITS)。
//   左・上 = ページの左上を 0,0 とした場所(縮めを戻した px)。幅 = 作業スペースで描く幅。
//   物は要素の id で呼ぶ(id の重なりは作業スペースの中だけで見る。ページへ入れる時に、ページの id と重なる物は付けかえる)。
// 守る事: この中の JS に日本語を直接書かない(サイトの値の名前は下の K に \uXXXX で持つ。コメントが読み方)。
//
// 出す関数:
//   wsList(site) -> 並び(無ければ [])            findItem(site, id) -> {item, index}|null
//   clampPos(v) / clampWidth(v)                    範囲に収めた整数
//   stripPlace(el)                                  要素の一番上の「位置」「置く所」を、全部の幅で外す(作業スペースでは並びで描く)
//   takeOut(draft, pageId, id, {left, top, width}) -> {ok, id} | {ok:false, reason:'missing'|'root'|'full'}   ページから外して作業スペースへ
//   addNew(draft, el, {left, top, width}) -> {ok, id} | {ok:false, reason:'full'|'bad'}                    新しい物を作業スペースへ(id は作業スペースの中で付けかえる)
//   moveItem(draft, id, left, top) -> bool          removeItem(draft, id) -> bool
//   planIn(site, pageId, id, target) -> {ok} | {ok:false, reason:'missing'|'outside'|'tooDeep'|'tooMany'}
//   putIn(draft, pageId, id, target) -> {ok, id} | {ok:false, reason}   作業スペースからページへ(target は add-panel の targetOf と同じ形)
//   previewSite(site, item) -> 作業スペースの物 1 つだけを中身にしたサイト(小さな窓で描くため。ページは 1 枚・作業スペースは無し)
//   pageIds(site) / reId(el, used) / countOf(el) / heightOfTree(el)
//   findWsElement(site, itemId, elId) / removeInItem(draft, itemId, elId) / pickInItem(item, pt, items, clsOf)   (第 4 版 10 章: 物の中の子を選ぶ・見た目)

import { LIMITS, WORKSPACE_LIMITS, walkElements } from '../shared/model.mjs';

const K = {
  ws: '\u4f5c\u696d\u30b9\u30da\u30fc\u30b9', // 作業スペース
  el: '\u8981\u7d20',                         // 要素
  left: '\u5de6',                             // 左
  top: '\u4e0a',                              // 上
  width: '\u5e45',                            // 幅
  pages: '\u30da\u30fc\u30b8',                // ページ
  body: '\u4e2d\u8eab',                       // 中身
  kids: '\u5b50',                             // 子
  kind: '\u7a2e\u985e',                       // 種類
  look: '\u898b\u305f\u76ee',                 // 見た目
  group: '\u307e\u3068\u3081',                // まとめ
  height: '\u9ad8\u3055',                     // 高さ
  pos: '\u4f4d\u7f6e',                        // 位置
  place: '\u7f6e\u304f\u6240',                // 置く所
  free: '\u81ea\u7531',                       // 自由
  flow: '\u4e26\u3076',                       // 並ぶ
  auto: '\u4e2d\u8eab\u306b\u5408\u308f\u305b\u308b', // 中身に合わせる
  limCount: '\u8981\u7d20\u6570',             // 要素数(LIMITS)
  limDepth: '\u6df1\u3055',                   // 深さ(LIMITS)
  limWh: '\u5e45\u9ad8\u3055',                // 幅高さ(LIMITS)
  limLeft: '\u7f6e\u304f\u5de6',              // 置く左(LIMITS)
  limTop: '\u7f6e\u304f\u4e0a',               // 置く上(LIMITS)
};
const BPS = ['pc', 'tablet', 'phone'];
export const WS_MAX = WORKSPACE_LIMITS['\u6570']; // 数
export const WS_RANGE = WORKSPACE_LIMITS['\u5834\u6240']; // 場所
export const WS_WIDTH = WORKSPACE_LIMITS[K.width];
export const EMPTY_BOX = Object.freeze({ w: 320, h: 160 });
export const ROOT_ID = 'wsroot';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const copy = (x) => JSON.parse(JSON.stringify(x));
const kidsOf = (el) => (isObj(el) && Array.isArray(el[K.kids]) ? el[K.kids] : []);
const clampInt = (v, [lo, hi], dflt) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : dflt);
export const clampPos = (v) => clampInt(v, WS_RANGE, 0);
export const clampWidth = (v) => clampInt(v, WS_WIDTH, 320);

export function wsList(site) {
  return site && Array.isArray(site[K.ws]) ? site[K.ws] : [];
}
function ensureList(draft) {
  if (!Array.isArray(draft[K.ws])) draft[K.ws] = [];
  return draft[K.ws];
}
function dropIfEmpty(draft) {
  if (Array.isArray(draft[K.ws]) && draft[K.ws].length === 0) delete draft[K.ws]; // 空なら鍵ごと外す(今までのサイトと同じ形に戻る)
}
export function findItem(site, id) {
  const list = wsList(site);
  const index = list.findIndex((it) => isObj(it) && isObj(it[K.el]) && it[K.el].id === id);
  return index < 0 ? null : { item: list[index], index };
}
export const itemId = (it) => (isObj(it) && isObj(it[K.el]) ? it[K.el].id : null);
export const itemPos = (it) => ({ left: it[K.left], top: it[K.top], width: it[K.width] });

function findPage(site, pageId) {
  return site && Array.isArray(site[K.pages]) ? site[K.pages].find((p) => p && p.id === pageId) || null : null;
}
// root の中の id。戻り {el, parent, index, depth}(root は depth 1)か null
function locate(root, id) {
  if (!isObj(root)) return null;
  const stack = [{ el: root, parent: null, index: 0, depth: 1 }];
  while (stack.length) {
    const n = stack.pop();
    if (n.el.id === id) return n;
    if (n.depth > 20) continue;
    kidsOf(n.el).forEach((k, i) => { if (isObj(k)) stack.push({ el: k, parent: n.el, index: i, depth: n.depth + 1 }); });
  }
  return null;
}
export function countOf(el, d = 0) {
  if (!isObj(el) || d > 20) return 0;
  return 1 + kidsOf(el).reduce((n, k) => n + countOf(k, d + 1), 0);
}
export function heightOfTree(el, d = 0) {
  if (!isObj(el) || d > 20) return 0;
  return 1 + kidsOf(el).reduce((h, k) => Math.max(h, heightOfTree(k, d + 1)), 0);
}
export function pageIds(site) {
  const used = new Set();
  for (const p of (site && Array.isArray(site[K.pages]) ? site[K.pages] : [])) if (p && p[K.body]) walkElements(p[K.body], (e) => { if (typeof e.id === 'string') used.add(e.id); });
  return used;
}
function wsIds(site, skipId) {
  const used = new Set();
  for (const it of wsList(site)) if (isObj(it) && isObj(it[K.el]) && it[K.el].id !== skipId) walkElements(it[K.el], (e) => { if (typeof e.id === 'string') used.add(e.id); });
  return used;
}
// el の木の id のうち、used にある物(と木の中で重なる物)を、使われていない e1・e2 … に付けかえる。used に新しい id を足す。戻り Map 古い -> 新しい
export function reId(el, used) {
  const map = new Map();
  let n = 1;
  const seen = new Set();
  walkElements(el, (e) => {
    if (typeof e.id !== 'string') return;
    if (used.has(e.id) || seen.has(e.id)) {
      while (used.has(`e${n}`) || seen.has(`e${n}`)) n++;
      map.set(e.id, `e${n}`);
      e.id = `e${n}`;
    }
    seen.add(e.id);
  });
  for (const id of seen) used.add(id);
  if (map.size) relink(el, map);
  return map;
}
// 木の中のリンク {箱: id} のうち、付けかえた id を指す物を、新しい id に直す(木の中だけ。外の箱を指すリンクはそのまま)
const LINK_BOX = '\u7bb1'; // 箱
function relink(node, map, d = 0) {
  if (d > 40 || node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const x of node) relink(x, map, d + 1); return; }
  for (const [k, v] of Object.entries(node)) {
    if (k === LINK_BOX && typeof v === 'string' && map.has(v) && Object.keys(node).length === 1) node[k] = map.get(v);
    else relink(v, map, d + 1);
  }
}

export function stripPlace(el) {
  if (!isObj(el) || !isObj(el[K.look])) return el;
  for (const bp of BPS) {
    const v = el[K.look][bp];
    if (!isObj(v)) continue;
    delete v[K.pos];
    delete v[K.place];
    if (Object.keys(v).length === 0) delete el[K.look][bp];
  }
  if (Object.keys(el[K.look]).length === 0) delete el[K.look];
  return el;
}

function makeItem(el, { left, top, width }) {
  return { [K.el]: el, [K.left]: clampPos(left), [K.top]: clampPos(top), [K.width]: clampWidth(width) };
}

// ページから外して作業スペースへ(根は外さない)
export function takeOut(draft, pageId, id, pos) {
  const page = findPage(draft, pageId);
  if (!page || !isObj(page[K.body])) return { ok: false, reason: 'missing' };
  if (page[K.body].id === id) return { ok: false, reason: 'root' };
  const loc = locate(page[K.body], id);
  if (!loc || !loc.parent) return { ok: false, reason: 'missing' };
  if (wsList(draft).length >= WS_MAX) return { ok: false, reason: 'full' };
  const el = stripPlace(copy(loc.el));
  reId(el, wsIds(draft)); // 作業スペースの中で重ならないように
  loc.parent[K.kids].splice(loc.index, 1);
  ensureList(draft).push(makeItem(el, pos));
  return { ok: true, id: el.id };
}

// 新しい物(足す欄のカードで作った木)を作業スペースへ
export function addNew(draft, el, pos) {
  if (!isObj(el)) return { ok: false, reason: 'bad' };
  if (wsList(draft).length >= WS_MAX) return { ok: false, reason: 'full' };
  const e = stripPlace(copy(el));
  reId(e, wsIds(draft));
  ensureList(draft).push(makeItem(e, pos));
  return { ok: true, id: e.id };
}

export function moveItem(draft, id, left, top) {
  const f = findItem(draft, id);
  if (!f) return false;
  f.item[K.left] = clampPos(left);
  f.item[K.top] = clampPos(top);
  return true;
}
// resizeItem(draft, id, {width, height, left, top}) -> bool。作業スペースの物の大きさ(第 4 版 11-1 の 1)
// 物の幅と、根の要素の見た目 pc の幅を同じにする。height があれば根の高さも書く(ページへ入れても残る)。left・top があれば場所も動かす
export function resizeItem(draft, id, r) {
  const f = findItem(draft, id);
  if (!f || !r) return false;
  const clampW = (v) => Math.min(2000, Math.max(10, Math.round(v)));
  const el = f.item[K.el];
  if (!el || typeof el !== 'object') return false;
  if (!el[K.look] || typeof el[K.look] !== 'object') el[K.look] = {};
  if (!el[K.look].pc || typeof el[K.look].pc !== 'object') el[K.look].pc = {};
  const pc = el[K.look].pc;
  if (Number.isFinite(r.width)) { f.item[K.width] = clampW(r.width); pc[K.width] = f.item[K.width]; }
  if (Number.isFinite(r.height)) pc[K.height] = clampW(r.height);
  if (Number.isFinite(r.left)) f.item[K.left] = clampPos(r.left);
  if (Number.isFinite(r.top)) f.item[K.top] = clampPos(r.top);
  return true;
}
export function removeItem(draft, id) {
  const f = findItem(draft, id);
  if (!f) return false;
  draft[K.ws].splice(f.index, 1);
  dropIfEmpty(draft);
  return true;
}

// 入れられるか(先の箱がある・深さ 8 段・1 ページ 300 個)
export function planIn(site, pageId, id, target) {
  const f = findItem(site, id);
  if (!f) return { ok: false, reason: 'missing' };
  const page = findPage(site, pageId);
  if (!page || !isObj(page[K.body]) || !target) return { ok: false, reason: 'outside' };
  const loc = locate(page[K.body], target.parentId);
  if (!loc || loc.el[K.kind] !== 'box') return { ok: false, reason: 'outside' };
  if (loc.depth + heightOfTree(f.item[K.el]) > LIMITS[K.limDepth]) return { ok: false, reason: 'tooDeep' };
  if (countOf(page[K.body]) + countOf(f.item[K.el]) > LIMITS[K.limCount]) return { ok: false, reason: 'tooMany' };
  return { ok: true };
}

// その幅で効いている値(pc → タブレット → スマホの順に引き継ぐ)
function effective(el, kind, name) {
  const look = isObj(el) && isObj(el[K.look]) ? el[K.look] : {};
  let v;
  for (const bp of BPS) {
    if (isObj(look[bp]) && look[bp][name] !== undefined) v = look[bp][name];
    if (bp === kind) break;
  }
  return v;
}

// 作業スペースからページへ。target = {parentId, index} か {parentId, free:{kind, left, top, boxH}}(足す欄の applyAdd と同じ決まり)
export function putIn(draft, pageId, id, target) {
  const plan = planIn(draft, pageId, id, target);
  if (!plan.ok) return plan;
  const f = findItem(draft, id);
  const page = findPage(draft, pageId);
  const parent = locate(page[K.body], target.parentId).el;
  const el = stripPlace(copy(f.item[K.el]));
  reId(el, pageIds(draft)); // ページの id と重なる物は付けかえる(全部のページで 1 つ)
  if (!Array.isArray(parent[K.kids])) parent[K.kids] = [];
  if (target.free) {
    const fr = target.free;
    const kind = BPS.includes(fr.kind) ? fr.kind : 'pc';
    if (effective(parent, kind, K.height) === undefined || effective(parent, kind, K.height) === K.auto) {
      const h = Math.max(LIMITS[K.limWh][0], Math.min(LIMITS[K.limWh][1], Math.round(Number(fr.boxH) || EMPTY_BOX.h)));
      if (!isObj(parent[K.look])) parent[K.look] = {};
      if (!isObj(parent[K.look][kind])) parent[K.look][kind] = {};
      parent[K.look][kind][K.height] = h;
      if (kind === 'pc') {
        if (!isObj(parent[K.look].tablet)) parent[K.look].tablet = {};
        if (parent[K.look].tablet[K.height] === undefined) parent[K.look].tablet[K.height] = K.auto;
      }
    }
    if (!isObj(el[K.look])) el[K.look] = {};
    const left = clampInt(fr.left, LIMITS[K.limLeft], 0), top = clampInt(fr.top, LIMITS[K.limTop], 0);
    el[K.look][kind] = { ...(el[K.look][kind] || {}), [K.pos]: K.free, [K.place]: { [K.left]: left, [K.top]: top } };
    // 中身の無い箱は、自由の時に 0×0 で見えない。大きさの無い時だけ 320×160 を入れる(足す欄と同じ)
    if (el[K.kind] === 'box' && kidsOf(el).length === 0 && effective(el, kind, K.width) === undefined && effective(el, kind, K.height) === undefined) {
      el[K.look][kind] = { ...el[K.look][kind], [K.width]: EMPTY_BOX.w, [K.height]: EMPTY_BOX.h };
    }
    if (kind === 'pc') el[K.look].tablet = { ...(el[K.look].tablet || {}), [K.pos]: K.flow }; // タブレットとスマホは並びに戻す
    parent[K.kids].push(el);
  } else {
    const at = Math.max(0, Math.min(parent[K.kids].length, Number.isInteger(target.index) ? target.index : parent[K.kids].length));
    parent[K.kids].splice(at, 0, el);
  }
  draft[K.ws].splice(f.index, 1);
  dropIfEmpty(draft);
  return { ok: true, id: el.id };
}

// ---------- 作業スペースの物の中の要素(第 4 版 10 章: 右の欄の見た目を、作業スペースの物にも効かせる) ----------
// findWsElement(site, itemId, elId) -> 要素(作業スペースの物 itemId の木の中の elId)か null
export function findWsElement(site, itemId, elId) {
  const f = findItem(site, itemId);
  if (!f || typeof elId !== 'string') return null;
  const loc = locate(f.item[K.el], elId);
  return loc ? loc.el : null;
}
// groupPick(root, deepId, scopeId) -> ふつうのクリックで選ぶ物の id(第 4 版 11-1 の 4)。
// 根から deepId へたどり、入っていない(scopeId でも、その上でもない)まとめに当たったら、そのまとめ(作業スペースの物の根も数える)
export function groupPick(root, deepId, scopeId = null) {
  const chain = [];
  const walk = (el) => {
    if (!isObj(el)) return false;
    chain.push(el);
    if (el.id === deepId) return true;
    for (const k of Array.isArray(el[K.kids]) ? el[K.kids] : []) if (walk(k)) return true;
    chain.pop();
    return false;
  };
  if (!deepId || !walk(root)) return deepId;
  const inside = new Set();
  const sAt = scopeId ? chain.findIndex((e) => e.id === scopeId) : -1;
  for (let i = 0; i <= sAt; i++) inside.add(chain[i].id);
  for (let i = 0; i < chain.length - 1; i++) if (chain[i][K.group] === true && !inside.has(chain[i].id)) return chain[i].id; // 作業スペースの物は、根もまとめになれる
  return deepId;
}
// groupUp(root, scopeId) -> scopeId の外の、いちばん近いまとめの id(無ければ null)
export function groupUp(root, scopeId) {
  const chain = [];
  const walk = (el) => {
    if (!isObj(el)) return false;
    chain.push(el);
    if (el.id === scopeId) return true;
    for (const k of Array.isArray(el[K.kids]) ? el[K.kids] : []) if (walk(k)) return true;
    chain.pop();
    return false;
  };
  if (!scopeId || !walk(root)) return null;
  for (let i = chain.length - 2; i >= 0; i--) if (chain[i][K.group] === true) return chain[i].id;
  return null;
}
// findWsRoot(site, itemId) -> 作業スペースの物の木の根(無ければ null)。リンクの「箱」の候補を、その木の中だけから出す時に使う
export function findWsRoot(site, itemId) {
  const f = findItem(site, itemId);
  return f ? f.item[K.el] : null;
}
// removeInItem(draft, itemId, elId) -> bool。木の根なら物ごと消す・子ならその子だけ外す
export function removeInItem(draft, itemId, elId) {
  const f = findItem(draft, itemId);
  if (!f) return false;
  if (f.item[K.el].id === elId) return removeItem(draft, itemId);
  const loc = locate(f.item[K.el], elId);
  if (!loc || !loc.parent) return false;
  loc.parent[K.kids].splice(loc.index, 1);
  return true;
}
// 点(物の窓の中の座標)の下の、いちばん小さい要素の id(測りの items=[[クラス, x, y, 幅, 高さ], ...])。無ければ根の id
export function pickInItem(item, pt, items, clsOf) {
  const root = isObj(item) ? item[K.el] : null;
  if (!isObj(root) || !pt || !Array.isArray(items)) return root ? root.id : null;
  const byCls = new Map(items.filter((r) => Array.isArray(r) && r.length === 5).map((r) => [r[0], r]));
  let best = root.id, bestArea = Infinity;
  walkElements(root, (e) => {
    const r = typeof e.id === 'string' ? byCls.get(clsOf(e.id)) : null;
    if (!r) return;
    const [, x, y, w, h] = r;
    if (pt.x < x || pt.x > x + w || pt.y < y || pt.y > y + h) return;
    const a = Math.max(1, w * h);
    if (a < bestArea || (a === bestArea && e.id !== root.id)) { best = e.id; bestArea = a; }
  });
  return best;
}

// 作業スペースの物 1 つだけを描くためのサイト(書き出さない。小さな窓の中だけ)
export function previewSite(site, item) {
  const s = copy({ ...site, [K.ws]: undefined });
  delete s[K.ws];
  const first = Array.isArray(s[K.pages]) && s[K.pages][0] ? s[K.pages][0] : null;
  if (!first || !isObj(item) || !isObj(item[K.el])) return null;
  const el = copy(item[K.el]);
  first[K.body] = { id: ROOT_ID, [K.kind]: 'box', [K.body]: {}, [K.kids]: [el] };
  s[K.pages] = [first];
  return s;
}
