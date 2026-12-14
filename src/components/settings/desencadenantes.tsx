"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { useVocabulario } from "@/components/vocabulario";
import { ETAPAS_DESTINO, type Desencadenante } from "@/lib/desencadenantes";
import { estadosDeTipo, etiqueta, TIPOS_TAREA } from "@/lib/ventas";
import { nombreEstado } from "@/lib/vocabulario";
import type { Plantilla } from "@/lib/sugerencias";

const TIPOS = ["llamada", "visita", "reunion", "mensaje", "correo", "tarea"] as const;

/** El nombre del estado según el tipo («Atendió», «Vino», «Enviado»…). */
function nombreDelEstado(tipo: string, estado: string): string {
  if (!tipo) return estado === "listo" ? "Hecha / Atendió / Vino / Enviado" : "No atendió / No vino / No respondió";
  return estadosDeTipo(tipo).find((e) => e.value === estado)?.label ?? (estado === "listo" ? "Hecha" : "No respondió");
}

/**
 * v13 — Desencadenantes: cuando una tarea pasa a un estado, la oportunidad
 * sube a una etapa. Solo sube, nunca baja, y no toca una cerrada.
 */
export function Desencadenantes() {
  const voc = useVocabulario();
  const [lista, setLista] = useState<Desencadenante[] | null>(null);
  const [plantillas, setPlantillas] = useState<Plantilla[]>([]);
  const [estado, setEstado] = useState<"" | "guardando" | "guardado" | "error">("");

  useEffect(() => {
    void fetch("/api/settings/desencadenantes")
      .then((r) => (r.ok ? r.json() : { desencadenantes: [] }))
      .then((d: { desencadenantes: Desencadenante[] }) => setLista(d.desencadenantes ?? []))
      .catch(() => setLista([]));
    void fetch("/api/settings/tareas")
      .then((r) => (r.ok ? r.json() : { plantillas: [] }))
      .then((d: { plantillas: Plantilla[] }) => setPlantillas(d.plantillas ?? []))
      .catch(() => undefined);
  }, []);

  if (!lista) return null;

  function cambiar(i: number, cambios: Partial<Desencadenante>) {
    setLista((l) => l?.map((d, j) => (j === i ? { ...d, ...cambios } : d)) ?? l);
    setEstado("");
  }

  async function guardar() {
    setEstado("guardando");
    const r = await fetch("/api/settings/desencadenantes", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ desencadenantes: lista }),
    }).catch(() => null);
    setEstado(r?.ok ? "guardado" : "error");
  }

  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div>
        <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
          <Zap className="size-4 text-brand-ink" /> Desencadenantes
        </h2>
        <p className="text-sm text-text-2">
          Cuando una tarea pasa a un estado, la oportunidad sube de etapa. Solo sube (si ya está más adelante, no se
          toca) y nunca reabre una cerrada.
        </p>
      </div>
      {lista.length === 0 && <p className="text-sm text-text-3">Todavía no hay desencadenantes.</p>}
      <ol className="space-y-2">
        {lista.map((d, i) => {
          const deTipo = plantillas.filter((p) => !d.tipo || p.tipo === d.tipo);
          return (
            <li key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2 text-[13px]">
              <span className="text-text-3">Si una</span>
              <Select
                value={d.tipo}
                onValueChange={(tipo) => cambiar(i, { tipo, plantillaId: null })}
                aria-label="Tipo de tarea"
                className="w-[150px]"
              >
                <option value="">tarea de cualquier tipo</option>
                {TIPOS.map((t) => (
                  <option key={t} value={t}>
                    {etiqueta(TIPOS_TAREA, t)}
                  </option>
                ))}
              </Select>
              <Select
                value={d.plantillaId ?? ""}
                onValueChange={(v) => cambiar(i, { plantillaId: v || null })}
                aria-label="De qué plantilla"
                className="w-[200px]"
              >
                <option value="">(de cualquier plantilla)</option>
                {deTipo.map((p) => (
                  <option key={p.id} value={p.id}>
                    de «{p.nombre}»
                  </option>
                ))}
              </Select>
              <span className="text-text-3">pasa a</span>
              <Select
                value={d.estado}
                onValueChange={(v) => cambiar(i, { estado: v as Desencadenante["estado"] })}
                aria-label="Estado de la tarea"
                className="w-[190px]"
              >
                <option value="listo">{nombreDelEstado(d.tipo, "listo")}</option>
                <option value="no_responde">{nombreDelEstado(d.tipo, "no_responde")}</option>
              </Select>
              <span className="text-text-3">→ la oportunidad pasa a</span>
              <Select
                value={d.etapa}
                onValueChange={(v) => cambiar(i, { etapa: v as Desencadenante["etapa"] })}
                aria-label="Etapa de la oportunidad"
                className="w-[170px]"
              >
                {ETAPAS_DESTINO.map((e) => (
                  <option key={e} value={e}>
                    {nombreEstado(voc, e)}
                  </option>
                ))}
              </Select>
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto"
                aria-label="Borrar el desencadenante"
                onClick={() => {
                  setLista((l) => l?.filter((_, j) => j !== i) ?? l);
                  setEstado("");
                }}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            setLista((l) => [...(l ?? []), { tipo: "visita", plantillaId: null, estado: "listo", etapa: "visito" }])
          }
        >
          <Plus className="size-3.5" /> Agregar desencadenante
        </Button>
        <Button size="sm" onClick={() => void guardar()} disabled={estado === "guardando"}>
          {estado === "guardando" ? "Guardando…" : "Guardar"}
        </Button>
        {estado === "guardado" && <span className="text-sm text-success-text">Guardado</span>}
        {estado === "error" && <span className="text-sm text-danger-text">No se pudo guardar</span>}
      </div>
    </section>
  );
}
