import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { esColorValido } from "@/lib/colores-equipo";

/** v18 — Los colores elegidos del equipo (id de usuario o "ia" → #rrggbb). */
export async function leerColoresEquipo(organizationId: string): Promise<Record<string, string>> {
  const [f] = await getDb()
    .select({ colores: schema.ventasAjustes.coloresEquipo })
    .from(schema.ventasAjustes)
    .where(eq(schema.ventasAjustes.organizationId, organizationId))
    .limit(1);
  return f?.colores ?? {};
}

export async function guardarColorEquipo(organizationId: string, id: string, color: string): Promise<Record<string, string>> {
  if (!esColorValido(color)) throw new Error("color inválido");
  const colores = { ...(await leerColoresEquipo(organizationId)), [id]: color.toLowerCase() };
  const valores = { coloresEquipo: colores, updatedAt: new Date() };
  await getDb()
    .insert(schema.ventasAjustes)
    .values({ organizationId, ...valores })
    .onConflictDoUpdate({ target: schema.ventasAjustes.organizationId, set: valores });
  return colores;
}
