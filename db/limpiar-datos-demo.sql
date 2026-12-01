-- =====================================================================
-- P-02 (cierre de entrega). Limpia los textos de prueba que quedaron a
-- la vista en una instalación de demostración ya cargada.
--
-- Para qué sirve: db/seed-instalacion-demo.sql ya deja nombres
-- presentables en una instalación nueva, pero una instalación que lleva
-- semanas en uso tiene además registros tecleados a mano durante el
-- desarrollo (la empresa "asdsa", el plato "dfsf", trabajadores "ej1").
-- Este script los deja presentables sin tocar el libro de consumos.
--
-- Por qué renombra en vez de borrar: `consumo` es append only (triggers
-- consumo_sin_update y consumo_sin_delete) y cada fila apunta a su
-- trabajador. Borrar un trabajador con consumos rompería esa referencia,
-- así que la única salida correcta es dejar el nombre presentable.
--
-- Es idempotente: se puede correr dos veces seguidas sin cambiar nada
-- la segunda vez.
--
-- NUNCA ejecutar contra una base con datos reales de la pensión. Solo
-- toca filas cuyo texto delata que son de prueba.
--
-- Uso (Windows o Linux, con el stack levantado):
--   docker exec -i -e PGPASSWORD=<clave> pension-myriam-postgres-1 \
--     psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f /dev/stdin \
--     < db/limpiar-datos-demo.sql
-- =====================================================================
begin;

-- --------------------------------------------------------------------
-- 1) Empresa tecleada a mano durante el desarrollo.
-- --------------------------------------------------------------------
update public.empresa
   set razon_social = 'Constructora Los Vilos Ltda (demostración)',
       rut = coalesce(nullif(rut, ''), '77.444.222-6'),
       contacto = coalesce(nullif(contacto, ''), 'Hernán Pizarro Vega (demostración)')
 where razon_social = 'asdsa';

-- "Ensayo" quedó de una corrida de prueba de volumen y se lee como una
-- empresa inventada a último minuto. Se deja un nombre creíble.
update public.empresa
   set razon_social = 'Áridos del Norte Ltda (demostración)'
 where razon_social = 'Áridos Ensayo Ltda';

-- --------------------------------------------------------------------
-- 2) Trabajadores con nombre de tecleo rápido. Se renombran por orden
--    estable (fecha de creación) para que el resultado sea el mismo en
--    cada corrida.
-- --------------------------------------------------------------------
with nombres as (
  select * from (values
    (1, 'Pedro Almonte Silva (demostración)'),
    (2, 'Nancy Araya Godoy (demostración)'),
    (3, 'Felipe Ortega Rivas (demostración)'),
    (4, 'Sandra Vera Cáceres (demostración)'),
    (5, 'Óscar Lagos Peña (demostración)')
  ) as t(orden, nombre)
),
sucios as (
  select id, row_number() over (order by created_at, id) as orden
    from public.trabajador
   where nombre ~ '^(ej[0-9]*|en[0-9]+|test|prueba|aaa|asd)[0-9]*$'
)
update public.trabajador t
   set nombre = n.nombre
  from sucios s
  join nombres n on n.orden = s.orden
 where t.id = s.id;

-- Si quedaran más de cinco, se les deja un nombre genérico presentable.
update public.trabajador
   set nombre = 'Trabajador de demostración ' || left(id::text, 4)
 where nombre ~ '^(ej[0-9]*|en[0-9]+|test|prueba|aaa|asd)[0-9]*$';

-- --------------------------------------------------------------------
-- 3) Sufijo "(ensayo)" de una corrida de pruebas antigua.
-- --------------------------------------------------------------------
update public.trabajador
   set nombre = replace(nombre, '(ensayo)', '(demostración)')
 where nombre like '%(ensayo)%';

-- --------------------------------------------------------------------
-- 4) Nombres del seed antiguo, para que una instalación ya cargada
--    quede igual que una nueva.
-- --------------------------------------------------------------------
update public.trabajador set nombre = 'Rosa Maldonado Cortés (demostración)'
 where nombre = 'Trabajador de ejemplo 1';
update public.trabajador set nombre = 'Iván Carvajal Rojas (demostración)'
 where nombre = 'Trabajador de ejemplo 2';
update public.trabajador set nombre = 'Marta Espinoza Luna (demostración)'
 where nombre = 'Trabajador de ejemplo 3';

update public.reserva set huesped_nombre = 'Carla Fuentes Arancibia (demostración)'
 where huesped_nombre = 'Turista de ejemplo';
update public.reserva set huesped_nombre = 'Julio Álvarez Pizarro (demostración)'
 where huesped_nombre = 'Huésped de ejemplo en curso';

update public.empresa set contacto = 'Hernán Pizarro Vega (demostración)'
 where contacto = 'Supervisor de ejemplo';
update public.justificacion_descuadre set supervisor_nombre = 'Hernán Pizarro Vega (demostración)'
 where supervisor_nombre = 'Supervisor de ejemplo';

update public.producto_extra set nombre = 'Colación fría (demostración)'
 where nombre = 'Colación de ejemplo';

update public.habitacion set motivo_mantencion = 'Cambio de calefón (demostración)'
 where motivo_mantencion = 'Ejemplo de pieza en mantención (dato de demostración)';

-- --------------------------------------------------------------------
-- 5) Platos tecleados a mano y la falta de ortografía del plato estándar.
-- --------------------------------------------------------------------
update public.plato set nombre = 'Cazuela de vacuno (demostración)'
 where nombre ~ '^(dfsf|asd|test|prueba|aaa)[a-z0-9]*$';
update public.plato set nombre = 'Pan con huevo'
 where nombre = 'pan con huebo';

commit;

-- Verificación: estas tres consultas deben devolver cero filas.
select 'empresa' as tabla, razon_social as texto from public.empresa
 where razon_social ~* 'asdsa|^test|^prueba|^aaa'
union all
select 'plato', nombre from public.plato
 where nombre ~* '^(dfsf|asd|test|prueba|aaa)|huebo'
union all
select 'trabajador', nombre from public.trabajador
 where nombre ~* '^(ej[0-9]|en[0-9]|test|prueba)|ensayo|de ejemplo';
