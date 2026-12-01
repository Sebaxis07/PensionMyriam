// Captura, a tamaño legible, los DOCUMENTOS QUE GENERÓ EL SISTEMA
// (pre-factura PDF y planilla Excel) y arma con ellos un anexo en video
// de 1920x1080 para pegar al final del Caso 2.
//
// Dentro del celular esos documentos salen ilegibles por el ancho de la
// pantalla; acá se abren en una ventana grande. Son los mismos archivos
// descargados desde la aplicación, no una pantalla inventada.
//
//   node demo-video/anexo-documentos.mjs <carpetaSalidas> <anexo.mp4>
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const SALIDAS = process.argv[2] || 'demo-video/salidas/caso2';
const DESTINO = process.argv[3] || 'demo-video/anexo-documentos.mp4';
const DIR = path.join(SALIDAS, 'anexo');
const FFMPEG = resolverFfmpeg();

function resolverFfmpeg() {
  const base = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
  try {
    const d = fs.readdirSync(base).find((x) => x.startsWith('Gyan.FFmpeg'));
    const sub = fs.readdirSync(path.join(base, d)).find((x) => x.startsWith('ffmpeg-'));
    return path.join(base, d, sub, 'bin', 'ffmpeg.exe');
  } catch { return 'ffmpeg'; }
}

const aUrl = (p) => 'file:///' + path.resolve(p).split(path.sep).join('/');

const pdf = fs.readdirSync(SALIDAS).find((f) => f.toLowerCase().endsWith('.pdf'));
const vista = fs.readdirSync(SALIDAS).find((f) => f === 'vista-excel.html');
if (!pdf) throw new Error('no encontré el PDF en ' + SALIDAS);

fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });

const browser = await chromium.launch({ channel: 'msedge', headless: false, args: ['--hide-scrollbars'] });
// Ventana con proporción de hoja A4 para que `page-fit` muestre la
// página entera; después cada página se parte en dos mitades para que
// la letra se lea en el video.
// Ventana alta: el visor de Edge muestra la hoja completa y legible, y
// cada recorte se toma con `clip` para no depender del zoom del visor.
const ctx = await browser.newContext({
  ignoreHTTPSErrors: true,
  // deviceScaleFactor 1 a propósito: con 2 el visor de PDF de Edge
  // dibuja la hoja al doble de tamaño y la recorta por la derecha.
  // Con esta ventana entran las dos páginas completas de la hoja.
  viewport: { width: 1000, height: 1450 },
  deviceScaleFactor: 1,
  locale: 'es-CL',
});
const page = await ctx.newPage();
const laminas = [];

await page.goto(aUrl(path.join(SALIDAS, pdf)), { waitUntil: 'load' });
await page.waitForTimeout(8000);

// Una sola captura con el documento entero y luego bandas
// proporcionales: así el recorte no depende de coordenadas frágiles.
const fPdf = path.join(DIR, 'pdf-completo.png');
await page.screenshot({ path: fPdf });

const bandas = [
  { alto: 0.335, desde: 0.031, seg: 7,
    titulo: 'Pre-factura PDF generada por el sistema',
    pie: 'Empresa contratista, dotación pactada, tarifa diaria y liquidación del contrato completo.' },
  { alto: 0.372, desde: 0.366, seg: 7,
    titulo: 'Pre-factura PDF · auditoría y detalle por trabajador',
    pie: 'Auditoría de variaciones (fecha, diferencia, motivo, supervisor) y asistencia de cada persona.' },
  { alto: 0.234, desde: 0.766, seg: 6,
    titulo: 'Pre-factura PDF · firmas y protección de datos',
    pie: 'Líneas de firma de la pensión y de la empresa, y cláusula de la Ley N.º 21.719.' },
];
for (const b of bandas) {
  laminas.push({
    archivo: fPdf, segundos: b.seg, titulo: b.titulo, pie: b.pie,
    banda: 'crop=iw:(' + b.alto + '*ih):0:(' + b.desde + '*ih),',
  });
}

console.log('láminas del PDF: ' + laminas.length);

