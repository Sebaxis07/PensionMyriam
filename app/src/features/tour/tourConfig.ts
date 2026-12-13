import type { DriveStep } from "driver.js";
import type { TabType } from "../../components/Header";

export type GuiaTareaId = "comidas" | "cobro_empresa" | "piezas" | "sin_internet" | "admin";

export interface PasoGuia extends DriveStep {
  /**
   * Si es true y el elemento DOM no está montado en la vista actual
   * (por ejemplo, la usuaria aún no abrió una empresa específica),
   * el paso se muestra como un globo centrado en vez de omitirse.
   */
  fallbackCentrado?: boolean;
}

export interface GuiaInteractivaMeta {
  id: GuiaTareaId;
  emoji: string;
  titulo: string;
  descripcion: string;
  etiquetaPasos: string;
  pasos: PasoGuia[];
}

/**
 * Micro-guía 1: Anotar comidas del día (3 pasos).
 */
export const pasosGuiaComidas: PasoGuia[] = [
  {
    element: "#tour-nav-consumos, #tour-nav-consumos-mobile",
    popover: {
      title: "1. Entra a Comidas",
      description:
        "Cada turno (desayuno, almuerzo, cena o colación) entra aquí para anotar quién comió hoy.",
      side: "right",
      align: "start"
    }
  },
  {
    element: "#tour-consumos-pasos",
    fallbackCentrado: true,
    popover: {
      title: "2. Elige empresa, plato del día y quién comió",
      description:
        "Selecciona la empresa, el turno (desayuno, almuerzo, cena o colación), el plato o receta de hoy y marca con un toque a cada persona que comió.",
      side: "bottom",
      align: "center"
    }
  },
  {
    fallbackCentrado: true,
    popover: {
      title: "3. Si faltó alguien, anota el motivo",
      description:
        "Si asistieron menos personas que las contratadas, en Empresas → Cuadratura anotas el motivo como respaldo. El cobro sigue siendo por el contrato completo.",
      align: "center"
    }
  }
];

/**
 * Micro-guía 2: Cobrar el mes a una empresa (3 pasos).
 */
export const pasosGuiaCobroEmpresa: PasoGuia[] = [
  {
    element: "#tour-nav-empresas, #tour-nav-empresas-mobile",
    popover: {
      title: "1. Entra a Empresas",
      description:
        "Aquí están todas las empresas contratistas con sus contratos y personas alojadas. Toca el nombre de la empresa que vas a cobrar.",
      side: "right",
      align: "start"
    }
  },
  {
    element: "#tour-empresa-tab-cierre",
    fallbackCentrado: true,
    popover: {
      title: "2. Toca «Cobro del mes»",
      description:
        "Dentro de la empresa, entra a la pestaña «Cobro del mes» para revisar los días y el total del contrato completo.",
      side: "bottom",
      align: "center"
    }
  },
  {
    fallbackCentrado: true,
    popover: {
      title: "3. Baja el PDF o el Excel",
      description:
        "Desde ahí descargas el PDF listo para enviar por WhatsApp a la empresa, o el Excel de 2 hojas para tu contadora.",
      align: "center"
    }
  }
];

/**
 * Micro-guía 3: Asignar o limpiar una pieza (3 pasos).
 */
export const pasosGuiaPiezas: PasoGuia[] = [
  {
    element: "#tour-nav-habitaciones, #tour-nav-habitaciones-mobile",
    popover: {
      title: "1. Mira tus piezas por color",
      description:
        "Verde = Libre, Amarillo = Ocupada, Rojo = Falta hacer aseo y Gris = En mantención. Así ves todo de un vistazo.",
      side: "right",
      align: "start"
    }
  },
  {
    element: "#tour-grid-piezas",
    fallbackCentrado: true,
    popover: {
      title: "2. Toca una pieza para ocuparla o ver quién está",
      description:
        "Al tocar cualquier pieza puedes ver quién aloja ahí, registrar la llegada de un turista o trabajador, o marcar su salida.",
      side: "top",
      align: "center"
    }
  },
  {
    element: "#tour-nav-aseo, #tour-nav-aseo-mobile",
    popover: {
      title: "3. Marca el aseo listo",
      description:
        "Cuando alguien sale, la pieza pasa a rojo automáticamente. Toca Aseo (o la misma pieza) y marca la limpieza lista para que vuelva a verde.",
      side: "right",
      align: "start"
    }
  }
];

/**
 * Micro-guía 4: Qué hacer si se corta Internet en Paposo (2 pasos).
 */
