(function () {
  var w = window, d = document, h = d.documentElement;
  var IO = w.IntersectionObserver, raf = w.requestAnimationFrame;
  if (!IO || !raf) return;
  if (w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var ins = d.querySelectorAll('[data-in]'), sc = d.querySelectorAll('[data-scroll]');
  var cn = d.querySelectorAll('[data-count]'), ty = d.querySelectorAll('[data-type]');
  var i, busy = false;
  // 数が増える(HTML には終わりの数がある。最後は必ずそれ)
  function count(e) {
    var to = Math.min(99999999, Number(e.getAttribute('data-count')) || 0);
    var ms = Math.max(300, Math.min(10000, Number(e.getAttribute('data-ms')) || 2000)), t0 = null;
    function f(t) {
      if (t0 === null) t0 = t;
      var p = Math.min(1, (t - t0) / ms);
      e.textContent = String(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf(f);
    }
    e.textContent = '0';
    raf(f);
  }
  // 1 字ずつ(HTML には全部の字がある。字を印に分けて順に見せる)
  function type(e) {
    var ms = Math.max(10, Math.min(500, Number(e.getAttribute('data-type')) || 60));
    var ns = [], as = [], cs = [], k, j, n = 0, t0 = null, shown = 0;
    for (k = 0; k < e.childNodes.length; k++) {
      if (e.childNodes[k].nodeType !== 3) continue;
      ns.push(e.childNodes[k]);
      as.push(Array.from(e.childNodes[k].nodeValue));
      n += as[as.length - 1].length;
    }
    if (n > 300) return;
    for (k = 0; k < ns.length; k++) {
      var fr = d.createDocumentFragment();
      for (j = 0; j < as[k].length; j++) {
        var s = d.createElement('span');
        s.className = 'k3-h';
        s.textContent = as[k][j];
        fr.appendChild(s);
        cs.push(s);
      }
      e.replaceChild(fr, ns[k]);
    }
    function f(t) {
      if (t0 === null) t0 = t;
      var m = Math.min(cs.length, Math.floor((t - t0) / ms) + 1);
      while (shown < m) cs[shown++].className = '';
      if (shown < cs.length) raf(f);
    }
    raf(f);
  }
  if (cn.length + ty.length) {
    var jo = new IO(function (es) {
      for (var k = 0; k < es.length; k++) {
        var e = es[k].target;
        if (!es[k].isIntersecting) continue;
        jo.unobserve(e);
        if (h.hasAttribute && h.hasAttribute('data-still')) continue;
        if (e.hasAttribute('data-count')) count(e); else type(e);
      }
    });
    for (i = 0; i < cn.length; i++) jo.observe(cn[i]);
    for (i = 0; i < ty.length; i++) jo.observe(ty[i]);
  }
  if (ins.length) {
    var io = new IO(function (es) {
      for (var k = 0; k < es.length; k++) {
        if (es[k].isIntersecting) { es[k].target.classList.add('m-seen'); io.unobserve(es[k].target); }
      }
    });
    for (i = 0; i < ins.length; i++) io.observe(ins[i]);
    h.classList.add('m-on');
  }
  if (!sc.length) return;
  function run() {
    busy = false;
    var H = w.innerHeight || 1;
    for (var k = 0; k < sc.length; k++) {
      var el = sc[k];
      if (!el.__v) continue;
      var r = el.getBoundingClientRect();
      var p = Math.max(-1, Math.min(1, (H / 2 - (r.top + r.height / 2)) / (H / 2)));
      var m = el.getAttribute('data-scroll');
      var P = Math.max(0, Math.min(120, Number(el.getAttribute('data-power')) || 60));
      if (m === 'fade') {
        if (!el.hasAttribute('data-in')) el.style.opacity = (1 - Math.abs(p) * 0.7).toFixed(2);
      } else {
        el.style.transform = 'translateY(' + ((m === 'down' ? p : -p) * P).toFixed(1) + 'px)';
      }
    }
  }
  function want() { if (!busy) { busy = true; raf(run); } }
  var vo = new IO(function (es) {
    for (var k = 0; k < es.length; k++) es[k].target.__v = es[k].isIntersecting;
    want();
  });
  for (i = 0; i < sc.length; i++) {
    if (sc[i].hasAttribute('data-in')) sc[i].style.transitionProperty = 'opacity';
    vo.observe(sc[i]);
  }
  w.addEventListener('scroll', want, { passive: true });
  w.addEventListener('resize', want);
})();
