# demo-video — Video explicativo de dos casos de uso

Grabado el **22-11-2026** sobre la aplicación real levantada en `https://localhost`
(Docker + PWA compilada), rama `feature/consumo-faltantes-y-repeticion`.
**No se modificó ni una línea del código fuente del sistema** y no hay ningún commit.

## Los videos

| Archivo | Duración | Qué muestra |
|---|---|---|
| `caso1-descuadre-dos-turnos.mp4` | **3:56** | Un día con descuadre: la empresa y su nómina de dos turnos, registro masivo del almuerzo (14 de 16), detección de la diferencia y justificación con motivo y supervisor, corrección de un error sin borrar el original, y el texto diario para WhatsApp. |
| `caso2-cierre-mensual.mp4` | **3:30** | El cierre del mes: el sistema lo bloquea y lista los días pendientes, se resuelve el 18 de noviembre, se habilita la factura, se generan la pre-factura PDF y la planilla Excel de dos hojas, y se muestra el panel de la Administradora. Termina con un anexo que muestra los dos documentos a pantalla completa. |
| `demo-completa.mp4` | **7:35** | Los dos casos seguidos, cada uno con su tarjeta de título. |

Formato: 1920×1080, 25 fps, H.264 + pista de audio en silencio (para que puedas
grabar tu voz encima sin tener que agregar la pista).

**Por qué el celular está a la izquierda y no a pantalla completa:** la aplicación
es mobile-first y así es como la va a usar la clienta. El recorrido se grabó en un
viewport de celular (430×932) y se montó en un lienzo de 1920×1080 con un panel a
la derecha para los títulos de escena y los subtítulos, que de otro modo quedarían
ilegibles sobre una pantalla tan angosta.

## El resto de la entrega

| Archivo | Qué es |
|---|---|
| `guion_narracion.md` | **El texto para grabar tu voz**, escena por escena y con los tiempos de cada MP4. |
| `matriz-implementacion.md` | Las 11 funciones pedidas, verificadas sobre la aplicación en ejecución: Funciona / Parcial / No existe, con la evidencia. Incluye la respuesta a la pregunta de la tarifa ($15.000 contra $13.000). |
| `bugs-y-diferencias.md` | 10 hallazgos entre la documentación y la aplicación real, ordenados por impacto. |
| `capturas/` | Capturas por escena de ambas tomas (`caso1/`, `caso2/`), las bitácoras paso a paso, el texto de WhatsApp generado y la exploración inicial de pantallas. |
| `salidas/caso2/` | Los archivos que generó el sistema durante la grabación: la pre-factura PDF, la planilla Excel y las láminas del anexo. |
| `bruto/` | Los `.webm` originales de Playwright, por si hay que recomponer con otro ritmo. |

## Los datos de demostración

Todos ficticios. No se tocó ningún dato real de personas ni de empresas.

- **Empresa:** Minera Demo SpA, RUT 79.555.444-3, contacto "Sofía Contreras
  (supervisora de faena, dato ficticio)".
- **Contrato:** 16 cupos desde el 2026-11-01, abierto, **$25.000 por persona y día**
  (el valor que propone sola la aplicación).
- **Nómina:** 16 nombres inventados, cargados en dos tandas — 10 del "Turno A" y 6
  del "Turno B" — con el turno escrito en el nombre para que se distingan.
  Los RUT ficticios se cargaron por SQL porque **la pantalla de nómina solo pide el
  nombre**, no captura RUT.
- **Historial:** del 1 al 21 de noviembre con los cuatro servicios completos y
  conciliados, **salvo el 18**, que se dejó a propósito sin conciliar y con solo 14
  almuerzos, para el Caso 2. El almuerzo del 22 se registró en vivo durante la
  grabación.
- **Cuenta usada:** `admin.demo@pension-local.test` / `DemoPension2026!`, creada con
  la función propia del sistema (`public.crear_cuenta_usuario`). La cuenta
  `admin@pension-local.test` del equipo quedó intacta.

En la base quedaron además tres empresas de apoyo que aparecen de reojo en el
selector de Consumos: `Empresa Demo Paposo SpA` (la que trae el instalador),
`Minera Norte Demo SpA` (primera toma del Caso 1, descartada por duración) y
`Áridos Ensayo Ltda` (empresa de ensayo). Todas ficticias. No se pudieron borrar
porque el libro de consumos es append-only por diseño: los triggers
`consumo_sin_update` / `consumo_sin_delete` impiden borrar filas de `consumo`.

