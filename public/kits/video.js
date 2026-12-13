// 動画のボタン(第 4 版 11 章)。.vid の中の .vid-b を押すと、再生と止めるを切りかえる。外へ通信しない・innerHTML は使わない。
(function () {
  var d = document, w = window;
  if (d.documentElement.hasAttribute('data-still')) return;
  var PLAY = '\u518d\u751f\u3059\u308b'; // 再生する
  var STOP = '\u6b62\u3081\u308b'; // 止める
  var list = d.querySelectorAll('.vid');
  for (var i = 0; i < list.length; i++) (function (box) {
    var v = box.querySelector('video');
    var b = box.querySelector('.vid-b');
    if (!v || !b) return;
    function show() {
      var on = !v.paused && !v.ended;
      b.textContent = on ? '\u275a\u275a' : '\u25b6';
      b.setAttribute('aria-label', on ? STOP : PLAY);
    }
    b.addEventListener('click', function () { if (v.paused || v.ended) { var p = v.play(); if (p && p.catch) p.catch(function () {}); } else v.pause(); });
    v.addEventListener('play', show);
    v.addEventListener('pause', show);
    v.addEventListener('ended', show);
    if (w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches && !v.paused) v.pause(); // 動きを減らす設定では、自動で流さない
    v.addEventListener('playing', function () { if (w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches && v.autoplay && !v.hasAttribute('data-k-ok')) { v.setAttribute('data-k-ok', '1'); v.pause(); } });
    b.addEventListener('click', function () { v.setAttribute('data-k-ok', '1'); }, true);
    show();
  })(list[i]);
})();
