// public/v4/app.js : 新しい画面の骨組み(設計書 第 4 版 1 章・7-1。単位 W4)
// 素の ES module。左の帯・左の欄・右の欄・上の帯・真ん中の窓・空のページの「+」・部品の読み込み口を作る。
// 守る事: ① この中の JS に日本語を直接書かない(コメントは可)。画面の字は words.mjs から。サイトの値の名前(日本語)は、
//   下の K の表に Unicode の書き方(\uXXXX)で持つ。② innerHTML は使わない(DOM で組む)。③ style 属性と style タグを書かない(JS からの el.style.x は可)。
//   ④ 窓への手紙は canvas.js の口だけを使う。
//
// ■ 部品のつなぎ方(このあとの単位 W6〜W17・W19・W23 が使う約束)
//   部品のファイル(public/v4/<名前>.js)は、parts.mjs の PARTS に名前がある物だけ、その順に読み込まれる(無いファイルは飛ばす)。
//   部品は `export function mount(studio)`(async 可)を出す。止まっても他の部品は動く(知らせを出す)。
//   JS の名前は ASCII(この約束は設計書の「工房」の ASCII 版。tests/v4-words.test.mjs が JS の日本語を禁じるため)。
//   studio の口:
//     site.read()                       今のサイトの写し(書きかえても響かない)。絵の名簿は、サーバーの返事が正
//     change(fn, {group}) -> {ok, changed, errors}   fn(draft) で draft を直す(または新しい形を return)。1 回の「戻す」単位。
//                                       {amend:true} を付けると、新しい「戻す」の段を積まず直前の段に含める(自動の直し用。box-fit.js)。
//                                       group を付けると、引く間・字を打つ間は 1 回にまとまる(閉じるまで)。model の確かめ(checkSite)を通らない形は積まない(ok=false)
//     closeGroup() / undo() / redo() / canUndo() / canRedo()
//     selected() / select(id|null)     選んでいる物の id。選ぶと、右の欄に面があれば右の欄が開く
//     page() / selectPage(id)           今のページ id
//     width() -> {kind:'pc'|'tablet'|'phone', px:1280|768|390, zoom:1 以下の数}    setWidth(kind)
//     moveMode() -> 'free'|'flow'       効いている動かし方(PC の幅=選んだ方・はじめは 'free'。タブレット・スマホの幅の間は 'flow' に固定)
//     setZoom(z|null) / zoomFit() / zoomIsAuto()   縮めを決める(0.1〜2。null=自動=真ん中の幅に合わせる)。作業スペースのズーム(第 4 版 9-3)
//     setMoveMode('free'|'flow')        選ぶ(固定の間・読むだけの間は選んだ方だけ覚える/押す所は aria-disabled)。効いている方が変わると emit {type:'moveMode', value}
//     canvas                            真ん中の窓(canvas.js の口: edit(id) は startEdit=編集を始める・測り・ドラッグできる・試し中・状態)
//     tryMotion(id) -> bool             その物の動きを窓で 1 回見せる
//     wire() -> bool / setWire(on)      ワイヤー表示(灰色の下がき。第 4 版 10 章)。サイトごとに localStorage に覚える。emit {type:'wire'}
//     announce(type)                    部品から知らせを出す('wsSelect' だけ=作業スペースで選んだ)
//     left / right                      欄。left.add(key, el) -> remove / .open(key?) / .close() / .toggle(key) / .current() / .isOpen() / .afterPlace()
//                                       key は words.mjs の NAMES のキー(左=add pages layers assets templates。右=look motion)。
//                                       左は幅 1200 より狭い時に真ん中の上へ重ねて開く。物を置いたら left.afterPlace() で自分で閉じる
//     top.button(key, onClick, {zone, id}) -> button    上の帯に絵記号の押す所を足す。zone='left'|'center'|'right'(省くと right。右は書き出すの手前に入る)
//     top.add(zone, el) / top.menuAdd(key, onClick)     上の帯に好きな要素・メニューの項目を足す。top.el(zone) でその入れもの
//     el.stage / el.screen / el.host / el.exportButton   骨組みの要素(窓の親・白い画面・書き出すボタン。丸い数をここに付ける)
//     notify(text, {kind:'info'|'error', sticky?})  知らせ(下の帯。text は words.mjs の NOTICES から。textContent で入れる)。sticky:true は 4.5 秒で消えない(置くモードの間など)。ほかの知らせが消えると、また出る。notify('') で消す
//     on(fn) -> off                     変わった時の知らせ。fn({type, ...}) type = 'site'(形が変わった) 'select' 'page' 'width'(幅の種類) 'zoom'(縮めだけ=見え方だけ) 'save'({state}) 'pane'({side, open, key}) 'export'({body})
//     onText(fn) -> off                 窓から来た字の手紙 fn(id, text)(親で model の確かめを通してから change で入れる)
//     readOnly / saveState() / save()   見るだけ・'saved'|'dirty'|'saving'|'failed'|'conflict'|'readonly'・いま保存(戻り Promise<bool>)
//     setAssets(list)                   絵の名簿だけ入れかえ(履歴に積まない・保存の「変更あり」にしない)。type 'site' を出す
//     css(href)                         部品の CSS を読む(/v4/ からの道。CSP の style-src 'self' で通る)
//     limits.name                       サイトの名前の上限(60。LIMITS の名前字数)
//   この骨組みが自分で持つ物: 保存(2 秒後・同じ番号でぶつかったら止める)・戻す/やり直す(上の帯と Ctrl+Z / Ctrl+Y)・
//   窓の取り付け・幅の切りかえと縮め(白い画面を欄の 96% に収める)・空のページの「+」。
//   下見と書き出すは output.js(第 4 版だけの物。古い画面の start.js には頼らない)。結果の帯は 1 行。
//   サーバーの口は今のまま(下の api)。history.js・canvas.js・shared/model.mjs は、窓と共に残した物を読む(古い画面の public/app.js・start.js は 古い画面_第3版/ へ移した)。

