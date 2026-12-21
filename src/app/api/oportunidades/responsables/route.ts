import { leerColoresEquipo } from "@/server/colores-equipo";
import { colorDePersona } from "@/lib/colores-equipo";
import { withAuth } from "@/lib/api";
import { esAdmin } from "@/lib/auth/roles";
import { listarResponsables, nombreDelAgente } from "@/server/responsables";

export const dynamic = "force-dynamic";

/** Quiénes pueden ser responsables de una oportunidad (el equipo) y si quien mira los puede asignar. */
export const GET = withAuth(async (session) => {
  // v18 — Con el color de cada uno (Configuración → Equipo).
  const colores = await leerColoresEquipo(session.organizationId);
  return Response.json({
    responsables: (await listarResponsables(session.organizationId)).map((r) => ({
      ...r,
      color: colorDePersona(r.userId, colores),
    })),
    colorAgente: colorDePersona("ia", colores),
    admin: esAdmin(session.role),
    /** 0051 — El agente de IA también puede llevar una oportunidad. */
    agente: await nombreDelAgente(session.organizationId),
  });
});
