import { z } from "zod";
import { planoOrigen } from "@/lib/origenes";

/**
 * 0051 — Asignación automática de los leads de Meta. Lo puro: qué cuenta como
 * «de Meta», a quién le toca según el edificio y el formato del ajuste. La parte
 * con base vive en `server/asignacion.ts`.
 *
 * Apagada por defecto. Encendida, una oportunidad que llega de Meta sin
 * responsable se asigna al destino de su edificio: una persona del equipo o la
 * IA. Si su edificio no está mapeado, queda sin asignar (la ve el admin).
 */

/** El destino «la IA»: la oportunidad la lleva el agente, no una persona. */
export const ASIGNAR_A_IA = "ia";

/** Los orígenes que cuentan como Meta (anuncios de Facebook e Instagram). */
const ORIGENES_DE_META = ["Meta Ads", "Facebook", "Instagram"].map(planoOrigen);

export function esDeMeta(origen: string | null | undefined): boolean {
  return Boolean(origen) && ORIGENES_DE_META.includes(planoOrigen(origen!));
}

/**
 * v12 — Una regla: si la oportunidad viene de alguno de estos orígenes (vacío =
 * cualquiera) y busca alguno de estos edificios (vacío = cualquiera), la toma
 * `destino` (una persona o `ASIGNAR_A_IA`). Gana la primera que se cumple.
 */
export type ReglaAsignacion = { origenes: string[]; edificios: string[]; destino: string };

export type Asignacion = {
  activa: boolean;
  /**
   * Edificio → id de usuario o `ASIGNAR_A_IA`. v12 — Es el formato viejo (solo
   * leads de Meta); se lee para convertirlo en reglas y se sigue mandando,
   * derivado de las reglas, para las sugerencias de la mesa de Asignaciones.
   */
  porEdificio: Record<string, string>;
  /** v12 — Las reglas, en orden. */
  reglas: ReglaAsignacion[];
};

export const ASIGNACION_POR_DEFECTO: Asignacion = { activa: false, porEdificio: {}, reglas: [] };

const reglaSchema = z.object({
  origenes: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  edificios: z.array(z.string().min(1).max(60)).max(100).default([]),
  destino: z.string().min(1).max(60),
});

export const asignacionSchema = z.object({
  activa: z.boolean(),
  porEdificio: z.record(z.string().min(1).max(60), z.string().min(1).max(60)).default({}),
  reglas: z.array(reglaSchema).max(50).default([]),
});

/** Los orígenes de Meta con que se convertía el ajuste viejo. */
export const ORIGENES_META_REGLA = ["Meta Ads"];

/** v12 — El ajuste viejo (edificio → destino, solo Meta) como reglas «Meta Ads + edificio». */
export function reglasDesdePorEdificio(porEdificio: Readonly<Record<string, string>>): ReglaAsignacion[] {
  return Object.entries(porEdificio)
    .filter(([, destino]) => destino)
    .map(([edificio, destino]) => ({ origenes: [...ORIGENES_META_REGLA], edificios: [edificio], destino }));
}

/** v12 — Edificio → destino según las reglas (la primera que nombra el edificio). */
export function porEdificioDeReglas(reglas: readonly ReglaAsignacion[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of reglas) for (const e of r.edificios) if (!(e in out)) out[e] = r.destino;
  return out;
}

function mismoOrigen(regla: string, origen: string): boolean {
  if (planoOrigen(regla) === planoOrigen(origen)) return true;
  // «Meta Ads» en una regla cubre también lo que llegó como Facebook o Instagram.
  return esDeMeta(regla) && esDeMeta(origen);
}

/**
 * v12 — A quién le toca: la primera regla cuyo origen y edificio se cumplen.
 * Una regla que pide origen no se cumple sin origen; una que pide edificio, sin
 * edificios (puede cumplirse después, cuando se sepa).
 */
export function destinoPorReglas(
  reglas: readonly ReglaAsignacion[],
  op: { origen: string | null | undefined; edificioIds: readonly string[] }
): string | null {
  for (const r of reglas) {
    const origenOk = r.origenes.length === 0 || (Boolean(op.origen) && r.origenes.some((o) => mismoOrigen(o, op.origen!)));
    const edificioOk = r.edificios.length === 0 || op.edificioIds.some((e) => r.edificios.includes(e));
    if (origenOk && edificioOk) return r.destino;
  }
  return null;
}

/**
 * A quién le toca una oportunidad con estos edificios de interés (en orden:
 * el principal primero). El primero que esté mapeado decide; si ninguno, null.
 */
export function destinoPorEdificio(
  porEdificio: Readonly<Record<string, string>>,
  edificioIds: readonly string[]
): string | null {
  for (const id of edificioIds) {
    const destino = porEdificio[id];
    if (destino) return destino;
  }
  return null;
}
