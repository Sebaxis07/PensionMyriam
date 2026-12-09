# Paquete Documental de Entrega — Sistema de Gestión Pensión Señora Miriam

**Versión del sistema:** `v1.0.0` (entrega definitiva)  
**Fecha de consolidación:** 2 de diciembre de 2026  
**Proyecto:** Proyecto de Título TIHI84 — Ingeniería en Informática  
**Defensa de título:** 23 de diciembre de 2026  
**Equipo desarrollador:** Sebastián Vásquez (Líder), Paolo Grassi, Benjamín Flores  
**Cliente:** Pensión Señora Miriam (Paposo, Región de Antofagasta, Chile)

---

## 1. Índice de documentos entregados

Este paquete contiene los **7 documentos esenciales** de operación, instalación, arquitectura, base de datos, mantenimiento, pruebas y traspaso formal del sistema.

| N.º | Documento | Archivo | Contenido principal | Público objetivo |
|---|---|---|---|---|
| 01 | **Manual de usuario** | [`01-manual-de-usuario.md`](./01-manual-de-usuario.md) | Uso paso a paso de todas las pantallas, módulos, operación sin señal y seguridad diaria en lenguaje simple. | Administradora y Encargada de Registro |
| 02 | **Manual de instalación y despliegue** | [`02-manual-instalacion-y-despliegue.md`](./02-manual-instalacion-y-despliegue.md) | Requisitos del servidor, Docker y Compose, variables de entorno, dominio, HTTPS, Cloud Firewall, primera cuenta administrativa y verificación. | Administrador de sistemas / Técnico de despliegue |
| 03 | **Manual técnico** | [`03-manual-tecnico.md`](./03-manual-tecnico.md) | Arquitectura, tecnologías y versiones fijadas, estructura del repositorio, módulos, ER resumido, Ledger, PowerSync y seguridad por rol. | Desarrolladores / Comisión evaluadora |
| 04 | **Documentación de base de datos** | [`04-documentacion-base-de-datos.md`](./04-documentacion-base-de-datos.md) | Modelo entidad-relación completo, 34 tablas, 5 vistas, 56 funciones, restricciones, Ledger inmutable, matriz RLS, `pg_cron` y 37 migraciones. | DBA / Desarrolladores / Comisión evaluadora |
| 05 | **Manual de mantenimiento y recuperación** | [`05-manual-mantenimiento-y-recuperacion.md`](./05-manual-mantenimiento-y-recuperacion.md) | Inicio/detención, actualización, respaldos cifrados (`age` + `rclone`), restauración, logs, monitoreo de recursos, solución de errores y escalamiento. | Administrador de sistemas / Operador técnico |
| 06 | **Informe de pruebas** | [`06-informe-de-pruebas.md`](./06-informe-de-pruebas.md) | Casos de prueba, resultados verificados (históricos vs. versión definitiva `v1.0.0`), evidencias, carga, sincronización, seguridad y limitaciones. | Comisión evaluadora / QA / Equipo |
| 07 | **Documento de entrega y traspaso** | [`07-documento-entrega-y-traspaso.md`](./07-documento-entrega-y-traspaso.md) | Versión entregada, inventario del ZIP, 42 HU implementadas, configuraciones pendientes, costos referenciales de terceros, responsabilidades y exclusión de mantenimiento posterior. | Clienta / Comisión evaluadora / Equipo |

---

## 2. Ruta recomendada de lectura según perfil

- **Si vas a usar el sistema día a día en la pensión (Administradora o Encargada):** lee únicamente [`01-manual-de-usuario.md`](./01-manual-de-usuario.md).
- **Si recibiste el ZIP y vas a instalar el sistema desde cero (servidor en la nube o computador local):** empieza por [`02-manual-instalacion-y-despliegue.md`](./02-manual-instalacion-y-despliegue.md) y conserva a mano [`05-manual-mantenimiento-y-recuperacion.md`](./05-manual-mantenimiento-y-recuperacion.md).
- **Si vas a auditar el código, la base de datos o continuar el desarrollo:** revisa [`03-manual-tecnico.md`](./03-manual-tecnico.md), [`04-documentacion-base-de-datos.md`](./04-documentacion-base-de-datos.md) y [`06-informe-de-pruebas.md`](./06-informe-de-pruebas.md).
- **Para el acta de cierre, alcance del entregable y exclusiones de responsabilidad:** revisa [`07-documento-entrega-y-traspaso.md`](./07-documento-entrega-y-traspaso.md).

---

## 3. Principios de trazabilidad de este paquete

1. **Fuente única de verdad:** cada tabla, versión, ruta de archivo, regla de negocio y resultado de prueba documentado aquí fue verificado contra los archivos reales del repositorio (`app/`, `db/`, `infra/`, `instalacion/`, `e2e/`, `pruebas-carga/`, `auditoria/`).
2. **Cero secretos ni datos reales:** ningún documento contiene contraseñas reales, claves privadas `age`, tokens de producción ni datos personales de huéspedes o trabajadores.
3. **Alcance del entregable:** el equipo entrega un paquete autocontenido en formato ZIP, documentado y listo para desplegar. No incluye administración del servidor, soporte técnico ni mantenimiento posterior a la entrega (ver [`07-documento-entrega-y-traspaso.md`](./07-documento-entrega-y-traspaso.md)).
