// 窓の中で動く JS(設計書 4-6 の 3・4・5・6・7・8。単位 10)。
// サーバーが canvas.html の差しこみの印に、札つきの script として中へ入れる(単独では読ませない)。
// この窓は sandbox="allow-scripts" の中=出どころ null。親(道具の画面)から手紙で受けて描き、押した物を手紙で返すだけ。
// 守る事: script を作らない・札の合言葉を読まない・字から作り直す入れ方を使わない・親でない相手と親の出どころでない手紙は捨てる・
//         返す先は親の出どころ(星印にしない)・窓から絵や保存の口を読みに行かない(絵は親が手紙で渡す)。
// 第 4 版(設計書 2-7): 描いたあと全部の物の場所と大きさを測って rects で親へ送る・親の edit で 1 つの物だけ書きかえ可能にして text で返す・
//         編集の窓では CSS の動きを止める(「試しに動かす」の間だけ解く)。部品の JS は、この窓には入らない。
// 第 4 版・ネット版 N6(設計書 4-5): 親との手紙は、この窓が作る専用の管(MessageChannel)だけ。管の片方を合言葉つきの ready に付けて親へ送り、あとは管の中だけで受け・送る。
// 注意: このファイルに、script の閉じ印と、コメントの開き印の字を書かない(サーバーが見て、あれば返さない)。
(function () {
  'use strict';
  var PARENT = "__PARENT_ORIGIN__";
  var P = window.parent;
  if (P === window) return; // 単独で開かれた時は何もしない

  var XHTML = 'http://www.w3.org/1999/xhtml';
  var SVGNS = 'http://www.w3.org/2000/svg';
  var MAX_HTML = 3000000;
  var MAX_CSS = 2000000;
  var MAX_BLOB = 10 * 1024 * 1024 + 4096;
  var MAX_ASSETS = 500;
  // 字の形(設計書 第 4 版 書き戻し 2 の 10-3・単位 Z4): 親が渡した中身(ArrayBuffer)から字を作る。窓からは読みに行かない(道も使わない)。札は変えない
  var MAX_FONT = 2 * 1024 * 1024;
  var MAX_FONTS = 1200;
  var FONT_KEY = /^[a-z0-9-]{1,40}\/[a-z0-9-]{1,40}\.woff2$/;
  var FONT_NAME = /^[A-Za-z0-9 ]{1,40}$/;
  var FONT_WEIGHT = /^(400|700|400 700)$/;
  var FONT_RANGE = /^[Uu+0-9A-Fa-f?, -]{1,20000}$/;
  var fontKeys = {};
  var fontCount = 0;
  // 窓に出してよい要素と属性の表(名前で 1 つずつ。まとめて通す正規表現にしない)。足した物の理由は ミスの記録.md の V4-W5 と設計書 2-7。
  // HTML: 中身を持つだけの要素(メニュー・ページの案内・問い)を足した。script・iframe・form・input・object・embed・meta・link・base・style・canvas は、今までどおり通さない
  var TAGS = { div: 1, p: 1, h1: 1, h2: 1, h3: 1, a: 1, button: 1, img: 1, br: 1, span: 1, nav: 1, ul: 1, li: 1, details: 1, summary: 1 };
  // SVG(天気の絵)は、形だけ 5 つ。script・foreignObject・use・image・a・animate・set・style・text は通さない
  var SVG_TAGS = { svg: 1, g: 1, line: 1, circle: 1, rect: 1 };
  var ATTRS = { 'class': 1, id: 1, alt: 1, rel: 1, type: 1, 'data-asset': 1, 'data-in': 1, 'data-scroll': 1, 'data-power': 1,
    'aria-current': 1, 'aria-label': 1, 'aria-hidden': 1, role: 1, 'data-count': 1, 'data-ms': 1, 'data-type': 1 };
  var SVG_ATTRS = { 'class': 1, viewBox: 1, role: 1, focusable: 1, 'aria-label': 1, 'aria-hidden': 1, fill: 1, stroke: 1, 'stroke-width': 1, 'stroke-linecap': 1,
    cx: 1, cy: 1, r: 1, x: 1, y: 1, x1: 1, y1: 1, x2: 1, y2: 1, width: 1, height: 1, transform: 1 };
  // 値の形(名前が表にあっても、値の形が合わなければ外す。href・style・on…・url( は表に無いので、ここへ来る前に外れる)
  var NUM = /^-?[0-9]{1,4}(\.[0-9]{1,3})?$/;
  var VAL_RE = {
    'aria-current': /^(page|true)$/,
    'aria-label': /^[^\u0000-\u001f<>"'`\\]{1,80}$/,
    'aria-hidden': /^true$/,
    role: /^(status|img|group)$/,
    'data-count': /^[0-9]{1,9}$/,
    'data-ms': /^[0-9]{1,6}$/,
    'data-type': /^[0-9]{1,6}$/,
    viewBox: /^-?[0-9]{1,4}(\.[0-9]{1,3})?( -?[0-9]{1,4}(\.[0-9]{1,3})?){3}$/,
    focusable: /^false$/,
    fill: /^(#[0-9A-Fa-f]{6}|currentColor|none)$/,
    stroke: /^(#[0-9A-Fa-f]{6}|currentColor|none)$/,
    'stroke-width': NUM,
    'stroke-linecap': /^(round|butt|square)$/,
    cx: NUM, cy: NUM, r: NUM, x: NUM, y: NUM, x1: NUM, y1: NUM, x2: NUM, y2: NUM, width: NUM, height: NUM,
    transform: /^rotate\(-?[0-9]{1,3}(\.[0-9]{1,3})? [0-9]{1,3}(\.[0-9]{1,3})? [0-9]{1,3}(\.[0-9]{1,3})?\)$/
  };
  var CLS_RE = /^e(\d{1,12}|-[A-Za-z0-9]{1,12})$/;
  var TOKEN_RE = /^[0-9a-f]{32}$/;
  var MAX_RECTS = 310;
  var MAX_TEXT = 2000;
  var ID_RE = /^[A-Za-z0-9]{1,12}$/;
  var KEY_RE = /^[A-Za-z0-9._-]{1,80}$/;
  var IMG_TYPE = /^image\/(png|jpeg|webp|gif)$/;
  // 4-7 の 4 種類だけ(箱・ページ・https・mailto)
  var HREF_OK = [
    /^#[A-Za-z0-9_-]{1,40}$/,
    /^[a-z0-9-]{1,40}\.html(#[A-Za-z0-9_-]{1,40})?$/,
    /^https:\/\/[^\s\u0000-\u001f]{1,2000}$/,
    /^mailto:[^\s\u0000-\u001f]{1,2000}$/
  ];
  var EDIT_CSS = [
    'html{overflow:hidden}',
    'body{position:relative}',
    '#root{cursor:pointer}',
    ':where(a[data-href]){color:LinkText;text-decoration:underline;cursor:pointer}', // href は窓の中に置かない(ブラウザの先回りの接続を作らない)ので、リンクの見た目はここで足す
    // 編集の窓では動かさない(設計書 2-7 の 1)。「試しに動かす」の間だけ、html の data-still を外す
    'html[data-still] *,html[data-still] *::before,html[data-still] *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}',
    '.editing{white-space:pre-wrap;outline:2px solid #1d4ed8;outline-offset:2px;cursor:text}',
    '#edit-layer{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147483000}',
    '.sel{position:absolute;box-sizing:border-box;border:3px solid #1d4ed8;outline:2px solid #ffffff;pointer-events:none}',
    '.sel[hidden]{display:none}',
    // 「試しに動かす」だけで使う(motion.js の書き出しと同じ見え方。ふだんの窓では、この印は付かないので動かない)
    '@media (prefers-reduced-motion:no-preference){',
    'html .t-prep[data-in]{opacity:0;transition:none}',
    'html .t-prep[data-in=up]{transform:translateY(24px)}',
    'html .t-prep[data-in=left]{transform:translateX(-24px)}',
    'html .t-prep[data-in=right]{transform:translateX(24px)}',
    'html .t-prep[data-in=zoom]{transform:scale(.9)}',
    'html .t-run[data-in]{opacity:1;transform:none;transition:opacity var(--mt,600ms) ease var(--md,0ms),transform var(--mt,600ms) ease var(--md,0ms)}',
    '}'
  ].join('\n');

  var root = document.getElementById('root');
  var layer = document.getElementById('edit-layer');
  var pageSheet = new CSSStyleSheet();
  var editSheet = new CSSStyleSheet();
  editSheet.replaceSync(EDIT_CSS);
  document.adoptedStyleSheets = [pageSheet, editSheet];
  var sel = document.createElement('div');
  sel.className = 'sel';
  sel.hidden = true;
  layer.appendChild(sel);

  var rev = -1;
  var shownRev = -1;
  var lastRemoved = 0;
  var assets = {};   // 今のページが使う絵: id -> 絵のファイル名(絵が入れかわったかを見る印)
  var blobs = {};    // 受け取った絵: id -> {key, url}
  var failed = {};   // 親が読めなかった絵: id -> key
  var selCls = null;
  var lastH = -1;
  var seq = 0;
  var rectsQueued = false;
  var editing = null; // {el, cls, token, kids}
  var de = document.documentElement;
  var stillUntil = 0;
  var stillTimer = null;
  function still(on) { if (de && de.setAttribute) { if (on) de.setAttribute('data-still', '1'); else de.removeAttribute('data-still'); } }
  still(true); // 編集の窓は、はじめから動かさない
  // 「試しに動かす」の間だけ解く。ms 後に戻す(重なったら長いほう)
  function stillOffFor(ms) {
    still(false);
    var end = Date.now() + ms;
    if (end <= stillUntil) return;
    stillUntil = end;
    if (stillTimer !== null) clearTimeout(stillTimer);
    stillTimer = setTimeout(function () { stillTimer = null; stillUntil = 0; still(true); }, ms);
  }

  // 親との手紙は、ここで作る専用の管(MessageChannel)だけ。親へ渡すのは、合言葉つきの ready に付ける管の片方だけ(宛先は親の出どころ)。
  // 管ができるまで・合言葉の無い読み込みでは、何も送らない(受けない)。window の message は聞かない(移った先・ほかの窓の手紙は読まない)
  var port = null;
  function send(m) { if (port) port.postMessage(m); }
  function isInt(v, a, b) { return typeof v === 'number' && Math.floor(v) === v && v >= a && v <= b; }
  function isPlain(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
  }
  function onlyKeys(m, list) {
    var ks = Object.keys(m);
    for (var i = 0; i < ks.length; i++) if (list.indexOf(ks[i]) < 0) return false;
    return true;
  }

  // ---------- 無害化(4-6 の 7)。動かない形で読み、使ってよい要素と属性だけ残す。数えて返す ----------
  function hrefOk(v) {
    for (var i = 0; i < HREF_OK.length; i++) if (HREF_OK[i].test(v)) return true;
    return false;
  }
  function sanitize(html) {
    var doc = new DOMParser().parseFromString('<!DOCTYPE html><html><head></head><body>' + html + '</body></html>', 'text/html');
    var removed = doc.head.children.length;
    function clean(node, depth) {
      var kids = Array.prototype.slice.call(node.childNodes);
      for (var i = 0; i < kids.length; i++) {
        var n = kids[i];
        if (n.nodeType === 3) continue;
        var isSvg = n.nodeType === 1 && n.namespaceURI === SVGNS;
        var tagOk = n.nodeType === 1 && ((n.namespaceURI === XHTML && TAGS[n.localName] === 1) || (isSvg && SVG_TAGS[n.localName] === 1));
        if (n.nodeType !== 1 || depth > 40 || !tagOk) { node.removeChild(n); removed++; continue; }
        var names = Array.prototype.map.call(n.attributes, function (a) { return a.name; });
        var hv = null; // 通った href は、窓の中では data-href に移す(href のままだと、押した時に外の相手へ先回りの接続が出る)
        for (var j = 0; j < names.length; j++) {
          var nm = names[j];
          var v = n.getAttribute(nm);
          var ok = (isSvg ? SVG_ATTRS[nm] : ATTRS[nm]) === 1;
          if (ok && VAL_RE[nm] && !VAL_RE[nm].test(v)) ok = false;
          if (!isSvg && nm === 'href' && hrefOk(v)) { hv = v; n.removeAttribute(nm); continue; }
          if (ok && nm === 'data-asset' && !ID_RE.test(v)) ok = false;
          if (ok && nm === 'class' && v.length > 200) ok = false;
          if (ok && nm === 'id' && v.length > 40) ok = false;
          if (!ok) { n.removeAttribute(nm); removed++; }
        }
        if (hv !== null) n.setAttribute('data-href', hv);
        clean(n, depth + 1);
        // 中の形が全部外れて空になった svg は、残さない(絵として何も出さない箱を窓に置かない。今の窓の守りの試験 U10-8 の「svg 0 個」も保つ)
        if (isSvg && n.localName === 'svg' && n.childNodes.length === 0) { node.removeChild(n); removed++; }
      }
    }
    clean(doc.body, 0);
    return { nodes: Array.prototype.slice.call(doc.body.childNodes), removed: removed };
  }

  // ---------- 絵: 親から手紙で来た物を、窓の中で blob: にして出す ----------
  function dropBlob(id) {
    if (blobs[id]) { try { URL.revokeObjectURL(blobs[id].url); } catch (x) { /* もう無い */ } delete blobs[id]; }
  }
  function bindImages() {
    var imgs = root.querySelectorAll('img[data-asset]');
    for (var i = 0; i < imgs.length; i++) {
      var im = imgs[i];
      var id = im.getAttribute('data-asset');
      var b = blobs[id];
      if (b && b.key === assets[id] && im.getAttribute('src') !== b.url) {
        if (!im.__bound) {
          im.__bound = true;
          im.addEventListener('load', afterImage);
          im.addEventListener('error', afterImage);
        }
        im.setAttribute('src', b.url);
      }
    }
  }
  function afterImage() { place(); checkShown(); scheduleRects(); }
  function checkShown() {
    if (rev < 0 || shownRev === rev) return;
    var imgs = root.querySelectorAll('img[data-asset]');
    var loaded = 0;
    var bad = 0;
    for (var i = 0; i < imgs.length; i++) {
      var im = imgs[i];
      var id = im.getAttribute('data-asset');
      if (failed[id] !== undefined && failed[id] === assets[id]) { bad++; continue; }
      if (!im.getAttribute('src') || !im.complete) return; // まだ
      if (im.naturalWidth > 0) loaded++; else bad++;
    }
    shownRev = rev;
    send({ kind: 'shown', rev: rev, loaded: loaded, failed: bad, removed: lastRemoved });
  }

  // ---------- 選んだ物の枠(編集の層。本文の外) ----------
  function place() {
    var el = null;
    if (selCls) el = root.querySelector('.' + selCls);
    var r = el ? el.getBoundingClientRect() : null;
    if (!r || (r.width === 0 && r.height === 0)) { sel.hidden = true; return; }
    var b = document.body.getBoundingClientRect();
    sel.style.left = Math.round(r.left - b.left - 2) + 'px';
    sel.style.top = Math.round(r.top - b.top - 2) + 'px';
    sel.style.width = Math.round(r.width + 4) + 'px';
    sel.style.height = Math.round(r.height + 4) + 'px';
    sel.hidden = false;
  }

  // ---------- 測る手紙(窓→親。設計書 2-7 の 2): 全部の物の場所と大きさ(窓の左上からの数) ----------
  var itemObserver = (typeof ResizeObserver === 'function') ? new ResizeObserver(function () { scheduleRects(); }) : null;
  function num(v) { v = Math.round(v * 100) / 100; return v > 100000 ? 100000 : (v < -100000 ? -100000 : v); }
  function collectRects() {
    var all = root.querySelectorAll('*');
    var b = document.body.getBoundingClientRect();
    var items = [];
    var els = [];
    for (var i = 0; i < all.length && items.length < MAX_RECTS; i++) {
      var c = all[i].classList && all[i].classList[0];
      if (typeof c !== 'string' || !CLS_RE.test(c)) continue;
      var r = all[i].getBoundingClientRect();
      items.push([c, num(r.left - b.left), num(r.top - b.top), num(r.width), num(r.height)]);
      els.push(all[i]);
    }
    return { items: items, els: els };
  }
  function sendRects() {
    rectsQueued = false;
    if (rev < 0) return;
    seq += 1;
    send({ kind: 'rects', rev: rev, seq: seq, items: collectRects().items });
  }
  // 同じ時にいくつ頼まれても 1 通にまとめる(微小タスクの終わりに送る)
  function scheduleRects() {
    if (rectsQueued) return;
    rectsQueued = true;
    if (typeof queueMicrotask === 'function') queueMicrotask(sendRects); else sendRects();
  }
  function watchItems() {
    if (!itemObserver) return;
    itemObserver.disconnect();
    var els = collectRects().els;
    for (var i = 0; i < els.length; i++) itemObserver.observe(els[i]);
  }
  window.addEventListener('resize', scheduleRects);
  if (document.fonts && typeof document.fonts.addEventListener === 'function') {
    document.fonts.addEventListener('loadingdone', scheduleRects);
    if (document.fonts.ready && typeof document.fonts.ready.then === 'function') document.fonts.ready.then(scheduleRects);
  }

  // ---------- 字を直す(親の edit。設計書 2-6・2-7 の 4): 1 つの物だけ書きかえ可能にして、終わったら text で返す ----------
  function editable(el) {
    if (el.localName === 'img' || el.localName === 'br') return false;
    for (var i = 0; i < el.children.length; i++) if (el.children[i].localName !== 'br') return false;
    return true;
  }
  function onEdit(m) {
    if (!onlyKeys(m, ['kind', 'cls', 'token'])) return;
    if (typeof m.cls !== 'string' || !CLS_RE.test(m.cls) || typeof m.token !== 'string' || !TOKEN_RE.test(m.token)) return;
    var el = root.querySelector('.' + m.cls);
    if (!el || !editable(el)) return;
    endEdit(false); // 前の物は、送らずに戻す(親が有効にするのは直前の edit だけ)
    editing = { el: el, cls: m.cls, token: m.token, kids: Array.prototype.map.call(el.childNodes, function (n) { return n.cloneNode(true); }) };
    el.classList.add('editing');
    el.contentEditable = 'plaintext-only';
    if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
    el.focus();
    var rg = document.createRange();
    rg.selectNodeContents(el);
    rg.collapse(false);
    var sl = window.getSelection();
    sl.removeAllRanges();
    sl.addRange(rg);
  }
  // 終わる。sendIt が真なら、字を text で返す。窓の中は、親が最後に描いた形に戻す(新しい形は、親が描き直して送る)
  function endEdit(sendIt) {
    var ed = editing;
    if (!ed) return;
    editing = null;
    var txt = String(ed.el.innerText === undefined ? ed.el.textContent : ed.el.innerText).replace(/\r\n?/g, '\n').slice(0, MAX_TEXT);
    ed.el.removeAttribute('contenteditable');
    ed.el.classList.remove('editing');
    ed.el.replaceChildren.apply(ed.el, ed.kids);
    if (sendIt) send({ kind: 'text', cls: ed.cls, token: ed.token, '字': txt });
    try { P.focus(); } catch (x) { /* 親へ戻せない時は、そのまま */ } // キーの的を親へ戻す(設計書 2-5)
    scheduleRects();
    place();
  }

  // ---------- 受ける手紙 ----------
  function onPage(m) {
    if (!onlyKeys(m, ['kind', 'rev', 'html', 'css', 'assets'])) return;
    if (!isInt(m.rev, 0, 1e9) || typeof m.html !== 'string' || m.html.length > MAX_HTML) return;
    if (typeof m.css !== 'string' || m.css.length > MAX_CSS || !isPlain(m.assets)) return;
    var keys = Object.keys(m.assets);
    if (keys.length > MAX_ASSETS) return;
    var next = {};
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (!ID_RE.test(k) || typeof m.assets[k] !== 'string' || !KEY_RE.test(m.assets[k])) return;
      next[k] = m.assets[k];
    }
    var removed = 0;
    var css = m.css;
    if (/@import|url\(|expression\(|javascript:|[\\]/i.test(css)) { css = ''; removed++; }
    try { pageSheet.replaceSync(css); } catch (x) { removed++; }
    var clean = sanitize(m.html);
    removed += clean.removed;
    assets = next;
    var ids = Object.keys(blobs);
    for (var q = 0; q < ids.length; q++) if (blobs[ids[q]].key !== assets[ids[q]]) dropBlob(ids[q]);
    var fk = Object.keys(failed);
    for (var f = 0; f < fk.length; f++) if (failed[fk[f]] !== assets[fk[f]]) delete failed[fk[f]];
    editing = null; // 描き直す時、書きかえ中の物は消えるので、送らずに終える
    root.replaceChildren.apply(root, clean.nodes);
    rev = m.rev;
    shownRev = -1;
    lastRemoved = removed;
    bindImages();
    place();
    checkShown();
    watchItems();
    scheduleRects();
  }
  function onImg(m) {
    if (!onlyKeys(m, ['kind', 'id', 'key', 'blob'])) return;
    if (typeof m.id !== 'string' || !ID_RE.test(m.id) || typeof m.key !== 'string' || !KEY_RE.test(m.key)) return;
    if (assets[m.id] !== m.key) return; // 古い手紙
    if (m.blob === null) { dropBlob(m.id); failed[m.id] = m.key; checkShown(); return; }
    if (!(m.blob instanceof Blob) || m.blob.size > MAX_BLOB || !IMG_TYPE.test(m.blob.type)) return;
    dropBlob(m.id); // 入れかえた時は、古い blob: を返す
    delete failed[m.id];
    blobs[m.id] = { key: m.key, url: URL.createObjectURL(m.blob) };
    bindImages();
    checkShown();
  }
  function onSelect(m) {
    if (!onlyKeys(m, ['kind', 'cls'])) return;
    if (m.cls !== null && !(typeof m.cls === 'string' && CLS_RE.test(m.cls))) return;
    selCls = m.cls;
    place();
  }

  // ---------- 試しに動かす(親から {kind:'try', id}。その物だけ 1 回動かして、元に戻す。窓の外へは何も頼まない) ----------
  var TRY_IN = { fade: 1, up: 1, left: 1, right: 1, zoom: 1 };
  var TRY_SC = { up: 1, down: 1, fade: 1 };
  var TRY_SWEEP_MS = 1400;
  var TRY_CSS_MS = 3000;
  function reduced() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function ms(v, d) { var n = parseFloat(v); return isFinite(n) && n >= 0 && n <= 10000 ? n : d; }
  function onTry(m) {
    if (!onlyKeys(m, ['kind', 'id'])) return;
    if (typeof m.id !== 'string' || !ID_RE.test(m.id)) return;
    if (reduced()) return; // 動きを減らす設定の人には動かさない
    var cls = /^e[0-9]+$/.test(m.id) ? m.id : 'e-' + m.id;
    if (!CLS_RE.test(cls)) return;
    var el = root.querySelector('.' + cls);
    if (!el) return;
    if (el.__try) { el.__try(); el.__try = null; }
    var din = el.getAttribute('data-in');
    var dsc = el.getAttribute('data-scroll');
    var stops = [];
    if (TRY_IN[din] === 1 || TRY_SC[dsc] === 1) stillOffFor(TRY_SWEEP_MS + 300); // 試しの間だけ、動きを止める印を外す(CSS の動きが動けるように)
    // CSS の動き(背景の動き・文字の動き・回る印・待つ印・天気 ほか): 印を外して、この物とその中に動きがあれば、しばらく動かす。無ければ、すぐ止めに戻す
    if (typeof el.getAnimations === 'function') {
      var wasStill = stillUntil > Date.now();
      // 止める印を外す前に、戻す保険のタイマーを張る(下の getAnimations で例外が出ても、TRY_CSS_MS 後に必ず止めに戻る。ほかの試しの間は戻さない。安全点検 軽-1)
      var guard = setTimeout(function () { if (stillUntil <= Date.now()) still(true); }, TRY_CSS_MS);
      still(false);
      var anims = el.getAnimations({ subtree: true }); // ここで例外が出たら、保険のタイマー(guard)がそのまま残って、止めに戻す
      clearTimeout(guard);
      if (anims.length) stillOffFor(TRY_CSS_MS);
      else if (!wasStill) still(true);
    }
    if (TRY_IN[din] === 1) {
      el.classList.add('t-prep');
      void el.offsetWidth; // はじめの形を、いったん確定させてから動かす
      el.classList.remove('t-prep');
      el.classList.add('t-run');
      var cs = window.getComputedStyle(el);
      var total = ms(cs.getPropertyValue('--md'), 0) + ms(cs.getPropertyValue('--mt'), 600);
      stillOffFor(total + 300);
      var t1 = setTimeout(function () { el.classList.remove('t-run'); }, total + 150);
      stops.push(function () { clearTimeout(t1); el.classList.remove('t-run'); el.classList.remove('t-prep'); });
    }
    if (TRY_SC[dsc] === 1) {
      var power = Math.max(0, Math.min(120, Number(el.getAttribute('data-power')) || 60)); // 親の窓 P を隠さない名前・下の限り 0(安全点検 軽-2)
      var t0 = null;
      var alive = true;
      var step = function (now) {
        if (!alive) return;
        if (t0 === null) t0 = now;
        var t = Math.min(1, (now - t0) / TRY_SWEEP_MS);
        var p = -1 + 2 * t;
        if (dsc === 'fade') { if (!el.hasAttribute('data-in')) el.style.opacity = (1 - Math.abs(p) * 0.7).toFixed(2); }
        else el.style.transform = 'translateY(' + ((dsc === 'down' ? p : -p) * power).toFixed(1) + 'px)';
        if (t < 1) requestAnimationFrame(step); else { alive = false; el.style.opacity = ''; el.style.transform = ''; }
      };
      requestAnimationFrame(step);
      stops.push(function () { alive = false; el.style.opacity = ''; el.style.transform = ''; });
    }
    if (stops.length) el.__try = function () { for (var i = 0; i < stops.length; i++) stops[i](); };
  }

  function onFont(m) {
    if (!onlyKeys(m, ['kind', 'key', 'family', 'weight', 'range', 'buf'])) return;
    if (typeof m.key !== 'string' || !FONT_KEY.test(m.key) || fontKeys[m.key] === 1) return;
    if (typeof m.family !== 'string' || !FONT_NAME.test(m.family) || typeof m.weight !== 'string' || !FONT_WEIGHT.test(m.weight)) return;
    if (typeof m.range !== 'string' || !FONT_RANGE.test(m.range)) return;
    if (Object.prototype.toString.call(m.buf) !== '[object ArrayBuffer]' || m.buf.byteLength < 1 || m.buf.byteLength > MAX_FONT) return;
    if (fontCount >= MAX_FONTS || typeof FontFace !== 'function' || !document.fonts) return;
    fontKeys[m.key] = 1;
    fontCount++;
    try {
      var face = new FontFace(m.family, m.buf, { style: 'normal', weight: m.weight, unicodeRange: m.range, display: 'swap' });
      document.fonts.add(face);
      face.load().then(function () { place(); scheduleRects(); }, function () { /* 読めない字は、予備の字で出る */ });
    } catch (x) { /* 作れない時も、窓は止めない */ }
  }

  function onParentMessage(e) {
    var m = e.data;
    if (!isPlain(m) || typeof m.kind !== 'string') return;
    if (m.kind === 'font') { onFont(m); return; }
    if (m.kind === 'page') onPage(m);
    else if (m.kind === 'img') onImg(m);
    else if (m.kind === 'select') onSelect(m);
    else if (m.kind === 'try') onTry(m);
    else if (m.kind === 'edit') onEdit(m);
  }

  // ---------- 押した時: 移らせない。押した物を親に知らせる ----------
  function stop(e) { e.preventDefault(); }
  document.addEventListener('click', function (e) {
    e.preventDefault();
    e.stopPropagation();
    if (editing && editing.el.contains(e.target)) return; // 書きかえ中の物の中を押した時は、そのまま続ける
    if (editing) endEdit(true); // 外を押したら終わる
    var el = e.target;
    var cls = null;
    while (el && el !== root && el.nodeType === 1) {
      var c = el.classList && el.classList[0];
      if (typeof c === 'string' && CLS_RE.test(c)) { cls = c; break; }
      el = el.parentNode;
    }
    send({ kind: 'pick', cls: cls });
  }, true);
  // 日本語の入力: 変換の途中(確定前)のキーは見ない。Esc か Enter で終わる。Shift+Enter は改行
  document.addEventListener('keydown', function (e) {
    if (!editing || e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); endEdit(true); }
  }, true);
  document.addEventListener('focusout', function (e) { if (editing && e.target === editing.el) endEdit(true); }, true);
  document.addEventListener('auxclick', stop, true);
  document.addEventListener('submit', stop, true);
  document.addEventListener('dragstart', stop, true);
  // 字を直している間は、貼りつけと落とし込みで HTML を入れさせない(plaintext-only が使えない時の備え)。貼りつけは、字だけ入れる
  function insertPlain(t) {
    t = String(t).replace(/\r\n?/g, '\n').slice(0, MAX_TEXT);
    if (typeof document.execCommand === 'function' && document.execCommand('insertText', false, t)) return;
    var sl = window.getSelection();
    if (!sl || !sl.rangeCount) return;
    var r = sl.getRangeAt(0);
    r.deleteContents();
    var tn = document.createTextNode(t);
    r.insertNode(tn);
    r.setStartAfter(tn);
    r.collapse(true);
    sl.removeAllRanges();
    sl.addRange(r);
  }
  document.addEventListener('paste', function (e) {
    if (!editing) return;
    e.preventDefault();
    var t = e.clipboardData && typeof e.clipboardData.getData === 'function' ? e.clipboardData.getData('text/plain') : '';
    if (typeof t === 'string' && t) insertPlain(t);
  }, true);
  document.addEventListener('drop', function (e) { if (editing) e.preventDefault(); }, true);
  // meta refresh(JS で足す・HTML の中)で窓が外へ移るのを止める(U10-6b)。窓には http-equiv の meta は 1 つも要らない。
  // 見つけたら外して、window.stop() で予約された移りを取り消す(外すだけでは取り消せなかった。stop が本体)。
  // Navigation API(navigate を止める)は、出どころ null の窓では知らせが来ず効かなかったので使わない。JS で道を書きかえる形(U10-6b の 1 つ目)は窓の側では止められない(窓の札の script-src の合言葉で、よその JS を動かさないのが守り)
  function dropRefresh() {
    if (typeof document.querySelectorAll !== 'function') return; // 試験の偽の窓だけ(本物のブラウザには必ずある)
    var ms = document.querySelectorAll('meta[http-equiv]');
    if (!ms.length) return;
    for (var i = 0; i < ms.length; i++) if (ms[i].parentNode) ms[i].parentNode.removeChild(ms[i]);
    window.stop();
  }
  if (typeof MutationObserver === 'function') new MutationObserver(dropRefresh).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['http-equiv', 'content'] });
  dropRefresh();

  // ---------- 高さを親に知らせる(窓の高さは中身に合わせる) ----------
  function measure() {
    var h = Math.ceil(root.getBoundingClientRect().height);
    if (h < 0) h = 0;
    if (h > 100000) h = 100000;
    place();
    if (h !== lastH) { lastH = h; send({ kind: 'size', h: h }); }
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(measure).observe(root);

  // ready は、ページが読み終わってから送る(親は iframe の load で「準備できていない」に戻すので、その load のあとに届くようにする)
  // 親は、窓の道に使い捨ての合言葉(#の後ろ)を付けて開く。ready に写して返す(親は、合わない ready を捨てる)。合言葉が無ければ、ready を送らない
  function sendReady() {
    var h = '';
    try { h = String((window.location && window.location.hash) || '').slice(1); } catch (x) { h = ''; }
    if (!TOKEN_RE.test(h) || port) return; // 合言葉の無い読み込みは、ready を送らない(親は合言葉の無い ready を必ず捨てる。W25)
    var ch;
    try { ch = new MessageChannel(); } catch (x) { return; }
    port = ch.port1;
    port.onmessage = onParentMessage;
    P.postMessage({ kind: 'ready', code: h }, PARENT, [ch.port2]);
  }
  if (document.readyState === 'loading') window.addEventListener('load', sendReady);
  else sendReady();
})();
