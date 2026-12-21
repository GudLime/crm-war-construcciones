import { and, desc, eq, gt, sql, type SQL } from "drizzle-orm";
import { aOportunidadDeLista, type OportunidadDeLista } from "@/lib/bandeja-archivo";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { isWindowOpen, replyWindow, windowRemainingMs } from "@/server/inbox/window";
import { capabilitiesFor, windowMsFor } from "@/server/channels/capabilities";
import type { ConversationDto } from "@/lib/types";
import { pantallaOculta } from "@/lib/vocabulario";
import { vocabulario } from "@/server/vocabulario";

/**
 * 018 — El anuncio de origen viaja con la conversación. La llave única
 * (organización, conversación) garantiza a lo más una fila por renglón, así
 * que el LEFT JOIN no multiplica la lista.
 */
const anuncioDeLaConversacion = and(
  eq(schema.adAttribution.organizationId, schema.conversation.organizationId),
  eq(schema.adAttribution.conversationId, schema.conversation.id)
);

const anuncioDeLista = {
  id: schema.adAttribution.id,
  headline: schema.adAttribution.headline,
  sourceId: schema.adAttribution.sourceId,
  sourceType: schema.adAttribution.sourceType,
};

function aAnuncioDeLista(
  fila: {
    id: string | null;
    headline: string | null;
    sourceId: string | null;
    sourceType: string | null;
  } | null
): ConversationDto["anuncio"] {
  // Sin fila, drizzle devuelve el objeto con todo en null (o null a secas).
  if (!fila?.id) return null;
  return {
    headline: fila.headline,
    sourceId: fila.sourceId,
    sourceType: fila.sourceType,
  };
}

export async function listConversations(
  organizationId: string,
  since?: Date,
  /** Visibilidad por rol / filtro por responsable (`server/acceso.ts`). */
  visibles?: SQL
): Promise<ConversationDto[]> {
  const db = getDb();
  // 064 — `organization_id` primero: es la primera columna de
  // `message_org_conv_idx`. Sin ella Postgres recorre TODOS los mensajes por
  // cada conversación de la lista (segundos con unas decenas de miles).
  const previewSql = sql<string | null>`(
    select coalesce(m.text, m.type)
    from message m
    where m.organization_id = ${schema.conversation.organizationId}
      and m.conversation_id = ${schema.conversation.id}
    order by m.created_at desc
    limit 1
  )`;
  // v19 — Derivado por la IA (no por una respuesta desde el teléfono) y sin
  // ninguna respuesta de una persona desde la derivación.
  const derivadoSql = sql<boolean>`(
    ${schema.conversation.handoffAt} is not null
    and coalesce(${schema.conversation.handoffReason}, '') <> 'manual_reply'
    and not exists (
      select 1 from message m
      where m.organization_id = ${schema.conversation.organizationId}
        and m.conversation_id = ${schema.conversation.id}
        and m.direction = 'out'
        and m.origin <> 'ai'
        and m.created_at >= ${schema.conversation.handoffAt}
    )
  )`;
  const stageSql = sql<string | null>`(
    select s.name from lead l
    join pipeline_stage s on s.id = l.stage_id
    where l.contact_id = ${schema.contact.id}
    limit 1
  )`;

  // v8 — La oportunidad que representa al contacto en la lista: la abierta,
  // y si no hay, la última cerrada.
  const oportunidadSql = sql<OportunidadDeLista | null>`(
    select json_build_object(
      'estado', o.estado, 'origen', o.origen, 'tipo', o.tipo,
      'cerradaAt', (extract(epoch from o.cerrada_at) * 1000)::bigint,
      'edificioIds', (select json_agg(oe.edificio_id) from oportunidad_edificio oe where oe.oportunidad_id = o.id)
    )
    from oportunidad o
    where o.organization_id = ${schema.conversation.organizationId}
      and o.contact_id = ${schema.contact.id}
    order by (o.cerrada_at is null) desc, o.updated_at desc
    limit 1
  )`;

  // v18 — Quién lo lleva: el principal y los secundarios de la oportunidad
  // abierta o, sin oportunidad abierta, los del chat (o la IA).
  const responsablesSql = sql<{ principal: string | null; secundarios: string[] | null } | null>`coalesce(
    (
      select json_build_object(
        'principal', case when o.responsable_ia then 'ia' else o.responsable_user_id end,
        'secundarios', (select json_agg(s.user_id) from oportunidad_secundario s where s.oportunidad_id = o.id)
      )
      from oportunidad o
      where o.organization_id = ${schema.conversation.organizationId}
        and o.contact_id = ${schema.contact.id}
        and o.cerrada_at is null
      order by o.updated_at desc
      limit 1
    ),
    (
      select json_build_object(
        'principal', case when ${schema.contact.chatIa} then 'ia' else (
          select cr.user_id from contacto_responsable cr
          where cr.contact_id = ${schema.contact.id} order by cr.principal desc, cr.at limit 1
        ) end,
        'secundarios', case when ${schema.contact.chatIa} then null else (
          select json_agg(cr.user_id) from contacto_responsable cr
          where cr.contact_id = ${schema.contact.id} and not cr.principal
        ) end
      )
    )
  )`;

  const rows = await db
    .select({
      conversation: schema.conversation,
      contact: schema.contact,
      preview: previewSql,
      derivado: derivadoSql,
      responsables: responsablesSql,
      stageName: stageSql,
      anuncio: anuncioDeLista,
      oportunidad: oportunidadSql,
    })
    .from(schema.conversation)
    .innerJoin(
      schema.contact,
      eq(schema.conversation.contactId, schema.contact.id)
    )
    .leftJoin(schema.adAttribution, anuncioDeLaConversacion)
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.isTest, false),
        since ? gt(schema.conversation.updatedAt, since) : undefined,
        visibles
      )
    )
    .orderBy(desc(sql`coalesce(${schema.conversation.lastMessageAt}, ${schema.conversation.createdAt})`));

  // Cambios 26/11 — Con el Pipeline oculto (un restaurante), la etapa del
  // embudo no se muestra: confundía con las etapas de la reserva.
  const sinEmbudo = pantallaOculta(await vocabulario(), "pipeline");
  return rows.map((r) =>
    serializeConversation(
      r.conversation,
      r.contact,
      r.preview,
      sinEmbudo ? null : r.stageName,
      aAnuncioDeLista(r.anuncio),
      aOportunidadDeLista(r.oportunidad, r.conversation.lastInboundAt, (r.contact.tiposContacto ?? []).includes("comprador")),
      r.responsables?.principal
        ? { principal: r.responsables.principal, secundarios: r.responsables.secundarios ?? [] }
        : null,
      Boolean(r.derivado)
    )
  );
}



