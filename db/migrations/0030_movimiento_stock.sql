-- =====================================================================
-- Migración 0030 — FASE 2 del costeo: conteo físico de insumos.
--
-- QUÉ RESUELVE
--
-- La Fase 1 calcula el stock en raciones sumando movimientos
-- (compras − raciones servidas del ledger). Esa estimación depende de
-- un dato declarado a mano: cuántas raciones rinde cada compra. Si ese
-- rendimiento está mal, el costo por ración está mal y nadie se entera.
--
-- Esta migración agrega la medición que lo calibra: un conteo físico
-- semanal de unos pocos insumos. Con dos conteos consecutivos se puede
-- calcular el consumo REAL (control clásico de cocina):
--
--     consumo_real = conteo_anterior + compras del período − conteo_actual
--
-- y comparar su costo contra el costo estimado por raciones. La
-- diferencia es merma, pérdida o error de registro.
--
-- QUÉ NO HACE (fuera de alcance, declarado)
--
-- Recetas, descuento por ingrediente, múltiples bodegas y motivos
-- detallados de merma. Nada de eso se modela acá.
--
-- LEY 21.719: ningún dato personal nuevo. `registrado_por` ya es una
-- referencia a `usuario`, igual que en el resto del esquema, y no entra
-- en la purga de `trabajador`.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1) Interruptor de la funcionalidad (despliegue y reversa)
--
-- Permite apagar la pantalla de conteo sin deshacer la migración ni
-- perder los conteos ya registrados. Arranca APAGADO: la migración
-- puede ir a producción antes que la pantalla, y se enciende cuando la
-- Administradora decida empezar.
-- ---------------------------------------------------------------------
alter table public.config_negocio
  add column conteo_stock_habilitado boolean not null default false;

comment on column public.config_negocio.conteo_stock_habilitado is
  'Interruptor de la pantalla de conteo semanal (Fase 2). Apagarlo oculta la pantalla sin borrar ningún conteo ya registrado.';

-- ---------------------------------------------------------------------
-- 2) Qué insumos se cuentan: `conteo_insumo_config`
--
-- POR QUÉ UNA TABLA APARTE Y NO UNA COLUMNA EN `insumo`
--
-- Dos razones, las dos de la realidad del proyecto y no de gusto:
--
--  a) `insumo` se replica SOLO a la Administradora (bucket
--     costos_insumos en infra/powersync/config.yaml): lleva
--     costo_promedio, y "la Encargada no ve costos ni márgenes"
--     (CLAUDE.md, decisión E). Pero la Encargada SÍ tiene que ver la
--     lista de qué contar, con el nombre y la unidad. Esta tabla no
--     tiene ni un peso, así que puede replicarse a los dos celulares
--     sin romper esa decisión. Por eso copia `nombre_visible` y
--     `unidad_medida`: es la única forma de que su celular muestre
--     "Carne de vacuno · kg" sin recibir la tabla de costos.
--
--  b) El conector descarta TODO PATCH a `insumo` (ver connector.ts y
--     db/pgtap/10_pmp_insumo.sql: es la barrera que evita contar dos
--     veces una compra en el PMP). Una marca "se_cuenta" dentro de
--     `insumo` se editaría con un PATCH, y ese PATCH nunca llegaría al
--     servidor. Quedaría encendida solo en el celular que la encendió.
--
-- La lista se arma con los insumos de mayor gasto acumulado (sale de
-- `compra_insumo`) y se parte con 5 a 8: es conteo cíclico por
-- prioridad, no un inventario completo. Se ajusta con la
-- Administradora según lo que el personal pueda sostener.
-- ---------------------------------------------------------------------
create table public.conteo_insumo_config (
  id              uuid primary key default gen_random_uuid(),
  insumo_id       uuid not null unique references public.insumo(id),
  -- Copias deliberadas (ver (a) arriba). No son la fuente de verdad:
  -- `insumo` lo es. Se copian para que el celular de la Encargada
  -- pueda mostrar la lista sin recibir la tabla de costos.
  nombre_visible  text not null check (btrim(nombre_visible) <> ''),
  unidad_medida   text not null check (btrim(unidad_medida) <> ''),
  orden           int not null default 0,
  activo          boolean not null default true,
  creado_por      uuid not null references public.usuario(id),
  created_at      timestamptz not null default now()
);

