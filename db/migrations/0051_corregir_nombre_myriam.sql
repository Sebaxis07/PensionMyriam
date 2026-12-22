-- =====================================================================
-- Migración 0051: corregir grafía inicial de "Miriam" a "Myriam" (D-11).
--
-- Causa raíz: la migración 0018_cierre_facturacion_y_config.sql sembró
-- `nombre_pension = 'Pensión Señora Miriam'` y
-- `titular_nombre = 'María (Pensión Señora Miriam)'`. Como 0018 no se
-- edita (historial de migraciones inmutable), esta migración corrige
-- únicamente las filas que aún conservan la grafía incorrecta exacta,
-- sin sobrescribir cambios hechos a mano por la Administradora.
--
-- Triggers revisados en config_negocio (0018):
--   - config_negocio_sin_insert_extra (BEFORE INSERT): no bloquea UPDATE.
--   - config_negocio_sin_delete (BEFORE DELETE): no bloquea UPDATE.
--   - config_negocio_sella_auditoria (BEFORE UPDATE): conserva old.id y
--     old.actualizado_por cuando app.uid() es NULL, actualizando updated_at.
--
-- Además agrega las variantes con "y" ('myriam' y 'pensionmyriam') a
-- `public.contrasena_filtrada` sin modificar la migración 0035.
--
-- Idempotente: puede ejecutarse dos veces seguidas sin errores.
-- =====================================================================
begin;

update public.config_negocio
   set nombre_pension = 'Pensión Señora Myriam'
 where nombre_pension = 'Pensión Señora Miriam';

update public.config_negocio
   set titular_nombre = 'María (Pensión Señora Myriam)'
 where titular_nombre = 'María (Pensión Señora Miriam)';

insert into public.contrasena_filtrada (valor)
values
  ('myriam'),
  ('pensionmyriam')
on conflict (valor) do nothing;

commit;
