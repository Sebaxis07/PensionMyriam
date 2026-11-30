# Módulo de Costos, Stock, Recetas y Márgenes (v2)

Módulo offline-first para la gestión de compras en unidad base, platos con recetas versionadas, menú del día, stock derivado por insumo, varianza contra conteos físicos y margen por contrato B2B.

## Principios de diseño
- **Offline-first real**: todas las escrituras y cálculos corren sobre SQLite local (PowerSync Web SDK) con `uuid_idempotente`, sin bloquear la operación diaria si se corta la señal en Paposo.
- **Libros contables append-only**: `compra_insumo`, `consumo`, `receta_version`, `menu_dia`, `movimiento_stock` y `auditoria_config_costos` no permiten sobrescribir historial.
- **Stock derivado**: no existe una columna editable de stock; se calcula desde el último conteo físico + compras posteriores − consumo teórico ± ajustes y mermas. Un stock negativo nunca bloquea el registro de consumos.
- **Aislamiento financiero de la Encargada**: las tablas y columnas monetarias (`config_costos`, `insumo`, `compra_insumo`, `insumo_unidad_conversion`, `receta_version`, `receta_item`, `contrato_empresa.tarifa_convenida`) viven exclusivamente en el bucket `costos_insumos` de PowerSync y protegidas por RLS. La Encargada solo ve nombres de platos (`plato`) y registra el menú del día (`menu_dia`).
- **Interruptor de activación**: todo lo nuevo de recetas, menú del día y stock teórico vive detrás de `config_negocio.recetas_habilitado` (apagado por defecto). Con el interruptor apagado, la aplicación se comporta igual que antes de la Fase 1.

## Funciones nuevas del módulo (resumen en lenguaje simple)
1. **Compras en cualquier formato**: anota compras en kilos, litros, unidades, sacos o cajas; el sistema convierte todo automáticamente y actualiza el precio promedio.
2. **Metas de ganancia editables**: configura tus porcentajes de semáforo (verde, amarillo, rojo) y alertas de varianza desde el celular, incluso sin señal.
3. **Platos y recetas con costo en vivo**: arma los platos con sus ingredientes y merma, ve al instante cuánto cuesta cada ración y duplica recetas en un toque.
4. **Menú del día en 2 toques**: la Encargada elige el plato servido hoy (o repite el de ayer) sin ver ningún precio ni costo.
5. **Stock estimado por ingrediente**: calcula cuánto queda en despensa y para cuántos días alcanza según lo servido y las compras registradas.
6. **Conteo físico con hora exacta**: al contar antes de abrir o al cerrar el día, el sistema evita contar doble las compras hechas antes del conteo.
7. **Control de fugas y varianza**: compara lo que se gastó de verdad contra lo que dicen las recetas, resta las mermas anotadas y avisa si conviene revisar una receta.
8. **Ganancia por empresa contratista**: muestra cuánto deja cada contrato, cuánto se ganó por trabajadores contratados que no comieron y si una tarifa está bajo el mínimo sugerido.
9. **Insignia de confiabilidad transparente**: indica si el margen es Alto, Medio o Parcial según cuántas comidas tuvieron receta y conteos recientes.

## Limitaciones conocidas
1. **Comidas de turistas fuera del stock y del margen**: el sistema no registra consumos de alimentación para turistas; por ello el margen de turistas se etiqueta explícitamente como **Margen parcial** (solo muestra ingresos por noches × tarifa base) y sus comidas no se descuentan del stock teórico.
2. **Costos valorizados con PMP vigente y no histórico**: las recetas y la varianza se valorizan usando el Promedio Móvil Ponderado actual de cada insumo (`insumo.costo_promedio`), no el PMP histórico que regía el día exacto en que se sirvió cada comida.
3. **Umbrales y supuestos iniciales por validar**: los valores por defecto en `config_costos` (ej. margen objetivo 30%, alerta roja 15%, supuesto diario \$6.000, varianza amarilla 10% / roja 20%) son puntos de partida razonables sin fuente externa y deben confirmarse o ajustarse con la Administradora.
4. **Dependencia del menú del día**: las raciones servidas en días sin menú elegido (y sin plato estándar) no descuentan insumos ni se valorizan por receta; la cobertura baja y el sistema desactiva la sugerencia de *"Revisar la receta"* cuando la cobertura es menor al 80%.
5. **Estimación calibrada por conteo, no inventario exacto**: el stock teórico es una estimación operativa basada en recetas estándar; requiere conteos físicos periódicos para calibrar la realidad de cocina (porciones variables, mermas no anotadas o compras pendientes).

## Cómo cargar los datos de demostración (solo desarrollo)
```powershell
.\scripts\cargar-seed-demo-costos.ps1
```
El script [seed_demo_costos_v2.sql](../../db/seed_demo_costos_v2.sql) incluye triple protección anti-producción (variable de sesión obligatoria, validación de nombre de base de datos y restricción a IPs locales/Docker).

## Otros documentos del módulo
- [Diccionario de datos actualizado](diccionario_datos.md)
- [Guion de demo de 3 minutos](guion_demo_3min.md)
- [CHANGELOG honesto](CHANGELOG.md)
