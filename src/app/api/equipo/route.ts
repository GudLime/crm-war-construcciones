import { z } from "zod";
import { apiError, parseBody, withAdmin, withAuth } from "@/lib/api";
import { esAdmin } from "@/lib/auth/roles";
import { listarEquipo } from "@/server/ventas";
import { nombreDelAgente } from "@/server/responsables";
import { guardarColorEquipo, leerColoresEquipo } from "@/server/colores-equipo";

export const dynamic = "force-dynamic";

/**
 * El equipo de la organización (para elegir y filtrar responsables) y quién
 * mira. v18 — Con el color de cada uno y el nombre del agente («ia»).
 */
export const GET = withAuth(async (session) => {
  const [equipo, colores, agente] = await Promise.all([
    listarEquipo(session.organizationId),
    leerColoresEquipo(session.organizationId),
    nombreDelAgente(session.organizationId).catch(() => "Agente"),
  ]);
  return Response.json({
    equipo,
    yo: session.userId,
    admin: esAdmin(session.role),
    colores,
    agente,
  });
});

const colorSchema = z.object({
  /** Un id de usuario del equipo o "ia". */
  id: z.string().min(1).max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});

/** v18 — Configuración → Equipo: el color de una persona (o del agente). */
export const PATCH = withAdmin(async (session, req: Request) => {
  const body = await parseBody(req, colorSchema);
  if (!body.ok) return body.response;
  if (body.data.id !== "ia") {
    const equipo = await listarEquipo(session.organizationId);
    if (!equipo.some((m) => m.userId === body.data.id)) return apiError(404, "not_found", "Esa persona no es del equipo");
  }
  const colores = await guardarColorEquipo(session.organizationId, body.data.id, body.data.color);
  return Response.json({ colores });
});
