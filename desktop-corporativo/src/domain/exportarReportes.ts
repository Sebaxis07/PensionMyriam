import ExcelJS from "exceljs";
import type { TDocumentDefinitions } from "pdfmake/interfaces";
import { esEntornoTauri } from "../lib/supabaseDinamico";
import {
  ETIQUETAS_MOTIVO,
  ETIQUETAS_TIPO_CONSUMO,
  type ConsumoVigente,
  type Empresa,
  type EstadiaTrabajador,
  type FichaRrhhLocal,
  type MotivoDescuadre,
  type ProductoExtra,
  type Trabajador
} from "../lib/tipos";
import type { ResumenCorporativoRango } from "./calculoCorporativo";
import type { DetalleFichaEmpleado } from "./fichaEmpleado";
import {
  formatearCLP,
  formatearEtiquetaRango,
  formatearFechaHoraSantiago
} from "./fechasSemana";

export interface ParametrosReporteCorporativo {
  empresa: Empresa;
  resumen: ResumenCorporativoRango;
  consumos: ConsumoVigente[];
  trabajadores: Trabajador[];
  productosExtra: ProductoExtra[];
}

export async function construirLibroExcelCorporativo(
  params: ParametrosReporteCorporativo
): Promise<ExcelJS.Workbook> {
  const { empresa, resumen, consumos, trabajadores, productosExtra } = params;
  const periodoEtiqueta = formatearEtiquetaRango(resumen.rango);
  const trabPorId = new Map(trabajadores.map((t) => [t.id, t]));
  const prodPorId = new Map(productosExtra.map((p) => [p.id, p]));

  const wb = new ExcelJS.Workbook();
  wb.creator = "Pensión Señora Miriam — Consola Corporativa";
  wb.created = new Date();

  // ------------------------------------------------------------------
  // HOJA 1: Resumen Corporativo y Facturación del Período
  // ------------------------------------------------------------------
  const wsResumen = wb.addWorksheet("Resumen Corporativo", {
    views: [{ showGridLines: true }]
  });
  wsResumen.addRow(["PENSIÓN SEÑORA MIRIAM — RESUMEN CORPORATIVO"]);
  wsResumen.addRow([
    `Empresa: ${empresa.razon_social}${empresa.rut ? ` (RUT ${empresa.rut})` : ""} | Período: ${periodoEtiqueta}`
  ]);
  wsResumen.addRow([]);
  wsResumen.getRow(1).font = { bold: true, size: 14, color: { argb: "FF92400E" } };
  wsResumen.getRow(2).font = { italic: true, size: 10, color: { argb: "FF475569" } };

  const headerTramos = wsResumen.addRow([
    "Desde",
    "Hasta",
    "Días",
    "Dotación Contratada",
    "Tarifa Diaria (CLP)",
    "Subtotal Tramo (CLP)"
  ]);
  estilizarEncabezado(headerTramos, "FFB45309");

  for (const t of resumen.tramosContrato) {
    const r = wsResumen.addRow([
      t.desde,
      t.hasta,
      t.dias,
      t.headcount,
      t.tarifaDiaria,
      t.subtotal
    ]);
    r.getCell(5).numFmt = '"$"#,##0';
    r.getCell(6).numFmt = '"$"#,##0';
  }

  wsResumen.addRow([]);
  const rSubCont = wsResumen.addRow(["Subtotal Contrato Completo", "", "", "", "", resumen.subtotalContratos]);
  const rSubExt = wsResumen.addRow(["Subtotal Colaciones / Extras", "", "", "", "", resumen.subtotalExtras]);
  const rNeto = wsResumen.addRow(["Subtotal Neto", "", "", "", "", resumen.subtotalNeto]);
  const rIva = wsResumen.addRow(["IVA (19%)", "", "", "", "", resumen.montoIva]);
  const rTotal = wsResumen.addRow(["TOTAL A FACTURAR (CON IVA)", "", "", "", "", resumen.totalFinalConIva]);

  [rSubCont, rSubExt, rNeto, rIva, rTotal].forEach((r) => {
    r.getCell(1).font = { bold: true };
    r.getCell(6).numFmt = '"$"#,##0';
  });
  rTotal.font = { bold: true, size: 11, color: { argb: "FF065F46" } };

  wsResumen.columns = [
    { width: 28 },
    { width: 14 },
    { width: 10 },
    { width: 22 },
    { width: 20 },
    { width: 22 }
  ];

  // ------------------------------------------------------------------
  // HOJA 2: Libro Inmutable de Consumos
  // ------------------------------------------------------------------
  const wsConsumos = wb.addWorksheet("Libro de Consumos", {
    views: [{ showGridLines: true }]
  });
  wsConsumos.addRow(["PENSIÓN SEÑORA MIRIAM — LIBRO INMUTABLE DE CONSUMOS"]);
  wsConsumos.addRow([`Empresa: ${empresa.razon_social} | Período: ${periodoEtiqueta}`]);
  wsConsumos.addRow([]);
  wsConsumos.getRow(1).font = { bold: true, size: 14, color: { argb: "FF92400E" } };
  wsConsumos.getRow(2).font = { italic: true, size: 10, color: { argb: "FF475569" } };

  const headerConsumos = wsConsumos.addRow([
    "Fecha y Hora (Santiago)",
    "Trabajador",
    "Tipo de Servicio",
    "Producto Extra",
    "Monto Adicional (CLP)"
  ]);
  estilizarEncabezado(headerConsumos, "FFB45309");

  for (const c of consumos) {
    const trab = trabPorId.get(c.trabajador_id);
    const nombreTrab = trab
      ? trab.anonimizado_at
        ? "Trabajador anonimizado (Ley 21.719)"
        : trab.nombre
      : "Trabajador sin registro";
    const prod = c.producto_extra_id ? prodPorId.get(c.producto_extra_id) : undefined;
    const montoAdicional =
      (c.tipo_consumo === "colacion" ? Number(prod?.precio_unitario ?? 0) : 0) +
      Number(c.recargo ?? 0);

    const row = wsConsumos.addRow([
      formatearFechaHoraSantiago(c.fecha_hora),
      nombreTrab,
      ETIQUETAS_TIPO_CONSUMO[c.tipo_consumo] ?? c.tipo_consumo,
      prod?.nombre ?? "-",
      montoAdicional
    ]);
    row.getCell(5).numFmt = '"$"#,##0';
  }

  wsConsumos.columns = [
    { width: 24 },
    { width: 32 },
    { width: 20 },
    { width: 26 },
    { width: 22 }
  ];

  // ------------------------------------------------------------------
  // HOJA 3: Auditoría de Descuadres
  // ------------------------------------------------------------------
  const wsDescuadres = wb.addWorksheet("Auditoría de Descuadres", {
    views: [{ showGridLines: true }]
  });
  wsDescuadres.addRow(["PENSIÓN SEÑORA MIRIAM — AUDITORÍA DE DESCUADRES Y JUSTIFICACIONES"]);
  wsDescuadres.addRow([`Empresa: ${empresa.razon_social} | Período: ${periodoEtiqueta}`]);
  wsDescuadres.addRow([]);
  wsDescuadres.getRow(1).font = { bold: true, size: 14, color: { argb: "FF92400E" } };
  wsDescuadres.getRow(2).font = { italic: true, size: 10, color: { argb: "FF475569" } };

  const headerDesc = wsDescuadres.addRow([
    "Fecha",
    "Servicio",
    "Dotación Pactada",
    "Raciones Servidas",
    "Diferencia",
    "Estado",
    "Motivo Tipificado",
    "Supervisor"
  ]);
  estilizarEncabezado(headerDesc, "FF047857");

  for (const d of resumen.descuadresDetalle) {
    wsDescuadres.addRow([
      d.fecha,
      ETIQUETAS_TIPO_CONSUMO[d.tipo] ?? d.tipo,
      d.esperado,
      d.servido,
      d.diferencia,
      d.estado === "con_diferencia_justificada"
        ? "Justificada"
        : d.estado === "con_diferencia_pendiente"
          ? "Pendiente"
          : "Cuadrado",
      d.motivo ? (ETIQUETAS_MOTIVO[d.motivo as MotivoDescuadre] ?? d.motivo) : "Sin justificar",
      d.supervisor ?? "-"
    ]);
  }

  wsDescuadres.columns = [
    { width: 14 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 12 },
    { width: 16 },
    { width: 24 },
    { width: 28 }
  ];

  return wb;
}

