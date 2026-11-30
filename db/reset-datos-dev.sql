-- Reinicia los datos de DESARROLLO dejando SOLO las 2 cuentas de
-- usuario (Administradora y Encargada) y la estructura física real de
-- las 12 habitaciones (9 dobles + 3 individuales), cada una con sus
-- camas según su capacidad, en estado disponible.
--
-- Vacía por completo: empresas, contratos, trabajadores, reservas,
-- check-ins/check-outs, consumos, conciliaciones, justificaciones,
-- aseo, compras, insumos y la bitácora de habitaciones.
--
-- NO toca `usuario` ni `auth.users`: las cuentas de acceso sobreviven.
-- Pensado para correr como superusuario fuera de la app (nunca contra
-- una base real) — por eso usa TRUNCATE en los libros append-only
-- (consumo/aseo/bitácoras), que de otro modo rechazarían el DELETE.
--
-- Uso: db/reset-datos-dev.bat (o a mano con el mismo psql de siempre).
begin;

truncate public.habitacion_auditoria, public.bitacora_acceso_datos_personales,
  public.justificacion_descuadre, public.conciliacion_diaria, public.cierre_facturacion,
  public.contrato_empresa_ajuste, public.consumo, public.checkout, public.checkin,
  public.aseo, public.compra_insumo;

delete from public.reserva;
delete from public.trabajador;
delete from public.contrato_empresa;
delete from public.empresa;
delete from public.insumo;

-- Camas: vuelven a quedar exactamente las que corresponden a la
-- capacidad real de cada pieza (0029_camas_segun_capacidad.sql).
delete from public.cama;
insert into public.cama (habitacion_id, numero)
select h.id, n from public.habitacion h cross join lateral generate_series(1, h.capacidad) as n;

-- Habitaciones: se conservan las 12 filas (estructura física, no es
-- "seed"), pero vuelven a su estado de reposo. El paso por 'en_aseo'
-- es obligatorio para las que estaban 'ocupada' (la máquina de
-- estados, RNF-04, no permite saltar directo a 'disponible').
update public.habitacion set estado = 'en_aseo' where estado = 'ocupada';
update public.habitacion set estado = 'disponible', motivo_mantencion = null, activa = true;

commit;
