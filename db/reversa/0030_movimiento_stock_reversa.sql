-- =====================================================================
-- REVERSA de la migración 0030 (Fase 2: conteo físico de insumos).
--
-- NO vive en db/migrations/ a propósito: `db/dev-run.sh` aplica
-- TODO db/migrations/*.sql en orden, así que un archivo de reversa ahí
-- desharía la migración en cada corrida.
--
-- ANTES DE CORRER ESTO
--
-- 1. Respaldo. Esta reversa BORRA los conteos registrados: la tabla es
--    la única copia de esa información. Si hay conteos que importen,
--    exportarlos primero:
--
--      \copy (select * from public.movimiento_stock) to 'conteos.csv' csv header
--
-- 2. Antes de desinstalar, considerar el camino sin pérdida: apagar el
--    interruptor y dejar la tabla quieta.
--
--      update public.config_negocio set conteo_stock_habilitado = false
--       where id = 'singleton';
--
--    Eso oculta la pantalla de conteo y no borra nada. Es la reversa
--    recomendada si el problema es la pantalla y no el esquema.
--
-- 3. Los celulares con la PWA nueva esperan estas tablas en su esquema
--    local. Quitarlas del servidor no los rompe (PowerSync deja de
--    entregar esos buckets y la réplica local queda vacía), pero la
--    pantalla de conteo quedará sin datos: apagar el interruptor igual.
--
-- Uso: psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 \
--        -f db/reversa/0030_movimiento_stock_reversa.sql
-- =====================================================================
begin;

-- 1) Sacar de la replicación primero: si se borrara la tabla con la
--    publicación todavía apuntándola, la replicación lógica de
--    PowerSync podría quedar en un estado raro hasta reiniciar.
alter publication powersync drop table
  public.movimiento_stock,
  public.conteo_insumo_config;

-- 2) Vista de reporte.
drop view if exists app.v_consumo_real_insumo;

-- 3) Triggers y funciones.
drop trigger if exists trg_validar_unidad_movimiento_stock on public.movimiento_stock;
drop trigger if exists movimiento_stock_sin_update on public.movimiento_stock;
drop trigger if exists movimiento_stock_sin_delete on public.movimiento_stock;
drop function if exists app.validar_unidad_movimiento_stock();
drop function if exists app.bloquear_edicion_movimiento_stock();

-- 4) Tablas. El trigger que bloquea DELETE ya se eliminó arriba, así que
--    el DROP TABLE no choca con él.
drop table if exists public.movimiento_stock;
drop table if exists public.conteo_insumo_config;

drop type if exists public.tipo_movimiento_stock;

-- 5) Interruptor. Se deja PARA EL FINAL y es lo único que podría
--    conservarse sin daño: borrar la columna no pierde nada de negocio,
--    pero si se vuelve a aplicar la 0030 la columna se recrea apagada.
alter table public.config_negocio
  drop column if exists conteo_stock_habilitado;

commit;
