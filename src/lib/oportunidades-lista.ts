import { ESTADOS_OPORTUNIDAD, type EstadoOportunidad } from "@/lib/ventas";

/**
 * La lista de oportunidades: columnas, orden y anchos (lo puro, sin React,
 * para probarlo como tabla). La página guarda en su estado qué columnas se
 * ven, por cuál se ordena y cuánto mide cada una.
 */

export type FormaDeVer = "lista" | "mosaico" | "pipeline";

export type ClaveColumna =
  | "nombre"
  | "origen"
  | "interes"
  | "ambientes"
  | "unidades"
  | "departamento"
  | "estado"
  | "responsable"
  | "ultima"
  | "valor";

export type Columna = {
  clave: ClaveColumna;
  titulo: string;
  /** Ancho original en px (doble clic en el borde vuelve acá). */
  ancho: number;
  /** «Oportunidad» no se oculta. */
  fija?: boolean;
  /** Texto del menú: «Ascendente · {criterio}». */
  criterioAsc: string;
  criterioDesc: string;
  alinear?: "derecha";
};

export const COLUMNAS: readonly Columna[] = [
  { clave: "nombre", titulo: "Oportunidad", ancho: 240, fija: true, criterioAsc: "A → Z", criterioDesc: "Z → A" },
  { clave: "origen", titulo: "Origen", ancho: 180, criterioAsc: "A → Z", criterioDesc: "Z → A" },
  { clave: "interes", titulo: "Interés", ancho: 150, criterioAsc: "A → Z", criterioDesc: "Z → A" },
  { clave: "ambientes", titulo: "Ambientes", ancho: 110, criterioAsc: "menor primero", criterioDesc: "mayor primero" },
  { clave: "unidades", titulo: "Unidades", ancho: 150, criterioAsc: "1A → 9B", criterioDesc: "9B → 1A" },
  { clave: "departamento", titulo: "Departamento", ancho: 130, criterioAsc: "A → Z", criterioDesc: "Z → A" },
  { clave: "estado", titulo: "Estado", ancho: 190, criterioAsc: "orden del embudo", criterioDesc: "embudo al revés" },
  // War — el responsable de la oportunidad.
  { clave: "responsable", titulo: "Responsable", ancho: 150, criterioAsc: "A → Z", criterioDesc: "Z → A" },
  { clave: "ultima", titulo: "Última interacción", ancho: 150, criterioAsc: "más vieja primero", criterioDesc: "más nueva primero" },
  { clave: "valor", titulo: "Valor", ancho: 130, alinear: "derecha", criterioAsc: "menor primero", criterioDesc: "mayor primero" },
];

/** 071 — Las columnas de esta instancia: sin lo inmobiliario no hay interés, ambientes ni unidades. */
export function columnasDe(v: { singular: string; inmobiliario: boolean }): readonly Columna[] {
  const inmobiliarias: readonly ClaveColumna[] = ["interes", "ambientes", "unidades", "departamento"];
  return COLUMNAS.filter((c) => v.inmobiliario || !inmobiliarias.includes(c.clave)).map((c) =>
    c.clave === "nombre" ? { ...c, titulo: v.singular } : c
  );
}

/** Departamento arranca oculta: se prende desde «Columnas». */
export const OCULTAS_POR_DEFECTO: readonly ClaveColumna[] = ["departamento"];

export const ANCHO_MINIMO = 70;

export type Orden = { columna: ClaveColumna; dir: "asc" | "desc" } | null;

/** Lo que la lista necesita de cada oportunidad para ordenar. */
export type FilaOrdenable = {
  nombre: string;
  origen: string | null;
  edificios: { nombre: string }[];
  edificioNombre: string | null;
  ambientes: readonly number[];
  /** 0049 — Unidades de interés (ya ordenadas). */
  unidades: readonly { titulo: string }[];
  unidad: string | null;
  estado: EstadoOportunidad;
  ultimaInteraccion: string;
  valorCents: number | null;
  /** War — nombre del responsable (null = sin asignar). */
  responsableNombre?: string | null;
};

const ORDEN_ESTADO = new Map<string, number>(ESTADOS_OPORTUNIDAD.map((e, i) => [e.value, i]));

const comparaTexto = new Intl.Collator("es", { numeric: true, sensitivity: "base" }).compare;

/** La clave de orden de una fila en una columna; null = sin dato (va siempre al final). */
function claveDe(f: FilaOrdenable, c: ClaveColumna): string | number | null {
  switch (c) {
    case "nombre":
      return f.nombre;
    case "origen":
      return f.origen || null;
    case "interes":
      return f.edificios[0]?.nombre ?? f.edificioNombre ?? null;
    case "ambientes":
      return f.ambientes.length ? Math.min(...f.ambientes) : null;
    case "unidades":
      return f.unidades[0]?.titulo ?? null;
    case "departamento":
      return f.unidad || null;
    case "estado":
      return ORDEN_ESTADO.get(f.estado) ?? 99;
    case "responsable":
      return f.responsableNombre || null;
    case "ultima":
      return new Date(f.ultimaInteraccion).getTime();
    case "valor":
      return f.valorCents;
    default:
      // Una vista guardada con una columna que ya no existe (Tipología → Unidades).
      return null;
  }
}

/** Ordena sin tocar el arreglo. Los vacíos van al final en los dos sentidos. */
export function ordenar<T extends FilaOrdenable>(filas: readonly T[], orden: Orden): T[] {
  if (!orden) return [...filas];
  const signo = orden.dir === "asc" ? 1 : -1;
  return [...filas].sort((a, b) => {
    const x = claveDe(a, orden.columna);
    const y = claveDe(b, orden.columna);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    const r = typeof x === "number" && typeof y === "number" ? x - y : comparaTexto(String(x), String(y));
    return r * signo;
  });
}

/** Ancho nuevo al arrastrar: nunca menos que el mínimo. */
export function anchoArrastrado(inicial: number, deltaX: number): number {
  return Math.max(ANCHO_MINIMO, Math.round(inicial + deltaX));
}

/** Pipeline: una columna por etapa abierta del camino (Recibido…Compró). */
export function columnasPipeline<T extends { estado: EstadoOportunidad; valorCents: number | null }>(
  filas: readonly T[],
  etapas: readonly EstadoOportunidad[]
): { estado: EstadoOportunidad; items: T[]; total: number }[] {
  return etapas.map((estado) => {
    const items = filas.filter((f) => f.estado === estado);
    return { estado, items, total: items.reduce((s, f) => s + (f.valorCents ?? 0), 0) };
  });
}

/**
 * v17 — Una columna del Pipeline separa las activas de las que no responden
 * (con la marca «Sin respuesta»): estas van plegadas al pie de la columna.
 * Sin la marca (o con el cierre por silencio apagado, que la deja en null),
 * todas son activas.
 */
export function separarSinRespuesta<T extends { sinRespuesta: string | null }>(
  items: readonly T[]
): { activas: T[]; sinRespuesta: T[] } {
  const activas: T[] = [];
  const sinRespuesta: T[] = [];
  for (const i of items) (i.sinRespuesta ? sinRespuesta : activas).push(i);
  return { activas, sinRespuesta };
}

/** v17 — «hoy», «1 d», «4 d»: hace cuánto fue el último intento. */
export function diasCorto(iso: string | null, ahora: number = Date.now()): string {
  if (!iso) return "";
  const dias = Math.floor((ahora - new Date(iso).getTime()) / 86_400_000);
  return dias <= 0 ? "hoy" : `${dias} d`;
}
