// CASO 2 — "Cierre del mes y la factura que se puede demostrar"
// Recorre la aplicación REAL. No simula ninguna pantalla.
//   EMPRESA=...  GRABAR=0|1  ETIQUETA=...  DIA_PENDIENTE=2026-11-18
import { Escenario, CUENTAS, irATab } from './escena.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const EMPRESA = process.env.EMPRESA || 'Minera Demo SpA';
const GRABAR = process.env.GRABAR === '1';
const ETIQUETA = process.env.ETIQUETA || (GRABAR ? 'caso2' : 'ensayo2');
const BUSQUEDA = process.env.BUSQUEDA || EMPRESA.split(' ')[0];
const DIA_PENDIENTE = process.env.DIA_PENDIENTE || '2026-11-18';
const SUPERVISOR = 'Sofía Contreras';
const SALIDAS = 'demo-video/salidas/' + ETIQUETA;

const esc = new Escenario({
  grabar: GRABAR,
  dirVideo: 'demo-video/bruto/' + ETIQUETA,
  dirCapturas: 'demo-video/capturas/' + ETIQUETA,
  etiqueta: ETIQUETA,
});
const page = await esc.abrir();
fs.mkdirSync(SALIDAS, { recursive: true });

const descargas = [];
page.on('download', async (d) => {
  const destino = path.join(SALIDAS, d.suggestedFilename());
  await d.saveAs(destino).catch(() => {});
  descargas.push(destino);
  console.log('      descargado: ' + destino);
});

