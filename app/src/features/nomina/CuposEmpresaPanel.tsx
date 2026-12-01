import {useEffect,useState} from "react";
import {useQuery} from "@powersync/react";
import {Dialogo} from "../../components/Dialogo";
import {AvisoInterfaz,describirErrorUi} from "../../components/MensajeInterfaz";
import {camasLibresParaContrato,type CamaLibreRow} from "./asignarTrabajador";
import {identificarCupoEmpresa,reservarCuposEmpresa,type ContratoCupos,type CupoEmpresa} from "./cuposEmpresa";
import type {TrabajadorRow} from "./useNomina";

export function CuposEmpresaPanel({contrato,usuarioId,nomina}:{contrato:ContratoCupos|undefined;usuarioId:string;nomina:TrabajadorRow[]}){
  const {data:reservas=[]}=useQuery<CupoEmpresa>(`select r.id,r.cupo_numero,r.cama_id,r.trabajador_id,h.numero as habitacion_numero,c.numero as cama_numero
    from reserva r join cama c on c.id=r.cama_id join habitacion h on h.id=c.habitacion_id
    where r.contrato_empresa_id=? and r.estado='confirmada' order by r.cupo_numero,r.created_at`,[contrato?.id??""]);
  const [reservando,setReservando]=useState(false);
  const [identificando,setIdentificando]=useState<CupoEmpresa|null>(null);
  const [mensaje,setMensaje]=useState<string|null>(null);
  const [abierto,setAbierto]=useState(false);

  if(!contrato) return null;

  const cuposProvisionales = reservas.filter(r => r.cupo_numero != null);
  const sinNombre = cuposProvisionales.filter(r => !r.trabajador_id);
  const faltan = Math.max(0, contrato.headcount - reservas.length);

  return (
    <section aria-label="Reservar camas sin nombres" className="rounded-2xl border border-brand-border/80 bg-brand-card p-3.5 sm:p-4 shadow-sm space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm sm:text-base font-bold text-brand-ink">
            ¿Todavía no tienes los nombres?
          </h3>
          <p className="text-xs text-brand-muted">
            {reservas.length} de {contrato.headcount} camas reservadas
            {sinNombre.length > 0 ? ` · ${sinNombre.length} esperando nombre` : ""}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {faltan > 0 && (
            <button
              type="button"
              onClick={() => setReservando(true)}
              className="min-h-10 rounded-xl bg-brand-terracotta-deep px-3.5 py-2 text-xs sm:text-sm font-bold text-white shadow-sm active:scale-95 transition"
            >
              Reservar camas ({faltan})
            </button>
          )}
          {cuposProvisionales.length > 0 && (
            <button
              type="button"
              onClick={() => setAbierto((v) => !v)}
              className="min-h-10 rounded-xl border border-brand-border bg-brand-sand/50 px-3 py-2 text-xs font-bold text-brand-ink hover:bg-brand-sand transition"
            >
              {abierto ? "Ocultar cupos ▲" : `Ver cupos (${cuposProvisionales.length}) ▼`}
            </button>
          )}
        </div>
      </div>

      {mensaje && <AvisoInterfaz tono="exito">{mensaje}</AvisoInterfaz>}

      {(abierto || sinNombre.length > 0) && cuposProvisionales.length > 0 && (
        <div className="space-y-2 border-t border-brand-border/50 pt-3">
          {cuposProvisionales.map((r) => (
            <article key={r.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-brand-border/70 bg-white p-3">
              <div>
                <p className="text-sm font-bold text-brand-ink">
                  Cupo {r.cupo_numero} · {r.trabajador_id ? (nomina.find((t) => t.id === r.trabajador_id)?.nombre ?? "Persona identificada") : "Sin nombre todavía"}
                </p>
                <p className="text-xs text-brand-muted">
                  Pieza #{r.habitacion_numero} · Cama {r.cama_numero}
                </p>
              </div>
              {!r.trabajador_id ? (
                <button
                  type="button"
                  onClick={() => setIdentificando(r)}
                  className="min-h-10 shrink-0 rounded-xl border border-brand-border bg-brand-sand px-3.5 py-1.5 text-xs font-bold text-brand-terracotta-deep"
                >
                  Poner nombre
                </button>
              ) : (
                <span className="text-xs font-bold text-emerald-800">✓ Con nombre</span>
              )}
            </article>
          ))}
        </div>
      )}

      {reservando && (
        <ReservarCuposDialogo
          contrato={contrato}
          usuarioId={usuarioId}
          faltan={faltan}
          onCerrar={() => setReservando(false)}
          onGuardado={(cantidad) => {
            setReservando(false);
            setMensaje(`${cantidad} camas reservadas en este teléfono.`);
          }}
        />
      )}
      {identificando && (
        <IdentificarCupoDialogo
          cupo={identificando}
          personas={nomina.filter((t) => !t.cama_id)}
          onCerrar={() => setIdentificando(null)}
          onGuardado={() => {
            setIdentificando(null);
            setMensaje("Persona asignada a la cama reservada.");
          }}
        />
      )}
    </section>
  );
}

function ReservarCuposDialogo({contrato,usuarioId,faltan,onCerrar,onGuardado}:{contrato:ContratoCupos;usuarioId:string;faltan:number;onCerrar:()=>void;onGuardado:(n:number)=>void}){
  const [camas,setCamas]=useState<CamaLibreRow[]>([]),[seleccion,setSeleccion]=useState<string[]>([]),[cargando,setCargando]=useState(true),[guardando,setGuardando]=useState(false),[error,setError]=useState<string|null>(null);
  useEffect(()=>{let vigente=true;camasLibresParaContrato(contrato.vigencia_desde,contrato.vigencia_hasta).then(datos=>{if(vigente)setCamas(datos);}).catch(()=>{if(vigente)setError("No se pudieron consultar las camas de este teléfono.");}).finally(()=>{if(vigente)setCargando(false);});return()=>{vigente=false;};},[contrato.id,contrato.vigencia_desde,contrato.vigencia_hasta]);
  async function guardar(){setError(null);setGuardando(true);try{await reservarCuposEmpresa({contratoId:contrato.id,usuarioId,camas:seleccion});onGuardado(seleccion.length);}catch(e){setError(describirErrorUi(e instanceof Error?e.message:"No se pudieron reservar las camas."));}finally{setGuardando(false);}}
  return <Dialogo titulo="Reservar camas sin nómina" onCerrar={()=>{if(!guardando)onCerrar();}} className="ui-operativa fixed inset-0 z-[70] flex items-center justify-center bg-brand-ink/60 p-3"><div className="w-full max-w-lg space-y-4 rounded-3xl border border-brand-border bg-brand-card p-5">
    <h2 className="font-display text-xl font-bold">Reservar camas sin nómina</h2><p className="text-sm">Faltan {faltan} camas por reservar. Selecciona las que necesitas; se comprobará todo el período del contrato.</p>
    {cargando?<p role="status">Consultando camas disponibles…</p>:<p className="text-sm">{camas.length} camas disponibles · {seleccion.length} seleccionadas</p>}
    {!cargando&&camas.length<faltan&&<AvisoInterfaz>Faltan {faltan-camas.length} camas disponibles para cubrir todo el contrato. Puedes reservar las disponibles y revisar las restantes.</AvisoInterfaz>}
    <fieldset disabled={guardando} className="max-h-72 space-y-2 overflow-y-auto"><legend className="sr-only">Camas disponibles para el contrato</legend>{camas.map(c=><label key={c.cama_id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-brand-border bg-white p-3"><input type="checkbox" checked={seleccion.includes(c.cama_id)} disabled={!seleccion.includes(c.cama_id)&&seleccion.length>=faltan} onChange={e=>setSeleccion(actual=>e.target.checked?[...actual,c.cama_id]:actual.filter(id=>id!==c.cama_id))}/><span>Pieza #{c.numero} · Cama {c.cama_numero??"sin número"}</span></label>)}</fieldset>
    {error&&<AvisoInterfaz tono="error">{error}</AvisoInterfaz>}
    <div className="flex flex-col gap-2 sm:flex-row"><button disabled={guardando} onClick={onCerrar} className="rounded-xl border border-brand-border bg-white px-4 py-3 font-bold">Volver sin reservar</button><button disabled={guardando||!seleccion.length||cargando} onClick={guardar} className="rounded-xl bg-brand-terracotta-deep px-4 py-3 font-bold text-white disabled:opacity-50">{guardando?"Reservando…":`Confirmar ${seleccion.length} camas`}</button></div>
  </div></Dialogo>;
}

function IdentificarCupoDialogo({cupo,personas,onCerrar,onGuardado}:{cupo:CupoEmpresa;personas:TrabajadorRow[];onCerrar:()=>void;onGuardado:()=>void}){
  const [nombre,setNombre]=useState(""),[existente,setExistente]=useState(""),[guardando,setGuardando]=useState(false),[error,setError]=useState<string|null>(null);
  const [nuevoId]=useState(()=>crypto.randomUUID()),[uuid]=useState(()=>crypto.randomUUID());
  async function guardar(e:React.FormEvent){e.preventDefault();setError(null);setGuardando(true);try{const persona=personas.find(t=>t.id===existente);await identificarCupoEmpresa({reservaId:cupo.id,trabajadorId:persona?.id??nuevoId,nombre:persona?.nombre??nombre,uuidIdentificacion:uuid});onGuardado();}catch(e){setError(describirErrorUi(e instanceof Error?e.message:"No se pudo identificar el cupo."));}finally{setGuardando(false);}}
  return <Dialogo titulo={`Identificar cupo ${cupo.cupo_numero}`} onCerrar={()=>{if(!guardando)onCerrar();}} className="ui-operativa fixed inset-0 z-[70] flex items-center justify-center bg-brand-ink/60 p-3"><form onSubmit={guardar} className="w-full max-w-lg space-y-4 rounded-3xl border border-brand-border bg-brand-card p-5"><h2 className="font-display text-xl font-bold">Identificar cupo {cupo.cupo_numero}</h2><p className="text-sm">Pieza #{cupo.habitacion_numero} · Cama {cupo.cama_numero}. Se conserva esta reserva.</p>
    {personas.length>0&&<div><label htmlFor="cupo-persona" className="mb-2 block font-bold">Persona de la nómina</label><select id="cupo-persona" disabled={guardando} value={existente} onChange={e=>setExistente(e.target.value)} className="w-full rounded-xl border border-brand-border bg-white p-3"><option value="">Agregar una persona nueva</option>{personas.map(t=><option key={t.id} value={t.id}>{t.nombre}</option>)}</select></div>}
    {!existente&&<div><label htmlFor="cupo-nombre" className="mb-2 block font-bold">Nombre y apellido reales</label><input id="cupo-nombre" autoFocus required disabled={guardando} value={nombre} onChange={e=>setNombre(e.target.value)} className="w-full rounded-xl border border-brand-border bg-white p-3"/></div>}
    {error&&<AvisoInterfaz tono="error">{error}</AvisoInterfaz>}
    <div className="flex flex-col gap-2 sm:flex-row"><button type="button" disabled={guardando} onClick={onCerrar} className="rounded-xl border border-brand-border bg-white px-4 py-3 font-bold">Volver sin identificar</button><button disabled={guardando||(!existente&&!nombre.trim())} className="rounded-xl bg-brand-terracotta-deep px-4 py-3 font-bold text-white disabled:opacity-50">{guardando?"Vinculando…":"Vincular persona a esta cama"}</button></div>
  </form></Dialogo>;
}
