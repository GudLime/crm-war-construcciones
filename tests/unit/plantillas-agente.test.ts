import { describe, expect, it } from "vitest";
import { extraerMarcaPlantilla, textoConPlantilla, textoPlantillasParaAgente } from "@/lib/plantillas-agente";

describe("v7 — plantillas del agente", () => {
  it("saca el código y devuelve el atajo", () => {
    expect(extraerMarcaPlantilla("¡Genial! Te paso la info [plantilla:olazabal] .")).toEqual({
      texto: "¡Genial! Te paso la info.",
      atajo: "olazabal",
      antes: "¡Genial! Te paso la info",
      despues: "",
    });
    expect(extraerMarcaPlantilla("[plantilla:/Precios]").atajo).toBe("precios");
  });

  it("sin código no cambia nada", () => {
    expect(extraerMarcaPlantilla("Hola, ¿cómo estás?")).toEqual({
      texto: "Hola, ¿cómo estás?",
      atajo: null,
      antes: "",
      despues: "",
    });
  });

  it("separa lo de antes y lo de después del código", () => {
    const m = extraerMarcaPlantilla(
      "Buenísimo, Olazábal 2649 en Belgrano.\n\n[plantilla:amenities-olazabal]\n\n¿Qué tipología estás buscando?"
    );
    expect(m.atajo).toBe("amenities-olazabal");
    expect(m.antes).toBe("Buenísimo, Olazábal 2649 en Belgrano.");
    expect(m.despues).toBe("¿Qué tipología estás buscando?");
    // Vale el primer código; los demás se sacan del texto.
    expect(extraerMarcaPlantilla("[plantilla:a] ¿Te sirve? [plantilla:b]").despues).toBe("¿Te sirve?");
  });

  it("arma el primer mensaje: la frase de entrada y la plantilla tal cual", () => {
    expect(textoConPlantilla("", "  Texto armado  ")).toBe("Texto armado");
    expect(textoConPlantilla("Mirá:", "Texto armado")).toBe("Mirá:\n\nTexto armado");
  });

  it("lista las plantillas para el agente, o nada", () => {
    expect(textoPlantillasParaAgente([])).toBe("");
    const t = textoPlantillasParaAgente([{ id: "qr_1", atajo: "precios", texto: "Los precios son…", adjuntos: [] }]);
    expect(t).toContain("[plantilla:precios]: Los precios son…");
    expect(t).toContain("DESPUÉS del código sale al final");
    expect(t).not.toContain("sin ningún texto tuyo");
  });
});
