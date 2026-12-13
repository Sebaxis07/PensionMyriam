import type { AbstractPowerSyncDatabase, PowerSyncBackendConnector } from "@powersync/web";
import { UpdateType } from "@powersync/web";
import { supabase } from "./supabase";
import { subirCuposEmpresa } from "../features/nomina/subirCuposEmpresa";
import { clasificarMetaConflicto } from "../features/sync/clasificarConflicto";
import { notificarSesionBloqueadaSync } from "../features/sync/estadoSesionSync";
import { fechaSantiago } from "./fechaNegocio";
import { POWERSYNC_URL } from "./env";

// Tablas de solo inserción que no otorgan GRANT UPDATE en Postgres:
// se descartan PATCH/DELETE accidentales sobre ellas.
const TABLAS_SIN_MUTACION = new Set([
  "movimiento_stock",
  "receta_version",
  "receta_item",
  "menu_dia",
  "declaracion_sin_compras",
  "venta_particular"
]);

// Paquete A (A2): tablas cuyas altas (UpdateType.PUT) se envían con
// `upsert(..., { onConflict: pk, ignoreDuplicates: true })`
// (`Prefer: resolution=ignore-duplicates` -> `ON CONFLICT (pk) DO NOTHING`).
// Evita falsos rechazos en reenvíos exactos tras un corte de red (403 por RLS
// en consumo/aseo, 409 _pkey en movimiento_stock/declaracion_sin_compras,
// 23514 en reserva ya cancelada) sin requerir GRANT UPDATE ni disparar
// doble cálculo de PMP en compra_insumo.
export const TABLAS_PUT_IGNORAR_DUPLICADOS = new Set([
  "consumo",
  "venta_particular",
  "aseo",
  "checkin",
  "checkout",
  "movimiento_stock",
  "declaracion_sin_compras",
  "compra_insumo",
  "cierre_facturacion",
  "receta_version",
  "receta_item",
  "menu_dia",
  "contrato_empresa",
  "reserva"
]);

// Tablas cuyos triggers BEFORE INSERT validan estado actual de otra fila o
// pueden generar efectos secundarios antes de llegar a ON CONFLICT DO NOTHING
// (ej. `validar_reserva_antes_checkin` da 23514 si se reenvía un checkin tras
// checkout; `aplicar_reglas_ocupacion_y_prioridad` en reserva). Si el id ya
// existe en Postgres, el reenvío se absorbe antes de ejecutar el PUT.
// TODO (deuda técnica post-defensa): hacer idempotentes estos triggers
// BEFORE INSERT en una migración futura (retornando NULL cuando ya existe
// una fila con el mismo id) para eliminar este pre-check del cliente.
export const TABLAS_PUT_PRECHECK_ID = new Set(["checkin", "reserva"]);

// Tablas cuya PK real en Postgres no se llama "id" (ver comentario en
// uploadData). Se agrega una entrada acá si un sprint futuro suma otra
// tabla con el mismo patrón 1:1-sin-surrogate.
const PK_POR_TABLA: Record<string, string> = {
  checkout: "checkin_id"
};

export type ClasificacionError =
  | "transitorio"
  | "sesion"
  | "duplicado_idempotente"
  | "rechazo_permanente";

/**
 * HU-28/HU-42 + Paquete A (A1): no todo error 4xx/23xxx/42xxx/PGRST
 * significa lo mismo.
 * - Sesión vencida / JWT inválido (401, PGRST301, PGRST303): NUNCA se
 *   descarta ni se marca como rechazo permanente; queda en la cola para
 *   reintentarse al recuperar sesión.
 * - Reintento idempotente sobre `uuid_idempotente` (23505): éxito
 *   disfrazado de error, no se avisa ni se reintenta.
 * - Cualquier otro 4xx (incluido 403 de permisos reales), 23xxx, 42xxx
 *   o PGRST: rechazo permanente visible en `operacion_rechazada`.
 */
