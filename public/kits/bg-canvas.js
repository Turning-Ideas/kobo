// 背景の絵(canvas の 4 種: a=粒・b=つなぐ点・c=波・s=季節の粒)。箱の先頭の <canvas class="k6-cv"> に描く。
// ふつうの script(defer)。値は data- 属性(k・c・n・s・f)。外へ通信しない・innerHTML・eval は使わない。
// JS が無い時・canvas が使えない時は、箱の背景の色(色 1)のまま。編集の窓(data-still)では何もしない。
(function () {
  var d = document, w = window, h = d.documentElement;
  if (h.hasAttribute('data-still')) return;
  var reduce = w.matchMedia ? w.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var TAU = Math.PI * 2;
  function rgb(hex) {
    var m = /^#([0-9a-f]{6})$/i.exec(hex || ''), n = m ? parseInt(m[1], 16) : 0x6aa7ff;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function num(el, name, lo, hi, dflt) {
    var v = parseInt(el.getAttribute(name), 10);
    return isNaN(v) ? dflt : Math.max(lo, Math.min(hi, v));
  }
  function inCopy(el) { var p = el.parentNode; return !!(p && p.closest && p.closest('[inert],[aria-hidden="true"]')); } // 流れる帯の写しの中では動かさない
  var STOP_SEC = 5; // 動かすのは合計 5 秒まで
  var MAXPX = 4000000; // 画素の合計の上限(超えたら倍率を下げる)
  function setup(cv) {
    if (inCopy(cv)) return;
    var ctx = cv.getContext ? cv.getContext('2d') : null;
    if (!ctx || cv.hasAttribute('data-k6')) return;
    cv.setAttribute('data-k6', '1');
    var kind = cv.getAttribute('data-k'), form = cv.getAttribute('data-f');
    var col = rgb(cv.getAttribute('data-c'));
    var n = num(cv, 'data-n', 1, 80, 20);
    var sp = [0, 0.5, 1, 2][num(cv, 'data-s', 1, 3, 2)];
    var seed = 20261207, W = 0, H = 0, ps = [], t = 0, last = 0;
    var running = false, visible = true, raf = 0, done = false, ran = 0; // done: 5 秒動いた・乗せた・触った後は、止まった 1 枚のまま(安全点検 S2)
    function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    function rgba(a) { return 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + a + ')'; }
    function init() {
      ps = [];
      for (var i = 0; i < n; i++) {
        ps.push({
          x: rnd() * W, y: rnd() * H, r: (kind === 's' ? 4 : 3) + rnd() * (kind === 's' ? 4 : 7),
          a: 0.25 + rnd() * 0.5, vx: (rnd() - 0.5) * 40, vy: (rnd() - 0.5) * 40, ph: rnd() * TAU, rot: rnd() * TAU
        });
      }
    }
    function blob(x, y, rx, ry, rot, a) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.scale(rx, ry);
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, TAU);
      ctx.restore();
      ctx.fillStyle = rgba(a);
      ctx.fill();
    }
    function draw(dt) {
      var i, j, p, q, dx, dy, dist;
      ctx.clearRect(0, 0, W, H);
      if (kind === 'c') { // 波: 層を重ねる(数 = 層の数。最大 8)
        var layers = Math.min(n, 8);
        for (i = 0; i < layers; i++) {
          var base = H * (0.45 + (0.5 * (i + 1)) / (layers + 1)), amp = 8 + i * 4, len = 120 + i * 40;
          ctx.beginPath();
          ctx.moveTo(0, H);
          for (j = 0; j <= W + 8; j += 8) ctx.lineTo(j, base + Math.sin(j / len + t * (0.8 + i * 0.25) + i) * amp);
          ctx.lineTo(W, H);
          ctx.closePath();
          ctx.fillStyle = rgba(0.12 + 0.5 / (layers + 2));
          ctx.fill();
        }
        return;
      }
      for (i = 0; i < ps.length; i++) {
        p = ps[i];
        if (kind === 'a') { // 粒: ゆっくり上へ、ゆれながら
          p.y -= (10 + p.r * 3) * sp * dt;
          p.x += Math.sin(t + p.ph) * 12 * sp * dt;
          if (p.y < -p.r) { p.y = H + p.r; p.x = rnd() * W; }
          blob(p.x, p.y, p.r, p.r, 0, p.a);
        } else if (kind === 'b') { // つなぐ点: 動いて、近い点を線で結ぶ
          p.x += p.vx * sp * dt;
          p.y += p.vy * sp * dt;
          if (p.x < 0 || p.x > W) p.vx = -p.vx;
          if (p.y < 0 || p.y > H) p.vy = -p.vy;
          p.x = Math.max(0, Math.min(W, p.x));
          p.y = Math.max(0, Math.min(H, p.y));
          blob(p.x, p.y, 2.5, 2.5, 0, 0.8);
          for (j = 0; j < i; j++) {
            q = ps[j];
            dx = p.x - q.x;
            dy = p.y - q.y;
            dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < 120) {
              ctx.beginPath();
              ctx.moveTo(p.x, p.y);
              ctx.lineTo(q.x, q.y);
              ctx.strokeStyle = rgba(0.6 * (1 - dist / 120));
              ctx.lineWidth = 1;
              ctx.stroke();
            }
          }
        } else { // 季節の粒: 上から舞い落ちる(桜・雪・落ち葉)
          var snow = form === 'snow', leaf = form === 'leaf';
          p.y += (snow ? 25 + p.r * 4 : 35 + p.r * 5) * sp * dt;
          p.x += Math.sin(t * 0.8 + p.ph) * (snow ? 14 : 28) * sp * dt;
          p.rot += (snow ? 0 : 1.5) * sp * dt;
          if (p.y > H + 12) { p.y = -12; p.x = rnd() * W; }
          if (snow) blob(p.x, p.y, p.r * 0.7, p.r * 0.7, 0, 0.5 + p.a / 2);
          else blob(p.x, p.y, p.r * (leaf ? 1.8 : 1.4), p.r * (leaf ? 0.8 : 1), p.rot, 0.4 + p.a / 2);
        }
      }
    }
    function resize() {
      var dpr = Math.min(w.devicePixelRatio || 1, 2);
      W = cv.clientWidth;
      H = cv.clientHeight;
      if (W < 2 || H < 2) return;
      if (W * H * dpr * dpr > MAXPX) dpr = Math.sqrt(MAXPX / (W * H));
      cv.width = Math.max(1, Math.round(W * dpr));
      cv.height = Math.max(1, Math.round(H * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      init();
      if (!running) draw(0);
    }
    function frame(ts) {
      raf = 0;
      if (!running) return;
      var prev = last, dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
      last = ts;
      if (dt > 0) ran += Math.min(1, (ts - prev) / 1000); // 動かした実際の秒(止まっていた間は数えない)
      t += dt * sp;
      if (W > 1) draw(dt);
      if (ran >= STOP_SEC) { stop(); return; }
      raf = w.requestAnimationFrame(frame);
    }
    function stop() { // いつまでも動かさない: 止めて、止まった 1 枚を描く
      done = true;
      running = false;
      if (raf) { w.cancelAnimationFrame(raf); raf = 0; }
      if (W > 1) draw(0);
    }
    var box = cv.parentNode;
    if (box && box.addEventListener) {
      box.addEventListener('pointerenter', stop);
      box.addEventListener('pointerdown', stop);
      box.addEventListener('focusin', stop);
    }
    // 動かす時: 見えている・タブが見えている・動きを減らす設定でない。ほかは止めて、止まった 1 枚を描く
    function sync() {
      var go = visible && !d.hidden && !(reduce && reduce.matches);
      if (done) go = false;
      if (go && !running) { running = true; last = 0; raf = w.requestAnimationFrame(frame); }
      if (!go) {
        running = false;
        if (raf) { w.cancelAnimationFrame(raf); raf = 0; }
        if (W > 1) draw(0);
      }
    }
    if (w.ResizeObserver) new w.ResizeObserver(resize).observe(cv);
    else w.addEventListener('resize', resize);
    if (w.IntersectionObserver) {
      new w.IntersectionObserver(function (es) { visible = es[es.length - 1].isIntersecting; sync(); }).observe(cv);
    }
    d.addEventListener('visibilitychange', sync);
    if (reduce && reduce.addEventListener) reduce.addEventListener('change', sync);
    resize();
    sync();
  }
  var list = d.querySelectorAll('.k6-cv');
  for (var i = 0; i < list.length; i++) setup(list[i]);
})();
