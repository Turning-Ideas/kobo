// public/v4/overlay.js : 親の層(設計書 第 4 版 2-2・2-3・2-5・2-7。単位 W6)
// 真ん中の窓(iframe)の上に、透明な層を重ね、マウスは全部この層で受ける(2-7 の案の甲)。枠・つまみ・名前の札・入る線もこの層に描く。
// 窓の中の物の場所は、窓が送る「測る手紙」(studio.canvas.測り())だけを使う。窓の中の pick の手紙は使わない(層で選ぶ)。
//
// 守る事: ① この中の JS に日本語を直接書かない(サイトの値の名前は下の K に \uXXXX で持つ)。画面の字は words.mjs から。
//   ② innerHTML は使わない。名前は textContent、数は el.style の数として入れる。style 属性・style タグは書かない。
//   ③ 測りのクラス名は idFromClass で id に直し、今のページにある物かを確かめてから使う(安全点検の所見 #5)。
//
// ■ どちらで受けるか(選ぶ・つかむ): 層で受ける。窓の上の透明な「受け面」(surface)がマウスを受け、層の中で当たる物を決める。
//   窓は縮めて見せるだけで、窓の高さは中身の高さに合わせてあり、スクロールは外側の灰色の地(.v4-stage)が持つ。
//   受け面は地の子の白い画面の中にあるので、ホイールは今までどおり地がスクロールする(受け面はホイールを止めない)。
//   白い画面の中にあるので、スクロール・幅の切りかえ・縮め・描き直しのあとも、枠は物に重なったまま動く(測る手紙が来るたびに描き直す)。
//   「+」(z-index 3)・欄(z-index 12)より下(層は z-index 2)。ページのいちばん外の箱(根)は、クリックでは選ばない(何も無い所=選ぶのをやめる)。
//
// ■ 座標の言葉
//   client = 親の画面の座標(マウスの clientX・clientY と同じ。getBoundingClientRect と同じ)
//   stage  = 窓の中の座標(窓の左上から。縮めを戻した数。測る手紙の数と同じ)
//
// ■ studio.overlay の口(W7〜W9・W14・W15 が使う。どれも、測りがまだ無い・古い間は null か false を返す)
//   live() -> bool                      今の測りが使える(窓が準備できていて、送ったページの rev と同じ)
//   rectOf(id) -> {x,y,w,h}|null        物の四角(client)。
//   stageRectOf(id) -> {x,y,w,h}|null   物の四角(stage)
//   kindOf(id) -> {kind:'box'|'text'|'image'|'button'|'qa'|'kit', root, free, z, parent, depth}|null
//   handlesOf(id) -> ['nw','n','ne','e','se','s','sw','w'] のうち、その物に出る物(2-3 の表。根は空)
//   hit(cx, cy, {alt}) -> id|null       その点で選ばれる物(2-2 の順: 重なり → あとに描かれる物 → いちばん深い子)。alt=true は、
//                                       いま選んでいる物の 1 つ下(順に回る)。根は選ばない
//   hitAll(cx, cy) -> [id, ...]         その点を含む物を、上から順に(根は入れない)
//   toStage(cx, cy) -> {x,y}|null       client → stage     fromStage(x, y) -> {x,y}|null   stage → client
//   onGrab(fn) -> off                   物の体か、つまみを押し下げた知らせ fn({id, part, event})。part='body'|'nw'|'n'|'ne'|'e'|'se'|'s'|'sw'|'w'
//                                       (体は、押した点の物を選んでから出る。見るだけ・試し中・測りが古い間は出ない)。つまみを引く動きは W9 が作る
//   onDouble(fn) -> off                 ダブルクリック fn({id, event})      onContext(fn) -> off   右クリック fn({id, event})(押した点の物を選んでから)
//   guide.line(a, b, {kind})            入る線・吸いつく線。a・b は stage の {x,y}(横か縦の線だけ)。kind='drop'(青)|'snap'(赤)
//   guide.box(rectStage, {kind})        入る箱の枠(青く光る)。rectStage は {x,y,w,h}(stage)
//   guide.clear()                       線と枠を全部消す
//   badge(text, target)                 数の札(例「320 × 自動」。40 字まで)。target は id(その物の右下)か client の {x,y}。text=null で消す
//   setEnabled(on)                      false の間、受け面を止める(窓にマウスが届く。W15 の字を直す間など)。つまみ・枠は出たまま
//   redraw()                            描き直し(ふだんは自動。測りが来た・選んだ・幅が変わった・窓の大きさが変わった時)

