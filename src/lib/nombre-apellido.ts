/**
 * v16 — Nombre y Apellido de un contacto. Si una persona los cargó por
 * separado, valen esos; si no, se parte el nombre completo: la última palabra
 * es el apellido («Matias Farias» → Matias / Farias; «MF» → MF / —).
 */
export function nombreYApellido(c: {
  name: string;
  nombre?: string | null;
  apellido?: string | null;
}): { nombre: string; apellido: string | null } {
  if (c.nombre != null || c.apellido != null) {
    return { nombre: (c.nombre ?? "").trim(), apellido: c.apellido?.trim() || null };
  }
  const partes = c.name.trim().split(/\s+/).filter(Boolean);
  if (partes.length < 2) return { nombre: partes[0] ?? "", apellido: null };
  return { nombre: partes.slice(0, -1).join(" "), apellido: partes.at(-1)! };
}

/** El nombre completo que queda en `name`. */
export function nombreCompleto(nombre: string, apellido: string | null | undefined): string {
  return [nombre.trim(), apellido?.trim() ?? ""].filter(Boolean).join(" ");
}

/**
 * v17 — Los títulos de las tareas llevan el nombre del contacto de forma
 * dinámica: se guarda `{contacto}` (nombre completo) o `{nombre}` (el primer
 * nombre) y se completa al mostrarlas, así un cambio de nombre se ve en todas
 * sus tareas.
 */
export const VARIABLE_CONTACTO = "{contacto}";
const VARIABLES_DE_CONTACTO = /\{(contacto|nombre)\}/g;

export function conNombreDeContacto(titulo: string, nombre: string | null | undefined): string {
  if (!/\{(contacto|nombre)\}/.test(titulo)) return titulo;
  const completo = nombre?.trim() ?? "";
  const primero = completo.split(/\s+/)[0] ?? "";
  return titulo
    .replace(VARIABLES_DE_CONTACTO, (_, v: string) => (v === "contacto" ? completo : primero))
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ ([,.;:!?])/g, "$1")
    .trim();
}
