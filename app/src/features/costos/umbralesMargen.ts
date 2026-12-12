/**
 * Constantes del semáforo de margen y supuestos del costeo.
 *
 * POR QUÉ ESTE ARCHIVO EXISTE
 *
 * Los umbrales vivían duplicados: la lógica del semáforo usaba 30/15
 * (recomendarMargen.ts) y los arcos del velocímetro estaban dibujados
 * en 20/35 (GraficoTacometroMargen.tsx). Con un margen de 32% la
 * etiqueta decía "Rentabilidad Saludable" mientras la aguja caía sobre
 * el arco amarillo. Una sola constante compartida hace imposible que
 * vuelvan a desalinearse: el dibujo se deriva de estos números.
 *
 * SUPUESTOS NO VALIDADOS CON LA CLIENTA
 *
 * Ninguno de estos valores es una decisión de negocio cerrada. La única
 * cifra que la Administradora confirmó en acta (reunión 2) es la
 * ganancia líquida agregada: $3-4 millones/mes para 30 personas con
 * pensión completa (~50% de margen neto). Nunca un porcentaje de
 * alerta ni un costo diario por persona. CLAUDE.md los marca
 * explícitamente como "ej.". Están acá, juntos y nombrados, para que
 * cambiarlos tras validarlos sea editar una línea y no cazar literales
 * por el código.
 */

/** Desde este margen (%) el semáforo queda verde. */
export const UMBRAL_MARGEN_VERDE = 30;

/** Bajo este margen (%) el semáforo queda rojo. */
export const UMBRAL_MARGEN_AMARILLO = 15;

/** Margen meta para la tarifa mínima sugerida (HU-25). */
export const MARGEN_META_TARIFA = 0.3;

/**
 * Costo diario por trabajador (1 cama + 3 comidas) que se usa SOLO
 * cuando todavía no hay compras registradas en el mes y no hay nada
 * con qué calcularlo. Estimación del equipo, pendiente de validar.
 */
export const COSTO_DIARIO_TRABAJADOR_SUPUESTO = 14000;

/**
 * Bajo este porcentaje de compras del mes con rendimiento declarado, el
 * costo por ración se considera poco confiable: se calcula igual, pero
 * la pantalla debe decir que es parcial en vez de mostrarlo como un
 * dato firme.
 */
export const COBERTURA_RENDIMIENTO_CONFIABLE = 0.5;

// =====================================================================
// FASE 2 — conteo físico de insumos (migración 0030)
// =====================================================================

/**
 * Cobertura mínima del gasto en comida que deben alcanzar los insumos
 * contados para mostrar una varianza. Bajo este valor se dice "conteo
 * parcial" en vez de un número que parece exacto y no lo es.
 *
 * La propuesta de Fase 2 deja explícito que este porcentaje "se define
 * con la clienta". 0,6 es el punto de partida del equipo: con 5 a 8
 * insumos de mayor gasto se suele cubrir entre la mitad y dos tercios
 * del gasto en comida. PENDIENTE DE VALIDAR.
 */
export const UMBRAL_COBERTURA_CONTEO = 0.6;

/**
 * Varianza (en %) que se considera normal y la que ya es alerta.
 * Referencia del control de costos en cocina, donde una varianza bajo
 * ~5% se considera ruido de medición y sobre ~10% exige revisar.
 * Ninguno de los dos está validado con la Administradora.
 */
export const VARIANZA_ACEPTABLE_PCT = 5;
export const VARIANZA_ALERTA_PCT = 10;

/**
 * Días de diferencia que se toleran entre las ventanas de conteo de
 * distintos insumos antes de avisar que la comparación es aproximada.
 * Con conteo semanal, 1 día de desfase es normal; más que eso ya
 * distorsiona el rendimiento medido.
 */
export const DIAS_TOLERANCIA_VENTANA_CONTEO = 1;

/** Cada cuántos días se espera un conteo nuevo (recordatorio). */
export const DIAS_ENTRE_CONTEOS = 7;

/**
 * Vigencia de compras para el margen (migración 0043).
 *
 * Calibrados por el equipo SIN contacto adicional con la clienta:
 * - 7 días: recordatorio suave en el inicio del perfil Gestión (las compras
 *   son casi semanales).
 * - 14 días (quincena): ciclo máximo antes de marcar el margen en gris
 *   "Provisional" (desde el día 15 sin compras ni declaración explícita de
 *   "esta semana no hubo compras").
 */
export const DIAS_RECORDATORIO_COMPRAS = 7;
export const DIAS_CICLO_COMPRAS = 14;

/**
 * Texto único de los supuestos, para que pantalla e informe digan lo
 * mismo. Sin jerga: lo lee la Administradora.
 */
export const TEXTO_SUPUESTOS_MARGEN =
  `Las referencias de ${UMBRAL_MARGEN_VERDE}% (ganancia sana) y ${UMBRAL_MARGEN_AMARILLO}% ` +
  `(ganancia justa) son una estimación del equipo, todavía por conversar con usted. ` +
  `El costo por persona se calcula con las compras que usted anota; mientras no haya ` +
  `compras del mes, se usa un valor de referencia de ` +
  `$${COSTO_DIARIO_TRABAJADOR_SUPUESTO.toLocaleString("es-CL")} por persona al día.`;
