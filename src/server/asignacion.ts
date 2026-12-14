import { eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import {
  ASIGNACION_POR_DEFECTO,
  ASIGNAR_A_IA,
  destinoPorReglas,
  porEdificioDeReglas,
  reglasDesdePorEdificio,
  type Asignacion,
} from "@/lib/asignacion";
import { aplicarResponsable } from "@/server/responsables";

/**
 * 0051 — Asignación automática (Ajustes → Ventas). v12 — Reglas por origen
 * y/o edificio, para todas las oportunidades nuevas. Lo puro vive en
 * `lib/asignacion.ts`.
 */

export class AsignacionError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string
  ) {
    super(message);
  }
}

export async function leerAsignacion(organizationId: string): Promise<Asignacion> {
  const [fila] = await getDb()
    .select({
      activa: schema.ventasAjustes.asignacionActiva,
      porEdificio: schema.ventasAjustes.asignacionPorEdificio,
      reglas: schema.ventasAjustes.asignacionReglas,
    })
    .from(schema.ventasAjustes)
    .where(eq(schema.ventasAjustes.organizationId, organizationId))
    .limit(1);
  if (!fila) return { ...ASIGNACION_POR_DEFECTO, porEdificio: {}, reglas: [] };
  // v12 — Sin reglas guardadas, el ajuste viejo (edificio → destino, leads de
  // Meta) se lee como reglas «Meta Ads + ese edificio»: nada cambia hasta editarlas.
  const reglas = fila.reglas?.length ? fila.reglas : reglasDesdePorEdificio(fila.porEdificio ?? {});
  return { activa: fila.activa, porEdificio: porEdificioDeReglas(reglas), reglas };
}

/** Guarda el ajuste. Cada edificio y cada persona tienen que ser de la organización. */
export async function guardarAsignacion(organizationId: string, datos: Asignacion): Promise<Asignacion> {
  const db = getDb();
  // Sin reglas en el pedido (una pantalla vieja), se convierte el mapa por edificio.
  const reglas = (datos.reglas.length ? datos.reglas : reglasDesdePorEdificio(datos.porEdificio)).filter((r) => r.destino);
  const edificioIds = [...new Set(reglas.flatMap((r) => r.edificios))];
  if (edificioIds.length) {
    const edificios = await db
      .select({ id: schema.edificio.id })
      .from(schema.edificio)
      .where(scoped(schema.edificio.organizationId, organizationId, inArray(schema.edificio.id, edificioIds)));
    if (edificios.length !== edificioIds.length) {
      throw new AsignacionError(422, "edificio_desconocido", "Alguno de esos edificios no existe");
    }
  }
  const personas = [...new Set(reglas.map((r) => r.destino).filter((v) => v !== ASIGNAR_A_IA))];
  if (personas.length) {
    const miembros = await db
      .select({ userId: schema.member.userId })
      .from(schema.member)
      .where(scoped(schema.member.organizationId, organizationId, inArray(schema.member.userId, personas)));
    if (miembros.length !== personas.length) {
      throw new AsignacionError(422, "persona_desconocida", "Alguna de esas personas no es del equipo");
    }
  }
  const porEdificio = porEdificioDeReglas(reglas);
  const valores = {
    asignacionActiva: datos.activa,
    asignacionPorEdificio: porEdificio,
    asignacionReglas: reglas,
    updatedAt: new Date(),
  };
  await db
    .insert(schema.ventasAjustes)
    .values({ organizationId, ...valores })
    .onConflictDoUpdate({ target: schema.ventasAjustes.organizationId, set: valores });
  return { activa: datos.activa, porEdificio, reglas };
}

/**
 * v12 — Si la asignación está encendida y la oportunidad no tiene a nadie a
 * cargo, se la da a la primera regla que se cumple (origen y/o edificio).
 * Vale para todas las oportunidades nuevas: Meta, portales y WhatsApp directo.
 * Se llama al crearla, al saberse su origen y al sumar su primer edificio.
 * Nunca pisa una asignación hecha (ni a la IA) y nunca frena lo que la llamó.
 *
 * Devuelve el destino aplicado (`"ia"`, un id de usuario) o null.
 */
export async function asignarPorReglas(organizationId: string, oportunidadId: string): Promise<string | null> {
  try {
    const ajuste = await leerAsignacion(organizationId);
    if (!ajuste.activa || ajuste.reglas.length === 0) return null;
    const db = getDb();
    const [op] = await db
      .select({
        origen: schema.oportunidad.origen,
        edificioId: schema.oportunidad.edificioId,
        responsableUserId: schema.oportunidad.responsableUserId,
        responsableIa: schema.oportunidad.responsableIa,
        cerradaAt: schema.oportunidad.cerradaAt,
      })
      .from(schema.oportunidad)
      .where(scoped(schema.oportunidad.organizationId, organizationId, eq(schema.oportunidad.id, oportunidadId)))
      .limit(1);
    if (!op || op.responsableUserId || op.responsableIa || op.cerradaAt) return null;
    const interes = await db
      .select({ edificioId: schema.oportunidadEdificio.edificioId })
      .from(schema.oportunidadEdificio)
      .where(
        scoped(
          schema.oportunidadEdificio.organizationId,
          organizationId,
          eq(schema.oportunidadEdificio.oportunidadId, oportunidadId)
        )
      );
    const edificios = [...(op.edificioId ? [op.edificioId] : []), ...interes.map((i) => i.edificioId)];
    const destino = destinoPorReglas(ajuste.reglas, { origen: op.origen, edificioIds: edificios });
    if (!destino) return null;
    if (destino !== ASIGNAR_A_IA) {
      // Alguien que ya no es del equipo no recibe leads.
      const [miembro] = await db
        .select({ id: schema.member.id })
        .from(schema.member)
        .where(scoped(schema.member.organizationId, organizationId, eq(schema.member.userId, destino)))
        .limit(1);
      if (!miembro) return null;
    }
    // Solo si sigue sin nadie a cargo (otro proceso pudo asignarla mientras tanto).
    const hecho = await aplicarResponsable({
      organizationId,
      oportunidadId,
      destino: destino === ASIGNAR_A_IA ? { userId: null, ia: true } : { userId: destino, ia: false },
      como: "auto",
      actor: { fuente: "sistema" },
      soloSiSinNadie: true,
    });
    return hecho?.cambio ? destino : null;
  } catch (err) {
    console.error("[asignacion] no se pudo asignar:", err instanceof Error ? err.message : err);
    return null;
  }
}

/** El nombre de antes (solo leads de Meta): ahora son las reglas, para todas. */
export const asignarLeadDeMeta = asignarPorReglas;