import { createHistory, keyAction } from '../history.js';
import { checkSite, LIMITS } from '../shared/model.mjs';
import { mountCanvas } from '../canvas.js';
import { mountOutput } from './output.js';
import { tip, NAMES, NOTICES } from './words.mjs';
import { icon } from './icons.mjs';
import { PARTS } from './parts.mjs';
import { kuchi } from '../shared/kuchi.mjs';
import { createSaver, SAVE_DELAY, stampVersion } from './saver.mjs';
export { SAVE_DELAY };

// サイトの値・窓の口の日本語の名前(Unicode の書き方。コメントが読み方)
const K = {
  pages: '\u30da\u30fc\u30b8',        // ページ
  body: '\u4e2d\u8eab',               // 中身
  kids: '\u5b50',                     // 子
  name: '\u540d\u524d',               // 名前
  assets: '\u7d75',                   // 絵
  site: '\u30b5\u30a4\u30c8',         // サイト
  baseNo: '\u5143\u306e\u756a\u53f7', // 元の番号
  savedNo: '\u4fdd\u5b58\u306e\u756a\u53f7', // 保存の番号
  missed: '\u5199\u305b\u306a\u304b\u3063\u305f\u7d75', // 写せなかった絵
  nameMax: '\u540d\u524d\u5b57\u6570', // 名前字数
  viewOnly: '\u898b\u308b\u3060\u3051', // 見るだけ
  kind: '\u7a2e\u985e',               // 種類
  w: '\u5e45',                        // 幅
  zoom: '\u7e2e\u3081',               // 縮め
  keepSel: '\u9078\u3093\u3067\u3044\u308b\u8981\u7d20', // 選んでいる要素
  readSite: '\u72b6\u614b\u3092\u8aad\u3080', // 状態を読む
  curPage: '\u4eca\u306e\u30da\u30fc\u30b8', // 今のページ
  pick: '\u9078\u3076',               // 選ぶ
  onChange: '\u5909\u308f\u3063\u305f\u3089', // 変わったら
  curWidth: '\u4eca\u306e\u5e45',     // 今の幅
  closeIt: '\u9589\u3058\u308b',      // 閉じる
  saveIt: '\u4fdd\u5b58\u3059\u308b', // 保存する
  shape: '\u5f62',                    // 形
  pageEv: '\u30da\u30fc\u30b8',       // ページ
  selEv: '\u9078\u3073',              // 選び
  widthEv: '\u5e45',
  group: '\u307e\u3068\u3081', // まとめ
  cont: '\u7d9a\u304d',       // 続き
  wireIt: '\u4e0b\u304c\u304d', // 下がき(窓の口: ワイヤーフレームの表示か。第 4 版 10 章)
  studio: '\u5de5\u623f', // 工房                  // 幅
  emptyNote: String.fromCodePoint(0x7a7a, 0x306e, 0x77e5, 0x3089, 0x305b), // 空の知らせ(窓の口の選び。canvas.js の mountCanvas)
};

export const WIDTHS = Object.freeze({ pc: 1280, tablet: 768, phone: 390 });
const FIT_RATIO = 0.96;          // 白い画面を、真ん中の幅の 96% に収める(設計書 1-1)
const MIN_PAGE_H = 360;           // 白い画面の最低の高さ(ページの px。縮めを掛けて出す)
const OVERLAY_BELOW = 1200;      // これより狭い時、左の欄は真ん中の上に重ねる(設計書 1-3)
const SITE_ID = /^[a-z0-9]{12}$/;
const PART_FILE = /^[a-z0-9][a-z0-9.-]*\.(js|mjs)$/;

// ---------- サーバーへの頼み(口 public/shared/kuchi.mjs を通す。画面は fetch を直接書かない) ----------
// 返事は { ok, status, body }(第 3 版の call と同じ)。saver.mjs・output.js へは、今までと同じ形の api で渡す
const api = {
  open: (id) => kuchi.openSite(id),
  save: (id, baseNo, site) => kuchi.saveSite(id, baseNo, site),
  opened: (id) => kuchi.opened(id),
  saveAsNew: (id, site, name) => kuchi.saveAsNew(id, site, name),
  preview: (id) => kuchi.preview(id),
  exportSite: (id) => kuchi.exportSite(id),
};

