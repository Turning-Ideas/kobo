// 窓の中で動く試し(T1)。窓(出どころ null)の中で、絵を直接読む・親から手紙で受けて blob:/data: で出す、を測る。
(function () {
  var r = { ran: true, origin: location.origin, viol: [] };
  document.addEventListener('securitypolicyviolation', function (e) { r.viol.push(e.violatedDirective + ' <- ' + (e.blockedURI || '')); });
  function show(label, url) {
    return new Promise(function (ok) {
      var i = new Image(), done = false;
      function end(v) { if (!done) { done = true; r[label] = v; ok(); } }
      i.onload = function () { end('出た naturalWidth=' + i.naturalWidth); };
      i.onerror = function () { end('出ない(error)'); };
      setTimeout(function () { end('出ない(時間切れ)'); }, 1500);
      i.src = url; document.body.appendChild(i);
    });
  }
  var direct = show('直接 <img src="/t/one.png">', '/t/one.png');
  addEventListener('message', function (e) {
    var m = e.data;
    if (e.source !== parent || !m || m.kind !== 'img') return;
    var jobs = [direct];
    try { jobs.push(show('ArrayBuffer → blob: → img', URL.createObjectURL(new Blob([m.buf], { type: 'image/png' })))); } catch (x) { r.buf = 'error:' + x.name; }
    try { jobs.push(show('Blob(そのまま) → blob: → img', URL.createObjectURL(m.blob))); } catch (x) { r.blob = 'error:' + x.name; }
    jobs.push(show('data: URL → img', m.dataUrl));
    Promise.all(jobs).then(function () { parent.postMessage({ kind: 'frame-result', r: r }, e.origin); });
  });
})();
