(function () {
  window.__plain = true;
  var js = document.getElementById('js');
  if (js) js.style.color = 'rgb(7,8,9)';
  window.addEventListener('load', function () {
    setTimeout(function () {
      var r = { plain: true, mod: window.__mod === true, jsStyle: getComputedStyle(js).color, innerWidth: window.innerWidth, violations: window.__v || null };
      document.getElementById('result').textContent = JSON.stringify(r);
    }, 200);
  });
})();
