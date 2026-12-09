-- v11 — Un chat asignado a una o más personas sin oportunidad. Lo ven y lo
-- contestan; si después se crea la oportunidad, nace con ellas (la principal
-- primero). `principal` marca a la primera.
CREATE TABLE IF NOT EXISTS "contacto_responsable" (
  "organization_id" text NOT NULL REFERENCES "organization"("id") ON DELETE cascade,
  "contact_id" text NOT NULL REFERENCES "contact"("id") ON DELETE cascade,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "principal" boolean NOT NULL DEFAULT false,
  "at" timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY ("contact_id", "user_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contacto_responsable_user_idx" ON "contacto_responsable" ("organization_id", "user_id");
--> statement-breakpoint
-- v11 — Las oportunidades en Compró quedan cerradas (con su fecha de cierre)...
UPDATE "oportunidad"
SET "cerrada_at" = coalesce("estado_desde", "updated_at")
WHERE "estado" = 'compro' AND "cerrada_at" IS NULL;
--> statement-breakpoint
-- ...y sus contactos pasan a ser Comprador.
UPDATE "contact" c
SET "tipos_contacto" = array_append(c."tipos_contacto", 'comprador'), "updated_at" = now()
WHERE NOT ('comprador' = ANY(c."tipos_contacto"))
  AND EXISTS (
    SELECT 1 FROM "oportunidad" o
    WHERE o."organization_id" = c."organization_id" AND o."contact_id" = c."id" AND o."estado" = 'compro'
  );
