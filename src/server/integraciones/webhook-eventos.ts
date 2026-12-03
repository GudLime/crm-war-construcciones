import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { scoped } from "@/lib/db/tenant";
import { ESTADOS_OPORTUNIDAD, type EstadoOportunidad } from "@/lib/ventas";

/**
 * War — Aviso de cambios de estado de una oportunidad a un webhook externo.
 *
 * Existe para devolverle a Meta (Conversions API para leads) en qué quedó cada
 * lead de un formulario: el webhook es un escenario de Make que filtra los de
 * «Meta Ads» y manda el evento con el nombre del estado. Antes lo disparaba
 * Notion; ahora sale del CRM, que es donde se mueve la oportunidad.
 *
 * Reglas:
 *
 * 1. **Apagado por defecto.** Sin `OPORTUNIDAD_WEBHOOK_URL` (o con una URL que
 *    no sea https) no se manda nada: el CRM funciona igual.
 * 2. **Nunca frena la operación.** Se dispara después de registrar el evento,
 *    sin esperarlo, y ningún fallo (red, Make caído, base) llega a quien movió
 *    la oportunidad. Reintenta unas pocas veces y después solo lo anota.
 * 3. **Manda todo; filtra el receptor.** Sale en cada creación, cambio,
 *    cierre y reapertura, de cualquier origen. Qué estados y qué orígenes le
 *    importan a Meta lo decide el escenario, no el CRM.
 * 4. **Los datos se leen al mandar**, no se copian del momento del cambio: el
 *    lead ID de un formulario se guarda después de crear la oportunidad, así
 *    que el de la creación viene aparte (`leadIdDeCreacion`).
 */

export type TipoCambio = "creada" | "estado" | "cerrada" | "reabierta";

const TIPOS_QUE_AVISAN = new Set<string>(["creada", "estado", "cerrada", "reabierta"]);

/** Esperas entre reintentos (ms). Tres intentos en total. */
const ESPERAS_MS = [2_000, 15_000];
const TIMEOUT_MS = 10_000;

export type PayloadEventoOportunidad = {
  /** Id del evento del historial: sirve para descartar duplicados del lado receptor. */
  eventId: string;
  tipoCambio: TipoCambio;
  /** Nombre visible del estado («En charlas»): es el nombre del evento en Meta. */
  evento: string;
  estado: EstadoOportunidad;
  estadoAnterior: EstadoOportunidad | null;
  /** ISO 8601. */
  occurredAt: string;
  oportunidadId: string;
  oportunidadUrl: string;
  origen: string | null;
  edificio: string | null;
  /** Último lead ID de formulario de la oportunidad (o el de la creación). */
  leadId: string | null;
  nombre: string | null;
  email: string | null;
  telefono: string | null;
};

export function etiquetaEstado(estado: string): string {
  return ESTADOS_OPORTUNIDAD.find((e) => e.value === estado)?.label ?? estado;
}

/** La URL configurada, o `null` si está vacía o no es https (no se manda nada). */
export function urlWebhookEventos(valor: string | undefined): string | null {
  const v = valor?.trim();
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Arma el cuerpo. Pura, para fijarla en un test. */
export function armarPayload(input: {
  eventId: string;
  tipoCambio: TipoCambio;
  estado: EstadoOportunidad;
  estadoAnterior: EstadoOportunidad | null;
  occurredAt: Date;
  appBaseUrl: string;
  oportunidad: { id: string; origen: string | null };
  edificio: string | null;
  leadId: string | null;
  contacto: { name: string | null; email: string | null; phone: string | null } | null;
}): PayloadEventoOportunidad {
  const base = input.appBaseUrl.replace(/\/+$/, "");
  return {
    eventId: input.eventId,
    tipoCambio: input.tipoCambio,
    evento: etiquetaEstado(input.estado),
    estado: input.estado,
    estadoAnterior: input.estadoAnterior,
    occurredAt: input.occurredAt.toISOString(),
    oportunidadId: input.oportunidad.id,
    oportunidadUrl: `${base}/oportunidades/${input.oportunidad.id}`,
    origen: input.oportunidad.origen,
    edificio: input.edificio,
    leadId: input.leadId?.trim() || null,
    nombre: input.contacto?.name?.trim() || null,
    email: input.contacto?.email?.trim() || null,
    telefono: input.contacto?.phone?.trim() || null,
  };
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function enviar(url: string, payload: PayloadEventoOportunidad): Promise<void> {
  let ultimoError = "";
  for (let intento = 0; intento <= ESPERAS_MS.length; intento++) {
    if (intento > 0) await esperar(ESPERAS_MS[intento - 1]!);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.ok) return;
      ultimoError = `HTTP ${res.status}`;
      // Un 4xx no se arregla reintentando (salvo 429).
      if (res.status >= 400 && res.status < 500 && res.status !== 429) break;
    } catch (err) {
      ultimoError = err instanceof Error ? err.message : String(err);
    }
  }
  console.warn(
    `[webhook-eventos] no se pudo avisar «${payload.evento}» de ${payload.oportunidadId}: ${ultimoError}`
  );
}

