// 見えたら紙吹雪。箱の先頭の見えない印 <span class="k6-cf" hidden> の箱が見えたら、1 回だけ全面の canvas に出し、終わったら取り除く。
// ふつうの script(defer)。値は data- 属性(c=色・q=量 1〜3)。外へ通信しない・innerHTML・eval は使わない。
// 動きを減らす設定・編集の窓(data-still)・IntersectionObserver が無い時は、出さない。押すのを邪魔しない(CSS の pointer-events:none)。
(function () {
  var d = document, w = window, h = d.documentElement;
  if (h.hasAttribute('data-still')) return;
  var reduce = w.matchMedia ? w.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var SEC = 3.5;
  var busy = false; // 同時に出る紙吹雪は 1 つまで
  function inCopy(el) { var p = el.parentNode; return !!(p && p.closest && p.closest('[inert],[aria-hidden="true"]')); } // 流れる帯の写しの中では動かさない
  function rgb(hex) {
    var m = /^#([0-9a-f]{6})$/i.exec(hex || ''), n = m ? parseInt(m[1], 16) : 0xe0457b;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function mix(c, to, f) { // 色を、白(255)か黒(0)に寄せる
    return 'rgb(' + c.map(function (x) { return Math.round(x + (to - x) * f); }).join(',') + ')';
  }
  function fire(mark) {
    if (busy) return;
    if (reduce && reduce.matches) return;
    var c = rgb(mark.getAttribute('data-c'));
    var q = parseInt(mark.getAttribute('data-q'), 10);
    var count = [0, 40, 90, 160][q >= 1 && q <= 3 ? q : 2];
    var cv = d.createElement('canvas');
    var ctx = cv.getContext ? cv.getContext('2d') : null;
    if (!ctx || !d.body) return;
    var W = w.innerWidth, H = w.innerHeight, t = 0, last = 0, done = false;
    cv.width = W;
    cv.height = H;
    cv.className = 'k6-cf-cv';
    cv.setAttribute('aria-hidden', 'true');
    d.body.appendChild(cv);
    busy = true;
    var colors = ['rgb(' + c.join(',') + ')', mix(c, 255, 0.45), mix(c, 0, 0.35), mix(c, 255, 0.75)];
    var ps = [];
    for (var i = 0; i < count; i++) {
      ps.push({
        x: Math.random() * W, y: -10 - Math.random() * H * 0.4, vx: (Math.random() - 0.5) * 160, vy: 80 + Math.random() * 220,
        w: 6 + Math.random() * 7, hh: 4 + Math.random() * 5, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 10,
        col: colors[i % colors.length]
      });
    }
    function finish() { // 全面の canvas を取り除く
      if (done) return;
      done = true;
      busy = false;
      if (cv.parentNode) cv.parentNode.removeChild(cv);
    }
    function frame(ts) {
      if (done) return;
      var dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
      last = ts;
      t += dt;
      ctx.clearRect(0, 0, W, H);
      var alive = 0, fade = t > SEC - 0.8 ? Math.max(0, (SEC - t) / 0.8) : 1;
      ctx.globalAlpha = fade;
      for (var j = 0; j < ps.length; j++) {
        var p = ps[j];
        p.vy += 260 * dt * 0.5;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.y < H + 20) alive++;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.cos(p.rot * 1.7));
        ctx.fillStyle = p.col;
        ctx.fillRect(-p.w / 2, -p.hh / 2, p.w, p.hh);
        ctx.restore();
      }
      if (t >= SEC || !alive) finish();
      else w.requestAnimationFrame(frame);
    }
    w.requestAnimationFrame(frame);
    w.setTimeout(finish, 8000); // タブが見えない間に止まっても、取り除く
  }
  if (!w.IntersectionObserver) return;
  var marks = d.querySelectorAll('.k6-cf');
  for (var i = 0; i < marks.length; i++) {
    (function (mark) {
      var box = mark.parentNode;
      if (!box || inCopy(mark)) return;
      var io = new w.IntersectionObserver(function (es) {
        for (var k = 0; k < es.length; k++) {
          if (es[k].isIntersecting) { io.disconnect(); fire(mark); return; }
        }
      }, { rootMargin: '0px 0px -15% 0px' });
      io.observe(box);
    })(marks[i]);
  }
})();
