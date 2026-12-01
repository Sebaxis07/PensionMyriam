#!/usr/bin/env bash
# Datos de demo para la reunión con la Administradora (03-11-2026).
# Se ejecuta DESPUÉS de db/seed-demo.sh y db/seed-demo-empresa.sh — no
# los reemplaza, los complementa. Agrega 3 empresas ficticias nuevas
# (contrato vigente ya existe: Minera Paposo Demo Ltda., de
# seed-demo-empresa.sh) para cubrir las 4 situaciones de contrato que
# pidió la clienta, y deja los 3 casos de conciliación (sin
# diferencias / pendiente / justificada) repartidos en empresas
# distintas para que se expliquen por separado.
#
# REGLA DURA: no toca las 4 camas que hoy están libres (pieza 3/1,
# 4/1, 5/1, 7/1) — quedan para la demo en vivo (Escenario 1: reserva de
# turista + Escenario 2: reserva de empresa con 3 trabajadores). Todo
# lo demás usa SOLO camas nuevas (numero 2) agregadas a piezas dobles
# que hoy solo ocupan 1 de sus 2 plazas (3, 4, 6, 8, 9) o, para
# contratos ya cerrados, reservas con fecha_fin en el pasado sobre las
# camas 1 de la pieza 3 y 4 (no se solapan con nada vigente).
#
# Idempotente: cada bloque se guarda por razón social — si la empresa
# ya existe, no se vuelve a crear nada (igual que seed-demo-empresa.sh,
# porque `consumo`/`aseo` son libros inmutables).
#
# Uso: bash db/seed-demo.sh && bash db/seed-demo-empresa.sh && bash db/seed-demo-reunion-cliente.sh
set -euo pipefail

cd "$(dirname "$0")/.."

CONTAINER="${PG_CONTENEDOR:-pension-myriam-postgres-1}"
# P-04 (cierre de entrega): la contraseña y el secreto JWT ya no van
# escritos acá. Se leen de infra/.env, que es donde los deja el
# instalador con valores generados al azar. Los valores por defecto
# reproducen exactamente el flujo de desarrollo de siempre, así que el
# script sigue funcionando en un stack levantado con infra/.env.example.
leer_env() {
  local clave="$1" defecto="$2"
  local valor=""
  if [ -f infra/.env ]; then
    valor="$(grep -E "^${clave}=" infra/.env | head -n1 | cut -d= -f2-)"
  fi
  echo "${valor:-$defecto}"
}
PGPASSWORD="$(leer_env POSTGRES_PASSWORD changeme_dev_password)"
JWT_SECRET="$(leer_env JWT_SECRET changeme_at_least_32_characters_long)"
GOTRUE_URL="${GOTRUE_URL:-http://localhost:9999}"

psql_admin() {
  docker exec -i -e PGPASSWORD="$PGPASSWORD" "$CONTAINER" psql -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 "$@"
}