// ---------- 小さな道具 ----------
const $ = (id) => document.getElementById(id);
const clone = (x) => JSON.parse(JSON.stringify(x));
function el(tag, cls, attrs) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (attrs) for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}
// 絵記号の押す所(title と aria-label に「名前 キー」)
function iconButton(key, onClick, cls = 'v4-ib') {
  const b = el('button', cls, { type: 'button', title: tip(key), 'aria-label': tip(key) });
  b.append(icon(key));
  if (onClick) b.addEventListener('click', onClick);
  return b;
}

// ---------- 状態 ----------
const listeners = new Set();
const textListeners = new Set();
const emit = (e) => { for (const fn of [...listeners]) { try { fn(e); } catch { /* 受け手のミスで止めない */ } } };

let H = null;
let saver = null;
let selected = null;
let curPage = null;
let widthKind = 'pc';
let zoom = 1;
let userZoom = null; // 人が選んだ縮め(null = 今までの自動。真ん中の幅に合わせる)。作業スペース(設計書 第 4 版 9-3)の[大きく][小さく]・Ctrl+ホイール
export const ZOOM_RANGE = Object.freeze([0.1, 2]);
let assetList = null;
let readOnly = false;
let leaving = false;
let canvasHandle = null;
let siteId = null;
// ワイヤーフレームの表示(第 4 版 10 章)。サイトの値は変えず、窓の描き方だけを変える。サイトごとにブラウザに覚える(保存のデータには入れない)
let wireOn = false;
const WIRE_STORE = 'kobo-wire:';
function readWire(id) { try { return !!id && window.localStorage.getItem(WIRE_STORE + id) === '1'; } catch { return false; } }
function setWire(on) {
  const v = !!on;
  if (v === wireOn) return;
  wireOn = v;
  try { if (siteId) { if (v) window.localStorage.setItem(WIRE_STORE + siteId, '1'); else window.localStorage.removeItem(WIRE_STORE + siteId); } } catch { /* 覚えられなくても切りかえは効く */ }
  emit({ type: 'wire', value: v });
}

function pageEmpty(site) {
  const p = (site[K.pages] || []).find((x) => x.id === curPage);
  if (!p) return false;
  const kids = p[K.body] && p[K.body][K.kids];
  return !(Array.isArray(kids) && kids.length > 0);
}
function elementExists(site, id) {
  const walk = (node) => {
    if (!node || typeof node !== 'object') return false;
    if (node.id === id) return true;
    const kids = node[K.kids];
    return Array.isArray(kids) && kids.some(walk);
  };
  return (site[K.pages] || []).some((p) => walk(p[K.body]));
}

// ---------- 欄(左・右) ----------
function makePane(side, host, { tabs }) {
  const surfaces = new Map(); // key -> {el, section}
  let current = null;
  let isOpen = false;
  const head = el('div', 'v4-pane-head');
  const title = el('span', 'v4-pane-title');
  const tabRow = el('div', 'v4-tabs', { role: 'tablist' });
  const closeBtn = iconButton('close', () => api2.close());
  head.append(tabs ? tabRow : title, closeBtn);
  const bodyBox = el('div', 'v4-pane-body');
  host.append(head, bodyBox);

  function paint() {
    for (const [k, s] of surfaces) s.section.hidden = k !== current;
    title.textContent = current ? NAMES[current] : '';
    if (current) host.setAttribute('aria-label', NAMES[current]);
    tabRow.textContent = '';
    if (tabs) {
      for (const k of surfaces.keys()) {
        const t = el('button', 'v4-tab', { type: 'button', role: 'tab', title: tip(k), 'aria-label': tip(k), 'aria-selected': String(k === current) });
        t.append(icon(k));
        const label = el('span', 'v4-tab-label');
        label.textContent = NAMES[k];
        t.append(label);
        t.addEventListener('click', () => api2.open(k));
        tabRow.append(t);
      }
    }
  }
  const api2 = {
    add(key, node) {
      if (!Object.hasOwn(NAMES, key)) throw new Error(`pane: unknown key ${key}`);
      if (surfaces.has(key)) surfaces.get(key).section.remove();
      const section = el('section', 'v4-surface', { 'data-surface': key });
      section.append(node);
      surfaces.set(key, { el: node, section });
      bodyBox.append(section);
      if (!current) current = key;
      paint();
      return () => { const s = surfaces.get(key); if (s && s.el === node) { s.section.remove(); surfaces.delete(key); if (current === key) current = surfaces.keys().next().value || null; paint(); } };
    },
    has: (key) => surfaces.has(key),
    open(key) {
      const k = key || current || (side === 'left' ? 'add' : null);
      if (!k) return false;
      if (!surfaces.has(k)) { // 面がまだ無い時も、名前だけの空の面で開く(左の帯の押す所が効かないままにしない)
        const section = el('section', 'v4-surface', { 'data-surface': k });
        surfaces.set(k, { el: null, section, placeholder: true });
        bodyBox.append(section);
      }
      current = k;
      isOpen = true;
      host.hidden = false;
      paint();
      emit({ type: 'pane', side, open: true, key: current });
      return true;
    },
    close() {
      if (!isOpen) return false;
      isOpen = false;
      host.hidden = true;
      emit({ type: 'pane', side, open: false, key: current });
      return true;
    },
    toggle(key) { return isOpen && (!key || key === current) ? !api2.close() : api2.open(key); },
    current: () => (isOpen ? current : null),
    isOpen: () => isOpen,
    el: host,
  };
  return api2;
}

