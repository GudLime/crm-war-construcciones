"use client";

import { Bot, Sparkles, Users } from "lucide-react";
import { colorDePersona } from "@/lib/colores-equipo";
import { useVocabulario } from "@/components/vocabulario";
import { colorDeEtapa } from "@/lib/colores-etapa";
import { cn } from "@/lib/utils";

/**
 * v17 — Los filtros de la Bandeja, como en Oportunidades y Tareas:
 * - Responsable: los círculos con las personas (y «Sin asignar»), en lugar
 *   del desplegable. Ninguno elegido = todos.
 * - Etapa: una pelotita de color por etapa (abiertas y cerradas); al pasar el
 *   mouse muestra el nombre. Marcada, se ven esos chats; desmarcada, se
 *   ocultan. Los chats sin oportunidad se ven siempre.
 * Lo elegido queda guardado en el navegador (no se pierde al cambiar de página).
 */

export type FiltrosBandeja = {
  /** «yo», «sin» o el id de una persona. Vacío = todos. */
  responsables: string[];
  /** Solo las derivaciones de la IA que nadie tomó. */
  derivadas: boolean;
  /** Las etapas desmarcadas (sus chats no se ven). */
  etapasOcultas: string[];
};

export const CLAVE_FILTROS_BANDEJA = "vocero:bandeja:filtros";

export function leerFiltrosBandeja(porDefecto: FiltrosBandeja): FiltrosBandeja {
  try {
    const t = window.localStorage.getItem(CLAVE_FILTROS_BANDEJA);
    if (!t) return porDefecto;
    const g = JSON.parse(t) as Partial<FiltrosBandeja>;
    return {
      responsables: Array.isArray(g.responsables) ? g.responsables.filter((x) => typeof x === "string") : porDefecto.responsables,
      derivadas: typeof g.derivadas === "boolean" ? g.derivadas : porDefecto.derivadas,
      etapasOcultas: Array.isArray(g.etapasOcultas) ? g.etapasOcultas.filter((x) => typeof x === "string") : [],
    };
  } catch {
    return porDefecto;
  }
}

export function guardarFiltrosBandeja(f: FiltrosBandeja): void {
  try {
    window.localStorage.setItem(CLAVE_FILTROS_BANDEJA, JSON.stringify(f));
  } catch {
    /* sin almacenamiento: queda en memoria */
  }
}

export { pasaEtapas } from "@/lib/filtros-bandeja";

function iniciales(nombre: string): string {
  const p = nombre.trim().split(/\s+/);
  return ((p[0]?.[0] ?? "?") + (p[1]?.[0] ?? "")).toUpperCase();
}

export function BarraFiltrosBandeja({
  filtros,
  onChange,
  equipo,
  yo,
  admin,
  colores = {},
  agente = "Agente",
}: {
  filtros: FiltrosBandeja;
  onChange: (f: FiltrosBandeja) => void;
  equipo: readonly { userId: string; nombre: string }[];
  yo: string | null;
  admin: boolean;
  /** v18 — El color de cada uno y el nombre del agente. */
  colores?: Readonly<Record<string, string>>;
  agente?: string;
}) {
  const voc = useVocabulario();
  const r = filtros.responsables;
  const alternarPersona = (id: string) =>
    onChange({ ...filtros, derivadas: false, responsables: r.includes(id) ? r.filter((x) => x !== id) : [...r, id] });
  const alternarEtapa = (e: string) =>
    onChange({
      ...filtros,
      etapasOcultas: filtros.etapasOcultas.includes(e)
        ? filtros.etapasOcultas.filter((x) => x !== e)
        : [...filtros.etapasOcultas, e],
    });
  const personas = [
    ...equipo.map((m) => ({ id: m.userId === yo ? "yo" : m.userId, nombre: m.nombre, color: colorDePersona(m.userId, colores) })),
    // v18 — El agente: los chats que maneja la IA.
    { id: "ia", nombre: agente, color: colorDePersona("ia", colores) },
    { id: "sin", nombre: "Sin asignar", color: "" },
  ];
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
      {admin && equipo.length > 0 && (
        <div role="group" aria-label="Filtrar por responsable" className="flex -space-x-1">
          {personas.map((m) => {
            const on = r.includes(m.id);
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={on}
                aria-label={m.nombre}
                title={m.nombre}
                onClick={() => alternarPersona(m.id)}
                className={cn(
                  "relative grid size-7 place-items-center rounded-full border-2 border-card text-[10.5px] font-bold text-white transition hover:z-10 hover:-translate-y-0.5",
                  m.id === "sin" && "border-[1.5px] border-dashed border-border-strong bg-card text-text-3",
                  on && "z-10 ring-2 ring-brand",
                  r.length > 0 && !on && "opacity-40"
                )}
                style={m.color ? { background: m.color } : undefined}
              >
                {m.id === "sin" ? <Users className="size-3.5" /> : m.id === "ia" ? <Bot className="size-3.5" /> : iniciales(m.nombre)}
              </button>
            );
          })}
        </div>
      )}
      <button
        type="button"
        aria-pressed={filtros.derivadas}
        title="Derivadas por la IA, sin tomar"
        onClick={() => onChange({ ...filtros, derivadas: !filtros.derivadas })}
        className={cn(
          "group inline-flex h-7 items-center rounded-full border p-[3px] transition-colors",
          filtros.derivadas ? "border-brand bg-brand-tint" : "border-border bg-card hover:bg-accent"
        )}
      >
        <span className="grid size-5 place-items-center rounded-full bg-subtle text-text-2">
          <Sparkles className="size-3" />
        </span>
        <span
          className={cn(
            "max-w-0 overflow-hidden whitespace-nowrap text-[12px] font-medium opacity-0 transition-all duration-200",
            "group-hover:ml-1.5 group-hover:mr-1 group-hover:max-w-[120px] group-hover:opacity-100",
            filtros.derivadas && "ml-1.5 mr-1 max-w-[120px] opacity-100"
          )}
        >
          Derivadas
        </span>
      </button>
      <div role="group" aria-label="Filtrar por etapa" className="flex flex-wrap items-center gap-1">
        {voc.estados.map((e) => {
          const on = !filtros.etapasOcultas.includes(e.value);
          return (
            <button
              key={e.value}
              type="button"
              aria-pressed={on}
              aria-label={`${on ? "Ocultar" : "Mostrar"} ${e.label}`}
              title={e.label}
              onClick={() => alternarEtapa(e.value)}
              className={cn(
                "group inline-flex h-6 items-center rounded-full border p-[3px] transition-all",
                on ? "border-border bg-card hover:bg-accent" : "border-dashed border-border bg-transparent opacity-45"
              )}
            >
              <span aria-hidden className="size-3.5 shrink-0 rounded-full" style={{ background: colorDeEtapa(e.value).solido }} />
              <span
                className={cn(
                  "max-w-0 overflow-hidden whitespace-nowrap text-[11.5px] font-medium opacity-0 transition-all duration-200",
                  "group-hover:ml-1 group-hover:mr-1 group-hover:max-w-[130px] group-hover:opacity-100",
                  "group-focus-visible:ml-1 group-focus-visible:mr-1 group-focus-visible:max-w-[130px] group-focus-visible:opacity-100",
                  !on && "line-through"
                )}
              >
                {e.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
