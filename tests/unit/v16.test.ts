import { describe, expect, it } from "vitest";
import { armarTimeline } from "@/lib/oportunidad-detalle";
import { nombreCompleto, nombreYApellido } from "@/lib/nombre-apellido";

describe("v16 — las tareas del timeline se abren con un clic", () => {
  it("cada renglón de una tarea lleva el id de la tarea (la creada y la hecha)", () => {
    const t = armarTimeline({
      eventos: [],
      mensajes: [],
      reuniones: [],
      notas: [],
      tareas: [
        {
          id: "ta_1",
          titulo: "Llamar a Lucía",
          tipo: "llamada",
          estado: "listo",
          fecha: "2026-12-10T14:00:00.000Z",
          comentarios: "Atendió",
          contactId: "ct_1",
          oportunidadId: "op_1",
          createdAt: "2026-12-09T10:00:00.000Z",
          updatedAt: "2026-12-10T14:05:00.000Z",
        },
      ],
      ahora: new Date("2026-12-16T00:00:00.000Z"),
    });
    const deTareas = t.filter((i) => i.icono === "tarea");
    expect(deTareas).toHaveLength(2);
    expect(deTareas.every((i) => i.tareaId === "ta_1")).toBe(true);
  });
});


describe("v16 — nombre y apellido del contacto", () => {
  it("sin cargarlos aparte, la última palabra es el apellido", () => {
    expect(nombreYApellido({ name: "Matias Farias" })).toEqual({ nombre: "Matias", apellido: "Farias" });
    expect(nombreYApellido({ name: "María José López" })).toEqual({ nombre: "María José", apellido: "López" });
    expect(nombreYApellido({ name: "MF" })).toEqual({ nombre: "MF", apellido: null });
  });

  it("lo que cargó una persona manda", () => {
    expect(nombreYApellido({ name: "MF", nombre: "Matias", apellido: "Farias" })).toEqual({
      nombre: "Matias",
      apellido: "Farias",
    });
    expect(nombreCompleto("Matias", "Farias")).toBe("Matias Farias");
    expect(nombreCompleto("Cher", null)).toBe("Cher");
  });
});
