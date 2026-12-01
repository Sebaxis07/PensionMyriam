import { describe, expect, it } from "vitest";
import { calcularResumenCorporativo } from "./calculoCorporativo";
import type {
  ConciliacionDiaria,
  ConsumoVigente,
  ContratoEmpresa,
  JustificacionDescuadre,
  ProductoExtra,
  Trabajador
} from "../lib/tipos";

describe("calcularResumenCorporativo", () => {
  it("prorratea automáticamente cuando la dotación cambia a mitad de semana y suma extras", () => {
    const contratos: ContratoEmpresa[] = [
      {
        id: "c1",
        empresa_id: "e1",
        vigencia_desde: "2026-11-01",
        vigencia_hasta: "2026-11-25",
        headcount: 10,
        tarifa_convenida: 30000,
        incluye_desayuno: true,
        incluye_almuerzo: true,
        incluye_cena: true,
        condicion_tributaria: "neto",
        creado_por: "u1",
        created_at: "2026-11-01T00:00:00Z"
      },
      {
        id: "c2",
        empresa_id: "e1",
        vigencia_desde: "2026-11-26",
        vigencia_hasta: null,
        headcount: 15,
        tarifa_convenida: 32000,
        incluye_desayuno: true,
        incluye_almuerzo: true,
        incluye_cena: true,
        condicion_tributaria: "neto",
        creado_por: "u1",
        created_at: "2026-11-26T00:00:00Z"
      }
    ];

    const trabajadores: Trabajador[] = [
      {
        id: "t1",
        contrato_empresa_id: "c1",
        nombre: "Juan Pérez",
        rut: "15.111.222-3",
        cama_id: null,
        anonimizado_at: null,
        created_at: "2026-11-01T00:00:00Z"
      },
      {
        id: "t2",
        contrato_empresa_id: "c1",
        nombre: "ANONIMIZADO",
        rut: null,
        cama_id: null,
        anonimizado_at: "2026-11-28T00:00:00Z",
        created_at: "2026-11-01T00:00:00Z"
      }
    ];

    const productosExtra: ProductoExtra[] = [
      {
        id: "p1",
        nombre: "Colación Turno Noche",
        precio_unitario: 6500,
        created_at: "2026-11-01T00:00:00Z"
      }
    ];

    const consumos: ConsumoVigente[] = [
      {
        id: "con1",
        trabajador_id: "t1",
        tipo_consumo: "colacion",
        recargo: 500,
        producto_extra_id: "p1",
        fecha_hora: "2026-11-24T15:00:00-03:00",
        registrado_por: "u1",
        uuid_idempotente: "uuid-1",
        consumo_corregido_id: null,
        justificacion_correccion: null,
        created_at: "2026-11-24T15:00:00-03:00"
      },
      {
        id: "con2",
        trabajador_id: "t2",
        tipo_consumo: "almuerzo",
        recargo: 0,
        producto_extra_id: null,
        fecha_hora: "2026-11-24T13:00:00-03:00",
        registrado_por: "u1",
        uuid_idempotente: "uuid-2",
        consumo_corregido_id: null,
        justificacion_correccion: null,
        created_at: "2026-11-24T13:00:00-03:00"
      }
    ];

    const conciliaciones: ConciliacionDiaria[] = [
      {
        id: "conc1",
        contrato_empresa_id: "c1",
        fecha: "2026-11-24",
        tipo: "almuerzo",
        headcount_esperado: 10,
        cantidad_esperada: 10,
        cantidad_servida: 8,
        estado: "con_diferencia_justificada",
        calculado_at: "2026-11-24T20:00:00Z"
      }
    ];

    const justificaciones: JustificacionDescuadre[] = [
      {
        id: "j1",
        conciliacion_diaria_id: "conc1",
        motivo: "almuerzo_mina",
        supervisor_nombre: "Pedro Soto",
        supervisor_anonimizado_at: null,
        registrado_por: "u1",
        created_at: "2026-11-24T21:00:00Z"
      }
    ];

    const res = calcularResumenCorporativo({
      rango: { desde: "2026-11-23", hasta: "2026-11-29" },
      contratos,
      trabajadores,
      consumos,
      productosExtra,
      conciliaciones,
      justificaciones
    });

    // Tramo 1: 23, 24, 25 (3 días) * 10 * 30.000 = 900.000
    // Tramo 2: 26, 27, 28, 29 (4 días) * 15 * 32.000 = 1.920.000
    expect(res.tramosContrato).toHaveLength(2);
    expect(res.tramosContrato[0].dias).toBe(3);
    expect(res.tramosContrato[0].subtotal).toBe(900000);
    expect(res.tramosContrato[1].dias).toBe(4);
    expect(res.tramosContrato[1].subtotal).toBe(1920000);

    expect(res.subtotalContratos).toBe(2820000);
    expect(res.subtotalExtras).toBe(7000); // 6500 + 500 recargo
    expect(res.subtotalNeto).toBe(2827000);
    expect(res.montoIva).toBe(Math.round(2827000 * 0.19));
    expect(res.totalFinalConIva).toBe(2827000 + Math.round(2827000 * 0.19));

    // Respeta anonimización Ley 21.719
    expect(res.trabajadoresResumen[1].anonimizado).toBe(true);
    expect(res.trabajadoresResumen[1].nombre).toContain("Ley 21.719");

    // Conciliación justificada
    expect(res.descuadresJustificados).toBe(1);
    expect(res.descuadresPendientes).toBe(0);
    expect(res.descuadresDetalle[0].supervisor).toBe("Pedro Soto");
  });

  it("desglosa IVA incluido cuando condicion_tributaria es con_iva", () => {
    const contratos: ContratoEmpresa[] = [
      {
        id: "c1",
        empresa_id: "e1",
        vigencia_desde: "2026-11-01",
        vigencia_hasta: null,
        headcount: 10,
        tarifa_convenida: 11900,
        incluye_desayuno: true,
        incluye_almuerzo: true,
        incluye_cena: true,
        condicion_tributaria: "con_iva",
        creado_por: "u1",
        created_at: "2026-11-01T00:00:00Z"
      }
    ];

    const res = calcularResumenCorporativo({
      rango: { desde: "2026-11-23", hasta: "2026-11-23" },
      contratos,
      trabajadores: [],
      consumos: [],
      productosExtra: [],
      conciliaciones: [],
      justificaciones: []
    });

    expect(res.totalFinalConIva).toBe(119000);
    expect(res.subtotalNeto).toBe(100000);
    expect(res.montoIva).toBe(19000);
  });
});
