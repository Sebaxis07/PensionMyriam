// CASO 1 — "Un día con descuadre en una empresa con dos turnos de nómina"
// Recorre la aplicación REAL. No simula ninguna pantalla.
//   EMPRESA=...  GRABAR=0|1  ETIQUETA=...
import { Escenario, CUENTAS, irATab } from './escena.mjs';
import fs from 'node:fs';

const EMPRESA = process.env.EMPRESA || 'Minera Demo SpA';
const GRABAR = process.env.GRABAR === '1';
const ETIQUETA = process.env.ETIQUETA || (GRABAR ? 'caso1' : 'ensayo1');
const BUSQUEDA = process.env.BUSQUEDA || EMPRESA.split(' ')[0];
const SUPERVISOR = 'Sofía Contreras';
const A_SERVIR = 14;

const esc = new Escenario({
  grabar: GRABAR,
  dirVideo: 'demo-video/bruto/' + ETIQUETA,
  dirCapturas: 'demo-video/capturas/' + ETIQUETA,
  etiqueta: ETIQUETA,
});
const page = await esc.abrir();

function reEmpresa(sufijo) {
  const escapado = EMPRESA.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(escapado + (sufijo || ''), 'i');
}

try {
  // ------------------------------------------------------------ entrada
  await esc.login(CUENTAS.admin);

  await esc.escena('Caso 1', 'Un día con descuadre',
    EMPRESA + ' · dotación contratada: 16 trabajadores', 3800);

  // ============ ESCENA 1: la empresa y su nómina ======================
  await esc.escena('Caso 1 · Escena 1', 'La empresa y su nómina',
    'Los dos turnos cuelgan del mismo contrato de la misma empresa');

  await esc.step('Entramos al módulo de Empresas y Contratos.', async () => {
    await irATab(esc, 'Empresas');
  });

  await esc.step('Buscamos la empresa contratista que estamos atendiendo.', async () => {
    await esc.escribir(page.getByLabel(/buscar empresa por nombre/i), BUSQUEDA, { delay: 110 });
    await page.waitForTimeout(1600);
  });

  const tarjeta = page.locator('div.rounded-3xl').filter({ hasText: EMPRESA }).last();
  await esc.step('Esta es la ficha del contrato: dieciséis trabajadores pactados y la tarifa acordada por persona y por día. Esa tarifa es la base de la factura.', async () => {
    await esc.mirar(tarjeta, 4300);
    await esc.captura('ficha-contrato');
  }, { leer: 3000 });

  await esc.step('Abrimos la nómina para ver a quiénes cubre este contrato.', async () => {
    const bs = page.getByRole('button', { name: /ver nómina y consumos/i });
    const n = await bs.count();
    let hecho = false;
    for (let i = 0; i < n; i++) {
      const t = await bs.nth(i).locator('xpath=ancestor::div[contains(@class,"rounded-3xl")][1]').innerText().catch(() => '');
      if (t.includes(EMPRESA)) { await esc.clic(bs.nth(i)); hecho = true; break; }
    }
    if (!hecho) throw new Error('no encontré la tarjeta de ' + EMPRESA);
    await page.waitForTimeout(3200);
  });

  await esc.step('La nómina llegó en dos tandas: diez personas del Turno A y seis del Turno B que entraron después. Las dieciséis pertenecen al mismo contrato.', async () => {
    await esc.desplazar(900, 8);
    await esc.captura('nomina-dos-turnos');
  }, { leer: 3400, despues: 3400 });

  await esc.step('La regla del negocio: la empresa contrató dieciséis cupos, así que paga por dieciséis, coman dieciséis o coman catorce.', null,
    { leer: 4600, despues: 1000 });

  // ============ ESCENA 2: registro masivo ============================
  await esc.escena('Caso 1 · Escena 2', 'Registro masivo del almuerzo',
    'Marcar a varios trabajadores de una sola vez');

  await esc.step('Vamos al módulo de Consumos, donde se anota cada ración servida.', async () => {
    await irATab(esc, 'Consumos');
  });

  await esc.step('Elegimos la empresa que estamos atendiendo en el comedor.', async () => {
    const pill = page.getByRole('button', { name: reEmpresa('.*trab') });
    if (await pill.first().isVisible().catch(() => false)) {
      await esc.clic(pill);
    } else {
      await esc.clic(page.getByRole('button', { name: /cambiar de empresa/i }));
      await page.waitForTimeout(1000);
      await esc.clic(page.locator('button').filter({ hasText: EMPRESA }).last());
    }
    await page.waitForTimeout(2600);
  });

  await esc.step('Elegimos el servicio: almuerzo. El sistema muestra cuántos van servidos de los dieciséis contratados.', async () => {
    await esc.clic(page.getByRole('button', { name: /almuerzo/i }).first());
    await page.waitForTimeout(2800);
    await esc.captura('almuerzo-cero');
  });

  await esc.step('En vez de marcar uno por uno, marcamos a toda la cuadrilla pendiente de una vez.', async () => {
    await esc.clic(page.getByRole('button', { name: /seleccionar toda la cuadrilla pendiente/i }));
    await page.waitForTimeout(1900);
  });

  await esc.step('Hoy faltaron dos personas, así que las desmarcamos: el registro tiene que reflejar lo que realmente pasó en el mesón.', async () => {
    const chks = page.locator('input[type=checkbox][aria-label^="Seleccionar a"]');
    const total = await chks.count();
    let quitados = 0;
    for (let i = total - 1; i >= 0 && quitados < 2; i--) {
      const c = chks.nth(i);
      if (await c.isChecked().catch(() => false)) {
        await esc.clic(c, { foco: 750, tras: 750 });
        quitados++;
      }
    }
    if (quitados < 2) throw new Error('no pude desmarcar 2 trabajadores');
    await page.waitForTimeout(1500);
  }, { leer: 3000 });

  await esc.step('Quedan catorce marcados de dieciséis. Registramos las catorce raciones en un solo toque.', async () => {
    const b = page.getByRole('button', { name: new RegExp('Registrar ' + A_SERVIR + ' almuerzo', 'i') });
    await b.first().waitFor({ timeout: 12000 });
    await esc.captura('14-marcados');
    await esc.clic(b);
    await page.waitForTimeout(6500);
  }, { leer: 3200 });

  // ============ ESCENA 3: descuadre y justificación ==================
  await esc.escena('Caso 1 · Escena 3', 'El sistema detecta la diferencia',
    'Dieciséis esperados contra catorce servidos: no pasa sin explicación');

  await esc.step('El sistema no deja pasar la diferencia en silencio: avisa que quedaron dos personas sin almuerzo y pide el motivo.', async () => {
    await page.getByRole('heading', { name: /quedaron 2 sin almuerzo/i }).waitFor({ timeout: 25000 });
    await esc.captura('modal-faltantes');
  }, { leer: 3800, despues: 2500 });

  await esc.step('El motivo se elige de una lista cerrada, no se escribe libre. Acá corresponde Turno Extra.', async () => {
    await esc.clic(page.locator('#consumoscreen-motivofaltante'), { foco: 1200, tras: 500 });
    await page.locator('#consumoscreen-motivofaltante').selectOption('turno_extra');
    await page.waitForTimeout(1700);
  }, { leer: 3000 });

  await esc.step('Y anotamos el nombre del supervisor de la empresa que lo autorizó. Sin ese nombre, el sistema no guarda la justificación.', async () => {
    await esc.escribir(page.locator('#consumoscreen-supervisorfaltante'), SUPERVISOR, { delay: 115 });
    await esc.captura('justificacion-llena');
  }, { leer: 3600 });

  await esc.step('Guardamos. Ojo: el monto facturado no cambia, siguen siendo dieciséis cupos. Lo que cambia es que la diferencia queda explicada.', async () => {
    await esc.clic(page.getByRole('button', { name: /justificar ahora/i }));
    await page.waitForTimeout(7500);
    await esc.captura('tras-justificar');
  }, { leer: 4000 });

  await esc.step('El día queda con su diferencia justificada: motivo tipificado y nombre de quien autorizó.', async () => {
    await esc.captura('estado-justificado');
  }, { leer: 3400, despues: 1200 });

  // ============ ESCENA 4: corrección del libro =======================
  await esc.escena('Caso 1 · Escena 4', 'Un error de digitación',
    'El libro de consumos no se borra: se corrige con una fila nueva');

  await esc.step('Supongamos que una ración quedó anotada en la persona equivocada. Filtramos por los que ya quedaron registrados.', async () => {
    await esc.clic(page.getByRole('button', { name: /^registrados/i }).first(), { foco: 900 });
    await page.waitForTimeout(2400);
  });

  await esc.step('Abrimos el detalle de consumos de ese trabajador.', async () => {
    const opts = page.locator('button').filter({ hasText: /^Detalle$/ });
    await opts.first().waitFor({ timeout: 12000 });
    await esc.clic(opts.first());
    await page.waitForTimeout(2400);
  });

  // Fila del ALMUERZO dentro del historial del trabajador (la lista trae
  // también cama-noche, desayuno y cena de días anteriores).
  const filaAlmuerzo = page.locator('div')
    .filter({ has: page.locator('button').filter({ hasText: /^Corregir$/ }) })
    .filter({ hasText: /Almuerzo/ })
    .last();

  await esc.step('Acá está el almuerzo que le registramos hoy. Fíjense que no hay ningún botón para borrarlo: solo para corregirlo.', async () => {
    await filaAlmuerzo.waitFor({ timeout: 12000 });
    await esc.mirar(filaAlmuerzo, 3000);
    await esc.captura('historial-consumos');
  }, { leer: 3400 });

  await esc.step('Pedimos la corrección.', async () => {
    await esc.clic(filaAlmuerzo.locator('button').filter({ hasText: /^Corregir$/ }).first());
    await page.waitForTimeout(2200);
  });

  await esc.step('El sistema exige un motivo escrito. Sin motivo, el botón de confirmar queda bloqueado.', async () => {
    await esc.mirar(page.locator('#consumoscreen-motivocorreccion-1'), 2400);
  }, { leer: 3400 });

  await esc.step('Escribimos qué pasó realmente.', async () => {
    await esc.escribir(page.locator('#consumoscreen-motivocorreccion-1'),
      'Marcado por error en el mesón: la ración era de otro trabajador del Turno B.', { delay: 46 });
  }, { leer: 2600 });

  await esc.step('Confirmamos. El registro original se conserva y se agrega una fila de corrección enlazada a él, con su motivo y su hora.', async () => {
    await esc.captura('correccion-lista');
    await esc.clic(page.getByRole('button', { name: /confirmar anulaci/i }));
    await page.waitForTimeout(5500);
  }, { leer: 4200 });

  await esc.step('El original sigue ahí, no desapareció. Esto es un libro contable: nada se borra y cada arreglo deja huella de quién lo hizo y por qué.', async () => {
    await esc.captura('tras-correccion');
  }, { leer: 4600, despues: 1200 });

  // ============ ESCENA 5: texto para WhatsApp ========================
  await esc.escena('Caso 1 · Escena 5', 'El texto diario para WhatsApp',
    'Lo que la pensión le manda cada noche a la empresa');

  await esc.step('Pedimos el resumen del día.', async () => {
    await esc.clic(page.getByRole('button', { name: /ver resumen del día/i }));
    await page.waitForTimeout(2800);
  });

  await esc.step('El sistema arma el texto solo: las raciones servidas, la dotación contratada y la nota de que las diferencias quedan justificadas en el sistema.', async () => {
    const todas = page.locator('textarea');
    const n = await todas.count();
    let caja = todas.last();
    for (let i = 0; i < n; i++) {
      const v = await todas.nth(i).inputValue().catch(() => '');
      if (/Resumen del d/i.test(v)) { caja = todas.nth(i); break; }
    }
    await esc.mirar(caja, 4800);
    const texto = await caja.inputValue().catch(() => '');
    fs.writeFileSync('demo-video/capturas/' + ETIQUETA + '-texto-whatsapp.txt', texto);
    console.log('      --- texto WhatsApp ---');
    console.log(texto);
    await esc.captura('texto-whatsapp');
  }, { leer: 4400, despues: 2800 });

  await esc.step('Queda listo para copiar y pegar en WhatsApp, sin escribir nada a mano.', async () => {
    await esc.mirar(page.getByRole('button', { name: /copiar texto/i }), 2400);
  }, { leer: 3200 });

  await esc.step('Caso 1 listo: la empresa paga por los dieciséis contratados aunque coman catorce, y ninguna diferencia pasa sin explicación.', null,
    { leer: 5400, despues: 1600 });

  await esc.sub('');
  await page.waitForTimeout(1200);
} catch (e) {
  console.log('\nERROR EN EL GUION: ' + e.message.split('\n')[0]);
  esc.bitacora.push('ERROR FINAL: ' + e.message.split('\n')[0]);
} finally {
  const { ruta, duracionMs } = await esc.cerrar();
  esc.guardarBitacora('demo-video/capturas/' + ETIQUETA + '-bitacora.txt');
  esc.guardarGuion('demo-video/capturas/' + ETIQUETA + '-guion.json');
  console.log('\nERRORES DE CONSOLA: ' + (esc.errores.length ? JSON.stringify(esc.errores, null, 1) : '(ninguno)'));
  console.log('DURACION: ' + Math.round(duracionMs / 1000) + ' s');
  if (ruta) console.log('VIDEO BRUTO: ' + ruta);
  console.log('BITACORA: demo-video/capturas/' + ETIQUETA + '-bitacora.txt');
}
