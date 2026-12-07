export type TipoConflicto = "B01" | "B03" | "B05" | "B06" | "otro";
export type AccionSugerida = "ir_pieza" | "reservar_otra_cama" | "ver_trabajador" | "ninguna";

/**
 * Función pura (sin I/O ni imports de PowerSync): clasifica un rechazo
 * técnico en tipo de conflicto y acción sugerida (Fase 2).
 */
export function clasificarMetaConflicto(
  tabla: string,
  motivo: string
): { tipoConflicto: TipoConflicto; accionSugerida: AccionSugerida } {
  if (tabla === "habitacion" && /hu.sped adentro|poner en mantenci.n/i.test(motivo)) {
    return { tipoConflicto: "B05", accionSugerida: "ir_pieza" };
  }
  if (tabla === "checkin" && /no est. Disponible/i.test(motivo)) {
    return { tipoConflicto: "B05", accionSugerida: "ir_pieza" };
  }
  if (/reserva_no_solapa_trabajador|ya tiene una cama reservada en esas fechas/i.test(motivo)) {
    return { tipoConflicto: "B06", accionSugerida: "ver_trabajador" };
  }
  if (/23P01|overlap|solap|conflicting key|reserva_no_solapa_cama/i.test(motivo)) {
    return { tipoConflicto: "B03", accionSugerida: "reservar_otra_cama" };
  }
  if (tabla === "consumo" && /23505|duplicate|duplicad|unique/i.test(motivo)) {
    return { tipoConflicto: "B01", accionSugerida: "ninguna" };
  }
  return { tipoConflicto: "otro", accionSugerida: "ninguna" };
}
