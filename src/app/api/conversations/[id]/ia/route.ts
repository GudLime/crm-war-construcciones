import { z } from "zod";
import { eq } from "drizzle-orm";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { ASIGNAR_A_IA } from "@/lib/asignacion";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { alcanceDe, noEncontrado, puedeVerConversacion } from "@/server/acceso";
import { asignarChat } from "@/server/chat-asignado";
import { avisarConversaciones, oportunidadAbierta } from "@/server/oportunidades";
import { cambiarResponsable } from "@/server/responsables";
import { VentasError } from "@/server/ventas";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const cuerpo = z.object({ activa: z.boolean() });

/**
 * v18 — El interruptor «IA en esta conversación» asigna: prendido, el agente
 * lleva el chat (la oportunidad abierta o, sin ella, el chat solo); apagado,
 * deja de llevarlo (la oportunidad queda sin asignar). También saca la pausa,
 * para que conteste desde el próximo mensaje.
 */
export const PUT = withAuth(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  if (!(await puedeVerConversacion(alcanceDe(session), id))) return noEncontrado("Esa conversación");
  const body = await parseBody(req, cuerpo);
  if (!body.ok) return body.response;
  const org = session.organizationId;
  const db = getDb();
  const [conv] = await db
    .select({ contactId: schema.conversation.contactId })
    .from(schema.conversation)
    .where(scoped(schema.conversation.organizationId, org, eq(schema.conversation.id, id)))
    .limit(1);
  if (!conv?.contactId) return noEncontrado("Esa conversación");
  const contactId = conv.contactId;
  try {
    const op = await oportunidadAbierta(org, contactId);
    if (body.data.activa) {
      const ok = op
        ? await cambiarResponsable(org, op.id, ASIGNAR_A_IA, session.userId)
        : await asignarChat(org, contactId, ASIGNAR_A_IA, []);
      if (!ok) return apiError(422, "invalid_body", "No se pudo asignar al agente");
      await db
        .update(schema.conversation)
        .set({ aiEnabled: true, handoffAt: null, handoffReason: null, updatedAt: new Date() })
        .where(scoped(schema.conversation.organizationId, org, eq(schema.conversation.id, id)));
    } else {
      if (op?.responsableIa) await cambiarResponsable(org, op.id, null, session.userId);
      await db
        .update(schema.contact)
        .set({ chatIa: false, updatedAt: new Date() })
        .where(scoped(schema.contact.organizationId, org, eq(schema.contact.id, contactId)));
    }
    await avisarConversaciones(org, contactId);
    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof VentasError) return apiError(err.status, err.code, err.message);
    throw err;
  }
});
