-- v12 — Un chat archivado a mano: sale de la Bandeja (se ve con el filtro
-- «Archivados») hasta que el contacto vuelve a escribir.
ALTER TABLE "conversation" ADD COLUMN IF NOT EXISTS "archivada_at" timestamp;
--> statement-breakpoint
-- v12 — La asignación automática como reglas por origen y/o edificio, en orden.
-- El ajuste viejo (edificio → destino, solo Meta) pasa a reglas «Meta Ads + edificio».
ALTER TABLE "ventas_ajustes" ADD COLUMN IF NOT EXISTS "asignacion_reglas" jsonb NOT NULL DEFAULT '[]'::jsonb;
--> statement-breakpoint
UPDATE "ventas_ajustes" v
SET "asignacion_reglas" = coalesce((
  SELECT jsonb_agg(jsonb_build_object(
    'origenes', jsonb_build_array('Meta Ads'),
    'edificios', jsonb_build_array(e.key),
    'destino', e.value
  ) ORDER BY ed.nombre NULLS LAST, e.key)
  FROM jsonb_each_text(v."asignacion_por_edificio") e
  LEFT JOIN "edificio" ed ON ed.id = e.key
  WHERE e.value <> ''
), '[]'::jsonb)
WHERE v."asignacion_reglas" = '[]'::jsonb
  AND v."asignacion_por_edificio" <> '{}'::jsonb;
