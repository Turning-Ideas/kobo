// トグル(ひらく箱。第 4 版 11 章)。.k-tg の 1 つ目の子を押す所に、残りを開く中身にする。JS が無い時は全部開いて見える。
// data-hover = 乗せると開く(キーと指は押して開く)・data-open = 初めに開く・data-out = 外を押すと閉じる。
// ふつうの script(defer)。外へ通信しない・innerHTML・eval は使わない。
(function () {
  var d = document;
  if (d.documentElement.hasAttribute('data-still')) return; // 編集の窓では入れない
  var n = 0;
  function setup(tg) {
    if (tg.hasAttribute('data-k-tg') || tg.children.length < 2) return;
    var p = tg.parentNode;
    if (p && p.closest && p.closest('[inert],[aria-hidden="true"]')) return; // 流れる帯の写しの中では動かさない
    tg.setAttribute('data-k-tg', '1');
    var btn = tg.children[0];
    var body = d.createElement('div');
    body.className = 'k-tg-body';
    var inn = d.createElement('div');
    inn.className = 'k-tg-in';
    while (tg.children.length > 1) inn.appendChild(tg.children[1]);
    body.appendChild(inn);
    tg.appendChild(body);
    body.id = 'k-tg-' + (++n);
    btn.classList.add('k-tg-btn');
    if (btn.tagName !== 'BUTTON' && btn.tagName !== 'A') { btn.setAttribute('role', 'button'); btn.setAttribute('tabindex', '0'); }
    btn.setAttribute('aria-controls', body.id);
    function set(open) {
      tg.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) inn.removeAttribute('inert'); else inn.setAttribute('inert', ''); // 閉じた中身には、キーで入らない
    }
    set(tg.getAttribute('data-open') === '1');
    btn.addEventListener('click', function (e) {
      if (btn.tagName === 'A') e.preventDefault();
      set(!tg.classList.contains('is-open'));
    });
    btn.addEventListener('keydown', function (e) {
      if (btn.getAttribute('role') === 'button' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); set(!tg.classList.contains('is-open')); }
    });
    if (tg.getAttribute('data-hover') === '1') {
      tg.addEventListener('mouseenter', function () { set(true); });
      tg.addEventListener('mouseleave', function () { set(false); });
    }
    if (tg.getAttribute('data-out') === '1') {
      d.addEventListener('click', function (e) { if (!tg.contains(e.target)) set(false); });
    }
  }
  var list = d.querySelectorAll('.k-tg');
  for (var i = 0; i < list.length; i++) setup(list[i]);
})();
