-- v18 — El color de cada persona del equipo (y del agente) para su ícono.
ALTER TABLE "ventas_ajustes" ADD COLUMN IF NOT EXISTS "colores_equipo" jsonb DEFAULT '{}'::jsonb NOT NULL;
--> statement-breakpoint
-- v18 — Respuestas rápidas por edificio (vacío = General).
ALTER TABLE "quick_reply" ADD COLUMN IF NOT EXISTS "edificio_ids" text[] DEFAULT '{}'::text[] NOT NULL;
