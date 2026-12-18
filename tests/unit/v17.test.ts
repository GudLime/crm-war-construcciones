import { describe, expect, it } from "vitest";
import { diasCorto, separarSinRespuesta } from "@/lib/oportunidades-lista";
import { conNombreDeContacto } from "@/lib/nombre-apellido";
import { guardarVariablesDeContacto } from "@/lib/sugerencias";
import { pasaEtapas } from "@/lib/filtros-bandeja";

describe("v17 — Pipeline: las que no responden, al pie", () => {
  it("separa las activas de las que tienen la marca", () => {
    const r = separarSinRespuesta([
      { id: "a", sinRespuesta: null },
      { id: "b", sinRespuesta: "Sin respuesta · 2 intentos · hace 4 días" },
      { id: "c", sinRespuesta: null },
    ]);
    expect(r.activas.map((x) => x.id)).toEqual(["a", "c"]);
    expect(r.sinRespuesta.map((x) => x.id)).toEqual(["b"]);
  });
  it("hace cuánto, corto", () => {
    const ahora = Date.parse("2026-12-18T12:00:00Z");
    expect(diasCorto("2026-12-14T09:00:00Z", ahora)).toBe("4 d");
    expect(diasCorto("2026-12-18T08:00:00Z", ahora)).toBe("hoy");
    expect(diasCorto(null, ahora)).toBe("");
  });
});

describe("v17 — el nombre del contacto en las tareas, dinámico", () => {
  it("{contacto} es el nombre completo y {nombre} el primero", () => {
    expect(conNombreDeContacto("Discovery call {contacto}", "Matias Farias")).toBe("Discovery call Matias Farias");
    expect(conNombreDeContacto("Llamar a {nombre}", "Matias Farias")).toBe("Llamar a Matias");
    expect(conNombreDeContacto("Seguimiento", "Matias Farias")).toBe("Seguimiento");
    expect(conNombreDeContacto("Llamar a {contacto}, urgente", null)).toBe("Llamar a, urgente");
  });
  it("al crear la tarea desde una plantilla, el nombre queda como variable", () => {
    expect(guardarVariablesDeContacto("Discovery call {nombre} · {edificio}", { nombre: "MF", edificio: "Gallo 716" })).toBe(
      "Discovery call {nombre} · Gallo 716"
    );
    expect(guardarVariablesDeContacto("Visita de {contacto}", { contacto: "MF" })).toBe("Visita de {contacto}");
  });
});

describe("v17 — Bandeja: filtro por etapa", () => {
  it("las desmarcadas se ocultan; sin oportunidad, siempre se ve", () => {
    expect(pasaEtapas("recibido", ["recibido"])).toBe(false);
    expect(pasaEtapas("en_charlas", ["recibido"])).toBe(true);
    expect(pasaEtapas(null, ["recibido", "en_charlas"])).toBe(true);
    expect(pasaEtapas(undefined, [])).toBe(true);
  });
});
