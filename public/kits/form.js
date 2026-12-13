// フォームと検索(第 4 版 11 章)。送らない: 押すと、必須の空きを知らせ、全部入っていれば「送信後の文」を出すだけ。
// 外へ通信する命令は 1 つも使わない・innerHTML・eval は使わない。ふつうの script(defer)。
(function () {
  var d = document;
  if (d.documentElement.hasAttribute('data-still')) return; // 編集の窓では入れない
  var MSG = '\u5165\u529b\u3057\u3066\u304f\u3060\u3055\u3044'; // 入力してください
  function empty(box) {
    var list = box.querySelectorAll('input,textarea,select');
    if (!list.length) return false;
    var t = list[0].type;
    if (t === 'radio' || t === 'checkbox') {
      for (var i = 0; i < list.length; i++) if (list[i].checked) return false;
      return true;
    }
    if (t === 'file') return !list[0].files || list[0].files.length === 0;
    return String(list[0].value || '').trim() === '';
  }
  function setup(f) {
    var msg = f.querySelector('.k-form-msg');
    // 送らない(書き出しの札も form-action 'none')。送信ボタンを押した時・入力の中で Enter の時に確かめる(下見の窓のように送信そのものが止められていても動く)
    f.addEventListener('click', function (e) { var t = e.target.closest ? e.target.closest('button[type=submit]') : null; if (t && f.contains(t)) { e.preventDefault(); check(); } });
    f.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'radio' && e.target.type !== 'file') { e.preventDefault(); check(); } });
    f.addEventListener('submit', function (e) { e.preventDefault(); check(); });
    function check() {
      var first = null;
      var boxes = f.querySelectorAll('[data-req]');
      for (var i = 0; i < boxes.length; i++) {
        var err = boxes[i].querySelector('.fld-err');
        var ng = empty(boxes[i]);
        var inp = boxes[i].querySelector('input,textarea,select');
        if (err) { err.hidden = !ng; if (ng && !err.textContent) err.textContent = MSG; }
        if (inp) inp.setAttribute('aria-invalid', ng ? 'true' : 'false');
        if (ng && !first) first = inp;
      }
      if (first) { if (msg) msg.hidden = true; first.focus(); return; }
      if (msg) { msg.hidden = false; msg.setAttribute('tabindex', '-1'); msg.focus(); }
    }
  }
  var forms = d.querySelectorAll('form[data-k-form]');
  for (var i = 0; i < forms.length; i++) setup(forms[i]);
  // 検索: data-k-search に書いた飛び先の名前の物の、子を字で絞りこむ
  var ss = d.querySelectorAll('input[data-k-search]');
  for (var j = 0; j < ss.length; j++) (function (inp) {
    var id = inp.getAttribute('data-k-search');
    if (!/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(id)) return;
    inp.addEventListener('input', function () {
      var t = d.getElementById(id);
      if (!t) return;
      var q = String(inp.value || '').trim().toLowerCase();
      for (var k = 0; k < t.children.length; k++) {
        var c = t.children[k];
        c.hidden = q !== '' && String(c.textContent || '').toLowerCase().indexOf(q) < 0;
      }
    });
  })(ss[j]);
})();
