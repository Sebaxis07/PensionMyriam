import { useMemo, useState } from "react";
import {
  ChevronRight,
  Plus,
  Search,
  ShieldAlert,
  Users,
  UtensilsCrossed
} from "lucide-react";
import type { ResumenTrabajadorRango } from "../domain/calculoCorporativo";
import { cargarTodasFichasRrhh } from "../lib/fichaRrhhLocal";

interface Props {
  trabajadoresResumen: ResumenTrabajadorRango[];
  tieneContratos: boolean;
  onAbrirNuevoTrabajador: () => void;
  onSeleccionarTrabajador: (trabajadorId: string) => void;
}

export function VistaNomina({
  trabajadoresResumen,
  tieneContratos,
  onAbrirNuevoTrabajador,
  onSeleccionarTrabajador
}: Props) {
  const [busqueda, setBusqueda] = useState("");

  const fichasRrhh = useMemo(() => cargarTodasFichasRrhh(), [trabajadoresResumen]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return trabajadoresResumen;
    return trabajadoresResumen.filter((t) => {
      const rrhh = fichasRrhh[t.trabajadorId];
      return (
        t.nombre.toLowerCase().includes(q) ||
        (t.rut ?? "").toLowerCase().includes(q) ||
        (t.camaEtiqueta ?? "").toLowerCase().includes(q) ||
        (rrhh?.cargo ?? "").toLowerCase().includes(q) ||
        (rrhh?.faena ?? "").toLowerCase().includes(q)
      );
    });
  }, [trabajadoresResumen, busqueda, fichasRrhh]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Nómina de Empleados ({trabajadoresResumen.length})
          </h2>
          <p className="text-xs text-slate-400">
            Haz clic en cualquier empleado para abrir su Ficha Completa 360° (perfil, cama,
            estadías, matriz diaria y PDF).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar nombre, RUT, cargo o pieza..."
              className="w-64 rounded-lg border border-slate-800 bg-[#111827] py-1.5 pl-8 pr-3 text-xs text-slate-200 placeholder-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>
          {tieneContratos && (
            <button
              type="button"
              onClick={onAbrirNuevoTrabajador}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-500"
            >
              <Plus className="h-3.5 w-3.5" /> Agregar Trabajador
            </button>
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#111827]">
        {filtrados.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500">
            <Users className="mx-auto mb-2 h-8 w-8 text-slate-700" />
            No hay trabajadores que coincidan con el filtro actual.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#161F31] text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3">Trabajador</th>
                  <th className="px-4 py-3">Cargo / Turno</th>
                  <th className="px-4 py-3">RUT</th>
                  <th className="px-4 py-3">Habitación / Cama</th>
                  <th className="px-4 py-3 text-right">Camas</th>
                  <th className="px-4 py-3 text-right">Comidas</th>
                  <th className="px-4 py-3 text-right">Extras</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Ficha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filtrados.map((t) => {
                  const rrhh = fichasRrhh[t.trabajadorId];
                  const comidas = t.desayuno + t.almuerzo + t.cena;
                  return (
                    <tr
                      key={t.trabajadorId}
                      onClick={() => onSeleccionarTrabajador(t.trabajadorId)}
                      className="cursor-pointer transition hover:bg-slate-800/50"
                    >
                      <td className="px-4 py-3 font-medium text-slate-100">
                        <div className="flex items-center gap-1.5">
                          {t.anonimizado && (
                            <span title="Anonimizado según Ley 21.719">
                              <ShieldAlert className="h-3.5 w-3.5 text-slate-500" />
                            </span>
                          )}
                          <span className={t.anonimizado ? "italic text-slate-500" : ""}>
                            {t.nombre}
                          </span>
                          {!t.anonimizado && rrhh?.restriccionesAlimentarias && (
                            <span
                              title={`Restricción alimentaria: ${rrhh.restriccionesAlimentarias}`}
                              className="inline-flex items-center rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300"
                            >
                              <UtensilsCrossed className="h-3 w-3" />
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-400">
                        {t.anonimizado ? (
                          "—"
                        ) : rrhh?.cargo || rrhh?.turno ? (
                          <div>
                            <div className="text-slate-200">{rrhh.cargo || "Sin cargo"}</div>
                            {rrhh.turno && (
                              <div className="text-[10px] text-slate-500">Turno {rrhh.turno}</div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-600">Sin completar</span>
                        )}
                      </td>
                      <td className="num-tabular px-4 py-3 font-mono text-[11px] text-slate-400">
                        {t.rut ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-slate-400">
                        {t.camaEtiqueta ?? "Sin asignar"}
                      </td>
                      <td className="num-tabular px-4 py-3 text-right text-slate-300">
                        {t.camaNoche}
                      </td>
                      <td className="num-tabular px-4 py-3 text-right text-slate-300">
                        {comidas}
                      </td>
                      <td className="num-tabular px-4 py-3 text-right font-medium text-amber-400">
                        {t.colaciones}
                      </td>
                      <td className="num-tabular px-4 py-3 text-right font-semibold text-slate-100">
                        {t.totalServicios}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="inline-flex items-center gap-0.5 rounded-lg border border-blue-500/25 bg-blue-500/10 px-2 py-1 text-[11px] font-semibold text-blue-300">
                          Ver <ChevronRight className="h-3 w-3" />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
