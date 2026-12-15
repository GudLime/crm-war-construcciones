/**
 * Variables posicionales {{n}} del cuerpo de una plantilla de WhatsApp.
 * Puro y sin dependencias: lo usan tanto el servicio de servidor como la UI
 * (que necesita saber cuántos campos pintar antes de enviar).
 */

const VARIABLE_REGEX = /\{\{\s*(\d+)\s*\}\}/g;

/** Máximo de parámetros posicionales por cuerpo que acepta Meta. */
export const MAX_TEMPLATE_VARIABLES = 10;

/** Índices distintos de {{n}} presentes en el cuerpo, ordenados. */
function variableIndexes(body: string): number[] {
  const found = new Set<number>();
  for (const m of body.matchAll(VARIABLE_REGEX)) found.add(Number(m[1]));
  return [...found].sort((a, b) => a - b);
}

/**
 * Cuántos parámetros exige el cuerpo = el índice más alto. Con la numeración
 * validada (1..N sin saltos) equivale al número de variables distintas.
 */
export function countVariables(body: string): number {
  const indexes = variableIndexes(body);
  return indexes.length ? indexes[indexes.length - 1]! : 0;
}

/**
 * Meta acepta varias variables por cuerpo, pero exige numeración posicional
 * contigua desde {{1}}: un salto ({{1}} y {{3}}) es rechazo seguro.
 */
export function validateBodyVariables(body: string): string | null {
  const indexes = variableIndexes(body);
  if (indexes.length === 0) return null;
  if (indexes.length > MAX_TEMPLATE_VARIABLES) {
    return `El cuerpo admite hasta ${MAX_TEMPLATE_VARIABLES} variables`;
  }
  for (let i = 0; i < indexes.length; i++) {
    if (indexes[i] !== i + 1) {
      return `Las variables deben ir numeradas {{1}}, {{2}}, … sin saltos (falta {{${i + 1}}})`;
    }
  }
  return null;
}

/**
 * Lo que suele hacer que Meta rechace una plantilla aunque las variables
 * estén bien numeradas. No bloquea el envío —Meta decide—, solo avisa antes
 * de esperar horas por un rechazo previsible.
 */
export function templateWarnings(body: string): string[] {
  const text = body.trim();
  if (!text) return [];
  const warnings: string[] = [];
  if (/^\{\{\s*\d+\s*\}\}/.test(text)) {
    warnings.push("Empieza con una variable: Meta suele rechazarlas. Pon un saludo antes, p. ej. «Hola {{1}}».");
  }
  if (/\{\{\s*\d+\s*\}\}[\s.!?¡¿]*$/.test(text)) {
    warnings.push("Termina con una variable: Meta suele rechazarlas. Añade una frase después.");
  }
  if (/\}\}\s*\{\{/.test(text)) {
    warnings.push("Hay dos variables juntas: sepáralas con texto.");
  }
  const variables = countVariables(text);
  const words = text.replace(VARIABLE_REGEX, " ").split(/\s+/).filter(Boolean).length;
  if (variables > 0 && words < variables * 3) {
    warnings.push("Tiene muchas variables para lo corto del mensaje: Meta pide más texto fijo alrededor.");
  }
  return warnings;
}

/** Sustituye {{n}} por `variables[n-1]` (vacío si no hay valor). */
export function renderBody(body: string, variables: string[] = []): string {
  return body.replace(VARIABLE_REGEX, (_match, index: string) => {
    return variables[Number(index) - 1] ?? "";
  });
}

/**
 * v15 — Variables de una plantilla, en el orden en que se completan: primero
 * las del encabezado (texto) y después las del cuerpo. Una plantilla creada
 * en el Administrador de WhatsApp puede usar variables CON NOMBRE
 * (`{{nombre}}`, `{{edificio}}`) en lugar de numeradas: Meta las recibe con
 * su `parameter_name`. Con números, el encabezado y el cuerpo numeran cada uno
 * desde {{1}}.
 */
export type VariablePlantilla = { clave: string; en: "header" | "body" };
export type TextosPlantilla = { body: string; header?: string | null };

