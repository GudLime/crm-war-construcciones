import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { ESTADOS_ABIERTOS, iaAtiende } from "@/lib/ventas";
import { programarLector } from "@/server/lector";
import { esDeLaEmpresa } from "@/server/de-la-empresa";
import { encolarDespacho } from "@/server/dispatch/outbox";
import { iniciarWorker, programarTanda } from "@/server/dispatch/worker";
import { despachoActivo } from "@/server/brains/config";

/**
 * 021 — El enganche de la ingesta: un mensaje entrante real ya está en la
 * bandeja y hay un cerebro configurado, así que su turno se ENCOLA.
 *
 * 036 — Desde que el CRM no trae agente, este es el único camino por el que
 * alguien contesta, y el interruptor de la pantalla Agente
 * (`agent_profile.enabled`) decide si se toma: apagado, la conversación
 * queda en la bandeja para una persona.
 *
 * Nunca lanza. Corre al final de la ingesta, dentro del `after()` del webhook:
 * una excepción aquí no puede costarle a ese payload los mensajes que vengan
 * detrás. Lo que no se encoló sigue en la bandeja.
 */
export async function despacharAlCerebro(
  conversationId: string,
  organizationId: string,
  messageId: string
): Promise<void> {
  try {
    const [conv] = await getDb()
      .select({
        aiEnabled: schema.conversation.aiEnabled,
        handoffAt: schema.conversation.handoffAt,
        isTest: schema.conversation.isTest,
        contactId: schema.conversation.contactId,
      })
      .from(schema.conversation)
      .where(
        and(
          eq(schema.conversation.id, conversationId),
          eq(schema.conversation.organizationId, organizationId)
        )
      )
      .limit(1);
    if (!conv) return;

    // Pausada por una persona o traspasada por el agente: no se despacha. Es
    // la misma bandera que respeta `/api/bot/messages`, y aquí la respeta
    // cualquier cerebro sin tener que acordarse. El Laboratorio no pasa por la
    // ingesta, pero una conversación de prueba no sale del CRM por ningún
    // camino.
    if (conv.isTest) return;
    // v7 — Un contacto de la empresa: no contesta la IA ni lo lee el lector.
    if (await esDeLaEmpresa(organizationId, conv.contactId)) return;
    // v7 — El lector lee cada ráfaga, conteste quien conteste: arma y avanza
    // la oportunidad (el agente no avanza la etapa).
    programarLector(organizationId, conversationId);
    // v4 — Cuando no lee el agente, lee el lector: arma la oportunidad sin
    // contestar nada.
    if (!conv.aiEnabled || conv.handoffAt) return;

    const [perfil] = await getDb()
      .select({ enabled: schema.agentProfile.enabled })
      .from(schema.agentProfile)
      .where(eq(schema.agentProfile.organizationId, organizationId))
      .limit(1);
    if (!perfil?.enabled) return;

    // v14 — La IA es un operador más: contesta solo lo que tiene asignado (la
    // oportunidad abierta a su cargo o, sin oportunidad, el chat). Si se le
    // asigna un chat, contesta desde el próximo mensaje; si se le saca, deja.
    const [contacto] = await getDb()
      .select({ tiposContacto: schema.contact.tiposContacto, chatIa: schema.contact.chatIa })
      .from(schema.contact)
      .where(
        and(
          eq(schema.contact.organizationId, organizationId),
          eq(schema.contact.id, conv.contactId)
        )
      )
      .limit(1);
    const abiertas = await getDb()
      .select({ responsableIa: schema.oportunidad.responsableIa })
      .from(schema.oportunidad)
      .where(
        and(
          eq(schema.oportunidad.organizationId, organizationId),
          eq(schema.oportunidad.contactId, conv.contactId),
          inArray(schema.oportunidad.estado, [...ESTADOS_ABIERTOS])
        )
      );
    if (
      !iaAtiende({
        tipos: contacto?.tiposContacto ?? [],
        oportunidadesAbiertas: abiertas,
        chatIa: contacto?.chatIa ?? false,
      })
    ) {
      return;
    }

    // 025 — El despacho anota qué entrante lo provoca: es lo que le debe al
    // cerebro, aunque después la conversación tenga una respuesta.
    const { notBefore } = await encolarDespacho({
      organizationId,
      conversationId,
      messageIds: [messageId],
    });
    iniciarWorker();
    // Que despierte justo cuando la ventana venza, no en su siguiente barrido.
    programarTanda(notBefore);
  } catch (err) {
    console.error("[despacho] no se pudo encolar el turno:", err);
  }
}

