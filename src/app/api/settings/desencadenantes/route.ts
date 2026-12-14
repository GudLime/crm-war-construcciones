import { parseBody, withAdmin } from "@/lib/api";
import { desencadenantesSchema, type Desencadenante } from "@/lib/desencadenantes";
import { guardarDesencadenantes, leerDesencadenantes } from "@/server/desencadenantes";

export const dynamic = "force-dynamic";

/** v13 — Configuración → Plantillas de tareas: los desencadenantes (estado de tarea → etapa). */
export const GET = withAdmin(async (session) => {
  return Response.json({ desencadenantes: await leerDesencadenantes(session.organizationId) });
});

export const PUT = withAdmin(async (session, req: Request) => {
  const body = await parseBody(req, desencadenantesSchema);
  if (!body.ok) return body.response;
  const lista = body.data.desencadenantes as Desencadenante[];
  return Response.json({ desencadenantes: await guardarDesencadenantes(session.organizationId, lista) });
});
