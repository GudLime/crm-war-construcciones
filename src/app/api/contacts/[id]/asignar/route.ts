import { z } from "zod";
import { apiError, parseBody, withAdmin } from "@/lib/api";
import { ASIGNAR_A_IA } from "@/lib/asignacion";
import { MAX_AMBIENTES } from "@/lib/ventas";
import { VentasError } from "@/server/ventas";
import { abrirOportunidad, avisarConversaciones, oportunidadAbierta, sumarInteres } from "@/server/oportunidades";
import { asignarChat, responsablesDelChat } from "@/server/chat-asignado";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { cambiarResponsable, cambiarSecundarios } from "@/server/responsables";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/**
 * v17 — A quién está asignado hoy (para el clic derecho de la Bandeja, espejo
 * de la oportunidad): los responsables de la oportunidad abierta o, sin
 * oportunidad, los del chat.
 */
export const GET = withAdmin(async (session, _req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const op = await oportunidadAbierta(session.organizationId, id);
  if (op) {
    const secundarios = await getDb()
      .select({ userId: schema.oportunidadSecundario.userId })
      .from(schema.oportunidadSecundario)
      .where(
        scoped(
          schema.oportunidadSecundario.organizationId,
          session.organizationId,
          eq(schema.oportunidadSecundario.oportunidadId, op.id)
        )
      );
    return Response.json({
      principal: op.responsableIa ? ASIGNAR_A_IA : (op.responsableUserId ?? null),
      secundarios: op.responsableIa ? [] : secundarios.map((s) => s.userId),
      deOportunidad: true,
    });
  }
  const chat = await responsablesDelChat(session.organizationId, id);
  return Response.json({ ...chat, deOportunidad: false });
});

const cuerpoSchema = z.object({
  /** Una persona del equipo o `"ia"` (el agente). */
  userId: z.string().min(1),
  /** v10 — Otras personas que la supervisan (responsables secundarios). */
  secundarios: z.array(z.string().min(1).max(60)).max(20).optional(),
  /** v11 — Sin oportunidad abierta, asignar solo el chat (sin crear una). */
  soloChat: z.boolean().optional(),
  /** Si el contacto no tiene una abierta: la que se crea al asignar. */
  crear: z
    .object({
      tipo: z.enum(["venta", "alquiler"]),
      edificioIds: z.array(z.string().min(1)).max(10).default([]),
      ambientes: z.array(z.number().int().min(1).max(MAX_AMBIENTES)).max(MAX_AMBIENTES).default([]),
    })
    .optional(),
});

/**
 * v7 — Desde la Bandeja (clic derecho en un chat, solo el admin): asigna la
 * oportunidad abierta del contacto a una persona o al agente (v10: con
 * secundarios). Sin abierta y sin `crear`, 409 `sin_oportunidad`: la
 * pantalla pregunta si crearla (v11): sí → pide tipo, edificio y tipología
 * (opcionales) y vuelve con `crear`; no → vuelve con `soloChat`.
 */
export const POST = withAdmin(async (session, req: Request, ctx: Params) => {
  const { id: contactId } = await ctx.params;
  const body = await parseBody(req, cuerpoSchema);
  if (!body.ok) return body.response;
  const org = session.organizationId;
  try {
    let op = await oportunidadAbierta(org, contactId);
    if (!op && body.data.soloChat) {
      // v11 — El chat solo: lo ven y lo contestan; si después se crea la
      // oportunidad, nace con estas personas. v14 — También a la IA.
      const ok = await asignarChat(org, contactId, body.data.userId, body.data.secundarios ?? []);
      if (!ok) return apiError(422, "invalid_body", "Alguna de esas personas no es del equipo");
      await avisarConversaciones(org, contactId);
      return Response.json({ oportunidadId: null, soloChat: true });
    }
    if (!op) {
      if (!body.data.crear) {
        return apiError(409, "sin_oportunidad", "Este contacto no tiene una oportunidad abierta");
      }
      op = await abrirOportunidad(org, contactId, { fuente: "persona", userId: session.userId }, body.data.crear.tipo);
      if (body.data.crear.edificioIds.length || body.data.crear.ambientes.length) {
        await sumarInteres(org, op.id, body.data.crear.edificioIds, body.data.crear.ambientes);
      }
    }
    const ok = await cambiarResponsable(org, op.id, body.data.userId === ASIGNAR_A_IA ? ASIGNAR_A_IA : body.data.userId, session.userId);
    if (!ok) return apiError(422, "invalid_body", "Esa persona no es del equipo");
    const secundarios = body.data.userId === ASIGNAR_A_IA ? [] : body.data.secundarios;
    if (secundarios !== undefined && !(await cambiarSecundarios(org, op.id, secundarios))) {
      return apiError(422, "invalid_body", "Alguna de esas personas no es del equipo");
    }
    return Response.json({ oportunidadId: op.id });
  } catch (err) {
    if (err instanceof VentasError) return apiError(err.status, err.code, err.message);
    throw err;
  }
});
