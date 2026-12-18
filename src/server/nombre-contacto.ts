import { and, eq, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

/**
 * v17 — La oportunidad lleva siempre el nombre de su contacto: cuando el
 * contacto cambia de nombre (a mano, por el formulario de Meta Ads o por su
 * perfil de WhatsApp), sus oportunidades lo siguen.
 */
export async function nombreDelContactoEnSusOportunidades(
  organizationId: string,
  contactId: string,
  nombre: string
): Promise<void> {
  const limpio = nombre.trim();
  if (!limpio) return;
  await getDb()
    .update(schema.oportunidad)
    .set({ nombre: limpio.slice(0, 200), updatedAt: new Date() })
    .where(
      scoped(
        schema.oportunidad.organizationId,
        organizationId,
        and(eq(schema.oportunidad.contactId, contactId), isNotNull(schema.oportunidad.contactId))
      )
    );
}