function estilizarEncabezado(row: ExcelJS.Row, argbFill: string) {
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.alignment = { vertical: "middle", horizontal: "center" };
  row.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: argbFill }
    };
    cell.border = {
      top: { style: "thin" },
      left: { style: "thin" },
      bottom: { style: "thin" },
      right: { style: "thin" }
    };
  });
}

export function construirDocPreFacturaCorporativa(
  params: ParametrosReporteCorporativo
): TDocumentDefinitions {
  const { empresa, resumen } = params;
  const periodoEtiqueta = formatearEtiquetaRango(resumen.rango);

  const filasTramos = resumen.tramosContrato.map((t) => [
    { text: `${t.desde} a ${t.hasta}`, style: "tdTexto" },
    { text: String(t.dias), style: "tdNum" },
    { text: `${t.headcount} emp.`, style: "tdNum" },
    { text: formatearCLP(t.tarifaDiaria), style: "tdNum" },
    { text: formatearCLP(t.subtotal), style: "tdNum" }
  ]);

  const filasTrabajadores = resumen.trabajadoresResumen.map((t) => [
    { text: t.nombre, style: "tdTexto" },
    { text: String(t.camaNoche), style: "tdNum" },
    { text: String(t.desayuno), style: "tdNum" },
    { text: String(t.almuerzo), style: "tdNum" },
    { text: String(t.cena), style: "tdNum" },
    { text: String(t.colaciones), style: "tdNum" }
  ]);

  const filasExtras = resumen.colacionesDetalle.map((e) => [
    { text: e.nombre, style: "tdTexto" },
    { text: String(e.cantidad), style: "tdNum" },
    { text: formatearCLP(e.precioUnitario), style: "tdNum" },
    { text: formatearCLP(e.subtotal), style: "tdNum" }
  ]);

  const filasDescuadres = resumen.descuadresDetalle.map((d) => [
    { text: d.fecha, style: "tdTexto" },
    { text: ETIQUETAS_TIPO_CONSUMO[d.tipo] ?? d.tipo, style: "tdTexto" },
    { text: `${d.esperado} / ${d.servido} (${d.diferencia >= 0 ? "+" : ""}${d.diferencia})`, style: "tdNum" },
    {
      text: d.motivo ? (ETIQUETAS_MOTIVO[d.motivo as MotivoDescuadre] ?? d.motivo) : "Pendiente",
      style: "tdTexto"
    },
    { text: d.supervisor ?? "-", style: "tdTexto" }
  ]);

  const etiquetaIva =
    resumen.condicionTributaria === "con_iva"
      ? "IVA (19% incluido en la tarifa)"
      : resumen.condicionTributaria === "neto"
        ? "IVA Débito Fiscal (19%)"
        : "IVA (19% referencial)";

  return {
    pageSize: "LETTER",
    pageMargins: [36, 36, 36, 36],
    content: [
      {
        columns: [
          {
            stack: [
              { text: "PENSIÓN SEÑORA MIRIAM", style: "headerMarca" },
              { text: "Servicios Corporativos de Hospedaje y Alimentación", style: "subMarca" },
              { text: "Caleta Paposo · Comuna de Taltal · Región de Antofagasta", style: "metaMarca" }
            ]
          },
          {
            stack: [
              { text: "PRE-FACTURA CORPORATIVA", style: "tituloDoc", alignment: "right" },
              { text: periodoEtiqueta, style: "metaDocDestacado", alignment: "right" },
              {
                text: `Emitido: ${new Date().toLocaleDateString("es-CL")}`,
                style: "metaDoc",
                alignment: "right"
              }
            ]
          }
        ]
      },
      { canvas: [{ type: "line", x1: 0, y1: 6, x2: 540, y2: 6, lineWidth: 1.5, lineColor: "#B45309" }] },
      { text: "", margin: [0, 8, 0, 0] },
      {
        table: {
          widths: ["*"],
          body: [
            [
              {
                fillColor: "#F8FAFC",
                margin: [8, 6, 8, 6],
                columns: [
                  {
                    stack: [
                      { text: "EMPRESA CONTRATISTA", style: "labelCaja" },
                      { text: empresa.razon_social, style: "valorCajaDestacado" },
                      { text: `RUT: ${empresa.rut || "No registrado"}`, style: "valorCaja" }
                    ]
                  },
                  {
                    stack: [
                      { text: "CONTACTO Y COBERTURA", style: "labelCaja" },
                      { text: empresa.contacto || "Sin contacto registrado", style: "valorCaja" },
                      {
                        text: `Días cubiertos: ${resumen.diasCubiertosContrato} de ${resumen.diasTotales} · Cumplimiento: ${resumen.cumplimientoGlobalPct}%`,
                        style: "valorCaja"
                      }
                    ]
                  }
                ]
              }
            ]
          ]
        },
        layout: "noBorders"
      },
      { text: "1. Detalle por Contrato Completo (Dotación Pactada)", style: "seccionTitulo" },
      filasTramos.length > 0
        ? {
            table: {
              headerRows: 1,
              widths: ["*", 45, 70, 90, 95],
              body: [
                [
                  { text: "Tramo de Vigencia", style: "th" },
                  { text: "Días", style: "thNum" },
                  { text: "Dotación", style: "thNum" },
                  { text: "Tarifa / Día", style: "thNum" },
                  { text: "Subtotal", style: "thNum" }
                ],
                ...filasTramos
              ]
            },
            layout: "lightHorizontalLines"
          }
        : { text: "No existen tramos de contrato vigentes en el rango seleccionado.", style: "metaMarca" },
      ...(filasExtras.length > 0
        ? [
            { text: "2. Colaciones y Servicios Adicionales", style: "seccionTitulo" },
            {
              table: {
                headerRows: 1,
                widths: ["*", 60, 90, 95],
                body: [
                  [
                    { text: "Producto Extra", style: "th" },
                    { text: "Cantidad", style: "thNum" },
                    { text: "Precio Unit.", style: "thNum" },
                    { text: "Subtotal", style: "thNum" }
                  ],
                  ...filasExtras
                ]
              },
              layout: "lightHorizontalLines"
            }
          ]
        : []),
      { text: "Resumen Económico del Período", style: "seccionTitulo" },
      {
        table: {
          widths: ["*", 120],
          body: [
            [
              { text: "Subtotal Neto (Contrato + Extras)", style: "tdTotalLabel" },
              { text: formatearCLP(resumen.subtotalNeto), style: "tdNum" }
            ],
            [
              { text: etiquetaIva, style: "tdTotalLabel" },
              { text: formatearCLP(resumen.montoIva), style: "tdNum" }
            ],
            [
              { text: "TOTAL GENERAL A FACTURAR", style: "thGranTotal" },
              { text: formatearCLP(resumen.totalFinalConIva), style: "tdGranTotal" }
            ]
          ]
        },
        layout: "lightHorizontalLines"
      },
      ...(filasTrabajadores.length > 0
        ? [
            { text: "Detalle de Consumos por Trabajador", style: "seccionTitulo" },
            {
              table: {
                headerRows: 1,
                widths: ["*", 48, 52, 52, 48, 52],
                body: [
                  [
                    { text: "Trabajador", style: "th" },
                    { text: "Camas", style: "thNum" },
                    { text: "Desay.", style: "thNum" },
                    { text: "Almuer.", style: "thNum" },
                    { text: "Cena", style: "thNum" },
                    { text: "Extras", style: "thNum" }
                  ],
                  ...filasTrabajadores
                ]
              },
              layout: "lightHorizontalLines"
            }
          ]
        : []),
      ...(filasDescuadres.length > 0
        ? [
            { text: "Auditoría de Descuadres y Justificaciones", style: "seccionTitulo" },
            {
              table: {
                headerRows: 1,
                widths: [65, 72, 88, 105, "*"],
                body: [
                  [
                    { text: "Fecha", style: "th" },
                    { text: "Servicio", style: "th" },
                    { text: "Pact./Serv.", style: "thNum" },
                    { text: "Motivo", style: "th" },
                    { text: "Supervisor", style: "th" }
                  ],
                  ...filasDescuadres
                ]
              },
              layout: "lightHorizontalLines"
            }
          ]
        : []),
      {
        text: "Documento referencial de pre-facturación generado desde el Libro Inmutable de Consumos. La nómina física firmada constituye el respaldo legal.",
        style: "pieNota",
        margin: [0, 16, 0, 0]
      }
    ],
    styles: {
      headerMarca: { fontSize: 15, bold: true, color: "#92400E" },
      subMarca: { fontSize: 9, bold: true, color: "#475569" },
      metaMarca: { fontSize: 8, color: "#64748B", margin: [0, 2, 0, 0] },
      tituloDoc: { fontSize: 13, bold: true, color: "#0F172A" },
      metaDocDestacado: { fontSize: 9.5, bold: true, color: "#B45309", margin: [0, 2, 0, 0] },
      metaDoc: { fontSize: 8.5, color: "#64748B", margin: [0, 2, 0, 0] },
      labelCaja: { fontSize: 7.5, bold: true, color: "#64748B" },
      valorCajaDestacado: { fontSize: 11, bold: true, color: "#0F172A", margin: [0, 2, 0, 2] },
      valorCaja: { fontSize: 8.5, color: "#334155" },
      seccionTitulo: { fontSize: 10.5, bold: true, color: "#92400E", margin: [0, 14, 0, 6] },
      th: { fontSize: 8.5, bold: true, color: "#FFFFFF", fillColor: "#B45309", margin: [4, 4, 4, 4] },
      thNum: {
        fontSize: 8.5,
        bold: true,
        color: "#FFFFFF",
        fillColor: "#B45309",
        alignment: "right",
        margin: [4, 4, 4, 4]
      },
      tdTexto: { fontSize: 8.5, color: "#1E293B", margin: [4, 3, 4, 3] },
      tdNum: { fontSize: 8.5, color: "#1E293B", alignment: "right", margin: [4, 3, 4, 3] },
      tdTotalLabel: { fontSize: 9, bold: true, color: "#334155", margin: [4, 4, 4, 4] },
      thGranTotal: { fontSize: 10, bold: true, color: "#FFFFFF", fillColor: "#065F46", margin: [6, 5, 6, 5] },
      tdGranTotal: {
        fontSize: 10,
        bold: true,
        color: "#FFFFFF",
        fillColor: "#065F46",
        alignment: "right",
        margin: [6, 5, 6, 5]
      },
      pieNota: { fontSize: 7.5, italics: true, color: "#64748B" }
    }
  };
}

