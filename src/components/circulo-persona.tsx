"use client";

import { Bot } from "lucide-react";
import { inicialesDe } from "@/lib/colores-equipo";
import { cn } from "@/lib/utils";

/** v18 — El círculo de una persona del equipo (o del agente) con su color. */
export function CirculoPersona({
  nombre,
  color,
  agente = false,
  className,
  title,
}: {
  nombre: string;
  color: string;
  agente?: boolean;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title ?? nombre}
      aria-label={title ?? nombre}
      className={cn(
        "grid size-7 shrink-0 place-items-center rounded-full text-[10.5px] font-bold text-white",
        className
      )}
      style={{ background: color }}
    >
      {agente ? <Bot className="size-[60%]" /> : inicialesDe(nombre)}
    </span>
  );
}

/**
 * v18 — Quién lleva un chat: el principal adelante y los secundarios
 * solapados detrás; al pasar el mouse se separan y se leen todos.
 */
export function PilaResponsables({
  personas,
  className,
}: {
  personas: readonly { id: string; nombre: string; color: string }[];
  className?: string;
}) {
  if (!personas.length) return null;
  return (
    <span className={cn("group/pila flex items-center", className)} title={personas.map((p) => p.nombre).join(", ")}>
      {personas.map((p, i) => (
        <span
          key={p.id}
          className={cn("relative transition-all duration-200", i > 0 && "-ml-3 group-hover/pila:ml-0.5")}
          style={{ zIndex: personas.length - i }}
        >
          <CirculoPersona
            nombre={p.nombre}
            color={p.color}
            agente={p.id === "ia"}
            className="size-[18px] border-[1.5px] border-background text-[8px]"
          />
        </span>
      ))}
    </span>
  );
}
