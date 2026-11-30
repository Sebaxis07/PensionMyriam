// Helpers de guion para el video explicativo.
//   - Vista CELULAR real (viewport 430x932): es como la usan en la pensión.
//   - step(subtitulo, accion): ordena el guion y deja registrada la línea
//     de subtítulo con su marca de tiempo, para quemarla después con ffmpeg.
//   - Movimiento de mouse visible, resaltado del elemento antes de tocarlo
//     y tecleo con retardo entre teclas.
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

export const OVERLAY = fs.readFileSync(new URL('./overlay.js', import.meta.url), 'utf8');

export const CUENTAS = {
  admin: { email: 'admin.demo@pension-local.test', pass: 'DemoPension2026!' },
  encargada: { email: 'encargada.demo@pension-local.test', pass: 'DemoPension2026!' },
};

export const VIEWPORT_CELULAR = { width: 430, height: 932 };

/** Factor global de ritmo: <1 acorta las pausas de lectura y de clic.
 *  Se fija con la variable de entorno RITMO (1 = pausas completas). */
export const RITMO = Math.max(0.3, Math.min(2, parseFloat(process.env.RITMO || '1')));
const r = (ms) => Math.round(ms * RITMO);

export class Escenario {
  constructor({ grabar = false, dirVideo = null, dirCapturas, etiqueta = 'demo' }) {
    this.grabar = grabar;
    this.dirVideo = dirVideo;
    this.dirCapturas = dirCapturas;
    this.etiqueta = etiqueta;
    this.bitacora = [];
    this.errores = [];
    this.guion = [];   // [{ ms, tipo: 'sub' | 'titulo', ... }]
    this.nPaso = 0;
    this.t0 = 0;
  }

  async abrir() {
    fs.mkdirSync(this.dirCapturas, { recursive: true });
    this.browser = await chromium.launch({
      channel: 'msedge',
      headless: false,
      args: ['--hide-scrollbars'],
    });
    const opts = {
      ignoreHTTPSErrors: true,
      viewport: VIEWPORT_CELULAR,
      deviceScaleFactor: 2,
      locale: 'es-CL',
      timezoneId: 'America/Santiago',
    };
    if (this.grabar) {
      fs.mkdirSync(this.dirVideo, { recursive: true });
      // Mismo tamaño que el viewport: Playwright reduce la imagen de la
      // página si el cuadro es más chico, pero NUNCA la amplía — con un
      // cuadro mayor queda la página chica sobre un fondo gris.
      opts.recordVideo = { dir: this.dirVideo, size: { ...VIEWPORT_CELULAR } };
    }
    this.ctx = await this.browser.newContext(opts);
    await this.ctx.addInitScript({ content: OVERLAY });
    this.page = await this.ctx.newPage();
    this.t0 = Date.now();
    this.page.on('pageerror', (e) => this.errores.push('pageerror: ' + e.message));
    this.page.on('console', (m) => {
      if (m.type() === 'error') this.errores.push('console: ' + m.text().slice(0, 300));
    });
    return this.page;
  }

  ms() { return Date.now() - this.t0; }

  async cerrar() {
    const p = this.page;
    const dur = this.ms();
    this.guion.push({ ms: dur, tipo: 'fin' });
    await this.ctx.close();
    await this.browser.close();
    let ruta = null;
    if (this.grabar) ruta = await p.video().path();
    return { ruta, duracionMs: dur };
  }

  // ------------------------------------------------------- guion y tiempos
  anotar(entrada) { this.guion.push({ ms: this.ms(), ...entrada }); }

  async sub(texto) {
    this.anotar({ tipo: 'sub', texto: texto || '' });
  }

  async escena(clave, titulo, subtitulo, ms = 3200) {
    this.bitacora.push('--- ESCENA: ' + clave + ' — ' + titulo);
    console.log('\n=== ' + clave + ' — ' + titulo);
    this.anotar({ tipo: 'titulo', clave: clave, titulo: titulo, texto: subtitulo || '' });
    await this.page.waitForTimeout(r(ms));
    this.anotar({ tipo: 'sub', texto: '' });
    await this.page.waitForTimeout(400);
  }

  /** step(subtitulo, accion): fija el subtítulo, lo deja leer y ejecuta la acción. */
  async step(subtitulo, accion, { leer = 2200, despues = 1800 } = {}) {
    leer = r(leer); despues = r(despues);
    this.nPaso++;
    const n = this.nPaso;
    console.log('  ' + String(n).padStart(2, '0') + '. ' + subtitulo);
    await this.sub(subtitulo);
    await this.page.waitForTimeout(leer);
    try {
      if (accion) await accion(this.page);
      this.bitacora.push('OK    ' + n + ' ' + subtitulo);
    } catch (e) {
      const msg = e.message.split('\n')[0];
      this.bitacora.push('FALLO ' + n + ' ' + subtitulo + ' :: ' + msg);
      console.log('      FALLO: ' + msg);
      await this.captura('fallo-' + n);
      throw e;
    }
    await this.page.waitForTimeout(despues);
    return n;
  }

  async captura(nombre) {
    const f = path.join(this.dirCapturas,
      this.etiqueta + '-' + String(this.nPaso).padStart(2, '0') + '-' + nombre + '.png');
    await this.page.screenshot({ path: f }).catch(() => {});
    return f;
  }