try {
  await esc.login(CUENTAS.admin);

  await esc.escena('Caso 2', 'Cierre del mes',
    'La factura que se puede demostrar · ' + EMPRESA, 3800);

  // ====== ESCENA 1: el cierre bloqueado =============================
  await esc.escena('Caso 2 · Escena 1', 'El cierre se bloquea',
    'No se puede facturar un mes con días sin conciliar');

  await esc.step('Entramos a Empresas y abrimos el contrato del mes.', async () => {
    await irATab(esc, 'Empresas');
    await esc.escribir(page.getByLabel(/buscar empresa por nombre/i), BUSQUEDA, { delay: 105 });
    await page.waitForTimeout(1500);
  });

  await esc.step('Abrimos la ficha de la empresa.', async () => {
    const bs = page.getByRole('button', { name: /ver nómina y consumos/i });
    const n = await bs.count();
    let hecho = false;
    for (let i = 0; i < n; i++) {
      const t = await bs.nth(i).locator('xpath=ancestor::div[contains(@class,"rounded-3xl")][1]').innerText().catch(() => '');
      if (t.includes(EMPRESA)) { await esc.clic(bs.nth(i)); hecho = true; break; }
    }
    if (!hecho) throw new Error('no encontré la tarjeta de ' + EMPRESA);
    await page.waitForTimeout(3000);
  });

  await esc.step('Vamos directo a Cierre y reportes: es lo que la Administradora le manda a la contadora.', async () => {
    await esc.clic(page.getByRole('button', { name: /cierre y reportes/i }).first());
    await page.waitForTimeout(4500);
  });

  await esc.step('El sistema no deja preparar la factura: avisa que hay días pendientes y los lista uno por uno, con qué servicio falta en cada uno.', async () => {
    await page.getByText(/requiere revisión: hay días pendientes/i).waitFor({ timeout: 20000 });
    await esc.desplazar(400, 4);
    const bloque = page.locator('div').filter({ hasText: /Días con diferencias pendientes/ }).last();
    await esc.mirar(bloque, 4200);
    const txt = await bloque.innerText().catch(() => '');
    console.log('      --- días pendientes ---\n' + txt.slice(0, 400));
    await esc.captura('cierre-bloqueado');
  }, { leer: 4200, despues: 2600 });

  await esc.step('Esto es justamente lo que hoy se les escapa en el cuaderno: un día sin cuadrar que aparece recién cuando llega el reclamo de la empresa.', null,
    { leer: 5000, despues: 1000 });

  // ====== ESCENA 2: resolver el día y cerrar ========================
  await esc.escena('Caso 2 · Escena 2', 'Resolver el día pendiente',
    'Conciliar el ' + DIA_PENDIENTE + ' y justificar su diferencia');

  await esc.step('El propio aviso ofrece el atajo para ir a revisar las diferencias.', async () => {
    await esc.clic(page.getByRole('button', { name: /justificar diferencias/i }).first());
    await page.waitForTimeout(4000);
  });

  await esc.step('Retrocedemos hasta el día que quedó pendiente.', async () => {
    for (let i = 0; i < 4; i++) {
      await esc.clic(page.getByRole('button', { name: /anterior/i }).first(), { foco: 450, tras: 700 });
      await page.waitForTimeout(900);
    }
    await page.waitForTimeout(1800);
    await esc.captura('dia-pendiente');
  }, { leer: 2600, despues: 1500 });

  await esc.step('Pedimos al sistema que recalcule las raciones de ese día contra el contrato vigente.', async () => {
    await esc.clic(page.getByRole('button', { name: /actualizar raciones de este día/i }).first());
    await page.waitForTimeout(7000);
    await esc.captura('tras-recalcular');
  }, { leer: 3600, despues: 2200 });

  await esc.step('Ahí aparece la diferencia: dieciséis almuerzos contratados contra catorce servidos. El sistema la marca y pide explicarla.', async () => {
    await esc.desplazar(500, 5);
    const b = page.getByRole('button', { name: /justificar diferencia/i });
    await b.first().waitFor({ timeout: 15000 });
    await esc.mirar(b.first(), 2600);
  }, { leer: 4000, despues: 1400 });

  await esc.step('Abrimos la justificación de ese día.', async () => {
    await esc.clic(page.getByRole('button', { name: /justificar diferencia/i }).first());
    await page.waitForTimeout(2600);
  });

  await esc.step('Motivo tipificado y nombre del supervisor que autorizó: los mismos dos datos que exige el sistema siempre.', async () => {
    await page.locator('#motivo-descuadre').selectOption('almuerzo_mina').catch(async () => {
      await page.locator('#motivo-descuadre').selectOption({ index: 1 });
    });
    await page.waitForTimeout(1400);
    await esc.escribir(page.locator('#supervisor-nombre'), SUPERVISOR, { delay: 110 });
    await esc.captura('justificacion-dia-pendiente');
  }, { leer: 3800 });

  await esc.step('Guardamos. El día queda cerrado con su explicación, sin tocar el monto facturado.', async () => {
    await esc.clic(page.getByRole('button', { name: /guardar justificación/i }));
    await page.waitForTimeout(7000);
    await esc.captura('dia-resuelto');
  }, { leer: 3600, despues: 2200 });

  await esc.step('Volvemos al cierre del mes.', async () => {
    await esc.clic(page.getByRole('button', { name: /cierre y reportes/i }).first());
    await page.waitForTimeout(5000);
  });

  await esc.step('Ahora sí: el período quedó completo y el sistema habilita la preparación de la factura.', async () => {
    await page.getByText(/listo para preparar los reportes/i).first().waitFor({ timeout: 20000 });
    await esc.desplazar(350, 4);
    await esc.captura('cierre-habilitado');
  }, { leer: 4000, despues: 2200 });

  // ====== ESCENA 3: los documentos ==================================
  await esc.escena('Caso 2 · Escena 3', 'Los documentos del cierre',
    'Pre-factura en PDF y planilla Excel de dos hojas');

  await esc.step('Este es el resumen del período: dotación pactada, días contratados, tarifa diaria y el total del contrato completo.', async () => {
    const res = page.locator('div').filter({ hasText: /Subtotal Contrato Completo/ }).last();
    await esc.mirar(res, 4500);
    const t = await res.innerText().catch(() => '');
    fs.writeFileSync(SALIDAS + '/resumen-cierre.txt', t);
    console.log('      --- resumen del cierre ---\n' + t.slice(0, 700));
    await esc.captura('resumen-cierre');
  }, { leer: 4200, despues: 2400 });

  await esc.step('Generamos la pre-factura en PDF, que es lo que se revisa y se firma con la empresa.', async () => {
    await esc.desplazar(500, 5);
    await esc.clic(page.getByRole('button', { name: /descargar pre-factura/i }));
    await page.waitForTimeout(8000);
    await esc.captura('pdf-generado');
  }, { leer: 3600, despues: 1800 });

  await esc.step('Y la planilla Excel para la contadora: una hoja con el libro de consumos y otra con las diferencias justificadas.', async () => {
    await esc.clic(page.getByRole('button', { name: /excel|planilla/i }).first());
    await page.waitForTimeout(8000);
    await esc.captura('excel-generado');
  }, { leer: 4000, despues: 2000 });

  // El PDF recién bajado se abre en el visor del navegador: es el
  // archivo real que generó el sistema, no una pantalla inventada.
  const pdf = descargas.find((d) => d.toLowerCase().endsWith('.pdf'));
  if (pdf) {
    await esc.step('Abrimos el PDF que acaba de generar el sistema.', async () => {
      const rutaPdf = path.resolve(pdf).split(String.fromCharCode(92)).join('/');
      await page.goto('file:///' + rutaPdf, { waitUntil: 'load' });
      await page.waitForTimeout(6000);
      await esc.captura('pdf-pagina1');
    }, { leer: 2600, despues: 3000 });

    await esc.step('Trae el detalle por trabajador, las justificaciones del mes con su motivo y su supervisor, y las líneas de firma para la pensión y para la empresa.', async () => {
      await esc.desplazar(2200, 10);
      await esc.captura('pdf-detalle');
      await esc.desplazar(2600, 10);
      await esc.captura('pdf-firmas');
    }, { leer: 4800, despues: 2400 });
  }

  // La planilla descargada se abre en un visor del propio archivo: el
  // navegador no abre .xlsx y en este equipo no hay Excel instalado.
  // El visor va rotulado como archivo generado, no como pantalla de la app.
  const xlsx = descargas.find((d) => d.toLowerCase().endsWith('.xlsx'));
  if (xlsx) {
    const vista = path.join(SALIDAS, 'vista-excel.html');
    execFileSync(process.execPath, ['demo-video/preview-excel.mjs', xlsx, vista], { stdio: 'inherit' });

    await esc.step('Y esta es la planilla que recibe la contadora. Primera hoja: el libro de consumos, fila por fila.', async () => {
      const rutaVista = path.resolve(vista).split(String.fromCharCode(92)).join('/');
      await page.goto('file:///' + rutaVista, { waitUntil: 'load' });
      await page.waitForTimeout(3000);
      await esc.desplazar(900, 6);
      await esc.captura('excel-hoja1');
    }, { leer: 3600, despues: 3000 });

    await esc.step('Segunda hoja: la auditoría de descuadres, con la fecha, lo pactado, lo servido, el motivo y el supervisor que lo autorizó.', async () => {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(700);
      await esc.clic(page.getByRole('button', { name: /auditoría de descuadres/i }));
      await page.waitForTimeout(2200);
      await esc.captura('excel-hoja2');
    }, { leer: 4000, despues: 4000 });
  }

  // ====== ESCENA 4: panel administrativo ============================
  await esc.escena('Caso 2 · Escena 4', 'El panel de la Administradora',
    'Margen proyectado del mes y semáforo de ganancia');

  await esc.step('Volvemos a la aplicación, al panel que solo ve la Administradora.', async () => {
    await page.goto('https://localhost/', { waitUntil: 'load' });
    await page.waitForTimeout(9000);
    await esc.cerrarAvisos();
    await irATab(esc, 'Inicio');
  }, { leer: 2600, despues: 1200 });

  await esc.step('Cambiamos al modo Administración.', async () => {
    await esc.clic(page.getByRole('button', { name: /administración/i }).first());
    await page.waitForTimeout(4500);
    await esc.captura('admin-arriba');
  });

  await esc.step('Arriba, el margen estimado del mes y la tasa de conciliación: cuántos días quedaron cerrados sin diferencias pendientes.', async () => {
    await esc.desplazar(700, 6);
    await esc.captura('admin-indicadores');
  }, { leer: 4400, despues: 2400 });

  await esc.step('Y el semáforo de ganancia. Ojo con esto: mientras no haya compras de mercadería anotadas, el costo que usa es una estimación del equipo, no un gasto real.', async () => {
    await esc.desplazar(1500, 9);
    await esc.captura('admin-semaforo');
  }, { leer: 5400, despues: 3000 });

  await esc.step('Esa es la diferencia con el cuaderno: cada peso de la factura se puede mostrar, día por día y persona por persona.', null,
    { leer: 5200, despues: 1200 });

  esc.anotar({ tipo: 'sub', texto: '' });
  await page.waitForTimeout(1200);
} catch (e) {
  console.log('\nERROR EN EL GUION: ' + e.message.split('\n')[0]);
  esc.bitacora.push('ERROR FINAL: ' + e.message.split('\n')[0]);
} finally {
  const { ruta, duracionMs } = await esc.cerrar();
  esc.guardarBitacora('demo-video/capturas/' + ETIQUETA + '-bitacora.txt');
  esc.guardarGuion('demo-video/capturas/' + ETIQUETA + '-guion.json');
  console.log('\nDESCARGAS: ' + JSON.stringify(descargas, null, 1));
  console.log('ERRORES DE CONSOLA: ' + (esc.errores.length ? JSON.stringify(esc.errores, null, 1) : '(ninguno)'));
  console.log('DURACION: ' + Math.round(duracionMs / 1000) + ' s');
  if (ruta) console.log('VIDEO BRUTO: ' + ruta);
}