// ---------- 骨組み ----------
const left = makePane('left', $('v4-left'), { tabs: false });
const right = makePane('right', $('v4-right'), { tabs: true });
left.overlay = () => window.innerWidth < OVERLAY_BELOW;
left.afterPlace = () => (left.overlay() ? left.close() : false);

const topZones = { left: $('v4-top-left'), center: $('v4-top-center'), right: $('v4-top-right') };
const top = {
  el: (zone) => topZones[zone] || topZones.right,
  add(zone, node) { (topZones[zone] || topZones.right).append(node); return () => node.remove(); },
  button(key, onClick, opt = {}) {
    const b = iconButton(key, onClick);
    if (opt.id) b.id = opt.id;
    const zone = topZones[opt.zone] || topZones.right;
    if (!opt.zone && zone === topZones.right && $('btn-export') && $('btn-export').parentNode === zone) zone.insertBefore(b, $('btn-preview') || $('btn-export'));
    else zone.append(b);
    return b;
  },
  menuAdd(key, onClick) {
    const item = el('button', 'v4-menu-item', { type: 'button' });
    item.textContent = NAMES[key];
    item.addEventListener('click', () => { closeMenu(); onClick(); });
    $('v4-menu').append(item);
    return () => item.remove();
  },
};

let toastTimer = null;
let stickyNote = null; // 消さない知らせ(置くモードなど)。ほかの知らせが消えたあとに、また出す
function paintToast(text, kind) {
  const t = $('v4-toast');
  t.textContent = String(text || '');
  t.dataset.kind = kind === 'error' ? 'error' : 'info';
  t.hidden = !text;
}
function notify(text, opt = {}) {
  clearTimeout(toastTimer);
  if (!text) { stickyNote = null; paintToast('', 'info'); return; } // 空の知らせ = 消さない知らせも含めて消す
  if (opt.sticky) { stickyNote = { text, kind: opt.kind }; paintToast(text, opt.kind); return; }
  paintToast(text, opt.kind);
  toastTimer = setTimeout(() => { if (stickyNote) paintToast(stickyNote.text, stickyNote.kind); else paintToast('', 'info'); }, 4500);
}

function currentWidth() { return { kind: widthKind, px: WIDTHS[widthKind], zoom }; }
// 縮めを決める(null = 自動に戻す)。範囲 10%〜200%。変われば type 'zoom' を出す(fit の中)
function setZoom(z) {
  if (z === null || z === undefined) userZoom = null;
  else if (typeof z === 'number' && Number.isFinite(z)) userZoom = Math.max(ZOOM_RANGE[0], Math.min(ZOOM_RANGE[1], Math.round(z * 1000) / 1000));
  else return false;
  fit();
  return true;
}

function fit() {
  const stage = $('v4-stage');
  const px = WIDTHS[widthKind];
  const avail = Math.floor(stage.clientWidth * FIT_RATIO);
  const auto = avail > 0 && avail < px ? Math.max(0.1, avail / px) : 1;
  const next = userZoom === null ? auto : userZoom;
  const changed = Math.abs(next - zoom) > 0.001;
  zoom = next;
  const scr = $('v4-screen');
  scr.style.width = `${Math.round(px * zoom)}px`;
  // 白い画面の最低の高さも縮めを掛ける(ページの px で決めて、見え方だけ縮める。CSS の 100vh のままだと、縮めても白い所だけが縮まない)
  scr.style.minHeight = `${Math.round(minPageHeight() * zoom)}px`;
  const z = $('v4-zoom');
  z.textContent = `${Math.round(zoom * 100)}%`;
  // 縮めだけが変わった時は 'zoom'(見え方だけ)。'width' は幅の種類が変わった時だけ(setWidth が出す)
  if (changed) emit({ type: 'zoom', value: currentWidth() });
}
// 白い画面の最低の高さ(ページの px)。今までの CSS の max(360px, 100vh - 160px) と同じ数を、縮め 100% の時の長さとして使う
function minPageHeight() { return Math.max(MIN_PAGE_H, (window.innerHeight || 0) - 160); }