export function clasificarErrorSync(opError: any): ClasificacionError {
  const status = Number(opError?.status ?? opError?.statusCode);
  const code = String(opError?.code ?? "");
  const mensaje = String(opError?.message ?? "");

  if (status === 401 || code === "PGRST301" || code === "PGRST303") {
    return "sesion";
  }

  const esErrorPermanente =
    (status >= 400 && status < 500) ||
    code.startsWith("23") || // 23503 (FK), 23505 (unique), 23P01 (exclusion), 23514 (check)
    code.startsWith("42") || // error de esquema o sintaxis
    code.startsWith("PGRST"); // error de validación de PostgREST

  if (!esErrorPermanente) return "transitorio";

  // Postgres nombra el constraint autogenerado "<tabla>_uuid_idempotente_key"
  // (ver db/migrations/0001_init.sql) y SIEMPRE lo incluye en el mensaje
  // de duplicate key — barrera secundaria cuando id es distinto pero
  // uuid_idempotente coincide.
  if (code === "23505" && mensaje.includes("uuid_idempotente")) {
    return "duplicado_idempotente";
  }

  return "rechazo_permanente";
}

/**
 * P-06 (cierre de entrega). Rechazo silencioso por permisos.
 *
 * Cuando una policy de RLS no deja tocar una fila, Postgres no lanza
 * error: simplemente no hay fila que actualizar o borrar. PostgREST
 * traduce eso a un 204 sin cuerpo, que supabase-js entrega como éxito.
 * La auditoría del 30 de noviembre lo comprobó contra el servidor real
 * (hallazgo B-06, evidencia en auditoria/logs/api-roles-escritura.log):
 * un PATCH de la Encargada sobre `config_costos` devolvió 204 y el dato
 * no cambió, sin que nadie se enterara. Eso contradice RNF-09 y el
 * criterio de HU-42, que prometen que ninguna operación se pierde sin
 * aviso.
 *
 * La solución es pedir el conteo exacto de filas afectadas y tratar el
 * cero como rechazo permanente, para que pase por el mismo camino que
 * cualquier otro rechazo y quede en `operacion_rechazada`.
 *
 * El texto menciona "permiso" a propósito: describirRechazo() en
 * RegistroRechazado.tsx lo reconoce y le muestra a la usuaria el mensaje
 * simple de autorización, sin códigos internos.
 */
export function errorSinFilasAfectadas(tabla: string, operacion: "actualizar" | "borrar"): Error {
  const error: any = new Error(
    `El servidor no aplicó el cambio en "${tabla}": la operación no alcanzó ninguna fila. ` +
      `Lo más probable es que esta cuenta no tenga permiso para ${operacion} ese dato, ` +
      `o que otra persona lo haya cambiado antes.`
  );
  error.code = "PGRST-SIN-FILAS";
  error.status = 403;
  return error;
}

/**
 * Lanza el rechazo cuando el servidor informó cero filas afectadas.
 * Un `count` nulo o indefinido NO se trata como rechazo: significa que
 * el servidor no informó el conteo, y en ese caso se prefiere no
 * inventar un rechazo que no se puede demostrar.
 */
export function exigirFilasAfectadas(
  count: number | null | undefined,
  tabla: string,
  operacion: "actualizar" | "borrar"
): void {
  if (count === 0) throw errorSinFilasAfectadas(tabla, operacion);
}

/**
 * Conector de subida: PowerSync mantiene la cola local (offline-first,
 * RNF-02); este conector es lo único que sabe cómo empujarla al
 * backend vía PostgREST cuando hay señal. Si `uploadData` lanza, la
 * transacción se reintenta más tarde — no se pierde (RNF-06).
 */
