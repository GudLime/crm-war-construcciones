import { describe, expect, it } from "vitest";
import { etapaPorDesencadenantes, type Desencadenante } from "@/lib/desencadenantes";
import { sugerencias, PLANTILLAS_DE_FABRICA, type ContextoSugerencias, type Plantilla } from "@/lib/sugerencias";

describe("v13 — desencadenantes (estado de tarea → etapa)", () => {
  const lista: Desencadenante[] = [
    { tipo: "visita", plantillaId: null, estado: "listo", etapa: "visito" },
    { tipo: "llamada", plantillaId: null, estado: "listo", etapa: "en_charlas" },
    { tipo: "", plantillaId: "tpl_x", estado: "listo", etapa: "conoce_informacion" },
  ];

  it("sube a la etapa del desencadenante que se cumple", () => {
    expect(etapaPorDesencadenantes(lista, { tipo: "visita", plantillaId: null, estado: "listo" }, "en_charlas")).toBe("visito");
    expect(etapaPorDesencadenantes(lista, { tipo: "llamada", plantillaId: null, estado: "listo" }, "recibido")).toBe("en_charlas");
  });

  it("nunca baja ni toca una cerrada", () => {
    expect(etapaPorDesencadenantes(lista, { tipo: "llamada", plantillaId: null, estado: "listo" }, "visito")).toBeNull();
    expect(etapaPorDesencadenantes(lista, { tipo: "visita", plantillaId: null, estado: "listo" }, "perdido")).toBeNull();
  });

  it("si se cumplen varios, la más avanzada; otro estado, nada", () => {
    expect(etapaPorDesencadenantes(lista, { tipo: "llamada", plantillaId: "tpl_x", estado: "listo" }, "recibido")).toBe(
      "conoce_informacion"
    );
    expect(etapaPorDesencadenantes(lista, { tipo: "visita", plantillaId: null, estado: "no_responde" }, "recibido")).toBeNull();
  });
});

describe("v13 — plantilla de tarea con plantilla de WhatsApp", () => {
  it("la sugerencia lleva la plantilla aprobada", () => {
    const base = PLANTILLAS_DE_FABRICA.map((p, i) => ({ ...p, id: `tpl_${i}` })) as Plantilla[];
    const primer = base.find((p) => p.tipo === "mensaje" && p.situacion === "sin_contacto")!;
    const conWa: Plantilla = { ...primer, waPlantillaId: "tmpl_1" };
    const ctx: ContextoSugerencias = {
      hoy: "2026-12-14",
      ahora: "2026-12-14T13:00:00Z",
      oportunidad: { estado: "recibido", responsableId: "usr_1", primerContactoAt: null },
      datos: { nombre: "Lucía", vendedor: "Seba", edificio: "Lavalle", unidad: null },
      ultimoEntranteAt: null,
      ultimoSalienteAt: null,
      citas: [],
      plantillasConTareaAbierta: [],
      descartadas: [],
    };
    const s = sugerencias([conWa], ctx, 10).find((x) => x.plantillaId === conWa.id);
    expect(s?.waPlantillaId).toBe("tmpl_1");
  });
});