export const pasosGuiaSinInternet: PasoGuia[] = [
  {
    element: "#tour-sync-status, #tour-sync-status-desktop",
    popover: {
      title: "1. Mira el círculo de señal arriba",
      description:
        "Este círculo te muestra si hay Internet. Si se corta la señal en Paposo, sigue anotando piezas, aseo y comidas normal: todo se guarda en este celular y se sube solo al volver la señal.",
      side: "bottom",
      align: "end"
    }
  },
  {
    fallbackCentrado: true,
    popover: {
      title: "2. Reservas nuevas: mejor en un solo celular",
      description:
        "Mientras no haya Internet, anoten las reservas nuevas solo en un celular para evitar darle la misma pieza a dos personas distintas.",
      align: "center"
    }
  }
];

/**
 * Configuración de pasos para el Panel de Ganancias y Control (corregido para defensa).
 */
export const pasosTourAdmin: PasoGuia[] = [
  {
    element: "#tour-chart-tacometro",
    popover: {
      title: "Velocímetro de Ganancia del Mes",
      description:
        "Te muestra cuánta ganancia real te está quedando este mes. Si la aguja está en verde, el negocio va bien; si entra a rojo, te avisa a tiempo que las compras subieron demasiado.",
      side: "right",
      align: "center"
    }
  },
  {
    element: "#tour-kpi-conciliacion",
    popover: {
      title: "Días cuadrados con empresas",
      description:
        "Muestra qué parte de los días del mes ya están revisados y cuadrados con las empresas contratistas, listos para cobrar sin sorpresas.",
      side: "bottom",
      align: "center"
    }
  },
  {
    element: "#tour-kpi-atraso",
    popover: {
      title: "Días pendientes por cerrar",
      description:
        "Aviso temprano para revisar los días que faltan y enviar el cobro a las empresas antes de fin de mes.",
      side: "bottom",
      align: "center"
    }
  },
  {
    element: "#tour-kpi-ocupacion",
    popover: {
      title: "Camas ocupadas este mes",
      description:
        "Compara cuántas camas se ocuparon en el mes frente al total de camas disponibles en la pensión.",
      side: "bottom",
      align: "center"
    }
  },
  {
    element: "#tour-chart-raciones",
    popover: {
      title: "Comidas servidas vs. contrato",
      description:
        "Regla de cobro: se cobra el contrato completo por todas las personas pactadas, aunque algún día coman menos. Si falta alguien, solo anotas el motivo como respaldo sin descontar del cobro.",
      side: "top",
      align: "center"
    }
  },
  {
    element: "#tour-card-tarifa-minima",
    popover: {
      title: "Tarifa mínima sugerida",
      description:
        "Calcula cuánto te cuesta cada persona al día (pieza, comidas y el costo promedio de tus compras) para que nunca cobres por debajo de tus costos al cerrar un contrato.",
      side: "top",
      align: "center"
    }
  }
];

/**
 * Recorrido general actualizado (sin jerga ni contradicciones de roles) para compatibilidad.
 */
export const pasosTourGeneral: PasoGuia[] = [
  {
    element: "#tour-logo-identidad, #tour-logo-identidad-desktop, #tour-header-title",
    popover: {
      title: "¡Bienvenida a Pensión Señora Myriam!",
      description:
        "Este sistema te ayuda a llevar las piezas, el aseo diario, las comidas y los cobros de forma simple y segura en Paposo.",
      side: "bottom",
      align: "start"
    }
  },
  {
    element: "#tour-sync-status, #tour-sync-status-desktop",
    popover: {
      title: "Trabaja tranquila, incluso sin Internet",
      description:
        "Este círculo te avisa si hay señal. Si se corta el Internet en Paposo, puedes seguir anotando todo normal: se guarda en este celular y se sube solo al volver la señal.",
      side: "bottom",
      align: "end"
    }
  },
  {
    element: "#tour-nav-habitaciones, #tour-nav-habitaciones-mobile",
    popover: {
      title: "Tus Habitaciones en tiempo real",
      description:
        "Aquí ves todas tus piezas por color: Verde (Libre), Amarillo (Ocupada), Rojo (Falta hacer aseo) y Gris (Mantención). Toca una pieza para ver quién está o marcar su salida.",
      side: "right",
      align: "start"
    }
  },
  {
    element: "#tour-nav-rack, #tour-nav-rack-mobile",
    popover: {
      title: "Calendario del Mes",
      description:
        "Vista mensual con todas las piezas y días para ver con anticipación qué fechas están libres para turistas o empresas.",
      side: "right",
      align: "start"
    }
  },
  {
    element: "#tour-nav-aseo, #tour-nav-aseo-mobile",
    popover: {
      title: "Aseo Diario Obligatorio",
      description:
        "Cada mañana te muestra qué piezas ocupadas necesitan aseo hoy y cuáles salieron. Con un toque marcas la limpieza lista.",
      side: "right",
      align: "start"
    }
  },
  {
    element: "#tour-nav-consumos, #tour-nav-consumos-mobile",
    popover: {
      title: "Comedor y Raciones de Trabajadores",
      description:
        "Anota con un toque desayunos, almuerzos, cenas y colaciones para llevar el registro exacto de cada turno.",
      side: "right",
      align: "start"
    }
  },
  {
    element: "#tour-nav-empresas, #tour-nav-empresas-mobile",
    popover: {
      title: "Empresas y Cobro sin Descuadres",
      description:
        "Lleva los contratos y las personas de cada empresa contratista. Al final del día cuadras lo servido con lo contratado para cobrar siempre el contrato completo sin discusiones.",
      side: "right",
      align: "start"
    }
  },
  {
    element: "#tour-nav-costos, #tour-nav-costos-mobile",
    popover: {
      title: "Compras de Mercadería y Costos",
      description:
        "Anota tus compras de mercadería (carnes, abarrotes, verduras, gas). El sistema calcula solo el costo promedio de tus compras por plato y por persona.",
      side: "right",
      align: "start"
    }
  },
  {
    element: "#tour-nav-reservar, #tour-nav-reservar-mobile",
    popover: {
      title: "Nueva Reserva Rápida",
      description:
        "Cuando un turista llame o escriba por WhatsApp, anota su reserva al instante. No se pide abono ni RUT para extranjeros.",
      side: "right",
      align: "start"
    }
  },
  {
    element: "#tour-switch-modo, #tour-switch-modo-mobile",
    popover: {
      title: "Operación diaria y Ganancias / Control",
      description:
        "Aquí cambias cuando quieras entre el trabajo del día a día (piezas, aseo, comidas) y la vista de Ganancias y Control del mes.",
      side: "bottom",
      align: "center"
    }
  },
  {
    element: "#tour-btn-ayuda, #tour-btn-ayuda-mobile",
    popover: {
      title: "¡Listo! La ayuda siempre está aquí",
      description:
        "Cuando tengas una duda, toca este botón de ayuda (?) para abrir las guías cortas paso a paso según la pantalla donde estés.",
      side: "bottom",
      align: "end"
    }
  }
];