  // ------------------------------------------- movimiento visible y clics
  async moverA(loc) {
    const l = loc.first();
    await l.scrollIntoViewIfNeeded().catch(() => {});
    await this.page.waitForTimeout(280);
    const c = await l.boundingBox();
    if (!c) throw new Error('el elemento no tiene posición en pantalla');
    await this.page.mouse.move(c.x + c.width / 2, c.y + c.height / 2, { steps: 24 });
    await this.page.waitForTimeout(280);
    return c;
  }

  async resaltar(loc, ms = 1000) {
    const l = loc.first();
    await l.scrollIntoViewIfNeeded().catch(() => {});
    await l.evaluate((el) => el.classList.add('demo-foco')).catch(() => {});
    await this.page.waitForTimeout(ms);
    return l;
  }

  async quitarFoco(loc) {
    await loc.first().evaluate((el) => el.classList.remove('demo-foco')).catch(() => {});
  }

  /** Resalta, acerca el cursor de forma visible y hace clic.
   *  El clic final lo hace Playwright (locator.click): un par suelto de
   *  mouse.down/up no dispara los onClick de React en esta aplicación. */
  async clic(loc, { foco = 1000, tras = 900 } = {}) {
    foco = r(foco); tras = r(tras);
    const l = loc.first();
    await this.resaltar(l, foco);
    await this.moverA(l);
    await l.click();
    await this.quitarFoco(l);
    await this.page.waitForTimeout(tras);
  }

  /** Escribe con retardo entre teclas, como una persona. */
  async escribir(loc, texto, { delay = 90 } = {}) {
    const l = loc.first();
    await this.resaltar(l, 700);
    await this.moverA(l);
    await l.click();
    await this.page.waitForTimeout(240);
    await l.fill('');
    await l.pressSequentially(texto, { delay });
    await this.quitarFoco(l);
    await this.page.waitForTimeout(600);
  }

  async mirar(loc, ms = 2000) {
    const l = loc.first();
    await this.resaltar(l, r(ms));
    await this.quitarFoco(l);
  }

  /** Desplaza la pantalla de forma pausada, para que se alcance a leer. */
  async desplazar(px, pasos = 7) {
    const porPaso = Math.round(px / pasos);
    for (let i = 0; i < pasos; i++) {
      await this.page.mouse.wheel(0, porPaso);
      await this.page.waitForTimeout(160);
    }
    await this.page.waitForTimeout(500);
  }

  // ------------------------------------------------------------- sesión
  async login(cuenta = CUENTAS.admin) {
    await this.page.goto('https://localhost/', { waitUntil: 'load' });
    await this.page.locator('input[type=email]').waitFor({ timeout: 40000 });
    await this.page.waitForTimeout(900);
    await this.escribir(this.page.locator('input[type=email]'), cuenta.email, { delay: 40 });
    await this.escribir(this.page.locator('input[type=password]'), cuenta.pass, { delay: 50 });
    await this.clic(this.page.getByRole('button', { name: /^ingresar$/i }));
    await this.page.getByRole('heading', { name: /pensión|habitaciones/i }).first()
      .waitFor({ timeout: 60000 }).catch(() => {});
    await this.page.waitForTimeout(7000);
    await this.cerrarAvisos();
  }

  async cerrarAvisos() {
    // Modal de bienvenida al recorrido guiado, popover de driver.js y
    // cualquier aviso de "ahora no". Hay que cerrarlos sí o sí: mientras
    // están abiertos interceptan todos los clics de la pantalla.
    const candidatos = [
      this.page.getByRole('button', { name: /ahora no, gracias/i }),
      this.page.getByRole('button', { name: /^cerrar bienvenida$/i }),
      this.page.getByRole('button', { name: /^(no, gracias|más tarde|cerrar|omitir|saltar|ahora no)$/i }),
      this.page.locator('.driver-popover-close-btn'),
    ];
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      let cerroAlgo = false;
      for (const c of candidatos) {
        if (await c.first().isVisible().catch(() => false)) {
          await c.first().click({ timeout: 5000 }).catch(() => {});
          await this.page.waitForTimeout(600);
          cerroAlgo = true;
        }
      }
      if (!cerroAlgo) break;
    }
    // Comprobación dura: si queda un diálogo modal abierto, el guion no
    // puede seguir (todos los clics siguientes irían al vacío).
    const modal = this.page.locator('[role=dialog][aria-modal=true]');
    if (await modal.first().isVisible().catch(() => false)) {
      const etiqueta = await modal.first().getAttribute('aria-label');
      await this.page.keyboard.press('Escape').catch(() => {});
      await this.page.waitForTimeout(700);
      if (await modal.first().isVisible().catch(() => false)) {
        throw new Error('quedó un diálogo modal abierto y bloquea los clics: ' + etiqueta);
      }
    }
    await this.page.waitForTimeout(300);
  }

  guardarBitacora(ruta) {
    fs.writeFileSync(ruta,
      this.bitacora.join('\n') +
      '\n\nERRORES DE CONSOLA:\n' + (this.errores.join('\n') || '(ninguno)') + '\n');
  }

  guardarGuion(ruta) {
    fs.writeFileSync(ruta, JSON.stringify(this.guion, null, 1));
  }
}

/** Navegación por la barra inferior del celular. */
export async function irATab(esc, nombre) {
  const nav = esc.page.locator('nav[aria-label="Navegación principal"]');
  const b = nav.getByRole('button', { name: nombre, exact: true });
  if (await b.count()) await esc.clic(b.first());
  else await esc.clic(esc.page.getByRole('button', { name: nombre, exact: true }).first());
  await esc.page.waitForTimeout(2600);
}
