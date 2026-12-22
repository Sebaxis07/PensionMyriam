# 07 — Documento de Entrega y Traspaso

**Sistema de Gestión — Pensión Señora Myriam (Paposo)**  
**Versión entregada:** `v1.0.0` (entrega definitiva)  
**Fecha de entrega documental:** 18 de diciembre de 2026  
**Fecha de defensa de título:** 23 de diciembre de 2026  
**Proyecto:** Proyecto de Título TIHI84 — Ingeniería en Informática  
**Equipo desarrollador:** Sebastián Vásquez (Líder), Paolo Grassi, Benjamín Flores  
**Receptora / Clienta:** Administradora de Pensión Señora Myriam (Paposo, Región de Antofagasta)

---

## Índice

1. [Versión del sistema entregado y alcance del paquete](#1-versión-del-sistema-entregado-y-alcance-del-paquete)
2. [Inventario de archivos y artefactos entregados](#2-inventario-de-archivos-y-artefactos-entregados)
3. [Funcionalidades implementadas y estado de validación](#3-funcionalidades-implementadas-y-estado-de-validación)
4. [Configuraciones pendientes para el despliegue productivo](#4-configuraciones-pendientes-para-el-despliegue-productivo)
5. [Costos estimados de operación (infraestructura de terceros)](#5-costos-estimados-de-operación-infraestructura-de-terceros)
6. [Responsabilidades de la clienta](#6-responsabilidades-de-la-clienta)
7. [Exclusión expresa de mantenimiento, soporte y operación posterior](#7-exclusión-expresa-de-mantenimiento-soporte-y-operación-posterior)
8. [Constancia de entrega y recepción](#8-constancia-de-entrega-y-recepción)

---

## 1. Versión del sistema entregado y alcance del paquete

- **Identificación de la versión:** `v1.0.0` (coherente con `package.json`, `app/package.json` y este paquete documental; base de cierre en rama `feat/desactivar-cuenta`, commit base `a96863f` más commits de consolidación `v1.0.0`).
- **Modalidad de entrega:** el equipo entrega el sistema completo en un **archivo ZIP autocontenido, documentado y preparado para desplegar**, sin secretos reales ni datos personales de terceros.
- **Reproducibilidad:** las imágenes Docker (`supabase/postgres:15.8.1.049`, `supabase/gotrue:v2.163.0`, `postgrest/postgrest:v12.2.3`, `journeyapps/powersync-service:1.26.1`, `caddy:2.8-alpine`, `node:22-alpine`, `age v1.2.1`) y dependencias (`package-lock.json`) tienen versiones fijadas sin etiquetas `latest`, permitiendo a cualquier profesional informático instalar y operar el sistema siguiendo exclusivamente [`02-manual-instalacion-y-despliegue.md`](./02-manual-instalacion-y-despliegue.md) y [`05-manual-mantenimiento-y-recuperacion.md`](./05-manual-mantenimiento-y-recuperacion.md).

---

## 2. Inventario de archivos y artefactos entregados

| Carpeta / Archivo | Descripción del contenido |
|---|---|
| `app/` | Código fuente completo de la PWA (React 18, TypeScript 5, Vite 5, Tailwind 3, PowerSync Web SDK, pdfmake, ExcelJS, 82 archivos / 548 pruebas Vitest) y plantilla `app/.env.example`. |
| `db/` | 51 archivos de migración SQL idempotentes (`0001_init.sql` a `0050_quitar_referencia_venta_particular.sql`, con prefijo `0029` compartido), 49 suites pgTAP (469 aserciones), script `db/dev-run.sh`, script de reversa (`0030`) y scripts de datos de demostración. |
| `infra/` | `docker-compose.yml` con versiones fijadas, `Caddyfile` con cabeceras de seguridad, `powersync/config.yaml` (7 buckets por rol), `mailer/` (Node 22 + Resend + 6 tests), `respaldo/` (`Dockerfile` con `age` + `rclone` + `respaldo-diario.sh`), `firewall/` (scripts DigitalOcean Cloud Firewall y UFW) y `.env.example`. |
| `instalacion/` | Scripts de instalación, arranque, detención, cambio de clave, respaldo y restauración para Windows (`.bat`/`.ps1`) y Linux/macOS (`.sh`), más `reparar-propietarios.sql` y `generar-jwt.cjs`. |
| `e2e/` y `playwright.config.ts` | 23 suites Playwright de extremo a extremo (75 pruebas, incluyendo offline y desactivación de cuentas). |
| `pruebas-carga/` | Scripts k6 (`cp14-carga-30-vus.js`, `cp15-rafaga-270-filas.js`, `cp14w-escritura-30-vus.js`, `cp15w-rafaga-270-escrituras.js`), monitor `cp16-memoria-bajo-carga.sh`, script `ejecutar-todo.sh` y colección Postman. |
| `.github/workflows/verificacion.yml` | Pipeline CI de 3 trabajos (`cliente`, `base-de-datos`, `extremo-a-extremo`). |
| `docs/entrega-final/` | Paquete documental definitivo: `README.md` y los 7 documentos esenciales (`01` a `07`). |
| `docs/capacitacion-entrega/` | Material complementario de capacitación (guion, casos prácticos, evaluación y guía rápida). |
| `auditoria/` | Logs y capturas de referencia de la auditoría técnica del 30/11/2026. |

> **Verificación de privacidad:** el ZIP de entrega **no incluye** archivos `.env` reales, claves privadas `age`, archivos `rclone.conf`, certificados privados ni dumps con datos personales reales.

---

## 3. Funcionalidades implementadas y estado de validación

El alcance funcional congelado comprende **42 Historias de Usuario (HU-01 a HU-42)** organizadas en **10 Épicas** (fuente oficial: [`docs/historia_v2/historias_usuario.csv`](../../docs/historia_v2/historias_usuario.csv)) más los requisitos no funcionales **RNF-01 a RNF-06**.

| Épica | Historias | Estado de implementación | Estado de validación |
|---|---|---|---|
| **EP-01** Reservas y Ocupación | HU-01 a HU-04 | **Implementada** (sin abono, sin RUT obligatorio para turistas, voucher PDF, WhatsApp `wa.me`, rack mensual dinámico de 12+ piezas, cancelación) | Validada en Vitest y pgTAP histórico *(nota: no se solicita RUT a turistas nacionales ni extranjeros)* |
| **EP-02** Ciclo de Vida de Habitaciones | HU-05 a HU-10 | **Implementada** (4 estados por color, check-in, check-out automático a Aseo, aseo diario obligatorio, mantención con motivo, CRUD dinámico de piezas) | Validada en Vitest y pgTAP histórico |
| **EP-03** Consumos B2B y Conciliación | HU-11 a HU-21 | **Implementada** (empresas, contratos versionados, cupos, nómina, Ledger inmutable, lote masivo, extras, conciliación nocturna `pg_cron`, justificaciones, cierre mensual, PDF pre-factura, Excel 2 hojas, resumen WhatsApp) | Validada en Vitest y pgTAP histórico *(pendiente confirmar texto "más IVA" con la clienta)* |
| **EP-04** Control de Costos y Margen | HU-22 a HU-26 + v2 | **Implementada** (compras PMP, rendimiento, stock y conteo semanal, platos/recetas/menú del día, venta particular al paso, varianza, semáforo de margen y tarifa sugerida) | Validada en Vitest (incluye coherencia Resumen/Detalle) y pgTAP |
| **EP-05** Operación Offline y Sync | HU-27 a HU-29, HU-42 | **Implementada** (SQLite WASM, cola persistente `ps_crud`, idempotencia `uuid_idempotente`, aviso de red inmediato, detección y reversión de rechazos `23P01`/`23505`/RLS) | Validada en Vitest; **pendiente** corrida E2E en Docker limpio y prueba de campo multi-día |
| **EP-06** Dashboard Doble Modo | HU-30 | **Implementada** (Modo Día a Día / Modo Gestión para las dos cuentas con rol único `administradora`) | Validada en Vitest y auditoría visual |
| **EP-07** Ley N.º 21.719 | HU-31 a HU-34 | **Implementada** (minimización, cláusula en PDF/WhatsApp, purga nocturna automática post-cierre sin tocar `consumo`, supresión individual ARCO con bitácora) | Validada en Vitest y pgTAP histórico *(plazo de gracia por defecto 7 días, configurable)* |
| **EP-08** Gestión de Usuarios y Seguridad | HU-35, HU-36 + `0035`/`0037` | **Implementada** (alta atómica >= 12 chars, bloqueo de 255 claves comunes, aislamiento de directorio, desactivación/reactivación inmediata de cuentas, reset por correo Resend opcional) | Validada en Vitest y `mailer` tests; **pendiente** corrida pgTAP `34`–`36` y E2E `desactivar-cuenta` en Docker |
| **EP-09** Guía Contextual Dashboard | HU-37 | **Implementada** (modal explicativo y plan de acción en tarjeta de Conciliación) | Validada en Vitest |
| **EP-10** Configuración e Identidad | HU-38 a HU-41 | **Implementada** (alto contraste, configuración editable de negocio replicada offline, tour guiado `driver.js`, catálogo de productos extra) | Validada en Vitest |

### Alcance explícitamente excluido del sistema
- Pasarelas de pago, cobros con tarjeta o registro contable de transferencias/efectivo (RNF-05).
- Firma electrónica legal (la nómina física firmada sigue siendo el respaldo legal).
- Integración con WhatsApp Business API pagada (se usan enlaces gratuitos `wa.me`).
- Facturación electrónica tributaria ante el SII.

---

## 4. Configuraciones pendientes para el despliegue productivo

Las siguientes tareas corresponden exclusivamente al momento del despliegue en infraestructura de producción (detalladas paso a paso en [`02-manual-instalacion-y-despliegue.md`](./02-manual-instalacion-y-despliegue.md) y [`05-manual-mantenimiento-y-recuperacion.md`](./05-manual-mantenimiento-y-recuperacion.md)):

| # | Configuración pendiente | Responsable en despliegue | Archivo / Referencia |
|---|---|---|---|
| 1 | Contratar y aprovisionar servidor Linux (Ubuntu 24.04, mínimo 1 vCPU / 1 GiB RAM + 2 GB swap) | Clienta / Técnico contratado | Manual 02 §1 |
| 2 | Registrar dominio y apuntar registro DNS `A` a la IP del servidor | Clienta / Técnico contratado | Manual 02 §5 |
| 3 | Generar secretos únicos (`infra/.env` y `app/.env` con `generar-jwt.cjs`) y compilar `app/dist` | Técnico de despliegue | Manual 02 §3–§4 |
| 4 | Generar par de claves `age`, cargar clave pública en `infra/.env` y resguardar `clave-privada-age.txt` fuera del servidor | Técnico de despliegue / Clienta | Manual 05 §3.1 |
| 5 | Configurar `rclone.conf` (ej. Google Drive) y verificar con `--probar-copia-externa` | Técnico de despliegue | Manual 05 §3.2 |
| 6 | Aplicar cortafuegos (`aplicar-cloud-firewall.sh` y `configurar-ufw.sh`) restringiendo SSH al administrador | Técnico de despliegue | Manual 02 §6 |
| 7 | *(Opcional)* Configurar `RESEND_API_KEY` y dominio verificado para reset de contraseña por correo | Técnico de despliegue | Manual 02 §4.2 |
| 8 | Crear la primera cuenta real de Administradora y las cuentas del personal; validar parámetros en **Mi Perfil** (tarifa base, CuentaRUT, días de gracia Ley 21.719) | Técnico de despliegue / Clienta | Manual 02 §7.2 |
| 9 | Ejecutar la batería completa (`db/dev-run.sh`, `npm run test:e2e` y `pruebas-carga/`) en un entorno con Docker antes de pasar a uso productivo real | Técnico de despliegue | Manual 06 §4 y §7 |

---

## 5. Costos estimados de operación (infraestructura de terceros)

> **Aclaración fundamental:** los montos siguientes corresponden **únicamente a estimaciones referenciales de servicios externos de terceros** (nube y dominio) vigentes en el mercado si la clienta decide desplegar el sistema en Internet. **No constituyen un cobro del equipo de desarrollo**, el cual entrega el software sin costo de licencia ni tarifa de mantenimiento.

| Concepto (proveedor externo) | Costo referencial estimado | Comentario |
|---|---|---|
| **Servidor en la nube** (ej. DigitalOcean Basic Droplet 1 vCPU / 1 GiB RAM / 25 GB SSD) | ~US\$6 / mes | Opcional: snapshots semanales automáticos (+20%, ~US\$1,20/mes). |
| **Dominio web** (ej. `.cl` en NIC Chile o `.com`) | ~US\$10 – US\$15 / año | Renovación anual directa con el registrador. |
| **Certificado HTTPS (TLS)** | \$0 | Emitido y renovado automáticamente por Caddy / Let's Encrypt. |
| **Almacenamiento de respaldos cifrados (`rclone`)** | \$0 (plan gratuito) | Google Drive gratuito (15 GB) es ampliamente suficiente para dumps cifrados de ~3 MB con retención de 14 días. |
| **Correo de restablecimiento (Resend, opcional)** | \$0 (plan gratuito) | Hasta 3.000 correos/mes sin costo; prescindible si se usa cambio de clave por script. |
| **Licencias de software, PDF, Excel, WhatsApp** | \$0 | 100% software libre / open-source y enlaces `wa.me` sin API pagada. |
| **Cobro del equipo desarrollador por operación o soporte** | **No aplica (excluido)** | Ver sección 7. |

*Alternativa de costo de infraestructura \$0:* operar en modo red local (computador existente de la pensión) mediante los instaladores de `instalacion/`, asumiendo que el computador permanezca encendido durante la operación.

---

## 6. Responsabilidades de la clienta

A partir de la recepción del paquete entregable, corresponden exclusivamente a la clienta (o al tercero técnico que ella decida contratar):

1. **Infraestructura y pagos a terceros:** contratar, renovar y administrar directamente (si despliega en la nube) el servidor, dominio y cuentas externas (Google Drive, Resend).
2. **Operación diaria y buenas prácticas:** utilizar siempre la misma URL/PWA instalada en los celulares, sincronizar periódicamente al disponer de conexión y revisar los avisos de operaciones rechazadas.
3. **Seguridad física de dispositivos y credenciales:** mantener activo el **bloqueo de pantalla (PIN/huella)** en todos los celulares —crítico dada la limitación offline en caso de robo antes de que el equipo vuelva a conectarse—, custodiar contraseñas y resguardar la clave privada `clave-privada-age.txt` fuera del servidor.
4. **Respaldo legal y cumplimiento:** conservar las nóminas físicas firmadas por los supervisores de empresas contratistas como respaldo legal y atender las solicitudes de derechos ARCO dentro del plazo legal de la Ley N.º 21.719.
5. **Administración de cuentas:** crear, desactivar o reactivar cuentas de colaboradoras desde **Mi Perfil → Cuentas del personal** y revisar periódicamente el estado de respaldos.

---

## 7. Exclusión expresa de mantenimiento, soporte y operación posterior

El presente proyecto corresponde a un desarrollo académico realizado en el marco de la asignatura **Proyecto de Título TIHI84 (Ingeniería en Informática)**, con cierre y defensa fijada para el **23 de diciembre de 2026**.

En consecuencia, se deja constancia explícita de que:

1. **El entregable del equipo consiste únicamente en el paquete ZIP documentado y preparado para desplegar**, descrito en la sección 2.
2. **El equipo desarrollador NO asume compromisos ni responsabilidad alguna sobre:**
   - Administración, monitoreo o operación del servidor de producción.
   - Periodos de marcha blanca, disponibilidad continua, tiempos de respuesta o acuerdos de nivel de servicio (SLA).
   - Mantenimiento correctivo, adaptativo o evolutivo posterior a la entrega.
   - Soporte técnico a usuarias finales, recuperación ante desastres, ejecución de respaldos o restablecimiento manual de contraseñas.
   - Renovación de dominios, servidores, certificados o cualquier costo operativo ante terceros.
3. Cualquier servicio futuro de despliegue, soporte técnico, administración de infraestructura o desarrollo de nuevas funcionalidades requerirá un **acuerdo formal independiente y por escrito** entre las partes, fuera del alcance de este proyecto de título.

---

## 8. Constancia de entrega y recepción

Mediante la firma de esta constancia, las partes dejan registro de la entrega del paquete ZIP versión `v1.0.0` junto con sus 7 documentos técnicos y de usuario, declarando conocer el alcance, las configuraciones pendientes de despliegue y la exclusión de mantenimiento posterior.

| Rol | Nombre | Firma | Fecha |
|---|---|---|---|
| **Entrega — Líder de Proyecto** | Sebastián Vásquez | ___________________________ | ____ / ____ / 2026 |
| **Entrega — Integrante** | Paolo Grassi | ___________________________ | ____ / ____ / 2026 |
| **Entrega — Integrante** | Benjamín Flores | ___________________________ | ____ / ____ / 2026 |
| **Recepción — Clienta / Administradora** | ___________________________ | ___________________________ | ____ / ____ / 2026 |