// 動かし方(自由/並び)。選んだ方は覚えない(開き直すと自由)。タブレット・スマホの幅の間は並びに固定
let moveChoice = 'free';
function moveMode() { return widthKind === 'pc' ? moveChoice : 'flow'; }
function moveLocked() { return widthKind !== 'pc'; }
function paintMove() {
  const cur = moveMode();
  for (const b of document.querySelectorAll('[data-move]')) {
    b.setAttribute('aria-pressed', String(b.dataset.move === cur));
    const dis = readOnly || moveLocked();
    if (dis) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
    b.title = moveLocked() ? NOTICES.moveLocked : NOTICES[b.dataset.move === 'free' ? 'moveFree' : 'moveFlow'];
    b.setAttribute('aria-label', b.title);
  }
}
function setMoveMode(m) {
  if (m !== 'free' && m !== 'flow') return;
  if (readOnly) return;
  const before = moveMode();
  moveChoice = m;
  paintMove();
  if (moveMode() !== before) emit({ type: 'moveMode', value: moveMode() });
}

function setWidth(kind) {
  if (!WIDTHS[kind] || kind === widthKind) return;
  const beforeMode = moveMode();
  widthKind = kind;
  for (const b of document.querySelectorAll('[data-width]')) b.setAttribute('aria-pressed', String(b.dataset.width === widthKind));
  fit();
  paintMove();
  emit({ type: 'width', value: currentWidth() });
  if (moveMode() !== beforeMode) emit({ type: 'moveMode', value: moveMode() });
}

function select(id) {
  const v = id || null;
  if (v === selected) return;
  selected = v;
  emit({ type: 'select', id: v });
  if (v && right.has && (right.has('look') || right.has('motion')) && !right.isOpen()) right.open(right.current() || (right.has('look') ? 'look' : 'motion'));
}
function selectPage(id) {
  if (id === curPage) return;
  curPage = id;
  selected = null;
  paintPlus();
  emit({ type: 'page', id });
  emit({ type: 'select', id: null });
}

function paintPlus() {
  const plus = $('v4-plus');
  plus.hidden = !H || readOnly || !pageEmpty(H.get());
}

function paintHistoryButtons() {
  const u = $('btn-undo'), r = $('btn-redo');
  if (u) u.disabled = readOnly || !H || !H.canUndo();
  if (r) r.disabled = readOnly || !H || !H.canRedo();
}

function readSite() {
  if (!H) return null;
  const s = H.get();
  if (assetList) s[K.assets] = clone(assetList);
  return s;
}

const studio = {
  site: { read: readSite },
  change: null,
  closeGroup: () => { if (H) H.close(); },
  undo: () => (H ? H.undo() : false),
  redo: () => (H ? H.redo() : false),
  canUndo: () => !!H && H.canUndo(),
  canRedo: () => !!H && H.canRedo(),
  selected: () => selected,
  select,
  page: () => curPage,
  selectPage,
  width: currentWidth,
  setWidth,
  moveMode,
  setMoveMode,
  setZoom,
  zoomFit: () => setZoom(null),
  zoomIsAuto: () => userZoom === null,
  minPageHeight: () => minPageHeight(), // 白い画面の最低の高さ(ページの px)。ページの並び(page-stack.js)の小さな窓も同じ高さにそろえる
  wire: () => wireOn,
  setWire,
  // 部品からの知らせ(決まった種類だけ): 'wsSelect' = 作業スペースで選ぶ物が変わった(右の欄が見直す)
  announce(type) { if (type === 'wsSelect') emit({ type }); },
  get canvas() { return canvasHandle; },
  // 窓の口の名前は「試す」(canvas.js の戻りの名前)。K の表と同じく、字の番号で書く
  tryMotion: (id) => (canvasHandle && typeof canvasHandle['\u8a66\u3059'] === 'function' ? !!canvasHandle['\u8a66\u3059'](id) : false),
  left,
  right,
  top,
  el: { stage: $('v4-stage'), screen: $('v4-screen'), host: $('v4-canvas-host'), get exportButton() { return $('btn-export'); } },
  notify,
  on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  onText: (fn) => { textListeners.add(fn); return () => textListeners.delete(fn); },
  get readOnly() { return readOnly; },
  dragging: false, // 引いている間 true(move-flow・move-free・resize が立てる。keys.js が近道を止める)
  saveState: () => (saver ? saver.state() : 'saved'),
  save: () => (saver ? saver.saveNow() : Promise.resolve(false)),
  setAssets(list) {
    if (!Array.isArray(list) || list.some((a) => a === null || typeof a !== 'object' || Array.isArray(a))) return false;
    assetList = clone(list);
    emit({ type: 'site', change: 'assets' });
    return true;
  },
  css(href) {
    if (typeof href !== 'string' || !/^[a-z0-9][a-z0-9.-]*\.css$/.test(href)) return false;
    const l = el('link', '', { rel: 'stylesheet', href: new URL(href, import.meta.url).href });
    document.head.append(l);
    return true;
  },
  limits: { name: LIMITS[K.nameMax] },
};
// change の group は history.js の「まとめ」(日本語の名前)。ここで正しい名前に直して渡す
studio.change = (fn, opt = {}) => {
  if (!H || readOnly || typeof fn !== 'function') return { ok: false, changed: false, errors: [] };
  const before = H.get();
  let refused = null;
  let changed = false;
  const o = {};
  if (typeof opt.group === 'string' && opt.group) o[K.group] = opt.group;
  if (opt.amend === true) o[K.cont] = true;
  try {
    changed = H.apply((draft) => {
      const r = fn(draft);
      const next = r === undefined ? draft : r;
      const c = checkSite(next);
      if (!c.ok) { refused = c.errors; return before; }
      return next;
    }, o);
  } catch {
    return { ok: false, changed: false, errors: [] };
  }
  return { ok: refused === null, changed, errors: refused || [] };
};

