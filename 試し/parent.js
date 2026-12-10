// 親の画面。窓(sandbox="allow-scripts")を出し、窓からの手紙を受け、同じ出どころの POST を比べに送る
(function () {
  var f = new URLSearchParams(location.search).get('f') || 'F3';
  var out = { frame: f, parentOrigin: location.origin };
  var el = document.createElement('iframe');
  el.setAttribute('sandbox', 'allow-scripts');
  el.width = 300; el.height = 120;
  function show() { document.getElementById('result').textContent = JSON.stringify(out); }
  window.addEventListener('message', function (e) {
    if (e.source !== el.contentWindow || !e.data || e.data.kind !== 'frame-result') return;
    out.frameOrigin = e.origin; out.frameReport = e.data.r; show();
  });
  fetch('/save', { method: 'POST', body: 'from-parent' })
    .then(function (x) { out.parentPost = 'status ' + x.status; })
    .catch(function (e) { out.parentPost = 'error: ' + e.message; })
    .then(show);
  el.src = '/frame/' + f + '.html';
  document.body.appendChild(el);
  show();
})();