async function avisar(input: {
  url: string;
  organizationId: string;
  eventId: string;
  tipoCambio: TipoCambio;
  oportunidadId: string;
  estadoHasta: EstadoOportunidad;
  estadoDesde: EstadoOportunidad | null;
  occurredAt: Date;
  leadIdDeCreacion: string | null;
}): Promise<void> {
  const db = getDb();
  const [op] = await db
    .select()
    .from(schema.oportunidad)
    .where(
      scoped(
        schema.oportunidad.organizationId,
        input.organizationId,
        eq(schema.oportunidad.id, input.oportunidadId)
      )
    )
    .limit(1);
  if (!op) return;

  const [contacto] = op.contactId
    ? await db
        .select({ name: schema.contact.name, email: schema.contact.email, phone: schema.contact.phone })
        .from(schema.contact)
        .where(
          scoped(schema.contact.organizationId, input.organizationId, eq(schema.contact.id, op.contactId))
        )
        .limit(1)
    : [];

  const [edificio] = op.edificioId
    ? await db
        .select({ nombre: schema.edificio.nombre })
        .from(schema.edificio)
        .where(
          scoped(schema.edificio.organizationId, input.organizationId, eq(schema.edificio.id, op.edificioId))
        )
        .limit(1)
    : [];

  const [lead] = await db
    .select({ leadId: schema.oportunidadLead.leadId })
    .from(schema.oportunidadLead)
    .where(
      and(
        eq(schema.oportunidadLead.organizationId, input.organizationId),
        eq(schema.oportunidadLead.oportunidadId, op.id)
      )
    )
    .orderBy(desc(schema.oportunidadLead.recibidoAt))
    .limit(1);

  const payload = armarPayload({
    eventId: input.eventId,
    tipoCambio: input.tipoCambio,
    estado: input.estadoHasta,
    estadoAnterior: input.estadoDesde,
    occurredAt: input.occurredAt,
    appBaseUrl: getEnv().APP_BASE_URL,
    oportunidad: { id: op.id, origen: op.origen },
    edificio: edificio?.nombre ?? null,
    leadId: lead?.leadId ?? input.leadIdDeCreacion,
    contacto: contacto ?? null,
  });
  await enviar(input.url, payload);
}

/**
 * Se llama desde `registrarEvento` con cada evento del historial. Ignora los
 * que no son de estado. No espera nada ni lanza nunca.
 */
export function avisarEventoOportunidad(input: {
  organizationId: string;
  eventId: string;
  tipo: string;
  oportunidadId: string;
  estadoHasta: string | null | undefined;
  estadoDesde: string | null | undefined;
  occurredAt: Date;
  datos?: Record<string, unknown> | null;
}): void {
  try {
    if (!TIPOS_QUE_AVISAN.has(input.tipo) || !input.estadoHasta) return;
    const url = urlWebhookEventos(getEnv().OPORTUNIDAD_WEBHOOK_URL);
    if (!url) return;
    const leadIdDeCreacion =
      typeof input.datos?.leadId === "string" ? (input.datos.leadId as string) : null;
    void avisar({
      url,
      organizationId: input.organizationId,
      eventId: input.eventId,
      tipoCambio: input.tipo as TipoCambio,
      oportunidadId: input.oportunidadId,
      estadoHasta: input.estadoHasta as EstadoOportunidad,
      estadoDesde: (input.estadoDesde ?? null) as EstadoOportunidad | null,
      occurredAt: input.occurredAt,
      leadIdDeCreacion,
    }).catch((err) => {
      console.warn(
        `[webhook-eventos] falló el aviso de ${input.oportunidadId}: ${err instanceof Error ? err.message : err}`
      );
    });
  } catch (err) {
    console.warn(`[webhook-eventos] ${err instanceof Error ? err.message : err}`);
  }
}
