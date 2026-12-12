# Manual de uso — Sistema de Gestión Pensión Señora Myriam

**Para quién es este manual:** para las dos administradoras de la pensión, María y la señora Myriam. No hace falta saber de computación: todo se explica paso a paso, con el nombre exacto de los botones que verá en la pantalla.

**Verificado contra el sistema el 06/12/2026.** Este manual describe solo lo que el sistema hace hoy. Los dos perfiles visibles en pantalla son **Gestión** (finanzas, empresas, compras y ajustes) y **Día a día** (operación diaria de piezas, reservas de turistas, aseo, comidas y conteo de despensa). Si algo todavía no está decidido con la clienta, se dice con esas palabras en vez de inventar una regla.

**Cómo leer cada procedimiento.** Todos siguen el mismo orden, siempre:

> **Quiero** (qué necesito lograr) → **Dónde entrar** → **Qué completar** → **Qué botón presionar** → **Cómo saber si funcionó**

**Relación con los otros documentos.** Este es el manual completo de los dos roles en un solo archivo. En `docs/capacitacion-entrega/` están los materiales de la capacitación (plan, guion del instructor, casos prácticos, evaluación y acta). Para instalar el sistema en un computador, la guía es `INSTALACION_LOCAL.md`, que es otra cosa: esa es para quien instala, esta es para quien trabaja.

---

## Índice

