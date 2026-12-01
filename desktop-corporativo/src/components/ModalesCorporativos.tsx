import { useState } from "react";
import { Loader2, X } from "lucide-react";
import {
  ETIQUETAS_MOTIVO,
  ETIQUETAS_TIPO_CONSUMO,
  MOTIVOS_DESCUADRE,
  type CondicionTributaria,
  type ContratoEmpresa,
  type MotivoDescuadre
} from "../lib/tipos";
import type { DescuadreDetalle } from "../domain/calculoCorporativo";
import { hoySantiago } from "../domain/fechasSemana";

const INPUT_CLASS =
  "mt-1 w-full rounded-lg border border-slate-700 bg-[#161F31] px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20";

function ModalBase({
  titulo,
  subtitulo,
  onCerrar,
  children
}: {
  titulo: string;
  subtitulo?: string;
  onCerrar: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-[#111827] shadow-2xl shadow-black/60">
        <div className="flex items-start justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">{titulo}</h3>
            {subtitulo && <p className="mt-0.5 text-xs text-slate-400">{subtitulo}</p>}
          </div>
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-lg p-1 text-slate-500 transition hover:bg-slate-800 hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------
// 1. Nueva Empresa
// ------------------------------------------------------------------
export function ModalNuevaEmpresa({
  onCerrar,
  onGuardar
}: {
  onCerrar: () => void;
  onGuardar: (datos: { razonSocial: string; rut?: string; contacto?: string }) => Promise<void>;
}) {
  const [razonSocial, setRazonSocial] = useState("");
  const [rut, setRut] = useState("");
  const [contacto, setContacto] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setGuardando(true);
    try {
      await onGuardar({ razonSocial, rut, contacto });
      onCerrar();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <ModalBase
      titulo="Nueva Empresa Contratista"
      subtitulo="Registra una empresa minera o contratista en el servidor."
      onCerrar={onCerrar}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-300">Razón Social *</label>
          <input
            type="text"
            required
            value={razonSocial}
            onChange={(e) => setRazonSocial(e.target.value)}
            placeholder="Ej. Ingeniería y Montajes Atacama SpA"
            className={INPUT_CLASS}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-300">RUT (opcional)</label>
            <input
              type="text"
              value={rut}
              onChange={(e) => setRut(e.target.value)}
              placeholder="76.123.456-7"
              className={`${INPUT_CLASS} num-tabular font-mono`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300">Contacto / Teléfono</label>
            <input
              type="text"
              value={contacto}
              onChange={(e) => setContacto(e.target.value)}
              placeholder="Juan Pérez · +56 9..."
              className={INPUT_CLASS}
            />
          </div>
        </div>
        {error && <p className="text-xs font-medium text-rose-400">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 transition hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
          >
            {guardando && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Crear Empresa
          </button>
        </div>
      </form>
    </ModalBase>
  );
}

// ------------------------------------------------------------------
// 2. Nuevo Contrato
// ------------------------------------------------------------------
export function ModalNuevoContrato({
  empresaNombre,
  onCerrar,
  onGuardar
}: {
  empresaNombre: string;
  onCerrar: () => void;
  onGuardar: (datos: {
    vigenciaDesde: string;
    vigenciaHasta: string | null;
    headcount: number;
    tarifaConvenida: number;
    incluyeDesayuno: boolean;
    incluyeAlmuerzo: boolean;
    incluyeCena: boolean;
    condicionTributaria: CondicionTributaria;
  }) => Promise<void>;
}) {
  const [vigenciaDesde, setVigenciaDesde] = useState(hoySantiago());
  const [vigenciaHasta, setVigenciaHasta] = useState("");
  const [headcount, setHeadcount] = useState(15);
  const [tarifaConvenida, setTarifaConvenida] = useState(35000);
  const [incluyeDesayuno, setIncluyeDesayuno] = useState(true);
  const [incluyeAlmuerzo, setIncluyeAlmuerzo] = useState(true);
  const [incluyeCena, setIncluyeCena] = useState(true);
  const [condicionTributaria, setCondicionTributaria] = useState<string>("neto");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setGuardando(true);
    try {
      await onGuardar({
        vigenciaDesde,
        vigenciaHasta: vigenciaHasta || null,
        headcount: Number(headcount),
        tarifaConvenida: Number(tarifaConvenida),
        incluyeDesayuno,
        incluyeAlmuerzo,
        incluyeCena,
        condicionTributaria:
          condicionTributaria === "neto" || condicionTributaria === "con_iva"
            ? condicionTributaria
            : null
      });
      onCerrar();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <ModalBase
      titulo={`Nuevo Contrato · ${empresaNombre}`}
      subtitulo="Define vigencia, dotación pactada (empleados) y tarifa diaria por persona."
      onCerrar={onCerrar}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-300">Vigencia desde *</label>
            <input
              type="date"
              required
              value={vigenciaDesde}
              onChange={(e) => setVigenciaDesde(e.target.value)}
              className={`${INPUT_CLASS} num-tabular`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300">
              Vigencia hasta (vacío = indefinido)
            </label>
            <input
              type="date"
              value={vigenciaHasta}
              onChange={(e) => setVigenciaHasta(e.target.value)}
              className={`${INPUT_CLASS} num-tabular`}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-300">
              Dotación contratada (empleados) *
            </label>
            <input
              type="number"
              min={1}
              required
              value={headcount}
              onChange={(e) => setHeadcount(Number(e.target.value))}
              className={`${INPUT_CLASS} num-tabular font-semibold`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300">
              Tarifa diaria por persona (CLP) *
            </label>
            <input
              type="number"
              min={0}
              step={500}
              required
              value={tarifaConvenida}
              onChange={(e) => setTarifaConvenida(Number(e.target.value))}
              className={`${INPUT_CLASS} num-tabular font-semibold`}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300">
            Condición tributaria de la tarifa
          </label>
          <select
            value={condicionTributaria}
            onChange={(e) => setCondicionTributaria(e.target.value)}
            className={INPUT_CLASS}
          >
            <option value="neto">Neto (+ 19% IVA aparte)</option>
            <option value="con_iva">Con IVA incluido</option>
            <option value="">No especificada (IVA referencial)</option>
          </select>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0D121F] p-3.5">
          <div className="mb-2 text-xs font-medium text-slate-300">
            Servicios incluidos en la tarifa (Alojamiento siempre incluido)
          </div>
          <div className="flex gap-5 text-xs text-slate-300">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={incluyeDesayuno}
                onChange={(e) => setIncluyeDesayuno(e.target.checked)}
                className="accent-blue-500"
              />
              Desayuno
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={incluyeAlmuerzo}
                onChange={(e) => setIncluyeAlmuerzo(e.target.checked)}
                className="accent-blue-500"
              />
              Almuerzo
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={incluyeCena}
                onChange={(e) => setIncluyeCena(e.target.checked)}
                className="accent-blue-500"
              />
              Cena
            </label>
          </div>
        </div>

        {error && <p className="text-xs font-medium text-rose-400">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {guardando && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Guardar Contrato
          </button>
        </div>
      </form>
    </ModalBase>
  );
}

// ------------------------------------------------------------------
// 3. Ajustar Dotación / Tarifa (versionado + auditoría)
// ------------------------------------------------------------------
export function ModalAjustarDotacion({
  contratoActual,
  onCerrar,
  onGuardar
}: {
  contratoActual: ContratoEmpresa;
  onCerrar: () => void;
  onGuardar: (datos: {
    nuevaCantidad: number;
    nuevaTarifa: number;
    fechaEfectiva: string;
    motivo: string;
    incluyeDesayuno: boolean;
    incluyeAlmuerzo: boolean;
    incluyeCena: boolean;
    condicionTributaria: CondicionTributaria;
  }) => Promise<void>;
}) {
  const [nuevaCantidad, setNuevaCantidad] = useState(contratoActual.headcount);
  const [nuevaTarifa, setNuevaTarifa] = useState(Number(contratoActual.tarifa_convenida ?? 0));
  const [fechaEfectiva, setFechaEfectiva] = useState(hoySantiago());
  const [motivo, setMotivo] = useState("");
  const [incluyeDesayuno, setIncluyeDesayuno] = useState(contratoActual.incluye_desayuno !== false);
  const [incluyeAlmuerzo, setIncluyeAlmuerzo] = useState(contratoActual.incluye_almuerzo !== false);
  const [incluyeCena, setIncluyeCena] = useState(contratoActual.incluye_cena !== false);
  const [condicionTributaria, setCondicionTributaria] = useState<string>(
    contratoActual.condicion_tributaria ?? ""
  );
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setGuardando(true);
    try {
      await onGuardar({
        nuevaCantidad: Number(nuevaCantidad),
        nuevaTarifa: Number(nuevaTarifa),
        fechaEfectiva,
        motivo,
        incluyeDesayuno,
        incluyeAlmuerzo,
        incluyeCena,
        condicionTributaria:
          condicionTributaria === "neto" || condicionTributaria === "con_iva"
            ? condicionTributaria
            : null
      });
      onCerrar();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <ModalBase
      titulo="Ajustar Dotación / Condiciones"
      subtitulo={`Contrato actual: ${contratoActual.headcount} emp. desde ${contratoActual.vigencia_desde}. Se versiona con registro de auditoría.`}
      onCerrar={onCerrar}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-300">Nueva dotación *</label>
            <input
              type="number"
              min={1}
              required
              value={nuevaCantidad}
              onChange={(e) => setNuevaCantidad(Number(e.target.value))}
              className={`${INPUT_CLASS} num-tabular font-semibold`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300">Tarifa diaria (CLP)</label>
            <input
              type="number"
              min={0}
              step={500}
              required
              value={nuevaTarifa}
              onChange={(e) => setNuevaTarifa(Number(e.target.value))}
              className={`${INPUT_CLASS} num-tabular font-semibold`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300">Fecha efectiva *</label>
            <input
              type="date"
              required
              value={fechaEfectiva}
              onChange={(e) => setFechaEfectiva(e.target.value)}
              className={`${INPUT_CLASS} num-tabular`}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300">
            Motivo del ajuste (auditoría) *
          </label>
          <input
            type="text"
            required
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Ej. Aumento de turno por mantención de planta"
            className={INPUT_CLASS}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-300">Condición tributaria</label>
            <select
              value={condicionTributaria}
              onChange={(e) => setCondicionTributaria(e.target.value)}
              className={INPUT_CLASS}
            >
              <option value="neto">Neto (+ 19% IVA)</option>
              <option value="con_iva">Con IVA incluido</option>
              <option value="">No especificada</option>
            </select>
          </div>
          <div className="flex flex-col justify-end pb-1">
            <div className="flex gap-3 text-xs text-slate-300">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={incluyeDesayuno}
                  onChange={(e) => setIncluyeDesayuno(e.target.checked)}
                  className="accent-blue-500"
                />
                Desay.
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={incluyeAlmuerzo}
                  onChange={(e) => setIncluyeAlmuerzo(e.target.checked)}
                  className="accent-blue-500"
                />
                Almuer.
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={incluyeCena}
                  onChange={(e) => setIncluyeCena(e.target.checked)}
                  className="accent-blue-500"
                />
                Cena
              </label>
            </div>
          </div>
        </div>

        {error && <p className="text-xs font-medium text-rose-400">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {guardando && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Aplicar Ajuste Versionado
          </button>
        </div>
      </form>
    </ModalBase>
  );
}

// ------------------------------------------------------------------
// 4. Nuevo Trabajador en Nómina
// ------------------------------------------------------------------
export function ModalNuevoTrabajador({
  contratos,
  onCerrar,
  onGuardar
}: {
  contratos: ContratoEmpresa[];
  onCerrar: () => void;
  onGuardar: (datos: { contratoEmpresaId: string; nombre: string; rut?: string }) => Promise<void>;
}) {
  const [contratoId, setContratoId] = useState(contratos[0]?.id ?? "");
  const [nombre, setNombre] = useState("");
  const [rut, setRut] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setGuardando(true);
    try {
      await onGuardar({ contratoEmpresaId: contratoId, nombre, rut });
      onCerrar();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <ModalBase
      titulo="Agregar Trabajador a la Nómina"
      subtitulo="El trabajador quedará asociado al contrato seleccionado."
      onCerrar={onCerrar}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-300">Contrato destino *</label>
          <select
            value={contratoId}
            onChange={(e) => setContratoId(e.target.value)}
            required
            className={INPUT_CLASS}
          >
            {contratos.map((c) => (
              <option key={c.id} value={c.id}>
                Desde {c.vigencia_desde} ({c.headcount} emp.)
                {c.vigencia_hasta ? ` hasta ${c.vigencia_hasta}` : " · Vigente"}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-300">Nombre completo *</label>
            <input
              type="text"
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej. Carlos Muñoz Rojas"
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300">RUT (opcional)</label>
            <input
              type="text"
              value={rut}
              onChange={(e) => setRut(e.target.value)}
              placeholder="18.234.567-8"
              className={`${INPUT_CLASS} num-tabular font-mono`}
            />
          </div>
        </div>
        {error && <p className="text-xs font-medium text-rose-400">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {guardando && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Agregar a Nómina
          </button>
        </div>
      </form>
    </ModalBase>
  );
}

// ------------------------------------------------------------------
// 5. Justificar Descuadre
// ------------------------------------------------------------------
export function ModalJustificarDescuadre({
  descuadre,
  onCerrar,
  onGuardar
}: {
  descuadre: DescuadreDetalle;
  onCerrar: () => void;
  onGuardar: (datos: {
    conciliacionDiariaId: string;
    motivo: MotivoDescuadre;
    supervisorNombre: string;
  }) => Promise<void>;
}) {
  const [motivo, setMotivo] = useState<MotivoDescuadre>("almuerzo_mina");
  const [supervisorNombre, setSupervisorNombre] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setGuardando(true);
    try {
      await onGuardar({
        conciliacionDiariaId: descuadre.conciliacionId,
        motivo,
        supervisorNombre
      });
      onCerrar();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <ModalBase
      titulo="Justificar Descuadre de Conciliación"
      subtitulo={`${descuadre.fecha} · ${ETIQUETAS_TIPO_CONSUMO[descuadre.tipo]} (Pactado: ${descuadre.esperado}, Servido: ${descuadre.servido})`}
      onCerrar={onCerrar}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-200">
          La facturación es por <strong>contrato completo</strong>. Esta justificación documenta la
          diferencia para la nómina de la empresa sin alterar el monto facturado.
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300">Motivo tipificado *</label>
          <select
            value={motivo}
            onChange={(e) => setMotivo(e.target.value as MotivoDescuadre)}
            className={INPUT_CLASS}
          >
            {MOTIVOS_DESCUADRE.map((m) => (
              <option key={m} value={m}>
                {ETIQUETAS_MOTIVO[m]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300">
            Supervisor que autorizó *
          </label>
          <input
            type="text"
            required
            value={supervisorNombre}
            onChange={(e) => setSupervisorNombre(e.target.value)}
            placeholder="Nombre del supervisor de faena"
            className={INPUT_CLASS}
          />
          <p className="mt-1.5 text-[11px] text-slate-500">
            Ley 21.719: este nombre se anonimiza automáticamente 7 días después del cierre mensual.
          </p>
        </div>

        {error && <p className="text-xs font-medium text-rose-400">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {guardando && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Registrar Justificación
          </button>
        </div>
      </form>
    </ModalBase>
  );
}