import { NAMES, NOTICES } from './words.mjs';
import { idFromClass } from '../canvas.js';

// サイトの値の名前(Unicode の書き方。コメントが読み方)
const K = {
  pages: '\u30da\u30fc\u30b8',        // ページ
  body: '\u4e2d\u8eab',               // 中身
  kids: '\u5b50',                     // 子
  kind: '\u7a2e\u985e',               // 種類
  look: '\u898b\u305f\u76ee',         // 見た目
  shift: '\u305a\u3089\u3059',        // ずらす
  layer: '\u91cd\u306a\u308a',        // 重なり
  place: '\u4f4d\u7f6e',              // 位置
  free: '\u81ea\u7531',               // 自由
  flow: '\u4e26\u3076',               // 並ぶ
  type: '\u578b',                     // 型
  spinner: '\u56de\u308b\u5370',      // 回る印
  weather: '\u5929\u6c17',            // 天気
  measure: '\u6e2c\u308a',        // 測り
  canDrag: '\u30c9\u30e9\u30c3\u30b0\u3067\u304d\u308b', // ドラッグできる
  group: '\u307e\u3068\u3081',     // まとめ(第 4 版 11 章)
};
const BPS = ['pc', 'tablet', 'phone'];
const KINDS = new Set(['box', 'text', 'image', 'button', 'qa', 'kit', 'video', 'form', 'field']);
const KIT_FOUR = new Set([K.spinner, K.weather]);          // 角の 4 つ(比を保つ)
const KIT_NAME = { // 部品の型の名前 → words のキー(名前の札用)
  [K.spinner]: 'kitSpinner', [K.weather]: 'kitWeather',
};
const H_EIGHT = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const H_FOUR = ['nw', 'ne', 'se', 'sw'];
const H_TWO = ['w', 'e'];
const H_POS = { nw: [0, 0], n: [0.5, 0], ne: [1, 0], e: [1, 0.5], se: [1, 1], s: [0.5, 1], sw: [0, 1], w: [0, 0.5] };
const H_CURSOR = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };
const HIT = 12;          // つまみの当たり(px)
const MAX_GUIDES = 40;
const MAX_BADGE = 40;
const Z_MIN = -10, Z_MAX = 10;

const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const KIND_LBL = { video: NOTICES.lblVideo, form: NOTICES.lblForm, field: NOTICES.lblField };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// ---------- サイトの形から「選ぶ順」の索引を作る(DOM には触れない。試験用に export) ----------
// 戻り Map: id -> {id, kind, kit, root, free, z, parent, depth, path}。path = 根から自分までの [重なり, 位置ありか, 並びの番号] の列
export function buildIndex(site, pageId, widthKind) {
  const out = new Map();
  const pages = site && Array.isArray(site[K.pages]) ? site[K.pages] : [];
  const page = pages.find((p) => p && p.id === pageId);
  if (!page || !isObj(page[K.body])) return out;
  const upto = Math.max(0, BPS.indexOf(widthKind));
  const cascade = BPS.slice(0, upto + 1);
  const walk = (el, parent, i, depth) => {
    if (!isObj(el) || typeof el.id !== 'string' || out.has(el.id)) return;
    let free = false;
    let z = 0;
    const view = isObj(el[K.look]) ? el[K.look] : {};
    for (const bp of cascade) { // 幅ごとに引き継ぐ(小さい幅は、書かなければ上の幅と同じ)
      const b = isObj(view[bp]) ? view[bp] : null;
      if (!b) continue;
      if (b[K.place] === K.free) free = true; else if (b[K.place] === K.flow) free = false;
      const s = isObj(b[K.shift]) ? b[K.shift] : null;
      if (s && isInt(s[K.layer]) && s[K.layer] >= Z_MIN && s[K.layer] <= Z_MAX) z = s[K.layer];
    }
    const root = parent === null;
    if (root) { free = false; z = 0; }
    const kind = KINDS.has(el[K.kind]) ? el[K.kind] : 'box';
    const kitType = kind === 'kit' && isObj(el[K.body]) && typeof el[K.body][K.type] === 'string' ? el[K.body][K.type] : null;
    const key = [z, free || z !== 0 ? 1 : 0, i];
    const path = parent ? parent.path.concat([key]) : [key];
    const node = { id: el.id, kind, kit: kitType, root, free, z, parent: parent ? parent.id : null, depth, path, group: el[K.group] === true };
    out.set(el.id, node);
    if (Array.isArray(el[K.kids])) el[K.kids].forEach((c, j) => walk(c, node, j, depth + 1));
  };
  walk(page[K.body], null, 0, 0);
  return out;
}

