/* Capa visual para el video explicativo, inyectada con page.addInitScript.
   NO toca el código de la aplicación: solo agrega al <body> un cursor
   falso que sigue al mouse, un efecto de clic y un resaltador.
   Los subtítulos y los títulos de escena NO van acá: en vista celular
   taparían la pantalla, así que se queman después con ffmpeg en el
   panel lateral del lienzo de 1920x1080. */
(function () {
  if (window.__demoOverlay) return;

  var CSS = [
    '#demo-cursor{position:fixed;left:-200px;top:-200px;width:34px;height:34px;',
    'z-index:2147483646;pointer-events:none;will-change:left,top}',
    '#demo-cursor svg{filter:drop-shadow(0 3px 5px rgba(0,0,0,.6))}',
    '.demo-ripple{position:fixed;z-index:2147483645;pointer-events:none;border-radius:50%;',
    'border:5px solid #f97316;background:rgba(249,115,22,.25);',
    'animation:demoRipple .62s ease-out forwards}',
    '@keyframes demoRipple{0%{width:14px;height:14px;margin-left:-7px;margin-top:-7px;opacity:1}',
    '100%{width:140px;height:140px;margin-left:-70px;margin-top:-70px;opacity:0}}',
    '.demo-foco{outline:5px solid #f97316 !important;outline-offset:3px !important;',
    'box-shadow:0 0 0 10px rgba(249,115,22,.28) !important;border-radius:12px !important}'
  ].join('');

  function montar() {
    if (document.getElementById('demo-cursor')) return;
    if (!document.body) return;

    var st = document.createElement('style');
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);

    var cur = document.createElement('div');
    cur.id = 'demo-cursor';
    cur.innerHTML = '<svg width="34" height="34" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">'
      + '<path d="M4 2 L4 22 L9.2 17.2 L12.6 25 L16.4 23.3 L13 15.6 L20 15.2 Z" '
      + 'fill="#111827" stroke="#ffffff" stroke-width="1.9"/></svg>';
    document.body.appendChild(cur);

    document.addEventListener('mousemove', function (e) {
      cur.style.left = e.clientX + 'px';
      cur.style.top = e.clientY + 'px';
    }, true);

    document.addEventListener('mousedown', function (e) {
      var r = document.createElement('div');
      r.className = 'demo-ripple';
      r.style.left = e.clientX + 'px';
      r.style.top = e.clientY + 'px';
      document.body.appendChild(r);
      setTimeout(function () { r.remove(); }, 700);
    }, true);
  }

  window.__demoOverlay = { montar: montar };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', montar);
  } else {
    montar();
  }
})();
