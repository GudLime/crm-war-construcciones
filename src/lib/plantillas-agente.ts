import type { RespuestaRapida } from "@/lib/respuestas-rapidas";

/**
 * v7 — Plantillas que el agente puede mandar armadas: las respuestas rápidas
 * marcadas con «La puede usar el agente». El agente las ve en su
 * conocimiento con un código [plantilla:atajo]; si lo escribe, el CRM saca el
 * código y manda el texto de la plantilla (con {nombre} resuelto) y después
 * sus fotos y videos. Mismo patrón que [fotos:…]: el cerebro no necesita una
 * herramienta nueva.
 *
 * PURO: se prueba solo (tests/unit/plantillas-agente.test.ts).
 */

const PATRON = /\[plantilla:\s*\/?([a-z0-9_-]{1,32})\s*\]/giu;

/** Saca los códigos y arregla los espacios que dejan. */
function limpiar(texto: string): string {
  return texto
    .replace(PATRON, "")
    .replace(/[ \t]+([.,;:!?])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Busca el código `[plantilla:atajo]` en lo que escribió el agente. Vale el
 * primero. Devuelve el texto sin códigos (`texto`, para cuando el código no
 * existe) y lo que quedó antes y después del primer código: lo de antes sale
 * delante de la plantilla y lo de después, como último mensaje, cuando ya
 * salieron sus fotos y videos (WAR, 18/12/2026).
 */
export function extraerMarcaPlantilla(texto: string): {
  texto: string;
  atajo: string | null;
  antes: string;
  despues: string;
} {
  PATRON.lastIndex = 0;
  const primero = PATRON.exec(texto);
  PATRON.lastIndex = 0;
  if (!primero) return { texto, atajo: null, antes: "", despues: "" };
  const atajo = primero[1]!.toLowerCase();
  // Un resto sin letras ni números (un punto suelto) no es un mensaje.
  const conContenido = (t: string) => (/[\p{L}\p{N}]/u.test(t) ? t : "");
  const antes = conContenido(limpiar(texto.slice(0, primero.index)));
  const despues = conContenido(limpiar(texto.slice(primero.index + primero[0].length)));
  return { texto: limpiar(texto), atajo, antes, despues };
}

/**
 * El primer mensaje de una respuesta con plantilla: la frase de entrada del
 * agente (si escribió algo antes del código) y debajo la plantilla tal cual.
 * Lo que escribió después del código va aparte, al final.
 */
export function textoConPlantilla(antes: string, textoPlantilla: string): string {
  return [antes.trim(), textoPlantilla.trim()].filter(Boolean).join("\n\n");
}

/** La sección del conocimiento del agente con sus plantillas. Vacía si no hay. */
export function textoPlantillasParaAgente(plantillas: readonly RespuestaRapida[]): string {
  if (!plantillas.length) return "";
  const lineas = plantillas.map((p) => {
    const adj = p.adjuntos?.length ? ` (sale con ${p.adjuntos.length} foto(s)/video(s))` : "";
    const vista = p.texto.replace(/\s+/g, " ").trim().slice(0, 280);
    return `- [plantilla:${p.atajo}]${adj}: ${vista}`;
  });
  return [
    "## Plantillas de respuesta",
    "Mensajes ya armados por el equipo. Cuando uno sirve tal cual para lo que pide la persona, escribí su código (por ejemplo [plantilla:" +
      plantillas[0]!.atajo +
      "]). Lo que escribas ANTES del código sale primero (una frase corta de entrada, opcional); después sale la plantilla tal cual, con sus fotos o videos; lo que escribas DESPUÉS del código sale al final, como último mensaje: ahí va tu pregunta. Una plantilla por mensaje. No repitas lo que ya dice la plantilla, no la copies a mano ni inventes códigos que no están en esta lista.",
    ...lineas,
  ].join("\n");
}
