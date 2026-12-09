# Sistema de Gestión – Pensión Señora Myriam (Paposo)

Proyecto de Título TIHI84 (Ingeniería en Informática). Cierre y defensa: 12/12/2026.
Equipo: Sebastián Vásquez (líder), Paolo Grassi, Benjamín Flores. Metodología: Scrum, sprints con Sprint Review alineados a las reuniones con la clienta.
Idioma: código y nombres de tablas en español (como el modelo de datos); commits y comentarios en español.

## Contexto de negocio
Microempresa familiar de hospedaje y alimentación. 12 habitaciones (9 dobles y 3 individuales), sin cantidad fija en el código ni en el esquema. Clientes: turistas (tarifa base configurable, por defecto $15.000/noche todo el año) y empresas contratistas mineras (tarifa especial cama + alimentación, estadías de meses a 2 años).
Dolor central: descuadre entre el cuaderno de consumos de la pensión y la nómina de la empresa contratista.
Usuarias: dos personas, ambas con el único rol `administradora`: María (Administradora) y la señora Myriam (dueña del negocio). Tienen el mismo acceso y cada acción queda registrada a nombre de su propia cuenta. No existe un rol de Encargada: lo definió el equipo en el diseño y se retiró. Solo usan celulares (2). Alfabetización digital básica. NO hay computador.
Conectividad: Wi-Fi permanente en la casa, pero la señal móvil de Paposo se corta por horas o días.
=> Todo debe ser mobile-first, simple, con botones grandes, pocas pantallas y cero jerga técnica.

## Stack decidido (ES2, no cambiar sin consultar)
Cliente: PWA con React + Vite + TypeScript, vite-plugin-pwa (Workbox), Tailwind CSS, React Router, Zod, pdfmake (voucher y pre-factura), ExcelJS (Excel de 2 hojas), enlaces wa.me para WhatsApp (sin API de WhatsApp Business).
Offline-first: PowerSync Web SDK (@powersync/web, @powersync/react), SQLite local (WASM), cola de subida con reintentos. Optimistic UI.
Backend (autoalojado con Docker Compose): PostgreSQL (imagen Supabase, pg_cron), GoTrue (auth), PostgREST + Row Level Security, PowerSync Service (Open Edition, replicación lógica), Caddy (HTTPS automático).
Cliente de API/auth: supabase-js.
Infra: DigitalOcean Droplet 1 vCPU / 1 GiB (+2 GB swap), Ubuntu 24.04, respaldo diario cifrado con rclone + age. Cuidar el consumo de memoria.
Pruebas: Vitest (cliente), pgTAP (BD), Playwright (E2E, incluye emulación offline), k6 (carga), Lighthouse (PWA).
CI: GitHub Actions. Ramas por Sprint, PRs.

