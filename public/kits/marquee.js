// ループの箱(流れる帯。第 4 版 11 章)。中身を 2 回並べた帯を、1 秒に data-px の速さで、切れ目なくずっと流す(止めるボタンつき)。
// JS は長さを測って入れるだけ(--mqd = 1 周の長さ・--mqt = 1 周の時間)。動かすのは CSS。JS が無い時は、半分の長さを 20 秒で流す。
// 編集の窓・動きを減らす設定では、CSS が止める。外へ通信しない・innerHTML・eval は使わない。値は CSSOM で入れる(style 属性は書かない)。
(function () {
  var d = document, w = window;
  if (d.documentElement.hasAttribute('data-still')) return;
  function fit(run) {
    var t = run.children;
    if (t.length < 2) return;
    var cs = w.getComputedStyle(run);
    var y = cs.flexDirection === 'column';
    var dist = y ? t[1].offsetTop - t[0].offsetTop : t[1].offsetLeft - t[0].offsetLeft;
    var px = Number(run.getAttribute('data-px'));
    if (!(dist > 0)) return;
    run.style.setProperty('--mqd', dist + 'px');
    if (px > 0) run.style.setProperty('--mqt', (dist / px).toFixed(2) + 's');
  }
  // 止める手(ミスの記録 N8): 帯ごとに「止める/流す」ボタンを足す。ボタンがある時だけ、ずっと流す(.is-loop)
  function pauseBtn(run) {
    var box = run.parentNode;
    if (!box || run.hasAttribute('data-mq')) return;
    run.setAttribute('data-mq', '1');
    if (Number(run.getAttribute('data-px')) === 0) return; // 止まっている帯には要らない
    var b = d.createElement('button');
    b.type = 'button';
    b.className = 'k-mq-pause';
    var show = function () { var off = run.classList.contains('is-off'); b.textContent = off ? '\u25b6' : '\u275a\u275a'; b.setAttribute('aria-label', off ? '\u6d41\u3059' : '\u6b62\u3081\u308b'); b.setAttribute('aria-pressed', off ? 'true' : 'false'); };
    b.addEventListener('click', function () { run.classList.toggle('is-off'); show(); });
    show();
    box.appendChild(b);
    run.classList.add('is-loop');
  }
  var list = d.querySelectorAll('.k-marquee-run');
  function all() { for (var i = 0; i < list.length; i++) fit(list[i]); }
  function inCopy(el) { var p = el.parentNode; return !!(p && p.closest && p.closest('[inert],[aria-hidden="true"]')); } // 流れる帯の写しの中
  for (var j = 0; j < list.length; j++) if (!inCopy(list[j])) pauseBtn(list[j]);
  all();
  var tm = 0;
  w.addEventListener('resize', function () { w.clearTimeout(tm); tm = w.setTimeout(all, 150); }); // スマホの向きの切りかえ・幅の変更
  w.addEventListener('load', all); // 絵が読みこまれて長さが変わった時
})();