const VARIABLE_CON_NOMBRE = /\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/g;

/** ¿Usa variables con nombre? (basta una, en el encabezado o en el cuerpo). */
export function conNombre(t: TextosPlantilla): boolean {
  return new RegExp(VARIABLE_CON_NOMBRE.source).test(`${t.header ?? ""} ${t.body}`);
}

function clavesDe(texto: string, nombradas: boolean): string[] {
  if (!texto) return [];
  if (!nombradas) return variableIndexes(texto).map(String);
  const vistas: string[] = [];
  for (const m of texto.matchAll(VARIABLE_CON_NOMBRE)) if (!vistas.includes(m[1]!)) vistas.push(m[1]!);
  return vistas;
}

export function variablesDePlantilla(t: TextosPlantilla): VariablePlantilla[] {
  const nombradas = conNombre(t);
  const header = clavesDe(t.header ?? "", nombradas).map((clave) => ({ clave, en: "header" as const }));
  const body = nombradas
    ? clavesDe(t.body, true)
    : Array.from({ length: countVariables(t.body) }, (_, i) => String(i + 1));
  return [...header, ...body.map((clave) => ({ clave, en: "body" as const }))];
}

/** Cuántos valores pide la plantilla (encabezado + cuerpo). */
export function cantidadDeVariables(t: TextosPlantilla): number {
  return variablesDePlantilla(t).length;
}

/** Cómo se muestra una variable: `{{nombre}}`, o `{{1}}` / `encabezado {{1}}`. */
export function etiquetaVariable(v: VariablePlantilla, nombradas: boolean): string {
  return nombradas || v.en === "body" ? `{{${v.clave}}}` : `encabezado {{${v.clave}}}`;
}

/** El encabezado y el cuerpo con los valores puestos (en el orden de `variablesDePlantilla`). */
export function renderPlantilla(t: TextosPlantilla, valores: string[] = []): { header: string | null; body: string } {
  const vars = variablesDePlantilla(t);
  const nombradas = conNombre(t);
  const poner = (texto: string, en: VariablePlantilla["en"]) =>
    texto.replace(nombradas ? VARIABLE_CON_NOMBRE : VARIABLE_REGEX, (m, clave: string) => {
      const i = vars.findIndex((v) => v.en === en && v.clave === String(nombradas ? clave : Number(clave)));
      return i >= 0 ? (valores[i] ?? "") : m;
    });
  return { header: t.header ? poner(t.header, "header") : null, body: poner(t.body, "body") };
}

/** El texto completo que queda en el chat: encabezado en negrita y cuerpo. */
export function textoDePlantilla(t: TextosPlantilla, valores: string[] = []): string {
  const r = renderPlantilla(t, valores);
  return r.header ? `*${r.header}*\n${r.body}` : r.body;
}

/** Los `components` del envío a Meta: encabezado y cuerpo, cada valor con su nombre si la plantilla los usa. */
export function componentesDeEnvio(
  t: TextosPlantilla,
  valores: string[]
): { type: "header" | "body"; parameters: { type: "text"; text: string; parameter_name?: string }[] }[] {
  const vars = variablesDePlantilla(t);
  const nombradas = conNombre(t);
  const de = (en: VariablePlantilla["en"]) =>
    vars
      .map((v, i) => ({ v, text: valores[i] ?? "" }))
      .filter(({ v }) => v.en === en)
      .map(({ v, text }) => (nombradas ? { type: "text" as const, parameter_name: v.clave, text } : { type: "text" as const, text }));
  const out: ReturnType<typeof componentesDeEnvio> = [];
  const header = de("header");
  const body = de("body");
  if (header.length) out.push({ type: "header", parameters: header });
  if (body.length) out.push({ type: "body", parameters: body });
  return out;
}

/** La etiqueta de la variable `i` (0-based) de una plantilla: `{{nombre}}` o `{{2}}`. */
export function etiquetaDeVariable(t: TextosPlantilla, i: number): string {
  const v = variablesDePlantilla(t)[i];
  return v ? etiquetaVariable(v, conNombre(t)) : `{{${i + 1}}}`;
}
