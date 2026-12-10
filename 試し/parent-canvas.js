// 親の画面(追加の試し)。?frame= の窓(sandbox="allow-scripts")を出し、絵を読んで手紙で渡し、窓からの返事を受ける
(function () {
  var f = new URLSearchParams(location.search).get('frame') || '/frame/canvas.html';
  if (!/^(http:\/\/127\.0\.0\.1:8831)?\/frame\/[a-z-]+\.html(\?[a-z0-9=&]*)?$/.test(f)) { document.getElementById('result').textContent = 'bad frame'; return; }
  var out = { parentOrigin: location.origin, frameUrl: f, got: null };
  var el = document.createElement('iframe');
  el.setAttribute('sandbox', 'allow-scripts');
  el.width = 300; el.height = 120;
  function show() { document.getElementById('result').textContent = JSON.stringify(out); }
  window.addEventListener('message', function (e) {
    if (e.source !== el.contentWindow || !e.data || e.data.kind !== 'frame-result') return;
    out.frameOrigin = e.origin; out.got = e.data.r; show();
  });
  fetch('/t/one.png').then(function (x) { return x.blob(); }).then(function (blob) {
    return Promise.all([blob.arrayBuffer(), new Promise(function (ok) { var fr = new FileReader(); fr.onload = function () { ok(fr.result); }; fr.readAsDataURL(blob); })]).then(function (a) {
      el.addEventListener('load', function () { el.contentWindow.postMessage({ kind: 'img', buf: a[0], blob: blob, dataUrl: a[1] }, '*'); });
      el.src = f; document.body.appendChild(el);
    });
  }).catch(function (e) { out.error = String(e); show(); });
  show();
})();
