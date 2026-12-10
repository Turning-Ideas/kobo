window.__v = [];
document.addEventListener('securitypolicyviolation', function (e) {
  window.__v.push(e.violatedDirective + ' <- ' + (e.blockedURI || '').split('/').pop());
});
