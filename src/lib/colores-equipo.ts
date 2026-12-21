/**
 * v18 — Cada persona del equipo (y el agente, «ia») tiene un color para su
 * ícono: en el círculo del chat, en los filtros y en los avatares. Se elige
 * en Configuración → Equipo; sin elegir, sale uno fijo de su id.
 */
export const PALETA_EQUIPO = [
  "#2563eb", // azul
  "#16a34a", // verde
  "#db2777", // rosa
  "#ea580c", // naranja
  "#7c3aed", // violeta
  "#0891b2", // turquesa
  "#ca8a04", // mostaza
  "#dc2626", // rojo
  "#475569", // pizarra
  "#a16207", // marrón
] as const;

export const COLOR_AGENTE_POR_DEFECTO = "#7c3aed";

export function esColorValido(c: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(c);
}

export function colorDePersona(id: string, colores: Readonly<Record<string, string>> = {}): string {
  const elegido = colores[id];
  if (elegido && esColorValido(elegido)) return elegido;
  if (id === "ia") return COLOR_AGENTE_POR_DEFECTO;
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETA_EQUIPO[h % PALETA_EQUIPO.length]!;
}

export function inicialesDe(nombre: string): string {
  const p = nombre.trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? "?") + (p[1]?.[0] ?? "")).toUpperCase();
}
