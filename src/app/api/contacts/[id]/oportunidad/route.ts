import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { motivoDesconocido, motivoValido } from "@/server/motivos-cierre";
import {
  MAX_AMBIENTES,
  VALORES_ESTADO_OPORTUNIDAD,
  type EstadoOportunidad,
} from "@/lib/ventas";
import {
  abrirOportunidad,
  actualizarOportunidadDelChat,
  estadoComercialDelContacto,
} from "@/server/oportunidades";
import { VentasError } from "@/server/ventas";
import { revisarCambio } from "@/server/vocabulario";
import { alcanceDe, noEncontrado, puedeVerContacto } from "@/server/acceso";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/**
 * 068 — El estado comercial de un contacto, para el panel del chat: su tipo,
 * la oportunidad abierta (con etapa e interés) y cuántas tuvo antes.
 */
export const GET = withAuth(async (session, _req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  if (!(await puedeVerContacto(alcanceDe(session), id))) return noEncontrado("Ese contacto");
  const estado = await estadoComercialDelContacto(session.organizationId, id);
  if (!estado) return apiError(404, "not_found", "Contacto no encontrado");
  return Response.json(estado);
});

/** Abre una oportunidad nueva (solo para un Lead sin otra abierta). */
export const POST = withAuth(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  if (!(await puedeVerContacto(alcanceDe(session), id))) return noEncontrado("Ese contacto");
  // v4 — Lo que busca: Venta, Alquiler o Inmobiliaria (opcional).
  const cuerpo = (await req.json().catch(() => null)) as { tipo?: unknown } | null;
  const tipo = cuerpo?.tipo === "venta" || cuerpo?.tipo === "alquiler" || cuerpo?.tipo === "inmobiliaria" ? cuerpo.tipo : null;
  try {
    await abrirOportunidad(
      session.organizationId,
      id,
      { fuente: "persona", userId: session.userId },
      tipo
    );
    return Response.json(await estadoComercialDelContacto(session.organizationId, id), {
      status: 201,
    });
  } catch (err) {
    if (err instanceof VentasError) return apiError(err.status, err.code, err.message);
    throw err;
  }
});

const patchSchema = z.object({
  oportunidadId: z.string().min(1),
  estado: z
    .enum(VALORES_ESTADO_OPORTUNIDAD as [EstadoOportunidad, ...EstadoOportunidad[]])
    .optional(),
  // War — configurables: se valida contra Ajustes → Motivos de cierre.
  motivoCierre: z.string().trim().min(1).max(80).nullable().optional(),
  edificioIds: z.array(z.string().min(1)).max(50).optional(),
  /** 0047 — Ambientes de interés (números). */
  ambientes: z.array(z.number().int().min(1).max(MAX_AMBIENTES)).max(MAX_AMBIENTES).optional(),
  /** 0047 — Tipologías de interés (unidades tipo «1A»). */
  tipologiasUnidad: z.array(z.string().trim().min(1).max(30)).max(30).optional(),
  /** v7 — El origen se puede cambiar a mano (uno de Configuración → Orígenes). */
  origen: z.string().trim().min(1).max(80).nullable().optional(),
  /** v16 — El tipo, desde la página de la oportunidad. */
  tipo: z.enum(["venta", "alquiler", "inmobiliaria"]).optional(),
});

/** Lo que una persona cambia desde el chat: etapa, cierre e interés. */
export const PATCH = withAuth(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  if (!(await puedeVerContacto(alcanceDe(session), id))) return noEncontrado("Ese contacto");
  const body = await parseBody(req, patchSchema);
  if (!body.ok) return body.response;
  if (!(await motivoValido(session.organizationId, body.data.motivoCierre))) {
    const e = motivoDesconocido(body.data.motivoCierre!);
    return apiError(e.status, e.code, e.message);
  }
  // 071 — La etapa se revisa contra el vocabulario; el motivo, contra Ajustes (arriba).
  const problema = await revisarCambio(session.organizationId, body.data.oportunidadId, {
    estado: body.data.estado,
    // v8 — Con el motivo: sin él, «motivo obligatorio» nunca lo veía y no dejaba cerrar.
    motivoCierre: body.data.motivoCierre,
  });
  if (problema) return apiError(422, "invalid_body", problema);
  try {
    await actualizarOportunidadDelChat({
      organizationId: session.organizationId,
      ...body.data,
      userId: session.userId,
    });
    return Response.json(await estadoComercialDelContacto(session.organizationId, id));
  } catch (err) {
    if (err instanceof VentasError) return apiError(err.status, err.code, err.message);
    throw err;
  }
});
