// 横に送る(カルーセル)。矢印と点を足し、自動で送る。JS が無くても、横に並んだまま手で送れる(CSS の scroll-snap)。
// ふつうの script(defer)。値は data- 属性(data-auto・data-ms)。外へ通信しない・innerHTML・eval は使わない。
(function () {
  var d = document, w = window, h = d.documentElement;
  if (h.hasAttribute('data-still')) return; // 編集の窓では入れない
  var reduce = w.matchMedia ? w.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function btn(cls, label, text) {
    var b = d.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.setAttribute('aria-label', label);
    if (text) b.textContent = text;
    return b;
  }
  function inCopy(el) { var p = el.parentNode; return !!(p && p.closest && p.closest('[inert],[aria-hidden="true"]')); } // 流れる帯の写しの中では動かさない
  function setup(car) {
    if (inCopy(car)) return;
    var tr = car.querySelector('.k5-track');
    if (!tr || tr.children.length < 2 || car.hasAttribute('data-k5')) return;
    car.setAttribute('data-k5', '1');
    var kids = tr.children, n = kids.length, cur = 0, timer = null, held = 0, dots = [];
    function go(i) {
      i = (i + n) % n;
      var left = kids[i].offsetLeft;
      if (tr.scrollTo) tr.scrollTo({ left: left, behavior: reduce && reduce.matches ? 'auto' : 'smooth' });
      else tr.scrollLeft = left;
    }
    function mark() {
      var x = tr.scrollLeft, best = 0, gap = 1e9, i, g;
      if (x >= tr.scrollWidth - tr.clientWidth - 1) best = n - 1;
      else for (i = 0; i < n; i++) {
        g = Math.abs(kids[i].offsetLeft - x);
        if (g < gap) { gap = g; best = i; }
      }
      cur = best;
      for (i = 0; i < n; i++) {
        if (i === best) dots[i].setAttribute('aria-current', 'true');
        else dots[i].removeAttribute('aria-current');
      }
    }
    var prev = btn('k5-btn k5-prev', '前へ', '‹');
    var next = btn('k5-btn k5-next', '次へ', '›');
    prev.addEventListener('click', function () { go(cur - 1); });
    next.addEventListener('click', function () { go(cur + 1); });
    var row = d.createElement('div');
    row.className = 'k5-dots';
    for (var i = 0; i < n; i++) {
      (function (k) {
        var p = btn('k5-dot', (k + 1) + '番目へ', '');
        p.addEventListener('click', function () { go(k); });
        dots.push(p);
        row.appendChild(p);
      })(i);
    }
    car.appendChild(prev);
    car.appendChild(next);
    car.appendChild(row);
    tr.addEventListener('scroll', mark);
    mark();
    // 自動送り: 乗せている間・キーの的がある間・タブが見えない間・動きを減らす設定では止まる。止めるボタンと、一周を 2 回で自動停止がある
    if (car.getAttribute('data-auto') !== '1') return;
    var ms = Math.max(2000, Math.min(15000, Number(car.getAttribute('data-ms')) || 5000));
    function hold(on) { held += on ? 1 : -1; if (held < 0) held = 0; }
    car.addEventListener('mouseenter', function () { hold(true); });
    car.addEventListener('mouseleave', function () { hold(false); });
    car.addEventListener('focusin', function () { hold(true); });
    car.addEventListener('focusout', function () { hold(false); });
    // 止める/動かすの押す所(点の列の右)。押している間(aria-pressed=true)は自動で送る。一周を 2 回送ったら、自動で止まる
    var auto = btn('k5-pause', '自動で送る', '');
    var left = n * 2, off = false;
    function stop() { if (timer !== null) { w.clearInterval(timer); timer = null; } }
    function show() {
      auto.setAttribute('aria-pressed', timer !== null ? 'true' : 'false');
      auto.textContent = timer !== null ? '❚❚' : '▶';
    }
    function tick() {
      if (held || d.hidden) return;
      go(cur + 1);
      left--;
      if (left <= 0) { stop(); show(); }
    }
    function start() {
      stop();
      if (!off && left > 0 && !(reduce && reduce.matches)) timer = w.setInterval(tick, ms);
      show();
    }
    auto.addEventListener('click', function () {
      if (timer !== null) { off = true; stop(); show(); return; }
      off = false; left = n * 2; start();
    });
    row.appendChild(auto);
    if (reduce && reduce.addEventListener) reduce.addEventListener('change', start);
    start();
  }
  var list = d.querySelectorAll('.k5-car');
  for (var j = 0; j < list.length; j++) setup(list[j]);
})();
