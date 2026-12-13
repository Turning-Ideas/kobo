// public/v4/menu.js : 右クリックの品書き(設計書 第 4 版 2-5。単位 W14)
// 素の ES module。つなぎ方は app.js の頭のコメント(`export function mount(studio)`)。CSS は menu.css。
// 守る事: ① この中の JS に日本語を直接書かない(サイトの値の名前は下の K に \uXXXX)。画面の字は words.mjs から。
//   ② innerHTML・style 属性・style タグは使わない(位置の数だけ el.style.left/top に入れる)。字は textContent。
//
// 12 行: 複製・コピー・切り取り・貼りつけ・消す・まとめる・まとめを解く・部品として保存・自由に置く/並びに戻す・手前へ|奥へ・上へ|下へ・親を選ぶ
//   (「手前へ|奥へ」「上へ|下へ」は 1 行に 2 つ。14 の押す所)。押すと keys.js の命令(commands)を呼ぶ=命令は 1 か所。
// 開く: studio.overlay.onContext(押した点の物を選んでから)。閉じる: Esc・外を押す・スクロール・幅の変更・ページの変更。
// 上下の矢印で行・左右で同じ行の中・Enter か Space で押す。使えない行は disabled(うすく・押せない)。
//
// 出す物(画面なしで試せる)
//   MENU_ROWS                          11 行(行ごとの押す所の表)
//   menuState(studio) -> {rows:[[{cmd, name, icon, keys, enabled}]], kind}|null   選んでいる物を見た、今の品書き
//   placeMenu(x, y, w, h, vw, vh, margin=8) -> {left, top, h, w}   画面の外にはみ出さない置き場所(右・下に入らない時は、点の左・上へ)

import { NAMES, KEYS, NOTICES } from './words.mjs';
import { icon } from './icons.mjs';
import { commands, hasClip } from './keys.js';
import { pageRoot, locate } from './tree.js';
import { effectivePosition } from './props-place.js';

const K = {
  kids: '\u5b50',        // 子
  kind: '\u7a2e\u985e',  // 種類
};

// 行の表。cmd = keys.js の commands の名前。place は、今の物が自由かどうかで 2 つのどちらかになる
export const MENU_ROWS = Object.freeze([
  Object.freeze([{ cmd: 'duplicate', name: 'duplicate', icon: 'duplicate', keys: 'duplicate' }]),
  Object.freeze([{ cmd: 'copy', name: 'copy', icon: 'copy', keys: 'copy' }]),
  Object.freeze([{ cmd: 'cut', name: 'cut', icon: 'cut', keys: 'cut' }]),
  Object.freeze([{ cmd: 'paste', name: 'paste', icon: 'paste', keys: 'paste' }]),
  Object.freeze([{ cmd: 'remove', name: 'remove', icon: 'remove', keys: 'remove' }]),
  Object.freeze([{ cmd: 'group', name: 'group', icon: 'group', keys: 'group' }]),
  Object.freeze([{ cmd: 'ungroup', name: 'ungroup', icon: 'ungroup', keys: 'ungroup' }]),
  Object.freeze([{ cmd: 'saveComp', name: 'compSave', icon: 'box', keys: null }]),
  Object.freeze([{ cmd: 'place' }]),
  Object.freeze([
    { cmd: 'front', name: 'front', icon: 'front', keys: 'front' },
    { cmd: 'back', name: 'back', icon: 'back', keys: 'back' },
  ]),
  Object.freeze([
    { cmd: 'moveUp', name: 'up', icon: 'up', keys: 'up' },
    { cmd: 'moveDown', name: 'down', icon: 'down', keys: 'down' },
  ]),
  Object.freeze([{ cmd: 'selectParent', name: 'selectParent', icon: 'selectParent', keys: 'selectParent' }]),
]);

const kidsOf = (el) => (el && Array.isArray(el[K.kids]) ? el[K.kids] : []);

