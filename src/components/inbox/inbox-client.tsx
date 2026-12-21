"use client";

import { guardarFiltrosBandeja, leerFiltrosBandeja, type FiltrosBandeja } from "@/components/inbox/filtros-bandeja";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, PanelRight } from "lucide-react";
import { cn, formatPhone } from "@/lib/utils";
import { ContactAvatar } from "@/components/avatar";
import type { NotaDto } from "@/lib/notas";
import type { EventoHiloDto } from "@/lib/eventos-hilo";
import type {
  ConversationDto,
  MessageDto,
  MessageMediaDto,
  QuotedMessageDto,
} from "@/lib/types";
import { CHANNEL_LABEL, type Channel } from "@/lib/channels";
import { ChannelBadge } from "@/components/channel-badge";
import { useEvents } from "@/components/use-events";
import { ConversationList } from "./conversation-list";
import { MessageThread } from "./message-thread";
import { Composer } from "./composer";
import {
  EVENTO_ABRIR_CONVERSACION,
  setConversacionAbierta,
} from "@/components/avisos-de-mensajes";
import { citaDe } from "./helpers";
import { marcarBandejaMontada, publicarLista, unaALaVez } from "@/lib/lista-compartida";
import { ContactPanel } from "./contact-panel";

/**
 * Texto que ya salió del compositor pero cuyo POST todavía viaja. Existe solo
 * en el cliente: se pinta como burbuja "enviando" para que escribir el
 * siguiente renglón no espere a Meta (~1,5 s de ida y vuelta).
 */
type PendingOut = {
  id: string;
  conversationId: string;
  text: string;
  /**
   * v19 — Un adjunto que sube: la burbuja sale con su vista previa y el
   * relojito, y se retira cuando el servidor lo guardó (no se empareja por texto).
   */
  media?: MessageMediaDto;
  /** 039: la cita viaja también en la burbuja provisional. */
  replyTo: QuotedMessageDto | null;
  createdAt: string;
};

/**
 * `xl` es el umbral donde caben las tres columnas (lista + hilo + detalles).
 * Debajo, el panel de detalles flota sobre el hilo. Debe coincidir con el
 * breakpoint `xl:` que usan las clases de la sección de detalles.
 */
const PANEL_MEDIA_QUERY = "(min-width: 1280px)";
const isWideEnoughForPanel = () =>
  typeof window !== "undefined" && window.matchMedia(PANEL_MEDIA_QUERY).matches;

/** Lo que ve un admin al abrir la Bandeja: lo suyo y lo que nadie lleva. */
const RESPONSABLE_POR_DEFECTO = "yo,sin";