create index conteo_insumo_config_activo_idx
  on public.conteo_insumo_config (activo, orden);

comment on table public.conteo_insumo_config is
  'Lista corta de insumos que se cuentan cada semana (conteo cíclico por prioridad). Sin montos: se replica a los dos roles.';

-- ---------------------------------------------------------------------
-- 3) `movimiento_stock`: libro de solo inserción
--
-- Igual que `consumo` y `aseo`: append-only. Una corrección es una fila
-- nueva, nunca un UPDATE. Tres barreras, como el resto del esquema:
-- privilegios de tabla, policies de RLS y trigger de fila.
--
-- `cantidad` NO guarda nunca "el total que debería haber": en un conteo
-- es lo que la persona contó, y en un ajuste/merma es la diferencia con
-- signo. Guardar deltas (y no un total recalculado) es lo que permite
-- que dos celulares sin conexión registren a la vez sin sobrescribirse
-- — el problema que la documentación de PowerSync advierte para
-- inventarios.
-- ---------------------------------------------------------------------
create type public.tipo_movimiento_stock as enum ('conteo', 'ajuste', 'merma');

create table public.movimiento_stock (
  id                uuid primary key default gen_random_uuid(),
  insumo_id         uuid not null references public.insumo(id),
  tipo              public.tipo_movimiento_stock not null,
  -- conteo: lo que hay, nunca negativo.
  -- ajuste: diferencia con signo, distinta de cero.
  -- merma:  pérdida, siempre negativa.
  cantidad          numeric(12, 4) not null,
  -- Unidad al momento de contar, copiada igual que el precio en el
  -- ledger de consumos: si mañana el insumo cambia de unidad, este
  -- conteo sigue siendo legible tal como se tomó.
  unidad            text not null check (btrim(unidad) <> ''),
  -- Día de negocio en Santiago, nunca la zona del servidor (NYC3/UTC).
  fecha             date not null default (now() at time zone 'America/Santiago')::date,
  registrado_por    uuid not null references public.usuario(id),
  motivo            text,
  uuid_idempotente  uuid not null unique,
  created_at        timestamptz not null default now(),

  constraint conteo_no_negativo check (
    tipo <> 'conteo' or cantidad >= 0
  ),
  constraint ajuste_con_motivo check (
    tipo = 'conteo' or (motivo is not null and btrim(motivo) <> '')
  ),
  constraint ajuste_distinto_de_cero check (
    tipo <> 'ajuste' or cantidad <> 0
  ),
  constraint merma_negativa check (
    tipo <> 'merma' or cantidad < 0
  )
);

-- El cálculo siempre busca los dos conteos más recientes de un insumo.
create index movimiento_stock_insumo_fecha_idx
  on public.movimiento_stock (insumo_id, tipo, fecha desc, created_at desc);

comment on table public.movimiento_stock is
  'Libro de solo inserción de conteos físicos, ajustes y mermas. Las correcciones son filas nuevas. Sin montos: se replica a los dos roles.';
comment on column public.movimiento_stock.cantidad is
  'En un conteo: lo que hay (>= 0). En un ajuste o merma: la diferencia CON SIGNO. Nunca un total recalculado por el cliente.';