// 選んでいる物を見て、行ごとの押せる・押せないを出す(画面なし)
export function menuState(studio) {
  const id = studio.selected();
  const root = pageRoot(studio.site.read(), studio.page());
  const loc = id && root ? locate(root, id) : null;
  if (!loc) return null;
  const isRoot = !loc.parent;
  const ro = !!studio.readOnly;
  const kind = studio.width().kind;
  const sibs = kidsOf(loc.parent);
  const can = {
    duplicate: !isRoot && !ro,
    copy: !isRoot,
    cut: !isRoot && !ro,
    paste: hasClip() && !ro,
    remove: !isRoot && !ro,
    group: !isRoot && !ro,
    ungroup: !isRoot && !ro && loc.el[K.kind] === 'box' && kidsOf(loc.el).length > 0,
    saveComp: !isRoot && !ro,
    toFree: !isRoot && !ro,
    toFlow: !isRoot && !ro,
    front: !isRoot && !ro,
    back: !isRoot && !ro,
    moveUp: !isRoot && !ro && loc.index > 0,
    moveDown: !isRoot && !ro && loc.index < sibs.length - 1,
    selectParent: !isRoot,
  };
  const free = !isRoot && effectivePosition(loc.el, kind) === 'free';
  const rows = MENU_ROWS.map((row) => row.map((c) => {
    if (c.cmd === 'place') {
      const cmd = free ? 'toFlow' : 'toFree';
      return { cmd, name: free ? 'backToFlow' : 'freeHere', icon: free ? 'flow' : 'free', keys: null, enabled: can[cmd] };
    }
    return { cmd: c.cmd, name: c.name, icon: c.icon, keys: c.keys, enabled: can[c.cmd] };
  }));
  return { rows, kind: loc.el[K.kind], root: isRoot };
}

// 画面の外にはみ出さない場所。点(x,y)から右下へ開き、入らない時は左・上へ開く。それでも入らない時は端に寄せる
export function placeMenu(x, y, w, h, vw, vh, margin = 8) {
  const hh = Math.min(h, Math.max(0, vh - margin * 2));
  const ww = Math.min(w, Math.max(0, vw - margin * 2));
  let left = x;
  if (left + ww + margin > vw) left = x - ww;
  left = Math.max(margin, Math.min(left, vw - ww - margin));
  let top = y;
  if (top + hh + margin > vh) top = y - hh;
  top = Math.max(margin, Math.min(top, vh - hh - margin));
  return { left, top, h: hh, w: ww };
}