// 2 つの物の「上下」: 正=a が上。同じ箱の中の兄弟は 重なり → 位置ありか → あとに描かれる順。親子は子(深い方)が上
// 中を選ぶ(第 4 版 11-1 の 4): いちばん奥の物 deepId から、ふつうのクリックで選ぶ物を決める。
// 根から下へたどり、入っていない(scope でも、scope の親でもない)まとめに当たったら、そのまとめを選ぶ。当たらなければ deepId。
export function resolvePick(index, deepId, scope = null) {
  if (!index || !deepId || !index.get(deepId)) return deepId;
  const chain = [];
  for (let n = index.get(deepId); n; n = n.parent ? index.get(n.parent) : null) chain.unshift(n);
  const inside = new Set();
  for (let n = scope ? index.get(scope) : null; n; n = n.parent ? index.get(n.parent) : null) inside.add(n.id);
  for (const n of chain) {
    if (n.root || n.id === deepId) continue;
    if (n.group && !inside.has(n.id)) return n.id;
  }
  return deepId;
}
// isInside(index, id, scope) -> bool  id が scope の中(scope そのものは入らない)
export function isInside(index, id, scope) {
  if (!scope) return true;
  for (let n = index.get(id); n; n = n.parent ? index.get(n.parent) : null) if (n.parent === scope) return true;
  return false;
}
// 範囲選択(第 4 版 11-1 の 2): 四角 [x,y,w,h](stage)の中にすっぽり入る物のうち、いちばん外の物。入っていないまとめの中の物は数えない
export function marqueePick(index, rects, box, scope = null) {
  const inBox = (t) => t && t[0] >= box[0] && t[1] >= box[1] && t[0] + t[2] <= box[0] + box[2] && t[1] + t[3] <= box[1] + box[3] && (t[2] > 0 || t[3] > 0);
  const out = [];
  for (const [id, t] of rects) {
    const n = index.get(id);
    if (!n || n.root || !inBox(t)) continue;
    if (scope && !isInside(index, id, scope)) continue;
    if (resolvePick(index, id, scope) !== id) continue; // まとめの中の物
    let covered = false;
    for (let a = n.parent ? index.get(n.parent) : null; a && !a.root; a = a.parent ? index.get(a.parent) : null) {
      if (a.id === scope) break;
      if (inBox(rects.get(a.id))) { covered = true; break; }
    }
    if (!covered) out.push(id);
  }
  return out;
}

export function compareStack(a, b) {
  const n = Math.min(a.path.length, b.path.length);
  for (let i = 0; i < n; i++) {
    const x = a.path[i], y = b.path[i];
    for (let k = 0; k < 3; k++) if (x[k] !== y[k]) return x[k] - y[k];
  }
  return a.path.length - b.path.length;
}

// つまみの名前の一覧(2-3 の表)。根は出さない
export function handlesFor(node) {
  if (!node || node.root) return [];
  if (node.kind === 'text' || node.kind === 'qa') return H_TWO.slice();
  if (node.kind === 'image') return H_FOUR.slice();
  if (node.kind === 'kit') return KIT_FOUR.has(node.kit) ? H_FOUR.slice() : H_TWO.slice();
  return H_EIGHT.slice(); // 箱・ボタン
}

function kindName(node) {
  if (node.root) return NAMES.pages;
  if (node.group) return NOTICES.lblGroup;
  if (KIND_LBL[node.kind]) return KIND_LBL[node.kind];
  if (node.kind === 'kit') return KIT_NAME[node.kit] && NAMES[KIT_NAME[node.kit]] ? NAMES[KIT_NAME[node.kit]] : NAMES.part;
  return NAMES[node.kind] || NAMES.part;
}

