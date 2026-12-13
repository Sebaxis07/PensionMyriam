import { useEffect, useState } from "react";
import { Dialogo } from "../../components/Dialogo";
import { AvisoInterfaz, describirErrorUi } from "../../components/MensajeInterfaz";
import { useConexionInterfaz } from "../../components/useConexionInterfaz";
import {
  IconUser,
  IconClose,
  IconChevronLeft,
  IconChevronRight,
  IconDoorExit,
  IconCheckCircle,
  IconCompass,
  IconDollarSign,
  IconWifi,
  IconAlertTriangle,
  IconUnlock,
  IconRefresh,
  IconSearch,
  IconFileText,
  IconClipboardCheck,
  IconUsers,
  IconBed
} from "../../components/Icons";
import { useConfigPension, type ConfigPension } from "./useConfigPension";
import { useConteoStockHabilitado } from "../costos/useConteoStock";
import { GestionCuentasTab } from "../usuarios/GestionCuentasTab";
import { HabitacionesTab } from "../habitaciones/HabitacionesTab";
import { LARGO_MINIMO_PASSWORD } from "../usuarios/useGestionUsuarios";
import {
  solicitarSupresionDatos,
  registrarExportacionFichaTitular,
  estaAnonimizado,
  type TipoTitular
} from "../privacidad/supresionDatos";
import { supabase } from "../../lib/supabase";
import { powersync } from "../../lib/powersync";

export type TabActivoPerfil =
  | "perfil"
  | "cuentas"
  | "habitaciones"
  | "pension"
  | "privacidad"
  | "preferencias"
  | "sistema";

interface PerfilConfigModalProps {
  onCerrar: () => void;
  usuario: { id: string; nombre: string; rol: string };
  onLogout: () => void;
  onReiniciarTour: () => void;
  onAbrirSyncModal?: () => void;
  tabInicial?: TabActivoPerfil;
}

interface TitularResultado {
  id: string;
  nombre: string;
  rut: string | null;
  tipo: "trabajador" | "turista";
  anonimizado_at: string | null;
}

interface SeccionNav {
  id: TabActivoPerfil;
  grupo: "Mi cuenta" | "La pensión" | "Ayuda y conexión";
  titulo: string;
  subtitulo: string;
  soloAdmin?: boolean;
  icono: (cls: string) => JSX.Element;
}

const SECCIONES: SeccionNav[] = [
  {
    id: "perfil",
    grupo: "Mi cuenta",
    titulo: "Mi perfil",
    subtitulo: "Tu usuario y contraseña",
    icono: (cls) => <IconUser className={cls} />
  },
  {
    id: "pension",
    grupo: "La pensión",
    titulo: "Pensión y banco",
    subtitulo: "Contacto, tarifa y transferencias",
    icono: (cls) => <IconDollarSign className={cls} />
  },
  {
    id: "habitaciones",
    grupo: "La pensión",
    titulo: "Habitaciones",
    subtitulo: "Piezas y camas disponibles",
    soloAdmin: true,
    icono: (cls) => <IconBed className={cls} />
  },
  {
    id: "cuentas",
    grupo: "La pensión",
    titulo: "Equipo y cuentas",
    subtitulo: "Las cuentas de las administradoras",
    soloAdmin: true,
    icono: (cls) => <IconUsers className={cls} />
  },
  {
    id: "privacidad",
    grupo: "La pensión",
    titulo: "Privacidad y datos",
    subtitulo: "Consultas y eliminación (Ley 21.719)",
    soloAdmin: true,
    icono: (cls) => <IconClipboardCheck className={cls} />
  },
  {
    id: "preferencias",
    grupo: "Ayuda y conexión",
    titulo: "Guía de uso",
    subtitulo: "Recorrido paso a paso y consejos",
    icono: (cls) => <IconCompass className={cls} />
  },
  {
    id: "sistema",
    grupo: "Ayuda y conexión",
    titulo: "Conexión y turno",
    subtitulo: "Estado de red y cierre de sesión",
    icono: (cls) => <IconWifi className={cls} />
  }
];

