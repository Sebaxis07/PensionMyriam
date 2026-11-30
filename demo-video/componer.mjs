// Compone el video final: toma el .webm vertical que grabó Playwright
// (vista celular) y lo monta en un lienzo de 1920x1080, con un panel a
// la derecha donde se queman el título de escena y los subtítulos.
//
//   node demo-video/componer.mjs <bruto.webm> <guion.json> <salida.mp4> [desfase] [velocidad]
// `velocidad` >1 acelera el recorrido (los subtítulos se reescalan igual).
//
// Los textos se pasan a ffmpeg con `textfile=` (un .txt por línea), así
// no hay que escapar comas, dos puntos ni tildes.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const FFMPEG = process.env.FFMPEG || resolverFfmpeg();
const FUENTE_BOLD = 'C\\:/Windows/Fonts/segoeuib.ttf';
const FUENTE_SEMI = 'C\\:/Windows/Fonts/seguisb.ttf';
const FUENTE_REG = 'C\\:/Windows/Fonts/segoeui.ttf';

const LIENZO_W = 1920, LIENZO_H = 1080, FPS = 25;
const CEL_H = 1000, CEL_X = 120, CEL_Y = 40;
const PANEL_X = 700, PANEL_W = 1140;

function resolverFfmpeg() {
  const base = path.join(process.env.LOCALAPPDATA || '',
    'Microsoft', 'WinGet', 'Packages');
  try {
    const dir = fs.readdirSync(base).find((d) => d.startsWith('Gyan.FFmpeg'));
    if (dir) {
      const sub = fs.readdirSync(path.join(base, dir)).find((d) => d.startsWith('ffmpeg-'));
      if (sub) return path.join(base, dir, sub, 'bin', 'ffmpeg.exe');
    }
  } catch { /* se intenta con el del PATH */ }
  return 'ffmpeg';
}

function duracion(archivo) {
  const probe = FFMPEG.replace(/ffmpeg(\.exe)?$/i, (m) => m.replace('ffmpeg', 'ffprobe'));
  const out = execFileSync(probe, ['-v', 'error', '-show_entries', 'format=duration',
    '-of', 'default=nk=1:nw=1', archivo], { encoding: 'utf8' });
  return parseFloat(out.trim());
}

/** Corta el texto en líneas de a lo más `ancho` caracteres. */
function envolver(texto, ancho) {
  const palabras = String(texto).split(/\s+/).filter(Boolean);
  const lineas = [];
  let actual = '';
  for (const p of palabras) {
    if (!actual) actual = p;
    else if ((actual + ' ' + p).length <= ancho) actual += ' ' + p;
    else { lineas.push(actual); actual = p; }
  }
  if (actual) lineas.push(actual);
  return lineas.join('\n');
}

export function construirTramos(guion, duracionTotal, desfase = 0) {
  const subs = [];
  const titulos = [];
  for (const e of guion) {
    const t = Math.max(0, e.ms / 1000 + desfase);
    if (e.tipo === 'sub') subs.push({ t, texto: e.texto || '' });
    else if (e.tipo === 'titulo') {
      titulos.push({ t, clave: e.clave || '', titulo: e.titulo || '', texto: e.texto || '' });
      subs.push({ t, texto: '' });
    }
  }
  const cerrar = (arr) => arr.map((x, i) => ({
    ...x, hasta: i + 1 < arr.length ? arr[i + 1].t : duracionTotal,
  })).filter((x) => x.hasta - x.t > 0.25);
  return { subs: cerrar(subs).filter((s) => s.texto), titulos: cerrar(titulos) };
}

