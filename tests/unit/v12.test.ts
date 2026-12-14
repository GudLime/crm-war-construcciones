import { describe, expect, it } from "vitest";
import {
  ASIGNAR_A_IA,
  destinoPorReglas,
  porEdificioDeReglas,
  reglasDesdePorEdificio,
  type ReglaAsignacion,
} from "@/lib/asignacion";
import { cerradaRecien } from "@/lib/ventas";
import { validarArchivoSoltado } from "@/lib/imagen-adjunta";

describe("v12 — asignación automática por reglas", () => {
  const reglas: ReglaAsignacion[] = [
    { origenes: ["Zonaprop"], edificios: ["lavalle"], destino: "gloria" },
    { origenes: ["Meta Ads"], edificios: [], destino: ASIGNAR_A_IA },
    { origenes: [], edificios: ["olazabal"], destino: "seba" },
  ];

  it("gana la primera regla que se cumple", () => {
    expect(destinoPorReglas(reglas, { origen: "Zonaprop", edificioIds: ["lavalle"] })).toBe("gloria");
    expect(destinoPorReglas(reglas, { origen: "Meta Ads", edificioIds: ["olazabal"] })).toBe(ASIGNAR_A_IA);
    expect(destinoPorReglas(reglas, { origen: "WhatsApp", edificioIds: ["olazabal"] })).toBe("seba");
  });

  it("«Meta Ads» cubre Facebook e Instagram; el origen se compara sin mayúsculas", () => {
    expect(destinoPorReglas(reglas, { origen: "instagram", edificioIds: [] })).toBe(ASIGNAR_A_IA);
    expect(destinoPorReglas(reglas, { origen: "zonaprop", edificioIds: ["lavalle"] })).toBe("gloria");
  });

  it("si pide edificio u origen y no lo hay, no se cumple (todavía)", () => {
    expect(destinoPorReglas(reglas, { origen: "Zonaprop", edificioIds: [] })).toBeNull();
    expect(destinoPorReglas(reglas, { origen: null, edificioIds: ["lavalle"] })).toBeNull();
  });

  it("el ajuste viejo por edificio pasa a reglas «Meta Ads + edificio»", () => {
    const r = reglasDesdePorEdificio({ lavalle: "gloria", olazabal: "gloria" });
    expect(r).toEqual([
      { origenes: ["Meta Ads"], edificios: ["lavalle"], destino: "gloria" },
      { origenes: ["Meta Ads"], edificios: ["olazabal"], destino: "gloria" },
    ]);
    expect(porEdificioDeReglas(r)).toEqual({ lavalle: "gloria", olazabal: "gloria" });
  });
});

describe("v12 — no reabrir en la primera hora", () => {
  const cierre = new Date("2026-12-14T12:00:00Z");
  it("dentro de la hora no se reabre; pasada la hora, sí", () => {
    expect(cerradaRecien(cierre, new Date("2026-12-14T12:59:00Z"))).toBe(true);
    expect(cerradaRecien(cierre, new Date("2026-12-14T13:00:00Z"))).toBe(false);
    expect(cerradaRecien(null, new Date())).toBe(false);
  });
});

describe("v12 — soltar un PDF en el chat", () => {
  const archivo = (nombre: string, tipo: string, bytes = 10) => new File([new Uint8Array(bytes)], nombre, { type: tipo });

  it("un PDF queda adjunto (aunque venga sin tipo)", () => {
    expect(validarArchivoSoltado([archivo("planos.pdf", "application/pdf")]).ok).toBe(true);
    const sinTipo = validarArchivoSoltado([archivo("planos.pdf", "")]);
    expect(sinTipo.ok && sinTipo.file.type).toBe("application/pdf");
  });

  it("una imagen sigue sus reglas; otra cosa o dos a la vez, no", () => {
    expect(validarArchivoSoltado([archivo("foto.png", "image/png")]).ok).toBe(true);
    expect(validarArchivoSoltado([archivo("hoja.xlsx", "application/vnd.ms-excel")]).ok).toBe(false);
    expect(validarArchivoSoltado([archivo("a.pdf", "application/pdf"), archivo("b.pdf", "application/pdf")]).ok).toBe(false);
  });
});
