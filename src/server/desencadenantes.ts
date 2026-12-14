import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { etapaPorDesencadenantes, type Desencadenante } from "@/lib/desencadenantes";
import type { EstadoOportunidad } from "@/lib/ventas";

/**
 * v13 — Desencadenantes: cuando una tarea pasa a un estado, la oportunidad
 * sube de etapa (Configuración → Plantillas de tareas). Lo puro, en
 * `lib/desencadenantes.ts`.
 */

export async function leerDesencadenantes(organizationId: string): Promise<Desencadenante[]> {
  const [f] = await getDb()
    .select({ d: schema.ventasAjustes.desencadenantesTareas })
    .from(schema.ventasAjustes)
    .where(eq(schema.ventasAjustes.organizationId, organizationId))
    .limit(1);
  return (f?.d ?? []) as Desencadenante[];
}

export async function guardarDesencadenantes(organizationId: string, lista: Desencadenante[]): Promise<Desencadenante[]> {
  const valores = { desencadenantesTareas: lista, updatedAt: new Date() };
  await getDb()
    .insert(schema.ventasAjustes)
    .values({ organizationId, ...valores })
    .onConflictDoUpdate({ target: schema.ventasAjustes.organizationId, set: valores });
  return lista;
}

/**
 * Aplica los desencadenantes a una tarea que acaba de pasar a `estado`. Nunca
 * lanza: si algo falla, la tarea queda como se guardó.
 */
export async function aplicarDesencadenantes(organizationId: string, tareaId: string, estado: string): Promise<void> {
  try {
    const lista = await leerDesencadenantes(organizationId);
    if (lista.length === 0) return;
    const db = getDb();
    const [t] = await db
      .select({
        tipo: schema.tareaVenta.tipo,
        plantillaId: schema.tareaVenta.plantillaId,
        oportunidadId: schema.tareaVenta.oportunidadId,
      })
      .from(schema.tareaVenta)
      .where(scoped(schema.tareaVenta.organizationId, organizationId, eq(schema.tareaVenta.id, tareaId)))
      .limit(1);
    if (!t?.oportunidadId) return;
    const [op] = await db
      .select({ estado: schema.oportunidad.estado })
      .from(schema.oportunidad)
      .where(scoped(schema.oportunidad.organizationId, organizationId, eq(schema.oportunidad.id, t.oportunidadId)))
      .limit(1);
    if (!op) return;
    const destino = etapaPorDesencadenantes(lista, { tipo: t.tipo, plantillaId: t.plantillaId, estado }, op.estado as EstadoOportunidad);
    if (!destino) return;
    // Import diferido: el historial importa módulos que importan las tareas.
    const { cambiarEstadoOportunidad } = await import("@/server/oportunidad-historial");
    await cambiarEstadoOportunidad({
      organizationId,
      oportunidadId: t.oportunidadId,
      destino,
      actor: { fuente: "sistema" },
    });
  } catch (err) {
    console.warn("[desencadenantes] no se aplicó:", err instanceof Error ? err.message : err);
  }
}