1. [Antes de empezar](#1-antes-de-empezar)
2. [Entrar y salir del sistema](#2-entrar-y-salir-del-sistema)
3. [Cómo está organizada la pantalla](#3-cómo-está-organizada-la-pantalla)
4. [La rutina del día (la práctica más importante)](#4-la-rutina-del-día-la-práctica-más-importante)
5. [Habitaciones: los cuatro colores y el ciclo completo](#5-habitaciones-los-cuatro-colores-y-el-ciclo-completo)
6. [Reservas de turistas](#6-reservas-de-turistas)
7. [Calendario de ocupación](#7-calendario-de-ocupación)
8. [Aseo de hoy](#8-aseo-de-hoy)
9. [Consumos del comedor](#9-consumos-del-comedor)
10. [Empresas contratistas, de principio a fin](#10-empresas-contratistas-de-principio-a-fin)
11. [Compras y costos](#11-compras-y-costos)
12. [Panel de Administración](#12-panel-de-administración)
13. [Mi perfil y configuración](#13-mi-perfil-y-configuración)
14. [Trabajar sin internet](#14-trabajar-sin-internet)
15. [Protección de datos personales](#15-protección-de-datos-personales)
16. [Buenas prácticas: listas para pegar en la pared](#16-buenas-prácticas-listas-para-pegar-en-la-pared)
17. [Mensajes que pueden aparecer y qué hacer](#17-mensajes-que-pueden-aparecer-y-qué-hacer)
18. [Cuidado del sistema (respaldos y mantenimiento)](#18-cuidado-del-sistema-respaldos-y-mantenimiento)
19. [Lo que el sistema NO hace](#19-lo-que-el-sistema-no-hace)
20. [Diccionario de palabras del sistema](#20-diccionario-de-palabras-del-sistema)

---

## 1. Antes de empezar

### Qué es este sistema

Es el reemplazo digital del cuaderno de la pensión. Guarda las reservas, quién está en cada pieza, el aseo, lo que cada trabajador come en el comedor, las compras de mercadería y la cuenta de cada empresa contratista.

Su razón de ser es **que no haya descuadres con la nómina de las empresas**: todo lo que se sirve queda anotado con fecha, hora y quién lo registró, y al final del mes sale una cuenta que se puede mostrar y defender.

### Quién usa el sistema

En la pensión trabajan dos personas y las dos son administradoras: María y la
señora Myriam, la dueña del negocio. Tienen el mismo acceso a todas las
pantallas, entran cada una con su propio correo y su propia contraseña, y cada
cosa que hacen queda anotada a nombre de su cuenta.

| | **Las dos administradoras** |
|---|---|
| Habitaciones, Calendario, Aseo, Consumos, Nueva reserva | Sí |
| Empresas, contratos, nómina, conciliación, cierre del mes | Sí |
| Compras y Costos | Sí |
| Panel de Administración (ganancias) | Sí |
| Crear cuentas | Sí |
| Administrar habitaciones | Sí |
| Datos personales (Ley 21.719) | Sí |
| Su propio perfil y contraseña | Sí |

Antes del cierre del proyecto había un segundo perfil, llamado Encargada, que no
veía costos ni márgenes. Nunca existió en la pensión: lo definió el equipo de
desarrollo y se retiró.

### Dónde se abre

En el navegador del teléfono o del computador, en la dirección que le indicó quien instaló el sistema:

- En el computador de la pensión: **`https://localhost`**
- En los celulares conectados al mismo Wi-Fi: **`https://`** seguido de la dirección IP del computador (por ejemplo `https://192.168.1.50`).

**Práctica importante:** use siempre la **misma** dirección en cada celular. El sistema guarda su copia de los datos según la dirección por la que se entró; si hoy entra por una dirección y mañana por otra, el teléfono lo trata como si fuera otra aplicación y empieza de cero.

### Dejarlo como una aplicación en el celular (recomendado)

Así se abre de un toque, sin escribir la dirección, y funciona mejor sin señal:

1. Abra la dirección en el navegador del celular.
2. Toque el menú del navegador (los tres puntos).
3. Elija **"Instalar aplicación"** o **"Agregar a la pantalla de inicio"**.
4. Confirme. Queda un ícono junto a las demás aplicaciones.

Si antes de eso aparece una advertencia de seguridad del navegador, pida que le instalen el certificado en el teléfono (está explicado en `INSTALACION_LOCAL.md`, sección 5). **Sin ese paso la aplicación no funciona sin señal**, que es justamente lo que hace falta en Paposo.

---

## 2. Entrar y salir del sistema

### Entrar

> **Quiero:** empezar a trabajar.
> **Dónde entrar:** la primera pantalla que aparece al abrir la aplicación.
> **Qué completar:** **Correo electrónico** y **Contraseña**. El ojito al lado de la contraseña la muestra, para revisar que no haya un error de tipeo.
> **Qué botón presionar:** **Ingresar**.
> **Cómo saber si funcionó:** se abre la pantalla de Habitaciones con sus piezas de colores.

Si dice que no se pudo ingresar, escriba de nuevo con calma los dos datos. Si olvidó la contraseña, no se puede recuperar (nadie puede leerla, está cifrada): hay que ponerle una nueva desde el computador, con el archivo `clave-nueva.bat` de la carpeta `instalacion`.

### Salir

> **Quiero:** cerrar mi sesión, por ejemplo porque voy a prestar el teléfono.
> **Dónde entrar:** el ícono de su usuario, arriba a la derecha (en el computador también está **Mi Perfil y Ajustes**, abajo en el menú de la izquierda).
> **Qué botón presionar:** **Cerrar sesión**.
> **Cómo saber si funcionó:** vuelve la pantalla de Ingresar.

**Práctica:** no cierre sesión por costumbre al terminar el día. La sesión queda guardada a propósito, para que la aplicación siga sirviendo aunque no haya señal. Cierre sesión solo si va a prestar o dejar el teléfono a alguien que no debe ver los datos.

---

## 3. Cómo está organizada la pantalla

### En el celular

- **Arriba:** el logo, la fecha de hoy, el nombre de la sección en la que está, el indicador de red (el círculo de colores), el botón **¿Cómo funciona?** (la ayuda) y su usuario.
- **Abajo:** la barra de navegación, con los nombres cortos: **Inicio · Calendario · Aseo · Consumos · Empresas · Costos · Reservar** (Empresas y Costos solo si es Administradora).

### En el computador

El menú queda en una columna a la izquierda, con los nombres completos: **Habitaciones · Administración · Calendario · Aseo de hoy · Consumos · Empresas · Compras y Costos · Nueva reserva**. Abajo de esa columna están **Mi Perfil y Ajustes** y el **Estado de red**.

### Los dos modos de la Administradora

Hay un interruptor arriba para cambiar entre:

- **Modo Operativo** — el trabajo del día: piezas, aseo, consumos, reservas.
- **Modo Administración** — el panel de ganancias, costos y tarifas.

Las dos cuentas tienen el interruptor y pueden usar los dos modos.

### El círculo de la esquina (indicador de red)

Es el aviso más importante de la pantalla. Tóquelo para ver el detalle.

| Lo que dice | Qué significa | Qué hacer |
|---|---|---|
| **Registros al día** | Todo lo que anotó ya está en el servidor | Nada |
| **Cambios pendientes de envío** / **Enviando pendientes…** | Lo anotó bien y está guardado en el teléfono, esperando señal | Nada: se envía solo |
| **Sin conexión** | No hay señal; sigue trabajando normal | Nada: siga anotando |
| **N registros necesitan revisión** (rojo) | El servidor **no aceptó** algunos registros | **Sí hay que actuar** — ver [sección 14](#14-trabajar-sin-internet) |

**Práctica diaria:** mire ese círculo una vez en la mañana y una vez antes de dormir. Si está rojo, atiéndalo ese mismo día.

### El botón de ayuda (**¿Cómo funciona?**)

Abre dos recorridos guiados que van señalando la pantalla y explicando cada parte:

- **Recorrido general** — para cualquiera de las dos: habitaciones, calendario, aseo, consumos, reservas, sin conexión.
- **Recorrido de ganancias** — solo Administradora: el velocímetro, la conciliación, el atraso, la ocupación y la tarifa mínima.

La primera vez que entra, el sistema ofrece el recorrido solo. Se puede repetir las veces que quiera, desde **Mi Perfil → Tutorial**. Además, en varias pantallas hay un botón pequeño con una **"i"** que explica *qué es* esa sección y *cómo se usa*, con las mismas palabras de este manual.

---

## 4. La rutina del día (la práctica más importante)

Un sistema así se mantiene al día con costumbres, no con memoria. Esta es la rutina recomendada.

### En la mañana (5 minutos)

1. Abra la aplicación y mire el **círculo de red**. Si está rojo, revise los registros rechazados.
2. Entre a **Aseo** y mire cuántas piezas quedaron pendientes.
3. Mire **Inicio**: cuántas piezas están disponibles, ocupadas y cuántas llegadas hay hoy.

### Durante el día (en el momento en que pasa)

4. **Cada comida, al momento de servirla**, anótela en **Consumos**. No la deje para después.
5. **Cada llegada**, toque la pieza en **Inicio** y **Registrar ingreso**.
6. **Cada salida**, toque la pieza y **Registrar salida** (la pieza pasa sola a aseo).
7. **Cada pieza que limpia**, márquela en **Aseo**.

### En la tarde o noche (5 minutos)

8. En **Consumos**, toque **Ver resumen del día** y compruebe que los números cuadran con lo que recuerda del comedor.
9. Vuelva a mirar el **círculo de red**.

### Una vez a la semana (Administradora)

10. Entre a **Empresas → Conciliación** y justifique las diferencias que hayan quedado pendientes. **No las deje para fin de mes**: a fin de mes nadie se acuerda de por qué faltó un almuerzo el día 7.
11. Registre en **Compras y Costos** las compras de la semana, con su boleta a la vista.
12. Mire el **Panel de Administración**: el color del velocímetro.

### Una vez al mes (Administradora)

13. Cierre el período de cada empresa en **Empresas → Cierre y reportes**, descargue la prefactura y la planilla, y recién entonces cobre.
14. Haga un respaldo desde el computador (`respaldar.bat`).

> **La práctica de oro:** anotar en el momento. El sistema no sirve para reconstruir una semana de memoria el viernes; sirve para que el lunes ya esté anotado. Y lo que se anota sin señal **no se pierde**: queda en el teléfono y se envía solo.

---

## 5. Habitaciones: los cuatro colores y el ciclo completo

### Los colores

> **Quiero:** saber de un vistazo cómo está la pensión.
> **Dónde entrar:** pestaña **Inicio** (en el computador, **Habitaciones**).
> **Qué veo:** un cuadrado por cada pieza, con su número y un color:

| Color | Estado | Qué significa |
|---|---|---|
| 🟢 **Verde** | Disponible | Limpia y lista para recibir gente |
| 🟡 **Amarillo** | Ocupada | Hay alguien alojando |
| 🔴 **Rojo** | En aseo | Se desocupó y falta el aseo de recambio |
| ⚪ **Gris** | En mantención | Fuera de servicio, con un motivo escrito |

Arriba hay cuatro recuadros con el resumen: **Disponibles**, **Ocupadas** (con el porcentaje de ocupación), **Ingresos hoy** y **Aseo pendiente**.

### La regla del ciclo (no se puede saltar)

```
Verde (Disponible)
   │  Registrar ingreso
   ▼
Amarillo (Ocupada)
   │  Registrar salida
   ▼
Rojo (En aseo)       ← acá entra siempre, nunca se salta
   │  Completar aseo
   ▼
Verde (Disponible)
```

**Una pieza nunca pasa de ocupada a disponible de un salto, ni de disponible a ocupada sin haber pasado por aseo.** No es un capricho del sistema: es la garantía de que nadie entra a una cama que no se tendió.

### Las acciones de cada pieza

Toque cualquier pieza y se abre su ventana. **Solo aparece la acción que corresponde a su estado**, para no equivocarse:

| Si la pieza está… | El botón grande dice | Y pasa esto |
|---|---|---|
| Verde **con reserva para hoy** | **Registrar ingreso** | Queda amarilla y vinculada a esa reserva |
| Verde **sin reserva** | **Crear reserva para esta pieza** | Lleva al formulario de reserva con la pieza ya elegida |
| Amarilla | **Registrar salida** | Queda roja (en aseo), con la fecha y hora de salida |
| Roja | **Completar aseo** | Queda verde |
| Gris | **Liberar pieza a disponible** | Queda verde |

Abajo, siempre disponibles: **Registrar aseo** e **Historial de aseo**. Y en las piezas verdes o rojas, **Marcar en mantención**.

En la misma ventana se ve quién está alojando, qué reserva hay para hoy y de qué tipo es (turista independiente o trabajador de empresa).

### Marcar una pieza en mantención

> **Quiero:** sacar una pieza de circulación porque se rompió algo.
> **Dónde entrar:** toque la pieza → **Marcar en mantención**.
> **Qué completar:** el **motivo** (por ejemplo "cambio de calefont", "filtración en el techo").
> **Qué botón presionar:** **Confirmar mantención**.
> **Cómo saber si funcionó:** la pieza queda gris y el motivo aparece escrito en su ventana.

Mientras esté gris, esa pieza no aparece como disponible para reservar. Para devolverla al servicio: tóquela y **Liberar pieza a disponible**.

### Si una cama está reservada pero sin nombre

En las reservas de empresa se pueden tomar camas antes de saber quiénes llegan. En ese caso la pieza avisa: **"Cama reservada · Falta identificar a la persona"**. No se puede registrar la llegada hasta ponerle nombre, y hay un botón directo para **Ir a Empresas** y completarlo. Ver [sección 10](#10-empresas-contratistas-de-principio-a-fin).

---

## 6. Reservas de turistas

Un turista paga la **tarifa base por noche** configurada en el sistema (el valor inicial es $15.000, y se cambia en **Mi Perfil → Pensión y Banco**).

**Regla de la pensión: no se pide abono ni garantía.** Si el turista cancela, no se le cobra nada. El sistema tampoco cobra ni recibe pagos: el pago se hace por transferencia o en efectivo, aparte.

### Crear la reserva

> **Quiero:** agendar a alguien que llamó o escribió por WhatsApp.
> **Dónde entrar:** pestaña **Reservar** (en el celular, el botón de abajo a la derecha).
> **Qué completar:**
> - **Fecha de llegada** y **fecha de salida** — el sistema calcula solo cuántas noches son.
> - **La habitación** — solo se ofrecen las que están libres en esas fechas.
> - **Nombre del pasajero / turista** (obligatorio). A los extranjeros **no se les pide RUT**: basta el nombre.
> - **Teléfono** (recomendable, para poder mandarle el comprobante por WhatsApp).
>
> **Qué botón presionar:** **Confirmar Reserva**.
> **Cómo saber si funcionó:** aparece una pantalla verde que dice **"¡Reserva Registrada con Éxito!"**, con el pasajero, la pieza, las fechas, las noches, la tarifa y el total estimado.

Si la cama se ocupó mientras usted llenaba el formulario, el sistema **no guarda la reserva** y le dice con cuál choca. Elija otra pieza u otra fecha.

### Entregar el comprobante

En esa misma pantalla de confirmación hay dos botones:

- **Descargar Comprobante (PDF)** — un voucher con los datos de la reserva, el total y los datos de transferencia de la pensión. Queda en las descargas del teléfono.
- **Enviar por WhatsApp** — abre WhatsApp con el mensaje ya escrito.

> **Práctica:** WhatsApp **no envía solo**. El sistema abre la conversación con el texto listo; usted tiene que leerlo y apretar **Enviar** allí. Si no aprieta Enviar, el turista no recibió nada.

### Cancelar una reserva

> **Quiero:** anular la reserva de alguien que avisó que no viene.
> **Dónde entrar:** toque la pieza con la reserva → **Cancelar reserva**.
> **Qué completar:** el **motivo** de la cancelación (al menos 5 letras; por ejemplo "el pasajero avisó por WhatsApp que no viaja").
> **Qué botón presionar:** **Confirmar cancelación**.
> **Cómo saber si funcionó:** las fechas quedan libres para otra reserva.

**No se cobra nada.** La pieza conserva su estado de aseo o mantención, y la reserva no se borra: queda guardada con su motivo, para poder explicar después qué pasó.

Esto sirve **antes de que la persona llegue**. Si ya hizo el ingreso, lo que corresponde es **Registrar salida**.

---

## 7. Calendario de ocupación

> **Quiero:** ver qué fechas tengo libres el mes que viene, para contestarle a quien pregunta.
> **Dónde entrar:** pestaña **Calendario**.
> **Qué veo:** una cuadrícula con las piezas en las filas y los días del mes en las columnas, pintada según cómo está cada día. Las flechas cambian de mes y un botón vuelve al mes actual.
> **Cómo usarlo:** toque una celda para ver el detalle de ese día y esa pieza.

**Práctica:** antes de comprometer una fecha por teléfono, mire el calendario. Es más rápido que revisar pieza por pieza y evita prometer una cama que ya está tomada.

---

## 8. Aseo de hoy

**La regla del negocio es que toda pieza ocupada se asea todos los días**, no cada dos o tres.

El sistema le **recuerda** las que faltan y le lleva la cuenta, pero **no le bloquea nada**: nunca le va a impedir reservar, ocupar ni liberar una cama porque falte un registro de aseo. Y si una pieza no tiene registro, el sistema **no la da por sucia**: simplemente no sabe, y se lo recuerda.

### La pantalla

> **Dónde entrar:** pestaña **Aseo**.
> **Qué veo:** la lista de piezas, con filtros arriba:

| Filtro | Qué muestra |
|---|---|
| **Pendientes** | Lo que falta hoy (es el que se abre primero) |
| **Recambio Salida** | Las que se desocuparon y necesitan aseo completo |
| **Diarios** | Las ocupadas que esperan su aseo del día |
| **Limpias** | Las que ya tienen su registro de hoy |
| **Todas** | Todas las piezas |

Hay un buscador para encontrar una pieza o un huésped por nombre.

El sistema ordena las pendientes con criterio: avisa cuándo es **buen momento** para entrar a una pieza ocupada (cuando lo más probable es que el huésped esté fuera) y distingue el aseo diario del recambio de salida, que es más largo.

### Marcar una pieza (lo normal)

> **Quiero:** dejar constancia de que limpié una pieza.
> **Dónde entrar:** pestaña **Aseo** (o toque la pieza en Inicio → **Registrar aseo**).
> **Qué botón presionar:** el botón grande **Aseo realizado**.
> **Cómo saber si funcionó:** aparece un mensaje corto de confirmación y la pieza sale de la lista de pendientes.

Un toque, nada que llenar. Es la forma recomendada para el día a día.

### Marcar varias de una vez

Cuando hay dos o más aseos diarios pendientes, aparece arriba un aviso con el botón **Marcar N diarios listos**. Pide una confirmación y los registra todos juntos. Útil cuando terminó la ronda de la mañana y recién entonces se sienta a anotar.

### Anotar detalles (opcional)

Dentro de **Registrar aseo** hay un enlace **Agregar detalles (opcional)**. Si lo abre puede:

- Marcar **qué tareas** hizo (barrer, cambiar sábanas, baño…). Ninguna es obligatoria.
- Indicar **a qué cama** corresponde, si la pieza tiene más de una.
- Escribir una **observación** ("el huésped pidió no entrar", "falta ampolleta").
- Marcar que **queda algo pendiente**.
- Anotar **quién limpió**, si no fue la misma persona que está registrando.

Todo esto es **opcional y adicional**. Nada de esto cambia el color de la pieza: el color lo sigue gobernando el ciclo de ingreso y salida.

### Ver e corregir lo anotado

> **Dónde entrar:** toque la pieza → **Historial de aseo**.
> **Qué veo:** los registros anteriores de esa pieza, con fecha, hora y quién los hizo.

Los registros de aseo **no se borran ni se editan**: si se anotó algo equivocado, se agrega una corrección que apunta al registro original y explica el motivo. Así queda la historia completa, que es lo que sirve si hay que demostrar algo.

---

## 9. Consumos del comedor

Esta es la pantalla que reemplaza al cuaderno de consumos, y la que evita los descuadres con las empresas. Es la que más se usa en el día.

### Los servicios

| Servicio | Horario de referencia | Observaciones |
|---|---|---|
| ☕ **Desayuno** | 06:30 – 10:30 | Ración habitual |
| 🍲 **Almuerzo** | 12:00 – 15:30 | Ración habitual |
| 🍽️ **Cena** | 19:30 – 22:30 | Ración habitual |
| 🥪 **Colación / Extra** | Extras y terreno | Tiene **recargo**: se elige el producto del catálogo |
| 🛏️ **Noche de cama** | Pernocta | **El sistema la registra solo**, a medianoche |

El sistema **sugiere el servicio según la hora** en que usted está mirando la pantalla, para que casi nunca tenga que cambiarlo.

**La noche de cama no se anota a mano.** Se genera automáticamente cada medianoche para todos los trabajadores con cama asignada. Ese panel solo se usa para el caso raro de alguien que llegó de improviso.

### Anotar a una persona

> **Quiero:** anotar que un trabajador bajó a comer.
> **Dónde entrar:** pestaña **Consumos**. Elija la empresa y el servicio (ej. Almuerzo).
> **Qué botón presionar:** el botón **Servir plato** de la fila de esa persona.
> **Cómo saber si funcionó:** su fila queda marcada como registrada y sube el contador de servidos.

Hay un buscador por nombre, para no andar bajando por la lista.

### Anotar un grupo (en lote)

> **Quiero:** anotar de una vez a los que bajaron juntos.
> **Qué hacer:** toque el cuadrito de cada persona (o **seleccionar todos**) y luego **Registrar N almuerzo(s) en lote**.
> **Cómo saber si funcionó:** un mensaje confirma cuántos se registraron.

Si después del lote **quedó gente sin ese servicio**, el sistema le avisa con un aviso de **"Personas sin registrar"** y le dice cuántas. No es un error: es un recordatorio por si se le pasó alguien.

### Colaciones y extras

Las colaciones tienen precio aparte. Para anotar una hay que elegir el producto del catálogo.

> **Quiero:** agregar un producto nuevo al catálogo (ej. "Colación de terreno", "Pollo asado extra").
> **Dónde entrar:** en Consumos, el botón **Productos extra**.
> **Qué completar:** **nombre** y **precio unitario**.
> **Qué botón presionar:** guardar.
> **Cómo saber si funcionó:** el producto aparece en la lista y ya se puede elegir al anotar una colación.

**Los consumos ya anotados conservan el precio que tenían.** Si mañana sube el precio de un producto, lo de ayer no cambia.

### El resumen del día

> **Quiero:** revisar antes de dormir que el día quedó bien anotado.
> **Dónde entrar:** en Consumos, **Ver resumen del día**.
> **Qué veo:** por cada servicio, cuántos se sirvieron y cuántos corresponderían según el contrato.

Ahí mismo hay dos botones: **copiar el texto** del resumen y **Abrir WhatsApp** para mandárselo al supervisor de la empresa. Igual que con el voucher: **copiar no envía**, y WhatsApp **no manda nada hasta que usted aprieta Enviar**.

### Corregir un consumo equivocado

Los consumos son como las páginas de un libro de contabilidad: **no se borran ni se editan nunca**. Si se anotó algo mal, se registra una corrección.

> **Quiero:** corregir una ración mal anotada.
> **Dónde entrar:** toque el nombre de la persona → la ventana de sus consumos → la opción de corregir.
> **Qué completar:** la **justificación** (por ejemplo "turno extraordinario en faena", "marcado por error en el mesón").
> **Qué botón presionar:** guardar la corrección.
> **Cómo saber si funcionó:** aparece "Corrección guardada con éxito", y en el historial quedan las dos filas: la original y la corrección.

> **Práctica:** escriba la justificación como si la fuera a leer el supervisor de la minera en tres meses. "Error" no explica nada; "marcado dos veces por error en el mesón" sí.

### Si toca dos veces el mismo botón

El sistema reconoce el doble toque y no cobra dos veces lo mismo. Si insiste, le avisa que esa ración ya estaba registrada.

---

## 10. Empresas contratistas, de principio a fin

**Solo Administradora.** Esta es la parte que sostiene el negocio grande: las empresas que alojan y alimentan trabajadores por meses.

### La regla de cobro que hay que tener clarísima

> **Se factura por contrato completo.** Si la empresa contrató 30 personas, se cobran 30, **aunque ese día hayan comido 15**.
>
> El sistema detecta la diferencia y le pide justificarla, **pero no cambia el monto a facturar ni le impide cerrar el día**. La justificación es para poder explicar la diferencia; no es un descuento.
>
> Y al revés: si bajaron 32, se cobran los 32 consumidos.

### El orden de los pasos

```
1. Registrar la empresa          (una vez por empresa)
        ▼
2. Crear el contrato             (fechas, cuántas personas, tarifa)
        ▼
3. Reservar las camas            (con o sin los nombres)
        ▼
4. Cargar la nómina y asignar camas
        ▼
5. Día a día: anotar consumos    (pestaña Consumos)
        ▼
6. Revisar y justificar diferencias (Conciliación)
        ▼
7. Cerrar el mes y emitir reportes  (Cierre y reportes)
```

### Paso 1 — Registrar la empresa

> **Dónde entrar:** pestaña **Empresas** → **Registrar empresa**.
> **Qué completar:** razón social, RUT y datos de contacto.
> **Cómo saber si funcionó:** la empresa aparece en la lista y ya se le puede crear un contrato.

### Paso 2 — Crear el contrato

> **Dónde entrar:** en la empresa, **nuevo contrato**.
> **Qué completar:**
> - **Vigencia desde** y **hasta** (el "hasta" puede quedar en blanco si todavía no se sabe).
> - **Cuántos trabajadores** se contrataron.
> - **Tarifa convenida** por persona y por día (cama + alimentación).
> - **Condición tributaria**: si la tarifa acordada ya **incluye IVA** o si el IVA se **suma aparte**.
>
> **Cómo saber si funcionó:** aparece una confirmación con la cantidad pactada y la empresa, y el contrato queda seleccionable arriba.

Al lado se muestra una **estimación económica** del contrato, para conversarla antes de firmar.

**Los contratos se versionan:** la cantidad de personas y la tarifa viven en el contrato, no en la empresa. Un contrato que terminó conserva para siempre sus números.

### Cambiar la cantidad contratada a mitad de camino

> **Quiero:** la empresa subió de 20 a 25 personas desde el día 15.
> **Dónde entrar:** en el contrato, **Ajustar cantidad contratada**.
> **Qué completar:** la **cantidad nueva**, la **fecha desde la cual** rige y el **motivo**.
> **Cómo saber si funcionó:** se crea el contrato nuevo y queda seleccionado.

**El período anterior no se toca.** Lo facturado hasta esa fecha mantiene su cantidad y su estimación: esto **no corrige hacia atrás**, y está bien que sea así.

### Paso 3 — Reservar camas sin tener los nombres

Muy común: la minera confirma 12 camas, pero la lista de nombres llega recién el día que suben.

> **Dónde entrar:** contrato → **Nómina y Camas** → **Reservar camas sin nómina**.
> **Qué completar:** cuántas camas necesita, de las que faltan por reservar. El sistema comprueba todo el período del contrato.
> **Cómo saber si funcionó:** aparecen los **cupos** numerados, cada uno con su pieza y su cama, diciendo **"Sin nombre asignado"**.

**No se crean trabajadores ni consumos** con esto: solo se toman las camas para que nadie más las use.

Cuando llegan los nombres:

> **Qué botón presionar:** **Identificar cupo N**.
> **Qué completar:** elija a la persona de la nómina, o escriba el **nombre y apellido reales** si es alguien nuevo.
> **Cómo saber si funcionó:** el cupo dice **"✓ Identificado · Llegada por registrar en Habitaciones"**.

**La reserva de la cama se conserva**: identificar no crea otra reserva ni mueve a nadie de pieza.

### Paso 4 — Cargar la nómina y asignar camas

> **Dónde entrar:** contrato → **Nómina y Camas**.
> **Para una persona:** escriba **nombre y apellido** y agréguela.
> **Para varias de una vez:** pegue la lista en el cuadro grande, **un nombre por línea**. Así se carga la nómina que mandó la empresa por WhatsApp sin escribirla de nuevo.
> **Para asignar la cama:** en la fila de la persona, **Asignar Pieza**.
> **Cómo saber si funcionó:** la persona aparece con su pieza y cama, y ya se le pueden anotar consumos.

Si no quedan camas libres, el sistema lo dice y sugiere revisar si hay camas que se puedan liberar o pasajeros que ya se fueron. Una cama se libera desde la misma pantalla.

### Paso 6 — Conciliación: revisar y justificar diferencias

> **Quiero:** cuadrar lo contratado con lo que realmente se sirvió.
> **Dónde entrar:** contrato → **Conciliación**.
> **Qué veo:** por cada día y cada tipo (cama, desayuno, almuerzo, cena): **cuánto correspondía** y **cuánto se sirvió**, con la diferencia marcada.

Lo "esperado" es **siempre la cantidad del contrato vigente**, no el número de personas que están anotadas en la nómina. Es a propósito: es lo que se factura.

> **Quiero:** justificar un día con diferencia.
> **Qué botón presionar:** **Justificar Diferencia (N)**.
> **Qué completar:**
> - **Motivo**, de esta lista fija: **Turno Extra · Almuerzo en Mina · Corte de Ruta · Ausencia Justificada · Otro motivo**.
> - **Nombre del supervisor** que lo autorizó (obligatorio).
>
> **Cómo saber si funcionó:** el día pasa a "con diferencia justificada" y queda visible **"Autorizado por: …"** con el motivo.

**Dos cosas importantes:**

1. **Justificar no cambia lo que se cobra.** El valor pactado se mantiene completo.
2. Guardar la justificación **funciona sin señal**. Lo que **necesita conexión** es el recálculo que vuelve a contar las raciones del día. Si no hay señal, guarde la justificación igual: cuando vuelva la señal se completa.

> **Práctica:** justifique **el mismo día o al día siguiente**, mientras se acuerda de por qué fue y mientras el supervisor sigue en la faena para confirmarlo. Una diferencia sin justificar en el día 7 es un problema el día 30.

### Paso 7 — Cierre del mes y reportes

> **Dónde entrar:** contrato → **Cierre y reportes**. Elija el mes.
> **Qué veo primero:** si el período está listo o no. Si quedan **días con diferencias pendientes**, los lista con su fecha: hay que justificarlos antes.

Cuando está listo, el resumen muestra: trabajadores contratados, días del período, tarifa pactada, total por contrato completo, el detalle de colaciones, la condición tributaria, el subtotal neto, el IVA (19%) y el **Total a Facturar**.

Dos descargas:

- **Descargar Pre-factura (PDF)** — el resumen del período, los consumos y las justificaciones, para revisarlo con la empresa.
- **Descargar Planilla Contadora (Excel)** — dos hojas: el libro de consumos y las diferencias justificadas.

Y el botón **Cerrar facturación de \<mes\>**, que pide confirmación mostrando la empresa y el total.

**Qué significa cerrar:** que ese período ya se facturó. **No borra ningún dato**: las raciones, las fechas y los montos quedan intactos. Lo que empieza a correr es el plazo para borrar los **nombres** por la ley de datos personales (ver [sección 15](#15-protección-de-datos-personales)).

> **Práctica:** primero descargue la prefactura y revísela con la empresa; **después** cierre. Cerrar es el registro de "esto ya lo facturé": si nunca cierra, el sistema no tiene cómo saber que usted ya cobró.

---

## 11. Compras y costos

Esta pestaña la ven las dos administradoras.

### Para qué sirve

Para saber **cuánto cuesta de verdad** un plato y una cama-noche. Cuando usted compra pollo a $4.500 el kilo una semana y a $5.200 la otra, el sistema calcula el **promedio ponderado** y con eso estima el costo de cada ración. De ahí salen el velocímetro de ganancia y la tarifa mínima sugerida.

### Registrar una compra

> **Dónde entrar:** pestaña **Costos** → **Registrar compra**.
> **Qué completar:**
> - **Categoría:** Carnes y Pollo · Verduras y Frutas · Abarrotes y Despensa · Gas y Combustible · Aseo y Limpieza · Otro.
> - **Nombre del insumo** (ej. "Pollo entero", "Papas", "Gas 45kg").
> - **Monto total pagado**, en pesos.
> - **Cantidad** y **unidad** (kg, unidades…).
> - **Rendimiento estimado** en raciones (ej. 40 raciones). Es lo que permite calcular el costo por plato.
> - **Fecha** de la compra.
> - Opcionales: **proveedor**, **medio de pago**, **número de comprobante**, **IVA del comprobante** y **observaciones**.
>
> **Qué botón presionar:** guardar la compra.
> **Cómo saber si funcionó:** la compra aparece en el historial con su costo por ración calculado.

**Sobre el combustible:** en las boletas de combustible **no cargue el IVA por separado**. El Impuesto Específico a los Combustibles hace que no cuadre con un desglose simple de neto + IVA. Deje solo el monto total.

El cálculo de costos **siempre usa el monto total pagado**, no el neto.

### El catálogo de insumos

La otra pestaña muestra cada insumo con su **costo promedio** calculado a partir de todas sus compras. Hay filtros por categoría y un buscador.

Ese promedio sale del **historial completo de compras**, no de un número que alguien escribe: por eso mejora a medida que usted registra compras, y por eso no se puede "arreglar" a mano.

> **Práctica:** registre las compras con la boleta en la mano, el mismo día o a más tardar el fin de semana. El rendimiento en raciones es el dato que más se olvida y el que más sirve: sin él, el sistema sabe cuánto gastó pero no cuánto le cuesta un plato.

---

## 12. Panel de Administración

**Solo Administradora.** Se entra con el interruptor **Administración** (o la opción del menú).

### Los cuatro indicadores

**1. Margen Mensual de Ganancia (el semáforo)**

Compara los ingresos del contrato con las compras registradas:

| Color | Qué dice | Significado |
|---|---|---|
| 🟢 Verde | Margen Saludable | 30% o más |
| 🟡 Amarillo | Margen en Riesgo | entre 15% y 30% |
| 🔴 Rojo | Margen Crítico | menos de 15% |

Debajo aparece un consejo escrito en palabras simples, por ejemplo: *"Cuidado: la ganancia está un poco justa este período. Los precios de las compras han subido. Vigila las compras de carne y verduras."*

> **Advertencia honesta:** es una **estimación**, no la ganancia líquida confirmada. No sabe si la empresa le pagó: el sistema no registra pagos. Y los cortes de 30% y 15% son una **referencia de trabajo del equipo, pendiente de validar con la Administradora**; se calibraron contra la única cifra confirmada en las reuniones ($3–4 millones al mes por 30 personas con pensión completa, cerca de 50% de margen).

**2. Conciliación con Empresas** — qué porcentaje de los días del mes ya están cuadrados y justificados, listos para facturar.

**3. Atraso en Emisión de Cuentas** — cuántos días se está demorando en tener la cuenta y la prefactura listas a fin de mes.

**4. Ocupación de Habitaciones** — qué porcentaje de las piezas tiene gente durmiendo.

Cada indicador se puede tocar para abrir un **plan de acción**: qué revisar y qué hacer si está en rojo.

### Los gráficos

- **Velocímetro de Ganancia** — igual que el velocímetro de una camioneta: la aguja muestra qué tan sana está la ganancia del mes.
- **Comparativa de Raciones** — los platos pactados en el contrato frente a los que realmente se comieron.
- **Matriz Semanal de Habitaciones** — el estado de todas las piezas en los próximos 7 días.

### Tarifa Mínima Sugerida

Toma el costo diario real por trabajador (alojamiento + raciones + insumos) y le aplica un margen de referencia del **30%** para sugerir **bajo qué tarifa no conviene firmar**.

Si algún contrato vigente está por debajo de ese mínimo, el panel lo nombra y sugiere renegociarlo en la próxima renovación.

> También es una referencia para conversar, no un precio oficial, y el 30% está **pendiente de validar** con la Administradora.

---

## 13. Mi perfil y configuración

Se entra por el ícono de usuario (arriba) o **Mi Perfil y Ajustes** (menú del computador).

| Pestaña | Quién la ve | Qué se hace ahí |
|---|---|---|
| **Mi Perfil** | Las dos | Ver sus datos de sesión y **cambiar su contraseña** |
| **Cuentas Personal** | Administradora | Crear cuentas para el equipo, ver las que existen y **desactivar** la de un celular perdido o robado |
| **Habitaciones** | Administradora | Agregar, editar, desactivar o eliminar piezas |
| **Pensión y Banco** | Las dos | Datos de la pensión, cuenta bancaria, tarifa base, plazos |
| **Datos personales** | Administradora | Ley 21.719: borrar datos de una persona que lo pide |
| **Tutorial** | Las dos | Repetir los recorridos guiados |
| **Diagnóstico** | Las dos | Ver el estado de la conexión |

### Cambiar mi contraseña

> **Dónde entrar:** **Mi Perfil**.
> **Qué completar:** la contraseña nueva, de **al menos 12 caracteres**.
> **Cómo saber si funcionó:** aparece un mensaje de confirmación.

### Crear la cuenta de la otra administradora

> **Dónde entrar:** **Cuentas Personal**.
> **Qué completar:** nombre, correo y contraseña (mínimo 12 caracteres). No hay rol que elegir: la cuenta nueva es administradora, con el mismo acceso que la suya.
> **Qué botón presionar:** crear la cuenta.
> **Cómo saber si funcionó:** "✓ Cuenta creada exitosamente para … con rol de …", y aparece en la lista.

**Esto necesita conexión a internet.** Sin señal el sistema lo dice claramente en vez de fingir que guardó.

> **Práctica:** una cuenta por persona, nunca una compartida. Lo que hace cada una queda registrado con su nombre, y eso es lo que permite responder "¿quién anotó esto?".

### Si se pierde o roban un celular: desactivar la cuenta (Administradora)

> **Dónde entrar:** **Cuentas Personal**, en un celular que sí tenga a mano.
> **Qué botón presionar:** **Desactivar cuenta (celular perdido o robado)** en la tarjeta de la persona, y luego **Sí, desactivar**.
> **Cómo saber si funcionó:** la tarjeta queda en gris con la etiqueta **Desactivada**.

Desde ese momento la cuenta **no puede entrar ni ver datos desde ningún celular**, aunque el celular perdido siga con la sesión abierta. Lo que ya estaba anotado en el sistema **no se borra**. Si fue un error, el botón pasa a decir **Reactivar cuenta**.

- **Necesita conexión a internet.**
- No se puede desactivar la propia cuenta ni a la última Administradora.
- El celular perdido borra sus datos guardados cuando vuelva a tener señal. Si nunca la recupera, esos datos quedan en el celular, por eso conviene además tener el bloqueo de pantalla activado.
- Lo que ese celular no alcanzó a enviar antes de perderse no se puede recuperar. Se vuelve a anotar desde el cuaderno.

### Administrar las habitaciones (Administradora)

> **Dónde entrar:** **Habitaciones**.
> **Qué se puede hacer:** agregar una pieza (número y si es **individual** o **doble**), editarla, **desactivarla** o **eliminarla**.

- **Desactivar** saca la pieza del mapa y de las reservas nuevas, sin borrar su historia. Es lo que conviene en casi todos los casos. Funciona sin señal.
- **Eliminar definitivamente** **requiere conexión** y pide confirmación.

### Datos de la pensión y del banco

> **Dónde entrar:** **Pensión y Banco**.
> **Qué se puede cambiar:** nombre de la pensión, WhatsApp de contacto, correo de contacto, banco, tipo de cuenta, titular y RUT del titular, **tarifa base por noche** del turista, y los **días de plazo** antes de borrar los nombres ya facturados.

Estos datos **salen impresos** en el comprobante del turista y en los mensajes de WhatsApp. El correo sirve además como canal para que una persona ejerza sus derechos sobre sus datos.

> **Práctica:** revise estos datos **antes** de mandar el primer voucher a un turista. Si la cuenta bancaria está mal escrita, el turista transfiere a ninguna parte.

---

## 14. Trabajar sin internet

En Paposo la señal móvil se corta por horas o días. El sistema está hecho para eso.

### Qué pasa cuando no hay señal

Usted sigue trabajando **igual**. Cada cosa que anota se guarda en el teléfono y se manda sola cuando vuelve la señal. No hay que apretar nada para sincronizar, ni volver a escribir nada.

La sesión también está pensada para eso: **no lo va a echar** porque se venció el acceso mientras no había internet.

### Qué sí funciona sin señal

- Ver las piezas, el calendario y las listas.
- Registrar ingresos y salidas.
- Registrar aseos (rápidos, detallados y correcciones).
- Anotar consumos, colaciones y correcciones de consumo.
- Crear reservas de turista y cancelarlas.
- Cargar nómina, reservar cupos e identificarlos.
- **Guardar justificaciones** de diferencias.
- Registrar compras.
- Registrar el cierre de facturación.

### Qué necesita conexión (y el sistema lo dice)

| Acción | Por qué |
|---|---|
| **Recalcular la conciliación** del día | El cálculo vive en el servidor |
| **Crear una cuenta** de usuario | La cuenta se crea en el servidor |
| **Desactivar o reactivar** una cuenta | El corte de acceso se hace en el servidor |
| **Eliminar una habitación** definitivamente | Protección contra borrados accidentales |
| **Borrar datos personales** de una persona | Tiene que quedar constancia en el servidor |

En todos estos casos el sistema avisa antes y le dice que lo puede hacer cuando vuelva la señal. **Nunca le dice "listo" si no se hizo.**

### Los registros rechazados (el caso rojo)

A veces el servidor **no acepta** algo que usted anotó. El caso típico: dos teléfonos tomaron la misma cama mientras ninguno tenía señal.

> **Cómo se ve:** el indicador de red se pone rojo: **"N registros necesitan revisión"**.
> **Qué hacer:** tóquelo. Se abre la lista de lo que no se aceptó, con su explicación.
> **Importante:** esos registros **no están sincronizados**, aunque el resto ya se haya enviado.
> **Qué botón presionar:** después de resolver el caso en la realidad (por ejemplo, poner al pasajero en otra pieza), marque el registro como revisado.

> **Práctica:** si dos personas van a usar el sistema al mismo tiempo sin señal, pónganse de acuerdo antes sobre quién toca las reservas. El sistema avisa del choque, pero no puede decidir por ustedes a quién le toca la cama.

---

## 15. Protección de datos personales

La **Ley N° 21.719** rige en Chile desde diciembre. Esto es lo que el sistema hace al respecto, en palabras simples.

### Los nombres se borran solos después de facturar

Pasados los **días de plazo configurados** (inicialmente **7**) desde el cierre de la facturación mensual de una empresa, el sistema **borra los nombres y RUT de los trabajadores** de esa nómina, y también el nombre del supervisor que autorizó las justificaciones.

**No se borra la cuenta.** Las raciones, las fechas, los montos y el libro de consumos quedan **intactos**: lo único que desaparece es el nombre legible. La cuenta sigue siendo defendible; lo que ya no queda es el dato personal que no hace falta guardar.

> La **nómina física firmada sigue siendo el respaldo legal.** Si alguna vez hay que probar quién era, es con ese papel. Guárdelo.
>
> El plazo de 7 días está **propuesto y pendiente de validar** con la Administradora. Se cambia en **Mi Perfil → Pensión y Banco**.

### Si una persona pide que borren sus datos

> **Quiero:** atender a un trabajador o turista que pide por escrito que borren sus datos.
> **Dónde entrar:** **Mi Perfil → Datos personales** (solo Administradora).
> **Qué completar:** busque a la persona por **nombre o RUT**, y escriba el **motivo** de la solicitud (al menos 5 letras; por ejemplo "solicitud escrita del titular del 20/11/2026").
> **Qué botón presionar:** **Confirmar eliminación**.
> **Cómo saber si funcionó:** aparece un mensaje de éxito y el nombre queda reemplazado por una marca de anonimizado.

**Necesita conexión**, porque la constancia tiene que quedar en el servidor. Sin señal puede buscar, pero no confirmar: el sistema lo dice.

Queda registrado quién lo hizo, cuándo y con qué motivo. **El plazo legal para responder una solicitud es de 30 días.**

> **Práctica:** pida la solicitud **por escrito** (un WhatsApp sirve) y copie en el motivo de dónde viene. Lo que protege a la pensión no es haber borrado: es poder demostrar por qué y cuándo se borró.

---

## 16. Buenas prácticas: listas para pegar en la pared

### Las diez reglas de oro

1. **Anote en el momento.** La comida se anota al servirla, no a fin de día.
2. **Una cuenta por persona.** Nunca compartir la sesión.
3. **Mire el círculo de red** dos veces al día. Si está rojo, actúe hoy.
4. **No espere a tener señal** para trabajar. Anote igual.
5. **Justifique las diferencias el mismo día**, con el nombre del supervisor.
6. **Nunca borre ni edite** un consumo o un aseo: corríjalo, con su motivo escrito.
7. **Escriba las justificaciones completas**, pensando en quién las va a leer en tres meses.
8. **Revise la prefactura con la empresa antes de cerrar** el mes.
9. **Respalde** la base de datos una vez al mes, antes de cerrar.
10. **Guarde la nómina física firmada.** Es el respaldo legal.

### Lo que conviene no hacer

| No haga esto | Porque |
|---|---|
| Anotar las comidas de todo el día a la noche, de memoria | Es exactamente el descuadre que este sistema vino a evitar |
| Compartir una sola cuenta entre las dos | Se pierde quién hizo qué |
| Dejar las diferencias sin justificar "para fin de mes" | A fin de mes nadie recuerda el motivo ni está el supervisor |
| Cerrar el mes sin mirar la prefactura | Cerrar es decir "esto ya lo facturé" |
| Cambiar la dirección con la que entra en el celular | El teléfono lo toma como otra aplicación y parte de cero |
| Eliminar una habitación cuando solo quiere sacarla un tiempo | Para eso está **desactivar**, que conserva la historia |
| Cargar el IVA por separado en una boleta de combustible | El impuesto específico hace que no cuadre |
| Suponer que WhatsApp envió solo | Siempre hay que apretar **Enviar** en WhatsApp |

### Las cuatro listas de control

**Cada mañana**
- [ ] Mirar el indicador de red (y resolver los rojos)
- [ ] Revisar los aseos pendientes
- [ ] Revisar las llegadas de hoy

**Cada noche**
- [ ] Ver el resumen del día en Consumos
- [ ] Registrar los aseos que falten
- [ ] Mirar el indicador de red

**Cada semana (Administradora)**
- [ ] Justificar las diferencias pendientes
- [ ] Registrar las compras con sus boletas
- [ ] Mirar el color del velocímetro

**Cada mes (Administradora)**
- [ ] Revisar que no queden días pendientes de justificar
- [ ] Descargar la prefactura y revisarla con la empresa
- [ ] Descargar la planilla para la contadora
- [ ] Cerrar la facturación del período
- [ ] Hacer el respaldo

---

## 17. Mensajes que pueden aparecer y qué hacer

| El sistema dice | Qué pasó | Qué hacer |
|---|---|---|
| "No se pudo ingresar. Revisa tu usuario y contraseña" | Correo o contraseña mal escritos | Escribir de nuevo con calma; usar el ojito para ver la contraseña |
| "No se pudo completar la reserva: la cama se ocupó recientemente" | Alguien tomó esa cama mientras llenaba el formulario | Elegir otra pieza u otra fecha (el sistema dice con cuál choca) |
| "Cama reservada · Falta identificar a la persona" | Es un cupo de empresa sin nombre | Ir a Empresas → Nómina y Camas → **Identificar cupo** |
| "Ya registrado" al anotar una comida | Esa ración ya estaba anotada (doble toque) | Nada: está bien anotada una sola vez |
| "Quedaron N sin almuerzo" | Después del lote hay gente sin ese servicio | Revisar si se le pasó alguien; si corresponde, anotarlos |
| "Días con diferencias pendientes (N)" al cerrar el mes | Falta justificar esos días | Ir a Conciliación y justificar cada uno |
| "N registros necesitan revisión" (rojo) | El servidor rechazó algo | Tocarlo, leer el motivo, resolverlo y marcarlo como revisado |
| "Se requiere conexión a Internet para…" | Esa acción solo se puede hacer con señal | Hacerla cuando vuelva la señal |
| "Guardado en este teléfono, pendiente de sincronización" | Está bien guardado, esperando señal | Nada |
| "No hay productos cargados en el catálogo de colaciones" | Nadie creó productos extra todavía | La Administradora los carga en **Productos extra** |
| "No quedan camas libres" | Todas las camas del contrato están tomadas | Liberar camas de quienes ya se fueron, o ampliar el contrato |

**Cuando algo no se entiende:** toque el botón **¿Cómo funciona?** o el botón con la **"i"** de esa pantalla. Si el problema persiste, anote **qué estaba haciendo y qué decía el mensaje** antes de llamar a soporte: con eso se resuelve en minutos lo que de otra forma toma horas.

---

## 18. Cuidado del sistema (respaldos y mantenimiento)

Esto se hace en el **computador** donde está instalado el sistema, en la carpeta `instalacion`. Son archivos de doble clic, y `LEEME.txt` los explica uno por uno.

| Archivo | Para qué | Cuándo usarlo |
|---|---|---|
| **levantar.bat** | Prender el sistema y abrir la página | Cada vez que se prende el computador |
| **detener.bat** | Apagar el sistema sin borrar nada | Al final del día, si quiere |
| **estado.bat** | Ver si está funcionando | Cuando algo parece raro |
| **respaldar.bat** | Guardar una copia de la base de datos | **Una vez al mes, y siempre antes de cerrar la facturación** |
| **restaurar.bat** | Volver a una copia anterior | Solo si se perdieron datos (reemplaza los actuales) |
| **clave-nueva.bat** | Poner contraseña nueva a quien la olvidó | Cuando alguien no puede entrar |
| **confiar-certificado.bat** | Que el navegador confíe en el sistema | Una sola vez, después de instalar |
| **actualizar.bat** | Aplicar una versión nueva sin perder datos | Cuando el equipo entregue una versión nueva |
| **logs.bat** | Ver los registros técnicos | Solo si soporte lo pide |
| **desinstalar.bat** | Borrar el sistema y **todos** los datos | Casi nunca; pide confirmación dos veces |

> **La práctica que salva:** **respalde antes de cualquier cosa grande** (cerrar el mes, actualizar, restaurar). Los respaldos quedan con la fecha en el nombre, en `instalacion/respaldos/`. Un respaldo que nunca se hizo no sirve de nada el día que se necesita.

---

## 19. Lo que el sistema NO hace

Decirlo claro evita esperar algo que no va a pasar:

- **No cobra ni recibe pagos.** No hay tarjetas ni pasarelas de pago: la transferencia o el efectivo se manejan aparte, como siempre.
- **No lleva un registro de pagos.** El sistema sabe qué se consumió y cuánto hay que facturar; **no** sabe si la empresa ya pagó.
- **No tiene firma digital.** La nómina física firmada sigue siendo el respaldo legal.
- **No manda mensajes solo.** Abre WhatsApp con el texto listo, pero usted aprieta Enviar.
- **No manda correos.** No hay recuperación de contraseña por correo: se arregla desde el computador con `clave-nueva.bat`.
- **No permite que alguien se cree su propia cuenta.** Las cuentas las crea la Administradora.
- **No descuenta de la factura** las raciones que no se consumieron: la regla es contrato completo.
- **No confirma su ganancia líquida.** El velocímetro es una estimación a partir de lo que usted registró.

### Lo que todavía está por validar con la Administradora

Dicho con honestidad, porque son decisiones de negocio, no del sistema:

- Los cortes del semáforo (**30%** y **15%**) y el margen de referencia del **30%** para la tarifa mínima.
- Que la **colación** se facture por consumo real y no por contrato completo.
- El plazo de **7 días** para borrar los nombres después de facturar, y cómo se aplica al terminar un contrato.

---

## 20. Diccionario de palabras del sistema

| Palabra | Qué significa acá |
|---|---|
| **Pieza / Habitación** | El cuarto. Puede tener una o dos camas |
| **Cama** | Cada cama dentro de una pieza. Las empresas reservan **camas**, no piezas |
| **Reserva** | El compromiso de una cama para ciertas fechas. No cobra nada |
| **Ingreso (check-in)** | Registrar que la persona llegó. La pieza pasa a amarillo |
| **Salida (check-out)** | Registrar que la persona se fue. La pieza pasa sola a rojo (aseo) |
| **Aseo diario** | La limpieza de todos los días de una pieza ocupada |
| **Recambio de salida** | La limpieza completa después de que alguien se va |
| **Consumo / Ración** | Cada desayuno, almuerzo, cena, colación o noche de cama |
| **Colación / Extra** | Comida adicional con precio aparte, del catálogo de productos |
| **Noche de cama** | El cobro por dormir. El sistema lo genera solo, a medianoche |
| **Contrato** | El acuerdo con una empresa: fechas, cuántas personas y tarifa |
| **Cantidad contratada** | Cuántas personas pactó la empresa. **Es lo que se factura** |
| **Nómina** | La lista de trabajadores de un contrato |
| **Cupo** | Una cama reservada para la empresa que todavía no tiene nombre |
| **Conciliación** | Comparar lo contratado con lo realmente servido, día por día |
| **Diferencia / Descuadre** | Cuando lo servido no coincide con lo contratado |
| **Justificación** | El motivo tipificado + el supervisor que autorizó la diferencia |
| **Cierre de facturación** | Dejar constancia de que ese mes ya se facturó |
| **Prefactura** | El PDF con el detalle del mes, para revisar con la empresa |
| **Planilla de la contadora** | El Excel de dos hojas con consumos y diferencias |
| **Costo promedio** | Lo que cuesta en promedio un insumo, según todas sus compras |
| **Rendimiento** | Cuántas raciones salen de una compra |
| **Margen** | Lo que queda de ganancia estimada después de los costos |
| **Tarifa mínima sugerida** | Bajo qué precio no conviene firmar un contrato |
| **Anonimizar** | Borrar el nombre y el RUT, conservando la cuenta |
| **Sincronizar** | Mandar al servidor lo que quedó guardado en el teléfono |
| **Registro rechazado** | Algo que el servidor no aceptó y hay que revisar |

---

*Manual de uso del Sistema de Gestión Pensión Señora Myriam — Paposo, Antofagasta. Proyecto de Título TIHI84, Ingeniería en Informática. Verificado contra el sistema el 22/11/2026.*
