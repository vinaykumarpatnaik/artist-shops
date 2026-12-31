// Runs before the page is drawn, so nobody sees the wrong colors flash by.
// The visitor's own choice wins. Without one, the device decides, and keeps deciding if it changes later.
(function () {
  var root = document.documentElement, device = matchMedia('(prefers-color-scheme: dark)');
  function saved() { try { var t = localStorage.getItem('theme'); return t === 'dark' || t === 'light' ? t : null; } catch (e) { return null; } }
  function show() { root.dataset.theme = saved() || (device.matches ? 'dark' : 'light'); }
  show();
  if (device.addEventListener) device.addEventListener('change', show);
})();