export class SupabaseConnector implements PowerSyncBackendConnector {
  async fetchCredentials() {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) {
      return null;
    }
    return {
      endpoint: POWERSYNC_URL,
      token: data.session.access_token
    };
  }

  async uploadData(database: AbstractPowerSyncDatabase) {
    const transaction = await database.getNextCrudTransaction();
    if (!transaction) return;

    // Paquete A (A1): verificar sesión activa antes de despachar la cola.
    // Evita que supabase-js caiga a la clave anon cuando el token vence
    // o el refresco falla por microcorte, provocando 401.
    if (typeof supabase.auth?.getSession === "function") {
      const resultadoSesion = await supabase.auth.getSession();
      if (resultadoSesion && typeof resultadoSesion === "object") {
        const { data: sesionData, error: sesionError } = resultadoSesion;
        if (sesionError || !sesionData?.session?.access_token) {
          notificarSesionBloqueadaSync(true);
          const err = new Error(
            "Sesión no disponible para sincronizar. Tus datos siguen guardados en el celular."
          ) as Error & { status?: number };
          err.status = 401;
          throw err;
        }
        notificarSesionBloqueadaSync(false);
      }
    }

    // HU-22: insumo.costo_promedio/cantidad_total SOLO debe recalcularlos
    // el trigger app.recalcular_costo_promedio() al insertar en
    // compra_insumo (0001_init.sql) — esa es la ÚNICA fuente de verdad
    // del Promedio Móvil Ponderado. El cliente escribe localmente ese
    // mismo cálculo en insumo (espejo optimista, para ver el costo
    // actualizado al instante sin conexión — ver registrarCompraInsumo.ts),
    // pero esa escritura nunca debe llegar intacta al servidor: el rol
    // "authenticated" SÍ tiene permiso de escribir insumo (Supabase
    // otorga privilegios amplios por defecto; la restricción real la
    // pone RLS, que para la Administradora permite escribir) — así que
    // si se sincronizara tal cual, el trigger del INSERT en
    // compra_insumo volvería a sumar la MISMA compra sobre un insumo que
    // el cliente ya había actualizado, contándola DOS VECES. Esto pasa
    // en DOS formas distintas, confirmadas ambas en
    // db/pgtap/10_pmp_insumo.sql:
    //   (a) insumo EXISTENTE: el cliente emite un PATCH con el PMP ya
    //       recalculado — se omite por completo, el insert en
    //       compra_insumo basta.
    //   (b) insumo NUEVO: el cliente emite un PUT (insert) con
    //       cantidad_total/costo_promedio ya iguales a esta primera
    //       compra (no hay insumo previo con el que promediar) — ese
    //       insert SÍ debe llegar (compra_insumo.insumo_id es FK y
    //       exige que la fila exista), pero con cantidad_total=0 y
    //       costo_promedio=0, para que el trigger arranque desde cero y
    //       calcule él solo el valor correcto a partir de la compra.
    const haySuCompraEnEstaTransaccion = transaction.crud.some((o) => o.table === "compra_insumo");
    let ingresoRechazado = false;
    const trabajadoresConReservaRechazada = new Set<string>();
    const conciliacionesRecalculadas = new Set<string>();
    const consumosSubidos: Array<{ trabajadorId: string; fecha: string }> = [];

    async function recalcularEnServidor(contratoId: string, fecha: string): Promise<void> {
      const clave = `${contratoId}|${fecha}`;
      if (conciliacionesRecalculadas.has(clave)) return;
      if (typeof supabase.rpc !== "function") return;

      const { error: errCama } = await supabase.rpc("generar_cama_noche", { p_fecha: fecha });
      if (errCama && clasificarErrorSync(errCama) === "transitorio") throw errCama;

      const { error: errRecalc } = await supabase.rpc("recalcular_conciliacion", {
        p_contrato_empresa_id: contratoId,
        p_fecha: fecha
      });
      if (errRecalc) {
        if (clasificarErrorSync(errRecalc) === "transitorio") throw errRecalc;
        throw errRecalc;
      }
      conciliacionesRecalculadas.add(clave);
    }

    try {
      if (
        await subirCuposEmpresa(database, transaction.crud, (error) => {
          const clase = clasificarErrorSync(error);
          if (clase === "sesion") notificarSesionBloqueadaSync(true);
          return clase === "transitorio" || clase === "sesion";
        })
      ) {
        await transaction.complete();
        notificarSesionBloqueadaSync(false);
        return;
      }
      for (const op of transaction.crud) {
        if (ingresoRechazado && op.table === "habitacion" && op.op === UpdateType.PATCH) continue;
        // B06/B03: si el alta de reserva de este trabajador fue rechazada
        // por solape (23P01) en esta misma transacción, no enviar el PATCH
        // acompañante que sobrescribiría trabajador.cama_id en Postgres.
        if (op.table === "trabajador" && op.op === UpdateType.PATCH && trabajadoresConReservaRechazada.has(op.id)) {
          continue;
        }

        // Conciliación diaria offline-first: nunca sobrescribir Postgres con la
        // foto parcial de un solo celular ni chocar contra UNIQUE(contrato, fecha, tipo).
        // En su lugar se dispara el recálculo oficial en Postgres, que suma ambos celulares.
        if (op.table === "conciliacion_diaria") {
          if (op.op === UpdateType.DELETE) continue;
          let contratoId = op.opData?.contrato_empresa_id ? String(op.opData.contrato_empresa_id) : "";
          let fecha = op.opData?.fecha ? String(op.opData.fecha) : "";
          if ((!contratoId || !fecha) && typeof database.getAll === "function") {
            const filas = await database.getAll<{ contrato_empresa_id: string; fecha: string }>(
              "select contrato_empresa_id, fecha from conciliacion_diaria where id = ? limit 1",
              [op.id]
            );
            contratoId = filas[0]?.contrato_empresa_id ?? contratoId;
            fecha = filas[0]?.fecha ?? fecha;
          }
          if (contratoId && fecha) {
            await recalcularEnServidor(contratoId, fecha);
          }
          continue;
        }

        // Justificación de descuadre creada offline: si la fila local de
        // conciliacion_diaria tenía un UUID temporal distinto al oficial de Postgres,
        // se asegura el recálculo en servidor y se remapea conciliacion_diaria_id.
        if (op.table === "justificacion_descuadre" && op.op === UpdateType.PUT && op.opData?.conciliacion_diaria_id) {
          const concLocalId = String(op.opData.conciliacion_diaria_id);
          if (typeof database.getAll === "function") {
            const filas = await database.getAll<{
              contrato_empresa_id: string;
              fecha: string;
              tipo: string;
            }>(
              "select contrato_empresa_id, fecha, tipo from conciliacion_diaria where id = ? limit 1",
              [concLocalId]
            );
            const meta = filas[0];
            if (meta?.contrato_empresa_id && meta?.fecha && meta?.tipo) {
              await recalcularEnServidor(meta.contrato_empresa_id, meta.fecha);
              const tablaConc: any = supabase.from("conciliacion_diaria");
              if (typeof tablaConc?.select === "function") {
                const { data: concRemota, error: errRemota } = await tablaConc
                  .select("id")
                  .eq("contrato_empresa_id", meta.contrato_empresa_id)
                  .eq("fecha", meta.fecha)
                  .eq("tipo", meta.tipo)
                  .maybeSingle();
                if (errRemota) throw errRemota;
                if (concRemota?.id) {
                  op.opData = { ...op.opData, conciliacion_diaria_id: concRemota.id };
                }
              }
            }
          }
        }
        // (a) insumo EXISTENTE: el PATCH con el PMP ya recalculado nunca
        // es una escritura legítima para sincronizar — el trigger es la
        // única fuente de verdad, así que se omite siempre, sin importar
        // si esta transacción puntual trae o no su compra_insumo.
        if (op.table === "insumo" && op.op === UpdateType.PATCH) {
          continue;
        }
        // (b) insumo NUEVO: el insert sí debe llegar (FK de
        // compra_insumo.insumo_id), pero solo se fuerza a cero cuando
        // viene junto a su primera compra en la MISMA transacción — si
        // alguna vez existiera una creación de catálogo sin compra
        // asociada, sus valores iniciales no deben tocarse.
        if (op.table === "insumo" && op.op === UpdateType.PUT && haySuCompraEnEstaTransaccion) {
          op.opData = { ...(op.opData ?? {}), cantidad_total: 0, costo_promedio: 0 };
        }

        // Migraciones 0030/0032: libros de solo inserción sin GRANT UPDATE.
        // Un PATCH o DELETE sobre estas tablas nunca es válido y se descarta.
        if (TABLAS_SIN_MUTACION.has(op.table) && op.op !== UpdateType.PUT) {
          continue;
        }

        if (op.op === UpdateType.DELETE && ["reserva", "trabajador", "checkin"].includes(op.table)) {
          const {data,error} = await supabase.from(op.table).select("id").eq("id",op.id).maybeSingle();
          if(error) throw error;
          if(!data) continue; // Limpieza idempotente de una escritura local rechazada.
        }
        if (op.op === UpdateType.PATCH && op.table === "trabajador" && "cama_id" in (op.opData ?? {})) {
          const tablaTrab: any = supabase.from("trabajador");
          if (typeof tablaTrab?.select === "function") {
            const { data, error } = await tablaTrab.select("cama_id").eq("id", op.id).maybeSingle();
            if (error) throw error;
            if (data && (data.cama_id ?? null) === (op.opData?.cama_id ?? null)) continue; // Reversión local ya coincide con Postgres.
          }
        }
        const table = supabase.from(op.table);
        const pk = PK_POR_TABLA[op.table] ?? "id";
        try {
          switch (op.op) {
            case UpdateType.PUT: {
              // Paquete A (A2): pre-check por id en tablas con triggers BEFORE INSERT
              // sensibles al estado posterior (checkin tras checkout, reserva tras
              // cancelación). Si la fila ya existe en Postgres, este PUT es un
              // reenvío exacto y se absorbe sin activar BEFORE INSERT.
              if (TABLAS_PUT_PRECHECK_ID.has(op.table) && typeof (table as any)?.select === "function") {
                const eqQuery = (table as any).select(pk)?.eq?.(pk, op.id);
                if (typeof eqQuery?.maybeSingle === "function") {
                  const { data: yaExiste, error: errPrecheck } = await eqQuery.maybeSingle();
                  if (errPrecheck) throw errPrecheck;
                  if (yaExiste) {
                    break;
                  }
                }
              }

              // TRANSITORIO (migración 0050): descartar `referencia_cliente` si quedó
              // en una operación previamente encolada en SQLite local (ej. tests de
              // persistencia) para evitar PGRST204 tras eliminar la columna en Postgres.
              const datosPut =
                op.table === "venta_particular" && op.opData && "referencia_cliente" in op.opData
                  ? (({ referencia_cliente: _descartada, ...resto }) => resto)(op.opData)
                  : (op.opData ?? {});

              const usarIgnoreDuplicates = TABLAS_PUT_IGNORAR_DUPLICADOS.has(op.table);
              await table
                .upsert(pk === "id" ? { ...datosPut, id: op.id } : { ...datosPut }, {
                  onConflict: pk,
                  ...(usarIgnoreDuplicates ? { ignoreDuplicates: true } : {})
                })
                .throwOnError();
              if (op.table === "consumo" && op.opData?.trabajador_id && op.opData?.fecha_hora) {
                try {
                  consumosSubidos.push({
                    trabajadorId: String(op.opData.trabajador_id),
                    fecha: fechaSantiago(String(op.opData.fecha_hora))
                  });
                } catch {
                  // fecha_hora inválida: omitir recálculo auxiliar
                }
              }
              break;
            }
            case UpdateType.PATCH: {
              // P-06: `count: "exact"` agrega el encabezado Prefer:
              // count=exact, con el que PostgREST informa cuántas filas
              // tocó. Sin esto, una fila que RLS filtra se veía igual
              // que un cambio aplicado.
              const respuesta: any = await table
                .update(op.opData ?? {}, { count: "exact" })
                .eq(pk, op.id)
                .throwOnError();
              exigirFilasAfectadas(respuesta?.count, op.table, "actualizar");
              break;
            }
            case UpdateType.DELETE: {
              const respuesta: any = await table
                .delete({ count: "exact" })
                .eq(pk, op.id)
                .throwOnError();
              exigirFilasAfectadas(respuesta?.count, op.table, "borrar");
              break;
            }
          }
        } catch (opError: any) {
          const clasificacion = clasificarErrorSync(opError);

          if (clasificacion === "sesion") {
            // Paquete A (A1): sesión vencida o JWT inválido. Nunca se
            // descarta ni se registra como rechazo permanente; se avisa
            // a la UI y se relanza para reintentar al recuperar sesión.
            notificarSesionBloqueadaSync(true);
            throw opError;
          }

          if (clasificacion === "transitorio") {
            // Error de red o 5xx del servidor: re-lanzar para que PowerSync
            // reintente la transacción completa más tarde (RNF-06).
            throw opError;
          }

          if (clasificacion === "duplicado_idempotente") {
            // Esta operación ya se aplicó en un envío anterior (corte a
            // mitad de sincronización); no es un rechazo, es el caso
            // exitoso de la idempotencia. No se avisa a la usuaria.
            continue;
          }

          let datosExtra: Record<string, unknown> = {};

          // Un segundo teléfono pudo registrar la llegada mientras este
          // cancelaba sin señal. Se recupera el estado autorizado antes
          // de completar la cola; si falla la lectura, se reintenta.
          if (op.table === "reserva" && op.op === UpdateType.PATCH && op.opData?.estado === "cancelada") {
            const { data, error } = await supabase.from("reserva")
              .select("estado,motivo_cancelacion,cancelada_por,cancelada_en,uuid_cancelacion")
              .eq("id", op.id).single();
            if (error || !data) throw error ?? new Error("No se pudo recuperar la reserva.");
            await database.execute(
              "update reserva set estado = ?, motivo_cancelacion = ?, cancelada_por = ?, cancelada_en = ?, uuid_cancelacion = ? where id = ?",
              [data.estado, data.motivo_cancelacion, data.cancelada_por, data.cancelada_en, data.uuid_cancelacion, op.id]
            );
          }
          if (
            op.table === "checkin" &&
            /reserva no está confirmada|no está Disponible/i.test(String(opError?.message))
          ) {
            ingresoRechazado = true;
            const reservaId = String(op.opData?.reserva_id ?? "");
            const { data: reserva, error: errorReserva } = await supabase.from("reserva").select("cama_id").eq("id", reservaId).single();
            if (errorReserva) throw errorReserva;
            const { data: cama, error: errorCama } = await supabase.from("cama").select("habitacion_id").eq("id", reserva!.cama_id).single();
            if (errorCama) throw errorCama;
            const { data: habitacion, error: errorHabitacion } = await supabase
              .from("habitacion")
              .select("numero,estado,motivo_mantencion,mantencion_desde,mantencion_por")
              .eq("id", cama!.habitacion_id)
              .single();
            if (errorHabitacion) throw errorHabitacion;
            await database.execute("delete from checkin where id = ?", [op.id]);
            if (habitacion!.estado === "en_mantencion" || habitacion!.motivo_mantencion !== undefined) {
              await database.execute(
                "update habitacion set estado = ?, motivo_mantencion = ?, mantencion_desde = ?, mantencion_por = ? where id = ?",
                [
                  habitacion!.estado,
                  habitacion!.motivo_mantencion ?? null,
                  habitacion!.mantencion_desde ?? null,
                  habitacion!.mantencion_por ?? null,
                  cama!.habitacion_id
                ]
              );
            } else {
              await database.execute("update habitacion set estado = ? where id = ?", [
                habitacion!.estado,
                cama!.habitacion_id
              ]);
            }
            if (habitacion?.numero != null) {
              datosExtra.habitacion_numero = habitacion.numero;
            }
            if (cama?.habitacion_id) {
              datosExtra.habitacion_id = cama.habitacion_id;
            }
          }

          // CAMBIO-01 / B05: un PATCH de habitacion puede rechazarse por
          // reglas de negocio del servidor (pieza con huésped activo que no
          // puede pasar a mantención, desactivar con reservas futuras,
          // reducir capacidad por debajo de camas ocupadas, editar sin ser
          // Administradora). Se revierte al valor real leyéndolo del servidor.
          if (op.table === "habitacion" && op.op === UpdateType.PATCH) {
            datosExtra.habitacion_id = op.id;
            const tablaHab: any = supabase.from("habitacion");
            if (typeof tablaHab?.select === "function") {
              const { data: real, error: errorHabitacion } = await tablaHab
                .select("numero,capacidad,estado,motivo_mantencion,mantencion_desde,mantencion_por,activa")
                .eq("id", op.id)
                .maybeSingle();
              if (!errorHabitacion && real) {
                await database.execute(
                  "update habitacion set numero = ?, capacidad = ?, estado = ?, motivo_mantencion = ?, mantencion_desde = ?, mantencion_por = ?, activa = ? where id = ?",
                  [
                    real.numero,
                    real.capacidad,
                    real.estado,
                    real.motivo_mantencion ?? null,
                    real.mantencion_desde ?? null,
                    real.mantencion_por ?? null,
                    real.activa ? 1 : 0,
                    op.id
                  ]
                );
                if (real.numero != null) {
                  datosExtra.habitacion_numero = real.numero;
                }
              }
            }
          }

          // Fase 2 (0032): si el servidor rechaza marcar un plato estándar
          // por el índice único parcial `plato_estandar_unico_por_tipo`
          // (23505), revertimos al estado real del servidor, dejamos aviso
          // claro en `operacion_rechazada` y seguimos con la cola sin trabarla.
          if (
            op.table === "plato" &&
            String(opError?.code ?? "") === "23505" &&
            /plato_estandar_unico_por_tipo/i.test(String(opError?.message ?? ""))
          ) {
            try {
              const { data: real, error: errPlato } = await supabase
                .from("plato")
                .select("nombre,tipo_comida,activo,es_estandar")
                .eq("id", op.id)
                .maybeSingle();
              if (!errPlato && real) {
                await database.execute(
                  "update plato set nombre = ?, tipo_comida = ?, activo = ?, es_estandar = ? where id = ?",
                  [real.nombre, real.tipo_comida, real.activo ? 1 : 0, real.es_estandar ? 1 : 0, op.id]
                );
              }
            } catch {
              // Si no se pudo refrescar el estado local, igual seguimos con
              // el registro en operacion_rechazada sin trabar la cola ps_crud.
            }
            opError = {
              ...opError,
              message:
                "Otro celular ya marcó otro plato como estándar para esta comida. Se mantuvo el del servidor sin detener la sincronización."
            };
          }

          // Enriquecer contexto no sensible para reservas rechazadas (B03/B06)
          // antes de borrar la fila local.
          if (op.table === "reserva" && String(opError?.code ?? "") === "23P01") {
            const trabajadorId = String(op.opData?.trabajador_id ?? "");
            const camaRechazada = String(op.opData?.cama_id ?? "");
            if (trabajadorId) {
              trabajadoresConReservaRechazada.add(trabajadorId);
            }
            try {
              if (typeof (database as any).getAll === "function") {
                if (camaRechazada) {
                  const camaInfo = await database.getAll<{ cama_numero: number; habitacion_numero: number }>(
                    "select c.numero as cama_numero, h.numero as habitacion_numero from cama c join habitacion h on h.id = c.habitacion_id where c.id = ?",
                    [camaRechazada]
                  );
                  if (camaInfo[0]) {
                    datosExtra.cama_numero = camaInfo[0].cama_numero;
                    datosExtra.habitacion_numero = camaInfo[0].habitacion_numero;
                  }
                }
                if (trabajadorId) {
                  const trabInfo = await database.getAll<{ nombre: string }>(
                    "select nombre from trabajador where id = ?",
                    [trabajadorId]
                  );
                  if (trabInfo[0]?.nombre) {
                    datosExtra.trabajador_nombre = trabInfo[0].nombre;
                  }
                }
              }
            } catch {
              // Si no se pudo enriquecer el contexto, el rechazo se guarda igual.
            }
          }

          // Rechazo permanente genuino (HU-42): no queda solo en consola.
          // Se guarda en la tabla local operacion_rechazada para que la
          // usuaria pueda revisarlo después — el dato no desaparece sin aviso.
          try {
            const payloadDatos =
              op.table === "contrato_empresa"
                ? { ...(op.opData ?? {}), id: op.id }
                : { ...(op.opData ?? {}), ...datosExtra };
            const motivoTexto = String(opError?.message ?? opError);
            const { tipoConflicto, accionSugerida } = clasificarMetaConflicto(op.table, motivoTexto);
            await database.execute(
              `insert into operacion_rechazada
                 (id, tabla, operacion, motivo, datos_json, fecha_hora, tipo_conflicto, accion_sugerida, resuelta)
               values (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
              [
                crypto.randomUUID(),
                op.table,
                op.op,
                motivoTexto,
                JSON.stringify(payloadDatos),
                new Date().toISOString(),
                tipoConflicto,
                accionSugerida
              ]
            );
          } catch (errorAlGuardarRechazo) {
            console.error(
              "[PowerSync] No se pudo guardar evidencia del rechazo en operacion_rechazada:",
              errorAlGuardarRechazo
            );
          }

          // "El dato local se revierte" (HU-42 / B03 / B06): si Postgres
          // rechazó la reserva por EXCLUDE (23P01, cama o trabajador ya
          // ocupado en esas fechas), se borra la reserva local y se
          // restaura trabajador.cama_id desde el servidor (o se limpia si
          // todavía apunta a la cama rechazada).
          if (op.table === "reserva" && String(opError?.code ?? "") === "23P01") {
            const trabajadorId = String(op.opData?.trabajador_id ?? "");
            const camaRechazada = String(op.opData?.cama_id ?? "");
            let camaRealServidor: string | null | undefined = undefined;
            if (trabajadorId) {
              try {
                const tablaTrab: any = supabase.from("trabajador");
                if (typeof tablaTrab?.select === "function") {
                  const { data: trabReal, error: errTrab } = await tablaTrab
                    .select("cama_id")
                    .eq("id", trabajadorId)
                    .maybeSingle();
                  if (!errTrab && trabReal) {
                    camaRealServidor = trabReal.cama_id ?? null;
                  }
                }
              } catch {
                // Si falla la consulta al servidor, se limpia localmente si
                // apuntaba a la cama rechazada.
              }
            }
            try {
              await database.writeTransaction(async (tx) => {
                await tx.execute("delete from reserva where id = ?", [op.id]);
                if (trabajadorId) {
                  if (camaRealServidor !== undefined) {
                    await tx.execute(
                      "update trabajador set cama_id = ? where id = ?",
                      [camaRealServidor, trabajadorId]
                    );
                  } else {
                    await tx.execute(
                      "update trabajador set cama_id = null where id = ? and cama_id = ?",
                      [trabajadorId, camaRechazada]
                    );
                  }
                }
              });
            } catch {
              // Si la reversión falla, el rechazo ya quedó registrado
              // arriba — no se pierde evidencia, solo no se limpió el
              // estado local optimista de inmediato.
            }
          }

          console.warn(
            `[PowerSync] Rechazo permanente en ${op.table} (${op.op}), guardado en operacion_rechazada:`,
            opError?.message || opError
          );
        }
      }

      // Dos celulares reconectando casi a la vez: si el otro celular ya había
      // conciliado este día en Postgres y este celular solo subió consumos sin
      // abrir Revisión, se dispara recalcular_conciliacion para converger al
      // total combinado de ambos celulares (sin crear conciliaciones en días
      // que todavía nadie ha revisado).
      if (consumosSubidos.length > 0 && typeof database.getAll === "function") {
        const contratoPorTrabajador = new Map<string, string | null>();
        const paresRevisados = new Set<string>();
        for (const item of consumosSubidos) {
          let contratoId = contratoPorTrabajador.get(item.trabajadorId);
          if (contratoId === undefined) {
            const filasTrab = await database.getAll<{ contrato_empresa_id: string | null }>(
              "select contrato_empresa_id from trabajador where id = ? limit 1",
              [item.trabajadorId]
            );
            contratoId = filasTrab[0]?.contrato_empresa_id ?? null;
            contratoPorTrabajador.set(item.trabajadorId, contratoId);
          }
          if (!contratoId) continue;
          const clave = `${contratoId}|${item.fecha}`;
          if (conciliacionesRecalculadas.has(clave) || paresRevisados.has(clave)) continue;
          paresRevisados.add(clave);

          const tablaConc: any = supabase.from("conciliacion_diaria");
          if (typeof tablaConc?.select === "function") {
            const consulta = tablaConc
              .select("id")
              .eq("contrato_empresa_id", contratoId)
              .eq("fecha", item.fecha);
            if (typeof consulta?.limit === "function") {
              const { data: existentes, error: errExist } = await consulta.limit(1);
              if (errExist) {
                if (clasificarErrorSync(errExist) === "transitorio") throw errExist;
              } else if (Array.isArray(existentes) && existentes.length > 0) {
                await recalcularEnServidor(contratoId, item.fecha);
              }
            }
          }
        }
      }

      await transaction.complete();
      notificarSesionBloqueadaSync(false);
    } catch (err) {
      console.error("[PowerSync] Error subiendo transacción (se reintentará):", err);
      throw err;
    }
  }
}