// 窓(canvas.js)・出力(start.js)に渡す、日本語の名前の口(今の画面の「工房」と同じ名前)
const legacy = {
  [K.keepSel]: () => selected,
  [K.readSite]: () => readSite(),
  [K.curPage]: () => curPage,
  [K.pick]: (id) => select(id),
  [K.curWidth]: () => ({ [K.kind]: widthKind, [K.w]: WIDTHS[widthKind], [K.zoom]: zoom }),
  [K.onChange]: (fn) => studio.on((e) => {
    const map = { site: K.shape, page: K.pageEv, select: K.selEv, width: K.widthEv, zoom: K.widthEv, wire: K.shape }; // zoom も窓には「幅」(描く大きさの直しだけ)
    if (map[e.type]) fn({ [K.kind]: map[e.type] });
  }),
  [K.closeIt]: () => studio.closeGroup(),
  [K.saveIt]: () => studio.save(),
  get [K.viewOnly]() { return readOnly; },
  [K.wireIt]: () => wireOn,
};

// ---------- 上の帯・左の帯 ----------
function closeMenu() { $('v4-menu').hidden = true; $('v4-menu-btn').setAttribute('aria-expanded', 'false'); }

function buildChrome(site) {
  const rail = $('v4-rail');
  rail.setAttribute('aria-label', NAMES.layers);
  for (const key of ['add', 'pages', 'layers', 'assets', 'templates']) {
    const b = iconButton(key, () => left.toggle(key), 'v4-ib v4-rail-btn');
    b.dataset.rail = key;
    b.setAttribute('aria-pressed', 'false');
    rail.append(b);
  }
  left.el.setAttribute('aria-label', NAMES.add);
  right.el.setAttribute('aria-label', NAMES.look);
  // 幅 1200 より狭い時は、右の欄が開く時に左の欄を閉じる(真ん中が狭くなりすぎない。区切り B の直し)
  on2('pane', (e) => { if (e.side === 'right' && e.open && left.overlay() && left.isOpen()) left.close(); });
  on2('pane', (e) => {
    if (e.side !== 'left') return;
    for (const b of rail.querySelectorAll('[data-rail]')) b.setAttribute('aria-pressed', String(e.open && b.dataset.rail === e.key));
  });

  // 上の帯 左: メニュー・サイトの名前・保存の印
  const menuBtn = iconButton('menu', () => {
    const open = $('v4-menu').hidden;
    $('v4-menu').hidden = !open;
    menuBtn.setAttribute('aria-expanded', String(open));
  });
  menuBtn.id = 'v4-menu-btn';
  menuBtn.setAttribute('aria-expanded', 'false');
  menuBtn.setAttribute('aria-haspopup', 'true');
  const menu = el('div', 'v4-menu', { id: 'v4-menu', role: 'group' });
  menu.hidden = true;
  const home = el('a', 'v4-menu-item', { href: '/' });
  home.textContent = NAMES.mySites;
  menu.append(home);
  const nameEl = el('span', 'v4-site-name', { id: 'v4-site-name' });
  nameEl.textContent = site[K.name];
  nameEl.title = site[K.name];
  const dot = el('button', 'v4-save', { type: 'button', id: 'btn-save', 'data-state': 'saved' });
  topZones.left.append(menuBtn, menu, nameEl, dot);
  document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target) && !menuBtn.contains(e.target)) closeMenu(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { closeMenu(); menuBtn.focus(); } });
  dot.addEventListener('click', () => { if (saver && saver.state() === 'failed') saver.saveNow(); });

  // 上の帯 真ん中: 画面の幅
  const group = el('div', 'v4-seg', { role: 'group' });
  for (const k of ['pc', 'tablet', 'phone']) {
    const b = iconButton(k, () => setWidth(k), 'v4-ib v4-seg-btn');
    b.dataset.width = k;
    b.setAttribute('aria-pressed', String(k === widthKind));
    group.append(b);
  }
  topZones.center.append(group);
  const mg = el('div', 'v4-seg v4-seg-move', { role: 'group' });
  for (const k of ['free', 'flow']) {
    const b = iconButton(k, () => { if (!readOnly && !moveLocked()) setMoveMode(k); }, 'v4-ib v4-seg-btn');
    b.dataset.move = k;
    const lbl = el('span', 'v4-seg-lbl');
    lbl.textContent = k === 'free' ? NAMES.free : NAMES.flowShort; // 短い字を絵記号の横に(色だけに頼らない)
    b.append(lbl);
    mg.append(b);
  }
  topZones.center.append(mg);
  paintMove();

  // 上の帯 右: 戻す・やり直す・下見・書き出す
  const undo = iconButton('undo', () => studio.undo());
  undo.id = 'btn-undo';
  const redo = iconButton('redo', () => studio.redo());
  redo.id = 'btn-redo';
  const prev = iconButton('preview', null);
  prev.id = 'btn-preview';
  const exp = iconButton('export', null);
  exp.id = 'btn-export';
  topZones.right.append(undo, redo, prev, exp);
  prev.disabled = true;
  exp.disabled = true;
  if (!kuchi[String.fromCodePoint(0x51fa, 0x6765, 0x308b)][String.fromCodePoint(0x4e0b, 0x898b)]) prev.hidden = true; // ネット版は下見が無い(output.js が押す所を探すので、消さずに隠す)

  $('v4-plus').title = tip('add');
  $('v4-plus').setAttribute('aria-label', tip('add'));
  $('v4-plus').append(icon('add'));
  $('v4-plus').addEventListener('click', () => left.open('add'));
  $('v4-narrow').textContent = NOTICES.narrowScreen;
  $('v4-narrow').setAttribute('role', 'note');
}
function on2(type, fn) { studio.on((e) => { if (e.type === type) fn(e); }); }

