// Genera una vista HTML del archivo .xlsx QUE PRODUJO EL SISTEMA, para
// poder mostrar sus dos hojas dentro del video (el navegador no abre
// .xlsx por sí solo y no hay Excel instalado en este equipo).
//
// NO es una pantalla de la aplicación y así queda rotulado en el propio
// HTML: es un visor del archivo descargado, con su contenido tal cual.
//   node demo-video/preview-excel.mjs <ruta.xlsx> <salida.html>
import ExcelJS from 'exceljs';
import fs from 'node:fs';
import path from 'node:path';

const entrada = process.argv[2];
const salida = process.argv[3] || entrada.replace(/\.xlsx$/i, '.html');
const MAX_FILAS = 400;

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(entrada);

function esc(v) {
  if (v === null || v === undefined) return '';
  const s = (typeof v === 'object' && v.text) ? v.text : String(v);
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

let hojas = '';
let pestanas = '';
wb.worksheets.forEach((ws, idx) => {
  pestanas += `<button class="tab${idx === 0 ? ' on' : ''}" data-h="h${idx}">${esc(ws.name)}</button>`;
  let filas = '';
  let n = 0;
  ws.eachRow({ includeEmpty: false }, (row, i) => {
    n++;
    if (n > MAX_FILAS) return;
    const celdas = [];
    const vals = row.values.slice(1);
    for (let c = 0; c < Math.max(vals.length, 1); c++) celdas.push(`<td>${esc(vals[c])}</td>`);
    const clase = i <= 2 ? ' class="tit"' : (i === 4 ? ' class="cab"' : '');
    filas += `<tr${clase}><th class="num">${i}</th>${celdas.join('')}</tr>`;
  });
  const recorte = ws.rowCount > MAX_FILAS
    ? `<p class="corte">Se muestran las primeras ${MAX_FILAS} filas de ${ws.rowCount}.</p>` : '';
  hojas += `<section id="h${idx}" class="hoja${idx === 0 ? ' on' : ''}">
    <table>${filas}</table>${recorte}</section>`;
});

const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(path.basename(entrada))}</title>
<style>
  :root{color-scheme:light}
  *{box-sizing:border-box}
  body{margin:0;font-family:"Segoe UI",system-ui,sans-serif;background:#f3f4f6;color:#111827}
  header{background:#1f2937;color:#fff;padding:14px 16px}
  header .r{display:inline-block;background:#f97316;color:#111827;font-weight:800;
    font-size:12px;letter-spacing:.08em;text-transform:uppercase;padding:4px 10px;border-radius:999px}
  header h1{font-size:17px;margin:10px 0 2px;word-break:break-all}
  header p{margin:0;font-size:13px;color:#d1d5db}
  .tabs{display:flex;gap:6px;padding:10px 12px;background:#e5e7eb;position:sticky;top:0;z-index:2;flex-wrap:wrap}
  .tab{border:1px solid #9ca3af;background:#fff;border-radius:8px 8px 0 0;padding:9px 14px;
    font-size:14px;font-weight:700;cursor:pointer;color:#374151}
  .tab.on{background:#047857;border-color:#047857;color:#fff}
  .hoja{display:none;padding:10px}
  .hoja.on{display:block}
  table{border-collapse:collapse;width:100%;background:#fff;font-size:12.5px}
  td,th{border:1px solid #d1d5db;padding:5px 7px;text-align:left;vertical-align:top}
  th.num{background:#f3f4f6;color:#6b7280;font-weight:600;width:38px;text-align:right;font-size:11px}
  tr.tit td{font-weight:800;color:#92400e;font-size:14px;border:0}
  tr.cab td{background:#b45309;color:#fff;font-weight:800}
  #h1 tr.cab td{background:#047857}
  .corte{font-size:12px;color:#6b7280;padding:8px 2px}
</style></head>
<body>
<header>
  <span class="r">Archivo generado por el sistema</span>
  <h1>${esc(path.basename(entrada))}</h1>
  <p>Vista del contenido del archivo descargado. No es una pantalla de la aplicación.</p>
</header>
<nav class="tabs">${pestanas}</nav>
${hojas}
<script>
document.querySelectorAll('.tab').forEach(function (b) {
  b.addEventListener('click', function () {
    document.querySelectorAll('.tab').forEach(function (x) { x.classList.remove('on'); });
    document.querySelectorAll('.hoja').forEach(function (x) { x.classList.remove('on'); });
    b.classList.add('on');
    document.getElementById(b.dataset.h).classList.add('on');
    window.scrollTo(0, 0);
  });
});
</script>
</body></html>`;

fs.mkdirSync(path.dirname(salida), { recursive: true });
fs.writeFileSync(salida, html, 'utf8');
console.log('HOJAS: ' + wb.worksheets.map((w) => w.name + ' (' + w.rowCount + ' filas)').join(' | '));
console.log('VISTA: ' + path.resolve(salida));
