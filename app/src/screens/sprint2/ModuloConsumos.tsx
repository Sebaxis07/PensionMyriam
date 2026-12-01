import { useState, useMemo } from "react";
import { useQuery } from "@powersync/react";
import { ConsumoScreen } from "./ConsumoScreen";
import { AvisoCoberturaEncargada } from "../sprint4/AvisoCoberturaEncargada";
import { MenuDiaWidget } from "../sprint4/MenuDiaWidget";
import { IconBriefcase, IconSearch, IconUtensils } from "../../components/Icons";

type ContratoActivoRow = {
  id: string;
  empresa_id: string;
  razon_social: string;
  headcount: number;
  vigencia_desde: string;
};

export function ModuloConsumos({
  usuarioId,
  usuarioRol
}: {
  usuarioId: string;
  usuarioRol?: string;
}) {
  const [contratoIdSeleccionado, setContratoIdSeleccionado] = useState<string>("");
  const [busquedaEmpresa, setBusquedaEmpresa] = useState<string>("");
  const [mostrarSelector, setMostrarSelector] = useState<boolean>(false);

  const { data: contratos } = useQuery<ContratoActivoRow>(
    `select c.id, c.empresa_id, e.razon_social, c.headcount, c.vigencia_desde
     from contrato_empresa c
     join empresa e on e.id = c.empresa_id
     order by e.razon_social`
  );

  const contratosFiltrados = useMemo(() => {
    if (!contratos) return [];
    if (!busquedaEmpresa.trim()) return contratos;
    const q = busquedaEmpresa.toLowerCase().trim();
    return contratos.filter((c) => c.razon_social.toLowerCase().includes(q));
  }, [contratos, busquedaEmpresa]);

  const contratoActivo = useMemo(() => {
    if (!contratos?.length) return null;
    return contratos.find((c) => c.id === contratoIdSeleccionado) ?? contratos[0];
  }, [contratos, contratoIdSeleccionado]);

  if (!contratos?.length) {
    return (
      <div className="ui-operativa mx-auto max-w-xl rounded-3xl border border-brand-border/70 bg-brand-card p-8 text-center shadow-card">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-sand/60 text-brand-ink/80">
          <IconUtensils className="h-7 w-7" />
        </div>
        <h3 className="mt-4 font-display text-xl font-bold text-brand-ink">
          Sin empresas activas
        </h3>
        <p className="mt-1 text-sm text-brand-ink/80">
          Primero crea una empresa con contrato y sus trabajadores para poder anotar comidas.
        </p>
      </div>
    );
  }

  return (
    <div className="ui-operativa mx-auto flex w-full max-w-4xl flex-col gap-3">
      {usuarioRol === "encargada" && <AvisoCoberturaEncargada />}
      <MenuDiaWidget usuarioId={usuarioId} />

      {/* Selector compacto de Empresa (1 sola fila limpia) */}
      <div className="rounded-2xl border border-brand-border/80 bg-brand-card px-3.5 py-2.5 shadow-card space-y-2.5">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-terracotta-deep/12 text-brand-terracotta-deep border border-brand-terracotta/20">
              <IconBriefcase className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              {/*
                M-07 (cierre de entrega): antes esto era `truncate`, que
                en un celular de 360 px cortaba el nombre en "Empresa
                Demo..." sin forma de ver el resto. Ahora el nombre baja
                de línea (hasta dos) y además queda completo en el
                atributo title para quien use lector de pantalla o
                apoye el dedo encima.
              */}
              <h2
                title={contratoActivo?.razon_social}
                className="font-display text-base sm:text-lg font-bold text-brand-ink leading-tight line-clamp-2 break-words"
              >
                {contratoActivo?.razon_social}
              </h2>
              <p className="text-xs font-semibold text-brand-muted truncate">
                {contratoActivo?.headcount} personas
                {contratos.length > 1 ? ` · ${contratos.length} empresas` : ""}
              </p>
            </div>
          </div>

          {contratos.length > 1 && (
            <button
              type="button"
              onClick={() => setMostrarSelector(!mostrarSelector)}
              className="shrink-0 inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-brand-border bg-brand-sand/50 px-3 py-1.5 text-xs sm:text-sm font-bold text-brand-ink hover:bg-brand-sand active:scale-95 transition"
            >
              <IconSearch className="h-3.5 w-3.5 text-brand-terracotta-deep" />
              <span>{mostrarSelector ? "Cerrar" : "Cambiar"}</span>
            </button>
          )}
        </div>

        {/* Píldoras rápidas si hay 2 a 4 empresas */}
        {contratos.length > 1 && contratos.length <= 4 && !mostrarSelector && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-brand-border/40">
            {contratos.map((c) => {
              const esActivo = c.id === contratoActivo?.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setContratoIdSeleccionado(c.id)}
                  className={`rounded-xl px-2.5 py-1 text-xs font-bold transition-all ${
                    esActivo
                      ? "bg-brand-terracotta-deep text-white shadow-sm"
                      : "bg-brand-sand/40 text-brand-ink hover:bg-brand-sand border border-brand-border/60"
                  }`}
                >
                  {c.razon_social} ({c.headcount})
                </button>
              );
            })}
          </div>
        )}

        {/* Panel desplegable con buscador de empresas (para más de 4 o al pulsar buscar) */}
        {mostrarSelector && (
          <div className="mt-3 border-t border-brand-border/60 pt-3 animate-in fade-in slide-in-from-top-2 duration-150 space-y-3">
            <div className="relative">
              <IconSearch className="absolute left-3.5 top-3 h-4 w-4 text-brand-ink/80" />
              <input
                type="text"
                autoFocus
                placeholder="Buscar empresa por nombre..."
                value={busquedaEmpresa}
                onChange={(e) => setBusquedaEmpresa(e.target.value)}
                className="w-full rounded-xl border border-brand-border bg-white pl-10 pr-3.5 py-2.5 text-sm text-brand-ink placeholder:text-stone-400 focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
              />
              {busquedaEmpresa && (
                <button
                  onClick={() => setBusquedaEmpresa("")}
                  className="absolute right-3 top-2.5 text-sm font-bold text-brand-ink/80 hover:text-brand-ink"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Lista de empresas encontradas */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
              {contratosFiltrados.map((c) => {
                const esActivo = c.id === contratoActivo?.id;
                return (
                  <button
                    key={c.id}
                    onClick={() => {
                      setContratoIdSeleccionado(c.id);
                      setMostrarSelector(false);
                      setBusquedaEmpresa("");
                    }}
                    className={`flex items-center justify-between rounded-xl border p-3 text-left transition-all ${
                      esActivo
                        ? "border-brand-terracotta bg-brand-sand/50 ring-1 ring-brand-terracotta"
                        : "border-brand-border bg-white hover:bg-brand-sand/30"
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <p className="truncate text-sm font-bold text-brand-ink">
                        {c.razon_social}
                      </p>
                      <p className="text-xs text-brand-ink/80">
                        {c.headcount} trabajadores · desde {c.vigencia_desde}
                      </p>
                    </div>
                    {esActivo && (
                      <span className="shrink-0 rounded-full bg-brand-terracotta-deep px-2 py-0.5 text-xs font-black text-white">
                        Activa
                      </span>
                    )}
                  </button>
                );
              })}

              {!contratosFiltrados.length && (
                <p className="col-span-full py-4 text-center text-sm text-brand-ink/80">
                  No se encontraron empresas con "{busquedaEmpresa}".
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Pantalla de Consumo para el contrato activo */}
      {contratoActivo && (
        <ConsumoScreen
          usuarioId={usuarioId}
          contratoEmpresaId={contratoActivo.id}
          usuarioRol={usuarioRol}
          empresaNombre={contratoActivo.razon_social}
          headcount={contratoActivo.headcount}
        />
      )}
    </div>
  );
}