function paintSave(state) {
  const dot = $('btn-save');
  if (!dot) return;
  const text = { saved: NOTICES.saved, dirty: NOTICES.savePending, saving: NOTICES.saving, failed: NOTICES.saveFailed, conflict: NOTICES.saveConflict, readonly: NOTICES.readOnly }[state] || '';
  dot.dataset.state = state;
  dot.title = text;
  dot.setAttribute('aria-label', text);
  const banner = $('v4-banner');
  banner.textContent = '';
  if (state === 'failed' || state === 'conflict') {
    const msg = el('span', 'v4-banner-text');
    msg.textContent = text;
    banner.append(msg);
    if (state === 'failed') {
      const retry = el('button', 'v4-btn', { type: 'button' });
      retry.textContent = NAMES.retry;
      retry.addEventListener('click', () => saver.saveNow());
      banner.append(retry);
    } else {
      const keep = el('button', 'v4-btn primary', { type: 'button' });
      keep.textContent = NAMES.keepNew;
      keep.addEventListener('click', keepAsNew);
      const reopen = el('button', 'v4-btn', { type: 'button' });
      reopen.textContent = NAMES.reopen;
      reopen.addEventListener('click', () => location.reload());
      banner.append(keep, reopen);
    }
  }
  banner.hidden = !(state === 'failed' || state === 'conflict');
  emit({ type: 'save', state });
}

// 「このタブの形を新しいサイトとして残す」(保存がぶつかった時。サーバーの save-as-new の口)
async function keepAsNew() {
  const site = H.get();
  const r = await api.saveAsNew(siteId, stampVersion(site), String(site[K.name] || '').slice(0, LIMITS[K.nameMax] - 10) + '*');
  if (!r.ok || !r.body || !r.body[K.site] || !SITE_ID.test(String(r.body[K.site].id))) { notify(NOTICES.somethingWrong, { kind: 'error' }); return; } // 新しい番号の形を確かめる(安全点検 軽-3)
  leaving = true;
  if (netPanel) netPanel.switchId(r.body[K.site].id); // ネット版: 画面の番号と URL を新しい物に切りかえてから移る(N16 の決め)
  location.href = `/v4/?site=${encodeURIComponent(r.body[K.site].id)}`;
}

// ---------- 開けない時 ----------
function showFail(text) {
  $('v4-root').hidden = true;
  const box = $('v4-fail');
  box.hidden = false;
  box.textContent = '';
  const msg = el('p', 'v4-fail-text', { role: 'alert' });
  msg.textContent = text;
  const retry = el('button', 'v4-btn primary', { type: 'button' });
  retry.textContent = NAMES.retry;
  retry.addEventListener('click', () => location.reload());
  const home = el('a', 'v4-btn', { href: '/' });
  home.textContent = NAMES.mySites;
  box.append(msg, retry, home);
}

// ---------- 部品を順に読み込む(無いファイルは飛ばす。エラーの記録を出さない) ----------
async function loadParts() {
  let failed = 0;
  for (const name of PARTS) {
    if (typeof name !== 'string' || !PART_FILE.test(name)) continue;
    const url = new URL(name, import.meta.url).href;
    try {
      const head = await kuchi.partExists(url);
      if (!head.ok) continue; // まだ無い部品
      const mod = await import(url);
      if (typeof mod.mount === 'function') await mod.mount(studio);
    } catch {
      failed++;
    }
  }
  if (failed > 0) notify(NOTICES.partFailed, { kind: 'error' });
}

