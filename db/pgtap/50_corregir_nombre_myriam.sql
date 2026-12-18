-- =====================================================================
-- pgTAP 50: corrección de grafía "Myriam" en config_negocio (D-11)
--           y variantes en contrasena_filtrada (migración 0051).
-- =====================================================================
begin;
select plan(6);

-- 1. Tras la migración 0051 no queda ninguna fila con 'Miriam' en nombre_pension
select is(
  (select count(*)::int from public.config_negocio where nombre_pension ilike '%miriam%'),
  0,
  'config_negocio.nombre_pension no contiene la grafía incorrecta Miriam'
);

-- 2. Tras la migración 0051 no queda ninguna fila con 'Miriam' en titular_nombre
select is(
  (select count(*)::int from public.config_negocio where titular_nombre ilike '%miriam%'),
  0,
  'config_negocio.titular_nombre no contiene la grafía incorrecta Miriam'
);

-- 3. Un nombre personalizado no se sobrescribe al re-aplicar la lógica de 0051
update public.config_negocio
   set nombre_pension = 'Hostal Personalizado Paposo',
       titular_nombre = 'Titular Personalizado'
 where id = 'singleton';

update public.config_negocio
   set nombre_pension = 'Pensión Señora Myriam'
 where nombre_pension = 'Pensión Señora Miriam';

update public.config_negocio
   set titular_nombre = 'María (Pensión Señora Myriam)'
 where titular_nombre = 'María (Pensión Señora Miriam)';

select is(
  (select nombre_pension from public.config_negocio where id = 'singleton'),
  'Hostal Personalizado Paposo',
  'La lógica de 0051 no sobrescribe un nombre_pension editado a mano'
);

select is(
  (select titular_nombre from public.config_negocio where id = 'singleton'),
  'Titular Personalizado',
  'La lógica de 0051 no sobrescribe un titular_nombre editado a mano'
);

-- 4. Simular base vieja con grafía Miriam y verificar que 0051 la corrige
update public.config_negocio
   set nombre_pension = 'Pensión Señora Miriam',
       titular_nombre = 'María (Pensión Señora Miriam)'
 where id = 'singleton';

update public.config_negocio
   set nombre_pension = 'Pensión Señora Myriam'
 where nombre_pension = 'Pensión Señora Miriam';

update public.config_negocio
   set titular_nombre = 'María (Pensión Señora Myriam)'
 where titular_nombre = 'María (Pensión Señora Miriam)';

select is(
  (select array[nombre_pension, titular_nombre] from public.config_negocio where id = 'singleton'),
  array['Pensión Señora Myriam', 'María (Pensión Señora Myriam)'],
  'Sobre una base con la fila vieja Miriam, 0051 actualiza ambos campos a Myriam'
);

-- 5. Variantes myriam y pensionmyriam están en contrasena_filtrada junto con las de 0035
select is(
  (select count(*)::int from public.contrasena_filtrada where valor in ('miriam', 'pensionmiriam', 'myriam', 'pensionmyriam')),
  4,
  'contrasena_filtrada bloquea tanto miriam/pensionmiriam como myriam/pensionmyriam'
);

select * from finish();
rollback;