export const GUIAS_POR_TAREA: Record<GuiaTareaId, GuiaInteractivaMeta> = {
  comidas: {
    id: "comidas",
    emoji: "🍽️",
    titulo: "Anotar comidas del día",
    descripcion: "Elegir empresa, tocar quién comió y anotar motivo si faltó alguien.",
    etiquetaPasos: "3 pasos",
    pasos: pasosGuiaComidas
  },
  cobro_empresa: {
    id: "cobro_empresa",
    emoji: "💰",
    titulo: "Cobrar el mes a una empresa",
    descripcion: "Entrar a Empresas, abrir Cobro del mes y bajar el PDF o Excel.",
    etiquetaPasos: "3 pasos",
    pasos: pasosGuiaCobroEmpresa
  },
  piezas: {
    id: "piezas",
    emoji: "🛏️",
    titulo: "Asignar o limpiar una pieza",
    descripcion: "Entender los colores, ocupar una pieza y marcar el aseo listo.",
    etiquetaPasos: "3 pasos",
    pasos: pasosGuiaPiezas
  },
  sin_internet: {
    id: "sin_internet",
    emoji: "⚠️",
    titulo: "¿Qué hago si se corta internet?",
    descripcion: "Cómo seguir trabajando sin señal y evitar choques de reservas.",
    etiquetaPasos: "2 pasos",
    pasos: pasosGuiaSinInternet
  },
  admin: {
    id: "admin",
    emoji: "📊",
    titulo: "Leer ganancias y semáforo del mes",
    descripcion: "Velocímetro de ganancia, cobros del mes y tarifa mínima sugerida.",
    etiquetaPasos: "6 pasos",
    pasos: pasosTourAdmin
  }
};

export const LISTA_GUIAS_TAREAS: GuiaInteractivaMeta[] = [
  GUIAS_POR_TAREA.comidas,
  GUIAS_POR_TAREA.cobro_empresa,
  GUIAS_POR_TAREA.piezas,
  GUIAS_POR_TAREA.sin_internet
];

/**
 * Devuelve la guía más útil según la pantalla y modo en que se encuentra la usuaria (? inteligente).
 */
export function obtenerGuiaContextual(
  tab: TabType,
  modo: "operativo" | "admin"
): GuiaInteractivaMeta {
  if (tab === "inicio" && modo === "admin") {
    return GUIAS_POR_TAREA.admin;
  }
  if (tab === "consumo") {
    return GUIAS_POR_TAREA.comidas;
  }
  if (tab === "empresas") {
    return GUIAS_POR_TAREA.cobro_empresa;
  }
  if (tab === "revision") {
    return GUIAS_POR_TAREA.sin_internet;
  }
  if (tab === "costos" || tab === "conteo") {
    return GUIAS_POR_TAREA.admin;
  }
  return GUIAS_POR_TAREA.piezas;
}
