// public/v4/workspace.js : 画面の外の作業スペース(設計書 第 4 版 9 章)
// 部品の口(app.js の約束)。白い画面(studio.el.screen)を「広い地」(.v4-ws-world)の中に置き、周りを作業スペースにする。
//   ・パン: 地のスクロール(ホイール・Shift+ホイール)/ スペースを押しながら引く / 真ん中のボタンで引く / 何も無い地を引く
//   ・ズーム: Ctrl(⌘)+ホイール・指 2 本のつまみ・Ctrl(⌘)と + − 0 / 右下の[小さく][大きく][合わせる][100%](app.js の studio.setZoom)。
//     縮めは見え方だけ(app.js は 'zoom' を出す)。測った大きさ(ページの px)は捨てず、白い画面・外の物・並びのページを同じ割合で置き直すだけ
//   ・ページの並び(page-stack.js があれば): 白い画面を、並びの中の今のページの位置に置く。外の物の原点は 1 枚目のページの左上
//   ・作業スペースの物は 1 つずつ小さな窓(canvas.js の mountCanvas をそのまま使う。sandbox・合言葉・管は同じ)で描き、上に受け面を重ねる
//   ・置く: 足す欄のカードを作業スペースで離す(add-panel.js が studio.workspace.dropKey を呼ぶ)/ ページの物を白い画面の外で離す
//   ・入れる: 作業スペースの物を白い画面の上で離す(自由なら離した所・並びなら入る線の所。足す欄と同じ決まり)
//   ・選んで Delete か Backspace で作業スペースから消す。どれも studio.change の 1 回=戻す 1 回
// 守る事: ① この中の JS に日本語を直接書かない(サイトの値の名前・窓の口の名前は下の K に \uXXXX で持つ。画面の字は words.mjs から)。
//   ② innerHTML・style 属性・style タグは使わない(JS からの el.style.x は可)。③ 変える時は studio.change を通す。
//   ④ 作業スペースの物は書き出し・下見に入らない(render.mjs はページだけを描く。この部品は site の鍵「作業スペース」だけを書く)。
// studio.workspace の口: dropKey(key, e) -> bool(足す欄のカードを作業スペースで離した時)・count() -> 数・zoomAt(z, cx, cy)・ids() -> [id]
//   ・selectedEl() -> {item, el}|null(見た目の欄が使う。第 4 版 10 章)・select(id, sub)(作業スペースの物と、その中の子を選ぶ)

import { mountCanvas } from '../canvas.js';
import { NAMES, NOTICES } from './words.mjs';
import { buildItem, allocIds, placeTarget, targetOf, itemHeightOf, SET_KEYS, SECTION_KEYS } from './add-panel.js';
import {
  wsList, findItem, itemId, takeOut, addNew, moveItem, removeItem, planIn, putIn, previewSite, heightOfTree, ROOT_ID,
  findWsElement, removeInItem, pickInItem, resizeItem, groupPick, groupUp,
} from './workspace-core.mjs';

const K = {
  ws: '\u4f5c\u696d\u30b9\u30da\u30fc\u30b9',
  left: '\u5de6', top: '\u4e0a', width: '\u5e45', el: '\u8981\u7d20', pages: '\u30da\u30fc\u30b8',
  measure: '\u6e2c\u308a',
  keepSel: '\u9078\u3093\u3067\u3044\u308b\u8981\u7d20',
  readSite: '\u72b6\u614b\u3092\u8aad\u3080',
  curPage: '\u4eca\u306e\u30da\u30fc\u30b8',
  pick: '\u9078\u3076',
  curWidth: '\u4eca\u306e\u5e45',
  onChange: '\u5909\u308f\u3063\u305f\u3089',
  closeIt: '\u9589\u3058\u308b',
  saveIt: '\u4fdd\u5b58\u3059\u308b',
  viewOnly: '\u898b\u308b\u3060\u3051',
  kind: '\u7a2e\u985e', w: '\u5e45', zoom: '\u7e2e\u3081',
  shape: '\u5f62', widthEv: '\u5e45',
  emptyNote: '\u7a7a\u306e\u77e5\u3089\u305b',
  assets: '\u7d75',
  body: '\u4e2d\u8eab',
  kids: '\u5b50',
  selEv: '\u9078\u3073', // 選び
  wireIt: '\u4e0b\u304c\u304d', // 下がき(ワイヤーフレームの表示か。第 4 版 10 章)
  group: '\u307e\u3068\u3081', // まとめ(第 4 版 11 章)
};
const SLOP = 4;
const HANDLES = [['nw', 0, 0], ['n', 50, 0], ['ne', 100, 0], ['e', 100, 50], ['se', 100, 100], ['s', 50, 100], ['sw', 0, 100], ['w', 0, 50]];
const PAD_MIN_X = 800, PAD_MIN_Y = 600; // 白い画面の周りの空き(画面の px。真ん中の大きさより小さくしない)
const ITEM_MARGIN = 200;                 // 物の周りにも空きを取る
const ZOOM_STEP = 1.25;
const TOP_GAP = 24;
const DEFAULT_H = 80;

const clsOf = (id) => (/^e[0-9]+$/.test(id) ? id : `e-${id}`);
const isTyping = (t) => !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);

