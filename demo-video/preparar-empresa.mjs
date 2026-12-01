// Crea empresa + contrato + nómina (2 tandas) desde la INTERFAZ real.
// Parametrizable por variables de entorno para poder armar una empresa
// de ensayo idéntica a la de la grabación final.
import { Escenario, CUENTAS } from './escena.mjs';
import fs from 'node:fs';

const EMPRESA = process.env.EMPRESA || 'Minera Demo SpA';
const RUT = process.env.RUT_EMPRESA || '77.123.456-7';
const CONTACTO = process.env.CONTACTO || 'Sofía Contreras (supervisora de faena, dato ficticio)';
const DESDE = process.env.VIGENCIA_DESDE || '2026-11-01';
const HEADCOUNT = process.env.HEADCOUNT || '16';
const SUFIJO = process.env.SUFIJO_NOMBRES || '';
const NL = String.fromCharCode(10);

const TURNO_A = [
  'Juan Pérez Soto', 'Marco Díaz Rojas', 'Luis Araya Fuentes', 'Hernán Muñoz Vera',
  'Rodrigo Cortés Pinto', 'Iván Leiva Bravo', 'Nelson Vargas Ríos', 'Patricio Ortiz Lagos',
  'Sergio Molina Paz', 'Álvaro Reyes Tapia',
].map((n) => n + ' · Turno A' + SUFIJO);
const TURNO_B = [
  'Cristián Soto Núñez', 'Felipe Carrasco Lillo', 'Mauricio Pinto Gómez',
  'Óscar Jara Sepúlveda', 'Daniel Henríquez Mora', 'Víctor Salinas Peña',
].map((n) => n + ' · Turno B' + SUFIJO);

const esc = new Escenario({
  grabar: false,
  dirCapturas: 'demo-video/capturas/preparacion',
  etiqueta: 'prep',
});
const page = await esc.abrir();
const errores = esc.errores;
await esc.login(CUENTAS.admin);
const texto = async (p) => p.locator('body').innerText();
await page.getByRole('button', { name: 'Empresas', exact: true }).first().click();
await page.waitForTimeout(2500);

if ((await texto(page)).includes(EMPRESA)) {
  console.log('AVISO: ' + EMPRESA + ' ya existe; se omite crearla.');
} else {
  await page.getByRole('button', { name: /nueva empresa/i }).first().click();
  await page.waitForTimeout(1000);
  await page.locator('#empresa-razon').fill(EMPRESA);
  await page.locator('#empresa-rut').fill(RUT);
  await page.locator('#empresa-contacto').fill(CONTACTO);
  await page.getByRole('button', { name: /^registrar empresa$/i }).click();
  await page.waitForTimeout(3500);
  console.log('OK empresa ' + EMPRESA);
}

// Contrato: botón "+ Contrato" dentro de la tarjeta correcta
async function botonEnTarjeta(nombreBoton) {
  const bs = page.getByRole('button', { name: nombreBoton });
  const n = await bs.count();
  for (let i = 0; i < n; i++) {
    const b = bs.nth(i);
    const card = b.locator('xpath=ancestor::div[contains(@class,"rounded-3xl")][1]');
    const t = await card.innerText().catch(() => '');
    if (t.includes(EMPRESA)) return b;
  }
  throw new Error('no encontré el botón ' + nombreBoton + ' de ' + EMPRESA);
}

// Entrar a la empresa y, si no tiene contrato, crearlo
(await botonEnTarjeta(/ver nómina y consumos/i)).click();
await page.waitForTimeout(3000);

let tarifa = null;
let pantalla = await texto(page);
if (!pantalla.includes(EMPRESA)) throw new Error('no entre a ' + EMPRESA);

if (/no tiene contratos registrados/i.test(pantalla)) {
  await page.getByRole('button', { name: /crear el primer contrato/i }).click();
  await page.waitForTimeout(2500);
  tarifa = await page.locator('#contrato-tarifa').inputValue();
  console.log('TARIFA POR DEFECTO DE LA APP: $' + tarifa);
  const opts = await page.locator('#contrato-empresa option').allTextContents();
  const idx = opts.findIndex((o) => o.includes(EMPRESA));
  if (idx < 0) throw new Error('empresa ausente del selector: ' + JSON.stringify(opts));
  await page.locator('#contrato-empresa').selectOption({ index: idx });
  await page.locator('#contrato-desde').fill(DESDE);
  await page.locator('#contrato-personas').fill(HEADCOUNT);
  await page.getByRole('button', { name: /confirmar contrato|guardar contrato|registrar contrato|crear contrato/i }).first().click();
  await page.waitForTimeout(4000);
  console.log('OK contrato (' + HEADCOUNT + ' cupos, $' + tarifa + ')');
}

const continuar = page.getByRole('button', { name: /continuar a la n/i });
if (await continuar.first().isVisible().catch(() => false)) {
  await continuar.first().click();
  await page.waitForTimeout(3000);
}

pantalla = await texto(page);
if (!/pegarlos juntos/i.test(pantalla)) {
  await page.screenshot({ path: 'demo-video/capturas/diag-nomina.png' });
  console.log('DIAG:');
  console.log(pantalla.slice(-1200));
  throw new Error('no estoy en la pantalla de nomina');
}

async function cargarLote(nombres, etiqueta) {
  await page.getByRole('button', { name: /pegarlos juntos/i }).click();
  await page.waitForTimeout(800);
  await page.locator('textarea[aria-label="Nombres de trabajadores, uno por línea"]').fill(nombres.join(NL));
  await page.getByRole('button', { name: /cargar lista completa/i }).click();
  await page.waitForTimeout(5000);
  console.log('OK lote ' + etiqueta + ' (' + nombres.length + ')');
}

const txNom = pantalla;
const yaCargada = /Todos \((1[0-9]|[2-9][0-9])\)/.test(txNom);
if (yaCargada) {
  console.log('AVISO: la nómina ya tiene gente: ' + txNom.match(/Todos \(\d+\)/)?.[0]);
} else {
  await cargarLote(TURNO_A, 'Turno A');
  await cargarLote(TURNO_B, 'Turno B');
}

await page.waitForTimeout(2500);
const fin = await texto(page);
fs.writeFileSync('demo-video/capturas/prep-nomina-' + EMPRESA.replace(/[^a-zA-Z]/g, '') + '.txt', fin);
console.log('conteo final:', fin.match(/Todos \(\d+\)/)?.[0], '| tarifa:', tarifa);
console.log('ERRORES:', JSON.stringify(errores));
await esc.cerrar();