/** La ventana de servicio de WhatsApp: pasado esto, solo plantillas. */
const VENTANA_MS = 24 * 60 * 60 * 1000;

/**
 * Qué mensaje le debe la IA a un chat recién asignado, o null.
 *
 * Solo el último mensaje y solo si es del cliente (nadie contestó después),
 * está dentro de la ventana de 24 h y no se le pasó ya al cerebro.
 */
export function mensajePendienteParaLaIa(
  ultimo: { id: string; direction: "in" | "out"; createdAt: Date } | undefined,
  yaDespachado: boolean,
  ahora: Date = new Date()
): string | null {
  if (!ultimo || ultimo.direction !== "in" || yaDespachado) return null;
  if (ahora.getTime() - ultimo.createdAt.getTime() > VENTANA_MS) return null;
  return ultimo.id;
}

/**
 * Cuando la asignación AUTOMÁTICA le da a la IA una oportunidad, el mensaje
 * del cliente que quedó sin contestar se le pasa al cerebro en ese momento.
 *
 * Sin esto, un lead de formulario cuyo WhatsApp llegaba unos segundos antes
 * que el formulario (la oportunidad todavía no existía, así que la IA no
 * tenía el chat) se quedaba sin respuesta: la IA espera el próximo mensaje,
 * y el lead no vuelve a escribir. La asignación a mano sigue esperando el
 * próximo mensaje (v14).
 *
 * Pasa por `despacharAlCerebro`, con todos sus cortes (chat pausado,
 * traspasado, de prueba, agente apagado). Nunca lanza.
 */
export async function despacharPendienteALaIa(organizationId: string, contactId: string): Promise<void> {
  try {
    if (!despachoActivo()) return;
    const db = getDb();
    const [conv] = await db
      .select({ id: schema.conversation.id })
      .from(schema.conversation)
      .where(
        and(
          eq(schema.conversation.organizationId, organizationId),
          eq(schema.conversation.contactId, contactId),
          eq(schema.conversation.isTest, false)
        )
      )
      .orderBy(desc(schema.conversation.lastMessageAt))
      .limit(1);
    if (!conv) return;
    const [ultimo] = await db
      .select({
        id: schema.message.id,
        direction: schema.message.direction,
        createdAt: schema.message.createdAt,
      })
      .from(schema.message)
      .where(
        and(eq(schema.message.organizationId, organizationId), eq(schema.message.conversationId, conv.id))
      )
      .orderBy(desc(schema.message.createdAt))
      .limit(1);
    if (!ultimo) return;
    // Si ya se le pasó (la IA tenía el chat cuando entró), no se repite.
    const [previo] = await db
      .select({ id: schema.dispatch.id })
      .from(schema.dispatch)
      .where(
        and(
          eq(schema.dispatch.conversationId, conv.id),
          sql`${schema.dispatch.messageIds} @> ${JSON.stringify([ultimo.id])}::jsonb`
        )
      )
      .limit(1);
    const pendiente = mensajePendienteParaLaIa(ultimo, Boolean(previo));
    if (!pendiente) return;
    await despacharAlCerebro(conv.id, organizationId, pendiente);
  } catch (err) {
    console.error("[despacho] no se pudo pasar el pendiente a la IA:", err);
  }
}
