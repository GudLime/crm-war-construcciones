import { describe, expect, it } from "vitest";
import { etiquetaTipoDeChat } from "@/lib/filtros-bandeja";
import { COLOR_AGENTE_POR_DEFECTO, PALETA_EQUIPO, colorDePersona, esColorValido, inicialesDe } from "@/lib/colores-equipo";
import { agruparRespuestas, type RespuestaRapida } from "@/lib/respuestas-rapidas";

describe("v18 — tipo al lado del origen", () => {
  it("con oportunidad, su tipo", () => {
    expect(etiquetaTipoDeChat({ oportunidad: { tipo: "alquiler" }, contact: { tiposContacto: ["proveedor"] } })).toBe("Alquiler");
  });
  it("sin oportunidad, el del contacto", () => {
    expect(etiquetaTipoDeChat({ oportunidad: null, contact: { tiposContacto: ["proveedor"] } })).toBe("Proveedor");
    expect(etiquetaTipoDeChat({ contact: { tiposContacto: ["propio"] } })).toBe("De la empresa");
  });
  it("sin ninguno, nada", () => {
    expect(etiquetaTipoDeChat({ oportunidad: { tipo: null }, contact: {} })).toBeNull();
  });
});

describe("v18 — colores del equipo", () => {
  it("usa el elegido si es válido", () => {
    expect(colorDePersona("u1", { u1: "#123abc" })).toBe("#123abc");
    expect(esColorValido("rojo")).toBe(false);
  });
  it("la IA tiene su color por defecto y el resto uno estable de la paleta", () => {
    expect(colorDePersona("ia")).toBe(COLOR_AGENTE_POR_DEFECTO);
    const c = colorDePersona("usr_abc");
    expect(PALETA_EQUIPO).toContain(c);
    expect(colorDePersona("usr_abc")).toBe(c);
  });
  it("iniciales", () => {
    expect(inicialesDe("Gloria Pérez")).toBe("GP");
    expect(inicialesDe("mateo")).toBe("M");
  });
});

describe("v18 — respuestas rápidas por edificio", () => {
  const r = (id: string, edificioIds: string[]): RespuestaRapida => ({ id, atajo: id, texto: id, edificioIds });
  const lista = [r("a", ["e2"]), r("b", []), r("c", ["e1", "e2"]), r("d", ["e3"])];

  it("sin edificios en el chat, el orden de siempre y sin grupos", () => {
    expect(agruparRespuestas(lista, [])).toEqual({ ordenadas: lista, grupos: [] });
  });
  it("primero las del edificio, después Generales y De otros edificios", () => {
    const { ordenadas, grupos } = agruparRespuestas(lista, ["e1"]);
    expect(ordenadas.map((x) => x.id)).toEqual(["c", "b", "a", "d"]);
    expect(grupos).toEqual([
      { indice: 0, titulo: "De este edificio" },
      { indice: 1, titulo: "Generales" },
      { indice: 2, titulo: "De otros edificios" },
    ]);
  });
  it("omite los grupos vacíos", () => {
    const { grupos } = agruparRespuestas([r("b", [])], ["e1"]);
    expect(grupos).toEqual([{ indice: 0, titulo: "Generales" }]);
  });
});
