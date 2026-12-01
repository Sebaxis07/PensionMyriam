// Une varios MP4 en uno solo y, si se pide, antepone una tarjeta de
// título a cada tramo. Todos los tramos se reencodifican con los mismos
// parámetros, así el concat no se rompe.
//
//   node demo-video/unir.mjs <salida.mp4> <a.mp4> [b.mp4 ...]
//   node demo-video/unir.mjs --combinado <salida.mp4>
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const FUENTE_BOLD = 'C\\:/Windows/Fonts/segoeuib.ttf';
const FUENTE_REG = 'C\\:/Windows/Fonts/segoeui.ttf';
const FFMPEG = resolverFfmpeg();

function resolverFfmpeg() {
  const base = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
  try {
    const d = fs.readdirSync(base).find((x) => x.startsWith('Gyan.FFmpeg'));
    const sub = fs.readdirSync(path.join(base, d)).find((x) => x.startsWith('ffmpeg-'));
    return path.join(base, d, sub, 'bin', 'ffmpeg.exe');
  } catch { return 'ffmpeg'; }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-unir-'));
const paraFiltro = (p) => path.resolve(p).split(path.sep).join('/').replace(':', '\\:');

/** Tarjeta de título de `segundos` sobre fondo oscuro. */
export function tarjeta(clave, titulo, sub, segundos, destino) {
  const f = (nombre, txt) => {
    const r = path.join(tmp, nombre);
    fs.writeFileSync(r, txt, 'utf8');
    return paraFiltro(r);
  };
  const filtro = [
    `color=c=0x0F1115:s=1920x1080:r=25:d=${segundos}`,
    `drawtext=fontfile='${FUENTE_BOLD}':textfile='${f('k.txt', clave)}'`
      + `:x=(w-text_w)/2:y=390:fontsize=36:fontcolor=0xF97316`,
    `drawtext=fontfile='${FUENTE_BOLD}':textfile='${f('t.txt', titulo)}'`
      + `:x=(w-text_w)/2:y=460:fontsize=78:fontcolor=white`,
    `drawtext=fontfile='${FUENTE_REG}':textfile='${f('s.txt', sub)}'`
      + `:x=(w-text_w)/2:y=580:fontsize=34:fontcolor=0xBFC4CC`,
    'format=yuv420p',
  ].join(',');
  const script = path.join(tmp, 'ft.txt');
  fs.writeFileSync(script, filtro + '[v]', 'utf8');
  execFileSync(FFMPEG, [
    '-y', '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
    '-/filter_complex', script, '-map', '[v]', '-map', '0:a',
    '-t', String(segundos),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-movflags', '+faststart', destino,
  ], { stdio: ['ignore', 'ignore', 'inherit'] });
  return destino;
}

export function unir(partes, destino) {
  const lista = path.join(tmp, 'lista.txt');
  fs.writeFileSync(lista,
    partes.map((p) => "file '" + path.resolve(p).split(path.sep).join('/') + "'").join('\n'), 'utf8');
  fs.mkdirSync(path.dirname(path.resolve(destino)), { recursive: true });
  execFileSync(FFMPEG, [
    '-y', '-f', 'concat', '-safe', '0', '-i', lista,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-movflags', '+faststart', destino,
  ], { stdio: ['ignore', 'ignore', 'inherit'] });
  return destino;
}

function duracion(a) {
  const probe = FFMPEG.replace(/ffmpeg(\.exe)?$/i, (m) => m.replace('ffmpeg', 'ffprobe'));
  return parseFloat(execFileSync(probe,
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nk=1:nw=1', a],
    { encoding: 'utf8' }).trim());
}

const args = process.argv.slice(2);
if (args[0] === '--combinado') {
  const destino = args[1] || 'demo-video/demo-completa.mp4';
  const t1 = tarjeta('CASO 1', 'Un día con descuadre',
    'Minera Demo SpA · dos turnos en la nómina · registro masivo y justificación',
    4.5, path.join(tmp, 'tarjeta1.mp4'));
  const t2 = tarjeta('CASO 2', 'Cierre del mes',
    'El cierre se bloquea con días sin conciliar · pre-factura PDF y planilla Excel',
    4.5, path.join(tmp, 'tarjeta2.mp4'));
  const partes = [t1, 'demo-video/caso1-descuadre-dos-turnos.mp4',
    t2, 'demo-video/caso2-cierre-mensual.mp4'];
  unir(partes, destino);
  console.log('COMBINADO: ' + path.resolve(destino) + ' · ' + duracion(destino).toFixed(1) + ' s');
} else if (args.length >= 2) {
  const [destino, ...partes] = args;
  unir(partes, destino);
  console.log('UNIDO: ' + path.resolve(destino) + ' · ' + duracion(destino).toFixed(1) + ' s');
} else {
  console.error('uso: node demo-video/unir.mjs <salida.mp4> <a.mp4> [b.mp4 ...]  |  --combinado <salida.mp4>');
  process.exit(1);
}
