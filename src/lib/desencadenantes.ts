import { z } from "zod";
import { ESTADOS_ABIERTOS, type EstadoOportunidad } from "@/lib/ventas";

/**
 * v13 — Desencadenantes (Configuración → Tareas): cuando una tarea pasa a un
 * estado, la oportunidad asociada sube a una etapa. Ej.: visita «Vino» →
 * Visitó; llamada «Atendió» → En charlas.
 *
 * Solo sube, nunca baja, y no toca una oportunidad cerrada. La ganada
 * (Compró) se elige en «Cerrar», así que no es un destino.
 *
 * PURO: sin BD. Se prueba en tests/unit/v13.test.ts.
 */

/** Los estados de tarea que disparan: cerrada bien (`listo`) o sin respuesta. */
export const ESTADOS_QUE_DISPARAN = ["listo", "no_responde"] as const;
export type EstadoQueDispara = (typeof ESTADOS_QUE_DISPARAN)[number];

/** Las etapas a las que puede subir: las abiertas, menos la primera. */
export const ETAPAS_DESTINO = ESTADOS_ABIERTOS.filter((e) => e !== "recibido");

export type Desencadenante = {
  /** El tipo de tarea ("" = cualquiera). */
  tipo: string;
  /** Solo las tareas de esta plantilla (null = cualquiera). */
  plantillaId: string | null;
  estado: EstadoQueDispara;
  etapa: EstadoOportunidad;
};

export const desencadenanteSchema = z.object({
  tipo: z.string().max(30).default(""),
  plantillaId: z.string().min(1).max(60).nullable().default(null),
  estado: z.enum(ESTADOS_QUE_DISPARAN),
  etapa: z.string().refine((e) => (ETAPAS_DESTINO as readonly string[]).includes(e), "Etapa no válida"),
});

export const desencadenantesSchema = z.object({
  desencadenantes: z.array(desencadenanteSchema).max(50),
});

/**
 * La etapa a la que sube la oportunidad con esta tarea, o null. Si se cumplen
 * varios, la más avanzada; si la oportunidad ya está igual o más adelante (o
 * cerrada), null.
 */
export function etapaPorDesencadenantes(
  lista: readonly Desencadenante[],
  tarea: { tipo: string; plantillaId: string | null; estado: string },
  actual: EstadoOportunidad
): EstadoOportunidad | null {
  const rango = (e: EstadoOportunidad) => ESTADOS_ABIERTOS.indexOf(e);
  if (rango(actual) === -1) return null;
  let mejor: EstadoOportunidad | null = null;
  for (const d of lista) {
    if (d.estado !== tarea.estado) continue;
    if (d.tipo && d.tipo !== tarea.tipo) continue;
    if (d.plantillaId && d.plantillaId !== tarea.plantillaId) continue;
    if (rango(d.etapa) === -1) continue;
    if (!mejor || rango(d.etapa) > rango(mejor)) mejor = d.etapa;
  }
  return mejor && rango(mejor) > rango(actual) ? mejor : null;
}