## Reglas de negocio (oficiales)
- Dos usuarias, un único rol (`administradora`): María (Administradora) y la señora Myriam (dueña). Ambas tienen el mismo acceso y cada acción queda registrada a nombre de su propia cuenta. 100% desde celulares (2 dispositivos), interfaz mobile-first, botones grandes y sin jerga técnica.
- SIN abono ni garantía de reserva. Si cancelan, no se cobra nada. No integrar pasarelas de pago ni tabla de pagos (RNF-05). Pago por transferencia o efectivo fuera del sistema.
- Turistas: tarifa base configurable (por defecto $15.000/noche todo el año). Turistas extranjeros: no se pide RUT, basta el nombre.
- Habitaciones con cantidad dinámica (hoy 12: 9 dobles y 3 individuales) y 4 estados por color: verde=Disponible, amarillo=Ocupada, rojo=En aseo, gris=En mantención.
- Ciclo obligatorio de aseo: nunca se puede pasar de Libre a Ocupada sin pasar por Aseo. Check-out => En aseo automático. "Aseo completado" => Disponible.
- Aseo DIARIO obligatorio para toda pieza ocupada (no cada 2–3 días).
- Contratos versionados (`contrato_empresa`) y facturación por CONTRATO COMPLETO: headcount y tarifa convenida viven versionados por vigencia, nunca fijos en `empresa`. Si la empresa contrata 30 personas paga por 30 aunque ese día coman 15. La conciliación diaria compara esperado (`headcount` vigente) vs. servido y pide justificación tipificada (Turno Extra, Almuerzo en Mina, Corte de Ruta, Ausencia Justificada, Otro) + nombre del supervisor que autorizó, pero NO cambia el monto facturado ni bloquea el cierre del día.
- Sin firma digital: la nómina física firmada sigue siendo el respaldo legal.
- Consumos = libro contable inmutable (Ledger). Prohibido UPDATE/DELETE en `consumo`. Las correcciones son una nueva fila con `consumo_corregido_id` y justificación (RNF-03). 5 tipos: `cama_noche` (pg_cron), `desayuno`, `almuerzo`, `cena` y `colacion` (siempre con `producto_extra`).
- Toda operación reintentable (aseo, consumo, stock, sync) lleva `uuid_idempotente` (RNF-06). Todo corte de día usa `America/Santiago`.
- Costos, stock, recetas y margen:
  - Costeo de insumos por Promedio Móvil Ponderado (PMP) calculado por trigger sobre el histórico inmutable de `compra_insumo`; cálculos normalizados en `unidad_base` (`g`, `ml`, `unidad`) con `insumo_unidad_conversion`.
  - Stock físico *append-only* (`movimiento_stock`: `conteo` con `momento`, `ajuste` y `merma` con motivo obligatorio) y conteo configurable (`conteo_insumo_config`, cobertura confiable ≥ 60%).
  - Platos, recetas versionadas *append-only* (`receta_version`, `receta_item` con merma de cocina y `vigente_desde` ≤ hoy), un solo plato estándar por tipo de comida y `menu_dia` para calcular consumo teórico.
  - Varianza real vs. teórico (≤ 5% verde, 5%–10% amarillo, > 10% rojo; sugerencia "Revisar receta" solo tras 2 períodos consecutivos / 3 conteos con ≥ 80% de cobertura) y cobertura de stock en días (promedio 7 días, mínimo 3 días).
  - Vigencia de costos (recordatorio a los 7 días, Provisional/gris a los 15+ días) y `declaracion_sin_compras` *append-only* offline-first.
  - Semáforo de margen configurable (`config_costos`): referencia $3–4 millones/mes (~50% margen neto), umbrales por defecto verde ≥ 30%, amarillo 15%–30%, rojo < 15%; supuesto provisional sin compras de $14.000/día por trabajador.
- Ley 21.719 (datos personales): 7 días después de cerrar la facturación mensual (o de finalizar/cancelar una reserva de turista), `pg_cron` anonimiza `trabajador` (nombre, RUT), `justificacion_descuadre` (supervisor) y datos personales de turistas (`huesped_nombre`, `huesped_telefono`). Nunca toca `consumo`.
- Compra de insumos: la registra cualquiera de las dos administradoras (RLS da INSERT en `compra_insumo` al rol `administradora`, que es el único que existe).
- Sesión: tokens de GoTrue de larga duración; la PWA debe seguir siendo utilizable offline aunque el token haya vencido (no bloquear la cola local por sesión expirada). Sin autorregistro ni SMTP: reseteo de contraseña es un procedimiento manual del equipo por SSH, documentado aparte.
- Reglas de ocupación y resolución de conflictos offline (ver migración `0044_ocupacion_y_prioridad_conflictos.sql`):
  - **Prohibición de habitaciones compartidas entre desconocidos:** aunque existan habitaciones de 2 camas (9 dobles), nunca se asignan camas de una misma habitación a turistas o personas desconocidas entre sí; una reserva individual ocupa la habitación completa. (Solo trabajadores de un mismo `contrato_empresa_id` pueden compartir camas dentro de una misma habitación doble).
  - **Prioridad comercial en sincronización offline (Empresa vs. Turista):** si durante un corte de señal se registran en paralelo una reserva de turista (sin check-in activo) y una asignación de empresa contratista sobre la misma habitación/cama, al reconectar prevalece la empresa contratista. La reserva de turista desplazada se revierte/cancela automáticamente y genera una alerta prioritaria en Revisión con los datos de contacto del cliente para reubicarlo o avisarle por WhatsApp.
  - **Inviolabilidad de huésped en pieza (Check-in activo):** si un turista ya realizó check-in físico en la habitación, prevalece su ocupación actual y el conflicto bloquea la asignación de empresa en esa pieza específica hasta que se le asigne otra habitación disponible.
  - **Entre reservas de igual jerarquía (Turista vs. Turista):** aplica criterio First-Write-Wins (el primer registro sincronizado en PostgreSQL se confirma; el segundo se revierte localmente y pasa a la bandeja de Revisión).

