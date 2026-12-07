# Pensión Señora Miriam

*Sistema de conciliación y gestión operativa para hospedaje rural.*

Aplicación web progresiva (PWA) para administrar reservas, habitaciones, consumos y conciliación de una pensión familiar en Paposo (Región de Antofagasta, Chile), que hospeda tanto a turistas como a empresas contratistas mineras. Proyecto de título de Ingeniería en Informática (TIHI84), INACAP Antofagasta.

## Problema y enfoque

La pensión registra hoy sus consumos en un cuaderno físico y concilia manualmente contra la nómina de cada empresa contratista al cierre del mes, lo que produce descuadres difíciles de rastrear. A esto se suman la administración manual de las 12 habitaciones (9 dobles y 3 individuales, sin cantidad fija en el código ni en el esquema) y una conectividad móvil que en Paposo se corta por horas o incluso días, mientras que el Wi-Fi de la casa es permanente.

El sistema aborda esto con:

* Un **libro de consumos inmutable** (solo inserciones, sin `UPDATE`/`DELETE`) que compara diariamente lo servido contra la nómina vigente de cada contrato y expone las diferencias con una justificación tipificada, sin bloquear el cierre del día ni cambiar el monto facturado.
* Una **PWA offline-first**: cada operación se guarda localmente de inmediato y se sincroniza en segundo plano cuando vuelve la señal, con claves idempotentes para evitar duplicados al reintentar.
* Pantallas pensadas para **celulares de gama media**, con botones grandes y pocos pasos, para usuarias con alfabetización digital básica y sin computador en el lugar.

