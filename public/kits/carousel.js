// 横に送る(カルーセル)。矢印と点を足し、自動で送る。JS が無くても、並んだまま手で送れる(CSS の scroll-snap)。
// 第 4 版 11 章: 向き(data-dir=y で縦)・見える数(data-n 1〜7)・送る時間(data-sp ms)・乗せると止まる(data-hover)。
// ふつうの script(defer)。値は data- 属性。外へ通信しない・innerHTML・eval は使わない。大きさは CSSOM で入れる(style 属性は書かない)。
(function () {
  var d = document, w = window, h = d.documentElement;
  if (h.hasAttribute('data-still')) return; // 編集の窓では入れない
  var reduce = w.matchMedia ? w.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var calm = function () { return !!(reduce && reduce.matches); };
  function btn(cls, label, text) {
    var b = d.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.setAttribute('aria-label', label);
    if (text) b.textContent = text;
    return b;
  }
  function num(el, name, lo, hi, def) { var v = Number(el.getAttribute(name)); return v >= lo && v <= hi ? v : def; }
  function inCopy(el) { var p = el.parentNode; return !!(p && p.closest && p.closest('[inert],[aria-hidden="true"]')); } // 流れる帯の写しの中では動かさない
  function setup(car) {
    if (inCopy(car)) return;
    var tr = car.querySelector('.k5-track');
    if (!tr || tr.children.length < 2 || car.hasAttribute('data-k5')) return;
    car.setAttribute('data-k5', '1');
    var kids = tr.children, n = kids.length, cur = 0, timer = null, held = 0, dots = [], anim = 0, want = -1;
    var y = car.getAttribute('data-dir') === 'y';
    var cssN = parseInt(w.getComputedStyle(car.parentNode).getPropertyValue('--k5n'), 10); // その幅の見える数(スマホだけ変えられる。render の --k5n)
    var nv = Math.min(cssN >= 1 && cssN <= 7 ? cssN : num(car, 'data-n', 1, 7, 1), n);
    var sp = num(car, 'data-sp', 100, 3000, 500);
    var last = n - nv; // 送れるいちばん後ろ
    function gapOf() { var cs = w.getComputedStyle(tr); return parseFloat(y ? cs.rowGap : cs.columnGap) || 0; }
    // 見える数に合わせて、カードの幅(縦なら入れものの高さ)を入れる
    function size() {
      var g = gapOf(), i;
      if (y) {
        var hh = 0;
        for (i = 0; i < nv; i++) hh += kids[i].offsetHeight;
        tr.style.height = Math.round(hh + g * (nv - 1)) + 'px';
      } else if (nv > 1) {
        var cw = (tr.clientWidth - g * (nv - 1)) / nv;
        for (i = 0; i < n; i++) { kids[i].style.flex = '0 0 ' + cw + 'px'; kids[i].style.maxWidth = cw + 'px'; }
      }
      else if (cssN === 1) { for (i = 0; i < n; i++) { kids[i].style.flex = '0 0 100%'; kids[i].style.maxWidth = '100%'; } } // その幅で 1 枚と決めた時は、1 枚がいっぱい
    }
    function pos(i) { return y ? kids[i].offsetTop - kids[0].offsetTop : kids[i].offsetLeft - kids[0].offsetLeft; }
    function go(i) {
      i = i > last ? 0 : i < 0 ? last : i;
      want = i;
      var to = pos(i), from = y ? tr.scrollTop : tr.scrollLeft;
      if (anim) w.cancelAnimationFrame(anim);
      if (calm() || !w.requestAnimationFrame) { if (y) tr.scrollTop = to; else tr.scrollLeft = to; return; }
      var t0 = 0;
      tr.style.scrollSnapType = 'none'; // 動かしている間だけ、吸いつきを止める
      var step = function (t) {
        if (!t0) t0 = t;
        var k = Math.min(1, (t - t0) / sp), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        var v = from + (to - from) * e;
        if (y) tr.scrollTop = v; else tr.scrollLeft = v;
        if (k < 1) anim = w.requestAnimationFrame(step); else { anim = 0; tr.style.scrollSnapType = ''; }
      };
      anim = w.requestAnimationFrame(step);
    }
    function mark() {
      var x = y ? tr.scrollTop : tr.scrollLeft, best = 0, gap = 1e9, i, g;
      var end = y ? tr.scrollHeight - tr.clientHeight : tr.scrollWidth - tr.clientWidth;
      if (x >= end - 1) best = want >= 0 && pos(want) >= end - 1 ? want : last; // 終わりまで送った時: 押した点の物が、もう端より奥なら、その点を光らせる
      else for (i = 0; i <= last; i++) {
        g = Math.abs(pos(i) - x);
        if (g < gap) { gap = g; best = i; }
      }
      cur = best;
      for (i = 0; i <= last; i++) {
        if (i === best) dots[i].setAttribute('aria-current', 'true');
        else dots[i].removeAttribute('aria-current');
      }
    }
    var prev = btn('k5-btn k5-prev', '\u524d\u3078', y ? '\u02c4' : '\u2039');
    var next = btn('k5-btn k5-next', '\u6b21\u3078', y ? '\u02c5' : '\u203a');
    prev.addEventListener('click', function () { go(cur - 1); });
    next.addEventListener('click', function () { go(cur + 1); });
    var row = d.createElement('div');
    row.className = 'k5-dots';
    for (var i = 0; i <= last; i++) {
      (function (k) {
        var p = btn('k5-dot', (k + 1) + '\u756a\u76ee\u3078', '');
        p.addEventListener('click', function () { go(k); });
        dots.push(p);
        row.appendChild(p);
      })(i);
    }
    car.appendChild(prev);
    car.appendChild(next);
    car.appendChild(row);
    tr.addEventListener('scroll', mark);
    size();
    w.addEventListener('resize', function () {
      var c2 = parseInt(w.getComputedStyle(car.parentNode).getPropertyValue('--k5n'), 10);
      if (c2 >= 1 && c2 <= 7 && c2 !== cssN) { // スマホの向きを変えた時など: 見える数・送れるいちばん後ろ・点を合わせる
        cssN = c2; nv = Math.min(c2, n); last = n - nv;
        for (var j = 0; j < n; j++) { kids[j].style.flex = ''; kids[j].style.maxWidth = ''; }
        for (j = 0; j < dots.length; j++) dots[j].hidden = j > last;
        if (cur > last) go(last);
      }
      size(); mark();
    });
    mark();
    // 自動送り: キーの的がある間・タブが見えない間・動きを減らす設定では止まる。乗せている間は data-hover の時だけ止まる。
    // 止めるボタンと、一周を 2 回で自動停止がある
    if (car.getAttribute('data-auto') !== '1') return;
    var ms = num(car, 'data-ms', 2000, 15000, 5000);
    function hold(on) { held += on ? 1 : -1; if (held < 0) held = 0; }
    if (car.getAttribute('data-hover') === '1') {
      car.addEventListener('mouseenter', function () { hold(true); });
      car.addEventListener('mouseleave', function () { hold(false); });
    }
    car.addEventListener('focusin', function () { hold(true); });
    car.addEventListener('focusout', function () { hold(false); });
    var auto = btn('k5-pause', '\u81ea\u52d5\u3067\u9001\u308b', '');
    var left = (last + 1) * 2, off = false;
    function stop() { if (timer !== null) { w.clearInterval(timer); timer = null; } }
    function show() {
      auto.setAttribute('aria-pressed', timer !== null ? 'true' : 'false');
      auto.textContent = timer !== null ? '\u275a\u275a' : '\u25b6';
    }
    function tick() {
      if (held || d.hidden) return;
      go(cur + 1);
      left--;
      if (left <= 0) { stop(); show(); }
    }
    function start() {
      stop();
      if (!off && left > 0 && !calm()) timer = w.setInterval(tick, ms);
      show();
    }
    auto.addEventListener('click', function () {
      if (timer !== null) { off = true; stop(); show(); return; }
      off = false; left = (last + 1) * 2; start();
    });
    row.appendChild(auto);
    if (reduce && reduce.addEventListener) reduce.addEventListener('change', start);
    start();
  }
  var list = d.querySelectorAll('.k5-car');
  for (var j = 0; j < list.length; j++) setup(list[j]);
})();
