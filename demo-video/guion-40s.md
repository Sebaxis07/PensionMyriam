# Toma de 40 segundos — "el día cuadra y el mes se factura"

Guion para grabar el prototipo real en 40 s (tope 45 s), con la narración que
ya está escrita:

> Esto es el sistema real, desde un celular y con datos de ejemplo. Una empresa
> contrata 16 trabajadores a una tarifa diaria. Cada día, la encargada marca de
> una vez a quienes comieron. Si alguien falta, el sistema no lo deja pasar:
> pide el motivo y quién lo autorizó. La empresa paga lo pactado, pero la
> diferencia queda justificada. Y al cerrar el mes, si queda un día sin
> justificar, el sistema avisa cuál es. Cuando todo cuadra, genera el resumen
> de facturación.

Ese texto son 95 palabras: leído sin apuro (≈145 palabras por minuto) dura
**39 s**. Así que el video es exactamente el soporte visual de esas 7 frases,
una frase por beat.

## ¿Se puede? Sí, pero no en una sola toma continua

Cada paso del flujo existe en la aplicación y ninguno hay que simular. Lo que no
cabe en 40 s es hacerlos **seguidos en vivo**: escribir el nombre del supervisor
en el teclado del celular y navegar de Comidas a la ficha de la empresa se comen
solos unos 15 s de pantallas de tránsito que no aportan nada.

La solución es la misma que se usó en los videos de 4 minutos: **3 tomas cortas,
2 cortes, y acelerar en edición**. Los cortes caen justo donde cambia la frase,
así que no se notan.

## Antes de grabar

La empresa del video es **Minera Atacama SpA** (16 cupos, $25.000 por persona y
día, contrato abierto desde el 2026-11-01).

1. Levantar el stack (`infra/`) y la PWA.
2. Dejar los datos en posición. **Ya está aplicado** (23-11-2026); si grabas otro
   día, o si un ensayo ensucia el estado, vuelve a correrlo: es reejecutable y no
   agrega días sin cuadrar de más.

```bash
# desde la raíz del repo
docker exec -i -e PGPASSWORD=changeme_dev_password pension-myriam-postgres-1 psql -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 < demo-video/prep-40s.sql
```

   Deja el almuerzo de hoy vacío y pendiente (se registra en vivo), el resto de
   los servicios de hoy completos, y un día pasado sin su conciliación de
   almuerzo. Imprime por consola **qué fecha** va a mostrar la toma 3.

   Estado verificado contra la base: hoy `almuerzo 0/16 pendiente`; días que el
   cierre lista como pendientes, `2026-11-21` (falta almuerzo — el del cierre) y
   `2026-11-23` (hoy, desaparece de la lista en cuanto registres el almuerzo en
   vivo). El `2026-11-19` queda con 14 almuerzos de 16 y su justificación: es la
   línea real de auditoría que sale en la pre-factura.
3. Si ya hiciste un ensayo y el almuerzo de hoy quedó marcado, el ledger no lo
   deja repetir (es append-only). Para volver a grabar esa toma:
   `demo-video/liberar-almuerzo-hoy.sql` borra el almuerzo de hoy de esa empresa
   desactivando los triggers un instante — **solo en la base de desarrollo** — y
   después se corre otra vez `prep-40s.sql`.
4. Abrir la PWA, entrar como Administradora y **esperar que sincronice** (badge
   "Al día") antes de grabar: los cambios de arriba son de base de datos y el
   celular los recibe por PowerSync. Dejar **Minera Atacama SpA** ya seleccionada
   en Comidas, con el servicio **Almuerzo** elegido y `Faltan (16)` a la vista.
   Esa pantalla es el primer fotograma de la toma 2.
5. Si grabas con el celular en la mano: `iniciar_cloudflare.bat` para que el
   teléfono alcance la aplicación. Si grabas en el PC, viewport 430×932.

## El guion, segundo a segundo

### Toma 1 · 0:00 – 0:09 · el contrato (pantalla quieta, sin tocar nada)

Pestaña **Empresas**, tarjeta de Minera Atacama SpA a la vista.

| Tiempo | Voz | Qué se ve |
|---|---|---|
| 0:00 | Esto es el sistema real, desde un celular y con datos de ejemplo. | La tarjeta de la empresa, con el teléfono en vertical |
| 0:05 | Una empresa contrata 16 trabajadores a una tarifa diaria. | Se lee el contrato: **16 trabajadores** y la tarifa por persona y día |

### Toma 2 · 0:09 – 0:26 · el día