export function InboxClient({
  channels,
  canDelete = false,
  agenda = false,
}: {
  channels: readonly Channel[];
  /** 026 — Eliminar es irreversible: solo quien administra ve la opción. */
  canDelete?: boolean;
  /** v3 — Con la Agenda, «Reunión» en la tira de tareas crea una cita. */
  agenda?: boolean;
}) {
  const multiChannel = channels.length > 1;
  const [conversations, setConversations] = useState<ConversationDto[] | null>(
    null
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageDto[]>([]);
  // 050 — Las notas internas de la conversación abierta.
  const [notas, setNotas] = useState<NotaDto[]>([]);
  // 054 — Cambios de etapa y traspaso, para pintarlos en el hilo.
  const [eventos, setEventos] = useState<EventoHiloDto[]>([]);
  const [pending, setPending] = useState<PendingOut[]>([]);
  // 039: el mensaje al que se está respondiendo citando.
  const [replyTo, setReplyTo] = useState<MessageDto | null>(null);
  // Arranca cerrado: en pantallas angostas el panel de detalles es un cajón
  // ENCIMA del hilo, así que abrirlo por defecto taparía la conversación. El
  // efecto de abajo lo abre solo si de veras hay tres columnas de ancho.
  const [panelOpen, setPanelOpen] = useState(false);
  // Se incrementa con cada evento SSE que puede cambiar la etapa/lead o el
  // estado del agente: el panel de detalles lo observa y refetch en vivo.
  const [detailRev, setDetailRev] = useState(0);

  useEffect(() => {
    if (!isWideEnoughForPanel()) return;
    setPanelOpen(localStorage.getItem("vocero.panelOpen") !== "false");
  }, []);
  const togglePanel = useCallback((open: boolean) => {
    setPanelOpen(open);
    // La preferencia es de escritorio: abrir el cajón en el teléfono no debe
    // reescribir cómo queda la Bandeja en la computadora.
    if (isWideEnoughForPanel()) {
      localStorage.setItem("vocero.panelOpen", String(open));
    }
  }, []);
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;
  // 045 — El aviso sonoro no suena por la conversación que ya estás mirando.
  useEffect(() => {
    setConversacionAbierta(selectedId);
    return () => setConversacionAbierta(null);
  }, [selectedId]);
  const lastFetchRef = useRef<string | null>(null);
  const tmpSeq = useRef(0);
  // Los envíos salen en fila: el compositor ya no espera, pero WhatsApp debe
  // recibir "hola" antes que el renglón siguiente. Sin esta cadena, dos POST
  // simultáneos pueden llegar a Meta en desorden.
  const sendQueue = useRef<Promise<unknown>>(Promise.resolve());

  /**
   * v17 — De quién son los chats que se ven (círculos), las derivadas y las
   * etapas: quedan guardados en el navegador. Un admin arranca con lo suyo;
   * a un operador el servidor le da solo lo suyo.
   */
  const [filtros, setFiltrosEstado] = useState<FiltrosBandeja>({ responsables: ["yo"], derivadas: false, etapasOcultas: [] });
  const [equipo, setEquipo] = useState<{
    admin: boolean;
    yo: string | null;
    miembros: { userId: string; nombre: string }[];
    colores: Record<string, string>;
    agente: string;
  }>({ admin: false, yo: null, miembros: [], colores: {}, agente: "Agente" });
  useEffect(() => {
    setFiltrosEstado((f) => leerFiltrosBandeja(f));
  }, []);
  const setFiltros = useCallback((f: FiltrosBandeja) => {
    setFiltrosEstado(f);
    guardarFiltrosBandeja(f);
  }, []);
  useEffect(() => {
    void fetch("/api/equipo")
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          d: {
            equipo: { userId: string; nombre: string }[];
            yo: string;
            admin?: boolean;
            colores?: Record<string, string>;
            agente?: string;
          } | null
        ) => {
          if (d)
            setEquipo({
              admin: d.admin === true,
              yo: d.yo,
              miembros: d.equipo,
              colores: d.colores ?? {},
              agente: d.agente ?? "Agente",
            });
        }
      )
      .catch(() => undefined);
  }, []);
  // Inicio — `/inbox?derivadas=1` abre en las derivaciones de la IA sin tomar.
  const derivadasParam = useSearchParams().get("derivadas");
  useEffect(() => {
    if (derivadasParam === "1") setFiltrosEstado((f) => ({ ...f, derivadas: true }));
  }, [derivadasParam]);
  const consultaResponsable = filtros.derivadas
    ? "derivadas=1"
    : `responsable=${encodeURIComponent(
        equipo.admin ? (filtros.responsables.length ? filtros.responsables.join(",") : "todos") : RESPONSABLE_POR_DEFECTO
      )}`;

  const refetchConversations = useCallback(async () => {
    const res = await fetch(`/api/conversations?${consultaResponsable}`).catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as { conversations: ConversationDto[] };
    setConversations(data.conversations);
    lastFetchRef.current = new Date().toISOString();
    // 064 — El menú y Ctrl+K toman la lista de aquí en vez de pedir otra.
    publicarLista(data.conversations);
  }, [consultaResponsable]);

  // 064 — Los eventos en vivo recargan la lista juntos: una ráfaga de
  // mensajes es una petición, no una por evento, y nunca dos a la vez.
  const refetchJunta = useMemo(() => unaALaVez(refetchConversations), [refetchConversations]);
  useEffect(() => marcarBandejaMontada(), []);

  const refetchMessages = useCallback(async (conversationId: string) => {
    const res = await fetch(
      `/api/conversations/${conversationId}/messages`
    ).catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as { messages: MessageDto[] };
    if (selectedIdRef.current === conversationId) setMessages(data.messages);
  }, []);

  const refetchNotas = useCallback(async (conversationId: string) => {
    const res = await fetch(`/api/conversations/${conversationId}/notes`).catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as { notas: NotaDto[] };
    if (selectedIdRef.current === conversationId) setNotas(data.notas);
  }, []);

  const refetchEventos = useCallback(async (conversationId: string) => {
    const res = await fetch(`/api/conversations/${conversationId}/eventos`).catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as { eventos: EventoHiloDto[] };
    if (selectedIdRef.current === conversationId) setEventos(data.eventos);
  }, []);

  useEffect(() => {
    void refetchConversations();
  }, [refetchConversations]);

  const select = useCallback(
    (id: string) => {
      setSelectedId(id);
      setMessages([]);
      setNotas([]);
      setEventos([]);
      setReplyTo(null);
      void refetchMessages(id);
      void refetchNotas(id);
      void refetchEventos(id);
      void fetch(`/api/conversations/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ markRead: true }),
      });
    },
    [refetchMessages, refetchNotas, refetchEventos]
  );

  /** 026 — Saca una conversación eliminada de todo lo que esta pestaña recuerda. */
  const quitarConversacion = useCallback((id: string) => {
    setConversations((prev) => prev?.filter((c) => c.id !== id) ?? prev);
    setPending((prev) => prev.filter((p) => p.conversationId !== id));
    if (selectedIdRef.current === id) {
      setSelectedId(null);
      setMessages([]);
      setNotas([]);
      setEventos([]);
      setReplyTo(null);
    }
  }, []);

  // Enlace directo desde Contactos/Pipeline: /inbox?contact=<id>
  const searchParams = useSearchParams();
  const contactParam = searchParams.get("contact");
  // 056 — Al tocar un aviso del sistema: /inbox?conversation=<id>. Se aplica
  // una vez por aviso; si no, cada refresco de la lista volvería a saltar ahí.
  const conversationParam = searchParams.get("conversation");
  const [pedida, setPedida] = useState<string | null>(null);
  useEffect(() => setPedida(conversationParam), [conversationParam]);
  // v19 — Por un link interno se quitan los filtros: si no, un chat que no
  // entra en los últimos filtros guardados no se encontraba y no se abría.
  const [limpiarFiltros, setLimpiarFiltros] = useState(0);
  useEffect(() => {
    if (!conversationParam && !contactParam) return;
    setFiltros({ responsables: [], derivadas: false, etapasOcultas: [] });
    setLimpiarFiltros((n) => n + 1);
  }, [conversationParam, contactParam, setFiltros]);
  useEffect(() => {
    const alPedir = (e: Event) => setPedida((e as CustomEvent<string>).detail);
    window.addEventListener(EVENTO_ABRIR_CONVERSACION, alPedir);
    return () => window.removeEventListener(EVENTO_ABRIR_CONVERSACION, alPedir);
  }, []);
  useEffect(() => {
    if (!pedida || !conversations?.some((c) => c.id === pedida)) return;
    setPedida(null);
    if (selectedIdRef.current !== pedida) select(pedida);
  }, [pedida, conversations, select]);
  useEffect(() => {
    if (!contactParam || selectedIdRef.current) return;
    const match = conversations?.find((c) => c.contact.id === contactParam);
    if (match) select(match.id);
  }, [contactParam, conversations, select]);

  useEvents({
    // 050 — Se relee la lista: `puedeBorrar` depende de quién mira.
    onNoteNew: ({ conversationId }) => {
      if (selectedIdRef.current === conversationId) void refetchNotas(conversationId);
    },
    onNoteDeleted: ({ conversationId, noteId }) => {
      if (selectedIdRef.current === conversationId) {
        setNotas((prev) => prev.filter((n) => n.id !== noteId));
      }
    },
    onMessageNew: ({ conversationId, message }) => {
      if (selectedIdRef.current === conversationId) {
        const m = message as MessageDto;
        setMessages((prev) =>
          prev.some((x) => x.id === m.id) ? prev : [...prev, m]
        );
        void fetch(`/api/conversations/${conversationId}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ markRead: true }),
        });
      }
      void refetchJunta();
      // Un entrante nuevo puede crear/mover el lead: refresca el panel.
      setDetailRev((v) => v + 1);
    },
    onMessageMedia: ({ conversationId, messageId, media }) => {
      if (selectedIdRef.current !== conversationId) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, media: media as MessageDto["media"] } : m
        )
      );
    },
    onMessageStatus: ({ conversationId, messageId, status, error }) => {
      if (selectedIdRef.current !== conversationId) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                status: status as MessageDto["status"],
                error: error ?? null,
              }
            : m
        )
      );
    },
    onConversationUpdated: () => {
      void refetchJunta();
      // 054 — Cambió la etapa o la IA: el hilo pinta el evento en vivo.
      if (selectedIdRef.current) void refetchEventos(selectedIdRef.current);
      // El agente movió de etapa o cambió el handoff: refresca el panel en vivo.
      setDetailRev((v) => v + 1);
    },
    onConversationDeleted: ({ conversationId }) => {
      // 026: la eliminó alguien del equipo (o esta misma pestaña). Se quita
      // ya, sin esperar al refetch, para que nadie le escriba a un hilo que
      // no existe.
      quitarConversacion(conversationId);
      void refetchJunta();
    },
    onReconnect: () => {
      // Catch-up tras reconexión (contrato sse.md): refetch completo.
      void refetchJunta();
      if (selectedIdRef.current) {
        void refetchMessages(selectedIdRef.current);
        void refetchEventos(selectedIdRef.current);
      }
      setDetailRev((v) => v + 1);
    },
  });

  const selected = conversations?.find((c) => c.id === selectedId) ?? null;

  /**
   * Hilo visible = lo confirmado + lo que aún viaja. El mensaje real puede
   * llegar por refetch o por SSE antes de que retiremos el provisional, así
   * que cada pendiente se empareja con UN mensaje real (no por texto suelto:
   * mandar "hola" dos veces seguidas no debe borrar la segunda burbuja).
   */
  const thread = useMemo(() => {
    const propios = pending.filter((p) => p.conversationId === selectedId);
    if (propios.length === 0) return messages;
    const emparejados = new Set<string>();
    const visibles = propios.filter((p) => {
      if (p.media) return true;
      const real = messages.find(
        (m) =>
          !emparejados.has(m.id) &&
          m.direction === "out" &&
          m.text === p.text &&
          Date.parse(m.createdAt) >= Date.parse(p.createdAt) - 60_000
      );
      if (real) emparejados.add(real.id);
      return !real;
    });
    if (visibles.length === 0) return messages;
    return [
      ...messages,
      ...visibles.map<MessageDto>((p) => ({
        id: p.id,
        conversationId: p.conversationId,
        direction: "out",
        type: p.media ? p.media.kind : "text",
        text: p.text,
        status: "pending",
        error: null,
        aiGenerated: false,
        origin: "operator",
        media: p.media ?? null,
        quotable: false,
        replyTo: p.replyTo,
        createdAt: p.createdAt,
      })),
    ];
  }, [messages, pending, selectedId]);

  /**
   * El compositor NO espera a que esto termine: limpia su campo al instante y
   * aquí se pinta la burbuja "enviando". Si el envío falla, la burbuja se
   * retira y el error vuelve al compositor, que devuelve el texto — un mensaje
   * jamás se pierde en silencio.
   */
  const sendText = useCallback(
    async (text: string, cita: MessageDto | null = null): Promise<string | null> => {
      const conversationId = selectedIdRef.current;
      if (!conversationId) return "Sin conversación seleccionada";

      const tmpId = `tmp_${++tmpSeq.current}`;
      setPending((prev) => [
        ...prev,
        {
          id: tmpId,
          conversationId,
          text,
          replyTo: cita ? citaDe(cita) : null,
          createdAt: new Date().toISOString(),
        },
      ]);
      const drop = () => setPending((prev) => prev.filter((p) => p.id !== tmpId));

      const run = async (): Promise<string | null> => {
        const res = await fetch(`/api/conversations/${conversationId}/messages`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(
            cita ? { text, replyToMessageId: cita.id } : { text }
          ),
        }).catch(() => null);
        if (!res) {
          drop();
          return "Sin conexión con el servidor";
        }
        if (!res.ok) {
          const data = (await res.json().catch(() => null)) as {
            error?: { message?: string };
          } | null;
          drop();
          return data?.error?.message ?? "No se pudo enviar el mensaje";
        }
        // Primero traer el mensaje real, después quitar el provisional: al
        // revés, la burbuja parpadearía.
        await refetchMessages(conversationId);
        drop();
        void refetchConversations();
        return null;
      };

      const queued = sendQueue.current.then(run, run);
      sendQueue.current = queued.catch(() => null);
      return queued;
    },
    [refetchMessages, refetchConversations]
  );

  /**
   * v19 — Un adjunto sale del compositor al tocar enviar: aparece en el hilo
   * con el relojito y sube en la misma fila que los textos (el orden se
   * respeta). `onProgreso` va de 0 a 1 para el anillo del botón. Si falla, la
   * burbuja se retira y el error vuelve al compositor.
   */
  const sendMedia = useCallback(
    async (
      item: {
        armar: () => Promise<FormData>;
        vista: { kind: MessageMediaDto["kind"]; mimeType: string | null; fileName: string | null; fileSize: number | null; previewUrl?: string };
        pie: string | null;
      },
      onProgreso: (fraccion: number) => void,
      omitir?: () => string | null
    ): Promise<string | null> => {
      const conversationId = selectedIdRef.current;
      if (!conversationId) return "Sin conversación seleccionada";
      const tmpId = `tmp_${++tmpSeq.current}`;
      setPending((prev) => [
        ...prev,
        {
          id: tmpId,
          conversationId,
          text: item.pie ?? "",
          replyTo: null,
          createdAt: new Date().toISOString(),
          media: {
            assetId: tmpId,
            kind: item.vista.kind,
            mimeType: item.vista.mimeType,
            fileName: item.vista.fileName,
            fileSize: item.vista.fileSize,
            caption: item.pie,
            fetchStatus: "available",
            payload: null,
            previewUrl: item.vista.previewUrl,
          },
        },
      ]);
      const drop = () => setPending((prev) => prev.filter((p) => p.id !== tmpId));

      const run = async (): Promise<string | null> => {
        const saltar = omitir?.();
        if (saltar) {
          drop();
          return saltar;
        }
        let form: FormData;
        try {
          form = await item.armar();
        } catch (err) {
          drop();
          return err instanceof Error ? err.message : "No se pudo preparar el adjunto";
        }
        const err = await subirConProgreso(`/api/conversations/${conversationId}/messages/media`, form, onProgreso);
        if (err) {
          drop();
          return err;
        }
        await refetchMessages(conversationId);
        drop();
        void refetchConversations();
        return null;
      };

      const queued = sendQueue.current.then(run, run);
      sendQueue.current = queued.catch(() => null);
      return queued;
    },
    [refetchMessages, refetchConversations]
  );

  const patchConversation = useCallback(
    async (patch: { aiEnabled?: boolean; reactivate?: boolean; iaAsignada?: boolean }) => {
      if (!selectedIdRef.current) return;
      // v18 — El interruptor de la IA asigna o desasigna al agente.
      if (patch.iaAsignada !== undefined) {
        await fetch(`/api/conversations/${selectedIdRef.current}/ia`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ activa: patch.iaAsignada }),
        }).catch(() => null);
      } else {
        await fetch(`/api/conversations/${selectedIdRef.current}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(patch),
        }).catch(() => null);
      }
      void refetchConversations();
    },
    [refetchConversations]
  );

  /** 026 — Devuelve el mensaje de error, o null si la conversación ya no existe. */
  const deleteConversation = useCallback(
    async (alsoContact: boolean): Promise<string | null> => {
      const id = selectedIdRef.current;
      if (!id) return "Sin conversación seleccionada";
      const res = await fetch(
        `/api/conversations/${id}${alsoContact ? "?contacto=1" : ""}`,
        { method: "DELETE" }
      ).catch(() => null);
      if (!res) return "Sin conexión con el servidor";
      // 404 = otra persona la eliminó primero: para quien lo pidió, ya está.
      if (!res.ok && res.status !== 404) {
        const data = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        return data?.error?.message ?? "No se pudo eliminar la conversación";
      }
      quitarConversacion(id);
      void refetchConversations();
      return null;
    },
    [quitarConversacion, refetchConversations]
  );

  return (
    // 061 · D3 — En escritorio, la lista, el hilo y el panel son tarjetas
    // separadas sobre el marco.
    <div className="flex h-full lg:gap-[var(--hueco)]">
      {/* Móvil: una columna a la vez. La lista cede la pantalla completa al
          hilo en cuanto hay conversación elegida (patrón maestro-detalle). */}
      <section
        className={cn(
          "w-full shrink-0 overflow-hidden md:w-[300px] md:border-r lg:w-[340px] lg:overflow-visible lg:border-r-0",
          selected && "max-md:hidden"
        )}
      >
        <ConversationList
          limpiarFiltros={limpiarFiltros}
          conversations={conversations}
          channels={channels}
          selectedId={selectedId}
          onSelect={select}
          onSeeded={() => void refetchConversations()}
          filtros={{
            valor: filtros,
            onChange: setFiltros,
            equipo: equipo.miembros,
            yo: equipo.yo,
            colores: equipo.colores,
            agente: equipo.agente,
          }}
          admin={equipo.admin}
          onAsignado={() => void refetchConversations()}
        />
      </section>

      <section
        className={cn(
          "flex min-w-0 flex-1 flex-col lg:gap-[var(--hueco)]",
          !selected && "max-md:hidden"
        )}
      >
        {selected ? (
          <>
            <header className="flex items-center justify-between gap-1 border-b bg-background px-2 py-2.5 md:px-4 lg:tarjeta lg:border-b-0 lg:px-5 lg:py-3">
              {/* Volver a la lista: en móvil el hilo ocupa toda la pantalla. */}
              <button
                onClick={() => setSelectedId(null)}
                aria-label="Volver a las conversaciones"
                className="shrink-0 rounded-md p-1.5 text-text-2 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
              >
                <ChevronLeft className="h-5 w-5" strokeWidth={1.8} />
              </button>
              <div className="flex min-w-0 flex-1 items-center gap-3 p-1">
                <ContactAvatar
                  name={selected.contact.name}
                  seed={selected.contact.id}
                  size="md"
                  empresa={selected.contact.deLaEmpresa}
                />
                <div className="min-w-0">
                  <p className="flex min-w-0 items-center gap-1.5 text-[15px] font-bold leading-tight tracking-tight lg:text-[18px] lg:font-semibold">
                    {multiChannel && <ChannelBadge channel={selected.channel} />}
                    {/* v4 — Tocar el nombre abre la ficha del contacto. */}
                    <Link
                      href={`/contacts/${selected.contact.id}`}
                      title="Abrir el contacto"
                      className="truncate hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {selected.contact.name}
                    </Link>
                  </p>
                  <p
                    className={cn(
                      "mt-0.5 font-mono text-[10.5px] tracking-[0.04em]",
                      selected.windowOpen
                        ? "font-medium text-success-text"
                        : selected.humanWindow?.open
                          ? "font-medium text-info-text"
                          : "text-text-3"
                    )}
                  >
                    {selected.windowOpen
                      ? "ventana abierta"
                      : selected.humanWindow?.open
                        ? // 024: pasadas 24 h en Instagram o Messenger solo
                          // contesta una persona. No se llama «atención
                          // humana»: eso ya es el traspaso, con la IA en pausa.
                          "ventana humana"
                        : selected.contact.phone
                        ? formatPhone(selected.contact.phone)
                        : // Instagram no tiene teléfono: decir "Sin teléfono"
                          // sería contestar una pregunta que nadie hizo.
                          CHANNEL_LABEL[selected.channel]}
                  </p>
                </div>
              </div>
              {!panelOpen && (
                <button
                  onClick={() => togglePanel(true)}
                  aria-label="Mostrar detalles"
                  className="shrink-0 rounded-full border border-border-strong p-1.5 text-text-3 transition-colors hover:border-text-3 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <PanelRight className="h-4 w-4" strokeWidth={1.7} />
                </button>
              )}
            </header>
            <Composer
              // 028: uno por conversación. Sin la llave, el borrador, el adjunto
              // elegido y el panel abierto pasaban a la siguiente conversación.
              // 043: el hilo va dentro (la zona donde se suelta una imagen es
              // la conversación entera), así que la llave también lo reinicia
              // a él: el aviso «Imagen reenviada a…» no pasa a otra.
              key={selected.id}
              conversation={selected}
              onSend={sendText}
              onSendMedia={sendMedia}
              replyTo={replyTo?.conversationId === selected.id ? replyTo : null}
              onReplyChange={setReplyTo}
              onSent={() => {
                if (selectedIdRef.current)
                  void refetchMessages(selectedIdRef.current);
                void refetchConversations();
              }}
              onNota={async (texto) => {
                const id = selected.id;
                const res = await fetch(`/api/conversations/${id}/notes`, {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ texto }),
                }).catch(() => null);
                if (!res?.ok) {
                  const d = (await res?.json().catch(() => null)) as { error?: { message?: string } } | null;
                  return d?.error?.message ?? "No se pudo guardar la nota. Revisa la conexión.";
                }
                const { nota } = (await res.json()) as { nota: NotaDto };
                if (selectedIdRef.current === id) {
                  setNotas((prev) => (prev.some((n) => n.id === nota.id) ? prev : [...prev, nota]));
                }
                return null;
              }}
            >
              <MessageThread
                messages={thread}
                notas={notas}
                eventos={eventos}
                onBorrarNota={async (n) => {
                  if (!window.confirm("¿Borrar esta nota interna?")) return;
                  const res = await fetch(`/api/conversations/${n.conversationId}/notes/${n.id}`, {
                    method: "DELETE",
                  }).catch(() => null);
                  if (res?.ok) setNotas((prev) => prev.filter((x) => x.id !== n.id));
                }}
                contactName={selected.contact.name}
                // 039: citar solo donde el canal lo permite y se puede escribir
                // texto libre (con la ventana cerrada solo salen plantillas).
                onReply={
                  selected.composer.quoteReply && selected.windowOpen
                    ? setReplyTo
                    : undefined
                }
                conversations={conversations ?? []}
                onForwarded={() => {
                  if (selectedIdRef.current) void refetchMessages(selectedIdRef.current);
                  void refetchConversations();
                }}
              />
            </Composer>
          </>
        ) : (
          <div className="thread-bg flex flex-1 flex-col items-center justify-center gap-2 bg-chat px-6 text-center lg:tarjeta">
            <p className="font-serif text-[24px] italic leading-tight text-text-2">
              Elige una conversación para ver el hilo
            </p>
            <p className="kicker">Bandeja · tiempo real</p>
          </div>
        )}
      </section>

      {/* Velo del cajón de detalles (solo donde no caben tres columnas). */}
      {panelOpen && selected && (
        <button
          aria-label="Cerrar los detalles"
          tabIndex={-1}
          onClick={() => togglePanel(false)}
          className="fixed inset-0 z-30 bg-overlay xl:hidden"
        />
      )}

      <section
        className={cn(
          "shrink-0 overflow-hidden border-l transition-[width] duration-200 xl:tarjeta xl:border-l-0",
          // Debajo de xl no hay ancho para una tercera columna: el panel se
          // vuelve un cajón que entra desde la derecha, encima del hilo.
          "max-xl:fixed max-xl:inset-y-0 max-xl:right-0 max-xl:z-40 max-xl:w-auto max-xl:bg-popover max-xl:transition-transform",
          panelOpen && selected
            ? "w-[320px] max-xl:translate-x-0 max-xl:shadow-pop"
            : "w-0 border-l-0 max-xl:translate-x-full xl:hidden"
        )}
      >
        {selected && (
          <div className="h-full w-[320px] max-xl:w-[min(320px,88vw)]">
            <ContactPanel
              conversation={selected}
              refreshKey={detailRev}
              onPatchConversation={patchConversation}
              onDeleteConversation={canDelete ? deleteConversation : undefined}
              onClose={() => togglePanel(false)}
              agenda={agenda}
            />
          </div>
        )}
      </section>
    </div>
  );
}

/**
 * v19 — El POST del adjunto con progreso de subida (fetch no lo informa).
 * Devuelve null si salió o el mensaje de error.
 */
function subirConProgreso(url: string, form: FormData, onProgreso: (f: number) => void): Promise<string | null> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgreso(Math.min(1, e.loaded / e.total));
    };
    xhr.onload = () => {
      onProgreso(1);
      if (xhr.status >= 200 && xhr.status < 300) return resolve(null);
      let mensaje: string | null = null;
      try {
        mensaje = (JSON.parse(xhr.responseText) as { error?: { message?: string } }).error?.message ?? null;
      } catch {
        mensaje = null;
      }
      resolve(mensaje ?? `Error ${xhr.status}`);
    };
    xhr.onerror = () =>
      resolve("No se pudo conectar con el servidor. Lo que ibas a mandar sigue aquí para reintentar.");
    xhr.send(form);
  });
}
