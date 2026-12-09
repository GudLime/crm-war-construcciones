import { describe, expect, it } from "vitest";
import { aOportunidadDeLista } from "@/lib/bandeja-archivo";
import { estadosDeTipo, tiposValidos } from "@/lib/ventas";

describe("v11 — el comprador sigue con su chat abierto", () => {
  const cerrada = { estado: "compro", origen: null, cerradaAt: Date.parse("2026-12-01T12:00:00Z") };

  it("una cerrada sin mensajes nuevos se archiva…", () => {
    expect(aOportunidadDeLista(cerrada, new Date("2026-11-30T12:00:00Z"))?.archivada).toBe(true);
  });

  it("…salvo que el contacto sea comprador", () => {
    expect(aOportunidadDeLista(cerrada, new Date("2026-11-30T12:00:00Z"), true)?.archivada).toBe(false);
  });

  it("Comprador es un tipo de contacto válido", () => {
    expect(tiposValidos(["comprador", "cliente", "otro"])).toEqual(["cliente", "comprador"]);
  });
});

describe("v11 — tareas de visita y reunión", () => {
  it("se cierran con Vino o No vino", () => {
    expect(estadosDeTipo("visita").map((e) => e.label)).toEqual(["Pendiente", "Vino", "No vino"]);
    expect(estadosDeTipo("reunion").map((e) => e.value)).toEqual(["realizar", "listo", "no_responde"]);
  });
});