Estos mecanismos están implementados y cubiertos por pruebas automatizadas (ver [Pruebas](#pruebas)). Su efectividad en producción aún no se ha medido en campo (ver [Estado del proyecto](#estado-del-proyecto)).

## Reglas de negocio principales

Definidas y validadas con la Administradora de la pensión en las reuniones de trabajo (27 de agosto, 21 de septiembre, 3 de noviembre y 11 de noviembre de 2026).

* **Facturación por contrato completo**: si la empresa contrata 30 personas, paga por 30 aunque ese día coman 15. La conciliación detecta la diferencia y pide un motivo, pero no cambia el monto ni bloquea el cierre del día.
* **Sin abono ni garantía de reserva**: si cancelan, no se cobra nada. No hay pasarela de pago. El cobro (transferencia o efectivo) queda fuera del sistema.
* **Habitaciones con cuatro estados por color**: verde disponible, amarillo ocupada, rojo en aseo y gris en mantención. El check-out pasa la pieza a aseo automáticamente y nunca se pasa de libre a ocupada sin pasar por aseo. El aseo es diario para toda pieza ocupada.
* **Turistas extranjeros**: no se pide RUT, basta el nombre.
* **Sin firma digital**: la nómina física firmada sigue siendo el respaldo legal.
* **Costeo de insumos por Promedio Móvil Ponderado**, calculado sobre el histórico inmutable de compras.
* Todo corte de día (libro de consumos y conciliación) se calcula en la zona horaria `America/Santiago`.

Algunas funciones fueron propuestas por el equipo y no solicitadas por la clienta, como el registro detallado de aseo por cama.

## Perfiles de usuario

Dos perfiles, nombrados por función a partir de las tareas que la Administradora describió en las reuniones. Los nombres de los perfiles son del equipo.

| Perfil | Valor interno del rol | Qué puede hacer |
|---|---|---|
| **Gestión** | `administradora` | Todo lo de Día a día y además: empresas y contratos (nómina, conciliación, justificación de descuadres, cierre mensual y exportaciones), compras, insumos, recetas, costos y márgenes, resumen ejecutivo, ajustes de la pensión y del banco, creación y edición de habitaciones, cuentas de usuario y privacidad con supresión de datos. |
| **Día a día** | `encargada` | Ver y operar las piezas (check-in, check-out, aseo, mantención y cancelación de reservas de turistas), ver el calendario y crear reservas de turistas, registrar comidas y aseo, conteo de despensa sin costos y revisión de conflictos. No ve costos, márgenes, tarifas de contrato, empresas ni ajustes. |

Los permisos se aplican con Row Level Security en la base de datos y se reflejan también en la interfaz.

## Funcionalidades

### Reservas y habitaciones
Reserva de turistas y de empresas (con cupos provisionales antes de recibir la nómina), comprobante PDF y texto para WhatsApp, calendario y matriz mensual de ocupación, cancelación con motivo, check-in y check-out, y máquina de estados de habitación (Disponible, Ocupada, En aseo, Disponible, más En mantención). Gestión puede crear, editar, desactivar y eliminar habitaciones sin historial.

### Aseo
Aseo diario obligatorio con registro rápido o detallado. El libro de aseo es inmutable: las correcciones se registran como una fila nueva con su justificación.

### Empresas y trabajadores
Registro de empresas y contratos (tarifa y dotación versionadas, nunca sobrescritas), condiciones económicas del contrato, carga de nómina, asignación de trabajadores a cama y ajuste de dotación del contrato vigente.

### Consumos y conciliación
Registro de cama-noche, desayuno, almuerzo, cena y colación o plato especial por trabajador, panel de registro masivo de un toque, menú del día, conciliación diaria recalculable (esperado según el contrato vigente contra servido) y justificación tipificada del descuadre (Turno Extra, Almuerzo en Mina, Corte de Ruta, Ausencia Justificada u Otro) con el nombre del supervisor que autorizó.

### Compras y costos
Registro de compras de insumos con costeo por Promedio Móvil Ponderado sobre el histórico de compras, platos y recetas, conteo semanal de despensa, proyección de margen y tarifa mínima sugerida, con alerta visual cuando el margen cae bajo el umbral definido y editable.

### Reportes y administración
Cierre mensual con pre-factura en PDF (con firma física) y planilla Excel de dos hojas (consumos y auditoría de descuadres) para la contadora externa, resumen diario para WhatsApp, resumen ejecutivo, panel con doble modo (Modo Día a Día y Modo Gestión, controlado por rol, sin PIN), gestión de cuentas de usuario (crear, desactivar y reactivar) y un recorrido guiado por las pantallas.

### Operación sin conexión y conflictos
Persistencia local en SQLite (WASM) vía PowerSync, cola de sincronización con reintentos e indicador de operaciones pendientes. Una operación rechazada no bloquea las siguientes. Si una operación hecha sin señal es rechazada o genera un aviso al sincronizar (por ejemplo una reserva que quedó solapada, o un check-in sobre una pieza que entró en mantención), la usuaria lo ve en la pantalla **Revisión**, con el motivo en lenguaje simple y accesos directos para resolverlo. La sesión usa tokens de larga duración y la aplicación sigue siendo utilizable sin conexión aunque el token haya vencido.

> Esta agrupación describe el alcance funcional que el código del repositorio implementa a la fecha de este README. No implica que cada flujo haya sido validado en producción o aceptado formalmente por la Administradora de la pensión.

## Protección de datos personales

### Qué se guarda y por cuánto tiempo

* **Turistas**: solo el nombre. Nunca RUT ni teléfono.
* **Trabajadores de empresas contratistas**: nombre y RUT (opcional), para cuadrar contra la nómina de la empresa.
* **Consumos**: el libro solo guarda el identificador interno del trabajador. Nunca guarda nombre ni RUT.

| Dato | Dónde | Cuándo se anonimiza |
|---|---|---|
| Nombre y RUT del trabajador | `trabajador` | Cuando el contrato terminó su vigencia, se cerró la facturación y pasaron los días de gracia (7 por defecto, configurable entre 1 y 90). |
| Nombre del supervisor | `justificacion_descuadre` | Mes a mes, pasados los días de gracia desde el cierre de facturación de ese mes. |
| Nombre del turista | `reserva` | Pasados los días de gracia (7 por defecto) desde que la reserva finaliza o se cancela. |
| Consumos | `consumo` | No se modifican. Conservan sus filas y sus identificadores. |
| Respaldos | Respaldo diario cifrado | Retención de 14 días por defecto. |

La anonimización la ejecuta `pg_cron` y reemplaza el nombre y el RUT, por lo que dentro del sistema la persona deja de ser identificable. El vínculo con la persona sigue existiendo solo en la nómina física firmada, que es el respaldo legal.

### Derechos del titular y trazabilidad

* Una función protegida, disponible solo para el perfil Gestión, permite buscar a un titular, descargar su ficha en JSON y anonimizar sus datos.
* Cada carga de nómina, exportación, purga automática o supresión queda en una bitácora de acceso a datos personales. La bitácora no guarda el nombre suprimido.
* Los comprobantes y mensajes de confirmación incluyen una cláusula breve de privacidad.

### Marco legal

* La ley vigente hoy es la **Ley N.º 19.628**.
* La **Ley N.º 21.719** entra en vigencia el **15 de octubre de 2027**, tras la postergación dispuesta por la Ley N.º 21.855.
* El diseño busca alinearse con los principios de la Ley N.º 21.719: minimización, plazo de conservación, derechos del titular y trazabilidad. Esto no constituye certificación ni asesoría legal.
* Pendientes de revisión legal: la base de licitud para el tratamiento de nombre y RUT de los trabajadores, y si alojar los datos en un servidor fuera de Chile constituye transferencia internacional.

### Limitaciones conocidas (al 6 de diciembre de 2026)

* La copia local de operaciones rechazadas (`operacion_rechazada`) conserva el contenido completo de la operación, incluidos nombres, en el celular donde ocurrió. No recibe la purga del servidor.
* Los campos de texto libre de los libros inmutables (observaciones de aseo, motivo de corrección de consumo y motivo de cancelación) no se anonimizan. No se debe escribir datos personales en ellos.
* Si la facturación de un contrato no se cierra, los nombres de sus trabajadores no se anonimizan.
* Los archivos exportados (PDF, Excel y mensajes de WhatsApp) salen del control del sistema.
* Los respaldos conservan los datos anteriores a una anonimización hasta 14 días.

## Tecnologías

| Capa | Tecnología |
|---|---|
| Cliente | React 18 + TypeScript + Vite, Tailwind CSS, React Router, Zod |
| PWA / offline | vite-plugin-pwa (Workbox), PowerSync Web SDK (`@powersync/web`, `@powersync/react`), SQLite local (WASM) |
| Exportación / mensajería | pdfmake (voucher y pre-factura), ExcelJS (planilla de dos hojas), enlaces `wa.me` para WhatsApp |
| Guía de uso | driver.js (recorrido guiado) |
| Backend (Docker Compose) | PostgreSQL (imagen `supabase/postgres`, con pgTAP y pg_cron), GoTrue (autenticación), PostgREST (API REST con Row Level Security), PowerSync Service (Open Edition, replicación lógica), Caddy (HTTPS automático) |
| Cliente de API/auth | `@supabase/supabase-js` |
| Infraestructura | DigitalOcean Droplet (1 vCPU / 1 GiB + 2 GB swap), Ubuntu 24.04, respaldo diario cifrado |
| Pruebas | Vitest (cliente), pgTAP (base de datos), Playwright (E2E, incluida emulación offline) |

## Arquitectura

* **Cliente**: PWA que guarda cada operación primero en SQLite local y actualiza la pantalla de inmediato (UI optimista). Una cola de sincronización la envía al backend cuando hay señal.
* **Sincronización**: PowerSync replica de forma lógica entre Postgres y el SQLite local de cada celular. Cuando el servidor rechaza una operación o detecta un conflicto, devuelve al cliente un aviso explícito.
* **API y autenticación**: PostgREST expone las tablas de Postgres según las políticas de Row Level Security de cada rol. GoTrue emite y valida los tokens de sesión.
* **Base de datos central**: PostgreSQL con el libro de consumos como tabla append-only, conciliación diaria recalculable y tareas de `pg_cron` que generan la cama-noche, concilian el día y anonimizan datos personales.
* **Borde HTTPS**: Caddy, con certificados automáticos, frente a GoTrue, PostgREST y el servicio de PowerSync.
* Todas las reglas de negocio críticas (máquina de estados de habitación, inmutabilidad del libro de consumos, idempotencia, RLS, purga de datos personales) están descritas en `CLAUDE.md` y verificadas con pruebas pgTAP en `db/pgtap/`.

## Requisitos previos

* Node.js 20+ y npm (el repositorio no fija una versión exacta vía `.nvmrc`, se recomienda una LTS reciente compatible con Vite 5).
* Docker y Docker Compose, para levantar el backend (`infra/docker-compose.yml`).
* Un cliente de PostgreSQL (opcional, para inspección manual).

## Instalación y ejecución local

> **Atajo**: en un computador donde ya se instaló una vez, no hace falta nada
> de lo de abajo. En Windows, doble clic en `instalacion\levantar.bat`. En
> Linux o macOS, `bash instalacion/scripts/levantar.sh` (`--dev` para el
> servidor de Vite con recarga en caliente). La primera instalación completa,
> con sus requisitos, está en [INSTALACION_LOCAL.md](INSTALACION_LOCAL.md).

```bash
git clone https://github.com/Sebaxis07/PensionMyriam.git
cd PensionMyriam

# 1. Backend: Postgres + GoTrue + PostgREST + PowerSync + Caddy
cp infra/.env.example infra/.env   # editar si es necesario
cd infra && docker compose up -d && cd ..

# 2. Cliente web
cd app
cp .env.example .env               # valores de desarrollo ya preconfigurados
npm install
npm run dev
```

La aplicación queda disponible en la URL que imprime Vite (por defecto `http://localhost:5173` o `5174` según el puerto libre). El archivo `app/.env.example` documenta que la clave anónima incluida es un secreto de desarrollo desechable, generado para el `JWT_SECRET` de ejemplo de `infra/.env.example`. En un despliegue real se reemplazan ambos.

Para aplicar las migraciones y ejecutar las pruebas pgTAP contra un Postgres descartable (sin tocar ninguna base persistente):

```bash
bash db/dev-run.sh
```

## Pruebas

| Herramienta | Qué cubre | Cómo ejecutarla |
|---|---|---|
| Vitest | Lógica de hooks y features del cliente (`app/src/features/**/*.test.ts`) | `cd app && npm run test` |
| pgTAP | Reglas críticas de base de datos: inmutabilidad del libro de consumos, RLS, idempotencia, máquina de estados, purga de datos personales, entre otras (`db/pgtap/`) | `bash db/dev-run.sh` |
| Playwright | Flujos E2E, incluida la emulación de pérdida de red (`e2e/`, con credenciales centralizadas en `e2e/entorno.ts`) | Desde la raíz del repositorio: `npm run test:e2e` (equivalente a `npx playwright test -c playwright.config.ts`) |

No se reportan aquí porcentajes de cobertura ni conteos de pruebas aprobadas: esos números no están consolidados en el repositorio y no deben inferirse de los nombres de archivo.

## Estructura del repositorio

```
app/            PWA (React + Vite): screens, features por módulo, lib de PDF y sync
db/
  migrations/   Migraciones SQL incrementales (0001 a 0039)
  pgtap/        Pruebas de base de datos por regla de negocio
infra/          docker-compose.yml, Caddyfile, PowerSync, respaldo cifrado (respaldo/) y cortafuegos (firewall/)
instalacion/    Scripts de instalación y arranque local
pruebas-carga/  Scripts k6 y colección Postman
.github/        Integración continua (workflows/verificacion.yml)
e2e/            Especificaciones Playwright ejecutadas desde la raíz (npm run test:e2e)
docs/           Historias de usuario, plan de sprints, manuales y diseño
```

## Documentación

* Historias de usuario (fuente oficial de 42 HU): [`docs/historia_v2/historias_usuario.csv`](docs/historia_v2/historias_usuario.csv). El archivo [`docs/Historia_de_usuarios_v2.md`](docs/Historia_de_usuarios_v2.md) conserva solo las 30 iniciales.
* Plan de sprints: [`docs/plan-sprints.md`](docs/plan-sprints.md)
* Reglas de negocio y modelo de datos: [`CLAUDE.md`](CLAUDE.md)
* Manuales de usuario y de capacitación: [`docs/manual-usuario.md`](docs/manual-usuario.md), [`docs/entrega-final/`](docs/entrega-final/) y [`docs/capacitacion-entrega/`](docs/capacitacion-entrega/)
* Auditoría de cronograma y GitHub Projects: [`docs/auditoria/`](docs/auditoria/)
* Documentación de diseño UI por sprint: `docs/evidencia-diseno-*`, `docs/auditoria-ui-*`

## Estado del proyecto

Al 6 de diciembre de 2026, el repositorio implementa código funcional para la mayor parte de las 42 historias de usuario vigentes (base técnica y sincronización, reservas y habitaciones, consumos y conciliación B2B, costos y margen, protección de datos, cuentas y seguridad, y revisión de conflictos sin conexión), con pruebas Vitest, pgTAP y Playwright asociadas. El trabajo se desarrolla en ramas de funcionalidad y verificación que aún no se han integrado a `main`. El proyecto está en etapa de **integración y verificación**, no de operación en producción: no se cuenta con mediciones en campo de los indicadores de gestión definidos para el cierre del proyecto.

El calendario académico vigente programa la marcha blanca entre el 17 y el 30 de noviembre de 2026, antes del informe final y la **defensa del título, el 23 de diciembre de 2026**.

## Equipo

Proyecto de título, carrera de Ingeniería en Informática, INACAP Antofagasta (2026):

* Sebastián Vásquez
* Benjamín Flores
* Paolo Grassi

## Licencia

Este repositorio no incluye un archivo de licencia. El código no debe considerarse de código abierto hasta que el equipo defina y publique una licencia explícita.
