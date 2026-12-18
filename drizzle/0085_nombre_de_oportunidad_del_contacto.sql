-- v17 — La oportunidad lleva el nombre de su contacto.
-- 1) Meta Ads trae nombre y apellido concretos: si el contacto tiene el nombre
--    de su perfil de WhatsApp (nadie lo corrigió a mano), toma el del
--    formulario de su oportunidad de Meta más reciente, y WhatsApp ya no lo pisa.
UPDATE "contact" c
SET "name" = m."nombre",
    "name_source" = 'formulario',
    "nombre" = NULL,
    "apellido" = NULL,
    "updated_at" = now()
FROM (
  SELECT DISTINCT ON (o."contact_id") o."contact_id", btrim(o."nombre") AS "nombre"
  FROM "oportunidad" o
  WHERE o."contact_id" IS NOT NULL
    AND lower(regexp_replace(coalesce(o."origen", ''), '[^a-zA-Z]', '', 'g')) IN ('metaads', 'facebook', 'instagram')
    AND btrim(o."nombre") !~ '^[+0-9 ()-]*$'
    AND o."nombre" NOT LIKE '%(revisar teléfono%'
  ORDER BY o."contact_id", o."created_at" DESC
) m
WHERE c."id" = m."contact_id"
  AND c."name_source" = 'perfil'
  AND m."nombre" <> '';
--> statement-breakpoint
-- 2) Todas las oportunidades con contacto llevan su nombre.
UPDATE "oportunidad" o
SET "nombre" = left(btrim(c."name"), 200)
FROM "contact" c
WHERE o."contact_id" = c."id"
  AND btrim(c."name") <> ''
  AND o."nombre" IS DISTINCT FROM left(btrim(c."name"), 200);
