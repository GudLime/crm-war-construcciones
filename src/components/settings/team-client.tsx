"use client";

import { useCallback, useEffect, useState } from "react";
import { UserPlus } from "lucide-react";
import { CirculoPersona } from "@/components/circulo-persona";
import { colorDePersona, PALETA_EQUIPO } from "@/lib/colores-equipo";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Member = {
  id: string;
  /** v18 — Para su color. */
  userId: string;
  role: string;
  name: string;
  email: string;
  createdAt: string;
};

export function TeamClient() {
  const [members, setMembers] = useState<Member[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // v18 — El color de cada uno (y del agente) para su ícono.
  const [colores, setColores] = useState<Record<string, string>>({});
  const [agente, setAgente] = useState("Agente");
  const refetch = useCallback(async () => {
    const [res, eq] = await Promise.all([
      fetch("/api/settings/team").catch(() => null),
      fetch("/api/equipo").catch(() => null),
    ]);
    if (eq?.ok) {
      const d = (await eq.json()) as { colores?: Record<string, string>; agente?: string };
      setColores(d.colores ?? {});
      if (d.agente) setAgente(d.agente);
    }
    if (!res?.ok) return;
    const data = (await res.json()) as { members: Member[] };
    setMembers(data.members);
  }, []);
  async function elegirColor(id: string, color: string) {
    setColores((c) => ({ ...c, [id]: color }));
    const res = await fetch("/api/equipo", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, color }),
    }).catch(() => null);
    if (res?.ok) setColores(((await res.json()) as { colores: Record<string, string> }).colores);
    else setError("No se pudo guardar el color.");
  }

  useEffect(() => {
    void refetch();
  }, [refetch]);

  function generatePassword() {
    const alphabet =
      "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = new Uint32Array(14);
    crypto.getRandomValues(bytes);
    setTempPassword(
      Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("")
    );
  }

  async function create() {
    setSaving(true);
    setError(null);
    setCreated(null);
    const res = await fetch("/api/settings/team", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, email, password: tempPassword }),
    }).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      const data = (await res?.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setError(data?.error?.message ?? "No se pudo crear la cuenta");
      return;
    }
    setCreated({ email, password: tempPassword });
    setName("");
    setEmail("");
    setTempPassword("");
    void refetch();
  }

  return (
    <div className="max-w-2xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Crear cuenta de equipo</CardTitle>
          <CardDescription>
            Sin correos ni invitaciones: comparte tú mismo la contraseña
            temporal con tu compañero (se muestra UNA sola vez).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="team-name">Nombre</Label>
              <Input
                id="team-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="team-email">Correo</Label>
              <Input
                id="team-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="team-password">Contraseña temporal</Label>
            <div className="flex gap-2">
              <Input
                id="team-password"
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
                placeholder="mínimo 8 caracteres"
              />
              <Button variant="outline" onClick={generatePassword}>
                Generar
              </Button>
            </div>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          {created && (
            <div className="rounded-md border border-success-soft bg-success-tint p-3 text-sm">
              <p className="font-medium text-success-text">Cuenta creada ✓</p>
              <p className="mt-1 text-success-text opacity-90">
                Comparte estos datos ahora (no se volverán a mostrar):
                <br />
                <code>{created.email}</code> · contraseña{" "}
                <code>{created.password}</code>
              </p>
            </div>
          )}
          <Button
            disabled={
              saving || !name.trim() || !email.trim() || tempPassword.length < 8
            }
            onClick={() => void create()}
          >
            <UserPlus className="h-4 w-4" />
            {saving ? "Creando…" : "Crear cuenta"}
          </Button>
        </CardContent>
      </Card>

      <div className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Miembros
        </p>
        {members.map((m) => (
          <div
            key={m.id}
            className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3"
          >
            <CirculoPersona nombre={m.name} color={colorDePersona(m.userId, colores)} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{m.name}</p>
              <p className="text-xs text-muted-foreground">{m.email}</p>
            </div>
            <ElegirColor valor={colorDePersona(m.userId, colores)} onElegir={(c) => void elegirColor(m.userId, c)} nombre={m.name} />
            <Badge variant={m.role === "owner" ? "default" : "secondary"}>
              {m.role === "owner" ? "Propietario" : "Miembro"}
            </Badge>
          </div>
        ))}
        {/* v18 — El agente (IA) también tiene su color. */}
        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3">
          <CirculoPersona nombre={agente} color={colorDePersona("ia", colores)} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{agente}</p>
            <p className="text-xs text-muted-foreground">Agente de IA</p>
          </div>
          <ElegirColor valor={colorDePersona("ia", colores)} onElegir={(c) => void elegirColor("ia", c)} nombre={agente} />
          <Badge variant="secondary">IA</Badge>
        </div>
      </div>
    </div>
  );
}

/** v18 — La paleta para el color de una persona del equipo. */
function ElegirColor({ valor, onElegir, nombre }: { valor: string; onElegir: (c: string) => void; nombre: string }) {
  return (
    <div role="radiogroup" aria-label={`Color de ${nombre}`} className="flex flex-wrap gap-1">
      {PALETA_EQUIPO.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={valor.toLowerCase() === c}
          aria-label={c}
          onClick={() => onElegir(c)}
          className={cn(
            "size-5 rounded-full border-2 border-card transition hover:scale-110",
            valor.toLowerCase() === c && "ring-2 ring-foreground ring-offset-1"
          )}
          style={{ background: c }}
        />
      ))}
    </div>
  );
}
