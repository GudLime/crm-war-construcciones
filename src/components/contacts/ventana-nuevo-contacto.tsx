"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Ventana } from "@/components/ui/ventana";
import { Campo } from "@/components/ventas/ui";

export type ContactoCreado = { id: string; name: string | null; phone: string | null };

/**
 * v19 — Crear un contacto sin salir de lo que se está cargando (por ejemplo,
 * una oportunidad nueva): se abre una ventana encima y, al guardarlo, queda
 * elegido. Si el teléfono ya era de alguien, se elige esa persona en vez de
 * duplicarla.
 */
export function VentanaNuevoContacto({
  detalle,
  onCreado,
  onCerrar,
}: {
  detalle?: string;
  onCreado: (c: ContactoCreado) => void;
  onCerrar: () => void;
}) {
  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");
  const [telefono, setTelefono] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function crear(e: React.FormEvent) {
    // Va dentro de otro formulario (el de la oportunidad): no lo envía.
    e.preventDefault();
    e.stopPropagation();
    setError(null);
    setGuardando(true);
    const res = await fetch("/api/contacts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: `${nombre.trim()} ${apellido.trim()}`.trim(),
        phone: telefono.trim(),
        ...(email.trim() ? { email: email.trim() } : {}),
        source: "otro",
      }),
    }).catch(() => null);
    const d = (await res?.json().catch(() => null)) as {
      contact?: ContactoCreado;
      error?: { message?: string };
    } | null;
    if (res?.ok && d?.contact) {
      setGuardando(false);
      return onCreado(d.contact);
    }
    if (res?.status === 409) {
      const digitos = telefono.replace(/\D/g, "");
      const busca = await fetch(`/api/contacts?q=${encodeURIComponent(digitos)}`).catch(() => null);
      const lista = busca?.ok ? ((await busca.json()) as { contacts: ContactoCreado[] }).contacts : [];
      const mismo = lista.find((c) => (c.phone ?? "").replace(/\D/g, "").endsWith(digitos.slice(-8)));
      setGuardando(false);
      if (mismo) return onCreado(mismo);
    }
    setGuardando(false);
    setError(d?.error?.message ?? (res ? "No se pudo crear el contacto" : "Sin conexión con el servidor"));
  }

  return (
    <Ventana
      titulo="Nuevo contacto"
      detalle={detalle ?? "Al guardarlo queda elegido."}
      onCerrar={onCerrar}
      encima
      className="sm:max-w-md"
    >
      <form onSubmit={(e) => void crear(e)} className="flex flex-col gap-3" data-nuevo-contacto>
        <div className="grid grid-cols-2 gap-3">
          <Campo label="Nombre">
            <Input required autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </Campo>
          <Campo label="Apellido">
            <Input value={apellido} placeholder="Pérez" onChange={(e) => setApellido(e.target.value)} />
          </Campo>
        </div>
        <Campo label="Teléfono">
          <Input
            required
            inputMode="tel"
            value={telefono}
            placeholder="11 2345 6789"
            onChange={(e) => setTelefono(e.target.value)}
          />
        </Campo>
        <Campo label="Correo (opcional)">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Campo>
        {error && (
          <p role="alert" className="text-sm text-danger-text">
            {error}
          </p>
        )}
        <div className="mt-2 flex gap-2">
          <Button type="submit" size="sm" disabled={guardando}>
            Crear contacto
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onCerrar}>
            Cancelar
          </Button>
        </div>
      </form>
    </Ventana>
  );
}
