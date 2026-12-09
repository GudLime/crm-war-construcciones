import type { ConversationDto } from "@/lib/types";

/**
 * v8 — La pestaña «Cerrados» de la Bandeja es el archivo de las oportunidades
 * cerradas. PURO: se prueba solo (tests/unit/bandeja-archivo.test.ts).
 */

/** La oportunidad que representa al contacto en la lista (la abierta, o la última cerrada). */
/** `cerradaAt`: ms desde epoch (lo manda así la consulta) o una fecha ISO. */
export type OportunidadDeLista = { estado: string; origen: string | null; cerradaAt: number | string | null };

/**
 * Archivada: cerrada y el cliente no volvió a escribir desde el cierre. v11 —
 * El chat de un comprador nunca se archiva: sigue en «Abiertos».
 */
export function aOportunidadDeLista(
  o: OportunidadDeLista | null,
  ultimoEntrante: Date | null,
  comprador = false
): ConversationDto["oportunidad"] {
  if (!o) return null;
  if (comprador) return { estado: o.estado, origen: o.origen, archivada: false };
  const cierre =
    typeof o.cerradaAt === "number" ? o.cerradaAt : o.cerradaAt ? Date.parse(o.cerradaAt) : NaN;
  const archivada = !Number.isNaN(cierre) && (!ultimoEntrante || ultimoEntrante.getTime() <= cierre);
  return { estado: o.estado, origen: o.origen, archivada };
}