function h(doc, tag, cls, attrs = {}) {
  const e = doc.createElement(tag);
  if (cls) e.className = cls;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

export function mount(studio, doc = globalThis.document) {
  const ov = studio.overlay;
  if (!ov || typeof ov.onContext !== 'function' || !doc) return () => {};
  if (typeof studio.css === 'function') studio.css('menu.css');
  const win = doc.defaultView || globalThis;
  let menu = null;
  let opener = null;
  let grid = []; // 行ごとの button
  const offs = [];

  function close() {
    if (!menu) return;
    menu.remove();
    menu = null;
    for (const f of offs.splice(0)) f();
    if (opener && opener.isConnected && typeof opener.focus === 'function') { try { opener.focus(); } catch { /* \u7121\u3051\u308c\u3070\u623b\u3055\u306a\u3044 */ } }
    opener = null;
  }

  function focusAt(r, c) {
    const b = grid[r] && grid[r][Math.min(c, grid[r].length - 1)];
    if (b) b.focus();
  }
  function move(dir) {
    const cur = doc.activeElement;
    let r = -1;
    let c = 0;
    grid.forEach((row, i) => { const j = row.indexOf(cur); if (j >= 0) { r = i; c = j; } });
    const n = grid.length;
    for (let step = 1; step <= n; step++) {
      const i = r < 0 ? (dir > 0 ? step - 1 : n - step) : ((r + dir * step) % n + n) % n;
      if (grid[i] && grid[i].length) { focusAt(i, c); return; }
    }
  }
  function sideways(dir) {
    const cur = doc.activeElement;
    for (const row of grid) {
      const j = row.indexOf(cur);
      if (j >= 0) { const k = j + dir; if (row[k]) row[k].focus(); return; }
    }
  }

  function open({ event }) {
    close();
    const st = menuState(studio);
    if (!st || !event) return;
    opener = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : null;
    menu = h(doc, 'div', 'v4-ctx', { role: 'menu' });
    grid = [];
    for (const row of st.rows) {
      const rowEl = h(doc, 'div', 'v4-ctx-row', { role: 'none' });
      const cells = [];
      for (const cell of row) {
        const b = h(doc, 'button', 'v4-ctx-item', { type: 'button', role: 'menuitem' });
        if (!cell.enabled) b.disabled = true;
        b.append(icon(cell.icon, doc));
        const label = h(doc, 'span', 'v4-ctx-name');
        label.textContent = NAMES[cell.name] || NOTICES[cell.name];
        b.append(label);
        const k = cell.keys && KEYS[cell.keys] ? KEYS[cell.keys] : '';
        if (k) {
          const ks = h(doc, 'span', 'v4-ctx-key');
          ks.textContent = k;
          b.append(ks);
        }
        b.addEventListener('click', () => {
          const name = cell.cmd;
          close();
          commands[name](studio);
        });
        rowEl.append(b);
        if (cell.enabled) cells.push(b);
      }
      menu.append(rowEl);
      grid.push(cells);
    }
    doc.body.append(menu);
    // 測ってから置く(はみ出さない)
    const vw = doc.documentElement.clientWidth || win.innerWidth;
    const vh = doc.documentElement.clientHeight || win.innerHeight;
    const w = menu.offsetWidth;
    const hh = menu.offsetHeight; // 枠の分も入れた高さ(scrollHeight だと足りず、縦の棒が出た)
    const p = placeMenu(event.clientX, event.clientY, w, hh, vw, vh);
    menu.style.left = `${p.left}px`;
    menu.style.top = `${p.top}px`;
    menu.style.maxHeight = `${p.h}px`;

    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); e.stopImmediatePropagation(); move(1); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); e.stopImmediatePropagation(); move(-1); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); e.stopImmediatePropagation(); sideways(1); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopImmediatePropagation(); sideways(-1); return; }
      if (e.key === 'Tab') { e.preventDefault(); close(); return; }
      if (e.key === 'Enter' || e.key === ' ') return; // 押す所の本来の動き(click)に任せる
      e.stopImmediatePropagation(); // 品書きが開いている間は、ほかのキーの近道を止める
    };
    const onDown = (e) => { if (menu && !menu.contains(e.target)) close(); };
    const onScroll = (e) => { if (!menu || !menu.contains(e.target)) close(); };
    const onBlur = () => close();
    doc.addEventListener('keydown', onKey, true);
    doc.addEventListener('pointerdown', onDown, true);
    win.addEventListener('scroll', onScroll, true);
    win.addEventListener('wheel', onBlur, { capture: true, passive: true });
    win.addEventListener('resize', onBlur);
    win.addEventListener('blur', onBlur);
    offs.push(
      () => doc.removeEventListener('keydown', onKey, true),
      () => doc.removeEventListener('pointerdown', onDown, true),
      () => win.removeEventListener('scroll', onScroll, true),
      () => win.removeEventListener('wheel', onBlur, { capture: true }),
      () => win.removeEventListener('resize', onBlur),
      () => win.removeEventListener('blur', onBlur),
      studio.on((e) => { if (e.type === 'page' || e.type === 'width' || e.type === 'zoom') close(); }),
    );
    for (let i = 0; i < grid.length; i++) if (grid[i].length) { grid[i][0].focus(); break; }
  }

  const offCtx = ov.onContext(open);
  return () => { offCtx(); close(); };
}