export async function getConversation(
  organizationId: string,
  conversationId: string
) {
  const db = getDb();
  const rows = await db
    .select({
      conversation: schema.conversation,
      contact: schema.contact,
      anuncio: anuncioDeLista,
    })
    .from(schema.conversation)
    .innerJoin(
      schema.contact,
      eq(schema.conversation.contactId, schema.contact.id)
    )
    .leftJoin(schema.adAttribution, anuncioDeLaConversacion)
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.id, conversationId)
      )
    )
    .limit(1);
  const row = rows[0];
  return row ? { ...row, anuncio: aAnuncioDeLista(row.anuncio) } : null;
}

export async function listMessages(
  organizationId: string,
  conversationId: string,
  since?: Date
) {
  const db = getDb();
  return db
    .select({ message: schema.message, media: schema.mediaAsset })
    .from(schema.message)
    .leftJoin(
      schema.mediaAsset,
      eq(schema.message.mediaAssetId, schema.mediaAsset.id)
    )
    .where(
      scoped(
        schema.message.organizationId,
        organizationId,
        eq(schema.message.conversationId, conversationId),
        since ? gt(schema.message.createdAt, since) : undefined
      )
    )
    .orderBy(schema.message.createdAt);
}

export function serializeConversation(
  c: typeof schema.conversation.$inferSelect,
  contact: typeof schema.contact.$inferSelect,
  preview: string | null = null,
  stageName: string | null = null,
  anuncio: ConversationDto["anuncio"] = null,
  oportunidad: ConversationDto["oportunidad"] = null,
  responsables: ConversationDto["responsables"] = null,
  derivadoPendiente = false
): ConversationDto {
  const caps = capabilitiesFor(c.channel);
  // 024: la extensión humana solo existe en los canales que la declaran.
  const reply =
    caps.humanAgentWindowMs !== null
      ? replyWindow(c.channel, c.lastInboundAt)
      : null;
  return {
    id: c.id,
    channel: c.channel,
    contact: {
      id: contact.id,
      name: contact.name,
      phone: contact.phone,
      deLaEmpresa: (contact.tiposContacto ?? []).includes("propio"),
      comprador: (contact.tiposContacto ?? []).includes("comprador"),
      tiposContacto: contact.tiposContacto ?? [],
    },
    stageName,
    oportunidad,
    responsables,
    aiEnabled: c.aiEnabled,
    handoffAt: c.handoffAt?.toISOString() ?? null,
    handoffReason: c.handoffReason,
    lastInboundAt: c.lastInboundAt?.toISOString() ?? null,
    lastMessageAt: c.lastMessageAt?.toISOString() ?? null,
    unreadCount: c.unreadCount,
    // 022: la ventana es la del canal (48 h en TikTok, 24 en los demás).
    windowOpen: isWindowOpen(c.lastInboundAt, new Date(), windowMsFor(c.channel)),
    windowRemainingMs: windowRemainingMs(
      c.lastInboundAt,
      new Date(),
      windowMsFor(c.channel)
    ),
    humanWindow: reply
      ? { open: reply.humanAgentTag, remainingMs: reply.humanAgentTag ? reply.operatorRemainingMs : 0 }
      : null,
    composer: {
      media: caps.outboundMedia,
      structured: caps.structuredMessages,
      // 039: la UI solo ofrece «Responder» donde el canal cita.
      quoteReply: caps.quoteReplies,
    },
    preview,
    derivadoPendiente,
    anuncio,
    archivada: Boolean(c.archivadaAt),
  };
}

export async function updateConversation(
  organizationId: string,
  conversationId: string,
  patch: { aiEnabled?: boolean; reactivate?: boolean; markRead?: boolean; archivada?: boolean }
) {
  const db = getDb();
  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (patch.aiEnabled !== undefined) set.aiEnabled = patch.aiEnabled;
  if (patch.reactivate) {
    set.handoffAt = null;
    set.handoffReason = null;
    // 0052 — Con la IA de vuelta, deja de ser una derivación.
    set.handoffResumen = null;
    set.tomadaPorUserId = null;
    set.tomadaAt = null;
    set.aiEnabled = patch.aiEnabled ?? true;
  }
  if (patch.markRead) set.unreadCount = 0;
  // v12 — Archivar a mano (un mensaje nuevo del contacto la desarchiva).
  if (patch.archivada !== undefined) set.archivadaAt = patch.archivada ? new Date() : null;

  const updated = await db
    .update(schema.conversation)
    .set(set)
    .where(
      and(
        eq(schema.conversation.organizationId, organizationId),
        eq(schema.conversation.id, conversationId)
      )
    )
    .returning();
  return updated[0] ?? null;
}