Pestaña **Comidas**, empresa ya elegida, servicio **Almuerzo** (`Faltan (16)`).

| Tiempo | Voz | Qué se toca |
|---|---|---|
| 0:09 | Cada día, la encargada marca de una vez a quienes comieron. | **Seleccionar a los 16 que faltan** → se destildan 2 personas → **Marcar 14 como servidos** |
| 0:14 | Si alguien falta, el sistema no lo deja pasar en silencio: pide el motivo y quién lo autorizó. | Salta solo el aviso **"Quedaron 2 sin almuerzo"**. Motivo → **Turno Extra**. Supervisor que autorizó → escribir un nombre corto (p. ej. `Sofía C.`) |
| 0:21 | La empresa paga lo pactado, pero la diferencia queda justificada. | Se alcanza a leer *"La empresa se sigue facturando por el contrato completo"* → **Justificar ahora** |

### Toma 3 · 0:26 – 0:40 · el mes

Arrancar **ya dentro** de la ficha de la empresa (pestañas Trabajadores /
Cuadratura / **Cobro del mes** a la vista). Esa navegación no se narra.

| Tiempo | Voz | Qué se toca |
|---|---|---|
| 0:26 | Y al cerrar el mes, si queda un día sin cuadrar, el sistema avisa cuál es. | **Cobro del mes** → aviso ámbar **"Requiere revisión: hay días pendientes"** con **2026-11-21 · Falta: Almuerzo** → **Conciliar días del mes automáticamente** |
| 0:33 | Cuando todo cuadra, genera el resumen de facturación. | Cambia a verde: **"Listo para preparar los reportes"** y el **Resumen de Facturación**: dotación pactada 16, días contratados, tarifa diaria, subtotal, IVA y total. Terminar quieto 3 s sobre el total |

## Edición

Graba cada toma con calma (toma 1 ≈ 9 s, toma 2 ≈ 30 s, toma 3 ≈ 24 s) y
acelera las dos últimas hasta calzar. Es lo mismo que se hizo en los videos
largos (se grabaron con `RITMO=0.58` y se montaron a 1.72–1.80×).

```bash
ffmpeg -i toma2.mp4 -filter:v "setpts=PTS/1.75" -an toma2x.mp4
ffmpeg -i toma3.mp4 -filter:v "setpts=PTS/1.70" -an toma3x.mp4
printf "file 'toma1.mp4'\nfile 'toma2x.mp4'\nfile 'toma3x.mp4'\n" > lista.txt
ffmpeg -f concat -safe 0 -i lista.txt -c copy video-40s.mp4
```

Después la voz encima. Si queda en 42–44 s, está dentro del tope.

## Tres cosas que conviene decir bien

1. **"Un día sin justificar" → "un día sin cuadrar".** El día que lista el
   cierre (el 21) tiene sus 16 almuerzos servidos y lo que le falta es la
   cuadratura, por eso se arregla con un toque. Si dices "sin justificar",
   alguien puede preguntar por qué no pidió motivo ni supervisor. Decir "sin
   cuadrar" describe exactamente lo que se ve, y el caso de la diferencia
   justificada ya lo mostraste en la toma 2.
2. **"No lo deja pasar"**: el aviso de faltantes tiene un botón **Más tarde**, así
   que no bloquea el registro del día — lo que bloquea es el **cierre del mes**
   (`estaCerrable` en `useCierreMensual`), que es justo la frase 6. Decir *"no lo
   deja pasar en silencio"* es una palabra más y es exacto: si lo postergas, el
   día te espera en el cierre con fecha y servicio. Si en la defensa preguntan
   "¿y si toco Más tarde?", esa es la respuesta.
3. **La tarifa de la demo es $25.000 por persona y día** (la que propone la
   aplicación para contratos), no los $15.000 del turista. Es una tarifa
   convenida de contrato, ficticia como el resto de los datos.

## Ojo: las etiquetas cambiaron

Los scripts `caso1.mjs` y `caso2.mjs` buscan textos que la rama actual ya
renombró. Si los vuelves a correr, hay que actualizar:

| Script viejo busca | Hoy dice |
|---|---|
| `Seleccionar toda la cuadrilla pendiente` | **Seleccionar a los 16 que faltan** |
| `Registrar 14 almuerzos` | **Marcar 14 como servidos** |
| `Cierre y reportes` | **Cobro del mes** |
| pestaña `Consumos` | pestaña **Comidas** |
| filtro `Registrados` | **Listos (N)** |
