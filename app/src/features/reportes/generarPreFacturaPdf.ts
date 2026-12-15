import pdfMake, { formatearMonedaCLP } from "../../lib/pdf/pdfMakeConfig";
import type { TDocumentDefinitions } from "pdfmake/interfaces";
import { obtenerConfigPension } from "../perfil/useConfigPension";
import type { EstadoCierreMensual } from "../cierre/useCierreMensual";

export interface DatosPreFactura {
  razonSocialEmpresa: string;
  rutEmpresa?: string | null;
  periodoMes: string; // ej: "Octubre 2026"
  folioContrato: string;
  cierre: EstadoCierreMensual;
}

const ETIQUETAS_TIPO: Record<string, string> = {
  cama_noche: "Cama / Noche",
  desayuno: "Desayuno",
  almuerzo: "Almuerzo",
  cena: "Cena",
  colacion: "Colación Extra"
};

const ETIQUETAS_MOTIVO: Record<string, string> = {
  turno_extra: "Turno Extra",
  almuerzo_mina: "Almuerzo en Mina",
  corte_ruta: "Corte de Ruta",
  ausencia_justificada: "Ausencia Justificada",
  otro: "Otro motivo"
};

export function construirDocDefinicionPreFactura(datos: DatosPreFactura): TDocumentDefinitions {
  const { cierre } = datos;

  const config = obtenerConfigPension();

  // Filas de trabajadores
  const filasTrabajadores = cierre.trabajadoresDetalle.map((t) => [
    { text: t.nombre, style: "tdTexto" },
    { text: String(t.camaNoche), style: "tdNum" },
    { text: String(t.desayuno), style: "tdNum" },
    { text: String(t.almuerzo), style: "tdNum" },
    { text: String(t.cena), style: "tdNum" },
    { text: String(t.colaciones), style: "tdNum" }
  ]);

  // Filas de justificaciones (indica explícitamente si fue de más o de menos)
  const formatearDiferenciaAuditoria = (j: EstadoCierreMensual["justificacionesMes"][number]): string => {
    const tieneCantidades =
      typeof j.cantidadServida === "number" && typeof j.cantidadEsperada === "number";
    const delta =
      typeof j.diferenciaConSigno === "number"
        ? j.diferenciaConSigno
        : tieneCantidades
          ? j.cantidadServida! - j.cantidadEsperada!
          : j.diferencia < 0
            ? j.diferencia
            : -Math.abs(j.diferencia);
    const detalle = tieneCantidades ? ` (${j.cantidadServida}/${j.cantidadEsperada})` : "";
    if (delta > 0) return `+${delta} de más${detalle}`;
    if (delta < 0) return `-${Math.abs(delta)} de menos${detalle}`;
    return `0${detalle}`;
  };

  const filasJustificaciones = cierre.justificacionesMes.map((j) => [
    { text: j.fecha, style: "tdTexto" },
    { text: ETIQUETAS_TIPO[j.tipo] || j.tipo, style: "tdTexto" },
    { text: formatearDiferenciaAuditoria(j), style: "tdNum" },
    { text: ETIQUETAS_MOTIVO[j.motivo] || j.motivo, style: "tdTexto" },
    { text: j.supervisor_nombre || "Autorizado en faena", style: "tdTexto" }
  ]);

  // Filas de colaciones extras
  const filasExtras = cierre.colacionesDetalle.map((e) => [
    { text: e.nombre, style: "tdTexto" },
    { text: String(e.cantidad), style: "tdNum" },
    { text: formatearMonedaCLP(e.precioUnitario), style: "tdNum" },
    { text: formatearMonedaCLP(e.subtotal), style: "tdNum" }
  ]);

  // Desglose de IVA según condición tributaria
  const condicion = cierre.condicionTributaria ?? null;
  const subtotalNeto =
    cierre.subtotalNeto ??
    (condicion === "con_iva" ? Math.round(cierre.granTotal / 1.19) : cierre.granTotal);
  const montoIva =
    cierre.montoIva ??
    (condicion === "con_iva" ? cierre.granTotal - subtotalNeto : Math.round(subtotalNeto * 0.19));
  const totalFinalConIva =
    cierre.totalFinalConIva ??
    (condicion === "con_iva" ? cierre.granTotal : subtotalNeto + montoIva);

  let filasTotales: any[];
  if (condicion === "con_iva") {
    filasTotales = [
      [
        { text: "Subtotal Neto (Servicios + Extras)", style: "tdTotalLabel" },
        { text: formatearMonedaCLP(subtotalNeto), style: "tdNum" }
      ],
      [
        { text: "IVA (19% incluido en la tarifa)", style: "tdTotalLabel" },
        { text: formatearMonedaCLP(montoIva), style: "tdNum" }
      ],
      [
        { text: "TOTAL GENERAL A FACTURAR (IVA INCLUIDO)", style: "thGranTotal" },
        { text: formatearMonedaCLP(totalFinalConIva), style: "tdGranTotal" }
      ]
    ];
  } else if (condicion === "neto") {
    filasTotales = [
      [
        { text: "Subtotal Neto (Servicios + Extras)", style: "tdTotalLabel" },
        { text: formatearMonedaCLP(subtotalNeto), style: "tdNum" }
      ],
      [
        { text: "IVA Débito Fiscal (19%)", style: "tdTotalLabel" },
        { text: formatearMonedaCLP(montoIva), style: "tdNum" }
      ],
      [
        { text: "TOTAL GENERAL A FACTURAR (CON IVA)", style: "thGranTotal" },
        { text: formatearMonedaCLP(totalFinalConIva), style: "tdGranTotal" }
      ]
    ];
  } else {
    filasTotales = [
      [
        { text: "Subtotal Servicios y Extras", style: "tdTotalLabel" },
        { text: formatearMonedaCLP(subtotalNeto), style: "tdNum" }
      ],
      [
        { text: "IVA (19% referencial)", style: "tdTotalLabel" },
        { text: formatearMonedaCLP(montoIva), style: "tdNum" }
      ],
      [
        { text: "TOTAL GENERAL ESTIMADO (CON IVA)", style: "thGranTotal" },
        { text: formatearMonedaCLP(totalFinalConIva), style: "tdGranTotal" }
      ]
    ];
  }

  return {
    pageSize: "LETTER",
    pageMargins: [35, 35, 35, 35],
    content: [
      // Membrete
      {
        columns: [
          {
            stack: [
              { text: (config.nombrePension || "Pensión Señora Myriam").toUpperCase(), style: "headerMarca" },
              { text: "Servicios de Hospedaje y Alimentación a Empresas", style: "subMarca" },
              { text: "Caleta Paposo · Comuna de Taltal · Región de Antofagasta", style: "metaMarca" }
            ]
          },
          {
            stack: [
              { text: "PRE-FACTURA MENSUAL", style: "tituloDoc", alignment: "right" },
              { text: `Período: ${datos.periodoMes}`, style: "metaDocDestacado", alignment: "right" },
              { text: `Fecha emisión: ${new Date().toLocaleDateString("es-CL")}`, style: "metaDoc", alignment: "right" }
            ]
          }
        ]
      },
      { text: "", margin: [0, 10, 0, 0] },
      { canvas: [{ type: "line", x1: 0, y1: 0, x2: 542, y2: 0, lineWidth: 1.5, lineColor: "#1665B5" }] },
      { text: "", margin: [0, 10, 0, 0] },

      // Información de la Empresa Cliente
      {
        style: "cajaInfo",
        table: {
          widths: ["*"],
          body: [
            [
              {
                fillColor: "#F4EFE2",
                stack: [
                  {
                    columns: [
                      {
                        stack: [
                          { text: [{ text: "Empresa Contratista: ", bold: true }, datos.razonSocialEmpresa] },
                          { text: [{ text: "RUT: ", bold: true }, datos.rutEmpresa || "No especificado"] }
                        ]
                      },
                      {
                        stack: [
                          { text: [{ text: "Dotación pactada: ", bold: true }, `${cierre.headcountContratado} trabajadores`] },
                          { text: [{ text: "Tarifa diaria pactada: ", bold: true }, formatearMonedaCLP(cierre.tarifaPactadaDiaria)] },
                          { text: [{ text: "Incluido en la tarifa: ", bold: true }, cierre.serviciosIncluidos.join(", ")], fontSize: 8 },
                          { text: cierre.condicionTributariaEtiqueta, fontSize: 8, italics: true }
                        ],
                        alignment: "right"
                      }
                    ],
                    style: "textoInfo"
                  }
                ]
              }
            ]
          ]
        },
        layout: "noBorders"
      },

      { text: "", margin: [0, 10, 0, 0] },

      // 1. Desglose del Servicio Contratado
      { text: "1. LIQUIDACIÓN DE CONTRATO COMPLETO", style: "seccionTitulo" },
      {
        text: `Facturación por dotación completa de ${cierre.headcountContratado} trabajadores x ${cierre.totalDiasContrato} días del período:`,
        style: "parrafoNota"
      },
      {
        table: {
          widths: ["*", "auto", "auto", "auto"],
          body: [
            [
              { text: "Concepto", style: "th" },
              { text: "Días", style: "th" },
              { text: "Tarifa Diaria x Persona", style: "th" },
              { text: "Subtotal", style: "th" }
            ],
            [
              {
                text: `Pensión Completa (${cierre.headcountContratado} personas pactadas)`,
                style: "tdTexto"
              },
              { text: String(cierre.totalDiasContrato), style: "tdNum" },
              {
                text:
                  condicion === "neto"
                    ? `${formatearMonedaCLP(cierre.tarifaPactadaDiaria)} más IVA`
                    : formatearMonedaCLP(cierre.tarifaPactadaDiaria),
                style: "tdNum"
              },
              { text: formatearMonedaCLP(cierre.totalContratoCompleto), style: "tdNumTotal" }
            ]
          ]
        },
        layout: "lightHorizontalLines"
      },

      // 2. Colaciones Extras si las hay
      filasExtras.length > 0
        ? [
            { text: "", margin: [0, 10, 0, 0] },
            { text: "2. COLACIONES Y EXTRAS FUERA DE CONVENIO", style: "seccionTitulo" },
            {
              table: {
                widths: ["*", "auto", "auto", "auto"],
                body: [
                  [
                    { text: "Producto Extra", style: "th" },
                    { text: "Cantidad", style: "th" },
                    { text: "Precio Unitario", style: "th" },
                    { text: "Subtotal", style: "th" }
                  ],
                  ...filasExtras,
                  [
                    { text: "Subtotal Colaciones Extras", style: "tdTotalLabel", colSpan: 3 },
                    {},
                    {},
                    { text: formatearMonedaCLP(cierre.totalColacionesExtras), style: "tdNumTotal" }
                  ]
                ]
              },
              layout: "lightHorizontalLines"
            }
          ]
        : [],

      { text: "", margin: [0, 10, 0, 0] },

      // Total a Facturar con desglose de IVA
      {
        table: {
          widths: ["*", "auto"],
          body: filasTotales
        },
        layout: "lightHorizontalLines"
      },

      { text: "", margin: [0, 15, 0, 0] },

      // 3. Auditoría de Descuadres y Justificaciones Aprobadas
      { text: "3. AUDITORÍA DE VARIACIONES Y JUSTIFICACIONES", style: "seccionTitulo" },
      {
        text: "Registro de respaldos autorizados ante diferencias de consumo en faena (no alteran el cobro pactado):",
        style: "parrafoNota"
      },
      filasJustificaciones.length > 0
        ? {
            table: {
              widths: ["auto", "auto", "auto", "*", "*"],
              body: [
                [
                  { text: "Fecha", style: "th" },
                  { text: "Servicio", style: "th" },
                  { text: "Diferencia", style: "th" },
                  { text: "Motivo Aprobado", style: "th" },
                  { text: "Supervisor que Autorizó", style: "th" }
                ],
                ...filasJustificaciones
              ]
            },
            layout: "lightHorizontalLines"
          }
        : { text: "No se registraron diferencias de consumo en el período.", style: "parrafoVacio" },

      { text: "", margin: [0, 15, 0, 0] },

      // 4. Detalle de Consumos por Trabajador
      { text: "4. RESUMEN DE ASISTENCIA POR TRABAJADOR", style: "seccionTitulo" },
      filasTrabajadores.length > 0
        ? {
            table: {
              widths: ["*", "auto", "auto", "auto", "auto", "auto"],
              body: [
                [
                  { text: "Nombre Trabajador", style: "th" },
                  { text: "Noches", style: "th" },
                  { text: "Desayunos", style: "th" },
                  { text: "Almuerzos", style: "th" },
                  { text: "Cenas", style: "th" },
                  { text: "Colaciones", style: "th" }
                ],
                ...filasTrabajadores
              ]
            },
            layout: "lightHorizontalLines"
          }
        : { text: "Sin consumos registrados en este período.", style: "parrafoVacio" },

      { text: "", margin: [0, 18, 0, 0] },

      // Firmas
      {
        columns: [
          {
            stack: [
              { canvas: [{ type: "line", x1: 20, y1: 0, x2: 200, y2: 0, lineWidth: 1, lineColor: "#9CA3AF" }] },
              { text: (config.titularNombre || "").trim() || "Pensión Señora Myriam", style: "textoFirma" },
              { text: "Pensión Señora Myriam", style: "subFirma" }
            ],
            alignment: "center"
          },
          {
            stack: [
              { canvas: [{ type: "line", x1: 20, y1: 0, x2: 200, y2: 0, lineWidth: 1, lineColor: "#9CA3AF" }] },
              { text: "Supervisor de Faena / Adquisiciones", style: "textoFirma" },
              { text: datos.razonSocialEmpresa, style: "subFirma" }
            ],
            alignment: "center"
          }
        ]
      },

      // HU-32: cláusula informativa al pie. Este documento sale de la
      // pensión con MÁS datos personales que el voucher de turista
      // (nombre de cada trabajador de la nómina y de los supervisores
      // que autorizaron los descuadres), así que la transparencia sobre
      // finalidad, plazo de conservación y canal ARCO corresponde acá
      // con más razón que en el comprobante de una noche.
      {
        margin: [0, 10, 0, 0],
        table: {
          widths: ["*"],
          body: [
            [
              {
                fillColor: "#F3F4F6",
                stack: [
                  { text: "PROTECCIÓN DE DATOS PERSONALES (LEY N° 21.719)", style: "tituloPrivacidad" },
                  {
                    text: `Los nombres y RUT de la nómina se tratan únicamente para conciliar y facturar los servicios de este período. Una vez cerrada la facturación se anonimizan de forma automática transcurrido el plazo de gracia vigente (${config.diasGraciaAnonimizacion} días), conservando solo las cantidades y montos del libro contable. Para ejercer derechos de acceso, rectificación, supresión o portabilidad (respuesta en 30 días corridos): ${config.correoContacto}.`,
                    style: "textoPrivacidad"
                  }
                ]
              }
            ]
          ]
        },
        layout: "noBorders"
      }
    ],
    styles: {
      headerMarca: { fontSize: 13, bold: true, color: "#0F4C8A" },
      tituloPrivacidad: { fontSize: 10, bold: true, color: "#0F4C8A", margin: [0, 0, 0, 5] },
      textoPrivacidad: { fontSize: 9, color: "#161616", lineHeight: 1.3 },
      subMarca: { fontSize: 9, color: "#1665B5" },
      metaMarca: { fontSize: 7.5, color: "#5C564A" },
      tituloDoc: { fontSize: 13, bold: true, color: "#161616" },
      metaDocDestacado: { fontSize: 9.5, bold: true, color: "#0F4C8A" },
      metaDoc: { fontSize: 8, color: "#5C564A" },
      cajaInfo: { margin: [0, 5, 0, 5] },
      textoInfo: { fontSize: 9, color: "#161616", lineHeight: 1.3 },
      seccionTitulo: { fontSize: 10, bold: true, color: "#0F4C8A", margin: [0, 8, 0, 3] },
      parrafoNota: { fontSize: 8, color: "#5C564A", margin: [0, 0, 0, 5] },
      parrafoVacio: { fontSize: 8.5, italics: true, color: "#5C564A", margin: [0, 3, 0, 3] },
      th: { bold: true, fontSize: 8.5, color: "#5C564A", margin: [0, 2, 0, 2] },
      tdTexto: { fontSize: 8.5, color: "#161616", margin: [0, 2, 0, 2] },
      tdNum: { fontSize: 8.5, color: "#161616", alignment: "right", margin: [0, 2, 0, 2] },
      tdNumTotal: { fontSize: 9, bold: true, color: "#0F4C8A", alignment: "right", margin: [0, 2, 0, 2] },
      tdTotalLabel: { fontSize: 8.5, bold: true, color: "#5C564A", alignment: "right", margin: [0, 2, 0, 2] },
      thGranTotal: { fontSize: 10.5, bold: true, color: "#0F4C8A", margin: [0, 4, 0, 4] },
      tdGranTotal: { fontSize: 13, bold: true, color: "#0F4C8A", alignment: "right", margin: [0, 4, 0, 4] },
      textoFirma: { fontSize: 8.5, bold: true, color: "#161616", margin: [0, 4, 0, 2] },
      subFirma: { fontSize: 7.5, color: "#5C564A" }
    }
  };
}

export function descargarPreFacturaPdf(datos: DatosPreFactura): void {
  const docDef = construirDocDefinicionPreFactura(datos);
  const nombreLimpio = datos.razonSocialEmpresa.toLowerCase().replace(/[^a-z0-9]/g, "_");
  const periodoLimpio = datos.periodoMes.toLowerCase().replace(/[^a-z0-9]/g, "_");
  pdfMake.createPdf(docDef).download(`prefactura_${nombreLimpio}_${periodoLimpio}.pdf`);
}
