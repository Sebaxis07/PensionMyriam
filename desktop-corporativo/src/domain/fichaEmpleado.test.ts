import { describe, expect, it } from "vitest";
import { calcularDetalleFichaEmpleado } from "./fichaEmpleado";
import { construirDocFichaEmpleadoPdf } from "./exportarReportes";
import type {
  ConsumoVigente,
  ContratoEmpresa,
  Empresa,
  ProductoExtra,
  Trabajador
} from "../lib/tipos";

describe("fichaEmpleado", () => {
  const empresa: Empresa = {
    id: "e1",
    razon_social: "Minera Atacama SpA",
    rut: "76.111.222-3",
    contacto: "rrhh@minera.cl",
    created_at: "2026-11-01T00:00:00Z"
  };

  const contrato: ContratoEmpresa = {
    id: "c1",
    empresa_id: "e1",
    vigencia_desde: "2026-11-01",
    vigencia_hasta: null,
    headcount: 15,
    tarifa_convenida: 35000,
    incluye_desayuno: true,
    incluye_almuerzo: true,
    incluye_cena: true,
    condicion_tributaria: "neto",
    creado_por: "u1",
    created_at: "2026-11-01T00:00:00Z"
  };

  const trabajador: Trabajador = {
    id: "t1",
    contrato_empresa_id: "c1",
    nombre: "Carlos Muñoz",
    rut: "18.234.567-8",
    cama_id: "cama-1",
    cama_etiqueta: "Pieza 3 · Cama 1",
    anonimizado_at: null,
    created_at: "2026-11-01T00:00:00Z"
  };

  const productosExtra: ProductoExtra[] = [
    {
      id: "p1",
      nombre: "Colación Turno Noche",
      precio_unitario: 6000,
      created_at: "2026-11-01T00:00:00Z"
    }
  ];

  const consumos: ConsumoVigente[] = [
    {
      id: "con1",
      trabajador_id: "t1",
      tipo_consumo: "cama_noche",
      recargo: 0,
      producto_extra_id: null,
      fecha_hora: "2026-11-24T01:30:00Z", // 23 nov 22:30 en Santiago
      registrado_por: null,
      uuid_idempotente: "u-1",
      consumo_corregido_id: null,
      justificacion_correccion: null,
      created_at: "2026-11-24T01:30:00Z"
    },
    {
      id: "con2",
      trabajador_id: "t1",
      tipo_consumo: "desayuno",
      recargo: 0,
      producto_extra_id: null,
      fecha_hora: "2026-11-23T08:00:00-03:00",
      registrado_por: "u1",
      uuid_idempotente: "u-2",
      consumo_corregido_id: null,
      justificacion_correccion: null,
      created_at: "2026-11-23T08:00:00-03:00"
    },
    {
      id: "con3",
      trabajador_id: "t1",
      tipo_consumo: "colacion",
      recargo: 500,
      producto_extra_id: "p1",
      fecha_hora: "2026-11-23T21:00:00-03:00",
      registrado_por: "u1",
      uuid_idempotente: "u-3",
      consumo_corregido_id: null,
      justificacion_correccion: null,
      created_at: "2026-11-23T21:00:00-03:00"
    }
  ];

  it("construye matriz diaria respetando America/Santiago y calcula KPIs individuales", () => {
    const detalle = calcularDetalleFichaEmpleado({
      trabajador,
      contratos: [contrato],
      consumos,
      productosExtra,
      rango: { desde: "2026-11-23", hasta: "2026-11-24" }
    });

    expect(detalle.matrizDiaria).toHaveLength(2);
    // El consumo UTC del 24 a las 01:30Z debe caer en 2026-11-23 (hora Santiago)
    expect(detalle.matrizDiaria[0].fecha).toBe("2026-11-23");
    expect(detalle.matrizDiaria[0].camaNoche).toBe(true);
    expect(detalle.matrizDiaria[0].desayuno).toBe(true);
    expect(detalle.matrizDiaria[0].colacionesCount).toBe(1);
    expect(detalle.matrizDiaria[0].colacionesMonto).toBe(6500);

    expect(detalle.totalNoches).toBe(1);
    expect(detalle.totalComidas).toBe(1);
    expect(detalle.montoExtras).toBe(6500);
    expect(detalle.diasConActividad).toBe(1);
    // 2 servicios servidos de 8 esperados (2 días * 4 servicios) = 25%
    expect(detalle.cumplimientoIndividualPct).toBe(25);
  });

  it("genera definición PDF individual incluyendo restricciones alimentarias y respeta Ley 21.719", () => {
    const detalle = calcularDetalleFichaEmpleado({
      trabajador,
      contratos: [contrato],
      consumos,
      productosExtra,
      rango: { desde: "2026-11-23", hasta: "2026-11-24" }
    });

    const doc = construirDocFichaEmpleadoPdf({
      empresa,
      detalle,
      fichaRrhh: {
        cargo: "Soldador",
        faena: "Planta",
        turno: "7x7",
        telefono: "+56 9 1111 2222",
        contactoEmergencia: "Ana",
        restriccionesAlimentarias: "Alergia a mariscos",
        observaciones: ""
      },
      estadias: []
    });

    const serializado = JSON.stringify(doc.content);
    expect(serializado).toContain("Carlos Muñoz");
    expect(serializado).toContain("Alergia a mariscos");
    expect(serializado).toContain("Soldador");

    // Trabajador anonimizado no debe exponer datos RRHH
    const detalleAnon = calcularDetalleFichaEmpleado({
      trabajador: { ...trabajador, anonimizado_at: "2026-11-28T00:00:00Z" },
      contratos: [contrato],
      consumos,
      productosExtra,
      rango: { desde: "2026-11-23", hasta: "2026-11-24" }
    });
    const docAnon = construirDocFichaEmpleadoPdf({
      empresa,
      detalle: detalleAnon,
      fichaRrhh: {
        cargo: "Soldador",
        faena: "Planta",
        turno: "7x7",
        telefono: "+56 9 1111 2222",
        contactoEmergencia: "Ana",
        restriccionesAlimentarias: "Alergia a mariscos",
        observaciones: ""
      },
      estadias: []
    });
    const serializadoAnon = JSON.stringify(docAnon.content);
    expect(serializadoAnon).toContain("Ley 21.719");
    expect(serializadoAnon).not.toContain("Alergia a mariscos");
  });
});
