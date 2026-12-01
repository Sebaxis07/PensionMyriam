# CHANGELOG — Módulo Costos, Stock, Recetas y Márgenes (v2)

Registro honesto del estado de implementación al cierre de la Fase 5 (desarrollo local, previo a migración final a producción).

---

## Hecho y verificado con tests
- **Fase 1 — Unidades base y umbrales configurables (`0031`)**:
  - Migración idempotente de insumos a unidad base (`g`, `ml`, `unidad`) preservando `cantidad_total × costo_promedio` con diferencia `$0.00` verificada en doble corrida sobre copia (`scripts/verificar-0031-copia.ps1`).
  - Tabla singleton `config_costos`, auditoría append-only `auditoria_config_costos` y modal *"Metas de ganancia y avisos"* funcional en modo avión.
  - Modal de compra simplificado en lenguaje natural (`Kilos`, `Litros`, `Unidades`, `Saco / Caja...`) con tabla de conversiones reutilizables `insumo_unidad_conversion`.
  - Test bloqueante de aislamiento de la Encargada (`aislamientoEncargada.test.ts` + `e2e/seguridad-datos-financieros.spec.ts`).
- **Fase 2 — Platos, recetas versionadas y menú del día (`0032`)**:
  - Catálogo de platos, recetas append-only con *"Aplicar desde"* (acepta pasado, rechaza futuro), cálculo en vivo del costo por ración, aviso de insumos sin precio, *"Duplicar plato"* y *"Copiar receta"*.
  - `MenuDiaWidget` compacto en **Consumos** (máximo 2 toques + *"Repetir el de ayer"*) con convergencia offline determinística basada en hora del toque (`created_at`) + `uuid_idempotente`.
  - Manejo no bloqueante en el conector ante conflicto de plato estándar único (`23505`).
- **Fase 3 — Consumo teórico, stock derivado y varianza (`0033`)**:
  - Cálculo agregado sobre SQLite en $O(N)$ agrupado por fecha `America/Santiago`.
  - Stock teórico por insumo, cobertura en días (con aviso *"datos insuficientes"* con < 3 días) y varianza entre conteos consecutivos descontando mermas registradas.
  - Selector de momento del conteo (*"Antes de empezar el día"* / *"Al terminar el día"*) y regla de hora de registro (`created_at`) para compras y ajustes del mismo día del conteo (evita doble conteo).
  - Sugerencia *"Revisar la receta"* condicionada a cobertura ≥ 80% y 2 períodos consecutivos en rojo.
  - Golden Dataset compartido y verificado en Vitest y pgTAP (`31_stock_teorico_y_varianza.sql`).
  - Integración móvil unificada en `ModuloCostos.tsx` (Compras, Platos, Stock, Contar).
- **Fase 4 — Jerarquía de costo por ración, confiabilidad y margen por contrato B2B**:
  - Jerarquía día a día y por comida: Receta → Rendimiento declarado (Capa A) → Supuesto (`config_costos`), con desglose en pantalla.
  - Insignia de confiabilidad (`Alta`, `Media`, `Parcial`) y declaración de PMP vigente y metas editables en ayuda.
  - Margen real a la fecha (indirectos completos) vs margen proyectado del mes (indirectos prorrateados por persona-día).
  - Tarifa mínima sugerida calculada con costo proyectado (comida por persona-día contratada + indirectos prorrateados sobre el mes completo) para evitar inflación artificial al inicio del mes.
  - Tarjetas por contrato B2B con *"Ingreso por contratados que no consumieron"*, alerta de tarifa bajo mínimo y bloque de **Turistas** marcado como **Margen parcial**.
  - Golden Dataset de márgenes verificado en Vitest (`margenContratos.test.ts`).
- **Fase 5 — Demo, documentación y verificación**:
  - `db/seed_demo_costos_v2.sql` + `scripts/cargar-seed-demo-costos.ps1` con triple protección anti-producción.
  - Guion de demo de 3 minutos, diccionario de datos, documentación de limitaciones conocidas y script Playwright de capturas móviles (`e2e/capturas-demo-costos.spec.ts`).

---

## Implementado pero apagado por defecto (interruptor)
- **`config_negocio.recetas_habilitado = false` por defecto**: al desplegar a producción, toda la nueva funcionalidad de platos, recetas, menú del día y stock teórico arranca apagada hasta que la Administradora la active.
- **`config_negocio.compras_encargada_habilitado = false`**: la columna existe en `config_negocio` como punto de extensión, pero permanece apagada y sin UI activa para la Encargada (se mantiene la Decisión E: solo la Administradora registra compras).

---

## No implementado (fuera de alcance de v2)
- **PMP histórico diario por fecha de consumo**: se usa PMP vigente (declarado en la ayuda y en limitaciones conocidas).
- **Descuento de insumos para comidas de turistas**: las comidas de turistas no se registran en el ledger de consumos.
- **Aviso de cobertura por insumo en la pantalla de la Encargada**: `AvisoCoberturaEncargada` mantiene su comportamiento actual (sin exponer datos monetarios ni tablas de stock privado).
- **Aplicación a base de producción**: pospuesta intencionalmente hasta contar con respaldo fresco de producción y correr `verificar-0031-copia.ps1` sobre los insumos reales.
