import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { cambiarEstadoOportunidad } from "@/server/oportunidad-historial";
import { aplicarDesencadenantes } from "@/server/desencadenantes";

/**
 * 0061 — Cómo salió una llamada (cambios 23/11, punto 4b): «No atendió» la
 * deja en `no_responde` (cuenta como intento sin respuesta); «Atendió» la
 * cierra con el comentario opcional, marca el primer contacto y, si la
 * oportunidad estaba en Recibido, la pasa a En charlas. El operador, solo las
 * suyas.
 */
export async function resultadoDeLlamada(input: {
  organizationId: string;
  tareaId: string;
  userId: string;
  admin: boolean;
  resultado: "atendio" | "no_atendio";
  comentario?: string | null;
  /**
   * v13 — En la ventana de la tarea hay un solo comentario (el de la
   * llamada): lo que llega reemplaza al de la tarea en vez de sumarse.
   */
  reemplazarComentario?: boolean;
}): Promise<{ oportunidadId: string | null; movida: boolean } | null> {
  const db = getDb();
  const t = schema.tareaVenta;
  const [tarea] = await db
    .select({ id: t.id, comentarios: t.comentarios, oportunidadId: t.oportunidadId })
    .from(t)
    .where(
      scoped(t.organizationId, input.organizationId, eq(t.id, input.tareaId), ...(input.admin ? [] : [eq(t.responsableUserId, input.userId)]))
    )
    .limit(1);
  if (!tarea) return null;

  const nota = input.comentario?.trim();
  const comentarios = input.reemplazarComentario
    ? nota || null
    : nota
      ? [tarea.comentarios?.trim(), nota].filter(Boolean).join("\n\n")
      : tarea.comentarios;
  const ahora = new Date();
  const estado = input.resultado === "atendio" ? "listo" : "no_responde";
  // v13 — La fecha pasa a ahora: es cuando de verdad se llamó (la anterior
  // era la programación de la llamada).
  await db.update(t).set({ estado, comentarios, fecha: ahora, updatedAt: ahora }).where(eq(t.id, tarea.id));
  // v13 — Los desencadenantes de Configuración (estado de tarea → etapa).
  await aplicarDesencadenantes(input.organizationId, tarea.id, estado);

  let movida = false;
  if (input.resultado === "atendio" && tarea.oportunidadId) {
    const op = schema.oportunidad;
    await db
      .update(op)
      .set({ primerContactoAt: ahora })
      .where(and(eq(op.organizationId, input.organizationId), eq(op.id, tarea.oportunidadId), isNull(op.primerContactoAt)));
    const [o] = await db
      .select({ estado: op.estado })
      .from(op)
      .where(and(eq(op.organizationId, input.organizationId), eq(op.id, tarea.oportunidadId)))
      .limit(1);
    if (o?.estado === "recibido") {
      await cambiarEstadoOportunidad({
        organizationId: input.organizationId,
        oportunidadId: tarea.oportunidadId,
        destino: "en_charlas",
        actor: { fuente: "persona", userId: input.userId },
      });
      movida = true;
    }
  }
  return { oportunidadId: tarea.oportunidadId, movida };
}