// ---------- はじめの画面(?site= が無い時。部品の start.js を、サイトの無い studio で呼ぶ) ----------
async function openStartScreen() {
  $('v4-root').hidden = true;
  try {
    const mod = await import(new URL('start.js', import.meta.url).href);
    if (typeof mod.mount !== 'function') throw new Error('no mount');
    await mod.mount(studio);
  } catch {
    showFail(NOTICES.openFailed);
  }
}

// ---------- ネット版のつなぎ(口の MODE が 'net' の時だけ。PC 版では何も読まない・何も変えない。N13b) ----------
let netMod = null; // net-panel.js(ネット版だけ読む)
let netGate = null; // 起動の確かめの結果 { net, startup }
let netPanel = null; // 作る画面に付けた押す所(mountNetPanel の戻り)
async function netStartCheck() {
  if (kuchi.MODE !== 'net') return true;
  try {
    netMod = await import(new URL('../net/net-panel.js', import.meta.url).href);
    netGate = await netMod.checkNet({ kuchi, doc: document, win: window });
  } catch {
    showFail(NOTICES.openFailed);
    return false;
  }
  if (netGate.startup.ok) return true;
  // 確かめが通らない時は、窓を作らず、止まる画面だけにする
  $('v4-root').hidden = true;
  netPanel = netMod.mountNetPanel({ kuchi, studio: null, doc: document, win: window, startup: netGate.startup });
  return false;
}

// AI の欄(右下の小窓。AI チャット欄 第 2 稿の直し 18)。ネット版の作る画面だけ。読めなくても工房は動く
async function mountAi() {
  try {
    const m = await import(new URL('../net/ai-chat.js', import.meta.url).href);
    m.mountAiChat({ kuchi, studio, doc: document, win: window });
  } catch { /* AI の欄が無くても、ほかは動く */ }
}

// ---------- 開く ----------
async function boot() {
  const q = new URLSearchParams(location.search);
  readOnly = q.get(K.viewOnly) === '1';
  const id = q.get('site');
  if (!id) { await openStartScreen(); return; } // ?site= が無い時は、はじめの画面(start.js。W23)
  if (!SITE_ID.test(id)) { showFail(NOTICES.openFailed); return; }
  if (!(await netStartCheck())) return;
  const r = await api.open(id);
  if (!r.ok || !r.body || !r.body[K.site]) { showFail((r.body && r.body.message) || NOTICES.openFailed); return; }
  const site = r.body[K.site];
  siteId = id;
  wireOn = readWire(id);
  H = createHistory(site);
  curPage = site[K.pages] && site[K.pages][0] ? site[K.pages][0].id : null;
  const baseTitle = document.title;
  document.title = `${site[K.name]} - ${baseTitle}`;
  buildChrome(site);
  saver = createSaver({ history: H, id, base: site[K.savedNo], api, readOnly, onState: paintSave });
  paintSave(saver.state());

  H.subscribe((e) => {
    if (e[K.kind] === 'close') return;
    const pages = H.get()[K.pages] || [];
    if (curPage && !pages.some((p) => p.id === curPage) && pages[0]) selectPage(pages[0].id);
    if (selected && !elementExists(H.get(), selected)) { selected = null; emit({ type: 'select', id: null }); }
    paintHistoryButtons();
    paintPlus();
    emit({ type: 'site', change: e[K.kind] });
  });
  paintHistoryButtons();
  paintPlus();

  const stage = $('v4-stage');
  if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(stage);
  window.addEventListener('resize', fit);
  fit();

  const mountOpts = { onText: (tid, text) => { for (const fn of [...textListeners]) { try { fn(tid, text); } catch { /* 受け手のミス */ } } } };
  mountOpts[K.emptyNote] = false; // 空のページは大きな「+」があるので、黄色い説明の帯は出さない
  canvasHandle = mountCanvas(legacy, $('v4-canvas-host'), document, window, mountOpts);
  window.v4studio = studio;

  mountOutput({ api, doc: document, id, isReadOnly: () => readOnly, closeGroup: () => studio.closeGroup(), save: () => studio.save(), onExport: (b) => emit({ type: 'export', body: b }) });
  if (!readOnly) api.opened(id);
  if (netMod) netPanel = netMod.mountNetPanel({ kuchi, studio, doc: document, win: window, startup: netGate.startup });
  if (netMod) mountAi();

  document.addEventListener('keydown', (e) => {
    const act = keyAction(e);
    if (!act || readOnly) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    e.preventDefault();
    if (act === 'undo') studio.undo(); else studio.redo();
  });
  window.addEventListener('beforeunload', (e) => { if (saver && saver.isDirty() && !readOnly && !leaving) { e.preventDefault(); e.returnValue = ''; } });

  await loadParts();
}

boot();