export function mount(studio) {
  if (!studio || !studio.el || !studio.el.stage || !studio.el.screen || typeof studio.setZoom !== 'function') return;
  studio.css('workspace.css');
  const doc = document;
  const win = window;
  const stage = studio.el.stage;
  const screen = studio.el.screen;
  const ov = () => studio.overlay || null;
  const zoomNow = () => studio.width().zoom;

  // ---------- 広い地(大きさを決める板)と物の層 ----------
  const world = doc.createElement('div');
  world.className = 'v4-ws-world';
  world.dataset.ws = 'world';
  const layer = doc.createElement('div');
  layer.className = 'v4-ws-layer';
  layer.setAttribute('aria-label', NAMES.workspace);
  layer.setAttribute('role', 'group');
  // 白い画面は動かさない(DOM の中で動かすと、窓の iframe が読み込み直しになる)。広い地は大きさを決めるだけの板で、白い画面の前に置き、
  // 物の層は白い画面の後ろに置く(窓 .canvas-frame の 1 つ目は白い画面の物のまま)。どれも灰色の地(stage)の中で absolute
  stage.insertBefore(world, screen);
  stage.insertBefore(layer, screen.nextSibling);
  stage.classList.add('v4-ws-on');

  const ghost = doc.createElement('div'); // ページの物を外へ出す時の写し
  ghost.className = 'v4-ws-ghost';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.hidden = true;
  const ghostText = doc.createElement('span');
  ghostText.textContent = NOTICES.wsHint;
  ghost.append(ghostText);
  doc.body.append(ghost);

  // ---------- 右下のズームの押す所 ----------
  const bar = doc.createElement('div');
  bar.className = 'v4-ws-zoombar';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', NAMES.workspace);
  const zb = (key, fn) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'v4-ws-zb';
    b.dataset.wsZoom = key;
    b.textContent = NAMES[key];
    b.title = NAMES[key];
    b.addEventListener('click', fn);
    bar.append(b);
    return b;
  };
  const center = () => { const r = stage.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  zb('zoomOut', () => { const c = center(); zoomAt(zoomNow() / ZOOM_STEP, c.x, c.y); });
  zb('zoomIn', () => { const c = center(); zoomAt(zoomNow() * ZOOM_STEP, c.x, c.y); });
  zb('fitZoom', () => { recenter = true; studio.zoomFit(); layout(); });
  zb('zoom100', () => { const c = center(); zoomAt(1, c.x, c.y); });
  const zoomLabel = doc.getElementById('v4-zoom');
  if (zoomLabel && zoomLabel.parentNode) zoomLabel.parentNode.insertBefore(bar, zoomLabel);
  else stage.parentNode.append(bar);

  // ---------- 置き場所の計算 ----------
  let geo = null; // {ox, oy, z}
  let pending = null; // ズームの中心 {px, py, offX, offY}(ページの座標と、真ん中の中の位置)
  let recenter = true; // 次の置き直しで、白い画面を横の真ん中に
  const cards = new Map(); // id -> card

  // 作業スペースの小さな窓の幅: 今の幅がスマホ・タブレットなら、その幅より広くしない(今の幅の見た目で描く。第 4 版 10-1 の 5)
  function widthNow() { const w = typeof studio.width === 'function' ? studio.width() : null; return w && typeof w.kind === 'string' ? w : { kind: 'pc', px: 0 }; }
  function miniW(it) { const w = widthNow(); return w.kind !== 'pc' && w.px > 0 ? Math.min(it[K.width], w.px) : it[K.width]; }

  function itemBox(it, card, z) {
    const h = card && card.mh ? card.mh : DEFAULT_H;
    const w = card && card.mw ? card.mw : miniW(it);
    return { x: it[K.left] * z, y: it[K.top] * z, w: w * z, h: h * z };
  }

  // ページの並び(page-stack.js)の形: 今のページの上の位置と、並び全部の高さ(どちらもページの px。1 枚目のページの上が 0)。
  // 並びの部品が無い時は、今のページだけ(今までと同じ)
  function stackGeo(z) {
    const curH = screen.offsetHeight / (z || 1);
    const ps = studio.pageStack;
    if (ps && typeof ps.geometry === 'function') {
      try { const g = ps.geometry(curH); if (g && Number.isFinite(g.cur) && Number.isFinite(g.total)) return g; } catch { /* the stack is only a view */ }
    }
    return { cur: 0, total: curH };
  }
  function layout() {
    const z = zoomNow();
    const pw = screen.offsetWidth;
    const sw = stage.clientWidth, sh = stage.clientHeight;
    if (!pw || !sw) return;
    const sg = stackGeo(z);
    const ph = sg.total * z; // 並び全部の高さ(画面の px)
    const padX = Math.max(sw, PAD_MIN_X), padY = Math.max(sh, PAD_MIN_Y);
    let minX = -padX, minY = -padY, maxX = pw + padX, maxY = ph + padY;
    const list = wsList(studio.site.read());
    for (const it of list) {
      const b = itemBox(it, cards.get(itemId(it)), z);
      minX = Math.min(minX, b.x - ITEM_MARGIN); minY = Math.min(minY, b.y - ITEM_MARGIN);
      maxX = Math.max(maxX, b.x + b.w + ITEM_MARGIN); maxY = Math.max(maxY, b.y + b.h + ITEM_MARGIN);
    }
    const ox = Math.round(-minX), oy = Math.round(-minY);
    // 今見えている所(ページの座標)を覚えてから、広い地を直す
    let ax = null, ay = null;
    if (geo) { ax = (stage.scrollLeft + sw / 2 - geo.ox) / geo.z; ay = stage.scrollTop - geo.oy; } // 縦は px のまま(前の作りと同じく、縮みが変わっても白い画面の上の位置を動かさない)
    world.style.width = `${Math.round(maxX - minX)}px`;
    world.style.height = `${Math.round(maxY - minY)}px`;
    const sTop = oy + Math.round(sg.cur * z); // 今のページ(白い画面)の上。作業スペースの原点(oy)は 1 枚目のページの上のまま
    screen.style.left = `${ox}px`;
    screen.style.top = `${sTop}px`;
    for (const it of list) placeCard(it, ox, oy, z);
    if (studio.pageStack && typeof studio.pageStack.place === 'function') { try { studio.pageStack.place(ox, oy, z, pw); } catch { /* the stack is only a view */ } }
    if (pending) {
      stage.scrollLeft = ox + pending.px * z - pending.offX;
      stage.scrollTop = oy + pending.py * z - pending.offY;
      pending = null;
    } else if (!geo) {
      stage.scrollLeft = ox + pw / 2 - sw / 2;
      stage.scrollTop = sTop - TOP_GAP;
    } else {
      stage.scrollLeft = (recenter || (studio.zoomIsAuto() && Math.abs(z - geo.z) > 0.0005)) ? ox + pw / 2 - sw / 2 : ox + ax * z - sw / 2;
      stage.scrollTop = oy + ay;
    }
    recenter = false;
    geo = { ox, oy, z, cur: sg.cur };
  }

  function placeCard(it, ox, oy, z) {
    const card = cards.get(itemId(it));
    if (!card) return;
    const b = itemBox(it, card, z);
    Object.assign(card.el.style, { left: `${Math.round(ox + b.x)}px`, top: `${Math.round(oy + b.y)}px`, width: `${Math.max(8, Math.round(b.w))}px`, height: `${Math.max(8, Math.round(b.h))}px` });
    card.el.dataset.left = String(it[K.left]);
    card.el.dataset.top = String(it[K.top]);
  }

  // ズーム: 指の所(client)が同じページの点を指したままになるように
  function zoomAt(z, cx, cy) {
    const sr = screen.getBoundingClientRect(), st = stage.getBoundingClientRect();
    const z0 = zoomNow();
    pending = { px: (cx - sr.left) / z0, py: (cy - sr.top) / z0 + (geo ? geo.cur : 0), offX: cx - st.left, offY: cy - st.top }; // py は並びの原点(1 枚目の上)から
    const before = z0;
    studio.setZoom(z);
    if (Math.abs(zoomNow() - before) < 0.0005) pending = null; // 変わらなかった(端)
    else layout();
  }

  // ---------- 作業スペースの物(小さな窓) ----------
  function makeCard(it) {
    const id = itemId(it);
    const el = doc.createElement('div');
    el.className = 'v4-ws-item';
    el.dataset.wsId = id;
    const clip = doc.createElement('div');
    clip.className = 'v4-ws-clip';
    const host = doc.createElement('div');
    host.className = 'v4-ws-host';
    clip.append(host);
    const grab = doc.createElement('div');
    grab.className = 'v4-ws-grab';
    grab.dataset.wsGrab = id;
    grab.setAttribute('role', 'button');
    grab.setAttribute('aria-label', NAMES.workspace);
    el.append(clip, grab);
    // 大きさのつまみ 8 つ(第 4 版 11-1 の 1)。場所は % で置く(物の大きさが変わっても付いてくる)
    for (const [hn, x, y] of HANDLES) {
      const hd = doc.createElement('div');
      hd.className = 'v4-ws-h';
      hd.dataset.h = hn;
      hd.style.left = `${x}%`;
      hd.style.top = `${y}%`;
      hd.addEventListener('pointerdown', (e) => onHandleDown(id, hn, e));
      el.append(hd);
    }
    layer.append(el);
    const listeners = new Set();
    const card = { id, el, clip, host, listeners, item: it, json: '', site: null, mw: 0, mh: 0, canvas: null };
    const fake = {
      [K.keepSel]: () => (selectedWs === card.id && selSub && selSub !== card.id ? selSub : null), // 物の中の子を選んでいる時は、窓の中に選ぶ枠を出す(第 4 版 10 章)
      [K.readSite]: () => card.site,
      [K.curPage]: () => (card.site && card.site[K.pages][0] ? card.site[K.pages][0].id : null),
      [K.pick]: () => {},
      [K.curWidth]: () => ({ [K.kind]: widthNow().kind, [K.w]: miniW(card.item), [K.zoom]: zoomNow() }),
      [K.onChange]: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
      [K.closeIt]: () => {},
      [K.saveIt]: () => {},
      [K.viewOnly]: true,
      [K.wireIt]: () => !!(typeof studio.wire === 'function' && studio.wire()),
    };
    grab.addEventListener('pointerdown', (e) => onItemDown(card, e));
    grab.addEventListener('dblclick', (e) => onItemDouble(card, e)); // まとめに入る(第 4 版 11-1 の 4)
    cards.set(id, card);
    feed(card, it, studio.site.read());
    try { card.canvas = mountCanvas(fake, host, doc, win, { [K.emptyNote]: false }); } catch { card.canvas = null; }
    return card;
  }
  const assetSig = (site) => (Array.isArray(site[K.assets]) ? site[K.assets].map((a) => String(a && a.id)).join(',') : ''); // a light mark of the image list (records only; never the image bytes)
  function feed(card, it, site, sig = assetSig(site)) {
    const json = JSON.stringify(it) + '|' + sig;
    card.item = it;
    if (json === card.json) return false;
    card.json = json;
    card.site = previewSite(site, it);
    for (const fn of [...card.listeners]) { try { fn({ [K.kind]: K.shape }); } catch { /* the mini frame */ } }
    return true;
  }
  function dropCard(card) {
    try { if (card.canvas && typeof card.canvas.dispose === 'function') card.canvas.dispose(); } catch { /* gone */ }
    card.el.remove();
    cards.delete(card.id);
  }
  function measure(card) {
    const c = card.canvas;
    const m = c && typeof c[K.measure] === 'function' ? c[K.measure]() : null;
    const items = m ? (Array.isArray(m) ? m : m.items) : null;
    if (!Array.isArray(items)) return false;
    const row = items.find((r) => r[0] === clsOf(card.id));
    if (!row) return false;
    const w = Math.min(Math.max(8, Math.round(row[1] + row[3])), miniW(card.item)), h = Math.max(8, Math.round(row[2] + row[4])); // compare after clipping to the width (do not report a change every tick)
    if (w === card.mw && h === card.mh) return false;
    card.mw = w;
    card.mh = h;
    return true;
  }

  function sync() {
    const site = studio.site.read();
    const list = wsList(site);
    const ids = new Set(list.map(itemId));
    const sig = assetSig(site);
    for (const card of [...cards.values()]) if (!ids.has(card.id)) dropCard(card);
    for (const it of list) {
      const id = itemId(it);
      if (!id) continue;
      const card = cards.get(id);
      if (card) feed(card, it, site, sig); else makeCard(it);
    }
    if (selectedWs && !cards.has(selectedWs)) wsSelect(null);
    else if (selectedWs && selSub && !findWsElement(site, selectedWs, selSub)) wsSelect(selectedWs);
    layout();
  }
  const tick = win.setInterval(() => {
    let moved = false;
    for (const card of cards.values()) if (measure(card)) moved = true;
    if (moved) layout();
  }, 300);
  if (typeof tick === 'object' && tick && typeof tick.unref === 'function') tick.unref();

  // ---------- 選ぶ ----------
  let selectedWs = null;
  let selSub = null; // 選んでいる物の中の要素の id(物の根なら物と同じ id)。第 4 版 10 章: 右の欄の見た目が、この要素を直す
  const tellCards = (ev) => { for (const c of cards.values()) for (const fn of [...c.listeners]) { try { fn({ [K.kind]: ev }); } catch { /* the mini frame */ } } };
  function wsSelect(id, sub = null) {
    const before = `${selectedWs}|${selSub}`;
    selectedWs = id || null;
    selSub = selectedWs ? (sub || selectedWs) : null;
    for (const c of cards.values()) c.el.classList.toggle('is-selected', c.id === selectedWs);
    layer.dataset.selected = selectedWs || '';
    layer.dataset.selectedEl = selSub || '';
    if (before === `${selectedWs}|${selSub}`) return;
    tellCards(K.selEv);
    if (typeof studio.announce === 'function') studio.announce('wsSelect');
    // 選んだら右の欄の「見た目」を開く(ページの物を選んだ時と同じ)
    if (selectedWs && studio.right && typeof studio.right.has === 'function' && studio.right.has('look') && !studio.right.isOpen()) studio.right.open('look');
  }
  studio.on((e) => {
    if (e.type === 'select' && e.id) wsSelect(null);
    if (e.type === 'wire') tellCards(K.shape);
    if (e.type === 'site') sync();
    if (e.type === 'page') layout(); // 選んだページの所へ白い画面を動かす(並びの中の位置)
    if (e.type === 'width') { // 幅の種類が変わった: 小さな窓の中の並びも変わるので、測り直す
      for (const c of cards.values()) { c.mw = 0; c.mh = 0; for (const fn of [...c.listeners]) { try { fn({ [K.kind]: K.widthEv }); } catch { /* mini */ } } }
      layout();
    }
    if (e.type === 'zoom') { // 縮めだけ(見え方だけ): 測った大きさ(ページの px)は捨てない。小さな窓の描く大きさだけ直す
      tellCards(K.widthEv);
      layout();
    }
  });

  // ---------- 場所の言葉 ----------
  const insideRect = (r, x, y) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  function overScreen(x, y) { return insideRect(screen.getBoundingClientRect(), x, y) && insideRect(stage.getBoundingClientRect(), x, y); }
  function overWorld(x, y) {
    if (!insideRect(stage.getBoundingClientRect(), x, y)) return false;
    const hit = doc.elementFromPoint(x, y);
    return !!hit && (hit === world || hit === stage || layer.contains(hit)) && !screen.contains(hit);
  }
  // client → 作業スペースの座標(ページの px。原点は 1 枚目のページの左上。今のページが 2 枚目より下でも、外の物は動かない)
  const toPage = (x, y) => { const sr = screen.getBoundingClientRect(), z = zoomNow(); return { x: (x - sr.left) / z, y: (y - sr.top) / z + (geo ? geo.cur : 0) }; };

  function change(fn) {
    let out = null;
    const res = studio.change((d) => { out = fn(d); if (!out || out.ok === false) throw new Error('ws'); });
    return res && res.ok && res.changed ? out : null;
  }
  const fail = (reason) => studio.notify(reason === 'full' ? NOTICES.wsFull : reason === 'tooDeep' ? NOTICES.tooDeep : reason === 'tooMany' ? NOTICES.tooMany : NOTICES.cannotDropHere, { kind: 'error' });

  // ---------- 足す欄のカードを作業スペースで離した時(add-panel.js から) ----------
  function dropKey(key, e) {
    if (studio.readOnly || !e || !overWorld(e.clientX, e.clientY)) return false;
    const site = studio.site.read();
    if (wsList(site).length >= 50) { fail('full'); return true; }
    let el = null;
    try { el = buildItem(key, allocIds(site), site[K.assets] || []); } catch { el = null; }
    if (!el) return false;
    const p = toPage(e.clientX, e.clientY);
    const width = SECTION_KEYS.includes(key) ? 800 : SET_KEYS.includes(key) ? 640 : 320;
    const r = change((d) => addNew(d, el, { left: p.x, top: p.y, width }));
    if (!r) { fail('x'); return true; }
    wsSelect(r.id);
    studio.notify(NOTICES.wsPut);
    if (studio.left && typeof studio.left.afterPlace === 'function') studio.left.afterPlace();
    return true;
  }

  // テンプレートの欄の部品など、作り方を持つ欄から(kits-panel.js): fn(draft, pageId, target) が空のページの根に 1 つ足す。その木を作業スペースへ
  function dropWith(fn, e, width = 320) {
    if (studio.readOnly || !e || typeof fn !== 'function' || !overWorld(e.clientX, e.clientY)) return false;
    const site = studio.site.read();
    if (wsList(site).length >= 50) { fail('full'); return true; }
    const tmp = previewSite(site, { [K.el]: { id: ROOT_ID + '0', [K.kind]: 'box', [K.body]: {}, [K.kids]: [] } });
    if (!tmp) return false;
    tmp[K.pages][0][K.body][K.kids] = [];
    let el = null;
    try {
      const r = fn(tmp, tmp[K.pages][0].id, { parentId: ROOT_ID, index: 0 });
      el = r && r.ok ? tmp[K.pages][0][K.body][K.kids][0] : null;
    } catch { el = null; }
    if (!el) { fail('x'); return true; }
    const p = toPage(e.clientX, e.clientY);
    const r = change((d) => addNew(d, el, { left: p.x, top: p.y, width }));
    if (!r) { fail('x'); return true; }
    wsSelect(r.id);
    studio.notify(NOTICES.wsPut);
    if (studio.left && typeof studio.left.afterPlace === 'function') studio.left.afterPlace();
    return true;
  }

  // ---------- ページの物を外へ出す(白い画面の外で離す) ----------
  let out = null; // {id, cx, cy, off, size, active}
  function hookGrab() {
    const o = ov();
    if (!o || typeof o.onGrab !== 'function') return false;
    o.onGrab(({ id, part, event }) => {
      if (part !== 'body' || studio.readOnly || !event) return;
      const r = typeof o.stageRectOf === 'function' ? o.stageRectOf(id) : null;
      const p = typeof o.toStage === 'function' ? o.toStage(event.clientX, event.clientY) : null;
      if (!r || !p) return;
      out = { id, cx: event.clientX, cy: event.clientY, off: { x: p.x - r.x, y: p.y - r.y }, size: { w: r.w, h: r.h }, active: false };
    });
    return true;
  }
  function paintOutGhost(e) {
    if (!e) { ghost.hidden = true; return; }
    const z = zoomNow();
    Object.assign(ghost.style, { left: `${Math.round(e.clientX - out.off.x * z)}px`, top: `${Math.round(e.clientY - out.off.y * z)}px`, width: `${Math.round(out.size.w * z)}px`, height: `${Math.round(Math.max(24, out.size.h * z))}px` });
    ghost.hidden = false;
  }
  // 窓の受け面より先に受けるため、作った時に window の捕まえる段で受ける(動かす部品の受け手は、引き始めに足されるので、こちらが先に動く)
  win.addEventListener('pointermove', (e) => {
    if (!out) return;
    if (!out.active) { if (Math.hypot(e.clientX - out.cx, e.clientY - out.cy) < SLOP) return; out.active = true; }
    paintOutGhost(overWorld(e.clientX, e.clientY) ? e : null);
  }, true);
  win.addEventListener('pointerup', (e) => {
    if (!out) return;
    const s = out;
    out = null;
    ghost.hidden = true;
    if (!s.active || !overWorld(e.clientX, e.clientY)) return;
    win.dispatchEvent(new Event('pointercancel')); // 動かす部品(move-free・move-flow)の引きを、Esc と同じく取りやめる(元の形に戻す)
    const p = toPage(e.clientX, e.clientY);
    const page = studio.page();
    const r = change((d) => takeOut(d, page, s.id, { left: p.x - s.off.x, top: p.y - s.off.y, width: s.size.w }));
    if (!r) { fail(wsList(studio.site.read()).length >= 50 ? 'full' : 'x'); return; }
    studio.select(null);
    wsSelect(r.id);
    studio.notify(NOTICES.wsOut);
  }, true);
  win.addEventListener('pointercancel', (e) => { if (out && e.isTrusted) { out = null; ghost.hidden = true; } }, true);

  // ---------- 作業スペースの物を引く(中で動かす・ページへ入れる) ----------
  let drag = null;
  const guideApi = () => { const o = ov(); const g = o && o.guide; return g && typeof g.clear === 'function' ? g : null; };
  function paintGuide(r) {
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
    } catch { /* the line is only a hint */ }
  }
  // 白い画面の上の点 → 入る先(足す欄と同じ placeTarget)。自由なら、物の左上が写しの左上になるように左・上を直す
  function targetAt(card, e) {
    const frame = studio.el.host.querySelector('iframe');
    const c = studio.canvas;
    const m = c && typeof c[K.measure] === 'function' ? c[K.measure]() : null;
    if (!frame || !m) return { ok: false, reason: 'outside' };
    const fr = frame.getBoundingClientRect();
    const s = fr.width / (frame.offsetWidth || 1);
    const pt = { x: (e.clientX - fr.left) / s, y: (e.clientY - fr.top) / s };
    const site = studio.site.read();
    const f = findItem(site, card.id);
    if (!f) return { ok: false, reason: 'missing' };
    const mode = studio.moveMode() === 'free' ? 'free' : 'flow';
    const res = placeTarget(site, studio.page(), pt, m, { mode, height: heightOfTree(f.item[K.el]), widthKind: studio.width().kind });
    if (!res.ok || !res.free) return res;
    const cr = card.el.getBoundingClientRect();
    const tl = { x: (cr.left - fr.left) / s, y: (cr.top - fr.top) / s };
    return { ...res, left: Math.max(0, Math.round(tl.x - res.box.x)), top: Math.max(0, Math.round(tl.y - res.box.y)) };
  }
  function onItemDown(card, e) {
    if (e.button !== 0 || spaceDown) return;
    e.preventDefault();
    e.stopPropagation();
    studio.select(null);
    if (selectedWs !== card.id) wsSelect(card.id);
    drag = { card, sx: e.clientX, sy: e.clientY, active: false, res: null, ro: !!studio.readOnly };
    win.addEventListener('pointermove', onItemMove, true);
    win.addEventListener('pointerup', onItemUp, true);
    win.addEventListener('pointercancel', onItemCancel, true);
  }
  function onItemMove(e) {
    const d = drag;
    if (!d) return;
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (!d.active) { if (d.ro || Math.hypot(dx, dy) < SLOP) return; d.active = true; d.card.el.classList.add('is-dragging'); studio.dragging = true; }
    d.card.el.style.transform = `translate(${dx}px, ${dy}px)`;
    d.res = overScreen(e.clientX, e.clientY) ? targetAt(d.card, e) : null;
    d.card.el.dataset.into = d.res ? String(!!d.res.ok) : '';
    paintGuide(d.res);
  }
  function endItemDrag() {
    win.removeEventListener('pointermove', onItemMove, true);
    win.removeEventListener('pointerup', onItemUp, true);
    win.removeEventListener('pointercancel', onItemCancel, true);
    if (drag) { drag.card.el.style.transform = ''; drag.card.el.classList.remove('is-dragging'); drag.card.el.dataset.into = ''; }
    paintGuide(null);
    if (drag && drag.active) studio.dragging = false;
    drag = null;
  }
  function onItemCancel() { endItemDrag(); }
  // ---------- まとめに入る・出る(作業スペース。第 4 版 11-1 の 4) ----------
  let wsScope = null; // {item, id}
  function insideOf(root, id, scopeId) {
    let found = false;
    const walk = (el, inScope) => {
      if (!el || typeof el !== 'object' || found) return;
      if (el.id === id && inScope) { found = true; return; }
      for (const k of Array.isArray(el[K.kids]) ? el[K.kids] : []) walk(k, inScope || el.id === scopeId);
    };
    walk(root, false);
    return found;
  }
  function onItemDouble(card, e) {
    const root = card.item[K.el];
    const deep = subAt(card, e);
    const g = groupPick(root, deep, wsScope && wsScope.item === card.id ? wsScope.id : null);
    const node = findWsElement(studio.site.read(), card.id, g);
    if (!node || node[K.group] !== true || g === deep) return;
    e.preventDefault();
    wsScope = { item: card.id, id: g };
    wsSelect(card.id, groupPick(root, deep, g));
    if (typeof studio.announce === 'function') studio.announce('wsSelect');
  }
  function wsScopeOut() {
    if (!wsScope) return false;
    const card = cards.get(wsScope.item);
    const was = wsScope;
    const up = card ? groupUp(card.item[K.el], was.id) : null;
    wsScope = up ? { item: was.item, id: up } : null;
    wsSelect(was.item, was.id);
    return true;
  }
  // ---------- 大きさ(つまみを引く。第 4 版 11-1 の 1) ----------
  let rs = null;
  function onHandleDown(id, hn, e) {
    if (e.button !== 0 || studio.readOnly) return;
    const card = cards.get(id);
    if (!card) return;
    e.preventDefault();
    e.stopPropagation();
    const it = card.item;
    const w0 = card.mw || it[K.width], h0 = card.mh || DEFAULT_H;
    rs = { card, hn, sx: e.clientX, sy: e.clientY, w0, h0, l0: it[K.left], t0: it[K.top], w: w0, h: h0, left: it[K.left], top: it[K.top], setH: false, moved: false };
    card.el.classList.add('is-resizing');
    studio.dragging = true;
    win.addEventListener('pointermove', onHandleMove, true);
    win.addEventListener('pointerup', onHandleUp, true);
    win.addEventListener('pointercancel', onHandleCancel, true);
  }
  function onHandleMove(e) {
    if (!rs) return;
    const z = zoomNow() || 1;
    const dx = (e.clientX - rs.sx) / z, dy = (e.clientY - rs.sy) / z;
    const clamp = (v) => Math.min(2000, Math.max(10, Math.round(v)));
    const hn = rs.hn;
    let w = rs.w0, h = rs.h0, left = rs.l0, top = rs.t0;
    if (hn.includes('e')) w = clamp(rs.w0 + dx);
    if (hn.includes('w')) { w = clamp(rs.w0 - dx); left = rs.l0 + (rs.w0 - w); }
    if (hn.includes('s')) h = clamp(rs.h0 + dy);
    if (hn.includes('n')) { h = clamp(rs.h0 - dy); top = rs.t0 + (rs.h0 - h); }
    rs.setH = rs.setH || hn.includes('n') || hn.includes('s');
    rs.moved = rs.moved || Math.hypot(e.clientX - rs.sx, e.clientY - rs.sy) >= SLOP;
    Object.assign(rs, { w, h, left, top });
    const el = rs.card.el;
    el.style.width = `${Math.round(w * z)}px`;
    el.style.height = `${Math.round(h * z)}px`;
    el.style.transform = `translate(${Math.round((left - rs.l0) * z)}px, ${Math.round((top - rs.t0) * z)}px)`;
    studio.overlay && studio.overlay.badge && studio.overlay.badge(null);
  }
  function endHandle() {
    win.removeEventListener('pointermove', onHandleMove, true);
    win.removeEventListener('pointerup', onHandleUp, true);
    win.removeEventListener('pointercancel', onHandleCancel, true);
    if (rs) { rs.card.el.classList.remove('is-resizing'); rs.card.el.style.transform = ''; }
    studio.dragging = false;
  }
  function onHandleUp() {
    const r = rs;
    endHandle();
    rs = null;
    if (!r || !r.moved) { layout(); return; }
    const patch = { width: r.w, left: r.left, top: r.top };
    if (r.setH) patch.height = r.h;
    const ok = change((d) => (resizeItem(d, r.card.id, patch) ? { ok: true } : { ok: false }));
    if (ok) { r.card.mw = 0; r.card.mh = 0; }
    layout();
  }
  function onHandleCancel() { endHandle(); rs = null; layout(); }
  // 物の窓の中の点 → その下のいちばん小さい要素の id(測りが無い時は物の根)
  function subAt(card, e) {
    const frame = card.host.querySelector('iframe');
    const c = card.canvas;
    const m = c && typeof c[K.measure] === 'function' ? c[K.measure]() : null;
    const items = m ? (Array.isArray(m) ? m : m.items) : null;
    if (!frame || !Array.isArray(items)) return card.id;
    const fr = frame.getBoundingClientRect();
    const s = fr.width / (frame.offsetWidth || 1);
    return pickInItem(card.item, { x: (e.clientX - fr.left) / s, y: (e.clientY - fr.top) / s }, items, clsOf) || card.id;
  }
  function onItemUp(e) {
    const d = drag;
    if (!d) return;
    const cr = d.card.el.getBoundingClientRect();
    const active = d.active;
    const intoPage = active && overScreen(e.clientX, e.clientY);
    const res = intoPage ? targetAt(d.card, e) : null;
    const inWorld = active && !intoPage && overWorld(e.clientX, e.clientY);
    endItemDrag();
    if (!active) { // 押しただけ: 物の中の、押した所の要素を選ぶ。まとめの中は、まとめごと(Ctrl・⌘ を押していれば、いちばん奥の物)
      const deep = subAt(d.card, e);
      const root = d.card.item[K.el];
      if (wsScope && (wsScope.item !== d.card.id || groupPick(root, deep, wsScope.id) === deep && !insideOf(root, deep, wsScope.id))) wsScope = null;
      wsSelect(d.card.id, e.ctrlKey || e.metaKey ? deep : groupPick(root, deep, wsScope ? wsScope.id : null));
      return;
    }
    if (intoPage) {
      if (!res || !res.ok) { fail(res ? res.reason : 'x'); return; }
      const target = targetOf(res, studio.width().kind);
      if (res.free) target.free.left = res.left, target.free.top = res.top;
      const page = studio.page();
      const plan = planIn(studio.site.read(), page, d.card.id, target);
      if (!plan.ok) { fail(plan.reason); return; }
      const r = change((dr) => putIn(dr, page, d.card.id, target));
      if (!r) { fail('x'); return; }
      wsSelect(null);
      studio.select(r.id);
      studio.notify(NOTICES.wsIn);
      return;
    }
    if (inWorld) {
      const p = toPage(cr.left, cr.top);
      change((dr) => (moveItem(dr, d.card.id, p.x, p.y) ? { ok: true } : { ok: false }));
    }
  }

  // ---------- パン(地を引く)とズーム(Ctrl+ホイール) ----------
  let spaceDown = false;
  let pan = null;
  function startPan(e) {
    pan = { x: e.clientX, y: e.clientY, sl: stage.scrollLeft, st: stage.scrollTop, moved: false, id: e.pointerId };
    stage.classList.add('is-panning');
    try { stage.setPointerCapture(e.pointerId); } catch { /* still works */ }
  }
  stage.addEventListener('pointerdown', (e) => {
    if (e.button === 1 || (e.button === 0 && spaceDown)) { e.preventDefault(); e.stopPropagation(); startPan(e); }
  }, true); // 捕まえる段: 窓の受け面より先(スペース・真ん中のボタンの間は、物をつかまない)
  stage.addEventListener('pointerdown', (e) => {
    if (pan || e.button !== 0) return;
    if (e.target !== world && e.target !== layer && e.target !== stage) return; // 何も無い地だけ
    e.preventDefault();
    startPan(e);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!pan) return;
    const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
    if (!pan.moved && Math.hypot(dx, dy) >= SLOP) pan.moved = true;
    if (!pan.moved) return;
    stage.scrollLeft = pan.sl - dx;
    stage.scrollTop = pan.st - dy;
  });
  const endPan = (e) => {
    if (!pan) return;
    const p = pan;
    pan = null;
    stage.classList.remove('is-panning');
    try { stage.releasePointerCapture(p.id); } catch { /* not captured */ }
    if (!p.moved && e && e.type === 'pointerup' && !spaceDown) { wsSelect(null); studio.select(null); } // 何も無い地のクリック = 選ぶのをやめる
  };
  stage.addEventListener('pointerup', endPan);
  stage.addEventListener('pointercancel', endPan);
  stage.addEventListener('auxclick', (e) => { if (e.button === 1) e.preventDefault(); });
  // Ctrl(⌘)+ホイール・指 2 本のつまみ(ブラウザは ctrlKey つきのホイールで知らせる)は、編集画面のどこでも工房のズームにする。
  // ブラウザ自体の拡大にすると、左右の欄や字まで大きくなり、自動の縮めも変わって、ページと外の物の大きさの関係がくずれて見えるため
  win.addEventListener('wheel', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return; // ふつうのホイールは地のスクロール(パン)・欄のスクロール
    e.preventDefault();
    const f = Math.exp(-Math.max(-300, Math.min(300, e.deltaY)) * 0.002);
    const inStage = insideRect(stage.getBoundingClientRect(), e.clientX, e.clientY);
    const c = inStage ? { x: e.clientX, y: e.clientY } : center();
    zoomAt(zoomNow() * f, c.x, c.y);
  }, { passive: false, capture: true });
  // Ctrl(⌘)と + − 0 も工房のズーム(ブラウザの拡大にしない)。字を打つ欄の中は、ブラウザに任せる
  function zoomKey(e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || isTyping(e.target)) return false;
    const k = e.key;
    const c = center();
    if (k === '+' || k === '=' || k === ';' || e.code === 'NumpadAdd') zoomAt(zoomNow() * ZOOM_STEP, c.x, c.y);
    else if (k === '-' || k === '_' || e.code === 'NumpadSubtract') zoomAt(zoomNow() / ZOOM_STEP, c.x, c.y);
    else if (k === '0' || e.code === 'Numpad0') zoomAt(1, c.x, c.y);
    else return false;
    e.preventDefault();
    e.stopPropagation();
    return true;
  }

  win.addEventListener('keydown', (e) => {
    if (zoomKey(e)) return;
    if (e.key === 'Escape') { if (out) { out = null; ghost.hidden = true; } if (drag) endItemDrag(); else if (!isTyping(e.target) && !studio.selected() && wsScopeOut()) e.preventDefault(); return; }
    if (isTyping(e.target)) return;
    if (e.code === 'Space' || e.key === ' ') {
      if (!spaceDown) { spaceDown = true; stage.classList.add('is-space'); }
      if (e.target === doc.body || e.target === stage || stage.contains(e.target)) e.preventDefault();
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selectedWs && !studio.readOnly && !studio.dragging && !studio.selected()) {
      e.preventDefault();
      e.stopPropagation();
      const id = selectedWs, sub = selSub;
      if (sub && sub !== id) { // 物の中の子だけを外す。断られたら、わけを知らせる
        if (change((d) => (removeInItem(d, id, sub) ? { ok: true } : { ok: false }))) wsSelect(id);
        else studio.notify(NOTICES.wsNotRemoved, { kind: 'error' });
        return;
      }
      if (change((d) => (removeItem(d, id) ? { ok: true } : { ok: false }))) { wsSelect(null); studio.notify(NOTICES.wsRemoved); }
      else studio.notify(NOTICES.wsNotRemoved, { kind: 'error' });
    }
  }, true);
  win.addEventListener('keyup', (e) => { if (e.code === 'Space' || e.key === ' ') { spaceDown = false; stage.classList.remove('is-space'); } });
  win.addEventListener('blur', () => { spaceDown = false; stage.classList.remove('is-space'); });

  // ---------- つなぐ ----------
  if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(() => layout()); ro.observe(screen); ro.observe(stage); }
  win.addEventListener('resize', () => layout());
  if (!hookGrab()) win.setTimeout(hookGrab, 0);
  studio.workspace = {
    dropKey,
    dropWith,
    count: () => wsList(studio.site.read()).length,
    ids: () => wsList(studio.site.read()).map(itemId),
    selected: () => selectedWs,
    // 右の欄が直す物: {item: 物の id, el: 物の中の要素の id}(第 4 版 10 章)。選んでいなければ null
    selectedEl: () => (selectedWs ? { item: selectedWs, el: selSub || selectedWs } : null),
    select: (id, sub) => wsSelect(id, sub),
    zoomAt,
    // 白い画面の上が見える縦の位置(前の「scrollTop = 0」にあたる)。広い地では 0 が画面の上ではない
    homeTop: () => (geo ? Math.max(0, geo.oy + Math.round(geo.cur * geo.z) - TOP_GAP) : 0),
    // 白い画面の下が見える縦の位置(前の「scrollTop = scrollHeight」にあたる)
    homeBottom: () => (geo ? Math.max(0, geo.oy + Math.round(geo.cur * geo.z) + screen.offsetHeight + TOP_GAP - stage.clientHeight) : stage.scrollHeight),
    root: ROOT_ID,
    layout,
  };
  sync();
}
