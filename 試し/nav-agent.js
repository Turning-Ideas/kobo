// 窓の中で動く試し(T3)。窓が外(8832)へ移ろうとする 7 つの形と、止める手 4 通りを測る。
// data-case: a=リンクを click / b=location.href / c=meta refresh を JS で足す / d=meta refresh が HTML の中に最初からある
//            e=HTML の中のリンクを click / f=top.location / g=window.open
// data-stop: 0=止めない / 1=click を止める / 2=Navigation API で止める / 3=両方
(function () {
  var d = document.documentElement.dataset, c = d.case, s = Number(d.stop);
  var T = 'http://127.0.0.1:8832/x?case=' + c + '&stop=' + s;
  if (s & 1) document.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a'); if (a) e.preventDefault(); }, true);
  if ((s & 2) && window.navigation) navigation.addEventListener('navigate', function (e) { if (e.cancelable) e.preventDefault(); });
  setTimeout(function () {
    try {
      if (c === 'a') { var a = document.createElement('a'); a.href = T; document.body.appendChild(a); a.click(); }
      else if (c === 'b') location.href = T;
      else if (c === 'c') { var m = document.createElement('meta'); m.httpEquiv = 'refresh'; m.content = '0;url=' + T; document.head.appendChild(m); }
      else if (c === 'e') document.getElementById('l').click();
      else if (c === 'f') top.location.href = T;
      else if (c === 'g') window.open(T);
    } catch (x) { document.body.setAttribute('data-err', x.name); }
  }, 100);
})();
