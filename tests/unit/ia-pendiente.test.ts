import { describe, expect, it } from "vitest";
import { mensajePendienteParaLaIa } from "@/server/dispatch/encolar";

const ahora = new Date("2026-12-19T03:09:40Z");
const entrante = { id: "msg_1", direction: "in" as const, createdAt: new Date("2026-12-19T03:09:33Z") };

describe("mensajePendienteParaLaIa", () => {
  it("el último mensaje del cliente, sin contestar y en ventana, se le pasa a la IA", () => {
    expect(mensajePendienteParaLaIa(entrante, false, ahora)).toBe("msg_1");
  });
  it("si ya se le pasó al cerebro, no se repite", () => {
    expect(mensajePendienteParaLaIa(entrante, true, ahora)).toBeNull();
  });
  it("si el último es nuestro, ya hubo respuesta", () => {
    expect(mensajePendienteParaLaIa({ ...entrante, direction: "out" }, false, ahora)).toBeNull();
  });
  it("fuera de la ventana de 24 h, no", () => {
    const tarde = new Date(entrante.createdAt.getTime() + 24 * 3600_000 + 1);
    expect(mensajePendienteParaLaIa(entrante, false, tarde)).toBeNull();
  });
  it("sin mensajes, nada", () => {
    expect(mensajePendienteParaLaIa(undefined, false, ahora)).toBeNull();
  });
});