function inicialesUsuario(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "U";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[1][0]}`.toUpperCase();
}

export function PerfilConfigModal({
  onCerrar,
  usuario,
  onLogout,
  onReiniciarTour,
  onAbrirSyncModal,
  tabInicial = "perfil"
}: PerfilConfigModalProps) {
  const [tab, setTab] = useState<TabActivoPerfil>(tabInicial);
  // En celular (< md), flujo en 2 pasos tipo Ajustes: primero lista grande
  // y clara; al tocar una opción se abre esa sola pantalla con "← Volver".
  const [vistaMovil, setVistaMovil] = useState<"menu" | "detalle">(
    tabInicial !== "perfil" ? "detalle" : "menu"
  );
  const { config, isLoading: cargandoConfig, actualizarConfig } = useConfigPension();
  const { habilitado: conteoHabilitado, cambiar: cambiarConteoHabilitado } =
    useConteoStockHabilitado();
  const [cambiandoConteo, setCambiandoConteo] = useState(false);

  // Estados locales para edición de pensión
  const [formPension, setFormPension] = useState<ConfigPension>(config);
  const [editandoConfig, setEditandoConfig] = useState(false);
  const [guardandoConfig, setGuardandoConfig] = useState(false);
  const [guardadoExitoso, setGuardadoExitoso] = useState(false);
  const [errorPension, setErrorPension] = useState<string | null>(null);

  // Estados locales para cambio de clave
  const [nuevaPassword, setNuevaPassword] = useState("");
  const [confirmarPassword, setConfirmarPassword] = useState("");
  const [guardandoPassword, setGuardandoPassword] = useState(false);
  const [mensajePassword, setMensajePassword] = useState<{
    tipo: "exito" | "error";
    texto: string;
  } | null>(null);

  // Estado para confirmación de cierre de sesión
  const [confirmarSalida, setConfirmarSalida] = useState(false);

  // Estados locales para Ley 21.719 (Derechos ARCO)
  const [busquedaTitular, setBusquedaTitular] = useState("");
  const [resultadosTitulares, setResultadosTitulares] = useState<TitularResultado[]>([]);
  const [buscandoTitular, setBuscandoTitular] = useState(false);
  const [mensajePrivacidad, setMensajePrivacidad] = useState<{
    tipo: "exito" | "error";
    texto: string;
  } | null>(null);
  const [titularAAnonimizar, setTitularAAnonimizar] = useState<TitularResultado | null>(null);
  const [motivoSupresion, setMotivoSupresion] = useState("");
  const [suprimiendo, setSuprimiendo] = useState(false);

  const esAdmin = usuario.rol === "administradora";
  const estaOnline = useConexionInterfaz();
  const configSerializada = JSON.stringify(config);

  useEffect(() => {
    if (!editandoConfig) setFormPension(JSON.parse(configSerializada));
  }, [configSerializada, editandoConfig]);

  const seccionesVisibles = SECCIONES.filter((s) => !s.soloAdmin || esAdmin);
  const seccionActual = seccionesVisibles.find((s) => s.id === tab) ?? seccionesVisibles[0];
  const grupos = ["Mi cuenta", "La pensión", "Ayuda y conexión"] as const;

  const handleGuardarPension = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!esAdmin || cargandoConfig || guardandoConfig) return;
    setErrorPension(null);
    setGuardandoConfig(true);
    try {
      await actualizarConfig(formPension);
      setGuardadoExitoso(true);
      setTimeout(() => setGuardadoExitoso(false), 3000);
    } catch (err: any) {
      const primerMensaje = err?.errors?.[0]?.message ?? err?.message;
      setErrorPension(describirErrorUi(primerMensaje || "No se pudieron guardar los datos."));
    } finally {
      setGuardandoConfig(false);
    }
  };

  const handleCambiarPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMensajePassword(null);

    if (!estaOnline) {
      setMensajePassword({
        tipo: "error",
        texto:
          "Para cambiar la contraseña necesitas conexión a Internet. Inténtalo cuando regrese la señal."
      });
      return;
    }

    if (nuevaPassword.length < LARGO_MINIMO_PASSWORD) {
      setMensajePassword({
        tipo: "error",
        texto: `La nueva contraseña debe tener al menos ${LARGO_MINIMO_PASSWORD} caracteres.`
      });
      return;
    }

    if (nuevaPassword !== confirmarPassword) {
      setMensajePassword({
        tipo: "error",
        texto: "Las contraseñas no coinciden. Por favor revísalas."
      });
      return;
    }

    setGuardandoPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: nuevaPassword });
      if (error) {
        setMensajePassword({
          tipo: "error",
          texto: error.message || "Error al actualizar la contraseña."
        });
      } else {
        setMensajePassword({
          tipo: "exito",
          texto: "¡Contraseña actualizada! Úsala en tus próximos inicios de sesión."
        });
        setNuevaPassword("");
        setConfirmarPassword("");
      }
    } catch {
      setMensajePassword({
        tipo: "error",
        texto: "Error de red al actualizar la contraseña. Inténtalo de nuevo."
      });
    } finally {
      setGuardandoPassword(false);
    }
  };

  const handleBuscarTitulares = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!busquedaTitular.trim()) return;

    setBuscandoTitular(true);
    setMensajePrivacidad(null);
    try {
      const termino = `%${busquedaTitular.trim()}%`;
      const resTrabajadores = await powersync.getAll<TitularResultado>(
        `select id, nombre, rut, 'trabajador' as tipo, anonimizado_at
         from trabajador
         where nombre like ? or rut like ?
         limit 10`,
        [termino, termino]
      );

      const resTuristas = await powersync.getAll<TitularResultado>(
        `select id, huesped_nombre as nombre, null as rut, 'turista' as tipo, null as anonimizado_at
         from reserva
         where tipo_cliente = 'turista' and huesped_nombre like ?
         limit 10`,
        [termino]
      );

      setResultadosTitulares([...resTrabajadores, ...resTuristas]);
      if (resTrabajadores.length === 0 && resTuristas.length === 0) {
        setMensajePrivacidad({
          tipo: "error",
          texto: `No se encontraron personas registradas con "${busquedaTitular}".`
        });
      }
    } catch {
      setMensajePrivacidad({
        tipo: "error",
        texto: "No se pudo buscar en este celular. Intenta nuevamente."
      });
    } finally {
      setBuscandoTitular(false);
    }
  };

  const handleExportarFichaTitular = async (t: TitularResultado) => {
    try {
      let consumos: any[] = [];
      let reservas: any[] = [];

      if (t.tipo === "trabajador") {
        consumos = await powersync.getAll(
          "select tipo_consumo, fecha_hora, recargo from consumo where trabajador_id = ?",
          [t.id]
        );
      } else {
        reservas = await powersync.getAll(
          "select fecha_inicio, fecha_fin, estado from reserva where id = ?",
          [t.id]
        );
      }

      const ficha = {
        plataforma: "Pensión Señora Myriam (Paposo)",
        normativa: "Ley N° 21.719 sobre Protección de Datos Personales",
        derecho_ejercido: "Acceso y Portabilidad de Datos (Art. 14)",
        fecha_exportacion: new Date().toISOString(),
        solicitado_por: usuario.nombre,
        titular: {
          id: t.id,
          tipo: t.tipo,
          nombre: t.nombre,
          rut: t.rut,
          anonimizado_at: t.anonimizado_at
        },
        registros_asociados: {
          total_consumos: consumos.length,
          consumos,
          total_reservas: reservas.length,
          reservas
        }
      };

      const blob = new Blob([JSON.stringify(ficha, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ficha_datos_${t.nombre.replace(/[^a-zA-Z0-9]/g, "_")}.json`;
      a.click();
      URL.revokeObjectURL(url);

      const registrada = await registrarExportacionFichaTitular({
        tipo_titular: t.tipo as TipoTitular,
        titular_id: t.id
      });

      setMensajePrivacidad({
        tipo: "exito",
        texto: registrada
          ? `Ficha de datos entregada para ${t.nombre}. Quedó registrada en la bitácora.`
          : `Ficha de datos entregada para ${t.nombre}. Sin señal no se pudo anotar en la bitácora: vuelve a generarla con conexión.`
      });
    } catch {
      setMensajePrivacidad({
        tipo: "error",
        texto: "No se pudo generar la ficha. Intenta nuevamente."
      });
    }
  };

  const handleConfirmarAnonimizacion = async () => {
    if (!titularAAnonimizar) return;
    const t = titularAAnonimizar;

    setSuprimiendo(true);
    setMensajePrivacidad(null);
    try {
      const resultado = await solicitarSupresionDatos({
        tipoTitular: t.tipo as TipoTitular,
        titularId: t.id,
        motivo: motivoSupresion
      });

      if (!resultado.ok) throw new Error("No se confirmó la eliminación. Intenta nuevamente.");
      setTitularAAnonimizar(null);
      setMotivoSupresion("");
      setMensajePrivacidad({
        tipo: "exito",
        texto: resultado.ya_estaba_anonimizado
          ? "Los datos ya estaban eliminados en el servidor. La solicitud quedó registrada igualmente."
          : "Se eliminaron los datos personales y se guardó la constancia. Las raciones, fechas y montos quedan intactos."
      });

      setResultadosTitulares([]);
    } catch (err: any) {
      setMensajePrivacidad({
        tipo: "error",
        texto: describirErrorUi(err?.message || "No se pudo completar la eliminación de datos.")
      });
    } finally {
      setSuprimiendo(false);
    }
  };

  const bloqueado = suprimiendo || guardandoConfig || guardandoPassword;

  return (
    <Dialogo
      titulo="Mi perfil y configuración"
      onCerrar={() => {
        if (!bloqueado) onCerrar();
      }}
      className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/60 p-0 md:p-4 backdrop-blur-xs"
    >
      <div className="flex h-[100dvh] md:h-auto md:max-h-[92vh] w-full md:max-w-4xl flex-col overflow-hidden rounded-none md:rounded-3xl border-0 md:border border-brand-border bg-brand-card shadow-2xl">
        {/* Encabezado: en celular muestra "← Volver" cuando estás dentro de una sección */}
        <div className="flex items-center justify-between gap-3 border-b border-brand-border/70 bg-brand-sand-light/80 px-4 sm:px-5 py-3.5 sm:py-4 shrink-0">
          {vistaMovil === "detalle" ? (
            <div className="flex items-center gap-2.5 min-w-0 md:hidden">
              <button
                type="button"
                disabled={bloqueado}
                onClick={() => setVistaMovil("menu")}
                className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-2xl border border-brand-border bg-white px-3.5 py-2 text-base font-bold text-brand-ink shadow-2xs active:scale-95"
              >
                <IconChevronLeft className="h-5 w-5 text-brand-terracotta-deep" />
                <span>Volver</span>
              </button>
              <h2 className="font-display text-lg font-black text-brand-ink leading-tight truncate">
                {seccionActual.titulo}
              </h2>
            </div>
          ) : (
            <div className="flex items-center gap-3 min-w-0 md:hidden">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl font-display text-sm font-black text-white shadow-xs ${
                  esAdmin ? "bg-brand-terracotta-deep" : "bg-emerald-700"
                }`}
              >
                {inicialesUsuario(usuario.nombre)}
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-xl font-black text-brand-ink leading-tight truncate">
                  Ajustes
                </h2>
                <p className="text-xs font-semibold text-brand-ink/75 truncate">
                  {usuario.nombre}
                </p>
              </div>
            </div>
          )}

          {/* Encabezado escritorio (siempre visible en md+) */}
          <div className="hidden md:flex items-center gap-3 min-w-0">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl font-display text-sm font-black text-white shadow-xs ${
                esAdmin ? "bg-brand-terracotta-deep" : "bg-emerald-700"
              }`}
            >
              {inicialesUsuario(usuario.nombre)}
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-black text-brand-ink leading-tight truncate">
                Mi Perfil y Configuración
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-sm font-semibold text-brand-ink/75">
                <span className="truncate">{usuario.nombre}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide ${
                    esAdmin
                      ? "bg-brand-terracotta/15 text-brand-terracotta-deep"
                      : "bg-emerald-100 text-emerald-800"
                  }`}
                >
                  Administradora
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={bloqueado}
            onClick={onCerrar}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-brand-border/70 bg-white text-brand-ink/80 hover:bg-brand-sand hover:text-brand-ink transition active:scale-95"
            aria-label="Cerrar perfil"
            title="Cerrar ventana"
          >
            <IconClose className="h-5 w-5" />
          </button>
        </div>

        {/* Cuerpo principal: en móvil alterna entre Menú grande y Detalle; en escritorio muestra 2 columnas */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* MENÚ MÓVIL A PANTALLA COMPLETA (solo < md cuando vistaMovil === "menu") */}
          {vistaMovil === "menu" && (
            <div
              aria-label="Secciones del perfil"
              className="flex-1 overflow-y-auto p-4 space-y-5 bg-brand-sand-light/40 md:hidden"
            >
              {/* Resumen de cuenta y conexión */}
              <div className="rounded-2xl border border-brand-border/80 bg-white p-4 shadow-2xs flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display text-base font-black text-brand-ink truncate">
                    {usuario.nombre}
                  </p>
                  <p className="text-sm font-semibold text-brand-ink/75">
                    Administradora
                  </p>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                    estaOnline ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      estaOnline ? "bg-emerald-600" : "bg-amber-600"
                    }`}
                  />
                  {estaOnline ? "Con red" : "Sin señal"}
                </span>
              </div>

              {/* Lista grande y clara agrupada */}
              {grupos.map((grupo) => {
                const items = seccionesVisibles.filter((s) => s.grupo === grupo);
                if (items.length === 0) return null;
                return (
                  <div key={grupo} className="space-y-2">
                    <p className="px-1 text-xs font-black uppercase tracking-widest text-brand-muted">
                      {grupo}
                    </p>
                    <div className="overflow-hidden rounded-2xl border border-brand-border/80 bg-white divide-y divide-brand-border/50 shadow-2xs">
                      {items.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          aria-pressed={tab === s.id}
                          onClick={() => {
                            setTab(s.id);
                            setVistaMovil("detalle");
                          }}
                          className="flex min-h-[64px] w-full items-center justify-between gap-3 px-4 py-3.5 text-left active:bg-brand-sand/60 transition"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-terracotta/10 text-brand-terracotta-deep">
                              {s.icono("h-5 w-5")}
                            </span>
                            <div className="min-w-0">
                              <span className="block text-base font-bold text-brand-ink leading-snug">
                                {s.titulo}
                              </span>
                              <span className="block text-sm text-brand-ink/70 leading-snug">
                                {s.subtitulo}
                              </span>
                            </div>
                          </div>
                          <IconChevronRight className="h-5 w-5 shrink-0 text-brand-muted" />
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}

              {/* Botón grande de cerrar sesión directo desde el menú móvil */}
              <div className="pt-1 pb-4">
                {confirmarSalida ? (
                  <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 space-y-3">
                    <p className="text-base font-bold text-rose-950">
                      ¿Seguro que quieres cerrar sesión?
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setConfirmarSalida(false)}
                        className="min-h-12 rounded-xl border border-rose-200 bg-white px-4 py-2.5 text-base font-bold text-brand-ink"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onCerrar();
                          onLogout();
                        }}
                        className="min-h-12 rounded-xl bg-rose-700 px-4 py-2.5 text-base font-bold text-white"
                      >
                        Sí, salir
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmarSalida(true)}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-rose-300 bg-white px-4 py-3 text-base font-bold text-rose-700 shadow-2xs active:bg-rose-50"
                  >
                    <IconDoorExit className="h-5 w-5" />
                    <span>Cerrar sesión</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Menú lateral agrupado (solo desktop >= md) */}
          <aside
            aria-label="Menú de configuración"
            className="hidden md:flex md:w-64 md:flex-col border-r border-brand-border/60 bg-brand-sand-light/45 p-4 overflow-y-auto shrink-0 space-y-5"
          >
            {grupos.map((grupo) => {
              const items = seccionesVisibles.filter((s) => s.grupo === grupo);
              if (items.length === 0) return null;
              return (
                <div key={grupo} className="space-y-1.5">
                  <p className="px-3 text-[11px] font-black uppercase tracking-widest text-brand-muted">
                    {grupo}
                  </p>
                  <div className="space-y-1">
                    {items.map((s) => {
                      const activa = tab === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          aria-pressed={activa}
                          onClick={() => setTab(s.id)}
                          className={`flex w-full items-start gap-2.5 rounded-2xl px-3 py-2.5 text-left transition ${
                            activa
                              ? "bg-brand-terracotta-deep text-white shadow-sm"
                              : "text-brand-ink hover:bg-brand-sand/70"
                          }`}
                        >
                          <span className="mt-0.5 shrink-0">
                            {s.icono(
                              `h-4 w-4 ${activa ? "text-white" : "text-brand-terracotta"}`
                            )}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-sm font-bold leading-snug">
                              {s.titulo}
                            </span>
                            <span
                              className={`block text-[11px] leading-tight mt-0.5 ${
                                activa ? "text-white/85" : "text-brand-ink/65"
                              }`}
                            >
                              {s.subtitulo}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </aside>

          {/* Contenido de la sección activa (oculto en móvil mientras está en el menú principal) */}
          <div
            className={`flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-brand-card ${
              vistaMovil === "menu" ? "hidden md:block" : "block"
            }`}
          >
            {/* Cabecera de la sección activa */}
            <div className="border-b border-brand-border/50 pb-3">
              <h3 className="font-display text-xl font-black text-brand-ink">
                {seccionActual.titulo}
              </h3>
              <p className="mt-0.5 text-sm text-brand-ink/75">{seccionActual.subtitulo}</p>
            </div>

            {/* ========================================================= */}
            {/* SECCIÓN 1: MI PERFIL                                       */}
            {/* ========================================================= */}
            {tab === "perfil" && (
              <div className="space-y-5">
                {/* Tarjeta de identidad */}
                <div className="rounded-2xl border border-brand-border/80 bg-brand-sand-light/50 p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-brand-muted">
                        Sesión activa en este celular
                      </p>
                      <p className="mt-1 font-display text-lg font-black text-brand-ink">
                        {usuario.nombre}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                        estaOnline
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          estaOnline ? "bg-emerald-600" : "bg-amber-600"
                        }`}
                      />
                      {estaOnline ? "Con conexión" : "Sin señal (guardado local)"}
                    </span>
                  </div>
                  <p className="border-t border-brand-border/50 pt-3 text-sm text-brand-ink/80 leading-relaxed">
                    Todas las reservas, comidas, aseos y registros que anotes quedarán guardados a
                    nombre de tu cuenta.
                  </p>
                </div>

                {/* Cambiar contraseña */}
                <div className="rounded-2xl border border-brand-border/80 bg-white p-4 sm:p-5 space-y-4 shadow-2xs">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-terracotta/10 text-brand-terracotta-deep">
                      <IconUnlock className="h-5 w-5" />
                    </span>
                    <div>
                      <h4 className="font-display text-base font-bold text-brand-ink">
                        Cambiar mi contraseña
                      </h4>
                      <p className="text-xs text-brand-ink/75">
                        Requiere conexión a Internet para actualizar tu clave de ingreso.
                      </p>
                    </div>
                  </div>

                  {mensajePassword && (
                    <div
                      className={`rounded-xl p-3.5 text-sm flex items-start gap-2.5 ${
                        mensajePassword.tipo === "exito"
                          ? "bg-emerald-50 text-emerald-900 border border-emerald-200"
                          : "bg-rose-50 text-rose-900 border border-rose-200"
                      }`}
                    >
                      {mensajePassword.tipo === "exito" ? (
                        <IconCheckCircle className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
                      ) : (
                        <IconAlertTriangle className="h-5 w-5 shrink-0 text-rose-600 mt-0.5" />
                      )}
                      <span className="font-medium leading-relaxed">{mensajePassword.texto}</span>
                    </div>
                  )}

                  <form onSubmit={handleCambiarPassword} className="space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label
                          htmlFor="perfil-clave-nueva"
                          className="mb-1.5 block text-sm font-bold text-brand-ink"
                        >
                          Nueva contraseña
                        </label>
                        <input
                          id="perfil-clave-nueva"
                          type="password"
                          placeholder={`Mínimo ${LARGO_MINIMO_PASSWORD} caracteres`}
                          value={nuevaPassword}
                          onChange={(e) => setNuevaPassword(e.target.value)}
                          className="min-h-11 w-full rounded-xl border border-brand-border bg-brand-sand-light/30 px-3.5 py-2.5 text-base text-brand-ink focus:border-brand-terracotta focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="perfil-clave-confirmar"
                          className="mb-1.5 block text-sm font-bold text-brand-ink"
                        >
                          Repetir nueva contraseña
                        </label>
                        <input
                          id="perfil-clave-confirmar"
                          type="password"
                          placeholder="Escríbela otra vez"
                          value={confirmarPassword}
                          onChange={(e) => setConfirmarPassword(e.target.value)}
                          className="min-h-11 w-full rounded-xl border border-brand-border bg-brand-sand-light/30 px-3.5 py-2.5 text-base text-brand-ink focus:border-brand-terracotta focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end pt-1">
                      <button
                        type="submit"
                        disabled={guardandoPassword || !nuevaPassword}
                        className="min-h-11 w-full sm:w-auto rounded-xl bg-brand-terracotta-deep px-5 py-2.5 text-sm font-bold text-white shadow-xs transition active:scale-95 disabled:opacity-50"
                      >
                        {guardandoPassword ? "Guardando…" : "Actualizar contraseña"}
                      </button>
                    </div>
                  </form>
                </div>

                {/* Acceso directo a cerrar sesión */}
                <div className="rounded-2xl border border-rose-200/90 bg-rose-50/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-rose-950">Cerrar sesión</p>
                    <p className="text-xs text-rose-900/80">
                      Úsalo si vas a entregar este celular a otra persona.
                    </p>
                  </div>
                  {confirmarSalida ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onCerrar();
                          onLogout();
                        }}
                        className="min-h-11 rounded-xl bg-rose-700 px-4 py-2 text-sm font-bold text-white shadow-xs active:scale-95"
                      >
                        Sí, salir ahora
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmarSalida(false)}
                        className="min-h-11 rounded-xl border border-rose-200 bg-white px-4 py-2 text-sm font-bold text-brand-ink"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmarSalida(true)}
                      className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-rose-300 bg-white px-4 py-2 text-sm font-bold text-rose-700 hover:bg-rose-100 transition active:scale-95"
                    >
                      <IconDoorExit className="h-4 w-4" />
                      <span>Cerrar sesión</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* ========================================================= */}
            {/* SECCIÓN: EQUIPO Y CUENTAS (SOLO ADMINISTRADORA)           */}
            {/* ========================================================= */}
            {tab === "cuentas" && esAdmin && <GestionCuentasTab usuarioActual={usuario} />}

            {/* ========================================================= */}
            {/* SECCIÓN: HABITACIONES (SOLO ADMINISTRADORA)               */}
            {/* ========================================================= */}
            {tab === "habitaciones" && esAdmin && <HabitacionesTab />}

            {/* ========================================================= */}
            {/* SECCIÓN: PENSIÓN Y BANCO                                  */}
            {/* ========================================================= */}
            {tab === "pension" && (
              <form
                onSubmit={handleGuardarPension}
                noValidate
                aria-busy={guardandoConfig || cargandoConfig}
                className="space-y-4"
              >
                <p className="text-sm text-brand-ink/80">
                  Estos datos aparecen automáticamente en los próximos comprobantes PDF y mensajes
                  de WhatsApp.
                </p>
                {!esAdmin && (
                  <AvisoInterfaz>
                    Solo lectura. Estos datos solo se cambian desde Gestión.
                  </AvisoInterfaz>
                )}
                {cargandoConfig && <p role="status">Cargando la configuración del teléfono…</p>}
                {guardadoExitoso && (
                  <AvisoInterfaz tono="exito">
                    Datos guardados en este celular. Se sincronizarán automáticamente cuando haya
                    conexión.
                  </AvisoInterfaz>
                )}
                {errorPension && <AvisoInterfaz tono="error">{errorPension}</AvisoInterfaz>}

                <fieldset
                  disabled={!esAdmin || cargandoConfig || guardandoConfig}
                  className="min-w-0 space-y-4"
                >
                  {[
                    {
                      titulo: "Contacto y tarifa base",
                      campos: [
                        ["nombrePension", "Nombre de la pensión", "text"],
                        ["whatsappContacto", "Teléfono de contacto", "tel"],
                        ["correoContacto", "Correo de contacto", "email"],
                        ["tarifaBaseNoche", "Tarifa por noche ($ CLP)", "number"]
                      ]
                    },
                    {
                      titulo: "Datos para transferencias",
                      campos: [
                        ["bancoNombre", "Banco", "text"],
                        ["tipoCuenta", "Tipo de cuenta", "text"],
                        ["titularNombre", "Nombre del titular", "text"],
                        ["rutTitular", "RUT del titular", "text"]
                      ]
                    }
                  ].map((grupo) => (
                    <section
                      key={grupo.titulo}
                      className="space-y-3.5 rounded-2xl border border-brand-border/80 bg-white p-4 sm:p-5 shadow-2xs"
                    >
                      <h4 className="font-display text-base font-bold text-brand-ink">
                        {grupo.titulo}
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {grupo.campos.map(([clave, etiqueta, tipo]) => (
                          <div
                            key={clave}
                            className={clave === "correoContacto" ? "sm:col-span-2" : undefined}
                          >
                            <label
                              htmlFor={"config-" + clave}
                              className="mb-1.5 block text-sm font-bold text-brand-ink"
                            >
                              {etiqueta}
                            </label>
                            <input
                              id={"config-" + clave}
                              type={tipo}
                              required
                              min={tipo === "number" ? 1 : undefined}
                              max={tipo === "number" ? 1000000 : undefined}
                              step={tipo === "number" ? 1 : undefined}
                              value={formPension[clave as keyof ConfigPension]}
                              onChange={(e) => {
                                setEditandoConfig(true);
                                setGuardadoExitoso(false);
                                setFormPension({
                                  ...formPension,
                                  [clave]:
                                    tipo === "number" ? Number(e.target.value) : e.target.value
                                });
                              }}
                              className="min-h-11 w-full rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-base text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20 disabled:bg-brand-sand/20"
                              aria-describedby={
                                clave === "correoContacto" ? "config-correo-ayuda" : undefined
                              }
                            />
                            {clave === "correoContacto" && (
                              <p id="config-correo-ayuda" className="mt-1.5 text-xs text-brand-ink/75">
                                Este correo aparece en los comprobantes para recibir consultas o
                                solicitudes de datos.
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  ))}
                </fieldset>

                <AvisoInterfaz>
                  Plazo configurado para proteger las nóminas tras cerrar facturación:{" "}
                  {config.diasGraciaAnonimizacion} días.
                </AvisoInterfaz>

                {esAdmin && (
                  <button
                    type="submit"
                    disabled={cargandoConfig || guardandoConfig}
                    className="min-h-12 w-full rounded-xl bg-brand-terracotta-deep px-5 py-3 text-base font-bold text-white shadow-sm transition active:scale-[0.99] disabled:opacity-50"
                  >
                    {guardandoConfig ? "Guardando…" : "Guardar datos de la pensión"}
                  </button>
                )}

                {esAdmin && (
                  <section className="space-y-3 rounded-2xl border border-brand-border/80 bg-white p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <h4 className="font-display text-base font-bold text-brand-ink">
                          Conteo semanal de despensa
                        </h4>
                        <p className="text-xs leading-relaxed text-brand-ink/75">
                          Actívalo si quieres llevar el conteo semanal de insumos principales para
                          medir el costo real. Al apagarlo se oculta sin borrar lo ya anotado.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={conteoHabilitado}
                        aria-label="Activar conteo semanal de despensa"
                        disabled={cambiandoConteo}
                        onClick={async () => {
                          setCambiandoConteo(true);
                          try {
                            await cambiarConteoHabilitado(!conteoHabilitado);
                          } finally {
                            setCambiandoConteo(false);
                          }
                        }}
                        className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border transition-colors ${
                          conteoHabilitado
                            ? "border-brand-terracotta-deep bg-brand-terracotta-deep"
                            : "border-brand-border bg-brand-sand-deep"
                        } disabled:opacity-50`}
                      >
                        <span
                          className={`inline-block h-6 w-6 transform rounded-full bg-white shadow-sm transition-transform ${
                            conteoHabilitado ? "translate-x-7" : "translate-x-1"
                          }`}
                        />
                      </button>
                    </div>
                    <p className="text-xs font-bold text-brand-ink/80">
                      Estado actual: {conteoHabilitado ? "Encendido" : "Apagado"}
                    </p>
                  </section>
                )}
              </form>
            )}

            {/* ========================================================= */}
            {/* SECCIÓN: PRIVACIDAD Y DATOS (LEY 21.719)                  */}
            {/* ========================================================= */}
            {tab === "privacidad" && esAdmin && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <IconClipboardCheck className="h-5 w-5 text-emerald-700" />
                      <h4 className="font-display text-base font-bold text-emerald-950">
                        Solicitudes sobre datos personales
                      </h4>
                    </div>
                    <span className="rounded-full bg-emerald-200/80 px-2.5 py-0.5 text-xs font-black uppercase tracking-wider text-emerald-900">
                      Plazo: 30 días
                    </span>
                  </div>
                  <p className="text-sm text-emerald-900/90 leading-relaxed">
                    Si un trabajador o turista solicita ver o eliminar sus datos, búscalo aquí para
                    entregarle una copia o anonimizar su registro.
                  </p>
                </div>

                {mensajePrivacidad && (
                  <div
                    role={mensajePrivacidad.tipo === "error" ? "alert" : "status"}
                    className={`rounded-xl p-3.5 text-sm flex items-start gap-2.5 ${
                      mensajePrivacidad.tipo === "exito"
                        ? "bg-emerald-50 text-emerald-900 border border-emerald-200"
                        : "bg-rose-50 text-rose-900 border border-rose-200"
                    }`}
                  >
                    {mensajePrivacidad.tipo === "exito" ? (
                      <IconCheckCircle className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
                    ) : (
                      <IconAlertTriangle className="h-5 w-5 shrink-0 text-rose-600 mt-0.5" />
                    )}
                    <span className="font-medium leading-relaxed">{mensajePrivacidad.texto}</span>
                  </div>
                )}

                {!estaOnline && (
                  <AvisoInterfaz>
                    Sin conexión. Puedes buscar personas guardadas en este celular, pero necesitas
                    Internet para confirmar la eliminación de datos.
                  </AvisoInterfaz>
                )}

                <div className="rounded-2xl border border-brand-border/80 bg-white p-4 sm:p-5 space-y-3.5 shadow-2xs">
                  <form onSubmit={handleBuscarTitulares} className="flex flex-col gap-2 sm:flex-row">
                    <label htmlFor="privacidad-busqueda" className="sr-only">
                      Nombre o RUT de la persona
                    </label>
                    <input
                      type="text"
                      id="privacidad-busqueda"
                      placeholder="Escribe nombre o RUT de la persona…"
                      value={busquedaTitular}
                      onChange={(e) => setBusquedaTitular(e.target.value)}
                      className="min-h-11 flex-1 rounded-xl border border-brand-border bg-brand-sand-light/30 px-3.5 py-2.5 text-base text-brand-ink focus:border-brand-terracotta focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={buscandoTitular || !busquedaTitular.trim()}
                      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-terracotta-deep px-5 py-2.5 text-sm font-bold text-white shadow-xs transition active:scale-95 disabled:opacity-50"
                    >
                      <IconSearch className="h-4 w-4" />
                      <span>{buscandoTitular ? "Buscando…" : "Buscar"}</span>
                    </button>
                  </form>

                  {resultadosTitulares.length > 0 && (
                    <div className="space-y-2.5 pt-2 border-t border-brand-border/50">
                      <span className="text-xs font-bold uppercase tracking-wider text-brand-muted block">
                        Resultados encontrados ({resultadosTitulares.length})
                      </span>

                      <div className="space-y-2">
                        {resultadosTitulares.map((titular) => {
                          const yaAnonimizado =
                            estaAnonimizado(titular.tipo as TipoTitular, titular.nombre) ||
                            titular.nombre.includes("ANONIMIZADO") ||
                            !!titular.anonimizado_at;

                          return (
                            <div
                              key={titular.id}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-brand-border/70 bg-brand-sand-light/40 p-3.5"
                            >
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-extrabold text-brand-ink">
                                    {titular.nombre}
                                  </span>
                                  {yaAnonimizado && (
                                    <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[10px] font-bold text-stone-700">
                                      Anonimizado
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-brand-ink/75 mt-0.5">
                                  {titular.rut ? `RUT: ${titular.rut}` : "Sin RUT"} ·{" "}
                                  {titular.tipo === "trabajador"
                                    ? "Nómina Contratista"
                                    : "Huésped Turista"}
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleExportarFichaTitular(titular)}
                                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3 py-1.5 text-xs font-bold text-brand-ink hover:bg-brand-sand transition"
                                >
                                  <IconFileText className="h-4 w-4 text-brand-terracotta" />
                                  <span>Descargar ficha</span>
                                </button>

                                {!yaAnonimizado && (
                                  <button
                                    type="button"
                                    disabled={!estaOnline || suprimiendo}
                                    onClick={() => {
                                      setMotivoSupresion("");
                                      setMensajePrivacidad(null);
                                      setTitularAAnonimizar(titular);
                                    }}
                                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 transition disabled:opacity-50"
                                  >
                                    <span>Eliminar datos</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {titularAAnonimizar && (
                  <Dialogo
                    titulo="Confirmar eliminación de datos personales"
                    onCerrar={() => {
                      if (!suprimiendo) {
                        setTitularAAnonimizar(null);
                        setMotivoSupresion("");
                      }
                    }}
                    className="ui-operativa fixed inset-0 z-[70] flex items-center justify-center bg-brand-ink/70 p-3"
                  >
                    <div
                      className="w-full max-w-lg space-y-4 rounded-3xl border border-rose-300 bg-brand-card p-5 shadow-2xl"
                      aria-busy={suprimiendo}
                    >
                      <h3 className="font-display text-xl font-bold text-rose-900">
                        Eliminar datos personales
                      </h3>
                      <p className="text-base">
                        Persona seleccionada: <strong>{titularAAnonimizar.nombre}</strong>
                      </p>
                      <p className="text-sm">
                        Se reemplazará su nombre y se quitarán sus datos de identificación. Esta
                        acción no se puede deshacer.
                      </p>
                      <p className="text-sm font-bold">
                        Las raciones, las fechas y los montos del libro de cuentas quedan intactos.
                      </p>
                      <div>
                        <label htmlFor="supresion-motivo" className="mb-2 block text-sm font-bold">
                          ¿Por qué se eliminan estos datos?
                        </label>
                        <textarea
                          id="supresion-motivo"
                          autoFocus
                          rows={3}
                          minLength={5}
                          maxLength={500}
                          disabled={suprimiendo}
                          value={motivoSupresion}
                          onChange={(e) => setMotivoSupresion(e.target.value)}
                          aria-describedby="supresion-ayuda"
                          className="w-full rounded-xl border border-brand-border bg-white p-3"
                        />
                        <p id="supresion-ayuda" className="mt-1.5 text-xs text-brand-ink/75">
                          Escribe entre 5 y 500 caracteres, sin información médica ni sensible.
                        </p>
                      </div>
                      {!estaOnline && (
                        <AvisoInterfaz>
                          Necesitas conexión para confirmar esta operación.
                        </AvisoInterfaz>
                      )}
                      {mensajePrivacidad?.tipo === "error" && (
                        <AvisoInterfaz tono="error">{mensajePrivacidad.texto}</AvisoInterfaz>
                      )}
                      {suprimiendo && <p role="status">Esperando confirmación del servidor…</p>}
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <button
                          type="button"
                          disabled={suprimiendo}
                          onClick={() => {
                            setTitularAAnonimizar(null);
                            setMotivoSupresion("");
                          }}
                          className="min-h-11 rounded-xl border border-brand-border bg-white px-4 py-2.5 text-sm font-bold"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmarAnonimizacion}
                          disabled={
                            suprimiendo || !estaOnline || motivoSupresion.trim().length < 5
                          }
                          className="min-h-11 rounded-xl bg-rose-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                        >
                          {suprimiendo ? "Eliminando…" : "Confirmar eliminación"}
                        </button>
                      </div>
                    </div>
                  </Dialogo>
                )}

                <AvisoInterfaz>
                  La eliminación automática anonimiza nóminas de empresas al cerrar el mes y
                  nombres de turistas al finalizar o cancelar su estadía (plazo actual:{" "}
                  {config.diasGraciaAnonimizacion} días), conservando fechas y montos intactos.
                </AvisoInterfaz>
              </div>
            )}

            {/* ========================================================= */}
            {/* SECCIÓN: GUÍA DE USO                                      */}
            {/* ========================================================= */}
            {tab === "preferencias" && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-brand-border/80 bg-brand-sand-light/50 p-4 sm:p-5 space-y-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-terracotta/15 text-brand-terracotta-deep">
                      <IconCompass className="h-5 w-5" />
                    </span>
                    <h4 className="font-display text-base font-bold text-brand-ink">
                      Recorrido guiado paso a paso
                    </h4>
                  </div>
                  <p className="text-sm text-brand-ink/80 leading-relaxed">
                    Si quieres repasar cómo funciona cada pantalla o enseñar a alguien nuevo,
                    puedes volver a ver la guía interactiva cuando quieras.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onCerrar();
                      onReiniciarTour();
                    }}
                    className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-terracotta-deep px-4 py-3 text-sm font-bold text-white shadow-sm transition active:scale-[0.99]"
                  >
                    <IconCompass className="h-4 w-4" />
                    <span>Ver recorrido guiado ahora</span>
                  </button>
                </div>

                <div className="rounded-2xl border border-brand-border/80 bg-white p-4 sm:p-5 space-y-3">
                  <h4 className="font-display text-base font-bold text-brand-ink">
                    Consejos para trabajar sin señal en Paposo
                  </h4>
                  <ul className="space-y-2.5 text-sm text-brand-ink/85 leading-relaxed list-disc pl-5">
                    <li>
                      <strong>Sigue trabajando aunque se corte la señal:</strong> puedes anotar
                      ingresos, aseos, comidas y reservas sin esperar Internet.
                    </li>
                    <li>
                      <strong>Se envía solo al volver la red:</strong> apenas el celular recupere
                      Wi-Fi o señal móvil, todo sube automáticamente.
                    </li>
                    <li>
                      <strong>No borres los datos del navegador:</strong> así se mantiene segura la
                      copia guardada en este celular.
                    </li>
                    <li>
                      <strong>Usa un solo celular durante el corte:</strong> si las dos personas
                      anotan al mismo tiempo sin señal, puede haber choques al volver la red.
                    </li>
                  </ul>
                </div>
              </div>
            )}

            {/* ========================================================= */}
            {/* SECCIÓN: CONEXIÓN Y TURNO                                 */}
            {/* ========================================================= */}
            {tab === "sistema" && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-brand-border/80 bg-white p-4 sm:p-5 space-y-4 shadow-2xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="rounded-xl bg-brand-sand-light/50 p-3.5">
                      <p className="text-xs font-bold uppercase tracking-wider text-brand-muted">
                        Estado de Internet
                      </p>
                      <div className="mt-1.5 flex items-center gap-2">
                        <span
                          className={`h-3 w-3 rounded-full ${
                            estaOnline ? "bg-emerald-500" : "bg-amber-500 animate-pulse"
                          }`}
                        />
                        <span className="text-sm font-extrabold text-brand-ink">
                          {estaOnline ? "Conectado a Internet" : "Sin señal (guardado en celular)"}
                        </span>
                      </div>
                    </div>

                    <div className="rounded-xl bg-brand-sand-light/50 p-3.5">
                      <p className="text-xs font-bold uppercase tracking-wider text-brand-muted">
                        Modo de guardado
                      </p>
                      <p className="mt-1.5 text-sm font-extrabold text-brand-ink">
                        Guardado local + envío automático
                      </p>
                    </div>
                  </div>

                  {onAbrirSyncModal && (
                    <button
                      type="button"
                      onClick={() => {
                        onCerrar();
                        onAbrirSyncModal();
                      }}
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-brand-border bg-brand-sand-light/40 px-4 py-2.5 text-sm font-bold text-brand-ink hover:bg-brand-sand transition"
                    >
                      <IconRefresh className="h-4 w-4 text-brand-terracotta" />
                      <span>Ver estado de envíos y conexión</span>
                    </button>
                  )}
                </div>

                {/* Cierre de sesión / entrega de turno */}
                <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4 sm:p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <IconDoorExit className="h-5 w-5 text-rose-700" />
                    <h4 className="font-display text-base font-bold text-rose-950">
                      Finalizar turno y cerrar sesión
                    </h4>
                  </div>
                  <p className="text-sm text-rose-900/85 leading-relaxed">
                    Cierra tu sesión cuando entregues el celular a otra persona.
                  </p>

                  {confirmarSalida ? (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          onCerrar();
                          onLogout();
                        }}
                        className="min-h-11 flex-1 rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-rose-800 transition active:scale-95"
                      >
                        Sí, cerrar sesión ahora
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmarSalida(false)}
                        className="min-h-11 rounded-xl border border-rose-200 bg-white px-4 py-2.5 text-sm font-bold text-brand-ink hover:bg-rose-50 transition"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmarSalida(true)}
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-rose-300 bg-white px-4 py-2.5 text-sm font-bold text-rose-700 hover:bg-rose-100 transition active:scale-95"
                    >
                      <IconDoorExit className="h-4 w-4" />
                      <span>Cerrar sesión</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Pie limpio */}
        <div className="flex items-center justify-between border-t border-brand-border/70 bg-brand-sand-light/60 px-5 py-3 shrink-0">
          <span className="text-xs sm:text-sm font-semibold text-brand-ink/75">
            Pensión Señora Myriam · Paposo
          </span>
          <button
            type="button"
            disabled={bloqueado}
            onClick={onCerrar}
            className="min-h-10 rounded-xl bg-brand-ink px-5 py-2 text-sm font-bold text-white hover:bg-brand-ink/90 transition active:scale-95 disabled:opacity-50"
          >
            Listo
          </button>
        </div>
      </div>
    </Dialogo>
  );
}
