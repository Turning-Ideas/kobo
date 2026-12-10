// 窓の中で動く試しの JS(出どころ null の中で何ができるかを測る)
(function () {
  var viol = [];
  document.addEventListener('securitypolicyviolation', function (e) { viol.push(e.violatedDirective + ' <- ' + (e.blockedURI || '')); });
  var r = { ran: true, origin: location.origin, selfOrigin: String(self.origin) };
  function col(id) { return getComputedStyle(document.getElementById(id)).color; }
  try { var s = new CSSStyleSheet(); s.replaceSync('#target{color:rgb(10,20,30)}'); document.adoptedStyleSheets = [s]; r.adopted = col('target') === 'rgb(10, 20, 30)'; }
  catch (e) { r.adopted = 'error:' + e.name; }
  try { var st = document.createElement('style'); st.textContent = '#t2{color:rgb(40,50,60)}'; document.head.appendChild(st); r.styleElement = col('t2') === 'rgb(40, 50, 60)'; }
  catch (e) { r.styleElement = 'error:' + e.name; }
  try { document.getElementById('t3').style.color = 'rgb(70,80,90)'; r.elStyleJs = col('t3') === 'rgb(70, 80, 90)'; }
  catch (e) { r.elStyleJs = 'error:' + e.name; }
  try { document.getElementById('t4').setAttribute('style', 'color:rgb(1,2,3)'); r.setAttrStyle = col('t4') === 'rgb(1, 2, 3)'; }
  catch (e) { r.setAttrStyle = 'error:' + e.name; }
  function post(mode) {
    return fetch('/save', { method: 'POST', body: 'from-frame', mode: mode })
      .then(function (x) { return 'status ' + x.status + ' (' + x.type + ')'; })
      .catch(function (e) { return 'error: ' + e.message; });
  }
  Promise.all([post('cors'), post('no-cors')]).then(function (p) {
    r.postCors = p[0]; r.postNoCors = p[1]; r.violations = viol;
    parent.postMessage({ kind: 'frame-result', r: r }, '*');
  });
})();