// ---------- 画面(ブラウザだけ) ----------
export function mount(studio) {
  const doc = document;
  const screen = studio.el.screen;
  const host = studio.el.host;
  studio.css('overlay.css');

  const abs = (el, z) => { el.style.position = 'absolute'; el.style.zIndex = String(z); return el; };
  const make = (cls, data, z = 1) => {
    const el = doc.createElement('div');
    el.className = cls;
    el.dataset.ov = data;
    return abs(el, z);
  };
  const layer = make('ov-layer', 'layer', 2);
  layer.style.left = '0px'; layer.style.top = '0px'; layer.style.right = '0px'; layer.style.bottom = '0px';
  layer.style.pointerEvents = 'none';
  const surface = make('ov-surface', 'surface', 1);
  surface.style.pointerEvents = 'auto';
  const hoverEl = make('ov-hover', 'hover', 2);
  const frameEl = make('ov-frame', 'frame', 3);
  const labelEl = make('ov-label', 'label', 6);
  const badgeEl = make('ov-badge', 'badge', 7);
  const guides = make('ov-guides', 'guides', 4);
  for (const el of [hoverEl, frameEl, labelEl, badgeEl, guides]) { el.style.pointerEvents = 'none'; el.hidden = true; }
  guides.hidden = false;
  guides.style.left = '0px'; guides.style.top = '0px';
  layer.append(surface, hoverEl, guides, frameEl, labelEl, badgeEl);
  const handleEls = new Map(); // part -> 要素
  for (const part of H_EIGHT) {
    const h = make('ov-h', 'handle', 5);
    h.dataset.part = part;
    h.style.width = `${HIT}px`; h.style.height = `${HIT}px`; h.style.pointerEvents = 'auto'; h.style.cursor = H_CURSOR[part];
    h.hidden = true;
    handleEls.set(part, h);
    layer.append(h);
  }
  screen.append(layer);

  // ----- 状態 -----
  let index = new Map();
  let dirty = true;
  let enabled = true;
  let rmap = new Map();       // id -> [左, 上, 幅, 高さ](stage)
  let rmapFor = null;         // 作った時の測り(同じ物なら作り直さない)
  let guideItems = [];
  let badgeState = null;
  const grabFns = new Set(), dblFns = new Set(), ctxFns = new Set();

  const frameOf = () => host.querySelector('iframe');
  const measured = () => {
    const c = studio.canvas;
    return c && typeof c[K.measure] === 'function' ? c[K.measure]() : null;
  };
  function refreshIndex() {
    if (!dirty) return;
    dirty = false;
    index = buildIndex(studio.site.read(), studio.page(), studio.width().kind);
  }
  // 測りの手紙 → id ごとの四角。クラス名は idFromClass で直し、今のページにある物だけ使う
  function rectsNow() {
    const m = measured();
    if (!m) return null;
    refreshIndex();
    if (rmapFor !== m || rmap.size === 0) {
      const map = new Map();
      for (const it of m.items) {
        const id = idFromClass(it[0]);
        if (id === null || !index.has(id)) continue;
        map.set(id, [it[1], it[2], it[3], it[4]]);
      }
      rmap = map;
      rmapFor = m;
    }
    return rmap;
  }
  function geometry() {
    const f = frameOf();
    if (!f) return null;
    const fr = f.getBoundingClientRect();
    const sr = screen.getBoundingClientRect();
    const s = f.offsetWidth > 0 ? fr.width / f.offsetWidth : 1;
    if (!(s > 0) || !Number.isFinite(s)) return null;
    return { fr, sr, s };
  }
  const live = () => measured() !== null && geometry() !== null;
  const nodeRect = (id) => { // stage の [左, 上, 幅, 高さ] か null(大きさが 0 の物は出さない)
    const r = rectsNow();
    const t = r && r.get(id);
    return t && (t[2] > 0 || t[3] > 0) ? t : null;
  };
  function stageRectOf(id) {
    const t = nodeRect(id);
    return t ? { x: t[0], y: t[1], w: t[2], h: t[3] } : null;
  }
  function rectOf(id) {
    const t = nodeRect(id);
    const g = t ? geometry() : null;
    return t && g ? { x: g.fr.left + t[0] * g.s, y: g.fr.top + t[1] * g.s, w: t[2] * g.s, h: t[3] * g.s } : null;
  }
  function toStage(cx, cy) {
    const g = geometry();
    return g && Number.isFinite(cx) && Number.isFinite(cy) ? { x: (cx - g.fr.left) / g.s, y: (cy - g.fr.top) / g.s } : null;
  }
  function fromStage(x, y) {
    const g = geometry();
    return g && Number.isFinite(x) && Number.isFinite(y) ? { x: g.fr.left + x * g.s, y: g.fr.top + y * g.s } : null;
  }
  function hitAll(cx, cy) {
    const p = toStage(cx, cy);
    const r = rectsNow();
    if (!p || !r) return [];
    const found = [];
    for (const [id, t] of r) {
      const n = index.get(id);
      if (!n || n.root) continue;
      if (p.x >= t[0] && p.x <= t[0] + t[2] && p.y >= t[1] && p.y <= t[1] + t[3] && (t[2] > 0 || t[3] > 0)) found.push(n);
    }
    found.sort((a, b) => compareStack(b, a));
    return found.map((n) => n.id);
  }
  function hit(cx, cy, opt = {}) {
    const list = hitAll(cx, cy);
    if (list.length === 0) return null;
    if (opt && opt.alt) {
      const at = list.indexOf(studio.selected());
      return at < 0 ? list[0] : list[(at + 1) % list.length];
    }
    if (opt && opt.deep) return list[0]; // Ctrl(⌘)+クリック: いちばん奥の物(第 4 版 11-1 の 4)
    refreshIndex();
    return resolvePick(index, list[0], scope);
  }
  // ----- 中に入る(まとめ)・複数を選ぶ(第 4 版 11 章) -----
  let scope = null;          // 入っているまとめの id(null=ページ)
  let extra = [];            // 複数を選んだ時の、2 つ目からの id
  let marquee = null;        // 範囲選択の途中 {x0,y0,x1,y1}(stage)
  const multiEls = [];
  const marqueeEl = make('ov-marquee', 'marquee', 4);
  marqueeEl.style.pointerEvents = 'none';
  marqueeEl.hidden = true;
  layer.append(marqueeEl);
  const scopeChanged = () => { for (const fn of [...scopeFns]) { try { fn(scope); } catch { /* 受け手 */ } } };
  const scopeFns = new Set();
  function setScope(id) {
    refreshIndex();
    const n = id ? index.get(id) : null;
    const next = n && !n.root ? id : null;
    if (next === scope) return;
    scope = next;
    scopeChanged();
    redraw();
  }
  function setMulti(ids) {
    const sel = studio.selected();
    extra = (Array.isArray(ids) ? ids : []).filter((x, i, a) => typeof x === 'string' && x !== sel && a.indexOf(x) === i);
    redraw();
    for (const fn of [...scopeFns]) { try { fn(scope); } catch { /* 受け手 */ } }
  }
  const selectedAll = () => { const sel = studio.selected(); return sel ? [sel, ...extra.filter((x) => x !== sel)] : []; };
  // 外側の一段(Esc): 入っているまとめを選び、その外のまとめ(無ければページ)へ戻る
  function scopeOut() {
    if (!scope) return false;
    refreshIndex();
    const was = scope;
    let up = null;
    for (let n = index.get(was); n && n.parent; ) { const p = index.get(n.parent); if (!p || p.root) break; if (p.group) { up = p.id; break; } n = p; }
    scope = up;
    studio.select(was);
    scopeChanged();
    redraw();
    return true;
  }
  function kindOf(id) {
    refreshIndex();
    const n = index.get(id);
    return n ? { kind: n.kind, root: n.root, free: n.free, z: n.z, parent: n.parent, depth: n.depth } : null;
  }
  function handlesOf(id) {
    refreshIndex();
    return handlesFor(index.get(id));
  }

  // ----- 描く -----
  const place = (el, x, y, w, h) => {
    el.style.left = `${x}px`; el.style.top = `${y}px`;
    if (w !== undefined) { el.style.width = `${w}px`; el.style.height = `${h}px`; }
  };
  const toLayer = (g, t) => ({ x: g.fr.left - g.sr.left + t[0] * g.s, y: g.fr.top - g.sr.top + t[1] * g.s, w: t[2] * g.s, h: t[3] * g.s });

  function paintSurface(g) {
    if (!g) { surface.hidden = true; return; }
    surface.hidden = false;
    place(surface, g.fr.left - g.sr.left, g.fr.top - g.sr.top, g.fr.width, g.fr.height);
    surface.style.pointerEvents = enabled ? 'auto' : 'none';
  }
  function hideSelection() {
    for (const el of multiEls) el.hidden = true;
    frameEl.hidden = true; labelEl.hidden = true;
    for (const h of handleEls.values()) h.hidden = true;
  }
  function paintSelection(g) {
    const id = studio.selected();
    if (!id) { hideSelection(); return; }
    const t = g ? nodeRect(id) : null;
    if (!t) { if (!measured()) return; hideSelection(); return; } // 測りが古い間は、前の絵のまま(ちらつかせない)
    const node = index.get(id);
    const r = toLayer(g, t);
    frameEl.hidden = false;
    place(frameEl, r.x, r.y, r.w, r.h);
    labelEl.hidden = false;
    labelEl.textContent = kindName(node);
    // 名前の札は枠の外の上(白い画面の上の灰色の余白にも出してよい)。上に余白が無い(見える所の上の端を越える)時だけ、枠の中の左上
    labelEl.style.left = `${r.x}px`;
    const stageTop = studio.el.stage.getBoundingClientRect().top;
    const room = screen.getBoundingClientRect().top + r.y - 26 - stageTop;
    labelEl.style.top = `${room >= 0 ? r.y - 26 : r.y + 2}px`;
    const parts = studio.readOnly ? [] : handlesFor(node);
    for (const [part, h] of handleEls) {
      if (!parts.includes(part)) { h.hidden = true; continue; }
      h.hidden = false;
      const [fx, fy] = H_POS[part];
      place(h, r.x + r.w * fx - HIT / 2, r.y + r.h * fy - HIT / 2);
    }
    hoverEl.hidden = true;
    paintMulti(g);
  }
  function paintMulti(g) {
    let n = 0;
    for (const id of extra) {
      const t = g ? nodeRect(id) : null;
      if (!t) continue;
      let el = multiEls[n];
      if (!el) { el = make('ov-frame ov-multi', 'multi', 3); el.style.pointerEvents = 'none'; layer.append(el); multiEls.push(el); }
      const r = toLayer(g, t);
      el.hidden = false;
      place(el, r.x, r.y, r.w, r.h);
      n++;
    }
    for (let i = n; i < multiEls.length; i++) multiEls[i].hidden = true;
    if (marquee && g) {
      const a = toLayer(g, [Math.min(marquee.x0, marquee.x1), Math.min(marquee.y0, marquee.y1), Math.abs(marquee.x1 - marquee.x0), Math.abs(marquee.y1 - marquee.y0)]);
      marqueeEl.hidden = false;
      place(marqueeEl, a.x, a.y, a.w, a.h);
    } else marqueeEl.hidden = true;
  }
  function paintGuides(g) {
    guides.textContent = '';
    if (!g) return;
    for (const it of guideItems) {
      const el = doc.createElement('div');
      el.className = it.box ? 'ov-guide-box' : 'ov-guide-line';
      el.dataset.kind = it.kind;
      el.dataset.ov = it.box ? 'guide-box' : 'guide-line';
      el.style.position = 'absolute';
      el.style.pointerEvents = 'none';
      if (it.box) {
        const r = toLayer(g, [it.x, it.y, it.w, it.h]);
        place(el, r.x, r.y, r.w, r.h);
      } else {
        const a = toLayer(g, [it.x1, it.y1, 0, 0]);
        const b = toLayer(g, [it.x2, it.y2, 0, 0]);
        const horizontal = Math.abs(b.y - a.y) <= Math.abs(b.x - a.x);
        if (horizontal) place(el, Math.min(a.x, b.x), a.y - 1, Math.abs(b.x - a.x), 2);
        else place(el, a.x - 1, Math.min(a.y, b.y), 2, Math.abs(b.y - a.y));
      }
      guides.append(el);
    }
  }
  function paintBadge(g) {
    if (!badgeState || !g) { badgeEl.hidden = true; return; }
    let cx, cy;
    if (typeof badgeState.target === 'string') {
      const r = rectOf(badgeState.target);
      if (!r) { badgeEl.hidden = true; return; }
      cx = r.x + r.w + 8; cy = r.y + r.h + 8;
    } else { cx = badgeState.target.x + 12; cy = badgeState.target.y + 12; }
    badgeEl.hidden = false;
    badgeEl.textContent = badgeState.text;
    place(badgeEl, cx - g.sr.left, cy - g.sr.top);
  }
  let hoverId = null;
  function paintHover(id) {
    hoverId = id;
    const g = geometry();
    const t = id && g && id !== studio.selected() ? nodeRect(id) : null;
    if (!t) { hoverEl.hidden = true; return; }
    const r = toLayer(g, t);
    hoverEl.hidden = false;
    place(hoverEl, r.x, r.y, r.w, r.h);
  }
  function redraw() {
    const g = geometry();
    rectsNow();
    paintSurface(g);
    paintSelection(g);
    paintGuides(g);
    paintBadge(g);
    if (hoverId !== null) paintHover(hoverId);
  }

  // ----- マウス -----
  const canGrab = () => !studio.readOnly && live() && studio.canvas && typeof studio.canvas[K.canDrag] === 'function' && studio.canvas[K.canDrag]();
  const fire = (set, payload) => { for (const fn of [...set]) { try { fn(payload); } catch { /* 受け手のミス */ } } };

  surface.addEventListener('pointermove', (e) => {
    if (marquee) { const p = toStage(e.clientX, e.clientY); if (p) { marquee.x1 = p.x; marquee.y1 = p.y; redraw(); } return; }
    if (e.buttons !== 0) return;
    paintHover(hit(e.clientX, e.clientY, { deep: e.ctrlKey || e.metaKey })); // Ctrl(⌘)の間は、いちばん奥の物に枠
  });
  surface.addEventListener('pointerup', (e) => {
    if (!marquee) return;
    const m = marquee;
    marquee = null;
    try { surface.releasePointerCapture(e.pointerId); } catch { /* ok */ }
    const box = [Math.min(m.x0, m.x1), Math.min(m.y0, m.y1), Math.abs(m.x1 - m.x0), Math.abs(m.y1 - m.y0)];
    if (box[2] < 3 && box[3] < 3) { redraw(); return; }
    refreshIndex();
    const ids = marqueePick(index, rectsNow() || new Map(), box, scope);
    const keep = m.add ? selectedAll() : [];
    const all = [...keep, ...ids.filter((x) => !keep.includes(x))];
    studio.select(all[0] || null);
    setMulti(all.slice(1));
  });
  surface.addEventListener('pointerleave', () => paintHover(null));
  surface.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const deep = e.ctrlKey || e.metaKey;
    const list = hitAll(e.clientX, e.clientY);
    refreshIndex();
    if (scope && (list.length === 0 || (list[0] !== scope && !isInside(index, list[0], scope)))) { scope = null; scopeChanged(); } // まとめの外を押した = 外へ戻る
    const id = hit(e.clientX, e.clientY, { alt: e.altKey, deep });
    if (e.shiftKey && id !== null && studio.selected()) { // Shift+クリック(動かさずに離す): 足す・外す(第 4 版 11-1 の 2)。引いた時は今までどおり縦か横の一方だけ
      const prev = selectedAll(), sx = e.clientX, sy = e.clientY;
      const up = (u) => {
        window.removeEventListener('pointerup', up, true);
        if (Math.hypot(u.clientX - sx, u.clientY - sy) >= 4) return;
        const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
        studio.select(next[0] || null);
        setMulti(next.slice(1));
      };
      window.addEventListener('pointerup', up, true);
    }
    if (id === null && !studio.readOnly) { // 何も無い所(根の上)を引く = 範囲選択
      const p = toStage(e.clientX, e.clientY);
      if (p) { marquee = { x0: p.x, y0: p.y, x1: p.x, y1: p.y, add: e.shiftKey }; try { surface.setPointerCapture(e.pointerId); } catch { /* ok */ } }
    }
    if (!(extra.length && (id === studio.selected() || extra.includes(id)))) { studio.select(id); setMulti([]); }
    paintHover(null);
    if (id !== null && canGrab()) fire(grabFns, { id, part: 'body', event: e });
  });
  surface.addEventListener('dblclick', (e) => {
    const id = hit(e.clientX, e.clientY);
    if (id === null) return;
    refreshIndex();
    const n = index.get(id);
    if (n && n.group && id !== scope) { // まとめに入る: 中の、押した所の物を選ぶ(第 4 版 11-1 の 4)
      scope = id;
      scopeChanged();
      const inner = hit(e.clientX, e.clientY);
      studio.select(inner && inner !== id ? inner : id);
      setMulti([]);
      redraw();
      return;
    }
    fire(dblFns, { id, event: e });
  });
  doc.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !scope || studio.textEditing || studio.dragging) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (scopeOut()) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  surface.addEventListener('contextmenu', (e) => {
    const id = hit(e.clientX, e.clientY);
    if (id !== null && id !== studio.selected()) studio.select(id);
    if (id !== null) { e.preventDefault(); fire(ctxFns, { id, event: e }); }
  });
  for (const [part, h] of handleEls) {
    h.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const id = studio.selected();
      if (id && canGrab()) fire(grabFns, { id, part, event: e });
    });
  }

  // ----- 描き直しの引き金 -----
  studio.on((e) => {
    if (e.type === 'site' || e.type === 'page' || e.type === 'width' || e.type === 'zoom') dirty = true;
    if (e.type === 'page') { hideSelection(); guideItems = []; badgeState = null; rmapFor = null; scope = null; extra = []; }
    if (e.type === 'select' && extra.length && !extra.includes(e.id) && e.id !== null && !selectedAll().includes(e.id)) extra = [];
    if (e.type === 'select' && e.id === null) extra = [];
    if (e.type === 'site' && extra.length) { refreshIndex(); extra = extra.filter((x) => index.has(x)); }
    redraw();
  });
  let lastSig = '';
  const sigNow = () => {
    const m = measured();
    const w = studio.width();
    return `${m ? `${m.rev}:${m.seq}` : '-'}|${w.kind}|${w.zoom}`;
  };
  const tick = () => {
    const s = sigNow();
    if (s !== lastSig) { lastSig = s; redraw(); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => redraw());
    ro.observe(screen); ro.observe(host);
  }
  window.addEventListener('resize', redraw);

  const api = {
    live, rectOf, stageRectOf, kindOf, handlesOf, hit, hitAll, toStage, fromStage, redraw,
    onGrab: (fn) => { grabFns.add(fn); return () => grabFns.delete(fn); },
    onDouble: (fn) => { dblFns.add(fn); return () => dblFns.delete(fn); },
    onContext: (fn) => { ctxFns.add(fn); return () => ctxFns.delete(fn); },
    guide: {
      line(a, b, opt = {}) {
        if (!isObj(a) || !isObj(b) || ![a.x, a.y, b.x, b.y].every(Number.isFinite) || guideItems.length >= MAX_GUIDES) return false;
        guideItems.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, kind: opt.kind === 'snap' ? 'snap' : 'drop' });
        redraw();
        return true;
      },
      box(r, opt = {}) {
        if (!isObj(r) || ![r.x, r.y, r.w, r.h].every(Number.isFinite) || guideItems.length >= MAX_GUIDES) return false;
        guideItems.push({ box: true, x: r.x, y: r.y, w: r.w, h: r.h, kind: opt.kind === 'snap' ? 'snap' : 'drop' });
        redraw();
        return true;
      },
      clear() { guideItems = []; redraw(); },
    },
    badge(text, target) {
      if (text === null || text === undefined || (typeof target !== 'string' && !(isObj(target) && Number.isFinite(target.x) && Number.isFinite(target.y)))) badgeState = null;
      else badgeState = { text: String(text).slice(0, MAX_BADGE), target };
      redraw();
    },
    setEnabled(on) { enabled = !!on; redraw(); },
    // 第 4 版 11 章: 中に入る・複数を選ぶ
    scope: () => scope,
    setScope,
    scopeOut,
    onScope: (fn) => { scopeFns.add(fn); return () => scopeFns.delete(fn); },
    selection: selectedAll,
    setMulti,
  };
  studio.overlay = api;
  redraw();
}
