import { describe, expect, it } from "vitest";
import {
  armarPayload,
  etiquetaEstado,
  urlWebhookEventos,
} from "@/server/integraciones/webhook-eventos";

/**
 * War — El aviso de cambio de estado que sale hacia Make (y de ahí a Meta).
 *
 * El escenario de Make usa `evento` tal cual como nombre del evento de Meta y
 * filtra por `origen` y `leadId`: si alguno de esos cambia de forma, Meta deja
 * de recibir eventos sin que nada falle a la vista. Por eso se fijan acá.
 */

describe("etiquetaEstado", () => {
  it("usa el nombre visible del estado, que es el nombre del evento en Meta", () => {
    expect(etiquetaEstado("recibido")).toBe("Recibido");
    expect(etiquetaEstado("en_charlas")).toBe("En charlas");
    expect(etiquetaEstado("conoce_informacion")).toBe("Conoce información");
    expect(etiquetaEstado("visito")).toBe("Visitó");
    expect(etiquetaEstado("reservo")).toBe("Reservó");
    expect(etiquetaEstado("no_calificado")).toBe("No calificado");
  });
});

describe("urlWebhookEventos", () => {
  it("sin valor o sin https, no manda nada", () => {
    expect(urlWebhookEventos(undefined)).toBeNull();
    expect(urlWebhookEventos("")).toBeNull();
    expect(urlWebhookEventos("   ")).toBeNull();
    expect(urlWebhookEventos("http://hook.us2.make.com/abc")).toBeNull();
    expect(urlWebhookEventos("no es una url")).toBeNull();
  });

  it("acepta una URL https", () => {
    expect(urlWebhookEventos(" https://hook.us2.make.com/abc ")).toBe(
      "https://hook.us2.make.com/abc"
    );
  });
});

describe("armarPayload", () => {
  const base = {
    eventId: "oev_1",
    tipoCambio: "estado" as const,
    estado: "conoce_informacion" as const,
    estadoAnterior: "en_charlas" as const,
    occurredAt: new Date("2026-12-02T19:00:00.000Z"),
    appBaseUrl: "https://crm.war.gudlime.com.ar/",
    oportunidad: { id: "op_1", origen: "Meta Ads" },
    edificio: "Gallo 716",
    leadId: " 1234567890 ",
    contacto: { name: "Ana Pérez", email: "ana@example.com", phone: "+5491151191447" },
  };

  it("lleva lo que el escenario de Make mapea", () => {
    expect(armarPayload(base)).toEqual({
      eventId: "oev_1",
      tipoCambio: "estado",
      evento: "Conoce información",
      estado: "conoce_informacion",
      estadoAnterior: "en_charlas",
      occurredAt: "2026-12-02T19:00:00.000Z",
      oportunidadId: "op_1",
      oportunidadUrl: "https://crm.war.gudlime.com.ar/oportunidades/op_1",
      origen: "Meta Ads",
      edificio: "Gallo 716",
      leadId: "1234567890",
      nombre: "Ana Pérez",
      email: "ana@example.com",
      telefono: "+5491151191447",
    });
  });

  it("los datos que faltan van en null, no vacíos (el filtro de Make pide que existan)", () => {
    const p = armarPayload({
      ...base,
      tipoCambio: "creada",
      estado: "recibido",
      estadoAnterior: null,
      leadId: "  ",
      edificio: null,
      contacto: { name: "Ana", email: null, phone: "" },
    });
    expect(p.evento).toBe("Recibido");
    expect(p.estadoAnterior).toBeNull();
    expect(p.leadId).toBeNull();
    expect(p.edificio).toBeNull();
    expect(p.email).toBeNull();
    expect(p.telefono).toBeNull();
  });
});
