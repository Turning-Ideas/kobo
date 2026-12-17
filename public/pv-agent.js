// pv-agent.js : プレビューの枠の中の係(設計書 第 4 版 書き戻し 2 の 10-2。単位 Z6)
// pv.html(sandbox="allow-scripts" の枠)の中だけで動く。親(工房の画面)から、書き出しと同じ中身を手紙で受けて、この枠そのものに書きこむ。
// 守り:
//   - 砂場の中(出どころが null)で、親がいて、道の # に合言葉(16 進 32 字)がある時だけ動く。ほかの開き方では何もしない。
//   - 親との手紙は、ここで作る専用の管(MessageChannel)だけ。window へ出すのは、合言葉つきの ready(管の片方つき・宛先は親の出どころ)の 1 通だけ。
//   - 親へ送るのは ready・shown・link・scroll・esc の 5 種類だけ。受けるのは files の 1 通(2 通目は捨てる)と、機械の種類だけの dev。
//   - 外へ通信しない(札の connect-src 'none')。読むのは、受けた中身から作った blob: だけ。
// 書き出しと違う所は 4 つだけ: ページの中の札を blob: を許す形にする・CSS と絵と JS と字の道が blob: になる・リンクとスクロールと Esc を見る係(下の 5 つの見張り)・
//   機械がスマホとタブレットの時は、スクロールバーが幅を取らない(本物のスマホには出ないため。スクロールは今までどおり出来る。PC の時は何も入れない)。
(function () {
  'use strict';
  var W = window;
  var P = W.parent;
  if (!P || P === W) return;
  try { if (W.origin !== 'null') return; } catch (x) { return; }
  var code = '';
  var home = '';
  try { code = String(W.location.hash || '').slice(1); home = String(W.location.origin || ''); } catch (x) { return; }
  if (!/^[0-9a-f]{32}$/.test(code) || !/^https?:\/\//.test(home)) return;

  var TYPES = {
    css: 'text/css', js: 'text/javascript', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
    mp4: 'video/mp4', webm: 'video/webm', woff2: 'font/woff2'
  };
  var INNER_CSP = "default-src 'none'; style-src blob:; img-src blob:; font-src blob:; media-src blob:; script-src blob:; base-uri 'none'; form-action 'none'";
  var META = /<meta http-equiv="Content-Security-Policy" content="[^"]*">/;
  var PAGE = /^[a-z0-9-]+\.html$/;
  var SHOWN_WAIT = 3000;

  var ch;
  try { ch = new MessageChannel(); } catch (x) { return; }
  var port = ch.port1;
  var got = false;
  function send(m) { try { port.postMessage(m); } catch (x) { /* 管が閉じた */ } }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function extOf(k) { var i = k.lastIndexOf('.'); return i < 0 ? '' : k.slice(i + 1).toLowerCase(); }
  function blobUrl(part, type) { return URL.createObjectURL(new Blob([part], { type: type || 'application/octet-stream' })); }
  var DEVS = { pc: 1, tablet: 1, phone: 1 };
  var dev = 'pc';
  // スマホ・タブレット: スクロールバーの幅を 0 にする(JS から入れるので、札の style-src には当たらない)。PC: 何も入れない(前に入れた物は外す)
  function bars() {
    try {
      var r = W.document.documentElement;
      if (!r) return;
      if (dev !== 'pc') { r.style.scrollbarWidth = 'none'; return; }
      if (r.style.scrollbarWidth === 'none') {
        r.style.scrollbarWidth = '';
        if (r.getAttribute('style') === '') r.removeAttribute('style');
      }
    } catch (x) { /* 入れられなくても、見せる */ }
  }
  function setDev(v) {
    if (typeof v !== 'string' || !own(DEVS, v)) return;
    dev = v;
    bars();
  }

  function show(d) {
    var files = d.files;
    var page = d.page;
    if (!files || typeof files !== 'object' || typeof page !== 'string' || !PAGE.test(page) || !own(files, page) || typeof files[page] !== 'string') return;
    var urls = {};
    var k;
    // 1) 絵・JS・字・動画 → blob:
    for (k in files) {
      if (!own(files, k) || typeof files[k] === 'string') continue;
      urls[k] = blobUrl(files[k], TYPES[extOf(k)]);
    }
    // 2) CSS(中の url(…) が受けた物の名前なら blob: に書きかえる)→ blob:
    for (k in files) {
      if (!own(files, k) || typeof files[k] !== 'string' || extOf(k) !== 'css') continue;
      var css = files[k].replace(/url\((["']?)([^"')]+)\1\)/g, function (m, q, p) { return own(urls, p) ? 'url("' + urls[p] + '")' : m; });
      urls[k] = blobUrl(css, TYPES.css);
    }
    // 3) HTML: 札を書きかえ、道を blob: にする(ページからページへの道はそのまま。押した時に親へ知らせる)
    var html = files[page].replace(META, function () { return '<meta http-equiv="Content-Security-Policy" content="' + INNER_CSP + '">'; });
    html = html.replace(/((?:src|href|poster)=")([^"]+)(")/g, function (m, a, p, z) { return own(urls, p) ? a + urls[p] + z : m; });

    var x0 = typeof d.x === 'number' && d.x > 0 ? d.x : 0;
    var y0 = typeof d.y === 'number' && d.y > 0 ? d.y : 0;
    var hash = typeof d.hash === 'string' ? d.hash : '';
    var live = false;
    var told = false;
    var tick = false;
    function onClick(e) {
      var t = e.target;
      // 送信ボタン(工房のフォームの部品 data-k-form は、書き出したサイトでも送らずに文を出すだけなので、そのまま動かす。ほかの form は、送る代わりに親へ知らせる)
      var b = t && t.closest ? t.closest('button,input[type=submit],input[type=image]') : null;
      if (b && b.form && !b.form.hasAttribute('data-k-form') && (b.tagName === 'INPUT' || String(b.getAttribute('type') || 'submit').toLowerCase() === 'submit')) {
        e.preventDefault();
        send({ kind: 'link', href: '', form: true });
        return;
      }
      var a = t && t.closest ? t.closest('a[href]') : null;
      if (!a) return;
      var h = String(a.getAttribute('href') || '');
      if (h.charAt(0) === '#') return; // 同じページの中の飛び先は、そのまま動く
      e.preventDefault();
      send({ kind: 'link', href: h.slice(0, 2000), form: false });
    }
    function onSubmit(e) {
      e.preventDefault();
      send({ kind: 'link', href: '', form: true });
    }
    function report() {
      tick = false;
      if (!live) return;
      send({ kind: 'scroll', x: Math.max(0, Math.round(W.scrollX || 0)), y: Math.max(0, Math.round(W.scrollY || 0)) });
    }
    function onKey(e) {
      if (e.key === 'Escape') send({ kind: 'esc' }); // 全画面から戻る合図(どうするかは親が決める)。ほかのキーは送らない
    }
    function onScroll() {
      if (!live || tick) return;
      tick = true;
      if (W.requestAnimationFrame) W.requestAnimationFrame(report); else W.setTimeout(report, 50);
    }
    function ready() {
      if (told) return;
      told = true;
      try {
        if (hash) { var t = W.document.getElementById(hash); if (t && t.scrollIntoView) t.scrollIntoView(); }
        else if (x0 || y0) W.scrollTo({ left: x0, top: y0, behavior: 'instant' });
      } catch (x) { /* 戻せなくても、見せる */ }
      live = true;
      send({ kind: 'shown', page: page });
    }
    var doc = W.document;
    doc.open(); // ここで、前の見張りは全部外れる。下の 5 つは、そのあとに付ける
    W.addEventListener('click', onClick, true);
    W.addEventListener('submit', onSubmit, true);
    W.addEventListener('scroll', onScroll, { passive: true });
    W.addEventListener('keydown', onKey, true);
    W.addEventListener('load', ready);
    W.setTimeout(ready, SHOWN_WAIT); // 絵が読み終わらなくても、見せる
    doc.write(html);
    doc.close();
    bars(); // 書きこんだあとに入れる(スクロールの場所を戻す前。幅が変わると、場所もずれるため)
  }

  port.onmessage = function (e) {
    var d = e && e.data;
    if (!d) return;
    if (d.kind === 'dev') { setDev(d.dev); return; } // 機械の種類だけ(何通でも受ける。知らない値は捨てる)
    if (got || d.kind !== 'files') return;
    got = true;
    setDev(d.dev);
    show(d);
  };
  P.postMessage({ kind: 'ready', code: code }, home, [ch.port2]);
})();