// --- Planilla Excel, sus dos hojas ----------------------------------
// Ventana apaisada: la planilla es ancha y de pocas filas visibles.
const ctxExcel = await browser.newContext({
  ignoreHTTPSErrors: true,
  viewport: { width: 1600, height: 900 },
  deviceScaleFactor: 2,
  locale: 'es-CL',
});
if (vista) {
  const page = await ctxExcel.newPage();
  await page.goto(aUrl(path.join(SALIDAS, vista)), { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  let f = path.join(DIR, 'excel-h1.png');
  await page.screenshot({ path: f });
  laminas.push({
    archivo: f, segundos: 6,
    titulo: 'Planilla Excel · hoja 1: Libro de Consumos',
    pie: 'Una fila por ración entregada: fecha y hora, trabajador y tipo de servicio.',
  });

  await page.getByRole('button', { name: /auditoría de descuadres/i }).click();
  await page.waitForTimeout(2000);
  f = path.join(DIR, 'excel-h2.png');
  await page.screenshot({ path: f });
  laminas.push({
    archivo: f, segundos: 7,
    titulo: 'Planilla Excel · hoja 2: Auditoría de Descuadres',
    pie: 'Fecha, dotación pactada, raciones servidas, diferencia, motivo y supervisor que autorizó.',
  });
  console.log('láminas Excel (2 hojas)');
}

await ctx.close();
await ctxExcel.close();
await browser.close();

// --- Montaje del anexo ----------------------------------------------
const FUENTE_BOLD = 'C\\:/Windows/Fonts/segoeuib.ttf';
const FUENTE_REG = 'C\\:/Windows/Fonts/segoeui.ttf';
const dirTxt = path.join(DIR, 'textos');
fs.mkdirSync(dirTxt, { recursive: true });

const entradas = [];
const partes = [];
laminas.forEach((l, i) => {
  entradas.push('-loop', '1', '-t', String(l.segundos), '-i', l.archivo);
  const ft = (nombre, txt) => {
    const f = path.join(dirTxt, nombre);
    fs.writeFileSync(f, txt, 'utf8');
    return path.resolve(f).split(path.sep).join('/').replace(':', '\\:');
  };
    partes.push(
    `[${i}:v]${l.banda || ''}scale=w=1640:h=890:force_original_aspect_ratio=decrease:flags=lanczos,`
    + `pad=1920:1080:(ow-iw)/2:140+(890-ih)/2:color=0x0F1115,`
    + `drawtext=fontfile='${FUENTE_BOLD}':textfile='${ft('t' + i + '.txt', l.titulo)}'`
    + `:x=(w-text_w)/2:y=48:fontsize=42:fontcolor=white,`
    + `drawtext=fontfile='${FUENTE_REG}':textfile='${ft('p' + i + '.txt', l.pie)}'`
    + `:x=(w-text_w)/2:y=104:fontsize=27:fontcolor=0xBFC4CC,`
    + `drawtext=fontfile='${FUENTE_REG}':textfile='${ft('m' + i + '.txt', 'Documento generado por el sistema · datos de demostración ficticios')}'`
    + `:x=(w-text_w)/2:y=1048:fontsize=22:fontcolor=0x8A8F98,`
    + `fps=25,format=yuv420p[v${i}]`
  );
});
const cadena = partes.join(';') + ';'
  + laminas.map((_, i) => `[v${i}]`).join('') + `concat=n=${laminas.length}:v=1:a=0[v]`;

const scriptFiltro = path.join(dirTxt, 'filtro.txt');
fs.writeFileSync(scriptFiltro, cadena, 'utf8');

execFileSync(FFMPEG, [
  '-y', ...entradas,
  '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
  '-/filter_complex', scriptFiltro,
  '-map', '[v]', '-map', String(laminas.length) + ':a',
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-shortest', '-movflags', '+faststart',
  DESTINO,
], { stdio: ['ignore', 'ignore', 'inherit'] });

console.log('ANEXO: ' + path.resolve(DESTINO) + ' (' + laminas.reduce((s, l) => s + l.segundos, 0) + ' s)');
