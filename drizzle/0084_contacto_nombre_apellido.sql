-- v16 — Nombre y Apellido del contacto por separado (los corrige una persona).
-- Null = se parte el nombre completo (`name`): la última palabra es el apellido.
ALTER TABLE "contact" ADD COLUMN IF NOT EXISTS "nombre" text;
ALTER TABLE "contact" ADD COLUMN IF NOT EXISTS "apellido" text;
