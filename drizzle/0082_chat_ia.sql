-- v14 — La IA es un operador más: contesta solo lo que tiene asignado. Sin
-- oportunidad abierta, el chat se le asigna con esta marca.
ALTER TABLE "contact" ADD COLUMN IF NOT EXISTS "chat_ia" boolean NOT NULL DEFAULT false;