async function guardarArchivoNativo(
  nombreSugerido: string,
  bytes: Uint8Array,
  extension: "xlsx" | "pdf",
  mimeType: string
): Promise<string | null> {
  if (esEntornoTauri()) {
    const [{ save }, { writeFile }] = await Promise.all([
      import("@tauri-apps/plugin-dialog"),
      import("@tauri-apps/plugin-fs")
    ]);
    const ruta = await save({
      defaultPath: nombreSugerido,
      filters: [
        {
          name: extension === "xlsx" ? "Planilla Excel" : "Documento PDF",
          extensions: [extension]
        }
      ]
    });
    if (!ruta) return null;
    await writeFile(ruta, bytes);
    return ruta;
  }

  const blob = new Blob([bytes.slice().buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombreSugerido;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return nombreSugerido;
}

export async function exportarExcelCorporativo(
  params: ParametrosReporteCorporativo
): Promise<string | null> {
  const wb = await construirLibroExcelCorporativo(params);
  const buffer = await wb.xlsx.writeBuffer();
  const bytes = new Uint8Array(buffer as ArrayBuffer);
  const slug = params.empresa.razon_social.toLowerCase().replace(/[^a-z0-9]+/g, "_");
  const nombre = `corporativo_${slug}_${params.resumen.rango.desde}_a_${params.resumen.rango.hasta}.xlsx`;
  return guardarArchivoNativo(
    nombre,
    bytes,
    "xlsx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
}

export async function exportarPreFacturaPdfCorporativa(
  params: ParametrosReporteCorporativo
): Promise<string | null> {
  const pdfMakeModule = await import("pdfmake/build/pdfmake");
  const pdfFontsModule = await import("pdfmake/build/vfs_fonts");
  const pdfMake = (pdfMakeModule.default ?? pdfMakeModule) as unknown as {
    vfs?: Record<string, string>;
    createPdf: (doc: TDocumentDefinitions) => {
      getBuffer: (cb: (buf: Uint8Array) => void) => void;
    };
  };
  const vfs =
    (pdfFontsModule as unknown as { default?: { pdfMake?: { vfs?: Record<string, string> }; vfs?: Record<string, string> }; pdfMake?: { vfs?: Record<string, string> }; vfs?: Record<string, string> })
      .default?.pdfMake?.vfs ??
    (pdfFontsModule as unknown as { default?: { vfs?: Record<string, string> } }).default?.vfs ??
    (pdfFontsModule as unknown as { pdfMake?: { vfs?: Record<string, string> } }).pdfMake?.vfs ??
    (pdfFontsModule as unknown as { vfs?: Record<string, string> }).vfs;

  if (vfs) {
    pdfMake.vfs = vfs;
  }

  const docDef = construirDocPreFacturaCorporativa(params);
  const bytes = await new Promise<Uint8Array>((resolve) => {
    pdfMake.createPdf(docDef).getBuffer((buf) => resolve(new Uint8Array(buf)));
  });

  const slug = params.empresa.razon_social.toLowerCase().replace(/[^a-z0-9]+/g, "_");
  const nombre = `prefactura_${slug}_${params.resumen.rango.desde}_a_${params.resumen.rango.hasta}.pdf`;
  return guardarArchivoNativo(nombre, bytes, "pdf", "application/pdf");
}

// =====================================================================
// Exportación PDF: Ficha Individual de Empleado 360°
// =====================================================================

export interface ParametrosPdfFichaEmpleado {
  empresa: Empresa;
  detalle: DetalleFichaEmpleado;
  fichaRrhh: FichaRrhhLocal;
  estadias: EstadiaTrabajador[];
}

export function construirDocFichaEmpleadoPdf(
  params: ParametrosPdfFichaEmpleado
): TDocumentDefinitions {
  const { empresa, detalle, fichaRrhh, estadias } = params;
  const { trabajador } = detalle;
  const anonimizado = Boolean(trabajador.anonimizado_at);
  const nombreMostrar = anonimizado
    ? "Trabajador anonimizado (Ley 21.719)"
    : trabajador.nombre;
  const rutMostrar = anonimizado ? "Anonimizado" : trabajador.rut || "No registrado";
  const periodoEtiqueta = formatearEtiquetaRango(detalle.rango);

  const filasMatriz = detalle.matrizDiaria.map((d) => [
    { text: d.fecha, style: "tdTexto" },
    { text: d.camaNoche ? "Sí" : "—", style: "tdCentro" },
    { text: d.desayuno ? "Sí" : "—", style: "tdCentro" },
    { text: d.almuerzo ? "Sí" : "—", style: "tdCentro" },
    { text: d.cena ? "Sí" : "—", style: "tdCentro" },
    {
      text: d.colacionesCount > 0 ? `${d.colacionesCount} (${formatearCLP(d.colacionesMonto)})` : "—",
      style: "tdNum"
    }
  ]);

  const filasEstadias = estadias.map((e) => [
    { text: `${e.fechaInicio} a ${e.fechaFin ?? "Indef."}`, style: "tdTexto" },
    { text: e.camaEtiqueta, style: "tdTexto" },
    { text: e.estado, style: "tdTexto" },
    { text: e.checkinAt ? formatearFechaHoraSantiago(e.checkinAt) : "—", style: "tdTexto" },
    { text: e.checkoutAt ? formatearFechaHoraSantiago(e.checkoutAt) : "—", style: "tdTexto" }
  ]);

  return {
    pageSize: "LETTER",
    pageMargins: [36, 36, 36, 36],
    content: [
      {
        columns: [
          {
            stack: [
              { text: "PENSIÓN SEÑORA MIRIAM", style: "headerMarca" },
              { text: "Respaldo Corporativo de Hospedaje y Alimentación", style: "subMarca" },
              { text: "Caleta Paposo · Comuna de Taltal · Región de Antofagasta", style: "metaMarca" }
            ]
          },
          {
            stack: [
              { text: "FICHA DE EMPLEADO", style: "tituloDoc", alignment: "right" },
              { text: periodoEtiqueta, style: "metaDocDestacado", alignment: "right" },
              {
                text: `Emitido: ${new Date().toLocaleDateString("es-CL")}`,
                style: "metaDoc",
                alignment: "right"
              }
            ]
          }
        ]
      },
      { canvas: [{ type: "line", x1: 0, y1: 6, x2: 540, y2: 6, lineWidth: 1.5, lineColor: "#1E3A8A" }] },
      { text: "", margin: [0, 8, 0, 0] },
      {
        table: {
          widths: ["*"],
          body: [
            [
              {
                fillColor: "#F8FAFC",
                margin: [8, 6, 8, 6],
                columns: [
                  {
                    stack: [
                      { text: "IDENTIFICACIÓN DEL TRABAJADOR", style: "labelCaja" },
                      { text: nombreMostrar, style: "valorCajaDestacado" },
                      { text: `RUT: ${rutMostrar}`, style: "valorCaja" },
                      { text: `Empresa: ${empresa.razon_social}`, style: "valorCaja" },
                      {
                        text: `Alojamiento asignado: ${trabajador.cama_etiqueta ?? "Sin asignar"}`,
                        style: "valorCaja"
                      }
                    ]
                  },
                  {
                    stack: [
                      { text: "DATOS OPERATIVOS Y COCINA", style: "labelCaja" },
                      {
                        text: `Cargo / Faena: ${
                          anonimizado
                            ? "Protegido (Ley 21.719)"
                            : [fichaRrhh.cargo, fichaRrhh.faena].filter(Boolean).join(" · ") ||
                              "No especificado"
                        }`,
                        style: "valorCaja"
                      },
                      {
                        text: `Sistema de Turno: ${anonimizado ? "—" : fichaRrhh.turno || "No especificado"}`,
                        style: "valorCaja"
                      },
                      {
                        text: `Teléfono: ${anonimizado ? "—" : fichaRrhh.telefono || "No registrado"}`,
                        style: "valorCaja"
                      },
                      {
                        text: `Dieta / Alergias: ${
                          anonimizado
                            ? "—"
                            : fichaRrhh.restriccionesAlimentarias || "Sin restricciones registradas"
                        }`,
                        style: "valorCaja"
                      }
                    ]
                  }
                ]
              }
            ]
          ]
        },
        layout: "noBorders"
      },
      { text: "Resumen del Período", style: "seccionTitulo" },
      {
        table: {
          widths: ["*", "*", "*", "*"],
          body: [
            [
              { text: "Noches (Cama)", style: "thCentro" },
              { text: "Comidas Servidas", style: "thCentro" },
              { text: "Colaciones / Extras", style: "thCentro" },
              { text: "Cumplimiento Individual", style: "thCentro" }
            ],
            [
              { text: String(detalle.totalNoches), style: "tdKpi" },
              {
                text: `${detalle.totalComidas} (D:${detalle.totalDesayunos} · A:${detalle.totalAlmuerzos} · C:${detalle.totalCenas})`,
                style: "tdKpi"
              },
              {
                text: `${detalle.totalColaciones} (${formatearCLP(detalle.montoExtras)})`,
                style: "tdKpi"
              },
              { text: `${detalle.cumplimientoIndividualPct}%`, style: "tdKpi" }
            ]
          ]
        },
        layout: "lightHorizontalLines"
      },
      { text: "Matriz Diaria de Servicios (America/Santiago)", style: "seccionTitulo" },
      {
        table: {
          headerRows: 1,
          widths: [75, 55, 62, 62, 55, "*"],
          body: [
            [
              { text: "Fecha", style: "th" },
              { text: "Cama", style: "thCentro" },
              { text: "Desayuno", style: "thCentro" },
              { text: "Almuerzo", style: "thCentro" },
              { text: "Cena", style: "thCentro" },
              { text: "Colaciones / Extras", style: "thNum" }
            ],
            ...filasMatriz
          ]
        },
        layout: "lightHorizontalLines"
      },
      ...(filasEstadias.length > 0
        ? [
            { text: "Historial de Estadías (Reservas y Check-in/out)", style: "seccionTitulo" },
            {
              table: {
                headerRows: 1,
                widths: [110, 95, 65, "*", "*"],
                body: [
                  [
                    { text: "Período Reserva", style: "th" },
                    { text: "Pieza / Cama", style: "th" },
                    { text: "Estado", style: "th" },
                    { text: "Check-in", style: "th" },
                    { text: "Check-out", style: "th" }
                  ],
                  ...filasEstadias
                ]
              },
              layout: "lightHorizontalLines"
            }
          ]
        : []),
      {
        text: "Ficha emitida desde la Consola Corporativa de Pensión Señora Miriam (Libro Inmutable de Consumos RNF-03).",
        style: "pieNota",
        margin: [0, 14, 0, 0]
      }
    ],
    styles: {
      headerMarca: { fontSize: 15, bold: true, color: "#0F172A" },
      subMarca: { fontSize: 9, bold: true, color: "#475569" },
      metaMarca: { fontSize: 8, color: "#64748B", margin: [0, 2, 0, 0] },
      tituloDoc: { fontSize: 13, bold: true, color: "#1E3A8A" },
      metaDocDestacado: { fontSize: 9.5, bold: true, color: "#0F172A", margin: [0, 2, 0, 0] },
      metaDoc: { fontSize: 8.5, color: "#64748B", margin: [0, 2, 0, 0] },
      labelCaja: { fontSize: 7.5, bold: true, color: "#64748B" },
      valorCajaDestacado: { fontSize: 11, bold: true, color: "#0F172A", margin: [0, 2, 0, 2] },
      valorCaja: { fontSize: 8.5, color: "#334155", margin: [0, 1, 0, 1] },
      seccionTitulo: { fontSize: 10.5, bold: true, color: "#1E3A8A", margin: [0, 14, 0, 6] },
      th: { fontSize: 8.5, bold: true, color: "#FFFFFF", fillColor: "#1E293B", margin: [4, 4, 4, 4] },
      thCentro: {
        fontSize: 8.5,
        bold: true,
        color: "#FFFFFF",
        fillColor: "#1E293B",
        alignment: "center",
        margin: [4, 4, 4, 4]
      },
      thNum: {
        fontSize: 8.5,
        bold: true,
        color: "#FFFFFF",
        fillColor: "#1E293B",
        alignment: "right",
        margin: [4, 4, 4, 4]
      },
      tdTexto: { fontSize: 8.5, color: "#1E293B", margin: [4, 3, 4, 3] },
      tdCentro: { fontSize: 8.5, color: "#1E293B", alignment: "center", margin: [4, 3, 4, 3] },
      tdNum: { fontSize: 8.5, color: "#1E293B", alignment: "right", margin: [4, 3, 4, 3] },
      tdKpi: { fontSize: 9.5, bold: true, color: "#0F172A", alignment: "center", margin: [4, 5, 4, 5] },
      pieNota: { fontSize: 7.5, italics: true, color: "#64748B" }
    }
  };
}

export async function exportarFichaEmpleadoPdf(
  params: ParametrosPdfFichaEmpleado
): Promise<string | null> {
  const pdfMakeModule = await import("pdfmake/build/pdfmake");
  const pdfFontsModule = await import("pdfmake/build/vfs_fonts");
  const pdfMake = (pdfMakeModule.default ?? pdfMakeModule) as unknown as {
    vfs?: Record<string, string>;
    createPdf: (doc: TDocumentDefinitions) => {
      getBuffer: (cb: (buf: Uint8Array) => void) => void;
    };
  };
  const vfs =
    (
      pdfFontsModule as unknown as {
        default?: { pdfMake?: { vfs?: Record<string, string> }; vfs?: Record<string, string> };
        pdfMake?: { vfs?: Record<string, string> };
        vfs?: Record<string, string>;
      }
    ).default?.pdfMake?.vfs ??
    (pdfFontsModule as unknown as { default?: { vfs?: Record<string, string> } }).default?.vfs ??
    (pdfFontsModule as unknown as { pdfMake?: { vfs?: Record<string, string> } }).pdfMake?.vfs ??
    (pdfFontsModule as unknown as { vfs?: Record<string, string> }).vfs;

  if (vfs) {
    pdfMake.vfs = vfs;
  }

  const docDef = construirDocFichaEmpleadoPdf(params);
  const bytes = await new Promise<Uint8Array>((resolve) => {
    pdfMake.createPdf(docDef).getBuffer((buf) => resolve(new Uint8Array(buf)));
  });

  const baseNombre = params.detalle.trabajador.anonimizado_at
    ? "trabajador_anonimizado"
    : params.detalle.trabajador.nombre.toLowerCase().replace(/[^a-z0-9]+/g, "_");
  const nombre = `ficha_${baseNombre}_${params.detalle.rango.desde}_a_${params.detalle.rango.hasta}.pdf`;
  return guardarArchivoNativo(nombre, bytes, "pdf", "application/pdf");
}