function main() {
  const [bruto, guionJson, salida, desfaseArg, velArg] = process.argv.slice(2);
  if (!bruto || !guionJson || !salida) {
    console.error('uso: node demo-video/componer.mjs <bruto.webm> <guion.json> <salida.mp4> [desfase]');
    process.exit(1);
  }
  const desfase = parseFloat(desfaseArg || '0');
  const vel = Math.max(0.25, parseFloat(velArg || '1'));
  const durBruto = duracion(bruto);
  const dur = durBruto / vel;
  const guion = JSON.parse(fs.readFileSync(guionJson, 'utf8'))
    .map((e) => ({ ...e, ms: e.ms / vel }));
  const { subs, titulos } = construirTramos(guion, dur, desfase / vel);

  const dirTxt = path.join(path.dirname(salida), 'textos-' + path.basename(salida, '.mp4'));
  fs.rmSync(dirTxt, { recursive: true, force: true });
  fs.mkdirSync(dirTxt, { recursive: true });

  const filtros = [];
  const rutaTxt = (nombre, contenido) => {
    const f = path.join(dirTxt, nombre);
    fs.writeFileSync(f, contenido, 'utf8');
    return path.resolve(f).split(path.sep).join('/').replace(':', '\\:');
  };

  const dibujar = ({ archivo, texto, x, y, size, color, fuente, interlinea = 14 }) => {
    const f = rutaTxt(archivo, texto);
    return `drawtext=fontfile='${fuente}':textfile='${f}':x=${x}:y=${y}`
      + `:fontsize=${size}:fontcolor=${color}:line_spacing=${interlinea}`;
  };

  // Encabezado fijo del panel
  filtros.push(dibujar({
    archivo: 'marca.txt', texto: 'PENSIÓN SEÑORA MIRIAM',
    x: PANEL_X, y: 72, size: 30, color: '0xF97316', fuente: FUENTE_BOLD,
  }));
  filtros.push(dibujar({
    archivo: 'pie.txt',
    texto: 'Recorrido sobre la aplicación real · Datos de demostración ficticios',
    x: PANEL_X, y: 1000, size: 25, color: '0x8A8F98', fuente: FUENTE_REG,
  }));

  titulos.forEach((tt, i) => {
    const cond = `:enable='between(t,${tt.t.toFixed(2)},${tt.hasta.toFixed(2)})'`;
    filtros.push(dibujar({
      archivo: `k${i}.txt`, texto: tt.clave.toUpperCase(),
      x: PANEL_X, y: 175, size: 34, color: '0xFDBA74', fuente: FUENTE_BOLD,
    }) + cond);
    filtros.push(dibujar({
      archivo: `t${i}.txt`, texto: envolver(tt.titulo, 24),
      x: PANEL_X, y: 228, size: 54, color: 'white', fuente: FUENTE_BOLD, interlinea: 12,
    }) + cond);
    if (tt.texto) {
      filtros.push(dibujar({
        archivo: `s${i}.txt`, texto: envolver(tt.texto, 46),
        x: PANEL_X, y: 412, size: 32, color: '0xBFC4CC', fuente: FUENTE_REG, interlinea: 10,
      }) + cond);
    }
  });

  subs.forEach((s, i) => {
    filtros.push(dibujar({
      archivo: `v${i}.txt`, texto: envolver(s.texto, 40),
      x: PANEL_X, y: 536, size: 44, color: 'white', fuente: FUENTE_SEMI, interlinea: 16,
    }) + `:enable='between(t,${s.t.toFixed(2)},${s.hasta.toFixed(2)})'`);
  });

  const cadena = [
    `color=c=0x0F1115:s=${LIENZO_W}x${LIENZO_H}:r=${FPS}:d=${dur.toFixed(2)}[bg]`,
    `[0:v]setpts=PTS/${vel},fps=${FPS},scale=-2:${CEL_H}[cel]`,
    `[bg][cel]overlay=x=${CEL_X}:y=${CEL_Y}:shortest=1[v0]`,
    `[v0]${filtros.join(',')}[v]`,
  ].join(';');

  const guionFiltro = path.join(dirTxt, 'filtro.txt');
  fs.writeFileSync(guionFiltro, cadena, 'utf8');

  fs.mkdirSync(path.dirname(salida), { recursive: true });
  const args = [
    '-y', '-i', bruto,
    '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
    '-/filter_complex', guionFiltro,
    '-map', '[v]', '-map', '1:a',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-shortest', '-movflags', '+faststart',
    salida,
  ];
  console.log('bruto: ' + durBruto.toFixed(1) + ' s · final: ' + dur.toFixed(1) + ' s · subtítulos: ' + subs.length + ' · escenas: ' + titulos.length);
  execFileSync(FFMPEG, args, { stdio: 'inherit' });
  console.log('LISTO: ' + path.resolve(salida));
}

if (import.meta.url === 'file:///' + process.argv[1].split(path.sep).join('/')) main();
