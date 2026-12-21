import { TIPOS_CONTACTO, TIPOS_OPORTUNIDAD } from "./ventas";
/**
 * 052 — El filtro «Por vencer» de la bandeja y el aviso «Vence en…» de la
 * fila. Puros, para probarlos sin navegador. («Sin responder» se quitó en la
 * enmienda del 2026-10-23.)
 */

/** Margen para contestar antes de que cierre la ventana del canal. */
export const POR_VENCER_MS = 2 * 3_600_000;

type ConVentana = { windowOpen: boolean; windowRemainingMs: number };

/** La ventana sigue abierta pero le quedan 2 h o menos. */
export function porVencer(c: ConVentana): boolean {
  return c.windowOpen && c.windowRemainingMs > 0 && c.windowRemainingMs <= POR_VENCER_MS;
}

/** «Vence en 1 h 20 min» / «Vence en 45 min» / «Vence en menos de 1 min». */
export function etiquetaVence(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "Vence en menos de 1 min";
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `Vence en ${m} min`;
  return m === 0 ? `Vence en ${h} h` : `Vence en ${h} h ${m} min`;
}

/** v17 — ¿Se ve este chat con las etapas elegidas? Sin oportunidad, siempre. */
export function pasaEtapas(estado: string | null | undefined, ocultas: readonly string[]): boolean {
  return !estado || !ocultas.includes(estado);
}

/**
 * v18 — El texto junto al origen en la lista de chats: el tipo de la
 * oportunidad (Venta, Alquiler, Inmobiliaria) o, sin oportunidad, el del
 * contacto (Proveedor, Inquilino…). «Comprador» y «De la empresa» ya tienen
 * su propia marca.
 */
const TIPO_OPORTUNIDAD_ETIQUETA: Record<string, string> = Object.fromEntries(TIPOS_OPORTUNIDAD.map((t) => [t.value, t.label]));
const TIPO_CONTACTO_ETIQUETA: Record<string, string> = Object.fromEntries(TIPOS_CONTACTO.map((t) => [t.value, t.label]));

export function etiquetaTipoDeChat(c: {
  oportunidad?: { tipo?: string | null } | null;
  contact: { tiposContacto?: readonly string[] };
}): string | null {
  const t = c.oportunidad?.tipo;
  if (t) return TIPO_OPORTUNIDAD_ETIQUETA[t] ?? null;
  for (const tc of c.contact.tiposContacto ?? []) if (TIPO_CONTACTO_ETIQUETA[tc]) return TIPO_CONTACTO_ETIQUETA[tc]!;
  return null;
}
