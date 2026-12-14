"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, GripVertical, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ASIGNAR_A_IA, type Asignacion, type ReglaAsignacion } from "@/lib/asignacion";
import { cn } from "@/lib/utils";

type Datos = {
  asignacion: Asignacion;
  edificios: { id: string; nombre: string }[];
  equipo: { userId: string; nombre: string }[];
  agente: string;
  origenes: string[];
};

/**
 * 0051 — Ajustes → Ventas: la asignación automática. v12 — Una lista de
 * reglas por origen y/o edificio, para todas las oportunidades nuevas. Gana la
 * primera que se cumple (se ordenan arrastrándolas). Lo que no cumple ninguna
 * queda sin asignar (lo ve el admin). Nunca toca una que ya tiene responsable.
 */
export function AsignacionAutomatica() {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [arrastrando, setArrastrando] = useState<number | null>(null);

  useEffect(() => {
    void fetch("/api/settings/ventas/asignacion")
      .then((r) => (r.ok ? (r.json() as Promise<Datos>) : null))
      .then((d) => (d ? setDatos({ ...d, origenes: d.origenes ?? [] }) : setError(true)))
      .catch(() => setError(true));
  }, []);

  if (error) return null;
  if (!datos) return <p className="text-sm text-text-3">Cargando…</p>;
  const { asignacion, edificios, equipo, agente, origenes } = datos;
  const reglas = asignacion.reglas ?? [];

  function cambiar(cambios: Partial<Asignacion>) {
    setDatos((d) => (d ? { ...d, asignacion: { ...d.asignacion, ...cambios } } : d));
    setAviso(null);
  }

  function cambiarRegla(i: number, cambios: Partial<ReglaAsignacion>) {
    cambiar({ reglas: reglas.map((r, j) => (j === i ? { ...r, ...cambios } : r)) });
  }

  function mover(desde: number, hasta: number) {
    if (hasta < 0 || hasta >= reglas.length || desde === hasta) return;
    const sig = [...reglas];
    const [r] = sig.splice(desde, 1);
    sig.splice(hasta, 0, r!);
    cambiar({ reglas: sig });
  }

  async function guardar() {
    const incompleta = reglas.findIndex((r) => !r.destino);
    if (incompleta !== -1) {
      setAviso({ tipo: "error", texto: `A la regla ${incompleta + 1} le falta a cargo de quién` });
      return;
    }
    setGuardando(true);
    setAviso(null);
    const res = await fetch("/api/settings/ventas/asignacion", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ activa: asignacion.activa, reglas }),
    }).catch(() => null);
    setGuardando(false);
    if (!res?.ok) {
      const d = (await res?.json().catch(() => null)) as { error?: { message?: string } } | null;
      setAviso({ tipo: "error", texto: d?.error?.message ?? "No se pudo guardar" });
      return;
    }
    const d = (await res.json()) as { asignacion: Asignacion };
    cambiar({ reglas: d.asignacion.reglas });
    setAviso({ tipo: "ok", texto: "Guardado" });
  }

  const apagada = !asignacion.activa;
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <CardTitle>Asignación automática</CardTitle>
            <CardDescription>
              Cada oportunidad nueva (de Meta, de un portal o de WhatsApp directo) queda a cargo de la
              primera regla que cumple, por origen y/o edificio: una persona del equipo o {agente} (IA).
              Ordená las reglas arrastrándolas. Lo que no cumple ninguna queda sin asignar, y solo lo ve
              quien administra. Nunca cambia una oportunidad que ya tiene responsable.
            </CardDescription>
          </div>
          <Switch
            checked={asignacion.activa}
            onCheckedChange={(activa) => cambiar({ activa })}
            label="Asignar solas las oportunidades nuevas"
          />
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {reglas.length === 0 ? (
          <p className="text-sm text-text-3">Todavía no hay reglas: todo lo nuevo queda sin asignar.</p>
        ) : (
          <ol className="divide-y divide-border rounded-lg border border-border">
            {reglas.map((r, i) => (
              <li
                key={i}
                draggable={!apagada}
                onDragStart={() => setArrastrando(i)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (arrastrando !== null) mover(arrastrando, i);
                  setArrastrando(null);
                }}
                onDragEnd={() => setArrastrando(null)}
                className={cn(
                  "flex flex-wrap items-center gap-2 px-3 py-2.5 text-[13px]",
                  arrastrando === i && "opacity-50"
                )}
              >
                <span className="flex items-center gap-1 text-text-3">
                  <GripVertical className="size-4 cursor-grab" aria-hidden />
                  <span className="w-4 font-mono text-[12px]">{i + 1}</span>
                </span>
                <Select
                  multiple
                  values={r.origenes}
                  onValuesChange={(origenes) => cambiarRegla(i, { origenes })}
                  placeholder="Cualquier origen"
                  aria-label={`Origen de la regla ${i + 1}`}
                  disabled={apagada}
                  className="h-auto min-h-9 w-[190px]"
                >
                  {[...new Set([...origenes, ...r.origenes])].map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </Select>
                <span className="text-text-3">+</span>
                <Select
                  multiple
                  values={r.edificios}
                  onValuesChange={(edificiosElegidos) => cambiarRegla(i, { edificios: edificiosElegidos })}
                  placeholder="Cualquier edificio"
                  aria-label={`Edificio de la regla ${i + 1}`}
                  disabled={apagada}
                  className="h-auto min-h-9 w-[190px]"
                >
                  {edificios.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nombre}
                    </option>
                  ))}
                </Select>
                <span className="text-text-3">→</span>
                <Select
                  aria-label={`A cargo de, en la regla ${i + 1}`}
                  value={r.destino}
                  onValueChange={(destino) => cambiarRegla(i, { destino })}
                  placeholder="A cargo de…"
                  disabled={apagada}
                  className="w-[170px]"
                >
                  <option value={ASIGNAR_A_IA}>{agente} (IA)</option>
                  {equipo.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.nombre}
                    </option>
                  ))}
                </Select>
                <span className="ml-auto flex items-center">
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Subir"
                    disabled={apagada || i === 0}
                    onClick={() => mover(i, i - 1)}
                  >
                    <ArrowUp className="size-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Bajar"
                    disabled={apagada || i === reglas.length - 1}
                    onClick={() => mover(i, i + 1)}
                  >
                    <ArrowDown className="size-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Borrar la regla ${i + 1}`}
                    disabled={apagada}
                    onClick={() => cambiar({ reglas: reglas.filter((_, j) => j !== i) })}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </span>
              </li>
            ))}
          </ol>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            variant="outline"
            disabled={apagada}
            onClick={() => cambiar({ reglas: [...reglas, { origenes: [], edificios: [], destino: "" }] })}
          >
            <Plus className="size-3.5" /> Agregar regla
          </Button>
          <Button size="sm" onClick={() => void guardar()} disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar"}
          </Button>
          {aviso && (
            <span className={aviso.tipo === "ok" ? "text-sm text-success-text" : "text-sm text-danger-text"}>
              {aviso.texto}
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
