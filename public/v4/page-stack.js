// public/v4/page-stack.js : 編集画面で、サイトのページを縦に並べる(設計書_ズームとページの並び.md の 3)
// 部品の約束(app.js の頭): export function mount(studio)。workspace.js の後に読む(parts.mjs の順)。
//   ・今のページは白い画面(studio.el.screen。窓 1 つ・編集できる)。ほかのページは、同じ幅・同じ縮めの「見るだけの小さな窓」で上下に並べる。
//   ・小さな窓を押すと、そのページを選ぶ(studio.selectPage)=白い画面がその場所に来て、編集できる。
//   ・どのページにも、上に名前の札。札をダブルクリックすると、左の欄で名前を変える(pages.js の studio.pages.rename)。
//   ・今のページのすぐ下に「ページを足す」(pages.js の studio.pages.add = 今のページのすぐ次に入れて選ぶ)。
//   ・置き場所は workspace.js の layout が決める: geometry(今のページの高さ) で並びの形を返し、place(ox, oy, z, 幅) で置く。
//     位置と高さはページの px(1 枚目のページの上が 0)。画面には縮めを掛けて置く(縮めは見え方だけ)。
//   ・並びの見た目は保存しない(サイトの値はページの順だけ。書き出しにも出ない)。
// 守る事: ① この中の JS に日本語を直接書かない(サイトの値の名前・窓の口の名前は下の K に \uXXXX で持つ。画面の字は words.mjs から)。
//   ② innerHTML・style 属性・style タグは使わない(JS からの el.style.x は可。ページの名前は textContent だけ)。③ サイトの値は変えない(変えるのは pages.js)。
//   ④ 小さな窓の DOM は白い画面の後ろに置く(窓 .canvas-frame の 1 つ目は白い画面の物のまま)。

import { mountCanvas } from '../canvas.js';
import { NAMES } from './words.mjs';
import { icon } from './icons.mjs';

const K = {
  pages: '\u30da\u30fc\u30b8',        // ページ
  name: '\u540d\u524d',               // 名前
  ws: '\u4f5c\u696d\u30b9\u30da\u30fc\u30b9', // 作業スペース
  assets: '\u7d75',                   // 絵
  keepSel: '\u9078\u3093\u3067\u3044\u308b\u8981\u7d20', // 選んでいる要素
  readSite: '\u72b6\u614b\u3092\u8aad\u3080', // 状態を読む
  curPage: '\u4eca\u306e\u30da\u30fc\u30b8', // 今のページ
  pick: '\u9078\u3076',               // 選ぶ
  curWidth: '\u4eca\u306e\u5e45',     // 今の幅
  onChange: '\u5909\u308f\u3063\u305f\u3089', // 変わったら
  closeIt: '\u9589\u3058\u308b',      // 閉じる
  saveIt: '\u4fdd\u5b58\u3059\u308b', // 保存する
  viewOnly: '\u898b\u308b\u3060\u3051', // 見るだけ
  wireIt: '\u4e0b\u304c\u304d',       // 下がき
  kind: '\u7a2e\u985e',               // 種類
  w: '\u5e45',                        // 幅
  zoom: '\u7e2e\u3081',               // 縮め
  shape: '\u5f62',                    // 形
  widthEv: '\u5e45',                  // 幅
  height: '\u9ad8\u3055',             // 高さ(窓の口)
  rects: '\u6e2c\u308a',              // 測り(窓の口。まだ一度も描いていない間は null)
  emptyNote: String.fromCodePoint(0x7a7a, 0x306e, 0x77e5, 0x3089, 0x305b), // 空の知らせ
};

export const GAP = 72;         // ページとページの間(ページの px。縮めを掛けて出す)
export const ADD_SPACE = 8;    // 「ページを足す」と今のページの下の端の間(画面の px)
export const MIN_H = 240;      // 小さな窓のいちばん低い高さ(ページの px。canvas.js の MIN_FRAME_H と同じ)

// 並びの形(画面なしで試せる)。pages = [{id}] / cur = 今のページの id / curH = 今のページの高さ / hOf(id) = ほかのページの高さ
// 戻り { cur: 今のページの上, total: 並び全部の高さ, tops: Map(id -> 上), heights: Map(id -> 高さ) }(どれもページの px)
export function stackGeometry(pages, cur, curH, hOf, gap = GAP) {
  const tops = new Map(), heights = new Map();
  let y = 0, curY = 0, any = false;
  for (const p of pages) {
    if (!p || typeof p.id !== 'string') continue;
    const h = p.id === cur ? Math.max(1, curH) : Math.max(MIN_H, Number(hOf(p.id)) || MIN_H);
    tops.set(p.id, y);
    heights.set(p.id, h);
    if (p.id === cur) curY = y;
    y += h + gap;
    any = true;
  }
  return { cur: curY, total: any ? y - gap : Math.max(1, curH), tops, heights };
}

