import { useQuery } from "@powersync/react";
import { mesHoySantiago } from "../../lib/fechaNegocio";

export type TrabajadorRow = {
  id: string;
  contrato_empresa_id: string;
  nombre: string;
  rut: string | null;
  cama_id: string | null;
  anonimizado_at?: string | null;
  habitacion_numero?: number | null;
  cama_numero?: number | null;
  comidas_mes?: number;
};

/** Nómina de trabajadores de un contrato con pieza/cama y comidas del mes actual. */
export function useNomina(contratoEmpresaId: string): TrabajadorRow[] {
  const prefijoMes = `${mesHoySantiago()}%`;
  const { data } = useQuery<TrabajadorRow>(
    `select t.id, t.contrato_empresa_id, t.nombre, t.rut, t.cama_id, t.anonimizado_at,
            h.numero as habitacion_numero,
            c.numero as cama_numero,
            (select count(*)
               from consumo co
              where co.trabajador_id = t.id
                and co.tipo_consumo in ('desayuno', 'almuerzo', 'cena', 'colacion')
                and co.fecha_hora like ?
                and co.id not in (
                  select consumo_corregido_id from consumo where consumo_corregido_id is not null
                )
            ) as comidas_mes
     from trabajador t
     left join cama c on c.id = t.cama_id
     left join habitacion h on h.id = c.habitacion_id
     where t.contrato_empresa_id = ?
     order by t.nombre asc`,
    [prefijoMes, contratoEmpresaId]
  );
  return data ?? [];
}