-- ---------------------------------------------------------------------
-- 4) Vista de reporte: consumo real por insumo
--
-- Vive en el esquema `app` a propósito: NO se publica a PowerSync (que
-- replica tablas, no vistas) ni se expone a PostgREST. Sirve para
-- verificar el cálculo en SQL (pgTAP) y para reportes del equipo. La
-- pantalla de la Administradora calcula lo mismo desde su réplica
-- local, para que funcione sin señal.
--
-- `security_invoker` hace que la RLS de las tablas base se aplique a
-- quien consulta: como `insumo` es solo-Administradora, esta vista
-- hereda esa restricción sin repetirla.
--
-- CONVENCIÓN DE BORDES: entran las compras con fecha POSTERIOR al
-- conteo anterior y hasta el día del conteo actual inclusive. O sea, lo
-- comprado el mismo día del conteo anterior se considera ya incluido en
-- lo que esa persona contó.
--
-- Las filas de ajuste y merma NO entran en la fórmula: una merma ya se
-- refleja sola en que el conteo siguiente salió más bajo. Están para
-- explicar la diferencia, no para corregirla dos veces.
-- ---------------------------------------------------------------------
create or replace view app.v_consumo_real_insumo
with (security_invoker = true) as
with conteos as (
  select m.insumo_id,
         m.fecha,
         m.cantidad,
         row_number() over (
           partition by m.insumo_id
           order by m.fecha desc, m.created_at desc
         ) as rn
  from public.movimiento_stock m
  where m.tipo = 'conteo'
),
pares as (
  select actual.insumo_id,
         anterior.fecha    as fecha_anterior,
         anterior.cantidad as cantidad_anterior,
         actual.fecha      as fecha_actual,
         actual.cantidad   as cantidad_actual
  from conteos actual
  join conteos anterior
    on anterior.insumo_id = actual.insumo_id
   and anterior.rn = 2
  where actual.rn = 1
)
select p.insumo_id,
       i.nombre,
       i.unidad_medida,
       i.costo_promedio,
       p.fecha_anterior,
       p.fecha_actual,
       p.cantidad_anterior,
       p.cantidad_actual,
       coalesce(c.compras, 0) as compras_periodo,
       (p.cantidad_anterior + coalesce(c.compras, 0) - p.cantidad_actual) as consumo_real,
       round(
         (p.cantidad_anterior + coalesce(c.compras, 0) - p.cantidad_actual) * i.costo_promedio,
         2
       ) as costo_real_medido
  from pares p
  join public.insumo i on i.id = p.insumo_id
  left join lateral (
    select sum(ci.cantidad) as compras
      from public.compra_insumo ci
     where ci.insumo_id = p.insumo_id
       and ci.fecha >  p.fecha_anterior
       and ci.fecha <= p.fecha_actual
  ) c on true;

comment on view app.v_consumo_real_insumo is
  'Reporte/verificación: consumo real por insumo entre sus dos conteos más recientes. No se replica a los celulares; la app calcula lo mismo desde la réplica local para funcionar sin señal.';

-- ---------------------------------------------------------------------
-- 5) RLS
--
-- `movimiento_stock`: los DOS roles insertan y leen. Solo se guardan
-- cantidades, nunca dinero, así que la Encargada puede contar sin ver
-- un peso — los costos se calculan aparte, cruzando con `insumo`, que
-- ella no recibe.
--
-- `conteo_insumo_config`: los dos leen; solo la Administradora
-- administra la lista.
-- ---------------------------------------------------------------------
alter table public.movimiento_stock enable row level security;
alter table public.conteo_insumo_config enable row level security;

-- Solo select e insert: no existe policy de update ni de delete, así
-- que ni siquiera un rol con privilegio de tabla encontraría fila que
-- editar. Mismo patrón que `consumo` (0001) y `aseo` (0027).
create policy movimiento_stock_select on public.movimiento_stock for select
  using (app.rol() is not null);

create policy movimiento_stock_insert on public.movimiento_stock for insert
  with check (
    app.rol() is not null
    -- Nadie puede registrar un conteo a nombre de otra persona.
    and registrado_por in (
      select u.id from public.usuario u where u.auth_uid = app.uid()
    )
  );

create policy conteo_insumo_config_select on public.conteo_insumo_config for select
  using (app.rol() is not null);

create policy conteo_insumo_config_admin on public.conteo_insumo_config for insert
  with check (app.es_administradora());

create policy conteo_insumo_config_update on public.conteo_insumo_config for update
  using (app.es_administradora())
  with check (app.es_administradora());