function el(tag, cls, attrs) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (attrs) for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

export function mount(studio) {
  if (!studio || !studio.el || !studio.el.stage || !studio.el.screen || !studio.workspace) return; // 作業スペースの広い地の上でだけ並べる
  studio.css('page-stack.css');
  const stage = studio.el.stage;
  const doc = document, win = window;
  const zoomNow = () => studio.width().zoom || 1;

  const layer = el('div', 'v4-ps-layer');
  layer.dataset.ps = 'layer';
  stage.append(layer); // 白い画面と作業スペースの層の後ろ(窓の 1 つ目は白い画面の物のまま)

  const add = el('button', 'v4-btn v4-ps-add', { type: 'button', title: NAMES.addPage, 'aria-label': NAMES.addPage });
  add.dataset.psAdd = '1';
  const addText = el('span', 'v4-ps-add-text');
  addText.textContent = NAMES.addPage;
  add.append(icon('add'), addText);
  add.addEventListener('click', () => { if (studio.pages && typeof studio.pages.add === 'function') studio.pages.add(); });
  layer.append(add);

  const views = new Map(); // ページ id -> {id, box, label, labelText, host, canvas, listeners, site, sig, h}
  let last = null;         // 直前の geometry

  const pagesOf = (s) => (s && Array.isArray(s[K.pages]) ? s[K.pages] : []);
  const siteSig = (s) => { const o = { ...s }; delete o[K.pages]; delete o[K.ws]; return JSON.stringify(o); };

  function tell(v, kind) { for (const fn of [...v.listeners]) { try { fn({ [K.kind]: kind }); } catch { /* the mini frame */ } } }
  function tellAll(kind) { for (const v of views.values()) tell(v, kind); }

  // ページ 1 枚ぶんの札(いつも)と、小さな窓(今のページ以外の時だけ。今のページは白い画面が出すので、窓を作らない=余分な iframe を持たない)
  function makeView(page) {
    const id = page.id;
    const label = el('div', 'v4-ps-label');
    label.dataset.psLabel = id;
    const labelText = el('span', 'v4-ps-label-text');
    label.append(labelText);
    label.addEventListener('click', () => studio.selectPage(id));
    label.addEventListener('dblclick', () => { if (!studio.readOnly && studio.pages && typeof studio.pages.rename === 'function') studio.pages.rename(id); });
    layer.append(label);
    const v = { id, label, labelText, box: null, hit: null, host: null, canvas: null, listeners: new Set(), site: null, sig: '', h: 0, name: '' };
    views.set(id, v);
    return v;
  }
  function ensurePreview(v) {
    if (v.box) return false;
    const id = v.id;
    const box = el('div', 'v4-ps-page');
    box.dataset.psPage = id;
    const clip = el('div', 'v4-ps-clip');
    const host = el('div', 'v4-ps-host');
    clip.append(host);
    const hit = el('button', 'v4-ps-hit', { type: 'button', title: NAMES.editPage, 'aria-label': `${v.name} ${NAMES.editPage}` });
    hit.dataset.psHit = id;
    hit.addEventListener('click', () => studio.selectPage(id));
    box.append(clip, hit);
    layer.append(box);
    Object.assign(v, { box, hit, host });
    v.listeners = new Set();
    const fake = {
      [K.keepSel]: () => null,
      [K.readSite]: () => v.site,
      [K.curPage]: () => id,
      [K.pick]: () => {},
      [K.curWidth]: () => { const w = studio.width(); return { [K.kind]: w.kind, [K.w]: w.px, [K.zoom]: zoomNow() }; },
      [K.onChange]: (fn) => { v.listeners.add(fn); return () => v.listeners.delete(fn); },
      [K.closeIt]: () => {},
      [K.saveIt]: () => {},
      [K.viewOnly]: true,
      [K.wireIt]: () => !!(typeof studio.wire === 'function' && studio.wire()),
    };
    try { v.canvas = mountCanvas(fake, host, doc, win, { [K.emptyNote]: false }); } catch { v.canvas = null; }
    return true;
  }
  function dropPreview(v) {
    try { if (v.canvas && typeof v.canvas.dispose === 'function') v.canvas.dispose(); } catch { /* gone */ }
    if (v.box) v.box.remove();
    Object.assign(v, { box: null, hit: null, host: null, canvas: null });
    v.listeners = new Set();
  }
  function dropView(v) {
    dropPreview(v);
    v.label.remove();
    views.delete(v.id);
  }

  // サイトの形に合わせる: 足りない札と窓を作り、消えたページの札と窓を外し、変わったページだけ描き直す
  function sync() {
    const site = studio.site.read();
    if (!site) return;
    const pages = pagesOf(site);
    const ids = new Set(pages.map((p) => p.id));
    for (const v of [...views.values()]) if (!ids.has(v.id)) dropView(v);
    const common = siteSig(site);
    const cur = studio.page();
    for (const p of pages) {
      const v = views.get(p.id) || makeView(p);
      v.name = String(p[K.name] || '');
      v.labelText.textContent = v.name;
      v.label.title = v.name;
      v.label.classList.toggle('is-current', p.id === cur);
      const sig = common + '|' + JSON.stringify(p);
      const changed = sig !== v.sig;
      if (changed) { v.sig = sig; v.site = site; }
      if (p.id === cur) { dropPreview(v); continue; }
      if (ensurePreview(v)) continue; // 作ったばかりの窓は、今の形で描く
      v.hit.setAttribute('aria-label', `${v.name} ${NAMES.editPage}`);
      if (changed) tell(v, K.shape);
    }
    add.hidden = !!studio.readOnly;
    relayout();
  }

  // ほかのページの高さ: 白い画面と同じく、いちばん低い高さ(studio.minPageHeight)より低くしない。
  // そろえないと、ページを選びかえた時に、白い画面と小さな窓の高さの違いだけ、下のページがずれる
  const minH = () => Math.max(MIN_H, typeof studio.minPageHeight === 'function' ? Number(studio.minPageHeight()) || 0 : 0);
  function heightOf(id) { const v = views.get(id); return Math.max(minH(), v && v.h ? v.h : 0); }
  function measureAll() {
    let moved = false;
    for (const v of views.values()) {
      const c = v.canvas;
      // 窓がまだ一度も描いていない間の高さ・まだ大きさを知らせてこない間の高さ(初めの値=いちばん低い高さ MIN_H)は使わない。
      // 使うと、覚えておいた高さが消えて下のページが跳ぶ(ミスの記録 B-61)。MIN_H 以下は、どのみち heightOf で minH に上げる
      const drawn = c && typeof c[K.rects] === 'function' && c[K.rects]() !== null;
      const h = drawn && typeof c[K.height] === 'function' ? Number(c[K.height]()) || 0 : 0;
      if (h > MIN_H && Math.abs(h - v.h) >= 1) { v.h = h; moved = true; }
    }
    if (moved) relayout();
  }
  function relayout() { if (studio.workspace && typeof studio.workspace.layout === 'function') studio.workspace.layout(); }

  studio.pageStack = {
    geometry(curH) {
      const site = studio.site.read();
      // 今のページの高さを、並べるたびに覚えておく。選びかえた直後(まだ窓が描いていない間)は、この高さで並べる(B-61)
      const cv = views.get(studio.page());
      if (cv && curH > 0) cv.h = curH;
      last = stackGeometry(pagesOf(site), studio.page(), curH, heightOf);
      return last;
    },
    place(ox, oy, z, pw) {
      const g = last;
      if (!g) return;
      const cur = studio.page();
      for (const v of views.values()) {
        const top = g.tops.get(v.id);
        if (top === undefined) continue;
        const y = oy + Math.round(top * z);
        Object.assign(v.label.style, { left: `${ox}px`, top: `${y}px`, maxWidth: `${Math.max(40, pw)}px` });
        if (v.id !== cur && v.box) Object.assign(v.box.style, { left: `${ox}px`, top: `${y}px`, width: `${pw}px`, height: `${Math.max(8, Math.round(g.heights.get(v.id) * z))}px` });
      }
      const curTop = g.tops.get(cur);
      if (curTop === undefined) { add.hidden = true; return; }
      add.hidden = !!studio.readOnly;
      const below = oy + Math.round((curTop + g.heights.get(cur)) * z); // 今のページの下の端
      Object.assign(add.style, { left: `${Math.round(ox + pw / 2)}px`, top: `${below + ADD_SPACE}px` }); // 今のページの下の端のすぐ下(白い画面に重ねない)
    },
    // 試験・ほかの部品が読む口
    tops: () => (last ? Object.fromEntries(last.tops) : {}),
    heights: () => (last ? Object.fromEntries(last.heights) : {}),
    ids: () => [...views.keys()],
  };

  studio.on((e) => {
    if (e.type === 'site' || e.type === 'page') sync();
    else if (e.type === 'zoom' || e.type === 'width') tellAll(K.widthEv);
    else if (e.type === 'wire') tellAll(K.shape);
  });
  const tick = win.setInterval(measureAll, 300);
  if (typeof tick === 'object' && tick && typeof tick.unref === 'function') tick.unref();
  sync();
}
