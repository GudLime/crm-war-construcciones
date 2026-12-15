import { describe, expect, it } from "vitest";
import {
  componentesDeEnvio,
  conNombre,
  etiquetaDeVariable,
  textoDePlantilla,
  variablesDePlantilla,
} from "@/lib/templates";
import { campoPorNombre, mapeoPorNombre, valoresDeMapeo } from "@/lib/plantilla-mapeo";
import { importableTemplate } from "@/server/whatsapp/templates";

// La plantilla `no_responde` de War, creada en el Administrador de WhatsApp.
const noResponde = {
  header: "{{agente}}",
  body: "Hola {{nombre}}! Te llamé pero imagino que no estabas disponible.\nAvisame cuando tengas un minuto, y charlamos de tu interés en {{edificio}} y sus unidades.",
};

describe("v15 — variables con nombre y encabezado con variable", () => {
  it("lee las variables: primero el encabezado, después el cuerpo", () => {
    expect(conNombre(noResponde)).toBe(true);
    expect(variablesDePlantilla(noResponde)).toEqual([
      { clave: "agente", en: "header" },
      { clave: "nombre", en: "body" },
      { clave: "edificio", en: "body" },
    ]);
    expect(etiquetaDeVariable(noResponde, 2)).toBe("{{edificio}}");
  });

  it("las numeradas siguen igual; el encabezado numera aparte", () => {
    const t = { header: "Hola {{1}}", body: "Tu visita es el {{1}} a las {{2}}" };
    expect(conNombre(t)).toBe(false);
    expect(variablesDePlantilla(t).map((v) => `${v.en}:${v.clave}`)).toEqual(["header:1", "body:1", "body:2"]);
    expect(textoDePlantilla(t, ["Ana", "13/11", "11:00"])).toBe("*Hola Ana*\nTu visita es el 13/11 a las 11:00");
    expect(variablesDePlantilla({ body: "Hola {{1}}" })).toEqual([{ clave: "1", en: "body" }]);
  });

  it("se envía a Meta con encabezado y cuerpo, cada valor con su nombre", () => {
    expect(componentesDeEnvio(noResponde, ["Mateo", "Lucía", "Olazábal"])).toEqual([
      { type: "header", parameters: [{ type: "text", parameter_name: "agente", text: "Mateo" }] },
      {
        type: "body",
        parameters: [
          { type: "text", parameter_name: "nombre", text: "Lucía" },
          { type: "text", parameter_name: "edificio", text: "Olazábal" },
        ],
      },
    ]);
    expect(componentesDeEnvio({ body: "Hola {{1}}" }, ["Ana"])).toEqual([
      { type: "body", parameters: [{ type: "text", text: "Ana" }] },
    ]);
  });

  it("queda en el chat con el encabezado y los valores", () => {
    expect(textoDePlantilla(noResponde, ["Mateo", "Lucía", "Olazábal"])).toBe(
      "*Mateo*\nHola Lucía! Te llamé pero imagino que no estabas disponible.\nAvisame cuando tengas un minuto, y charlamos de tu interés en Olazábal y sus unidades."
    );
  });

  it("cada variable toma el dato que dice su nombre, salvo que la plantilla lo cambie", () => {
    expect(campoPorNombre("agente")).toBe("vendedor");
    expect(campoPorNombre("Edificio")).toBe("edificio");
    expect(campoPorNombre("color")).toBeNull();
    const claves = ["agente", "nombre", "edificio", "color"];
    expect(mapeoPorNombre([], claves)).toEqual(["vendedor", "nombre", "edificio", ""]);
    expect(mapeoPorNombre(["texto:Mateo", "manual"], claves)).toEqual(["texto:Mateo", "", "edificio", ""]);
    const datos = { vendedor: "Sebastián", nombre: "Lucía", edificio: "Olazábal" };
    expect(valoresDeMapeo(mapeoPorNombre([], claves), 4, datos)).toEqual(["Sebastián", "Lucía", "Olazábal", ""]);
  });

  it("el botón «Llamar» por WhatsApp (VOICE_CALL) no impide importarla — caso real no_atiende", () => {
    expect(
      importableTemplate({
        id: "100",
        name: "no_atiende",
        language: "es_AR",
        status: "APPROVED",
        category: "MARKETING",
        components: [
          { type: "HEADER", format: "TEXT", text: "{{agente}}" },
          { type: "BODY", text: noResponde.body },
          { type: "FOOTER", text: "WAR Construcciones" },
          { type: "BUTTONS", buttons: [{ type: "VOICE_CALL", text: "Llamar" }] },
        ],
      })
    ).toMatchObject({ name: "no_atiende", header: "{{agente}}" });
  });

  it("no_responde ahora se importa, con su encabezado", () => {
    expect(
      importableTemplate({
        id: "99",
        name: "no_responde",
        language: "es_AR",
        status: "APPROVED",
        category: "MARKETING",
        components: [
          { type: "HEADER", format: "TEXT", text: noResponde.header },
          { type: "BODY", text: noResponde.body },
          { type: "FOOTER", text: "WAR Construcciones" },
          { type: "BUTTONS", buttons: [{ type: "PHONE_NUMBER", text: "Llamar" }] },
        ],
      })
    ).toMatchObject({ name: "no_responde", header: "{{agente}}", body: noResponde.body, status: "approved" });
  });
});
