-- v13 — Desencadenantes: cuando una tarea pasa a un estado, la oportunidad
-- sube de etapa (Configuración → Plantillas de tareas).
ALTER TABLE "ventas_ajustes" ADD COLUMN IF NOT EXISTS "desencadenantes_tareas" jsonb NOT NULL DEFAULT '[]'::jsonb;
--> statement-breakpoint
-- v13 — Una plantilla de tarea de WhatsApp que sale como plantilla aprobada.
ALTER TABLE "tarea_plantilla" ADD COLUMN IF NOT EXISTS "wa_plantilla_id" text;