echo "=== Verificando capacidad libre antes de seedear ==="
LIBRES=$(psql_admin -tAc "
  select count(*) from public.cama c
  where c.id not in (
    select cama_id from public.reserva
    where estado='confirmada' and (fecha_fin is null or fecha_fin >= current_date)
  );
")
echo "Camas libres actuales: $LIBRES"
if [ "$LIBRES" -lt 4 ]; then
  echo "ABORTANDO: hay menos de 4 camas libres ($LIBRES). No se puede garantizar la demo en vivo sin tocar las reservas existentes." >&2
  exit 1
fi

echo "=== 1) Top-up de consumos de Minera Paposo Demo Ltda. hasta ayer ==="
psql_admin <<'SQL'
begin;
set local timezone to 'America/Santiago';

do $$
declare
  v_admin uuid := (select id from public.usuario where nombre = 'María (Administradora)');
  v_contrato uuid := (select ce.id from public.contrato_empresa ce join public.empresa e on e.id=ce.empresa_id
                       where e.razon_social = 'Minera Paposo Demo Ltda.');
  v_trabajador record;
  v_dia date;
begin
  if v_contrato is null then
    raise notice 'No existe Minera Paposo Demo Ltda. todavía (correr seed-demo-empresa.sh primero). Se omite el top-up.';
    return;
  end if;

  for v_trabajador in select id from public.trabajador where contrato_empresa_id = v_contrato loop
    for v_dia in select generate_series(
      (select coalesce(max(app.fecha_santiago(c.fecha_hora)), current_date - 31) + 1
       from public.consumo c where c.trabajador_id = v_trabajador.id and c.tipo_consumo = 'desayuno'),
      current_date - 1, interval '1 day')::date
    loop
      insert into public.consumo (trabajador_id, tipo_consumo, registrado_por, fecha_hora, uuid_idempotente)
        values
          (v_trabajador.id, 'desayuno', v_admin, v_dia + time '07:30', gen_random_uuid()),
          (v_trabajador.id, 'almuerzo', v_admin, v_dia + time '13:00', gen_random_uuid()),
          (v_trabajador.id, 'cena',     v_admin, v_dia + time '20:00', gen_random_uuid())
      on conflict (trabajador_id, tipo_consumo, app.fecha_santiago(fecha_hora)) where consumo_corregido_id is null
        do nothing;
    end loop;
  end loop;

  for v_dia in select generate_series(current_date - 2, current_date - 1, interval '1 day')::date loop
    perform public.generar_cama_noche(v_dia);
    perform public.recalcular_conciliacion(v_contrato, v_dia);
  end loop;
end $$;

commit;
SQL

echo "=== 2) Empresa próxima a iniciar: Constructora Horizonte SpA. (sin trabajadores aún) ==="
psql_admin <<'SQL'
begin;
set local timezone to 'America/Santiago';

do $$
declare
  v_admin uuid := (select id from public.usuario where nombre = 'María (Administradora)');
  v_empresa uuid;
begin
  if exists (select 1 from public.empresa where razon_social = 'Constructora Horizonte SpA.') then
    raise notice 'Constructora Horizonte SpA. ya existe. Nada que hacer.';
    return;
  end if;

  insert into public.empresa (razon_social, rut, contacto)
    values ('Constructora Horizonte SpA.', '76.456.789-0', 'Jefe de Obra P. Silva (ficticio)')
    returning id into v_empresa;

  -- Próximo a iniciar: vigencia_desde en el futuro. Sin trabajadores ni
  -- camas reservadas todavía porque el contrato aún no arranca (no hay
  -- nada que conciliar ni que ocupe una cama hoy).
  insert into public.contrato_empresa (empresa_id, vigencia_desde, headcount, tarifa_convenida, creado_por)
    values (v_empresa, current_date + 10, 6, 26000, v_admin);
end $$;

commit;
SQL

echo "=== 3) Empresa próxima a terminar, con cupos sin identificar: Servicios Mineros del Norte SpA. ==="
psql_admin <<'SQL'
begin;
set local timezone to 'America/Santiago';
-- Simula el contexto de autenticación de la Administradora para que
-- las camas con cupo_numero (sin trabajador aún) pasen por
-- app.validar_cupo_empresa() exactamente igual que si vinieran de la
-- PWA (si no, app.uid() es null y el trigger rechaza la fila).
set local request.jwt.claims = '{"sub":"16d8c678-f87f-4a71-b361-1f14a1137052"}';

do $do$
declare
  v_admin uuid := (select id from public.usuario where nombre = 'María (Administradora)');
  v_empresa uuid;
  v_contrato uuid;
  v_desde date := current_date - 50;
  v_hasta date := current_date + 5;
  v_pieza3 uuid := (select id from public.habitacion where numero = 3);
  v_pieza4 uuid := (select id from public.habitacion where numero = 4);
  v_pieza6 uuid := (select id from public.habitacion where numero = 6);
  v_pieza8 uuid := (select id from public.habitacion where numero = 8);
  v_pieza9 uuid := (select id from public.habitacion where numero = 9);
  v_cama3 uuid; v_cama4 uuid; v_cama6 uuid; v_cama8 uuid; v_cama9 uuid;
  v_trabajador uuid;
  v_nombres text[] := array['Juan Pérez', 'Carlos Muñoz', 'Diego Flores'];
  v_camas_identificadas uuid[];
  v_dia date;
  i int;
begin
  if exists (select 1 from public.empresa where razon_social = 'Servicios Mineros del Norte SpA.') then
    raise notice 'Servicios Mineros del Norte SpA. ya existe. Nada que hacer.';
    return;
  end if;

  insert into public.empresa (razon_social, rut, contacto)
    values ('Servicios Mineros del Norte SpA.', '76.567.890-1', 'Supervisor de Turno M. Bravo (ficticio)')
    returning id into v_empresa;

  insert into public.contrato_empresa (empresa_id, vigencia_desde, vigencia_hasta, headcount, tarifa_convenida, creado_por)
    values (v_empresa, v_desde, v_hasta, 5, 24000, v_admin)
    returning id into v_contrato;

  -- Camas NUEVAS (numero 2) en piezas dobles que hoy solo usan 1 de
  -- sus 2 plazas — NO se toca ninguna de las 4 camas libres actuales
  -- (piezas 3, 4, 5 y 7 cama 1).
  insert into public.cama (habitacion_id, numero) values (v_pieza3, 2) returning id into v_cama3;
  insert into public.cama (habitacion_id, numero) values (v_pieza4, 2) returning id into v_cama4;
  insert into public.cama (habitacion_id, numero) values (v_pieza6, 2) returning id into v_cama6;
  insert into public.cama (habitacion_id, numero) values (v_pieza8, 2) returning id into v_cama8;
  insert into public.cama (habitacion_id, numero) values (v_pieza9, 2) returning id into v_cama9;
  v_camas_identificadas := array[v_cama3, v_cama4, v_cama6];

  -- 3 de 5 cupos YA identificados (trabajador con nombre y cama) + su
  -- reserva, igual que un check-in de empresa normal.
  for i in 1..3 loop
    insert into public.trabajador (contrato_empresa_id, nombre, cama_id)
      values (v_contrato, v_nombres[i], v_camas_identificadas[i])
      returning id into v_trabajador;
    insert into public.reserva (tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, estado, creado_por, uuid_idempotente)
      values ('empresa', v_camas_identificadas[i], v_trabajador, v_contrato, v_desde, v_hasta, 'confirmada', v_admin, gen_random_uuid());
  end loop;

  -- 2 cupos reservados (cama bloqueada) pero SIN trabajador todavía —
  -- demuestra HU-12: la cama está comprometida, falta identificar a la
  -- persona cuando llegue.
  insert into public.reserva (tipo_cliente, cama_id, contrato_empresa_id, cupo_numero, fecha_inicio, fecha_fin, estado, creado_por, uuid_idempotente)
    values
      ('empresa', v_cama8, v_contrato, 4, v_desde, v_hasta, 'confirmada', v_admin, gen_random_uuid()),
      ('empresa', v_cama9, v_contrato, 5, v_desde, v_hasta, 'confirmada', v_admin, gen_random_uuid());

  -- Consumos de los últimos 10 días SOLO para los 3 trabajadores
  -- identificados (los otros 2 cupos no tienen a nadie que coma ni
  -- duerma todavía) — esto deja, para TODOS los días, esperado=5
  -- (headcount) vs servido<=3: el caso real de "pagamos por 5, comieron
  -- 3" que pidió la clienta como demo principal.
  for v_dia in select generate_series(current_date - 10, current_date - 1, interval '1 day')::date loop
    insert into public.consumo (trabajador_id, tipo_consumo, registrado_por, fecha_hora, uuid_idempotente)
      select t.id, tc.tipo, v_admin, v_dia + tc.hora, gen_random_uuid()
      from public.trabajador t
      cross join (values ('desayuno'::tipo_consumo, time '07:30'),
                          ('almuerzo'::tipo_consumo, time '13:00'),
                          ('cena'::tipo_consumo, time '20:00')) as tc(tipo, hora)
      where t.contrato_empresa_id = v_contrato;
    perform public.generar_cama_noche(v_dia);
    perform public.recalcular_conciliacion(v_contrato, v_dia);
  end loop;

  -- Caso B (diferencia PENDIENTE, sin justificar): los días más
  -- recientes se dejan tal cual — es el caso que se muestra en vivo.
  -- Un día anterior sí queda justificado (motivo tipificado 'otro',
  -- porque el motivo real —cupos aún sin identificar— no calza con
  -- los 4 motivos de terreno) para mostrar cómo se cierra un
  -- descuadre ya explicado.
  insert into public.justificacion_descuadre (conciliacion_diaria_id, motivo, supervisor_nombre, registrado_por)
    select id, 'otro', 'Supervisor de Turno M. Bravo', v_admin
    from public.conciliacion_diaria
    where contrato_empresa_id = v_contrato and fecha = current_date - 5
      and cantidad_esperada <> cantidad_servida;
  perform public.recalcular_conciliacion(v_contrato, current_date - 5);
end $do$;

commit;
SQL


echo "=== 4) Empresa con contrato histórico finalizado: Transportes Costa Azul Ltda. ==="
psql_admin <<'SQL'
begin;
set local timezone to 'America/Santiago';

do $$
declare
  v_admin uuid := (select id from public.usuario where nombre = 'María (Administradora)');
  v_empresa uuid;
  v_contrato uuid;
  v_desde date := current_date - 120;
  v_hasta date := current_date - 60;
  v_cama3 uuid := (select c.id from public.cama c join public.habitacion h on h.id=c.habitacion_id where h.numero=3 and c.numero=1);
  v_cama4 uuid := (select c.id from public.cama c join public.habitacion h on h.id=c.habitacion_id where h.numero=4 and c.numero=1);
  v_nombres text[] := array['Esteban Rivas', 'Francisco Soto'];
  v_camas uuid[];
  v_trabajador uuid;
  v_dia date;
  i int;
begin
  if exists (select 1 from public.empresa where razon_social = 'Transportes Costa Azul Ltda.') then
    raise notice 'Transportes Costa Azul Ltda. ya existe. Nada que hacer.';
    return;
  end if;

  insert into public.empresa (razon_social, rut, contacto)
    values ('Transportes Costa Azul Ltda.', '76.678.901-2', 'Jefe de Flota C. Araya (ficticio)')
    returning id into v_empresa;

  insert into public.contrato_empresa (empresa_id, vigencia_desde, vigencia_hasta, headcount, tarifa_convenida, creado_por)
    values (v_empresa, v_desde, v_hasta, 2, 22000, v_admin)
    returning id into v_contrato;

  -- Reutiliza las camas 1 de las piezas 3 y 4 (las mismas que hoy
  -- están libres): como esta reserva ya terminó hace 60 días, no se
  -- solapa con nada vigente y la cama sigue libre hoy.
  v_camas := array[v_cama3, v_cama4];
  for i in 1..2 loop
    insert into public.trabajador (contrato_empresa_id, nombre)
      values (v_contrato, v_nombres[i])
      returning id into v_trabajador;
    insert into public.reserva (tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, estado, creado_por, uuid_idempotente)
      values ('empresa', v_camas[i], v_trabajador, v_contrato, v_desde, v_hasta, 'confirmada', v_admin, gen_random_uuid());
    update public.trabajador set cama_id = v_camas[i] where id = v_trabajador;

    for v_dia in select generate_series(v_desde, v_hasta, interval '1 day')::date loop
      insert into public.consumo (trabajador_id, tipo_consumo, registrado_por, fecha_hora, uuid_idempotente)
        values
          (v_trabajador, 'desayuno', v_admin, v_dia + time '07:30', gen_random_uuid()),
          (v_trabajador, 'almuerzo', v_admin, v_dia + time '13:00', gen_random_uuid()),
          (v_trabajador, 'cena',     v_admin, v_dia + time '20:00', gen_random_uuid());
    end loop;
  end loop;

  -- Caso A (sin diferencias): contrato cerrado y cuadrado del todo.
  for v_dia in select generate_series(v_desde, v_hasta, interval '1 day')::date loop
    perform public.generar_cama_noche(v_dia);
    perform public.recalcular_conciliacion(v_contrato, v_dia);
  end loop;
end $$;

commit;
SQL

echo "=== 5) Compras de insumos (costeo PMP) ==="
psql_admin <<'SQL'
begin;
set local timezone to 'America/Santiago';

do $$
declare
  v_admin uuid := (select id from public.usuario where nombre = 'María (Administradora)');
  v_insumo uuid;
begin
  if exists (select 1 from public.compra_insumo) then
    raise notice 'Ya existen compras de insumos. No se vuelve a sembrar (histórico inmutable).';
    return;
  end if;

  insert into public.insumo (nombre, categoria, unidad_medida) values
    ('Arroz grado 1', 'abarrotes', 'kg'),
    ('Fideos espagueti', 'abarrotes', 'kg'),
    ('Aceite vegetal', 'abarrotes', 'litro'),
    ('Carne de vacuno (posta)', 'carnes', 'kg'),
    ('Pollo entero', 'carnes', 'kg'),
    ('Papas', 'verduras', 'kg'),
    ('Verduras surtidas', 'verduras', 'kg'),
    ('Gas licuado 45kg', 'gas_combustible', 'cilindro')
  on conflict (nombre) do nothing;

  select id into v_insumo from public.insumo where nombre = 'Arroz grado 1';
  insert into public.compra_insumo (insumo_id, categoria, monto_total, cantidad, rendimiento_estimado, fecha, registrado_por, uuid_idempotente, proveedor)
    values (v_insumo, 'abarrotes', 32000, 25, 100, current_date - 25, v_admin, gen_random_uuid(), 'Distribuidora Paposo (ficticio)');
  insert into public.compra_insumo (insumo_id, categoria, monto_total, cantidad, rendimiento_estimado, fecha, registrado_por, uuid_idempotente, proveedor)
    values (v_insumo, 'abarrotes', 35000, 25, 100, current_date - 5, v_admin, gen_random_uuid(), 'Distribuidora Paposo (ficticio)');

  select id into v_insumo from public.insumo where nombre = 'Fideos espagueti';
  insert into public.compra_insumo (insumo_id, categoria, monto_total, cantidad, rendimiento_estimado, fecha, registrado_por, uuid_idempotente, proveedor)
    values (v_insumo, 'abarrotes', 18000, 20, 80, current_date - 20, v_admin, gen_random_uuid(), 'Distribuidora Paposo (ficticio)');

  select id into v_insumo from public.insumo where nombre = 'Aceite vegetal';
  insert into public.compra_insumo (insumo_id, categoria, monto_total, cantidad, rendimiento_estimado, fecha, registrado_por, uuid_idempotente, proveedor)
    values (v_insumo, 'abarrotes', 36000, 18, 180, current_date - 18, v_admin, gen_random_uuid(), 'Distribuidora Paposo (ficticio)');

  select id into v_insumo from public.insumo where nombre = 'Carne de vacuno (posta)';
  insert into public.compra_insumo (insumo_id, categoria, monto_total, cantidad, rendimiento_estimado, fecha, registrado_por, uuid_idempotente, proveedor)
    values (v_insumo, 'carnes', 135000, 15, 60, current_date - 10, v_admin, gen_random_uuid(), 'Carnicería El Vacuno (ficticio)');

  select id into v_insumo from public.insumo where nombre = 'Pollo entero';
  insert into public.compra_insumo (insumo_id, categoria, monto_total, cantidad, rendimiento_estimado, fecha, registrado_por, uuid_idempotente, proveedor)
    values (v_insumo, 'carnes', 70000, 20, 80, current_date - 8, v_admin, gen_random_uuid(), 'Carnicería El Vacuno (ficticio)');

  select id into v_insumo from public.insumo where nombre = 'Papas';
  insert into public.compra_insumo (insumo_id, categoria, monto_total, cantidad, rendimiento_estimado, fecha, registrado_por, uuid_idempotente, proveedor)
    values (v_insumo, 'verduras', 32000, 40, 160, current_date - 6, v_admin, gen_random_uuid(), 'Verdulería Paposo (ficticio)');

  select id into v_insumo from public.insumo where nombre = 'Verduras surtidas';
  insert into public.compra_insumo (insumo_id, categoria, monto_total, cantidad, rendimiento_estimado, fecha, registrado_por, uuid_idempotente, proveedor)
    values (v_insumo, 'verduras', 45000, 25, 100, current_date - 4, v_admin, gen_random_uuid(), 'Verdulería Paposo (ficticio)');

  select id into v_insumo from public.insumo where nombre = 'Gas licuado 45kg';
  insert into public.compra_insumo (insumo_id, categoria, monto_total, cantidad, fecha, registrado_por, uuid_idempotente, proveedor)
    values (v_insumo, 'gas_combustible', 60000, 1, current_date - 15, v_admin, gen_random_uuid(), 'Gasco (ficticio)');
end $$;

commit;
SQL

echo "=== 6) Aseo: historial adicional (tipo diario — nunca cambia el estado de la pieza) ==="
psql_admin <<'SQL'
begin;
set local timezone to 'America/Santiago';

do $$
declare
  v_admin uuid := (select id from public.usuario where nombre = 'María (Administradora)');
  v_pieza8 uuid := (select id from public.habitacion where numero = 8);
  v_cama8_1 uuid := (select c.id from public.cama c join public.habitacion h on h.id=c.habitacion_id where h.numero=8 and c.numero=1);
begin
  -- Historial de varios días para la pieza 8 (Rosa Soto), con un
  -- registro detallado a nivel de cama (cambio de sábanas) — todo
  -- `diario`, nunca `post_checkout`, para no disparar el trigger que
  -- libera la pieza (esa pieza sigue Ocupada, como corresponde).
  if exists (select 1 from public.aseo where habitacion_id = v_pieza8 and modalidad = 'detallado') then
    raise notice 'El historial detallado de la pieza 8 ya existe. Nada que hacer.';
    return;
  end if;

  insert into public.aseo (habitacion_id, tipo, responsable, fecha_hora, modalidad, cama_id, tareas, observaciones, responsable_declarado, uuid_idempotente)
  values
    (v_pieza8, 'diario', v_admin, current_date - 2 + time '10:00', 'rapido', null, null, null, null, gen_random_uuid()),
    (v_pieza8, 'diario', v_admin, current_date - 1 + time '10:15', 'detallado', v_cama8_1,
      '{"cambio_sabanas": true, "bano": true, "basura": true}', 'Cambio de sábanas y toallas.', 'Encargada de Registro', gen_random_uuid());
end $$;

commit;
SQL

echo "=== Validaciones finales ==="
psql_admin -c "
select 'camas libres hoy' as metrica, count(*)::text as valor
from public.cama c
where c.id not in (select cama_id from public.reserva where estado='confirmada' and (fecha_fin is null or fecha_fin>=current_date))
union all
select 'empresas', count(*)::text from public.empresa
union all
select 'contratos', count(*)::text from public.contrato_empresa
union all
select 'trabajadores', count(*)::text from public.trabajador
union all
select 'compras de insumos', count(*)::text from public.compra_insumo;
"

echo ""
echo "=== Camas libres para la demo en vivo ==="
psql_admin -c "
select h.numero as pieza, c.numero as cama
from public.cama c join public.habitacion h on h.id=c.habitacion_id
where c.id not in (select cama_id from public.reserva where estado='confirmada' and (fecha_fin is null or fecha_fin>=current_date))
order by h.numero, c.numero;
"

echo ""
echo "=== Conciliación de las 3 empresas demo (últimos días) ==="
psql_admin -c "
select e.razon_social, cd.fecha, cd.tipo, cd.cantidad_esperada, cd.cantidad_servida, cd.estado
from public.conciliacion_diaria cd
join public.contrato_empresa ce on ce.id = cd.contrato_empresa_id
join public.empresa e on e.id = ce.empresa_id
where e.razon_social in ('Minera Paposo Demo Ltda.', 'Servicios Mineros del Norte SpA.', 'Transportes Costa Azul Ltda.')
order by e.razon_social, cd.fecha desc, cd.tipo
limit 30;
"

echo ""
echo "=== Listo. Entorno de demo preparado. ==="