## Modelo de datos (PostgreSQL)
usuario (auth_uid, rol: administradora — único rol del sistema, ver migración 0045), habitacion (estado, motivo_mantencion, capacidad), cama (habitacion, numero), reserva (cama, empresa?/contrato_empresa?, creado_por, estado), checkin (realizado_por), aseo (habitacion, responsable, uuid_idempotente), empresa (razón social, RUT, contacto), contrato_empresa (empresa, vigencia_desde, vigencia_hasta, headcount, tarifa_convenida — versionado; headcount y tarifa nunca vivos en `empresa`), trabajador (contrato_empresa, cama asignada), consumo (tipo_consumo: cama_noche | desayuno | almuerzo | cena | colacion, producto_extra? solo si colacion, uuid_idempotente, consumo_corregido_id, append-only; registrado_por nullable SOLO para cama_noche, generada por pg_cron), producto_extra (nombre, precio_unitario — catálogo de colaciones/platos especiales con tarifa diferencial), tipo_consumo_config (qué tipos facturan por contrato completo vs por consumo real — colación es un supuesto marcado explícito, pendiente de confirmar con la Administradora), conciliacion_diaria (contrato_empresa, fecha, TIPO, esperado vs servido — esperado es siempre el headcount del contrato vigente, nunca el conteo de trabajadores asignados; recalculable e idempotente), justificacion_descuadre (motivo tipificado, supervisor — anonimizable), insumo (costo promedio, derivado del histórico), compra_insumo (categoría, monto, cantidad, rendimiento en raciones/camas-noche).
RLS en todas las tablas según rol. Todo corte de "día" (ledger, conciliación) se calcula en zona horaria `America/Santiago`, nunca en la del servidor (NYC3, UTC).

## Alcance funcional
42 historias de usuario (HU-01 a HU-42, 10 épicas EP-01 a EP-10, priorización MoSCoW, RNF-01 a RNF-06). Fuente oficial vigente: `docs/historia_v2/historias_usuario.csv` (el archivo `docs/Historia_de_usuarios_v2.md` conserva solo las 30 iniciales). Esquema vigente: 36 migraciones (`db/migrations/0001_init.sql` a `0036_respaldo_ejecucion.sql`) y 35 pruebas pgTAP (`db/pgtap/`).
Cronograma por Sprint vigente en `docs/plan-sprints.md`.

## Cómo trabajar
1. Antes de programar, lee docs/ y propone un plan por sprints; espera mi OK.
2. Trabaja una historia de usuario a la vez, con sus criterios de aceptación como tests.
3. Cada tabla y regla crítica (Ledger inmutable, transición de estados, idempotencia, RLS, purga de datos) lleva test pgTAP.
4. Cada flujo offline lleva test Playwright que simula pérdida de red.
5. Prioriza simplicidad de UI sobre cantidad de funciones. Probar en viewport de celular de gama media.
6. Si algo contradice las reglas de este archivo, avísame en vez de decidir solo.