-- ---------------------------------------------------------------------
-- 6) Privilegios de tabla (segunda barrera)
--
-- `movimiento_stock` NO recibe UPDATE. Esto es distinto de `consumo` y
-- `aseo`, que sí lo tienen porque el conector sube sus inserciones como
-- upsert (`INSERT ... ON CONFLICT (id) DO UPDATE`) y Postgres exige el
-- privilegio para esa sentencia. Para esta tabla el conector manda un
-- INSERT plano (ver connector.ts): un reintento choca contra el unique
-- de `uuid_idempotente`, que es la señal limpia de "ya se aplicó" que
-- `clasificarErrorSync` reconoce. Así no hace falta conceder un
-- privilegio que no se usa.
-- ---------------------------------------------------------------------
grant select, insert on public.movimiento_stock to authenticated;
grant select, insert, update on public.conteo_insumo_config to authenticated;
grant select on app.v_consumo_real_insumo to authenticated;

-- ---------------------------------------------------------------------
-- 7) Tercera barrera: trigger de fila
--
-- Aunque alguien se saltara RLS y los privilegios, la edición directa
-- falla igual. Mismo mecanismo que `consumo_sin_update` y
-- `aseo_sin_update`.
-- ---------------------------------------------------------------------
create or replace function app.bloquear_edicion_movimiento_stock() returns trigger
language plpgsql as $$
begin
  raise exception 'movimiento_stock es un libro inmutable: registre un movimiento nuevo (ajuste) en vez de % directo', tg_op;
end;
$$;

create trigger movimiento_stock_sin_update
  before update on public.movimiento_stock
  for each row execute function app.bloquear_edicion_movimiento_stock();

create trigger movimiento_stock_sin_delete
  before delete on public.movimiento_stock
  for each row execute function app.bloquear_edicion_movimiento_stock();

-- ---------------------------------------------------------------------
-- 8) Validación de coherencia al insertar
--
-- La unidad del movimiento debe ser la del insumo. Es el mismo problema
-- que el aviso de unidades del cliente (detectarConflictoUnidad), pero
-- acá no se puede dejar pasar con un aviso: un conteo en una unidad
-- distinta haría que `consumo_real` reste peras de manzanas y el costo
-- medido saldría sin significado.
--
-- SECURITY DEFINER NO ES OPCIONAL ACÁ, y la razón es la misma que
-- gobierna toda esta migración: `insumo` está restringido por RLS a la
-- Administradora (decisión E), así que para la Encargada esa tabla no
-- tiene ni una fila. Sin SECURITY DEFINER, este trigger corre con SUS
-- permisos, no encuentra el insumo y rechaza todos sus conteos con "el
-- insumo no existe" — o sea, la validación de unidad dejaría fuera
-- justamente al rol que hace el conteo. Con SECURITY DEFINER valida
-- contra el catálogo real sin devolverle a la Encargada ningún dato de
-- esa tabla: lo único que puede observar es un error si se equivocó de
-- unidad. `search_path` fijo para que la función no pueda ser desviada
-- a otra tabla del mismo nombre.
-- ---------------------------------------------------------------------
create or replace function app.validar_unidad_movimiento_stock() returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_unidad text;
begin
  select i.unidad_medida into v_unidad
    from public.insumo i
   where i.id = new.insumo_id;

  if v_unidad is null then
    raise exception 'El insumo del movimiento no existe';
  end if;

  if lower(btrim(v_unidad)) <> lower(btrim(new.unidad)) then
    raise exception 'El conteo vino en "%" pero el insumo se mide en "%": no se pueden mezclar unidades',
      new.unidad, v_unidad;
  end if;

  return new;
end;
$$;

create trigger trg_validar_unidad_movimiento_stock
  before insert on public.movimiento_stock
  for each row execute function app.validar_unidad_movimiento_stock();

-- ---------------------------------------------------------------------
-- 9) Replicación a los celulares
--
-- Orden que recomienda la documentación de PowerSync para agregar una
-- tabla: primero existe en Postgres y en la publicación (acá), después
-- en las reglas de sincronización (infra/powersync/config.yaml) y solo
-- al final se publica la PWA con el esquema nuevo. Un celular con la
-- versión anterior ignora las tablas que su esquema local no describe,
-- así que no falla mientras no se actualice.
-- ---------------------------------------------------------------------
alter publication powersync add table
  public.movimiento_stock,
  public.conteo_insumo_config;

commit;
