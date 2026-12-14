import { asc, desc, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

/**
 * v11 — Un chat asignado a una o más personas SIN oportunidad: lo ven y lo
 * contestan (ver `acceso.ts`). Si después se crea la oportunidad, nace con
 * esas personas: la principal primero y las demás como secundarias.
 *
 * v14 — También a la IA (`"ia"`), como un operador más: contesta ese chat
 * (ver `dispatch/encolar.ts`) y la oportunidad que se cree nace a su cargo.
 */

const IA = "ia";

export type ResponsablesDelChat = { principal: string | null; secundarios: string[] };

export async function responsablesDelChat(organizationId: string, contactId: string): Promise<ResponsablesDelChat> {
  const [c] = await getDb()
    .select({ chatIa: schema.contact.chatIa })
    .from(schema.contact)
    .where(scoped(schema.contact.organizationId, organizationId, eq(schema.contact.id, contactId)))
    .limit(1);
  if (c?.chatIa) return { principal: IA, secundarios: [] };
  const filas = await getDb()
    .select({ userId: schema.contactoResponsable.userId, principal: schema.contactoResponsable.principal })
    .from(schema.contactoResponsable)
    .where(scoped(schema.contactoResponsable.organizationId, organizationId, eq(schema.contactoResponsable.contactId, contactId)))
    .orderBy(desc(schema.contactoResponsable.principal), asc(schema.contactoResponsable.at));
  return { principal: filas[0]?.userId ?? null, secundarios: filas.slice(1).map((f) => f.userId) };
}

/** Reemplaza quiénes tienen el chat. Devuelve false si alguno no es del equipo. */
export async function asignarChat(
  organizationId: string,
  contactId: string,
  principal: string,
  secundarios: readonly string[]
): Promise<boolean> {
  const db = getDb();
  // v14 — A la IA: el chat queda suyo (sin personas).
  if (principal === IA) {
    const hecho = await db
      .update(schema.contact)
      .set({ chatIa: true, updatedAt: new Date() })
      .where(scoped(schema.contact.organizationId, organizationId, eq(schema.contact.id, contactId)))
      .returning({ id: schema.contact.id });
    if (!hecho.length) return false;
    await db
      .delete(schema.contactoResponsable)
      .where(scoped(schema.contactoResponsable.organizationId, organizationId, eq(schema.contactoResponsable.contactId, contactId)));
    return true;
  }
  const equipo = new Set(
    (
      await db
        .select({ userId: schema.member.userId })
        .from(schema.member)
        .where(scoped(schema.member.organizationId, organizationId))
    ).map((m) => m.userId)
  );
  const personas = [...new Set([principal, ...secundarios])];
  if (personas.some((u) => !equipo.has(u))) return false;
  const [contacto] = await db
    .select({ id: schema.contact.id })
    .from(schema.contact)
    .where(scoped(schema.contact.organizationId, organizationId, eq(schema.contact.id, contactId)))
    .limit(1);
  if (!contacto) return false;
  // A personas: la IA deja de tener el chat.
  await db.update(schema.contact).set({ chatIa: false }).where(eq(schema.contact.id, contactId));
  await db
    .delete(schema.contactoResponsable)
    .where(scoped(schema.contactoResponsable.organizationId, organizationId, eq(schema.contactoResponsable.contactId, contactId)));
  const base = Date.now();
  await db.insert(schema.contactoResponsable).values(
    personas.map((userId, i) => ({
      organizationId,
      contactId,
      userId,
      principal: i === 0,
      // El orden de la lista se respeta al leer.
      at: new Date(base + i),
    }))
  );
  return true;
}

/**
 * Una oportunidad recién creada, sin responsable, toma a las personas del
 * chat. Nunca lanza: si algo falla, la oportunidad queda como se creó.
 */
export async function heredarResponsablesDelChat(
  organizationId: string,
  oportunidadId: string,
  contactId: string | null
): Promise<void> {
  if (!contactId) return;
  try {
    const chat = await responsablesDelChat(organizationId, contactId);
    if (!chat.principal) return;
    const [op] = await getDb()
      .select({ id: schema.oportunidad.id })
      .from(schema.oportunidad)
      .where(
        scoped(
          schema.oportunidad.organizationId,
          organizationId,
          eq(schema.oportunidad.id, oportunidadId),
          isNull(schema.oportunidad.responsableUserId),
          eq(schema.oportunidad.responsableIa, false)
        )
      )
      .limit(1);
    if (!op) return;
    // Import diferido: responsables → tareas → sugerencias no vuelve a cargar este módulo.
    const { cambiarResponsable, cambiarSecundarios } = await import("@/server/responsables");
    // Con la IA a cargo del chat, la oportunidad nace a cargo de la IA.
    if (await cambiarResponsable(organizationId, oportunidadId, chat.principal, null)) {
      if (chat.secundarios.length) await cambiarSecundarios(organizationId, oportunidadId, chat.secundarios);
    }
  } catch (err) {
    console.warn("[chat-asignado] no se heredaron los responsables:", err instanceof Error ? err.message : err);
  }
}