## Cómo volver a generar todo

Requisitos: Docker corriendo con el stack de `infra/`, y la carpeta `node_modules`
de `app/` enlazada acá (hay un *junction* `demo-video/node_modules` → `app/node_modules`;
si falta, se recrea con `New-Item -ItemType Junction -Path demo-video\node_modules -Target app\node_modules`).

```bash
# 1. Datos de demostración (empresa + contrato + nómina, desde la interfaz)
EMPRESA="Minera Demo SpA" RUT_EMPRESA="79.555.444-3" node demo-video/preparar-empresa.mjs

# 2. Historial del mes (ledger + la misma función de conciliación de la app)
docker exec -i -e PGPASSWORD=... pension-myriam-postgres-1 \
  psql -U supabase_admin -d postgres -f /dev/stdin < demo-video/seed-historial-demo.sql

# 3. Ensayo sin grabar (sobre una empresa de prueba, para no gastar el estado real)
RITMO=0.58 EMPRESA="Áridos Ensayo Ltda" GRABAR=0 node demo-video/caso1.mjs

# 4. Tomas finales
RITMO=0.58 EMPRESA="Minera Demo SpA" BUSQUEDA="Minera Demo" GRABAR=1 ETIQUETA=caso1 node demo-video/caso1.mjs
RITMO=0.52 EMPRESA="Minera Demo SpA" BUSQUEDA="Minera Demo" GRABAR=1 ETIQUETA=caso2 node demo-video/caso2.mjs

# 5. Montaje (el último número es el factor de velocidad)
node demo-video/componer.mjs bruto/caso1/*.webm capturas/caso1-guion.json caso1-descuadre-dos-turnos.mp4 0 1.72
node demo-video/anexo-documentos.mjs demo-video/salidas/caso2 /tmp/anexo.mp4
node demo-video/componer.mjs bruto/caso2/*.webm capturas/caso2-guion.json /tmp/caso2-cuerpo.mp4 0 1.80
node demo-video/unir.mjs caso2-cierre-mensual.mp4 /tmp/caso2-cuerpo.mp4 /tmp/anexo.mp4
node demo-video/unir.mjs --combinado demo-video/demo-completa.mp4
```

### Los scripts

| Script | Para qué |
|---|---|
| `escena.mjs` | La maquinaria del guion: `step(subtítulo, acción)`, `escena(...)`, movimiento visible del mouse, resaltado del elemento antes de tocarlo, tecleo con retardo entre teclas y registro de los tiempos de cada subtítulo. La variable `RITMO` acorta o alarga todas las pausas de una vez. |
| `overlay.js` | Se inyecta con `addInitScript`: cursor falso que sigue al mouse, onda expansiva al hacer clic y resaltador. No toca el código de la aplicación. |
| `caso1.mjs`, `caso2.mjs` | Los dos guiones. Parametrizables por `EMPRESA`, `GRABAR`, `ETIQUETA`, `RITMO`. |
| `preparar-empresa.mjs` | Crea empresa, contrato y nómina **desde la interfaz real**. |
| `seed-historial-demo.sql` | Historial del mes: inserta en el ledger y llama a `public.recalcular_conciliacion`, la misma función que usa la aplicación. |
| `componer.mjs` | Monta el `.webm` vertical en el lienzo 1920×1080 y quema títulos y subtítulos con ffmpeg. |
| `preview-excel.mjs` | Convierte el `.xlsx` generado en una vista HTML de sus dos hojas (el navegador no abre `.xlsx` y en este equipo no hay Excel). Va rotulada como archivo generado, no como pantalla de la aplicación. |
| `anexo-documentos.mjs` | Captura el PDF y el Excel a tamaño legible y arma el anexo en video. |
| `unir.mjs` | Concatena MP4 y genera las tarjetas de título. |

## Notas sobre el entorno

- Se grabó con **Microsoft Edge** (`channel: 'msedge'`) porque en este equipo **no
  había navegadores de Playwright instalados**, al contrario de lo previsto.
- Hubo que instalar **ffmpeg** (no estaba): el del sistema vía winget, para el MP4 y
  el montaje, y el códec que Playwright necesita para `recordVideo`
  (`npx playwright install ffmpeg`, ~0,1 MB; **no** descarga navegadores).
- Detalle completo en `bugs-y-diferencias.md`, hallazgo 10.
